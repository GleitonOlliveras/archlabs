import Replicate from "replicate";
import sharp from "sharp";
import fs from "node:fs/promises";
import path from "node:path";
import { CONFIG } from "../config.js";
import { logger } from "../utils/logger.js";
import { downloadBuffer, extractOutputUrl } from "../utils/download.js";
import { AsyncQueue } from "../utils/queue.js";
import type { DetectedFile } from "../watcher.js";

// ─── Replicate Client (Lazy Init) ───────────────────────────────

let client: Replicate | null = null;

function getClient(): Replicate {
  if (!client) {
    const token = process.env.REPLICATE_API_TOKEN;
    if (!token || token.includes("xxxx")) {
      throw new Error(
        "REPLICATE_API_TOKEN não configurado!\n" +
          "   → Edite o arquivo .env com sua chave: https://replicate.com/account/api-tokens"
      );
    }
    client = new Replicate({ auth: token });
    logger.info("IMAGE", "✓ Replicate client inicializado");
  }
  return client;
}

// ─── Fila de Processamento (1 imagem por vez) ───────────────────

const imageQueue = new AsyncQueue("IMAGE-QUEUE");

// ─── Rastreamento de Projetos (para trigger do tour) ────────────

/** Map de projectRoot → Set de arquivos pendentes */
const pendingByProject = new Map<string, Set<string>>();

type BatchCompleteCallback = (projectRoot: string) => void | Promise<void>;
let batchCompleteCallback: BatchCompleteCallback | null = null;

/**
 * Registra um callback chamado quando TODAS as imagens de um projeto
 * foram processadas (lote completo → gerar tour).
 */
export function onBatchComplete(callback: BatchCompleteCallback): void {
  batchCompleteCallback = callback;
}

// ─── Processador Principal ──────────────────────────────────────

/**
 * ETAPA 1 — Motor de Fotos (Image-to-Image com ControlNet Depth)
 *
 * Pipeline:
 * 1. Lê a foto bruta e otimiza com sharp
 * 2. Converte para base64 data URI
 * 3. Envia para Replicate ControlNet Depth (control_scale: 0.85)
 * 4. Baixa o render resultante
 * 5. Pós-processa com sharp e salva em /renderizado/
 * 6. Verifica se o lote do projeto está completo → trigger tour
 */
export async function processImage(file: DetectedFile): Promise<void> {
  // Enfileira para processamento sequencial
  await imageQueue.enqueue(
    `[${file.projectName}] ${file.filename}`,
    () => executeImagePipeline(file)
  );
}

async function executeImagePipeline(file: DetectedFile): Promise<void> {
  const outputFilename = `${CONFIG.renderPrefix}${file.filename}`;
  const outputPath = path.join(
    file.projectRoot,
    CONFIG.dirs.renderizado,
    outputFilename
  );

  // ── Skip se já processado ──
  try {
    await fs.access(outputPath);
    logger.info("IMAGE", `⏭ Já existe: ${outputFilename}`);
    await markProcessed(file);
    return;
  } catch {
    /* não existe — prosseguir */
  }

  const startTime = Date.now();
  logger.info("IMAGE", `🎨 Renderizando: [${file.projectName}] ${file.filename}`);

  try {
    // ── 1. Ler e otimizar a imagem bruta ──
    logger.info("IMAGE", "  ↳ Lendo e otimizando imagem...");
    const imageBuffer = await fs.readFile(file.absolutePath);
    const metadata = await sharp(imageBuffer).metadata();

    logger.debug("IMAGE", `  Dimensões originais: ${metadata.width}x${metadata.height}`);

    const optimized = await sharp(imageBuffer)
      .resize(CONFIG.replicate.maxResolution, CONFIG.replicate.maxResolution, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 92 })
      .toBuffer();

    logger.debug("IMAGE", `  Tamanho otimizado: ${(optimized.length / 1024).toFixed(0)} KB`);

    // ── 2. Converter para data URI ──
    const base64 = optimized.toString("base64");
    const dataUri = `data:image/jpeg;base64,${base64}`;

    // ── 2. Resolver Prompt Personalizado ──
    const prompt = await resolveCustomPrompt(file);
    logger.info("IMAGE", `  ↳ Prompt aplicado: "${prompt.substring(0, 80)}..."`);

    // ── 3. Chamar Replicate ControlNet ──
    logger.info("IMAGE", "  ↳ Enviando para Replicate ControlNet Depth...");
    logger.debug("IMAGE", `  Modelo: ${CONFIG.replicate.model}`);
    logger.debug("IMAGE", `  Control Scale: ${CONFIG.controlnet.controlScale}`);

    const replicateClient = getClient();

    const input: Record<string, unknown> = {
      image: dataUri,
      prompt: prompt,
      negative_prompt: CONFIG.controlnet.negativePrompt,
      num_inference_steps: CONFIG.replicate.steps,
      guidance_scale: CONFIG.replicate.guidanceScale,
      // Campo varia por modelo — enviamos ambos, o modelo usa o que reconhecer
      controlnet_conditioning_scale: CONFIG.controlnet.controlScale,
      control_strength: CONFIG.controlnet.controlScale,
      ...CONFIG.replicate.extraInput,
    };

    const output = await replicateClient.run(CONFIG.replicate.model, { input });

    // ── 4. Extrair URL e baixar resultado ──
    logger.info("IMAGE", "  ↳ Baixando render...");
    const imageUrl = extractOutputUrl(output);
    const resultBuffer = await downloadBuffer(imageUrl);

    // ── 5. Pós-processamento e salvamento ──
    logger.info("IMAGE", "  ↳ Pós-processando e salvando...");

    // Normaliza output: JPEG de alta qualidade, mantém resolução do modelo
    const ext = path.extname(file.filename).toLowerCase();
    if (ext === ".png") {
      await sharp(resultBuffer).png({ quality: 95 }).toFile(outputPath);
    } else {
      await sharp(resultBuffer).jpeg({ quality: 95 }).toFile(outputPath);
    }

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    logger.info(
      "IMAGE",
      `  ✅ Render salvo: ${outputFilename} (${elapsed}s)`
    );

    // ── 6. Verificar se lote está completo ──
    await markProcessed(file);
  } catch (err) {
    const error = err as Error;
    logger.error(
      "IMAGE",
      `  ❌ Falha no render de ${file.filename}: ${error.message}`
    );

    // Salva detalhes do erro para debug
    const errorLogPath = outputPath.replace(
      path.extname(outputPath),
      ".error.txt"
    );
    await fs.writeFile(
      errorLogPath,
      `Erro: ${error.message}\nStack: ${error.stack}\nData: ${new Date().toISOString()}\n`
    );
  }
}

// ─── Lógica de Batch Completion ─────────────────────────────────

async function markProcessed(file: DetectedFile): Promise<void> {
  if (!CONFIG.tour.autoGenerate) return;

  // Inicializa tracking do projeto se necessário
  if (!pendingByProject.has(file.projectRoot)) {
    const brutoDir = path.join(file.projectRoot, CONFIG.dirs.bruto);
    const allFiles = await listImageFiles(brutoDir);
    pendingByProject.set(file.projectRoot, new Set(allFiles));
  }

  const pending = pendingByProject.get(file.projectRoot)!;
  pending.delete(file.filename);

  logger.debug(
    "IMAGE",
    `Projeto [${file.projectName}]: ${pending.size} imagens restantes`
  );

  if (pending.size === 0) {
    logger.info(
      "IMAGE",
      `🎉 Lote completo para [${file.projectName}]! Disparando geração do tour...`
    );
    pendingByProject.delete(file.projectRoot);

    if (batchCompleteCallback) {
      try {
        await batchCompleteCallback(file.projectRoot);
      } catch (err) {
        logger.error(
          "IMAGE",
          `Erro ao gerar tour: ${(err as Error).message}`
        );
      }
    }
  }
}

async function listImageFiles(dir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir);
    return entries.filter((f) => {
      const ext = path.extname(f).toLowerCase();
      return CONFIG.extensions.images.includes(ext as any);
    });
  } catch {
    return [];
  }
}

/**
 * Resolve o prompt para a imagem:
 * 1. Procura um arquivo de prompt específico da foto (ex: `foto-1.txt` ou `foto-1.prompt.txt`)
 * 2. Procura um `prompt.txt` na pasta do projeto
 * 3. Se nenhum for encontrado, usa o prompt corporativo AAA padrão
 */
async function resolveCustomPrompt(file: DetectedFile): Promise<string> {
  const baseName = path.basename(file.filename, path.extname(file.filename));

  // Opção 1: foto-1.txt na pasta bruto/
  const specificTxtPath = path.join(path.dirname(file.absolutePath), `${baseName}.txt`);
  try {
    const content = await fs.readFile(specificTxtPath, "utf-8");
    if (content.trim()) {
      logger.info("IMAGE", `  ↳ Usando prompt específico da foto: ${baseName}.txt`);
      return combinePrompt(content.trim());
    }
  } catch {
    /* não existe — tenta próxima opção */
  }

  // Opção 2: prompt.txt na raiz do projeto (ex: projetos/Faria_Lima_1200/prompt.txt)
  const projectPromptPath = path.join(file.projectRoot, "prompt.txt");
  try {
    const content = await fs.readFile(projectPromptPath, "utf-8");
    if (content.trim()) {
      logger.info("IMAGE", `  ↳ Usando prompt do projeto: prompt.txt`);
      return combinePrompt(content.trim());
    }
  } catch {
    /* não existe — tenta próxima opção */
  }

  // Opção 3: Fallback para o prompt corporativo AAA padrão
  return CONFIG.controlnet.positivePrompt;
}

/**
 * Combina as instruções personalizadas do usuário com qualificadores de foto arquitetônica/qualidade AAA.
 */
function combinePrompt(customInstructions: string): string {
  const qualityBoost = "architectural photography, photorealistic 8k, ultra-detailed, warm premium lighting, corporate AAA standard";
  return `${customInstructions}, ${qualityBoost}`;
}

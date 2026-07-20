import chokidar, { FSWatcher } from "chokidar";
import path from "node:path";
import fs from "node:fs/promises";
import { CONFIG } from "./config.js";
import { logger } from "./utils/logger.js";

// ─── Tipos ──────────────────────────────────────────────────────
export interface DetectedFile {
  /** Caminho absoluto do arquivo detectado */
  absolutePath: string;
  /** Nome do arquivo (ex: "foto-bruta-1.jpg") */
  filename: string;
  /** Nome do projeto/imóvel (pasta pai da pasta "bruto") */
  projectName: string;
  /** Caminho absoluto da pasta do projeto */
  projectRoot: string;
  /** Tipo do arquivo detectado */
  type: "image" | "video";
}

type FileHandler = (file: DetectedFile) => void | Promise<void>;

// ─── Estado interno ─────────────────────────────────────────────
const handlers: {
  image: FileHandler[];
  video: FileHandler[];
} = {
  image: [],
  video: [],
};

/** Arquivos já processados nesta sessão (evita reprocessamento) */
const processedFiles = new Set<string>();

// ─── API Pública ────────────────────────────────────────────────

/**
 * Registra um handler que será chamado quando uma nova imagem for detectada.
 */
export function onImage(handler: FileHandler): void {
  handlers.image.push(handler);
}

/**
 * Registra um handler que será chamado quando um novo vídeo for detectado.
 */
export function onVideo(handler: FileHandler): void {
  handlers.video.push(handler);
}

/**
 * Inicia o monitoramento do diretório de projetos.
 * Observa apenas subpastas `bruto/` dentro de cada projeto.
 *
 * Estrutura esperada:
 * ```
 * projetos/
 *   Faria_Lima_1200/
 *     bruto/        ← monitorado
 *     renderizado/  ← output
 *     tour/         ← output
 * ```
 */
export async function startWatcher(): Promise<FSWatcher> {
  const watchGlob = path.join(
    CONFIG.projectsRoot,
    "**",
    CONFIG.dirs.bruto,
    "*"
  );

  logger.info("WATCHER", `Monitorando: ${CONFIG.projectsRoot}`);
  logger.info("WATCHER", `Glob pattern: ${watchGlob}`);

  const watcher = chokidar.watch(watchGlob, {
    ignoreInitial: false, // processa arquivos já existentes ao iniciar
    persistent: true,
    awaitWriteFinish: {
      stabilityThreshold: 2000, // espera 2s de estabilidade (upload completo)
      pollInterval: 500,
    },
    ignored: [
      /(^|[\/\\])\../, // ignora dotfiles
      /thumbs\.db$/i,
      /desktop\.ini$/i,
    ],
  });

  watcher.on("add", async (filePath: string) => {
    await handleNewFile(filePath);
  });

  watcher.on("error", (error: unknown) => {
    const msg = error instanceof Error ? error.message : String(error);
    logger.error("WATCHER", `Erro no watcher: ${msg}`);
  });

  watcher.on("ready", () => {
    logger.info("WATCHER", "✓ Watch folder ativo — aguardando novos arquivos...");
  });

  return watcher;
}

// ─── Lógica Interna ─────────────────────────────────────────────

async function handleNewFile(filePath: string): Promise<void> {
  const absolutePath = path.resolve(filePath);

  // Evita duplicatas
  if (processedFiles.has(absolutePath)) return;

  const ext = path.extname(absolutePath).toLowerCase();
  const filename = path.basename(absolutePath);

  // Classifica o tipo
  let type: DetectedFile["type"] | null = null;
  if (CONFIG.extensions.images.includes(ext as any)) {
    type = "image";
  } else if (CONFIG.extensions.videos.includes(ext as any)) {
    type = "video";
  }

  if (!type) {
    logger.debug("WATCHER", `Ignorado (extensão não suportada): ${filename}`);
    return;
  }

  // Extrai o nome do projeto a partir da estrutura de pastas
  // Caminho esperado: .../projetos/NomeProjeto/bruto/arquivo.jpg
  const projectRoot = path.resolve(absolutePath, "..", "..");
  const projectName = path.basename(projectRoot);

  // Verifica se está realmente dentro de uma pasta "bruto"
  const parentDir = path.basename(path.dirname(absolutePath));
  if (parentDir !== CONFIG.dirs.bruto) {
    logger.debug("WATCHER", `Ignorado (não está em /bruto/): ${filename}`);
    return;
  }

  // Garante que as pastas de output existem
  await ensureProjectDirs(projectRoot);

  const detectedFile: DetectedFile = {
    absolutePath,
    filename,
    projectName,
    projectRoot,
    type,
  };

  processedFiles.add(absolutePath);

  logger.info(
    "WATCHER",
    `📸 Novo ${type === "image" ? "imagem" : "vídeo"} detectado: [${projectName}] ${filename}`
  );

  // Dispara os handlers registrados
  const fileHandlers = handlers[type];
  for (const handler of fileHandlers) {
    try {
      await handler(detectedFile);
    } catch (err) {
      logger.error(
        "WATCHER",
        `Erro no handler de ${type}: ${(err as Error).message}`
      );
    }
  }
}

/**
 * Cria as subpastas de output (renderizado/ e tour/) se não existirem.
 */
async function ensureProjectDirs(projectRoot: string): Promise<void> {
  const renderDir = path.join(projectRoot, CONFIG.dirs.renderizado);
  const tourDir = path.join(projectRoot, CONFIG.dirs.tour);

  await fs.mkdir(renderDir, { recursive: true });
  await fs.mkdir(tourDir, { recursive: true });
}

import fs from "node:fs/promises";
import path from "node:path";
import { CONFIG } from "../config.js";
import { logger } from "../utils/logger.js";
import { AsyncQueue } from "../utils/queue.js";
import type { DetectedFile } from "../watcher.js";

// ─── Fila de Processamento ──────────────────────────────────────

const videoQueue = new AsyncQueue("VIDEO-QUEUE");

// ─── Tipos da Luma AI API ───────────────────────────────────────

interface LumaCapture {
  slug: string;
  status: "queued" | "processing" | "complete" | "failed";
  progress?: number;
  assets?: {
    mesh_obj?: string;
    mesh_gltf?: string;
    mesh_ply?: string;
    splat?: string;
  };
}

// ─── Client Luma AI ─────────────────────────────────────────────

function getLumaApiKey(): string {
  const key = process.env.LUMA_API_KEY;
  if (!key || key.trim() === "") {
    throw new Error(
      "LUMA_API_KEY não configurada!\n" +
        "   → Edite o arquivo .env com sua chave: https://lumalabs.ai/api\n" +
        "   → Ou use outra API de reconstrução 3D (Polycam, Meshroom, etc.)"
    );
  }
  return key;
}

// ─── Processador Principal ──────────────────────────────────────

/**
 * ETAPA 2 — Motor de Vídeos (Video-to-3D Mesh)
 *
 * Pipeline:
 * 1. Lê o vídeo e faz upload para a Luma AI API
 * 2. Aguarda processamento com polling (Gaussian Splatting / NeRF)
 * 3. Baixa a malha 3D resultante (.obj / .gltf / .ply)
 * 4. Salva em /renderizado/
 */
export async function processVideo(file: DetectedFile): Promise<void> {
  await videoQueue.enqueue(
    `[${file.projectName}] ${file.filename}`,
    () => executeVideoPipeline(file)
  );
}

async function executeVideoPipeline(file: DetectedFile): Promise<void> {
  const baseName = path.basename(file.filename, path.extname(file.filename));
  const meshDir = path.join(file.projectRoot, CONFIG.dirs.renderizado, `MESH-${baseName}`);

  // ── Skip se já processado ──
  try {
    await fs.access(meshDir);
    const files = await fs.readdir(meshDir);
    if (files.length > 0) {
      logger.info("VIDEO", `⏭ Já existe: MESH-${baseName}/`);
      return;
    }
  } catch {
    /* não existe — prosseguir */
  }

  const startTime = Date.now();
  logger.info("VIDEO", `🎬 Processando vídeo: [${file.projectName}] ${file.filename}`);

  try {
    const apiKey = getLumaApiKey();

    // ── 1. Upload do vídeo para Luma AI ──
    logger.info("VIDEO", "  ↳ Fazendo upload do vídeo para Luma AI...");
    const captureSlug = await uploadVideoToLuma(file.absolutePath, apiKey);
    logger.info("VIDEO", `  ↳ Capture iniciado: ${captureSlug}`);

    // ── 2. Polling de status ──
    logger.info("VIDEO", "  ↳ Aguardando processamento 3D (pode levar vários minutos)...");
    const capture = await pollCaptureStatus(captureSlug, apiKey);

    if (capture.status === "failed") {
      throw new Error("Processamento 3D falhou na Luma AI");
    }

    // ── 3. Download dos assets 3D ──
    logger.info("VIDEO", "  ↳ Baixando malha 3D...");
    await fs.mkdir(meshDir, { recursive: true });

    const assets = capture.assets;
    if (!assets) {
      throw new Error("Nenhum asset 3D retornado pela Luma AI");
    }

    const downloadTasks: Array<{ url: string; ext: string }> = [];

    if (assets.mesh_gltf) downloadTasks.push({ url: assets.mesh_gltf, ext: ".gltf" });
    if (assets.mesh_obj) downloadTasks.push({ url: assets.mesh_obj, ext: ".obj" });
    if (assets.mesh_ply) downloadTasks.push({ url: assets.mesh_ply, ext: ".ply" });
    if (assets.splat) downloadTasks.push({ url: assets.splat, ext: ".splat" });

    for (const { url, ext } of downloadTasks) {
      const outputPath = path.join(meshDir, `${baseName}${ext}`);
      logger.info("VIDEO", `  ↳ Salvando: ${baseName}${ext}`);

      const response = await fetch(url, {
        headers: { Authorization: `luma-api-key=${apiKey}` },
      });

      if (!response.ok) {
        logger.warn("VIDEO", `  ⚠ Falha ao baixar ${ext}: HTTP ${response.status}`);
        continue;
      }

      const buffer = Buffer.from(await response.arrayBuffer());
      await fs.writeFile(outputPath, buffer);
    }

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
    logger.info(
      "VIDEO",
      `  ✅ Malha 3D salva em: MESH-${baseName}/ (${elapsed}s)`
    );
  } catch (err) {
    const error = err as Error;
    logger.error("VIDEO", `  ❌ Falha: ${error.message}`);

    // Salva log de erro
    await fs.mkdir(meshDir, { recursive: true });
    await fs.writeFile(
      path.join(meshDir, "error.txt"),
      `Erro: ${error.message}\nStack: ${error.stack}\nData: ${new Date().toISOString()}\n`
    );
  }
}

// ─── Luma AI API Helpers ────────────────────────────────────────

/**
 * Faz upload de um vídeo para a Luma AI e retorna o slug do capture.
 */
async function uploadVideoToLuma(
  videoPath: string,
  apiKey: string
): Promise<string> {
  const videoBuffer = await fs.readFile(videoPath);
  const filename = path.basename(videoPath);

  // Cria o FormData com o vídeo
  const formData = new FormData();
  const blob = new Blob([videoBuffer], { type: getMimeType(filename) });
  formData.append("file", blob, filename);
  formData.append("title", path.basename(filename, path.extname(filename)));

  const response = await fetch(`${CONFIG.luma.apiUrl}/captures`, {
    method: "POST",
    headers: {
      Authorization: `luma-api-key=${apiKey}`,
    },
    body: formData,
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(
      `Upload para Luma AI falhou: HTTP ${response.status}\n${errorBody}`
    );
  }

  const data = (await response.json()) as LumaCapture;
  return data.slug;
}

/**
 * Faz polling do status de um capture até completar ou falhar.
 */
async function pollCaptureStatus(
  slug: string,
  apiKey: string
): Promise<LumaCapture> {
  const startTime = Date.now();

  while (true) {
    const elapsed = Date.now() - startTime;

    if (elapsed > CONFIG.luma.timeoutMs) {
      throw new Error(
        `Timeout: processamento 3D excedeu ${CONFIG.luma.timeoutMs / 60000} minutos`
      );
    }

    const response = await fetch(`${CONFIG.luma.apiUrl}/captures/${slug}`, {
      headers: {
        Authorization: `luma-api-key=${apiKey}`,
      },
    });

    if (!response.ok) {
      throw new Error(`Polling falhou: HTTP ${response.status}`);
    }

    const capture = (await response.json()) as LumaCapture;

    if (capture.status === "complete") {
      return capture;
    }

    if (capture.status === "failed") {
      return capture;
    }

    const progressStr = capture.progress
      ? ` (${Math.round(capture.progress * 100)}%)`
      : "";
    const elapsedMin = (elapsed / 60000).toFixed(1);

    logger.info(
      "VIDEO",
      `  ⏳ Status: ${capture.status}${progressStr} — ${elapsedMin}min decorridos`
    );

    await sleep(CONFIG.luma.pollIntervalMs);
  }
}

// ─── Helpers ────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getMimeType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  const mimes: Record<string, string> = {
    ".mp4": "video/mp4",
    ".mov": "video/quicktime",
    ".avi": "video/x-msvideo",
    ".webm": "video/webm",
  };
  return mimes[ext] || "video/mp4";
}

import "dotenv/config";
import { CONFIG } from "./config.js";
import { logger } from "./utils/logger.js";
import { startWatcher, onImage, onVideo } from "./watcher.js";
import { processImage, onBatchComplete } from "./processors/image.js";
import { processVideo } from "./processors/video.js";
import { generateTour } from "./processors/tour.js";

// ─── Banner ─────────────────────────────────────────────────────

const BANNER = `
\x1b[36m\x1b[1m
   █████╗ ██████╗  ██████╗██╗  ██╗██╗      █████╗ ██████╗ ███████╗
  ██╔══██╗██╔══██╗██╔════╝██║  ██║██║     ██╔══██╗██╔══██╗██╔════╝
  ███████║██████╔╝██║     ███████║██║     ███████║██████╔╝███████╗
  ██╔══██║██╔══██╗██║     ██╔══██║██║     ██╔══██║██╔══██╗╚════██║
  ██║  ██║██║  ██║╚██████╗██║  ██║███████╗██║  ██║██████╔╝███████║
  ╚═╝  ╚═╝╚═╝  ╚═╝ ╚═════╝╚═╝  ╚═╝╚══════╝╚═╝  ╚═╝╚═════╝ ╚══════╝
\x1b[0m
  \x1b[90mVirtual Staging Engine — Corporate Real Estate AAA\x1b[0m
  \x1b[90m─────────────────────────────────────────────────\x1b[0m
`;

// ─── Bootstrap ──────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log(BANNER);

  // Configura nível de log
  logger.setLevel(CONFIG.logLevel);

  logger.info("CORE", "Inicializando Archlabs Engine...");
  logger.info("CORE", `Diretório de projetos: ${CONFIG.projectsRoot}`);
  logger.info("CORE", `Modelo ControlNet: ${CONFIG.replicate.model}`);
  logger.info("CORE", `Control Scale: ${CONFIG.controlnet.controlScale}`);
  logger.debug("CORE", `Prompt: ${CONFIG.controlnet.positivePrompt.substring(0, 60)}...`);

  // ── Verifica API keys ──
  checkApiKeys();

  // ── Registra handlers do pipeline ──

  // ETAPA 1: Fotos → Replicate ControlNet → Render
  onImage(processImage);

  // ETAPA 2: Vídeos → Luma AI → Malha 3D
  onVideo(processVideo);

  // ETAPA 3: Batch completo → Gerar Tour Virtual automaticamente
  onBatchComplete(async (projectRoot) => {
    try {
      await generateTour(projectRoot);
    } catch (err) {
      logger.error("CORE", `Falha na geração do tour: ${(err as Error).message}`);
    }
  });

  logger.info("CORE", "Pipeline registrado: [IMAGE → RENDER] [VIDEO → 3D] [BATCH → TOUR]");

  // ── Inicia o watcher ──
  const watcher = await startWatcher();

  // ── Graceful shutdown ──
  const shutdown = async () => {
    console.log(""); // newline após ^C
    logger.info("CORE", "Encerrando Archlabs...");
    await watcher.close();
    logger.info("CORE", "✓ Watcher encerrado. Até a próxima!");
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  logger.info("CORE", "✓ Archlabs Engine rodando. Ctrl+C para encerrar.");
  logger.info("CORE", "");
  logger.info("CORE", "📁 Para começar:");
  logger.info("CORE", "   1. Copie fotos (.jpg/.png) para: projetos/<NomeProjeto>/bruto/");
  logger.info("CORE", "   2. O render será salvo automaticamente em: projetos/<NomeProjeto>/renderizado/");
  logger.info("CORE", "   3. O tour virtual será gerado em: projetos/<NomeProjeto>/tour/");
  logger.info("CORE", "");
}

function checkApiKeys(): void {
  const replicateKey = process.env.REPLICATE_API_TOKEN;
  const lumaKey = process.env.LUMA_API_KEY;

  if (!replicateKey || replicateKey.includes("xxxx")) {
    logger.warn(
      "CORE",
      "⚠ REPLICATE_API_TOKEN não configurado — Etapa 1 (fotos) não funcionará"
    );
    logger.warn(
      "CORE",
      "  → Edite o .env: https://replicate.com/account/api-tokens"
    );
  } else {
    logger.info("CORE", "✓ Replicate API key configurada");
  }

  if (!lumaKey || lumaKey.trim() === "") {
    logger.warn(
      "CORE",
      "⚠ LUMA_API_KEY não configurado — Etapa 2 (vídeos 3D) não funcionará"
    );
  } else {
    logger.info("CORE", "✓ Luma AI API key configurada");
  }
}

main().catch((err) => {
  logger.error("CORE", `Erro fatal: ${err.message}`);
  process.exit(1);
});

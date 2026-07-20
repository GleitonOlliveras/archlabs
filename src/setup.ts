import fs from "node:fs/promises";
import path from "node:path";
import { CONFIG } from "./config.js";
import { logger } from "./utils/logger.js";

/**
 * Script de setup inicial.
 * Cria a estrutura de pastas de um projeto-exemplo para demonstração.
 */
async function setup(): Promise<void> {
  logger.setLevel("info");

  const exampleProject = "Faria_Lima_1200";
  const dirs = [
    path.join(CONFIG.projectsRoot, exampleProject, CONFIG.dirs.bruto),
    path.join(CONFIG.projectsRoot, exampleProject, CONFIG.dirs.renderizado),
    path.join(CONFIG.projectsRoot, exampleProject, CONFIG.dirs.tour),
  ];

  logger.info("SETUP", "Criando estrutura de pastas...");

  for (const dir of dirs) {
    await fs.mkdir(dir, { recursive: true });
    logger.info("SETUP", `  ✓ ${path.relative(process.cwd(), dir)}/`);
  }

  // Cria .env a partir do example se não existir
  const envPath = path.resolve(".", ".env");
  const envExamplePath = path.resolve(".", ".env.example");

  try {
    await fs.access(envPath);
    logger.info("SETUP", "  ✓ .env já existe");
  } catch {
    try {
      await fs.copyFile(envExamplePath, envPath);
      logger.info("SETUP", "  ✓ .env criado a partir de .env.example");
    } catch {
      logger.warn("SETUP", "  ⚠ .env.example não encontrado — crie o .env manualmente");
    }
  }

  console.log("");
  logger.info("SETUP", "✅ Setup completo! Estrutura criada:");
  console.log(`
    ${CONFIG.projectsRoot}/
    └── ${exampleProject}/
        ├── bruto/         ← Coloque suas fotos e vídeos aqui
        ├── renderizado/   ← IA salvará os renders aqui
        └── tour/          ← Tour virtual será gerado aqui
  `);
  logger.info("SETUP", "Próximo passo: configure o .env com sua chave da Replicate");
  logger.info("SETUP", "Depois execute: npm run dev");
}

setup().catch((err) => {
  logger.error("SETUP", `Erro: ${err.message}`);
  process.exit(1);
});

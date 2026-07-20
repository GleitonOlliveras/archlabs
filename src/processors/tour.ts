import fs from "node:fs/promises";
import path from "node:path";
import { CONFIG } from "../config.js";
import { logger } from "../utils/logger.js";

// ─── Tipos do Data.json ────────────────────────────────────────

interface ImagePair {
  id: string;
  bruto: string;
  render: string;
  label: string;
}

interface MeshAsset {
  id: string;
  directory: string;
  files: string[];
  label: string;
}

interface TourData {
  projectName: string;
  generatedAt: string;
  imagePairs: ImagePair[];
  meshAssets: MeshAsset[];
}

// ─── Processador Principal ──────────────────────────────────────

/**
 * ETAPA 3 — Motor do Tour Virtual
 *
 * Pipeline:
 * 1. Escaneia /bruto/ e /renderizado/ do projeto
 * 2. Correlaciona pares: foto.jpg ↔ RENDER-foto.jpg
 * 3. Identifica malhas 3D (MESH-xxx/)
 * 4. Gera data.json com todos os pares e assets
 * 5. Copia template HTML/CSS/JS para /tour/
 */
export async function generateTour(projectRoot: string): Promise<void> {
  const projectName = path.basename(projectRoot);
  const brutoDir = path.join(projectRoot, CONFIG.dirs.bruto);
  const renderDir = path.join(projectRoot, CONFIG.dirs.renderizado);
  const tourDir = path.join(projectRoot, CONFIG.dirs.tour);

  logger.info("TOUR", `🏠 Gerando tour virtual: [${projectName}]`);

  // ── 1. Correlacionar pares de imagens ──
  logger.info("TOUR", "  ↳ Correlacionando pares bruto ↔ renderizado...");

  const brutoFiles = await listFiles(brutoDir);
  const renderFiles = await listFiles(renderDir);

  const imagePairs: ImagePair[] = [];
  let pairIndex = 0;

  for (const brutoFile of brutoFiles) {
    const ext = path.extname(brutoFile).toLowerCase();

    // Somente imagens
    if (!CONFIG.extensions.images.includes(ext as any)) continue;

    const renderName = `${CONFIG.renderPrefix}${brutoFile}`;
    if (renderFiles.includes(renderName)) {
      pairIndex++;
      imagePairs.push({
        id: `pair-${pairIndex}`,
        bruto: brutoFile,
        render: renderName,
        label: formatLabel(brutoFile),
      });

      logger.debug("TOUR", `  ✓ Par ${pairIndex}: ${brutoFile} ↔ ${renderName}`);
    } else {
      logger.warn("TOUR", `  ⚠ Sem render para: ${brutoFile}`);
    }
  }

  logger.info("TOUR", `  Encontrados ${imagePairs.length} pares de imagens`);

  // ── 2. Identificar malhas 3D ──
  const meshAssets: MeshAsset[] = [];
  const renderEntries = await fs.readdir(renderDir, { withFileTypes: true });

  for (const entry of renderEntries) {
    if (entry.isDirectory() && entry.name.startsWith("MESH-")) {
      const meshDir = path.join(renderDir, entry.name);
      const meshFiles = await listFiles(meshDir);

      if (meshFiles.length > 0) {
        meshAssets.push({
          id: entry.name,
          directory: entry.name,
          files: meshFiles,
          label: formatLabel(entry.name.replace("MESH-", "")),
        });

        logger.debug("TOUR", `  ✓ Malha 3D: ${entry.name}/ (${meshFiles.length} arquivos)`);
      }
    }
  }

  logger.info("TOUR", `  Encontradas ${meshAssets.length} malhas 3D`);

  // ── 3. Gerar data.json ──
  const tourData: TourData = {
    projectName,
    generatedAt: new Date().toISOString(),
    imagePairs,
    meshAssets,
  };

  await fs.mkdir(tourDir, { recursive: true });

  const dataPath = path.join(tourDir, CONFIG.tour.dataFile);
  await fs.writeFile(dataPath, JSON.stringify(tourData, null, 2), "utf-8");
  logger.info("TOUR", `  ✓ Gerado: ${CONFIG.tour.dataFile}`);

  // ── 4. Copiar assets das imagens para o tour ──
  logger.info("TOUR", "  ↳ Copiando imagens para o tour...");

  const tourImagesDir = path.join(tourDir, "images");
  await fs.mkdir(tourImagesDir, { recursive: true });

  for (const pair of imagePairs) {
    // Copiar bruto
    await fs.copyFile(
      path.join(brutoDir, pair.bruto),
      path.join(tourImagesDir, pair.bruto)
    );
    // Copiar render
    await fs.copyFile(
      path.join(renderDir, pair.render),
      path.join(tourImagesDir, pair.render)
    );
  }

  // Copiar meshes para o tour
  if (meshAssets.length > 0) {
    const tourMeshesDir = path.join(tourDir, "meshes");
    await fs.mkdir(tourMeshesDir, { recursive: true });

    for (const mesh of meshAssets) {
      const srcDir = path.join(renderDir, mesh.directory);
      const destDir = path.join(tourMeshesDir, mesh.directory);
      await fs.mkdir(destDir, { recursive: true });

      for (const file of mesh.files) {
        await fs.copyFile(path.join(srcDir, file), path.join(destDir, file));
      }
    }
  }

  // ── 5. Copiar template do tour ──
  logger.info("TOUR", "  ↳ Instalando template do tour virtual...");
  await copyTemplate(tourDir);

  logger.info(
    "TOUR",
    `  ✅ Tour virtual gerado com sucesso em: ${path.relative(projectRoot, tourDir)}/`
  );
  logger.info(
    "TOUR",
    `  📂 Abra ${path.join(tourDir, "index.html")} no navegador para visualizar`
  );
}

// ─── Template Copy ──────────────────────────────────────────────

async function copyTemplate(tourDir: string): Promise<void> {
  const templateDir = CONFIG.templatesDir;

  try {
    const templateFiles = await listFiles(templateDir);

    for (const file of templateFiles) {
      const src = path.join(templateDir, file);
      const dest = path.join(tourDir, file);

      // Não sobrescrever data.json nem imagens
      if (file === CONFIG.tour.dataFile) continue;
      if (file.startsWith("images/")) continue;

      await fs.copyFile(src, dest);
      logger.debug("TOUR", `  ✓ Copiado: ${file}`);
    }
  } catch (err) {
    logger.error(
      "TOUR",
      `Template não encontrado em: ${templateDir}\n` +
        `  Execute 'npm run setup' primeiro ou verifique o diretório de templates.`
    );
    throw err;
  }
}

// ─── Helpers ────────────────────────────────────────────────────

async function listFiles(dir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir);
    return entries.filter((f) => !f.startsWith("."));
  } catch {
    return [];
  }
}

function formatLabel(filename: string): string {
  return path
    .basename(filename, path.extname(filename))
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

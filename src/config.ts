import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Configuração central do Archlabs.
 * Todos os paths, modelos de IA e constantes ficam aqui.
 */
export const CONFIG = {
  /** Raiz do diretório de projetos monitorado */
  projectsRoot: path.resolve(
    process.env.PROJECTS_ROOT || path.join(__dirname, "..", "projetos")
  ),

  /** Subdiretórios dentro de cada projeto */
  dirs: {
    bruto: "bruto",
    renderizado: "renderizado",
    tour: "tour",
  } as const,

  /** Extensões monitoradas */
  extensions: {
    images: [".jpg", ".jpeg", ".png"],
    videos: [".mp4", ".mov"],
  } as const,

  /** Prefixo dos arquivos renderizados */
  renderPrefix: "RENDER-",

  /** Diretório dos templates do tour virtual */
  templatesDir: path.resolve(__dirname, "..", "templates", "tour"),

  // ─── Configuração do Replicate ──────────────────────────────

  replicate: {
    /**
     * Modelo ControlNet Depth para imagem-para-imagem.
     * Aceita a foto bruta e extrai profundidade internamente.
     * Formato: "owner/model" ou "owner/model:version"
     */
    model: (process.env.REPLICATE_MODEL ||
      "jagilley/controlnet-depth2img") as `${string}/${string}`,

    /** Passos de inferência (mais = melhor qualidade, mais lento) */
    steps: 30,

    /** Guidance scale — aderência ao prompt (7-12 é o sweet spot) */
    guidanceScale: 7.5,

    /** Resolução máxima para envio à API (otimiza custo/velocidade) */
    maxResolution: 1024,

    /** Parâmetros extras opcionais para o modelo */
    extraInput: {} as Record<string, unknown>,
  },

  // ─── Configuração do ControlNet ─────────────────────────────

  controlnet: {
    /** Escala de controle — preserva geometria real do imóvel */
    controlScale: 0.85,

    /** Prompt positivo para corporate AAA */
    positivePrompt: [
      "High-end luxury corporate office",
      "premium corporate real estate style",
      "architectural photography",
      "photorealistic 8k",
      "ultra-detailed",
      "warm premium lighting",
      "sleek wooden executive desks",
      "ergonomic mesh chairs",
      "minimalist open space layout",
      "glass partition meeting rooms",
      "corporate AAA standard",
    ].join(", "),

    /** Prompt negativo */
    negativePrompt: [
      "bad quality",
      "deformed",
      "blurry",
      "cheap furniture",
      "residential",
      "bedroom",
      "kitchen",
      "distorted geometry",
      "low resolution",
    ].join(", "),
  },

  // ─── Configuração do Luma AI (Etapa 2) ──────────────────────

  luma: {
    /** URL base da API Luma AI */
    apiUrl: "https://api.lumalabs.ai/dream-machine/v1",

    /** Intervalo de polling em ms (verificar status do job) */
    pollIntervalMs: 15_000,

    /** Timeout máximo para processamento 3D (30 min) */
    timeoutMs: 30 * 60 * 1000,
  },

  // ─── Tour Virtual ──────────────────────────────────────────

  tour: {
    /** Nome do arquivo de dados gerado */
    dataFile: "data.json",

    /** Gerar tour automaticamente ao completar lote de fotos */
    autoGenerate: true,
  },

  /** Nível de log */
  logLevel: (process.env.LOG_LEVEL || "info") as
    | "debug"
    | "info"
    | "warn"
    | "error",
} as const;

export type ProjectDirs = typeof CONFIG.dirs;

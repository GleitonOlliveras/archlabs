/**
 * Logger utilitário com níveis e prefixos coloridos.
 * Mantém output limpo no terminal durante o watch.
 */

type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const LEVEL_COLORS: Record<LogLevel, string> = {
  debug: "\x1b[90m",  // cinza
  info: "\x1b[36m",   // ciano
  warn: "\x1b[33m",   // amarelo
  error: "\x1b[31m",  // vermelho
};

const RESET = "\x1b[0m";
const BOLD = "\x1b[1m";

let currentLevel: LogLevel = "info";

function setLevel(level: LogLevel): void {
  currentLevel = level;
}

function timestamp(): string {
  return new Date().toLocaleTimeString("pt-BR", { hour12: false });
}

function log(level: LogLevel, tag: string, message: string, meta?: unknown): void {
  if (LEVEL_PRIORITY[level] < LEVEL_PRIORITY[currentLevel]) return;

  const color = LEVEL_COLORS[level];
  const prefix = `${color}${BOLD}[${level.toUpperCase()}]${RESET}`;
  const time = `\x1b[90m${timestamp()}${RESET}`;
  const tagStr = `\x1b[35m[${tag}]${RESET}`;

  console.log(`${time} ${prefix} ${tagStr} ${message}`);
  if (meta !== undefined) {
    console.log(`       ${JSON.stringify(meta, null, 2)}`);
  }
}

export const logger = {
  setLevel,
  debug: (tag: string, msg: string, meta?: unknown) => log("debug", tag, msg, meta),
  info: (tag: string, msg: string, meta?: unknown) => log("info", tag, msg, meta),
  warn: (tag: string, msg: string, meta?: unknown) => log("warn", tag, msg, meta),
  error: (tag: string, msg: string, meta?: unknown) => log("error", tag, msg, meta),
};

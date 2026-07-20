import { logger } from "./logger.js";

/**
 * Faz download de uma URL e retorna o conteúdo como Buffer.
 * Usa fetch nativo do Node (>=18). Segue redirects automaticamente.
 */
export async function downloadBuffer(url: string): Promise<Buffer> {
  logger.debug("DOWNLOAD", `Baixando: ${url.substring(0, 80)}...`);

  const response = await fetch(url, {
    redirect: "follow",
    headers: {
      "User-Agent": "Archlabs/1.0",
    },
  });

  if (!response.ok) {
    throw new Error(
      `Download falhou: HTTP ${response.status} ${response.statusText}`
    );
  }

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  logger.debug("DOWNLOAD", `✓ ${(buffer.length / 1024).toFixed(0)} KB baixados`);
  return buffer;
}

/**
 * Extrai a URL de imagem do output do Replicate.
 *
 * O Replicate retorna outputs em formatos variados dependendo do modelo:
 * - string (URL direta)
 * - string[] (array de URLs — pega a primeira)
 * - FileOutput (objeto com .url())
 * - objeto com campo .output ou .image
 */
export function extractOutputUrl(output: unknown): string {
  // String direta
  if (typeof output === "string") {
    return output;
  }

  // Array — pega o primeiro elemento
  if (Array.isArray(output)) {
    const first = output[0];
    if (typeof first === "string") return first;
    if (first && typeof first === "object" && "url" in first) {
      return String((first as { url: () => string }).url());
    }
    throw new Error(`Output array vazio ou formato inesperado`);
  }

  // FileOutput ou objeto com url()
  if (output && typeof output === "object") {
    if ("url" in output && typeof (output as any).url === "function") {
      return String((output as any).url());
    }
    if ("url" in output && typeof (output as any).url === "string") {
      return (output as any).url;
    }
    // Tenta campos comuns
    for (const key of ["output", "image", "result"]) {
      if (key in output && typeof (output as any)[key] === "string") {
        return (output as any)[key];
      }
    }
  }

  throw new Error(
    `Formato de output do Replicate não reconhecido: ${JSON.stringify(output).substring(0, 200)}`
  );
}

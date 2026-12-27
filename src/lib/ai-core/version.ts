/** M8: as peças comuns da versão das duas IAs. Cada IA diz o que entra no código dela. */

/** Doze caracteres do SHA-256: o suficiente para distinguir versões, sem guardar o texto. */
export async function shortHash(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 12);
}

/** Geração do sistema no ar (milissegundos da publicação); fora dela, `dev`. */
export const appBuild = (): string =>
  typeof __APP_BUILD_ID__ === "string" && /^\d{1,20}$/.test(__APP_BUILD_ID__)
    ? __APP_BUILD_ID__
    : "dev";

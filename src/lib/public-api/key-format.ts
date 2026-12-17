/**
 * Formato e resumo das chaves da API de leitura. O banco guarda só o resumo SHA-256 (`key_hash`) e o começo
 * visível (`key_prefix`); a chave inteira aparece UMA vez, na criação, e nunca mais pode ser lida.
 */
export const API_KEY_PREFIX = "cia_live_";
const KEY_BODY = /^[a-f0-9]{64}$/;
/** Quantos caracteres da chave ficam visíveis no painel para identificá-la. */
export const API_KEY_VISIBLE_CHARS = API_KEY_PREFIX.length + 6;

function toHex(bytes: Uint8Array): string {
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return out;
}

/** Chave nova: prefixo fixo + 256 bits aleatórios. */
export function generateApiKey(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return `${API_KEY_PREFIX}${toHex(bytes)}`;
}

export function isWellFormedApiKey(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(API_KEY_PREFIX) && KEY_BODY.test(value.slice(API_KEY_PREFIX.length));
}

export async function hashApiKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return toHex(new Uint8Array(digest));
}

export function visiblePrefix(key: string): string {
  return key.slice(0, API_KEY_VISIBLE_CHARS);
}

/** Tira espaços e aspas que sobram quando a chave é colada em outra ferramenta. */
function cleanKey(raw: string): string | null {
  const key = raw.trim().replace(/^["'`]+|["'`]+$/g, "").trim();
  return isWellFormedApiKey(key) ? key : null;
}

/**
 * Lê a chave do pedido. Aceita `Authorization: Bearer <chave>`, `Authorization: <chave>` e `X-API-Key: <chave>`
 * (cada ferramenta de integração manda de um jeito). A chave em si continua exata: prefixo + 64 dígitos.
 */
export function bearerApiKey(header: string | null | undefined, apiKeyHeader?: string | null): string | null {
  if (typeof header === "string" && header.trim()) {
    const m = /^Bearer\s+(.+)$/i.exec(header.trim());
    return cleanKey(m?.[1] ?? header);
  }
  return typeof apiKeyHeader === "string" ? cleanKey(apiKeyHeader) : null;
}

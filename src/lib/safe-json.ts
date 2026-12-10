/**
 * Lê um objeto JSON vindo de serviço externo (resposta de modelo, gateway) sem deixar um payload
 * malformado derrubar a função de servidor (Fase 26, 09/12/2026). Devolve `null` quando o texto não é
 * JSON válido OU não é um objeto (ex.: `null`, `[]`, `"texto"`), para o chamador cair no próprio fallback.
 */
export function parseJsonObject<T extends object = Record<string, unknown>>(
  raw: string | null | undefined,
): T | null {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  try {
    const v: unknown = JSON.parse(raw);
    return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as T) : null;
  } catch {
    /* silent — malformed JSON string returns null */
    return null;
  }
}

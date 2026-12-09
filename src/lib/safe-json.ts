/**
 * Lê um objeto JSON vindo de serviço externo (resposta de modelo, gateway) sem deixar um payload
 * malformado derrubar a função de servidor (Fase 26, 09/12/2026). Devolve `null` quando o texto não é
 * JSON válido OU não é um objeto (ex.: `null`, `[]`, `"texto"`), para o chamador cair no próprio fallback.
 */
export function parseJsonObject(raw: string | null | undefined): Record<string, unknown> | null {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  try {
    const v: unknown = JSON.parse(raw);
    return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

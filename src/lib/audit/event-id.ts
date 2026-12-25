import { createHash } from "node:crypto";

/** Id fixo de um evento: o mesmo tipo e a mesma chave dão sempre o mesmo id, e a tabela recusa a repetição. */
export function eventIdFor(eventType: string, key: string): string {
  const h = createHash("sha256").update(`${eventType}:${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

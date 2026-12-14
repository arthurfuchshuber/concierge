import type { AssistantMessage } from "@/lib/assistant-types";

/**
 * Junta histórico gravado e mensagens desta sessão sem repetir nada (14/12/2026).
 *  - mesmo id = mesma mensagem (vale também entre páginas antigas e a página atual);
 *  - a bolha provisória de uma pergunta (`optimistic`: id local → texto) é absorvida por UMA pergunta gravada com
 *    o mesmo texto, enviada a partir de 2 minutos antes dela (folga para o relógio do aparelho).
 */
export function mergeAssistantMessages(
  older: AssistantMessage[],
  current: AssistantMessage[],
  live: AssistantMessage[],
  optimistic: ReadonlyMap<string, string>,
): AssistantMessage[] {
  const out: AssistantMessage[] = [];
  const seen = new Set<string>();
  for (const m of [...older, ...current]) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    out.push(m);
  }
  const absorbed = new Set<string>();
  for (const m of live) {
    if (seen.has(m.id)) continue;
    const text = optimistic.get(m.id);
    if (text !== undefined) {
      const since = Date.parse(m.createdAt) - 120_000;
      const twin = out.find(
        (h) =>
          h.role === "user" &&
          !absorbed.has(h.id) &&
          h.content.trim() === text &&
          Date.parse(h.createdAt) >= since,
      );
      if (twin) {
        absorbed.add(twin.id);
        continue;
      }
    }
    seen.add(m.id);
    out.push(m);
  }
  return out;
}

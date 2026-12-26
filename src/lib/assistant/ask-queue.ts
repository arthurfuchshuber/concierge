// Fila de envio do chat do Assistente (rajada, 26/12/2026): regras puras, sem tela.
import type { AssistantMessage } from "@/lib/assistant-types";

export interface QueuedAsk {
  /** Id da mensagem, já o definitivo: a tela gera, o servidor grava com ele. */
  id: string;
  text: string;
  /** Já está gravada na conversa. */
  saved: boolean;
  /** Vai com foto ou arquivo: cada pergunta leva um só. */
  hasFile: boolean;
}

/**
 * O próximo turno: as mensagens já gravadas, juntas, respondidas pela última. Uma segunda foto ou arquivo abre outro
 * turno, e mensagem que não foi gravada vai sozinha, pelo envio de sempre (que grava na chegada).
 */
export function nextBatch<T extends QueuedAsk>(queue: readonly T[]): T[] {
  if (!queue.length) return [];
  if (!queue[0]!.saved) return [queue[0]!];
  const batch: T[] = [];
  let files = 0;
  for (const item of queue) {
    if (!item.saved) break;
    if (item.hasFile && ++files > 1) break;
    batch.push(item);
  }
  return batch;
}

/**
 * A mensagem que pode estar sem resposta. Quase sempre é a última da conversa; na rajada, a resposta anterior sai
 * DEPOIS da mensagem que ainda espera, então vale a pergunta mais recente que o servidor diz estar aberta.
 */
export function openQuestion(
  messages: readonly AssistantMessage[],
  settled: ReadonlySet<string> = new Set(),
): AssistantMessage | undefined {
  const last = messages[messages.length - 1];
  if (!last || last.role === "user") return last;
  const asked = [...messages].reverse().find((m) => m.role === "user");
  return asked && !settled.has(asked.id) && (asked.queued || asked.turnStatus) ? asked : last;
}

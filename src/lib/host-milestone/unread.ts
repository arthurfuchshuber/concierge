/**
 * Fala da equipe que a IA não conseguiu ler (M7.5.58): provedor fora do ar ou resposta fora do formato duas vezes. A
 * afirmação não se perde nem é decidida por palavra: vira evento com o id da mensagem, e a rotina que já roda a cada
 * poucos minutos relê a MESMA mensagem. Aqui só a conta de quando reler. Puro.
 */
export const HOST_UNREAD_EVENT = "guest_ai.host_milestone_unread";
export const HOST_REREAD_EVENT = "guest_ai.host_milestone_reread";
/** Fecha o assunto: lida (com o resultado) ou esgotada (o card segue pendente no painel). */
export const HOST_READ_CLOSED_EVENT = "guest_ai.host_milestone_read_closed";

/** Espera antes de cada releitura, contada da tentativa anterior. O tamanho é o limite de tentativas. */
export const HOST_REREAD_WAIT_MS: readonly number[] = [5, 15, 60, 240].map((m) => m * 60_000);
/** Janela em que a rotina procura pendências: cobre todas as esperas, com folga para a rotina parada. */
export const HOST_UNREAD_LOOKBACK_MS = 24 * 60 * 60_000;

export interface MilestoneEvent {
  event_type: string;
  entity_id: string | null;
  conversation_id: string | null;
  created_at: string;
}

export interface RereadPlan {
  messageId: string;
  conversationId: string;
  /** 1, 2, 3… */
  attempt: number;
  last: boolean;
}

/** Mensagens com releitura vencida, da mais antiga para a mais nova. Encerradas e esgotadas ficam de fora. */
export function planRereads(events: readonly MilestoneEvent[], nowMs: number): RereadPlan[] {
  const byMessage = new Map<string, MilestoneEvent[]>();
  for (const e of events)
    if (e.entity_id && e.conversation_id)
      byMessage.set(e.entity_id, [...(byMessage.get(e.entity_id) ?? []), e]);
  const due: Array<RereadPlan & { since: number }> = [];
  for (const [messageId, list] of byMessage) {
    const first = list.find((e) => e.event_type === HOST_UNREAD_EVENT);
    if (!first || list.some((e) => e.event_type === HOST_READ_CLOSED_EVENT)) continue;
    const done = list.filter((e) => e.event_type === HOST_REREAD_EVENT).length;
    const wait = HOST_REREAD_WAIT_MS[done];
    if (wait === undefined) continue;
    const latest = Math.max(...list.map((e) => Date.parse(e.created_at)));
    if (!(nowMs - latest >= wait)) continue;
    due.push({
      messageId,
      conversationId: first.conversation_id!,
      attempt: done + 1,
      last: done + 1 === HOST_REREAD_WAIT_MS.length,
      since: Date.parse(first.created_at),
    });
  }
  return due.sort((a, b) => a.since - b.since).map(({ since: _s, ...p }) => p);
}

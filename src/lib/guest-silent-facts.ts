/**
 * LEITURA EM SILÊNCIO (M7.5.38, 25/12/2026; decisão do titular: "Sim, ler em silêncio"). Regras puras.
 *
 * Com a equipe atendendo, a IA continua calada, mas lê o que o hóspede escreve no dia da entrada e no da saída e dá a
 * baixa. Aqui fica só QUANDO ler (fatos: pausa, reserva, dia local, card). Se houve entrada ou saída, quem julga é a IA.
 */
import { isPausedNow } from "@/lib/chat/pause";
import { cardBlock, isEntryDay, localDate, reservationBlock } from "@/lib/guest-ai/ops/policy";
import type { OpsState } from "@/lib/guest-ai/data/ops-state.server";
import type { StayPhase } from "@/lib/guest-ai/types";

export type SilentKind = "checkin" | "checkout";

/**
 * `silent`: a equipe atende e a IA está calada (M7.5.38). `after_reply`: a IA respondeu e não registrou a entrada
 * (M7.5.39); só a entrada, com a estadia já aberta, e sem exigir pausa.
 */
export type SilentMode = "silent" | "after_reply";

/** Leituras pagas por conversa e por dia local do imóvel, somando os dois modos. */
export const SILENT_READS_PER_DAY = 10;

/**
 * Falas seguidas do hóspede com até este intervalo formam um conjunto só. Cobre o respiro e a leitura inteira: a fala
 * anterior pode ter sido dispensada (ou descartada no meio) porque esta chegou, e o fato dela não pode se perder.
 */
export const SILENT_BURST_GAP_MS = 30_000;

/** Que baixas cabem agora? `[]` ⇒ nenhuma leitura (custo zero). Só fatos, no fuso do imóvel. */
export function silentKinds(state: OpsState, p: { phase: StayPhase; timezone: string | null; now: Date; mode?: SilentMode }): SilentKind[] {
  const c = state.conversation;
  const afterReply = p.mode === "after_reply";
  if (!c || (afterReply && p.phase !== "in_stay")) return [];
  if (!afterReply && !isPausedNow({ ai_paused: c.aiPaused, paused_until: c.pausedUntil }, p.now.getTime())) return [];
  if (!state.cards || reservationBlock({ reservation: state.reservation, phase: p.phase, timezone: p.timezone })) return [];
  const { checkinDate, checkoutDate } = state.reservation!;
  const out: SilentKind[] = [];
  // Espera do anfitrião: a IA não tem o que acrescentar. A da própria IA segue lida, porque a conversa pode desfazê-la.
  if (isEntryDay(p.now, p.timezone, checkinDate) && !cardBlock(state.cards.checkin, p.now) && state.cards.checkin?.standby !== "host") out.push("checkin");
  if (!afterReply && !!checkoutDate && localDate(p.now, p.timezone!) === checkoutDate && !cardBlock(state.cards.checkout, p.now)) out.push("checkout");
  return out;
}

/**
 * Primeira fala do conjunto, contado para trás a partir da mensagem que disparou a leitura. `null` ⇒ ela não está no
 * histórico carregado como fala do hóspede (atrasado ou incompleto): sem essa prova, uma fala antiga passaria por atual.
 */
export function silentBurstStart(
  entries: ReadonlyArray<{ messageId: string; speaker: string; at: string }>,
  triggerId: string,
): string | null {
  const guest = entries.filter((e) => e.speaker === "guest");
  let i = guest.findIndex((e) => e.messageId === triggerId);
  while (i > 0 && Date.parse(guest[i]!.at) - Date.parse(guest[i - 1]!.at) <= SILENT_BURST_GAP_MS) i -= 1;
  return guest[i]?.messageId ?? null;
}

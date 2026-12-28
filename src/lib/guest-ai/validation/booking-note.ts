/**
 * Mensagem escrita no ato da reserva (casos de 17/11/2026; M7.5.52, 26/12/2026).
 *
 * No Airbnb, quem reserva costuma deixar uma nota ao anfitrião (motivo da viagem, quem vem, um boa-noite). A plataforma
 * e as mensagens programadas da conta já confirmam e recepcionam; a nota sem pergunta nem pedido não pede resposta.
 *
 * Até 26/12 quem concedia o silêncio era uma lista de palavras: "precisamos de hospedagem", escrito por quem acabara de
 * reservar, contava como pedido e a IA repetia a confirmação. Agora este arquivo só diz, por FATOS, que o turno está no
 * momento da reserva e pode ser relido; quem decide enviar ou calar é a IA (`turn/silence-reread.server.ts`).
 *
 * Nunca vão à releitura: qualquer `?` (regra do titular, 17/11: "tudo bem?" é pergunta), mídia, problema, emergência,
 * alteração formal, encaminhamento, compromisso, credencial e marco de hospitalidade. Funções puras.
 */
import { decisionSignals, type ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import type { HistoryResult } from "@/lib/guest-ai/history";
import type { InquiryDetails, StayPhase } from "@/lib/guest-ai/types";

/** Janela da reserva recém-feita (as 3 primeiras horas). */
export const BOOKING_NOTE_WINDOW_MINUTES = 180;

/** `reservada` = reserva recém-feita e vinculada; `pedido` = pedido enviado, aceito ou não. */
export type BookingMoment = "reservada" | "pedido";

const NEVER_REREAD_INTENTS = new Set(["problem_report", "emergency", "formal_change_request"]);

/** Em que momento da reserva o turno está; `null` = fora dele. Consulta comum nunca é momento de reserva. */
export function bookingMoment(p: {
  phase: StayPhase | null | undefined;
  linked: boolean;
  bookedMinutesAgo: number | null | undefined;
  inquiryKind: InquiryDetails["kind"] | "none" | "unknown";
  requestOutcome?: InquiryDetails["requestOutcome"];
}): BookingMoment | null {
  if (p.linked) {
    const m = p.bookedMinutesAgo;
    if (p.phase !== "pre_stay" && p.phase !== "in_stay") return null;
    return typeof m === "number" && Number.isFinite(m) && m >= 0 && m <= BOOKING_NOTE_WINDOW_MINUTES
      ? "reservada"
      : null;
  }
  // Sem evento (`none`) também é pedido: o da consulta chega sempre ANTES da mensagem (36 de 36 em dezembro) e o do pedido,
  // depois dela, ou nem chega enquanto a plataforma confere a identidade (caso de 28/12). Evento sem tipo é consulta.
  // `none` exige leitura concluída; se ela falhou (`unknown`), não se classifica e a resposta segue.
  // Pedido recusado não tem reserva a caminho: segue a conversa comum.
  if (p.requestOutcome === "declined") return null;
  return p.phase === "inquiry" &&
    (p.inquiryKind === "reservation_request" || p.inquiryKind === "none")
    ? "pedido"
    : null;
}

/** Mensagens do hóspede que formam o turno atual (as últimas, depois da última fala de outra pessoa). */
function currentGuestEntries(history: HistoryResult) {
  if (!history || history.status !== "available") return [];
  const out = [];
  for (let i = history.entries.length - 1; i >= 0; i--) {
    const e = history.entries[i]!;
    if (e.speaker !== "guest") break;
    out.push(e);
  }
  return out;
}

/** Ninguém nosso falou ainda? Só no primeiro contato a falta de evento diz que é um pedido. Mensagem automática não conta. */
export function isFirstContact(history: HistoryResult): boolean {
  return (
    history.status === "available" &&
    history.entries.every((e) => e.speaker === "guest" || e.speaker === "system")
  );
}

/** A resposta deste turno pode passar pela releitura do momento da reserva? Só fatos, nenhuma palavra. */
export function canRereadBookingNote(d: ModelDecision, history: HistoryResult): boolean {
  // contrato sem `shouldReply` (v1) não admite silêncio
  if (d.shouldReply === undefined || d.strategy === "silence" || d.reply.trim().length === 0)
    return false;
  const sig = decisionSignals(d);
  if (sig.intents.some((i) => NEVER_REREAD_INTENTS.has(i))) return false;
  if (d.handoff.needed || d.commitments.length > 0 || d.credentialIntent !== "none") return false;
  if (sig.formalChangeRequests.length > 0 || sig.hospitalityMilestone !== null) return false;
  const current = currentGuestEntries(history);
  return current.length > 0 && !current.some((e) => e.media !== null || e.text.includes("?"));
}

/**
 * NOTA ESCRITA JUNTO DO PEDIDO DE RESERVA (M7.5.22, 24/12/2026). No pedido de reserva (não instantânea) a nota do
 * hóspede chega antes do evento do pedido, e a reserva aceita só aparece 38 a 119 s depois: a espera inicial
 * (`BOOKING_LINK_WAIT_MS`) vence, o turno nasce como consulta e a trava da nota (`bookingNoteSilence`, só `pre_stay`)
 * não vale. Aqui o canal reconfere o estado ANTES de entregar, e só para resposta a uma nota sem pergunta nem pedido:
 *  - reserva vinculada durante o turno, ou pedido com aceite registrado ⇒ `silence` (a mesma regra da nota);
 *  - pedido ainda pendente ⇒ relê a cada `stepMs` até o prazo; vencido o prazo ⇒ `send`;
 *  - consulta, pedido recusado, nenhum evento ou falha de leitura ⇒ `send`, na hora.
 * Não decide nada sobre humano ou mensagem nova: a barreira pré-envio continua sendo a autoridade e roda depois.
 */
import type { InquiryDetails } from "@/lib/guest-ai/types";

/** Prazo contado do INÍCIO do turno; a requisição do turno tem 150 s (`dispatch_guest_ai_turn`). */
export const BOOKING_NOTE_HOLD_DEADLINE_MS = 125_000;
export const BOOKING_NOTE_HOLD_STEP_MS = 3_000;
/** Uma conferência que não volta nesse tempo conta como falha de leitura (envia): o banco lento nunca prende a resposta. */
export const BOOKING_NOTE_READ_MAX_MS = 5_000;

export type NoteRequestState = Pick<InquiryDetails, "kind" | "isPendingApproval" | "requestOutcome"> | null;

/** Decisão pura de uma conferência. */
export function bookingNoteStep(s: { linked: boolean; request: NoteRequestState }): "silence" | "wait" | "send" {
  if (s.linked) return "silence";
  if (s.request?.kind !== "reservation_request") return "send";
  if (s.request.requestOutcome === "accepted") return "silence";
  return s.request.isPendingApproval === true ? "wait" : "send";
}

export interface BookingNoteHoldDeps {
  /** Reserva vinculada à conversa agora; lança em falha de leitura. */
  readLinked: () => Promise<boolean>;
  readRequest: () => Promise<NoteRequestState>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  readMaxMs?: number;
}

async function within<T>(ms: number, read: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      read(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("read_timeout")), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Cada volta relê o estado. `deadlineAt` já vencido (ou fora do turno longo) ⇒ uma conferência só, sem espera. */
export async function holdBookingNoteReply(deadlineAt: number, d: BookingNoteHoldDeps, stepMs = BOOKING_NOTE_HOLD_STEP_MS): Promise<"silence" | "send"> {
  const now = d.now ?? Date.now;
  const sleep = d.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  try {
    for (;;) {
      const step = await within(d.readMaxMs ?? BOOKING_NOTE_READ_MAX_MS, async () => {
        const linked = await d.readLinked();
        return bookingNoteStep({ linked, request: linked ? null : await d.readRequest() });
      });
      if (step !== "wait") return step;
      if (now() + stepMs > deadlineAt) return "send";
      await sleep(stepMs);
    }
  } catch {
    return "send";
  }
}

/**
 * Relógio MOSTRADO à IA: o da primeira tentativa vale o turno inteiro. Um minuto a mais já mudaria o começo da mensagem
 * e impediria o reaproveitamento da leitura (`GUEST_AI_RETRY_AT_END`). Fase, travas e credenciais seguem o relógio real.
 * Virou o dia ⇒ vale o relógio novo. Dado que mudou de fato, inclusive a reserva, entra sempre o novo.
 */
import type { ConversationContext } from "@/lib/guest-ai/orchestrator/contracts";

type Anchor = NonNullable<ConversationContext["guest"]["now"]>;

/** Um por turno. */
export function shownClockKeeper(): (ctx: ConversationContext) => ConversationContext {
  let first: { now: Anchor; reservationId: string | null; bookedMinutesAgo: number | null | undefined } | null = null;
  return (ctx) => {
    const { now, stay } = ctx.guest;
    if (!now) return ctx;
    if (!first || first.now.localDate !== now.localDate) {
      first = { now, reservationId: stay?.reservationId ?? null, bookedMinutesAgo: stay?.bookedMinutesAgo };
      return ctx;
    }
    const booked = first.bookedMinutesAgo;
    // a leitura vira `null` ao passar de 180 min: na MESMA reserva, é só o relógio. Ausente que vira número é dado novo.
    const keepBooked = stay && stay.reservationId === first.reservationId && typeof booked === "number";
    return { ...ctx, guest: { ...ctx.guest, now: first.now, ...(keepBooked ? { stay: { ...stay, bookedMinutesAgo: booked } } : {}) } };
  };
}

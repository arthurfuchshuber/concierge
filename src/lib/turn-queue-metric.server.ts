/**
 * TEMPO NA FILA DO DISPARO (M7.5.69, medição). O banco entrega os turnos e as rotinas por uma fila só, em lotes: um
 * lote espera o mais lento do anterior. Dois registros por turno, só com identificadores e horas: chegou e saiu. A
 * espera é chegada menos disparo, os dois pelo relógio do servidor; quem ocupava a fila sai do cruzamento entre turnos.
 * Nunca atrasa nem derruba o turno.
 */
import { runInBackground } from "@/lib/background.server";

export const TURN_ARRIVED_EVENT = "guest_ai.turn_arrived";
export const TURN_LEFT_EVENT = "guest_ai.turn_left";
/** Disparo mais velho que isto não é espera de fila: a hora veio errada. */
export const MAX_DISPATCH_AGE_MS = 60 * 60_000;

/** Marca de saída, acrescentada ao corpo do disparo. */
export const dispatchStamp = (nowMs: number = Date.now()): { dispatchedAt: string } => ({ dispatchedAt: String(nowMs) });

/** Hora do disparo no corpo recebido; ausente, inválida, no futuro ou velha demais ⇒ `null` (nada é registrado). */
export function readDispatchedAt(body: unknown, arrivedAtMs: number): number | null {
  const v = (body as { dispatchedAt?: unknown } | null)?.dispatchedAt;
  if (typeof v !== "string" || !/^\d{13}$/.test(v)) return null;
  const at = Number(v);
  // relógios de servidores diferentes podem divergir um pouco
  return at <= arrivedAtMs + 1_000 && arrivedAtMs - at <= MAX_DISPATCH_AGE_MS ? at : null;
}

export interface QueuedTurn {
  surface: "airbnb" | "guide_chat";
  conversationId: string;
  messageId: string;
  propertyId: string | null;
  tenantId: string | null;
}

/** Registra a chegada e devolve quem registra a saída. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function trackTurnQueue(db: any, t: QueuedTurn, dispatchedAt: number | null, arrivedAt: number): Promise<() => Promise<void>> {
  if (dispatchedAt === null) return async () => {};
  const record = (type: string, metadata: Record<string, number>) =>
    runInBackground(async () => {
      const { eventIdOf, recordSystemEvent } = await import("@/lib/audit/events.server");
      await recordSystemEvent(db, {
        id: eventIdOf(type, `${t.messageId}:${dispatchedAt}`),
        tenantId: t.tenantId,
        actorType: "SYSTEM",
        eventType: type,
        eventCategory: "AI_DECISION",
        entityType: "property_chat_message",
        entityId: t.messageId,
        source: "guest_ai",
        channel: t.surface,
        conversationId: t.conversationId,
        propertyId: t.propertyId,
        metadata: { dispatched_ms: dispatchedAt, arrived_ms: arrivedAt, wait_ms: Math.max(0, arrivedAt - dispatchedAt), ...metadata },
      });
    });
  await record(TURN_ARRIVED_EVENT, {});
  return () => record(TURN_LEFT_EVENT, { left_ms: Date.now() });
}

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

/**
 * POR QUE O TURNO ESPEROU antes de gerar. Código fechado e duração; a espera em si não muda. A fila do disparo não entra
 * aqui: é o `wait_ms` do mesmo registro.
 */
export const WAIT_REASONS = [
  /** a conversa já apontava uma reserva que ainda não tinha chegado ao banco */
  "reservation_code",
  /** conversa sem reserva nem consulta: a reserva podia estar a caminho */
  "booking_link",
  /** juntando mensagens seguidas do hóspede */
  "burst",
  /** o resto, da mensagem gravada até o disparo: leituras, vínculo e aviso à equipe */
  "other",
] as const;
export interface TurnWait {
  reason: (typeof WAIT_REASONS)[number];
  ms: number;
  /** Só nas esperas por reserva: ela chegou? */
  found?: boolean;
}

/** Cronômetro das esperas entre a mensagem gravada e o disparo. */
export function startWaitLog(now: () => number = Date.now) {
  const startedAt = now();
  const waits: TurnWait[] = [];
  return {
    async time<T>(reason: TurnWait["reason"], wait: () => Promise<T>, found?: (r: T) => boolean): Promise<T> {
      const from = now();
      const r = await wait();
      waits.push({ reason, ms: Math.max(0, now() - from), ...(found ? { found: found(r) } : {}) });
      return r;
    },
    /** As esperas medidas mais o resto do tempo. */
    close(): TurnWait[] {
      const known = waits.reduce((sum, w) => sum + w.ms, 0);
      return [...waits, { reason: "other", ms: Math.max(0, now() - startedAt - known) }];
    },
  };
}

/** Esperas no corpo recebido. Item fora do formato é descartado: nada além de código, duração e sim ou não é gravado. */
export function readWaits(body: unknown): TurnWait[] {
  const v = (body as { waits?: unknown } | null)?.waits;
  if (!Array.isArray(v)) return [];
  return v.slice(0, WAIT_REASONS.length).flatMap((w: Partial<TurnWait> | null) =>
    w && WAIT_REASONS.some((r) => r === w.reason) && Number.isInteger(w.ms) && w.ms! >= 0 && w.ms! <= MAX_DISPATCH_AGE_MS
      ? [{ reason: w.reason!, ms: w.ms!, ...(typeof w.found === "boolean" ? { found: w.found } : {}) }]
      : [],
  );
}

/** Marca de saída, acrescentada ao corpo do disparo. */
export const dispatchStamp = (waits: TurnWait[] = []): { dispatchedAt: string; waits?: TurnWait[] } => ({
  dispatchedAt: String(Date.now()),
  ...(waits.length ? { waits } : {}),
});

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

/** Registra a chegada, com as esperas de antes do disparo, e devolve quem registra a saída, com as de depois também. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function trackTurnQueue(db: any, t: QueuedTurn, dispatchedAt: number | null, arrivedAt: number, waits: TurnWait[] = []): Promise<(after?: TurnWait[]) => Promise<void>> {
  if (dispatchedAt === null) return async () => {};
  const record = (type: string, metadata: Record<string, number>, all: TurnWait[]) =>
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
        metadata: { dispatched_ms: dispatchedAt, arrived_ms: arrivedAt, wait_ms: Math.max(0, arrivedAt - dispatchedAt), ...metadata, ...(all.length ? { waits: all } : {}) },
      });
    });
  await record(TURN_ARRIVED_EVENT, {}, waits);
  return (after = []) => record(TURN_LEFT_EVENT, { left_ms: Date.now() }, [...waits, ...after]);
}

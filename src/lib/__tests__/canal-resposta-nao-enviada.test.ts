/**
 * Canal do Airbnb: registro da resposta que não saiu (M8) e motivo da espera antes de gerar. A nota do pedido de reserva
 * é calada na geração (`turn-generate.test.ts`), sem conferência na entrega.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
const INQUIRY = { kind: "inquiry" };

/* ─────────── canal real (runAirbnbAiTurn) com IA, barreira e entrega simuladas ─────────── */
const h = vi.hoisted(() => ({
  ai: null as null | Record<string, unknown>,
  barrier: [] as Array<{ abort: boolean; reason?: string }>,
  request: null as unknown,
  linked: null as string | null,
  linkedLater: null as string | null,
  reads: 0,
  sent: [] as string[],
  notSent: [] as unknown[],
  fence: null as string | null,
}));
vi.mock("@/lib/adaptive-lot.server", async (orig) => {
  const real = await orig<typeof import("@/lib/adaptive-lot.server")>();
  return {
    ...real,
    awaitLotClaim: async () => ({ kind: "claimed", attemptId: "a", epoch: 1, version: 1, waitedMs: 0, reason: "base" }),
    lotCalls: { ...real.lotCalls, generating: async () => true, toSending: async () => h.fence, abort: async () => true, resolveConfirmed: async () => "resolved" },
  };
});
vi.mock("@/lib/guest-ai/slot.server", () => ({ NO_AI_HANDOFF_REASON: "x", requestGuestAiReply: async () => h.ai }));
vi.mock("@/lib/guest-ai/send-barrier", () => ({
  HUMAN_BARRIER_REASONS: new Set(["human_message", "human_ownership"]),
  readSendBarrierState: async () => ({}),
  evaluateSendBarrier: () => h.barrier.shift() ?? { abort: false },
}));
vi.mock("@/lib/guest-ai-inquiry/store.server", () => ({ loadInquiryDetails: async () => (h.reads++, h.request) }));
vi.mock("@/lib/handoff-alert", () => ({ applyHandoffAlert: async () => ({ push: false, urgency: "normal" }) }));

const admin = {
  from: (table: string) => {
    const q: Record<string, unknown> = {};
    for (const k of ["select", "eq", "is", "in", "order", "limit", "update", "gte", "neq"]) q[k] = () => q;
    q["maybeSingle"] = async () => ({ data: table === "property_chat_conversations" ? { reservation_id: h.linked } : null, error: null });
    q["single"] = async () => ({ data: { id: "sent" }, error: null });
    q["insert"] = (r: { content?: string; event_type?: string; metadata?: { reason?: string } }) => {
      if (typeof r?.content === "string") h.sent.push(r.content);
      if (r?.event_type === "guest_ai.reply_not_sent") h.notSent.push(r.metadata?.reason);
      return q;
    };
    q["then"] = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
    return q;
  },
  rpc: async () => ({ data: null, error: null }),
};
const U = "11111111-1111-4111-8111-111111111111";
const turn = { convId: U, threadId: "t", guestName: "H", guestContent: "nota", propertyId: U, ownerId: U, propertyName: "I", guestMessageId: U, guestCreatedAt: "2026-12-24T12:00:00Z" };
const run = async (opts?: { longTurn: boolean }) => (await import("@/lib/channex-messages.server")).runAirbnbAiTurn(admin, turn, opts);

describe("canal", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 200 }));
    Object.assign(h, { ai: { reply: "Bem-vindos!", handoff: false }, barrier: [], request: null, linked: null, reads: 0, sent: [], notSent: [], fence: null });
  });
  it("M8: lote superado na hora de enviar ⇒ nada sai e o motivo fica registrado; com a vez, tenta enviar", async () => {
    h.ai = { reply: "O check-in é às 15h.", handoff: false };
    h.linked = U;
    const { runAirbnbAiTurn } = await import("@/lib/channex-messages.server");
    await runAirbnbAiTurn(admin, { ...turn, lotId: "l" }, { longTurn: true });
    expect([h.sent, h.notSent]).toEqual([[], ["lot_superseded"]]);
    h.fence = "outbox";
    await runAirbnbAiTurn(admin, { ...turn, lotId: "l" }, { longTurn: true });
    // aqui o envio não é confirmado: a mensagem entra na conversa e o motivo diz que ela pode ter chegado
    expect([h.sent, h.notSent]).toEqual([["O check-in é às 15h."], ["lot_superseded", "unconfirmed"]]);
  });
  it("M8: o registro nunca lança, nem com a trilha inteira fora", async () => {
    const { recordReplyNotSent } = await import("@/lib/guest-turn-records.server");
    vi.doMock("@/lib/audit/events.server", () => ({ recordSystemEvent: async () => Promise.reject(new Error("fora")) }));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const origin = { channel: "airbnb" as const, tenantId: U, propertyId: U, conversationId: U, messageId: U };
    await expect(recordReplyNotSent(admin, origin, { reply: "Oi", handoff: false } as never, "team")).resolves.toBeUndefined();
    vi.doUnmock("@/lib/audit/events.server");
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });
  it("M8: desfecho do envio ⇒ motivo fechado", async () => {
    const { undeliveredReason } = await import("@/lib/guest-turn-records.server");
    expect([undefined, "duplicate_suppressed", "unconfirmed", "delivery_failed", "outra"].map(undeliveredReason)).toEqual(["empty_text", "duplicate", "unconfirmed", "failed", "failed"]);
  });
});

describe("motivo da espera antes de gerar (medição)", () => {
  const waitsOf = async (over: object = {}) => {
    const waits: unknown[] = [];
    vi.useFakeTimers();
    try {
      const { runAirbnbAiTurn } = await import("@/lib/channex-messages.server");
      const done = runAirbnbAiTurn(admin, { ...turn, ...over }, { longTurn: true, onWait: (w) => void waits.push(w) });
      setTimeout(() => void (h.linked = h.linkedLater), 5_000);
      await vi.advanceTimersByTimeAsync(140_000);
      await done;
    } finally {
      vi.useRealTimers();
    }
    return waits;
  };
  beforeEach(() => Object.assign(h, { ai: null, barrier: [], request: null, linked: null, linkedLater: null, sent: [], notSent: [] }));

  it("reserva que não chega: a espera inteira, sem reserva", async () => {
    expect(await waitsOf()).toEqual([{ reason: "booking_link", ms: 45_000, found: false }]);
  });
  it("reserva que chega no meio: a espera até ela", async () => {
    h.linkedLater = U;
    expect(await waitsOf()).toEqual([{ reason: "booking_link", ms: 6_000, found: true }]);
  });
  it("com consulta registrada não há espera nem registro", async () => {
    h.request = INQUIRY;
    expect(await waitsOf()).toEqual([]);
  });
  it("espera adaptativa conta como mensagens sendo juntadas", async () => {
    h.request = INQUIRY;
    expect(await waitsOf({ lotId: U })).toEqual([{ reason: "burst", ms: 0 }]);
  });
});

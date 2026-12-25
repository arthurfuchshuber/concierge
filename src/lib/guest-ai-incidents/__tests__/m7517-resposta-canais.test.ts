/** M7.5.17 · etapa C — os dois canais: registram a falha e só tiram da fila depois da resposta entregue (oráculo C7). */
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: Array<[string, Record<string, unknown>]> = [];
vi.mock("@/lib/guest-ai-incidents/pending-reply.server", () => ({
  recordReplyPending: async (_db: unknown, p: Record<string, unknown>) => calls.push(["falha", p]),
  closePendingReply: async (_db: unknown, p: Record<string, unknown>) => calls.push(["baixa", p]),
}));
vi.mock("@/lib/guest-ai-incidents/detector.server", () => ({
  rereadAfterReplyFailure: async (_db: unknown, p: Record<string, unknown>) => calls.push(["releitura", p]),
}));
let ai: Record<string, unknown> = {};
vi.mock("@/lib/guest-ai/slot.server", () => ({
  NO_AI_HANDOFF_REASON: "sem IA",
  requestGuestAiReply: async () => ai,
}));
let barriers: Array<{ abort: boolean; reason: string }> = [];
vi.mock("@/lib/guest-ai/send-barrier", () => ({
  HUMAN_BARRIER_REASONS: new Set(["human_message", "human_ownership"]),
  readSendBarrierState: async () => ({}),
  evaluateSendBarrier: () => barriers.shift() ?? { abort: false, reason: "ok" },
}));
let sent = true;
vi.mock("@/lib/airbnb-direct-sender.server", () => ({
  sendAsPreferredSenderDetailed: async () => {
    if (!sent) throw new Error("rede");
    return { outcome: "sent", messageId: "ext-1" };
  },
}));
vi.mock("@/lib/delivery-failure.server", () => ({ reportDeliveryFailure: async () => undefined }));

/** Aceita qualquer cadeia de chamadas e devolve uma linha; o que importa aqui é a ordem dos efeitos. */
const admin = () => {
  const row = { id: "x", status: "ai", assigned_to: null, handoff_at: null };
  const q: unknown = new Proxy(() => undefined, {
    get: (_t, k) =>
      k === "then"
        ? (ok: (v: unknown) => unknown) => Promise.resolve({ data: [row], error: null }).then(ok)
        : k === "maybeSingle" || k === "single"
          ? async () => ({ data: row, error: null })
          : () => q,
  });
  return {
    from: () => q,
    rpc: async () => ({ data: null, error: { message: "x" } }),
  } as never;
};
const pendingReply = { turnId: "s1", pending: { handoffAt: "h", reason: "r", messageIds: ["m1"] } };
const TRIGGER = { id: "m2", created_at: "2026-12-24T21:00:00Z" };

const airbnb = async () => {
  const { runAirbnbAiTurn } = await import("@/lib/channex-messages.server");
  await runAirbnbAiTurn(admin(), {
    convId: "c1",
    threadId: "th",
    guestName: "G",
    guestContent: "Oi",
    propertyId: "p1",
    ownerId: "t1",
    propertyName: "Casa",
    guestMessageId: TRIGGER.id,
    guestCreatedAt: TRIGGER.created_at,
  } as never);
};
const guide = async () => {
  const { completeGuideTurn } = await import("@/lib/guide-turn.server");
  await completeGuideTurn(admin(), {
    ai: ai as never,
    prop: { id: "p1", name: "Casa", owner_id: "t1" },
    conversationId: "c1",
    trigger: TRIGGER,
    assigneeAtStart: null,
    guestName: "G",
    guestMessage: "Oi",
    notifiedUserIds: [],
    deliver: async () => (calls.push(["entrega", {}]), sent),
  }).catch(() => undefined);
};
const steps = () => calls.map(([k]) => k).filter((k) => k !== "entrega");

beforeEach(() => {
  calls.length = 0;
  barriers = [];
  sent = true;
});

describe.each([
  ["airbnb", airbnb],
  ["guide_chat", guide],
] as const)("%s", (channel, run) => {
  const answer = { reply: "Fica no quadro da sala.", handoff: false, pendingReply };
  it("entregue: tira da fila com o que a IA leu e a mensagem respondida", async () => {
    ai = answer;
    await run();
    expect(steps()).toEqual(["baixa"]);
    expect(calls.at(-1)![1]).toEqual({
      ...pendingReply,
      channel,
      tenantId: "t1",
      propertyId: "p1",
      conversationId: "c1",
      trigger: TRIGGER,
    });
  });
  it("não entregue, barrada, ou sem a declaração da IA: fica na fila", async () => {
    ai = answer;
    sent = false;
    await run();
    sent = true;
    for (const reason of ["human_message", "newer_guest_message"]) {
      barriers = [{ abort: true, reason }];
      await run();
    }
    ai = { reply: "Oi!", handoff: false };
    await run();
    expect(steps()).toEqual([]);
  });
  it("com encaminhamento no mesmo turno, fica na fila", async () => {
    ai = { ...answer, handoff: true, handoffReason: "Chuveiro", handoffUrgency: "normal" };
    await run();
    expect(steps()).toEqual([]);
  });
  it("falha da IA: registra a mensagem com o que foi gravado no chamado; outro encaminhamento, não", async () => {
    ai = {
      reply: "",
      handoff: true,
      handoffReason: "x",
      handoffUrgency: "normal",
      replyFailed: true,
    };
    await run();
    // M7.5.8: a releitura vem depois do aviso e do registro da falha
    expect(steps()).toEqual(["falha", "releitura"]);
    expect(calls[1]![1]).toEqual({ tenantId: "t1", propertyId: "p1", conversationId: "c1", messageId: "m2" });
    expect(calls[0]![1]).toMatchObject({
      channel,
      messageId: "m2",
      conversationId: "c1",
      plan: { persistence: "gravado", previous: { status: "ai" } },
    });
    calls.length = 0;
    ai = { reply: "", handoff: true, handoffReason: "x", handoffUrgency: "normal" };
    await run();
    expect(steps()).toEqual([]);
  });  it("falha da IA com mensagem mais nova, equipe na conversa ou estado incerto: não relê", async () => {
    ai = { reply: "", handoff: true, handoffReason: "x", handoffUrgency: "normal", replyFailed: true };
    for (const reason of ["newer_guest_message", "human_message", "unknown_state"]) {
      barriers = [{ abort: true, reason }];
      await run();
    }
    expect(steps()).not.toContain("releitura");
  });
});

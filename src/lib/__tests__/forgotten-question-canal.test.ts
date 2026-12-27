/**
 * M7.5.94, regra do titular (27/12): quem não escreveu agora só recebe a resposta de verdade. O canal real roda; a IA, a
 * barreira e a entrega são simuladas.
 */
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  ai: null as null | Record<string, unknown>,
  asked: [] as Array<Record<string, unknown>>,
  barrier: [] as Array<Record<string, unknown>>,
  reserve: null as null | Record<string, unknown>,
  sent: [] as string[],
  notSent: [] as unknown[],
}));
vi.mock("@/lib/guest-ai/slot.server", () => ({
  NO_AI_HANDOFF_REASON: "x",
  requestGuestAiReply: async (r: Record<string, unknown>) => (h.asked.push(r), h.ai),
}));
vi.mock("@/lib/guest-ai/send-barrier", () => ({
  HUMAN_BARRIER_REASONS: new Set(["human_message", "human_ownership"]),
  readSendBarrierState: async () => ({}),
  evaluateSendBarrier: (i: Record<string, unknown>) => (h.barrier.push(i), { abort: false }),
}));
vi.mock("@/lib/handoff-alert", () => ({
  applyHandoffAlert: async () => ({ push: false, urgency: "normal" }),
}));

const admin = {
  from: (table: string) => {
    const q: Record<string, unknown> = {};
    for (const k of ["select", "eq", "is", "in", "order", "limit", "update", "gte", "neq"])
      q[k] = () => q;
    q["maybeSingle"] = async () => ({
      data: table === "ai_system_events" ? h.reserve : null,
      error: null,
    });
    q["single"] = async () => ({ data: { id: "sent" }, error: null });
    q["insert"] = (r: {
      content?: string;
      event_type?: string;
      metadata?: { reason?: string };
    }) => {
      if (typeof r?.content === "string") h.sent.push(r.content);
      if (r?.event_type === "guest_ai.reply_not_sent") h.notSent.push(r.metadata?.reason);
      return q;
    };
    q["then"] = (ok: (v: unknown) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(ok);
    return q;
  },
  rpc: async () => ({ data: null, error: null }),
};
const U = "11111111-1111-4111-8111-111111111111";
const turn = {
  convId: U,
  threadId: "t",
  guestName: "H",
  guestContent: "nota",
  propertyId: U,
  ownerId: U,
  propertyName: "I",
  guestMessageId: U,
  guestCreatedAt: "2026-12-24T12:00:00Z",
};
const UNTIL = "2026-12-24T12:01:00.000Z";
const run = async (over: Record<string, unknown> = { afterTeam: U }) =>
  (await import("@/lib/channex-messages.server")).runAirbnbAiTurn(admin, { ...turn, ...over });

beforeEach(() => {
  vi.stubGlobal("fetch", async () => new Response("{}", { status: 200 }));
  h.ai = { reply: "Tem, sim: fica no armário do quarto.", handoff: false, complete: true };
  h.reserve = { created_at: new Date().toISOString(), metadata: { team_until: UNTIL } };
  h.asked = [];
  h.barrier = [];
  h.sent = [];
  h.notSent = [];
});

it("com a resposta em mãos ⇒ sai, e a barreira sabe até onde a equipe falou", async () => {
  await run();
  expect(h.sent).toEqual(["Tem, sim: fica no armário do quarto."]);
  expect(h.asked).toMatchObject([{ forgottenQuestion: true }]);
  expect(h.barrier.every((b) => b["teamRepliesUntil"] === UNTIL)).toBe(true);
});

it.each([
  ["promete retorno", { reply: "Vou verificar.", handoff: false }],
  ["passou à equipe", { reply: "Vou verificar.", handoff: true }],
])("%s ⇒ nada sai e o motivo fica registrado", async (_n, ai) => {
  h.ai = ai;
  await run();
  expect(h.sent).toEqual([]);
  expect(h.notSent).toEqual(["nothing_to_deliver"]);
});

it("quem acabou de escrever recebe o aviso como sempre", async () => {
  h.ai = { reply: "Vou verificar.", handoff: false };
  await run({});
  expect(h.sent).toEqual(["Vou verificar."]);
});

it("sem a reserva ⇒ nem gera", async () => {
  h.reserve = null;
  await run();
  expect(h.asked).toEqual([]);
  expect(h.sent).toEqual([]);
});

/**
 * FASE 57 (19/12/2026): ciclo de vida dos pushes de atendimento (PUSH-HANDOFF-LIFECYCLE).
 * 1. Mensagem em conversa autônoma da IA ⇒ 0 pushes.
 * 2. IA transfere ⇒ 1 push para toda a equipe.
 * 3. Mensagem com chamado ativo (`needs_human`/`assigned`) ⇒ push ao responsável ou à equipe.
 * 4. Nova transferência na mesma conversa depois de um atendimento encerrado ⇒ novo push.
 * Rede de push simulada (`push-devices.server`): nenhum push real é enviado.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";

/* ─────────── banco em memória (só o que os caminhos usam) ─────────── */
type Row = Record<string, unknown>;
type Db = Record<string, Row[]>;

function fakeClient(db: Db) {
  const from = (table: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let patch: Row | null = null;
    let lim = Infinity;
    const rows = () => (db[table] ?? []).filter((r) => filters.every((f) => f(r)));
    const run = () => {
      const hit = rows().slice(0, lim);
      if (patch) for (const r of hit) Object.assign(r, patch);
      return { data: hit.map((r) => ({ ...r })), error: null };
    };
    const q = {
      select: () => q,
      update: (p: Row) => ((patch = p), q),
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      neq: (c: string, v: unknown) => (filters.push((r) => r[c] !== v), q),
      is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), q),
      in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
      gte: () => q,
      lte: () => q,
      like: () => q,
      order: () => q,
      limit: (n: number) => ((lim = n), q),
      maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
      single: async () => ({ data: run().data[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, ko),
      delete: () => q,
    };
    return q;
  };
  return { from, rpc: async () => ({ data: null, error: { message: "sem pg_net no teste" } }) };
}

/* ─────────── rede de push simulada: registra quem recebeu o quê ─────────── */
const sentPushes: Array<{ userIds: string[]; title: string; body: string }> = [];
vi.mock("@/lib/push-devices.server", () => ({
  loadDeviceSubscriptions: async (_a: unknown, userIds: string[]) => userIds.map((u) => ({ id: `dev-${u}`, user_id: u })),
  sendToDeviceGroups: async (devices: Array<{ user_id: string }>, payload: { title: string; body: string }) => {
    sentPushes.push({ userIds: devices.map((d) => d.user_id), title: payload.title, body: payload.body });
    return { sent: devices.length, failed: 0, stale: [] };
  },
}));

/* ─────────── IA simulada ─────────── */
let aiReply: { reply: string; handoff: boolean; handoffReason?: string; handoffUrgency?: string } | null = null;
vi.mock("@/lib/guest-ai/slot.server", () => ({
  NO_AI_HANDOFF_REASON: "Atendimento automático indisponível — responder ao hóspede.",
  requestGuestAiReply: async () => aiReply,
}));
vi.mock("@/lib/guest-ai/send-barrier", () => ({
  HUMAN_BARRIER_REASONS: new Set(["human_message", "human_ownership"]),
  readSendBarrierState: async () => ({}),
  evaluateSendBarrier: () => ({ abort: false, reason: "ok" }),
}));

const OWNER = "11111111-1111-4111-8111-111111111111";
const AGENT_A = "22222222-2222-4222-8222-222222222222";
const AGENT_B = "33333333-3333-4333-8333-333333333333";
const TEAM = [OWNER, AGENT_A, AGENT_B];
const PROP = "44444444-4444-4444-8444-444444444444";
const CONV = "55555555-5555-4555-8555-555555555555";
const MSG = "66666666-6666-4666-8666-666666666666";

function makeDb(conv: Partial<Row>): Db {
  return {
    properties: [{ id: PROP, owner_id: OWNER, name: "Casa Charmosa" }],
    account_members: [
      { owner_id: OWNER, member_user_id: AGENT_A, role: "agent", status: "active" },
      { owner_id: OWNER, member_user_id: AGENT_B, role: "agent", status: "active" },
    ],
    property_reservations: [],
    property_chat_conversations: [
      { id: CONV, property_id: PROP, status: "ai", assigned_to: null, handoff_at: null, handoff_urgency: null, handoff_reason: null, ...conv },
    ],
    push_subscriptions: [],
  };
}

const turn = (notifiedUserIds?: string[]) => ({
  convId: CONV,
  threadId: "thread-1",
  guestName: "Thiana Costa",
  guestContent: "O chuveiro está com cheiro de queimado.",
  propertyId: PROP,
  ownerId: OWNER,
  propertyName: "Casa Charmosa",
  guestMessageId: MSG,
  guestCreatedAt: "2026-12-19T12:00:00Z",
  ...(notifiedUserIds ? { notifiedUserIds } : {}),
});

/** Simula a chegada no webhook (mesma decisão de `handleChannexMessage`) e depois o turno da IA. */
async function arriveAndRunTurn(db: Db, humanInControl = false) {
  const admin = fakeClient(db);
  const { guestMessagePushTarget } = await import("@/lib/push-lifecycle");
  const { pushGuestMessage } = await import("@/lib/handoff.server");
  const conv = db.property_chat_conversations[0]!;
  const notified = await pushGuestMessage(admin as never, {
    target: guestMessagePushTarget({ status: conv.status as string, assigned_to: conv.assigned_to as string | null }, humanInControl),
    propertyId: PROP,
    conversationId: CONV,
    propertyName: "Casa Charmosa",
    guestName: "Thiana Costa",
    guestMessage: "O chuveiro está com cheiro de queimado.",
  });
  if (humanInControl) return;
  const { runAirbnbAiTurn } = await import("@/lib/channex-messages.server");
  await runAirbnbAiTurn(admin, turn(notified));
}

beforeEach(() => {
  sentPushes.length = 0;
  aiReply = null;
});

describe("regras puras", () => {
  it("condução autônoma ⇒ ninguém; chamado ativo ⇒ responsável ou equipe; humano no comando ⇒ avisa", async () => {
    const { guestMessagePushTarget, handoffPushRecipients, isActiveHandoff } = await import("@/lib/push-lifecycle");
    expect(guestMessagePushTarget({ status: "ai", assigned_to: null }, false)).toEqual({ kind: "none" });
    expect(guestMessagePushTarget({ status: "resolved", assigned_to: null }, false)).toEqual({ kind: "none" });
    expect(guestMessagePushTarget(null, false)).toEqual({ kind: "none" });
    expect(guestMessagePushTarget({ status: "needs_human", assigned_to: null }, false)).toEqual({ kind: "team" });
    expect(guestMessagePushTarget({ status: "assigned", assigned_to: AGENT_A }, false)).toEqual({ kind: "assigned", userId: AGENT_A });
    expect(guestMessagePushTarget({ status: "ai", assigned_to: null }, true)).toEqual({ kind: "team" });
    expect(isActiveHandoff("NEEDS_HUMAN")).toBe(true);
    expect(handoffPushRecipients([OWNER, AGENT_A, AGENT_A, AGENT_B], [AGENT_A])).toEqual([OWNER, AGENT_B]);
    expect(handoffPushRecipients(TEAM, undefined)).toEqual(TEAM);
  });

  it("corpo do push da transferência: mensagem + motivo (só o problema mais recente)", async () => {
    const { handoffPushMessage } = await import("@/lib/handoff.server");
    expect(handoffPushMessage("Ana", "Cheiro de queimado", "Fio derretido no chuveiro • Também em aberto: Portão")).toBe(
      "Cheiro de queimado\nMotivo: Fio derretido no chuveiro",
    );
    expect(handoffPushMessage("Ana", "", "Fio derretido")).toBe("Fio derretido");
    expect(handoffPushMessage("Ana", "Oi", "Oi")).toBe("Oi");
    expect(handoffPushMessage("Ana", null, null)).toBe("Ana precisa de suporte.");
  });
});

describe("1. mensagem em conversa autônoma da IA", () => {
  it("IA responde sem transferir ⇒ 0 pushes", async () => {
    aiReply = { reply: "", handoff: false };
    const db = makeDb({ status: "ai" });
    await arriveAndRunTurn(db);
    expect(sentPushes).toHaveLength(0);
    expect(db.property_chat_conversations[0]!.status).toBe("ai");
  });
});

describe("2. IA transfere", () => {
  it("handoff ⇒ 1 push para TODA a equipe, com título oficial, imóvel, mensagem e motivo", async () => {
    aiReply = { reply: "", handoff: true, handoffReason: "Fio derretido no chuveiro do quarto", handoffUrgency: "high" };
    const db = makeDb({ status: "ai" });
    await arriveAndRunTurn(db);
    expect(sentPushes).toHaveLength(1);
    expect(sentPushes[0]!.userIds.sort()).toEqual([...TEAM].sort());
    expect(sentPushes[0]!.title).toBe("Thiana Costa");
    expect(sentPushes[0]!.body).toBe("Casa Charmosa\nO chuveiro está com cheiro de queimado.\nMotivo: Fio derretido no chuveiro do quarto");
    const c = db.property_chat_conversations[0]!;
    expect(c.status).toBe("needs_human");
    expect(c.handoff_reason).toBe("Fio derretido no chuveiro do quarto");
    expect(c.handoff_urgency).toBe("high");
    expect(typeof c.handoff_at).toBe("string");
  });
});

describe("3. nova mensagem com chamado ativo", () => {
  it("needs_human sem responsável ⇒ push imediato para a equipe (sem push repetido se a IA reforçar o mesmo chamado)", async () => {
    aiReply = { reply: "", handoff: true, handoffReason: "Fio derretido no chuveiro do quarto, hóspede aguarda eletricista", handoffUrgency: "high" };
    const db = makeDb({
      status: "needs_human",
      handoff_at: new Date(Date.now() - 60_000).toISOString(),
      handoff_urgency: "high",
      handoff_reason: "Fio derretido no chuveiro do quarto",
    });
    await arriveAndRunTurn(db);
    expect(sentPushes).toHaveLength(1);
    expect(sentPushes[0]!.userIds.sort()).toEqual([...TEAM].sort());
    expect(sentPushes[0]!.body).toBe("Casa Charmosa\nO chuveiro está com cheiro de queimado.");
  });

  it("needs_human e a IA segue conduzindo sem nova transferência ⇒ push da mensagem para a equipe", async () => {
    aiReply = { reply: "", handoff: false };
    const db = makeDb({ status: "needs_human", handoff_at: new Date().toISOString(), handoff_reason: "Portão" });
    await arriveAndRunTurn(db);
    expect(sentPushes).toHaveLength(1);
    expect(sentPushes[0]!.userIds.sort()).toEqual([...TEAM].sort());
  });

  it("assigned com responsável ⇒ push só para o responsável", async () => {
    aiReply = { reply: "", handoff: false };
    const db = makeDb({ status: "assigned", assigned_to: AGENT_A });
    await arriveAndRunTurn(db);
    expect(sentPushes).toHaveLength(1);
    expect(sentPushes[0]!.userIds).toEqual([AGENT_A]);
  });

  it("assigned e a IA transfere outro tema ⇒ responsável recebe a mensagem e o resto da equipe a transferência (1 push por pessoa)", async () => {
    aiReply = { reply: "", handoff: true, handoffReason: "Hóspede pede late checkout", handoffUrgency: "normal" };
    const db = makeDb({ status: "assigned", assigned_to: AGENT_A });
    await arriveAndRunTurn(db);
    expect(sentPushes).toHaveLength(2);
    expect(sentPushes[0]!.userIds).toEqual([AGENT_A]);
    expect(sentPushes[1]!.userIds.sort()).toEqual([OWNER, AGENT_B].sort());
    expect(db.property_chat_conversations[0]!.status).toBe("assigned"); // conversa assumida nunca é rebaixada
  });

  it("humano no comando (IA pausada ou desligada) mantém o push de antes", async () => {
    const db = makeDb({ status: "ai" });
    await arriveAndRunTurn(db, true);
    expect(sentPushes).toHaveLength(1);
    expect(sentPushes[0]!.userIds.sort()).toEqual([...TEAM].sort());
  });
});

describe("4. nova transferência depois de um atendimento encerrado", () => {
  it.each(["ai", "resolved"])("chamado anterior encerrado (%s), mesmo motivo há 5 min ⇒ novo push completo para a equipe", async (status) => {
    aiReply = { reply: "", handoff: true, handoffReason: "Fio derretido no chuveiro do quarto", handoffUrgency: "high" };
    const db = makeDb({
      status,
      handoff_at: new Date(Date.now() - 5 * 60_000).toISOString(),
      handoff_urgency: "high",
      handoff_reason: "Fio derretido no chuveiro do quarto",
    });
    await arriveAndRunTurn(db);
    expect(sentPushes).toHaveLength(1);
    expect(sentPushes[0]!.userIds.sort()).toEqual([...TEAM].sort());
    expect(db.property_chat_conversations[0]!.status).toBe("needs_human");
  });

  it("dois ciclos na mesma conversa ⇒ dois pushes de transferência", async () => {
    const db = makeDb({ status: "ai" });
    aiReply = { reply: "", handoff: true, handoffReason: "Portão da garagem não abre", handoffUrgency: "high" };
    await arriveAndRunTurn(db);
    Object.assign(db.property_chat_conversations[0]!, { status: "resolved", assigned_to: null }); // equipe encerrou
    aiReply = { reply: "", handoff: true, handoffReason: "Ar-condicionado da sala não gela", handoffUrgency: "normal" };
    await arriveAndRunTurn(db);
    expect(sentPushes).toHaveLength(2);
    for (const p of sentPushes) expect(p.userIds.sort()).toEqual([...TEAM].sort());
  });
});

describe("ligação nos canais", () => {
  const air = fs.readFileSync("src/lib/channex-messages.server.ts", "utf8");
  const guide = fs.readFileSync("src/routes/api/public/guide-chat.ts", "utf8");
  it("Airbnb: decisão do push na chegada pela regra única, antes do turno; ids avisados vão no disparo", () => {
    const decide = air.indexOf("guestMessagePushTarget(");
    expect(decide).toBeGreaterThan(0);
    expect(decide).toBeLessThan(air.indexOf("await dispatchAirbnbAiTurn(admin, {"));
    expect(air).not.toMatch(/sendGuestReplyPush/);
    expect(air).toMatch(/notifiedUserIds: p\.notifiedUserIds,\n\s*keepAssigned/);
  });
  it("Airbnb: ids avisados sobrevivem ao disparo pelo banco (ida e volta do corpo)", async () => {
    const { airbnbTurnPayload, parseAirbnbTurnPayload } = await import("@/lib/channex-messages.server");
    const back = parseAirbnbTurnPayload(JSON.parse(JSON.stringify(airbnbTurnPayload(turn([AGENT_A, OWNER])))));
    expect(back?.notifiedUserIds).toEqual([AGENT_A, OWNER]);
    const none = parseAirbnbTurnPayload({ ...airbnbTurnPayload(turn()), notifiedUserIds: "x,../" });
    expect(none?.notifiedUserIds).toBeUndefined();
  });
  it("guia: sem push de conversa nova; mesma regra na chegada e na transferência", () => {
    expect(guide).not.toMatch(/sendConversationStartedPush/);
    expect(guide).not.toMatch(/sendGuestReplyPush/);
    const decide = guide.indexOf("guestMessagePushTarget(");
    expect(decide).toBeGreaterThan(0);
    expect(decide).toBeLessThan(guide.indexOf("requestGuestAiReply({"));
    expect(fs.readFileSync("src/lib/guide-turn.server.ts", "utf8")).toMatch(/alertTeam\([\s\S]*?\n\s*notifiedUserIds,/);
    expect(fs.readFileSync("src/lib/guest-turn-handoff.server.ts", "utf8")).toMatch(/handoffPushRecipients\(\s*await getPropertyNotifiableUsers\(db, a\.property\.id\),\s*a\.notifiedUserIds,?\s*\)/);
    expect(fs.readFileSync("src/lib/ops-push.server.ts", "utf8")).not.toMatch(/sendConversationStartedPush/);
  });
});

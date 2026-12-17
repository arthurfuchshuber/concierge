import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * HANDOFF LIFECYCLE C0 (07/12/2026): contenção de segurança da superfície de escrita do atendimento humano.
 *
 * Roda os handlers REAIS (transferir, pedir/cancelar atribuição, anexar, enviar, editar, apagar) contra um banco em
 * memória que imita a RLS atual de produção no client do usuário (acesso ao imóvel, SEM `chat_respond`) e registra
 * toda escrita. A permissão `chat_respond` passa pela função real `requireMemberPermission` (RPC
 * `has_member_permission` simulada com a semântica conferida em produção: sem linha = sem permissão). Assim o teste
 * prova que a recusa vem do SERVIDOR, não da RLS, e que operação recusada não deixa gravação parcial.
 */

type Row = Record<string, unknown>;
type Write = { client: string; table: string; op: string; payload?: unknown };

const OWNER_A = "a0000000-0000-4000-8000-000000000001";
const AGENT_OK = "a0000000-0000-4000-8000-000000000002"; // membro ativo, chat_respond
const AGENT_NO = "a0000000-0000-4000-8000-000000000003"; // membro ativo, vê o imóvel, sem chat_respond
const AGENT_INACTIVE = "a0000000-0000-4000-8000-000000000004"; // membro inativo (com chat_respond gravado)
const AGENT_NOPROP = "a0000000-0000-4000-8000-000000000005"; // ativo, chat_respond, sem acesso ao imóvel
const OWNER_B = "b0000000-0000-4000-8000-000000000001"; // titular de outra conta
const AGENT_B = "b0000000-0000-4000-8000-000000000002"; // membro da outra conta, chat_respond
const PROP_A = "a0000000-0000-4000-8000-0000000000aa";
const PROP_B = "b0000000-0000-4000-8000-0000000000bb";
const CONV_A = "a0000000-0000-4000-8000-00000000c0a1";
const CONV_AIRBNB = "a0000000-0000-4000-8000-00000000c0a2";
const CONV_B = "b0000000-0000-4000-8000-00000000c0b1";
const CONV_ORPHAN = "a0000000-0000-4000-8000-00000000c0ff";

const state = {
  tables: {} as Record<string, Row[]>,
  writes: [] as Write[],
  noPlan: new Set<string>(),
  failUpdate: null as null | { table: string; mode: "error" | "zero"; nth?: number },
  failInsert: null as null | string,
  airbnb: { ok: true } as Record<string, unknown>,
  onDeliver: null as null | (() => void),
  updateCount: 0,
};

const ownerOfProperty = (pid: unknown) =>
  (state.tables.properties ?? []).find((p) => p.id === pid)?.owner_id as string | undefined;

/** Mesma regra de `user_can_access_property` em produção (dono, ou membro ativo com todos os imóveis/atribuição). */
function canAccessProperty(uid: string, pid: unknown): boolean {
  const owner = ownerOfProperty(pid);
  if (!owner) return false;
  if (owner === uid) return true;
  const m = (state.tables.account_members ?? []).find(
    (r) => r.owner_id === owner && r.member_user_id === uid && r.status === "active",
  );
  if (!m) return false;
  if (m.all_properties === true) return true;
  return (state.tables.property_assignments ?? []).some(
    (a) => a.user_id === uid && a.property_id === pid && (a.status ?? "active") === "active",
  );
}

function rlsVisible(uid: string | null, table: string, r: Row): boolean {
  if (uid === null) return true; // service role
  if (table === "property_chat_conversations") return canAccessProperty(uid, r.property_id);
  if (table === "property_chat_messages") {
    const conv = (state.tables.property_chat_conversations ?? []).find(
      (c) => c.id === r.conversation_id,
    );
    return !!conv && canAccessProperty(uid, conv.property_id);
  }
  return true;
}

function client(name: string, uid: string | null) {
  return {
    from: (table: string) => builder(name, uid, table),
    rpc(fn: string, args: Record<string, string>) {
      if (fn === "has_member_permission") {
        const { _user_id, _owner_id, _permission } = args;
        if (_user_id === _owner_id) return Promise.resolve({ data: true, error: null });
        const active = (state.tables.account_members ?? []).some(
          (m) => m.owner_id === _owner_id && m.member_user_id === _user_id && m.status === "active",
        );
        const row = (state.tables.account_member_permissions ?? []).find(
          (p) =>
            p.owner_id === _owner_id &&
            p.member_user_id === _user_id &&
            p.permission === _permission,
        );
        return Promise.resolve({ data: active && row?.granted === true, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
  };
}

function builder(clientName: string, uid: string | null, table: string) {
  const filters: Array<(r: Row) => boolean> = [];
  let op: "select" | "update" | "insert" | "delete" = "select";
  let payload: Row | null = null;
  let single = false;
  let returning = false;
  const b: Record<string, unknown> = {
    select: () => ((returning = op !== "select"), b),
    update: (p: Row) => ((op = "update"), (payload = p), b),
    insert: (p: Row) => ((op = "insert"), (payload = p), b),
    delete: () => ((op = "delete"), b),
    eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), b),
    neq: (k: string, v: unknown) => (filters.push((r) => r[k] !== v), b),
    in: (k: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[k])), b),
    is: (k: string, v: unknown) => (filters.push((r) => (r[k] ?? null) === v), b),
    not: () => b,
    order: () => b,
    limit: () => b,
    maybeSingle: () => ((single = true), b),
    single: () => ((single = true), b),
    then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
      Promise.resolve(run()).then(ok, ko),
  };
  function run() {
    const rows = state.tables[table] ?? [];
    const hit = rows.filter((r) => rlsVisible(uid, table, r) && filters.every((f) => f(r)));
    if (op === "select") {
      const data = hit.map((r) => ({ ...r }));
      return { data: single ? (data[0] ?? null) : data, error: null };
    }
    if (op === "insert") {
      if (state.failInsert === table) return { data: null, error: { message: "insert falhou" } };
      const row = { id: `${table}-${(state.tables[table] ?? []).length + 1}`, ...payload } as Row;
      if (uid !== null && !rlsVisible(uid, table, row))
        return { data: null, error: { message: "RLS" } };
      state.writes.push({ client: clientName, table, op, payload });
      (state.tables[table] ??= []).push(row);
      return { data: single ? { id: row.id } : [{ id: row.id }], error: null };
    }
    if (op === "update") {
      state.updateCount += 1;
      const f = state.failUpdate;
      if (f && f.table === table && (f.nth === undefined || f.nth === state.updateCount)) {
        if (f.mode === "error") return { data: null, error: { message: "update falhou" } };
        return { data: [], error: null }; // RLS filtrou: 0 linhas, sem erro (comportamento do PostgREST)
      }
    }
    state.writes.push({ client: clientName, table, op, payload });
    if (op === "update") for (const r of hit) Object.assign(r, payload);
    if (op === "delete") state.tables[table] = rows.filter((r) => !hit.includes(r));
    return { data: returning ? hit.map((r) => ({ id: r.id })) : null, error: null };
  }
  return b;
}

vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: <T,>(fn: T) => fn,
  createServerFn: () => {
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = () => b;
    b.handler = (fn: unknown) => fn;
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: client("admin", null) }));
vi.mock("@/lib/plan-guard.server", () => ({
  assertFeature: async (_s: unknown, _u: string, _f: string, o?: { ownerId?: string }) => {
    if (o?.ownerId && state.noPlan.has(o.ownerId))
      throw new Error("Recurso indisponível no seu plano.");
  },
}));
vi.mock("@/lib/channex-messages.server", () => ({
  purgePendingChatForThread: async () => {},
  deliverToAirbnbThread: async () => {
    state.onDeliver?.();
    return state.airbnb;
  },
}));
vi.mock("@/lib/guest-ai-decision.server", () => ({
  resolvePendingDecisionsOnHumanMessage: async () => {},
}));
vi.mock("@/lib/guest-push.server", () => ({ sendPushToGuest: async () => {} }));
vi.mock("@/lib/chat-audio.server", () => ({ transcribeChatAttachment: async () => {} }));
vi.mock("@/lib/guest-ai-learning/silent.server", () => ({
  closeLearningForDeletedMessage: async () => {},
}));

const H = await import("@/lib/handoff.functions");
const { attachStaffMessage } = await import("@/lib/chat-attachments.functions");
const { sendHumanMessageToConversation } = await import("@/lib/handoff-send.server");

type Handler = (a: { data: unknown; context: unknown }) => Promise<Record<string, unknown>>;
const call = (fn: unknown, data: Row, uid: string) =>
  (fn as Handler)({ data, context: { supabase: client("user", uid), userId: uid } });

const conv = (id: string, pid: string, owner: string, extra: Row = {}): Row => ({
  id,
  property_id: pid,
  guest_session_id: "sessao-guia",
  status: "needs_human",
  assigned_to: null,
  ai_paused: false,
  paused_until: null,
  last_message_at: "2026-12-07T10:00:00.000Z",
  claim_requested_by: null,
  claim_requested_at: null,
  handoff_reason: "Dúvida do hóspede",
  properties: { owner_id: owner },
  ...extra,
});

function seed() {
  state.tables = {
    properties: [
      { id: PROP_A, owner_id: OWNER_A },
      { id: PROP_B, owner_id: OWNER_B },
    ],
    account_members: [
      { owner_id: OWNER_A, member_user_id: AGENT_OK, status: "active", all_properties: true },
      { owner_id: OWNER_A, member_user_id: AGENT_NO, status: "active", all_properties: true },
      {
        owner_id: OWNER_A,
        member_user_id: AGENT_INACTIVE,
        status: "inactive",
        all_properties: true,
      },
      { owner_id: OWNER_A, member_user_id: AGENT_NOPROP, status: "active", all_properties: false },
      { owner_id: OWNER_B, member_user_id: AGENT_B, status: "active", all_properties: true },
    ],
    account_member_permissions: [
      { owner_id: OWNER_A, member_user_id: AGENT_OK, permission: "chat_respond", granted: true },
      { owner_id: OWNER_A, member_user_id: AGENT_NO, permission: "chat_respond", granted: false },
      {
        owner_id: OWNER_A,
        member_user_id: AGENT_INACTIVE,
        permission: "chat_respond",
        granted: true,
      },
      {
        owner_id: OWNER_A,
        member_user_id: AGENT_NOPROP,
        permission: "chat_respond",
        granted: true,
      },
      { owner_id: OWNER_B, member_user_id: AGENT_B, permission: "chat_respond", granted: true },
    ],
    property_assignments: [],
    profiles: [],
    property_chat_conversations: [
      conv(CONV_A, PROP_A, OWNER_A),
      conv(CONV_AIRBNB, PROP_A, OWNER_A, { guest_session_id: "airbnb:thread-1" }),
      conv(CONV_B, PROP_B, OWNER_B),
      conv(CONV_ORPHAN, PROP_A, OWNER_A, { properties: null }),
    ],
    property_chat_messages: [
      {
        id: "m-team",
        conversation_id: CONV_A,
        sender_type: "human",
        channel: "web",
        is_internal_note: false,
        content: "Oi",
      },
      {
        id: "m-guest",
        conversation_id: CONV_A,
        sender_type: "guest",
        channel: "web",
        is_internal_note: false,
        content: "Olá",
      },
      {
        id: "m-team-b",
        conversation_id: CONV_B,
        sender_type: "human",
        channel: "web",
        is_internal_note: false,
        content: "Oi",
      },
    ],
  };
  state.writes = [];
  state.noPlan = new Set();
  state.failUpdate = null;
  state.failInsert = null;
  state.airbnb = { ok: true, messageId: "m-airbnb", externalId: "cx-1" };
  state.onDeliver = null;
  state.updateCount = 0;
}

const convRow = (id: string) => state.tables.property_chat_conversations!.find((c) => c.id === id)!;
const userWrites = () => state.writes.filter((w) => w.client === "user");
const snapshot = () => structuredClone(state.tables);

/** Toda recusa: lança e não deixa NENHUMA escrita (nem parcial). */
async function refused(p: Promise<unknown>, msg?: RegExp) {
  const before = snapshot();
  await expect(p).rejects.toThrow(msg ?? /./);
  expect(state.writes).toEqual([]);
  expect(state.tables).toEqual(before);
}

beforeEach(seed);

describe("requireChatRespondForConversation: falha fechada", () => {
  it("titular não identificado (conversa órfã) é recusado", async () => {
    await expect(
      H.requireChatRespondForConversation(client("user", OWNER_A) as never, OWNER_A, CONV_ORPHAN),
    ).rejects.toThrow(/Conversa não encontrada/);
  });
  it("conversa invisível para a sessão (outra conta) é recusada", async () => {
    await expect(
      H.requireChatRespondForConversation(client("user", AGENT_OK) as never, AGENT_OK, CONV_B),
    ).rejects.toThrow(/Conversa não encontrada/);
  });
  it("titular conhecido mas nulo, passado pelo chamador, é recusado", async () => {
    await expect(
      H.requireChatRespondForConversation(client("user", OWNER_A) as never, OWNER_A, CONV_A, null),
    ).rejects.toThrow(/Conversa não encontrada/);
  });
  it("titular e agente com chat_respond passam; agente sem chat_respond não", async () => {
    await H.requireChatRespondForConversation(client("user", OWNER_A) as never, OWNER_A, CONV_A);
    await H.requireChatRespondForConversation(client("user", AGENT_OK) as never, AGENT_OK, CONV_A);
    await expect(
      H.requireChatRespondForConversation(client("user", AGENT_NO) as never, AGENT_NO, CONV_A),
    ).rejects.toThrow(/Sem permissão/);
  });
  it("conta sem o plano de atendimento humano é recusada mesmo para o titular", async () => {
    state.noPlan.add(OWNER_A);
    await expect(
      H.requireChatRespondForConversation(client("user", OWNER_A) as never, OWNER_A, CONV_A),
    ).rejects.toThrow(/plano/);
  });
});

describe("transferHandoffConversation", () => {
  beforeEach(() => Object.assign(convRow(CONV_A), { status: "assigned", assigned_to: AGENT_OK }));

  it("agente autorizado transfere para membro ativo com chat_respond", async () => {
    await call(
      H.transferHandoffConversation,
      { conversationId: CONV_A, toUserId: OWNER_A },
      AGENT_OK,
    );
    expect(convRow(CONV_A).assigned_to).toBe(OWNER_A);
    Object.assign(convRow(CONV_A), { assigned_to: OWNER_A });
    await call(
      H.transferHandoffConversation,
      { conversationId: CONV_A, toUserId: AGENT_OK },
      OWNER_A,
    );
    expect(convRow(CONV_A)).toMatchObject({
      assigned_to: AGENT_OK,
      status: "assigned",
      ai_paused: true,
    });
  });

  it("autor sem chat_respond é recusado, mesmo sendo o responsável atual", async () => {
    Object.assign(convRow(CONV_A), { assigned_to: AGENT_NO });
    await refused(
      call(H.transferHandoffConversation, { conversationId: CONV_A, toUserId: AGENT_OK }, AGENT_NO),
      /Sem permissão/,
    );
  });

  it.each([
    ["de outra conta", AGENT_B, /não faz parte desta conta/],
    ["titular de outra conta", OWNER_B, /não faz parte desta conta/],
    ["inativo", AGENT_INACTIVE, /não está ativo/],
    ["sem permissão de responder", AGENT_NO, /não tem permissão/],
    ["sem acesso ao imóvel", AGENT_NOPROP, /não tem acesso a este imóvel/],
    ["inexistente", "c0000000-0000-4000-8000-000000000999", /não faz parte desta conta/],
  ])("destinatário %s é recusado sem gravação parcial", async (_l, to, msg) => {
    await refused(
      call(H.transferHandoffConversation, { conversationId: CONV_A, toUserId: to }, AGENT_OK),
      msg,
    );
  });

  it("membro sem todos os imóveis, com atribuição ativa ao imóvel, é aceito", async () => {
    state.tables.property_assignments!.push({
      user_id: AGENT_NOPROP,
      property_id: PROP_A,
      status: "active",
    });
    await call(
      H.transferHandoffConversation,
      { conversationId: CONV_A, toUserId: AGENT_NOPROP },
      AGENT_OK,
    );
    expect(convRow(CONV_A).assigned_to).toBe(AGENT_NOPROP);
  });

  it("update filtrado (0 linhas) não é tratado como sucesso", async () => {
    state.failUpdate = { table: "property_chat_conversations", mode: "zero" };
    await expect(
      call(H.transferHandoffConversation, { conversationId: CONV_A, toUserId: OWNER_A }, AGENT_OK),
    ).rejects.toThrow(/Nada foi alterado/);
    expect(state.writes.filter((w) => w.table === "property_chat_messages")).toEqual([]);
  });

  it("a lista de destinatários mostra só quem o servidor aceita", async () => {
    const r = (await call(
      H.listConversationTransferTargets,
      { conversationId: CONV_A },
      AGENT_OK,
    )) as {
      targets: Array<{ userId: string }>;
    };
    expect(r.targets.map((t) => t.userId).sort()).toEqual([OWNER_A]);
    expect(state.writes).toEqual([]);
  });
});

describe("pedir e cancelar atribuição", () => {
  beforeEach(() => Object.assign(convRow(CONV_A), { status: "assigned", assigned_to: OWNER_A }));

  it("agente com chat_respond pede e cancela", async () => {
    await call(H.requestHandoffClaim, { conversationId: CONV_A }, AGENT_OK);
    expect(convRow(CONV_A).claim_requested_by).toBe(AGENT_OK);
    await call(H.cancelHandoffClaimRequest, { conversationId: CONV_A }, AGENT_OK);
    expect(convRow(CONV_A).claim_requested_by).toBeNull();
  });

  it("pedido sem chat_respond é recusado sem gravação", async () => {
    await refused(
      call(H.requestHandoffClaim, { conversationId: CONV_A }, AGENT_NO),
      /Sem permissão/,
    );
  });

  it("cancelamento sem chat_respond é recusado sem gravação", async () => {
    Object.assign(convRow(CONV_A), {
      claim_requested_by: AGENT_NO,
      claim_requested_at: "2026-12-07T10:00:00Z",
    });
    await refused(
      call(H.cancelHandoffClaimRequest, { conversationId: CONV_A }, AGENT_NO),
      /Sem permissão/,
    );
  });

  it("isolamento: membro de outra conta não pede conversa alheia", async () => {
    await refused(
      call(H.requestHandoffClaim, { conversationId: CONV_A }, AGENT_B),
      /Conversa não encontrada/,
    );
  });
});

describe("attachStaffMessage", () => {
  const input = (extra: Row = {}) => ({
    conversationId: CONV_A,
    path: `${PROP_A}/${CONV_A}/x.jpg`,
    attachmentType: "image",
    mime: "image/jpeg",
    sizeBytes: 10,
    ...extra,
  });

  it("agente autorizado anexa: pausa gravada antes da mensagem", async () => {
    await call(attachStaffMessage, input(), AGENT_OK);
    const ops = userWrites().map((w) => `${w.op}:${w.table}`);
    expect(ops).toEqual(["update:property_chat_conversations", "insert:property_chat_messages"]);
    expect(convRow(CONV_A).ai_paused).toBe(true);
  });

  it("anexo sem chat_respond é recusado sem gravação", async () => {
    await refused(call(attachStaffMessage, input(), AGENT_NO), /Sem permissão/);
  });

  it("isolamento: anexo em conversa de outra conta é recusado", async () => {
    await refused(
      call(
        attachStaffMessage,
        input({ conversationId: CONV_B, path: `${PROP_B}/${CONV_B}/x.jpg` }),
        AGENT_OK,
      ),
      /Conversa não encontrada/,
    );
  });

  it.each(["error", "zero"] as const)("pausa não gravada (%s): nada é anexado", async (mode) => {
    state.failUpdate = { table: "property_chat_conversations", mode };
    const before = snapshot();
    await expect(call(attachStaffMessage, input(), AGENT_OK)).rejects.toThrow(/pausar a IA/);
    expect(state.tables).toEqual(before);
  });

  it("falha ao gravar a mensagem desfaz a pausa (sem estado parcial)", async () => {
    state.failInsert = "property_chat_messages";
    const before = snapshot();
    await expect(call(attachStaffMessage, input(), AGENT_OK)).rejects.toThrow(/anexo/);
    expect(state.tables).toEqual(before);
  });

  it("nota interna não pausa a IA", async () => {
    await call(attachStaffMessage, input({ internalNote: true }), AGENT_OK);
    expect(userWrites().map((w) => w.op)).toEqual(["insert"]);
  });
});

describe("envio humano (sendHumanMessageToConversation)", () => {
  const send = (uid: string, conversationId = CONV_A, internalNote = false) =>
    sendHumanMessageToConversation(client("user", uid) as never, uid, {
      conversationId,
      content: "Tudo certo por aí?",
      internalNote,
    });

  it("guia: pausa gravada ANTES da mensagem", async () => {
    await send(AGENT_OK);
    const ops = userWrites().map((w) => `${w.op}:${w.table}`);
    expect(ops).toEqual(["update:property_chat_conversations", "insert:property_chat_messages"]);
    expect(convRow(CONV_A)).toMatchObject({
      status: "assigned",
      assigned_to: AGENT_OK,
      ai_paused: true,
    });
  });

  it("sem chat_respond é recusado sem gravação", async () => {
    await refused(send(AGENT_NO), /Sem permissão/);
  });

  it.each(["error", "zero"] as const)("pausa não gravada (%s): nada é enviado", async (mode) => {
    state.failUpdate = { table: "property_chat_conversations", mode };
    const before = snapshot();
    await expect(send(AGENT_OK)).rejects.toThrow(/pausar a IA/);
    expect(state.tables).toEqual(before);
  });

  it("falha ao gravar a mensagem do guia desfaz a pausa", async () => {
    state.failInsert = "property_chat_messages";
    const before = snapshot();
    await expect(send(AGENT_OK)).rejects.toThrow();
    expect(state.tables).toEqual(before);
  });

  it("Airbnb recusou: pausa desfeita, nada gravado", async () => {
    state.airbnb = { ok: false, failure: "channel_error" };
    const before = snapshot();
    await expect(send(AGENT_OK, CONV_AIRBNB)).rejects.toThrow(/Airbnb recusou/);
    expect(state.tables).toEqual(before);
  });

  it("Airbnb falhou com handoff forçado: o handoff fica, a pausa e o responsável voltam", async () => {
    state.airbnb = { ok: false, failure: "delivery_failed" };
    convRow(CONV_AIRBNB).status = "ai";
    // `reportDeliveryFailure` (dentro da entrega) força o handoff pelo client de serviço
    state.onDeliver = () => {
      Object.assign(convRow(CONV_AIRBNB), { status: "needs_human", handoff_urgency: "high" });
    };
    await expect(send(AGENT_OK, CONV_AIRBNB)).rejects.toThrow(/Airbnb recusou/);
    expect(convRow(CONV_AIRBNB)).toMatchObject({
      status: "needs_human",
      handoff_urgency: "high",
      assigned_to: null,
      ai_paused: false,
      paused_until: null,
    });
  });

  it("desfazer não pisa numa pausa renovada por outra pessoa", async () => {
    state.airbnb = { ok: false, failure: "channel_error" };
    // outro atendente renova a pausa entre a nossa gravação e a recusa do canal
    state.onDeliver = () => {
      convRow(CONV_AIRBNB).paused_until = "2099-01-01T00:00:00.000Z";
    };
    await expect(send(AGENT_OK, CONV_AIRBNB)).rejects.toThrow();
    expect(convRow(CONV_AIRBNB)).toMatchObject({
      paused_until: "2099-01-01T00:00:00.000Z",
      ai_paused: true,
    });
  });

  it("Airbnb entregue: pausa antes, sem update depois", async () => {
    await send(AGENT_OK, CONV_AIRBNB);
    expect(userWrites().map((w) => `${w.op}:${w.table}`)).toEqual([
      "update:property_chat_conversations",
    ]);
    expect(convRow(CONV_AIRBNB).ai_paused).toBe(true);
  });

  it("nota interna não pausa", async () => {
    await send(AGENT_OK, CONV_A, true);
    expect(userWrites().map((w) => w.op)).toEqual(["insert"]);
    expect(convRow(CONV_A).ai_paused).toBe(false);
  });
});

describe("editar e apagar mensagens da equipe", () => {
  it("agente autorizado edita e apaga; agente sem chat_respond é recusado", async () => {
    await refused(
      call(
        H.editHandoffMessage,
        { conversationId: CONV_A, messageId: "m-team", content: "Novo" },
        AGENT_NO,
      ),
      /Sem permissão/,
    );
    await refused(
      call(H.deleteHandoffMessage, { conversationId: CONV_A, messageId: "m-team" }, AGENT_NO),
      /Sem permissão/,
    );
    await call(
      H.editHandoffMessage,
      { conversationId: CONV_A, messageId: "m-team", content: "Novo" },
      AGENT_OK,
    );
    expect(state.tables.property_chat_messages!.find((m) => m.id === "m-team")!.content).toBe(
      "Novo",
    );
    await call(H.deleteHandoffMessage, { conversationId: CONV_A, messageId: "m-team" }, AGENT_OK);
    expect(state.tables.property_chat_messages!.some((m) => m.id === "m-team")).toBe(false);
  });

  it("mensagem do hóspede segue intocável", async () => {
    await refused(
      call(
        H.editHandoffMessage,
        { conversationId: CONV_A, messageId: "m-guest", content: "x" },
        OWNER_A,
      ),
      /hóspede/,
    );
  });

  it("isolamento: mensagem de outra conta não é editada nem apagada", async () => {
    await refused(
      call(
        H.editHandoffMessage,
        { conversationId: CONV_B, messageId: "m-team-b", content: "x" },
        AGENT_OK,
      ),
      /Conversa não encontrada/,
    );
    await refused(
      call(H.deleteHandoffMessage, { conversationId: CONV_B, messageId: "m-team-b" }, AGENT_OK),
      /Conversa não encontrada/,
    );
  });

  it("mensagem de outra conversa (id trocado) não é apagada", async () => {
    const r = await call(
      H.deleteHandoffMessage,
      { conversationId: CONV_A, messageId: "m-team-b" },
      OWNER_A,
    );
    expect(r).toMatchObject({ alreadyDeleted: true });
    expect(state.tables.property_chat_messages!.some((m) => m.id === "m-team-b")).toBe(true);
  });
});

describe("mensagens recebidas e importadas não dependem de chat_respond (estático)", () => {
  // Webhook (Channex/Airbnb), guia público e importação de histórico gravam com o client de serviço e não passam por
  // `chat_respond` (a mensagem do hóspede e a importação autorizada nunca são ação de atendente).
  it.each([
    ["src/lib/channex-messages.server.ts"],
    ["src/lib/channex-webhook.server.ts"],
    ["src/lib/channex-history.server.ts"],
    ["src/lib/channex-platform-events.server.ts"],
    ["src/routes/api/public/guide-chat.ts"],
    ["src/routes/api/public/guide-chat-upload.ts"],
  ])("%s", (file) => {
    const src = readFileSync(file, "utf8");
    expect(src).not.toMatch(/requireChatRespondForConversation|chat_respond/);
    expect(src).not.toMatch(/human-pause\.server|handoff-authz\.server/);
  });
});

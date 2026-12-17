import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * HANDOFF LIFECYCLE, FASE 1 (07/12/2026, decisão do titular): abrir qualquer fila do Atendimento é LEITURA.
 * `listHandoffConversations` encerrava como `resolved` toda conversa `ai`/`needs_human`/`assigned` com mais de 1 h
 * sem mensagem, antes do filtro da fila. Estes testes rodam o handler real contra um banco em memória que REGISTRA e
 * APLICA qualquer escrita: se a escrita voltar, os estados mudam e os testes quebram.
 */

type Row = Record<string, unknown>;
type Write = { client: string; table: string; op: string; payload?: unknown };
const reads: Array<{ client: string; table: string }> = [];

const OWNER = "00000000-0000-4000-8000-000000000001";
const MEMBER = "00000000-0000-4000-8000-000000000002";
const OTHER = "00000000-0000-4000-8000-000000000003";
const PROP = "00000000-0000-4000-8000-0000000000aa";
const DAY = 24 * 3600 * 1000;

const state: { tables: Record<string, Row[]>; writes: Write[]; scope: () => Promise<string> } = {
  tables: {},
  writes: [],
  scope: async () => OWNER,
};

/** Query builder mínimo: filtros eq/neq/in/lt/lte/gt/gte/is/not/or, ordem, limite; escritas registradas e aplicadas. */
function client(name: string) {
  return {
    from(table: string) {
      return builder(name, table);
    },
    rpc(fn: string, args: unknown) {
      state.writes.push({ client: name, table: `rpc:${fn}`, op: "rpc", payload: args });
      return Promise.resolve({ data: null, error: null });
    },
  };
}

function builder(clientName: string, table: string) {
  const filters: Array<(r: Row) => boolean> = [];
  let op: "select" | "update" | "insert" | "upsert" | "delete" = "select";
  let payload: Row | null = null;
  let limit = Infinity;
  let single = false;
  const val = (r: Row, k: string) => r[k];
  const b: Record<string, unknown> = {
    select: () => b,
    update: (p: Row) => ((op = "update"), (payload = p), b),
    insert: (p: Row) => ((op = "insert"), (payload = p), b),
    upsert: (p: Row) => ((op = "upsert"), (payload = p), b),
    delete: () => ((op = "delete"), b),
    eq: (k: string, v: unknown) => (filters.push((r) => val(r, k) === v), b),
    neq: (k: string, v: unknown) => (filters.push((r) => val(r, k) !== v), b),
    in: (k: string, vs: unknown[]) => (filters.push((r) => vs.includes(val(r, k))), b),
    lt: (k: string, v: string) => (filters.push((r) => String(val(r, k) ?? "") < v), b),
    lte: (k: string, v: string) => (filters.push((r) => String(val(r, k) ?? "") <= v), b),
    gt: (k: string, v: string) => (filters.push((r) => String(val(r, k) ?? "") > v), b),
    gte: (k: string, v: string) => (filters.push((r) => String(val(r, k) ?? "") >= v), b),
    is: (k: string, v: unknown) => (filters.push((r) => (val(r, k) ?? null) === v), b),
    not: () => b,
    or: () => b,
    ilike: () => b,
    contains: () => b,
    order: () => b,
    range: () => b,
    limit: (n: number) => ((limit = n), b),
    maybeSingle: () => ((single = true), b),
    single: () => ((single = true), b),
    then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
      Promise.resolve(run()).then(ok, ko),
  };
  function run() {
    const rows = state.tables[table] ?? [];
    const hit = rows.filter((r) => filters.every((f) => f(r)));
    if (op !== "select") {
      state.writes.push({ client: clientName, table, op, payload });
      if (op === "update") for (const r of hit) Object.assign(r, payload);
      else if (op === "insert" && payload) (state.tables[table] ??= []).push(payload);
      return { data: null, error: null, count: hit.length };
    }
    const data = hit.slice(0, limit).map((r) => ({ ...r }));
    reads.push({ client: clientName, table });
    return { data: single ? (data[0] ?? null) : data, error: null, count: data.length };
  }
  return b;
}

let handler: (a: { data: unknown; context: unknown }) => Promise<{
  conversations: Array<{ id: string; status: string }>;
  error?: string;
}>;
const requireMemberPermission = vi.fn();
const assertFeature = vi.fn();

vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: <T,>(fn: T) => fn,
  createServerFn: () => {
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = () => b;
    // o "server fn" vira o próprio handler: o teste chama o código real da listagem
    b.handler = (fn: unknown) => fn;
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: client("admin") }));
vi.mock("@/lib/account-scope.server", () => ({
  resolveAuthorizedAccountOwnerId: () => state.scope(),
}));
vi.mock("@/lib/member-permissions.server", () => ({ requireMemberPermission }));
vi.mock("@/lib/plan-guard.server", () => ({ assertFeature }));

const { listHandoffConversations, getHandoffConversation, getHandoffConversationStay } = await import("@/lib/handoff.functions");
const { parseHandoffListInput } = await import("@/lib/handoff.schemas");

const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();

/** Conversas antigas (2 a 10 dias sem mensagem) em todos os estados, cada uma com todos os campos do ciclo. */
function seed() {
  const conv = (id: string, status: string, extra: Row = {}): Row => ({
    id,
    property_id: PROP,
    guest_session_id: `airbnb:${id}`,
    guest_name: `Hóspede ${id}`,
    reservation_id: null,
    status,
    ai_paused: false,
    paused_until: null,
    assigned_to: null,
    handoff_reason: null,
    handoff_urgency: null,
    handoff_at: null,
    claim_requested_by: null,
    claim_requested_at: null,
    last_message_at: iso(3 * DAY),
    created_at: iso(10 * DAY),
    resolved_at: null,
    properties: {
      id: PROP,
      name: "Casa Teste",
      owner_id: OWNER,
      owner_contact_id: null,
      slug: "casa",
    },
    ...extra,
  });
  state.tables = {
    properties: [{ id: PROP, owner_id: OWNER, name: "Casa Teste" }],
    property_chat_conversations: [
      conv("c-ai", "ai", { last_message_at: iso(2 * DAY) }),
      conv("c-human", "needs_human", {
        handoff_reason: "Chuveiro sem água quente",
        handoff_urgency: "high",
        handoff_at: iso(4 * DAY),
        last_message_at: iso(4 * DAY),
      }),
      conv("c-assigned", "assigned", {
        assigned_to: MEMBER,
        handoff_reason: "Pedido de saída tardia",
        handoff_urgency: "normal",
        handoff_at: iso(5 * DAY),
        claim_requested_by: OTHER,
        claim_requested_at: iso(5 * DAY - 60_000),
        ai_paused: true,
        paused_until: iso(5 * DAY - 600_000),
        last_message_at: iso(5 * DAY),
      }),
      conv("c-resolved", "resolved", { resolved_at: iso(6 * DAY), last_message_at: iso(7 * DAY) }),
    ],
    guest_ai_human_decisions: [
      { id: "d-1", conversation_id: "c-human", status: "pending", created_at: iso(4 * DAY) },
    ],
  };
}

const QUEUES = [
  "needs_human",
  "assigned_to_me",
  "all_active",
  "ai_only",
  "all",
  "resolved",
] as const;

async function open(queue: (typeof QUEUES)[number], userId = OWNER) {
  return handler({
    data: parseHandoffListInput({ queue, accountOwnerId: OWNER }),
    context: { supabase: client("user"), userId },
  });
}

describe("listHandoffConversations é somente leitura (Handoff Lifecycle, Fase 1)", () => {
  beforeEach(() => {
    handler = listHandoffConversations as unknown as typeof handler;
    seed();
    state.writes = [];
    reads.length = 0;
    state.scope = async () => OWNER;
    requireMemberPermission.mockReset();
    assertFeature.mockReset();
  });

  it.each(QUEUES)("abrir a fila %s não grava nada em nenhuma tabela", async (queue) => {
    const before = structuredClone(state.tables);
    await open(queue);
    await open(queue, MEMBER);
    expect(state.writes).toEqual([]);
    expect(state.tables).toEqual(before);
  });

  it("ai, needs_human, assigned e resolved mantêm estado e campos do ciclo depois de abrir todas as filas", async () => {
    const before = structuredClone(state.tables.property_chat_conversations);
    for (const q of QUEUES) await open(q);
    const after = state.tables.property_chat_conversations!;
    expect(after.map((c) => [c.id, c.status])).toEqual([
      ["c-ai", "ai"],
      ["c-human", "needs_human"],
      ["c-assigned", "assigned"],
      ["c-resolved", "resolved"],
    ]);
    const FIELDS = [
      "status",
      "resolved_at",
      "assigned_to",
      "handoff_reason",
      "handoff_urgency",
      "handoff_at",
      "claim_requested_by",
      "claim_requested_at",
      "ai_paused",
      "paused_until",
      "last_message_at",
    ];
    for (const [i, c] of after.entries())
      for (const f of FIELDS) expect(c[f], `${c.id}.${f}`).toEqual(before![i]![f]);
  });

  it("decisão pendente continua pendente", async () => {
    for (const q of QUEUES) await open(q);
    expect(state.tables.guest_ai_human_decisions).toEqual([
      { id: "d-1", conversation_id: "c-human", status: "pending", created_at: expect.any(String) },
    ]);
  });

  it("conversas antigas aparecem na fila correspondente", async () => {
    const ids = async (q: (typeof QUEUES)[number], u = OWNER) =>
      (await open(q, u)).conversations.map((c) => c.id).sort();
    expect(await ids("needs_human")).toEqual(["c-human"]);
    expect(await ids("ai_only")).toEqual(["c-ai"]);
    expect(await ids("all_active")).toEqual(["c-assigned", "c-human"]);
    expect(await ids("assigned_to_me", MEMBER)).toEqual(["c-assigned"]);
    expect(await ids("resolved")).toEqual(["c-resolved"]);
    expect(await ids("all")).toEqual(["c-ai", "c-assigned", "c-human", "c-resolved"]);
  });

  it("leitura não depende de chat_respond (como antes) e não consulta a permissão de escrita", async () => {
    requireMemberPermission.mockImplementation(async (_client, _user, _owner, permission) => {
      if (permission === "chat_respond") throw new Error("Sem permissão para esta ação.");
    });
    const r = await open("all", MEMBER);
    expect(r.error).toBeUndefined();
    expect(r.conversations).toHaveLength(4);
    expect(requireMemberPermission).toHaveBeenCalledWith(expect.anything(), MEMBER, OWNER, "chat_view");
    expect(requireMemberPermission).not.toHaveBeenCalledWith(expect.anything(), MEMBER, OWNER, "chat_respond");
    expect(state.writes).toEqual([]);
  });

  it("conta não autorizada: lista vazia com erro, sem gravar (isolamento inalterado)", async () => {
    state.scope = async () => {
      throw new Error("Conta não autorizada.");
    };
    const r = await open("all");
    expect(r.conversations).toEqual([]);
    expect(r.error).toBeTruthy();
    expect(state.writes).toEqual([]);
  });

  it("conta sem imóveis visíveis: lista vazia, sem gravar", async () => {
    state.tables.properties = [];
    const r = await open("all");
    expect(r.conversations).toEqual([]);
    expect(state.writes).toEqual([]);
  });

  it("plano sem Atendimento não devolve a fila nem dados do hóspede", async () => {
    assertFeature.mockRejectedValue(new Error("Assinatura necessária."));
    const r = await open("all", MEMBER);
    expect(r.conversations).toEqual([]);
    expect(r.error).toBeTruthy();
    expect(assertFeature).toHaveBeenCalledWith(expect.anything(), MEMBER, "humanHandoff", { ownerId: OWNER });
    expect(state.writes).toEqual([]);
  });

  it.each([getHandoffConversation, getHandoffConversationStay])("plano sem Atendimento não devolve detalhes por acesso direto", async (fn) => {
    assertFeature.mockRejectedValue(new Error("Assinatura necessária."));
    const call = fn as unknown as (input: { data: unknown; context: unknown }) => Promise<unknown>;
    await expect(call({ data: { conversationId: "c-human" }, context: { supabase: client("user"), userId: MEMBER } })).rejects.toThrow("Assinatura necessária.");
    expect(assertFeature).toHaveBeenCalledWith(expect.anything(), MEMBER, "humanHandoff", { propertyId: PROP });
    expect(state.writes).toEqual([]);
  });

  it("chat_view negado impede fila e qualquer enriquecimento administrativo", async () => {
    requireMemberPermission.mockRejectedValue(new Error("Sem permissão para esta ação."));
    const r = await open("all", MEMBER);
    expect(r.conversations).toEqual([]);
    expect(r.error).toBeTruthy();
    expect(reads.filter((r) => r.client === "admin")).toEqual([]);
    expect(state.writes).toEqual([]);
  });

  it.each([getHandoffConversation, getHandoffConversationStay])("chat_view negado impede detalhes e reserva antes das leituras administrativas", async (fn) => {
    requireMemberPermission.mockRejectedValue(new Error("Sem permissão para esta ação."));
    const call = fn as unknown as (input: { data: unknown; context: unknown }) => Promise<unknown>;
    await expect(call({ data: { conversationId: "c-human" }, context: { supabase: client("user"), userId: MEMBER } })).rejects.toThrow("Sem permissão para esta ação.");
    expect(requireMemberPermission).toHaveBeenCalledWith(expect.anything(), MEMBER, OWNER, "chat_view");
    expect(reads.filter((r) => r.client === "admin")).toEqual([]);
    expect(state.writes).toEqual([]);
  });

  it.each([getHandoffConversation, getHandoffConversationStay])("conversa sem titular comprovado falha fechada", async (fn) => {
    state.tables.property_chat_conversations![1]!.properties = null;
    const call = fn as unknown as (input: { data: unknown; context: unknown }) => Promise<unknown>;
    await expect(call({ data: { conversationId: "c-human" }, context: { supabase: client("user"), userId: MEMBER } })).rejects.toThrow("Conversa não encontrada.");
    expect(reads.filter((r) => r.client === "admin")).toEqual([]);
  });
});

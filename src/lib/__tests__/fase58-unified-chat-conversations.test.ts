import { beforeEach, describe, expect, it } from "vitest";
import { vi } from "vitest";

/**
 * FASE 58 (19/12/2026, UNIFIED-CHAT-CHANNELS, diretriz do titular): o Atendimento junta numa linha só, e num
 * histórico só, as conversas da MESMA reserva no MESMO imóvel (Airbnb, Guia, WhatsApp), mesmo com nomes diferentes
 * ("Lucas" × "Lucas Roberto Cardoso"). Nunca junta reservas diferentes do mesmo hóspede (estadias seguidas), nunca
 * junta imóveis diferentes, e consultas pré-reserva sem vínculo continuam isoladas. Roda o código real da listagem e
 * da conversa contra um banco em memória (mesmo harness de handoff-list-read-only.test.ts).
 */

type Row = Record<string, unknown>;
type Write = { client: string; table: string; op: string; payload?: unknown };
const reads: Array<{ client: string; table: string }> = [];

const OWNER = "00000000-0000-4000-8000-000000000001";
const MEMBER = "00000000-0000-4000-8000-000000000002";
const OTHER = "00000000-0000-4000-8000-000000000003";
const PROP = "00000000-0000-4000-8000-0000000000aa";
const PROP2 = "00000000-0000-4000-8000-0000000000bb";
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

const { listHandoffConversations, getHandoffConversation } = await import("@/lib/handoff.functions");
const { parseHandoffListInput } = await import("@/lib/handoff.schemas");
const { canonicalConversationKey, buildReservationCodeIndex, siblingReservationVerdict } = await import("@/lib/handoff-unify");

const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();
const HOUR = 3600 * 1000;
const future = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);

const prop = (id: string, name: string) => ({ id, name, owner_id: OWNER, owner_contact_id: null, slug: name, city: "C" });
function conv(id: string, extra: Row = {}): Row {
  return {
    id,
    property_id: PROP,
    guest_session_id: `airbnb:${id}`,
    guest_name: "Lucas",
    reservation_id: null,
    status: "ai",
    ai_paused: false,
    paused_until: null,
    assigned_to: null,
    handoff_reason: null,
    handoff_urgency: null,
    handoff_at: null,
    claim_requested_by: null,
    claim_requested_at: null,
    last_message_at: iso(5 * HOUR),
    created_at: iso(2 * DAY),
    resolved_at: null,
    properties: prop(PROP, "Casa Teste"),
    ...extra,
  };
}
const resv = (id: string, code: string, extra: Row = {}): Row => ({
  id,
  property_id: PROP,
  checkin_date: future(1),
  checkout_date: future(4),
  source: "channex",
  status: "confirmed",
  external_uid: `bk-${id}`,
  guest_hint: "Lucas Roberto Cardoso",
  guest_contacts: { code, names: ["Lucas Roberto Cardoso"] },
  occupancy: { adults: 2 },
  ...extra,
});
const msg = (id: string, conversation_id: string, msAgo: number, extra: Row = {}): Row => ({
  id,
  conversation_id,
  role: "user",
  content: `texto ${id}`,
  sender_type: "guest",
  sender_user_id: null,
  is_internal_note: false,
  created_at: iso(msAgo),
  edited_at: null,
  attachment_path: null,
  attachment_type: null,
  attachment_mime: null,
  attachment_duration_ms: null,
  attachment_size_bytes: null,
  attachment_name: null,
  attachment_transcript: null,
  delivery_status: null,
  channel: null,
  ...extra,
});

function seed(convs: Row[], reservations: Row[] = [], extra: Record<string, Row[]> = {}) {
  state.tables = {
    properties: [
      { id: PROP, owner_id: OWNER, name: "Casa Teste" },
      { id: PROP2, owner_id: OWNER, name: "Casa Dois" },
    ],
    property_chat_conversations: convs,
    property_reservations: reservations,
    property_chat_messages: [],
    ...extra,
  };
}

async function list() {
  const fn = listHandoffConversations as unknown as (a: { data: unknown; context: unknown }) => Promise<{
    conversations: Array<{ id: string }>;
  }>;
  return fn({ data: parseHandoffListInput({ queue: "all", accountOwnerId: OWNER }), context: { supabase: client("user"), userId: OWNER } });
}
async function open(conversationId: string) {
  const fn = getHandoffConversation as unknown as (a: { data: unknown; context: unknown }) => Promise<{
    messages: Array<{ id: string; conversation_id: string; created_at: string }>;
    sessionByConversation?: Record<string, string>;
  }>;
  return fn({ data: { conversationId }, context: { supabase: client("user"), userId: OWNER } });
}

const AIRBNB = conv("c-airbnb", { guest_session_id: "airbnb:thread-1", guest_name: "Lucas", reservation_id: "r-1", last_message_at: iso(3 * HOUR) });
const GUIDE = conv("c-guide", { guest_session_id: "guide-sess-1", guest_name: "Lucas Roberto Cardoso", reservation_id: "r-1", last_message_at: iso(1 * HOUR) });

describe("Fase 58: unificação por reserva", () => {
  beforeEach(() => {
    state.writes = [];
    reads.length = 0;
    state.scope = async () => OWNER;
    requireMemberPermission.mockReset();
    assertFeature.mockReset();
  });

  it("mesma reserva (Airbnb 'Lucas' + Guia 'Lucas Roberto Cardoso') vira UM item, com a mensagem mais recente", async () => {
    seed([AIRBNB, GUIDE], [resv("r-1", "HMLUCAS1")]);
    const r = await list();
    expect(r.conversations.map((c) => c.id)).toEqual(["c-guide"]);
  });

  it("abrir qualquer uma das duas traz as mensagens de AMBAS, em ordem cronológica", async () => {
    seed([AIRBNB, GUIDE], [resv("r-1", "HMLUCAS1")], {
      property_chat_messages: [
        msg("m3", "c-guide", 1 * HOUR, { channel: "web" }),
        msg("m1", "c-airbnb", 5 * HOUR, { channel: "airbnb" }),
        msg("m2", "c-airbnb", 3 * HOUR, { channel: "airbnb", sender_type: "ai", role: "assistant" }),
      ],
    });
    for (const id of ["c-airbnb", "c-guide"]) {
      const r = await open(id);
      expect(r.messages.map((m) => m.id)).toEqual(["m1", "m2", "m3"]);
      expect(r.sessionByConversation).toEqual({ "c-airbnb": "airbnb:thread-1", "c-guide": "guide-sess-1" });
    }
  });

  it("estadias seguidas do mesmo hóspede (reservas diferentes) seguem separadas na lista e no histórico", async () => {
    const next = conv("c-next", { guest_session_id: "airbnb:thread-2", guest_name: "Lucas", reservation_id: "r-2", last_message_at: iso(2 * HOUR) });
    // os nomes das duas reservas batem com "Lucas": a regra antiga por nome juntaria as duas estadias
    const named = { guest_hint: "Lucas", guest_contacts: { names: ["Lucas"] } };
    seed([AIRBNB, next], [
      resv("r-1", "HMLUCAS1", { ...named, guest_contacts: { code: "HMLUCAS1", names: ["Lucas"] } }),
      resv("r-2", "HMLUCAS2", { ...named, guest_contacts: { code: "HMLUCAS2", names: ["Lucas"] }, checkin_date: future(4), checkout_date: future(7) }),
    ], {
      property_chat_messages: [msg("m1", "c-airbnb", 5 * HOUR), msg("m9", "c-next", 2 * HOUR)],
    });
    expect((await list()).conversations.map((c) => c.id).sort()).toEqual(["c-airbnb", "c-next"]);
    expect((await open("c-airbnb")).messages.map((m) => m.id)).toEqual(["m1"]);
    expect((await open("c-next")).messages.map((m) => m.id)).toEqual(["m9"]);
  });

  it("mesmo reservation_id em outro imóvel nunca se mistura", async () => {
    const other = conv("c-other", { property_id: PROP2, reservation_id: "r-1", properties: prop(PROP2, "Casa Dois"), last_message_at: iso(2 * HOUR) });
    seed([AIRBNB, other], [resv("r-1", "HMLUCAS1")], {
      property_chat_messages: [msg("m1", "c-airbnb", 5 * HOUR), msg("m8", "c-other", 2 * HOUR)],
    });
    expect((await list()).conversations.map((c) => c.id).sort()).toEqual(["c-airbnb", "c-other"]);
    expect((await open("c-airbnb")).messages.map((m) => m.id)).toEqual(["m1"]);
  });

  it("conversa do guia SEM vínculo, com o código da reserva vinculada à do Airbnb, continua na mesma linha", async () => {
    const guideNoLink = conv("c-guide", { guest_session_id: "guide-sess-1", guest_name: "Lucas Roberto Cardoso", reservation_id: null, last_message_at: iso(1 * HOUR) });
    seed([AIRBNB, guideNoLink], [resv("r-1", "HMLUCAS1")], {
      guide_access_logs: [
        { property_id: PROP, guest_name: "Lucas Roberto Cardoso", guest_phone: null, guest_phone_country: null, checkin_date: future(1), checkout_date: future(4), reservation_code: "HMLUCAS1", created_at: iso(2 * HOUR) },
      ],
    });
    expect((await list()).conversations.map((c) => c.id)).toEqual(["c-guide"]);
  });

  it("consultas pré-reserva sem vínculo nem código ficam isoladas, mesmo com o mesmo nome", async () => {
    seed([conv("q-1", { last_message_at: iso(2 * HOUR) }), conv("q-2", { last_message_at: iso(1 * HOUR) })]);
    expect((await list()).conversations.map((c) => c.id).sort()).toEqual(["q-1", "q-2"]);
    expect((await open("q-1")).messages).toEqual([]);
  });

  it("regras puras da chave", () => {
    const idx = buildReservationCodeIndex(
      [{ id: "a", property_id: PROP, reservation_id: "r-1" }],
      () => null,
      [{ id: "r-1", property_id: PROP, external_uid: "bk", guest_contacts: { code: "hmx" } }],
    );
    expect(canonicalConversationKey({ id: "a", property_id: PROP, reservation_id: "r-1" }, null, idx)).toBe(`${PROP}|resv_id:r-1`);
    expect(canonicalConversationKey({ id: "b", property_id: PROP }, " hmx ", idx)).toBe(`${PROP}|resv_id:r-1`);
    expect(canonicalConversationKey({ id: "c", property_id: PROP2 }, "HMX", idx)).toBe(`${PROP2}|resv_code:HMX`);
    expect(canonicalConversationKey({ id: "d", property_id: PROP }, null, idx)).toBe("__solo__:d");
    // código ambíguo (duas reservas no mesmo imóvel) não liga a nenhuma
    const amb = buildReservationCodeIndex(
      [
        { id: "a", property_id: PROP, reservation_id: "r-1" },
        { id: "b", property_id: PROP, reservation_id: "r-2" },
      ],
      () => "HMX",
      [],
    );
    expect(amb.size).toBe(0);
    expect(siblingReservationVerdict("r-1", "r-1")).toBe("same");
    expect(siblingReservationVerdict("r-1", "r-2")).toBe("other");
    expect(siblingReservationVerdict(null, "r-2")).toBeNull();
  });
});

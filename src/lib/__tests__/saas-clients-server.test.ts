import { beforeEach, describe, expect, it, vi } from "vitest";

const NOW = Date.parse("2026-12-25T15:00:00Z");
const ago = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

vi.mock("@/lib/admin-users.server", () => ({
  listAllAuthUsers: async () => [
    { id: "dono", email: "dono@x.com", created_at: ago(60), last_sign_in_at: ago(20) },
    { id: "membro", email: "membro@x.com", created_at: ago(50), last_sign_in_at: ago(2) },
    { id: "plataforma", email: "p@x.com", created_at: ago(90), last_sign_in_at: ago(0) },
    { id: "novo", email: "novo@x.com", created_at: ago(1), last_sign_in_at: ago(1) },
  ],
}));

let tables: Record<string, Array<Record<string, unknown>>>;
let failing: string | null;

/** Banco em memória com os filtros usados pela leitura (`eq`, `in`, `gte`) e páginas de 1.000. */
const db = {
  from(table: string) {
    let rows = tables[table] ?? [];
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => ((rows = rows.filter((r) => r[k] === v)), q),
      in: (k: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[k]))), q),
      gte: (k: string, v: string) => ((rows = rows.filter((r) => String(r[k]) >= v)), q),
      order: () => q,
      range: async (a: number, b: number) =>
        failing === table
          ? { data: null, error: { message: "x" } }
          : { data: rows.slice(a, b + 1), error: null },
    };
    return q;
  },
};
const load = async () => (await import("@/lib/saas-clients.server")).loadSaasClients(db, NOW);

beforeEach(() => {
  failing = null;
  tables = {
    profiles: [{ id: "dono", full_name: "Dona Ana", trade_name: "Casa Mar" }],
    subscriptions: [
      {
        id: "1",
        user_id: "dono",
        environment: "live",
        status: "canceled",
        created_at: ago(55),
        updated_at: ago(50),
      },
      {
        id: "2",
        user_id: "dono",
        environment: "live",
        status: "active",
        created_at: ago(45),
        updated_at: ago(45),
      },
      { id: "3", user_id: "membro", environment: "sandbox", status: "active", created_at: ago(1) },
    ],
    properties: [
      {
        id: "p1",
        owner_id: "dono",
        city: "Natal",
        state: "RN",
        activated_at: ago(58),
        archived_at: null,
      },
      {
        id: "p2",
        owner_id: "dono",
        city: "Natal",
        state: "RN",
        activated_at: ago(58),
        archived_at: null,
      },
      {
        id: "p3",
        owner_id: "dono",
        city: "Natal",
        state: "RN",
        activated_at: null,
        archived_at: null,
      },
    ],
    property_listing_raw_data: [
      { id: "l1", owner_id: "dono", property_id: "p1", sync_paused_at: null },
      { id: "l2", owner_id: "dono", property_id: "p2", sync_paused_at: ago(3) },
      { id: "l3", owner_id: "dono", property_id: "p3", sync_paused_at: null },
    ],
    airbnb_accounts: [{ id: "c", owner_id: "dono", status: "active", disconnected_at: null }],
    account_members: [{ id: "m", owner_id: "dono", member_user_id: "membro", status: "active" }],
    user_roles: [{ user_id: "plataforma", role: "admin" }],
    account_user_activities: [
      { id: "a", account_owner_id: "dono", user_id: "membro", created_at: ago(1), origin: "pwa" },
      { id: "b", account_owner_id: "dono", user_id: null, created_at: ago(0), origin: "ai" },
    ],
    guest_ai_turns: [
      {
        id: "t1",
        tenant_id: "dono",
        conversation_id: "x",
        outcome_kind: "reply",
        handoff_needed: false,
      },
      {
        id: "t2",
        tenant_id: "dono",
        conversation_id: "x",
        outcome_kind: "reply",
        handoff_needed: true,
      },
      {
        id: "t3",
        tenant_id: "dono",
        conversation_id: "y",
        outcome_kind: "reply",
        handoff_needed: false,
      },
      {
        id: "t4",
        tenant_id: "dono",
        conversation_id: "z",
        outcome_kind: "silence",
        handoff_needed: true,
      },
    ],
  };
});

describe("leitura dos clientes do ConciergeIA", () => {
  it("lista só clientes: membro de equipe e administrador sem imóvel ficam de fora", async () => {
    expect((await load()).map((r) => r.id)).toEqual(["dono", "novo"]);
  });
  it("junta os fatos da conta", async () => {
    const [dono, novo] = await load();
    expect(dono).toMatchObject({
      name: "Casa Mar",
      city: "Natal / RN",
      activeListings: 1,
      activePeople: 1,
      teamSize: 2,
      lastUseDays: 1,
      aiResolved: 50,
      canceledAt: null,
    });
    expect(dono.signals.map((s) => s.key)).toEqual(["encolheu"]);
    expect(dono.daily).toHaveLength(30);
    expect(dono.daily.reduce((a, b) => a + b, 0)).toBe(1);
    expect(novo).toMatchObject({
      name: "novo@x.com",
      status: "ativacao",
      journey: "Cadastrando o cartão",
    });
  });
  it("lê além da primeira página", async () => {
    tables.account_user_activities = Array.from({ length: 1500 }, (_, i) => ({
      id: String(i),
      account_owner_id: "dono",
      user_id: "membro",
      created_at: ago(1),
      origin: "web",
    }));
    expect((await load())[0].daily.reduce((a, b) => a + b, 0)).toBe(1500);
  });
  it("falha de leitura vira erro, nunca cliente com número errado", async () => {
    failing = "guest_ai_turns";
    await expect(load()).rejects.toThrow("Não foi possível carregar os clientes agora.");
  });
});

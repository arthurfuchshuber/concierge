import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAs, effectiveWrites, reset, state } from "./support/h1-memdb";
import { baseTables, ID, P } from "./support/h1-profiles";

/**
 * FASE 52 — fronteira do prestador de serviço (regra do titular). Handlers REAIS contra o banco em memória:
 * prestador não lê nem grava o Dossiê e não recebe valor da reserva em card, histórico ou calendário;
 * titular, equipe com `financial_view` e administrador continuam recebendo.
 */
vi.mock("@tanstack/react-start", async () => (await import("./support/h1-memdb")).serverFnMock());
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", async () => ({
  supabaseAdmin: (await import("./support/h1-memdb")).client("admin", null),
}));
// Recorte por imóvel atendido: a mesma regra de acesso do banco em memória.
vi.mock("@/lib/permissions/property-scope.server", async () => {
  const { canAccessProperty: sees } = await import("./support/h1-memdb");
  return {
    filterVisiblePropertyIds: async (uid: string, ids: string[]) =>
      ids.filter((id) => sees(uid, id)),
  };
});

const Playbook = await import("@/lib/playbook.functions");
const Dash = await import("@/lib/dashboard.functions");
const Journey = await import("@/lib/reservation-journey.functions");

const DENIED = /prestadores de serviço não possuem acesso ao Dossiê/;
const RES = "a0000000-0000-4000-8000-0000000052a1";
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
  new Date(),
);
const plus = (n: number) =>
  new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

const MONEY = {
  cleaningFee: 150,
  payoutAmount: 900,
  netTotal: 900,
  hostNetPayout: 600,
  cohostPayout: 300,
};
const NO_MONEY = {
  cleaningFee: null,
  payoutAmount: null,
  netTotal: null,
  hostNetPayout: null,
  cohostPayout: null,
};

beforeEach(() => {
  const t = baseTables();
  t.account_member_permissions!.push({
    owner_id: P.OWNER_A,
    member_user_id: P.AGENT_EDIT,
    permission: "financial_view",
    granted: true,
  });
  for (const p of t.properties!)
    Object.assign(p, { cleaning_price_normal_cents: 10000, cleaning_price_full_cents: 20000 });
  t.property_reservations = [
    {
      id: RES,
      property_id: ID.PROP_A1,
      checkin_date: today,
      checkout_date: plus(2),
      guest_hint: "Hóspede",
      status: "confirmed",
      source: "channex",
      created_at: `${plus(-5)}T10:00:00Z`,
      cleaning_fee: 150,
      net_total: 900,
      amount: 600,
      host_net_payout: 600,
      cohost_payout: 300,
      ota_commission: 100,
      currency: "BRL",
    },
  ];
  reset(t);
});

describe("Dossiê", () => {
  const row = { propertyId: ID.PROP_A1, rowId: "f:voltagem_das_tomadas" };
  const calls: Array<[string, unknown, Record<string, unknown>]> = [
    ["getPlaybook", Playbook.getPlaybook, { propertyId: ID.PROP_A1 }],
    ["listBulkTargets", Playbook.listBulkTargets, { propertyId: ID.PROP_A1 }],
    ["savePlaybookRow", Playbook.savePlaybookRow, { ...row, value: "220V" }],
    ["savePlaybookParts", Playbook.savePlaybookParts, { ...row, parts: {} }],
    ["savePlaybookAudience", Playbook.savePlaybookAudience, { ...row, audience: "P" }],
    ["savePlaybookNote", Playbook.savePlaybookNote, { ...row, note: "x" }],
    ["deletePlaybookRow", Playbook.deletePlaybookRow, row],
    [
      "addPlaybookRow",
      Playbook.addPlaybookRow,
      { propertyId: ID.PROP_A1, section: 2, label: "x", value: "y", audience: "G" },
    ],
    [
      "bulkUpdatePlaybookEntries",
      Playbook.bulkUpdatePlaybookEntries,
      {
        sourcePropertyId: ID.PROP_A1,
        targetPropertyIds: [ID.PROP_A2],
        action: "content",
        source: { kind: "new", label: "x", section: 2, value: "y" },
        audience: "G",
      },
    ],
  ];

  it.each(calls)(
    "prestador vinculado ao imóvel: %s recusa e nada é gravado",
    async (_n, fn, data) => {
      await expect(callAs(fn, data, P.AGENT_PROVIDER)).rejects.toThrow(DENIED);
      expect(state.writes).toEqual([]);
    },
  );

  it("falha ao conferir se é prestador também recusa", async () => {
    state.failSelect = [{ table: "service_providers", client: "admin" }];
    await expect(
      callAs(Playbook.getPlaybook, { propertyId: ID.PROP_A1 }, P.AGENT_PROVIDER),
    ).rejects.toThrow(/conferir seu acesso/);
  });

  it("titular e equipe leem; titular grava", async () => {
    for (const uid of [P.OWNER_A, P.AGENT_EDIT])
      expect(await callAs(Playbook.getPlaybook, { propertyId: ID.PROP_A1 }, uid)).toMatchObject({
        propertyId: ID.PROP_A1,
      });
    await callAs(Playbook.savePlaybookRow, { ...row, value: "220V" }, P.OWNER_A);
    expect(effectiveWrites("property_playbook_entries")).toHaveLength(1);
  });

  it("quem é prestador em outra conta continua titular nos próprios imóveis", async () => {
    state.tables.service_providers!.push({
      id: "sp-x",
      account_owner_id: P.OWNER_B,
      member_user_id: P.OWNER_A,
    });
    expect(await callAs(Playbook.getPlaybook, { propertyId: ID.PROP_A1 }, P.OWNER_A)).toMatchObject(
      { propertyId: ID.PROP_A1 },
    );
  });
});

type Row = Record<string, unknown>;
const card = async (uid: string, ownerId: string | null) => {
  const out = (await callAs(
    Dash.listDashboardArrivalsBatch,
    {
      ownerId,
      requests: [
        { kind: "checkin", range: "today" },
        { kind: "checkin", range: "7d" },
      ],
    },
    uid,
  )) as { results: Array<{ rows: Row[] }> };
  expect(out.results.map((r) => r.rows.length)).toEqual([1, 1]);
  return out.results[1]!.rows[0]!;
};

describe("valores da reserva nos cards", () => {
  it.each([
    ["com a conta informada", P.OWNER_A],
    ["sem informar a conta", null],
  ])("prestador %s: os cinco valores vêm nulos e o operacional continua", async (_n, ownerId) => {
    const c = await card(P.AGENT_PROVIDER, ownerId);
    expect(c).toMatchObject(NO_MONEY);
    expect(c.platformDetails).toEqual([]);
    // Finalizar a limpeza (Normal/Completa) depende destes dois.
    expect(c).toMatchObject({
      reservationId: RES,
      propertyId: ID.PROP_A1,
      cleaningPriceNormalCents: 10000,
      cleaningPriceFullCents: 20000,
    });
  });

  it("titular e equipe com permissão financeira continuam vendo", async () => {
    expect(await card(P.OWNER_A, null)).toMatchObject(MONEY);
    expect(await card(P.AGENT_EDIT, P.OWNER_A)).toMatchObject(MONEY);
  });

  it("equipe sem permissão financeira: regra de 14/12 intacta (sem repasse, com taxa de limpeza)", async () => {
    expect(await card(P.AGENT_NONE, P.OWNER_A)).toMatchObject({ ...NO_MONEY, cleaningFee: 150 });
  });
});

describe("histórico da reserva e calendário", () => {
  const journey = (uid: string) =>
    callAs(Journey.getReservationJourney, { reservationId: RES }, uid) as Promise<Row>;
  const amount = async (uid: string) => {
    const b = (await callAs(Dash.getOccupancyBoard, { ownerId: P.OWNER_A, days: 7 }, uid)) as {
      stays: Row[];
    };
    expect(b.stays).toHaveLength(1);
    return b.stays[0]!.amount;
  };

  it("prestador abre os dois, sem repasse nem comissão", async () => {
    const j = await journey(P.AGENT_PROVIDER);
    expect(j).toMatchObject({
      propertyId: ID.PROP_A1,
      payoutAmount: null,
      payoutCurrency: null,
      payoutCommission: null,
    });
    expect(await amount(P.AGENT_PROVIDER)).toBeNull();
  });

  it("titular e equipe com permissão financeira continuam vendo", async () => {
    for (const uid of [P.OWNER_A, P.AGENT_EDIT]) {
      expect(await journey(uid)).toMatchObject({ payoutAmount: 900, payoutCommission: 100 });
      expect(await amount(uid)).toBe(900);
    }
  });
});

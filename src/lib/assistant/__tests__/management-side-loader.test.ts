import { describe, expect, it } from "vitest";
import {
  GESTAO_SEM_LISTA,
  loadManagerSides,
  loadPaidManagementFees,
} from "../management-side.server";
import type { EarningsRow } from "@/lib/listing-earnings";

// Cliente falso com a mesma forma das consultas do supabase-js usadas pelo leitor (só o que ele chama).
type Rows = Record<string, Array<Record<string, unknown>>>;
function fakeDb(tables: Rows, failing: string[] = []) {
  return {
    from(table: string) {
      let rows = [...(tables[table] ?? [])];
      const q = {
        select: () => q,
        in: (col: string, vals: unknown[]) => (
          (rows = rows.filter((r) => vals.includes(r[col]))),
          q
        ),
        eq: (col: string, v: unknown) => ((rows = rows.filter((r) => r[col] === v)), q),
        order: (col: string, o: { ascending: boolean }) => (
          (rows = rows.sort(
            (a, b) => (String(a[col]) < String(b[col]) ? 1 : -1) * (o.ascending ? -1 : 1),
          )),
          q
        ),
        limit: () =>
          Promise.resolve(
            failing.includes(table)
              ? { data: null, error: { message: "relation does not exist" } }
              : { data: rows, error: null },
          ),
      };
      return q;
    },
  };
}

const studio = (id: string, property_id: string) => ({
  id,
  property_id,
  status: "confirmed",
  net_total: 300,
  cleaning_fee: 80,
  cohost_payout: 130.6,
});

const base: Rows = {
  property_listing_raw_data: [
    { property_id: "p1", channex_channel_id: "ch1" },
    { property_id: "p2", channex_channel_id: "ch1" },
    { property_id: "p3", channex_channel_id: "ch1" },
    { property_id: "p3", channex_channel_id: "ch2" },
  ],
  airbnb_accounts: [
    { id: "a1", title: "Clayton", owner_id: "o", channex_channel_id: "ch1" },
    { id: "a2", title: "Outro", owner_id: "o", channex_channel_id: "ch2" },
  ],
  property_reservations: [studio("r1", "p1"), studio("r2", "p1"), studio("r3", "p2")],
  manager_side_events: [],
};

describe("lado do gestor por perfil (leitura com a sessão da pessoa)", () => {
  it("deduz pelo perfil inteiro (vários imóveis) e marca como estimativa sem confirmação", async () => {
    const out = await loadManagerSides(fakeDb(base), ["p1"]);
    expect(out.byProperty.get("p1")).toMatchObject({
      side: "cohost",
      situacao: "estimativa_aguardando_confirmacao",
    });
    expect(out.avisos).toEqual([]);
  });
  it("vale a confirmação MAIS RECENTE do perfil (troca depois da confirmação)", async () => {
    const db = fakeDb({
      ...base,
      manager_side_events: [
        {
          airbnb_account_id: "a1",
          side: "cohost",
          actor_id: "u",
          created_at: "2026-12-19T10:00:00Z",
        },
        {
          airbnb_account_id: "a1",
          side: "host",
          actor_id: "u",
          created_at: "2026-12-19T11:00:00Z",
        },
      ],
    });
    const out = await loadManagerSides(db, ["p1"]);
    expect(out.byProperty.get("p1")).toMatchObject({ side: "host", situacao: "confirmado" });
    expect(out.perfis.find((p) => p.airbnbAccountId === "a1")?.confirmadoEm).toBe(
      "2026-12-19T11:00:00Z",
    );
  });
  it("NEGATIVA: imóvel com anúncios em dois perfis não recebe lado", async () => {
    const out = await loadManagerSides(fakeDb(base), ["p3"]);
    expect(out.byProperty.get("p3")).toBeNull();
  });
  it("NEGATIVA: sem a tabela de confirmações (migration não aplicada) vale só a dedução, como estimativa e com aviso", async () => {
    const out = await loadManagerSides(fakeDb(base, ["manager_side_events"]), ["p1"]);
    expect(out.byProperty.get("p1")?.situacao).toBe("estimativa_aguardando_confirmacao");
    expect(out.avisos[0]).toMatch(/estimativa/);
  });
  it("NEGATIVA: falha ao ler reservas não inventa gestão", async () => {
    const out = await loadManagerSides(fakeDb(base, ["property_reservations"]), ["p1"]);
    expect(out.byProperty.size).toBe(0);
    expect(out.avisos[0]).toMatch(/não calculada/);
  });
  it("anúncio gêmeo ativo em outro perfil do Airbnb deixa a casa sem gestão (dois perfis)", async () => {
    const db = fakeDb({
      ...base,
      channex_twin_links: [
        { property_id: "p1", channel_id: "ch2", status: "active" },
        { property_id: "p2", channel_id: "ch1", status: "active" },
        { property_id: "p2", channel_id: "ch2", status: "inactive" },
      ],
    });
    const out = await loadManagerSides(db, ["p1", "p2"]);
    expect(out.byProperty.get("p1")).toBeNull();
    expect(out.byProperty.get("p2")).toMatchObject({ side: "cohost" });
  });
  it("sem ler os gêmeos, não calcula a gestão (nunca herda o lado do cadastro)", async () => {
    const out = await loadManagerSides(fakeDb(base, ["channex_twin_links"]), ["p1"]);
    expect(out.byProperty.size).toBe(0);
    expect(out.avisos[0]).toMatch(/gêmeos/);
  });
});

describe("gestão das reservas PAGAS no período (fonte única, 27/12/2026)", () => {
  const linha = (over: Partial<EarningsRow>): EarningsRow => ({
    channel: "airbnb",
    property_id: "p1",
    listing_id: "1",
    listing_title: "Studio",
    is_twin: false,
    month: "2026-12",
    state: "received",
    currency: "BRL",
    codes: [],
    host_unknown: [],
    net: 0,
    host: 0,
    cohost: 0,
    channel_fee: 0,
    cleaning_fee: 0,
    extras: 0,
    estimated_splits: 0,
    ...over,
  });
  it("usa só as reservas das linhas pagas, nunca as previstas", async () => {
    const rows = [
      linha({ reservation_ids: ["r1"] }),
      linha({ state: "scheduled", reservation_ids: ["r2"] }),
    ];
    const out = await loadPaidManagementFees(fakeDb(base), rows, ["p1"]);
    expect(out.gestao?.reservasComGestao).toBe(1);
    expect(out.gestao?.valor).toBe(50.6);
    expect(out.gestao?.estimativa).toBe(true);
  });
  it("banco sem a lista das reservas: não deriva e avisa, nunca soma por check-in", async () => {
    const out = await loadPaidManagementFees(fakeDb(base), [linha({})], ["p1"]);
    expect(out.gestao).toBeNull();
    expect(out.avisos).toEqual([GESTAO_SEM_LISTA]);
  });
  it("falha ao ler as reservas pagas vira aviso, não gestão zero", async () => {
    const out = await loadPaidManagementFees(
      fakeDb(base, ["property_reservations"]),
      [linha({ reservation_ids: ["r1"] })],
      ["p1"],
    );
    expect(out.gestao).toBeNull();
    expect(out.avisos[0]).toMatch(/não consegui ler as reservas pagas/);
  });
});

import type { EarningsRow } from "@/lib/listing-earnings";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AssistantToolContext } from "../tools.server";
import { buildReadOnlyAssistantTools } from "../tools-readonly.server";
import { renderAssistantContext } from "../context/builder.server";
import {
  complexKey,
  consolidateFinance,
  loadPanorama,
  occupiedNights,
  periodWindow,
  renderPanoramaLines,
} from "../portfolio-360";

type Row = Record<string, unknown>;

// banco falso encadeável: aplica in/eq/gte/lte e registra as tabelas lidas; o RLS é simulado por `visibleIds`
function fakeDb(tables: Record<string, Row[]>, log: string[] = []) {
  return {
    from(t: string) {
      log.push(t);
      let rows = [...(tables[t] ?? [])];
      const q: Record<string, unknown> = {
        select: () => q,
        in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
        eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
        gte: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) >= v)), q),
        lte: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) <= v)), q),
        limit: () => q,
        then: (res: (v: unknown) => unknown) => res({ data: rows, error: null }),
      };
      return q;
    },
    // A função do banco (testada em faturamento-por-anuncio.db.test.ts): só os imóveis pedidos.
    rpc: async (fn: string, args: { p_property_ids: string[] }) => ({
      data:
        fn === "listing_earnings"
          ? { denied: [], rows: earnings.filter((r) => args.p_property_ids.includes(r.property_id)) }
          : [],
      error: null,
    }),
  };
}

const earnings: EarningsRow[] = [
  { property_id: "p1", listing_title: "Studio 101", net: 1000, channel_fee: 150, cleaning_fee: 100 },
  { property_id: "p2", listing_title: "Studio 102", net: 600, channel_fee: 90, cleaning_fee: 80 },
  { property_id: "p3", listing_title: "Casa Verde", net: 300, channel_fee: 45, cleaning_fee: 60 },
  { property_id: "x9", listing_title: "Alheio", net: 99999, channel_fee: 1, cleaning_fee: 1 },
].map((r) => ({
  ...r,
  channel: "airbnb",
  listing_id: r.property_id,
  is_twin: false,
  month: "2026-12",
  state: "received",
  currency: "BRL",
  codes: [`c-${r.property_id}`],
  host_unknown: [],
  host: r.net,
  cohost: 0,
  extras: 0,
  estimated_splits: 0,
}));

const TODAY = "2026-12-03";
beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-03T15:00:00Z"));
});
afterAll(() => vi.useRealTimers());
const props = [
  {
    id: "p1",
    name: "Studio 101",
    address: "Rua das Flores, 100 - apto 101",
    city: "Foz do Iguaçu",
    in_condominium: true,
    has_elevator: true,
    gate_label: "Portão A",
    parking_spots: ["1"],
    airbnb_guest_count: 2,
    airbnb_bedroom_count: 1,
    airbnb_bathroom_count: 1,
    airbnb_amenities: [
      { name: "Piscina", available: true },
      { name: "Ar-condicionado", available: true },
    ],
  },
  {
    id: "p2",
    name: "Studio 102",
    address: "Rua das Flores, 100 - apto 102",
    city: "Foz do Iguaçu",
    in_condominium: true,
    airbnb_guest_count: 4,
    airbnb_bedroom_count: 2,
    airbnb_bathroom_count: 1,
    airbnb_amenities: [{ name: "Piscina", available: true }],
  },
  {
    id: "p3",
    name: "Casa Verde",
    address: "Av. Brasil, 500",
    city: "Curitiba",
    in_condominium: false,
    airbnb_guest_count: 6,
    airbnb_bedroom_count: 3,
    airbnb_bathroom_count: 2,
    airbnb_amenities: [],
  },
  // fora do alcance: não está em ctx.propertyIds (o RLS real não devolveria)
  {
    id: "x9",
    name: "Alheio",
    address: "Rua das Flores, 100 - apto 103",
    city: "Foz do Iguaçu",
    in_condominium: true,
    airbnb_guest_count: 9,
    airbnb_bedroom_count: 4,
    airbnb_bathroom_count: 3,
    airbnb_amenities: [],
  },
];
const reservas = [
  {
    id: "r1",
    property_id: "p1",
    checkin_date: "2026-12-03",
    checkout_date: "2026-12-05",
    status: "confirmed",
    source: "channex",
    amount: 1000,
    ota_commission: 150,
    cleaning_fee: 100,
    cohost_payout: 0,
    host_net_payout: 1000,
  },
  {
    id: "r2",
    property_id: "p2",
    checkin_date: "2026-12-01",
    checkout_date: "2026-12-03",
    status: "confirmed",
    source: "channex",
    amount: 600,
    ota_commission: 90,
    cleaning_fee: 80,
    cohost_payout: 0,
    host_net_payout: 600,
  },
  {
    id: "r3",
    property_id: "p3",
    checkin_date: "2026-12-02",
    checkout_date: "2026-12-03",
    status: "completed",
    source: "channex",
    amount: 300,
    ota_commission: 45,
    cleaning_fee: 60,
    cohost_payout: 0,
    host_net_payout: 300,
  },
  {
    id: "r4",
    property_id: "x9",
    checkin_date: "2026-12-03",
    checkout_date: "2026-12-04",
    status: "confirmed",
    source: "channex",
    amount: 99999,
    ota_commission: 1,
    cleaning_fee: 1,
    cohost_payout: 0,
    host_net_payout: 99999,
  },
  {
    id: "r5",
    property_id: "p1",
    checkin_date: "2026-12-03",
    checkout_date: "2026-12-04",
    status: "blocked",
    source: "manual",
    amount: 5000,
    ota_commission: 0,
    cleaning_fee: 0,
    cohost_payout: 0,
    host_net_payout: 5000,
  },
];
const tables = {
  properties: props,
  property_reservations: reservas,
  guest_arrival_status: [
    {
      reservation_id: "r2",
      kind: "checkout",
      status: "pending",
      done_at: null,
      assigned_provider_id: "prov1",
    },
    {
      reservation_id: "r3",
      kind: "checkout",
      status: "done",
      done_at: "2026-12-03T10:00:00Z",
      concluded_at: "2026-12-03T10:00:00Z",
      cleaning_type: "normal",
      assigned_provider_id: "prov1",
    },
  ],
  tasks: [
    { property_id: "p1", category: "maintenance", priority: "high", status: "pending" },
    { property_id: "p1", category: "maintenance", priority: "low", status: "pending" },
    { property_id: "p2", category: "maintenance", priority: "medium", status: "pending" },
    { property_id: "p3", category: "financial", priority: "high", status: "pending" },
    { property_id: "x9", category: "maintenance", priority: "high", status: "pending" },
  ],
  owner_ledger_entries: [
    { property_id: "p1", direction: "payable", amount: 200, paid_at: null, due_date: "2026-12-02" },
    {
      property_id: "p2",
      direction: "receivable",
      amount: 50,
      paid_at: null,
      due_date: "2026-12-02",
    },
    {
      property_id: "x9",
      direction: "payable",
      amount: 7777,
      paid_at: null,
      due_date: "2026-12-02",
    },
  ],
};

function ctx(log: string[] = []): AssistantToolContext {
  return {
    supabase: fakeDb(tables, log),
    userId: "u1",
    propertyIds: ["p1", "p2", "p3"],
  } as unknown as AssistantToolContext;
}
const tool = (name: string, c = ctx()) =>
  buildReadOnlyAssistantTools(c).find((t) => t.name === name)!;

describe("datas e ocupação", () => {
  it("janelas de período", () => {
    expect(periodWindow("hoje", TODAY)).toEqual({ de: TODAY, ate: TODAY });
    expect(periodWindow("7dias", TODAY)).toEqual({ de: TODAY, ate: "2026-12-09" });
    expect(periodWindow("mes", TODAY)).toEqual({ de: "2026-12-01", ate: "2026-12-31" });
  });
  it("noite do check-out não conta", () => {
    expect(
      occupiedNights({ checkin_date: "2026-12-03", checkout_date: "2026-12-05" }, TODAY, TODAY),
    ).toBe(1);
    expect(
      occupiedNights({ checkin_date: "2026-12-01", checkout_date: "2026-12-03" }, TODAY, TODAY),
    ).toBe(0);
  });
});

describe("panorama_geral_operacao", () => {
  it("consolida o portfólio visível e ignora imóvel fora do alcance", async () => {
    const out = (await tool("panorama_geral_operacao").execute({ periodo: "hoje" })) as Awaited<
      ReturnType<typeof loadPanorama>
    >;
    expect(out.imoveisAtivos).toBe(3);
    expect(out.checkins).toBe(1); // r1 (r4 é de imóvel alheio, r5 é bloqueio)
    expect(out.checkouts).toBe(2); // r2 e r3
    expect(out.limpezas).toEqual({ aguardando: 0, emAndamento: 1, concluidas: 1, naoRealizadas: 0 });
    expect(out.ocupacaoGlobalPct).toBe(33.33); // 1 noite ocupada (p1) de 3 imóveis
    expect(out.pendenciasAbertas).toEqual({ total: 4, manutencao: 3, altaPrioridade: 2 });
    expect(out.topManutencao!.map((t) => [t.imovel, t.abertas])).toEqual([
      ["Studio 101", 2],
      ["Studio 102", 1],
    ]);
  });
  it("consulta só com o cliente da pessoa e com os ids visíveis", async () => {
    const log: string[] = [];
    await tool("panorama_geral_operacao", ctx(log)).execute({ periodo: "7dias" });
    expect(log).toContain("property_reservations");
    expect(log).toContain("tasks");
  });
  it("sem acesso a imóvel nenhum devolve vazio com orientação", async () => {
    const c = {
      supabase: fakeDb(tables),
      userId: "u1",
      propertyIds: [],
    } as unknown as AssistantToolContext;
    const out = (await tool("panorama_geral_operacao", c).execute({ periodo: "hoje" })) as Record<
      string,
      unknown
    >;
    expect(out.imoveisAtivos).toBe(0);
  });
  it("monta as linhas do contexto do turno", async () => {
    const p = await loadPanorama({
      db: fakeDb(tables),
      properties: props.slice(0, 3).map((x) => ({ id: x.id, name: x.name })),
      periodo: "hoje",
      today: TODAY,
    });
    const lines = renderPanoramaLines(p);
    expect(lines[0]).toContain("3 imóvel(is) ativo(s); 1 check-in(s), 2 check-out(s)");
    expect(lines.join("\n")).toContain(
      "Pendências abertas: 4 (3 de manutenção, 2 de alta prioridade)",
    );
    const ctxText = renderAssistantContext({
      today: TODAY,
      currentPath: null,
      scope: {
        propertyCount: 3,
        properties: [],
        role: "owner",
        isAccountOwner: true,
        integrations: [],
        personal: [],
        panorama: lines,
      },
    });
    expect(ctxText).toContain("PANORAMA OPERACIONAL DE HOJE");
  });
});

describe("conciliar_financeiro_consolidado", () => {
  it("soma vários imóveis, aplica a fórmula e rankeia", async () => {
    const out = (await tool("conciliar_financeiro_consolidado").execute({
      de: "2026-12-01",
      ate: "2026-12-31",
      taxaGestaoPct: 10,
    })) as any;
    expect(out.totais.faturamentoBruto).toBe(2185);
    expect(out.totais.comissaoCanal).toBe(285);
    expect(out.totais.taxaLimpeza).toBe(240);
    expect(out.totais.despesasLivroCaixa).toBe(200);
    // 2185 − 285 − 240 − 190 − 200 + 50
    expect(out.repasseGlobal.repasseLiquido).toBe(1320);
    expect(out.rankingMaiorReceita[0].imovel).toBe("Studio 101");
    expect(out.rankingMaiorCusto[0].imovel).toBe("Studio 101");
    expect(JSON.stringify(out)).not.toContain("99999");
  });
  it("sem imovel_ids usa todos os visíveis; ids de fora do alcance são recusados", async () => {
    const out = (await tool("conciliar_financeiro_consolidado").execute({
      de: "2026-12-01",
      ate: "2026-12-31",
      imovel_ids: ["x9"],
    })) as any;
    expect(out.erro).toBeDefined();
    expect(out.foraDoAlcance).toEqual(["x9"]);
    const parcial = (await tool("conciliar_financeiro_consolidado").execute({
      de: "2026-12-01",
      ate: "2026-12-31",
      imovel_ids: ["p3", "x9"],
    })) as any;
    expect(parcial.totais.faturamentoBruto).toBe(345);
    expect(parcial.foraDoAlcance).toEqual(["x9"]);
  });
  it("sem taxa de gestão registra pendência e rejeita período inválido", async () => {
    const out = (await tool("conciliar_financeiro_consolidado").execute({
      de: "2026-12-01",
      ate: "2026-12-31",
    })) as any;
    expect(out.repasseGlobal.pendencias.length).toBe(1);
    const bad = (await tool("conciliar_financeiro_consolidado").execute({
      de: "x",
      ate: "y",
    })) as any;
    expect(bad.erro).toContain("Período inválido");
  });
});

describe("consolidado com anúncio gêmeo", () => {
  it("ranking por anúncio isolado; o total conta cada valor uma vez; fora da permissão vira aviso", () => {
    const row = (property_id: string, listing_id: string, net: number, is_twin = false) => ({
      ...earnings[0]!,
      property_id,
      listing_id,
      listing_title: `Anúncio ${listing_id}`,
      is_twin,
      net,
      host: net,
      channel_fee: 0,
    });
    const out = consolidateFinance({
      earnings: [row("casa", "1", 100), row("casa", "9", 50, true), row("outra", "2", 120)],
      reservations: [],
      ledger: [],
      names: new Map([
        ["casa", "Casa"],
        ["outra", "Outra Casa"],
      ]),
      taxaGestaoPct: 0,
    });
    // Somada com o gêmeo a casa daria 150 e passaria à frente; isolada, fica atrás da outra.
    expect(
      out.rankingMaiorReceita.map((x) => [("anuncio" in x && x.anuncio) || x.imovel, x.receitaBruta]),
    ).toEqual([
      ["Outra Casa", 120],
      ["Anúncio 1", 100],
      ["Anúncio 9", 50],
    ]);
    expect(out.totais.faturamentoBruto).toBe(270);
    expect(out.imoveisConsiderados).toBe(2);
  });
});

describe("consultar_complexo_endereco e comparativo", () => {
  it("agrupa as unidades do mesmo edifício e aponta áreas comuns declaradas", async () => {
    expect(complexKey(props[0]!)).toBe(complexKey(props[1]!));
    const out = (await tool("consultar_complexo_endereco").execute({
      consulta: "rua das flores",
    })) as any;
    expect(out.total).toBe(1);
    const g = out.complexos[0];
    expect(g.totalUnidades).toBe(2); // x9 não é visível
    expect(g.unidades.map((u: any) => u.nome).sort()).toEqual(["Studio 101", "Studio 102"]);
    expect(g.areasDeclaradas.find((a: any) => a.item === "Piscina").declaradoEmUnidades).toBe(
      2,
    );
    expect(g.areasDeclaradas.some((a: any) => a.item.includes("Portão A"))).toBe(true);
  });
  it("filtra por capacidade e comodidade e informa ocupação e edifício compartilhado", async () => {
    const out = (await tool("consultar_portfolico_comparativo").execute({
      capacidade_minima: 2,
      comodidades: ["piscina"],
      periodo: "hoje",
    })) as any;
    expect(out.imoveis.map((i: any) => i.nome).sort()).toEqual(["Studio 101", "Studio 102"]);
    const s101 = out.imoveis.find((i: any) => i.nome === "Studio 101");
    expect(s101.compartilhaEdificio).toBe(true);
    expect(s101.ocupacao.situacao).toBe("ocupado o período todo");
    const ar = (await tool("consultar_portfolico_comparativo").execute({
      comodidades: ["ar"],
    })) as any;
    expect(ar.total).toBe(1);
    const ids = (await tool("consultar_portfolico_comparativo").execute({ ids: ["x9"] })) as any;
    expect(ids.total).toBe(0);
  });
});

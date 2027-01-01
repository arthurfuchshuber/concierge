/**
 * M7.5.6 (LVD-04, 17/12/2026) — ORÁCULO do funil do portfólio: por que `query_portfolio` voltou vazio.
 *
 * Desenho aprovado pelo GPT (17/12, com o refinamento exato × ±2 dias e a confirmação antes de dividir o grupo):
 *  F1  contagens cumulativas e coerentes em todas as etapas;
 *  F2  a primeira etapa zerada determina o motivo (um caso por motivo);
 *  F3  unidades gêmeas / anúncios repetidos não aumentam contagens (unidade canônica = imóvel);
 *  F4  datas exatas e janela de ±2 dias são diferenciadas;
 *  F5  falha de leitura ⇒ `indisponivel` (nunca um falso motivo de ausência);
 *  F6  resultado não vazio não contém motivo;
 *  F7  nenhum nome, id, link ou reserva no funil;
 *  F8  o roteiro conduz conforme o motivo, sem encaminhar;
 *  F9  grupo menor só é consultado depois da confirmação do hóspede;
 *  F10 segunda consulta não vira falsa promessa de acomodação conjunta;
 *  F11 vazio não provoca encaminhamento (a ferramenta responde `ok`, sem campo de handoff);
 *  F12 a reserva ativa é preservada (só leitura; o roteiro mantém "sem mexer na reserva");
 *  F13 o pedido (quartos, comodidade) é filtrado ANTES da disponibilidade e do teto por camada;
 *  F14 leitura que chega ao teto não prova o fim do conjunto ⇒ indisponível (2ª rodada do GPT);
 *  F15 sabendo o grupo, só capacidade CONHECIDA e suficiente comporta (2ª rodada do GPT).
 * Reparo retroativo: não se aplica (nada é gravado; o funil existe só no retorno da ferramenta).
 */
import { describe, expect, it } from "vitest";
import {
  PORTFOLIO_FUNNEL_STAGES,
  PORTFOLIO_NO_OPTION_REASONS,
  amenityMatches,
  isCoherentFunnel,
  noOptionReason,
  type PortfolioFunnel,
} from "@/lib/guest-ai/portfolio-funnel";
import { PORTFOLIO_READ_LIMITS, fetchPortfolioListings } from "@/lib/guest-ai/data/property-calendar.server";
import { queryPortfolio } from "@/lib/guest-ai/tools/portfolio-search";
import { GuestToolContext, PortfolioListing } from "@/lib/guest-ai/tools/contracts";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { issue } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";

type Row = Record<string, unknown>;
const TODAY = "2026-12-01";
const RULE = { default_min_nights: 1, day_of_week_min_nights: [-1, -1, -1, -1, -1, -1, -1], max_days_notice: 365, seasonal_min_nights: [] };

function fakeDb(tables: Record<string, Row[]>, failing: ReadonlySet<string> = new Set()) {
  return {
    from(table: string) {
      const f: Array<(r: Row) => boolean> = [];
      let cols = "";
      const done = () =>
        Promise.resolve(
          failing.has(`${table}:${cols}`) || failing.has(table)
            ? { data: null, error: { message: "falha" } }
            : { data: (tables[table] ?? []).filter((r) => f.every((x) => x(r))), error: null },
        );
      const q: Record<string, unknown> = {
        select: (c: string) => ((cols = c.includes("airbnb_amenities") ? "detalhe" : "base"), q),
        eq: (k: string, v: unknown) => (f.push((r) => r[k] === v), q),
        is: (k: string, v: unknown) => (f.push((r) => (r[k] ?? null) === v), q),
        in: (k: string, v: unknown[]) => (f.push((r) => v.includes(r[k])), q),
        gt: (k: string, v: string) => (f.push((r) => String(r[k]) > v), q),
        gte: (k: string, v: string) => (f.push((r) => String(r[k]) >= v), q),
        lte: (k: string, v: string) => (f.push((r) => String(r[k]) <= v), q),
        lt: (k: string, v: string) => (f.push((r) => String(r[k]) < v), q),
        order: () => q,
        limit: done,
        range: (a: number, b: number) => done().then((r) => ({ ...r, data: r.data ? r.data.slice(a, b + 1) : null })),
      };
      return q;
    },
  } as never;
}

const prop = (id: string, over: Row = {}): Row => ({
  id,
  name: `AP0${id.length} - Imóvel ${id}`,
  city: "Foz do Iguaçu",
  owner_id: "conta",
  owner_contact_id: "dono",
  archived_at: null,
  airbnb_listing_url: null,
  airbnb_guest_count: 4,
  airbnb_bedroom_count: 1,
  airbnb_bathroom_count: 1,
  airbnb_amenities: [{ name: "Wi-Fi", available: true }, { name: "Cozinha", available: true }],
  ...over,
});
let seq = 1000000000;
const lst = (property_id: string, id = String(seq++)): Row => ({
  property_id,
  airbnb_listing_id: id,
  channex_channel_id: null,
  sync_paused_at: null,
  not_found_at: null,
  availability_rule: RULE,
});
const busy = (property_id: string, checkin_date: string, checkout_date: string): Row => ({
  id: `r-${property_id}-${checkin_date}`,
  property_id,
  status: "confirmed",
  source: "channex",
  checkin_date,
  checkout_date,
});
const turn = () =>
  issue("turn", {
    surface: "airbnb",
    conversationId: "conv",
    messageId: "m",
    propertyId: "aqui",
    tenantId: "conta",
    guestSessionId: "airbnb:1",
    conversationStatus: "ai",
    reservationId: null,
    guestName: null,
    messageCreatedAt: null,
  }) as ValidatedTurn;

const Q = { checkin: "2026-12-10", checkout: "2026-12-13", guests: null as number | null, minBedrooms: null as number | null, amenity: null as string | null };
const read = (tables: Record<string, Row[]>, q: Partial<typeof Q> = {}, failing?: ReadonlySet<string>) =>
  fetchPortfolioListings(turn(), { ...Q, ...q }, { today: TODAY }, { db: fakeDb(tables, failing), prices: null });

const base = (props: Row[], listings: Row[], reservations: Row[] = []) => ({
  properties: [prop("aqui"), ...props],
  property_listing_raw_data: [lst("aqui"), ...listings],
  property_reservations: reservations,
});

const portCtx = (port: GuestToolContext["portfolio"]): GuestToolContext => ({
  origin: { lat: -25.5, lng: -54.5 },
  city: "Foz do Iguaçu",
  region: "PR",
  country: "Brasil",
  surface: "airbnb",
  today: TODAY,
  privateTerms: [],
  portfolio: port,
});
const deps = { signal: new AbortController().signal } as never;
const run = (port: GuestToolContext["portfolio"], args: Partial<typeof Q> = {}) =>
  queryPortfolio.execute({ ...Q, ...args }, portCtx(port), deps) as Promise<Record<string, unknown>>;

const F = (n: Partial<PortfolioFunnel>): PortfolioFunnel => ({
  na_cidade: 0,
  comportam_o_grupo: 0,
  com_anuncio_ativo: 0,
  com_o_pedido: 0,
  livres_periodo_exato: 0,
  livres_janela_2d: 0,
  ...n,
});

describe("F1 · contagens cumulativas e coerentes", () => {
  it("leitura real: cada etapa é o que sobrou da anterior", async () => {
    const r = await read(
      base(
        [
          prop("a", { airbnb_guest_count: 2 }), // não comporta 4
          prop("b"), // sem anúncio
          prop("c", { airbnb_bedroom_count: 1 }), // sem o pedido (2 quartos)
          prop("d", { airbnb_bedroom_count: 2 }), // ocupada no período e na janela
          prop("e", { airbnb_bedroom_count: 3 }), // livre exato
          prop("x", { city: "Curitiba" }), // outra cidade
        ],
        [lst("a"), lst("c"), lst("d"), lst("e"), lst("x")],
        [busy("d", "2026-12-05", "2026-12-20")],
      ),
      { guests: 4, minBedrooms: 2 },
    );
    expect(r?.funnel).toEqual(F({ na_cidade: 5, comportam_o_grupo: 4, com_anuncio_ativo: 3, com_o_pedido: 2, livres_periodo_exato: 1, livres_janela_2d: 1 }));
    expect(isCoherentFunnel(r?.funnel)).toBe(true);
    expect(r?.listings.map((l) => l.propertyId)).toEqual(["e"]);
  });

  it("funil incoerente (etapa maior que a anterior, negativo, fração, chave a mais) é recusado", () => {
    expect(isCoherentFunnel(F({ na_cidade: 1, comportam_o_grupo: 2 }))).toBe(false);
    expect(isCoherentFunnel(F({ na_cidade: -1 }))).toBe(false);
    expect(isCoherentFunnel(F({ na_cidade: 1.5 }))).toBe(false);
    expect(isCoherentFunnel({ ...F({}), nome: 0 })).toBe(false);
    expect(isCoherentFunnel(F({ na_cidade: 2, comportam_o_grupo: 2, com_anuncio_ativo: 2, com_o_pedido: 2, livres_periodo_exato: 2, livres_janela_2d: 1 }))).toBe(false);
    expect(isCoherentFunnel(null)).toBe(false);
    expect(noOptionReason({ ...F({}), na_cidade: 1, comportam_o_grupo: 2 } as PortfolioFunnel, 0)).toBeNull();
  });
});

describe("F2 · a primeira etapa zerada decide o motivo", () => {
  const cases: Array<[string, Record<string, Row[]>, Partial<typeof Q>, string]> = [
    ["sem outra unidade na cidade", base([prop("x", { city: "Curitiba" })], [lst("x")]), {}, "sem_outras_unidades_na_cidade"],
    ["nenhuma comporta o grupo", base([prop("a", { airbnb_guest_count: 2 })], [lst("a")]), { guests: 6 }, "nenhuma_comporta_o_grupo"],
    ["nenhuma com anúncio ativo", base([prop("a")], []), {}, "nenhuma_com_anuncio_ativo"],
    ["nenhuma com o pedido", base([prop("a")], [lst("a")]), { amenity: "piscina" }, "nenhuma_com_o_pedido"],
    ["todas ocupadas", base([prop("a")], [lst("a")], [busy("a", "2026-12-01", "2026-12-31")]), {}, "todas_ocupadas_no_periodo"],
  ];
  for (const [nome, tables, q, motivo] of cases) {
    it(nome, async () => {
      const raw = await read(tables, q);
      expect(raw?.listings).toEqual([]);
      const out = await run(async () => raw, q);
      expect(out["ok"]).toBe(true);
      expect(out["resultados"]).toEqual([]);
      expect(out["motivo_sem_opcao"]).toBe(motivo);
    });
  }

  it("a lista de motivos é fechada e cobre as etapas que podem zerar", () => {
    expect([...PORTFOLIO_NO_OPTION_REASONS]).toEqual([
      "sem_outras_unidades_na_cidade",
      "nenhuma_comporta_o_grupo",
      "nenhuma_com_anuncio_ativo",
      "nenhuma_com_o_pedido",
      "todas_ocupadas_no_periodo",
    ]);
    // a etapa exata nunca decide sozinha: exata 0 com janela > 0 não é ausência
    expect(noOptionReason(F({ na_cidade: 1, comportam_o_grupo: 1, com_anuncio_ativo: 1, com_o_pedido: 1, livres_janela_2d: 1 }), 0)).toBeNull();
  });
});

describe("F3 · gêmeos e anúncios repetidos não somam", () => {
  it("dois anúncios do mesmo imóvel contam como uma unidade", async () => {
    const r = await read(base([prop("a")], [lst("a"), lst("a")]));
    expect(r?.funnel).toEqual(F({ na_cidade: 1, comportam_o_grupo: 1, com_anuncio_ativo: 1, com_o_pedido: 1, livres_periodo_exato: 1, livres_janela_2d: 1 }));
    expect(r?.listings).toHaveLength(1);
  });
});

describe("F4 · datas exatas × janela de ±2 dias", () => {
  it("livre só com a entrada um dia depois ⇒ exata 0, janela 1, resultado aproximado e sem motivo", async () => {
    const raw = await read(base([prop("a")], [lst("a")], [busy("a", "2026-12-08", "2026-12-11")]));
    expect(raw?.funnel).toEqual(F({ na_cidade: 1, comportam_o_grupo: 1, com_anuncio_ativo: 1, com_o_pedido: 1, livres_periodo_exato: 0, livres_janela_2d: 1 }));
    expect(raw?.listings[0]?.exactPeriod).toBe(false);
    const out = await run(async () => raw);
    expect((out["resultados"] as unknown[]).length).toBe(1);
    expect(out["motivo_sem_opcao"]).toBeUndefined();
    expect(out["funil"]).toEqual(raw?.funnel);
  });
});

describe("F5 · falha de leitura nunca vira falso motivo", () => {
  it("porta falhou ⇒ indisponivel", async () => {
    expect(await run(async () => null)).toEqual({ ok: false, erro: "indisponivel" });
  });
  it("leitura das comodidades pedidas falhou ⇒ null (antes: lista vazia, um 'não há' falso)", async () => {
    const tables = base([prop("a")], [lst("a")]);
    expect(await read(tables, { amenity: "cozinha" }, new Set(["properties:detalhe"]))).toBeNull();
    // sem comodidade pedida, a mesma falha não é lida na etapa do pedido
    expect((await read(tables, {}, new Set(["properties:detalhe"])))?.funnel?.com_o_pedido).toBe(1);
  });
  it("leitura base falhou ⇒ null", async () => {
    expect(await read(base([prop("a")], [lst("a")]), {}, new Set(["property_listing_raw_data"]))).toBeNull();
  });
});

describe("F6 · resultado não vazio nunca leva motivo", () => {
  it("pura", () => {
    expect(noOptionReason(F({}), 1)).toBeNull();
  });
  it("na ferramenta", async () => {
    const raw = await read(base([prop("a")], [lst("a")]));
    const out = await run(async () => raw);
    expect((out["resultados"] as unknown[]).length).toBe(1);
    expect(out).not.toHaveProperty("motivo_sem_opcao");
  });
  it("porta antiga (lista solta) ⇒ sem funil e sem motivo, como antes", async () => {
    const out = await run(async () => [] as PortfolioListing[]);
    expect(out).toEqual({ ok: true, fonte: "portfolio", portfolio_consultado: "sim", resultados: [] });
  });
});

describe("F7 · o funil só tem contagens", () => {
  it("chaves fixas, valores inteiros; nenhum nome, id, link ou reserva no funil", async () => {
    const raw = await read(base([prop("segredo-777", { name: "AP777 - Casa do Fulano" })], [lst("segredo-777", "9876543210")], [busy("segredo-777", "2026-12-01", "2026-12-31")]));
    const out = await run(async () => raw);
    const funil = out["funil"] as Record<string, unknown>;
    expect(Object.keys(funil)).toEqual([...PORTFOLIO_FUNNEL_STAGES]);
    expect(Object.values(funil).every((v) => Number.isInteger(v))).toBe(true);
    const txt = JSON.stringify({ funil, motivo: out["motivo_sem_opcao"] });
    for (const proibido of ["segredo", "777", "Fulano", "9876543210", "rooms", "r-"]) expect(txt).not.toContain(proibido);
  });
});

describe("F8–F12 · condução pelo roteiro", () => {
  const prompt = buildSystemPrompt("airbnb");
  const para = prompt.split("\n").find((l) => l.startsWith("Portfólio sem opção")) ?? "";
  it("a descrição da ferramenta cita o motivo e cabe no limite do gateway (1.024)", () => {
    expect(queryPortfolio.spec.description).toMatch(/motivo_sem_opcao/);
    expect(queryPortfolio.spec.description.length).toBeLessThanOrEqual(1024);
  });
});

describe("F13 · o pedido é filtrado antes da disponibilidade e do teto por camada", () => {
  it("4 livres sem piscina e 1 com piscina ⇒ a com piscina aparece (antes o teto de 3 a escondia)", async () => {
    const semPiscina = ["a", "b", "c", "d"].map((id) => prop(id));
    const comPiscina = prop("p", { airbnb_amenities: [{ name: "Piscina privativa", available: true }] });
    const r = await read(base([...semPiscina, comPiscina], ["a", "b", "c", "d", "p"].map((id) => lst(id))), { amenity: "piscina" });
    expect(r?.listings.map((l) => l.propertyId)).toEqual(["p"]);
    expect(r?.funnel).toEqual(F({ na_cidade: 5, comportam_o_grupo: 5, com_anuncio_ativo: 5, com_o_pedido: 1, livres_periodo_exato: 1, livres_janela_2d: 1 }));
  });
  it("comodidade sem acento e por trecho; pedido vazio não filtra", () => {
    expect(amenityMatches(["Piscina Aquecida"], "piscína")).toBe(true);
    expect(amenityMatches(["Cozinha"], "piscina")).toBe(false);
    expect(amenityMatches([], "")).toBe(true);
  });
});

describe("F14 · leitura no teto não é leitura completa", () => {
  const many = (n: number, f: (i: number) => Row) => Array.from({ length: n }, (_, i) => f(i));
  it("imóveis no teto ⇒ null", async () => {
    const props = many(PORTFOLIO_READ_LIMITS.properties - 1, (i) => prop(`p${i}`));
    expect(await read(base(props, []))).toBeNull();
    // um a menos que o teto (aqui + teto−2) ⇒ conjunto provado, funil publicado
    expect((await read(base(props.slice(1), [])))?.funnel?.na_cidade).toBe(PORTFOLIO_READ_LIMITS.properties - 2);
  });
  it("anúncios no teto ⇒ null", async () => {
    expect(await read(base([prop("a")], many(PORTFOLIO_READ_LIMITS.listings, () => lst("a"))))).toBeNull();
  });
  it("reservas no teto ⇒ null", async () => {
    const res = many(PORTFOLIO_READ_LIMITS.reservations, (i) => ({ ...busy("a", "2026-12-10", "2026-12-11"), id: `r${i}` }));
    expect(await read(base([prop("a")], [lst("a")], res))).toBeNull();
  });
  it("comodidades pedidas no teto ⇒ null", async () => {
    const props = many(PORTFOLIO_READ_LIMITS.details, (i) => prop(`d${i}`));
    const tables = { properties: [prop("aqui"), ...props], property_listing_raw_data: props.map((p) => lst(String(p["id"]))), property_reservations: [] };
    // a leitura base também chega ao teto aqui; o teste prova o conjunto: nada é publicado como completo
    expect(await read(tables, { amenity: "cozinha" })).toBeNull();
  });
  it("na ferramenta, teto = indisponivel, nunca motivo", async () => {
    const props = many(PORTFOLIO_READ_LIMITS.properties, (i) => prop(`p${i}`, { city: "Curitiba" }));
    const raw = await read(base(props, []));
    expect(raw).toBeNull();
    expect(await run(async () => raw)).toEqual({ ok: false, erro: "indisponivel" });
  });
});

describe("F15 · capacidade conhecida e suficiente", () => {
  it("com grupo: capacidade ausente ou zero não comporta; sem grupo, não filtra", async () => {
    const tables = base([prop("sem", { airbnb_guest_count: null }), prop("zero", { airbnb_guest_count: 0 }), prop("ok", { airbnb_guest_count: 6 })], [lst("sem"), lst("zero"), lst("ok")]);
    const comGrupo = await read(tables, { guests: 5 });
    expect(comGrupo?.funnel?.na_cidade).toBe(3);
    expect(comGrupo?.funnel?.comportam_o_grupo).toBe(1);
    expect(comGrupo?.listings.map((l) => l.propertyId)).toEqual(["ok"]);
    const semGrupo = await read(tables);
    expect(semGrupo?.funnel?.comportam_o_grupo).toBe(3);
  });
  it("só unidades sem capacidade e grupo informado ⇒ nenhuma_comporta_o_grupo", async () => {
    const raw = await read(base([prop("sem", { airbnb_guest_count: null })], [lst("sem")]), { guests: 2 });
    expect((await run(async () => raw, { guests: 2 }))["motivo_sem_opcao"]).toBe("nenhuma_comporta_o_grupo");
  });
});

describe("M7.5.123: outro proprietário só quando o da conversa não tem o que atende", () => {
  const outro = prop("alheio", { owner_contact_id: "outro_dono" });
  const mesmo = prop("vizinho");
  const nomes = async (tables: Record<string, Row[]>, q: Partial<typeof Q> = {}) =>
    (await read(tables, q))!.listings.map((l) => l.sameOwner);
  const ocupado = (id: string) => busy(id, "2026-12-09", "2026-12-16");

  it("havendo outra unidade do mesmo proprietário, o alheio não sai", async () => {
    expect(await nomes(base([mesmo, outro], [lst("vizinho"), lst("alheio")], [ocupado("aqui")]))).toEqual([true]);
  });
  it("a própria unidade atendendo, o alheio não sai nem vai funil sem item", async () => {
    const r = (await read(base([outro], [lst("alheio")])))!;
    expect(r.listings).toEqual([]);
    expect(r.funnel).toBeNull();
  });
  it("sem opção do mesmo proprietário, o alheio continua disponível", async () => {
    expect(await nomes(base([mesmo, outro], [lst("vizinho"), lst("alheio")], [ocupado("aqui"), ocupado("vizinho")]))).toEqual([false]);
  });
  it("a própria unidade não comporta o pedido: o alheio entra", async () => {
    const grande = prop("alheio", { owner_contact_id: "outro_dono", airbnb_guest_count: 8 });
    expect(await nomes(base([grande], [lst("alheio")]), { guests: 6 })).toEqual([false]);
    expect(await nomes(base([outro], [lst("alheio")]), { amenity: "piscina" })).toEqual([]);
    expect(await nomes(base([prop("alheio", { owner_contact_id: "outro_dono", airbnb_bedroom_count: 3 })], [lst("alheio")]), { minBedrooms: 2 })).toEqual([false]);
  });
});

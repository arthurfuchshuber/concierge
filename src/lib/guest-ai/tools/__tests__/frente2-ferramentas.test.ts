/**
 * FRENTE 2 (01/12/2026) — ferramentas em tempo real: `search_web` (Firecrawl pelo conector do Lovable) e
 * `query_portfolio` (imóveis da mesma conta). Sem rede: transporte e porta falsos.
 *  1. search_web: argumentos validados, privacidade da consulta (nada de nome, telefone, e-mail, código, segredo),
 *     resultado sintetizado (sem HTML nem link), data de cada item e "consultado em".
 *  2. Transporte: POST com chaves só nos cabeçalhos, cache pela consulta, sem segredo ⇒ indisponível.
 *  3. query_portfolio: datas e grupo validados, só link oficial, filtro de quartos, porta ausente ou falha.
 *  4. Registro: cada ferramenta só é oferecida com o que ela precisa.
 *  5. Porta de dados: mesma conta e cidade do turno validado, detalhe público (banheiros, comodidades).
 *  6. Ciclo completo no gerador: 1ª chamada pede as ferramentas, a 2ª recebe os resultados e responde.
 */
import { TEST_COST } from "@/lib/ai-cost/__tests__/test-cost";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComposedPrompt } from "@/lib/guest-ai/orchestrator/contracts";
import { createTurnGenerator } from "@/lib/guest-ai/turn/generator.server";
import type { LlmProvider, ProviderOutcome, ProviderRequest } from "@/lib/guest-ai/llm/providers/types";
import type { ExternalHttp, GuestToolContext, PortfolioListing, PortfolioQuery } from "@/lib/guest-ai/tools/contracts";
import { cleanText, parseWebSearch, refuseWebQuery, searchWeb } from "@/lib/guest-ai/tools/web-search";
import { projectPortfolio, queryPortfolio } from "@/lib/guest-ai/tools/portfolio-search";
import { GUEST_TOOLS, toolSpecsFor } from "@/lib/guest-ai/tools/registry";
import { executeToolCalls } from "@/lib/guest-ai/tools/executor";
import { createExternalHttp, externalToolAvailability, ExternalUnavailable } from "@/lib/guest-ai/tools/external-http.server";
import { availableAmenities, fetchPortfolioListings } from "@/lib/guest-ai/data/property-calendar.server";
import { guestPrivateTerms } from "@/lib/guest-ai/turn/generate.server";
import { issue } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";

const TODAY = "2026-12-01";
const listing = (over: Partial<PortfolioListing> = {}): PortfolioListing => ({
  name: "Studio 103 Aconchegante",
  url: "https://www.airbnb.com.br/rooms/1668251215421954022",
  checkin: "2026-12-10",
  checkout: "2026-12-13",
  nights: 3,
  exactPeriod: true,
  minNights: 2,
  maxGuests: 4,
  bedrooms: 1,
  bathrooms: 1,
  amenities: ["Wi-Fi", "Ar-condicionado", "Cozinha"],
  sameOwner: true,
  avgNightly: 230,
  ...over,
});
const ctx = (over: Partial<GuestToolContext> = {}): GuestToolContext => ({
  origin: { lat: -25.5163, lng: -54.5854 },
  city: "Foz do Iguaçu",
  region: "PR",
  country: "Brasil",
  surface: "airbnb",
  today: TODAY,
  privateTerms: guestPrivateTerms("Izabela Exemplo"),
  portfolio: null,
  ...over,
});
const signal = () => new AbortController().signal;

function fakeExternal(body: unknown, ok = true) {
  const calls: Array<{ provider: string; path: string; body?: string }> = [];
  const http: ExternalHttp = async (provider, path, init) => {
    calls.push({ provider, path, body: init.body });
    return { ok, status: ok ? 200 : 503, json: async () => body };
  };
  return { http, calls };
}

const FIRECRAWL_BODY = {
  success: true,
  data: {
    web: [
      {
        url: "https://www.prf.gov.br/noticia/br-277",
        title: "<b>BR-277</b> tem trânsito lento perto da Ponte da Amizade",
        description: "Fila de 3 km no sentido Paraguai. [Veja o mapa](https://x.com/m) &amp; desvios.",
        date: "há 2 horas",
      },
      { url: "https://g1.globo.com/pr/foz", title: "Chuva forte em Foz do Iguaçu", description: "Alerta da Defesa Civil." },
      { url: "https://g1.globo.com/pr/foz", title: "Chuva forte em Foz do Iguaçu", description: "duplicado" },
      { url: "https://y.com", title: "" },
    ],
  },
};

describe("1 · search_web", () => {
  it("valida os argumentos (consulta e janela de tempo)", () => {
    expect(searchWeb.parse({ query: "trânsito BR-277 Foz do Iguaçu", recency: "dia" })).toEqual({ query: "trânsito BR-277 Foz do Iguaçu", recency: "dia" });
    expect(searchWeb.parse({ query: "ab", recency: "dia" })).toBeNull();
    expect(searchWeb.parse({ query: "trânsito", recency: "ontem" })).toBeNull();
    expect(searchWeb.parse({ query: "x".repeat(200), recency: "dia" })).toBeNull();
    expect(searchWeb.parse(null)).toBeNull();
  });

  it("privacidade: nome do hóspede, telefone, e-mail, código, link e segredo nunca saem para o buscador", () => {
    const terms = guestPrivateTerms("Izabela Exemplo");
    expect(refuseWebQuery("trânsito BR-277 Foz do Iguaçu hoje", terms)).toBeNull();
    expect(refuseWebQuery("Izabela Exemplo Foz do Iguaçu", terms)).toBe("private_term");
    expect(refuseWebQuery("hóspede exemplo check-in", terms)).toBe("private_term");
    expect(refuseWebQuery("contato 45 99999-0003", terms)).toBe("long_number");
    expect(refuseWebQuery("reserva HMXK4821935", terms)).toBe("long_number");
    expect(refuseWebQuery("enviar para ana@gmail.com", terms)).toBe("email");
    expect(refuseWebQuery("site www.exemplo.com.br", terms)).toBe("link");
    expect(refuseWebQuery("senha do wifi Praia2024!", terms)).not.toBeNull();
    // termo curto ou parte de outra palavra não trava busca comum
    expect(refuseWebQuery("maré em Santana do Livramento", guestPrivateTerms("Ana"))).toBeNull();
  });

  it("consulta recusada não vai à rede", async () => {
    const ext = fakeExternal(FIRECRAWL_BODY);
    const r = await searchWeb.execute({ query: "Izabela Exemplo Foz", recency: "dia" }, ctx(), { http: null as never, external: ext.http, signal: signal() });
    expect(r).toEqual({ ok: false, erro: "argumentos_invalidos", estado: "recusada", motivo: "private_term" });
    expect(ext.calls).toHaveLength(0);
  });

  it("resultado sintetizado: título e trecho limpos, só o domínio da fonte, data ou sem_data, consultado_em", async () => {
    const ext = fakeExternal(FIRECRAWL_BODY);
    const r = (await searchWeb.execute({ query: "trânsito BR-277 Foz do Iguaçu", recency: "dia" }, ctx(), { http: null as never, external: ext.http, signal: signal() })) as Record<string, unknown>;
    expect(ext.calls).toEqual([{ provider: "firecrawl", path: "/v2/search", body: expect.any(String) }]);
    const sent = JSON.parse(ext.calls[0]!.body!);
    expect(sent).toMatchObject({ query: "trânsito BR-277 Foz do Iguaçu", tbs: "qdr:d", lang: "pt", country: "br", limit: 5 });
    expect(r).toMatchObject({ ok: true, fonte: "busca_web", consultado_em: TODAY, janela: "dia" });
    expect(r["resultados"]).toEqual([
      { titulo: "BR-277 tem trânsito lento perto da Ponte da Amizade", trecho: "Fila de 3 km no sentido Paraguai. Veja o mapa & desvios.", data: "há 2 horas", fonte: "prf.gov.br" },
      { titulo: "Chuva forte em Foz do Iguaçu", trecho: "Alerta da Defesa Civil.", data: "sem_data", fonte: "g1.globo.com" },
    ]);
    // os endereços vão ao registro por fora (o executor os tira antes do modelo); o que o modelo recebe não tem link
    const { registro, ...forModel } = r as Record<string, unknown> & { registro?: { enderecos: string[] } };
    expect(JSON.stringify(forModel)).not.toMatch(/https?:\/\/|<b>/);
    expect(registro?.enderecos?.every((u) => /^https?:\/\/[^?#]+$/.test(u))).toBe(true);
  });

  it("M7.5.111: com janela de tempo pede notícia (que traz data) e o teto não deixa a página de fora", async () => {
    const ext = fakeExternal(FIRECRAWL_BODY);
    await searchWeb.execute({ query: "situação hoje em Foz", recency: "dia" }, ctx(), { http: null as never, external: ext.http, signal: signal() });
    await searchWeb.execute({ query: "como funciona o aparelho", recency: "qualquer" }, ctx(), { http: null as never, external: ext.http, signal: signal() });
    expect(JSON.parse(ext.calls[0]!.body!).sources).toEqual(["web", "news"]);
    expect(JSON.parse(ext.calls[1]!.body!).sources).toBeUndefined();
    const item = (k: string, i: number) => ({ title: `${k} ${i}`, url: `https://${k}.com.br/${i}` });
    const itens = parseWebSearch({
      success: true,
      data: { news: [1, 2, 3, 4, 5].map((i) => ({ ...item("noticia", i), date: "há 1 hora" })), web: [1, 2, 3, 4, 5].map((i) => item("pagina", i)) },
    })!;
    expect(itens.map((r) => r.titulo)).toEqual(["noticia 1", "pagina 1", "noticia 2", "pagina 2", "noticia 3"]);
  });

  it("janela 'qualquer' não manda filtro de tempo; fora do Brasil não força país", async () => {
    const ext = fakeExternal(FIRECRAWL_BODY);
    await searchWeb.execute({ query: "tide Lisbon today", recency: "qualquer" }, ctx({ country: "Portugal" }), { http: null as never, external: ext.http, signal: signal() });
    const sent = JSON.parse(ext.calls[0]!.body!);
    expect(sent.tbs).toBeUndefined();
    expect(sent.country).toBeUndefined();
  });

  it("provedor fora, sem resultado ou sem transporte ⇒ código fixo, nunca inventa", async () => {
    const down = fakeExternal(null, false);
    expect(await searchWeb.execute({ query: "maré Foz", recency: "dia" }, ctx(), { http: null as never, external: down.http, signal: signal() })).toEqual({ ok: false, erro: "indisponivel", estado: "falhou" });
    const empty = fakeExternal({ success: true, data: { web: [] } });
    expect(await searchWeb.execute({ query: "maré Foz", recency: "dia" }, ctx(), { http: null as never, external: empty.http, signal: signal() })).toMatchObject({ ok: true, estado: "ok", quantidade: 0, profundidade: "resumo", resultados: [] });
    expect(await searchWeb.execute({ query: "maré Foz", recency: "dia" }, ctx(), { http: null as never, signal: signal() })).toEqual({ ok: false, erro: "indisponivel", estado: "falhou" });
    expect(parseWebSearch({ success: false, error: "x" })).toBeNull();
  });

  it("limpeza de texto: HTML, markdown de link e corte sem quebrar palavra", () => {
    expect(cleanText("<p>Olá <a href='x'>mundo</a></p>", 50)).toBe("Olá mundo");
    expect(cleanText("palavra ".repeat(20), 30)!.endsWith("…")).toBe(true);
    expect(cleanText(42, 10)).toBeNull();
  });
});

describe("2 · transporte do Firecrawl", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("POST no conector com as duas chaves SÓ nos cabeçalhos; cache pela consulta", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "gw-secreto");
    vi.stubEnv("FIRECRAWL_API_KEY", "fc-secreto");
    const seen: Array<{ url: string; init: Record<string, unknown> }> = [];
    const http = createExternalHttp({
      fetch: async (url, init) => {
        seen.push({ url, init: init as never });
        return new Response(JSON.stringify(FIRECRAWL_BODY), { status: 200 });
      },
    });
    const a = await http("firecrawl", "/v2/search", { signal: signal(), body: '{"query":"a"}' });
    await http("firecrawl", "/v2/search", { signal: signal(), body: '{"query":"a"}' });
    await http("firecrawl", "/v2/search", { signal: signal(), body: '{"query":"b"}' });
    expect(a.ok).toBe(true);
    expect(seen).toHaveLength(2); // a 2ª igual veio do cache
    expect(seen[0]!.url).toBe("https://connector-gateway.lovable.dev/firecrawl/v2/search");
    expect(seen[0]!.url).not.toMatch(/secreto/);
    expect(seen[0]!.init).toMatchObject({ method: "POST", body: '{"query":"a"}', headers: { Authorization: "Bearer gw-secreto", "X-Connection-Api-Key": "fc-secreto" } });
    expect(externalToolAvailability().webSearch).toBe(true);
  });

  it("sem os segredos: não é oferecida e, se chamada, fica indisponível sem rede", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "");
    vi.stubEnv("FIRECRAWL_API_KEY", "");
    const fetch = vi.fn();
    const http = createExternalHttp({ fetch });
    await expect(http("firecrawl", "/v2/search", { signal: signal(), body: "{}" })).rejects.toBeInstanceOf(ExternalUnavailable);
    expect(fetch).not.toHaveBeenCalled();
    expect(externalToolAvailability().webSearch).toBe(false);
  });
});

describe("3 · query_portfolio", () => {
  const q = (over: Record<string, unknown> = {}) => ({ checkin: "2026-12-10", checkout: "2026-12-13", ...over });

  it("valida datas, noites e grupo", () => {
    expect(queryPortfolio.parse(q({ guests: 6 }))).toEqual({ checkin: "2026-12-10", checkout: "2026-12-13", guests: 6, minBedrooms: null, amenity: null });
    expect(queryPortfolio.parse(q({ checkout: "2026-12-10" }))).toBeNull(); // zero noites
    expect(queryPortfolio.parse(q({ checkin: "10/12/2026" }))).toBeNull();
    expect(queryPortfolio.parse(q({ guests: 0 }))).toBeNull();
    expect(queryPortfolio.parse(q({ checkout: "2027-03-01" }))).toBeNull(); // mais de 60 noites
  });

  it("devolve só dado público com link oficial; quartos mínimos filtram", async () => {
    const port = vi.fn(async (_q: PortfolioQuery) => [
      listing(),
      listing({ name: "Casa 3 quartos", bedrooms: 3, maxGuests: 8, sameOwner: false, exactPeriod: false, checkin: "2026-12-11" }),
      listing({ name: "Sem link oficial", url: "https://booking.com/x" }),
    ]);
    const r = (await queryPortfolio.execute({ checkin: "2026-12-10", checkout: "2026-12-13", guests: 6, minBedrooms: 2 }, ctx({ portfolio: port }), { http: null as never, signal: signal() })) as Record<string, unknown>;
    expect(port).toHaveBeenCalledWith({ checkin: "2026-12-10", checkout: "2026-12-13", guests: 6, minBedrooms: 2 }, expect.anything());
    expect(r).toMatchObject({ ok: true, fonte: "portfolio", portfolio_consultado: "sim" });
    expect(r["resultados"]).toEqual([
      {
        nome: "Casa 3 quartos",
        link_airbnb: "https://www.airbnb.com.br/rooms/1668251215421954022",
        periodo: { entrada: "2026-12-11", saida: "2026-12-13", noites: 3, exato: false },
        minimo_noites: 2,
        capacidade_hospedes: 8,
        quartos: 3,
        banheiros: 1,
        comodidades_principais: ["Wi-Fi", "Ar-condicionado", "Cozinha"],
        camada: "outro_proprietario",
        diaria_media_real: 230,
        areas_externas: { unidades_no_local: 1, natureza: "unidade_unica_no_endereco" },
      },
    ]);
  });

  it("nada livre é resposta (consultado, lista vazia); falha de leitura ou porta ausente ⇒ indisponível", async () => {
    const base = { checkin: "2026-12-10", checkout: "2026-12-13", guests: null, minBedrooms: null };
    expect(await queryPortfolio.execute(base, ctx({ portfolio: async () => [] }), { http: null as never, signal: signal() })).toEqual({ ok: true, fonte: "portfolio", portfolio_consultado: "sim", resultados: [] });
    expect(await queryPortfolio.execute(base, ctx({ portfolio: async () => null }), { http: null as never, signal: signal() })).toEqual({ ok: false, erro: "indisponivel" });
    expect(await queryPortfolio.execute(base, ctx(), { http: null as never, signal: signal() })).toEqual({ ok: false, erro: "indisponivel" });
  });

  it("período no passado não é consultado", async () => {
    const port = vi.fn(async () => [listing()]);
    const r = await queryPortfolio.execute({ checkin: "2026-11-20", checkout: "2026-11-22", guests: null, minBedrooms: null }, ctx({ portfolio: port }), { http: null as never, signal: signal() });
    expect(r).toEqual({ ok: false, erro: "argumentos_invalidos" });
    expect(port).not.toHaveBeenCalled();
  });

  it("projeção nunca deixa sair link fora do formato oficial", () => {
    expect(projectPortfolio([listing({ url: "https://www.airbnb.com.br/rooms/1668251215421954022?ref=x" })])).toEqual([]);
  });
});

describe("4 · registro", () => {
  it("as duas ferramentas estão no registro central", () => {
    expect(GUEST_TOOLS.has("search_web")).toBe(true);
    expect(GUEST_TOOLS.has("query_portfolio")).toBe(true);
  });
  it("busca web só com o conector; portfólio só com a porta e a data de hoje", () => {
    const names = (c: GuestToolContext, web: boolean) => toolSpecsFor(c, { weather: false, flights: false, webSearch: web }).map((s) => s.name);
    expect(names(ctx(), false)).not.toContain("search_web");
    expect(names(ctx(), true)).toContain("search_web");
    expect(names(ctx(), true)).not.toContain("query_portfolio");
    expect(names(ctx({ portfolio: async () => [] }), false)).toContain("query_portfolio");
    expect(names(ctx({ portfolio: async () => [], today: null }), false)).not.toContain("query_portfolio");
  });
});

// ─────────────── 5 · porta de dados ───────────────
type Row = Record<string, unknown>;
const RULE = { default_min_nights: 1, day_of_week_min_nights: [-1, -1, -1, -1, -1, -1, -1], max_days_notice: 365, seasonal_min_nights: [] };
function fakeDb(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      const f: Array<(r: Row) => boolean> = [];
      const q: Record<string, unknown> = {
        select: () => q,
        eq: (k: string, v: unknown) => (f.push((r) => r[k] === v), q),
        is: (k: string, v: unknown) => (f.push((r) => (r[k] ?? null) === v), q),
        in: (k: string, v: unknown[]) => (f.push((r) => v.includes(r[k])), q),
        gt: (k: string, v: string) => (f.push((r) => String(r[k]) > v), q),
        gte: (k: string, v: string) => (f.push((r) => String(r[k]) >= v), q),
        lte: (k: string, v: string) => (f.push((r) => String(r[k]) <= v), q),
        lt: (k: string, v: string) => (f.push((r) => String(r[k]) < v), q),
        order: () => q,
        limit: () => Promise.resolve({ data: (tables[table] ?? []).filter((r) => f.every((x) => x(r))), error: null }),
        range: (a: number, b: number) => Promise.resolve({ data: (tables[table] ?? []).filter((r) => f.every((x) => x(r))).slice(a, b + 1), error: null }),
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
  airbnb_amenities: [{ name: "Wi-Fi", available: true }, { name: "Piscina", available: false }, { name: "Cozinha", available: true }],
  ...over,
});
const lst = (property_id: string, id: string): Row => ({ property_id, airbnb_listing_id: id, channex_channel_id: null, sync_paused_at: null, not_found_at: null, availability_rule: RULE });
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
    guestName: "Izabela Exemplo",
    messageCreatedAt: null,
  }) as ValidatedTurn;

describe("5 · porta de dados do portfólio", () => {
  it("mesma conta e cidade, capacidade para o grupo, detalhe público do anúncio", async () => {
    const db = fakeDb({
      properties: [
        prop("aqui"),
        prop("grande", { airbnb_guest_count: 8, airbnb_bedroom_count: 3, airbnb_bathroom_count: 2 }),
        prop("pequeno", { airbnb_guest_count: 2 }),
        prop("outra-cidade", { city: "Curitiba", airbnb_guest_count: 8 }),
        prop("outra-conta", { owner_id: "intrusa", airbnb_guest_count: 8 }),
      ],
      property_listing_raw_data: [lst("aqui", "1000000001"), lst("grande", "1000000002"), lst("pequeno", "1000000003"), lst("outra-cidade", "1000000004"), lst("outra-conta", "1000000005")],
      property_reservations: [],
    });
    const r = await fetchPortfolioListings(turn(), { checkin: "2026-12-10", checkout: "2026-12-13", guests: 6, minBedrooms: null }, { today: TODAY }, { db, prices: null });
    // M7.5.6: a porta devolve também o funil (só contagens; a outra conta nunca entra)
    expect(r?.funnel).toEqual({ na_cidade: 2, comportam_o_grupo: 1, com_anuncio_ativo: 1, com_o_pedido: 1, livres_periodo_exato: 1, livres_janela_2d: 1 });
    expect(r?.listings).toEqual([
      {
        // Etapa 2.1B · Fase 2: id canônico interno (nunca projetado ao modelo; ver projectPortfolio)
        propertyId: "grande",
        name: "Imóvel grande",
        url: "https://www.airbnb.com.br/rooms/1000000002",
        checkin: "2026-12-10",
        checkout: "2026-12-13",
        nights: 3,
        exactPeriod: true,
        minNights: 1,
        maxGuests: 8,
        bedrooms: 3,
        bathrooms: 2,
        amenities: ["Wi-Fi", "Cozinha"],
        sameOwner: true,
        avgNightly: null,
        allAmenities: ["Wi-Fi", "Cozinha"],
        complex: null,
      },
    ]);
  });

  it("falha de leitura ⇒ null (não consultado)", async () => {
    const broken = { from: () => { throw new Error("x"); } } as never;
    expect(await fetchPortfolioListings(turn(), { checkin: "2026-12-10", checkout: "2026-12-13", guests: null, minBedrooms: null }, { today: TODAY }, { db: broken, prices: null })).toBeNull();
  });

  it("comodidades: só as disponíveis, sem repetir, até 8", () => {
    expect(availableAmenities([{ name: "A" }, { name: "B", available: false }, { name: "A" }, { x: 1 }, "C"])).toEqual(["A"]);
    expect(availableAmenities(Array.from({ length: 20 }, (_, i) => ({ name: `c${i}` })))).toHaveLength(8);
    expect(availableAmenities(null)).toEqual([]);
  });
});

// ─────────────── 6 · ciclo completo no gerador ───────────────
const usage = { inputTokens: 2_000, outputTokens: 300, totalTokens: 2_300 };
function scripted(outcomes: ProviderOutcome[]) {
  const seen: ProviderRequest[] = [];
  const provider: LlmProvider = {
    id: "fake",
    async complete(req) {
      seen.push(req);
      return outcomes[seen.length - 1] ?? { kind: "ok", text: "{}", finishReason: "stop", usage, requestId: "x" };
    },
  };
  return { seen, provider };
}
const prompt = (): ComposedPrompt => ({
  system: "Você é o concierge.",
  messages: [{ role: "user", content: "Somos 6, a BR-277 está parada? E vocês têm algo maior para 10 a 13/12?" }],
  sourceIds: null,
  promptVersion: "t",
});

describe("6 · tool calling integrado", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("o modelo pede as duas ferramentas; a 2ª chamada recebe os resultados e devolve a resposta final", async () => {
    vi.stubEnv("AVIATIONSTACK_API_KEY", "");
    const calls = [
      { id: "c_web", name: "search_web", arguments: JSON.stringify({ query: "trânsito BR-277 Foz do Iguaçu", recency: "dia" }) },
      { id: "c_port", name: "query_portfolio", arguments: JSON.stringify({ checkin: "2026-12-10", checkout: "2026-12-13", guests: 6 }) },
    ];
    const { seen, provider } = scripted([
      { kind: "ok", text: "", finishReason: "tool_calls", toolCalls: calls, usage, requestId: "r1" },
      { kind: "ok", text: JSON.stringify({ reply: "A BR-277 está lenta perto da Ponte. Para 6 pessoas, a Casa 3 quartos está livre." }), finishReason: "stop", usage, requestId: "r2" },
    ]);
    const ext = fakeExternal(FIRECRAWL_BODY);
    const port = vi.fn(async () => [listing({ name: "Casa 3 quartos", bedrooms: 3, maxGuests: 8 })]);
    const g = createTurnGenerator({
      cost: TEST_COST,
      modelId: "openai/gpt-6-astra",
      maxOutputTokens: 4_096,
      minOutputTokens: 1_536,
      reasoningEffort: "auto",
      remainingMs: () => 80_000,
      beforeNetwork: async () => true,
      traceId: "s-1",
      provider,
      log: () => {},
      loadToolContext: async () => ctx({ portfolio: port }),
      toolExternal: ext.http,
      toolAvailability: { weather: false, flights: false, webSearch: true },
    });
    const text = await g.generate(prompt(), new AbortController().signal);
    expect(JSON.parse(text).reply).toMatch(/Casa 3 quartos/);
    expect(seen[0]!.tools!.map((t) => t.name)).toEqual(expect.arrayContaining(["search_web", "query_portfolio"]));
    const toolMsgs = seen[1]!.messages.filter((m) => m.role === "tool");
    expect(toolMsgs.map((m) => (m as { toolCallId: string }).toolCallId)).toEqual(["c_web", "c_port"]);
    const web = JSON.parse(toolMsgs[0]!.content as string);
    const portfolio = JSON.parse(toolMsgs[1]!.content as string);
    expect(web).toMatchObject({ ok: true, fonte: "busca_web", consultado_em: TODAY });
    expect(portfolio.resultados[0]).toMatchObject({ nome: "Casa 3 quartos", capacidade_hospedes: 8, link_airbnb: expect.stringMatching(/airbnb\.com\.br\/rooms\//) });
    // multi-hop (02/12/2026): a 2ª chamada ainda poderia consultar; o modelo já respondeu
    expect(seen[1]!.toolChoice).toBe("auto");
    expect(g.telemetry()).toMatchObject({ toolRounds: 1, toolCalls: 2, toolFailures: 0 });
  });

  it("consulta web com dado do hóspede ⇒ recusada no executor, nada sai para a rede, o turno segue", async () => {
    const ext = fakeExternal(FIRECRAWL_BODY);
    const out = await executeToolCalls(
      [{ id: "c1", name: "search_web", arguments: JSON.stringify({ query: "Izabela Exemplo 45 99999-0003", recency: "dia" }) }],
      ctx(),
      { http: null as never, external: ext.http, signal: signal(), remainingMs: () => 40_000 },
    );
    expect(out[0]).toMatchObject({ ok: false, error: "argumentos_invalidos" });
    expect(ext.calls).toHaveLength(0);
  });
});

describe("termos privados do hóspede", () => {
  it("nome completo e partes com 3+ letras", () => {
    expect(guestPrivateTerms("Izabela  Exemplo")).toEqual(["Izabela Exemplo", "Izabela", "Exemplo"]);
    expect(guestPrivateTerms("Li Wu")).toEqual(["Li Wu"]);
    expect(guestPrivateTerms(null)).toEqual([]);
  });
});

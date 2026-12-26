import { describe, expect, it } from "vitest";
import {
  PRICE_CATALOG,
  PRICE_CATALOG_VERSION,
  buildPriceVersion,
  canonicalIso,
  catalogProblems,
  costPicoUsd,
  isWellFormedPriceVersion,
  normalizeDecimal,
  picoToUsdNumber,
  picoToUsdText,
  priceVersionKey,
  resolveModelRates,
  scheduledVersions,
  type PriceVersion,
} from "../catalog";

const ROUTE = "lovable-gateway";
const FLASH = "google/gemini-3.8-flash";
const HELIUM = "google/gemini-helium";
const ASTRA = "openai/gpt-6-astra";
const EMBED = "google/gemini-embedding-2";
const ms = (iso: string) => Date.parse(iso);
const rates = (
  model: string,
  at: string,
  catalog: readonly PriceVersion[] = PRICE_CATALOG,
  modality?: string,
) =>
  resolveModelRates(catalog, {
    route: ROUTE,
    modelId: model,
    at: ms(at),
    ...(modality ? { modality } : {}),
  });
const prices = (model: string, at: string, catalog?: readonly PriceVersion[]) => {
  const r = rates(model, at, catalog);
  return r.ok
    ? [
        r.rates.input?.price ?? null,
        r.rates.output?.price ?? null,
        r.rates.cacheRead?.price ?? null,
        r.rates.cacheWrite?.price ?? null,
      ]
    : r.reason;
};
const derive = (base: PriceVersion, over: Partial<PriceVersion>) =>
  buildPriceVersion({ ...base, ...over })!;

describe("catálogo de preços", () => {
  it("é íntegro: versões bem formadas, congeladas, com chave derivada do conteúdo e fonte oficial", () => {
    expect(PRICE_CATALOG).toHaveLength(17);
    expect(catalogProblems(PRICE_CATALOG)).toEqual([]);
    expect(PRICE_CATALOG_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/);
    for (const v of PRICE_CATALOG) {
      expect(isWellFormedPriceVersion(v)).toBe(true);
      expect(v.key).toBe(priceVersionKey(v));
      expect(Object.isFrozen(v)).toBe(true);
      expect(v.sourceUrl).toMatch(/^https:\/\/(aistudio\.google\.com|developers\.openai\.com)\//);
      expect(v.basis).toBe("upstream_list_price");
      expect(v.route).toBe(ROUTE);
    }
    expect(new Set(PRICE_CATALOG.map((v) => v.key)).size).toBe(PRICE_CATALOG.length);
  });

  it("a chave identifica rota, modelo, modalidade, categoria, vigência e revisão", () => {
    const v = PRICE_CATALOG[0]!;
    expect(v.key).toBe(
      "lovable-gateway|google/gemini-3.8-flash|gemini-developer-api:paid:standard|input|2026-11-29T00:00:00Z|r1",
    );
    for (const over of [
      { route: "google-direct" },
      { modality: "gemini-developer-api:paid:flex" },
      { validFrom: "2026-12-01T00:00:00Z" },
    ] as Partial<PriceVersion>[])
      expect(derive(v, over).key).not.toBe(v.key);
  });

  it("preços oficiais em vigor em 2026, com a virada anunciada para 01/01/2027 já catalogada", () => {
    expect(prices(FLASH, "2026-11-30T12:00:00Z")).toEqual(["0.75", "3.75", "0.075", null]);
    expect(prices(FLASH, "2026-12-31T23:59:59Z")).toEqual(["0.75", "3.75", "0.075", null]);
    expect(prices(FLASH, "2027-01-01T00:00:00Z")).toEqual(["1.5", "7.5", "0.15", null]);
    expect(prices(HELIUM, "2026-12-27T00:00:00Z")).toEqual(["1.5", "7.5", "0.075", null]);
    expect(prices(ASTRA, "2026-11-30T12:00:00Z")).toEqual(["10", "50", "1", "12.5"]);
    expect(prices(EMBED, "2028-01-01T00:00:00Z")).toEqual(["0.2", null, null, null]);
    expect(
      scheduledVersions(PRICE_CATALOG, ms("2026-12-27T00:00:00Z")).map(
        (v) => `${v.rateCategory}=${v.price}`,
      ),
    ).toEqual(["input=1.5", "output=7.5", "cache_read=0.15"]);
    expect(scheduledVersions(PRICE_CATALOG, ms("2027-01-01T00:00:00Z"))).toEqual([]);
  });

  it("falha fechada: sem preço antes da vigência, para modelo ou rota desconhecidos e para preço vencido sem sucessor", () => {
    expect(prices(FLASH, "2026-11-28T23:59:59Z")).toBe("no_price_in_force");
    expect(prices("google/gemini-inexistente", "2026-12-01T00:00:00Z")).toBe("unknown_model");
    expect(
      resolveModelRates(PRICE_CATALOG, {
        route: "google-direct",
        modelId: FLASH,
        at: ms("2026-12-01T00:00:00Z"),
      }),
    ).toEqual({ ok: false, reason: "unknown_model" });
    // só as versões de 2026 (com fim em 01/01/2027): depois do fim não há preço, nunca o vencido
    const only2026 = PRICE_CATALOG.filter((v) => !v.validFrom.startsWith("2027"));
    expect(prices(FLASH, "2026-12-31T23:59:59Z", only2026)).toEqual([
      "0.75",
      "3.75",
      "0.075",
      null,
    ]);
    expect(prices(FLASH, "2027-01-01T00:00:00Z", only2026)).toBe("no_price_in_force");
    // preço futuro nunca é usado antes da hora
    const only2027 = PRICE_CATALOG.filter(
      (v) => v.modelId !== FLASH || v.validFrom.startsWith("2027"),
    );
    expect(prices(FLASH, "2026-12-15T00:00:00Z", only2027)).toBe("no_price_in_force");
  });

  it("modalidade ambígua não é resolvida por palpite: exige a modalidade explícita", () => {
    const flex = PRICE_CATALOG.filter((v) => v.modelId === FLASH).map((v) =>
      derive(v, {
        modality: "gemini-developer-api:paid:flex",
        price: v.rateCategory === "input" ? "0.375" : v.price,
      }),
    );
    const both = [...PRICE_CATALOG, ...flex];
    expect(catalogProblems(both)).toEqual([]);
    expect(rates(FLASH, "2026-12-01T00:00:00Z", both)).toEqual({
      ok: false,
      reason: "ambiguous_modality",
    });
    const std = rates(FLASH, "2026-12-01T00:00:00Z", both, "gemini-developer-api:paid:standard");
    const flx = rates(FLASH, "2026-12-01T00:00:00Z", both, "gemini-developer-api:paid:flex");
    expect(std.ok && std.rates.input!.price).toBe("0.75");
    expect(flx.ok && flx.rates.input!.price).toBe("0.375");
  });

  it("correção é uma REVISÃO vinculada: a mais recente vale, a anterior fica no histórico, e a sequência é obrigatória", () => {
    const v1 = PRICE_CATALOG.find((v) => v.modelId === EMBED)!;
    const v2 = derive(v1, {
      price: "0.25",
      revision: 2,
      supersedes: v1.key,
      note: "Correção de digitação.",
    });
    expect(prices(EMBED, "2026-12-01T00:00:00Z", [...PRICE_CATALOG, v2])).toEqual([
      "0.25",
      null,
      null,
      null,
    ]);
    expect(catalogProblems([...PRICE_CATALOG, v2])).toEqual([]);
    expect(
      catalogProblems([
        ...PRICE_CATALOG,
        derive(v1, { price: "0.25", revision: 3, supersedes: v1.key }),
      ]),
    ).toEqual([expect.stringContaining("revisão fora de sequência")]);
    expect(
      catalogProblems([...PRICE_CATALOG, derive(v2, { supersedes: PRICE_CATALOG[0]!.key })]),
    ).toEqual([expect.stringContaining("revisão sem vínculo")]);
    expect(catalogProblems([...PRICE_CATALOG, v1])).toContainEqual(
      expect.stringContaining("chave repetida"),
    );
    // revisão 2 sem apontar a anterior, ou revisão 1 apontando alguma: malformada
    expect(buildPriceVersion({ ...v1, revision: 2, supersedes: null })).toBeNull();
    expect(buildPriceVersion({ ...v1, supersedes: v1.key })).toBeNull();
  });

  it("recusa versão malformada (preço, datas, unidade, fonte, campos ausentes)", () => {
    const v = PRICE_CATALOG[0]!;
    for (const bad of [
      { price: "0" },
      { price: "-1" },
      { price: "1.50" },
      { price: "0.1234567" },
      { price: "abc" },
      { validFrom: "2026-11-29" },
      { validTo: "2026-11-29T00:00:00Z" },
      { validTo: "2026-01-01T00:00:00Z" },
      { rateCategory: "audio" },
      { sourceUrl: "http://aistudio.google.com/x" },
      { origin: "guess" },
      { catalogVersion: "v1" },
      { revision: 0 },
      { revision: 1.5 },
      { modelId: "Com Espaço" },
      { note: "" },
    ] as Record<string, unknown>[])
      expect(buildPriceVersion({ ...v, ...bad }), JSON.stringify(bad)).toBeNull();
    const { price: _p, ...semPreco } = v;
    expect(buildPriceVersion(semPreco)).toBeNull();
  });

  it("decimal canônico e instante canônico", () => {
    expect([
      normalizeDecimal("1.50"),
      normalizeDecimal("010"),
      normalizeDecimal("0.0750"),
      normalizeDecimal("0"),
      normalizeDecimal("1,5"),
      normalizeDecimal(""),
    ]).toEqual(["1.5", "10", "0.075", null, null, null]);
    expect(canonicalIso(ms("2026-11-30T10:00:00.999Z"))).toBe("2026-11-30T10:00:00Z");
  });
});

describe("custo técnico", () => {
  const flash2026 = (() => {
    const r = rates(FLASH, "2026-12-01T00:00:00Z");
    if (!r.ok) throw new Error(r.reason);
    return r.rates;
  })();

  it("é exato em pico-dólares, sem ponto flutuante", () => {
    // 34.791 × 0,75 + 1.489 × 3,75 = 31.677 micro-dólares
    const pico = costPicoUsd(flash2026, { inputTokens: 34_791, outputTokens: 1_489 })!;
    expect(pico).toBe(31_677_000_000n);
    expect(picoToUsdText(pico)).toBe("0.031677");
    expect(picoToUsdNumber(pico)).toBe(0.031677);
    expect(picoToUsdText(costPicoUsd(flash2026, { inputTokens: 1, outputTokens: 0 })!)).toBe(
      "0.00000075",
    );
    expect(picoToUsdText(costPicoUsd(flash2026, { inputTokens: 0, outputTokens: 0 })!)).toBe("0");
    // soma de um milhão de chamadas de 1 token bate com uma chamada de 1 milhão (sem erro acumulado)
    let total = 0n;
    for (let i = 0; i < 1000; i++)
      total += costPicoUsd(flash2026, { inputTokens: 1, outputTokens: 1 })! * 1000n;
    expect(total).toBe(costPicoUsd(flash2026, { inputTokens: 1_000_000, outputTokens: 1_000_000 }));
    expect(picoToUsdText(total)).toBe("4.5");
  });

  it("entrada lida do cache usa a tarifa de cache; sem tarifa de cache, é entrada comum", () => {
    expect(
      picoToUsdText(
        costPicoUsd(flash2026, { inputTokens: 1000, cachedInputTokens: 400, outputTokens: 0 })!,
      ),
    ).toBe("0.00048");
    const embed = rates(EMBED, "2026-12-01T00:00:00Z");
    if (!embed.ok) throw new Error(embed.reason);
    expect(
      picoToUsdText(
        costPicoUsd(embed.rates, { inputTokens: 1000, cachedInputTokens: 400, outputTokens: 0 })!,
      ),
    ).toBe("0.0002");
  });

  it("nunca devolve custo parcial: consumo em categoria sem preço ou uso inválido ⇒ nulo", () => {
    const embed = rates(EMBED, "2026-12-01T00:00:00Z");
    if (!embed.ok) throw new Error(embed.reason);
    expect(costPicoUsd(embed.rates, { inputTokens: 10, outputTokens: 1 })).toBeNull();
    for (const bad of [
      { inputTokens: -1, outputTokens: 0 },
      { inputTokens: 1.5, outputTokens: 0 },
      { inputTokens: 10, outputTokens: 0, cachedInputTokens: 11 },
      { inputTokens: Number.NaN, outputTokens: 0 },
    ])
      expect(costPicoUsd(flash2026, bad)).toBeNull();
  });
});

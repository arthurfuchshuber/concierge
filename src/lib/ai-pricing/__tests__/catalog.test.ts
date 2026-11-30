import { describe, expect, it } from "vitest";
import {
  BOOTSTRAP_PRICE_VERSIONS,
  canonicalIso,
  isWellFormedPriceVersion,
  modelRatesAt,
  normalizeDecimal,
  priceVersionKey,
  resolveRate,
  scheduledVersions,
  type PriceVersion,
} from "../catalog";

const at = (iso: string) => new Date(iso);
const price = (
  model: string,
  category: "input" | "output" | "cache_read" | "cache_write",
  when: string,
  versions = BOOTSTRAP_PRICE_VERSIONS,
) => resolveRate(versions, model, category, at(when))?.price ?? null;
const FLASH = "google/gemini-3.8-flash";

describe("catálogo embarcado", () => {
  it("toda versão é bem formada, validada e tem chave única derivada do conteúdo", () => {
    expect(BOOTSTRAP_PRICE_VERSIONS.length).toBe(11);
    for (const v of BOOTSTRAP_PRICE_VERSIONS) {
      expect(isWellFormedPriceVersion(v)).toBe(true);
      expect(v.status).toBe("validated");
      expect(v.key).toBe(priceVersionKey(v));
      expect(v.basis).toBe("upstream_list_price");
      expect(Object.isFrozen(v)).toBe(true);
    }
    expect(new Set(BOOTSTRAP_PRICE_VERSIONS.map((v) => v.key)).size).toBe(
      BOOTSTRAP_PRICE_VERSIONS.length,
    );
  });

  it("cada modelo tem uma única modalidade de referência (modalidades não se misturam)", () => {
    const byModel = new Map<string, Set<string>>();
    for (const v of BOOTSTRAP_PRICE_VERSIONS)
      byModel.set(
        v.modelId,
        (byModel.get(v.modelId) ?? new Set()).add(
          `${v.modality}|${v.sourceUrl}|${v.upstreamProvider}`,
        ),
      );
    for (const set of byModel.values()) expect(set.size).toBe(1);
    expect([...byModel.keys()].sort()).toEqual([
      "google/gemini-3.8-flash",
      "google/gemini-embedding-2",
      "openai/gpt-6-astra",
    ]);
  });

  it("preços oficiais vigentes em 29/11/2026", () => {
    const when = "2026-11-29T12:00:00Z";
    expect([
      price(FLASH, "input", when),
      price(FLASH, "output", when),
      price(FLASH, "cache_read", when),
      price(FLASH, "cache_write", when),
    ]).toEqual(["0.75", "3.75", "0.075", null]);
    expect(
      ["input", "cache_read", "cache_write", "output"].map((c) =>
        price("openai/gpt-6-astra", c as never, when),
      ),
    ).toEqual(["10", "1", "12.5", "50"]);
    expect(price("google/gemini-embedding-2", "input", when)).toBe("0.2");
    expect(price("google/gemini-embedding-2", "output", when)).toBeNull();
  });
});

describe("vigência", () => {
  it("a mudança de 01/01/2027 entra sozinha, no instante da virada (00:00 UTC)", () => {
    expect([
      price(FLASH, "input", "2026-12-31T23:59:59Z"),
      price(FLASH, "output", "2026-12-31T23:59:59Z"),
      price(FLASH, "cache_read", "2026-12-31T23:59:59Z"),
    ]).toEqual(["0.75", "3.75", "0.075"]);
    expect([
      price(FLASH, "input", "2027-01-01T00:00:00Z"),
      price(FLASH, "output", "2027-01-01T00:00:00Z"),
      price(FLASH, "cache_read", "2027-01-01T00:00:00Z"),
    ]).toEqual(["1.5", "7.5", "0.15"]);
    expect(price(FLASH, "input", "2028-06-01T00:00:00Z")).toBe("1.5");
    // modelo sem mudança anunciada segue igual
    expect(price("openai/gpt-6-astra", "input", "2027-01-01T00:00:00Z")).toBe("10");
  });

  it("o preço histórico continua resolvível depois da virada (versões antigas não somem)", () => {
    const rates = modelRatesAt(BOOTSTRAP_PRICE_VERSIONS, FLASH, at("2026-12-15T00:00:00Z"))!;
    expect([
      rates.input.price,
      rates.output?.price,
      rates.cacheRead?.price,
      rates.cacheWrite,
    ]).toEqual(["0.75", "3.75", "0.075", null]);
    expect(rates.input.validTo).toBe("2027-01-01T00:00:00Z");
    expect(rates.input.key).toBe(
      "google/gemini-3.8-flash|gemini-developer-api:paid:standard|input|2026-11-29T00:00:00Z|0.75",
    );
  });

  it("antes da primeira conferência não há preço: nada presumido, nada zero", () => {
    expect(price(FLASH, "input", "2026-11-28T23:59:59Z")).toBeNull();
    expect(modelRatesAt(BOOTSTRAP_PRICE_VERSIONS, FLASH, at("2026-11-01T00:00:00Z"))).toBeNull();
    expect(
      modelRatesAt(BOOTSTRAP_PRICE_VERSIONS, "modelo/desconhecido", at("2026-12-01T00:00:00Z")),
    ).toBeNull();
    expect(resolveRate(BOOTSTRAP_PRICE_VERSIONS, FLASH, "input", new Date(NaN))).toBeNull();
  });

  it("lista as versões agendadas", () => {
    expect(
      scheduledVersions(BOOTSTRAP_PRICE_VERSIONS, at("2026-11-29T12:00:00Z")).map(
        (v) => `${v.rateCategory}:${v.price}`,
      ),
    ).toEqual(["input:1.5", "output:7.5", "cache_read:0.15"]);
    expect(scheduledVersions(BOOTSTRAP_PRICE_VERSIONS, at("2027-01-01T00:00:00Z"))).toEqual([]);
  });

  it("pendente e recusada nunca são resolvidas; mesma vigência revista vale a conferida por último", () => {
    const base = BOOTSTRAP_PRICE_VERSIONS.find(
      (v) => v.modelId === FLASH && v.rateCategory === "input" && v.price === "0.75",
    )!;
    const variant = (patch: Partial<PriceVersion>): PriceVersion => {
      const v = { ...base, ...patch };
      return { ...v, key: priceVersionKey(v) };
    };
    const later = "2026-12-10T00:00:00Z";
    const pending = variant({
      price: "0.9",
      validFrom: later,
      validTo: null,
      status: "pending_validation",
    });
    const rejected = variant({
      price: "0.01",
      validFrom: later,
      validTo: null,
      status: "rejected",
    });
    expect(
      price(FLASH, "input", "2026-12-20T00:00:00Z", [
        ...BOOTSTRAP_PRICE_VERSIONS,
        pending,
        rejected,
      ]),
    ).toBe("0.75");
    const revised = variant({ price: "0.8", sourceCheckedAt: "2026-12-05T00:00:00Z" });
    expect(
      price(FLASH, "input", "2026-12-20T00:00:00Z", [...BOOTSTRAP_PRICE_VERSIONS, revised]),
    ).toBe("0.8");
    expect(
      price(FLASH, "input", "2026-12-20T00:00:00Z", [revised, ...BOOTSTRAP_PRICE_VERSIONS]),
    ).toBe("0.8");
  });
});

describe("formato", () => {
  it("normaliza decimais e recusa zero, negativo e lixo", () => {
    expect(["1.50", "010", "0.0750", "12.5", "7"].map(normalizeDecimal)).toEqual([
      "1.5",
      "10",
      "0.075",
      "12.5",
      "7",
    ]);
    expect(["0", "0.000", "-1", "1e3", "", "1,5", "$1", ".5", "abc"].map(normalizeDecimal)).toEqual(
      [null, null, null, null, null, null, null, null, null],
    );
  });

  it("canonicaliza instantes em UTC com segundos", () => {
    expect(canonicalIso(Date.parse("2027-01-01T00:00:00.999+00:00"))).toBe("2027-01-01T00:00:00Z");
    expect(canonicalIso(Date.parse("2026-12-31T21:00:00-03:00"))).toBe("2027-01-01T00:00:00Z");
  });

  it("recusa linha mal formada", () => {
    const ok = BOOTSTRAP_PRICE_VERSIONS[0]!;
    const bad: Partial<Record<keyof PriceVersion, unknown>>[] = [
      { price: "0" },
      { price: "-1" },
      { price: "1.50" },
      { price: 0.75 },
      { price: "" },
      { validFrom: "2026-11-29" },
      { validFrom: "2026-11-29T00:00:00+00:00" },
      { validTo: "2026-11-29T00:00:00Z" },
      { validTo: "2026-01-01T00:00:00Z" },
      { status: "active" },
      { rateCategory: "input_image" },
      { unit: "per_image" },
      { currency: "BRL" },
      { basis: "billing_provider_tariff" },
      { sourceUrl: "http://exemplo.test" },
      { modelId: " " },
      { key: "" },
    ];
    for (const patch of bad)
      expect(isWellFormedPriceVersion({ ...ok, ...patch }), JSON.stringify(patch)).toBe(false);
    expect(isWellFormedPriceVersion(null)).toBe(false);
    expect(isWellFormedPriceVersion("x")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import {
  PRICE_CATALOG,
  buildPriceVersion,
  catalogProblems,
  resolveModelRates,
  type PriceVersion,
} from "../catalog";
import {
  PRICE_SOURCES,
  additionsMigrationSql,
  catalogEntryLine,
  observeGoogleTarget,
  observeOpenAiTarget,
  planTarget,
  type ObservedRate,
  type TargetPlanOk,
} from "../sync";
import { FLASH_DATED, googleMarkdown, openAiMarkdown } from "./fixtures";

const GOOGLE = PRICE_SOURCES[0]!;
const OPENAI = PRICE_SOURCES[1]!;
const FLASH = GOOGLE.targets[0]!;
const HELIUM = GOOGLE.targets.find((t) => t.modelId === "google/gemini-helium")!;
const EMBED = GOOGLE.targets.find((t) => t.modelId === "google/gemini-embedding-2")!;
const ASTRA = OPENAI.targets[0]!;
const NOW = Date.parse("2026-11-30T10:00:00Z");
const NEXT = "2026-11-30.2";
const rates = (o: ReturnType<typeof observeGoogleTarget>): ObservedRate[] => {
  if (!o.ok) throw new Error(`leitura falhou: ${o.reason} ${o.detail}`);
  return o.rates;
};
const failure = (o: ReturnType<typeof observeGoogleTarget>) => (o.ok ? "ok" : o.reason);

describe("fontes oficiais cadastradas", () => {
  it("são as páginas oficiais em markdown, por HTTPS, com domínio próprio na lista aceita", () => {
    expect(PRICE_SOURCES.map((s) => s.url)).toEqual([
      "https://aistudio.google.com/docs/pricing.md",
      "https://developers.openai.com/api/docs/models/gpt-6-astra.md",
      "https://developers.openai.com/api/docs/models/gpt-image-2.5-sunburst.md",
    ]);
    for (const s of PRICE_SOURCES) expect(s.allowedHosts).toContain(new URL(s.url).hostname);
  });

  it("acompanham exatamente os modelos do catálogo, na mesma modalidade e fonte", () => {
    const tracked = PRICE_SOURCES.flatMap((s) =>
      s.targets.flatMap((t) =>
        Object.keys(t.rows).map((c) => `${t.modelId}|${t.modality}|${c}|${s.url}`),
      ),
    ).sort();
    const catalog = [
      ...new Set(
        PRICE_CATALOG.map((v) => `${v.modelId}|${v.modality}|${v.rateCategory}|${v.sourceUrl}`),
      ),
    ].sort();
    expect(tracked).toEqual(catalog);
  });
});

describe("leitura da página do Google", () => {
  it("lê a aba Standard do modelo exato, com vigências, sem confundir armazenamento, outras abas ou vizinhos", () => {
    expect(rates(observeGoogleTarget(googleMarkdown(), FLASH))).toEqual([
      { rateCategory: "input", price: "0.75", validFrom: null, validTo: "2027-01-01T00:00:00Z" },
      { rateCategory: "input", price: "1.5", validFrom: "2027-01-01T00:00:00Z", validTo: null },
      { rateCategory: "output", price: "3.75", validFrom: null, validTo: "2027-01-01T00:00:00Z" },
      { rateCategory: "output", price: "7.5", validFrom: "2027-01-01T00:00:00Z", validTo: null },
      {
        rateCategory: "cache_read",
        price: "0.075",
        validFrom: null,
        validTo: "2027-01-01T00:00:00Z",
      },
      {
        rateCategory: "cache_read",
        price: "0.15",
        validFrom: "2027-01-01T00:00:00Z",
        validTo: null,
      },
    ]);
    expect(rates(observeGoogleTarget(googleMarkdown(), EMBED))).toEqual([
      { rateCategory: "input", price: "0.2", validFrom: null, validTo: null },
    ]);
  });

  it("lê o Helium nos dois leiautes: o aviso fixo de cache implícito é ignorado, outra frase é recusada", () => {
    const esperado = [
      { rateCategory: "input", price: "1.5", validFrom: null, validTo: null },
      { rateCategory: "output", price: "7.5", validFrom: null, validTo: null },
      { rateCategory: "cache_read", price: "0.075", validFrom: null, validTo: null },
    ];
    expect(rates(observeGoogleTarget(googleMarkdown(), HELIUM))).toEqual(esperado);
    expect(rates(observeGoogleTarget(googleMarkdown(FLASH_DATED, { layout: "markdoc" }), HELIUM))).toEqual(esperado);
    const outra = googleMarkdown().replace("Implicit caching only (explicit caching is not supported).", "Double price on weekends.");
    expect(failure(observeGoogleTarget(outra, HELIUM))).toBe("unparseable_price");
  });

  it("lê os dois leiautes da página (HTML, desde 15/12, e Markdoc, o antigo) com o mesmo resultado", () => {
    for (const target of [FLASH, EMBED])
      expect(rates(observeGoogleTarget(googleMarkdown(FLASH_DATED, { layout: "markdoc" }), target))).toEqual(
        rates(observeGoogleTarget(googleMarkdown(), target)),
      );
    expect(googleMarkdown()).toContain("## Gemini 3.8 Flash {#gemini-3.8-flash}");
    expect(googleMarkdown()).not.toContain("{%");
    expect(googleMarkdown(FLASH_DATED, { layout: "markdoc" })).toContain('{% id="gemini-3.8-flash" %}');
  });

  it("no leiaute HTML, a aba é a linha solta logo antes da tabela: sem ela, a modalidade não é achada", () => {
    const semTitulo = googleMarkdown().replace(/^\s*Standard\n\n<table>/gm, "\n<table>");
    expect(failure(observeGoogleTarget(semTitulo, FLASH))).toBe("modality_not_found");
    expect(failure(observeGoogleTarget(googleMarkdown(), FLASH))).toBe("ok");
  });

  it("lê preço sem data (como a página fica depois da virada)", () => {
    const md = googleMarkdown({
      input: "$1.50",
      output: "$7.50",
      cache: "$0.15   \n  $1.00 / 1,000,000 tokens per hour (storage price)",
    });
    expect(
      rates(observeGoogleTarget(md, FLASH)).map(
        (r) => `${r.rateCategory}:${r.price}:${r.validFrom}:${r.validTo}`,
      ),
    ).toEqual(["input:1.5:null:null", "output:7.5:null:null", "cache_read:0.15:null:null"]);
  });

  it("falha inteira, sem preço parcial, quando algo não bate", () => {
    const md = googleMarkdown();
    expect(failure(observeGoogleTarget(md, { ...FLASH, upstreamModelId: "gemini-3.8" }))).toBe(
      "model_not_found",
    );
    expect(
      failure(observeGoogleTarget(md, { ...FLASH, upstreamModelId: "gemini-9-inexistente" })),
    ).toBe("model_not_found");
    expect(failure(observeGoogleTarget(`${md}\n${md}`, FLASH))).toBe("model_not_found");
    expect(
      failure(observeGoogleTarget(googleMarkdown(FLASH_DATED, { flashTabs: ["Flex"] }), FLASH)),
    ).toBe("modality_not_found");
    expect(failure(observeGoogleTarget(md, { ...FLASH, tier: "standard" }))).toBe(
      "modality_not_found",
    );
    expect(
      failure(observeGoogleTarget(googleMarkdown(FLASH_DATED, { paidHeader: false }), FLASH)),
    ).toBe("unit_mismatch");
    expect(
      failure(
        observeGoogleTarget(md, { ...FLASH, rows: { ...FLASH.rows, output: "Output price" } }),
      ),
    ).toBe("category_missing");
    expect(
      failure(
        observeGoogleTarget(md, {
          ...FLASH,
          rows: { ...FLASH.rows, cache_write: "Cache write price" },
        }),
      ),
    ).toBe("category_missing");
    for (const bad of [
      "Not available",
      "Free of charge",
      "$0.75 per request",
      "0.75",
      "$0,75",
      "$0.75 through Smarch 31, 2026.",
      "$0.75 through February 30, 2026.",
      "US$0.75",
      "$0",
      "$0.75 (preview)",
    ]) {
      expect(
        failure(observeGoogleTarget(googleMarkdown({ ...FLASH_DATED, input: bad }), FLASH)),
        bad,
      ).toBe("unparseable_price");
    }
    expect(
      failure(
        observeGoogleTarget(
          googleMarkdown({
            ...FLASH_DATED,
            cache: "$1.00 / 1,000,000 tokens per hour (storage price)",
          }),
          FLASH,
        ),
      ),
    ).toBe("unparseable_price");
    expect(failure(observeGoogleTarget("", FLASH))).toBe("model_not_found");
    expect(
      failure(
        observeGoogleTarget(
          "<!doctype html><html><body>Verifying you are human</body></html>",
          FLASH,
        ),
      ),
    ).toBe("model_not_found");
  });
});

describe("leitura da página da OpenAI", () => {
  it("lê a tabela Text tokens do modelo exato", () => {
    expect(
      rates(observeOpenAiTarget(openAiMarkdown(), ASTRA)).map(
        (r) => `${r.rateCategory}:${r.price}`,
      ),
    ).toEqual(["input:10", "output:50", "cache_read:1", "cache_write:12.5"]);
  });

  it("falha inteira quando algo não bate", () => {
    expect(
      failure(observeOpenAiTarget(openAiMarkdown({ modelId: "gpt-6-astra-mini" }), ASTRA)),
    ).toBe("model_not_found");
    expect(
      failure(observeOpenAiTarget(openAiMarkdown().replace("Model ID: `gpt-6-astra`", ""), ASTRA)),
    ).toBe("model_not_found");
    expect(
      failure(
        observeOpenAiTarget(openAiMarkdown().replace("### Text tokens", "### Audio tokens"), ASTRA),
      ),
    ).toBe("modality_not_found");
    expect(
      failure(observeOpenAiTarget(openAiMarkdown().replace("## Pricing", "## Preços"), ASTRA)),
    ).toBe("modality_not_found");
    expect(failure(observeOpenAiTarget(openAiMarkdown({ unit: "1K tokens" }), ASTRA))).toBe(
      "unit_mismatch",
    );
    expect(
      failure(
        observeOpenAiTarget(
          openAiMarkdown().replace("| Metric | Price | Unit |", "| Metric | Preço | Unit |"),
          ASTRA,
        ),
      ),
    ).toBe("unit_mismatch");
    expect(
      failure(
        observeOpenAiTarget(openAiMarkdown().replace("| Cache writes |", "| Cache write |"), ASTRA),
      ),
    ).toBe("category_missing");
    for (const bad of ["10", "$10 / 1M", "-", "$0", "€10", "$1e3"])
      expect(failure(observeOpenAiTarget(openAiMarkdown({ output: bad }), ASTRA)), bad).toBe(
        "unparseable_price",
      );
  });
});

describe("comparação com o catálogo", () => {
  const plan = (
    md: string,
    catalog: readonly PriceVersion[] = PRICE_CATALOG,
    now = NOW,
  ): TargetPlanOk => {
    const o = observeGoogleTarget(md, FLASH);
    if (!o.ok) throw new Error(o.reason);
    const p = planTarget(catalog, GOOGLE, FLASH, o.rates, now, NEXT);
    if (!p.ok) throw new Error(`${p.reason}: ${p.detail}`);
    return p;
  };
  const flat = (p: { input: string; output: string; cache: string }) => googleMarkdown(p);

  it("fonte igual ao catálogo: tudo confirmado (vigente e agendado) e nada a acrescentar", () => {
    const p = plan(googleMarkdown());
    expect(p.additions).toEqual([]);
    expect(p.divergences).toEqual([]);
    expect(p.confirmed).toHaveLength(6);
    const astra = observeOpenAiTarget(openAiMarkdown(), ASTRA);
    const embed = observeGoogleTarget(googleMarkdown(), EMBED);
    for (const [src, target, o] of [
      [OPENAI, ASTRA, astra],
      [GOOGLE, EMBED, embed],
    ] as const) {
      if (!o.ok) throw new Error(o.reason);
      expect(planTarget(PRICE_CATALOG, src, target, o.rates, NOW, NEXT)).toMatchObject({
        ok: true,
        additions: [],
        divergences: [],
      });
    }
  });

  it("depois da virada, a página sem datas confirma as versões de 2027", () => {
    const p = plan(
      flat({ input: "$1.50", output: "$7.50", cache: "$0.15" }),
      PRICE_CATALOG,
      Date.parse("2027-01-05T00:00:00Z"),
    );
    expect(p.additions).toEqual([]);
    expect(p.confirmed.every((k) => k.includes("|2027-01-01T00:00:00Z|r1"))).toBe(true);
  });

  it("preço corrente diferente: versão NOVA a partir de agora, com fonte e data; nada existente é tocado", () => {
    const before = JSON.stringify(PRICE_CATALOG);
    const p = plan(
      flat({
        ...FLASH_DATED,
        input: "$0.80 through December 31, 2026.   \n  $1.50 starting January 1, 2027.",
      }),
    );
    expect(JSON.stringify(PRICE_CATALOG)).toBe(before);
    expect(p.additions).toHaveLength(1);
    expect(p.additions[0]).toMatchObject({
      route: "lovable-gateway",
      modelId: "google/gemini-3.8-flash",
      rateCategory: "input",
      price: "0.8",
      validFrom: "2026-11-30T10:00:00Z",
      validTo: "2027-01-01T00:00:00Z",
      revision: 1,
      supersedes: null,
      origin: "sync",
      sourceUrl: GOOGLE.url,
      sourceCheckedAt: "2026-11-30T10:00:00Z",
      catalogVersion: NEXT,
    });
    // o catálogo acrescido continua íntegro e passa a resolver o preço novo, sem perder o histórico
    const next = [...PRICE_CATALOG, ...p.additions];
    expect(catalogProblems(next)).toEqual([]);
    const price = (at: string) => {
      const r = resolveModelRates(next, {
        route: "lovable-gateway",
        modelId: "google/gemini-3.8-flash",
        at: Date.parse(at),
      });
      return r.ok ? r.rates.input!.price : null;
    };
    expect([
      price("2026-11-30T09:59:59Z"),
      price("2026-11-30T10:00:00Z"),
      price("2027-01-01T00:00:00Z"),
    ]).toEqual(["0.75", "0.8", "1.5"]);
    // rodar de novo com o catálogo já acrescido não propõe nada (sem duplicata)
    expect(
      plan(
        flat({
          ...FLASH_DATED,
          input: "$0.80 through December 31, 2026.   \n  $1.50 starting January 1, 2027.",
        }),
        next,
        NOW + 86_400_000,
      ).additions,
    ).toEqual([]);
  });

  it("vigência futura nova entra com a data da fonte; vigência futura já catalogada com outro preço vira REVISÃO vinculada", () => {
    const novo = plan(
      flat({
        ...FLASH_DATED,
        output: "$3.75 through December 31, 2026.   \n  $7.50 starting January 1, 2027.",
      }),
      PRICE_CATALOG.filter((v) => !(v.rateCategory === "output" && v.validFrom.startsWith("2027"))),
    );
    expect(novo.additions).toHaveLength(1);
    expect(novo.additions[0]).toMatchObject({
      rateCategory: "output",
      price: "7.5",
      validFrom: "2027-01-01T00:00:00Z",
      revision: 1,
      supersedes: null,
    });

    const revisto = plan(
      flat({
        ...FLASH_DATED,
        output: "$3.75 through December 31, 2026.   \n  $8.00 starting January 1, 2027.",
      }),
    );
    expect(revisto.additions).toHaveLength(1);
    const r2 = revisto.additions[0]!;
    expect(r2).toMatchObject({
      rateCategory: "output",
      price: "8",
      validFrom: "2027-01-01T00:00:00Z",
      revision: 2,
    });
    expect(r2.supersedes).toBe(
      "lovable-gateway|google/gemini-3.8-flash|gemini-developer-api:paid:standard|output|2027-01-01T00:00:00Z|r1",
    );
    const next = [...PRICE_CATALOG, r2];
    expect(catalogProblems(next)).toEqual([]);
    const r = resolveModelRates(next, {
      route: "lovable-gateway",
      modelId: "google/gemini-3.8-flash",
      at: Date.parse("2027-03-01T00:00:00Z"),
    });
    expect(r.ok && r.rates.output!.price).toBe("8");
  });

  it("vigência futura que está no catálogo e sumiu da fonte não é desfeita sozinha: vira divergência para revisão", () => {
    const p = plan(flat({ input: "$0.75", output: "$3.75", cache: "$0.075" }));
    expect(p.divergences).toHaveLength(3);
    expect(p.divergences[0]).toContain("2027-01-01T00:00:00Z");
    // o preço corrente perdeu o fim de vigência anunciado: é versão nova (mesmo preço, sem data de fim)
    expect(p.additions.map((v) => [v.rateCategory, v.price, v.validTo])).toEqual([
      ["input", "0.75", null],
      ["output", "3.75", null],
      ["cache_read", "0.075", null],
    ]);
  });

  it("leitura ambígua não vira versão (tudo ou nada por modelo)", () => {
    const twice = observeGoogleTarget(googleMarkdown(), FLASH);
    if (!twice.ok) throw new Error(twice.reason);
    const dup: ObservedRate[] = [
      ...twice.rates,
      { rateCategory: "input", price: "0.9", validFrom: null, validTo: null },
    ];
    expect(planTarget(PRICE_CATALOG, GOOGLE, FLASH, dup, NOW, NEXT)).toMatchObject({
      ok: false,
      reason: "ambiguous_price",
    });
    const none = twice.rates.filter((r) => r.rateCategory !== "output");
    expect(planTarget(PRICE_CATALOG, GOOGLE, FLASH, none, NOW, NEXT)).toMatchObject({
      ok: false,
      reason: "ambiguous_price",
    });
    const sameFuture: ObservedRate[] = [
      ...twice.rates,
      { rateCategory: "output", price: "9", validFrom: "2027-01-01T00:00:00Z", validTo: null },
    ];
    expect(planTarget(PRICE_CATALOG, GOOGLE, FLASH, sameFuture, NOW, NEXT)).toMatchObject({
      ok: false,
      reason: "ambiguous_price",
    });
  });

  it("modalidades e rotas não se misturam: versão de outra modalidade ou rota não confirma nada", () => {
    const other = PRICE_CATALOG.filter((v) => v.modelId === "google/gemini-3.8-flash").map((v) =>
      buildPriceVersion({ ...v, modality: "gemini-developer-api:paid:flex" })!,
    );
    expect(plan(googleMarkdown(), other).additions).toHaveLength(6);
    const otherRoute = PRICE_CATALOG.filter((v) => v.modelId === "google/gemini-3.8-flash").map(
      (v) => buildPriceVersion({ ...v, route: "google-direct" })!,
    );
    expect(plan(googleMarkdown(), otherRoute).additions).toHaveLength(6);
  });
});

describe("proposta revisável", () => {
  it("gera a linha do catálogo e a migration das versões novas, que só acrescentam", () => {
    const o = observeGoogleTarget(
      googleMarkdown({
        ...FLASH_DATED,
        input: "$0.80 through December 31, 2026.   \n  $1.50 starting January 1, 2027.",
      }),
      FLASH,
    );
    if (!o.ok) throw new Error(o.reason);
    const p = planTarget(PRICE_CATALOG, GOOGLE, FLASH, o.rates, NOW, NEXT);
    if (!p.ok) throw new Error(p.reason);
    const line = catalogEntryLine(p.additions[0]!);
    expect(buildPriceVersion(JSON.parse(line.trim().replace(/,$/, "")))).toEqual(p.additions[0]);
    const sql = additionsMigrationSql(p.additions, NEXT);
    expect(sql).toContain("begin;");
    expect(sql).toContain("commit;");
    expect(sql).toContain("on conflict (version_key) do nothing;");
    expect(sql).toContain(
      "'lovable-gateway|google/gemini-3.8-flash|gemini-developer-api:paid:standard|input|2026-11-30T10:00:00Z|r1'",
    );
    expect(sql).not.toMatch(/\b(update|delete|truncate|drop|alter)\b/i);
  });
});

import { describe, expect, it } from "vitest";
import { BOOTSTRAP_PRICE_VERSIONS, type PriceVersion } from "../catalog";
import {
  PRICE_SOURCES,
  diffInventory,
  evaluateStaleness,
  inventoryOf,
  observeGoogleTarget,
  observeOpenAiTarget,
  planTarget,
  type ObservedRate,
  type PriceTarget,
} from "../sync";
import { FLASH_DATED, googleMarkdown, openAiMarkdown } from "./fixtures";

const GOOGLE = PRICE_SOURCES[0]!;
const OPENAI = PRICE_SOURCES[1]!;
const FLASH = GOOGLE.targets[0]!;
const EMBED = GOOGLE.targets[1]!;
const ASTRA = OPENAI.targets[0]!;
const NOW = new Date("2026-11-30T10:00:00Z");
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
        BOOTSTRAP_PRICE_VERSIONS.map(
          (v) => `${v.modelId}|${v.modality}|${v.rateCategory}|${v.sourceUrl}`,
        ),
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
    catalog: readonly PriceVersion[],
    md: string,
    target: PriceTarget = FLASH,
    now = NOW,
    auto = false,
  ) => {
    const source = target === ASTRA ? OPENAI : GOOGLE;
    const seen =
      target === ASTRA ? observeOpenAiTarget(md, target) : observeGoogleTarget(md, target);
    const p = planTarget(catalog, source, target, rates(seen), now, auto);
    if (!p.ok) throw new Error(`plano falhou: ${p.reason} ${p.detail}`);
    return p.outcomes;
  };

  it("fonte igual ao catálogo: tudo confirmado, vigente e agendado, e nenhuma versão proposta", () => {
    expect(
      plan(BOOTSTRAP_PRICE_VERSIONS, googleMarkdown()).map((o) => `${o.kind}:${o.rateCategory}`),
    ).toEqual([
      "confirmed:input",
      "confirmed:input",
      "confirmed:output",
      "confirmed:output",
      "confirmed:cache_read",
      "confirmed:cache_read",
    ]);
    expect(plan(BOOTSTRAP_PRICE_VERSIONS, googleMarkdown(), EMBED).map((o) => o.kind)).toEqual([
      "confirmed",
    ]);
    expect(plan(BOOTSTRAP_PRICE_VERSIONS, openAiMarkdown(), ASTRA).map((o) => o.kind)).toEqual([
      "confirmed",
      "confirmed",
      "confirmed",
      "confirmed",
    ]);
  });

  it("depois da virada, a página sem datas confirma a versão de 2027", () => {
    const md = googleMarkdown({ input: "$1.50", output: "$7.50", cache: "$0.15" });
    const out = plan(BOOTSTRAP_PRICE_VERSIONS, md, FLASH, new Date("2027-01-02T08:00:00Z"));
    expect(out.map((o) => o.kind)).toEqual(["confirmed", "confirmed", "confirmed"]);
    expect(out[0]).toMatchObject({
      versionKey:
        "google/gemini-3.8-flash|gemini-developer-api:paid:standard|input|2027-01-01T00:00:00Z|1.5",
    });
    // e a página ainda com as duas frases, já em 2027, também
    expect(
      plan(BOOTSTRAP_PRICE_VERSIONS, googleMarkdown(), FLASH, new Date("2027-01-02T08:00:00Z")).map(
        (o) => o.kind,
      ),
    ).toEqual(["confirmed", "confirmed", "confirmed"]);
  });

  it("preço corrente diferente: versão NOVA, pendente por padrão, sem tocar a anterior", () => {
    const out = plan(BOOTSTRAP_PRICE_VERSIONS, openAiMarkdown({ output: "$55" }), ASTRA);
    expect(out.map((o) => o.kind)).toEqual(["confirmed", "proposed", "confirmed", "confirmed"]);
    const proposed = out[1]!;
    if (proposed.kind !== "proposed") throw new Error("esperava proposta");
    expect(proposed).toMatchObject({
      reason: "price_changed",
      replaces: "openai/gpt-6-astra|openai-api:standard:text-tokens|output|2026-11-29T00:00:00Z|50",
    });
    expect(proposed.version).toMatchObject({
      key: "openai/gpt-6-astra|openai-api:standard:text-tokens|output|2026-11-30T10:00:00Z|55",
      modelId: "openai/gpt-6-astra",
      upstreamModelId: "gpt-6-astra",
      upstreamProvider: "openai",
      billingProvider: "lovable-gateway",
      modality: "openai-api:standard:text-tokens",
      rateCategory: "output",
      price: "55",
      validFrom: "2026-11-30T10:00:00Z",
      validTo: null,
      status: "pending_validation",
      origin: "sync",
      basis: "upstream_list_price",
      sourceUrl: "https://developers.openai.com/api/docs/models/gpt-6-astra.md",
      sourceCheckedAt: "2026-11-30T10:00:00Z",
      catalogVersion: "sync-2026-11-30",
    });
  });

  it("com aplicação automática ligada a versão nova já nasce validada", () => {
    const out = plan(BOOTSTRAP_PRICE_VERSIONS, openAiMarkdown({ input: "$11" }), ASTRA, NOW, true);
    expect(out[0]).toMatchObject({
      kind: "proposed",
      version: { status: "validated", price: "11" },
    });
  });

  it("vigência futura nova ou revista: versão com a data informada pela fonte", () => {
    const md = googleMarkdown({
      ...FLASH_DATED,
      output: "$3.75 through December 31, 2026.   \n  $8.00 starting January 1, 2027.",
    });
    const out = plan(BOOTSTRAP_PRICE_VERSIONS, md);
    expect(out.map((o) => o.kind)).toEqual([
      "confirmed",
      "confirmed",
      "confirmed",
      "proposed",
      "confirmed",
      "confirmed",
    ]);
    expect(out[3]).toMatchObject({
      reason: "new_validity",
      replaces:
        "google/gemini-3.8-flash|gemini-developer-api:paid:standard|output|2027-01-01T00:00:00Z|7.5",
      version: { price: "8", validFrom: "2027-01-01T00:00:00Z", status: "pending_validation" },
    });
    const md2 = googleMarkdown({
      ...FLASH_DATED,
      input: "$0.75 through June 30, 2027.   \n  $2.00 starting July 1, 2027.",
    });
    const out2 = plan(BOOTSTRAP_PRICE_VERSIONS, md2);
    expect(out2[1]).toMatchObject({
      kind: "proposed",
      reason: "new_validity",
      replaces: null,
      version: { price: "2", validFrom: "2027-07-01T00:00:00Z" },
    });
  });

  it("não repete proposta já registrada: pendente aguarda, recusada não volta", () => {
    const first = plan(BOOTSTRAP_PRICE_VERSIONS, openAiMarkdown({ output: "$55" }), ASTRA)[1]!;
    if (first.kind !== "proposed") throw new Error("esperava proposta");
    const nextDay = new Date("2026-12-01T10:00:00Z");
    const withPending = [...BOOTSTRAP_PRICE_VERSIONS, first.version];
    expect(plan(withPending, openAiMarkdown({ output: "$55" }), ASTRA, nextDay)[1]).toEqual({
      kind: "awaiting_validation",
      rateCategory: "output",
      versionKey: first.version.key,
    });
    const rejected: PriceVersion = { ...first.version, status: "rejected", origin: "manual" };
    expect(
      plan([...withPending, rejected], openAiMarkdown({ output: "$55" }), ASTRA, nextDay)[1],
    ).toMatchObject({ kind: "previously_rejected" });
    expect(
      plan([rejected, ...withPending], openAiMarkdown({ output: "$55" }), ASTRA, nextDay)[1],
    ).toMatchObject({ kind: "previously_rejected" });
    // validada pelo titular: passa a ser a vigente e a fonte a confirma
    const validated: PriceVersion = { ...first.version, status: "validated", origin: "manual" };
    expect(
      plan([...withPending, validated], openAiMarkdown({ output: "$55" }), ASTRA, nextDay)[1],
    ).toMatchObject({ kind: "confirmed", versionKey: first.version.key });
    // outro preço é outra proposta
    expect(plan(withPending, openAiMarkdown({ output: "$60" }), ASTRA, nextDay)[1]).toMatchObject({
      kind: "proposed",
      version: { price: "60" },
    });
  });

  it("leitura ambígua não vira versão", () => {
    const two: ObservedRate[] = [
      { rateCategory: "input", price: "0.75", validFrom: null, validTo: null },
      { rateCategory: "input", price: "0.8", validFrom: null, validTo: null },
    ];
    expect(planTarget(BOOTSTRAP_PRICE_VERSIONS, GOOGLE, EMBED, two, NOW, true)).toMatchObject({
      ok: false,
      reason: "ambiguous_price",
    });
    const none: ObservedRate[] = [
      { rateCategory: "input", price: "0.9", validFrom: "2027-03-01T00:00:00Z", validTo: null },
    ];
    expect(planTarget(BOOTSTRAP_PRICE_VERSIONS, GOOGLE, EMBED, none, NOW, true)).toMatchObject({
      ok: false,
      reason: "ambiguous_price",
    });
    const dup: ObservedRate[] = [
      { rateCategory: "input", price: "0.2", validFrom: null, validTo: null },
      { rateCategory: "input", price: "0.3", validFrom: "2027-03-01T00:00:00Z", validTo: null },
      { rateCategory: "input", price: "0.4", validFrom: "2027-03-01T00:00:00Z", validTo: null },
    ];
    expect(planTarget(BOOTSTRAP_PRICE_VERSIONS, GOOGLE, EMBED, dup, NOW, true)).toMatchObject({
      ok: false,
      reason: "ambiguous_price",
    });
  });

  it("modalidades não se misturam: versão de outra modalidade do mesmo modelo não confirma nada", () => {
    const other = BOOTSTRAP_PRICE_VERSIONS.map((v) =>
      v.modelId === "google/gemini-embedding-2"
        ? { ...v, modality: "gemini-developer-api:paid:batch" }
        : v,
    );
    expect(plan(other, googleMarkdown(), EMBED)[0]).toMatchObject({
      kind: "proposed",
      replaces: null,
      version: { modality: "gemini-developer-api:paid:standard", price: "0.2" },
    });
  });
});

describe("inventário e defasagem", () => {
  it("detecta modelo e modalidade novos em relação à consulta anterior", () => {
    const before = inventoryOf(
      "google_pricing_markdown",
      googleMarkdown(FLASH_DATED, { flashTabs: ["Standard"] }),
    );
    expect(before.models).toEqual([
      { id: "example-model-a", tiers: ["Standard"] },
      { id: "gemini-3.8-flash", tiers: ["Standard"] },
      { id: "gemini-3.8-flash-tts", tiers: ["Standard"] },
      { id: "gemini-embedding-2", tiers: ["Standard", "Batch"] },
    ]);
    const after = inventoryOf(
      "google_pricing_markdown",
      `${googleMarkdown()}\n## Gemini 5 Novo  {% id="gemini-5-novo" %}\n\n{% tabs %}\n  {% tab title="Standard" %}\n  {% /tab %}\n{% /tabs %}\n`,
    );
    expect(diffInventory(before, after)).toEqual({
      newModels: ["gemini-5-novo"],
      removedModels: [],
      newModalities: ["gemini-3.8-flash:Flex"],
    });
    expect(diffInventory(after, before)).toEqual({
      newModels: [],
      removedModels: ["gemini-5-novo"],
      newModalities: [],
    });
    expect(diffInventory(null, after)).toEqual({
      newModels: [],
      removedModels: [],
      newModalities: [],
    });
    expect(inventoryOf("openai_model_markdown", openAiMarkdown())).toEqual({
      models: [{ id: "gpt-6-astra", tiers: ["Text tokens"] }],
    });
  });

  it("defasado depois de 48 h sem consulta bem-sucedida", () => {
    expect(evaluateStaleness("2026-11-29T10:00:00Z", NOW)).toEqual({
      stale: false,
      hoursSinceOk: 24,
    });
    expect(evaluateStaleness("2026-11-28T10:00:00Z", NOW)).toEqual({
      stale: false,
      hoursSinceOk: 48,
    });
    expect(evaluateStaleness("2026-11-28T09:59:00Z", NOW).stale).toBe(true);
    expect(evaluateStaleness(null, NOW)).toEqual({ stale: true, hoursSinceOk: null });
    expect(evaluateStaleness("lixo", NOW)).toEqual({ stale: true, hoursSinceOk: null });
  });
});

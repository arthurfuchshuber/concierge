import { afterEach, describe, expect, it, vi } from "vitest";
import { BOOTSTRAP_PRICE_VERSIONS, type PriceVersion } from "../catalog";
import {
  PRICE_SOURCE_MAX_BYTES,
  createSupabasePriceSyncStore,
  runPriceSync,
  versionFromRow,
  versionToRow,
  type PriceSyncStore,
  type SyncRunRecord,
} from "../sync.server";
import { googleMarkdown, openAiMarkdown } from "./fixtures";

const GOOGLE_URL = "https://aistudio.google.com/docs/pricing.md";
const OPENAI_URL = "https://developers.openai.com/api/docs/models/gpt-6-astra.md";
const NOW = new Date("2026-11-30T10:00:00Z");

interface Page {
  body?: string;
  status?: number;
  type?: string;
  finalUrl?: string;
  throws?: Error;
}

function fakeFetch(pages: Record<string, Page>) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const impl = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const p = pages[url];
    if (!p) throw new Error(`URL inesperada: ${url}`);
    if (p.throws) throw p.throws;
    const res = new Response(p.body ?? "", {
      status: p.status ?? 200,
      headers: { "content-type": p.type ?? "text/markdown; charset=utf-8" },
    });
    Object.defineProperty(res, "url", { value: p.finalUrl ?? url });
    return res;
  }) as unknown as typeof fetch;
  return { impl, calls };
}

function memoryStore(
  initial: readonly PriceVersion[] = BOOTSTRAP_PRICE_VERSIONS,
  opts: { failLoad?: boolean; failRecord?: boolean } = {},
) {
  const versions = [...initial];
  const runs: SyncRunRecord[] = [];
  const store: PriceSyncStore = {
    async loadVersions() {
      if (opts.failLoad) throw new Error('relation "ai_price_versions" does not exist');
      return { versions: [...versions], ignored: 0 };
    },
    async lastOkRun() {
      const ok = runs.filter((r) => r.outcome === "ok").at(-1);
      return ok
        ? {
            finishedAt: ok.finished_at,
            inventories: Object.fromEntries(
              ok.results.filter((r) => r.inventory).map((r) => [r.id, r.inventory!]),
            ),
          }
        : null;
    },
    async record(run, added) {
      if (opts.failRecord) throw new Error("falha de gravação");
      runs.push(run);
      versions.push(...added);
      return { runId: `run-${runs.length}`, inserted: added.length };
    },
  };
  return { store, versions, runs };
}

const good = (): Record<string, Page> => ({
  [GOOGLE_URL]: { body: googleMarkdown() },
  [OPENAI_URL]: { body: openAiMarkdown() },
});
const run = (
  store: PriceSyncStore,
  pages: Record<string, Page>,
  env: Record<string, string | undefined> = {},
  now = NOW,
) => {
  const f = fakeFetch(pages);
  return runPriceSync(
    { trigger: "cron" },
    { store, fetchImpl: f.impl, now: () => now, env, log: () => {} },
  ).then((summary) => ({ summary, calls: f.calls }));
};

afterEach(() => vi.restoreAllMocks());

describe("consulta às fontes oficiais", () => {
  it("fontes iguais ao catálogo: registra a execução, confirma tudo e não cria versão", async () => {
    const m = memoryStore();
    const { summary, calls } = await run(m.store, good());
    expect(summary).toMatchObject({
      status: "recorded",
      outcome: "ok",
      sourcesOk: 2,
      sourcesTotal: 2,
      confirmed: 11,
      proposed: 0,
      applied: 0,
      inserted: 0,
      stale: false,
      autoApply: false,
      failures: [],
      news: [],
    });
    expect(m.versions).toHaveLength(BOOTSTRAP_PRICE_VERSIONS.length);
    expect(m.runs).toHaveLength(1);
    expect(m.runs[0]).toMatchObject({
      triggered_by: "cron",
      outcome: "ok",
      sources_total: 2,
      sources_ok: 2,
      confirmed: 11,
      proposed: 0,
      auto_apply: false,
      error: null,
      started_at: "2026-11-30T10:00:00Z",
    });
    expect(
      m.runs[0]!.results.map((r) => [
        r.id,
        r.ok,
        r.httpStatus,
        r.sha256?.length,
        r.targets.map((t) => t.outcomes.length),
      ]),
    ).toEqual([
      ["google-gemini-developer-api", true, 200, 64, [6, 1]],
      ["openai-model-gpt-6-astra", true, 200, 64, [4]],
    ]);
    // só leitura das duas páginas oficiais, sem credencial, cookie ou corpo
    expect(calls.map((c) => c.url)).toEqual([GOOGLE_URL, OPENAI_URL]);
    for (const c of calls) {
      expect(c.init?.method).toBe("GET");
      expect(c.init?.body).toBeUndefined();
      expect(Object.keys(c.init?.headers ?? {})).toEqual(["accept"]);
    }
  });

  it("preço diferente: versão pendente por padrão; o catálogo validado não muda", async () => {
    const m = memoryStore();
    const { summary } = await run(m.store, {
      ...good(),
      [OPENAI_URL]: { body: openAiMarkdown({ output: "$55" }) },
    });
    expect(summary).toMatchObject({
      status: "recorded",
      outcome: "ok",
      confirmed: 10,
      proposed: 1,
      applied: 0,
      inserted: 1,
    });
    expect(m.versions.filter((v) => v.status === "validated")).toHaveLength(
      BOOTSTRAP_PRICE_VERSIONS.length,
    );
    expect(m.versions.at(-1)).toMatchObject({
      status: "pending_validation",
      price: "55",
      origin: "sync",
      validFrom: "2026-11-30T10:00:00Z",
    });
    // no dia seguinte a mesma diferença não gera outra linha
    const again = await run(
      m.store,
      { ...good(), [OPENAI_URL]: { body: openAiMarkdown({ output: "$55" }) } },
      {},
      new Date("2026-12-01T10:00:00Z"),
    );
    expect(again.summary).toMatchObject({ proposed: 0, inserted: 0 });
    expect(m.versions).toHaveLength(BOOTSTRAP_PRICE_VERSIONS.length + 1);
  });

  it("aplicação automática só com AI_PRICE_AUTO_APPLY=on exato", async () => {
    for (const value of ["ON", "true", "1", " on", "yes", ""]) {
      const m = memoryStore();
      const { summary } = await run(
        m.store,
        { ...good(), [OPENAI_URL]: { body: openAiMarkdown({ output: "$55" }) } },
        { AI_PRICE_AUTO_APPLY: value },
      );
      expect(summary, value).toMatchObject({ autoApply: false, applied: 0 });
      expect(m.versions.at(-1)!.status).toBe("pending_validation");
    }
    const m = memoryStore();
    const { summary } = await run(
      m.store,
      { ...good(), [OPENAI_URL]: { body: openAiMarkdown({ output: "$55" }) } },
      { AI_PRICE_AUTO_APPLY: "on" },
    );
    expect(summary).toMatchObject({ autoApply: true, proposed: 1, applied: 1 });
    expect(m.versions.at(-1)).toMatchObject({ status: "validated", price: "55" });
    expect(m.runs[0]!.auto_apply).toBe(true);
  });

  it("AI_PRICE_SYNC=off: não consulta nem grava", async () => {
    const m = memoryStore();
    const { summary, calls } = await run(m.store, good(), { AI_PRICE_SYNC: "off" });
    expect(summary).toEqual({ status: "off" });
    expect(calls).toHaveLength(0);
    expect(m.runs).toHaveLength(0);
  });

  it("falha de uma fonte: preserva o catálogo, registra a falha e segue com a outra", async () => {
    const cases: [Page, string][] = [
      [{ status: 500, body: "erro" }, "http_500"],
      [{ status: 403, body: "<html>Just a moment...</html>", type: "text/html" }, "http_403"],
      [{ status: 404 }, "http_404"],
      [
        { body: "<html>pagina</html>", type: "text/html; charset=utf-8" },
        "unexpected_content_type",
      ],
      [{ body: "" }, "empty_body"],
      [{ body: "x".repeat(PRICE_SOURCE_MAX_BYTES + 1) }, "body_too_large"],
      [
        { body: googleMarkdown(), finalUrl: "https://exemplo.test/docs/pricing.md" },
        "untrusted_final_url",
      ],
      [
        { body: googleMarkdown(), finalUrl: "http://aistudio.google.com/docs/pricing.md" },
        "untrusted_final_url",
      ],
      [{ throws: new TypeError("fetch failed") }, "network:TypeError"],
    ];
    for (const [page, error] of cases) {
      const m = memoryStore();
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { summary } = await run(m.store, { ...good(), [GOOGLE_URL]: page });
      expect(summary, error).toMatchObject({
        status: "recorded",
        outcome: "partial",
        sourcesOk: 1,
        sourcesTotal: 2,
        confirmed: 4,
        proposed: 0,
        inserted: 0,
        failures: [{ source: "google-gemini-developer-api", model: null, reason: error }],
      });
      expect(m.versions).toEqual([...BOOTSTRAP_PRICE_VERSIONS]);
      expect(m.runs[0]).toMatchObject({
        outcome: "partial",
        error: `google-gemini-developer-api:${error}`,
      });
    }
  });

  it("redirecionamento dentro do domínio oficial é aceito", async () => {
    const m = memoryStore();
    const { summary } = await run(m.store, {
      ...good(),
      [GOOGLE_URL]: {
        body: googleMarkdown(),
        finalUrl: "https://ai.google.dev/gemini-api/docs/pricing.md",
      },
    });
    expect(summary).toMatchObject({ outcome: "ok", confirmed: 11 });
  });

  it("leitura incompleta de um modelo não gera nenhuma versão daquela fonte nem mexe no catálogo", async () => {
    const m = memoryStore();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = googleMarkdown({
      input: "$0.80 through December 31, 2026.   \n  $1.50 starting January 1, 2027.",
      output: "Contact sales",
      cache: "$0.075",
    });
    const { summary } = await run(
      m.store,
      { ...good(), [GOOGLE_URL]: { body: broken } },
      { AI_PRICE_AUTO_APPLY: "on" },
    );
    expect(summary).toMatchObject({
      outcome: "partial",
      proposed: 0,
      applied: 0,
      failures: [
        {
          source: "google-gemini-developer-api",
          model: "google/gemini-3.8-flash",
          reason: "unparseable_price",
        },
      ],
    });
    expect(m.versions).toEqual([...BOOTSTRAP_PRICE_VERSIONS]);
  });

  it("todas as fontes fora: execução `failed`, catálogo intacto e defasagem medida desde a última conferência boa", async () => {
    const m = memoryStore();
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const down = { [GOOGLE_URL]: { status: 503 }, [OPENAI_URL]: { throws: new Error("x") } };
    const first = await run(m.store, down, {}, new Date("2026-11-30T10:00:00Z"));
    // antes de qualquer execução, a referência é a conferência das versões embarcadas (29/11 00:00 UTC): 34 h, ainda dentro
    expect(first.summary).toMatchObject({
      outcome: "failed",
      sourcesOk: 0,
      stale: false,
      hoursSinceOk: 34,
    });
    expect(err).not.toHaveBeenCalledWith(expect.stringContaining("defasado"), expect.anything());
    const second = await run(m.store, down, {}, new Date("2026-12-01T10:00:00Z"));
    expect(second.summary).toMatchObject({ outcome: "failed", stale: true, hoursSinceOk: 58 });
    expect(err).toHaveBeenCalledWith(
      expect.stringContaining("defasado"),
      expect.stringContaining('"hoursSinceOk":58'),
    );
    expect(m.runs.map((r) => [r.outcome, r.stale])).toEqual([
      ["failed", false],
      ["failed", true],
    ]);
    expect(m.versions).toEqual([...BOOTSTRAP_PRICE_VERSIONS]);
    // uma execução boa zera a defasagem
    const third = await run(m.store, good(), {}, new Date("2026-12-02T10:00:00Z"));
    expect(third.summary).toMatchObject({ outcome: "ok", stale: false, hoursSinceOk: 0 });
    const fourth = await run(m.store, down, {}, new Date("2026-12-03T10:00:00Z"));
    expect(fourth.summary).toMatchObject({ outcome: "failed", stale: false, hoursSinceOk: 24 });
  });

  it("modelo e modalidade novos aparecem em relação à execução boa anterior", async () => {
    const m = memoryStore();
    await run(m.store, good());
    const grown = `${googleMarkdown()}\n## Gemini 5 Novo  {% id="gemini-5-novo" %}\n\n{% tabs %}\n  {% tab title="Standard" %}\n  {% /tab %}\n{% /tabs %}\n`;
    const { summary } = await run(
      m.store,
      { ...good(), [GOOGLE_URL]: { body: grown } },
      {},
      new Date("2026-12-01T10:00:00Z"),
    );
    expect(summary).toMatchObject({
      outcome: "ok",
      news: [
        { source: "google-gemini-developer-api", newModels: ["gemini-5-novo"], newModalities: [] },
      ],
    });
  });

  it("catálogo indisponível (ex.: migration ainda não aplicada): não consulta nada", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = memoryStore(BOOTSTRAP_PRICE_VERSIONS, { failLoad: true });
    const { summary, calls } = await run(m.store, good());
    expect(summary).toEqual({ status: "failed", error: "catalog_unavailable" });
    expect(calls).toHaveLength(0);
  });

  it("gravação falhou: nada entra (execução e versões são uma transação só)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = memoryStore(BOOTSTRAP_PRICE_VERSIONS, { failRecord: true });
    const { summary } = await run(m.store, {
      ...good(),
      [OPENAI_URL]: { body: openAiMarkdown({ output: "$55" }) },
    });
    expect(summary).toEqual({ status: "failed", error: "record_failed" });
    expect(m.versions).toHaveLength(BOOTSTRAP_PRICE_VERSIONS.length);
    expect(m.runs).toHaveLength(0);
  });
});

describe("armazenamento", () => {
  const dbRow = (v: PriceVersion) => ({
    ...versionToRow(v),
    valid_from: v.validFrom.replace("Z", "+00:00"),
    valid_to: v.validTo?.replace("Z", "+00:00") ?? null,
    source_checked_at: v.sourceCheckedAt.replace("Z", ".000+00:00"),
  });

  it("linha do banco ↔ versão: ida e volta sem perda, com datas canonizadas", () => {
    for (const v of BOOTSTRAP_PRICE_VERSIONS) expect(versionFromRow(dbRow(v))).toEqual(v);
    expect(versionFromRow({ ...dbRow(BOOTSTRAP_PRICE_VERSIONS[1]!), price: "1.50" })).toEqual(
      BOOTSTRAP_PRICE_VERSIONS[1],
    );
  });

  it("ignora linha que não é tarifa por token e recusa linha corrompida", () => {
    const base = dbRow(BOOTSTRAP_PRICE_VERSIONS[0]!);
    expect(versionFromRow({ ...base, rate_category: "input_image", unit: "per_image" })).toBeNull();
    expect(versionFromRow({ ...base, price: 0.75 })).toBeNull();
    expect(versionFromRow({ ...base, price: "0" })).toBeNull();
    expect(versionFromRow({ ...base, valid_from: null })).toBeNull();
    expect(versionFromRow({ ...base, status: "active" })).toBeNull();
  });

  it("lê e grava só pelos caminhos previstos (leitura das duas tabelas, gravação pela função única)", async () => {
    const calls: unknown[] = [];
    const rows = [
      ...BOOTSTRAP_PRICE_VERSIONS.map(dbRow),
      { ...dbRow(BOOTSTRAP_PRICE_VERSIONS[0]!), rate_category: "input_image", unit: "per_image" },
    ];
    const query = (table: string, result: unknown) => {
      const q: Record<string, unknown> = {};
      for (const method of ["select", "eq", "order", "limit"])
        q[method] = (...args: unknown[]) => (calls.push([table, method, ...args]), q);
      q["then"] = (resolve: (v: unknown) => unknown) => resolve(result);
      return q;
    };
    const admin = {
      from: (table: string) =>
        query(
          table,
          table === "ai_price_versions"
            ? { data: rows, error: null }
            : {
                data: [
                  {
                    finished_at: "2026-11-30T10:00:05+00:00",
                    results: [{ id: "g", inventory: { models: [] } }, { id: "sem-inventario" }],
                  },
                ],
                error: null,
              },
        ),
      rpc: async (fn: string, args: Record<string, unknown>) => (
        calls.push(["rpc", fn, args]),
        { data: { run_id: "r1", inserted: 1 }, error: null }
      ),
    };
    const store = createSupabasePriceSyncStore(admin as never);
    expect(await store.loadVersions()).toEqual({
      versions: [...BOOTSTRAP_PRICE_VERSIONS],
      ignored: 1,
    });
    expect(await store.lastOkRun()).toEqual({
      finishedAt: "2026-11-30T10:00:05Z",
      inventories: { g: { models: [] } },
    });
    const v = BOOTSTRAP_PRICE_VERSIONS[0]!;
    expect(await store.record({ outcome: "ok" } as SyncRunRecord, [v])).toEqual({
      runId: "r1",
      inserted: 1,
    });
    expect(
      calls.filter((c) => (c as unknown[])[1] === "select").map((c) => (c as unknown[])[0]),
    ).toEqual(["ai_price_versions", "ai_price_sync_runs"]);
    expect(String((calls[0] as unknown[])[2])).toContain("price::text");
    expect(calls.at(-1)).toEqual([
      "rpc",
      "ai_price_record_sync",
      { p_run: { outcome: "ok" }, p_versions: [versionToRow(v)] },
    ]);
  });

  it("erro do banco vira exceção (e a execução responde catalog_unavailable/record_failed)", async () => {
    const failing = {
      from: () => {
        const q: Record<string, unknown> = {};
        for (const method of ["select", "eq", "order", "limit"]) q[method] = () => q;
        q["then"] = (resolve: (v: unknown) => unknown) =>
          resolve({ data: null, error: { message: "permission denied" } });
        return q;
      },
      rpc: async () => ({ data: null, error: { message: "boom" } }),
    };
    const store = createSupabasePriceSyncStore(failing as never);
    await expect(store.loadVersions()).rejects.toThrow("permission denied");
    await expect(store.lastOkRun()).rejects.toThrow("permission denied");
    await expect(store.record({} as SyncRunRecord, [])).rejects.toThrow("boom");
  });
});

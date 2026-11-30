// CONSULTA ÀS FONTES OFICIAIS DE PREÇO — execução (rede + banco). Etapa Financeira 1 (29/11/2026).
//
// Uma execução = uma leitura de cada fonte oficial, comparada com `ai_price_versions`, e UM registro em
// `ai_price_sync_runs` gravado junto com as versões novas numa única transação (`ai_price_record_sync`): ou tudo
// entra, ou nada entra. Falha de rede, de formato ou de leitura NÃO altera o catálogo — o último preço validado
// continua valendo — e fica registrada, com a defasagem desde a última consulta bem-sucedida.
//
// Aplicação automática: só com o secret `AI_PRICE_AUTO_APPLY=on` (exato). Sem ele, toda diferença vira versão
// `pending_validation`, que não entra em cálculo até ser decidida com `ai_price_decide_pending`.
// Desligar sem mexer no banco: secret `AI_PRICE_SYNC=off`.
//
// Esta rotina NÃO chama modelo de IA: são requisições HTTP de leitura a páginas públicas e uma gravação no banco.

import {
  TOKEN_RATE_CATEGORIES,
  canonicalIso,
  isWellFormedPriceVersion,
  normalizeDecimal,
  type PriceVersion,
  type RateCategory,
} from "./catalog";
import {
  PRICE_SOURCES,
  diffInventory,
  evaluateStaleness,
  inventoryOf,
  observeTarget,
  planTarget,
  type InventoryDiff,
  type PriceSource,
  type RateOutcome,
  type SourceInventory,
} from "./sync";

export const PRICE_FETCH_TIMEOUT_MS = 20_000;
export const PRICE_SOURCE_MAX_BYTES = 2_000_000;

export interface SyncRunRecord {
  started_at: string;
  finished_at: string;
  triggered_by: "cron" | "manual";
  outcome: "ok" | "partial" | "failed";
  sources_total: number;
  sources_ok: number;
  confirmed: number;
  proposed: number;
  applied: number;
  stale: boolean;
  hours_since_ok: number | null;
  auto_apply: boolean;
  results: SourceResult[];
  error: string | null;
}

export interface TargetResult {
  modelId: string;
  modality: string;
  ok: boolean;
  reason: string | null;
  detail: string | null;
  outcomes: {
    kind: RateOutcome["kind"];
    rateCategory: RateCategory;
    versionKey: string;
    reason?: string;
    replaces?: string | null;
  }[];
}

export interface SourceResult {
  id: string;
  url: string;
  ok: boolean;
  httpStatus: number | null;
  finalUrl: string | null;
  sha256: string | null;
  bytes: number | null;
  error: string | null;
  inventory: SourceInventory | null;
  inventoryDiff: InventoryDiff | null;
  targets: TargetResult[];
}

export interface PriceSyncStore {
  /** Todas as versões (qualquer situação). `ignored` = linhas fora do formato de tarifa por token. */
  loadVersions(): Promise<{ versions: PriceVersion[]; ignored: number }>;
  /** Última execução integralmente bem-sucedida: quando terminou e o inventário de cada fonte. */
  lastOkRun(): Promise<{ finishedAt: string; inventories: Record<string, SourceInventory> } | null>;
  /** Grava a execução e as versões novas numa única transação. */
  record(
    run: SyncRunRecord,
    versions: PriceVersion[],
  ): Promise<{ runId: string; inserted: number }>;
}

export interface PriceSyncDeps {
  store: PriceSyncStore;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  env?: Record<string, string | undefined>;
  sources?: readonly PriceSource[];
  log?: (event: Record<string, unknown>) => void;
}

export type PriceSyncSummary =
  | { status: "off" }
  | { status: "failed"; error: "catalog_unavailable" | "record_failed" }
  | {
      status: "recorded";
      runId: string;
      outcome: SyncRunRecord["outcome"];
      sourcesOk: number;
      sourcesTotal: number;
      confirmed: number;
      proposed: number;
      applied: number;
      inserted: number;
      stale: boolean;
      hoursSinceOk: number | null;
      autoApply: boolean;
      failures: { source: string; model: string | null; reason: string }[];
      news: { source: string; newModels: string[]; newModalities: string[] }[];
    };

type Fetched =
  | { ok: true; text: string; status: number; finalUrl: string; sha256: string; bytes: number }
  | { ok: false; error: string; status: number | null; finalUrl: string | null };

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function fetchSource(source: PriceSource, fetchImpl: typeof fetch): Promise<Fetched> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PRICE_FETCH_TIMEOUT_MS);
  try {
    const res = await fetchImpl(source.url, {
      method: "GET",
      redirect: "follow",
      headers: { accept: "text/markdown, text/plain;q=0.9" },
      signal: ctrl.signal,
    });
    const finalUrl = res.url || source.url;
    let host: string | null = null;
    try {
      const u = new URL(finalUrl);
      host = u.protocol === "https:" ? u.hostname : null;
    } catch {
      host = null;
    }
    if (!host || !source.allowedHosts.includes(host))
      return { ok: false, error: "untrusted_final_url", status: res.status, finalUrl };
    if (res.status !== 200)
      return { ok: false, error: `http_${res.status}`, status: res.status, finalUrl };
    const type = (res.headers.get("content-type") ?? "").toLowerCase();
    if (!type.startsWith("text/markdown") && !type.startsWith("text/plain"))
      return { ok: false, error: "unexpected_content_type", status: res.status, finalUrl };
    const text = await res.text();
    const bytes = new TextEncoder().encode(text).length;
    if (bytes === 0) return { ok: false, error: "empty_body", status: res.status, finalUrl };
    if (bytes > PRICE_SOURCE_MAX_BYTES)
      return { ok: false, error: "body_too_large", status: res.status, finalUrl };
    return { ok: true, text, status: res.status, finalUrl, sha256: await sha256Hex(text), bytes };
  } catch (e) {
    return {
      ok: false,
      error: ctrl.signal.aborted ? "timeout" : `network:${e instanceof Error ? e.name : "error"}`,
      status: null,
      finalUrl: null,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function runPriceSync(
  input: { trigger: "cron" | "manual" },
  deps: PriceSyncDeps,
): Promise<PriceSyncSummary> {
  const env = deps.env ?? process.env;
  const now = deps.now ?? (() => new Date());
  const log = deps.log ?? ((e) => console.info("[ai-pricing]", JSON.stringify(e)));
  if (env["AI_PRICE_SYNC"] === "off") return { status: "off" };
  const autoApply = env["AI_PRICE_AUTO_APPLY"] === "on";
  const sources = deps.sources ?? PRICE_SOURCES;
  const startedAt = now();

  let catalog: PriceVersion[];
  let previous: Awaited<ReturnType<PriceSyncStore["lastOkRun"]>>;
  try {
    catalog = (await deps.store.loadVersions()).versions;
    previous = await deps.store.lastOkRun();
  } catch (e) {
    console.error(
      "[ai-pricing] catálogo indisponível; nenhuma consulta feita",
      e instanceof Error ? e.message : "erro",
    );
    return { status: "failed", error: "catalog_unavailable" };
  }

  const results: SourceResult[] = [];
  const proposals: PriceVersion[] = [];
  let confirmed = 0;
  for (const source of sources) {
    const got = await fetchSource(source, deps.fetchImpl ?? fetch);
    if (!got.ok) {
      results.push({
        id: source.id,
        url: source.url,
        ok: false,
        httpStatus: got.status,
        finalUrl: got.finalUrl,
        sha256: null,
        bytes: null,
        error: got.error,
        inventory: null,
        inventoryDiff: null,
        targets: [],
      });
      continue;
    }
    const inventory = inventoryOf(source.adapter, got.text);
    const targets: TargetResult[] = [];
    const accepted: PriceVersion[] = [];
    let sourceConfirmed = 0;
    for (const target of source.targets) {
      const seen = observeTarget(source.adapter, got.text, target);
      const plan = seen.ok
        ? planTarget(catalog, source, target, seen.rates, startedAt, autoApply)
        : seen;
      if (!plan.ok) {
        targets.push({
          modelId: target.modelId,
          modality: target.modality,
          ok: false,
          reason: plan.reason,
          detail: plan.detail,
          outcomes: [],
        });
        continue;
      }
      targets.push({
        modelId: target.modelId,
        modality: target.modality,
        ok: true,
        reason: null,
        detail: null,
        outcomes: plan.outcomes.map((o) =>
          o.kind === "proposed"
            ? {
                kind: o.kind,
                rateCategory: o.rateCategory,
                versionKey: o.version.key,
                reason: o.reason,
                replaces: o.replaces,
              }
            : { kind: o.kind, rateCategory: o.rateCategory, versionKey: o.versionKey },
        ),
      });
      for (const o of plan.outcomes) {
        if (o.kind === "confirmed") sourceConfirmed += 1;
        if (o.kind === "proposed") accepted.push(o.version);
      }
    }
    const ok = targets.every((t) => t.ok);
    confirmed += sourceConfirmed;
    proposals.push(...accepted);
    results.push({
      id: source.id,
      url: source.url,
      ok,
      httpStatus: got.status,
      finalUrl: got.finalUrl,
      sha256: got.sha256,
      bytes: got.bytes,
      error: ok ? null : "target_failed",
      inventory,
      inventoryDiff: diffInventory(previous?.inventories[source.id] ?? null, inventory),
      targets,
    });
  }

  const finishedAt = now();
  const sourcesOk = results.filter((r) => r.ok).length;
  const outcome: SyncRunRecord["outcome"] =
    sourcesOk === results.length && results.length > 0
      ? "ok"
      : sourcesOk === 0
        ? "failed"
        : "partial";
  // última conferência boa: esta execução, a última execução boa ou, antes de qualquer execução, a conferência das versões validadas
  const seedChecked =
    catalog
      .filter((v) => v.status === "validated")
      .map((v) => v.sourceCheckedAt)
      .sort()
      .at(-1) ?? null;
  const lastOkAt =
    outcome === "ok" ? canonicalIso(finishedAt.getTime()) : (previous?.finishedAt ?? seedChecked);
  const staleness = evaluateStaleness(lastOkAt, finishedAt);
  const applied = proposals.filter((v) => v.status === "validated").length;
  const run: SyncRunRecord = {
    started_at: canonicalIso(startedAt.getTime()),
    finished_at: canonicalIso(finishedAt.getTime()),
    triggered_by: input.trigger,
    outcome,
    sources_total: results.length,
    sources_ok: sourcesOk,
    confirmed,
    proposed: proposals.length,
    applied,
    stale: staleness.stale,
    hours_since_ok: staleness.hoursSinceOk,
    auto_apply: autoApply,
    results,
    error:
      outcome === "ok"
        ? null
        : results
            .filter((r) => !r.ok)
            .map((r) => `${r.id}:${r.error}`)
            .join(";"),
  };

  let recorded: { runId: string; inserted: number };
  try {
    recorded = await deps.store.record(run, proposals);
  } catch (e) {
    console.error(
      "[ai-pricing] gravação da consulta falhou; catálogo inalterado",
      e instanceof Error ? e.message : "erro",
    );
    return { status: "failed", error: "record_failed" };
  }

  const failures = results.flatMap((r) =>
    r.targets.some((t) => !t.ok)
      ? r.targets
          .filter((t) => !t.ok)
          .map((t) => ({
            source: r.id,
            model: t.modelId as string | null,
            reason: t.reason ?? "unknown",
          }))
      : r.ok
        ? []
        : [{ source: r.id, model: null, reason: r.error ?? "unknown" }],
  );
  const news = results
    .filter(
      (r) =>
        r.inventoryDiff &&
        (r.inventoryDiff.newModels.length > 0 || r.inventoryDiff.newModalities.length > 0),
    )
    .map((r) => ({
      source: r.id,
      newModels: r.inventoryDiff!.newModels,
      newModalities: r.inventoryDiff!.newModalities,
    }));
  const summary: PriceSyncSummary = {
    status: "recorded",
    runId: recorded.runId,
    outcome,
    sourcesOk,
    sourcesTotal: results.length,
    confirmed,
    proposed: proposals.length,
    applied,
    inserted: recorded.inserted,
    stale: staleness.stale,
    hoursSinceOk: staleness.hoursSinceOk,
    autoApply,
    failures,
    news,
  };
  log(summary);
  // único canal de aviso nesta etapa: o registro da execução e o log de erro do servidor (push novo exige mockup aprovado)
  if (staleness.stale)
    console.error(
      "[ai-pricing] ALERTA: catálogo de preços defasado",
      JSON.stringify({ hoursSinceOk: staleness.hoursSinceOk, runId: recorded.runId }),
    );
  if (proposals.length > applied)
    console.error(
      "[ai-pricing] ALERTA: preço novo aguardando validação",
      JSON.stringify({ pending: proposals.length - applied, runId: recorded.runId }),
    );
  return summary;
}

// ───────────────────────── armazenamento (Supabase) ─────────────────────────

type QueryResult = PromiseLike<{ data: unknown; error: { message: string } | null }>;

interface Query extends QueryResult {
  select(columns: string): Query;
  eq(column: string, value: unknown): Query;
  order(column: string, options: { ascending: boolean }): Query;
  limit(count: number): Query;
}

interface AdminLike {
  from(table: string): Query;
  rpc(fn: string, args: Record<string, unknown>): QueryResult;
}

const VERSION_COLUMNS =
  "version_key, billing_provider, upstream_provider, model_id, upstream_model_id, model_version, modality, rate_category, unit, currency, price::text, published_at, valid_from, valid_to, source_url, source_checked_at, basis, status, catalog_version, origin, note";

const iso = (v: unknown): string | null =>
  typeof v === "string" && !Number.isNaN(Date.parse(v)) ? canonicalIso(Date.parse(v)) : null;

/** Linha do banco → versão do catálogo. `null` para linha fora do formato de tarifa por token (outra unidade ou categoria). */
export function versionFromRow(row: Record<string, unknown>): PriceVersion | null {
  if (!TOKEN_RATE_CATEGORIES.includes(row["rate_category"] as RateCategory)) return null;
  const candidate = {
    key: row["version_key"],
    billingProvider: row["billing_provider"],
    upstreamProvider: row["upstream_provider"],
    modelId: row["model_id"],
    upstreamModelId: row["upstream_model_id"],
    modelVersion: row["model_version"] ?? null,
    modality: row["modality"],
    rateCategory: row["rate_category"],
    unit: row["unit"],
    currency: row["currency"],
    price: typeof row["price"] === "string" ? normalizeDecimal(row["price"]) : null,
    publishedAt: iso(row["published_at"]),
    validFrom: iso(row["valid_from"]),
    validTo: iso(row["valid_to"]),
    sourceUrl: row["source_url"],
    sourceCheckedAt: iso(row["source_checked_at"]),
    basis: row["basis"],
    status: row["status"],
    catalogVersion: row["catalog_version"],
    origin: row["origin"],
    note: row["note"] ?? null,
  };
  return isWellFormedPriceVersion(candidate) ? candidate : null;
}

export function versionToRow(v: PriceVersion): Record<string, unknown> {
  return {
    version_key: v.key,
    billing_provider: v.billingProvider,
    upstream_provider: v.upstreamProvider,
    model_id: v.modelId,
    upstream_model_id: v.upstreamModelId,
    model_version: v.modelVersion,
    modality: v.modality,
    rate_category: v.rateCategory,
    unit: v.unit,
    currency: v.currency,
    price: v.price,
    published_at: v.publishedAt,
    valid_from: v.validFrom,
    valid_to: v.validTo,
    source_url: v.sourceUrl,
    source_checked_at: v.sourceCheckedAt,
    basis: v.basis,
    status: v.status,
    catalog_version: v.catalogVersion,
    origin: v.origin,
    note: v.note,
  };
}

export function createSupabasePriceSyncStore(admin: AdminLike): PriceSyncStore {
  return {
    async loadVersions() {
      const { data, error } = await admin
        .from("ai_price_versions")
        .select(VERSION_COLUMNS)
        .limit(5000);
      if (error) throw new Error(`ai_price_versions: ${error.message}`);
      const rows = (Array.isArray(data) ? data : []) as Record<string, unknown>[];
      const versions = rows.map(versionFromRow).filter((v): v is PriceVersion => v !== null);
      return { versions, ignored: rows.length - versions.length };
    },
    async lastOkRun() {
      const { data, error } = await admin
        .from("ai_price_sync_runs")
        .select("finished_at, results")
        .eq("outcome", "ok")
        .order("finished_at", { ascending: false })
        .limit(1);
      if (error) throw new Error(`ai_price_sync_runs: ${error.message}`);
      const row = (Array.isArray(data) ? data[0] : undefined) as
        { finished_at?: unknown; results?: unknown } | undefined;
      const finishedAt = iso(row?.finished_at);
      if (!row || !finishedAt) return null;
      const inventories: Record<string, SourceInventory> = {};
      for (const r of Array.isArray(row.results) ? (row.results as Partial<SourceResult>[]) : [])
        if (typeof r.id === "string" && r.inventory) inventories[r.id] = r.inventory;
      return { finishedAt, inventories };
    },
    async record(run, versions) {
      const { data, error } = await admin.rpc("ai_price_record_sync", {
        p_run: run,
        p_versions: versions.map(versionToRow),
      });
      if (error) throw new Error(`ai_price_record_sync: ${error.message}`);
      const out = data as { run_id?: unknown; inserted?: unknown } | null;
      if (!out || typeof out.run_id !== "string")
        throw new Error("ai_price_record_sync: resposta inesperada");
      return { runId: out.run_id, inserted: typeof out.inserted === "number" ? out.inserted : 0 };
    },
  };
}

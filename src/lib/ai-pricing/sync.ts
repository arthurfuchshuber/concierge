// CONSULTA ÀS FONTES OFICIAIS DE PREÇO — parte PURA (sem rede nem banco). Etapa Financeira 1 (29/11/2026).
//
// Nenhum dos dois provedores publica API de preços; ambos publicam a página oficial em MARKDOWN (formato próprio
// para leitura por máquina), que é o que se consulta aqui:
//  - Google:  https://aistudio.google.com/docs/pricing.md  (seção por modelo, abas por modalidade, tabela em lista)
//  - OpenAI:  https://developers.openai.com/api/docs/models/<modelo>.md  (tabela "Text tokens")
//
// A leitura é ESTRITA: modelo pelo identificador exato, modalidade pelo nome exato, unidade e moeda conferidas no
// cabeçalho, todas as categorias esperadas presentes e cada preço um decimal positivo. Qualquer desvio é falha da
// leitura inteira daquele modelo (nada de atualização parcial, nada de valor presumido). Uma leitura que falha não
// altera o catálogo: o último preço validado continua valendo.

import {
  TOKEN_RATE_CATEGORIES,
  canonicalIso,
  GOOGLE_PRICING_SOURCE_URL,
  GOOGLE_STANDARD_MODALITY,
  OPENAI_ASTRA_SOURCE_URL,
  OPENAI_TEXT_MODALITY,
  normalizeDecimal,
  priceVersionKey,
  resolveRate,
  type PriceVersion,
  type RateCategory,
} from "./catalog";

export type SourceAdapter = "google_pricing_markdown" | "openai_model_markdown";

export interface PriceTarget {
  modelId: string;
  upstreamModelId: string;
  modality: string;
  /** Google: título exato da aba. OpenAI: título exato da subseção de preços. */
  tier: string;
  /** Rótulo exato da linha de cada categoria acompanhada. */
  rows: Partial<Record<RateCategory, string>>;
}

export interface PriceSource {
  id: string;
  upstreamProvider: string;
  url: string;
  adapter: SourceAdapter;
  /** Domínios oficiais aceitos, inclusive depois de redirecionamento. */
  allowedHosts: readonly string[];
  targets: readonly PriceTarget[];
}

export const BILLING_PROVIDER = "lovable-gateway";

export const PRICE_SOURCES: readonly PriceSource[] = Object.freeze([
  {
    id: "google-gemini-developer-api",
    upstreamProvider: "google",
    url: GOOGLE_PRICING_SOURCE_URL,
    adapter: "google_pricing_markdown",
    allowedHosts: ["aistudio.google.com", "ai.google.dev"],
    targets: [
      {
        modelId: "google/gemini-3.8-flash",
        upstreamModelId: "gemini-3.8-flash",
        modality: GOOGLE_STANDARD_MODALITY,
        tier: "Standard",
        rows: {
          input: "Input price",
          output: "Output price (including thinking tokens)",
          cache_read: "Context caching price",
        },
      },
      {
        modelId: "google/gemini-embedding-2",
        upstreamModelId: "gemini-embedding-2",
        modality: GOOGLE_STANDARD_MODALITY,
        tier: "Standard",
        rows: { input: "Text input price" },
      },
    ],
  },
  {
    id: "openai-model-gpt-6-astra",
    upstreamProvider: "openai",
    url: OPENAI_ASTRA_SOURCE_URL,
    adapter: "openai_model_markdown",
    allowedHosts: ["developers.openai.com"],
    targets: [
      {
        modelId: "openai/gpt-6-astra",
        upstreamModelId: "gpt-6-astra",
        modality: OPENAI_TEXT_MODALITY,
        tier: "Text tokens",
        rows: {
          input: "Input",
          cache_read: "Cached input",
          cache_write: "Cache writes",
          output: "Output",
        },
      },
    ],
  },
]);

// ───────────────────────── leitura das fontes ─────────────────────────

export interface ObservedRate {
  rateCategory: RateCategory;
  price: string;
  /** Início de vigência quando a fonte informa ("starting …"); `null` = preço corrente. */
  validFrom: string | null;
  /** Fim de vigência (exclusivo) quando a fonte informa ("through …"). */
  validTo: string | null;
}

export type ObservationFailure =
  | "model_not_found"
  | "modality_not_found"
  | "unit_mismatch"
  | "category_missing"
  | "unparseable_price"
  | "ambiguous_price";
export type TargetObservation =
  { ok: true; rates: ObservedRate[] } | { ok: false; reason: ObservationFailure; detail: string };

const fail = (reason: ObservationFailure, detail: string): TargetObservation => ({
  ok: false,
  reason,
  detail: detail.slice(0, 120),
});

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAY_MS = 86_400_000;

/** "December 31, 2026" → instante 00:00 UTC desse dia. `null` se não for uma data real. */
function englishDateUtc(text: string): number | null {
  const m = /^([A-Z][a-z]+) (\d{1,2}), (\d{4})$/.exec(text);
  if (!m) return null;
  const month = MONTHS.indexOf(m[1]!);
  const day = Number(m[2]);
  const year = Number(m[3]);
  if (month < 0) return null;
  const ms = Date.UTC(year, month, day);
  const d = new Date(ms);
  return d.getUTCFullYear() === year && d.getUTCMonth() === month && d.getUTCDate() === day
    ? ms
    : null;
}

const USD = String.raw`\$(\d+(?:\.\d+)?)`;
const DATE = String.raw`([A-Z][a-z]+ \d{1,2}, \d{4})`;
const RE_PLAIN = new RegExp(`^${USD}$`);
const RE_THROUGH = new RegExp(`^${USD} through ${DATE}\\.$`);
const RE_STARTING = new RegExp(`^${USD} starting ${DATE}\\.$`);

type Statement = Omit<ObservedRate, "rateCategory">;

/** Lê as frases de preço de uma célula do Google. Frase de armazenamento de cache é outra grandeza e fica de fora. */
function googleStatements(cell: string): Statement[] | string {
  const out: Statement[] = [];
  for (const line of cell
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)) {
    if (line.includes("(storage price)")) continue;
    let m = RE_PLAIN.exec(line);
    if (m) {
      const price = normalizeDecimal(m[1]!);
      if (!price) return line;
      out.push({ price, validFrom: null, validTo: null });
      continue;
    }
    m = RE_THROUGH.exec(line);
    if (m) {
      const price = normalizeDecimal(m[1]!);
      const last = englishDateUtc(m[2]!);
      if (!price || last === null) return line;
      out.push({ price, validFrom: null, validTo: canonicalIso(last + DAY_MS) });
      continue;
    }
    m = RE_STARTING.exec(line);
    if (m) {
      const price = normalizeDecimal(m[1]!);
      const first = englishDateUtc(m[2]!);
      if (!price || first === null) return line;
      out.push({ price, validFrom: canonicalIso(first), validTo: null });
      continue;
    }
    return line;
  }
  return out;
}

interface GoogleSection {
  id: string;
  body: string;
}

function googleSections(md: string): GoogleSection[] {
  const heads = [...md.matchAll(/^## .*$/gm)];
  const out: GoogleSection[] = [];
  heads.forEach((h, i) => {
    const id = /\{% id="([^"]+)" %\}\s*$/.exec(h[0]);
    if (!id) return;
    const start = h.index! + h[0].length;
    out.push({
      id: id[1]!,
      body: md.slice(start, i + 1 < heads.length ? heads[i + 1]!.index : md.length),
    });
  });
  return out;
}

function googleTabs(body: string): Map<string, string> {
  const tabs = new Map<string, string>();
  for (const m of body.matchAll(/\{% tab title="([^"]+)" %\}([\s\S]*?)\{% \/tab %\}/g))
    if (!tabs.has(m[1]!)) tabs.set(m[1]!, m[2]!);
  return tabs;
}

/** Tabela em lista do Google: linhas separadas por `---`, cada célula começa com `* ` e pode continuar nas linhas seguintes. */
function googleTableRows(tab: string): string[][] {
  const table = /\{% table %\}([\s\S]*?)\{% \/table %\}/.exec(tab);
  if (!table) return [];
  return table[1]!
    .split(/^\s*---\s*$/m)
    .map((row) => {
      const cells: string[] = [];
      for (const raw of row.split("\n")) {
        const line = raw.trim();
        if (!line) continue;
        if (line.startsWith("* ")) cells.push(line.slice(2).trim());
        else if (cells.length) cells[cells.length - 1] += `\n${line}`;
      }
      return cells.map((c) => c.replace(/\{% sup %\}[\s\S]*?\{% \/sup %\}/g, "").trim());
    })
    .filter((cells) => cells.length > 0);
}

const GOOGLE_PAID_HEADER = "Paid Tier, per 1M tokens in USD";

export function observeGoogleTarget(md: string, target: PriceTarget): TargetObservation {
  const section = googleSections(md).filter((s) => s.id === target.upstreamModelId);
  if (section.length !== 1)
    return fail("model_not_found", `${target.upstreamModelId} (${section.length} seções)`);
  const tab = googleTabs(section[0]!.body).get(target.tier);
  if (tab === undefined) return fail("modality_not_found", target.tier);
  const rows = googleTableRows(tab);
  const paid = rows[0]?.indexOf(GOOGLE_PAID_HEADER) ?? -1;
  if (rows[0]?.[0] !== "Feature" || paid < 1)
    return fail("unit_mismatch", (rows[0] ?? []).join(" / "));
  const rates: ObservedRate[] = [];
  for (const category of TOKEN_RATE_CATEGORIES) {
    const label = target.rows[category];
    if (!label) continue;
    const matches = rows.slice(1).filter((r) => r[0] === label);
    if (matches.length !== 1 || matches[0]![paid] === undefined)
      return fail("category_missing", label);
    const statements = googleStatements(matches[0]![paid]!);
    if (typeof statements === "string") return fail("unparseable_price", `${label}: ${statements}`);
    if (statements.length === 0) return fail("unparseable_price", `${label}: sem preço`);
    for (const s of statements) rates.push({ rateCategory: category, ...s });
  }
  return { ok: true, rates };
}

function sectionBody(md: string, heading: string, level: 2 | 3): string | null {
  const lines = md.split("\n");
  const start = lines.findIndex((l) => l.trim() === `${"#".repeat(level)} ${heading}`);
  if (start < 0) return null;
  const stop = new RegExp(`^#{1,${level}} `);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => stop.test(l));
  return (end < 0 ? rest : rest.slice(0, end)).join("\n");
}

const pipeCells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());

export function observeOpenAiTarget(md: string, target: PriceTarget): TargetObservation {
  const ids = [...md.matchAll(/^Model ID: `([^`]+)`\s*$/gm)].map((m) => m[1]);
  if (ids.length !== 1 || ids[0] !== target.upstreamModelId)
    return fail(
      "model_not_found",
      `${target.upstreamModelId} (lido: ${ids.join(", ") || "nenhum"})`,
    );
  const pricing = sectionBody(md, "Pricing", 2);
  const tier = pricing === null ? null : sectionBody(pricing, target.tier, 3);
  if (tier === null) return fail("modality_not_found", target.tier);
  const table = tier
    .split("\n")
    .filter((l) => l.trim().startsWith("|"))
    .map(pipeCells);
  if (table.length < 3 || table[0]!.join("|") !== "Metric|Price|Unit")
    return fail("unit_mismatch", (table[0] ?? []).join(" / "));
  const rates: ObservedRate[] = [];
  for (const category of TOKEN_RATE_CATEGORIES) {
    const label = target.rows[category];
    if (!label) continue;
    const matches = table.slice(2).filter((r) => r[0] === label);
    if (matches.length !== 1) return fail("category_missing", label);
    const [, rawPrice, unit] = matches[0]!;
    if (unit !== "1M tokens") return fail("unit_mismatch", `${label}: ${unit ?? ""}`);
    const m = RE_PLAIN.exec(rawPrice ?? "");
    const price = m ? normalizeDecimal(m[1]!) : null;
    if (!price) return fail("unparseable_price", `${label}: ${rawPrice ?? ""}`);
    rates.push({ rateCategory: category, price, validFrom: null, validTo: null });
  }
  return { ok: true, rates };
}

export function observeTarget(
  adapter: SourceAdapter,
  md: string,
  target: PriceTarget,
): TargetObservation {
  return adapter === "google_pricing_markdown"
    ? observeGoogleTarget(md, target)
    : observeOpenAiTarget(md, target);
}

// ───────────────────────── inventário (novos modelos e modalidades) ─────────────────────────

export interface SourceInventory {
  models: { id: string; tiers: string[] }[];
}

export function inventoryOf(adapter: SourceAdapter, md: string): SourceInventory {
  if (adapter === "google_pricing_markdown")
    return {
      models: googleSections(md).map((s) => ({ id: s.id, tiers: [...googleTabs(s.body).keys()] })),
    };
  const pricing = sectionBody(md, "Pricing", 2) ?? "";
  const tiers = [...pricing.matchAll(/^### (.+)$/gm)].map((m) => m[1]!.trim());
  return {
    models: [...md.matchAll(/^Model ID: `([^`]+)`\s*$/gm)].map((m) => ({ id: m[1]!, tiers })),
  };
}

export interface InventoryDiff {
  newModels: string[];
  removedModels: string[];
  /** "modelo:modalidade" que apareceu num modelo já conhecido. */
  newModalities: string[];
}

/** Compara com o inventário da consulta anterior. Sem anterior, a consulta atual é só a linha de base. */
export function diffInventory(
  previous: SourceInventory | null,
  current: SourceInventory,
): InventoryDiff {
  if (!previous) return { newModels: [], removedModels: [], newModalities: [] };
  const before = new Map(previous.models.map((m) => [m.id, new Set(m.tiers)]));
  const now = new Set(current.models.map((m) => m.id));
  return {
    newModels: current.models.filter((m) => !before.has(m.id)).map((m) => m.id),
    removedModels: previous.models.filter((m) => !now.has(m.id)).map((m) => m.id),
    newModalities: current.models.flatMap((m) =>
      before.has(m.id)
        ? m.tiers.filter((t) => !before.get(m.id)!.has(t)).map((t) => `${m.id}:${t}`)
        : [],
    ),
  };
}

// ───────────────────────── comparação com o catálogo ─────────────────────────

export type RateOutcome =
  | { kind: "confirmed"; rateCategory: RateCategory; versionKey: string }
  | {
      kind: "proposed";
      rateCategory: RateCategory;
      reason: "price_changed" | "new_validity";
      version: PriceVersion;
      replaces: string | null;
    }
  | { kind: "awaiting_validation"; rateCategory: RateCategory; versionKey: string }
  | { kind: "previously_rejected"; rateCategory: RateCategory; versionKey: string };

export type TargetPlan =
  { ok: true; outcomes: RateOutcome[] } | { ok: false; reason: ObservationFailure; detail: string };

// Compara a leitura de um modelo com o catálogo. Preço igual ao vigente (ou ao já agendado) = confirmado. Diferença =
// versão NOVA proposta: validada só com `autoApply`, senão pendente de validação (não entra em cálculo).
export function planTarget(
  catalog: readonly PriceVersion[],
  source: PriceSource,
  target: PriceTarget,
  observed: readonly ObservedRate[],
  now: Date,
  autoApply: boolean,
): TargetPlan {
  const nowMs = now.getTime();
  const nowIso = canonicalIso(nowMs);
  const mine = catalog.filter(
    (v) => v.modelId === target.modelId && v.modality === target.modality,
  );
  const outcomes: RateOutcome[] = [];
  for (const category of TOKEN_RATE_CATEGORIES) {
    if (!target.rows[category]) continue;
    // frase cujo fim de vigência já passou não vale mais; "starting" já iniciado passa a ser o preço corrente
    const live = observed.filter(
      (r) => r.rateCategory === category && !(r.validTo && Date.parse(r.validTo) <= nowMs),
    );
    const current = live.filter((r) => !r.validFrom || Date.parse(r.validFrom) <= nowMs);
    const future = live.filter((r) => r.validFrom && Date.parse(r.validFrom) > nowMs);
    if (current.length !== 1)
      return {
        ok: false,
        reason: "ambiguous_price",
        detail: `${category}: ${current.length} preços correntes`,
      };
    if (new Set(future.map((r) => r.validFrom)).size !== future.length)
      return {
        ok: false,
        reason: "ambiguous_price",
        detail: `${category}: vigência futura repetida`,
      };

    const propose = (
      r: ObservedRate,
      validFrom: string,
      reason: "price_changed" | "new_validity",
      replaces: PriceVersion | null,
    ): RateOutcome => {
      const priors = mine.filter(
        (v) =>
          v.status !== "validated" &&
          v.rateCategory === category &&
          v.price === r.price &&
          (reason === "new_validity"
            ? v.validFrom === validFrom
            : Date.parse(v.validFrom) > Date.parse(replaces?.validFrom ?? "1970-01-01T00:00:00Z")),
      );
      // recusada pesa mais que pendente: a linha pendente continua na tabela (imutável) depois de decidida
      const prior = priors.find((v) => v.status === "rejected") ?? priors[0];
      if (prior)
        return {
          kind: prior.status === "rejected" ? "previously_rejected" : "awaiting_validation",
          rateCategory: category,
          versionKey: prior.key,
        };
      const base = {
        modelId: target.modelId,
        modality: target.modality,
        rateCategory: category,
        validFrom,
        price: r.price,
      };
      const version: PriceVersion = {
        ...base,
        key: priceVersionKey(base),
        billingProvider: BILLING_PROVIDER,
        upstreamProvider: source.upstreamProvider,
        upstreamModelId: target.upstreamModelId,
        modelVersion: null,
        unit: "per_1m_tokens",
        currency: "USD",
        publishedAt: null,
        validTo: r.validTo,
        sourceUrl: source.url,
        sourceCheckedAt: nowIso,
        basis: "upstream_list_price",
        status: autoApply ? "validated" : "pending_validation",
        catalogVersion: `sync-${nowIso.slice(0, 10)}`,
        origin: "sync",
        note:
          reason === "price_changed"
            ? "Preço corrente diferente do catálogo, detectado na consulta automática."
            : "Vigência futura anunciada pela fonte, detectada na consulta automática.",
      };
      return {
        kind: "proposed",
        rateCategory: category,
        reason,
        version,
        replaces: replaces?.key ?? null,
      };
    };

    const vigente = resolveRate(mine, target.modelId, category, now);
    outcomes.push(
      vigente && vigente.price === current[0]!.price
        ? { kind: "confirmed", rateCategory: category, versionKey: vigente.key }
        : propose(current[0]!, nowIso, "price_changed", vigente),
    );
    for (const r of future) {
      const scheduled = resolveRate(
        mine.filter((v) => v.validFrom === r.validFrom),
        target.modelId,
        category,
        new Date(r.validFrom!),
      );
      outcomes.push(
        scheduled && scheduled.price === r.price
          ? { kind: "confirmed", rateCategory: category, versionKey: scheduled.key }
          : propose(r, r.validFrom!, "new_validity", scheduled),
      );
    }
  }
  return { ok: true, outcomes };
}

// ───────────────────────── defasagem ─────────────────────────

/** Duas consultas diárias seguidas sem sucesso = catálogo defasado. */
export const PRICE_STALE_AFTER_HOURS = 48;

export function evaluateStaleness(
  lastOkAt: string | null,
  now: Date,
): { stale: boolean; hoursSinceOk: number | null } {
  const last = lastOkAt ? Date.parse(lastOkAt) : NaN;
  if (Number.isNaN(last)) return { stale: true, hoursSinceOk: null };
  const hours = Math.max(0, (now.getTime() - last) / 3_600_000);
  return { stale: hours > PRICE_STALE_AFTER_HOURS, hoursSinceOk: Math.round(hours * 10) / 10 };
}

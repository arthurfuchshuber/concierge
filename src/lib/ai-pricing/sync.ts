// CONSULTA ÀS FONTES OFICIAIS DE PREÇO — parte PURA (sem rede nem banco). Etapa Financeira 1.
//
// Nenhum dos dois provedores publica API de preços; ambos publicam a página oficial em MARKDOWN (formato próprio
// para leitura por máquina), que é o que se consulta aqui:
//  - Google:  https://aistudio.google.com/docs/pricing.md  (seção por modelo, abas por modalidade; leiaute Markdoc ou HTML)
//  - OpenAI:  https://developers.openai.com/api/docs/models/<modelo>.md  (tabela "Text tokens")
//
// A leitura é ESTRITA: modelo pelo identificador exato, modalidade pelo nome exato, unidade e moeda conferidas no
// cabeçalho, todas as categorias esperadas presentes e cada preço um decimal positivo. Qualquer desvio é falha da
// leitura inteira daquele modelo (nada de atualização parcial, nada de valor presumido). Uma leitura que falha não
// altera o catálogo: o último preço conferido continua valendo.
//
// Quem executa é `scripts/ai-prices-sync.ts` (GitHub Actions, sem credencial de produção): o resultado é só uma
// PROPOSTA revisável (entradas novas do catálogo + migration), nunca uma escrita no banco.

import {
  RATE_CATEGORIES,
  PRICE_ROUTE_LOVABLE_GATEWAY,
  canonicalIso,
  GOOGLE_PRICING_SOURCE_URL,
  GOOGLE_STANDARD_MODALITY,
  OPENAI_ASTRA_SOURCE_URL,
  OPENAI_TEXT_MODALITY,
  OPENAI_IMAGE_SOURCE_URL,
  OPENAI_IMAGE_MODALITY,
  buildPriceVersion,
  normalizeDecimal,
  priceSlot,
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
        modelId: "google/gemini-helium",
        upstreamModelId: "gemini-helium",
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
  {
    id: "openai-model-gpt-image-2-5-sunburst",
    upstreamProvider: "openai",
    url: OPENAI_IMAGE_SOURCE_URL,
    adapter: "openai_model_markdown",
    allowedHosts: ["developers.openai.com"],
    targets: [
      {
        modelId: "openai/gpt-image-2.5-sunburst",
        upstreamModelId: "gpt-image-2.5-sunburst",
        modality: OPENAI_IMAGE_MODALITY,
        tier: "Image tokens",
        rows: { input: "Input", cache_read: "Cached input", output: "Output" },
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

/** Aviso fixo dos modelos Gemini 4 na célula de cache: não traz preço nem vigência. Só a frase exata é ignorada. */
const GOOGLE_IMPLICIT_CACHE_NOTE = "Implicit caching only (explicit caching is not supported).";

type Statement = Omit<ObservedRate, "rateCategory">;

/** Lê as frases de preço de uma célula do Google. Frase de armazenamento de cache é outra grandeza e fica de fora. */
function googleStatements(cell: string): Statement[] | string {
  const out: Statement[] = [];
  for (const line of cell
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)) {
    if (line.includes("(storage price)") || line === GOOGLE_IMPLICIT_CACHE_NOTE) continue;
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

// A página do Google já teve dois leiautes, e os dois são aceitos (M4.P5, 17/12/2026):
//  - Markdoc (até 14/12): `## Título {% id="x" %}`, abas `{% tab title="T" %}` e tabela em lista `{% table %}`;
//  - HTML (desde 15/12): `## Título {#x}`, o nome da aba numa linha solta logo antes de cada `<table>`, e a tabela
//    em HTML (`<tr>` com células `<th>`/`<td>`).
// A leitura continua estrita: o que não se encaixa em nenhum dos dois vira falha, nunca preço presumido.

function googleSections(md: string): GoogleSection[] {
  const heads = [...md.matchAll(/^## .*$/gm)];
  const out: GoogleSection[] = [];
  heads.forEach((h, i) => {
    const id = /(?:\{% id="([^"]+)" %\}|\{#([^}\s]+)\})\s*$/.exec(h[0]);
    if (!id) return;
    const start = h.index! + h[0].length;
    out.push({
      id: (id[1] ?? id[2])!,
      body: md.slice(start, i + 1 < heads.length ? heads[i + 1]!.index : md.length),
    });
  });
  return out;
}

function googleTabs(body: string): Map<string, string> {
  const tabs = new Map<string, string>();
  if (body.includes("{% tab title=")) {
    for (const m of body.matchAll(/\{% tab title="([^"]+)" %\}([\s\S]*?)\{% \/tab %\}/g))
      if (!tabs.has(m[1]!)) tabs.set(m[1]!, m[2]!);
    return tabs;
  }
  let prev = 0;
  for (const m of body.matchAll(/<table>[\s\S]*?<\/table>/g)) {
    const before = body.slice(prev, m.index).split("\n").map((l) => l.trim()).filter(Boolean);
    prev = m.index! + m[0].length;
    const title = before[before.length - 1];
    if (!title || title.includes("<") || title.includes("{%")) continue;
    if (!tabs.has(title)) tabs.set(title, m[0]);
  }
  return tabs;
}

const decodeHtml = (t: string) =>
  t
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");

/** Célula HTML: sem nota sobrescrita nem marcação; uma linha por linha não vazia do texto. */
function htmlCell(inner: string): string {
  const text = decodeHtml(inner.replace(/<sup>[\s\S]*?<\/sup>/g, "").replace(/<[^>]+>/g, ""));
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * Tabela do Google em um dos dois leiautes. Markdoc: linhas separadas por `---`, cada célula começa com `* ` e pode
 * continuar nas linhas seguintes. HTML: cada `<tr>` é uma linha e cada `<th>`/`<td>` uma célula.
 */
function googleTableRows(tab: string): string[][] {
  const table = /\{% table %\}([\s\S]*?)\{% \/table %\}/.exec(tab);
  if (!table) {
    const html = /<table>([\s\S]*?)<\/table>/.exec(tab);
    if (!html) return [];
    return [...html[1]!.matchAll(/<tr>([\s\S]*?)<\/tr>/g)]
      .map((tr) => [...tr[1]!.matchAll(/<(th|td)>([\s\S]*?)<\/\1>/g)].map((c) => htmlCell(c[2]!)))
      .filter((cells) => cells.length > 0);
  }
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
  for (const category of RATE_CATEGORIES) {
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
  for (const category of RATE_CATEGORIES) {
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

// ───────────────────────── comparação com o catálogo ─────────────────────────

export interface TargetPlanOk {
  ok: true;
  /** Chaves das versões do catálogo que a fonte confirmou. */
  confirmed: string[];
  /** Versões NOVAS a acrescentar (o catálogo existente nunca é alterado). */
  additions: PriceVersion[];
  /** Situações que exigem revisão humana e não geram alteração automática. */
  divergences: string[];
}
export type TargetPlan = TargetPlanOk | { ok: false; reason: ObservationFailure; detail: string };

const SYNC_NOTE = {
  changed:
    "Preço corrente diferente do catálogo, detectado na consulta automática à fonte oficial.",
  scheduled: "Vigência futura anunciada pela fonte oficial, detectada na consulta automática.",
  corrected:
    "A fonte oficial alterou o preço anunciado para esta vigência; revisão da versão anterior.",
} as const;

// Compara a leitura de UM modelo com o catálogo. Tudo ou nada por modelo: qualquer ambiguidade invalida a leitura
// inteira e nada é proposto. Preço e fim de vigência iguais aos do catálogo = confirmado. Diferença = versão nova:
//  - preço corrente diferente ⇒ versão com vigência a partir de agora;
//  - vigência futura anunciada e ausente do catálogo ⇒ versão com a vigência anunciada;
//  - vigência futura já catalogada com outro preço ⇒ REVISÃO seguinte da mesma vigência, vinculada à anterior.
// Vigência futura que está no catálogo e sumiu da fonte NÃO é desfeita sozinha: vira divergência para revisão.
export function planTarget(
  catalog: readonly PriceVersion[],
  source: PriceSource,
  target: PriceTarget,
  observed: readonly ObservedRate[],
  nowMs: number,
  catalogVersion: string,
): TargetPlan {
  const nowIso = canonicalIso(nowMs);
  const mine = catalog.filter(
    (v) =>
      v.route === PRICE_ROUTE_LOVABLE_GATEWAY &&
      v.modelId === target.modelId &&
      v.modality === target.modality,
  );
  const latestOfSlot = (category: RateCategory, validFrom: string): PriceVersion | null =>
    mine
      .filter((v) => v.rateCategory === category && v.validFrom === validFrom)
      .sort((a, b) => b.revision - a.revision)[0] ?? null;
  const inForce = (category: RateCategory): PriceVersion | null => {
    const started = [
      ...new Set(
        mine
          .filter((v) => v.rateCategory === category && v.validFrom <= nowIso)
          .map((v) => v.validFrom),
      ),
    ].sort();
    const from = started[started.length - 1];
    const v = from ? latestOfSlot(category, from) : null;
    return v && (v.validTo === null || nowIso < v.validTo) ? v : null;
  };
  const plan: TargetPlanOk = { ok: true, confirmed: [], additions: [], divergences: [] };
  const add = (
    category: RateCategory,
    r: ObservedRate,
    validFrom: string,
    previous: PriceVersion | null,
    note: string,
  ): boolean => {
    const v = buildPriceVersion({
      route: PRICE_ROUTE_LOVABLE_GATEWAY,
      upstreamProvider: source.upstreamProvider,
      modelId: target.modelId,
      upstreamModelId: target.upstreamModelId,
      modality: target.modality,
      rateCategory: category,
      price: r.price,
      validFrom,
      validTo: r.validTo,
      revision: previous ? previous.revision + 1 : 1,
      supersedes: previous ? previous.key : null,
      sourceUrl: source.url,
      sourceCheckedAt: nowIso,
      catalogVersion,
      origin: "sync",
      note,
    });
    if (v) plan.additions.push(v);
    return v !== null;
  };
  for (const category of RATE_CATEGORIES) {
    if (!target.rows[category]) continue;
    // frase cujo fim de vigência já passou não vale mais; "starting" já iniciado passa a ser o preço corrente
    const live = observed.filter(
      (r) => r.rateCategory === category && !(r.validTo && r.validTo <= nowIso),
    );
    const current = live.filter((r) => !r.validFrom || r.validFrom <= nowIso);
    const future = live.filter((r) => r.validFrom && r.validFrom > nowIso);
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
    const now = current[0]!;
    const vigente = inForce(category);
    if (vigente && vigente.price === now.price && vigente.validTo === now.validTo)
      plan.confirmed.push(vigente.key);
    else if (!add(category, now, nowIso, null, SYNC_NOTE.changed))
      return { ok: false, reason: "unparseable_price", detail: `${category}: ${now.price}` };
    for (const r of future) {
      const scheduled = latestOfSlot(category, r.validFrom!);
      if (scheduled && scheduled.price === r.price && scheduled.validTo === r.validTo)
        plan.confirmed.push(scheduled.key);
      else if (
        !add(
          category,
          r,
          r.validFrom!,
          scheduled,
          scheduled ? SYNC_NOTE.corrected : SYNC_NOTE.scheduled,
        )
      )
        return { ok: false, reason: "unparseable_price", detail: `${category}: ${r.price}` };
    }
    const announced = new Set(future.map((r) => r.validFrom));
    for (const slot of new Set(
      mine
        .filter((v) => v.rateCategory === category && v.validFrom > nowIso)
        .map((v) => priceSlot(v)),
    )) {
      const from = slot.split("|")[4]!;
      if (!announced.has(from))
        plan.divergences.push(
          `${target.modelId} ${category}: vigência de ${from} está no catálogo e não aparece mais na fonte`,
        );
    }
  }
  return plan;
}

// ───────────────────────── proposta revisável (catálogo + migration) ─────────────────────────

const ENTRY_FIELDS = [
  "route",
  "upstreamProvider",
  "modelId",
  "upstreamModelId",
  "modality",
  "rateCategory",
  "price",
  "validFrom",
  "validTo",
  "revision",
  "supersedes",
  "sourceUrl",
  "sourceCheckedAt",
  "catalogVersion",
  "origin",
  "note",
] as const;

/** Linha de `price-catalog.ts` para uma versão (JSON de uma linha, campos em ordem fixa). */
export function catalogEntryLine(v: PriceVersion): string {
  const entry: Record<string, unknown> = {};
  for (const f of ENTRY_FIELDS) entry[f] = v[f];
  return `  ${JSON.stringify(entry)},`;
}

const q = (s: string | null) => (s === null ? "null" : `'${s.replace(/'/g, "''")}'`);

/** Tupla SQL de uma versão, na ordem de colunas de `PRICE_VERSION_SQL_COLUMNS`. */
export function priceVersionSqlRow(v: PriceVersion): string {
  return `  (${[
    q(v.key),
    q(v.route),
    q(v.upstreamProvider),
    q(v.modelId),
    q(v.upstreamModelId),
    q(v.modality),
    q(v.rateCategory),
    v.price,
    q(v.validFrom),
    q(v.validTo),
    String(v.revision),
    q(v.supersedes),
    q(v.sourceUrl),
    q(v.sourceCheckedAt),
    q(v.catalogVersion),
    q(v.origin),
    q(v.note),
  ].join(", ")})`;
}

export const PRICE_VERSION_SQL_COLUMNS =
  "version_key, route, upstream_provider, model_id, upstream_model_id, modality, rate_category, price, valid_from, valid_to, revision, supersedes_key, source_url, source_checked_at, catalog_version, origin, note";

/** Bloco de carga de uma migration: é o que o teste confere contra `price-catalog.ts`. */
export function catalogSeedBlock(versions: readonly PriceVersion[]): string {
  return [
    "-- catalog:begin",
    `insert into public.ai_price_versions (${PRICE_VERSION_SQL_COLUMNS}) values`,
    `${versions.map(priceVersionSqlRow).join(",\n")}`,
    "on conflict (version_key) do nothing;",
    "-- catalog:end",
  ].join("\n");
}

/** Migration que acrescenta versões novas ao espelho do catálogo no banco. */
export function additionsMigrationSql(
  versions: readonly PriceVersion[],
  catalogVersion: string,
): string {
  return [
    `-- Catálogo de preços de IA ${catalogVersion}: versões novas detectadas na consulta às fontes oficiais.`,
    "-- Só acrescenta linhas; nenhuma versão existente é alterada (a tabela é somente de acréscimo).",
    "begin;",
    catalogSeedBlock(versions),
    "commit;",
    "",
  ].join("\n");
}

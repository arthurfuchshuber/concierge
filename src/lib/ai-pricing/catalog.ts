// CATÁLOGO DE PREÇOS DE IA — Etapa Financeira 1. Módulo PURO (sem banco, rede ou LLM).
//
// Identidade de um preço: ROTA (quem atende e cobra a chamada) + MODELO + MODALIDADE (tabela/serviço do provedor) +
// CATEGORIA (entrada, saída, cache) + INÍCIO DA VIGÊNCIA + REVISÃO. Não existem duas versões com a mesma identidade.
//
// Regras:
//  - cada versão é IMUTÁVEL. Preço novo = versão nova com vigência própria. Correção de um valor já publicado = mesma
//    identidade com `revision` seguinte e `supersedes` apontando a versão corrigida (a anterior continua no histórico);
//  - a versão aplicável num instante é a de MAIOR início de vigência que já começou; se ela tem fim (`validTo`) e o
//    instante já passou dele, NÃO HÁ preço (nunca se usa preço vencido nem futuro);
//  - sem preço aplicável, modelo desconhecido ou modalidade ambígua, a resolução FALHA com o motivo (nunca zero, nunca
//    presumido). Quem chama decide o que fazer com a falha; os gateways recusam a chamada;
//  - preço é decimal em texto e o custo é calculado em inteiros (pico-dólares), sem ponto flutuante.
//
// NATUREZA DOS VALORES: quem cobra o ConciergeIA é o gateway do Lovable, em créditos, e o Lovable não publica tarifa
// por token. As tarifas são o PREÇO DE TABELA OFICIAL DO PROVEDOR DE ORIGEM (`basis`) na modalidade indicada. Custo
// calculado com elas é custo técnico, NÃO cobrança confirmada.
//
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel e gera embedding.)

import { PRICE_CATALOG_ENTRIES, PRICE_CATALOG_VERSION } from "./price-catalog";

export const RATE_CATEGORIES = ["input", "output", "cache_read", "cache_write"] as const;
export type RateCategory = (typeof RATE_CATEGORIES)[number];

export const PRICE_ROUTE_LOVABLE_GATEWAY = "lovable-gateway";
export const GOOGLE_PRICING_SOURCE_URL = "https://aistudio.google.com/docs/pricing.md";
export const OPENAI_ASTRA_SOURCE_URL =
  "https://developers.openai.com/api/docs/models/gpt-6-astra.md";
export const GOOGLE_STANDARD_MODALITY = "gemini-developer-api:paid:standard";
export const OPENAI_TEXT_MODALITY = "openai-api:standard:text-tokens";
export const OPENAI_IMAGE_MODALITY = "openai-api:standard:image-tokens";
export const OPENAI_IMAGE_SOURCE_URL =
  "https://developers.openai.com/api/docs/models/gpt-image-2.5-sunburst.md";

export interface PriceVersion {
  /** Chave estável: rota|modelo|modalidade|categoria|início da vigência|rN. */
  key: string;
  /** Quem atende e cobra a chamada. */
  route: string;
  /** Dono do modelo e da tabela oficial usada como referência. */
  upstreamProvider: string;
  /** Identificador do modelo NA ROTA (o que vai no pedido). */
  modelId: string;
  upstreamModelId: string;
  /** Tabela/serviço do provedor a que a tarifa se refere (modalidades nunca se misturam). */
  modality: string;
  rateCategory: RateCategory;
  unit: "per_1m_tokens";
  currency: "USD";
  /** Decimal em texto, forma canônica de `normalizeDecimal`, no máximo 6 casas. */
  price: string;
  /** Início da vigência (ISO 8601, UTC). */
  validFrom: string;
  /** Fim da vigência (exclusivo) quando a fonte informa. Sem fim, vale até a versão seguinte. */
  validTo: string | null;
  revision: number;
  /** Chave da versão que esta substitui (obrigatória quando `revision` > 1). */
  supersedes: string | null;
  sourceUrl: string;
  sourceCheckedAt: string;
  basis: "upstream_list_price";
  /** Versão do catálogo que introduziu esta entrada. */
  catalogVersion: string;
  origin: "seed" | "sync" | "manual";
  note: string | null;
}

const DECIMAL = /^\d+(?:\.\d+)?$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const SLUG = /^[a-z0-9][a-z0-9._:/-]{0,95}$/;
const CATALOG_VERSION = /^\d{4}-\d{2}-\d{2}\.\d+$/;
export const PRICE_MAX_DECIMALS = 6;

/** Instante na forma canônica do catálogo (UTC, segundos, sufixo Z). Datas são comparadas como texto nessa forma. */
export function canonicalIso(ms: number): string {
  return new Date(Math.floor(ms / 1000) * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** Forma canônica de um decimal positivo ("1.50" → "1.5", "010" → "10"). `null` se não for decimal > 0. */
export function normalizeDecimal(raw: string): string | null {
  const s = raw.trim();
  if (!DECIMAL.test(s)) return null;
  const [int, frac = ""] = s.split(".");
  const i = int!.replace(/^0+(?=\d)/, "");
  const f = frac.replace(/0+$/, "");
  const out = f ? `${i}.${f}` : i;
  return /[1-9]/.test(out) ? out : null;
}

export function priceVersionKey(
  p: Pick<
    PriceVersion,
    "route" | "modelId" | "modality" | "rateCategory" | "validFrom" | "revision"
  >,
): string {
  return [p.route, p.modelId, p.modality, p.rateCategory, p.validFrom, `r${p.revision}`].join("|");
}

/** Identidade sem a revisão: as revisões de um mesmo preço compartilham este valor. */
export function priceSlot(
  p: Pick<PriceVersion, "route" | "modelId" | "modality" | "rateCategory" | "validFrom">,
): string {
  return [p.route, p.modelId, p.modality, p.rateCategory, p.validFrom].join("|");
}

export type PriceVersionInput = Omit<PriceVersion, "key" | "unit" | "currency" | "basis">;

/** Monta a versão a partir dos campos de dado; `null` se algum campo estiver fora da forma exigida. */
export function buildPriceVersion(raw: Readonly<Record<string, unknown>>): PriceVersion | null {
  const s = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : null);
  const route = s("route");
  const modelId = s("modelId");
  const modality = s("modality");
  const rateCategory = s("rateCategory");
  const price = s("price");
  const validFrom = s("validFrom");
  const validTo = raw["validTo"] === null ? null : s("validTo");
  const revision = raw["revision"];
  const supersedes = raw["supersedes"] === null ? null : s("supersedes");
  const origin = s("origin");
  const note = raw["note"] === null ? null : s("note");
  const upstreamProvider = s("upstreamProvider");
  const upstreamModelId = s("upstreamModelId");
  const sourceUrl = s("sourceUrl");
  const sourceCheckedAt = s("sourceCheckedAt");
  const catalogVersion = s("catalogVersion");
  if (
    !route ||
    !modelId ||
    !modality ||
    !price ||
    !validFrom ||
    !upstreamProvider ||
    !upstreamModelId ||
    !sourceUrl ||
    !sourceCheckedAt ||
    !catalogVersion ||
    typeof revision !== "number" ||
    !(RATE_CATEGORIES as readonly string[]).includes(rateCategory ?? "") ||
    !["seed", "sync", "manual"].includes(origin ?? "") ||
    (raw["validTo"] !== null && validTo === null) ||
    (raw["supersedes"] !== null && supersedes === null) ||
    (raw["note"] !== null && note === null)
  )
    return null;
  const v: PriceVersion = {
    key: "",
    route,
    upstreamProvider,
    modelId,
    upstreamModelId,
    modality,
    rateCategory: rateCategory as RateCategory,
    unit: "per_1m_tokens",
    currency: "USD",
    price,
    validFrom,
    validTo,
    revision,
    supersedes,
    sourceUrl,
    sourceCheckedAt,
    basis: "upstream_list_price",
    catalogVersion,
    origin: origin as PriceVersion["origin"],
    note,
  };
  v.key = priceVersionKey(v);
  return isWellFormedPriceVersion(v) ? Object.freeze(v) : null;
}

export function isWellFormedPriceVersion(v: PriceVersion): boolean {
  const frac = v.price.split(".")[1] ?? "";
  return (
    v.key === priceVersionKey(v) &&
    [v.route, v.upstreamProvider, v.modelId, v.upstreamModelId, v.modality].every((x) =>
      SLUG.test(x),
    ) &&
    (RATE_CATEGORIES as readonly string[]).includes(v.rateCategory) &&
    v.unit === "per_1m_tokens" &&
    v.currency === "USD" &&
    normalizeDecimal(v.price) === v.price &&
    frac.length <= PRICE_MAX_DECIMALS &&
    ISO_UTC.test(v.validFrom) &&
    (v.validTo === null || (ISO_UTC.test(v.validTo) && v.validTo > v.validFrom)) &&
    Number.isInteger(v.revision) &&
    v.revision >= 1 &&
    (v.revision === 1 ? v.supersedes === null : typeof v.supersedes === "string") &&
    /^https:\/\/[a-z0-9.-]+\//.test(v.sourceUrl) &&
    ISO_UTC.test(v.sourceCheckedAt) &&
    v.basis === "upstream_list_price" &&
    CATALOG_VERSION.test(v.catalogVersion) &&
    (v.note === null || (v.note.length > 0 && v.note.length <= 300))
  );
}

/** Problemas de integridade do conjunto (lista vazia = íntegro). Roda no carregamento e nos testes. */
export function catalogProblems(versions: readonly PriceVersion[]): string[] {
  const problems: string[] = [];
  const byKey = new Map<string, PriceVersion>();
  for (const v of versions) {
    if (!isWellFormedPriceVersion(v)) problems.push(`malformada: ${v.key}`);
    if (byKey.has(v.key)) problems.push(`chave repetida: ${v.key}`);
    byKey.set(v.key, v);
  }
  const slots = new Map<string, PriceVersion[]>();
  for (const v of versions) slots.set(priceSlot(v), [...(slots.get(priceSlot(v)) ?? []), v]);
  for (const [slot, list] of slots) {
    const ordered = [...list].sort((a, b) => a.revision - b.revision);
    ordered.forEach((v, i) => {
      if (v.revision !== i + 1) problems.push(`revisão fora de sequência: ${slot}`);
      if (i > 0 && v.supersedes !== ordered[i - 1]!.key)
        problems.push(`revisão sem vínculo com a anterior: ${v.key}`);
    });
  }
  return problems;
}

/** Só a revisão mais recente de cada identidade participa da resolução. */
function currentRevisions(versions: readonly PriceVersion[]): PriceVersion[] {
  const latest = new Map<string, PriceVersion>();
  for (const v of versions) {
    const slot = priceSlot(v);
    const cur = latest.get(slot);
    if (!cur || v.revision > cur.revision) latest.set(slot, v);
  }
  return [...latest.values()];
}

export interface AppliedRate {
  key: string;
  price: string;
  validFrom: string;
  validTo: string | null;
}

export interface ModelRates {
  route: string;
  modelId: string;
  upstreamProvider: string;
  modality: string;
  input: AppliedRate | null;
  output: AppliedRate | null;
  cacheRead: AppliedRate | null;
  cacheWrite: AppliedRate | null;
}

export type RatesFailure = "unknown_model" | "ambiguous_modality" | "no_price_in_force";
export type RatesResult = { ok: true; rates: ModelRates } | { ok: false; reason: RatesFailure };

export interface RatesLookup {
  route: string;
  modelId: string;
  /** Obrigatória quando o modelo tem mais de uma modalidade na rota. */
  modality?: string;
  /** Instante da chamada (ms). */
  at: number;
}

/** Tarifas aplicáveis a uma chamada. Falha fechada: ver as regras no topo do arquivo. */
export function resolveModelRates(
  versions: readonly PriceVersion[],
  lookup: RatesLookup,
): RatesResult {
  const mine = currentRevisions(versions).filter(
    (v) => v.route === lookup.route && v.modelId === lookup.modelId,
  );
  if (mine.length === 0) return { ok: false, reason: "unknown_model" };
  const modalities = [...new Set(mine.map((v) => v.modality))];
  const modality = lookup.modality ?? (modalities.length === 1 ? modalities[0]! : null);
  if (modality === null) return { ok: false, reason: "ambiguous_modality" };
  const at = canonicalIso(lookup.at);
  const rate = (category: RateCategory): AppliedRate | null => {
    const started = mine
      .filter((v) => v.modality === modality && v.rateCategory === category && v.validFrom <= at)
      .sort((a, b) => (a.validFrom < b.validFrom ? 1 : -1))[0];
    if (!started || (started.validTo !== null && at >= started.validTo)) return null;
    return {
      key: started.key,
      price: started.price,
      validFrom: started.validFrom,
      validTo: started.validTo,
    };
  };
  const rates: ModelRates = {
    route: lookup.route,
    modelId: lookup.modelId,
    upstreamProvider: mine[0]!.upstreamProvider,
    modality,
    input: rate("input"),
    output: rate("output"),
    cacheRead: rate("cache_read"),
    cacheWrite: rate("cache_write"),
  };
  // Entrada é a categoria que toda chamada consome: sem ela não há preço em vigor para o modelo.
  if (!rates.input) return { ok: false, reason: "no_price_in_force" };
  return { ok: true, rates };
}

export interface TokenUsageForCost {
  /** Total de tokens de entrada (inclui os lidos do cache). */
  inputTokens: number;
  /** Total de tokens de saída (inclui raciocínio). */
  outputTokens: number;
  /** Parte da entrada lida do cache, quando o provedor informa. */
  cachedInputTokens?: number;
}

const PICO_PER_USD = 1_000_000_000_000n;
const priceMicros = (price: string): bigint => {
  const [int, frac = ""] = price.split(".");
  return BigInt(int!) * 1_000_000n + BigInt(frac.padEnd(PRICE_MAX_DECIMALS, "0"));
};
const tokens = (n: number): bigint | null => (Number.isInteger(n) && n >= 0 ? BigInt(n) : null);

// Custo técnico em PICO-DÓLARES (1e-12 USD), exato: tokens × preço por 1M, com o preço em micro-dólares.
// `null` quando o uso é inválido ou quando há consumo numa categoria sem preço em vigor (nunca custo parcial).
// Entrada lida do cache usa a tarifa de leitura de cache; sem essa tarifa, é cobrada como entrada comum.
export function costPicoUsd(rates: ModelRates, usage: TokenUsageForCost): bigint | null {
  const input = tokens(usage.inputTokens);
  const output = tokens(usage.outputTokens);
  const cached = tokens(usage.cachedInputTokens ?? 0);
  if (input === null || output === null || cached === null || cached > input || !rates.input)
    return null;
  if (output > 0n && !rates.output) return null;
  const cacheRate = rates.cacheRead ?? rates.input;
  return (
    (input - cached) * priceMicros(rates.input.price) +
    cached * priceMicros(cacheRate.price) +
    (rates.output ? output * priceMicros(rates.output.price) : 0n)
  );
}

/** Pico-dólares → decimal em texto (12 casas, sem zeros à direita). */
export function picoToUsdText(pico: bigint): string {
  const int = pico / PICO_PER_USD;
  const frac = (pico % PICO_PER_USD).toString().padStart(12, "0").replace(/0+$/, "");
  return frac ? `${int}.${frac}` : `${int}`;
}

/** Pico-dólares → número, para comparações de teto em memória (o registro oficial usa o texto exato). */
export function picoToUsdNumber(pico: bigint): number {
  return Number(pico) / 1e12;
}

function loadCatalog(): readonly PriceVersion[] {
  const out = PRICE_CATALOG_ENTRIES.map((raw, i) => {
    const v = buildPriceVersion(raw);
    if (!v) throw new Error(`price-catalog: entrada ${i} malformada`);
    return v;
  });
  const problems = catalogProblems(out);
  if (problems.length) throw new Error(`price-catalog: ${problems.join("; ")}`);
  if (!CATALOG_VERSION.test(PRICE_CATALOG_VERSION))
    throw new Error("price-catalog: versão inválida");
  return Object.freeze(out);
}

/** O catálogo em uso pelo código. Íntegro por construção: catálogo inconsistente derruba o carregamento do módulo. */
export const PRICE_CATALOG: readonly PriceVersion[] = loadCatalog();
export { PRICE_CATALOG_VERSION };

/** Versões que começam a valer depois do instante dado, da mais próxima para a mais distante. */
export function scheduledVersions(versions: readonly PriceVersion[], at: number): PriceVersion[] {
  const now = canonicalIso(at);
  return currentRevisions(versions)
    .filter((v) => v.validFrom > now)
    .sort((a, b) => (a.validFrom < b.validFrom ? -1 : 1));
}

// CATÁLOGO DE PREÇOS DE IA — Etapa Financeira 1 (29/11/2026). Módulo PURO (sem banco, rede ou LLM).
//
// Define a versão de preço, as versões embarcadas (as mesmas que semeiam `ai_price_versions`) e a resolução por
// vigência. A consulta diária às fontes oficiais fica em `sync.ts`/`sync.server.ts`.
//
// Regras:
//  - cada versão é IMUTÁVEL: mudança de preço é sempre uma versão nova, com a própria vigência (`validFrom`); a
//    vigente numa data é a validada de maior `validFrom` que não passa dessa data;
//  - só versão `validated` é resolvida; sem ela a resposta é `null` (nunca preço zero nem presumido);
//  - o preço é texto decimal (sem arredondamento); a conversão para número é de quem calcula.
//
// NATUREZA DOS VALORES: quem cobra o ConciergeIA é o gateway do Lovable, em créditos, e o Lovable não publica tarifa
// por token. As tarifas aqui são o PREÇO DE TABELA OFICIAL DO PROVEDOR DE ORIGEM (`basis`), na modalidade indicada.
// Custo calculado com elas NÃO é cobrança confirmada.
//
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel e gera embedding.)

export const TOKEN_RATE_CATEGORIES = ["input", "output", "cache_read", "cache_write"] as const;
export type RateCategory = (typeof TOKEN_RATE_CATEGORIES)[number];

/** `validated`: conferido na fonte oficial. `pending_validation`: detectado, aguardando validação. `rejected`: descartado. */
export const PRICE_STATUSES = ["validated", "pending_validation", "rejected"] as const;
export type PriceValidationStatus = (typeof PRICE_STATUSES)[number];

export interface PriceVersion {
  /** Chave estável da versão (idempotência): modelo|modalidade|categoria|início da vigência|preço. */
  key: string;
  /** Quem cobra o ConciergeIA por esta rota. */
  billingProvider: string;
  /** Dono do modelo e da tabela oficial usada como referência. */
  upstreamProvider: string;
  /** Identificador comercial usado nas chamadas (o do gateway). */
  modelId: string;
  /** Identificador do modelo no provedor de origem. */
  upstreamModelId: string;
  modelVersion: string | null;
  /** Endpoint/modalidade a que a tarifa se refere (modalidades nunca se misturam). */
  modality: string;
  rateCategory: RateCategory;
  unit: "per_1m_tokens";
  currency: "USD";
  /** Decimal em texto, na forma canônica de `normalizeDecimal`. */
  price: string;
  publishedAt: string | null;
  /** Início da vigência (ISO 8601, UTC). */
  validFrom: string;
  /** Fim da vigência quando a fonte informa (exclusivo). Sem fim explícito, vale até a próxima versão. */
  validTo: string | null;
  sourceUrl: string;
  sourceCheckedAt: string;
  basis: "upstream_list_price";
  status: PriceValidationStatus;
  catalogVersion: string;
  origin: "seed" | "sync" | "manual";
  note: string | null;
}

const DECIMAL = /^\d+(?:\.\d+)?$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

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
  p: Pick<PriceVersion, "modelId" | "modality" | "rateCategory" | "validFrom" | "price">,
): string {
  return [p.modelId, p.modality, p.rateCategory, p.validFrom, p.price].join("|");
}

export const PRICE_CATALOG_SEED_VERSION = "2026-11-29.1";
export const GOOGLE_PRICING_SOURCE_URL = "https://aistudio.google.com/docs/pricing.md";
export const OPENAI_ASTRA_SOURCE_URL =
  "https://developers.openai.com/api/docs/models/gpt-6-astra.md";
export const GOOGLE_STANDARD_MODALITY = "gemini-developer-api:paid:standard";
export const OPENAI_TEXT_MODALITY = "openai-api:standard:text-tokens";

/** Data da conferência nas fontes oficiais. Também é o início de vigência das versões atuais: antes disso, nada foi conferido. */
const CHECKED = "2026-11-29T00:00:00Z";
/** A fonte diz "through December 31, 2026" / "starting January 1, 2027" sem fuso: adotado 00:00 UTC (troca mais cedo, lado conservador). */
const Y2027 = "2027-01-01T00:00:00Z";

type SeedInput = Pick<
  PriceVersion,
  | "upstreamProvider"
  | "modelId"
  | "upstreamModelId"
  | "modality"
  | "rateCategory"
  | "price"
  | "validFrom"
  | "sourceUrl"
> &
  Partial<Pick<PriceVersion, "validTo" | "note">>;

function seed(i: SeedInput): PriceVersion {
  const v: Omit<PriceVersion, "key"> = {
    billingProvider: "lovable-gateway",
    upstreamProvider: i.upstreamProvider,
    modelId: i.modelId,
    upstreamModelId: i.upstreamModelId,
    modelVersion: null,
    modality: i.modality,
    rateCategory: i.rateCategory,
    unit: "per_1m_tokens",
    currency: "USD",
    price: i.price,
    publishedAt: null,
    validFrom: i.validFrom,
    validTo: i.validTo ?? null,
    sourceUrl: i.sourceUrl,
    sourceCheckedAt: CHECKED,
    basis: "upstream_list_price",
    status: "validated",
    catalogVersion: PRICE_CATALOG_SEED_VERSION,
    origin: "seed",
    note: i.note ?? null,
  };
  return Object.freeze({ ...v, key: priceVersionKey(v) });
}

const FLASH = {
  upstreamProvider: "google",
  modelId: "google/gemini-3.8-flash",
  upstreamModelId: "gemini-3.8-flash",
  modality: GOOGLE_STANDARD_MODALITY,
  sourceUrl: GOOGLE_PRICING_SOURCE_URL,
} as const;
const EMBED = {
  upstreamProvider: "google",
  modelId: "google/gemini-embedding-2",
  upstreamModelId: "gemini-embedding-2",
  modality: GOOGLE_STANDARD_MODALITY,
  sourceUrl: GOOGLE_PRICING_SOURCE_URL,
} as const;
const ASTRA = {
  upstreamProvider: "openai",
  modelId: "openai/gpt-6-astra",
  upstreamModelId: "gpt-6-astra",
  modality: OPENAI_TEXT_MODALITY,
  sourceUrl: OPENAI_ASTRA_SOURCE_URL,
} as const;
const FLASH_NOTE =
  "Tabela paga, aba Standard. A fonte informa o valor até 31/12/2026 e o novo a partir de 01/01/2027.";

/** Catálogo conferido nas fontes oficiais em 29/11/2026. As mesmas linhas semeiam `ai_price_versions` (teste garante). */
export const BOOTSTRAP_PRICE_VERSIONS: readonly PriceVersion[] = Object.freeze([
  seed({
    ...FLASH,
    rateCategory: "input",
    price: "0.75",
    validFrom: CHECKED,
    validTo: Y2027,
    note: FLASH_NOTE,
  }),
  seed({ ...FLASH, rateCategory: "input", price: "1.5", validFrom: Y2027, note: FLASH_NOTE }),
  seed({
    ...FLASH,
    rateCategory: "output",
    price: "3.75",
    validFrom: CHECKED,
    validTo: Y2027,
    note: `${FLASH_NOTE} Inclui tokens de raciocínio.`,
  }),
  seed({
    ...FLASH,
    rateCategory: "output",
    price: "7.5",
    validFrom: Y2027,
    note: `${FLASH_NOTE} Inclui tokens de raciocínio.`,
  }),
  seed({
    ...FLASH,
    rateCategory: "cache_read",
    price: "0.075",
    validFrom: CHECKED,
    validTo: Y2027,
    note: FLASH_NOTE,
  }),
  seed({ ...FLASH, rateCategory: "cache_read", price: "0.15", validFrom: Y2027, note: FLASH_NOTE }),
  seed({
    ...EMBED,
    rateCategory: "input",
    price: "0.2",
    validFrom: CHECKED,
    note: "Tabela paga, aba Standard, entrada de texto.",
  }),
  seed({
    ...ASTRA,
    rateCategory: "input",
    price: "10",
    validFrom: CHECKED,
    note: "Tarifa padrão; pedidos acima de 272 mil tokens de entrada têm multiplicador próprio na fonte.",
  }),
  seed({ ...ASTRA, rateCategory: "cache_read", price: "1", validFrom: CHECKED }),
  seed({ ...ASTRA, rateCategory: "cache_write", price: "12.5", validFrom: CHECKED }),
  seed({ ...ASTRA, rateCategory: "output", price: "50", validFrom: CHECKED }),
]);

/** Linha utilizável? Formato fechado: nada de preço zero, negativo, vazio, não canônico ou data inválida. */
export function isWellFormedPriceVersion(v: unknown): v is PriceVersion {
  const x = v as Partial<PriceVersion> | null;
  if (!x || typeof x !== "object") return false;
  const text = (s: unknown) => typeof s === "string" && s.trim().length > 0;
  if (
    !text(x.key) ||
    !text(x.modelId) ||
    !text(x.upstreamModelId) ||
    !text(x.modality) ||
    !text(x.billingProvider) ||
    !text(x.upstreamProvider)
  )
    return false;
  if (!text(x.sourceUrl) || !/^https:\/\//.test(x.sourceUrl!) || !text(x.catalogVersion))
    return false;
  if (
    !TOKEN_RATE_CATEGORIES.includes(x.rateCategory as RateCategory) ||
    !PRICE_STATUSES.includes(x.status as PriceValidationStatus)
  )
    return false;
  if (x.unit !== "per_1m_tokens" || x.currency !== "USD" || x.basis !== "upstream_list_price")
    return false;
  if (typeof x.price !== "string" || normalizeDecimal(x.price) !== x.price) return false;
  const iso = (s: unknown) =>
    typeof s === "string" && ISO_UTC.test(s) && !Number.isNaN(Date.parse(s));
  if (!iso(x.validFrom) || !iso(x.sourceCheckedAt)) return false;
  if (x.validTo !== null && (!iso(x.validTo) || Date.parse(x.validTo!) <= Date.parse(x.validFrom!)))
    return false;
  return true;
}

/** Versão vigente de uma categoria numa data: a validada de maior `validFrom` que não passa da data. */
export function resolveRate(
  versions: readonly PriceVersion[],
  modelId: string,
  category: RateCategory,
  at: Date,
): PriceVersion | null {
  const t = at.getTime();
  if (Number.isNaN(t)) return null;
  let best: PriceVersion | null = null;
  for (const v of versions) {
    if (v.modelId !== modelId || v.rateCategory !== category || v.status !== "validated") continue;
    const from = Date.parse(v.validFrom);
    if (Number.isNaN(from) || from > t) continue;
    if (!best) {
      best = v;
      continue;
    }
    const bestFrom = Date.parse(best.validFrom);
    // mesma vigência registrada duas vezes (preço anunciado e depois revisto): vale a conferida por último
    if (
      from > bestFrom ||
      (from === bestFrom && Date.parse(v.sourceCheckedAt) > Date.parse(best.sourceCheckedAt))
    )
      best = v;
  }
  return best;
}

export interface ModelRates {
  modelId: string;
  input: PriceVersion;
  /** `null` quando o modelo não cobra saída (ex.: embeddings) ou a categoria não está no catálogo. */
  output: PriceVersion | null;
  cacheRead: PriceVersion | null;
  cacheWrite: PriceVersion | null;
}

/** Tarifas vigentes de um modelo numa data, com a versão aplicada de cada categoria. `null` sem tarifa de ENTRADA validada. */
export function modelRatesAt(
  versions: readonly PriceVersion[],
  modelId: string,
  at: Date,
): ModelRates | null {
  const input = resolveRate(versions, modelId, "input", at);
  if (!input) return null;
  return {
    modelId,
    input,
    output: resolveRate(versions, modelId, "output", at),
    cacheRead: resolveRate(versions, modelId, "cache_read", at),
    cacheWrite: resolveRate(versions, modelId, "cache_write", at),
  };
}

/** Versões validadas com vigência FUTURA em relação à data (ex.: a mudança de 01/01/2027), da mais próxima à mais distante. */
export function scheduledVersions(versions: readonly PriceVersion[], at: Date): PriceVersion[] {
  const t = at.getTime();
  return versions
    .filter((v) => v.status === "validated" && Date.parse(v.validFrom) > t)
    .sort((a, b) => Date.parse(a.validFrom) - Date.parse(b.validFrom));
}

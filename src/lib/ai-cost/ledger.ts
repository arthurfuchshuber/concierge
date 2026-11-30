// LIVRO DE CUSTOS DA IA — parte PURA (tipos, validação, preço aplicado e cálculo). Etapa Financeira 1.
//
// Toda chamada a um modelo passa por aqui: declara a ORIGEM funcional e os identificadores que tem (conversa, turno,
// reserva, imóvel, conta); o banco deriva os de cima e recusa combinação incoerente. Cada tentativa é ABERTA antes da
// rede (com o preço do catálogo e o pior caso reservado) e LIQUIDADA depois (consumo e desfecho). Tentativa aberta e
// não liquidada é resultado não confirmado e conta pelo pior caso. O registro é só acréscimo.
//
// Isto NÃO cria limite: o único orçamento é o que `guest_ai_claim_turn` já aplica. Abrir uma tentativa da IA de
// atendimento fora de uma geração em curso passa por essa MESMA regra, e a recusa volta como `budget_daily_exceeded`.
//
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel.)

import {
  PRICE_CATALOG,
  PRICE_CATALOG_VERSION,
  costPicoUsd,
  picoToUsdNumber,
  picoToUsdText,
  resolveModelRates,
  type ModelRates,
  type PriceVersion,
  type RatesFailure,
} from "@/lib/ai-pricing/catalog";
import { isAiCostOrigin, type AiCostOrigin } from "./origins";

export type AiCostWire = "chat" | "responses" | "embeddings" | "audio_transcription";

/** O que quem chama sabe sobre a origem do custo. Informe o identificador MAIS ESPECÍFICO que tiver; nunca um presumido. */
export interface AiCostContext {
  origin: AiCostOrigin;
  tenantId?: string | null;
  propertyId?: string | null;
  reservationId?: string | null;
  conversationId?: string | null;
  /** Geração do turno (`guest_ai_turns.id`). */
  turnId?: string | null;
  messageId?: string | null;
  /** Obrigatório quando nenhum identificador se aplica (custo de plataforma). Código fixo, sem dado pessoal. */
  unattributedReason?: string;
}

// Forma mínima de um identificador (opaco, sem espaço). Quem confere que ele é um UUID e que EXISTE é o banco, na
// abertura da tentativa; aqui só se barra o que evidentemente não é um identificador.
const ID = /^[\w.:-]{1,80}$/;
const REASON = /^[a-z][a-z0-9_]{2,63}$/;
const ID_FIELDS = [
  "tenantId",
  "propertyId",
  "reservationId",
  "conversationId",
  "turnId",
  "messageId",
] as const;

/** Contexto bem formado: origem da lista fechada, identificadores com forma de identificador e motivo quando não há nenhum. */
export function isValidCostContext(c: unknown): c is AiCostContext {
  if (!c || typeof c !== "object") return false;
  const x = c as Record<string, unknown>;
  if (!isAiCostOrigin(x["origin"])) return false;
  let some = false;
  for (const f of ID_FIELDS) {
    const v = x[f];
    if (v === undefined || v === null) continue;
    if (typeof v !== "string" || !ID.test(v)) return false;
    some = true;
  }
  return (
    some || (typeof x["unattributedReason"] === "string" && REASON.test(x["unattributedReason"]))
  );
}

export type AppliedPricing =
  | { priced: true; rates: ModelRates; catalogVersion: string }
  | { priced: false; reason: RatesFailure };

/** Preço do catálogo aplicável à chamada (rota + modelo no instante dado). */
export function pricingFor(
  route: string,
  modelId: string,
  atMs: number,
  catalog: readonly PriceVersion[] = PRICE_CATALOG,
): AppliedPricing {
  const r = resolveModelRates(catalog, { route, modelId, at: atMs });
  return r.ok
    ? { priced: true, rates: r.rates, catalogVersion: PRICE_CATALOG_VERSION }
    : { priced: false, reason: r.reason };
}

export interface CallUsage {
  inputTokens: number;
  outputTokens: number;
  reasoningTokens?: number;
  cachedInputTokens?: number;
}

/** Custo técnico de um consumo, em dólares (número para tetos em memória). `null` = sem preço aplicável. */
export function calculatedCostUsd(pricing: AppliedPricing, usage: CallUsage): number | null {
  if (!pricing.priced) return null;
  const pico = costPicoUsd(pricing.rates, usage);
  return pico === null ? null : picoToUsdNumber(pico);
}

/** Pior caso de uma tentativa: toda a entrada (limite superior de tokens) e todo o teto de saída. */
export function worstCaseCost(
  pricing: AppliedPricing,
  inputTokenBound: number,
  maxOutputTokens: number | null,
): { usd: number; text: string } | null {
  if (!pricing.priced || maxOutputTokens === null) return null;
  const pico = costPicoUsd(pricing.rates, {
    inputTokens: Math.max(0, Math.ceil(inputTokenBound)),
    outputTokens: Math.max(0, Math.ceil(maxOutputTokens)),
  });
  return pico === null ? null : { usd: picoToUsdNumber(pico), text: picoToUsdText(pico) };
}

export interface AttemptOpenInput {
  callId: string;
  attemptNo: number;
  cost: AiCostContext;
  route: string;
  modelId: string;
  wire: AiCostWire;
  pricing: AppliedPricing;
  /** Pior caso reservado (texto decimal exato); `null` quando a chamada não tem teto de saída conhecido. */
  reservedCostUsd: string | null;
  traceId: string | null;
}

export type AttemptOpenResult =
  | { kind: "opened"; attemptId: string }
  /** O orçamento diário existente recusou a chamada; nada vai à rede. */
  | { kind: "budget_daily_exceeded" }
  | { kind: "invalid"; reason: string }
  /** A migration do livro ainda não foi aplicada neste banco: a chamada segue como antes, com alerta no log. */
  | { kind: "not_installed" }
  | { kind: "error" };

export type AttemptConsumption = "measured" | "none" | "unknown";

export interface AttemptSettleInput {
  attemptId: string;
  outcome: "ok" | "error" | "timeout" | "aborted";
  /** `measured`: há contagem de tokens. `none`: certeza de que nada foi processado. `unknown`: não deu para saber. */
  consumption: AttemptConsumption;
  usageSource?: "provider" | "estimated";
  usage?: CallUsage;
  otherUnits?: Record<string, number>;
  errorCode?: string | null;
  httpStatus?: number | null;
  providerRequestId?: string | null;
  latencyMs?: number | null;
  /** Valor informado pelo provedor na resposta, quando existir (nunca calculado aqui). */
  providerCostUsd?: string | null;
  providerCostSource?: string | null;
}

export interface AiCostLedger {
  open(input: AttemptOpenInput): Promise<AttemptOpenResult>;
  /** Nunca lança. Falha ao liquidar deixa a tentativa como não confirmada (pior caso), que é o lado seguro. */
  settle(input: AttemptSettleInput): Promise<void>;
}

const idOrNull = (v: string | null | undefined) => (typeof v === "string" && v ? v : null);

/** Corpo da RPC `ai_cost_open_attempt`. */
export function openPayload(
  i: AttemptOpenInput,
  budget: { dailyCostLimitUsd: number; turnCostCeilingUsd: number } | null,
): Record<string, unknown> {
  const r = i.pricing.priced ? i.pricing.rates : null;
  return {
    ai_call_id: i.callId,
    attempt_no: i.attemptNo,
    origin: i.cost.origin,
    tenant_id: idOrNull(i.cost.tenantId),
    property_id: idOrNull(i.cost.propertyId),
    reservation_id: idOrNull(i.cost.reservationId),
    conversation_id: idOrNull(i.cost.conversationId),
    turn_id: idOrNull(i.cost.turnId),
    message_id: idOrNull(i.cost.messageId),
    unattributed_reason: i.cost.unattributedReason ?? null,
    route: i.route,
    upstream_provider: r?.upstreamProvider ?? null,
    model_id: i.modelId,
    wire: i.wire,
    price_modality: r?.modality ?? null,
    price_input: r?.input?.price ?? null,
    price_output: r?.output?.price ?? null,
    price_cache_read: r?.cacheRead?.price ?? null,
    price_keys: r
      ? {
          input: r.input?.key ?? null,
          output: r.output?.key ?? null,
          cache_read: r.cacheRead?.key ?? null,
        }
      : null,
    catalog_version: i.pricing.priced ? i.pricing.catalogVersion : null,
    reserved_cost_usd: i.reservedCostUsd,
    trace_id: i.traceId,
    daily_cost_limit_usd: budget ? String(budget.dailyCostLimitUsd) : null,
    turn_cost_ceiling_usd: budget ? String(budget.turnCostCeilingUsd) : null,
  };
}

const int = (n: number | undefined) =>
  typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n) : null;

/** Corpo da RPC `ai_cost_settle_attempt`. */
export function settlePayload(i: AttemptSettleInput): Record<string, unknown> {
  const measured = i.consumption === "measured" && i.usage;
  return {
    attempt_id: i.attemptId,
    outcome: i.outcome,
    consumption: measured ? "measured" : i.consumption === "measured" ? "unknown" : i.consumption,
    usage_source: measured ? (i.usageSource ?? "estimated") : null,
    input_tokens: measured ? int(i.usage!.inputTokens) : null,
    output_tokens: measured ? int(i.usage!.outputTokens) : null,
    reasoning_tokens: measured ? int(i.usage!.reasoningTokens) : null,
    cached_input_tokens: measured ? int(i.usage!.cachedInputTokens) : null,
    other_units: i.otherUnits ?? null,
    error_code: i.errorCode ?? null,
    http_status: i.httpStatus ?? null,
    provider_request_id: i.providerRequestId ?? null,
    latency_ms: int(i.latencyMs ?? undefined),
    provider_cost_usd: i.providerCostUsd ?? null,
    provider_cost_source: i.providerCostUsd ? (i.providerCostSource ?? "provider_response") : null,
  };
}

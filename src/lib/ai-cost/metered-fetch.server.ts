// CHAMADA MEDIDA ao gateway de IA para as funcionalidades convencionais (tradução, dica do dia, notícias da cidade,
// recomendações, documentos, contratos, assistente do painel, embeddings, transcrição). É o ÚNICO jeito permitido de
// falar com `ai.gateway.lovable.dev` fora do gateway da IA de atendimento (teste `ai-call-paths.test.ts`).
//
// Cada tentativa HTTP é uma tentativa no livro de custos: aberta antes da rede e liquidada com o consumo que a
// resposta informa. Se a tentativa não puder ser registrada, a chamada NÃO sai (`AiCostLedgerError`). Modelo sem preço
// no catálogo é chamado e registrado como "sem preço" (nunca com valor presumido). Estas funcionalidades não têm
// orçamento próprio e esta etapa não cria um; o comportamento de cada chamada (cabeçalhos, corpo, prazos) não muda.

import {
  isValidCostContext,
  pricingFor,
  worstCaseCost,
  type AiCostContext,
  type AiCostLedger,
  type AiCostWire,
  type AttemptSettleInput,
  type CallUsage,
} from "./ledger";

export const AI_GATEWAY_BASE_URL = "https://ai.gateway.lovable.dev/v1";
export const AI_GATEWAY_ROUTE = "lovable-gateway";

export class AiCostLedgerError extends Error {
  constructor(
    readonly code: "invalid_cost_context" | "ledger_unavailable" | "budget_daily_exceeded",
  ) {
    super(`ai_cost_${code}`);
    this.name = "AiCostLedgerError";
  }
}

export interface MeteredCall {
  cost: AiCostContext;
  model: string;
  wire: AiCostWire;
  /** Teto de saída do pedido, quando o pedido tem um (permite reservar o pior caso). */
  maxOutputTokens?: number | null;
  /** Limite superior de tokens de entrada (bytes do pedido), quando conhecido. */
  inputTokenBound?: number | null;
  traceId?: string | null;
  /** Provedor chamado direto (busca com o Google): rota registrada no livro; o preço segue o do mesmo modelo no catálogo. */
  route?: string;
}

export interface MeteredFetchOptions {
  /** Novas tentativas em 5xx ou queda de rede (padrão 0). Nunca depois de cancelamento pelo chamador. */
  retries?: number;
  backoffMs?: number;
  /** Resposta em fluxo: quem chama lê o corpo e liquida com `settle` (obrigatório chamar). */
  deferSettle?: boolean;
  ledger?: AiCostLedger;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export type MeteredSettle = (input: Omit<AttemptSettleInput, "attemptId">) => Promise<void>;

const num = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined;
const obj = (v: unknown): Record<string, unknown> | null =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

export interface ReadUsage {
  usage: CallUsage;
  /** Custo informado pelo próprio provedor na resposta, se houver. */
  providerCostUsd: string | null;
}

/** Consumo informado no corpo da resposta, nos dois formatos do gateway (chat/embeddings e Responses/transcrição). */
export function readUsageFromBody(body: unknown, wire: AiCostWire): ReadUsage | null {
  const u = obj(obj(body)?.["usage"]);
  if (!u) return null;
  const input = num(u["prompt_tokens"]) ?? num(u["input_tokens"]) ?? num(u["total_input_tokens"]);
  // API de interações do Google: o raciocínio vem à parte e é cobrado como saída
  const direct = num(u["total_output_tokens"]);
  const output =
    num(u["completion_tokens"]) ??
    num(u["output_tokens"]) ??
    (direct !== undefined ? direct + (num(u["total_thought_tokens"]) ?? 0) : undefined) ??
    (wire === "embeddings" ? 0 : undefined);
  if (input === undefined || output === undefined) return null;
  const reasoning =
    num(obj(u["completion_tokens_details"])?.["reasoning_tokens"]) ??
    num(obj(u["output_tokens_details"])?.["reasoning_tokens"]) ??
    num(u["total_thought_tokens"]);
  const cached =
    num(obj(u["prompt_tokens_details"])?.["cached_tokens"]) ??
    num(obj(u["input_tokens_details"])?.["cached_tokens"]) ??
    num(u["total_cached_tokens"]);
  const cost = num(u["cost"]);
  return {
    usage: {
      inputTokens: input,
      outputTokens: output,
      ...(reasoning !== undefined ? { reasoningTokens: Math.min(reasoning, output) } : {}),
      ...(cached !== undefined ? { cachedInputTokens: Math.min(cached, input) } : {}),
    },
    providerCostUsd: cost !== undefined ? String(cost) : null,
  };
}

let sharedLedger: Promise<AiCostLedger> | null = null;
const defaultLedger = () =>
  (sharedLedger ??= import("./ledger.server").then((m) => m.getAiCostLedger()));

/**
 * `fetch` medido. Devolve a resposta original (quem chama trata o status como sempre tratou). Com `deferSettle`, a
 * resposta 2xx NÃO é liquidada aqui: chame `settle` quando terminar de ler o fluxo (ou ao falhar no meio).
 */
export async function meteredFetch(
  url: string,
  init: RequestInit,
  call: MeteredCall,
  opts: MeteredFetchOptions = {},
): Promise<{ res: Response; settle: MeteredSettle }> {
  if (!isValidCostContext(call.cost)) throw new AiCostLedgerError("invalid_cost_context");
  const ledger = opts.ledger ?? (await defaultLedger());
  const doFetch = opts.fetchImpl ?? fetch;
  const now = opts.now ?? (() => Date.now());
  const retries = opts.retries ?? 0;
  const callId = crypto.randomUUID();
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const pricing = pricingFor(AI_GATEWAY_ROUTE, call.model, now());
    const reserved =
      call.inputTokenBound != null && call.maxOutputTokens != null
        ? worstCaseCost(pricing, call.inputTokenBound, call.maxOutputTokens)
        : null;
    const opened = await ledger.open({
      callId,
      attemptNo: attempt + 1,
      cost: call.cost,
      route: call.route ?? AI_GATEWAY_ROUTE,
      modelId: call.model,
      wire: call.wire,
      pricing,
      reservedCostUsd: reserved?.text ?? null,
      traceId: call.traceId ?? null,
    });
    if (opened.kind === "budget_daily_exceeded")
      throw new AiCostLedgerError("budget_daily_exceeded");
    if (opened.kind === "invalid" || opened.kind === "error")
      throw new AiCostLedgerError("ledger_unavailable");
    const attemptId = opened.kind === "opened" ? opened.attemptId : null;
    const started = now();
    const settle: MeteredSettle = async (input) => {
      if (attemptId)
        await ledger.settle({ attemptId, latencyMs: Math.max(0, now() - started), ...input });
    };
    let res: Response;
    try {
      res = await doFetch(url, init);
    } catch (err) {
      const aborted = !!init.signal?.aborted;
      // sem resposta: não dá para saber o que o provedor processou
      await settle({
        outcome: aborted ? "aborted" : "error",
        consumption: "unknown",
        errorCode: aborted ? "aborted" : "network",
      });
      if (aborted || attempt >= retries) throw err;
      lastError = err;
      await new Promise((r) => setTimeout(r, opts.backoffMs ?? 400));
      continue;
    }
    const requestId = res.headers.get("x-request-id") ?? res.headers.get("x-lovable-request-id");
    if (!res.ok) {
      // 4xx: o pedido foi recusado sem ser processado; 5xx: não dá para saber
      await settle({
        outcome: "error",
        consumption: res.status >= 500 ? "unknown" : "none",
        errorCode: `http_${res.status}`,
        httpStatus: res.status,
        providerRequestId: requestId,
      });
      if (res.status >= 500 && attempt < retries) {
        lastError = new Error(`HTTP ${res.status}`);
        await new Promise((r) => setTimeout(r, opts.backoffMs ?? 400));
        continue;
      }
      return { res, settle: async () => {} };
    }
    if (opts.deferSettle) {
      let done = false;
      return {
        res,
        settle: async (input) => {
          if (done) return;
          done = true;
          await settle({ providerRequestId: requestId, ...input });
        },
      };
    }
    let read: ReadUsage | null = null;
    try {
      read = readUsageFromBody(await res.clone().json(), call.wire);
    } catch {
      read = null;
    }
    await settle(
      read
        ? {
            outcome: "ok",
            consumption: "measured",
            usageSource: "provider",
            usage: read.usage,
            providerCostUsd: read.providerCostUsd,
            providerCostSource: read.providerCostUsd ? "gateway_response_usage" : null,
            providerRequestId: requestId,
          }
        : // respondeu sem informar consumo: o custo fica marcado como desconhecido, nunca estimado por fora
          { outcome: "ok", consumption: "unknown", providerRequestId: requestId },
    );
    return { res, settle: async () => {} };
  }
  throw lastError;
}

/** Bytes UTF-8 de um corpo JSON já serializado: limite superior de tokens de entrada do pedido. */
export function requestBytes(body: string): number {
  return new TextEncoder().encode(body).length;
}

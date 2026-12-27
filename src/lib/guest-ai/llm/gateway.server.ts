/**
 * F2-A — LLM GATEWAY do ConciergeIA Guest.
 *
 * `generateGuestLlm(request)` é o ÚNICO ponto pelo qual o Guest AI fala com um modelo.
 * Garantias:
 *  - NUNCA lança: toda falha vira `{ ok: false, error: { code } }` (fail-closed; o chamador
 *    segue o fallback humano).
 *  - Prazo total rígido (padrão e máximo 15 s) com AbortSignal; vale também para provedor que
 *    ignore o sinal (corrida contra o prazo).
 *  - Nova tentativa só para falha recuperável do provedor (5xx/rede no mesmo modelo; 5xx/rede/429/400 de
 *    formato JSON trocando para o Reserva), uma vez, e só se ainda houver prazo. Outros 4xx: falha fechada.
 *  - Contrato validado ANTES da rede: modelo registrado, limites, esforço de raciocínio
 *    suportado, `forbiddenValues` ausentes das mensagens.
 *  - Resposta truncada, filtrada, vazia ou com JSON inválido = falha (nada parcial sai daqui).
 *  - Telemetria completa (tokens, raciocínio, latência, tentativas, custo) e log por lista branca.
 *  - CUSTO (Etapa Financeira 1): cada tentativa é aberta no livro de custos ANTES da rede (origem, preço do catálogo,
 *    pior caso reservado) e liquidada depois (consumo e desfecho). Sem origem válida, sem preço em vigor, sem registro
 *    ou com o orçamento diário esgotado, nada sai para a rede.
 *
 * Nada aqui é chamado pelo `slot.server.ts` (continua devolvendo fallback humano) nem envia
 * mensagens a canais. Não usa `src/lib/llm/`.
 */
import {
  ESTIMATED_TOKENS_PER_IMAGE,
  LIMITS,
  LLM_IMAGE_DATA_URL_PREFIXES,
  ZERO_USAGE,
  llmMessageText,
  type LlmFailure,
  type LlmMessage,
  type LlmRequest,
  type LlmResult,
  type LlmErrorCode,
  type LlmTelemetry,
  type ModelFallback,
  type LlmToolCall,
  type LlmToolChoice,
  type LlmToolSpec,
  type LlmUsage,
  type ReasoningEffort,
} from "./contracts";
import {
  calculatedCostUsd,
  isValidCostContext,
  pricingFor,
  worstCaseCost,
  type AiCostLedger,
  type AttemptSettleInput,
} from "@/lib/ai-cost/ledger";
import { failure, isTransient, type ClassifiedError } from "./errors";
import { estimateTokensFromChars, guestFallbackModel, modelSpec, type ModelSpec } from "./models";
import { createLovableGatewayProvider } from "./providers/lovable-gateway.server";
import type { LlmProvider, ProviderOutcome, ProviderRequest, RawUsage } from "./providers/types";
import { breakerKey, familyFallbackModel, MODEL_REFUSED } from "@/lib/ai-core/catalog";
import { verdictFor, type BreakerPermit, type CircuitBreaker } from "@/lib/ai-core/router/breaker";
import { buildLogEvent, defaultLlmLogger, type LlmLogger } from "./telemetry";

export const RETRY_BACKOFF_MS = 250;
/** Só tenta de novo se sobrar pelo menos isto do prazo. */
export const MIN_RETRY_BUDGET_MS = 3_000;
export const MAX_ATTEMPTS = 2;

export interface GatewayDeps {
  provider?: LlmProvider;
  /** Relógio monotônico em ms (padrão `performance.now`). */
  now?: () => number;
  /** Agenda `fn` em `ms`; devolve o cancelador (padrão setTimeout). */
  schedule?: (fn: () => void, ms: number) => () => void;
  log?: LlmLogger;
  /** Livro de custos. Padrão: o do banco quando o transporte é o real; com transporte injetado, o livro em memória. */
  costLedger?: AiCostLedger;
  /** Relógio de parede em ms (vigência do preço). Padrão `Date.now`. */
  wallClock?: () => number;
  /**
   * C.2 (só com `GUEST_AI_ROUTER`): circuito por fornecedor. Cada envio ao provedor pede passagem ANTES do livro de
   * custos (fornecedor indisponível = nada é aberto nem enviado) e liquida o resultado (AJ-05). Ausente = como antes.
   */
  breaker?: CircuitBreaker;
}

/** Falhas em que o provedor recusou o pedido sem processá-lo: nenhum consumo. */
const NO_CONSUMPTION_CODES: ReadonlySet<LlmErrorCode> = new Set<LlmErrorCode>([
  "rate_limited",
  "billing",
  "auth",
  "model_unavailable",
  "bad_request",
  "json_format_rejected",
  "config_missing",
]);
/** Valor que o próprio provedor informou na resposta (fica ao lado do custo calculado, nunca no lugar dele). */
const providerCost = (u: RawUsage | null) =>
  u?.providerCostUsd !== undefined ? { providerCostUsd: String(u.providerCostUsd), providerCostSource: "gateway_response_usage" } : {};
/** Espera máxima pela liquidação depois do desfecho; passou disso, a tentativa fica aberta (conta pelo pior caso). */
export const SETTLE_MAX_WAIT_MS = 2_000;

// Transporte injetado = nenhuma chamada real ao provedor (testes e simulações): não há o que registrar no banco.
const DETACHED_LEDGER: AiCostLedger = {
  open: async (i) => ({ kind: "opened", attemptId: `${i.callId}:${i.attemptNo}` }),
  settle: async () => {},
};

async function resolveLedger(deps: GatewayDeps): Promise<AiCostLedger> {
  if (deps.costLedger) return deps.costLedger;
  if (deps.provider) return DETACHED_LEDGER;
  const { getAiCostLedger } = await import("@/lib/ai-cost/ledger.server");
  return getAiCostLedger();
}

/**
 * Limite SUPERIOR de tokens de entrada de um pedido (em BPE cada token cobre ≥ 1 byte): bytes de todo o texto, dos
 * argumentos e da declaração das ferramentas, mais a estimativa por imagem e a moldura. Base do pior caso reservado.
 */
export function requestInputTokenBound(v: ValidatedRequest): number {
  const enc = new TextEncoder();
  let bytes = 0;
  for (const m of v.provider.messages) {
    bytes += enc.encode(llmMessageText(m.content)).length;
    for (const c of m.toolCalls ?? []) bytes += enc.encode(c.arguments).length + c.name.length;
  }
  if (v.provider.tools) bytes += enc.encode(JSON.stringify(v.provider.tools)).length;
  return bytes + v.imageCount * ESTIMATED_TOKENS_PER_IMAGE + 64 + 8 * v.provider.messages.length;
}

const ROLES = new Set(["system", "user", "assistant", "tool"]);
/** Falhas do Titular (não transitórias) que acionam o Reserva. */
export const FALLBACK_ON: ReadonlySet<LlmErrorCode> = new Set<LlmErrorCode>([
  "provider_unavailable", // 5xx
  "network", // sem resposta HTTP (queda/timeout de conexão)
  "timeout",
  "rate_limited", // 429
  "json_format_rejected", // o 400 específico de formato JSON
]);
const TOOL_NAME = /^[a-z][a-z0-9_]{0,63}$/;
const TOOL_CALL_ID = /^[\w.:-]{1,128}$/;
const TOOL_CHOICES = new Set<LlmToolChoice>(["auto", "none"]);

/** Ferramentas declaradas válidas (nome único, descrição, schema de objeto). `null` ⇒ inválido. */
function validateTools(tools: unknown): readonly LlmToolSpec[] | null {
  if (tools === undefined) return [];
  if (!Array.isArray(tools) || tools.length > LIMITS.maxTools) return null;
  const names = new Set<string>();
  for (const t of tools as readonly unknown[]) {
    const x = t as Partial<LlmToolSpec> | null;
    if (!x || typeof x !== "object") return null;
    if (typeof x.name !== "string" || !TOOL_NAME.test(x.name) || names.has(x.name)) return null;
    if (typeof x.description !== "string" || !x.description.trim() || x.description.length > 1_024) return null;
    const p = x.parameters as Record<string, unknown> | undefined;
    if (!p || typeof p !== "object" || Array.isArray(p) || p["type"] !== "object") return null;
    names.add(x.name);
  }
  return tools as readonly LlmToolSpec[];
}

/** Chamada de ferramenta bem formada (id, nome, argumentos dentro do teto). */
function validToolCall(c: unknown): c is LlmToolCall {
  const x = c as Partial<LlmToolCall> | null;
  return (
    !!x &&
    typeof x.id === "string" &&
    TOOL_CALL_ID.test(x.id) &&
    typeof x.name === "string" &&
    TOOL_NAME.test(x.name) &&
    typeof x.arguments === "string" &&
    x.arguments.length <= LIMITS.maxToolArgumentsChars
  );
}
const EFFORTS = new Set<ReasoningEffort>(["none", "auto", "low", "medium", "high"]);
const TRACE_ID = /^[\w.:-]{1,80}$/;

let defaultProvider: LlmProvider | null = null;
function getDefaultProvider(): LlmProvider {
  defaultProvider ??= createLovableGatewayProvider({ getApiKey: () => process.env["LOVABLE_API_KEY"] });
  return defaultProvider;
}

const defaultSchedule = (fn: () => void, ms: number) => {
  const t = setTimeout(fn, ms);
  return () => clearTimeout(t);
};

export interface ValidatedRequest {
  spec: ModelSpec;
  provider: ProviderRequest;
  timeoutMs: number;
  /** Envios ao provedor permitidos nesta chamada (1 ou 2). */
  maxAttempts: number;
  inputChars: number;
  /** Partes de imagem da requisição (0 = só texto). */
  imageCount: number;
}

/** Parte de imagem válida: só Data URL base64 de JPEG/PNG/WebP, com conteúdo. */
function validImageUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  const prefix = LLM_IMAGE_DATA_URL_PREFIXES.find((p) => url.startsWith(p));
  return !!prefix && url.length > prefix.length;
}

/** Validação pura do contrato. `null` ⇒ `invalid_request` (motivo não é exposto: código fixo). */
export function validateLlmRequest(req: LlmRequest): ValidatedRequest | null {
  if (!req || typeof req !== "object") return null;
  if (!isValidCostContext(req.cost)) return null;
  const spec = typeof req.model === "string" ? modelSpec(req.model) : null;
  if (!spec) return null;
  if (!Array.isArray(req.messages) || req.messages.length === 0 || req.messages.length > LIMITS.maxMessages) return null;
  let inputChars = 0;
  let imageCount = 0;
  let imageChars = 0;
  const openCalls = new Set<string>();
  for (const m of req.messages as readonly LlmMessage[]) {
    if (!m || !ROLES.has(m.role)) return null;
    // chamadas de ferramenta só em `assistant`; resultado (`tool`) só responde a uma chamada anterior
    if (m.toolCalls !== undefined) {
      if (m.role !== "assistant" || !Array.isArray(m.toolCalls) || m.toolCalls.length === 0 || m.toolCalls.length > LIMITS.maxToolCalls) return null;
      for (const c of m.toolCalls) {
        if (!validToolCall(c)) return null;
        openCalls.add(c.id);
        inputChars += c.arguments.length;
      }
    }
    if (m.role === "tool") {
      if (typeof m.toolCallId !== "string" || !openCalls.has(m.toolCallId) || typeof m.content !== "string") return null;
    } else if (m.toolCallId !== undefined) return null;
    if (typeof m.content === "string") {
      inputChars += m.content.length;
      continue;
    }
    // partes multimodais: lista não vazia; imagens só em mensagem do usuário
    if (!Array.isArray(m.content) || m.content.length === 0) return null;
    for (const part of m.content as readonly unknown[]) {
      const p = part as { type?: unknown; text?: unknown; image_url?: { url?: unknown } } | null;
      if (!p || typeof p !== "object") return null;
      if (p.type === "text") {
        if (typeof p.text !== "string") return null;
        inputChars += p.text.length;
      } else if (p.type === "image_url") {
        if (m.role !== "user" || !p.image_url || !validImageUrl(p.image_url.url)) return null;
        imageCount += 1;
        imageChars += p.image_url.url.length;
      } else return null;
    }
  }
  if (inputChars === 0 || inputChars > LIMITS.maxTotalChars) return null;
  const tools = validateTools(req.tools);
  if (tools === null) return null;
  const toolChoice: LlmToolChoice = req.toolChoice ?? "auto";
  if (!TOOL_CHOICES.has(toolChoice)) return null;
  if (req.toolChoice !== undefined && tools.length === 0) return null;
  // resultado de ferramenta exige as ferramentas declaradas na mesma requisição
  if (openCalls.size > 0 && tools.length === 0) return null;
  if (imageCount > LIMITS.maxImageParts || imageChars > LIMITS.maxImageDataUrlChars) return null;
  if (!req.messages.some((m) => m.role === "user")) return null;
  const maxOut = Math.min(LIMITS.maxOutputTokens, spec.maxOutputTokens);
  if (!Number.isInteger(req.maxOutputTokens) || req.maxOutputTokens < 1 || req.maxOutputTokens > maxOut) return null;
  const effort: ReasoningEffort = req.reasoningEffort ?? "none";
  if (!EFFORTS.has(effort)) return null;
  if (effort !== "none" && effort !== "auto" && !(spec.reasoningEfforts as readonly string[]).includes(effort)) return null;
  if (imageCount > 0 && !spec.supportsImages) return null;
  const format = req.responseFormat ?? "text";
  if (format !== "text" && format !== "json") return null;
  if (format === "json" && !spec.supportsJson) return null;
  let temperature: number | null = null;
  if (req.temperature !== undefined) {
    if (typeof req.temperature !== "number" || !Number.isFinite(req.temperature) || req.temperature < 0 || req.temperature > 2) return null;
    temperature = req.temperature;
  }
  let timeoutMs: number = LIMITS.defaultTimeoutMs;
  if (req.timeoutMs !== undefined) {
    if (typeof req.timeoutMs !== "number" || !Number.isFinite(req.timeoutMs)) return null;
    timeoutMs = Math.min(LIMITS.maxTimeoutMs, Math.max(LIMITS.minTimeoutMs, Math.floor(req.timeoutMs)));
  }
  if (req.maxAttempts !== undefined && req.maxAttempts !== 1 && req.maxAttempts !== MAX_ATTEMPTS) return null;
  return {
    spec,
    timeoutMs,
    maxAttempts: req.maxAttempts ?? MAX_ATTEMPTS,
    inputChars,
    imageCount,
    provider: {
      spec,
      messages: req.messages,
      maxOutputTokens: req.maxOutputTokens,
      reasoningEffort: effort,
      responseFormat: format,
      temperature,
      // sem ferramentas o pedido ao transporte fica idêntico ao de antes (campos ausentes)
      ...(tools.length > 0 ? { tools, toolChoice } : {}),
    },
  };
}

/** Algum valor proibido aparece em alguma mensagem? (comparação literal, sem normalização). */
export function containsForbidden(messages: readonly LlmMessage[], forbidden: readonly string[] | undefined): boolean {
  if (!forbidden || forbidden.length === 0) return false;
  const values = forbidden.filter((v) => typeof v === "string" && v.length > 0);
  return messages.some((m) => {
    if (!m || (typeof m.content !== "string" && !Array.isArray(m.content))) return false;
    const args = Array.isArray(m.toolCalls) ? m.toolCalls.map((c) => (typeof c?.arguments === "string" ? c.arguments : "")).join("\n") : "";
    const text = `${llmMessageText(m.content)}\n${args}`;
    return values.some((v) => text.includes(v));
  });
}

/** Normaliza o uso informado; sem uso confiável, estima por caracteres e marca `estimated`. */
export function normalizeUsage(raw: RawUsage | null, inputChars: number, outputChars: number, imageCount = 0): LlmUsage {
  if (raw && raw.inputTokens !== undefined && raw.outputTokens !== undefined) {
    const reasoning = Math.min(raw.reasoningTokens ?? 0, raw.outputTokens);
    return {
      inputTokens: raw.inputTokens,
      outputTokens: raw.outputTokens,
      reasoningTokens: reasoning,
      totalTokens: raw.totalTokens ?? raw.inputTokens + raw.outputTokens,
      ...(raw.cachedInputTokens ? { cachedInputTokens: Math.min(raw.cachedInputTokens, raw.inputTokens) } : {}),
      source: "provider",
    };
  }
  const input = estimateTokensFromChars(inputChars) + Math.max(0, imageCount) * ESTIMATED_TOKENS_PER_IMAGE;
  const output = estimateTokensFromChars(outputChars);
  return { inputTokens: input, outputTokens: output, reasoningTokens: 0, totalTokens: input + output, source: "estimated" };
}

function addUsage(a: LlmUsage, b: LlmUsage): LlmUsage {
  if (a.source === "none") return b;
  if (b.source === "none") return a;
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    reasoningTokens: a.reasoningTokens + b.reasoningTokens,
    totalTokens: a.totalTokens + b.totalTokens,
    ...((a.cachedInputTokens ?? 0) + (b.cachedInputTokens ?? 0) > 0
      ? { cachedInputTokens: (a.cachedInputTokens ?? 0) + (b.cachedInputTokens ?? 0) }
      : {}),
    source: a.source === "provider" && b.source === "provider" ? "provider" : "estimated",
  };
}

/** Remove cercas ```json … ``` antes do parse. */
export function parseJsonText(text: string): { ok: true; value: unknown } | { ok: false } {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  try {
    return { ok: true, value: JSON.parse(cleaned) };
  } catch {
    return { ok: false };
  }
}

class Deadline {
  readonly controller = new AbortController();
  private cancelTimer: () => void;
  private reason: "timeout" | "aborted" | null = null;
  private readonly onExternal = () => this.fire("aborted");
  constructor(
    ms: number,
    schedule: NonNullable<GatewayDeps["schedule"]>,
    private readonly external?: AbortSignal,
  ) {
    this.cancelTimer = schedule(() => this.fire("timeout"), ms);
    if (external) {
      if (external.aborted) this.fire("aborted");
      else external.addEventListener("abort", this.onExternal, { once: true });
    }
  }
  private fire(reason: "timeout" | "aborted") {
    if (this.reason) return;
    this.reason = reason;
    this.controller.abort(reason);
  }
  get firedReason() {
    return this.reason;
  }
  /** Promessa que rejeita quando o prazo dispara (corrida contra provedor que ignore o sinal). */
  race<T>(p: Promise<T>): Promise<T> {
    if (this.reason) return Promise.reject(new Error(this.reason));
    return Promise.race([
      p,
      new Promise<never>((_, reject) => this.controller.signal.addEventListener("abort", () => reject(new Error(this.reason ?? "aborted")), { once: true })),
    ]);
  }
  sleep(ms: number, schedule: NonNullable<GatewayDeps["schedule"]>): Promise<void> {
    return this.race(new Promise<void>((resolve) => void schedule(resolve, ms)));
  }
  dispose() {
    this.cancelTimer();
    this.external?.removeEventListener("abort", this.onExternal);
  }
}

export async function generateGuestLlm(request: LlmRequest, deps: GatewayDeps = {}): Promise<LlmResult> {
  const now = deps.now ?? (() => performance.now());
  const schedule = deps.schedule ?? defaultSchedule;
  const log = deps.log ?? defaultLlmLogger;
  const started = now();
  const traceId = typeof request?.traceId === "string" && TRACE_ID.test(request.traceId) ? request.traceId : null;
  const purpose = request?.purpose ?? "test";
  const wallClock = deps.wallClock ?? (() => Date.now());
  /** Custo técnico acumulado das tentativas desta chamada (o mesmo que vai ao livro). */
  let costUsd = 0;

  let fallback: ModelFallback | null = null;
  const telemetryBase = (provider: string, model: string, attempts: number, usage: LlmUsage, _spec: ModelSpec | null, requestId: string | null): LlmTelemetry => ({
    provider,
    model,
    purpose,
    latencyMs: Math.max(0, Math.round(now() - started)),
    attempts,
    usage,
    costUsd: Math.round(costUsd * 1e8) / 1e8,
    providerRequestId: requestId,
    traceId,
    ...(fallback ? { fallback } : {}),
  });

  const emit = (result: LlmResult, extra: { timeoutMs: number; effort: ReasoningEffort; format: "text" | "json"; messageCount: number; inputChars: number; outputChars: number }) => {
    try {
      log(
        buildLogEvent({
          outcome: result.ok ? "ok" : "error",
          code: result.ok ? null : result.error.code,
          httpStatus: result.ok ? null : result.error.httpStatus,
          telemetry: result.telemetry,
          timeoutMs: extra.timeoutMs,
          reasoningEffort: extra.effort,
          responseFormat: extra.format,
          messageCount: extra.messageCount,
          inputChars: extra.inputChars,
          outputChars: extra.outputChars,
        }),
      );
    } catch {
      /* log nunca derruba a chamada */
    }
    return result;
  };

  const fail = (c: ClassifiedError, t: LlmTelemetry): LlmFailure => ({ ok: false, error: { code: c.code, retryable: c.retryable, httpStatus: c.httpStatus }, telemetry: t });

  try {
    const v = validateLlmRequest(request);
    const messageCount = Array.isArray(request?.messages) ? request.messages.length : 0;
    if (!v) {
      const registered = typeof request?.model === "string" && modelSpec(request.model) ? request.model : "unregistered";
      return emit(fail(failure("invalid_request"), telemetryBase("none", registered, 0, ZERO_USAGE, null, null)), {
        timeoutMs: 0, effort: "none", format: "text", messageCount, inputChars: 0, outputChars: 0,
      });
    }
    const extraBase = { timeoutMs: v.timeoutMs, effort: v.provider.reasoningEffort, format: v.provider.responseFormat, messageCount, inputChars: v.inputChars };
    if (containsForbidden(request.messages, request.forbiddenValues)) {
      return emit(fail(failure("sensitive_content_blocked"), telemetryBase("none", v.spec.id, 0, ZERO_USAGE, v.spec, null)), { ...extraBase, outputChars: 0 });
    }

    const provider = deps.provider ?? getDefaultProvider();
    const ledger = await resolveLedger(deps);
    const callId = crypto.randomUUID();
    const deadline = new Deadline(v.timeoutMs, schedule, request.signal);
    // Liquida a tentativa no livro e soma o custo dela à chamada. A espera é limitada: se o banco demorar, a tentativa
    // fica aberta e conta pelo pior caso (o lado seguro), sem segurar a resposta.
    const settle = async (attemptId: string | null, reservedUsd: number, measuredUsd: number | null, input: Omit<AttemptSettleInput, "attemptId">) => {
      costUsd += input.consumption === "measured" ? (measuredUsd ?? reservedUsd) : input.consumption === "unknown" ? reservedUsd : 0;
      if (!attemptId) return;
      let cancel: () => void = () => {};
      await Promise.race([
        ledger.settle({ attemptId, ...input }),
        new Promise<void>((resolve) => {
          cancel = schedule(resolve, SETTLE_MAX_WAIT_MS);
        }),
      ]);
      cancel();
    };
    let usage: LlmUsage = ZERO_USAGE;
    let attempts = 0;
    let requestId: string | null = null;
    let lastError: ClassifiedError = failure("internal_error");
    // Reserva automática do Titular (ver `GUEST_AI_FALLBACK_MODELS`), Etapa 0 de 08/11/2026: a 2ª tentativa vai
    // para o Reserva SÓ em erro recuperável do provedor — 5xx, rede/timeout, 429 e o 400 específico de formato
    // JSON (`json_format_rejected`). Qualquer outro 4xx (400/422 genérico, 401/403, 402, 404, …) é falha FECHADA,
    // sem nova tentativa às cegas. Mesmo prazo, mesmas travas.
    const fallbackId = guestFallbackModel(v.spec.id);
    const vFallback = fallbackId ? validateLlmRequest({ ...request, model: fallbackId }) : null;
    let cur: ValidatedRequest = v;
    // C.2: permissão do circuito da tentativa em curso (liquidada no resultado; o que sobrar sai como "ignore")
    let permit: BreakerPermit | null = null;
    try {
      while (attempts < v.maxAttempts) {
        permit?.settle("ignore");
        permit = null;
        if (deadline.firedReason) {
          // Cancelado/estourado antes de (re)tentar: nada vai à rede.
          lastError = failure(deadline.firedReason === "timeout" ? "timeout" : "aborted");
          break;
        }
        if (deps.breaker) {
          permit = deps.breaker.acquire(breakerKey(cur.spec));
          if (!permit) {
            lastError = failure("provider_unavailable", 503);
            if (cur === v && vFallback && deps.breaker.canUse(breakerKey(vFallback.spec))) {
              fallback = { from: cur.spec.id, to: vFallback.spec.id, code: "breaker_open", httpStatus: null };
              cur = vFallback;
              continue;
            }
            break;
          }
        }
        // preço do catálogo e registro da tentativa ANTES da rede; qualquer recusa aqui encerra sem consumo
        const pricing = pricingFor(cur.spec.provider, cur.spec.id, wallClock());
        const reserved = worstCaseCost(pricing, requestInputTokenBound(cur), cur.provider.maxOutputTokens);
        if (!pricing.priced || !reserved) {
          lastError = failure("price_unavailable");
          break;
        }
        let attemptId: string | null = null;
        const opening = ledger.open({
          callId,
          attemptNo: attempts + 1,
          cost: request.cost,
          route: cur.spec.provider,
          modelId: cur.spec.id,
          wire: cur.spec.wire,
          pricing,
          reservedCostUsd: reserved.text,
          traceId,
        });
        try {
          const opened = await deadline.race(opening);
          if (opened.kind === "budget_daily_exceeded") {
            lastError = failure("budget_daily_exceeded");
            break;
          }
          if (opened.kind === "invalid" || opened.kind === "error") {
            lastError = failure("cost_ledger_unavailable");
            break;
          }
          attemptId = opened.kind === "opened" ? opened.attemptId : null;
        } catch {
          lastError = failure(deadline.firedReason === "aborted" ? "aborted" : deadline.firedReason === "timeout" ? "timeout" : "cost_ledger_unavailable");
          // o prazo venceu enquanto a tentativa era aberta: nada foi à rede. Se a abertura ainda se completar, a
          // tentativa é liquidada sem consumo, para não ficar contando como resultado incerto.
          void opening.then(
            (o) => (o.kind === "opened" ? ledger.settle({ attemptId: o.attemptId, outcome: "aborted", consumption: "none", errorCode: "not_sent" }) : undefined),
            () => undefined,
          );
          break;
        }
        attempts += 1;
        const attemptStarted = now();
        const elapsed = () => Math.max(0, Math.round(now() - attemptStarted));
        let outcome: ProviderOutcome;
        try {
          outcome = await deadline.race(provider.complete(cur.provider, deadline.controller.signal));
        } catch {
          const reason = deadline.firedReason;
          permit?.settle(reason === "timeout" ? "fail" : reason === "aborted" ? "ignore" : "fail");
          lastError = failure(reason === "timeout" ? "timeout" : reason === "aborted" ? "aborted" : "network");
          // prazo, cancelamento ou queda sem resposta: não dá para saber o que o provedor processou ⇒ pior caso
          await settle(attemptId, reserved.usd, null, {
            outcome: reason === "timeout" ? "timeout" : reason === "aborted" ? "aborted" : "error",
            consumption: "unknown",
            errorCode: lastError.code,
            latencyMs: elapsed(),
          });
          if (reason) break;
          outcome = { kind: "error", error: lastError, usage: null, requestId: null };
          attemptId = null; // já liquidada acima
        }
        requestId = outcome.requestId ?? requestId;
        permit?.settle(outcome.kind === "ok" ? "ok" : verdictFor(outcome.error.code));

        if (outcome.kind === "ok") {
          const text = outcome.text;
          const attemptUsage = normalizeUsage(outcome.usage, cur.inputChars, text.length, cur.imageCount);
          usage = addUsage(usage, attemptUsage);
          // o que o gateway faz com a resposta (aceita ou recusa por formato) não muda o que o provedor processou
          type Verdict = { error: ClassifiedError } | { ok: Omit<Extract<LlmResult, { ok: true }>, "telemetry"> };
          const verdict = ((): Verdict => {
            if (outcome.finishReason === "tool_calls") {
              // só vale se a requisição ofereceu ferramentas e permitiu chamá-las; nomes fora da lista são descartados
              const declared = new Set((cur.provider.tools ?? []).map((x) => x.name));
              const calls = (cur.provider.toolChoice ?? "auto") === "auto" ? (outcome.toolCalls ?? []).filter((c) => validToolCall(c) && declared.has(c.name)) : [];
              if (calls.length === 0) return { error: failure("invalid_response") };
              return { ok: { ok: true, text: text.trim(), finishReason: "tool_calls", toolCalls: calls } };
            }
            if (outcome.finishReason === "length") return { error: failure("truncated_response") };
            if (outcome.finishReason === "content_filter") return { error: failure("content_filtered") };
            if (outcome.finishReason !== "stop") return { error: failure("invalid_response") };
            if (!text.trim()) return { error: failure("empty_response") };
            if (cur.provider.responseFormat === "json") {
              const parsed = parseJsonText(text);
              if (!parsed.ok) return { error: failure("invalid_response") };
              return { ok: { ok: true, text: text.trim(), json: parsed.value, finishReason: "stop" } };
            }
            return { ok: { ok: true, text: text.trim(), finishReason: "stop" } };
          })();
          await settle(attemptId, reserved.usd, calculatedCostUsd(pricing, attemptUsage), {
            outcome: "ok" in verdict ? "ok" : "error",
            consumption: "measured",
            usageSource: attemptUsage.source === "provider" ? "provider" : "estimated",
            usage: attemptUsage,
            errorCode: "error" in verdict ? verdict.error.code : null,
            providerRequestId: outcome.requestId,
            latencyMs: elapsed(),
            ...providerCost(outcome.usage),
          });
          const telemetry = telemetryBase(provider.id, cur.spec.id, attempts, usage, cur.spec, requestId);
          const extra = { ...extraBase, outputChars: text.length };
          return emit("ok" in verdict ? { ...verdict.ok, telemetry } : fail(verdict.error, telemetry), extra);
        }

        const failedUsage = outcome.usage ? normalizeUsage(outcome.usage, cur.inputChars, 0, cur.imageCount) : null;
        if (failedUsage) usage = addUsage(usage, failedUsage);
        if (attemptId !== null || outcome.error !== lastError)
          await settle(attemptId, reserved.usd, failedUsage ? calculatedCostUsd(pricing, failedUsage) : null, {
            outcome: outcome.error.code === "timeout" ? "timeout" : outcome.error.code === "aborted" ? "aborted" : "error",
            consumption: failedUsage ? "measured" : NO_CONSUMPTION_CODES.has(outcome.error.code) ? "none" : "unknown",
            ...(failedUsage ? { usageSource: failedUsage.source === "provider" ? ("provider" as const) : ("estimated" as const), usage: failedUsage } : {}),
            errorCode: outcome.error.code,
            httpStatus: outcome.error.httpStatus,
            providerRequestId: outcome.requestId,
            latencyMs: elapsed(),
            ...providerCost(outcome.usage),
          });
        lastError = outcome.error;
        const remaining = v.timeoutMs - (now() - started);
        const canSwitch =
          cur === v &&
          vFallback !== null &&
          (isTransient(outcome.error.code) ||
            FALLBACK_ON.has(outcome.error.code) ||
            // o provedor recusou o próprio modelo (não a conversa): o mesmo pedido segue no irmão da mesma família
            (familyFallbackModel(v.spec.id) === fallbackId && MODEL_REFUSED.has(outcome.error.code)));
        if ((!isTransient(outcome.error.code) && !canSwitch) || attempts >= v.maxAttempts || remaining < MIN_RETRY_BUDGET_MS) break;
        if (canSwitch) {
          fallback = { from: cur.spec.id, to: vFallback.spec.id, code: outcome.error.code, httpStatus: outcome.error.httpStatus };
          cur = vFallback;
        }
        try {
          await deadline.sleep(RETRY_BACKOFF_MS, schedule);
        } catch {
          const reason = deadline.firedReason;
          lastError = failure(reason === "aborted" ? "aborted" : "timeout");
          break;
        }
      }
    } finally {
      permit?.settle("ignore");
      deadline.dispose();
    }
    return emit(fail(lastError, telemetryBase(provider.id, cur.spec.id, attempts, usage, cur.spec, requestId)), { ...extraBase, outputChars: 0 });
  } catch {
    // Defesa final: nenhuma exceção escapa do gateway.
    return emit(fail(failure("internal_error"), telemetryBase("none", "unregistered", 0, ZERO_USAGE, null, null)), {
      timeoutMs: 0, effort: "none", format: "text", messageCount: 0, inputChars: 0, outputChars: 0,
    });
  }
}

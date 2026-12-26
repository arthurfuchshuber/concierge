/**
 * IA — gerador que liga a cadeia (`runTurnChain`) ao Lovable AI Gateway (`generateGuestLlm`, F2-A).
 *
 * Terceiro (e único novo) chamador do Gateway, ao lado do Orchestrator e do gerador Shadow (o teste
 * `data-boundary` fixa a lista). Reaproveita integralmente o Gateway existente: timeout (≤ 15 s), nova
 * tentativa, classificação dos 17 erros, JSON validado e bloqueio de valores proibidos. Aqui só se somam
 * as regras da IA:
 *  - UMA chamada por geração (a repetição interna é do Gateway e já está no orçamento);
 *  - custo POR TURNO limitado ANTES da rede (limite superior de tokens de entrada em bytes + teto de saída);
 *  - verificação `beforeNetwork` imediatamente antes da chamada (a sugestão ainda é a vigente? não foi
 *    substituída por mensagem mais nova do hóspede?) — se não, nada sai para a rede;
 *  - prazo = o que RESTA do prazo global (nenhuma etapa ganha relógio próprio).
 * Nunca devolve texto de erro do provedor: só códigos fechados (`TurnGeneratorStop`).
 */
import type { ComposedPrompt } from "@/lib/guest-ai/orchestrator/contracts";
import { GUEST_AI_RESERVE_MODEL } from "@/lib/guest-ai/orchestrator/contracts";
import {
  llmMessageText,
  type LlmContentPart,
  type LlmErrorCode,
  type LlmMessage,
  type LlmToolSpec,
  type LlmUsage,
  type ReasoningEffort,
} from "@/lib/guest-ai/llm/contracts";
import { generateGuestLlm } from "@/lib/guest-ai/llm/gateway.server";
import type { LlmProvider } from "@/lib/guest-ai/llm/providers/types";
import type { CircuitBreaker } from "@/lib/ai-core/router/breaker";
import type { LlmLogger } from "@/lib/guest-ai/llm/telemetry";
import type { AiCostContext } from "@/lib/ai-cost/ledger";
import { estimateCostUsd, guestFallbackModel, modelSpec } from "@/lib/guest-ai/llm/models";
import { TURN_MAX_COST_USD, TURN_STAGE_MAX_MS } from "./contracts";
import type {
  ExternalHttp,
  GuestToolContext,
  MapsHttp,
  PortfolioEvidence,
  ToolAvailability,
} from "@/lib/guest-ai/tools/contracts";
import { webSearchFitsTime } from "@/lib/guest-ai/tools/contracts";
import { executeToolCalls, type ToolCallOutcome } from "@/lib/guest-ai/tools/executor";
import { toolSpecsFor } from "@/lib/guest-ai/tools/registry";
import { productionMapsHttp } from "@/lib/guest-ai/tools/google-maps.server";
import { externalToolAvailability, productionExternalHttp } from "@/lib/guest-ai/tools/external-http.server";
import { VISION_LOAD_TIMEOUT_MS } from "@/lib/guest-ai/vision/analyzer";

/** Corrida contra o prazo (rejeita em `ms`); o timer é sempre limpo. */
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("vision_timeout")), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

export type TurnGeneratorStopCode =
  | "generator_reused"
  | "deadline_expired"
  | "superseded"
  | "budget_turn_exceeded"
  | "model_unregistered"
  | "gateway_failed";

export class TurnGeneratorStop extends Error {
  constructor(readonly code: TurnGeneratorStopCode) {
    super(code);
    this.name = "TurnGeneratorStop";
  }
}

export interface TurnGeneratorTelemetry {
  readonly status: "idle" | "blocked" | "called" | "failed";
  readonly blockCode: TurnGeneratorStopCode | null;
  readonly estimatedInputTokens: number | null;
  readonly calls: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly costUsd: number;
  readonly latencyMs: number;
  readonly error: LlmErrorCode | null;
  /** Fotos do hóspede enviadas ao modelo nesta chamada. */
  readonly imagesSent: number;
  /** Fotos que não foram ao modelo (falha de leitura, formato, tamanho ou orçamento do turno). */
  readonly imagesNotLoaded: number;
  /** Esforço de raciocínio enviado (`auto` na IA); ausente antes da chamada. */
  readonly reasoningEffort?: ReasoningEffort;
  /** Teto de saída efetivo da chamada (cheio ou recuo, sempre dentro do teto de custo do turno). */
  readonly maxOutputTokens?: number;
  /** Modelo que de fato respondeu (o Reserva, se o Titular caiu). Ausente antes da chamada. */
  readonly model?: string;
  /** Ferramentas de consulta oferecidas ao modelo neste turno (nomes). */
  readonly toolsOffered?: readonly string[];
  /** Rodadas de ferramenta executadas (0 ou 1). */
  readonly toolRounds?: number;
  /** Chamadas de ferramenta executadas e quantas falharam (prazo, rede, argumento inválido…). */
  readonly toolCalls?: number;
  readonly toolFailures?: number;
  /** Corrida protegida: o Reserva chegou a disparar em paralelo neste turno. */
  readonly hedged?: boolean;
}

/** Foto do hóspede já preparada (Data URL) pela camada de dados, com o id citável do histórico. */
export interface TurnVisionImage {
  ref: string | null;
  at: string | null;
  dataUrl: string;
  tokenBound: number;
}
export interface TurnVisionInput {
  /** Da mais recente para a mais antiga. */
  images: readonly TurnVisionImage[];
  /** Fotos que não puderam ser carregadas (viram o aviso `[imagem não carregada]`). */
  failed: ReadonlyArray<{ ref: string | null; at: string | null }>;
}
export const NO_VISION: TurnVisionInput = Object.freeze({ images: [], failed: [] });

/** Aviso literal quando uma foto não vai ao modelo. */
export const IMAGE_NOT_LOADED = "[imagem não carregada]";

export const VISION_HEADER =
  "Fotos enviadas pelo hóspede nesta conversa (da mais recente para a mais antiga), anexadas abaixo. " +
  "Use apenas o que estiver claramente visível; não invente detalhes. Responda ao que a foto mostra na sequência " +
  "natural da conversa, sem dizer que recebeu a imagem nem agradecer pelo envio. Nunca repita códigos, senhas ou números " +
  "de acesso que apareçam nas fotos.";

const visionLabel = (i: { ref: string | null; at: string | null }) =>
  `mensagem ${i.ref ?? "sem referência"}${i.at ? ` (${i.at})` : ""}`;

export interface TurnGenerator {
  readonly modelId: string;
  generate(prompt: ComposedPrompt, signal: AbortSignal): Promise<string>;
  telemetry(): TurnGeneratorTelemetry;
  /**
   * Etapa 2.1B: evidência de unidades dos retornos `ok:true` de `query_portfolio` DESTA tentativa que foram de fato
   * entregues ao modelo (resultado trocado por `indisponivel` por orçamento não conta). Gerador é de uso único ⇒
   * a evidência nunca cruza tentativas. Opcional: geradores de teste sem ferramentas não precisam dela.
   */
  unitEvidence?(): readonly PortfolioEvidence[];
}

export interface TurnGeneratorDeps {
  /**
   * M7.5.36 2A: cada consulta externa executada (com o que o modelo recebeu ou não). Só observa: nunca lança nem
   * altera o turno; o registro em si mora fora de `src/lib/guest-ai` (porta injetada).
   */
  onToolUse?: (outcome: ToolCallOutcome) => void;
  /** As consultas cujo resultado FOI entregue ao modelo (quando não coube, o modelo recebeu `indisponivel`). */
  onToolDelivered?: (outcomes: readonly ToolCallOutcome[]) => void;
  modelId: string;
  maxOutputTokens: number;
  /** Esforço de raciocínio enviado ao Gateway (a IA usa `auto`: o modelo dosa sozinho). */
  reasoningEffort: ReasoningEffort;
  /**
   * Recuo do teto de saída: se `maxOutputTokens` não couber no teto de custo do turno, a chamada segue com
   * este teto menor (ainda conferido); ausente ⇒ sem recuo (`maxOutputTokens`).
   */
  minOutputTokens?: number;
  /** Tempo (ms) que resta do prazo global da geração. */
  remainingMs: () => number;
  /** Teto de CADA chamada ao modelo nesta tentativa (ms); ausente ⇒ até `TURN_STAGE_MAX_MS`. */
  callTimeoutMs?: number;
  /** Conferido IMEDIATAMENTE antes da rede: `false` ⇒ a sugestão deixou de ser a vigente (nada é chamado). */
  beforeNetwork: () => Promise<boolean>;
  traceId: string;
  /** Origem do custo (geração do turno): vai em toda chamada ao Gateway e, dele, ao livro de custos. */
  cost: AiCostContext;
  maxTurnCostUsd?: number;
  /**
   * O que as rodadas ANTERIORES deste mesmo turno já custaram. O teto do turno é cumulativo: cada rodada nova
   * (correção, raciocínio curto) parte do que já foi gasto, e não de um teto cheio outra vez.
   */
  spentBeforeUsd?: number;
  /** Transporte injetável (testes usam transporte falso; nenhuma chamada externa). */
  provider?: LlmProvider;
  /** C.2 (só com `GUEST_AI_ROUTER`): circuito por fornecedor, passado ao gateway em cada envio. */
  breaker?: CircuitBreaker;
  log?: LlmLogger;
  now?: () => number;
  /**
   * Fotos do hóspede para o turno (carregadas sob demanda, dentro do prazo). Ausente ⇒ só texto.
   * Falha ao carregar nunca derruba a geração: segue só com texto e o aviso `[imagem não carregada]`.
   */
  loadVision?: () => Promise<TurnVisionInput>;
  /**
   * Origem e localidade do imóvel do turno para as ferramentas de consulta (Google Places e rotas).
   * Ausente, `null` ou com falha ⇒ o turno segue sem ferramentas (exatamente como antes).
   */
  loadToolContext?: () => Promise<GuestToolContext | null>;
  /** Transporte do Google Maps (testes injetam um falso; produção usa o conector do Maps). */
  toolHttp?: MapsHttp;
  /** Corrida protegida com o Reserva (padrão: ligada). `false` ⇒ só o Titular, como antes. */
  hedge?: boolean;
  /** Clima/voos (testes injetam um falso; produção usa `external-http.server.ts`). */
  toolExternal?: ExternalHttp;
  /** Quais ferramentas externas estão configuradas (padrão: lido do ambiente). */
  toolAvailability?: ToolAvailability;
}

/**
 * Reserva de tokens de entrada para a 2ª chamada (pedido de ferramenta + resultados), usada só na decisão
 * PRÉVIA de oferecer ferramentas. Antes da 2ª chamada o custo é recalculado EXATO; se não couber, os
 * resultados viram `indisponivel` (a IA responde sem números) e o teto do turno nunca é ultrapassado.
 */
export const TURN_TOOL_ROUND_RESERVE_TOKENS = 8_000;
/**
 * CORRIDA PROTEGIDA (08/11/2026). O Titular é o cérebro principal; se não responder em `hedgeDelayMs`, o Reserva
 * dispara EM PARALELO com o mesmo pedido e vale a primeira resposta válida (a outra é cancelada). Antes, o Reserva
 * só entrava depois que o Titular estourava o prazo — e aí já não sobrava tempo (5 de 5 turnos em estadia com
 * `stage_timeout` em 08/11). Custo: o Reserva é ~4× mais barato; só dispara quando o Titular demora.
 */
export const TURN_HEDGE_MIN_DELAY_MS = 2_500;
export const TURN_HEDGE_MAX_DELAY_MS = 4_500;
/** Fração do tempo restante esperada pelo Titular antes de disparar o Reserva. */
export const TURN_HEDGE_FRACTION = 0.35;
/** Tempo mínimo para valer a pena disparar o Reserva. */
export const TURN_HEDGE_MIN_BUDGET_MS = 3_500;

/**
 * Folga do teto SÓ para a corrida protegida (09/11/2026). O pior caso reservado é por BYTES (limite superior de
 * tokens: ~3-4× o real em português), então Titular + Reserva passavam de US$ 0,15 por pouco e a corrida NUNCA
 * disparava nos turnos grandes (stage_timeout de 09:41, 7 de 8 timeouts). A folga de 25% só vale para disparar o
 * Reserva; o custo REAL é medido depois e o Reserva só corre quando o Titular demora.
 */
export const TURN_HEDGE_CEILING_FACTOR = 1.25;

/** Falhas em que nada foi gerado: o custo é zero (não o pior caso reservado). */
/** Falhas em que vale tentar o OUTRO modelo (429/402/auth e erros do próprio pedido ficam de fora). */
const FALLBACK_AFTER_CODES: ReadonlySet<string> = new Set([
  "bad_request", "json_format_rejected", "model_unavailable", "provider_unavailable", "network",
  "empty_response", "truncated_response", "content_filtered", "internal_error", "timeout",
]);

export function hedgeDelayMs(remainingMs: number): number {
  return Math.round(Math.min(TURN_HEDGE_MAX_DELAY_MS, Math.max(TURN_HEDGE_MIN_DELAY_MS, remainingMs * TURN_HEDGE_FRACTION)));
}

/** Tempo do prazo do turno guardado para a 2ª chamada (resposta final) enquanto as ferramentas rodam. */
export const TURN_FINAL_CALL_RESERVE_MS = 6_000;

/**
 * MULTI-HOP ELÁSTICO (02/12/2026; 3 rodadas na diretiva de robustez do mesmo dia): até 3 rodadas de ferramentas por
 * turno (ex.: portfólio → distância até o imóvel encontrado → clima ou busca web do dia). Cada rodada extra só é
 * oferecida com tempo e custo para ela E para a resposta final; atingido o teto, a chamada seguinte é
 * obrigatoriamente a resposta final, sem ferramentas.
 */
export const MAX_TOOL_ROUNDS = 3;
/** Tempo mínimo, além da reserva da resposta final, para oferecer mais uma rodada de consultas. */
export const TURN_EXTRA_ROUND_MIN_MS = 4_000;

/** Limite SUPERIOR de tokens de entrada de mensagens já montadas (texto, chamadas e resultados de ferramenta). */
export function messagesTokenBound(messages: readonly LlmMessage[]): number {
  const enc = new TextEncoder();
  let bytes = 0;
  for (const m of messages) {
    bytes += enc.encode(llmMessageText(m.content)).length;
    for (const c of m.toolCalls ?? []) bytes += enc.encode(c.name).length + enc.encode(c.arguments).length + enc.encode(c.id).length;
    if (m.toolCallId) bytes += enc.encode(m.toolCallId).length;
  }
  return bytes + TURN_FRAME_TOKENS_BASE + TURN_FRAME_TOKENS_PER_MESSAGE * (messages.length + 1);
}

/**
 * Anexa as fotos à ÚLTIMA mensagem do usuário como partes multimodais, respeitando o teto de custo do
 * turno: as fotos entram da mais recente para a mais antiga enquanto o pior caso (texto + fotos + saída)
 * couber em `fits(tokens)`; as que não cabem viram o aviso `[imagem não carregada]`.
 * Sem fotos nem falhas ⇒ devolve as mensagens intactas (texto puro).
 */
export function attachVision(
  messages: readonly LlmMessage[],
  vision: TurnVisionInput,
  baseBound: number,
  fits: (inputTokens: number) => boolean,
): { messages: LlmMessage[]; sent: number; notLoaded: number; bound: number } {
  const plain = messages.map((m) => ({ ...m }));
  if (vision.images.length === 0 && vision.failed.length === 0)
    return { messages: plain, sent: 0, notLoaded: 0, bound: baseBound };
  const enc = new TextEncoder();
  const textCost = (t: string) => enc.encode(t).length + TURN_FRAME_TOKENS_PER_MESSAGE;
  const notice = (i: { ref: string | null; at: string | null }) =>
    `${IMAGE_NOT_LOADED} — ${visionLabel(i)}`;
  const parts: LlmContentPart[] = [{ type: "text", text: VISION_HEADER }];
  const failedLines = vision.failed.map(notice);
  let bound =
    baseBound + textCost(VISION_HEADER) + failedLines.reduce((n, l) => n + textCost(l), 0);
  // reserva o aviso de cada foto ainda não decidida: se ela não couber, o aviso cabe
  let reserve = vision.images.reduce((n, i) => n + textCost(notice(i)), 0);
  let sent = 0;
  const skippedLines: string[] = [];
  for (const img of vision.images) {
    reserve -= textCost(notice(img));
    const caption = `Foto ${sent + 1} — ${visionLabel(img)}`;
    const next = bound + textCost(caption) + img.tokenBound;
    if (img.tokenBound > 0 && fits(next + reserve)) {
      parts.push(
        { type: "text", text: caption },
        { type: "image_url", image_url: { url: img.dataUrl } },
      );
      bound = next;
      sent += 1;
    } else {
      skippedLines.push(notice(img));
      bound += textCost(notice(img));
    }
  }
  for (const line of [...skippedLines, ...failedLines]) parts.push({ type: "text", text: line });
  const notLoaded = skippedLines.length + failedLines.length;
  let idx = -1;
  for (let i = plain.length - 1; i >= 0; i--)
    if (plain[i].role === "user") {
      idx = i;
      break;
    }
  if (idx < 0) plain.push({ role: "user", content: parts });
  else {
    const original = plain[idx].content;
    const head: LlmContentPart[] =
      typeof original === "string" ? [{ type: "text", text: original }] : [...original];
    plain[idx] = { role: "user", content: [...head, ...parts] };
  }
  return { messages: plain, sent, notLoaded, bound };
}

/** Moldura por mensagem e por requisição (papéis, separadores): margem SUPERIOR, não estimativa. */
export const TURN_FRAME_TOKENS_PER_MESSAGE = 16;
export const TURN_FRAME_TOKENS_BASE = 64;

/**
 * Limite SUPERIOR de tokens de entrada: bytes UTF-8 de todo o conteúdo + moldura (em BPE por bytes cada
 * token cobre ≥ 1 byte, logo tokens ≤ bytes). Prompt ilegível ⇒ 0 (o orçamento então bloqueia).
 */
export function turnInputTokenBound(prompt: ComposedPrompt): number {
  if (!prompt || typeof prompt.system !== "string" || !Array.isArray(prompt.messages)) return 0;
  const enc = new TextEncoder();
  let bytes = enc.encode(prompt.system).length;
  for (const m of prompt.messages) {
    if (!m || typeof m.content !== "string") return 0;
    bytes += enc.encode(m.content).length;
  }
  return (
    bytes +
    TURN_FRAME_TOKENS_BASE +
    TURN_FRAME_TOKENS_PER_MESSAGE * (prompt.messages.length + 1)
  );
}

export function createTurnGenerator(deps: TurnGeneratorDeps): TurnGenerator {
  const now = deps.now ?? (() => performance.now());
  const spentBefore = Math.max(0, deps.spentBeforeUsd ?? 0);
  // o que resta do teto do turno para ESTA rodada
  const ceiling = (deps.maxTurnCostUsd ?? TURN_MAX_COST_USD) - spentBefore;
  let used = false;
  const evidence: PortfolioEvidence[] = [];
  let t: TurnGeneratorTelemetry = Object.freeze({
    status: "idle",
    blockCode: null,
    estimatedInputTokens: null,
    calls: 0,
    inputTokens: 0,
    outputTokens: 0,
    costUsd: 0,
    latencyMs: 0,
    error: null,
    imagesSent: 0,
    imagesNotLoaded: 0,
  });
  const block = (code: TurnGeneratorStopCode): never => {
    t = Object.freeze({ ...t, status: "blocked", blockCode: code });
    throw new TurnGeneratorStop(code);
  };
  return {
    modelId: deps.modelId,
    async generate(prompt, signal) {
      if (used) block("generator_reused");
      used = true;
      const spec = modelSpec(deps.modelId);
      if (!spec) block("model_unregistered");
      if (signal.aborted || deps.remainingMs() <= 0) block("deadline_expired");
      const textBound = turnInputTokenBound(prompt);
      t = Object.freeze({ ...t, estimatedInputTokens: textBound });
      // pior caso do turno: toda a entrada (limite superior) + todo o teto de saída
      const minOut = Math.min(deps.minOutputTokens ?? deps.maxOutputTokens, deps.maxOutputTokens);
      const fitsWith = (inputTokens: number, out: number) => estimateCostUsd(spec!, inputTokens, out) <= ceiling;
      const fits = (inputTokens: number) => fitsWith(inputTokens, minOut);
      if (textBound <= 0 || !fits(textBound)) block("budget_turn_exceeded");

      // visão: fotos do hóspede (falha ao carregar ⇒ só texto + aviso; nunca derruba a geração)
      let vision: TurnVisionInput = NO_VISION;
      if (deps.loadVision) {
        try {
          // leitura das fotos com prazo próprio (8 s): estourou ⇒ segue só com texto e o aviso
          vision = await withTimeout(deps.loadVision(), VISION_LOAD_TIMEOUT_MS);
        } catch {
          if (signal.aborted || deps.remainingMs() <= 0) block("deadline_expired");
          vision = { images: [], failed: [{ ref: null, at: null }] };
        }
      }
      const base: LlmMessage[] = [{ role: "system", content: prompt.system }, ...prompt.messages];
      const attached = attachVision(base, vision, textBound, fits);
      const bound = attached.bound;
      t = Object.freeze({
        ...t,
        estimatedInputTokens: bound,
        imagesSent: attached.sent,
        imagesNotLoaded: attached.notLoaded,
      });
      if (!fits(bound)) block("budget_turn_exceeded");
      // guarda-corpo financeiro externo: teto de saída cheio se couber no teto de custo do turno; senão o recuo
      let outputTokens = fitsWith(bound, deps.maxOutputTokens) ? deps.maxOutputTokens : minOut;

      // ferramentas de consulta (Google Places / rotas): só se as DUAS chamadas couberem no teto do turno
      let toolCtx: GuestToolContext | null = null;
      if (deps.loadToolContext) {
        try {
          toolCtx = await deps.loadToolContext();
        } catch {
          if (signal.aborted || deps.remainingMs() <= 0) block("deadline_expired");
          toolCtx = null;
        }
      }
      // Etapa 2.1B · Fase 2 (v7, chave ligada): a tabela de handles DESTA tentativa vai às ferramentas (carimbo)
      if (toolCtx && prompt.unitHandles) toolCtx = { ...toolCtx, unitHandles: prompt.unitHandles };
      let tools: LlmToolSpec[] = toolSpecsFor(toolCtx, deps.toolAvailability ?? externalToolAvailability());
      // M7.5.36: sem tempo para a busca web mais uma geração completa, ela nem é oferecida (a final já tem reserva própria)
      if (!webSearchFitsTime(deps.remainingMs() - TURN_FINAL_CALL_RESERVE_MS)) tools = tools.filter((x) => x.name !== "search_web");
      if (tools.length > 0) {
        const twoCalls = (out: number) =>
          estimateCostUsd(spec!, bound, out) + estimateCostUsd(spec!, bound + TURN_TOOL_ROUND_RESERVE_TOKENS, out) <= ceiling;
        if (twoCalls(deps.maxOutputTokens)) outputTokens = deps.maxOutputTokens;
        else if (twoCalls(minOut)) outputTokens = minOut;
        else tools = []; // não cabe: segue sem ferramentas, como antes
      }
      t = Object.freeze({
        ...t,
        reasoningEffort: deps.reasoningEffort,
        maxOutputTokens: outputTokens,
        toolsOffered: tools.map((x) => x.name),
        toolRounds: 0,
        toolCalls: 0,
        toolFailures: 0,
      });
      if (!(await deps.beforeNetwork())) block("superseded");
      if (signal.aborted || deps.remainingMs() <= 0) block("deadline_expired");

      const t0 = now();
      let calls = 0;
      let usage: LlmUsage = { inputTokens: 0, outputTokens: 0, reasoningTokens: 0, totalTokens: 0, source: "none" };
      let cost = 0;
      let lastModel: string | undefined;
      let hedged = false;
      const account = (r: Awaited<ReturnType<typeof generateGuestLlm>>) => {
        const u = r.telemetry.usage;
        calls += r.telemetry.attempts;
        lastModel = r.telemetry.model;
        if (u.source !== "none") {
          usage = {
            inputTokens: usage.inputTokens + u.inputTokens,
            outputTokens: usage.outputTokens + u.outputTokens,
            reasoningTokens: usage.reasoningTokens + u.reasoningTokens,
            totalTokens: usage.totalTokens + u.totalTokens,
            source: u.source,
          };
        }
        // o Gateway já devolve o custo de TODAS as tentativas da chamada pelo preço do catálogo: recusa sem consumo
        // vale zero e resultado incerto (prazo, cancelamento, queda) vale o pior caso reservado. É o valor do livro.
        cost += r.telemetry.costUsd;
      };
      const settle = (status: "called" | "failed", error: LlmErrorCode | null) => {
        t = Object.freeze({
          ...t,
          status,
          model: lastModel,
          calls,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          costUsd: Math.round(cost * 1e8) / 1e8,
          latencyMs: Math.max(0, Math.round(now() - t0)),
          error,
          hedged,
        });
      };
      type GatewayResult = Awaited<ReturnType<typeof generateGuestLlm>>;
      const single = (model: string, messages: LlmMessage[], toolChoice: "auto" | "none" | null, sg: AbortSignal) =>
        generateGuestLlm(
          {
            purpose: "guest_reply",
            model,
            messages,
            maxOutputTokens: outputTokens,
            reasoningEffort: deps.reasoningEffort,
            responseFormat: "json",
            timeoutMs: Math.max(1_000, Math.min(deps.callTimeoutMs ?? TURN_STAGE_MAX_MS, Math.floor(deps.remainingMs()))),
            signal: sg,
            traceId: deps.traceId,
            cost: deps.cost,
            ...(tools.length > 0 && toolChoice ? { tools, toolChoice } : {}),
          },
          { provider: deps.provider, log: deps.log, ...(deps.breaker ? { breaker: deps.breaker } : {}) },
        );
      // Flash como titular (10/11/2026): já responde em ~2 s; corrida paralela ou segunda tentativa só somaria custo.
      const hedgeId =
        deps.hedge === false || deps.modelId === GUEST_AI_RESERVE_MODEL ? null : guestFallbackModel(deps.modelId);
      const hedgeSpec = hedgeId ? modelSpec(hedgeId) : null;
      /** Uma chamada com corrida protegida: Titular; se demorar, Reserva em paralelo; vale a 1ª resposta válida. */
      const call = async (messages: LlmMessage[], toolChoice: "auto" | "none" | null, inBound: number): Promise<GatewayResult> => {
        const usable = (r: GatewayResult) => r.ok && (r.finishReason === "stop" || r.finishReason === "tool_calls");
        // o Reserva só corre se o pior caso das DUAS chamadas couber no teto do turno
        const hedgeFits =
          !!hedgeSpec &&
          cost + estimateCostUsd(spec!, inBound, outputTokens) + estimateCostUsd(hedgeSpec, inBound, outputTokens) <= ceiling * TURN_HEDGE_CEILING_FACTOR;
        /** Titular falhou (sem corrida): tenta o Reserva UMA vez, se houver tempo e o custo REAL couber. */
        const fallbackAfterFailure = async (failed: GatewayResult): Promise<GatewayResult> => {
          if (failed.ok || !hedgeSpec || !hedgeId) return failed;
          if (tools.length > 0 && toolChoice) return failed; // rodada de ferramentas: falha continua sendo falha
          if (!FALLBACK_AFTER_CODES.has(failed.error.code)) return failed;
          if (signal.aborted || deps.remainingMs() < TURN_HEDGE_MIN_BUDGET_MS) return failed;
          if (cost + estimateCostUsd(hedgeSpec, inBound, outputTokens) > ceiling * TURN_HEDGE_CEILING_FACTOR) return failed;
          hedged = true;
          const r2 = await single(hedgeId, messages, toolChoice, signal);
          account(r2);
          return r2.ok ? r2 : failed;
        };
        if (!hedgeFits) {
          const r = await single(deps.modelId, messages, toolChoice, signal);
          account(r);
          return fallbackAfterFailure(r);
        }
        type Run = { who: "primary" | "hedge"; r: GatewayResult; ctrl: AbortController };
        const ctrls = { primary: new AbortController(), hedge: new AbortController() };
        const onParent = () => {
          ctrls.primary.abort();
          ctrls.hedge.abort();
        };
        signal.addEventListener("abort", onParent, { once: true });
        let timer: ReturnType<typeof setTimeout> | undefined;
        const run = (who: Run["who"], model: string): Promise<Run> =>
          single(model, messages, toolChoice, ctrls[who].signal).then((r) => ({ who, r, ctrl: ctrls[who] }));
        try {
          const pA = run("primary", deps.modelId);
          const waited = await Promise.race([
            pA,
            new Promise<null>((resolve) => {
              timer = setTimeout(() => resolve(null), hedgeDelayMs(deps.remainingMs()));
            }),
          ]);
          if (waited || deps.remainingMs() < TURN_HEDGE_MIN_BUDGET_MS || signal.aborted) {
            const a = waited ?? (await pA);
            account(a.r);
            return fallbackAfterFailure(a.r);
          }
          hedged = true;
          const pB = run("hedge", hedgeId!);
          const first = await Promise.race([pA, pB]);
          const other = first.who === "primary" ? pB : pA;
          if (usable(first.r)) {
            // vence a primeira válida; a outra é cancelada e o que ela já custou entra na conta
            (first.who === "primary" ? ctrls.hedge : ctrls.primary).abort();
            account((await other).r);
            account(first.r);
            return first.r;
          }
          const second = await other;
          account(first.r);
          account(second.r);
          if (usable(second.r)) return second.r;
          return first.who === "primary" ? first.r : second.r;
        } finally {
          clearTimeout(timer);
          signal.removeEventListener("abort", onParent);
        }
      };

      // MULTI-HOP (02/12/2026): até `MAX_TOOL_ROUNDS` rodadas de consulta. A 1ª chamada oferece as ferramentas; cada
      // rodada executa os pedidos e decide se a chamada seguinte ainda pode consultar (`auto`) ou é a resposta final
      // (`none`): há rodada sobrando, sobra tempo para ela E para a resposta final, e o custo de mais uma consulta e
      // da final cabe no teto. Atingido o teto de rodadas, a chamada seguinte é sempre a final, sem ferramentas.
      let messages: LlmMessage[] = attached.messages;
      let choice: "auto" | "none" = "auto";
      let rounds = 0;
      let totalCalls = 0;
      let totalFailures = 0;
      const callCounts = new Map<string, number>(); // teto de chamadas por ferramenta vale no TURNO
      // custo EXATO da próxima chamada final com estas mensagens
      const fitsRest = (msgs: LlmMessage[]) => cost + estimateCostUsd(spec!, messagesTokenBound(msgs), outputTokens) <= ceiling;
      // mais uma rodada: a chamada com ferramentas E, depois dela, a final com a reserva de mais resultados
      const fitsAnotherRound = (msgs: LlmMessage[]) => {
        const b = messagesTokenBound(msgs);
        return cost + estimateCostUsd(spec!, b, outputTokens) + estimateCostUsd(spec!, b + TURN_TOOL_ROUND_RESERVE_TOKENS, outputTokens) <= ceiling;
      };
      let res = await call(messages, choice, bound);
      for (;;) {
        if (!res.ok) {
          settle("failed", res.error.code);
          throw new TurnGeneratorStop("gateway_failed");
        }
        const asksTools = res.finishReason === "tool_calls" && !!res.toolCalls && res.toolCalls.length > 0;
        if (choice === "none" || !asksTools) {
          // resposta final: na chamada sem ferramentas só vale término normal (como antes)
          if (choice === "none" && rounds > 0 && res.finishReason !== "stop") {
            settle("failed", "invalid_response");
            throw new TurnGeneratorStop("gateway_failed");
          }
          settle("called", null);
          return res.text;
        }

        // ferramentas: executadas em paralelo com prazo próprio, falha nunca derruba o turno; nunca comem o tempo
        // da resposta final (sobra sempre `TURN_FINAL_CALL_RESERVE_MS`)
        const outcomes: ToolCallOutcome[] = await executeToolCalls(res.toolCalls!, toolCtx!, {
          http: deps.toolHttp ?? productionMapsHttp,
          external: deps.toolExternal ?? productionExternalHttp,
          signal,
          remainingMs: () => deps.remainingMs() - TURN_FINAL_CALL_RESERVE_MS,
          callCounts,
        });
        // M7.5.36 2A: a consulta é observada logo depois de executada, antes de qualquer saída por prazo, orçamento ou
        // mensagem nova; `entregue` só vira verdadeiro quando o resultado de fato vai ao modelo
        if (deps.onToolUse) {
          for (const o of outcomes) {
            try {
              deps.onToolUse(o);
            } catch {
              /* silent — o registro da consulta nunca derruba o turno */
            }
          }
        }
        rounds += 1;
        totalCalls += outcomes.length;
        totalFailures += outcomes.filter((o) => !o.ok).length;
        t = Object.freeze({ ...t, toolRounds: rounds, toolCalls: totalCalls, toolFailures: totalFailures });
        if (signal.aborted || deps.remainingMs() <= 0) {
          settle("failed", null);
          block("deadline_expired");
        }
        const assistant: LlmMessage = { role: "assistant", content: res.text, toolCalls: res.toolCalls };
        const base = [...messages, assistant];
        const withResults = (contentOf: (o: ToolCallOutcome) => string): LlmMessage[] => [
          ...base,
          ...outcomes.map((o): LlmMessage => ({ role: "tool", toolCallId: o.callId, content: contentOf(o) })),
        ];
        let next = withResults((o) => o.content);
        let delivered = true;
        choice =
          rounds < MAX_TOOL_ROUNDS && deps.remainingMs() >= TURN_FINAL_CALL_RESERVE_MS + TURN_EXTRA_ROUND_MIN_MS && fitsAnotherRound(next)
            ? "auto"
            : "none";
        if (choice === "none" && !fitsRest(next)) {
          // a final não cabe no que resta do teto: os resultados DESTA rodada viram `indisponivel`
          next = withResults(() => JSON.stringify({ ok: false, erro: "indisponivel" }));
          delivered = false; // o modelo não vê estes resultados ⇒ não são evidência de unidade
          if (!fitsRest(next)) {
            settle("failed", null);
            block("budget_turn_exceeded");
          }
        }
        if (!(await deps.beforeNetwork())) {
          settle("failed", null);
          block("superseded");
        }
        messages = next;
        if (delivered && deps.onToolDelivered) {
          try {
            deps.onToolDelivered(outcomes);
          } catch {
            /* silent — o registro da consulta nunca derruba o turno */
          }
        }
        if (delivered) for (const o of outcomes) if (o.ok && o.unitEvidence) evidence.push(o.unitEvidence);
        res = await call(messages, choice, messagesTokenBound(messages));
      }
    },
    telemetry: () => t,
    unitEvidence: () => evidence.slice(),
  };
}

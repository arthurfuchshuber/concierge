/**
 * Camada única de acesso ao Lovable AI Gateway, usada por funcionalidades
 * CONVENCIONAIS do SaaS (tradução, City Pulse, dica do dia, documentos,
 * contratos, transcrição) e pelo Assistente do Painel (`src/lib/assistant/`).
 *
 * Isola o transporte (chat completions vs Responses API), o streaming e o
 * round-trip de tool calling. Nenhum outro arquivo deve chamar o gateway
 * diretamente. NÃO faz parte da IA de atendimento ao hóspede (removida em
 * 01/11/2026); a nova arquitetura de atendimento não deve nascer daqui.
 *
 * CUSTO (Etapa Financeira 1): toda chamada declara a origem do custo (`cost`) e sai por `meteredFetch`, que abre
 * cada tentativa HTTP no livro de custos antes da rede e a liquida com o consumo informado. Sem registro, não sai.
 */
import { toStrictSchema } from "./strict-schema";
import { estimateCostUsd, fallbackModel, isResponsesModel, modelFor, shouldFallback, type AiTask } from "./models";
import { cached, cacheKeyOf } from "./cache.server";
import type { AiCostContext } from "@/lib/ai-cost/ledger";
import { AI_GATEWAY_BASE_URL as BASE, AiCostLedgerError, meteredFetch, readUsageFromBody, requestBytes } from "@/lib/ai-cost/metered-fetch.server";
import { catalogSpec } from "@/lib/ai-core/catalog";
import type { LlmContentPart, LlmMessage } from "@/lib/ai-core/contracts";
import { createLovableGatewayAgentProvider } from "@/lib/ai-core/providers/lovable-gateway.server";
import type { FetchLike } from "@/lib/ai-core/providers/types";
import { serializeAgentToolResult } from "@/lib/ai-core/tool-result";
import { runToolAgent, ToolAgentProviderError, type SynthesisOutcome } from "@/lib/ai-core/tool-agent";
import type { ReserveSwitch } from "@/lib/ai-core/reserve";
import { usablePrimary } from "@/lib/ai-core/router/primary";
import { sharedBreaker, type CircuitBreaker } from "@/lib/ai-core/router/breaker";
import {
  initialRoute,
  ROUTER_ESCALATION_MODEL,
  ROUTER_PRIMARY_MODEL,
  type InitialReason,
  type RouteDecision,
} from "@/lib/ai-core/router/policy";

export type Usage = { inputTokens: number; outputTokens: number; costUsd: number };

export const EMPTY_USAGE: Usage = { inputTokens: 0, outputTokens: 0, costUsd: 0 };

export function mergeUsage(a: Usage, b: Usage): Usage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    costUsd: a.costUsd + b.costUsd,
  };
}

function apiKey(): string {
  const key = process.env.LOVABLE_API_KEY;
  if (!key) throw new Error("LOVABLE_API_KEY não configurada.");
  return key;
}

export class AiGatewayError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "AiGatewayError";
  }
}

function throwForStatus(status: number, body: string): never {
  if (status === 429) throw new AiGatewayError(429, "Muitas requisições de IA em pouco tempo.");
  if (status === 402) throw new AiGatewayError(402, "Créditos de IA esgotados.");
  console.error("[ai-gateway] erro", status, body.slice(0, 500));
  throw new AiGatewayError(status, "Serviço de IA indisponível no momento.");
}

/** Uma nova tentativa curta em falha transitória (5xx ou queda de rede); cada tentativa vai ao livro de custos. */
const RETRY = { retries: 1, backoffMs: 400 } as const;

// ───────────────────────── Chat completions (modelos não-OpenAI) ─────────────────────────

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

async function chatTextOnce(
  task: AiTask,
  messages: ChatMessage[],
  opts: { json?: boolean; signal?: AbortSignal; modelOverride?: string; cost: AiCostContext },
): Promise<{ text: string; usage: Usage; model: string }> {
  const model = opts.modelOverride ?? modelFor(task);

  // Modelos OpenAI são servidos pela Responses API (streaming obrigatório).
  if (isResponsesModel(model)) {
    const system = messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n\n");
    const run = await runAgent({
      task,
      instructions: opts.json
        ? `${system}\n\nResponda APENAS com JSON válido, sem cercas de código.`
        : system,
      input: messages
        .filter((m) => m.role !== "system")
        .map((m) => ({
          type: "message",
          role: m.role,
          content: [
            { type: m.role === "assistant" ? "output_text" : "input_text", text: m.content },
          ],
        })),
      tools: [],
      maxSteps: 1,
      reasoningEffort: "auto",
      signal: opts.signal,
      modelOverride: model,
      cost: opts.cost,
    });
    return { text: run.text, usage: run.usage, model: run.model };
  }

  const body = JSON.stringify({
    model,
    messages,
    ...(opts.json ? { response_format: { type: "json_object" } } : {}),
  });
  const { res } = await meteredFetch(
    `${BASE}/chat/completions`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "Lovable-API-Key": apiKey() },
      // Classificação/validação são curtas por natureza, mas o corte não pode
      // ser apertado: um pico do provedor virava resposta perdida para o
      // hóspede. 120s é folga larga, não um relógio disputando com o modelo.
      signal: opts.signal ?? AbortSignal.timeout(120_000),
      body,
    },
    { cost: opts.cost, model, wire: "chat", inputTokenBound: requestBytes(body) },
    RETRY,
  );
  if (!res.ok) throwForStatus(res.status, await res.text().catch(() => ""));

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const inputTokens = json.usage?.prompt_tokens ?? 0;
  const outputTokens = json.usage?.completion_tokens ?? 0;
  return {
    text: (json.choices?.[0]?.message?.content ?? "").trim(),
    model,
    usage: {
      inputTokens,
      outputTokens,
      costUsd: estimateCostUsd(model, inputTokens, outputTokens),
    },
  };
}

/** Chat com modelo reserva automático (ver `FALLBACK_MODELS`). `model` no retorno diz qual respondeu. */
export async function chatText(
  task: AiTask,
  messages: ChatMessage[],
  opts: { json?: boolean; signal?: AbortSignal; cost: AiCostContext },
): Promise<{ text: string; usage: Usage; model: string }> {
  try {
    return await chatTextOnce(task, messages, opts);
  } catch (err) {
    // sem registro no livro não há chamada: trocar de modelo não muda isso
    if (err instanceof AiCostLedgerError) throw err;
    const status = err instanceof AiGatewayError ? err.status : undefined;
    const backup = fallbackModel(modelFor(task));
    if (!backup || opts.signal?.aborted || !shouldFallback(status)) throw err;
    console.error("[ai-gateway] modelo principal falhou, usando reserva", modelFor(task), "→", backup);
    return chatTextOnce(task, messages, { ...opts, modelOverride: backup });
  }
}

/** Chat com saída JSON. Retorna `null` quando o modelo devolve algo inválido. */
export async function chatJson<T>(
  task: AiTask,
  messages: ChatMessage[],
  opts: { signal?: AbortSignal; cost: AiCostContext },
): Promise<{ data: T | null; usage: Usage; model: string }> {
  const { text, usage, model } = await chatText(task, messages, {
    json: true,
    signal: opts.signal,
    cost: opts.cost,
  });
  try {
    const cleaned = text
      .replace(/^```(?:json)?/i, "")
      .replace(/```$/, "")
      .trim();
    return { data: JSON.parse(cleaned) as T, usage, model };
  } catch {
    return { data: null, usage, model };
  }
}

// ───────────────────────── Embeddings ─────────────────────────

/**
 * O modelo de embeddings do gateway aceita apenas UM texto por requisição
 * (lotes retornam 404). Compensamos com concorrência controlada.
 */
const EMBED_CONCURRENCY = 6;

export async function embedTexts(texts: string[], cost: AiCostContext): Promise<{ vectors: number[][]; usage: Usage }> {
  const model = modelFor("embeddings");
  const vectors: number[][] = new Array(texts.length).fill(null).map(() => [] as number[]);
  let usage = EMPTY_USAGE;

  async function embedAt(index: number): Promise<void> {
    const body = JSON.stringify({ model, input: texts[index] });
    const { res } = await meteredFetch(
      `${BASE}/embeddings`,
      { method: "POST", headers: { "Content-Type": "application/json", "Lovable-API-Key": apiKey() }, body },
      // embedding não gera saída: o pior caso é a própria entrada
      { cost, model, wire: "embeddings", inputTokenBound: requestBytes(body), maxOutputTokens: 0 },
      RETRY,
    );
    if (!res.ok) throwForStatus(res.status, await res.text().catch(() => ""));
    const json = (await res.json()) as {
      data?: Array<{ embedding?: number[] }>;
      usage?: { prompt_tokens?: number };
    };
    vectors[index] = json.data?.[0]?.embedding ?? [];
    const inputTokens = json.usage?.prompt_tokens ?? 0;
    usage = mergeUsage(usage, {
      inputTokens,
      outputTokens: 0,
      costUsd: estimateCostUsd(model, inputTokens, 0),
    });
  }

  for (let i = 0; i < texts.length; i += EMBED_CONCURRENCY) {
    const slice = texts.slice(i, i + EMBED_CONCURRENCY).map((_, k) => embedAt(i + k));
    await Promise.all(slice);
  }

  return { vectors, usage };
}

/** Validade do embedding em cache: a mesma frase gera sempre o mesmo vetor. */
const EMBED_CACHE_TTL_MS = 30 * 60 * 1000;

export async function embedOne(text: string, cost: AiCostContext): Promise<{ vector: number[] | null; usage: Usage }> {
  // Perguntas frequentes chegam repetidas palavra por palavra de hóspedes
  // diferentes. O vetor de uma frase é determinístico — recalcular é pagar de
  // novo pelo mesmo resultado. O custo só é contabilizado na primeira vez.
  const key = `embed:${cacheKeyOf(text)}`;
  let missUsage = EMPTY_USAGE;
  const vector = await cached(key, EMBED_CACHE_TTL_MS, async () => {
    const { vectors, usage } = await embedTexts([text], cost);
    missUsage = usage;
    return vectors[0] ?? null;
  });
  return { vector, usage: missUsage };
}

// ───────────────────────── Responses API (modelos OpenAI, com tool calling) ─────────────────────────

export type AgentTool = {
  name: string;
  description: string;
  /** JSON Schema estrito: additionalProperties false, todas as props em `required`. */
  parameters: Record<string, unknown>;
  execute: (args: Record<string, unknown>) => Promise<unknown>;
};

type ResponsesItem = Record<string, unknown> & { type?: string };

type ResponsesPayload = {
  output?: ResponsesItem[];
  output_text?: string;
  usage?: { input_tokens?: number; output_tokens?: number };
  status?: string;
};

/**
 * `onTextDelta` repassa cada pedaço de texto ASSIM QUE ELE CHEGA.
 *
 * Os eventos já chegavam — `response.output_text.delta`, token a token — e
 * eram jogados num buffer que só era lido no fim. Era exatamente por isso que
 * a resposta parecia lenta comparada ao ChatGPT: não é que lá o modelo seja
 * mais rápido, é que lá a primeira palavra aparece em ~300ms e continua
 * saindo, enquanto aqui a tela ficava vários segundos em branco e depois
 * despejava o texto pronto. Mesmo tempo total, percepção oposta.
 *
 * O callback nunca pode derrubar a chamada: quem escuta é uma conexão SSE que
 * pode cair no meio (o hóspede fecha a aba). Por isso o try/catch mudo.
 */
async function postResponses(
  body: { model: string } & Record<string, unknown>,
  cost: AiCostContext,
  signal?: AbortSignal,
  onTextDelta?: (delta: string) => void,
): Promise<ResponsesPayload> {
  const payload = JSON.stringify(body);
  // resposta em fluxo: o consumo só chega no evento final, então a liquidação é feita aqui, depois de ler tudo
  const { res, settle } = await meteredFetch(
    `${BASE}/responses`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "Lovable-API-Key": apiKey() },
      signal,
      body: payload,
    },
    { cost, model: body.model, wire: "responses", inputTokenBound: requestBytes(payload) },
    { ...RETRY, deferSettle: true },
  );
  if (!res.ok) throwForStatus(res.status, await res.text().catch(() => ""));
  if (!res.body) {
    await settle({ outcome: "error", consumption: "unknown", errorCode: "empty_body" });
    throw new AiGatewayError(502, "Resposta vazia do serviço de IA.");
  }
  try {
    const completed = await readResponsesStream(res.body, onTextDelta);
    const read = completed.payload ? readUsageFromBody(completed.payload, "responses") : null;
    await settle(
      read
        ? { outcome: "ok", consumption: "measured", usageSource: "provider", usage: read.usage, providerCostUsd: read.providerCostUsd, providerCostSource: read.providerCostUsd ? "gateway_response_usage" : null }
        : // o fluxo terminou sem o evento final com o consumo: custo desconhecido, nunca estimado por fora
          { outcome: "ok", consumption: "unknown", errorCode: "usage_not_reported" },
    );
    return completed.payload ?? { output: [], output_text: completed.text };
  } catch (err) {
    await settle({ outcome: signal?.aborted ? "aborted" : "error", consumption: "unknown", errorCode: signal?.aborted ? "aborted" : "stream_failed" });
    throw err;
  }
}

async function readResponsesStream(
  stream: ReadableStream<Uint8Array>,
  onTextDelta?: (delta: string) => void,
): Promise<{ payload: ResponsesPayload | null; text: string }> {

  // A Responses API sempre roda em streaming (runs de raciocínio estouram o
  // timeout de request quando bufferizadas). Acumulamos os eventos SSE e
  // usamos o payload terminal `response.completed`.
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let completed: ResponsesPayload | null = null;
  let textFallback = "";

  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const raw = line.slice(5).trim();
      if (!raw || raw === "[DONE]") continue;
      try {
        const evt = JSON.parse(raw) as {
          type?: string;
          delta?: string;
          response?: ResponsesPayload;
        };
        if (evt.type === "response.output_text.delta" && typeof evt.delta === "string") {
          textFallback += evt.delta;
          if (onTextDelta) {
            try {
              onTextDelta(evt.delta);
            } catch {
              /* quem escuta pode ter ido embora — nunca derruba a geração */
            }
          }
        } else if (
          (evt.type === "response.completed" || evt.type === "response.incomplete") &&
          evt.response
        ) {
          completed = evt.response;
        }
      } catch {
        /* evento parcial — ignora */
      }
    }
  }

  return { payload: completed, text: textFallback };
}

export type AgentToolCall = {
  name: string;
  args: Record<string, unknown>;
  result: unknown;
  durationMs?: number;
  /** Quantas ferramentas rodaram em paralelo nesta rodada. */
  parallelBatch?: number;
};

export type AgentRun = {
  text: string;
  toolCalls: AgentToolCall[];
  usage: Usage;
  model: string;
  steps: number;
  /** Só no turno orquestrado: por que parou antes da resposta (`null` = terminou). */
  stop?: AgentStop | null;
  /** Só no turno orquestrado: o texto é um fechamento parcial (Confirmado / Pendente / Indisponível). */
  partial?: boolean;
  /** Só no turno orquestrado: síntese final feita, pulada por falta de tempo, ou não se aplica. */
  /** `empty` e `failed` só no laço da fundação comum (`ai-core/tool-agent.ts`). */
  synthesis?: SynthesisOutcome | null;
  /** Só no `ai-core` (7.2.10-A3): trocas para o modelo reserva neste turno. */
  reserveSwitches?: ReserveSwitch[];
  /** Só com o router (C.2): rota inicial e decisões do turno. */
  route?: AgentRouteResult;
};

/** C.2: entrada do Router Elástico (só `ai-core`, só com a chave `ASSISTANT_AI_ROUTER`). */
export interface AgentRouterInput {
  /** Categoria de origem (`categoryOf` em `assistant/reasoning.ts`). */
  category: string;
  /** Modelo principal do turno (`router/primary.ts`); ausente = Gemini 3.8 Flash. */
  primaryModel?: string;
  /** Sinal FORTE de entrada (B2.1). */
  strong: boolean;
  contextTokens: number;
  /** O que já era conhecido antes das ferramentas (mensagem + contexto), só para a prova de dependência. */
  initialContext: string;
  /** Base elástica (`ai-core/elasticity.ts`): o próprio modelo decide quando passar ao outro. */
  modelDecides?: boolean;
  /** Padrão: o circuito compartilhado da instância. */
  breaker?: CircuitBreaker;
  /** Rota inicial, assim que decidida (antes de qualquer chamada), e cada decisão do turno. */
  onRoute?: (e: { kind: "initial"; model: string | null; reason: InitialReason } | { kind: "decision"; decision: RouteDecision }) => void;
}

export interface AgentRouteResult {
  initial: { model: string | null; reason: InitialReason };
  decisions: RouteDecision[];
}

/**
 * Executa o agente (Responses API) com round-trip completo de ferramentas.
 * O modelo decide quais tools acionar; executamos e devolvemos os resultados
 * até que ele produza a resposta final.
 */
async function runAgentOnce(params: {
  task?: AiTask;
  modelOverride?: string;
  instructions: string;
  input: ResponsesItem[];
  tools: AgentTool[];
  maxSteps?: number;
  /** Origem do custo (vai ao livro de custos em cada passo do agente). */
  cost: AiCostContext;
  /** `auto` = não fixa o esforço: o modelo dosa o raciocínio sozinho. Ausente = `max` (assistente do painel). */
  reasoningEffort?: "auto" | "low" | "medium" | "high" | "xhigh" | "max";
  signal?: AbortSignal;
  /**
   * Recebe o texto da resposta conforme ele é escrito, para a interface poder
   * mostrar em vez de esperar. Ver `postResponses`.
   *
   * O agente pode dar VÁRIAS voltas (uma por rodada de ferramentas), e cada
   * volta pode escrever texto. Por isso vem junto o número do passo: quem
   * escuta descarta o que veio de um passo anterior quando um novo começa a
   * escrever — senão o preâmbulo de uma rodada intermediária ficaria colado na
   * resposta final.
   */
  onTextDelta?: (delta: string, step: number) => void;
  /**
   * Medição de cada chamada ao modelo (M7.2 7.2.1-B): passo, duração e se terminou. Só observa; nunca muda o
   * fluxo, e um erro dentro dela é engolido.
   */
  onModelCall?: (call: ModelCallTiming) => void;
  /**
   * Orquestração do turno (M7.2 · 7.2.2 + 7.2.4). Ausente = comportamento anterior, idêntico. Presente: esforço
   * por etapa, prazo por chamada dentro do orçamento do turno, repetição só da GERAÇÃO que estourou o prazo
   * (ferramenta já executada nunca roda de novo), síntese final opcional e fechamento parcial quando o tempo acaba.
   */
  orchestration?: AgentOrchestration;
  /**
   * 7.2.10-A2: `ai-core` = laço da fundação comum (`runToolAgent`, estado neutro, transporte de `ai-core`); ausente ou
   * `legacy` = este laço, sem nenhuma mudança. Só o Assistente do Painel escolhe, pela chave `ASSISTANT_AI_CORE`.
   */
  engine?: AgentEngine;
  /** 7.2.10-A3 (só `ai-core`): cada troca para o modelo reserva, para o rastro do turno. */
  onReserve?: (s: ReserveSwitch) => void;
  /** C.2 (só `ai-core`): Router Elástico. Ausente = modelo fixo, igual à A3. */
  router?: AgentRouterInput;
}): Promise<AgentRun> {
  const model = params.modelOverride ?? modelFor(params.task ?? "internal");
  const orch = params.orchestration;
  const timed = async <T>(
    step: number,
    final: boolean,
    fn: () => Promise<T>,
    extra: { effort?: string; isTimedOut?: () => boolean } = {},
  ): Promise<T> => {
    const t0 = Date.now();
    const report = (ok: boolean, u?: { input_tokens?: number; output_tokens?: number } | null) => {
      try {
        params.onModelCall?.({
          step,
          final,
          model,
          ms: Date.now() - t0,
          ok,
          inputTokens: u?.input_tokens ?? null,
          outputTokens: u?.output_tokens ?? null,
          ...(extra.effort ? { effort: extra.effort } : {}),
          ...(extra.isTimedOut?.() ? { timedOut: true } : {}),
        });
      } catch {
        /* medição nunca derruba o turno */
      }
    };
    try {
      const out = await fn();
      report(true, (out as { usage?: { input_tokens?: number; output_tokens?: number } } | null)?.usage);
      return out;
    } catch (err) {
      report(false);
      throw err;
    }
  };
  const maxSteps = params.maxSteps ?? 5;
  /**
   * SEM RELÓGIO CONTRA O RACIOCÍNIO (22/09/2026).
   *
   * Aqui havia `AbortSignal.timeout(90_000)`. Com esforço máximo e várias
   * rodadas de ferramentas, um turno legítimo do hóspede passa de 90s — e o
   * relógio cortava o trabalho no meio: o gateway seguia cobrando e o hóspede
   * recebia "não consegui responder agora" (foi o que aconteceu com a Caroline
   * às 08:27 de 22/09). Só o caller cancela, e só quando alguém desiste de
   * verdade; a rota SSE mantém a conexão viva mostrando cada etapa.
   *
   * M7.2 (15/12/2026): o turno ORQUESTRADO (`orchestration`) volta a ter relógio, mas com outro desenho: o prazo
   * de cada chamada sai do orçamento do turno inteiro, a chamada que estoura é repetida uma vez em esforço menor
   * e, sem tempo, o turno fecha com uma resposta parcial honesta em vez de "não consegui".
   */
  const signal = params.signal;

  const toolMap = new Map(params.tools.map((t) => [t.name, t]));
  const toolDefs = params.tools.map((t) => ({
    type: "function",
    name: t.name,
    description: t.description,
    // Contrato estrito sempre fechado: propriedade opcional vira anulável e entra em `required` (ver strict-schema.ts).
    parameters: toStrictSchema(t.parameters),
    strict: true,
  }));

  let input: ResponsesItem[] = [...params.input];
  let usage = EMPTY_USAGE;
  const toolCalls: AgentToolCall[] = [];
  let text = "";
  let steps = 0;
  const readCache = new Map<string, unknown>();
  let lastEndedWithTools = false;

  /**
   * Índice do fluxo de texto entregue à tela: muda a cada chamada ao modelo (inclusive na repetição de uma
   * chamada que estourou o prazo), para a tela descartar o texto da chamada anterior. Sem orquestração é o passo.
   */
  let streamSeq = 0;
  let stop: AgentStop | null = null;
  let textEffort: string | null = null;
  let synthesis: "done" | "skipped" | null = null;

  /**
   * Uma chamada ao modelo sob orquestração: prazo = o menor entre o teto por chamada e o que resta do turno.
   * Estourou: repete UMA vez só a geração, no esforço de repetição, se ainda houver tempo; senão `AgentBudgetStop`.
   */
  const orchestratedCall = async (
    step: number,
    final: boolean,
    effort: string,
    body: (effort: string) => Record<string, unknown> & { model: string },
    allowRetry: boolean,
  ): Promise<ResponsesPayload> => {
    let current = effort;
    for (let attempt = 0; ; attempt += 1) {
      const limit = orch!.budget.callTimeoutMs();
      if (limit === null) throw new AgentBudgetStop("sem_tempo");
      const ctl = new AbortController();
      const onAbort = () => ctl.abort();
      if (signal?.aborted) ctl.abort();
      signal?.addEventListener("abort", onAbort);
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        ctl.abort();
      }, limit);
      streamSeq += 1;
      const seq = streamSeq;
      try {
        return await timed(
          step,
          final,
          () => postResponses(body(current), params.cost, ctl.signal, params.onTextDelta ? (d) => params.onTextDelta?.(d, seq) : undefined),
          { effort: current, isTimedOut: () => timedOut },
        );
      } catch (err) {
        if (!timedOut || signal?.aborted) throw err;
        if (!allowRetry || attempt >= 1) throw new AgentBudgetStop("chamada_lenta");
        current = orch!.policy.retryEffort(current);
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
      }
    }
  };

  const reasoningOf = (effort: string | undefined) =>
    effort === "auto" ? { summary: "auto" } : { effort: effort ?? "max", summary: "auto" };

  for (let step = 0; step < maxSteps; step += 1) {
    steps = step + 1;
    const afterTools = lastEndedWithTools;
    lastEndedWithTools = false;
    const loopBody = (effort: string | undefined) => ({
      model,
      instructions: params.instructions,
      input,
      stream: true,
      store: false,
      ...(toolDefs.length ? { tools: toolDefs, tool_choice: "auto" } : {}),
      reasoning: reasoningOf(effort),
      include: ["reasoning.encrypted_content"],
    });
    let payload: ResponsesPayload;
    let stepEffort: string | undefined = params.reasoningEffort;
    if (orch) {
      stepEffort = orch.policy.effortFor(steps, afterTools);
      try {
        payload = await orchestratedCall(steps, false, stepEffort, loopBody, true);
      } catch (err) {
        if (!(err instanceof AgentBudgetStop)) throw err;
        stop = err.reason;
        steps -= 1;
        lastEndedWithTools = afterTools;
        break;
      }
    } else {
      payload = await timed(steps, false, () => postResponses(
        loopBody(params.reasoningEffort),
        params.cost,
        signal,
        params.onTextDelta ? (d) => params.onTextDelta?.(d, steps) : undefined,
      ));
    }

    const inputTokens = payload.usage?.input_tokens ?? 0;
    const outputTokens = payload.usage?.output_tokens ?? 0;
    usage = mergeUsage(usage, {
      inputTokens,
      outputTokens,
      costUsd: estimateCostUsd(model, inputTokens, outputTokens),
    });

    const output = payload.output ?? [];
    const functionCalls = output.filter((item) => item.type === "function_call");

    const messageText = output
      .filter((item) => item.type === "message")
      .flatMap(
        (item) => (item as { content?: Array<{ type?: string; text?: string }> }).content ?? [],
      )
      .filter((c) => c.type === "output_text")
      .map((c) => c.text ?? "")
      .join("")
      .trim();
    if (messageText) text = messageText;
    else if (!functionCalls.length && payload.output_text) text = payload.output_text.trim();

    if (!functionCalls.length) {
      textEffort = stepEffort ?? null;
      break;
    }

    // Reenviamos os itens retornados (incluindo raciocínio, verbatim) seguidos
    // dos resultados das ferramentas — exigência do contrato stateless.
    input = [...input, ...output];

    // Parallel Tool Calling: ferramentas da mesma rodada são independentes
    // entre si, então executamos todas simultaneamente. A ordem dos outputs
    // é preservada para casar com os `call_id` na ordem original.
    const settled = await Promise.all(
      functionCalls.map(async (call) => {
        const name = String((call as { name?: string }).name ?? "");
        const callId = String((call as { call_id?: string }).call_id ?? "");
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(String((call as { arguments?: string }).arguments ?? "{}"));
        } catch {
          args = {};
        }
        const tool = toolMap.get(name);
        const startedAt = Date.now();
        // Mesma consulta de leitura repetida na mesma resposta: reaproveita.
        const cacheKey = `${name}:${JSON.stringify(args)}`;
        const cacheable = !name.startsWith("preparar_") && !name.startsWith("definir_");
        let result: unknown;
        if (cacheable && readCache.has(cacheKey)) {
          result = readCache.get(cacheKey);
        } else {
          try {
            result = tool ? await tool.execute(args) : { error: `Ferramenta desconhecida: ${name}` };
            if (cacheable) readCache.set(cacheKey, result);
          } catch (err) {
            result = {
              error: err instanceof Error ? err.message : "Falha ao executar a ferramenta.",
            };
          }
        }
        return { name, callId, args, result, durationMs: Date.now() - startedAt };
      }),
    );

    for (const call of settled) {
      toolCalls.push({
        name: call.name,
        args: call.args,
        result: call.result,
        durationMs: call.durationMs,
        parallelBatch: settled.length,
      });
      input.push({
        type: "function_call_output",
        call_id: call.callId,
        output: serializeAgentToolResult(call.result),
      });
    }
    lastEndedWithTools = true;
  }

  const readText = (payload: ResponsesPayload): string =>
    (payload.output ?? [])
      .filter((item) => item.type === "message")
      .flatMap((item) => (item as { content?: Array<{ type?: string; text?: string }> }).content ?? [])
      .filter((c) => c.type === "output_text")
      .map((c) => c.text ?? "")
      .join("")
      .trim() || (payload.output_text ?? "").trim();
  const addUsage = (payload: ResponsesPayload) => {
    const inT = payload.usage?.input_tokens ?? 0;
    const outT = payload.usage?.output_tokens ?? 0;
    usage = mergeUsage(usage, { inputTokens: inT, outputTokens: outT, costUsd: estimateCostUsd(model, inT, outT) });
  };
  /** Chamada final sem ferramentas (síntese ou fechamento parcial), sob o orçamento do turno, sem repetição. */
  const closingCall = async (instructions: string, effort: string): Promise<string | null> => {
    steps += 1;
    const finalStep = steps;
    try {
      const payload = await orchestratedCall(
        finalStep,
        true,
        effort,
        (e) => ({
          model,
          instructions: params.instructions + instructions,
          input,
          stream: true,
          store: false,
          ...(toolDefs.length ? { tools: toolDefs, tool_choice: "none" } : {}),
          reasoning: reasoningOf(e),
          include: ["reasoning.encrypted_content"],
        }),
        false,
      );
      addUsage(payload);
      return readText(payload) || null;
    } catch (err) {
      if (signal?.aborted) throw err;
      if (!(err instanceof AgentBudgetStop)) {
        console.warn("[ai-gateway] chamada final do turno falhou", err instanceof Error ? err.message : err);
      }
      return null;
    }
  };

  if (orch && !signal?.aborted) {
    if (stop || (!text && lastEndedWithTools)) {
      // 7.2.4: o tempo (ou os passos) acabou antes da resposta. Fecha com o que foi confirmado, sem inventar.
      stop ??= "passos";
      text = (await closingCall(orch.partialInstructions, "low")) ?? "";
      return { text, toolCalls, usage, model, steps, stop, partial: true, synthesis: null };
    }
    // 7.2.2: pergunta de categoria máxima que leu dados ganha a síntese no esforço original. Sem tempo para ela,
    // fica a resposta já escrita (completa, num esforço menor) e o rastro registra que a síntese não coube.
    const target = orch.policy.synthesisEffort;
    if (text && target && toolCalls.length > 0 && textEffort !== target) {
      const synthesized = await closingCall(orch.synthesisInstructions, target);
      if (synthesized) {
        text = synthesized;
        synthesis = "done";
      } else synthesis = "skipped";
    }
    return { text, toolCalls, usage, model, steps, stop: null, partial: false, synthesis };
  }

  // Esgotou os passos ainda chamando ferramentas e sem texto: uma rodada final
  // curta, sem ferramentas, para resumir o que achou e perguntar o que falta —
  // em vez de "não consegui responder agora" (25/09/2026).
  if (!text && lastEndedWithTools && !signal?.aborted) {
    try {
      steps += 1;
      const finalStep = steps;
      const payload = await timed(finalStep, true, () => postResponses(
        {
          model,
          instructions:
            params.instructions +
            "\n\nAGORA: não há mais ferramentas nesta resposta. Em até 3 frases, diga o que você encontrou e faça UMA pergunta objetiva sobre o que falta para concluir. Nunca invente dados.",
          input,
          stream: true,
          store: false,
          ...(toolDefs.length ? { tools: toolDefs, tool_choice: "none" } : {}),
          reasoning: { effort: "low", summary: "auto" },
          include: ["reasoning.encrypted_content"],
        },
        params.cost,
        signal,
        params.onTextDelta ? (d) => params.onTextDelta?.(d, finalStep) : undefined,
      ));
      const inT = payload.usage?.input_tokens ?? 0;
      const outT = payload.usage?.output_tokens ?? 0;
      usage = mergeUsage(usage, {
        inputTokens: inT,
        outputTokens: outT,
        costUsd: estimateCostUsd(model, inT, outT),
      });
      text =
        (payload.output ?? [])
          .filter((item) => item.type === "message")
          .flatMap(
            (item) => (item as { content?: Array<{ type?: string; text?: string }> }).content ?? [],
          )
          .filter((c) => c.type === "output_text")
          .map((c) => c.text ?? "")
          .join("")
          .trim() || (payload.output_text ?? "").trim();
    } catch {
      /* segue com o texto vazio; o caller tem a própria frase de apoio */
    }
  }

  return { text, toolCalls, usage, model, steps };
}

export { isResponsesModel };

/** Por que um turno orquestrado parou antes da resposta: tempo do turno, chamada lenta duas vezes, ou passos. */
export type AgentStop = "sem_tempo" | "chamada_lenta" | "passos";

/** Interrupção controlada do turno orquestrado (nunca sai do agente: vira fechamento parcial). */
class AgentBudgetStop extends Error {
  constructor(readonly reason: AgentStop) {
    super(`turno sem tempo: ${reason}`);
  }
}

/** Contrato da orquestração (ver `src/lib/assistant/orchestration.ts`). */
export interface AgentOrchestration {
  policy: {
    effortFor(step: number, afterTools: boolean): NonNullable<Parameters<typeof runAgentOnce>[0]["reasoningEffort"]>;
    retryEffort(effort: string): string;
    synthesisEffort: string | null;
  };
  budget: { callTimeoutMs(): number | null };
  synthesisInstructions: string;
  partialInstructions: string;
}

/** Uma chamada ao modelo dentro do agente (só medição). */
export interface ModelCallTiming {
  step: number;
  /** `true` = rodada final de resumo depois de esgotar os passos. */
  final: boolean;
  model: string;
  ms: number;
  ok: boolean;
  inputTokens: number | null;
  outputTokens: number | null;
  /** Esforço pedido nesta chamada (só no turno orquestrado). */
  effort?: string;
  /** A chamada foi cortada pelo prazo do turno (só no turno orquestrado). */
  timedOut?: boolean;
  /** Chamada atendida sem texto nem ferramenta aproveitável: como o provedor disse que terminou (`ai-core/tool-agent.ts`). */
  emptyFinish?: string;
}

/**
 * Agente com modelo reserva: se o principal cair ANTES de começar a escrever, refaz uma vez no reserva —
 * desde que o reserva também seja servido pela Responses API (só ela tem tool calling aqui). Com o catálogo
 * de dois modelos, o reserva do titular é Gemini: nesse caso o agente NÃO troca, e quem chamou decide
 * (`chatText` refaz no reserva por /chat/completions). Se já havia texto em andamento, não troca no meio.
 */
export async function runAgent(params: Parameters<typeof runAgentOnce>[0]): Promise<AgentRun> {
  let streamed = false;
  const wrapped = params.onTextDelta
    ? { ...params, onTextDelta: (d: string, step: number) => { streamed = true; params.onTextDelta!(d, step); } }
    : params;
  const once = params.engine === "ai-core" ? runAgentCore : runAgentOnce;
  try {
    return await once(wrapped);
  } catch (err) {
    const status = err instanceof AiGatewayError ? err.status : undefined;
    const primary = params.modelOverride ?? modelFor(params.task ?? "internal");
    const backup = fallbackModel(primary);
    if (err instanceof AiCostLedgerError) throw err;
    // o caminho ai-core já faz a própria reserva por dentro (7.2.10-A3, `reserve.ts`): nunca uma segunda por fora
    if (params.engine === "ai-core") throw err;
    if (!backup || !isResponsesModel(backup) || streamed || params.signal?.aborted || !shouldFallback(status)) throw err;
    console.error("[ai-gateway] agente principal falhou, usando reserva", primary, "→", backup);
    return runAgentOnce({ ...params, modelOverride: backup });
  }
}

// ───────────────────────── 7.2.10-A2: o mesmo agente sobre a fundação comum (ai-core) ─────────────────────────

/** Qual laço executa o agente (ver `engine` em `runAgentOnce`). */
export type AgentEngine = "legacy" | "ai-core";

type AgentParams = Parameters<typeof runAgentOnce>[0];

/** Itens de entrada do agente (formato Responses, só mensagens) → mensagens neutras do `ai-core`. */
export function agentInputToMessages(input: readonly ResponsesItem[]): LlmMessage[] {
  return input.map((item, i) => {
    const role = item["role"];
    if (item.type !== "message" || (role !== "user" && role !== "assistant" && role !== "system")) {
      throw new Error(`Entrada do agente não suportada no ai-core (item ${i}: ${String(item.type)}).`);
    }
    const content = item["content"];
    if (typeof content === "string") return { role, content };
    if (!Array.isArray(content)) throw new Error(`Entrada do agente sem conteúdo (item ${i}).`);
    const parts: LlmContentPart[] = content.map((raw) => {
      const p = raw as { type?: string; text?: unknown; image_url?: unknown };
      if ((p.type === "input_text" || p.type === "output_text" || p.type === "text") && typeof p.text === "string")
        return { type: "text", text: p.text };
      if (p.type === "input_image" && typeof p.image_url === "string") return { type: "image_url", image_url: { url: p.image_url } };
      throw new Error(`Parte de conteúdo não suportada no ai-core (item ${i}: ${String(p.type)}).`);
    });
    return { role, content: parts };
  });
}

/** Consumo do fluxo já lido inteiro (evento terminal da Responses API, ou o JSON de chat). */
function usageFromRaw(raw: string, wire: "responses" | "chat") {
  if (wire === "chat") {
    try {
      return readUsageFromBody(JSON.parse(raw), "chat");
    } catch {
      return null;
    }
  }
  let terminal: unknown = null;
  for (const line of raw.split("\n")) {
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") continue;
    try {
      const evt = JSON.parse(data) as { type?: string; response?: unknown };
      if (
        (evt.type === "response.completed" || evt.type === "response.incomplete" || evt.type === "response.failed") &&
        evt.response
      )
        terminal = evt.response;
    } catch {
      /* linha parcial */
    }
  }
  return terminal ? readUsageFromBody(terminal, "responses") : null;
}

/**
 * `fetch` medido para o transporte do `ai-core`: cada tentativa abre no livro de custos ANTES da rede (como no
 * caminho antigo, com a mesma nova tentativa curta) e é liquidada quando o corpo termina de ser lido, com o consumo
 * do evento final. Um erro que o transporte engoliria (livro de custos, rede depois da nova tentativa) fica guardado
 * em `thrown` para ser relançado igual ao caminho antigo.
 */
function meteredAgentFetch(cost: AiCostContext, box: { thrown: unknown }): FetchLike {
  return async (url, init) => {
    box.thrown = null;
    // modelo e formato de CADA pedido (o reserva sai pelo mesmo transporte, com o próprio preço no livro)
    const wire: "responses" | "chat" = url.endsWith("/chat/completions") ? "chat" : "responses";
    let model = "";
    try {
      model = String((JSON.parse(String(init.body ?? "{}")) as { model?: unknown }).model ?? "");
    } catch {
      model = "";
    }
    let opened: Awaited<ReturnType<typeof meteredFetch>>;
    try {
      opened = await meteredFetch(
        url,
        init,
        { cost, model, wire, inputTokenBound: requestBytes(String(init.body ?? "")) },
        { ...RETRY, deferSettle: true },
      );
    } catch (err) {
      box.thrown = err;
      throw err;
    }
    const { res, settle } = opened;
    if (!res.ok) return res; // já liquidada pelo meteredFetch
    if (!res.body) {
      await settle({ outcome: "error", consumption: "unknown", errorCode: "empty_body" });
      return res;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let raw = "";
    const body = new ReadableStream<Uint8Array>({
      async pull(ctrl) {
        try {
          const chunk = await reader.read();
          if (chunk.done) {
            raw += decoder.decode();
            const read = usageFromRaw(raw, wire);
            await settle(
              read
                ? { outcome: "ok", consumption: "measured", usageSource: "provider", usage: read.usage, providerCostUsd: read.providerCostUsd, providerCostSource: read.providerCostUsd ? "gateway_response_usage" : null }
                : { outcome: "ok", consumption: "unknown", errorCode: "usage_not_reported" },
            );
            ctrl.close();
            return;
          }
          raw += decoder.decode(chunk.value, { stream: true });
          ctrl.enqueue(chunk.value);
        } catch (err) {
          const aborted = !!init.signal?.aborted;
          await settle({ outcome: aborted ? "aborted" : "error", consumption: "unknown", errorCode: aborted ? "aborted" : "stream_failed" });
          ctrl.error(err);
        }
      },
      async cancel(reason) {
        await settle({ outcome: "error", consumption: "unknown", errorCode: "stream_cancelled" });
        await reader.cancel(reason).catch(() => undefined);
      },
    });
    return new Response(body, { status: res.status, headers: res.headers });
  };
}

/**
 * O agente sobre a fundação comum: mesmo contrato de entrada e saída de `runAgentOnce`, laço `runToolAgent`,
 * transporte do `ai-core` com `fetch` medido. Custo por chamada igual ao caminho antigo (`estimateCostUsd`).
 */
async function runAgentCore(params: AgentParams): Promise<AgentRun> {
  apiKey(); // mesma falha de configuração do caminho antigo, antes de qualquer chamada
  // C.2: com o router, o modelo inicial sai da rota (Gemini primário; Astra só com sinal forte, orçamento e circuito)
  const r = params.router;
  let routed: { initial: AgentRouteResult["initial"]; reserve: string | null; escalation: string | null } | null = null;
  if (r) {
    const escSpec = catalogSpec(ROUTER_ESCALATION_MODEL)!;
    const breaker = r.breaker ?? sharedBreaker;
    const primarySpec = usablePrimary(r.primaryModel ?? ROUTER_PRIMARY_MODEL, (k) => breaker.canUse(k));
    const init = initialRoute({
      strong: r.strong,
      primary: primarySpec,
      escalation: escSpec,
      canUse: (v) => breaker.canUse(v),
      budgetMs: params.orchestration ? params.orchestration.budget.callTimeoutMs() : null,
    });
    const initial = { model: init.model?.id ?? null, reason: init.reason };
    try {
      r.onRoute?.({ kind: "initial", ...initial });
    } catch {
      /* registro nunca derruba o turno */
    }
    if (!init.model) {
      if (init.reason === "ambos_indisponiveis") {
        console.error("[ai-router] ambos_indisponiveis");
        throw new AiGatewayError(503, "Serviço de IA indisponível no momento.");
      }
      // sem orçamento para nenhum modelo disponível: fechamento por falta de tempo (7.2.4), sem chamada
      return { text: "", toolCalls: [], usage: EMPTY_USAGE, model: primarySpec.id, steps: 0, stop: "sem_tempo", partial: true, synthesis: null, route: { initial, decisions: [] } };
    }
    const onPrimary = init.model.id === primarySpec.id;
    routed = { initial, reserve: onPrimary ? escSpec.id : primarySpec.id, escalation: onPrimary ? escSpec.id : null };
  }
  const model = routed?.initial.model ?? params.modelOverride ?? modelFor(params.task ?? "internal");
  const spec = catalogSpec(model);
  if (!spec || !spec.supportsTools) throw new Error(`Modelo fora do catálogo de ferramentas: ${model}`);
  const box: { thrown: unknown } = { thrown: null };
  const provider = createLovableGatewayAgentProvider({
    getApiKey: () => process.env.LOVABLE_API_KEY ?? null,
    baseUrl: BASE,
    fetch: meteredAgentFetch(params.cost, box),
  });
  // 7.2.10-A3: reserva do catálogo (Astra <-> Flash), só se também tiver ferramentas.
  const backup = routed ? routed.reserve : fallbackModel(model);
  const reserveSpec = backup ? catalogSpec(backup) : null;
  const escalationSpec = routed?.escalation ? catalogSpec(routed.escalation) : null;
  let usage = EMPTY_USAGE;
  try {
    const run = await runToolAgent({
      provider,
      spec,
      instructions: params.instructions,
      messages: agentInputToMessages(params.input),
      tools: params.tools.map((t) => ({
        name: t.name,
        description: t.description,
        parameters: t.parameters,
        strictParameters: toStrictSchema(t.parameters) as Record<string, unknown>,
        execute: t.execute,
      })),
      strictTools: true,
      ...(reserveSpec?.supportsTools ? { reserve: reserveSpec } : {}),
      onReserve: params.onReserve,
      // recusa do livro de custos não é falha do provedor: sobe igual ao caminho antigo, sem reserva
      blockReserve: () => box.thrown instanceof AiCostLedgerError,
      maxSteps: params.maxSteps,
      reasoningEffort: params.reasoningEffort,
      signal: params.signal,
      onTextDelta: params.onTextDelta,
      onModelCall: params.onModelCall,
      onUsage: (u, servedBy) => {
        const inT = u?.inputTokens ?? 0;
        const outT = u?.outputTokens ?? 0;
        usage = mergeUsage(usage, { inputTokens: inT, outputTokens: outT, costUsd: estimateCostUsd(servedBy, inT, outT) });
      },
      orchestration: params.orchestration,
      ...(r && routed
        ? {
            router: {
              ...(escalationSpec ? { escalation: escalationSpec } : {}),
              breaker: r.breaker ?? sharedBreaker,
              initialContext: r.initialContext,
              contextTokens: r.contextTokens,
              ...(r.modelDecides ? { modelDecides: true } : {}),
              onDecision: (decision: RouteDecision) => r.onRoute?.({ kind: "decision", decision }),
            },
          }
        : {}),
    });
    const { routeDecisions, ...rest } = run;
    return { ...rest, usage, ...(routed ? { route: { initial: routed.initial, decisions: routeDecisions ?? [] } } : {}) };
  } catch (err) {
    if (err instanceof ToolAgentProviderError) {
      if (box.thrown) throw box.thrown;
      const status = err.error.httpStatus;
      if (status !== null) throwForStatus(status, err.error.code);
      console.error("[ai-gateway] ai-core: falha do provedor", err.error.code);
      throw new AiGatewayError(502, "Serviço de IA indisponível no momento.");
    }
    throw err;
  }
}

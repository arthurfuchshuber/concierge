/**
 * 7.2.10-A2 — laço de ferramentas da fundação comum (`runToolAgent`), usado SÓ pela Operational AI (Assistente do
 * Painel) atrás da chave `ASSISTANT_AI_CORE`. O laço da Guest AI não migra (parecer do GPT, 16/12/2026).
 *
 * Mesmo comportamento do agente antigo (`runAgentOnce` em `src/lib/llm/gateway.server.ts`): ferramentas da mesma
 * rodada em paralelo, cache de leitura só dentro do turno (`preparar_*`/`definir_*` nunca em cache), orquestração do
 * turno (esforço por etapa, prazo por chamada dentro do orçamento, repetição só da geração, síntese e fechamento
 * parcial) e rodada final de resumo quando os passos acabam sem texto.
 *
 * Diferença de desenho: o estado entre as rodadas é NEUTRO (`LlmMessage`: texto, chamadas e resultados de
 * ferramenta). Não carrega raciocínio criptografado de um provedor para o outro, e por isso serve a qualquer
 * provedor do catálogo. Fala com o provedor só por `AgentLlmProvider.complete`; custo e erro HTTP ficam com quem
 * chama (o provedor recebe um `fetch` medido).
 */
import type { LlmMessage, LlmToolCall, LlmToolSpec } from "./contracts";
import type { ModelSpec } from "./catalog";
import type { ClassifiedError } from "./errors";
import type { AgentLlmProvider, AgentProviderRequest, RawUsage } from "./providers/types";
import { levelFromLegacyEffort, providerEffort } from "./levels";
import { reserveReasonFor, type ReserveReason, type ReserveSwitch } from "./reserve";
import { toGeminiToolSchema } from "./tool-schema";

export type ToolAgentEffort = "auto" | "low" | "medium" | "high" | "xhigh" | "max";

export interface ToolAgentTool {
  name: string;
  description: string;
  /** Esquema declarado pela ferramenta (o formato do Gemini é derivado dele, `tool-schema.ts`). */
  parameters: Record<string, unknown>;
  /** Esquema já no contrato estrito da OpenAI (o chamador aplica `toStrictSchema`). Ausente = `parameters`. */
  strictParameters?: Record<string, unknown>;
  execute: (args: Record<string, unknown>) => Promise<unknown>;
}

export interface ToolAgentToolCall {
  name: string;
  args: Record<string, unknown>;
  result: unknown;
  durationMs?: number;
  parallelBatch?: number;
}

export type ToolAgentStop = "sem_tempo" | "chamada_lenta" | "passos";

export interface ToolAgentOrchestration {
  policy: {
    effortFor(step: number, afterTools: boolean): ToolAgentEffort;
    retryEffort(effort: string): string;
    synthesisEffort: string | null;
  };
  budget: { callTimeoutMs(): number | null };
  synthesisInstructions: string;
  partialInstructions: string;
}

export interface ToolAgentCallTiming {
  step: number;
  final: boolean;
  model: string;
  ms: number;
  ok: boolean;
  inputTokens: number | null;
  outputTokens: number | null;
  effort?: string;
  timedOut?: boolean;
}

export interface ToolAgentParams {
  provider: AgentLlmProvider;
  spec: ModelSpec;
  instructions: string;
  messages: readonly LlmMessage[];
  tools: readonly ToolAgentTool[];
  /** Envia as ferramentas no contrato estrito da OpenAI (`strict: true`) quando o modelo é servido por `responses`. */
  strictTools?: boolean;
  /**
   * 7.2.10-A3: modelo reserva (Astra <-> Flash). Só entra em falha recuperável do provedor (`reserve.ts`) ou prazo
   * da chamada estourado com orçamento restante; a troca vale para o resto do turno e reaproveita o MESMO estado
   * neutro (ferramenta já executada nunca roda de novo). Ausente = sem reserva (comportamento da A2).
   */
  reserve?: ModelSpec;
  /** Cada troca para o reserva (rastro do turno). */
  onReserve?: (s: ReserveSwitch) => void;
  /**
   * Falha que NÃO é do provedor mas chega ao transporte como erro de rede (ex.: o livro de custos recusou abrir a
   * tentativa, orçamento diário esgotado). `true` = nunca trocar de modelo por ela.
   */
  blockReserve?: () => boolean;
  maxSteps?: number;
  /** Ausente = `max` (padrão do Assistente do Painel, igual ao agente antigo). */
  reasoningEffort?: ToolAgentEffort;
  signal?: AbortSignal;
  onTextDelta?: (delta: string, step: number) => void;
  onModelCall?: (call: ToolAgentCallTiming) => void;
  /** Consumo de CADA chamada ao modelo, na ordem, com o modelo que a atendeu (quem chama soma e precifica). */
  onUsage?: (usage: RawUsage | null, model: string) => void;
  orchestration?: ToolAgentOrchestration;
}

export interface ToolAgentRun {
  text: string;
  toolCalls: ToolAgentToolCall[];
  /** Modelo que deu a última resposta (o reserva, se houve troca). */
  model: string;
  /** Trocas para o reserva neste turno (vazio = nenhuma). */
  reserveSwitches?: ReserveSwitch[];
  steps: number;
  stop?: ToolAgentStop | null;
  partial?: boolean;
  synthesis?: "done" | "skipped" | null;
}

/** Falha classificada do provedor (o chamador traduz para o erro que a sua camada já usa). */
export class ToolAgentProviderError extends Error {
  constructor(readonly error: ClassifiedError) {
    super(`provedor: ${error.code}`);
    this.name = "ToolAgentProviderError";
  }
}

class BudgetStop extends Error {
  constructor(readonly reason: ToolAgentStop) {
    super(`turno sem tempo: ${reason}`);
  }
}

/** Limite de caracteres do resultado de uma ferramenta devolvido ao modelo (igual ao agente antigo). */
export const TOOL_RESULT_MAX_CHARS = 20_000;
/** Teto de chamadas de ferramenta lidas por resposta: o agente antigo não tinha teto; este é só uma rede. */
export const AGENT_MAX_TOOL_CALLS = 64;

export const FINAL_SUMMARY_INSTRUCTIONS =
  "\n\nAGORA: não há mais ferramentas nesta resposta. Em até 3 frases, diga o que você encontrou e faça UMA pergunta objetiva sobre o que falta para concluir. Nunca invente dados.";

type Effort = AgentProviderRequest["reasoningEffort"];
const toProviderEffort = (e: string | undefined): Effort => (e === undefined ? "max" : (e as Effort));
const NATIVE = new Set(["low", "medium", "high", "xhigh", "max"]);

/**
 * Esforço para o modelo que vai atender. No modelo titular vai o esforço pedido, sem tradução (igual à A2). No
 * reserva de OUTRO fornecedor, o esforço é lido como nível abstrato (L0..L4) e traduzido para o que esse
 * fornecedor aceita (`levels.ts`): `max`/`xhigh` nunca chegam ao Gemini.
 */
export function effortFor(target: ModelSpec, primary: ModelSpec, effort: Effort): Effort {
  if (target.vendor === primary.vendor || effort === "auto" || effort === "none") return effort;
  if (!NATIVE.has(effort)) return effort;
  const native = effort === "xhigh" ? "max" : (effort as "low" | "medium" | "high" | "max");
  return providerEffort(target.vendor, levelFromLegacyEffort(native)) as Effort;
}

export async function runToolAgent(params: ToolAgentParams): Promise<ToolAgentRun> {
  const primary = params.spec;
  let active = primary;
  const reserveSwitches: ReserveSwitch[] = [];
  const orch = params.orchestration;
  const signal = params.signal;
  const toolMap = new Map(params.tools.map((t) => [t.name, t]));
  const specsFor = (target: ModelSpec): LlmToolSpec[] =>
    params.tools.map((t) =>
      target.wire === "responses"
        ? {
            name: t.name,
            description: t.description,
            parameters: t.strictParameters ?? t.parameters,
            ...(params.strictTools ? { strict: true } : {}),
          }
        : { name: t.name, description: t.description, parameters: toGeminiToolSchema(t.parameters) as Record<string, unknown> },
    );
  const toolSpecsBy = new Map<string, LlmToolSpec[]>();
  const toolSpecs = (target: ModelSpec) => {
    let v = toolSpecsBy.get(target.id);
    if (!v) toolSpecsBy.set(target.id, (v = specsFor(target)));
    return v;
  };
  /** Troca para o reserva (uma vez por turno). `false` = não há reserva disponível. */
  const switchToReserve = (reason: ReserveReason, step: number): boolean => {
    const r = params.reserve;
    if (!r || active !== primary || r.id === primary.id || !r.supportsTools) return false;
    const sw: ReserveSwitch = { from: primary.id, to: r.id, reason, step };
    active = r;
    reserveSwitches.push(sw);
    try {
      params.onReserve?.(sw);
    } catch {
      /* registro nunca derruba o turno */
    }
    return true;
  };
  const system: LlmMessage = { role: "system", content: params.instructions };
  const conversation: LlmMessage[] = [...params.messages];

  const timed = async <T extends { usage: RawUsage | null }>(
    step: number,
    final: boolean,
    fn: () => Promise<T>,
    extra: { effort?: string; isTimedOut?: () => boolean } = {},
  ): Promise<T> => {
    const t0 = Date.now();
    const report = (ok: boolean, u?: RawUsage | null) => {
      try {
        params.onModelCall?.({
          step,
          final,
          model: active.id,
          ms: Date.now() - t0,
          ok,
          inputTokens: u?.inputTokens ?? null,
          outputTokens: u?.outputTokens ?? null,
          ...(extra.effort ? { effort: extra.effort } : {}),
          ...(extra.isTimedOut?.() ? { timedOut: true } : {}),
        });
      } catch {
        /* medição nunca derruba o turno */
      }
    };
    try {
      const out = await fn();
      report(true, out.usage);
      return out;
    } catch (err) {
      report(false);
      throw err;
    }
  };

  /**
   * Uma chamada ao modelo ativo. Erro classificado vira exceção; o consumo cobrado na falha também é informado.
   * Falha recuperável do provedor ANTES de qualquer texto chegar à tela troca para o reserva e repete a MESMA
   * chamada (mesmo estado neutro, mesmo sinal: nunca alonga o prazo nem repete ferramenta).
   */
  const call = async (
    step: number,
    instructions: string,
    effort: Effort,
    toolChoice: "auto" | "none",
    callSignal: AbortSignal,
    onDelta?: (d: string) => void,
  ) => {
    for (;;) {
      const target = active;
      let streamed = false;
      const specs = toolSpecs(target);
      const req: AgentProviderRequest = {
        spec: target,
        messages: [{ ...system, content: instructions }, ...conversation],
        maxOutputTokens: null,
        reasoningEffort: effortFor(target, primary, effort),
        responseFormat: "text",
        temperature: null,
        ...(specs.length ? { tools: specs, toolChoice } : {}),
        maxToolCalls: AGENT_MAX_TOOL_CALLS,
        ...(onDelta
          ? {
              onTextDelta: (d: string) => {
                streamed = true;
                onDelta(d);
              },
            }
          : {}),
      };
      const outcome = await params.provider.complete(req, callSignal);
      if (outcome.kind === "error") {
        if (outcome.usage) params.onUsage?.(outcome.usage, target.id);
        const reason = reserveReasonFor(outcome.error.code);
        if (reason && !streamed && !callSignal.aborted && !params.blockReserve?.() && switchToReserve(reason, step)) continue;
        throw new ToolAgentProviderError(outcome.error);
      }
      params.onUsage?.(outcome.usage, target.id);
      // formato sem fluxo (chat do Gemini): a tela recebe o texto inteiro de uma vez, no mesmo índice da chamada
      if (onDelta && !streamed && outcome.text) {
        try {
          onDelta(outcome.text);
        } catch {
          /* quem escuta pode ter ido embora */
        }
      }
      return outcome;
    }
  };

  const maxSteps = params.maxSteps ?? 5;
  const toolCalls: ToolAgentToolCall[] = [];
  let text = "";
  let steps = 0;
  const readCache = new Map<string, unknown>();
  let lastEndedWithTools = false;
  let streamSeq = 0;
  let stop: ToolAgentStop | null = null;
  let textEffort: string | null = null;
  let synthesis: "done" | "skipped" | null = null;

  const orchestratedCall = async (
    step: number,
    final: boolean,
    effort: string,
    instructions: string,
    toolChoice: "auto" | "none",
    allowRetry: boolean,
  ) => {
    let current = effort;
    let reserveOnRetry = false;
    for (let attempt = 0; ; attempt += 1) {
      const limit = orch!.budget.callTimeoutMs();
      if (limit === null) throw new BudgetStop("sem_tempo");
      // A3 (ajuste do GPT): a troca por prazo só é efetivada quando há orçamento para a nova chamada de fato
      if (reserveOnRetry) switchToReserve("timeout", step);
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
      let streamed = false;
      try {
        return await timed(
          step,
          final,
          () =>
            call(
              step,
              instructions,
              toProviderEffort(current),
              toolChoice,
              ctl.signal,
              params.onTextDelta
                ? (d) => {
                    streamed = true;
                    params.onTextDelta?.(d, seq);
                  }
                : undefined,
            ),
          { effort: current, isTimedOut: () => timedOut },
        );
      } catch (err) {
        if (!timedOut || signal?.aborted) throw err;
        if (!allowRetry || attempt >= 1) throw new BudgetStop("chamada_lenta");
        // A3: prazo estourado = a repetição vai ao reserva, no esforço de repetição, só se NENHUM texto chegou à tela
        // nesta tentativa (senão a repetição fica no mesmo modelo, como na 7.2.2, e a tela descarta pelo índice novo).
        reserveOnRetry = !streamed;
        current = orch!.policy.retryEffort(current);
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
      }
    }
  };

  const neverAbort = new AbortController().signal;

  for (let step = 0; step < maxSteps; step += 1) {
    steps = step + 1;
    const afterTools = lastEndedWithTools;
    lastEndedWithTools = false;
    let outcome: Awaited<ReturnType<typeof call>>;
    let stepEffort: string | undefined = params.reasoningEffort;
    if (orch) {
      stepEffort = orch.policy.effortFor(steps, afterTools);
      try {
        outcome = await orchestratedCall(steps, false, stepEffort, params.instructions, "auto", true);
      } catch (err) {
        if (!(err instanceof BudgetStop)) throw err;
        stop = err.reason;
        steps -= 1;
        lastEndedWithTools = afterTools;
        break;
      }
    } else {
      const s = steps;
      outcome = await timed(s, false, () =>
        call(s, params.instructions, toProviderEffort(params.reasoningEffort), "auto", signal ?? neverAbort, params.onTextDelta ? (d) => params.onTextDelta?.(d, s) : undefined),
      );
    }

    const calls: readonly LlmToolCall[] = outcome.toolCalls ?? [];
    const stepText = outcome.text.trim();
    if (stepText) text = stepText;

    if (!calls.length) {
      textEffort = stepEffort ?? null;
      break;
    }

    // Estado neutro: o pedido do modelo (texto + chamadas) e, em seguida, o resultado de cada ferramenta.
    conversation.push({ role: "assistant", content: outcome.text, toolCalls: calls });

    const settled = await Promise.all(
      calls.map(async (c) => {
        let args: Record<string, unknown> = {};
        try {
          const parsed = JSON.parse(c.arguments || "{}");
          args = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
        } catch {
          args = {};
        }
        const tool = toolMap.get(c.name);
        const startedAt = Date.now();
        const cacheKey = `${c.name}:${JSON.stringify(args)}`;
        const cacheable = !c.name.startsWith("preparar_") && !c.name.startsWith("definir_");
        let result: unknown;
        if (cacheable && readCache.has(cacheKey)) {
          result = readCache.get(cacheKey);
        } else {
          try {
            result = tool ? await tool.execute(args) : { error: `Ferramenta desconhecida: ${c.name}` };
            if (cacheable) readCache.set(cacheKey, result);
          } catch (err) {
            result = { error: err instanceof Error ? err.message : "Falha ao executar a ferramenta." };
          }
        }
        return { name: c.name, callId: c.id, args, result, durationMs: Date.now() - startedAt };
      }),
    );

    for (const r of settled) {
      toolCalls.push({ name: r.name, args: r.args, result: r.result, durationMs: r.durationMs, parallelBatch: settled.length });
      conversation.push({
        role: "tool",
        toolCallId: r.callId,
        content: JSON.stringify(r.result ?? null).slice(0, TOOL_RESULT_MAX_CHARS),
      });
    }
    lastEndedWithTools = true;
  }

  const closingCall = async (instructions: string, effort: string): Promise<string | null> => {
    steps += 1;
    const finalStep = steps;
    try {
      const outcome = await orchestratedCall(finalStep, true, effort, params.instructions + instructions, "none", false);
      return outcome.text.trim() || null;
    } catch (err) {
      if (signal?.aborted) throw err;
      if (!(err instanceof BudgetStop)) {
        console.warn("[ai-core] chamada final do turno falhou", err instanceof Error ? err.message : err);
      }
      return null;
    }
  };

  if (orch && !signal?.aborted) {
    if (stop || (!text && lastEndedWithTools)) {
      stop ??= "passos";
      text = (await closingCall(orch.partialInstructions, "low")) ?? "";
      return { text, toolCalls, model: active.id, ...(reserveSwitches.length ? { reserveSwitches } : {}), steps, stop, partial: true, synthesis: null };
    }
    const target = orch.policy.synthesisEffort;
    if (text && target && toolCalls.length > 0 && textEffort !== target) {
      const synthesized = await closingCall(orch.synthesisInstructions, target);
      if (synthesized) {
        text = synthesized;
        synthesis = "done";
      } else synthesis = "skipped";
    }
    return { text, toolCalls, model: active.id, ...(reserveSwitches.length ? { reserveSwitches } : {}), steps, stop: null, partial: false, synthesis };
  }

  if (!text && lastEndedWithTools && !signal?.aborted) {
    try {
      steps += 1;
      const finalStep = steps;
      const outcome = await timed(finalStep, true, () =>
        call(finalStep, params.instructions + FINAL_SUMMARY_INSTRUCTIONS, "low", "none", signal ?? neverAbort, params.onTextDelta ? (d) => params.onTextDelta?.(d, finalStep) : undefined),
      );
      text = outcome.text.trim();
    } catch {
      /* segue com o texto vazio; o caller tem a própria frase de apoio */
    }
  }

  return { text, toolCalls, model: active.id, ...(reserveSwitches.length ? { reserveSwitches } : {}), steps };
}

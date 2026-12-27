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
import { breakerKey, catalogSpec, familyFallbackModel, MODEL_REFUSED, type ModelSpec } from "./catalog";
import type { ClassifiedError } from "./errors";
import type { AgentLlmProvider, AgentProviderRequest, RawUsage } from "./providers/types";
import { levelFromLegacyEffort, providerEffort } from "./levels";
import { reserveReasonFor, type ReserveReason, type ReserveSwitch } from "./reserve";
import {
  HANDOFF_REFUSED_RESULT,
  HANDOFF_TOOL,
  HANDOFF_TOOL_NAME,
  canonicalJson,
  HandoffLedger,
  handoffAcceptedResult,
  parseHandoffArgs,
  type HandoffRefusal,
} from "./elasticity";
import { serializeAgentToolResult } from "./tool-result";
import { toGeminiToolSchema } from "./tool-schema";
import { verdictFor, type BreakerPermit, type CircuitBreaker } from "./router/breaker";
import { ExecutionTracker, scoreEscalates } from "./router/signals";
import { ESCALATE_MIN_MS, type RouteDecision } from "./router/policy";
import { levelForEffort } from "./router/select";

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
  /** Só quando a chamada foi atendida e não trouxe texto nem ferramenta aproveitável: como o provedor disse que terminou. */
  emptyFinish?: string;
  /** Só com o router (C.2, AJ-07): nível pedido e esforço de fato enviado ao modelo que atendeu. */
  level?: string;
  sentEffort?: string;
}

/**
 * C.2 (Router Elástico) dentro do laço. Ausente = laço da A3, sem nenhuma mudança. O MODELO INICIAL já vem decidido
 * em `spec` (rota inicial, `router/policy.ts`); aqui ficam o escalonamento no meio do turno (só em fronteira segura:
 * depois de uma rodada de ferramentas e antes da próxima chamada), o circuito por fornecedor e o rastro.
 */
export interface ToolAgentRouter {
  /** Modelo de escalonamento (Astra). Ausente = o turno já começou no topo e não escala. */
  escalation?: ModelSpec;
  breaker?: CircuitBreaker;
  /** Mensagem do usuário + contexto inicial: o que já era conhecido antes das ferramentas (prova de dependência). */
  initialContext: string;
  contextTokens: number;
  onDecision?: (d: RouteDecision) => void;
  /**
   * Base elástica (`elasticity.ts`): os dois modelos recebem a ferramenta de passagem e decidem quando usar. Os pesos de
   * ferramenta e contexto deixam de trocar o modelo; do código fica só a rede de segurança (falha e resposta vazia).
   */
  modelDecides?: boolean;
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
  /** C.2: router (só com a chave `ASSISTANT_AI_ROUTER`). */
  router?: ToolAgentRouter;
}

/**
 * Fim da síntese: `done` = virou a resposta; `skipped` = não coube no tempo; `empty` = o modelo respondeu sem texto;
 * `failed` = a chamada falhou. Fora de `done`, vale o texto que o turno já tinha.
 */
export type SynthesisOutcome = "done" | "skipped" | "empty" | "failed";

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
  synthesis?: SynthesisOutcome | null;
  /** Só com o router: decisões do turno (escalonamento, reserva, circuito). */
  routeDecisions?: RouteDecision[];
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

/** Teto de chamadas de ferramenta lidas por resposta: o agente antigo não tinha teto; este é só uma rede. */
export const AGENT_MAX_TOOL_CALLS = 64;

export const FINAL_SUMMARY_INSTRUCTIONS =
  "\n\nAGORA: não há mais ferramentas nesta resposta. Em até 3 frases, diga o que você encontrou e faça UMA pergunta objetiva sobre o que falta para concluir. Nunca invente dados.";

type Effort = AgentProviderRequest["reasoningEffort"];
const toProviderEffort = (e: string | undefined): Effort => (e === undefined ? "max" : (e as Effort));
const isFailure = (v: unknown) => !!v && typeof v === "object" && ("error" in v || "erro" in v);
const NATIVE = new Set(["low", "medium", "high", "xhigh", "max"]);

/**
 * Esforço para o modelo que vai atender. No modelo titular vai o esforço pedido, sem tradução (igual à A2). No
 * reserva de OUTRO fornecedor, o esforço é lido como nível abstrato (L0..L4) e traduzido para o que esse
 * fornecedor aceita (`levels.ts`): `max`/`xhigh` nunca chegam ao Gemini.
 */
export function effortFor(target: ModelSpec, primary: ModelSpec, effort: Effort): Effort {
  if (effort === "auto" || effort === "none") return effort;
  // C.2: com o Gemini como primário, o esforço também é traduzido no próprio Gemini (`max` nunca chega a ele)
  if (target.vendor === primary.vendor && target.vendor !== "google") return effort;
  if (!NATIVE.has(effort)) return effort;
  const native = effort === "xhigh" ? "max" : (effort as "low" | "medium" | "high" | "max");
  return providerEffort(target.vendor, levelFromLegacyEffort(native)) as Effort;
}

export async function runToolAgent(params: ToolAgentParams): Promise<ToolAgentRun> {
  let primary = params.spec;
  let active = primary;
  const reserveSwitches: ReserveSwitch[] = [];
  const router = params.router;
  const decisions: RouteDecision[] = [];
  const tracker = router ? new ExecutionTracker(router.initialContext) : null;
  let escalated = false;
  // Base elástica: o par do turno e as passagens já feitas. Sem relógio não há passagem (orçamento desconhecido).
  const peer = router?.escalation ?? params.reserve ?? null;
  const handoffs = router?.modelDecides && peer && params.orchestration ? new HandoffLedger() : null;
  const other = (): ModelSpec => (active.id === primary.id ? peer! : primary);
  /** Modelo que passou o caso e ainda não foi confirmado pela primeira chamada de quem recebeu. */
  let handedFrom: ModelSpec | null = null;
  const canUse = (target: ModelSpec) => !router?.breaker || router.breaker.canUse(breakerKey(target));
  const decide = (d: RouteDecision) => {
    decisions.push(d);
    try {
      router?.onDecision?.(d);
    } catch {
      /* registro nunca derruba o turno */
    }
  };
  const orch = params.orchestration;
  const signal = params.signal;
  const toolMap = new Map(params.tools.map((t) => [t.name, t]));
  const specsFor = (target: ModelSpec, withHandoff: boolean): LlmToolSpec[] =>
    [...params.tools, ...(withHandoff ? [HANDOFF_TOOL as Omit<ToolAgentTool, "execute"> as ToolAgentTool] : [])].map((t) =>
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
  const toolSpecs = (target: ModelSpec, withHandoff: boolean) => {
    const key = `${target.id}|${withHandoff}`;
    let v = toolSpecsBy.get(key);
    if (!v) toolSpecsBy.set(key, (v = specsFor(target, withHandoff)));
    return v;
  };
  /** Troca para o reserva (uma vez por turno). `false` = não há reserva disponível. */
  const switchToReserve = (reason: ReserveReason, step: number): boolean => {
    if (reserveSwitches.length) return false;
    // depois de um escalonamento (C.2), a reserva por falha do Astra é voltar ao primário; senão, a reserva do catálogo
    // na base elástica o turno pode já ter voltado ao primário: a reserva é sempre o outro modelo do par
    const r = handoffs ? other() : escalated ? primary : params.reserve;
    if (!r || r.id === active.id || !r.supportsTools) return false;
    if (!handoffs && !escalated && active !== primary) return false;
    if (!canUse(r)) return false;
    const sw: ReserveSwitch = { from: active.id, to: r.id, reason, step };
    if (router) decide({ step, from: active.id, to: r.id, kind: "reserve", reasonCodes: [reason], score: 0 });
    active = r;
    handoffs?.close();
    handedFrom = null;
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

  const timed = async <T extends { usage: RawUsage | null; text: string; finishReason: string; toolCalls?: readonly LlmToolCall[] }>(
    step: number,
    final: boolean,
    fn: () => Promise<T>,
    extra: { effort?: string; isTimedOut?: () => boolean } = {},
  ): Promise<T> => {
    const t0 = Date.now();
    const report = (ok: boolean, u?: RawUsage | null, emptyFinish?: string) => {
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
          ...(emptyFinish ? { emptyFinish } : {}),
          ...(router && extra.effort
            ? {
                level: String(levelForEffort(extra.effort === "none" ? "auto" : (extra.effort as Parameters<typeof levelForEffort>[0]))),
                sentEffort: String(effortFor(active, primary, toProviderEffort(extra.effort))),
              }
            : {}),
        });
      } catch {
        /* medição nunca derruba o turno */
      }
    };
    try {
      const out = await fn();
      // na chamada final não há ferramenta: pedido de ferramenta ali também é resposta sem texto
      report(true, out.usage, !out.text.trim() && (final || !out.toolCalls?.length) ? out.finishReason : undefined);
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
    isTimedOut?: () => boolean,
    offerHandoff = false,
  ) => {
    for (;;) {
      const target = active;
      let streamed = false;
      // C.2 · B5: o circuito do fornecedor libera (ou não) esta chamada; a vaga de prova é tomada aqui, de forma síncrona
      let permit: BreakerPermit | null = null;
      if (router?.breaker) {
        permit = router.breaker.acquire(breakerKey(target));
        if (!permit) {
          if (switchToReserve("breaker_open", step)) continue;
          if (router) decide({ step, from: target.id, to: target.id, kind: "breaker", reasonCodes: [`breaker_open:${target.vendor}`], score: 0 });
          throw new ToolAgentProviderError({ code: "provider_unavailable", retryable: true, httpStatus: 503 });
        }
      }
      const specs = toolSpecs(target, offerHandoff && !!handoffs?.open());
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
      let outcome: Awaited<ReturnType<AgentLlmProvider["complete"]>>;
      try {
        outcome = await params.provider.complete(req, callSignal);
      } catch (err) {
        permit?.settle(isTimedOut?.() ? "fail" : "ignore");
        throw err;
      }
      permit?.settle(outcome.kind === "ok" ? "ok" : verdictFor(outcome.error.code, isTimedOut?.() ?? false));
      if (outcome.kind === "error") {
        if (outcome.usage) params.onUsage?.(outcome.usage, target.id);
        // O provedor recusou o próprio modelo: nada foi gerado. A MESMA chamada segue no irmão, que vira o principal do
        // turno; nenhuma ferramenta roda de novo e a recusa fica no rastro.
        const twinId = MODEL_REFUSED.has(outcome.error.code) ? familyFallbackModel(target.id) : null;
        const twin = twinId ? catalogSpec(twinId) : null;
        if (twin && !callSignal.aborted) {
          decide({ step, from: target.id, to: twin.id, kind: "reserve", reasonCodes: [`modelo_recusado:${outcome.error.httpStatus ?? outcome.error.code}`], score: 0 });
          active = twin;
          if (primary === target) primary = twin;
          continue;
        }
        const reason = reserveReasonFor(outcome.error.code);
        if (reason) tracker?.recordRecoverableFailure();
        if (reason && !streamed && !callSignal.aborted && !params.blockReserve?.() && switchToReserve(reason, step)) continue;
        // Quem recebeu o caso não conseguiu nem começar (orçamento ou falha): volta a quem passou, que conclui
        if (handedFrom && !streamed && !callSignal.aborted) {
          const back = handedFrom;
          handedFrom = null;
          handoffs?.close();
          decide({ step, from: target.id, to: back.id, kind: "handoff_refused", reasonCodes: [(params.blockReserve?.() ? "sem_orcamento" : "falha_de_quem_recebeu") satisfies HandoffRefusal], score: 0 });
          active = back;
          continue;
        }
        throw new ToolAgentProviderError(outcome.error);
      }
      params.onUsage?.(outcome.usage, target.id);
      // Quem recebeu respondeu sem texto e sem ferramenta: não é resposta. O caso volta uma vez a quem passou.
      if (handedFrom && !outcome.text.trim() && !outcome.toolCalls?.length && !callSignal.aborted) {
        const back = handedFrom;
        handedFrom = null;
        handoffs?.close();
        decide({ step, from: target.id, to: back.id, kind: "handoff_refused", reasonCodes: ["resposta_vazia" satisfies HandoffRefusal], score: 0 });
        active = back;
        continue;
      }
      handedFrom = null;
      const passing = outcome.toolCalls?.some((c) => c.name === HANDOFF_TOOL_NAME) ?? false;
      // formato sem fluxo (chat do Gemini): a tela recebe o texto inteiro de uma vez, no mesmo índice da chamada
      if (onDelta && !streamed && outcome.text && !passing) {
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
  let synthesis: SynthesisOutcome | null = null;

  const orchestratedCall = async (
    step: number,
    final: boolean,
    effort: string,
    instructions: string,
    toolChoice: "auto" | "none",
    allowRetry: boolean,
    offerHandoff = false,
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
              () => timedOut,
              offerHandoff,
            ),
          { effort: current, isTimedOut: () => timedOut },
        );
      } catch (err) {
        if (!timedOut || signal?.aborted) throw err;
        if (!allowRetry || attempt >= 1) throw new BudgetStop("chamada_lenta");
        // A3: prazo estourado = a repetição vai ao reserva, no esforço de repetição, só se NENHUM texto chegou à tela
        // nesta tentativa (senão a repetição fica no mesmo modelo, como na 7.2.2, e a tela descarta pelo índice novo).
        reserveOnRetry = !streamed;
        tracker?.recordRecoverableFailure();
        current = orch!.policy.retryEffort(current);
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
      }
    }
  };

  const neverAbort = new AbortController().signal;

  /**
   * C.2 · B1.3: escalonamento numa fronteira segura (depois das ferramentas da rodada, antes da próxima chamada):
   * pontuação ≥ limiar, orçamento para o Astra (AJ-03) e circuito do Astra disponível. No máximo 1 por turno.
   */
  let breakerNoted = false;
  const maybeEscalate = (step: number, emptyAnswer: boolean): boolean => {
    const esc = router?.escalation;
    if (!esc || !tracker || escalated || active.vendor === esc.vendor) return false;
    const s = tracker.evaluate({ emptyAnswer, steps: step, maxSteps, contextTokens: router!.contextTokens });
    // Base elástica: quem decide é o modelo; do código fica só a resposta vazia, e só se a ida ainda não foi gasta
    if (handoffs ? !emptyAnswer || !handoffs.returnLeft() : !scoreEscalates(s)) return false;
    // AJ-03: escalar exige orçamento CONHECIDO de 25 s ou mais; sem relógio (sem orquestração) nunca escala
    const budget = orch ? orch.budget.callTimeoutMs() : null;
    if (budget === null || budget < ESCALATE_MIN_MS) return false;
    if (!canUse(esc)) {
      if (!breakerNoted) {
        breakerNoted = true;
        decide({ step, from: active.id, to: active.id, kind: "breaker", reasonCodes: [`breaker_open:${esc.vendor}`, ...s.reasonCodes], score: s.score });
      }
      return false;
    }
    decide({ step, from: active.id, to: esc.id, kind: "escalate", reasonCodes: s.reasonCodes, score: s.score });
    active = esc;
    escalated = true;
    handoffs?.close();
    return true;
  };

  /** Ação já feita neste turno não roda de novo depois de uma passagem (mesmo nome e mesmos argumentos). */
  const actionsDone = new Map<string, unknown>();
  let passed = false;

  /** O modelo pediu a passagem. Devolve o resultado que o próximo modelo a responder vai ler; nunca encerra o turno. */
  const passCase = (c: LlmToolCall, step: number): unknown => {
    const target = other();
    const args = parseHandoffArgs(c.arguments);
    const refused: HandoffRefusal | null = !args
      ? "dados_invalidos"
      : handoffs!.refusal({ target, budgetMs: orch!.budget.callTimeoutMs(), stepsLeft: maxSteps - step, canUse });
    if (refused || !args) {
      handoffs!.close();
      decide({ step, from: active.id, to: active.id, kind: "handoff_refused", reasonCodes: [refused!], score: 0 });
      return HANDOFF_REFUSED_RESULT;
    }
    const result = handoffAcceptedResult(args, handoffs!.returnLeft());
    decide({ step, from: active.id, to: target.id, kind: passed ? "handback" : "handoff", reasonCodes: ["modelo_decidiu"], score: 0 });
    handoffs!.moved();
    handedFrom = active;
    active = target;
    escalated = true;
    passed = true;
    return result;
  };

  for (let step = 0; step < maxSteps; step += 1) {
    steps = step + 1;
    const afterTools = lastEndedWithTools;
    lastEndedWithTools = false;
    let outcome: Awaited<ReturnType<typeof call>>;
    let stepEffort: string | undefined = params.reasoningEffort;
    if (orch) {
      stepEffort = orch.policy.effortFor(steps, afterTools);
      try {
        // na última chamada do laço a passagem não é oferecida: ninguém mais responderia depois dela
        outcome = await orchestratedCall(steps, false, stepEffort, params.instructions, "auto", true, step + 1 < maxSteps);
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
    const pass = handoffs ? calls.find((c) => c.name === HANDOFF_TOOL_NAME) : undefined;
    const stepText = outcome.text.trim();
    // texto escrito junto com a passagem é bastidor: nunca vira resposta
    if (stepText && !pass) text = stepText;

    if (!calls.length) {
      // C.2: resposta vazia depois de ferramentas é falha de planejamento; com escalonamento, a próxima chamada vai ao Astra
      if (router && !text && toolCalls.length > 0 && step + 1 < maxSteps && maybeEscalate(steps, true)) {
        lastEndedWithTools = true;
        continue;
      }
      textEffort = stepEffort ?? null;
      break;
    }

    // Estado neutro: o pedido do modelo (texto + chamadas) e, em seguida, o resultado de cada ferramenta.
    conversation.push({ role: "assistant", content: pass ? "" : outcome.text, toolCalls: calls });

    const settled = await Promise.all(
      calls.filter((c) => !handoffs || c.name !== HANDOFF_TOOL_NAME).map(async (c) => {
        let args: Record<string, unknown> = {};
        try {
          const parsed = JSON.parse(c.arguments || "{}");
          args = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
        } catch {
          args = {};
        }
        const tool = toolMap.get(c.name);
        const startedAt = Date.now();
        const cacheKey = `${c.name}:${canonicalJson(args)}`;
        const cacheable = !c.name.startsWith("preparar_") && !c.name.startsWith("definir_");
        let result: unknown;
        if (cacheable && readCache.has(cacheKey)) {
          result = readCache.get(cacheKey);
        } else if (passed && actionsDone.has(cacheKey)) {
          result = actionsDone.get(cacheKey);
        } else {
          try {
            result = tool ? await tool.execute(args) : { error: `Ferramenta desconhecida: ${c.name}` };
            if (cacheable) readCache.set(cacheKey, result);
            else if (handoffs && !isFailure(result)) actionsDone.set(cacheKey, result);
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
        content: serializeAgentToolResult(r.result),
      });
    }
    if (pass) {
      // as consultas pedidas na mesma rodada já terminaram: quem recebe vê tudo. Pedido repetido na rodada vale um só.
      const result = serializeAgentToolResult(passCase(pass, steps));
      for (const c of calls) if (c.name === HANDOFF_TOOL_NAME) conversation.push({ role: "tool", toolCallId: c.id, content: result });
    }
    lastEndedWithTools = true;
    if (tracker && settled.length) {
      tracker.recordRound(settled.map((r) => ({ name: r.name, args: r.args, result: r.result })));
      if (step + 1 < maxSteps) maybeEscalate(steps, false);
    }
  }

  const closingCall = async (instructions: string, effort: string): Promise<{ text: string; end: SynthesisOutcome }> => {
    steps += 1;
    const finalStep = steps;
    try {
      const outcome = await orchestratedCall(finalStep, true, effort, params.instructions + instructions, "none", false);
      const closed = outcome.text.trim();
      return { text: closed, end: closed ? "done" : "empty" };
    } catch (err) {
      if (signal?.aborted) throw err;
      if (err instanceof BudgetStop) return { text: "", end: "skipped" };
      console.warn("[ai-core] chamada final do turno falhou", err instanceof Error ? err.message : err);
      return { text: "", end: "failed" };
    }
  };

  if (orch && !signal?.aborted) {
    if (stop || (!text && lastEndedWithTools)) {
      stop ??= "passos";
      text = (await closingCall(orch.partialInstructions, "low")).text;
      return { text, toolCalls, model: active.id, ...(reserveSwitches.length ? { reserveSwitches } : {}), ...(router ? { routeDecisions: decisions } : {}), steps, stop, partial: true, synthesis: null };
    }
    const target = orch.policy.synthesisEffort;
    if (text && target && toolCalls.length > 0 && textEffort !== target) {
      const synthesized = await closingCall(orch.synthesisInstructions, target);
      if (synthesized.text) text = synthesized.text;
      synthesis = synthesized.end;
    }
    return { text, toolCalls, model: active.id, ...(reserveSwitches.length ? { reserveSwitches } : {}), ...(router ? { routeDecisions: decisions } : {}), steps, stop: null, partial: false, synthesis };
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

  return { text, toolCalls, model: active.id, ...(reserveSwitches.length ? { reserveSwitches } : {}), ...(router ? { routeDecisions: decisions } : {}), steps };
}

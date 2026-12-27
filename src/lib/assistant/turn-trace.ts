/**
 * Rastro do turno do Assistente do Painel (M7.2 · 7.2.1-A/B/C, 15/12/2026).
 *
 * Diagnóstico 7.2.1: a pergunta de danos do titular ficou SEM resposta e sem registro em 14/12 e terminou em
 * "Não consegui terminar" depois de 7 min 31 s em 15/12; turno que falha não gravava custo, latência nem passos.
 * Este módulo é puro (sem banco): junta as medições do turno e devolve um `meta` JSON pequeno e sem conteúdo da
 * conversa, que vai na própria pergunta (início, estado `running`) e na resposta (fim: concluído, parcial,
 * bloqueado ou falhou). Turno encerrado à força não grava o fim: a pergunta fica `running` e a leitura a
 * classifica como `interrompido` depois do prazo de segurança, sem nenhuma atualização em massa.
 */

import type { ToolScope } from "./tool-scope";
import type { AssistantVersion } from "./version-mark.server";
import { capRouteTrace, type RouteTrace } from "@/lib/ai-core/router/policy";
export const TURN_TRACE_VERSION = 1;
/** Acima disso um turno sem resposta é tratado como interrompido (prazo da rota + folga). */
export const TURN_STALE_MS = 360_000;
const MAX_ITEMS = 40;

/**
 * `completed` = o modelo escreveu a resposta; `partial` = o tempo do turno ou os passos acabaram e a resposta é o fechamento parcial (Confirmado,
 * Pendente, Indisponível, 7.2.4);
 * `empty` = o modelo não escreveu nada (a pessoa vê a frase de apoio, não uma resposta); `blocked` = orçamento;
 * `failed` = erro.
 */
export type TurnState = "running" | "completed" | "partial" | "empty" | "blocked" | "failed";
export type TurnStatus = TurnState | "interrupted";

export interface ModelCallTrace {
  step: number;
  final: boolean;
  ms: number;
  ok: boolean;
  inputTokens: number | null;
  outputTokens: number | null;
  /** Esforço pedido na chamada (turno orquestrado, 7.2.2). */
  effort?: string;
  /** Chamada cortada pelo prazo do turno (7.2.2). */
  timedOut?: boolean;
  /** Chamada atendida sem texto nem ferramenta aproveitável: como o provedor disse que terminou. */
  emptyFinish?: string;
  /** C.2 (só com o router): modelo da chamada, nível pedido e esforço enviado (AJ-07). */
  model?: string;
  level?: string;
  sentEffort?: string;
}
export interface ToolTrace {
  name: string;
  ms: number;
  timedOut: boolean;
  codigo: string | null;
  /** M5.7/M5.8: imóveis, período, quantidade e fonte; ausente em ferramenta que não consulta dado ou que não terminou. */
  scope?: ToolScope;
}

/** Motivo gravado conforme o fim da síntese. Sem síntese, nenhum. */
export const SYNTHESIS_REASON = {
  done: "sintese",
  skipped: "sintese_sem_tempo",
  empty: "sintese_vazia",
  failed: "sintese_falhou",
} as const;

export class TurnTrace {
  readonly startedAt: number;
  effort: string | null = null;
  /** 7.2.10-A2: laço que respondeu, só quando NÃO é o antigo (ausente no rastro = laço antigo). */
  engine: string | null = null;
  /** 7.2.10-A3: trocas para o modelo reserva (de, para, motivo, passo); ausente no rastro quando não houve. */
  readonly reserveSwitches: Array<{ from: string; to: string; reason: string; step: number }> = [];
  model: string | null = null;
  /** C.2: rastro do router (`meta.turn.route`), só quando a chave `ASSISTANT_AI_ROUTER` está ligada. */
  route: RouteTrace | null = null;
  /** M8: versão da IA que respondeu; ausente no rastro quando não deu para calcular. */
  version: AssistantVersion | null = null;
  knowledgeMs: number | null = null;
  readonly modelCalls: ModelCallTrace[] = [];
  readonly tools: ToolTrace[] = [];
  constructor(private readonly now: () => number = Date.now) {
    this.startedAt = now();
  }
  modelCall(c: ModelCallTrace & { model?: string }): void {
    if (c.model) this.model = c.model;
    if (this.modelCalls.length < MAX_ITEMS)
      this.modelCalls.push({
        step: c.step,
        final: c.final,
        ms: c.ms,
        ok: c.ok,
        inputTokens: c.inputTokens,
        outputTokens: c.outputTokens,
        ...(c.effort ? { effort: c.effort } : {}),
        ...(c.timedOut ? { timedOut: true } : {}),
        ...(c.emptyFinish ? { emptyFinish: c.emptyFinish } : {}),
        ...(c.level ? { model: c.model, level: c.level, ...(c.sentEffort ? { sentEffort: c.sentEffort } : {}) } : {}),
      });
  }
  tool(t: ToolTrace): void {
    if (this.tools.length < MAX_ITEMS) this.tools.push(t);
  }
  /**
   * Tokens que o provedor informou, nunca estimados. `complete: false` = alguma chamada não informou (falhou no
   * meio, por exemplo): a soma é um piso, e o rastro guarda quantas chamadas ficaram sem dado.
   */
  knownTokens(): {
    inputTokens: number;
    outputTokens: number;
    complete: boolean;
    callsWithoutUsage: number;
  } {
    let inputTokens = 0;
    let outputTokens = 0;
    let callsWithoutUsage = 0;
    for (const c of this.modelCalls) {
      if (c.inputTokens === null || c.outputTokens === null) callsWithoutUsage++;
      inputTokens += c.inputTokens ?? 0;
      outputTokens += c.outputTokens ?? 0;
    }
    return { inputTokens, outputTokens, complete: callsWithoutUsage === 0, callsWithoutUsage };
  }
  elapsedMs(): number {
    return Math.max(0, this.now() - this.startedAt);
  }
  /** Pergunta deste turno: a resposta leva o id, para a retomada parear sem depender do horário. */
  questionId: string | null = null;
  toMeta(state: TurnState, extra: { reason?: string | null } = {}): Record<string, unknown> {
    const tokens = this.knownTokens();
    return {
      v: TURN_TRACE_VERSION,
      state,
      questionId: this.questionId,
      tokensComplete: tokens.complete,
      callsWithoutUsage: tokens.callsWithoutUsage,
      startedAt: new Date(this.startedAt).toISOString(),
      totalMs: this.elapsedMs(),
      effort: this.effort,
      ...(this.engine ? { engine: this.engine } : {}),
      ...(this.reserveSwitches.length ? { reserveSwitches: this.reserveSwitches } : {}),
      ...(this.route ? { route: capRouteTrace(this.route) } : {}),
      model: this.model,
      ...(this.version ? { version: this.version } : {}),
      knowledgeMs: this.knowledgeMs,
      modelCalls: this.modelCalls,
      tools: this.tools,
      ...(extra.reason ? { reason: extra.reason } : {}),
    };
  }
}

/**
 * O que fica gravado na PERGUNTA (`meta.turn`), antes de qualquer processamento. Quem grava é `TurnLease` (7.2.3);
 * pergunta anterior a ela não tem `runId` nem sinal de vida.
 */
export interface StoredTurn {
  v?: number;
  state?: string;
  startedAt?: string;
  /** Execução que responde a esta pergunta agora. */
  runId?: string;
  /** Último sinal de vida dessa execução. */
  beatAt?: string;
}

/** Sem sinal por mais que isso, a execução é dada como parada. */
export const TURN_ALIVE_MS = 45_000;

export function turnMetaOf(meta: unknown): StoredTurn | null {
  const t = ((meta ?? {}) as Record<string, unknown>)["turn"];
  return t && typeof t === "object" ? (t as StoredTurn) : null;
}

/** Sinal de vida da pergunta; `none` = pergunta sem sinal gravado (anterior à 7.2.3). */
export function turnSignal(meta: unknown, nowMs: number): "alive" | "stopped" | "none" {
  const beat = Date.parse(turnMetaOf(meta)?.beatAt ?? "");
  if (!Number.isFinite(beat)) return "none";
  return nowMs - beat <= TURN_ALIVE_MS ? "alive" : "stopped";
}

/**
 * Motivo técnico da falha, só como código (sem mensagem do provedor nem conteúdo da conversa).
 */
export function turnFailureReason(err: unknown): string {
  const e = err as { name?: unknown; status?: unknown; message?: unknown } | null;
  const name = typeof e?.name === "string" ? e.name : "";
  const msg = typeof e?.message === "string" ? e.message.toLowerCase() : "";
  if (
    name === "TimeoutError" ||
    name === "AbortError" ||
    msg.includes("aborted") ||
    msg.includes("timeout")
  )
    return "tempo_esgotado";
  if (name === "AiCostLedgerError") return "registro_de_custo";
  if (typeof e?.status === "number") return `servico_externo_${e.status}`;
  if (name === "AiGatewayError") return "servico_externo";
  return "indeterminado";
}

/**
 * Estado de um turno a partir do que está gravado: meta da pergunta e meta da resposta seguinte (ou `null`).
 * Sem resposta: `running` até `TURN_STALE_MS`, depois `interrupted` (processo encerrado sem gravar o fim).
 */
export function turnStatus(
  question: { meta: unknown },
  answer: { meta: unknown } | null,
  nowMs: number,
  staleMs = TURN_STALE_MS,
): TurnStatus | "unknown" {
  if (answer) {
    const m = (answer.meta ?? {}) as Record<string, unknown>;
    const t = m["turn"] as { state?: unknown } | undefined;
    if (t && typeof t.state === "string") return t.state as TurnState;
    return m["failed"] === true ? "failed" : "completed";
  }
  const signal = turnSignal(question.meta, nowMs);
  if (signal !== "none") return signal === "alive" ? "running" : "interrupted";
  const t = turnMetaOf(question.meta);
  const started = typeof t?.startedAt === "string" ? Date.parse(t.startedAt) : NaN;
  if (!Number.isFinite(started)) return "unknown";
  return nowMs - started > staleMs ? "interrupted" : "running";
}

/**
 * Resposta de uma pergunta, entre as mensagens seguintes JÁ na ordem estável (7.2.7, retomada):
 *  - resposta que declara `turn.questionId` só vale para essa pergunta (pareamento inequívoco);
 *  - resposta antiga, sem `questionId`, só vale se vier imediatamente depois da pergunta (nenhuma outra
 *    pergunta no meio) — senão pertence a outro turno.
 */
export function findAnswerFor<T extends { id: string; role: string; meta?: unknown }>(
  questionId: string,
  following: readonly T[],
): T | null {
  let userSeen = false;
  for (const r of following) {
    if (r.id === questionId) continue;
    // Registro de ação confirmada não é resposta: com a rajada, ele pode entrar enquanto a pergunta ainda roda.
    if (((r.meta ?? {}) as Record<string, unknown>)["executedAction"]) continue;
    if (r.role !== "assistant") {
      userSeen = true;
      continue;
    }
    const t = ((r.meta ?? {}) as Record<string, unknown>)["turn"] as
      { questionId?: unknown } | undefined;
    const qid = typeof t?.questionId === "string" ? t.questionId : null;
    if (qid !== null) {
      if (qid === questionId) return r;
      continue;
    }
    if (!userSeen) return r;
  }
  return null;
}

/* ─────────── ordem estável do histórico (7.2.7-A/B) ─────────── */

export interface OrderableMessage {
  id: string;
  role: string;
  created_at?: string;
  createdAt?: string;
}

/**
 * Ordem do histórico: horário; no MESMO horário (pergunta e resposta gravadas no mesmo INSERT), a pergunta vem
 * antes da resposta; por fim o id. Não altera horário nenhum: o desempate é só na leitura.
 */
export function compareAssistantMessages(a: OrderableMessage, b: OrderableMessage): number {
  const sa = a.created_at ?? a.createdAt ?? "";
  const sb = b.created_at ?? b.createdAt ?? "";
  const ta = Date.parse(sa);
  const tb = Date.parse(sb);
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb;
  // mesmo milissegundo: o banco guarda microssegundos ("…04.491999+00:00"); no mesmo formato, o texto desempata
  if (Number.isFinite(ta) && Number.isFinite(tb) && sa !== sb && sa.length > 0 && sb.length > 0) {
    const fa = /\.(\d+)/.exec(sa)?.[1] ?? "";
    const fb = /\.(\d+)/.exec(sb)?.[1] ?? "";
    const pa = fa.padEnd(6, "0");
    const pb = fb.padEnd(6, "0");
    if (pa !== pb) return pa < pb ? -1 : 1;
  }
  const ra = a.role === "user" ? 0 : 1;
  const rb = b.role === "user" ? 0 : 1;
  if (ra !== rb) return ra - rb;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function sortAssistantMessages<T extends OrderableMessage>(rows: readonly T[]): T[] {
  return [...rows].sort(compareAssistantMessages);
}

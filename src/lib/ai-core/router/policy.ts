/**
 * C.2 (7.2.10-B) — política do Router Elástico das duas IAs (desenho aprovado pelo GPT em 16/12/2026, revisão 3,
 * `auditoria/c2/DESENHO-C2-ROUTER.md` no commit 3fe03ec6).
 *
 *  - Primário = Gemini (`MODEL_RESERVA`, Flash) nas duas IAs; escalonamento = Astra (`MODEL_TITULAR`).
 *  - O modelo NUNCA pede o próprio escalonamento: só sinais estruturais (`signals.ts`) decidem. SUBSTITUÍDO pela
 *    decisão do titular de 26/12/2026 quando a base elástica está ligada (`elasticity.ts`): o modelo decide.
 *  - No máximo 1 escalonamento por turno, só em fronteira segura; o retorno ao Gemini é no turno seguinte
 *    (`MAX_RETURNS` é contador preparado, NÃO funcionalidade da v1).
 *  - Circuito por fornecedor em memória (`breaker.ts`); rota inicial pela tabela do AJ-01.
 *  - O Astra só começa com orçamento (`ESCALATE_MIN_MS`, AJ-03), na rota inicial e no escalonamento.
 *
 * Nada aqui liga sozinho: as IAs só consultam o router com as chaves `ASSISTANT_AI_ROUTER` / `GUEST_AI_ROUTER`.
 */
import { breakerKey, MODEL_RESERVA, MODEL_TITULAR, type ModelSpec } from "../catalog";
import type { ELASTIC_POLICY_VERSION } from "../elasticity";

export const ROUTER_POLICY_VERSION = "c2.v1";
export const ROUTER_PRIMARY_MODEL = MODEL_RESERVA;
export const ROUTER_ESCALATION_MODEL = MODEL_TITULAR;

/** Pontuação mínima dos sinais de execução para escalar (parâmetro inicial; a C.3 calibra). */
export const ESCALATE_SCORE = 4;
/** Orçamento mínimo para o Astra começar uma chamada (rota inicial ou escalonamento). */
export const ESCALATE_MIN_MS = 25_000;
export const MAX_ESCALATIONS = 1;
/** Contador preparado; a política v1 não volta ao Gemini dentro do turno. */
export const MAX_RETURNS = 1;
/** Contexto grande (tokens estimados). */
export const CONTEXT_TOKENS_HIGH = 60_000;

/** Pesos dos sinais de execução (tabela exportada para a C.3 calibrar sem mudar código). */
export const ROUTER_WEIGHTS = Object.freeze({
  resposta_vazia: 3,
  passos_metade: 2,
  repeticao_efetiva: 2,
  dependencia: 2,
  sequencia: 0,
  peso_ferramentas_teto: 4,
  ambiguidade: 1,
  contexto: 2,
  falha_recuperavel: 1,
  falha_recuperavel_teto: 2,
});

export type Vendor = ModelSpec["vendor"];

export type InitialReason =
  | "forte"
  | "padrao"
  | "breaker_open:google"
  | "breaker_open:openai"
  | "sem_orcamento_astra"
  | "sem_orcamento"
  | "ambos_indisponiveis";

export interface InitialRouteInput {
  /** Sinal FORTE de entrada (B2.1). */
  strong: boolean;
  primary: ModelSpec;
  escalation: ModelSpec;
  /** Fornecedor disponível agora (circuito fechado, ou meio-aberto com a vaga de prova livre). Não reserva a vaga. */
  canUse: (key: string) => boolean;
  /** Orçamento para a 1ª chamada; `null` = orçamento desconhecido = INSUFICIENTE (AJ-03: nenhuma chamada sem prazo). */
  budgetMs: number | null;
}

export interface InitialRoute {
  /** `null` = nenhuma chamada (falha técnica explícita ou fechamento por falta de tempo). */
  model: ModelSpec | null;
  reason: InitialReason;
}

/** AJ-03: orçamento nulo nunca é suficiente. */
const fits = (budgetMs: number | null, min: number) => budgetMs !== null && budgetMs >= min;

/** Rota inicial do turno: tabela do AJ-01 com o orçamento do AJ-03. Pura. */
export function initialRoute(input: InitialRouteInput): InitialRoute {
  const { primary, escalation, strong, budgetMs } = input;
  const gOk = input.canUse(breakerKey(primary));
  const oOk = input.canUse(breakerKey(escalation));
  const astraFits = fits(budgetMs, ESCALATE_MIN_MS);
  const anyFits = budgetMs !== null && budgetMs > 0;
  if (!gOk && !oOk) return { model: null, reason: "ambos_indisponiveis" };
  if (strong && oOk && astraFits) return { model: escalation, reason: "forte" };
  if (gOk && anyFits) {
    if (strong && !oOk) return { model: primary, reason: "breaker_open:openai" };
    if (strong && !astraFits) return { model: primary, reason: "sem_orcamento_astra" };
    return { model: primary, reason: "padrao" };
  }
  if (!gOk && oOk && astraFits) return { model: escalation, reason: "breaker_open:google" };
  return { model: null, reason: "sem_orcamento" };
}

/** Uma decisão do router no turno (só códigos e números: nunca texto, argumentos ou raciocínio). */
export interface RouteDecision {
  step: number;
  from: string;
  to: string;
  /** `handoff`, `handback` e `handoff_refused` só existem na base elástica (`elasticity.ts`): o modelo pediu. */
  kind: "escalate" | "return" | "reserve" | "breaker" | "handoff" | "handback" | "handoff_refused";
  reasonCodes: string[];
  score: number;
}

/** Rastro do router no turno (`meta.turn.route` no Assistente; log `[guest-ai-router]` na Guest). */
export interface RouteTrace {
  v: typeof ROUTER_POLICY_VERSION | typeof ELASTIC_POLICY_VERSION;
  correlationId: string | null;
  primary: string;
  initial: { model: string | null; level: string; category: string; reason: InitialReason };
  decisions: RouteDecision[];
  breaker: string[];
  truncated?: true;
}

/** Teto do rastro gravado (AJ-06). */
export const ROUTE_TRACE_MAX_BYTES = 2048;
export const ROUTE_TRACE_MAX_ITEMS = 4;

/** Aplica os tetos do AJ-06: no máximo 4 decisões e 4 eventos de circuito, e 2 KB no total (corta e marca). */
export function capRouteTrace(trace: RouteTrace): RouteTrace {
  let out: RouteTrace = {
    ...trace,
    decisions: trace.decisions.slice(0, ROUTE_TRACE_MAX_ITEMS),
    breaker: trace.breaker.slice(0, ROUTE_TRACE_MAX_ITEMS),
  };
  if (out.decisions.length < trace.decisions.length || out.breaker.length < trace.breaker.length) out.truncated = true;
  const size = (t: RouteTrace) => new TextEncoder().encode(JSON.stringify(t)).length;
  while (size(out) > ROUTE_TRACE_MAX_BYTES && (out.decisions.length || out.breaker.length)) {
    out = out.breaker.length
      ? { ...out, breaker: out.breaker.slice(0, -1), truncated: true }
      : { ...out, decisions: out.decisions.slice(0, -1), truncated: true };
  }
  if (size(out) > ROUTE_TRACE_MAX_BYTES) out = { ...out, correlationId: null, truncated: true };
  return out;
}

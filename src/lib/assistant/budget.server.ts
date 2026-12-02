// ORÇAMENTO DO ASSISTENTE — leitura do estado e registro do turno. Único arquivo do assistente que usa o cliente
// administrativo, e só para o LIVRO (função `assistant_budget_state` e tabela `assistant_turn_costs`, ambas
// service_role); nenhum dado de negócio passa por aqui (exceção "b" da GOVERNANCE.md, Pilar 3).
// Função ausente (migration ainda não aplicada) ⇒ o turno segue, com alerta no log; qualquer outra falha de leitura
// também não derruba o turno: o registro de custo do gateway continua sendo a barreira ("sem registro, sem chamada").
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel.)
import { pricingFor, calculatedCostUsd } from "@/lib/ai-cost/ledger";
import { AI_GATEWAY_ROUTE } from "@/lib/ai-cost/metered-fetch.server";
import type { AssistantBudgetState, AssistantBudgetStatus } from "./budget";

type Rpc = (
  fn: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { code?: string | null; message?: string } | null }>;
type Insert = (row: Record<string, unknown>) => PromiseLike<{ error: { message?: string } | null }>;
export type BudgetDeps = { rpc?: Rpc; insert?: Insert; now?: () => number };

const FUNCTION_MISSING = new Set(["PGRST202", "42883", "42P01", "PGRST205"]);

async function defaults(deps: BudgetDeps): Promise<{ rpc: Rpc; insert: Insert }> {
  if (deps.rpc && deps.insert) return { rpc: deps.rpc, insert: deps.insert };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as unknown as {
    rpc: Rpc;
    from: (t: string) => { insert: Insert };
  };
  return {
    rpc: deps.rpc ?? ((fn, args) => admin.rpc(fn, args)),
    insert: deps.insert ?? ((row) => admin.from("assistant_turn_costs").insert(row)),
  };
}

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

// `null` = não foi possível saber (conta sem atribuição, migration não aplicada ou falha de leitura): o turno segue.
export async function readAssistantBudget(
  tenantId: string | null,
  deps: BudgetDeps = {},
): Promise<AssistantBudgetState | null> {
  if (!tenantId) return null;
  try {
    const { rpc } = await defaults(deps);
    const { data, error } = await rpc("assistant_budget_state", { p_tenant: tenantId });
    if (error) {
      if (FUNCTION_MISSING.has(error.code ?? ""))
        console.error("[ALERTA][assistant-budget] migration não aplicada");
      else console.error("[ALERTA][assistant-budget] leitura falhou", error.code ?? "");
      return null;
    }
    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
    const limitUsd = num(row?.["limit_usd"]);
    const elasticCapUsd = num(row?.["elastic_cap_usd"]);
    const spentUsd = num(row?.["spent_usd"]);
    return limitUsd === null || elasticCapUsd === null || spentUsd === null
      ? null
      : { limitUsd, elasticCapUsd, spentUsd };
  } catch {
    console.error("[ALERTA][assistant-budget] leitura falhou");
    return null;
  }
}

export type TurnCostInput = {
  userId: string;
  accountId: string | null;
  propertyId: string | null;
  threadId: string | null;
  modelId: string | null;
  steps: number | null;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  budgetStatus: AssistantBudgetStatus;
  blocked?: boolean;
};

// Custo técnico do turno (tokens × preço do catálogo). Sem preço no catálogo: fica nulo e marcado, nunca presumido.
export function turnCostRow(i: TurnCostInput, nowMs: number): Record<string, unknown> {
  const pricing = i.modelId ? pricingFor(AI_GATEWAY_ROUTE, i.modelId, nowMs) : null;
  const cost =
    pricing && !i.blocked
      ? calculatedCostUsd(pricing, { inputTokens: i.inputTokens, outputTokens: i.outputTokens })
      : null;
  return {
    user_id: i.userId,
    account_id: i.accountId,
    unattributed_reason: i.accountId ? null : "user_account_not_single",
    property_id: i.propertyId,
    thread_id: i.threadId,
    model_id: i.modelId,
    steps: i.steps,
    input_tokens: Math.max(0, Math.round(i.inputTokens)),
    output_tokens: Math.max(0, Math.round(i.outputTokens)),
    latency_ms: Math.max(0, Math.round(i.latencyMs)),
    calculated_cost_usd: i.blocked ? 0 : cost,
    cost_basis: i.blocked ? "blocked" : cost === null ? "not_priced" : "calculated",
    budget_status: i.budgetStatus,
  };
}

// Nunca derruba o turno: o registro por turno é complementar ao livro de custos, que já protege a chamada.
export async function recordAssistantTurnCost(
  i: TurnCostInput,
  deps: BudgetDeps = {},
): Promise<boolean> {
  try {
    const { insert } = await defaults(deps);
    const { error } = await insert(turnCostRow(i, (deps.now ?? Date.now)()));
    if (error) {
      console.error("[ALERTA][assistant-budget] registro do turno falhou");
      return false;
    }
    return true;
  } catch {
    console.error("[ALERTA][assistant-budget] registro do turno falhou");
    return false;
  }
}

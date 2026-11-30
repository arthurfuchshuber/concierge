// LIVRO DE CUSTOS DA IA — porta para o banco (RPCs `ai_cost_open_attempt` e `ai_cost_settle_attempt`, EXECUTE só
// service_role). É o ÚNICO arquivo que grava no livro. Regras de falha:
//  - o banco respondeu que as funções não existem (migration ainda não aplicada) ⇒ `not_installed`: a chamada segue
//    como antes da Etapa Financeira 1, com alerta no log a cada chamada. É a única situação em que uma chamada sai sem
//    registro, e ela acaba quando a migration é aplicada;
//  - qualquer outra falha ao ABRIR ⇒ `error`: quem chama não vai à rede (sem registro, sem consumo);
//  - falha ao LIQUIDAR ⇒ a tentativa fica aberta e conta pelo pior caso reservado (nunca some).

import { TURN_MAX_COST_USD, turnListingDailyCostUsd } from "@/lib/guest-ai/turn/contracts";
import {
  openPayload,
  settlePayload,
  type AiCostLedger,
  type AttemptOpenInput,
  type AttemptOpenResult,
} from "./ledger";
import { aiCostDomain } from "./origins";

export type AiCostRpc = (
  fn: "ai_cost_open_attempt" | "ai_cost_settle_attempt",
  args: { p: Record<string, unknown> },
) => PromiseLike<{ data: unknown; error: { code?: string | null } | null }>;

/** PostgREST e PostgreSQL para "função inexistente". */
const FUNCTION_MISSING = new Set(["PGRST202", "42883"]);
/** Depois de constatar a ausência, espera isto antes de perguntar de novo ao banco. */
export const NOT_INSTALLED_RECHECK_MS = 60_000;

export interface AiCostLedgerOptions {
  env?: Readonly<Record<string, string | undefined>>;
  now?: () => number;
  /** Alertas operacionais (códigos fixos, sem conteúdo de conversa). */
  alert?: (code: string, detail: Record<string, string | number | null>) => void;
}

const defaultAlert: NonNullable<AiCostLedgerOptions["alert"]> = (code, detail) =>
  console.error("[ALERTA][ai-cost]", code, JSON.stringify(detail));

export function createAiCostLedger(rpc: AiCostRpc, opts: AiCostLedgerOptions = {}): AiCostLedger {
  const now = opts.now ?? (() => Date.now());
  const alert = opts.alert ?? defaultAlert;
  let missingUntil = 0;

  const open = async (i: AttemptOpenInput): Promise<AttemptOpenResult> => {
    const detail = {
      origin: i.cost.origin,
      model: i.modelId,
      call: i.callId,
      attempt: i.attemptNo,
    };
    if (now() < missingUntil) {
      alert("ledger_not_installed", detail);
      return { kind: "not_installed" };
    }
    // a chamada da IA de atendimento leva os MESMOS parâmetros que a reivindicação do turno usa (teto por anúncio e
    // teto do turno); o banco só os aplica quando a tentativa não está dentro de uma geração já reivindicada
    const budget =
      aiCostDomain(i.cost.origin) === "guest_ai"
        ? {
            dailyCostLimitUsd: turnListingDailyCostUsd(opts.env ?? process.env),
            turnCostCeilingUsd: TURN_MAX_COST_USD,
          }
        : null;
    try {
      const res = await rpc("ai_cost_open_attempt", { p: openPayload(i, budget) });
      if (res.error) {
        if (FUNCTION_MISSING.has(res.error.code ?? "")) {
          missingUntil = now() + NOT_INSTALLED_RECHECK_MS;
          alert("ledger_not_installed", detail);
          return { kind: "not_installed" };
        }
        alert("ledger_open_failed", { ...detail, code: res.error.code ?? null });
        return { kind: "error" };
      }
      const d = res.data as { result?: unknown; attempt_id?: unknown; reason?: unknown } | null;
      if (d?.result === "opened" && typeof d.attempt_id === "string")
        return { kind: "opened", attemptId: d.attempt_id };
      if (d?.result === "budget_daily_exceeded") return { kind: "budget_daily_exceeded" };
      const reason = typeof d?.reason === "string" ? d.reason : "unknown";
      alert("ledger_open_refused", { ...detail, reason });
      return { kind: "invalid", reason };
    } catch {
      alert("ledger_open_failed", { ...detail, code: "exception" });
      return { kind: "error" };
    }
  };

  return {
    open,
    async settle(i) {
      try {
        const res = await rpc("ai_cost_settle_attempt", { p: settlePayload(i) });
        const result = (res.data as { result?: unknown } | null)?.result;
        if (res.error || (result !== "settled" && result !== "already_settled"))
          alert("ledger_settle_failed", {
            attempt: i.attemptId,
            code: res.error?.code ?? (typeof result === "string" ? result : null),
          });
      } catch {
        alert("ledger_settle_failed", { attempt: i.attemptId, code: "exception" });
      }
    },
  };
}

let shared: AiCostLedger | null = null;

/** O livro de produção (cliente administrativo, carregado sob demanda). */
export async function getAiCostLedger(): Promise<AiCostLedger> {
  if (shared) return shared;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const client = supabaseAdmin as unknown as {
    rpc: (fn: string, args: unknown) => ReturnType<AiCostRpc>;
  };
  shared = createAiCostLedger((fn, args) => client.rpc(fn, args));
  return shared;
}

// PLANO VIGENTE PARA REATIVAR MEMBRO (26/12/2026, achado de segurança). Mesma regra do gatilho do banco
// `guard_account_member_direct_write`: a tela grava com a chave de serviço, que o gatilho não confere, então a
// conferência é repetida aqui. Mudou a regra no banco, muda aqui.
export type TeamPlanRow = {
  status?: string | null;
  current_period_end?: string | null;
  trial_ends_at?: string | null;
  created_at?: string | null;
};

const TRIAL_DAYS_MS = 7 * 86_400_000;

export const MSG_REACTIVATE_NEEDS_PLAN = "Reativar atendentes requer uma assinatura ativa.";

export function planAllowsTeamAccess(row: TeamPlanRow, now: number = Date.now()): boolean {
  const end = row.current_period_end ? Date.parse(row.current_period_end) : null;
  const endOpen = end === null || end > now;
  if (row.status === "active" || row.status === "past_due") return endOpen;
  if (row.status === "trialing") {
    const trialEnd = row.trial_ends_at
      ? Date.parse(row.trial_ends_at)
      : row.created_at
        ? Date.parse(row.created_at) + TRIAL_DAYS_MS
        : null;
    return trialEnd !== null && trialEnd > now && endOpen;
  }
  if (row.status === "canceled") return end !== null && end > now;
  return false;
}

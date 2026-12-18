/**
 * FASE 53 (18/12/2026) — CONTRATO ELÁSTICO DE PERMISSÕES, ESPELHO DA FUNÇÃO SQL `public.has_member_permission`.
 *
 * Regra do titular: todo recurso/permissão nova nasce concedida (leitura e escrita) para quem tem acesso
 * gerencial/operacional, e prestador de serviço NUNCA herda nada além de ver a operação (salvaguarda da Fase 52).
 *
 * Ordem, a MESMA da função no banco (conferida em produção em 18/12/2026, só leitura):
 *  1. titular da conta (a pessoa é o próprio dono) → sempre sim;
 *  2. sem vínculo ATIVO com a conta → não;
 *  3. prestador de serviço (`service_providers.member_user_id`, em qualquer conta) → só `operation_view`;
 *  4. co-titular (`role = 'owner'`) → sempre sim, sem olhar a tabela;
 *  5. linha gravada em `account_member_permissions` → vale o que está gravado (revogação explícita continua valendo);
 *  6. operador (`role = 'agent'`) sem linha → sim (permissão nova nasce concedida);
 *  7. leitor (`role = 'viewer'`) sem linha → só as permissões de ver (`*_view`);
 *  8. qualquer outro caso → não.
 *
 * Módulo puro (sem banco): a tela, o "o que eu posso" e o caminho de reserva do servidor usam a MESMA regra,
 * e a suíte da Fase 53 trava a equivalência com a função SQL.
 */

export type MemberRole = "owner" | "agent" | "viewer";

export type MemberPermissionFacts = {
  /** A pessoa é o próprio titular da conta. */
  isAccountOwner: boolean;
  /** Vínculo ATIVO com a conta (`account_members.status = 'active'`); `null` = sem vínculo ativo. */
  memberRole: MemberRole | string | null;
  /** Aparece em `service_providers.member_user_id` (qualquer conta, igual ao banco). */
  isServiceProvider: boolean;
  /** Linha gravada para ESTA permissão; `undefined` = não há linha. */
  explicitGrant: boolean | undefined;
};

/** Única permissão que um prestador de serviço recebe (cards da operação, sem valores; o resto é filtrado nas telas). */
export const PROVIDER_ALLOWED_PERMISSION = "operation_view";

export function resolveMemberPermission(permission: string, facts: MemberPermissionFacts): boolean {
  if (facts.isAccountOwner) return true;
  if (!facts.memberRole) return false;
  if (facts.isServiceProvider) return permission === PROVIDER_ALLOWED_PERMISSION;
  if (facts.memberRole === "owner") return true;
  if (facts.explicitGrant !== undefined) return facts.explicitGrant === true;
  if (facts.memberRole === "agent") return true;
  if (facts.memberRole === "viewer") return permission.endsWith("_view");
  return false;
}

/** Mapa completo para um catálogo de permissões (a tela e `getMyPermissions`). */
export function resolveMemberPermissionMap<P extends string>(
  catalog: readonly P[],
  facts: Omit<MemberPermissionFacts, "explicitGrant">,
  explicit: Partial<Record<string, boolean>>,
): Record<P, boolean> {
  const out = {} as Record<P, boolean>;
  for (const p of catalog)
    out[p] = resolveMemberPermission(p, { ...facts, explicitGrant: explicit[p] });
  return out;
}

/** Papéis que nascem com todas as permissões gravadas como concedidas ao entrar na conta. */
export function rolesSeededWithAllPermissions(role: string | null | undefined): boolean {
  return role === "owner" || role === "agent";
}

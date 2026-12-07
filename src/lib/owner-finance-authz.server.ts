import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * H2 (07/12/2026) — escrita no financeiro do proprietário (livro-caixa e documentos avulsos).
 *
 * Passa: o titular da conta (autoridade implícita), membro ativo com `clients_manage` concedida
 * (`has_member_permission`, sem padrão: sem linha = negado) ou administrador SaaS. A RLS das tabelas
 * (migration 20261207180000) repete a regra no banco; para o admin SaaS ela só aceita a conta da qual ele
 * também é membro ativo, que é o alcance que ele já tinha antes da H2.
 *
 * Falha FECHADA: erro em qualquer consulta de autorização nega o acesso. Não há fallback com padrões
 * (diferente de `requireMemberPermission`, ver H1-N2).
 *
 * `accountOwnerId` tem de ser a conta do REGISTRO que será escrito (resolvida no servidor), nunca um valor
 * vindo do navegador sem conferência.
 */
export async function requireOwnerFinanceWrite(
  supabase: SupabaseClient,
  userId: string,
  accountOwnerId: string | null | undefined,
): Promise<void> {
  if (!userId || !accountOwnerId) throw new Error("Sem permissão para esta ação.");
  if (accountOwnerId === userId) return;

  const { data: canManage, error } = await supabase.rpc("has_member_permission", {
    _user_id: userId,
    _owner_id: accountOwnerId,
    _permission: "clients_manage",
  });
  if (error) throw new Error("Não foi possível validar as permissões.");
  if (canManage === true) return;

  const { data: isAdmin, error: adminError } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (adminError) throw new Error("Não foi possível validar as permissões.");
  if (isAdmin === true) return;

  throw new Error("Sem permissão para esta ação.");
}

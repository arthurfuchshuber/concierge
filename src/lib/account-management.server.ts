import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveAuthorizedAccountOwnerId } from "./account-scope.server";

/**
 * Quem ALTERA e quem só CONSULTA o que é da empresa (regra do titular, 28/12/2026). Fica fora de
 * `account-scope.server.ts` porque lê o vínculo com o cliente de serviço (a proteção de linha do banco esconde do
 * sócio as linhas do titular), e aquele módulo é alcançado pelo Assistente do painel, que não usa cliente de serviço.
 */
export const COMPANY_OWNER_ONLY_MESSAGE = "Por enquanto, só o titular da conta conecta e opera esta integração.";
export const COMPANY_MANAGER_ONLY_MESSAGE = "Apenas o titular, um sócio ou o administrador da conta pode alterar esta integração.";

/**
 * Sócio (28/12/2026, regra do titular): vínculo ATIVO com papel "owner" na conta, e não prestador de serviço
 * (mesma ordem de `has_member_permission`: prestador nunca herda o papel). Leitura com falha = não é sócio.
 */
export async function isAccountPartner(userId: string, ownerId: string): Promise<boolean> {
  if (userId === ownerId) return false;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [member, provider] = await Promise.all([
    supabaseAdmin.from("account_members").select("role").eq("owner_id", ownerId).eq("member_user_id", userId).eq("status", "active").maybeSingle(),
    supabaseAdmin.from("service_providers").select("id").eq("member_user_id", userId).limit(1),
  ]);
  if (member.error || provider.error) return false;
  return member.data?.role === "owner" && (provider.data ?? []).length === 0;
}

/**
 * Conta efetiva para AÇÕES que mudam o que é da EMPRESA (conectar/desconectar integrações): além de
 * `resolveAuthorizedAccountOwnerId`, exige ser o titular, um sócio ou administrador SaaS. O resto da equipe só lê.
 */
export async function resolveManagedAccountOwnerId(
  supabase: SupabaseClient,
  userId: string,
  requestedOwnerId?: string | null,
): Promise<string> {
  const owner = await resolveAuthorizedAccountOwnerId(supabase, userId, requestedOwnerId);
  if (owner === userId) return owner;
  const { data: isAdmin, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error) throw new Error("Não foi possível validar o acesso à conta.");
  if (!isAdmin && !(await isAccountPartner(userId, owner))) throw new Error(COMPANY_MANAGER_ONLY_MESSAGE);
  return owner;
}

/**
 * Conta e alcance de quem só CONSULTA algo da empresa: titular e administrador veem tudo; a equipe vê os imóveis
 * que atende (`allowed`, `null` = todos); prestador de serviço fica fora (fronteira da Fase 52).
 */
export async function resolveTeamReadScope(
  supabase: SupabaseClient,
  userId: string,
  requestedOwnerId?: string | null,
): Promise<{ ownerId: string; allowed: string[] | null }> {
  const ownerId = await resolveAuthorizedAccountOwnerId(supabase, userId, requestedOwnerId);
  if (ownerId === userId) return { ownerId, allowed: null };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const provider = await supabaseAdmin.from("service_providers").select("id").eq("member_user_id", userId).limit(1);
  if (provider.error) throw new Error("Não foi possível validar o acesso à conta.");
  if ((provider.data ?? []).length > 0) throw new Error("Acesso negado à conta solicitada.");
  const { visiblePropertyIds } = await import("@/lib/permissions/property-scope.server");
  return { ownerId, allowed: await visiblePropertyIds(userId, ownerId) };
}

/**
 * Trava das rotinas que já recebem a CONTA resolvida (contas do Airbnb): titular, sócio ou administrador passam;
 * o resto da equipe recebe a recusa. Leitura que falha = recusa.
 */
export async function assertCompanyManager(userId: string, accountId: string): Promise<void> {
  if (userId === accountId) return;
  if (await isAccountPartner(userId, accountId)) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error || !data) throw new Error(COMPANY_MANAGER_ONLY_MESSAGE);
}

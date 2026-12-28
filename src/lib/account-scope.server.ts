import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Resolve a conta efetiva sem jamais confiar apenas no identificador enviado
 * pelo navegador. Uma conta solicitada só é aceita para o próprio titular,
 * membro ativo da conta ou administrador SaaS.
 */
export async function resolveAuthorizedAccountOwnerId(
  supabase: SupabaseClient,
  userId: string,
  requestedOwnerId?: string | null,
): Promise<string> {
  if (requestedOwnerId) {
    if (requestedOwnerId === userId) return userId;

    const [{ data: isAdmin, error: adminError }, { data: membership, error: membershipError }] =
      await Promise.all([
        supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
        supabase
          .from("account_members")
          .select("id")
          .eq("owner_id", requestedOwnerId)
          .eq("member_user_id", userId)
          .eq("status", "active")
          .maybeSingle(),
      ]);

    if (adminError) throw new Error("Não foi possível validar o acesso à conta.");
    if (membershipError) throw new Error("Não foi possível validar o vínculo com a conta.");
    if (isAdmin || membership) return requestedOwnerId;
    throw new Error("Acesso negado à conta solicitada.");
  }

  const [{ data: own }, { data: memberships }] = await Promise.all([
    supabase.from("properties").select("id").eq("owner_id", userId).limit(1),
    supabase
      .from("account_members")
      .select("owner_id")
      .eq("member_user_id", userId)
      .eq("status", "active"),
  ]);

  if ((own ?? []).length > 0) return userId;
  const ownerIds = Array.from(new Set((memberships ?? []).map((row) => String(row.owner_id))));
  if (ownerIds.length === 1) return ownerIds[0];
  return userId;
}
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
 * Perfil pessoal: nunca herda a conta por vínculo implícito de equipe.
 * Só usa outro titular quando explicitamente solicitado (impersonação) e autorizado.
 */
export async function resolveProfileOwnerId(
  supabase: SupabaseClient,
  userId: string,
  requestedOwnerId?: string | null,
): Promise<string> {
  if (!requestedOwnerId || requestedOwnerId === userId) return userId;
  return resolveAuthorizedAccountOwnerId(supabase, userId, requestedOwnerId);
}

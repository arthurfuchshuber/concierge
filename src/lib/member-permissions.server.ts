import type { SupabaseClient } from "@supabase/supabase-js";
import type { MemberPermission } from "./member-permissions.functions";
import { resolveMemberPermission } from "./member-permission-resolver";

/**
 * Server-side guard: throws if the caller does not have `permission`
 * within `ownerId`'s account. The owner themselves always passes.
 * Uses the SQL security-definer function `public.has_member_permission`.
 */
export async function requireMemberPermission(
  supabase: SupabaseClient,
  userId: string,
  ownerId: string,
  permission: MemberPermission,
): Promise<void> {
  if (userId === ownerId) return;
  const { data, error } = await supabase.rpc("has_member_permission", {
    _user_id: userId,
    _owner_id: ownerId,
    _permission: permission,
  });
  if (!error) {
    if (!data) throw new Error("Sem permissão para esta ação.");
    return;
  }

  // Fallback server-side para o caso de a chamada RPC ser bloqueada por grant/cache.
  // Mantém a hierarquia correta: só passa se o usuário for membro ativo da conta
  // alvo e a permissão explícita/default dessa conta permitir a ação.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: member, error: memberError } = await supabaseAdmin
    .from("account_members")
    .select("id, role")
    .eq("owner_id", ownerId)
    .eq("member_user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (memberError) throw new Error("Não foi possível validar as permissões.");
  if (!member) throw new Error("Sem permissão para esta ação.");

  const [{ data: row, error: rowError }, { data: providers, error: providerError }] = await Promise.all([
    supabaseAdmin
      .from("account_member_permissions")
      .select("granted")
      .eq("owner_id", ownerId)
      .eq("member_user_id", userId)
      .eq("permission", permission as never)
      .maybeSingle(),
    supabaseAdmin.from("service_providers").select("id").eq("member_user_id", userId).limit(1),
  ]);
  if (rowError || providerError) throw new Error("Não foi possível validar as permissões.");

  // FASE 53: o caminho de reserva decide pela MESMA regra da função SQL (member-permission-resolver.ts),
  // inclusive a salvaguarda do prestador. Papel desconhecido nunca ganha padrão: só vale linha gravada.
  const granted = resolveMemberPermission(permission, {
    isAccountOwner: false,
    memberRole: ((member as { role?: string | null }).role as string | null | undefined) ?? "unknown",
    isServiceProvider: (providers ?? []).length > 0,
    explicitGrant: row ? !!row.granted : undefined,
  });
  if (!granted) throw new Error("Sem permissão para esta ação.");
}

/**
 * Fase 48: versão que NÃO lança. `true` só com prova: o titular sempre passa; membro só se o banco confirmar
 * (`has_member_permission`). Qualquer erro (rede, permissão que o banco ainda não conhece) = `false`
 * (falha fechada, sem cair em padrão nenhum).
 */
export async function hasMemberPermission(
  supabase: { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> },
  userId: string,
  ownerId: string,
  permission: MemberPermission,
): Promise<boolean> {
  if (!userId || !ownerId) return false;
  if (userId === ownerId) return true;
  try {
    const { data, error } = await supabase.rpc("has_member_permission", {
      _user_id: userId,
      _owner_id: ownerId,
      _permission: permission,
    });
    return !error && data === true;
  } catch {
    /* silent — a failed permission lookup is treated as "not granted" (fail-closed) */
    return false;
  }
}

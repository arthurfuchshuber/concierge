/**
 * Quem é sócio e o que a equipe consulta do que é da empresa (28/12/2026). Fica fora de `account-scope.server.ts` porque
 * lê com o cliente de serviço, e o Assistente do painel alcança aquele módulo (guarda do Pilar 3,
 * `assistant-service-role-graph.test.ts`).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveAuthorizedAccountOwnerId } from "@/lib/account-scope.server";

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

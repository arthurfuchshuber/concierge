/**
 * FASE 52 · FRONTEIRA DO PRESTADOR DE SERVIÇO (regra do titular, 18/12/2026; reforçada em 28/12/2026).
 *
 * O prestador recebe só os cards da operação: não abre o Dossiê e não recebe valores da reserva em nenhuma tela.
 * "Prestador" é a MESMA definição de `has_member_permission` no banco: quem aparece em
 * `service_providers.member_user_id`, em qualquer conta. Na própria conta a pessoa é titular, nunca prestador.
 */
import { hasMemberPermission } from "@/lib/member-permissions.server";

export const PROVIDER_DOSSIER_DENIED =
  "Acesso negado: prestadores de serviço não possuem acesso ao Dossiê do imóvel.";

const CHECK_FAILED = "Não conseguimos conferir seu acesso a este imóvel. Tente de novo.";

type Viewer = { supabase: unknown; userId: string };

/** Lido com o cliente de servidor: a regra de leitura da tabela pode esconder a linha do próprio prestador. Lança se a leitura falhar. */
export async function isServiceProviderIn(
  userId: string,
  accountId: string | null,
): Promise<boolean> {
  if (userId === accountId) return false;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("service_providers")
    .select("id")
    .eq("member_user_id", userId);
  if (error) throw new Error(CHECK_FAILED);
  return (data ?? []).length > 0;
}

/** Porta do Dossiê (leitura e gravação). Falha de leitura também recusa. */
export async function assertNotProviderForDossier(
  viewer: Viewer,
  propertyId: string,
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = viewer.supabase as any;
  const { data, error } = await sb.from("properties").select("id, owner_id").in("id", [propertyId]);
  if (error) throw new Error(CHECK_FAILED);
  const ownerId = ((data ?? []) as Array<{ owner_id: string | null }>)[0]?.owner_id ?? null;
  if (await isServiceProviderIn(viewer.userId, ownerId)) throw new Error(PROVIDER_DOSSIER_DENIED);
}

/**
 * Quem vê os valores da reserva (repasse, comissão): titular, quem tem `financial_view` (o banco nunca a concede a
 * prestador) e administrador SaaS. Qualquer falha na conferência = não vê.
 */
export async function canSeeReservationMoney(
  viewer: Viewer,
  accountId: string | null,
): Promise<boolean> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = viewer.supabase as any;
  if (accountId && (await hasMemberPermission(sb, viewer.userId, accountId, "financial_view")))
    return true;
  try {
    const { data, error } = await sb.rpc("has_role", { _user_id: viewer.userId, _role: "admin" });
    return !error && data === true;
  } catch {
    /* silent — a failed role lookup is treated as "not admin" (fail-closed) */
    return false;
  }
}

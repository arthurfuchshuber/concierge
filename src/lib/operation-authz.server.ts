import type { SupabaseClient } from "@supabase/supabase-js";

const VALIDATION_FAILED = "Não foi possível validar as permissões.";
const DENIED = "Sem permissão para esta ação.";

/**
 * Ações de GESTÃO do funil da operação (desfazer etapa, não comparecimento, reabrir limpeza, "Limpeza não será
 * realizada", direcionar/retirar prestador da limpeza) exigem:
 *  - o titular da conta dona do imóvel (autoridade implícita);
 *  - membro ATIVO com "Agir na operação" (`operation_edit`, `has_member_permission`, sem padrão) que também VÊ o
 *    imóvel (`user_can_access_property`) — mesma composição de `can_manage_stay_authorizations` no banco;
 *  - administrador SaaS que seja membro ATIVO da conta (D-H3-4, 07/12/2026: admin não intervém em conta alheia).
 * Quem só vê a operação, prestador sem operation_edit, membro inativo e outra conta são recusados.
 *
 * H3-a (07/12/2026): falha FECHADA. Erro em qualquer consulta de autorização nega com "Não foi possível validar
 * as permissões." — não usa o fallback com padrões de `requireMemberPermission` (H1-N2).
 */
export async function requireOperationEditForProperty(
  supabase: SupabaseClient,
  userId: string,
  propertyId: string | null | undefined,
): Promise<void> {
  if (!propertyId) throw new Error("Registro não encontrado.");
  if (!userId) throw new Error(DENIED);
  const { data: prop, error: propError } = await supabase
    .from("properties")
    .select("owner_id")
    .eq("id", propertyId)
    .maybeSingle();
  if (propError) throw new Error(VALIDATION_FAILED);
  const ownerId = (prop as { owner_id?: string | null } | null)?.owner_id;
  if (!ownerId) throw new Error(DENIED);
  if (ownerId === userId) return;

  const { data: canEdit, error: permError } = await supabase.rpc("has_member_permission", {
    _user_id: userId,
    _owner_id: ownerId,
    _permission: "operation_edit",
  });
  if (permError) throw new Error(VALIDATION_FAILED);
  if (canEdit === true) {
    const { data: sees, error: seeError } = await supabase.rpc("user_can_access_property", {
      _user_id: userId,
      _property_id: propertyId,
    });
    if (seeError) throw new Error(VALIDATION_FAILED);
    if (sees === true) return;
    throw new Error(DENIED);
  }

  const { data: isAdmin, error: adminError } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (adminError) throw new Error(VALIDATION_FAILED);
  if (isAdmin === true) {
    const { data: isMember, error: memberError } = await supabase.rpc("is_account_member", {
      _user_id: userId,
      _owner_id: ownerId,
    });
    if (memberError) throw new Error(VALIDATION_FAILED);
    if (isMember === true) return;
  }
  throw new Error(DENIED);
}

/** Imóvel de uma estadia a partir da reserva ou do registro do guia. */
export async function propertyOfStay(
  supabase: SupabaseClient,
  ids: { reservationId?: string | null; logId?: string | null },
): Promise<string | null> {
  if (ids.reservationId) {
    const { data } = await supabase
      .from("property_reservations")
      .select("property_id")
      .eq("id", ids.reservationId)
      .maybeSingle();
    const p = (data as { property_id?: string } | null)?.property_id;
    if (p) return p;
  }
  if (ids.logId) {
    const { data } = await supabase
      .from("guide_access_logs")
      .select("property_id")
      .eq("id", ids.logId)
      .maybeSingle();
    return (data as { property_id?: string } | null)?.property_id ?? null;
  }
  return null;
}

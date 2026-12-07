import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Ações que mudam o funil da operação (desfazer etapa, não comparecimento,
 * reabrir limpeza) exigem: dono da conta do imóvel, admin SaaS ou membro com
 * "Agir na operação" (`operation_edit`). Quem só vê a operação não altera.
 */
export async function requireOperationEditForProperty(
  supabase: SupabaseClient,
  userId: string,
  propertyId: string | null | undefined,
): Promise<void> {
  if (!propertyId) throw new Error("Registro não encontrado.");
  const { data: prop } = await supabase
    .from("properties")
    .select("owner_id")
    .eq("id", propertyId)
    .maybeSingle();
  const ownerId = (prop as { owner_id?: string | null } | null)?.owner_id;
  if (!ownerId) throw new Error("Sem permissão para esta ação.");
  if (ownerId === userId) return;
  const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (isAdmin) return;
  const { requireMemberPermission } = await import("./member-permissions.server");
  await requireMemberPermission(supabase, userId, ownerId, "operation_edit");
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

/**
 * HANDOFF LIFECYCLE C0 (07/12/2026, contenção de segurança): quem pode RECEBER uma conversa transferida.
 *
 * Antes, `transferHandoffConversation` gravava `assigned_to = toUserId` sem conferir nada sobre o destinatário: um
 * usuário de outra conta, um membro inativo ou um membro sem `chat_respond` podia virar o responsável. Aqui a regra
 * espelha, pelo service role, as mesmas funções SQL que decidem o acesso no banco (`is_account_member`,
 * `member_can_see_property`, `has_member_permission`, conferidas em produção em 07/12/2026):
 *
 *  · o titular da conta (dono do imóvel) sempre pode receber;
 *  · fora ele, só membro ATIVO da MESMA conta (`account_members.owner_id` = dono do imóvel);
 *  · que enxergue o imóvel da conversa (`all_properties` ou atribuição ativa em `property_assignments`);
 *  · e que tenha `chat_respond` concedido explicitamente (sem linha = sem permissão, como no banco).
 *
 * Falha de consulta = recusa (falha fechada). Só servidor: usa o client de serviço recebido por parâmetro.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type TransferTargetRefusal =
  "not_member" | "inactive" | "no_property_access" | "no_chat_respond" | "lookup_failed";

export type TransferTargetVerdict = { ok: true } | { ok: false; reason: TransferTargetRefusal };

export const TRANSFER_TARGET_ERRORS: Record<TransferTargetRefusal, string> = {
  not_member: "O destinatário não faz parte desta conta.",
  inactive: "O destinatário não está ativo nesta conta.",
  no_property_access: "O destinatário não tem acesso a este imóvel.",
  no_chat_respond: "O destinatário não tem permissão para responder hóspedes.",
  lookup_failed: "Não foi possível validar o destinatário. Nada foi alterado.",
};

export async function checkTransferTarget(
  admin: SupabaseClient,
  p: { ownerId: string; propertyId: string; toUserId: string },
): Promise<TransferTargetVerdict> {
  if (!p.ownerId || !p.propertyId || !p.toUserId) return { ok: false, reason: "lookup_failed" };
  if (p.toUserId === p.ownerId) return { ok: true };

  const { data: member, error: mErr } = await admin
    .from("account_members")
    .select("status, all_properties")
    .eq("owner_id", p.ownerId)
    .eq("member_user_id", p.toUserId)
    .maybeSingle();
  if (mErr) return { ok: false, reason: "lookup_failed" };
  if (!member) return { ok: false, reason: "not_member" };
  const m = member as { status?: string | null; all_properties?: boolean | null };
  if (m.status !== "active") return { ok: false, reason: "inactive" };

  if (m.all_properties !== true) {
    const { data: assignment, error: aErr } = await admin
      .from("property_assignments")
      .select("status")
      .eq("user_id", p.toUserId)
      .eq("property_id", p.propertyId)
      .maybeSingle();
    if (aErr) return { ok: false, reason: "lookup_failed" };
    const status = (assignment as { status?: string | null } | null)?.status ?? null;
    if (!assignment || (status ?? "active") !== "active")
      return { ok: false, reason: "no_property_access" };
  }

  const { data: perm, error: pErr } = await admin
    .from("account_member_permissions")
    .select("granted")
    .eq("owner_id", p.ownerId)
    .eq("member_user_id", p.toUserId)
    .eq("permission", "chat_respond")
    .maybeSingle();
  if (pErr) return { ok: false, reason: "lookup_failed" };
  if ((perm as { granted?: boolean | null } | null)?.granted !== true)
    return { ok: false, reason: "no_chat_respond" };

  return { ok: true };
}

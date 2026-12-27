/**
 * CÓDIGO DE RESERVA É SOBERANO (19/10/2026).
 *
 * Toda conversa (Airbnb, Guia, WhatsApp) é ligada à reserva oficial SOMENTE
 * pelo código da reserva — nunca por nome. Assim as conversas da mesma
 * reserva se unificam no painel e o cabeçalho mostra a reserva certa.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

const okStatus = (s: unknown) => !/cancel|inquiry|request|pending|declin|expired/i.test(String(s ?? ""));

export function normalizeReservationCode(raw: string | null | undefined): string | null {
  const c = String(raw ?? "").trim().toUpperCase().replace(/^ABB-/, "");
  return /^[A-Z0-9-]{3,40}$/.test(c) ? c : null;
}

/** Acha a reserva oficial do imóvel pelo código. */
export async function findReservationIdByCode(
  admin: SupabaseClient,
  propertyId: string,
  rawCode: string | null | undefined,
): Promise<string | null> {
  const code = normalizeReservationCode(rawCode);
  if (!code) return null;
  const [a, b] = await Promise.all([
    admin.from("property_reservations").select("id, status").eq("property_id", propertyId).eq("guest_contacts->>code", code).limit(5),
    admin.from("property_reservations").select("id, status").eq("property_id", propertyId).eq("guest_hint", code).limit(5),
  ]);
  const rows = [...((a.data ?? []) as Array<{ id: string; status: string | null }>), ...((b.data ?? []) as Array<{ id: string; status: string | null }>)];
  return rows.find((r) => okStatus(r.status))?.id ?? null;
}

/** Grava o vínculo da conversa com a reserva (só se ainda não houver um). */
export async function linkConversationByCode(
  admin: SupabaseClient,
  p: { conversationId: string; propertyId: string; code: string | null | undefined },
): Promise<string | null> {
  const linkedTo = async () => {
    const { data } = await admin
      .from("property_chat_conversations")
      .select("reservation_id")
      .eq("id", p.conversationId)
      .maybeSingle();
    return (data as { reservation_id?: string | null } | null)?.reservation_id ?? null;
  };
  const current = await linkedTo();
  if (current) return current;
  const rid = await findReservationIdByCode(admin, p.propertyId, p.code);
  if (!rid) return null;
  // Dois avisos ao mesmo tempo: só um grava, e só quem gravou segue adiante.
  const { data: won, error } = await admin
    .from("property_chat_conversations")
    .update({ reservation_id: rid })
    .eq("id", p.conversationId)
    .is("reservation_id", null)
    .select("id");
  if (error || !won?.length) return await linkedTo();
  // O horário que o hóspede disse antes da reserva não se perde (M7.5.84). Falha aqui nunca desfaz o vínculo.
  try {
    const { fillEtaAfterLink } = await import("@/lib/guest-eta-after-link.server");
    await fillEtaAfterLink(admin, p.conversationId);
  } catch {
    console.warn("[previsao-apos-vinculo] falhou");
  }
  return rid;
}

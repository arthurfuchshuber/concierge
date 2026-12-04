/**
 * Despachante dos pushes de reserva (04/12/2026). Destinatários = quem pode ser notificado no imóvel
 * (`getPropertyNotifiableUsers`: dono + membros dono/agente); envio = 1 push por aparelho físico
 * (`sendPushToUserDevices`). Melhor esforço: falha de push nunca derruba o processamento da reserva.
 */
import { bookingPush, type BookingEvent } from "@/lib/booking-notifications";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;

export async function notifyBookingEvent(admin: Admin, propertyId: string, ev: BookingEvent): Promise<void> {
  try {
    const { getPropertyNotifiableUsers } = await import("@/lib/handoff.server");
    const userIds = await getPropertyNotifiableUsers(admin, propertyId);
    if (!userIds.length) return;
    const { data: prop } = await admin.from("properties").select("name").eq("id", propertyId).maybeSingle();
    const { sendPushToUserDevices } = await import("@/lib/push-devices.server");
    await sendPushToUserDevices(admin, userIds, bookingPush((prop as { name?: string } | null)?.name ?? null, ev));
  } catch (e) {
    console.error("[booking-push]", ev.kind, e instanceof Error ? e.message : e);
  }
}

/** Conversa do Airbnb pela thread da Channex (`airbnb:<thread>`); sem thread ou sem conversa ⇒ null. */
export async function conversationOfThread(admin: Admin, threadId: string | null | undefined): Promise<string | null> {
  if (!threadId) return null;
  const { data } = await admin.from("property_chat_conversations").select("id").eq("guest_session_id", `airbnb:${threadId}`).maybeSingle();
  return (data as { id?: string } | null)?.id ?? null;
}

/** O pedido desse código já foi aceito (para não somar "Nova Reserva" ao "Pedido de Reserva Aceito"). */
export async function requestAlreadyAccepted(admin: Admin, code: string | null | undefined): Promise<boolean> {
  if (!code) return false;
  const { data } = await admin
    .from("channex_raw_records")
    .select("id")
    .eq("entity_type", "webhook:accepted_reservation")
    .eq("payload->payload->bms->>channel_reservation_code", code)
    .limit(1);
  return Array.isArray(data) && data.length > 0;
}

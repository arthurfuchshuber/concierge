/** Último pedido de alteração que a plataforma mandou para uma reserva (só leitura, projeção mínima, sem nome nem valor). */
import type { GuestAiDb } from "./client.server";

const BMS = "payload->payload->bms";
const READ_LIMIT = 50;

export interface AlterationRequestRow {
  id: string;
  arrival: string | null;
  departure: string | null;
  adults: unknown;
  children: unknown;
  infants: unknown;
}

/**
 * O aviso de "resolvido" encerra o que a equipe tinha a decidir? Só se nenhum OUTRO pedido da mesma reserva chegou depois do
 * que ele resolve. Pedido original não achado, ou leitura que falha ⇒ `false`: na dúvida, fica com a equipe.
 */
export async function noLaterRequest(db: GuestAiDb, bookingId: string, resolvedId: unknown): Promise<boolean> {
  try {
    const { data, error } = await db
      .from("channex_raw_records")
      .select("request:payload->payload->>id, resolved:payload->payload->>resolved, first_seen_at")
      .eq("entity_type", "webhook:alteration_request")
      .eq(`${BMS}->>booking_id`, bookingId)
      .order("first_seen_at", { ascending: false })
      .limit(READ_LIMIT);
    if (error || !Array.isArray(data) || data.length >= READ_LIMIT) return false;
    const asked = (data as Array<{ request: unknown; resolved: unknown }>).filter((r) => String(r.resolved) !== "true");
    return typeof resolvedId === "string" && resolvedId !== "" && asked[0]?.request === resolvedId;
  } catch {
    return false;
  }
}

/** `null` = nenhum pedido; `unavailable` = não deu para ler. */
export async function latestAlterationRequest(db: GuestAiDb, bookingId: string): Promise<AlterationRequestRow | null | "unavailable"> {
  try {
    const { data, error } = await db
      .from("channex_raw_records")
      .select(
        `id:channex_id, arrival:${BMS}->>arrival_date, departure:${BMS}->>departure_date, adults:${BMS}->>occ_adults, children:${BMS}->>occ_children, infants:${BMS}->>occ_infants`,
      )
      .eq("entity_type", "webhook:alteration_request")
      .eq(`${BMS}->>booking_id`, bookingId)
      .order("first_seen_at", { ascending: false })
      .limit(1);
    if (error || !Array.isArray(data)) return "unavailable";
    return (data[0] as unknown as AlterationRequestRow | undefined) ?? null;
  } catch {
    return "unavailable";
  }
}

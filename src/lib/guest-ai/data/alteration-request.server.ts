/** Último pedido de alteração que a plataforma mandou para uma reserva (só leitura, projeção mínima, sem nome nem valor). */
import type { GuestAiDb } from "./client.server";

const BMS = "payload->payload->bms";

export interface AlterationRequestRow {
  id: string;
  arrival: string | null;
  departure: string | null;
  adults: unknown;
  children: unknown;
  infants: unknown;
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

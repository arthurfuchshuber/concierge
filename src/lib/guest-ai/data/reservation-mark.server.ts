/**
 * MARCA DA RESERVA (M7.5.85, 27/12/2026) — os fatos que podem mudar enquanto a IA escreve: situação, datas, hóspedes e o
 * último pedido de alteração feito na plataforma. Só leitura e só fatos do banco; nada é lido do texto da conversa.
 *
 * Caso real: o Airbnb aceitou a alteração enquanto a resposta era escrita, e a IA disse que o pedido seguia em análise.
 * Duas marcas diferentes ⇒ a resposta nasceu de um retrato vencido. Leitura que falha ⇒ `null`: sem prova de mudança, o
 * turno segue como sempre.
 */
import type { GuestAiDb } from "./client.server";
import { latestAlterationRequest } from "./alteration-request.server";

export interface ReservationSeen {
  reservationId: string;
  mark: string;
}

const count = (o: Record<string, unknown>, k: string) => (typeof o[k] === "number" ? (o[k] as number) : 0);

export async function loadReservationMark(db: GuestAiDb, reservationId: string | null | undefined): Promise<ReservationSeen | null> {
  if (!reservationId) return null;
  try {
    const { data, error } = await db
      .from("property_reservations")
      .select("status, checkin_date, checkout_date, occupancy, external_uid")
      .eq("id", reservationId)
      .maybeSingle();
    if (error || !data) return null;
    const request = data.external_uid ? await latestAlterationRequest(db, String(data.external_uid)) : null;
    if (request === "unavailable") return null;
    const o = data.occupancy && typeof data.occupancy === "object" ? (data.occupancy as Record<string, unknown>) : null;
    return {
      reservationId,
      mark: JSON.stringify([
        data.status,
        data.checkin_date,
        data.checkout_date,
        o && [count(o, "adults"), count(o, "children"), count(o, "infants")],
        request?.id ?? null,
      ]),
    };
  } catch {
    return null;
  }
}

/** Mudou entre as duas leituras? Sem uma das duas não há prova, e a resposta segue. */
export const reservationChanged = (seen: ReservationSeen | null | undefined, now: ReservationSeen | null): boolean =>
  !!seen && !!now && seen.reservationId === now.reservationId && seen.mark !== now.mark;

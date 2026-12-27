/**
 * M7.5.7 · subtema 2 · A4 (17/12/2026) — leitura dos pedidos de alteração feitos na plataforma para a reserva da
 * conversa (somente leitura; a regra é o código puro `reservation-alteration.ts`).
 *
 * Fonte: `channex_raw_records`. Pedido = `webhook:alteration_request` (datas e ocupação PROPOSTAS em
 * `payload.payload.bms`); revisão = `webhook:booking` / `webhook:booking_modification` (`payload.payload.booking_id`).
 * Vínculo SÓ por `bms.booking_id` = `property_reservations.external_uid` da reserva do turno validado (mesmo imóvel).
 * Projeção mínima por caminho JSON (nunca o `bms` inteiro, nunca nome, telefone ou valor). Leitura que falha ou chega
 * ao teto ⇒ `unavailable` (nunca "nenhum pedido"). Nenhuma escrita.
 */
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { assertIssued } from "@/lib/guest-ai/trust";
import { normalizeReservationStatus } from "@/lib/guest-ai/policy/status";
import {
  deriveAlterationState,
  type AlterationInitiator,
  type AlterationRequestEvent,
  type BookingRevisionStamp,
  type ReservationAlteration,
} from "@/lib/guest-ai/reservation-alteration";
import { getGuestAiDb, type GuestAiDb } from "./client.server";

/** Teto de pedidos lidos por reserva: chegar ao teto não prova o fim do conjunto ⇒ indisponível. */
export const ALTERATION_READ_LIMIT = 50;
const REQUEST_ENTITY = "webhook:alteration_request";
const REVISION_ENTITIES = ["webhook:booking", "webhook:booking_modification"] as const;
const BMS = "payload->payload->bms";
const REQUEST_SELECT = [
  "channex_id",
  "first_seen_at",
  `booking_id:${BMS}->>booking_id`,
  `arrival:${BMS}->>arrival_date`,
  `departure:${BMS}->>departure_date`,
  `adults:${BMS}->>occ_adults`,
  `children:${BMS}->>occ_children`,
  `infants:${BMS}->>occ_infants`,
  `initiated_by:${BMS}->raw_message->reservation->>initiated_by`,
].join(", ");
const REVISION_SELECT = "first_seen_at, booking_id:payload->payload->>booking_id";

/** A4-R1: só `host` e `guest` exatos (sem caixa e espaços); qualquer outra coisa é `unknown`, nunca "sem pedido". */
export function normalizeInitiatedBy(value: unknown): AlterationInitiator {
  if (typeof value !== "string") return "unknown";
  const normalized = value.trim().toLowerCase();
  if (normalized === "host") return "host";
  if (normalized === "guest") return "guest";
  return "unknown";
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const occ = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 100 ? n : null;
};

const currentGuests = (v: unknown) => {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  const adults = o ? occ(o["adults"]) : null;
  return o && adults !== null ? { adults, children: occ(o["children"]) ?? 0, infants: occ(o["infants"]) ?? 0 } : null;
};

/**
 * `null` = não se aplica (sem reserva, reserva de outro imóvel, reserva sem id da plataforma ou estado inválido).
 * `stayEnded`: a saída oficial (fuso do imóvel) já passou; `null` = não comprovado.
 */
export async function fetchReservationAlteration(
  turn: ValidatedTurn,
  opts: { stayEnded: boolean | null },
  deps?: { db?: GuestAiDb },
): Promise<ReservationAlteration | null> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  if (!turn.reservationId) return null;
  try {
    const db = deps?.db ?? (await getGuestAiDb());
    const cur = await db
      .from("property_reservations")
      .select("id, property_id, status, external_uid, checkin_date, checkout_date, occupancy")
      .eq("id", turn.reservationId)
      .maybeSingle();
    if (cur.error) return { status: "unavailable" };
    const r = (cur.data ?? null) as {
      property_id?: unknown;
      status?: unknown;
      external_uid?: unknown;
      checkin_date?: unknown;
      checkout_date?: unknown;
      occupancy?: unknown;
    } | null;
    if (!r || r.property_id !== turn.propertyId) return null;
    const validity = normalizeReservationStatus(r.status);
    if (validity === "invalid") return null;
    const bookingId = str(r.external_uid);
    if (!bookingId) return null;

    const [reqs, revs] = await Promise.all([
      db
        .from("channex_raw_records")
        .select(REQUEST_SELECT)
        .eq("entity_type", REQUEST_ENTITY)
        .eq(`${BMS}->>booking_id`, bookingId)
        .order("first_seen_at", { ascending: false })
        .limit(ALTERATION_READ_LIMIT),
      db
        .from("channex_raw_records")
        .select(REVISION_SELECT)
        .in("entity_type", [...REVISION_ENTITIES])
        .eq("payload->payload->>booking_id", bookingId)
        .order("first_seen_at", { ascending: false })
        .limit(1),
    ]);
    if (reqs.error || revs.error || !Array.isArray(reqs.data) || !Array.isArray(revs.data))
      return { status: "unavailable" };
    if (reqs.data.length >= ALTERATION_READ_LIMIT) return { status: "unavailable" };

    const requests: AlterationRequestEvent[] = (reqs.data as Array<Record<string, unknown>>).map(
      (x) => ({
        eventId: str(x.channex_id) ?? "",
        seenAt: str(x.first_seen_at) ?? "",
        bookingId: str(x.booking_id),
        arrival: str(x.arrival),
        departure: str(x.departure),
        adults: occ(x.adults),
        children: occ(x.children),
        infants: occ(x.infants),
        initiatedBy: normalizeInitiatedBy(x.initiated_by),
      }),
    );
    const revisions: BookingRevisionStamp[] = (revs.data as Array<Record<string, unknown>>).map(
      (x) => ({
        bookingId: str(x.booking_id),
        seenAt: str(x.first_seen_at) ?? "",
      }),
    );
    return deriveAlterationState(
      {
        bookingId,
        checkin: String(r.checkin_date ?? ""),
        checkout: String(r.checkout_date ?? ""),
        cancelled: validity === "cancelled",
        occupancy: currentGuests(r.occupancy),
      },
      requests,
      revisions,
      opts.stayEnded,
    );
  } catch {
    return { status: "unavailable" };
  }
}

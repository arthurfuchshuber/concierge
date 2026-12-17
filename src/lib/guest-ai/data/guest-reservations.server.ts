/**
 * M7.5.7 · subtema 1 (MULTI-RESERVATION-CONTINUITY, 17/12/2026) — outras reservas confirmadas do MESMO hóspede.
 *
 * Somente leitura, projeções fechadas (`RESERVATION_COLUMNS` + só o id do hóspede no canal; nada de nome, telefone,
 * e-mail ou valor). Identidade (parecer do GPT): mesma conta (imóveis de `turn.tenantId`), mesma origem e mesmo
 * `ota_guest_id`; origem ou id ausente ⇒ nenhum vínculo (`null`, sem fato). Só confirmadas. Janela relativa à reserva
 * da conversa (-30/+180 dias). Leitura que falha ou chega ao teto ⇒ `unavailable` (nunca "não há outra reserva").
 * A relação é calculada pelo código puro (`reservation-relation.ts`).
 */
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { assertIssued } from "@/lib/guest-ai/trust";
import {
  RESERVATION_LINK_WINDOW_DAYS,
  buildReservationLinks,
  shiftDate,
  validStay,
  type GuestReservationLinks,
  type StayDates,
} from "@/lib/guest-ai/reservation-relation";
import { getGuestAiDb, type GuestAiDb } from "./client.server";
import { RESERVATION_COLUMNS, cols } from "./projections";
import { publicPropertyTitle } from "./public-title";

/** Tetos das leituras: chegar ao teto não prova o fim do conjunto ⇒ indisponível. */
export const GUEST_RESERVATION_READ_LIMITS = { properties: 400, reservations: 50 } as const;
const GUEST_ID_COLUMN = "ota_guest_id:guest_contacts->>ota_guest_id";

type Row = {
  id?: string | null;
  property_id?: string | null;
  status?: string | null;
  source?: string | null;
  checkin_date?: string | null;
  checkout_date?: string | null;
  ota_guest_id?: unknown;
};

const gidOf = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/**
 * `null` = não se aplica (sem reserva, reserva de outro imóvel, não confirmada, sem origem ou sem id no canal):
 * nada é dito. `{ status: "unavailable" }` = não foi possível ler: a IA não afirma ausência.
 */
export async function fetchGuestReservationLinks(
  turn: ValidatedTurn,
  deps?: { db?: GuestAiDb },
): Promise<GuestReservationLinks | null> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  if (!turn.reservationId) return null;
  try {
    const db = deps?.db ?? (await getGuestAiDb());
    const cur = await db
      .from("property_reservations")
      .select(`${cols(RESERVATION_COLUMNS)}, ${GUEST_ID_COLUMN}`)
      .eq("id", turn.reservationId)
      .maybeSingle();
    if (cur.error) return { status: "unavailable" };
    const r = (cur.data ?? null) as Row | null;
    if (!r || r.property_id !== turn.propertyId || r.status !== "confirmed") return null;
    const gid = gidOf(r.ota_guest_id);
    const source = typeof r.source === "string" && r.source ? r.source : null;
    if (!gid || !source) return null;
    const current: StayDates = { id: String(r.id), propertyId: turn.propertyId, checkin: String(r.checkin_date ?? ""), checkout: String(r.checkout_date ?? "") };
    if (!validStay(current)) return { status: "unavailable" };
    const window = {
      start: shiftDate(current.checkin, -RESERVATION_LINK_WINDOW_DAYS.before),
      end: shiftDate(current.checkout, RESERVATION_LINK_WINDOW_DAYS.after),
    };

    // imóveis da conta (identidade "mesma conta"); o nome público só para reservas em outro imóvel
    const props = await db.from("properties").select("id, owner_id, name").eq("owner_id", turn.tenantId).limit(GUEST_RESERVATION_READ_LIMITS.properties);
    if (props.error || !Array.isArray(props.data) || props.data.length >= GUEST_RESERVATION_READ_LIMITS.properties) return { status: "unavailable" };
    const names = new Map<string, string | null>();
    for (const p of props.data as Array<{ id?: unknown; owner_id?: unknown; name?: unknown }>) {
      if (typeof p.id === "string" && p.owner_id === turn.tenantId) names.set(p.id, publicPropertyTitle(typeof p.name === "string" ? p.name : null));
    }
    if (!names.has(turn.propertyId)) return { status: "unavailable" };

    const propertyIds = [...names.keys()];
    // parecer do GPT (17/12): linha elegível com data NULA sumiria nos filtros de janela e viraria ausência falsa ⇒
    // qualquer reserva confirmada do mesmo hóspede com data nula torna o conjunto indisponível.
    for (const col of ["checkin_date", "checkout_date"] as const) {
      const nul = await db
        .from("property_reservations")
        .select("id")
        .in("property_id", propertyIds)
        .eq("status", "confirmed")
        .eq("source", source)
        .eq("guest_contacts->>ota_guest_id", gid)
        .is(col, null)
        .limit(1);
      if (nul.error || !Array.isArray(nul.data) || nul.data.length > 0) return { status: "unavailable" };
    }
    const res = await db
      .from("property_reservations")
      .select(`${cols(RESERVATION_COLUMNS)}, ${GUEST_ID_COLUMN}`)
      .in("property_id", propertyIds)
      .eq("status", "confirmed")
      .eq("source", source)
      .eq("guest_contacts->>ota_guest_id", gid)
      .gte("checkout_date", window.start)
      .lte("checkin_date", window.end)
      .order("checkin_date", { ascending: true })
      .limit(GUEST_RESERVATION_READ_LIMITS.reservations);
    if (res.error || !Array.isArray(res.data) || res.data.length >= GUEST_RESERVATION_READ_LIMITS.reservations) return { status: "unavailable" };
    // a identidade é conferida de novo aqui (defesa: o filtro do banco não é a única garantia)
    const others: StayDates[] = (res.data as Row[])
      .filter(
        (o) =>
          typeof o.id === "string" &&
          o.id !== current.id &&
          o.status === "confirmed" &&
          o.source === source &&
          gidOf(o.ota_guest_id) === gid &&
          typeof o.property_id === "string" &&
          names.has(o.property_id),
      )
      .map((o) => ({ id: o.id as string, propertyId: o.property_id as string, checkin: String(o.checkin_date ?? ""), checkout: String(o.checkout_date ?? "") }));
    return buildReservationLinks(current, others, names, window);
  } catch {
    return { status: "unavailable" };
  }
}

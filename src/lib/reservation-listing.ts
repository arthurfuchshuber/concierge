/**
 * RESERVA POR ANÚNCIO (26/12/2026, regra do titular): o que é individual do anúncio aparece no anúncio em que
 * aconteceu; anúncios gêmeos só se unem nas visões do proprietário. O par vem sempre de `channex_twin_links`.
 */
export type TwinLink = {
  property_id: string | null;
  twin_listing_id: string;
  twin_room_type_id: string | null;
  twin_title: string | null;
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const id = (v: unknown): string | null => (v == null || v === "" ? null : String(v));

/** Marcas que o canal grava na própria reserva: anúncio e unidade em que ela foi feita. */
export function reservationOrigin(raw: unknown): {
  roomTypeId: string | null;
  listingId: string | null;
} {
  const root = obj(raw);
  const a =
    root["attributes"] && typeof root["attributes"] === "object" ? obj(root["attributes"]) : root;
  const rooms = a["rooms"];
  return {
    roomTypeId:
      id(obj(Array.isArray(rooms) ? rooms[0] : null)["room_type_id"]) ?? id(a["room_type_id"]),
    listingId: id(obj(a["meta"])["listing_id"]) ?? id(a["ota_listing_id"]),
  };
}

/** Nome do anúncio GÊMEO em que a reserva foi feita; `null` = anúncio principal, casa sem gêmeo ou reserva sem marca. */
export function twinListingName(
  propertyId: string,
  raw: unknown,
  twins: readonly TwinLink[],
): string | null {
  const own = twins.filter((t) => t.property_id === propertyId);
  if (own.length === 0) return null;
  const { roomTypeId, listingId } = reservationOrigin(raw);
  const twin =
    own.find((t) => listingId !== null && t.twin_listing_id === listingId) ??
    own.find((t) => roomTypeId !== null && t.twin_room_type_id === roomTypeId);
  return twin?.twin_title ?? null;
}

/** Linha de `reservation_listings`: só existe para casa com anúncio gêmeo ativo. */
export type ReservationListingRow = {
  reservation_id: string;
  property_id: string;
  listing_id: string | null;
  listing_title: string | null;
  is_twin: boolean;
};

export type ListingGroup<T> = {
  listing: { id: string | null; title: string | null; is_twin: boolean };
  rows: T[];
};

/** Separa as reservas de uma casa por anúncio, o principal primeiro. Reserva sem prova fica à parte, nunca no principal. */
export function groupByListing<T extends { id: string }>(
  rows: readonly T[],
  listings: ReadonlyMap<string, ReservationListingRow>,
): ListingGroup<T>[] {
  const groups = new Map<string, ListingGroup<T>>();
  for (const r of rows) {
    const l = listings.get(r.id);
    const key = l?.listing_id ?? "";
    const g = groups.get(key) ?? {
      listing: {
        id: l?.listing_id ?? null,
        title: l?.listing_id ? l.listing_title : null,
        is_twin: l?.is_twin === true,
      },
      rows: [],
    };
    g.rows.push(r);
    groups.set(key, g);
  }
  const rank = (g: ListingGroup<T>) => (g.listing.id === null ? 2 : g.listing.is_twin ? 1 : 0);
  return [...groups.values()].sort(
    (a, b) =>
      rank(a) - rank(b) || String(a.listing.title).localeCompare(String(b.listing.title), "pt-BR"),
  );
}

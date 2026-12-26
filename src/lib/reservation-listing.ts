/**
 * RESERVA POR ANÚNCIO (26/12/2026, regra do titular): o que é individual do anúncio aparece no anúncio em que
 * aconteceu; anúncios gêmeos só se unem nas visões do proprietário. O par vem sempre de `channex_twin_links`.
 */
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

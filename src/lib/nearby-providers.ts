/**
 * Prestadores num raio do imóvel (regra do titular, 15/12/2026: a lista de
 * prestadores da jornada só mostra quem tem endereço a até 10 km do imóvel,
 * em ordem alfabética). Função pura, sem banco.
 */
export const NEARBY_PROVIDER_RADIUS_KM = 10;

export type GeoPoint = { lat: number; lng: number };

export type ProviderGeo = {
  id: string;
  name: string;
  phone: string | null;
  lat: number | null;
  lng: number | null;
};

export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const R = 6371;
  const rad = (n: number) => (n * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function filterNearbyProviders<T extends ProviderGeo>(
  property: GeoPoint,
  providers: T[],
  radiusKm: number = NEARBY_PROVIDER_RADIUS_KM,
): Array<T & { distanceKm: number }> {
  return providers
    .filter((p) => typeof p.lat === "number" && typeof p.lng === "number")
    .map((p) => ({ ...p, distanceKm: distanceKm(property, { lat: p.lat as number, lng: p.lng as number }) }))
    .filter((p) => p.distanceKm <= radiusKm)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" }));
}

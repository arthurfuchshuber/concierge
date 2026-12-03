/**
 * PERTINHO × PELA CIDADE NUNCA SE MISTURAM (regra do usuário, 29/10 e 03/12/2026).
 *
 * Um ponto é "Pertinho" quando fica a até 1,5 km OU a até 20 min a pé do imóvel; fora disso é "Pela Cidade".
 * O mesmo lugar nunca aparece nos dois: quando um ponto da cidade (city_references, inclusive Sigma) coincide
 * com um ponto do Pertinho (mesmo place_id ou mesmo nome normalizado), ele fica SÓ no Pertinho.
 *
 * A separação é feita na LEITURA (editor do guia, guia do hóspede e dossiê da IA): nenhum dado é apagado, e a
 * regra vale também para o que já estava duplicado no banco.
 */
export const PERTINHO_MAX_METERS = 1500;
export const PERTINHO_MAX_WALK_MINUTES = 20;

type Dist = { distance_meters?: number | null; walk_minutes?: number | null };
type Ident = { place_id?: string | null; name?: string | null };

export function normPoiName(s: string | null | undefined): string {
  return (s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Quadrante de um ponto novo pela distância. Sem distância conhecida, fica no Pertinho. */
export function isPertinho(r: Dist): boolean {
  const m = r.distance_meters;
  const w = r.walk_minutes;
  if ((m == null || m <= 0) && (w == null || w <= 0)) return true;
  return (m != null && m > 0 && m <= PERTINHO_MAX_METERS) || (w != null && w > 0 && w <= PERTINHO_MAX_WALK_MINUTES);
}

/** Pontos da cidade sem nenhum que já esteja no Pertinho. */
export function cityExclusive<T extends Ident>(city: readonly T[], nearby: readonly Ident[]): T[] {
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const n of nearby) {
    if (n.place_id) ids.add(n.place_id);
    const k = normPoiName(n.name);
    if (k) names.add(k);
  }
  if (!ids.size && !names.size) return [...city];
  return city.filter((c) => !(c.place_id && ids.has(c.place_id)) && !names.has(normPoiName(c.name)));
}

/** Distância em linha reta (m), para exibir a distância dos pontos da cidade. */
export function haversineMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Divide os pontos da cidade pela distância em linha reta até o imóvel: até 1,5 km vão para o Pertinho,
 * o resto (ou sem coordenadas) fica em Pela Cidade. Devolve a distância calculada de cada um.
 */
export function splitCityByDistance<T extends { lat?: number | null; lng?: number | null }>(
  city: readonly T[],
  origin: { lat: number | null | undefined; lng: number | null | undefined },
): { near: Array<{ item: T; meters: number }>; far: T[] } {
  const near: Array<{ item: T; meters: number }> = [];
  const far: T[] = [];
  const o =
    typeof origin.lat === "number" && typeof origin.lng === "number" ? { lat: origin.lat, lng: origin.lng } : null;
  for (const c of city) {
    if (o && typeof c.lat === "number" && typeof c.lng === "number") {
      const m = Math.round(haversineMeters(o, { lat: c.lat, lng: c.lng }));
      if (m <= PERTINHO_MAX_METERS) {
        near.push({ item: c, meters: m });
        continue;
      }
    }
    far.push(c);
  }
  return { near, far };
}

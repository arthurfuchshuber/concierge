/**
 * Coordenadas de um endereço (regra do titular, 15/12/2026: tudo que tem
 * endereço tem lat/lng). Google Places primeiro (o mesmo do autocompletar);
 * se falhar, Nominatim/OpenStreetMap. Nunca lança: sem resultado devolve null.
 */
export type AddressParts = {
  address?: string | null;
  district?: string | null;
  city?: string | null;
  state?: string | null;
  cep?: string | null;
};

export type Coords = { lat: number; lng: number };

export function addressQuery(a: AddressParts): string {
  const cep = String(a.cep ?? "").replace(/\D/g, "");
  return [a.address, a.district, a.city, a.state, cep.length === 8 ? `CEP ${cep}` : "", "Brasil"]
    .map((v) => String(v ?? "").trim())
    .filter(Boolean)
    .join(", ");
}

/** Só geocodifica quando há algo além de "Brasil". */
export function hasAddress(a: AddressParts): boolean {
  return addressQuery(a).replace(/Brasil/, "").replace(/[,\s]/g, "").length > 4;
}

export function validCoords(lat: unknown, lng: unknown): Coords | null {
  const la = typeof lat === "number" ? lat : Number.NaN;
  const lo = typeof lng === "number" ? lng : Number.NaN;
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
  if (Math.abs(la) > 90 || Math.abs(lo) > 180) return null;
  return { lat: la, lng: lo };
}

export async function geocodeAddress(a: AddressParts): Promise<Coords | null> {
  if (!hasAddress(a)) return null;
  const q = addressQuery(a);
  try {
    const { searchAddressCandidatesGoogle } = await import("@/lib/maps.functions");
    const r = (await searchAddressCandidatesGoogle(q))[0];
    const c = r ? validCoords(r.lat, r.lng) : null;
    if (c) return c;
  } catch {
    /* silent — cai no OpenStreetMap */
  }
  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", q);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "1");
    const res = await fetch(url, {
      headers: { accept: "application/json", "user-agent": "AnfitriaoSigma/1.0 (address-coordinates)" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const arr = (await res.json()) as Array<Record<string, unknown>>;
    return validCoords(Number(arr?.[0]?.["lat"]), Number(arr?.[0]?.["lon"]));
  } catch {
    /* silent — sem coordenadas, o cadastro segue sem elas */
    return null;
  }
}

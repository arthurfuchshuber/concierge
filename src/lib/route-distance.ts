/**
 * Distância de TRAJETO (Google Maps) entre o imóvel e as recomendações — parte pura (sem rede).
 *
 * Diretriz de 06/11/2026 (Pilar 2): a distância informada ao hóspede é a do caminho real, não a linha reta.
 * Usamos a Routes API (matriz de rotas) do Google pelo mesmo gateway do Maps (a Distance Matrix foi descontinuada):
 *  - modo `walking` primeiro (caminho de pedestre: calçadas e travessias, sem rodovias — a rota mais segura
 *    para quem está a pé);
 *  - sem rota a pé para um destino, modo `driving` para aquele destino;
 *  - sem rota nenhuma, o chamador mantém a linha reta e grava `distance_kind = 'straight_line'`.
 * Até 25 destinos por chamada (limite da API). O tempo vem do próprio trajeto (`duration`), nunca de
 * velocidade presumida.
 */

export const ROUTE_MAX_DESTINATIONS = 25;

export type LatLng = { lat: number; lng: number };

export type RouteLeg = { meters: number; seconds: number | null; mode: "walking" | "driving" };

/** Elemento da resposta do `computeRouteMatrix` (Routes API). */
type MatrixElement = {
  originIndex?: number;
  destinationIndex?: number;
  status?: { code?: number } | null;
  condition?: string;
  distanceMeters?: number;
  duration?: string;
};

export type RouteTravelMode = "walking" | "driving";

const validPoint = (p: LatLng | null | undefined): p is LatLng =>
  !!p &&
  Number.isFinite(p.lat) &&
  Number.isFinite(p.lng) &&
  Math.abs(p.lat) <= 90 &&
  Math.abs(p.lng) <= 180;

/** Destino da matriz: coordenada ou texto (nome/endereço do lugar). */
export type RouteWaypoint = LatLng | string;

const waypointBody = (w: RouteWaypoint) =>
  typeof w === "string"
    ? { waypoint: { address: w } }
    : { waypoint: { location: { latLng: { latitude: Number(w.lat.toFixed(6)), longitude: Number(w.lng.toFixed(6)) } } } };

/** Caminho da Routes API (matriz de rotas) no gateway do Maps. */
export const ROUTE_MATRIX_PATH = "/routes/distanceMatrix/v2:computeRouteMatrix";
/** Só os campos usados (a cobrança da Routes API depende do FieldMask). */
export const ROUTE_MATRIX_FIELD_MASK = "originIndex,destinationIndex,status,condition,distanceMeters,duration";

/**
 * Pedido da Routes API (computeRouteMatrix): uma origem, até 25 destinos. A distância Matrix antiga não
 * é mais aceita pelo conector (o Google a descontinuou). Carro sem trânsito (TRAFFIC_UNAWARE): o tempo é
 * "em condições normais", como a IA apresenta; trânsito em tempo real custaria mais e não é o que se promete.
 */
export function routeMatrixRequest(
  origin: LatLng,
  destinations: readonly RouteWaypoint[],
  mode: RouteTravelMode,
): { path: string; method: "POST"; body: string; headers: Record<string, string> } {
  if (!validPoint(origin)) throw new Error("route_origin_invalid");
  if (destinations.length === 0 || destinations.length > ROUTE_MAX_DESTINATIONS)
    throw new Error("route_destinations_invalid");
  if (!destinations.every((d) => (typeof d === "string" ? d.trim().length > 0 : validPoint(d))))
    throw new Error("route_destination_invalid");
  const body: Record<string, unknown> = {
    origins: [waypointBody(origin)],
    destinations: destinations.map(waypointBody),
    travelMode: mode === "walking" ? "WALK" : "DRIVE",
    units: "METRIC",
  };
  if (mode === "driving") body["routingPreference"] = "TRAFFIC_UNAWARE";
  return {
    path: ROUTE_MATRIX_PATH,
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", "X-Goog-FieldMask": ROUTE_MATRIX_FIELD_MASK },
  };
}

/** "361s" / "361.5s" → segundos; qualquer outra coisa ⇒ null. */
function parseDurationSeconds(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const m = /^(\d+(?:\.\d+)?)s$/.exec(v);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

/**
 * Lê a resposta do `computeRouteMatrix`: um trecho por destino (na ordem pedida), `null` onde não há rota.
 * Nunca lança. `status.code` diferente de zero ou `condition` ≠ ROUTE_EXISTS ⇒ sem rota.
 */
export function parseRouteMatrix(json: unknown, count: number, mode: RouteTravelMode): Array<RouteLeg | null> {
  const out: Array<RouteLeg | null> = Array.from({ length: count }, () => null);
  if (!Array.isArray(json)) return out;
  for (const raw of json as MatrixElement[]) {
    const e = raw as MatrixElement | null;
    if (!e || typeof e !== "object") continue;
    const i = e.destinationIndex ?? 0;
    if (!Number.isInteger(i) || i < 0 || i >= count) continue;
    if ((e.originIndex ?? 0) !== 0) continue;
    if (e.status && typeof e.status === "object" && (e.status.code ?? 0) !== 0) continue;
    if (e.condition !== "ROUTE_EXISTS") continue;
    const meters = e.distanceMeters ?? 0;
    if (typeof meters !== "number" || !Number.isFinite(meters) || meters < 0) continue;
    out[i] = { meters: Math.round(meters), seconds: parseDurationSeconds(e.duration), mode };
  }
  return out;
}

/**
 * Valores gravados na recomendação a partir do trajeto (mesmo formato de texto que o guia já exibe, para não
 * mudar nada visualmente): a pé até 1,5 km; acima disso, minutos de carro do trajeto de carro, quando houver.
 */
export function routeFields(
  walk: RouteLeg,
  drive: RouteLeg | null,
): {
  distance_meters: number;
  distance_text: string;
  walk_minutes: number | null;
  drive_minutes: number | null;
  distance_kind: "route";
} {
  const meters = walk.meters;
  const walkMin =
    walk.mode === "walking" && walk.seconds !== null ? Math.max(1, Math.round(walk.seconds / 60)) : null;
  const driveLeg = walk.mode === "driving" ? walk : drive;
  const driveMin =
    driveLeg && driveLeg.seconds !== null ? Math.max(1, Math.round(driveLeg.seconds / 60)) : null;
  const km = (meters / 1000).toFixed(1);
  let text: string;
  if (meters < 1000) text = walkMin !== null ? `${meters} m · ${walkMin} min a pé` : `${meters} m`;
  else if (meters <= 1500 || driveMin === null)
    text = walkMin !== null ? `${km} km · ${walkMin} min a pé` : `${km} km`;
  else text = `${km} km · ${driveMin} min de carro`;
  return {
    distance_meters: meters,
    distance_text: text,
    walk_minutes: walkMin,
    drive_minutes: meters > 1500 ? driveMin : null,
    distance_kind: "route",
  };
}

/** Linha da recomendação já gravada (o que o servidor confirmou na última sincronização). */
export type StoredRouteRow = {
  scope: string | null;
  place_id: string | null;
  distance_kind: string | null;
  distance_meters: number | null;
  distance_text: string | null;
  walk_minutes: number | null;
  drive_minutes: number | null;
  last_synced_at: string | null;
};

/**
 * O editor do guia regrava a lista inteira a cada salvamento. A distância que vem do aparelho NUNCA é marcada
 * como trajeto (`distance_kind` fica nulo); para o mesmo lugar (scope + place_id) que o servidor já tinha
 * confirmado por rota, a medição do servidor é mantida no lugar da do aparelho.
 */
export function carryServerRoutes<T extends { scope?: unknown; place_id?: unknown }>(
  before: readonly StoredRouteRow[],
  incoming: readonly T[],
): Array<T & Partial<Omit<StoredRouteRow, "scope" | "place_id">>> {
  const confirmed = new Map<string, StoredRouteRow>();
  for (const b of before) {
    if (b.distance_kind === "route" && b.place_id && typeof b.distance_meters === "number")
      confirmed.set(`${b.scope ?? ""}:${b.place_id}`, b);
  }
  return incoming.map((r) => {
    const { distance_kind: _ignored, ...rest } = r as T & { distance_kind?: unknown };
    const key = typeof r.place_id === "string" && r.place_id ? `${String(r.scope ?? "")}:${r.place_id}` : null;
    const b = key ? confirmed.get(key) : undefined;
    if (!b) return { ...(rest as T), distance_kind: null };
    return {
      ...(rest as T),
      distance_kind: "route",
      distance_meters: b.distance_meters,
      distance_text: b.distance_text,
      walk_minutes: b.walk_minutes,
      drive_minutes: b.drive_minutes,
      last_synced_at: b.last_synced_at,
    };
  });
}

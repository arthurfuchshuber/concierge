/**
 * Ferramenta `calculate_property_distance` — distância REAL de trajeto a partir da porta do imóvel.
 *
 * - Origem: SEMPRE as coordenadas do cadastro do imóvel do turno (`GuestToolContext.origin`); o modelo
 *   nunca escolhe a origem. Sem coordenadas ⇒ `sem_origem` (a IA não fala em metros).
 * - Destino: endereço/nome do lugar ou "lat,lng". Texto sem a cidade recebe a cidade do imóvel, para o
 *   Google não resolver um homônimo em outro lugar.
 * - Modo: trajeto a pé primeiro; até 1 km vale a pé, acima disso vale o trajeto de carro (sem rota de
 *   carro, fica o a pé). Routes API (matriz de rotas) do Google pelo mesmo gateway do Maps.
 * - Devolve distância (metros + texto "420 m" / "1,8 km"), modalidade e, desde 03/12/2026 (decisão do titular), o
 *   TEMPO ESTIMADO do Google para a modalidade e, na ferramenta de distância, a pé e de carro ("15 min", "1h 20 min").
 *   É estimativa em condições normais de trânsito; a IA apresenta como tal.
 * - Trajeto acima de `ROUTE_MAX_PLAUSIBLE_M` ⇒ `sem_rota` (sinal de que o Google achou outro lugar).
 */
import { createTtlCache } from "@/lib/ttl-cache";
import { parseRouteMatrix, routeMatrixRequest, type LatLng, type RouteWaypoint } from "@/lib/route-distance";
import type { GuestTool, GuestToolContext, MapsHttp, ToolResult } from "./contracts";

export const WALK_LIMIT_M = 1_000;
export const ROUTE_MAX_PLAUSIBLE_M = 150_000;
/** Destinos por consulta (a ferramenta de lugares mede vários de uma vez). */
export const ROUTE_MAX_BATCH = 10;
/** Acima disso o tempo a pé não é oferecido (ninguém caminha até o aeroporto). */
export const WALK_TIME_MAX_M = 5_000;

export type Destination = LatLng | string;
export type PropertyRoute = {
  meters: number;
  text: string;
  mode: "a_pe" | "carro";
  /** Tempo estimado do Google na modalidade escolhida; `null` quando o Google não devolveu. */
  seconds: number | null;
  duration_text: string | null;
  /** Tempo a pé e de carro, quando consultados (a ferramenta de distância consulta os dois). */
  walkSeconds?: number | null;
  driveSeconds?: number | null;
};

/** "15 min", "1h", "1h 20 min" (arredondado ao minuto, mínimo 1 min). */
export function formatDuration(seconds: number | null | undefined): string | null {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) return null;
  const min = Math.max(1, Math.round(seconds / 60));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h ${m} min` : `${h}h`;
}

const COORDS = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;

export function validPoint(p: LatLng | null | undefined): p is LatLng {
  return (
    !!p &&
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lng) &&
    Math.abs(p.lat) <= 90 &&
    Math.abs(p.lng) <= 180 &&
    !(p.lat === 0 && p.lng === 0)
  );
}

/** "420 m" até 1 km; acima, "1,8 km" (uma casa decimal, vírgula). */
export function formatDistance(meters: number): string {
  if (meters < 1_000) return `${Math.max(1, Math.round(meters))} m`;
  return `${(meters / 1_000).toFixed(1).replace(".", ",")} km`;
}

/** Destino textual com a cidade do imóvel quando ela não foi citada (evita homônimos). */
export function anchoredDestination(
  dest: string,
  ctx: Pick<GuestToolContext, "city" | "region" | "country">,
): string {
  const m = COORDS.exec(dest);
  if (m) return `${Number(m[1]).toFixed(6)},${Number(m[2]).toFixed(6)}`;
  const clean = dest.replace(/\s+/g, " ").trim();
  const city = ctx.city?.trim();
  if (!city || clean.toLowerCase().includes(city.toLowerCase())) return clean;
  return [clean, city, ctx.region?.trim(), ctx.country?.trim()].filter(Boolean).join(", ");
}

/** Destino para a Routes API: "lat,lng" vira coordenada; texto continua endereço/nome do lugar. */
function toWaypoint(d: Destination): RouteWaypoint {
  if (typeof d !== "string") return d;
  const m = COORDS.exec(d);
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : d;
}

async function matrix(
  http: MapsHttp,
  origin: LatLng,
  dests: readonly Destination[],
  mode: "walking" | "driving",
  signal: AbortSignal,
) {
  const req = routeMatrixRequest(origin, dests.map(toWaypoint), mode);
  const res = await http(req.path, { method: req.method, body: req.body, headers: req.headers, signal });
  if (!res.ok) throw new Error("maps_http_error");
  return parseRouteMatrix(await res.json(), dests.length, mode);
}

/** Cache de 10 min das rotas (só resultado com trajeto). */
export const routesCache = createTtlCache<Array<PropertyRoute | null>>(10 * 60_000);

/**
 * Trajeto real do imóvel até cada destino (mesma ordem). `null` onde não há rota confiável.
 * Lança só em falha de rede/HTTP (o chamador converte em `indisponivel`).
 */
export async function routesFromProperty(
  origin: LatLng,
  dests: readonly Destination[],
  http: MapsHttp,
  signal: AbortSignal,
  opts: { bothModes?: boolean } = {},
): Promise<Array<PropertyRoute | null>> {
  if (!validPoint(origin) || dests.length === 0) return dests.map(() => null);
  const cacheKey = JSON.stringify([origin, dests, !!opts.bothModes]);
  const cached = routesCache.get(cacheKey);
  if (cached) return cached;
  const batch = dests.slice(0, ROUTE_MAX_BATCH);
  const walk = await matrix(http, origin, batch, "walking", signal);
  // de carro: só os longe (lugares) ou todos (distância pedida, para dar o tempo de carro também)
  const far = batch.map((_, i) => i).filter((i) => opts.bothModes || !walk[i] || walk[i]!.meters >= WALK_LIMIT_M);
  const drive: Array<{ meters: number; seconds: number | null } | null> = batch.map(() => null);
  if (far.length > 0) {
    try {
      const d = await matrix(
        http,
        origin,
        far.map((i) => batch[i]!),
        "driving",
        signal,
      );
      far.forEach((i, k) => (drive[i] = d[k] ? { meters: d[k]!.meters, seconds: d[k]!.seconds } : null));
    } catch (e) {
      if (signal.aborted) throw e;
      // sem trajeto de carro: os destinos longe ficam com o trajeto a pé (quando houver)
    }
  }
  const out: Array<PropertyRoute | null> = batch.map((_, i) => {
    const w = walk[i];
    const d = drive[i];
    let meters: number | null = null;
    let mode: "a_pe" | "carro" = "a_pe";
    let seconds: number | null = null;
    if (w && w.meters < WALK_LIMIT_M) {
      meters = w.meters;
      seconds = w.seconds;
    } else if (d) {
      meters = d.meters;
      mode = "carro";
      seconds = d.seconds;
    } else if (w) {
      meters = w.meters;
      seconds = w.seconds;
    }
    if (meters === null || meters > ROUTE_MAX_PLAUSIBLE_M) return null;
    return {
      meters,
      text: formatDistance(meters),
      mode,
      seconds,
      duration_text: formatDuration(seconds),
      // a pé só se fizer sentido caminhar (até ~5 km); 18 km a pé até as Cataratas não é sugestão
      walkSeconds: w && w.meters <= WALK_TIME_MAX_M ? w.seconds : null,
      driveSeconds: d && d.meters <= ROUTE_MAX_PLAUSIBLE_M ? d.seconds : null,
    };
  });
  const result = [...out, ...dests.slice(ROUTE_MAX_BATCH).map(() => null)];
  if (out.some((r) => r !== null)) routesCache.set(cacheKey, result);
  return result;
}

export interface DistanceArgs {
  destination: string;
}

export const calculatePropertyDistance: GuestTool<DistanceArgs> = {
  spec: {
    name: "calculate_property_distance",
    description:
      "Calcula a distância REAL de trajeto (Google Maps) da porta do imóvel do hóspede até um destino, com o tempo estimado do Google a pé e de carro. Para outra acomodação nossa, passe o nome dela como veio: o endereço é resolvido por dentro e nunca é preciso pedi-lo. Use antes de citar metros, quilômetros ou quanto tempo leva até um lugar que não veio com distância. Devolve distância, modalidade sugerida (a pé até 1 km; acima, de carro) e os tempos; o tempo é estimativa em condições normais de trânsito e deve ser apresentado assim.",
    parameters: {
      type: "object",
      properties: {
        destination_address_or_coords: {
          type: "string",
          description: "Nome oficial do lugar com endereço, ou coordenadas no formato 'lat,lng'.",
        },
      },
      required: ["destination_address_or_coords"],
      additionalProperties: false,
    },
  },
  parse(raw) {
    const r = raw as Record<string, unknown> | null;
    const d = r && typeof r === "object" ? r["destination_address_or_coords"] : undefined;
    if (typeof d !== "string") return null;
    const v = d.replace(/\s+/g, " ").trim();
    if (v.length < 3 || v.length > 200) return null;
    return { destination: v };
  },
  async execute(args, ctx, deps): Promise<ToolResult> {
    if (!ctx.origin || !validPoint(ctx.origin)) return { ok: false, erro: "sem_origem" };
    const own = ctx.ownPlace ? await ctx.ownPlace(args.destination, deps.signal) : null;
    if (own === "sem_ponto") return { ok: false, erro: "sem_rota" };
    const [route] = await routesFromProperty(
      ctx.origin,
      [own ?? anchoredDestination(args.destination, ctx)],
      deps.http,
      deps.signal,
      { bothModes: true },
    );
    if (!route) return { ok: false, erro: "sem_rota" };
    return {
      ok: true,
      destino: args.destination,
      distancia_m: route.meters,
      distancia_texto: route.text,
      modalidade: route.mode,
      duracao_texto: route.duration_text,
      duracao_a_pe: formatDuration(route.walkSeconds),
      duracao_carro: formatDuration(route.driveSeconds),
      observacao_tempo: "estimativa do Google em condições normais de trânsito",
    };
  },
};

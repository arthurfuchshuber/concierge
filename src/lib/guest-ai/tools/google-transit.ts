/**
 * Ferramenta `get_transit_route` — como ir do imóvel a um destino de transporte público (31/12/2026).
 *
 * - Origem: SEMPRE as coordenadas do cadastro do imóvel do turno; o modelo só informa o destino.
 * - Google Routes (`computeRoutes`, modo TRANSIT) pelo mesmo gateway do Maps. Devolve linhas, veículo, ponto de
 *   embarque e de desembarque, horários previstos, caminhada separada, duração e tarifa quando o Google informa.
 * - Sem linha na resposta ⇒ `sem_rota`; falha da consulta ⇒ `indisponivel`. Nada é completado por fora.
 */
import { createTtlCache } from "@/lib/ttl-cache";
import {
  anchoredDestination,
  formatDistance,
  formatDuration,
  validPoint,
  ROUTE_MAX_PLAUSIBLE_M,
} from "./google-routes";
import type { GuestTool, ToolResult } from "./contracts";

export const TRANSIT_PATH = "/routes/directions/v2:computeRoutes";
export const TRANSIT_FIELD_MASK = [
  "routes.duration",
  "routes.distanceMeters",
  "routes.travelAdvisory.transitFare",
  "routes.legs.steps.travelMode",
  "routes.legs.steps.distanceMeters",
  "routes.legs.steps.transitDetails",
].join(",");
const MAX_LEGS = 4;

type Raw = Record<string, any>;
const str = (v: unknown, max = 100): string | null => {
  const t = typeof v === "string" ? v : (v as { text?: unknown } | null)?.text;
  return typeof t === "string" && t.trim() ? t.trim().slice(0, max) : null;
};
const seconds = (v: unknown): number | null => {
  const m = typeof v === "string" ? /^(\d+(?:\.\d+)?)s$/.exec(v) : null;
  return m ? Math.round(Number(m[1])) : null;
};
const meters = (v: unknown): number =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;

function fare(v: unknown): string | null {
  const f = v as { currencyCode?: unknown; units?: unknown; nanos?: unknown } | null | undefined;
  if (!f || typeof f.currencyCode !== "string") return null;
  const total = Number(f.units ?? 0) + Number(f.nanos ?? 0) / 1e9;
  if (!Number.isFinite(total) || total <= 0) return null;
  return `${f.currencyCode} ${total.toFixed(2)}`;
}

/** Lê a resposta do `computeRoutes`. `null` = não há itinerário com transporte público. */
export function parseTransit(json: unknown, now: number): Record<string, unknown> | null {
  const route = (json as { routes?: Raw[] } | null)?.routes?.[0];
  if (!route || meters(route["distanceMeters"]) > ROUTE_MAX_PLAUSIBLE_M) return null;
  const steps: Raw[] = (Array.isArray(route["legs"]) ? route["legs"] : []).flatMap((l: Raw) =>
    Array.isArray(l?.["steps"]) ? l["steps"] : [],
  );
  const trechos: Array<Record<string, unknown>> = [];
  let walkBefore = 0;
  let walkBetween = 0;
  let walkPending = 0;
  let firstDeparture: number | null = null;
  for (const s of steps) {
    const d = s?.["transitDetails"] as Raw | undefined;
    if (!d) {
      walkPending += meters(s?.["distanceMeters"]);
      continue;
    }
    if (trechos.length === 0) walkBefore = walkPending;
    else walkBetween += walkPending;
    walkPending = 0;
    const stops = d["stopDetails"] as Raw | undefined;
    const line = d["transitLine"] as Raw | undefined;
    const departure = Date.parse(String(stops?.["departureTime"] ?? ""));
    if (trechos.length === 0 && Number.isFinite(departure)) firstDeparture = departure;
    trechos.push({
      linha: str(line?.["nameShort"], 30),
      nome_da_linha: str(line?.["name"]),
      veiculo: str(line?.["vehicle"]?.["name"], 30),
      empresa: str(line?.["agencies"]?.[0]?.["name"], 60),
      sentido: str(d["headsign"]),
      embarque: str(stops?.["departureStop"]?.["name"]),
      horario_embarque: str(d["localizedValues"]?.["departureTime"]?.["time"], 20),
      desembarque: str(stops?.["arrivalStop"]?.["name"]),
      horario_desembarque: str(d["localizedValues"]?.["arrivalTime"]?.["time"], 20),
      paradas: typeof d["stopCount"] === "number" ? d["stopCount"] : null,
    });
    if (trechos.length >= MAX_LEGS) break;
  }
  if (trechos.length === 0) return null;
  const walk = (m: number) => (m > 0 ? formatDistance(m) : null);
  return {
    trechos,
    caminhada_ate_o_embarque: walk(walkBefore),
    caminhada_nas_trocas: walk(walkBetween),
    caminhada_ate_o_destino: walk(walkPending),
    duracao_total: formatDuration(seconds(route["duration"])),
    primeiro_embarque_em_min:
      firstDeparture === null ? null : Math.max(0, Math.round((firstDeparture - now) / 60_000)),
    tarifa: fare(route["travelAdvisory"]?.["transitFare"]),
    observacao: "horários previstos pelo Google para sair agora; são estimativa",
  };
}

// Só para resposta sem linha; falha técnica segue como `indisponivel`, sem esta orientação.
export const NO_TRANSIT_GUIDANCE =
  "O mapa não trouxe linha para este trajeto: pode dar para ir a pé ou o Google não ter o transporte dali; não diga que não há ônibus. Se tiver a busca web, procure em fonte oficial do transporte do município, diga de onde veio (não é dado do Google) e não garanta além dela. Sem fonte confiável, diga a limitação e não invente linha, horário nem tarifa.";

/** Cache curto: o horário é relativo ao momento da consulta. */
export const transitCache = createTtlCache<Record<string, unknown>>(2 * 60_000);

export const getTransitRoute: GuestTool<{ destination: string }> = {
  spec: {
    name: "get_transit_route",
    description:
      "Como ir do imóvel do hóspede até um destino de ônibus ou outro transporte público (Google Maps), saindo agora: linhas, pontos de embarque e desembarque, horários previstos, caminhada, duração e tarifa quando houver. Use só quando a pessoa quiser saber do transporte público. Cite apenas o que vier; sem itinerário, diga que não achou linha, sem inventar.",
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
    return v.length < 3 || v.length > 200 ? null : { destination: v };
  },
  async execute(args, ctx, deps): Promise<ToolResult> {
    if (!ctx.origin || !validPoint(ctx.origin)) return { ok: false, erro: "sem_origem" };
    const dest = anchoredDestination(args.destination, ctx);
    const ck = JSON.stringify([ctx.origin, dest]);
    const hit = transitCache.get(ck);
    if (hit) return { ok: true, destino: args.destination, ...hit };
    const point = /^(-?\d+\.\d+),(-?\d+\.\d+)$/.exec(dest);
    const latLng = (lat: number, lng: number) => ({
      location: { latLng: { latitude: lat, longitude: lng } },
    });
    const res = await deps.http(TRANSIT_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-FieldMask": TRANSIT_FIELD_MASK },
      body: JSON.stringify({
        origin: latLng(ctx.origin.lat, ctx.origin.lng),
        destination: point ? latLng(Number(point[1]), Number(point[2])) : { address: dest },
        travelMode: "TRANSIT",
        languageCode: "pt-BR",
        units: "METRIC",
      }),
      signal: deps.signal,
    });
    if (!res.ok) return { ok: false, erro: "indisponivel" };
    const out = parseTransit(await res.json(), Date.now());
    if (!out) return { ok: false, erro: "sem_rota", orientacao: NO_TRANSIT_GUIDANCE };
    transitCache.set(ck, out);
    return { ok: true, destino: args.destination, ...out };
  },
};

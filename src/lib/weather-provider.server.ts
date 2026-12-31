/**
 * Clima do sistema (servidor): Google Weather API pelo conector do Maps; Open-Meteo só de reserva.
 *
 * Um ponto único para o guia, a dica do dia e o Copiloto. Cache curto em memória (a previsão muda devagar e
 * cada consulta ao Google é cobrada). Nunca lança: sem dado devolve `null` e o chamador mostra o que já mostrava.
 */
import { productionMapsHttp } from "@/lib/guest-ai/tools/google-maps.server";
import {
  ALERTS_TIMEOUT_MS,
  currentConditionsPath,
  forecastDaysPath,
  parseGoogleCurrent,
  parseGoogleAlerts,
  parseGoogleForecastDays,
  publicAlertsPath,
  type OfficialAlert,
  type WeatherDay,
  type WeatherNow,
} from "@/lib/weather-google";

export type { WeatherDay, WeatherNow };

const TTL_MS = 10 * 60_000;
const CACHE_MAX = 300;
const cache = new Map<string, { at: number; value: unknown }>();

function fromCache<T>(key: string): T | undefined {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T;
  if (hit) cache.delete(key);
  return undefined;
}
function toCache(key: string, value: unknown) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(key, { at: Date.now(), value });
}

const key = (kind: string, lat: number, lng: number, extra = "") =>
  `${kind}:${lat.toFixed(2)},${lng.toFixed(2)}:${extra}`;

async function google(path: string, timeoutMs: number): Promise<unknown | null> {
  try {
    const res = await productionMapsHttp(path, {
      method: "GET",
      signal: AbortSignal.timeout(timeoutMs),
    });
    return res.ok ? await res.json() : null;
  } catch {
    /* silent — Google Weather unavailable, Open-Meteo fallback follows */
    return null;
  }
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

async function openMeteo(url: string, timeoutMs: number): Promise<Record<string, any> | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return r.ok ? ((await r.json()) as Record<string, any>) : null;
  } catch {
    /* silent — fallback weather provider unavailable */
    return null;
  }
}

export async function getWeatherNow(
  lat: number,
  lng: number,
  timeoutMs = 3500,
): Promise<WeatherNow | null> {
  const k = key("now", lat, lng);
  const cached = fromCache<WeatherNow | null>(k);
  if (cached !== undefined) return cached;
  let now = parseGoogleCurrent(await google(currentConditionsPath(lat, lng), timeoutMs));
  if (!now) {
    const j = await openMeteo(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,weather_code,wind_speed_10m&timezone=auto`,
      timeoutMs,
    );
    const c = j?.["current"];
    if (c && num(c["temperature_2m"]) !== null) {
      now = {
        tempC: num(c["temperature_2m"]),
        feelsLikeC: null,
        code: num(c["weather_code"]),
        windKmh: num(c["wind_speed_10m"]),
        observedAt: typeof c["time"] === "string" ? c["time"] : null,
      };
    }
  }
  if (now) toCache(k, now);
  return now;
}

export async function getWeatherDays(
  lat: number,
  lng: number,
  days: number,
  timeoutMs = 8000,
): Promise<WeatherDay[] | null> {
  const n = Math.min(10, Math.max(1, Math.trunc(days)));
  const k = key("days", lat, lng, String(n));
  const cached = fromCache<WeatherDay[]>(k);
  if (cached) return cached;
  let list = parseGoogleForecastDays(await google(forecastDaysPath(lat, lng, n), timeoutMs));
  if (list.length === 0) {
    const j = await openMeteo(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
        `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max` +
        `&forecast_days=${n}&timezone=auto`,
      timeoutMs,
    );
    const d = j?.["daily"] as Record<string, Array<number | string | null>> | undefined;
    if (Array.isArray(d?.["time"])) {
      list = (d!["time"] as string[]).flatMap((date, i) => {
        const minC = num(d!["temperature_2m_min"]?.[i]);
        const maxC = num(d!["temperature_2m_max"]?.[i]);
        if (minC === null || maxC === null) return [];
        return [
          {
            date,
            minC,
            maxC,
            code: num(d!["weather_code"]?.[i]),
            precipMm: num(d!["precipitation_sum"]?.[i]),
            precipProbPct: num(d!["precipitation_probability_max"]?.[i]),
            windKmh: num(d!["wind_speed_10m_max"]?.[i]),
          },
        ];
      });
    }
  }
  if (list.length === 0) return null;
  toCache(k, list);
  return list;
}

// Alertas oficiais (INMET/CENAD) do ponto. `null` = consulta não concluída; `[]` = nenhum aviso encontrado.
export async function getOfficialAlerts(
  lat: number,
  lng: number,
  timeoutMs = ALERTS_TIMEOUT_MS,
): Promise<OfficialAlert[] | null> {
  const k = `alerts:${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = fromCache<OfficialAlert[]>(k);
  if (cached) return cached;
  const list = parseGoogleAlerts(await google(publicAlertsPath(lat, lng), timeoutMs), Date.now());
  if (list) toCache(k, list);
  return list;
}

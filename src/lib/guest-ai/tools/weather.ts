/**
 * Ferramenta `get_weather_forecast` — previsão do tempo REAL para o imóvel do hóspede (Etapa 3, 08/11/2026).
 *
 * - Local: SEMPRE as coordenadas do cadastro do imóvel do turno; o modelo nunca escolhe o lugar. Sem
 *   coordenadas ⇒ `sem_origem`.
 * - Fonte: Google Weather API pelo conector do Maps (decisão do titular, 18/12/2026); Open-Meteo (público, fuso do
 *   próprio local) só de reserva quando o Google não responde.
 * - Devolve agora (temperatura, sensação, condição, vento) e até 7 dias (mín/máx, chance de chuva,
 *   condição). Sem dado completo ⇒ `sem_resultado`. A IA nunca afirma tempo sem este retorno.
 */
import {
  ALERTS_TIMEOUT_MS,
  alertsFields,
  currentConditionsPath,
  forecastDaysPath,
  parseGoogleCurrent,
  parseGoogleAlerts,
  parseGoogleForecastDays,
  publicAlertsPath,
  type OfficialAlert,
} from "@/lib/weather-google";
import { createTtlCache } from "@/lib/ttl-cache";
import type { GuestTool, ToolExecDeps, ToolResult } from "./contracts";

/** Mesmo prazo do clima do guia (10 min): a previsão muda devagar e cada consulta ao Google é cobrada. */
export const googleWeatherCache = createTtlCache<Record<string, unknown>>(10 * 60_000);

export const WEATHER_MAX_DAYS = 7;
export const GOOGLE_WEATHER_TIMEOUT_MS = 3_000;

/** Código WMO → condição em português (texto curto, sem inventar detalhe). */
const WMO: Array<[number[], string]> = [
  [[0], "céu limpo"],
  [[1], "predomínio de sol"],
  [[2], "parcialmente nublado"],
  [[3], "nublado"],
  [[45, 48], "nevoeiro"],
  [[51, 53, 55, 56, 57], "garoa"],
  [[61, 63, 65, 66, 67, 80, 81, 82], "chuva"],
  [[71, 73, 75, 77, 85, 86], "neve"],
  [[95, 96, 99], "tempestade"],
];
export function wmoText(code: unknown): string | null {
  if (typeof code !== "number") return null;
  return WMO.find(([cs]) => cs.includes(code))?.[1] ?? null;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const round = (v: number | null) => (v === null ? null : Math.round(v));

export interface WeatherArgs {
  days: number;
}

export function weatherPath(lat: number, lng: number, days: number): string {
  const q = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lng.toFixed(4),
    current: "temperature_2m,apparent_temperature,weather_code,wind_speed_10m",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    timezone: "auto",
    forecast_days: String(days),
  });
  return `/v1/forecast?${q.toString()}`;
}

/** Converte a resposta do Open-Meteo; `null` se faltar o essencial. */
export function parseWeather(body: unknown, days: number): Record<string, unknown> | null {
  const b = body as Record<string, any> | null;
  if (!b || typeof b !== "object") return null;
  const cur = b["current"] ?? {};
  const d = b["daily"] ?? {};
  const dates: unknown[] = Array.isArray(d["time"]) ? d["time"] : [];
  const agora = {
    temperatura_c: round(num(cur["temperature_2m"])),
    sensacao_c: round(num(cur["apparent_temperature"])),
    condicao: wmoText(cur["weather_code"]),
    vento_kmh: round(num(cur["wind_speed_10m"])),
  };
  const dias = dates.slice(0, days).flatMap((date, i) => {
    if (typeof date !== "string") return [];
    const min = round(num(d["temperature_2m_min"]?.[i]));
    const max = round(num(d["temperature_2m_max"]?.[i]));
    if (min === null || max === null) return [];
    return [
      {
        data: date,
        min_c: min,
        max_c: max,
        chance_chuva_pct: round(num(d["precipitation_probability_max"]?.[i])),
        condicao: wmoText(d["weather_code"]?.[i]),
      },
    ];
  });
  if (agora.temperatura_c === null && dias.length === 0) return null;
  return { fuso: typeof b["timezone"] === "string" ? b["timezone"] : null, agora, dias };
}

/** Resposta do Google no mesmo formato do Open-Meteo (a IA vê o mesmo contrato). `null` ⇒ cai para a reserva. */
export function parseGoogleWeather(current: unknown, forecast: unknown, days: number): Record<string, unknown> | null {
  const now = parseGoogleCurrent(current);
  const dias = parseGoogleForecastDays(forecast)
    .slice(0, days)
    .map((d) => ({
      data: d.date,
      min_c: Math.round(d.minC as number),
      max_c: Math.round(d.maxC as number),
      chance_chuva_pct: round(d.precipProbPct),
      condicao: wmoText(d.code),
    }));
  if (!now && dias.length === 0) return null;
  return {
    fuso: null,
    agora: {
      temperatura_c: round(now?.tempC ?? null),
      sensacao_c: round(now?.feelsLikeC ?? null),
      condicao: wmoText(now?.code ?? null),
      vento_kmh: round(now?.windKmh ?? null),
    },
    dias,
  };
}

async function googleWeather(
  origin: { lat: number; lng: number },
  days: number,
  deps: ToolExecDeps,
): Promise<Record<string, unknown> | null> {
  const ck = `${origin.lat.toFixed(2)},${origin.lng.toFixed(2)}:${days}`;
  const hit = googleWeatherCache.get(ck);
  if (hit) return hit;
  try {
    // prazo próprio do Google (3 s): se ele travar, ainda sobra tempo do turno para a reserva
    const signal = AbortSignal.any([deps.signal, AbortSignal.timeout(GOOGLE_WEATHER_TIMEOUT_MS)]);
    const get = async (path: string) => {
      const res = await deps.http(path, { method: "GET", signal });
      return res.ok ? await res.json() : null;
    };
    const [current, forecast] = await Promise.all([
      get(currentConditionsPath(origin.lat, origin.lng)),
      get(forecastDaysPath(origin.lat, origin.lng, days)),
    ]);
    const out = parseGoogleWeather(current, forecast, days);
    if (out) googleWeatherCache.set(ck, out);
    return out;
  } catch {
    /* silent — Google Weather unavailable (deadline, config or HTTP), Open-Meteo fallback follows */
    return null;
  }
}

export const alertsCache = createTtlCache<OfficialAlert[]>(10 * 60_000);

/** Alertas oficiais, em paralelo à previsão e com prazo próprio: falha aqui não derruba o clima. `null` = não consultado. */
async function officialAlerts(origin: { lat: number; lng: number }, deps: ToolExecDeps): Promise<OfficialAlert[] | null> {
  const ck = `${origin.lat.toFixed(3)},${origin.lng.toFixed(3)}`;
  const hit = alertsCache.get(ck);
  if (hit) return hit;
  try {
    const signal = AbortSignal.any([deps.signal, AbortSignal.timeout(ALERTS_TIMEOUT_MS)]);
    const res = await deps.http(publicAlertsPath(origin.lat, origin.lng), { method: "GET", signal });
    const out = res.ok ? parseGoogleAlerts(await res.json(), Date.now()) : null;
    if (out) alertsCache.set(ck, out);
    return out;
  } catch {
    /* silent — official alerts unavailable; the result says so */
    return null;
  }
}

async function forecastFor(
  origin: { lat: number; lng: number },
  days: number,
  deps: ToolExecDeps,
): Promise<ToolResult> {
  // Google primeiro; falhou (prazo, configuração, HTTP, sem dado) ⇒ reserva Open-Meteo, como antes.
  const g = await googleWeather(origin, days, deps);
  if (g) return { ok: true, fonte: "google", ...g };
  if (!deps.external) return { ok: false, erro: "indisponivel" };
  const res = await deps.external("open_meteo", weatherPath(origin.lat, origin.lng, days), {
    signal: deps.signal,
  });
  if (!res.ok) return { ok: false, erro: "indisponivel" };
  const parsed = parseWeather(await res.json(), days);
  if (!parsed) return { ok: false, erro: "sem_resultado" };
  return { ok: true, fonte: "open-meteo", ...parsed };
}

export const getWeatherForecast: GuestTool<WeatherArgs> = {
  spec: {
    name: "get_weather_forecast",
    description:
      "Previsão do tempo REAL (agora e próximos dias) no local do imóvel do hóspede. Use sempre antes de falar de clima, chuva ou temperatura; sem retorno desta consulta, não afirme previsão. Traz também os avisos oficiais de tempo (alertas_oficiais, com órgão e validade): ao falar de um aviso, não mude o que ele diz nem crie recomendação própria. O retorno é para você entender: ao hóspede vai só o dia e o assunto de que ele fala. alertas_status sem_alertas é só 'nenhum aviso encontrado', nunca garantia de tempo normal; indisponivel é consulta não concluída.",
    parameters: {
      type: "object",
      properties: {
        days: { type: "integer", minimum: 1, maximum: WEATHER_MAX_DAYS, description: "Quantos dias de previsão (1 = hoje)." },
      },
      required: ["days"],
      additionalProperties: false,
    },
  },
  parse(raw) {
    const r = raw as Record<string, unknown> | null;
    const d = r && typeof r === "object" ? r["days"] : undefined;
    if (typeof d !== "number" || !Number.isInteger(d) || d < 1 || d > WEATHER_MAX_DAYS) return null;
    return { days: d };
  },
  async execute(args, ctx, deps): Promise<ToolResult> {
    if (!ctx.origin) return { ok: false, erro: "sem_origem" };
    const [forecast, alerts] = await Promise.all([forecastFor(ctx.origin, args.days, deps), officialAlerts(ctx.origin, deps)]);
    return forecast.ok ? { ...forecast, ...alertsFields(alerts) } : forecast;
  },
};

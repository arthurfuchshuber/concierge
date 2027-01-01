/**
 * Clima do Google (Weather API pelo conector do Maps) — parte pura, sem rede.
 *
 * Decisão do titular (18/12/2026, "tudo de uma vez"): o clima do sistema passa a vir do Google, a mesma fonte
 * do restante do Maps; o Open-Meteo fica só de reserva quando o Google não responde. O Google descreve a
 * condição por TIPO (`CLEAR`, `LIGHT_RAIN`…); os textos e ícones que o sistema já tem são indexados pelo código
 * WMO, então o tipo é traduzido para o código WMO mais próximo. Assim nenhum texto, ícone ou alerta muda de
 * lugar: só muda de onde vem o dado.
 */

export const GOOGLE_WEATHER_MAX_DAYS = 10;

export type WeatherNow = {
  tempC: number | null;
  feelsLikeC: number | null;
  /** Código WMO equivalente (ou `null` se o tipo não tem equivalente). */
  code: number | null;
  windKmh: number | null;
  observedAt: string | null;
};

export type WeatherDay = {
  /** YYYY-MM-DD, no fuso do local. */
  date: string;
  minC: number | null;
  maxC: number | null;
  code: number | null;
  precipMm: number | null;
  precipProbPct: number | null;
  windKmh: number | null;
};

const coords = (lat: number, lng: number) =>
  `location.latitude=${lat.toFixed(4)}&location.longitude=${lng.toFixed(4)}`;

export function currentConditionsPath(lat: number, lng: number): string {
  return `/weather/v1/currentConditions:lookup?${coords(lat, lng)}`;
}

/** `pageSize` igual a `days`: a API devolve 5 dias por página se não for pedido o contrário. */
export function forecastDaysPath(lat: number, lng: number, days: number): string {
  const n = Math.min(GOOGLE_WEATHER_MAX_DAYS, Math.max(1, Math.trunc(days)));
  return `/weather/v1/forecast/days:lookup?${coords(lat, lng)}&days=${n}&pageSize=${n}`;
}

/** Tipo de condição do Google → código WMO mais próximo (`null` = sem equivalente, não inventa). */
export function googleTypeToWmo(type: unknown): number | null {
  if (typeof type !== "string") return null;
  const t = type.toUpperCase();
  if (t === "CLEAR") return 0;
  if (t === "MOSTLY_CLEAR") return 1;
  if (t === "PARTLY_CLOUDY") return 2;
  if (t === "MOSTLY_CLOUDY" || t === "CLOUDY") return 3;
  if (/THUNDER|HAIL/.test(t)) return 95;
  if (/SNOW/.test(t)) return 73;
  if (/HEAVY.*SHOWERS/.test(t)) return 82;
  if (/HEAVY|PERIODICALLY_HEAVY|MODERATE_TO_HEAVY/.test(t) && /RAIN/.test(t)) return 65;
  if (/SHOWERS/.test(t)) return 80;
  if (/LIGHT.*RAIN/.test(t)) return 61;
  if (/RAIN/.test(t)) return 63;
  return null;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Temperatura em °C; Fahrenheit é convertido (o padrão da API já é métrico). */
function celsius(t: unknown): number | null {
  const o = t as { degrees?: unknown; unit?: unknown } | null;
  const d = num(o?.degrees);
  if (d === null) return null;
  return o?.unit === "FAHRENHEIT" ? ((d - 32) * 5) / 9 : d;
}

function kmh(w: unknown): number | null {
  const s = (w as { speed?: { value?: unknown; unit?: unknown } } | null)?.speed;
  const v = num(s?.value);
  if (v === null) return null;
  return s?.unit === "MILES_PER_HOUR" ? v * 1.609344 : v;
}

function mm(p: unknown): number | null {
  const q = (p as { qpf?: { quantity?: unknown; unit?: unknown } } | null)?.qpf;
  const v = num(q?.quantity);
  if (v === null) return null;
  return q?.unit === "INCHES" ? v * 25.4 : v;
}

const maxOf = (...v: Array<number | null>) => {
  const f = v.filter((x): x is number => x !== null);
  return f.length ? Math.max(...f) : null;
};

/** Lê `currentConditions:lookup`. `null` se faltar a temperatura. */
export function parseGoogleCurrent(json: unknown): WeatherNow | null {
  const j = json as Record<string, any> | null;
  if (!j || typeof j !== "object") return null;
  const tempC = celsius(j["temperature"]);
  if (tempC === null) return null;
  return {
    tempC,
    feelsLikeC: celsius(j["feelsLikeTemperature"]),
    code: googleTypeToWmo(j["weatherCondition"]?.["type"]),
    windKmh: kmh(j["wind"]),
    observedAt: typeof j["currentTime"] === "string" ? j["currentTime"] : null,
  };
}

/** Lê `forecast/days:lookup`: um item por dia, só os que têm data e as duas temperaturas. */
export function parseGoogleForecastDays(json: unknown): WeatherDay[] {
  const list = (json as { forecastDays?: unknown } | null)?.forecastDays;
  if (!Array.isArray(list)) return [];
  const out: WeatherDay[] = [];
  for (const raw of list) {
    const d = raw as Record<string, any> | null;
    const dd = d?.["displayDate"] as { year?: number; month?: number; day?: number } | undefined;
    if (!d || !dd || !dd.year || !dd.month || !dd.day) continue;
    const minC = celsius(d["minTemperature"]);
    const maxC = celsius(d["maxTemperature"]);
    if (minC === null || maxC === null) continue;
    const day = d["daytimeForecast"] as Record<string, any> | undefined;
    const night = d["nighttimeForecast"] as Record<string, any> | undefined;
    const rain = [mm(day?.["precipitation"]), mm(night?.["precipitation"])].filter(
      (x): x is number => x !== null,
    );
    out.push({
      date: `${dd.year}-${String(dd.month).padStart(2, "0")}-${String(dd.day).padStart(2, "0")}`,
      minC,
      maxC,
      code: googleTypeToWmo(
        day?.["weatherCondition"]?.["type"] ?? night?.["weatherCondition"]?.["type"],
      ),
      precipMm: rain.length ? rain.reduce((a, b) => a + b, 0) : null,
      precipProbPct: maxOf(
        num(day?.["precipitation"]?.["probability"]?.["percent"]),
        num(night?.["precipitation"]?.["probability"]?.["percent"]),
      ),
      windKmh: maxOf(kmh(day?.["wind"]), kmh(night?.["wind"])),
    });
  }
  return out;
}

// ALERTAS OFICIAIS (31/12/2026): avisos de tempo emitidos por órgãos (no Brasil, INMET e CENAD), pela mesma Weather API.
// Lista vazia quer dizer só "nenhum aviso encontrado", nunca que o tempo está normal.
export const ALERTS_TIMEOUT_MS = 2_500;
export const ALERTS_MAX = 3;
// teto por instrução (não pelo conjunto); o corte nunca parte frase nem palavra
export const ALERT_INSTRUCTION_CHARS = 400;

export type OfficialAlert = {
  titulo: string;
  severidade: string | null;
  urgencia: string | null;
  inicio: string | null;
  fim: string | null;
  area: string | null;
  orgao: string | null;
  instrucoes: string[];
};

export type AlertsStatus = "com_alertas" | "sem_alertas" | "indisponivel";

export function publicAlertsPath(lat: number, lng: number): string {
  return `/weather/v1/publicAlerts:lookup?${coords(lat, lng)}&languageCode=pt-BR`;
}

const clip = (v: unknown, max: number): string | null => {
  const t = typeof v === "string" ? v : (v as { text?: unknown } | null)?.text;
  return typeof t === "string" && t.trim() ? t.replace(/\s+/g, " ").trim().slice(0, max) : null;
};

/** Instrução oficial longa: corta no último fim de frase; sem um, no fim da palavra. Marca com reticências. */
function clipInstruction(v: unknown): string | null {
  const t = clip(v, Number.MAX_SAFE_INTEGER);
  if (t === null || t.length <= ALERT_INSTRUCTION_CHARS) return t;
  const head = t.slice(0, ALERT_INSTRUCTION_CHARS);
  const sentence = /^.*[.!?;](?=\s)/.exec(head)?.[0];
  const word = head.slice(0, Math.max(head.lastIndexOf(" "), 0));
  return `${sentence ?? (word || head)} …`;
}

/** Lê `publicAlerts:lookup`, sem os vencidos. `null` = resposta que não dá para ler (consulta não concluída). */
export function parseGoogleAlerts(json: unknown, now: number): OfficialAlert[] | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null;
  const list = (json as { weatherAlerts?: unknown }).weatherAlerts;
  if (list === undefined) return [];
  if (!Array.isArray(list)) return null;
  const out: OfficialAlert[] = [];
  for (const raw of list) {
    const a = raw as Record<string, any> | null;
    if (!a || typeof a !== "object") continue;
    const titulo = clip(a["alertTitle"], 140) ?? clip(a["eventType"], 60);
    if (!titulo) continue;
    const fim = clip(a["expirationTime"], 40);
    if (fim && Date.parse(fim) <= now) continue;
    const instrucoes = (Array.isArray(a["instruction"]) ? (a["instruction"] as unknown[]) : [])
      .map((i) => clipInstruction(i))
      .filter((i): i is string => i !== null)
      .slice(0, 3);
    out.push({
      titulo,
      severidade: clip(a["severity"], 20),
      urgencia: clip(a["urgency"], 20),
      inicio: clip(a["startTime"], 40),
      fim,
      area: clip(a["areaName"], 120),
      orgao: clip(a["dataSource"]?.["publisher"], 100) ?? clip(a["dataSource"]?.["name"], 100),
      instrucoes,
    });
    if (out.length >= ALERTS_MAX) break;
  }
  return out;
}

export function alertsFields(list: OfficialAlert[] | null): {
  alertas_status: AlertsStatus;
  alertas_oficiais: OfficialAlert[];
} {
  return {
    alertas_status: list === null ? "indisponivel" : list.length ? "com_alertas" : "sem_alertas",
    alertas_oficiais: list ?? [],
  };
}

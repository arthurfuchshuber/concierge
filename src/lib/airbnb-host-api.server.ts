/**
 * Leitura (somente GET) dos dados cadastrais do anúncio na API oficial do anfitrião
 * no Airbnb, com o token OAuth do canal conectado na Channex (lido ao vivo, nunca
 * gravado). Substitui a dependência do scraping público para endereço, coordenadas,
 * cômodos, fotos e tarefas de saída. Cada chamada falha sozinha sem derrubar as outras.
 */
import { getChannelCached } from "@/lib/channex-channel-cache.server";
import { parseHostListing, type HostListing } from "@/lib/airbnb-host-api";
import { usableAirbnbToken } from "@/lib/airbnb-token";

const AIRBNB = "https://api.airbnb.com/v2";

/** Token OAuth do canal Airbnb, lido pelo cache de canais (regra de 24/10/2026: nada de `GET /channels/:id` ao vivo). */
async function channelToken(channelId: string): Promise<string | null> {
  // 1º o cofre do ConciergeIA (token real guardado cifrado); 2º o cache de canais — mascarado ("***") ⇒ null
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const creds = await import("@/lib/airbnb-sender-credentials.server");
  const local = await creds.getUsableSenderToken(supabaseAdmin as any, channelId).catch(() => null);
  if (local) return local;
  const r = await getChannelCached(channelId);
  const token = usableAirbnbToken(r?.data?.attributes);
  if (token) await creds.captureChannelToken(supabaseAdmin as any, channelId, r?.data?.attributes?.settings);
  return token;
}

async function get(path: string, token: string): Promise<unknown> {
  const res = await fetch(`${AIRBNB}${path}`, {
    headers: { "X-Airbnb-OAuth-Token": token, Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Airbnb ${res.status} ${path.split("?")[0]}`);
  return res.json();
}

export async function fetchAirbnbHostListingData(channelId: string, listingId: string): Promise<HostListing | null> {
  if (!channelId || !/^\d{5,}$/.test(listingId)) return null;
  const token = await channelToken(channelId).catch(() => null);
  if (!token) return null;
  const id = encodeURIComponent(listingId);
  const [listing, descriptions, rooms, photos] = await Promise.allSettled([
    get(`/listings/${id}?_format=v1_legacy_for_p3`, token),
    get(`/listing_descriptions?listing_id=${id}`, token),
    get(`/listing_rooms?listing_id=${id}`, token),
    get(`/listing_photos?listing_id=${id}`, token),
  ]);
  const val = (r: PromiseSettledResult<unknown>) => (r.status === "fulfilled" ? r.value : undefined);
  for (const r of [listing, descriptions, rooms, photos]) {
    if (r.status === "rejected") console.warn("[airbnb-host-api]", listingId, r.reason instanceof Error ? r.reason.message : r.reason);
  }
  return parseHostListing(listingId, { listing: val(listing), descriptions: val(descriptions), rooms: val(rooms), photos: val(photos) });
}

/**
 * Diárias REAIS do calendário do anúncio (26/11/2026, caso Izabela): o preço que o hóspede vê, vindo do próprio
 * Airbnb (inclusive o definido por ferramenta de preço), por noite. Serve para a IA comparar imóveis parecidos no
 * portfólio; nunca é gravado. Somente GET. Formato desconhecido, sem token ou erro ⇒ `null` (nada é estimado).
 */
export async function fetchAirbnbNightlyPrices(
  channelId: string,
  listingId: string,
  start: string,
  end: string,
  timeoutMs = 4_000,
): Promise<Map<string, number> | null> {
  if (!channelId || !/^\d{5,}$/.test(listingId) || !/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) return null;
  const token = await channelToken(channelId).catch(() => null);
  if (!token) return null;
  const id = encodeURIComponent(listingId);
  const paths = [
    `/calendars/${id}/${start}/${end}`,
    `/calendar_days?listing_id=${id}&start_date=${start}&end_date=${end}&_format=host_calendar_detailed`,
  ];
  for (const path of paths) {
    try {
      const res = await fetch(`${AIRBNB}${path}`, {
        headers: { "X-Airbnb-OAuth-Token": token, Accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) continue;
      const body = await res.json();
      recordCalendarShape(path, body);
      const prices = parseAirbnbCalendarPrices(body);
      if (prices && prices.size) return prices;
    } catch {
      /* silent — format lookup failure tries next format */
    }
  }
  console.warn("[airbnb-host-api] diárias não lidas", listingId);
  return null;
}

/**
 * M7.6.4-F2 (diagnóstico): descreve SÓ a forma da resposta do calendário (nomes de campos CONHECIDOS, tipos, contagens e
 * códigos com padrão de três letras maiúsculas achados só em campos de moeda de lista fechada, sem validação contra a lista
 * ISO 4217). Nunca devolve valores de preço, datas, textos nem identificadores; nome de campo fora da lista conhecida
 * é só contado (`keysIgnored`), nunca gravado. Pura.
 */
export function describeCalendarShape(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object") return null;
  // Nomes de campo vêm da origem: SÓ entram os de uma lista fechada de nomes de esquema esperados. Qualquer outro
  // (texto livre, data, identificador) nunca é gravado: só entra na contagem `keysIgnored`.
  let keysIgnored = 0;
  const safe = (k: string): string | null => {
    if (SHAPE_KNOWN_KEYS.has(k)) return k;
    keysIgnored += 1;
    return null;
  };
  const r = raw as Record<string, unknown>;
  const cal = r["calendar"] && typeof r["calendar"] === "object" ? (r["calendar"] as Record<string, unknown>) : null;
  const where = cal?.["days"] ? "calendar.days" : cal?.["calendar_days"] ? "calendar.calendar_days" : r["calendar_days"] ? "calendar_days" : r["days"] ? "days" : null;
  const days = (cal?.["days"] ?? cal?.["calendar_days"] ?? r["calendar_days"] ?? r["days"]) as unknown;
  const topKeys = Object.keys(r)
    .slice(0, 20)
    .map(safe)
    .filter((k): k is string => k !== null);
  if (!Array.isArray(days)) return { topKeys, container: where, days: null, keysIgnored };
  const keyShape = (o: unknown, depth = 0): Record<string, string> => {
    const out: Record<string, string> = {};
    if (!o || typeof o !== "object" || depth > 3) return out;
    for (const [k, v] of Object.entries(o as Record<string, unknown>).slice(0, 40)) {
      const name = safe(k);
      if (name === null) continue;
      if (v && typeof v === "object" && !Array.isArray(v)) {
        out[name] = "object";
        for (const [ik, it] of Object.entries(keyShape(v, depth + 1))) out[`${name}.${ik}`] = it;
      } else out[name] = Array.isArray(v) ? "array" : v === null ? "null" : typeof v;
    }
    return out;
  };
  const presence: Record<string, number> = {};
  const types: Record<string, string> = {};
  const codes = new Set<string>();
  // Só campos de moeda de lista fechada; só desce em objetos cujo nome é conhecido (nunca em estrutura arbitrária).
  const walkCurrency = (o: unknown, depth = 0) => {
    if (!o || typeof o !== "object" || depth > 3) return;
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
      if (SHAPE_CURRENCY_KEYS.has(k) && typeof v === "string" && /^[A-Z]{3}$/.test(v)) codes.add(v);
      else if (v && typeof v === "object" && !Array.isArray(v) && SHAPE_KNOWN_KEYS.has(k)) walkCurrency(v, depth + 1);
    }
  };
  const sample = days.slice(0, SHAPE_SAMPLE_DAYS);
  for (const d of sample) {
    for (const [k, t] of Object.entries(keyShape(d))) {
      presence[k] = (presence[k] ?? 0) + 1;
      types[k] = t;
    }
    walkCurrency(d);
  }
  return {
    topKeys,
    container: where,
    dayCount: days.length,
    sampledDays: sample.length,
    dayKeys: Object.fromEntries(Object.entries(presence).map(([k, n]) => [k, { n, type: types[k] }])),
    // padrão de três letras maiúsculas em campo de moeda conhecido: NÃO é validado contra a lista ISO 4217
    currencyLikeCodes: [...codes].slice(0, 5),
    keysIgnored,
    priceKeysPresent: PRICE_KEYS.filter((k) => Object.keys(presence).some((p) => p === k || p.endsWith(`.${k}`))),
  };
}
const SHAPE_SAMPLE_DAYS = 400;
const SHAPE_CURRENCY_KEYS: ReadonlySet<string> = new Set(["currency", "currency_code", "native_currency", "local_currency", "listing_currency"]);
const SHAPE_KNOWN_KEYS: ReadonlySet<string> = new Set([
  "calendar", "calendars", "days", "calendar_days", "date", "day", "available", "availability", "bookable", "status", "type",
  "price", "daily_price", "local_price", "native_price", "nightly_price", "base_price", "smart_price", "host_price", "total_price",
  "weekly_price", "monthly_price", "amount", "native_amount", "local_amount", "rate", "currency", "currency_code", "native_currency",
  "local_currency", "listing_currency", "currency_symbol", "min_nights", "max_nights", "minimum_nights", "maximum_nights",
  "price_type", "source", "listing_id", "formatted_price", "price_formatted", "cleaning_fee", "extra_guest_fee",
]);

let lastShapeAt = 0;
/** Grava UM evento de forma por hora por processo (melhor esforço; nunca atrapalha a leitura). */
function recordCalendarShape(path: string, body: unknown): void {
  const now = Date.now();
  if (now - lastShapeAt < 3_600_000) return;
  const shape = describeCalendarShape(body);
  if (!shape) return;
  lastShapeAt = now;
  void (async () => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { logSystemEvent } = await import("@/lib/audit/events.server");
      await logSystemEvent(supabaseAdmin as never, {
        actorType: "SYSTEM",
        eventType: "airbnb_calendar_shape",
        eventCategory: "INTEGRATIONS",
        source: "airbnb-host-api",
        description: "forma da resposta do calendário de diárias (sem valores)",
        metadata: { endpoint: path.startsWith("/calendars/") ? "calendars" : "calendar_days", shape },
        severity: "info",
        result: "success",
      });
    } catch {
      /* silent — diagnóstico não pode atrapalhar a leitura */
    }
  })();
}

const PRICE_KEYS = ["daily_price", "local_price", "native_price", "price", "amount", "nightly_price"] as const;

function priceOf(day: Record<string, unknown>): number | null {
  for (const k of PRICE_KEYS) {
    const v = day[k];
    if (typeof v === "number" && v > 0) return v;
    if (typeof v === "string" && Number(v) > 0) return Number(v);
    if (v && typeof v === "object") {
      const inner = priceOf(v as Record<string, unknown>);
      if (inner) return inner;
    }
  }
  return null;
}

/** Lê `{ calendar: { days: [...] } }`, `{ calendar_days: [...] }` ou `{ days: [...] }`; data em `date`/`day`. Pura. */
export function parseAirbnbCalendarPrices(raw: unknown): Map<string, number> | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const cal = (r["calendar"] && typeof r["calendar"] === "object" ? (r["calendar"] as Record<string, unknown>) : null) ?? null;
  const days = (cal?.["days"] ?? cal?.["calendar_days"] ?? r["calendar_days"] ?? r["days"]) as unknown;
  if (!Array.isArray(days)) return null;
  const out = new Map<string, number>();
  for (const d of days) {
    if (!d || typeof d !== "object") continue;
    const day = d as Record<string, unknown>;
    const date = typeof day["date"] === "string" ? day["date"] : typeof day["day"] === "string" ? day["day"] : null;
    const p = priceOf(day);
    if (date && /^\d{4}-\d{2}-\d{2}/.test(date) && p) out.set(date.slice(0, 10), p);
  }
  return out;
}

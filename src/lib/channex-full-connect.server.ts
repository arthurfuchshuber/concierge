/**
 * Conexão de anúncio no Modo Full (todas as contas em Modo Full).
 *
 * Um anúncio só fica "Conectado" no Airbnb quando é mapeado a um rate plan da Channex, e mapear
 * sem diárias faz o Airbnb travar o calendário. Por isso: (1) cria uma unidade PRÓPRIA na Channex
 * (property + room type + rate plan, liberada nas chaves da ferramenta de preços) sem mapear;
 * (2) o anfitrião importa o código na ferramenta de preços e clica "Já conectei";
 * (3) só com 30 dias de diárias confirmadas o anúncio é mapeado por `safeMapAirbnbListing`
 * (calendário real aberto antes do vínculo). "Mapeado" é sempre lido ao vivo do canal.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { channexFetch } from "@/lib/channex-call-log.server";
import { getChannelCached, refreshChannel } from "@/lib/channex-channel-cache.server";
import type { PricingProgress } from "@/lib/full-connect-status";

const B = "https://app.channex.io/api/v1";
async function cx<T = any>(path: string, init?: RequestInit): Promise<T> {
  const key = process.env["CHANNEX_API_KEY"] ?? process.env["CHANNEX_STAGING_API_KEY"];
  if (!key) throw new Error("Conexão com o Airbnb não configurada.");
  const res = await channexFetch(`${B}${path}`, {
    ...init,
    signal: init?.signal ?? AbortSignal.timeout(15_000),
    headers: { "user-api-key": key, "Content-Type": "application/json", Accept: "application/json" },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Channex ${res.status}: ${text.slice(0, 200)}`);
  // Corpo não-JSON (página de erro HTML da Cloudflare/Channex) não lança SyntaxError solto (Fase 27).
  let data: T | null = null;
  if (text) {
    try {
      data = JSON.parse(text) as T;
    } catch {
      console.warn(`[channex] resposta não-JSON em ${path}: ${text.slice(0, 120)}`);
      data = null;
    }
  }
  return data as T;
}

/** Liberado para todas as contas (28/10/2026); o modo Full da conta continua exigido. */
export const FULL_CONNECT_ACCOUNTS = { has: (id: string | null | undefined) => !!id };

export type PendingFullConnection = {
  propertyId: string;
  propertyName: string;
  listingId: string;
  unitCode: string | null;
  error: string | null;
  /** Proprietário(a) vinculado e imóvel (só exibição na janela "Finalize a ativação"). */
  ownerName: string | null;
  ownerPhone: string | null;
  ownerPhoneCountry: string | null;
  /** Endereço do imóvel (linha de apoio do cartão — mockup abnb-gate). */
  address?: string | null;
};

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

/** Anúncios ativos da conta Full ainda não mapeados no canal (lido ao vivo na Channex). */
async function unmappedRows(ownerId: string) {
  const d = await db();
  const { data: mode } = await d.from("channex_account_settings").select("operation_mode").eq("owner_id", ownerId).maybeSingle();
  if (mode?.operation_mode !== "full") return [];
  const { data: rows } = await d
    .from("property_listing_raw_data")
    .select("property_id, airbnb_listing_id, channex_channel_id, channex_property_id, channex_room_type_id, channex_rate_plan_id, listing_meta, properties!inner(name, archived_at)")
    .eq("owner_id", ownerId)
    .is("sync_paused_at", null)
    .is("properties.archived_at", null)
    .not("airbnb_listing_id", "is", null)
    .not("channex_channel_id", "is", null);
  const list = (rows ?? []) as any[];
  if (!list.length) return [];
  const mapped = new Set<string>();
  for (const ch of new Set(list.map((r) => String(r.channex_channel_id)))) {
    const c = await getChannelCached(ch);
    for (const rp of c.data?.attributes?.rate_plans ?? []) mapped.add(String(rp.settings?.listing_id));
  }
  const { data: pending, error } = await d.from("channex_raw_records")
    .select("property_id, payload").eq("entity_type", "sync:full_connect_pending")
    .in("property_id", list.map((r) => r.property_id));
  if (error) throw new Error("Não foi possível conferir as ativações pendentes.");
  const pendingIds = new Set((pending ?? []).filter((p: any) => p.payload?.pending === true).map((p: any) => p.property_id));
  return list.filter((r) => !mapped.has(String(r.airbnb_listing_id)) || pendingIds.has(r.property_id));
}

/** Cria a unidade própria na Channex (sem mapear e sem enviar nada ao Airbnb). Idempotente. */
async function ensureUnit(r: any): Promise<string> {
  if (r.channex_room_type_id && r.channex_rate_plan_id && r.channex_property_id) return r.channex_property_id;
  const d = await db();
  // Trava anti-duplicação: só uma chamada por imóvel cria a unidade (outras abas/usuários/retentativas esperam).
  const { data: fresh0 } = await d
    .from("property_listing_raw_data")
    .select("channex_property_id, channex_room_type_id, channex_rate_plan_id")
    .eq("property_id", r.property_id)
    .maybeSingle();
  if (fresh0?.channex_property_id && fresh0.channex_room_type_id && fresh0.channex_rate_plan_id) return fresh0.channex_property_id;
  if (!(await claimUnitLock(d, r.property_id))) throw new Error("Unidade em preparação.");
  try {
    return await createUnit(d, r);
  } catch (e) {
    await d.from("channex_unit_locks").delete().eq("property_id", r.property_id);
    throw e;
  }
}

const UNIT_LOCK_MS = 10 * 60_000;
async function claimUnitLock(d: any, propertyId: string): Promise<boolean> {
  const { error } = await d.from("channex_unit_locks").insert({ property_id: propertyId });
  if (!error) return true;
  const { data: cur } = await d.from("channex_unit_locks").select("locked_at").eq("property_id", propertyId).maybeSingle();
  if (!cur || Date.now() - new Date(cur.locked_at).getTime() < UNIT_LOCK_MS) return false;
  const { data: won } = await d
    .from("channex_unit_locks")
    .update({ locked_at: new Date().toISOString() })
    .eq("property_id", propertyId)
    .eq("locked_at", cur.locked_at)
    .select("property_id");
  return (won ?? []).length > 0;
}

async function createUnit(d: any, r: any): Promise<string> {
  const fallback = String(r.properties?.name ?? "Imóvel");
  const raw = String(r.listing_meta?.title ?? r.listing_meta?.name ?? fallback);
  // Mesma regra de nomes da sincronização: unidade exclusiva → propriedade = nome interno, quarto = título público.
  const { namingFor, listingTitle } = await import("@/lib/channex-entity-sync.server");
  const naming = namingFor(raw, true);
  const name = String(naming.property ?? fallback).slice(0, 200);
  const title = String(naming.property ? naming.room : listingTitle(raw) || fallback).slice(0, 200);
  const prop = await cx<{ data: { id: string } }>("/properties", {
    method: "POST",
    body: JSON.stringify({ property: { title: name, currency: "BRL", country: "BR", timezone: "America/Sao_Paulo", property_type: "apartment" } }),
  });
  const rt = await cx<{ data: { id: string } }>("/room_types", {
    method: "POST",
    body: JSON.stringify({ room_type: { property_id: prop.data.id, title, count_of_rooms: 1, occ_adults: 2, occ_children: 0, occ_infants: 0, default_occupancy: 2 } }),
  });
  const rp = await cx<{ data: { id: string } }>("/rate_plans", {
    method: "POST",
    body: JSON.stringify({ rate_plan: { title, property_id: prop.data.id, room_type_id: rt.data.id, currency: "BRL", sell_mode: "per_room", rate_mode: "manual", options: [{ occupancy: 2, is_primary: true, rate: 0 }] } }),
  });
  const { addUnitToChannel, grantPriceLabsAccess } = await import("@/lib/channex-twins.server");
  if (await addUnitToChannel(String(r.channex_channel_id), prop.data.id)) await refreshChannel(String(r.channex_channel_id)).catch(() => null);
  await grantPriceLabsAccess(prop.data.id).catch((e) => console.error("[full-connect] pricing key", e));
  // Unidade nova nasce com o app Messages: sem ele as mensagens do Airbnb nunca chegam (o cron também autocura).
  const { syncMessagesApp } = await import("@/lib/channex-messages-app.server");
  await syncMessagesApp([prop.data.id], true).catch((e) => console.error("[full-connect] messages app", e));
  const { error } = await d
    .from("property_listing_raw_data")
    .update({ channex_property_id: prop.data.id, channex_room_type_id: rt.data.id, channex_rate_plan_id: rp.data.id })
    .eq("property_id", r.property_id);
  if (error) throw new Error(error.message);
  // Calendário real + tarifa base já na criação, para a ferramenta de preços sincronizar de primeira.
  await seedUnitCalendar(r.property_id).catch((e) => console.error("[full-connect] seed", e));
  return prop.data.id;
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Noites fechadas no calendário REAL do Airbnb (reservas + bloqueios manuais), lidas do iCal oficial. */
export async function airbnbClosedNights(icalUrl: string | null | undefined): Promise<Set<string> | null> {
  const url = String(icalUrl ?? "").trim();
  if (!url) return null;
  const { isAllowedIcalUrl } = await import("@/lib/airbnb-ical-url");
  if (!isAllowedIcalUrl(url)) return null;
  const res = await fetch(url, { headers: { Accept: "text/calendar" } });
  if (!res.ok) throw new Error(`iCal ${res.status}`);
  const text = (await res.text()).replace(/\r?\n[ \t]/g, "");
  const nights = new Set<string>();
  for (const ev of text.split("BEGIN:VEVENT").slice(1)) {
    const s = /DTSTART[^:]*:(\d{8})/.exec(ev)?.[1];
    const e = /DTEND[^:]*:(\d{8})/.exec(ev)?.[1];
    if (!s || !e) continue;
    const f = (x: string) => `${x.slice(0, 4)}-${x.slice(4, 6)}-${x.slice(6, 8)}`;
    const end = f(e);
    for (let d = new Date(`${f(s)}T00:00:00Z`); isoDay(d) < end; d = new Date(d.getTime() + 86_400_000)) nights.add(isoDay(d));
  }
  return nights;
}

export const SEED_BASE_RATE = 100;

/** Janela de reservas configurada NO ANÚNCIO (max_days_notice), lida ao vivo do canal. `strict`: canal ilegível lança em vez de presumir. */
export async function listingWindowDays(channelId: string | null | undefined, listingId: string | null | undefined, fallback = 270, strict = false): Promise<number> {
  if (!channelId || !listingId) return fallback;
  const c = await getChannelCached(channelId).catch(() => null);
  if (strict && !c?.data) throw new Error("Falha ao ler a janela de reservas do anúncio.");
  const rp = (c?.data?.attributes?.rate_plans ?? []).find((x: any) => String(x.settings?.listing_id) === String(listingId));
  const n = Number(rp?.settings?.availability_rule?.max_days_notice);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 730) : fallback;
}

/**
 * Janela máxima de reservas do anúncio (`max_days_notice`, em dias), lida ao vivo do canal. Usada pelo calendário
 * de bloqueio para os anúncios GÊMEOS, que não têm linha própria em `property_listing_raw_data`. Ausente = `null`.
 */
export async function listingAvailabilityRule(
  channelId: string | null | undefined,
  listingId: string | null | undefined,
): Promise<{ maxDays: number | null }> {
  if (!channelId || !listingId) return { maxDays: null };
  const c = await getChannelCached(channelId).catch(() => null);
  const rp = (c?.data?.attributes?.rate_plans ?? []).find((x: any) => String(x.settings?.listing_id) === String(listingId));
  const rule = rp?.settings?.availability_rule ?? {};
  const num = (v: unknown) => (v != null && v !== "" && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null);
  return { maxDays: num(rule.max_days_notice) };
}

/**
 * Carga inicial da unidade ainda NÃO mapeada: espelha o calendário real do Airbnb (fechado = 0,
 * livre = 1 até a janela de reservas do anúncio) e, se a unidade ainda não tem nenhuma diária, uma tarifa base para a
 * ferramenta de preços ter ponto de partida. Seguro: sem mapeamento, nada chega ao Airbnb.
 * Falha fechada (26/12/2026): se o banco ou a janela do anúncio não puderem ser lidos, lança e nada é enviado; a
 * unidade nova segue fechada e `safeMapAirbnbListing` recalcula a disponibilidade antes de mapear.
 */
export async function seedUnitCalendar(propertyId: string, userId: string | null = null) {
  const d = await db();
  const { readOrThrow } = await import("@/lib/db-read-retry.server");
  const { isImportedWindowTail } = await import("@/lib/ical-window");
  const r = await readOrThrow<any>(
    () =>
      d
        .from("property_listing_raw_data")
        .select("channex_property_id, channex_room_type_id, channex_rate_plan_id, channex_channel_id, airbnb_listing_id, owner_id, properties(airbnb_ical_url)")
        .eq("property_id", propertyId)
        .maybeSingle(),
    "a conexão do anúncio",
  );
  if (!r?.channex_property_id || !r.channex_room_type_id || !r.channex_rate_plan_id) return { ok: false, reason: "no_unit" };
  // Sem iCal: a unidade ainda não está mapeada (nada chega ao Airbnb), então vale o que o ConciergeIA
  // já sabe (reservas confirmadas + bloqueios manuais importados). Com iCal, soma o calendário real.
  const closed = (await airbnbClosedNights((r as any).properties?.airbnb_ical_url)) ?? new Set<string>();
  const known = await readOrThrow<any[]>(
    () =>
      d
        .from("property_reservations")
        .select("checkin_date, checkout_date, status, source, raw_summary, created_at")
        .eq("property_id", propertyId)
        .in("status", ["confirmed", "blocked"])
        .gte("checkout_date", isoDay(new Date())),
    "bloqueios e reservas do imóvel",
  );
  for (const k of known ?? []) {
    if ((k.status === "blocked" && k.source !== "manual") || isImportedWindowTail(k)) continue;
    for (let x = new Date(`${k.checkin_date}T00:00:00Z`); isoDay(x) < k.checkout_date; x = new Date(x.getTime() + 86_400_000)) closed.add(isoDay(x));
  }
  const { applyCalendarChanges, flushAriOutbox } = await import("@/lib/channex-ari.server");
  const base = { propertyId: r.channex_property_id, roomTypeId: r.channex_room_type_id, ratePlanId: r.channex_rate_plan_id };
  const changes: any[] = [];
  const now = Date.now();
  // Horizonte = janela de reservas do próprio anúncio (não um número fixo).
  const windowDays = await listingWindowDays(r.channex_channel_id, r.airbnb_listing_id, 270, true);
  for (let i = 0; i <= Math.max(365, windowDays); i++) {
    const date = isoDay(new Date(now + i * 86_400_000));
    const availability = i > windowDays || closed.has(date) ? 0 : 1;
    const prev = changes[changes.length - 1];
    if (prev && prev.fields.availability === availability) prev.dateTo = date;
    else changes.push({ ...base, dateFrom: date, dateTo: date, fields: { availability } });
  }
  const start = isoDay(new Date(now));
  const end = isoDay(new Date(now + 29 * 86_400_000));
  const cur = await cx<{ data: Record<string, Record<string, { rate?: string | number }>> }>(
    `/restrictions?filter[property_id]=${r.channex_property_id}&filter[date][gte]=${start}&filter[date][lte]=${end}&filter[restrictions]=rate`,
  ).catch(() => null);
  const seedRate = !!cur && pricedDays(cur.data?.[r.channex_rate_plan_id]) === 0;
  if (seedRate) changes.push({ ...base, dateFrom: start, dateTo: isoDay(new Date(now + windowDays * 86_400_000)), fields: { rate: SEED_BASE_RATE } });
  await applyCalendarChanges(changes, userId, "full_connect_seed");
  const flushed = await flushAriOutbox();
  return { ok: flushed.batches.every((b: any) => b.ok), closedNights: closed.size, seedRate };
}

/**
 * Blindagem para qualquer vínculo (De → Para, importação, troca de imóvel): se a unidade própria
 * ainda NÃO está mapeada no Airbnb, garante a carga inicial (calendário real + tarifa base se não
 * houver diárias), para a ferramenta de preços nunca encontrar a unidade zerada. Mapeada → nada.
 */
export async function seedIfUnmapped(propertyId: string) {
  const d = await db();
  const { data: r } = await d
    .from("property_listing_raw_data")
    .select("airbnb_listing_id, channex_channel_id, channex_rate_plan_id")
    .eq("property_id", propertyId)
    .maybeSingle();
  if (!r?.channex_rate_plan_id || !r.airbnb_listing_id) return { ok: false, reason: "no_unit" };
  if (r.channex_channel_id) {
    const c = await getChannelCached(String(r.channex_channel_id));
    const mapped = (c.data?.attributes?.rate_plans ?? []).some(
      (rp: any) => String(rp.settings?.listing_id) === String(r.airbnb_listing_id),
    );
    if (mapped) return { ok: true, reason: "mapped" };
  }
  return seedUnitCalendar(propertyId);
}


/** Registra quem conduziu a importação/vínculo: só essa pessoa vê a janela "Finalize a ativação". */
export async function setFullConnectConductor(propertyId: string, userId: string) {
  const d = await db();
  await d.from("full_connect_conductors").upsert({ property_id: propertyId, user_id: userId });
}

export async function listPendingFullConnections(ownerId: string, userId?: string): Promise<PendingFullConnection[]> {
  if (!FULL_CONNECT_ACCOUNTS.has(ownerId)) return [];
  const out: PendingFullConnection[] = [];
  let rows = await unmappedRows(ownerId);
  if (userId && rows.length) {
    const d0 = await db();
    const { data: cs } = await d0.from("full_connect_conductors").select("property_id, user_id").in("property_id", rows.map((r: any) => r.property_id));
    const by = new Map(((cs ?? []) as any[]).map((c) => [c.property_id, c.user_id]));
    // Sem condutor registrado (vínculos antigos) → vale para quem tem acesso; com condutor → só ele.
    rows = rows.filter((r: any) => !by.has(r.property_id) || by.get(r.property_id) === userId);
  }
  const extra = new Map<string, Pick<PendingFullConnection, "ownerName" | "ownerPhone" | "ownerPhoneCountry" | "address">>();
  try {
    const d = await db();
    const ids = rows.map((r: any) => r.property_id).filter(Boolean);
    if (ids.length) {
      const { data: props } = await d.from("properties").select("id, owner_contact_id, address").in("id", ids);
      const oids = [...new Set(((props ?? []) as any[]).map((p) => p.owner_contact_id).filter(Boolean))];
      const { data: owners } = oids.length
        ? await d.from("property_owners").select("id, name, trade_name, phone, phone_country").in("id", oids)
        : { data: [] };
      const byId = new Map(((owners ?? []) as any[]).map((o) => [o.id, o]));
      for (const p of (props ?? []) as any[]) {
        const o = p.owner_contact_id ? byId.get(p.owner_contact_id) : undefined;
        extra.set(p.id, {
          ownerName: o ? String(o.trade_name || o.name || "") || null : null,
          ownerPhone: o?.phone ?? null,
          ownerPhoneCountry: o?.phone_country ?? null,
          address: p.address ?? null,
        });
      }
    }
  } catch (e) {
    console.error("[full-connect] extras", e);
  }
  for (const r of rows) {
    let unitCode: string | null = null;
    let error: string | null = null;
    try {
      unitCode = await ensureUnit(r);
    } catch (e) {
      console.error("[full-connect] unit", e);
      error = "Não foi possível preparar a unidade agora. Tente novamente em instantes.";
    }
    out.push({ propertyId: r.property_id, propertyName: r.properties?.name ?? "Imóvel", listingId: String(r.airbnb_listing_id), unitCode, error, ...(extra.get(r.property_id) ?? { ownerName: null, ownerPhone: null, ownerPhoneCountry: null }) });
  }
  return out;
}

/** Unidades Channex da conta (anúncios + gêmeos ativos). */
async function accountUnits(ownerId: string): Promise<string[]> {
  const d = await db();
  const { data: rows } = await d.from("property_listing_raw_data").select("property_id, channex_property_id").eq("owner_id", ownerId);
  const ids = new Set<string>();
  const propIds: string[] = [];
  for (const r of (rows ?? []) as any[]) {
    if (r.channex_property_id) ids.add(String(r.channex_property_id));
    if (r.property_id) propIds.push(r.property_id);
  }
  if (propIds.length) {
    const { data: twins } = await d.from("channex_twin_links").select("*").in("property_id", propIds).eq("status", "active");
    for (const t of (twins ?? []) as any[]) {
      for (const k of ["twin_channex_property_id", "channex_property_id", "primary_channex_property_id"]) if (t[k]) ids.add(String(t[k]));
    }
  }
  return [...ids];
}

/**
 * Chave de API COMPLETA da Channex, exclusiva da conta e restrita às unidades dela, aceita por
 * qualquer ferramenta de precificação integrada à Channex. Só a chave inteira é guardada
 * (tabela sem acesso pelo app) e é devolvida apenas ao usuário autorizado da conta.
 */
export async function ensureAccountPricingKey(ownerId: string): Promise<string | null> {
  if (!FULL_CONNECT_ACCOUNTS.has(ownerId)) return null;
  const d = await db();
  const units = await accountUnits(ownerId);
  if (!units.length) return null;
  const { data: row } = await d.from("channex_pricing_keys").select("channex_key_id, api_key").eq("owner_id", ownerId).maybeSingle();
  if (row) {
    const readKey = async () => (await cx<{ data: any }>(`/api_keys/${row.channex_key_id}`).catch(() => null))?.data?.attributes;
    const missing = (a: any) => units.some((u) => !(a?.property_policy?.properties ?? []).includes(u));
    const a = await readKey();
    if (a && !a.is_withdrawn) {
      if (missing(a)) {
        const { PRICING_KEYS_LOCK } = await import("@/lib/channex-twins.server");
        const { withAirbnbLock } = await import("@/lib/airbnb-lock.server");
        // Lida de novo dentro da trava: outra unidade pode ter entrado na lista enquanto esperava.
        await withAirbnbLock(PRICING_KEYS_LOCK, 20_000, async () => {
          const now = await readKey();
          if (!now || !missing(now)) return;
          await cx(`/api_keys/${row.channex_key_id}`, {
            method: "PUT",
            body: JSON.stringify({ api_key: { property_policy: { mode: "selected", properties: [...new Set([...(now.property_policy?.properties ?? []), ...units])] } } }),
          });
        });
      }
      return row.api_key;
    }
  }
  const created = await cx<{ data: { id: string; attributes: { key: string } } }>("/api_keys", {
    method: "POST",
    body: JSON.stringify({
      api_key: { title: `Precificação ConciergeIA ${ownerId.slice(0, 8)}`, property_policy: { mode: "selected", properties: units }, network_policy: { mode: "allow_all" } },
    }),
  });
  const key = created.data.attributes.key;
  const { error } = await d
    .from("channex_pricing_keys")
    .upsert({ owner_id: ownerId, channex_key_id: created.data.id, api_key: key, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  return key;
}

/** Dias com diária > 0 nos próximos 30 dias da unidade. */
export function pricedDays(days: Record<string, { rate?: string | number }> | undefined) {
  return Object.values(days ?? {}).filter((x) => Number(x?.rate ?? 0) > 0).length;
}

/** Dias com diária vinda da ferramenta de preços (ignora a tarifa base interna de carga inicial). */
export function toolPricedDays(days: Record<string, { rate?: string | number }> | undefined) {
  return Object.values(days ?? {}).filter((x) => {
    const r = Number(x?.rate ?? 0);
    return r > 0 && r !== SEED_BASE_RATE;
  }).length;
}

type DayRestriction = { rate?: string | number; min_stay_arrival?: string | number | null };
type RestrictionDays = Record<string, Record<string, DayRestriction>>;

/** Diária publicada pela ferramenta de preços: nem zerada, nem a tarifa-semente da carga inicial. */
function isToolRate(v: unknown) {
  const r = Number(v ?? 0);
  return Number.isFinite(r) && r > 0 && r !== SEED_BASE_RATE;
}

export const SAME_DAY_HEAL_SOURCE = "full_connect_same_day_heal";

/**
 * NOITE DE HOJE (15/12/2026, caso Magda): a ferramenta de preços só precifica de amanhã em diante, então a
 * noite de hoje ficava com a tarifa-semente e era mapeada ABERTA a R$ 100 no Airbnb. Regra: a noite de hoje
 * nunca vai ao Airbnb com a semente; ela herda a diária e a estadia mínima de amanhã. Pura, testada.
 *  - `ok`: hoje já tem diária da ferramenta;
 *  - `heal`: hoje está na semente/zerado e amanhã tem diária da ferramenta (herda);
 *  - `blocked`: nem amanhã tem diária da ferramenta: não mapeia.
 */
export function sameDaySeedDecision(
  today: DayRestriction | undefined,
  tomorrow: DayRestriction | undefined,
): { kind: "ok" } | { kind: "blocked" } | { kind: "heal"; rate: number; minStay: number | null } {
  if (isToolRate(today?.rate)) return { kind: "ok" };
  if (!isToolRate(tomorrow?.rate)) return { kind: "blocked" };
  const m = Number(tomorrow?.min_stay_arrival);
  return { kind: "heal", rate: Number(tomorrow?.rate), minStay: Number.isFinite(m) && m >= 1 ? m : null };
}

const plusDays = (isoDate: string, n: number) => isoDay(new Date(Date.parse(`${isoDate}T00:00:00Z`) + n * 86_400_000));

export function pricingProgress(days: Record<string, DayRestriction> | undefined, start: string, required = 30): PricingProgress {
  let priced = 0;
  let firstMissing: string | null = null;
  for (let i = 0; i < required; i++) {
    const date = plusDays(start, i);
    if (isToolRate(days?.[date]?.rate)) priced++;
    else firstMissing ??= date;
  }
  return { priced, required, firstMissing };
}

/**
 * Garante que a noite de hoje (fuso do imóvel) não está com a tarifa-semente na Channex. Envia pela fila ARI
 * oficial e só devolve `true` depois de RELER a Channex e ver a diária nova: sem confirmação, quem chama não mapeia.
 */
export async function healSameDaySeed(
  ids: { propertyId: string; roomTypeId: string; ratePlanId: string },
  userId: string | null,
  today: string,
): Promise<{ ok: boolean; healed: boolean }> {
  const tomorrow = plusDays(today, 1);
  const read = () =>
    cx<{ data: RestrictionDays }>(
      `/restrictions?filter[property_id]=${ids.propertyId}&filter[date][gte]=${today}&filter[date][lte]=${tomorrow}&filter[restrictions]=rate,min_stay_arrival`,
    ).catch(() => null);
  const first = await read();
  if (!first) return { ok: false, healed: false };
  const days = first.data?.[ids.ratePlanId] ?? {};
  const decision = sameDaySeedDecision(days[today], days[tomorrow]);
  if (decision.kind === "ok") return { ok: true, healed: false };
  if (decision.kind === "blocked") return { ok: false, healed: false };
  const { applyCalendarChanges, flushAriOutbox } = await import("@/lib/channex-ari.server");
  await applyCalendarChanges(
    [{ ...ids, dateFrom: today, dateTo: today, fields: { rate: decision.rate, min_stay: decision.minStay } }],
    userId,
    SAME_DAY_HEAL_SOURCE,
  );
  const flushed = await flushAriOutbox();
  if (!flushed.batches.every((b) => b.kind !== "restrictions" || b.ok)) return { ok: false, healed: false };
  for (let attempt = 0; attempt < 5; attempt++) {
    const again = await read();
    const confirmed = again?.data?.[ids.ratePlanId]?.[today];
    if (Number(confirmed?.rate) === decision.rate && (decision.minStay == null || Number(confirmed?.min_stay_arrival) === decision.minStay)) return { ok: true, healed: true };
    await new Promise((r) => setTimeout(r, 1000));
  }
  return { ok: false, healed: false };
}

export async function confirmFullConnection(ownerId: string, propertyId: string, userId: string) {
  if (!FULL_CONNECT_ACCOUNTS.has(ownerId)) throw new Error("Recurso indisponível para esta conta.");
  const r = (await unmappedRows(ownerId)).find((x) => x.property_id === propertyId);
  if (!r) return { ok: true as const, already: true };
  await ensureUnit(r);
  const d = await db();
  const { data: fresh } = await d
    .from("property_listing_raw_data")
    .select("channex_property_id, channex_room_type_id, channex_rate_plan_id")
    .eq("property_id", propertyId)
    .single();
  // Datas no fuso do imóvel (em UTC o dia vira às 21h e a noite de hoje ficava fora de qualquer conferência).
  const { safeMapAirbnbListing, todayLocalIso } = await import("@/lib/channex-mapping.server");
  const today = todayLocalIso();
  // A ferramenta de preços precifica de amanhã em diante: os 30 dias exigidos contam a partir de amanhã.
  const start = plusDays(today, 1);
  const end = plusDays(today, 30);
  const res = await cx<{ data: Record<string, Record<string, { rate?: string | number }>> }>(
    `/restrictions?filter[property_id]=${fresh.channex_property_id}&filter[date][gte]=${start}&filter[date][lte]=${end}&filter[restrictions]=rate`,
  ).catch(() => ({ data: {} as Record<string, Record<string, { rate?: string | number }>> }));
  const progress = pricingProgress(res.data?.[fresh.channex_rate_plan_id], start);
  if (progress.priced < progress.required) return { ok: false as const, reason: "no_rates" as const, progress };
  // Regra do anfitrião: preço só vai ao Airbnb depois de definido pela ferramenta de pricing.
  // Se sobrou QUALQUER dia futuro da janela ainda com a tarifa-semente, não mapeia (senão a
  // semente viraria preço real e sobrescreveria o original do calendário).
  const windowDays = await listingWindowDays(String(r.channex_channel_id), String(r.airbnb_listing_id));
  for (let from = 1; from <= windowDays; from += 180) {
    const a = plusDays(today, from);
    const b = plusDays(today, Math.min(from + 179, windowDays));
    const chunk = await cx<{ data: Record<string, Record<string, { rate?: string | number }>> }>(
      `/restrictions?filter[property_id]=${fresh.channex_property_id}&filter[date][gte]=${a}&filter[date][lte]=${b}&filter[restrictions]=rate`,
    ).catch(() => null);
    if (!chunk) return { ok: false as const, reason: "no_rates" as const };
    if (Object.values(chunk.data?.[fresh.channex_rate_plan_id] ?? {}).some((x) => Number(x?.rate ?? 0) === SEED_BASE_RATE)) {
      return { ok: false as const, reason: "no_rates" as const };
    }
  }
  // A noite de HOJE também nunca vai ao Airbnb com a tarifa-semente: herda a diária e a estadia mínima de amanhã,
  // e o mapeamento só acontece depois de a Channex confirmar a diária nova (caso Magda, 15/12/2026).
  const sameDay = await healSameDaySeed(
    { propertyId: fresh.channex_property_id, roomTypeId: fresh.channex_room_type_id, ratePlanId: fresh.channex_rate_plan_id },
    userId,
    today,
  );
  if (!sameDay.ok) return { ok: false as const, reason: "no_rates" as const };
  const { data: twins, error: twinError } = await d.from("channex_twin_links")
    .select("twin_channex_property_id, twin_room_type_id, twin_rate_plan_id")
    .eq("property_id", propertyId).eq("status", "active");
  if (twinError) throw new Error("Não foi possível conferir os anúncios gêmeos.");
  for (const twin of twins ?? []) {
    if (!twin.twin_channex_property_id || !twin.twin_room_type_id || !twin.twin_rate_plan_id) {
      return { ok: false as const, reason: "twin_no_rates" as const };
    }
    const healed = await healSameDaySeed({ propertyId: twin.twin_channex_property_id, roomTypeId: twin.twin_room_type_id, ratePlanId: twin.twin_rate_plan_id }, userId, today);
    if (!healed.ok) return { ok: false as const, reason: "twin_no_rates" as const };
  }
  // Persist BEFORE mapping: a disconnected browser/worker must never lose the pending alignment.
  const { setFullConnectPending } = await import("@/lib/channex-pricing-align.server");
  await setFullConnectPending(propertyId, true, "alignment_pending");
  await safeMapAirbnbListing(
    {
      channelId: String(r.channex_channel_id),
      listingId: String(r.airbnb_listing_id),
      channexPropertyId: fresh.channex_property_id,
      roomTypeId: fresh.channex_room_type_id,
      ratePlanId: fresh.channex_rate_plan_id,
      propertyId,
    },
    userId,
  );
  // The shared request path already retries network/429/5xx. Never announce success on a failed result.
  const { syncListingBasePriceToMinRate, alignmentSucceeded } = await import("@/lib/channex-pricing-align.server");
  const alignment = await syncListingBasePriceToMinRate(propertyId, { force: true, source: "full_connect" });
  if (!alignmentSucceeded(alignment)) return { ok: false as const, reason: "alignment_pending" as const };
  // Imóvel sincronizado por completo: scrap público integral (dados + capa), custo zero.
  const { scrapePublicListingForProperty } = await import("@/lib/channex-listing.server");
  await scrapePublicListingForProperty(propertyId).catch((e) => console.error("[full-connect] scrap", e));
  return { ok: true as const, already: false };
}

/** Diárias que a ferramenta de preços publicou para uma acomodação, por dia (só leitura, para a tela da jornada). */
export async function readPropertyRates(propertyId: string, start: string, end: string): Promise<Record<string, number> | null> {
  const d = await db();
  const { data: r } = await d
    .from("property_listing_raw_data")
    .select("channex_property_id, channex_rate_plan_id")
    .eq("property_id", propertyId)
    .maybeSingle();
  if (!r?.channex_property_id || !r.channex_rate_plan_id) return null;
  const cur = await cx<{ data: RestrictionDays }>(
    `/restrictions?filter[property_id]=${r.channex_property_id}&filter[date][gte]=${start}&filter[date][lte]=${end}&filter[restrictions]=rate`,
  ).catch(() => null);
  if (!cur) return null;
  const days = cur.data?.[r.channex_rate_plan_id] ?? {};
  const out: Record<string, number> = {};
  for (const [date, v] of Object.entries(days)) if (isToolRate(v?.rate)) out[date] = Number(v.rate);
  return out;
}

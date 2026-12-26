/**
 * Mapeamento seguro de anúncios Airbnb na Channex.
 *
 * Um Room Type novo nasce com disponibilidade 0; mapear nesse estado faz o
 * Airbnb bloquear o calendário inteiro. Por isso, ANTES de mapear, abrimos
 * 1 vaga/dia por 365 dias (via outbox ARI, respeitando o limitador) e só
 * mapeamos depois que a Channex confirmou. Reservas reais continuam
 * bloqueando suas datas no Airbnb normalmente.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { applyCalendarChanges, flushAriOutbox } from "@/lib/channex-ari.server";
import { getChannelCached, refreshChannel } from "@/lib/channex-channel-cache.server";
import { isImportedWindowTail } from "@/lib/ical-window";
import { readOrThrow } from "@/lib/db-read-retry.server";
import { scheduleAvailabilityResync } from "@/lib/availability-resync.server";

const CHANNEX_BASE = "https://app.channex.io/api/v1";

export type SafeMapTarget = {
  channelId: string;
  listingId: string;
  channexPropertyId: string;
  roomTypeId: string;
  ratePlanId: string;
  /** Imóvel no ConciergeIA (bloqueios e reservas locais também fecham datas). */
  propertyId?: string;
  /**
   * Anúncio gêmeo (mesma casa física) com unidade própria na Channex. As
   * reservas dele também fecham as datas deste anúncio, e vice-versa: cada
   * anúncio aparece sozinho no PriceLabs e os calendários travam juntos.
   */
  sibling?: { channexPropertyId: string; roomTypeId: string };
  /**
   * O banco prova que este anúncio JÁ esteve mapeado no canal: `raw_settings.listing_id` (só chega pela leitura do
   * anúncio mapeado) ou par gêmeo já sincronizado depois de ligado. Ausente = sem prova, ex.: conexão em andamento.
   */
  knownMapped?: boolean;
};

const AIRBNB_SIGMA = "9f7f35ab-3b40-4b84-8483-693122d9604b";
const AIRBNB_CLAYTON = "24c871d9-d6fd-46f5-944d-a38b8a4df189";

/** Monta os dois lados de um par de anúncios gêmeos, cada um apontando para o outro. */
function twinPair(
  a: Omit<SafeMapTarget, "sibling">,
  b: Omit<SafeMapTarget, "sibling" | "channelId" | "propertyId" | "knownMapped">,
): SafeMapTarget[] {
  return [
    { ...a, sibling: { channexPropertyId: b.channexPropertyId, roomTypeId: b.roomTypeId } },
    { ...b, channelId: a.channelId, propertyId: a.propertyId, ...(a.knownMapped ? { knownMapped: true } : {}), sibling: { channexPropertyId: a.channexPropertyId, roomTypeId: a.roomTypeId } },
  ];
}

/** Anúncios liberados no piloto com seus IDs na Channex. */
export const PILOT_MAPPINGS: SafeMapTarget[] = [
  // Casa Charmosa ↔ Belíssima Casa
  ...twinPair(
    { channelId: AIRBNB_SIGMA, listingId: "1081915824812637088", channexPropertyId: "c1add170-eaed-42b8-bb12-dc2f3adcf9e3", roomTypeId: "763011b4-1941-4fa3-978a-641c8d0df782", ratePlanId: "164f4b12-c67c-4da9-aebc-ae093689b2e3", propertyId: "9a94ad7f-c259-4a66-aedf-c4e87c449d5c" },
    { listingId: "901415199481975174", channexPropertyId: "8509820d-fae1-4d88-a369-394a253abcb7", roomTypeId: "02c33006-7489-4987-a2f2-ff983295afc1", ratePlanId: "4d3bb035-f830-46b6-a087-52b2c228ae8e" },
  ),
  // Studio 101 ↔ Apartamento 101
  ...twinPair(
    { channelId: AIRBNB_CLAYTON, listingId: "1668247859065922881", channexPropertyId: "032fb0bc-9d2d-450f-9d9a-cf8da9b9ad60", roomTypeId: "f5911861-2f36-473a-943d-8c31598c22f6", ratePlanId: "d2275f4e-10fb-4b0a-9978-02fb2b6acf3a", propertyId: "3b1addff-85e6-488b-b019-bb0168df904c" },
    { listingId: "1792880398875841438", channexPropertyId: "0f4b07b8-b971-41c5-95c9-ccd151681a7f", roomTypeId: "96c805a1-11d5-4fe3-8f6c-30d0a7f88993", ratePlanId: "2612faa9-fedc-43de-a1eb-196465530666" },
  ),
  // Studio 102 ↔ Apartamento 102
  ...twinPair(
    { channelId: AIRBNB_CLAYTON, listingId: "1668250046816777608", channexPropertyId: "a9110e74-d7b2-4d72-8b9a-a38f7014f2dc", roomTypeId: "4151bb96-1bbc-4f75-b54a-e745408a00e1", ratePlanId: "232fc17c-2c39-4f55-8bde-861a78ae503b", propertyId: "4fe68806-2384-4cb5-9565-e3315eb4c4da" },
    { listingId: "1792882876333057974", channexPropertyId: "2016585c-1483-4015-9eca-bc1b9ae70499", roomTypeId: "643cd524-2b80-43cd-96ca-c1129ca64105", ratePlanId: "db8a76c4-40cf-4da9-8206-0eba3469d1db" },
  ),
  // Studio 103 ↔ Studio 103 Ponte da Amizade
  ...twinPair(
    { channelId: AIRBNB_CLAYTON, listingId: "1668251215421954022", channexPropertyId: "b94a9b9a-899f-438b-a0a2-3e2e84d31017", roomTypeId: "82acb151-c3b5-4b78-bcff-362ed42ac86b", ratePlanId: "75ba04db-e687-4fc8-9c5a-7dd43415b3ff", propertyId: "cc6fd3c8-dcb2-495c-83ff-936dd50f5f4f" },
    { listingId: "1792868987771365608", channexPropertyId: "6818915e-bd4a-4690-98a7-b9cbb6ff60e2", roomTypeId: "66fff8fa-20c8-49fb-89ca-77d7937ef051", ratePlanId: "8cef06d7-999c-43c3-9498-8a6b054869a9" },
  ),
];

/**
 * Pares gêmeos cadastrados pelo sistema (`channex_twin_links`), de qualquer cliente. O canal é o que o anúncio principal
 * tem AGORA (os dois vivem na mesma conta do Airbnb): o gravado no par pode ser de outra conta, e ali a janela dos dois
 * anúncios nunca é encontrada, o que os impediria de reabrir datas para sempre (caso real de 26/12/2026).
 */
export async function loadTwinMappings(): Promise<SafeMapTarget[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const data = await readOrThrow<any[]>(() => (supabaseAdmin as any).from("channex_twin_links").select("*").eq("status", "active"), "os anúncios gêmeos");
  if (!data?.length) return [];
  const primaries = await readOrThrow<any[]>(
    () => (supabaseAdmin as any).from("property_listing_raw_data").select("airbnb_listing_id, channex_channel_id").in("airbnb_listing_id", data.map((r) => r.primary_listing_id)),
    "a conta dos anúncios gêmeos",
  );
  const channelOf = new Map<string, string>();
  for (const r of primaries ?? []) if (r.channex_channel_id) channelOf.set(String(r.airbnb_listing_id), String(r.channex_channel_id));
  const out: SafeMapTarget[] = [];
  for (const r of (data ?? []) as any[]) {
    out.push(
      ...twinPair(
        { channelId: channelOf.get(String(r.primary_listing_id)) ?? r.channel_id, listingId: r.primary_listing_id, channexPropertyId: r.primary_channex_property_id, roomTypeId: r.primary_room_type_id, ratePlanId: r.primary_rate_plan_id, propertyId: r.property_id ?? undefined, ...(r.last_sync_at ? { knownMapped: true } : {}) },
        { listingId: r.twin_listing_id, channexPropertyId: r.twin_channex_property_id, roomTypeId: r.twin_room_type_id, ratePlanId: r.twin_rate_plan_id },
      ),
    );
  }
  return out;
}

/**
 * Anúncios individuais (não gêmeos) importados por qualquer cliente, vindos de `property_listing_raw_data`.
 * Só entram os ATIVOS (não pausados, imóvel não arquivado, com sala/tarifa na Channex) de contas em
 * Modo Full: no Leve a ConciergeIA só lê — enviar disponibilidade ali apagaria bloqueios feitos no Airbnb.
 */
export async function loadActiveListingsTargets(): Promise<SafeMapTarget[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as any;
  const full = await readOrThrow<any[]>(() => admin.from("channex_account_settings").select("owner_id").eq("operation_mode", "full"), "as contas conectadas");
  const owners = ((full ?? []) as Array<{ owner_id: string }>).map((r) => r.owner_id);
  if (!owners.length) return [];
  const data = await readOrThrow<any[]>(
    () =>
      admin
        .from("property_listing_raw_data")
        .select("property_id, airbnb_listing_id, channex_channel_id, channex_property_id, channex_room_type_id, channex_rate_plan_id, mapped_listing_id:raw_settings->>listing_id, properties!inner(archived_at)")
        .in("owner_id", owners)
        .is("sync_paused_at", null)
        .is("properties.archived_at", null)
        .not("airbnb_listing_id", "is", null)
        .not("channex_channel_id", "is", null)
        .not("channex_property_id", "is", null)
        .not("channex_room_type_id", "is", null)
        .not("channex_rate_plan_id", "is", null),
    "os anúncios ativos",
  );
  return ((data ?? []) as any[]).map((r) => ({
    channelId: String(r.channex_channel_id),
    listingId: String(r.airbnb_listing_id),
    channexPropertyId: String(r.channex_property_id),
    roomTypeId: String(r.channex_room_type_id),
    ratePlanId: String(r.channex_rate_plan_id),
    propertyId: String(r.property_id),
    ...(String(r.mapped_listing_id ?? "") === String(r.airbnb_listing_id) ? { knownMapped: true } : {}),
  }));
}

/**
 * Todos os anúncios a sincronizar: gêmeos ativos + anúncios individuais ativos do banco +
 * mapeamentos fixos do piloto (só como reserva, para o banco vazio). Sem duplicar por `listingId`.
 * Falha de leitura LANÇA (26/12/2026): sem a lista de gêmeos, o anúncio principal era recalculado sozinho e as
 * noites reservadas pelo gêmeo saíam como livres.
 */
export async function allSyncTargets(): Promise<SafeMapTarget[]> {
  const twins = await loadTwinMappings();
  const listings = await loadActiveListingsTargets();
  const out: SafeMapTarget[] = [];
  const seen = new Set<string>();
  for (const t of [...twins, ...listings, ...PILOT_MAPPINGS]) {
    if (seen.has(t.listingId)) continue;
    seen.add(t.listingId);
    out.push(t);
  }
  return out;
}

/** Sincroniza só os dois lados de um par (carga inicial ao unir anúncios). */
export async function syncTwinPair(twinListingId: string, userId: string | null = null) {
  const all = await loadTwinMappings();
  const twin = all.find((t) => t.listingId === twinListingId);
  if (!twin) throw new Error("Par de anúncios não encontrado.");
  const pair = all.filter((t) => t === twin || t.roomTypeId === twin.sibling?.roomTypeId);
  const results: Array<{ ok: boolean }> = [];
  for (const t of pair) results.push(await syncRealAvailability(t, userId, 270, false));
  const flushed = await flushAriOutbox();
  return { results, ok: results.every((r) => r.ok) && flushed.batches.every((b) => b.ok) };
}

async function call(method: string, path: string, body?: unknown): Promise<any> {
  const key = process.env["CHANNEX_API_KEY"] ?? process.env["CHANNEX_STAGING_API_KEY"];
  if (!key) throw new Error("Conexão com o Airbnb não configurada.");
  const res = await fetch(`${CHANNEX_BASE}${path}`, {
    method,
    headers: { "user-api-key": key, Accept: "application/json", "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`Channex ${res.status} em ${path}`);
  return json;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
/** "Hoje" no fuso do imóvel (Brasil): em UTC o dia vira às 21h e a noite de hoje sumia do envio. */
export function todayLocalIso(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
}

/**
 * Ativa o canal na Channex e confirma relendo o estado (até 3 tentativas). Nunca engole falha:
 * canal inativo represa preços/disponibilidade, então lança erro claro para o usuário.
 */
export async function ensureChannelActive(channelId: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const ch = await call("GET", `/channels/${channelId}`).catch(() => null);
    if (ch?.data?.attributes?.is_active === true) return;
    await call("POST", `/channels/${channelId}/activate`).catch(() => null);
    await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
  }
  const final = await call("GET", `/channels/${channelId}`).catch(() => null);
  if (final?.data?.attributes?.is_active === true) return;
  throw new Error(
    "Motivo: a conexão da conta do Airbnb não pôde ser ligada, então os preços não chegariam ao Airbnb.\n\nO que fazer: aguarde alguns minutos e toque em \"Já conectei todos\" de novo. Se persistir, reconecte a conta do Airbnb em Contas Conectadas.",
  );
}

/** Garante calendário REAL aberto e só então mapeia. Idempotente. */
export async function safeMapAirbnbListing(t: SafeMapTarget, userId: string | null) {
  const channel = { data: await refreshChannel(t.channelId) };
  const mapped = (channel?.data?.attributes?.rate_plans ?? []).some(
    (r: any) => String(r.settings?.listing_id) === t.listingId,
  );
  // Já mapeado: só realinha a disponibilidade real (nunca abre datas reservadas).
  if (mapped) {
    const sync = await syncRealAvailability(t, userId);
    return { listingId: t.listingId, status: "already_mapped" as const, sync };
  }

  // 1) Disponibilidade REAL antes de mapear: reservas = 0, livres = 1.
  const pre = await syncRealAvailability(t, userId);
  if (!pre.ok) throw new Error("A conexão com o Airbnb não confirmou o calendário; a vinculação foi cancelada para não bloquear o Airbnb.");

  // 2) Mapeia e carrega reservas futuras.
  await call("POST", `/channels/${t.channelId}/mappings`, { mapping: { rate_plan_id: t.ratePlanId, settings: { listing_id: t.listingId } } });
  await call("POST", `/channels/${t.channelId}/execute/load_future_reservations`, { listing_id: t.listingId }).catch(() => null);
  // Canal recém-conectado nasce inativo na Channex e represa preços/disponibilidade: ativa e CONFIRMA.
  await ensureChannelActive(t.channelId);

  await refreshChannel(t.channelId).catch(() => null);
  // 3) Recalcula com a janela exata do anfitrião e as reservas recém-importadas.
  const sync = await syncRealAvailability(t, userId);
  // 4) Publica o anúncio no Airbnb (idempotente) para preços/disponibilidade não ficarem represados.
  await publishListing(t.channelId, t.listingId);
  return { listingId: t.listingId, status: "mapped" as const, sync };
}

/** Publica o anúncio no canal (idempotente, até 3 tentativas). Falha não desfaz o mapeamento já seguro. */
export async function publishListing(channelId: string, listingId: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const ok = await call("POST", `/channels/${channelId}/execute/publish`, { listing_id: listingId })
      .then(() => true)
      .catch(() => false);
    if (ok) return true;
    await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
  }
  console.warn("[channex] publish falhou", channelId, listingId);
  return false;
}

/** Noites ocupadas por reservas ativas de uma unidade na Channex (paginado). */
async function channexBookingNights(t: { channexPropertyId: string; roomTypeId: string }, nights: Set<string>) {
  for (let page = 1; page <= 50; page++) {
    const res = await call("GET", `/bookings?filter[property_id]=${t.channexPropertyId}&pagination[page]=${page}&pagination[limit]=100`);
    const rows = (res?.data ?? []) as any[];
    for (const b of rows) {
      const a = b?.attributes ?? {};
      if (String(a.status ?? "").toLowerCase() === "cancelled") continue;
      const rooms = (a.rooms ?? []) as any[];
      const own = rooms.length === 0 || rooms.some((r) => !r.room_type_id || r.room_type_id === t.roomTypeId);
      if (!own || !a.arrival_date || !a.departure_date) continue;
      for (let d = new Date(`${a.arrival_date}T00:00:00Z`); iso(d) < a.departure_date; d = new Date(d.getTime() + 86_400_000)) nights.add(iso(d));
    }
    if (rows.length < 100) break;
  }
}

/**
 * VELOCIDADE DO BLOQUEIO (17/10/2026): a lista de reservas da Channex de uma unidade era baixada de novo para
 * cada anúncio do par (principal e gêmeo leem as MESMAS duas unidades) e uma unidade por vez. `NightsCache`
 * guarda a busca de cada unidade durante UM envio, e as unidades/anúncios rodam em paralelo.
 */
export type NightsCache = Map<string, Promise<Set<string>>>;
function unitNights(u: { channexPropertyId: string; roomTypeId: string }, cache?: NightsCache): Promise<Set<string>> {
  const key = `${u.channexPropertyId}:${u.roomTypeId}`;
  const hit = cache?.get(key);
  if (hit) return hit;
  const p = (async () => {
    const set = new Set<string>();
    await channexBookingNights(u, set);
    return set;
  })();
  cache?.set(key, p);
  return p;
}

/** Noites com reserva ativa NA CHANNEX para o imóvel (anúncio principal + gêmeo). Usado na trava do bloqueio manual. */
export async function channexBookedNights(propertyId: string): Promise<Set<string>> {
  const nights = new Set<string>();
  const cache: NightsCache = new Map();
  const all = await allSyncTargets();
  const units = all
    .filter((x) => x.propertyId === propertyId)
    .flatMap((t) => [{ channexPropertyId: t.channexPropertyId, roomTypeId: t.roomTypeId }, ...(t.sibling ? [t.sibling] : [])]);
  for (const set of await Promise.all(units.map((u) => unitNights(u, cache)))) for (const n of set) nights.add(n);
  return nights;
}

/**
 * Noites ocupadas: reservas deste anúncio, do gêmeo e do imóvel no ConciergeIA. `localFailure` preenchido = o banco não
 * respondeu e faltam bloqueios e reservas locais: as noites devolvidas servem para FECHAR, nunca para concluir que o
 * resto está livre. Falha ao ler as reservas da plataforma lança.
 */
async function activeBookingNights(t: SafeMapTarget, cache?: NightsCache): Promise<{ nights: Set<string>; localFailure: string | null }> {
  const nights = new Set<string>();
  const units = [{ channexPropertyId: t.channexPropertyId, roomTypeId: t.roomTypeId }, ...(t.sibling ? [t.sibling] : [])];
  for (const set of await Promise.all(units.map((u) => unitNights(u, cache)))) for (const n of set) nights.add(n);
  // Bloqueios manuais e reservas registradas no ConciergeIA também fecham a data.
  if (t.propertyId) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const today = todayLocalIso();
    const propertyId = t.propertyId;
    let data: any[] | null;
    try {
      data = await readOrThrow<any[]>(
        () =>
          supabaseAdmin
            .from("property_reservations")
            .select("checkin_date, checkout_date, status, source, raw_summary, created_at")
            .eq("property_id", propertyId)
            .gte("checkout_date", today),
        "bloqueios e reservas do imóvel",
      );
    } catch (e) {
      return { nights, localFailure: e instanceof Error ? e.message : String(e) };
    }
    for (const r of data ?? []) {
      const status = String(r.status ?? "").toLowerCase();
      if (status.includes("cancel")) continue;
      if (!r.checkin_date || !r.checkout_date) continue;
      // Histórico do Airbnb (source 'airbnb', antigo iCal): "Not available" (blocked) nunca conta —
      // espelhava o calendário controlado pela Channex. RESERVAS confirmadas de hóspede continuam
      // fechando a data: são estadias reais já registradas.
      if (String(r.source) === "airbnb" && status !== "confirmed") continue;
      // Bloqueio que passa do fim da janela fecha as noites de dentro dela (antes era ignorado inteiro). O "fora da
      // janela" importado do calendário do Airbnb não é bloqueio de ninguém e nunca fecha data.
      if (isImportedWindowTail(r)) continue;
      for (let d = new Date(`${r.checkin_date}T00:00:00Z`); iso(d) < r.checkout_date; d = new Date(d.getTime() + 86_400_000)) nights.add(iso(d));
    }
  }
  return { nights, localFailure: null };
}

/**
 * Exporta a disponibilidade REAL do anúncio para a Channex (que o PriceLabs lê):
 * noite reservada = 0, noite livre dentro da janela do anfitrião = 1, além dela = 0.
 * Só o delta entra na outbox ARI (limitador 20/min). Preços não são tocados.
 *
 * FALHA FECHADA (26/12/2026): sem os bloqueios locais ou sem a janela do anúncio, só saem as noites que SABIDAMENTE
 * fecham (reservadas, ou além de uma janela conhecida); nenhuma data é aberta. O resultado é `ok: false` e a nova
 * tentativa fica agendada (`availability-resync.server.ts`). A janela tem três casos quando o canal responde:
 *  - anúncio presente sem `max_days_notice`: legítimo, vale `fallbackWindow`;
 *  - anúncio ausente sem prova de mapeamento (`knownMapped`): conexão em andamento, vale `fallbackWindow`;
 *  - anúncio ausente que o banco sabe mapeado: leitura incompleta (relida uma vez direto da plataforma), só fecha.
 */
export async function syncRealAvailability(t: SafeMapTarget, userId: string | null, fallbackWindow = 270, flush = true, cache?: NightsCache) {
  const retryTarget = { channexPropertyId: t.channexPropertyId };
  try {
    const r = await computeAndSendAvailability(t, userId, fallbackWindow, flush, cache);
    if (r.incomplete) await scheduleAvailabilityResync(retryTarget, r.incomplete);
    return r;
  } catch (e) {
    await scheduleAvailabilityResync(retryTarget, e instanceof Error ? e.message : String(e));
    throw e;
  }
}

async function computeAndSendAvailability(t: SafeMapTarget, userId: string | null, fallbackWindow: number, flush: boolean, cache?: NightsCache) {
  const planIn = (data: any) => (data?.attributes?.rate_plans ?? []).find((r: any) => String(r.settings?.listing_id) === t.listingId);
  const ch = await getChannelCached(t.channelId).catch(() => null);
  let rp = planIn(ch?.data);
  // Mapeado e ausente da cópia guardada: confere direto na plataforma antes de tratar como leitura incompleta.
  if (ch?.data && !rp && t.knownMapped) rp = planIn(await refreshChannel(t.channelId).catch(() => null));
  const windowKnown = !!ch?.data && (!!rp || !t.knownMapped);
  const notice = Number(rp?.settings?.availability_rule?.max_days_notice);
  const windowDays = Number.isFinite(notice) && notice > 0 ? notice : fallbackWindow;
  const { nights, localFailure } = await activeBookingNights(t, cache);
  const incomplete = localFailure ?? (windowKnown ? null : "Falha ao ler a janela de reservas do anúncio.");

  const from = new Date(`${todayLocalIso()}T00:00:00Z`);
  const merged: Parameters<typeof applyCalendarChanges>[0] = [];
  for (let i = 0; i <= 365; i++) {
    const date = iso(new Date(from.getTime() + i * 86_400_000));
    const closed = nights.has(date) || (windowKnown && i > windowDays);
    if (incomplete && !closed) continue;
    const availability = closed ? 0 : 1;
    const prev = merged[merged.length - 1];
    // Datas puladas (leitura incompleta) nunca podem entrar no intervalo de uma vizinha.
    const adjacent = prev && Date.parse(date) - Date.parse(prev.dateTo) === 86_400_000;
    if (prev && adjacent && prev.fields.availability === availability) prev.dateTo = date;
    else merged.push({ propertyId: t.channexPropertyId, roomTypeId: t.roomTypeId, ratePlanId: t.ratePlanId, dateFrom: date, dateTo: date, fields: { availability } });
  }
  await applyCalendarChanges(merged, userId, "real_availability");
  if (!flush) return { ok: !incomplete, bookedNights: nights.size, windowDays, incomplete };
  const flushed = await flushAriOutbox();
  const avail = flushed.batches.find((b) => b.kind === "availability");
  return { ok: !incomplete && (!avail || avail.ok), bookedNights: nights.size, windowDays, incomplete };
}

/**
 * Realinha a disponibilidade real (após reservas novas/canceladas). Com `channexPropertyId`,
 * recalcula só o anúncio afetado e seus gêmeos (rápido, não estoura o limitador); sem, todos.
 */
export async function syncPilotAvailability(userId: string | null = null, channexPropertyId?: string | null) {
  const out: unknown[] = [];
  let targets: SafeMapTarget[];
  try {
    targets = await allSyncTargets();
  } catch (e) {
    await scheduleAvailabilityResync({ channexPropertyId }, e instanceof Error ? e.message : String(e));
    throw e;
  }
  if (channexPropertyId) {
    const hit = targets.filter((t) => t.channexPropertyId === channexPropertyId || t.sibling?.channexPropertyId === channexPropertyId);
    const props = new Set(hit.map((t) => t.propertyId).filter(Boolean));
    targets = targets.filter((t) => hit.includes(t) || (t.propertyId && props.has(t.propertyId)));
  }
  for (const t of targets) out.push(await syncRealAvailability(t, userId, 270, false).catch((e) => ({ ok: false, error: String(e) })));
  await flushAriOutbox().catch((e) => console.error("[channex] flush disponibilidade", e));
  return out;
}

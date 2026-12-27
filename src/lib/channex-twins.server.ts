/**
 * Anúncios gêmeos: dois anúncios do Airbnb da mesma casa física, cada um com
 * unidade própria na Channex (o PriceLabs lista os dois) e calendários
 * travados juntos pelo ConciergeIA a partir de `channex_twin_links`.
 */
import { LockNotAcquiredError, withAirbnbLock } from "@/lib/airbnb-lock.server";
import { channexFetch } from "@/lib/channex-call-log.server";
import { getChannelCached, refreshChannel } from "@/lib/channex-channel-cache.server";
const B = "https://app.channex.io/api/v1";

function headers() {
  const key = process.env["CHANNEX_API_KEY"] ?? process.env["CHANNEX_STAGING_API_KEY"];
  if (!key) throw new Error("Conexão com o Airbnb não configurada.");
  return { "user-api-key": key, "Content-Type": "application/json", Accept: "application/json" };
}

async function cx<T = any>(path: string, init?: RequestInit): Promise<T> {
  const res = await channexFetch(`${B}${path}`, { ...init, headers: headers() });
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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type ListingRow = {
  channelId: string;
  channelTitle: string;
  listingId: string;
  title: string;
  mappingId: string;
  ratePlanId: string;
  roomTypeId: string | null;
  propertyId: string | null;
};

/** Lista todos os anúncios Airbnb mapeados, com o Room Type que cada um consome. */
export async function listAirbnbListings(): Promise<ListingRow[]> {
  const chans = await cx<{ data: any[] }>("/channels?pagination[limit]=100");
  const out: ListingRow[] = [];
  for (const c of chans.data ?? []) {
    if (c.attributes?.channel !== "AirBNB") continue;
    const [full, listings] = await Promise.all([
      getChannelCached(String(c.id)),
      cx<{ data: any }>(`/channels/${c.id}/action/listings`).catch(() => null),
    ]);
    const titles = new Map<string, string>(
      ((listings?.data?.listing_id_dictionary?.values ?? []) as any[]).map((l) => [String(l.id), String(l.title ?? l.id)]),
    );
    for (const m of full.data.attributes.rate_plans ?? []) {
      const rp = await cx<{ data: any }>(`/rate_plans/${m.rate_plan_id}`).catch(() => null);
      const listingId = String(m.settings?.listing_id ?? "");
      out.push({
        channelId: c.id,
        channelTitle: String(c.attributes?.title ?? ""),
        listingId,
        title: titles.get(listingId) ?? listingId,
        mappingId: m.id,
        ratePlanId: m.rate_plan_id,
        roomTypeId: rp?.data?.relationships?.room_type?.data?.id ?? null,
        propertyId: rp?.data?.relationships?.property?.data?.id ?? null,
      });
    }
  }
  return out;
}

const publicTitle = (raw: string) => (raw.includes(" · ") ? raw.slice(raw.lastIndexOf(" · ") + 3) : raw).trim();

/** Espera por outra inclusão em andamento na mesma lista. */
const LIST_WAIT_MS = 60_000;
export const PRICING_KEYS_LOCK = "chaves-de-preco";

/**
 * Inclui a unidade na lista da conta do Airbnb. A lista é lida e regravada inteira: duas unidades criadas juntas se
 * apagariam uma à outra, então a leitura e a gravação ficam dentro da mesma trava. Devolve se a lista mudou.
 */
export async function addUnitToChannel(channelId: string, channexPropertyId: string): Promise<boolean> {
  return withAirbnbLock(`canal:${channelId}`, LIST_WAIT_MS, async () => {
    const props: string[] | undefined = (await cx<{ data: any }>(`/channels/${channelId}`))?.data?.attributes?.properties;
    // Resposta sem a lista não é lista vazia: gravar assim tiraria da conta todas as outras unidades.
    if (!Array.isArray(props)) throw new Error("Não foi possível ler as unidades desta conta do Airbnb. Nada foi alterado.");
    if (props.includes(channexPropertyId)) return false;
    await cx(`/channels/${channelId}`, { method: "PUT", body: JSON.stringify({ channel: { properties: [...props, channexPropertyId] } }) });
    return true;
  });
}

/** Inclui a propriedade em todas as chaves ativas do PriceLabs restritas por propriedade. */
export async function grantPriceLabsAccess(channexPropertyId: string) {
  await withAirbnbLock(PRICING_KEYS_LOCK, LIST_WAIT_MS, () => grantPriceLabsAccessNow(channexPropertyId));
}

async function grantPriceLabsAccessNow(channexPropertyId: string) {
  const keys = await cx<{ data: any[] }>("/api_keys?pagination[limit]=100").catch(() => ({ data: [] as any[] }));
  for (const k of keys.data ?? []) {
    const a = k.attributes ?? {};
    if (a.is_withdrawn || !/pricelabs/i.test(String(a.title ?? ""))) continue;
    const pol = a.property_policy ?? {};
    if (pol.mode !== "selected") continue;
    const props: string[] = pol.properties ?? [];
    if (props.includes(channexPropertyId)) continue;
    await cx(`/api_keys/${k.id}`, {
      method: "PUT",
      body: JSON.stringify({ api_key: { property_policy: { mode: "selected", properties: [...props, channexPropertyId] } } }),
    });
  }
}

/**
 * Une dois anúncios da mesma casa física mantendo CADA UM com unidade própria
 * na Channex (assim o PriceLabs lista os dois). O par é gravado em
 * `channex_twin_links`; o calendário dos dois passa a ser a soma das reservas
 * de ambos, enviado já na união e a cada reserva recebida.
 *
 * O par nasce ativo, para as datas já saírem travadas, mas só `last_sync_at` diz que a religação terminou. Par ativo
 * sem `last_sync_at` parou no meio: unir de novo retoma de onde parou, e o cron também (`resumeTwinLinks`).
 */
export async function linkTwinListing(input: { channelId: string; primaryListingId: string; twinListingId: string; userId?: string | null }) {
  if (input.primaryListingId === input.twinListingId) throw new Error("Escolha dois anúncios diferentes.");
  return withAirbnbLock(twinLock(input.twinListingId), 0, () => linkTwinUnlocked(input));
}

const twinLock = (twinListingId: string) => `gemeo:${twinListingId}`;

/**
 * Anúncios ligados à conta AGORA (nunca da cópia de até 10 min). Os dois gêmeos vivem na mesma conta: sem o principal
 * nela, a conta está errada ou velha, e nada pode ser criado nem alterado.
 */
async function livePlansWithPrimary(channelId: string, primaryListingId: string): Promise<any[]> {
  const plans = (await refreshChannel(channelId))?.attributes?.rate_plans;
  // Resposta sem a lista não prova que o anúncio está desligado.
  if (!Array.isArray(plans)) throw new Error("Não foi possível ler esta conta do Airbnb. Tente de novo em 1 minuto.");
  if (!plans.some((m: any) => String(m.settings?.listing_id) === primaryListingId)) {
    throw new Error("O anúncio principal não aparece ligado nesta conta do Airbnb, então nada foi alterado. Confira a conta em Contas Conectadas.");
  }
  return plans;
}

async function linkTwinUnlocked(input: { channelId: string; primaryListingId: string; twinListingId: string; userId?: string | null }) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const { data: existing, error: readError } = await db.from("channex_twin_links").select("*").eq("twin_listing_id", input.twinListingId).maybeSingle();
  if (readError) throw new Error("Não foi possível conferir se os anúncios já estão unidos. Nada foi alterado.");
  if (existing?.status === "active") {
    if (existing.last_sync_at) return { alreadyLinked: true };
    await finishTwinLink(db, existing, input.userId ?? null, true);
    return { alreadyLinked: false, twinPropertyId: String(existing.twin_channex_property_id) };
  }

  // A leitura ao vivo também renova a cópia que a lista usa. Sem ela, a unidade nova nasceria antes da recusa.
  await livePlansWithPrimary(input.channelId, input.primaryListingId);
  const rows = (await listAirbnbListings()).filter((r) => r.channelId === input.channelId);
  const primary = rows.find((r) => r.listingId === input.primaryListingId);
  const twin = rows.find((r) => r.listingId === input.twinListingId);
  if (!primary?.roomTypeId || !primary.propertyId) throw new Error("Anúncio principal não encontrado na conexão com o Airbnb.");
  if (!twin?.propertyId) throw new Error("Anúncio gêmeo não encontrado na conexão com o Airbnb.");
  const twinTitle = publicTitle(twin.title) || twin.listingId;

  // Imóvel do ConciergeIA (dono do par) pelo anúncio principal.
  const { data: raw } = await db.from("property_listing_raw_data").select("property_id").eq("airbnb_listing_id", input.primaryListingId).maybeSingle();
  const propertyId: string | null = raw?.property_id ?? null;
  let ownerId: string | null = null;
  if (propertyId) ownerId = (await db.from("properties").select("owner_id").eq("id", propertyId).maybeSingle()).data?.owner_id ?? null;

  // 1) Unidade própria do gêmeo: reaproveita se ele já tem propriedade só dele.
  let unit: { propertyId: string; roomTypeId: string; ratePlanId: string };
  const sharedWithPrimary = twin.propertyId === primary.propertyId;
  const twinRts = sharedWithPrimary ? [] : ((await cx<{ data: any[] }>(`/room_types?filter[property_id]=${twin.propertyId}`)).data ?? []);
  if (!sharedWithPrimary && twinRts.length === 1 && twin.roomTypeId === twinRts[0].id) {
    unit = { propertyId: twin.propertyId, roomTypeId: twin.roomTypeId!, ratePlanId: twin.ratePlanId };
  } else {
    const base = (await cx<{ data: any }>(`/properties/${primary.propertyId}`)).data;
    const ba = base?.attributes ?? {};
    const groupId = base?.relationships?.groups?.data?.[0]?.id ?? base?.relationships?.group?.data?.id;
    const prop = await cx<{ data: { id: string } }>("/properties", {
      method: "POST",
      body: JSON.stringify({
        property: {
          title: `${String(ba.title ?? "").trim()} - ${twinTitle}`.slice(0, 250),
          currency: ba.currency ?? "BRL", country: ba.country ?? "BR", city: ba.city, address: ba.address,
          zip_code: ba.zip_code, timezone: ba.timezone ?? "America/Sao_Paulo", property_type: "apartment",
          latitude: ba.latitude, longitude: ba.longitude, ...(groupId ? { group_id: groupId } : {}),
        },
      }),
    });
    const oldRt = twin.roomTypeId ? (await cx<{ data: any }>(`/room_types/${twin.roomTypeId}`).catch(() => null))?.data?.attributes : null;
    const occ = Number(oldRt?.default_occupancy ?? oldRt?.occ_adults ?? 2) || 2;
    const rt = await cx<{ data: { id: string } }>("/room_types", {
      method: "POST",
      body: JSON.stringify({ room_type: { property_id: prop.data.id, title: twinTitle, count_of_rooms: 1, occ_adults: occ, occ_children: 0, occ_infants: 0, default_occupancy: occ } }),
    });
    const oldRp = (await cx<{ data: any }>(`/rate_plans/${twin.ratePlanId}`).catch(() => null))?.data?.attributes;
    // A Channex lê número inteiro como CENTAVOS e texto decimal como reais: copiar "360.00" como número 360 criou a
    // unidade do gêmeo com tarifa padrão de R$ 3,60 (17/12/2026, alertas diários `price_too_low`). Sempre texto.
    const oldRate = Number(oldRp?.options?.[0]?.rate ?? 0);
    const rate = Number.isFinite(oldRate) && oldRate > 0 ? oldRate.toFixed(2) : "0.00";
    const rp = await cx<{ data: { id: string } }>("/rate_plans", {
      method: "POST",
      body: JSON.stringify({ rate_plan: { title: twinTitle, property_id: prop.data.id, room_type_id: rt.data.id, currency: ba.currency ?? "BRL", sell_mode: "per_room", rate_mode: "manual", options: [{ occupancy: occ, is_primary: true, rate }] } }),
    });
    unit = { propertyId: prop.data.id, roomTypeId: rt.data.id, ratePlanId: rp.data.id };
    // Liga a nova propriedade ao canal do Airbnb.
    await addUnitToChannel(input.channelId, unit.propertyId);
  }

  // 2) PriceLabs passa a enxergar a unidade nova.
  await grantPriceLabsAccess(unit.propertyId).catch((e) => console.error("[twins] pricelabs", e));
  await grantPriceLabsAccess(primary.propertyId).catch(() => undefined);

  // 3) Grava o par e já envia o calendário unido (antes de religar o anúncio).
  const row = {
    owner_id: ownerId, property_id: propertyId, channel_id: input.channelId,
    primary_listing_id: primary.listingId, primary_title: publicTitle(primary.title),
    primary_channex_property_id: primary.propertyId, primary_room_type_id: primary.roomTypeId, primary_rate_plan_id: primary.ratePlanId,
    twin_listing_id: twin.listingId, twin_title: twinTitle,
    twin_channex_property_id: unit.propertyId, twin_room_type_id: unit.roomTypeId, twin_rate_plan_id: unit.ratePlanId,
    status: "active", last_sync_at: null, last_error: null, created_by: input.userId ?? null, updated_at: new Date().toISOString(),
  };
  const { error } = await db.from("channex_twin_links").upsert(row, { onConflict: "twin_listing_id" });
  if (error) throw new Error(error.message);
  await finishTwinLink(db, row, input.userId ?? null, true);
  return { alreadyLinked: false, twinPropertyId: unit.propertyId };
}

type TwinLinkRow = {
  channel_id: string;
  primary_listing_id: string;
  primary_channex_property_id: string;
  twin_listing_id: string;
  twin_channex_property_id: string;
  twin_rate_plan_id: string;
  last_error?: string | null;
  updated_at: string;
};

/**
 * Marca gravada ANTES de recriar o vínculo: só quem foi religado aqui precisa ser publicado. Sem ela, retomar um par
 * que já estava na unidade certa publicaria no Airbnb um anúncio que o anfitrião deixou oculto.
 */
const PUBLISH_PENDING = "Falta publicar o anúncio gêmeo no Airbnb. Tente de novo em 1 minuto.";

const CALENDAR_PENDING = "Os anúncios foram unidos, mas o calendário ainda não foi confirmado. O sistema continua tentando sozinho.";

/** Pausa que a plataforma exige entre remover e recriar o vínculo do anúncio. */
const REMAP_PAUSE_MS = 40_000;

/**
 * Termina a religação de um par já gravado, a partir do que está no canal AGORA. Cada passo pode ser repetido.
 * `wait`: espera as pausas aqui mesmo (a pessoa está na tela). Sem ele (cron), dá um passo e a rodada seguinte
 * continua. Devolve se terminou. Em falha, grava o motivo no par e lança.
 */
async function finishTwinLink(db: any, link: TwinLinkRow, userId: string | null, wait: boolean): Promise<boolean> {
  const mark = async (fields: Record<string, unknown>) => {
    const { error } = await db.from("channex_twin_links").update({ updated_at: new Date().toISOString(), ...fields }).eq("twin_listing_id", link.twin_listing_id);
    if (error) throw new Error("A união dos anúncios não pôde ser registrada. Tente de novo em 1 minuto.");
  };
  const { publishListing, syncTwinPair } = await import("@/lib/channex-mapping.server");
  let publishPending = link.last_error === PUBLISH_PENDING;
  try {
    // A conta que vale é a atual do anúncio principal (os dois vivem na mesma); a gravada no par pode ter ficado velha.
    const { data: raw, error: rawError } = await db.from("property_listing_raw_data").select("channex_channel_id, sync_paused_at").eq("airbnb_listing_id", link.primary_listing_id).maybeSingle();
    if (rawError) throw new Error("Não foi possível conferir a conta do Airbnb destes anúncios. Tente de novo em 1 minuto.");
    const channelId = String(raw?.channex_channel_id ?? link.channel_id);
    if (channelId !== link.channel_id) await mark({ channel_id: channelId, updated_at: link.updated_at });
    const channel = `/channels/${channelId}`;
    // Vale antes de QUALQUER passo, publicar inclusive.
    const plans = await livePlansWithPrimary(channelId, link.primary_listing_id);
    const mapped = plans.find((m: any) => String(m.settings?.listing_id) === link.twin_listing_id);
    if (mapped?.rate_plan_id !== link.twin_rate_plan_id) {
      // O calendário unido precisa estar na unidade nova ANTES de o anúncio passar a obedecer a ela.
      if (!(await syncTwinPair(link.twin_listing_id, userId)).ok) {
        throw new Error("A conexão com o Airbnb não confirmou o calendário; o anúncio gêmeo não foi religado. Tente de novo em 1 minuto.");
      }
      if (mapped) {
        await cx(`${channel}/mappings/${mapped.id}`, { method: "DELETE" });
        await mark({ last_error: "O anúncio gêmeo está sendo religado." });
        if (!wait) return false;
        await sleep(REMAP_PAUSE_MS);
      } else if (Date.now() - Date.parse(link.updated_at) < REMAP_PAUSE_MS) {
        if (!wait) return false;
        await sleep(REMAP_PAUSE_MS);
      }
      await mark({ last_error: PUBLISH_PENDING });
      publishPending = true;
      await cx(`${channel}/mappings`, {
        method: "POST",
        body: JSON.stringify({ mapping: { rate_plan_id: link.twin_rate_plan_id, settings: { listing_id: link.twin_listing_id } } }),
      });
      await refreshChannel(channelId).catch(() => null);
      if (!wait) return false;
      await sleep(10_000);
    }
    if (publishPending) {
      if (!(await publishListing(channelId, link.twin_listing_id))) throw new Error(PUBLISH_PENDING);
      // Publicado: daqui em diante só falta o calendário, e a retomada não publica de novo.
      publishPending = false;
      await mark({ last_error: CALENDAR_PENDING });
    }
    // Só o calendário unido confirmado, com o anúncio já publicado, termina a união.
    const post = await syncTwinPair(link.twin_listing_id, userId).catch(() => ({ ok: false }));
    if (!post.ok) throw new Error(CALENDAR_PENDING);
    // O app Messages segue o anúncio ativo (não a chave da IA): o gêmeo de um anúncio ativo nasce com o chat ligado.
    if (!raw?.sync_paused_at) {
      const { syncMessagesApp } = await import("@/lib/channex-messages-app.server");
      await syncMessagesApp([link.twin_channex_property_id, link.primary_channex_property_id], true).catch((e) => console.error("[twins] messages app", e));
    }
    await mark({ last_sync_at: new Date().toISOString(), last_error: null });
  } catch (e) {
    await mark({ last_error: publishPending ? PUBLISH_PENDING : (e instanceof Error ? e.message : String(e)).slice(0, 300) }).catch(() => undefined);
    throw e;
  }
  return true;
}

/** Uma religação interrompida deixa o anúncio gêmeo desligado: depois deste tempo parado o cron assume. */
const RESUME_AFTER_MS = 2 * 60_000;
/** Sem terminar neste tempo, a equipe é avisada (no máximo uma vez por dia). */
const RESUME_ALERT_MS = 30 * 60_000;

/** Retoma UMA religação parada no meio por rodada (cron de 1 minuto). Nunca lança. */
export async function resumeTwinLinks(now = Date.now()): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const { data, error } = await db
    .from("channex_twin_links")
    .select("*")
    .eq("status", "active")
    .is("last_sync_at", null)
    .lt("updated_at", new Date(now - RESUME_AFTER_MS).toISOString())
    .order("updated_at", { ascending: true })
    .limit(1);
  if (error) return console.error("[twins] retomada não consultada", error.message);
  const link = data?.[0];
  if (!link) return;
  try {
    await withAirbnbLock(twinLock(link.twin_listing_id), 0, () => finishTwinLink(db, link, null, false));
  } catch (e) {
    if (e instanceof LockNotAcquiredError) return;
    console.error("[twins] retomada", link.twin_listing_id, e);
    if (now - Date.parse(link.created_at) < RESUME_ALERT_MS) return;
    const { alertStuckSend } = await import("@/lib/ari-alert.server");
    await alertStuckSend(
      db,
      {
        key: `gemeo:${link.twin_listing_id}`,
        since: Date.parse(link.created_at),
        propertyId: link.property_id,
        channexPropertyId: link.twin_channex_property_id,
        description: "A união de dois anúncios parou no meio e o anúncio gêmeo pode estar desligado do sistema. O sistema continua tentando.",
        reason: e instanceof Error ? e.message : String(e),
      },
      now,
    );
  }
}

/** Pares unidos pelo sistema (para a tela de integrações). */
export async function listTwinLinks(ownerId?: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  let q = (supabaseAdmin as any)
    .from("channex_twin_links")
    .select("twin_listing_id, primary_listing_id, primary_title, twin_title, status, last_sync_at, last_error")
    .eq("status", "active");
  if (ownerId) q = q.eq("owner_id", ownerId);
  const { data } = await q.order("created_at");
  return (data ?? []) as Array<{ twin_listing_id: string; primary_listing_id: string; primary_title: string | null; twin_title: string | null; status: string; last_sync_at: string | null; last_error: string | null }>;
}

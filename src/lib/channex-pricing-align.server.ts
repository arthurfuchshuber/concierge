/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * PREÇO BÁSICO DO AIRBNB = MENOR DIÁRIA DA FERRAMENTA DE PREÇOS (Fase 39, 11/12/2026).
 *
 * O Airbnb recusa diárias abaixo do Preço Básico do anúncio (`default_daily_price`) com o erro `price_too_low`.
 * Nos anúncios mapeados de contas em Modo Full, o Preço Básico acompanha, nos dois sentidos, a menor diária
 * futura que a ferramenta de preços publicou na Channex:
 *  - para baixo: uma diária com desconto ou um piso menor não é recusada;
 *  - para cima: um piso maior (alta temporada, reajuste) não deixa o anúncio com um Preço Básico defasado.
 *
 * A Channex não expõe o "preço mínimo" configurado DENTRO da ferramenta de preços; o que ela tem são as diárias
 * que a ferramenta efetivamente publicou. A menor delas é exatamente o valor contra o qual o Airbnb confere.
 *
 * Invariantes preservadas:
 *  - a tarifa-semente da carga inicial (`SEED_BASE_RATE`) e diárias <= 0 nunca entram no cálculo;
 *  - diárias fora da faixa de sanidade (50 a 50.000) são descartadas; sem diária válida, nada é enviado;
 *  - a trava de `listing-writeback.server.ts` (preço manual nunca vai ao Airbnb) continua valendo: este é o
 *    ÚNICO caminho que escreve `pricing_settings`, e ele só copia um valor que já veio da ferramenta de preços;
 *  - nunca lança para o chamador: falha vira `{ updated: false, reason }` + `console.warn`.
 */
import { LockBusyError, withAirbnbLock } from "@/lib/airbnb-lock.server";
import { SEED_BASE_RATE } from "@/lib/channex-full-connect.server";

const B = "https://app.channex.io/api/v1";

export const MIN_SANE_RATE = 50;
export const MAX_SANE_RATE = 50_000;
/** Intervalo mínimo entre conferências disparadas pelo webhook ARI (rajadas de lotes da ferramenta de preços). */
export const ARI_ALIGN_MIN_INTERVAL_MS = 10 * 60_000;
/** Intervalo mínimo entre autocuras disparadas por `price_too_low` (o Airbnb manda um erro por lote recusado). */
export const RATE_ERROR_ALIGN_MIN_INTERVAL_MS = 5 * 60_000;

export type AlignResult = { updated: boolean; newPrice?: number; oldPrice?: number; reason?: string; twinFailures?: string[] };
export function alignmentSucceeded(result: AlignResult): boolean {
  return (result.updated || result.reason === "already_aligned") && !result.twinFailures?.length;
}

/** Durable activation gate shared by onboarding and the existing webhook/cron recovery paths. */
export async function setFullConnectPending(propertyId: string, pending: boolean, reason: string | null) {
  const { saveRawRecords } = await import("@/lib/channex-raw.server");
  const saved = await saveRawRecords([{ entity_type: "sync:full_connect_pending", channex_id: propertyId, property_id: propertyId, payload: { pending, reason }, source: "full_connect" }]);
  if (saved !== 1) throw new Error("Não foi possível registrar o estado da ativação.");
}
export type AlignOptions = {
  /** Envia mesmo se o Preço Básico já for igual (onboarding e autocura de `price_too_low`). */
  force?: boolean;
  /** Pula a conferência se outra rodou para o mesmo imóvel há menos que isso (ms). 0/ausente = sem trava. */
  minIntervalMs?: number;
  /** Quem disparou (vai para o registro `channex_writeback_log`). */
  source?: string;
};

type Days = Record<string, { rate?: string | number } | undefined>;

/**
 * Menor diária válida (pura): ignora a tarifa-semente, valores <= 0, não numéricos e fora da faixa de sanidade.
 * Sem nenhuma diária válida ⇒ `null`.
 */
export function minPublishedRate(days: Days | undefined | null): number | null {
  let min = Infinity;
  for (const d of Object.values(days ?? {})) {
    const r = Number(d?.rate ?? 0);
    if (!Number.isFinite(r) || r <= 0 || r === SEED_BASE_RATE) continue;
    if (r < MIN_SANE_RATE || r > MAX_SANE_RATE) continue;
    if (r < min) min = r;
  }
  return Number.isFinite(min) ? min : null;
}

async function db(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

async function cxGet<T = any>(path: string): Promise<T | null> {
  const key = process.env["CHANNEX_API_KEY"] ?? process.env["CHANNEX_STAGING_API_KEY"];
  if (!key) return null;
  const res = await fetch(`${B}${path}`, { signal: AbortSignal.timeout(15_000), headers: { "user-api-key": key, Accept: "application/json" } });
  if (!res.ok) throw new Error(`Channex ${res.status} em ${path.split("?")[0]}`);
  const text = await res.text();
  try {
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    /* silent — non-JSON Channex body is treated as no data */
    return null;
  }
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Diárias futuras do rate plan (amanhã até o fim da janela do anúncio), em blocos de 180 dias. */
async function futureRates(channexPropertyId: string, ratePlanId: string, windowDays: number): Promise<Days | null> {
  const out: Days = {};
  const now = Date.now();
  // A noite de hoje fica de fora: a ferramenta de preços para de precificar o dia corrente após o check-in
  // (mesma regra de `confirmFullConnection`).
  for (let from = 1; from <= windowDays; from += 180) {
    const a = isoDay(now + from * 86_400_000);
    const b = isoDay(now + Math.min(from + 179, windowDays) * 86_400_000);
    const chunk = await cxGet<{ data?: Record<string, Days> }>(
      `/restrictions?filter[property_id]=${encodeURIComponent(channexPropertyId)}&filter[date][gte]=${a}&filter[date][lte]=${b}&filter[restrictions]=rate`,
    );
    if (!chunk) return null;
    Object.assign(out, chunk.data?.[ratePlanId] ?? {});
  }
  return out;
}

/** Trava por imóvel guardada no banco (workers não guardam estado entre requisições). */
async function throttled(d: any, propertyId: string, minIntervalMs: number): Promise<boolean> {
  if (!minIntervalMs) return false;
  const { data } = await d
    .from("channex_raw_records")
    .select("last_synced_at")
    .eq("entity_type", "sync:base_price_align")
    .eq("channex_id", propertyId)
    .maybeSingle();
  const t = data?.last_synced_at ? Date.parse(String(data.last_synced_at)) : 0;
  return Date.now() - t < minIntervalMs;
}

async function markRun(propertyId: string, payload: Record<string, unknown>, source: string) {
  const { saveRawRecords } = await import("@/lib/channex-raw.server");
  await saveRawRecords([
    { entity_type: "sync:base_price_align", channex_id: propertyId, property_id: propertyId, payload: { at: new Date().toISOString(), ...payload }, source } as any,
  ]);
}

/**
 * Bloco de preços do anúncio lido AGORA do Airbnb (ação `listing_details` da Channex). Só vale com a lista de taxas
 * presente; erro, corpo vazio ou formato inesperado ⇒ `null` (quem chama não envia nada).
 */
async function freshListingPricing(channelId: string, listingId: string): Promise<Record<string, any> | null> {
  const json = await cxGet<any>(`/channels/${channelId}/action/listing_details?listing_id=${encodeURIComponent(listingId)}`).catch((e: unknown) => {
    /* silent — unreadable live listing blocks the pricing write instead of risking a fee wipe */
    console.warn("[pricing-align] listing_details", listingId, e instanceof Error ? e.message : String(e));
    return null;
  });
  const ps = json?.data?.listing?.pricing_settings;
  return ps && typeof ps === "object" && Array.isArray(ps.standard_fees) ? (ps as Record<string, any>) : null;
}

type AlignTarget = { propertyId: string; ownerId: string; channelId: string; listingId: string; channexPropertyId: string; ratePlanId: string };

/** Alinha UM anúncio mapeado (o principal ou um gêmeo) à menor diária futura do rate plan dele. */
async function alignTarget(d: any, t: AlignTarget, options: AlignOptions, source: string): Promise<AlignResult> {
  const { getChannelCached } = await import("@/lib/channex-channel-cache.server");
  const { propertyId, channelId } = t;
  const ch = await getChannelCached(channelId);
  const rp = (ch?.data?.attributes?.rate_plans ?? []).find((x: any) => String(x?.settings?.listing_id) === t.listingId);
  // Sem mapeamento o anúncio não está conectado no Airbnb: nada a alinhar (e mexer nele seria inútil).
  if (!rp?.id) return { updated: false, reason: "not_mapped" };
  if (String(rp.rate_plan_id ?? "") !== t.ratePlanId) {
    console.warn("[pricing-align] mapeamento divergente", propertyId, t.listingId);
    return { updated: false, reason: "mapping_mismatch" };
  }
  const current = rp.settings ?? {};
  const oldRaw = Number(current?.pricing_setting?.default_daily_price);
  const oldPrice = Number.isFinite(oldRaw) ? oldRaw : undefined;

  const maxDays = Number(current?.availability_rule?.max_days_notice);
  const windowDays = Number.isFinite(maxDays) && maxDays > 0 ? Math.min(maxDays, 730) : 270;
  const rates = await futureRates(t.channexPropertyId, t.ratePlanId, windowDays);
  await markRun(propertyId, { stage: "checked", listing: t.listingId }, source);
  if (!rates) return { updated: false, oldPrice, reason: "rates_unavailable" };
  const minRate = minPublishedRate(rates);
  if (minRate == null || !Number.isFinite(minRate) || minRate < MIN_SANE_RATE || minRate > MAX_SANE_RATE) {
    return { updated: false, oldPrice, reason: "invalid_min_rate" };
  }
  const newPrice = Math.round(minRate);
  // Autocura forçada (erro `price_too_low`, ativação): a tarifa padrão da unidade também sobe até a menor diária.
  if (options.force) await raiseRatePlanDefaultRate(d, t, newPrice, source);
  const fee = Number(current?.pricing_setting?.price_per_extra_person ?? 0);
  const currency = current?.pricing_setting?.currency ?? current?.pricing_setting?.listing_currency;
  const needsFeeRepair = currency === "BRL" && fee > 0 && fee < 29;
  if (newPrice === oldPrice && !options.force && !needsFeeRepair) return { updated: false, oldPrice, newPrice, reason: "already_aligned" };

  // Da leitura ao vivo à conferência, ninguém mais altera este imóvel: uma taxa editada no meio seria desfeita.
  try {
    return await withAirbnbLock(`anuncio:${propertyId}`, ALIGN_WAIT_MS, () => sendBasePrice(d, t, source, { current, mappingId: String(rp.id), oldPrice, newPrice, needsFeeRepair }));
  } catch (e) {
    if (!(e instanceof LockBusyError)) throw e;
    return { updated: false, oldPrice, newPrice, reason: "listing_busy" };
  }
}

/** O alinhamento roda dentro de um aviso ou rotina: espera pouco, porque a próxima rodada refaz. */
const ALIGN_WAIT_MS = 10_000;

async function sendBasePrice(
  d: any,
  t: AlignTarget,
  source: string,
  { current, mappingId, oldPrice, newPrice, needsFeeRepair }: { current: any; mappingId: string; oldPrice: number | undefined; newPrice: number; needsFeeRepair: boolean },
): Promise<AlignResult> {
  const { propertyId, channelId } = t;
  const { refreshChannel } = await import("@/lib/channex-channel-cache.server");
  // Mesmo formato do envio de anúncio (`buildWriteback`): o PUT leva o bloco de preços inteiro (moeda,
  // hóspedes incluídos, valor por hóspede extra, fim de semana) com SÓ o Preço Básico trocado.
  // O PUT substitui o bloco inteiro no Airbnb, então a base é a leitura AO VIVO do anúncio (a cópia da Channex não
  // enxerga o que foi editado direto no Airbnb). Sem essa leitura, com as taxas, nada é enviado (15/12/2026).
  const fresh = await freshListingPricing(channelId, t.listingId);
  if (!fresh) {
    console.warn("[pricing-align] leitura ao vivo do bloco de preços indisponível; nada enviado", propertyId, t.listingId);
    return { updated: false, oldPrice, newPrice, reason: "fresh_pricing_unavailable" };
  }
  const base = { ...current, pricing_setting: { ...(current?.pricing_setting ?? {}), ...fresh } };
  const { buildWriteback, preservedPricing } = await import("@/lib/listing-writeback");
  const keptFees = (preservedPricing(base.pricing_setting, base.booking_setting)["standard_fees"] ?? []) as Array<{ fee_type?: string; amount?: number }>;
  const built = buildWriteback({ channelId, mappingId, current: base, patch: { pricing: { default_daily_price: newPrice } } });
  const req = built.requests.find((r) => r.operation === "listing_pricing_settings");
  if (!req || built.errors.length) {
    console.warn("[pricing-align] bloco de preços inválido", propertyId, built.errors.join("; "));
    return { updated: false, oldPrice, newPrice, reason: "invalid_pricing_settings" };
  }
  const { channexRequest } = await import("@/lib/channex-ari.server");
  const res = await channexRequest({ operation: "listing_base_price_align", method: "PUT", path: req.path, body: req.body, timeoutMs: 15_000 });
  await d
    .from("channex_writeback_log")
    .insert({
      property_id: propertyId,
      owner_id: t.ownerId,
      user_id: null,
      source,
      operation: "listing_base_price_align",
      request: req.body,
      before: base.pricing_setting ?? null,
      after: req.merge.values,
      status: res.ok ? "sent" : "failed",
      http_status: res.status,
      response: res.json,
      error: res.error,
    } as never)
    .then(undefined, (e: unknown) => {
      /* silent — writeback log failure must not hide the Channex result */
      console.warn("[pricing-align] registro do envio", propertyId, e instanceof Error ? e.message : String(e));
    });
  if (!res.ok) {
    console.warn("[pricing-align] Channex recusou o Preço Básico", propertyId, res.status, res.error);
    return { updated: false, oldPrice, newPrice, reason: "channex_rejected" };
  }
  // Leitura seguinte do canal já vê o Preço Básico novo; o sync de entidades reflete em `raw_settings` e nos
  // fatos do imóvel (ele compara as configurações frescas do canal com as gravadas).
  await refreshChannel(channelId).catch((e: unknown) => {
    /* silent — the live listing below is what confirms the write */
    console.warn("[pricing-align] releitura do canal", channelId, e instanceof Error ? e.message : String(e));
  });
  // Quem confirma é o anúncio AO VIVO (27/12/2026, A11): a cópia do canal repete o que foi pedido, não o que o Airbnb guardou.
  const confirmed = await freshListingPricing(channelId, t.listingId);
  if (!confirmed || Number(confirmed.default_daily_price) !== newPrice || (needsFeeRepair && Number(confirmed.price_per_extra_person) !== 29)) {
    return { updated: false, oldPrice, newPrice, reason: "readback_pending" };
  }
  const feesAfter = Array.isArray(confirmed.standard_fees) ? (confirmed.standard_fees as Array<{ fee_type?: string; amount?: number }>) : [];
  const lost = keptFees.filter((f) => !feesAfter.some((x) => x.fee_type === f.fee_type && Number(x.amount) === Number(f.amount)));
  if (lost.length) {
    console.warn("[pricing-align] taxas do anúncio não confirmadas após o envio", propertyId, t.listingId, lost.map((f) => f.fee_type).join(","));
    return { updated: false, oldPrice, newPrice, reason: "fees_not_confirmed" };
  }
  await rememberLivePricing(d, propertyId, t.listingId, { ...fresh, ...confirmed });
  await markRun(propertyId, { stage: "updated", listing: t.listingId, oldPrice: oldPrice ?? null, newPrice }, source);
  return { updated: true, oldPrice, newPrice };
}

/**
 * TARIFA PADRÃO DA UNIDADE (17/12/2026, caso "Belíssima Casa"). As datas que a ferramenta de preços ainda não
 * precificou (a borda da janela, que anda um dia por dia) saem para o Airbnb com a tarifa padrão do rate plan da
 * Channex. Uma tarifa padrão residual abaixo da menor diária publicada (era R$ 3,60) é recusada todo dia com
 * `price_too_low`, mesmo com o Preço Básico já alinhado. Regra: só SOBE até a menor diária publicada; nunca baixa,
 * e tarifa padrão zerada (unidade nova, sem envio) fica como está.
 */
export function ratePlanDefaultNeedsRaise(defaultRate: unknown, minRate: number): boolean {
  const r = Number(defaultRate);
  return Number.isFinite(r) && r > 0 && Number.isFinite(minRate) && minRate >= MIN_SANE_RATE && minRate <= MAX_SANE_RATE && r < minRate;
}

export type DefaultRateResult = { raised: boolean; oldRate?: number; newRate?: number; reason?: string };

/** Sobe a tarifa padrão do rate plan quando ela está abaixo da menor diária publicada. Nunca lança. */
async function raiseRatePlanDefaultRate(d: any, t: AlignTarget, minRate: number, source: string): Promise<DefaultRateResult> {
  try {
    const rp = await cxGet<{ data?: { attributes?: { options?: Array<Record<string, any>> } } }>(`/rate_plans/${encodeURIComponent(t.ratePlanId)}`);
    const options = rp?.data?.attributes?.options;
    if (!Array.isArray(options) || options.length === 0) return { raised: false, reason: "rate_plan_unavailable" };
    const primary = options.find((o) => o?.["is_primary"] === true) ?? options[0];
    const oldRate = Number(primary?.["rate"]);
    if (!ratePlanDefaultNeedsRaise(oldRate, minRate)) return { raised: false, oldRate, reason: "default_ok" };
    const body = {
      rate_plan: {
        // A Channex lê número inteiro como CENTAVOS (330 vira R$ 3,30) e texto decimal como reais: sempre texto.
        options: options.map((o) => ({ occupancy: o["occupancy"], is_primary: o["is_primary"] === true, rate: o === primary ? minRate.toFixed(2) : String(o["rate"]) })),
      },
    };
    const { channexRequest } = await import("@/lib/channex-ari.server");
    const res = await channexRequest({ operation: "rate_plan_default_rate", method: "PUT", path: `/rate_plans/${t.ratePlanId}`, body, timeoutMs: 15_000 });
    await d
      .from("channex_writeback_log")
      .insert({
        property_id: t.propertyId,
        owner_id: t.ownerId,
        user_id: null,
        source,
        operation: "rate_plan_default_rate",
        request: body,
        before: { rate: oldRate },
        after: { rate: minRate.toFixed(2) },
        status: res.ok ? "sent" : "failed",
        http_status: res.status,
        response: res.json,
        error: res.error,
      } as never)
      .then(undefined, (e: unknown) => {
        /* silent — writeback log failure must not hide the Channex result */
        console.warn("[pricing-align] registro da tarifa padrão", t.propertyId, e instanceof Error ? e.message : String(e));
      });
    if (!res.ok) {
      console.warn("[pricing-align] Channex recusou a tarifa padrão", t.propertyId, t.listingId, res.status, res.error);
      return { raised: false, oldRate, newRate: minRate, reason: "channex_rejected" };
    }
    return { raised: true, oldRate, newRate: minRate };
  } catch (e) {
    /* silent — the default-rate heal is best effort; the next forced round retries */
    console.warn("[pricing-align] tarifa padrão", t.propertyId, t.listingId, e instanceof Error ? e.message : String(e));
    return { raised: false, reason: "failed" };
  }
}

/**
 * Confere e sobe a tarifa padrão das unidades do imóvel (a principal e as dos gêmeos) SEM tocar no Preço Básico do
 * Airbnb. Só contas em Modo Full; cada unidade usa a menor diária do PRÓPRIO rate plan. Nunca lança.
 */
export async function healRatePlanDefaults(propertyId: string, source = "default_rate_heal"): Promise<Array<DefaultRateResult & { listingId: string }>> {
  const out: Array<DefaultRateResult & { listingId: string }> = [];
  try {
    const d = await db();
    const { data: row } = await d
      .from("property_listing_raw_data")
      .select("owner_id, airbnb_listing_id, channex_channel_id, channex_property_id, channex_rate_plan_id, sync_paused_at")
      .eq("property_id", propertyId)
      .maybeSingle();
    if (!row?.owner_id || row.sync_paused_at) return out;
    const { data: mode } = await d.from("channex_account_settings").select("operation_mode").eq("owner_id", row.owner_id).maybeSingle();
    if (mode?.operation_mode !== "full") return out;
    const targets: AlignTarget[] = [];
    if (row.airbnb_listing_id && row.channex_channel_id && row.channex_property_id && row.channex_rate_plan_id) {
      targets.push({ propertyId, ownerId: String(row.owner_id), channelId: String(row.channex_channel_id), listingId: String(row.airbnb_listing_id), channexPropertyId: String(row.channex_property_id), ratePlanId: String(row.channex_rate_plan_id) });
    }
    const { data: twins } = await d
      .from("channex_twin_links")
      .select("channel_id, twin_listing_id, twin_channex_property_id, twin_rate_plan_id")
      .eq("property_id", propertyId)
      .eq("status", "active");
    for (const tw of (twins ?? []) as any[]) {
      if (!tw?.channel_id || !tw.twin_listing_id || !tw.twin_channex_property_id || !tw.twin_rate_plan_id) continue;
      targets.push({ propertyId, ownerId: String(row.owner_id), channelId: String(tw.channel_id), listingId: String(tw.twin_listing_id), channexPropertyId: String(tw.twin_channex_property_id), ratePlanId: String(tw.twin_rate_plan_id) });
    }
    for (const t of targets) {
      const rates = await futureRates(t.channexPropertyId, t.ratePlanId, 270);
      const minRate = rates ? minPublishedRate(rates) : null;
      if (minRate == null) {
        out.push({ listingId: t.listingId, raised: false, reason: "invalid_min_rate" });
        continue;
      }
      out.push({ listingId: t.listingId, ...(await raiseRatePlanDefaultRate(d, t, Math.round(minRate), source)) });
    }
  } catch (e) {
    /* silent — best-effort heal; callers only report what was raised */
    console.warn("[pricing-align] tarifa padrão das unidades", propertyId, e instanceof Error ? e.message : String(e));
  }
  return out;
}

/**
 * Depois de um envio confirmado, a leitura ao vivo guardada (`raw_settings.live_listing`) passa a refletir o bloco de
 * preços enviado e os fatos do anúncio são refeitos. Sem isso o Dossiê e a IA mostrariam o Preço Básico antigo até a
 * rodada de 4x/dia, porque a leitura ao vivo vence a cópia da Channex. Só o anúncio principal tem linha própria.
 */
async function rememberLivePricing(d: any, propertyId: string, listingId: string, pricing: Record<string, any>): Promise<void> {
  try {
    const { data: row } = await d
      .from("property_listing_raw_data")
      .select("airbnb_listing_id, listing_meta, raw_settings, normalized")
      .eq("property_id", propertyId)
      .maybeSingle();
    if (!row || String(row.airbnb_listing_id ?? "") !== listingId) return;
    const { withLivePricing } = await import("@/lib/listing-writeback");
    const { buildListingFacts } = await import("@/lib/channex-listing.server");
    const settings = withLivePricing(row.raw_settings, pricing);
    const norm = (row.normalized ?? {}) as Record<string, any>;
    const facts = buildListingFacts(row.listing_meta ?? {}, settings, norm["public_listing"] ?? null, norm["host_listing"] ?? null);
    const { error } = await d
      .from("property_listing_raw_data")
      .update({ raw_settings: settings, normalized: { ...norm, facts }, updated_at: new Date().toISOString() } as never)
      .eq("property_id", propertyId);
    if (error) console.warn("[pricing-align] reflexo local do bloco de preços", propertyId, error.message);
  } catch (e) {
    /* silent — the Airbnb write is already confirmed; the 4x/day listing read repairs the local copy */
    console.warn("[pricing-align] reflexo local do bloco de preços", propertyId, e instanceof Error ? e.message : String(e));
  }
}

/**
 * Alinha o Preço Básico do anúncio do imóvel à menor diária futura publicada pela ferramenta de preços.
 * Só age em anúncio MAPEADO de conta em Modo Full; cobre também os gêmeos do imóvel. Nunca lança.
 */
export async function syncListingBasePriceToMinRate(propertyId: string, options: AlignOptions = {}): Promise<AlignResult> {
  const source = options.source ?? "pricing_align";
  try {
    const d = await db();
    const { data: row } = await d
      .from("property_listing_raw_data")
      .select("owner_id, airbnb_listing_id, channex_channel_id, channex_property_id, channex_rate_plan_id, sync_paused_at")
      .eq("property_id", propertyId)
      .maybeSingle();
    if (!row?.airbnb_listing_id || !row.channex_channel_id || !row.channex_property_id || !row.channex_rate_plan_id) {
      return { updated: false, reason: "not_connected" };
    }
    if (row.sync_paused_at) return { updated: false, reason: "sync_paused" };
    const { data: mode } = await d.from("channex_account_settings").select("operation_mode").eq("owner_id", row.owner_id).maybeSingle();
    if (mode?.operation_mode !== "full") return { updated: false, reason: "not_full_mode" };
    if (await throttled(d, propertyId, options.minIntervalMs ?? 0)) return { updated: false, reason: "throttled" };

    const primary = await alignTarget(
      d,
      {
        propertyId,
        ownerId: String(row.owner_id),
        channelId: String(row.channex_channel_id),
        listingId: String(row.airbnb_listing_id),
        channexPropertyId: String(row.channex_property_id),
        ratePlanId: String(row.channex_rate_plan_id),
      },
      options,
      source,
    );
    // Anúncios gêmeos têm unidade e diárias próprias na ferramenta de preços: cada um acompanha a menor diária
    // do PRÓPRIO rate plan (15/12/2026: só o principal era alinhado). Falha de um gêmeo não muda o resultado.
    const { data: twins, error: twinsError } = await d
      .from("channex_twin_links")
      .select("channel_id, twin_listing_id, twin_channex_property_id, twin_rate_plan_id")
      .eq("property_id", propertyId)
      .eq("status", "active");
    if (twinsError) return { ...primary, updated: false, reason: "twins_unavailable" };
    const twinFailures: string[] = [];
    for (const tw of (twins ?? []) as any[]) {
      if (!tw?.channel_id || !tw.twin_listing_id || !tw.twin_channex_property_id || !tw.twin_rate_plan_id) {
        twinFailures.push(String(tw?.twin_listing_id ?? "incomplete_twin"));
        continue;
      }
      try {
        const twin = {
          propertyId,
          ownerId: String(row.owner_id),
          channelId: String(tw.channel_id),
          listingId: String(tw.twin_listing_id),
          channexPropertyId: String(tw.twin_channex_property_id),
          ratePlanId: String(tw.twin_rate_plan_id),
        };
        let res = await alignTarget(d, twin, options, `${source}:twin`);
        // O par pode ter sido gravado com o canal errado: o gêmeo vive na mesma conta do Airbnb do principal.
        const primaryChannel = String(row.channex_channel_id);
        if (res.reason === "not_mapped" && twin.channelId !== primaryChannel) {
          res = await alignTarget(d, { ...twin, channelId: primaryChannel }, options, `${source}:twin`);
        }
        if (!alignmentSucceeded(res)) twinFailures.push(twin.listingId);
      } catch (e) {
        /* silent — a twin listing failure must not change the primary listing result */
        console.warn("[pricing-align] gêmeo", propertyId, String(tw.twin_listing_id), e instanceof Error ? e.message : String(e));
        twinFailures.push(String(tw.twin_listing_id));
      }
    }
    const result = { ...primary, twinFailures };
    // A prior mapping/worker interruption stays recoverable even when the original browser is gone.
    const { data: pending, error: pendingError } = await d.from("channex_raw_records").select("payload")
      .eq("entity_type", "sync:full_connect_pending").eq("channex_id", propertyId).maybeSingle();
    if (pendingError) return { ...result, updated: false, reason: "pending_state_unavailable" };
    if (pending?.payload?.pending === true) {
      if (alignmentSucceeded(result)) await setFullConnectPending(propertyId, false, null);
      else await setFullConnectPending(propertyId, true, twinFailures.length ? "twin_alignment_failed" : (result.reason ?? "alignment_pending"));
    }
    return result;
  } catch (e) {
    /* silent — base price alignment never breaks the caller (webhook, cron, onboarding) */
    console.warn("[pricing-align] falha ao alinhar o Preço Básico", propertyId, e instanceof Error ? e.message : String(e));
    return { updated: false, reason: "error" };
  }
}

/**
 * Imóvel do sistema pela propriedade da Channex (só quando o vínculo é único). Um anúncio gêmeo tem unidade
 * própria na Channex, que não aparece em `property_listing_raw_data`: ela resolve pelo par ativo em
 * `channex_twin_links` (17/12/2026: o erro `price_too_low` e o webhook ARI de um gêmeo ficavam sem imóvel).
 */
export async function propertyIdByChannexProperty(channexPropertyId: string | null | undefined): Promise<string | null> {
  if (!channexPropertyId) return null;
  const d = await db();
  const { data } = await d.from("property_listing_raw_data").select("property_id").eq("channex_property_id", channexPropertyId);
  if (Array.isArray(data) && data.length === 1) return String(data[0].property_id);
  if (Array.isArray(data) && data.length > 1) return null;
  const { data: twins } = await d
    .from("channex_twin_links")
    .select("property_id")
    .eq("twin_channex_property_id", channexPropertyId)
    .eq("status", "active");
  const ids = [...new Set(((twins ?? []) as Array<{ property_id: string | null }>).map((t) => t.property_id).filter(Boolean))];
  return ids.length === 1 ? String(ids[0]) : null;
}

/**
 * Conferência periódica (cron): todos os anúncios conectados de contas em Modo Full. Cada imóvel é independente;
 * os que já estão alinhados não geram nenhum envio.
 */
export async function alignAllFullModeListings(source = "cron"): Promise<{ checked: number; updated: number }> {
  let checked = 0;
  let updated = 0;
  try {
    const d = await db();
    const { data: owners } = await d.from("channex_account_settings").select("owner_id").eq("operation_mode", "full");
    const ownerIds = ((owners ?? []) as Array<{ owner_id: string }>).map((o) => o.owner_id).filter(Boolean);
    if (!ownerIds.length) return { checked, updated };
    const { data: rows } = await d
      .from("property_listing_raw_data")
      .select("property_id")
      .in("owner_id", ownerIds)
      .is("sync_paused_at", null)
      .not("airbnb_listing_id", "is", null)
      .not("channex_channel_id", "is", null)
      .not("channex_rate_plan_id", "is", null);
    for (const r of (rows ?? []) as Array<{ property_id: string }>) {
      const res = await syncListingBasePriceToMinRate(r.property_id, { source });
      if (res.reason === "not_mapped") continue;
      checked += 1;
      if (res.updated) updated += 1;
    }
  } catch (e) {
    /* silent — periodic alignment failure never breaks the entity sync */
    console.warn("[pricing-align] conferência periódica", e instanceof Error ? e.message : String(e));
  }
  return { checked, updated };
}

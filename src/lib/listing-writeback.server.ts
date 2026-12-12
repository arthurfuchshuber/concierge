/* eslint-disable @typescript-eslint/no-explicit-any */
// Envio de volta ao Airbnb (via Channex) — anúncio e calendário. Tudo passa por aqui:
// valida, confere o modo da conta, envia, registra (antes/depois) e reflete no banco na hora,
// para o sistema e o Airbnb nunca divergirem. Pedido do anfitrião (17/10/2026): toda
// informação precisa ser bidirecional, inclusive a gestão do calendário.
import { buildWriteback, mergeIntoSettings, type ListingPatch } from "@/lib/listing-writeback";
import { structuredListing } from "@/lib/listing-structured";

type Result = { ok: boolean; sent: string[]; errors: string[]; dryRun?: boolean; preview?: Record<string, any> };

async function admin(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

async function loadTarget(propertyId: string) {
  const sb = await admin();
  const { data, error } = await sb
    .from("property_listing_raw_data")
    .select("owner_id, channex_channel_id, channex_property_id, channex_room_type_id, channex_rate_plan_id, airbnb_listing_id, listing_meta, raw_settings, normalized, sync_paused_at")
    .eq("property_id", propertyId)
    .maybeSingle();
  if (error) throw new Error("Não foi possível consultar a conexão do anúncio.");
  return data as null | {
    owner_id: string; channex_channel_id: string | null; channex_property_id: string | null; channex_room_type_id: string | null;
    channex_rate_plan_id: string | null; airbnb_listing_id: string | null; listing_meta: Record<string, unknown> | null; raw_settings: Record<string, any> | null; normalized: Record<string, any> | null; sync_paused_at: string | null;
  };
}

async function log(row: Record<string, unknown>) {
  const sb = await admin();
  await sb.from("channex_writeback_log").insert(row as never).then(undefined, () => undefined);
}

/** Mapping id = `rate_plans[].id` do canal (não o rate_plan_id da Channex). */
async function mappingIdOf(channelId: string, ratePlanId: string): Promise<string | null> {
  const { getChannelCached } = await import("@/lib/channex-channel-cache.server");
  const ch = await getChannelCached(channelId);
  return ch.data?.attributes?.rate_plans?.find((r: { id: string; rate_plan_id: string }) => r.rate_plan_id === ratePlanId)?.id ?? null;
}

/** Envia alterações do anúncio (horários, política, regras, estadia, preço, publicação). */
type Target = NonNullable<Awaited<ReturnType<typeof loadTarget>>>;

/**
 * TAREFAS DE SAÍDA → AIRBNB (Fase 46, 12/12/2026): envia pela ação `update_checkout_tasks` da Channex, registra em
 * `channex_writeback_log` e na trilha de auditoria (sem conteúdo, só a operação e a contagem) e, aceito o envio, reflete
 * no MESMO update de `property_listing_raw_data`: `raw_settings.checkout_tasks`, `normalized.host_listing.checkoutTasks`
 * e o fato `tarefas_checkout` (o Dossiê e o imóvel mostram já o novo texto). Recusa ⇒ nada local muda.
 */
async function pushCheckoutTasks(t: Target, args: { propertyId: string; userId: string | null; source?: string }, lines: string[]): Promise<Result> {
  if (!t.channex_channel_id || !t.airbnb_listing_id) return { ok: false, sent: [], errors: ["Este anúncio não está conectado para receber alterações."] };
  const clean = lines.map((l) => l.replace(/^\s*(?:[•\-*]|\d+[.)])\s*/, "").trim()).filter(Boolean).slice(0, 30);
  const { updateChannexCheckoutTasks } = await import("@/lib/channex-listing.server");
  const before = t.raw_settings?.checkout_tasks ?? null;
  const { buildCheckoutTasksPayload } = await import("@/lib/airbnb-host-api");
  const res = await updateChannexCheckoutTasks(t.channex_channel_id, t.airbnb_listing_id, buildCheckoutTasksPayload(clean, before));
  await log({
    property_id: args.propertyId, owner_id: t.owner_id, user_id: args.userId, source: args.source ?? "system",
    operation: "update_checkout_tasks", request: { listing_id: t.airbnb_listing_id, checkout_tasks: res.payload ?? null }, before, after: res.payload ?? null,
    status: res.ok ? "sent" : "failed", http_status: res.status ?? null, response: res.response ?? null, error: res.ok ? null : res.error ?? "falhou",
  });
  const { writeAuditLog } = await import("@/lib/audit-log.server");
  await writeAuditLog("listing-writeback-audit", {
    action: res.ok ? "listing.checkout_tasks.update" : "listing.checkout_tasks.update_failed",
    user_id: args.userId,
    table_name: "property_listing_raw_data",
    record_id: args.propertyId,
    metadata: { source: args.source ?? "system", tasks: clean.length },
  });
  if (!res.ok) return { ok: false, sent: [], errors: [res.error ?? "O Airbnb não aceitou as tarefas de check-out."] };
  const settings = { ...(t.raw_settings ?? {}), checkout_tasks: res.payload };
  const { checkoutTaskLines, mergeHostFacts } = await import("@/lib/airbnb-host-api");
  const shown = checkoutTaskLines(res.payload);
  const host = t.normalized?.host_listing ? { ...t.normalized.host_listing, checkoutTasks: shown } : null;
  const { normalizeListing, publicFacts } = await import("@/lib/channex-listing.server");
  const pub = t.normalized?.public_listing;
  const seen = new Set<string>();
  const base = [...normalizeListing(t.listing_meta ?? {}, settings), ...(pub ? publicFacts(pub) : [])].filter((f) => (seen.has(f.key) ? false : (seen.add(f.key), true)));
  const facts = mergeHostFacts(base, host);
  const sb = await admin();
  const { error } = await sb
    .from("property_listing_raw_data")
    .update({ raw_settings: settings, normalized: { ...(t.normalized ?? {}), facts, ...(host ? { host_listing: host } : {}) }, updated_at: new Date().toISOString() } as never)
    .eq("property_id", args.propertyId);
  if (error) return { ok: false, sent: ["update_checkout_tasks"], errors: ["As tarefas foram enviadas ao Airbnb, mas não conseguimos atualizar o Dossiê. Sincronize o anúncio."] };
  try {
    const { applyListingToProperty } = await import("@/lib/channex-listing.server");
    await applyListingToProperty({ propertyId: args.propertyId, listingId: t.airbnb_listing_id, meta: t.listing_meta ?? {}, settings, pub: null, ...(host ? { host } : {}) });
  } catch (e) {
    console.error("[writeback] reflexo das tarefas no imóvel", e);
  }
  return { ok: true, sent: ["update_checkout_tasks"], errors: [] };
}

export async function pushListingSettings(args: {
  propertyId: string;
  patch: ListingPatch;
  userId: string | null;
  allowPricing?: boolean;
  dryRun?: boolean;
  source?: string;
}): Promise<Result> {
  const t = await loadTarget(args.propertyId);
  if (args.patch.checkout_tasks !== undefined) {
    const { checkout_tasks, ...rest } = args.patch;
    if (t?.sync_paused_at) return { ok: false, sent: [], errors: ["A sincronização deste anúncio está pausada."] };
    if (!t) return { ok: false, sent: [], errors: ["Este anúncio não está conectado para receber alterações."] };
    if (args.dryRun) return { ok: true, sent: [], errors: [], dryRun: true, preview: { checkout_tasks } as Record<string, any> };
    const tasks = await pushCheckoutTasks(t, args, checkout_tasks);
    if (Object.keys(rest).length === 0) return tasks;
    const others = await pushListingSettings({ ...args, patch: rest });
    return { ok: tasks.ok && others.ok, sent: [...tasks.sent, ...others.sent], errors: [...tasks.errors, ...others.errors] };
  }
  if (t?.sync_paused_at) return { ok: false, sent: [], errors: ["A sincronização deste anúncio está pausada."] };
  if (t?.airbnb_listing_id && (!t.channex_channel_id || !t.channex_rate_plan_id)) return { ok: false, sent: [], errors: ["O anúncio ainda não tem conexão configurada para receber alterações."] };
  // Imóvel sem anúncio conectado: não há o que enviar, o sistema é a fonte (não é erro).
  if (!t?.channex_channel_id || !t.channex_rate_plan_id) return { ok: true, sent: [], errors: [] };
  // Vale nos modos Light e Full. Preço é a exceção: o calendário/preço do Airbnb só é IMPORTADO.
  if (args.patch.pricing) {
    return { ok: false, sent: [], errors: ["Preço não é enviado ao Airbnb: o calendário e os preços da plataforma só são importados."] };
  }
  const mappingId = await mappingIdOf(t.channex_channel_id, t.channex_rate_plan_id).catch(() => null);
  if (!mappingId) return { ok: false, sent: [], errors: ["Não encontrei o mapeamento deste anúncio no canal."] };

  const built = buildWriteback({ channelId: t.channex_channel_id, mappingId, current: t.raw_settings ?? {}, patch: args.patch });
  if (args.dryRun) return { ok: built.errors.length === 0, sent: [], errors: built.errors, dryRun: true, preview: built.requests as unknown as Record<string, any> };
  if (built.errors.length) return { ok: false, sent: [], errors: built.errors };
  if (!built.requests.length) return { ok: true, sent: [], errors: [] };
  const { channexRequest } = await import("@/lib/channex-ari.server");
  const errors = [...built.errors];
  const sent: string[] = [];
  let settings = t.raw_settings ?? {};
  for (const req of built.requests) {
    const before = req.merge.group ? (settings as any)[req.merge.group] ?? null : null;
    const res = await channexRequest({ operation: req.operation, method: req.method, path: req.path, body: req.body });
    await log({
      property_id: args.propertyId, owner_id: t.owner_id, user_id: args.userId, source: args.source ?? "system",
      operation: req.operation, request: req.body, before, after: req.merge.values,
      status: res.ok ? "sent" : "failed", http_status: res.status, response: res.json, error: res.error,
    });
    if (!res.ok) { errors.push(`${req.operation}: ${res.error ?? "falhou"}`); continue; }
    sent.push(req.operation);
    settings = mergeIntoSettings(settings, req);
  }
  if (sent.length) {
    // Reflexo imediato: raw_settings, normalized e as colunas do imóvel.
    const sb = await admin();
    const hadCohost = Boolean(t.normalized?.["cohosts"]?.length);
    const { normalizeListing, publicFacts } = await import("@/lib/channex-listing.server");
    const { mergeHostFacts } = await import("@/lib/airbnb-host-api");
    const pub = t.normalized?.public_listing;
    const seen = new Set<string>(); // uma vez por chave: a Channex vence a página pública (mesma regra de `buildListingFacts`)
    const base = [...normalizeListing(t.listing_meta ?? {}, settings), ...(pub ? publicFacts(pub) : [])].filter((f) => (seen.has(f.key) ? false : (seen.add(f.key), true)));
    const facts = mergeHostFacts(base, t.normalized?.host_listing ?? null);
    const { error } = await sb
      .from("property_listing_raw_data")
      .update({ raw_settings: settings, normalized: { ...(t.normalized ?? {}), facts, ...structuredListing(settings, hadCohost) }, updated_at: new Date().toISOString() } as never)
      .eq("property_id", args.propertyId);
    if (error) return { ok: false, sent, errors: [...errors, "O envio ocorreu, mas o reflexo local falhou; sincronize o anúncio antes de tentar novamente."] };
    try {
      const { applyListingToProperty } = await import("@/lib/channex-listing.server");
      await applyListingToProperty({ propertyId: args.propertyId, listingId: t.airbnb_listing_id ?? "", meta: t.listing_meta ?? {}, settings, pub: null });
    } catch (e) {
      console.error("[writeback] reflexo no imóvel", e);
      errors.push("O envio ocorreu, mas os campos do imóvel não foram atualizados.");
    }
  }
  return { ok: errors.length === 0, sent, errors };
}

/**
 * Calendário (disponibilidade, bloqueios, preço): SOMENTE IMPORTAÇÃO (decisão do anfitrião,
 * 17/10/2026). O sistema guarda o calendário da plataforma como está (`calendar-import.server.ts`)
 * e não trava o calendário do anfitrião no Airbnb.
 */
export async function pushCalendar(_args: {
  propertyId: string;
  dateFrom: string;
  dateTo: string;
  fields: Record<string, unknown>;
  userId: string | null;
  allowPricing?: boolean;
  source?: string;
}): Promise<Result> {
  return { ok: false, sent: [], errors: ["O calendário do Airbnb (preços e disponibilidade) é somente importado; altere-o na plataforma."] };
}

/**
 * O Airbnb é a FONTE DA VERDADE do que existe no anúncio. Se o envio de uma alteração falhar,
 * o sistema volta ao valor do Airbnb (guardado em `raw_settings`/`listing_meta`) em vez de
 * ficar com um valor que o anúncio não tem.
 */
export async function restoreFromAirbnb(propertyId: string): Promise<void> {
  const sb = await admin();
  const { data } = await sb
    .from("property_listing_raw_data")
    .select("airbnb_listing_id, listing_meta, raw_settings")
    .eq("property_id", propertyId)
    .maybeSingle();
  if (!data?.airbnb_listing_id) return;
  const { applyListingToProperty } = await import("@/lib/channex-listing.server");
  await applyListingToProperty({
    propertyId,
    listingId: String(data.airbnb_listing_id),
    meta: (data.listing_meta ?? {}) as Record<string, unknown>,
    settings: (data.raw_settings ?? {}) as Record<string, any>,
    pub: null,
  });
}

/** Envia o que mudou e, se o Airbnb recusar, devolve o sistema ao valor do Airbnb. */
export async function pushOrRestore(args: { propertyId: string; patch: ListingPatch; userId: string | null; source: string }) {
  const r = await pushListingSettings(args);
  if (!r.ok && r.errors.length) await restoreFromAirbnb(args.propertyId).catch((e) => console.error("[writeback] restaurar", e));
  return r;
}

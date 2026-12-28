/* eslint-disable @typescript-eslint/no-explicit-any */
// Envio de volta ao Airbnb (via Channex) — anúncio e calendário. Tudo passa por aqui:
// valida, confere o modo da conta, envia, registra (antes/depois) e reflete no banco na hora,
// para o sistema e o Airbnb nunca divergirem. Pedido do anfitrião (17/10/2026): toda
// informação precisa ser bidirecional, inclusive a gestão do calendário.
import { buildWriteback, changesBooking, coerceDynamic, dynamicBlockOf, effectiveListingSettings, liveListingBlocks, mergeIntoSettings, unconfirmedKeys, type ListingPatch, type LiveListing } from "@/lib/listing-writeback";
import { LockNotAcquiredError, withAirbnbLock } from "@/lib/airbnb-lock.server";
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
  await sb.from("channex_writeback_log").insert(row as never).then(
    (r: { error?: { message?: string } | null } | null) => r?.error && console.error("[writeback] registro falhou", r.error.message),
    (e: unknown) => console.error("[writeback] registro falhou", e instanceof Error ? e.message : e),
  );
}

/** Recusa ANTES de qualquer envio (27/12/2026, A10): também fica no registro, para o "não chegou" ter motivo. */
async function refuse(args: PushArgs, ownerId: string | null, errors: string[]): Promise<Result> {
  if (!args.dryRun)
    await log({
      property_id: args.propertyId, owner_id: ownerId, user_id: args.userId, source: args.source ?? "system",
      operation: "not_sent", request: args.patch, status: "refused", error: errors.join(" "),
    });
  return { ok: false, sent: [], errors };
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
  const { checkoutTaskLines, mergeHostFacts } = await import("@/lib/airbnb-host-api");
  // Conferência no próprio Airbnb. Lista vazia e leitura que falhou voltam iguais (`null`): só acusa quando há o que conferir.
  const wanted = checkoutTaskLines(res.payload);
  const { fetchChannexCheckoutTasks } = await import("@/lib/channex-listing.server");
  const read = await fetchChannexCheckoutTasks(t.channex_channel_id, t.airbnb_listing_id).catch(() => null);
  const same = !!read && [...read.lines].sort().join("\n") === [...wanted].sort().join("\n");
  const doubt = read
    ? same ? null : "O Airbnb não confirmou todas as tarefas de check-out. O Dossiê mostra o que está valendo no anúncio."
    : wanted.length ? "As tarefas foram enviadas, mas não consegui conferir no Airbnb agora. Confira o anúncio." : null;
  const current = read ? read.raw : res.payload;
  const settings = { ...(t.raw_settings ?? {}), checkout_tasks: current };
  const shown = checkoutTaskLines(current);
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
    await applyListingToProperty({ propertyId: args.propertyId, listingId: t.airbnb_listing_id, meta: t.listing_meta ?? {}, settings, pub: null, ...(host ? { host } : {}), sovereign: ["checkout_instructions"] });
  } catch (e) {
    console.error("[writeback] reflexo das tarefas no imóvel", e);
  }
  return { ok: !doubt, sent: ["update_checkout_tasks"], errors: doubt ? [doubt] : [] };
}

type PushArgs = {
  propertyId: string;
  patch: ListingPatch;
  userId: string | null;
  allowPricing?: boolean;
  dryRun?: boolean;
  source?: string;
};

/** Quem edita espera a alteração em andamento do mesmo imóvel (inclusive o alinhamento do Preço Básico). */
const EDIT_WAIT_MS = 20_000;

export async function pushListingSettings(args: PushArgs): Promise<Result> {
  if (args.dryRun) return pushUnlocked(args);
  try {
    return await withAirbnbLock(`anuncio:${args.propertyId}`, EDIT_WAIT_MS, () => pushUnlocked(args));
  } catch (e) {
    // Só quando a alteração nem começou: erro no meio dela pode já ter enviado algo e segue para quem chamou.
    if (e instanceof LockNotAcquiredError) return refuse(args, null, [e.message]);
    throw e;
  }
}

async function pushUnlocked(args: PushArgs): Promise<Result> {
  const t = await loadTarget(args.propertyId);
  if (args.patch.checkout_tasks !== undefined) {
    const { checkout_tasks, ...rest } = args.patch;
    if (t?.sync_paused_at) return refuse(args, t?.owner_id ?? null, ["A sincronização deste anúncio está pausada."]);
    if (!t) return refuse(args, null, ["Este anúncio não está conectado para receber alterações."]);
    if (args.dryRun) return { ok: true, sent: [], errors: [], dryRun: true, preview: { checkout_tasks } as Record<string, any> };
    const tasks = await pushCheckoutTasks(t, args, checkout_tasks);
    if (Object.keys(rest).length === 0) return tasks;
    const others = await pushUnlocked({ ...args, patch: rest });
    return { ok: tasks.ok && others.ok, sent: [...tasks.sent, ...others.sent], errors: [...tasks.errors, ...others.errors] };
  }
  if (t?.sync_paused_at) return refuse(args, t?.owner_id ?? null, ["A sincronização deste anúncio está pausada."]);
  if (t?.airbnb_listing_id && (!t.channex_channel_id || !t.channex_rate_plan_id)) return refuse(args, t?.owner_id ?? null, ["O anúncio ainda não tem conexão configurada para receber alterações."]);
  // Imóvel sem anúncio conectado: não há o que enviar, o sistema é a fonte (não é erro).
  if (!t?.channex_channel_id || !t.channex_rate_plan_id) return { ok: true, sent: [], errors: [] };
  // Vale nos modos Light e Full. Preço é a exceção: o calendário/preço do Airbnb só é IMPORTADO.
  if (args.patch.pricing) {
    return refuse(args, t?.owner_id ?? null, ["Preço não é enviado ao Airbnb: o calendário e os preços da plataforma só são importados."]);
  }
  const mappingId = await mappingIdOf(t.channex_channel_id, t.channex_rate_plan_id).catch(() => null);
  if (!mappingId) return refuse(args, t?.owner_id ?? null, ["Não encontrei o mapeamento deste anúncio no canal."]);

  // Taxas, hóspedes incluídos e disponibilidade vão como BLOCO INTEIRO: a base é sempre a leitura ao vivo do anúncio
  // no Airbnb, feita agora. Sem essa leitura nada é enviado (um bloco montado de cópia antiga apagaria o que falta).
  const dynamic = args.patch.dynamic ?? [];
  const wantsPricing = Boolean(args.patch.fees?.length || (args.patch.extra_guest && Object.keys(args.patch.extra_guest).length) || dynamic.some((d) => d.block === "pricing"));
  const wantsAvailability = Boolean((args.patch.availability && Object.keys(args.patch.availability).length) || dynamic.some((d) => d.block === "availability"));
  // Horários, política, reserva instantânea e controles de hóspedes também partem da leitura ao vivo (26/12/2026): a
  // cópia guardada pode ter horas, e a política e os controles vão inteiros.
  const wantsBooking = changesBooking(args.patch);
  let settings: Record<string, any> = t.raw_settings ?? {};
  if (wantsPricing || wantsAvailability || wantsBooking) {
    const live = t.airbnb_listing_id ? await readLive(t.channex_channel_id, t.airbnb_listing_id) : null;
    if (!live || (wantsPricing && !Array.isArray(live.pricing_settings?.["standard_fees"])) || (wantsAvailability && !live.availability_rules) || (wantsBooking && !live.booking_settings)) {
      return refuse(args, t?.owner_id ?? null, [LIVE_UNAVAILABLE]);
    }
    settings = { ...settings, live_listing: live };
  }

  const built = buildWriteback({ channelId: t.channex_channel_id, mappingId, listingId: t.airbnb_listing_id, current: effectiveListingSettings(settings), patch: args.patch });
  if (args.dryRun) return { ok: built.errors.length === 0, sent: [], errors: built.errors, dryRun: true, preview: built.requests as unknown as Record<string, any> };
  if (built.errors.length) return refuse(args, t.owner_id, built.errors);
  if (!built.requests.length) {
    // Nada a enviar, mas a leitura ao vivo recém-feita fica guardada: o Dossiê passa a mostrar o que o Airbnb tem.
    if (settings !== (t.raw_settings ?? {})) await saveSettings(args.propertyId, t, settings, sentColumns(args.patch)).catch(() => undefined);
    return { ok: true, sent: [], errors: [] };
  }
  const { channexRequest } = await import("@/lib/channex-ari.server");
  const errors = [...built.errors];
  const sent: string[] = [];
  const toConfirm: Array<{ req: (typeof built.requests)[number]; before: Record<string, any> | null }> = [];
  for (const req of built.requests) {
    const before = req.merge.group ? effectiveListingSettings(settings)[req.merge.group] ?? null : null;
    const res = await channexRequest({ operation: req.operation, method: req.method, path: req.path, body: req.body });
    await log({
      property_id: args.propertyId, owner_id: t.owner_id, user_id: args.userId, source: args.source ?? "system",
      operation: req.operation, request: req.body, before, after: req.merge.values,
      status: res.ok ? "sent" : "failed", http_status: res.status, response: res.json, error: res.error,
    });
    if (!res.ok) { errors.push(refusal(req.operation, res.error)); continue; }
    sent.push(req.operation);
    settings = mergeIntoSettings(settings, req);
    if (req.operation === "listing_booking_settings" || req.operation === "listing_availability_settings") toConfirm.push({ req, before });
  }
  // UMA releitura no próprio Airbnb depois do envio, para tudo o que foi enviado: ela passa a ser o retrato guardado.
  const reread = t.airbnb_listing_id && sent.some((o) => o === "listing_fee_settings" || o === "listing_booking_settings" || o === "listing_availability_settings");
  const after = reread ? await readLive(t.channex_channel_id, t.airbnb_listing_id!) : null;
  if (after) settings = { ...settings, live_listing: { ...(settings["live_listing"] ?? {}), ...after } };
  if (sent.includes("listing_fee_settings") && t.airbnb_listing_id) {
    const wanted = (built.requests.find((r) => r.operation === "listing_fee_settings")?.merge.values["standard_fees"] ?? []) as Array<Record<string, any>>;
    const got = (after?.pricing_settings?.["standard_fees"] ?? null) as Array<Record<string, any>> | null;
    if (!got) errors.push("O envio foi aceito, mas não consegui conferir as taxas no Airbnb agora. Confira o anúncio.");
    else if (!sameFees(wanted, got)) errors.push("O Airbnb não confirmou todas as taxas enviadas. O Dossiê mostra o que está valendo no anúncio.");
    // Anúncios gêmeos são o mesmo imóvel: recebem as mesmas taxas, cada um a partir da própria leitura ao vivo.
    errors.push(...(await mirrorFeesToTwins(args, t)));
  }
  if (reread && !after && !sent.includes("listing_fee_settings")) {
    errors.push("O envio foi aceito, mas não consegui conferir o anúncio no Airbnb agora. Confira o anúncio.");
  } else if (after) {
    const shown = effectiveListingSettings({ live_listing: after });
    if (toConfirm.some(({ req, before }) => unconfirmedKeys(before, req.merge.values, shown[req.merge.group!]).length))
      errors.push("O Airbnb não confirmou todas as regras enviadas. O Dossiê mostra o que está valendo no anúncio.");
  }
  if (dynamic.length && sent.length && t.airbnb_listing_id) {
    // Campo descoberto sozinho não tem formato documentado: só vale o que o Airbnb mostrar depois do envio.
    if (after) {
      const now = effectiveListingSettings({ live_listing: after });
      const unconfirmed = dynamic.some((d) => {
        const obj = dynamicBlockOf(now, d.block);
        const c = coerceDynamic(obj?.[d.key], d.value);
        return !obj || !c.ok || obj[d.key] !== c.value;
      });
      if (unconfirmed) errors.push("O Airbnb não confirmou a alteração deste campo. O Dossiê mostra o que está valendo no anúncio.");
    }
  }
  if (sent.length) {
    const failed = await saveSettings(args.propertyId, t, settings, sentColumns(args.patch));
    if (failed) return { ok: false, sent, errors: [...errors, failed] };
  }
  return { ok: errors.length === 0, sent, errors };
}

const LIVE_UNAVAILABLE = "Não consegui ler o anúncio no Airbnb agora, então nada foi alterado. Tente de novo em instantes.";

/** Leitura ao vivo dos blocos de configuração do anúncio (preços/taxas, disponibilidade, regras). Nunca lança. */
async function readLive(channelId: string, listingId: string): Promise<LiveListing | null> {
  const { fetchChannexListingDetails } = await import("@/lib/channex-listing.server");
  const details = await fetchChannexListingDetails(channelId, listingId).catch(() => null);
  return liveListingBlocks(details);
}

const feeKey = (f: Record<string, any>) => `${f["fee_type"]}|${Number(f["amount"])}|${f["amount_type"] ?? "flat"}|${f["charge_period"] ?? "PER_BOOKING"}|${f["charge_type"] ?? "PER_GROUP"}`;
function sameFees(a: Array<Record<string, any>>, b: Array<Record<string, any>>): boolean {
  const x = a.map(feeKey).sort();
  const y = b.filter((f) => Number(f?.["amount"]) > 0).map(feeKey).sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

/** Recusa do Airbnb em linguagem simples; o detalhe técnico fica só no registro do envio. */
function refusal(operation: string, error: string | null | undefined): string {
  const what =
    operation === "listing_fee_settings" ? "as taxas" : operation === "listing_availability_settings" ? "as regras de estadia" : operation === "listing_booking_settings" ? "as regras do anúncio" : "a alteração";
  console.warn("[writeback] recusa", operation, String(error ?? "").slice(0, 200));
  return `O Airbnb não aceitou ${what}. Nada mudou no anúncio.`;
}

/** Colunas do imóvel que refletem o que foi enviado: só nelas o anúncio vale por cima do Dossiê depois do envio. */
function sentColumns(p: ListingPatch): string[] {
  return [
    ...(p.checkin_time !== undefined ? ["checkin_time"] : []),
    ...(p.checkin_time_max !== undefined ? ["checkin_time_max"] : []),
    ...(p.checkout_time !== undefined ? ["checkout_time"] : []),
    ...(p.instant_booking !== undefined ? ["airbnb_instant_booking"] : []),
    ...(p.cancellation_category !== undefined ? ["airbnb_cancellation_category", "airbnb_cancellation_policy"] : []),
    ...(p.guest_controls ? ["airbnb_house_rules"] : []),
    ...(p.extra_guest ? ["airbnb_guest_count"] : []),
    ...(p.checkout_tasks ? ["checkout_instructions"] : []),
  ];
}

/** Grava `raw_settings`, os fatos e as colunas do imóvel a partir das configurações já enviadas. Devolve a falha, se houver. */
async function saveSettings(propertyId: string, t: Target, settings: Record<string, any>, sovereign: readonly string[]): Promise<string | null> {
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
    .update({ raw_settings: settings, normalized: { ...(t.normalized ?? {}), facts, ...structuredListing(effectiveListingSettings(settings), hadCohost) }, updated_at: new Date().toISOString() } as never)
    .eq("property_id", propertyId);
  if (error) return "O envio ocorreu, mas o reflexo local falhou; sincronize o anúncio antes de tentar novamente.";
  try {
    const { applyListingToProperty } = await import("@/lib/channex-listing.server");
    await applyListingToProperty({ propertyId, listingId: t.airbnb_listing_id ?? "", meta: t.listing_meta ?? {}, settings: effectiveListingSettings(settings), pub: null, sovereign });
  } catch (e) {
    console.error("[writeback] reflexo no imóvel", e);
    return "O envio ocorreu, mas os campos do imóvel não foram atualizados.";
  }
  return null;
}

/**
 * Mesmas taxas nos anúncios gêmeos ativos do imóvel. Cada gêmeo parte da PRÓPRIA leitura ao vivo (bloco inteiro), tem
 * o envio registrado e, se falhar, vira aviso para quem editou: o principal já está salvo.
 */
async function mirrorFeesToTwins(args: { propertyId: string; patch: ListingPatch; userId: string | null; source?: string }, t: Target): Promise<string[]> {
  const sb = await admin();
  const { data: twins, error } = await sb
    .from("channex_twin_links")
    .select("channel_id, twin_listing_id, twin_rate_plan_id")
    .eq("property_id", args.propertyId)
    .eq("status", "active");
  if (error) return ["Não consegui consultar os anúncios gêmeos; confira as taxas deles."];
  const out: string[] = [];
  const dynPricing = (args.patch.dynamic ?? []).filter((d) => d.block === "pricing");
  const patch: ListingPatch = { ...(args.patch.fees ? { fees: args.patch.fees } : {}), ...(args.patch.extra_guest ? { extra_guest: args.patch.extra_guest } : {}), ...(dynPricing.length ? { dynamic: dynPricing } : {}) };
  const { channexRequest } = await import("@/lib/channex-ari.server");
  for (const tw of (twins ?? []) as Array<{ channel_id?: string | null; twin_listing_id?: string | null; twin_rate_plan_id?: string | null }>) {
    const fail = () => out.push("O anúncio gêmeo não recebeu as taxas; confira-o no Airbnb.");
    if (!tw.twin_listing_id || !tw.twin_rate_plan_id) { fail(); continue; }
    // O par pode ter sido gravado com o canal errado: o gêmeo vive na mesma conta do Airbnb do principal.
    let channelId = String(tw.channel_id ?? t.channex_channel_id);
    let mappingId = await mappingIdOf(channelId, tw.twin_rate_plan_id).catch(() => null);
    if (!mappingId && t.channex_channel_id && channelId !== t.channex_channel_id) {
      channelId = t.channex_channel_id;
      mappingId = await mappingIdOf(channelId, tw.twin_rate_plan_id).catch(() => null);
    }
    const live = mappingId ? await readLive(channelId, tw.twin_listing_id) : null;
    if (!mappingId || !live || !Array.isArray(live.pricing_settings?.["standard_fees"])) { fail(); continue; }
    const built = buildWriteback({ channelId, mappingId, current: effectiveListingSettings({ live_listing: live }), patch });
    if (built.errors.length) { fail(); continue; }
    for (const req of built.requests) {
      const res = await channexRequest({ operation: `${req.operation}:twin`, method: req.method, path: req.path, body: req.body });
      await log({
        property_id: args.propertyId, owner_id: t.owner_id, user_id: args.userId, source: `${args.source ?? "system"}:twin`,
        operation: req.operation, request: req.body, before: live.pricing_settings ?? null, after: req.merge.values,
        status: res.ok ? "sent" : "failed", http_status: res.status, response: res.json, error: res.error,
      });
      if (!res.ok) { fail(); continue; }
      const now = (await readLive(channelId, tw.twin_listing_id))?.pricing_settings?.["standard_fees"];
      const wanted = (req.merge.values["standard_fees"] ?? []) as Array<Record<string, any>>;
      if (!Array.isArray(now) || !sameFees(wanted, now)) out.push("Não consegui confirmar as taxas no anúncio gêmeo; confira-o no Airbnb.");
    }
  }
  return [...new Set(out)];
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
 * ficar com um valor que o anúncio não tem. Só os campos do envio voltam; o resto segue a informação mais recente.
 */
export async function restoreFromAirbnb(propertyId: string, sovereign: readonly string[]): Promise<void> {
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
    // Com a leitura ao vivo por cima: sem ela, voltaria ao valor da cópia, que pode ser mais antigo que o do Airbnb.
    settings: effectiveListingSettings(data.raw_settings ?? {}),
    pub: null,
    sovereign,
  });
}

/**
 * Envia o que mudou e, se o Airbnb recusar, devolve o sistema ao valor do Airbnb. Nunca lança: erro no meio do envio
 * volta como falha, para quem editou ser avisado (antes, só ia para o console e a tela dizia "salvo").
 */
export async function pushOrRestore(args: { propertyId: string; patch: ListingPatch; userId: string | null; source: string }): Promise<Result> {
  const r = await pushListingSettings(args).catch(async (e): Promise<Result> => {
    console.error("[writeback] envio interrompido", e);
    const detail = e instanceof Error ? e.message : String(e);
    await log({ property_id: args.propertyId, user_id: args.userId, source: args.source, operation: "interrupted", request: args.patch, status: "failed", error: detail.slice(0, 500) })
      .catch((err) => console.error("[writeback] registro falhou", err));
    return { ok: false, sent: [], errors: ["não consegui confirmar o envio; confira o anúncio no Airbnb"] };
  });
  if (!r.ok && r.errors.length) await restoreFromAirbnb(args.propertyId, sentColumns(args.patch)).catch((e) => console.error("[writeback] restaurar", e));
  return r;
}

import { structuredListing } from "@/lib/listing-structured";
/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Sincronização contínua de TUDO que a Channex expõe (fora reservas/mensagens,
 * que já têm fluxo próprio): propriedades, quartos, tarifas, canais e o
 * catálogo completo de anúncios de cada canal (que reflete edições feitas no
 * Airbnb). Cada entidade é gravada integralmente em `channex_raw_records`;
 * mudanças detectadas por comparação com a última versão gravada disparam:
 *  - título do anúncio alterado → renomeia o quarto vinculado na Channex
 *    (PriceLabs lê o nome a partir daí);
 *  - anúncio piloto alterado → atualiza `property_listing_raw_data` e reindexa a IA.
 * Nunca envia ARI (preço/disponibilidade) nem cria mapping. Única escrita de preço (Fase 39): na rodada
 * periódica (`force`, cron 4x/dia), o Preço Básico dos anúncios mapeados em Modo Full é conferido contra a
 * menor diária da ferramenta de preços e corrigido nos dois sentidos (`alignAllFullModeListings`).
 */
const BASE = "https://app.channex.io/api/v1";
const MIN_INTERVAL_MS = 5 * 60_000;

async function get(path: string): Promise<any> {
  const key = process.env["CHANNEX_API_KEY"] ?? process.env["CHANNEX_STAGING_API_KEY"];
  if (!key) throw new Error("Conexão com o Airbnb não configurada.");
  const res = await fetch(`${BASE}${path}`, { headers: { "user-api-key": key, Accept: "application/json" } });
  if (!res.ok) throw new Error(`Channex ${res.status} em ${path}`);
  return res.json();
}

async function getAll(path: string): Promise<any[]> {
  const out: any[] = [];
  for (let page = 1; page <= 30; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const rows = ((await get(`${path}${sep}pagination[page]=${page}&pagination[limit]=100`))?.data ?? []) as any[];
    out.push(...rows);
    if (rows.length < 100) break;
  }
  return out;
}

/** Serialização estável (ordem de chaves) para comparar versões. */
export function stableStringify(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${stableStringify((v as any)[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/** A Channex prefixa o título com "<conta> <apelido> · "; o nome público do anúncio é o que vem depois. */
export const listingTitle = (raw: unknown) => {
  const s = String(raw ?? "").trim();
  const i = s.lastIndexOf(" · ");
  return (i >= 0 ? s.slice(i + 3) : s).trim();
};

/** Nome interno do anúncio (prefixo antes de " · "), ou "" se não houver. */
const internalName = (raw: unknown) => {
  const s = String(raw ?? "").trim();
  const i = s.lastIndexOf(" · ");
  return i >= 0 ? s.slice(0, i).trim() : "";
};

/** Nome composto "[Nome interno] - [Título do anúncio]" (usado quando a propriedade é compartilhada). */
export const roomTypeName = (raw: unknown) => {
  const s = String(raw ?? "").trim();
  const i = s.lastIndexOf(" · ");
  return i >= 0 ? `${s.slice(0, i).trim()} - ${s.slice(i + 3).trim()}` : s;
};

/**
 * Regra para todo imóvel: PriceLabs exibe "[Propriedade] - [Quarto]".
 * Propriedade exclusiva do anúncio → propriedade = nome interno, quarto = título público.
 * Propriedade compartilhada → quarto leva o nome composto (propriedade não é tocada).
 */
export const namingFor = (raw: unknown, exclusive: boolean) => {
  const internal = internalName(raw);
  if (exclusive && internal) return { property: internal, room: listingTitle(raw) };
  return { property: null as string | null, room: roomTypeName(raw) };
};

const normTitle = (s: unknown) => String(s ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/**
 * `listing_id` do Airbnb → configurações do anúncio (`rate_plans[].settings`) dos canais lidos. Só entram
 * configurações com conteúdo (objeto não vazio): o que veio vazio nunca apaga o que já estava gravado.
 */
export function freshSettingsByListing(channels: Array<{ attributes?: { rate_plans?: Array<{ settings?: Record<string, unknown> | null }> } }>): Map<string, Record<string, unknown>> {
  const out = new Map<string, Record<string, unknown>>();
  for (const ch of channels ?? []) {
    for (const rp of ch?.attributes?.rate_plans ?? []) {
      const s = rp?.settings;
      const lid = s && typeof s === "object" ? String((s as Record<string, unknown>)["listing_id"] ?? "") : "";
      if (lid && Object.keys(s!).length > 1) out.set(lid, s as Record<string, unknown>);
    }
  }
  return out;
}

export type EntitySyncResult = {
  skipped?: boolean;
  entities: number;
  changed: number;
  renamedRoomTypes: number;
  listingsUpdated: number;
  /**
   * Anúncios lidos nesta rodada sem nenhuma falha: catálogo do canal respondido e, se algo mudou, gravado. Um canal que
   * não respondeu, ou uma gravação recusada, deixa os seus anúncios de fora (a rodada segue sem lançar erro).
   */
  listingsRead: string[];
};

type Rec = { entity_type: string; channex_id: string; payload: any; parent_id?: string | null; channex_property_id?: string | null };

export async function syncChannexEntities(opts: { force?: boolean; source?: string } = {}): Promise<EntitySyncResult> {
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  const { saveRawRecords, channexPropertyOf } = await import("@/lib/channex-raw.server");

  // Throttle via banco (workers são stateless).
  if (!opts.force) {
    const { data: last } = await admin
      .from("channex_raw_records")
      .select("last_synced_at")
      .eq("entity_type", "sync:entities")
      .eq("channex_id", "last_run")
      .maybeSingle();
    const t = last?.last_synced_at ? Date.parse(last.last_synced_at as string) : 0;
    if (Date.now() - t < MIN_INTERVAL_MS) return { skipped: true, entities: 0, changed: 0, renamedRoomTypes: 0, listingsUpdated: 0, listingsRead: [] };
  }
  await saveRawRecords([{ entity_type: "sync:entities", channex_id: "last_run", payload: { at: new Date().toISOString() }, source: opts.source ?? "sync" }]);

  const [properties, roomTypes, ratePlans, channels] = await Promise.all([
    getAll("/properties"),
    getAll("/room_types"),
    getAll("/rate_plans"),
    getAll("/channels"),
  ]);

  const recs: Rec[] = [];
  for (const p of properties) recs.push({ entity_type: "property", channex_id: p.id, payload: p, channex_property_id: p.id });
  for (const r of roomTypes) recs.push({ entity_type: "room_type", channex_id: r.id, payload: r, channex_property_id: channexPropertyOf(r) });
  for (const r of ratePlans) recs.push({ entity_type: "rate_plan", channex_id: r.id, payload: r, channex_property_id: channexPropertyOf(r) });
  for (const c of channels) recs.push({ entity_type: "channel", channex_id: c.id, payload: c });

  // Autocura: todo canal do Airbnb precisa ter as opções de repasse do coanfitrião ligadas (melhor esforço).
  const needCohost = channels.filter((c) => {
    const a = c?.attributes ?? {};
    if (String(a.channel ?? "").toLowerCase() !== "airbnb") return false;
    const st = (a.settings ?? {}) as Record<string, unknown>;
    return st["cohost_payout_calculations"] !== true || st["allow_payout_update"] !== true;
  });
  if (needCohost.length > 0) {
    const { ensureChannelCohostSettings } = await import("@/lib/airbnb-accounts.server");
    for (const c of needCohost) await ensureChannelCohostSettings(String(c.id));
  }

  // Catálogo completo de anúncios por canal (edições feitas na OTA aparecem aqui).
  const listingsByChannel = new Map<string, any[]>();
  const listingsRead = new Set<string>();
  for (const c of channels) {
    const json = await get(`/channels/${c.id}/action/listings`).catch(() => null);
    const values = (json?.data?.listing_id_dictionary?.values ?? []) as any[];
    if (!json) continue;
    listingsByChannel.set(c.id, values);
    for (const l of values) {
      if (l?.id == null) continue;
      listingsRead.add(String(l.id));
      recs.push({ entity_type: "channel_listing", channex_id: String(l.id), parent_id: c.id, payload: l });
    }
  }

  // Versões anteriores para detectar mudanças.
  const prev = new Map<string, string>();
  const types = [...new Set(recs.map((r) => r.entity_type))];
  for (const t of types) {
    const ids = recs.filter((r) => r.entity_type === t).map((r) => r.channex_id);
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await admin.from("channex_raw_records").select("channex_id, payload").eq("entity_type", t).in("channex_id", ids.slice(i, i + 200));
      for (const row of data ?? []) prev.set(`${t}:${row.channex_id}`, stableStringify(row.payload));
    }
  }
  const changedRecs = recs.filter((r) => prev.get(`${r.entity_type}:${r.channex_id}`) !== stableStringify(r.payload));
  await saveRawRecords(recs.map((r) => ({ ...r, source: opts.source ?? "sync" })));

  // Vínculos anúncio → quarto Channex (persistidos; criados por título idêntico na 1ª vez).
  const { PILOT_LISTING_CONFIG, LISTING_ALIASES } = await import("@/lib/channex-listing.server");
  const links = new Map<string, string>();
  {
    const { data } = await admin.from("channex_raw_records").select("channex_id, payload").eq("entity_type", "link:listing_room_type");
    for (const row of data ?? []) links.set(String(row.channex_id), String((row.payload as any)?.room_type_id));
  }
  for (const [lid, cfg] of Object.entries(PILOT_LISTING_CONFIG)) if (cfg.roomTypeId && !LISTING_ALIASES[lid]) links.set(lid, cfg.roomTypeId);
  const newLinks: Rec[] = [];
  for (const [channelId, values] of listingsByChannel) {
    const ch = channels.find((c) => c.id === channelId);
    const propIds = new Set<string>((ch?.attributes?.properties ?? []) as string[]);
    const rts = roomTypes.filter((r) => propIds.has(channexPropertyOf(r) ?? ""));
    for (const l of values) {
      const lid = String(l?.id ?? "");
      if (!lid || links.has(lid)) continue;
      const t = normTitle(listingTitle(l.title));
      const full = normTitle(roomTypeName(l.title));
      const matches = rts.filter((r) => [t, full].includes(normTitle(r.attributes?.title)));
      if (matches.length === 1) {
        links.set(lid, matches[0].id);
        newLinks.push({ entity_type: "link:listing_room_type", channex_id: lid, payload: { room_type_id: matches[0].id, channel_id: channelId } });
      }
    }
  }
  if (newLinks.length) await saveRawRecords(newLinks.map((r) => ({ ...r, source: "sync" })));

  // Renomeia propriedade/quarto conforme o anúncio (fonte de verdade = OTA), via `namingFor`.
  const { channexRequest } = await import("@/lib/channex-ari.server");
  let renamed = 0;
  const rtCount = new Map<string, number>();
  for (const r of roomTypes) {
    const p = channexPropertyOf(r) ?? "";
    rtCount.set(p, (rtCount.get(p) ?? 0) + 1);
  }
  for (const values of listingsByChannel.values()) {
    for (const l of values) {
      const rtId = links.get(String(l?.id ?? ""));
      if (!rtId || !l?.title) continue;
      const rt = roomTypes.find((r) => r.id === rtId);
      if (!rt) continue;
      const propId = channexPropertyOf(rt) ?? "";
      const { property, room } = namingFor(l.title, rtCount.get(propId) === 1);
      if (room && String(rt.attributes?.title ?? "").trim() !== room) {
        const res = await channexRequest({ operation: "room_type_rename", method: "PUT", path: `/room_types/${rtId}`, body: { room_type: { title: room } } });
        if (res.ok) renamed += 1;
        else console.error("[channex-entity-sync] rename", rtId, res.error);
      }
      const prop = properties.find((p) => p.id === propId);
      if (property && prop && String(prop.attributes?.title ?? "").trim() !== property) {
        const res = await channexRequest({ operation: "property_rename", method: "PUT", path: `/properties/${propId}`, body: { property: { title: property } } });
        if (!res.ok) console.error("[channex-entity-sync] property rename", propId, res.error);
      }
    }
  }

  // LOCALIZAÇÃO QUE FALTA NO IMÓVEL (19/11/2026, casos Nailton e Kelvin): sem país o sistema não acha o fuso do
  // imóvel e a IA fica sem fase da estadia (D9 nega). A propriedade da Channex traz país/estado/cidade; só
  // preenche o que está VAZIO no imóvel (nunca sobrescreve o cadastro). Coordenadas da Channex não entram: em
  // unidades criadas sem endereço vêm valores sem sentido.
  try {
    const { data: links } = await admin
      .from("property_listing_raw_data")
      .select("property_id, channex_property_id")
      .not("channex_property_id", "is", null);
    const byProp = new Map<string, string>();
    for (const r of (links ?? []) as Array<{ property_id: string; channex_property_id: string }>) byProp.set(r.property_id, r.channex_property_id);
    if (byProp.size) {
      const { data: props } = await admin.from("properties").select("id, city, state, country").in("id", [...byProp.keys()]);
      for (const pr of (props ?? []) as Array<{ id: string; city: string | null; state: string | null; country: string | null }>) {
        const cx = properties.find((p) => p.id === byProp.get(pr.id));
        const patch = missingLocationPatch(pr, cx?.attributes ?? null);
        if (patch) await admin.from("properties").update(patch).eq("id", pr.id);
      }
    }
  } catch (e) {
    console.error("[channex-entity-sync] localização do imóvel", e instanceof Error ? e.message : e);
  }

  // Anúncios alterados → atualiza dados do imóvel e reindexa a IA (sem raspar página pública).
  // Vale para qualquer cliente: o imóvel vem de `property_listing_raw_data` (anúncio → imóvel).
  // O piloto fixo (por slug) fica só como reserva para o que ainda não está nessa tabela.
  let listingsUpdated = 0;
  const changedListingIds = new Set(changedRecs.filter((r) => r.entity_type === "channel_listing").map((r) => r.channex_id));
  const metaOf = (lid: string, channelId?: string) => {
    if (channelId) return listingsByChannel.get(channelId)?.find((l) => String(l.id) === lid);
    for (const values of listingsByChannel.values()) {
      const m = values.find((l) => String(l.id) === lid);
      if (m) return m;
    }
    return undefined;
  };
  const targets = new Map<string, { propertyId: string; meta: any }>(); // listingId → imóvel
  // Configurações do anúncio (horários, regras, avisos, cancelamento, preços/taxas, estadia) vêm do
  // `rate_plans[].settings` do canal — que acabou de ser lido. AUDITORIA 08/11/2026: antes elas só eram
  // gravadas na importação/ativação e depois reaproveitadas para sempre (`raw_settings` congelado desde
  // 16/10; Studio 3 e 4 importados sem elas), então o dossiê ficava desatualizado mesmo com a Channex certa.
  // Agora toda leitura do canal compara e, se mudou, regrava e reaplica no imóvel e nos fatos da IA.
  const settingsByListing = freshSettingsByListing(channels);
  {
    const { data: rows, error: rowsError } = await admin
      .from("property_listing_raw_data")
      .select("property_id, airbnb_listing_id, raw_settings, channex_channel_id")
      .not("airbnb_listing_id", "is", null)
      .is("sync_paused_at", null);
    // Sem as linhas gravadas nada foi comparado: nenhum anúncio conta como lido.
    if (rowsError) listingsRead.clear();
    const { fetchChannexCheckoutTasks } = await import("@/lib/channex-listing.server");
    const taskRecs: Array<Rec & { source: string }> = [];
    for (const r of (rows ?? []) as Array<{ property_id: string; airbnb_listing_id: string; raw_settings: unknown; channex_channel_id?: string | null }>) {
      const lid = String(r.airbnb_listing_id);
      const base = settingsByListing.get(lid);
      if (base) {
        // Tarefas de check-out oficiais (12/12/2026): só na rodada forçada do cron 4x/dia (uma chamada por anúncio ativo,
        // nunca em webhook). Sem leitura nova, as já gravadas são mantidas: a releitura das configurações não as apaga.
        const read = opts.force && r.channex_channel_id ? await fetchChannexCheckoutTasks(String(r.channex_channel_id), lid).catch(() => null) : null;
        if (read) taskRecs.push({ entity_type: "channel_checkout_tasks", channex_id: lid, parent_id: String(r.channex_channel_id), payload: read.payload, source: opts.source ?? "sync" });
        const kept = read?.raw ?? (r.raw_settings as { checkout_tasks?: unknown } | null)?.checkout_tasks;
        if (kept != null) settingsByListing.set(lid, { ...base, checkout_tasks: kept });
        // A leitura ao vivo do Airbnb (taxas, disponibilidade, regras) é gravada por outra rotina: a releitura da cópia
        // da Channex nunca a apaga.
        const live = (r.raw_settings as { live_listing?: unknown } | null)?.live_listing;
        if (live != null) settingsByListing.set(lid, { ...(settingsByListing.get(lid) ?? base), live_listing: live });
      }
      const fresh = settingsByListing.get(lid);
      if (!fresh || stableStringify(fresh) === stableStringify(r.raw_settings ?? {})) continue;
      const meta = metaOf(lid);
      if (meta) targets.set(lid, { propertyId: r.property_id, meta });
    }
    // Resposta bruta da ação guardada sem filtro, como toda resposta da Channex.
    if (taskRecs.length) await saveRawRecords(taskRecs).catch((e) => console.warn("[channex-entity-sync] tarefas de check-out", e instanceof Error ? e.message : e));
  }
  if (changedListingIds.size) {
    const ids = [...changedListingIds];
    for (let i = 0; i < ids.length; i += 200) {
      const { data: rows } = await admin
        .from("property_listing_raw_data")
        .select("property_id, airbnb_listing_id")
        .in("airbnb_listing_id", ids.slice(i, i + 200))
        .is("sync_paused_at", null);
      for (const r of (rows ?? []) as Array<{ property_id: string; airbnb_listing_id: string }>) {
        const meta = metaOf(String(r.airbnb_listing_id));
        if (meta) targets.set(String(r.airbnb_listing_id), { propertyId: r.property_id, meta });
      }
    }
  }
  for (const [lid, cfg] of Object.entries(PILOT_LISTING_CONFIG)) {
    if (!changedListingIds.has(lid) || targets.has(lid)) continue;
    const meta = metaOf(lid, cfg.channelId);
    if (!meta) continue;
    const { data: prop } = await admin.from("properties").select("id").eq("slug", cfg.slug).maybeSingle();
    if (prop) targets.set(lid, { propertyId: prop.id as string, meta });
  }
  for (const [targetListingId, { propertyId, meta }] of targets) {
    const { error } = await admin
      .from("property_listing_raw_data")
      .update({ listing_meta: meta, synced_at: new Date().toISOString(), updated_at: new Date().toISOString() } as never)
      .eq("property_id", propertyId);
    if (error) {
      listingsRead.delete(targetListingId);
      continue;
    }
    // Substituição integral: nome do imóvel + títulos dos gêmeos + fatos da IA (Airbnb é a fonte soberana).
    try {
      const { applyListingToProperty, normalizeListing } = await import("@/lib/channex-listing.server");
      const { data: row, error: rowError } = await admin
        .from("property_listing_raw_data")
        .select("airbnb_listing_id, raw_settings, normalized")
        .eq("property_id", propertyId)
        .maybeSingle();
      if (rowError) throw new Error(rowError.message);
      const rr = row as { airbnb_listing_id?: string; raw_settings?: Record<string, any>; normalized?: Record<string, any> } | null;
      const lid = String(rr?.airbnb_listing_id ?? "");
      if (lid) {
        // configurações frescas do canal; sem elas (anúncio fora do canal lido), as últimas gravadas
        const fresh = settingsByListing.get(lid);
        const settings = fresh ?? rr?.raw_settings ?? {};
        const pub = (rr?.normalized?.public_listing ?? null) as import("@/lib/channex-listing.server").PublicListing | null;
        const { effectiveListingSettings } = await import("@/lib/listing-writeback");
        const vigentes = effectiveListingSettings(settings);
        await applyListingToProperty({ propertyId, listingId: lid, meta, settings: vigentes, pub: null });
        const { buildListingFacts } = await import("@/lib/channex-listing.server");
        // Fatos da API do anfitrião (como chegar, tarefas de saída, cômodos) não se perdem na releitura.
        const facts = buildListingFacts(meta, settings, pub, rr?.normalized?.host_listing ?? null);
        const { error: saveError } = await admin
          .from("property_listing_raw_data")
          .update({
            ...(fresh ? { raw_settings: fresh } : {}),
            normalized: { ...(rr?.normalized ?? {}), facts, ...structuredListing(vigentes, Boolean(rr?.normalized?.cohosts?.length)) },
            updated_at: new Date().toISOString(),
          } as never)
          .eq("property_id", propertyId);
        if (saveError) throw new Error(saveError.message);
      }
    } catch (e) {
      listingsRead.delete(targetListingId);
      console.error("[channex-entity-sync] substituição integral", propertyId, e);
    }
    listingsUpdated += 1;
  }

  // Auto-cura: todo anúncio ativo precisa do app Messages, senão as mensagens do Airbnb nunca chegam.
  const { healMissingMessagesApps } = await import("@/lib/channex-messages-app.server");
  await healMissingMessagesApps(admin).catch((e) => console.error("[entity-sync] messages heal", e));
  // Fase 39: conferência periódica do Preço Básico × menor diária (só na rodada do cron, para não multiplicar
  // leituras da Channex a cada webhook). Divergência em qualquer sentido é corrigida; nunca lança.
  if (opts.force) {
    try {
      const { alignAllFullModeListings } = await import("@/lib/channex-pricing-align.server");
      await alignAllFullModeListings(opts.source ?? "cron");
    } catch (e) {
      /* silent — base price alignment never breaks the entity sync */
      console.warn("[entity-sync] alinhamento do Preço Básico", e instanceof Error ? e.message : String(e));
    }
  }
  return { entities: recs.length, changed: changedRecs.length, renamedRoomTypes: renamed, listingsUpdated, listingsRead: [...listingsRead] };
}

/** País/estado/cidade da propriedade da Channex que faltam no imóvel (pura). Só campos vazios; nada a mudar ⇒ null. */
export function missingLocationPatch(
  prop: { city: string | null; state: string | null; country: string | null },
  cx: { city?: unknown; state?: unknown; country?: unknown } | null,
): { city?: string; state?: string; country?: string } | null {
  if (!cx) return null;
  const val = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : null);
  const empty = (v: string | null) => !v || !v.trim();
  const patch: { city?: string; state?: string; country?: string } = {};
  const country = val(cx.country);
  const state = val(cx.state);
  const city = val(cx.city);
  if (empty(prop.country) && country) patch.country = country;
  if (empty(prop.state) && state) patch.state = state;
  if (empty(prop.city) && city) patch.city = city;
  return Object.keys(patch).length ? patch : null;
}

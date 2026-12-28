import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { isSyncAlertAccount } from "@/lib/sync-alert-accounts";

// ---------------------------------------------------------------------------
// Anúncios do Airbnb da conta (ficha do proprietário → aba Imóveis).
//
// Somente leitura no canal: nunca envia calendário, preço ou disponibilidade.
// "Desativar" = parar de sincronizar; os dados já importados ficam guardados.
// ---------------------------------------------------------------------------

const Base = z.object({ accountOwnerId: z.string().uuid().optional().nullable() });
const WithChannel = Base.extend({
  channelId: z.string().min(8).max(64).optional().nullable(),
  /** true = ReSincronizar: consulta a Channex ao vivo. Senão o catálogo vem do cache local. */
  live: z.boolean().optional(),
});

type AirbnbAccountListing = {
  listingId: string;
  title: string;
  city: string | null;
  channelId: string;
  imported: boolean;
  paused: boolean;
  propertyId: string | null;
  /** Importado, mas não aparece mais no Airbnb (só sinalizado; nada é arquivado ou apagado). */
  notFound: boolean;
  /** "Proprietário(a)" do imóvel já importado (para mostrar na lista). */
  ownerName: string | null;
  ownerPhone: string | null;
  ownerPhoneCountry: string | null;
  /** Foto EXTERNA do anúncio no Airbnb (og:image em cache). A foto do imóvel importado vem de `getPropertyCovers`, pelo `propertyId`. */
  externalImageUrl: string | null;
  /** Endereço completo do imóvel já importado (anúncio solto só tem a cidade). */
  address: string | null;
};

async function ctx(
  supabase: Parameters<
    typeof import("@/lib/account-scope.server").resolveAuthorizedAccountOwnerId
  >[0],
  userId: string,
  accountOwnerId: string | null | undefined,
) {
  const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
  const accountId = await resolveAuthorizedAccountOwnerId(supabase, userId, accountOwnerId);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return { accountId, admin: supabaseAdmin };
}

/* Imóveis da conta que o próprio usuário enxerga (regras do banco aplicadas
   com o login dele): membro com imóveis atribuídos só vê os seus. */
async function visiblePropertyIds(
  supabase: { from: (t: "properties") => any }, // eslint-disable-line @typescript-eslint/no-explicit-any
  accountId: string,
): Promise<Set<string>> {
  const { data } = await supabase.from("properties").select("id").eq("owner_id", accountId);
  return new Set(((data ?? []) as Array<{ id: string }>).map((r) => r.id));
}

/** Desconectar/reativar uma conta do Airbnb arquiva ou devolve imóveis: só o titular da conta pode. */
/** Conta do Airbnb é da EMPRESA (28/12/2026): conectar, reativar e desconectar só titular, sócio ou administrador. */
async function assertAccountOwner(userId: string, accountId: string) {
  const { assertCompanyManager } = await import("@/lib/account-management.server");
  await assertCompanyManager(userId, accountId);
}

/** Todos os anúncios dos canais do Airbnb já conectados à conta. */
type Admin = Awaited<ReturnType<typeof ctx>>["admin"];

const NO_OWNER = {
  ownerName: null,
  ownerPhone: null,
  ownerPhoneCountry: null,
  externalImageUrl: null,
  address: null,
};

/** Busca a capa dos anúncios soltos que ainda não têm (no máximo 24 por chamada, 6 de cada vez). */
async function fillLooseCovers(
  out: AirbnbAccountListing[],
  payloads: Map<string, Record<string, unknown>>,
) {
  const todo = out.filter((l) => !l.imported && !l.externalImageUrl && !coverTried.has(l.listingId)).slice(0, 24);
  if (todo.length === 0) return;
  const { fetchListingCover } = await import("@/lib/airbnb-cover.server");
  const { saveRawRecords } = await import("@/lib/channex-raw.server");
  for (let i = 0; i < todo.length; i += 6) {
    await Promise.all(
      todo.slice(i, i + 6).map(async (l) => {
        const cover = await fetchListingCover(l.listingId).catch(() => null);
        l.externalImageUrl = cover;
        if (!cover) coverTried.add(l.listingId);
        if (cover)
          await saveRawRecords([
            {
              entity_type: "channel_listing",
              channex_id: l.listingId,
              parent_id: l.channelId,
              payload: { ...(payloads.get(l.listingId) ?? { id: l.listingId, title: l.title }), _cover: cover },
              source: "airbnb-accounts",
            },
          ]).catch(() => 0);
      }),
    );
  }
}
/** Anúncios sem capa no Airbnb nesta instância (evita tentar de novo a cada abertura). */
const coverTried = new Set<string>();

async function loadInventory(
  admin: Admin,
  accountId: string,
  onlyChannelId?: string | null,
  live = false,
) {
  const { data: rows } = await admin
    .from("property_listing_raw_data")
    .select("property_id, airbnb_listing_id, channex_channel_id, sync_paused_at, listing_meta")
    .eq("owner_id", accountId);
  // Contas do Airbnb conectadas (várias por conta do sistema); `onlyChannelId` = uma só.
  const { activeChannelIds } = await import("@/lib/airbnb-accounts.server");
  const all = await activeChannelIds(admin, accountId);
  const channels = onlyChannelId ? all.filter((c) => c === onlyChannelId) : all;
  if (channels.length === 0) {
    return { connected: false, listings: [] as AirbnbAccountListing[] };
  }
  // channex_twin_links ainda não está nos tipos gerados.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const raw = admin as unknown as { from: (t: string) => any };
  const { data: twins } = await raw
    .from("channex_twin_links")
    .select("property_id, twin_listing_id")
    .eq("owner_id", accountId)
    .eq("status", "active");
  const byListing = new Map(
    (rows ?? []).filter((r) => r.airbnb_listing_id).map((r) => [String(r.airbnb_listing_id), r]),
  );
  const twinOf = new Map<string, string>(
    ((twins ?? []) as Array<{ property_id: string; twin_listing_id: string }>).map((t) => [
      String(t.twin_listing_id),
      t.property_id,
    ]),
  );
  const { channexGet } = await import("@/lib/channex-listing.server");
  const { saveRawRecords } = await import("@/lib/channex-raw.server");
  type Meta = Record<string, unknown>;
  const out: AirbnbAccountListing[] = [];
  const payloadById = new Map<string, Meta>();
  for (const channelId of channels) {
    // Catálogo: do cache local (`channex_raw_records`); ao vivo só no ReSincronizar
    // (ou quando a conta acabou de ser conectada e ainda não tem cache).
    let values: Meta[] = [];
    let fromLive = false;
    if (!live) {
      const { data: cached } = await raw
        .from("channex_raw_records")
        .select("payload")
        .eq("entity_type", "channel_listing")
        .eq("parent_id", channelId);
      values = ((cached ?? []) as Array<{ payload: Meta }>).map((c) => c.payload);
    }
    if (live || values.length === 0) {
      const res = await channexGet<{
        data: { listing_id_dictionary: { values: Meta[] } };
      }>(`/channels/${channelId}/action/listings`);
      values = res.data?.listing_id_dictionary?.values ?? [];
      fromLive = true;
      await saveRawRecords(
        values
          .filter((m) => m?.id != null)
          .map((m) => ({
            entity_type: "channel_listing",
            channex_id: String(m.id),
            parent_id: channelId,
            payload: m,
            source: "airbnb-accounts",
          })),
      ).catch(() => 0);
    }
    const seen = new Set<string>();
    for (const m of values) {
      const id = String(m.id);
      seen.add(id);
      payloadById.set(id, m);
      const row = byListing.get(id);
      out.push({
        listingId: id,
        title: String(m.title ?? `Anúncio ${id}`),
        city: m.city ? String(m.city) : null,
        channelId,
        imported: !!row || twinOf.has(id),
        paused: !!row?.sync_paused_at,
        propertyId: row?.property_id ?? twinOf.get(id) ?? null,
        notFound: false,
        ...NO_OWNER,
        externalImageUrl: typeof m._cover === "string" ? m._cover : null,
      });
    }
    // Importado que sumiu do Airbnb: só sinaliza ("Não encontrado no Airbnb"). Nunca arquiva nem apaga.
    if (fromLive) {
      const mine = (rows ?? []).filter(
        (r) => r.airbnb_listing_id && r.channex_channel_id === channelId,
      );
      const goneIds = mine
        .filter((r) => !seen.has(String(r.airbnb_listing_id)))
        .map((r) => r.property_id);
      const backIds = mine
        .filter((r) => seen.has(String(r.airbnb_listing_id)))
        .map((r) => r.property_id);
      if (goneIds.length > 0)
        await raw
          .from("property_listing_raw_data")
          .update({ not_found_at: new Date().toISOString() })
          .in("property_id", goneIds)
          .is("not_found_at", null);
      if (backIds.length > 0)
        await raw
          .from("property_listing_raw_data")
          .update({ not_found_at: null })
          .in("property_id", backIds);
      for (const r of mine) {
        const id = String(r.airbnb_listing_id);
        if (seen.has(id)) continue;
        const meta = (r.listing_meta ?? {}) as Meta;
        out.push({
          listingId: id,
          title: String(meta.title ?? `Anúncio ${id}`),
          city: meta.city ? String(meta.city) : null,
          channelId,
          imported: true,
          paused: !!r.sync_paused_at,
          propertyId: r.property_id,
          notFound: true,
          ...NO_OWNER,
        });
      }
    }
  }
  // Capa dos anúncios ainda não importados: lida uma vez do Airbnb (og:image, custo zero)
  // e guardada no cache do catálogo (`_cover`); `null` guardado = não tentar de novo.
  await fillLooseCovers(out, payloadById).catch((e) => console.error("[inventory] capas", e));
  // Proprietário de cada imóvel já importado.
  const propIds = [...new Set(out.map((l) => l.propertyId).filter(Boolean) as string[])];
  if (propIds.length > 0) {
    const { data: props } = await admin
      .from("properties")
      .select("id, owner_contact_id, address")
      .in("id", propIds);
    const propById = new Map((props ?? []).map((p) => [p.id, p]));
    for (const l of out) {
      const p = l.propertyId ? propById.get(l.propertyId) : undefined;
      if (!p) continue;
      l.address = p.address ?? null;
    }
    const ownerIds = [
      ...new Set((props ?? []).map((p) => p.owner_contact_id).filter(Boolean) as string[]),
    ];
    const { data: owners } = ownerIds.length
      ? await admin
          .from("property_owners")
          .select("id, name, trade_name, phone, phone_country")
          .in("id", ownerIds)
          // Only contacts of this account: owner_contact_id is not account-bound in the schema.
          .eq("account_owner_id", accountId)
      : {
          data: [] as Array<{
            id: string;
            name: string | null;
            trade_name: string | null;
            phone: string | null;
            phone_country: string | null;
          }>,
        };
    const ownerById = new Map((owners ?? []).map((o) => [o.id, o]));
    const ownerOfProp = new Map(
      (props ?? []).map((p) => [
        p.id,
        p.owner_contact_id ? ownerById.get(p.owner_contact_id) : undefined,
      ]),
    );
    for (const l of out) {
      const o = l.propertyId ? ownerOfProp.get(l.propertyId) : undefined;
      if (!o) continue;
      l.ownerName = String(o.trade_name || o.name || "") || null;
      l.ownerPhone = o.phone ?? null;
      l.ownerPhoneCountry = o.phone_country ?? null;
    }
  }
  return { connected: true, listings: out };
}

export const parseListAirbnbAccountListings = (i: unknown) => WithChannel.parse(i);
export const listAirbnbAccountListings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListAirbnbAccountListings)
  .handler(async ({ data, context }) => runListAirbnbAccountListings(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runListAirbnbAccountListings = createServerOnlyFn(async (data: ReturnType<typeof parseListAirbnbAccountListings>, context: ScreenContext) => {
    const { accountId, admin } = await ctx(context.supabase, context.userId, data.accountOwnerId);
    const inv = await loadInventory(admin, accountId, data.channelId, data.live === true);
    // Membro com imóveis atribuídos só vê os anúncios desses imóveis.
    const visible = await visiblePropertyIds(context.supabase as never, accountId);
    const { count } = await admin
      .from("properties")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", accountId);
    const seesAll = (count ?? 0) <= visible.size;
    return {
      ...inv,
      listings: inv.listings.filter((l) =>
        l.propertyId ? visible.has(l.propertyId) : seesAll,
      ),
    };
  });


/** Contas do Airbnb conectadas à conta do sistema (com quantos anúncios têm e quantos já foram importados). */
export const parseListAirbnbAccounts = (i: unknown) => Base.parse(i);
export const listAirbnbAccounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListAirbnbAccounts)
  .handler(async ({ data, context }) => runListAirbnbAccounts(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runListAirbnbAccounts = createServerOnlyFn(async (data: ReturnType<typeof parseListAirbnbAccounts>, context: ScreenContext) => {
    const { accountId, admin } = await ctx(context.supabase, context.userId, data.accountOwnerId);
    const { listAccounts } = await import("@/lib/airbnb-accounts.server");
    const { hasMemberPermission } = await import("@/lib/member-permissions.server");
    const claim = await hasMemberPermission(context.supabase as never, context.userId, accountId, "clients_manage");
    return listAccounts(admin, accountId, claim);
  });


/** "Conectar conta": devolve o endereço do IFrame da Channex onde a pessoa autoriza o Airbnb. */
export const startAirbnbConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    Base.extend({ reauthChannelId: z.string().min(8).max(64).optional().nullable() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { accountId, admin } = await ctx(context.supabase, context.userId, data.accountOwnerId);
    await assertAccountOwner(context.userId, accountId);
    const { startConnect, registry } = await import("@/lib/airbnb-accounts.server");
    if (data.reauthChannelId) {
      const mine = await registry(admin, accountId, true);
      if (!mine.some((r) => r.channex_channel_id === data.reauthChannelId))
        throw new Error("Conta do Airbnb não encontrada.");
    }
    return startConnect(context.userId, data.reauthChannelId ?? undefined);
  });

/**
 * Reconectar conta existente: confere se a autorização voltou a valer; se sim, reativa a conta
 * e retoma o que a desconexão pausou. Enquanto não autorizar, devolve `authorized: false`.
 */
export const checkAirbnbReconnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => Base.extend({ channelId: z.string().min(8).max(64) }).parse(i))
  .handler(async ({ data, context }) => {
    const { accountId, admin } = await ctx(context.supabase, context.userId, data.accountOwnerId);
    await assertAccountOwner(context.userId, accountId);
    const { registry, accountAuthorized, reactivate } =
      await import("@/lib/airbnb-accounts.server");
    const mine = await registry(admin, accountId, true);
    const row = mine.find((r) => r.channex_channel_id === data.channelId);
    if (!row) throw new Error("Conta do Airbnb não encontrada.");
    if (!(await accountAuthorized(data.channelId))) return { authorized: false as const };
    const res =
      row.status === "active"
        ? { resumed: 0, chatPending: 0 }
        : await reactivate(admin, accountId, data.channelId);
    return { authorized: true as const, ...res };
  });

/** Consulta se a conta nova já foi autorizada; se sim, registra e devolve. */
export const detectAirbnbConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => Base.extend({ baseline: z.array(z.string()).max(500) }).parse(i))
  .handler(async ({ data, context }) => {
    const { accountId, admin } = await ctx(context.supabase, context.userId, data.accountOwnerId);
    await assertAccountOwner(context.userId, accountId);
    const { requireMemberPermission } = await import("@/lib/member-permissions.server");
    await requireMemberPermission(context.supabase as never, context.userId, accountId, "clients_manage");
    const { detectNew } = await import("@/lib/airbnb-accounts.server");
    return detectNew(admin, accountId, data.baseline, context.userId);
  });

/** Desconectar: desliga o chat, pausa a sincronização e arquiva os imóveis. Não toca no canal da Channex. */
export const parseDisconnectAirbnbAccount = (i: unknown) => Base.extend({ channelId: z.string().min(8).max(64) }).parse(i);
export const disconnectAirbnbAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseDisconnectAirbnbAccount)
  .handler(async ({ data, context }) => runDisconnectAirbnbAccount(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runDisconnectAirbnbAccount = createServerOnlyFn(async (data: ReturnType<typeof parseDisconnectAirbnbAccount>, context: ScreenContext) => {
    const { accountId, admin } = await ctx(context.supabase, context.userId, data.accountOwnerId);
    await assertAccountOwner(context.userId, accountId);
    const { disconnect } = await import("@/lib/airbnb-accounts.server");
    const result = await disconnect(admin, accountId, data.channelId);
    // M5.2: as gravações deste arquivo usam o cliente de serviço, que a trilha automática do banco ignora; o autor é
    // registrado aqui, sem dado da conta conectada.
    await (await import("@/lib/audit-log.server")).writeAuditLog("airbnb-account", {
      action: "airbnb.account_disconnected",
      user_id: context.userId,
      table_name: "airbnb_accounts",
      record_id: null,
      metadata: { account_owner_id: accountId },
    });
    return result;
  });


const slugify = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "imovel";

/**
 * Jornada do novo assinante (13/12/2026): importar não cobra; a cobrança conta só imóvel ATIVADO
 * (`properties.activated_at`). Na conta que já tem assinatura (depois do passo a passo), importar ou vincular
 * um anúncio continua entrando na cobrança na hora, como antes: o imóvel já nasce ativado.
 */
async function markActivatedIfSubscribed(admin: Admin, propertyId: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = admin as any;
  const { data: prop } = await db.from("properties").select("owner_id").eq("id", propertyId).maybeSingle();
  if (!prop?.owner_id) return;
  const { stripeEnv } = await import("@/lib/billing/stripe.server");
  const { data: subs } = await db
    .from("subscriptions")
    .select("id")
    .eq("user_id", prop.owner_id)
    .eq("environment", stripeEnv())
    .not("stripe_subscription_id", "is", null)
    .in("status", ["active", "past_due", "trialing", "unpaid"])
    .limit(1);
  if (!(subs ?? []).length) return;
  const { data: marked, error } = await db
    .from("properties")
    .update({ activated_at: new Date().toISOString() })
    .eq("id", propertyId)
    .is("activated_at", null)
    .select("id");
  if (error) {
    if (!/activated_at|42703/.test(`${error.code ?? ""} ${error.message ?? ""}`))
      console.warn("[link] ativação do imóvel", propertyId, error.message);
    return;
  }
  // A quantidade da assinatura acompanha a ativação (o gatilho do banco só vê o anúncio entrar, antes da ativação).
  if ((marked ?? []).length) {
    const { enqueueBillingSync } = await import("@/lib/billing/billing-sync.server");
    await enqueueBillingSync(prop.owner_id);
  }
}

/**
 * Depois de ler o anúncio: liga o chat (app Messages) e confere se há rate plan na Channex.
 * Chat falhou → "pendente de chat" (há retentativa); sem rate plan → "pendente de configuração".
 */
async function finishLinked(
  admin: Admin,
  propertyId: string,
  title: string,
): Promise<Array<{ propertyId: string; title: string; kind: "chat" | "config" }>> {
  const { enableChat } = await import("@/lib/airbnb-accounts.server");
  const pending: Array<{ propertyId: string; title: string; kind: "chat" | "config" }> = [];
  // Pipeline ativo do imóvel recém-vinculado (idempotente: se a ingestão já geocodificou, não consulta de novo).
  {
    const { runPropertyDataPipeline } = await import("@/lib/property-sync-pipeline.server");
    await runPropertyDataPipeline(propertyId, { source: "vinculo" }).catch((e) => console.warn("[link] pipeline do imóvel", e));
  }
  if (!(await enableChat(admin, propertyId)).ok) pending.push({ propertyId, title, kind: "chat" });
  await markActivatedIfSubscribed(admin, propertyId);
  // Sem rate plan na Channex: "pendente de configuração" — nenhum ARI é enviado, nada é mapeado.
  const { data: rp } = await admin
    .from("property_listing_raw_data")
    .select("channex_rate_plan_id")
    .eq("property_id", propertyId)
    .maybeSingle();
  if (!rp?.channex_rate_plan_id) pending.push({ propertyId, title, kind: "config" });
  else {
    // Unidade ainda não mapeada nunca fica zerada (a ferramenta de preços recusaria a unidade).
    const { seedIfUnmapped } = await import("@/lib/channex-full-connect.server");
    await seedIfUnmapped(propertyId).catch((e) => console.error("[link] seed", e));
  }
  return pending;
}

type InvListing = Awaited<ReturnType<typeof loadInventory>>["listings"][number];
type PendingKind = Array<{ propertyId: string; title: string; kind: "chat" | "config" }>;

/** Cria o imóvel de UM anúncio novo e importa os dados; não deixa imóvel "vazio" se a leitura falhar. */
async function createFromListing(
  admin: Admin,
  accountId: string,
  l: InvListing,
  ownerId: string,
): Promise<{ propertyId: string; title: string; pending: PendingKind }> {
  let propertyId: string | null = null;
  try {
    const slug = `${slugify(l.title)}-${crypto.randomUUID().slice(0, 6)}`;
    const { data: ins, error } = await admin
      .from("properties")
      .insert({
        owner_id: accountId,
        owner_contact_id: ownerId,
        name: l.title,
        slug,
        city: l.city,
        published: false,
        guide_created: true,
        airbnb_listing_url: `https://www.airbnb.com.br/rooms/${l.listingId}`,
      } as never)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    propertyId = ins.id as string;
    const { syncAccountListing } = await import("@/lib/channex-listing.server");
    await syncAccountListing({
      listingId: l.listingId,
      channelId: l.channelId,
      propertyId,
      ownerId: accountId,
      newProperty: true,
    });
    return { propertyId, title: l.title, pending: await finishLinked(admin, propertyId, l.title) };
  } catch (e) {
    if (propertyId) await admin.from("properties").delete().eq("id", propertyId);
    throw e;
  }
}

/**
 * Liga um imóvel JÁ EXISTENTE (sem integração) a um anúncio livre. O imóvel, o proprietário, o guia e o
 * histórico continuam como estão; só passa a receber os dados e o chat do anúncio.
 */
async function linkExisting(
  admin: Admin,
  accountId: string,
  propertyId: string,
  listingId: string,
): Promise<{ title: string; propertyName: string; pending: PendingKind; channexPropertyId: string | null }> {
  const { data: prop } = await admin
    .from("properties")
    .select("id, name, archived_at")
    .eq("id", propertyId)
    .eq("owner_id", accountId)
    .maybeSingle();
  if (!prop || prop.archived_at) throw new Error("Imóvel não encontrado.");
  const { data: existing } = await admin
    .from("property_listing_raw_data")
    .select("airbnb_listing_id")
    .eq("property_id", propertyId)
    .maybeSingle();
  if (existing?.airbnb_listing_id)
    throw new Error("Este imóvel já está sincronizado com o Airbnb.");

  const inv = await loadInventory(admin, accountId);
  const listing = inv.listings.find((l) => l.listingId === listingId);
  if (!listing || listing.notFound) throw new Error("Anúncio não encontrado no Airbnb.");
  if (listing.imported) throw new Error("Este anúncio já está ligado a outro imóvel.");

  // Rechecagem direta no banco: o `imported` acima vem de leitura anterior e pode estar velho
  // se outro operador vinculou este anúncio agora há pouco.
  const { data: dup } = await admin
    .from("property_listing_raw_data")
    .select("property_id")
    .eq("airbnb_listing_id", listing.listingId)
    .maybeSingle();
  if (dup && dup.property_id !== propertyId) {
    throw new Error("Este anúncio já foi vinculado a outro imóvel.");
  }

  const { syncAccountListing } = await import("@/lib/channex-listing.server");
  await syncAccountListing({
    listingId: listing.listingId,
    channelId: listing.channelId,
    propertyId,
    ownerId: accountId,
  });
  // Mantém o link do anúncio no imóvel só se ele ainda não tiver um (nunca troca o que já existe).
  await admin
    .from("properties")
    .update({ airbnb_listing_url: `https://www.airbnb.com.br/rooms/${listing.listingId}` } as never)
    .eq("id", propertyId)
    .or("airbnb_listing_url.is.null,airbnb_listing_url.eq.");
  const pending = await finishLinked(admin, propertyId, prop.name as string);
  // Código da unidade na Channex: é o que a ferramenta de precificação usa para importar o anúncio.
  const { data: cxRow } = await admin
    .from("property_listing_raw_data")
    .select("channex_property_id")
    .eq("property_id", propertyId)
    .maybeSingle();
  return {
    title: listing.title,
    propertyName: prop.name as string,
    pending,
    channexPropertyId: ((cxRow as { channex_property_id?: string } | null)?.channex_property_id ?? null) as string | null,
  };
}

/**
 * Cria o imóvel de cada anúncio novo e importa os dados. Cada anúncio traz o SEU proprietário
 * (lista "de → para"); com um só proprietário para todos, basta repetir o `ownerId` em cada item.
 */
export const parseImportAirbnbListings = (i: unknown) =>
    Base.extend({
      items: z
        .array(z.object({ listingId: z.string().min(3).max(40), ownerId: z.string().uuid() }))
        .min(1)
        .max(100),
    }).parse(i);
export const importAirbnbListings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseImportAirbnbListings)
  .handler(async ({ data, context }) => runImportAirbnbListings(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runImportAirbnbListings = createServerOnlyFn(async (data: ReturnType<typeof parseImportAirbnbListings>, context: ScreenContext) => {
    const { accountId, admin } = await ctx(context.supabase, context.userId, data.accountOwnerId);
    {
      // A permissão precisa valer NA CONTA ESCOLHIDA: `enforce` abaixo resolve a primeira conta da
      // pessoa, então sozinho deixava usar a permissão de uma conta para criar imóveis em outra.
      const { requireMemberPermission } = await import("@/lib/member-permissions.server");
      await requireMemberPermission(context.supabase as never, context.userId, accountId, "clients_manage");
    }
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(context.userId, "stakeholders.vinculo-imovel");
    // Todo proprietário citado precisa ser da conta; anúncio repetido vale uma vez só.
    const ownerIds = [...new Set(data.items.map((i) => i.ownerId))];
    const { data: ows } = await admin
      .from("property_owners")
      .select("id")
      .in("id", ownerIds)
      .eq("account_owner_id", accountId);
    if ((ows ?? []).length !== ownerIds.length) throw new Error("Proprietário não encontrado.");
    const ownerOf = new Map<string, string>();
    for (const i of data.items) if (!ownerOf.has(i.listingId)) ownerOf.set(i.listingId, i.ownerId);

    // Só importa o que realmente existe nos canais da conta e ainda não foi importado.
    const inv = await loadInventory(admin, accountId);
    const todo = inv.listings.filter((l) => ownerOf.has(l.listingId) && !l.imported);
    let imported = 0;
    const failed: Array<{ title: string; error: string }> = [];
    // Importado, mas ainda não 100% ativo: chat (Messages) ou tarifa/rate plan na Channex.
    const pending: Array<{ propertyId: string; title: string; kind: "chat" | "config" }> = [];
    for (const l of todo) {
      try {
        const r = await createFromListing(admin, accountId, l, ownerOf.get(l.listingId) as string);
        imported += 1;
        await (await import("@/lib/audit-log.server")).writeAuditLog("airbnb-account", {
          action: "airbnb.listing_imported",
          user_id: context.userId,
          table_name: "properties",
          record_id: r.propertyId,
          metadata: { listing_id: l.listingId, account_owner_id: accountId },
        });
        await (await import("@/lib/channex-full-connect.server")).setFullConnectConductor(r.propertyId, context.userId).catch(() => { /* silent — full connect conductor assignment is best-effort audit marker */ });
        pending.push(...r.pending);
      } catch (e) {
        const raw = e instanceof Error ? e.message : String(e);
        failed.push({
          title: l.title,
          error: /já foi vinculado/i.test(raw)
            ? "anúncio já vinculado a outro imóvel"
            : "não foi possível ler o anúncio no Airbnb",
        });
      }
    }
    return { imported, failed, pending };
  });


/** Imóveis da conta que ainda não estão ligados a nenhum anúncio do Airbnb. */
export type UnsyncedProperty = {
  id: string;
  name: string;
  city: string | null;
  ownerName: string | null;
  ownerPhone: string | null;
  ownerPhoneCountry: string | null;
  /** Endereço completo (mockups de sincronizar: "foto + endereço completo"). */
  address: string | null;
};

/**
 * "Sincronizar imóvel existente": quais imóveis estão sem integração e se existe anúncio
 * disponível para ligar. `blocking` só é true quando dá para sincronizar de verdade (há conta
 * do Airbnb conectada E anúncio livre) — assim o aviso obrigatório nunca prende quem não tem o que fazer.
 */
export const parseListUnsyncedProperties = (i: unknown) => Base.parse(i);
export const listUnsyncedProperties = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListUnsyncedProperties)
  .handler(async ({ data, context }) => runListUnsyncedProperties(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runListUnsyncedProperties = createServerOnlyFn(async (data: ReturnType<typeof parseListUnsyncedProperties>, context: ScreenContext) => {
    const { accountId, admin } = await ctx(context.supabase, context.userId, data.accountOwnerId);
    // Segurança (26/12/2026): a tela só mostra esta lista a quem pode vincular imóveis; o servidor confere o mesmo.
    // Sem a permissão a resposta é vazia (não é erro: o aviso simplesmente não se aplica a essa pessoa).
    const { checkAccess } = await import("@/lib/permissions/permission.enforce.server");
    const gate = await checkAccess(context.userId, "tenant.stakeholders.proprietarios.imoveis", {
      required: "WRITE",
      operation: "stakeholders.vinculo-imovel",
    });
    if (!gate.allowed && gate.enforced) {
      return {
        properties: [] as UnsyncedProperty[],
        availableListings: 0,
        blocking: false,
        alert: isSyncAlertAccount(accountId),
      };
    }
    const baseQ = () =>
      admin
        .from("properties")
        .select("id, name, city, address, owner_contact_id")
        .eq("owner_id", accountId)
        .is("archived_at", null);
    // "Não sincronizar este imóvel": quem foi dispensado não trava o painel nem entra no alerta.
    const first = await baseQ().is("sync_dismissed_at", null);
    const propsErr = first.error;
    let props = first.data;
    // Banco ainda sem a coluna (migração pendente): não esconde o aviso — lista sem o filtro de dispensados.
    if (
      propsErr &&
      /sync_dismissed_at|42703/.test(`${propsErr.code ?? ""} ${propsErr.message ?? ""}`)
    ) {
      props = (await baseQ()).data;
    }
    const visible = await visiblePropertyIds(context.supabase, accountId);
    props = (props ?? []).filter((p) => visible.has(p.id));
    const ids = props.map((p) => p.id);
    // Alerta de "imóveis sem sincronização": só contas da lista (hoje, só a Sigma). Decidido AQUI no servidor.
    const alert = isSyncAlertAccount(accountId);
    const empty = {
      properties: [] as UnsyncedProperty[],
      availableListings: 0,
      blocking: false,
      alert,
    };
    if (ids.length === 0) return empty;
    // channex_twin_links ainda não está nos tipos gerados.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const raw = admin as unknown as { from: (t: string) => any };
    const [{ data: linked }, { data: twins }] = await Promise.all([
      admin
        .from("property_listing_raw_data")
        .select("property_id")
        .in("property_id", ids)
        .not("airbnb_listing_id", "is", null),
      raw
        .from("channex_twin_links")
        .select("property_id")
        .eq("owner_id", accountId)
        .eq("status", "active"),
    ]);
    const done = new Set<string>([
      ...(linked ?? []).map((r) => r.property_id as string),
      ...((twins ?? []) as Array<{ property_id: string }>).map((t) => t.property_id),
    ]);
    const todo = (props ?? []).filter((p) => !done.has(p.id));
    if (todo.length === 0) return empty;
    const ownerIds = [...new Set(todo.map((p) => p.owner_contact_id).filter(Boolean) as string[])];
    const { data: owners } = ownerIds.length
      ? await admin
          .from("property_owners")
          .select("id, name, trade_name, phone, phone_country")
          .in("id", ownerIds)
          .eq("account_owner_id", accountId)
      : {
          data: [] as Array<{
            id: string;
            name: string | null;
            trade_name: string | null;
            phone: string | null;
            phone_country: string | null;
          }>,
        };
    const ownerById = new Map((owners ?? []).map((o) => [o.id, o]));
    const properties: UnsyncedProperty[] = todo
      .map((p) => {
        const o = p.owner_contact_id ? ownerById.get(p.owner_contact_id) : undefined;
        return {
          id: p.id,
          name: p.name as string,
          city: (p.city as string | null) ?? null,
          address: ((p as { address?: string | null }).address as string | null) ?? null,
          ownerName: o ? String(o.trade_name || o.name || "") || null : null,
          ownerPhone: o?.phone ?? null,
          ownerPhoneCountry: o?.phone_country ?? null,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    // Anúncio livre no catálogo (cache local). Falha na consulta nunca bloqueia ninguém.
    let availableListings = 0;
    try {
      const inv = await loadInventory(admin, accountId);
      availableListings = inv.listings.filter((l) => !l.imported && !l.notFound).length;
    } catch {
      availableListings = 0;
    }
    return { properties, availableListings, blocking: availableListings > 0, alert };
  });


/**
 * Imóveis da conta que foram dispensados do aviso ("Não sincronizar"). A lista de Imóveis usa isto
 * para mostrar a marca e o item "Voltar a sincronizar". Qualquer falha (ex.: coluna ainda não
 * criada) vira lista vazia — nunca derruba a tela.
 */
export const parseListSyncDismissedProperties = (i: unknown) => Base.parse(i);
export const listSyncDismissedProperties = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListSyncDismissedProperties)
  .handler(async ({ data, context }) => runListSyncDismissedProperties(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runListSyncDismissedProperties = createServerOnlyFn(async (data: ReturnType<typeof parseListSyncDismissedProperties>, context: ScreenContext) => {
    const { accountId, admin } = await ctx(context.supabase, context.userId, data.accountOwnerId);
    const { data: rows, error } = await admin
      .from("properties")
      .select("id")
      .eq("owner_id", accountId)
      .not("sync_dismissed_at", "is", null);
    if (error) return { ids: [] as string[] };
    const visible = await visiblePropertyIds(context.supabase, accountId);
    return { ids: (rows ?? []).map((r) => r.id as string).filter((id) => visible.has(id)) };
  });


/**
 * "Não sincronizar este imóvel" (e Desfazer): dispensa o imóvel do aviso obrigatório e do alerta de
 * imóveis sem sincronização. Não arquiva nem apaga nada; `dismissed: false` volta ao normal.
 */
export const parseSetPropertySyncDismissed = (i: unknown) =>
    Base.extend({ propertyId: z.string().uuid(), dismissed: z.boolean() }).parse(i);
export const setPropertySyncDismissed = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSetPropertySyncDismissed)
  .handler(async ({ data, context }) => runSetPropertySyncDismissed(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSetPropertySyncDismissed = createServerOnlyFn(async (data: ReturnType<typeof parseSetPropertySyncDismissed>, context: ScreenContext) => {
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(context.userId, "stakeholders.vinculo-imovel", { propertyId: data.propertyId });
    const { accountId, admin } = await ctx(context.supabase, context.userId, data.accountOwnerId);
    const { error } = await admin
      .from("properties")
      .update({ sync_dismissed_at: data.dismissed ? new Date().toISOString() : null })
      .eq("id", data.propertyId)
      .eq("owner_id", accountId);
    if (error) throw new Error(error.message);
    await (await import("@/lib/audit-log.server")).writeAuditLog("airbnb-account", {
      action: "airbnb.sync_notice_changed",
      user_id: context.userId,
      table_name: "properties",
      record_id: data.propertyId,
      metadata: { dismissed: data.dismissed },
    });
    return { ok: true as const };
  });


/**
 * Sincroniza um imóvel JÁ EXISTENTE (sem integração) com um anúncio do Airbnb.
 * Mesmo caminho da importação, mas sem criar imóvel: o imóvel, o proprietário, o guia e o
 * histórico continuam como estão; só passa a receber os dados e o chat do anúncio.
 */
export const parseSyncExistingProperty = (i: unknown) =>
    Base.extend({ propertyId: z.string().uuid(), listingId: z.string().min(3).max(40) }).parse(i);
export const syncExistingProperty = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSyncExistingProperty)
  .handler(async ({ data, context }) => runSyncExistingProperty(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSyncExistingProperty = createServerOnlyFn(async (data: ReturnType<typeof parseSyncExistingProperty>, context: ScreenContext) => {
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(context.userId, "stakeholders.vinculo-imovel", { propertyId: data.propertyId });
    const { accountId, admin } = await ctx(context.supabase, context.userId, data.accountOwnerId);
    const r = await linkExisting(admin, accountId, data.propertyId, data.listingId);
    await (await import("@/lib/channex-full-connect.server")).setFullConnectConductor(data.propertyId, context.userId).catch(() => { /* silent — full connect conductor assignment is best-effort audit marker */ });
    await (await import("@/lib/audit-log.server")).writeAuditLog("airbnb-account", {
      action: "airbnb.listing_linked",
      user_id: context.userId,
      table_name: "properties",
      record_id: data.propertyId,
      metadata: { listing_id: data.listingId, account_owner_id: accountId },
    });
    return { ok: true as const, title: r.title, pending: r.pending, channexPropertyId: r.channexPropertyId };
  });


/**
 * Sincronização em massa ("de → para"): o cliente chama uma vez por PAR, assim a janela mostra o progresso
 * real e uma falha não derruba os demais. Cada par é OU um imóvel existente (`propertyId`) OU um anúncio
 * sem imóvel que vira imóvel novo (`ownerId`). Escolher imóvel existente só vale para imóvel ainda sem
 * integração (clientes anteriores à obrigatoriedade); imóvel novo segue a importação de sempre.
 */
export const parseSyncAirbnbPair = (i: unknown) =>
    Base.extend({
      listingId: z.string().min(3).max(40),
      propertyId: z.string().uuid().optional(),
      ownerId: z.string().uuid().optional(),
    })
      .refine((v) => Boolean(v.propertyId) !== Boolean(v.ownerId), {
        message: "Informe o imóvel OU o proprietário(a) do imóvel novo.",
      })
      .parse(i);
export const syncAirbnbPair = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSyncAirbnbPair)
  .handler(async ({ data, context }) => runSyncAirbnbPair(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSyncAirbnbPair = createServerOnlyFn(async (data: ReturnType<typeof parseSyncAirbnbPair>, context: ScreenContext) => {
    const { accountId, admin } = await ctx(context.supabase, context.userId, data.accountOwnerId);
    {
      // A permissão precisa valer NA CONTA ESCOLHIDA: `enforce` abaixo resolve a conta da própria
      // pessoa, então sozinho deixava usar a permissão de uma conta para gravar em outra.
      const { requireMemberPermission } = await import("@/lib/member-permissions.server");
      await requireMemberPermission(context.supabase as never, context.userId, accountId, "clients_manage");
    }
    if (data.propertyId) {
      const { enforce } = await import("@/lib/permissions/permission.enforce.server");
      await enforce(context.userId, "stakeholders.vinculo-imovel", { propertyId: data.propertyId });
      const r = await linkExisting(admin, accountId, data.propertyId, data.listingId);
      await (await import("@/lib/channex-full-connect.server")).setFullConnectConductor(data.propertyId, context.userId).catch(() => { /* silent — full connect conductor assignment is best-effort audit marker */ });
      await (await import("@/lib/audit-log.server")).writeAuditLog("airbnb-account", {
        action: "airbnb.listing_linked",
        user_id: context.userId,
        table_name: "properties",
        record_id: data.propertyId,
        metadata: { listing_id: data.listingId, account_owner_id: accountId },
      });
      return {
        kind: "linked" as const,
        propertyId: data.propertyId,
        title: r.propertyName,
        pending: r.pending,
      };
    }
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(context.userId, "stakeholders.vinculo-imovel");
    const { data: ow } = await admin
      .from("property_owners")
      .select("id")
      .eq("id", data.ownerId as string)
      .eq("account_owner_id", accountId)
      .maybeSingle();
    if (!ow) throw new Error("Proprietário não encontrado.");
    const inv = await loadInventory(admin, accountId);
    const listing = inv.listings.find((l) => l.listingId === data.listingId);
    if (!listing || listing.notFound) throw new Error("Anúncio não encontrado no Airbnb.");
    if (listing.imported) throw new Error("Este anúncio já está ligado a outro imóvel.");
    const r = await createFromListing(admin, accountId, listing, data.ownerId as string);
    await (await import("@/lib/channex-full-connect.server")).setFullConnectConductor(r.propertyId, context.userId).catch(() => { /* silent — full connect conductor assignment is best-effort audit marker */ });
    await (await import("@/lib/audit-log.server")).writeAuditLog("airbnb-account", {
      action: "airbnb.listing_imported",
      user_id: context.userId,
      table_name: "properties",
      record_id: r.propertyId,
      metadata: { listing_id: data.listingId, account_owner_id: accountId },
    });
    return {
      kind: "created" as const,
      propertyId: r.propertyId,
      title: r.title,
      pending: r.pending,
    };
  });


/** Chavinha: ativar (volta a sincronizar e liga o chat) ou desativar (para de sincronizar, desliga o chat, mantém os dados). */
export const parseSetAirbnbListingActive = (i: unknown) =>
    Base.extend({ propertyId: z.string().uuid(), active: z.boolean() }).parse(i);
export const setAirbnbListingActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSetAirbnbListingActive)
  .handler(async ({ data, context }) => runSetAirbnbListingActive(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSetAirbnbListingActive = createServerOnlyFn(async (data: ReturnType<typeof parseSetAirbnbListingActive>, context: ScreenContext) => {
    const { accountId, admin } = await ctx(context.supabase, context.userId, data.accountOwnerId);
    const visible = await visiblePropertyIds(context.supabase as never, accountId);
    if (!visible.has(data.propertyId)) throw new Error("Acesso negado a este imóvel.");
    {
      const { requireMemberPermission } = await import("@/lib/member-permissions.server");
      await requireMemberPermission(context.supabase as never, context.userId, accountId, "clients_manage");
    }
    const { data: row } = await admin
      .from("property_listing_raw_data")
      .select("property_id, airbnb_listing_id, channex_channel_id")
      .eq("property_id", data.propertyId)
      .eq("owner_id", accountId)
      .maybeSingle();
    if (!row || !row.airbnb_listing_id || !row.channex_channel_id) {
      throw new Error("Este imóvel ainda não foi importado do Airbnb. Use o ReImportar.");
    }
    const { enableChat, disableChat } = await import("@/lib/airbnb-accounts.server");
    if (!data.active) {
      // Primeiro a Channex (chat desligado); se falhar, o estado não muda.
      await disableChat(admin, data.propertyId);
      const { error } = await admin
        .from("property_listing_raw_data")
        .update({ sync_paused_at: new Date().toISOString(), paused_reason: "manual" } as never)
        .eq("property_id", data.propertyId);
      if (error) throw new Error(error.message);
      await (await import("@/lib/audit-log.server")).writeAuditLog("airbnb-account", {
        action: "airbnb.listing_paused",
        user_id: context.userId,
        table_name: "properties",
        record_id: data.propertyId,
        metadata: { account_owner_id: accountId },
      });
      return { ok: true, chatPending: false };
    }
    // Reativa lendo o anúncio de novo; só limpa a pausa se a leitura funcionou.
    const { syncAccountListing } = await import("@/lib/channex-listing.server");
    await syncAccountListing({
      listingId: String(row.airbnb_listing_id),
      channelId: String(row.channex_channel_id),
      propertyId: data.propertyId,
      ownerId: accountId,
    });
    const chat = await enableChat(admin, data.propertyId);
    await (await import("@/lib/audit-log.server")).writeAuditLog("airbnb-account", {
      action: "airbnb.listing_reactivated",
      user_id: context.userId,
      table_name: "properties",
      record_id: data.propertyId,
      metadata: { account_owner_id: accountId, chat_pending: !chat.ok },
    });
    return { ok: true, chatPending: !chat.ok };
  });


/** "Tentar ativar o chat de novo": repete a ativação do app Messages de um anúncio pendente. */
export const parseRetryAirbnbChat = (i: unknown) => Base.extend({ propertyId: z.string().uuid() }).parse(i);
export const retryAirbnbChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseRetryAirbnbChat)
  .handler(async ({ data, context }) => runRetryAirbnbChat(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runRetryAirbnbChat = createServerOnlyFn(async (data: ReturnType<typeof parseRetryAirbnbChat>, context: ScreenContext) => {
    const { accountId, admin } = await ctx(context.supabase, context.userId, data.accountOwnerId);
    const { data: row } = await admin
      .from("property_listing_raw_data")
      .select("property_id, sync_paused_at")
      .eq("property_id", data.propertyId)
      .eq("owner_id", accountId)
      .maybeSingle();
    if (!row || row.sync_paused_at) throw new Error("Este imóvel não está ativo.");
    const visible = await visiblePropertyIds(context.supabase, accountId);
    if (!visible.has(data.propertyId)) throw new Error("Este imóvel não está ativo.");
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(context.userId, "imoveis.editor.write", { propertyId: data.propertyId });
    const { enableChat } = await import("@/lib/airbnb-accounts.server");
    const r = await enableChat(admin, data.propertyId);
    return r.ok ? { ok: true as const } : { ok: false as const, error: r.error };
  });


/**
 * "Atualizar anúncio": lê o anúncio no Airbnb (via Channex, somente leitura) e SUBSTITUI
 * integralmente nome, horários, capacidade, descrição, comodidades e fatos da IA do imóvel.
 * Nunca envia ARI/preço.
 */
export const parseRefreshListingFromAirbnb = (i: unknown) => Base.extend({ propertyId: z.string().uuid() }).parse(i);
export const refreshListingFromAirbnb = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseRefreshListingFromAirbnb)
  .handler(async ({ data, context }) => runRefreshListingFromAirbnb(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runRefreshListingFromAirbnb = createServerOnlyFn(async (data: ReturnType<typeof parseRefreshListingFromAirbnb>, context: ScreenContext) => {
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(context.userId, "imoveis.editor.write", { propertyId: data.propertyId });
    const { accountId, admin } = await ctx(context.supabase, context.userId, data.accountOwnerId);
    const { data: row } = await admin
      .from("property_listing_raw_data")
      .select("property_id, airbnb_listing_id, channex_channel_id")
      .eq("property_id", data.propertyId)
      .eq("owner_id", accountId)
      .maybeSingle();
    if (!row || !row.airbnb_listing_id || !row.channex_channel_id) {
      throw new Error("Este imóvel não está vinculado a um anúncio do Airbnb.");
    }
    const { syncAccountListing } = await import("@/lib/channex-listing.server");
    const r = await syncAccountListing({
      listingId: String(row.airbnb_listing_id),
      channelId: String(row.channex_channel_id),
      propertyId: data.propertyId,
      ownerId: accountId,
    });
    await (await import("@/lib/audit-log.server")).writeAuditLog("airbnb-account", {
      action: "airbnb.listing_refreshed",
      user_id: context.userId,
      table_name: "properties",
      record_id: data.propertyId,
      metadata: { account_owner_id: accountId },
    });
    return { ok: true as const, title: r.title, facts: r.facts };
  });


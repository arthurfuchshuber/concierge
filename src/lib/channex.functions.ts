import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ConnectedListing } from "@/lib/billing/connected-listings.server";

/**
 * Integração Channex (staging) — importação dos anúncios do Airbnb.
 *
 * A chave fica apenas no servidor (CHANNEX_STAGING_API_KEY) e é enviada no
 * header `user-api-key`, conforme a documentação do Channex.
 */

export type ChannexSyncResult = {
  total: number;
  importados: number;
  jaExistentes: number;
  falhas: Array<{ titulo: string; erro: string }>;
};

async function requireAdmin(context: { supabase: { rpc: (fn: string, args: unknown) => Promise<{ data: unknown }> }; userId: string }) {
  const { data } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (!data) throw new Error("Apenas administradores podem sincronizar os imóveis.");
}

/** Status da integração: chave configurada + total de imóveis oficiais cadastrados. */
export const getChannexStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ configured: boolean; imported: number }> => {
    await requireAdmin(context as never);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { count } = await supabaseAdmin
      .from("properties")
      .select("id", { count: "exact", head: true });
    return {
      configured: !!(process.env["CHANNEX_API_KEY"] ?? process.env["CHANNEX_STAGING_API_KEY"]),
      imported: count ?? 0,
    };
  });

/**
 * Importa os anúncios piloto conectados ao Channex para os imóveis oficiais
 * e relê o histórico, sem criar mapeamentos de tarifa/calendário.
 */
export const importarAnunciosAirbnb = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ChannexSyncResult> => {
    await requireAdmin(context as never);
    // Fase piloto: somente os anúncios liberados (Casa Charmosa). Os demais
    // anúncios permanecem fora — nada é criado nem alterado na Channex.
    const { syncPilotListings, PILOT_LISTINGS } = await import("@/lib/channex-listing.server");
    try {
      // ConciergeIA não é PMS: nunca mapeia tarifa/calendário na Channex
      // (o Airbnb bloqueia o calendário quando o canal assume preços sem tarifa válida).
      const done = await syncPilotListings();
      // Puxa todo o histórico disponível (reservas, conversas, avaliações).
      const { backfillChannexHistory } = await import("@/lib/channex-history.server");
      await backfillChannexHistory().catch((e) => console.error("[channex-history]", e));
      const total = Object.keys(PILOT_LISTINGS).length;
      return {
        total,
        importados: done.length,
        jaExistentes: 0,
        falhas: done.length < total ? [{ titulo: "Anúncio piloto", erro: "Ainda não conectado ao Airbnb." }] : [],
      };
    } catch (e) {
      return { total: 1, importados: 0, jaExistentes: 0, falhas: [{ titulo: "Casa Charmosa", erro: e instanceof Error ? e.message : String(e) }] };
    }
  });

export type ConnectedListingsInventory = {
  totalCount: number;
  primaryCount: number;
  twinCount: number;
  items: ConnectedListing[];
};

/**
 * Inventário de anúncios conectados ativos da conta — a mesma lista que a Stripe cobra
 * (`loadConnectedListings`). Gêmeos contam individualmente. Sempre derivado do banco.
 */
export const getConnectedListingsInventory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { accountOwnerId?: string | null } | undefined) => ({
    accountOwnerId: typeof d?.accountOwnerId === "string" ? d.accountOwnerId : null,
  }))
  .handler(async ({ data, context }): Promise<ConnectedListingsInventory> => {
    await requireAdmin(context as never);
    const ctx = context as { userId: string; supabase: any };
    // Quem impersona vê o inventário do titular, não o da sessão.
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const userId = await resolveAuthorizedAccountOwnerId(ctx.supabase, ctx.userId, data.accountOwnerId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Só conta anúncio ATIVO (mesma regra da cobrança na Stripe).
    const { loadConnectedListings } = await import("@/lib/billing/connected-listings.server");
    const items = await loadConnectedListings(supabaseAdmin, userId);
    const twinCount = items.filter((i) => i.kind === "twin").length;
    return { totalCount: items.length, primaryCount: items.length - twinCount, twinCount, items };
  });

export type AirbnbAiToggle = {
  propertyId: string;
  listingId: string;
  name: string;
  kind: "primary" | "twin";
  /** Nome do outro anúncio do mesmo imóvel físico (gêmeo), quando houver. */
  pairNames: string[];
  enabled: boolean;
  /** Proprietário(a) do imóvel (nome de exibição + telefone), para a linha padrão "nome + ícone". */
  ownerName: string | null;
  ownerPhone: string | null;
  ownerPhoneCountry: string | null;
  city: string | null;
  address: string | null;
};

/**
 * Lista CADA anúncio conectado (principais e gêmeos, em linhas distintas) e o
 * estado da IA. Gêmeos compartilham o imóvel, então a chave é sempre espelhada.
 */
export const getAirbnbAiToggles = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => runGetAirbnbAiToggles(undefined, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetAirbnbAiToggles = createServerOnlyFn(async (_data: undefined, context: ScreenContext): Promise<AirbnbAiToggle[]> => {
    // Consulta (28/12/2026): é da empresa, então a equipe vê os anúncios que atende; só titular, sócio e
    // administrador alteram (`runSetAirbnbAiToggle`). `userId` aqui é a CONTA, não quem chama.
    const ctx = context as { supabase: any; userId: string };
    const { resolveTeamReadScope } = await import("@/lib/account-management.server");
    const scope = await resolveTeamReadScope(ctx.supabase, ctx.userId);
    const userId = scope.ownerId;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data }, { data: twins }] = await Promise.all([
      supabaseAdmin
        .from("property_listing_raw_data" as never)
        .select(
          "property_id, airbnb_listing_id, airbnb_ai_enabled, properties!inner(name, owner_id, owner_contact_id, city, address)",
        )
        .eq("properties.owner_id", userId),
      (supabaseAdmin as any)
        .from("channex_twin_links")
        .select("property_id, twin_listing_id, twin_title")
        .eq("owner_id", userId)
        .eq("status", "active"),
    ]);
    const ownerIds = Array.from(
      new Set(
        ((data ?? []) as any[])
          .map((r) => r.properties?.owner_contact_id as string | null | undefined)
          .filter((v): v is string => !!v),
      ),
    );
    const ownerById = new Map<string, { name: string; phone: string | null; country: string | null }>();
    if (ownerIds.length > 0) {
      const { data: owners } = await (supabaseAdmin as any)
        .from("property_owners")
        .select("id, name, trade_name, phone, phone_country")
        .in("id", ownerIds);
      for (const o of (owners ?? []) as Array<{
        id: string;
        name: string | null;
        trade_name: string | null;
        phone: string | null;
        phone_country: string | null;
      }>) {
        const label = (o.trade_name || o.name || "").trim();
        if (label) ownerById.set(o.id, { name: label, phone: o.phone ?? null, country: o.phone_country ?? null });
      }
    }
    const out: AirbnbAiToggle[] = [];
    const byProp = new Map<string, AirbnbAiToggle>();
    const reach = scope.allowed ? new Set(scope.allowed) : null;
    for (const r of (data ?? []) as any[]) {
      if (reach && !reach.has(r.property_id)) continue;
      const own = r.properties?.owner_contact_id ? (ownerById.get(r.properties.owner_contact_id) ?? null) : null;
      const row: AirbnbAiToggle = {
        propertyId: r.property_id,
        listingId: String(r.airbnb_listing_id ?? r.property_id),
        name: r.properties?.name ?? "Imóvel",
        kind: "primary",
        pairNames: [],
        enabled: !!r.airbnb_ai_enabled,
        ownerName: own?.name ?? null,
        ownerPhone: own?.phone ?? null,
        ownerPhoneCountry: own?.country ?? null,
        city: r.properties?.city ?? null,
        address: r.properties?.address ?? null,
      };
      byProp.set(r.property_id, row);
      out.push(row);
    }
    const seen = new Set(out.map((o) => o.listingId));
    for (const t of (twins ?? []) as any[]) {
      const p = byProp.get(t.property_id);
      const id = String(t.twin_listing_id);
      if (!p || seen.has(id)) continue;
      seen.add(id);
      const name = t.twin_title ?? `Anúncio ${id}`;
      p.pairNames.push(name);
      out.push({
        propertyId: p.propertyId,
        listingId: id,
        name,
        kind: "twin",
        pairNames: [p.name],
        enabled: p.enabled,
        ownerName: p.ownerName,
        ownerPhone: p.ownerPhone,
        ownerPhoneCountry: p.ownerPhoneCountry,
        city: p.city,
        address: p.address,
      });
    }
    const primaryName = (o: AirbnbAiToggle) => (o.kind === "primary" ? o.name : o.pairNames[0] ?? o.name);
    return out.sort(
      (a, b) => primaryName(a).localeCompare(primaryName(b), "pt-BR") || (a.kind === "primary" ? -1 : 1),
    );
  });


/**
 * Liga/desliga a IA no chat do Airbnb para um imóvel. A chave controla SÓ se a IA responde
 * sozinha (padrão: desligada). O app Messages da Channex segue o anúncio ativo, não esta chave.
 */
export const parseSetAirbnbAiToggle = (d: { propertyId: string; enabled: boolean }) => {
    if (typeof d?.propertyId !== "string" || typeof d?.enabled !== "boolean") throw new Error("Dados inválidos.");
    return d;
  };
export const setAirbnbAiToggle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSetAirbnbAiToggle)
  .handler(async ({ data, context }) => runSetAirbnbAiToggle(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSetAirbnbAiToggle = createServerOnlyFn(async (data: ReturnType<typeof parseSetAirbnbAiToggle>, context: ScreenContext) => {
    // Da empresa: só titular, sócio ou administrador liga/desliga. `userId` segue sendo quem agiu (autoria).
    const ctx = context as { supabase: any; userId: string };
    const userId = ctx.userId;
    const { resolveManagedAccountOwnerId } = await import("@/lib/account-management.server");
    const accountId = await resolveManagedAccountOwnerId(ctx.supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: prop } = await supabaseAdmin
      .from("properties")
      .select("owner_id")
      .eq("id", data.propertyId)
      .maybeSingle();
    if (!prop || (prop as any).owner_id !== accountId) throw new Error("Imóvel não pertence à sua conta.");
    const { error } = await supabaseAdmin
      .from("property_listing_raw_data" as never)
      .update({
        airbnb_ai_enabled: data.enabled,
        airbnb_ai_toggled_at: new Date().toISOString(),
        airbnb_ai_toggled_by: userId,
      } as never)
      .eq("property_id", data.propertyId);
    if (error) throw new Error(error.message);
    // Mensagens pendentes não são expurgadas em massa: a fila não é separada por
    // imóvel, e toda resposta da IA já reconfere esta chave antes de enviar.
    return { ok: true };
  });


/** Conta remetente ("carimbo") da IA por anúncio. */
export const getListingSenders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => runGetListingSenders(undefined, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetListingSenders = createServerOnlyFn(async (_data: undefined, context: ScreenContext) => {
    const ctx = context as { supabase: any; userId: string };
    const { resolveTeamReadScope } = await import("@/lib/account-management.server");
    const scope = await resolveTeamReadScope(ctx.supabase, ctx.userId);
    const { listListingSenders } = await import("@/lib/channex-sender.server");
    const senders = await listListingSenders(scope.ownerId);
    if (!scope.allowed) return senders;
    // Equipe com imóveis marcados: só os anúncios (e gêmeos) desses imóveis.
    const reach = new Set((await runGetAirbnbAiToggles(undefined, context)).map((t) => t.listingId));
    return senders.filter((s) => reach.has(s.listingId));
  });


/** Define a conta que assina as respostas do anúncio e dos gêmeos (envio direto). */
export const parseSetListingSender = (d: { listingId?: string; listingIds?: string[]; channelId: string }) => {
    const ids = d?.listingIds ?? (d?.listingId ? [d.listingId] : []);
    if (typeof d?.channelId !== "string" || !ids.length || ids.length > 200 || ids.some((x) => typeof x !== "string"))
      throw new Error("Dados inválidos.");
    return { listingIds: ids, channelId: d.channelId };
  };
export const setListingSender = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSetListingSender)
  .handler(async ({ data, context }) => runSetListingSender(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSetListingSender = createServerOnlyFn(async (data: ReturnType<typeof parseSetListingSender>, context: ScreenContext) => {
    const ctx = context as { supabase: any; userId: string };
    const { resolveManagedAccountOwnerId } = await import("@/lib/account-management.server");
    const accountId = await resolveManagedAccountOwnerId(ctx.supabase, ctx.userId);
    const { switchListingSender } = await import("@/lib/channex-sender.server");
    return switchListingSender(accountId, data.listingIds, data.channelId, ctx.userId);
  });


import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const PoiType = z.enum([
  "city_reference",
  "recommendation",
  "sigma_city_reference",
  "marketplace_link",
]);
const EventType = z.enum(["view", "share", "like", "dislike"]);

const RecordInput = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,64}$/),
  poi_key: z.string().trim().min(1).max(200),
  poi_type: PoiType,
  event_type: EventType,
  anon_id: z.string().trim().min(8).max(80),
  guest_pass: z.string().max(1000).optional().nullable(),
});

const CountsInput = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,64}$/),
});

const ReactionsInput = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,64}$/),
  anon_id: z.string().trim().min(8).max(80),
});

/**
 * O anon_id é um segredo aleatório do navegador. Guardamos só um resumo
 * assinado dele: quem não tem o segredo original não lê nem apaga reações.
 */
async function anonKey(raw: string): Promise<string> {
  const { anonDigest } = await import("@/lib/guest-pass.server");
  return anonDigest(raw);
}

/** Imóvel do guia publicado, só para hóspede com reserva ativa conferida neste navegador. */
async function resolvePropertyId(slug: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("properties")
    .select("id")
    .eq("slug", slug)
    .eq("published", true)
    .maybeSingle();
  if (!data?.id) return null;
  const { canUseGuide } = await import("@/lib/guide-identification.server");
  return (await canUseGuide(supabaseAdmin, data.id, slug)) ? data.id : null;
}

export const recordPoiEngagement = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => RecordInput.parse(i))
  .handler(async ({ data }) => {
    const propertyId = await resolvePropertyId(data.slug);
    if (!propertyId) return { ok: false as const };
    // Só hóspede identificado neste guia (passe assinado pelo servidor) conta.
    const { verifyGuestPass } = await import("@/lib/guest-pass.server");
    if (!verifyGuestPass(data.guest_pass ?? null, `guide:${propertyId}`)) {
      return { ok: false as const };
    }
    const anon = await anonKey(data.anon_id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Reactions: like/dislike are mutually exclusive — clicking again toggles off.
    if (data.event_type === "like" || data.event_type === "dislike") {
      const opposite = data.event_type === "like" ? "dislike" : "like";
      // Remove opposite reaction first
      await supabaseAdmin
        .from("poi_engagement_events")
        .delete()
        .eq("property_id", propertyId)
        .eq("poi_key", data.poi_key)
        .eq("anon_id", anon)
        .eq("event_type", opposite);
      // Toggle: if same reaction exists, remove it; otherwise insert.
      const { data: existing } = await supabaseAdmin
        .from("poi_engagement_events")
        .select("id")
        .eq("property_id", propertyId)
        .eq("poi_key", data.poi_key)
        .eq("anon_id", anon)
        .eq("event_type", data.event_type)
        .maybeSingle();
      if (existing?.id) {
        await supabaseAdmin.from("poi_engagement_events").delete().eq("id", existing.id);
        return { ok: true as const, state: "off" as const };
      }
      await supabaseAdmin.from("poi_engagement_events").insert({
        property_id: propertyId,
        poi_key: data.poi_key,
        poi_type: data.poi_type,
        event_type: data.event_type,
        anon_id: anon,
      });
      return { ok: true as const, state: "on" as const };
    }

    // Views: de-duplicate per anon per POI per day.
    if (data.event_type === "view") {
      const sinceMidnight = new Date();
      sinceMidnight.setHours(0, 0, 0, 0);
      const { data: dup } = await supabaseAdmin
        .from("poi_engagement_events")
        .select("id")
        .eq("property_id", propertyId)
        .eq("poi_key", data.poi_key)
        .eq("anon_id", anon)
        .eq("event_type", "view")
        .gte("created_at", sinceMidnight.toISOString())
        .maybeSingle();
      if (dup?.id) return { ok: true as const, state: "dup" as const };
    }

    await supabaseAdmin.from("poi_engagement_events").insert({
      property_id: propertyId,
      poi_key: data.poi_key,
      poi_type: data.poi_type,
      event_type: data.event_type,
      anon_id: anon,
    });
    return { ok: true as const, state: "on" as const };
  });

export type PoiCounts = Record<
  string,
  { views: number; likes: number; dislikes: number; shares: number }
>;

export const getPoiEngagementCounts = createServerFn({ method: "GET" })
  .inputValidator((i: unknown) => CountsInput.parse(i))
  .handler(async ({ data }): Promise<{ counts: PoiCounts }> => {
    const propertyId = await resolvePropertyId(data.slug);
    if (!propertyId) return { counts: {} };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows } = await supabaseAdmin
      .from("poi_engagement_events")
      .select("poi_key,event_type")
      .eq("property_id", propertyId)
      .limit(50000);
    const counts: PoiCounts = {};
    for (const r of rows ?? []) {
      const k = r.poi_key as string;
      if (!counts[k]) counts[k] = { views: 0, likes: 0, dislikes: 0, shares: 0 };
      const et = r.event_type as string;
      if (et === "view") counts[k].views++;
      else if (et === "like") counts[k].likes++;
      else if (et === "dislike") counts[k].dislikes++;
      else if (et === "share") counts[k].shares++;
    }
    return { counts };
  });

export const getMyPoiReactions = createServerFn({ method: "GET" })
  .inputValidator((i: unknown) => ReactionsInput.parse(i))
  .handler(async ({ data }) => {
    const propertyId = await resolvePropertyId(data.slug);
    if (!propertyId) return { reactions: {} as Record<string, "like" | "dislike"> };
    const anon = await anonKey(data.anon_id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows } = await supabaseAdmin
      .from("poi_engagement_events")
      .select("poi_key,event_type")
      .eq("property_id", propertyId)
      .eq("anon_id", anon)
      .in("event_type", ["like", "dislike"]);
    const out: Record<string, "like" | "dislike"> = {};
    for (const r of rows ?? []) {
      out[r.poi_key as string] = r.event_type as "like" | "dislike";
    }
    return { reactions: out };
  });

export const parseGetMarketplaceClicks = (i: unknown) => z.object({ property_id: z.string().uuid() }).parse(i);
export const getMarketplaceClicks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetMarketplaceClicks)
  .handler(async ({ data, context }) => runGetMarketplaceClicks(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetMarketplaceClicks = createServerOnlyFn(async (data: ReturnType<typeof parseGetMarketplaceClicks>, context: ScreenContext) => {
    const { supabase } = context;
    const { data: rows } = await supabase
      .from("poi_engagement_events")
      .select("poi_key")
      .eq("property_id", data.property_id)
      .eq("poi_type", "marketplace_link")
      .eq("event_type", "view");
    const counts: Record<string, number> = {};
    for (const r of rows ?? []) {
      const k = r.poi_key as string;
      counts[k] = (counts[k] ?? 0) + 1;
    }
    return { counts };
  });


/** Admin readout: aggregated counts per poi_key for a property. */
export const parseGetPropertyPoiCounts = (i: unknown) => z.object({ property_id: z.string().uuid() }).parse(i);
export const getPropertyPoiCounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetPropertyPoiCounts)
  .handler(async ({ data, context }) => runGetPropertyPoiCounts(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetPropertyPoiCounts = createServerOnlyFn(async (data: ReturnType<typeof parseGetPropertyPoiCounts>, context: ScreenContext): Promise<{ counts: PoiCounts }> => {
    const { supabase } = context;
    const { data: rows } = await supabase
      .from("poi_engagement_events")
      .select("poi_key,event_type")
      .eq("property_id", data.property_id)
      .limit(50000);
    const counts: PoiCounts = {};
    for (const r of rows ?? []) {
      const k = r.poi_key as string;
      if (!counts[k]) counts[k] = { views: 0, likes: 0, dislikes: 0, shares: 0 };
      const et = r.event_type as string;
      if (et === "view") counts[k].views++;
      else if (et === "like") counts[k].likes++;
      else if (et === "dislike") counts[k].dislikes++;
      else if (et === "share") counts[k].shares++;
    }
    return { counts };
  });



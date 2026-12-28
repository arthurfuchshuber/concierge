import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { airbnbEditorUrl, divergenceLabel, type ListingDivergenceItem, type ListingDivergenceProperty } from "@/lib/listing-divergence";
import { HOUSE_MANUAL_KEY, SECRET_COLUMNS, canon, heldColumns } from "@/lib/listing-latest-wins";
import type { ScreenContext } from "@/lib/screen-routine";

/**
 * DIFERENÇAS ENTRE O DOSSIÊ E O AIRBNB (titular, 28/12/2026: "tem que prevalecer sempre a informação mais recente").
 *
 *  - `listListingDivergences`: campos em que o Dossiê ficou com um valor diferente do anúncio, por imóvel, com o
 *    atalho para a tela do Airbnb. Prestador não recebe nada (o Dossiê não é dele). Segredo nunca sai daqui.
 *  - `acceptListingValue`: a pessoa escolhe ficar com o valor do Airbnb num campo; exige poder editar o imóvel.
 *  - `recheckListingDivergences`: relê o anúncio agora (depois de a pessoa ajustar no Airbnb) e refaz a comparação.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySb = any;

async function assertPropertyAccess(sb: AnySb, userId: string, propertyId: string) {
  const { data, error } = await sb.rpc("user_can_access_property", { _user_id: userId, _property_id: propertyId });
  if (error) throw new Error("Não conseguimos conferir seu acesso a este imóvel. Tente de novo.");
  if (!data) throw new Error("Você não tem acesso a este imóvel.");
}

async function isServiceProvider(userId: string): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("service_providers").select("id").eq("member_user_id", userId).limit(1);
  if (error) throw new Error("Não foi possível validar o acesso à conta.");
  return (data ?? []).length > 0;
}

const shown = (v: unknown): string | null => {
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return canon(v).slice(0, 240) || null;
  if (Array.isArray(v)) return `${v.length} ${v.length === 1 ? "item" : "itens"}`;
  return null;
};

export const parseListListingDivergences = (i: unknown) => z.object({ ownerId: z.string().uuid().nullable().optional() }).parse(i ?? {});
export const listListingDivergences = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListListingDivergences)
  .handler(async ({ data, context }) => runListListingDivergences(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runListListingDivergences = createServerOnlyFn(async (data: ReturnType<typeof parseListListingDivergences>, context: ScreenContext): Promise<{ properties: ListingDivergenceProperty[] }> => {
    const sb = context.supabase as AnySb;
    if (await isServiceProvider(context.userId)) return { properties: [] };
    const { accessiblePropertyIds } = await import("@/lib/dashboard.functions");
    const ids = await accessiblePropertyIds(sb as never, data.ownerId ?? null, context.userId);
    if (!ids.length) return { properties: [] };
    const { loadSyncStates } = await import("@/lib/listing-latest-wins.server");
    const states = await loadSyncStates(ids);
    const open = [...states.entries()].map(([id, s]) => ({ id, state: s, held: heldColumns(s) })).filter((p) => p.held.length);
    if (!open.length) return { properties: [] };
    const columns = [...new Set(open.flatMap((p) => p.held.map((h) => h.column)))].filter((c) => c !== HOUSE_MANUAL_KEY && !SECRET_COLUMNS.has(c));
    const { data: rows, error } = await sb
      .from("properties")
      .select(["id", "name", "archived_at", ...columns].join(", "))
      .in("id", open.map((p) => p.id));
    if (error) throw new Error("Não conseguimos consultar os imóveis agora.");
    const byId = new Map(((rows ?? []) as Array<Record<string, unknown>>).map((r) => [String(r["id"]), r]));
    const properties: ListingDivergenceProperty[] = [];
    for (const p of open) {
      const row = byId.get(p.id);
      if (!row || row["archived_at"]) continue;
      const items: ListingDivergenceItem[] = p.held.map((h) => {
        const secret = SECRET_COLUMNS.has(h.column);
        return {
          column: h.column,
          label: divergenceLabel(h.column),
          dossier: secret || h.column === HOUSE_MANUAL_KEY ? null : shown(row[h.column]),
          airbnb: secret ? null : (h.lv ?? null),
          secret,
          since: h.since,
          ambiguous: h.amb === true,
          refused: h.refused === true,
          url: airbnbEditorUrl(p.state.listingId, h.column),
        };
      });
      properties.push({ propertyId: p.id, name: String(row["name"] ?? ""), items });
    }
    properties.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    return { properties };
  });

export const parseAcceptListingValue = (i: unknown) => z.object({ propertyId: z.string().uuid(), column: z.string().min(1).max(80) }).parse(i);
export const acceptListingValue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseAcceptListingValue)
  .handler(async ({ data, context }) => runAcceptListingValue(data, context));

export const runAcceptListingValue = createServerOnlyFn(async (data: ReturnType<typeof parseAcceptListingValue>, context: ScreenContext): Promise<{ ok: boolean; message?: string }> => {
    await assertPropertyAccess(context.supabase, context.userId, data.propertyId);
    const editor = await (await import("@/lib/property-edit-access.server")).resolvePropertyEditor(context, [data.propertyId]);
    const { loadSyncState } = await import("@/lib/listing-latest-wins.server");
    const before = await loadSyncState(data.propertyId);
    if (before.unreadable) throw new Error("Não conseguimos consultar a diferença agora. Tente de novo.");
    if (!before.state?.cols[data.column]?.held) return { ok: true };
    const { reapplyStoredListing } = await import("@/lib/channex-listing.server");
    const found = await reapplyStoredListing(data.propertyId, [data.column]);
    const after = await loadSyncState(data.propertyId);
    if (!found || after.state?.cols[data.column]?.held)
      return { ok: false, message: "O Airbnb não informou este dado na última leitura. Use \"Já ajustei no Airbnb\" para ler de novo." };
    await editor.record("update", data.propertyId, { change: "usar_valor_do_airbnb", field: data.column });
    return { ok: true };
  });

export const parseRecheckListingDivergences = (i: unknown) => z.object({ propertyId: z.string().uuid() }).parse(i);
export const recheckListingDivergences = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseRecheckListingDivergences)
  .handler(async ({ data, context }) => runRecheckListingDivergences(data, context));

export const runRecheckListingDivergences = createServerOnlyFn(async (data: ReturnType<typeof parseRecheckListingDivergences>, context: ScreenContext): Promise<{ ok: boolean; remaining: number }> => {
    await assertPropertyAccess(context.supabase, context.userId, data.propertyId);
    await (await import("@/lib/property-edit-access.server")).resolvePropertyEditor(context, [data.propertyId]);
    const { backfillHostListings } = await import("@/lib/channex-listing.server");
    const r = await backfillHostListings({ propertyIds: [data.propertyId], concurrency: 1 });
    const { loadSyncState } = await import("@/lib/listing-latest-wins.server");
    const { state } = await loadSyncState(data.propertyId);
    return { ok: r.updated > 0, remaining: heldColumns(state).length };
  });

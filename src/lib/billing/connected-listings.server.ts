/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * UNIDADES GERENCIADAS ATIVAS de uma conta — a base da cobrança por imóvel físico (Fase 40, 11/12/2026).
 *
 * Um único lugar decide o que é cobrado: a tela "Imóveis Cobrados", o corte do dia 25 e a sincronização
 * com a Stripe leem daqui.
 *  - `primary`: cada imóvel da conta não arquivado (`properties.archived_at IS NULL`) cuja sincronização não
 *    esteja pausada. Imóvel sem nenhum anúncio conectado conta (é gerenciado do mesmo jeito); imóvel com
 *    anúncio(s) só deixa de contar quando TODOS estão pausados (chavinha "desativar" ou conta desconectada).
 *  - `twin`: cada vínculo gêmeo ativo (`channex_twin_links.status = 'active'`) de um imóvel que conta.
 *  - Várias conexões de canal do mesmo `property_id` (Airbnb, Booking, Vrbo…) geram UMA unidade só.
 */
import { dedupeManagedUnits, managedUnitKey } from "@/lib/billing/listing-billing";

export type ConnectedListing = {
  /** Chave única da unidade (`p:<property_id>` ou `t:<vínculo gêmeo>`). */
  unitKey: string;
  /** Anúncio da unidade: principal = anúncio do Airbnb (ou o id do imóvel sem anúncio); gêmeo = anúncio gêmeo. */
  listingId: string;
  name: string;
  kind: "primary" | "twin";
  propertyId: string;
  twinLinkId: string | null;
  propertyName: string;
  /** Desde quando a unidade conta (cadastro do imóvel; gêmeo: criação do vínculo) — base do histórico por mês. */
  connectedAt: string | null;
};

/** Unidades gerenciadas ativas (nome antigo mantido: todos os chamadores da cobrança já usam este). */
export async function loadConnectedListings(admin: any, ownerId: string): Promise<ConnectedListing[]> {
  const [props, raws, twins] = await Promise.all([
    admin.from("properties").select("id, name, created_at").eq("owner_id", ownerId).is("archived_at", null),
    admin.from("property_listing_raw_data").select("property_id, airbnb_listing_id, sync_paused_at").eq("owner_id", ownerId),
    admin
      .from("channex_twin_links")
      .select("id, property_id, twin_listing_id, twin_title, created_at")
      .eq("owner_id", ownerId)
      .eq("status", "active"),
  ]);
  // Na cobrança, um erro de leitura não pode virar "zero imóveis" (pausaria a cobrança).
  if (props.error) throw new Error(`Falha ao ler imóveis: ${props.error.message}`);
  if (raws.error) throw new Error(`Falha ao ler anúncios conectados: ${raws.error.message}`);
  if (twins.error) throw new Error(`Falha ao ler anúncios gêmeos: ${twins.error.message}`);

  // Por imóvel: tem algum anúncio? algum ativo? qual o anúncio ativo (para a tela)?
  const listingState = new Map<string, { any: boolean; activeListing: string | null }>();
  for (const r of (raws.data ?? []) as any[]) {
    const st = listingState.get(r.property_id) ?? { any: false, activeListing: null };
    st.any = true;
    if (!r.sync_paused_at && st.activeListing == null) st.activeListing = r.airbnb_listing_id ? String(r.airbnb_listing_id) : String(r.property_id);
    listingState.set(r.property_id, st);
  }

  const items: ConnectedListing[] = [];
  const nameByProp = new Map<string, string>();
  for (const p of (props.data ?? []) as any[]) {
    const st = listingState.get(p.id);
    if (st?.any && st.activeListing == null) continue; // todos os anúncios pausados = imóvel desativado
    const n = p.name ?? "Imóvel";
    nameByProp.set(p.id, n);
    items.push({
      unitKey: managedUnitKey({ kind: "primary", propertyId: p.id }),
      listingId: st?.activeListing ?? String(p.id),
      name: n,
      kind: "primary",
      propertyId: String(p.id),
      twinLinkId: null,
      propertyName: n,
      connectedAt: p.created_at ?? null,
    });
  }
  for (const t of (twins.data ?? []) as any[]) {
    // Gêmeo de imóvel pausado/arquivado (ou sem imóvel) não está ativo.
    if (!t.property_id || !nameByProp.has(t.property_id)) continue;
    const id = String(t.twin_listing_id);
    const linkId = String(t.id ?? id);
    items.push({
      unitKey: managedUnitKey({ kind: "twin", propertyId: t.property_id, twinLinkId: linkId }),
      listingId: id,
      name: t.twin_title ?? `Anúncio ${id}`,
      kind: "twin",
      propertyId: String(t.property_id),
      twinLinkId: linkId,
      propertyName: nameByProp.get(t.property_id) ?? "Imóvel",
      connectedAt: t.created_at ?? null,
    });
  }
  const unique = dedupeManagedUnits(items);
  unique.sort((a, b) => a.propertyName.localeCompare(b.propertyName, "pt-BR") || (a.kind === "primary" ? -1 : 1));
  return unique;
}

/** Nome novo, mesmo conteúdo: unidades gerenciadas (imóveis físicos + gêmeos). */
export const loadManagedUnits = loadConnectedListings;

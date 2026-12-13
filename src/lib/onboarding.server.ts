/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * PASSO A PASSO DO NOVO ASSINANTE (board da jornada 1.1 → 9.2, 13/12/2026): leituras do servidor.
 *
 * O passo em que a pessoa está NUNCA é guardado à parte: sai do estado real da conta (dados pessoais,
 * empresa, cartão, contas do Airbnb, anúncios importados, conexões do modo Full e checklist de cada imóvel).
 * Assim o sistema sempre reabre no passo em que o cliente parou, em qualquer aparelho.
 */
import { methodFromLockLabel, ACCESS_METHODS, type AccessMethodId } from "@/lib/property-credentials";

export type ChecklistKey = "horarios" | "acesso" | "limpeza" | "precos" | "guia";

export type SetupItem = {
  id: string;
  name: string;
  city: string | null;
  ownerName: string | null;
  imageUrl: string | null;
  slug: string | null;
  activated: boolean;
  checkinTime: string | null;
  checkoutTime: string | null;
  providerName: string | null;
  checklist: Record<ChecklistKey, boolean | null>;
  done: number;
  total: number;
  ready: boolean;
};

const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** "Cidade/UF". */
export function cityLabel(city: unknown, state: unknown): string | null {
  const c = s(city);
  const u = s(state);
  if (!c) return null;
  return u && u.length <= 3 ? `${c}/${u.toUpperCase()}` : c;
}

/** Método de entrada vindo do anúncio do Airbnb (`check_in_option.category`). */
export function methodFromAirbnbCategory(cat: string | null | undefined): AccessMethodId | null {
  switch (cat) {
    case "smartlock":
    case "keypad":
      return "fechadura_digital";
    case "lockbox":
      return "lockbox";
    case "doorman_entry":
    case "building_staff":
      return "portaria";
    case "host_checkin":
      return "presencial";
    default:
      return null;
  }
}

export function airbnbCategoryOf(normalized: any): string | null {
  const raw = normalized?.host_listing?.raw?.listing;
  const l = raw && typeof raw === "object" && raw.listing && typeof raw.listing === "object" ? raw.listing : raw;
  const cat = l?.check_in_option?.category;
  return typeof cat === "string" && cat ? cat : null;
}

/** Imóveis importados do Airbnb (com anúncio conectado), com o checklist de ativação de cada um. */
export async function loadSetupItems(db: any, ownerId: string): Promise<SetupItem[]> {
  const cols = "id, name, city, state, slug, hero_image_url, gallery_images, owner_contact_id, published, checkin_time, checkout_time, lock_label";
  let res = await db.from("properties").select(`${cols}, activated_at`).eq("owner_id", ownerId).is("archived_at", null).order("created_at");
  if (res.error && /activated_at/.test(res.error.message ?? "")) {
    res = await db.from("properties").select(cols).eq("owner_id", ownerId).is("archived_at", null).order("created_at");
  }
  if (res.error) throw new Error("Não conseguimos carregar seus imóveis agora. Tente de novo.");
  const all = (res.data ?? []) as any[];
  if (!all.length) return [];
  const ids = all.map((p) => p.id);
  const [raws, provLinks, mode] = await Promise.all([
    db.from("property_listing_raw_data").select("property_id").in("property_id", ids),
    db.from("property_providers").select("property_id, provider_id").in("property_id", ids),
    import("@/lib/channex-mode.server").then((m) => m.getAccountMode(ownerId)).catch(() => ({ mode: "light" })),
  ]);
  const imported = new Set(((raws.data ?? []) as any[]).map((r) => r.property_id));
  const props = all.filter((p) => imported.has(p.id));
  const full = (mode as { mode?: string }).mode === "full";
  let pendingFull = new Set<string>();
  if (full) {
    const { listPendingFullConnections } = await import("@/lib/channex-full-connect.server");
    const pend = await listPendingFullConnections(ownerId).catch(() => []);
    pendingFull = new Set(pend.map((p) => p.propertyId));
  }
  const ownerIds = [...new Set(props.map((p) => p.owner_contact_id).filter(Boolean))];
  const providerIds = [...new Set(((provLinks.data ?? []) as any[]).map((l) => l.provider_id).filter(Boolean))];
  const [owners, providers] = await Promise.all([
    ownerIds.length ? db.from("property_owners").select("id, name, trade_name").in("id", ownerIds) : { data: [] },
    providerIds.length ? db.from("service_providers").select("id, name").in("id", providerIds) : { data: [] },
  ]);
  const ownerById = new Map(((owners.data ?? []) as any[]).map((o) => [o.id, String(o.trade_name || o.name || "") || null]));
  const providerById = new Map(((providers.data ?? []) as any[]).map((o) => [o.id, String(o.name || "") || null]));
  const providerOf = new Map<string, string | null>();
  for (const l of (provLinks.data ?? []) as any[]) if (!providerOf.has(l.property_id)) providerOf.set(l.property_id, providerById.get(l.provider_id) ?? "");

  return props.map((p) => {
    const checklist: Record<ChecklistKey, boolean | null> = {
      horarios: !!s(p.checkin_time) && !!s(p.checkout_time),
      acesso: methodFromLockLabel(p.lock_label) !== null,
      limpeza: providerOf.has(p.id),
      // Ferramenta de preços: só existe no modo Full (no Leve o checklist fica com 4 itens).
      precos: full ? !pendingFull.has(p.id) : null,
      guia: p.published === true,
    };
    const vals = Object.values(checklist).filter((v) => v !== null) as boolean[];
    const done = vals.filter(Boolean).length;
    const gallery = Array.isArray(p.gallery_images) ? (p.gallery_images as unknown[]).find((x) => typeof x === "string") : null;
    return {
      id: String(p.id),
      name: String(p.name ?? "Imóvel"),
      city: cityLabel(p.city, p.state),
      ownerName: p.owner_contact_id ? (ownerById.get(p.owner_contact_id) ?? null) : null,
      imageUrl: s(p.hero_image_url) || (typeof gallery === "string" ? gallery : null),
      slug: s(p.slug) || null,
      activated: "activated_at" in p ? !!p.activated_at : false,
      checkinTime: s(p.checkin_time).slice(0, 5) || null,
      checkoutTime: s(p.checkout_time).slice(0, 5) || null,
      providerName: providerOf.get(p.id) || null,
      checklist,
      done,
      total: vals.length,
      ready: done === vals.length,
    };
  });
}

export { ACCESS_METHODS };

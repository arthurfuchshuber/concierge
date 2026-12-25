/**
 * UX-7: quais seções o guia publicado do imóvel mostra (só existência, nenhum valor). Mesmos critérios da página do
 * guia. Guia não publicado ou leitura com falha ⇒ nenhuma seção: a IA responde como sempre, sem atalho. Nunca lança.
 */
import { assertIssued } from "@/lib/guest-ai/trust";
import type { GuideSectionKey } from "@/lib/guest-ai/guide-sections";
import { getGuestAiDb, type GuestAiDb } from "./client.server";
import { GUIDE_SECTION_PROPERTY_COLUMNS, cols } from "./projections";
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { isGuideRule } from "@/lib/guide-rules";

const filled = (v: unknown) => typeof v === "string" && v.trim() !== "";

export async function readGuideSections(
  db: GuestAiDb,
  propertyId: string,
): Promise<GuideSectionKey[]> {
  try {
    const rowsOf = (table: string, columns: string) =>
      db.from(table).select(columns).eq("property_id", propertyId);
    const [prop, manual, faqs, emergency, places] = await Promise.all([
      db
        .from("properties")
        .select(cols(GUIDE_SECTION_PROPERTY_COLUMNS))
        .eq("id", propertyId)
        .maybeSingle(),
      rowsOf("property_manual_items", "title, description"),
      rowsOf("property_faqs", "id").limit(1),
      rowsOf("property_emergency_contacts", "id").limit(1),
      rowsOf("property_recommendations", "id").eq("scope", "nearby").limit(1),
    ]);
    const p = prop.data as Record<string, unknown> | null;
    // Lista parcial pareceria completa para a IA: qualquer falha ⇒ nenhuma seção.
    if ([prop, manual, faqs, emergency, places].some((r) => r.error)) return [];
    if (!p || p["published"] !== true || !filled(p["slug"])) return [];
    const any = (r: { data: unknown }) => Array.isArray(r.data) && r.data.length > 0;
    const found: GuideSectionKey[] = [];
    if (["checkin_time", "address", "checkin_instructions", "wifi_ssid"].some((c) => filled(p[c])))
      found.push("chegada");
    if (["checkout_time", "checkout_instructions"].some((c) => filled(p[c]))) found.push("saida");
    const items = Array.isArray(manual.data)
      ? (manual.data as unknown as Array<{ title: string; description: string | null }>)
      : [];
    if (items.some((i) => !isGuideRule(i))) found.push("residencia");
    if (any(places)) found.push("explorar");
    if (any(faqs)) found.push("faq");
    if (any(emergency)) found.push("emergencias");
    return found;
  } catch {
    return [];
  }
}

export async function fetchGuideSections(
  turn: ValidatedTurn,
  deps?: { db?: GuestAiDb },
): Promise<GuideSectionKey[]> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  return readGuideSections(deps?.db ?? (await getGuestAiDb()), turn.propertyId);
}

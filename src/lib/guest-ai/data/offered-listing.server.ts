/**
 * Porta da ferramenta `read_listing` (M7.5.82). O link só é lido se é de uma opção já oferecida: o servidor a entregou
 * neste turno (`query_portfolio` ou `ctx:calendario_ocupacao`), ou está em mensagem da própria IA, enviada nesta conversa. Link escrito só pela pessoa não autoriza nada.
 * Conta, cidade e conversa vêm do turno validado. Qualquer recusa ou falha ⇒ `null`, sem distinguir o motivo.
 */
import { buildOfferedListingFacts } from "@/lib/guest-ai/offered-listing";
import type { OfferedListingFacts } from "@/lib/guest-ai/tools/contracts";
import { classifyDelivery } from "@/lib/guest-ai/history";
import { plainGuideTags } from "@/lib/guide-tags";
import { assertIssued } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { getGuestAiDb, type GuestAiDb } from "./client.server";
import { fetchUnitCleaner } from "./credentials.server";
import { OFFERED_LISTING_PROPERTY_COLUMNS, OFFERED_LISTING_SELECT, cols } from "./projections";
import { publicPropertyTitle } from "./public-title";
import { publicNotes } from "./same-place.server";

type Row = Record<string, unknown>;
const LIMITS = { messages: 50, listings: 20, faqs: 200, fields: 500 } as const;
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** A IA enviou este link nesta conversa? Falha de entrega, nota interna e outro anúncio não contam. */
async function sentByAi(db: GuestAiDb, conversationId: string, listingId: string): Promise<boolean> {
  const { data, error } = await db
    .from("property_chat_messages")
    .select("content, sender_type, delivery_status, is_internal_note")
    .eq("conversation_id", conversationId)
    .eq("sender_type", "ai")
    .like("content", `%/rooms/${listingId}%`)
    .order("created_at", { ascending: false })
    .limit(LIMITS.messages);
  if (error || !Array.isArray(data)) return false;
  const link = new RegExp(`airbnb\\.com(?:\\.br)?/rooms/${listingId}(?!\\d)`, "i");
  return (data as Row[]).some(
    (m) => m["sender_type"] === "ai" && m["is_internal_note"] !== true && m["delivery_status"] !== "queued" && classifyDelivery((m["delivery_status"] as string | null) ?? null) !== "failed" && link.test(str(m["content"])),
  );
}

export async function fetchOfferedListing(
  turn: ValidatedTurn,
  listingId: string,
  o: { offeredNow: boolean },
  deps?: { db?: GuestAiDb },
): Promise<OfferedListingFacts | null> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  if (!/^\d{6,24}$/.test(listingId)) return null;
  try {
    const db = deps?.db ?? (await getGuestAiDb());
    if (!o.offeredNow && !(await sentByAi(db, turn.conversationId, listingId))) return null;
    const listings = await db.from("property_listing_raw_data").select(OFFERED_LISTING_SELECT).eq("airbnb_listing_id", listingId).is("sync_paused_at", null).is("not_found_at", null).order("synced_at", { ascending: false }).limit(LIMITS.listings);
    if (listings.error || !Array.isArray(listings.data)) return null;
    const rows = listings.data as Row[];
    const props = await db
      .from("properties")
      .select(cols(OFFERED_LISTING_PROPERTY_COLUMNS))
      .eq("owner_id", turn.tenantId)
      .is("archived_at", null)
      .in("id", [...new Set([turn.propertyId, ...rows.map((r) => str(r["property_id"])).filter(Boolean)])]);
    if (props.error || !Array.isArray(props.data)) return null;
    const units = (props.data as Row[]).filter((p) => p["owner_id"] === turn.tenantId && !p["archived_at"]);
    const cityOf = (p: Row | undefined) => str(p?.["city"]).trim().toLowerCase();
    const city = cityOf(units.find((p) => p["id"] === turn.propertyId));
    const row = rows.find((r) => r["property_id"] !== turn.propertyId && units.some((p) => p["id"] === r["property_id"] && city && cityOf(p) === city));
    const unit = row && units.find((p) => p["id"] === row["property_id"]);
    const name = unit ? publicPropertyTitle(str(unit["name"])) : null;
    if (!row || !unit || !name) return null;
    const id = str(unit["id"]);
    const [faqs, fields, clean] = await Promise.all([
      db.from("property_faqs").select("id, property_id, question, answer").eq("property_id", id).order("id", { ascending: true }).limit(LIMITS.faqs),
      db.from("property_playbook_entries").select("property_id, field_key, custom_label, custom_audience, value").eq("property_id", id).order("field_key", { ascending: true }).limit(LIMITS.fields),
      fetchUnitCleaner(db, id, turn.tenantId),
    ]);
    // sem a conferência com os valores cadastrados, nada sai: a leitura é de outra unidade
    if (!clean || faqs.error || fields.error || !Array.isArray(faqs.data) || !Array.isArray(fields.data) || !Array.isArray(row["facts"])) return null;
    return buildOfferedListingFacts({
      name,
      url: `https://www.airbnb.com.br/rooms/${listingId}`,
      address: str(unit["address"]) || null,
      facts: (row["facts"] as Row[]).filter((f) => typeof f?.["key"] === "string" && typeof f["content"] === "string").map((f) => ({ key: str(f["key"]), content: plainGuideTags(str(f["content"])) })),
      notes: publicNotes(id, faqs.data as Row[], fields.data as Row[]),
      clean,
      partial: faqs.data.length >= LIMITS.faqs || fields.data.length >= LIMITS.fields,
    });
  } catch {
    return null;
  }
}

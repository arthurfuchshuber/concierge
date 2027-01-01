// M7.5.126 (01/01/2027, titular: "a IA precisa enxergar tudo sobre todos os imóveis"): o que é público de QUALQUER
// acomodação ativa da conta do turno, livre ou ocupada. Informar não é oferecer: daqui não sai link, preço nem prova de
// disponibilidade. Endereço, acesso e credencial nunca saem; sem a conferência das senhas cadastradas, texto nenhum sai.
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { assertIssued } from "@/lib/guest-ai/trust";
import { buildOfferedListingFacts } from "@/lib/guest-ai/offered-listing";
import { normalizeLivingRows } from "@/lib/guest-ai/learning/learning";
import type { PortfolioUnitFacts, PortfolioUnitResult } from "@/lib/guest-ai/tools/contracts";
import { plainGuideTags } from "@/lib/guide-tags";
import { faqAudience } from "@/lib/playbook-build";
import { getGuestAiDb, type GuestAiDb } from "./client.server";
import { fetchUnitCleaner } from "./credentials.server";
import { LIVING_DOCUMENT_COLUMNS, PORTFOLIO_UNIT_COLUMNS, cols } from "./projections";
import { availableAmenities } from "./property-calendar.server";
import { matchOwnName, plainName } from "./property-origin.server";
import { publicPropertyTitle } from "./public-title";
import { publicNotes } from "./same-place.server";

type Row = Record<string, unknown>;
const LIMITS = { units: 300, learnings: 200, faqs: 200, fields: 500 } as const;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export async function fetchPortfolioUnit(
  turn: ValidatedTurn,
  q: { name: string; checkin: string | null; checkout: string | null },
  deps?: { db?: GuestAiDb },
): Promise<PortfolioUnitResult | null> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  const wanted = plainName(q.name);
  try {
    const db = deps?.db ?? (await getGuestAiDb());
    const res = await db.from("properties").select(cols(PORTFOLIO_UNIT_COLUMNS)).eq("owner_id", turn.tenantId).is("archived_at", null).limit(LIMITS.units);
    if (res.error || !Array.isArray(res.data)) return null;
    const ours = (res.data as unknown as Row[])
      .filter((r) => r["owner_id"] === turn.tenantId && !r["archived_at"])
      .map((r) => {
        const title = publicPropertyTitle(str(r["name"])) ?? "";
        return { row: r, title, name: plainName(title) };
      })
      .filter((r) => r.name);
    const found = wanted ? matchOwnName(ours, wanted) : [];
    // mesmo nome em duas, ou nome que não é nosso: devolve só os nomes, para a pessoa certa ser escolhida
    if (found.length !== 1) return { status: "choose", names: (found.length ? found : ours).map((r) => r.title) };
    const unit = found[0]!;
    const id = str(unit.row["id"]);
    // a própria acomodação da conversa já está inteira no contexto
    if (id === turn.propertyId) return { status: "current", name: unit.title };

    const period = q.checkin && q.checkout ? { checkin: q.checkin, checkout: q.checkout } : null;
    const [listing, learnings, faqs, fields, busy, clean] = await Promise.all([
      db.from("property_listing_raw_data").select("property_id, synced_at, facts:normalized->facts").eq("property_id", id).order("synced_at", { ascending: false }).limit(1),
      db.from("guest_ai_learning_entries").select(cols(LIVING_DOCUMENT_COLUMNS)).eq("property_id", id).eq("status", "approved").order("decided_at", { ascending: false }).limit(LIMITS.learnings),
      db.from("property_faqs").select("id, property_id, question, answer").eq("property_id", id).order("id", { ascending: true }).limit(LIMITS.faqs),
      db.from("property_playbook_entries").select("property_id, field_key, custom_label, custom_audience, value").eq("property_id", id).order("field_key", { ascending: true }).limit(LIMITS.fields),
      // só se HÁ noite tomada: nunca quem, por quê nem até quando
      period
        ? db.from("property_reservations").select("id").eq("property_id", id).in("status", ["confirmed", "blocked"]).lt("checkin_date", period.checkout).gt("checkout_date", period.checkin).limit(1)
        : Promise.resolve(null),
      fetchUnitCleaner(db, id, turn.tenantId),
    ]);
    const read = [listing, learnings, faqs, fields];
    if (!clean || read.some((r) => r.error || !Array.isArray(r.data))) return null;
    const address = str(unit.row["address"]) || null;
    const raw = ((listing.data as Row[])[0]?.["facts"] ?? []) as Row[];
    const publicFacts = buildOfferedListingFacts({
      name: unit.title,
      url: "",
      address,
      facts: (Array.isArray(raw) ? raw : []).filter((f) => typeof f?.["key"] === "string" && typeof f["content"] === "string").map((f) => ({ key: str(f["key"]), content: plainGuideTags(str(f["content"])) })),
      notes: publicNotes(id, faqs.data as Row[], fields.data as Row[]),
      clean,
      partial: (faqs.data as Row[]).length >= LIMITS.faqs || (fields.data as Row[]).length >= LIMITS.fields,
    });
    // aprendizado aprovado passa pela mesma regra e pelo mesmo filtro. O de acesso e chegada é só de quem se hospeda lá, e a
    // categoria não basta: a frase passa pela MESMA classificação de audiência do Dossiê (só o público sai)
    const learned = normalizeLivingRows(id, learnings.data as unknown[]).filter((l) => l.category !== "acesso_e_chegada" && faqAudience(l.statement) === "P");
    const taught = buildOfferedListingFacts({ name: unit.title, url: "", address, facts: [], notes: learned.map((l) => l.statement), clean });
    const facts: PortfolioUnitFacts = {
      propertyId: id,
      name: unit.title,
      checkinTime: str(unit.row["checkin_time"]) || null,
      checkoutTime: str(unit.row["checkout_time"]) || null,
      maxGuests: num(unit.row["airbnb_guest_count"]),
      bedrooms: num(unit.row["airbnb_bedroom_count"]),
      bathrooms: num(unit.row["airbnb_bathroom_count"]),
      amenities: availableAmenities(unit.row["airbnb_amenities"], 60),
      blocks: publicFacts.blocks,
      learned: taught.blocks.flatMap((b) => b.lines),
      occupied: !period || !busy || busy.error || !Array.isArray(busy.data) ? null : busy.data.length > 0,
      partial: publicFacts.partial,
    };
    return { status: "found", unit: facts };
  } catch {
    return null;
  }
}

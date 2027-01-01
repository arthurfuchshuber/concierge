// M7.5.126 · mensagens recentes de OUTRAS conversas da conta que podem falar do entorno desta acomodação. Nada daqui vai à
// IA que responde: só o leitor isolado vê o texto, já sem senha, código, contato e números longos.
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { assertIssued } from "@/lib/guest-ai/trust";
import { classifyDelivery, classifySpeaker } from "@/lib/guest-ai/history";
import { buildPropertyComplex } from "@/lib/guest-ai/property-complex";
import { SURROUNDINGS_NEIGHBORHOOD_METERS, SURROUNDINGS_STREET_METERS, straightMeters, type SurroundingsMessage, type SurroundingsReach } from "@/lib/guest-ai/surroundings";
import { getGuestAiDb, type GuestAiDb } from "./client.server";
import { cleanTextFields, fetchTextCleaner } from "./credentials.server";
import { SAME_GUEST_MESSAGE_COLUMNS, SURROUNDINGS_CONVERSATION_COLUMNS, SURROUNDINGS_PROPERTY_COLUMNS, cols } from "./projections";
import { publicPropertyTitle } from "./public-title";

type Row = Record<string, unknown>;
export const SURROUNDINGS_LIMITS = { days: 7, units: 300, conversations: 80, messages: 80, chars: 280 } as const;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const fold = (v: unknown) => str(v).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Cidade só vale com estado e país: há cidades de mesmo nome. Sem os três, não há alcance municipal. */
const town = (r: Row) => {
  const parts = [fold(r["city"]), fold(r["state"]), fold(r["country"])];
  return parts.every(Boolean) ? parts.join("|") : null;
};
const point = (r: Row) => {
  const lat = r["lat"] == null ? NaN : Number(r["lat"]);
  const lng = r["lng"] == null ? NaN : Number(r["lng"]);
  return Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0) ? { lat, lng } : null;
};
const mask = (t: string) => t.replace(/\S+@\S+/g, "[contato]").replace(/\d(?:[\s.()\-/]?\d){3,}/g, "[número]");

/** `null` = não deu para ler ou conferir (nunca vale como "nada relatado"). */
export async function fetchSurroundingsMessages(turn: ValidatedTurn, now: Date, deps?: { db?: GuestAiDb }): Promise<{ messages: SurroundingsMessage[]; partial: boolean } | null> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  try {
    const db = deps?.db ?? (await getGuestAiDb());
    const props = await db.from("properties").select(cols(SURROUNDINGS_PROPERTY_COLUMNS)).eq("owner_id", turn.tenantId).is("archived_at", null).limit(SURROUNDINGS_LIMITS.units);
    if (props.error || !Array.isArray(props.data)) return null;
    const ours = (props.data as unknown as Row[]).filter((p) => p["owner_id"] === turn.tenantId && !p["archived_at"]);
    const self = ours.find((p) => str(p["id"]) === turn.propertyId);
    if (!self) return null;
    const units = ours.map((p) => ({ id: str(p["id"]), name: publicPropertyTitle(str(p["name"])), shortDescription: str(p["short_description"]) || null, address: str(p["address"]) || null, city: str(p["city"]) || null }));
    const sameAddress = new Set(buildPropertyComplex(units.find((u) => u.id === turn.propertyId)!, units)?.otherUnits?.map((u) => u.id) ?? []);
    const here = point(self);
    const distance = new Map<string, SurroundingsReach>();
    for (const p of ours) {
      const id = str(p["id"]);
      const there = point(p);
      const meters = here && there ? straightMeters(here, there) : null;
      if (id === turn.propertyId || sameAddress.has(id)) distance.set(id, "condominio");
      else if (meters !== null && meters <= SURROUNDINGS_STREET_METERS) distance.set(id, "rua");
      else if (meters !== null && meters <= SURROUNDINGS_NEIGHBORHOOD_METERS) distance.set(id, "bairro");
      else if (town(self) && town(p) === town(self)) distance.set(id, "cidade");
    }

    const since = new Date(now.getTime() - SURROUNDINGS_LIMITS.days * 86_400_000).toISOString();
    const conv = await db.from("property_chat_conversations").select(cols(SURROUNDINGS_CONVERSATION_COLUMNS)).in("property_id", [...distance.keys()]).gte("last_message_at", since).order("last_message_at", { ascending: false }).limit(SURROUNDINGS_LIMITS.conversations + 1);
    if (conv.error || !Array.isArray(conv.data)) return null;
    // a conversa, a reserva e a sessão da própria pessoa ficam de fora
    const others = new Map(
      (conv.data as unknown as Row[])
        .slice(0, SURROUNDINGS_LIMITS.conversations)
        .filter((c) => str(c["id"]) !== turn.conversationId && str(c["guest_session_id"]) !== turn.guestSessionId && (!turn.reservationId || str(c["reservation_id"]) !== turn.reservationId) && distance.has(str(c["property_id"])))
        .map((c) => [str(c["id"]), str(c["property_id"])]),
    );
    let partial = conv.data.length > SURROUNDINGS_LIMITS.conversations;
    if (!others.size) return { messages: [], partial };
    const res = await db.from("property_chat_messages").select(cols(SAME_GUEST_MESSAGE_COLUMNS)).in("conversation_id", [...others.keys()]).eq("is_internal_note", false).gte("created_at", since).order("created_at", { ascending: false }).limit(SURROUNDINGS_LIMITS.messages + 1);
    if (res.error || !Array.isArray(res.data)) return null;
    partial ||= res.data.length > SURROUNDINGS_LIMITS.messages;
    const rows = (res.data as unknown as Row[]).slice(0, SURROUNDINGS_LIMITS.messages);
    if (!rows.length) return { messages: [], partial };
    // sem a conferência das senhas de TODOS os imóveis envolvidos, texto nenhum segue
    const clean = await fetchTextCleaner(db, [...new Set(rows.map((m) => others.get(str(m["conversation_id"]))!).filter(Boolean))], { complete: true });
    if (!clean) return null;
    const messages = rows.flatMap((m): SurroundingsMessage[] => {
      const conversation = str(m["conversation_id"]);
      const property = others.get(conversation);
      const role = classifySpeaker(m["role"] as never, m["sender_type"] as never);
      const delivery = (m["delivery_status"] as string | null) ?? null;
      // o que a nossa IA disse não vira relato: só hóspede e equipe
      if (!property || (role !== "guest" && role !== "team") || m["is_internal_note"] === true || delivery === "queued" || classifyDelivery(delivery) === "failed") return [];
      const [scrubbed] = cleanTextFields([{ content: str(m["content"]) }], ["content"], clean);
      const text = mask(scrubbed!.content).replace(/\s+/g, " ").trim().slice(0, SURROUNDINGS_LIMITS.chars);
      return text ? [{ text, who: role === "guest" ? "hospede" : "equipe", at: str(m["created_at"]), distance: distance.get(property)!, conversation }] : [];
    });
    return { messages, partial };
  } catch {
    return null;
  }
}

// M7.5.126: o que ESTE hóspede já conversou em outras reservas, em qualquer acomodação da conta. Identidade só pela conta
// dele na plataforma, lida da reserva vinculada (nome parecido ou telefone digitado nunca valem). Conversa de outra pessoa
// não entra. Senha e código saem mascarados; instrução de acesso dada pela equipe ou pela IA não se repete.
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { assertIssued } from "@/lib/guest-ai/trust";
import { classifyDelivery, classifySpeaker } from "@/lib/guest-ai/history";
import type { PastConversations } from "@/lib/guest-ai/tools/contracts";
import { faqAudience } from "@/lib/playbook-build";
import { getGuestAiDb, type GuestAiDb } from "./client.server";
import { cleanTextFields, fetchUnitCleaner, type TextCleaner } from "./credentials.server";
import { normalizeGuestPhone } from "./guest-profile.server";
import { GUEST_PROFILE_ANCHOR_COLUMNS, SAME_GUEST_MESSAGE_COLUMNS, cols } from "./projections";
import { publicPropertyTitle } from "./public-title";

type Row = Record<string, unknown>;
export const SAME_GUEST_LIMITS = { units: 300, stays: 12, conversations: 24, messages: 60, chars: 500 } as const;
const OTA_ID = /^[a-z][a-z0-9_]{1,31}:[a-z0-9_-]{1,64}$/i;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** A porta da ferramenta, presa ao turno; `null` quando não há como saber quem é a pessoa (ferramenta não oferecida). */
export function pastConversationsPort(turn: ValidatedTurn, bind: (signal: AbortSignal) => Promise<GuestAiDb> | GuestAiDb) {
  return turn.reservationId ? async (signal: AbortSignal) => fetchSameGuestHistory(turn, { db: await bind(signal) }) : null;
}

export async function fetchSameGuestHistory(turn: ValidatedTurn, deps?: { db?: GuestAiDb }): Promise<PastConversations | null> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  const none: PastConversations = { status: "sem_identidade" };
  if (!turn.reservationId) return none;
  try {
    const db = deps?.db ?? (await getGuestAiDb());
    const anchor = await db.from("property_reservations").select(cols(GUEST_PROFILE_ANCHOR_COLUMNS)).eq("id", turn.reservationId).eq("property_id", turn.propertyId).maybeSingle();
    if (anchor.error) return null;
    const a = anchor.data as { ota_guest_id?: unknown; phones?: unknown } | null;
    const ota = str(a?.ota_guest_id);
    // no WhatsApp, quem escreve só é o titular se o número da sessão for o oficial dele (acompanhante não herda nada)
    if (turn.surface === "whatsapp") {
      const session = turn.guestSessionId.startsWith("wa:") ? normalizeGuestPhone(turn.guestSessionId.slice(3)) : null;
      const official = Array.isArray(a?.phones) ? a.phones.map(normalizeGuestPhone) : [];
      if (!session || !official.includes(session)) return none;
    }
    if (!OTA_ID.test(ota)) return none;

    const props = await db.from("properties").select(cols(["id", "owner_id", "name"])).eq("owner_id", turn.tenantId).limit(SAME_GUEST_LIMITS.units + 1);
    if (props.error || !Array.isArray(props.data)) return null;
    const names = new Map((props.data as unknown as Row[]).filter((p) => p["owner_id"] === turn.tenantId).map((p) => [str(p["id"]), publicPropertyTitle(str(p["name"])) ?? ""]));
    const stays = await db.from("property_reservations").select("id, property_id").in("property_id", [...names.keys()]).eq("guest_contacts->>ota_guest_id", ota).limit(SAME_GUEST_LIMITS.stays + 1);
    if (stays.error || !Array.isArray(stays.data)) return null;
    // teto batido em qualquer etapa: o retorno é um recorte, nunca "o histórico inteiro"
    let partial = props.data.length > SAME_GUEST_LIMITS.units || stays.data.length > SAME_GUEST_LIMITS.stays;
    const stayIds = (stays.data as Row[]).map((r) => str(r["id"])).filter((id) => id && id !== turn.reservationId);
    if (!stayIds.length) return { status: "found", messages: [], partial };
    const conv = await db.from("property_chat_conversations").select("id, property_id").in("reservation_id", stayIds).in("property_id", [...names.keys()]).limit(SAME_GUEST_LIMITS.conversations + 1);
    if (conv.error || !Array.isArray(conv.data)) return null;
    partial ||= conv.data.length > SAME_GUEST_LIMITS.conversations;
    const unitOf = new Map((conv.data as Row[]).filter((c) => str(c["id"]) !== turn.conversationId && names.has(str(c["property_id"]))).map((c) => [str(c["id"]), str(c["property_id"])]));
    if (!unitOf.size) return { status: "found", messages: [], partial };
    const res = await db.from("property_chat_messages").select(cols(SAME_GUEST_MESSAGE_COLUMNS)).in("conversation_id", [...unitOf.keys()]).eq("is_internal_note", false).order("created_at", { ascending: false }).limit(SAME_GUEST_LIMITS.messages + 1);
    if (res.error || !Array.isArray(res.data)) return null;
    const rows = res.data as unknown as Row[];

    // senha cadastrada de qualquer das acomodações envolvidas some; sem a conferência da acomodação, o texto dela não sai
    const units = [...new Set([turn.propertyId, ...unitOf.values()])];
    const cleaners = new Map<string, TextCleaner | null>(await Promise.all(units.map(async (id) => [id, await fetchUnitCleaner(db, id, turn.tenantId)] as const)));
    const all = [...cleaners.values()].filter((c): c is TextCleaner => !!c);

    const messages = rows.slice(0, SAME_GUEST_LIMITS.messages).reverse().flatMap((m) => {
      const unit = unitOf.get(str(m["conversation_id"]));
      const role = classifySpeaker(m["role"] as never, m["sender_type"] as never);
      const delivery = (m["delivery_status"] as string | null) ?? null;
      // só o que a pessoa disse e o que ela ouviu de nós (equipe e IA); aviso de sistema ou falante desconhecido não entra
      if (role !== "guest" && role !== "team" && role !== "legacy_ai") return [];
      if (!unit || !cleaners.get(unit) || m["is_internal_note"] === true || delivery === "queued" || classifyDelivery(delivery) === "failed") return [];
      const [scrubbed] = cleanTextFields([{ content: str(m["content"]) }], ["content"], (t) => all.reduce((v, clean) => clean(v), t));
      const text = scrubbed!.content.replace(/\s+/g, " ").trim();
      if (!text || (role !== "guest" && faqAudience(text) !== "P")) return [];
      return [{ propertyName: names.get(unit)!, who: role === "guest" ? ("hospede" as const) : ("nos" as const), at: str(m["created_at"]).slice(0, 10), text: text.slice(0, SAME_GUEST_LIMITS.chars) }];
    });
    return { status: "found", messages, partial: partial || rows.length > SAME_GUEST_LIMITS.messages };
  } catch {
    return null;
  }
}

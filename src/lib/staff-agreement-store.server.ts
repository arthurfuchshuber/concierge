/**
 * M7.5.67: onde a leitura do combinado da equipe fica (`ai_system_events`, um evento por mensagem, sem texto) e como se sabe o
 * que vale agora. Só leitura e registro; quem lê a fala é `host-milestone`, quem atualiza o card é `staff-agreement-card`.
 */
import { createHash } from "node:crypto";
import { createServerOnlyFn } from "@tanstack/react-start";
import type { DecisionOption } from "@/lib/guest-ai-decision";
import { metaOf } from "@/lib/team-decision";
import {
  latestAgreements,
  NO_AGREEMENTS,
  readFromEvent,
  type AgreementItem,
  type AgreementRead,
  type AgreementSubject,
  type StaffAgreements,
} from "@/lib/staff-agreement";

export const AGREEMENT_READ_EVENT = "guest_ai.staff_agreement_read";
/** Falas da equipe olhadas para trás: além disso, a conversa já é outra. */
const MESSAGES = 60;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from(table: string): any };

// `createServerOnlyFn`: sem ele o `node:crypto` entra no pacote do navegador e a compilação quebra
export const textHash = createServerOnlyFn((text: string): string =>
  createHash("sha256").update(text.replace(/\s+/g, " ").trim()).digest("hex").slice(0, 32),
);

/** Lança quando não consegue ler: quem chama não confirma nada. */
export async function loadAgreements(
  db: Db,
  i: { conversationId: string; reservationId: string | null },
): Promise<StaffAgreements> {
  if (!i.reservationId) return NO_AGREEMENTS;
  const msgs = await db
    .from("property_chat_messages")
    .select("id, content, created_at, sender_user_id")
    .eq("conversation_id", i.conversationId)
    .eq("role", "assistant")
    .eq("sender_type", "human")
    .eq("is_internal_note", false)
    .order("created_at", { ascending: false })
    .limit(MESSAGES);
  if (msgs.error || !Array.isArray(msgs.data)) throw new Error("agreement_messages_failed");
  const messages = (
    msgs.data as Array<{
      id: string;
      content: string | null;
      created_at: string;
      sender_user_id: string | null;
    }>
  )
    // anexo sem texto não diz nada sobre horário
    .filter((m) => (m.content ?? "").trim())
    .map((m) => ({
      id: m.id,
      created_at: m.created_at,
      sender_user_id: m.sender_user_id ?? null,
      textHash: textHash(m.content!),
    }));
  if (!messages.length) return NO_AGREEMENTS;
  const ev = await db
    .from("ai_system_events")
    .select("entity_id, metadata")
    .eq("event_type", AGREEMENT_READ_EVENT)
    .in(
      "entity_id",
      messages.map((m) => m.id),
    );
  if (ev.error || !Array.isArray(ev.data)) throw new Error("agreement_reads_failed");
  const reads = (ev.data as Array<{ entity_id: string; metadata: unknown }>)
    .map((e) => readFromEvent(e.entity_id, e.metadata))
    .filter((r): r is AgreementRead => r !== null);
  const latest = latestAgreements(messages, reads, i.reservationId);
  if (!latest.entry_time && !latest.exit_time) return latest;

  // o toque da equipe num botão, depois da fala, prevalece: o que ele não concedeu não está mais combinado
  const dec = await db
    .from("guest_ai_human_decisions")
    .select("decided_option_id, decided_at, options")
    .eq("conversation_id", i.conversationId)
    .eq("status", "decided")
    .order("decided_at", { ascending: false })
    .limit(20);
  if (dec.error || !Array.isArray(dec.data)) throw new Error("agreement_decisions_failed");
  const undone = (subject: AgreementSubject): boolean => {
    const a = latest[subject];
    return (
      !!a &&
      (
        dec.data as Array<{
          decided_option_id: string | null;
          decided_at: string | null;
          options: DecisionOption[] | null;
        }>
      ).some((d) => {
        const option = d.options?.find((o) => o.id === d.decided_option_id);
        const meta = metaOf(d.options);
        if (!option?.effect || meta?.subject !== subject || meta.reservation_id !== i.reservationId)
          return false;
        if (Date.parse(String(d.decided_at)) < Date.parse(a.messageAt)) return false;
        // negar pelo botão o que a fala já recusava confirma a recusa, não a desfaz
        if (a.verdict === "refused") return option.effect !== "deny";
        return option.effect !== "grant" || option.time !== a.time;
      })
    );
  };
  return {
    entry_time: undone("entry_time") ? null : latest.entry_time,
    exit_time: undone("exit_time") ? null : latest.exit_time,
  };
}

/** O mesmo texto, letra por letra, na conversa de outra reserva: indício de mensagem programada. Erro de leitura conta como indício. */
export async function sentElsewhere(
  db: Db,
  i: { conversationId: string; reservationId: string; text: string },
): Promise<boolean> {
  const same = await db
    .from("property_chat_messages")
    .select("conversation_id")
    .eq("content", i.text)
    .eq("role", "assistant")
    .neq("conversation_id", i.conversationId)
    .limit(20);
  if (same.error || !Array.isArray(same.data)) return true;
  if (!same.data.length) return false;
  const ids = [
    ...new Set((same.data as Array<{ conversation_id: string }>).map((m) => m.conversation_id)),
  ];
  const convs = await db
    .from("property_chat_conversations")
    .select("id, reservation_id")
    .in("id", ids);
  return (
    !!convs.error ||
    !Array.isArray(convs.data) ||
    (convs.data as Array<{ reservation_id: string | null }>).some(
      (c) => c.reservation_id !== i.reservationId,
    )
  );
}

export async function recordAgreementRead(
  db: Db,
  i: {
    messageId: string;
    conversationId: string;
    propertyId: string;
    tenantId: string | null;
    reservationId: string;
    text: string;
    templated: boolean;
    items: readonly AgreementItem[];
  },
): Promise<boolean> {
  const { eventIdOf, recordSystemEvent } = await import("@/lib/audit/events.server");
  return await recordSystemEvent(db as never, {
    id: eventIdOf(AGREEMENT_READ_EVENT, i.messageId),
    tenantId: i.tenantId,
    actorType: "AI_AGENT",
    eventType: AGREEMENT_READ_EVENT,
    eventCategory: "AI_DECISION",
    entityType: "property_chat_message",
    entityId: i.messageId,
    source: "guest_ai",
    conversationId: i.conversationId,
    propertyId: i.propertyId,
    metadata: {
      reservation_id: i.reservationId,
      text_hash: textHash(i.text),
      templated: i.templated,
      items: [...i.items],
    },
  });
}

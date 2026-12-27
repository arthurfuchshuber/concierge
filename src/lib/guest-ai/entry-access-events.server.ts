/**
 * M7.5.62 · avisos internos sobre o acesso, para a equipe corrigir o cadastro. Só códigos e o imóvel: nunca o texto da
 * instrução, a fala do hóspede, rótulo ou valor. Melhor esforço: nunca lança.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { eventIdOf, recordSystemEvent, type SystemEventInput } from "@/lib/audit/events.server";
import { getGuestAiDb } from "@/lib/guest-ai/data/client.server";
import type { ValidatedTurn } from "@/lib/guest-ai/types";

export type EntryAccessNotice = "instruction_withheld" | "instruction_partial" | "credential_unnamed";

export interface EntryAccessEventInput {
  turn: Pick<ValidatedTurn, "tenantId" | "propertyId" | "conversationId" | "messageId" | "surface">;
  notice: EntryAccessNotice;
  /** Dia do aviso (AAAA-MM-DD): o da instrução sai uma vez por imóvel e dia, não a cada turno. */
  day: string;
}

export async function recordEntryAccessEvent(
  i: EntryAccessEventInput,
  record?: (e: SystemEventInput) => Promise<boolean>,
): Promise<void> {
  try {
    const eventType = `guest_ai.${i.notice}`;
    const ofMessage = i.notice === "credential_unnamed";
    const save = record ?? (async (e: SystemEventInput) => recordSystemEvent((await getGuestAiDb()) as unknown as SupabaseClient, e));
    await save({
      id: eventIdOf(eventType, ofMessage ? i.turn.messageId : `${i.turn.propertyId}:${i.day}`),
      tenantId: i.turn.tenantId,
      actorType: "AI_AGENT",
      eventType,
      eventCategory: "AI_DECISION",
      entityType: ofMessage ? "property_chat_message" : "property",
      entityId: ofMessage ? i.turn.messageId : i.turn.propertyId,
      source: "guest_ai",
      channel: i.turn.surface,
      severity: "notice",
      propertyId: i.turn.propertyId,
      ...(ofMessage ? { conversationId: i.turn.conversationId } : {}),
      metadata: { contract_version: 1 },
    });
  } catch {
    /* melhor esforço */
  }
}

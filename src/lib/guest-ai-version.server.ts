/**
 * M8 (26/12/2026): dicionário das versões da IA do hóspede. O turno leva só o código (`turn/version-mark.ts`); aqui fica,
 * uma vez por código e geração, o que ele significa. Fora de `guest-ai/`, que não escreve em tabela.
 */
import type { GuestAiVersion } from "@/lib/guest-ai/turn/version-mark";

export const GUEST_AI_VERSION_EVENT = "guest_ai.version";

/** Já gravadas por este processo: o turno seguinte não faz nenhuma chamada. */
const recorded = new Set<string>();

/** Melhor esforço: nunca lança. O id vem do conteúdo, então a repetição entre processos é recusada pela chave da tabela. */
export async function recordGuestAiVersion(v: GuestAiVersion): Promise<void> {
  const key = `${v.code}:${v.build}`;
  if (recorded.has(key)) return;
  recorded.add(key);
  try {
    const { eventIdOf, recordSystemEvent } = await import("@/lib/audit/events.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const ok = await recordSystemEvent(supabaseAdmin, {
      id: eventIdOf(GUEST_AI_VERSION_EVENT, key),
      actorType: "SYSTEM",
      eventType: GUEST_AI_VERSION_EVENT,
      eventCategory: "AI_DECISION",
      entityType: "guest_ai_version",
      entityId: v.code,
      metadata: { ...v },
    });
    if (!ok) recorded.delete(key);
  } catch {
    recorded.delete(key);
    console.error("[ia-turno] registro da versão falhou");
  }
}

/**
 * PREVISÃO DITA ANTES DO VÍNCULO (M7.5.84). Só servidor.
 *
 * O hóspede diz a que horas chega (ou sai), a IA entende, e a política recusa com `no_reservation` porque a reserva ainda
 * não está ligada à conversa. Quando o vínculo é gravado, esta rotina volta à leitura JÁ GUARDADA em
 * `guest_ai_ops_actions` e a avalia contra a reserva, pela mesma política. Não chama modelo e não escreve ao hóspede.
 *
 *  - Vale a ÚLTIMA leitura de cada ação, com qualquer desfecho: só segue se ela terminou em `no_reservation`.
 *  - Mensagem do hóspede que a IA ainda não leu pode corrigir o horário: não grava. Conferido de novo antes da escrita.
 *  - Só preenche card sem horário (`fillEmptyEta`).
 *  - A recusa fica como história (a chave de lá é mensagem + ação); o resultado vai para `ai_system_events`.
 * Nunca lança.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { GuestSurface, ValidatedTurn } from "@/lib/guest-ai/types";
import type { OpsState } from "@/lib/guest-ai/data/ops-state.server";
import type { SilentContext } from "@/lib/guest-silent-facts.server";

export const ETA_AFTER_LINK_EVENT = "guest_ai.eta_after_link";

const CARD_OF = { eta_checkin: "checkin", eta_checkout: "checkout" } as const;
type EtaAction = keyof typeof CARD_OF;
const ETA_ACTIONS = Object.keys(CARD_OF) as EtaAction[];

interface Reading {
  id: string;
  action: EtaAction;
  mode: string;
  code: string | null;
  trigger_message_id: string;
  evidence_message_id: string | null;
  proposed_date: string | null;
  proposed_time: string | null;
}

export interface EtaAfterLinkPorts {
  enabled(propertyId: string): boolean;
  validate(req: { surface: GuestSurface; conversationId: string; messageId: string; expectedOwnerId: string | null }): Promise<ValidatedTurn>;
  loadContext(turn: ValidatedTurn, signal: AbortSignal): Promise<Pick<SilentContext, "phase" | "timezone">>;
  loadState(turn: ValidatedTurn, signal: AbortSignal): Promise<OpsState>;
}

const DEADLINE_MS = 20_000;

/** A última leitura de cada ação que ficou sem reserva. Leitura posterior com outro desfecho encerra o assunto. */
async function pendingReadings(db: SupabaseClient, conversationId: string): Promise<Reading[]> {
  const latest = await Promise.all(
    ETA_ACTIONS.map((action) =>
      db
        .from("guest_ai_ops_actions")
        .select("id, action, mode, code, trigger_message_id, evidence_message_id, proposed_date, proposed_time")
        .eq("conversation_id", conversationId)
        .eq("action", action)
        .order("created_at", { ascending: false })
        .limit(1),
    ),
  );
  return latest
    .flatMap((r) => (r.error ? [] : ((r.data ?? []) as unknown as Reading[])))
    .filter((r) => r.mode === "live" && r.code === "no_reservation");
}

/**
 * Há fala do hóspede que a IA não leu depois desta leitura? Na dúvida, `unknown` (e nada é gravado).
 * A própria mensagem de origem conta como lida mesmo com o turno dela ainda aberto: a linha só nasce depois da leitura
 * e da avaliação, e a chave mensagem + ação impede que ela mude depois.
 */
async function unreadGuestMessage(db: SupabaseClient, conversationId: string, reading: Reading): Promise<"none" | "unread" | "unknown"> {
  const newest = await db
    .from("property_chat_messages")
    .select("id")
    .eq("conversation_id", conversationId)
    .eq("role", "user")
    .eq("sender_type", "guest")
    .eq("is_internal_note", false)
    .order("created_at", { ascending: false })
    .limit(1);
  const id = (newest.data as Array<{ id: string }> | null)?.[0]?.id;
  if (newest.error || !id) return "unknown";
  if (id === reading.trigger_message_id || id === reading.evidence_message_id) return "none";
  const turn = await db
    .from("guest_ai_turns")
    .select("outcome_kind, outcome_code")
    .eq("conversation_id", conversationId)
    .eq("trigger_message_id", id)
    .limit(1);
  if (turn.error) return "unknown";
  const t = (turn.data as Array<{ outcome_kind: string | null; outcome_code: string | null }> | null)?.[0];
  // Só o turno que terminou com uma decisão da IA sobre a fala conta como lido.
  const read =
    (t?.outcome_kind === "reply" || t?.outcome_kind === "silence") &&
    (t.outcome_code === null || t.outcome_code === "silence" || t.outcome_code === "no_question_ack");
  return read ? "none" : "unread";
}

async function fillOne(db: SupabaseClient, conversationId: string, surface: GuestSurface, reading: Reading, ports: EtaAfterLinkPorts): Promise<void> {
  if (!reading.evidence_message_id || !reading.proposed_date || !reading.proposed_time) return;
  const card = CARD_OF[reading.action];
  // O turno é o da fala que trouxe o horário, já com a reserva que acabou de ser ligada.
  const turn = await ports.validate({ surface, conversationId, messageId: reading.evidence_message_id, expectedOwnerId: null });
  if (!turn.reservationId || !ports.enabled(turn.propertyId)) return;

  const attempt = async (): Promise<string> => {
    if ((await unreadGuestMessage(db, conversationId, reading)) !== "none") return "unread_guest_message";
    const signal = AbortSignal.timeout(DEADLINE_MS);
    const [ctx, state] = await Promise.all([ports.loadContext(turn, signal), ports.loadState(turn, signal)]);
    if (state.cards?.[card]?.arrivalTimeOverride) return "already_filled";
    const { evaluateEtaOnStay } = await import("@/lib/guest-ai/ops/policy");
    const { NO_AI_HANDOFF_REASON } = await import("@/lib/guest-ai/slot.server");
    const verdict = evaluateEtaOnStay(
      {
        ...state,
        decision: { hospitalityMilestone: null, milestoneQuote: null, guestEtas: [] },
        history: [{ ref: turn.messageId, messageId: turn.messageId, speaker: "guest", text: "", ...(turn.messageCreatedAt ? { at: turn.messageCreatedAt } : {}) }],
        phase: ctx.phase,
        timezone: ctx.timezone,
        now: new Date(),
        defaultHandoffReason: NO_AI_HANDOFF_REASON,
      },
      { card, date: reading.proposed_date!, time: reading.proposed_time!.slice(0, 5) },
      turn.messageId,
    );
    if (verdict.code) return verdict.code;
    // O hóspede pode ter escrito enquanto o estado era lido.
    if ((await unreadGuestMessage(db, conversationId, reading)) !== "none") return "unread_guest_message";
    const { fillEmptyEta } = await import("@/lib/guest-ai-ops-apply.server");
    return await fillEmptyEta(db, { kind: card, propertyId: turn.propertyId, reservationId: turn.reservationId!, time: verdict.proposedTime! });
  };
  const outcome = await attempt().catch(() => "failed");

  const { eventIdOf, recordSystemEvent } = await import("@/lib/audit/events.server");
  await recordSystemEvent(db, {
    // a mesma leitura na mesma reserva dá sempre o mesmo evento
    id: eventIdOf(ETA_AFTER_LINK_EVENT, `${reading.id}:${turn.reservationId}`),
    tenantId: turn.tenantId,
    actorType: "AI_AGENT",
    eventType: ETA_AFTER_LINK_EVENT,
    eventCategory: "CONVERSATION",
    entityType: "property_chat_message",
    entityId: turn.messageId,
    reason: outcome === "filled" ? null : outcome,
    source: "guest_ai",
    severity: outcome === "failed" ? "warning" : "info",
    conversationId,
    propertyId: turn.propertyId,
    metadata: { outcome, action: reading.action, ops_action_id: reading.id, reservation_id: turn.reservationId },
  });
}

/** Execução, com as portas injetáveis. */
export async function runEtaAfterLink(db: SupabaseClient, conversationId: string, loadPorts: () => Promise<EtaAfterLinkPorts>): Promise<void> {
  const readings = await pendingReadings(db, conversationId);
  if (readings.length === 0) return;
  const conv = await db.from("property_chat_conversations").select("guest_session_id").eq("id", conversationId).maybeSingle();
  const session = (conv.data as { guest_session_id?: string | null } | null)?.guest_session_id;
  if (conv.error || !session) return;
  const surface: GuestSurface = session.startsWith("wa:") ? "whatsapp" : session.startsWith("airbnb:") ? "airbnb" : "guide_chat";
  const ports = await loadPorts();
  for (const reading of readings) {
    try {
      await fillOne(db, conversationId, surface, reading, ports);
    } catch {
      console.warn("[previsao-apos-vinculo] leitura interrompida", reading.action);
    }
  }
}

/** Porta do vínculo: em segundo plano, sem atrasar o recebimento da mensagem ou da reserva. */
export async function fillEtaAfterLink(db: SupabaseClient, conversationId: string): Promise<void> {
  const { runInBackground } = await import("@/lib/background.server");
  await runInBackground(async () => {
    try {
      await runEtaAfterLink(db, conversationId, async () => (await import("@/lib/guest-silent-facts.server")).productionPorts(db));
    } catch {
      console.warn("[previsao-apos-vinculo] falhou");
    }
  });
}

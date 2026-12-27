/**
 * TURNO DO CHAT DO GUIA depois da geração (M7.5.23, etapa 2). Uma sequência só para quem gera: a requisição do hóspede
 * (`/api/public/guide-chat`) e a retomada quando a equipe devolve a conversa (`runGuideResumeTurn`).
 *
 * A retomada roda em requisição própria (`/api/public/ia/turno`, `surface: "guide_chat"`), disparada pelo banco como a
 * do Airbnb. O corpo só leva identificadores: conversa, imóvel, publicação, plano e mensagem são relidos aqui.
 */
import type { GuestAiReply } from "@/lib/guest-ai/slot.server";
import { alertTeam } from "@/lib/guest-turn-handoff.server";
import * as records from "@/lib/guest-turn-records.server";
import { guideSendBarrier, UNKNOWN_STATE_REASON } from "@/lib/guide-send-barrier.server";

export interface GuideTurn {
  /** `null` = sem resposta da IA: a conversa vai para a equipe. */
  ai: GuestAiReply | null;
  prop: { id: string; name: string; owner_id: string | null };
  conversationId: string;
  trigger: { id: string; created_at: string } | null;
  /** Responsável que a conversa já tinha quando a mensagem chegou (não conta como humano novo). */
  assigneeAtStart: string | null;
  guestName: string | null;
  guestMessage: string;
  /** Quem já recebeu o push desta mensagem na chegada (Fase 57). */
  notifiedUserIds: readonly string[];
  /** M7.1-CREDS-04 (etapa B): instante da reserva da retomada; falas da IA até ele não barram. */
  ownRepliesUntil?: string | null;
  /** Grava a resposta na conversa; `false` = não gravou. */
  deliver: (text: string) => Promise<boolean>;
}

export interface GuideTurnResult {
  reply: string;
  handoff: boolean;
  humanMode?: true;
}

export const GUIDE_UNSAVED_REPLY_REASON =
  "A resposta da IA não pôde ser gravada e a última mensagem do hóspede segue sem resposta.";

/** Leva a conversa à fila da equipe e avisa por push, com um alerta por problema aberto. */
export async function notifyGuideHandoff(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: any,
  turn: Omit<GuideTurn, "deliver" | "assigneeAtStart">,
  reason: string,
  urgency: string | null,
): Promise<import("@/lib/handoff-alert").HandoffAlertPlan> {
  const { ai, prop, conversationId, notifiedUserIds } = turn;
  const { plan, pushAttempt } = await alertTeam(supabaseAdmin, {
    conversationId,
    property: prop,
    reason,
    urgency,
    guestMessage: turn.guestMessage,
    guest: async () => {
      const guestNameForLookup = (turn.guestName ?? "").trim();
      const { data: accessLog } = guestNameForLookup
        ? await supabaseAdmin
            .from("guide_access_logs")
            .select("guest_name, checkin_date")
            .eq("property_id", prop.id)
            .eq("guest_name", guestNameForLookup)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle()
        : { data: null as { guest_name: string; checkin_date: string } | null };
      return {
        name: turn.guestName ?? accessLog?.guest_name ?? null,
        checkinDate: accessLog?.checkin_date ?? null,
      };
    },
    notifiedUserIds,
    extra: { ai_paused: false },
    pushFailureLog: "Handoff push failed",
  });
  // M7.5.7.2 A3: rastro do pedido formal (só INSERT; nunca lança nem muda a decisão)
  await records.recordFormalChange(supabaseAdmin, originOf(turn), ai, {
    barred: false,
    plan,
    push: pushAttempt,
  });
  return plan;
}

const originOf = (turn: Omit<GuideTurn, "deliver" | "assigneeAtStart">): records.TurnOrigin => ({
  channel: "guide_chat",
  tenantId: turn.prop.owner_id,
  propertyId: turn.prop.id,
  conversationId: turn.conversationId,
  messageId: turn.trigger?.id ?? null,
});

/**
 * Fecha o turno. BARREIRA PRÉ-ENVIO: a geração leva até 95 s e a equipe pode ter falado ou assumido nesse intervalo. É
 * a mesma barreira do Airbnb: antes de mexer na conversa e de novo colada na gravação.
 */

export async function completeGuideTurn(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: any,
  turn: GuideTurn,
): Promise<GuideTurnResult> {
  const { ai, conversationId } = turn;
  const checkBarrier = guideSendBarrier(supabaseAdmin, {
    ...turn,
    aiRepliesSeen: ai?.aiRepliesSeen,
  });
  const barrier = await checkBarrier();
  if (barrier === "human") {
    console.log("[guide-chat] resposta da IA descartada: humano na conversa", conversationId);
    // M7.5.7.2 A3: pedido formal barrado por humano também deixa rastro (nunca lança)
    await records.recordFormalChange(supabaseAdmin, originOf(turn), ai, {
      barred: true,
      plan: null,
      push: { kind: "not_attempted" },
    });
    await records.recordReplyNotSent(supabaseAdmin, originOf(turn), ai, "team");
    return { reply: "", handoff: true, humanMode: true };
  }
  // O hóspede escreveu de novo: o turno da mensagem mais nova lê a conversa inteira, responde e encaminha.
  // Outro turno já respondeu esta mensagem: descarte final, sem aviso nem encaminhamento.
  if (barrier === "newer_guest" || barrier === "answered") {
    await records.recordReplyNotSent(
      supabaseAdmin,
      originOf(turn),
      ai,
      records.barredReason(barrier),
    );
    return { reply: "", handoff: false };
  }

  const { NO_AI_HANDOFF_REASON } = await import("@/lib/guest-ai/slot.server");
  // FALLBACK: sem IA, a conversa vai para a fila humana e a equipe é avisada.
  const handoff = barrier === "unknown" ? true : ai ? ai.handoff : true;
  if (barrier === "unknown")
    await notifyGuideHandoff(supabaseAdmin, turn, UNKNOWN_STATE_REASON, "normal");
  else if (handoff) {
    const plan = await notifyGuideHandoff(
      supabaseAdmin,
      turn,
      ai?.handoffReason ?? NO_AI_HANDOFF_REASON,
      ai?.handoffUrgency ?? null,
    );
    await records.recordTransfer(supabaseAdmin, originOf(turn), ai, plan);
  }
  // Estado incerto: não entrega.
  if (barrier !== "clear") {
    await records.recordReplyNotSent(supabaseAdmin, originOf(turn), ai, "unknown_state");
    return { reply: "", handoff };
  }

  const reply = (ai?.reply ?? "").trim();
  if (!reply) return { reply: "", handoff };
  // M7.5.88: a retomada pode ter ficado com esta resposta enquanto o turno demorava; quem perde a reserva não grava.
  // Reserva que falhou por erro não cala o guia: a retomada também não anda sem a dela.
  if (
    ai?.turnId &&
    (await records.claimGuideDelivery(
      supabaseAdmin,
      { ...originOf(turn), turnId: ai.turnId },
      "entrega",
    )) === "exists"
  ) {
    await records.recordReplyNotSent(supabaseAdmin, originOf(turn), ai, "duplicate");
    return { reply: "", handoff };
  }
  // Última conferência colada na gravação (o aviso acima leva tempo). Resta a janela entre esta leitura e a gravação.
  const last = await checkBarrier();
  if (last !== "clear") {
    console.log(
      "[guide-chat] resposta da IA descartada na última conferência",
      last,
      conversationId,
    );
    if (last === "unknown" && !handoff)
      await notifyGuideHandoff(supabaseAdmin, turn, UNKNOWN_STATE_REASON, "normal");
    await records.recordReplyNotSent(supabaseAdmin, originOf(turn), ai, records.barredReason(last));
    if (last === "human") return { reply: "", handoff: true, humanMode: true };
    return { reply: "", handoff: handoff || last === "unknown" };
  }
  if (!(await turn.deliver(reply))) {
    await records.recordReplyNotSent(supabaseAdmin, originOf(turn), ai, "failed");
    throw new Error("guide_delivery_failed");
  }
  await records.recordDeliveredCredentials(supabaseAdmin, originOf(turn), ai);
  await supabaseAdmin
    .from("property_chat_conversations")
    .update({ last_message_at: new Date().toISOString() })
    .eq("id", conversationId);
  if (!handoff && turn.trigger)
    await records.closeAnsweredReply(supabaseAdmin, originOf(turn), ai, turn.trigger);
  return { reply, handoff };
}

/* ─────────── retomada ao devolver ─────────── */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface GuideResume {
  conversationId: string;
  messageId: string;
  /** M7.1-CREDS-04: a conversa segue na fila da equipe, sem ninguém nela (na devolução ela já voltou para a IA). */
  awaitingTeam?: true;
  /** M7.1-CREDS-04 (etapa B): mensagem de origem da pendência; a reserva é conferida no banco antes de valer. */
  credentialResumeOf?: string;
}

/** O guia usa a sessão do aparelho; os outros canais têm prefixo (`airbnb:`, `wa:`). */
export const isGuideSession = (session: string | null | undefined): boolean =>
  !!session && !session.includes(":");

/** Lê o corpo recebido em `/api/public/ia/turno`. Só identificadores; qualquer um inválido ⇒ `null`. */
export function parseGuideResume(body: unknown): GuideResume | null {
  const b = (body ?? {}) as Record<string, unknown>;
  const { conversationId, messageId } = b;
  if (
    b.surface !== "guide_chat" ||
    typeof conversationId !== "string" ||
    typeof messageId !== "string"
  )
    return null;
  const origin = b.credentialResumeOf;
  if (origin !== undefined && (typeof origin !== "string" || !UUID_RE.test(origin))) return null;
  return UUID_RE.test(conversationId) && UUID_RE.test(messageId)
    ? {
        conversationId,
        messageId,
        ...(b.awaitingTeam === true ? { awaitingTeam: true } : {}),
        ...(origin ? { credentialResumeOf: origin } : {}),
      }
    : null;
}

type GuideProp = GuideTurn["prop"];

/** O chat deste guia está no ar? As mesmas condições da rota: publicado e plano com chat. Leitura com erro lança. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function openGuideProperty(db: any, propertyId: string): Promise<GuideProp | null> {
  const { data, error } = await db
    .from("properties")
    .select("id, name, owner_id, published")
    .eq("id", propertyId)
    .maybeSingle();
  if (error) throw new Error("property_read_failed");
  if (!data || data.published !== true || !data.owner_id) return null;
  const { resolveOwnerPlanAdmin } = await import("@/lib/plan-guard.server");
  const plan = await resolveOwnerPlanAdmin(db, data.owner_id);
  return plan.features.guestChat
    ? { id: data.id, name: data.name ?? "", owner_id: data.owner_id }
    : null;
}

export const GUIDE_RESUME_FAILED_REASON =
  "A IA não conseguiu retomar a conversa devolvida e a última mensagem do hóspede segue sem resposta.";

type ResumeContext = GuideResume & {
  prop: GuideProp;
  guestName: string | null;
  guestMessage: string;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const notifyResumeHandoff = (db: any, r: ResumeContext) =>
  notifyGuideHandoff(
    db,
    {
      ai: null,
      prop: r.prop,
      conversationId: r.conversationId,
      trigger: null,
      guestName: r.guestName,
      guestMessage: r.guestMessage,
      notifiedUserIds: [],
    },
    GUIDE_RESUME_FAILED_REASON,
    "normal",
  );

/** Dispara a retomada em requisição própria. Não gera aqui: quem devolveu não pode esperar um turno inteiro. */
export async function dispatchGuideResume(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  r: ResumeContext,
  env: Record<string, string | undefined> = process.env,
): Promise<boolean> {
  if ((env["GUEST_AI_TURN_DISPATCH"] ?? "on").trim().toLowerCase() !== "off") {
    const { dispatchStamp } = await import("@/lib/turn-queue-metric.server");
    const { requestTurnDispatch } = await import("@/lib/turn-dispatch.server");
    const turn = {
      ...dispatchStamp(),
      surface: "guide_chat",
      conversationId: r.conversationId,
      messageId: r.messageId,
      ...(r.awaitingTeam ? { awaitingTeam: true } : {}),
      ...(r.credentialResumeOf ? { credentialResumeOf: r.credentialResumeOf } : {}),
    };
    if (await requestTurnDispatch(db, turn, "[retomada-guia] disparo falhou", env)) return true;
  }
  // na fila da equipe o chamado já está aberto, com o motivo certo
  if (!r.awaitingTeam) await notifyResumeHandoff(db, r);
  return false;
}

/** Turno da retomada (requisição própria). Falhou no meio ⇒ a equipe fica sabendo que a pergunta segue sem resposta. */

export async function runGuideResumeTurn(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  r: GuideResume,
): Promise<"done" | "not_eligible"> {
  try {
    return await resumeTurn(db, r);
  } catch (e) {
    await notifyResumeFailure(db, r).catch(() =>
      console.error("[retomada-guia] aviso à equipe falhou"),
    );
    throw e;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function notifyResumeFailure(db: any, r: GuideResume): Promise<void> {
  const { data: conv } = await db
    .from("property_chat_conversations")
    .select("status, guest_name, properties:property_id(id, name, owner_id)")
    .eq("id", r.conversationId)
    .maybeSingle();
  // Encerrada ou já com a equipe: não há o que avisar.
  if (!conv?.properties || conv.status !== "ai") return;
  const { data: msg } = await db
    .from("property_chat_messages")
    .select("content")
    .eq("id", r.messageId)
    .maybeSingle();
  await notifyResumeHandoff(db, {
    ...r,
    prop: conv.properties,
    guestName: conv.guest_name ?? null,
    guestMessage: msg?.content ?? "",
  });
}

/**
 * O turno em si. Relê tudo; se a conversa mudou depois do clique (a equipe voltou, encerrou, o hóspede escreveu
 * de novo, outro turno já cuidou desta mensagem), não gera. Lança quando uma leitura ou a gravação falha.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function resumeTurn(db: any, r: GuideResume): Promise<"done" | "not_eligible"> {
  const { data: conv, error: convErr } = await db
    .from("property_chat_conversations")
    .select("id, property_id, guest_session_id, guest_name, status, assigned_to")
    .eq("id", r.conversationId)
    .maybeSingle();
  if (convErr) throw new Error("conversation_read_failed");
  const waiting = r.awaitingTeam && conv?.status === "needs_human" && !conv.assigned_to;
  if (!conv || (conv.status !== "ai" && !waiting) || !isGuideSession(conv.guest_session_id))
    return "not_eligible";
  const { data: msg, error: msgErr } = await db
    .from("property_chat_messages")
    .select("id, content, created_at, sender_type, role")
    .eq("id", r.messageId)
    .eq("conversation_id", r.conversationId)
    .maybeSingle();
  if (msgErr) throw new Error("trigger_read_failed");
  if (!msg || msg.sender_type !== "guest" || msg.role !== "user") return "not_eligible";
  const { data: gens, error: gensErr } = await db
    .from("guest_ai_turns")
    .select("created_at")
    .eq("conversation_id", r.conversationId)
    .eq("trigger_message_id", r.messageId);
  if (gensErr) throw new Error("generations_read_failed");
  if ((gens ?? []).length > 0) return "not_eligible"; // disparo repetido: o outro turno cuida desta mensagem
  const prop = await openGuideProperty(db, conv.property_id);
  if (!prop) return "not_eligible";
  const trigger = { id: msg.id as string, created_at: msg.created_at as string };
  const { readCredentialResume } = await import("@/lib/credential-resume.server");
  const resume = await readCredentialResume(db, {
    originMessageId: r.credentialResumeOf,
    conversationId: r.conversationId,
    anchorMessageId: r.messageId,
  });
  const before = await guideSendBarrier(db, {
    conversationId: r.conversationId,
    trigger,
    assigneeAtStart: null,
    ownRepliesUntil: resume?.since ?? null,
  })();
  if (before === "human" || before === "newer_guest" || before === "answered")
    return "not_eligible";

  const { requestGuestAiReply } = await import("@/lib/guest-ai/slot.server");
  const ai = await requestGuestAiReply({
    surface: "guide_chat",
    conversationId: r.conversationId,
    messageId: r.messageId,
    expectedOwnerId: prop.owner_id,
    longTurn: true,
    ...(resume ? { credentialsReturned: resume.types } : {}),
  });
  await completeGuideTurn(db, {
    ai,
    prop,
    conversationId: r.conversationId,
    trigger,
    assigneeAtStart: null,
    ownRepliesUntil: resume?.since ?? null,
    guestName: conv.guest_name ?? null,
    guestMessage: msg.content ?? "",
    notifiedUserIds: [],
    deliver: async (text) => {
      // O hóspede pode estar com o guia fechado: esta entrega também avisa o celular dele.
      const { deliverAiMessage } = await import("@/lib/guest-ai-decision.server");
      const id = await deliverAiMessage({
        conversationId: r.conversationId,
        session: conv.guest_session_id,
        propertyId: prop.id,
        text,
      });
      return id !== null;
    },
  });
  return "done";
}

/**
 * M7.5.54 — ACOMPANHAMENTO DAS DECISÕES PENDENTES (26/12/2026). A pergunta foi à equipe com botões e a conversa segue com a
 * IA; enquanto ninguém toca:
 *  - a equipe é lembrada aos 10 e aos 30 min (`remind_1`, `remind_2`) e, nos dias seguintes, uma vez por manhã
 *    (`remind_daily`, com id de evento por dia); horário a mais de 12 h não a acorda entre 22h e 8h;
 *  - o hóspede recebe UM retorno, no momento de `returnTiming` (`return`; nunca na entrada antecipada), sem que o cartão deixe de valer: o toque depois
 *    dele ainda responde;
 *  - o cartão expira quando a reserva muda ou o prazo do assunto passa.
 * Cada etapa é reservada no banco por um evento de id fixo antes de acontecer: duas execuções nunca repetem o ato. Etapa
 * reservada que não se completa fica no rastro e vai à equipe. Roda no cron do vigia (a cada 5 min). Nunca lança.
 */
import { decisionHandoffReason, DECISION_COLUMNS, type HumanDecisionRow } from "@/lib/guest-ai-decision";
import { metaOf, nextFollowUp, reminderMorning, type FollowUpStage } from "@/lib/team-decision";
import { alertDecisionTeam, cardValidity, deliverAiMessage, loadGuestBurst, notifyDecision, PROPERTY_COLUMNS, teamAlreadyAnswered, zoneOf, type DecideDeps, type DecisionAlert, type DecisionDb } from "@/lib/guest-ai-decision.server";
import type { WaitingReplyInput } from "@/lib/guest-ai-decision-reply.server";
import { isPausedNow } from "@/lib/chat/pause";
import { channelVoiceOf } from "@/lib/guest-ai/turn/channel-voice";

export const FOLLOWUP_EVENT = "guest_ai.decision_followup";
type Stage = FollowUpStage | "return_outcome" | "return_failed";
const STAGES: readonly Stage[] = ["remind_1", "remind_2", "return", "return_outcome", "return_failed"];
/** Retorno reservado e sem desfecho depois disto: a execução morreu no meio. */
const STUCK_MS = 10 * 60_000;
const CONVERSATION = "id, property_id, guest_name, guest_session_id, reservation_id, status, ai_paused, paused_until";

export interface FollowUpDeps {
  db?: DecisionDb;
  now?: () => number;
  env?: Record<string, string | undefined>;
  topic?: DecideDeps["topic"];
  notify?: typeof notifyDecision;
  reply?: (i: WaitingReplyInput) => Promise<{ text: string }>;
  deliver?: DecideDeps["deliver"];
  alert?: DecisionAlert;
}
export interface FollowUpResult {
  checked: number;
  reminded: number;
  returned: number;
  failed: number;
  expired: number;
}

export async function runDecisionFollowUps(deps: FollowUpDeps = {}): Promise<FollowUpResult> {
  const res: FollowUpResult = { checked: 0, reminded: 0, returned: 0, failed: 0, expired: 0 };
  try {
    const db: DecisionDb = deps.db ?? ((await import("@/integrations/supabase/client.server")).supabaseAdmin as never);
    const { data, error } = await db.from("guest_ai_human_decisions").select(DECISION_COLUMNS).eq("status", "pending").order("created_at", { ascending: false }).limit(200);
    if (error) return res;
    // cartão sem o registro do servidor é anterior a esta etapa: nenhum retorno sai dele
    for (const d of ((data ?? []) as HumanDecisionRow[]).filter((r) => metaOf(r.options))) {
      res.checked++;
      try {
        await followUp(db, d, deps, res);
      } catch (e) {
        console.error("[decisao] acompanhamento falhou", e instanceof Error ? e.name : "erro");
      }
    }
    // M7.5.67: com a conversa livre, o combinado que ficou sem cartão tem a vez dele
    await (await import("@/lib/staff-agreement-card.server")).retryBlockedAgreements({ db, ...(deps.notify ? { notify: deps.notify } : {}) });
  } catch (e) {
    console.error("[decisao] acompanhamento falhou", e instanceof Error ? e.name : "erro");
  }
  return res;
}

async function followUp(db: DecisionDb, d: HumanDecisionRow, deps: FollowUpDeps, res: FollowUpResult): Promise<void> {
  const nowMs = (deps.now ?? Date.now)();
  const meta = metaOf(d.options)!;
  const { claimSystemEvent, eventIdOf, recordSystemEvent } = await import("@/lib/audit/events.server");
  const readConv = async () => (await db.from("property_chat_conversations").select(CONVERSATION).eq("id", d.conversation_id).maybeSingle()).data;
  const conv = await readConv();
  const { data: prop } = await db.from("properties").select(PROPERTY_COLUMNS).eq("id", d.property_id).maybeSingle();
  if (!conv || !prop) return;

  const timezone = zoneOf(prop);
  const morning = reminderMorning(nowMs, timezone);
  const idOf = (s: Stage) => eventIdOf(FOLLOWUP_EVENT, `${d.id}:${s}${s === "remind_daily" ? `:${morning}` : ""}`);
  const event = (stage: Stage, result: "success" | "failure" | "pending", reason: string | null = null) => ({
    id: idOf(stage),
    tenantId: prop.owner_id ?? null,
    actorType: "CRON_JOB" as const,
    eventType: FOLLOWUP_EVENT,
    eventCategory: "AI_DECISION" as const,
    entityType: "guest_ai_human_decision",
    entityId: d.id,
    action: stage,
    reason,
    source: "cron",
    severity: result === "failure" ? ("warning" as const) : ("info" as const),
    conversationId: d.conversation_id,
    propertyId: d.property_id,
    result,
  });
  const { data: seen, error } = await db.from("ai_system_events").select("id, created_at").in("id", [...STAGES, ...(morning ? (["remind_daily"] as const) : [])].map(idOf));
  if (error) return; // sem saber o que já foi feito, nada é repetido
  const at = new Map(((seen ?? []) as Array<{ id: string; created_at: string }>).map((e) => [e.id, Date.parse(e.created_at)]));
  const did = (s: Stage) => at.has(idOf(s));

  const label = decisionHandoffReason(d.kind, meta.asked_time);
  const toTeam = async (): Promise<void> => {
    if (!(await claimSystemEvent(db as never, event("return_failed", "failure")))) return;
    res.failed++;
    const reason = `${label}. O hóspede ainda espera e a IA não conseguiu avisá-lo da demora.`;
    await (deps.alert ?? alertDecisionTeam(db))({ conversationId: d.conversation_id, property: { id: d.property_id, name: prop.name ?? null }, guestName: conv.guest_name ?? null, reason });
  };
  if (did("return") && !did("return_outcome") && !did("return_failed") && nowMs - at.get(idOf("return"))! >= STUCK_MS) return await toTeam();

  const expire = async () => {
    const { data: r } = await db.rpc("guest_ai_decision_expire", { p_decision_id: d.id });
    if ((r as { result?: string } | null)?.result === "expired") res.expired++;
  };
  const v = await cardValidity(db, { meta, createdAt: d.created_at, conversationReservationId: conv.reservation_id ?? null, property: prop, nowMs });
  if (!v.valid) return await expire();

  // cartão de registro do que já foi combinado (M7.5.67): o hóspede não espera nada, só a equipe é lembrada
  const registers = !!meta.registers;
  // entrada antecipada: o hóspede já ouviu que avisamos se a possibilidade surgir, então não espera retorno (Pilar 4.1)
  const noReturn = registers || d.kind === "early_checkin";
  const done = new Set((["remind_1", "remind_2", "return"] as const).filter((s) => did(s) || (noReturn && s === "return")));
  const reminders = (["remind_1", "remind_2", "remind_daily"] as const).filter(did).map((s) => at.get(idOf(s))!);
  const next = nextFollowUp({ openedAtMs: Date.parse(d.created_at), nowMs, timing: v.timing, timezone, done, lastReminderMs: reminders.length ? Math.max(...reminders) : null });
  if (next === null) return;
  if (next === "expire") return await expire();

  // Conversa com uma pessoa (ou na fila dela) tem dono, e o vigia já cobra a resposta: aqui só a que segue com a IA
  const { autonomousEnabled, autonomousPropertyAllowed } = await import("@/lib/guest-ai/slot.server");
  const withAi = (c: typeof conv) => c?.status === "ai" && !isPausedNow(c, nowMs) && autonomousEnabled(deps.env) && autonomousPropertyAllowed(d.property_id, deps.env);
  if (!registers && !withAi(conv)) {
    if (nowMs >= v.timing.validUntilMs) await expire();
    return;
  }

  if (next !== "return") {
    if (!(await claimSystemEvent(db as never, event(next, "pending")))) return;
    const lead = { remind_1: "Decisão esperando há mais de 10 min", remind_2: "Decisão esperando há mais de 30 min", remind_daily: "Decisão esperando desde outro dia" }[next];
    if (await (deps.notify ?? notifyDecision)(db, { conversationId: d.conversation_id, reason: `${lead}. ${label}` })) res.reminded++;
    return;
  }

  if (!(await claimSystemEvent(db as never, event("return", "pending")))) return;
  const finish = (result: "success" | "failure", reason: string) => recordSystemEvent(db as never, event("return_outcome", result, reason));
  // a equipe já falou com o hóspede sobre isto (ou não dá para saber): a IA não fala por cima
  if ((await teamAlreadyAnswered(db, d.id, deps.topic)).verdict !== "not_answered") return void (await finish("success", "equipe_ja_falou"));
  const burst = await loadGuestBurst(db, d.conversation_id, d.trigger_message_id).catch(() => [] as string[]);
  const input: WaitingReplyInput = {
    conversationId: d.conversation_id,
    triggerMessageId: d.trigger_message_id ?? null,
    guestName: conv.guest_name ?? null,
    guestMessage: burst.join("\n"),
    propertyName: prop.name ?? "",
    voice: channelVoiceOf(conv.guest_session_id, prop.country),
    forbiddenValues: [prop.wifi_password, prop.gate_code, prop.lock_code, prop.pin_code].filter((x): x is string => typeof x === "string" && x.trim().length > 0),
    ask: meta.ask,
    subject: v.moment?.subject ?? null,
    officialTime: v.moment?.officialTime ?? null,
  };
  const reply = await (deps.reply ?? (await import("@/lib/guest-ai-decision-reply.server")).generateWaitingReply)(input);
  // última conferência: um toque ou uma pessoa que chegou enquanto o texto era escrito
  const { data: now } = await db.from("guest_ai_human_decisions").select("status").eq("id", d.id).maybeSingle();
  if ((now as { status?: string } | null)?.status !== "pending" || !withAi(await readConv())) return void (await finish("success", "resolvido_antes"));
  const sent = await (deps.deliver ?? deliverAiMessage)({ conversationId: d.conversation_id, session: String(conv.guest_session_id ?? ""), propertyId: d.property_id, text: reply.text }).catch(() => null);
  if (sent) {
    res.returned++;
    await finish("success", "enviado");
    return;
  }
  await finish("failure", "entrega_falhou");
  await toTeam();
}

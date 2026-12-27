/**
 * M7.5.54 — ACOMPANHAMENTO DAS DECISÕES PENDENTES (26/12/2026). A pergunta foi à equipe com botões e a conversa segue com a
 * IA; enquanto ninguém toca:
 *  - a equipe é lembrada aos 10 e aos 30 min (`remind_1`, `remind_2`) e, nos dias seguintes, uma vez por manhã
 *    (`remind_daily`, com id de evento por dia); horário a mais de 12 h não a acorda entre 22h e 8h;
 *  - o cartão expira quando a reserva muda ou o prazo do assunto passa.
 * Nada daqui vai ao hóspede (M7.5.97, titular, 27/12/2026): a IA só volta a ele com a resposta, no toque da equipe.
 * Cada lembrete é reservado no banco por um evento de id fixo antes de sair: duas execuções nunca o repetem. Roda no cron
 * do vigia (a cada 5 min). Nunca lança.
 */
import { decisionHandoffReason, DECISION_COLUMNS, type HumanDecisionRow } from "@/lib/guest-ai-decision";
import { metaOf, nextFollowUp, reminderMorning, type FollowUpStage } from "@/lib/team-decision";
import { cardValidity, notifyDecision, PROPERTY_COLUMNS, zoneOf, type DecisionDb } from "@/lib/guest-ai-decision.server";
import { isPausedNow } from "@/lib/chat/pause";

export const FOLLOWUP_EVENT = "guest_ai.decision_followup";
const STAGES: readonly FollowUpStage[] = ["remind_1", "remind_2"];
const CONVERSATION = "id, property_id, reservation_id, status, ai_paused, paused_until";

export interface FollowUpDeps {
  db?: DecisionDb;
  now?: () => number;
  env?: Record<string, string | undefined>;
  notify?: typeof notifyDecision;
}
export interface FollowUpResult {
  checked: number;
  reminded: number;
  expired: number;
}

export async function runDecisionFollowUps(deps: FollowUpDeps = {}): Promise<FollowUpResult> {
  const res: FollowUpResult = { checked: 0, reminded: 0, expired: 0 };
  try {
    const db: DecisionDb = deps.db ?? ((await import("@/integrations/supabase/client.server")).supabaseAdmin as never);
    const { data, error } = await db.from("guest_ai_human_decisions").select(DECISION_COLUMNS).eq("status", "pending").order("created_at", { ascending: false }).limit(200);
    if (error) return res;
    // cartão sem o registro do servidor é anterior a esta etapa: nenhum lembrete sai dele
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
  const { claimSystemEvent, eventIdOf } = await import("@/lib/audit/events.server");
  const { data: conv } = await db.from("property_chat_conversations").select(CONVERSATION).eq("id", d.conversation_id).maybeSingle();
  const { data: prop } = await db.from("properties").select(PROPERTY_COLUMNS).eq("id", d.property_id).maybeSingle();
  if (!conv || !prop) return;

  const timezone = zoneOf(prop);
  const morning = reminderMorning(nowMs, timezone);
  const idOf = (s: FollowUpStage) => eventIdOf(FOLLOWUP_EVENT, `${d.id}:${s}${s === "remind_daily" ? `:${morning}` : ""}`);
  const event = (stage: FollowUpStage) => ({
    id: idOf(stage),
    tenantId: prop.owner_id ?? null,
    actorType: "CRON_JOB" as const,
    eventType: FOLLOWUP_EVENT,
    eventCategory: "AI_DECISION" as const,
    entityType: "guest_ai_human_decision",
    entityId: d.id,
    action: stage,
    source: "cron",
    severity: "info" as const,
    conversationId: d.conversation_id,
    propertyId: d.property_id,
    result: "pending" as const,
  });
  const { data: seen, error } = await db.from("ai_system_events").select("id, created_at").in("id", [...STAGES, ...(morning ? (["remind_daily"] as const) : [])].map(idOf));
  if (error) return; // sem saber o que já foi feito, nada é repetido
  const at = new Map(((seen ?? []) as Array<{ id: string; created_at: string }>).map((e) => [e.id, Date.parse(e.created_at)]));
  const did = (s: FollowUpStage) => at.has(idOf(s));

  const expire = async () => {
    const { data: r } = await db.rpc("guest_ai_decision_expire", { p_decision_id: d.id });
    if ((r as { result?: string } | null)?.result === "expired") res.expired++;
  };
  const v = await cardValidity(db, { meta, createdAt: d.created_at, conversationReservationId: conv.reservation_id ?? null, property: prop, nowMs });
  if (!v.valid) return await expire();

  const reminders = (["remind_1", "remind_2", "remind_daily"] as const).filter(did).map((s) => at.get(idOf(s))!);
  const next = nextFollowUp({ openedAtMs: Date.parse(d.created_at), nowMs, timing: v.timing, timezone, done: new Set(STAGES.filter(did)), lastReminderMs: reminders.length ? Math.max(...reminders) : null });
  if (next === null) return;
  if (next === "expire") return await expire();

  // Conversa com uma pessoa (ou na fila dela) tem dono, e o vigia já cobra a resposta: aqui só a que segue com a IA. O
  // cartão de registro do que já foi combinado (M7.5.67) é lembrado de qualquer jeito.
  const { autonomousEnabled, autonomousPropertyAllowed } = await import("@/lib/guest-ai/slot.server");
  const withAi = conv.status === "ai" && !isPausedNow(conv, nowMs) && autonomousEnabled(deps.env) && autonomousPropertyAllowed(d.property_id, deps.env);
  if (!meta.registers && !withAi) return;

  if (!(await claimSystemEvent(db as never, event(next)))) return;
  const lead = { remind_1: "Decisão esperando há mais de 10 min", remind_2: "Decisão esperando há mais de 30 min", remind_daily: "Decisão esperando desde outro dia" }[next];
  const reason = `${lead}. ${decisionHandoffReason(d.kind, meta.asked_time)}`;
  if (await (deps.notify ?? notifyDecision)(db, { conversationId: d.conversation_id, reason })) res.reminded++;
}

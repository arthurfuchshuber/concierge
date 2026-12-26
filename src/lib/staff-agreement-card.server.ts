/**
 * M7.5.67: o combinado da equipe chega à operação. A conversa e o card são estados separados: a IA confirma o que a equipe
 * escreveu, e o card só muda por aqui.
 *  - saída, com autor identificado: rotina oficial (`internal_set_late_checkout`), em nome de quem escreveu;
 *  - sem autor (mensagem vinda do canal) ou texto que pode ser programado: a equipe registra com um toque no cartão de decisão
 *    que já existe. O autor do registro é quem tocou. O hóspede não recebe nada por esse toque;
 *  - recusa no chat com a saída já registrada: o toque desfaz o registro. Nunca se desfaz sozinho;
 *  - outro cartão ocupando a conversa: quando ele fecha, o combinado que ainda vale tem a vez dele.
 */
import type { DecisionOption, HumanDecisionRow } from "@/lib/guest-ai-decision";
import { DECISION_COLUMNS, formatHour } from "@/lib/guest-ai-decision";
import {
  cardValidity,
  notifyDecision,
  openCardRow,
  PROPERTY_COLUMNS,
  setLateCheckout,
  type DecideResult,
  type DecisionDb,
  type PropertyTimes,
} from "@/lib/guest-ai-decision.server";
import { loadAgreements } from "@/lib/staff-agreement-store.server";
import {
  needsTeam,
  staffAgreementEnabled,
  type AgreementSubject,
  type StaffAgreement,
} from "@/lib/staff-agreement";
import { metaOf, SUBJECT_KIND, type DecisionMeta } from "@/lib/team-decision";

export interface AgreementCardDeps {
  db?: DecisionDb;
  notify?: typeof notifyDecision;
}

const adminDb = async (): Promise<DecisionDb> =>
  (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as DecisionDb;
const OPTION = { register: "register", deny: "not_agreed", undo: "undo", keep: "keep" } as const;
const BLOCKED_EVENT = "guest_ai.staff_agreement_unregistered";
const RETRIED_EVENT = "guest_ai.staff_agreement_retried";
const RETRY_WINDOW_MS = 30 * 86_400_000;

async function active(): Promise<boolean> {
  const { opsMode } = await import("@/lib/guest-ai/ops/executor.server");
  return staffAgreementEnabled() && opsMode() === "live";
}

/** O cartão ainda trata da palavra mais recente da equipe? */
const stands = (
  a: StaffAgreement | null,
  r: NonNullable<DecisionMeta["registers"]>,
): a is StaffAgreement =>
  !!a && a.messageId === r.message_id && (r.undo ? a.verdict === "refused" : a.code === null);

type ExitCard = { late_checkout_time?: string | null; late_checkout_approved_at?: string | null };
async function readExitCard(db: DecisionDb, reservationId: string): Promise<ExitCard | null> {
  const { data, error } = await db
    .from("guest_arrival_status")
    .select("late_checkout_time, late_checkout_approved_at")
    .eq("reservation_id", reservationId)
    .eq("kind", "checkout")
    .limit(1);
  if (error) throw new Error("exit_card_read_failed");
  return ((data ?? []) as ExitCard[])[0] ?? null;
}
const versionOf = (c: ExitCard | null): string =>
  `${c?.late_checkout_time ?? ""}|${c?.late_checkout_approved_at ?? ""}`;

async function pendingCard(
  db: DecisionDb,
  conversationId: string,
): Promise<HumanDecisionRow | null> {
  const { data, error } = await db
    .from("guest_ai_human_decisions")
    .select(DECISION_COLUMNS)
    .eq("conversation_id", conversationId)
    .eq("status", "pending")
    .limit(1);
  if (error) throw new Error("pending_read_failed");
  return ((data ?? []) as HumanDecisionRow[])[0] ?? null;
}

/** Reler e repetir não duplica: o cartão é um por mensagem, e o que já está registrado não é refeito. */
export async function settleStaffAgreements(
  conversationId: string,
  deps: AgreementCardDeps = {},
): Promise<void> {
  if (!(await active())) return;
  const db = deps.db ?? (await adminDb());
  const { data: conv, error } = await db
    .from("property_chat_conversations")
    .select("id, property_id, reservation_id")
    .eq("id", conversationId)
    .maybeSingle();
  if (error) throw new Error("conversation_read_failed");
  if (!conv?.property_id || !conv.reservation_id) return;
  const current = await loadAgreements(db, { conversationId, reservationId: conv.reservation_id });

  // cartão de um combinado que não é mais o que vale sai antes de qualquer outro entrar
  const pending = await pendingCard(db, conversationId);
  const old = metaOf(pending?.options);
  if (pending && old?.registers && (old.subject === "entry_time" || old.subject === "exit_time")) {
    if (!stands(current[old.subject], old.registers))
      await db.rpc("guest_ai_decision_expire", { p_decision_id: pending.id });
  }

  const { data: prop, error: propError } = await db
    .from("properties")
    .select(PROPERTY_COLUMNS)
    .eq("id", conv.property_id)
    .maybeSingle();
  if (propError) throw new Error("property_read_failed");
  if (!prop?.owner_id) return;
  for (const subject of ["exit_time", "entry_time"] as const) {
    const a = current[subject];
    if (!a) continue;
    const undo = subject === "exit_time" && a.verdict === "refused";
    if (!undo && (a.code !== null || !a.time)) continue;
    const card = subject === "exit_time" ? await readExitCard(db, conv.reservation_id) : null;
    // recusado, e nada registrado: não há o que desfazer
    if (undo && !card?.late_checkout_time) continue;
    if (subject === "exit_time") {
      if (!undo && card?.late_checkout_time?.slice(0, 5) === a.time) continue;
      // alguém mexeu no card depois da fala: vale o que a pessoa registrou
      if (Date.parse(card?.late_checkout_approved_at ?? "") >= Date.parse(a.messageAt)) continue;
      if (
        !undo &&
        a.authorId &&
        !needsTeam(a) &&
        (await setLateCheckout(db, {
          propertyId: conv.property_id,
          reservationId: conv.reservation_id,
          actor: a.authorId,
          time: a.time!,
        })) === "ok"
      )
        continue;
    } else if (!needsTeam(a) && (a.now || a.authorId)) continue; // a entrada liberada agora já está acontecendo, e a que tem autor já tem quem responda por ela
    await openCard(
      db,
      {
        conversationId,
        propertyId: conv.property_id,
        tenantId: prop.owner_id,
        reservationId: conv.reservation_id,
        subject,
        a,
        undo,
        time: undo ? card!.late_checkout_time!.slice(0, 5) : a.time!,
        version: versionOf(card),
        property: prop,
      },
      deps,
    );
  }
}

async function openCard(
  db: DecisionDb,
  i: {
    conversationId: string;
    propertyId: string;
    tenantId: string;
    reservationId: string;
    subject: AgreementSubject;
    a: StaffAgreement;
    undo: boolean;
    /** O horário combinado, ou o que está registrado e a equipe recusou depois. */
    time: string;
    version: string;
    property: PropertyTimes;
  },
  deps: AgreementCardDeps,
): Promise<void> {
  const exit = i.subject === "exit_time";
  const hour = formatHour(i.time);
  const what = exit ? "Saída" : "Entrada";
  const meta: DecisionMeta = {
    subject: i.subject,
    reservation_id: i.reservationId,
    ask: null,
    asked_time: i.time,
    situation: null,
    registers: {
      message_id: i.a.messageId,
      card_version: i.version,
      confirmed: !i.undo && !needsTeam(i.a),
      ...(i.undo ? { undo: true } : {}),
    },
  };
  // a estadia acabou ou o horário já passou enquanto o cartão esperava a vez: não há mais o que registrar
  const nowMs = Date.now();
  const v = await cardValidity(db, {
    meta,
    createdAt: new Date(nowMs).toISOString(),
    conversationReservationId: i.reservationId,
    property: i.property,
    nowMs,
  });
  if (!v.valid || nowMs >= v.timing.validUntilMs) return;
  const undoing: DecisionOption[] = [
    {
      id: OPTION.undo,
      label: "Desfazer o Registro",
      variant: "primary",
      ai_intent: "decline",
      effect: "deny",
      meta,
    },
    {
      id: OPTION.keep,
      label: `Manter Saída às ${hour}`,
      variant: "secondary",
      ai_intent: "approve",
      effect: "grant",
      time: i.time,
      meta,
    },
  ];
  const registering: DecisionOption[] = [
    {
      id: OPTION.register,
      label: `Registrar ${what} às ${hour}`,
      variant: "primary",
      ai_intent: "approve",
      effect: "grant",
      time: i.time,
      meta,
    },
    {
      id: OPTION.deny,
      label: "Não Foi Combinado",
      variant: "secondary",
      ai_intent: "decline",
      effect: "deny",
      meta,
    },
  ];
  const officialTime = exit ? i.property.checkout_time : i.property.checkin_time;
  const official = officialTime ? ` O oficial é ${formatHour(officialTime)}.` : "";
  const question = i.undo
    ? `**A equipe voltou atrás no chat**: a saída às ${hour} continua registrada na operação. Desfazer o registro?${official}`
    : i.a.templated
      ? `**Confirmar horário**: uma mensagem que parece programada fala em ${what.toLowerCase()} às ${hour}. Isso foi combinado com este hóspede?${official}`
      : i.a.worded
        ? `**Confirmar horário**: a equipe escreveu o horário por extenso, e a IA entendeu ${what.toLowerCase()} às ${hour}. É isso mesmo?${official}`
        : `**Horário combinado no chat**: ${what.toLowerCase()} às ${hour}. Registrar na operação?${official}`;
  const { data, error } = await openCardRow(db, {
    tenantId: i.tenantId,
    propertyId: i.propertyId,
    conversationId: i.conversationId,
    messageId: i.a.messageId,
    kind: SUBJECT_KIND[i.subject],
    question,
    options: i.undo ? undoing : registering,
  });
  const result = error ? "error" : (data as { result?: string } | null)?.result;
  if (result === "exists") {
    const { data: same } = await db
      .from("guest_ai_human_decisions")
      .select("options")
      .eq("trigger_message_id", i.a.messageId)
      .limit(1);
    // a mesma fala combinou os dois horários e o cartão dela é do outro: a equipe ainda precisa saber deste
    if (
      metaOf((same as Array<Pick<HumanDecisionRow, "options">> | null)?.[0]?.options)?.subject ===
      i.subject
    )
      return;
  }
  // outro cartão ocupa a conversa, ou o banco recusou: a equipe fica sabendo mesmo assim, uma vez por combinado
  const { claimSystemEvent, eventIdOf } = await import("@/lib/audit/events.server");
  const first =
    result === "opened" ||
    (await claimSystemEvent(db as never, {
      id: eventIdOf(BLOCKED_EVENT, `${i.a.messageId}:${i.subject}`),
      tenantId: i.tenantId,
      actorType: "AI_AGENT",
      eventType: BLOCKED_EVENT,
      eventCategory: "AI_DECISION",
      entityType: "property_chat_message",
      entityId: i.a.messageId,
      reason: result ?? "unknown",
      source: "guest_ai",
      severity: "warning",
      result: "pending",
      conversationId: i.conversationId,
      propertyId: i.propertyId,
    }));
  if (first)
    await (deps.notify ?? notifyDecision)(db, {
      conversationId: i.conversationId,
      reason: i.undo
        ? `A equipe voltou atrás no chat, e a saída às ${hour} continua registrada na operação`
        : `${what} às ${hour} combinada no chat, ainda sem registro na operação`,
    });
}

/**
 * O combinado que encontrou a conversa ocupada por outro cartão tenta de novo quando ele fecha, por toque, prazo ou pessoa.
 * Uma vez por fala, e só o que ainda é a palavra mais recente da equipe. Roda no cron das decisões. Nunca lança.
 */
export async function retryBlockedAgreements(deps: AgreementCardDeps = {}): Promise<void> {
  try {
    if (!(await active())) return;
    const db = deps.db ?? (await adminDb());
    const { eventIdOf, recordSystemEvent } = await import("@/lib/audit/events.server");
    const blocked = await db
      .from("ai_system_events")
      .select("entity_id, conversation_id, tenant_id, property_id")
      .eq("event_type", BLOCKED_EVENT)
      .gte("created_at", new Date(Date.now() - RETRY_WINDOW_MS).toISOString())
      .order("created_at", { ascending: false })
      .limit(100);
    if (blocked.error || !blocked.data?.length) return;
    type Blocked = {
      entity_id: string;
      conversation_id: string;
      tenant_id: string | null;
      property_id: string | null;
    };
    const rows = blocked.data as Blocked[];
    const idOf = (messageId: string) => eventIdOf(RETRIED_EVENT, messageId);
    const seen = await db
      .from("ai_system_events")
      .select("id")
      .in(
        "id",
        rows.map((r) => idOf(r.entity_id)),
      );
    if (seen.error) return;
    const done = new Set((seen.data as Array<{ id: string }>).map((e) => e.id));
    for (const r of rows) {
      const id = idOf(r.entity_id);
      if (done.has(id)) continue;
      try {
        if (await pendingCard(db, r.conversation_id)) continue;
        await settleStaffAgreements(r.conversation_id, deps);
        const now = await pendingCard(db, r.conversation_id);
        // outro cartão entrou nesse instante: a vez deste ainda não chegou
        if (now && now.trigger_message_id !== r.entity_id) continue;
        done.add(id);
        await recordSystemEvent(db as never, {
          id,
          tenantId: r.tenant_id,
          actorType: "CRON_JOB",
          eventType: RETRIED_EVENT,
          eventCategory: "AI_DECISION",
          entityType: "property_chat_message",
          entityId: r.entity_id,
          source: "cron",
          conversationId: r.conversation_id,
          propertyId: r.property_id,
        });
      } catch (e) {
        console.error("[combinado] nova tentativa falhou", e instanceof Error ? e.name : "erro");
      }
    }
  } catch (e) {
    console.error("[combinado] nova tentativa falhou", e instanceof Error ? e.name : "erro");
  }
}

/** O toque no cartão de registro. `null` ⇒ não é um deles. Só registra o que ainda é o combinado, sobre o card que a equipe viu. */
export async function decideAgreementCard(
  i: { decisionId: string; optionId: string; userId: string },
  deps: { db: DecisionDb; nowMs: number },
): Promise<DecideResult | null> {
  const { db } = deps;
  const { data } = await db
    .from("guest_ai_human_decisions")
    .select(DECISION_COLUMNS)
    .eq("id", i.decisionId)
    .maybeSingle();
  const d = data as HumanDecisionRow | null;
  const meta = metaOf(d?.options);
  if (!d || !meta?.registers || !meta.reservation_id) return null;
  const undoing = i.optionId === OPTION.undo;
  const acting = undoing || i.optionId === OPTION.register;
  const { data: conv, error: e1 } = await db
    .from("property_chat_conversations")
    .select("reservation_id")
    .eq("id", d.conversation_id)
    .maybeSingle();
  const { data: prop, error: e2 } = await db
    .from("properties")
    .select(PROPERTY_COLUMNS)
    .eq("id", d.property_id)
    .maybeSingle();
  if (e1 || e2 || !conv || !prop) return { ok: false, code: "error" };
  const exit = meta.subject === "exit_time";
  const check = async (): Promise<boolean> => {
    const v = await cardValidity(db, {
      meta,
      createdAt: d.created_at,
      conversationReservationId: conv.reservation_id ?? null,
      property: prop,
      nowMs: deps.nowMs,
    });
    if (!v.valid || deps.nowMs >= v.timing.validUntilMs) return false;
    if (!acting) return true;
    const now = (
      await loadAgreements(db, {
        conversationId: d.conversation_id,
        reservationId: meta.reservation_id,
      })
    )[exit ? "exit_time" : "entry_time"];
    if (!stands(now, meta.registers!) || (!undoing && now.time !== meta.asked_time)) return false;
    return (
      !exit ||
      versionOf(await readExitCard(db, meta.reservation_id!)) === meta.registers!.card_version
    );
  };
  if (d.status === "pending" && !(await check())) {
    await db.rpc("guest_ai_decision_expire", { p_decision_id: d.id });
    return { ok: false, code: "no_longer_valid" };
  }
  const claim = await db.rpc("guest_ai_decision_claim", {
    p_decision_id: d.id,
    p_actor: i.userId,
    p_option_id: i.optionId,
  });
  const c = (claim.data ?? {}) as Record<string, string | null>;
  if (claim.error) return { ok: false, code: "error" };
  if (c["result"] === "already_decided")
    return {
      ok: false,
      code: "already_decided",
      decidedBy: c["decided_by"] ?? null,
      decidedAt: null,
      decidedOptionId: c["decided_option_id"] ?? null,
    };
  if (c["result"] === "not_found" || c["result"] === "forbidden")
    return { ok: false, code: c["result"] };
  if (c["result"] !== "claimed") return { ok: false, code: "invalid" };
  const mark = (status: "silent" | "error") =>
    db.rpc("guest_ai_decision_mark_reply", {
      p_decision_id: d.id,
      p_status: status,
      p_message_id: null,
    });
  if (acting && exit) {
    const r = await setLateCheckout(db, {
      propertyId: d.property_id,
      reservationId: meta.reservation_id,
      actor: i.userId,
      time: undoing ? null : meta.asked_time,
    });
    if (r !== "ok") {
      await mark("error");
      return { ok: false, code: r };
    }
  }
  await mark("silent");
  return { ok: true, outcome: "silent" };
}

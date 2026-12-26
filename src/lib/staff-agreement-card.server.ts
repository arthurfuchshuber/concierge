/**
 * M7.5.67: o combinado da equipe chega à operação. A conversa e o card são estados separados: a IA confirma o que a equipe
 * escreveu, e o card só muda por aqui.
 *  - saída, com autor identificado: rotina oficial (`internal_set_late_checkout`), em nome de quem escreveu;
 *  - sem autor (mensagem vinda do canal) ou texto que pode ser programado: a equipe registra com um toque no cartão de decisão
 *    que já existe. O autor do registro é quem tocou. O hóspede não recebe nada por esse toque.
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
} from "@/lib/guest-ai-decision.server";
import { loadAgreements } from "@/lib/staff-agreement-store.server";
import {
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
const OPTION = { register: "register", deny: "not_agreed" } as const;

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
  const { opsMode } = await import("@/lib/guest-ai/ops/executor.server");
  if (!staffAgreementEnabled() || opsMode() !== "live") return;
  const db = deps.db ?? (await adminDb());
  const { data: conv, error } = await db
    .from("property_chat_conversations")
    .select("id, property_id, reservation_id")
    .eq("id", conversationId)
    .maybeSingle();
  if (error || !conv?.property_id || !conv.reservation_id) return;
  const current = await loadAgreements(db, { conversationId, reservationId: conv.reservation_id });

  // cartão de um combinado que não é mais o que vale sai antes de qualquer outro entrar
  const pending = await pendingCard(db, conversationId);
  const old = metaOf(pending?.options);
  if (pending && old?.registers && (old.subject === "entry_time" || old.subject === "exit_time")) {
    const now = current[old.subject];
    if (!now || now.code !== null || now.messageId !== old.registers.message_id)
      await db.rpc("guest_ai_decision_expire", { p_decision_id: pending.id });
  }

  const { data: prop } = await db
    .from("properties")
    .select(PROPERTY_COLUMNS)
    .eq("id", conv.property_id)
    .maybeSingle();
  if (!prop?.owner_id) return;
  for (const subject of ["exit_time", "entry_time"] as const) {
    const a = current[subject];
    if (!a || a.code !== null || !a.time) continue;
    const card = subject === "exit_time" ? await readExitCard(db, conv.reservation_id) : null;
    if (subject === "exit_time") {
      if (card?.late_checkout_time?.slice(0, 5) === a.time) continue;
      // alguém mexeu no card depois da fala: vale o que a pessoa registrou
      if (Date.parse(card?.late_checkout_approved_at ?? "") >= Date.parse(a.messageAt)) continue;
      if (
        a.authorId &&
        !a.templated &&
        (await setLateCheckout(db, {
          propertyId: conv.property_id,
          reservationId: conv.reservation_id,
          actor: a.authorId,
          time: a.time,
        })) === "ok"
      )
        continue;
    } else if (!a.templated && (a.now || a.authorId)) continue; // a entrada liberada agora já está acontecendo, e a que tem autor já tem quem responda por ela
    await openCard(
      db,
      {
        conversationId,
        propertyId: conv.property_id,
        tenantId: prop.owner_id,
        reservationId: conv.reservation_id,
        subject,
        a,
        version: versionOf(card),
        official: subject === "exit_time" ? prop.checkout_time : prop.checkin_time,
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
    version: string;
    official: string | null;
  },
  deps: AgreementCardDeps,
): Promise<void> {
  const exit = i.subject === "exit_time";
  const hour = formatHour(i.a.time);
  const what = exit ? "Saída" : "Entrada";
  const meta: DecisionMeta = {
    subject: i.subject,
    reservation_id: i.reservationId,
    ask: null,
    asked_time: i.a.time,
    situation: null,
    registers: { message_id: i.a.messageId, card_version: i.version, confirmed: !i.a.templated },
  };
  const options: DecisionOption[] = [
    {
      id: OPTION.register,
      label: `Registrar ${what} às ${hour}`,
      variant: "primary",
      ai_intent: "approve",
      effect: "grant",
      time: i.a.time!,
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
  const official = i.official ? ` O oficial é ${formatHour(i.official)}.` : "";
  const question = i.a.templated
    ? `**Confirmar horário**: uma mensagem que parece programada fala em ${what.toLowerCase()} às ${hour}. Isso foi combinado com este hóspede?${official}`
    : `**Horário combinado no chat**: ${what.toLowerCase()} às ${hour}. Registrar na operação?${official}`;
  const { data, error } = await openCardRow(db, {
    tenantId: i.tenantId,
    propertyId: i.propertyId,
    conversationId: i.conversationId,
    messageId: i.a.messageId,
    kind: SUBJECT_KIND[i.subject],
    question,
    options,
  });
  const result = error ? "error" : (data as { result?: string } | null)?.result;
  if (result === "exists") return;
  // outro cartão ocupa a conversa, ou o banco recusou: a equipe fica sabendo mesmo assim, uma vez por combinado
  const { claimSystemEvent, eventIdOf } = await import("@/lib/audit/events.server");
  const first =
    result === "opened" ||
    (await claimSystemEvent(db as never, {
      id: eventIdOf("guest_ai.staff_agreement_unregistered", `${i.a.messageId}:${i.subject}`),
      tenantId: i.tenantId,
      actorType: "AI_AGENT",
      eventType: "guest_ai.staff_agreement_unregistered",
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
      reason: `${what} às ${hour} combinada no chat, ainda sem registro na operação`,
    });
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
  const registering = i.optionId === OPTION.register;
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
    if (!registering) return true;
    const now = (
      await loadAgreements(db, {
        conversationId: d.conversation_id,
        reservationId: meta.reservation_id,
      })
    )[exit ? "exit_time" : "entry_time"];
    if (
      !now ||
      now.code !== null ||
      now.messageId !== meta.registers!.message_id ||
      now.time !== meta.asked_time
    )
      return false;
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
  if (registering && exit) {
    const r = await setLateCheckout(db, {
      propertyId: d.property_id,
      reservationId: meta.reservation_id,
      actor: i.userId,
      time: meta.asked_time!,
    });
    if (r !== "ok") {
      await mark("error");
      return { ok: false, code: r };
    }
  }
  await mark("silent");
  return { ok: true, outcome: "silent" };
}

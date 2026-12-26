/**
 * Mensagem do ANFITRIÃO/equipe (ou programada) no chat do Airbnb ⇒ a IA lê o CONTEXTO e, se a mensagem
 * atesta que o hóspede já entrou ou já saiu, dá a baixa pela MESMA rotina do painel (`applyOpsAction` →
 * `runAdvanceArrival`, origem "ai"). Sem lista de frases: o modelo interpreta; `decide.ts` aplica as travas
 * (reserva vinculada pelo código, dia certo no fuso do imóvel, card ainda pendente). Nunca lança.
 * Respeita `GUEST_AI_OPS_MODE` (off desliga; shadow só registra em log).
 */
import { decideHostMilestone, plausibleMilestones, type HostReading } from "./decide";
import { readHostMilestone, readHostSpeech, readWordedTime, type ReadingMessage } from "./reading";
import { judgeAgreement, staffAgreementEnabled, type AgreementReading, type AgreementSubject } from "@/lib/staff-agreement";

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

function localParts(now: Date, tz: string): { today: string; hm: string } | null {
  try {
    const d = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
    const hm = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
    return { today: d, hm };
  } catch {
    return null;
  }
}

const SCRUB = /\b\d{4,}\b/g; // códigos/senhas nunca vão ao modelo

export interface HostMessage {
  conversationId: string;
  hostText: string;
  automated: boolean;
  /** Releitura agendada de uma fala que ficou sem leitura: quem chamou cuida do registro. */
  reread?: boolean;
  /** Qual mensagem é, quando quem chama sabe. Sem isso, a mais recente da equipe com este texto. */
  messageId?: string | null;
}

/** Lê e, se for o caso, dá a baixa. Sem leitura, a fala fica registrada para ser relida (`unread.server.ts`). */
export async function processHostMilestone(p: HostMessage): Promise<string> {
  const code = await readAndApply(p);
  const { isUnread, recordUnread } = await import("./unread.server");
  if (!p.reread && isUnread(code)) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await recordUnread(supabaseAdmin, { conversationId: p.conversationId, hostText: p.hostText, reason: code });
  }
  return code;
}

async function readAndApply(p: HostMessage): Promise<string> {
  try {
    const { opsMode } = await import("@/lib/guest-ai/ops/executor.server");
    const mode = opsMode();
    if (mode === "off") return "off";
    if (!p.hostText.trim()) return "empty";
    const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
    const { data: conv } = await admin
      .from("property_chat_conversations")
      .select("id, property_id, reservation_id")
      .eq("id", p.conversationId)
      .maybeSingle();
    const c = conv as { property_id?: string; reservation_id?: string | null } | null;
    if (!c?.property_id || !c.reservation_id) return "no_reservation";
    const [{ data: res }, { data: prop }, { data: cards }] = await Promise.all([
      admin.from("property_reservations").select("id, property_id, status, checkin_date, checkout_date").eq("id", c.reservation_id).maybeSingle(),
      admin.from("properties").select("city, country").eq("id", c.property_id).maybeSingle(),
      admin.from("guest_arrival_status").select("kind, status, done_at").eq("reservation_id", c.reservation_id),
    ]);
    const r = res as Record<string, unknown> | null;
    if (!r || r["property_id"] !== c.property_id) return "no_reservation";
    const { propertyTimeZoneOrNull } = await import("@/lib/property-timezone");
    const pr = prop as { city?: string | null; country?: string | null } | null;
    const tz = propertyTimeZoneOrNull(pr?.city, pr?.country);
    if (!tz) return "no_timezone";
    const lp = localParts(new Date(), tz);
    if (!lp) return "no_timezone";
    const rows = (cards ?? []) as Array<{ kind: string; status: string | null; done_at: string | null }>;
    const done = (k: string) => rows.some((x) => x.kind === k && (x.status === "done" || x.status === "no_show" || !!x.done_at));
    const base = {
      today: lp.today,
      nowHm: lp.hm,
      reservation: { status: str(r["status"]), checkinDate: str(r["checkin_date"]), checkoutDate: str(r["checkout_date"]) },
      cards: { checkinDone: done("checkin"), checkoutDone: done("checkout") },
    };
    const allowed = plausibleMilestones(base);
    // M7.5.67: a fala de uma pessoa também pode combinar horário, e isso acontece desde antes do dia da entrada
    const speech = staffAgreementEnabled() && !p.automated ? await agreementContext(admin, p, c.property_id, r) : null;
    if (allowed.length === 0 && !speech) return "outside_window"; // nem chama o modelo

    const { data: hist } = await admin
      .from("property_chat_messages")
      .select("role, sender_type, content, created_at")
      .eq("conversation_id", p.conversationId)
      .order("created_at", { ascending: false })
      .limit(12);
    const transcript = ((hist ?? []) as Array<{ role: string; sender_type: string | null; content: string | null }>)
      .reverse()
      .filter((m) => m.sender_type !== "internal_note")
      .map((m) => {
        const who = m.role === "user" ? "HÓSPEDE" : m.sender_type === "ai" ? "IA" : m.sender_type === "system" ? "MENSAGEM PROGRAMADA" : "ANFITRIÃO";
        return `${who}: ${String(m.content ?? "").replace(SCRUB, "[código]").slice(0, 800)}`;
      })
      .join("\n");

    const { chatJson } = await import("@/lib/llm/gateway.server");
    const ask = async (messages: ReadingMessage[]) =>
      (await chatJson<unknown>("content", messages, { cost: { origin: "ops.host_milestone", conversationId: p.conversationId } })).data;
    const input = {
      transcript,
      hostText: p.hostText.replace(SCRUB, "[código]").slice(0, speech ? 4000 : 800),
      automated: p.automated,
      reread: p.reread === true,
      allowed,
      today: lp.today,
      nowHm: lp.hm,
      checkinDate: base.reservation.checkinDate,
      checkoutDate: base.reservation.checkoutDate,
      ...(speech ? { agreement: speech.official } : {}),
    };
    let reading: HostReading | null;
    let agreementUnread = false;
    if (speech) {
      const both = await readHostSpeech(input, ask);
      reading = both.milestone;
      agreementUnread = !both.agreements || !(await speech.save(both.agreements, (subject) => readWordedTime({ hostText: input.hostText, subject }, ask)));
    } else reading = await readHostMilestone(input, ask);
    if (!reading) {
      console.error("[host-milestone] a IA não devolveu leitura válida", p.conversationId);
      return "reading_unavailable";
    }
    const decision = decideHostMilestone({ ...base, reading });
    if (!decision.act) return agreementUnread ? "agreement_unread" : decision.code;
    if (mode === "shadow") {
      console.log("[host-milestone] shadow", decision.action, p.conversationId);
      return `shadow_${decision.action}`;
    }
    const { applyOpsAction } = await import("@/lib/guest-ai-ops-apply.server");
    const out = await applyOpsAction(
      decision.early
        ? { action: "early_departure", propertyId: c.property_id, reservationId: c.reservation_id, today: lp.today, checkoutDate: base.reservation.checkoutDate! }
        : { action: decision.action, propertyId: c.property_id, reservationId: c.reservation_id },
    );
    if (!out.ok && out.code === "panel_refused" && decision.action === "checkin_done" && (await propertyHasOpenTurnover(admin, c.property_id, c.reservation_id, lp.today))) {
      // imóvel ainda em limpeza/saída anterior: o check-in fica em espera e conclui sozinho ao fim da limpeza
      const { markCheckinStandby } = await import("./standby.server");
      const ok = await markCheckinStandby(c.property_id, c.reservation_id);
      console.log("[host-milestone] checkin em espera", ok, p.conversationId);
      return ok ? "standby_cleaning" : "panel_refused";
    }
    console.log("[host-milestone]", decision.action, out.ok ? "applied" : out.code, p.conversationId);
    return out.ok ? `applied_${decision.action}` : out.code;
  } catch (e) {
    console.error("[host-milestone] falhou", e instanceof Error ? e.message : "erro");
    return "failed";
  }
}

interface AgreementContext {
  official: { officialCheckin: string | null; officialCheckout: string | null };
  /** Confere por fato e grava. `false` ⇒ não ficou gravado, e a fala conta como não lida. */
  save: (readings: AgreementReading[], again: (subject: AgreementSubject) => Promise<string | null>) => Promise<boolean>;
}

/** O que falta para ler o combinado: a mensagem de verdade, a estadia ainda aberta e os horários oficiais. `null` ⇒ não se lê. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function agreementContext(admin: any, p: HostMessage, propertyId: string, r: Record<string, unknown>): Promise<AgreementContext | null> {
  const { normalizeReservationStatus } = await import("@/lib/guest-ai/policy/status");
  if (normalizeReservationStatus(str(r["status"])) !== "valid") return null;
  const { momentOf, zoneOf } = await import("@/lib/guest-ai-decision.server");
  const { localDate } = await import("@/lib/guest-ai/calendar-occupancy");
  const { data: prop } = await admin.from("properties").select("id, owner_id, checkin_time, checkout_time, country, state").eq("id", propertyId).maybeSingle();
  const today = prop ? localDate(new Date().toISOString(), zoneOf(prop)) : null;
  const checkout = str(r["checkout_date"]);
  if (!today || !checkout || today > checkout) return null;
  const message = await findStaffMessage(admin, p);
  if (!message) return null;
  const { recordAgreementRead, sentElsewhere } = await import("@/lib/staff-agreement-store.server");
  const reservationId = String(r["id"]);
  const stay = { id: reservationId, status: str(r["status"]), checkin_date: str(r["checkin_date"]), checkout_date: checkout };
  const facts = {
    text: message.content,
    messageAt: message.created_at,
    reservationActive: true,
    moments: { entry_time: momentOf("entry_time", stay, prop)!, exit_time: momentOf("exit_time", stay, prop)! },
  };
  return {
    official: { officialCheckin: str(prop.checkin_time)?.slice(0, 5) ?? null, officialCheckout: str(prop.checkout_time)?.slice(0, 5) ?? null },
    save: async (readings, again) => {
      const items = readings.map((a) => judgeAgreement(a, facts));
      // por extenso, a conversão é da IA: só vale sozinha se outra leitura der o mesmo horário; senão a equipe é perguntada
      for (const x of items) if (x.code === null && x.worded) x.worded = (await again(x.subject).catch(() => null)) !== x.time;
      const templated = items.some((x) => x.code === null) && (await sentElsewhere(admin, { conversationId: p.conversationId, reservationId, text: message.content }));
      return await recordAgreementRead(admin, { messageId: message.id, conversationId: p.conversationId, propertyId, tenantId: str(prop.owner_id), reservationId, text: message.content, templated, items });
    },
  };
}

type StaffMessage = { id: string; content: string; created_at: string };
/** Só mensagem de pessoa da equipe, nesta conversa, que não é nota interna. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function findStaffMessage(admin: any, p: HostMessage): Promise<StaffMessage | null> {
  let q = admin
    .from("property_chat_messages")
    .select("id, content, created_at")
    .eq("conversation_id", p.conversationId)
    .eq("role", "assistant")
    .eq("sender_type", "human")
    .eq("is_internal_note", false);
  if (p.messageId) q = q.eq("id", p.messageId);
  const { data } = await q.order("created_at", { ascending: false }).limit(10);
  return ((data ?? []) as StaffMessage[]).find((m) => m.content === p.hostText) ?? null;
}

/** M7.5.67: depois da leitura, o combinado chega à operação (card de saída ou pergunta à equipe). Desligada ⇒ nada. Nunca lança. */
export async function settleAgreementsOf(conversationId: string): Promise<void> {
  if (!staffAgreementEnabled()) return;
  try {
    const { settleStaffAgreements } = await import("@/lib/staff-agreement-card.server");
    await settleStaffAgreements(conversationId);
  } catch (e) {
    console.error("[combinado] registro na operação falhou", e instanceof Error ? e.name : "erro");
  }
}

/** Outra estadia do imóvel ainda com saída/limpeza em aberto (a mesma trava do painel). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function propertyHasOpenTurnover(admin: any, propertyId: string, reservationId: string, today: string): Promise<boolean> {
  const { data } = await admin
    .from("guest_arrival_status")
    .select("reservation_id, kind, status, done_at, manual")
    .eq("property_id", propertyId)
    .eq("kind", "checkout")
    .is("concluded_at", null);
  const rows = ((data ?? []) as Array<{ reservation_id: string | null; manual: boolean | null }>).filter(
    (r) => r.reservation_id !== reservationId,
  );
  if (!rows.length) return false;
  const ids = rows.map((r) => r.reservation_id).filter((x): x is string => !!x);
  if (rows.some((r) => !r.reservation_id)) return true;
  const { data: res } = await admin.from("property_reservations").select("id, checkin_date, checkout_date").in("id", ids);
  return ((res ?? []) as Array<{ checkin_date: string | null; checkout_date: string | null }>).some(
    (r) => !!r.checkout_date && r.checkout_date <= today && !!r.checkin_date && r.checkin_date <= today,
  );
}

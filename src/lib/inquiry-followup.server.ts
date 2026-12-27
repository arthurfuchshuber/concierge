/**
 * Retomada de consulta parada (M7.5.97, regra do titular de 27/12/2026): a IA volta, uma única vez, a quem consultou, ainda
 * não reservou e não escreveu desde a nossa última fala, três horas depois dela, entre 8h e 22h e só com o período livre.
 *
 * Tudo o que se pode saber sem modelo é conferido antes: enquanto uma condição não vale, nada é gasto. Depois a IA lê a
 * conversa e decide se há algo a acrescentar. Nada daqui chega à equipe: sem encaminhamento, cartão nem ocorrência.
 *
 * Teste de 30 dias com teto de US$ 2, contados da primeira reserva. `GUEST_AI_INQUIRY_FOLLOWUP=off` desliga.
 */
import { eventIdOf, recordSystemEvent, tryClaimSystemEvent } from "@/lib/audit/events.server";
import { evaluateSendBarrier, isHumanSender, readSendBarrierState } from "@/lib/guest-ai/send-barrier";
import type { AirbnbAiTurn } from "@/lib/channex-messages.server";
import { rereadConversation, type ResumableConversation } from "@/lib/post-pause-sweep.server";

/** A vez da conversa: uma por consulta, para sempre. */
export const INQUIRY_FOLLOWUP_EVENT = "guest_ai.inquiry_followup";
/** O que a vez rendeu: enviada, silêncio da IA ou barrada, com o motivo. */
export const INQUIRY_FOLLOWUP_DONE_EVENT = "guest_ai.inquiry_followup_done";

const HOUR_MS = 3_600_000;
export const FOLLOWUP_AFTER_MS = 3 * HOUR_MS;
/** Uma noite inteira cabe aqui; passou disso, a pessoa já seguiu adiante. */
export const FOLLOWUP_MAX_AGE_MS = 24 * HOUR_MS;
export const FOLLOWUP_HOURS = { from: 8, until: 22 } as const;

/** O teste autorizado. Nenhuma vez começa sem que o pior caso dela ainda caiba no teto. */
export const FOLLOWUP_TRIAL = { days: 30, capUsd: 2, turnMaxUsd: 0.3 } as const;
/** Antes disto não existe reserva: é daqui que o teste é lido. */
const TRIAL_READ_FROM = "2026-12-27T00:00:00.000Z";
/** O custo de um turno entra no livro até aqui. */
const TURN_WINDOW_MS = 15 * 60_000;
/** O disparo pode esperar na fila até 320 s. */
const RESERVE_VALID_MS = 8 * 60_000;
const PER_RUN = 2;
const SCAN = 100;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
type Env = Record<string, string | undefined>;
export type FollowUpPeriod = { checkin: string; checkout: string };

export const inquiryFollowUpEnabled = (env: Env): boolean =>
  (env["GUEST_AI_INQUIRY_FOLLOWUP"] ?? "on").trim().toLowerCase() !== "off";

export interface FollowUpMessage {
  id: string;
  role: string | null;
  sender_type: string | null;
  created_at: string | null;
  is_internal_note?: boolean | null;
  delivery_status?: string | null;
}
export interface FollowUpPlan {
  /** Última mensagem do hóspede: é por ela que o turno abre. */
  triggerId: string;
  triggerCreatedAt: string;
  /** Nossa última fala, da IA ou da equipe: outra mais nova cala a retomada. */
  ourLastAt: string;
}

/** Fala que chegou à pessoa. Estado desconhecido não conta. */
const reached = (m: FollowUpMessage) => m.delivery_status === "sent" || m.delivery_status === "delivered";

/** Alguma pergunta interna da conversa ainda espera a equipe? Fala dela depois da última pergunta responde. Pura. */
export function hasOpenQuestion(turns: ReadonlyArray<Record<string, unknown>>, messages: readonly FollowUpMessage[]): boolean {
  const asked = turns.filter((t) => t["internal_question"]).map((t) => Date.parse(String(t["created_at"])));
  if (asked.length === 0) return false;
  const last = Math.max(...asked);
  return !messages.some((m) => m.is_internal_note !== true && isHumanSender(m) && reached(m) && Date.parse(m.created_at ?? "") > last);
}

/** A última fala é nossa, chegou à pessoa e tem entre 3 e 24 horas. Mensagem programada não é fala de ninguém. Pura. */
export function planInquiryFollowUp(messages: readonly FollowUpMessage[], nowMs: number): FollowUpPlan | null {
  const rows = messages
    .filter((m) => m.is_internal_note !== true && m.sender_type !== "system" && m.created_at)
    .sort((a, b) => Date.parse(a.created_at!) - Date.parse(b.created_at!));
  const last = rows.at(-1);
  if (!last || !(last.sender_type === "ai" || isHumanSender(last))) return null;
  if (!reached(last)) return null;
  const age = nowMs - Date.parse(last.created_at!);
  if (!(age >= FOLLOWUP_AFTER_MS && age <= FOLLOWUP_MAX_AGE_MS)) return null;
  const guest = rows.filter((m) => m.sender_type === "guest" && m.role === "user").at(-1);
  if (!guest) return null;
  return { triggerId: guest.id, triggerCreatedAt: guest.created_at!, ourLastAt: last.created_at! };
}

/** Dia e hora no fuso do imóvel. Pura. */
export function localClock(nowMs: number, timezone: string): { today: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(nowMs);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { today: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

const fold = (s: unknown) =>
  typeof s === "string" ? s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim() : "";

/**
 * Os fatos de agora ainda pedem a retomada? Lido duas vezes: antes de reservar a vez e colado no envio, já com o período
 * esperado. Devolve o motivo de parar, ou o período. Leitura que falha para.
 */
export async function inquiryFollowUpFacts(
  db: Db,
  c: ResumableConversation,
  nowMs: number,
  expected?: FollowUpPeriod,
): Promise<{ ok: true; period: FollowUpPeriod } | { ok: false; reason: string }> {
  const no = (reason: string) => ({ ok: false as const, reason });
  const { PROPERTY_COLUMNS, zoneOf } = await import("@/lib/guest-ai-decision.server");
  const prop = await db.from("properties").select(PROPERTY_COLUMNS).eq("id", c.property_id).maybeSingle();
  if (prop?.error || !prop?.data?.owner_id) return no("property_unread");
  const zone = zoneOf(prop.data);
  if (!zone) return no("timezone_unknown");
  const { today, hour } = localClock(nowMs, zone);
  if (hour < FOLLOWUP_HOURS.from || hour >= FOLLOWUP_HOURS.until) return no("out_of_hours");

  const [conv, listing, cards, cases] = await Promise.all([
    db.from("property_chat_conversations").select("reservation_id, status").eq("id", c.id).maybeSingle(),
    db.from("property_listing_raw_data").select("airbnb_ai_enabled").eq("property_id", c.property_id),
    db.from("guest_ai_human_decisions").select("id").eq("conversation_id", c.id).eq("status", "pending").limit(1),
    db.from("guest_ai_incidents").select("id").eq("conversation_id", c.id).eq("status", "open").limit(1),
  ]);
  if ([conv, listing, cards, cases].some((r) => r?.error) || !conv?.data) return no("state_unread");
  if (![listing, cards, cases].every((r) => Array.isArray(r.data))) return no("state_unread");
  if (conv.data.reservation_id) return no("booked");
  if (conv.data.status !== "ai") return no("team");
  if (!(listing.data as Array<{ airbnb_ai_enabled: boolean | null }>).some((l) => l.airbnb_ai_enabled === true)) return no("ai_off");
  if (cards.data.length > 0 || cases.data.length > 0) return no("with_team");

  const { loadInquiryDetails } = await import("@/lib/guest-ai-inquiry/store.server");
  const inquiry = await loadInquiryDetails(db, c.guest_session_id);
  if (!inquiry || inquiry.kind !== "inquiry") return no("not_inquiry");
  const period = { checkin: inquiry.checkinDate, checkout: inquiry.checkoutDate };
  if (expected && (expected.checkin !== period.checkin || expected.checkout !== period.checkout)) return no("period_changed");

  const { inquiryPeriodIsFree } = await import("@/lib/guest-ai/data/property-calendar.server");
  const nights = Math.round((Date.parse(period.checkout) - Date.parse(period.checkin)) / 86_400_000);
  if (!(await inquiryPeriodIsFree(db, c.property_id, { ...period, nights }, today))) return no("period_not_free");
  const elsewhere = await bookedElsewhere(db, prop.data.owner_id, c.guest_name, period, inquiry.receivedAt);
  if (elsewhere !== false) return no(elsewhere === null ? "state_unread" : "booked_elsewhere");
  return { ok: true, period };
}

/**
 * A pessoa reservou outro imóvel da conta para esses dias depois de consultar? A consulta só traz o nome, então ele basta
 * para calar, nunca para falar. `null` = não deu para ler.
 */
async function bookedElsewhere(
  db: Db,
  ownerId: string,
  guestName: string | null,
  period: FollowUpPeriod,
  since: string | null | undefined,
): Promise<boolean | null> {
  const name = fold(guestName);
  if (!name || !since) return null;
  const { data, error } = await db
    .from("property_reservations")
    .select("names:guest_contacts->names, properties!inner(owner_id)")
    .eq("properties.owner_id", ownerId)
    .eq("status", "confirmed")
    .gte("created_at", since)
    .gt("checkout_date", period.checkin)
    .lt("checkin_date", period.checkout)
    .limit(300);
  if (error || !Array.isArray(data) || data.length >= 300) return null;
  return (data as Array<{ names: unknown }>).some(
    (r) =>
      Array.isArray(r.names) &&
      r.names.some((n) => {
        const other = fold(n);
        return !!other && (other === name || other.startsWith(`${name} `) || name.startsWith(`${other} `));
      }),
  );
}

interface TrialEvent {
  id: string;
  event_type: string;
  conversation_id: string | null;
  created_at: string;
}

/**
 * Quanto do teste já foi usado, no pior caso: a vez encerrada vale o que o livro de custos mostra; a que ainda não encerrou
 * vale o teto do turno. `null` = não deu para ler ou o teste acabou: ninguém começa.
 */
export async function trialSpentUsd(db: Db, nowMs: number): Promise<number | null> {
  const { data, error } = await db
    .from("ai_system_events")
    .select("id, event_type, conversation_id, created_at")
    .in("event_type", [INQUIRY_FOLLOWUP_EVENT, INQUIRY_FOLLOWUP_DONE_EVENT])
    .gte("created_at", TRIAL_READ_FROM)
    .order("created_at", { ascending: true })
    .limit(1000);
  if (error || !Array.isArray(data) || data.length >= 1000) return null;
  const events = data as TrialEvent[];
  const turns = events.filter((e) => e.event_type === INQUIRY_FOLLOWUP_EVENT);
  if (turns.length === 0) return 0;
  if (nowMs - Date.parse(turns[0]!.created_at) >= FOLLOWUP_TRIAL.days * 24 * HOUR_MS) return null;
  const done = new Set(events.filter((e) => e.event_type === INQUIRY_FOLLOWUP_DONE_EVENT).map((e) => e.conversation_id));
  const closed = turns.filter((t) => done.has(t.conversation_id));
  let spent = (turns.length - closed.length) * FOLLOWUP_TRIAL.turnMaxUsd;
  if (closed.length === 0) return spent;
  // o livro abre cada chamada com a conversa e a reserva de custo; o valor cobrado vem em outra linha, só com a chamada
  const opened = await db
    .from("ai_cost_ledger")
    .select("attempt_id, conversation_id, occurred_at, reserved_cost_usd")
    .eq("event", "attempt_open")
    .in("conversation_id", closed.map((t) => t.conversation_id))
    .gte("occurred_at", turns[0]!.created_at)
    .limit(1000);
  if (opened?.error || !Array.isArray(opened?.data) || opened.data.length >= 1000) return null;
  const from = new Map(closed.map((t) => [t.conversation_id, Date.parse(t.created_at)]));
  const mine = (opened.data as Array<Record<string, string | number | null>>).filter((r) => {
    const at = Date.parse(String(r["occurred_at"])) - (from.get(r["conversation_id"] as string) ?? NaN);
    return at >= 0 && at <= TURN_WINDOW_MS;
  });
  if (mine.length === 0) return spent;
  const later = await db
    .from("ai_cost_ledger")
    .select("attempt_id, event, calculated_cost_usd")
    .in("event", ["attempt_settled", "adjustment"])
    .in("attempt_id", mine.map((r) => r["attempt_id"]))
    .limit(1000);
  if (later?.error || !Array.isArray(later?.data) || later.data.length >= 1000) return null;
  const rows = later.data as Array<Record<string, unknown>>;
  const charged = new Map(rows.filter((r) => r["event"] === "attempt_settled").map((r) => [r["attempt_id"], r["calculated_cost_usd"]]));
  // correção ou estorno posterior: o livro guarda só a diferença, com sinal
  for (const r of rows) if (r["event"] === "adjustment") spent += Number(r["calculated_cost_usd"] ?? 0) || 0;
  // chamada sem o valor cobrado vale o que foi reservado para ela
  for (const r of mine) spent += Number(charged.get(r["attempt_id"]) ?? r["reserved_cost_usd"] ?? 0) || 0;
  return spent;
}

const fits = (spent: number | null, more: number) => spent !== null && spent + more <= FOLLOWUP_TRIAL.capUsd + 1e-9;

export interface InquiryFollowUpDeps {
  db?: Db;
  now?: () => number;
  env?: Env;
  /** Teste: substitui o disparo do turno. */
  dispatch?: (db: Db, turn: AirbnbAiTurn) => Promise<unknown>;
}

/** Uma passada do vigia. Nunca lança. */
export async function runInquiryFollowUps(deps: InquiryFollowUpDeps = {}): Promise<{ checked: number; started: number }> {
  const res = { checked: 0, started: 0 };
  try {
    if (!inquiryFollowUpEnabled(deps.env ?? process.env)) return res;
    const db = deps.db ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
    const nowMs = (deps.now ?? Date.now)();
    const { data, error } = await db
      .from("property_chat_conversations")
      .select("id, property_id, status, assigned_to, guest_name, guest_session_id, ai_paused, paused_until")
      .like("guest_session_id", "airbnb:%")
      .eq("status", "ai")
      .is("reservation_id", null)
      .gte("last_message_at", new Date(nowMs - FOLLOWUP_MAX_AGE_MS).toISOString())
      .lte("last_message_at", new Date(nowMs - FOLLOWUP_AFTER_MS).toISOString())
      .order("last_message_at", { ascending: true })
      .limit(SCAN);
    if (error || !Array.isArray(data) || data.length === 0) return res;
    if (!fits(await trialSpentUsd(db, nowMs), FOLLOWUP_TRIAL.turnMaxUsd)) return res;
    const ids = (data as ResumableConversation[]).map((c) => eventIdOf(INQUIRY_FOLLOWUP_EVENT, c.id));
    const had = await db.from("ai_system_events").select("id").in("id", ids);
    if (had?.error || !Array.isArray(had?.data)) return res;
    const used = new Set((had.data as Array<{ id: string }>).map((e) => e.id));
    for (const c of data as ResumableConversation[]) {
      if (res.started >= PER_RUN) break;
      if (used.has(eventIdOf(INQUIRY_FOLLOWUP_EVENT, c.id))) continue;
      res.checked++;
      try {
        if (await startOne(db, c, nowMs, deps)) res.started++;
      } catch (e) {
        console.error("[consulta-parada] conversa falhou", e instanceof Error ? e.name : "erro");
      }
    }
  } catch (e) {
    console.error("[consulta-parada] varredura falhou", e instanceof Error ? e.name : "erro");
  }
  return res;
}

async function startOne(db: Db, listed: ResumableConversation, nowMs: number, deps: InquiryFollowUpDeps): Promise<boolean> {
  const c = await rereadConversation(db, listed);
  if (!c || c.status !== "ai" || c.assigned_to) return false;
  const { resolvePause } = await import("@/lib/chat/pause");
  if (await resolvePause(db, c.id, c as never)) return false;
  const msgs = await db
    .from("property_chat_messages")
    .select("id, role, sender_type, created_at, is_internal_note, delivery_status, content")
    .eq("conversation_id", c.id)
    .order("created_at", { ascending: false })
    .limit(60);
  if (msgs?.error || !Array.isArray(msgs?.data)) return false;
  const plan = planInquiryFollowUp(msgs.data as FollowUpMessage[], nowMs);
  if (!plan) return false;
  // A linha do turno respondido vai ser liberada (o banco aceita um por mensagem). O que só ela guarda é a pergunta interna
  // à equipe. Pergunta em aberto em qualquer turno da conversa, ou encaminhamento neste, impede a retomada.
  const turns = await db
    .from("guest_ai_turns")
    .select("trigger_message_id, state, handoff_needed, internal_question, created_at")
    .eq("conversation_id", c.id)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (turns?.error || !Array.isArray(turns?.data) || turns.data.length >= 1000) return false;
  const rows = turns.data as Array<Record<string, unknown>>;
  if (rows.some((t) => t["trigger_message_id"] === plan.triggerId && (t["state"] === "generating" || t["handoff_needed"] === true))) return false;
  if (hasOpenQuestion(rows, msgs.data as FollowUpMessage[])) return false;
  const facts = await inquiryFollowUpFacts(db, c, nowMs);
  if (!facts.ok) return false;
  const threadId = (c.guest_session_id ?? "").replace(/^airbnb:/, "");
  const prop = await db.from("properties").select("name, owner_id").eq("id", c.property_id).maybeSingle();
  if (!threadId || prop?.error || !prop?.data?.owner_id) return false;

  const reserveId = eventIdOf(INQUIRY_FOLLOWUP_EVENT, c.id);
  const claimed = await tryClaimSystemEvent(db, {
    id: reserveId,
    tenantId: prop.data.owner_id,
    actorType: "AI_AGENT",
    eventType: INQUIRY_FOLLOWUP_EVENT,
    eventCategory: "CONVERSATION",
    entityType: "property_chat_message",
    entityId: plan.triggerId,
    source: "guest_ai",
    result: "pending",
    conversationId: c.id,
    propertyId: c.property_id,
    metadata: { ...facts.period, our_last_at: plan.ourLastAt, contract_version: 1 },
  });
  if (claimed !== "inserted") return false;
  const turn: AirbnbAiTurn = {
    convId: c.id,
    threadId,
    guestName: c.guest_name,
    guestContent: (msgs.data as Array<{ id: string; content?: string | null }>).find((m) => m.id === plan.triggerId)?.content ?? "",
    propertyId: c.property_id,
    ownerId: prop.data.owner_id,
    propertyName: prop.data.name ?? "",
    guestMessageId: plan.triggerId,
    guestCreatedAt: plan.triggerCreatedAt,
    inquiryFollowUp: reserveId,
  };
  // duas passadas ao mesmo tempo podem ter reservado juntas: a conta já inclui esta vez
  if (!fits(await trialSpentUsd(db, nowMs), 0)) {
    await recordDone(db, turn, "held", "trial_cap");
    return false;
  }
  const rel = await db.rpc("guest_ai_release_unsent_turn", {
    p_conversation_id: c.id,
    p_trigger_message_id: plan.triggerId,
    p_before: new Date(nowMs).toISOString(),
  });
  if (rel?.error) {
    await recordDone(db, turn, "held", "release_failed");
    return false;
  }
  const dispatch = deps.dispatch ?? (await import("@/lib/channex-messages.server")).dispatchAirbnbAiTurn;
  await dispatch(db, turn);
  return true;
}

/** O desfecho da vez. Sem texto. Nunca lança; sem o registro, a vez segue valendo o teto do turno na conta. */
async function recordDone(db: Db, p: AirbnbAiTurn, result: "sent" | "silent" | "held", reason: string | null): Promise<void> {
  await recordSystemEvent(db, {
    id: eventIdOf(INQUIRY_FOLLOWUP_DONE_EVENT, p.convId),
    tenantId: p.ownerId,
    actorType: "AI_AGENT",
    eventType: INQUIRY_FOLLOWUP_DONE_EVENT,
    eventCategory: "CONVERSATION",
    entityType: "property_chat_message",
    entityId: p.guestMessageId,
    source: "guest_ai",
    channel: "airbnb",
    conversationId: p.convId,
    propertyId: p.propertyId,
    metadata: { result, reason, contract_version: 1 },
  }).catch(() => false);
}

interface Reserve {
  period: FollowUpPeriod;
  ourLastAt: string;
}
async function readReserve(db: Db, p: AirbnbAiTurn, nowMs: number): Promise<Reserve | null> {
  const { data, error } = await db
    .from("ai_system_events")
    .select("created_at, metadata")
    .eq("id", p.inquiryFollowUp)
    .eq("event_type", INQUIRY_FOLLOWUP_EVENT)
    .eq("conversation_id", p.convId)
    .eq("entity_id", p.guestMessageId)
    .maybeSingle();
  if (error || !data || !(nowMs - Date.parse(data.created_at) <= RESERVE_VALID_MS)) return null;
  const m = (data.metadata ?? {}) as Record<string, unknown>;
  const [checkin, checkout, ourLastAt] = [m["checkin"], m["checkout"], m["our_last_at"]];
  if (typeof checkin !== "string" || typeof checkout !== "string" || typeof ourLastAt !== "string") return null;
  return { period: { checkin, checkout }, ourLastAt };
}

export interface FollowUpTurnDeps {
  now?: () => number;
  env?: Env;
  generate?: typeof import("@/lib/guest-ai/turn/generate.server").generateGuestAiTurn;
  deliver?: typeof import("@/lib/channex-messages.server").deliverToAirbnbThread;
}

/**
 * O turno da retomada. Escreve só a resposta que se basta; qualquer outra coisa (pergunta à equipe, pedido, problema,
 * credencial, falha) termina em silêncio. Os fatos são conferidos antes do modelo e de novo antes de entregar.
 */
export async function runInquiryFollowUpTurn(
  db: Db,
  p: AirbnbAiTurn,
  opts: { longTurn?: boolean; sendUntil?: number } = {},
  deps: FollowUpTurnDeps = {},
): Promise<void> {
  const now = deps.now ?? Date.now;
  const env = deps.env ?? process.env;
  const reserve = await readReserve(db, p, now()).catch(() => null);
  if (!reserve || !p.guestMessageId || !p.guestCreatedAt) return;
  // a mesma vez entregue duas vezes pela fila: só a primeira segue
  const { data: ended, error: endedError } = await db
    .from("ai_system_events")
    .select("id")
    .eq("id", eventIdOf(INQUIRY_FOLLOWUP_DONE_EVENT, p.convId))
    .maybeSingle();
  if (endedError || ended) return;

  const trigger = { id: p.guestMessageId, created_at: p.guestCreatedAt };
  /** Motivo de não falar agora, ou `null`. */
  const stop = async (ownRowId: string | null = null): Promise<string | null> => {
    try {
      if (!inquiryFollowUpEnabled(env)) return "switched_off";
      const c = await rereadConversation(db, { id: p.convId, property_id: p.propertyId, status: "ai" } as ResumableConversation);
      if (!c) return "team";
      const facts = await inquiryFollowUpFacts(db, c, now(), reserve.period);
      if (!facts.ok) return facts.reason;
      // a barreira por último: é ela que vê quem falou enquanto os fatos eram lidos
      const { resolvePause } = await import("@/lib/chat/pause");
      const state = await readSendBarrierState(db, p.convId, trigger, async (row) => resolvePause(db, p.convId, row as never));
      const v = evaluateSendBarrier({
        triggerId: trigger.id,
        triggerCreatedAt: trigger.created_at,
        ...state,
        rowsAfter: state.rowsAfter && state.rowsAfter.filter((m) => m.id !== ownRowId),
        ownRepliesUntil: reserve.ourLastAt,
        teamRepliesUntil: reserve.ourLastAt,
      });
      return v.abort ? v.reason : null;
    } catch {
      return "state_unread";
    }
  };

  const early = await stop();
  if (early) return recordDone(db, p, "held", early);
  const generate = deps.generate ?? (await import("@/lib/guest-ai/turn/generate.server")).generateGuestAiTurn;
  const r = await generate(
    {
      surface: "airbnb",
      conversationId: p.convId,
      messageId: p.guestMessageId,
      expectedOwnerId: p.ownerId,
      inquiryFollowUp: { hoursSince: Math.floor((now() - Date.parse(reserve.ourLastAt)) / HOUR_MS) },
    },
    {
      longTurn: opts.longTurn === true,
      // sem passagem ao modelo maior, que tem teto próprio, e sem nenhum efeito operacional
      env: { ...env, GUEST_AI_ELASTIC: "off" },
      maxTurnCostUsd: FOLLOWUP_TRIAL.turnMaxUsd,
      ops: async () => undefined,
    },
  ).catch(() => null);
  if (r?.status === "exists") return; // a fila entregou a mesma vez de novo: quem começou primeiro registra
  if (!r || r.status !== "stored" || !r.result) return recordDone(db, p, "held", "generation_failed");
  if (r.state === "no_suggestion") return recordDone(db, p, "silent", null);
  if (r.state !== "available") return recordDone(db, p, "held", "generation_failed");
  const x = r.result;
  const text = (x.text ?? "").trim();
  const { hasAnyTag } = await import("@/lib/guest-ai/outbound-text");
  const alone =
    !!text &&
    !hasAnyTag(text) &&
    !x.handoffNeeded &&
    !x.internalQuestion &&
    x.promisesReturn === false &&
    x.formalChangeRequests?.length === 0 &&
    !x.teamDecision &&
    !x.problemTransfer;
  if (!alone) return recordDone(db, p, "held", "not_self_sufficient");

  const { HUMAN_WEBHOOK_GRACE_MS, deliverToAirbnbThread } = await import("@/lib/channex-messages.server");
  // a fala da equipe digitada no Airbnb leva segundos para virar linha aqui
  if (HUMAN_WEBHOOK_GRACE_MS > 0) await new Promise((ok) => setTimeout(ok, HUMAN_WEBHOOK_GRACE_MS));
  const late = await stop();
  if (late) return recordDone(db, p, "held", late);
  let changed: string | null = null;
  const sent = await (deps.deliver ?? deliverToAirbnbThread)(db, {
    conversationId: p.convId,
    threadId: p.threadId,
    propertyId: p.propertyId,
    text,
    senderType: "ai",
    ...(opts.sendUntil
      ? { resend: { until: opts.sendUntil, allowed: async (own: string | null) => (changed = await stop(own)) === null } }
      : {}),
  });
  return sent.ok ? recordDone(db, p, "sent", null) : recordDone(db, p, "held", changed ?? sent.failure ?? "undelivered");
}

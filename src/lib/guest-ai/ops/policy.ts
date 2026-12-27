/**
 * GATE G2 · POLÍTICA DETERMINÍSTICA das ações operacionais (pura: sem banco, rede nem relógio; o
 * instante chega por parâmetro). Diretrizes oficiais do titular (06/11/2026), itens 1 a 6:
 *
 *  - conclusão de check-in: quem julga que o hóspede ENTROU é a IA, pela conversa e pelas etapas de acesso daquele
 *    imóvel (titular, 24/12/2026: nenhuma frase, sozinha, confirma ou barra). Aqui só se conferem fatos: mensagem do
 *    hóspede no turno, trecho literal, reserva, card e horário. Só com a estadia em curso (fase `in_stay`,
 *    ou seja, depois do horário oficial de entrada no fuso do imóvel — item 5: nunca antes do dia ou do
 *    horário oficial sem autorização; entrada antecipada não tem fonte de autorização);
 *  - conclusão de check-out: o hóspede confirma que SAIU, no dia da saída (no fuso do imóvel); SAÍDA
 *    ANTECIPADA (item 3): antes da data final, com a estadia em curso, só com fato consumado
 *    ("já saí", "deixei as chaves") ⇒ `early_departure`, card de saída puxado para HOJE. Quando a redação deixa dúvida,
 *    quem resolve é uma segunda leitura da IA, nunca a palavra (M7.5.65);
 *  - previsão de horário: só para a data do próprio card, dentro dos limites oficiais do imóvel (D-G2-5),
 *    nunca sobre previsão da equipe; MADRUGADA (item 1): chegada entre 00:00 e 05:00 pertence à noite da
 *    data de entrada (nunca "amanhã"); janela que atravessa a meia-noite (ex.: 15:00–02:00) é respeitada;
 *    na CHEGADA, quem julga que a fala é uma previsão é a IA, sem lista de palavras (M7.5.31);
 *  - item 6: chamado aberto, atendente atribuído, equipe no comando, problema ou negociação ⇒ nada;
 *  - LATE CHECKOUT (G2c, item 3 da diretriz definitiva): concessão expressa de um atendente HUMANO no chat
 *    (`ops/late-checkout.ts`) ⇒ registro no card de saída com autoria do atendente; pedido do hóspede nunca
 *    é autorização. As travas do item 6 não se aplicam: a decisão é da própria equipe.
 *
 * Cada sinal do modelo vira UMA avaliação (`would_apply` ou `refused` com motivo fechado). Sem sinal,
 * nenhuma avaliação. Qualquer verificação que falhe ⇒ recusa. A política não escreve nada.
 */
import type { GuestEta, ModelDecision } from "../orchestrator/contracts";
import type { StayPhase } from "../types";
import { parseHm } from "../policy/wall-clock";
import type {
  OpsAction,
  OpsCardState,
  OpsConversationState,
  OpsEvaluation,
  OpsPropertyTimes,
  OpsRefusalCode,
  OpsReservationState,
} from "./contracts";
import { MADRUGADA_END_MINUTES } from "./contracts";
import {
  lexicalGuard,
  pastDepartureMarker,
  sentenceContaining,
  quotesAnAmountOfTime,
  timeAppearsInQuote,
  type LexicalKind,
} from "./lexical";
import { addDaysIso } from "../policy/wall-clock";
import { detectStaffLateCheckout } from "./late-checkout";
import { confirmable, type StaffAgreements } from "@/lib/staff-agreement";
import { detectStaffEarlyCheckin } from "./early-checkin";

/** Entrada do histórico do turno (mesma origem do prompt; `ref` = id citável, `messageId` = id real). */
export interface OpsHistoryEntry {
  ref: string;
  messageId: string;
  speaker: string;
  text: string;
  /** Instante ISO da mensagem (usado pela janela do late checkout concedido pela equipe). */
  at?: string;
}

export interface OpsPolicyInput {
  /** Só os sinais operacionais (decisão da IA ou extrator dos bastidores). */
  decision: Pick<ModelDecision, "hospitalityMilestone" | "milestoneQuote" | "guestEtas"> & Partial<ModelDecision>;
  history: readonly OpsHistoryEntry[];
  /** Releitura do conjunto (M7.1-OPS-01): o turno corrente começa, no máximo, na mensagem que disparou o turno. */
  sinceMessageId?: string | null;
  /** Fase calculada pelo servidor para o turno. */
  phase: StayPhase;
  /** Fuso IANA comprovado do imóvel (`null` ⇒ nada acontece). */
  timezone: string | null;
  now: Date;
  /** Reserva vinculada à conversa pelo código (`null` ⇒ nada acontece). */
  reservation: OpsReservationState | null;
  conversation: OpsConversationState | null;
  cards: { checkin: OpsCardState | null; checkout: OpsCardState | null } | null;
  property: OpsPropertyTimes | null;
  /** Motivo padrão do encaminhamento "sem IA instalada" (não é chamado da equipe). */
  defaultHandoffReason: string;
  /** Sinais que uma segunda leitura da IA confirmou: a dúvida de redação deixa de valer (M7.5.65 e M7.5.66). */
  confirmed?: readonly DoubtfulSignal[];
  /** M7.5.67: o que a equipe combinou no chat, lido pela IA. Ausente ⇒ leitura desligada. */
  agreements?: StaffAgreements;
}

/** Sinais cuja redação pode deixar dúvida, resolvida por uma segunda leitura da IA. */
export type DoubtfulSignal = LexicalKind | "eta_checkin";

/**
 * DÚVIDA DE REDAÇÃO (M7.5.65; previsão de horário, M7.5.66): recusas que vêm só de como a pessoa escreveu. Nenhuma decide sozinha: quem chama a política pede
 * uma segunda leitura da IA e avalia de novo com `confirmed`. Fato (trecho, dia, fase, reserva, card) nunca entra aqui.
 */
const DEPARTURE_DOUBTS: ReadonlySet<OpsRefusalCode> = new Set<OpsRefusalCode>([
  "lexical_question",
  "lexical_problem",
  "lexical_negation",
  "lexical_future",
  "lexical_conditional",
  "lexical_uncertain",
  "lexical_temporary_leave",
  "early_departure_not_certain",
]);
/** O sinal que ficou em dúvida, ou `null` quando a recusa é de fato (ou não houve recusa). */
export function signalInDoubt(
  ev: Pick<OpsEvaluation, "action" | "code">,
  etas: readonly Pick<GuestEta, "card" | "quote">[] = [],
): DoubtfulSignal | null {
  // "em 8 min chegamos": o horário é uma conta; sem quantidade de tempo no trecho, não há conta que confirmar
  if (ev.code === "time_not_in_quote" && (ev.action === "eta_checkin" || ev.action === "eta_checkout")) {
    const eta = etas.find((e) => e.card === (ev.action === "eta_checkin" ? "checkin" : "checkout"));
    return eta && quotesAnAmountOfTime(eta.quote) ? ev.action : null;
  }
  if (!ev.code || !DEPARTURE_DOUBTS.has(ev.code)) return null;
  return ev.action === "eta_checkout" ? "eta_checkout" : ev.action === "checkout_done" || ev.action === "early_departure" ? "checkout_done" : null;
}


/** Data local (YYYY-MM-DD) de um instante no fuso dado; `null` se o fuso for inválido. */
export function localDate(instant: Date, timezone: string): string | null {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(instant);
    const get = (t: string) => parts.find((p) => p.type === t)?.value;
    const y = get("year");
    const m = get("month");
    const d = get("day");
    return y && m && d ? `${y}-${m}-${d}` : null;
  } catch {
    return null;
  }
}

const minutes = (hm: string | null): number | null => {
  const p = parseHm(hm);
  return p ? p[0] * 60 + p[1] : null;
};

/**
 * Mesma regra do formulário do guia (`withinTimeBounds`): sem limite configurado, aquele lado é livre.
 * Janela que atravessa a meia-noite (máximo menor que o mínimo, ex.: 15:00–02:00) vale dos dois lados.
 */
export function withinBounds(time: string, min: string | null, max: string | null): boolean {
  const t = minutes(time);
  if (t === null) return false;
  const lo = minutes(min);
  const hi = minutes(max);
  if (lo !== null && hi !== null && hi < lo) return t >= lo || t <= hi;
  if (lo !== null && t < lo) return false;
  if (hi !== null && t > hi) return false;
  return true;
}

/** Horário de madrugada (00:00 até 04:59). */
export function isMadrugada(time: string): boolean {
  const t = minutes(time);
  return t !== null && t < MADRUGADA_END_MINUTES;
}

/**
 * Mensagens do hóspede do turno corrente: as do hóspede depois da última mensagem de outro falante. Com
 * `sinceMessageId` (releitura do conjunto), uma fala de outra pessoa DEPOIS dessa mensagem não a tira do turno.
 */
export function currentGuestBatch<T extends Pick<OpsHistoryEntry, "speaker" | "messageId">>(
  history: readonly T[],
  sinceMessageId?: string | null,
): T[] {
  const since = sinceMessageId ? history.findIndex((e) => e.messageId === sinceMessageId) : -1;
  const out: T[] = [];
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const e = history[i]!;
    if (e.speaker === "guest") out.unshift(e);
    else if (since < 0 || i < since) break;
  }
  return out;
}

/**
 * Critério ÚNICO de quem pode provar um fato (M7.5.35): só falas do hóspede citadas, e ao menos uma do turno corrente.
 * O validador da resposta e a política dos cards usam esta mesma função. O trecho literal é conferido só pela política.
 */
export function currentGuestEvidence<T extends Pick<OpsHistoryEntry, "ref" | "speaker" | "messageId">>(
  history: readonly T[],
  evidence: readonly string[],
  sinceMessageId?: string | null,
): { code: "evidence_not_guest" | "evidence_not_current" | null; current: T[] } {
  const byRef = new Map(history.map((e) => [e.ref, e]));
  const cited = evidence.map((r) => byRef.get(r));
  if (cited.length === 0 || cited.some((e) => !e || e.speaker !== "guest")) return { code: "evidence_not_guest", current: [] };
  const batch = new Set(currentGuestBatch(history, sinceMessageId).map((e) => e.ref));
  const current = (cited as T[]).filter((e) => batch.has(e.ref));
  return { code: current.length === 0 ? "evidence_not_current" : null, current };
}

/** O trecho está mesmo numa das mensagens citadas, que é do turno atual do hóspede? */
export function quotedInCurrentTurn(
  history: readonly OpsHistoryEntry[],
  sinceMessageId: string | null | undefined,
  evidence: readonly string[],
  quote: string | null | undefined,
): boolean {
  if (!quote?.trim()) return false;
  const { code, current } = currentGuestEvidence(history, evidence, sinceMessageId);
  return !code && current.some((e) => sentenceContaining(e.text, quote) !== null);
}

/** Evidência: ids citados são do hóspede, do turno corrente, e o trecho está literalmente numa delas. */
function checkEvidence(
  input: OpsPolicyInput,
  evidence: readonly string[],
  quote: string | null | undefined,
  /** Barreira de palavras, só na saída (concluída ou prevista); `null` na chegada, que é julgamento da IA. */
  kind: LexicalKind | null,
): { code: OpsRefusalCode | null; messageId: string | null; sentence: string | null } {
  if (!quote || !quote.trim()) return { code: "quote_missing", messageId: null, sentence: null };
  const { code, current } = currentGuestEvidence(input.history, evidence, input.sinceMessageId);
  if (code) return { code, messageId: null, sentence: null };
  for (const e of current) {
    const sentence = sentenceContaining(e.text, quote);
    if (sentence !== null) {
      const doubt = kind && !input.confirmed?.includes(kind) ? lexicalGuard(sentence, kind) : null;
      return { code: doubt, messageId: e.messageId, sentence };
    }
  }
  return { code: "quote_not_in_message", messageId: null, sentence: null };
}

/**
 * Diretriz do titular (07/11/2026): pausa humana, atendente, chamado aberto, problema ou negociação NÃO
 * suspendem os registros nos cards — uma situação não tem a ver com a outra. Só exige o estado da conversa.
 */
function teamOrNegotiationBlock(input: OpsPolicyInput): OpsRefusalCode | null {
  if (!input.conversation) return "state_unavailable";
  return null;
}

export function reservationBlock(input: Pick<OpsPolicyInput, "reservation" | "phase" | "timezone">): OpsRefusalCode | null {
  const r = input.reservation;
  if (!r) return "no_reservation";
  const st = (r.status ?? "").toLowerCase();
  if (
    !st ||
    st.includes("cancel") ||
    st.includes("no_show") ||
    st.includes("noshow") ||
    input.phase === "cancelled" ||
    input.phase === "no_show"
  )
    return "reservation_not_active";
  if (!input.timezone) return "no_timezone";
  return null;
}

/** Dia da entrada no fuso do imóvel, com a madrugada seguinte (até 05:00). Fuso ou data ausente ⇒ `false`. */
export function isEntryDay(now: Date, timezone: string | null, checkinDate: string | null): boolean {
  if (!timezone || !checkinDate) return false;
  const today = localDate(now, timezone);
  const hm = localHm(now, timezone);
  return !!today && !!hm && (today === checkinDate || (isMadrugada(hm) && today === addDaysIso(checkinDate, 1)));
}

/** Hora local (HH:MM) de um instante no fuso dado; `null` se o fuso for inválido. */
export function localHm(instant: Date, timezone: string): string | null {
  try {
    const f = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(instant);
    const g = (t: string) => f.find((p) => p.type === t)?.value ?? "";
    return `${g("hour")}:${g("minute")}`;
  } catch {
    return null;
  }
}

export function cardBlock(card: OpsCardState | null, now: Date): OpsRefusalCode | null {
  if (!card) return null; // sem linha ⇒ pendente
  if (card.status === "done" || card.status === "no_show" || card.doneAt) return "card_done";
  if (card.mutedUntil) {
    const until = Date.parse(card.mutedUntil);
    if (!Number.isFinite(until) || until > now.getTime()) return "card_muted";
  }
  return null;
}

function evaluation(
  action: OpsAction,
  code: OpsRefusalCode | null,
  messageId: string | null,
  card: OpsCardState | null,
  proposed: { date: string | null; time: string | null; madrugada?: boolean } = {
    date: null,
    time: null,
  },
): OpsEvaluation {
  return {
    action,
    outcome: code ? "refused" : "would_apply",
    code,
    evidenceMessageId: messageId,
    proposedDate: proposed.date,
    proposedTime: proposed.time,
    madrugada: proposed.madrugada ?? false,
    cardBefore: card,
  };
}

/** A equipe liberou a entrada antes do horário? Lido pela IA (M7.5.67); com a leitura desligada, vale a detecção anterior. */
export function staffReleasedEntry(input: Pick<OpsPolicyInput, "agreements" | "now"> & { history: ReadonlyArray<{ messageId: string; speaker: string; text: string; at?: string | null }> }): boolean {
  if (input.agreements) return confirmable(input.agreements.entry_time);
  return detectStaffEarlyCheckin(input.history.map((e) => ({ messageId: e.messageId, speaker: e.speaker, text: e.text, at: e.at ?? "" })), { now: input.now }) !== null;
}

function evaluateDone(input: OpsPolicyInput, kind: "checkin" | "checkout"): OpsEvaluation {
  const card = input.cards ? input.cards[kind] : null;
  const m = input.decision.hospitalityMilestone!;
  const ev = checkEvidence(
    input,
    m.evidence,
    input.decision.milestoneQuote,
    kind === "checkin" ? null : "checkout_done",
  );
  let action = (kind === "checkin" ? "checkin_done" : "checkout_done") as OpsAction;
  let proposedDate: string | null = null;
  // Saída antecipada: decidida pela data local antes das demais travas (o registro mostra a ação avaliada).
  const today = input.timezone ? localDate(input.now, input.timezone) : null;
  const r = input.reservation;
  if (kind === "checkout" && today && r?.checkoutDate && today < r.checkoutDate) {
    action = "early_departure";
    proposedDate = today;
  }
  const fail = (code: OpsRefusalCode) =>
    evaluation(action, code, ev.messageId, card, { date: proposedDate, time: null });
  if (ev.code) return fail(ev.code);
  const res = reservationBlock(input);
  if (res) return fail(res);
  if (!input.cards) return fail("state_unavailable");
  if (kind === "checkin") {
    // item 5: só com a estadia em curso (depois do horário oficial de entrada, no fuso do imóvel), salvo
    // entrada antecipada combinada expressamente pela equipe no chat, no próprio dia da entrada.
    if (input.phase !== "in_stay") {
      const early =
        input.phase === "pre_stay" &&
        !!today &&
        today === r?.checkinDate &&
        staffReleasedEntry(input);
      if (!early) return fail("not_in_stay");
    }
  } else if (action === "early_departure") {
    // item 3: estadia em curso, já depois do dia de entrada, e fato consumado explícito no trecho
    if (input.phase !== "in_stay" || !r!.checkinDate || today! < r!.checkinDate)
      return fail("not_in_stay");
    if (!input.confirmed?.includes("checkout_done") && (!ev.sentence || !pastDepartureMarker(ev.sentence)))
      return fail("early_departure_not_certain");
  } else {
    if (!today || !r!.checkoutDate || today !== r!.checkoutDate) return fail("not_checkout_day");
    if (input.phase !== "in_stay" && input.phase !== "post_checkout")
      return fail("not_checkout_day");
  }
  const cb = cardBlock(card, input.now);
  if (cb) return fail(cb);
  // A CONFIRMAÇÃO FINAL DO HÓSPEDE VALE (pedido explícito do titular, 08/11/2026): saída consumada
  // ("já saí", "check out feito") dá baixa na hora, mesmo com horário da equipe ou late checkout no card —
  // esses horários só seguram a baixa AUTOMÁTICA (sem confirmação de ninguém), nunca o fato dito pelo hóspede.
  const team = teamOrNegotiationBlock(input);
  if (team) return fail(team);
  return evaluation(action, null, ev.messageId, card, { date: proposedDate, time: null });
}

/**
 * DIÁRIA DE VÉSPERA (01/12/2026, decisão do titular; GOVERNANCE.md Pilar 4.2). Por convenção, madrugada pertence à
 * noite da data de entrada (02h = madrugada do dia seguinte ao check-in). Mas, quando a mensagem do hóspede foi
 * escrita na véspera ou no próprio dia da entrada ANTES daquele horário, a próxima ocorrência do horário cai no
 * PRÓPRIO dia da entrada (ou antes), horas antes do check-in oficial: é chegar na noite anterior à reserva, o que
 * exige a diária de véspera. Nesse caso a previsão nunca entra no card. Determinístico: data e hora LOCAIS da
 * mensagem de evidência (fuso do imóvel) e o horário previsto. Mensagem escrita antes da véspera é ambígua e segue a
 * convenção; sem instante da mensagem ou sem fuso, também (o resto da política continua valendo).
 */
function arrivesBeforeCheckinDay(input: OpsPolicyInput, messageId: string | null, time: string): boolean {
  const checkinDate = input.reservation?.checkinDate;
  const tz = input.timezone;
  const at = messageId ? input.history.find((e) => e.messageId === messageId)?.at : undefined;
  if (!checkinDate || !tz || !at) return false;
  const instant = new Date(at);
  if (Number.isNaN(instant.getTime())) return false;
  const msgDate = localDate(instant, tz);
  const msgMin = minutes(localHm(instant, tz));
  const etaMin = minutes(time);
  if (!msgDate || msgMin === null || etaMin === null) return false;
  const eve = addDaysIso(checkinDate, -1);
  if (!eve || msgDate < eve) return false;
  const nextOccurrence = msgMin < etaMin ? msgDate : addDaysIso(msgDate, 1);
  if (!nextOccurrence || nextOccurrence > checkinDate) return false;
  const start = minutes(input.property?.checkinTime ?? null);
  return start === null || etaMin < start;
}

/** Dados da previsão já conferida na fala do hóspede. */
export type StayEta = Pick<GuestEta, "card" | "date" | "time">;

/** Madrugada (item 1): chegada 00:00 a 05:00 é da noite da data de entrada, mesmo que a leitura use a data civil seguinte. */
function proposedEta(input: OpsPolicyInput, eta: StayEta): { date: string; time: string; madrugada: boolean } {
  const checkinDate = input.reservation?.checkinDate;
  const madrugada = eta.card === "checkin" && isMadrugada(eta.time);
  const date = madrugada && checkinDate && eta.date === addDaysIso(checkinDate, 1) ? checkinDate : eta.date;
  return { date, time: eta.time, madrugada };
}

function evaluateEta(input: OpsPolicyInput, eta: GuestEta): OpsEvaluation {
  const action: OpsAction = eta.card === "checkin" ? "eta_checkin" : "eta_checkout";
  const ev = checkEvidence(input, eta.evidence, eta.quote, eta.card === "checkin" ? null : "eta_checkout");
  const fail = (code: OpsRefusalCode) =>
    evaluation(action, code, ev.messageId, input.cards ? input.cards[eta.card] : null, proposedEta(input, eta));
  if (ev.code) return fail(ev.code);
  if (!timeAppearsInQuote(eta.quote, eta.time) && !input.confirmed?.includes(eta.card === "checkin" ? "eta_checkin" : "eta_checkout"))
    return fail("time_not_in_quote");
  return evaluateEtaOnStay(input, eta, ev.messageId);
}

/**
 * A previsão contra a ESTADIA (reserva, datas, prazo, card, limites do imóvel). Parte única do turno e da releitura
 * feita quando a reserva é ligada depois da fala (M7.5.84): quem chama já conferiu a fala.
 */
export function evaluateEtaOnStay(input: OpsPolicyInput, eta: StayEta, messageId: string | null): OpsEvaluation {
  const action: OpsAction = eta.card === "checkin" ? "eta_checkin" : "eta_checkout";
  const card = input.cards ? input.cards[eta.card] : null;
  const r = input.reservation;
  const proposed = proposedEta(input, eta);
  const { date: cardDate, madrugada } = proposed;
  const fail = (code: OpsRefusalCode) => evaluation(action, code, messageId, card, proposed);
  if (madrugada && arrivesBeforeCheckinDay(input, messageId, eta.time)) return fail("eta_madrugada_before_checkin");
  const res = reservationBlock(input);
  if (res) return fail(res);
  if (!input.cards || !input.property) return fail("state_unavailable");
  const expectedDate = eta.card === "checkin" ? r!.checkinDate : r!.checkoutDate;
  if (!expectedDate || cardDate !== expectedDate) return fail("eta_date_mismatch");
  // a previsão só vale até o próprio instante previsto (na madrugada, a data civil é a do dia seguinte)
  const civilDate = madrugada ? addDaysIso(cardDate, 1) : cardDate;
  const today = localDate(input.now, input.timezone!);
  if (!today || !civilDate || today > civilDate) return fail("eta_phase_mismatch");
  if (input.phase !== "pre_stay" && input.phase !== "in_stay") return fail("eta_phase_mismatch");
  const cb = cardBlock(card, input.now);
  if (cb) return fail(cb);
  // a informação mais recente vale, seja da equipe, do guia ou da IA (diretriz 07/11/2026)
  const p = input.property;
  const inBounds =
    eta.card === "checkin"
      ? withinBounds(eta.time, p.checkinTime, p.checkinTimeMax)
      : withinBounds(eta.time, p.checkoutTimeMin, p.checkoutTime);
  if (!inBounds) return fail("eta_out_of_bounds");
  const team = teamOrNegotiationBlock(input);
  if (team) return fail(team);
  return evaluation(action, null, messageId, card, proposed);
}

/**
 * Late checkout concedido pela equipe no chat. `null` = nada a avaliar (sem concessão candidata, ou o card já
 * reflete essa concessão, ou a equipe ajustou o card depois da mensagem).
 */
function evaluateLateCheckout(input: OpsPolicyInput): OpsEvaluation | null {
  // M7.5.67: com a leitura pela IA ligada, o combinado chega ao card na hora da fala, por `staff-agreement-card`
  if (input.agreements) return null;
  const official = input.property?.checkoutTime ?? null;
  const entries = input.history.map((e) => ({
    messageId: e.messageId,
    speaker: e.speaker,
    text: e.text,
    at: e.at ?? "",
  }));
  const cand = detectStaffLateCheckout(entries, { officialCheckout: official, now: input.now });
  if (!cand) return null;
  const card = input.cards ? input.cards.checkout : null;
  if (cand.status === "granted" && card?.lateCheckoutTime === cand.time) return null;
  const decidedAt = card?.lateCheckoutApprovedAt ? Date.parse(card.lateCheckoutApprovedAt) : NaN;
  if (Number.isFinite(decidedAt) && decidedAt >= Date.parse(cand.at)) return null;
  const r = input.reservation;
  const proposed = { date: r?.checkoutDate ?? null, time: cand.time };
  const fail = (code: OpsRefusalCode) =>
    evaluation("late_checkout", code, cand.messageId, card, proposed);
  if (cand.status === "refused") return fail(cand.code);
  const res = reservationBlock(input);
  if (res) return fail(res);
  if (!input.cards) return fail("state_unavailable");
  const today = localDate(input.now, input.timezone!);
  if (!today || !r!.checkoutDate || today > r!.checkoutDate) return fail("not_checkout_window");
  if (input.phase !== "pre_stay" && input.phase !== "in_stay" && input.phase !== "post_checkout")
    return fail("not_checkout_window");
  if (card && (card.status === "done" || card.status === "no_show" || card.doneAt))
    return fail("card_done");
  return evaluation("late_checkout", null, cand.messageId, card, proposed);
}

/** Avalia os sinais operacionais da decisão (v5) e a concessão de late checkout da equipe. */
export function evaluateOpsSignals(input: OpsPolicyInput): OpsEvaluation[] {
  const out: OpsEvaluation[] = [];
  const m = input.decision.hospitalityMilestone;
  if (m) out.push(evaluateDone(input, m.kind === "checkin_confirmed" ? "checkin" : "checkout"));
  for (const eta of input.decision.guestEtas ?? []) out.push(evaluateEta(input, eta));
  const late = evaluateLateCheckout(input);
  if (late) out.push(late);
  return out;
}

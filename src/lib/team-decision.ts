/**
 * M7.5.54, etapa 2 (26/12/2026, titular): em horário e valor a equipe SEMPRE decide, por pergunta objetiva com botões, e a
 * IA segue conduzindo. Parte PURA: o que a IA pode propor, os rótulos (o código os escreve quando há horário), o que uma
 * opção tocada autoriza, e quando a equipe é lembrada e o hóspede recebe um retorno.
 */
import { localDate } from "@/lib/guest-ai/calendar-occupancy";
import { parseHm, wallClockStatus, wallClockToInstant } from "@/lib/guest-ai/policy/wall-clock";
import type { DecisionIntent, DecisionKind, DecisionOption, DecisionVariant } from "@/lib/guest-ai-decision";

export const TEAM_SUBJECTS = ["entry_time", "exit_time", "commercial", "reservation", "property_fact", "other"] as const;
export type TeamSubject = (typeof TEAM_SUBJECTS)[number];
export const TEAM_EFFECTS = ["grant", "grant_with_charge", "deny", "inform"] as const;
export type TeamEffect = (typeof TEAM_EFFECTS)[number];

export interface TeamDecisionOption {
  effect: TeamEffect;
  text: string | null;
  time: string | null;
  inMinutes: number | null;
}
/** O que a IA declara. `options: null` = opções recusadas: valem os botões fixos do assunto, quando existem. */
export interface TeamDecisionSignal {
  subject: TeamSubject;
  question: string | null;
  options: TeamDecisionOption[] | null;
  /** M7.5.87: o que mais a equipe precisa resolver neste turno e que os botões não respondem. Ausente = nada. */
  rest?: string;
}

export const TEAM_REST_MAX_CHARS = 300;
export const TEAM_QUESTION_MAX_CHARS = 160;
export const TEAM_OPTION_MAX_CHARS = 40;
export const TEAM_MINUTES = { min: 5, max: 720 } as const;

export const SUBJECT_KIND: Readonly<Record<TeamSubject, DecisionKind>> = Object.freeze({
  entry_time: "early_checkin",
  exit_time: "late_checkout",
  property_fact: "fact_confirmation",
  commercial: "commercial_exception",
  reservation: "general_decision",
  other: "general_decision",
});

/** O que fica gravado em cada botão: escrito pelo SERVIDOR, nunca pela IA nem por quem toca. */
export interface DecisionMeta {
  subject: TeamSubject;
  reservation_id: string | null;
  /** Pergunta da IA, sem os fatos que o código acrescentou: é a única parte que pode voltar à conversa do hóspede. */
  ask: string | null;
  /** Horário que o hóspede escreveu, quando é um só. */
  asked_time: string | null;
  /** Preparo do imóvel no momento do pedido. */
  situation: string | null;
  /** M7.5.67: cartão que só registra um horário já combinado no chat: a fala de origem e o estado do card quando ele abriu. `confirmed`: a IA já confirma o horário; falso quando a fala pode ser programada. */
  registers?: { message_id: string; card_version: string; confirmed: boolean; /** A equipe voltou atrás no chat: o toque desfaz o registro. */ undo?: boolean };
}

const isTimeSubject = (s: TeamSubject): s is "entry_time" | "exit_time" => s === "entry_time" || s === "exit_time";
const grants = (e: TeamEffect) => e === "grant" || e === "grant_with_charge";
const clean = (v: unknown): string => (typeof v === "string" ? v.replace(/\*\*/g, "").replace(/\s+/g, " ").trim() : "");
/** Valor em dinheiro ou percentual: quem trata de valor é a equipe, e a IA nunca o escreve. */
const MONEY = /[$€£%]|\b\d+(?:[.,]\d+)?\s*(?:reais|real|d[oó]lar(?:es)?|euros?|brl|usd|eur)\b/i;

function parseOption(v: unknown, subject: TeamSubject): TeamDecisionOption | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (Object.keys(o).some((k) => !["effect", "text", "time", "inMinutes"].includes(k))) return null;
  const effect = TEAM_EFFECTS.find((e) => e === o["effect"]);
  if (!effect) return null;
  const time = o["time"] ?? null;
  const inMinutes = o["inMinutes"] ?? null;
  if (isTimeSubject(subject) && grants(effect)) {
    if ((time === null) === (inMinutes === null)) return null;
    if (time !== null && (typeof time !== "string" || !/^\d{2}:\d{2}$/.test(time) || !parseHm(time))) return null;
    if (inMinutes !== null && !(Number.isInteger(inMinutes) && Number(inMinutes) >= TEAM_MINUTES.min && Number(inMinutes) <= TEAM_MINUTES.max)) return null;
    return { effect, text: null, time: time as string | null, inMinutes: inMinutes as number | null };
  }
  if (time !== null || inMinutes !== null) return null;
  // datas, hóspedes e cancelamento têm regra fixa (GOVERNANCE.md 4.5): daqui não sai concessão
  if (subject === "reservation" && grants(effect)) return null;
  const text = clean(o["text"]);
  // horário, só no campo próprio, que o código confere
  if (!text || text.length > TEAM_OPTION_MAX_CHARS || MONEY.test(text) || ((isTimeSubject(subject) || subject === "commercial") && /\d/.test(text))) return null;
  return { effect, text, time: null, inMinutes: null };
}

/** `null` = nada a perguntar. Assunto válido com pergunta ou opções ruins ⇒ só essa parte cai. */
export function parseTeamDecision(v: unknown): TeamDecisionSignal | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (Object.keys(o).some((k) => !["subject", "question", "options", "rest"].includes(k))) return null;
  const subject = TEAM_SUBJECTS.find((s) => s === o["subject"]);
  if (!subject) return null;
  const q = clean(o["question"]);
  const question = q.length < 8 || q.length > TEAM_QUESTION_MAX_CHARS || MONEY.test(q) ? null : q;
  const raw = Array.isArray(o["options"]) && o["options"].length >= 2 && o["options"].length <= 3 ? o["options"] : [];
  const parsed = raw.map((x) => parseOption(x, subject));
  const options = parsed.length && parsed.every((x): x is TeamDecisionOption => x !== null) ? parsed : null;
  const labels = options?.map((x) => optionLabel(x).toLowerCase()) ?? [];
  const rest = clean(o["rest"]);
  return { subject, question, options: new Set(labels).size === labels.length ? options : null, ...(rest.length >= 8 ? { rest: rest.slice(0, TEAM_REST_MAX_CHARS) } : {}) };
}

const hour = (hhmm: string) => `${Number(hhmm.slice(0, 2))}h${hhmm.slice(3) === "00" ? "" : hhmm.slice(3)}`;
function optionLabel(o: TeamDecisionOption): string {
  if (!o.time && !o.inMinutes) return o.text ?? "";
  const when = o.time ? `às ${hour(o.time)}` : `em ${o.inMinutes} min`;
  return o.effect === "grant" ? `Liberar ${when}` : `${when[0]!.toUpperCase()}${when.slice(1)} com cobrança`;
}

/** Dia, horário oficial e fuso do que se pede: a entrada (ou a saída) desta reserva neste imóvel. */
export interface StayMoment {
  subject: "entry_time" | "exit_time";
  day: string | null;
  officialTime: string | null;
  timezone: string | null;
}
export function officialInstant(m: StayMoment): Date | null {
  return wallClockStatus(m.day, m.officialTime, m.timezone) === "invalid" ? null : wallClockToInstant(m.day, m.officialTime, m.timezone, "earlier");
}

const FIVE_MIN = 5 * 60_000;
/**
 * O horário que uma opção libera, contado do instante do toque. Minutos sobem para o múltiplo de 5. `null` = não libera
 * nada: outro dia, fora do oficial na direção errada, já passou, ou dado que falta.
 */
export function grantedTime(o: { time?: string | null; inMinutes?: number | null }, m: StayMoment, decidedAt: string): { time: string; at: Date } | null {
  const official = officialInstant(m);
  const decided = Date.parse(decidedAt);
  if (!official || !Number.isFinite(decided)) return null;
  let at: Date | null;
  if (o.time) {
    if (wallClockStatus(m.day, o.time, m.timezone) !== "valid") return null;
    at = wallClockToInstant(m.day, o.time, m.timezone, "earlier");
    // na entrada, "às 13h" tocado às 13h05 ainda vale; na saída, um horário que já passou não estende nada
    if (at && m.subject === "exit_time" && at.getTime() <= decided) return null;
  } else if (o.inMinutes) at = new Date(Math.ceil((decided + o.inMinutes * 60_000) / FIVE_MIN) * FIVE_MIN);
  else return null;
  if (!at || localDate(at.toISOString(), m.timezone) !== m.day) return null;
  const extends_ = m.subject === "entry_time" ? at < official : at > official;
  if (!extends_) return null;
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: m.timezone!, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
  return { time, at };
}

const INTENT: Readonly<Record<TeamEffect, DecisionIntent>> = { grant: "approve", grant_with_charge: "charge", deny: "decline", inform: "decline" };
const DENY_LABEL: Readonly<Partial<Record<TeamSubject, string>>> = { entry_time: "Manter o Horário Oficial", exit_time: "Manter o Horário Oficial" };

/**
 * Botões da pergunta da IA. Opção de horário que não libera nada cai; a equipe sempre pode negar o que se pede a ela.
 * `null` = as opções não servem.
 */
export function buildTeamOptions(s: TeamDecisionSignal, meta: DecisionMeta, ctx: { moment: StayMoment | null; nowIso: string; conflict: boolean }): DecisionOption[] | null {
  if (!s.options) return null;
  let list = s.options.filter((o) => !(o.time || o.inMinutes) || (ctx.moment !== null && grantedTime(o, ctx.moment, ctx.nowIso) !== null));
  if (isTimeSubject(s.subject) && !list.some((o) => grants(o.effect))) return null;
  if (list.some((o) => grants(o.effect)) && !list.some((o) => o.effect === "deny"))
    list = [...list.slice(0, 2), { effect: "deny", text: DENY_LABEL[s.subject] ?? "Não Desta Vez", time: null, inMinutes: null }];
  if (list.length < 2) return null;
  // o destaque é o que mais protege o anfitrião: negar com conflito no dia, cobrar quando a cobrança está à mesa
  const highlight = ctx.conflict ? "deny" : "grant_with_charge";
  const first = list.findIndex((o) => o.effect === highlight);
  const out = list.map((o, i): DecisionOption => {
    const variant: DecisionVariant = i === first ? "primary" : "secondary";
    return {
      id: `opt${i + 1}`,
      label: optionLabel(o),
      variant,
      // resposta sobre o imóvel é um fato confirmado; nos demais assuntos, informar não concede nada
      ai_intent: s.subject === "property_fact" ? "approve" : INTENT[o.effect],
      effect: o.effect,
      ...(o.time ? { time: o.time } : {}),
      ...(o.inMinutes ? { inMinutes: o.inMinutes } : {}),
      meta,
    };
  });
  out.push({ id: "assume", label: "Eu Assumo a Conversa", variant: "assume", ai_intent: "assume", meta });
  return out;
}

/** Botões fixos do assunto com o mesmo registro do servidor. */
export function withMeta(options: readonly DecisionOption[], meta: DecisionMeta): DecisionOption[] {
  const effect = (o: DecisionOption): TeamEffect | null =>
    o.ai_intent === "approve" ? "grant" : o.ai_intent === "charge" ? "grant_with_charge" : o.id === "guide" ? "inform" : o.ai_intent === "decline" ? "deny" : null;
  return options.map((o) => ({ ...o, ...(effect(o) ? { effect: effect(o)! } : {}), meta }));
}

/** Registro do servidor de um cartão; `null` = cartão anterior a esta etapa (nada dele autoriza horário). */
export function metaOf(options: readonly DecisionOption[] | null | undefined): DecisionMeta | null {
  const m = options?.find((o) => o.meta)?.meta;
  return m && TEAM_SUBJECTS.includes(m.subject) ? m : null;
}

export type PendingRelation = "same" | "changed" | "other";
/**
 * O pedido novo diante do que já está pendente. Sem mudança, o cartão fica; mudou, o antigo sai; outro assunto nunca o
 * sobrescreve. `related` é a leitura da própria IA de que a mensagem trata do assunto pendente.
 */
export function relateToPending(
  pending: { kind: DecisionKind; meta: DecisionMeta | null },
  next: { kind: DecisionKind; meta: DecisionMeta; related: boolean },
): PendingRelation {
  if (pending.kind !== next.kind) return "other";
  const a = pending.meta;
  const b = next.meta;
  if (!a) return "same";
  if (a.reservation_id !== b.reservation_id) return "changed";
  if (a.subject !== b.subject) return "other";
  if (isTimeSubject(b.subject))
    return (b.asked_time !== null && a.asked_time !== b.asked_time) || (b.situation !== null && a.situation !== b.situation) ? "changed" : "same";
  if (a.ask !== null && a.ask === b.ask) return "same";
  if (!next.related) return "other";
  return b.ask ? "changed" : "same";
}

// ─────────────────────── Lembretes e retorno ───────────────────────

const MIN = 60_000;
const HOUR = 60 * MIN;
export const REMIND_AT_MS = { first: 10 * MIN, second: 30 * MIN } as const;
export const RETURN = { beforeLimitMs: 30 * MIN, minAfterOpenMs: 20 * MIN, lastCallMs: 10 * MIN, withoutTimeMs: 2 * HOUR, graceMs: HOUR, urgentMs: 12 * HOUR, quietFrom: 22, quietUntil: 8 } as const;
/** Sem reserva não há saída que encerre o assunto. */
export const VALID_WITHOUT_STAY_MS = 48 * HOUR;

const hourIn = (ms: number, tz: string): number => Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(new Date(ms)));
const isQuiet = (ms: number, tz: string): boolean => {
  const h = hourIn(ms, tz);
  return h >= RETURN.quietFrom || h < RETURN.quietUntil;
};
/** Empurra para as 8h do imóvel o que cairia entre 22h e 8h. */
function awake(ms: number, tz: string | null): number {
  if (!tz) return ms;
  if (!isQuiet(ms, tz)) return ms;
  let t = Math.ceil(ms / (15 * MIN)) * 15 * MIN;
  while (isQuiet(t, tz)) t += 15 * MIN;
  return t;
}

export interface CardTiming {
  returnAtMs: number;
  validUntilMs: number;
  /** O horário em jogo estava a mais de 12 h quando o hóspede pediu: os lembretes esperam a manhã. */
  notUrgent: boolean;
}
/**
 * Quando a estadia acaba, para um cartão não durar para sempre: a saída oficial; sem o horário, o fim do dia da saída no
 * fuso do imóvel; sem fuso, 24 h depois do fim dessa data em UTC, quando ela já acabou em qualquer lugar. `null` = sem data.
 */
export function stayEndsAt(exit: Omit<StayMoment, "subject">): number | null {
  const official = officialInstant({ subject: "exit_time", ...exit });
  if (official) return official.getTime();
  const day = exit.day ? Date.parse(`${exit.day}T00:00:00Z`) : NaN;
  if (!Number.isFinite(day)) return null;
  const next = new Date(day + 24 * HOUR).toISOString().slice(0, 10);
  return (exit.timezone ? wallClockToInstant(next, "00:00", exit.timezone, "earlier")?.getTime() : null) ?? day + 48 * HOUR;
}
/**
 * Quando voltar ao hóspede sem resposta da equipe e até quando o cartão vale.
 * Todo assunto: em até 2 h, de dia. Com horário, antes disso se o limite (o oficial ou o que ele pediu) chegar primeiro:
 * 30 min antes dele, com 20 min de folga para a equipe, e nunca depois dele. Vale até o horário oficial; nos demais
 * assuntos, ou sem horário oficial no cadastro, até o fim da estadia (`stayEndsAt`), ou 48 h quando não há essa data.
 */
export function returnTiming(i: {
  openedAtMs: number;
  moment: StayMoment | null;
  askedTime: string | null;
  /** `stayEndsAt` da reserva; `null` = sem reserva ou sem data de saída. */
  stayEndsAtMs: number | null;
  timezone: string | null;
}): CardTiming {
  const soon = awake(i.openedAtMs + RETURN.withoutTimeMs, i.timezone);
  const official = i.moment ? (officialInstant(i.moment)?.getTime() ?? null) : null;
  if (i.moment && official !== null) {
    const asked = i.moment.subject === "entry_time" && i.askedTime ? (wallClockToInstant(i.moment.day, i.askedTime, i.moment.timezone, "earlier")?.getTime() ?? null) : null;
    // o que ele pediu "para agora" não dá tempo de nada: o limite passa a ser o oficial
    const limit = asked !== null && asked > i.openedAtMs + RETURN.lastCallMs ? Math.min(official, asked) : official;
    const at = Math.min(Math.max(limit - RETURN.beforeLimitMs, i.openedAtMs + RETURN.minAfterOpenMs), limit - RETURN.lastCallMs);
    return { returnAtMs: Math.max(Math.min(at, soon), i.openedAtMs), validUntilMs: official, notUrgent: limit - i.openedAtMs > RETURN.urgentMs };
  }
  const validUntilMs = i.stayEndsAtMs ?? i.openedAtMs + VALID_WITHOUT_STAY_MS;
  return { returnAtMs: Math.max(Math.min(soon, validUntilMs - RETURN.lastCallMs), i.openedAtMs), validUntilMs, notUrgent: false };
}

/** Manhã do imóvel em que a equipe é lembrada de um cartão de dias anteriores; `null` = fora da manhã ou sem fuso. */
export function reminderMorning(nowMs: number, tz: string | null): string | null {
  if (!tz) return null;
  const h = hourIn(nowMs, tz);
  return h >= RETURN.quietUntil && h < 12 ? localDate(new Date(nowMs).toISOString(), tz) : null;
}

export type FollowUpStage = "remind_1" | "remind_2" | "return" | "remind_daily";
/** O próximo passo de um cartão sem toque. O retorno vem antes da expiração: quem esperou não fica sem resposta. */
export function nextFollowUp(i: {
  openedAtMs: number;
  nowMs: number;
  timing: CardTiming;
  timezone: string | null;
  done: ReadonlySet<FollowUpStage>;
  /** Último lembrete à equipe. */
  lastReminderMs: number | null;
}): FollowUpStage | "expire" | null {
  const { returnAtMs, validUntilMs, notUrgent } = i.timing;
  const late = i.nowMs - validUntilMs;
  if (i.nowMs >= returnAtMs && late < RETURN.graceMs && !i.done.has("return")) return "return";
  if (late >= 0) return "expire";
  if (notUrgent && i.timezone && isQuiet(i.nowMs, i.timezone)) return null;
  const age = i.nowMs - i.openedAtMs;
  if (age >= REMIND_AT_MS.second) {
    if (!i.done.has("remind_2")) return "remind_2";
    // dias depois: um lembrete por manhã, enquanto ninguém responde
    const morning = reminderMorning(i.nowMs, i.timezone);
    const since = Math.max(i.openedAtMs, i.lastReminderMs ?? 0);
    return morning && localDate(new Date(since).toISOString(), i.timezone) !== morning ? "remind_daily" : null;
  }
  return age >= REMIND_AT_MS.first && !i.done.has("remind_1") ? "remind_1" : null;
}

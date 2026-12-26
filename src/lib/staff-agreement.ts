/**
 * M7.5.67 (26/12/2026, titular): o horário que a equipe combina no chat é ENTENDIDO pela IA e CONFERIDO por fato. Parte pura.
 *
 * A IA diz o que a fala da equipe fez com o horário da entrada ou da saída. O código confere o que é fato: o trecho existe na
 * mensagem, o horário está escrito nela, o dia, o horário oficial e a reserva. A fala mais recente sobre o assunto é a que
 * vale. Nada daqui libera senha nem muda valor.
 */
import { localDate } from "@/lib/guest-ai/calendar-occupancy";
import { normalizeText, quotesClockTime, timeAppearsInQuote } from "@/lib/guest-ai/ops/lexical";
import { timesIn } from "@/lib/guest-ai/ops/late-checkout";
import { parseHm, wallClockStatus, wallClockToInstant } from "@/lib/guest-ai/policy/wall-clock";
import { officialInstant, type StayMoment } from "@/lib/team-decision";

export const STAFF_AGREEMENT_ENV = "GUEST_AI_STAFF_AGREEMENT";
/** Nasce desligada: só o valor `on` liga. */
export const staffAgreementEnabled = (
  env: Record<string, string | undefined> = process.env,
): boolean => env[STAFF_AGREEMENT_ENV] === "on";

export type AgreementSubject = "entry_time" | "exit_time";
export const AGREEMENT_VERDICTS = [
  "granted",
  "refused",
  "conditional",
  "with_charge",
  "doubt",
] as const;
export type AgreementVerdict = (typeof AGREEMENT_VERDICTS)[number];

/** O que a IA leu na fala da equipe sobre um dos dois horários. */
export interface AgreementReading {
  subject: AgreementSubject;
  verdict: AgreementVerdict;
  time: string | null;
  /** Liberado agora, sem horário escrito. */
  now: boolean;
  quote: string;
}

/** `null` = fora do formato: a fala fica sem leitura. Lista vazia = a fala não trata de nenhum dos dois horários. */
export function parseAgreements(raw: unknown): AgreementReading[] | null {
  const list =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>)["agreements"] : null;
  if (!Array.isArray(list) || list.length > 2) return null;
  const out: AgreementReading[] = [];
  for (const v of list) {
    if (!v || typeof v !== "object") return null;
    const o = v as Record<string, unknown>;
    const subject =
      o["about"] === "entry" ? "entry_time" : o["about"] === "exit" ? "exit_time" : null;
    const verdict = AGREEMENT_VERDICTS.find((x) => x === o["verdict"]);
    const time = o["time"] ?? null;
    const quote = o["quote"];
    if (!subject || !verdict || typeof quote !== "string" || out.some((x) => x.subject === subject))
      return null;
    if (
      time !== null &&
      (typeof time !== "string" || !/^\d{2}:\d{2}$/.test(time) || !parseHm(time))
    )
      return null;
    out.push({ subject, verdict, time, now: o["now"] === true, quote });
  }
  return out;
}

/** Leitura validada, como fica registrada: só códigos e horário, nunca o texto. `code: null` = concessão conferida. */
export interface AgreementItem {
  subject: AgreementSubject;
  verdict: AgreementVerdict;
  code: string | null;
  time: string | null;
  now: boolean;
  /** Horário por extenso, que o código não consegue conferir, sem uma segunda leitura independente que dê o mesmo. */
  worded: boolean;
}

export interface AgreementFacts {
  text: string;
  messageAt: string;
  reservationActive: boolean;
  moments: Readonly<Record<AgreementSubject, StayMoment>>;
}

/** O horário está escrito no trecho? `worded` = por extenso ("ao meio-dia"): existe, mas a conversão é da IA. */
function timeWritten(quote: string, time: string): boolean | "worded" {
  const written = timesIn(normalizeText(quote));
  const [h, m] = parseHm(time)!;
  // "às 2h da tarde" está escrito 2h e quer dizer 14h
  if (written.length)
    return (
      written.includes(time) ||
      (h > 12 &&
        written.includes(`${String(h - 12).padStart(2, "0")}:${String(m).padStart(2, "0")}`))
    );
  if (!quotesClockTime(quote)) return false;
  // com algarismo, ele tem de ser o da hora
  return /\d/.test(quote) ? m === 0 && timeAppearsInQuote(quote, time) : "worded";
}

const hm = (at: Date, timezone: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(at);

export function judgeAgreement(a: AgreementReading, f: AgreementFacts): AgreementItem {
  const item = (
    code: string | null,
    time: string | null = null,
    worded = false,
  ): AgreementItem => ({
    subject: a.subject,
    verdict: a.verdict,
    code,
    time,
    now: a.now,
    worded,
  });
  if (a.verdict !== "granted") return item(a.verdict);
  const quote = normalizeText(a.quote);
  if (quote.length < 3 || !normalizeText(f.text).includes(quote))
    return item("quote_not_in_message");
  if (!f.reservationActive) return item("reservation_not_active");
  const moment = f.moments[a.subject];
  const official = officialInstant(moment);
  const said = new Date(f.messageAt);
  if (!official || Number.isNaN(said.getTime())) return item("official_time_invalid");
  if (a.time === null) {
    // "pode vir, está liberado": vale da hora da mensagem em diante, só na entrada e só no dia dela
    if (!a.now) return item("time_missing");
    if (a.subject !== "entry_time" || localDate(f.messageAt, moment.timezone) !== moment.day)
      return item("now_not_applicable");
    return said < official ? item(null, hm(said, moment.timezone!)) : item("not_beyond_official");
  }
  const written = timeWritten(a.quote, a.time);
  if (!written) return item("time_not_written");
  if (wallClockStatus(moment.day, a.time, moment.timezone) !== "valid")
    return item("time_not_written");
  const at = wallClockToInstant(moment.day, a.time, moment.timezone, "earlier")!;
  if (a.subject === "entry_time" ? at >= official : at <= official)
    return item("not_beyond_official");
  if (a.subject === "exit_time" && at <= said) return item("already_past");
  return item(null, a.time, written === "worded");
}

/** A palavra mais recente da equipe sobre um horário desta reserva, já conferida contra o que existe no chat. */
export interface StaffAgreement extends AgreementItem {
  messageId: string;
  messageAt: string;
  /** Texto idêntico em outra reserva: pode ser mensagem programada, e a IA não confirma sozinha. */
  templated: boolean;
  /** A mensagem diz quem da equipe escreveu. */
  authorId: string | null;
}
export type StaffAgreements = Readonly<Record<AgreementSubject, StaffAgreement | null>>;
export const NO_AGREEMENTS: StaffAgreements = Object.freeze({ entry_time: null, exit_time: null });

/** Falta alguém da equipe dizer se foi isso mesmo: a IA não confirma e a pergunta vai no cartão. */
export const needsTeam = (a: StaffAgreement): boolean => a.templated || a.worded;

/** Combinado que a IA pode confirmar ao hóspede. */
export const confirmable = (
  a: StaffAgreement | null | undefined,
): a is StaffAgreement & { time: string } =>
  !!a && a.code === null && a.time !== null && !needsTeam(a);

export interface AgreementMessage {
  id: string;
  created_at: string;
  sender_user_id: string | null;
  /** Impressão do texto atual da mensagem. */
  textHash: string;
}
export interface AgreementRead {
  messageId: string;
  reservationId: string | null;
  textHash: string;
  templated: boolean;
  items: AgreementItem[];
}

/**
 * Da fala mais nova para a mais antiga. Fala sem leitura, ou editada depois de lida, encerra a busca: ela pode ter mudado o
 * que vinha antes, e sem saber nada se confirma.
 */
export function latestAgreements(
  messages: readonly AgreementMessage[],
  reads: readonly AgreementRead[],
  reservationId: string,
): StaffAgreements {
  const byMessage = new Map(reads.map((r) => [r.messageId, r]));
  const out: Record<AgreementSubject, StaffAgreement | null> = {
    entry_time: null,
    exit_time: null,
  };
  const newest = [...messages].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  for (const m of newest) {
    const r = byMessage.get(m.id);
    if (!r || r.textHash !== m.textHash || r.reservationId !== reservationId) break;
    for (const i of r.items)
      out[i.subject] ??= {
        ...i,
        messageId: m.id,
        messageAt: m.created_at,
        templated: r.templated,
        authorId: m.sender_user_id,
      };
    if (out.entry_time && out.exit_time) break;
  }
  return out;
}

/** Leitura gravada em `ai_system_events.metadata`; qualquer coisa fora do formato conta como não lida. */
export function readFromEvent(messageId: string, metadata: unknown): AgreementRead | null {
  const m = metadata as Record<string, unknown> | null;
  if (!m || typeof m["text_hash"] !== "string" || !Array.isArray(m["items"])) return null;
  const items: AgreementItem[] = [];
  for (const v of m["items"] as Array<Record<string, unknown>>) {
    const verdict = AGREEMENT_VERDICTS.find((x) => x === v?.["verdict"]);
    const subject = v?.["subject"];
    if (!verdict || (subject !== "entry_time" && subject !== "exit_time")) return null;
    const time = typeof v["time"] === "string" && parseHm(v["time"]) ? v["time"] : null;
    const code =
      typeof v["code"] === "string" ? v["code"] : v["code"] === null && time ? null : "malformed";
    items.push({
      subject,
      verdict,
      code,
      time,
      now: v["now"] === true,
      worded: v["worded"] !== false,
    });
  }
  return {
    messageId,
    reservationId: typeof m["reservation_id"] === "string" ? m["reservation_id"] : null,
    textHash: m["text_hash"],
    templated: m["templated"] !== false,
    items,
  };
}

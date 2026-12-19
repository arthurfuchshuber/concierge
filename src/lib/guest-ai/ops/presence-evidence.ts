/**
 * M7.5.13 · GUEST-MATERIAL-ARRIVAL-EVIDENCE — evidência de presença no imóvel (puro: sem banco, rede nem relógio).
 *
 * Ao lado do caminho literal do check-in (o hóspede afirma "entrei", com trecho citado e trava léxica), a IA pode
 * declarar que o hóspede JÁ ESTÁ dentro do imóvel por outra via: relato de uso de algo que só existe lá dentro ou
 * relato de problema com um aparelho que só se vê lá dentro. QUEM INTERPRETA É A IA (leitor `presence-reader`); este
 * módulo só VALIDA o contrato e as travas objetivas. Nenhuma lista de palavras decide se alguém entrou.
 *
 * FOTO: `interior_photo` é apenas o REGISTRO de que há uma imagem do hóspede no contexto. O conteúdo da imagem NÃO é
 * lido (nem pelo leitor nem por este módulo), então a foto fica na auditoria (`counted=false`, código
 * `presence_photo_not_verified`) e NUNCA conta para a suficiência, nem sozinha nem somada a outro item. Leitura
 * visual real é etapa própria (privacidade, custo, tamanho e falha).
 *
 * Este caminho é só OBSERVAÇÃO (modo sombra, autorização do titular de 19/12/2026): `evaluatePresence` diz o que
 * teria acontecido e qual trava recusou; nada é escrito em card. A trava léxica do caminho literal NÃO é herdada
 * aqui (relato de problema com o chuveiro é prova de presença, não negação) e continua valendo no caminho literal.
 * Fail-closed: contrato ausente, enum inválido ou id desconhecido ⇒ recusa.
 */
import type { StayPhase } from "../types";
import { detectStaffEarlyCheckin } from "./early-checkin";
import { cardBlock, localDate, reservationBlock, type OpsHistoryEntry } from "./policy";
import type { OpsCardState, OpsConversationState, OpsRefusalCode, OpsReservationState } from "./contracts";

export const PRESENCE_CONTRACT_VERSION = "presence.1";
export const PRESENCE_POLICY_VERSION = "presence-policy.1";

export const PRESENCE_KINDS = ["use_report", "interior_photo", "in_property_problem"] as const;
export type PresenceKind = (typeof PRESENCE_KINDS)[number];
export const PRESENCE_TEMPORALS = ["past_or_present_fact", "future_or_plan", "question", "hypothetical"] as const;
export type PresenceTemporal = (typeof PRESENCE_TEMPORALS)[number];
export const PRESENCE_CONFIDENCES = ["high", "medium", "low"] as const;
export type PresenceConfidence = (typeof PRESENCE_CONFIDENCES)[number];
export const PRESENCE_PROVENANCES = [
  "first_person_experience",
  "direct_observation",
  "reported_by_other",
  "general_reference",
] as const;
export type PresenceProvenance = (typeof PRESENCE_PROVENANCES)[number];

/** Motivos fechados próprios deste caminho (além dos de reserva, fase e card, que são os da política). */
export const PRESENCE_REFUSAL_CODES = [
  "presence_invalid_output",
  "presence_no_evidence",
  "presence_contradiction",
  "presence_evidence_unknown",
  "presence_not_guest",
  "presence_outside_window",
  "presence_photo_unlinked",
  "presence_not_fact",
  "presence_not_first_hand",
  "presence_low_confidence",
  "presence_photo_not_verified",
  "presence_insufficient",
] as const;
export type PresenceRefusalCode = (typeof PRESENCE_REFUSAL_CODES)[number];

export interface PresenceItem {
  kind: PresenceKind;
  /** `ref` (id citável) das mensagens do hóspede que sustentam o item. */
  refs: string[];
  temporal: PresenceTemporal;
  confidence: PresenceConfidence;
  provenance: PresenceProvenance;
}
export interface PresenceReading {
  items: PresenceItem[];
  /** O hóspede disse depois que NÃO está dentro, era hipótese, ou foi atribuído a outra pessoa/imóvel. */
  contradiction: boolean;
}

const inEnum = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

/**
 * Valida a saída do leitor. QUALQUER campo ausente ou fora do enum invalida a leitura inteira (fail-closed): não se
 * aproveita "o que deu para entender". Lista vazia é válida (nenhuma evidência).
 */
export function parsePresenceReading(raw: unknown): PresenceReading | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.contradiction !== "boolean") return null;
  if (!Array.isArray(o.presenceEvidence) || o.presenceEvidence.length > 6) return null;
  const items: PresenceItem[] = [];
  for (const r of o.presenceEvidence) {
    if (!r || typeof r !== "object" || Array.isArray(r)) return null;
    const x = r as Record<string, unknown>;
    if (!inEnum(PRESENCE_KINDS, x.kind)) return null;
    if (!inEnum(PRESENCE_TEMPORALS, x.temporal)) return null;
    if (!inEnum(PRESENCE_CONFIDENCES, x.confidence)) return null;
    if (!inEnum(PRESENCE_PROVENANCES, x.provenance)) return null;
    if (!Array.isArray(x.messageIds) || x.messageIds.length === 0 || x.messageIds.length > 4) return null;
    if (!x.messageIds.every((m) => typeof m === "string" && m.length > 0 && m.length <= 80)) return null;
    items.push({
      kind: x.kind,
      refs: [...new Set(x.messageIds as string[])],
      temporal: x.temporal,
      confidence: x.confidence,
      provenance: x.provenance,
    });
  }
  return { items, contradiction: o.contradiction };
}

export interface PresenceHistoryEntry extends OpsHistoryEntry {
  /** Tipo de mídia do anexo (só `image` conta como foto). */
  mediaKind?: string | null;
}

export interface PresenceInput {
  reading: PresenceReading | null;
  history: readonly PresenceHistoryEntry[];
  phase: StayPhase;
  timezone: string | null;
  now: Date;
  reservation: OpsReservationState | null;
  conversation: OpsConversationState | null;
  card: OpsCardState | null;
  cardsLoaded: boolean;
}

export type PresenceCode = PresenceRefusalCode | OpsRefusalCode;
export interface PresenceItemResult {
  kind: PresenceKind;
  provenance: PresenceProvenance;
  temporal: PresenceTemporal;
  confidence: PresenceConfidence;
  counted: boolean;
  code: PresenceRefusalCode | null;
}
export interface PresenceEvaluation {
  outcome: "would_conclude" | "refused";
  code: PresenceCode | null;
  /** Id real (`messageId`) da mensagem do item principal; só em `would_conclude`. */
  evidenceMessageId: string | null;
  items: PresenceItemResult[];
  itemCount: number;
  countedCount: number;
}

const refuse = (code: PresenceCode, items: PresenceItemResult[] = []): PresenceEvaluation => ({
  outcome: "refused",
  code,
  evidenceMessageId: null,
  items,
  itemCount: items.length,
  countedCount: items.filter((i) => i.counted).length,
});

/**
 * Travas que não dependem da leitura (reserva ativa, fuso, fase, card pendente, estado). Usadas também ANTES de
 * chamar o modelo, para não gastar leitura em turno que não poderia concluir nada.
 */
export function presencePrecheck(input: Omit<PresenceInput, "reading">): PresenceCode | null {
  const base = {
    decision: { hospitalityMilestone: null, milestoneQuote: null, guestEtas: [] },
    history: input.history,
    phase: input.phase,
    timezone: input.timezone,
    now: input.now,
    reservation: input.reservation,
    conversation: input.conversation,
    cards: null,
    property: null,
    defaultHandoffReason: "",
  };
  const res = reservationBlock(base);
  if (res) return res;
  if (!input.cardsLoaded || !input.conversation) return "state_unavailable";
  if (input.phase !== "in_stay") {
    const today = input.timezone ? localDate(input.now, input.timezone) : null;
    const early =
      input.phase === "pre_stay" &&
      !!today &&
      today === input.reservation?.checkinDate &&
      detectStaffEarlyCheckin(
        input.history.map((e) => ({ messageId: e.messageId, speaker: e.speaker, text: e.text, at: e.at ?? "" })),
        { now: input.now },
      ) !== null;
    if (!early) return "not_in_stay";
  }
  return cardBlock(input.card, input.now);
}

export function evaluatePresence(input: PresenceInput): PresenceEvaluation {
  const pre = presencePrecheck(input);
  if (pre) return refuse(pre);
  const reading = input.reading;
  if (!reading) return refuse("presence_invalid_output");
  if (reading.items.length === 0) return refuse("presence_no_evidence");
  if (reading.contradiction) return refuse("presence_contradiction");

  const byRef = new Map(input.history.map((e) => [e.ref, e]));
  const checkin = input.reservation?.checkinDate ?? null;
  const checkout = input.reservation?.checkoutDate ?? null;

  const results: PresenceItemResult[] = [];
  const counted: { item: PresenceItem; entries: PresenceHistoryEntry[] }[] = [];
  for (const item of reading.items) {
    const entries: PresenceHistoryEntry[] = [];
    let code: PresenceRefusalCode | null = null;
    for (const ref of item.refs) {
      const e = byRef.get(ref);
      if (!e) {
        code = "presence_evidence_unknown";
        break;
      }
      if (e.speaker !== "guest") {
        code = "presence_not_guest";
        break;
      }
      const at = e.at ? Date.parse(e.at) : NaN;
      const day = Number.isFinite(at) && input.timezone ? localDate(new Date(at), input.timezone) : null;
      // janela: depois da data de entrada da reserva, antes de agora, até a data de saída (no fuso do imóvel)
      if (
        !Number.isFinite(at) ||
        at > input.now.getTime() ||
        !day ||
        !checkin ||
        day < checkin ||
        (checkout !== null && day > checkout)
      ) {
        code = "presence_outside_window";
        break;
      }
      if (item.kind === "interior_photo" && e.mediaKind !== "image") {
        code = "presence_photo_unlinked";
        break;
      }
      entries.push(e);
    }
    // A imagem NÃO é lida por este leitor (só se sabe que existe um anexo de imagem do hóspede): a foto fica
    // registrada na auditoria, mas nunca conta como prova de que o hóspede está dentro (parecer do GPT, B1).
    if (!code && item.kind === "interior_photo") code = "presence_photo_not_verified";
    if (!code && item.temporal !== "past_or_present_fact") code = "presence_not_fact";
    if (!code && item.provenance !== "first_person_experience" && item.provenance !== "direct_observation")
      code = "presence_not_first_hand";
    if (!code && item.confidence === "low") code = "presence_low_confidence";
    results.push({
      kind: item.kind,
      provenance: item.provenance,
      temporal: item.temporal,
      confidence: item.confidence,
      counted: code === null,
      code,
    });
    if (!code) counted.push({ item, entries });
  }

  if (counted.length === 0) {
    const first = results.find((r) => r.code)?.code ?? "presence_insufficient";
    return refuse(first, results);
  }
  const ids = (c: { entries: PresenceHistoryEntry[] }) => new Set(c.entries.map((e) => e.messageId));
  // um item direto e consumado de alta confiança (relato de uso ou problema interno) basta
  let principal = counted.find((c) => c.item.confidence === "high") ?? null;
  if (!principal) {
    // dois itens INDEPENDENTES (mensagens distintas) de tipos diferentes, medium ou mais
    outer: for (let i = 0; i < counted.length; i += 1) {
      for (let j = i + 1; j < counted.length; j += 1) {
        const a = counted[i]!;
        const b = counted[j]!;
        if (a.item.kind === b.item.kind) continue;
        const ia = ids(a);
        if ([...ids(b)].some((m) => ia.has(m))) continue;
        principal = a;
        break outer;
      }
    }
  }
  if (!principal) return refuse("presence_insufficient", results);
  return {
    outcome: "would_conclude",
    code: null,
    evidenceMessageId: principal.entries[0]!.messageId,
    items: results,
    itemCount: results.length,
    countedCount: results.filter((r) => r.counted).length,
  };
}

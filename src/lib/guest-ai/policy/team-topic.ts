/**
 * M7.5.24 · etapa 1 — TRAVA POR ASSUNTO (pura).
 *
 * Quando uma pessoa da equipe está cuidando de um assunto, a IA não conversa sobre ELE; os demais assuntos da mesma
 * conversa seguem com ela (regra do titular, 24/12/2026). Nunca é bloqueio da conversa: sem caso sob posse da equipe
 * o resultado é sempre `free` e nada muda.
 *
 * Dois sinais dizem que a mensagem é sobre o assunto da equipe:
 *  - o modelo declara pedido formal do MESMO tipo do caso (vale com qualquer relação declarada);
 *  - o modelo declara a relação `related`.
 * Relação ambígua ou ausente continua com as regras que já existiam (esclarecer / recusar).
 *
 * Sobre esse assunto a IA pode: calar, encaminhar sem texto, ou (uma única vez desde a última fala da equipe) dizer em
 * uma frase curta que a equipe dá o retorno, sempre com encaminhamento. Emergência mantém as regras próprias.
 */
import type { OpenCase } from "@/lib/guest-ai/types";
import {
  commitmentKindsOf,
  decisionSignals,
  type FormalChangeKind,
  type ModelDecision,
} from "@/lib/guest-ai/orchestrator/contracts";

/** Código gravado no turno quando a frase curta é usada: é ele que impede a repetição. */
export const TEAM_TOPIC_ACK_CODE = "team_topic_ack";
/** Uso ligado ao caso quando há um só; com vários, não se sabe de qual foi e o uso vale para todos. */
export function teamTopicAckCode(caseIds: readonly string[]): string {
  const id =
    caseIds.length === 1
      ? caseIds[0]!
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "")
          .slice(0, 32)
      : "";
  return id ? `${TEAM_TOPIC_ACK_CODE}_${id}` : TEAM_TOPIC_ACK_CODE;
}
/** Código gravado quando as tentativas se esgotam e só a equipe é avisada. */
export const TEAM_TOPIC_HELD_CODE = "team_topic_held";
/** Tamanho máximo da frase curta (assinatura estrutural; o conteúdo segue nos validadores de sempre). */
export const TEAM_TOPIC_ACK_MAX_CHARS = 240;

/**
 * Pedidos formais que são o mesmo assunto de uma decisão. `operational_concession` nasce de `other_conditions`, que
 * reúne pedidos muito diferentes entre si, e `price` também é genérico: ali o tipo não prova que é o mesmo assunto e só
 * a relação conta.
 */
const SAME_TOPIC: Readonly<Record<string, readonly FormalChangeKind[]>> = Object.freeze({
  late_checkout: ["late_checkout"],
  early_checkin: ["early_checkin"],
  guest_substitution: ["guest_substitution"],
  cancellation_exception: ["cancellation_exception", "cancellation"],
  commercial_exception: ["commercial_exception"],
});

export type TeamTopicState =
  /** Nenhum caso da equipe, ou a mensagem é de outro assunto: atendimento normal. */
  | "free"
  /** Assunto da equipe, sem texto ao hóspede (silêncio ou encaminhamento). */
  | "waiting"
  /** Assunto da equipe, com a frase curta permitida. */
  | "ack"
  /** Assunto da equipe, com texto que a IA não pode enviar. */
  | "blocked"
  /** Há caso da equipe e a relação não ficou clara (ambígua ou ausente). */
  | "unclear";

export interface TeamTopicVerdict {
  state: TeamTopicState;
  /** Tipos formais protegidos: nenhuma segunda decisão sobre eles pode ser aberta neste turno. */
  protectedKinds: FormalChangeKind[];
  /** Assuntos sob posse da equipe (para o aviso interno). */
  topics: string[];
  /** Casos sob posse da equipe. */
  caseIds: string[];
  /** Sinal que ligou a mensagem ao caso. */
  signal: "none" | "same_kind" | "relation";
}

export function teamOwnedCases(cases: readonly OpenCase[]): OpenCase[] {
  return cases.filter((c) => c.teamOwned === true && c.topic !== null);
}

export function evaluateTeamTopic(d: ModelDecision, cases: readonly OpenCase[]): TeamTopicVerdict {
  const owned = teamOwnedCases(cases);
  if (owned.length === 0)
    return { state: "free", protectedKinds: [], topics: [], caseIds: [], signal: "none" };
  const sig = decisionSignals(d);
  const protectedKinds = [...new Set(owned.flatMap((c) => SAME_TOPIC[c.decisionKind ?? ""] ?? []))];
  const topics = owned.map((c) => c.topic as string);
  const caseIds = owned.map((c) => c.id);
  const sameKind = sig.formalChangeRequests.some((k) => protectedKinds.includes(k));
  const related = d.caseRelation === "related";
  const signal = sameKind ? "same_kind" : related ? "relation" : "none";
  const as = (state: TeamTopicState): TeamTopicVerdict => ({
    state,
    protectedKinds,
    topics,
    caseIds,
    signal,
  });

  if (sig.intents.includes("emergency")) return as("free");
  if (signal === "none")
    return as(
      d.caseRelation === "ambiguous" || d.caseRelation === "no_open_case" ? "unclear" : "free",
    );
  if (d.reply.trim() === "") return as("waiting");

  const kinds = commitmentKindsOf(d) ?? [];
  const shortAck =
    related &&
    sig.formalChangeRequests.length === 0 &&
    d.handoff.needed &&
    d.credentialIntent === "none" &&
    d.commitments.length > 0 &&
    kinds.length > 0 &&
    kinds.every((k) => k === "team_relay") &&
    d.reply.trim().length <= TEAM_TOPIC_ACK_MAX_CHARS &&
    !owned.some((c) => c.ackUsed === true);
  return as(shortAck ? "ack" : "blocked");
}

/** Bloqueios que, esgotadas as tentativas, significam "não deu para falar sem entrar no assunto da equipe". */
const HOLD_BLOCKS: ReadonlySet<string> = new Set([
  "team_topic_reply",
  "case_relation_missing",
  "ambiguous_case_requires_clarify",
  "human_owned_topic_commitment",
  "protected_topic_second_action",
  "ambiguous_topic_commitment",
]);

/** Recusa que termina em aviso à equipe, sem texto ao hóspede e sem o plano B por palavras. */
export function isTeamTopicHold(
  verdict: TeamTopicVerdict | undefined,
  blocks: readonly string[],
): boolean {
  return (
    !!verdict &&
    (verdict.state === "blocked" || verdict.state === "unclear") &&
    blocks.some((b) => HOLD_BLOCKS.has(b))
  );
}

/** Resumo INTERNO para a equipe (nunca vai ao hóspede). */
export function teamTopicNotice(topics: readonly string[]): string {
  return `O hóspede voltou a escrever e a mensagem pode ser sobre um assunto que está com a equipe: ${topics.join("; ")}. A IA não respondeu.`.slice(
    0,
    1000,
  );
}

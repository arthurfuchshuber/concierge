/**
 * M7.5.24 · etapa 1 — TRAVA POR ASSUNTO (pura).
 *
 * Quando uma pessoa da equipe está cuidando de um assunto, a IA não conversa sobre ELE; os demais assuntos da mesma
 * conversa seguem com ela (regra do titular, 24/12/2026). Nunca é bloqueio da conversa: sem caso sob posse da equipe
 * o resultado é sempre `free` e nada muda.
 *
 * Dois sinais dizem que a mensagem é sobre o assunto da equipe:
 *  - o modelo declara pedido formal do MESMO tipo do caso (em cancelamento e valor, com qualquer relação declarada; nos
 *    demais tipos, dizer que é outro assunto só devolve a contradição a ele, uma vez);
 *  - o modelo declara a relação `related`.
 * Relação ambígua ou ausente continua com as regras que já existiam (esclarecer / recusar).
 *
 * Sobre esse assunto a IA pode: calar, encaminhar sem texto, ou, só em decisão pendente (uma única vez desde a última fala
 * da equipe), dizer em uma frase curta que há retorno, sempre com encaminhamento. Emergência mantém as regras próprias.
 *
 * M7.5.101 (titular, 28/12/2026): cobrança de ocorrência em aberto não gera texto ao hóspede; a IA cobra a equipe.
 *
 * M7.5.54: enquanto a decisão só espera o toque nos botões (ninguém assumiu), a pessoa pode MUDAR o pedido. A IA leva a
 * pergunta nova (`teamDecision`) e diz a frase curta, quantas vezes o pedido mudar; quem troca o cartão é o código.
 *
 * M7.5.87: a pessoa também pode DESISTIR do pedido ou aceitar a regra. Aí não há mais assunto da equipe: o cartão sai e a
 * IA responde normalmente. A IA declara (`requestWithdrawn`); aqui se confere o que dá para provar.
 *
 * M7.5.94: sobre um problema que está com a equipe, a IA também pode responder pelo que a PRÓPRIA equipe já disse à pessoa
 * (M7.5.101: só o que já responde ou resolve, nunca o andamento). Quem entende a sequência é a IA (`teamStatus`); aqui se
 * confere o trecho.
 */
import { sentenceContaining } from "@/lib/guest-ai/ops/lexical";
import type { HistoryEntry } from "@/lib/guest-ai/history";
import { SUBJECT_KIND } from "@/lib/team-decision";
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
/** Turno que levou o problema à equipe E já disse ao hóspede que ela volta (M7.5.62): o aviso daquele assunto está dado. */
export const TEAM_RELAY_SAID_CODE = "team_relay_said";
/**
 * M7.5.70: vai na nota da nova tentativa quando o hóspede já foi avisado de um problema e o caso aberto pode ser o mesmo.
 * A IA relê e conclui; mantido o silêncio, ele vale.
 */
export const RELAY_ALREADY_SAID_NOTE = "aviso_ja_dado";
/**
 * M7.5.89: entra na nota de uma nova tentativa que já ia acontecer, quando a anterior transferiu um problema e o leitor de
 * ocorrências entendeu que ainda cabe orientação. É aviso, nunca veto: vale o que a IA concluir.
 */
export const PROBLEM_STILL_OPEN_NOTE = "problem_still_open";
/** M7.5.92: a ocorrência que estava com a equipe foi encerrada enquanto a IA escrevia. Vai com quem encerrou. */
export const SUBJECT_CLOSED_NOTE = "assunto_encerrado";
export type ClosedBy = "ia" | "equipe";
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

/**
 * Autoridade e dinheiro: aqui o mesmo tipo de pedido trava mesmo que a IA diga que é outro assunto. Nos demais tipos quem
 * conclui é ela: a contradição (mesmo tipo, "outro assunto") volta UMA vez com o caso à vista e vale o que ela concluir.
 */
const RIGID_KINDS: ReadonlySet<string> = new Set([
  "cancellation_exception",
  "commercial_exception",
]);

export type TeamTopicState =
  /** Nenhum caso da equipe, ou a mensagem é de outro assunto: atendimento normal. */
  | "free"
  /** Assunto da equipe, sem texto ao hóspede (silêncio ou encaminhamento). */
  | "waiting"
  /** Assunto da equipe, com a frase curta permitida. */
  | "ack"
  /** Assunto da equipe, com texto que a IA não pode enviar. */
  | "blocked"
  /** Pedido do mesmo tipo do caso, mas "outro assunto": a IA relê e conclui na nova tentativa. */
  | "confirm"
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
  /** Pedidos que a IA declarou neste turno e que são do mesmo tipo de um caso da equipe. */
  declaredKinds: FormalChangeKind[];
  /** Sinal que ligou a mensagem ao caso. */
  signal: "none" | "same_kind" | "relation";
  /** O pedido pendente mudou e a pergunta nova vai à equipe. */
  reask?: true;
  /** M7.5.87: decisão pendente que o próprio hóspede encerrou; quem expira o cartão é o canal. */
  withdrawn?: string;
  /** M7.5.94: a resposta se apoia numa fala da própria equipe, conferida na conversa. */
  fromTeam?: true;
  /** Só há decisões à espera do toque: nenhuma pessoa conduz o assunto, e a frase curta não tira a conversa da IA. */
  onlyPending?: true;
  /**
   * M7.5.70: relato de problema ligado a UM caso aberto, com o aviso de retorno já entregue ao hóspede. `settled` = calar não
   * deixa nada devendo. `confirm` = falta a IA reler e dizer que é o mesmo problema.
   */
  alreadyTold?: "settled" | "confirm";
}

export function teamOwnedCases(cases: readonly OpenCase[]): OpenCase[] {
  return cases.filter((c) => c.teamOwned === true && c.topic !== null);
}

/** M7.5.92: ocorrências sob posse da equipe, as únicas que a leitura da conversa pode encerrar durante o turno. */
export function teamOwnedIncidentIds(cases: readonly OpenCase[]): string[] {
  return teamOwnedCases(cases).filter((c) => c.source === "incident").map((c) => c.id);
}

/**
 * M7.5.92: os casos como estão AGORA. A encerrada deixa de ser da equipe; as demais seguem como estavam. Havendo outro
 * assunto aberto, ela continua na lista: sem ela, uma mensagem sobre o que acabou seria atribuída ao caso que sobrou.
 */
export function withoutClosedCases(cases: readonly OpenCase[], closed: ReadonlySet<string>): OpenCase[] {
  const left = cases.filter((c) => !closed.has(c.id));
  if (!left.some((c) => c.topic !== null)) return left;
  return cases.map((c) => (closed.has(c.id) ? { ...c, status: "resolved", teamOwned: false, ackUsed: false, relayedBefore: false } : c));
}

/**
 * M7.5.94: o caso cujo andamento a IA contou com base numa fala da equipe, se os fatos fecham: um só caso aberto, que é um
 * problema com ela (decisão fica de fora); trecho literal numa fala humana desta conversa, depois da mensagem que abriu o
 * caso; e, havendo fala posterior da equipe, a IA leu que trata de outro assunto. Sem poder conferir, `null`: vale a trava.
 */
export function teamStatusCase(d: ModelDecision, cases: readonly OpenCase[], history: readonly HistoryEntry[]): string | null {
  const open = cases.filter((c) => c.topic !== null);
  const only = open.length === 1 && open[0]!.teamOwned === true && open[0]!.source !== "decision" ? open[0]! : null;
  if (!d.teamStatus?.answers || !only) return null;
  const { quote, laterIsOther } = d.teamStatus;
  const last = (ok: (e: HistoryEntry) => boolean) => history.reduce((at, e, i) => (ok(e) ? i : at), -1);
  const opened = last((e) => (only.originMessageIds ?? []).includes(e.messageId));
  const said = last((e) => e.speaker === "team" && sentenceContaining(e.text, quote) !== null);
  if (opened < 0 || said < opened) return null;
  const later = history.slice(said + 1).some((e) => e.speaker === "team");
  return later && !laterIsOther ? null : only.id;
}

/** `reviewed`: a IA já recebeu a contradição de volta neste turno (a conclusão dela prevalece). */
export function evaluateTeamTopic(
  d: ModelDecision,
  cases: readonly OpenCase[],
  reviewed = false,
  sameProblemReviewed = false,
  /** O trecho de `requestWithdrawn` está mesmo numa mensagem do hóspede deste turno? */
  withdrawalQuoted = false,
  /** Caso conferido por `teamStatusCase`. */
  statusCase: string | null = null,
): TeamTopicVerdict {
  const owned = teamOwnedCases(cases);
  const open = cases.filter((c) => c.topic !== null);
  // com mais de um caso não se sabe de qual a mensagem fala: nada se conclui
  const only = d.caseRelation === "related" && open.length === 1 ? open[0]! : null;
  const repeatsRelay = d.reply.trim() !== "" && (commitmentKindsOf(d) ?? []).includes("team_relay");
  // a grave só entra aqui pela repetição do aviso: calar sem levar nada à equipe continua fora
  if (
    owned.length === 0 &&
    only?.relayedBefore &&
    (only.severity !== "grave" || repeatsRelay) &&
    !decisionSignals(d).intents.includes("emergency")
  )
    return {
      // com texto, a IA segue livre como em qualquer ocorrência; sem texto, a mensagem pode ir à equipe que já está com o problema
      // o aviso de retorno já foi dado: repeti-lo é falar da cobrança
      state: d.reply.trim() === "" ? "waiting" : repeatsRelay ? "blocked" : "free",
      protectedKinds: [],
      topics: [only.topic as string],
      caseIds: [only.id],
      declaredKinds: [],
      signal: "relation",
      ...(only.severity !== "grave" ? { alreadyTold: sameProblemReviewed ? ("settled" as const) : ("confirm" as const) } : {}),
    };
  if (owned.length === 0)
    return {
      state: "free",
      protectedKinds: [],
      topics: [],
      caseIds: [],
      declaredKinds: [],
      signal: "none",
    };
  const sig = decisionSignals(d);
  const kindsOf = (list: readonly OpenCase[]) => [
    ...new Set(list.flatMap((c) => SAME_TOPIC[c.decisionKind ?? ""] ?? [])),
  ];
  const allKinds = kindsOf(owned);
  const rigidKinds = kindsOf(owned.filter((c) => RIGID_KINDS.has(c.decisionKind ?? "")));
  const topics = owned.map((c) => c.topic as string);
  const caseIds = owned.map((c) => c.id);
  const sameKind = sig.formalChangeRequests.some((k) => allKinds.includes(k));
  const rigid = sig.formalChangeRequests.some((k) => rigidKinds.includes(k));
  const otherTopic = d.caseRelation === "independent" || d.caseRelation === "new";
  // assunto que a IA releu e concluiu ser outro: o pedido segue o caminho normal, inclusive abrindo a própria decisão
  const protectedKinds = otherTopic && reviewed ? rigidKinds : allKinds;
  const related = d.caseRelation === "related";
  const signal = sameKind ? "same_kind" : related ? "relation" : "none";
  const onlyPending = owned.every((c) => c.source === "decision" && c.status === "pending");
  const asksKind = d.teamDecision ? SUBJECT_KIND[d.teamDecision.subject] : null;
  const reask =
    related &&
    onlyPending &&
    asksKind !== null &&
    owned.some((c) => c.decisionKind === asksKind || (c.decisionKind === "operational_concession" && asksKind === "general_decision")) &&
    sig.formalChangeRequests.every((k) => allKinds.includes(k));
  const as = (state: TeamTopicState): TeamTopicVerdict => ({
    state,
    protectedKinds,
    topics,
    caseIds,
    declaredKinds: sig.formalChangeRequests.filter((k) => allKinds.includes(k)),
    signal,
    ...(onlyPending ? { onlyPending } : {}),
    ...(only?.teamOwned && only.ackUsed ? { alreadyTold: "settled" as const } : {}),
  });

  if (sig.intents.includes("emergency")) return as("free");
  // cancelamento e condição comercial ficam com a equipe mesmo assim: ali a palavra final é dela
  if (
    d.requestWithdrawn &&
    withdrawalQuoted &&
    related &&
    onlyPending &&
    owned.length === 1 &&
    rigidKinds.length === 0 &&
    !sameKind &&
    asksKind !== owned[0]!.decisionKind
  )
    return { ...as("free"), protectedKinds: [], withdrawn: owned[0]!.id };
  if (!related && !rigid) {
    if (!otherTopic) return as("unclear");
    return as(sameKind && !reviewed ? "confirm" : "free");
  }
  if (d.reply.trim() === "") return as("waiting");

  if (
    related &&
    statusCase !== null &&
    caseIds.includes(statusCase) &&
    sig.formalChangeRequests.length === 0 &&
    !d.teamDecision &&
    d.credentialIntent === "none" &&
    d.commitments.length === 0
  )
    return { ...as("free"), fromTeam: true };

  const kinds = commitmentKindsOf(d) ?? [];
  const shortAck =
    related &&
    owned.every((c) => c.source === "decision") &&
    (reask || sig.formalChangeRequests.length === 0) &&
    d.handoff.needed &&
    d.credentialIntent === "none" &&
    d.commitments.length > 0 &&
    kinds.length > 0 &&
    kinds.every((k) => k === "team_relay") &&
    d.reply.trim().length <= TEAM_TOPIC_ACK_MAX_CHARS &&
    (reask || !owned.some((c) => c.ackUsed === true));
  return shortAck && reask ? { ...as("ack"), protectedKinds: [], reask } : as(shortAck ? "ack" : "blocked");
}

/** Bloqueios que, esgotadas as tentativas, significam "não deu para falar sem entrar no assunto da equipe". */
const HOLD_BLOCKS: ReadonlySet<string> = new Set([
  "team_topic_reply",
  "team_topic_confirm",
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
    (verdict.state === "blocked" || verdict.state === "confirm" || verdict.state === "unclear") &&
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

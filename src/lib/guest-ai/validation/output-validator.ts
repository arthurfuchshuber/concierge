/**
 * F2-B · B1 — OUTPUT VALIDATOR (puro).
 *
 * Bloqueia só o que é segurança e integridade (fallback humano). NÃO é censura de estilo: não
 * há lista de frases proibidas, nem filtro de desculpas, emojis, humor ou idioma. Escopo B1:
 *  - estrutura e coerência da decisão (resposta presente, encaminhamento coerente);
 *  - credenciais: o modelo nunca as recebe, então qualquer código de acesso no texto é fabricado;
 *    o marcador `[[CREDENCIAIS]]` precisa estar coerente com a intenção declarada e com a D9;
 *  - fundamento: ids citados precisam existir no contexto (quando a composição fornece ids);
 *  - posse humana por assunto (via `case-ownership`);
 *  - B2.1 (decisão v2), só coerência ESTRUTURAL dos campos tipados: silêncio (`shouldReply`),
 *    intenções, pedidos de alteração formal e marcos de hospitalidade. Nenhuma regra lê o texto da
 *    resposta para julgar estilo; e nenhuma garante detectar promessa escrita só em linguagem natural
 *    sem declaração em `commitments` (limitação registrada para as próximas etapas).
 * B2.3: campos de encaminhamento incompatíveis e coerência dos tipos de compromisso (v3). A
 * validação SEMÂNTICA (autorização de compromissos, contexto, dossiê, marcos, saída sensível) é
 * camada independente: `validation/semantic-validator.ts`.
 * Falhas do provedor (truncada, filtrada, vazia) já chegam como falha do Gateway.
 */
import type { TeamTopicVerdict } from "@/lib/guest-ai/policy/team-topic";
import {
  CREDENTIAL_MARKER,
  SILENCE_COMPATIBLE_INTENTS,
  commitmentKindsOf,
  decisionSignals,
  type ModelDecision,
  type ValidationBlock,
  type ValidationReport,
} from "@/lib/guest-ai/orchestrator/contracts";
import { replaceValueSlots, slotProblems } from "@/lib/guest-ai/credential-slots";
import type { CaseOwnership } from "@/lib/guest-ai/orchestrator/case-ownership";
import { DECISION_LIMITS } from "@/lib/guest-ai/orchestrator/decision";
import type { HistoryEntry } from "@/lib/guest-ai/history";
import { currentGuestEvidence } from "@/lib/guest-ai/ops/policy";
import { validateMonetaryOutput } from "@/lib/guest-ai/validation/monetary-output";

export interface ValidationInput {
  decision: ModelDecision;
  /** Decisão da D9 calculada pelo sistema (sem valores). */
  credentialPolicy: "allow" | "deny";
  /** UX-8 v2: catálogo indisponível neste turno (contrato v8). `deliver` com catálogo indisponível é incoerente. */
  credentialCatalogUnavailable?: boolean;
  ownership: CaseOwnership;
  /** M7.5.24: leitura do assunto que está com a equipe (ausente = sem caso assim). */
  teamTopic?: TeamTopicVerdict;
  /** M7.5.97: a mensagem atual já foi respondida e a IA voltou por conta própria: o que ela pedia não obriga a falar. */
  alreadyAnswered?: boolean;
  sourceIds: ReadonlySet<string> | null;
  /**
   * M7.5.35: a conversa do turno, para provar um marco pelo MESMO critério da política dos cards
   * (`currentGuestEvidence`). Ausente ⇒ só a mensagem atual prova um marco.
   */
  history?: ReadonlyArray<Pick<HistoryEntry, "ref" | "speaker" | "messageId">>;
  /**
   * M7.6.4-D: valores autorizados + falas do hóspede + contexto de uso. Propriedade AUSENTE = sem
   * verificação monetária (comportamento de hoje). Presente (mesmo null/vazia/malformada) = verifica,
   * e entrada inválida bloqueia (fail-closed). Desligado em produção até a etapa F.
   */
  monetary?: unknown;
}

/** Intenções que o silêncio aceita só quando os fatos mostram que o hóspede já foi avisado naquele caso (M7.5.70). */
const TOLD_COMPATIBLE_INTENTS: readonly string[] = ["problem_report", "operational_request"];
/** Mesmo limite do parser (fonte única). */
export const REPLY_MAX_CHARS = DECISION_LIMITS.replyMaxChars;

/**
 * Padrões ESTRUTURAIS de código de acesso fabricado (não de estilo):
 *  - dígitos colados ao marcador (o modelo "preencheu" o marcador);
 *  - sequência de 3+ dígitos (ou alfanumérica com dígito) até ~30 caracteres depois de uma
 *    palavra de acesso (senha, código, PIN, cadeado, fechadura, cofre, portão, password, code…).
 * Horários ("15h", "15:00") e datas não casam: exigem a palavra de acesso antes e sequência sem ":".
 */
const ACCESS_WORDS = "senha|c[oó]digo|pin|cadeado|fechadura|cofre|port[aã]o|password|passcode|code|contrase[nñ]a|clave|keypad|lockbox";
const FABRICATED_NEAR_WORD = new RegExp(`(?:${ACCESS_WORDS})[^\\n]{0,30}?(?<![\\d:/.,])\\b(?=[A-Za-z0-9#*]*\\d)[A-Za-z0-9#*]{3,12}\\b(?![:/.,]?\\d)`, "iu");
const DIGITS_AT_MARKER = new RegExp(`${escapeRegExp(CREDENTIAL_MARKER)}\\s*[:=\\-–]?\\s*\\d{3,}|\\d{3,}\\s*[:=\\-–]?\\s*${escapeRegExp(CREDENTIAL_MARKER)}`, "u");

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Palavras comuns depois de "senha/código" ("do Wi-Fi", "temporária") não casam: o token exige dígito. */
export function looksLikeFabricatedCredential(reply: string): boolean {
  if (DIGITS_AT_MARKER.test(reply)) return true;
  return FABRICATED_NEAR_WORD.test(reply.replaceAll(CREDENTIAL_MARKER, " "));
}

/** Falhas que são só do REGISTRO do marco: o texto ao hóspede não depende delas (M7.5.35). */
const MILESTONE_RECORD_BLOCKS: ReadonlySet<string> = new Set<ValidationBlock>(["milestone_inconsistent", "milestone_without_current_guest_evidence"]);

/** M7.5.35: o marco mal comprovado é o ÚNICO problema da decisão? Então sai o marco e a resposta fica. */
export function onlyMilestoneRecordBlocked(blocks: readonly string[]): boolean {
  return blocks.length > 0 && blocks.every((b) => MILESTONE_RECORD_BLOCKS.has(b));
}

export function validateDecision(input: ValidationInput): ValidationReport {
  const { decision: d, credentialPolicy, ownership, sourceIds } = input;
  const blocks: ValidationBlock[] = [];
  const add = (b: ValidationBlock) => {
    if (!blocks.includes(b)) blocks.push(b);
  };

  const sig = decisionSignals(d);

  // 1) Estrutura e coerência
  if (d.strategy !== "handoff" && d.strategy !== "silence" && !d.reply) add("reply_missing");
  if (d.reply.length > REPLY_MAX_CHARS) add("reply_too_long");
  const wantsHandoff = d.strategy === "handoff" || d.strategy === "answer_and_handoff";
  if (wantsHandoff !== d.handoff.needed) add("handoff_inconsistent");
  if (d.handoff.needed && !d.handoff.question) add("handoff_inconsistent");
  // B2.3: campos mutuamente incompatíveis — pergunta/urgência à equipe sem encaminhamento.
  // 14/11/2026: pergunta/urgência sem encaminhamento é deslize de preenchimento, não risco: não bloqueia a resposta (fluidez);
  // o campo `handoff.needed` continua mandando e nada é encaminhado sem ele.

  // 2) Credenciais (o modelo nunca vê códigos)
  // v8: o lugar de cada dado é um espaço tipado, conferido abaixo; nos demais contratos, um marcador único
  if (!d.credentialDecision) {
    const markerCount = d.reply.split(CREDENTIAL_MARKER).length - 1;
    if (markerCount > 1) add("credential_marker_repeated");
    if (markerCount > 0 && d.credentialIntent === "none") add("credential_marker_without_intent");
    if (d.credentialIntent === "would_deliver" && markerCount === 0) add("credential_intent_without_marker");
  }
  if (d.credentialIntent === "would_deliver" && credentialPolicy !== "allow") add("credential_intent_against_policy");
  // UX-8 v2 (contrato v8): a decisão estruturada, a intenção e os espaços precisam contar a mesma história.
  if (d.credentialDecision) {
    const cd = d.credentialDecision;
    const deliver = cd.status === "deliver";
    if (deliver && input.credentialCatalogUnavailable === true) add("credential_decision_inconsistent");
    if (deliver !== (d.credentialIntent === "would_deliver") || (deliver && cd.items.length === 0) || slotProblems(d.reply, cd).length > 0)
      add("credential_decision_inconsistent");
  }
  if (looksLikeFabricatedCredential(d.credentialDecision ? replaceValueSlots(d.reply, CREDENTIAL_MARKER) : d.reply)) add("possible_fabricated_credential");

  // 3) Fundamento
  if (sourceIds && d.groundedOn.some((id) => !sourceIds.has(id))) add("grounding_unknown_source");

  // 4) Posse humana por assunto
  if (ownership.relationMissing) add("case_relation_missing");
  if (input.teamTopic?.state === "blocked") add("team_topic_reply");
  if (input.teamTopic?.state === "confirm") add("team_topic_confirm");
  // a frase curta "a equipe dá o retorno" (M7.5.24) é o único compromisso aceito sobre assunto da equipe
  if (ownership.gate.humanOwnsTopic && d.commitments.length > 0 && input.teamTopic?.state !== "ack" && !input.teamTopic?.withdrawn) add("human_owned_topic_commitment");
  if (ownership.gate.needsClarification && d.strategy !== "clarify") add("ambiguous_case_requires_clarify");

  // 5) B2.1 — silêncio: legítimo, explícito e só quando nada exige resposta. M7.5.70: a intenção é sinal, não prova; relato
  //    de um problema que já está com a equipe, com o aviso de retorno entregue ao hóspede, não deixa resposta devendo.
  const alreadyTold = input.teamTopic?.alreadyTold === "settled";
  if ((d.strategy === "silence") !== !sig.shouldReply) add("silence_strategy_mismatch");
  if (!sig.shouldReply && d.reply) add("silence_with_reply");
  if (
    !sig.shouldReply &&
    ((!input.alreadyAnswered && sig.intents.some((i) => !SILENCE_COMPATIBLE_INTENTS.includes(i) && !(alreadyTold && TOLD_COMPATIBLE_INTENTS.includes(i)))) ||
      d.handoff.needed ||
      d.commitments.length > 0 ||
      d.credentialIntent !== "none" ||
      sig.formalChangeRequests.length > 0 ||
      sig.hospitalityMilestone !== null)
  ) {
    add("silence_not_allowed");
  }

  // 6) B2.1 — alteração formal (datas, hóspedes, valores, cancelamento, early/late…): nunca compromisso
  if (sig.intents.includes("formal_change_request") !== sig.formalChangeRequests.length > 0) add("formal_change_inconsistent");
  // Exceção (19/11/2026, caso Luiz Eduardo): o roteiro manda, na chegada fora da janela, dizer que vai verificar com
  // a equipe (team_relay + other_conditions + encaminhamento). Repassar à equipe não é compromisso sobre a alteração;
  // a validação barrava a resposta que o próprio roteiro pede. Qualquer outro compromisso continua barrado.
  const changeKinds = commitmentKindsOf(d);
  const onlyTeamRelay =
    d.handoff.needed && changeKinds !== null && changeKinds.length > 0 && changeKinds.every((k) => k === "team_relay");
  if (sig.formalChangeRequests.length > 0 && d.commitments.length > 0 && !onlyTeamRelay) add("formal_change_commitment");

  // 7) B2.1 — marco de hospitalidade: provado por fala do hóspede ainda sem resposta. A SAÍDA também exige a intenção
  //    correspondente. A entrada não (M7.5.39): quem já entrou pergunta do wifi ou relata a falta de água, e o assunto
  //    da mensagem não desfaz o fato. Trecho literal, reserva, fase e card seguem na política.
  const m = sig.hospitalityMilestone;
  if (m) {
    if (m.kind === "checkout_confirmed" && !sig.intents.includes("departure_confirmation")) add("milestone_inconsistent");
    const allGuest = m.evidence.every((id) => GUEST_REF.test(id) && !!sourceIds && sourceIds.has(id));
    const latest = currentGuestRef(sourceIds);
    const proven = input.history ? currentGuestEvidence(input.history, m.evidence).code === null : !!latest && m.evidence.includes(latest);
    if (!allGuest || !proven) add("milestone_without_current_guest_evidence");
  }

  // 8) B2.3 (v3) — tipos de compromisso coerentes com a lista de compromissos (estrutural).
  //    A AUTORIZAÇÃO de cada tipo é do Validador Semântico (`semantic-validator.ts`).
  const kinds = commitmentKindsOf(d);
  if (kinds !== null && ((kinds.length > 0) !== (d.commitments.length > 0) || kinds.length > d.commitments.length)) {
    add("commitment_kinds_inconsistent");
  }

  // 9) B2.5 (v4) — todo horário prometido corresponde a um tipo de compromisso declarado.
  if (d.promisedTimes && d.promisedTimes.some((p) => !(kinds ?? []).includes(p.kind))) add("promised_time_kind_undeclared");
  // 10) M7.6.4-D — valores monetários só se autorizados (propriedade ausente = sem checagem)
  if (Object.prototype.hasOwnProperty.call(input, "monetary")) {
    if (!validateMonetaryOutput({ reply: d.reply, monetary: input.monetary }).ok) add("monetary_unauthorized");
  }
  return { verdict: blocks.length ? "block" : "pass", blocks };
}

/** Ids de mensagens do HÓSPEDE no histórico composto (`composer.ts` / `history.ts`): `hist:guest:hN`. */
const GUEST_REF = /^hist:guest:h(\d+)$/;

/** A mensagem atual é sempre a última do histórico e sempre do hóspede: o maior `hist:guest:hN`. */
export function currentGuestRef(sourceIds: ReadonlySet<string> | null): string | null {
  if (!sourceIds) return null;
  let best: { n: number; id: string } | null = null;
  for (const id of sourceIds) {
    const mm = GUEST_REF.exec(id);
    if (!mm) continue;
    const n = Number(mm[1]);
    if (!best || n > best.n) best = { n, id };
  }
  return best?.id ?? null;
}

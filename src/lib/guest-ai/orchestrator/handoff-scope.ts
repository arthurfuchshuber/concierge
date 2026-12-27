/**
 * ESCOPO DO HANDOFF (diretiva do titular, 02/12/2026, caso Carolina Exemplo: "É 110w ou 220?" foi parar na equipe).
 *
 * A IA do hóspede é 100% autônoma para dúvidas da acomodação, da estadia e da cidade: comodidade, detalhe do
 * imóvel, voltagem, eletrodoméstico, horário, distância, conhecimento geral e busca externa são resolvidos por ela.
 * Dúvida de informação NUNCA gera handoff, nunca aciona a equipe e nunca vai para needs_human.
 *
 * Handoff à equipe só existe para INTERVENÇÃO FÍSICA NO IMÓVEL (reparo, manutenção presencial, conferir algo no
 * local) ou RISCO à segurança. Exceção comercial usa exclusivamente a Decisão em 1 Toque (formalChangeRequests).
 *
 * Esta é a rede determinística por trás do prompt: um encaminhamento que o modelo marcou para um turno só de
 * informação (sem relato de problema, pedido operacional, emergência, alteração formal ou compromisso com a equipe)
 * é descartado antes de chegar ao slot. A resposta ao hóspede segue intacta.
 */
import { decisionSignals, type CommitmentKind, type IntentCategory, type ModelDecision } from "./contracts";
import { diagnosisNeedsTeam } from "@/lib/guest-ai/vision/analyzer";

/** Intenções que nunca justificam acionar a equipe sozinhas. */
export const INFORMATION_ONLY_INTENTS: readonly IntentCategory[] = [
  "informational_query",
  "acknowledgment",
  "arrival_confirmation",
  "departure_confirmation",
  "other",
];

/**
 * `true` quando o handoff declarado pelo modelo é só por dúvida de informação e deve ser descartado.
 * Mantém o handoff quando: urgência alta (risco), alguma intenção fora da lista acima (problema, pedido
 * operacional, emergência, alteração formal), alteração formal declarada, compromisso assumido no texto (a
 * resposta prometeu algo à pessoa; tirar o handoff deixaria a promessa sem dono) ou resposta vazia.
 */
export function isInformationOnlyHandoff(
  d: ModelDecision | null | undefined,
  replyText?: string | null,
): boolean {
  if (!d || !d.handoff?.needed) return false;
  if (d.handoff.urgency === "high") return false;
  if (!(replyText ?? d.reply ?? "").trim()) return false;
  if ((d.commitments ?? []).length > 0) return false;
  if (d.teamDecision) return false; // pergunta com botões abre decisão para a equipe (03/12/2026; M7.5.54)
  if (!Array.isArray(d.intents)) return false; // decisão v1 sem intenções: segue como veio
  const sig = decisionSignals(d);
  if (sig.formalChangeRequests.length > 0) return false;
  if (sig.intents.length === 0) return false;
  return sig.intents.every((i) => INFORMATION_ONLY_INTENTS.includes(i));
}

/** Compromissos que só o pedido à equipe autoriza (`COMMITMENT_AUTHORIZATION`). */
const REQUEST_BACKED: readonly CommitmentKind[] = ["team_relay", "information_followup"];

/**
 * M7.5.90: o texto foi aprovado contando com o encaminhamento. `withoutRequest` são os compromissos que a mesma resposta
 * deixa sem autorização quando ele é retirado: se um deles depende do pedido, a promessa ficaria sem dono e o pedido fica.
 */
export function promiseNeedsRequest(withoutRequest: readonly CommitmentKind[]): boolean {
  return withoutRequest.some((k) => REQUEST_BACKED.includes(k));
}

/**
 * M7.5.89: a transferência é só por um problema que o hóspede relatou? Risco, pedido formal, pergunta com botões, dano visto
 * em foto e caso que já está aberto têm caminho próprio e ficam de fora.
 */
export function isProblemHandoff(d: ModelDecision): boolean {
  const { intents, formalChangeRequests } = decisionSignals(d);
  return (
    d.handoff.needed &&
    intents.includes("problem_report") &&
    !intents.includes("emergency") &&
    formalChangeRequests.length === 0 &&
    !d.teamDecision &&
    !diagnosisNeedsTeam(d.visualDiagnosis) &&
    d.caseRelation !== "related"
  );
}

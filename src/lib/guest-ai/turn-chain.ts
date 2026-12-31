/**
 * F2-B · B2.3 — ENCADEAMENTO FAIL-CLOSED do turno da ConciergeIA Guest.
 *
 * Coordena, numa ordem fixa e declarada, as 11 etapas que vão do turno validado até a decisão final:
 *   1 turno validado → 2 contexto → 3 dossiê → 4 histórico → 5 FreeTextGuard → 6 compositor →
 *   7 saída do modelo → 8 parser → 9 validador estrutural → 10 validador semântico → 11 decisão final.
 * Cada etapa declara pré-condições, resultado e condições de recusa (`CHAIN_STAGES`). Uma falha em
 * etapa crítica NUNCA vira aprovação implícita: a cadeia termina em `refused` ou `technical_error`,
 * sem texto ao hóspede, sem ação e sem "resposta de cortesia" substituta.
 *
 * Isolamento (diretriz B2.3 §2):
 *  - NÃO está ligada ao Orchestrator nem ao slot (`NO_COMPOSER` segue o padrão; teste estático);
 *  - NÃO importa o Gateway nem provedor algum: a saída do modelo chega por `deps.generate`, injetado
 *    (nos testes, um gerador falso). Nada é enviado: todo resultado é `delivery: "not_sent"`;
 *  - NÃO escreve nada e não cria persistência; a auditoria é um evento por lista branca, sem texto.
 *
 * Classificações distintas (§7): `reply` (texto aprovado, não enviado), `silence` (decisão legítima
 * de não responder), `human_action` (só encaminhamento, sem texto ao hóspede), `refused` (recusa de
 * composição ou de saída por política) e `technical_error` (exceção, prazo, falha de leitura). A
 * situação da conversa (chamado já existente, emergência, necessidade humana) vem à parte e nunca
 * transforma uma recusa em autorização para outra ação.
 */
import type { PendingReply } from "@/lib/guest-ai-incidents/pending-reply.server";
import { hasCredentialMarker, requestedAreRegistered } from "@/lib/guest-ai/credential-delivery";
import { isInformationOnlyHandoff, isProblemHandoff, promiseNeedsRequest } from "@/lib/guest-ai/orchestrator/handoff-scope";
import { isConductBlock, onlyConductBlocked, reviewedBlocks, type ConductBlock, type Suspicion, type SuspicionBlock, type TextContext } from "@/lib/guest-ai/validation/commitment-text";
import { decisionWithoutDelivery } from "@/lib/guest-ai/partial-reply";
import { findCalendarCollisions } from "@/lib/guest-ai/calendar-occupancy";
import { declaredOther } from "@/lib/guest-ai/validation/name-claims";
import { checkStayClaims } from "@/lib/guest-ai/validation/stay-claims";
import type { CityEventsLoad } from "./data/city-events.server";
import type { LivingDocumentLoad } from "./learning/learning";
import {
  CURRENT_DECISION_VERSION,
  UNIT_REFS_DECISION_VERSION,
  CREDENTIAL_DECISION_VERSION,
  TURN_MAX_DEADLINE_MS,
  decisionSignals,
  type CommitmentKind,
  type ComposedPrompt,
  type ConversationContext,
  type DecisionContractVersion,
  type HandoffUrgency,
  type IntentCategory,
  type ModelCaseRelation,
  type ModelDecision,
  type Strategy,
  type ValidationBlock,
  type ValidationReport,
} from "@/lib/guest-ai/orchestrator/contracts";
import { DECISION_PARSER_VERSION, parseDecisionText, type DecisionParseErrorCode } from "@/lib/guest-ai/orchestrator/decision";
import { resolveCaseOwnership, type CaseOwnership } from "@/lib/guest-ai/orchestrator/case-ownership";
import { onlyMilestoneRecordBlocked, validateDecision } from "@/lib/guest-ai/validation/output-validator";
import { currentGuestBatch, currentGuestEvidence, quotedInCurrentTurn } from "@/lib/guest-ai/ops/policy";
import { dropFormalIntentWithoutReservation, reconcileDecision, type ReconcileContext } from "@/lib/guest-ai/validation/reconcile";
import {
  apartmentFromDossierRow,
  buildTurnUnitRegistry,
  unitRegistryCounts,
  type BuildUnitRegistryInput,
  type TurnUnitRegistry,
  type UnitRegistryDossier,
} from "@/lib/guest-ai/validation/unit-registry";
import type { UnitCheckSummary } from "@/lib/guest-ai/validation/unit-mentions";
import {
  UnitHandleTable,
  buildTurnUnitRegistryV7,
  unitRegistryV7Counts,
  type TurnUnitRegistryV7,
} from "@/lib/guest-ai/validation/unit-registry-v7";
import {
  renderedAsV6,
  validateAndRenderUnitRefsV7,
  type UnitRefsV7Telemetry,
} from "@/lib/guest-ai/validation/unit-refs-v7";
import type { UnitV7PromptItem } from "@/lib/guest-ai/composer";
import type { PortfolioEvidence } from "@/lib/guest-ai/tools/contracts";
import {
  SEMANTIC_VALIDATOR_VERSION,
  onlyMilestoneSemanticBlocked,
  validateSemantics,
  type AvailabilityStatus,
  type SemanticBlock,
  type SemanticDossierView,
  type SemanticReport,
} from "@/lib/guest-ai/validation/semantic-validator";
import { COMPOSER_VERSION, composeTurnPrompt, type ComposeResult, type ComposeUnavailableReason, type FreeTextGuard } from "@/lib/guest-ai/composer";
import type { HistoryEntry, HistoryResult } from "@/lib/guest-ai/history";
import { composeWithinBudget, contextFitCode, contextSizeCode, type ContextFit } from "@/lib/guest-ai/context-fit";
import { buildGuestProfileContext, type GuestProfileContext } from "@/lib/guest-ai/context/guest-profile";
import type { GuestProfileLoad } from "@/lib/guest-ai/data/guest-profile.server";
import type { AvailabilityState, PropertyDossier } from "@/lib/guest-ai/dossier/contracts";
import { isIssued } from "@/lib/guest-ai/trust";
import { deriveHumanOwnership, type ConversationOwnershipRow, type HumanOwnershipSnapshot } from "@/lib/guest-ai/orchestrator/case-ownership";
import { isIssuedBatch, type GuestMessageBatch } from "@/lib/guest-ai/batch/message-batch";
import { resolveSenderIdentity, type SenderIdentity, type SenderIdentitySource } from "@/lib/guest-ai/policy/sender-identity";
import { evaluateTeamTopic, PROBLEM_STILL_OPEN_NOTE, RELAY_ALREADY_SAID_NOTE, teamOwnedIncidentIds, teamStatusCase, withoutClosedCases, type ClosedBy, type TeamTopicVerdict } from "@/lib/guest-ai/policy/team-topic";
import type { NeedsPerson } from "@/lib/guest-ai-incidents/contracts";
import { deriveHumanPause, type HumanPauseSource, type HumanPauseState } from "@/lib/guest-ai/policy/human-pause";
import {
  checkRequestedEarlyCheckin,
  checkRequestedLateCheckout,
  evaluateStayAuthorizations,
  unavailableStayAuthorizations,
  type StayAuthorizationInput,
  type StayAuthorizations,
} from "@/lib/guest-ai/policy/stay-authorizations";
import { GUEST_SURFACES, type StayPhase, type ValidatedTurn } from "@/lib/guest-ai/types";
import type { BudgetConfig } from "@/lib/guest-ai/budget";

export const TURN_CHAIN_VERSION = "chain.2026-11-03.3";
/** Versão do validador estrutural (o arquivo B1/B2.1/B2.3 `output-validator.ts`). */
export const STRUCTURAL_VALIDATOR_VERSION = "structural.2026-11-03.3";
/** Prazo padrão de cada etapa assíncrona (leitura e modelo). O turno inteiro respeita o teto de 15 s (`TURN_MAX_DEADLINE_MS`). */
export const CHAIN_STAGE_TIMEOUT_MS = 5_000;
/** Teto absoluto que um chamador pode pedir para o turno inteiro (IA/slot, 10/11/2026). */
export const TURN_DEADLINE_CEILING_MS = 45_000;

// Conferência de tipos em compilação: o espelho do validador semântico = o estado do dossiê.
type _AvailabilityMirror = AvailabilityState["status"] extends AvailabilityStatus ? (AvailabilityStatus extends AvailabilityState["status"] ? true : never) : never;
const _availabilityMirror: _AvailabilityMirror = true;
void _availabilityMirror;

// ─────────────────────────── Etapas, pré-condições e recusas ───────────────────────────

export const CHAIN_STAGE_IDS = [
  "turn",
  "context",
  "dossier",
  "history",
  "guard",
  "compose",
  "model_output",
  "parse",
  "structural_validation",
  "semantic_validation",
  "final_decision",
] as const;
export type ChainStageId = (typeof CHAIN_STAGE_IDS)[number];

/** Códigos de recusa por POLÍTICA (não são erro técnico). */
export type ChainRefusalCode =
  // turno
  | "turn_not_validated"
  | "trace_invalid"
  // contexto
  | "context_incomplete"
  | "tenant_unknown"
  | "property_tenant_mismatch"
  | "property_identity_mismatch"
  | "conversation_identity_mismatch"
  | "reservation_conversation_mismatch"
  | "credentials_present"
  | "internal_audience"
  | "context_inconsistent"
  | "credential_policy_inconsistent"
  // B2.4 — atendimento humano: pausa EXPLÍCITA da IA pela equipe; estado de atendimento ilegível
  | "ai_paused_by_team"
  | "human_ownership_inconsistent"
  // B2.5 — lote de mensagens e pausa
  | "batch_not_validated"
  | "batch_scope_mismatch"
  | "batch_turn_mismatch"
  | "batch_history_mismatch"
  | "batch_contains_paused_messages"
  | "reply_during_pause"
  | "paused_decision_invalid"
  // dossiê
  | "dossier_out_of_scope"
  | "dossier_internal_audience"
  // histórico
  | "history_unavailable"
  | "history_scope_mismatch"
  // guard
  | "guard_missing"
  | "guard_failed"
  | "guard_ambiguous"
  | "guard_blocked"
  // composição
  | "compose_unavailable"
  | "compose_over_budget"
  | "grounding_unverifiable"
  // parser
  | `parse_${DecisionParseErrorCode}`
  // validadores
  | "structural_block"
  | "structural_validator_invalid"
  | "semantic_block"
  | "semantic_validator_invalid"
  // decisão final (defesa redundante: incoerência que escapou às camadas anteriores)
  | "final_inconsistent"
  // UX-8 v2: chaves v7 e v8 ligadas juntas, ou catálogo de credenciais incoerente com a chave do turno (fail-closed)
  | "credential_decision_config_conflict";

/** Códigos de erro TÉCNICO (exceção, prazo, leitura). Nunca viram resposta. */
export type ChainTechnicalCode =
  | "stage_timeout"
  | "stage_aborted"
  | "stage_failed"
  | "model_call_failed"
  | "validator_exception"
  // Etapa 2.1B · Fase 2 (só v7): o sistema não conseguiu renderizar um marcador já validado (fail-closed, sem retry)
  | "unit_render_failed";

export interface ChainStageSpec {
  order: number;
  id: ChainStageId;
  critical: true;
  preconditions: readonly string[];
  result: string;
  refusals: readonly string[];
}

/** Especificação declarativa da cadeia (fonte única para documentação e testes). */
export const CHAIN_STAGES: readonly ChainStageSpec[] = Object.freeze(([
  { order: 1, id: "turn", critical: true, preconditions: ["ValidatedTurn emitido por validateTurnScope (registro trust.ts)", "traceId opaco válido"], result: "turno confiável (conversa, mensagem, imóvel, tenant, reserva declarada)", refusals: ["turn_not_validated", "trace_invalid"] },
  { order: 2, id: "context", critical: true, preconditions: ["turno validado", "leitura concluída no prazo"], result: "ConversationContext íntegro e do mesmo escopo do turno; atendimento humano por assunto e autorizações formais de horário verificados (B2.4)", refusals: ["context_incomplete", "tenant_unknown", "property_tenant_mismatch", "property_identity_mismatch", "conversation_identity_mismatch", "reservation_conversation_mismatch", "credentials_present", "internal_audience", "context_inconsistent", "credential_policy_inconsistent", "human_ownership_inconsistent", "ai_paused_by_team", "stage_timeout", "stage_failed"] },
  { order: 3, id: "dossier", critical: true, preconditions: ["contexto íntegro", "dossiês emitidos pelo loader (opcional)"], result: "dossiê principal + candidatos do mesmo tenant, só públicos", refusals: ["dossier_out_of_scope", "dossier_internal_audience", "stage_timeout", "stage_failed"] },
  { order: 4, id: "history", critical: true, preconditions: ["contexto íntegro"], result: "histórico integral da mesma conversa até a mensagem atual", refusals: ["history_unavailable", "history_scope_mismatch", "stage_timeout", "stage_failed"] },
  { order: 5, id: "guard", critical: true, preconditions: ["guard com scan", "canário removido", "cada texto safe, ou sanitized com re-varredura confirmatória"], result: "todo texto livre saneado", refusals: ["guard_missing", "guard_failed", "guard_ambiguous", "guard_blocked"] },
  { order: 6, id: "compose", critical: true, preconditions: ["etapas 1–5 aprovadas", "orçamento respeitado"], result: "prompt (system + 1 user) com ids citáveis", refusals: ["compose_unavailable", "compose_over_budget", "grounding_unverifiable", "credential_decision_config_conflict"] },
  { order: 7, id: "model_output", critical: true, preconditions: ["prompt composto", "gerador injetado (nunca o Gateway nesta fase)"], result: "texto bruto da saída", refusals: ["model_call_failed", "stage_timeout"] },
  { order: 8, id: "parse", critical: true, preconditions: ["saída textual"], result: `decisão tipada no contrato v${CURRENT_DECISION_VERSION}`, refusals: ["parse_*"] },
  { order: 9, id: "structural_validation", critical: true, preconditions: ["decisão tipada", "ids citáveis disponíveis"], result: "estrutura, credenciais, fundamento, posse humana, silêncio e marcos coerentes", refusals: ["structural_block", "structural_validator_invalid", "validator_exception"] },
  { order: 10, id: "semantic_validation", critical: true, preconditions: ["validação estrutural aprovada"], result: "compromissos autorizados, alteração com rota, alternativas fundamentadas, marcos compatíveis, saída sem segredo", refusals: ["semantic_block", "semantic_validator_invalid", "validator_exception"] },
  { order: 11, id: "final_decision", critical: true, preconditions: ["etapas 1–10 aprovadas"], result: "reply | silence | human_action (nada é enviado)", refusals: ["final_inconsistent"] },
] satisfies ChainStageSpec[]).map((s) => Object.freeze(s)));

// ─────────────────────────── Resultado ───────────────────────────

export interface ChainSituation {
  /** Ação humana requerida pela decisão (encaminhamento estruturado). */
  humanAction: { needed: boolean; urgency: HandoffUrgency | null };
  /** Relação com chamado humano JÁ existente (nunca bloqueio global). */
  existingCase: "none" | "related" | "independent" | "ambiguous" | "new";
  emergency: boolean;
  intents: IntentCategory[];
  /** M7.5.24: presente só quando algum assunto da conversa está com uma pessoa da equipe. */
  teamTopic?: TeamTopicVerdict;
  /** O único chamado aberto a que a IA ligou a mensagem (`related`); com mais de um não se sabe qual. */
  relatedCaseId?: string;
}

/** Auditoria por LISTA BRANCA: códigos, versões, contagens e duração. Nenhum texto. */
export interface ChainAudit {
  event: "guest_ai.chain";
  chainVersion: string;
  traceId: string | null;
  outcome: ChainOutcome["kind"];
  stage: ChainStageId;
  code: string | null;
  category: "reply" | "silence" | "human_action" | "paused" | "urgent_internal_alert" | "refusal" | "technical_error";
  contractVersion: DecisionContractVersion;
  decisionVersion: DecisionContractVersion | null;
  parserVersion: string;
  structuralValidatorVersion: string;
  semanticValidatorVersion: string;
  composerVersion: string;
  guard: { id: string; version: string } | null;
  structuralBlocks: ValidationBlock[];
  semanticBlocks: SemanticBlock[];
  durationMs: number;
  stagesCompleted: ChainStageId[];
  /** B2.4 — duração por etapa (ms). `guard` = tempo acumulado do FreeTextGuard (entrada e saída). */
  timings: Partial<Record<ChainTimingId, number>>;
  interruption: "none" | "timeout" | "aborted";
  /** B2.4 — resumo da decisão (só enums, contagens e booleanos). `null` antes do parser. */
  decision: ChainDecisionSummary | null;
  /** B2.4 — resultado das verificações de segurança (só códigos e contagens). */
  checks: ChainSecurityChecks;
}

export const CHAIN_TIMING_IDS = ["context", "dossier", "history", "scope_check", "stay_authorizations", "human_ownership", "human_pause", "sender_identity", "guard", "compose", "model_output", "parse", "structural_validation", "semantic_validation", "final_decision"] as const;
export type ChainTimingId = (typeof CHAIN_TIMING_IDS)[number];

export interface ChainDecisionSummary {
  shouldReply: boolean;
  strategy: Strategy;
  intents: IntentCategory[];
  commitmentKinds: string[] | null;
  unauthorizedKinds: string[];
  handoff: { needed: boolean; urgency: HandoffUrgency | null };
  caseRelation: ModelCaseRelation;
  credentialIntent: "none" | "would_deliver";
  milestone: string | null;
  /** Transfere só por causa de um problema relatado: sem emergência, pedido formal, pergunta com botões, dano em foto nem caso já aberto (M7.5.89). */
  problemHandoff?: true;
}

export interface ChainSecurityChecks {
  context: "ok" | ChainRefusalCode | "not_run";
  dossierScope: "ok" | "not_provided" | ChainRefusalCode | "not_run";
  guard: { safe: number; sanitized: number; ambiguous: number; blocked: number } | null;
  credentialPolicy: "allow" | "deny" | null;
  stayAuthorizations: { earlyCheckin: string; lateCheckout: string } | null;
  humanOwnership: string | null;
  sourceConflicts: number;
  unknownFacts: number;
  /** B2.5 — lote (id técnico e tamanho), identidade de envio, horários prometidos, texto e pausa. */
  batch: { batchId: string; size: number } | null;
  senderIdentity: { status: SenderIdentity["status"]; source: SenderIdentity["source"]; reason: SenderIdentity["reason"] } | null;
  promisedTimes: Array<{ kind: string; result: "valid" | "invalid_commitment_time"; authorizationSource: string | null }>;
  text: { language: string; detectedKinds: string[]; undeclaredKinds: string[] } | null;
  pause: "not_evaluated" | "active" | "inactive";
  /** B3.2 — pausa derivada do histórico (persistidas + brutos + coluna). */
  derivedPause: "not_evaluated" | HumanPauseState["state"];
  alert: "none" | "raised" | "insufficient_evidence";
  /** M7.5.24 · etapa 2 — o que saiu do prompt para caber no teto (só contagens). `null` = o contexto inteiro coube. */
  contextFit?: ContextFit | null;
  /** Só medição: caracteres de cada parte do que foi ao modelo (`contextSizeCode`). Só números. */
  contextSize?: string;
  /** M7.5.106 (etapa 2), só medição: contagens da leitura e motivo da ida à equipe, em código fechado. */
  interpretation?: string;
  /** M7.5.20 (parte 2): noites acusadas que a declaração, conferida no calendário, explicou. Só datas. */
  stayCleared?: string[];
  /** M7.5.48: condução apontada pela leitura por palavra que não segurou a resposta. Só códigos. */
  conductWarnings?: ConductBlock[];
  /** M7.5.53: suspeita de palavra que a IA releu, avisada, e manteve. Só códigos. */
  wordWarnings?: SuspicionBlock[];
  /** M7.5.91: o que a tentativa afirmou como fato consumado sem prova. Só códigos. */
  unprovenDone?: CommitmentKind[];
  /** M7.5.40: intenção `formal_change_request` sem tipo de pedido retirada numa consulta sem reserva. */
  formalIntentDropped?: boolean;
  /** M7.5.35: marco retirado da decisão porque o registro dele não se sustentava; a resposta seguiu e nada foi baixado. */
  milestoneDropped?: { kind: string; blocks: Array<ValidationBlock | SemanticBlock>; code: "evidence_not_guest" | "evidence_not_current" | null };
  /**
   * Etapa 2.1B (Fase 1) — registro de unidades do turno e checagem do texto: SÓ contagens e códigos (nunca nomes,
   * links, ids de imóvel nem texto). `null` = não chegou à etapa.
   */
  units?: {
    registry: NonNullable<ReturnType<typeof unitRegistryCounts>>;
    portfolioEvidence: number;
    check: UnitCheckSummary | null;
    /** Etapa 2.1B · Fase 2: só com a chave v7 ligada (contagens; nunca nomes, ids nem URLs). */
    v7?: {
      registry: NonNullable<ReturnType<typeof unitRegistryV7Counts>>;
      telemetry: UnitRefsV7Telemetry | null;
    };
  } | null;
}

interface NotSent {
  delivery: "not_sent";
  effectsExecuted: false;
}

/** B2.5 — preparação de despacho: identidade de envio resolvida/validada ≠ autorização ≠ envio. */
export interface DispatchPreparation {
  senderIdentity: SenderIdentity | null;
  /** Nunca concedida na B2.5 (porta de efeito explícita só na B3). */
  sendAuthorization: "not_granted";
  state: "blocked_sender_identity" | "awaiting_send_authorization";
}

/** B2.5 — intenção estruturada de alerta interno urgente (emergência com IA pausada). Nada é notificado. */
export interface UrgentInternalAlert {
  kind: "urgent_internal_alert";
  priority: "critical";
  conversationId: string;
  propertyId: string;
  tenantId: string;
  /** Mensagens do hóspede que sustentam a classificação (ids citáveis do histórico). */
  evidenceRefs: string[];
  notified: false;
  delivery: "not_sent";
  effectsExecuted: false;
}

/** Rascunho barrado para a auditoria (puro): o texto só vai se o guard disser que é seguro. */
export function blockedDraft(
  reply: string,
  blocks: readonly string[],
  kinds: readonly string[],
  guard: { scan(t: string): { status: string; text: string; findings: readonly unknown[] } } | null,
): { reply: string | null; blocks: string[]; kinds: string[] } {
  let safe: string | null = null;
  const text = (reply ?? "").trim();
  if (text && guard) {
    try {
      const r = guard.scan(text);
      // `safe` = texto original; `sanitized` = texto com o segredo já trocado pelo marcador (caso Gleici, 17/11/2026:
      // o rascunho barrado sumia da auditoria por qualquer achado da varredura)
      if (r && r.status === "safe" && r.text === text && r.findings.length === 0) safe = text.slice(0, 2_000);
      else if (r && r.status === "sanitized" && r.text) safe = r.text.slice(0, 2_000);
    } catch {
      safe = null;
    }
  }
  return { reply: safe, blocks: [...new Set(blocks)].slice(0, 12), kinds: [...new Set(kinds)].slice(0, 12) };
}

/** Desfecho que o turno pode usar como resposta (M7.5.48). */
export type DeliverableOutcome = Extract<ChainOutcome, { kind: "reply" | "human_action" }>;

export type ChainOutcome =
  | ({
      kind: "reply";
      text: string;
      strategy: Strategy;
      decision: ModelDecision;
      situation: ChainSituation;
      dispatch: DispatchPreparation;
      audit: ChainAudit;
      /** M7.5.17 (etapa C): a IA declarou atendidas TODAS as mensagens que estavam sem resposta. */
      pendingReplyAnswered?: PendingReply;
      /** Itens do Documento Vivo em que a resposta se apoiou (ex.: `regional:<uuid>`). */
      livingUsed?: string[];
      /** M7.1-CREDS-01: o que segue ao hóspede se a credencial faltar no envio. Já passou pelos mesmos validadores. */
      textWithoutCredentials?: string;
      /** M7.5.90: o texto promete ação ou retorno da equipe; o encaminhamento não pode ser descartado como dúvida. */
      promiseNeedsRequest?: true;
    } & NotSent)
  | ({ kind: "paused"; situation: ChainSituation; audit: ChainAudit } & NotSent)
  | ({ kind: "urgent_internal_alert"; alert: UrgentInternalAlert; situation: ChainSituation; audit: ChainAudit } & NotSent)
  | ({ kind: "silence"; decision: ModelDecision; situation: ChainSituation; audit: ChainAudit } & NotSent)
  | ({ kind: "human_action"; question: string; decision: ModelDecision; situation: ChainSituation; audit: ChainAudit } & NotSent)
  | ({
      kind: "refused";
      stage: ChainStageId;
      code: ChainRefusalCode;
      situation: ChainSituation | null;
      audit: ChainAudit;
      /**
       * Resposta barrada pelos validadores (17/11/2026, auditoria): texto que o modelo escreveu e os bloqueios, para
       * a auditoria ver POR QUE foi barrada. Só existe quando o guard de saída diz que o texto é seguro (sem
       * credencial); caso contrário fica `null`.
       */
      blocked?: { reply: string | null; blocks: string[]; kinds: string[] };
      /**
       * Etapa 2.1B — formas canônicas das unidades recusadas NESTA tentativa. Só em memória: o turno as reduz a hash
       * truncado para a auditoria (`blocked_detail`); nunca vão a `audit`, ao log, ao prompt nem à nota corretiva.
       */
      unitRejected?: string[];
      /** M7.5.20: noites (AAAA-MM-DD) que `text_calendar_collision` acusou NESTA tentativa; só datas, para o rastro. */
      collisionNights?: string[];
      /**
       * M7.5.48: a recusa é só de condução (jeito de falar) e esta é a resposta que ela segurou, já validada por inteiro
       * em autoridade e fato, com as ações e marcos DELA. O turno a entrega se a releitura não der outra. Só em memória.
       */
      conductReserve?: DeliverableOutcome;
      /** M7.5.53: suspeitas de palavra desta tentativa, só em memória, para reconhecer a mesma na próxima. */
      suspicions?: Suspicion[];
    } & NotSent)
  | ({ kind: "technical_error"; stage: ChainStageId; code: ChainTechnicalCode; audit: ChainAudit } & NotSent);

// ─────────────────────────── Dependências (todas injetadas) ───────────────────────────

export interface ChainDossiers {
  primary: PropertyDossier;
  candidates?: readonly PropertyDossier[];
}

export interface ChainDeps {
  loadContext: (turn: ValidatedTurn, signal: AbortSignal) => Promise<ConversationContext>;
  loadHistory: (turn: ValidatedTurn, signal: AbortSignal) => Promise<HistoryResult>;
  loadDossiers?: (turn: ValidatedTurn, signal: AbortSignal) => Promise<ChainDossiers | null>;
  /** M7.5.17 (etapa C): mensagens que ficaram sem resposta por falha da IA. Enriquecimento; nunca recusa o turno. */
  loadPendingReply?: (turn: ValidatedTurn, signal: AbortSignal) => Promise<PendingReply | null>;
  /** M7.5.92: das ocorrências lidas abertas neste turno, as que já foram encerradas. `null` = não deu para ler. */
  loadClosedIncidents?: (turn: ValidatedTurn, ids: readonly string[], signal: AbortSignal) => Promise<ReadonlyMap<string, ClosedBy> | null>;
  /** Gerador da saída do modelo. Nesta fase: SEMPRE um falso de teste (o módulo não importa o Gateway). */
  generate: (prompt: ComposedPrompt, signal: AbortSignal) => Promise<unknown>;
  /**
   * Etapa 2.1B — evidência de unidades do `query_portfolio` entregue ao modelo NESTA tentativa (o gerador da tentativa;
   * lida logo depois de `generate`). Ausente ⇒ nenhuma unidade do portfólio no registro.
   */
  unitEvidence?: () => readonly PortfolioEvidence[];
  guard: FreeTextGuard | null;
  /**
   * B2.4 — fonte das autorizações de horário (R6; entrada antecipada sem fonte). A identidade
   * (imóvel, reserva) e o instante vêm SEMPRE do turno/cadeia, nunca desta fonte. Ausente ou falha
   * ⇒ nada autorizado (não recusa o turno: só impede promessas).
   */
  loadStayAuthorizationSource?: (turn: ValidatedTurn, signal: AbortSignal) => Promise<Omit<StayAuthorizationInput, "turn" | "now" | "lookup">>;
  /** B2.5 — fontes da identidade de envio (preferência, gêmeos, contas). Falha ⇒ não resolvida. */
  loadSenderIdentitySource?: (turn: ValidatedTurn, signal: AbortSignal) => Promise<SenderIdentitySource>;
  /**
   * Memória do hóspede recorrente — perfil canônico (só leitura). Enriquecimento: falha ou ausência ⇒
   * `indisponivel` no prompt, nunca recusa o turno. Cancelamento externo continua encerrando o turno.
   */
  loadGuestProfile?: (turn: ValidatedTurn, signal: AbortSignal) => Promise<GuestProfileLoad>;
  /** Etapa 4: Documento Vivo (aprendizados aprovados do imóvel). Enriquecimento: falha não derruba o turno. */
  loadLivingDocument?: (turn: ValidatedTurn, signal: AbortSignal) => Promise<LivingDocumentLoad>;
  /**
   * Pilar 1 (06/11/2026) — eventos da Home do guia para a cidade do imóvel (só leitura). Enriquecimento:
   * falha ⇒ bloco `indisponivel` (a IA admite não saber), nunca recusa o turno.
   */
  loadCityEvents?: (turn: ValidatedTurn, signal: AbortSignal) => Promise<CityEventsLoad>;
  /**
   * B3.2 — fontes da pausa humana DERIVADA (mensagens gravadas + webhooks brutos + coluna). Pausa
   * ativa, indeterminada ou desconhecida (inclusive falha de leitura) ⇒ mesmo VETO da pausa da equipe.
   */
  loadHumanPause?: (turn: ValidatedTurn, signal: AbortSignal) => Promise<HumanPauseSource>;
  /** B2.4 — estado do atendimento humano da conversa. Falha ⇒ erro técnico (fail-closed). */
  loadConversationOwnership?: (turn: ValidatedTurn, signal: AbortSignal) => Promise<ConversationOwnershipRow | null>;
  budget?: BudgetConfig;
  stageTimeoutMs?: number;
  /** Teto TOTAL do turno (padrão `TURN_MAX_DEADLINE_MS`, 15 s; a IA pede até 30 s). */
  turnDeadlineMs?: number;
  /** Teto do prazo quando a etapa de geração pode ter dois modelos em sequência. Ausente = `TURN_DEADLINE_CEILING_MS`. */
  turnDeadlineCeilingMs?: number;
  /** B2.5 — cancelamento externo: aborta a etapa em curso e encerra em `stage_aborted` (sem texto). */
  signal?: AbortSignal;
  now?: () => number;
  /**
   * M7.5.91 — a reserva continua como estava quando esta tentativa leu o contexto? Só chamada quando a resposta afirma que
   * a reserva já foi alterada. Leitura que falha ou retrato diferente ⇒ falso, e a frase perde a prova. Ausente ⇒ sem prova.
   */
  reservationUnchanged?: (signal: AbortSignal) => Promise<boolean>;
  schedule?: (fn: () => void, ms: number) => () => void;
  log?: (audit: ChainAudit) => void;
  /** Só para testes de fail-closed: substitui um validador por outro (inclusive um quebrado). */
  validators?: {
    structural?: typeof validateDecision;
    semantic?: typeof validateSemantics;
  };
}

export interface ChainInput {
  turn: ValidatedTurn;
  traceId: string;
  /** B2.5 — lote fechado de mensagens consecutivas do hóspede (emitido por `buildGuestMessageBatch`). */
  batch?: GuestMessageBatch | null;
  /** Nova tentativa: códigos fechados do que barrou a anterior. */
  retryNote?: string | null;
  /**
   * Etapa 2.1B · Fase 2 — chave `GUEST_AI_UNIT_REFS_V7` CAPTURADA UMA VEZ POR TURNO (em `generate.server.ts`) e repetida
   * em todas as tentativas do turno: prompt, parser, registro, validação e renderização operam na mesma versão. Ausente
   * ou `false` ⇒ v6 e Fase 1 exatamente como homologadas.
   */
  unitRefsV7?: boolean;
  /**
   * UX-8 v2 — chave `GUEST_AI_CREDENTIAL_DECISION` CAPTURADA UMA VEZ POR TURNO (como a v7). Ligada ⇒ contrato v8 (a IA
   * declara `credentialDecision`; o código só autoriza). Desligada ou ausente ⇒ contrato e seleção antigos, inalterados.
   */
  credentialDecision?: boolean;
  /**
   * M7.5.20 (parte 2) — chave `GUEST_AI_STAY_CLAIMS` CAPTURADA UMA VEZ POR TURNO (ligada por padrão, M7.5.57). Ligada, a nova tentativa que segue uma
   * acusação de noite ocupada pede `stayClaims` e o código confere no calendário. Desligada ou ausente ⇒ nada muda.
   */
  stayClaims?: boolean;
  /**
   * Chave `GUEST_AI_RETRY_AT_END` CAPTURADA UMA VEZ POR TURNO (ligada por padrão): a correção da nova tentativa vai no
   * fim da mensagem. Desligada ou ausente ⇒ nas instruções de sistema, como antes.
   */
  retryAtEnd?: boolean;
  /** Ficha agrupada (`GUEST_AI_GROUPED_SHEET`, ligada por padrão), decidida UMA VEZ POR TURNO. */
  groupedSheet?: boolean;
  /** Roteiro por princípios, decidido uma vez por turno. */
  principlesPrompt?: boolean;
  /** Ficha sem ruído técnico (`GUEST_AI_COMPACT_SHEET`, desligada por padrão). */
  compactSheet?: boolean;
  /** M7.5.106 (etapa 2) — `GUEST_AI_INTERPRETATION` CAPTURADA UMA VEZ POR TURNO. Ausente ⇒ contrato anterior inteiro. */
  interpretation?: boolean;
  /**
   * M7.5.48: depois da releitura, bloqueio só de condução vira aviso no rastro (`checks.conductWarnings`) e a resposta
   * segue. Ausente ou `false` ⇒ ele ainda pede a releitura.
   */
  conductAsWarning?: boolean;
  /** O que o leitor de ocorrências já concluiu sobre esta mensagem; consultado, nunca esperado (M7.5.89). */
  problemReading?: (() => NeedsPerson | null) | undefined;
  /** M7.5.53: suspeitas de palavra que a IA já recebeu de volta neste turno (tipo e dados, nunca o texto). */
  reviewedSuspicions?: readonly Suspicion[];
}

const TRACE = /^[\w.:-]{1,80}$/;
const PHASES: readonly StayPhase[] = ["inquiry", "pre_stay", "in_stay", "post_checkout", "cancelled", "no_show", "unknown"];
const CREDENTIAL_PHASES: readonly StayPhase[] = ["pre_stay", "in_stay"];

class StageTimeout extends Error {}
class StageAborted extends Error {}

/**
 * Integridade do contexto contra o TURNO validado (etapa 2). Pura. `null` = íntegro.
 * Qualquer ausência em campo obrigatório ou divergência de identidade/escopo ⇒ recusa.
 */
export function checkContextIntegrity(turn: ValidatedTurn, ctx: ConversationContext | null | undefined): ChainRefusalCode | null {
  if (!ctx || typeof ctx !== "object" || !ctx.guest || typeof ctx.guest !== "object") return "context_incomplete";
  const g = ctx.guest;
  if (!g.property || !g.interlocutor || !g.access || !ctx.credentialPolicy || !ctx.humanOwnership || !Array.isArray(g.audiences) || !Array.isArray(g.openCases)) {
    return "context_incomplete";
  }
  if (typeof turn.tenantId !== "string" || !turn.tenantId || typeof g.property.tenantId !== "string" || !g.property.tenantId) return "tenant_unknown";
  if (g.property.tenantId !== turn.tenantId) return "property_tenant_mismatch";
  if (typeof g.property.id !== "string" || !g.property.id || g.property.id !== turn.propertyId) return "property_identity_mismatch";
  if (g.interlocutor.conversationId !== turn.conversationId || g.interlocutor.messageId !== turn.messageId || g.interlocutor.surface !== turn.surface) {
    return "conversation_identity_mismatch";
  }
  // Reserva: se o contexto traz estadia, ela é a reserva vinculada À CONVERSA (nunca outra).
  if (g.stay && g.stay.reservationId !== turn.reservationId) return "reservation_conversation_mismatch";
  if (g.credentials !== null || g.access.credentialsAllowed !== false) return "credentials_present";
  if ((g.audiences as readonly string[]).includes("I")) return "internal_audience";
  if (!PHASES.includes(g.phase) || !(GUEST_SURFACES as readonly string[]).includes(g.interlocutor.surface)) return "context_incomplete";
  if (ctx.credentialPolicy.decision !== "allow" && ctx.credentialPolicy.decision !== "deny") return "context_incomplete";
  if (g.stay && g.stay.phase !== g.phase) return "context_inconsistent";
  if (ctx.humanOwnership.openCaseCount !== ctx.humanOwnership.cases.length) return "context_inconsistent";
  if (ctx.credentialPolicy.decision === "allow" && (!g.stay || !CREDENTIAL_PHASES.includes(g.phase))) return "credential_policy_inconsistent";
  return null;
}

/** Dossiês: escopo do turno e audiência (a composição revalida emissão, imóvel e tenant). Pura. */
export function checkDossierScope(turn: ValidatedTurn, d: ChainDossiers | null): ChainRefusalCode | null {
  if (d === null) return null;
  if (!d || typeof d !== "object" || !d.primary) return "dossier_out_of_scope";
  const all = [d.primary, ...(Array.isArray(d.candidates) ? d.candidates : [])];
  for (const x of all) {
    if (!x || !Array.isArray(x.audiences)) return "dossier_out_of_scope";
    if ((x.audiences as readonly string[]).some((a) => a !== "P" && a !== "G")) return "dossier_internal_audience";
    if (x.tenantId !== turn.tenantId) return "dossier_out_of_scope";
  }
  if (d.primary.propertyId !== turn.propertyId || d.primary.role !== "primary") return "dossier_out_of_scope";
  return null;
}

/** Histórico: disponível e da MESMA conversa/mensagem do turno validado. Pura. */
export function checkHistoryScope(turn: ValidatedTurn, history: HistoryResult | null | undefined): ChainRefusalCode | null {
  if (!history || history.status !== "available") return "history_unavailable";
  if (history.conversationId !== turn.conversationId || history.currentMessageId !== turn.messageId) return "history_scope_mismatch";
  return null;
}

const COMPOSE_REASON: Readonly<Record<ComposeUnavailableReason, { stage: ChainStageId; code: ChainRefusalCode }>> = Object.freeze({
  credentials_present: { stage: "context", code: "credentials_present" },
  free_text_guard_missing: { stage: "guard", code: "guard_missing" },
  guard_failed: { stage: "guard", code: "guard_failed" },
  guard_ambiguous: { stage: "guard", code: "guard_ambiguous" },
  guard_blocked: { stage: "guard", code: "guard_blocked" },
  history_unavailable: { stage: "history", code: "history_unavailable" },
  context_scope_mismatch: { stage: "history", code: "history_scope_mismatch" },
  surface_invalid: { stage: "context", code: "context_incomplete" },
  dossier_scope_mismatch: { stage: "dossier", code: "dossier_out_of_scope" },
  compose_failed: { stage: "compose", code: "compose_unavailable" },
});

function isReport(v: unknown): v is ValidationReport {
  if (!v || typeof v !== "object") return false;
  const r = v as ValidationReport;
  return (r.verdict === "pass" || r.verdict === "block") && Array.isArray(r.blocks) && (r.verdict === "pass") === (r.blocks.length === 0);
}
function isSemanticReport(v: unknown): v is SemanticReport {
  if (!isReport(v)) return false;
  const r = v as unknown as SemanticReport;
  return Array.isArray(r.unauthorizedKinds);
}

const defaultSchedule = (fn: () => void, ms: number) => {
  const t = setTimeout(fn, ms);
  return () => clearTimeout(t);
};

/** M7.5.87: o trecho que o modelo citou está numa mensagem do hóspede deste turno? */
function withdrawalQuoted(d: ModelDecision, history: HistoryResult): boolean {
  if (!d.requestWithdrawn || history.status !== "available") return false;
  return quotedInCurrentTurn(history.entries, null, currentGuestBatch(history.entries).map((e) => e.ref), d.requestWithdrawn.quote);
}

function situationOf(d: ModelDecision, ownership: CaseOwnership): ChainSituation {
  const sig = decisionSignals(d);
  const existing: ChainSituation["existingCase"] =
    ownership.openCaseCount === 0 ? "none" : (d.caseRelation === "no_open_case" ? "ambiguous" : (d.caseRelation as Exclude<ModelCaseRelation, "no_open_case">));
  return {
    humanAction: { needed: d.handoff.needed, urgency: d.handoff.urgency },
    existingCase: existing,
    emergency: sig.intents.includes("emergency"),
    intents: [...sig.intents],
    ...(ownership.attribution === "single" && ownership.gate.caseId ? { relatedCaseId: ownership.gate.caseId } : {}),
  };
}

/**
 * B2.5 — o lote precisa ser o fim do histórico: todas as mensagens do lote presentes, do hóspede,
 * em ordem, e nenhuma mensagem de outro falante entre elas ou depois delas (nada já respondido).
 */
export function batchMatchesHistory(batch: GuestMessageBatch, history: HistoryResult): boolean {
  if (!history || history.status !== "available") return false;
  const entries = history.entries;
  const tail = entries.slice(entries.length - batch.size);
  if (tail.length !== batch.size) return false;
  return tail.every((e, i) => e.speaker === "guest" && e.messageId === batch.messages[i]!.id);
}

/** Horários oficiais LOCAIS (HH:MM, fuso IANA do imóvel) a partir da estadia validada. */
export function officialLocalTimes(ctx: ConversationContext): TextContext {
  const tz = ctx.guest.property.timezone ?? ctx.guest.stay?.timezone ?? null;
  const local = (iso: string | null | undefined) => {
    if (!iso || !tz) return null;
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return null;
    try {
      const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms));
      const h = parts.find((p) => p.type === "hour")?.value;
      const m = parts.find((p) => p.type === "minute")?.value;
      return h && m ? `${h}:${m}` : null;
    } catch {
      return null;
    }
  };
  const cal = ctx.guest.calendar;
  return {
    officialCheckin: local(ctx.guest.stay?.checkInAt),
    officialCheckout: local(ctx.guest.stay?.checkOutAt),
    calendar: cal && cal.status === "available" ? cal : null,
  };
}

export type PausedEvaluation =
  | { kind: "alert"; evidenceRefs: string[] }
  | { kind: "paused"; insufficientEvidence: boolean }
  | { kind: "refused"; code: "reply_during_pause" | "paused_decision_invalid" };

/**
 * M7.5.95: a IA respondeu apoiada na liberação de credenciais, não entregou nada e pediu algo à equipe. Com a lista do
 * cadastro lida e completa, o pedido é pela credencial que falta e nunca é descartado como dúvida de informação, a menos
 * que o cadastro prove ter o que ela pediu. Só fatos do turno; nenhuma leitura da fala do hóspede.
 */
function asksForMissingCredential(d: ModelDecision, ctx: ConversationContext): boolean {
  const labels = ctx.guest.credentialCatalog ? undefined : ctx.guest.access?.releasedLabels;
  if (!labels || labels.incomplete || ctx.credentialPolicy.decision !== "allow") return false;
  if (!d.handoff.needed || !d.handoff.question || d.credentialIntent !== "none" || hasCredentialMarker(d.reply)) return false;
  return d.groundedOn.includes("ctx:liberacao_credenciais") && !requestedAreRegistered(d.handoff.question, labels);
}

/**
 * B2.5 — decisão com a IA PAUSADA pela equipe (pura). A pausa é veto absoluto à resposta:
 *  - qualquer texto ao hóspede ⇒ `reply_during_pause` (recusa; nenhuma resposta);
 *  - emergência só vira alerta interno com encaminhamento URGENTE e evidência em mensagem do
 *    hóspede deste turno (ids `hist:guest:hN` do lote ou a mensagem atual); sem evidência ⇒ pausa;
 *  - reclamação/desconforto sem emergência ⇒ pausa (não é emergência);
 *  - a pergunta interna à equipe passa pelo guard (nenhum segredo).
 */
export function evaluatePausedDecision(
  d: ModelDecision,
  sourceIds: ReadonlySet<string> | null,
  batch: GuestMessageBatch | null,
  guard: Pick<FreeTextGuard, "scan"> | null,
): PausedEvaluation {
  if (d.reply.trim() !== "" || decisionSignals(d).shouldReply) return { kind: "refused", code: "reply_during_pause" };
  if (d.strategy !== "silence" && d.strategy !== "handoff") return { kind: "refused", code: "paused_decision_invalid" };
  if ((d.commitments ?? []).length > 0 || d.credentialIntent !== "none") return { kind: "refused", code: "paused_decision_invalid" };
  const emergency = decisionSignals(d).intents.includes("emergency");
  if (!emergency) return { kind: "paused", insufficientEvidence: false };
  if (!d.handoff.needed || d.handoff.urgency !== "high" || !d.handoff.question) return { kind: "paused", insufficientEvidence: true };
  try {
    const r = guard?.scan(d.handoff.question);
    if (!r || r.status !== "safe" || r.text !== d.handoff.question) return { kind: "refused", code: "paused_decision_invalid" };
  } catch {
    return { kind: "refused", code: "paused_decision_invalid" };
  }
  // Evidência: mensagens do hóspede deste turno (lote) citadas e existentes no prompt.
  const guestRefs = [...(sourceIds ?? [])].filter((id) => /^hist:guest:h\d+$/.test(id)).sort((a, b) => Number(a.split("h").pop()) - Number(b.split("h").pop()));
  const turnRefs = guestRefs.slice(guestRefs.length - (batch ? batch.size : 1));
  const evidence = d.groundedOn.filter((id) => turnRefs.includes(id));
  if (evidence.length === 0) return { kind: "paused", insufficientEvidence: true };
  return { kind: "alert", evidenceRefs: evidence };
}

/** Executa a cadeia. Nunca lança: toda falha vira `refused` ou `technical_error` (sem texto). */
export async function runTurnChain(input: ChainInput, deps: ChainDeps): Promise<ChainOutcome> {
  const rawNow = deps?.now ?? (() => Date.now());
  const now = () => {
    try {
      const v = rawNow();
      return typeof v === "number" && Number.isFinite(v) ? v : 0;
    } catch {
      return 0;
    }
  };
  const started = now();
  const schedule = deps?.schedule ?? defaultSchedule;
  const turnDeadline = Math.max(1, Math.min(deps?.turnDeadlineCeilingMs ?? TURN_DEADLINE_CEILING_MS, Math.floor(deps?.turnDeadlineMs ?? TURN_MAX_DEADLINE_MS)));
  const stageTimeout = Math.max(
    1,
    Math.min(Math.max(CHAIN_STAGE_TIMEOUT_MS * 3, turnDeadline), Math.floor(deps?.stageTimeoutMs ?? CHAIN_STAGE_TIMEOUT_MS)),
  );
  const traceId = typeof input?.traceId === "string" && TRACE.test(input.traceId) ? input.traceId : null;
  const completed: ChainStageId[] = [];
  let decisionVersion: DecisionContractVersion | null = null;
  let structuralBlocks: ValidationBlock[] = [];
  let semanticBlocks: SemanticBlock[] = [];
  const timings: Partial<Record<ChainTimingId, number>> = {};
  let interruption: ChainAudit["interruption"] = "none";
  let summary: ChainDecisionSummary | null = null;
  const checks: ChainSecurityChecks = {
    context: "not_run",
    dossierScope: "not_run",
    guard: null,
    credentialPolicy: null,
    stayAuthorizations: null,
    humanOwnership: null,
    sourceConflicts: 0,
    unknownFacts: 0,
    batch: null,
    senderIdentity: null,
    promisedTimes: [],
    text: null,
    pause: "not_evaluated",
    derivedPause: "not_evaluated",
    alert: "none",
    units: null,
  };
  const timeIt = <T>(id: ChainTimingId, fn: () => T): T => {
    const t0 = now();
    try {
      return fn();
    } finally {
      timings[id] = (timings[id] ?? 0) + Math.max(0, Math.round(now() - t0));
    }
  };
  const timeAsync = async <T>(id: ChainTimingId, fn: () => Promise<T>): Promise<T> => {
    const t0 = now();
    try {
      return await fn();
    } finally {
      timings[id] = (timings[id] ?? 0) + Math.max(0, Math.round(now() - t0));
    }
  };
  // FreeTextGuard cronometrado (mesma instância; só mede, não altera resultado).
  const rawGuard = deps?.guard ?? null;
  const timedGuard: FreeTextGuard | null =
    rawGuard && typeof rawGuard.scan === "function"
      ? { id: rawGuard.id, version: rawGuard.version, scan: (t, h) => timeIt("guard", () => rawGuard.scan(t, h)) }
      : null;
  const guardInfo = deps?.guard && typeof deps.guard.id === "string" && typeof deps.guard.version === "string" ? { id: deps.guard.id, version: deps.guard.version } : null;

  // Etapa 2.1B · Fase 2: versão do contrato DESTE turno (capturada uma vez pelo chamador; nunca relida aqui)
  const v7On = input?.unitRefsV7 === true;
  const v8On = input?.credentialDecision === true;
  const audit = (kind: ChainOutcome["kind"], stage: ChainStageId, code: string | null): ChainAudit => ({
    event: "guest_ai.chain",
    chainVersion: TURN_CHAIN_VERSION,
    traceId,
    outcome: kind,
    stage,
    code,
    category: kind === "refused" ? "refusal" : kind,
    contractVersion: v8On ? CREDENTIAL_DECISION_VERSION : v7On ? UNIT_REFS_DECISION_VERSION : CURRENT_DECISION_VERSION,
    decisionVersion,
    parserVersion: DECISION_PARSER_VERSION,
    structuralValidatorVersion: STRUCTURAL_VALIDATOR_VERSION,
    semanticValidatorVersion: SEMANTIC_VALIDATOR_VERSION,
    composerVersion: COMPOSER_VERSION,
    guard: guardInfo,
    structuralBlocks: [...structuralBlocks],
    semanticBlocks: [...semanticBlocks],
    durationMs: Math.max(0, Math.round(now() - started)),
    stagesCompleted: [...completed],
    timings: { ...timings },
    interruption,
    decision: summary ? { ...summary, intents: [...summary.intents], unauthorizedKinds: [...summary.unauthorizedKinds], commitmentKinds: summary.commitmentKinds ? [...summary.commitmentKinds] : null, handoff: { ...summary.handoff } } : null,
    checks: {
      ...checks,
      guard: checks.guard ? { ...checks.guard } : null,
      stayAuthorizations: checks.stayAuthorizations ? { ...checks.stayAuthorizations } : null,
      batch: checks.batch ? { ...checks.batch } : null,
      ...(checks.stayCleared?.length ? { stayCleared: [...checks.stayCleared] } : {}),
      ...(checks.conductWarnings?.length ? { conductWarnings: [...checks.conductWarnings] } : {}),
      ...(checks.wordWarnings?.length ? { wordWarnings: [...checks.wordWarnings] } : {}),
      ...(checks.unprovenDone?.length ? { unprovenDone: [...checks.unprovenDone] } : {}),
      contextFit: checks.contextFit ? { ...checks.contextFit, dropped: [...checks.contextFit.dropped] } : null,
      senderIdentity: checks.senderIdentity ? { ...checks.senderIdentity } : null,
      promisedTimes: checks.promisedTimes.map((p) => ({ ...p })),
      text: checks.text ? { ...checks.text, detectedKinds: [...checks.text.detectedKinds], undeclaredKinds: [...checks.text.undeclaredKinds] } : null,
      units: checks.units
        ? {
            registry: {
              ...checks.units.registry,
              bySource: { ...checks.units.registry.bySource },
              discarded: { ...checks.units.registry.discarded },
            },
            portfolioEvidence: checks.units.portfolioEvidence,
            check: checks.units.check ? { ...checks.units.check } : null,
            ...(checks.units.v7
              ? {
                  v7: {
                    registry: { ...checks.units.v7.registry, discarded: { ...checks.units.v7.registry.discarded } },
                    telemetry: checks.units.v7.telemetry ? { ...checks.units.v7.telemetry } : null,
                  },
                }
              : {}),
          }
        : null,
    },
  });
  const emit = <T extends ChainOutcome>(o: T): T => {
    try {
      deps?.log?.(o.audit);
    } catch {
      /* log nunca derruba a cadeia */
    }
    return o;
  };
  const NOT_SENT: NotSent = { delivery: "not_sent", effectsExecuted: false };
  const refuse = (stage: ChainStageId, code: ChainRefusalCode, situation: ChainSituation | null = null) =>
    emit({ kind: "refused", stage, code, situation, audit: audit("refused", stage, code), ...NOT_SENT });
  const technical = (stage: ChainStageId, code: ChainTechnicalCode) => emit({ kind: "technical_error", stage, code, audit: audit("technical_error", stage, code), ...NOT_SENT });

  const controller = new AbortController();
  const external = deps?.signal;
  /** Corrida contra o prazo da etapa; o sinal é abortado no estouro (a etapa deve parar). */
  const step = async <T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> => {
    if (controller.signal.aborted || external?.aborted) throw new StageAborted();
    // Prazo da etapa limitado ao que resta do teto TOTAL do turno (15 s).
    const remaining = Math.floor(turnDeadline - (now() - started));
    if (remaining <= 0) {
      controller.abort("turn_deadline");
      throw new StageTimeout();
    }
    const limit = Math.min(stageTimeout, remaining);
    let cancel: () => void = () => {};
    let onAbort: (() => void) | null = null;
    try {
      return await Promise.race([
        Promise.resolve().then(() => fn(controller.signal)),
        new Promise<never>((_, reject) => {
          if (!external) return;
          onAbort = () => {
            controller.abort("cancelled");
            reject(new StageAborted());
          };
          external.addEventListener("abort", onAbort, { once: true });
        }),
        new Promise<never>((_, reject) => {
          cancel = schedule(() => {
            controller.abort("stage_timeout");
            reject(new StageTimeout());
          }, limit);
        }),
      ]);
    } finally {
      cancel();
      if (onAbort) external?.removeEventListener("abort", onAbort);
    }
  };
  const failure = (stage: ChainStageId, e: unknown) => {
    if (e instanceof StageTimeout) interruption = "timeout";
    else if (e instanceof StageAborted) interruption = "aborted";
    return technical(stage, e instanceof StageTimeout ? "stage_timeout" : e instanceof StageAborted ? "stage_aborted" : stage === "model_output" ? "model_call_failed" : "stage_failed");
  };

  try {
    // 1) Turno validado
    const turn = input?.turn;
    if (!isIssued("turn", turn)) return refuse("turn", "turn_not_validated");
    if (!traceId) return refuse("turn", "trace_invalid");
    // B2.5 — lote: emitido, do mesmo escopo do turno, e o turno é a mensagem MAIS RECENTE do lote
    // (mensagens do mesmo lote nunca geram decisões independentes).
    const batch = input.batch ?? null;
    if (batch !== null) {
      if (!isIssuedBatch(batch)) return refuse("turn", "batch_not_validated");
      if (batch.conversationId !== turn.conversationId || batch.propertyId !== turn.propertyId || batch.tenantId !== turn.tenantId) return refuse("turn", "batch_scope_mismatch");
      if (batch.latestMessageId !== turn.messageId) return refuse("turn", "batch_turn_mismatch");
      checks.batch = { batchId: batch.batchId, size: batch.size };
    }
    completed.push("turn");

    // 2) Contexto
    let ctx: ConversationContext;
    try {
      ctx = await timeAsync("context", () => step((s) => deps.loadContext(turn, s)));
    } catch (e) {
      return failure("context", e);
    }
    const ctxProblem = timeIt("scope_check", () => checkContextIntegrity(turn, ctx));
    checks.context = ctxProblem ?? "ok";
    if (ctxProblem) return refuse("context", ctxProblem);
    checks.credentialPolicy = ctx.credentialPolicy.decision;

    // B2.4 — atendimento humano por assunto (quando a fonte é fornecida; falha ⇒ fail-closed).
    let humanOwnership: HumanOwnershipSnapshot | null = null;
    if (deps.loadConversationOwnership) {
      let row: ConversationOwnershipRow | null;
      try {
        row = await timeAsync("human_ownership", () => step((s) => deps.loadConversationOwnership!(turn, s)));
      } catch (e) {
        return failure("context", e);
      }
      humanOwnership = deriveHumanOwnership(row && row.id === turn.conversationId ? row : null, new Date(now()).toISOString());
      checks.humanOwnership = humanOwnership.state;
      if (humanOwnership.state === "unknown" || humanOwnership.active !== ctx.humanOwnership.openCaseCount > 0) return refuse("context", "human_ownership_inconsistent");
      // B2.5 — pausa explícita da equipe: VETO ABSOLUTO à resposta ao hóspede. A cadeia segue só
      // para CLASSIFICAR uma possível emergência (alerta interno estruturado); nunca responde no chat.
      checks.pause = humanOwnership.aiPausedByTeam ? "active" : "inactive";
    }
    // B3.2 — pausa derivada do histórico: a condição mais restritiva prevalece; ilegível = pausada.
    let derivedPause: HumanPauseState | null = null;
    if (deps.loadHumanPause) {
      const nowIso = new Date(now()).toISOString();
      try {
        const src = await timeAsync("human_pause", () => step((s) => deps.loadHumanPause!(turn, s)));
        derivedPause = deriveHumanPause({ ...src, now: nowIso });
      } catch (e) {
        if (e instanceof StageTimeout || deps.signal?.aborted) return failure("context", e);
        derivedPause = deriveHumanPause({ lookup: "failed", column: null, persisted: [], persistedComplete: false, raw: [], rawComplete: false, allowedSourcePropertyIds: null, now: nowIso });
      }
      checks.derivedPause = derivedPause.state;
      if (batch && derivedPause.pausedUntil !== null) {
        const until = Date.parse(derivedPause.pausedUntil);
        // Decisão 7: nenhuma mensagem do lote pode ser da pausa (nem igual ao limite).
        if (batch.messages.some((m) => !(Date.parse(m.createdAt) > until))) return refuse("context", "batch_contains_paused_messages");
      }
    }
    const paused = humanOwnership?.aiPausedByTeam === true || (derivedPause !== null && derivedPause.state !== "active");
    if (derivedPause && derivedPause.state !== "active") checks.pause = "active";
    else if (derivedPause && checks.pause === "not_evaluated") checks.pause = "inactive";

    // B2.4 — autorizações formais de horário (fonte indisponível ⇒ nada autorizado).
    let stayAuthorizations: StayAuthorizations | null = null;
    if (deps.loadStayAuthorizationSource) {
      try {
        const src = await timeAsync("stay_authorizations", () => step((s) => deps.loadStayAuthorizationSource!(turn, s)));
        stayAuthorizations = evaluateStayAuthorizations({ ...src, lookup: "ok", turn: { propertyId: turn.propertyId, reservationId: turn.reservationId }, now: new Date(now()).toISOString() });
      } catch (e) {
        if (e instanceof StageTimeout) return failure("context", e);
        stayAuthorizations = unavailableStayAuthorizations();
      }
      checks.stayAuthorizations = {
        earlyCheckin: stayAuthorizations.earlyCheckin.status === "authorized" ? "authorized" : stayAuthorizations.earlyCheckin.reason,
        lateCheckout: stayAuthorizations.lateCheckout.status === "authorized" ? "authorized" : stayAuthorizations.lateCheckout.reason,
      };
    }
    // B2.5 — identidade de envio (determinística; nunca escolhida pelo modelo). Só leitura.
    let senderIdentity: SenderIdentity | null = null;
    if (deps.loadSenderIdentitySource) {
      let src: SenderIdentitySource;
      try {
        src = await timeAsync("sender_identity", () => step((s) => deps.loadSenderIdentitySource!(turn, s)));
      } catch (e) {
        if (e instanceof StageTimeout) return failure("context", e);
        src = { lookup: "failed", conversationListingId: null, reservationListingId: null, listings: [], twins: [], prefs: [], accounts: [] };
      }
      senderIdentity = resolveSenderIdentity({ tenantId: turn.tenantId, propertyId: turn.propertyId, surface: turn.surface, source: src, now: new Date(now()).toISOString() });
      checks.senderIdentity = { status: senderIdentity.status, source: senderIdentity.source, reason: senderIdentity.reason };
    }
    // Memória do hóspede (enriquecimento; nunca recusa o turno)
    let guestProfile: GuestProfileContext | null = null;
    if (deps.loadGuestProfile) {
      try {
        guestProfile = buildGuestProfileContext(await timeAsync("context", () => step((s) => deps.loadGuestProfile!(turn, s))));
      } catch (e) {
        if (deps.signal?.aborted) return failure("context", e);
        guestProfile = buildGuestProfileContext({ status: "unavailable" });
      }
    }
    // Eventos da cidade (enriquecimento; nunca recusa o turno)
    let cityEvents: CityEventsLoad | null = null;
    if (deps.loadCityEvents) {
      try {
        cityEvents = await timeAsync("context", () => step((s) => deps.loadCityEvents!(turn, s)));
      } catch (e) {
        if (deps.signal?.aborted) return failure("context", e);
        cityEvents = { status: "unavailable", reason: "lookup_failed" };
      }
    }
    // Documento Vivo (enriquecimento; nunca recusa o turno)
    let livingDocument: LivingDocumentLoad | null = null;
    if (deps.loadLivingDocument) {
      try {
        livingDocument = await timeAsync("context", () => step((s) => deps.loadLivingDocument!(turn, s)));
      } catch (e) {
        if (deps.signal?.aborted) return failure("context", e);
        livingDocument = { status: "unavailable", reason: "lookup_failed" };
      }
    }
    completed.push("context");

    // 3) Dossiê (opcional; quando há, é crítico)
    let dossiers: ChainDossiers | null = null;
    if (deps.loadDossiers) {
      try {
        dossiers = await timeAsync("dossier", () => step((s) => deps.loadDossiers!(turn, s)));
      } catch (e) {
        return failure("dossier", e);
      }
      const dProblem = timeIt("scope_check", () => checkDossierScope(turn, dossiers ?? null));
      checks.dossierScope = dProblem ?? (dossiers ? "ok" : "not_provided");
      if (dProblem) return refuse("dossier", dProblem);
      for (const d of dossiers ? [dossiers.primary, ...(dossiers.candidates ?? [])] : []) {
        const resolved = Array.isArray(d.resolved) ? d.resolved : [];
        checks.sourceConflicts += resolved.filter((r) => r.status === "conflict").length + (Array.isArray(d.conflicts) ? d.conflicts.length : 0);
        checks.unknownFacts += resolved.filter((r) => r.status === "unknown" || r.status === "stale").length + (Array.isArray(d.unknown) ? d.unknown.length : 0);
      }
    } else {
      checks.dossierScope = "not_provided";
    }
    completed.push("dossier");

    // 4) Histórico
    let history: HistoryResult;
    try {
      history = await timeAsync("history", () => step((s) => deps.loadHistory(turn, s)));
    } catch (e) {
      return failure("history", e);
    }
    const hProblem = checkHistoryScope(turn, history);
    if (hProblem) return refuse("history", hProblem);
    if (batch && !batchMatchesHistory(batch, history)) return refuse("history", "batch_history_mismatch");
    completed.push("history");

    // M7.5.17 (etapa C): só com a conversa na fila da equipe e sem pausa; sem item, prompt e contrato são os de sempre
    // A geração não injeta `loadConversationOwnership`: sem o retrato da posse, vale o estado da conversa lido no escopo (o carregador confere o resto).
    let pendingReply: PendingReply | null = null;
    const inTeamQueue = humanOwnership ? humanOwnership.active && !humanOwnership.assigned : turn.conversationStatus === "needs_human";
    if (deps.loadPendingReply && inTeamQueue && !paused) {
      try {
        pendingReply = await timeAsync("context", () => step((s) => deps.loadPendingReply!(turn, s)));
      } catch (e) {
        if (deps.signal?.aborted) return failure("context", e);
      }
    }
    const pendingEntries = pendingReply ? pendingReplyEntries(history, pendingReply.messageIds) : null;

    // UX-8 v2: a chave do turno e o catálogo do contexto precisam concordar; v7 e v8 juntas não existem (sem fallback).
    if ((v8On && v7On) || v8On !== (ctx.guest.credentialCatalog !== undefined)) return refuse("compose", "credential_decision_config_conflict");

    // M7.5.20 (parte 2): só depois de uma acusação de noite ocupada neste turno, e só com calendário para conferir
    const stayClaimsOn =
      input.stayClaims === true && ctx.guest.calendar?.status === "available" && /\btext_calendar_collision\b/.test(input.retryNote ?? "");
    // M7.5.60 (etapa 2): um nome próprio foi lido como acomodação neste turno ⇒ a IA declara o que cada nome é
    const nameClaimsOn = (input.reviewedSuspicions ?? []).some((x) => x.object === "acomodacao");

    // 5 + 6) Guard e composição (o composer aplica a política §6.1 a cada texto livre)
    if (!timedGuard) return refuse("guard", "guard_missing");
    const composeStart = now();
    const guardBefore = timings.guard ?? 0;
    // Etapa 2.1B · Fase 2 (chave ligada): UMA tabela de handles por tentativa e por conta, a mesma da composição, da
    // ferramenta (carimbo) e do registro final. Desligada ⇒ `null` e a composição é a de antes.
    const unitHandles = v7On ? new UnitHandleTable(turn.tenantId) : null;
    const composeWith = (o: { history: typeof history; dossiers: typeof dossiers; cityEvents: typeof cityEvents }) =>
      composeTurnPrompt(
        {
          context: ctx,
          history: o.history,
          dossiers: o.dossiers,
          batch,
          guestProfile,
          cityEvents: o.cityEvents,
          livingDocument,
          operational: { stayAuthorizations, humanOwnership, aiPausedByTeam: paused },
          retryNote: input.retryNote ?? null,
          ...(pendingEntries ? { pendingReplyRefs: pendingEntries.map((x) => x.ref) } : {}),
          ...(stayClaimsOn ? { stayClaims: true } : {}),
          ...(nameClaimsOn ? { nameClaims: true } : {}),
          ...(input.retryAtEnd ? { retryAtEnd: true } : {}),
          ...(input.groupedSheet ? { groupedSheet: true } : {}),
          ...(input.principlesPrompt ? { principlesPrompt: true } : {}),
          ...(input.compactSheet ? { compactSheet: true } : {}),
          ...(input.interpretation ? { interpretation: true } : {}),
          ...(unitHandles
            ? { unitsV7: { handles: unitHandles, items: unitPromptItems(turn, ctx, o.dossiers, o.history, unitHandles) } }
            : {}),
        },
        { guard: timedGuard, budget: deps.budget },
      );
    // Orçamento estourado (23/11/2026, casa Completa: 5 respostas perdidas em 3 dias): antes de recusar, enxuga uma
    // coisa por vez, remedindo (M7.5.24 · etapa 2). Nada do imóvel do turno nem da mensagem atual sai.
    // A mensagem que originou um chamado ou uma decisão aberta nunca sai, por mais antiga que seja.
    const caseOrigins = new Set([...ctx.guest.openCases.flatMap((c) => c.originMessageIds ?? []), ...(pendingEntries ?? []).map((x) => x.messageId)]);
    const { composed, fit } = composeWithinBudget({ history, dossiers, cityEvents }, composeWith, caseOrigins);
    checks.contextFit = fit;
    if (fit) console.warn("[guest-ai] compose_over_budget", composed.kind, contextFitCode(fit), turn.conversationId);
    timings.compose = Math.max(0, Math.round(now() - composeStart) - ((timings.guard ?? 0) - guardBefore));
    if (composed.kind === "prompt") {
      const b = composed.guardMetrics.byStatus;
      checks.guard = { safe: b.safe, sanitized: b.sanitized, ambiguous: b.ambiguous, blocked: b.blocked };
    }
    if (composed.kind === "unavailable") {
      const m = COMPOSE_REASON[composed.reason] ?? { stage: "compose" as const, code: "compose_unavailable" as const };
      return refuse(m.stage, m.code);
    }
    completed.push("guard");
    if (composed.kind === "over_budget") {
      // O tamanho de cada parte vai para o rastro (blocked_detail) para saber o que estoura.
      const sizes = composed.metrics.sections.map((x) => `${x.name}=${x.chars}`);
      return { ...refuse("compose", "compose_over_budget"), blocked: { reply: null, blocks: [composed.reason, `total=${composed.metrics.totalChars}`, ...sizes], kinds: [] } };
    }
    const prompt = composed.prompt;
    if (!prompt.sourceIds || prompt.sourceIds.size === 0) return refuse("compose", "grounding_unverifiable");
    completed.push("compose");
    checks.contextSize = contextSizeCode(composed.metrics.sections, composed.dossierSize);

    // 7) Saída do modelo (gerador injetado; nunca o Gateway nesta fase)
    let raw: unknown;
    try {
      raw = await timeAsync("model_output", () => step((s) => deps.generate(prompt, s)));
    } catch (e) {
      return failure("model_output", e);
    }
    completed.push("model_output");

    // 8) Parser (contrato exigido = o que o prompt pediu)
    const parsed = timeIt("parse", () =>
      parseDecisionText(raw, { expectVersion: v8On ? CREDENTIAL_DECISION_VERSION : v7On ? UNIT_REFS_DECISION_VERSION : CURRENT_DECISION_VERSION, ...(pendingEntries ? { pendingReply: true } : {}), ...(stayClaimsOn ? { stayClaims: true } : {}), ...(nameClaimsOn ? { nameClaims: true } : {}), ...(input.interpretation ? { interpretation: true } : {}) }),
    );
    if (!parsed.ok) return refuse("parse", `parse_${parsed.error.code}`);
    if (parsed.interpretationCode) checks.interpretation = parsed.interpretationCode;
    decisionVersion = parsed.version;
    // Etapa 2.1A — fechamento de integração (06/12/2026, caso Thiago): a reconciliação recebe o contexto FACTUAL do
    // turno (calendário consultado pelo sistema e quantidade de dossiês candidatos), para que o rótulo benigno
    // `suggest_alternatives` chegue como `answer` à validação, ao desfecho, à auditoria e à persistência. As seis
    // condições continuam só em `canReconcileAvailabilityLabel` (`reconcile.ts`).
    // `candidateCount` vem SÓ da composição FINAL, a mesma cujo `prompt` foi ao modelo (`composed`, já reatribuída
    // pela versão enxuta quando o orçamento estourou): candidato descartado do prompt não conta (auditoria, Risco B).
    // Etapa 2.1B (Fase 1) — REGISTRO DE UNIDADES desta tentativa, em memória, só com o que o SISTEMA pôs no prompt
    // FINAL (calendário e complexo se `prompt.sourceIds` os tem; dossiês de `composed.dossierRefs`) e a evidência do
    // `query_portfolio` entregue ao modelo nesta tentativa. Tenant/imóvel vêm do turno validado; nada vem do texto do
    // modelo nem do hóspede (o histórico só serve para N4, menção sem oferta).
    let units: { registry: TurnUnitRegistry; evidenceCount: number };
    let modelDecision = parsed.decision;
    if (v7On && unitHandles) {
      // Etapa 2.1B · Fase 2 (chave ligada): registro v7 (identidade canônica + pares período/URL) com a MESMA tabela de
      // handles do prompt e da ferramenta; valida unitRefs, roda as barreiras e renderiza nomes e links oficiais. Os
      // validadores existentes recebem a decisão JÁ renderizada, no formato v6, sem a checagem léxica da Fase 1 (que
      // aqui roda como B3 sobre o texto mascarado): nunca as duas versões misturadas na mesma tentativa.
      const v7 = buildChainUnitRegistryV7(
        turn,
        ctx,
        prompt.sourceIds,
        composed.dossierRefs,
        dossiers,
        history,
        deps.unitEvidence,
        unitHandles,
      );
      units = { registry: v7.registry.compat, evidenceCount: v7.evidenceCount };
      const res = validateAndRenderUnitRefsV7({
        decision: parsed.decision,
        registry: v7.registry,
        history: history.status === "available" ? [...history.entries, ...(history.sentAfter ?? [])] : [],
        sourceIds: prompt.sourceIds ?? new Set<string>(),
      });
      checks.units = {
        registry: unitRegistryCounts(units.registry)!,
        portfolioEvidence: units.evidenceCount,
        check: null,
        v7: { registry: unitRegistryV7Counts(v7.registry)!, telemetry: res.telemetry },
      };
      if (!res.ok) {
        if (res.technical) return technical("semantic_validation", "unit_render_failed");
        // códigos fechados (`codigo:rN`); o rascunho nunca guarda texto (podia ter nome de unidade fora de marcador)
        semanticBlocks = [...res.codes] as SemanticBlock[];
        return {
          ...refuse("semantic_validation", "semantic_block"),
          blocked: { reply: null, blocks: [...res.codes], kinds: [] },
        };
      }
      modelDecision = renderedAsV6(parsed.decision, res.reply);
    } else {
      units = buildChainUnitRegistry(
        turn,
        ctx,
        prompt.sourceIds,
        composed.dossierRefs,
        dossiers,
        history,
        deps.unitEvidence,
      );
      checks.units = {
        registry: unitRegistryCounts(units.registry)!,
        portfolioEvidence: units.evidenceCount,
        check: null,
      };
    }
    const reconcileContext: ReconcileContext = {
      calendar: ctx.guest.calendar ?? null,
      candidateCount: finalPromptCandidateCount(composed),
      units: units.registry,
      // ausência COMPROVADA: leitura falha também vira `inquiry` no construtor, mas com a incerteza registrada;
      // `no_reservation_link` (conversa sem reserva vinculada) é a própria ausência e NÃO impede
      noReservationKnown:
        ctx.guest.phase === "inquiry" &&
        !ctx.guest.stay &&
        !ctx.guest.uncertainties.includes("reservation_state_unavailable") &&
        ctx.guest.conflicts.length === 0,
    };
    // M7.5.40: o rastro registra quando a intenção formal solta foi retirada (consulta sem reserva)
    if (dropFormalIntentWithoutReservation(modelDecision, reconcileContext).dropped) checks.formalIntentDropped = true;
    let decision = reconcileDecision(modelDecision, reconcileContext);
    const sig0 = decisionSignals(decision);
    summary = {
      shouldReply: sig0.shouldReply,
      strategy: decision.strategy,
      intents: [...sig0.intents],
      commitmentKinds: decision.commitmentKinds ? [...decision.commitmentKinds] : null,
      unauthorizedKinds: [],
      handoff: { needed: decision.handoff.needed, urgency: decision.handoff.urgency },
      caseRelation: decision.caseRelation,
      credentialIntent: decision.credentialIntent,
      milestone: sig0.hospitalityMilestone ? sig0.hospitalityMilestone.kind : null,
      ...(isProblemHandoff(decision) ? { problemHandoff: true as const } : {}),
    };
    completed.push("parse");

    // M7.5.92: o leitor pode ter encerrado a ocorrência enquanto a IA escrevia; a trava vale pelo que está aberto agora.
    const withTeam = deps.loadClosedIncidents && !paused ? teamOwnedIncidentIds(ctx.guest.openCases) : [];
    if (withTeam.length) {
      try {
        const closed = await timeAsync("context", () => step((s) => deps.loadClosedIncidents!(turn, withTeam, s)));
        if (closed?.size) {
          const openCases = withoutClosedCases(ctx.guest.openCases, new Set(closed.keys()));
          const cases = ctx.humanOwnership.cases.filter((c) => !closed.has(c.caseId));
          ctx = { ...ctx, guest: { ...ctx.guest, openCases }, humanOwnership: { openCaseCount: cases.length, cases } };
        }
      } catch (e) {
        if (deps.signal?.aborted) return failure("context", e);
      }
    }
    const ownership = resolveCaseOwnership(ctx.guest.openCases, decision.caseRelation);
    // M7.5.24: assunto que está com uma pessoa da equipe (sem caso assim, `free` e nada muda)
    const teamTopic = evaluateTeamTopic(decision, ctx.guest.openCases, /\bteam_topic_confirm\b/.test(input.retryNote ?? ""), (input.retryNote ?? "").includes(RELAY_ALREADY_SAID_NOTE), withdrawalQuoted(decision, history), history.status === "available" ? teamStatusCase(decision, ctx.guest.openCases, history.entries) : null);
    const situation: ChainSituation = { ...situationOf(decision, ownership), ...(teamTopic.topics.length ? { teamTopic } : {}) };

    // B2.5 — IA pausada pela equipe: só `paused` ou `urgent_internal_alert`; NUNCA resposta ao hóspede.
    if (paused) {
      completed.push("final_decision");
      const p = evaluatePausedDecision(decision, prompt.sourceIds, batch, timedGuard);
      if (p.kind === "refused") return refuse("final_decision", p.code, situation);
      if (p.kind === "alert") {
        checks.alert = "raised";
        const alert: UrgentInternalAlert = Object.freeze({
          kind: "urgent_internal_alert",
          priority: "critical",
          conversationId: turn.conversationId,
          propertyId: turn.propertyId,
          tenantId: turn.tenantId,
          evidenceRefs: [...p.evidenceRefs],
          notified: false,
          delivery: "not_sent",
          effectsExecuted: false,
        });
        return emit({ kind: "urgent_internal_alert", alert, situation, audit: audit("urgent_internal_alert", "final_decision", null), ...NOT_SENT });
      }
      if (p.insufficientEvidence) checks.alert = "insufficient_evidence";
      return emit({ kind: "paused", situation, audit: audit("paused", "final_decision", null), ...NOT_SENT });
    }

    // 9) Validador estrutural
    const checkStructure = (decision: ModelDecision, ctx: ConversationContext) =>
      (deps.validators?.structural ?? validateDecision)({
        decision,
        credentialPolicy: ctx.credentialPolicy.decision,
        ...(v8On ? { credentialCatalogUnavailable: ctx.guest.credentialCatalog?.status !== "ok" } : {}),
        ownership,
        teamTopic,
        ...(ctx.guest.inquiryFollowUp ? { alreadyAnswered: true } : {}),
        sourceIds: prompt.sourceIds,
        ...(history.status === "available" ? { history: history.entries } : {}),
        // M7.6.4-F1: com a chave ligada a propriedade `monetary` SEMPRE existe (lista vazia = nenhum valor autorizado)
        ...(ctx.guest.monetary
          ? { monetary: { authorized: ctx.guest.monetary.authorized, guestClaims: [], useContext: { propertyId: turn.propertyId, now: new Date(now()) } } }
          : {}),
      });
    /** Tira o marco (e só ele), guardando o motivo. */
    const withoutMilestone = (blocks: readonly (ValidationBlock | SemanticBlock)[]): ModelDecision => {
      const m = decision.hospitalityMilestone!;
      checks.milestoneDropped = {
        kind: m.kind,
        blocks: [...blocks],
        code: history.status === "available" ? currentGuestEvidence(history.entries, m.evidence).code : null,
      };
      summary!.milestone = null;
      return { ...decision, hospitalityMilestone: null, ...(decision.milestoneQuote === undefined ? {} : { milestoneQuote: null }) };
    };
    let structural: unknown;
    try {
      structural = timeIt("structural_validation", () => checkStructure(decision, ctx));
    } catch {
      return technical("structural_validation", "validator_exception");
    }
    if (!isReport(structural)) return refuse("structural_validation", "structural_validator_invalid", situation);
    // M7.5.35: marco sem prova nunca vale, mas não custa a resposta ao hóspede: sai o marco, e só ele.
    if (structural.verdict !== "pass" && decision.hospitalityMilestone && onlyMilestoneRecordBlocked(structural.blocks)) {
      decision = withoutMilestone(structural.blocks);
    } else structuralBlocks = [...structural.blocks];
    if (structuralBlocks.length > 0)
      return { ...refuse("structural_validation", "structural_block", situation), blocked: blockedDraft(decision.reply, structuralBlocks, [], timedGuard) };
    completed.push("structural_validation");

    // 10) Validador semântico
    const views: SemanticDossierView[] = composed.dossierRefs.map((r) => {
      const d = r.role === "primary" ? dossiers?.primary : (dossiers?.candidates ?? []).find((c) => c.propertyId === r.propertyId);
      return { ref: r.ref, role: r.role, availability: d ? d.availability.status : "not_consulted" };
    });
    let reservationRecheck = !!deps.reservationUnchanged;
    const checkSemantics = (decision: ModelDecision, ctx: ConversationContext) =>
      (deps.validators?.semantic ?? validateSemantics)({
        decision,
        context: ctx,
        ownership,
        teamTopic,
        dossiers: views,
        guard: timedGuard,
        stayAuthorizations,
        reservationRecheck,
        humanOwnership,
        officialTimes: { ...officialLocalTimes(ctx), ...(stayClaimsOn ? { stayClaimsRequested: true } : {}) },
        // v7: a checagem de unidades já rodou (B3 + renderização); `null` evita a dupla leitura do texto renderizado
        units: v7On ? null : units.registry,
      });
    let semantic: unknown;
    try {
      semantic = timeIt("semantic_validation", () => checkSemantics(decision, ctx));
      // M7.5.35: marco repetido, fora de fase ou sem estadia também não custa a resposta, que é REVALIDADA sem ele.
      if (decision.hospitalityMilestone && isSemanticReport(semantic) && onlyMilestoneSemanticBlocked(semantic.blocks)) {
        decision = withoutMilestone(semantic.blocks);
        semantic = timeIt("semantic_validation", () => checkSemantics(decision, ctx));
      }
    } catch {
      return technical("semantic_validation", "validator_exception");
    }
    if (!isSemanticReport(semantic)) return refuse("semantic_validation", "semantic_validator_invalid", situation);
    // M7.5.91: "já foi alterada" vale para a reserva de AGORA. Mudou de novo, ou não deu para reconferir ⇒ confere sem a prova.
    if (semantic.text?.usedReservationChange) {
      let same = false;
      try {
        same = await step((s) => deps.reservationUnchanged!(s));
      } catch (e) {
        if (deps.signal?.aborted) return failure("semantic_validation", e);
      }
      if (!same) {
        reservationRecheck = false;
        try {
          semantic = timeIt("semantic_validation", () => checkSemantics(decision, ctx));
        } catch {
          return technical("semantic_validation", "validator_exception");
        }
        if (!isSemanticReport(semantic)) return refuse("semantic_validation", "semantic_validator_invalid", situation);
      }
    }
    if (semantic.text?.unprovenDone?.length) checks.unprovenDone = [...semantic.text.unprovenDone];
    // M7.5.53: suspeita de palavra que voltou para a IA neste turno e ela manteve ⇒ vale o
    // que ela entendeu, com aviso no rastro. Só quando nada de autoridade ou fato foi acusado junto.
    // A frase pode vir com outra redação; tipo ou dado (data, noite, horário) que ela ainda não releu é suspeita nova.
    const suspicions = semantic.text?.suspicions ?? [];
    const reviewed = input.reviewedSuspicions ?? [];
    // Nome lido como acomodação só fica se ela declarou que é outra coisa (M7.5.60, etapa 2); acomodação precisa de prova.
    const { reply, nameClaims } = decision;
    const namesOk = suspicions.every((s) => s.object !== "acomodacao" || s.facts.every((form) => declaredOther(form, reply, nameClaims)));
    const suspicion = reviewedBlocks(semantic.text?.wordOnly ?? [], suspicions, reviewed).filter((b) => b !== "text_unit_unverified" || namesOk);
    if (suspicion.length > 0 && semantic.blocks.every((b) => (suspicion as string[]).includes(b) || isConductBlock(b))) {
      checks.wordWarnings = suspicion;
      const rest = semantic.blocks.filter((b) => !(suspicion as string[]).includes(b));
      semantic = { ...semantic, blocks: rest, verdict: rest.length ? semantic.verdict : "pass" } satisfies SemanticReport;
    }
    if (!isSemanticReport(semantic)) return refuse("semantic_validation", "semantic_validator_invalid", situation);
    semanticBlocks = [...semantic.blocks];
    const stayCal = ctx.guest.calendar;
    const stayCheck =
      stayClaimsOn && stayCal?.status === "available" ? checkStayClaims(decision.reply, decision.stayClaims ?? null, stayCal) : null;
    if (stayCheck?.cleared.length) checks.stayCleared = stayCheck.cleared.slice(0, 6);
    summary.unauthorizedKinds = [...semantic.unauthorizedKinds];
    checks.text = semantic.text ? { language: semantic.text.language, detectedKinds: [...semantic.text.detectedKinds], undeclaredKinds: [...semantic.text.undeclaredKinds] } : null;
    checks.promisedTimes = (decision.promisedTimes ?? []).map((pt) => {
      const a = pt.kind === "late_checkout" ? stayAuthorizations?.lateCheckout : stayAuthorizations?.earlyCheckin;
      const asked = {
        requested: { date: pt.date, time: pt.time, timezone: pt.timezone },
        authorization: a,
        turn: { reservationId: ctx.guest.stay?.reservationId ?? null, propertyId: ctx.guest.property.id },
        propertyTimezone: ctx.guest.property.timezone,
      };
      const check =
        pt.kind === "late_checkout"
          ? checkRequestedLateCheckout({ ...asked, officialCheckoutAt: ctx.guest.stay?.checkOutAt ?? null })
          : checkRequestedEarlyCheckin({ ...asked, officialCheckinAt: ctx.guest.stay?.checkInAt ?? null });
      const ok = check.status === "within_authorized";
      return { kind: pt.kind, result: ok ? "valid" : "invalid_commitment_time", authorizationSource: a && a.status === "authorized" ? a.source : null };
    });
    if (checks.units) checks.units.check = semantic.units ? { ...semantic.units } : null;
    // M7.5.48: só condução ⇒ a resposta está certa em autoridade e fato. Ela é montada até o fim; antes da releitura, vai
    // de reserva na recusa; depois dela, segue com o aviso.
    const conductOnly = semantic.verdict !== "pass" && onlyConductBlocked(semantic.blocks);
    if (conductOnly) {
      checks.conductWarnings = [...(semantic.blocks as ConductBlock[])];
      semanticBlocks = [];
    }
    if (semantic.verdict !== "pass" && !conductOnly) {
      const kinds = [...(semantic.text?.detectedKinds ?? []), ...semantic.unauthorizedKinds];
      const draft = blockedDraft(decision.reply, semantic.blocks, kinds, timedGuard);
      // Etapa 2.1B: rascunho com unidade recusada NÃO guarda o texto (levaria o nome inventado à auditoria); ficam só
      // os códigos. As formas recusadas seguem em memória para virar hash no turno.
      const unitBlocked = semantic.blocks.some((b) =>
        (UNIT_BLOCK_SET as ReadonlySet<string>).has(b),
      );
      const rejected = Array.isArray(semantic.unitRejected)
        ? semantic.unitRejected.filter((x) => typeof x === "string")
        : [];
      const cal = ctx.guest.calendar;
      const collisionNights =
        semantic.blocks.includes("text_calendar_collision") && cal?.status === "available"
          ? (stayCheck ? [...new Set([...stayCheck.unexplained, ...stayCheck.offeredOccupied])].sort() : findCalendarCollisions(decision.reply, cal))
          : [];
      return {
        ...refuse("semantic_validation", "semantic_block", situation),
        blocked: unitBlocked ? { ...draft, reply: null } : draft,
        ...(suspicions.length ? { suspicions } : {}),
        ...(rejected.length ? { unitRejected: rejected.slice(0, 12) } : {}),
        ...(collisionNights.length ? { collisionNights: collisionNights.slice(0, 6) } : {}),
      };
    }
    completed.push("semantic_validation");

    // 11) Decisão final — silêncio é resultado legítimo e NUNCA vira texto.
    // A IA passou um problema à equipe e outra leitura da mesma conversa diz que ainda cabe orientação: ela relê uma vez,
    // com a resposta pronta de reserva. É aviso, nunca veto: mantida a transferência, ela vale.
    const earlyHandoff = input.conductAsWarning !== true && isProblemHandoff(decision) && input.problemReading?.() === "not_yet";
    const holdForReread = (conductOnly && input.conductAsWarning !== true) || earlyHandoff;
    /** Segurada para a releitura: a recusa leva a resposta pronta, sem registrar o desfecho dela como o da tentativa. */
    const deliver = (o: DeliverableOutcome): ChainOutcome => {
      if (!holdForReread) return emit(o);
      const conduct = [...(checks.conductWarnings ?? []), ...(earlyHandoff ? [PROBLEM_STILL_OPEN_NOTE] : [])];
      delete checks.conductWarnings;
      semanticBlocks = [...conduct] as typeof semanticBlocks;
      completed.splice(completed.indexOf("semantic_validation"));
      return {
        ...refuse("semantic_validation", "semantic_block", situation),
        blocked: blockedDraft(decision.reply, conduct, semantic.text?.detectedKinds ?? [], timedGuard),
        conductReserve: o,
      };
    };
    completed.push("final_decision");
    timings.final_decision = 0;
    const sig = decisionSignals(decision);
    if (!sig.shouldReply) {
      if (decision.reply !== "" || decision.strategy !== "silence") return refuse("final_decision", "final_inconsistent", situation);
      return emit({ kind: "silence", decision, situation, audit: audit("silence", "final_decision", null), ...NOT_SENT });
    }
    if (decision.strategy === "handoff") {
      if (!decision.handoff.needed || !decision.handoff.question) return refuse("final_decision", "final_inconsistent", situation);
      return deliver({ kind: "human_action", question: decision.handoff.question, decision, situation, audit: audit("human_action", "final_decision", null), ...NOT_SENT });
    }
    if (!decision.reply) return refuse("final_decision", "final_inconsistent", situation);
    const dispatch: DispatchPreparation = {
      senderIdentity,
      sendAuthorization: "not_granted",
      state: senderIdentity && senderIdentity.status === "resolved" ? "awaiting_send_authorization" : "blocked_sender_identity",
    };
    // M7.1-CREDS-01: a versão sem a entrega passa pelos MESMOS validadores, com a credencial negada
    let textWithoutCredentials: string | null = null;
    try {
      const alone = decisionWithoutDelivery(decision);
      if (alone) {
        const denied: ConversationContext = { ...ctx, credentialPolicy: { decision: "deny", reason: "outside_release_window" } };
        const a: unknown = checkStructure(alone, denied);
        const b: unknown = checkSemantics(alone, denied);
        if (isReport(a) && a.verdict === "pass" && isSemanticReport(b) && (b.verdict === "pass" || onlyConductBlocked(b.blocks))) textWithoutCredentials = alone.reply;
      }
    } catch {
      textWithoutCredentials = null;
    }
    // M7.5.90: antes de o encaminhamento "só informação" ser descartado, a mesma resposta é conferida sem ele
    let needsRequest = false;
    if (isInformationOnlyHandoff(decision)) {
      try {
        const alone: unknown = checkSemantics({ ...decision, handoff: { needed: false, question: null, urgency: null } }, ctx);
        needsRequest = isSemanticReport(alone) && promiseNeedsRequest(alone.unauthorizedKinds);
      } catch {
        needsRequest = false;
      }
      needsRequest ||= asksForMissingCredential(decision, ctx);
    }
    const grounded = new Set(decision.groundedOn);
    const livingUsed = composed.kind === "prompt" ? composed.livingRefs.filter((r) => grounded.has(r.ref)).map((r) => r.itemId) : [];
    return deliver({
      kind: "reply",
      text: decision.reply,
      strategy: decision.strategy,
      decision,
      situation,
      dispatch,
      audit: audit("reply", "final_decision", null),
      livingUsed: livingUsed.length ? livingUsed : undefined,
      ...(pendingReply && pendingEntries?.every((x) => parsed.decision.answeredPending?.includes(x.ref)) ? { pendingReplyAnswered: pendingReply } : {}),
      ...(textWithoutCredentials ? { textWithoutCredentials } : {}),
      ...(needsRequest ? { promiseNeedsRequest: true as const } : {}),
      ...NOT_SENT,
    });
  } catch {
    const stage = CHAIN_STAGE_IDS[Math.min(completed.length, CHAIN_STAGE_IDS.length - 1)]!;
    return technical(stage, "stage_failed");
  }
}

/**
 * M7.5.17 (etapa C) — o que o hóspede escreveu e ficou sem resposta: a mensagem de cada turno que falhou e as vizinhas
 * dela, na mesma sequência de falas dele (menos a atual, que esta resposta já trata). Mensagem fora do histórico lido ⇒ `null` (não dá para julgar).
 */
export function pendingReplyEntries(history: HistoryResult, messageIds: readonly string[]): HistoryEntry[] | null {
  if (history.status !== "available" || !messageIds.length) return null;
  const out = new Set<HistoryEntry>();
  for (const id of messageIds) {
    const at = history.entries.findIndex((x) => x.messageId === id && x.speaker === "guest" && !x.current);
    if (at < 0) return null;
    const waiting = (i: number) => history.entries[i]?.speaker === "guest" && !history.entries[i]!.current;
    for (let i = at; waiting(i); i--) out.add(history.entries[i]!);
    for (let i = at + 1; waiting(i); i++) out.add(history.entries[i]!);
  }
  return history.entries.filter((x) => out.has(x));
}

/**
 * Etapa 2.1A — candidatos de portfólio PRESENTES no prompt efetivamente enviado ao modelo (refs `role: "candidate"` da
 * composição final). Composição ausente ou sem prompt válido ⇒ 0, sem recorrer à lista original do carregador. Pura.
 */
export function finalPromptCandidateCount(composed: ComposeResult | null | undefined): number {
  if (!composed || composed.kind !== "prompt") return 0;
  return composed.dossierRefs.filter((r) => r.role === "candidate").length;
}

const UNIT_BLOCK_SET: ReadonlySet<string> = new Set([
  "text_unit_unverified",
  "text_unit_not_offerable",
  "text_unit_link_mismatch",
]);

/**
 * Etapa 2.1B (Fase 1) — monta o registro de unidades de UMA tentativa a partir do que o sistema pôs no prompt FINAL.
 * Pura salvo a leitura da evidência da tentativa (`unitEvidence`, em memória). Sem banco, sem modelo.
 *  - calendário/complexo só contam se o fato foi ao prompt (`prompt.sourceIds`);
 *  - dossiês só os da composição final (`dossierRefs`), cruzados por imóvel com os carregados;
 *  - evidência do portfólio: a desta tentativa; falha de leitura ⇒ nenhuma (nunca "não há alternativas");
 *  - histórico (todos os falantes, inclusive o já enviado depois da mensagem atual) só para N4.
 */
/** Linha do Dossiê com o link público do anúncio (`playbook-catalog.ts`, chave `link_do_anuncio`, público "P"). */
export const PRIMARY_LISTING_ENTRY = "f:link_do_anuncio";
/** M7.5.28: linha do Dossiê com o número do apartamento do próprio imóvel (`Apto N · vagas`). */
export const PRIMARY_APARTMENT_ENTRY = "f:apartamento_e_vaga";

/**
 * M7.5.85: o que foi de fato dito na conversa. Fala do hóspede e da equipe; da IA e do sistema, só o que chegou a ele
 * (canal confirmou, ou chat do guia, onde aparecer já é entregar). Mensagem que falhou nunca é fonte.
 */
export function saidInConversation(h: Pick<HistoryEntry, "speaker" | "delivery" | "channel">): boolean {
  if (h.speaker === "guest") return true;
  if (h.delivery === "failed" || h.speaker === "unknown") return false;
  return h.speaker === "team" || h.delivery !== "recorded" || h.channel === "guide_chat";
}

function chainUnitRegistryInput(
  turn: Pick<ValidatedTurn, "tenantId" | "propertyId">,
  ctx: ConversationContext,
  sourceIds: ReadonlySet<string> | null,
  dossierRefs: ReadonlyArray<{ ref: string; propertyId: string; role: "primary" | "candidate" }>,
  dossiers: ChainDossiers | null,
  history: HistoryResult,
  unitEvidence: (() => readonly PortfolioEvidence[]) | undefined,
): { input: BuildUnitRegistryInput; evidenceCount: number } {
  const views: UnitRegistryDossier[] = [];
  for (const r of dossierRefs) {
    const d =
      r.role === "primary"
        ? dossiers?.primary
        : (dossiers?.candidates ?? []).find((c) => c.propertyId === r.propertyId);
    if (!d || d.propertyId !== r.propertyId) continue;
    const a = d.availability;
    views.push({
      ref: r.ref,
      role: r.role,
      propertyId: d.propertyId,
      tenantId: d.tenantId,
      publicName: d.publicName,
      availability:
        a.status === "not_consulted"
          ? { status: a.status }
          : { status: a.status, checkIn: a.checkIn, checkOut: a.checkOut },
    });
  }
  let evidence: readonly PortfolioEvidence[] = [];
  try {
    const e = unitEvidence?.();
    evidence = Array.isArray(e) ? e : [];
  } catch {
    evidence = [];
  }
  const historyTexts: string[] = [];
  if (history.status === "available") {
    for (const h of [...history.entries, ...(history.sentAfter ?? [])])
      if (typeof h.text === "string" && h.text && saidInConversation(h)) historyTexts.push(h.text);
  }
  // Turno ATUAL do hóspede (mensagens dele no fim do histórico já carregado, até a atual): só para a exceção do link
  // próprio ler a pergunta que a resposta responde. Sem consulta nova; histórico indisponível ⇒ contexto desconhecido.
  const guestTurnTexts: string[] = [];
  if (history.status === "available") {
    for (let i = history.entries.length - 1; i >= 0; i--) {
      const h = history.entries[i]!;
      if (h.speaker !== "guest") break;
      const media = h.media?.derivedText.status === "available" ? h.media.derivedText.text : "";
      guestTurnTexts.unshift(
        [h.text, media].filter((x) => typeof x === "string" && x.trim()).join("\n"),
      );
    }
  }
  // Link oficial do PRÓPRIO anúncio: linha `link_do_anuncio` do Dossiê principal (emitido pelo carregador, mesmo
  // imóvel e conta do turno), só se essa linha foi ao prompt FINAL. Nunca montado a partir de id ou nome.
  let primaryListing: { url: string; ref: string } | null = null;
  const pRef = dossierRefs.find((r) => r.role === "primary");
  const pDos = dossiers?.primary;
  if (
    pRef &&
    pDos &&
    pDos.propertyId === turn.propertyId &&
    pDos.tenantId === turn.tenantId &&
    pRef.propertyId === turn.propertyId
  ) {
    const row = pDos.entries.find((e) => e.id === PRIMARY_LISTING_ENTRY);
    const cited = `dos:${pRef.ref}:${PRIMARY_LISTING_ENTRY}`;
    if (row && row.audience === "P" && sourceIds?.has(cited))
      primaryListing = { url: row.value.trim(), ref: cited };
  }
  // M7.5.28: número do apartamento do PRÓPRIO imóvel (mesmo imóvel e conta do turno), da linha `apartamento_e_vaga` do
  // Dossiê principal ("Apto 202 · vaga ..."); só a parte do apartamento, só identidade.
  let primaryApartmentNumber: string | null = null;
  if (pDos && pDos.propertyId === turn.propertyId && pDos.tenantId === turn.tenantId) {
    const aptRow = pDos.entries.find((e) => e.id === PRIMARY_APARTMENT_ENTRY);
    primaryApartmentNumber = aptRow ? apartmentFromDossierRow(aptRow.value) : null;
  }
  // M7.5.60: o que o Dossiê do próprio imóvel diz, só das linhas que foram ao prompt final
  const sourceTexts =
    pRef && pDos && pDos.propertyId === turn.propertyId && pDos.tenantId === turn.tenantId
      ? pDos.entries.filter((e) => sourceIds?.has(`dos:${pRef.ref}:${e.id}`)).map((e) => e.value)
      : [];
  const input: BuildUnitRegistryInput = {
    sourceTexts,
    primaryListing,
    primaryApartmentNumber,
    tenantId: turn.tenantId,
    propertyId: turn.propertyId,
    context: ctx,
    calendarInPrompt: !!sourceIds?.has("ctx:calendario_ocupacao"),
    complexInPrompt: !!sourceIds?.has("ctx:complexo"),
    dossiers: views,
    portfolioEvidence: evidence,
    historyTexts,
    guestTurnTexts,
  };
  return { input, evidenceCount: evidence.length };
}

export function buildChainUnitRegistry(
  ...args: Parameters<typeof chainUnitRegistryInput>
): { registry: TurnUnitRegistry; evidenceCount: number } {
  const { input, evidenceCount } = chainUnitRegistryInput(...args);
  return { registry: buildTurnUnitRegistry(input), evidenceCount };
}

/**
 * Etapa 2.1B · Fase 2 — o MESMO recorte da Fase 1 (prompt FINAL, evidência da tentativa, histórico), montado pelo
 * registro v7 com a tabela de handles da tentativa. Só com a chave ligada.
 */
export function buildChainUnitRegistryV7(
  turn: Pick<ValidatedTurn, "tenantId" | "propertyId">,
  ctx: ConversationContext,
  sourceIds: ReadonlySet<string> | null,
  dossierRefs: ReadonlyArray<{ ref: string; propertyId: string; role: "primary" | "candidate" }>,
  dossiers: ChainDossiers | null,
  history: HistoryResult,
  unitEvidence: (() => readonly PortfolioEvidence[]) | undefined,
  handles: UnitHandleTable,
): { registry: TurnUnitRegistryV7; evidenceCount: number } {
  const { input, evidenceCount } = chainUnitRegistryInput(turn, ctx, sourceIds, dossierRefs, dossiers, history, unitEvidence);
  return { registry: buildTurnUnitRegistryV7({ ...input, handles }), evidenceCount };
}

/**
 * Etapa 2.1B · Fase 2 — itens do bloco `<unidades_do_turno>` ANTES da composição: registro v7 provisório com o que o
 * prompt vai levar (calendário e complexo do contexto, dossiês carregados; sem evidência de ferramenta, ainda não
 * consultada). Só informa handles e níveis ao modelo; quem valida é o registro FINAL da tentativa.
 */
export function unitPromptItems(
  turn: Pick<ValidatedTurn, "tenantId" | "propertyId">,
  ctx: ConversationContext,
  dossiers: ChainDossiers | null,
  history: HistoryResult,
  handles: UnitHandleTable,
): UnitV7PromptItem[] {
  const refs: Array<{ ref: string; propertyId: string; role: "primary" | "candidate" }> = dossiers
    ? [dossiers.primary, ...(dossiers.candidates ?? [])].map((d, i) => ({
        ref: i === 0 ? "principal" : `alt${i}`,
        propertyId: d.propertyId,
        role: d.role,
      }))
    : [];
  const ids = new Set<string>(["ctx:calendario_ocupacao", ...(ctx.guest.property?.complex ? ["ctx:complexo"] : [])]);
  const { registry } = buildChainUnitRegistryV7(turn, ctx, ids, refs, dossiers, history, undefined, handles);
  return registry.entries
    .filter((e) => e.handle && e.displayName)
    .map((e) => ({
      unidade: e.handle!,
      nome: e.displayName!,
      principal: e.primary,
      homonima: e.ambiguousName,
      nivel: e.offerPeriods.length ? ("ofertavel" as const) : e.periods.length ? ("disponibilidade" as const) : ("identidade" as const),
      periodos_ofertaveis: e.offerPeriods.map((p) => ({ entrada: p.checkin, saida: p.checkout, com_link: !!p.url })),
    }));
}


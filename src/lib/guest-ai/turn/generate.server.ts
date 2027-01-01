/**
 * IA — serviço de GERAÇÃO de uma sugestão (servidor; nunca bloqueia o atendimento humano).
 *
 * Fluxo: identificadores do canal → `validateTurnScope` (F0: conversa, mensagem, imóvel e conta re-derivados
 * e validados no backend) → reivindicação idempotente no banco (`guest_ai_claim_turn`: uma sugestão por
 * mensagem do hóspede, teto diário, sugestões anteriores da conversa marcadas `superseded`) → a MESMA cadeia
 * `runTurnChain` da Guest AI (contexto D9 com `credentials: "skip"`, Dossiê, histórico, autorizações
 * formais, identidade de envio, guard de segredos, validadores estrutural e semântico) com o gerador do
 * IA ligado ao Lovable AI Gateway → resultado gravado (`guest_ai_store_turn`) para o cartão da UI.
 *
 * O que NÃO entra aqui, de propósito:
 *  - as portas `loadConversationOwnership`/`loadHumanPause` da cadeia. Elas implementam o VETO da pausa
 *    humana à resposta AUTÔNOMA (B2.5/B3.2): com a equipe no comando, a cadeia só pode devolver `paused`.
 *    No IA a equipe está SEMPRE no comando (é ela quem aprova e envia), então o veto tornaria a
 *    sugestão impossível exatamente quando ela é útil. A posse humana continua lida (só leitura) para o
 *    cartão informar "equipe no comando"; os controles D9 (credenciais, horários, remetente, isolamento)
 *    seguem íntegros na própria cadeia. Nenhum controle foi alterado — só não se injeta o veto de envio
 *    num fluxo que não envia.
 *  - o coletor/lease do worker Shadow (lote autônomo): a sugestão é por mensagem; mensagem mais nova
 *    substitui a sugestão anterior (`superseded`) e o gerador confere isso antes da rede.
 * Nunca lança: todo desfecho vira um resultado fechado; nenhum texto de exceção ou do provedor sai em log.
 */
import { loadPendingReply, type PendingReply } from "@/lib/guest-ai-incidents/pending-reply.server";
import { declaredGapsCode } from "@/lib/guest-ai/turn/declared-gaps";
import { credentialDecisionEnabled } from "@/lib/guest-ai/turn/credential-decision-flag";
import { runTurnChain, type ChainDeps, type ChainOutcome, type ChainRefusalCode } from "@/lib/guest-ai/turn-chain";
import { keepStageNotes, stageTimingNote } from "@/lib/guest-ai/turn/stage-timing-note";
import { cutKindOf, cutNote, rescueAllowed } from "@/lib/guest-ai/turn/cut-rescue";
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import {
  GuestAiScopeError,
  validateTurnScope as realValidateTurnScope,
} from "@/lib/guest-ai/data/scope.server";
import {
  abortableDb,
  getGuestAiTurnRpc,
  getGuestAiDb,
  type GuestAiDb,
} from "@/lib/guest-ai/data/client.server";
import { loadConversationContext } from "@/lib/guest-ai/context/conversation-context.server";
import type { ConversationContext } from "@/lib/guest-ai/orchestrator/contracts";
import { fetchRegisteredValueGuard, type RegisteredValueGuard } from "@/lib/guest-ai/data/credentials.server";
import { fetchConversationHistory, fetchLinkedStayHistory } from "@/lib/guest-ai/data/history.server";
import { linkedStayReservationId } from "@/lib/guest-ai/reservation-relation";
import type { Suspicion } from "@/lib/guest-ai/validation/commitment-text";
import { greetedRecently, shouldSilenceBareAck, stripOpeningGreeting } from "@/lib/guest-ai/ack-silence";
import { SILENCE_REREAD_RETRY_TIMEOUT_MS, decideSilence, rereadSilence } from "@/lib/guest-ai/turn/silence-reread.server";
import { bookingMoment, canRereadBookingNote, isFirstContact, type BookingMoment } from "@/lib/guest-ai/validation/booking-note";
import { fetchGuestImages, type GuestImage } from "@/lib/guest-ai/data/guest-images.server";
import { fetchGuestProfile } from "@/lib/guest-ai/data/guest-profile.server";
import { fetchCityEvents } from "@/lib/guest-ai/data/city-events.server";
import { fetchLivingDocument } from "@/lib/guest-ai/data/living-document.server";
import { fetchPropertyOrigin, type PropertyOrigin, fetchOwnPlace } from "@/lib/guest-ai/data/property-origin.server";
import type { GuestToolContext, MapsHttp, PortfolioListing, PortfolioQuery } from "@/lib/guest-ai/tools/contracts";
import { hasNewerGuestMessage } from "@/lib/guest-ai/data/newer-guest-message.server";
import { formatForChannel } from "./channel-format";
import { diagnosisNeedsTeam, diagnosisUrgency, reconcileVisualDiagnosis, stripRoboticAck } from "@/lib/guest-ai/vision/analyzer";
import type { HistoryResult } from "@/lib/guest-ai/history";
import { contextFitCode, prefixState } from "@/lib/guest-ai/context-fit";
import { fetchPropertyDossier } from "@/lib/guest-ai/data/property-dossier.server";
import { ALTERNATIVE_PURPOSE, authorizeCandidateProperty, primaryDossierTarget } from "@/lib/guest-ai/data/property-access.server";
import { calendarAlternatives, localDate, portfolioCandidateIds, type CalendarFact } from "@/lib/guest-ai/calendar-occupancy";
import { propertyTimeZoneOrNull } from "@/lib/property-timezone";
import { fetchPortfolioListings } from "@/lib/guest-ai/data/property-calendar.server";
import { fetchOfferedListing } from "@/lib/guest-ai/data/offered-listing.server";
import { fetchPortfolioUnit } from "@/lib/guest-ai/data/portfolio-unit.server";
import { pastConversationsPort } from "@/lib/guest-ai/data/same-guest.server";
import { fetchSurroundingsMessages } from "@/lib/guest-ai/data/surroundings.server";
import { readSurroundings } from "@/lib/guest-ai/turn/surroundings-reader.server";
import { airbnbRoomsId } from "@/lib/guest-ai/validation/unit-mentions";
import { loadStayAuthorizationSource } from "@/lib/guest-ai/data/stay-authorization.server";
import { loadSenderIdentitySource } from "@/lib/guest-ai/data/sender-identity.server";
import {
  loadConversationOwnership,
  type OwnershipLoad,
} from "@/lib/guest-ai/data/conversation-ownership.server";
import { deriveHumanOwnership } from "@/lib/guest-ai/orchestrator/case-ownership";
import { commitmentKindsOf } from "@/lib/guest-ai/orchestrator/contracts";
import { accessUnnamed, hasCredentialMarker } from "@/lib/guest-ai/credential-delivery";
import type { GuestContext } from "@/lib/guest-ai/types";
import { recordEntryAccessEvent, type EntryAccessEventInput, type EntryAccessNotice } from "@/lib/guest-ai/entry-access-events.server";
import { closedIncidents } from "@/lib/guest-ai-incidents/store.server";
import type { NeedsPerson } from "@/lib/guest-ai-incidents/contracts";
import { isTeamTopicHold, SUBJECT_CLOSED_NOTE, teamOwnedCases, teamOwnedIncidentIds, PROBLEM_STILL_OPEN_NOTE, RELAY_ALREADY_SAID_NOTE, TEAM_RELAY_SAID_CODE, teamTopicAckCode, TEAM_TOPIC_HELD_CODE, teamTopicNotice } from "@/lib/guest-ai/policy/team-topic";
import { isInformationOnlyHandoff } from "@/lib/guest-ai/orchestrator/handoff-scope";
import type { LlmProvider } from "@/lib/guest-ai/llm/providers/types";
import { guestAiVersion, withVersionMark } from "./version-mark";
import { groupedSheetEnabled } from "@/lib/guest-ai/grouped-sheet";
import { compactSheetEnabled } from "@/lib/guest-ai/compact-sheet";
import { interpretationEnabled } from "@/lib/guest-ai/orchestrator/interpretation";
import { retryAtEndEnabled } from "@/lib/guest-ai/system-prompt";
import { shownClockKeeper } from "./shown-clock";
import { stayClaimsEnabled } from "@/lib/guest-ai/validation/stay-claims";
import type { LlmLogger } from "@/lib/guest-ai/llm/telemetry";
import type { StayPhase, ValidatedTurn } from "@/lib/guest-ai/types";
import {
  recordOpsNoAdvance,
  runDeferredMaintenance,
  runAccessSetupPending,
  type AccessSetupRunInput,
  runOps,
  type DeferredMaintenanceRunInput,
  type OpsNoAdvanceInput,
  type OpsRunInput,
} from "@/lib/guest-ai/ops/executor.server";
import type { OpsRefusalCode } from "@/lib/guest-ai/ops/contracts";
import { isEntryDay } from "@/lib/guest-ai/ops/policy";
import { onlyMilestoneRecordBlocked } from "@/lib/guest-ai/validation/output-validator";
import { runPresenceShadow, type PresenceShadowInput } from "@/lib/guest-ai/ops/presence-shadow.server";
import {
  hasOpsSignal,
  readerReasonFor,
  arrivalStepsFrom,
  readOpsSignals,
  OPS_EXTRACTOR_MIN_MS,
  OPS_EXTRACTOR_TIMEOUT_MS,
  type OpsExtractorInput,
  type OpsReaderReason,
  type OpsReading,
  type OpsSignals,
} from "./ops-extractor.server";
import {
  TURN_STAGE_MAX_MS,
  LONG_TURN,
  turnMaxOutputTokens,
  TURN_MAX_COST_USD,
  TURN_MIN_OUTPUT_TOKENS,
  TURN_REASONING_EFFORT,
  turnListingDailyCostUsd,
  turnModelId,
  type TurnGenerationRequest,
  type TurnWarning,
} from "./contracts";
import { sharedBreaker, type CircuitBreaker } from "@/lib/ai-core/router/breaker";
import { primaryModelId, usablePrimary } from "@/lib/ai-core/router/primary";
import { ESCALATE_MIN_MS, initialRoute, ROUTER_ESCALATION_MODEL, ROUTER_POLICY_VERSION } from "@/lib/ai-core/router/policy";
import { breakerKey, catalogSpec } from "@/lib/ai-core/catalog";
import { GUEST_AI_RESERVE_MODEL } from "@/lib/guest-ai/orchestrator/contracts";
import { ElasticTurn, HANDOFF_CONVERSATION_DAILY_USD, HANDOFF_TURN_CEILING_USD } from "./elastic-turn";
import { guestElasticEnabled, guestRouterEnabled } from "./router-flag";
import {
  createTurnGenerator,
  TurnGeneratorStop,
  NO_VISION,
  type TurnGenerator,
  type TurnVisionInput,
} from "./generator.server";
import { createTurnStore, type TurnResultInput, type TurnStore } from "./store.server";
import { loadReservationMark, reservationChanged, type ReservationSeen } from "@/lib/guest-ai/data/reservation-mark.server";
import type { ToolCallOutcome } from "@/lib/guest-ai/tools/executor";
import type { ToolUseInput as ToolUseRecordInput } from "@/lib/guest-ai-tool-use.server";

export type TurnPorts = Required<
  Pick<
    ChainDeps,
    | "loadContext"
    | "loadHistory"
    | "loadDossiers"
    | "loadStayAuthorizationSource"
    | "loadSenderIdentitySource"
  >
> &
  Pick<ChainDeps, "loadGuestProfile" | "loadCityEvents" | "loadLivingDocument" | "loadPendingReply" | "loadClosedIncidents"> & {
    /** M7.5.61: conferência por valor cadastrado. `null` ou ausente ⇒ só o filtro por estrutura. */
    loadRegisteredValueGuard?: (turn: ValidatedTurn, ctx: ConversationContext, signal: AbortSignal) => Promise<RegisteredValueGuard | null>;
    /** M7.5.86: retrato dos fatos da reserva, para saber se mudaram enquanto a IA escrevia. */
    loadReservationMark?: (turn: ValidatedTurn, signal: AbortSignal) => Promise<ReservationSeen | null>;
  };

export interface TurnGenerateDeps {
  db?: GuestAiDb;
  store?: TurnStore;
  validateTurnScope?: (input: TurnGenerationRequest, db: GuestAiDb) => Promise<ValidatedTurn>;
  loadOwnership?: (
    turn: ValidatedTurn,
    db: GuestAiDb,
    signal: AbortSignal,
    nowIso: string,
  ) => Promise<OwnershipLoad>;
  /** Portas de leitura da cadeia (produção: loaders reais; testes: falsos em memória). */
  ports?: (
    turn: ValidatedTurn,
    db: GuestAiDb,
    meta: { onDossierEntries: (n: number) => void; onHistoryMessages: (n: number) => void; onOfferedUrl: (url: string) => void },
  ) => TurnPorts;
  generator?: (opts: {
    /** `low` só na nova tentativa após o raciocínio estourar o teto de saída (10/11/2026). */
    reasoningEffort?: "low";
    remainingMs: () => number;
    beforeNetwork: () => Promise<boolean>;
    traceId: string;
    loadVision: () => Promise<TurnVisionInput>;
    loadToolContext: () => Promise<GuestToolContext | null>;
  }) => TurnGenerator;
  /** Rajada: há mensagem do hóspede mais nova na conversa? (produção: `hasNewerGuestMessage`). */
  checkNewerGuestMessage?: (
    turn: ValidatedTurn,
    db: GuestAiDb,
    /** Última mensagem já lida (releitura do leitor de reserva); ausente ⇒ a que disparou o turno. */
    after?: { messageId: string; at: string } | null,
  ) => Promise<"newer" | "none" | "unknown">;
  /** Releitura do leitor de reserva até a mensagem mais nova do hóspede (produção: `fetchConversationHistory`). */
  reloadHistory?: (turn: ValidatedTurn, signal: AbortSignal) => Promise<HistoryResult>;
  /** Fotos do hóspede (produção: `fetchGuestImages`; testes: falso em memória). */
  loadImages?: (turn: ValidatedTurn, db: GuestAiDb, signal: AbortSignal) => Promise<GuestImage[]>;
  /** Origem do imóvel para as ferramentas (produção: `fetchPropertyOrigin`; testes: falso em memória). */
  loadPropertyOrigin?: (turn: ValidatedTurn, db: GuestAiDb, signal: AbortSignal) => Promise<PropertyOrigin | null>;
  /** Transporte do Google Maps das ferramentas (testes: falso, sem rede). */
  toolHttp?: MapsHttp;
  /** Porta do portfólio para `query_portfolio` (produção: `fetchPortfolioListings`; testes: falso em memória). */
  loadPortfolio?: (turn: ValidatedTurn, q: PortfolioQuery, today: string, db: GuestAiDb, signal: AbortSignal) => Promise<PortfolioListing[] | null>;
  provider?: LlmProvider;
  log?: LlmLogger;
  /** Relógio de parede em ms desde a época (padrão `Date.now`). */
  now?: () => number;
  schedule?: (fn: () => void, ms: number) => () => void;
  env?: Record<string, string | undefined>;
  /** C.2: circuito por fornecedor (testes injetam um próprio). Padrão: o compartilhado da instância. */
  breaker?: CircuitBreaker;
  deadlineMs?: number;
  /**
   * Turno longo (17/11/2026): a geração roda numa requisição própria (`/api/public/ia/turno`) e usa `LONG_TURN`
   * (até 80 s, chamadas de até 45 s, raciocínio sempre `auto`, nova tentativa também `auto`).
   */
  longTurn?: boolean;
  /** M7.5.89: o que o leitor de ocorrências já concluiu sobre esta mensagem; `null` = nada ainda. Nunca se espera por ele. */
  problemReading?: () => NeedsPerson | null;
  /** Teste: intervalo de leitura quando outra execução já gera a mesma mensagem (padrão `EXISTS_POLL_MS`). */
  existsPollMs?: number;
  /** M7.5.36 2A: registro de cada consulta externa do turno (padrão: `recordToolUse`, fora do módulo da IA). */
  recordToolUse?: (i: ToolUseRecordInput) => Promise<void>;
  /** M7.5.97: teto de custo deste turno, abaixo do comum (`TURN_MAX_COST_USD`). */
  maxTurnCostUsd?: number;
  /** Teste: substitui a gravação do rastro da geração. */
  recordTrace?: (row: GenerationTrace) => Promise<void>;
  /** M7.5.68: marca de que o turno chegou à chamada do modelo. Padrão: `recordModelStage` (sem armazenamento injetado). */
  recordStage?: (input: ModelStageInput) => Promise<void>;
  /**
   * G2 · ações operacionais (padrão: `runOps`, modo por `GUEST_AI_OPS_MODE`). Roda depois da gravação da
   * sugestão, só com decisão validada; nunca altera a sugestão, e falha nunca derruba a geração.
   */
  ops?: (input: OpsRunInput) => Promise<unknown>;
  /** Manutenção adiável (01/12/2026): pendência baixa para o próximo checkout. Padrão: `runDeferredMaintenance`. */
  deferredMaintenance?: (input: DeferredMaintenanceRunInput) => Promise<unknown>;
  /** M7.5.2: pendência "cadastrar o código de acesso" antes da chegada. Padrão: `runAccessSetupPending`. */
  accessSetup?: (input: AccessSetupRunInput) => Promise<unknown>;
  /** M7.5.62: aviso interno sobre a instrução de entrada ou a entrega sem nome. Padrão: `recordEntryAccessEvent`. */
  entryAccessEvent?: (input: EntryAccessEventInput) => Promise<unknown>;
  /**
   * Bastidores (08/11/2026): extrator próprio dos sinais operacionais (padrão: `extractOpsSignals`, Reserva).
   * Roda em paralelo com a resposta assim que contexto e histórico estão lidos e NÃO depende dela dar certo.
   */
  extractOps?: (input: OpsExtractorInput) => Promise<OpsSignals | null>;
  /**
   * Observabilidade (14/11/2026): grava o motivo quando o turno terminou SEM avançar card (padrão:
   * `recordOpsNoAdvance`, só quando `ops` não é substituído). Prazo próprio de 2,5 s; nunca derruba a geração.
   */
  opsNoAdvance?: (input: OpsNoAdvanceInput) => Promise<unknown>;
  /**
   * M7.5.39: segunda leitura da entrada, em segundo plano, quando a resposta saiu sem registrá-la no dia dela. Grava ela
   * mesma o motivo na auditoria do card. Padrão: `rereadEntryAfterReply` (só quando `ops` não é substituído).
   */
  entryReread?: (input: { turn: ValidatedTurn; code: OpsRefusalCode | null; suggestionId: string | null }) => Promise<unknown>;
  /** M7.5.72: desfaz a espera da entrada criada pela IA, quando o leitor diz que o acesso não se resolveu. */
  undoEntryHold?: (turn: ValidatedTurn) => Promise<unknown>;
  /**
   * M7.5.13 (modo sombra, `GUEST_AI_PRESENCE_MODE=shadow`): evidência de presença no imóvel. SÓ observa e audita;
   * nunca escreve em card. Padrão: `runPresenceShadow` (só quando `ops` não é substituído). Melhor esforço.
   */
  presenceShadow?: (input: PresenceShadowInput) => Promise<unknown>;
  /**
   * Situação regional (26/11/2026): registra a conversa em que a resposta da IA se apoiou numa situação regional
   * confirmada (o "usada em N conversas" da faixa). Padrão: `recordRegionalUse`; melhor esforço.
   */
  regionalUse?: (input: { situationIds: string[]; conversationId: string }) => Promise<unknown>;
  /** Busca do turno que pode confirmar (ou encerrar) uma situação da região. Fora do módulo: a IA não grava no banco. */
  regionalFromSearch?: (input: { conversationId: string; searches: Array<{ result: string; urls: readonly string[] }> }) => Promise<unknown>;
}

/** Prazo máximo do registro de "não avançou": a auditoria nunca atrasa a resposta além disto. */
export const OPS_NO_ADVANCE_MAX_MS = 2_500;
/** M7.5.13: tempo mínimo que precisa sobrar do turno para a leitura em sombra (senão nem tenta). */
export const PRESENCE_MIN_MS = 3_000;

export type TurnGenerateResult =
  | {
      status: "stored";
      suggestionId: string;
      state: "available" | "no_suggestion" | "generation_failed";
      code: string | null;
      /** O que foi gravado (para a condução autônoma devolver ao canal sem reler o banco). */
      result?: {
        text: string | null;
        handoffNeeded: boolean;
        handoffUrgency: string | null;
        internalQuestion: string | null;
        outcomeKind: string | null;
        /** Pedidos formais declarados pelo modelo (decisão humana com 1 clique, 10/11/2026). */
        formalChangeRequests?: string[];
        /** Pergunta à equipe com botões (M7.5.54). */
        teamDecision?: import("@/lib/team-decision").TeamDecisionSignal | null;
        /** A mensagem trata do assunto que já está com a equipe. */
        relatedToPending?: boolean;
        /** Frase curta sobre uma decisão que só espera o toque: a conversa segue com a IA. */
        pendingAck?: boolean;
        /** Encaminhamento sem texto sobre assunto que só espera o toque da equipe (M7.5.87). */
        pendingNote?: boolean;
        /** Decisão pendente que o hóspede encerrou neste turno (M7.5.87). */
        withdrawnDecision?: string | null;
        /** Outro ponto da mesma pergunta, que segue com a equipe. */
        withdrawnRest?: string | null;
        /** UX-8 v2: decisão de credenciais declarada pelo modelo (só contrato v8); `flagOn` = chave ligada neste turno. */
        credentialDecision?: import("@/lib/guest-ai/orchestrator/contracts").CredentialDecision | null;
        credentialDecisionFlagOn?: boolean;
        /** UX-8 v2: o catálogo do turno estava disponível; sem isso nenhuma entrega é autorizada no servidor. */
        credentialCatalogOk?: boolean;
        /** M7.1-CREDS-01: o que segue ao hóspede se a credencial faltar no envio (só contrato v8). */
        textWithoutCredentials?: string | null;
        /** A IA releu a conversa e a resposta e decidiu calar (M7.5.29; antes, a lista de frases descartava a resposta). */
        bareAckWithoutQuestion?: boolean;
        /** A resposta deixa retorno para depois (consulta à equipe ou informação que ainda falta). */
        promisesReturn?: boolean;
        /** M7.5.86: retrato da reserva em que esta resposta se baseou. */
        reservationSeen?: ReservationSeen | null;
        /** M7.5.99: falas da IA posteriores à mensagem que este texto já conhecia (ids). */
        aiRepliesSeen?: readonly string[];
        /** M7.5.24 (etapa 4): a IA transferiu um problema que ela mesma declarou. */
        problemTransfer?: { relatedCaseId: string | null } | null;
        /** M7.1-CREDS-04 (etapa B): o hóspede relata um problema ou emergência, com ou sem transferência. */
        problemReported?: boolean;
        /** M7.5.17 (etapa C): a resposta atende tudo o que estava sem resposta por falha da IA. */
        pendingReplyAnswered?: PendingReply | null;
      };
    }
  | { status: "exists"; suggestionId: string; state: string }
  | { status: "daily_budget_exceeded"; suggestionId: string }
  | { status: "stale"; suggestionId: string }
  | {
      status: "skipped";
      code:
        | "superseded_by_newer_message"
        | "scope_refused"
        | "claim_invalid"
        | "claim_failed"
        | "store_failed"
        | "internal_error";
      detail: string | null;
    };

/**
 * DISJUNTOR DE RETENTATIVAS (10/11/2026): uma geração reivindicada que morreu sem gravar resultado (Worker
 * cortado no meio de um stage_timeout) é re-reivindicada pelo banco a cada 90 s — e cada nova reivindicação lia o
 * Dossiê inteiro de novo (até 7 tentativas em 2 min na mesma conversa). Permitimos UMA recuperação; da 3ª em diante
 * a mensagem é encerrada como `generation_failed` (`retry_circuit_open`) SEM chamar modelo. Só uma NOVA mensagem
 * do hóspede (outro `trigger_message_id`) gera de novo.
 */
export const TURN_MAX_GENERATION_ATTEMPTS = 2;

function failedRecord(suggestionId: string, attempt: number, outcomeCode: string) {
  return {
    suggestionId,
    attempt,
    state: "generation_failed" as const,
    text: null,
    internalQuestion: null,
    intents: [],
    strategy: null,
    handoffNeeded: false,
    handoffUrgency: null,
    outcomeKind: "technical_error" as const,
    outcomeCode,
    warnings: [],
    context: {
      stayPhase: null,
      reservationLinked: null,
      historyMessages: null,
      dossierEntries: null,
      credentialPolicy: null,
      senderIdentity: null,
      humanInCommand: null,
    },
    gateway: { modelId: null, inputTokens: null, outputTokens: null, costUsd: 0, latencyMs: null, error: null },
  };
}

const defaultSchedule = (fn: () => void, ms: number) => {
  const t = setTimeout(fn, ms);
  return () => clearTimeout(t);
};

function productionPorts(
  turn: ValidatedTurn,
  db: GuestAiDb,
  meta: { onDossierEntries: (n: number) => void; onHistoryMessages: (n: number) => void; onOfferedUrl: (url: string) => void },
): TurnPorts {
  let audiences: readonly string[] | null = null;
  let calendar: CalendarFact | null = null;
  // M7.5.7.1: reserva consecutiva anterior no MESMO imóvel (só ela empresta a conversa), calculada pelo código puro.
  let linkedReservationId: string | null = null;
  return {
    loadContext: async (t, s) => {
      const ctx = await loadConversationContext(
        // `mode: "shadow"` é o único valor do contrato do loader e significa só "sem envio autônomo" — o que vale aqui.
        {
          surface: t.surface,
          conversationId: t.conversationId,
          messageId: t.messageId,
          expectedOwnerId: t.tenantId,
          mode: "shadow",
          traceId: t.conversationId,
        },
        // O contexto usa o MESMO turno já validado pela cadeia (07/11/2026): revalidar aqui lia a conversa de novo
        // e, se a reserva fosse vinculada nesse meio-tempo, contexto e turno divergiam
        // (`reservation_conversation_mismatch`). Com o mesmo retrato, conversa ainda sem reserva segue como consulta
        // (só dados públicos, sem credenciais) em vez de travar.
        { db, validateTurnScope: async () => t },
        s,
      );
      audiences = ctx.guest.audiences;
      calendar = ctx.guest.calendar ?? null;
      if (calendar?.status === "available") for (const a of calendarAlternatives(calendar)) meta.onOfferedUrl(a.url);
      linkedReservationId = linkedStayReservationId(ctx.guest.otherReservations);
      return ctx;
    },
    loadHistory: async (t, s) => {
      let h = await fetchConversationHistory(t, { db, signal: s });
      if (h.status === "available" && linkedReservationId) {
        const linked = await fetchLinkedStayHistory(t, linkedReservationId, { db, signal: s });
        if (linked) h = { ...h, linkedStay: linked };
      }
      meta.onHistoryMessages(h.status === "available" ? h.entries.length : 0);
      return h;
    },
    loadDossiers: async (t, s) => {
      if (!audiences) throw new Error("context_not_loaded");
      const primary = await fetchPropertyDossier(primaryDossierTarget(t, audiences), {
        db,
        signal: s,
      });
      // CONSULTORA DO PORTFÓLIO (16/11/2026, caso Marcela): os imóveis do anfitrião que o calendário achou livres
      // para o período pedido ou para antecipar/prorrogar entram com o dossiê PÚBLICO (público "P", sem credencial,
      // mesmo anfitrião, não arquivado: `authorizeCandidateProperty`), para a IA saber o que oferece e conduzir a
      // reserva. Opcional: falha num candidato só o deixa de fora.
      const candidates = [];
      // Ligado por padrão; desligável com GUEST_AI_PORTFOLIO_DOSSIERS=off. Carregados em paralelo.
      const portfolioDossiersOn = process.env["GUEST_AI_PORTFOLIO_DOSSIERS"] !== "off";
      const ids = portfolioDossiersOn ? portfolioCandidateIds(calendar && calendar.status === "available" ? calendar : null) : [];
      const loaded = await Promise.all(
        ids.map(async (id) => {
          try {
            const auth = await authorizeCandidateProperty(t, id, ALTERNATIVE_PURPOSE, { db, signal: s });
            return auth.ok ? await fetchPropertyDossier(auth.target, { db, signal: s }) : null;
          } catch (e) {
            if (s.aborted) throw e;
            return null;
          }
        }),
      );
      for (const d of loaded) if (d) candidates.push(d);
      meta.onDossierEntries(primary.entries.length + primary.manuals.length + candidates.reduce((n, c) => n + c.entries.length + c.manuals.length, 0));
      return candidates.length ? { primary, candidates } : { primary };
    },
    loadStayAuthorizationSource: (t, s) => loadStayAuthorizationSource(t, { db, signal: s }),
    loadSenderIdentitySource: (t, s) => loadSenderIdentitySource(t, { db, signal: s }),
    loadGuestProfile: (t, s) => fetchGuestProfile(t, { db, signal: s }),
    loadCityEvents: (t, s) => fetchCityEvents(t, { db, signal: s }),
    loadLivingDocument: (t, s) => fetchLivingDocument(t, { db, signal: s }),
    loadPendingReply: (t) => loadPendingReply(db, t.conversationId),
    loadClosedIncidents: (_t, ids, s) => closedIncidents(abortableDb(db, s), ids),
    loadReservationMark: (t, s) => loadReservationMark(abortableDb(db, s), t.reservationId),
    loadRegisteredValueGuard: (t, ctx, s) =>
      fetchRegisteredValueGuard(
        t,
        { samePlaceIds: (ctx.guest.property.complex?.otherUnits ?? []).map((u) => u.id), released: ctx.credentialPolicy.decision === "allow" },
        { db: abortableDb(db, s) },
      ),
  };
}

const uniq = (w: TurnWarning[]): TurnWarning[] => [...new Set(w)];


/**
 * Bloqueio estrutural/semântico grava QUAL regra barrou (09/11/2026: 3 mensagens simples foram barradas e o motivo
 * não ficava registrado). O código continua casando com o CHECK do banco (`^[a-z][a-z0-9_]{0,63}$`), sem migration.
 */
export function refusalCodeWithReason(code: string, structural: readonly string[] = [], semantic: readonly string[] = []): string {
  const reason = code === "structural_block" ? structural[0] : code === "semantic_block" ? semantic[0] : undefined;
  if (!reason) return code;
  const out = `${code}_${reason}`.toLowerCase().replace(/[^a-z0-9_]/g, "_");
  return /^[a-z][a-z0-9_]{0,63}$/.test(out) ? out : code;
}

/** Desfechos sem texto que valem uma nova tentativa (corrigíveis pelo modelo). Códigos fechados; nada de texto livre. */
/**
 * Teto de cada chamada da tentativa ELÁSTICA (`auto`). Auditoria de 10/11/2026 à noite: em perguntas difíceis
 * (cancelamento, adiar datas) o Flash em `auto` pensou 23–35 s e não entregou nada, mesmo com a cadeia em 30 s.
 * Passou do teto ⇒ a chamada é cancelada e o turno refaz com raciocínio `low`, que responde em poucos segundos.
 * 12/11/2026 (caso Gilmar): 12 s cortava turnos densos, que levam 8–13 s; o teto passou a 20 s.
 */
export const TURN_AUTO_CALL_MAX_MS = 20_000;
/** Tempo mínimo restante para a nova tentativa com raciocínio `low` após saída truncada ou chamada lenta. */
export const TRUNCATED_RETRY_MIN_MS = 6_000;
/**
 * Prazo do turno AUTÔNOMO (16/11/2026, casos Matheus e Larissa): o atendimento autônomo desiste em 30 s
 * (`GENERATION_FALLBACK_MS`), entrega à equipe e o servidor encerra o processo logo depois. A geração tinha prazo de
 * 40 s e a 2ª tentativa reaproveitava o prazo calculado no início: passava dos 30 s e morria sem gravar nada (linha
 * presa em `generating`). No autônomo, tudo cabe em 26 s, e uma nova tentativa só começa com tempo para terminar.
 */
export const AUTONOMOUS_DEADLINE_MS = 26_000;
/** Tempo mínimo restante para uma 2ª chamada ao modelo no autônomo (uma chamada leva ~10–13 s). */
export const AUTONOMOUS_RETRY_MIN_MS = 14_000;
/** Intervalo de leitura do estado quando outra execução já gera a mesma mensagem. */
export const EXISTS_POLL_MS = 2_000;

/** Prazos de uma geração (pura). No turno longo a nova tentativa após timeout segue `auto`. */
export function turnTimings(p: { longTurn: boolean }): {
  deadlineMs: number;
  stageMaxMs: number;
  callMaxMs: number;
  retryMinMs: number;
  timeoutRetryEffort: "auto" | "low";
} {
  if (p.longTurn)
    return { deadlineMs: LONG_TURN.deadlineMs, stageMaxMs: LONG_TURN.stageMaxMs, callMaxMs: LONG_TURN.callMaxMs, retryMinMs: LONG_TURN.retryMinMs, timeoutRetryEffort: "auto" };
  return {
    deadlineMs: AUTONOMOUS_DEADLINE_MS,
    stageMaxMs: TURN_STAGE_MAX_MS,
    callMaxMs: TURN_AUTO_CALL_MAX_MS,
    retryMinMs: AUTONOMOUS_RETRY_MIN_MS,
    timeoutRetryEffort: "low",
  };
}

/**
 * M7.1-OPS-01 (2a): folga depois da leitura de reserva, para a política gravar e o registro de "não avançou"
 * (`OPS_NO_ADVANCE_MAX_MS`) terminar antes de a contingência do canal assumir.
 */
export const OPS_READER_TAIL_MS = 4_000;

/**
 * M7.1-OPS-01 (2a): prazo do leitor de reserva (pura). É PRÓPRIO: não desconta o que a geração gastou nem herda o
 * cancelamento dela. O único limite externo é a vida da requisição (o mesmo teto que aciona a contingência). No turno
 * longo a reserva cabe inteira depois do prazo da geração; no curto (26 s de 30 s) não há folga além dele.
 */
export function opsReaderBudgetMs(p: { longTurn: boolean; elapsedMs: number }): number {
  const ceiling = p.longTurn ? LONG_TURN.fallbackMs - OPS_READER_TAIL_MS : AUTONOMOUS_DEADLINE_MS;
  return Math.max(0, Math.min(OPS_EXTRACTOR_TIMEOUT_MS, ceiling - p.elapsedMs));
}

/** Novas tentativas corretivas depois de uma recusa (a 1ª tentativa não conta). */
export const MAX_CORRECTIVE_RETRIES = 2;

/**
 * Nota da nova tentativa (só códigos fechados, ≤ 200 caracteres): junta os motivos de todas as recusas anteriores e,
 * na última, acrescenta `ultima_tentativa` (o prompt pede só o que é fato e útil, sem o ponto que travou).
 */
export function correctiveRetryNote(reasons: readonly string[], last: boolean): string {
  const tail = last ? " ultima_tentativa" : "";
  const room = 200 - tail.length;
  let body = "";
  for (const r of reasons) {
    const next = body ? `${body}, ${r}` : r;
    if (next.length > room) break;
    body = next;
  }
  if (!body) body = (reasons[0] ?? "").slice(0, room);
  return `${body}${tail}`;
}

type GuestAccess = GuestContext["access"];

/** A resposta leva a entrega da credencial (marcador no texto)? */
export function carriesCredential(o: ChainOutcome): boolean {
  return o.kind === "reply" && hasCredentialMarker(o.text);
}

/** Motivo de uma nova tentativa (códigos fechados). O silêncio é decisão legítima e não é refeito. */
export function retryReason(o: ChainOutcome): string | null {
  if (o.kind === "refused") {
    const c = o.code as string;
    if (c === "structural_block") {
      const same = o.audit.structuralBlocks.includes("team_topic_confirm") ? o.situation?.teamTopic?.declaredKinds ?? [] : [];
      // M7.5.70: o hóspede já foi avisado de um problema; antes de insistir, a IA diz se é o mesmo
      const told = o.situation?.teamTopic?.alreadyTold === "confirm" && o.audit.structuralBlocks.some((b) => b === "silence_not_allowed" || b === "human_owned_topic_commitment");
      return `structural_block ${[...o.audit.structuralBlocks, ...same.map((k) => `pedido:${k}`), ...(told ? [RELAY_ALREADY_SAID_NOTE] : [])].join(" ")}`.slice(0, 190).toLowerCase();
    }
    if (c === "semantic_block") return `semantic_block ${o.audit.semanticBlocks.join(" ")}`.slice(0, 190).toLowerCase();
    if (c.startsWith("parse_")) return c;
  }
  return null;
}

/**
 * M7.5.48: recusas que mostram que a SITUAÇÃO mudou entre as duas leituras (equipe no comando, conversa, reserva, imóvel
 * ou lote que não são mais os mesmos). Só elas derrubam a reserva. Lista FECHADA: código novo nasce como falha da
 * releitura, porque a resposta reservada já passou em autoridade e fato e a barreira antes do envio confere de novo.
 */
export const REREAD_CHANGED_SITUATION: ReadonlySet<ChainRefusalCode> = new Set<ChainRefusalCode>([
  "ai_paused_by_team",
  "human_ownership_inconsistent",
  "reply_during_pause",
  "paused_decision_invalid",
  "batch_scope_mismatch",
  "batch_turn_mismatch",
  "batch_history_mismatch",
  "batch_contains_paused_messages",
  "tenant_unknown",
  "property_tenant_mismatch",
  "property_identity_mismatch",
  "conversation_identity_mismatch",
  "reservation_conversation_mismatch",
  "context_inconsistent",
  "credential_policy_inconsistent",
  "dossier_out_of_scope",
  "history_scope_mismatch",
]);

/** M7.5.48: a releitura não deu desfecho próprio? Resposta, silêncio, pausa e situação que mudou são dela; o resto é falha. */
export function rereadFailed(o: ChainOutcome): boolean {
  if (o.kind === "technical_error") return true;
  return o.kind === "refused" && !REREAD_CHANGED_SITUATION.has(o.code);
}

/**
 * C.2 · AJ-04: bloqueios semânticos que NUNCA escalam ao Astra, mesmo sendo refeitos pela regra anterior: vazamento e
 * guard da saída, assunto sob responsabilidade humana (autoridade da equipe) e emergência sem encaminhamento. A nova
 * tentativa deles continua como era (mesmo modelo); o router não abre um modelo mais forte para contorná-los.
 */
export const GUEST_NEVER_ESCALATE_BLOCKS: ReadonlySet<string> = new Set([
  "output_sensitive_content",
  "output_guard_failed",
  "protected_topic_second_action",
  "ambiguous_topic_commitment",
  "emergency_without_escalation",
  // só pede que a IA releia a própria decisão
  PROBLEM_STILL_OPEN_NOTE,
]);

/** O desfecho autoriza a nova tentativa no Astra? Só bloqueio corrigível (`retryReason`) sem bloqueio de autoridade. */
export function escalatableRefusal(o: ChainOutcome): boolean {
  if (retryReason(o) === null || o.kind !== "refused") return false;
  if (o.audit.structuralBlocks.some((b) => b === "team_topic_reply" || b === "team_topic_confirm")) return false; // assunto da equipe: idem
  return !o.audit.semanticBlocks.some((b) => GUEST_NEVER_ESCALATE_BLOCKS.has(b as string));
}

/**
 * M7.5.92: o turno ia terminar sem texto só porque o assunto estava com a equipe? É preciso a IA ter dito que a mensagem é
 * sobre ele. Outra necessidade (pedido formal, pergunta à equipe, dano na foto, urgência alta, emergência) segue como está.
 */
export function heldByTeamTopic(o: ChainOutcome): boolean {
  if (o.kind !== "human_action" && o.kind !== "refused") return false;
  const s = o.situation;
  if (!s || s.emergency || s.humanAction.urgency === "high") return false;
  if (o.kind === "refused") return isTeamTopicHold(s.teamTopic, [...o.audit.structuralBlocks, ...o.audit.semanticBlocks]);
  const d = o.decision;
  return d.caseRelation === "related" && !d.formalChangeRequests?.length && !d.teamDecision && !diagnosisNeedsTeam(d.visualDiagnosis ?? null);
}

/** Projeção do desfecho da cadeia para a linha do banco (só o texto final da sugestão é texto livre). */
export function projectOutcome(
  outcome: ChainOutcome,
  extra: {
    surface: string;
    humanInCommand: boolean | null;
    reservationLinked: boolean | null;
    /** Fotos do hóspede que foram ao modelo neste turno (diagnóstico visual só vale com foto). */
    imagesSent?: number;
    /** Já falamos com o hóspede há pouco: a resposta não abre com novo cumprimento. */
    greetedRecently?: boolean;
  },
): Pick<
  TurnResultInput,
  | "state"
  | "text"
  | "internalQuestion"
  | "intents"
  | "strategy"
  | "handoffNeeded"
  | "handoffUrgency"
  | "outcomeKind"
  | "outcomeCode"
  | "warnings"
> & {
  /** M7.1-CREDS-01: versão que se sustenta sem a credencial, já no formato do canal. */
  textWithoutCredentials?: string;
  stayPhase: string | null;
  credentialPolicy: "allow" | "deny" | null;
  senderIdentity: string | null;
} {
  const a = outcome.audit;
  const warnings: TurnWarning[] = [];
  const situation = "situation" in outcome ? outcome.situation : null;
  const intents = situation?.intents ?? a.decision?.intents ?? [];
  if (a.checks.unknownFacts > 0) warnings.push("unknown_facts");
  if (a.checks.sourceConflicts > 0) warnings.push("source_conflicts");
  if (a.decision?.credentialIntent === "would_deliver") warnings.push("credential_request_denied");
  if ((a.decision?.unauthorizedKinds.length ?? 0) > 0) warnings.push("unauthorized_commitment");
  // visão (v6): incidente na foto que exige a equipe ⇒ sempre encaminhado, com urgência pela gravidade
  const visual = reconcileVisualDiagnosis(
    "decision" in outcome ? outcome.decision.visualDiagnosis : null,
    extra.imagesSent ?? 0,
  );
  const visualHandoff = diagnosisNeedsTeam(visual);
  // Dúvida de informação nunca aciona a equipe (titular, 02/12/2026, caso Carolina): handoff marcado pelo
  // modelo num turno só de informação é descartado; a resposta segue intacta. Se ela promete retorno, o pedido fica (M7.5.90).
  const teamTopic = situation?.teamTopic;
  const teamAck = outcome.kind === "reply" && teamTopic?.state === "ack"; // o aviso à equipe acompanha a frase curta
  const infoOnly = outcome.kind === "reply" && !visualHandoff && !teamAck && !outcome.promiseNeedsRequest && isInformationOnlyHandoff(outcome.decision, outcome.text);
  if (!infoOnly && (situation?.humanAction.needed || a.decision?.handoff.needed || visualHandoff))
    warnings.push("handoff_recommended");
  if (situation?.emergency || intents.includes("emergency")) warnings.push("emergency");
  if (
    extra.surface === "airbnb" &&
    a.checks.senderIdentity &&
    a.checks.senderIdentity.status !== "resolved"
  )
    warnings.push("sender_identity_unresolved");
  if (extra.humanInCommand) warnings.push("human_in_command");
  if (extra.reservationLinked === false) warnings.push("reservation_not_linked");
  if (a.checks.dossierScope === "not_provided" || a.checks.dossierScope === "not_run")
    warnings.push("dossier_unavailable");
  if (intents.includes("formal_change_request")) warnings.push("formal_change_request");
  const declared = infoOnly
    ? { needed: false, urgency: null }
    : (situation?.humanAction ?? a.decision?.handoff ?? { needed: false, urgency: null });
  const rank = { low: 0, normal: 1, high: 2 } as const;
  const visualUrgency = visual && visualHandoff ? diagnosisUrgency(visual) : null;
  const handoff =
    visualHandoff && visualUrgency
      ? {
          needed: true,
          urgency:
            declared.urgency && rank[declared.urgency as keyof typeof rank] >= rank[visualUrgency]
              ? declared.urgency
              : visualUrgency,
        }
      : declared;
  const base = {
    intents: [...intents],
    strategy: a.decision?.strategy ?? null,
    handoffNeeded: handoff.needed,
    handoffUrgency: handoff.urgency,
    stayPhase: null as string | null,
    credentialPolicy: a.checks.credentialPolicy,
    senderIdentity: a.checks.senderIdentity?.status ?? "not_evaluated",
    internalQuestion: null as string | null,
  };
  const shape = (text: string) =>
    formatForChannel(extra.greetedRecently ? stripOpeningGreeting(stripRoboticAck(text)) : stripRoboticAck(text), extra.surface);
  switch (outcome.kind) {
    case "reply":
      // `[[info:…]]`/`[[tag:…]]` seguem até o slot, que os resolve com a D9 (`outbound-text.ts`)
      return {
        ...base,
        state: "available",
        // Pilar 3: forma do canal (letras estilizadas, Markdown, links no Airbnb); conteúdo intacto.
        // Visão: sem frase de recibo de anexo no início ("recebi sua foto"), rede de segurança do prompt.
        text: shape(outcome.text),
        ...(outcome.textWithoutCredentials ? { textWithoutCredentials: shape(outcome.textWithoutCredentials) } : {}),
        strategy: outcome.strategy,
        // resposta + encaminhamento: o que a equipe precisa fazer vai ao chamado e ao push (caso Nailton, 18/11/2026)
        internalQuestion: handoff.needed ? (outcome.decision.handoff.question ?? "").trim().slice(0, 1000) || null : null,
        outcomeKind: "reply",
        outcomeCode:
          teamAck && teamTopic
            ? teamTopicAckCode(teamTopic.caseIds)
            : handoff.needed && (commitmentKindsOf(outcome.decision) ?? []).includes("team_relay")
              ? TEAM_RELAY_SAID_CODE
              : null,
        warnings: uniq(warnings),
      };
    case "human_action":
      return {
        ...base,
        state: "no_suggestion",
        text: null,
        internalQuestion: outcome.question.slice(0, 1000) || null,
        outcomeKind: "human_action",
        outcomeCode: "human_action",
        warnings: uniq([...warnings, "handoff_recommended"]),
      };
    case "silence":
      return {
        ...base,
        state: "no_suggestion",
        text: null,
        outcomeKind: "silence",
        outcomeCode: "silence",
        warnings: uniq(warnings),
      };
    case "paused":
      return {
        ...base,
        state: "no_suggestion",
        text: null,
        outcomeKind: "paused",
        outcomeCode: "human_pause_active",
        warnings: uniq([...warnings, "human_in_command"]),
      };
    case "urgent_internal_alert":
      return {
        ...base,
        state: "no_suggestion",
        text: null,
        outcomeKind: "urgent_internal_alert",
        outcomeCode: "urgent_internal_alert",
        warnings: uniq([...warnings, "emergency", "handoff_recommended"]),
        handoffNeeded: true,
        handoffUrgency: "high",
      };
    case "refused":
      // M7.5.24: não houve resposta possível fora do assunto da equipe ⇒ só a equipe é avisada. Não é falha técnica:
      // o plano B por palavras não roda e nenhuma segunda decisão é aberta.
      if (teamTopic && isTeamTopicHold(teamTopic, [...a.structuralBlocks, ...a.semanticBlocks]))
        return {
          ...base,
          state: "no_suggestion",
          text: null,
          handoffNeeded: true,
          handoffUrgency: handoff.urgency ?? "normal",
          internalQuestion: teamTopicNotice(teamTopic.topics),
          outcomeKind: "human_action",
          outcomeCode: TEAM_TOPIC_HELD_CODE,
          warnings: uniq([...warnings, "handoff_recommended"]),
        };
      return {
        ...base,
        state: "generation_failed",
        text: null,
        outcomeKind: "refused",
        outcomeCode: refusalCodeWithReason(outcome.code, a.structuralBlocks, a.semanticBlocks),
        warnings: uniq(warnings),
      };
    case "technical_error":
      return {
        ...base,
        state: "generation_failed",
        text: null,
        outcomeKind: "technical_error",
        outcomeCode: outcome.code,
        warnings: uniq(warnings),
      };
  }
}

/**
 * M7.5.24 (etapa 4) — a IA declarou o problema (`problem_report`) e a transferência. Assunto já aberto que ela não ligou a
 * UM chamado não vira problema novo: ele já existe na conversa, só não se sabe em qual item.
 */
export function problemTransferOf(outcome: ChainOutcome, handoffNeeded: boolean): { relatedCaseId: string | null } | null {
  const s = "situation" in outcome ? outcome.situation : null;
  if (!s || !handoffNeeded || !s.intents.includes("problem_report")) return null;
  if (s.existingCase === "related" && !s.relatedCaseId) return null;
  return { relatedCaseId: s.relatedCaseId ?? null };
}

/** Gera (ou reaproveita) a sugestão da IA para a mensagem do hóspede. Nunca lança. */
export async function generateGuestAiTurn(
  req: TurnGenerationRequest,
  deps: TurnGenerateDeps = {},
): Promise<TurnGenerateResult> {
  const env = deps.env ?? process.env;
  const returned = req.credentialsReturned ?? [];
  // relógio de PAREDE (ms desde a época): a cadeia o usa para datas (fase da estadia, janela D9, pausa) e o
  // prazo global é medido pelo mesmo relógio. Nunca `performance.now` aqui (origem ≠ época).
  const now = deps.now ?? (() => Date.now());
  const schedule = deps.schedule ?? defaultSchedule;
  const started = now();
  const timings = turnTimings({ longTurn: deps.longTurn === true });
  const elasticOn = guestElasticEnabled(env) && !deps.generator;
  const deadlineMs = deps.deadlineMs ?? timings.deadlineMs;
  // com a passagem, a geração pode ter dois modelos em sequência: a etapa usa o prazo do turno (que não muda)
  const stageMaxMs = elasticOn ? deadlineMs : timings.stageMaxMs;
  const remainingMs = () => Math.max(0, deadlineMs - (now() - started));
  const controller = new AbortController();
  const cancelTimer = schedule(() => controller.abort(), deadlineMs);
  let claimed: { suggestionId: string; attempt: number } | null = null;
  let store: TurnStore | null = null;

  try {
    const db = deps.db ?? (await getGuestAiDb());
    store = deps.store ?? createTurnStore(await getGuestAiTurnRpc());

    // 1) escopo validado no backend (fail-closed)
    let turn: ValidatedTurn;
    try {
      turn = deps.validateTurnScope
        ? await deps.validateTurnScope(req, db)
        : await realValidateTurnScope(
            {
              surface: req.surface,
              conversationId: req.conversationId,
              messageId: req.messageId,
              expectedOwnerId: req.expectedOwnerId ?? null,
            },
            { db: abortableDb(db, controller.signal) },
          );
    } catch (e) {
      return {
        status: "skipped",
        code: "scope_refused",
        detail: e instanceof GuestAiScopeError ? e.code : "lookup_failed",
      };
    }

    // 1c) rajada: o hóspede já mandou outra mensagem depois desta ⇒ quem responde é a geração da mais nova, que vê
    // o conjunto inteiro como um único turno (uma resposta só). Leitura incerta ⇒ segue gerando.
    const newer = deps.checkNewerGuestMessage
      ? await deps.checkNewerGuestMessage(turn, db)
      : await hasNewerGuestMessage(turn, {
          db: abortableDb(db, controller.signal),
          signal: controller.signal,
        });
    if (newer === "newer")
      return { status: "skipped", code: "superseded_by_newer_message", detail: null };

    // 2) reivindicação idempotente (uma sugestão por mensagem; teto diário; anteriores ⇒ superseded)
    const claim = await store.claim({
      tenantId: turn.tenantId,
      propertyId: turn.propertyId,
      conversationId: turn.conversationId,
      triggerMessageId: turn.messageId,
      surface: turn.surface,
      dailyCostLimitUsd: turnListingDailyCostUsd(env), // teto POR ANÚNCIO; a conta soma os anúncios (no banco)
      turnCostCeilingUsd: TURN_MAX_COST_USD,
    });
    if (claim.kind === "exists") {
      // outra execução já gera esta mensagem (ex.: disparo repetido): acompanha até ela terminar, para o slot saber
      // se a resposta saiu (silêncio aqui) ou se falhou (contingência), em vez de encaminhar às cegas (17/11/2026)
      let state: string = claim.state;
      const pollMs = deps.existsPollMs ?? EXISTS_POLL_MS;
      for (let i = Math.floor(deadlineMs / Math.max(1, pollMs)); state === "generating" && i > 0 && remainingMs() > pollMs; i--) {
        await new Promise<void>((resolve) => setTimeout(resolve, pollMs));
        const s = await store.state(claim.suggestionId).catch(() => null);
        if (!s || s.state === "missing") break;
        state = s.state;
      }
      return { status: "exists", suggestionId: claim.suggestionId, state };
    }
    if (claim.kind === "daily_budget_exceeded")
      return { status: "daily_budget_exceeded", suggestionId: claim.suggestionId };
    if (claim.kind === "invalid")
      return { status: "skipped", code: "claim_invalid", detail: claim.reason };
    if (claim.kind !== "claimed") return { status: "skipped", code: "claim_failed", detail: null };
    claimed = { suggestionId: claim.suggestionId, attempt: claim.attempt };
    if (claim.attempt > TURN_MAX_GENERATION_ATTEMPTS) {
      const r = await store.store(failedRecord(claim.suggestionId, claim.attempt, "retry_circuit_open"));
      if (r.kind === "stale") return { status: "stale", suggestionId: claim.suggestionId };
      return { status: "stored", suggestionId: claim.suggestionId, state: "generation_failed", code: "retry_circuit_open" };
    }

    // 3) posse humana (só leitura, para o cartão) — nunca veto
    let humanInCommand: boolean | null = null;
    const readHumanInCommand = async (): Promise<boolean | null> => {
      const nowIso = new Date(now()).toISOString();
      const own = deps.loadOwnership
        ? await deps.loadOwnership(turn, db, controller.signal, nowIso)
        : await loadConversationOwnership(turn, { db, signal: controller.signal, nowIso });
      return own.status === "identified" || own.status === "none"
        ? deriveHumanOwnership(own.row, nowIso).aiPausedByTeam
        : null;
    };
    try {
      humanInCommand = await readHumanInCommand();
    } catch {
      humanInCommand = null;
    }

    // 4) cadeia real com o gerador da IA
    let dossierEntries: number | null = null;
    let historyMessages: number | null = null;
    let reservationLinked: boolean | null = null;
    let stayPhase: string | null = null;
    let stayMoment: BookingMoment | null = null;
    let noPlatformEvent = false;
    let opsPhase: StayPhase | null = null;
    // M7.5.2: método de acesso e estadia do turno (pendência "cadastrar o código" antes da chegada)
    let opsAccess: AccessSetupRunInput["access"] = null;
    let opsStay: AccessSetupRunInput["stay"] = null;
    let opsTimezone: string | null = null;
    let opsCheckInAt: string | null = null;
    let opsCheckOutAt: string | null = null;
    // M7.5.82: anúncios que o servidor entregou neste turno, pelo calendário ou pela busca (a leitura deles é autorizada)
    const offeredNow = new Set<string>();
    const meta = {
      onOfferedUrl: (url: string) => {
        const listingId = airbnbRoomsId(url, { officialOnly: true });
        if (listingId) offeredNow.add(listingId);
      },
      onDossierEntries: (n: number) => (dossierEntries = n),
      onHistoryMessages: (n: number) => (historyMessages = n),
    };
    const ports = (deps.ports ?? productionPorts)(turn, abortableDb(db, controller.signal), meta);
    const s = store;
    const c = claimed;
    // RAJADA ANTES DA REDE (01/12/2026): além do estado do turno, confere se o hóspede já mandou mensagem mais
    // nova. Assim a geração desta é dispensada ANTES de gastar a chamada (sem custo: nada sai para o provedor),
    // em vez de esperar o turno da mensagem nova ser reivindicado e jogar fora uma resposta já paga. Não cancela
    // chamada em andamento: cancelada no meio, o livro registra o pior caso reservado (resultado incerto), que é
    // maior que o custo real de terminar. Leitura incerta ⇒ segue (nunca perder a resposta por erro de leitura).
    let newerBeforeNetwork = false;
    // M7.5.68: turno encerrado no meio pelo servidor não deixa rastro. Esta marca, uma por turno, diz se ele chegou ao
    // modelo. Sai antes da chamada, sem espera: gravar não atrasa nem derruba a resposta.
    let stageMarked = false;
    const stageWriter = deps.recordStage ?? (deps.store ? null : recordModelStage);
    const markModelStage = () => {
      if (stageMarked || !stageWriter) return;
      stageMarked = true;
      void Promise.resolve()
        .then(() => stageWriter({ turn, suggestionId: c.suggestionId, attempt: c.attempt, elapsedMs: now() - started }))
        .catch(() => console.error("[ia-turno] marca de etapa falhou"));
    };
    const beforeNetwork = async () => {
      const st = await s.state(c.suggestionId);
      if (!st || st.state !== "generating" || st.attempt !== c.attempt) return false;
      const newer = deps.checkNewerGuestMessage
        ? await deps.checkNewerGuestMessage(turn, db).catch(() => "unknown" as const)
        : await hasNewerGuestMessage(turn, {
            db: abortableDb(db, controller.signal),
            signal: controller.signal,
          }).catch(() => "unknown" as const);
      if (newer === "newer") {
        newerBeforeNetwork = true;
        return false;
      }
      markModelStage();
      return true;
    };
    // visão: só consulta fotos se o histórico do turno tiver imagem do hóspede; ids citáveis vêm do histórico
    let history: HistoryResult | null = null;
    let registered: RegisteredValueGuard | null = null;
    // etapas de chegada do imóvel da reserva (dossiê já lido para a resposta; nenhuma consulta a mais)
    let arrivalSteps: string | null = null;
    // UMA CABEÇA SÓ (11/11/2026, decisão do titular; caso Vânia): quem lê o que aconteceu (entrada, saída,
    // previsão) é a MESMA decisão validada que responde ao hóspede, com o contexto completo. A política
    // determinística (ops/policy.ts) continua sendo a trava. O leitor separado só entra se a resposta falhar.
    const opsRun = deps.ops ?? ((i: OpsRunInput) => runOps(i, { env }));
    const readOps = async (i: OpsExtractorInput): Promise<OpsReading> => {
      if (!deps.extractOps) return await readOpsSignals(i, { provider: deps.provider, log: deps.log });
      const signals = await deps.extractOps(i);
      return {
        signals,
        reason: !signals ? "reader_model_failed" : hasOpsSignal(signals) ? null : readerReasonFor(signals),
      };
    };
    // auditoria do "não avançou": o motivo do leitor e se algum sinal chegou a ser avaliado pela política
    let noAdvanceReason: OpsRefusalCode | null = null;
    let readerRan = false;
    let opsEvaluated = false;
    const trackOps = async (i: OpsRunInput): Promise<string | undefined> => {
      const r = (await opsRun(i)) as { status?: string } | undefined;
      if (r?.status === "done") opsEvaluated = true;
      return r?.status;
    };
    // LEITOR DE RESERVA (11/11/2026, "uma cabeça só"): só roda quando a resposta NÃO produziu decisão validada
    // (prazo, erro, saída inválida, bloqueio). M7.1-OPS-01 (2a): prazo e cancelamento PRÓPRIOS, para que uma geração
    // que gastou o tempo inteiro não leve junto o "já saímos" do hóspede. Continua dentro da mesma requisição.
    const undoEntryHold: NonNullable<TurnGenerateDeps["undoEntryHold"]> =
      deps.undoEntryHold ?? (async (t) => (deps.ops ? undefined : (await import("@/lib/guest-silent-facts.server")).undoEntryHoldOf(t)));
    const runReaderFallback = async (): Promise<void> => {
      if (!opsPhase || !history || history.status !== "available") return;
      if (opsPhase !== "pre_stay" && opsPhase !== "in_stay" && opsPhase !== "post_checkout") return;
      readerRan = true;
      // Sem leitura do modelo, as travas DETERMINÍSTICAS da política (entrada assistida e late checkout
      // concedidos pela equipe) ainda rodam sobre o histórico (caso Ary, 12/11/2026): custo zero, sem modelo.
      const deterministicOnly = async (): Promise<void> => {
        try {
          await trackOps({
            turn,
            decision: { hospitalityMilestone: null, milestoneQuote: null, guestEtas: [] },
            history,
            phase: opsPhase!,
            timezone: opsTimezone,
            suggestionId: claimed?.suggestionId ?? null,
          });
        } catch {
          console.error("[ia-turno] travas determinísticas falharam");
        }
      };
      const readerStarted = now();
      const budgetMs = opsReaderBudgetMs({ longTurn: deps.longTurn === true, elapsedMs: readerStarted - started });
      if (budgetMs < OPS_EXTRACTOR_MIN_MS) {
        noAdvanceReason = "reader_deadline";
        await deterministicOnly();
        return;
      }
      const readerController = new AbortController();
      const cancelReaderTimer = schedule(() => readerController.abort(), budgetMs);
      // Mensagem posterior prevalece. Se o hóspede já escreveu de novo, a conversa é recarregada UMA vez e o leitor vê
      // o conjunto (a fala deste turno e as seguintes), com uma eventual correção à vista: o turno da mais nova pode
      // nem gerar (um "obrigado" é calado) e o fato se perderia. Se chegar outra DURANTE a leitura, não grava.
      const guestWroteAfter = async (after: { messageId: string; at: string } | null): Promise<boolean> => {
        const newerMessage = deps.checkNewerGuestMessage
          ? await deps.checkNewerGuestMessage(turn, db, after).catch(() => "unknown" as const)
          : await hasNewerGuestMessage(turn, {
              db: abortableDb(db, readerController.signal),
              signal: readerController.signal,
              after,
            }).catch(() => "unknown" as const);
        return newerMessage === "newer";
      };
      try {
        let readHistory: HistoryResult = history;
        let lastRead: { messageId: string; at: string } | null = null;
        if (await guestWroteAfter(null)) {
          const fresh = deps.reloadHistory
            ? await deps.reloadHistory(turn, readerController.signal).catch(() => null)
            : await fetchConversationHistory(turn, {
                db,
                signal: readerController.signal,
                throughLatestGuest: true,
              }).catch(() => null);
          const last = fresh?.status === "available" ? fresh.entries.at(-1) : undefined;
          // sem o conjunto não há como saber se a fala nova corrige a antiga ⇒ não grava
          if (!fresh || !last || last.messageId === turn.messageId) {
            noAdvanceReason = "reader_newer_message";
            await deterministicOnly();
            return;
          }
          readHistory = registered ? registered.cleanHistory(fresh) : fresh;
          lastRead = { messageId: last.messageId, at: last.at };
        }
        const sinceMessageId = lastRead ? turn.messageId : null;
        const reading = await readOps({
          history: readHistory,
          sinceMessageId,
          phase: opsPhase,
          timezone: opsTimezone,
          checkInAt: opsCheckInAt,
          checkOutAt: opsCheckOutAt,
          now: new Date(now()),
          arrivalSteps,
          traceId: claimed?.suggestionId ?? turn.messageId,
          cost: claimed
            ? { origin: "guest_reply.ops_signals", turnId: claimed.suggestionId }
            : { origin: "guest_reply.ops_signals", conversationId: turn.conversationId, messageId: turn.messageId },
          remainingMs: () => Math.max(0, budgetMs - (now() - readerStarted)),
          signal: readerController.signal,
        });
        const signals = reading.signals;
        if (!signals) {
          noAdvanceReason = reading.reason ?? "reader_model_failed";
          await deterministicOnly();
          return;
        }
        if (!hasOpsSignal(signals)) {
          noAdvanceReason = reading.reason ?? "reader_no_signal";
          // M7.5.72: acesso não resolvido, dito pelo leitor, desfaz a espera que a IA tinha criado
          if (reading.reason === "reader_abstain_access_unresolved") await undoEntryHold(turn);
        }
        else if (await guestWroteAfter(lastRead)) {
          noAdvanceReason = "reader_newer_message";
          await deterministicOnly();
          return;
        }
        const status = await trackOps({
          turn,
          decision: signals,
          history: readHistory,
          sinceMessageId,
          phase: opsPhase,
          timezone: opsTimezone,
          suggestionId: claimed?.suggestionId ?? null,
        });
        // havia fato lido e a gravação falhou: a auditoria diz isso, nunca "sem sinal"
        if (status === "error" && hasOpsSignal(signals)) noAdvanceReason = "reader_write_failed";
      } catch {
        console.error("[ia-turno] leitor de reserva falhou");
      } finally {
        cancelReaderTimer();
      }
    };
    const loadVision = async (): Promise<TurnVisionInput> => {
      if (!history || history.status !== "available") return NO_VISION;
      const refs = new Map(history.entries.map((e) => [e.messageId, e.ref]));
      if (!history.entries.some((e) => e.speaker === "guest" && e.media?.kind === "image"))
        return NO_VISION;
      const images = deps.loadImages
        ? await deps.loadImages(turn, db, controller.signal)
        : await fetchGuestImages(turn, {
            db: abortableDb(db, controller.signal),
            signal: controller.signal,
          });
      const ref = (id: string | null) => (id ? (refs.get(id) ?? null) : null);
      return {
        images: images
          .filter((i): i is Extract<GuestImage, { status: "loaded" }> => i.status === "loaded")
          .map((i) => ({
            ref: ref(i.messageId),
            at: i.at,
            dataUrl: i.dataUrl,
            tokenBound: i.tokenBound,
          })),
        failed: images
          .filter((i): i is Extract<GuestImage, { status: "failed" }> => i.status === "failed")
          .map((i) => ({ ref: ref(i.messageId), at: i.at })),
      };
    };
    // ferramentas de consulta (Google Places / rotas): origem = coordenadas do imóvel do turno validado
    const loadToolContext = async (): Promise<GuestToolContext | null> => {
      const o = deps.loadPropertyOrigin
        ? await deps.loadPropertyOrigin(turn, db, controller.signal)
        : await fetchPropertyOrigin(turn, { db: abortableDb(db, controller.signal), signal: controller.signal });
      if (!o) return null;
      // Frente 2 (01/12/2026): data de hoje no fuso do imóvel (portfólio e "consultado em" da busca web), termos
      // privados que nunca saem numa busca externa (nome do hóspede) e a porta do portfólio presa a ESTE turno.
      const tz = o.city || o.country ? propertyTimeZoneOrNull(o.city, o.country) : null;
      const today = tz ? localDate(new Date(now()).toISOString(), tz) : null;
      const portfolio = today
        ? (q: PortfolioQuery, signal: AbortSignal) =>
            deps.loadPortfolio
              ? deps.loadPortfolio(turn, q, today, db, signal)
              : fetchPortfolioListings(turn, q, { today }, { db: abortableDb(db, controller.signal), signal })
        : null;
      return {
        origin: o.origin,
        city: o.city,
        region: o.region,
        country: o.country,
        surface: turn.surface,
        today,
        privateTerms: guestPrivateTerms(turn.guestName),
        portfolio,
        ownPlace: (destination: string, signal: AbortSignal) => fetchOwnPlace(turn, destination, { db: abortableDb(abortableDb(db, controller.signal), signal) }),
        offeredNow,
        searchPages: new Map<string, string>(),
        portfolioUnit: (q: { name: string; checkin: string | null; checkout: string | null }, signal: AbortSignal) => fetchPortfolioUnit(turn, q, { db: abortableDb(abortableDb(db, controller.signal), signal) }),
        pastConversations: pastConversationsPort(turn, (signal) => abortableDb(abortableDb(db, controller.signal), signal)),
        surroundings: async (signal: AbortSignal) => {
          const at = new Date(now());
          const read = await fetchSurroundingsMessages(turn, at, { db: abortableDb(abortableDb(db, controller.signal), signal) });
          if (!read) return null;
          const trace = claimed?.suggestionId ?? turn.messageId;
          const reports = await readSurroundings({ messages: read.messages, now: at, traceId: trace, cost: { origin: "guest_reply.surroundings", turnId: trace }, remainingMs: () => 6_000, signal });
          return reports ? { reports, partial: read.partial } : null;
        },
        offeredListing: (id: string, signal: AbortSignal) => fetchOfferedListing(turn, id, { offeredNow: offeredNow.has(id) }, { db: abortableDb(abortableDb(db, controller.signal), signal) }),
        // Etapa 2.1B: só carimba a evidência de unidades com a conta do turno validado (nunca vai ao modelo)
        evidenceScope: { tenantId: turn.tenantId },
      };
    };
    // custo das rodadas já encerradas deste turno: entra no teto da rodada seguinte e no total gravado no turno
    let spentInTurnUsd = 0;
    // Modelo do turno: o principal (ou o fixado na variável). Nenhuma palavra do hóspede escolhe o modelo.
    let turnModel = turnModelId(env);
    const modelDrops: string[] = [];
    const primaryModel = primaryModelId("guest", env);
    /**
     * C.2 (Router Elástico, chave `GUEST_AI_ROUTER`): Gemini primário; Astra na rota inicial só com o circuito do
     * Gemini aberto; e na 1ª nova tentativa de bloqueio CORRIGÍVEL (`retryReason`, AJ-04). Desligada (padrão),
     * `GUEST_AI_MODEL` fixado ou `GUEST_AI_MODEL_TIERING=off`: nada aqui roda.
     */
    const routerOn = guestRouterEnabled(env) && !deps.generator;
    const breaker = deps.breaker ?? sharedBreaker;
    /** Passagem decidida pelo modelo: uma ida e uma volta no TURNO, somando as novas tentativas. */
    const elastic = elasticOn
      ? new ElasticTurn({
          primary: catalogSpec(turnModel)!,
          canUse: (target) => breaker.canUse(breakerKey(target)),
          teamTookOver: async () => humanInCommand !== true && (await readHumanInCommand()) !== false,
          reserve: async () =>
            (await s.reserveHandoff?.({
              suggestionId: c.suggestionId,
              attempt: c.attempt,
              turnCeilingUsd: HANDOFF_TURN_CEILING_USD,
              conversationDailyUsd: HANDOFF_CONVERSATION_DAILY_USD,
              dailyCostLimitUsd: turnListingDailyCostUsd(env),
            })) ?? null,
        })
      : null;
    const astraMinMs = () => Math.max(timings.retryMinMs, ESCALATE_MIN_MS);
    let routedInitial = false;
    /**
     * O teto de custo nunca cala a IA (25/12/2026): outro modelo barrado pelo orçamento do turno ⇒ o MESMO turno segue
     * no principal, com o que já foi gasto descontado do teto. No principal, o teto continua sendo a parada final.
     */
    const generateWithinBudget: ChainDeps["generate"] = async (prompt, sg) => {
      try {
        return await generator.generate(prompt, sg);
      } catch (e) {
        const overBudget = e instanceof TurnGeneratorStop && e.code === "budget_turn_exceeded";
        if (!overBudget || deps.generator || turnModel === GUEST_AI_RESERVE_MODEL) throw e;
        console.warn("[ia-turno] teto do turno barrou o modelo; segue no principal", turnModel);
        spentInTurnUsd += generator.telemetry().costUsd;
        modelDrops.push(`${turnModel}>${GUEST_AI_RESERVE_MODEL}:teto`);
        turnModel = GUEST_AI_RESERVE_MODEL;
        generator = makeGenerator();
        return generator.generate(prompt, sg);
      }
    };
    const routeLog = (attempt: number, kind: "inicial" | "nova_tentativa", model: string, reasonCodes: string[], score = 0) => {
      try {
        console.info(
          "[guest-ai-router]",
          JSON.stringify({ turnId: claimed!.suggestionId, attempt, policy: ROUTER_POLICY_VERSION, kind, model, reasonCodes, score }),
        );
      } catch {
        /* registro nunca derruba o turno */
      }
    };
    // Etapa 2.1B · Fase 2: chave do contrato v7 lida UMA vez por turno e repetida em todas as tentativas (sem mistura
    // v6/v7 dentro do turno; desligar vale a partir do turno seguinte). Só "on" exato liga; ausente = desligada.
    const unitRefsV7 = unitRefsV7Enabled(env);
    // UX-8 v2: chave do contrato v8 das credenciais, lida UMA vez por turno (mesma regra da v7; desligada = tudo como antes).
    const credentialDecision = credentialDecisionEnabled(env);
    // M7.5.20 (parte 2): lida UMA vez por turno; só a nova tentativa depois de uma acusação de noite ocupada a usa.
    const stayClaims = stayClaimsEnabled(env);
    const retryAtEnd = retryAtEndEnabled(env);
    const groupedSheet = groupedSheetEnabled(env);
    const compactSheet = compactSheetEnabled(env);
    // M7.5.106 (etapa 2): lida UMA vez por turno, igual em todas as tentativas; desligada = tudo como antes.
    const interpretation = interpretationEnabled(env);
    // M7.5.36 2A: consultas externas do turno (todas as tentativas), gravadas no fim, fora do caminho da resposta
    const toolUses: Array<{ o: ToolCallOutcome; delivered: boolean; at: Date }> = [];
    const buildGenerator = (effort?: "low") => {
      // as consultas DESTA tentativa (o gerador é de uso único; ids de chamada se repetem entre tentativas)
      const mine: typeof toolUses = [];
      return deps.generator
        ? deps.generator({ ...(effort ? { reasoningEffort: effort } : {}), remainingMs, beforeNetwork, traceId: claimed!.suggestionId, loadVision, loadToolContext })
        : createTurnGenerator({
            cost: { origin: "guest_reply.generation", turnId: claimed!.suggestionId },
            spentBeforeUsd: spentInTurnUsd,
            ...(deps.maxTurnCostUsd !== undefined ? { maxTurnCostUsd: deps.maxTurnCostUsd } : {}),
            modelId: turnModel,
            maxOutputTokens: turnMaxOutputTokens(turnModel),
            minOutputTokens: TURN_MIN_OUTPUT_TOKENS,
            // elasticidade nativa: sem tabela por assunto; o modelo dosa o raciocínio, o custo é contido por fora
            reasoningEffort: effort ?? TURN_REASONING_EFFORT,
            // a tentativa elástica (`auto`) tem teto próprio por chamada; a de raciocínio curto usa o que resta
            ...(effort ? {} : { callTimeoutMs: timings.callMaxMs }),
            remainingMs,
            beforeNetwork,
            traceId: claimed!.suggestionId,
            provider: deps.provider,
            log: deps.log,
            loadVision,
            loadToolContext,
            toolHttp: deps.toolHttp,
            onToolUse: (o) => {
              const row = { o, delivered: false, at: new Date() };
              toolUses.push(row);
              mine.push(row);
            },
            onToolDelivered: (list) => {
              for (const u of mine) if (list.includes(u.o)) u.delivered = true;
            },
            ...(routerOn || elastic ? { breaker } : {}),
            ...(elastic ? { elastic } : {}),
          });
    };
    /** Todos os geradores do turno: as quedas de modelo de cada tentativa vão ao rastro, não só as da última. */
    const generators: ReturnType<typeof buildGenerator>[] = [];
    /** Só medição (`prefixo:`): o que cada tentativa mandou e quem mandou. Nunca sai da memória. */
    const sentPrompts: Array<{ system: string; user: string; by: ReturnType<typeof buildGenerator> }> = [];
    const makeGenerator = (effort?: "low") => {
      const g = buildGenerator(effort);
      generators.push(g);
      return g;
    };
    let credentialCatalogOk = false;
    let teamContextUnavailable = false;
    // M7.5.92: ocorrências vistas com a equipe em qualquer leitura deste turno, e tudo o que a última leitura mostrou com ela
    const seenWithTeam = new Set<string>();
    let withTeamNow: string[] = [];
    /** M7.5.99: falas da IA lidas por TODAS as tentativas (a que vale pode não ser a última). */
    let aiRepliesSeen: string[] | null = null;
    let guestAccess: GuestAccess | null = null;
    let hasCatalog = false;
    let generator = makeGenerator();
    const withShownClock = retryAtEnd ? shownClockKeeper() : (ctx: ConversationContext) => ctx;
    const chainDeps: ChainDeps = {
      loadContext: async (t, sg) => {
        const loaded = await ports.loadContext(t, sg);
        const ctx =
          returned.length || req.forgottenQuestion || req.inquiryFollowUp
            ? { ...loaded, guest: { ...loaded.guest, ...(returned.length ? { credentialsReturned: returned } : {}), ...(req.forgottenQuestion ? { forgottenQuestion: true as const } : {}), ...(req.inquiryFollowUp ? { inquiryFollowUp: req.inquiryFollowUp } : {}) } }
            : loaded;
        for (const incident of teamOwnedIncidentIds(ctx.guest.openCases)) seenWithTeam.add(incident);
        withTeamNow = teamOwnedCases(ctx.guest.openCases).map((c) => c.id);
        reservationLinked = !!ctx.guest.stay;
        credentialCatalogOk = ctx.guest.credentialCatalog?.status === "ok";
        guestAccess = ctx.guest.access ?? null;
        hasCatalog = ctx.guest.credentialCatalog !== undefined;
        stayPhase = ctx.guest.phase;
        stayMoment = bookingMoment({
          phase: ctx.guest.phase,
          linked: !!ctx.guest.stay,
          bookedMinutesAgo: ctx.guest.stay?.bookedMinutesAgo,
          inquiryKind: ctx.guest.inquiry ? (ctx.guest.inquiry.kind ?? "inquiry") : ctx.guest.inquiryAbsent ? "none" : "unknown",
          requestOutcome: ctx.guest.inquiry?.requestOutcome,
        });
        noPlatformEvent = !ctx.guest.stay && ctx.guest.inquiryAbsent === true;
        opsPhase = ctx.guest.phase;
        teamContextUnavailable = ctx.guest.teamContextUnavailable === true;
        opsTimezone = ctx.guest.stay?.timezone ?? ctx.guest.property.timezone ?? null;
        opsCheckInAt = ctx.guest.stay?.checkInAt ?? null;
        opsCheckOutAt = ctx.guest.stay?.checkOutAt ?? null;
        opsAccess = ctx.guest.access?.accessDetail ?? null;
        opsStay = ctx.guest.stay
          ? {
              reservationId: ctx.guest.stay.reservationId,
              status: ctx.guest.stay.status,
              checkInAt: ctx.guest.stay.checkInAt,
              timezone: ctx.guest.stay.timezone ?? ctx.guest.property.timezone ?? null,
            }
          : null;
        if (ports.loadRegisteredValueGuard && !registered) {
          registered = await ports.loadRegisteredValueGuard(t, ctx, sg).catch(() => null);
          if (!registered) console.warn("[guest-ai] registered_value_guard_unavailable", t.conversationId);
        }
        return withShownClock(ctx);
      },
      loadHistory: async (t, sg) => {
        const loaded = await ports.loadHistory(t, sg);
        const h = registered ? registered.cleanHistory(loaded) : loaded;
        history = h;
        const after = h.status === "available" ? (h.sentAfter ?? []).filter((e) => e.speaker === "legacy_ai").map((e) => e.messageId) : [];
        aiRepliesSeen = aiRepliesSeen ? aiRepliesSeen.filter((id) => after.includes(id)) : after;
        return h;
      },
      loadDossiers: async (t, sg) => {
        const d = await ports.loadDossiers(t, sg);
        arrivalSteps = d ? arrivalStepsFrom(d.primary.entries) : null;
        return d;
      },
      loadStayAuthorizationSource: ports.loadStayAuthorizationSource,
      loadSenderIdentitySource: ports.loadSenderIdentitySource,
      loadGuestProfile: ports.loadGuestProfile,
      loadCityEvents: ports.loadCityEvents,
      loadLivingDocument: ports.loadLivingDocument,
      loadPendingReply: ports.loadPendingReply,
      loadClosedIncidents: ports.loadClosedIncidents,
      generate: async (prompt, sg) => {
        // C.2: rota inicial pelo router (tabela do AJ-01 + orçamento do AJ-03); só uma vez, antes da 1ª chamada
        if ((routerOn || elastic) && !routedInitial && generator.telemetry().calls === 0) {
          routedInitial = true;
          const left = remainingMs();
          const route = initialRoute({
            strong: false, // nada no texto do hóspede é sinal de complexidade
            primary: usablePrimary(primaryModel, (k) => breaker.canUse(k)),
            escalation: catalogSpec(ROUTER_ESCALATION_MODEL)!,
            canUse: (v) => breaker.canUse(v),
            // na Guest o Astra exige max(retryMinMs, 25 s) (AJ-03)
            budgetMs: left >= astraMinMs() ? left : Math.min(left, ESCALATE_MIN_MS - 1),
          });
          // sem modelo disponível: segue no primário e o circuito recusa no gateway = falha técnica explícita
          const wantedModel = route.model?.id ?? primaryModel;
          routeLog(chainRuns, "inicial", wantedModel, [route.reason]);
          // Gemini fora do ar com a passagem ligada: o GPT assume e isso é a ida do turno, com a mesma reserva de custo
          const wanted = catalogSpec(wantedModel);
          if (elastic && wanted?.vendor === "openai") {
            const from = catalogSpec(turnModel)!;
            const refused = await elastic.authorize();
            // recusada: o GPT ainda responde (o Gemini está fora), dentro do teto de sempre e sem volta
            if (refused) elastic.refused(from, refused);
            else elastic.moved(from, wanted, "fornecedor_indisponivel");
          }
          if (wantedModel !== turnModel) {
            turnModel = wantedModel;
            generator = makeGenerator();
          }
        }
        sentPrompts.push({ system: prompt.system, user: prompt.messages[0]?.content ?? "", by: generator });
        return generateWithinBudget(prompt, sg); // `generator` é trocado na nova tentativa (cada um serve a 1 chamada)
      },
      // Etapa 2.1B: evidência do `query_portfolio` do gerador DESTA tentativa (o mesmo que acabou de gerar)
      unitEvidence: () => generator.unitEvidence?.() ?? [],
      guard: { id: SECRET_SCRUBBER.id, version: SECRET_SCRUBBER.version, scan: (text, hint) => (registered ?? SECRET_SCRUBBER).scan(text, hint) },
      stageTimeoutMs: Math.max(1_000, Math.min(stageMaxMs, Math.floor(remainingMs()))),
      turnDeadlineMs: Math.max(1_000, Math.min(stageMaxMs, Math.floor(remainingMs()))),
      ...(elastic ? { turnDeadlineCeilingMs: stageMaxMs } : {}),
      signal: controller.signal,
      now,
      schedule,
    };
    // Bloqueio corrigível (incoerência de campos, validação) ⇒ UMA nova tentativa dizendo ao modelo o que corrigir
    // (só códigos fechados). O silêncio é legítimo (ex.: "ok, obrigado") e não é refeito. Credenciais (D9), guard,
    // escopo e falhas técnicas NÃO são recontadas aqui.
    // cada tentativa usa o prazo que REALMENTE resta (antes: o calculado no início, e a 2ª passava do teto)
    // M7.5.91: cada tentativa guarda o retrato da reserva de ANTES da sua leitura, para reconferir quando a resposta diz
    // que a reserva já foi alterada. Sem um dos dois retratos não há prova, e a frase não passa.
    const fresh = (before: Promise<ReservationSeen | null> = readMark()): ChainDeps => {
      const left = Math.max(1_000, Math.min(stageMaxMs, Math.floor(remainingMs())));
      const reservationUnchanged = async () => {
        const [seen, current] = [await before, await readMark()];
        return !!seen && !!current && seen.reservationId === current.reservationId && seen.mark === current.mark;
      };
      return { ...chainDeps, stageTimeoutMs: left, turnDeadlineMs: left, reservationUnchanged };
    };
    const retryMinMs = timings.retryMinMs;
    // M7.5.86: retrato pedido ANTES da leitura do contexto; mudança entre os dois custa no máximo uma releitura à toa
    const readMark = async () => (ports.loadReservationMark ? ports.loadReservationMark(turn, controller.signal).catch(() => null) : null);
    const firstMark = readMark();
    let reservationSeen: ReservationSeen | null = null;
    let chainRuns = 1;
    let retryUsed: string | null = null;
    let outcome = await runTurnChain(
      { turn, groupedSheet, compactSheet, interpretation, traceId: claimed.suggestionId, batch: null, problemReading: deps.problemReading, retryNote: null, unitRefsV7, credentialDecision },
      fresh(firstMark),
    );
    // Etapa 2.1B — unidades recusadas: só HASH truncado (SHA-256) vai ao rastro; os nomes nunca saem da memória.
    // `unitRepeats` conta formas recusadas de novo numa tentativa seguinte (repetição apesar da nota corretiva).
    const unitHashes: string[] = [];
    let unitRepeats = 0;
    const noteUnits = async (o: ChainOutcome) => {
      if (o.kind !== "refused" || !o.unitRejected?.length) return;
      for (const form of new Set(o.unitRejected)) {
        const h = await unitFormHash(form);
        if (!h) continue;
        if (unitHashes.includes(h)) unitRepeats += 1;
        else if (unitHashes.length < 12) unitHashes.push(h);
      }
    };
    await noteUnits(outcome);
    // M7.5.35 C: duração por etapa de cada tentativa (só números), para o rastro dizer onde o tempo foi.
    const stageNotes: string[] = [];
    const noteStages = (o: ChainOutcome, attempt: number) => {
      const n = stageTimingNote(attempt, o);
      if (n && stageNotes.length < 4) stageNotes.push(n);
    };
    noteStages(outcome, 1);
    // M7.5.20: noite acusada em CADA tentativa (o rastro só guarda o texto da última). Só a data, sem texto.
    const collisions: string[] = [];
    const noteCollisions = (o: ChainOutcome) => {
      if (o.kind === "refused" && o.collisionNights?.length) collisions.push(`noite_colidida:t${chainRuns}=${o.collisionNights.join("|")}`);
    };
    noteCollisions(outcome);
    // M7.5.91 (só medição): a primeira recusa por fato consumado sem prova e o que a tentativa seguinte deu. Só códigos.
    type DoneNote = { at: number; kinds: string; next?: string };
    let doneNote: DoneNote | null = null;
    const noteDone = (o: ChainOutcome) => {
      if (doneNote) {
        doneNote.next ??= o.kind === "refused" && o.conductReserve ? "reply" : o.kind;
        return;
      }
      const kinds = o.kind === "refused" ? (o.audit.checks.unprovenDone ?? []) : [];
      if (kinds.length) doneNote = { at: chainRuns, kinds: [...new Set(kinds.map((k) => (k === "reservation_change" ? "reserva" : k === "resolution" ? "resolvido" : "outro")))].join("|") };
    };
    noteDone(outcome);
    // telemetria de prazo (10/11/2026): em corte por tempo, registra EM QUE ETAPA estourou (código fixo, sem dados)
    if (outcome.kind === "technical_error")
      console.warn("[ia-turno] turno interrompido", outcome.code, `etapa=${outcome.stage}`, `restante_ms=${Math.round(remainingMs())}`);
    // RACIOCÍNIO QUE NÃO ENTREGOU (10/11/2026): estourou o teto de saída (caso Karen: 4.089 de 4.096 tokens
    // gastos pensando, 23 s) ou passou de `TURN_AUTO_CALL_MAX_MS` (caso Fabiano: ~35 s sem resposta).
    // O padrão segue elástico (`auto`), mas essas duas falhas ganham UMA nova tentativa com raciocínio `low`
    // (curto e rápido), se houver tempo. Nunca em bloqueio de custo/prazo.
    // M7.5.40: a chance é UMA por turno, somando esta posição e a do laço corretivo (`rescueUsed`).
    let rescueUsed = false;
    const cutNotes: string[] = [];
    if (
      outcome.kind === "technical_error" &&
      outcome.code === "model_call_failed" &&
      cutKindOf(generator.telemetry().error) !== null &&
      rescueAllowed({ alreadyUsed: rescueUsed, remainingMs: remainingMs(), minMs: TRUNCATED_RETRY_MIN_MS, retryMinMs })
    ) {
      rescueUsed = true;
      // turno longo: a nova tentativa segue em `auto` (o titular não quer raciocínio limitado); no curto, `low`
      spentInTurnUsd += generator.telemetry().costUsd;
      generator = timings.timeoutRetryEffort === "auto" ? makeGenerator() : makeGenerator("low");
      chainRuns += 1;
      retryUsed = "model_truncated_or_timeout";
      outcome = await runTurnChain(
        { turn, groupedSheet, compactSheet, interpretation, traceId: claimed.suggestionId, batch: null, problemReading: deps.problemReading, retryNote: null, unitRefsV7, credentialDecision },
        fresh(),
      );
      await noteUnits(outcome);
      noteCollisions(outcome);
      noteStages(outcome, chainRuns);
      noteDone(outcome);
    }
    // FATO NOVO NO MEIO DO TURNO (M7.5.86): a reserva mudou, ou um pedido de alteração chegou, enquanto a IA escrevia. A
    // resposta pronta parte de um retrato vencido; a IA lê tudo de novo e responde com o de agora. Uma vez por turno, só com
    // tempo para terminar e dentro do teto de custo do turno.
    let factNote: string | null = null;
    const refreshIfReservationChanged = async () => {
      if (factNote || outcome.kind === "technical_error") return;
      const current = await readMark();
      if (!reservationChanged(reservationSeen, current)) return;
      if (remainingMs() <= retryMinMs) {
        factNote = "fato_novo:sem_prazo";
        return;
      }
      factNote = "fato_novo:relido";
      reservationSeen = current;
      spentInTurnUsd += generator.telemetry().costUsd;
      if (elastic?.active) turnModel = elastic.active;
      generator = makeGenerator();
      chainRuns += 1;
      retryUsed = "reservation_changed";
      outcome = await runTurnChain(
        { turn, groupedSheet, compactSheet, interpretation, traceId: claimed!.suggestionId, batch: null, problemReading: deps.problemReading, retryNote: null, unitRefsV7, credentialDecision },
        fresh(),
      );
      await noteUnits(outcome);
      noteCollisions(outcome);
      noteStages(outcome, chainRuns);
      noteDone(outcome);
    };
    reservationSeen = await firstMark;
    await refreshIfReservationChanged();
    // ASSUNTO ENCERRADO NO MEIO DO TURNO (M7.5.92): a ocorrência que calou a IA pode ter sido encerrada enquanto ela escrevia.
    // Com nada mais da equipe em aberto, a IA lê a conversa de novo com esse fato, uma vez por turno e dentro do prazo. Sem
    // resposta aproveitável (ou sem conseguir ler), vale o encaminhamento de antes.
    let closedNote: string | null = null;
    type Held = { outcome: ChainOutcome; generator: typeof generator };
    let held: Held | null = null;
    const closedMeanwhile = async (): Promise<string | null> => {
      if (closedNote || !seenWithTeam.size || !ports.loadClosedIncidents || !heldByTeamTopic(outcome)) return null;
      const closed = await ports.loadClosedIncidents(turn, [...seenWithTeam], controller.signal).catch(() => null);
      if (!closed?.size || withTeamNow.some((c) => !closed.has(c))) return null;
      return `${SUBJECT_CLOSED_NOTE}:${[...closed.values()].includes("equipe") ? "equipe" : "ia"}`;
    };
    const rereadIfClosed = async () => {
      if (closedNote || generator.telemetry().status === "blocked" || remainingMs() <= retryMinMs) return;
      closedNote = await closedMeanwhile();
      if (!closedNote) return;
      held = { outcome, generator };
      spentInTurnUsd += generator.telemetry().costUsd;
      if (elastic?.active) turnModel = elastic.active;
      generator = makeGenerator();
      chainRuns += 1;
      retryUsed = closedNote;
      outcome = await runTurnChain(
        { turn, groupedSheet, compactSheet, interpretation, traceId: claimed!.suggestionId, batch: null, problemReading: deps.problemReading, retryNote: closedNote, unitRefsV7, credentialDecision, retryAtEnd },
        fresh(),
      );
      await noteUnits(outcome);
      noteCollisions(outcome);
      noteStages(outcome, chainRuns);
      noteDone(outcome);
    };
    if (outcome.kind === "human_action") await rereadIfClosed(); // a recusa já ganha nova tentativa no laço abaixo
    // A IA CONDUZ ATÉ O FIM (27/11/2026, diretiva do titular: "a IA nunca chama um humano, exceto quando precisa
    // da atuação de um humano"): um bloqueio corrigível não vira encaminhamento silencioso na primeira recusa. Até
    // `MAX_CORRECTIVE_RETRIES` novas tentativas, cada uma com os códigos de TODAS as recusas anteriores; a última
    // pede só o que é fato e útil, sem o ponto que não soube cumprir.
    // CONDUÇÃO NUNCA CALA (M7.5.48): se só o jeito de falar segurou a 1ª resposta, ela já passou em autoridade e fato e
    // fica de reserva. A IA relê uma vez; se a releitura não der uma resposta válida, vale a reserva, com as ações e
    // marcos dela. As conferências de mensagem nova, pausa e posse antes do envio são as mesmas de qualquer resposta.
    const conductReserve = outcome.kind === "refused" ? (outcome.conductReserve ?? null) : null;
    const reserveTelemetry = conductReserve ? generator.telemetry() : null;
    let reserveNote: string | null = null;
    const askedToName = conductReserve !== null && carriesCredential(conductReserve) && (retryReason(outcome) ?? "").includes("text_credential_unnamed");
    const askedNotRegistered = conductReserve !== null && (retryReason(outcome) ?? "").includes("text_credential_not_registered");
    const seen: string[] = closedNote ? [closedNote] : [];
    const reviewed: Suspicion[] = outcome.kind === "refused" ? [...(outcome.suspicions ?? [])] : [];
    for (let i = 0; i < MAX_CORRECTIVE_RETRIES; i++) {
      const reason = retryReason(outcome);
      if (!reason || generator.telemetry().status === "blocked" || remainingMs() <= retryMinMs) break;
      const closedNow = await closedMeanwhile();
      if (closedNow) seen.splice(0, seen.length, (closedNote = closedNow));
      // a recusa pela trava que caiu não volta à IA: mandaria calar sobre o que já acabou
      else if (!seen.includes(reason) && !(closedNote && heldByTeamTopic(outcome))) seen.push(reason);
      if (outcome.audit.decision?.problemHandoff && !seen.some((x) => x.includes(PROBLEM_STILL_OPEN_NOTE)) && deps.problemReading?.() === "not_yet") seen.push(PROBLEM_STILL_OPEN_NOTE);
      const note = correctiveRetryNote(seen, i === MAX_CORRECTIVE_RETRIES - 1);
      spentInTurnUsd += generator.telemetry().costUsd;
      // C.2 · AJ-04: só a 1ª nova tentativa de bloqueio corrigível troca para o Astra (as seguintes ficam nele)
      // Com a ida já gasta pelo modelo, a nova tentativa fica com quem está com o caso
      if (elastic?.active) turnModel = elastic.active;
      else if (routerOn && i === 0 && turnModel !== ROUTER_ESCALATION_MODEL && escalatableRefusal(outcome) && breaker.canUse("openai") && remainingMs() >= astraMinMs()) {
        turnModel = ROUTER_ESCALATION_MODEL;
        routeLog(chainRuns + 1, "nova_tentativa", turnModel, ["bloqueio_corrigivel", reason]);
      }
      generator = makeGenerator();
      chainRuns += 1;
      retryUsed = note.slice(0, 120);
      let next = await runTurnChain(
        { turn, groupedSheet, compactSheet, interpretation, traceId: claimed.suggestionId, batch: null, problemReading: deps.problemReading, retryNote: note, unitRefsV7, credentialDecision, stayClaims, retryAtEnd, conductAsWarning: true, reviewedSuspicions: reviewed },
        fresh(),
      );
      await noteUnits(next);
      noteCollisions(next);
      noteStages(next, chainRuns);
      noteDone(next);
      // M7.5.62: a releitura era só para nomear a credencial. Voltou sem a entrega ⇒ vale a reserva: a redação nunca
      // deixa o hóspede sem a senha. Mensagem nova e situação que mudou seguem as regras de baixo.
      if (conductReserve && askedToName && next.kind !== "refused" && next.kind !== "technical_error" && !carriesCredential(next)) {
        outcome = conductReserve;
        reserveNote = "conducao_reserva:sem_credencial";
        break;
      }
      // M7.5.95: falta uma credencial, então a equipe precisa receber o pedido. Voltou calada ou sem levá-lo ⇒ vale a
      // reserva, que a saída descarta e encaminha. Levou ⇒ o pedido fica, mesmo que a pergunta seja só de informação.
      if (conductReserve && askedNotRegistered && (next.kind === "silence" || next.kind === "reply")) {
        if (next.kind === "silence" || !next.decision.handoff.needed) {
          outcome = conductReserve;
          reserveNote = "conducao_reserva:sem_pedido";
          break;
        }
        next = { ...next, promiseNeedsRequest: true };
      }
      if (conductReserve && rereadFailed(next)) {
        // mensagem mais nova do hóspede: quem responde é o turno dela
        const superseded = generator.telemetry().blockCode === "superseded";
        outcome = superseded ? next : conductReserve;
        if (!superseded) reserveNote = `conducao_reserva:${next.kind === "refused" ? "bloqueada" : "falhou"}`;
        break;
      }
      // M7.5.40 (caso de 26/12): corte (truncada/timeout) DENTRO do laço ganha a mesma chance única do turno, com a nota
      // corretiva acumulada, o mesmo modelo e o raciocínio do turno (auto no longo, `low` no curto). Sem 2º resgate.
      const cutKind = next.kind === "technical_error" && next.code === "model_call_failed" ? cutKindOf(generator.telemetry().error) : null;
      if (cutKind) {
        const cutTokens = generator.telemetry().outputTokens;
        if (rescueAllowed({ alreadyUsed: rescueUsed, remainingMs: remainingMs(), minMs: TRUNCATED_RETRY_MIN_MS, retryMinMs })) {
          rescueUsed = true;
          spentInTurnUsd += generator.telemetry().costUsd;
          generator = timings.timeoutRetryEffort === "auto" ? makeGenerator() : makeGenerator("low");
          chainRuns += 1;
          retryUsed = `${note.slice(0, 90)}|resgate`;
          next = await runTurnChain(
            { turn, groupedSheet, compactSheet, interpretation, traceId: claimed.suggestionId, batch: null, problemReading: deps.problemReading, retryNote: note, unitRefsV7, credentialDecision, stayClaims, retryAtEnd, conductAsWarning: true, reviewedSuspicions: reviewed },
            fresh(),
          );
          await noteUnits(next);
          noteCollisions(next);
          noteStages(next, chainRuns);
          noteDone(next);
          // `ok` respondeu ou calou; `bloqueada` voltou com recusa corrigível (as regras do laço seguem); `falhou` não entregou
          const rescued = next.kind === "reply" || next.kind === "silence" ? "ok" : retryReason(next) !== null ? "bloqueada" : "falhou";
          cutNotes.push(cutNote({ attempt: chainRuns - 1, kind: cutKind, outputTokens: cutTokens, outcome: rescued }));
        } else {
          cutNotes.push(cutNote({ attempt: chainRuns, kind: cutKind, outputTokens: cutTokens, outcome: "sem_tempo" }));
        }
      }
      // o silêncio decidido na nova tentativa vale (caso Felipe, 17/11/2026)
      if (next.kind === "reply" || next.kind === "silence" || retryReason(next) === null) {
        outcome = next;
        if (retryReason(next) === null) break;
      }
      // M7.5.24: a releitura pedida nesta tentativa precisa chegar à próxima, senão a IA nunca vê a contradição
      const nextReason = retryReason(next);
      if (nextReason?.includes("team_topic_") && !seen.includes(nextReason)) seen.push(nextReason);
      // M7.5.70: idem; na frente, para nunca ficar fora do limite da nota
      if (nextReason?.includes(RELAY_ALREADY_SAID_NOTE) && !seen.some((r) => r.includes(RELAY_ALREADY_SAID_NOTE))) seen.unshift(nextReason);
      // M7.5.20 (parte 2): a acusação nascida nesta tentativa precisa chegar à próxima, que é quem pede a declaração
      if (stayClaims && nextReason?.includes("text_calendar_collision") && !seen.some((r) => r.includes("text_calendar_collision")))
        seen.unshift(nextReason);
      // M7.5.53: a suspeita de palavra nascida nesta tentativa também: sem o aviso, a IA não teria como confirmar a frase
      if (next.kind === "refused" && next.suspicions?.length) {
        reviewed.push(...next.suspicions);
        const codes = [...new Set(next.suspicions.map((x) => x.block))];
        if (codes.some((b) => !seen.some((r) => r.includes(b)))) seen.unshift(`semantic_block ${codes.join(" ")}`);
      }
    }
    // sem tempo para reler: a reserva também vale
    if (outcome.kind === "refused" && conductReserve && outcome.conductReserve === conductReserve) {
      outcome = conductReserve;
      reserveNote = "conducao_reserva:sem_releitura";
    }
    // a mudança pode ter chegado durante as novas tentativas; a releitura substitui também a resposta de reserva
    if (!factNote) {
      await refreshIfReservationChanged();
      if (factNote === "fato_novo:relido") {
        reserveNote = null;
        if (outcome.kind === "refused" && outcome.conductReserve) outcome = outcome.conductReserve;
      }
    }
    // Antes de efetivar o encaminhamento calado, a última conferência: a baixa pode ter chegado durante as novas tentativas.
    await rereadIfClosed();
    const before = held as Held | null; // atribuído dentro de `rereadIfClosed`, que o TypeScript não acompanha
    if (before && (outcome.kind === "technical_error" ? generator.telemetry().blockCode !== "superseded" : outcome.kind === "refused")) {
      spentInTurnUsd += generator.telemetry().costUsd - before.generator.telemetry().costUsd;
      ({ outcome, generator } = before);
    }
    const lastTelemetry = generator.telemetry();
    // a linha do turno descreve a chamada que escreveu a resposta entregue
    const g = reserveNote && reserveTelemetry ? reserveTelemetry : lastTelemetry;
    const projected = projectOutcome(outcome, {
      surface: turn.surface,
      humanInCommand,
      reservationLinked,
      imagesSent: g.imagesSent,
      greetedRecently: ((h: HistoryResult | null) => !!h && h.status === "available" && greetedRecently(h.entries))(
        history as HistoryResult | null,
      ),
    });
    // M7.5.29: a lista de frases (`shouldSilenceBareAck`) é só um SINAL ("esta mensagem pode não pedir resposta"); quem
    // decide é a IA, relendo UMA vez a conversa e a resposta que escreveu. Erro, prazo ou saída inválida ⇒ vale a
    // primeira resposta. Encaminhamento, alteração formal e confirmação de fato nunca passam pela releitura.
    // Na retomada (M7.1-CREDS-04, etapa B) a mensagem é antiga: "ok, aguardo" não diz nada sobre o que voltou agora.
    // M7.5.97: na retomada de consulta também: quem decide calar é a própria resposta, sem outra chamada.
    const oldMessage = returned.length > 0 || !!req.inquiryFollowUp;
    const silenceSignal = !oldMessage && ((h: HistoryResult | null) => !!h && h.status === "available" && shouldSilenceBareAck(h.entries))(
      history as HistoryResult | null,
    );
    const silenceReply = (projected.text ?? "").trim();
    // M7.5.52 e M7.5.103: no ato da reserva, os FATOS (reserva recém-feita ou pedido enviado) também dão o sinal; nenhuma palavra decide.
    // O pedido não espera o aceite para calar: quem já pediu a reserva não está consultando (titular, 28/12).
    const moment = stayMoment as BookingMoment | null;
    const noteMoment =
      moment !== null && !oldMessage && outcome.kind === "reply" && history !== null && !(noPlatformEvent && !isFirstContact(history as HistoryResult)) && canRereadBookingNote(outcome.decision, history as HistoryResult)
        ? moment
        : null;
    const reread = (maxTimeoutMs?: number) =>
      rereadSilence(
        {
          entries: (history as HistoryResult & { status: "available" }).entries,
          draft: silenceReply,
          phase: (stayPhase ?? "unknown") as import("@/lib/guest-ai/types").StayPhase,
          reservationLinked: reservationLinked === true,
          bookingMoment: noteMoment,
          maxTimeoutMs,
          now: new Date(now()),
          traceId: claimed!.suggestionId,
          cost: { origin: "guest_reply.ops_signals", turnId: claimed!.suggestionId },
          remainingMs,
          signal: controller.signal,
        },
        { provider: deps.provider, log: deps.log },
      );
    const silenceDecision = await decideSilence({
      signal: silenceSignal || noteMoment !== null,
      hasReply: projected.outcomeKind === "reply" && silenceReply.length > 0,
      handoffOrDecision:
        projected.handoffNeeded ||
        ("decision" in outcome &&
          ((outcome.decision.formalChangeRequests ?? []).length > 0 || !!outcome.decision.teamDecision)),
      reread: () => reread(),
      ...(noteMoment !== null ? { retry: () => reread(SILENCE_REREAD_RETRY_TIMEOUT_MS) } : {}),
    });
    const bareAck = silenceDecision.silence;
    const silenceNote = silenceDecision.telemetry ? `silencio_releitura:${silenceDecision.telemetry.verdict}:${silenceDecision.telemetry.reason}${silenceDecision.telemetry.firstFailure ? `:apos_${silenceDecision.telemetry.firstFailure}` : ""}` : null;
    // bloqueio do gerador (orçamento do turno, substituída, prazo) ⇒ código fechado em vez do técnico genérico
    const outcomeCode =
      outcome.kind === "technical_error" && g.status === "blocked" && g.blockCode
        ? g.blockCode
        : bareAck && projected.outcomeKind === "reply" && !projected.handoffNeeded
          ? "no_question_ack"
          : projected.outcomeCode;

    const stored = await store.store({
      suggestionId: claimed.suggestionId,
      attempt: claimed.attempt,
      state: projected.state,
      text: projected.text,
      // na retomada de consulta a pergunta não vai a ninguém: gravada, apareceria na janela "Instruir a IA"
      internalQuestion: req.inquiryFollowUp ? null : projected.internalQuestion,
      intents: projected.intents,
      strategy: projected.strategy,
      handoffNeeded: projected.handoffNeeded,
      handoffUrgency: projected.handoffUrgency,
      outcomeKind: projected.outcomeKind,
      outcomeCode,
      warnings: projected.warnings,
      context: {
        stayPhase,
        reservationLinked,
        historyMessages,
        dossierEntries,
        credentialPolicy: projected.credentialPolicy,
        senderIdentity: projected.senderIdentity,
        humanInCommand,
      },
      gateway: {
        modelId: g.model ?? generator.modelId,
        inputTokens: g.calls > 0 ? g.inputTokens : null,
        outputTokens: g.calls > 0 ? g.outputTokens : null,
        // custo de TODAS as rodadas do turno (tokens, latência e modelo seguem os da última); o detalhe por
        // tentativa está no livro de custos
        costUsd: Math.round((spentInTurnUsd + lastTelemetry.costUsd) * 1e8) / 1e8,
        latencyMs: g.calls > 0 ? g.latencyMs : null,
        error: g.error,
      },
    });
    // RASTRO DA GERAÇÃO (16/11/2026, auditoria): tempo total, tentativas, motivo da nova tentativa, desfecho e etapa da
    // falha. Sem isso, um estouro de prazo não deixava rastro de onde o tempo se perdeu. Melhor esforço: nunca atrasa
    // a resposta além de 1,5 s nem a derruba.
    // em teste (armazenamento injetado, sem gravador próprio) não toca o banco real
    const traceWriter = deps.recordTrace ?? (deps.store ? null : defaultRecordTrace);
    const dropped = outcome.audit.checks.milestoneDropped ?? null;
    for (const made of generators)
      for (const f of made.telemetry().fallbacks ?? []) modelDrops.push(`${f.from}>${f.to}:${f.httpStatus ?? f.code}`);
    const contextNotes = [
      // quem respondeu de fato, e por quê, quando o principal configurado não é o 3.8 (primeiro: o banco corta em 500)
      ...(primaryModel !== GUEST_AI_RESERVE_MODEL && g.model ? [`modelo:${g.model}`] : []),
      ...[...new Set(modelDrops)].map((d) => `queda_modelo:${d}`),
      ...(elastic?.offered ? ["passagem_oferecida"] : []),
      ...(elastic?.notes ?? []),
      ...(outcome.audit.checks.interpretation ? [outcome.audit.checks.interpretation] : []),
      ...(outcome.audit.checks.stayCleared?.length ? [`noite_explicada:t${chainRuns}=${outcome.audit.checks.stayCleared.join("|")}`] : []),
      ...(dropped ? [`marco_retirado:${dropped.kind}:${dropped.blocks.join("|")}`] : []),
      ...(teamContextUnavailable ? ["posse_equipe:indisponivel"] : []),
      ...(outcome.audit.checks.formalIntentDropped ? ["intencao_formal_retirada:sem_reserva"] : []),
      ...(outcome.audit.checks.conductWarnings?.length ? [`conducao_aviso:${outcome.audit.checks.conductWarnings.join("|")}`] : []),
      ...(outcome.audit.checks.wordWarnings?.length ? [`suspeita_mantida:${outcome.audit.checks.wordWarnings.join("|")}`] : []),
      ...(doneNote ? [`consumado_recusado:t${(doneNote as DoneNote).at}=${(doneNote as DoneNote).kinds}>${(doneNote as DoneNote).next ?? "sem_nova_tentativa"}`] : []),
      ...(reserveNote ? [reserveNote] : []),
      ...(factNote ? [factNote] : []),
      ...(closedNote ? [closedNote] : []),
      ...cutNotes,
      ...(outcome.audit.checks.contextFit ? [contextFitCode(outcome.audit.checks.contextFit)] : []),
      // o formato da ficha em todo turno, com ou sem resposta
      `ficha:${groupedSheet ? "agrupada" : "itens"}`,
    ];
    // F4 (só medição): por último, para nunca cortar as marcas que já existiam (o banco guarda 500 caracteres).
    const gaps = declaredGapsCode("decision" in outcome ? outcome.decision : null);
    const keepStages = keepStageNotes({ attempts: chainRuns, technicalError: outcome.kind === "technical_error", totalMs: Math.max(0, Math.round(now() - started)) });
    const stageNotesKept = keepStages ? stageNotes : [];
    // só medição: por que a nova tentativa reaproveitou, ou não, a leitura já paga
    const offered = (p: (typeof sentPrompts)[number]) => (p.by.telemetry().toolsOffered ?? []).join();
    const prefixes = sentPrompts.slice(1).map((p) => (offered(p) !== offered(sentPrompts[0]!) ? "ferramentas" : prefixState(sentPrompts[0]!, p)));
    const prefixNote = prefixes.length ? `prefixo:${prefixes.join("|")}` : null;
    const answeredNotes = [...contextNotes, silenceNote, gaps, ...stageNotesKept, outcome.audit.checks.contextSize, prefixNote].filter(Boolean);
    // consultas externas: cada uma vira um evento; sem gravador (teste com armazenamento injetado) nada toca o banco
    const toolUseWriter = deps.recordToolUse ?? (deps.store ? null : async (i: ToolUseRecordInput) => (await import("@/lib/guest-ai-tool-use.server")).recordToolUse(i));
    // gravado ao mesmo tempo que o rastro da geração: os dois somados nunca passam de 1,5 s
    const privateTerms = guestPrivateTerms(turn.guestName);
    const toolUsesDone: Promise<void> =
      toolUseWriter && toolUses.length > 0
        ? recordToolUses(
            toolUseWriter,
            toolUses.map(({ o, delivered, at }) => ({
              tenantId: turn.tenantId,
              propertyId: turn.propertyId ?? null,
              conversationId: turn.conversationId,
              suggestionId: claimed!.suggestionId,
              tool: o.name,
              args: o.args,
              ok: o.ok,
              error: o.error,
              latencyMs: o.latencyMs,
              result: o.content,
              sources: o.sources ?? [],
              privateTerms,
              delivered,
              at,
            })),
          )
        : Promise.resolve();
    // situação da região: só quando uma busca deste turno chegou ao modelo; em segundo plano, depois da resposta
    const searches = toolUses.filter((u) => u.delivered && u.o.ok && u.o.name === "search_web").map(({ o }) => ({ result: o.content, urls: o.sources ?? [] }));
    const regionalMarker =
      deps.regionalFromSearch ?? (deps.store ? null : async (i: { conversationId: string; searches: Array<{ result: string; urls: readonly string[] }> }) => (await import("@/lib/regional-suggest.server")).markRegionalFromSearch(i));
    if (searches.length && regionalMarker) {
      try {
        const { runInBackground } = await import("@/lib/background.server");
        await runInBackground(async () => {
          await regionalMarker({ conversationId: turn.conversationId, searches });
        });
      } catch {
        console.error("[ia-turno] marcação da situação regional falhou");
      }
    }
    if (traceWriter) await recordGenerationTrace(traceWriter, {
      suggestion_id: claimed.suggestionId,
      autonomous: true,
      total_ms: Math.max(0, Math.round(now() - started)),
      attempts: chainRuns,
      retry_reason: retryUsed,
      final_kind: outcome.kind,
      final_code: outcomeCode ?? null,
      failed_stage: outcome.kind === "technical_error" ? String(outcome.stage ?? "") || null : null,
      remaining_ms: Math.max(0, Math.round(remainingMs())),
      tool_rounds: g.toolRounds ?? null,
      // M7.5.24: a posse da equipe não pôde ser lida ⇒ a trava por assunto pode não ter valido neste turno
      // M7.5.24 (etapa 2): o que saiu do prompt para caber no teto; vale também quando houve resposta
      ...(answeredNotes.length ? { blocked_detail: answeredNotes.join(", ") } : {}),
      ...(outcome.kind === "refused" && outcome.blocked
        ? {
            blocked_reply: outcome.blocked.reply,
              blocked_detail:
                [
                  ...contextNotes,
                  ...outcome.blocked.blocks,
                  ...outcome.blocked.kinds.map((k) => `afirmacao:${k}`),
                  ...(outcome.situation?.teamTopic
                    ? [
                        `assunto_equipe:${outcome.situation.teamTopic.state}`,
                        `sinal:${outcome.situation.teamTopic.signal}`,
                        `relacao:${outcome.situation.existingCase}`,
                        ...outcome.situation.teamTopic.protectedKinds.map((k) => `tipo:${k}`),
                      ]
                    : []),
                  ...(unitHashes.length ? [`unit_hash:${unitHashes.join("|")}`] : []),
                  ...(unitRepeats ? [`unit_repeat:${unitRepeats}`] : []),
                  ...collisions,
                  ...stageNotesKept,
                ].join(", ") || null,
          }
        : {}),
    });
    await toolUsesDone;
    if (unitHashes.length)
      console.warn(
        "[ia-turno] unidade_recusada",
        `formas=${unitHashes.length}`,
        `repetidas=${unitRepeats}`,
        `tentativas=${chainRuns}`,
      );
    // Situação regional usada nesta resposta ⇒ conta na faixa ("usada em N conversas"), só com dado real.
    if (outcome.kind === "reply" && outcome.livingUsed?.length && stored.kind === "stored") {
      const situationIds = outcome.livingUsed.filter((id) => id.startsWith("regional:")).map((id) => id.slice("regional:".length));
      const regionalWriter =
        deps.regionalUse ?? (deps.store ? null : async (i: { situationIds: string[]; conversationId: string }) => (await import("@/lib/regional-suggest.server")).recordRegionalUse(i));
      if (situationIds.length && regionalWriter) {
        try {
          await regionalWriter({ situationIds, conversationId: turn.conversationId });
        } catch {
          console.error("[ia-turno] registro do uso da situação regional falhou");
        }
      }
    }
    // Sinais operacionais: a decisão validada da resposta é a fonte única; sem ela, o leitor de reserva.
    const decided =
      outcome.kind === "reply" || outcome.kind === "silence" || outcome.kind === "human_action" ? outcome.decision : null;
    const opsReadPhase = opsPhase === "pre_stay" || opsPhase === "in_stay" || opsPhase === "post_checkout";
    if (decided && opsPhase) {
      try {
        await trackOps({
          turn,
          decision: decided,
          history,
          phase: opsPhase,
          timezone: opsTimezone,
          suggestionId: claimed.suggestionId,
        });
      } catch {
        console.error("[ia-turno] ações operacionais falharam");
      }
      // Detalhe menor relatado (lâmpada, torneira pingando): pendência baixa no checklist do próximo checkout.
      const maintenance = deps.deferredMaintenance ?? (deps.ops ? null : (i: DeferredMaintenanceRunInput) => runDeferredMaintenance(i, { env }));
      if (maintenance && (decided.deferredMaintenance || decided.deferredMaintenanceInvalid)) {
        try {
          await maintenance({ turn, decision: decided, history, phase: opsPhase, timezone: opsTimezone });
        } catch {
          console.error("[ia-turno] manutenção adiável falhou");
        }
      }
      // M7.5.35: marco retirado ⇒ a auditoria diz por quê; o leitor de reserva NÃO roda.
      if (!opsEvaluated && opsReadPhase) noAdvanceReason = dropped?.code ?? "response_no_signal";
      // M7.5.39: a resposta não registrou a entrada ⇒ no dia dela, uma segunda leitura, sem segurar a resposta. Marco
      // repetido, fora de fase ou sem estadia é fato conferido: não relê.
      const reread: TurnGenerateDeps["entryReread"] | null =
        deps.entryReread ?? (deps.ops ? null : async (i) => (await import("@/lib/guest-silent-facts.server")).rereadEntryAfterReply(i));
      if (
        reread &&
        opsPhase === "in_stay" &&
        !decided.hospitalityMilestone &&
        (!dropped || onlyMilestoneRecordBlocked(dropped.blocks)) &&
        isEntryDay(new Date(now()), opsTimezone, opsTimezone && opsCheckInAt ? localDate(opsCheckInAt, opsTimezone) : null)
      ) {
        void Promise.resolve(reread({ turn, code: noAdvanceReason, suggestionId: claimed.suggestionId })).catch(() => {});
        noAdvanceReason = null; // o motivo final é gravado pela segunda leitura
      }
    } else {
      await runReaderFallback();
    }
    // M7.5.62: instrução retida (o cadastro mistura a senha no texto) ou credencial que saiu sem dizer o que abre
    const entryAccessEvent = deps.entryAccessEvent ?? (deps.ops ? null : (i: EntryAccessEventInput) => recordEntryAccessEvent(i));
    const released = guestAccess as GuestAccess | null;
    if (entryAccessEvent && released) {
      const instruction = released.entryInstruction;
      const notices: EntryAccessNotice[] = [];
      if (instruction && "unavailable" in instruction && instruction.unavailable === "withheld") notices.push("instruction_withheld");
      if (instruction && "partial" in instruction && instruction.partial) notices.push("instruction_partial");
      if (!hasCatalog && outcome.kind === "reply" && accessUnnamed(outcome.text, released.releasedLabels)) notices.push("credential_unnamed");
      const day = new Date(now()).toISOString().slice(0, 10);
      await Promise.all(notices.map((notice) => entryAccessEvent({ turn, notice, day }))).catch(() => {});
    }
    // M7.5.2: entrada autônoma sem código cadastrado a até 24 h do check-in ⇒ pendência à equipe (sem handoff),
    // com ou sem decisão do modelo (depende só do contexto do turno).
    const accessSetup = deps.accessSetup ?? (deps.ops ? null : (i: AccessSetupRunInput) => runAccessSetupPending(i, { env }));
    // (variáveis preenchidas dentro de `loadContext`: o TypeScript não enxerga a atribuição no fechamento)
    const access = opsAccess as AccessSetupRunInput["access"];
    if (accessSetup && access?.method === "autonomous_unconfigured") {
      try {
        await accessSetup({ turn, access, phase: opsPhase, stay: opsStay as AccessSetupRunInput["stay"] });
      } catch {
        console.error("[ia-turno] pendência de código de acesso falhou");
      }
    }
    // M7.5.13 · evidência de presença (modo sombra): observação paralela ao caminho literal; nunca avança card.
    const presenceShadow = deps.presenceShadow ?? (deps.ops ? null : (i: PresenceShadowInput) => runPresenceShadow(i, { env }));
    // (variável preenchida dentro de `loadContext`: o TypeScript não enxerga a atribuição no fechamento)
    const presenceHistory = history as HistoryResult | null;
    if (presenceShadow && presenceHistory && presenceHistory.status === "available" && (opsPhase === "pre_stay" || opsPhase === "in_stay") && remainingMs() >= PRESENCE_MIN_MS) {
      try {
        await presenceShadow({
          turn,
          history: presenceHistory,
          phase: opsPhase,
          timezone: opsTimezone,
          checkInAt: opsCheckInAt,
          suggestionId: claimed?.suggestionId ?? null,
          regularEvaluated: opsEvaluated,
          traceId: claimed?.suggestionId ?? turn.messageId,
          remainingMs,
          signal: controller.signal,
        });
      } catch {
        console.error("[ia-turno] evidência de presença (sombra) falhou");
      }
    }
    // Nenhum sinal chegou à política ⇒ o motivo exato fica na auditoria (sem buraco negro).
    const record = deps.opsNoAdvance ?? (deps.ops ? null : (i: OpsNoAdvanceInput) => recordOpsNoAdvance(i, { env }));
    if (record && (readerRan || noAdvanceReason) && !opsEvaluated && opsPhase && opsReadPhase) {
      const code: OpsRefusalCode = noAdvanceReason ?? "reader_no_signal";
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          record({ turn, phase: opsPhase, code, suggestionId: claimed.suggestionId }),
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, OPS_NO_ADVANCE_MAX_MS);
          }),
        ]);
      } catch {
        console.error("[ia-turno] registro de não avanço falhou");
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    // dispensada antes da rede porque o hóspede já mandou outra mensagem: a geração da mais nova responde o
    // conjunto (o slot fica em silêncio, sem contingência); o registro desta já foi gravado acima
    if (newerBeforeNetwork && outcome.kind === "technical_error" && g.status === "blocked" && g.blockCode === "superseded")
      return { status: "skipped", code: "superseded_by_newer_message", detail: null };
    const settledTopic = "decision" in outcome ? outcome.situation.teamTopic : null;
    if (stored.kind === "stored")
      return {
        status: "stored",
        suggestionId: claimed.suggestionId,
        state: projected.state,
        code: outcomeCode,
        result: {
          text: projected.text,
          handoffNeeded: projected.handoffNeeded,
          handoffUrgency: projected.handoffUrgency,
          internalQuestion: projected.internalQuestion,
          outcomeKind: projected.outcomeKind,
          formalChangeRequests:
            "decision" in outcome
              ? // assunto que já está com a equipe não abre segunda decisão (M7.5.24)
                (outcome.decision.formalChangeRequests ?? []).filter((k) => !settledTopic?.protectedKinds.includes(k))
              : [],
          // sobre um assunto que uma pessoa já conduz, a IA não abre outra pergunta; pedido pendente que mudou, sim
          teamDecision:
            "decision" in outcome && (!outcome.situation.teamTopic || outcome.situation.teamTopic.state === "free" || outcome.situation.teamTopic.reask)
              ? (outcome.decision.teamDecision ?? null)
              : null,
          relatedToPending: "decision" in outcome && outcome.decision.caseRelation === "related",
          pendingAck: outcome.kind === "reply" && outcome.situation.teamTopic?.state === "ack" && outcome.situation.teamTopic.onlyPending === true,
          pendingNote: outcome.kind === "human_action" && outcome.situation.teamTopic?.state === "waiting" && outcome.situation.teamTopic.onlyPending === true && !outcome.situation.intents.some((i) => i === "informational_query" || i === "operational_request"),
          withdrawnDecision: ("decision" in outcome && outcome.situation.teamTopic?.withdrawn) || null,
          withdrawnRest: ("decision" in outcome && outcome.situation.teamTopic?.withdrawn && outcome.decision.requestWithdrawn?.rest) || null,
          bareAckWithoutQuestion: bareAck,
          promisesReturn: !("decision" in outcome) || (outcome.decision.commitmentKinds ?? []).some((k) => k === "team_relay" || k === "information_followup"),
          // com marco ou pendência já gravados por esta resposta, o canal não a refaz
          reservationSeen: opsEvaluated || decided?.deferredMaintenance ? null : reservationSeen,
          aiRepliesSeen: aiRepliesSeen ?? [],
          problemReported: projected.intents.some((i) => i === "problem_report" || i === "emergency"),
          problemTransfer: problemTransferOf(outcome, projected.handoffNeeded),
          pendingReplyAnswered: (outcome.kind === "reply" && !projected.handoffNeeded && outcome.pendingReplyAnswered) || null,
          credentialDecisionFlagOn: credentialDecision,
          credentialCatalogOk,
          credentialDecision: "decision" in outcome ? (outcome.decision.credentialDecision ?? null) : null,
          textWithoutCredentials: projected.textWithoutCredentials ?? null,
        },
      };
    if (stored.kind === "stale") return { status: "stale", suggestionId: claimed.suggestionId };
    return {
      status: "skipped",
      code: "store_failed",
      detail: stored.kind === "invalid" ? stored.reason : stored.kind,
    };
  } catch (e) {
    // falha inesperada: a sugestão reivindicada não pode ficar "gerando" para sempre
    if (claimed && store) {
      try {
        await store.store(
          failedRecord(
            claimed.suggestionId,
            claimed.attempt,
            e instanceof TurnGeneratorStop ? e.code : "internal_error",
          ),
        );
      } catch {
        /* melhor esforço */
      }
    }
    return {
      status: "skipped",
      code: "internal_error",
      detail: e instanceof TurnGeneratorStop ? e.code : null,
    };
  } finally {
    cancelTimer();
  }
}

/** Uma linha de `guest_ai_generation_traces` (sem texto do hóspede nem do modelo: só números e códigos fechados). */
export interface GenerationTrace {
  suggestion_id: string;
  autonomous: boolean;
  total_ms: number;
  attempts: number;
  retry_reason: string | null;
  final_kind: string;
  final_code: string | null;
  failed_stage: string | null;
  remaining_ms: number;
  tool_rounds: number | null;
  /** Resposta barrada (só se o guard a considerou sem credencial) e bloqueios/afirmações (17/11/2026). */
  blocked_reply?: string | null;
  blocked_detail?: string | null;
}

export interface ModelStageInput {
  turn: Pick<ValidatedTurn, "tenantId" | "propertyId" | "conversationId" | "messageId">;
  suggestionId: string;
  attempt: number;
  elapsedMs: number;
}

/** Marca "vai chamar o modelo" (só identificadores e tempo). Uma geração presa sem ela morreu montando o contexto. */
export async function recordModelStage(i: ModelStageInput): Promise<void> {
  const { recordAiStage } = await import("@/lib/dead-turn-resume.server");
  await recordAiStage(i);
}

export const GENERATION_TRACE_MAX_MS = 1_500;

/** Gravação pela função restrita do banco (`guest_ai_record_trace`): o módulo da IA não escreve em tabela. */
export async function defaultRecordTrace(row: GenerationTrace): Promise<void> {
  const rpc = await getGuestAiTurnRpc();
  // M8: código da versão (roteiro, contrato, modelo, chaves) no rastro; o significado dele é gravado à parte, uma vez.
  // Falhou o cálculo ⇒ o rastro sai como antes, sem a marca: a medição nunca custa o registro do turno.
  const version = await guestAiVersion().catch(() => null);
  const dictionary = version && import("@/lib/guest-ai-version.server").then((m) => m.recordGuestAiVersion(version)).catch(() => undefined);
  const { error } = await rpc.call("guest_ai_record_trace", { p_trace: version ? withVersionMark(row, version) : row });
  if (error) throw new Error("trace_record_failed");
  await dictionary;
}

/** Grava as consultas do turno sem nunca atrasar a resposta além de 1,5 s nem derrubá-la. */
export async function recordToolUses(write: (i: ToolUseRecordInput) => Promise<void>, rows: ToolUseRecordInput[]): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.all(rows.map((r) => write(r).catch(() => undefined))),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, GENERATION_TRACE_MAX_MS);
      }),
    ]);
  } catch {
    /* silent — o registro da consulta nunca derruba o turno */
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function recordGenerationTrace(write: (row: GenerationTrace) => Promise<void>, row: GenerationTrace): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      write(row),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, GENERATION_TRACE_MAX_MS);
      }),
    ]);
  } catch {
    console.error("[ia-turno] rastro da geração falhou");
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Termos privados do hóspede que nunca saem numa busca externa (Frente 2, 01/12/2026): o nome completo e cada
 * parte com 3+ letras. Pura.
 */
export function guestPrivateTerms(name: string | null | undefined): string[] {
  const full = (name ?? "").replace(/\s+/g, " ").trim();
  if (!full) return [];
  const parts = full.split(" ").filter((p) => p.replace(/[^\p{L}]/gu, "").length >= 3);
  return [...new Set([full, ...parts])];
}

/**
 * Etapa 2.1B — hash de auditoria de uma forma de unidade recusada: SHA-256 (Web Crypto, sem dependência nova) da forma
 * canônica, truncado em 12 hex. Serve só para ver repetição entre tentativas/turnos; nunca para recuperar o nome.
 */
export async function unitFormHash(form: string): Promise<string | null> {
  try {
    const bytes = new TextEncoder().encode(`unit:${form}`);
    const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(digest)]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, 12);
  } catch {
    return null;
  }
}

/** Etapa 2.1B · Fase 2 — chave `GUEST_AI_UNIT_REFS_V7`: só o valor exato `on` liga o contrato v7. */
export function unitRefsV7Enabled(env: Record<string, string | undefined>): boolean {
  return env["GUEST_AI_UNIT_REFS_V7"] === "on";
}


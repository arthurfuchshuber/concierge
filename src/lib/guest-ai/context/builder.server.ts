/**
 * GUEST CONTEXT BUILDER — recupera e ORGANIZA; não decide permissões (isso é do
 * Policy Engine) e não usa LLM.
 *
 * Ordem (seção 6.6 do documento):
 *  1. valida identidade/escopo do turno;
 *  2. recupera o estado operacional;
 *  3. avalia a D9;
 *  4. se NEGADO, nenhuma consulta de credenciais é executada;
 *  5. se PERMITIDO, REAVALIA os vetos com o estado atualizado, imediatamente antes da entrega;
 *  6. só então recupera as credenciais pelo módulo protegido (com o grant);
 *  7. monta o contexto autorizado.
 * Qualquer falha ao comprovar = sem credenciais.
 */
import { liveStateApplies, NO_LIVE_RECORD, withoutPreparation, type PropertyLiveState } from "@/lib/property-live-state";
import type {
  AccessPolicyResult,
  CredentialPolicyInput,
  GuestAudience,
  GuestContext,
  GuestCredentials,
  InquiryDetails,
  OpenCase,
  StayPhase,
  ValidatedTurn,
} from "@/lib/guest-ai/types";
import { canReleaseCredentials } from "@/lib/guest-ai/policy/credential-policy";
import { decideAudiences } from "@/lib/guest-ai/policy/engine";
import { issueCredentialGrant, type CredentialGrant } from "@/lib/guest-ai/policy/grants";
import { deriveStayPhase } from "@/lib/guest-ai/policy/phase";
import { parseInstant, wallClockToInstant, isValidIanaTimezone } from "@/lib/guest-ai/policy/wall-clock";
import { validateTurnScope, GuestAiScopeError, type TurnInput } from "@/lib/guest-ai/data/scope.server";
import type { GuestAiDb } from "@/lib/guest-ai/data/client.server";
import { abortableDb, getGuestAiDb, throwIfAborted } from "@/lib/guest-ai/data/client.server";
import type { InquiryRead } from "@/lib/guest-ai-inquiry/store.server";
import { fetchListingFacts, detectListingConflicts } from "@/lib/guest-ai/data/listing.server";
import { fetchReservationState, type ReservationLookup } from "@/lib/guest-ai/data/reservation.server";
import { fetchCancellationTerms } from "@/lib/guest-ai/data/cancellation-terms.server";
import { fetchPropertyOccupancy } from "@/lib/guest-ai/data/property-calendar.server";
import { localDate, withHouseRule, type CalendarFact } from "@/lib/guest-ai/calendar-occupancy";
import { timeAnchor } from "@/lib/guest-ai/time-anchor";
import { freeCancellationStatus } from "@/lib/guest-ai/playbooks/airbnb-cancellation";
import { emptyReservationState, type ReservationState } from "@/lib/guest-ai/data/reservation-facts";
import {
  fetchSensitiveCredentials,
  fetchAccessMethodDetail,
  readArrivalInstructionsSanitized,
  resolveAccessMethod,
  type AccessMethod,
  type AccessMethodResolution,
  type ArrivalInstructionsRead,
} from "@/lib/guest-ai/data/credentials.server";
import { fetchPropertyComplex } from "@/lib/guest-ai/data/property-complex.server";
import { loadSamePlace } from "@/lib/guest-ai/data/same-place.server";
import { fetchGuestReservationLinks } from "@/lib/guest-ai/data/guest-reservations.server";
import { fetchReservationAlteration } from "@/lib/guest-ai/data/reservation-alteration.server";
import { fetchFeeAuthorization, type FeeAuthorization } from "@/lib/guest-ai/data/fee-facts.server";
import { guestMonetaryEnabled } from "@/lib/guest-ai/turn/monetary-flag";
import { credentialDecisionEnabled } from "@/lib/guest-ai/turn/credential-decision-flag";
import { guideSectionsEnabled } from "@/lib/guest-ai/turn/guide-sections-flag";
import { visibleGuideSections, type GuideSectionKey } from "@/lib/guest-ai/guide-sections";
import { fetchGuideSections } from "@/lib/guest-ai/data/guide-sections.server";
import { fetchCredentialCatalog } from "@/lib/guest-ai/data/credential-catalog.server";
import { unavailableCatalog, type CredentialCatalog } from "@/lib/guest-ai/credential-catalog";
import type { ReservationAlteration } from "@/lib/guest-ai/reservation-alteration";
import { staysElsewhere, type GuestReservationLinks } from "@/lib/guest-ai/reservation-relation";
import type { PropertyComplex } from "@/lib/guest-ai/property-complex";
import { PROPERTY_SCOPE_COLUMNS, cols } from "@/lib/guest-ai/data/projections";
import { propertyTimeZoneOrNull } from "@/lib/property-timezone";
import { publicPropertyTitle } from "@/lib/guest-ai/data/public-title";
import type { IncidentView } from "@/lib/guest-ai-incidents/contracts";
import type { ProblemCase } from "@/lib/guest-ai-incidents/problem-transfer.server";
import type { DecisionCase, TeamPresence } from "@/lib/guest-ai-incidents/store.server";

type PropertyScopeRow = {
  name: string | null;
  city: string | null;
  country: string | null;
  checkin_time: string | null;
  checkout_time: string | null;
};

/** Dependências injetáveis (testes). Em produção tudo vem dos módulos reais. */
export interface BuilderDeps {
  db?: GuestAiDb;
  now?: () => Date;
  validateTurnScope?: typeof validateTurnScope;
  fetchReservationState?: typeof fetchReservationState;
  fetchCancellationTerms?: typeof fetchCancellationTerms;
  fetchPropertyOccupancy?: typeof fetchPropertyOccupancy;
  /** M7.5.7.1: outras reservas do mesmo hóspede (teste). */
  fetchGuestReservationLinks?: typeof fetchGuestReservationLinks;
  /** M7.5.7.2 A4: estado do pedido de alteração na plataforma (teste). */
  fetchReservationAlteration?: typeof fetchReservationAlteration;
  /** M7.6.4-F1: só consultado com a chave GUEST_AI_MONETARY ligada. */
  fetchFeeAuthorization?: typeof fetchFeeAuthorization;
  monetaryEnabled?: () => boolean;
  credentialDecisionEnabled?: () => boolean;
  fetchCredentialCatalog?: typeof fetchCredentialCatalog;
  guideSectionsEnabled?: () => boolean;
  fetchGuideSections?: typeof fetchGuideSections;
  fetchListingFacts?: typeof fetchListingFacts;
  fetchSensitiveCredentials?: (grant: CredentialGrant) => Promise<GuestCredentials | null>;
  /** Existência (nunca valor) de credencial de acesso autônomo cadastrada; ausente em testes antigos ⇒ `unknown`. */
  /** Chamados de ocorrência abertos da conversa/reserva; ausente ou com erro ⇒ nenhum. */
  /** Dados da consulta do Airbnb (evento `inquiry`); ausente ⇒ leitura real. */
  fetchInquiry?: (turn: ValidatedTurn, db: GuestAiDb) => Promise<InquiryRead>;
  fetchOpenIncidents?: (turn: ValidatedTurn, db: GuestAiDb) => Promise<IncidentView[]>;
  /** M7.5.34: ocorrências já registradas na estadia, em qualquer estado; `null` = leitura falhou. */
  fetchStayIncidentCount?: (turn: ValidatedTurn, db: GuestAiDb) => Promise<number | null>;
  /** M7.5.36: última limpeza com baixa e se houve outra estadia depois; `null` = sem fato. */
  fetchPropertyCareFacts?: (turn: ValidatedTurn, db: GuestAiDb, when: { nowIso: string; timezone: string | null }) => Promise<import("@/lib/guest-ai/data/property-care-facts.server").PropertyCareFacts | null>;
  /** M7.5.54: situação do imóvel na estadia (preparo antes da entrada, reparos pendentes). */
  fetchPropertyLiveState?: (turn: ValidatedTurn, db: GuestAiDb, when: { nowIso: string; timezone: string | null; entryDay: string }) => Promise<import("@/lib/property-live-state").PropertyLiveState | null>;
  /** Teste: liga a leitura dos problemas transferidos (padrão: `PROBLEM_CASES_READ`). */
  readProblemCases?: boolean;
  fetchAccessMethod?: (turn: ValidatedTurn, deps: { db: GuestAiDb }) => Promise<AccessMethod>;
  /** M7.5.62: instrução de porta e portão sem senha; só é lida com a D9 liberada neste turno. */
  fetchEntryInstruction?: (propertyId: string, deps: { db: GuestAiDb }) => Promise<ArrivalInstructionsRead>;
  /** Teste: substitui a leitura das outras unidades no mesmo endereço. */
  fetchPropertyComplex?: (turn: ValidatedTurn, deps: { db: GuestAiDb }) => Promise<PropertyComplex | null>;
  loadPropertyScope?: (turn: ValidatedTurn, db: GuestAiDb) => Promise<PropertyScopeRow | null>;
  /**
   * F2-B: `"skip"` = avalia a D9 (decisão e motivo) mas NUNCA busca credenciais — nem revalida
   * para entrega, nem emite grant. Usado pelo Orchestrator (o modelo nunca recebe credenciais).
   * Padrão `"fetch"` preserva o comportamento F1.
   */
  credentials?: "fetch" | "skip";
  /**
   * F2-B: cancelamento do turno. Propagado a TODAS as consultas (via `abortableDb`) e conferido
   * entre as etapas: depois do cancelamento nenhuma consulta nova é aberta.
   */
  signal?: AbortSignal;
}

async function defaultLoadPropertyScope(turn: ValidatedTurn, db: GuestAiDb): Promise<PropertyScopeRow | null> {
  const { data, error } = await db.from("properties").select(cols(PROPERTY_SCOPE_COLUMNS)).eq("id", turn.propertyId).maybeSingle();
  if (error) throw new Error("property_lookup_failed");
  return (data as PropertyScopeRow | null) ?? null;
}

const DENY_INVALID = (now: string): AccessPolicyResult => ({
  decision: "deny",
  allowed: false,
  reason: "invalid_operational_state",
  evaluatedAt: now,
});

function policyInput(state: ReservationState, prop: PropertyScopeRow | null, nowIso: string): CredentialPolicyInput {
  const tz = prop ? propertyTimeZoneOrNull(prop.city, prop.country) : null;
  return {
    reservation: {
      exists: state.exists,
      status: state.status,
      noShow: state.noShow,
      checkInDate: state.checkInDate,
      checkOutDate: state.checkOutDate,
      checkoutConfirmed: state.checkoutConfirmed,
      confirmedCheckoutAt: state.confirmedCheckoutAt,
    },
    property: { timezone: tz, checkInTime: prop?.checkin_time ?? null, officialCheckOutTime: prop?.checkout_time ?? null },
    checkinCard: state.checkinCard,
    authorizedLateCheckout: state.authorizedLateCheckout,
    now: nowIso,
  };
}

function openCasesOf(turn: ValidatedTurn, incidents: readonly IncidentView[] = [], decisions: readonly DecisionCase[] = [], team: TeamPresence | null = null, problems: readonly ProblemCase[] = []): OpenCase[] {
  // Chamados de ocorrência (15/11/2026, `guest_ai_incidents`) trazem o ASSUNTO; o status da conversa continua sendo
  // evidência de acompanhamento humano sem assunto (`topic: null`). Nenhum dos dois bloqueia a IA globalmente.
  const out: OpenCase[] = incidents.map((x) => ({ id: x.id, source: "incident" as const, topic: x.summary, status: "open", severity: x.severity, ...(x.openedMessageId ? { originMessageIds: [x.openedMessageId] } : {}), ...(team?.ownedIncidentIds.has(x.id) ? { teamOwned: true, ackUsed: team.ackUsed(x.id, x.openedMessageId ? [x.openedMessageId] : []) } : {}), ...(team?.relayedBeforeIds.has(x.id) ? { relayedBefore: true } : {}) }));
  for (const d of decisions) out.push({ id: d.id, source: "decision", topic: d.topic, status: d.status, teamOwned: true, decisionKind: d.kind, ackUsed: team?.ackUsed(d.id, d.originMessageIds) ?? false, ...(d.originMessageIds ? { originMessageIds: d.originMessageIds } : {}) });
  for (const p of problems) out.push({ id: p.id, source: "problem", topic: p.topic, status: "open", teamOwned: true, ackUsed: team?.ackUsed(p.id, p.originMessageIds) ?? false, originMessageIds: p.originMessageIds });
  const open = turn.conversationStatus === "needs_human" || turn.conversationStatus === "assigned";
  // se já há chamado com assunto, ele representa o acompanhamento (evita contar o mesmo atendimento duas vezes)
  if (open && out.length === 0) out.push({ id: turn.conversationId, source: "conversation_status", topic: null, status: turn.conversationStatus ?? "" });
  return out;
}

export async function buildGuestContext(input: TurnInput, deps: BuilderDeps = {}): Promise<GuestContext> {
  const signal = deps.signal;
  // Pontos de checagem do cancelamento: S0 início · S1 após o escopo · S2 após o imóvel · S3 após a
  // reserva (antes da D9 e do conhecimento) · S4 após anúncio/Dossiê (não devolve contexto cancelado).
  // Entre eles, `abortableDb` impede qualquer consulta nova e aborta as em andamento.
  throwIfAborted(signal); // S0
  const db = abortableDb(deps.db ?? (await getGuestAiDb()), signal);
  const clock = deps.now ?? (() => new Date());
  const scope = deps.validateTurnScope ?? validateTurnScope;
  const getReservation = deps.fetchReservationState ?? fetchReservationState;
  const getListing = deps.fetchListingFacts ?? fetchListingFacts;
  // O grant é emitido com o relógio do builder (`clock`); a validade (TTL de 30 s) tem de ser conferida pelo
  // MESMO relógio, nunca por `Date.now()` solto. Em produção os dois são o relógio real; em teste, o relógio
  // injetado — sem isso a fixture com instante fixo "vence" quando a data real passa dela (achado T-1).
  const getCredentials =
    deps.fetchSensitiveCredentials ?? ((g: CredentialGrant) => fetchSensitiveCredentials(g, { db, nowMs: clock().getTime() }));
  const loadProp = deps.loadPropertyScope ?? defaultLoadPropertyScope;

  const uncertainties: string[] = [];
  const conflicts: string[] = [];

  // 1) identidade e escopo (lança GuestAiScopeError em qualquer divergência)
  const turn = await scope(input, { db });

  // 2) estado operacional + imóvel
  throwIfAborted(signal); // S1
  const prop = await loadProp(turn, db);
  throwIfAborted(signal); // S2
  let lookup: ReservationLookup;
  try {
    lookup = await getReservation(turn, { db });
  } catch {
    lookup = { kind: "state", state: emptyReservationState() };
    uncertainties.push("reservation_state_unavailable");
  }
  throwIfAborted(signal); // S3: cancelamento não vira "estado indisponível" — interrompe o turno
  let state: ReservationState = emptyReservationState();
  if (lookup.kind === "state") state = lookup.state;
  else if (lookup.kind === "conflict") conflicts.push(lookup.code);
  else uncertainties.push("no_reservation_link");

  const timezone = prop ? propertyTimeZoneOrNull(prop.city, prop.country) : null;
  if (!timezone) uncertainties.push("property_timezone_unproven");

  // 3) D9
  const t0 = clock();
  const nowIso = t0.toISOString();
  const first = canReleaseCredentials(policyInput(state, prop, nowIso));

  // Fase (a partir do MESMO estado e dos MESMOS instantes da política)
  const tzOk = isValidIanaTimezone(timezone);
  const checkInAt = tzOk ? wallClockToInstant(state.checkInDate, prop?.checkin_time, timezone, "later") : null;
  const closeAt = tzOk ? wallClockToInstant(state.checkOutDate, prop?.checkout_time, timezone, "earlier") : null;
  const phase: StayPhase = deriveStayPhase({
    exists: state.exists,
    status: state.status,
    noShow: state.noShow,
    checkoutConfirmed: state.checkoutConfirmed,
    checkInAt,
    closeAt,
    now: parseInstant(nowIso),
  });
  // Playbook de cancelamento (10/11/2026): prazo sem custo DA RESERVA, calculado aqui (nunca pelo modelo).
  // Falha de leitura ou modalidade não reconhecida ⇒ `unknown` (a IA não presume).
  let freeCancellation: { status: "open" | "closed" | "unknown"; until: string | null; policyLabel: string | null } = {
    status: "unknown",
    until: null,
    policyLabel: null,
  };
  let guests: { adults: number; children: number; infants: number; pets?: number | null } | null = null;
  let bookedMinutesAgo: number | null = null;
  let stayDetails: import("@/lib/guest-ai/data/cancellation-terms.server").CancellationTerms["details"] = null;
  let stayCards: import("@/lib/guest-ai/data/cancellation-terms.server").CancellationTerms["cards"] = [];
  let stayInternalOps: import("@/lib/guest-ai/data/cancellation-terms.server").CancellationTerms["internalOps"] = null;
  if (state.exists) {
    try {
      const terms = await (deps.fetchCancellationTerms ?? fetchCancellationTerms)(turn, { db });
      if (terms) {
        guests = terms.guests ?? null;
        stayDetails = terms.details ?? null;
        stayCards = terms.cards ?? [];
        stayInternalOps = terms.internalOps ?? null;
        const bt = terms.bookedAt ? Date.parse(terms.bookedAt) : NaN;
        const mins = Number.isFinite(bt) ? Math.round((clock().getTime() - bt) / 60_000) : NaN;
        bookedMinutesAgo = Number.isFinite(mins) && mins >= 0 && mins <= 180 ? mins : null;
        const fc = freeCancellationStatus({
          category: terms.category,
          isNonRefundable: terms.isNonRefundable,
          checkInAt,
          nights: terms.nights,
          bookedAt: terms.bookedAt ? parseInstant(terms.bookedAt) : null,
          now: parseInstant(nowIso)!,
        });
        freeCancellation = { status: fc.status, until: fc.until ? fc.until.toISOString() : null, policyLabel: fc.policyLabel };
      }
    } catch {
      /* desconhecido */
    }
    throwIfAborted(signal);
  }
  // Consulta do Airbnb (15/11/2026, caso Lauriete): sem reserva vinculada, o período/hóspedes/valor vêm do evento
  // `inquiry` da Channex. Melhor esforço; ausência ⇒ null (a IA nunca presume o período).
  let inquiry: InquiryDetails | null = null;
  // Só a leitura concluída sem evento prova a ausência; falha fica `false` (M7.5.103).
  let inquiryAbsent = false;
  if (!state.exists) {
    try {
      const read = await (deps.fetchInquiry ?? (async (t, d) => (await import("@/lib/guest-ai-inquiry/store.server")).readInquiry(d, t.guestSessionId)))(turn, db);
      inquiry = read.status === "found" ? read.details : null;
      inquiryAbsent = read.status === "absent";
    } catch {
      inquiry = null;
    }
    throwIfAborted(signal);
  }
  // Calendário do imóvel (11/11/2026): só datas de outras reservas e bloqueios; falha ⇒ indisponível (nunca presume livre).
  let calendar: CalendarFact = { status: "unavailable" };
  const today = localDate(nowIso, timezone);
  if (today) {
    try {
      const occ = await (deps.fetchPropertyOccupancy ?? fetchPropertyOccupancy)(turn, { today, partySize: partySizeOf(inquiry, guests), inquiryPeriod: inquiry ? { checkin: inquiry.checkinDate, checkout: inquiry.checkoutDate, nights: Math.round((Date.parse(inquiry.checkoutDate) - Date.parse(inquiry.checkinDate)) / 86_400_000) } : null }, { db });
      // M7.5.7.2: a simulação de alteração leva a regra da casa (Pilar 4.5) calculada do prazo de cancelamento
      calendar = { status: "available", ...occ, ...(occ.dateChange ? { dateChange: withHouseRule(occ.dateChange, freeCancellation.status) } : {}) };
    } catch {
      /* indisponível */
    }
    throwIfAborted(signal);
  }
  // M7.5.7.1 (17/12/2026): outras reservas do mesmo hóspede, só com reserva comprovada; falha ⇒ indisponível.
  let otherReservations: GuestReservationLinks | null = null;
  if (state.exists) {
    try {
      otherReservations = await (deps.fetchGuestReservationLinks ?? fetchGuestReservationLinks)(turn, { db });
    } catch {
      otherReservations = { status: "unavailable" };
    }
    throwIfAborted(signal);
  }
  const ownElsewhere = staysElsewhere(otherReservations);
  if (calendar.status === "available" && ownElsewhere.length) calendar = { ...calendar, ownElsewhere };
  // M7.5.7.2 A4 (17/12/2026): pedido de alteração feito na plataforma para ESTA reserva (só leitura). Término pela
  // saída oficial no fuso do imóvel; sem fuso comprovado ⇒ não comprovado. Falha ⇒ indisponível (nunca "nenhum").
  let reservationAlteration: ReservationAlteration | null = null;
  if (turn.reservationId) {
    try {
      const nowAt = parseInstant(nowIso);
      const stayEnded = closeAt && nowAt ? nowAt.getTime() >= closeAt.getTime() : null;
      reservationAlteration = await (deps.fetchReservationAlteration ?? fetchReservationAlteration)(turn, { stayEnded }, { db });
    } catch {
      reservationAlteration = { status: "unavailable" };
    }
    throwIfAborted(signal);
  }
  // M7.6.4-F1: valores comerciais autorizados (taxas). Chave desligada = nenhuma leitura, nenhum campo novo.
  let monetary: FeeAuthorization | null = null;
  if ((deps.monetaryEnabled ?? guestMonetaryEnabled)()) {
    try {
      monetary = await (deps.fetchFeeAuthorization ?? fetchFeeAuthorization)(turn, { now: t0 }, { db });
    } catch {
      monetary = { status: "unavailable", authorized: [] };
    }
    throwIfAborted(signal);
  }
  // UX-8 v2: catálogo de credenciais (tipos e rótulos, nunca valores). Chave desligada = nenhuma leitura, nenhum campo.
  let credentialCatalog: CredentialCatalog | null = null;
  if ((deps.credentialDecisionEnabled ?? (() => credentialDecisionEnabled()))()) {
    try {
      credentialCatalog = await (deps.fetchCredentialCatalog ?? fetchCredentialCatalog)(turn, { db });
    } catch {
      credentialCatalog = unavailableCatalog();
    }
    throwIfAborted(signal);
  }
  // UX-7: seções do guia, só no chat do guia. Chave desligada = nenhuma leitura, nenhum campo.
  let guideSections: GuideSectionKey[] = [];
  if (turn.surface === "guide_chat" && (deps.guideSectionsEnabled ?? guideSectionsEnabled)()) {
    guideSections = visibleGuideSections(await (deps.fetchGuideSections ?? fetchGuideSections)(turn, { db }).catch(() => []), phase);
    throwIfAborted(signal);
  }
  // Chamados de ocorrência abertos (15/11/2026): leitura de melhor esforço, nunca derruba o contexto.
  let incidents: IncidentView[] = [];
  try {
    incidents = deps.fetchOpenIncidents
      ? await deps.fetchOpenIncidents(turn, db)
      : await (await import("@/lib/guest-ai-incidents/store.server")).loadOpenIncidents(db, {
          id: turn.conversationId, propertyId: turn.propertyId, reservationId: turn.reservationId, guestName: turn.guestName,
        });
  } catch {
    incidents = [];
  }
  // M7.5.34: só o FATO de ter havido ocorrência na estadia (mesmo resolvida); a IA lê no histórico a queixa sem registro.
  let stayIncidents: { registered: number } | null = null;
  if (turn.reservationId && (phase === "in_stay" || phase === "post_checkout")) {
    try {
      const n = deps.fetchStayIncidentCount
        ? await deps.fetchStayIncidentCount(turn, db)
        : await (await import("@/lib/guest-ai-incidents/store.server")).countStayIncidents(db, {
            id: turn.conversationId, propertyId: turn.propertyId, reservationId: turn.reservationId, guestName: turn.guestName,
          });
      stayIncidents = n === null ? null : { registered: n };
    } catch {
      stayIncidents = null;
    }
  }
  // M7.5.36: fatos internos do imóvel, só na estadia; leitura que falha ou sem limpeza registrada = sem fato.
  let careFacts: { lastCleaningDay: string; otherConfirmedReservationAfter: boolean } | null = null;
  if (turn.reservationId && phase === "in_stay") {
    try {
      const f = deps.fetchPropertyCareFacts
        ? await deps.fetchPropertyCareFacts(turn, db, { nowIso, timezone })
        : await (await import("@/lib/guest-ai/data/property-care-facts.server")).fetchPropertyCareFacts(turn, { db, nowIso, timezone });
      if (f && f.status === "ok" && f.lastCleaningDay && f.otherConfirmedReservationAfter !== null) {
        careFacts = { lastCleaningDay: f.lastCleaningDay, otherConfirmedReservationAfter: f.otherConfirmedReservationAfter };
      }
    } catch {
      /* silent — fato de apoio: sem leitura, sem fato */
      careFacts = null;
    }
  }
  // M7.5.54: o que o sistema registra agora sobre o imóvel desta estadia.
  let propertyLiveState: PropertyLiveState | null = null;
  if (
    turn.reservationId && state.checkInDate && (phase === "pre_stay" || phase === "in_stay") &&
    liveStateApplies({ today, entryDay: state.checkInDate, exitDay: state.checkOutDate })
  ) {
    const when = { nowIso, timezone, entryDay: state.checkInDate };
    let read: PropertyLiveState | null;
    try {
      read = deps.fetchPropertyLiveState
        ? await deps.fetchPropertyLiveState(turn, db, when)
        : await (await import("@/lib/guest-ai/data/property-live-state.server")).fetchPropertyLiveState(turn, { db, ...when });
    } catch {
      /* silent — sem leitura, a IA sabe que não há registro */
      read = NO_LIVE_RECORD;
    }
    throwIfAborted(signal);
    // quem já entrou, ou emenda outra reserva sua, já está na casa: o preparo não é assunto desta entrada
    const alreadyInside = state.entryRecorded || (calendar.status === "available" && !!calendar.stay?.consecutiveOwn?.some((r) => r.checkout === state.checkInDate));
    propertyLiveState = read && alreadyInside ? withoutPreparation(read) : read;
  }
  // Decisões com a equipe (pendentes ou assumidas): assunto aberto, nunca silêncio da conversa (15/11/2026; M7.5.24).
  let decisionCases: DecisionCase[] = [];
  let problemCases: ProblemCase[] = [];
  let teamPresence: TeamPresence | null = null;
  let teamContextUnavailable = false;
  try {
    const store = await import("@/lib/guest-ai-incidents/store.server");
    // a mesma reserva em outro canal é o mesmo atendimento: o assunto com a equipe vale nos dois
    const conversationIds = await store.siblingConversationIds(db, {
      id: turn.conversationId, propertyId: turn.propertyId, reservationId: turn.reservationId, guestName: turn.guestName,
    });
    const decisions = await store.loadDecisionCases(db, conversationIds);
    decisionCases = decisions.cases;
    teamContextUnavailable = !decisions.available;
    // problemas que a IA transferiu (M7.5.24, etapa 4): sobrevivem à devolução da conversa
    const transferred = await import("@/lib/guest-ai-incidents/problem-transfer.server");
    const problems = (deps.readProblemCases ?? transferred.PROBLEM_CASES_READ) ? await transferred.loadProblemCases(db, conversationIds) : null;
    problemCases = problems?.cases.slice(0, 10) ?? [];
    teamContextUnavailable ||= problems?.available === false;
    if (decisionCases.length || incidents.length || problemCases.length) {
      const team = await store.loadTeamPresence(db, conversationIds, incidents);
      teamPresence = problems ? { ...team, ownedIncidentIds: new Set([...team.ownedIncidentIds, ...problems.provenIncidentIds]) } : team;
      teamContextUnavailable ||= !team.available;
    }
  } catch {
    teamContextUnavailable = true; // melhor esforço: o que já foi lido continua valendo
  }
  throwIfAborted(signal);
  const { audiences } = decideAudiences({ stayExists: state.exists, status: state.status, phase, noShow: state.noShow });
  const audienceSet = new Set<GuestAudience>(audiences);

  // 4–6) credenciais: só se permitido, e só após REAVALIAR com estado atualizado
  let policy: AccessPolicyResult = first;
  let credentials: GuestCredentials | null = null;
  if (deps.credentials !== "skip" && first.allowed && state.reservationId) {
    try {
      const second = await getReservation(turn, { db });
      const t1 = clock();
      const fresh = second.kind === "state" ? second.state : emptyReservationState();
      const again = canReleaseCredentials(policyInput(fresh, prop, t1.toISOString()));
      policy = again;
      if (again.allowed && fresh.reservationId === state.reservationId) {
        const grant = issueCredentialGrant(turn, fresh.reservationId, again, t1.getTime());
        credentials = await getCredentials(grant);
        if (!credentials) uncertainties.push("credentials_unavailable");
      }
    } catch {
      // Qualquer falha ao revalidar ou ao buscar = bloqueio. Mensagem fixa: nunca ecoa dados.
      policy = DENY_INVALID(nowIso);
      credentials = null;
      uncertainties.push("credentials_revalidation_failed");
    }
  }
  // Defesa final: política negada ⇒ nenhuma credencial, em hipótese alguma.
  if (!policy.allowed) credentials = null;

  // Conhecimento e fatos (audiência já decidida)
  const includeAddress = audienceSet.has("G");
  const [listing, accessMethod, complex, entry] = await Promise.all([
    getListing(turn, { includeAddress }, { db }),
    // M7.5.2: modalidade pela categoria OFICIAL do anúncio + configuração pela existência de credencial (nunca valor);
    // leituras independentes; falha ⇒ `unknown`, nunca presume. Um `fetchAccessMethod` injetado (testes) dá só o método.
    (deps.fetchAccessMethod
      ? deps.fetchAccessMethod(turn, { db }).then((method): AccessMethodResolution | AccessMethod => method)
      : fetchAccessMethodDetail(turn, { db })
    ).catch((): AccessMethodResolution => resolveAccessMethod({ official: { read: "failed" }, credential: "unknown" })),
    // outras unidades no mesmo endereço (áreas comuns do local); falha ⇒ `null`, nunca presume
    (deps.fetchPropertyComplex ?? fetchPropertyComplex)(turn, { db }).catch(() => null),
    // M7.5.62: a IA conduz a entrada com a instrução cadastrada (sem senha); antes o código a colava na mensagem pronta
    policy.allowed
      ? (deps.fetchEntryInstruction ?? readArrivalInstructionsSanitized)(turn.propertyId, { db }).catch(() => null)
      : null,
  ]);
  const entryText = entry?.status === "ok" ? [entry.gate, entry.lock].filter(Boolean).join("\n\n") : "";
  const entryInstruction = entryText
    ? { text: entryText, partial: entry?.status === "ok" && entry.partial === true }
    : entry?.status === "withheld"
      ? { unavailable: entry.reason === "read_failed" ? ("read_failed" as const) : ("withheld" as const) }
      : null;
  const releasedLabels = entry && entry.status !== "off" ? entry.labels : undefined;
  const samePlace = await loadSamePlace(db, turn.propertyId, complex, { reserved: includeAddress });
  if (samePlace.status === "unavailable") uncertainties.push("same_place_unavailable");
  throwIfAborted(signal); // S4
  if (listing.multipleListingRows) uncertainties.push("multiple_listing_rows");
  conflicts.push(
    ...detectListingConflicts(listing.facts.normalized, {
      checkInTime: prop?.checkin_time ?? null,
      checkOutTime: prop?.checkout_time ?? null,
    }),
  );

  return {
    version: 1,
    interlocutor: {
      guestId: turn.guestSessionId,
      conversationId: turn.conversationId,
      messageId: turn.messageId,
      surface: turn.surface,
      guestName: turn.guestName,
    },
    property: {
      id: turn.propertyId,
      tenantId: turn.tenantId,
      name: publicPropertyTitle(prop?.name) ?? listing.facts.name,
      timezone,
      listingFacts: listing.facts,
      complex,
      samePlace: samePlace.status === "available" ? samePlace.place : null,
    },
    phase,
    now: timeAnchor(nowIso, timezone),
    inquiry: state.exists ? null : inquiry,
    ...(inquiryAbsent ? { inquiryAbsent: true as const } : {}),
    stayIncidents,
    careFacts,
    ...(propertyLiveState ? { propertyLiveState } : {}),
    stay: state.exists
      ? {
          reservationId: String(state.reservationId),
          phase,
          status: state.status,
          checkInAt: checkInAt ? checkInAt.toISOString() : null,
          checkOutAt: closeAt ? closeAt.toISOString() : null,
          timezone,
          freeCancellation,
          guests,
          bookedMinutesAgo,
          // só depois do horário de entrada: antes disso não há entrada a registrar
          entryRecorded: phase === "in_stay" ? state.entryRecorded : null,
          details: stayDetails,
          cards: stayCards,
          internalOps: stayInternalOps,
        }
      : null,
    calendar,
    ...(otherReservations ? { otherReservations } : {}),
    ...(reservationAlteration ? { reservationAlteration } : {}),
    ...(monetary ? { monetary } : {}),
    ...(credentialCatalog ? { credentialCatalog } : {}),
    ...(guideSections.length ? { guideSections } : {}),
    audiences,
    access: {
      credentialsAllowed: policy.allowed && credentials !== null,
      policyResult: policy,
      ...(entryInstruction ? { entryInstruction } : {}),
      ...(releasedLabels ? { releasedLabels } : {}),
      accessMethod: typeof accessMethod === "string" ? accessMethod : accessMethod.method,
      ...(typeof accessMethod === "string" ? {} : { accessDetail: accessMethod }),
    },
    credentials,
    openCases: openCasesOf(turn, incidents, decisionCases, teamPresence, problemCases),
    ...(teamContextUnavailable ? { teamContextUnavailable: true as const } : {}),
    uncertainties,
    conflicts,
  };
}

export { GuestAiScopeError };

/** Tamanho do grupo que ocupa camas (adultos + crianças; bebês não contam na capacidade do anúncio). `null` = desconhecido. */
export function partySizeOf(
  inquiry: { guests: number | null; adults: number | null; children: number | null } | null | undefined,
  stayGuests: { adults: number; children: number } | null | undefined,
): number | null {
  if (inquiry) {
    if (typeof inquiry.adults === "number" && inquiry.adults > 0) return inquiry.adults + (inquiry.children ?? 0);
    if (typeof inquiry.guests === "number" && inquiry.guests > 0) return inquiry.guests;
  }
  if (stayGuests && stayGuests.adults > 0) return stayGuests.adults + stayGuests.children;
  return null;
}

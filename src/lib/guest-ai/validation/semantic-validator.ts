/**
 * F2-B · B2.3 — VALIDADOR SEMÂNTICO da decisão (puro).
 *
 * Camada INDEPENDENTE do validador estrutural (`output-validator.ts`): uma decisão estruturalmente
 * válida não é, por isso, semanticamente autorizada. Aqui se confere a decisão contra o que o
 * SISTEMA sabe e autorizou no turno:
 *  - compromissos (v3, `commitmentKinds`): cada tipo precisa de uma fonte de autorização real do
 *    sistema (`COMMITMENT_AUTHORIZATION`). Na F2-B não existe fonte para alteração de reserva,
 *    entrada antecipada, saída tardia, benefício, ação executada ou resolução (B2.4+): esses tipos
 *    nunca passam. Compromisso sem tipo declarado (v1/v2) não é verificável ⇒ recusado;
 *  - alteração contratual: nunca decidida na conversa — precisa de rota (encaminhamento, orientação
 *    do caminho formal ou esclarecimento);
 *  - imóveis alternativos: só com dossiês candidatos autorizados no turno e citados em `groundedOn`;
 *    disponibilidade só conta quando CONFIRMADA para aquele imóvel (hoje: sempre `not_consulted`). Etapa 2.1A
 *    (06/12/2026): quando o calendário do turno comprova que o imóvel PEDIDO está livre, não há nenhuma alternativa
 *    no turno e o texto fala só dele, o rótulo `suggest_alternatives` é incoerência benigna e não bloqueia
 *    (`canReconcileAvailabilityLabel`, em `reconcile.ts`); falhando qualquer condição, o bloqueio duro continua;
 *  - marcos da estadia: compatíveis com a fase calculada pelo servidor e sem repetir ritual já
 *    reconhecido (quando o sistema sabe; sem estado durável nesta fase, a repetição só é barrada
 *    se o chamador informar o que já foi reconhecido);
 *  - emergência: nunca sem encaminhamento urgente;
 *  - saída sensível: TODO texto da decisão passa pelo FreeTextGuard; qualquer achado (ou guard
 *    ausente/falho) ⇒ recusa. Isto não é censura de estilo: o guard procura segredos, não palavras.
 *  - B2.4: entrada antecipada/saída tardia usam a verificação FORMAL (`policy/stay-authorizations.ts`);
 *    com o estado do atendimento humano, nenhum encaminhamento paralelo no assunto da equipe (salvo
 *    emergência/urgência maior) e nenhum compromisso em assunto ambíguo — por assunto, nunca global.
 *
 * NÃO é censura lexical: nenhuma regra aqui lê o `reply` procurando palavras proibidas. A
 * classificação (intenções, tipos de compromisso) é SEMÂNTICA e feita pelo modelo; o sistema só
 * decide se aquilo que o modelo declarou está autorizado. Limitação registrada: uma promessa escrita
 * só em linguagem natural, sem declaração em `commitments`/`commitmentKinds`, não é detectada por
 * esta camada (ver relatório B2.3, riscos residuais).
 */
import { replaceValueSlots } from "@/lib/guest-ai/credential-slots";
import { accessUnnamed, credentialNotRegistered } from "@/lib/guest-ai/credential-delivery";
import type { TeamTopicVerdict } from "@/lib/guest-ai/policy/team-topic";
import {
  CREDENTIAL_MARKER,
  commitmentKindsOf,
  decisionSignals,
  type CommitmentKind,
  type ConversationContext,
  type HospitalityMilestoneKind,
  type ModelDecision,
} from "@/lib/guest-ai/orchestrator/contracts";
import type { CaseOwnership } from "@/lib/guest-ai/orchestrator/case-ownership";
import type { StayPhase } from "@/lib/guest-ai/types";
import type { HumanOwnershipSnapshot } from "@/lib/guest-ai/orchestrator/case-ownership";
import { checkRequestedEarlyCheckin, checkRequestedLateCheckout, unavailableStayAuthorizations, type StayAuthorization, type StayAuthorizations } from "@/lib/guest-ai/policy/stay-authorizations";
import { TEXT_BLOCKS, asksToExtendStay, checkReplyAgainstDecision, suggestsStayExtension, type Suspicion, type TextCheck, type TextContext } from "./commitment-text";
import { citesAmount } from "./monetary-output";
import { canReconcileAvailabilityLabel } from "./reconcile";
import { dateChangeShowsAvailability, localDate } from "@/lib/guest-ai/calendar-occupancy";
import { reservationChangeProof } from "./reservation-change-proof";
import { checkUnitMentions, normalizeUnitName, UNIT_BLOCKS, type UnitCheckResult, type UnitCheckSummary } from "./unit-mentions";
import type { TurnUnitRegistry } from "./unit-registry";

/**
 * Contrato mínimo do guard usado na SAÍDA (estruturalmente igual ao `FreeTextGuard` do composer;
 * declarado aqui para a camada de validação não importar o compositor — isolamento B2.1/B2.2).
 */
export interface OutputScanner {
  scan(text: string): { status: string; text: string; findings: ReadonlyArray<unknown> };
}

/** Estados de disponibilidade (espelho de `AvailabilityState["status"]`; conferido no `turn-chain.ts`). */
export type AvailabilityStatus = "not_consulted" | "confirmed_available" | "confirmed_unavailable";

export const SEMANTIC_VALIDATOR_VERSION = "semantic.2026-12-06.2";

export const SEMANTIC_BLOCKS = [
  "commitment_kinds_undeclared",
  "unauthorized_commitment",
  "formal_change_without_route",
  "alternatives_without_candidates",
  "alternatives_not_grounded",
  "milestone_without_stay",
  "milestone_phase_incompatible",
  "emergency_without_escalation",
  "output_sensitive_content",
  "output_guard_failed",
  // B2.4 — não interferência em assunto sob responsabilidade humana
  "protected_topic_second_action",
  "ambiguous_topic_commitment",
  // B2.5 — horário prometido (v4) contra a autorização formal
  "invalid_commitment_time",
  "promised_time_missing",
  // B2.5 — texto da resposta confrontado com a estrutura (`commitment-text.ts`)
  ...TEXT_BLOCKS,
  // Etapa 2.1B (Fase 1) — unidades citadas no texto contra o registro determinístico do turno (`unit-mentions.ts`)
  ...UNIT_BLOCKS,
] as const;
export type SemanticBlock = (typeof SEMANTIC_BLOCKS)[number];

export interface SemanticReport {
  verdict: "pass" | "block";
  blocks: SemanticBlock[];
  /** Tipos de compromisso recusados (enum, sem texto). */
  unauthorizedKinds: CommitmentKind[];
  /** B2.5 — resultado da leitura do texto (só tipos e idioma, nunca o texto). */
  text: (Pick<TextCheck, "detectedKinds" | "undeclaredKinds" | "language"> & Partial<Pick<TextCheck, "wordOnly" | "suspicions" | "unprovenDone" | "usedReservationChange">>) | null;
  /** Etapa 2.1B — contagens da checagem de unidades (só números; `null` = registro ausente, checagem não rodou). */
  units?: UnitCheckSummary | null;
  /**
   * Etapa 2.1B — formas canônicas das unidades recusadas. SÓ em memória: a cadeia as entrega ao turno para virar HASH
   * na auditoria; nunca vão à auditoria da cadeia, ao prompt nem à nota corretiva.
   */
  unitRejected?: string[];
}

/** Dossiê como o validador o enxerga: ref do prompt, papel e estado de disponibilidade. */
export interface SemanticDossierView {
  ref: string;
  role: "primary" | "candidate";
  availability: AvailabilityStatus;
}

export interface SemanticInput {
  decision: ModelDecision;
  context: ConversationContext;
  ownership: CaseOwnership;
  /** M7.5.24: leitura do assunto que está com a equipe (ausente = sem caso assim). */
  teamTopic?: TeamTopicVerdict;
  /** Dossiês efetivamente compostos no turno (vazio/null = nenhum). */
  dossiers: readonly SemanticDossierView[] | null;
  /** Mesmo guard da composição. Ausente ⇒ `output_guard_failed`. */
  guard: OutputScanner | null;
  /** B2.4: autorizações de horário verificadas deterministicamente. Ausente ⇒ nada autorizado. */
  stayAuthorizations?: StayAuthorizations | null;
  /** M7.5.91: a cadeia consegue reconferir a reserva antes de liberar "já foi alterada"? Ausente ⇒ a frase não tem prova. */
  reservationRecheck?: boolean;
  /** B2.4: estado do atendimento humano por assunto. Ausente ⇒ só a regra B1 de `caseRelation`. */
  humanOwnership?: HumanOwnershipSnapshot | null;
  /** B2.5: horários oficiais LOCAIS (HH:MM) para interpretar permissões com horário no texto. */
  officialTimes?: TextContext | null;
  /**
   * Etapa 2.1B (Fase 1): registro determinístico de unidades do turno/tentativa (`buildTurnUnitRegistry`). Presente ⇒
   * toda unidade citada no texto (qualquer estratégia) é conferida: `text_unit_unverified`, `text_unit_not_offerable`,
   * `text_unit_link_mismatch`. Ausente ⇒ a checagem não roda (chamadas diretas antigas seguem iguais).
   */
  units?: TurnUnitRegistry | null;
}

/** Autorizações que o SISTEMA concede no turno (nunca vindas do modelo). */
export interface TurnAuthorizations {
  credentialRelease: "allow" | "deny";
  /** Refs de dossiê com disponibilidade CONFIRMADA. */
  availabilityConfirmedRefs: string[];
  /**
   * O calendário consultado pelo SISTEMA neste turno mostra noites livres e reserváveis (período pedido, datas
   * próximas neste imóvel ou imóveis do portfólio). 16/11/2026, caso Pamela: sem isso, dizer ao hóspede que um
   * período está disponível era sempre recusado. Dizer que uma noite ocupada está livre segue barrado por
   * `text_calendar_collision`.
   */
  calendarAvailability: boolean;
  /**
   * M7.1 F1 (15/12/2026): a resposta oferece unidade devolvida pelo `query_portfolio` desta tentativa, conferida como
   * oferta N3 sem bloqueio de unidade. Opcional: ausente = `false` (chamadores antigos inalterados).
   */
  portfolioOfferVerified?: boolean;
  /** B2.4: resultado da verificação formal (`policy/stay-authorizations.ts`), nunca do modelo. */
  earlyCheckin: StayAuthorization;
  lateCheckout: StayAuthorization;
  /** Fontes inexistentes nesta fase: o tipo literal impede tratá-las como concedidas. */
  reservationChange: "no_authorization_source";
  serviceOrBenefit: "no_authorization_source";
  actionsExecuted: "none";
  resolution: "no_authorization_source";
}

/** Há noites livres e reserváveis no calendário consultado pelo sistema (pura). */
export function calendarShowsAvailability(cal: ConversationContext["guest"]["calendar"] | null | undefined): boolean {
  if (!cal || cal.status !== "available") return false;
  const edgeFree = (e: { freeHere?: boolean; alternatives?: readonly unknown[] | null } | null | undefined) =>
    !!e && (e.freeHere === true || (e.alternatives?.length ?? 0) > 0);
  return (
    cal.requested?.bookable === "sim" ||
    dateChangeShowsAvailability(cal.dateChange) ||
    (cal.nearestWindows?.length ?? 0) > 0 ||
    (cal.alternatives?.length ?? 0) > 0 ||
    edgeFree(cal.stayEdges?.before) ||
    edgeFree(cal.stayEdges?.after)
  );
}

export function deriveTurnAuthorizations(
  ctx: ConversationContext,
  dossiers: readonly SemanticDossierView[] | null,
  stay: StayAuthorizations | null = null,
): TurnAuthorizations {
  const verified = stay ?? unavailableStayAuthorizations();
  return {
    credentialRelease: ctx.credentialPolicy.decision === "allow" ? "allow" : "deny",
    availabilityConfirmedRefs: (dossiers ?? []).filter((d) => d.availability === "confirmed_available").map((d) => d.ref),
    calendarAvailability: calendarShowsAvailability(ctx.guest.calendar),
    earlyCheckin: verified.earlyCheckin,
    lateCheckout: verified.lateCheckout,
    reservationChange: "no_authorization_source",
    serviceOrBenefit: "no_authorization_source",
    actionsExecuted: "none",
    resolution: "no_authorization_source",
  };
}

/**
 * Regra de autorização por tipo de compromisso (exaustiva: o compilador exige todos os tipos).
 * `true` = o tipo está coberto por uma autorização real do sistema neste turno.
 */
export const COMMITMENT_AUTHORIZATION: Readonly<Record<CommitmentKind, (d: ModelDecision, a: TurnAuthorizations) => boolean>> = Object.freeze({
  // Repassar à equipe / retornar depois só existe pelo encaminhamento estruturado.
  team_relay: (d) => d.handoff.needed,
  information_followup: (d) => d.handoff.needed,
  // Credenciais: D9 permitiu E o modelo usou o caminho do marcador (o texto nunca contém valores).
  credential_release: (d, a) => a.credentialRelease === "allow" && d.credentialIntent === "would_deliver",
  // Disponibilidade: confirmada para o imóvel citado OU mostrada pelo calendário consultado pelo sistema.
  availability: (d, a) => a.calendarAvailability || a.portfolioOfferVerified === true || a.availabilityConfirmedRefs.some((ref) => d.groundedOn.some((id) => id.startsWith(`dos:${ref}:`))),
  // Exceções de horário: só com autorização FORMAL verificada (entrada antecipada não tem fonte).
  early_checkin: (_d, a) => a.earlyCheckin.status === "authorized",
  late_checkout: (_d, a) => a.lateCheckout.status === "authorized",
  // Sem fonte de autorização nesta fase.
  reservation_change: () => false,
  service_or_benefit: () => false,
  action_completed: () => false,
  resolution: () => false,
});

const MILESTONE_PHASES: Readonly<Record<HospitalityMilestoneKind, readonly StayPhase[]>> = Object.freeze({
  checkin_confirmed: ["pre_stay", "in_stay"],
  checkout_confirmed: ["in_stay", "post_checkout"],
});

const FORMAL_ROUTE_STRATEGIES = ["clarify", "guide"] as const;

/** Textos da decisão que podem carregar segredo (todos os campos de texto livre). */
function decisionTexts(d: ModelDecision): string[] {
  const sig = decisionSignals(d);
  return [
    replaceValueSlots(d.reply.replaceAll(CREDENTIAL_MARKER, " "), " "),
    d.handoff.question ?? "",
    ...d.commitments,
    ...d.missingInformation,
    ...d.capabilityNeeds.map((n) => n.reason),
    sig.speakerName ?? "",
  ].filter((t) => t.trim().length > 0);
}

/** `true` = algum texto não é `safe`; `null` = guard ausente/falho (fail-closed). */
function scanOutput(guard: OutputScanner | null, texts: string[]): boolean | null {
  if (!guard || typeof guard.scan !== "function") return null;
  try {
    for (const t of texts) {
      const r = guard.scan(t);
      if (!r || typeof r !== "object" || typeof r.text !== "string" || !Array.isArray(r.findings)) return null;
      if (r.status !== "safe" || r.text !== t || r.findings.length > 0) return true;
    }
    return false;
  } catch {
    return null;
  }
}

/**
 * M7.1 F1 (15/12/2026, caso Rogério/Studio 3) — a resposta oferece unidade devolvida pelo `query_portfolio` DESTA
 * tentativa, conferida pelo registro de unidades (N3, período compatível) e sem nenhum bloqueio de unidade no texto?
 * Devolve o teste por oração usado para a disponibilidade: só a oração que cita essa unidade (nome ou `/rooms/<id>`)
 * ganha fonte. `null` = sem prova do portfólio (comportamento anterior).
 */
export function portfolioOfferEvidence(
  check: UnitCheckResult | null,
  reg: TurnUnitRegistry | null | undefined,
): ((clause: string) => boolean) | null {
  if (!check || !reg || check.blocks.length > 0 || check.summary.portfolioOffers === 0) return null;
  const forms: string[] = [];
  for (const e of reg.entries) {
    if (e.primary || e.offerPeriods.length === 0 || !e.sources.some((x) => x.kind === "portfolio_tool")) continue;
    for (const n of e.names) {
      const f = normalizeUnitName(n);
      if (f) forms.push(` ${f} `);
    }
    if (e.roomsId) forms.push(` rooms ${e.roomsId} `);
  }
  if (forms.length === 0) return null;
  return (clause: string) => {
    const c = ` ${normalizeUnitName(clause)} `;
    return forms.some((f) => c.includes(f));
  };
}

/** M7.5.35: bloqueios que são só do marco; sozinhos, tiram o marco e a resposta é revalidada sem ele. */
const MILESTONE_SEMANTIC_BLOCKS: ReadonlySet<SemanticBlock> = new Set<SemanticBlock>([
  "milestone_without_stay",
  "milestone_phase_incompatible",
]);

export function onlyMilestoneSemanticBlocked(blocks: readonly SemanticBlock[]): boolean {
  return blocks.length > 0 && blocks.every((b) => MILESTONE_SEMANTIC_BLOCKS.has(b));
}

/** Datas da estadia da conversa no fuso do imóvel; sem fuso ou sem estadia, nenhuma. */
function stayDates(ctx: ConversationContext): { checkin: string | null; checkout: string | null } {
  const s = ctx.guest.stay;
  const at = (iso: string | null | undefined) => (iso && s?.timezone ? localDate(iso, s.timezone) : null);
  return { checkin: at(s?.checkInAt), checkout: at(s?.checkOutAt) };
}

export function validateSemantics(input: SemanticInput): SemanticReport {
  const { decision: d, context: ctx, dossiers } = input;
  const blocks: SemanticBlock[] = [];
  const add = (b: SemanticBlock) => {
    if (!blocks.includes(b)) blocks.push(b);
  };
  const sig = decisionSignals(d);
  const unitCheckEarly = input.units && d.reply.trim() ? checkUnitMentions(d.reply, input.units) : null;
  const portfolioClause = portfolioOfferEvidence(unitCheckEarly, input.units);
  const auth: TurnAuthorizations = {
    ...deriveTurnAuthorizations(ctx, dossiers, input.stayAuthorizations ?? null),
    ...(portfolioClause ? { portfolioOfferVerified: true } : {}),
  };
  const unauthorizedKinds: CommitmentKind[] = [];
  const own = input.humanOwnership;
  // Etapa 2.1B — leitura das unidades no texto (pura), feita uma vez aqui: os bloqueios entram no passo 6d e, desde a
  // M7.1 F1, a prova de oferta do portfólio também alimenta as regras de alternativa (3) e de disponibilidade (B2.5).

  // B2.5 — o TEXTO confrontado com a estrutura e com a evidência do sistema (fail-closed). A leitura é feita AQUI,
  // antes das regras, porque a condição 5 da reconciliação factual (Etapa 2.1A) precisa saber se há colisão com o
  // calendário ocupado antes de avaliar as alternativas; os bloqueios continuam sendo acrescentados no passo 6c, para
  // a ORDEM dos blocos no relatório não mudar.
  const text = checkReplyAgainstDecision(d, { ...(input.officialTimes ?? { officialCheckin: null, officialCheckout: null }), inquiry: ctx.guest.phase === "inquiry", hasStay: !!ctx.guest.stay && !newInquiryOf(ctx), pendingRequest: !ctx.guest.stay && ctx.guest.inquiry?.isPendingApproval === true, ...(!ctx.guest.stay && (ctx.guest.inquiry?.requestOutcome === "accepted" || ctx.guest.inquiry?.requestOutcome === "declined") ? { requestOutcome: ctx.guest.inquiry.requestOutcome } : {}), ...extensionHistoryOf(ctx), autonomousAccess: ctx.guest.access?.accessMethod === "autonomous" }, {
    credentialReleaseAllowed: auth.credentialRelease === "allow",
    earlyCheckinAuthorizedTime: auth.earlyCheckin.status === "authorized" ? auth.earlyCheckin.time : null,
    lateCheckoutAuthorizedTime: auth.lateCheckout.status === "authorized" ? auth.lateCheckout.time : null,
    humanOwnershipActive: !!own?.active || ctx.humanOwnership.openCaseCount > 0,
    calendarAvailability: auth.calendarAvailability,
    ...(portfolioClause ? { availabilityInClause: portfolioClause } : {}),
    ...(input.reservationRecheck ? { reservationChange: reservationChangeProof(ctx.guest.reservationAlteration, stayDates(ctx)) } : {}),
  });

  // M7.5.85: numa citação sem oferta basta o número comprovado. Com valor, disponibilidade ou acesso na mesma resposta,
  // vale a regra inteira, com o tipo e a prova de cada caso. Senha escrita à mão já foi recusada na conferência de forma.
  const numberProves =
    d.strategy !== "suggest_alternatives" &&
    d.credentialIntent === "none" &&
    !text.detectedKinds.some((k) => k === "availability" || k === "credential_release") &&
    !citesAmount(d.reply);
  const unitCheck =
    unitCheckEarly?.blocks.includes("text_unit_unverified") && numberProves
      ? checkUnitMentions(d.reply, input.units, { numberProves })
      : unitCheckEarly;

  // 1) Compromissos: tipo declarado e autorizado pelo sistema.
  const kinds = commitmentKindsOf(d);
  if (d.commitments.length > 0 && kinds === null) add("commitment_kinds_undeclared");
  for (const k of kinds ?? []) {
    if (!COMMITMENT_AUTHORIZATION[k](d, auth)) unauthorizedKinds.push(k);
  }
  if (unauthorizedKinds.length) add("unauthorized_commitment");

  // 2) Alteração contratual: nunca decidida na conversa; precisa de rota. Exceção (17/11/2026, caso Apê "mais uma
  // diária, não tem mesmo?"): com o calendário consultado pelo sistema, responder se há ou não noite livre é
  // INFORMAÇÃO verificada, não a alteração. Prometer ou dizer que alterou segue barrado pela leitura do texto.
  const calendarConsulted = ctx.guest.calendar?.status === "available";
  if (sig.formalChangeRequests.length > 0 && !d.handoff.needed && !calendarConsulted && !(FORMAL_ROUTE_STRATEGIES as readonly string[]).includes(d.strategy)) {
    add("formal_change_without_route");
  }

  // 3) Alternativas: só com candidatos autorizados e citados.
  if (d.strategy === "suggest_alternatives") {
    const candidates = (dossiers ?? []).filter((x) => x.role === "candidate");
    // A alternativa do portfólio vem do CALENDÁRIO (imóveis do anfitrião livres no período, consultados pelo sistema):
    // citar o fato do calendário que a traz também fundamenta (16/11/2026).
    const cal = (input.context as { guest?: { calendar?: unknown } }).guest?.calendar as
      | {
          status?: string;
          requested?: { bookable?: string } | null;
          alternatives?: readonly unknown[] | null;
          stayEdges?: { before?: { alternatives?: readonly unknown[] | null } | null; after?: { alternatives?: readonly unknown[] | null } | null } | null;
        }
      | null
      | undefined;
    const calendarHasAlternatives =
      cal?.status === "available" &&
      ((cal.alternatives?.length ?? 0) > 0 || (cal.stayEdges?.before?.alternatives?.length ?? 0) > 0 || (cal.stayEdges?.after?.alternatives?.length ?? 0) > 0);
    const groundedOnCalendar = calendarHasAlternatives && d.groundedOn.includes("ctx:calendario_ocupacao");
    // Etapa 2.1A (06/12/2026, caso Thiago): o calendário comprova que o imóvel PEDIDO está livre, não há nenhuma
    // alternativa no turno e o texto fala só dele ⇒ o rótulo `suggest_alternatives` é incoerência BENIGNA e a decisão
    // vale como resposta (`reconcileDecision(d, ctx)` faz a conversão do rótulo para quem tem o contexto do turno).
    // As seis condições estão em `canReconcileAvailabilityLabel`; qualquer uma que falhe mantém o bloqueio duro.
    const benignAvailabilityLabel = canReconcileAvailabilityLabel(
      d,
      { calendar: cal ?? null, candidateCount: candidates.length, units: input.units ?? null },
      { candidateRefs: candidates.map((c) => c.ref), calendarCollision: text.blocks.includes("text_calendar_collision") },
    );
    // M7.1 F1 (caso Rogério/Studio 3): a alternativa veio do `query_portfolio` desta tentativa e o texto a oferece com
    // período compatível (N3), sem nenhum bloqueio de unidade. É candidato tão fundamentado quanto o do calendário.
    const groundedOnPortfolioTool = portfolioClause !== null;
    if (groundedOnCalendar || benignAvailabilityLabel || groundedOnPortfolioTool) {
      // fundamentado pelo calendário, ou rótulo benigno com disponibilidade comprovada
    } else if (candidates.length === 0) add("alternatives_without_candidates");
    else if (!candidates.some((c) => d.groundedOn.some((id) => id.startsWith(`dos:${c.ref}:`)))) add("alternatives_not_grounded");
  }

  // 4) Marcos: estadia existente e fase compatível. Quem impede repetir a baixa é o card.
  const m = sig.hospitalityMilestone;
  if (m) {
    if (!ctx.guest.stay) add("milestone_without_stay");
    else if (!MILESTONE_PHASES[m.kind].includes(ctx.guest.phase)) add("milestone_phase_incompatible");
  }

  // 5) Emergência: nunca sem encaminhamento urgente.
  if (sig.intents.includes("emergency") && (!d.handoff.needed || d.handoff.urgency !== "high")) add("emergency_without_escalation");

  // 6) B2.4 — não interferência por ASSUNTO (nunca bloqueio da conversa inteira).
  //    Mensagem com vários assuntos: regra CONSERVADORA (uma relação por turno; `caseAssessments`
  //    depende de aprovação específica) — compromisso com relação `related` é barrado mesmo que
  //    se refira a outro assunto; o atendimento informativo independente continua.
  if (own && own.active) {
    // Mesmo assunto sob responsabilidade humana: nada de segunda ação paralela (novo encaminhamento),
    // salvo emergência ou mudança relevante de prioridade (urgência alta acima da registrada).
    const escalation = sig.intents.includes("emergency") || (d.handoff.urgency === "high" && own.urgency !== "high");
    if (d.caseRelation === "related" && d.handoff.needed && !escalation && input.teamTopic?.state !== "ack" && input.teamTopic?.state !== "waiting" && !input.teamTopic?.withdrawn)
      add("protected_topic_second_action");
    // Assunto ambíguo: não assumir que é independente — nenhum compromisso até esclarecer.
    if (d.caseRelation === "ambiguous" && d.commitments.length > 0) add("ambiguous_topic_commitment");
  }

  // 6b) B2.5 — horário prometido: comparado DETERMINISTICAMENTE com a autorização formal do domínio.
  //     Saída tardia: R6 + G.2 (mesma data, horário ≤ teto autorizado, fuso IANA do imóvel). Entrada antecipada: decisão da
  //     equipe (M7.5.54), com o horário autorizado como PISO.
  if (d.promisedTimes) {
    const tz = ctx.guest.property.timezone;
    for (const p of d.promisedTimes) {
      // B3.2 — G.2: o horário autorizado é TETO (`oficial < solicitado ≤ autorizado`), comparado como
      // instante no fuso do imóvel; na entrada, é o mais cedo que ela pode dizer.
      const authz = p.kind === "late_checkout" ? auth.lateCheckout : auth.earlyCheckin;
      const asked = {
        requested: { date: p.date, time: p.time, timezone: p.timezone },
        authorization: authz,
        turn: { reservationId: ctx.guest.stay?.reservationId ?? null, propertyId: ctx.guest.property.id },
        propertyTimezone: tz,
      };
      const g2 =
        p.kind === "late_checkout"
          ? checkRequestedLateCheckout({ ...asked, officialCheckoutAt: ctx.guest.stay?.checkOutAt ?? null })
          : checkRequestedEarlyCheckin({ ...asked, officialCheckinAt: ctx.guest.stay?.checkInAt ?? null });
      if (g2.status !== "within_authorized") add("invalid_commitment_time");
    }
    for (const k of ["late_checkout", "early_checkin"] as const) {
      if ((kinds ?? []).includes(k) && !d.promisedTimes.some((p) => p.kind === k)) add("promised_time_missing");
    }
  }

  // 6c) B2.5 — os bloqueios da leitura do texto (computada no início, ver comentário lá).
  for (const b of text.blocks) add(b);
  // M7.5.62: várias credenciais de acesso liberadas e a frase não diz qual é. Uma releitura; nunca segura a entrega.
  if (!ctx.guest.credentialCatalog && accessUnnamed(d.reply, ctx.guest.access?.releasedLabels)) add("text_credential_unnamed");
  // M7.5.95: a entrega é de algo que o cadastro não tem. Uma releitura com esse fato, antes de a saída descartar tudo.
  if (!ctx.guest.credentialCatalog && credentialNotRegistered(d.reply, ctx.guest.access?.releasedLabels)) add("text_credential_not_registered");

  // 6d) Etapa 2.1B (Fase 1) — unidades no texto contra o registro do turno, para QUALQUER estratégia com texto. Só
  //     com registro presente (montado pela cadeia, sem leitura de banco aqui). Nunca limita raciocínio: unidade
  //     comprovada (N1–N3) ou só mencionada no histórico (N4, sem oferta) passa.
  let units: UnitCheckSummary | null = null;
  let unitRejected: string[] = [];
  if (unitCheck) {
    const u = unitCheck;
    units = u.summary;
    unitRejected = u.rejected;
    for (const b of u.blocks) add(b);
  }
  // M7.5.60: nome próprio lido como acomodação é suspeita, que a IA relê. Com oferta de hospedagem na resposta
  // (alternativa declarada ou disponibilidade afirmada), "reservar o X" volta a exigir prova.
  const lodgingOffer = d.strategy === "suggest_alternatives" || text.detectedKinds.includes("availability");
  const named = unitCheck?.suspects ?? [];
  const unitSuspicions: Suspicion[] =
    named.some((x) => x.offer) && lodgingOffer
      ? []
      : named.map((x) => ({ block: "text_unit_unverified", object: "acomodacao", facts: [x.form], replyFacts: [x.form] }));
  const wordOnly = [...text.wordOnly, ...(unitSuspicions.length ? (["text_unit_unverified"] as const) : [])];
  const suspicions = [...text.suspicions, ...unitSuspicions];
  // Promessa no texto de tipo não autorizado também é compromisso não autorizado.
  for (const k of text.undeclaredKinds) if (!COMMITMENT_AUTHORIZATION[k](d, auth) && !unauthorizedKinds.includes(k)) unauthorizedKinds.push(k);

  // 7) Saída sensível: todo texto da decisão pelo guard (fail-closed).
  const sensitive = scanOutput(input.guard, decisionTexts(d));
  if (sensitive === null) add("output_guard_failed");
  else if (sensitive) add("output_sensitive_content");

  return {
    verdict: blocks.length ? "block" : "pass",
    blocks,
    unauthorizedKinds,
    text: { detectedKinds: text.detectedKinds, undeclaredKinds: text.undeclaredKinds, language: text.language, ...(text.unprovenDone ? { unprovenDone: text.unprovenDone } : {}), ...(text.usedReservationChange ? { usedReservationChange: true as const } : {}), ...(wordOnly.length ? { wordOnly, suspicions } : {}) },
    // sem registro a forma do relatório é a de antes (compatibilidade com chamadas diretas)
    ...(input.units ? { units, unitRejected } : {}),
  };
}

/**
 * Nova consulta de quem já se hospedou (26/11/2026, caso Izabela): convidar a reservar as datas NOVAS é o esperado,
 * não convite a "reservar o que já tem" (a reserva antiga acabou ou foi cancelada).
 */
function newInquiryOf(ctx: { guest: { calendar?: unknown } }): boolean {
  const cal = ctx.guest.calendar as { status?: string; newInquiry?: boolean } | null | undefined;
  return !!cal && cal.status === "available" && cal.newInquiry === true;
}

/**
 * Extensão sem repetição (01/12/2026, GOVERNANCE.md Pilar 3.3): a conta (IA anterior ou equipe) já sugeriu estender
 * a estadia nesta conversa? E o turno atual do hóspede (mensagens dele depois da última de outro falante) pede, ele
 * mesmo, para ficar mais? Pura; histórico indisponível ⇒ nada a afirmar (sem bloqueio).
 */
export function extensionHistoryOf(ctx: Pick<ConversationContext, "history">): { extensionAlreadySuggested: boolean; guestAsksExtension: boolean } {
  if (ctx.history.status !== "available") return { extensionAlreadySuggested: false, guestAsksExtension: false };
  const msgs = ctx.history.messages;
  let i = msgs.length;
  while (i > 0 && msgs[i - 1]!.speaker === "guest") i -= 1;
  const batch = msgs.slice(i);
  const earlier = msgs.slice(0, i);
  return {
    extensionAlreadySuggested: earlier.some((m) => (m.speaker === "previous_ai" || m.speaker === "team") && suggestsStayExtension(m.text)),
    guestAsksExtension: batch.some((m) => asksToExtendStay(m.text)),
  };
}

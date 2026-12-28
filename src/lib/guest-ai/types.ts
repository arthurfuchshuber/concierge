/**
 * Contratos do núcleo do ConciergeIA Guest (F0 + F1).
 *
 * Nada aqui acessa banco, rede, relógio ou LLM. Ver `AGENTS.md` desta pasta.
 */

/** Canal de entrada da mensagem do hóspede. Validado no backend contra a conversa e a mensagem. */
export type GuestSurface = "guide_chat" | "whatsapp" | "airbnb";
export const GUEST_SURFACES: readonly GuestSurface[] = ["guide_chat", "whatsapp", "airbnb"];

/** Audiências do Dossiê (ver `lib/playbook-catalog.ts`): P = Público, G = Reserva Ativa, I = Equipe Interna. */
export type GuestAudience = "P" | "G" | "I";

/**
 * Fase da hospedagem, SEMPRE derivada no servidor a partir de dados confiáveis.
 * Refinamento do tipo do documento: `no_show` existe no banco como estado real
 * (`guest_arrival_status.status = 'no_show'`), então ganhou fase própria.
 */
export type StayPhase =
  | "inquiry"
  | "pre_stay"
  | "in_stay"
  | "post_checkout"
  | "cancelled"
  | "no_show"
  | "unknown";

/**
 * Turno validado no backend (conversa, mensagem, associação, canal, imóvel e conta).
 * Só `data/scope.server.ts` emite; o registro de confiança (`trust.ts`) recusa forjados.
 */
export interface ValidatedTurn {
  readonly surface: GuestSurface;
  readonly conversationId: string;
  readonly messageId: string;
  readonly propertyId: string;
  /** Conta/proprietário dono do imóvel (`properties.owner_id`). */
  readonly tenantId: string;
  /** `property_chat_conversations.guest_session_id`: identificador opaco do interlocutor. */
  readonly guestSessionId: string;
  readonly conversationStatus: string | null;
  /** Vínculo declarado na conversa (`reservation_id`). Ainda NÃO provado: ver `fetchReservationState`. */
  readonly reservationId: string | null;
  /** `property_chat_conversations.guest_name`: nome da conversa (cadastro). Tratamento cordial; NÃO prova identidade. */
  readonly guestName: string | null;
  readonly messageCreatedAt: string | null;
}

// ─────────────────────────── D9 — política de credenciais ───────────────────────────

export type AccessPolicyDecision = "allow" | "deny";

export type AccessPolicyReason =
  | "reservation_invalid"
  | "reservation_cancelled"
  | "no_show"
  | "checkout_confirmed"
  | "checkout_expired"
  | "within_release_window"
  | "manual_release"
  | "outside_release_window"
  | "missing_checkin_time"
  | "missing_timezone"
  | "invalid_operational_state";

export interface AccessPolicyResult {
  decision: AccessPolicyDecision;
  allowed: boolean;
  reason: AccessPolicyReason;
  /** Instante da avaliação (o `now` recebido por parâmetro, nunca o relógio do sistema). */
  evaluatedAt: string;
  /** Diagnóstico sem segredo: início da janela de liberação (ISO), quando calculável. */
  releaseAt?: string;
  /** Diagnóstico sem segredo: corte efetivo de checkout (ISO), quando calculável. */
  closeAt?: string;
}

/**
 * Entrada da política D9. Diferença deliberada em relação ao esboço do
 * documento: o modelo real guarda DATA (`checkin_date`) e HORÁRIO (`checkin_time`)
 * separados, no fuso do imóvel. A função deriva os instantes absolutos aqui
 * dentro (pura), em vez de aceitar instantes já prontos de quem chama.
 */
export interface CredentialPolicyInput {
  reservation: {
    exists: boolean;
    status: string | null;
    noShow: boolean;
    /** YYYY-MM-DD (data local do imóvel). */
    checkInDate: string | null;
    /** YYYY-MM-DD (data local do imóvel). */
    checkOutDate: string | null;
    /** Checkout confirmado no sistema (cartão de saída concluído). */
    checkoutConfirmed: boolean;
    /** Quando o checkout foi confirmado, se registrado. */
    confirmedCheckoutAt: string | null;
  };
  property: {
    /** Identificador IANA (ex.: America/Sao_Paulo). `null` = não comprovado → nega. */
    timezone: string | null;
    /** HH:MM oficial de check-in do imóvel. */
    checkInTime: string | null;
    /** HH:MM oficial de check-out do imóvel. */
    officialCheckOutTime: string | null;
  };
  /** Cartão operacional de check-in. `released` = liberado MANUALMENTE pela equipe (registro confiável). */
  checkinCard: { released: boolean; noShow: boolean } | null;
  /**
   * R6: autorização FORMAL de late checkout (guest_arrival_status.late_checkout_time/_approved_at/_by,
   * gravada só pelo gatilho do banco). Prazo efetivo = esta ?? checkout oficial. Nunca supera vetos.
   */
  authorizedLateCheckout?: { date: string; time: string } | null;
  /** Instante atual (ISO 8601 com Z ou offset). Nunca lido do relógio dentro da política. */
  now: string;
}

// ─────────────────────────── Policy Engine — resultados ───────────────────────────

export type PolicyOutcome<T = void> =
  | { kind: "allowed"; value: T }
  | { kind: "denied"; reason: string }
  | { kind: "needs_human_authorization"; reason: string }
  | { kind: "insufficient_context"; reason: string }
  | { kind: "inconsistent_context"; reason: string };

export type CaseRelation = "related" | "independent" | "ambiguous" | "new";

export interface OpenCase {
  id: string;
  /** De onde veio o chamado: status da conversa, ou chamado de ocorrência aberto pela IA (`guest_ai_incidents`). */
  source: "conversation_status" | "incident" | "decision" | "problem";
  /** Assunto do chamado, quando conhecido. `null` = desconhecido. */
  topic: string | null;
  status: string;
  /** Só em chamados de ocorrência. */
  severity?: "normal" | "grave";
  /** M7.5.24: uma pessoa da equipe está cuidando deste assunto (ausente = não comprovado). */
  teamOwned?: boolean;
  /** Tipo da decisão humana que originou o caso. */
  decisionKind?: string;
  /** A frase curta "a equipe dá o retorno" já foi usada depois da última fala da equipe. */
  ackUsed?: boolean;
  /**
   * M7.5.70: a IA levou um problema à equipe e o hóspede recebeu esse aviso logo antes da mensagem que abriu este caso. O
   * fato prova o aviso, não que o assunto seja o mesmo: isso quem conclui é a IA.
   */
  relayedBefore?: boolean;
  /** Mensagens do hóspede que originaram o caso: nunca saem do prompt para caber no teto (M7.5.24 · etapa 2). */
  originMessageIds?: readonly string[];
}

// ─────────────────────────── Contexto do hóspede ───────────────────────────

export interface ListingFacts {
  name: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  shortDescription: string | null;
  /** Rua e número: só presente quando a audiência `G` foi concedida. */
  address: string | null;
  /**
   * Conhecimento integral de `property_listing_raw_data.normalized` (ver `data/listing-normalized.ts`):
   * todos os fatos (inclusive `identificacao`, com o prefixo interno isolado), reviews públicos e a
   * página pública processada. Fora: "Private feedback" dos reviews e `cohosts` (repasse interno).
   */
  normalized: {
    facts: Array<{ key: string; title: string; content: string }>;
    houseRules: unknown;
    checkoutTime: string | null;
    checkinWindow: { start: string | null; end: string | null } | null;
    cancellationPolicyLabel: string | null;
    cancellationPolicyDefault: unknown;
    instantBookingEnabled: boolean | null;
    instantBookingCategory: string | null;
    publicListing: Record<string, unknown> | null;
    publicCheckedAt: string | null;
    reviews: Array<{ score: number | null; receivedAt: string | null; text: string; hostReply: string | null }>;
  } | null;
  syncedAt: string | null;
}

export interface DossierItem {
  /** `f:<campo>` · `faq:<id>` · `custom:<id>` — mesmo id estável do Playbook. */
  id: string;
  label: string;
  value: string;
  audience: GuestAudience;
  /** Nota do anfitrião da linha; herda a audiência da linha. */
  note: string | null;
}

export interface DossierKnowledge {
  items: DossierItem[];
  manuals: Array<{ title: string; body: string }>;
  /** Quantas linhas existiam e foram retidas por política (sem revelar quais). */
  withheldByPolicy: number;
}

export interface GuestCredentials {
  lockCode?: string | null;
  gateCode?: string | null;
  pinCode?: string | null;
  wifiPassword?: string | null;
  accessInstructions?: string | null;
  /** Rótulos do cadastro ("Cadeado Cofre"): o campo do portão costuma guardar a senha do cofre (M7.5.62). */
  lockLabel?: string | null;
  gateLabel?: string | null;
  /** Credenciais personalizadas do Dossiê (`custom:cred:*`, 02/12/2026): rótulo + valor, entregues só pela D9. */
  extras?: Array<{ label: string; value: string; /** identidade estável do registro (field_key); ausente = o rótulo */ key?: string }>;
}

/**
 * CONSULTA do Airbnb (15/11/2026, caso Lauriete): o evento `inquiry` da Channex traz período, hóspedes e valor
 * (`channex_raw_records`, entity_type `webhook:inquiry`). Só existe em conversa SEM reserva vinculada.
 */
export interface InquiryDetails {
  /** YYYY-MM-DD */
  checkinDate: string;
  checkoutDate: string;
  nights: number | null;
  guests: number | null;
  adults: number | null;
  children: number | null;
  infants: number | null;
  pets: number | null;
  /** Repasse ao ANFITRIÃO informado pela Channex (`payout_amount`): NÃO é o preço final que o hóspede paga. */
  payoutAmount: number | null;
  currency: string | null;
  /** Estado da consulta na Channex (ex.: active). */
  status: string | null;
  /** Quando o evento chegou ao sistema (ISO). */
  receivedAt: string | null;
  /**
   * Origem (04/12/2026, caso Marcelo): `inquiry` = consulta; `reservation_request` = PEDIDO de reserva já enviado
   * pelo hóspede (Request to Book), aguardando o anfitrião aceitar. Ausente = consulta (compatível).
   */
  kind?: "inquiry" | "reservation_request";
  /** Código preliminar do pedido (ex.: HMTESTE012). Não é reserva confirmada. */
  confirmationCode?: string | null;
  /** Pedido enviado e ainda sem decisão do anfitrião: proibido mandar reservar e proibido dizer que está confirmado. */
  isPendingApproval?: boolean;
  /**
   * Desfecho do pedido (04/12/2026): a Channex manda `accepted_reservation`/`declined_reservation` (sem a conversa, só
   * com o código) minutos antes de a reserva chegar e se vincular. `accepted` = reserva confirmada (não mandar
   * reservar); `declined` = recusado ou expirado (nunca dizer que está confirmada).
   */
  requestOutcome?: "pending" | "accepted" | "declined";
}

export interface GuestContext {
  version: 1;
  interlocutor: {
    /** Identificador opaco da sessão do hóspede na conversa (não existe tabela de hóspedes). */
    guestId: string;
    conversationId: string;
    messageId: string;
    surface: GuestSurface;
    /** Nome da conversa (cadastro), texto livre: só passa ao modelo pela varredura de segredos. Não prova identidade. */
    guestName: string | null;
  };
  property: {
    id: string;
    tenantId: string;
    name: string | null;
    timezone: string | null;
    listingFacts: ListingFacts | null;
    /** Outras unidades da conta no mesmo endereço (03/12/2026, caso Murilo); `null` = nenhuma ou leitura falhou. */
    complex?: import("@/lib/guest-ai/property-complex").PropertyComplex | null;
    /** O que as outras unidades do mesmo endereço declaram e esta não (M7.5.51); `null` = nada, ou leitura falhou. */
    samePlace?: import("@/lib/guest-ai/same-place").SamePlace | null;
  };
  /** Fase calculada pelo servidor. `inquiry` quando não há reserva vinculada. */
  phase: StayPhase;
  /** "Agora" no fuso do imóvel, pelo relógio do turno (17/11/2026). Ausente/`null` = sem fuso comprovado. */
  now?: { localDate: string; localTime: string; weekday: string } | null;
  /** Dados da consulta do Airbnb (período, hóspedes, valor); `null` quando não há ou não foi possível ler. */
  inquiry?: InquiryDetails | null;
  /** A leitura terminou e não há evento de consulta nem de pedido. Falha de leitura NÃO marca: `inquiry` nulo sozinho não prova ausência. */
  inquiryAbsent?: true;
  /** Ocorrências registradas na estadia (qualquer estado, mesmo resolvidas); `null`/ausente = não lido ou sem reserva. */
  stayIncidents?: { registered: number } | null;
  /** M7.5.36: fatos internos do imóvel (última limpeza com baixa, outra estadia depois); `null`/ausente = sem fato (nunca "não houve"). */
  careFacts?: { lastCleaningDay: string; otherConfirmedReservationAfter: boolean } | null;
  /** M7.5.54: situação do imóvel, da véspera da entrada até a saída; `null`/ausente = fora dessa janela. */
  propertyLiveState?: import("@/lib/property-live-state").PropertyLiveState | null;
  stay: {
    reservationId: string;
    phase: StayPhase;
    status: string | null;
    checkInAt: string | null;
    checkOutAt: string | null;
    timezone: string | null;
    /**
     * Prazo de cancelamento SEM CUSTO desta reserva, calculado pelo sistema (playbook de cancelamento,
     * 10/11/2026). `unknown` = modalidade não comprovada (nunca presumir).
     */
    freeCancellation?: { status: "open" | "closed" | "unknown"; until: string | null; policyLabel: string | null };
    /** Ocupação da reserva (adultos, crianças, bebês). Ausente/`null` = não informada (não presumir). */
    guests?: { adults: number; children: number; infants: number; pets?: number | null } | null;
    /**
     * Minutos desde que a reserva foi gravada, pelo relógio do turno, só nas primeiras 3 h (17/11/2026, caso Simone:
     * mensagem escrita no ato da reserva). Ausente/`null` = reserva antiga ou momento desconhecido.
     */
    bookedMinutesAgo?: number | null;
    /** A entrada do hóspede já está registrada no cartão de check-in? `null`/ausente = não se aplica nesta fase. */
    entryRecorded?: boolean | null;
    /** Canal, titular, idioma, noites e data da reserva (23/11/2026). */
    details?: import("@/lib/guest-ai/data/cancellation-terms.server").CancellationTerms["details"];
    /** Cards de entrada/saída da reserva: status e previsões (23/11/2026). */
    cards?: import("@/lib/guest-ai/data/cancellation-terms.server").CancellationTerms["cards"];
    /** Manutenções e ocorrências recentes do imóvel: só conhecimento interno da IA (23/11/2026). */
    internalOps?: import("@/lib/guest-ai/data/cancellation-terms.server").CancellationTerms["internalOps"];
  } | null;
  /**
   * Ocupação do calendário do imóvel (reservas confirmadas de outros hóspedes e bloqueios manuais), só datas,
   * sem PII (11/11/2026, caso Gleison). Ausente/`unavailable` ⇒ a IA não presume disponibilidade.
   */
  calendar?: import("@/lib/guest-ai/calendar-occupancy").CalendarFact;
  /**
   * M7.5.7.1 (17/12/2026): outras reservas confirmadas do MESMO hóspede (mesma conta, origem e id no canal): só a
   * anterior imediata, a próxima e as sobreposições. Ausente/`null` = não se aplica; `unavailable` = leitura falhou
   * (nunca "não há outra reserva"). Contexto, não autoridade: a IA atende só a reserva da conversa e a D9 não muda.
   */
  otherReservations?: import("@/lib/guest-ai/reservation-relation").GuestReservationLinks | null;
  /**
   * M7.5.7.2 A4 (17/12/2026): estado do pedido de alteração feito na plataforma para ESTA reserva (só pelo id da
   * reserva na plataforma). Ausente = não se aplica; `unavailable` = leitura falhou (nunca "nenhum pedido").
   * Contexto: não autoriza nem diz que alterar é possível (Pilar 4.5).
   */
  reservationAlteration?: import("@/lib/guest-ai/reservation-alteration").ReservationAlteration | null;
  /**
   * M7.6.4-F1: valores comerciais AUTORIZADOS pelo código (taxas), só com a chave GUEST_AI_MONETARY ligada. Ausente = chave
   * desligada (nada muda). Presente com `authorized: []` = a leitura rodou e não há valor autorizado (ou falhou): o
   * validador recebe lista vazia e bloqueia qualquer valor. Os objetos NÃO podem ser clonados (a prova é a identidade).
   */
  monetary?: import("@/lib/guest-ai/data/fee-facts.server").FeeAuthorization;
  /** UX-8 v2: catálogo de credenciais (só tipos e rótulos, sem valores), só com GUEST_AI_CREDENTIAL_DECISION ligada. */
  credentialCatalog?: import("@/lib/guest-ai/credential-catalog").CredentialCatalog;
  /** UX-7: seções que o guia do imóvel mostra. Só no chat do guia e com GUEST_AI_GUIDE_SECTIONS ligada. */
  guideSections?: import("@/lib/guest-ai/guide-sections").GuideSectionKey[];
  /** M7.1-CREDS-04 (etapa B): só na retomada. Tipos que faltavam quando o hóspede pediu e agora existem. */
  credentialsReturned?: readonly string[];
  /** M7.5.97: a IA volta a uma consulta parada; a pessoa não escreveu agora. Horas desde a nossa última fala. */
  inquiryFollowUp?: { hoursSince: number };
  /** M7.5.94: só na volta por pergunta que a equipe deixou sem resposta. */
  forgottenQuestion?: true;
  audiences: GuestAudience[];
  access: {
    credentialsAllowed: boolean;
    policyResult: AccessPolicyResult;
    /**
     * Como se entra no imóvel (M7.5.2, 17/12/2026): anúncio oficial × credencial cadastrada, lidos à parte
     * (`resolveAccessMethod`). `autonomous_unconfigured` = entrada autônoma sem código cadastrado; `in_person` só pelo
     * anúncio (`host_checkin`); `unknown`/ausente = não comprovado. Só a modalidade, nunca valor.
     */
    /** M7.5.62: instrução cadastrada de porta e portão, já sem senha; só com a credencial liberada agora. */
    entryInstruction?: { text: string; partial: boolean } | { unavailable: "withheld" | "read_failed" } | null;
    /** Nomes das credenciais liberadas neste turno (NUNCA valores), para a IA dizer o que cada uma abre. */
    releasedLabels?: { access: string[]; others: string[]; names?: { lock?: string; gate?: string }; /** há credencial cadastrada cujo nome não pôde vir: a lista não prova ausência */ incomplete?: true };
    accessMethod?: "autonomous" | "autonomous_unconfigured" | "in_person" | "unknown";
    /** M7.5.2: detalhe (configuração do código, origem, conflito oficial × cadastro). Só modalidade, nunca valor. */
    accessDetail?: import("@/lib/guest-ai/data/credentials.server").AccessMethodResolution;
  };
  /** `null` quando não há autorização positiva e atualizada. Nunca contém chaves de senha quando nulo. */
  credentials: GuestCredentials | null;
  openCases: OpenCase[];
  /** M7.5.24: a leitura de "quem está com cada assunto" falhou (≠ não haver caso). Só telemetria. */
  teamContextUnavailable?: true;
  uncertainties: string[];
  conflicts: string[];
}

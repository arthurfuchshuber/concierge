/**
 * M7.5.7 · subtema 2 · A4 (DATE-CHANGE-GOVERNANCE, 17/12/2026) — estado do PEDIDO DE ALTERAÇÃO feito na plataforma
 * para a reserva da conversa (código PURO: nada de banco, rede ou relógio).
 *
 * Contrato aprovado pelo GPT (parecer do diagnóstico A4, 17/12):
 *  - vínculo SÓ por `bms.booking_id` = `external_uid` da reserva da conversa (nunca hóspede, nome ou imóvel);
 *  - vale só o pedido MAIS RECENTE (first_seen_at; empate desfeito pelo id do evento, determinístico); pedidos nunca
 *    se misturam; o mesmo evento reprocessado conta uma vez (id);
 *  - `alteracao_aplicada` exige as DUAS provas: revisão da MESMA reserva depois do pedido escolhido E datas atuais
 *    iguais às propostas; uma prova sozinha ⇒ `estado_indeterminado` (nunca aplicada, nunca recusada);
 *  - sem revisão e com datas diferentes: estadia não encerrada ⇒ `pedido_na_plataforma`; encerrada (saída oficial,
 *    fuso do imóvel) ⇒ `estado_indeterminado`; término não comprovado ⇒ `estado_indeterminado`;
 *  - reserva cancelada ⇒ `estado_indeterminado` com motivo `reserva_cancelada` (prevalece);
 *  - NÃO existe estado "recusada": não há fonte explícita de recusa;
 *  - a ocupação proposta nunca é apresentada como atual, salvo quando a da própria reserva já é igual a ela (M7.5.85);
 *  - falha de leitura ⇒ `indisponivel` (o carregador devolve), nunca `nenhum_pedido`.
 * O fato é CONTEXTO: em regra não autoriza, não promete e não diz que a alteração é possível (Pilar 4.5 continua valendo
 * e só o anfitrião decide). ÚNICA exceção (A4-R1, decisão do titular em 17/12/2026): `pedido_na_plataforma` com
 * iniciador `host` é proposta formal da casa, autorização prévia e específica SÓ para as datas propostas; o próximo
 * passo é o aceite do hóspede no aplicativo, e isso não prova que a reserva mudou (isso é `alteracao_aplicada`).
 */

export const ALTERATION_STATES = [
  "nenhum_pedido",
  "pedido_na_plataforma",
  "alteracao_aplicada",
  "estado_indeterminado",
] as const;
export type AlterationState = (typeof ALTERATION_STATES)[number];

export type AlterationIndeterminateReason =
  | "reserva_cancelada"
  | "revisao_com_datas_diferentes"
  | "datas_iguais_sem_revisao"
  | "estadia_encerrada_sem_desfecho"
  | "termino_nao_comprovado"
  | "pedido_com_dados_invalidos";

/**
 * A4-R1 (17/12/2026): quem iniciou o pedido na plataforma, lido SÓ de `initiated_by` do registro (nunca do texto da
 * conversa nem do remetente). Ausente, nulo, vazio ou estranho = `unknown`.
 */
export type AlterationInitiator = "host" | "guest" | "unknown";

/** Reserva da conversa (datas atuais, saída exclusiva). */
export interface AlterationReservation {
  bookingId: string;
  checkin: string;
  checkout: string;
  cancelled: boolean;
  /** Hóspedes atuais da reserva; ausente = não lidos. */
  occupancy?: { adults: number; children: number; infants: number } | null;
}

/** Pedido de alteração recebido (projeção mínima do evento; nunca o `bms` inteiro). */
export interface AlterationRequestEvent {
  eventId: string;
  seenAt: string;
  bookingId: string | null;
  arrival: string | null;
  departure: string | null;
  adults: number | null;
  children: number | null;
  infants: number | null;
  initiatedBy: AlterationInitiator;
}

/** Revisão de reserva recebida (só a marca: de qual reserva e quando). */
export interface BookingRevisionStamp {
  bookingId: string | null;
  seenAt: string;
}

export type ReservationAlteration =
  | { status: "unavailable" }
  | {
      status: "available";
      state: AlterationState;
      reason?: AlterationIndeterminateReason;
      /** Pedido considerado (o mais recente); ausente em `nenhum_pedido`. */
      request?: {
        seenAt: string;
        initiatedBy: AlterationInitiator;
        proposedCheckin: string;
        proposedCheckout: string;
        proposedOccupancy: {
          adults: number | null;
          children: number | null;
          infants: number | null;
        };
      };
      /** M7.5.85: em `alteracao_aplicada`, os hóspedes atuais da reserva são os do pedido. */
      occupancyApplied?: true;
    };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Data gregoriana estrita: a data montada tem de devolver o MESMO ano, mês e dia (sem normalizar 31/02 em março). */
export const validDate = (s: unknown): s is string => {
  if (typeof s !== "string" || !ISO.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};
const instant = (s: unknown): number | null => {
  if (typeof s !== "string" || !s) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
};

/**
 * Deriva o estado. `stayEnded`: `true` = a saída oficial já passou (fuso do imóvel); `false` = não passou;
 * `null` = não comprovado.
 */
export function deriveAlterationState(
  reservation: AlterationReservation,
  requests: readonly AlterationRequestEvent[],
  revisions: readonly BookingRevisionStamp[],
  stayEnded: boolean | null,
): ReservationAlteration {
  const bid = typeof reservation.bookingId === "string" ? reservation.bookingId.trim() : "";
  if (!bid) return { status: "unavailable" };

  // eventos VINCULADOS a esta reserva (mesmo booking_id); o mesmo evento conta uma vez. Evento de outra reserva ou
  // sem booking_id não é associado (fica fora). Evento vinculado com dado essencial inválido (id, instante, datas) NÃO
  // some: ausência de dado válido não é ausência de pedido (parecer do GPT, rodada 2).
  const seen = new Set<string>();
  const linked: AlterationRequestEvent[] = [];
  for (const r of requests) {
    if (!r || r.bookingId !== bid) continue;
    const id = typeof r.eventId === "string" ? r.eventId : "";
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    linked.push(r);
  }
  const usable = (r: AlterationRequestEvent) =>
    typeof r.eventId === "string" &&
    !!r.eventId &&
    instant(r.seenAt) !== null &&
    validDate(r.arrival) &&
    validDate(r.departure) &&
    r.departure > r.arrival;
  // o mais recente só é conhecido se todos os vinculados têm id e instante válidos
  const ordered = linked.every(
    (r) => typeof r.eventId === "string" && !!r.eventId && instant(r.seenAt) !== null,
  );
  const newest =
    ordered && linked.length
      ? latest(linked.map((r) => ({ ...r, t: instant(r.seenAt) as number })))
      : null;
  const mine =
    newest && usable(newest)
      ? [{ ...newest, arrival: newest.arrival as string, departure: newest.departure as string }]
      : [];
  const invalidRequest = linked.length > 0 && mine.length === 0;

  // reserva cancelada prevalece, inclusive sobre datas inválidas da própria reserva
  if (reservation.cancelled) {
    return {
      status: "available",
      state: "estado_indeterminado",
      reason: "reserva_cancelada",
      ...(mine.length ? { request: view(mine[0]!) } : {}),
    };
  }
  if (
    !validDate(reservation.checkin) ||
    !validDate(reservation.checkout) ||
    reservation.checkout <= reservation.checkin
  ) {
    return { status: "unavailable" };
  }
  if (linked.length === 0) return { status: "available", state: "nenhum_pedido" };
  if (invalidRequest)
    return {
      status: "available",
      state: "estado_indeterminado",
      reason: "pedido_com_dados_invalidos",
    };

  const req = latest(mine);
  const revisionAfter = revisions.some((v) => {
    if (!v || v.bookingId !== bid) return false;
    const t = instant(v.seenAt);
    return t !== null && t > req.t;
  });
  const datesEqual = reservation.checkin === req.arrival && reservation.checkout === req.departure;
  const request = view(req);

  const o = reservation.occupancy;
  const sameGuests =
    !!o && req.adults === o.adults && (req.children ?? 0) === o.children && (req.infants ?? 0) === o.infants;
  if (revisionAfter && datesEqual)
    return {
      status: "available",
      state: "alteracao_aplicada",
      request,
      ...(sameGuests ? { occupancyApplied: true as const } : {}),
    };
  if (revisionAfter)
    return {
      status: "available",
      state: "estado_indeterminado",
      reason: "revisao_com_datas_diferentes",
      request,
    };
  if (datesEqual)
    return {
      status: "available",
      state: "estado_indeterminado",
      reason: "datas_iguais_sem_revisao",
      request,
    };
  if (stayEnded === false) return { status: "available", state: "pedido_na_plataforma", request };
  if (stayEnded === true)
    return {
      status: "available",
      state: "estado_indeterminado",
      reason: "estadia_encerrada_sem_desfecho",
      request,
    };
  return {
    status: "available",
    state: "estado_indeterminado",
    reason: "termino_nao_comprovado",
    request,
  };
}

/** Mais recente por instante; empate ⇒ maior id do evento (ordem de texto, determinística). */
function latest<T extends { t: number; eventId: string }>(xs: readonly T[]): T {
  return xs.reduce((a, b) => (b.t > a.t || (b.t === a.t && b.eventId > a.eventId) ? b : a));
}

function view(r: AlterationRequestEvent & { arrival: string; departure: string }) {
  return {
    seenAt: r.seenAt,
    initiatedBy:
      r.initiatedBy === "host" || r.initiatedBy === "guest" ? r.initiatedBy : ("unknown" as const),
    proposedCheckin: r.arrival,
    proposedCheckout: r.departure,
    proposedOccupancy: { adults: r.adults, children: r.children, infants: r.infants },
  };
}

const ORIENTATION: Record<AlterationState, string> = {
  nenhum_pedido: "nao ha pedido de alteracao registrado para esta reserva",
  pedido_na_plataforma:
    "o hospede enviou um pedido de alteracao pela plataforma; ainda nao ha evidencia de que foi aplicado: nao diga que foi aceito, recusado ou que as datas mudaram",
  alteracao_aplicada:
    "a reserva foi revisada e as datas atuais sao as do pedido: as datas da reserva sao as atuais",
  estado_indeterminado:
    "nao e possivel afirmar o desfecho do pedido: nao diga que foi aceito, recusado nem aplicado; quem decide e o anfitriao, na plataforma",
};

/**
 * Valor do fato `ctx:alteracao_reserva` (sem ids). Em regra não diz que a alteração é possível: a regra da casa continua
 * valendo (Pilar 4.5) e só o anfitrião decide, na plataforma. Exceção A4-R1: proposta iniciada pelo anfitrião
 * (`pedido_na_plataforma` + `host`), que vale como autorização só para as datas propostas e depende do aceite do hóspede.
 */
// A4-R1: só em `pedido_na_plataforma` a autoria muda quem decide e a orientação (decisão do titular, 17/12/2026: a
// proposta formal iniciada pelo anfitrião é autorização prévia e específica da casa SÓ para as datas propostas).
const BY_INITIATOR: Record<
  AlterationInitiator,
  { iniciativa: string; quem_decide: string; orientacao: string; limite?: string }
> = {
  host: {
    iniciativa: "anfitriao",
    quem_decide: "o hospede, no aplicativo da plataforma",
    orientacao:
      "a equipe do anfitriao ja enviou a solicitacao de alteracao ao hospede pela plataforma com as novas datas propostas; a alteracao depende apenas do aceite do hospede no aplicativo do Airbnb. Oriente o hospede com clareza a aceitar a solicitacao no app para confirmar a extensao.",
    limite:
      "a proposta foi emitida pela equipe do anfitriao: vale como autorizacao previa e especifica da casa SO para as datas propostas; nao autoriza alteracoes adicionais nem comprova que a reserva ja foi modificada",
  },
  guest: {
    iniciativa: "hospede",
    quem_decide: "o anfitriao, na plataforma",
    orientacao: ORIENTATION.pedido_na_plataforma,
  },
  unknown: {
    iniciativa: "desconhecida",
    quem_decide: "nao identificado nos dados da plataforma",
    orientacao:
      "ha um pedido de alteracao registrado na plataforma, mas nao foi possivel confirmar quem o iniciou; nao atribua a iniciativa ao hospede ou ao anfitriao, nao afirme quem deve decidir e nao diga que a alteracao foi aceita, recusada ou aplicada.",
  },
};

export function reservationAlterationFactValue(a: ReservationAlteration): Record<string, unknown> {
  if (a.status !== "available") {
    return {
      status: "indisponivel",
      observacao: "nao foi possivel ler os pedidos de alteracao: nao afirme que nao ha pedido",
    };
  }
  const out: Record<string, unknown> = {
    status: a.state,
    quem_decide: "o anfitriao, na plataforma",
    orientacao: ORIENTATION[a.state],
    limite:
      "este fato nao diz que alterar e possivel nem permitido; vale a regra da casa sobre alteracao",
  };
  if (a.state === "pedido_na_plataforma" && a.request) {
    const b = BY_INITIATOR[a.request.initiatedBy];
    out.iniciativa = b.iniciativa;
    out.quem_decide = b.quem_decide;
    out.orientacao = b.orientacao;
    if (b.limite) out.limite = b.limite;
  }
  if (a.reason) out.motivo = a.reason;
  if (a.request) {
    out.pedido_recebido_em = a.request.seenAt;
    out.datas_pedidas = { entrada: a.request.proposedCheckin, saida: a.request.proposedCheckout };
    out.ocupacao_pedida = {
      adultos: a.request.proposedOccupancy.adults,
      criancas: a.request.proposedOccupancy.children,
      bebes: a.request.proposedOccupancy.infants,
      ...(a.occupancyApplied
        ? { aplicacao: "comprovada", observacao: "os hospedes atuais da reserva ja sao os do pedido" }
        : {
            aplicacao:
              a.state === "alteracao_aplicada" ? "nao_comprovada_pela_revisao" : "nao_comprovada",
            observacao: "ocupacao PEDIDA, nao a atual da reserva",
          }),
    };
  }
  return out;
}

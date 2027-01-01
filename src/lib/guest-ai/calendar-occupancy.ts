/**
 * Calendário de ocupação do imóvel (11/11/2026, caso Gleison: a IA sugeriu reservar uma noite que já tinha outro
 * check-in). Núcleo PURO: monta a ocupação a partir das linhas de reserva já projetadas (sem PII) e responde se
 * uma noite está ocupada. Quem lê o banco é `data/property-calendar.server.ts`; quem usa é o composer (fato
 * `ctx:calendario_ocupacao`) e o validador de texto (`text_calendar_collision`).
 *
 * Convenção de hotelaria: a reserva [entrada, saída) ocupa as NOITES de `entrada` até a véspera de `saida`; no dia
 * da saída a casa fica livre a partir do horário de check-out (por isso uma entrada no mesmo dia é possível).
 */
import { SYNC_STALE_AFTER_HOURS, isSyncFresh } from "@/lib/listing-commercial-facts";


/** Sem estadia e sem datas citadas: os próximos 14 dias. */
export const DEFAULT_LOOKAHEAD_DAYS = 14;
/** Com estadia: da véspera da entrada até 3 dias após a saída (checagem de prorrogação). */
export const STAY_AFTER_CHECKOUT_DAYS = 3;

export interface PropertyOccupancyRange {
  /** YYYY-MM-DD */
  checkin: string;
  /** YYYY-MM-DD */
  checkout: string;
  status: "confirmed" | "blocked";
  /**
   * Reserva confirmada do MESMO hóspede da conversa, colada à estadia (M7.1 Guest F2, D-M71-2): mesmo imóvel, mesma
   * identidade interna do hóspede no canal, ambas confirmadas, datas encadeadas. Continua ocupando o calendário para
   * terceiros, mas não é "outro hóspede": não gera virada nem colisão quando a IA fala da continuidade.
   */
  sameGuest?: true;
  /**
   * M7.5.7.3 (GUEST-CALENDAR-OWNERSHIP-01): TODAS as linhas que formam este intervalo são comprovadamente do hóspede da
   * conversa (mesma identidade da D-M71-2), encadeadas ou não. Titularidade ≠ continuidade: `sameGuest` ⇒ `ownGuest`,
   * nunca o inverso. Ausência = não comprovado, nunca "é de terceiro". Não muda ocupação, viradas, prorrogação nem
   * colisão (essas olham só `sameGuest`).
   */
  ownGuest?: true;
}

/** Resumo determinístico da estadia da conversa (viradas no mesmo dia e prorrogação). */
export interface StayTurnoverSummary {
  checkin: string;
  checkout: string;
  /** Outro hóspede SAI no dia da nossa entrada (entrada antecipada depende da higienização). */
  sameDayDepartureOnCheckin: boolean;
  /** Outro hóspede ENTRA no dia da nossa saída (saída pontual no horário oficial). */
  sameDayArrivalOnCheckout: boolean;
  /** As noites seguintes à saída (até o fim da janela) estão livres no nosso calendário. */
  isExtensionAvailable: boolean;
  /** Reservas consecutivas do mesmo hóspede (antes ou depois), em ordem; ausente quando não há. */
  consecutiveOwn?: ReadonlyArray<{ checkin: string; checkout: string }>;
  /** Primeira entrada e última saída da sequência contínua (estadia + consecutivas do mesmo hóspede). */
  continuousFrom?: string;
  continuousUntil?: string;
}

export interface MentionedDateSummary {
  date: string;
  nightOccupied: boolean;
  otherCheckinOnDay: boolean;
  /** M7.5.7.3: noite ocupada só por intervalos da cadeia própria (`sameGuest`); ausente se houver terceiro ou bloqueio. */
  ownChainNight?: true;
}

// ─────────────── período pedido, mínimo de noites e portfólio (diretiva de 12/11/2026, caso Tais) ───────────────

/** Regras de estadia do anúncio (`raw_settings.availability_rule` da Channex/Airbnb). */
export interface StayRules {
  defaultMinNights: number | null;
  seasonal: ReadonlyArray<{ start: string; end: string; minNights: number }>;
  /** Mínimo por dia da semana da CHEGADA (0 = domingo); valores ≤ 0 = sem regra. */
  dayOfWeekMin: readonly number[] | null;
  /** Até quantos dias à frente o anúncio aceita reserva. */
  maxDaysNotice: number | null;
  /**
   * Calendário DINÂMICO por data (M7.5.5, caso T.: o anúncio dizia 2 noites, o calendário do dia dizia 1). Quando a
   * data está coberta e válida, prevalece sobre as regras estáticas acima.
   */
  dynamic?: DynamicRestrictions;
}

/** Valor de um sinal quando os planos de tarifa da mesma data discordam entre si. */
export const DIVERGENT = "divergente" as const;
type Signal<T> = T | null | typeof DIVERGENT;

/**
 * Restrições de uma data no calendário dinâmico. Cada sinal é consolidado SEPARADAMENTE entre os planos de tarifa:
 * uma divergência num sinal nunca apaga os outros (parecer do GPT, PR 442).
 */
export interface DynamicDayRestriction {
  minStay: Signal<number>;
  closedToArrival: Signal<boolean>;
  closedToDeparture: Signal<boolean>;
  stopSell: Signal<boolean>;
}

/** Calendário dinâmico de um imóvel, por data. */
export interface DynamicRestrictions {
  days: ReadonlyMap<string, DynamicDayRestriction>;
  /** Última sincronização do imóvel (ISO). */
  syncedAt: string | null;
  /** A sincronização do imóvel está viva (última gravação dentro de `DYNAMIC_STALE_AFTER_HOURS`). */
  fresh: boolean;
  /**
   * A leitura falhou ou não se pôde provar completa (erro, exceção, página além do teto). Nada do calendário vale, e
   * o período nunca sai como reservável com certeza: a regra do anúncio fica só como referência.
   */
  readFailed?: boolean;
}

/** Marcador de leitura do calendário dinâmico que falhou (ou não se provou completa). */
export const DYNAMIC_READ_FAILED: DynamicRestrictions = Object.freeze({ days: new Map(), syncedAt: null, fresh: false, readFailed: true });

/**
 * O calendário dinâmico é gravado por webhook a cada mudança e pela carga completa do anúncio: um valor antigo pode
 * estar certo (não mudou). O que indica dado velho é o IMÓVEL inteiro sem nenhuma gravação recente.
 */
export const DYNAMIC_STALE_AFTER_HOURS = SYNC_STALE_AFTER_HOURS;

export interface DynamicRestrictionRow {
  property_id?: string | null;
  rate_plan_id?: string | null;
  date: string;
  min_stay: number | null;
  closed_to_arrival: boolean | null;
  closed_to_departure: boolean | null;
  stop_sell: boolean | null;
  synced_at: string | null;
}

function mergeSignal<T>(prev: Signal<T>, cur: Signal<T>): Signal<T> {
  return prev === cur ? prev : DIVERGENT;
}

/** Monta o calendário dinâmico de UM imóvel, consolidando sinal a sinal os planos de tarifa de cada data. Pura. */
export function buildDynamicRestrictions(rows: readonly DynamicRestrictionRow[], now: Date): DynamicRestrictions | undefined {
  const days = new Map<string, DynamicDayRestriction>();
  let syncedAt: string | null = null;
  for (const r of rows) {
    if (!r || typeof r.date !== "string" || !ISO_DATE.test(r.date)) continue;
    if (r.synced_at && (!syncedAt || r.synced_at > syncedAt)) syncedAt = r.synced_at;
    const cur: DynamicDayRestriction = {
      minStay: posInt(r.min_stay),
      closedToArrival: typeof r.closed_to_arrival === "boolean" ? r.closed_to_arrival : null,
      closedToDeparture: typeof r.closed_to_departure === "boolean" ? r.closed_to_departure : null,
      stopSell: typeof r.stop_sell === "boolean" ? r.stop_sell : null,
    };
    const prev = days.get(r.date);
    days.set(
      r.date,
      prev === undefined
        ? cur
        : {
            minStay: mergeSignal(prev.minStay, cur.minStay),
            closedToArrival: mergeSignal(prev.closedToArrival, cur.closedToArrival),
            closedToDeparture: mergeSignal(prev.closedToDeparture, cur.closedToDeparture),
            stopSell: mergeSignal(prev.stopSell, cur.stopSell),
          },
    );
  }
  if (days.size === 0) return undefined;
  return { days, syncedAt, fresh: isSyncFresh(syncedAt, now) };
}

/** Situação do calendário dinâmico para a data consultada. */
export type DynamicState = "valida" | "ausente" | "desatualizada" | "contraditoria" | "falha_de_leitura";

/** Restrição do calendário que impede o período (códigos estáveis; o texto vai em `periodFactValue`). */
export type CalendarBlock = "fechado_para_chegada" | "fechado_para_saida" | "venda_fechada";

export interface ResolvedStayRestrictions {
  /** Mínimo de noites para a chegada (`null` = desconhecido). */
  minNights: number | null;
  minNightsOrigin: "calendario_dinamico" | "regra_do_anuncio" | null;
  /** Situação do calendário dinâmico na data de chegada. */
  dynamicState: DynamicState;
  /** Mínimo da regra estática, quando diverge do dinâmico válido (rastreabilidade). */
  staticMinNights?: number | null;
  /** Restrições válidas do calendário que impedem o período. */
  blocks: readonly CalendarBlock[];
  /** Restrições em que os planos de tarifa discordam: impedem confirmar o período (nem "sim", nem "não"). */
  divergentBlocks: readonly CalendarBlock[];
  /** O dado dinâmico não permite confirmar o período (falha de leitura ou sincronização parada). */
  blocksPositive: boolean;
}

/**
 * Restrições do período (M7.5.5, parecer do GPT de 16/12): dinâmico VÁLIDO prevalece; ausente ou desatualizado cai
 * na regra estática, identificada; mínimo divergente entre planos nunca vira regra escolhida em silêncio (mínimo
 * desconhecido). `closed_to_arrival` (chegada), `closed_to_departure` (saída) e `stop_sell` (qualquer noite) ficam
 * separados; um sinal divergente impede a confirmação sem apagar os demais. Falha de leitura ⇒ regra do anúncio só
 * como referência, sem confirmação positiva. Pura.
 */
export function resolveStayRestrictions(rules: StayRules | null | undefined, period: RequestedPeriod): ResolvedStayRestrictions {
  const staticMin = minNightsFor(rules, period.checkin);
  const dyn = rules?.dynamic;
  const blocks: CalendarBlock[] = [];
  const divergentBlocks: CalendarBlock[] = [];
  if (dyn?.readFailed) {
    return {
      minNights: staticMin,
      minNightsOrigin: staticMin === null ? null : "regra_do_anuncio",
      dynamicState: "falha_de_leitura",
      blocks,
      divergentBlocks,
      blocksPositive: true,
    };
  }
  const arrival = dyn ? dyn.days.get(period.checkin) : undefined;
  let dynamicState: DynamicState =
    !dyn || arrival === undefined ? "ausente" : !dyn.fresh ? "desatualizada" : arrival.minStay === DIVERGENT ? "contraditoria" : "valida";
  if (dyn?.fresh) {
    const check = (sig: Signal<boolean> | undefined, code: CalendarBlock) => {
      if (sig === true && !blocks.includes(code)) blocks.push(code);
      else if (sig === DIVERGENT && !divergentBlocks.includes(code)) divergentBlocks.push(code);
    };
    check(dyn.days.get(period.checkin)?.closedToArrival, "fechado_para_chegada");
    check(dyn.days.get(period.checkout)?.closedToDeparture, "fechado_para_saida");
    for (let d = period.checkin; d < period.checkout; d = addDays(d, 1)) check(dyn.days.get(d)?.stopSell, "venda_fechada");
  }
  const stale = !!dyn && !dyn.fresh;
  if (dynamicState === "contraditoria") return { minNights: null, minNightsOrigin: null, dynamicState, blocks, divergentBlocks, blocksPositive: stale };
  if (dynamicState === "valida") {
    const dmin = arrival!.minStay as number | null;
    if (dmin !== null) {
      return {
        minNights: dmin,
        minNightsOrigin: "calendario_dinamico",
        dynamicState,
        ...(staticMin !== null && staticMin !== dmin ? { staticMinNights: staticMin } : {}),
        blocks,
        divergentBlocks,
        blocksPositive: false,
      };
    }
    // a data está no calendário, mas sem mínimo: para o mínimo, é como se não houvesse dado dinâmico
    dynamicState = "ausente";
  }
  return {
    minNights: staticMin,
    minNightsOrigin: staticMin === null ? null : "regra_do_anuncio",
    dynamicState,
    blocks,
    divergentBlocks,
    blocksPositive: stale,
  };
}

/** Período pedido pelo hóspede: [entrada, saída). */
export interface RequestedPeriod {
  checkin: string;
  checkout: string;
  nights: number;
}

export type Bookable = "sim" | "nao" | "desconhecido";

export interface PeriodAssessment extends RequestedPeriod {
  /** Cada noite do período: livre ou ocupada no NOSSO calendário. */
  nightStatus: ReadonlyArray<{ date: string; status: "livre" | "ocupada" }>;
  allNightsFree: boolean;
  /** Mínimo de noites exigido pelo anúncio para essa chegada (`null` = regra desconhecida). */
  minNights: number | null;
  /** De onde veio o mínimo (M7.5.5). */
  minNightsOrigin?: ResolvedStayRestrictions["minNightsOrigin"];
  /** Situação do calendário dinâmico na chegada (M7.5.5). */
  dynamicState?: DynamicState;
  /** Mínimo da regra do anúncio quando diverge do calendário dinâmico válido. */
  staticMinNights?: number | null;
  /** Restrições do calendário dinâmico que impedem o período. */
  calendarBlocks?: readonly CalendarBlock[];
  /** Restrições em que os planos de tarifa do calendário discordam (o período não pode ser confirmado). */
  divergentCalendarBlocks?: readonly CalendarBlock[];
  meetsMinNights: boolean | null;
  /** Dentro do horizonte de reserva do anúncio (`null` = desconhecido). */
  withinBookingWindow: boolean | null;
  /** Dá para reservar exatamente esse período no anúncio? Só "sim" com noites livres E regra conhecida e cumprida. */
  bookable: Bookable;
  /**
   * Período da própria consulta do Airbnb (16/11/2026): a plataforma só deixa consultar datas que cumprem as regras de
   * estadia vigentes, inclusive as condicionais (última hora, intervalos entre reservas) que a configuração sincronizada
   * não mostra. Nesse caso o mínimo e a antecedência já estão cumpridos.
   */
  platformAccepted?: boolean;
}

/** Outro imóvel do MESMO anfitrião, livre e reservável no período pedido, com o link oficial do anúncio. */
export interface PortfolioAlternative {
  /** Imóvel do anfitrião (só para carregar o dossiê público; nunca vai ao texto). */
  propertyId?: string;
  name: string;
  url: string;
  checkin: string;
  checkout: string;
  nights: number;
  minNights: number;
  /** Capacidade e quartos do anúncio (cadastro), para a IA escolher a mais parecida. `null` = não informado. */
  maxGuests?: number | null;
  bedrooms?: number | null;
  /** O período cumpre o mínimo de noites do anúncio? (antecipar/prorrogar 1 noite pode ficar abaixo: depende da equipe). */
  meetsMinNights?: boolean;
  /**
   * Camada da busca (26/11/2026, caso Izabela): primeiro os imóveis do MESMO proprietário; os de outros proprietários
   * da mesma conta só entram na conversa se não houver opção do mesmo proprietário ou se o hóspede recusar.
   */
  tier?: "mesmo_proprietario" | "outro_proprietario";
  /** `true` = período exato pedido; `false` = aproximado (entrada/saída até 2 dias antes ou depois, com noites em comum). */
  exact?: boolean;
  /** Diária média REAL do período no calendário do anúncio (sem taxas); `null` = não lida. Nunca é a diária base. */
  avgNightly?: number | null;
}

/** Uma noite colada na estadia (antecipar a entrada ou prorrogar a saída), neste imóvel e no portfólio. */
export interface StayEdgeNight {
  /** Período de 1 noite: [checkin, checkout). */
  checkin: string;
  checkout: string;
  freeHere: boolean;
  /** Outros imóveis do anfitrião livres nessa noite (`null` = não consultado; só consultado se aqui está ocupado). */
  alternatives: readonly PortfolioAlternative[] | null;
}

const posInt = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n > 0 ? n : null;
};

/** Lê as regras do anúncio. Formato inesperado ⇒ `null` (regra desconhecida: nunca presume reservável). */
export function parseStayRules(availabilityRule: unknown): StayRules | null {
  if (!availabilityRule || typeof availabilityRule !== "object") return null;
  const a = availabilityRule as Record<string, unknown>;
  const defaultMinNights = posInt(a.default_min_nights);
  const seasonal: Array<{ start: string; end: string; minNights: number }> = [];
  if (Array.isArray(a.seasonal_min_nights)) {
    for (const s of a.seasonal_min_nights as Array<Record<string, unknown>>) {
      const start = typeof s?.start_date === "string" ? s.start_date : "";
      const end = typeof s?.end_date === "string" ? s.end_date : "";
      const min = posInt(s?.min_nights);
      if (ISO_DATE.test(start) && ISO_DATE.test(end) && min) seasonal.push({ start, end, minNights: min });
    }
  }
  const dow = Array.isArray(a.day_of_week_min_nights) && a.day_of_week_min_nights.length === 7
    ? (a.day_of_week_min_nights as unknown[]).map((v) => (typeof v === "number" ? v : -1))
    : null;
  if (defaultMinNights === null && seasonal.length === 0) return null;
  return { defaultMinNights, seasonal, dayOfWeekMin: dow, maxDaysNotice: posInt(a.max_days_notice) };
}

/** Mínimo de noites para uma chegada: regra sazonal da data ⇒ regra do dia da semana ⇒ padrão do anúncio. */
export function minNightsFor(rules: StayRules | null | undefined, arrival: string): number | null {
  if (!rules || !ISO_DATE.test(arrival)) return null;
  const season = rules.seasonal.find((s) => s.start <= arrival && arrival <= s.end);
  if (season) return season.minNights;
  const dow = rules.dayOfWeekMin?.[new Date(`${arrival}T00:00:00Z`).getUTCDay()];
  if (typeof dow === "number" && dow > 0) return dow;
  return rules.defaultMinNights;
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Avalia o período pedido num calendário (noites livres + mínimo de noites + horizonte do anúncio). */
export function assessPeriod(
  occ: Pick<PropertyCalendarOccupancy, "occupiedRanges" | "today">,
  period: RequestedPeriod,
  rules: StayRules | null | undefined,
  opts: { platformAccepted?: boolean } = {},
): PeriodAssessment {
  const nightStatus: Array<{ date: string; status: "livre" | "ocupada" }> = [];
  for (let d = period.checkin; d < period.checkout; d = addDays(d, 1)) {
    nightStatus.push({ date: d, status: isNightOccupied(occ, d) ? "ocupada" : "livre" });
  }
  const allNightsFree = nightStatus.every((n) => n.status === "livre");
  const accepted = opts.platformAccepted === true && period.checkin >= occ.today;
  const resolved = resolveStayRestrictions(rules, period);
  const ruleMin = resolved.minNights;
  const minNights = accepted && ruleMin !== null ? Math.min(ruleMin, period.nights) : ruleMin;
  const meetsMinNights = accepted ? true : minNights === null ? null : period.nights >= minNights;
  const withinBookingWindow = accepted
    ? true
    : rules?.maxDaysNotice == null ? null : daysBetween(occ.today, period.checkin) <= rules.maxDaysNotice && period.checkin >= occ.today;
  // a consulta do Airbnb já passou pelas regras vigentes: só as restrições do calendário entram por cima dela se
  // NÃO for a própria consulta (a plataforma tem a palavra final sobre o que ela mesma aceitou)
  const calendarBlocks = accepted ? [] : resolved.blocks;
  const bookable: Bookable =
    !allNightsFree || meetsMinNights === false || withinBookingWindow === false || period.checkin < occ.today || calendarBlocks.length > 0
      ? "nao"
      : meetsMinNights === true && !(!accepted && (resolved.blocksPositive || resolved.divergentBlocks.length > 0))
        ? "sim"
        : "desconhecido";
  return {
    ...period,
    nightStatus,
    allNightsFree,
    minNights,
    meetsMinNights,
    withinBookingWindow,
    bookable,
    ...(accepted ? { platformAccepted: true } : {}),
    ...(rules?.dynamic ? { minNightsOrigin: resolved.minNightsOrigin, dynamicState: resolved.dynamicState } : {}),
    ...(resolved.staticMinNights !== undefined ? { staticMinNights: resolved.staticMinNights } : {}),
    ...(calendarBlocks.length ? { calendarBlocks } : {}),
    ...(!accepted && resolved.divergentBlocks.length ? { divergentCalendarBlocks: resolved.divergentBlocks } : {}),
  };
}

const NIGHT_WORDS: Record<string, number> = { uma: 1, um: 1, duas: 2, dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7 };
/** "do dia 19 a 21", "19 ao 21", "de 19 até 21": o segundo número é a saída. */
const DAY_RANGE = /\b(?:dias?|de|do|entre)\s+(?:dia\s+)?(\d{1,2})(?:\/(\d{1,2}))?\s*(?:a|ao|ate|-)\s*(?:o\s+)?(?:dia\s+)?(\d{1,2})(?:\/(\d{1,2}))?\b/;

/**
 * Período pedido na MENSAGEM mais recente do hóspede que cita datas: duas datas ⇒ [primeira, última); uma data ⇒
 * a quantidade de noites citada ("uma noite", "2 noites") ou uma noite. Mais de 30 noites ou nada ⇒ `null`.
 */
export function extractRequestedPeriod(text: string, today: string, opts: { requireBothEnds?: boolean } = {}): RequestedPeriod | null {
  const n = norm(text ?? "");
  const dates = new Set(extractMentionedDates(text, today));
  const range = DAY_RANGE.exec(n);
  if (range) {
    const a = resolveDate(Number(range[1]), range[2] ? Number(range[2]) : null, today);
    const monthB = range[4] ? Number(range[4]) : range[2] ? Number(range[2]) : null;
    let b = a ? resolveDate(Number(range[3]), monthB, a) : null;
    if (a && b && b <= a && monthB === null) b = resolveDate(Number(range[3]), null, addDays(a, 1));
    if (a) dates.add(a);
    if (b) dates.add(b);
  }
  const sorted = [...dates].sort();
  if (sorted.length === 0) return null;
  // simulação de alteração (M7.5.7.2): só com entrada E saída explícitas (uma data só não diz qual ponta muda)
  if (opts.requireBothEnds && sorted.length < 2) return null;
  let checkin = sorted[0]!;
  let checkout = sorted.length > 1 ? sorted[sorted.length - 1]! : "";
  if (!checkout) {
    const m = /\b(\d{1,2}|uma|um|duas|dois|tres|quatro|cinco|seis|sete) (noites?|diarias?)\b/.exec(n);
    const k = m ? (NIGHT_WORDS[m[1]!] ?? Number(m[1])) : 1;
    if (!Number.isInteger(k) || k < 1) return null;
    checkout = addDays(checkin, k);
  }
  const nights = daysBetween(checkin, checkout);
  if (nights < 1 || nights > 30) return null;
  return { checkin, checkout, nights };
}

export interface OwnStayElsewhere {
  name: string;
  checkin: string;
  checkout: string;
}

export interface PropertyCalendarOccupancy {
  propertyId: string;
  /** Hoje no fuso do imóvel (YYYY-MM-DD). */
  today: string;
  /** Janela DINÂMICA consultada (estadia, datas citadas pelo hóspede ou próximos 14 dias). */
  windowStart: string;
  windowEnd: string;
  /** Períodos ocupados na janela (reservas confirmadas e bloqueios manuais), só datas. */
  occupiedRanges: readonly PropertyOccupancyRange[];
  /** Datas (YYYY-MM-DD) em que OUTRA reserva confirmada faz check-in (virada no mesmo dia). */
  sameDayTurnovers: readonly string[];
  stay: StayTurnoverSummary | null;
  /**
   * M7.5.20: datas da reserva CONFIRMADA vinculada ao turno (a própria linha excluída da ocupação). Só existe com a
   * linha confirmada lida neste imóvel e nas mesmas datas; reserva cancelada ou não lida ⇒ ausente.
   */
  ownConfirmedStay?: { checkin: string; checkout: string };
  /** Reservas confirmadas do MESMO hóspede em OUTRA acomodação (identidade comprovada no canal), com o nome público. */
  ownElsewhere?: readonly OwnStayElsewhere[];
  mentionedDates: readonly MentionedDateSummary[];
  /** Período pedido na mensagem mais recente com datas (consulta sem estadia), avaliado neste imóvel. */
  requested?: PeriodAssessment | null;
  /** Outros imóveis do anfitrião reserváveis no período (`null` = não consultado; `[]` = nenhum). */
  alternatives?: readonly PortfolioAlternative[] | null;
  /**
   * Período pedido que não cabe aqui: as janelas do MESMO tamanho mais próximas, reserváveis NESTE imóvel pelas regras
   * do anúncio (mínimo de noites, horizonte de reserva). Vazio = nenhuma em ±21 dias; ausente = não calculado.
   */
  nearestWindows?: readonly RequestedPeriod[] | null;
  /** Com estadia: a noite anterior à entrada e a noite da saída (antecipar/prorrogar), aqui e no portfólio. */
  stayEdges?: { before: StayEdgeNight | null; after: StayEdgeNight | null } | null;
  /**
   * Nova consulta de quem já tem (ou teve) reserva nesta conversa (26/11/2026, caso Izabela): pediu datas novas, sem
   * relação com a estadia. É tratada como consulta de reserva (período, datas próximas, portfólio).
   */
  newInquiry?: boolean;
  /** Período pedido que não cabe exato aqui: o mais parecido NESTE imóvel com noites em comum (entrada/saída ±2 dias). */
  approximateHere?: RequestedPeriod | null;
  /** Diária média REAL do período pedido neste imóvel (calendário do anúncio); `null` = não lida. */
  ownAvgNightly?: number | null;
  /**
   * M7.5.7.2 (A2): com reserva ATIVA, o período novo que o hóspede citou (entrada e saída), avaliado pelas mesmas regras
   * da consulta (noites livres sem contar a própria reserva, mínimo de noites, horizonte, calendário dinâmico).
   * Simulação: não aprova nem confirma a alteração; quem decide é o anfitrião na plataforma.
   */
  dateChange?: DateChangeSimulation | null;
}

/** Simulação do período novo de quem tem reserva ativa (M7.5.7.2). Falha de leitura ⇒ `desconhecido`, nunca "livre". */
export type DateChangeSimulation = (
  | { status: "avaliado"; assessment: PeriodAssessment; ongoingStay: boolean }
  | { status: "desconhecido"; checkin: string; checkout: string; nights: number }
) & {
  /**
   * Elegibilidade pela regra da casa (Pilar 4.5, mantido pelo titular em 17/12/2026: prazo de cancelamento sem custo
   * encerrado = não dá para alterar). Separada da disponibilidade do calendário e posta pelo builder a partir do
   * `ctx:cancelamento_sem_custo`; ausente = não conferida (tratada como desconhecida).
   */
  houseRule?: DateChangeHouseRule;
};

/** `permitida` = prazo aberto; `bloqueada` = prazo encerrado; `desconhecida` = prazo não comprovado. */
export type DateChangeHouseRule = "permitida" | "bloqueada" | "desconhecida";

/** Regra da casa sobre a simulação (pura): o prazo do cancelamento sem custo decide se alterar é possível. */
export function withHouseRule(d: DateChangeSimulation, freeCancellation: "open" | "closed" | "unknown" | null | undefined): DateChangeSimulation {
  const houseRule: DateChangeHouseRule = freeCancellation === "open" ? "permitida" : freeCancellation === "closed" ? "bloqueada" : "desconhecida";
  return { ...d, houseRule };
}

/** A simulação libera dizer que as datas novas cabem? Só com calendário "sim" E regra da casa permitindo. */
export function dateChangeShowsAvailability(d: DateChangeSimulation | null | undefined): boolean {
  return !!d && d.status === "avaliado" && d.assessment.bookable === "sim" && d.houseRule === "permitida";
}

/**
 * Avalia o período novo pedido por quem tem estadia (pura). `occ` deve vir SEM a própria reserva. Estadia em curso que
 * mantém a entrada original: a entrada no passado não impede (a alteração é da reserva já iniciada).
 */
export function assessDateChange(
  occ: Pick<PropertyCalendarOccupancy, "occupiedRanges" | "today">,
  period: RequestedPeriod,
  rules: StayRules | null | undefined,
  stay: { checkin: string; checkout: string },
): DateChangeSimulation | null {
  if (period.checkin === stay.checkin && period.checkout === stay.checkout) return null;
  if (period.checkout <= occ.today) return null;
  const ongoingStay = period.checkin === stay.checkin && stay.checkin < occ.today;
  const assessment = assessPeriod(ongoingStay ? { occupiedRanges: occ.occupiedRanges, today: stay.checkin } : occ, period, rules);
  return { status: "avaliado", assessment, ongoingStay };
}

export type CalendarFact = ({ status: "available" } & PropertyCalendarOccupancy) | { status: "unavailable" };

/** Linha mínima de reserva (mesma projeção `RESERVATION_COLUMNS`: sem nome, contato ou valores). */
export interface CalendarRow {
  id: string | null;
  property_id: string | null;
  status: string | null;
  source: string | null;
  checkin_date: string | null;
  checkout_date: string | null;
  /** Identidade do hóspede no canal (`guest_contacts->>ota_guest_id`), só para reconhecer reservas do mesmo hóspede. */
  ota_guest_id?: string | null;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function addDays(date: string, days: number): string {
  const t = Date.parse(`${date}T00:00:00Z`) + days * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Hoje (YYYY-MM-DD) no fuso IANA do imóvel; `null` sem fuso válido. */
export function localDate(nowIso: string, timeZone: string | null): string | null {
  if (!timeZone) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(nowIso));
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    return y && m && d ? `${y}-${m}-${d}` : null;
  } catch {
    return null;
  }
}

/**
 * Janela dinâmica (diretiva de 11/11/2026): sem teto fixo de dias. Com estadia, da véspera da entrada até 3 dias
 * após a saída; com datas citadas pelo hóspede, exatamente o intervalo citado (±1 dia para as viradas), mesmo
 * meses à frente; as duas se somam. Sem nenhuma das duas, os próximos 14 dias.
 */
export function calendarWindow(opts: {
  today: string;
  stay?: { checkin: string; checkout: string } | null;
  mentionedDates?: readonly string[];
}): { start: string; end: string } {
  const points: string[] = [];
  if (opts.stay) points.push(addDays(opts.stay.checkin, -1), addDays(opts.stay.checkout, STAY_AFTER_CHECKOUT_DAYS));
  const mentioned = [...(opts.mentionedDates ?? [])].sort();
  if (mentioned.length) points.push(addDays(mentioned[0]!, -1), addDays(mentioned[mentioned.length - 1]!, 1));
  if (!points.length) return { start: opts.today, end: addDays(opts.today, DEFAULT_LOOKAHEAD_DAYS) };
  points.sort();
  return { start: points[0]!, end: points[points.length - 1]! };
}

/**
 * Mesma regra de disponibilidade da sincronização com a Channex: reservas confirmadas de qualquer origem e
 * bloqueios MANUAIS do ConciergeIA. Bloqueios históricos do iCal (`source='airbnb'`, `blocked`) espelham o próprio
 * calendário controlado pela Channex e são ignorados; canceladas e duplicadas não ocupam. A reserva da própria
 * conversa (se houver) não conta como "outra" ocupação. Anúncios gêmeos não têm imóvel próprio no ConciergeIA:
 * as reservas deles entram no `property_id` do imóvel principal, então o filtro por imóvel cobre a unidade física.
 */
export function buildOccupancy(
  rows: readonly CalendarRow[],
  opts: {
    propertyId: string;
    today: string;
    windowStart?: string;
    windowEnd?: string;
    excludeReservationId?: string | null;
    stay?: { checkin: string; checkout: string } | null;
    mentionedDates?: readonly string[];
    /** Ids de reservas confirmadas do mesmo hóspede da conversa (identidade já conferida por quem chama). */
    sameGuestReservationIds?: ReadonlySet<string> | null;
  },
): PropertyCalendarOccupancy {
  const win = calendarWindow({ today: opts.today, stay: opts.stay, mentionedDates: opts.mentionedDates });
  const windowStart = opts.windowStart ?? win.start;
  const windowEnd = opts.windowEnd ?? win.end;
  const ranges: PropertyOccupancyRange[] = [];
  const byKey = new Map<string, PropertyOccupancyRange>();
  // M7.5.7.3 (L3, fail-closed): titularidade calculada sobre TODAS as linhas que formam o intervalo deduplicado.
  const allOwn = new Map<string, boolean>();
  for (const r of rows) {
    if (r.property_id !== opts.propertyId) continue;
    if (opts.excludeReservationId && r.id === opts.excludeReservationId) continue;
    const ci = r.checkin_date ?? "";
    const co = r.checkout_date ?? "";
    if (!ISO_DATE.test(ci) || !ISO_DATE.test(co) || co <= ci) continue;
    if (co <= windowStart || ci > windowEnd) continue;
    let status: PropertyOccupancyRange["status"];
    if (r.status === "confirmed") status = "confirmed";
    else if (r.status === "blocked" && r.source === "manual") status = "blocked";
    else continue;
    const key = `${ci}|${co}|${status}`;
    const own = status === "confirmed" && !!opts.stay && !!r.id && !!opts.sameGuestReservationIds?.has(r.id);
    allOwn.set(key, (allOwn.get(key) ?? true) && own);
    if (byKey.has(key)) continue;
    const range: PropertyOccupancyRange = { checkin: ci, checkout: co, status };
    byKey.set(key, range);
    ranges.push(range);
  }
  const ownCandidates: Array<{ checkin: string; checkout: string }> = [];
  for (const [key, range] of byKey) {
    if (!allOwn.get(key)) continue;
    range.ownGuest = true;
    ownCandidates.push({ checkin: range.checkin, checkout: range.checkout });
  }
  // Só conta como continuidade a cadeia ENCADEADA à estadia (saída de uma = entrada da outra), para frente e para trás.
  let chainStart = opts.stay?.checkin ?? "";
  let chainEnd = opts.stay?.checkout ?? "";
  const own: Array<{ checkin: string; checkout: string }> = [];
  if (opts.stay) {
    for (let grew = true; grew; ) {
      grew = false;
      for (const c of ownCandidates) {
        if (own.includes(c)) continue;
        if (c.checkin === chainEnd) (chainEnd = c.checkout), own.push(c), (grew = true);
        else if (c.checkout === chainStart) (chainStart = c.checkin), own.push(c), (grew = true);
      }
    }
    own.sort((a, b) => a.checkin.localeCompare(b.checkin));
    for (const rg of ranges) if (rg.ownGuest && own.some((o) => o.checkin === rg.checkin && o.checkout === rg.checkout)) rg.sameGuest = true;
  }
  ranges.sort((a, b) => (a.checkin === b.checkin ? a.checkout.localeCompare(b.checkout) : a.checkin.localeCompare(b.checkin)));
  const turnovers = [...new Set(ranges.filter((r) => r.status === "confirmed" && !r.sameGuest && r.checkin >= windowStart).map((r) => r.checkin))].sort();
  const base = { occupiedRanges: ranges };
  const stay: StayTurnoverSummary | null = opts.stay
    ? {
        checkin: opts.stay.checkin,
        checkout: opts.stay.checkout,
        // com reservas consecutivas do mesmo hóspede, as viradas e a prorrogação olham as pontas da sequência
        sameDayDepartureOnCheckin: ranges.some((r) => r.status === "confirmed" && !r.sameGuest && r.checkout === chainStart),
        sameDayArrivalOnCheckout: turnovers.includes(chainEnd),
        isExtensionAvailable: (() => {
          for (let d = chainEnd; d < windowEnd; d = addDays(d, 1)) if (isNightOccupied(base, d)) return false;
          return true;
        })(),
        ...(own.length ? { consecutiveOwn: own, continuousFrom: chainStart, continuousUntil: chainEnd } : {}),
      }
    : null;
  const mentionedDates = [...new Set(opts.mentionedDates ?? [])]
    .sort()
    .map((d) => {
      const covering = ranges.filter((r) => r.checkin <= d && d < r.checkout);
      const ownChain = covering.length > 0 && covering.every((r) => r.sameGuest);
      return { date: d, nightOccupied: covering.length > 0, otherCheckinOnDay: turnovers.includes(d), ...(ownChain ? { ownChainNight: true as const } : {}) };
    });
  const ownConfirmed =
    !!stay &&
    !!opts.excludeReservationId &&
    rows.some(
      (r) =>
        r.id === opts.excludeReservationId &&
        r.property_id === opts.propertyId &&
        r.status === "confirmed" &&
        r.checkin_date === stay.checkin &&
        r.checkout_date === stay.checkout,
    );
  return {
    propertyId: opts.propertyId,
    today: opts.today,
    windowStart,
    windowEnd,
    occupiedRanges: ranges,
    sameDayTurnovers: turnovers,
    stay,
    ...(ownConfirmed ? { ownConfirmedStay: { checkin: stay.checkin, checkout: stay.checkout } } : {}),
    mentionedDates,
  };
}

/** A NOITE `date` (de `date` para o dia seguinte) está ocupada ou bloqueada? */
export function isNightOccupied(occ: Pick<PropertyCalendarOccupancy, "occupiedRanges">, date: string): boolean {
  return occ.occupiedRanges.some((r) => r.checkin <= date && date < r.checkout);
}

// ─────────────── validação do texto: sugerir noite ocupada (fail-closed, `text_calendar_collision`) ───────────────

/** Texto sem acento e em minúsculas, a forma em que as orações são comparadas. */
export const foldReply = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const norm = foldReply;
const MONTHS = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** Oração que SUGERE reservar/selecionar/estender (a orientação ao hóspede, mesmo condicional). */
const SUGGEST = /\b(reserv\w*|selecion\w*|inclu\w*|marqu\w*|marca\w*|escolh\w*|adicion\w*|acrescent\w*|estend\w*|prorrog\w*|diarias?|noites? extras?|ficar ate|permanecer ate|book\w*|select\w*|extend\w*)\b/;
/** Oração que NEGA ou informa ocupação: informação, não sugestão. */
const DENIES = /\b(nao|nunca|indisponive\w*|ocupad\w*|bloquead\w*|ja (ha|tem|existe|esta reservad\w*)|outr[oa] (check.?in|hospede|reserva|entrada)|not|unavailable)\b/;
const DATE_MENTION = new RegExp(
  String.raw`\bdias?\s+(\d{1,2})(?:\/(\d{1,2}))?\b|\b(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\b|\b(\d{1,2}) de (${MONTHS.join("|")})\b`,
  "g",
);
/** "até o dia 21", "saída no dia 21": a última noite é a véspera. */
const EXIT_BEFORE = /\b(ate|saida|sair|saindo|checkout|check out|check-out)\s+(o |no |na |a |em )?(dia )?$/;

/** "o check-out é no dia 29", "a saída acontece no dia 29", "até a manhã do dia 29": dia de saída dito por extenso. */
const EXIT_LINKED =
  /\b(?:(?:saida|check.?out)\s+(?:e|sera|fica|acontece|acontecera|ocorre)\s+(?:(?:realizad|feit)[oa]\s+)?(?:no |na |em )?|ate\s+a\s+manha\s+d[oe]\s+)(?:dia )?$/;
/** Começo de um período logo antes da data que o fecha: "26 a", "26/12 a", "26 de dezembro até o", "dia 26 ao". */
const PERIOD_START = new RegExp(
  String.raw`\b(\d{1,2})(?:\/(\d{1,2})(?:\/\d{2,4})?|\s+de\s+(${MONTHS.join("|")}))?\s*(?:a|ao|ate|-|–)\s*(?:o\s+)?(?:dia\s+)?$`,
);
/** "as noites de 26 a 29", "diárias dos dias 26 a 29": a enumeração é de NOITES, então a última também é noite. */
const NIGHTS_ENUMERATED = /\b(?:noites?|diarias?)\s+(?:extras?\s+)?(?:d[eo]s?\s+)?(?:dias?\s+)?$/;

/** O dia do mês `day` mais recente antes de `end` (até um mês). */
function lastDayBefore(day: number, end: string): string | null {
  for (let i = 1; i <= 31; i++) if (Number(addDays(end, -i).slice(8)) === day) return addDays(end, -i);
  return null;
}

/** Entrada dita antes da saída na mesma oração ("entrada em 26 e o check-out é no dia 29"); horas não contam. */
function entryBeforeExit(before: string, end: string): string | null {
  const days = [...before.matchAll(/(?<![\d/:]|\bas )(\d{1,2})\b(?!\s*(?:h\b|hs\b|horas?\b|:|noites?\b|diarias?\b|pessoas?\b|hospedes?\b))/g)];
  const last = days.map((m) => Number(m[1])).filter((day) => day !== Number(end.slice(8))).at(-1); // a própria saída repetida não é a entrada
  return last ? lastDayBefore(last, end) : null;
}

/**
 * M7.5.20: a data `end`, escrita logo depois de `before`, fecha um período "de X a Y"? Devolve a entrada (X). Sem mês
 * em X, vale o dia mais próximo antes de Y. Enumeração de noites, datas fora de ordem ou longe demais ⇒ `null` (a data
 * segue lida como noite).
 */
function periodStartBefore(before: string, end: string, today: string): string | null {
  const m = PERIOD_START.exec(before);
  if (!m || NIGHTS_ENUMERATED.test(before.slice(0, m.index))) return null;
  const day = Number(m[1]);
  const month = m[2] ? Number(m[2]) : m[3] ? MONTHS.indexOf(m[3]) + 1 : null;
  const start = month !== null ? resolveDate(day, month, today) : lastDayBefore(day, end);
  return start && start < end && daysBetween(start, end) <= 90 ? start : null;
}

function resolveDate(day: number, month: number | null, today: string): string | null {
  if (!Number.isInteger(day) || day < 1 || day > 31) return null;
  const [ty, tm, td] = today.split("-").map(Number) as [number, number, number];
  const build = (y: number, m: number) => {
    const iso = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    return new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso ? iso : null;
  };
  if (month !== null) {
    if (month < 1 || month > 12) return null;
    const same = build(ty, month);
    return same && same >= today ? same : build(ty + 1, month);
  }
  if (day >= td) return build(ty, tm);
  return tm === 12 ? build(ty + 1, 1) : build(ty, tm + 1);
}

/** Verbo de reserva SUBORDINADO ("ao reservar", "se você reservar", "quando selecionar", "caso queira reservar", "reservando"). */
const SUBORDINATE_BEFORE = /\b(ao|se|quando|caso|assim que)\s+(\w+\s+){0,2}$/;
const SUBORDINATE_GERUND = /^(reservando|selecionando|marcando|escolhendo)$/;
/** Qualquer sinal de oferta, promessa ou compromisso na mesma oração: a isenção NÃO vale. */
const COMMITMENT_IN_CLAUSE = /\b(garant\w*|consig\w*|poss\w*|podemos|deix\w*|fica(m|ra|remos)?|temos|tenho|tem|disponive\w*|livres?|vou|vamos|iremos|confirm\w*|ofere\w*|recomend\w*|sug\w*|reservarei|incluirei|incluimos)\b/;

/**
 * M7.5.20 (parecer do GPT, 24/12/2026): a oração que só EXPLICA a mecânica das noites ("ao reservar as noites de 27 e
 * 28, a saída acontece no dia 29") não é oferta. A isenção é estreita: (1) todo verbo de reserva da oração é
 * subordinado (ao/se/quando/caso/assim que ou gerúndio); (2) a oração não traz outro sinal de oferta, promessa ou
 * compromisso; (3) toda data da oração foi escrita pela própria hóspede. Imperativo ("reserve"), oferta ("posso
 * reservar") e promessa ("ao reservar, garantimos") seguem como colisão.
 */
function isGuestDateExplanation(clause: string, today: string, guestDates: ReadonlySet<string>): boolean {
  const verbs = [...clause.matchAll(new RegExp(SUGGEST.source, "g"))];
  if (verbs.length === 0 || guestDates.size === 0) return false;
  for (const v of verbs) {
    const word = v[0];
    const before = clause.slice(0, v.index ?? 0);
    if (!SUBORDINATE_GERUND.test(word) && !SUBORDINATE_BEFORE.test(before)) return false;
  }
  if (COMMITMENT_IN_CLAUSE.test(clause)) return false;
  let any = false;
  const spans: Array<[number, number]> = [];
  for (const m of clause.matchAll(DATE_MENTION)) {
    const day = Number(m[1] ?? m[3] ?? m[5]);
    const monthRaw = m[2] ?? m[4] ?? (m[6] ? String(MONTHS.indexOf(m[6]) + 1) : null);
    const date = resolveDate(day, monthRaw ? Number(monthRaw) : null, today);
    if (!date || !guestDates.has(date)) return false;
    spans.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
    any = true;
  }
  // Dias soltos em enumerações e intervalos ("noites de 27 e 28 de dezembro", "de 27 a 29"): cada um precisa estar
  // entre as datas da hóspede. Número que não dá para interpretar com segurança ⇒ a isenção não vale.
  for (const m of clause.matchAll(/\b(\d{1,2})\b/g)) {
    const at = m.index ?? 0;
    if (spans.some(([a, b]) => at >= a && at < b)) continue;
    const after = clause.slice(at + m[0].length, at + m[0].length + 14);
    const beforeTxt = clause.slice(Math.max(0, at - 14), at);
    if (/^\s*(h\b|hs\b|horas?\b|:|noites?\b|diarias?\b|pessoas?\b|hospedes?\b|adultos?\b|criancas?\b|dias?\b)/.test(after)) continue; // hora, quantidade
    if (/(\bas|\bdas|\bate as|a partir das|apos as|r\$)\s*$/.test(beforeTxt)) continue; // "às 11", "R$ 20"
    const day = Number(m[1]);
    const date = resolveDate(day, null, today);
    if (!date || !guestDates.has(date)) return false;
    any = true;
  }
  return any;
}

/**
 * Noites ocupadas que a resposta SUGERE reservar, selecionar ou estender (caso Gleison: "reserve incluindo a
 * diária com saída no dia 21" com outro check-in no dia 20). Só datas explícitas (dia N, N/M, N de mês) dentro da
 * janela consultada; orações que negam ou informam ocupação não contam. Sem calendário ⇒ nada a conferir.
 *
 * M7.5.20 (fatos de data, 25/12/2026): o dia que FECHA um período ("de 26 a 29") é a saída, nunca uma noite. Se houver
 * outra entrada nesse dia, o que se confere são as noites do período. Noite da própria reserva confirmada nunca é de
 * terceiro, e repetir as datas exatas de uma reserva do hóspede não é sugestão. Só relaxa: nenhuma resposta que passava
 * passa a ser barrada por esta leitura.
 */
export function findCalendarCollisions(reply: string, occ: CollisionCalendar | null | undefined): string[] {
  return [...new Set(accusedClauses(reply, occ, false).flatMap((a) => a.nights))].sort();
}

/** O recorte do calendário que a conferência de noites lê. */
export type CollisionCalendar = Pick<PropertyCalendarOccupancy, "occupiedRanges" | "today" | "windowStart" | "windowEnd"> &
  Partial<Pick<PropertyCalendarOccupancy, "alternatives" | "stayEdges" | "mentionedDates" | "ownConfirmedStay" | "ownElsewhere">>;

/** Oração que a leitura por palavras acusa, com as noites de terceiro que ela alcança. */
export interface AccusedClause {
  /** Texto normalizado (sem acento, minúsculas), só para comparar trechos na memória do turno. Nunca vai ao rastro. */
  clause: string;
  nights: string[];
}

/**
 * M7.5.20, parte 2: as orações acusadas, uma a uma. `wholePeriod` confere também as noites do MEIO de um período escrito
 * ("de 27 a 30" com a noite de 28 ocupada), que `findCalendarCollisions` não acusa quando o dia da saída está livre.
 */
export function accusedClauses(reply: string, occ: CollisionCalendar | null | undefined, wholePeriod: boolean): AccusedClause[] {
  if (!occ || !reply) return [];
  const out: AccusedClause[] = [];
  const altNames = portfolioNamePatterns(occ);
  const own = occ.ownConfirmedStay;
  // noite de reserva consecutiva do próprio hóspede: falar dela (continuidade) não é sugerir noite de terceiro
  const taken = (night: string) =>
    // só o que foi consultado: fora da janela não se afirma nada (nem colisão)
    night >= occ.windowStart &&
    night <= occ.windowEnd &&
    !(own && own.checkin <= night && night < own.checkout) &&
    occ.occupiedRanges.some((r) => !r.sameGuest && r.checkin <= night && night < r.checkout);
  const nightsBefore = (start: string | null, end: string) => {
    const nights: string[] = [];
    if (start) for (let d = start; d < end; d = addDays(d, 1)) if (taken(d)) nights.push(d);
    return nights;
  };
  const isOwnReservation = (checkin: string, checkout: string) =>
    (own?.checkin === checkin && own.checkout === checkout) ||
    occ.occupiedRanges.some((r) => r.ownGuest && r.checkin === checkin && r.checkout === checkout);
  for (const clause of norm(reply).split(/[.!?;\n]+/)) {
    if (!SUGGEST.test(clause) || DENIES.test(clause)) continue;
    // a oração fala de OUTRA acomodação do portfólio (consultada e livre): não é o calendário deste imóvel
    if (altNames.some((re) => re.test(clause))) continue;
    // a oração fala da reserva do PRÓPRIO hóspede em outra acomodação: as datas são dela, não deste calendário
    if (isOwnStayElsewhere(clause, occ)) continue;
    // M7.5.20: explicação da mecânica das noites com as datas da PRÓPRIA hóspede (verbo subordinado, sem compromisso)
    if (isGuestDateExplanation(clause, occ.today, new Set((occ.mentionedDates ?? []).map((d) => d.date)))) continue;
    let hits: string[] = [];
    for (const m of clause.matchAll(DATE_MENTION)) {
      const day = Number(m[1] ?? m[3] ?? m[5]);
      const monthRaw = m[2] ?? m[4] ?? (m[6] ? String(MONTHS.indexOf(m[6]) + 1) : null);
      const date = resolveDate(day, monthRaw ? Number(monthRaw) : null, occ.today);
      if (!date) continue;
      const before = clause.slice(0, m.index ?? 0);
      const start = periodStartBefore(before, date, occ.today);
      if (start && isOwnReservation(start, date)) {
        hits = hits.filter((h) => h !== start); // "26/12 a 29/12": a entrada já lida faz parte da mesma citação
        continue;
      }
      if (EXIT_BEFORE.test(before)) {
        const last = addDays(date, -1);
        if (taken(last)) hits.push(last);
        if (wholePeriod) hits.push(...nightsBefore(start ?? entryBeforeExit(before, date), date));
      } else if (wholePeriod && !taken(date) && (start !== null || EXIT_LINKED.test(before))) {
        hits.push(...nightsBefore(start ?? entryBeforeExit(before, date), date));
      } else if (taken(date)) {
        const isExit = start !== null || EXIT_LINKED.test(before);
        if (!isExit) hits.push(date);
        else for (let d = start ?? entryBeforeExit(before, date) ?? addDays(date, -1); d < date; d = addDays(d, 1)) if (taken(d)) hits.push(d);
      }
    }
    if (hits.length) out.push({ clause, nights: [...new Set(hits)].sort() });
  }
  return out;
}

type WithAlternatives = Partial<Pick<PropertyCalendarOccupancy, "alternatives" | "stayEdges">> | null | undefined;

/** Toda alternativa que `calendarFactPayload` entrega: a do período pedido e as das noites vizinhas. */
export function calendarAlternatives(occ: WithAlternatives): PortfolioAlternative[] {
  return [...(occ?.alternatives ?? []), ...(occ?.stayEdges?.before?.alternatives ?? []), ...(occ?.stayEdges?.after?.alternatives ?? [])];
}

/** Imóveis do portfólio que o calendário achou livres (alternativas do período e das noites vizinhas), sem repetir. */
export function portfolioCandidateIds(occ: WithAlternatives, max = 2): string[] {
  const out: string[] = [];
  for (const a of calendarAlternatives(occ)) {
    if (a.propertyId && !out.includes(a.propertyId)) out.push(a.propertyId);
    if (out.length >= max) break;
  }
  return out;
}

/** Padrões do nome das alternativas do portfólio ("Studio n° 101 ..." ⇒ "studio 101", "studio n 101"). */
function portfolioNamePatterns(occ: Partial<Pick<PropertyCalendarOccupancy, "alternatives" | "stayEdges">>): RegExp[] {
  return calendarAlternatives(occ).flatMap((a) => namePattern(a.name) ?? []);
}

/** Como o nome de uma acomodação aparece na oração ("Studio n° 101 ..." ⇒ "studio 101", "studio n 101"). */
function namePattern(name: string): RegExp | null {
  const m = /^([a-z]+)\W+(?:n\W*)?(\d+)\b/.exec(norm(name));
  if (m) return new RegExp(String.raw`\b${m[1]}\W+(?:n\W*)?${m[2]}\b`);
  const whole = norm(name).trim();
  return whole ? new RegExp(whole.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) : null;
}

/**
 * Troca de acomodação (01/01/2027): a oração cita pelo nome a acomodação em que ESTE hóspede tem reserva confirmada e
 * toda data escrita nela cai dentro dessa reserva. Data fora dela, outra acomodação ou reserva não comprovada seguem
 * conferidas no calendário deste imóvel.
 */
function isOwnStayElsewhere(clause: string, occ: CollisionCalendar): boolean {
  return (occ.ownElsewhere ?? []).some((s) => {
    if (!namePattern(s.name)?.test(clause)) return false;
    return [...clause.matchAll(DATE_MENTION)].every((m) => {
      const monthRaw = m[2] ?? m[4] ?? (m[6] ? String(MONTHS.indexOf(m[6]) + 1) : null);
      const date = resolveDate(Number(m[1] ?? m[3] ?? m[5]), monthRaw ? Number(monthRaw) : null, occ.today);
      return date !== null && date >= s.checkin && date <= s.checkout;
    });
  });
}

// ─────────────── recorte enxuto para o prompt (diretiva 11/11/2026: menos tokens, resumo determinístico) ───────────────

/** Datas explícitas citadas num texto (dia N, N/M, N de mês), resolvidas a partir de `today`. */
export function extractMentionedDates(text: string, today: string): string[] {
  const out = new Set<string>();
  for (const m of norm(text ?? "").matchAll(DATE_MENTION)) {
    const day = Number(m[1] ?? m[3] ?? m[5]);
    const monthRaw = m[2] ?? m[4] ?? (m[6] ? String(MONTHS.indexOf(m[6]) + 1) : null);
    const d = resolveDate(day, monthRaw ? Number(monthRaw) : null, today);
    if (d) out.add(d);
  }
  return [...out].sort();
}

/** O fato `ctx:calendario_ocupacao` (só datas; nada de outros hóspedes). */
export function calendarFactValue(occ: PropertyCalendarOccupancy): Record<string, unknown> {
  return {
    status: "consultado",
    hoje: occ.today,
    janela: { de: occ.windowStart, ate: occ.windowEnd },
    intervalos_ocupados: occ.occupiedRanges.map((r) => ({
      entrada: r.checkin,
      saida: r.checkout,
      tipo: r.sameGuest
        ? "reserva_consecutiva_do_mesmo_hospede"
        : r.ownGuest
          ? "outra_reserva_do_mesmo_hospede"
          : r.status === "confirmed"
            ? "reserva_confirmada"
            : "bloqueio",
    })),
    dias_com_outro_checkin: [...occ.sameDayTurnovers],
    ...(occ.stay
      ? {
          estadia: {
            entrada: occ.stay.checkin,
            saida: occ.stay.checkout,
            outra_saida_no_dia_da_entrada: occ.stay.sameDayDepartureOnCheckin,
            outra_entrada_no_dia_da_saida: occ.stay.sameDayArrivalOnCheckout,
            prorrogacao_livre: occ.stay.isExtensionAvailable,
            ...(occ.stay.consecutiveOwn?.length
              ? {
                  reservas_consecutivas_do_mesmo_hospede: occ.stay.consecutiveOwn.map((r) => ({ entrada: r.checkin, saida: r.checkout })),
                  estadia_continua: { de: occ.stay.continuousFrom, ate: occ.stay.continuousUntil },
                }
              : {}),
          },
        }
      : {}),
    ...(occ.mentionedDates.length
      ? {
          datas_citadas: occ.mentionedDates.map((m) => ({
            data: m.date,
            noite_ocupada: m.nightOccupied,
            outro_checkin_no_dia: m.otherCheckinOnDay,
            ...(m.ownChainNight ? { noite_do_proprio_hospede: true } : {}),
          })),
        }
      : {}),
    ...(occ.requested ? { periodo_consultado: periodFactValue(occ.requested) } : {}),
    ...(occ.dateChange ? { alteracao_de_datas_simulada: dateChangeFactValue(occ.dateChange) } : {}),
    ...(occ.nearestWindows
      ? {
          datas_livres_mais_proximas_neste_imovel: occ.nearestWindows.map((w) => ({ entrada: w.checkin, saida: w.checkout, noites: w.nights })),
        }
      : {}),
    ...(occ.newInquiry ? { nova_consulta: true } : {}),
    ...(occ.approximateHere
      ? { datas_aproximadas_neste_imovel: { entrada: occ.approximateHere.checkin, saida: occ.approximateHere.checkout, noites: occ.approximateHere.nights } }
      : {}),
    // o portfólio foi (ou não) consultado: sem consulta, a IA não sabe se há outra acomodação e não pode negar
    ...(occ.requested && occ.requested.bookable !== "sim"
      ? { portfolio_consultado: occ.alternatives === undefined || occ.alternatives === null ? "nao" : "sim" }
      : {}),
    ...(occ.alternatives
      ? {
          alternativas_portfolio: occ.alternatives.map((a) => ({
            acomodacao: a.name,
            link_airbnb: a.url,
            camada: a.tier ?? "mesmo_proprietario",
            periodo: a.exact === false ? "aproximado" : "exato",
            entrada: a.checkin,
            saida: a.checkout,
            noites: a.nights,
            minimo_noites: a.minNights,
            capacidade_hospedes: a.maxGuests ?? null,
            quartos: a.bedrooms ?? null,
            ...(typeof a.avgNightly === "number" ? { diaria_media_real: a.avgNightly } : {}),
            situacao: "livre e reservável nessas datas",
          })),
        }
      : {}),
    ...(occ.stayEdges && (occ.stayEdges.before || occ.stayEdges.after)
      ? {
          antecipar_ou_prorrogar: Object.fromEntries(
            (
              [
                ["noite_antes_da_entrada", occ.stayEdges.before],
                ["noite_da_saida", occ.stayEdges.after],
              ] as const
            )
              .filter(([, e]) => e)
              .map(([k, e]) => [
                k,
                {
                  noite: e!.checkin,
                  livre_neste_imovel: e!.freeHere,
                  ...(e!.alternatives && e!.alternatives.length
                    ? {
                        alternativas_portfolio: e!.alternatives.map((a) => ({
                          acomodacao: a.name,
                          link_airbnb: a.url,
                          entrada: a.checkin,
                          saida: a.checkout,
                          minimo_noites: a.minNights,
                          capacidade_hospedes: a.maxGuests ?? null,
                          quartos: a.bedrooms ?? null,
                          situacao:
                            a.meetsMinNights === false
                              ? `noite livre, mas abaixo do mínimo de ${a.minNights} noites do anúncio: pode oferecer, e a liberação dessa noite avulsa fica com a equipe (handoff)`
                              : "livre e reservável",
                        })),
                      }
                    : {}),
                },
              ]),
          ),
        }
      : {}),
    leitura: "noite D ocupada se entrada <= D < saida; fora dos intervalos = livre no nosso calendário (a plataforma tem a palavra final); fora da janela, não se sabe",
  };
}

const CALENDAR_BLOCK_TEXT: Record<CalendarBlock, string> = {
  fechado_para_chegada: "o anúncio não aceita chegada nessa data",
  fechado_para_saida: "o anúncio não aceita saída nessa data",
  venda_fechada: "o anúncio está fechado para reserva em noite do período",
};

const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Recorte do período pedido para o prompt: status claro por noite, mínimo de noites e se dá para reservar. */
export function periodFactValue(p: PeriodAssessment): Record<string, unknown> {
  // agrupa noites seguidas com o mesmo status: "18/11: LIVRE; 19/11 a 23/11: OCUPADO"
  const parts: string[] = [];
  let i = 0;
  while (i < p.nightStatus.length) {
    let j = i;
    while (j + 1 < p.nightStatus.length && p.nightStatus[j + 1]!.status === p.nightStatus[i]!.status) j += 1;
    const label = p.nightStatus[i]!.status === "livre" ? "LIVRE" : "OCUPADO";
    parts.push(i === j ? `noite de ${br(p.nightStatus[i]!.date)}: ${label}` : `noites de ${br(p.nightStatus[i]!.date)} a ${br(p.nightStatus[j]!.date)}: ${label}`);
    i = j + 1;
  }
  return {
    entrada: p.checkin,
    saida: p.checkout,
    noites: p.nights,
    noites_status: parts.join("; "),
    minimo_noites_na_chegada: p.minNights ?? "desconhecido",
    cumpre_minimo: p.meetsMinNights ?? "desconhecido",
    reservavel_neste_anuncio: p.bookable,
    ...(p.minNightsOrigin ? { origem_do_minimo: p.minNightsOrigin === "calendario_dinamico" ? "calendário do anúncio para essa data" : "regra geral do anúncio" } : {}),
    ...(p.dynamicState === "contraditoria"
      ? { regras_de_estadia_no_calendario: "o calendário traz regras diferentes para essa data: não afirme o mínimo de noites; confirme pela plataforma" }
      : p.dynamicState === "desatualizada"
        ? { regras_de_estadia_no_calendario: "calendário do anúncio sem sincronização recente: o mínimo vem da regra geral e a plataforma tem a palavra final" }
        : p.dynamicState === "falha_de_leitura"
          ? { regras_de_estadia_no_calendario: "não foi possível ler o calendário do anúncio agora: o mínimo vem da regra geral, só como referência; não confirme a reserva, a plataforma tem a palavra final" }
          : {}),
    ...(p.divergentCalendarBlocks?.length
      ? { restricoes_incertas: `o calendário traz regras diferentes para essas datas (${p.divergentCalendarBlocks.map((b) => CALENDAR_BLOCK_TEXT[b]).join("; ")}): não confirme; a plataforma tem a palavra final` }
      : {}),
    ...(p.calendarBlocks?.length ? { motivo_nao_reservavel: p.calendarBlocks.map((b) => CALENDAR_BLOCK_TEXT[b]).join("; ") } : {}),
    ...(p.platformAccepted ? { regras_de_estadia: "datas da própria consulta: o Airbnb já as aceitou com as regras vigentes" } : {}),
  };
}

/** Fato da simulação de alteração (M7.5.7.2): o resultado e a autoridade, nunca uma aprovação. */
export function dateChangeFactValue(d: DateChangeSimulation): Record<string, unknown> {
  const rule = d.houseRule ?? "desconhecida";
  // regra da casa (Pilar 4.5, mantida pelo titular em 17/12/2026): prazo de cancelamento encerrado = não dá para alterar
  const base = {
    natureza: "simulacao_de_alteracao_da_reserva_atual",
    quem_decide: "o anfitriao, na plataforma",
    alteracao_permitida_pela_regra_da_casa: rule === "permitida" ? "sim" : rule === "bloqueada" ? "nao" : "desconhecido",
    regra_da_casa:
      rule === "bloqueada"
        ? "o prazo de cancelamento sem custo está encerrado: alterar as datas não é possível; não diga que dá para mudar nem que as datas novas cabem, nem oriente a pedir"
        : rule === "permitida"
          ? "o prazo de cancelamento sem custo está aberto: a alteração pode ser pedida pela plataforma"
          : "não foi possível confirmar o prazo de cancelamento sem custo: não diga que dá para mudar as datas",
  };
  if (rule === "bloqueada") return { ...base, entrada: d.status === "avaliado" ? d.assessment.checkin : d.checkin, saida: d.status === "avaliado" ? d.assessment.checkout : d.checkout };
  if (d.status === "desconhecido")
    return {
      ...base,
      entrada: d.checkin,
      saida: d.checkout,
      noites: d.nights,
      reservavel_neste_anuncio: "desconhecido",
      observacao: "não foi possível avaliar essas datas agora: não diga que estão livres nem que não cabem",
    };
  const a = d.assessment;
  return {
    ...base,
    ...periodFactValue(a),
    noites_da_reserva_atual: "desconsideradas (são do próprio hóspede)",
    ...(d.ongoingStay ? { estadia_em_curso: "mantém a entrada original" } : {}),
    observacao:
      a.bookable === "sim" && rule === "permitida"
        ? "pelas regras do anúncio essas datas cabem; isso não aprova nem confirma a alteração"
        : a.bookable === "sim"
          ? "o calendário não impede, mas a regra da casa não está confirmada: não diga que dá para mudar"
        : a.bookable === "nao"
          ? "pelas regras do anúncio essas datas não cabem como estão (veja o motivo); não diga que estão livres"
          : "não dá para concluir pelas regras do anúncio; não diga que as datas estão livres",
  };
}

/** Distância máxima (dias) para procurar datas alternativas no próprio imóvel. */
export const NEAREST_WINDOW_MAX_SHIFT_DAYS = 21;

/**
 * Janelas do MESMO tamanho do período pedido, reserváveis neste imóvel (noites livres + regras do anúncio), as mais
 * próximas primeiro (empate: a mais cedo), sem repetir o próprio período. Pura. Fonte: calendário + regras do anúncio.
 */
export function nearestBookableWindows(
  occ: Pick<PropertyCalendarOccupancy, "occupiedRanges" | "today">,
  period: RequestedPeriod,
  rules: StayRules | null | undefined,
  max = 2,
  maxShift = NEAREST_WINDOW_MAX_SHIFT_DAYS,
): RequestedPeriod[] {
  if (!rules) return [];
  const shift = (d: string, n: number) => {
    const x = new Date(`${d}T00:00:00Z`);
    x.setUTCDate(x.getUTCDate() + n);
    return x.toISOString().slice(0, 10);
  };
  const out: RequestedPeriod[] = [];
  for (let k = 1; k <= maxShift && out.length < max; k++) {
    for (const dir of [-1, 1]) {
      if (out.length >= max) break;
      const checkin = shift(period.checkin, dir * k);
      if (checkin < occ.today) continue;
      const cand: RequestedPeriod = { checkin, checkout: shift(checkin, period.nights), nights: period.nights };
      if (assessPeriod(occ, cand, rules).bookable === "sim") out.push(cand);
    }
  }
  return out;
}

/** Até quantos dias a entrada e a saída podem mudar num período "aproximado" (26/11/2026, caso Izabela). */
export const APPROX_SHIFT_DAYS = 2;

/**
 * O período reservável mais parecido com o pedido: entrada e saída até `maxShift` dias antes ou depois, com pelo
 * menos uma noite em comum com o pedido (ex.: pediu 27→01, o anúncio tem 28→01). Prefere a menor mudança, depois o
 * número de noites mais próximo do pedido e, por fim, mais noites em comum. Regra desconhecida ⇒ `null`. Pura.
 */
export function approximateBookableWindow(
  occ: Pick<PropertyCalendarOccupancy, "occupiedRanges" | "today">,
  period: RequestedPeriod,
  rules: StayRules | null | undefined,
  maxShift = APPROX_SHIFT_DAYS,
): RequestedPeriod | null {
  if (!rules) return null;
  let best: { p: RequestedPeriod; score: [number, number, number] } | null = null;
  for (let s1 = -maxShift; s1 <= maxShift; s1++) {
    for (let s2 = -maxShift; s2 <= maxShift; s2++) {
      if (s1 === 0 && s2 === 0) continue;
      const checkin = addDays(period.checkin, s1);
      const checkout = addDays(period.checkout, s2);
      const nights = daysBetween(checkin, checkout);
      if (nights < 1 || checkin < occ.today) continue;
      const overlap = daysBetween(checkin > period.checkin ? checkin : period.checkin, checkout < period.checkout ? checkout : period.checkout);
      if (overlap < 1) continue;
      const cand: RequestedPeriod = { checkin, checkout, nights };
      if (assessPeriod(occ, cand, rules).bookable !== "sim") continue;
      const score: [number, number, number] = [Math.abs(s1) + Math.abs(s2), Math.abs(nights - period.nights), -overlap];
      if (!best || score[0] < best.score[0] || (score[0] === best.score[0] && (score[1] < best.score[1] || (score[1] === best.score[1] && score[2] < best.score[2]))))
        best = { p: cand, score };
    }
  }
  return best?.p ?? null;
}

/** Diária média do período a partir das diárias reais por noite; falta uma noite ⇒ `null` (nunca estimada). Pura. */
export function averageNightly(prices: ReadonlyMap<string, number> | null | undefined, period: RequestedPeriod): number | null {
  if (!prices) return null;
  let sum = 0;
  for (let d = period.checkin; d < period.checkout; d = addDays(d, 1)) {
    const v = prices.get(d);
    if (typeof v !== "number" || !(v > 0)) return null;
    sum += v;
  }
  return period.nights > 0 ? Math.round(sum / period.nights) : null;
}

/**
 * Ocupação do calendário do imóvel do turno (11/11/2026, caso Gleison + diretivas de calendário dinâmico).
 * Somente leitura, projeções fechadas: reservas só com `RESERVATION_COLUMNS` (id, imóvel, status, origem, datas;
 * nenhum nome, contato, valor ou texto de outro hóspede) e, da própria conversa, só o texto das últimas mensagens
 * do hóspede, para achar as DATAS citadas (nunca vai ao modelo por aqui).
 *
 * Janela dinâmica (`calendarWindow`): estadia ⇒ véspera da entrada até 3 dias após a saída; datas citadas ⇒ o
 * intervalo citado, mesmo meses à frente; nada disso ⇒ próximos 14 dias. O imóvel vem SEMPRE do turno validado.
 * Anúncios gêmeos (`channex_twin_links`) não têm imóvel próprio no ConciergeIA: as reservas deles já entram no
 * `property_id` do imóvel principal (conferido em produção em 11/11/2026), então o filtro por imóvel cobre a
 * unidade física inteira. Erro de leitura lança (o builder trata como indisponível; a IA não presume livre).
 */
import { buildPropertyComplex } from "@/lib/guest-ai/property-complex";
import { loadAccountUnits } from "./property-complex.server";
import { assertIssued } from "@/lib/guest-ai/trust";
import { amenityMatches, emptyFunnel, type PortfolioFunnel } from "@/lib/guest-ai/portfolio-funnel";
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import {
  addDays as addDaysPure,
  approximateBookableWindow,
  APPROX_SHIFT_DAYS,
  assessPeriod,
  assessDateChange,
  type DateChangeSimulation,
  averageNightly,
  buildOccupancy,
  calendarWindow,
  extractMentionedDates,
  extractRequestedPeriod,
  isNightOccupied,
  nearestBookableWindows,
  NEAREST_WINDOW_MAX_SHIFT_DAYS,
  parseStayRules,
  buildDynamicRestrictions,
  DYNAMIC_STALE_AFTER_HOURS,
  DYNAMIC_READ_FAILED,
  type DynamicRestrictionRow,
  type DynamicRestrictions,
  type CalendarRow,
  type PeriodAssessment,
  type PortfolioAlternative,
  type PropertyCalendarOccupancy,
  type RequestedPeriod,
  type StayEdgeNight,
  type StayRules,
} from "@/lib/guest-ai/calendar-occupancy";
import { effectiveListingSettings } from "@/lib/listing-writeback";
import { abortableDb, getGuestAiDb, type GuestAiDb } from "./client.server";
import type { PortfolioListing, PortfolioQuery, PortfolioSearchResult } from "@/lib/guest-ai/tools/contracts";
import {
  CALENDAR_GUEST_TEXT_COLUMNS,
  LISTING_STAY_RULE_COLUMNS,
  PORTFOLIO_DETAIL_COLUMNS,
  PORTFOLIO_PROPERTY_COLUMNS,
  RESERVATION_COLUMNS,
  cols,
  CALENDAR_RESTRICTION_COLUMNS,
} from "./projections";
import { publicPropertyTitle } from "./public-title";

/** Quantas alternativas do portfólio vão ao modelo, no máximo, POR CAMADA (mesmo proprietário · outros). */
export const PORTFOLIO_MAX_ALTERNATIVES = 3;
/**
 * M7.5.6 (parecer do GPT, 17/12): tetos das leituras do portfólio. Leitura que CHEGA ao teto não prova que o conjunto
 * terminou ⇒ o portfólio inteiro vira indisponível (`null`), nunca um funil ou motivo publicado como completo.
 */
export const PORTFOLIO_READ_LIMITS = { properties: 200, listings: 400, reservations: 1000, details: 200 } as const;
/** A leitura devolveu menos linhas que o teto (prova de que terminou)? */
const readComplete = (rows: unknown, limit: number): boolean => Array.isArray(rows) && rows.length < limit;

/** Diárias reais por noite de um anúncio (calendário do Airbnb). `null` = não lidas (nada é estimado). */
export type NightlyPriceFetcher = (
  listing: { channelId: string; listingId: string },
  start: string,
  end: string,
) => Promise<ReadonlyMap<string, number> | null>;

const defaultPrices: NightlyPriceFetcher = async (l, start, end) =>
  (await import("@/lib/airbnb-host-api.server")).fetchAirbnbNightlyPrices(l.channelId, l.listingId, start, end);

type ListingRuleRow = {
  property_id: string | null;
  airbnb_listing_id: string | null;
  channex_channel_id?: string | null;
  sync_paused_at: string | null;
  not_found_at: string | null;
  availability_rule: unknown;
  live_availability_rules?: unknown;
};

/** Regras do anúncio ATIVO do imóvel (primeiro sem pausa nem "não encontrado"). Falha ⇒ `null` (desconhecida). */
function rulesFrom(rows: readonly ListingRuleRow[], propertyId: string): { rules: StayRules | null; listingId: string | null; channelId: string | null } {
  const row = rows.find((r) => r.property_id === propertyId && !r.sync_paused_at && !r.not_found_at);
  // a mesma leitura do Dossiê: cópia do canal com a leitura ao vivo do Airbnb por cima
  const current = row
    ? effectiveListingSettings({ availability_rule: row.availability_rule, live_listing: { availability_rules: row.live_availability_rules } })
    : null;
  return { rules: current ? parseStayRules(current["availability_rule"]) : null, listingId: row?.airbnb_listing_id ?? null, channelId: row?.channex_channel_id ?? null };
}

/** Página da leitura do calendário dinâmico e teto de páginas (acima dele a leitura não se prova completa). */
export const DYNAMIC_PAGE_SIZE = 1000;
export const DYNAMIC_MAX_PAGES = 21; // 20 páginas cheias + a vazia que prova o fim

/**
 * Calendário DINÂMICO por data (M7.5.5): restrições de `channex_calendar_import` dos imóveis no intervalo, lidas por
 * paginação determinística até a página incompleta, mais a prova de sincronização viva de CADA imóvel. Leitura que
 * falha, ou que passa do teto sem se provar completa, marca os imóveis com `DYNAMIC_READ_FAILED`: o período nunca sai
 * confirmado (parecer do GPT, PR 442). Leitura bem-sucedida sem linhas = ausente (regra do anúncio).
 */
async function loadDynamicRestrictions(
  db: GuestAiDb,
  propertyIds: readonly string[],
  from: string,
  to: string,
  now: Date,
): Promise<Map<string, DynamicRestrictions>> {
  const out = new Map<string, DynamicRestrictions>();
  if (propertyIds.length === 0) return out;
  const failAll = () => {
    for (const pid of propertyIds) out.set(pid, DYNAMIC_READ_FAILED);
    return out;
  };
  try {
    const cutoff = new Date(now.getTime() - DYNAMIC_STALE_AFTER_HOURS * 3_600_000).toISOString();
    // avança pelo número de linhas RECEBIDAS e só termina numa página vazia: um limite de linhas do servidor menor
    // que a página (max-rows do PostgREST) nunca é lido como fim. Ordem total = chave primária (rate_plan_id, date).
    const readAll = async (): Promise<DynamicRestrictionRow[] | null> => {
      const all: DynamicRestrictionRow[] = [];
      for (let page = 0; page < DYNAMIC_MAX_PAGES; page++) {
        const res = await db
          .from("channex_calendar_import")
          .select(cols(CALENDAR_RESTRICTION_COLUMNS))
          .in("property_id", propertyIds as string[])
          .gte("date", from)
          .lte("date", to)
          .order("property_id", { ascending: true })
          .order("date", { ascending: true })
          .order("rate_plan_id", { ascending: true })
          .range(all.length, all.length + DYNAMIC_PAGE_SIZE - 1);
        if (res.error || !Array.isArray(res.data)) return null;
        if (res.data.length === 0) return all;
        all.push(...(res.data as DynamicRestrictionRow[]));
      }
      return null; // passou do teto: não se prova completa
    };
    // prova de vida por imóvel (uma linha basta), sem disputar um limite comum entre imóveis
    const aliveOf = async (pid: string): Promise<boolean | null> => {
      const res = await db.from("channex_calendar_import").select("property_id").eq("property_id", pid).gte("synced_at", cutoff).limit(1);
      return res.error || !Array.isArray(res.data) ? null : res.data.length > 0;
    };
    const [rows, alive] = await Promise.all([readAll(), Promise.all(propertyIds.map(aliveOf))]);
    if (rows === null) return failAll();
    const byProp = new Map<string, DynamicRestrictionRow[]>();
    for (const r of rows) {
      if (!r.property_id) continue;
      const list = byProp.get(r.property_id) ?? [];
      list.push(r);
      byProp.set(r.property_id, list);
    }
    propertyIds.forEach((pid, i) => {
      const dyn = buildDynamicRestrictions(byProp.get(pid) ?? [], now);
      if (!dyn) return; // leitura completa sem linhas: ausente
      // sincronização viva = alguma gravação recente do imóvel (um valor antigo pode estar certo: não mudou)
      out.set(pid, alive[i] === null ? DYNAMIC_READ_FAILED : { ...dyn, fresh: alive[i] === true });
    });
  } catch {
    return failAll();
  }
  return out;
}

/** Regras do anúncio com o calendário dinâmico do intervalo (se houver). */
function withDynamic(rules: StayRules | null, dyn: DynamicRestrictions | undefined): StayRules | null {
  return rules && dyn ? { ...rules, dynamic: dyn } : rules;
}

/** Link oficial do anúncio: o cadastrado no imóvel ou o montado pelo id do Airbnb (só dígitos). */
export function listingUrl(registered: string | null | undefined, listingId: string | null | undefined): string | null {
  const reg = (registered ?? "").trim();
  if (/^https:\/\/(?:www\.)?airbnb\.com(?:\.br)?\/rooms\/\d{6,24}$/.test(reg)) return reg;
  const id = (listingId ?? "").trim();
  return /^\d{6,24}$/.test(id) ? `https://www.airbnb.com.br/rooms/${id}` : null;
}

/**
 * PORTFÓLIO EM CAMADAS (16/11/2026, caso Tais; refeito em 26/11/2026, caso Izabela). Imóveis da MESMA conta, na MESMA
 * cidade, ativos, com anúncio sincronizado, link oficial e regra de estadia conhecida (nunca sugestão cega):
 *  1) camada "mesmo_proprietario": do mesmo proprietário do imóvel da conversa, primeiro;
 *  2) camada "outro_proprietario": dos demais proprietários da conta, ordenados pela diária REAL mais parecida.
 * Em cada imóvel vale o período exato; sem ele, o aproximado (entrada/saída até 2 dias, com noites em comum, ex.:
 * 27→01 vira 28→01). Grupo maior que a capacidade cadastrada não entra. Anúncios gêmeos são o mesmo imóvel (uma
 * opção, um link). Até `PORTFOLIO_MAX_ALTERNATIVES` por camada. Erro de leitura ⇒ `null`.
 */
async function fetchPortfolioAlternatives(
  db: GuestAiDb,
  turn: ValidatedTurn,
  period: RequestedPeriod,
  today: string,
  opts: {
    allowBelowMinNights?: boolean;
    partySize?: number | null;
    approximate?: boolean;
    prices?: NightlyPriceFetcher | null;
    /** Diária real do imóvel da conversa (referência de preço); lida em paralelo. */
    ownAvgNightly?: number | null | Promise<number | null>;
    /**
     * M7.5.6: o que a pessoa pediu além de datas e grupo (quartos, comodidade), filtrado ANTES da disponibilidade,
     * para o funil ser cumulativo e o teto por camada não esconder a unidade que tem o pedido.
     */
    request?: { minBedrooms: number | null; amenity: string | null } | null;
    /** M7.5.6: recebe as contagens do funil (unidades canônicas). Só é preenchido quando a leitura termina. */
    funnelOut?: (f: PortfolioFunnel) => void;
  } = {},
): Promise<PortfolioAlternative[] | null> {
  try {
    const props = await db
      .from("properties")
      .select(cols(PORTFOLIO_PROPERTY_COLUMNS))
      .eq("owner_id", turn.tenantId)
      .is("archived_at", null)
      .limit(PORTFOLIO_READ_LIMITS.properties);
    if (props.error || !readComplete(props.data, PORTFOLIO_READ_LIMITS.properties)) return null;
    const all = props.data as Array<{
      id: string;
      name: string | null;
      city: string | null;
      owner_contact_id?: string | null;
      airbnb_listing_url: string | null;
      airbnb_guest_count?: number | null;
      airbnb_bedroom_count?: number | null;
    }>;
    const own = all.find((p) => p.id === turn.propertyId);
    const city = (own?.city ?? "").trim().toLowerCase();
    const ownOwner = own?.owner_contact_id ?? null;
    // mesma cidade e, sabendo o tamanho do grupo, com capacidade para ele (16/11/2026: imóvel similar)
    const party = typeof opts.partySize === "number" && opts.partySize > 0 ? opts.partySize : null;
    // M7.5.6: funil cumulativo em unidades canônicas (imóveis; gêmeos não têm imóvel próprio e nunca somam)
    const funnel = emptyFunnel();
    const inCity = all.filter((p) => p.id !== turn.propertyId && city && (p.city ?? "").trim().toLowerCase() === city);
    funnel.na_cidade = inCity.length;
    // capacidade CONHECIDA e suficiente (parecer do GPT, 17/12): sabendo o grupo, unidade sem capacidade cadastrada
    // não comprova que comporta e não entra (em 17/12 nenhum imóvel ativo estava sem capacidade)
    const candidates = inCity.filter(
      (p) => party === null || (typeof p.airbnb_guest_count === "number" && p.airbnb_guest_count >= party),
    );
    funnel.comportam_o_grupo = candidates.length;
    if (candidates.length === 0) {
      opts.funnelOut?.({ ...funnel });
      return [];
    }
    const ids = candidates.map((p) => p.id);
    const approx = opts.approximate !== false && !opts.allowBelowMinNights;
    const from = approx ? addDaysPure(period.checkin, -APPROX_SHIFT_DAYS) : period.checkin;
    const to = approx ? addDaysPure(period.checkout, APPROX_SHIFT_DAYS) : period.checkout;
    const [listings, reservations, dynamic] = await Promise.all([
      db.from("property_listing_raw_data").select(cols(LISTING_STAY_RULE_COLUMNS)).in("property_id", ids).limit(PORTFOLIO_READ_LIMITS.listings),
      db
        .from("property_reservations")
        .select(cols(RESERVATION_COLUMNS))
        .in("property_id", ids)
        .in("status", ["confirmed", "blocked"])
        .gt("checkout_date", from)
        .lt("checkin_date", to)
        .limit(PORTFOLIO_READ_LIMITS.reservations),
      loadDynamicRestrictions(db, ids, from, to, new Date()),
    ]);
    if (listings.error || reservations.error) return null;
    if (!readComplete(listings.data ?? [], PORTFOLIO_READ_LIMITS.listings) || !readComplete(reservations.data ?? [], PORTFOLIO_READ_LIMITS.reservations)) return null;
    const lrows = (listings.data ?? []) as ListingRuleRow[];
    const rrows = (reservations.data ?? []) as CalendarRow[];
    type Found = PortfolioAlternative & { channelId: string | null; listingId: string | null; guests: number | null; rooms: number | null };
    // etapa "com anúncio ativo": regra de estadia conhecida (com mínimo de noites), link oficial e nome público
    type Listed = { p: (typeof candidates)[number]; rules: StayRules; url: string; name: string; listingId: string | null; channelId: string | null; occ: ReturnType<typeof buildOccupancy>; a: ReturnType<typeof assessPeriod>; minNights: number };
    const listed: Listed[] = [];
    for (const p of candidates) {
      const { rules: baseRules, listingId, channelId } = rulesFrom(lrows, p.id);
      const rules = withDynamic(baseRules, dynamic.get(p.id));
      const url = listingUrl(p.airbnb_listing_url, listingId);
      const name = publicPropertyTitle(p.name);
      if (!rules || !url || !name) continue;
      const occ = buildOccupancy(rrows, { propertyId: p.id, today, windowStart: from, windowEnd: to });
      const a = assessPeriod(occ, period, rules);
      if (a.minNights === null) continue;
      listed.push({ p, rules, url, name, listingId, channelId, occ, a, minNights: a.minNights });
    }
    funnel.com_anuncio_ativo = listed.length;
    // etapa "com o pedido": quartos e comodidade pedidos (comodidades lidas só quando pedidas; falha = indisponível)
    const req = opts.request ?? null;
    let amenitiesById: Map<string, string[]> | null = null;
    if (req?.amenity && listed.length) {
      const det = await db
        .from("properties")
        .select(cols(PORTFOLIO_DETAIL_COLUMNS))
        .eq("owner_id", turn.tenantId)
        .in("id", listed.map((l) => l.p.id))
        .limit(PORTFOLIO_READ_LIMITS.details);
      if (det.error || !readComplete(det.data, PORTFOLIO_READ_LIMITS.details)) return null;
      amenitiesById = new Map(
        (det.data as Array<{ id: string; owner_id?: string | null; airbnb_amenities?: unknown }>)
          .filter((r) => r.owner_id === turn.tenantId)
          .map((r) => [r.id, availableAmenities(r.airbnb_amenities, 120)]),
      );
    }
    const wanted = listed.filter(
      ({ p }) =>
        (req?.minBedrooms == null || (typeof p.airbnb_bedroom_count === "number" ? p.airbnb_bedroom_count : 0) >= req.minBedrooms) &&
        (!req?.amenity || amenityMatches(amenitiesById?.get(p.id) ?? [], req.amenity)),
    );
    funnel.com_o_pedido = wanted.length;
    const found: Found[] = [];
    for (const { p, rules, url, name, listingId, channelId, occ, a, minNights: listedMin } of wanted) {
      const belowMinOnly = a.allNightsFree && a.meetsMinNights === false && a.withinBookingWindow !== false && period.checkin >= today;
      let win: RequestedPeriod | null = null;
      let exact = true;
      let minNights = listedMin;
      let meetsMin = a.meetsMinNights !== false;
      if (a.bookable === "sim" || (opts.allowBelowMinNights && belowMinOnly)) win = period;
      else if (approx) {
        win = approximateBookableWindow(occ, period, rules);
        exact = false;
        if (win) {
          const w = assessPeriod(occ, win, rules);
          minNights = w.minNights ?? minNights;
          meetsMin = true;
        }
      }
      if (!win) continue;
      if (exact) funnel.livres_periodo_exato += 1;
      funnel.livres_janela_2d += 1;
      found.push({
        propertyId: p.id,
        name,
        url,
        checkin: win.checkin,
        checkout: win.checkout,
        nights: win.nights,
        minNights,
        meetsMinNights: meetsMin,
        maxGuests: typeof p.airbnb_guest_count === "number" ? p.airbnb_guest_count : null,
        bedrooms: typeof p.airbnb_bedroom_count === "number" ? p.airbnb_bedroom_count : null,
        tier: ownOwner && p.owner_contact_id === ownOwner ? "mesmo_proprietario" : "outro_proprietario",
        exact,
        avgNightly: null,
        channelId,
        listingId,
        guests: typeof p.airbnb_guest_count === "number" ? p.airbnb_guest_count : null,
        rooms: typeof p.airbnb_bedroom_count === "number" ? p.airbnb_bedroom_count : null,
      });
    }
    // diária REAL de cada opção no período dela (calendário do anúncio); sem leitura, fica sem preço (nada estimado)
    if (opts.prices && found.length) {
      const read = await Promise.all(
        found.map((f) =>
          f.channelId && f.listingId
            ? opts.prices!({ channelId: f.channelId, listingId: f.listingId }, f.checkin, addDaysPure(f.checkout, -1)).catch(() => null)
            : Promise.resolve(null),
        ),
      );
      found.forEach((f, i) => (f.avgNightly = averageNightly(read[i], f)));
    }
    const ownGuests = typeof own?.airbnb_guest_count === "number" ? own.airbnb_guest_count : null;
    const ownRooms = typeof own?.airbnb_bedroom_count === "number" ? own.airbnb_bedroom_count : null;
    const ownAvg = await Promise.resolve(opts.ownAvgNightly ?? null).catch(() => null);
    const ref = typeof ownAvg === "number" && ownAvg > 0 ? ownAvg : null;
    const priceGap = (f: Found) => (ref !== null && typeof f.avgNightly === "number" ? Math.abs(f.avgNightly - ref) / ref : Number.POSITIVE_INFINITY);
    const sizeGap = (f: Found) => (ownGuests !== null && f.guests !== null ? Math.abs(f.guests - ownGuests) : 0) + (ownRooms !== null && f.rooms !== null ? Math.abs(f.rooms - ownRooms) * 2 : 0);
    const shift = (f: Found) => Math.abs(Date.parse(f.checkin) - Date.parse(period.checkin)) / 86_400_000 + Math.abs(Date.parse(f.checkout) - Date.parse(period.checkout)) / 86_400_000;
    const sameOwner = found
      .filter((f) => f.tier === "mesmo_proprietario")
      .sort((x, y) => Number(!x.exact) - Number(!y.exact) || shift(x) - shift(y) || sizeGap(x) - sizeGap(y) || priceGap(x) - priceGap(y));
    const others = found
      .filter((f) => f.tier === "outro_proprietario")
      .sort((x, y) => priceGap(x) - priceGap(y) || Number(!x.exact) - Number(!y.exact) || shift(x) - shift(y) || sizeGap(x) - sizeGap(y));
    const strip = ({ channelId: _c, listingId: _l, guests: _g, rooms: _r, ...alt }: Found): PortfolioAlternative => alt;
    opts.funnelOut?.({ ...funnel });
    return [...sameOwner.slice(0, PORTFOLIO_MAX_ALTERNATIVES), ...others.slice(0, PORTFOLIO_MAX_ALTERNATIVES)].map(strip);
  } catch {
    return null;
  }
}

/** Comodidades principais devolvidas por imóvel na ferramenta de portfólio. */
export const PORTFOLIO_TOOL_MAX_AMENITIES = 8;

/** Nomes das comodidades DISPONÍVEIS do anúncio (formato `{ name, available }` do cadastro). Pura. */
export function availableAmenities(raw: unknown, max = PORTFOLIO_TOOL_MAX_AMENITIES): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const a of raw) {
    const r = a as Record<string, unknown> | null;
    const name = r && typeof r["name"] === "string" ? r["name"].replace(/\s+/g, " ").trim().slice(0, 60) : "";
    if (!name || r?.["available"] === false || out.includes(name)) continue;
    out.push(name);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * PORTA DA FERRAMENTA `query_portfolio` (Frente 2, 01/12/2026). Mesmas regras do portfólio do calendário
 * (`fetchPortfolioAlternatives`: mesma conta e cidade do turno validado, noites livres, mínimo do anúncio,
 * capacidade para o grupo, link oficial, período exato ou aproximado), mais o detalhe público do anúncio
 * (banheiros e comodidades). Conta e imóvel vêm SEMPRE do turno; o modelo só escolhe datas e tamanho do grupo.
 * Falha de leitura ⇒ `null` (a IA não nega alternativa por isso).
 */
export async function fetchPortfolioListings(
  turn: ValidatedTurn,
  q: PortfolioQuery,
  opts: { today: string },
  deps?: { db?: GuestAiDb; prices?: NightlyPriceFetcher | null; signal?: AbortSignal },
): Promise<PortfolioSearchResult | null> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  try {
    const base = deps?.db ?? (await getGuestAiDb());
    const db = deps?.signal ? abortableDb(base, deps.signal) : base;
    const prices: NightlyPriceFetcher | null = deps?.prices !== undefined ? deps.prices : deps?.db ? null : defaultPrices;
    const nights = Math.round((Date.parse(q.checkout) - Date.parse(q.checkin)) / 86_400_000);
    let funnel: PortfolioFunnel | null = null;
    const alts = await fetchPortfolioAlternatives(db, turn, { checkin: q.checkin, checkout: q.checkout, nights }, opts.today, {
      partySize: q.guests,
      prices,
      request: { minBedrooms: q.minBedrooms ?? null, amenity: q.amenity?.trim() ? q.amenity.trim() : null },
      funnelOut: (f) => (funnel = f),
    });
    if (alts === null) return null;
    if (alts.length === 0) return { listings: [], funnel };
    const det = await db
      .from("properties")
      .select(cols(PORTFOLIO_DETAIL_COLUMNS))
      .eq("owner_id", turn.tenantId)
      .in("id", alts.map((a) => a.propertyId).filter((id): id is string => !!id))
      .limit(50);
    const rows = det.error || !Array.isArray(det.data) ? [] : (det.data as Array<{ id: string; owner_id?: string | null; airbnb_bathroom_count?: number | null; airbnb_amenities?: unknown }>);
    const byId = new Map(rows.filter((r) => r.owner_id === turn.tenantId).map((r) => [r.id, r]));
    // áreas externas de cada alternativa (piscina do condomínio × da casa): unidades da conta no mesmo endereço
    const units = await loadAccountUnits(db, turn.tenantId).catch(() => null);
    const complexOf = (id: string | null | undefined) => {
      const self = id && units ? units.find((u) => u.id === id) : undefined;
      const c = self && units ? buildPropertyComplex(self, units) : null;
      return c ? { units: c.units, outdoorAreas: c.outdoorAreas } : null;
    };
    const listings = alts.map((a): PortfolioListing => {
      const d = a.propertyId ? byId.get(a.propertyId) : undefined;
      return {
        // Etapa 2.1B · Fase 2: id canônico (interno; `projectPortfolio` nunca o projeta ao modelo)
        propertyId: a.propertyId ?? null,
        name: a.name,
        url: a.url,
        checkin: a.checkin,
        checkout: a.checkout,
        nights: a.nights,
        exactPeriod: a.exact !== false,
        minNights: a.minNights,
        maxGuests: a.maxGuests ?? null,
        bedrooms: a.bedrooms ?? null,
        bathrooms: typeof d?.airbnb_bathroom_count === "number" ? d.airbnb_bathroom_count : null,
        amenities: availableAmenities(d?.airbnb_amenities),
        sameOwner: a.tier === "mesmo_proprietario",
        avgNightly: typeof a.avgNightly === "number" ? a.avgNightly : null,
        allAmenities: availableAmenities(d?.airbnb_amenities, 120),
        complex: complexOf(a.propertyId),
      };
    });
    return { listings, funnel };
  } catch {
    return null;
  }
}

/** Quantas mensagens recentes do hóspede são lidas para achar datas citadas. */
export const CALENDAR_GUEST_TEXT_MESSAGES = 6;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Só o id do hóspede no canal sai de `guest_contacts` (nada de telefone ou e-mail). */
const GUEST_ID_COLUMN = "ota_guest_id:guest_contacts->>ota_guest_id";

export async function fetchPropertyOccupancy(
  turn: ValidatedTurn,
  opts: { today: string; guestTexts?: readonly string[]; inquiryPeriod?: RequestedPeriod | null; partySize?: number | null },
  deps?: { db?: GuestAiDb; prices?: NightlyPriceFetcher | null },
): Promise<PropertyCalendarOccupancy> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  const db = deps?.db ?? (await getGuestAiDb());
  // diárias reais: no banco injetado (teste) só com leitor injetado; em produção, o calendário do Airbnb
  const prices: NightlyPriceFetcher | null = deps?.prices !== undefined ? deps.prices : deps?.db ? null : defaultPrices;

  // 1) estadia da conversa (só se for do MESMO imóvel)
  let stay: { checkin: string; checkout: string } | null = null;
  let stayCancelled = false;
  // identidade do hóspede da estadia (só o id do canal, nunca os contatos) para reconhecer reservas consecutivas dele
  let stayGuest: { id: string; source: string | null } | null = null;
  if (turn.reservationId) {
    const { data, error } = await db.from("property_reservations").select(`${cols(RESERVATION_COLUMNS)}, ${GUEST_ID_COLUMN}`).eq("id", turn.reservationId).maybeSingle();
    if (error) throw new Error("property_calendar_lookup_failed");
    const r = (data ?? null) as CalendarRow | null;
    if (r && r.property_id === turn.propertyId && ISO_DATE.test(r.checkin_date ?? "") && ISO_DATE.test(r.checkout_date ?? "")) {
      stay = { checkin: r.checkin_date!, checkout: r.checkout_date! };
      stayCancelled = !!r.status && !["confirmed", "blocked"].includes(r.status);
      const gid = typeof r.ota_guest_id === "string" ? r.ota_guest_id.trim() : "";
      // origem desconhecida não prova "mesma origem" (parecer de 15/12): sem origem, sem continuidade
      if (r.status === "confirmed" && gid && r.source) stayGuest = { id: gid, source: r.source };
    }
  }

  // 2) datas citadas pelo hóspede nas últimas mensagens (consulta de datas futuras, mesmo meses à frente)
  let texts: readonly string[] | undefined = opts.guestTexts;
  if (!texts) {
    const { data, error } = await db
      .from("property_chat_messages")
      .select(cols(CALENDAR_GUEST_TEXT_COLUMNS))
      .eq("conversation_id", turn.conversationId)
      .eq("role", "user")
      .eq("sender_type", "guest")
      .order("created_at", { ascending: false })
      .limit(CALENDAR_GUEST_TEXT_MESSAGES);
    if (error) throw new Error("property_calendar_lookup_failed");
    texts = ((data ?? []) as Array<{ content?: unknown; is_internal_note?: unknown }>)
      .filter((m) => m.is_internal_note !== true)
      .map((m) => (typeof m.content === "string" ? m.content : ""));
  }
  // NOVA CONSULTA DE QUEM JÁ TEVE RESERVA (26/11/2026, caso Izabela): hóspede que volta pela mesma conversa pedindo
  // datas novas depois de a estadia acabar (ou de a reserva ser cancelada). A estadia deixa de valer como "estadia":
  // vira consulta (período, datas próximas, portfólio). Com reserva ATIVA, datas diferentes podem ser pedido de
  // alteração (regra própria da plataforma): nada muda.
  const askedText = texts.find((t) => extractMentionedDates(t, opts.today).length > 0);
  const asked = askedText ? extractRequestedPeriod(askedText, opts.today) : null;
  const newInquiry = !!stay && !!asked && asked.checkin >= opts.today && (stay.checkout < opts.today || stayCancelled);
  if (newInquiry) stay = null;
  // Consulta do Airbnb (15/11/2026): o período já escolhido pelo hóspede entra como datas de interesse.
  const inquiryPeriod =
    !stay && opts.inquiryPeriod && ISO_DATE.test(opts.inquiryPeriod.checkin) && ISO_DATE.test(opts.inquiryPeriod.checkout) && opts.inquiryPeriod.checkout > opts.inquiryPeriod.checkin
      ? opts.inquiryPeriod
      : null;
  const mentionedDates = [
    ...new Set([...texts.flatMap((t) => extractMentionedDates(t, opts.today)), ...(inquiryPeriod ? [inquiryPeriod.checkin, inquiryPeriod.checkout] : [])]),
  ].sort();

  // 3) ocupação na janela dinâmica
  const readOccupancy = async (win: { start: string; end: string }) => {
    const { data, error } = await db
      .from("property_reservations")
      .select(`${cols(RESERVATION_COLUMNS)}, ${GUEST_ID_COLUMN}`)
      .eq("property_id", turn.propertyId)
      .in("status", ["confirmed", "blocked"])
      .gt("checkout_date", win.start)
      .lte("checkin_date", win.end)
      .order("checkin_date", { ascending: true })
      .limit(300);
    if (error) throw new Error("property_calendar_lookup_failed");
    const rows = (data ?? []) as CalendarRow[];
    // D-M71-2 (M7.1 Guest F2): mesma conta (o imóvel é da conta), mesmo imóvel (filtro acima), mesmo hóspede pela
    // identidade interna do canal, mesma origem, ambas confirmadas; o encadeamento das datas é conferido em buildOccupancy.
    const sameGuestReservationIds =
      stay && stayGuest
        ? new Set(
            rows
              .filter((r) => r.id && r.id !== turn.reservationId && r.status === "confirmed" && !!r.source && r.source === stayGuest!.source && typeof r.ota_guest_id === "string" && r.ota_guest_id.trim() === stayGuest!.id)
              .map((r) => r.id as string),
          )
        : null;
    return buildOccupancy(rows, {
      propertyId: turn.propertyId,
      today: opts.today,
      windowStart: win.start,
      windowEnd: win.end,
      excludeReservationId: turn.reservationId,
      stay,
      mentionedDates,
      sameGuestReservationIds,
    });
  };
  const win = calendarWindow({ today: opts.today, stay, mentionedDates });
  let occ = await readOccupancy(win);
  // Sequência do mesmo hóspede passando da janela: relê com a janela das pontas, para viradas e prorrogação conferidas.
  if (occ.stay?.continuousFrom && occ.stay.continuousUntil) {
    const wider = calendarWindow({ today: opts.today, stay: { checkin: occ.stay.continuousFrom, checkout: occ.stay.continuousUntil }, mentionedDates });
    if (wider.start < win.start || wider.end > win.end) occ = await readOccupancy({ start: wider.start < win.start ? wider.start : win.start, end: wider.end > win.end ? wider.end : win.end });
  }

  // 3b) COM ESTADIA (16/11/2026, caso Marcela: pediu para antecipar uma noite e a IA não olhou o portfólio): a noite
  //     anterior à entrada e a noite da saída. Se aqui estiver ocupada, os imóveis do anfitrião livres nessa noite
  //     entram como alternativa (inclusive abaixo do mínimo de noites, sinalizado: a liberação fica com a equipe).
  if (stay) {
    // M7.5.7.2 (A2): período novo com entrada e saída explícitas, de quem tem reserva ativa: mesma avaliação da consulta,
    // sem contar a própria reserva. Falha, leitura no teto ou exceção ⇒ desconhecido (nunca "livre").
    const changePeriod = !stayCancelled && askedText ? extractRequestedPeriod(askedText, opts.today, { requireBothEnds: true }) : null;
    const currentStay = stay;
    const simulateChange = async (): Promise<DateChangeSimulation | null> => {
      if (!changePeriod) return null;
      if (changePeriod.checkin === currentStay.checkin && changePeriod.checkout === currentStay.checkout) return null;
      if (changePeriod.checkout <= opts.today) return null;
      try {
        const [rules, pr] = await Promise.all([
          loadOwnStayRules(db, turn.propertyId, changePeriod),
          db
            .from("property_reservations")
            .select(cols(RESERVATION_COLUMNS))
            .eq("property_id", turn.propertyId)
            .in("status", ["confirmed", "blocked"])
            .gt("checkout_date", changePeriod.checkin)
            .lt("checkin_date", changePeriod.checkout)
            .limit(DATE_CHANGE_READ_LIMIT),
        ]);
        if (pr.error) throw new Error("property_calendar_lookup_failed");
        const rows = (pr.data ?? []) as CalendarRow[];
        if (rows.length >= DATE_CHANGE_READ_LIMIT) throw new Error("date_change_read_limit");
        const periodOcc = buildOccupancy(rows, {
          propertyId: turn.propertyId,
          today: opts.today,
          windowStart: changePeriod.checkin,
          windowEnd: changePeriod.checkout,
          excludeReservationId: turn.reservationId,
        });
        return assessDateChange(periodOcc, changePeriod, rules, currentStay);
      } catch {
        return { status: "desconhecido", ...changePeriod };
      }
    };
    const dateChangePromise = simulateChange();
    const edge = async (checkin: string): Promise<StayEdgeNight | null> => {
      if (checkin < opts.today) return null;
      const night: RequestedPeriod = { checkin, checkout: addDaysSafe(checkin, 1), nights: 1 };
      const freeHere = !isNightOccupied(occ, checkin);
      const alternatives = freeHere ? null : await fetchPortfolioAlternatives(db, turn, night, opts.today, { allowBelowMinNights: true, partySize: opts.partySize });
      return { checkin: night.checkin, checkout: night.checkout, freeHere, alternatives };
    };
    try {
      // com reservas consecutivas do mesmo hóspede, as noites vizinhas são as das pontas da sequência
      const from = occ.stay?.continuousFrom ?? stay.checkin;
      const until = occ.stay?.continuousUntil ?? stay.checkout;
      const [before, after] = await Promise.all([edge(addDaysSafe(from, -1)), edge(until)]);
      const dateChange = await dateChangePromise;
      return { ...occ, stayEdges: { before, after }, ...(dateChange ? { dateChange } : {}) };
    } catch {
      const dateChange = await dateChangePromise;
      return dateChange ? { ...occ, dateChange } : occ;
    }
  }

  // 4) CONSULTA DE DATAS (sem estadia na conversa): o período da mensagem mais recente que cita datas, avaliado com
  //    o mínimo de noites do anúncio; se aqui não der para reservar, o portfólio do anfitrião (12/11/2026, caso Tais)
  if (stay) return occ;
  const period = asked ?? inquiryPeriod;
  if (!period) return newInquiry ? { ...occ, newInquiry: true } : occ;
  const ownRules = await loadOwnStayRules(db, turn.propertyId, period);
  // o período pode sair da janela consultada: avalia com as reservas do próprio período
  let periodOcc: Pick<PropertyCalendarOccupancy, "occupiedRanges" | "today"> = occ;
  if (period.checkin < occ.windowStart || addDaysSafe(period.checkout, -1) > occ.windowEnd) {
    const pr = await db
      .from("property_reservations")
      .select(cols(RESERVATION_COLUMNS))
      .eq("property_id", turn.propertyId)
      .in("status", ["confirmed", "blocked"])
      .gt("checkout_date", period.checkin)
      .lt("checkin_date", period.checkout)
      .limit(300);
    if (pr.error) throw new Error("property_calendar_lookup_failed");
    periodOcc = buildOccupancy((pr.data ?? []) as CalendarRow[], {
      propertyId: turn.propertyId,
      today: opts.today,
      windowStart: period.checkin,
      windowEnd: period.checkout,
    });
  }
  // Datas iguais às da consulta do Airbnb: a plataforma já validou as regras de estadia (inclusive as condicionais).
  const platformAccepted = !!inquiryPeriod && period.checkin === inquiryPeriod.checkin && period.checkout === inquiryPeriod.checkout;
  const requested: PeriodAssessment = assessPeriod(periodOcc, period, ownRules, { platformAccepted });
  if (requested.bookable === "sim") return { ...occ, requested, alternatives: null, ...(newInquiry ? { newInquiry: true } : {}) };
  // NÃO CABE AQUI (16/11/2026, caso José): datas do mesmo tamanho mais próximas NESTE imóvel (oferecidas primeiro) e,
  // em paralelo, o portfólio no período pedido (para quando o hóspede não aceitar mudar as datas).
  const nearest = async (): Promise<RequestedPeriod[] | null> => {
    if (!ownRules) return null;
    const from = addDaysSafe(period.checkin, -NEAREST_WINDOW_MAX_SHIFT_DAYS);
    const to = addDaysSafe(period.checkout, NEAREST_WINDOW_MAX_SHIFT_DAYS);
    const nr = await db
      .from("property_reservations")
      .select(cols(RESERVATION_COLUMNS))
      .eq("property_id", turn.propertyId)
      .in("status", ["confirmed", "blocked"])
      .gt("checkout_date", from)
      .lt("checkin_date", to)
      .limit(300);
    if (nr.error) return null;
    const near = buildOccupancy((nr.data ?? []) as CalendarRow[], { propertyId: turn.propertyId, today: opts.today, windowStart: from, windowEnd: to });
    return nearestBookableWindows(near, period, ownRules);
  };
  // o mais parecido NESTE imóvel com noites em comum (ex.: pediu 27→01, aqui há 29→01) e a diária real daqui, que
  // é a referência de preço para comparar o portfólio
  const approximateHere = (() => {
    if (!ownRules) return null;
    try {
      return approximateBookableWindow(periodOcc, period, ownRules);
    } catch {
      return null;
    }
  })();
  // diária real daqui em paralelo com a busca do portfólio (o tempo da resposta não soma as duas leituras)
  const ownAvgPromise: Promise<number | null> = prices
    ? ownListingIds(db, turn.propertyId)
        .then((l) => (l ? prices(l, period.checkin, addDaysSafe(period.checkout, -1)) : null))
        .then((m) => averageNightly(m, period))
        .catch(() => null)
    : Promise.resolve(null);
  const [nearestWindows, alternatives, ownAvgNightly] = await Promise.all([
    nearest().catch(() => null),
    fetchPortfolioAlternatives(db, turn, period, opts.today, { partySize: opts.partySize, prices, ownAvgNightly: ownAvgPromise }),
    ownAvgPromise,
  ]);
  return {
    ...occ,
    requested,
    alternatives,
    nearestWindows,
    approximateHere,
    ownAvgNightly,
    ...(newInquiry ? { newInquiry: true } : {}),
  };
}

/**
 * Regras de estadia do anúncio do imóvel da conversa, com o calendário dinâmico (M7.5.5) da janela do período e das
 * datas próximas. Regra ilegível ⇒ `null` (a avaliação fica "desconhecido", nunca "sim").
 */
async function loadOwnStayRules(db: GuestAiDb, propertyId: string, period: RequestedPeriod): Promise<StayRules | null> {
  let ownRules: StayRules | null = null;
  try {
    const lr = await db.from("property_listing_raw_data").select(cols(LISTING_STAY_RULE_COLUMNS)).eq("property_id", propertyId).limit(5);
    if (!lr.error) ownRules = rulesFrom((lr.data ?? []) as ListingRuleRow[], propertyId).rules;
  } catch {
    ownRules = null;
  }
  if (ownRules) {
    const dyn = await loadDynamicRestrictions(
      db,
      [propertyId],
      addDaysSafe(period.checkin, -NEAREST_WINDOW_MAX_SHIFT_DAYS),
      addDaysSafe(period.checkout, NEAREST_WINDOW_MAX_SHIFT_DAYS),
      new Date(),
    );
    ownRules = withDynamic(ownRules, dyn.get(propertyId));
  }
  return ownRules;
}

/** Teto da leitura de reservas do período simulado: no teto, a leitura não é completa (resultado desconhecido). */
export const DATE_CHANGE_READ_LIMIT = 300;

/** Anúncio ativo do imóvel da conversa (para ler as diárias reais). */
async function ownListingIds(db: GuestAiDb, propertyId: string): Promise<{ channelId: string; listingId: string } | null> {
  try {
    const lr = await db.from("property_listing_raw_data").select(cols(LISTING_STAY_RULE_COLUMNS)).eq("property_id", propertyId).limit(5);
    if (lr.error) return null;
    const row = ((lr.data ?? []) as ListingRuleRow[]).find((r) => r.property_id === propertyId && !r.sync_paused_at && !r.not_found_at);
    return row?.channex_channel_id && row.airbnb_listing_id ? { channelId: row.channex_channel_id, listingId: row.airbnb_listing_id } : null;
  } catch {
    return null;
  }
}

function addDaysSafe(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

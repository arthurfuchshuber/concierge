// Server-only: construtor da esteira (Kanban) de chegadas/saídas.
// Fonte única de verdade compartilhada entre o dashboard e as notificações push.
import { compareArrivalRowsServer } from "@/lib/arrival-order";
import type { ArrivalRow } from "@/lib/dashboard-arrival-types";
import { liveDateOverride } from "@/lib/arrival-date-base";
import { complementItems, type LocationComplementInput } from "@/lib/property-location";
import {
  addSeen,
  hasSeen,
  messageHasAccessCode,
  newPasswordSeen,
  newSeen,
  registerPasswordEvent,
  resolveReadInstructions,
  resolveViewedPasswords,
} from "@/lib/arrival-passwords";
import { resolveReservationIdentity, RESERVATION_IDENTITY_COLUMNS } from "@/lib/reservation-identity";

export type { ArrivalRow };

type AnyClient = { from: (t: string) => any };

function todayISO(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}
function nowHHMMSaoPaulo(): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${pick("hour")}:${pick("minute")}`;
}
function addDaysISO(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}
function isPlaceholderGuest(name: string | null | undefined): boolean {
  return (name ?? "").trim().toLowerCase() === "hóspede pendente";
}
// Janela máxima para manter um check-in/checkout atrasado visível (evita
// reimportar histórico antigo, mas nunca "some" com pendências recentes).
// Movida para o escopo do módulo (era local a buildArrivalRows) para poder
// ser usada também como piso das queries "hoje" abaixo — sem isso, o piso
// de data ficava em 1970-01-01 e, combinado com LIMIT + ordenação
// ascendente, contas com muito histórico podiam ter os check-ins/checkouts
// de HOJE descartados silenciosamente pela query antes mesmo de chegar à
// filtragem por esta mesma janela.
const OVERDUE_WINDOW_DAYS = 30;
function isRealReservation(row: { status?: string | null; raw_summary?: string | null }): boolean {
  const status = (row.status ?? "").toLowerCase();
  const summary = (row.raw_summary ?? "").toLowerCase();
  if (status.includes("cancel")) return false;
  if (status.includes("block")) return false;
  if (summary.includes("not available") || summary.includes("unavailable") || summary.includes("bloqueado"))
    return false;
  return true;
}

/**
 * Uma estadia (imóvel + entrada + saída) gera um único card.
 *
 * A CHANNEX MANDA (pedido explícito, 16/10/2026): quando a mesma estadia
 * existe no histórico importado do Airbnb (`source = "airbnb"`, antigo iCal)
 * e na Channex (`source = "channex"`), TODOS os dados vêm da linha da Channex
 * — valor, comissão, hóspede, canal, status da reserva.
 *
 * Uma única exceção, só de IDENTIDADE: o status gravado pela equipe
 * (`guest_arrival_status.reservation_id`) está preso ao id da linha em que foi
 * gravado. Se foi na do histórico, a linha resultante leva o id dela (senão o card
 * voltaria a "pendente"), mas com o conteúdo da Channex.
 *
 * Sem `source` nas linhas (chamadores antigos) vale a regra anterior: fica a
 * linha que já tem status e, entre iguais, a mais recente.
 */
export function dedupeStays<
  T extends { id: string; property_id: string; checkin_date: string; checkout_date: string | null; created_at?: string | null },
>(rows: T[], hasStatus: (id: string) => boolean): T[] {
  const isChannex = (r: T) => (r as { source?: string | null }).source === "channex";
  const groups = new Map<string, T[]>();
  for (const r of rows) {
    const key = `${r.property_id}|${r.checkin_date}|${r.checkout_date ?? ""}`;
    const g = groups.get(key);
    if (g) g.push(r);
    else groups.set(key, [r]);
  }
  const pickBest = (list: T[]): T => {
    let best = list[0];
    for (const r of list.slice(1)) {
      const rs = hasStatus(r.id), cs = hasStatus(best.id);
      if (rs !== cs) { if (rs) best = r; continue; }
      if ((r.created_at ?? "") > (best.created_at ?? "")) best = r;
    }
    return best;
  };
  const resolved = new Map<string, T>();
  for (const [key, g] of groups) {
    if (g.length === 1) { resolved.set(key, g[0]); continue; }
    const cx = g.filter(isChannex);
    if (cx.length === 0) { resolved.set(key, pickBest(g)); continue; }
    const data = pickBest(cx);
    const statusRow = hasStatus(data.id) ? data : g.find((r) => hasStatus(r.id));
    resolved.set(key, statusRow && statusRow.id !== data.id ? { ...data, id: statusRow.id } : data);
  }
  const emitted = new Set<string>();
  const out: T[] = [];
  for (const r of rows) {
    const key = `${r.property_id}|${r.checkin_date}|${r.checkout_date ?? ""}`;
    if (emitted.has(key)) continue;
    emitted.add(key);
    out.push(resolved.get(key) as T);
  }
  return out;
}

export type ArrivalLogRow = {
  id: string;
  property_id: string;
  guest_name: string | null;
  guest_phone: string | null;
  checkin_date: string;
  checkout_date: string | null;
  reservation_code: string | null;
  created_at: string;
};

/**
 * Dedupe apenas submissões repetidas do MESMO formulário para a MESMA
 * estadia (nunca mescla reservas back-to-back na mesma unidade — checkout
 * faz parte da identidade, pois um hóspede pode sair no mesmo dia que outro
 * entra). Compartilhado entre o Kanban (buildArrivalRows) e o agregado de
 * engajamento do Dashboard (getGuideEngagement) para que os dois nunca
 * "casem" hóspedes diferentes com a mesma reserva.
 */
export function dedupeFormLogs<T extends ArrivalLogRow>(logs: T[]): T[] {
  const dedupMap = new Map<string, T>();
  for (const l of logs) {
    const key = `${l.property_id}|${(l.guest_name || "").trim().toLowerCase()}|${(l.guest_phone || "").replace(/\D/g, "")}|${l.checkin_date}|${l.checkout_date ?? ""}|${l.reservation_code ?? ""}`;
    const prev = dedupMap.get(key);
    if (!prev || new Date(l.created_at) > new Date(prev.created_at)) dedupMap.set(key, l);
  }
  return Array.from(dedupMap.values());
}

function normalizeReservationCode(s: string | null | undefined): string | null {
  if (!s) return null;
  const m = String(s).match(/HM[A-Z0-9]{6,}/i);
  return m ? m[0].toUpperCase() : null;
}

/**
 * Retorna todos os logs que representam hóspedes da MESMA reserva
 * (primário + acompanhantes). Ordenados por prioridade (código HM bate mais
 * forte que datas), o primeiro vira o hóspede exibido; os demais ficam como
 * acompanhantes. Usada tanto pelo Kanban (buildArrivalRows) quanto pelo
 * agregado de engajamento do Dashboard (getGuideEngagement) — é o que
 * garante que os dois concordem sobre QUAL hóspede pertence a qual reserva
 * (antes, o Dashboard usava um casamento mais simples e podia atribuir a
 * reserva a um hóspede diferente do que aparece no card do Kanban).
 */
export function findLogsForReservation<T extends ArrivalLogRow>(
  uniqueLogs: T[],
  r: { property_id: string; checkin_date: string; checkout_date: string | null; guest_hint?: string | null; source?: string | null; guest_contacts?: unknown },
  kind: "checkin" | "checkout",
): { primary: T | null; extras: T[] } {
  const resCode = normalizeReservationCode(resolveReservationIdentity(r).reservationCode ?? r.guest_hint);
  const matched: T[] = [];
  const seen = new Set<string>();
  const push = (l: T) => {
    if (seen.has(l.id)) return;
    seen.add(l.id);
    matched.push(l);
  };
  if (resCode) {
    for (const l of uniqueLogs) {
      if (l.property_id !== r.property_id) continue;
      if (normalizeReservationCode(l.reservation_code) === resCode) push(l);
    }
  }
  // Datas exatas — só quando é seguro (mesma trava do antigo findBest).
  // `checkout_date` do LOG pode ser nulo (é opcional no formulário do
  // hóspede) — nesse caso ele não CONTRADIZ a saída da reserva, só não a
  // informa, então não pode reprovar o match por igualdade estrita (bug
  // corrigido, 25/09/2026, junto com a busca de `guide_access_logs` acima:
  // sem isso, um log sem checkout_date só combinava por código de reserva,
  // e sumia como "Hóspede pendente" quando não havia código).
  for (const l of uniqueLogs) {
    if (l.property_id !== r.property_id) continue;
    if (l.checkin_date !== r.checkin_date) continue;
    if (l.checkout_date !== null && l.checkout_date !== r.checkout_date) continue;
    const logCode = normalizeReservationCode(l.reservation_code);
    if (resCode && logCode && logCode !== resCode) continue;
    if (resCode && !logCode && kind === "checkin") continue;
    push(l);
  }
  if (matched.length === 0) return { primary: null, extras: [] };
  // Ordena: com código HM primeiro, depois datas exatas, depois created_at asc
  // (hóspede principal = o PRIMEIRO que acessou o guia desta reserva).
  matched.sort((a, b) => {
    const aCode = resCode && normalizeReservationCode(a.reservation_code) === resCode ? 1 : 0;
    const bCode = resCode && normalizeReservationCode(b.reservation_code) === resCode ? 1 : 0;
    if (aCode !== bCode) return bCode - aCode;
    const datesMatch = (l: T) => l.checkin_date === r.checkin_date && (l.checkout_date === null || l.checkout_date === r.checkout_date);
    const aExact = datesMatch(a) ? 1 : 0;
    const bExact = datesMatch(b) ? 1 : 0;
    if (aExact !== bExact) return bExact - aExact;
    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
  });
  return { primary: matched[0], extras: matched.slice(1) };
}

/**
 * Monta exatamente as mesmas linhas exibidas no Kanban do dashboard.
 * `supabase` pode ser o client do usuário (RLS) ou o admin (cron).
 */
export async function buildArrivalRows(
  supabase: AnyClient,
  opts: {
    kind: "checkin" | "checkout";
    range: "today" | "tomorrow" | "7d" | "all";
    propIds: string[];
    /** Lote do painel já reconciliou as estadias uma vez antes das listas. */
    skipReconcile?: boolean;
    /** Cache compartilhado entre as listas do mesmo lote (consultas idênticas rodam 1x). */
    shared?: Map<string, Promise<any>>;
  },
): Promise<{ rows: ArrivalRow[] }> {
  const data = { kind: opts.kind, range: opts.range };
  const propIds = opts.propIds;
  const context = { supabase } as { supabase: any };
  const memo = <T,>(key: string, fn: () => PromiseLike<T>): Promise<T> => {
    const m = opts.shared;
    if (!m) return Promise.resolve(fn());
    let p = m.get(key);
    if (!p) { p = Promise.resolve(fn()); m.set(key, p); }
    return p as Promise<T>;
  };
    if (propIds.length === 0) return { rows: [] };

    const dateCol = data.kind === "checkin" ? "checkin_date" : "checkout_date";
    const today = todayISO();
    let from: string | null = today;
    let to: string | null = today;
    if (data.range === "tomorrow") {
      from = addDaysISO(today, 1);
      to = from;
    } else if (data.range === "7d") {
      from = today;
      to = addDaysISO(today, 6);
    } else if (data.range === "all") {
      from = today;
      to = null;
    }
    // Para o filtro "Hoje", trazemos também os atrasados para que cards
    // pendentes anteriores continuem visíveis com alerta — mas limitados à
    // mesma janela de OVERDUE_WINDOW_DAYS que decide se um atraso ainda é
    // mostrado (withinOverdueWindow, mais abaixo). Piso em 1970-01-01 aqui
    // não mudava o resultado final (linhas mais antigas que a janela já
    // eram descartadas depois), só fazia a query trazer histórico que nunca
    // seria usado — e, combinado com ordenação ascendente + LIMIT, podia
    // empurrar os check-ins/checkouts de HOJE para fora da página de 500/
    // 10000 linhas em contas com muito histórico.
    if (data.range === "today") {
      from = addDaysISO(today, -OVERDUE_WINDOW_DAYS);
    }

    // Uma nova estadia já iniciada torna impossível manter a anterior como
    // checkout/limpeza operacional. Reconcilia antes das consultas para que
    // estados antigos não reapareçam no mesmo carregamento do painel.
    if (!opts.skipReconcile) try {
      // Reconcilia SEMPRE com o client recebido (cron: o de serviço; Assistente: a sessão da pessoa). O painel com
      // escritor de serviço + `viewerId` (H3-a, H3-N2) reconcilia antes, em `dashboard.functions.ts`, e chama esta
      // função com `skipReconcile`; nenhum caminho daqui liga o escritor de serviço (M7.5.10 G6, guarda transitiva).
      const { reconcileSupersededStays } = await import("@/lib/stay-reconciliation.server");
      await reconcileSupersededStays(supabase, propIds, today);
    } catch (error) {
      console.error("[arrival-board] falha ao reconciliar estadias consecutivas", error);
    }
    // Saída adiada pelo calendário com previsão de data já velha: devolve o
    // card para "Em estadia" antes de qualquer consulta (ver o comentário da função).
    if (!opts.skipReconcile) try {
      const { reconcilePostponedCheckouts } = await import("@/lib/stay-reconciliation.server");
      await reconcilePostponedCheckouts(supabase, propIds, today);
    } catch (error) {
      console.error("[arrival-board] falha ao reconciliar saídas adiadas", error);
    }


    let q = context.supabase
      .from("guide_access_logs")
      .select(
        "id, property_id, guest_name, guest_phone, guest_phone_country, guest_arrival_time, checkin_date, checkout_date, reservation_code, created_at",
      )
      .in("property_id", propIds);
    // FONTE ÚNICA (04/12/2026, caso Studio 101): no Kanban ("all") os formulários do guia de estadias já
    // começadas também precisam vir — com o mesmo piso do Dashboard ("today") — senão as duas telas casam
    // reservas com logs diferentes e mostram estados diferentes para a mesma estadia.
    const logsFrom = data.kind === "checkin" && data.range === "all" ? addDaysISO(today, -OVERDUE_WINDOW_DAYS) : from;
    if (data.kind === "checkin") {
      q = q.gte("checkin_date", logsFrom!);
      if (to) q = q.lte("checkin_date", to);
    } else {
      // BUG CORRIGIDO (pedido explícito, 25/09/2026: "os dados dos hóspedes
      // não estão sendo mantidos salvos quando o card muda de status").
      // `checkout_date` é OPCIONAL no formulário do hóspede
      // (`guide-access.functions.ts`, `AccessInput.checkout_date` —
      // `.optional().nullable()`): um hóspede pode preencher só a data de
      // check-in. Filtrar só por `checkout_date >= from` excluía esses logs
      // inteiros da busca sempre que o card virava assunto de Checkout/Fila
      // Limpeza (`kind === "checkout"`) — mesmo o MESMO log aparecendo
      // certinho em Check-ins (que filtra por `checkin_date`, sempre
      // preenchido). O card não perdia o dado; o servidor é que parava de
      // buscar o log que tinha esse dado assim que a coluna mudava. Agora
      // também aceita logs SEM `checkout_date` cujo `checkin_date` cai na
      // mesma janela.
      const checkoutBound = to
        ? `and(checkout_date.gte.${from},checkout_date.lte.${to})`
        : `checkout_date.gte.${from}`;
      const fallbackBound = to
        ? `and(checkout_date.is.null,checkin_date.gte.${from},checkin_date.lte.${to})`
        : `and(checkout_date.is.null,checkin_date.gte.${from})`;
      q = q.or(`${checkoutBound},${fallbackBound}`);
    }
    const { data: logs } = await q.order(dateCol, { ascending: true }).limit(500);

    const rawLogs = (logs ?? []) as Array<{
      id: string;
      property_id: string;
      guest_name: string;
      guest_phone: string | null;
      guest_phone_country: string | null;
      guest_arrival_time: string | null;
      checkin_date: string;
      checkout_date: string | null;
      reservation_code: string | null;
      created_at: string;
    }>;
    let placeholderLogs = rawLogs.filter((l) => isPlaceholderGuest(l.guest_name));
    const formLogs = rawLogs.filter((l) => !isPlaceholderGuest(l.guest_name));
    // Dedupe only truly repeated form submissions for the same stay (helper
    // compartilhado com getGuideEngagement — ver dedupeFormLogs acima).
    // `let`: pode ganhar itens extras mais abaixo (ver "PREVISTO fora da
    // janela" após o Promise.all) quando uma previsão movida pelo
    // anfitrião/hóspede cai num dia que a busca principal, filtrada pela
    // data BRUTA da reserva, não teria trazido.
    let uniqueLogs = dedupeFormLogs(formLogs);

    const reservationWindowStart = data.range === "tomorrow" ? addDaysISO(today, 1) : today;
    const reservationWindowEnd =
      data.range === "tomorrow" ? reservationWindowStart : data.range === "7d" ? addDaysISO(today, 6) : null;
    let reservationsQuery = context.supabase
      .from("property_reservations")
      .select(
        `id, property_id, checkin_date, checkout_date, raw_summary, guest_hint, reservation_url, status, synced_at, created_at, amount, booking_modality, cancellation_policy_category, is_non_refundable, cleaning_fee, net_total, host_net_payout, cohost_payout, ${RESERVATION_IDENTITY_COLUMNS}`,
      )
      .in("property_id", propIds)
      .in("source", ["airbnb", "channex"]);
    if (data.kind === "checkin") {
      if (data.range === "tomorrow") {
        reservationsQuery = reservationsQuery.gte("checkin_date", reservationWindowStart).lte("checkin_date", reservationWindowStart);
      } else {
        // Check-in lists also feed "Em Estadia". Fetch by interval overlap so
        // active stays whose check-in happened before today are not silently
        // dropped; reservationInRange below still decides the exact stage.
        reservationsQuery = reservationsQuery.gte("checkout_date", today);
        if (data.range !== "all") reservationsQuery = reservationsQuery.lte("checkin_date", reservationWindowEnd ?? today);
        if (reservationWindowEnd) reservationsQuery = reservationsQuery.lte("checkin_date", reservationWindowEnd);
      }
    } else {
      // Check-outs pendentes anteriores (atrasados) precisam continuar visíveis
      // no dashboard e no KPI "Checkouts Pendentes". Para tomorrow mantemos a
      // janela exata; nos demais casos removemos o piso para não descartar
      // reservas de dias anteriores que ainda não foram concluídas.
      if (data.range === "tomorrow") {
        reservationsQuery = reservationsQuery.gte("checkout_date", reservationWindowStart);
      } else if (data.range === "today") {
        // Sem NENHUM filtro de data aqui, esta query buscava todo o
        // histórico de reservas do Airbnb (source='airbnb' nunca é apagado
        // por sync, cresce pela vida útil da conta), ordenada de forma
        // ascendente e limitada a 10000 linhas — em uma conta madura com
        // muito histórico, os checkouts de HOJE podiam ficar fora das
        // 10000 linhas mais antigas devolvidas. Aplicamos a mesma janela de
        // OVERDUE_WINDOW_DAYS usada para decidir se um atraso ainda aparece
        // (withinOverdueWindow) — reservas mais antigas que isso já eram
        // descartadas depois de qualquer forma, então isto não muda o que é
        // exibido, só garante que os checkouts recentes cabem no LIMIT.
        reservationsQuery = reservationsQuery.gte("checkout_date", addDaysISO(today, -OVERDUE_WINDOW_DAYS));
      }
      if (reservationWindowEnd) reservationsQuery = reservationsQuery.lte("checkout_date", reservationWindowEnd);
    }

    const [{ data: props }, { data: statuses }, { data: reservations }, sectionEvents] = await Promise.all([
      memo<any>("props", () => context.supabase
        .from("properties")
        .select(
          "id, name, address, owner_contact_id, maps_url, garage_maps_url, lat, lng, wifi_ssid, wifi_password, lock_code, gate_code, checkin_time, checkin_time_max, checkout_time, checkout_time_min, cleaning_price_normal_cents, cleaning_price_full_cents, address_note, checkin_instructions, checkin_media, in_condominium, apartment_number, apartment_floor, parking_spots, has_elevator",
        )
        .in("id", propIds)),
      memo<any>("statuses", () => context.supabase
        .from("guest_arrival_status")
        .select("log_id, reservation_id, kind, status, note, arrival_time_override, arrival_date_override, arrival_date_base, arrival_time_source, muted_until, done_at, concluded_at")
        .in("property_id", propIds)
        .limit(5000)),
      reservationsQuery.order(data.kind === "checkin" ? "checkin_date" : "checkout_date", { ascending: true }).limit(10000),
      uniqueLogs.length > 0
        ? memo<any>("sections", () => import("@/lib/engagement-events.server").then(({ fetchEngagementSectionEvents }) =>
            fetchEngagementSectionEvents(context.supabase, propIds, [
              "home",
              "checkin",
              "checkin-lido",
              "senhas",
              "senhas:lock",
              "senhas:gate",
              "senhas:onboarding",
              "saida",
              "residencia",
              "faq",
              "explorar",
            ]),
          ))
        : Promise.resolve([]),
    ]);

    // PREVISTO fora da janela original (04/09/2026) — pedido explícito do
    // cliente: quando o anfitrião (ou o hóspede) define uma previsão de
    // chegada/saída num dia DIFERENTE do dia bruto da reserva (ex.: reserva
    // confirmada pro dia 5, mas previsão movida pro dia 7), o card precisa
    // aparecer no dia da previsão em TODO o dashboard — não só ficar com um
    // texto "Previsto" divergente enquanto continua listado no dia antigo.
    // As queries acima (logs e reservas) filtram pela data BRUTA da reserva
    // (`dateCol`/`checkin_date`/`checkout_date`), então uma previsão que
    // aponta pra fora da janela [from,to] pedida faz o registro nem ser
    // buscado. `statuses` já foi carregado SEM filtro de data nenhum (query
    // acima), então já temos todas as previsões em mãos — só falta buscar,
    // à parte, os registros específicos que a previsão aponta pra dentro da
    // janela mas que a busca principal descartou.
    const knownLogIds = new Set(((logs ?? []) as Array<{ id: string }>).map((l) => l.id));
    const knownReservationIds = new Set(((reservations ?? []) as Array<{ id: string }>).map((r) => r.id));
    const missingLogIds = new Set<string>();
    const missingReservationIds = new Set<string>();
    for (const s of (statuses ?? []) as Array<{
      log_id: string | null;
      reservation_id: string | null;
      kind: "checkin" | "checkout";
      arrival_date_override: string | null;
    }>) {
      if (s.kind !== data.kind || !s.arrival_date_override) continue;
      const od = s.arrival_date_override;
      if (od < (from ?? today)) continue;
      if (to && od > to) continue;
      if (s.log_id && !knownLogIds.has(s.log_id)) missingLogIds.add(s.log_id);
      if (s.reservation_id && !knownReservationIds.has(s.reservation_id)) missingReservationIds.add(s.reservation_id);
    }
    const [{ data: extraLogsData }, { data: extraReservationsData }] = await Promise.all([
      missingLogIds.size > 0
        ? context.supabase
            .from("guide_access_logs")
            .select(
              "id, property_id, guest_name, guest_phone, guest_phone_country, guest_arrival_time, checkin_date, checkout_date, reservation_code, created_at",
            )
            .in("id", Array.from(missingLogIds))
        : Promise.resolve({ data: [] as unknown[] }),
      missingReservationIds.size > 0
        ? context.supabase
            .from("property_reservations")
            .select(
              `id, property_id, checkin_date, checkout_date, raw_summary, guest_hint, reservation_url, status, synced_at, created_at, ${RESERVATION_IDENTITY_COLUMNS}`,
            )
            .in("id", Array.from(missingReservationIds))
        : Promise.resolve({ data: [] as unknown[] }),
    ]);
    if (extraLogsData && extraLogsData.length > 0) {
      const extraRaw = extraLogsData as typeof rawLogs;
      placeholderLogs = [...placeholderLogs, ...extraRaw.filter((l) => isPlaceholderGuest(l.guest_name))];
      const extraForm = extraRaw.filter((l) => !isPlaceholderGuest(l.guest_name));
      uniqueLogs = dedupeFormLogs([...formLogs, ...extraForm]);
    }
    const allReservationsRaw = [...((reservations ?? []) as unknown[]), ...((extraReservationsData ?? []) as unknown[])];

    const ownerIdsForProps = Array.from(
      new Set(
        ((props ?? []) as Array<{ owner_contact_id: string | null }>)
          .map((p) => p.owner_contact_id)
          .filter((v): v is string => !!v),
      ),
    );
    const ownerNameById = new Map<string, string>();
    const ownerPhoneById = new Map<string, { phone: string | null; country: string | null }>();
    if (ownerIdsForProps.length > 0) {
      const { data: owners } = await memo<any>("owners", () => context.supabase
        .from("property_owners")
        .select("id, name, trade_name, phone, phone_country")
        .in("id", ownerIdsForProps));
      for (const o of (owners ?? []) as Array<{ id: string; name: string | null; trade_name: string | null; phone: string | null; phone_country: string | null }>) {
        const label = (o.trade_name || o.name || "").trim();
        if (label) ownerNameById.set(o.id, label);
        ownerPhoneById.set(o.id, { phone: o.phone ?? null, country: o.phone_country ?? null });
      }
    }

    const propMap = new Map<
      string,
      {
        name: string | null;
        ownerName: string | null;
        ownerPhone: string | null;
        ownerPhoneCountry: string | null;
        address: string | null;
        maps_url: string | null;
        garage_maps_url: string | null;
        lat: number | null;
        lng: number | null;
        hasPasswords: boolean;
        hasAccessInfo: boolean;
        /** O guia digital tem dado na aba Chegada? Sem dado, "Leu as instruções" não se aplica. */
        hasInstructions: boolean;
        accessCodes: Array<"lock" | "gate">;
        /** Valores dos códigos (fechadura/portão) — só para reconhecer entrega no chat. */
        codeValues: string[];
        checkin_time: string | null;
        checkin_time_max: string | null;
        checkout_time: string | null;
        checkout_time_min: string | null;
        cleaning_price_normal_cents: number | null;
        cleaning_price_full_cents: number | null;
      }
    >();
    for (const p of (props ?? []) as Array<{
      id: string;
      name: string | null;
      address: string | null;
      owner_contact_id: string | null;
      maps_url: string | null;
      garage_maps_url: string | null;
      lat: number | null;
      lng: number | null;
      wifi_ssid: string | null;
      wifi_password: string | null;
      lock_code: string | null;
      gate_code: string | null;
      checkin_time: string | null;
      checkin_time_max: string | null;
      checkout_time: string | null;
      checkout_time_min: string | null;
      cleaning_price_normal_cents: number | null;
      cleaning_price_full_cents: number | null;
      address_note: string | null;
      checkin_instructions: string | null;
      checkin_media: unknown;
    } & LocationComplementInput>) {
      propMap.set(p.id, {
        name: p.name,
        ownerName: p.owner_contact_id ? (ownerNameById.get(p.owner_contact_id) ?? null) : null,
        ownerPhone: p.owner_contact_id ? (ownerPhoneById.get(p.owner_contact_id)?.phone ?? null) : null,
        ownerPhoneCountry: p.owner_contact_id ? (ownerPhoneById.get(p.owner_contact_id)?.country ?? null) : null,
        address: p.address,
        maps_url: p.maps_url,
        garage_maps_url: p.garage_maps_url,
        lat: p.lat,
        lng: p.lng,
        // Senha de ACESSO ao imóvel = fechadura/portão (Wi-Fi não conta aqui).
        hasPasswords: !!(p.lock_code?.trim() || p.gate_code?.trim()),
        hasInstructions: !!(
          p.address?.trim() ||
          p.maps_url?.trim() ||
          p.address_note?.trim() ||
          p.checkin_instructions?.trim() ||
          (Array.isArray(p.checkin_media) && p.checkin_media.length > 0) ||
          complementItems(p).length > 0
        ),
        // Chave do card "Em Limpeza" (30/09/2026): aqui o Wi-Fi CONTA — é
        // informação de chegada da equipe, não só senha de acesso.
        hasAccessInfo: !!(p.lock_code?.trim() || p.gate_code?.trim() || p.wifi_ssid?.trim() || p.wifi_password?.trim()),
        accessCodes: [
          ...(p.lock_code?.trim() ? (["lock"] as const) : []),
          ...(p.gate_code?.trim() ? (["gate"] as const) : []),
        ] as Array<"lock" | "gate">,
        codeValues: [p.lock_code?.trim() ?? "", p.gate_code?.trim() ?? ""].filter((c) => c.length > 0),
        checkin_time: p.checkin_time,
        checkin_time_max: p.checkin_time_max,
        checkout_time: p.checkout_time,
        checkout_time_min: p.checkout_time_min,
        cleaning_price_normal_cents: p.cleaning_price_normal_cents,
        cleaning_price_full_cents: p.cleaning_price_full_cents,
      });
    }


    // Index section events by property_id + normalized guest identity.
    // Casamos por chave estrita (nome+telefone) E por chave "solta" (só nome /
    // só telefone), exatamente como as barras de engajamento do dashboard —
    // caso contrário card e barra divergem para o mesmo hóspede.
    // eventKey/looseKey/phoneKey/addSeen/hasSeen vivem em `arrival-passwords.ts`.

    const openedCheckin = newSeen();
    // Abriu o guia = existe QUALQUER evento de navegação do hóspede.
    const openedGuide = newSeen();
    // Leu as instruções = permaneceu ao menos 5s na aba Chegada (evento
    // "checkin-lido", disparado pelo guia só depois desse tempo).
    const readInstructions = newSeen();
    // Senhas de ACESSO ao imóvel (fechadura/portão) — Wi-Fi não conta.
    // Regra completa em `arrival-passwords.ts` (onboarding, chat, check-in feito).
    const passwordSeen = newPasswordSeen();
    for (const ev of sectionEvents as Array<{
      property_id: string;
      section: string;
      guest_name: string | null;
      guest_phone: string | null;
    }>) {
      const args = [ev.property_id, ev.guest_name, ev.guest_phone] as const;
      addSeen(openedGuide, ...args);
      if (ev.section === "checkin") addSeen(openedCheckin, ...args);
      else if (ev.section === "checkin-lido") addSeen(readInstructions, ...args);
      else registerPasswordEvent(passwordSeen, ev.section, ...args);
    }

    // Credenciais entregues no CHAT (Guia, IA, anfitrião, Airbnb/WhatsApp):
    // se uma mensagem da equipe/IA contém o código da fechadura ou do portão,
    // o hóspede já tem a senha — mesmo que nunca tenha tocado no olho (👁).
    const chatDeliveredReservations = new Set<string>();
    {
      const codeProps = new Map<string, string[]>();
      for (const [pid, p] of propMap) if (p.codeValues.length > 0) codeProps.set(pid, p.codeValues);
      if (codeProps.size > 0) {
        try {
          const convs: Array<{ id: string; property_id: string; reservation_id: string | null; guest_name: string | null }> = [];
          const pids = Array.from(codeProps.keys());
          // Só interessam mensagens dos últimos 60 dias: uma conversa cuja última mensagem é mais antiga não tem
          // nenhuma (conversa sem data de última mensagem continua entrando). Os lotes saem todos juntos
          // (29/12/2026): em fila, 4 lotes de mensagens somavam 17 s na abertura do painel.
          const since = new Date(Date.now() - 1000 * 60 * 60 * 24 * 60).toISOString();
          const pidChunks: string[][] = [];
          for (let i = 0; i < pids.length; i += 100) pidChunks.push(pids.slice(i, i + 100));
          const convReads = await Promise.all(
            pidChunks.map((chunk) => memo<any>("convs:" + chunk.join(","), () => context.supabase
              .from("property_chat_conversations")
              .select("id, property_id, reservation_id, guest_name")
              .in("property_id", chunk)
              .or(`last_message_at.gte.${since},last_message_at.is.null`)
              .order("last_message_at", { ascending: false })
              .limit(2000))),
          );
          for (const { data: cs } of convReads) convs.push(...((cs ?? []) as typeof convs));
          const convById = new Map(convs.map((c) => [c.id, c]));
          const convIds = Array.from(convById.keys());
          const convChunks: string[][] = [];
          for (let i = 0; i < convIds.length; i += 100) convChunks.push(convIds.slice(i, i + 100));
          const msgReads = await Promise.all(
            convChunks.map((chunk) => memo<any>("msgs:" + chunk.join(","), () => context.supabase
              .from("property_chat_messages")
              .select("conversation_id, content")
              .in("conversation_id", chunk)
              .in("sender_type", ["ai", "human"])
              .eq("is_internal_note", false)
              .gte("created_at", since)
              .limit(5000))),
          );
          for (const { data: ms } of msgReads) {
            for (const m of (ms ?? []) as Array<{ conversation_id: string; content: string | null }>) {
              const conv = convById.get(m.conversation_id);
              if (!conv) continue;
              if (!messageHasAccessCode(m.content, codeProps.get(conv.property_id) ?? [])) continue;
              if (conv.reservation_id) chatDeliveredReservations.add(conv.reservation_id);
              addSeen(passwordSeen.chat, conv.property_id, conv.guest_name, null);
              addSeen(readInstructions, conv.property_id, conv.guest_name, null);
            }
          }
        } catch {
          /* silent — chat query failure preserves arrival board load */
        }
      }
    }

    type StatusRow = {
      log_id: string | null;
      reservation_id: string | null;
      kind: "checkin" | "checkout";
      status: "pending" | "done";
      note: string | null;
      arrival_time_override: string | null;
      arrival_date_override: string | null;
      arrival_date_base?: string | null;
      arrival_time_source?: string | null;
      muted_until: string | null;
      done_at: string | null;
      concluded_at: string | null;
    };
    const statusMap = new Map<string, Omit<StatusRow, "log_id" | "reservation_id">>();
    const reservationStatusMap = new Map<string, Omit<StatusRow, "log_id" | "reservation_id">>();
    // Regra da esteira: um card só pode existir em UMA coluna por vez.
    // Para saber se um checkout já pode "entrar" (Checkouts/Em Limpeza) precisamos
    // conhecer o status do check-in correspondente — se check-in ainda não foi
    // marcado como feito, o card fica retido em Check-ins (mesmo atrasado).
    const checkinDoneLogs = new Set<string>();
    const checkinDoneReservations = new Set<string>();
    const checkinPendingLogs = new Set<string>();
    const checkinPendingReservations = new Set<string>();
    // Saídas já encerradas (manualmente ou pelo checkout automático) — usadas
    // pelo racional da esteira para tirar de "Atrasados" a chegada que nunca
    // foi confirmada (ver stayStillOpenForArrival).
    const checkoutDoneLogs = new Set<string>();
    const checkoutDoneReservations = new Set<string>();

    // "Não Compareceu" (guest_arrival_status kind="checkin" status="no_show",
    // ver markNoShow em dashboard.functions.ts) precisa remover o card TANTO
    // de Checkouts quanto de Fila de Limpeza — pedido explícito (07/09/2026):
    // um hóspede que nunca chegou não tem saída nem faxina de verdade pra
    // fazer. `status` aqui é tipado só como "pending"|"done" (StatusRow acima)
    // mas o valor real gravado no banco também pode ser "no_show" — daí o
    // cast pra string na comparação abaixo.
    const checkinNoShowLogs = new Set<string>();
    const checkinNoShowReservations = new Set<string>();
    for (const s of (statuses ?? []) as StatusRow[]) {
      if (s.kind === "checkin" && (s.status as string) === "no_show") {
        if (s.log_id) checkinNoShowLogs.add(s.log_id);
        if (s.reservation_id) checkinNoShowReservations.add(s.reservation_id);
      }
      // (a chave por ESTADIA — imóvel + data de entrada — é montada logo
      // depois deste laço, ver `checkinNoShowStays`)
      if (s.kind === "checkin" && (s.status === "done" || !!s.done_at)) {
        if (s.log_id) checkinDoneLogs.add(s.log_id);
        if (s.reservation_id) checkinDoneReservations.add(s.reservation_id);
      }
      if (s.kind === "checkin" && s.status === "pending" && !s.done_at) {
        if (s.log_id) checkinPendingLogs.add(s.log_id);
        if (s.reservation_id) checkinPendingReservations.add(s.reservation_id);
      }
      if (s.kind === "checkout" && (s.status === "done" || !!s.done_at || (s.status as string) === "no_show")) {
        if (s.log_id) checkoutDoneLogs.add(s.log_id);
        if (s.reservation_id) checkoutDoneReservations.add(s.reservation_id);
      }

      if (s.kind !== data.kind) continue;
      const value = {
        kind: s.kind,
        status: s.status,
        note: s.note,
        arrival_time_override: s.arrival_time_override,
        arrival_date_override: s.arrival_date_override,
        arrival_date_base: s.arrival_date_base ?? null,
        arrival_time_source: (s as { arrival_time_source?: string | null } | undefined)?.arrival_time_source ?? null,
        muted_until: s.muted_until,
        done_at: s.done_at,
        concluded_at: s.concluded_at,
      };
      if (s.log_id) statusMap.set(s.log_id, value);
      if (s.reservation_id) reservationStatusMap.set(s.reservation_id, value);
    }

    /**
     * "Não Compareceu" identificado pela ESTADIA (imóvel + data de entrada),
     * não só pelos identificadores gravados.
     *
     * Por que isto foi preciso (bug real relatado em 08/09/2026: "ao acionar
     * não compareceu, o card continua espelhado na Fila de Limpeza"):
     *
     * O gate por id só funciona quando o card de CHECK-IN e o card de
     * CHECKOUT da mesma estadia carregam o mesmo identificador — e nem
     * sempre carregam. O casamento log↔reserva é FEITO DE FORMA DIFERENTE
     * nos dois lados: `findLogsForReservation` tem a linha
     * `if (resCode && !logCode && kind === "checkin") continue;`, ou seja,
     * um formulário sem código de reserva casa com a reserva no lado da
     * SAÍDA e não casa no lado da CHEGADA. Nesse caso o card de chegada é o
     * do log (reservationId nulo) e o de saída é o da reserva — e
     * `markNoShow`, que grava só o que o card clicado tinha, deixa o outro
     * lado sem nenhuma chave em comum. O card sobrevive ao filtro e reaparece
     * em Checkouts/Limpeza.
     *
     * A estadia resolve isso porque não depende de casamento nenhum: dois
     * hóspedes diferentes não começam no MESMO imóvel no MESMO dia. É a
     * mesma identidade que a pessoa enxerga na tela.
     *
     * As duas consultas abaixo só acontecem quando existe algum "não
     * compareceu" na conta.
     */
    const checkinNoShowStays = new Set<string>();
    if (checkinNoShowLogs.size > 0 || checkinNoShowReservations.size > 0) {
      const stayKey = (propertyId: string | null, checkinDate: string | null) =>
        propertyId && checkinDate ? `${propertyId}|${checkinDate}` : null;
      const [logRows, resRows] = await Promise.all([
        checkinNoShowLogs.size > 0
          ? context.supabase
              .from("guide_access_logs")
              .select("id, property_id, checkin_date")
              .in("id", Array.from(checkinNoShowLogs))
          : Promise.resolve({ data: [] as Array<{ property_id: string; checkin_date: string }> }),
        checkinNoShowReservations.size > 0
          ? context.supabase
              .from("property_reservations")
              .select("id, property_id, checkin_date")
              .in("id", Array.from(checkinNoShowReservations))
          : Promise.resolve({ data: [] as Array<{ property_id: string; checkin_date: string }> }),
      ]);
      for (const row of [
        ...((logRows.data ?? []) as Array<{ property_id: string | null; checkin_date: string | null }>),
        ...((resRows.data ?? []) as Array<{ property_id: string | null; checkin_date: string | null }>),
      ]) {
        const key = stayKey(row.property_id, row.checkin_date);
        if (key) checkinNoShowStays.add(key);
      }
    }


    const placeholderStatus = new Map<
      string,
      {
        status: "pending" | "done";
        note: string | null;
        arrival_time_override: string | null;
        arrival_time_source?: string | null;
        muted_until: string | null;
        done_at: string | null;
        concluded_at: string | null;
      }
    >();
    const placeholderKey = (
      propertyId: string,
      checkin: string,
      checkout: string | null,
      kind: "checkin" | "checkout",
    ) => `${propertyId}|${checkin}|${checkout ?? ""}|${kind}`;
    for (const l of placeholderLogs) {
      const s = statusMap.get(l.id);
      if (!s) continue;
      placeholderStatus.set(placeholderKey(l.property_id, l.checkin_date, l.checkout_date, s.kind), s);
    }

    type ReservationRow = {
      id: string;
      property_id: string;
      checkin_date: string;
      checkout_date: string;
      raw_summary: string | null;
      guest_hint: string | null;
      source?: string | null;
      guest_contacts?: unknown;
      occupancy?: unknown;
      ota_name?: string | null;
      reservation_url: string | null;
      status: string | null;
      synced_at: string | null;
      created_at: string | null;
      amount?: number | null;
      booking_modality?: "instant_book" | "request_to_book" | string | null;
      cancellation_policy_category?: string | null;
      cancellation_policy_id?: string | null;
      is_non_refundable?: boolean | null;
      cleaning_fee?: number | null;
      net_total?: number | null;
      host_net_payout?: number | null;
      cohost_payout?: number | null;
    };
    const resByProp = new Map<
      string,
      Array<{ id: string; checkin: string; checkout: string; raw_summary: string | null; status: string | null }>
    >();
    // `allReservationsRaw` = reserva buscada pela data bruta + reservas que a
    // busca principal descartou mas cuja PREVISÃO cai dentro da janela
    // pedida (ver bloco "PREVISTO fora da janela" logo após o Promise.all).
    // Uma estadia = um card. Imóveis conectados podem ter a mesma estadia
    // duas vezes (registro antigo do iCal + registro oficial da Channex):
    // deduplica por imóvel + entrada + saída, mantendo o registro que já tem
    // status gravado pela equipe; sem status, o mais recente (Channex).
    const reservationRows = dedupeStays(
      (allReservationsRaw as ReservationRow[]).filter(isRealReservation),
      (id) => reservationStatusMap.has(id),
    );
    for (const r of reservationRows) {
      const arr = resByProp.get(r.property_id) ?? [];
      arr.push({
        id: r.id,
        checkin: r.checkin_date,
        checkout: r.checkout_date,
        raw_summary: r.raw_summary,
        status: r.status,
      });
      resByProp.set(r.property_id, arr);
    }

    function isCurrentStay(checkinDate: string, checkoutDate: string | null): boolean {
      return !!checkoutDate && checkinDate <= today && checkoutDate > today;
    }

    // OVERDUE_WINDOW_DAYS agora é constante de módulo (topo do arquivo) —
    // também usada como piso das queries "hoje", ver buildArrivalRows acima.
    function withinOverdueWindow(checkinDate: string): boolean {
      return checkinDate >= addDaysISO(today, -OVERDUE_WINDOW_DAYS);
    }

    // RACIONAL DA ESTEIRA (pedido explícito 20/09/2026) — uma chegada sem
    // confirmação só fica em "Atrasados" ENQUANTO a estadia ainda está viva:
    //   1. a saída daquela estadia ainda não foi encerrada (nem manualmente,
    //      nem pelo checkout automático), E
    //   2. o dia da saída AINDA NÃO CHEGOU. Chegou o dia da saída sem ninguém
    //      ter confirmado a chegada? A reserva deixa de ser assunto de
    //      "Check-ins" e passa a ser assunto de "Checkouts pendentes" — é lá
    //      que a ação real acontece a partir daquele dia.
    // Assim o card nunca fica preso em Atrasados com o botão travado por causa
    // da saída, e nunca some da tela: ele só muda de coluna.
    function stayStillOpenForArrival(checkoutDate: string | null, checkoutResolved: boolean): boolean {
      if (checkoutResolved) return false;
      if (checkoutDate && checkoutDate <= today) return false;
      return true;
    }
    function logCheckoutResolved(logId: string | null | undefined): boolean {
      return !!logId && checkoutDoneLogs.has(logId);
    }
    function reservationCheckoutResolved(r: ReservationRow): boolean {
      if (checkoutDoneReservations.has(r.id)) return true;
      const legacy = placeholderStatus.get(placeholderKey(r.property_id, r.checkin_date, r.checkout_date, "checkout"));
      if (legacy && (legacy.status === "done" || !!legacy.done_at)) return true;
      const { primary, extras } = findLogsForReservation(uniqueLogs, r, "checkout");
      return [primary, ...extras].some((l) => logCheckoutResolved(l?.id));
    }



    function logCheckinDone(logId: string | null | undefined): boolean {
      return !!logId && checkinDoneLogs.has(logId);
    }
    function reservationCheckinDone(r: ReservationRow): boolean {
      if (checkinDoneReservations.has(r.id)) return true;
      const legacy = placeholderStatus.get(placeholderKey(r.property_id, r.checkin_date, r.checkout_date, "checkin"));
      if (legacy && (legacy.status === "done" || !!legacy.done_at)) return true;
      const { primary, extras } = findLogsForReservation(uniqueLogs, r, data.kind);
      return [primary, ...extras].some((l) => logCheckinDone(l?.id));
    }

    // Regra da esteira (pedido explícito 20/09/2026): uma reserva só aparece
    // em UM estágio. Chegou o dia da saída, a reserva é assunto de SAÍDA —
    // tenha a chegada sido confirmada ou não. Sem essa regra, a chegada não
    // confirmada ficava eternamente em "Atrasados" com o botão travado pela
    // saída em aberto.
    function belongsToCheckoutStage(checkinDate: string, checkoutDate: string | null): boolean {
      if (!checkoutDate) return false;
      return checkinDate <= today && checkoutDate <= today;
    }

    /** Chegada já resolvida pelo usuário: confirmada OU marcada "não compareceu". */
    function reservationCheckinResolved(r: ReservationRow): boolean {
      if (checkinNoShowReservations.has(r.id)) return true;
      if (checkinNoShowStays.has(`${r.property_id}|${r.checkin_date}`)) return true;
      return reservationCheckinDone(r);
    }
    function logCheckinResolved(l: { id: string; property_id: string; checkin_date: string }): boolean {
      if (checkinNoShowLogs.has(l.id)) return true;
      if (checkinNoShowStays.has(`${l.property_id}|${l.checkin_date}`)) return true;
      return logCheckinDone(l.id);
    }

    function reservationInRange(r: ReservationRow): boolean {
      const resCheckinDone = data.kind === "checkin" ? reservationCheckinDone(r) : false;
      if (data.kind === "checkin") {
        if (belongsToCheckoutStage(r.checkin_date, r.checkout_date)) return false;
      }

      // Pedido explícito do cliente (04/09/2026): a previsão informada
      // (arrival_date_override) manda no dia em que o card aparece — a data
      // bruta da reserva só é usada de fallback quando não há previsão.
      // A previsão preenchida pelo hóspede no formulário é gravada no LOG
      // (guest_arrival_status.log_id), não na reserva — por isso o filtro
      // precisa resolver o override na mesma ordem que rowFromReservation.
      const inRangeLog = findLogsForReservation(uniqueLogs, r, data.kind).primary;
      const legacyStatus = placeholderStatus.get(
        placeholderKey(r.property_id, r.checkin_date, r.checkout_date, data.kind),
      );
      const resolved =
        reservationStatusMap.get(r.id) ?? legacyStatus ?? (inRangeLog ? statusMap.get(inRangeLog.id) : undefined);
      // A previsão só vale enquanto a reserva continua na data sobre a qual
      // ela foi dada (arrival-date-base.ts): mudou no calendário, a previsão
      // antiga cai e a data da reserva volta a mandar.
      const resDate = data.kind === "checkin" ? r.checkin_date : r.checkout_date;
      const override = liveDateOverride(
        (resolved as { arrival_date_override?: string | null } | undefined)?.arrival_date_override,
        (resolved as { arrival_date_base?: string | null } | undefined)?.arrival_date_base,
        resDate,
      );
      const date = override ?? resDate;
      if (date < (from ?? today)) {
        if (data.kind === "checkin" && data.range !== "tomorrow") {
          // Estadia em andamento continua visível para alimentar "Em Estadia".
          if (isCurrentStay(r.checkin_date, r.checkout_date)) return true;
          // Check-in atrasado sem check permanece na lista de Check-ins.
          // Check-in atrasado sem check permanece na lista de Check-ins —
          // mas só enquanto a estadia ainda está aberta (racional da esteira).
          if (
            !resCheckinDone &&
            withinOverdueWindow(r.checkin_date) &&
            stayStillOpenForArrival(r.checkout_date, reservationCheckoutResolved(r))
          )
            return true;

        }
        return false;
      }
      if (to && date > to) return false;
      return true;
    }


    // normalizeCode/findLogsForReservation agora são as funções exportadas no
    // topo do arquivo (normalizeReservationCode/findLogsForReservation) —
    // compartilhadas com getGuideEngagement (dashboard.functions.ts) para que
    // os dois nunca "casem" hóspedes diferentes com a mesma reserva.
    const normalizeCode = normalizeReservationCode;

    const nowHM = nowHHMMSaoPaulo();
    // Auto-distribuição APENAS na importação: quando uma reserva/registro é
    // criado DEPOIS que a estadia já começou (integração nova sincronizando o
    // histórico corrente), o card já nasce em "Em Estadia". Cards que já
    // existiam quando o check-in chegou NUNCA mudam de lista sozinhos — só
    // saem de "Check-ins" quando o usuário marca o check manualmente.
    function isoDateSP(ts: string | null | undefined): string | null {
      if (!ts) return null;
      const d = new Date(ts);
      if (Number.isNaN(d.getTime())) return null;
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Sao_Paulo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(d);
      const pick = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
      return `${pick("year")}-${pick("month")}-${pick("day")}`;
    }
    /**
     * Estadia que já nasceu em andamento no sistema (anúncio recém-conectado, reserva importada depois do dia de
     * entrada) aparece direto em "Em Estadia". A referência é SÓ a criação da RESERVA (`property_reservations.
     * created_at`): abrir o guia ou preencher o formulário (`guide_access_logs`) NUNCA conclui check-in (caso Studio
     * 101, 04/12/2026: o formulário preenchido no dia seguinte fazia o Dashboard dar a entrada como feita).
     */
    function autoStayDone(checkinDate: string, checkoutDate: string | null, createdAt: string | null): boolean {
      if (data.kind !== "checkin") return false;
      if (!checkoutDate || checkoutDate <= today) return false; // precisa estar em estadia (checkout no futuro)
      if (checkinDate >= today) return false; // estadia precisa já ter começado
      const created = isoDateSP(createdAt);
      // Só promove automaticamente se o card foi criado depois do início da estadia.
      return !!created && created > checkinDate;
    }


    function rowFromLog(
      l: (typeof uniqueLogs)[number],
      forceIcal?: { hasIcal: boolean; matched: boolean; icalCheckin: string | null; icalCheckout: string | null },
      extras: (typeof uniqueLogs)[number][] = [],
    ): ArrivalRow | null {
      const p = propMap.get(l.property_id);
      const s = statusMap.get(l.id);
      if (s?.concluded_at) return null;
      // Pedido explícito do cliente (04/09/2026): a previsão (override)
      // manda no dia do card — a data bruta informada pelo hóspede só entra
      // de fallback quando não há previsão registrada.
      const date = s?.arrival_date_override ?? (data.kind === "checkin" ? l.checkin_date : (l.checkout_date ?? l.checkin_date));
      // Imóvel com reserva oficial: o formulário do hóspede é conferido contra
      // ela (campo `ical` do card: nome mantido porque o cache do app fica salvo
      // no aparelho; o conteúdo vem só das reservas oficiais).
      const hasFeed = (resByProp.get(l.property_id)?.length ?? 0) > 0;
      let matched = false;
      let icalCheckin: string | null = null;
      let icalCheckout: string | null = null;
      if (hasFeed) {
        const list = resByProp.get(l.property_id) ?? [];
        // Always anchor the reservation match on the log's CHECK-IN date — guests are
        // reliable about arrival, but often mistype checkout. Trying to match
        // by checkout can snap to the previous/next reservation when the guest
        // typed the wrong departure day.
        const anchor = l.checkin_date;
        const exact = list.find((r) => r.checkin === anchor);
        const near =
          exact ?? list.find((r) => r.checkin === addDaysISO(anchor, -1) || r.checkin === addDaysISO(anchor, 1));
        if (near) {
          matched = true;
          icalCheckin = near.checkin;
          icalCheckout = near.checkout;
        }
      }
      // Card só do formulário do guia (sem reserva oficial): o preenchimento não é prova de entrada (04/12/2026),
      // então aqui não há "estadia virtual" — a entrada só conta confirmada.
      const logDone = logCheckinDone(l.id);
      const overduePending =
        data.kind === "checkin" &&
        !logDone &&
        withinOverdueWindow(l.checkin_date) &&
        stayStillOpenForArrival(l.checkout_date ?? null, logCheckoutResolved(l.id));

      if (data.kind === "checkin" && belongsToCheckoutStage(l.checkin_date, l.checkout_date ?? null)) {

        return null;
      }
      if (
        data.kind === "checkin" &&
        date < (from ?? today) &&
        !(
          data.range !== "tomorrow" &&
          (isCurrentStay(l.checkin_date, l.checkout_date ?? null) || overduePending)
        )
      ) {
        return null;
      }
      // Cards com data anterior a hoje só aparecem sem interação quando a estadia
      // ainda está em andamento ou quando o check-in continua pendente (atrasado).
      if (date < today && !s && !(overduePending && data.range !== "tomorrow")) return null;

      return {
        logId: l.id,
        reservationId: null,
        propertyId: l.property_id,
        propertyName: p?.name ?? null,
        ownerName: p?.ownerName ?? null,
        ownerPhone: p?.ownerPhone ?? null,
        ownerPhoneCountry: p?.ownerPhoneCountry ?? null,
        propertyAddress: p?.address ?? null,
        mapsUrl: p?.maps_url ?? null,
        garageMapsUrl: p?.garage_maps_url ?? null,
        lat: p?.lat ?? null,
        lng: p?.lng ?? null,
        hasPasswords: !!p?.hasPasswords,
        hasAccessInfo: !!p?.hasAccessInfo,
        hasInstructions: !!p?.hasInstructions,
        openedCheckin: hasSeen(openedCheckin, l.property_id, l.guest_name, l.guest_phone),
        openedGuide: hasSeen(openedGuide, l.property_id, l.guest_name, l.guest_phone),
        readInstructions: resolveReadInstructions({
          checkinDone: checkinDoneLogs.has(l.id),
          seen: readInstructions,
          propertyId: l.property_id,
          name: l.guest_name,
          phone: l.guest_phone,
          chatSeen: passwordSeen.chat,
        }),
        viewedPasswords: resolveViewedPasswords({
          checkinDone: checkinDoneLogs.has(l.id),
          accessCodes: p?.accessCodes ?? [],
          seen: passwordSeen,
          propertyId: l.property_id,
          name: l.guest_name,
          phone: l.guest_phone,
        }),
        guestName: l.guest_name,
        guestPhone: l.guest_phone,
        guestPhoneCountry: l.guest_phone_country,
        guestArrivalTime: l.guest_arrival_time,
        standardTime: data.kind === "checkin" ? (p?.checkin_time ?? null) : (p?.checkout_time ?? null),
        standardTimeMax: data.kind === "checkin" ? (p?.checkin_time_max ?? null) : (p?.checkout_time_min ?? null),
        propertyCheckinTime: p?.checkin_time ?? null,
        propertyCheckoutTime: p?.checkout_time ?? null,
        cleaningPriceNormalCents: p?.cleaning_price_normal_cents ?? null,
        cleaningPriceFullCents: p?.cleaning_price_full_cents ?? null,
        date,
        guestCheckin: l.checkin_date,
        guestCheckout: l.checkout_date ?? null,
        reservationCode: l.reservation_code,
        createdAt: l.created_at,
        // Segurança: check-ins com data futura NUNCA podem estar como "done" no kanban.
        // Se por engano foram marcados, voltam a aparecer como pendentes.
        status:
          data.kind === "checkin" && l.checkin_date > today && s?.status === "done"
            ? "pending"
            : s
              ? s.status
              : "pending",
        note: s?.note ?? null,
        mutedUntil: s?.muted_until ?? null,
        arrivalTimeOverride: s?.arrival_time_override ?? null,
        arrivalDateOverride: (s as { arrival_date_override?: string | null } | undefined)?.arrival_date_override ?? null,
        arrivalTimeSource: (s as { arrival_time_source?: string | null } | undefined)?.arrival_time_source ?? null,
        doneAt: s?.done_at ?? null,
        pendingFill: false,
        ical: forceIcal ?? { hasIcal: hasFeed, matched, icalCheckin, icalCheckout },
        additionalGuests: extras.map((e) => ({
          logId: e.id,
          name: e.guest_name,
          phone: e.guest_phone,
          phoneCountry: e.guest_phone_country,
          reservationCode: e.reservation_code,
          arrivalTime: e.guest_arrival_time,
        })),
      };
    }

    function rowFromReservation(
      r: ReservationRow,
      matchedLog: (typeof uniqueLogs)[number] | null,
      extras: (typeof uniqueLogs)[number][] = [],
    ): ArrivalRow | null {
      const p = propMap.get(r.property_id);
      const legacy = placeholderStatus.get(placeholderKey(r.property_id, r.checkin_date, r.checkout_date, data.kind));
      const logStatus = matchedLog ? statusMap.get(matchedLog.id) : undefined;
      const s = reservationStatusMap.get(r.id) ?? legacy ?? logStatus;
      if (s?.concluded_at) return null;
      // Pedido explícito do cliente (04/09/2026): a previsão (override)
      // manda no dia do card — a data bruta da reserva só entra de fallback
      // quando não há previsão registrada. Cast pelo mesmo motivo de
      // `arrivalDateOverride` logo abaixo: `s` pode vir de `legacy`, cujo
      // tipo não lista esse campo (mesmo ele existindo em runtime).
      const resDate = data.kind === "checkin" ? r.checkin_date : r.checkout_date;
      const liveOverride = liveDateOverride(
        (s as { arrival_date_override?: string | null } | undefined)?.arrival_date_override,
        (s as { arrival_date_base?: string | null } | undefined)?.arrival_date_base,
        resDate,
      );
      const date = liveOverride ?? resDate;
      // IMPORTANTE: nunca usar `synced_at` aqui — ele era reescrito a cada sincronização,
      // o que promoveria toda estadia em curso automaticamente. Só a data real de
      // criação do registro (integração nova) pode disparar a auto-distribuição.
      const virtualStay = autoStayDone(r.checkin_date, r.checkout_date, r.created_at ?? null);
      const overduePending =
        data.kind === "checkin" &&
        data.range !== "tomorrow" &&
        !reservationCheckinDone(r) &&
        !virtualStay &&
        withinOverdueWindow(r.checkin_date) &&
        stayStillOpenForArrival(r.checkout_date, reservationCheckoutResolved(r));
      // Datas passadas só entram sem interação quando representam uma estadia
      // vigente ou um check-in ainda pendente (atrasado). Um check-in antigo
      // cuja saída já foi encerrada sai da lista mesmo tendo status gravado —
      // senão vira card morto, atrasado e com o botão travado.
      const keepDespiteStatus = data.kind === "checkin" ? false : !!s;
      if (
        date < today &&
        !keepDespiteStatus &&
        !virtualStay &&
        !overduePending &&
        !(data.kind === "checkin" && isCurrentStay(r.checkin_date, r.checkout_date))
      )
        return null;




      const ident = resolveReservationIdentity(r);
      return {
        logId: matchedLog?.id ?? `ical:${r.id}`,
        reservationId: r.id,
        bookingModality: (r.booking_modality as "instant_book" | "request_to_book" | null) ?? null,
        cancellationPolicy: r.cancellation_policy_category ?? null,
        isNonRefundable: r.is_non_refundable === true,
        cleaningFee: r.cleaning_fee ?? null,
        payoutAmount: r.net_total ?? r.amount ?? null,
        netTotal: r.net_total ?? null,
        hostNetPayout: r.host_net_payout ?? null,
        cohostPayout: r.cohost_payout ?? null,
        propertyId: r.property_id,
        propertyName: p?.name ?? null,
        ownerName: p?.ownerName ?? null,
        ownerPhone: p?.ownerPhone ?? null,
        ownerPhoneCountry: p?.ownerPhoneCountry ?? null,
        propertyAddress: p?.address ?? null,
        mapsUrl: p?.maps_url ?? null,
        garageMapsUrl: p?.garage_maps_url ?? null,
        lat: p?.lat ?? null,
        lng: p?.lng ?? null,
        hasPasswords: !!p?.hasPasswords,
        hasAccessInfo: !!p?.hasAccessInfo,
        hasInstructions: !!p?.hasInstructions,
        openedCheckin: matchedLog ? hasSeen(openedCheckin, matchedLog.property_id, matchedLog.guest_name, matchedLog.guest_phone) : false,
        openedGuide: matchedLog ? hasSeen(openedGuide, matchedLog.property_id, matchedLog.guest_name, matchedLog.guest_phone) : false,
        readInstructions: resolveReadInstructions({
          checkinDone: checkinDoneReservations.has(r.id) || (!!matchedLog && checkinDoneLogs.has(matchedLog.id)),
          seen: readInstructions,
          propertyId: r.property_id,
          name: matchedLog?.guest_name ?? ident.guestName ?? (r as { guest_name?: string | null }).guest_name ?? null,
          phone: matchedLog?.guest_phone ?? ident.guestPhone ?? (r as { guest_phone?: string | null }).guest_phone ?? null,
          chatDeliveredToReservation: chatDeliveredReservations.has(r.id),
          chatSeen: passwordSeen.chat,
        }),
        // Sem log web, cruza com os dados da PRÓPRIA reserva (nome/telefone);
        // check-in concluído ou credencial entregue no chat = já viu.
        viewedPasswords: resolveViewedPasswords({
          checkinDone: checkinDoneReservations.has(r.id) || (!!matchedLog && checkinDoneLogs.has(matchedLog.id)),
          accessCodes: p?.accessCodes ?? [],
          seen: passwordSeen,
          propertyId: r.property_id,
          name: matchedLog?.guest_name ?? ident.guestName ?? (r as { guest_name?: string | null }).guest_name ?? null,
          phone: matchedLog?.guest_phone ?? ident.guestPhone ?? (r as { guest_phone?: string | null }).guest_phone ?? null,
          chatDeliveredToReservation: chatDeliveredReservations.has(r.id),
        }),
        guestName: matchedLog?.guest_name ?? ident.guestName ?? "Reserva Airbnb",
        guestPhone: matchedLog?.guest_phone ?? ident.guestPhone,
        guestPhoneCountry: matchedLog?.guest_phone ? (matchedLog?.guest_phone_country ?? null) : null,
        bookingChannel: ident.channel,
        guestAdults: ident.adults,
        guestChildren: ident.children,
        guestInfants: ident.infants,
        guestPets: ident.pets,
        platformNote: ident.guestMessage,
        platformDetails: ident.platformDetails,
        guestArrivalTime: matchedLog?.guest_arrival_time ?? null,
        standardTime: data.kind === "checkin" ? (p?.checkin_time ?? null) : (p?.checkout_time ?? null),
        standardTimeMax: data.kind === "checkin" ? (p?.checkin_time_max ?? null) : (p?.checkout_time_min ?? null),
        propertyCheckinTime: p?.checkin_time ?? null,
        propertyCheckoutTime: p?.checkout_time ?? null,
        cleaningPriceNormalCents: p?.cleaning_price_normal_cents ?? null,
        cleaningPriceFullCents: p?.cleaning_price_full_cents ?? null,
        date,
        guestCheckin: r.checkin_date,
        guestCheckout: r.checkout_date,
        reservationCode: ident.reservationCode ?? matchedLog?.reservation_code ?? null,
        createdAt: matchedLog?.created_at ?? r.created_at ?? r.synced_at ?? new Date().toISOString(),
        status:
          data.kind === "checkin" && r.checkin_date > today && s?.status === "done"
            ? "pending"
            : s
              ? s.status
              : virtualStay
                ? "done"
                : "pending",
        note: s?.note ?? null,
        mutedUntil: s?.muted_until ?? null,
        arrivalTimeOverride: s?.arrival_time_override ?? null,
        arrivalDateOverride: liveOverride,
        arrivalTimeSource: (s as { arrival_time_source?: string | null } | undefined)?.arrival_time_source ?? null,
        doneAt: s?.done_at ?? null,
        pendingFill: !matchedLog,
        ical: { hasIcal: true, matched: true, icalCheckin: r.checkin_date, icalCheckout: r.checkout_date },
        // Quem vem junto: os formulários do guia mandam; sem eles, os nomes extras que a plataforma informou.
        additionalGuests:
          extras.length > 0
            ? extras.map((e) => ({
                logId: e.id,
                name: e.guest_name,
                phone: e.guest_phone,
                phoneCountry: e.guest_phone_country,
                reservationCode: e.reservation_code,
                arrivalTime: e.guest_arrival_time,
              }))
            : ident.additionalGuestNames.map((name, i) => ({
                logId: `platform:${r.id}:${i}`,
                name,
                phone: null,
                phoneCountry: null,
                reservationCode: null,
                arrivalTime: null,
              })),
      };
    }

    const rows: ArrivalRow[] = [];
    const usedLogIds = new Set<string>();

    const _filtered = reservationRows.filter(reservationInRange);
    for (const r of _filtered) {
      const { primary: matchedLog, extras } = findLogsForReservation(uniqueLogs, r, data.kind);
      if (matchedLog) usedLogIds.add(matchedLog.id);
      for (const e of extras) usedLogIds.add(e.id);
      const row = rowFromReservation(r, matchedLog, extras);
      if (row) rows.push(row);
    }
    // Imóvel sem reserva oficial: agrupa logs manuais do mesmo grupo (mesmo
    // imóvel + período + código) num único card, com os demais como acompanhantes.
    const nonIcalGroups = new Map<string, (typeof uniqueLogs)[number][]>();
    for (const l of uniqueLogs) {
      if (usedLogIds.has(l.id)) continue;
      if ((resByProp.get(l.property_id)?.length ?? 0) > 0) continue;
      const code = normalizeCode(l.reservation_code);
      const key = code
        ? `${l.property_id}|code|${code}`
        : `${l.property_id}|dates|${l.checkin_date}|${l.checkout_date ?? ""}`;
      const arr = nonIcalGroups.get(key) ?? [];
      arr.push(l);
      nonIcalGroups.set(key, arr);
    }
    for (const group of nonIcalGroups.values()) {
      // Principal = primeiro acesso ao guia (created_at mais antigo).
      group.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
      const [primary, ...extras] = group;
      const row = rowFromLog(primary, undefined, extras);
      if (row) rows.push(row);
    }

    // Esteira: um card só pode aparecer em Checkouts/Em Limpeza depois que o
    // check-in correspondente foi marcado como feito. Enquanto o check-in
    // estiver pendente (mesmo atrasado), o card fica retido em Check-ins.
    // Auto-promoção virtual: se a estadia já está em andamento (checkin no
    // passado, ou hoje após o horário padrão de entrada), o check-in é
    // considerado feito virtualmente para efeito da esteira — assim o card
    // avança para Checkouts/Em Limpeza sem precisar de clique manual.
    function virtualCheckinDone(r: ArrivalRow): boolean {
      // Só há promoção automática quando o registro nasceu DEPOIS do início da
      // estadia (integração nova importando histórico corrente). Cards que já
      // existiam quando a data chegou exigem o check manual.
      const ci = r.guestCheckin;
      if (!ci) return false;
      const created = isoDateSP(r.createdAt);
      return !!created && created > ci;
    }

    const gatedRows =
      data.kind === "checkout"
        ? rows.filter((r) => {
            // "Não Compareceu" nunca vira card de Checkout/Limpeza — sai da
            // esteira ANTES de qualquer outra regra (inclusive "tomorrow" e
            // estadia em curso, abaixo), independente de como o card chegou
            // (log manual ou reserva oficial).
            const noShow =
              !!(r.logId && !r.logId.startsWith("ical:") && checkinNoShowLogs.has(r.logId)) ||
              !!(r.reservationId && checkinNoShowReservations.has(r.reservationId)) ||
              // Rede de segurança por ESTADIA — pega o caso em que os dois
              // lados não compartilham identificador (ver checkinNoShowStays).
              !!(r.propertyId && r.guestCheckin && checkinNoShowStays.has(`${r.propertyId}|${r.guestCheckin}`));
            if (noShow) return false;
            const logDone = !!(r.logId && !r.logId.startsWith("ical:") && checkinDoneLogs.has(r.logId));
            const resDone = !!(r.reservationId && checkinDoneReservations.has(r.reservationId));
            const logExplicitlyPending = !!(r.logId && !r.logId.startsWith("ical:") && checkinPendingLogs.has(r.logId));
            const resExplicitlyPending = !!(r.reservationId && checkinPendingReservations.has(r.reservationId));
            if (data.range === "tomorrow") return true;
            const vDone = virtualCheckinDone(r);
            // O dia do checkout já chegou (ou passou) e a estadia começou: a
            // saída é real e precisa aparecer, mesmo sem check-in marcado.
            const stayEnded = !!(r.guestCheckout && r.guestCheckout <= today && r.guestCheckin && r.guestCheckin <= today);
            if (stayEnded) return true;
            // Estadia com check-in no passado (ou hoje após o horário padrão) já
            // está em curso fisicamente — o card precisa aparecer em Checkouts
            // mesmo que exista um status de check-in "pending" legado.
            if (!logDone && !resDone && !vDone && (logExplicitlyPending || resExplicitlyPending)) return false;
            return logDone || resDone || vDone;

          })
        : rows;
    function isBetterOperationalRow(candidate: ArrivalRow, current: ArrivalRow): boolean {
      const score = (r: ArrivalRow) => {
        let v = 0;
        if (r.status === "done") v += 100;
        if (!r.pendingFill && r.guestName && r.guestName !== r.reservationCode) v += 40;
        if (r.reservationCode) v += 20;
        if (r.ical.matched) v += 10;
        if (r.openedCheckin) v += 4;
        if (r.viewedPasswords) v += 2;
        return v;
      };
      const scoreDiff = score(candidate) - score(current);
      if (scoreDiff !== 0) return scoreDiff > 0;
      return new Date(candidate.createdAt).getTime() > new Date(current.createdAt).getTime();
    }

    function dedupeCheckoutRows(input: ArrivalRow[]): ArrivalRow[] {
      if (data.kind !== "checkout") return [...input];
      // Deduplica apenas a MESMA reserva quando ela chegou por caminhos
      // diferentes (status por log legado + status por reservation_id). Não
      // deduplicamos por imóvel+data: back-to-back e correções de datas precisam
      // continuar fiéis à identidade da reserva HM….
      const byPropertyAndCheckout = new Map<string, ArrivalRow>();
      for (const row of input) {
        const key = `${row.reservationCode ?? row.reservationId ?? row.logId}|${row.propertyId}|${row.guestCheckin}|${row.guestCheckout ?? ""}|${row.date}`;
        const current = byPropertyAndCheckout.get(key);
        if (!current || isBetterOperationalRow(row, current)) {
          byPropertyAndCheckout.set(key, row);
        }
      }
      return Array.from(byPropertyAndCheckout.values());
    }

    const finalRows = dedupeCheckoutRows(gatedRows);
    rows.length = 0;
    rows.push(...finalRows);

    // Prioridade: ATRASADO → data → horário previsto (override do anfitrião ou
    // informado pelo hóspede) → ordem alfabética da residência. O horário padrão
    // da propriedade NÃO entra na chave de ordenação — só o previsto/manual manda.
    //
    // ATRASADO SEMPRE NO TOPO (pedido explícito, 18/09/2026: "checkin atrasado
    // precisa ser prioridade máxima no topo da lista... isso tem que valer para
    // os demais status também"). Antes a lista era só data DESC — ou seja, um
    // check-in esquecido ontem CAÍA para o fim da lista hoje, justamente o
    // contrário do que precisa acontecer. Vale para chegada e para saída: a
    // regra é "a data já passou e a ação continua pendente", sem olhar o lado.
    // Entre os atrasados, o mais antigo vem primeiro — quanto mais tempo
    // esperando, mais em cima.
    // A regra mora em `arrival-order.ts` (a mesma que o painel usa): atrasado → pendente →
    // concluído, com o relógio de CADA lista (chegada usa a previsão de chegada; saída, a de
    // saída; sem previsão, o horário limite/inicial do imóvel — só para ordenar).
    rows.sort((a, b) => compareArrivalRowsServer(a, b, data.kind, today));

    return { rows };
}

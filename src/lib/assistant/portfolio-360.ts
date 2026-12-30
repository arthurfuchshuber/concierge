// VISÃO 360° DA OPERAÇÃO (03/12/2026): agregações do portfólio inteiro para o Copiloto — panorama do dia, comparativo de
// imóveis, financeiro consolidado e agrupamento de complexos/condomínios.
// Tudo recebe o cliente DA PESSOA (RLS) e a lista de imóveis que ela enxerga; nada aqui importa o cliente administrativo.
// Só LÊ. Onde o dado não existe no cadastro, o resultado diz que não existe (não inventa).
// (Comentários de linha de propósito: bloco longo em `src/lib/` entra na base do Assistente do Painel.)
import type { GestaoDerivada } from "./management-fee";
import { publicPropertyTitle } from "@/lib/guest-ai/data/public-title";
import { addressKey, buildPropertyComplex } from "@/lib/guest-ai/property-complex";
import { byListing, groupEarnings, type EarningsRow } from "@/lib/listing-earnings";
import {
  ledgerTotals,
  reconcileProperty,
  repasseLiquido,
  totaisDoExtrato,
  type ReconcileReservation,
} from "./finance-reconcile";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyClient = { from: (t: string) => any };

const DAY_MS = 86_400_000;
const REAL_STATUSES = ["confirmed", "completed"];
export const BLOCKED_STATUS = "blocked";
const round2 = (v: number) => Math.round(v * 100) / 100;

// ─────────────────────────────── datas ───────────────────────────────

export function todayInSaoPaulo(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(now);
}

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, toInclusive: string): number {
  return (
    Math.round(
      (Date.parse(`${toInclusive}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS,
    ) + 1
  );
}

export type Periodo = "hoje" | "amanha" | "7dias" | "mes";
export const PERIODOS: Periodo[] = ["hoje", "amanha", "7dias", "mes"];

export function periodWindow(periodo: Periodo, today: string): { de: string; ate: string } {
  if (periodo === "amanha") {
    const d = addDays(today, 1);
    return { de: d, ate: d };
  }
  if (periodo === "7dias") return { de: today, ate: addDays(today, 6) };
  if (periodo === "mes") {
    const [y, m] = today.split("-").map(Number) as [number, number];
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return {
      de: `${y}-${String(m).padStart(2, "0")}-01`,
      ate: `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}`,
    };
  }
  return { de: today, ate: today };
}

// ─────────────────────────────── ocupação ───────────────────────────────

export type StayRow = {
  property_id: string;
  checkin_date: string;
  checkout_date: string;
  status: string;
};

// noites ocupadas dentro da janela: a estadia ocupa de check-in até a véspera do check-out
export function occupiedNights(
  stay: Pick<StayRow, "checkin_date" | "checkout_date">,
  de: string,
  ate: string,
): number {
  const from = stay.checkin_date > de ? stay.checkin_date : de;
  const lastNight = addDays(stay.checkout_date, -1);
  const to = lastNight < ate ? lastNight : ate;
  return from > to ? 0 : daysBetween(from, to);
}

export function occupancyByProperty(
  stays: StayRow[],
  propertyIds: string[],
  de: string,
  ate: string,
) {
  const days = daysBetween(de, ate);
  const out = new Map<
    string,
    { noitesOcupadas: number; noitesNoPeriodo: number; taxaPct: number }
  >();
  for (const id of propertyIds)
    out.set(id, { noitesOcupadas: 0, noitesNoPeriodo: days, taxaPct: 0 });
  for (const s of stays) {
    if (!REAL_STATUSES.includes(s.status)) continue;
    const row = out.get(s.property_id);
    if (row) row.noitesOcupadas += occupiedNights(s, de, ate);
  }
  for (const row of out.values())
    row.taxaPct = round2(
      (Math.min(row.noitesOcupadas, row.noitesNoPeriodo) / row.noitesNoPeriodo) * 100,
    );
  return out;
}

// F9 (L3): noites fechadas por bloqueio e noites de fato livres (sem reserva NEM bloqueio). Contagem por noite, então
// reserva e bloqueio na mesma data não se somam. A taxa de ocupação NÃO muda: bloqueio não é ocupação.
export function freeNightsByProperty(
  rows: StayRow[],
  propertyIds: string[],
  de: string,
  ate: string,
) {
  const days = daysBetween(de, ate);
  const nights = new Map(
    propertyIds.map((id) => [id, { reservada: new Set<string>(), bloqueada: new Set<string>() }]),
  );
  for (const r of rows) {
    const n = nights.get(r.property_id);
    if (!n) continue;
    const alvo =
      r.status === BLOCKED_STATUS
        ? n.bloqueada
        : REAL_STATUSES.includes(r.status)
          ? n.reservada
          : null;
    if (!alvo) continue;
    const first = r.checkin_date > de ? r.checkin_date : de;
    for (let i = 0, d = first; i < occupiedNights(r, de, ate); i += 1, d = addDays(d, 1))
      alvo.add(d);
  }
  return new Map(
    [...nights].map(([id, n]) => {
      const soBloqueio = [...n.bloqueada].filter((d) => !n.reservada.has(d)).length;
      return [
        id,
        { noitesBloqueadas: soBloqueio, noitesLivres: days - n.reservada.size - soBloqueio },
      ] as const;
    }),
  );
}

export function globalOccupancyPct(
  stays: StayRow[],
  propertyIds: string[],
  de: string,
  ate: string,
): number {
  if (!propertyIds.length) return 0;
  const per = occupancyByProperty(stays, propertyIds, de, ate);
  let occ = 0;
  for (const v of per.values()) occ += Math.min(v.noitesOcupadas, v.noitesNoPeriodo);
  return round2((occ / (propertyIds.length * daysBetween(de, ate))) * 100);
}

// ─────────────────────────────── panorama ───────────────────────────────

type ResRow = StayRow & { id: string };
type CheckoutStatusRow = {
  reservation_id: string | null;
  status: string | null;
  done_at: string | null;
  concluded_at: string | null;
  cleaning_type: string | null;
  assigned_provider_id: string | null;
};
type TaskRow = { property_id: string | null; category: string; priority: string; status: string };

type LimpezasContagem = { aguardando: number; emAndamento: number; concluidas: number; naoRealizadas: number };
type PendenciasContagem = { total: number; manutencao: number; altaPrioridade: number };

export type Panorama = {
  periodo: { de: string; ate: string; hoje: string };
  imoveisAtivos: number;
  // `null` = a leitura falhou (o motivo está em `lacunas`); zero só quando foi lido e não havia.
  checkins: number | null;
  checkouts: number | null;
  limpezas: LimpezasContagem | null;
  ocupacaoGlobalPct: number | null;
  pendenciasAbertas: PendenciasContagem | null;
  alertas: { checkoutsAtrasados: number; limpezasNaoIniciadas: number } | null;
  topManutencao: Array<{ imovelId: string; imovel: string; abertas: number }> | null;
  premissas: string[];
  lacunas: string[];
  detalhes?: PanoramaDetalhes | null;
};

type SituacaoLimpeza = "aguardando" | "em_andamento" | "concluida" | "nao_realizada";
type SaidaItem = { reservationId: string; imovelId: string; imovel: string; saida: string };
export type PanoramaDetalhes = {
  porImovel: Array<{
    imovelId: string;
    imovel: string;
    checkins: number;
    checkouts: number;
    limpezas: LimpezasContagem;
    checkoutsAtrasados: number;
    limpezasNaoIniciadas: number;
    pendenciasAbertas: PendenciasContagem | null;
  }>;
  checkoutsAtrasados: SaidaItem[];
  limpezasNaoIniciadas: SaidaItem[];
  limpezas: Array<SaidaItem & { situacao: SituacaoLimpeza }>;
  listasCortadas?: string[];
};
const DETAIL_LIST_MAX = 60;

const chunk = <T>(arr: T[], size: number) => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

function checkoutDone(s: CheckoutStatusRow | undefined) {
  return Boolean(s && (s.status === "done" || s.done_at));
}

// Estado de cada limpeza (uma por check-out real), pelo mesmo registro que a Fila de Limpeza e `property-live-state`
// usam: só `concluded_at` conclui. A baixa do check-out libera o imóvel, não prova limpeza feita. Conclusão sem tipo é
// "Limpeza não será realizada". Em andamento = prestador designado; aguardando = sem prestador.
function cleaningState(s: CheckoutStatusRow | undefined): SituacaoLimpeza {
  if (s?.concluded_at) return s.cleaning_type ? "concluida" : "nao_realizada";
  return s?.assigned_provider_id ? "em_andamento" : "aguardando";
}

export function classifyCleanings(checkouts: ResRow[], statuses: Map<string, CheckoutStatusRow>) {
  const out = { aguardando: 0, emAndamento: 0, concluidas: 0, naoRealizadas: 0 };
  for (const r of checkouts) {
    const s = cleaningState(statuses.get(r.id));
    if (s === "concluida") out.concluidas += 1;
    else if (s === "nao_realizada") out.naoRealizadas += 1;
    else if (s === "em_andamento") out.emAndamento += 1;
    else out.aguardando += 1;
  }
  return out;
}

const countPending = (tasks: TaskRow[]) => ({
  total: tasks.length,
  manutencao: tasks.filter((t) => t.category === "maintenance").length,
  altaPrioridade: tasks.filter((t) => t.priority === "high").length,
});

// F9 (L2): os itens que formam os números do panorama. Recebe as MESMAS listas já classificadas em `loadPanorama`;
// nada é recalculado por outra regra, então a soma dos itens sempre bate com o número.
function buildDetalhes(a: {
  names: Map<string, string>;
  checkins: ResRow[];
  checkouts: ResRow[];
  atrasados: ResRow[];
  naoIniciadas: ResRow[];
  statuses: Map<string, CheckoutStatusRow>;
  tasks: TaskRow[] | null;
}): PanoramaDetalhes {
  const item = (r: ResRow): SaidaItem => ({
    reservationId: r.id,
    imovelId: r.property_id,
    imovel: a.names.get(r.property_id) ?? "(sem nome)",
    saida: r.checkout_date,
  });
  const porData = (x: ResRow, y: ResRow) =>
    x.checkout_date.localeCompare(y.checkout_date) || x.id.localeCompare(y.id);
  const cortadas: string[] = [];
  const lista = (nome: string, rows: ResRow[]) => {
    if (rows.length > DETAIL_LIST_MAX) cortadas.push(nome);
    return [...rows].sort(porData).slice(0, DETAIL_LIST_MAX);
  };
  const detalhes: PanoramaDetalhes = {
    porImovel: [...a.names].map(([imovelId, imovel]) => {
      const de = (rows: ResRow[]) => rows.filter((r) => r.property_id === imovelId);
      return {
        imovelId,
        imovel,
        checkins: de(a.checkins).length,
        checkouts: de(a.checkouts).length,
        limpezas: classifyCleanings(de(a.checkouts), a.statuses),
        checkoutsAtrasados: de(a.atrasados).length,
        limpezasNaoIniciadas: de(a.naoIniciadas).length,
        pendenciasAbertas: a.tasks
          ? countPending(a.tasks.filter((t) => t.property_id === imovelId))
          : null,
      };
    }),
    checkoutsAtrasados: lista("checkoutsAtrasados", a.atrasados).map(item),
    limpezasNaoIniciadas: lista("limpezasNaoIniciadas", a.naoIniciadas).map(item),
    limpezas: lista("limpezas", a.checkouts).map((r) => ({
      ...item(r),
      situacao: cleaningState(a.statuses.get(r.id)),
    })),
  };
  return cortadas.length ? { ...detalhes, listasCortadas: cortadas } : detalhes;
}

export async function loadPanorama(args: {
  db: AnyClient;
  properties: Array<{ id: string; name: string }>;
  periodo: Periodo;
  today?: string;
  detalhar?: boolean;
}): Promise<Panorama> {
  const today = args.today ?? todayInSaoPaulo();
  const { de, ate } = periodWindow(args.periodo, today);
  const ids = args.properties.map((p) => p.id);
  const names = new Map(args.properties.map((p) => [p.id, p.name]));
  const lacunas: string[] = [];
  const base: Panorama = {
    periodo: { de, ate, hoje: today },
    imoveisAtivos: ids.length,
    checkins: 0,
    checkouts: 0,
    limpezas: { aguardando: 0, emAndamento: 0, concluidas: 0, naoRealizadas: 0 },
    ocupacaoGlobalPct: 0,
    pendenciasAbertas: { total: 0, manutencao: 0, altaPrioridade: 0 },
    alertas: { checkoutsAtrasados: 0, limpezasNaoIniciadas: 0 },
    topManutencao: [],
    premissas: [
      "check-ins/check-outs = reservas confirmadas ou concluídas (bloqueios e canceladas não contam; quem não compareceu não gera check-out nem limpeza)",
      "limpeza concluída = limpeza finalizada (a baixa do check-out sozinha não conclui); em andamento = prestador designado e ainda não finalizada; aguardando = sem prestador e não finalizada; não realizada = dispensada pela equipe",
      "alertas olham os últimos 2 dias: check-out sem baixa, e limpeza de check-out sem prestador e não finalizada",
      "sem baixa, sem prestador ou não finalizada = falta de registro no sistema, não prova de que não foi feito",
      "ocupação = noites ocupadas ÷ (imóveis × dias do período)",
    ],
    lacunas,
  };
  if (!ids.length) return base;

  const lookback = addDays(today, -2);
  const from = lookback < de ? lookback : de;
  const [resQ, taskQ] = await Promise.all([
    args.db
      .from("property_reservations")
      .select("id, property_id, checkin_date, checkout_date, status")
      .in("property_id", ids)
      .in("status", REAL_STATUSES)
      .lte("checkin_date", ate)
      .gte("checkout_date", from)
      .limit(3000),
    args.db
      .from("tasks")
      .select("property_id, category, priority, status")
      .in("property_id", ids)
      .eq("status", "pending")
      .limit(3000),
  ]);
  if (resQ.error) lacunas.push("não consegui ler as reservas");
  if (taskQ.error) lacunas.push("não consegui ler as pendências");
  const reservas = ((resQ.data ?? []) as ResRow[]).filter((r) => REAL_STATUSES.includes(r.status));
  const tasks = (taskQ.data ?? []) as TaskRow[];

  const inWin = (d: string) => d >= de && d <= ate;
  const saidasLidas = reservas.filter((r) => inWin(r.checkout_date));
  const checkinsJanela = reservas.filter((r) => inWin(r.checkin_date));
  base.checkins = checkinsJanela.length;

  // baixa/prestador dos check-outs (janela + últimos 2 dias, para os alertas)
  const recentesLidas = reservas.filter((r) => r.checkout_date >= lookback && r.checkout_date <= today);
  const alvo = [...new Map([...saidasLidas, ...recentesLidas].map((r) => [r.id, r])).values()];
  const statuses = new Map<string, CheckoutStatusRow>();
  const naoCompareceu = new Set<string>();
  let baixaLida = true;
  for (const part of chunk(
    alvo.map((r) => r.id),
    300,
  )) {
    const { data, error } = await args.db
      .from("guest_arrival_status")
      .select("reservation_id, kind, status, done_at, concluded_at, cleaning_type, assigned_provider_id")
      .in("kind", ["checkin", "checkout"])
      .in("reservation_id", part);
    if (error) {
      baixaLida = false;
      lacunas.push("não consegui ler a baixa dos check-outs");
      break;
    }
    for (const s of (data ?? []) as Array<CheckoutStatusRow & { kind: string }>) {
      if (!s.reservation_id) continue;
      if (s.kind === "checkout") statuses.set(s.reservation_id, s);
      else if (s.status === "no_show") naoCompareceu.add(s.reservation_id);
    }
  }
  // Mesma regra do quadro (titular, 04/12/2026): quem não compareceu não tem saída nem limpeza.
  const houveEstadia = (r: ResRow) => !naoCompareceu.has(r.id);
  const checkoutsJanela = saidasLidas.filter(houveEstadia);
  const recentes = recentesLidas.filter(houveEstadia);
  base.checkouts = checkoutsJanela.length;
  base.limpezas = classifyCleanings(checkoutsJanela, statuses);
  base.ocupacaoGlobalPct = globalOccupancyPct(reservas, ids, de, ate);
  const atrasados = recentes.filter(
    (r) => r.checkout_date < today && !checkoutDone(statuses.get(r.id)),
  );
  const naoIniciadas = recentes.filter((r) => cleaningState(statuses.get(r.id)) === "aguardando");
  base.alertas = {
    checkoutsAtrasados: atrasados.length,
    limpezasNaoIniciadas: naoIniciadas.length,
  };
  base.pendenciasAbertas = countPending(tasks);
  const porImovel = new Map<string, number>();
  for (const t of tasks)
    if (t.category === "maintenance" && t.property_id)
      porImovel.set(t.property_id, (porImovel.get(t.property_id) ?? 0) + 1);
  base.topManutencao = [...porImovel.entries()]
    .sort((a, b) => b[1] - a[1] || String(names.get(a[0])).localeCompare(String(names.get(b[0]))))
    .slice(0, 3)
    .map(([imovelId, abertas]) => ({
      imovelId,
      imovel: names.get(imovelId) ?? "(sem nome)",
      abertas,
    }));
  if (reservas.length >= 3000) lacunas.push("muitas reservas: contagens podem estar truncadas");
  // Falha de leitura nunca vira zero: o número que dependia dela sai como não confirmado.
  if (resQ.error) {
    base.checkins = null;
    base.checkouts = null;
    base.ocupacaoGlobalPct = null;
  }
  if (resQ.error || !baixaLida) {
    base.limpezas = null;
    base.alertas = null;
  }
  if (taskQ.error) {
    base.pendenciasAbertas = null;
    base.topManutencao = null;
  }
  if (args.detalhar) {
    // Sem reservas ou sem a baixa, qualquer item seria palpite: `null` + a lacuna já registrada, nunca lista vazia.
    base.detalhes =
      resQ.error || !baixaLida
        ? null
        : buildDetalhes({
            names,
            checkins: checkinsJanela,
            checkouts: checkoutsJanela,
            atrasados,
            naoIniciadas,
            statuses,
            tasks: taskQ.error ? null : tasks,
          });
  }
  return base;
}

// Linhas curtas para o contexto de cada turno (dados, não instruções).
export function renderPanoramaLines(p: Panorama): string[] {
  const NAO_LIDO = "não foi possível ler agora (não é zero)";
  const l = p.limpezas;
  const pend = p.pendenciasAbertas;
  const movimento =
    p.checkins === null || p.checkouts === null
      ? `check-ins e check-outs: ${NAO_LIDO}`
      : `${p.checkins} check-in(s), ${p.checkouts} check-out(s)`;
  const limpezas = l
    ? `${l.aguardando} aguardando, ${l.emAndamento} em andamento, ${l.concluidas} concluída(s)${l.naoRealizadas ? `, ${l.naoRealizadas} não realizada(s)` : ""}`
    : NAO_LIDO;
  const lines = [
    `PANORAMA OPERACIONAL DE HOJE (${p.periodo.hoje}): ${p.imoveisAtivos} imóvel(is) ativo(s); ${movimento}; limpezas: ${limpezas}.`,
    pend
      ? `Pendências abertas: ${pend.total} (${pend.manutencao} de manutenção, ${pend.altaPrioridade} de alta prioridade).`
      : `Pendências abertas: ${NAO_LIDO}.`,
  ];
  // Falta de registro não prova que não foi feito (M7.5.78): a linha vai em todo turno e diz só o que o sistema sabe.
  if (!p.alertas) return [...lines, `Saídas e limpezas sem registro: ${NAO_LIDO}.`];
  const alertas: string[] = [];
  if (p.alertas.checkoutsAtrasados)
    alertas.push(`${p.alertas.checkoutsAtrasados} saída(s) de dias anteriores sem baixa`);
  if (p.alertas.limpezasNaoIniciadas)
    alertas.push(`${p.alertas.limpezasNaoIniciadas} limpeza(s) sem prestador e não finalizada(s)`);
  lines.push(
    alertas.length
      ? `Sem registro no sistema (pode já ter sido feito): ${alertas.join("; ")}.`
      : "Saídas e limpezas sem registro: nenhuma identificada.",
  );
  return lines;
}

// ─────────────────────────────── portfólio comparativo ───────────────────────────────

export const norm = (v: unknown) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

type Amenity = { name: string; available: boolean };
export function amenityList(raw: unknown): Amenity[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((a) => a as Record<string, unknown>)
    .filter((a) => typeof a?.name === "string")
    .map((a) => ({ name: String(a.name).trim(), available: a.available !== false }));
}

// comodidade pedida (ex.: "ar") casa por texto no nome; só conta comodidade marcada como disponível
export function hasAmenity(raw: unknown, wanted: string): boolean {
  const w = norm(wanted);
  if (!w) return true;
  return amenityList(raw).some((a) => a.available && norm(a.name).includes(w));
}

export type PropertyRow = {
  id: string;
  name: string | null;
  short_description?: string | null;
  address: string | null;
  address_note?: string | null;
  city: string | null;
  state?: string | null;
  apartment_number?: string | null;
  apartment_floor?: string | null;
  in_condominium: boolean | null;
  has_elevator?: boolean | null;
  parking_spots?: string[] | null;
  gate_label?: string | null;
  airbnb_guest_count: number | null;
  airbnb_bedroom_count: number | null;
  airbnb_bathroom_count: number | null;
  airbnb_amenities: unknown;
};

export const PORTFOLIO_COLUMNS =
  "id, name, short_description, address, address_note, city, state, apartment_number, apartment_floor, in_condominium, has_elevator, parking_spots, gate_label, airbnb_guest_count, airbnb_bedroom_count, airbnb_bathroom_count, airbnb_amenities";

// Chave do prédio/complexo: a MESMA da IA de hóspedes (rua + número + cidade, sem apto nem CEP). Sem número: endereço sem o número da unidade + cidade. Sem endereço não há como agrupar (chave nula).
export function complexKey(p: Pick<PropertyRow, "address" | "city">): string | null {
  const key = addressKey(p.address, p.city);
  if (key) return key;
  const a = norm(p.address)
    .replace(
      /\s*[-,]?\s*\b(apto|apt|ap|apartamento|unidade|sala|casa|studio|estudio|loja)\b\.?\s*[\w-]*\s*$/i,
      "",
    )
    .replace(/\s+/g, " ")
    .trim();
  return a ? `${a}|${norm(p.city)}` : null;
}

export type PropertyFilters = {
  cidade?: string | null;
  bairro?: string | null;
  endereco?: string | null;
  capacidadeMinima?: number | null;
  comodidades?: string[] | null;
  ids?: string[] | null;
};

export function filterProperties(rows: PropertyRow[], f: PropertyFilters): PropertyRow[] {
  const ids = f.ids?.length ? new Set(f.ids) : null;
  const cidade = norm(f.cidade);
  const bairro = norm(f.bairro);
  const endereco = norm(f.endereco);
  const cap =
    f.capacidadeMinima != null && Number.isFinite(f.capacidadeMinima) ? f.capacidadeMinima : null;
  const com = (f.comodidades ?? []).filter((c) => norm(c));
  return rows.filter((p) => {
    if (ids && !ids.has(p.id)) return false;
    // não existe coluna de bairro: ele só aparece dentro do texto do endereço
    const addr = norm(`${p.address ?? ""} ${p.address_note ?? ""}`);
    if (cidade && !norm(p.city).includes(cidade)) return false;
    if (bairro && !addr.includes(bairro)) return false;
    if (endereco && !addr.includes(endereco) && !norm(p.name).includes(endereco)) return false;
    if (cap != null && (p.airbnb_guest_count ?? 0) < cap) return false;
    return com.every((c) => hasAmenity(p.airbnb_amenities, c));
  });
}

export function describeProperty(
  p: PropertyRow,
  occ: { noitesOcupadas: number; noitesNoPeriodo: number; taxaPct: number } | undefined,
  siblings: number,
  livre?: { noitesBloqueadas: number; noitesLivres: number },
) {
  const bloqueadas = livre?.noitesBloqueadas ?? 0;
  const status = !occ
    ? "sem dado de ocupação"
    : occ.noitesOcupadas >= occ.noitesNoPeriodo
      ? "ocupado o período todo"
      : bloqueadas >= occ.noitesNoPeriodo
        ? "bloqueado o período todo"
        : bloqueadas && livre?.noitesLivres === 0
          ? "sem noite livre (reservas e bloqueio)"
          : occ.noitesOcupadas > 0
            ? "parcialmente ocupado"
            : bloqueadas
              ? "parcialmente bloqueado"
              : "livre no período";
  return {
    id: p.id,
    nome: p.name ?? "(sem nome)",
    endereco: p.address ?? null,
    cidade: p.city ?? null,
    capacidadeHospedes: p.airbnb_guest_count,
    quartos: p.airbnb_bedroom_count,
    banheiros: p.airbnb_bathroom_count,
    ocupacao: occ
      ? {
          situacao: status,
          noitesOcupadas: occ.noitesOcupadas,
          noitesNoPeriodo: occ.noitesNoPeriodo,
          taxaPct: occ.taxaPct,
          ...(livre ?? {}),
        }
      : { situacao: status },
    emCondominio: Boolean(p.in_condominium),
    compartilhaEdificio: siblings > 1,
    unidadesNoMesmoEndereco: siblings,
  };
}

// ─────────────────────────────── complexos ───────────────────────────────

const COMMON_AREA =
  /piscina|academia|churrasqueira|sauna|playground|brinquedoteca|sal[aã]o de festas|coworking|quadra|portaria|garagem|estacionamento|lavanderia compartilhada|elevador/i;

export function groupComplexes(rows: PropertyRow[]) {
  const groups = new Map<string, PropertyRow[]>();
  for (const p of rows) {
    const k = complexKey(p) ?? `sem-endereco:${p.id}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  return [...groups.entries()].map(([key, units]) => {
    const areas = new Map<string, number>();
    const bump = (item: string) => areas.set(item, (areas.get(item) ?? 0) + 1);
    for (const u of units) {
      const seen = new Set<string>();
      for (const a of amenityList(u.airbnb_amenities))
        if (a.available && COMMON_AREA.test(a.name)) seen.add(a.name);
      if (u.gate_label) seen.add(`Portão/acesso: ${u.gate_label}`);
      if (u.has_elevator) seen.add("Elevador");
      if (u.parking_spots?.length) seen.add("Vaga(s) de garagem cadastrada(s)");
      for (const s of seen) bump(s);
    }
    const condo = units.some((u) => u.in_condominium);
    // A natureza das áreas externas é a MESMA leitura da IA de hóspedes: comodidade declarada não prova uso comum.
    const locais = units.map((u) => ({
      id: u.id,
      name: publicPropertyTitle(u.name),
      shortDescription: u.short_description ?? null,
      address: u.address,
      city: u.city,
    }));
    const natureza = new Map(locais.map((u) => [u.id, buildPropertyComplex(u, locais)?.outdoorAreas ?? null]));
    return {
      endereco: units[0]?.address ?? null,
      cidade: units[0]?.city ?? null,
      emCondominio: condo,
      totalUnidades: units.length,
      areasDeclaradas: [...areas.entries()].map(([item, unidades]) => ({
        item,
        declaradoEmUnidades: unidades,
      })),
      unidades: units.map((u) => ({
        id: u.id,
        nome: u.name ?? "(sem nome)",
        apartamento: u.apartment_number ?? null,
        andar: u.apartment_floor ?? null,
        capacidadeHospedes: u.airbnb_guest_count,
        quartos: u.airbnb_bedroom_count,
        banheiros: u.airbnb_bathroom_count,
        vagasGaragem: u.parking_spots?.length ?? 0,
        emCondominio: Boolean(u.in_condominium),
        areasExternas: natureza.get(u.id) ?? null,
      })),
      observacao: key.startsWith("sem-endereco:")
        ? "imóvel sem endereço cadastrado: não dá para saber se divide prédio com outro"
        : "areasDeclaradas é o que o cadastro e o anúncio de cada unidade declaram, não prova de uso comum; areasExternas diz a natureza: compartilhada = alguma unidade do local declara uso comum; privativa_declarada = é só daquela unidade; multiplas_unidades = há outras unidades e nenhuma declara; null = sem outra unidade no local",
    };
  });
}

// ─────────────────────────────── financeiro consolidado ───────────────────────────────

type FinReservation = ReconcileReservation & { property_id: string };
type LedgerRow = {
  property_id: string | null;
  direction: string;
  amount: number | string;
  paid_at: string | null;
};

/** Faturamento de cada anúncio, isolado: o principal primeiro. Linhas de `listing_earnings`. */
export function receitaPorAnuncio(rows: readonly EarningsRow[]) {
  return byListing(rows)
    .map((g) => ({
      anuncio: g[0]!.listing_title ?? "(anúncio não identificado)",
      gemeo: g[0]!.is_twin,
      ...totaisDoExtrato(g),
    }))
    .sort((a, b) => Number(a.gemeo) - Number(b.gemeo) || a.anuncio.localeCompare(b.anuncio, "pt-BR"));
}

export function consolidateFinance(args: {
  /** Fonte única do faturamento, já em uma moeda só. */
  earnings: readonly EarningsRow[];
  /** Só para apontar as reservas que não fecham. */
  reservations: FinReservation[];
  ledger: LedgerRow[];
  names: Map<string, string>;
  taxaGestaoPct: number | null;
  /** Taxa de gestão derivada dos pagamentos das reservas pagas no período (19/12/2026), já somada. */
  gestao?: GestaoDerivada | null;
  ranking?: number;
}) {
  const top = args.ranking ?? 5;
  const earningsBy = new Map(groupEarnings(args.earnings, (r) => r.property_id).map((g) => [g[0]!.property_id, g]));
  const byProp = new Map<string, FinReservation[]>();
  for (const r of args.reservations)
    byProp.set(r.property_id, [...(byProp.get(r.property_id) ?? []), r]);
  const ledgerBy = new Map<string, LedgerRow[]>();
  for (const e of args.ledger)
    if (e.property_id) ledgerBy.set(e.property_id, [...(ledgerBy.get(e.property_id) ?? []), e]);

  const porImovel = [...new Set([...earningsBy.keys(), ...byProp.keys(), ...ledgerBy.keys()])].map((id) => {
    const { estadias, totais } = totaisDoExtrato(earningsBy.get(id) ?? []);
    const lanc = ledgerTotals(ledgerBy.get(id) ?? []);
    const despesas = round2(lanc.aPagarAberto + lanc.aPagarQuitado);
    return {
      imovelId: id,
      imovel: args.names.get(id) ?? "(sem nome)",
      estadias,
      receitaBruta: totais.faturamentoBruto,
      comissaoCanal: totais.comissaoCanal,
      liquidoPagoPeloCanal: totais.liquidoPagoPeloCanal,
      taxaLimpeza: totais.taxaLimpeza,
      despesasLivroCaixa: despesas,
      custoTotal: round2(totais.comissaoCanal + totais.taxaLimpeza + despesas),
      discrepancias: reconcileProperty(byProp.get(id) ?? []).discrepancias.length,
    };
  });
  const { estadias, totais, aReceber, semRegistroNoExtrato, reservasSemParteDoAnfitriao, totaisCompletos } =
    totaisDoExtrato(args.earnings);
  const lanc = ledgerTotals(args.ledger);
  const repasse = repasseLiquido(totais, lanc, args.taxaGestaoPct, args.gestao);
  const semImovel = args.ledger.filter((e) => !e.property_id).length;
  // Regra do titular (26/12/2026): faturamento é do anúncio. Casa com gêmeo entra no ranking como anúncios separados;
  // os totais e o custo (livro-caixa é da casa) continuam por imóvel, sem contar nenhuma reserva duas vezes.
  const comGemeo = new Set(args.earnings.filter((r) => r.is_twin).map((r) => r.property_id));
  const anuncios = [...comGemeo].flatMap((id) =>
    receitaPorAnuncio(earningsBy.get(id) ?? []).map(({ anuncio, gemeo, estadias: n, totais: t }) => ({
      imovelId: id,
      imovel: args.names.get(id) ?? "(sem nome)",
      anuncio,
      gemeo,
      estadias: n,
      receitaBruta: t.faturamentoBruto,
      comissaoCanal: t.comissaoCanal,
      liquidoPagoPeloCanal: t.liquidoPagoPeloCanal,
      liquidoDoAnfitriao: t.liquidoDoAnfitriao,
      repasseCoAnfitriao: t.repasseCoAnfitriao,
      taxaLimpeza: t.taxaLimpeza,
    })),
  );
  const receita = [
    ...porImovel.filter((r) => !comGemeo.has(r.imovelId)),
    ...anuncios,
  ];
  return {
    estadias,
    totais: {
      ...totais,
      despesasLivroCaixa: repasse.componentes.despesasAPagar,
      recebiveisLivroCaixa: repasse.componentes.recebiveis,
    },
    aReceber,
    semRegistroNoExtrato,
    reservasSemParteDoAnfitriao,
    totaisCompletos,
    repasseGlobal: repasse,
    rankingMaiorReceita: receita
      .sort((a, b) => b.receitaBruta - a.receitaBruta)
      .slice(0, top),
    rankingMaiorCusto: [...porImovel].sort((a, b) => b.custoTotal - a.custoTotal).slice(0, top),
    ...(anuncios.length ? { anunciosGemeos: anuncios } : {}),
    imoveisConsiderados: porImovel.length,
    discrepanciasTotal: porImovel.reduce((a, r) => a + r.discrepancias, 0),
    avisos: semImovel
      ? [
          `${semImovel} lançamento(s) do livro-caixa sem imóvel associado não entram no consolidado por imóvel`,
        ]
      : [],
  };
}

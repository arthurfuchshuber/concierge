/**
 * CLIENTES DO CONCIERGEIA (P2, desenho 8.2/8.2a aprovado pelo titular em 25/12/2026): regras PURAS da página
 * "Clientes" do Admin SaaS. Nada aqui lê banco; o servidor (`saas-clients.server.ts`) só entrega os fatos.
 *
 * Não existe nota de saúde: cada conta mostra os SINAIS presentes. Limites: 7 dias sem atividade, 7 dias de
 * cadastro sem anúncio ativo e 30 dias para anúncio desativado.
 */
export const QUIET_DAYS = 7;
export const ACTIVATION_DAYS = 7;
export const WINDOW_DAYS = 30;
const DAY = 86_400_000;

export type ClientSignalKey = "parou" | "conexao" | "pagamento" | "encolheu" | "nao_ativou";
export type ClientSignal = { key: ClientSignalKey; label: string; detail: string };
export type ClientStatus = "risco" | "ativacao" | "saudavel" | "cancelado";
export type ClientFilter = "todos" | ClientStatus | "cancelado_mes" | "base_mes";
export type StepKey = "cadastro" | "cartao" | "airbnb" | "importacao" | "ativo";
export type ClientStep = { key: StepKey; label: string; done: boolean; date: string | null };

export type ClientFacts = {
  id: string;
  name: string;
  city: string | null;
  createdAt: string;
  cardOk: boolean;
  /** Contas do Airbnb já conectadas alguma vez (`disconnectedAt` preenchido = desconectada). */
  airbnb: Array<{ active: boolean; disconnectedAt: string | null }>;
  imported: boolean;
  /** Primeira ativação de um anúncio, mesmo que ele tenha saído depois. */
  firstActivatedAt: string | null;
  activeListings: number;
  /** Anúncios que já estiveram ativos e foram desativados nos últimos 30 dias. */
  deactivated30d: number;
  /** Última entrada ou ação de uma pessoa da conta (IA e automação não contam). */
  lastUseAt: string | null;
  /** Ações da equipe por dia, do mais antigo para hoje (30 posições). */
  daily: number[];
  activePeople: number;
  teamSize: number;
  /** Conversas respondidas pela IA nos últimos 14 dias e quantas delas precisaram da equipe. */
  aiConversations: number;
  aiHandoffs: number;
  subscription: {
    status: string;
    startedAt: string;
    /** Só para assinatura encerrada. */
    endedAt: string | null;
    cancelAtPeriodEnd: boolean;
    periodEnd: string | null;
    quantity: number | null;
  } | null;
};

export type ClientRow = {
  id: string;
  name: string;
  city: string | null;
  createdAt: string;
  journey: string;
  steps: ClientStep[];
  activeListings: number;
  activePeople: number;
  teamSize: number;
  lastUseAt: string | null;
  lastUseDays: number | null;
  /** Parte das conversas que a IA resolveu sem a equipe, de 0 a 100; `null` = nenhuma conversa. */
  aiResolved: number | null;
  activationDays: number | null;
  signupDays: number;
  daily: number[];
  signals: ClientSignal[];
  status: ClientStatus;
  subscribedAt: string | null;
  canceledAt: string | null;
  canceledListings: number;
};

const FAILED_PAYMENT = new Set(["past_due", "unpaid", "incomplete"]);
export const ENDED_SUBSCRIPTION = new Set(["canceled", "incomplete_expired"]);

/** Dia (AAAA-MM-DD) em Brasília. */
export function brDay(at: string | number | Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(at));
}
/** Diferença em dias de calendário (Brasília), nunca negativa. */
export function daysBetween(from: string, now: number): number {
  return Math.max(0, Math.round((Date.parse(brDay(now)) - Date.parse(brDay(from))) / DAY));
}
export function agoLabel(days: number | null): string {
  if (days === null) return "Nunca";
  if (days === 0) return "hoje";
  if (days === 1) return "ontem";
  return `há ${days} dias`;
}
export function brDate(iso: string): string {
  const [y, m, d] = brDay(iso).split("-");
  return `${d}/${m}/${y}`;
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const listingsLabel = (n: number) => plural(n, "anúncio", "anúncios");

const PENDING_STEP: Record<Exclude<StepKey, "cadastro">, { stopped: string; ongoing: string }> = {
  cartao: { stopped: "Parou no cartão", ongoing: "Cadastrando o cartão" },
  airbnb: { stopped: "Parou no Airbnb", ongoing: "Conectando o Airbnb" },
  importacao: { stopped: "Parou na importação", ongoing: "Importando anúncios" },
  ativo: { stopped: "Parou na ativação", ongoing: "Ativando o anúncio" },
};

/** Cada passo vale também quando um passo posterior já aconteceu (conta liberada à mão não passa pelo cartão). */
function buildSteps(f: ClientFacts): ClientStep[] {
  const ativo = !!f.firstActivatedAt;
  const importacao = ativo || f.imported;
  const airbnb = importacao || f.airbnb.length > 0;
  const cartao = airbnb || f.cardOk;
  return [
    { key: "cadastro", label: "Cadastro", done: true, date: f.createdAt },
    { key: "cartao", label: "Cartão", done: cartao, date: null },
    { key: "airbnb", label: "Airbnb", done: airbnb, date: null },
    { key: "importacao", label: "Importação", done: importacao, date: null },
    { key: "ativo", label: "1º anúncio ativo", done: ativo, date: f.firstActivatedAt },
  ];
}

function buildSignals(
  f: ClientFacts,
  now: number,
  lastUseDays: number | null,
  signupDays: number,
): ClientSignal[] {
  const out: ClientSignal[] = [];
  if (!f.firstActivatedAt) {
    if (signupDays >= ACTIVATION_DAYS)
      out.push({
        key: "nao_ativou",
        label: "Não ativou",
        detail: `Cadastro ${agoLabel(signupDays)}, sem anúncio ativo`,
      });
  } else if (lastUseDays === null || lastUseDays >= QUIET_DAYS) {
    out.push({
      key: "parou",
      label: "Parou de usar",
      detail:
        lastUseDays === null
          ? "Nenhuma atividade registrada"
          : `Última atividade ${agoLabel(lastUseDays)}`,
    });
  }
  // Com outra conta do Airbnb ativa, uma desconexão antiga pode ser só troca de conta: avisa por 30 dias.
  const off = f.airbnb.filter((a) => !a.active);
  const recent = off.filter(
    (a) => !a.disconnectedAt || daysBetween(a.disconnectedAt, now) < WINDOW_DAYS,
  );
  const down = off.length === f.airbnb.length ? off : recent;
  if (down.length)
    out.push({
      key: "conexao",
      label: "Conexão caída",
      detail:
        down.length === 1
          ? "Conta do Airbnb desconectada"
          : `${down.length} contas do Airbnb desconectadas`,
    });
  const s = f.subscription;
  if (s && FAILED_PAYMENT.has(s.status))
    out.push({ key: "pagamento", label: "Pagamento pendente", detail: "Cobrança em atraso" });
  else if (s?.cancelAtPeriodEnd)
    out.push({
      key: "pagamento",
      label: "Pagamento pendente",
      detail: s.periodEnd
        ? `Cancelamento agendado para ${brDate(s.periodEnd)}`
        : "Cancelamento agendado",
    });
  if (f.deactivated30d > 0)
    out.push({
      key: "encolheu",
      label: "Encolheu",
      detail: `${plural(f.deactivated30d, "anúncio desativado", "anúncios desativados")} em 30 dias`,
    });
  return out;
}

export function buildClientRow(f: ClientFacts, now: number): ClientRow {
  const steps = buildSteps(f);
  const signupDays = daysBetween(f.createdAt, now);
  const lastUseDays = f.lastUseAt ? daysBetween(f.lastUseAt, now) : null;
  const canceled = !!f.subscription && ENDED_SUBSCRIPTION.has(f.subscription.status);
  const signals = canceled ? [] : buildSignals(f, now, lastUseDays, signupDays);
  const pending = steps.find((s) => !s.done)?.key as Exclude<StepKey, "cadastro"> | undefined;
  const late = canceled || signupDays >= ACTIVATION_DAYS;
  return {
    id: f.id,
    name: f.name,
    city: f.city,
    createdAt: f.createdAt,
    journey: pending ? PENDING_STEP[pending][late ? "stopped" : "ongoing"] : "Concluída",
    steps,
    activeListings: f.activeListings,
    activePeople: f.activePeople,
    teamSize: f.teamSize,
    lastUseAt: f.lastUseAt,
    lastUseDays,
    aiResolved:
      f.aiConversations > 0
        ? Math.round(((f.aiConversations - f.aiHandoffs) / f.aiConversations) * 100)
        : null,
    activationDays: f.firstActivatedAt
      ? daysBetween(f.createdAt, Date.parse(f.firstActivatedAt))
      : null,
    signupDays,
    daily: f.daily,
    signals,
    status: canceled
      ? "cancelado"
      : signals.length
        ? "risco"
        : f.firstActivatedAt
          ? "saudavel"
          : "ativacao",
    subscribedAt: f.subscription?.startedAt ?? null,
    canceledAt: canceled ? (f.subscription?.endedAt ?? null) : null,
    canceledListings: canceled ? (f.subscription?.quantity ?? 0) : 0,
  };
}

/** Mês no formato AAAA-MM (Brasília). */
export const monthOf = (at: string | number | Date) => brDay(at).slice(0, 7);
export const canceledIn = (r: ClientRow, month: string) =>
  !!r.canceledAt && monthOf(r.canceledAt) === month;
/** Já era assinante quando o mês começou. */
export const inMonthBase = (r: ClientRow, month: string) =>
  !!r.subscribedAt &&
  monthOf(r.subscribedAt) < month &&
  (!r.canceledAt || monthOf(r.canceledAt) >= month);

export function summarizeClients(rows: ClientRow[], month: string) {
  const of = (s: ClientStatus) => rows.filter((r) => r.status === s);
  const listings = (l: ClientRow[]) => l.reduce((n, r) => n + r.activeListings, 0);
  const risco = of("risco");
  const ativacao = of("ativacao");
  const saudavel = of("saudavel");
  const canceled = rows.filter((r) => canceledIn(r, month));
  const base = rows.filter((r) => inMonthBase(r, month));
  const kept = base.filter((r) => !canceledIn(r, month)).length;
  return {
    risco: { count: risco.length, listings: listings(risco) },
    ativacao: {
      count: ativacao.length,
      oldestDays: ativacao.reduce((n, r) => Math.max(n, r.signupDays), 0),
    },
    saudavel: { count: saudavel.length, listings: listings(saudavel) },
    canceled: {
      count: canceled.length,
      listings: canceled.reduce((n, r) => n + r.canceledListings, 0),
    },
    retention: {
      base: base.length,
      kept,
      percent: base.length ? Math.round((kept / base.length) * 100) : null,
    },
  };
}

export function matchesFilter(r: ClientRow, filter: ClientFilter, month: string): boolean {
  if (filter === "todos") return true;
  if (filter === "cancelado_mes") return canceledIn(r, month);
  if (filter === "base_mes") return inMonthBase(r, month);
  return r.status === filter;
}

export type SortKey =
  | "name"
  | "city"
  | "createdAt"
  | "journey"
  | "activeListings"
  | "activePeople"
  | "lastUseDays"
  | "aiResolved"
  | "status";
export type SortRule = { key: SortKey; desc: boolean };

/** Clique no título: soma a coluna, o segundo inverte e o terceiro tira. */
export function nextSort(rules: SortRule[], key: SortKey): SortRule[] {
  const cur = rules.find((r) => r.key === key);
  if (!cur) return [...rules, { key, desc: false }];
  if (!cur.desc) return rules.map((r) => (r.key === key ? { key, desc: true } : r));
  return rules.filter((r) => r.key !== key);
}

const STATUS_ORDER: Record<ClientStatus, number> = {
  risco: 0,
  ativacao: 1,
  saudavel: 2,
  cancelado: 3,
};

/** Sem ordem escolhida: em risco primeiro, depois em ativação, saudáveis e cancelados. Vazio fica sempre no fim. */
export function sortClients(rows: ClientRow[], rules: SortRule[]): ClientRow[] {
  const value = (r: ClientRow, k: SortKey) => (k === "status" ? STATUS_ORDER[r.status] : r[k]);
  return [...rows].sort((a, b) => {
    for (const { key, desc } of rules) {
      const x = value(a, key);
      const y = value(b, key);
      if (x === y) continue;
      if (x === null) return 1;
      if (y === null) return -1;
      const c =
        typeof x === "number" ? x - (y as number) : String(x).localeCompare(String(y), "pt-BR");
      if (c) return desc ? -c : c;
    }
    return (
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      b.signals.length - a.signals.length ||
      a.name.localeCompare(b.name, "pt-BR")
    );
  });
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
export const matchesSearch = (r: ClientRow, term: string) =>
  fold(`${r.name} ${r.city ?? ""}`).includes(fold(term.trim()));

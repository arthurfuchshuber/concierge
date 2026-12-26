/**
 * FINANCEIRO RETROATIVO PELO CSV DO AIRBNB (25/12/2026, pedido do titular).
 *
 * As reservas que entraram só pelo iCal (`source = 'airbnb'`) não têm valores. Este módulo lê o CSV oficial de
 * transações pagas (Ganhos > Pago > Exportar CSV) e preenche essas reservas, cruzando pelo código de confirmação.
 *
 * Como o CSV real funciona (conferido em 25/12/2026 contra reservas que já tinham os valores da Channex):
 * - linha "Reserva": `Valor` é o total LÍQUIDO da reserva (anfitrião + coanfitrião), já sem a comissão;
 *   `Ganhos brutos` = Valor + Taxa de serviço. Só aparece no CSV do ANFITRIÃO do anúncio;
 * - linha "Cota do coanfitrião": NEGATIVA no CSV do anfitrião (o que saiu para o coanfitrião) e POSITIVA no CSV do
 *   coanfitrião (o que ele recebeu). No CSV do coanfitrião não existe o total da reserva;
 * - `Pago` só vem na linha "Payout", que é a transferência bancária (pode somar várias reservas): não é por reserva;
 * - resolução e ajuste não são valor da estadia: ficam fora do total e são só contados.
 *
 * Por isso uma reserva só é gravada quando a linha "Reserva" está no arquivo. Com apenas a cota do coanfitrião, o
 * total é desconhecido e a reserva vai para `cohostShareOnlyCodes` (falta o CSV do anfitrião), sem gravar nada.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";

export type AirbnbPayoutRowKind = "reservation" | "cohost_share" | "other";

export type AirbnbPayoutRow = {
  confirmationCode: string;
  /** Data como veio no arquivo (o formato muda com o idioma da conta). */
  date: string | null;
  type: string;
  kind: AirbnbPayoutRowKind;
  /** "Valor": na linha de reserva, o total líquido (anfitrião + coanfitrião). */
  amount: number | null;
  /** "Ganhos brutos": antes da comissão. */
  grossEarnings: number | null;
  cleaningFee: number | null;
  serviceFee: number | null;
  /** Coluna própria de coanfitrião, quando o arquivo tiver (o CSV atual usa uma linha à parte). */
  cohostPayout: number | null;
  /** "Pago": só vem preenchido em linhas de transferência bancária. */
  paidOut: number | null;
  currency: string;
};

export type ReservationFinancials = {
  amount: number;
  net_total: number;
  cleaning_fee: number | null;
  ota_commission: number | null;
  host_net_payout: number;
  cohost_payout: number;
  currency: string;
  financial_breakdown: Record<string, number | string | null>;
};

export type ReconcileResult = {
  dryRun: boolean;
  totalCsvRows: number;
  /** Reservas do banco cujo código está no CSV. */
  matchedReservations: number;
  /** Gravadas (ou que seriam gravadas, em simulação). */
  updatedReservations: number;
  skippedAlreadyFilled: number;
  /** Canceladas e duplicadas nunca recebem valor: a reserva válida é outra linha. */
  skippedNotConfirmed: number;
  /** Códigos do CSV sem nenhuma reserva no banco. */
  unmatchedCodes: string[];
  /** Só a cota do coanfitrião no arquivo: falta o CSV do anfitrião. */
  cohostShareOnlyCodes: string[];
  /** Valores que não fecham, moedas misturadas ou mais de uma reserva válida com o mesmo código. */
  inconsistentCodes: string[];
  /** Códigos preenchidos nesta execução. */
  updatedCodes: string[];
};

const round = (n: number) => Math.round(n * 100) / 100;
const near = (a: number, b: number) => Math.abs(a - b) < 0.05;
const CODE = /\bHM[A-Z0-9]{8}\b/;

export const normalizeHeader = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const HEADERS = {
  code: ["codigo de confirmacao", "confirmation code"],
  date: ["data", "date"],
  type: ["tipo", "type"],
  amount: ["valor", "amount"],
  gross: ["ganhos brutos", "gross earnings"],
  cleaning: ["taxa de limpeza", "cleaning fee"],
  service: ["taxa de servico", "taxa de servico do anfitriao", "service fee", "host service fee"],
  cohost: ["repasse do coanfitriao", "co host payout", "cohost payout"],
  paidOut: ["pago", "valor pago", "paid out"],
  currency: ["moeda", "currency"],
} as const;

/** Aceita 1.250,50 (Brasil), 1,250.50 e 1250.50. O próprio CSV do Airbnb mistura os dois formatos na mesma linha. */
export function parseMoney(raw: string | null | undefined): number | null {
  const text = (raw ?? "").trim();
  if (!/\d/.test(text)) return null;
  const negative = /^\(.*\)$/.test(text) || /[-\u2212]/.test(text);
  const digits = text.replace(/[^\d.,]/g, "");
  const last = Math.max(digits.lastIndexOf(","), digits.lastIndexOf("."));
  const hasBoth = digits.includes(",") && digits.includes(".");
  const decimals = last < 0 ? 0 : digits.length - last - 1;
  const repeated = last >= 0 && digits.split(digits[last]).length > 2;
  // Um separador só, repetido ou seguido de exatamente 3 dígitos, é milhar (1.250 / 1,250).
  const isThousands = last >= 0 && !hasBoth && (repeated || decimals === 3);
  const value =
    last < 0 || isThousands
      ? Number(digits.replace(/[.,]/g, ""))
      : Number(
          `${digits.slice(0, last).replace(/[.,]/g, "") || "0"}.${digits.slice(last + 1) || "0"}`,
        );
  if (!Number.isFinite(value)) return null;
  return negative && value !== 0 ? -value : value;
}

/** Leitor de CSV com aspas, aspas duplicadas e quebra de linha dentro do campo. */
function splitCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const endRow = () => {
    row.push(field);
    field = "";
    if (row.some((c) => c.trim() !== "")) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n") endRow();
    else if (ch !== "\r") field += ch;
  }
  endRow();
  return rows;
}

export function readTable(csvContent: string): {
  header: string[];
  rows: string[][];
  labels: string[];
} {
  const text = csvContent.replace(/^\uFEFF/, "");
  const firstLine = text.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const count = (d: string) => firstLine.split(d).length;
  const [header = [], ...rows] = splitCsv(text, count(";") > count(",") ? ";" : ",");
  return { header: header.map(normalizeHeader), rows, labels: header.map((h) => h.trim()) };
}

function kindOf(type: string): AirbnbPayoutRowKind {
  const t = normalizeHeader(type);
  if (t === "reserva" || t === "reservation") return "reservation";
  if (/\bcoanfitriao\b|\bco ?host\b/.test(t)) return "cohost_share";
  return "other";
}

/** Só devolve linhas com código de confirmação; a transferência bancária ("Payout") não tem código e fica fora. */
export function parseAirbnbPayoutCsv(csvContent: string): AirbnbPayoutRow[] {
  const { header, rows } = readTable(csvContent);
  const column = (names: readonly string[]) => header.findIndex((h) => names.includes(h));
  const at = Object.fromEntries(
    Object.entries(HEADERS).map(([k, names]) => [k, column(names)]),
  ) as Record<keyof typeof HEADERS, number>;
  if (at.code < 0 || at.type < 0 || at.amount < 0) {
    throw new Error(
      "O arquivo não parece ser o CSV de transações do Airbnb: faltam as colunas de código, tipo ou valor.",
    );
  }
  const out: AirbnbPayoutRow[] = [];
  for (const row of rows) {
    const cell = (k: keyof typeof HEADERS) => (at[k] < 0 ? "" : (row[at[k]] ?? "").trim());
    const code = cell("code").toUpperCase().match(CODE)?.[0];
    if (!code) continue;
    out.push({
      confirmationCode: code,
      date: cell("date") || null,
      type: cell("type"),
      kind: kindOf(cell("type")),
      amount: parseMoney(cell("amount")),
      grossEarnings: parseMoney(cell("gross")),
      cleaningFee: parseMoney(cell("cleaning")),
      serviceFee: parseMoney(cell("service")),
      cohostPayout: parseMoney(cell("cohost")),
      paidOut: parseMoney(cell("paidOut")),
      currency: cell("currency").toUpperCase() || "BRL",
    });
  }
  return out;
}

export type FinancialsOutcome =
  | { status: "ok"; values: ReservationFinancials }
  | { status: "cohost_share_only" }
  | { status: "inconsistent" }
  | { status: "no_stay_value" };

/** Soma as linhas de UMA reserva (estadias longas têm mais de um repasse). Nunca completa valor que o arquivo não traz. */
export function financialsFromRows(
  rows: AirbnbPayoutRow[],
  reconciledAt: string,
): FinancialsOutcome {
  const stay = rows.filter((r) => r.kind === "reservation");
  const shares = rows.filter((r) => r.kind === "cohost_share");
  if (stay.length === 0)
    return { status: shares.length > 0 ? "cohost_share_only" : "no_stay_value" };

  const sum = (list: AirbnbPayoutRow[], pick: (r: AirbnbPayoutRow) => number | null) => {
    const known = list.map(pick).filter((n): n is number => n != null);
    return known.length > 0 ? round(known.reduce((a, b) => a + b, 0)) : null;
  };
  const currencies = new Set([...stay, ...shares].map((r) => r.currency));
  const net = sum(stay, (r) => r.amount);
  if (currencies.size !== 1 || net == null || net <= 0 || stay.some((r) => r.amount == null))
    return { status: "inconsistent" };

  // No CSV do anfitrião a cota é negativa. Positiva ao lado da reserva não é um caso conhecido: não adivinhar.
  if (shares.some((r) => r.amount == null)) return { status: "inconsistent" };
  const shareRows = sum(shares, (r) => r.amount) ?? 0;
  if (shareRows > 0) return { status: "inconsistent" };
  const cohost = round(-shareRows + Math.abs(sum(stay, (r) => r.cohostPayout) ?? 0));
  const host = round(net - cohost);
  if (host < 0) return { status: "inconsistent" };

  const commissionRaw = sum(stay, (r) => r.serviceFee);
  const commission = commissionRaw == null ? null : Math.abs(commissionRaw);
  const gross = sum(stay, (r) => r.grossEarnings);
  if (gross != null && commission != null && !near(gross - commission, net))
    return { status: "inconsistent" };
  const cleaning = sum(stay, (r) => r.cleaningFee);

  return {
    status: "ok",
    values: {
      // Mesma convenção das reservas da Channex: `amount` é o total líquido da reserva.
      amount: net,
      net_total: net,
      cleaning_fee: cleaning,
      ota_commission: commission,
      host_net_payout: host,
      cohost_payout: cohost,
      currency: [...currencies][0],
      financial_breakdown: {
        // Mesmas chaves que `richReservationFields` grava nas reservas da Channex.
        "Cleaning Fee": cleaning,
        "Listing Cancellation Host Fee": commission,
        "Listing Cancellation Payout": net,
        "Cohost Payout": cohost,
        "Host Payout": host,
        "Gross Earnings": gross,
        source: "airbnb_csv_payout",
        reconciled_at: reconciledAt,
      },
    },
  };
}

type ReservationRow = {
  id: string;
  source: string;
  status: string;
  external_uid: string;
  guest_hint: string | null;
  raw_summary: string | null;
  amount: number | null;
};

export type BackfillClient = Pick<SupabaseClient<Database>, "from">;

const PAGE = 1000;

async function loadReservations(
  db: BackfillClient,
  accountOwnerId?: string,
): Promise<ReservationRow[]> {
  const out: ReservationRow[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = db
      .from("property_reservations")
      .select(
        "id, source, status, external_uid, guest_hint, raw_summary, amount, properties!inner(owner_id)",
      )
      .in("source", ["airbnb", "channex"]);
    if (accountOwnerId) query = query.eq("properties.owner_id", accountOwnerId);
    const { data, error } = await query.order("id").range(from, from + PAGE - 1);
    if (error) throw new Error(`Não foi possível ler as reservas: ${error.message}`);
    out.push(...((data ?? []) as unknown as ReservationRow[]));
    if ((data ?? []).length < PAGE) return out;
  }
}

function reservationCode(r: ReservationRow): string | null {
  for (const text of [r.guest_hint, r.raw_summary, r.external_uid]) {
    const code = text?.toUpperCase().match(CODE)?.[0];
    if (code) return code;
  }
  return null;
}

/**
 * Preenche as reservas antigas. Idempotente: quem já tem `amount` não é tocado. `overwrite` refaz só as reservas do
 * iCal (`source = 'airbnb'`); as da Channex com valor nunca são sobrescritas.
 */
export async function reconcileHistoricalReservationsFromCsv(options: {
  csvContent: string;
  dryRun?: boolean;
  accountOwnerId?: string;
  overwrite?: boolean;
  /** Para testes; por padrão usa o cliente de servidor. */
  db?: BackfillClient;
}): Promise<ReconcileResult> {
  const { csvContent, dryRun = false, accountOwnerId, overwrite = false } = options;
  const totalCsvRows = readTable(csvContent).rows.length;
  const byCode = new Map<string, AirbnbPayoutRow[]>();
  for (const row of parseAirbnbPayoutCsv(csvContent)) {
    byCode.set(row.confirmationCode, [...(byCode.get(row.confirmationCode) ?? []), row]);
  }

  const db = options.db ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
  const reservations = new Map<string, ReservationRow[]>();
  for (const r of await loadReservations(db, accountOwnerId)) {
    const code = reservationCode(r);
    if (code && byCode.has(code)) reservations.set(code, [...(reservations.get(code) ?? []), r]);
  }

  const result: ReconcileResult = {
    dryRun,
    totalCsvRows,
    matchedReservations: 0,
    updatedReservations: 0,
    skippedAlreadyFilled: 0,
    skippedNotConfirmed: 0,
    unmatchedCodes: [],
    cohostShareOnlyCodes: [],
    inconsistentCodes: [],
    updatedCodes: [],
  };
  const reconciledAt = new Date().toISOString();

  for (const [code, rows] of byCode) {
    const found = reservations.get(code) ?? [];
    if (found.length === 0) {
      result.unmatchedCodes.push(code);
      continue;
    }
    result.matchedReservations += found.length;
    const confirmed = found.filter((r) => r.status === "confirmed");
    result.skippedNotConfirmed += found.length - confirmed.length;
    const pending = confirmed.filter(
      (r) => r.amount == null || (overwrite && r.source === "airbnb"),
    );
    result.skippedAlreadyFilled += confirmed.length - pending.length;
    if (pending.length === 0) continue;
    // Duas reservas válidas com o mesmo código contariam o mesmo dinheiro duas vezes.
    if (confirmed.length > 1) {
      result.inconsistentCodes.push(code);
      continue;
    }
    const outcome = financialsFromRows(rows, reconciledAt);
    if (outcome.status === "cohost_share_only") {
      result.cohostShareOnlyCodes.push(code);
      continue;
    }
    if (outcome.status !== "ok") {
      result.inconsistentCodes.push(code);
      continue;
    }
    if (!dryRun) {
      const { financial_breakdown, ...values } = outcome.values;
      const update = db
        .from("property_reservations")
        .update({ ...values, financial_breakdown: financial_breakdown as Json })
        .eq("id", pending[0].id);
      // Confere de novo na hora de gravar: se a sincronização preencheu no meio tempo, o valor dela fica.
      const { data, error } = await (
        overwrite ? update.eq("source", "airbnb") : update.is("amount", null)
      ).select("id");
      if (error) throw new Error(`Não foi possível gravar a reserva ${code}: ${error.message}`);
      if ((data ?? []).length === 0) {
        result.skippedAlreadyFilled++;
        continue;
      }
    }
    result.updatedReservations++;
    result.updatedCodes.push(code);
  }
  return result;
}

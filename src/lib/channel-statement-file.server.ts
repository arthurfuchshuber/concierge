/**
 * EXTRATO DOS CANAIS: leitura do arquivo e conferência (26/12/2026, pedido do titular). Puro, sem banco.
 *
 * Todas as linhas do arquivo entram, inclusive transferência bancária e tipo desconhecido (`other`), e a linha original
 * fica inteira em `raw`. A soma das linhas (sem as transferências) por mês é o gráfico de Ganhos do Airbnb.
 */
import { normalizeHeader, parseMoney, readTable } from "@/lib/airbnb-csv-payout-backfill.server";

export const STATEMENT_ENTRY_TYPES = [
  "reservation",
  "cohost_share",
  "resolution_payment",
  "resolution_adjustment",
  "adjustment",
  "cancellation_fee",
  "cancellation_fee_refund",
  "misc_credit",
  "bank_transfer",
  "other",
] as const;
export type StatementEntryType = (typeof STATEMENT_ENTRY_TYPES)[number];

export type StatementLine = {
  /** Identidade da linha no perfil: só o que o canal não muda depois (nunca status nem nome do anúncio). */
  line_key: string;
  entry_date: string;
  available_date: string | null;
  entry_type: StatementEntryType;
  original_type: string;
  confirmation_code: string | null;
  reservation_status: string | null;
  booked_on: string | null;
  stay_start: string | null;
  stay_end: string | null;
  nights: number | null;
  listing_title: string | null;
  description: string | null;
  reference_code: string | null;
  currency: string;
  amount: number | null;
  transferred_amount: number | null;
  service_fee: number | null;
  cleaning_fee: number | null;
  gross_amount: number | null;
  raw: Record<string, string>;
};

export class StatementFileError extends Error {}

const TYPES: Record<string, StatementEntryType> = {
  reserva: "reservation",
  reservation: "reservation",
  "cota do coanfitriao": "cohost_share",
  "co host payout": "cohost_share",
  "cohost payout": "cohost_share",
  "pagamento da resolucao": "resolution_payment",
  "resolution payout": "resolution_payment",
  "resolution payment": "resolution_payment",
  "ajuste de resolucao": "resolution_adjustment",
  "resolution adjustment": "resolution_adjustment",
  ajuste: "adjustment",
  adjustment: "adjustment",
  "taxa de cancelamento": "cancellation_fee",
  "cancellation fee": "cancellation_fee",
  "reembolso da taxa de cancelamento": "cancellation_fee_refund",
  "cancellation fee refund": "cancellation_fee_refund",
  "creditos diversos": "misc_credit",
  "miscellaneous credit": "misc_credit",
  payout: "bank_transfer",
};

const COLUMNS = {
  date: ["data", "date"],
  available: ["disponivel por data", "arriving by date"],
  type: ["tipo", "type"],
  code: ["codigo de confirmacao", "confirmation code"],
  status: ["status da reserva", "booking status", "reservation status"],
  booked: ["data da reserva", "booking date"],
  start: ["data de inicio", "start date"],
  end: ["data de termino", "end date"],
  nights: ["noites", "nights"],
  listing: ["anuncio", "listing"],
  details: ["informacoes", "details"],
  reference: ["codigo de referencia", "reference code"],
  currency: ["moeda", "currency"],
  amount: ["valor", "amount"],
  paid: ["pago", "paid out"],
  service: ["taxa de servico", "service fee"],
  cleaning: ["taxa de limpeza", "cleaning fee"],
  gross: ["ganhos brutos", "gross earnings"],
} as const;
type Column = keyof typeof COLUMNS;

/** O Airbnb exporta MM/DD/AAAA mesmo em português. Qualquer outro formato para a importação em vez de trocar dia e mês. */
function isoDate(raw: string, line: number): string | null {
  if (!raw) return null;
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw);
  const iso = m ? `${m[3]}-${m[1]}-${m[2]}` : "";
  const parsed = m ? new Date(`${iso}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso) {
    throw new StatementFileError(
      `A data "${raw}" da linha ${line} não está no formato do Airbnb (mês/dia/ano).`,
    );
  }
  return iso;
}

export function parseAirbnbStatementCsv(csv: string): StatementLine[] {
  const { header, rows, labels } = readTable(csv);
  const at = Object.fromEntries(
    Object.entries(COLUMNS).map(([k, names]) => [
      k,
      header.findIndex((h) => (names as readonly string[]).includes(h)),
    ]),
  ) as Record<Column, number>;
  if (at.date < 0 || at.type < 0 || at.amount < 0 || at.paid < 0 || at.code < 0) {
    throw new StatementFileError(
      "O arquivo não parece ser o de ganhos pagos do Airbnb: faltam colunas obrigatórias.",
    );
  }
  const seen = new Map<string, number>();
  return rows.map((row, i) => {
    const line = i + 2;
    const cell = (k: Column) => (at[k] < 0 ? "" : (row[at[k]] ?? "").trim());
    const money = (k: Column) => parseMoney(cell(k));
    const entry_date = isoDate(cell("date"), line);
    const original_type = cell("type");
    if (!entry_date || !original_type)
      throw new StatementFileError(`A linha ${line} do arquivo está sem data ou sem tipo.`);
    const entry_type = TYPES[normalizeHeader(original_type)] ?? "other";
    const transfer = entry_type === "bank_transfer";
    const amount = transfer ? null : money("amount");
    const transferred_amount = money("paid");
    if (transfer ? transferred_amount === null : amount === null) {
      throw new StatementFileError(`A linha ${line} do arquivo está sem valor.`);
    }
    const code = cell("code").toUpperCase() || null;
    const currency = cell("currency").toUpperCase() || "BRL";
    const base = [
      entry_date,
      entry_type === "other" ? normalizeHeader(original_type) : entry_type,
      code ?? "",
      currency,
      (transfer ? transferred_amount : amount)!.toFixed(2),
    ].join("|");
    const occurrence = (seen.get(base) ?? 0) + 1;
    seen.set(base, occurrence);
    const nights = Number.parseInt(cell("nights"), 10);
    return {
      line_key: `${base}|${occurrence}`,
      entry_date,
      available_date: isoDate(cell("available"), line),
      entry_type,
      original_type,
      confirmation_code: code,
      reservation_status: cell("status") || null,
      booked_on: isoDate(cell("booked"), line),
      stay_start: isoDate(cell("start"), line),
      stay_end: isoDate(cell("end"), line),
      nights: Number.isFinite(nights) ? nights : null,
      listing_title: cell("listing") || null,
      description: cell("details") || null,
      reference_code: cell("reference") || null,
      currency,
      amount,
      transferred_amount,
      service_fee: money("service"),
      cleaning_fee: money("cleaning"),
      gross_amount: money("gross"),
      raw: Object.fromEntries(
        labels.map((l, c) => [l, row[c] ?? ""] as const).filter(([l, v]) => l && v !== ""),
      ),
    };
  });
}

const cents = (n: number | null | undefined) => Math.round((n ?? 0) * 100);

/** Total por mês e moeda, em reais: tem de ser igual ao gráfico de Ganhos do canal. */
export function monthlyTotals(
  lines: Array<Pick<StatementLine, "entry_date" | "currency" | "amount">>,
): Record<string, number> {
  const out = new Map<string, number>();
  for (const l of lines) {
    if (l.amount == null) continue;
    const key = `${l.entry_date.slice(0, 7)} ${l.currency}`;
    out.set(key, (out.get(key) ?? 0) + cents(l.amount));
  }
  return Object.fromEntries(
    [...out].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, v / 100]),
  );
}

export type StoredLine = {
  line_key: string;
  source: "file" | "notice";
  entry_date: string;
  entry_type: StatementEntryType;
  confirmation_code: string | null;
  currency: string;
  amount: number | null;
  superseded_at?: string | null;
};
export type StatementDifference = {
  /** `not_in_file`: o extrato tem e o arquivo não. `notice_not_in_file`: aviso que o arquivo não trouxe. `notice_amount`: o arquivo trouxe outro valor. */
  kind: "not_in_file" | "notice_not_in_file" | "notice_amount";
  confirmation_code: string | null;
  entry_date: string;
  entry_type: StatementEntryType;
  currency: string;
  statement_amount: number | null;
  file_amount: number | null;
};

export type StatementCoverage = { from: string; to: string; totals: Record<string, number> };

/** O total informado é o que o canal mostra no período; se a soma das linhas não for a mesma, o arquivo não prova nada. */
export function assertCoverage(file: StatementLine[], coverage: StatementCoverage) {
  const sums = new Map<string, number>();
  for (const l of file) {
    if (l.amount == null || l.entry_date < coverage.from || l.entry_date > coverage.to) continue;
    sums.set(l.currency, (sums.get(l.currency) ?? 0) + cents(l.amount));
  }
  const currencies = Object.keys(coverage.totals);
  const wrong = [...new Set([...sums.keys(), ...currencies])].filter(
    (c) =>
      currencies.length === 0 ||
      coverage.totals[c] === undefined ||
      !sums.has(c) ||
      cents(coverage.totals[c]) !== sums.get(c),
  );
  if (wrong.length > 0 || currencies.length === 0) {
    throw new StatementFileError(
      `O arquivo não traz o período inteiro: a soma das linhas não é o total informado (${wrong.join(", ") || "sem total"}). Nada foi gravado.`,
    );
  }
}

/**
 * Conferência do arquivo contra o que já estava no extrato, no período comprovado (ou no do próprio arquivo). Linha nova
 * não é diferença: é o que a importação acrescenta. Aviso com menos de 5 dias do fim do arquivo ainda pode chegar.
 */
export function compareStatement(
  file: StatementLine[],
  stored: StoredLine[],
  coverage: StatementCoverage | null = null,
) {
  const dates = file.map((l) => l.entry_date).sort();
  const from = dates[0] ?? null;
  const to = dates[dates.length - 1] ?? null;
  const start = coverage?.from ?? from;
  const end = coverage?.to ?? to;
  const keys = new Set(file.map((l) => l.line_key));
  const known = new Set(stored.filter((s) => s.source === "file").map((s) => s.line_key));
  const differences: StatementDifference[] = [];
  const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
  for (const s of stored) {
    if (!start || !end || s.superseded_at || s.entry_date < start || s.entry_date > end) continue;
    const diff = (kind: StatementDifference["kind"], file_amount: number | null) =>
      differences.push({
        kind,
        confirmation_code: s.confirmation_code,
        entry_date: s.entry_date,
        entry_type: s.entry_type,
        currency: s.currency,
        statement_amount: s.amount,
        file_amount,
      });
    if (s.source === "file") {
      if (!keys.has(s.line_key)) diff("not_in_file", null);
      continue;
    }
    // Mesma regra da visão `channel_statement`: uma linha só, com mesmo código, tipo, moeda, sinal e valor.
    const near = file.filter(
      (l) =>
        l.confirmation_code === s.confirmation_code &&
        l.entry_type === s.entry_type &&
        l.currency === s.currency &&
        Math.sign(l.amount ?? 0) === Math.sign(s.amount ?? 0) &&
        Math.abs(day(l.entry_date) - day(s.entry_date)) <= 5,
    );
    if (near.length === 0) {
      if (day(end) - day(s.entry_date) >= 5) diff("notice_not_in_file", null);
    } else if (near.length > 1 || cents(near[0]!.amount) !== cents(s.amount)) {
      diff("notice_amount", near.reduce((sum, l) => sum + cents(l.amount), 0) / 100);
    }
  }
  return { from, to, newLines: file.filter((l) => !known.has(l.line_key)), differences };
}

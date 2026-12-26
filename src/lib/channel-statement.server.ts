/**
 * EXTRATO DOS CANAIS: gravação (26/12/2026, pedido do titular). Nunca lê nem altera valor de reserva; só acrescenta
 * linhas em `channel_statement_entries`. Imóvel e anúncio gêmeo são resolvidos pela visão `channel_statement`
 * (migration 20261226180000), nunca gravados nem escolhidos aqui.
 */
import {
  assertCoverage,
  compareStatement,
  monthlyTotals,
  parseAirbnbStatementCsv,
  type StoredLine,
} from "@/lib/channel-statement-file.server";
import { listingTitle } from "@/lib/channex-entity-sync.server";

/* eslint-disable @typescript-eslint/no-explicit-any -- cliente genérico do banco, como o ApiDb da API pública */
export type StatementDb = {
  from: (table: string) => any;
  rpc: (fn: string, args: Record<string, unknown>) => any;
};
/* eslint-enable @typescript-eslint/no-explicit-any */

const PAGE = 1000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function readStatementPages<T>(build: () => any): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) throw new Error(`Não foi possível ler o extrato: ${error.message}`);
    out.push(...((data ?? []) as T[]));
    if ((data ?? []).length < PAGE) return out;
  }
}

export type StatementImportInput = {
  accountOwnerId: string;
  /** Número do perfil no Airbnb (o mesmo do endereço da página de Ganhos). */
  profileKey: string;
  profileLabel: string;
  csv: string;
  /**
   * Prova de que o arquivo cobre o período inteiro: o total por moeda que o canal mostra nele. Só com ela uma linha que
   * o arquivo não traz sai da soma; sem ela a importação apenas acrescenta.
   */
  coverage?: { from: string; to: string; totals: Record<string, number> } | null;
  dryRun?: boolean;
};

/** Importa o arquivo de ganhos pagos de UM perfil, inteiro ou nada. Repetir o mesmo arquivo não cria nada. */
export async function importAirbnbStatement(db: StatementDb, input: StatementImportInput) {
  const lines = parseAirbnbStatementCsv(input.csv);
  const coverage = input.coverage ?? null;
  if (coverage) assertCoverage(lines, coverage);
  const stored = await readStatementPages<StoredLine>(() =>
    db
      .from("channel_statement_entries")
      .select(
        "line_key, source, entry_date, entry_type, confirmation_code, currency, amount, superseded_at",
      )
      .eq("account_owner_id", input.accountOwnerId)
      .eq("channel", "airbnb")
      .eq("profile_key", input.profileKey)
      .order("id"),
  );
  const check = compareStatement(lines, stored, coverage);
  const report = {
    monthly_totals: monthlyTotals(lines),
    differences: check.differences,
    unknown_types: [
      ...new Set(lines.filter((l) => l.entry_type === "other").map((l) => l.original_type)),
    ],
  };
  const result = {
    dry_run: input.dryRun === true,
    period: { from: check.from, to: check.to },
    coverage_proven: coverage !== null,
    lines_total: lines.length,
    lines_new: check.newLines.length,
    ...report,
  };
  if (result.dry_run || lines.length === 0) return result;
  const { error } = await db.rpc("import_channel_statement", {
    p_owner: input.accountOwnerId,
    p_channel: "airbnb",
    p_profile_key: input.profileKey,
    p_profile_label: input.profileLabel,
    p_lines: lines,
    p_report: report,
    p_covers_from: coverage?.from ?? null,
    p_covers_to: coverage?.to ?? null,
    p_totals: coverage?.totals ?? null,
  });
  if (error) throw new Error(`Não foi possível gravar o extrato: ${error.message}`);
  return result;
}

const round = (n: number) => Math.round(n * 100) / 100;

export type PayoutNotice = {
  propertyId: string;
  code: string | null;
  /** Total líquido (anfitrião + coanfitrião), a cota do coanfitrião e o que o Airbnb depositou ao anfitrião. */
  netTotal: number | null;
  cohostPayout: number | null;
  paidOut: number | null;
  currency: string | null;
  stayStart: string | null;
  stayEnd: string | null;
  nowMs?: number;
};

/**
 * Nome do anúncio em que a reserva foi feita, para o aviso aparecer no anúncio certo: o gêmeo nunca vira o principal.
 * Sem prova ou sem leitura fica nulo, e o aviso continua contando na casa e no proprietário.
 */
async function noticeListingTitle(db: Pick<StatementDb, "from">, ownerId: string, code: string) {
  // O cliente do banco devolve o erro sem lançar: com erro, para aqui, sem tentar a fonte seguinte.
  const read = async (query: PromiseLike<{ data: unknown; error: { message: string } | null }>) => {
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null | undefined;
  };
  try {
    const reservation = await read(
      db
        .from("channel_statement_reservations")
        .select("reservation_id")
        .eq("account_owner_id", ownerId)
        .eq("confirmation_code", code)
        .maybeSingle(),
    );
    if (!reservation?.["reservation_id"]) return null;
    const proof = await read(
      db
        .from("channel_reservation_listing")
        .select("listing_id")
        .eq("reservation_id", reservation["reservation_id"])
        .maybeSingle(),
    );
    if (!proof?.["listing_id"]) return null;
    const used = await read(
      db
        .from("channel_statement")
        .select("listing_title")
        .eq("account_owner_id", ownerId)
        .eq("channel", "airbnb")
        .eq("source", "file")
        .eq("listing_id", proof["listing_id"])
        .order("entry_date", { ascending: false })
        .limit(1),
    );
    if (used?.["listing_title"]) return String(used["listing_title"]);
    const raw = await read(
      db
        .from("channex_raw_records")
        .select("payload")
        .eq("entity_type", "channel_listing")
        .eq("channex_id", proof["listing_id"])
        .maybeSingle(),
    );
    return (
      listingTitle((raw?.["payload"] as { title?: unknown } | null | undefined)?.title) || null
    );
  } catch (e) {
    console.warn(
      "[channel-statement] anúncio do aviso",
      e instanceof Error ? e.message : String(e),
    );
    return null;
  }
}

/**
 * Aviso automático de pagamento: entra provisório ("a confirmar") até o arquivo do Airbnb trazer a linha oficial. O
 * perfil é o do último arquivo que pagou esse imóvel; sem arquivo ainda, fica em `aviso`. Aviso repetido com o mesmo
 * valor não cria linha.
 */
export async function recordPayoutNotice(
  db: Pick<StatementDb, "from">,
  n: PayoutNotice,
): Promise<number> {
  if (!n.code || n.paidOut == null || n.paidOut <= 0) return 0;
  const { data: property } = await db
    .from("properties")
    .select("owner_id")
    .eq("id", n.propertyId)
    .maybeSingle();
  const ownerId = property?.owner_id as string | undefined;
  if (!ownerId) return 0;

  const profileOf = async (positiveShare: boolean) => {
    const query = db
      .from("channel_statement")
      .select("profile_key, profile_label")
      .eq("account_owner_id", ownerId)
      .eq("channel", "airbnb")
      .eq("source", "file")
      .eq("property_id", n.propertyId)
      .eq("entry_type", positiveShare ? "cohost_share" : "reservation")
      .gt("amount", 0);
    const { data } = await query.order("entry_date", { ascending: false }).limit(1);
    return (data?.[0] ?? null) as { profile_key: string; profile_label: string } | null;
  };
  const host = (await profileOf(false)) ?? {
    profile_key: "aviso",
    profile_label: "Perfil ainda sem arquivo",
  };
  const share = n.cohostPayout ?? 0;
  // A divisão só entra quando fecha com o depósito; senão vale uma linha só, com o que foi depositado.
  const split = share > 0 && n.netTotal != null && Math.abs(n.netTotal - share - n.paidOut) < 0.05;
  const rows = [
    {
      ...host,
      entry_type: "reservation",
      original_type: "Reserva",
      amount: split ? round(n.paidOut + share) : round(n.paidOut),
    },
  ];
  if (split) {
    rows.push({
      ...host,
      entry_type: "cohost_share",
      original_type: "Cota do coanfitrião",
      amount: -round(share),
    });
    const cohost = await profileOf(true);
    if (cohost && cohost.profile_key !== host.profile_key)
      rows.push({
        ...cohost,
        entry_type: "cohost_share",
        original_type: "Cota do coanfitrião",
        amount: round(share),
      });
  }
  const listing_title = await noticeListingTitle(db, ownerId, n.code);
  const entry_date = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
    new Date(n.nowMs ?? Date.now()),
  );
  const { error } = await db.from("channel_statement_entries").upsert(
    rows.map((r) => ({
      ...r,
      account_owner_id: ownerId,
      channel: "airbnb",
      source: "notice",
      line_key: `notice|${n.code}|${r.entry_type}|${r.amount.toFixed(2)}`,
      entry_date,
      confirmation_code: n.code,
      listing_title,
      stay_start: n.stayStart,
      stay_end: n.stayEnd,
      currency: n.currency ?? "BRL",
      notice_property_id: n.propertyId,
    })),
    { onConflict: "account_owner_id,channel,profile_key,line_key", ignoreDuplicates: true },
  );
  if (error) throw new Error(error.message);
  return rows.length;
}

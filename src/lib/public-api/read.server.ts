/**
 * LEITURAS DA API v1 (17/12/2026). Toda consulta parte dos imóveis que a chave pode ver
 * (`visiblePropertyIds`: imóveis NÃO arquivados da conta da chave, cortados pela lista da chave quando existe)
 * e filtra por `property_id IN (...)`; bancos e prestadores são da conta da chave. Só leitura: este arquivo não tem
 * `insert`, `update`, `upsert` nem `delete`.
 */
import { apiPersonId, type ApiCaller, type ApiDb } from "./auth.server";
import { ApiNotFoundError } from "./handler.server";
import { scopeOfInstitution } from "@/lib/bank-scope";
import { byListing, fetchListingEarnings, groupEarnings, sumEarnings, type Earnings, type EarningsRow } from "@/lib/listing-earnings";
import {
  ACTIVITY_COLUMNS,
  projectActivity,
  BANK_ACCOUNT_COLUMNS,
  BANK_ITEM_COLUMNS,
  BANK_TRANSACTION_COLUMNS,
  BTG_ACCOUNT_COLUMNS,
  BTG_CHARGE_COLUMNS,
  BTG_TRANSACTION_COLUMNS,
  BTG_TRANSFER_COLUMNS,
  LEDGER_COLUMNS,
  projectLedgerEntry,
  projectOwner,
  PROVIDER_COLUMNS,
  TASK_COLUMNS,
  TASK_FINANCE_COLUMNS,
  projectBank,
  projectBankTransaction,
  projectBtgAccount,
  projectBtgCharge,
  projectBtgTransaction,
  projectBtgTransfer,
  projectProvider,
  projectTask,
  CLEANING_COLUMNS,
  CLEANING_FINANCE_COLUMNS,
  PROPERTY_COLUMNS,
  PROPERTY_FINANCE_COLUMNS,
  RESERVATION_COLUMNS,
  RESERVATION_FINANCE_COLUMNS,
  projectCalendarPeriod,
  projectCleaning,
  projectProperty,
  projectReservation,
  type PropertyListing,
  projectPayout,
  projectStatementLine,
  STATEMENT_COLUMNS,
  type CalendarPeriod,
  type PropertyHosts,
  type PropertyLinks,
  type PropertyCleaningDefaults,
  type ProviderProperty,
  centsToReais,
  type CleaningStatus,
} from "./projections";

import { readStatementPages } from "@/lib/channel-statement.server";
import { apiListingFields, apiManualFields, type ApiListingField } from "./listing-fields";
import { apiEditableFields, apiFieldColumns, type ApiFieldDef } from "./property-fields";

type Row = Record<string, unknown>;
const PAGE = 1000;
const MAX_PAGES = 10;
const CHUNK = 150;

/** Lê todas as páginas de uma consulta (o banco devolve no máximo 1.000 linhas por vez). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function readAll(build: () => any): Promise<Row[]> {
  const out: Row[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { data, error } = await build().range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error("public-api read failed");
    const rows = (data ?? []) as Row[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

function chunks<T>(items: T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Imóveis que a chave enxerga. Nunca devolve imóvel de outra conta, mesmo que o id esteja na lista da chave. */
export async function visiblePropertyIds(db: ApiDb, caller: ApiCaller): Promise<string[]> {
  const rows = await readAll(() =>
    db.from("properties").select("id").eq("owner_id", caller.ownerId).is("archived_at", null).order("id"),
  );
  const own = rows.map((r) => String(r["id"]));
  if (caller.propertyIds === null) return own;
  const allowed = new Set(caller.propertyIds);
  return own.filter((id) => allowed.has(id));
}

/**
 * Aplica o filtro `property_id` do pedido. Imóvel fora do que a chave vê (de outra conta, arquivado, não
 * marcado na chave ou inexistente) devolve `null`: o chamador responde o mesmo 403 para todos os casos.
 */
export function narrowToProperty(visible: string[], requested: string | null): string[] | null {
  if (!requested) return visible;
  return visible.includes(requested) ? [requested] : null;
}

/**
 * Anfitrião e coanfitrião de cada imóvel, pelos dados que vieram da Channex:
 *  - anfitrião: título da conta do Airbnb conectada (canal da Channex do anúncio, `airbnb_accounts.title`, que é o
 *    nome do perfil do Airbnb), só das contas da própria conta da chave;
 *  - coanfitrião: nome em `property_listing_raw_data.normalized.cohosts[].name`. A Channex não informa o nome do
 *    coanfitrião hoje (só o valor do repasse), então sai `null` até existir um nome guardado.
 * Nunca lê e-mail, telefone ou documento.
 */
export async function readPropertyHosts(db: ApiDb, ownerId: string, propertyIds: string[]): Promise<Map<string, PropertyHosts>> {
  const out = new Map<string, PropertyHosts>(propertyIds.map((id) => [id, { host_label: null, cohost_label: null }]));
  if (propertyIds.length === 0) return out;
  const listings: Row[] = [];
  for (const part of chunks(propertyIds)) {
    listings.push(
      ...(await readAll(() =>
        db.from("property_listing_raw_data").select("property_id, channex_channel_id, normalized").in("property_id", part).order("property_id"),
      )),
    );
  }
  const channelIds = [...new Set(listings.map((l) => l["channex_channel_id"]).filter((v): v is string => typeof v === "string" && v.length > 0))];
  const titleOf = new Map<string, string>();
  for (const part of chunks(channelIds)) {
    const rows = await readAll(() =>
      db.from("airbnb_accounts").select("channex_channel_id, title").eq("owner_id", ownerId).in("channex_channel_id", part).order("channex_channel_id"),
    );
    for (const r of rows) if (typeof r["title"] === "string" && r["title"].trim()) titleOf.set(String(r["channex_channel_id"]), r["title"].trim());
  }
  const join = (names: Set<string>) => (names.size ? [...names].sort((a, b) => a.localeCompare(b, "pt-BR")).join(" / ") : null);
  const hosts = new Map<string, Set<string>>();
  const cohosts = new Map<string, Set<string>>();
  for (const l of listings) {
    const pid = String(l["property_id"]);
    const title = titleOf.get(String(l["channex_channel_id"] ?? ""));
    if (title) (hosts.get(pid) ?? hosts.set(pid, new Set()).get(pid)!).add(title);
    const list = (l["normalized"] as { cohosts?: unknown } | null)?.cohosts;
    for (const c of Array.isArray(list) ? list : []) {
      const name = c && typeof c === "object" ? (c as Row)["name"] : null;
      if (typeof name === "string" && name.trim()) (cohosts.get(pid) ?? cohosts.set(pid, new Set()).get(pid)!).add(name.trim());
    }
  }
  for (const id of propertyIds) out.set(id, { host_label: join(hosts.get(id) ?? new Set()), cohost_label: join(cohosts.get(id) ?? new Set()) });
  return out;
}

/** Nome cadastrado (nome fantasia, senão nome) dos proprietários da conta, por id. */
async function ownerNames(db: ApiDb, ownerId: string, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const part of chunks([...new Set(ids)])) {
    const rows = await readAll(() => db.from("property_owners").select("id, name, trade_name").eq("account_owner_id", ownerId).in("id", part).order("id"));
    for (const r of rows) {
      const label = (typeof r["trade_name"] === "string" && r["trade_name"].trim()) || (typeof r["name"] === "string" && r["name"].trim()) || "";
      if (label) out.set(String(r["id"]), label);
    }
  }
  return out;
}

/**
 * Prestador vinculado a cada imóvel (`property_providers` → `service_providers`), na regra do painel: um imóvel tem
 * na prática um prestador; havendo mais de um, vale o vínculo mais antigo. Só prestadores da própria conta.
 */
async function linkedProviders(db: ApiDb, ownerId: string, propertyIds: string[]): Promise<Map<string, { id: string; label: string | null }>> {
  const out = new Map<string, { id: string; label: string | null }>();
  if (propertyIds.length === 0) return out;
  const links: Row[] = [];
  for (const part of chunks(propertyIds)) {
    links.push(
      ...(await readAll(() =>
        db.from("property_providers").select("property_id, provider_id, created_at").eq("account_owner_id", ownerId).in("property_id", part).order("created_at").order("id"),
      )),
    );
  }
  const providerIds = [...new Set(links.map((l) => l["provider_id"]).filter((v): v is string => typeof v === "string"))];
  const label = new Map<string, string | null>();
  for (const part of chunks(providerIds)) {
    const rows = await readAll(() => db.from("service_providers").select("id, name, trade_name").eq("account_owner_id", ownerId).in("id", part).order("id"));
    for (const r of rows) {
      const l = (typeof r["trade_name"] === "string" && r["trade_name"].trim()) || (typeof r["name"] === "string" && r["name"].trim()) || null;
      label.set(String(r["id"]), l);
    }
  }
  const sorted = [...links].sort((a, b) => String(a["created_at"] ?? "").localeCompare(String(b["created_at"] ?? "")));
  for (const l of sorted) {
    const pid = String(l["property_id"]);
    const prov = String(l["provider_id"]);
    // Prestador de outra conta (ou apagado) nunca aparece.
    if (out.has(pid) || !label.has(prov)) continue;
    out.set(pid, { id: prov, label: label.get(prov) ?? null });
  }
  return out;
}

/** Taxa de limpeza cobrada do hóspede no anúncio (mesma leitura do Dossiê: `taxa_de_limpeza`), em reais. */
async function guestCleaningFees(db: ApiDb, propertyIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const part of chunks(propertyIds)) {
    const rows = await readAll(() => db.from("property_listing_raw_data").select("property_id, raw_settings").in("property_id", part).order("property_id"));
    for (const r of rows) {
      const pid = String(r["property_id"]);
      if (out.has(pid) || !r["raw_settings"]) continue;
      const fee = apiListingFields(r["raw_settings"], false, null).find((f) => f.field === "taxa_de_limpeza")?.value;
      if (typeof fee === "number" && Number.isFinite(fee)) out.set(pid, fee);
    }
  }
  return out;
}

type TwinRow = { property_id: string; primary_listing_id: string; primary_title: string | null; twin_listing_id: string; twin_title: string | null };

/** Pares de anúncios gêmeos ativos dos imóveis pedidos. */
async function activeTwins(db: ApiDb, propertyIds: string[]): Promise<TwinRow[]> {
  const out: Row[] = [];
  for (const part of chunks(propertyIds))
    out.push(
      ...(await readAll(() =>
        db
          .from("channex_twin_links")
          .select("property_id, primary_listing_id, primary_title, twin_listing_id, twin_title")
          .in("property_id", part)
          .eq("status", "active")
          .order("twin_listing_id"),
      )),
    );
  return out as TwinRow[];
}

/** Anúncios de cada casa com a nota de cada um. A nota do principal fica no imóvel; a do gêmeo, no par. */
async function propertyListings(db: ApiDb, rows: Row[]): Promise<Map<string, PropertyListing[]>> {
  const ids = rows.map((r) => String(r["id"]));
  const out = new Map<string, PropertyListing[]>();
  const rating = (v: unknown) => (v == null ? null : Number(v));
  for (const part of chunks(ids)) {
    const mains = await readAll(() => db.from("property_listing_raw_data").select("property_id, airbnb_listing_id").in("property_id", part).order("property_id"));
    const twins = await readAll(() => db.from("channex_twin_links").select("property_id, primary_listing_id, primary_title, twin_listing_id, twin_title, airbnb_rating").in("property_id", part).eq("status", "active").order("twin_listing_id"));
    for (const r of rows) {
      const id = String(r["id"]);
      if (!part.includes(id)) continue;
      const own = twins.filter((t) => t["property_id"] === id);
      const list: PropertyListing[] = [];
      const main = mains.find((m) => m["property_id"] === id)?.["airbnb_listing_id"] ?? own[0]?.["primary_listing_id"];
      if (main) list.push({ id: String(main), title: (own[0]?.["primary_title"] ?? r["name"] ?? null) as string | null, is_twin: false, rating: rating(r["airbnb_rating"]) });
      for (const t of own)
        list.push({ id: String(t["twin_listing_id"]), title: (t["twin_title"] ?? null) as string | null, is_twin: true, rating: rating(t["airbnb_rating"]) });
      out.set(id, list);
    }
  }
  return out;
}

export async function readProperties(db: ApiDb, propertyIds: string[], ownerId: string, finance = false) {
  if (propertyIds.length === 0) return [];
  const columns = finance ? `${PROPERTY_COLUMNS}, ${PROPERTY_FINANCE_COLUMNS}` : PROPERTY_COLUMNS;
  const rows = await readAll(() => db.from("properties").select(columns).in("id", propertyIds).order("name").order("id"));
  const ids = rows.map((r) => String(r["id"]));
  const hosts = await readPropertyHosts(db, ownerId, ids);
  const owners = await ownerNames(db, ownerId, rows.map((r) => r["owner_contact_id"]).filter((v): v is string => typeof v === "string"));
  const providers = await linkedProviders(db, ownerId, ids);
  const fees = finance ? await guestCleaningFees(db, ids) : new Map<string, number>();
  // Falha aqui não derruba a lista de imóveis: `listings` sai nulo (não lido), nunca vazio.
  const listings = await propertyListings(db, rows).catch((e: unknown) => {
    console.error("[public-api] anúncios dos imóveis", e);
    return null;
  });
  return rows.map((r) => {
    const id = String(r["id"]);
    const ownerContact = typeof r["owner_contact_id"] === "string" ? r["owner_contact_id"] : null;
    const prov = providers.get(id);
    const links: PropertyLinks = {
      owner_label: ownerContact ? (owners.get(ownerContact) ?? null) : null,
      provider_id: prov?.id ?? null,
      provider_label: prov?.label ?? null,
      guest_cleaning_fee: fees.get(id) ?? null,
      listings: listings ? (listings.get(id) ?? []) : null,
    };
    return projectProperty(r, hosts.get(id), links, finance);
  });
}

/**
 * Proprietários com os imóveis vinculados (Fase 50). Só proprietários da conta da chave; cada um traz só os imóveis
 * que a chave enxerga. Chave restrita a imóveis lista apenas os proprietários desses imóveis.
 */
export async function readOwnersWithProperties(db: ApiDb, caller: ApiCaller, propertyIds: string[]) {
  const props: Row[] = [];
  for (const part of chunks(propertyIds)) {
    props.push(...(await readAll(() => db.from("properties").select("id, name, owner_contact_id").eq("owner_id", caller.ownerId).in("id", part).order("name").order("id"))));
  }
  const byOwner = new Map<string, Array<{ id: string; name: string | null }>>();
  for (const p of props) {
    const o = p["owner_contact_id"];
    if (typeof o !== "string") continue;
    const name = typeof p["name"] === "string" && p["name"].trim() ? p["name"].trim() : null;
    (byOwner.get(o) ?? byOwner.set(o, []).get(o)!).push({ id: String(p["id"]), name });
  }
  let owners: Row[];
  if (caller.propertyIds === null) {
    owners = await readAll(() => db.from("property_owners").select("id, name, trade_name").eq("account_owner_id", caller.ownerId).order("name").order("id"));
  } else {
    owners = [];
    for (const part of chunks([...byOwner.keys()])) {
      owners.push(...(await readAll(() => db.from("property_owners").select("id, name, trade_name").eq("account_owner_id", caller.ownerId).in("id", part).order("name").order("id"))));
    }
  }
  return owners
    .map((o) => {
      const { id, name } = projectOwner(o);
      const properties = (byOwner.get(id) ?? []).sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "", "pt-BR") || a.id.localeCompare(b.id));
      return { id, name, properties };
    })
    .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "", "pt-BR") || a.id.localeCompare(b.id));
}

export async function readCalendar(db: ApiDb, propertyIds: string[], range: { start: string; end: string }) {
  const byProperty = new Map<string, CalendarPeriod[]>(propertyIds.map((id) => [id, []]));
  if (propertyIds.length > 0) {
    const rows = await readAll(() =>
      db
        .from("property_reservations")
        .select("id, property_id, status, checkin_date, checkout_date")
        .in("property_id", propertyIds)
        .in("status", ["confirmed", "blocked"])
        .lt("checkin_date", range.end)
        .gt("checkout_date", range.start)
        .order("checkin_date")
        .order("id"),
    );
    for (const r of rows) {
      const period = projectCalendarPeriod(r);
      if (period) byProperty.get(String(r["property_id"]))?.push(period);
    }
  }
  return propertyIds.map((id) => ({ property_id: id, periods: byProperty.get(id) ?? [] }));
}

export type ReservationQuery = {
  status: "confirmed" | "cancelled" | "all";
  from: string | null;
  to: string | null;
  limit: number;
  offset: number;
};

export async function readReservations(db: ApiDb, propertyIds: string[], q: ReservationQuery, finance: boolean, ownerId: string) {
  if (propertyIds.length === 0) return { data: [], hasMore: false };
  const columns = finance ? `${RESERVATION_COLUMNS}, ${RESERVATION_FINANCE_COLUMNS}` : RESERVATION_COLUMNS;
  let query = db
    .from("property_reservations")
    .select(columns)
    .in("property_id", propertyIds)
    // Bloqueios manuais não são reservas: aparecem só no calendário.
    .in("source", ["airbnb", "channex"])
    .in("status", q.status === "all" ? ["confirmed", "cancelled"] : [q.status]);
  if (q.to) query = query.lte("checkin_date", q.to);
  if (q.from) query = query.gte("checkout_date", q.from);
  const { data, error } = await query
    .order("checkin_date", { ascending: true })
    .order("id", { ascending: true })
    .range(q.offset, q.offset + q.limit);
  if (error) throw new Error("public-api read failed");
  const rows = (data ?? []) as Row[];
  const page = rows.slice(0, q.limit);
  const hosts = finance ? await readPropertyHosts(db, ownerId, [...new Set(page.map((r) => String(r["property_id"])))]) : null;
  return {
    data: page.map((r) => projectReservation(r, { finance, hosts: hosts?.get(String(r["property_id"])) })),
    hasMore: rows.length > q.limit,
  };
}

/** Uma reserva de hóspede pelo id, com o MESMO recorte da lista. Fora dos imóveis da chave = mesmo 404. */
export async function readReservationById(db: ApiDb, propertyIds: string[], id: string, finance: boolean, ownerId: string) {
  if (propertyIds.length === 0) throw new ApiNotFoundError("Reserva não encontrada.");
  const columns = finance ? `${RESERVATION_COLUMNS}, ${RESERVATION_FINANCE_COLUMNS}` : RESERVATION_COLUMNS;
  const { data, error } = await db
    .from("property_reservations")
    .select(columns)
    .eq("id", id)
    .in("property_id", propertyIds)
    .in("source", ["airbnb", "channex"])
    .in("status", ["confirmed", "cancelled"])
    .maybeSingle();
  if (error) throw new Error("public-api read failed");
  const row = data as Row | null;
  if (!row) throw new ApiNotFoundError("Reserva não encontrada.");
  const hosts = finance ? await readPropertyHosts(db, ownerId, [String(row["property_id"])]) : null;
  return projectReservation(row, { finance, hosts: hosts?.get(String(row["property_id"])) });
}

/** Vai junto das reservas com valores, para quem lê a API não os somar como faturamento (27/12/2026). */
export const CHECKIN_BASIS = {
  basis: "checkin",
  basis_note:
    "Valores de cada reserva, pelo check-in, inclusive as que o canal ainda não pagou. Faturamento não é a soma das reservas: use GET /statement/summary, que traz cada anúncio e proprietário mês a mês, igual ao canal.",
} as const;

/** Grupo da fonte única (`listing_earnings`) como a API o mostra; `scheduled` e `unrecorded` nunca estão dentro de `total`. */
function projectEarnings(rows: EarningsRow[]) {
  const e = sumEarnings(rows);
  return {
    reservations: e.reservations,
    total: e.net,
    host: e.host,
    cohost: e.cohost,
    gross: e.gross,
    channel_fee: e.channel_fee,
    cleaning_fee: e.cleaning_fee,
    extras: e.extras,
    to_confirm: e.to_confirm,
    scheduled: e.scheduled,
    unrecorded: e.unrecorded,
    host_unknown: e.host_unknown,
    complete: e.complete,
  };
}

function earningsByListing(rows: EarningsRow[]) {
  return byListing(rows)
    .map((g) => ({
      channel: g[0]!.channel,
      currency: g[0]!.currency,
      property_id: g[0]!.property_id,
      listing: { id: g[0]!.listing_id, title: g[0]!.listing_title, is_twin: g[0]!.is_twin },
      ...projectEarnings(g),
      by_month: earningsByMonth(g),
    }))
    .sort((a, b) => b.total - a.total);
}

const earningsByMonth = (rows: EarningsRow[]) =>
  groupEarnings(rows, (r) => r.month)
    .map((g) => ({ month: g[0]!.month, ...projectEarnings(g) }))
    .sort((a, b) => a.month.localeCompare(b.month));

async function readEarnings(db: ApiDb, propertyIds: string[], range: { from: string; to: string }): Promise<EarningsRow[]> {
  const out: EarningsRow[] = [];
  for (const part of chunks(propertyIds)) {
    const { rows, denied, error } = await fetchListingEarnings(db, part, range.from, range.to);
    if (error || denied.length > 0) throw new Error("public-api read failed");
    out.push(...rows);
  }
  return out;
}

/**
 * Resumo dos repasses, pela MESMA fonte do extrato (27/12/2026, regra do titular: a mesma informação não vem de dois
 * caminhos). O período vale pelo dia do pagamento; o que o canal ainda não pagou vem à parte, em `scheduled`, pelo
 * check-in. `listingId` limita tudo a um anúncio; `by_listing` separa o gêmeo do principal.
 */
export async function readPayoutSummary(db: ApiDb, propertyIds: string[], range: { from: string; to: string }, listingId: string | null = null) {
  const all = await readEarnings(db, propertyIds, range);
  const rows = listingId ? all.filter((r) => r.listing_id === listingId) : all;
  const perCurrency = groupEarnings(rows, (r) => r.currency).map((g) => ({ currency: g[0]!.currency, e: sumEarnings(g) }));
  const roles = (pick: (e: Earnings) => { host: number; cohost: number }) =>
    perCurrency.flatMap(({ currency, e }) => (["host", "cohost"] as const).map((role) => ({ role, currency, total_amount: pick(e)[role] })));
  return {
    basis: "payment_date" as const,
    data: perCurrency.map(({ currency, e }) => ({
      destination_type: "unknown",
      destination_label: null,
      currency,
      reservations: e.reservations,
      total_amount: e.net,
      to_confirm: e.to_confirm,
      unrecorded: e.unrecorded,
      host_unknown: e.host_unknown,
      complete: e.complete,
    })),
    by_role: roles((e) => e),
    scheduled: {
      data: perCurrency.map(({ currency, e }) => ({ currency, reservations: e.scheduled.reservations, total_amount: e.scheduled.net, estimated_splits: e.scheduled.estimated_splits })),
      by_role: roles((e) => e.scheduled),
    },
    by_listing: earningsByListing(rows),
  };
}

export async function readCleanings(
  db: ApiDb,
  caller: ApiCaller,
  propertyIds: string[],
  q: { from: string; to: string; status: CleaningStatus | null },
  finance: boolean,
) {
  if (propertyIds.length === 0) return [];
  const columns = finance ? `${CLEANING_COLUMNS}, ${CLEANING_FINANCE_COLUMNS}` : CLEANING_COLUMNS;

  const reservations = await readAll(() =>
    db
      .from("property_reservations")
      .select("id, property_id, checkout_date")
      .in("property_id", propertyIds)
      .in("source", ["airbnb", "channex"])
      .eq("status", "confirmed")
      .gte("checkout_date", q.from)
      .lte("checkout_date", q.to)
      .order("checkout_date")
      .order("id"),
  );

  const cards: Row[] = [];
  for (const part of chunks(reservations.map((r) => String(r["id"])))) {
    cards.push(...(await readAll(() => db.from("guest_arrival_status").select(columns).in("reservation_id", part).order("id"))));
  }
  const manual = await readAll(() =>
    db
      .from("guest_arrival_status")
      .select(`${columns}, manual_reservation_id`)
      .in("property_id", propertyIds)
      .eq("kind", "checkout")
      .eq("manual", true)
      .gte("manual_date", q.from)
      .lte("manual_date", q.to)
      .order("id"),
  );

  const providerIds = [...new Set([...cards, ...manual].map((c) => c["assigned_provider_id"]).filter((v): v is string => typeof v === "string"))];
  const providerName = new Map<string, string>();
  for (const part of chunks(providerIds)) {
    const rows = await readAll(() =>
      db.from("service_providers").select("id, name").eq("account_owner_id", caller.ownerId).in("id", part).order("id"),
    );
    for (const p of rows) if (typeof p["name"] === "string") providerName.set(String(p["id"]), p["name"]);
  }
  const nameOf = (row: Row | null) => {
    const id = row?.["assigned_provider_id"];
    return typeof id === "string" ? (providerName.get(id) ?? null) : null;
  };

  // Fase 50: valor cadastrado no imóvel e vínculo de prestador, para o fallback do valor da limpeza.
  const defaults = new Map<string, PropertyCleaningDefaults>();
  if (finance) {
    const linked = await linkedProviders(db, caller.ownerId, propertyIds);
    for (const part of chunks(propertyIds)) {
      const rows = await readAll(() => db.from("properties").select(`id, ${PROPERTY_FINANCE_COLUMNS}`).eq("owner_id", caller.ownerId).in("id", part).order("id"));
      for (const p of rows) {
        const id = String(p["id"]);
        const cents = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
        defaults.set(id, { normalCents: cents(p["cleaning_price_normal_cents"]), fullCents: cents(p["cleaning_price_full_cents"]), hasLinkedProvider: linked.has(id) });
      }
    }
  }

  const checkout = new Map<string, Row>();
  const noShow = new Set<string>();
  for (const c of cards) {
    const rid = String(c["reservation_id"]);
    if (c["kind"] === "checkout" && c["manual"] !== true) checkout.set(rid, c);
    // Regra do painel: "Não compareceu" é a única estadia sem limpeza.
    if (c["kind"] === "checkin" && c["status"] === "no_show") noShow.add(rid);
  }

  const out = [];
  for (const r of reservations) {
    const rid = String(r["id"]);
    if (noShow.has(rid)) continue;
    const row = checkout.get(rid) ?? null;
    out.push(
      projectCleaning(
        { row, propertyId: String(r["property_id"]), reservationId: rid, date: String(r["checkout_date"]), providerName: nameOf(row), defaults: defaults.get(String(r["property_id"])) },
        { finance },
      ),
    );
  }
  for (const m of manual) {
    const linked = m["manual_reservation_id"];
    out.push(
      projectCleaning(
        {
          row: m,
          propertyId: String(m["property_id"]),
          reservationId: typeof linked === "string" ? linked : null,
          date: typeof m["manual_date"] === "string" ? m["manual_date"] : null,
          providerName: nameOf(m),
          defaults: defaults.get(String(m["property_id"])),
        },
        { finance },
      ),
    );
  }
  return out
    .filter((c) => !q.status || c.status === q.status)
    .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.property_id.localeCompare(b.property_id));
}

export type TaskQuery = { status: "pending" | "done" | "canceled" | "all"; limit: number; offset: number };

/** Pendências ligadas aos imóveis que a chave vê (pendência sem imóvel não sai pela API). */
export async function readTasks(db: ApiDb, caller: ApiCaller, propertyIds: string[], q: TaskQuery, finance: boolean) {
  if (propertyIds.length === 0) return { data: [], hasMore: false };
  const columns = finance ? `${TASK_COLUMNS}, ${TASK_FINANCE_COLUMNS}` : TASK_COLUMNS;
  let query = db.from("tasks").select(columns).eq("account_owner_id", caller.ownerId).in("property_id", propertyIds);
  if (q.status !== "all") query = query.eq("status", q.status);
  const { data, error } = await query.order("created_at", { ascending: false }).order("id", { ascending: true }).range(q.offset, q.offset + q.limit);
  if (error) throw new Error("public-api read failed");
  const rows = (data ?? []) as Row[];
  return { data: rows.slice(0, q.limit).map((r) => projectTask(r, { finance })), hasMore: rows.length > q.limit };
}

/**
 * Prestadores da conta (para direcionar uma limpeza): id, nome, situação do cadastro e, desde a Fase 50, os imóveis
 * vinculados a cada um (só os que a chave enxerga), com os valores de limpeza cadastrados no imóvel (`null` sem
 * `finance:read`).
 */
export async function readProviders(db: ApiDb, caller: ApiCaller, propertyIds: string[] = [], finance = false) {
  const rows = await readAll(() => db.from("service_providers").select(PROVIDER_COLUMNS).eq("account_owner_id", caller.ownerId).order("name").order("id"));
  const links: Row[] = [];
  for (const part of chunks(propertyIds)) {
    links.push(
      ...(await readAll(() => db.from("property_providers").select("property_id, provider_id").eq("account_owner_id", caller.ownerId).in("property_id", part).order("property_id"))),
    );
  }
  const props = new Map<string, Row>();
  const linked = [...new Set(links.map((l) => String(l["property_id"])))];
  const cols = finance ? `id, name, ${PROPERTY_FINANCE_COLUMNS}` : "id, name";
  for (const part of chunks(linked)) {
    for (const p of await readAll(() => db.from("properties").select(cols).eq("owner_id", caller.ownerId).in("id", part).order("id"))) props.set(String(p["id"]), p);
  }
  const byProvider = new Map<string, ProviderProperty[]>();
  for (const l of links) {
    const p = props.get(String(l["property_id"]));
    if (!p) continue;
    const pid = String(l["provider_id"]);
    const list = byProvider.get(pid) ?? byProvider.set(pid, []).get(pid)!;
    if (list.some((x) => x.property_id === String(p["id"]))) continue;
    list.push({
      property_id: String(p["id"]),
      property_name: typeof p["name"] === "string" && p["name"].trim() ? p["name"].trim() : null,
      cleaning_price_normal: finance ? centsToReais(p["cleaning_price_normal_cents"]) : null,
      cleaning_price_full: finance ? centsToReais(p["cleaning_price_full_cents"]) : null,
    });
  }
  return rows.map((r) => {
    const list = (byProvider.get(String(r["id"])) ?? []).sort((a, b) => (a.property_name ?? "").localeCompare(b.property_name ?? "", "pt-BR") || a.property_id.localeCompare(b.property_id));
    return projectProvider(r, list);
  });
}

/**
 * CONTAS BANCÁRIAS PJ × PF NA API (29/12/2026, regra do titular: "a API precisa liberar todo e qualquer dado que
 * AQUELE USUÁRIO possa ter acesso"). A chave vale pela pessoa que a criou (`apiPersonId`):
 *  - PJ (da empresa): linhas do titular que NÃO são de instituição de pessoa física; só com `banks:read` na conta.
 *  - PF (individual): linhas de instituição de pessoa física gravadas sob a PRÓPRIA pessoa. A conta pessoal do
 *    titular nunca sai pela chave de um membro, nem a de um colega: o filtro é o dono da linha, em código.
 */
const isCompanyBank = (item: Row) => scopeOfInstitution(typeof item["institution_type"] === "string" ? item["institution_type"] : null) === "pj";

/** Conexões que esta chave alcança, já com o alcance de cada uma. Leitura que falha = erro, nunca "tudo". */
async function reachableBankItems(
  db: ApiDb,
  caller: ApiCaller,
  columns: string,
  onlyActive: boolean,
): Promise<{ items: Array<{ item: Row; scope: "pj" | "pf" }>; blocked: Set<string> }> {
  const person = apiPersonId(caller);
  const company = caller.scopes.includes("banks:read");
  const owners = [...new Set(company ? [caller.ownerId, person] : [person])];
  const out: Array<{ item: Row; scope: "pj" | "pf" }> = [];
  /** Conexões lidas e recusadas (pessoal de outra pessoa, pessoal desligada, da empresa sem a permissão da conta). */
  const blocked = new Set<string>();
  for (const owner of owners) {
    const rows = await readAll(() => {
      const q = db.from("malvo_items").select(`${columns}, institution_type, account_owner_id, deleted_at`).eq("account_owner_id", owner);
      return (onlyActive ? q.is("deleted_at", null) : q).order("created_at").order("malvo_item_id");
    });
    for (const item of rows) {
      if (isCompanyBank(item) ? company && owner === caller.ownerId : owner === person && item["deleted_at"] == null) {
        out.push({ item, scope: isCompanyBank(item) ? "pj" : "pf" });
      } else {
        blocked.add(String(item["malvo_item_id"]));
      }
    }
  }
  return { items: out, blocked };
}

/**
 * Bancos conectados (Open Finance, Asaas e BTG), com as contas e os saldos: os da empresa e os pessoais de quem criou
 * a chave, cada um com `scope`. São da conta ou da pessoa, não de um imóvel.
 */
export async function readBanks(db: ApiDb, caller: ApiCaller) {
  const { items } = await reachableBankItems(db, caller, BANK_ITEM_COLUMNS, true);
  if (items.length === 0) return [];
  const accounts: Row[] = [];
  for (const owner of new Set(items.map((i) => String(i.item["account_owner_id"])))) {
    accounts.push(...(await readAll(() => db.from("malvo_accounts").select(BANK_ACCOUNT_COLUMNS).eq("account_owner_id", owner).order("malvo_account_id"))));
  }
  return items.map(({ item, scope }) => projectBank(item, accounts.filter((a) => a["malvo_item_id"] === item["malvo_item_id"]), scope));
}

export type BankTransactionQuery = { from: string; to: string; accountId: string | null; limit: number; offset: number };

/** Contas por pedido ao banco: muitas num filtro só estouram o endereço da consulta. */
const BANK_ACCOUNTS_PER_READ = 60;

/** Contas (com o dono da linha) cujo extrato esta chave alcança. */
async function reachableBankAccounts(db: ApiDb, caller: ApiCaller): Promise<Array<{ owner: string; id: string }>> {
  const person = apiPersonId(caller);
  const company = caller.scopes.includes("banks:read");
  // Conexões já desligadas da empresa continuam no extrato (histórico); as pessoais desligadas, não.
  const { items, blocked } = await reachableBankItems(db, caller, "malvo_item_id", false);
  const scopeOf = new Map(items.map((i) => [String(i.item["malvo_item_id"]), i.scope]));
  const out: Array<{ owner: string; id: string }> = [];
  for (const owner of new Set(company ? [caller.ownerId, person] : [person])) {
    const accounts = await readAll(() => db.from("malvo_accounts").select("malvo_account_id, malvo_item_id").eq("account_owner_id", owner).order("malvo_account_id"));
    for (const a of accounts) {
      const item = String(a["malvo_item_id"]);
      const scope = scopeOf.get(item);
      // Conta da empresa cuja conexão não tem mais linha (histórico antigo) segue valendo, só sob o titular e só com a
      // permissão da conta. Conexão lida e recusada nunca entra.
      const ok = scope === "pf" ? owner === person : scope === "pj" || (!blocked.has(item) && company && owner === caller.ownerId);
      if (ok) out.push({ owner, id: String(a["malvo_account_id"]) });
    }
  }
  return out;
}

const newestFirst = (a: Row, b: Row) =>
  Date.parse(String(b["date"])) - Date.parse(String(a["date"])) || String(a["malvo_transaction_id"]).localeCompare(String(b["malvo_transaction_id"]));

/** Extrato das contas que a chave alcança (empresa + pessoais de quem a criou), do mais novo para o mais antigo. `to` é inclusivo. */
export async function readBankTransactions(db: ApiDb, caller: ApiCaller, q: BankTransactionQuery) {
  const allowed = await reachableBankAccounts(db, caller);
  const wanted = q.accountId ? allowed.filter((a) => a.id === q.accountId) : allowed;
  if (wanted.length === 0) return { data: [], hasMore: false };

  const groups: Array<{ owner: string; ids: string[] }> = [];
  for (const owner of new Set(wanted.map((a) => a.owner))) {
    const ids = wanted.filter((a) => a.owner === owner).map((a) => a.id);
    for (let i = 0; i < ids.length; i += BANK_ACCOUNTS_PER_READ) groups.push({ owner, ids: ids.slice(i, i + BANK_ACCOUNTS_PER_READ) });
  }
  const read = async (g: { owner: string; ids: string[] }, from: number, to: number): Promise<Row[]> => {
    const { data, error } = await db
      .from("malvo_transactions")
      .select(BANK_TRANSACTION_COLUMNS)
      .eq("account_owner_id", g.owner)
      .is("deleted_at", null)
      .gte("date", `${q.from}T00:00:00-03:00`)
      .lte("date", `${q.to}T23:59:59.999-03:00`)
      .in("malvo_account_id", g.ids)
      .order("date", { ascending: false })
      .order("malvo_transaction_id", { ascending: true })
      .range(from, to);
    if (error) throw new Error("public-api read failed");
    return (data ?? []) as Row[];
  };

  // Um só pedido (o caso comum): a página sai direto do banco.
  if (groups.length === 1) {
    const rows = (await read(groups[0] as { owner: string; ids: string[] }, q.offset, q.offset + q.limit)).sort(newestFirst);
    return { data: rows.slice(0, q.limit).map(projectBankTransaction), hasMore: rows.length > q.limit };
  }
  // Vários (empresa + contas pessoais, ou muitas contas): cada um traz até o fim da página pedida, em blocos, e a
  // página sai da junção ordenada. Leitura vazia encerra o bloco; nunca se confia em resposta curta.
  const need = q.offset + q.limit + 1;
  const rows: Row[] = [];
  for (const g of groups) {
    for (let from = 0; from < need; ) {
      const part = await read(g, from, Math.min(from + 999, need - 1));
      if (part.length === 0) break;
      rows.push(...part);
      from += part.length;
    }
  }
  rows.sort(newestFirst);
  const page = rows.slice(q.offset, q.offset + q.limit + 1);
  return { data: page.slice(0, q.limit).map(projectBankTransaction), hasMore: page.length > q.limit };
}

/** Contas do BTG Pactual Empresas pela conexão oficial. São da conta inteira, como `/banks`. */
export async function readBtgAccounts(db: ApiDb, caller: ApiCaller) {
  const accounts = await readAll(() => db.from("btg_accounts").select(BTG_ACCOUNT_COLUMNS).eq("account_owner_id", caller.ownerId).order("btg_account_id"));
  return accounts.map(projectBtgAccount);
}

export async function readBtgTransactions(db: ApiDb, caller: ApiCaller, q: BankTransactionQuery) {
  const accounts = await readAll(() => db.from("btg_accounts").select("id, btg_account_id").eq("account_owner_id", caller.ownerId).order("btg_account_id"));
  const ids = new Map(accounts.map((a) => [String(a["btg_account_id"]), String(a["id"])]));
  let query = db
    .from("btg_transactions")
    .select(BTG_TRANSACTION_COLUMNS)
    .eq("account_owner_id", caller.ownerId)
    .gte("date", `${q.from}T00:00:00-03:00`)
    .lte("date", `${q.to}T23:59:59.999-03:00`);
  if (q.accountId) {
    const account = accounts.find((a) => a["id"] === q.accountId);
    if (!account) return { data: [], hasMore: false };
    query = query.eq("btg_account_id", String(account["btg_account_id"]));
  }
  const { data, error } = await query.order("date", { ascending: false }).order("btg_transaction_id", { ascending: true }).range(q.offset, q.offset + q.limit);
  if (error) throw new Error("public-api read failed");
  const rows = (data ?? []) as Row[];
  return { data: rows.slice(0, q.limit).map((r) => projectBtgTransaction(r, ids)), hasMore: rows.length > q.limit };
}

/** `restricted`: chave de alguns imóveis (ou filtro por imóvel) só vê o que está ligado a eles. */
export type BtgMovementQuery = { propertyIds: string[]; restricted: boolean; status: string | null; limit: number; offset: number };

async function btgPage(db: ApiDb, caller: ApiCaller, table: "btg_charges" | "btg_transfers", columns: string, q: BtgMovementQuery) {
  if (q.restricted && q.propertyIds.length === 0) return { rows: [] as Row[], hasMore: false };
  let query = db.from(table).select(columns).eq("account_owner_id", caller.ownerId);
  if (q.restricted) query = query.in("property_id", q.propertyIds);
  if (q.status) query = query.eq("status", q.status.toUpperCase());
  const { data, error } = await query.order("created_at", { ascending: false }).order("id", { ascending: true }).range(q.offset, q.offset + q.limit);
  if (error) throw new Error("public-api read failed");
  const rows = (data ?? []) as unknown as Row[];
  return { rows: rows.slice(0, q.limit), hasMore: rows.length > q.limit };
}

export async function readBtgCharges(db: ApiDb, caller: ApiCaller, q: BtgMovementQuery) {
  const page = await btgPage(db, caller, "btg_charges", BTG_CHARGE_COLUMNS, q);
  return { data: page.rows.map(projectBtgCharge), hasMore: page.hasMore };
}

export async function readBtgTransfers(db: ApiDb, caller: ApiCaller, q: BtgMovementQuery) {
  const page = await btgPage(db, caller, "btg_transfers", BTG_TRANSFER_COLUMNS, q);
  return { data: page.rows.map(projectBtgTransfer), hasMore: page.hasMore };
}

function fieldValue(def: ApiFieldDef, property: Row, entries: Map<string, string | null>, lists: Record<string, string>, finance: boolean) {
  // Fase 55: tipo do valor e, quando houver, limites do número inteiro ou a lista fechada de opções (aditivo).
  const shape =
    def.kind !== "text" || !def.valueType
      ? {}
      : {
          kind: def.valueType,
          ...(def.min !== undefined ? { min: def.min, max: def.max, step: def.step } : {}),
          ...(def.options ? { options: def.options } : {}),
        };
  const base = { field: def.key, label: def.label, section: def.section, type: def.kind, ...shape };
  if (def.kind === "parts") {
    return {
      ...base,
      parts: (def.parts ?? []).map((p) => {
        const v = property[p.column];
        const head = { id: p.id, label: p.label, kind: p.kind };
        if (p.kind === "money") return finance ? { ...head, value: typeof v === "number" ? v / 100 : null } : head;
        if (p.kind === "bool") return { ...head, value: v === true };
        return { ...head, value: v == null || v === "" ? null : p.kind === "duration" ? Number(v) : String(v) };
      }),
    };
  }
  if (def.kind === "list") return { ...base, value: lists[def.key] || null };
  if (!def.column) return { ...base, value: entries.get(`f:${def.key}`) ?? null };
  const v = property[def.column];
  if (def.valueType === "bool") return { ...base, value: v === true };
  if (def.valueType === "int") return { ...base, value: typeof v === "number" ? v : null };
  return { ...base, value: typeof v === "string" && v.trim() ? v : null };
}

/** Anúncio do imóvel: configurações (já reduzidas ao que a tela mostra) e se aceita alteração agora. */
export async function readListingFields(db: ApiDb, propertyId: string): Promise<ApiListingField[]> {
  const { data, error } = await db
    .from("property_listing_raw_data")
    .select("raw_settings, normalized, channex_channel_id, channex_rate_plan_id, sync_paused_at")
    .eq("property_id", propertyId)
    .maybeSingle();
  if (error) throw new Error("public-api read failed");
  const row = data as Row | null;
  if (!row?.["raw_settings"]) return [];
  const editable = Boolean(row["channex_channel_id"] && row["channex_rate_plan_id"] && !row["sync_paused_at"]);
  const normalized = (row["normalized"] ?? {}) as { facts?: Array<{ key: string; content?: string }>; host_listing?: unknown };
  const { mergeHostFacts } = await import("@/lib/airbnb-host-api");
  const facts = mergeHostFacts((normalized.facts ?? []) as never, (normalized.host_listing ?? null) as never) as Array<{ key: string; content?: string }>;
  const tasks = facts.find((f) => f.key === "tarefas_checkout")?.content;
  return apiListingFields(row["raw_settings"], editable, typeof tasks === "string" && tasks.trim() ? tasks : null);
}

/**
 * Campos do imóvel que a API pode ler e alterar, com o valor atual: Dossiê (catálogo), anúncio (taxas e regras,
 * inclusive as que o Airbnb passa a expor sozinho) e linhas criadas à mão. Colunas de acesso não entram na consulta;
 * valor em dinheiro do Dossiê só aparece com `finance:read`. Um campo do anúncio substitui o do Dossiê de mesmo nome.
 */
export async function readPropertyFields(db: ApiDb, propertyId: string, finance: boolean, only?: string) {
  const listing = (await readListingFields(db, propertyId)).filter((d) => !only || d.field === only);
  const taken = new Set(listing.map((l) => l.field));
  const defs = apiEditableFields().filter((d) => (!only || d.key === only) && !taken.has(d.key));
  const prop = await db.from("properties").select(["id", ...apiFieldColumns()].join(", ")).eq("id", propertyId).maybeSingle();
  if (prop.error || !prop.data) throw new Error("public-api read failed");
  const entryRows = await readAll(() =>
    db.from("property_playbook_entries").select("field_key, value, custom_label, section_num").eq("property_id", propertyId).order("field_key"),
  );
  const entries = new Map(entryRows.map((r) => [String(r["field_key"]), typeof r["value"] === "string" && r["value"].trim() ? r["value"] : null]));
  const checkout = await readAll(() => db.from("property_checkout_items").select("label, position").eq("property_id", propertyId).order("position"));
  const emergency = await readAll(() => db.from("property_emergency_contacts").select("label, number, position").eq("property_id", propertyId).order("position"));
  const faqs = await readAll(() => db.from("property_faqs").select("id, question, answer, position").eq("property_id", propertyId).order("position"));
  const lists: Record<string, string> = {
    checklist_de_saida: checkout.map((r) => String(r["label"] ?? "")).filter(Boolean).join("\n"),
    contatos_de_emergencia: emergency
      .map((r) => (r["number"] ? `${String(r["label"] ?? "")}: ${String(r["number"])}` : String(r["label"] ?? "")))
      .filter(Boolean)
      .join("\n"),
  };
  const manual = apiManualFields(entryRows, faqs).filter((m) => !only || m.field === only);
  return [...defs.map((d) => fieldValue(d, prop.data as Row, entries, lists, finance)), ...listing, ...manual];
}

/** Proprietários da conta. Chave restrita a imóveis vê só os proprietários desses imóveis. */
export async function readOwners(db: ApiDb, caller: ApiCaller, propertyIds: string[]) {
  let query = () => db.from("property_owners").select("id, name, trade_name").eq("account_owner_id", caller.ownerId).order("name").order("id");
  if (caller.propertyIds !== null) {
    if (propertyIds.length === 0) return [];
    const props = await readAll(() => db.from("properties").select("id, owner_contact_id").in("id", propertyIds).order("id"));
    const ids = [...new Set(props.map((p) => p["owner_contact_id"]).filter((v): v is string => typeof v === "string"))];
    if (ids.length === 0) return [];
    query = () => db.from("property_owners").select("id, name, trade_name").eq("account_owner_id", caller.ownerId).in("id", ids).order("name").order("id");
  }
  return (await readAll(query)).map(projectOwner);
}

export type LedgerQuery = { ownerId: string | null; status: "open" | "paid" | "all"; from: string | null; to: string | null; limit: number; offset: number };

/**
 * Lançamentos do financeiro dos proprietários da conta da chave. Chave restrita a imóveis lê só os lançamentos
 * ligados a esses imóveis (lançamento sem imóvel é da conta inteira e só sai para chave sem restrição).
 */
export async function readLedger(db: ApiDb, caller: ApiCaller, propertyIds: string[], restricted: boolean, q: LedgerQuery) {
  if (restricted && propertyIds.length === 0) return { data: [], hasMore: false };
  let query = db.from("owner_ledger_entries").select(LEDGER_COLUMNS).eq("account_owner_id", caller.ownerId);
  if (restricted) query = query.in("property_id", propertyIds);
  if (q.ownerId) query = query.eq("stakeholder_id", q.ownerId);
  if (q.status === "open") query = query.is("paid_at", null);
  if (q.status === "paid") query = query.not("paid_at", "is", null);
  if (q.from) query = query.gte("due_date", q.from);
  if (q.to) query = query.lte("due_date", q.to);
  const { data, error } = await query.order("due_date", { ascending: false }).order("id", { ascending: true }).range(q.offset, q.offset + q.limit);
  if (error) throw new Error("public-api read failed");
  const rows = (data ?? []) as Row[];
  return { data: rows.slice(0, q.limit).map(projectLedgerEntry), hasMore: rows.length > q.limit };
}

// ─── Atividade da equipe (Fase 51, `activity:read`) ──────────────────────────
export type ActivityQuery = {
  userId: string | null;
  area: string | null;
  from: string;
  to: string;
  limit: number;
  offset: number;
};

/** Início (inclusivo) e fim (exclusivo) do período em Brasília, `to` inclusivo. */
export function activityBounds(from: string, to: string): { start: string; end: string } {
  const start = new Date(`${from}T00:00:00-03:00`).toISOString();
  const endDate = new Date(`${to}T00:00:00-03:00`);
  endDate.setUTCDate(endDate.getUTCDate() + 1);
  return { start, end: endDate.toISOString() };
}

/**
 * Registro de atividade da conta da chave, mais recente primeiro. Sempre `account_owner_id = conta da chave`.
 * Chave restrita a imóveis (ou pedido com `property_id`) lê só as linhas desses imóveis; linhas sem imóvel
 * (entrada no sistema, equipe, chaves) são da conta inteira e só saem para chave sem restrição.
 */
export async function readAccountActivities(db: ApiDb, caller: ApiCaller, propertyIds: string[], restricted: boolean, q: ActivityQuery) {
  if (restricted && propertyIds.length === 0) return { data: [], hasMore: false };
  const { sanitizeActivityDiff } = await import("../activity-log");
  const { start, end } = activityBounds(q.from, q.to);
  let query = db
    .from("account_user_activities")
    .select(ACTIVITY_COLUMNS)
    .eq("account_owner_id", caller.ownerId)
    .gte("created_at", start)
    .lt("created_at", end);
  if (restricted) query = query.in("property_id", propertyIds);
  if (q.userId) query = query.eq("user_id", q.userId);
  if (q.area) query = query.eq("area", q.area);
  const { data, error } = await query.order("created_at", { ascending: false }).order("id", { ascending: true }).range(q.offset, q.offset + q.limit);
  if (error) throw new Error("public-api read failed");
  const rows = (data ?? []) as Row[];
  return { data: rows.slice(0, q.limit).map((r) => projectActivity(r, sanitizeActivityDiff)), hasMore: rows.length > q.limit };
}

/**
 * Resumo por pessoa no período: ações, dias ativos, ações por área, último acesso e participação na equipe
 * HUMANA (IA e automação aparecem à parte e nunca entram no denominador).
 */
export async function readAccountActivitiesSummary(
  db: ApiDb,
  caller: ApiCaller,
  propertyIds: string[],
  restricted: boolean,
  range: { from: string; to: string },
) {
  const { summarizeActivities } = await import("../activity-log");
  if (restricted && propertyIds.length === 0) return { ...summarizeActivities([]), truncated: false };
  const { start, end } = activityBounds(range.from, range.to);
  const rows: Row[] = [];
  let truncated = true;
  for (let page = 0; page < MAX_PAGES * 2; page += 1) {
    let query = db
      .from("account_user_activities")
      .select("user_id, user_name, user_email, created_at, area, action, summary, origin")
      .eq("account_owner_id", caller.ownerId)
      .gte("created_at", start)
      .lt("created_at", end);
    if (restricted) query = query.in("property_id", propertyIds);
    const { data, error } = await query.order("created_at", { ascending: false }).order("id", { ascending: true }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error("public-api read failed");
    const chunk = (data ?? []) as Row[];
    rows.push(...chunk);
    if (chunk.length < PAGE) {
      truncated = false;
      break;
    }
  }
  return { ...summarizeActivities(rows as never), truncated };
}

/** `restricted`: chave de alguns imóveis (ou filtro por imóvel) só vê as linhas ligadas a eles. */
export type StatementQuery = {
  from: string;
  to: string;
  channel: string | null;
  type?: string | null;
  /** Um anúncio só, sem o gêmeo. */
  listingId: string | null;
  propertyIds: string[];
  restricted: boolean;
};

export async function readStatement(db: ApiDb, caller: ApiCaller, q: StatementQuery & { limit: number; offset: number }) {
  if (q.restricted && q.propertyIds.length === 0) return { data: [], hasMore: false };
  let query = db.from("channel_statement").select(STATEMENT_COLUMNS).eq("account_owner_id", caller.ownerId).gte("entry_date", q.from).lte("entry_date", q.to);
  if (q.channel) query = query.eq("channel", q.channel);
  if (q.type) query = query.eq("entry_type", q.type);
  if (q.listingId) query = query.eq("listing_id", q.listingId);
  if (q.restricted) query = query.in("property_id", q.propertyIds);
  const { data, error } = await query
    .order("entry_date", { ascending: false })
    .order("id", { ascending: true })
    .range(q.offset, q.offset + q.limit);
  if (error) throw new Error("public-api read failed");
  const rows = (data ?? []) as Row[];
  return { data: rows.slice(0, q.limit).map(projectStatementLine), hasMore: rows.length > q.limit };
}

/**
 * Totais por mês inteiro: `from` e `to` valem pelo mês. `data` é o recorte por perfil, idêntico ao da página de Ganhos do
 * canal. `by_listing` (cada anúncio isolado, o gêmeo com os números dele) e `by_owner` (gêmeos unidos) saem da fonte única
 * do faturamento, com a parte do anfitrião e a do coanfitrião separadas. Nunca some um recorte com o outro.
 */
export async function readStatementSummary(db: ApiDb, caller: ApiCaller, q: StatementQuery) {
  const cents = (v: unknown) => Math.round(Number(v ?? 0) * 100);
  const text = (v: unknown) => (typeof v === "string" && v ? v : null);
  /** Agrupa por chave somando em centavos; os centavos viram reais só na saída. */
  const totals = <T extends object>() => {
    const groups = new Map<string, T & { currency: string; lines: number; total: number; to_confirm: number; by_type: Record<string, number> }>();
    return {
      add(key: unknown[], r: Row, base: T) {
        const currency = String(r["currency"]);
        const id = JSON.stringify([...key, currency]);
        const g = groups.get(id) ?? { ...base, currency, lines: 0, total: 0, to_confirm: 0, by_type: {} };
        const type = String(r["entry_type"]);
        g.lines += Number(r["lines"] ?? 0);
        g.total += cents(r["amount"]);
        g.to_confirm += cents(r["amount_to_confirm"]);
        g.by_type[type] = (g.by_type[type] ?? 0) + cents(r["amount"]);
        groups.set(id, g);
      },
      list: () =>
        [...groups.values()].map((g) => ({
          ...g,
          total: g.total / 100,
          to_confirm: g.to_confirm / 100,
          by_type: Object.fromEntries(Object.entries(g.by_type).map(([k, v]) => [k, v / 100])),
        })),
    };
  };
  const months = totals<{ month: string; channel: string; profile: { id: string; name: string } }>();
  const unlinked = totals<{ channel: string; listing_title: string | null; reason: "conflict" | "no_proof" }>();

  const none = q.restricted && q.propertyIds.length === 0;
  const rows = none
    ? []
    : await readStatementPages<Row>(() => {
        let query = db
          .from("channel_statement_monthly")
          .select("channel, profile_key, profile_label, month, currency, entry_type, listing_id, listing_key, listing_title, property_id, property_basis, lines, amount, amount_to_confirm")
          .eq("account_owner_id", caller.ownerId)
          .gte("month", `${q.from.slice(0, 7)}-01`)
          .lte("month", q.to);
        if (q.channel) query = query.eq("channel", q.channel);
        if (q.listingId) query = query.eq("listing_id", q.listingId);
        if (q.restricted) query = query.in("property_id", q.propertyIds);
        for (const column of ["month", "channel", "profile_key", "currency", "entry_type", "listing_key", "listing_id", "property_id", "property_basis"])
          query = query.order(column);
        return query;
      });
  for (const r of rows) {
    const month = String(r["month"]).slice(0, 7);
    const channel = String(r["channel"]);
    months.add([month, channel, r["profile_key"]], r, { month, channel, profile: { id: String(r["profile_key"]), name: String(r["profile_label"]) } });
    if (text(r["property_id"]) === null) {
      const reason = r["property_basis"] === "conflict" ? ("conflict" as const) : ("no_proof" as const);
      unlinked.add([channel, r["listing_key"], reason], r, { channel, listing_title: text(r["listing_title"]), reason });
    }
  }

  // Casa arquivada continua no histórico da conta: entra pela própria linha do extrato, que já é só desta conta.
  const houses = none ? [] : [...new Set([...q.propertyIds, ...rows.map((r) => text(r["property_id"])).filter((v): v is string => v !== null)])];
  const [y, m] = q.to.slice(0, 7).split("-").map(Number) as [number, number];
  const lastDay = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const earnings = (await readEarnings(db, houses, { from: `${q.from.slice(0, 7)}-01`, to: lastDay })).filter(
    (r) => (!q.channel || r.channel === q.channel) && (!q.listingId || r.listing_id === q.listingId),
  );
  const ownerOf = new Map<string, string | null>();
  for (const part of chunks([...new Set(earnings.map((r) => r.property_id))])) {
    const { data, error } = await db.from("properties").select("id, owner_contact_id").in("id", part);
    if (error) throw new Error("public-api read failed");
    for (const p of (data ?? []) as Row[]) ownerOf.set(String(p["id"]), text(p["owner_contact_id"]));
  }
  const names = await ownerNames(db, caller.ownerId, [...new Set([...ownerOf.values()].filter((v): v is string => v !== null))]);
  const owner = (r: EarningsRow) => ownerOf.get(r.property_id) ?? null;
  return {
    basis: "payment_date" as const,
    data: months.list(),
    by_listing: earningsByListing(earnings),
    by_owner: groupEarnings(earnings, (r) => [owner(r), r.currency]).map((g) => {
      const id = owner(g[0]!);
      return { owner_id: id, owner_name: id ? (names.get(id) ?? null) : null, currency: g[0]!.currency, ...projectEarnings(g), by_month: earningsByMonth(g) };
    }),
    unlinked_listings: unlinked.list().sort((a, b) => b.lines - a.lines),
  };
}

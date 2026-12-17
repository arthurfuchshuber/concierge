/**
 * LEITURAS DA API v1 (17/12/2026). Toda consulta parte dos imóveis que a chave pode ver
 * (`visiblePropertyIds`: imóveis NÃO arquivados da conta da chave, cortados pela lista da chave quando existe)
 * e filtra por `property_id IN (...)`. Só leitura: este arquivo não tem `insert`, `update`, `upsert` nem `delete`.
 */
import type { ApiCaller, ApiDb } from "./auth.server";
import {
  CLEANING_COLUMNS,
  CLEANING_FINANCE_COLUMNS,
  PROPERTY_COLUMNS,
  RESERVATION_COLUMNS,
  RESERVATION_FINANCE_COLUMNS,
  projectCalendarPeriod,
  projectCleaning,
  projectProperty,
  projectReservation,
  type CalendarPeriod,
  type CleaningStatus,
} from "./projections";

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

export async function readProperties(db: ApiDb, propertyIds: string[]) {
  if (propertyIds.length === 0) return [];
  const rows = await readAll(() => db.from("properties").select(PROPERTY_COLUMNS).in("id", propertyIds).order("name").order("id"));
  return rows.map(projectProperty);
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

export async function readReservations(db: ApiDb, propertyIds: string[], q: ReservationQuery, finance: boolean) {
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
  return { data: rows.slice(0, q.limit).map((r) => projectReservation(r, { finance })), hasMore: rows.length > q.limit };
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
        { row, propertyId: String(r["property_id"]), reservationId: rid, date: String(r["checkout_date"]), providerName: nameOf(row) },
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
        },
        { finance },
      ),
    );
  }
  return out
    .filter((c) => !q.status || c.status === q.status)
    .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.property_id.localeCompare(b.property_id));
}

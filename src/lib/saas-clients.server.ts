/**
 * CLIENTES DO CONCIERGEIA (P2, 25/12/2026): lê os fatos de cada conta para a página "Clientes" do Admin SaaS.
 * Só leitura e com o cliente de serviço: quem chama JÁ conferiu que a pessoa é administradora da plataforma.
 *
 * Cliente = usuário com assinatura, com imóvel ou que se cadastrou sozinho. Quem só entrou como membro da equipe de
 * outra conta e o administrador da plataforma sem imóvel nem assinatura ficam de fora.
 */
import { HUMAN_ORIGINS } from "@/lib/activity-log";
import { listAllAuthUsers } from "@/lib/admin-users.server";
import { stripeEnvOrNull } from "@/lib/billing/stripe.server";
import {
  brDay,
  buildClientRow,
  ENDED_SUBSCRIPTION,
  WINDOW_DAYS,
  type ClientRow,
} from "@/lib/saas-clients";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any };

const PAGE = 1000;
const MAX_ROWS = 200_000;
const DAY = 86_400_000;

/** Lê a tabela inteira, página a página: um corte silencioso deixaria um cliente parecendo parado. */
async function readAll(
  db: Db,
  table: string,
  columns: string,
  order = "id",
  filter?: (q: Row) => Row,
): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const base = db.from(table).select(columns);
    const { data, error } = await (filter ? filter(base) : base)
      .order(order)
      .range(from, from + PAGE - 1);
    if (error) {
      console.error("[saas-clients]", table, error.message);
      throw new Error("Não foi possível carregar os clientes agora. Tente de novo em instantes.");
    }
    out.push(...((data ?? []) as Row[]));
    if ((data ?? []).length < PAGE) return out;
  }
  console.error("[saas-clients] row limit reached", table);
  throw new Error("Não foi possível carregar os clientes agora. Tente de novo em instantes.");
}

function groupBy(rows: Row[], key: string): Map<string, Row[]> {
  const map = new Map<string, Row[]>();
  for (const r of rows) {
    const list = map.get(r[key]);
    if (list) list.push(r);
    else map.set(r[key], [r]);
  }
  return map;
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const latest = (values: unknown[]) =>
  values
    .map(text)
    .filter(Boolean)
    .sort((a, b) => Date.parse(a) - Date.parse(b))
    .at(-1) ?? null;
const earliest = (values: unknown[]) =>
  values
    .map(text)
    .filter(Boolean)
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;

function cityOf(company: Row | undefined, props: Row[]): string | null {
  const label = (r: Row) => [text(r.city), text(r.state)].filter(Boolean).join(" / ");
  if (company && text(company.city)) return label(company);
  const count = new Map<string, number>();
  for (const p of props) if (text(p.city)) count.set(label(p), (count.get(label(p)) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export async function loadSaasClients(db: Db, now = Date.now()): Promise<ClientRow[]> {
  const since = new Date(now - (WINDOW_DAYS - 1) * DAY);
  const sinceIso = new Date(`${brDay(since)}T00:00:00-03:00`).toISOString();
  const env = stripeEnvOrNull() ?? "live";
  const [
    users,
    profiles,
    companies,
    subs,
    props,
    raws,
    cards,
    airbnb,
    members,
    admins,
    acts,
    turns,
  ] = await Promise.all([
    listAllAuthUsers(),
    readAll(db, "profiles", "id, full_name, trade_name"),
    readAll(db, "account_companies", "owner_id, trade_name, city, state", "owner_id"),
    readAll(
      db,
      "subscriptions",
      "id, user_id, status, created_at, updated_at, current_period_end, cancel_at_period_end, listing_quantity",
      "id",
      (q) => q.eq("environment", env),
    ),
    readAll(db, "properties", "id, owner_id, city, state, activated_at, archived_at"),
    readAll(db, "property_listing_raw_data", "id, owner_id, property_id, sync_paused_at"),
    readAll(db, "account_card_checks", "user_id, status", "user_id"),
    readAll(db, "airbnb_accounts", "id, owner_id, status, disconnected_at"),
    readAll(db, "account_members", "id, owner_id, member_user_id", "id", (q) =>
      q.eq("status", "active"),
    ),
    readAll(db, "user_roles", "user_id", "user_id", (q) => q.eq("role", "admin")),
    readAll(db, "account_user_activities", "id, account_owner_id, user_id, created_at", "id", (q) =>
      q.in("origin", [...HUMAN_ORIGINS]).gte("created_at", sinceIso),
    ),
    readAll(db, "guest_ai_turns", "id, tenant_id, conversation_id, outcome_kind, handoff_needed"),
  ]);
  if (!users.length)
    throw new Error("Não foi possível carregar os clientes agora. Tente de novo em instantes.");

  const profileOf = new Map(profiles.map((p) => [p.id, p]));
  const companyOf = new Map(companies.map((c) => [c.owner_id, c]));
  const cardOk = new Set(cards.filter((c) => c.status === "ok").map((c) => c.user_id));
  const isAdmin = new Set(admins.map((a) => a.user_id));
  const isMember = new Set(members.map((m) => m.member_user_id));
  const signInOf = new Map(users.map((u) => [u.id, u.last_sign_in_at ?? null]));
  const subsOf = groupBy(subs, "user_id");
  const propsOf = groupBy(props, "owner_id");
  const rawsOf = groupBy(raws, "owner_id");
  const airbnbOf = groupBy(airbnb, "owner_id");
  const teamOf = groupBy(members, "owner_id");
  const actsOf = groupBy(acts, "account_owner_id");
  const turnsOf = groupBy(turns, "tenant_id");
  const days = Array.from({ length: WINDOW_DAYS }, (_, i) =>
    brDay(now - (WINDOW_DAYS - 1 - i) * DAY),
  );
  const inWindow = (at: unknown) => !!text(at) && Date.parse(text(at)) >= Date.parse(sinceIso);

  const rows: ClientRow[] = [];
  for (const u of users) {
    const mine = propsOf.get(u.id) ?? [];
    const mySubs = [...(subsOf.get(u.id) ?? [])].sort(
      (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at),
    );
    if (!mine.length && !mySubs.length && (isMember.has(u.id) || isAdmin.has(u.id))) continue;

    // Imóvel desativado = arquivado ou com todos os anúncios pausados (mesma leitura da cobrança).
    const listingsOf = groupBy(rawsOf.get(u.id) ?? [], "property_id");
    const offAt = (p: Row): string | null => {
      if (p.archived_at) return p.archived_at;
      const l = listingsOf.get(p.id) ?? [];
      return l.length && l.every((r) => r.sync_paused_at)
        ? latest(l.map((r) => r.sync_paused_at))
        : null;
    };
    const activated = mine.filter((p) => p.activated_at);

    const sub = mySubs.filter((s) => !ENDED_SUBSCRIPTION.has(s.status)).at(-1) ?? mySubs.at(-1);
    const team = [u.id, ...(teamOf.get(u.id) ?? []).map((m) => m.member_user_id)];
    const myActs = actsOf.get(u.id) ?? [];
    const perDay = new Map<string, number>();
    for (const a of myActs)
      perDay.set(brDay(a.created_at), (perDay.get(brDay(a.created_at)) ?? 0) + 1);

    const answered = new Set<string>();
    const handed = new Set<string>();
    for (const t of turnsOf.get(u.id) ?? []) {
      if (t.outcome_kind === "reply") answered.add(t.conversation_id);
      if (t.handoff_needed) handed.add(t.conversation_id);
    }
    const profile = profileOf.get(u.id);
    const company = companyOf.get(u.id);

    rows.push(
      buildClientRow(
        {
          id: u.id,
          name:
            text(company?.trade_name) ||
            text(profile?.trade_name) ||
            text(profile?.full_name) ||
            text(u.email) ||
            "Sem nome",
          city: cityOf(company, mine),
          createdAt: u.created_at,
          cardOk: cardOk.has(u.id),
          airbnb: (airbnbOf.get(u.id) ?? []).map((a) => ({
            active: a.status === "active",
            disconnectedAt: a.disconnected_at,
          })),
          imported: listingsOf.size > 0,
          firstActivatedAt: earliest(activated.map((p) => p.activated_at)),
          activeListings: activated.filter((p) => !offAt(p) && listingsOf.has(p.id)).length,
          deactivated30d: activated.filter((p) => inWindow(offAt(p))).length,
          lastUseAt: latest([
            ...myActs.map((a) => a.created_at),
            ...team.map((id) => signInOf.get(id)),
          ]),
          daily: days.map((d) => perDay.get(d) ?? 0),
          activePeople: new Set(myActs.map((a) => a.user_id).filter(Boolean)).size,
          teamSize: new Set(team).size,
          aiConversations: answered.size,
          aiHandoffs: [...answered].filter((c) => handed.has(c)).length,
          subscription: sub
            ? {
                status: sub.status,
                startedAt: mySubs[0].created_at,
                // A data exata do fim não é gravada à parte: vale a última mudança da linha, feita pelo aviso da Stripe.
                endedAt: ENDED_SUBSCRIPTION.has(sub.status)
                  ? (sub.updated_at ?? sub.current_period_end)
                  : null,
                cancelAtPeriodEnd: !!sub.cancel_at_period_end,
                periodEnd: sub.current_period_end,
                quantity: sub.listing_quantity,
              }
            : null,
        },
        now,
      ),
    );
  }
  return rows;
}

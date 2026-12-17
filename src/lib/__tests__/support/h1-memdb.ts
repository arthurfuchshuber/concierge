/**
 * H1 (07/12/2026) — banco em memória para rodar os handlers REAIS de server functions com o client do usuário.
 *
 * Imita só o que decide autorização, com a semântica conferida em produção (Q1–Q8, 07/12/2026):
 *  - `user_can_access_property`: titular, ou membro ATIVO com todos os imóveis ou com atribuição ativa;
 *  - RLS de guest_arrival_status / guide_access_logs / property_reservations = acesso ao imóvel (Q1);
 *  - RLS de owner_ledger_entries / owner_loose_documents = titular OU membro ativo, sem clients_manage (Q8);
 *  - property_owners e properties: visíveis à conta (titular ou membro ativo);
 *  - RPC `has_member_permission`: titular sempre; outros só membro ativo com linha `granted = true` (Q5);
 *  - RPC `has_role`: linha em user_roles;
 *  - RPC `user_can_access_property` / `is_account_member`: as mesmas regras acima (H3-a).
 *  - service_providers: política permissiva `can_access_stakeholder_data` (titular, clients_manage ou operation_edit)
 *    E a restritiva "Scoped members see related providers" (admin, membro com todos os imóveis, o próprio prestador
 *    ou prestador vinculado a imóvel visível) — migrations 20260901032916 e 20260929202211;
 *  - property_providers: titular, ou membro com acesso ao imóvel;
 *  - admin SaaS: todas as operações em properties e SELECT nas tabelas do laço "SaaS admin reads all" (H3-a).
 * Toda escrita é registrada em `state.writes`, com o client que a fez (user/admin).
 */

export type Row = Record<string, unknown>;
export type Write = { client: string; table: string; op: string; payload?: unknown; rows: number };

export const state = {
  tables: {} as Record<string, Row[]>,
  writes: [] as Write[],
  storage: [] as Array<{ op: string; bucket: string; paths: string[] }>,
  rpcError: null as null | string,
  /** Só estas RPCs devolvem erro (simula grant/cache quebrado numa função específica). */
  rpcFail: [] as string[],
  /** Tabelas cuja LEITURA devolve erro (simula falha de infraestrutura), por client ("user" | "admin" | "*"). */
  failSelect: [] as Array<{ table: string; client: string }>,
};

export function reset(tables: Record<string, Row[]>) {
  state.tables = structuredClone(tables);
  state.writes = [];
  state.storage = [];
  state.rpcError = null;
  state.rpcFail = [];
  state.failSelect = [];
}

const rows = (t: string) => (state.tables[t] ??= []);

function activeMember(uid: string, owner: unknown) {
  return rows("account_members").find(
    (m) => m.owner_id === owner && m.member_user_id === uid && m.status === "active",
  );
}

export function canAccessProperty(uid: string, pid: unknown): boolean {
  const owner = rows("properties").find((p) => p.id === pid)?.owner_id;
  if (!owner) return false;
  if (owner === uid) return true;
  const m = activeMember(uid, owner);
  if (!m) return false;
  if (m.all_properties === true) return true;
  return rows("property_assignments").some(
    (a) => a.user_id === uid && a.property_id === pid && (a.status ?? "active") === "active",
  );
}

const inAccount = (uid: string, owner: unknown) => owner === uid || !!activeMember(uid, owner);

function hasPerm(uid: string, owner: unknown, perm: string): boolean {
  if (uid === owner) return true;
  return (
    !!activeMember(uid, owner) &&
    rows("account_member_permissions").some(
      (p) =>
        p.owner_id === owner &&
        p.member_user_id === uid &&
        p.permission === perm &&
        p.granted === true,
    )
  );
}

function seesProvider(uid: string, r: Row): boolean {
  const owner = r.account_owner_id;
  const permissive =
    uid === owner || hasPerm(uid, owner, "clients_manage") || hasPerm(uid, owner, "operation_edit");
  const isAdmin = rows("user_roles").some((x) => x.user_id === uid && x.role === "admin");
  const m = activeMember(uid, owner);
  const restrictive =
    isAdmin ||
    uid === owner ||
    m?.all_properties === true ||
    r.member_user_id === uid ||
    rows("property_providers").some(
      (pp) => pp.provider_id === r.id && canAccessProperty(uid, pp.property_id),
    );
  return permissive && restrictive;
}

/**
 * Admin SaaS (H3-a, 07/12/2026): "admin all properties" (FOR ALL, migration 20260626221253) e "SaaS admin reads all"
 * (só SELECT, laço da migration 20260929002632) nas tabelas do funil/prestadores usadas aqui.
 */
const ADMIN_READS_ALL = new Set([
  "guest_arrival_status",
  "guide_access_logs",
  "property_reservations",
  "property_owners",
  "property_providers",
  "service_providers",
  "account_members",
]);
const isSaasAdmin = (uid: string) =>
  rows("user_roles").some((x) => x.user_id === uid && x.role === "admin");

function rlsVisible(uid: string | null, table: string, r: Row, op = "select"): boolean {
  if (uid === null) return true; // service role
  if (table === "properties" && isSaasAdmin(uid)) return true;
  if (op === "select" && ADMIN_READS_ALL.has(table) && isSaasAdmin(uid)) return true;
  switch (table) {
    case "guest_arrival_status":
    case "guide_access_logs":
    case "property_reservations":
      return canAccessProperty(uid, r.property_id);
    case "owner_ledger_entries":
    case "owner_loose_documents":
      return inAccount(uid, r.account_owner_id);
    case "property_owners":
      return inAccount(uid, r.account_owner_id);
    case "properties":
      return inAccount(uid, r.owner_id);
    case "account_members":
      return r.member_user_id === uid || r.owner_id === uid;
    case "service_providers":
      return seesProvider(uid, r);
    case "property_providers":
      return r.account_owner_id === uid || canAccessProperty(uid, r.property_id);
    default:
      return true;
  }
}

export function client(name: string, uid: string | null) {
  return {
    from: (table: string) => builder(name, uid, table),
    rpc(fn: string, args: Record<string, string>) {
      if (state.rpcError)
        return Promise.resolve({ data: null, error: { message: state.rpcError } });
      if (state.rpcFail.includes(fn))
        return Promise.resolve({ data: null, error: { message: `falha simulada em ${fn}` } });
      if (fn === "user_can_access_property")
        return Promise.resolve({
          data: canAccessProperty(args._user_id!, args._property_id),
          error: null,
        });
      if (fn === "is_account_member")
        return Promise.resolve({
          data: !!activeMember(args._user_id!, args._owner_id),
          error: null,
        });
      if (fn === "has_member_permission") {
        const { _user_id, _owner_id, _permission } = args;
        if (_user_id === _owner_id) return Promise.resolve({ data: true, error: null });
        const row = rows("account_member_permissions").find(
          (p) =>
            p.owner_id === _owner_id &&
            p.member_user_id === _user_id &&
            p.permission === _permission,
        );
        return Promise.resolve({
          data: !!activeMember(_user_id!, _owner_id) && row?.granted === true,
          error: null,
        });
      }
      if (fn === "has_role") {
        const ok = rows("user_roles").some(
          (r) => r.user_id === args._user_id && r.role === args._role,
        );
        return Promise.resolve({ data: ok, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string) => (
          state.storage.push({ op: "upload", bucket, paths: [path] }),
          { data: { path }, error: null }
        ),
        remove: async (paths: string[]) => (
          state.storage.push({ op: "remove", bucket, paths }),
          { data: [], error: null }
        ),
        download: async () => ({ data: new Blob(["%PDF-"]), error: null }),
      }),
    },
  };
}

let seq = 0;
function builder(clientName: string, uid: string | null, table: string) {
  const filters: Array<(r: Row) => boolean> = [];
  let op: "select" | "update" | "insert" | "upsert" | "delete" = "select";
  let payload: Row | null = null;
  let onConflict: string[] = [];
  let single = false;
  let returning = false;
  let limit = Infinity;
  let sort: { k: string; asc: boolean } | null = null;
  const b: Record<string, unknown> = {
    select: () => ((returning = op !== "select"), b),
    update: (p: Row) => ((op = "update"), (payload = p), b),
    insert: (p: Row) => ((op = "insert"), (payload = p), b),
    upsert: (p: Row, o?: { onConflict?: string }) => (
      (op = "upsert"),
      (payload = p),
      (onConflict = (o?.onConflict ?? "id").split(",")),
      b
    ),
    delete: () => ((op = "delete"), b),
    eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), b),
    neq: (k: string, v: unknown) => (filters.push((r) => r[k] !== v), b),
    in: (k: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[k])), b),
    is: (k: string, v: unknown) => (filters.push((r) => (r[k] ?? null) === v), b),
    gte: (k: string, v: never) => (filters.push((r) => (r[k] as never) >= v), b),
    lte: (k: string, v: never) => (filters.push((r) => (r[k] as never) <= v), b),
    or: (expr: string) => {
      const alts = expr.split(",").map((p) => {
        const [k, o, ...v] = p.split(".");
        return { k: k!, o, v: v.join(".") };
      });
      filters.push((r) => alts.some((a) => a.o === "eq" && String(r[a.k]) === a.v));
      return b;
    },
    gt: (k: string, v: never) => (filters.push((r) => (r[k] as never) > v), b),
    lt: (k: string, v: never) => (filters.push((r) => (r[k] as never) < v), b),
    // `.not(col, "is", null)` (o único uso nos caminhos exercitados); outros operadores não filtram.
    not: (k: string, o: string, v: unknown) => (
      o === "is" && v === null && filters.push((r) => (r[k] ?? null) !== null),
      b
    ),
    order: (k: string, o?: { ascending?: boolean }) => (
      (sort = { k, asc: o?.ascending !== false }),
      b
    ),
    limit: (n: number) => ((limit = n), b),
    maybeSingle: () => ((single = true), b),
    single: () => ((single = true), b),
    then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
      Promise.resolve(run()).then(ok, ko),
  };
  function log(n: number) {
    state.writes.push({ client: clientName, table, op, payload, rows: n });
  }
  function run() {
    const all = rows(table);
    const matched = all.filter((r) => rlsVisible(uid, table, r, op) && filters.every((f) => f(r)));
    if (sort) {
      const { k, asc } = sort;
      matched.sort(
        (x, y) =>
          (String(x[k]) < String(y[k]) ? -1 : String(x[k]) > String(y[k]) ? 1 : 0) * (asc ? 1 : -1),
      );
    }
    const hit = matched.slice(0, limit);
    if (op === "select") {
      if (
        state.failSelect.some(
          (f) => f.table === table && (f.client === "*" || f.client === clientName),
        )
      )
        return { data: null, error: { message: `falha simulada lendo ${table}` } };
      const data = hit.map((r) => ({ ...r }));
      return { data: single ? (data[0] ?? null) : data, error: null };
    }
    if (op === "insert" || op === "upsert") {
      const row = { id: `${table}-${++seq}`, ...payload } as Row;
      if (uid !== null && !rlsVisible(uid, table, row, op))
        return { data: null, error: { message: "new row violates row-level security policy" } };
      if (op === "upsert") {
        const existing = all.find((r) =>
          onConflict.every((k) => r[k] !== undefined && r[k] === row[k]),
        );
        if (existing) {
          if (uid !== null && !rlsVisible(uid, table, existing, op))
            return { data: null, error: { message: "new row violates row-level security policy" } };
          Object.assign(existing, payload);
          log(1);
          return {
            data: returning ? (single ? { id: existing.id } : [{ id: existing.id }]) : null,
            error: null,
          };
        }
      }
      all.push(row);
      log(1);
      return { data: returning ? (single ? { id: row.id } : [{ id: row.id }]) : null, error: null };
    }
    log(hit.length);
    if (op === "update") for (const r of hit) Object.assign(r, payload);
    if (op === "delete") state.tables[table] = all.filter((r) => !hit.includes(r));
    return { data: returning ? hit.map((r) => ({ id: r.id })) : null, error: null };
  }
  return b;
}

/** Escritas efetivas (≥1 linha) feitas numa tabela. */
export const effectiveWrites = (table: string) =>
  state.writes.filter((w) => w.table === table && w.rows > 0);

type Handler = (a: { data: unknown; context: unknown }) => Promise<unknown>;
/** Chama o handler real como o usuário `uid` (client do usuário sob a RLS imitada). */
export const callAs = (fn: unknown, data: Row, uid: string) =>
  (fn as Handler)({ data, context: { supabase: client("user", uid), userId: uid } });

/** Mock padrão de createServerFn: devolve o próprio handler. */
export function serverFnMock() {
  return {
    createServerFn: () => {
      const b: Record<string, unknown> = {};
      b.middleware = () => b;
      b.inputValidator = () => b;
      b.handler = (fn: unknown) => fn;
      return b;
    },
    createServerOnlyFn: <T,>(fn: T) => fn,
  };
}

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { MIGRATIONS_DIR, type Actor, as, psql, splitSql } from "./harness";

/** Tabelas do cadastro do imóvel, com as políticas REAIS das migrations, e um cliente mínimo no formato do PostgREST. */
const TABLES = [
  "properties",
  "property_faqs",
  "property_checkout_items",
  "property_emergency_contacts",
  "property_playbook_entries",
  "property_providers",
];
const TABLES_SQL = `
ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS name text, ADD COLUMN IF NOT EXISTS lock_code text, ADD COLUMN IF NOT EXISTS lock_label text,
  ADD COLUMN IF NOT EXISTS access_mode text, ADD COLUMN IF NOT EXISTS wifi_ssid text, ADD COLUMN IF NOT EXISTS wifi_password text,
  ADD COLUMN IF NOT EXISTS lock_instructions text, ADD COLUMN IF NOT EXISTS host_phone text, ADD COLUMN IF NOT EXISTS checkin_time text,
  ADD COLUMN IF NOT EXISTS checkin_time_max text, ADD COLUMN IF NOT EXISTS airbnb_cancellation_category text,
  ADD COLUMN IF NOT EXISTS airbnb_instant_booking boolean, ADD COLUMN IF NOT EXISTS vehicles_max integer, ADD COLUMN IF NOT EXISTS checkin_note text, ADD COLUMN IF NOT EXISTS owner_contact_id uuid;
CREATE TABLE IF NOT EXISTS public.property_faqs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid, question text, answer text, position integer, tags text[]);
CREATE TABLE IF NOT EXISTS public.property_checkout_items (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid, label text, position integer);
CREATE TABLE IF NOT EXISTS public.property_emergency_contacts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid, label text, number text, position integer);
CREATE TABLE IF NOT EXISTS public.property_playbook_entries (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid, field_key text, value text, note text,
  custom_label text, custom_audience text, section_num integer, created_by uuid, UNIQUE (property_id, field_key));
CREATE TABLE IF NOT EXISTS public.property_providers (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid, account_owner_id uuid, provider_id uuid);
CREATE TABLE IF NOT EXISTS public.property_owners (id uuid PRIMARY KEY, name text, account_owner_id uuid);
CREATE TABLE IF NOT EXISTS public.stakeholder_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_owner_id uuid, stakeholder_type text,
  stakeholder_id uuid, kind text, message text, created_by uuid);
${[...TABLES, "property_owners", "stakeholder_events"].map((t) => `GRANT ALL ON public.${t} TO authenticated, service_role;`).join("\n")}
`;
/** Políticas das tabelas do cadastro, na ordem das migrations, sem reescrever nenhuma. */
export function applyPropertyPolicies() {
  psql(TABLES_SQL);
  const re = new RegExp(
    `^(create|drop)\\s+policy\\b[\\s\\S]*?\\bon\\s+public\\.(${TABLES.join("|")})\\b`,
    "i",
  );
  let n = 0;
  for (const file of readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort())
    for (const raw of splitSql(readFileSync(join(MIGRATIONS_DIR, file), "utf8"))) {
      const s = raw.replace(/^(\s|--[^\n]*\n|\/\*[\s\S]*?\*\/)+/, "");
      if (re.test(s)) {
        psql(`${s};`);
        n += 1;
      }
    }
  for (const t of TABLES) psql(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY;`);
  return n;
}

export const lit = (v: unknown): string =>
  v === null || v === undefined
    ? "NULL"
    : `'${(typeof v === "object" ? JSON.stringify(v) : String(v)).replace(/'/g, "''")}'`;
/** Cliente mínimo do PostgREST sobre `as()`: sem `.select()`, um UPDATE/DELETE não conta o que mudou, como o de verdade. */
export function dbClient(actor: Actor) {
  const exec = (sql: string) => {
    const r = as(actor, `${sql.replace(/;$/, "")}; COMMIT; BEGIN`);
    if (!r.ok)
      return {
        data: null,
        error: { message: r.error, code: /ERROR:\s+(\w{5})/.exec(r.error)?.[1] },
      };
    const line = r.out.split("\n").filter(Boolean).pop();
    return { data: line ? (JSON.parse(line) as unknown[]) : [], error: null };
  };
  const from = (table: string) => {
    let op = "select";
    let body: unknown = null;
    let returning = false;
    let conflict = "";
    const w: string[] = [];
    const sort: string[] = [];
    let page = "";
    const run = () => {
      const t = `public.${table}`;
      const where = w.length ? ` WHERE ${w.join(" AND ")}` : "";
      if (op === "select")
        return exec(
          `SELECT coalesce(jsonb_agg(to_jsonb(t)),'[]')::text FROM (SELECT * FROM ${t}${where}${sort.length ? ` ORDER BY ${sort.join(",")}` : ""}${page}) t`,
        );
      let dml = "";
      if (op === "update")
        dml = `UPDATE ${t} SET ${Object.entries(body as object)
          .map(([k, v]) => `${k}=${lit(v)}`)
          .join(",")}${where}`;
      if (op === "delete") dml = `DELETE FROM ${t}${where}`;
      if (op === "insert" || op === "upsert") {
        const rows = (Array.isArray(body) ? body : [body]) as Array<Record<string, unknown>>;
        const cols = Object.keys(rows[0]!);
        dml = `INSERT INTO ${t} (${cols.join(",")}) VALUES ${rows.map((r) => `(${cols.map((c) => lit(r[c])).join(",")})`).join(",")}`;
        if (op === "upsert")
          dml += ` ON CONFLICT (${conflict}) DO UPDATE SET ${cols.map((c) => `${c}=EXCLUDED.${c}`).join(",")}`;
      }
      if (!returning) return { ...exec(dml), data: null };
      return exec(
        `WITH x AS (${dml} RETURNING *) SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]')::text FROM x`,
      );
    };
    const b: Record<string, unknown> = {
      select: () => ((returning = op !== "select"), b),
      eq: (c: string, v: unknown) => (w.push(`${c}=${lit(v)}`), b),
      in: (c: string, v: unknown[]) => (
        w.push(v.length ? `${c} IN (${v.map(lit).join(",")})` : "false"),
        b
      ),
      like: (c: string, v: string) => (w.push(`${c} LIKE ${lit(v)}`), b),
      order: (c: string) => (sort.push(c), b),
      range: (a: number, z: number) => ((page = ` LIMIT ${z - a + 1} OFFSET ${a}`), b),
      maybeSingle: async () => {
        const r = run();
        return { data: r.data?.[0] ?? null, error: r.error };
      },
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) =>
        Promise.resolve().then(run).then(ok, no),
    };
    for (const m of ["update", "insert", "delete", "upsert"])
      b[m] = (v?: unknown, o?: { onConflict?: string }) => (
        (op = m),
        (body = v),
        (conflict = o?.onConflict ?? ""),
        b
      );
    return b;
  };
  const rpc = async (fn: string, a: Record<string, unknown>) => {
    const args = Object.entries(a)
      .map(([k, v]) => `${k} => ${lit(v)}`)
      .join(", ");
    const r = exec(`SELECT jsonb_build_array(public.${fn}(${args}))::text`);
    return { data: r.data?.[0] ?? null, error: r.error };
  };
  return { from, rpc };
}

/**
 * Funções de acesso como estão em PRODUÇÃO (registradas em 20261226010000; `_may_inspect_user` vem da fotografia de
 * 25/12). O harness usa a definição anterior, sem a regra do prestador nem a do operador sem linha gravada.
 */
export function applyProductionAccessFunctions() {
  psql(
    `CREATE TABLE IF NOT EXISTS public.service_providers (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), member_user_id uuid);
     GRANT SELECT ON public.service_providers TO service_role; GRANT SELECT ON public.account_members, public.account_member_permissions TO service_role;
     CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claims', true)::jsonb $$;`,
  );
  const last = (sql: string, name: string) => {
    const m = [
      ...sql.matchAll(
        new RegExp(
          `CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?\\$function\\$[\\s\\S]*?\\$function\\$`,
          "g",
        ),
      ),
    ].pop();
    if (!m) throw new Error(`Função ${name} não encontrada.`);
    return `${m[0]};`;
  };
  const read = (...p: string[]) => readFileSync(join(process.cwd(), "supabase", ...p), "utf8");
  psql(
    last(
      read("tests", "db", "fixtures", "f10-isolamento.production-snapshot-2026-12-25.sql"),
      "_may_inspect_user",
    ),
  );
  const reg = read("migrations", "20261226010000_registra_funcoes_de_acesso_do_banco.sql");
  for (const n of ["member_can_see_property", "has_member_permission", "user_can_access_property"])
    psql(last(reg, n));
}

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error módulo .mjs de ferramenta, sem tipos
import { gerarReferencia } from "../../../tools/migrations/gerar-referencia-pg.mjs";
// @ts-expect-error módulo .mjs de ferramenta, sem tipos
import { buildRegistro4, VERSOES } from "../../../tools/migrations/registro-4-versoes.mjs";
import { MIGRATIONS_DIR, psql, startDb, stopDb } from "./harness";

/**
 * Registro curto e único das 4 versões de 25 e 26/12 aplicadas em produção sem registro (220000, 004500, 010000, 020000).
 * Contra Postgres real e efêmero: com os objetos certos registra as 4; qualquer divergência aborta sem registro parcial;
 * repetir não muda nada; versão já registrada com conteúdo diferente aborta; "statements" só guarda arquivo e SHA-256.
 */
const DIR = MIGRATIONS_DIR;
const REF = JSON.parse(readFileSync(join(process.cwd(), "tools/migrations/registro-4-referencia-pg17.json"), "utf8"));
const SQL: string = buildRegistro4(DIR, REF);
const VERS: string[] = VERSOES.map(([v]: [string]) => v);
const mig = (base: string) => readFileSync(join(DIR, `${base}.sql`), "utf8");

const SEED = `
CREATE TABLE IF NOT EXISTS public.admin_invites (id uuid PRIMARY KEY, email text, status text);
CREATE TABLE IF NOT EXISTS public.account_member_invites (id uuid PRIMARY KEY, owner_id uuid, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS public.account_user_activities (id uuid PRIMARY KEY, ip text, user_agent text, action text);
CREATE TABLE IF NOT EXISTS public.sigma_city_packs (id uuid PRIMARY KEY, city_label text, notes text);
CREATE TABLE IF NOT EXISTS public.property_reservations (id uuid PRIMARY KEY);
CREATE TABLE IF NOT EXISTS public.property_playbook_entries (id uuid PRIMARY KEY, field_key text, value text);
CREATE TABLE IF NOT EXISTS public.ai_alerts (id uuid PRIMARY KEY, type text, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS public.guest_arrival_status (id uuid PRIMARY KEY);
CREATE TABLE IF NOT EXISTS public.host_integration_credentials (id uuid PRIMARY KEY, provider text);
ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS lock_code text, ADD COLUMN IF NOT EXISTS gate_code text, ADD COLUMN IF NOT EXISTS pin_code text,
  ADD COLUMN IF NOT EXISTS wifi_password text, ADD COLUMN IF NOT EXISTS access_codes_pin text,
  ADD COLUMN IF NOT EXISTS owner_contact_id uuid;
ALTER TABLE public.admin_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can view invites" ON public.admin_invites FOR SELECT TO authenticated USING (true);
GRANT SELECT ON public.account_user_activities TO anon, authenticated, service_role;
GRANT SELECT ON public.sigma_city_packs TO authenticated, service_role;
CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE supabase_migrations.schema_migrations (version text PRIMARY KEY, statements text[], name text, created_by text, idempotency_key text UNIQUE, rollback text[]);
`;

const hist = () => psql("select version || '|' || name || '|' || array_to_string(statements, ' ; ') from supabase_migrations.schema_migrations order by version").trim();
const roda = (sql = SQL): { status: number; stderr: string } => {
  try {
    psql(sql);
    return { status: 0, stderr: "" };
  } catch (e) {
    return { status: 1, stderr: String((e as Error).message) };
  }
};
// Banco novo a cada teste: um estado quebrado nunca vaza para o seguinte.
const restaura = () => {
  stopDb();
  startDb(SEED);
  for (const [, base] of VERSOES) psql(mig(base));
};

beforeEach(restaura);
afterAll(stopDb);

describe("registro curto das 4 versões de 25 e 26/12", () => {
  it("a referência de definições bate com a gerada agora num Postgres de teste (nada vem do texto do arquivo)", () => {
    const agora = gerarReferencia({ pgBin: process.env.PG_BIN ?? "/usr/lib/postgresql/16/bin" });
    const sem = (r: any) => ({ gatilhos: r.gatilhos, constraints: r.constraints, regras: r.regras });
    expect(sem(agora)).toEqual(sem(REF));
  });

  it("registra as 4 versões com statements = arquivo e SHA-256, sem SQL executável", () => {
    const r = roda();
    expect(r.status).toBe(0);
    const linhas = hist().split("\n");
    expect(linhas).toHaveLength(4);
    for (const l of linhas) {
      const [v, , st] = l.split("|");
      expect(VERS).toContain(v);
      expect(st).toMatch(/^supabase\/migrations\/\d{14}_[a-z0-9_]+\.sql ; sha256:[0-9a-f]{64}$/);
    }
  });

  it("rodar de novo não muda nada", () => {
    expect(roda().status).toBe(0);
    const antes = hist();
    const r = roda();
    expect(r.status).toBe(0);
    expect(hist()).toBe(antes);
  });

  it("versão já registrada com name ou statements diferentes aborta sem alterar nada", () => {
    psql(`INSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('${VERS[0]}', 'outro', ARRAY['x'])`);
    const r = roda();
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/conteúdo diferente/);
    expect(hist().split("\n")).toHaveLength(1);
  });

  const divergencias: Array<[string, string, RegExp]> = [
    ["gatilho desabilitado", "ALTER TABLE public.guest_arrival_status DISABLE TRIGGER trg_guard_checkin_direct_write", /gatilho/],
    ["gatilho ausente", "DROP TRIGGER trg_guard_btg_credentials_direct_write ON public.host_integration_credentials", /gatilho/],
    ["constraint ausente", "ALTER TABLE public.properties DROP CONSTRAINT properties_pin_code_not_mask", /restrição/],
    ["regra de acesso diferente", `DROP POLICY "Admins can view pending invites" ON public.admin_invites; CREATE POLICY "Admins can view pending invites" ON public.admin_invites FOR SELECT TO authenticated USING (true)`, /regra de acesso/],
    ["regra antiga de convites ainda existe", `CREATE POLICY "Admins can view invites" ON public.admin_invites FOR SELECT TO authenticated USING (true)`, /regra antiga/],
    ["coluna protegida visível", "GRANT SELECT (ip) ON public.account_user_activities TO authenticated", /coluna protegida/],
    ["leitura legítima perdida", "REVOKE SELECT (city_label) ON public.sigma_city_packs FROM authenticated", /leitura legítima/],
    ["corpo da função diferente", "CREATE OR REPLACE FUNCTION public.guard_checkin_direct_write() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public', 'pg_temp' AS $$ BEGIN RETURN NEW; END $$", /função guard_checkin_direct_write/],
    ["função com SECURITY DEFINER trocado", "ALTER FUNCTION public.guard_btg_credentials_direct_write() SECURITY DEFINER", /função guard_btg_credentials_direct_write/],
    ["função com volatilidade trocada", "ALTER FUNCTION public.is_placeholder_credential(text) VOLATILE", /função is_placeholder_credential/],
    ["função com search_path trocado", "ALTER FUNCTION public.guard_ai_alert_identity() SET search_path TO 'public'", /função guard_ai_alert_identity/],
    ["função ausente", "DROP TRIGGER trg_guard_ai_alerts_update ON public.ai_alerts; DROP FUNCTION public.guard_ai_alert_identity()", /função guard_ai_alert_identity|gatilho/],
  ];
  for (const [nome, quebra, msg] of divergencias) {
    it(`aborta sem registro parcial: ${nome}`, () => {
      psql(quebra);
      const r = roda();
      expect(r.status).not.toBe(0);
      expect(r.stderr).toMatch(/REGISTRO: não confere/);
      expect(r.stderr).toMatch(msg);
      expect(hist()).toBe("");
    });
  }

  it("tabela de histórico ausente aborta", () => {
    psql("ALTER TABLE supabase_migrations.schema_migrations RENAME TO schema_migrations_x");
    try {
      const r = roda();
      expect(r.status).not.toBe(0);
      expect(r.stderr).toMatch(/histórico ausente/);
    } finally {
      psql("ALTER TABLE supabase_migrations.schema_migrations_x RENAME TO schema_migrations");
    }
  });

  it("os objetos continuam intactos depois de registrar", () => {
    const antes = psql("select md5(string_agg(prosrc, '' order by proname)) from pg_proc where pronamespace = 'public'::regnamespace");
    expect(roda().status).toBe(0);
    expect(psql("select md5(string_agg(prosrc, '' order by proname)) from pg_proc where pronamespace = 'public'::regnamespace")).toBe(antes);
    expect(hist().split("\n")).toHaveLength(4);
  });
});

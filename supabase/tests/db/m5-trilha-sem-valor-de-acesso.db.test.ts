import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { P } from "@/lib/__tests__/support/h1-profiles";
// @ts-expect-error módulo .mjs sem tipos
import { buildPackage } from "../../../tools/migrations/pacote-aplicacao.mjs";
import { as, psql, startDb, stopDb } from "./harness";

/**
 * M5: a trilha não guarda valor de campo de acesso. A função de partida é a da migration de 28/06, cujo corpo tem o mesmo
 * md5 lido em produção em 25/12/2026. Todos os valores são fictícios.
 */
const FILE = join(
  process.cwd(),
  "supabase/migrations/20261225200000_m5_trilha_sem_valor_de_acesso.sql",
);
const ORIGINAL = readFileSync(
  join(
    process.cwd(),
    "supabase/migrations/20260628152257_088117b7-d00b-47d0-abb1-a559757674a3.sql",
  ),
  "utf8",
).match(
  /CREATE OR REPLACE FUNCTION public\.log_table_change\(\)[\s\S]*?AS (\$\w*\$)[\s\S]*?\1/,
)![0];

const MD5 = `SELECT md5(prosrc)||'|'||prosecdef||'|'||coalesce(proacl::text,'-') FROM pg_proc WHERE oid = 'public.log_table_change()'::regprocedure`;
const user = { kind: "user", uid: P.OWNER_A } as const;
const WRITE = `INSERT INTO public.cadastro (id, name, lock_code, wifi_password, checkout_instructions) VALUES (1, 'Casa', 'FICT-1', '', 'Feche a porta');
UPDATE public.cadastro SET lock_code = 'FICT-2';
DELETE FROM public.cadastro;`;
const attempt = (sql: string): string => {
  try {
    psql(sql);
    return "";
  } catch (e) {
    return (e as Error).message;
  }
};
const trail = (): Array<{ action: string; metadata: Record<string, unknown>; user_id: string }> => {
  const r = as(
    user,
    `${WRITE} RESET ROLE; SELECT json_agg(json_build_object('action', action, 'metadata', metadata, 'user_id', user_id) ORDER BY n) FROM public.audit_logs`,
  );
  if (!r.ok) throw new Error(r.error);
  return JSON.parse(r.out);
};

beforeAll(() => {
  startDb(`INSERT INTO auth.users (id) VALUES ('${P.OWNER_A}');
    ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS email text;
    CREATE SCHEMA supabase_migrations;
    CREATE TABLE supabase_migrations.schema_migrations (version text PRIMARY KEY, statements text[], name text, created_by text, idempotency_key text UNIQUE, rollback text[]);
    CREATE TABLE public.audit_logs (n serial, user_id uuid, user_email text, action text, entity_type text, entity_id text, metadata jsonb);
    CREATE TABLE public.cadastro (id int, name text, lock_code text, wifi_password text, checkout_instructions text);
    GRANT ALL ON public.cadastro TO authenticated, service_role;
    ${ORIGINAL};
    REVOKE ALL ON FUNCTION public.log_table_change() FROM PUBLIC;
    CREATE TRIGGER audit_cadastro AFTER INSERT OR UPDATE OR DELETE ON public.cadastro FOR EACH ROW EXECUTE FUNCTION public.log_table_change();`);
}, 120_000);
afterAll(() => stopDb());

describe("M5 · trilha sem valor de campo de acesso", () => {
  it("função diferente da conferida: aborta sem mudar nada", () => {
    psql(
      ORIGINAL.replace("meta jsonb := '{}'::jsonb;", "meta jsonb := '{}'::jsonb; -- outra versão") +
        ";",
    );
    const before = psql(MD5);
    expect(attempt(buildPackage(FILE).sql)).toMatch(/difere da versão conferida/);
    expect(psql(MD5)).toBe(before);
    expect(psql("SELECT to_regprocedure('public.audit_without_secrets(jsonb)') IS NULL")).toBe("t");
    expect(psql("SELECT count(*) FROM supabase_migrations.schema_migrations")).toBe("0");
    psql(ORIGINAL + ";");
  });

  it("aplica: autor, registro e nomes dos campos ficam; o valor de acesso não", () => {
    expect(JSON.stringify(trail())).toContain("FICT-1");
    const acl = psql(MD5).split("|").slice(1);
    expect(attempt(buildPackage(FILE).sql)).toBe("");
    expect(psql(MD5).split("|").slice(1)).toEqual(acl);

    const rows = trail();
    expect(rows.map((r) => r.action)).toEqual([
      "cadastro.create",
      "cadastro.update",
      "cadastro.delete",
    ]);
    expect(rows.every((r) => r.user_id === P.OWNER_A)).toBe(true);
    expect(rows[0]!.metadata.new).toEqual({
      id: 1,
      name: "Casa",
      lock_code: "***",
      wifi_password: "",
      checkout_instructions: "Feche a porta",
    });
    expect(rows[1]!.metadata).toEqual({ changed_keys: ["lock_code"] });
    expect(rows[2]!.metadata.old).toMatchObject({ name: "Casa", lock_code: "***" });
    expect(JSON.stringify(rows)).not.toContain("FICT");
  });

  it("o cadastro continua gravando o valor real", () => {
    const r = as(
      user,
      "INSERT INTO public.cadastro (id, lock_code) VALUES (2, 'FICT-3'); SELECT lock_code FROM public.cadastro",
    );
    expect(r).toEqual({ ok: true, out: "FICT-3" });
  });

  it("rodar de novo não muda nada e registra a versão uma vez só", () => {
    const before = psql(MD5);
    expect(attempt(buildPackage(FILE).sql)).toBe("");
    expect(attempt(readFileSync(FILE, "utf8"))).toBe("");
    expect(psql(MD5)).toBe(before);
    expect(psql("SELECT string_agg(version, ',') FROM supabase_migrations.schema_migrations")).toBe(
      "20261225200000",
    );
  });

  it("a função auxiliar não fica exposta a quem usa o sistema", () => {
    expect(as(user, `SELECT public.audit_without_secrets('{}'::jsonb)`)).toMatchObject({
      ok: false,
    });
  });
});

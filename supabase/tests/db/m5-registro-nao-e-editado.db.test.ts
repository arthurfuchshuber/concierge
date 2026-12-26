import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { P } from "@/lib/__tests__/support/h1-profiles";
// @ts-expect-error módulo .mjs sem tipos
import { buildPackage } from "../../../tools/migrations/pacote-aplicacao.mjs";
import { as, psql, startDb, stopDb } from "./harness";

/** M5: registro gravado não é editado; gravar, apagar e excluir um login continuam como hoje. Dados fictícios. */
const FILE = join(
  process.cwd(),
  "supabase/migrations/20261225233000_m5_registro_gravado_nao_e_editado.sql",
);
const service = { kind: "service_role" } as const;
const REFUSED = /não podem ser alterados/;
const attempt = (sql: string): string => {
  try {
    psql(sql);
    return "";
  } catch (e) {
    return (e as Error).message;
  }
};

beforeAll(() => {
  startDb(`INSERT INTO auth.users (id) VALUES ('${P.OWNER_A}'), ('${P.AGENT_EDIT}');
    CREATE SCHEMA supabase_migrations;
    CREATE TABLE supabase_migrations.schema_migrations (version text PRIMARY KEY, statements text[], name text, created_by text, idempotency_key text UNIQUE, rollback text[]);
    DROP TABLE IF EXISTS public.audit_logs, public.ai_system_events CASCADE;
    CREATE TABLE public.audit_logs (id serial PRIMARY KEY, user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL, action text, metadata jsonb DEFAULT '{}');
    CREATE TABLE public.ai_system_events (id serial PRIMARY KEY, tenant_id uuid, event_type text, metadata jsonb DEFAULT '{}');
    GRANT ALL ON public.audit_logs, public.ai_system_events TO service_role;
    GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO service_role;
    INSERT INTO public.audit_logs (user_id, action) VALUES ('${P.OWNER_A}', 'a'), ('${P.AGENT_EDIT}', 'b');
    INSERT INTO public.ai_system_events (tenant_id, event_type) VALUES ('${P.OWNER_A}', 'e');`);
}, 120_000);
afterAll(() => stopDb());

describe("M5 · registro gravado não é editado", () => {
  it("antes da mudança a edição passa; o pacote aplica e registra", () => {
    expect(as(service, "UPDATE public.audit_logs SET action = 'x'").ok).toBe(true);
    expect(attempt(buildPackage(FILE).sql)).toBe("");
    expect(attempt(buildPackage(FILE).sql)).toBe("");
    expect(psql("SELECT string_agg(version, ',') FROM supabase_migrations.schema_migrations")).toBe(
      "20261225233000",
    );
  });

  it("servidor não edita nenhuma das duas, nem ligando a chave de manutenção", () => {
    for (const sql of [
      "UPDATE public.audit_logs SET action = 'x'",
      "UPDATE public.audit_logs SET user_id = NULL",
      "UPDATE public.ai_system_events SET event_type = 'x'",
      "SET LOCAL app.audit_maintenance = 'on'; UPDATE public.audit_logs SET action = 'x'",
    ]) {
      const r = as(service, sql);
      expect(r.ok, sql).toBe(false);
      if (!r.ok) expect(r.error).toMatch(REFUSED);
    }
  });

  it("gravar e apagar continuam: registro novo, limpeza diária e exclusão total do cliente", () => {
    expect(
      as(
        service,
        "INSERT INTO public.audit_logs (action) VALUES ('novo'); SELECT count(*) FROM public.audit_logs",
      ),
    ).toEqual({ ok: true, out: "3" });
    expect(
      as(
        service,
        `DELETE FROM public.audit_logs WHERE user_id = '${P.OWNER_A}'; SELECT count(*) FROM public.audit_logs`,
      ),
    ).toEqual({ ok: true, out: "1" });
    expect(
      as(
        service,
        "DELETE FROM public.ai_system_events; SELECT count(*) FROM public.ai_system_events",
      ),
    ).toEqual({ ok: true, out: "0" });
  });

  it("excluir um login continua: o registro fica e só perde o autor", () => {
    expect(
      psql(`BEGIN; DELETE FROM auth.users WHERE id = '${P.AGENT_EDIT}';
        SELECT string_agg(action || ':' || coalesce(user_id::text, 'sem autor'), ',' ORDER BY id) FROM public.audit_logs; ROLLBACK;`),
    ).toBe(`a:${P.OWNER_A},b:sem autor`);
  });

  it("manutenção no editor SQL: recusada sem a chave, aceita com ela", () => {
    expect(attempt("UPDATE public.audit_logs SET action = 'x'")).toMatch(REFUSED);
    expect(
      attempt(
        "BEGIN; SET LOCAL app.audit_maintenance = 'on'; UPDATE public.audit_logs SET action = 'x'; ROLLBACK;",
      ),
    ).toBe("");
  });
});

import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { P } from "@/lib/__tests__/support/h1-profiles";
// @ts-expect-error módulo .mjs sem tipos
import { buildPackage } from "../../../tools/migrations/pacote-aplicacao.mjs";
import { as, psql, startDb, stopDb } from "./harness";

/**
 * M5: titular, co-titular ativo e administrador leem a trilha de ações; os demais membros, não. A regra de partida e
 * as de account_members são as lidas em produção em 26/12/2026. Dados fictícios.
 */
const FILE = join(
  process.cwd(),
  "supabase/migrations/20261226003000_m5_leitura_da_trilha_de_acoes.sql",
);
const COOWNER = "a0000000-0000-4000-8000-0000000000c1";
const COOWNER_INACTIVE = "a0000000-0000-4000-8000-0000000000c2";
const uids = [P.OWNER_A, P.OWNER_B, P.SAAS_ADMIN, P.AGENT_EDIT, P.OUTSIDER];

const reads = (uid: string): string => {
  const r = as(
    { kind: "user", uid },
    "SELECT coalesce(string_agg(event_type, ',' ORDER BY id), '-') FROM public.ai_system_events",
  );
  if (!r.ok) throw new Error(r.error);
  return r.out;
};
const attempt = (sql: string): string => {
  try {
    psql(sql);
    return "";
  } catch (e) {
    return (e as Error).message;
  }
};
const policy = () =>
  psql(
    "SELECT string_agg(policyname || cmd || qual, ';') FROM pg_policies WHERE tablename = 'ai_system_events'",
  );

beforeAll(() => {
  startDb(`INSERT INTO auth.users (id) VALUES ${[...uids, COOWNER, COOWNER_INACTIVE].map((u) => `('${u}')`).join(",")};
    CREATE SCHEMA supabase_migrations;
    CREATE TABLE supabase_migrations.schema_migrations (version text PRIMARY KEY, statements text[], name text, created_by text, idempotency_key text UNIQUE, rollback text[]);
    INSERT INTO public.user_roles (user_id, role) VALUES ('${P.SAAS_ADMIN}', 'admin');
    INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES
      ('${P.OWNER_A}', '${P.AGENT_EDIT}', 'active', 'agent', true),
      ('${P.OWNER_A}', '${COOWNER}', 'active', 'owner', true),
      ('${P.OWNER_A}', '${COOWNER_INACTIVE}', 'inactive', 'owner', true);
    ALTER TABLE public.account_members ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "Members can view their memberships" ON public.account_members FOR SELECT TO authenticated USING (member_user_id = auth.uid() OR owner_id = auth.uid());
    DROP TABLE IF EXISTS public.ai_system_events CASCADE;
    CREATE TABLE public.ai_system_events (id serial PRIMARY KEY, tenant_id uuid, event_type text);
    ALTER TABLE public.ai_system_events ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "Tenant reads own system events" ON public.ai_system_events FOR SELECT TO authenticated
      USING (has_role(auth.uid(), 'admin'::app_role) OR tenant_id = auth.uid() OR (tenant_id IS NOT NULL AND is_account_member(auth.uid(), tenant_id)));
    GRANT ALL ON public.account_members, public.ai_system_events TO authenticated, service_role;
    GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO service_role;
    INSERT INTO public.ai_system_events (tenant_id, event_type) VALUES ('${P.OWNER_A}', 'a'), ('${P.OWNER_B}', 'b'), (NULL, 'sistema');`);
}, 120_000);
afterAll(() => stopDb());

describe("M5 · leitura da trilha de ações", () => {
  it("antes: o operador ativo lê", () => {
    expect(reads(P.AGENT_EDIT)).toBe("a");
  });

  it("se existir outra regra de leitura, o pacote para sem mudar nada", () => {
    psql(
      "CREATE POLICY extra ON public.ai_system_events FOR SELECT TO authenticated USING (false)",
    );
    const before = policy();
    expect(attempt(buildPackage(FILE).sql)).toMatch(/não são as esperadas/);
    expect(policy()).toBe(before);
    psql("DROP POLICY extra ON public.ai_system_events");
  });

  it("com a tabela em uso por 5 segundos, espera, aplica e registra uma vez só, mesmo rodado de novo", () => {
    psql(`CREATE EXTENSION IF NOT EXISTS dblink;
      SELECT dblink_connect('uso', 'host=' || split_part(current_setting('unix_socket_directories'), ',', 1) || ' port=' || current_setting('port') || ' user=postgres dbname=postgres');
      SELECT dblink_send_query('uso', 'SELECT count(*), pg_sleep(5) FROM public.ai_system_events');
      SELECT pg_sleep(0.5);
      ${buildPackage(FILE).sql}`);
    expect(attempt(buildPackage(FILE).sql)).toBe("");
    expect(psql("SELECT string_agg(version, ',') FROM supabase_migrations.schema_migrations")).toBe(
      "20261226003000",
    );
  });

  it("continuam lendo: titular e co-titular ativo (só a própria conta) e administrador (tudo)", () => {
    expect(reads(P.OWNER_A)).toBe("a");
    expect(reads(COOWNER)).toBe("a");
    expect(reads(P.OWNER_B)).toBe("b");
    expect(reads(P.SAAS_ADMIN)).toBe("a,b,sistema");
  });

  it("deixam de ler: operador, co-titular inativo e quem não é da conta", () => {
    for (const uid of [P.AGENT_EDIT, COOWNER_INACTIVE, P.OUTSIDER]) expect(reads(uid)).toBe("-");
  });

  it("o servidor continua gravando e lendo tudo", () => {
    expect(
      as(
        { kind: "service_role" },
        "INSERT INTO public.ai_system_events (event_type) VALUES ('novo'); SELECT count(*) FROM public.ai_system_events",
      ),
    ).toEqual({ ok: true, out: "4" });
  });
});

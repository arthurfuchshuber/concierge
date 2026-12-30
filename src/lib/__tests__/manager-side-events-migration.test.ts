import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Roda a migration REAL num PostgreSQL local (PGlite): sem nuvem, sem rede, sem dado de produção.
// As funções de permissão do banco (`is_account_member`, `can_write_owner_finance`) viram stubs controlados por
// `test.*`, porque o que se testa aqui é a tabela nova, o gatilho e as políticas desta migration.
const OWNER = "00000000-0000-0000-0000-00000000000a";
const OTHER = "00000000-0000-0000-0000-00000000000b";
const ACC = "00000000-0000-0000-0000-0000000000c1";
const ACC_OTHER = "00000000-0000-0000-0000-0000000000c2";
const MIGRATION = "supabase/migrations/20261219150000_manager_side_events.sql";
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    CREATE FUNCTION public.is_account_member(_u uuid, _o uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT current_setting('test.member', true) = 'yes' $$;
    CREATE FUNCTION public.can_write_owner_finance(_o uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT _o = auth.uid() OR current_setting('test.finance', true) = 'yes' $$;
    CREATE TABLE public.airbnb_accounts (id uuid PRIMARY KEY, owner_id uuid NOT NULL, channex_channel_id text, title text);
    CREATE PUBLICATION supabase_realtime;
    GRANT USAGE ON SCHEMA public, auth TO authenticated, anon, service_role;
    GRANT SELECT ON public.airbnb_accounts TO authenticated;
    INSERT INTO public.airbnb_accounts VALUES ('${ACC}', '${OWNER}', 'ch1', 'Clayton'), ('${ACC_OTHER}', '${OTHER}', 'ch2', 'Outra conta');
  `);
  const sql = readFileSync(MIGRATION, "utf8");
  await db.exec(sql);
  await db.exec(sql); // idempotente
});
afterAll(async () => {
  await db?.close();
});
beforeEach(async () => {
  await db.exec(
    `RESET ROLE; SET test.uid = '${OWNER}'; SET test.member = 'no'; SET test.finance = 'no'; SET ROLE authenticated;`,
  );
});

const insert = (over: Partial<Record<string, string>> = {}) => {
  const v = { account: OWNER, acc: ACC, side: "cohost", actor: OWNER, ...over };
  return db.exec(
    `INSERT INTO public.manager_side_events (account_owner_id, airbnb_account_id, side, deduced_side, action, actor_id)
     VALUES ('${v.account}', '${v.acc}', '${v.side}', 'cohost', 'confirmou', '${v.actor}')`,
  );
};

describe("manager_side_events (migration real em PostgreSQL local)", () => {
  it("SUCESSO: o titular confirma o lado e lê o histórico", async () => {
    await insert();
    const r = await db.query<{ n: number }>(
      "SELECT count(*)::int n FROM public.manager_side_events",
    );
    expect(r.rows[0]?.n).toBeGreaterThan(0);
  });
  it("SUCESSO: membro com permissão do financeiro confirma na conta do titular", async () => {
    await db.exec(`SET test.uid = '${OTHER}'; SET test.finance = 'yes';`);
    await expect(insert({ actor: OTHER })).resolves.toBeDefined();
  });
  it("NEGATIVA: quem não tem permissão do financeiro não grava", async () => {
    await db.exec(`SET test.uid = '${OTHER}';`);
    await expect(insert({ actor: OTHER })).rejects.toThrow();
  });
  it("NEGATIVA: não grava em nome de outra pessoa", async () => {
    await expect(insert({ actor: OTHER })).rejects.toThrow();
  });
  it("NEGATIVA: perfil do Airbnb de outra conta é recusado", async () => {
    await expect(insert({ acc: ACC_OTHER })).rejects.toThrow(/não pertence/);
  });
  it("NEGATIVA: lado inválido é recusado", async () => {
    await expect(insert({ side: "dono" })).rejects.toThrow();
  });
  it("NEGATIVA: histórico não é editado nem apagado, nem pelo service_role", async () => {
    await insert();
    await expect(db.exec("UPDATE public.manager_side_events SET side = 'host'")).rejects.toThrow();
    await expect(db.exec("DELETE FROM public.manager_side_events")).rejects.toThrow();
    await db.exec("RESET ROLE; SET ROLE service_role;");
    await expect(db.exec("UPDATE public.manager_side_events SET side = 'host'")).rejects.toThrow(
      /só de acréscimo/,
    );
    await expect(db.exec("DELETE FROM public.manager_side_events")).rejects.toThrow(
      /só de acréscimo/,
    );
    await expect(db.exec("TRUNCATE public.manager_side_events")).rejects.toThrow(/só de acréscimo/);
  });
  it("NEGATIVA: anon não lê nem grava", async () => {
    await db.exec("RESET ROLE; SET ROLE anon;");
    await expect(db.query("SELECT 1 FROM public.manager_side_events")).rejects.toThrow();
  });
  it("NEGATIVA: pessoa de fora da conta não lê o histórico", async () => {
    await insert();
    await db.exec(`SET test.uid = '${OTHER}';`);
    const r = await db.query<{ n: number }>(
      "SELECT count(*)::int n FROM public.manager_side_events",
    );
    expect(r.rows[0]?.n).toBe(0);
  });
  it("tabela entra na publicação do tempo real", async () => {
    await db.exec("RESET ROLE");
    const r = await db.query<{ n: number }>(
      "SELECT count(*)::int n FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'manager_side_events'",
    );
    expect(r.rows[0]?.n).toBe(1);
  });
});

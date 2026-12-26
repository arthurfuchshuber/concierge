import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, MIGRATIONS_DIR, psql, startDb, stopDb } from "./harness";

/** 26/12/2026: a linha do BTG só é gravada pelo servidor; as outras integrações seguem gravadas pelo painel. */
const MIGRATION = readFileSync(
  join(MIGRATIONS_DIR, "20261226020000_registra_trava_da_conexao_btg.sql"),
  "utf8",
);
const OWNER = "11111111-1111-1111-1111-111111111111";
const NEW_OWNER = "22222222-2222-2222-2222-222222222222";
const user = (uid: string) => ({ kind: "user" as const, uid });
const server = { kind: "service_role" as const };

// Colunas, permissões e política como em produção (conferidas por leitura em 26/12/2026).
const SETUP = `
DROP TABLE IF EXISTS public.host_integration_credentials CASCADE;
CREATE TABLE public.host_integration_credentials (
  owner_id uuid NOT NULL, provider text NOT NULL, environment text NOT NULL DEFAULT 'production',
  api_token_encrypted text, status text NOT NULL DEFAULT 'active', last_verified_at timestamptz, last_error text,
  last_sync_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  webhook_secret text, webhook_last_event_at timestamptz, PRIMARY KEY (owner_id, provider));
GRANT INSERT, UPDATE, DELETE ON public.host_integration_credentials TO authenticated;
GRANT SELECT (owner_id, provider, environment, status, last_verified_at, last_error, last_sync_at, created_at,
  updated_at, webhook_last_event_at) ON public.host_integration_credentials TO authenticated;
GRANT ALL ON public.host_integration_credentials TO service_role;
ALTER TABLE public.host_integration_credentials ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner manages own integration credentials" ON public.host_integration_credentials
  FOR ALL TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());
INSERT INTO public.host_integration_credentials (owner_id, provider) VALUES
  ('${OWNER}', 'btg'), ('${OWNER}', 'clicksign'), ('${OWNER}', 'asaas');
`;
const save = (owner: string, provider: string) =>
  `insert into public.host_integration_credentials (owner_id, provider, status, last_verified_at)
   values ('${owner}', '${provider}', 'active', now())
   on conflict (owner_id, provider) do update set
     status = excluded.status, last_verified_at = excluded.last_verified_at`;
const change = (provider: string, set: string) =>
  `with u as (update public.host_integration_credentials set ${set}
     where owner_id = '${OWNER}' and provider = '${provider}' returning 1) select count(*) from u`;
const denied = (r: ReturnType<typeof as>) => {
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.error).toMatch(/fluxo de autorização/);
};

beforeAll(() => {
  startDb("");
  psql(SETUP);
  // Sem a trava, a gravação direta passa: é o que ela fecha.
  expect(as(user(OWNER), change("btg", "last_verified_at = now()"))).toMatchObject({ ok: true });
  psql(MIGRATION);
  psql(MIGRATION); // rodar de novo não dá erro
});
afterAll(stopDb);

describe("conexão com o BTG", () => {
  it("o servidor cria, renova e altera a conexão", () => {
    for (const sql of [
      save(NEW_OWNER, "btg"),
      save(OWNER, "btg"),
      change("btg", "status = 'expired'"),
    ])
      expect(as(server, sql)).toMatchObject({ ok: true });
  });

  it("usuário logado não cria, não altera e não transforma outra linha em BTG (nem o contrário)", () => {
    denied(as(user(NEW_OWNER), save(NEW_OWNER, "btg")));
    denied(as(user(OWNER), save(OWNER, "btg")));
    denied(as(user(OWNER), change("btg", "last_verified_at = now()")));
    denied(as(user(OWNER), change("btg", "provider = 'outro'")));
    denied(as(user(OWNER), change("clicksign", "provider = 'btg'")));
  });

  it("ClickSign e Asaas continuam gravados pelo painel, ao conectar e ao atualizar", () => {
    for (const provider of ["clicksign", "asaas"]) {
      expect(as(user(NEW_OWNER), save(NEW_OWNER, provider))).toMatchObject({ ok: true });
      expect(as(user(OWNER), save(OWNER, provider))).toMatchObject({ ok: true });
      expect(as(user(OWNER), change(provider, "status = 'error'"))).toMatchObject({ ok: true });
    }
  });

  it("o titular continua lendo e removendo a própria conexão", () => {
    expect(
      as(
        user(OWNER),
        "select status from public.host_integration_credentials where provider = 'btg'",
      ),
    ).toMatchObject({ ok: true });
    expect(
      as(user(OWNER), "delete from public.host_integration_credentials where provider = 'btg'"),
    ).toMatchObject({ ok: true });
  });
});

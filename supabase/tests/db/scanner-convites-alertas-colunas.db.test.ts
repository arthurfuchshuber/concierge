import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { affected, as, psql, startDb, stopDb } from "./harness";

/**
 * 25/12/2026: `20261225220000_protecoes_scanner_convites_alertas_colunas.sql` num Postgres real. Tabelas, permissões e
 * políticas iguais às lidas em produção no mesmo dia. Cada proteção é conferida nos dois lados: recusa e uso legítimo.
 */
const MIGRATION = readFileSync(join(process.cwd(), "supabase/migrations/20261225220000_protecoes_scanner_convites_alertas_colunas.sql"), "utf8");
const OWNER = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";
const owner = { kind: "user" as const, uid: OWNER };
const other = { kind: "user" as const, uid: OTHER };
const anon = { kind: "anon" as const };
const server = { kind: "service_role" as const };

const SETUP = `
CREATE TABLE public.account_user_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_owner_id uuid NOT NULL, summary text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), ip text, user_agent text);
CREATE TABLE public.sigma_city_packs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), city_key text NOT NULL, city_label text NOT NULL,
  is_published boolean NOT NULL DEFAULT true, notes text);
CREATE TABLE public.account_member_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, email text NOT NULL,
  status text NOT NULL DEFAULT 'pending', expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.ai_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid, kind text NOT NULL,
  status text NOT NULL DEFAULT 'open', created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.account_user_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sigma_city_packs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_member_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY a ON public.account_user_activities FOR SELECT TO authenticated USING (account_owner_id = auth.uid());
CREATE POLICY b ON public.sigma_city_packs FOR SELECT TO anon, authenticated USING (is_published);
CREATE POLICY c ON public.account_member_invites FOR ALL TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());
CREATE POLICY d ON public.ai_alerts FOR SELECT TO authenticated USING (tenant_id = auth.uid());
CREATE POLICY e ON public.ai_alerts FOR UPDATE TO authenticated USING (tenant_id = auth.uid()) WITH CHECK (tenant_id = auth.uid());
GRANT ALL ON public.account_user_activities, public.account_member_invites, public.ai_alerts TO anon, authenticated, service_role;
GRANT ALL ON public.sigma_city_packs TO authenticated, service_role;
GRANT SELECT (id, city_key, city_label, is_published) ON public.sigma_city_packs TO anon;
ALTER ROLE service_role BYPASSRLS;
INSERT INTO public.account_user_activities (account_owner_id, summary, ip, user_agent) VALUES ('${OWNER}', 'Entrou', '203.0.113.7', 'nav');
INSERT INTO public.sigma_city_packs (city_key, city_label, notes) VALUES ('foz', 'Foz', 'interna');
INSERT INTO public.account_member_invites (owner_id, email) VALUES ('${OWNER}', 'x@exemplo.com');
INSERT INTO public.ai_alerts (tenant_id, kind) VALUES ('${OWNER}', 'delivery_failure');
`;

beforeAll(() => {
  startDb(SETUP);
  // Antes: as colunas estavam visíveis. É o que prova que o teste mede a mudança.
  expect(as(owner, "select ip from public.account_user_activities")).toEqual({ ok: true, out: "203.0.113.7" });
  expect(as(owner, "select notes from public.sigma_city_packs")).toEqual({ ok: true, out: "interna" });
  psql(MIGRATION);
  psql(MIGRATION); // rodar de novo não muda nada nem dá erro
});
afterAll(stopDb);

const denied = (r: ReturnType<typeof as>, pattern = /42501/) => {
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.error).toMatch(pattern);
};

describe("colunas protegidas", () => {
  it("endereço de internet e navegador: ninguém lê direto; a atividade continua visível só ao dono; o servidor lê tudo", () => {
    for (const who of [owner, other, anon]) for (const col of ["ip", "user_agent"]) denied(as(who, `select ${col} from public.account_user_activities`));
    expect(as(owner, "select summary from public.account_user_activities")).toEqual({ ok: true, out: "Entrou" });
    expect(as(other, "select count(*) from public.account_user_activities where summary is not null")).toEqual({ ok: true, out: "0" });
    expect(as(server, "select ip || user_agent from public.account_user_activities")).toEqual({ ok: true, out: "203.0.113.7nav" });
  });
  it("anotação interna da cidade: recusada; a página pública e o servidor seguem lendo", () => {
    for (const who of [owner, anon]) {
      denied(as(who, "select notes from public.sigma_city_packs"));
      expect(as(who, "select city_label from public.sigma_city_packs where is_published")).toEqual({ ok: true, out: "Foz" });
    }
    expect(as(server, "select notes from public.sigma_city_packs")).toEqual({ ok: true, out: "interna" });
  });
});

describe("convites de equipe", () => {
  it("data de criação não muda por escrita direta, nem para vazio", () => {
    denied(as(owner, "update public.account_member_invites set created_at = now() - interval '3 days'"), /não pode ser alterada/);
    denied(as(owner, "update public.account_member_invites set created_at = null"), /não pode ser alterada/);
  });
  it("convite novo com data inventada nasce com a data de agora", () => {
    const r = as(owner, `insert into public.account_member_invites (owner_id, email, created_at) values ('${OWNER}', 'y@exemplo.com', now() - interval '3 days') returning created_at = now()`);
    expect(r).toEqual({ ok: true, out: "t" });
  });
  it("convidar, reenviar e cancelar continuam", () => {
    expect(affected(owner, `insert into public.account_member_invites (owner_id, email) values ('${OWNER}', 'z@exemplo.com')`)).toBe(1);
    expect(affected(owner, "update public.account_member_invites set expires_at = now() + interval '7 days'")).toBe(1);
    expect(affected(owner, "update public.account_member_invites set status = 'revoked'")).toBe(1);
    expect(affected(server, "update public.account_member_invites set created_at = now() - interval '1 day'")).toBe(1);
  });
});

describe("alertas da IA", () => {
  it("tipo e data não mudam por escrita direta; reconhecer o alerta continua", () => {
    denied(as(owner, "update public.ai_alerts set kind = 'outro'"), /não podem ser alterados/);
    denied(as(owner, "update public.ai_alerts set created_at = null"), /não podem ser alterados/);
    expect(affected(owner, "update public.ai_alerts set status = 'resolved'")).toBe(1);
    expect(affected(other, "update public.ai_alerts set status = 'resolved'")).toBe(0);
    expect(affected(server, "update public.ai_alerts set kind = 'outro'")).toBe(1);
  });
});

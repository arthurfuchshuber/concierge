import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, psql, startDb, stopDb } from "./harness";

/**
 * Fase 49 (17/12/2026): `20261217200000_fase49_guarda_plano_membros_convites.sql`.
 * O titular sem assinatura não insere membro nem convite direto pela API do banco; o titular com assinatura, o
 * servidor (service_role) e o aceite do convite (uid do convidado) continuam funcionando.
 */
const MIGRATION = readFileSync(
  join(process.cwd(), "supabase/migrations/20261217200000_fase49_guarda_plano_membros_convites.sql"),
  "utf8",
);

const PAGANTE = "11111111-1111-1111-1111-111111111111";
const SEM_PLANO = "22222222-2222-2222-2222-222222222222";
const VENCIDO = "33333333-3333-3333-3333-333333333333";
const TESTE = "44444444-4444-4444-4444-444444444444";
const ATRASADO = "55555555-5555-5555-5555-555555555555";
const CANCELADO_VIGENTE = "66666666-6666-6666-6666-666666666666";
const CONVIDADO = "99999999-9999-9999-9999-999999999999";

const SETUP = `
CREATE TABLE public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  status text NOT NULL,
  environment text NOT NULL DEFAULT 'live',
  current_period_end timestamptz,
  trial_ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.account_member_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'agent',
  status text NOT NULL DEFAULT 'pending'
);
-- políticas iguais às de produção (17/12)
ALTER TABLE public.account_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_member_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners manage their members" ON public.account_members FOR ALL TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());
CREATE POLICY "Owners manage invites" ON public.account_member_invites FOR ALL TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());
GRANT ALL ON public.account_members, public.account_member_invites TO anon, authenticated, service_role;

INSERT INTO public.subscriptions (user_id, status, current_period_end) VALUES
  ('${PAGANTE}', 'active', now() + interval '20 days'),
  ('${VENCIDO}', 'active', now() - interval '1 day'),
  ('${ATRASADO}', 'past_due', now() + interval '5 days'),
  ('${CANCELADO_VIGENTE}', 'canceled', now() + interval '3 days');
INSERT INTO public.subscriptions (user_id, status, environment, trial_ends_at) VALUES
  ('${TESTE}', 'trialing', 'sandbox', now() + interval '2 days');

-- aceite de convite: SECURITY DEFINER, roda com o uid do convidado (como accept_my_account_invite)
CREATE FUNCTION public.aceite_teste(p_owner uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.account_members (owner_id, member_user_id, status) VALUES (p_owner, auth.uid(), 'active');
$$;
GRANT EXECUTE ON FUNCTION public.aceite_teste(uuid) TO authenticated;
`;

const convite = (owner: string) =>
  `INSERT INTO public.account_member_invites (owner_id, email) VALUES ('${owner}', 'x@exemplo.com')`;
const membro = (owner: string) =>
  `INSERT INTO public.account_members (owner_id, member_user_id) VALUES ('${owner}', '${CONVIDADO}')`;
const user = (uid: string) => ({ kind: "user" as const, uid });

let migrationError = "";
beforeAll(() => {
  startDb(SETUP);
  try {
    psql(MIGRATION);
  } catch (e) {
    migrationError = (e as Error).message;
  }
});
afterAll(() => stopDb());

describe("Fase 49 — guarda de plano em membros e convites", () => {
  it("a migration aplica sem erro e é idempotente", () => {
    expect(migrationError).toBe("");
    expect(() => psql(MIGRATION)).not.toThrow();
  });

  it("titular SEM assinatura: convite e membro direto são recusados (42501, mensagem da tela)", () => {
    for (const sql of [convite(SEM_PLANO), membro(SEM_PLANO)]) {
      const r = as(user(SEM_PLANO), sql);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error).toContain("42501");
        expect(r.error).toContain("Convidar atendentes requer uma assinatura ativa.");
      }
    }
  });

  it("titular com assinatura vencida também é recusado", () => {
    expect(as(user(VENCIDO), convite(VENCIDO)).ok).toBe(false);
  });

  it("titular com assinatura que a tela aceita continua convidando (ativa, atrasada, teste vigente, cancelada vigente)", () => {
    for (const owner of [PAGANTE, ATRASADO, TESTE, CANCELADO_VIGENTE]) {
      expect(as(user(owner), convite(owner)), owner).toEqual({ ok: true, out: "" });
      expect(as(user(owner), membro(owner)).ok, owner).toBe(true);
    }
  });

  it("servidor (service_role) não é afetado, com ou sem assinatura", () => {
    expect(as({ kind: "service_role" }, convite(SEM_PLANO)).ok).toBe(true);
    expect(as({ kind: "service_role" }, membro(SEM_PLANO)).ok).toBe(true);
  });

  it("superusuário/editor SQL (sem claims) não é afetado", () => {
    expect(() => psql(`BEGIN; ${convite(SEM_PLANO)}; ROLLBACK;`)).not.toThrow();
  });

  it("aceite do convite (função do banco com o uid do convidado) não é afetado", () => {
    expect(as(user(CONVIDADO), `SELECT public.aceite_teste('${SEM_PLANO}')`).ok).toBe(true);
  });

  it("a RLS continua valendo: ninguém insere em conta alheia", () => {
    const r = as(user(PAGANTE), convite(SEM_PLANO));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/row-level security/);
  });

  it("atualizações (aceitar, revogar) não passam pelo gatilho", () => {
    psql(`INSERT INTO public.account_member_invites (id, owner_id, email) VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '${SEM_PLANO}', 'y@exemplo.com')`);
    expect(
      as(user(SEM_PLANO), `UPDATE public.account_member_invites SET status = 'revoked' WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'`).ok,
    ).toBe(true);
  });
});

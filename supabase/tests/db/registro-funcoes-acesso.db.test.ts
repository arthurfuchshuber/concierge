import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MIGRATIONS_DIR, psql, startDb, stopDb } from "./harness";

/**
 * 26/12/2026: `20261226010000_registra_funcoes_de_acesso_do_banco.sql` só registra o que produção já tem.
 * Impressões digitais lidas em produção no mesmo dia: o banco novo tem que terminar com exatamente o mesmo conteúdo,
 * rodar de novo não pode mudar nada, e conteúdo desconhecido faz o comando parar.
 */
const MIGRATION = readFileSync(
  join(MIGRATIONS_DIR, "20261226010000_registra_funcoes_de_acesso_do_banco.sql"),
  "utf8",
);
const PRODUCTION: Record<string, string> = {
  is_placeholder_credential: "2e8016216a9ec3a9f42d8d2a43918d27",
  member_can_see_property: "bbf7bcf1338f7e8a30bd064d0d0c8864",
  has_member_permission: "8cac5192ea2a30dc84a615a548dc2448",
  user_can_access_property: "9a2c56066c0c96a277d0d4c24ce86a2b",
  accept_my_account_invite: "aa857af6925595c2a374e640bf998bae",
  accept_admin_invite_on_signup: "ec828ef1ad52497def089bd0331a20e6",
  guard_account_member_direct_write: "714af4bc0f1895f5171aa9339fd8a2c2",
  guard_account_invite_direct_write: "b71fe9ae7a9a77bab674e80068f26670",
  guard_property_activation: "3c750eb44839f39776eeda38476f1f72",
  guard_property_owner_contact_account: "7e9a78aef48e8db326a19740f63e5f8d",
  guard_reservation_finance: "343882b4eea0928140765b6341d120b7",
  guard_user_activities_immutable: "6bf5d1540b6f76de7256d7702eee2be4",
};

const SETUP = `
CREATE TABLE IF NOT EXISTS public.admin_invites (id uuid PRIMARY KEY, email text, status text);
CREATE TABLE IF NOT EXISTS public.account_member_invites (id uuid PRIMARY KEY, owner_id uuid);
CREATE TABLE IF NOT EXISTS public.account_user_activities (id uuid PRIMARY KEY);
CREATE TABLE IF NOT EXISTS public.property_reservations (id uuid PRIMARY KEY);
CREATE TABLE IF NOT EXISTS public.property_playbook_entries (id uuid PRIMARY KEY, field_key text, value text);
ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS lock_code text, ADD COLUMN IF NOT EXISTS gate_code text, ADD COLUMN IF NOT EXISTS pin_code text,
  ADD COLUMN IF NOT EXISTS wifi_password text, ADD COLUMN IF NOT EXISTS access_codes_pin text,
  ADD COLUMN IF NOT EXISTS owner_contact_id uuid;
ALTER TABLE public.admin_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can view invites" ON public.admin_invites FOR SELECT TO authenticated USING (true);
`;

const fingerprints = () =>
  Object.fromEntries(
    psql(
      `select proname || ' ' || md5(prosrc) from pg_proc where pronamespace = 'public'::regnamespace and proname in (${Object.keys(
        PRODUCTION,
      )
        .map((n) => `'${n}'`)
        .join(",")})`,
    )
      .trim()
      .split("\n")
      .map((l) => l.trim().split(" ") as [string, string]),
  );
const objects = () =>
  psql(`select string_agg(o, '|' order by o) from (
    select pg_get_triggerdef(oid) o from pg_trigger where not tgisinternal
    union all select conname || pg_get_constraintdef(oid) from pg_constraint where conname like '%not_mask'
    union all select policyname || qual from pg_policies where tablename = 'admin_invites') x`).trim();

beforeAll(() => {
  startDb("");
  psql(SETUP);
  psql(MIGRATION);
});
afterAll(stopDb);

describe("registro das funções de acesso", () => {
  it("banco novo termina com o mesmo conteúdo de produção", () => {
    expect(fingerprints()).toEqual(PRODUCTION);
    const all = objects();
    for (const name of [
      "trg_guard_account_member_direct_write",
      "trg_guard_account_invite_direct_write",
      "trg_guard_property_activation",
      "trg_guard_property_owner_contact_account",
      "trg_guard_reservation_finance",
      "trg_guard_user_activities_immutable",
      "properties_lock_code_not_mask",
      "playbook_cred_entry_not_mask",
      "Admins can view pending invites",
    ])
      expect(all).toContain(name);
    expect(all).not.toContain("Admins can view invites");
  });

  it("rodar de novo não muda nada", () => {
    const before = objects();
    psql(MIGRATION);
    expect(fingerprints()).toEqual(PRODUCTION);
    expect(objects()).toBe(before);
  });

  it("conteúdo desconhecido: o comando para e nada é alterado", () => {
    psql(
      "create or replace function public.guard_property_activation() returns trigger language plpgsql as 'begin return new; end'",
    );
    psql("drop trigger trg_guard_reservation_finance on public.property_reservations");
    const before = [fingerprints(), objects()];
    expect(() => psql(MIGRATION)).toThrow(/difere da versão registrada/);
    expect([fingerprints(), objects()]).toEqual(before);
  });
});

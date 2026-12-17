import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { P } from "@/lib/__tests__/support/h1-profiles";
import { affected, as, psql, startDb, stopDb, type Actor } from "./harness";

/**
 * H2-R1 (17/12/2026) — ficha e imóvel de um lançamento/documento do financeiro pertencem à MESMA conta da linha,
 * garantido pelo banco (migration `20261217030000_h2_r1_vinculo_mesma_conta.sql`).
 *
 * O esqueleto (stub-schema.sql) não tem `property_owners` nem FKs; este arquivo recria, só aqui, a ficha e as FKs
 * SIMPLES que existem em produção (consulta só leitura de 17/12: mesmos nomes e ações de exclusão), aplica a
 * migration do repositório como superusuário (como o titular faz no editor SQL) e confere O1–O8 do H2-R1-DIAG.
 * Cada comando de usuário é o que o PostgREST executaria (papel `authenticated` + claims), sempre com ROLLBACK.
 */

const MIGRATION = readFileSync(
  join(process.cwd(), "supabase/migrations/20261217030000_h2_r1_vinculo_mesma_conta.sql"),
  "utf8",
);

const MANAGER = "a0000000-0000-4000-8000-000000000009"; // clients_manage em A
const MANAGER_B = "b0000000-0000-4000-8000-000000000009"; // clients_manage em B

const STAKE_A = "a0000000-0000-4000-8000-00000000057a";
const STAKE_A2 = "a0000000-0000-4000-8000-00000000057c";
const STAKE_B = "b0000000-0000-4000-8000-00000000057b";
const PROP_A = "a0000000-0000-4000-8000-0000000000a1";
const PROP_B = "b0000000-0000-4000-8000-0000000000b1";
const LEDGER_A = "a0000000-0000-4000-8000-00000000e001";
const LEDGER_B = "b0000000-0000-4000-8000-00000000e001";
const LOOSE_A = "a0000000-0000-4000-8000-00000000d001";
const BAD = "a0000000-0000-4000-8000-00000000e0ff";

/** Estado de produção ANTES da migration (FKs simples), recriado só neste banco efêmero. */
const PRE = `
CREATE TABLE public.property_owners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.property_owners TO authenticated;
GRANT ALL ON public.property_owners TO service_role;
GRANT ALL ON public.properties TO service_role;
ALTER TABLE public.owner_ledger_entries
  ADD CONSTRAINT owner_ledger_entries_account_owner_id_fkey FOREIGN KEY (account_owner_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD CONSTRAINT owner_ledger_entries_stakeholder_id_fkey FOREIGN KEY (stakeholder_id) REFERENCES public.property_owners(id) ON DELETE CASCADE,
  ADD CONSTRAINT owner_ledger_entries_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE SET NULL;
ALTER TABLE public.owner_loose_documents
  ADD CONSTRAINT owner_loose_documents_account_owner_id_fkey FOREIGN KEY (account_owner_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD CONSTRAINT owner_loose_documents_stakeholder_id_fkey FOREIGN KEY (stakeholder_id) REFERENCES public.property_owners(id) ON DELETE CASCADE;

INSERT INTO auth.users (id) VALUES ('${P.OWNER_A}'), ('${P.OWNER_B}'), ('${MANAGER}'), ('${MANAGER_B}');
INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES
  ('${P.OWNER_A}', '${MANAGER}', 'active', 'agent', true),
  ('${P.OWNER_B}', '${MANAGER_B}', 'active', 'agent', true);
INSERT INTO public.account_member_permissions (owner_id, member_user_id, permission, granted) VALUES
  ('${P.OWNER_A}', '${MANAGER}', 'clients_manage', true),
  ('${P.OWNER_B}', '${MANAGER_B}', 'clients_manage', true);
INSERT INTO public.property_owners (id, account_owner_id, name) VALUES
  ('${STAKE_A}', '${P.OWNER_A}', 'Ficha A'), ('${STAKE_A2}', '${P.OWNER_A}', 'Ficha A2'),
  ('${STAKE_B}', '${P.OWNER_B}', 'Ficha B');
INSERT INTO public.properties (id, owner_id) VALUES ('${PROP_A}', '${P.OWNER_A}'), ('${PROP_B}', '${P.OWNER_B}');
INSERT INTO public.owner_ledger_entries (id, account_owner_id, stakeholder_id, property_id, direction, description, amount, due_date) VALUES
  ('${LEDGER_A}', '${P.OWNER_A}', '${STAKE_A}', '${PROP_A}', 'payable', 'Limpeza', 120, '2026-12-01'),
  ('${LEDGER_B}', '${P.OWNER_B}', '${STAKE_B}', '${PROP_B}', 'receivable', 'Repasse', 900, '2026-12-01');
INSERT INTO public.owner_loose_documents (id, account_owner_id, stakeholder_id, name, storage_path) VALUES
  ('${LOOSE_A}', '${P.OWNER_A}', '${STAKE_A}', 'Contrato', '${P.OWNER_A}/${STAKE_A}/c0000000-0000-4000-8000-000000000001.pdf');
`;

const user = (uid: string): Actor => ({ kind: "user", uid });
const SERVICE: Actor = { kind: "service_role" };
const FK = /23503/;
const NEW_FKS = [
  "owner_ledger_entries_ficha_mesma_conta_fkey",
  "owner_ledger_entries_imovel_mesma_conta_fkey",
  "owner_loose_documents_ficha_mesma_conta_fkey",
  "property_owners_id_account_owner_id_key",
  "properties_id_owner_id_key",
];
/** Nome + definição efetiva de todas as constraints das 4 tabelas (prova de "nada mudou" compara as definições). */
const constraints = () =>
  psql(
    `SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint
      WHERE conrelid IN ('public.owner_ledger_entries'::regclass, 'public.owner_loose_documents'::regclass,
                         'public.property_owners'::regclass, 'public.properties'::regclass)
      ORDER BY conname`,
  ).split("\n");
const names = (list: string[]) => list.map((l) => l.split(" ")[0]);
const insLedger = (acc: string, stake: string, prop: string | null) =>
  `INSERT INTO public.owner_ledger_entries (account_owner_id, stakeholder_id, property_id, direction, description, amount, due_date)
   VALUES ('${acc}', '${stake}', ${prop ? `'${prop}'` : "NULL"}, 'payable', 'Material', 50, '2026-12-10')`;
const insDoc = (acc: string, stake: string) =>
  `INSERT INTO public.owner_loose_documents (account_owner_id, stakeholder_id, name, storage_path)
   VALUES ('${acc}', '${stake}', 'Doc', '${acc}/${stake}/c0000000-0000-4000-8000-000000000002.pdf')`;
const expectFk = (a: Actor, sql: string) => {
  const r = as(a, sql);
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.error).toMatch(FK);
};

beforeAll(() => startDb(PRE));
afterAll(() => stopDb());

describe("H2-R1 · antes da migration (caracterização do gap)", () => {
  it("gestor de A grava em A com ficha e imóvel de B (o gap do R1)", () => {
    expect(affected(user(MANAGER), insLedger(P.OWNER_A, STAKE_B, PROP_B))).toBe(1);
    expect(affected(user(MANAGER), insDoc(P.OWNER_A, STAKE_B))).toBe(1);
  });
});

describe("H2-R1 · O7 migration atômica, com pré-checagem e idempotente", () => {
  it("base com vínculo de outra conta: aborta sem aplicar nada e informa só contagens", () => {
    psql(`INSERT INTO public.owner_ledger_entries (id, account_owner_id, stakeholder_id, direction, description, amount, due_date)
          VALUES ('${BAD}', '${P.OWNER_A}', '${STAKE_B}', 'payable', 'x', 1, '2026-12-01')`);
    const before = constraints();
    expect(() => psql(MIGRATION)).toThrow(
      /H2-R1: vínculos de outra conta encontrados \(lançamento x ficha: 1, lançamento x imóvel: 0, documento x ficha: 0\)/,
    );
    expect(constraints()).toEqual(before);
    for (const c of NEW_FKS) expect(names(before)).not.toContain(c);
    expect(names(before)).toContain("owner_ledger_entries_stakeholder_id_fkey");
    psql(`DELETE FROM public.owner_ledger_entries WHERE id = '${BAD}'`);
  });
  it("constraint de mesmo nome com outra definição: aborta sem aplicar nada", () => {
    psql(
      `ALTER TABLE public.properties ADD CONSTRAINT properties_id_owner_id_key UNIQUE (owner_id, id)`,
    );
    const before = constraints();
    expect(() => psql(MIGRATION)).toThrow(
      /H2-R1: a constraint properties_id_owner_id_key já existe com outra definição \(UNIQUE \(owner_id, id\)\)/,
    );
    expect(constraints()).toEqual(before);
    psql(`ALTER TABLE public.properties DROP CONSTRAINT properties_id_owner_id_key`);
  });
  it("base consistente: aplica; reaplicar não muda nada", () => {
    psql(MIGRATION);
    const after = constraints();
    for (const c of NEW_FKS) expect(names(after)).toContain(c);
    for (const old of [
      "owner_ledger_entries_stakeholder_id_fkey",
      "owner_ledger_entries_property_id_fkey",
      "owner_loose_documents_stakeholder_id_fkey",
    ])
      expect(names(after)).not.toContain(old);
    psql(MIGRATION);
    expect(constraints()).toEqual(after);
    const defs = psql(
      `SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint
        WHERE conname LIKE '%mesma_conta_fkey' ORDER BY conname`,
    );
    expect(defs).toContain(
      "owner_ledger_entries_ficha_mesma_conta_fkey FOREIGN KEY (stakeholder_id, account_owner_id) REFERENCES property_owners(id, account_owner_id) ON DELETE CASCADE",
    );
    expect(defs).toContain(
      "owner_ledger_entries_imovel_mesma_conta_fkey FOREIGN KEY (property_id, account_owner_id) REFERENCES properties(id, owner_id) ON DELETE SET NULL (property_id)",
    );
    expect(defs).toContain(
      "owner_loose_documents_ficha_mesma_conta_fkey FOREIGN KEY (stakeholder_id, account_owner_id) REFERENCES property_owners(id, account_owner_id) ON DELETE CASCADE",
    );
  });
});

describe("H2-R1 · depois da migration", () => {
  it("O1 insert direto de gestor de A com ficha ou imóvel de B é recusado (23503)", () => {
    expectFk(user(MANAGER), insLedger(P.OWNER_A, STAKE_B, null));
    expectFk(user(MANAGER), insLedger(P.OWNER_A, STAKE_A, PROP_B));
    expectFk(user(MANAGER), insDoc(P.OWNER_A, STAKE_B));
  });
  it("O2 update direto trocando a ficha ou o imóvel para os de B é recusado (23503)", () => {
    expectFk(
      user(MANAGER),
      `UPDATE public.owner_ledger_entries SET stakeholder_id = '${STAKE_B}' WHERE id = '${LEDGER_A}'`,
    );
    expectFk(
      user(MANAGER),
      `UPDATE public.owner_ledger_entries SET property_id = '${PROP_B}' WHERE id = '${LEDGER_A}'`,
    );
    expectFk(
      user(MANAGER),
      `UPDATE public.owner_loose_documents SET stakeholder_id = '${STAKE_B}' WHERE id = '${LOOSE_A}'`,
    );
  });
  it("O3 gravações legítimas de A continuam passando (ficha e imóvel de A, imóvel nulo, troca de ficha dentro de A)", () => {
    expect(affected(user(MANAGER), insLedger(P.OWNER_A, STAKE_A, PROP_A))).toBe(1);
    expect(affected(user(MANAGER), insLedger(P.OWNER_A, STAKE_A, null))).toBe(1);
    expect(affected(user(MANAGER), insDoc(P.OWNER_A, STAKE_A))).toBe(1);
    expect(
      affected(
        user(MANAGER),
        `UPDATE public.owner_ledger_entries SET stakeholder_id = '${STAKE_A2}', property_id = NULL WHERE id = '${LEDGER_A}'`,
      ),
    ).toBe(1);
    expect(affected(user(MANAGER_B), insLedger(P.OWNER_B, STAKE_B, PROP_B))).toBe(1);
  });
  it("O4 B apagar a própria ficha e o próprio imóvel não altera nenhuma linha de A", () => {
    const r = as(
      SERVICE,
      `DELETE FROM public.property_owners WHERE id = '${STAKE_B}';
       DELETE FROM public.properties WHERE id = '${PROP_B}';
       SELECT count(*) || '|' || count(*) FILTER (WHERE property_id = '${PROP_A}') FROM public.owner_ledger_entries
        WHERE account_owner_id = '${P.OWNER_A}';
       SELECT count(*) FROM public.owner_ledger_entries WHERE account_owner_id = '${P.OWNER_B}'`,
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.out.split("\n")).toEqual(["1|1", "0"]);
  });
  it("O5 A apagar a própria ficha apaga lançamentos e documentos dela; apagar o imóvel só zera property_id", () => {
    const ficha = as(
      SERVICE,
      `DELETE FROM public.property_owners WHERE id = '${STAKE_A}';
       SELECT (SELECT count(*) FROM public.owner_ledger_entries WHERE stakeholder_id = '${STAKE_A}') || '|' ||
              (SELECT count(*) FROM public.owner_loose_documents WHERE stakeholder_id = '${STAKE_A}')`,
    );
    expect(ficha.ok && ficha.out).toBe("0|0");
    const imovel = as(
      SERVICE,
      `DELETE FROM public.properties WHERE id = '${PROP_A}';
       SELECT coalesce(property_id::text, 'nulo') || '|' || account_owner_id || '|' || stakeholder_id
         FROM public.owner_ledger_entries WHERE id = '${LEDGER_A}'`,
    );
    expect(imovel.ok && imovel.out).toBe(`nulo|${P.OWNER_A}|${STAKE_A}`);
  });
  it("O6 o service_role (sem RLS) também não grava vínculo entre contas", () => {
    expectFk(SERVICE, insLedger(P.OWNER_A, STAKE_B, null));
    expectFk(SERVICE, insLedger(P.OWNER_A, STAKE_A, PROP_B));
    expectFk(SERVICE, insDoc(P.OWNER_A, STAKE_B));
    expectFk(
      SERVICE,
      `UPDATE public.owner_ledger_entries SET account_owner_id = '${P.OWNER_B}' WHERE id = '${LEDGER_A}'`,
    );
  });
  it("consequência documentada: conta do imóvel/ficha não muda com lançamento apontando (NO ACTION)", () => {
    expectFk(
      SERVICE,
      `UPDATE public.properties SET owner_id = '${P.OWNER_B}' WHERE id = '${PROP_A}'`,
    );
    expectFk(
      SERVICE,
      `UPDATE public.property_owners SET account_owner_id = '${P.OWNER_B}' WHERE id = '${STAKE_A}'`,
    );
  });
});

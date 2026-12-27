import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, MIGRATIONS_DIR, psql, startDb, stopDb } from "./harness";

/** 26/12/2026: data de pagamento é a do servidor e o autor do documento não muda; o uso normal continua igual. */
const migration = (file: string) => readFileSync(join(MIGRATIONS_DIR, file), "utf8");
const BEFORE = migration("20261226140000_autor_do_lancamento_financeiro.sql");
const MIGRATION = migration("20261226150000_autoria_data_de_pagamento_e_documentos.sql");
const OWNER = "11111111-1111-1111-1111-111111111111";
const TEAM = "22222222-2222-2222-2222-222222222222";
const PERSON = "33333333-3333-3333-3333-333333333333";
const id = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const user = (uid: string) => ({ kind: "user" as const, uid });
const server = { kind: "service_role" as const };

// Colunas como em produção (conferidas por leitura em 26/12/2026). Lançamento 1 em aberto; 2 pago em 2020.
const SETUP = `
DROP TABLE IF EXISTS public.owner_ledger_entries, public.owner_loose_documents CASCADE;
CREATE TABLE public.owner_ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_owner_id uuid NOT NULL, stakeholder_id uuid NOT NULL,
  property_id uuid, direction text NOT NULL, description text NOT NULL, amount numeric(14,2) NOT NULL,
  due_date date NOT NULL, paid_at timestamptz, created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.owner_loose_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_owner_id uuid NOT NULL, stakeholder_id uuid NOT NULL,
  name text NOT NULL, storage_path text NOT NULL, size_bytes bigint, created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.owner_ledger_entries, public.owner_loose_documents TO authenticated, service_role;
INSERT INTO public.owner_ledger_entries (id, account_owner_id, stakeholder_id, direction, description, amount, due_date, paid_at, created_by)
VALUES ('${id(1)}', '${OWNER}', '${PERSON}', 'payable', 'Aberto', 10, '2026-12-26', NULL, '${OWNER}'),
       ('${id(2)}', '${OWNER}', '${PERSON}', 'payable', 'Pago', 10, '2026-12-26', '2020-01-02', '${OWNER}');
INSERT INTO public.owner_loose_documents (id, account_owner_id, stakeholder_id, name, storage_path, created_by)
VALUES ('${id(3)}', '${OWNER}', '${PERSON}', 'Contrato', 'x.pdf', '${OWNER}');
`;
const year = "extract(year from paid_at)::int";
const ledger = (n: number, set: string) =>
  `update public.owner_ledger_entries set ${set} where id = '${id(n)}' returning coalesce(${year}, 0)`;
const createPaid = (paidAt: string) =>
  `insert into public.owner_ledger_entries (account_owner_id, stakeholder_id, direction, description, amount, due_date, paid_at)
   values ('${OWNER}', '${PERSON}', 'payable', 'Novo', 5, '2026-12-26', ${paidAt}) returning coalesce(${year}, 0)`;
const createDoc = (author: string) =>
  `insert into public.owner_loose_documents (account_owner_id, stakeholder_id, name, storage_path, created_by)
   values ('${OWNER}', '${PERSON}', 'Novo', 'y.pdf', '${author}') returning created_by`;
const doc = (set: string) =>
  `update public.owner_loose_documents set ${set} where id = '${id(3)}' returning name`;
const returned = (r: ReturnType<typeof as>, value: string) => {
  expect(r).toMatchObject({ ok: true });
  if (r.ok) expect(r.out.trim()).toBe(value);
};
const denied = (r: ReturnType<typeof as>) => {
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.error).toMatch(/autor e a conta do documento/);
};
let thisYear = "";

beforeAll(() => {
  startDb("");
  psql(SETUP);
  psql(BEFORE);
  const now = as(server, "select extract(year from now())::int");
  if (now.ok) thisYear = now.out.trim();
  returned(as(user(TEAM), ledger(1, "paid_at = '2019-05-05'")), "2019"); // antes: a data enviada valia
  psql(MIGRATION);
  psql(MIGRATION); // rodar de novo não dá erro
});
afterAll(stopDb);

describe("data de pagamento do lançamento", () => {
  it("marcar como pago, ou criar já pago, grava a data do servidor", () => {
    returned(as(user(TEAM), ledger(1, "paid_at = now()")), thisYear);
    returned(as(user(TEAM), ledger(1, "paid_at = '2019-05-05'")), thisYear);
    returned(as(user(TEAM), createPaid("'2019-05-05'")), thisYear);
  });
  it("editar um lançamento pago mantém a data original, e desmarcar continua possível", () => {
    returned(as(user(TEAM), ledger(2, "amount = 20")), "2020");
    returned(as(user(TEAM), ledger(2, "paid_at = '2019-05-05'")), "2020");
    returned(as(user(TEAM), ledger(2, "paid_at = null")), "0");
  });
  it("lançamento em aberto continua em aberto", () => {
    returned(as(user(TEAM), createPaid("null")), "0");
    returned(as(user(TEAM), ledger(1, "description = 'Outro'")), "0");
  });
  it("o servidor grava a data real do pagamento", () => {
    returned(as(server, ledger(1, "paid_at = '2019-05-05'")), "2019");
  });
});

describe("autor do documento avulso", () => {
  it("quem envia fica como autor, e o documento continua editável e removível", () => {
    returned(as(user(TEAM), createDoc(TEAM)), TEAM);
    returned(as(user(TEAM), createDoc(OWNER)), TEAM);
    returned(as(user(TEAM), doc("name = 'Outro'")), "Outro");
    expect(
      as(user(TEAM), `delete from public.owner_loose_documents where id = '${id(3)}'`),
    ).toMatchObject({ ok: true });
  });
  it("autor e conta não mudam depois", () => {
    denied(as(user(TEAM), doc(`created_by = '${TEAM}'`)));
    denied(as(user(OWNER), doc(`account_owner_id = '${TEAM}'`)));
  });
  it("o servidor não é afetado", () => {
    returned(as(server, createDoc(OWNER)), OWNER);
  });
});

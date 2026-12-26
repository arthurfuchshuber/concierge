import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, MIGRATIONS_DIR, psql, startDb, stopDb } from "./harness";

/** 26/12/2026: o autor do lançamento é quem está logado e não muda depois; quem escreve hoje continua escrevendo. */
const MIGRATION = readFileSync(
  join(MIGRATIONS_DIR, "20261226140000_autor_do_lancamento_financeiro.sql"),
  "utf8",
);
const OWNER = "11111111-1111-1111-1111-111111111111";
const TEAM = "22222222-2222-2222-2222-222222222222";
const PERSON = "33333333-3333-3333-3333-333333333333";
const id = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const user = (uid: string) => ({ kind: "user" as const, uid });
const server = { kind: "service_role" as const };

// Colunas, permissões e regra de escrita como em produção (conferidas por leitura em 26/12/2026).
const SETUP = `
DROP TABLE IF EXISTS public.owner_ledger_entries CASCADE;
CREATE TABLE public.owner_ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_owner_id uuid NOT NULL, stakeholder_id uuid NOT NULL,
  property_id uuid, direction text NOT NULL, description text NOT NULL, amount numeric(14,2) NOT NULL,
  due_date date NOT NULL, paid_at timestamptz, created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.owner_ledger_entries TO authenticated;
GRANT ALL ON public.owner_ledger_entries TO service_role;
ALTER TABLE public.owner_ledger_entries ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.teste_escreve() RETURNS boolean LANGUAGE sql AS
  $$ SELECT auth.uid() IN ('${OWNER}'::uuid, '${TEAM}'::uuid) $$;
CREATE POLICY teste ON public.owner_ledger_entries FOR ALL TO authenticated
  USING (public.teste_escreve()) WITH CHECK (public.teste_escreve());
INSERT INTO public.owner_ledger_entries (id, account_owner_id, stakeholder_id, direction, description, amount, due_date, created_by)
VALUES ('${id(1)}', '${OWNER}', '${PERSON}', 'payable', 'Conta', 10, '2026-12-26', '${OWNER}'),
       ('${id(2)}', '${OWNER}', '${PERSON}', 'payable', 'Sem autor', 10, '2026-12-26', NULL);
`;
const create = (author: string) =>
  `insert into public.owner_ledger_entries (account_owner_id, stakeholder_id, direction, description, amount, due_date, created_by)
   values ('${OWNER}', '${PERSON}', 'receivable', 'Novo', 5, '2026-12-26', '${author}') returning created_by`;
const change = (n: number, set: string) =>
  `update public.owner_ledger_entries set ${set} where id = '${id(n)}' returning id`;
const denied = (r: ReturnType<typeof as>) => {
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.error).toMatch(/autor e a conta do lançamento/);
};
const returned = (r: ReturnType<typeof as>, value: string) => {
  expect(r.ok).toBe(true);
  if (r.ok) expect(r.out).toContain(value);
};

beforeAll(() => {
  startDb("");
  psql(SETUP);
  // Sem a trava, a troca passa: é o que ela fecha.
  returned(as(user(TEAM), change(1, `created_by = '${TEAM}'`)), id(1));
  psql(MIGRATION);
  psql(MIGRATION); // rodar de novo não dá erro
});
afterAll(stopDb);

describe("autor do lançamento financeiro", () => {
  it("titular e equipe criam, e o autor gravado é quem está logado", () => {
    returned(as(user(OWNER), create(OWNER)), OWNER);
    returned(as(user(TEAM), create(TEAM)), TEAM);
    returned(as(user(TEAM), create(OWNER)), TEAM);
  });

  it("editar, marcar como pago e excluir continuam iguais, também em lançamento antigo sem autor", () => {
    for (const n of [1, 2]) {
      returned(as(user(TEAM), change(n, "amount = 20, description = 'Outro'")), id(n));
      returned(as(user(TEAM), change(n, "paid_at = now()")), id(n));
      returned(
        as(
          user(TEAM),
          `delete from public.owner_ledger_entries where id = '${id(n)}' returning id`,
        ),
        id(n),
      );
    }
  });

  it("autor e conta não mudam depois de criado", () => {
    denied(as(user(TEAM), change(1, `created_by = '${TEAM}'`)));
    denied(as(user(OWNER), change(1, "created_by = null")));
    denied(as(user(OWNER), change(1, `account_owner_id = '${TEAM}'`)));
  });

  it("o servidor grava com o autor que informar", () => {
    returned(as(server, create(OWNER)), OWNER);
    returned(as(server, change(1, `created_by = '${TEAM}'`)), id(1));
  });
  it("data de pagamento: a do servidor ao criar pago e ao marcar como pago; a original é mantida; desmarcar continua permitido", () => {
    const antiga = "2000-01-01";
    const nasceuPago = as(
      user(TEAM),
      `insert into public.owner_ledger_entries (account_owner_id, stakeholder_id, direction, description, amount, due_date, paid_at)
       values ('${OWNER}', '${PERSON}', 'payable', 'Pago ja', 5, '2026-12-26', '${antiga}') returning paid_at`,
    );
    expect(nasceuPago.ok).toBe(true);
    if (nasceuPago.ok) expect(nasceuPago.out).not.toContain(antiga);
    psql(`insert into public.owner_ledger_entries (id, account_owner_id, stakeholder_id, direction, description, amount, due_date)
          values ('${id(7)}', '${OWNER}', '${PERSON}', 'payable', 'Aberto', 5, '2026-12-26')`);
    const marcou = as(user(TEAM), change(7, `paid_at = '${antiga}'`).replace("returning id", "returning paid_at"));
    expect(marcou.ok).toBe(true);
    if (marcou.ok) expect(marcou.out).not.toContain(antiga);
    const editou = as(user(TEAM), change(7, "paid_at = '2001-02-03', amount = 9").replace("returning id", "returning paid_at"));
    expect(editou.ok).toBe(true);
    if (editou.ok) expect(editou.out).not.toContain("2001-02-03");
    const mantida = psql(`select paid_at from public.owner_ledger_entries where id = '${id(7)}'`);
    returned(as(user(TEAM), change(7, "paid_at = null")), id(7));
    expect(psql(`select paid_at is null from public.owner_ledger_entries where id = '${id(7)}'`)).toMatch(/t/);
    expect(mantida).not.toContain("2001-02-03");
  });

  it("o servidor grava a data de pagamento que informar", () => {
    const r = as(server, change(7, "paid_at = '2002-03-04'").replace("returning id", "returning paid_at"));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.out).toContain("2002-03-04");
  });
});

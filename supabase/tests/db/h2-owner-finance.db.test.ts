import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { P } from "@/lib/__tests__/support/h1-profiles";
import { affected, as, psql, startDb, stopDb, type Actor } from "./harness";

/**
 * H2 (07/12/2026) — escrita no livro-caixa e nos documentos avulsos exige `clients_manage` NO BANCO.
 *
 * Postgres real e efêmero com as regras extraídas das migrations do repositório, incluindo
 * `20261207180000_h2_owner_finance_write_authz.sql` (políticas e `can_write_owner_finance`). Cada comando é o que o
 * PostgREST executaria para o usuário (papel `authenticated` + claims), sem passar pelas server functions.
 *
 * Limites (sem afirmar paridade integral com produção): o banco usa as funções das MIGRATIONS
 * (`has_member_permission` sem `_may_inspect_user` = DRIFT-01; `has_role` sem a restrição ao próprio usuário =
 * DRIFT-03). A regra nova chama as duas só com `auth.uid()`, então as duas variantes respondem igual aqui.
 * GRANT/REVOKE da migration não são aplicados pelo harness (o stub concede os privilégios de tabela).
 */

const MANAGER = "a0000000-0000-4000-8000-000000000009"; // ativo, clients_manage concedida
const ADMIN_MEMBER = "a0000000-0000-4000-8000-00000000000a"; // admin SaaS e membro ativo de A, sem clients_manage
const MANAGER_B = "b0000000-0000-4000-8000-000000000009"; // clients_manage na conta B
const CROSS = "a0000000-0000-4000-8000-00000000000b"; // clients_manage em A; membro comum (sem permissão) de B

const STAKE_A = "a0000000-0000-4000-8000-00000000057a";
const STAKE_B = "b0000000-0000-4000-8000-00000000057b";
const LEDGER_A = "a0000000-0000-4000-8000-00000000e001";
const LEDGER_B = "b0000000-0000-4000-8000-00000000e001";
const LOOSE_A = "a0000000-0000-4000-8000-00000000d001";
const LOOSE_B = "b0000000-0000-4000-8000-00000000d001";
const PATH_A = `${P.OWNER_A}/${STAKE_A}/c0000000-0000-4000-8000-000000000001.pdf`;

const SEED = `
INSERT INTO auth.users (id) VALUES ('${P.OWNER_A}'),('${P.AGENT_EDIT}'),('${P.AGENT_NONE}'),('${P.AGENT_DENIED}'),
  ('${P.AGENT_INACTIVE}'),('${P.OUTSIDER}'),('${P.SAAS_ADMIN}'),('${P.OWNER_B}'),
  ('${MANAGER}'),('${ADMIN_MEMBER}'),('${MANAGER_B}'),('${CROSS}');
INSERT INTO public.user_roles (user_id, role) VALUES ('${P.SAAS_ADMIN}', 'admin'), ('${ADMIN_MEMBER}', 'admin');
INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES
  ('${P.OWNER_A}', '${MANAGER}', 'active', 'agent', true),
  ('${P.OWNER_A}', '${P.AGENT_EDIT}', 'active', 'agent', true),
  ('${P.OWNER_A}', '${P.AGENT_NONE}', 'active', 'agent', true),
  ('${P.OWNER_A}', '${P.AGENT_DENIED}', 'active', 'agent', true),
  ('${P.OWNER_A}', '${P.AGENT_INACTIVE}', 'inactive', 'agent', true),
  ('${P.OWNER_A}', '${ADMIN_MEMBER}', 'active', 'agent', true),
  ('${P.OWNER_B}', '${MANAGER_B}', 'active', 'agent', true),
  ('${P.OWNER_A}', '${CROSS}', 'active', 'agent', true),
  ('${P.OWNER_B}', '${CROSS}', 'active', 'agent', true);
INSERT INTO public.account_member_permissions (owner_id, member_user_id, permission, granted) VALUES
  ('${P.OWNER_A}', '${MANAGER}', 'clients_manage', true),
  -- operation_edit NÃO é clients_manage (regra 8)
  ('${P.OWNER_A}', '${P.AGENT_EDIT}', 'operation_edit', true),
  ('${P.OWNER_A}', '${P.AGENT_DENIED}', 'clients_manage', false),
  ('${P.OWNER_A}', '${P.AGENT_INACTIVE}', 'clients_manage', true),
  ('${P.OWNER_B}', '${MANAGER_B}', 'clients_manage', true),
  ('${P.OWNER_A}', '${CROSS}', 'clients_manage', true);
INSERT INTO public.owner_ledger_entries (id, account_owner_id, stakeholder_id, direction, description, amount, due_date) VALUES
  ('${LEDGER_A}', '${P.OWNER_A}', '${STAKE_A}', 'payable', 'Limpeza', 120, '2026-12-01'),
  ('${LEDGER_B}', '${P.OWNER_B}', '${STAKE_B}', 'receivable', 'Repasse', 900, '2026-12-01');
INSERT INTO public.owner_loose_documents (id, account_owner_id, stakeholder_id, name, storage_path) VALUES
  ('${LOOSE_A}', '${P.OWNER_A}', '${STAKE_A}', 'Contrato', '${PATH_A}'),
  ('${LOOSE_B}', '${P.OWNER_B}', '${STAKE_B}', 'Contrato B', '${P.OWNER_B}/${STAKE_B}/x.pdf');
INSERT INTO storage.objects (bucket_id, name) VALUES ('owner-documents', '${PATH_A}');
`;

beforeAll(() => startDb(SEED));
afterAll(() => stopDb());

const user = (uid: string): Actor => ({ kind: "user", uid });
const SERVICE: Actor = { kind: "service_role" };
const scalar = (a: Actor, sql: string) => {
  const r = as(a, sql);
  if (!r.ok) throw new Error(r.error);
  return r.out.split("\n").pop();
};
const RLS = /new row violates row-level security policy/;

// ------------------------------ comandos ------------------------------
const L = {
  insert: (acc: string = P.OWNER_A, stake: string = STAKE_A) =>
    `INSERT INTO public.owner_ledger_entries (account_owner_id, stakeholder_id, direction, description, amount, due_date)
     VALUES ('${acc}', '${stake}', 'payable', 'Material', 50, '2026-12-10')`,
  update: (id = LEDGER_A) =>
    `UPDATE public.owner_ledger_entries SET description='Editado', amount=99 WHERE id='${id}'`,
  paid: (id = LEDGER_A) => `UPDATE public.owner_ledger_entries SET paid_at=now() WHERE id='${id}'`,
  unpaid: (id = LEDGER_A) => `UPDATE public.owner_ledger_entries SET paid_at=NULL WHERE id='${id}'`,
  move: (to: string, id = LEDGER_A) =>
    `UPDATE public.owner_ledger_entries SET account_owner_id='${to}' WHERE id='${id}'`,
  delete: (id = LEDGER_A) => `DELETE FROM public.owner_ledger_entries WHERE id='${id}'`,
  read: `SELECT count(*) FROM public.owner_ledger_entries`,
};
const D = {
  insert: (acc: string = P.OWNER_A, stake: string = STAKE_A) =>
    `INSERT INTO public.owner_loose_documents (account_owner_id, stakeholder_id, name, storage_path, size_bytes)
     VALUES ('${acc}', '${stake}', 'Recibo', '${acc}/${stake}/c0000000-0000-4000-8000-000000000002.pdf', 10)`,
  replace: (id = LOOSE_A) =>
    `UPDATE public.owner_loose_documents SET storage_path='${P.OWNER_A}/${STAKE_A}/c0000000-0000-4000-8000-000000000003.pdf', name='Novo' WHERE id='${id}'`,
  rename: (id = LOOSE_A) =>
    `UPDATE public.owner_loose_documents SET name='Renomeado' WHERE id='${id}'`,
  move: (to: string, id = LOOSE_A) =>
    `UPDATE public.owner_loose_documents SET account_owner_id='${to}' WHERE id='${id}'`,
  delete: (id = LOOSE_A) => `DELETE FROM public.owner_loose_documents WHERE id='${id}'`,
  read: `SELECT count(*) FROM public.owner_loose_documents`,
};

/** Perfis que escrevem na conta A e os que não escrevem. */
const WRITERS: Array<[string, Actor]> = [
  ["titular", user(P.OWNER_A)],
  ["membro com clients_manage", user(MANAGER)],
  ["admin SaaS que é membro ativo da conta", user(ADMIN_MEMBER)],
  ["service_role", SERVICE],
];
const BLOCKED: Array<[string, string]> = [
  ["membro sem permissão", P.AGENT_NONE],
  ["membro com clients_manage negada", P.AGENT_DENIED],
  ["membro só com operation_edit", P.AGENT_EDIT],
  ["membro inativo com clients_manage gravada", P.AGENT_INACTIVE],
  ["sem vínculo com a conta", P.OUTSIDER],
  ["titular de outra conta", P.OWNER_B],
  ["gestor (clients_manage) de outra conta", MANAGER_B],
  ["admin SaaS que não é membro", P.SAAS_ADMIN],
];

describe("H2 · regra no banco", () => {
  it("can_write_owner_finance vem da migration da H2 e é SECURITY INVOKER", () => {
    expect(
      psql(
        `SELECT prosecdef::text FROM pg_proc WHERE proname='can_write_owner_finance' AND pronamespace='public'::regnamespace`,
      ),
    ).toBe("false");
  });
  it("sem sessão de usuário a função nunca concede (auth.uid() nulo)", () => {
    expect(psql(`SELECT public.can_write_owner_finance('${P.OWNER_A}')::text`)).toBe("false");
    expect(scalar(user(P.OWNER_A), `SELECT public.can_write_owner_finance(NULL)::text`)).toBe(
      "false",
    );
  });
});

describe.each([
  ["livro-caixa (owner_ledger_entries)", "ledger"],
  ["documentos avulsos (owner_loose_documents)", "loose"],
] as const)("H2 · %s — matriz de perfis via PostgREST", (_label, kind) => {
  const T = kind === "ledger" ? L : D;
  const ops: Array<[string, () => string]> =
    kind === "ledger"
      ? [
          ["UPDATE", () => L.update()],
          ["liquidação (paid_at)", () => L.paid()],
          ["estorno da liquidação (paid_at nulo)", () => L.unpaid()],
          ["DELETE", () => L.delete()],
        ]
      : [
          ["substituição do arquivo (storage_path)", () => D.replace()],
          ["alteração do nome", () => D.rename()],
          ["DELETE", () => D.delete()],
        ];

  it.each(WRITERS)("%s: INSERT permitido", (_n, actor) => {
    const r = as(actor, T.insert());
    expect(r.ok ? "" : r.error).toBe("");
  });
  for (const [op, sql] of ops)
    it.each(WRITERS)(`%s: ${op} permitido`, (_n, actor) => {
      expect(affected(actor, sql())).toBe(1);
    });

  it.each(BLOCKED)("%s: INSERT recusado pela RLS", (_n, uid) => {
    const r = as(user(uid), T.insert());
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(RLS);
  });
  for (const [op, sql] of ops)
    it.each(BLOCKED)(`%s: ${op} não alcança nenhuma linha`, (_n, uid) => {
      expect(affected(user(uid), sql())).toBe(0);
    });

  it("leitura NÃO mudou: qualquer membro ativo da conta lê; quem está fora, não", () => {
    for (const uid of [
      P.OWNER_A,
      MANAGER,
      ADMIN_MEMBER,
      P.AGENT_NONE,
      P.AGENT_DENIED,
      P.AGENT_EDIT,
    ])
      expect(scalar(user(uid), T.read), uid).toBe("1");
    for (const uid of [P.AGENT_INACTIVE, P.OUTSIDER, P.SAAS_ADMIN])
      expect(scalar(user(uid), T.read), uid).toBe("0");
  });
});

describe("H2 · isolamento entre contas", () => {
  it("gestor de A não insere com o id da conta B no payload", () => {
    for (const sql of [L.insert(P.OWNER_B, STAKE_B), D.insert(P.OWNER_B, STAKE_B)]) {
      const r = as(user(MANAGER), sql);
      expect(!r.ok && r.error).toMatch(RLS);
    }
  });
  it("gestor de A não move um registro de A para a conta B (WITH CHECK)", () => {
    for (const sql of [L.move(P.OWNER_B), D.move(P.OWNER_B)]) {
      const r = as(user(MANAGER), sql);
      expect(!r.ok && r.error).toMatch(RLS);
    }
  });
  it("gestor de A que também é membro comum de B não move registro de A para B nem escreve em B", () => {
    // Aqui a leitura de B é permitida: só o WITH CHECK da escrita barra a mudança de conta.
    for (const sql of [L.move(P.OWNER_B), D.move(P.OWNER_B), L.insert(P.OWNER_B, STAKE_B)]) {
      const r = as(user(CROSS), sql);
      expect(!r.ok && r.error, sql).toMatch(RLS);
    }
    expect(affected(user(CROSS), L.paid(LEDGER_B))).toBe(0);
    expect(affected(user(CROSS), D.delete(LOOSE_B))).toBe(0);
    expect(affected(user(CROSS), L.paid(LEDGER_A))).toBe(1);
  });
  it("gestor de A não altera, liquida nem apaga registros de B; o titular de A também não", () => {
    for (const uid of [MANAGER, P.OWNER_A]) {
      expect(affected(user(uid), L.update(LEDGER_B))).toBe(0);
      expect(affected(user(uid), L.paid(LEDGER_B))).toBe(0);
      expect(affected(user(uid), L.delete(LEDGER_B))).toBe(0);
      expect(affected(user(uid), D.rename(LOOSE_B))).toBe(0);
      expect(affected(user(uid), D.delete(LOOSE_B))).toBe(0);
    }
  });
  it("gestor de B escreve em B e não em A", () => {
    expect(affected(user(MANAGER_B), L.paid(LEDGER_B))).toBe(1);
    expect(affected(user(MANAGER_B), L.paid(LEDGER_A))).toBe(0);
    expect(as(user(MANAGER_B), L.insert()).ok).toBe(false);
  });
});

describe("H2 · falha na consulta de autorização nunca concede", () => {
  /** Troca has_member_permission por uma versão que falha, DENTRO da transação (DDL com ROLLBACK). */
  const withBrokenLookup = (uid: string, dml: string) =>
    (() => {
      try {
        return {
          ok: true as const,
          out: psql(`BEGIN;
CREATE OR REPLACE FUNCTION public.has_member_permission(_user_id uuid, _owner_id uuid, _permission public.member_permission)
  RETURNS boolean LANGUAGE plpgsql AS $f$ BEGIN RAISE EXCEPTION 'consulta indisponível'; END $f$;
SELECT set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', true) \\g /dev/null
SET LOCAL ROLE authenticated;
${dml};
ROLLBACK;`),
        };
      } catch (e) {
        return { ok: false as const, error: (e as Error).message };
      }
    })();

  it("membro com clients_manage é recusado (erro, não escrita) quando a consulta falha", () => {
    for (const dml of [L.insert(), L.paid(), D.insert(), D.delete()]) {
      const r = withBrokenLookup(MANAGER, dml);
      expect(r.ok, dml).toBe(false);
      expect(!r.ok && r.error).toMatch(/consulta indisponível/);
    }
  });
  it("a função original volta depois do ROLLBACK (controle)", () => {
    expect(affected(user(MANAGER), L.paid())).toBe(1);
  });
});

describe("H2 · storage owner-documents: sem caminho direto para o usuário", () => {
  it("as migrations não declaram política de storage.objects para o bucket owner-documents", () => {
    expect(
      psql(
        `SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND (coalesce(qual,'')||coalesce(with_check,'')) ILIKE '%owner-documents%'`,
      ),
    ).toBe("0");
  });
  it.each([
    ["titular", P.OWNER_A],
    ["membro com clients_manage", MANAGER],
    ["membro sem permissão", P.AGENT_NONE],
  ])("%s não envia, substitui, lê nem apaga arquivo direto no bucket", (_n, uid) => {
    const up = as(
      user(uid),
      `INSERT INTO storage.objects (bucket_id, name) VALUES ('owner-documents', '${P.OWNER_A}/${STAKE_A}/novo.pdf')`,
    );
    expect(!up.ok && up.error).toMatch(RLS);
    expect(
      affected(
        user(uid),
        `UPDATE storage.objects SET name='${P.OWNER_A}/${STAKE_A}/troca.pdf' WHERE bucket_id='owner-documents'`,
      ),
    ).toBe(0);
    expect(
      scalar(user(uid), `SELECT count(*) FROM storage.objects WHERE bucket_id='owner-documents'`),
    ).toBe("0");
    expect(
      affected(user(uid), `DELETE FROM storage.objects WHERE bucket_id='owner-documents'`),
    ).toBe(0);
  });
  it("service_role (servidor) continua gravando e apagando no bucket", () => {
    expect(
      as(
        SERVICE,
        `INSERT INTO storage.objects (bucket_id, name) VALUES ('owner-documents', '${P.OWNER_A}/${STAKE_A}/srv.pdf')`,
      ).ok,
    ).toBe(true);
    expect(affected(SERVICE, `DELETE FROM storage.objects WHERE bucket_id='owner-documents'`)).toBe(
      1,
    );
  });
});

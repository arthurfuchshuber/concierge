import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ID, P } from "@/lib/__tests__/support/h1-profiles";
import {
  affected,
  applyFixture,
  as,
  psql,
  startDb,
  stopDb,
  type Actor,
  type Outcome,
} from "./harness";

/**
 * DRIFT-02 — CARACTERIZAÇÃO (07/12/2026) do gatilho de preço da limpeza de PRODUÇÃO.
 *
 * `guard_cleaning_price_change` existe em produção (Q2/Q3) e NÃO está em nenhuma migration. Este banco efêmero aplica
 * as regras extraídas das migrations e, por cima, a FIXTURE
 * `fixtures/guard-cleaning-price-change.production-snapshot-2026-12-07.sql`
 * ("production snapshot — 2026-12-07 — not versioned migration"): o texto do pg_get_functiondef relatado pelo titular,
 * sem alteração, e o gatilho BEFORE UPDATE OF cleaning_price_cents relatado na Q2. Nada aqui reimplementa a função:
 * os testes rodam a função real no Postgres, com auth.uid(), has_role e has_member_permission das migrations.
 *
 * Os preços oficiais são lidos de `properties` no próprio UPDATE (subconsulta), nunca fixados no teste.
 */

const NORMAL = 13700;
const FULL = 26900;
const OVERRIDE = 15500;

const R_OPEN = "a0000000-0000-4000-8000-0000000d0001"; // aberta, sem preço
const R_OVERRIDE = "a0000000-0000-4000-8000-0000000d0002"; // aberta, override autorizado
const R_PRICED_OPEN = "a0000000-0000-4000-8000-0000000d0003"; // aberta, já com preço
const R_DONE = "a0000000-0000-4000-8000-0000000d0004"; // concluída com preço
const R_DONE_NULL = "a0000000-0000-4000-8000-0000000d0005"; // concluída sem preço

const SEED = `
INSERT INTO auth.users (id) VALUES ('${P.OWNER_A}'),('${P.AGENT_EDIT}'),('${P.AGENT_NONE}'),('${P.AGENT_PROVIDER}'),
  ('${P.AGENT_DENIED}'),('${P.OUTSIDER}'),('${P.SAAS_ADMIN}');
INSERT INTO public.user_roles (user_id, role) VALUES ('${P.SAAS_ADMIN}', 'admin');
INSERT INTO public.properties (id, owner_id, checkout_time, cleaning_price_normal_cents, cleaning_price_full_cents)
  VALUES ('${ID.PROP_A1}', '${P.OWNER_A}', '11:00', ${NORMAL}, ${FULL});
INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES
  ('${P.OWNER_A}', '${P.AGENT_EDIT}', 'active', 'agent', true),
  ('${P.OWNER_A}', '${P.AGENT_NONE}', 'active', 'agent', true),
  ('${P.OWNER_A}', '${P.AGENT_PROVIDER}', 'active', 'agent', false),
  ('${P.OWNER_A}', '${P.AGENT_DENIED}', 'active', 'agent', true),
  -- O admin SaaS só ALCANÇA a linha pela RLS (acesso ao imóvel); o vínculo não lhe dá operation_edit.
  ('${P.OWNER_A}', '${P.SAAS_ADMIN}', 'active', 'agent', true);
INSERT INTO public.property_assignments (tenant_id, property_id, user_id, status)
  VALUES ('${P.OWNER_A}', '${ID.PROP_A1}', '${P.AGENT_PROVIDER}', 'active');
INSERT INTO public.account_member_permissions (owner_id, member_user_id, permission, granted) VALUES
  ('${P.OWNER_A}', '${P.AGENT_EDIT}', 'operation_edit', true),
  ('${P.OWNER_A}', '${P.AGENT_DENIED}', 'operation_edit', false);
INSERT INTO public.guest_arrival_status
  (id, property_id, kind, status, concluded_at, cleaning_price_cents, cleaning_price_override_cents) VALUES
  ('${R_OPEN}', '${ID.PROP_A1}', 'checkout', 'done', NULL, NULL, NULL),
  ('${R_OVERRIDE}', '${ID.PROP_A1}', 'checkout', 'done', NULL, NULL, ${OVERRIDE}),
  ('${R_PRICED_OPEN}', '${ID.PROP_A1}', 'checkout', 'done', NULL, 9999, NULL),
  ('${R_DONE}', '${ID.PROP_A1}', 'checkout', 'done', now(), ${NORMAL}, NULL),
  ('${R_DONE_NULL}', '${ID.PROP_A1}', 'checkout', 'done', now(), NULL, NULL);
`;

const user = (uid: string): Actor => ({ kind: "user", uid });
const SERVICE: Actor = { kind: "service_role" };
const OFFICIAL_NORMAL = `(SELECT cleaning_price_normal_cents FROM public.properties WHERE id='${ID.PROP_A1}')`;
const OFFICIAL_FULL = `(SELECT cleaning_price_full_cents FROM public.properties WHERE id='${ID.PROP_A1}')`;

/** UPDATE de uma linha devolvendo o preço gravado; `rows` = linhas alcançadas (0 = a RLS filtrou). */
function update(
  actor: Actor,
  id: string,
  set: string,
): Outcome & { rows?: number; price?: string } {
  const r = as(
    actor,
    `WITH w AS (UPDATE public.guest_arrival_status SET ${set} WHERE id='${id}' RETURNING cleaning_price_cents)
     SELECT count(*)||'|'||coalesce(max(cleaning_price_cents)::text,'NULL') FROM w`,
  );
  if (!r.ok) return r;
  const [rows, price] = r.out.split("\n").pop()!.split("|");
  return { ...r, rows: Number(rows), price };
}
// Ancorado em "ERROR:" (VERBOSITY=verbose): um NOTICE com o mesmo texto, seguido de outro erro, NÃO conta como recusa.
const DENIED_42501 = /(^|:\s)ERROR:\s+42501: Sem permissão para alterar o valor da limpeza$/m;
const expectAllowed = (r: ReturnType<typeof update>, price: string | number) => {
  expect(r.ok ? "" : r.error).toBe("");
  expect(r).toMatchObject({ rows: 1, price: String(price) });
};
const expectBlocked = (r: ReturnType<typeof update>) => {
  expect(r.ok).toBe(false);
  expect(!r.ok && r.error).toMatch(DENIED_42501);
};

beforeAll(() => {
  startDb(SEED);
  applyFixture("guard-cleaning-price-change.production-snapshot-2026-12-07.sql");
});
afterAll(() => stopDb());

describe("DRIFT-02 · fixture de produção aplicada no banco efêmero", () => {
  it("o gatilho é BEFORE UPDATE OF cleaning_price_cents, de linha, e chama a função da fixture", () => {
    const def = psql(
      `SELECT pg_get_triggerdef(t.oid) FROM pg_trigger t WHERE t.tgname='guard_cleaning_price_change'`,
    );
    expect(def).toBe(
      "CREATE TRIGGER guard_cleaning_price_change BEFORE UPDATE OF cleaning_price_cents ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION guard_cleaning_price_change()",
    );
    const fn = psql(`SELECT pg_get_functiondef('public.guard_cleaning_price_change'::regproc)`);
    expect(fn).toContain(
      "RAISE EXCEPTION 'Sem permissão para alterar o valor da limpeza' USING ERRCODE = '42501'",
    );
    expect(fn).toContain("SECURITY DEFINER");
  });
  it("preços oficiais vêm de properties (não do teste)", () => {
    expect(psql(`SELECT ${OFFICIAL_NORMAL}||'/'||${OFFICIAL_FULL}`)).toBe(`${NORMAL}/${FULL}`);
  });
  it("controle de alcance: cada perfil sem operation_edit alcança as linhas pela RLS (a recusa vem do gatilho)", () => {
    for (const uid of [P.AGENT_PROVIDER, P.AGENT_NONE, P.AGENT_DENIED])
      expect(
        affected(user(uid), `UPDATE public.guest_arrival_status SET note='x' WHERE id='${R_OPEN}'`),
        uid,
      ).toBe(1);
  });
});

describe("DRIFT-02 · os oito cenários", () => {
  it("1. prestador sem operation_edit conclui pelo preço NORMAL oficial", () => {
    expectAllowed(
      update(
        user(P.AGENT_PROVIDER),
        R_OPEN,
        `concluded_at=now(), cleaning_type='normal', cleaning_price_cents=${OFFICIAL_NORMAL}`,
      ),
      NORMAL,
    );
  });

  it("2. prestador sem operation_edit conclui pelo preço COMPLETO oficial", () => {
    expectAllowed(
      update(
        user(P.AGENT_PROVIDER),
        R_OPEN,
        `concluded_at=now(), cleaning_type='completa', cleaning_price_cents=${OFFICIAL_FULL}`,
      ),
      FULL,
    );
  });

  it("3. NULL é aceito quando a limpeza ainda não foi concluída com preço", () => {
    // OLD.concluded_at IS NULL (aberta com preço) ⇒ NEW NULL passa
    expectAllowed(
      update(user(P.AGENT_PROVIDER), R_PRICED_OPEN, `cleaning_price_cents=NULL`),
      "NULL",
    );
    // "Limpeza não será realizada": encerra sem valor
    expectAllowed(
      update(
        user(P.AGENT_PROVIDER),
        R_PRICED_OPEN,
        `concluded_at=now(), cleaning_type=NULL, cleaning_price_cents=NULL`,
      ),
      "NULL",
    );
  });
  it("3b. NULL NÃO passa em limpeza já concluída com preço (OLD.concluded_at e OLD.cleaning_price_cents preenchidos)", () => {
    expectBlocked(update(user(P.AGENT_PROVIDER), R_DONE, `cleaning_price_cents=NULL`));
  });

  it("4. override autorizado: aceito só no valor EXATO de OLD.cleaning_price_override_cents", () => {
    expectAllowed(
      update(
        user(P.AGENT_PROVIDER),
        R_OVERRIDE,
        `concluded_at=now(), cleaning_price_cents=cleaning_price_override_cents`,
      ),
      OVERRIDE,
    );
    expectBlocked(
      update(
        user(P.AGENT_PROVIDER),
        R_OVERRIDE,
        `cleaning_price_cents=cleaning_price_override_cents + 1`,
      ),
    );
  });

  it("5. sem operation_edit não altera o valor arbitrariamente (42501)", () => {
    for (const uid of [P.AGENT_PROVIDER, P.AGENT_NONE, P.AGENT_DENIED])
      expectBlocked(update(user(uid), R_OPEN, `cleaning_price_cents=12345`));
    // concluída com preço: nem o preço oficial é aceito como correção posterior
    expectBlocked(update(user(P.AGENT_PROVIDER), R_DONE, `cleaning_price_cents=${OFFICIAL_FULL}`));
  });
  it("5b. concluída SEM preço (OLD.cleaning_price_cents NULL): o preço oficial ainda é aceito, valor livre não", () => {
    expectAllowed(
      update(user(P.AGENT_PROVIDER), R_DONE_NULL, `cleaning_price_cents=${OFFICIAL_NORMAL}`),
      NORMAL,
    );
    expectBlocked(update(user(P.AGENT_PROVIDER), R_DONE_NULL, `cleaning_price_cents=12345`));
  });

  it("6. membro com operation_edit altera o valor (inclusive em limpeza concluída)", () => {
    expectAllowed(update(user(P.AGENT_EDIT), R_DONE, `cleaning_price_cents=12345`), 12345);
    expectAllowed(update(user(P.AGENT_EDIT), R_OPEN, `cleaning_price_cents=777`), 777);
  });
  it("6b. titular passa pela autoridade IMPLÍCITA (has_member_permission do dono); membro sem linha não", () => {
    expectAllowed(update(user(P.OWNER_A), R_DONE, `cleaning_price_cents=12345`), 12345);
    expectBlocked(update(user(P.AGENT_NONE), R_DONE, `cleaning_price_cents=12345`));
  });

  it("7. admin SaaS altera o valor (has_role), mesmo sem operation_edit na conta", () => {
    expectAllowed(update(user(P.SAAS_ADMIN), R_DONE, `cleaning_price_cents=12345`), 12345);
  });

  it("8. sem sessão de usuário (auth.uid() NULL): service role e processo interno gravam qualquer valor", () => {
    expectAllowed(update(SERVICE, R_DONE, `cleaning_price_cents=12345`), 12345);
    const out = psql(
      `BEGIN;
       UPDATE public.guest_arrival_status SET cleaning_price_cents=4321 WHERE id='${R_DONE}' RETURNING cleaning_price_cents;
       ROLLBACK;`,
    );
    expect(out).toBe("4321");
  });
});

describe("DRIFT-02 · saída antecipada", () => {
  it("sem mudança de cleaning_price_cents a atualização passa, mesmo para quem não pode mudar o valor", () => {
    expectAllowed(update(user(P.AGENT_PROVIDER), R_DONE, `cleaning_price_cents=${NORMAL}`), NORMAL);
    expectAllowed(
      update(user(P.AGENT_NONE), R_DONE, `cleaning_price_cents=cleaning_price_cents, note='ok'`),
      NORMAL,
    );
    expect(
      affected(
        user(P.AGENT_NONE),
        `UPDATE public.guest_arrival_status SET note='só nota' WHERE id='${R_DONE}'`,
      ),
    ).toBe(1);
  });
  it("sem acesso ao imóvel a RLS filtra antes do gatilho (0 linhas, sem erro)", () => {
    expect(update(user(P.OUTSIDER), R_OPEN, `cleaning_price_cents=12345`)).toMatchObject({
      ok: true,
      rows: 0,
    });
  });
});

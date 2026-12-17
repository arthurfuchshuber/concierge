import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ID, P } from "@/lib/__tests__/support/h1-profiles";
import { applyFixture, as, psql, startDb, stopDb, type Actor } from "./harness";

/**
 * H4.1 (F1-05 / DRIFT-02): a migration `20261217060000_h4_1_versiona_gatilho_preco_limpeza.sql` versiona o gatilho de
 * preço da limpeza que já existe em produção. Parecer do GPT (17/12/2026): equivalência com a fixture de produção,
 * idempotência, definição divergente aborta sem mudar nada, diferença só de espaços não força convergência.
 *
 * A fixture (`fixtures/guard-cleaning-price-change.production-snapshot-2026-12-07.sql`) é a fotografia de produção;
 * a migration é aplicada como superusuário (como o titular faz no editor SQL do Lovable).
 */

const MIGRATION = readFileSync(
  join(process.cwd(), "supabase/migrations/20261217060000_h4_1_versiona_gatilho_preco_limpeza.sql"),
  "utf8",
);
const FIXTURE = "guard-cleaning-price-change.production-snapshot-2026-12-07.sql";

const NORMAL = 13700;
const FULL = 26900;
const R_OPEN = "a0000000-0000-4000-8000-0000000d4101";
const R_DONE = "a0000000-0000-4000-8000-0000000d4102";

const SEED = `
INSERT INTO auth.users (id) VALUES ('${P.OWNER_A}'),('${P.AGENT_EDIT}'),('${P.AGENT_PROVIDER}');
INSERT INTO public.properties (id, owner_id, checkout_time, cleaning_price_normal_cents, cleaning_price_full_cents)
  VALUES ('${ID.PROP_A1}', '${P.OWNER_A}', '11:00', ${NORMAL}, ${FULL});
INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES
  ('${P.OWNER_A}', '${P.AGENT_EDIT}', 'active', 'agent', true),
  ('${P.OWNER_A}', '${P.AGENT_PROVIDER}', 'active', 'agent', false);
INSERT INTO public.property_assignments (tenant_id, property_id, user_id, status)
  VALUES ('${P.OWNER_A}', '${ID.PROP_A1}', '${P.AGENT_PROVIDER}', 'active');
INSERT INTO public.account_member_permissions (owner_id, member_user_id, permission, granted) VALUES
  ('${P.OWNER_A}', '${P.AGENT_EDIT}', 'operation_edit', true);
INSERT INTO public.guest_arrival_status (id, property_id, kind, status, concluded_at, cleaning_price_cents) VALUES
  ('${R_OPEN}', '${ID.PROP_A1}', 'checkout', 'done', NULL, NULL),
  ('${R_DONE}', '${ID.PROP_A1}', 'checkout', 'done', now(), ${NORMAL});
`;

/** Assinatura completa (função + gatilho) usada para provar equivalência e "nada mudou". */
const SNAPSHOT = `
SELECT coalesce((
  SELECT md5(p.prosrc)||'|'||l.lanname||'|'||p.prorettype::regtype||'|'||p.prosecdef||'|'||
         coalesce(array_to_string(p.proconfig, ';'),'-')||'|'||p.provolatile::text||'|'||p.oid
    FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
   WHERE p.oid = to_regprocedure('public.guard_cleaning_price_change()')), 'SEM_FUNCAO')
 ||' # '||
 coalesce((SELECT pg_get_triggerdef(t.oid)||'|'||t.tgenabled::text||'|'||t.oid FROM pg_trigger t
            WHERE t.tgname = 'guard_cleaning_price_change' AND NOT t.tgisinternal), 'SEM_GATILHO')`;
/** Mesma assinatura sem os oids (para comparar bancos/criações diferentes). */
const semOid = (s: string) => s.replace(/\|\d+( #|$)/g, "$1");

const drop = () =>
  psql(`DROP TRIGGER IF EXISTS guard_cleaning_price_change ON public.guest_arrival_status;
        DROP FUNCTION IF EXISTS public.guard_cleaning_price_change();`);
const migrate = () => psql(MIGRATION);
const tryMigrate = () => {
  try {
    migrate();
    return "";
  } catch (e) {
    return (e as Error).message;
  }
};

const user = (uid: string): Actor => ({ kind: "user", uid });
const setPrice = (uid: string, id: string, v: number) =>
  as(user(uid), `UPDATE public.guest_arrival_status SET cleaning_price_cents=${v} WHERE id='${id}'`);

let FIXTURE_SIG = "";

beforeAll(() => {
  startDb(SEED);
  applyFixture(FIXTURE);
  FIXTURE_SIG = psql(SNAPSHOT);
});
afterAll(() => stopDb());

describe("H4.1 · produção já tem a definição (fotografia da fixture)", () => {
  it("aplicar a migration não muda nada (mesma função, mesmo gatilho, mesmos oids)", () => {
    expect(FIXTURE_SIG).not.toMatch(/SEM_/);
    expect(tryMigrate()).toBe("");
    expect(psql(SNAPSHOT)).toBe(FIXTURE_SIG);
  });
  it("idempotente: segunda e terceira aplicação também não mudam nada", () => {
    expect(tryMigrate()).toBe("");
    expect(tryMigrate()).toBe("");
    expect(psql(SNAPSHOT)).toBe(FIXTURE_SIG);
  });
});

describe("H4.1 · banco sem o gatilho: a migration recria exatamente a definição de produção", () => {
  it("equivalência com a fixture (corpo, linguagem, retorno, SECURITY DEFINER, search_path, volatilidade, gatilho)", () => {
    drop();
    expect(psql(SNAPSHOT)).toBe("SEM_FUNCAO # SEM_GATILHO");
    expect(tryMigrate()).toBe("");
    expect(semOid(psql(SNAPSHOT))).toBe(semOid(FIXTURE_SIG));
    const again = psql(SNAPSHOT);
    expect(tryMigrate()).toBe("");
    expect(psql(SNAPSHOT)).toBe(again);
  });
  it("só a função existe: a migration cria só o gatilho", () => {
    psql(`DROP TRIGGER guard_cleaning_price_change ON public.guest_arrival_status`);
    expect(tryMigrate()).toBe("");
    expect(semOid(psql(SNAPSHOT))).toBe(semOid(FIXTURE_SIG));
  });
  it("comportamento da versão criada pela migration = o da produção (amostra dos cenários DRIFT-02)", () => {
    // prestador sem operation_edit: preço oficial passa, valor livre não; concluída com preço não muda
    const ok = setPrice(P.AGENT_PROVIDER, R_OPEN, NORMAL);
    expect(ok.ok ? "" : ok.error).toBe("");
    for (const r of [setPrice(P.AGENT_PROVIDER, R_OPEN, 12345), setPrice(P.AGENT_PROVIDER, R_DONE, FULL)]) {
      expect(r.ok).toBe(false);
      expect(!r.ok && r.error).toMatch(/ERROR:\s+42501: Sem permissão para alterar o valor da limpeza/);
    }
    // operation_edit e titular alteram livremente
    for (const uid of [P.AGENT_EDIT, P.OWNER_A]) {
      const r = setPrice(uid, R_DONE, 12345);
      expect(r.ok ? "" : r.error, uid).toBe("");
    }
  });
});

describe("H4.1 · definição divergente: aborta e não muda nada", () => {
  const restore = () => {
    drop();
    applyFixture(FIXTURE);
  };

  it("corpo com comportamento diferente ⇒ erro com md5, função intacta", () => {
    restore();
    psql(`CREATE OR REPLACE FUNCTION public.guard_cleaning_price_change() RETURNS trigger LANGUAGE plpgsql
          SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $f$ BEGIN RETURN NEW; END; $f$`);
    const before = psql(SNAPSHOT);
    expect(tryMigrate()).toMatch(/H4\.1: corpo de guard_cleaning_price_change diverge/);
    expect(psql(SNAPSHOT)).toBe(before);
  });
  it("só espaços/quebras de linha diferentes ⇒ aceito SEM reescrever a função", () => {
    restore();
    psql(`DO $d$ DECLARE s text; BEGIN
            SELECT prosrc INTO s FROM pg_proc WHERE oid = to_regprocedure('public.guard_cleaning_price_change()');
            EXECUTE 'CREATE OR REPLACE FUNCTION public.guard_cleaning_price_change() RETURNS trigger LANGUAGE plpgsql '
              || 'SECURITY DEFINER SET search_path TO ''public'', ''pg_temp'' AS '
              || quote_literal(replace(s, E'\\n', E'\\n  '));
          END $d$`);
    const before = psql(SNAPSHOT);
    expect(semOid(before)).not.toBe(semOid(FIXTURE_SIG)); // o corpo mudou de fato (md5)
    expect(tryMigrate()).toBe("");
    expect(psql(SNAPSHOT)).toBe(before);
  });
  for (const [nome, sql, erro] of [
    [
      "sem SECURITY DEFINER",
      `ALTER FUNCTION public.guard_cleaning_price_change() SECURITY INVOKER`,
      /atributos divergentes/,
    ],
    [
      "search_path diferente",
      `ALTER FUNCTION public.guard_cleaning_price_change() SET search_path TO public`,
      /atributos divergentes/,
    ],
    [
      "gatilho desabilitado",
      `ALTER TABLE public.guest_arrival_status DISABLE TRIGGER guard_cleaning_price_change`,
      /gatilho guard_cleaning_price_change diverge/,
    ],
    [
      "gatilho sem OF cleaning_price_cents",
      `DROP TRIGGER guard_cleaning_price_change ON public.guest_arrival_status;
       CREATE TRIGGER guard_cleaning_price_change BEFORE UPDATE ON public.guest_arrival_status
         FOR EACH ROW EXECUTE FUNCTION public.guard_cleaning_price_change()`,
      /gatilho guard_cleaning_price_change diverge/,
    ],
    [
      "gatilho AFTER",
      `DROP TRIGGER guard_cleaning_price_change ON public.guest_arrival_status;
       CREATE TRIGGER guard_cleaning_price_change AFTER UPDATE OF cleaning_price_cents ON public.guest_arrival_status
         FOR EACH ROW EXECUTE FUNCTION public.guard_cleaning_price_change()`,
      /gatilho guard_cleaning_price_change diverge/,
    ],
    [
      "gatilho com condição WHEN",
      `DROP TRIGGER guard_cleaning_price_change ON public.guest_arrival_status;
       CREATE TRIGGER guard_cleaning_price_change BEFORE UPDATE OF cleaning_price_cents ON public.guest_arrival_status
         FOR EACH ROW WHEN (false) EXECUTE FUNCTION public.guard_cleaning_price_change()`,
      /gatilho guard_cleaning_price_change diverge/,
    ],
  ] as const)
    it(`${nome} ⇒ erro, nada alterado`, () => {
      restore();
      psql(sql);
      const before = psql(SNAPSHOT);
      expect(tryMigrate()).toMatch(erro);
      expect(psql(SNAPSHOT)).toBe(before);
    });

  it("ao final, restaurada a fotografia, a migration volta a ser no-op", () => {
    restore();
    const before = psql(SNAPSHOT);
    expect(tryMigrate()).toBe("");
    expect(psql(SNAPSHOT)).toBe(before);
    expect(semOid(before)).toBe(semOid(FIXTURE_SIG));
  });
});

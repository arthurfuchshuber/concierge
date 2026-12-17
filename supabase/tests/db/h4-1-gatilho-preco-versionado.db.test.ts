import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ID, P } from "@/lib/__tests__/support/h1-profiles";
import { applyFixture, as, psql, startDb, stopDb, type Actor } from "./harness";

/**
 * H4.1 (F1-05 / DRIFT-02): a migration `20261217060000_h4_1_versiona_gatilho_preco_limpeza.sql` versiona o gatilho de
 * preço da limpeza que já existe em produção. Parecer do GPT (17/12/2026): equivalência com a fixture de produção,
 * idempotência, definição divergente aborta sem mudar nada. H4.1b (2º parecer do GPT): corpo comparado byte a byte
 * (diferença só de espaços também aborta) e ACL de EXECUTE como conjunto exato {dono, service_role}.
 *
 * H4.1b: a fixture é a fotografia de catálogo de PRODUÇÃO de 17/12 (H4.2-DIAG-PROD,
 * `fixtures/guard-cleaning-price-change.production-snapshot-2026-12-17.sql`): corpo com o ramo de INSERT, EXECUTE só
 * do dono/serviço e os gatilhos de UPDATE OF e de INSERT. A migration é aplicada como superusuário (como o titular faz
 * no editor SQL do Lovable).
 */

const MIGRATION = readFileSync(
  join(process.cwd(), "supabase/migrations/20261217060000_h4_1_versiona_gatilho_preco_limpeza.sql"),
  "utf8",
);
const FIXTURE = "guard-cleaning-price-change.production-snapshot-2026-12-17.sql";
const FIXTURE_0712 = "guard-cleaning-price-change.production-snapshot-2026-12-07.sql";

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
 ||' ~ '||
 coalesce((SELECT string_agg(DISTINCT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END, ',')
             FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
            WHERE p.oid = to_regprocedure('public.guard_cleaning_price_change()') AND a.privilege_type = 'EXECUTE'), '-')
 ||' # '||
 coalesce((SELECT pg_get_triggerdef(t.oid)||'|'||t.tgenabled::text||'|'||t.oid FROM pg_trigger t
            WHERE t.tgname = 'guard_cleaning_price_change' AND NOT t.tgisinternal), 'SEM_GATILHO')
 ||' # '||
 coalesce((SELECT pg_get_triggerdef(t.oid)||'|'||t.tgenabled::text||'|'||t.oid FROM pg_trigger t
            WHERE t.tgname = 'guard_cleaning_price_insert' AND NOT t.tgisinternal), 'SEM_GATILHO_INSERT')`;
/** Mesma assinatura sem os oids (para comparar bancos/criações diferentes). */
const semOid = (s: string) => s.replace(/\|\d+( #| ~|$)/g, "$1");

const drop = () =>
  psql(`DROP TRIGGER IF EXISTS guard_cleaning_price_change ON public.guest_arrival_status;
        DROP TRIGGER IF EXISTS guard_cleaning_price_insert ON public.guest_arrival_status;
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
const insertPrice = (uid: string, v: number) =>
  as(
    user(uid),
    `INSERT INTO public.guest_arrival_status (property_id, kind, status, cleaning_price_cents)
       VALUES ('${ID.PROP_A1}', 'checkout', 'pending', ${v})`,
  );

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
    expect(psql(SNAPSHOT)).toBe("SEM_FUNCAO ~ - # SEM_GATILHO # SEM_GATILHO_INSERT");
    expect(tryMigrate()).toBe("");
    expect(semOid(psql(SNAPSHOT))).toBe(semOid(FIXTURE_SIG));
    const again = psql(SNAPSHOT);
    expect(tryMigrate()).toBe("");
    expect(psql(SNAPSHOT)).toBe(again);
  });
  it("só a função existe: a migration cria só os gatilhos", () => {
    psql(`DROP TRIGGER guard_cleaning_price_change ON public.guest_arrival_status;
          DROP TRIGGER guard_cleaning_price_insert ON public.guest_arrival_status`);
    expect(tryMigrate()).toBe("");
    expect(semOid(psql(SNAPSHOT))).toBe(semOid(FIXTURE_SIG));
  });
  it("só o gatilho de INSERT falta: a migration cria só ele", () => {
    psql(`DROP TRIGGER guard_cleaning_price_insert ON public.guest_arrival_status`);
    const fnEUpdate = psql(SNAPSHOT).split(" # ").slice(0, 2).join(" # ");
    expect(tryMigrate()).toBe("");
    const depois = psql(SNAPSHOT);
    expect(depois.split(" # ").slice(0, 2).join(" # ")).toBe(fnEUpdate);
    expect(semOid(depois)).toBe(semOid(FIXTURE_SIG));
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
  it("criação direta (gatilho de INSERT): prestador só com a tarifa oficial; operation_edit livre", () => {
    const ok = insertPrice(P.AGENT_PROVIDER, FULL);
    expect(ok.ok ? "" : ok.error).toBe("");
    const nao = insertPrice(P.AGENT_PROVIDER, 12345);
    expect(nao.ok).toBe(false);
    expect(!nao.ok && nao.error).toMatch(/ERROR:\s+42501: Sem permissão para alterar o valor da limpeza/);
    const livre = insertPrice(P.AGENT_EDIT, 12345);
    expect(livre.ok ? "" : livre.error).toBe("");
  });
  it("EXECUTE da função criada: exatamente dono + service_role (como em produção)", () => {
    expect(psql(SNAPSHOT)).not.toMatch(/~ [^#]*(PUBLIC|anon|authenticated)/);
    expect(psql(SNAPSHOT)).toMatch(/~ [^#]*service_role/);
  });
});

describe("H4.1 · definição divergente: aborta e não muda nada", () => {
  const restore = () => {
    drop();
    applyFixture(FIXTURE);
  };

  it("corpo de 07/12 (sem o ramo de INSERT, 1ª versão do PR #466) ⇒ erro com md5, nada alterado", () => {
    drop();
    applyFixture(FIXTURE_0712);
    psql(`REVOKE EXECUTE ON FUNCTION public.guard_cleaning_price_change() FROM PUBLIC, anon, authenticated`);
    const before = psql(SNAPSHOT);
    expect(tryMigrate()).toMatch(/H4\.1: corpo de guard_cleaning_price_change diverge/);
    expect(psql(SNAPSHOT)).toBe(before);
  });
  it("corpo com comportamento diferente ⇒ erro com md5, função intacta", () => {
    restore();
    psql(`CREATE OR REPLACE FUNCTION public.guard_cleaning_price_change() RETURNS trigger LANGUAGE plpgsql
          SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $f$ BEGIN RETURN NEW; END; $f$`);
    const before = psql(SNAPSHOT);
    expect(tryMigrate()).toMatch(/H4\.1: corpo de guard_cleaning_price_change diverge/);
    expect(psql(SNAPSHOT)).toBe(before);
  });
  it("só espaços/quebras de linha diferentes ⇒ também aborta (byte a byte), nada alterado", () => {
    restore();
    psql(`DO $d$ DECLARE s text; BEGIN
            SELECT prosrc INTO s FROM pg_proc WHERE oid = to_regprocedure('public.guard_cleaning_price_change()');
            EXECUTE 'CREATE OR REPLACE FUNCTION public.guard_cleaning_price_change() RETURNS trigger LANGUAGE plpgsql '
              || 'SECURITY DEFINER SET search_path TO ''public'', ''pg_temp'' AS '
              || quote_literal(replace(s, E'\\n', E'\\n  '));
          END $d$`);
    const before = psql(SNAPSHOT);
    expect(semOid(before)).not.toBe(semOid(FIXTURE_SIG)); // o corpo mudou de fato (md5)
    expect(tryMigrate()).toMatch(/H4\.1: corpo de guard_cleaning_price_change diverge/);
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
      "EXECUTE concedido a authenticated",
      `GRANT EXECUTE ON FUNCTION public.guard_cleaning_price_change() TO authenticated`,
      /ACL de EXECUTE de guard_cleaning_price_change diverge \(atual <dono>:EXECUTE,authenticated:EXECUTE,service_role:EXECUTE/,
    ],
    [
      "EXECUTE concedido a PUBLIC",
      `GRANT EXECUTE ON FUNCTION public.guard_cleaning_price_change() TO PUBLIC`,
      /ACL de EXECUTE de guard_cleaning_price_change diverge \(atual <dono>:EXECUTE,PUBLIC:EXECUTE,service_role:EXECUTE/,
    ],
    [
      "EXECUTE concedido a outro papel (anon)",
      `GRANT EXECUTE ON FUNCTION public.guard_cleaning_price_change() TO anon`,
      /ACL de EXECUTE de guard_cleaning_price_change diverge/,
    ],
    [
      "service_role sem EXECUTE",
      `REVOKE EXECUTE ON FUNCTION public.guard_cleaning_price_change() FROM service_role`,
      /ACL de EXECUTE de guard_cleaning_price_change diverge \(atual <dono>:EXECUTE, esperado/,
    ],
    [
      "service_role com opção de repasse",
      `GRANT EXECUTE ON FUNCTION public.guard_cleaning_price_change() TO service_role WITH GRANT OPTION`,
      /ACL de EXECUTE de guard_cleaning_price_change diverge \(atual <dono>:EXECUTE,service_role:EXECUTE\+repasse/,
    ],
    [
      "gatilho de INSERT também em UPDATE",
      `DROP TRIGGER guard_cleaning_price_insert ON public.guest_arrival_status;
       CREATE TRIGGER guard_cleaning_price_insert BEFORE INSERT OR UPDATE ON public.guest_arrival_status
         FOR EACH ROW EXECUTE FUNCTION public.guard_cleaning_price_change()`,
      /gatilho guard_cleaning_price_insert diverge/,
    ],
    [
      "gatilho de INSERT desabilitado",
      `ALTER TABLE public.guest_arrival_status DISABLE TRIGGER guard_cleaning_price_insert`,
      /gatilho guard_cleaning_price_insert diverge/,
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

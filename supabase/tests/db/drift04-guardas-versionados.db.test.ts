import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ID, P } from "@/lib/__tests__/support/h1-profiles";
import { applyFixture, as, psql, startDb, stopDb } from "./harness";

/**
 * DRIFT-04 (H4.2): a migration `20261217080000_drift04_versiona_guardas_guest_arrival_status.sql` versiona os três
 * guardas de `guest_arrival_status` que existem em produção sem migration. Condições do GPT (17/12/2026): preservar
 * corpo, dono, ACL, SECURITY DEFINER/INVOKER, search_path, eventos, timing, estado e dependências; divergência
 * inesperada ABORTA, nunca corrige em silêncio. A fixture é a fotografia de catálogo de PRODUÇÃO de 17/12.
 */

const MIGRATION = readFileSync(
  join(
    process.cwd(),
    "supabase/migrations/20261217080000_drift04_versiona_guardas_guest_arrival_status.sql",
  ),
  "utf8",
);
const FIXTURE = "guest-arrival-guards-drift04.production-snapshot-2026-12-17.sql";
const FNS = [
  "guard_cleaning_completion_integrity",
  "guard_cleaning_override_integrity",
  "guard_no_show_mark",
];
const TRGS = [
  "trg_cleaning_completion_integrity",
  "trg_cleaning_override_integrity",
  "trg_guard_no_show_mark",
];
const MD5 = {
  guard_cleaning_completion_integrity: "bf8519617ea43e7b59ae59aadffb0dff",
  guard_cleaning_override_integrity: "5c1d25f0b285661b0a70f1a5d289b28c",
  guard_no_show_mark: "3aea2c04f1fc747505287a23e1b8b2fe",
} as const;

const NOSHOW = "a0000000-0000-4000-8000-0000000d0401";
const SEED = `
-- colunas de produção lidas pelo guarda de valor ajustado que o esqueleto do H1 não tem
ALTER TABLE public.guest_arrival_status ADD COLUMN cleaning_price_override_reason text,
  ADD COLUMN cleaning_price_override_by uuid, ADD COLUMN cleaning_price_override_at timestamptz;
INSERT INTO auth.users (id) VALUES ('${P.OWNER_A}'),('${P.AGENT_EDIT}'),('${P.AGENT_NONE}');
INSERT INTO public.properties (id, owner_id) VALUES ('${ID.PROP_A1}', '${P.OWNER_A}');
INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES
  ('${P.OWNER_A}', '${P.AGENT_EDIT}', 'active', 'agent', true),
  ('${P.OWNER_A}', '${P.AGENT_NONE}', 'active', 'agent', true);
INSERT INTO public.account_member_permissions (owner_id, member_user_id, permission, granted) VALUES
  ('${P.OWNER_A}', '${P.AGENT_EDIT}', 'operation_edit', true);
INSERT INTO public.guest_arrival_status (id, property_id, kind, status) VALUES ('${NOSHOW}', '${ID.PROP_A1}', 'checkin', 'no_show');
`;

/** Assinatura das 3 funções + 3 gatilhos (com oids, para provar "nada mudou"). */
const sig = (withOids: boolean) => `
SELECT string_agg(s, E'\\n' ORDER BY s) FROM (
  SELECT p.proname||'|'||md5(p.prosrc)||'|'||l.lanname||'|'||p.prosecdef||'|'||coalesce(array_to_string(p.proconfig,';'),'-')
         ||'|'||p.provolatile::text||'|'||(SELECT string_agg(DISTINCT CASE WHEN a.grantee=0 THEN 'PUBLIC'
             WHEN a.grantee=p.proowner THEN '<dono>' ELSE pg_get_userbyid(a.grantee) END||':'||a.privilege_type
             ||CASE WHEN a.is_grantable THEN '+' ELSE '' END, ',')
           FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a)${withOids ? "||'|'||p.oid" : ""} AS s
    FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
   WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN (${FNS.map((f) => `'${f}'`).join(",")})
  UNION ALL
  SELECT t.tgname||'|'||pg_get_triggerdef(t.oid)||'|'||t.tgenabled::text${withOids ? "||'|'||t.oid" : ""}
    FROM pg_trigger t WHERE t.tgname IN (${TRGS.map((f) => `'${f}'`).join(",")}) AND NOT t.tgisinternal
) x`;

function migrate(sql = MIGRATION): string {
  try {
    psql(sql);
    return "";
  } catch (e) {
    return (e as Error).message;
  }
}
const dropAll = () =>
  psql(
    TRGS.map((t) => `DROP TRIGGER IF EXISTS ${t} ON public.guest_arrival_status;`).join("\n") +
      FNS.map((f) => `DROP FUNCTION IF EXISTS public.${f}();`).join("\n"),
  );
const restore = () => {
  dropAll();
  applyFixture(FIXTURE);
};

let FIXTURE_SIG = "";
let FIXTURE_SIG_NO_OID = "";
beforeAll(() => {
  startDb(SEED);
  applyFixture(FIXTURE);
  FIXTURE_SIG = psql(sig(true));
  FIXTURE_SIG_NO_OID = psql(sig(false));
});
afterAll(() => stopDb());

describe("DRIFT-04 · fixture = fotografia de produção", () => {
  it("md5(prosrc) das 3 funções da fixture é o de produção", () => {
    for (const f of FNS)
      expect(
        psql(`SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('public.${f}()')`),
      ).toBe(MD5[f as keyof typeof MD5]);
  });
  it("produção já tem tudo: a migration não muda nada (mesmos oids)", () => {
    expect(FIXTURE_SIG.split("\n")).toHaveLength(6);
    expect(migrate()).toBe("");
    expect(psql(sig(true))).toBe(FIXTURE_SIG);
  });
  it("idempotente: de novo, nada muda", () => {
    expect(migrate()).toBe("");
    expect(psql(sig(true))).toBe(FIXTURE_SIG);
  });
});

describe("DRIFT-04 · banco sem os guardas (ex.: ambiente novo)", () => {
  it("cria funções e gatilhos iguais aos de produção", () => {
    dropAll();
    expect(psql(sig(false))).toBe("");
    expect(migrate()).toBe("");
    expect(psql(sig(false))).toBe(FIXTURE_SIG_NO_OID);
    restore();
  });
  it("só um gatilho faltando: cria só ele", () => {
    psql(`DROP TRIGGER trg_guard_no_show_mark ON public.guest_arrival_status;`);
    expect(migrate()).toBe("");
    expect(psql(sig(false))).toBe(FIXTURE_SIG_NO_OID);
    restore();
  });
  it("comportamento preservado: quem só vê o imóvel não desfaz o não comparecimento; gestão desfaz", () => {
    const undo = `UPDATE public.guest_arrival_status SET status = 'pending' WHERE id = '${NOSHOW}'`;
    const none = as({ kind: "user", uid: P.AGENT_NONE }, undo);
    expect(none.ok ? "PERMITIDO" : none.error).toMatch(
      /Sem permissão para desfazer o não comparecimento\./,
    );
    expect(as({ kind: "user", uid: P.AGENT_EDIT }, undo).ok).toBe(true);
  });
});

describe("DRIFT-04 · dono conferido também na criação (ressalva do GPT, 17/12)", () => {
  const ROLE = `CREATE ROLE drift_exec NOLOGIN; GRANT USAGE, CREATE ON SCHEMA public TO drift_exec;`;
  const UNROLE = `REVOKE USAGE, CREATE ON SCHEMA public FROM drift_exec; DROP ROLE drift_exec;`;
  const OWNER_CHECK =
    /    -- Dono conferido nos DOIS caminhos[\s\S]*?RAISE EXCEPTION 'DRIFT-04: dono de % é %[^\n]*\n    END IF;\n/;
  const runAs = (sql: string) => migrate(`SET ROLE drift_exec;\n${sql}\nRESET ROLE;`);

  it("executor sem papel privilegiado: cria, confere o dono e ABORTA tudo (nada fica criado)", () => {
    dropAll();
    psql(ROLE);
    try {
      expect(runAs(MIGRATION)).toMatch(/DRIFT-04: dono de guard_no_show_mark é drift_exec/);
      expect(psql(sig(false))).toBe("");
    } finally {
      psql(UNROLE);
      restore();
    }
  });

  it("mutante morto: sem a conferência de dono depois de criar", () => {
    const m = MIGRATION.replace(OWNER_CHECK, "");
    expect(m).not.toBe(MIGRATION);
    dropAll();
    psql(ROLE);
    try {
      // sem a conferência, o executor comum consegue criar as funções com ele mesmo como dono
      // (o gatilho falha por falta de privilégio na tabela, mas a ausência do aborto de dono já fica provada)
      expect(runAs(m)).not.toMatch(/dono de guard_no_show_mark/);
    } finally {
      psql(
        `DROP FUNCTION IF EXISTS public.guard_no_show_mark(); DROP FUNCTION IF EXISTS public.guard_cleaning_completion_integrity(); DROP FUNCTION IF EXISTS public.guard_cleaning_override_integrity();`,
      );
      psql(UNROLE);
      restore();
    }
  });
});

describe("DRIFT-04 · divergência ABORTA sem mudar nada", () => {
  const cases: Array<[string, string, RegExp]> = [
    [
      "corpo com diferença só de espaço",
      `DO $x$ DECLARE s text; BEGIN SELECT prosrc||' ' INTO s FROM pg_proc WHERE oid='public.guard_no_show_mark()'::regprocedure;
       EXECUTE format('CREATE OR REPLACE FUNCTION public.guard_no_show_mark() RETURNS trigger LANGUAGE plpgsql SET search_path TO public, pg_temp AS %L', s); END $x$;`,
      /corpo de guard_no_show_mark diverge/,
    ],
    [
      "SECURITY DEFINER",
      `ALTER FUNCTION public.guard_cleaning_override_integrity() SECURITY DEFINER;`,
      /atributos divergentes em guard_cleaning_override_integrity/,
    ],
    [
      "search_path diferente",
      `ALTER FUNCTION public.guard_cleaning_completion_integrity() SET search_path = public;`,
      /atributos divergentes/,
    ],
    [
      "volatilidade STABLE",
      `ALTER FUNCTION public.guard_no_show_mark() STABLE;`,
      /atributos divergentes/,
    ],
    [
      "EXECUTE revogado de anon",
      `REVOKE EXECUTE ON FUNCTION public.guard_no_show_mark() FROM anon;`,
      /ACL de EXECUTE de guard_no_show_mark diverge/,
    ],
    [
      "EXECUTE revogado de PUBLIC",
      `REVOKE EXECUTE ON FUNCTION public.guard_no_show_mark() FROM PUBLIC;`,
      /ACL de EXECUTE de guard_no_show_mark diverge/,
    ],
    [
      "EXECUTE com repasse",
      `GRANT EXECUTE ON FUNCTION public.guard_cleaning_override_integrity() TO authenticated WITH GRANT OPTION;`,
      /ACL de EXECUTE .* diverge/,
    ],
    [
      "gatilho com outro evento",
      `DROP TRIGGER trg_guard_no_show_mark ON public.guest_arrival_status;
       CREATE TRIGGER trg_guard_no_show_mark BEFORE UPDATE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.guard_no_show_mark();`,
      /gatilho trg_guard_no_show_mark diverge/,
    ],
    [
      "gatilho desabilitado",
      `ALTER TABLE public.guest_arrival_status DISABLE TRIGGER trg_cleaning_override_integrity;`,
      /gatilho trg_cleaning_override_integrity diverge/,
    ],
    [
      "gatilho com WHEN",
      `DROP TRIGGER trg_cleaning_completion_integrity ON public.guest_arrival_status;
       CREATE TRIGGER trg_cleaning_completion_integrity BEFORE INSERT OR UPDATE ON public.guest_arrival_status FOR EACH ROW
         WHEN (NEW.kind = 'checkout') EXECUTE FUNCTION public.guard_cleaning_completion_integrity();`,
      /gatilho trg_cleaning_completion_integrity diverge/,
    ],
    [
      "gatilho chamando outra função",
      `DROP TRIGGER trg_guard_no_show_mark ON public.guest_arrival_status;
       CREATE TRIGGER trg_guard_no_show_mark BEFORE DELETE OR UPDATE ON public.guest_arrival_status FOR EACH ROW
         EXECUTE FUNCTION public.guard_cleaning_override_integrity();`,
      /gatilho trg_guard_no_show_mark diverge/,
    ],
    [
      "gatilho por instrução (não por linha)",
      `DROP TRIGGER trg_cleaning_override_integrity ON public.guest_arrival_status;
       CREATE TRIGGER trg_cleaning_override_integrity BEFORE INSERT OR UPDATE ON public.guest_arrival_status FOR EACH STATEMENT
         EXECUTE FUNCTION public.guard_cleaning_override_integrity();`,
      /gatilho trg_cleaning_override_integrity diverge/,
    ],
    [
      "dono não privilegiado",
      `ALTER FUNCTION public.guard_no_show_mark() OWNER TO authenticated;`,
      /dono de guard_no_show_mark é authenticated/,
    ],
  ];
  for (const [name, setup, err] of cases)
    it(name, () => {
      psql(setup);
      const before = psql(sig(true));
      expect(migrate()).toMatch(err);
      expect(psql(sig(true))).toBe(before);
      restore();
      expect(migrate()).toBe("");
    });
});

describe("DRIFT-04 · mutantes (cada um precisa ser reprovado)", () => {
  // [nome, mutação, estado de partida que a migration correta recusa (ou cria certo)]
  const mutants: Array<[string, (s: string) => string, string]> = [
    [
      "sem comparar o corpo",
      (s) => s.replace("IF p.prosrc IS DISTINCT FROM f.corpo THEN", "IF false THEN"),
      `DO $x$ DECLARE s text; BEGIN SELECT prosrc||' ' INTO s FROM pg_proc WHERE oid='public.guard_no_show_mark()'::regprocedure;
       EXECUTE format('CREATE OR REPLACE FUNCTION public.guard_no_show_mark() RETURNS trigger LANGUAGE plpgsql SET search_path TO public, pg_temp AS %L', s); END $x$;`,
    ],
    [
      "sem checar SECURITY DEFINER",
      (s) => s.replace("OR p.prosecdef OR", "OR"),
      `ALTER FUNCTION public.guard_no_show_mark() SECURITY DEFINER;`,
    ],
    [
      "sem checar a ACL",
      (s) => s.replace("IF v_acl IS DISTINCT FROM", "IF false AND v_acl IS DISTINCT FROM"),
      `REVOKE EXECUTE ON FUNCTION public.guard_no_show_mark() FROM anon;`,
    ],
    [
      "ACL ignorando repasse",
      (s) => s.replace("CASE WHEN a.is_grantable THEN '+repasse' ELSE '' END", "''"),
      `GRANT EXECUTE ON FUNCTION public.guard_no_show_mark() TO authenticated WITH GRANT OPTION;`,
    ],
    [
      "sem checar o tipo do gatilho",
      (s) => s.replace("OR t.tgtype <> f.tipo ", ""),
      `DROP TRIGGER trg_guard_no_show_mark ON public.guest_arrival_status;
       CREATE TRIGGER trg_guard_no_show_mark BEFORE UPDATE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.guard_no_show_mark();`,
    ],
    [
      "sem checar habilitado",
      (s) => s.replace(" OR t.tgenabled <> 'O'", ""),
      `ALTER TABLE public.guest_arrival_status DISABLE TRIGGER trg_guard_no_show_mark;`,
    ],
    [
      "criação sem GRANT",
      (s) => s.replace(/      EXECUTE format\('GRANT EXECUTE[^\n]*\n/, ""),
      TRGS.map((t) => `DROP TRIGGER IF EXISTS ${t} ON public.guest_arrival_status;`).join("\n") +
        FNS.map((f) => `DROP FUNCTION IF EXISTS public.${f}();`).join("\n"),
    ],
    [
      "criação SECURITY DEFINER",
      (s) =>
        s.replace(
          "RETURNS trigger LANGUAGE plpgsql SET search_path",
          "RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path",
        ),
      TRGS.map((t) => `DROP TRIGGER IF EXISTS ${t} ON public.guest_arrival_status;`).join("\n") +
        FNS.map((f) => `DROP FUNCTION IF EXISTS public.${f}();`).join("\n"),
    ],
  ];
  for (const [name, mutate, setup] of mutants)
    it(`mutante morto: ${name}`, () => {
      const m = mutate(MIGRATION);
      expect(m).not.toBe(MIGRATION);
      const run = (sql: string) => {
        psql(setup);
        try {
          const err = migrate(sql);
          return { ok: err === "", sig: psql(sig(false)) };
        } finally {
          restore();
        }
      };
      const mut = run(m);
      const ref = run(MIGRATION);
      // morto = resultado observável diferente da migration correta no mesmo estado de partida
      const killed = mut.ok !== ref.ok || mut.sig !== ref.sig;
      expect(killed).toBe(true);
      expect(migrate()).toBe("");
    });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, psql, psqlNotices, startDb, stopDb } from "./harness";

/**
 * H4-TRUNCATE-REVOKE: `20261217090000_h4_truncate_revoke_anon_authenticated.sql`.
 * Oráculo (DESENHO-H4-TRUNCATE-REVOKE + condições C1–C8 do GPT, 17/12/2026): compara privilégios EFETIVOS
 * (has_table_privilege: concessão direta, PUBLIC e herança) de TODAS as tabelas de public antes e depois; a única
 * diferença permitida é TRUNCATE de anon/authenticated. Os privilégios padrão do papel postgres reproduzem os de
 * produção (arwdDxtm para anon, authenticated e service_role; ar para sandbox_exec) e os do supabase_admin também,
 * para provar a limitação C2 sem contorná-la.
 */

const MIGRATION_FILE = join(
  process.cwd(),
  "supabase/migrations/20261217090000_h4_truncate_revoke_anon_authenticated.sql",
);
const MIGRATION = () => readFileSync(MIGRATION_FILE, "utf8");

const ROLES = ["PUBLIC", "anon", "authenticated", "service_role", "postgres", "sandbox_exec"];
/** MAINTAIN só existe a partir do PostgreSQL 17 (produção: 17.6). */
let PRIVS = ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"];

const SETUP = `
CREATE ROLE sandbox_exec NOLOGIN;
CREATE ROLE supabase_admin NOLOGIN;
GRANT USAGE, CREATE ON SCHEMA public TO supabase_admin;
GRANT USAGE ON SCHEMA public TO sandbox_exec;
-- privilégios padrão como em produção (pg_default_acl de 17/12)
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT INSERT, SELECT ON TABLES TO sandbox_exec;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO sandbox_exec;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
-- variedade de tabelas como em produção
CREATE TABLE public.h4tr_padrao (id int PRIMARY KEY, nome text);                 -- anon e authenticated com TRUNCATE
CREATE TABLE public.h4tr_so_auth (id int PRIMARY KEY);                            -- anon já revogado
REVOKE ALL ON public.h4tr_so_auth FROM anon;
CREATE TABLE public.h4tr_sem_truncate (id int PRIMARY KEY);                       -- já sem TRUNCATE (como as fiscais)
REVOKE TRUNCATE ON public.h4tr_sem_truncate FROM anon, authenticated;
CREATE TABLE public.h4tr_coluna (id int PRIMARY KEY, a text, b text);             -- ACL de coluna (como a S2)
REVOKE UPDATE ON public.h4tr_coluna FROM authenticated;
GRANT UPDATE (a) ON public.h4tr_coluna TO authenticated;
CREATE TABLE public.h4tr_part (id int, d date) PARTITION BY RANGE (d);            -- particionada
CREATE TABLE public.h4tr_part_2026 PARTITION OF public.h4tr_part FOR VALUES FROM ('2026-01-01') TO ('2027-01-01');
CREATE TABLE public.h4tr_publico (id int);                                        -- concessão a PUBLIC (não deve mudar)
GRANT SELECT ON public.h4tr_publico TO PUBLIC;
CREATE SEQUENCE public.h4tr_seq;
CREATE FUNCTION public.h4tr_fn() RETURNS int LANGUAGE sql AS 'SELECT 1';
CREATE SCHEMA h4tr_outro;
CREATE TABLE h4tr_outro.t (id int);
GRANT ALL ON h4tr_outro.t TO anon, authenticated;
INSERT INTO public.h4tr_padrao VALUES (1, 'x');
`;

/** Privilégio efetivo: tabela|papel|privilégio=t/f para todas as tabelas (r,p) de public e de h4tr_outro. */
const SNAPSHOT_SQL = () => `
SELECT string_agg(n.nspname || '.' || c.relname || '|' || r || '|' || p || '=' ||
  CASE WHEN r = 'PUBLIC' THEN (SELECT count(*) > 0 FROM aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
                                WHERE a.grantee = 0 AND a.privilege_type = p)::text
       ELSE has_table_privilege(r, c.oid, p)::text END, E'\\n' ORDER BY 1)
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace,
     unnest(ARRAY[${ROLES.map((r) => `'${r}'`).join(",")}]) r, unnest(ARRAY[${PRIVS.map((p) => `'${p}'`).join(",")}]) p
WHERE n.nspname IN ('public', 'h4tr_outro') AND c.relkind IN ('r', 'p')`;

const COLUMN_ACL_SQL = `
SELECT coalesce(string_agg(c.relname || '.' || a.attname || '=' || a.attacl::text, E'\\n' ORDER BY 1), '')
FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND a.attacl IS NOT NULL`;

const DEFAULT_ACL_SQL = `
SELECT string_agg(pg_get_userbyid(d.defaclrole) || '|' || coalesce(n.nspname, '*') || '|' || d.defaclobjtype::text || '|' ||
  d.defaclacl::text, E'\\n' ORDER BY 1)
FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace`;

const snap = () => psql(SNAPSHOT_SQL()).trim();
const toMap = (s: string) =>
  new Map(
    s.split("\n").map((l) => {
      const [k, v] = l.split("=");
      return [k!, v!] as const;
    }),
  );

let before = "";
let beforeColumns = "";
let beforeDefaults = "";

let migrationError = "";

function applyMigration(): string {
  try {
    psql(MIGRATION());
    return "";
  } catch (e) {
    return (e as Error).message;
  }
}

beforeAll(() => {
  startDb(SETUP);
  if (Number(psql("SHOW server_version_num")) >= 170000) PRIVS = [...PRIVS, "MAINTAIN"];
  before = snap();
  beforeColumns = psql(COLUMN_ACL_SQL).trim();
  beforeDefaults = psql(DEFAULT_ACL_SQL).trim();
  migrationError = applyMigration();
});
afterAll(() => stopDb());

describe("H4-TRUNCATE-REVOKE — tabelas existentes", () => {
  it("a migration aplica sem erro (as pós-condições do bloco passam)", () => {
    expect(migrationError).toBe("");
  });

  it("O1/C4: a única diferença é TRUNCATE de anon/authenticated que antes era verdadeiro", () => {
    const a = toMap(before);
    const b = toMap(snap());
    expect([...b.keys()].sort()).toEqual([...a.keys()].sort());
    const diff = [...a.keys()].filter((k) => a.get(k) !== b.get(k)).sort();
    const expected = [...a.keys()]
      .filter(
        (k) => /^public\.[^|]+\|(anon|authenticated)\|TRUNCATE$/.test(k) && a.get(k) === "true",
      )
      .sort();
    expect(expected.length).toBeGreaterThanOrEqual(8);
    expect(diff).toEqual(expected);
  });

  it("O2: nenhuma tabela de public com TRUNCATE efetivo para anon/authenticated", () => {
    const left = psql(`
      SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace, unnest(ARRAY['anon','authenticated']) r
      WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND has_table_privilege(r, c.oid, 'TRUNCATE')`).trim();
    expect(left).toBe("0");
  });

  it("O3: service_role e postgres mantêm TRUNCATE onde tinham; sandbox_exec e PUBLIC inalterados", () => {
    const a = toMap(before);
    const b = toMap(snap());
    for (const k of a.keys()) {
      if (/\|(service_role|postgres|sandbox_exec|PUBLIC)\|/.test(k))
        expect(`${k}=${b.get(k)}`).toBe(`${k}=${a.get(k)}`);
    }
    expect(a.get("public.h4tr_padrao|service_role|TRUNCATE")).toBe("true");
  });

  it("outros esquemas não são tocados", () => {
    expect(toMap(snap()).get("h4tr_outro.t|authenticated|TRUNCATE")).toBe("true");
  });

  it("ACLs de coluna inalteradas (S2 e afins)", () => {
    expect(psql(COLUMN_ACL_SQL).trim()).toBe(beforeColumns);
  });

  it("efetivo: authenticated e anon não conseguem TRUNCATE; service_role consegue", () => {
    for (const actor of [
      { kind: "user", uid: "00000000-0000-4000-8000-000000000001" },
      { kind: "anon" },
    ] as const) {
      const r = as(actor, "TRUNCATE public.h4tr_padrao");
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/permission denied/i);
    }
    expect(as({ kind: "service_role" }, "TRUNCATE public.h4tr_padrao").ok).toBe(true);
  });
});

describe("H4-TRUNCATE-REVOKE — privilégios padrão (tabelas futuras)", () => {
  it("O4/C5: tabela criada depois pelo postgres nasce sem TRUNCATE e com os demais padrões iguais", () => {
    psql("CREATE TABLE public.h4tr_nova (id int)");
    const m = toMap(snap());
    for (const r of ["anon", "authenticated"]) {
      expect(m.get(`public.h4tr_nova|${r}|TRUNCATE`)).toBe("false");
      for (const p of PRIVS.filter((x) => x !== "TRUNCATE")) {
        expect(`${r}|${p}=${m.get(`public.h4tr_nova|${r}|${p}`)}`).toBe(
          `${r}|${p}=${m.get(`public.h4tr_padrao|${r}|${p}`)}`,
        );
      }
    }
    for (const p of PRIVS) {
      for (const r of ["service_role", "sandbox_exec"]) {
        expect(`${r}|${p}=${m.get(`public.h4tr_nova|${r}|${p}`)}`).toBe(
          `${r}|${p}=${m.get(`public.h4tr_padrao|${r}|${p}`)}`,
        );
      }
    }
    expect(m.get("public.h4tr_nova|service_role|TRUNCATE")).toBe("true");
    psql("DROP TABLE public.h4tr_nova");
  });

  it("O5: padrões de sequências, funções e de outros donos/esquemas inalterados; só o D sai de anon/authenticated", () => {
    const a = beforeDefaults.split("\n");
    const b = psql(DEFAULT_ACL_SQL).trim().split("\n");
    expect(b.length).toBe(a.length);
    const changed = b.filter((l) => !a.includes(l));
    expect(changed).toHaveLength(1);
    const line = changed[0]!;
    expect(line.startsWith("postgres|public|r|")).toBe(true);
    const old = a.find((l) => l.startsWith("postgres|public|r|"))!;
    expect(old.replace(/(anon|authenticated)=arwdD/g, "$1=arwd")).toBe(line);
  });

  it("C2: limitação explícita — tabela criada pelo supabase_admin ainda nasce com TRUNCATE (não contornada)", () => {
    psql("SET ROLE supabase_admin; CREATE TABLE public.h4tr_plataforma (id int); RESET ROLE;");
    const m = toMap(snap());
    expect(m.get("public.h4tr_plataforma|authenticated|TRUNCATE")).toBe("true");
    psql("DROP TABLE public.h4tr_plataforma");
  });
});

describe("H4-TRUNCATE-REVOKE — idempotência", () => {
  it("O6: aplicar de novo não muda nada", () => {
    const s1 = snap();
    const d1 = psql(DEFAULT_ACL_SQL).trim();
    expect(applyMigration()).toBe("");
    expect(snap()).toBe(s1);
    expect(psql(DEFAULT_ACL_SQL).trim()).toBe(d1);
  });

  it("a migration só contém REVOKE TRUNCATE e o ALTER DEFAULT PRIVILEGES do postgres em public", () => {
    const stmts = MIGRATION()
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => /^(REVOKE|GRANT|ALTER)\b/i.test(l));
    expect(stmts).toEqual([
      "REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon, authenticated;",
      "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE TRUNCATE ON TABLES FROM anon, authenticated;",
    ]);
  });

  it("pós-condição: TRUNCATE herdado de outro papel aborta o bloco inteiro (nada parcial)", () => {
    psql(`CREATE ROLE h4tr_herdado NOLOGIN; GRANT TRUNCATE ON public.h4tr_padrao TO h4tr_herdado;
          GRANT h4tr_herdado TO authenticated; GRANT TRUNCATE ON public.h4tr_so_auth TO anon;`);
    const err = applyMigration();
    expect(err).toMatch(/H4-TRUNCATE-REVOKE: \d+ concessões de TRUNCATE efetivo restaram/);
    // atomicidade: o REVOKE do bloco que abortou não ficou aplicado
    expect(toMap(snap()).get("public.h4tr_so_auth|anon|TRUNCATE")).toBe("true");
    psql(`REVOKE h4tr_herdado FROM authenticated; DROP OWNED BY h4tr_herdado; DROP ROLE h4tr_herdado;
          REVOKE TRUNCATE ON public.h4tr_so_auth FROM anon;`);
    expect(applyMigration()).toBe("");
  });

  it("pós-condição: TRUNCATE concedido direto a PUBLIC aborta o bloco inteiro (nada parcial)", () => {
    // TRUNCATE a PUBLIC numa tabela de public + TRUNCATE de anon noutra tabela (que o bloco revogaria).
    psql(`GRANT TRUNCATE ON public.h4tr_sem_truncate TO PUBLIC;
          GRANT TRUNCATE ON public.h4tr_so_auth TO anon;`);
    const viaPublic = toMap(snap());
    expect(viaPublic.get("public.h4tr_sem_truncate|anon|TRUNCATE")).toBe("true");
    expect(viaPublic.get("public.h4tr_sem_truncate|authenticated|TRUNCATE")).toBe("true");
    const err = applyMigration();
    // a pós-condição detecta o privilégio efetivo vindo de PUBLIC
    expect(err).toMatch(/H4-TRUNCATE-REVOKE: \d+ concessões de TRUNCATE efetivo restaram/);
    // atomicidade: o REVOKE da outra tabela e o ALTER DEFAULT PRIVILEGES não ficaram aplicados
    const depois = toMap(snap());
    expect(depois.get("public.h4tr_so_auth|anon|TRUNCATE")).toBe("true");
    expect(depois.get("public.h4tr_sem_truncate|anon|TRUNCATE")).toBe("true");
    expect(depois.get("public.h4tr_sem_truncate|PUBLIC|TRUNCATE")).toBe("true");
    // retirada a concessão de teste, a migration passa e revoga o que faltava
    psql("REVOKE TRUNCATE ON public.h4tr_sem_truncate FROM PUBLIC");
    expect(applyMigration()).toBe("");
    const fim = toMap(snap());
    expect(fim.get("public.h4tr_so_auth|anon|TRUNCATE")).toBe("false");
    expect(fim.get("public.h4tr_sem_truncate|anon|TRUNCATE")).toBe("false");
    expect(fim.get("public.h4tr_sem_truncate|authenticated|TRUNCATE")).toBe("false");
    expect(fim.get("public.h4tr_sem_truncate|PUBLIC|TRUNCATE")).toBe("false");
  });

  it("C2: tabela de public do supabase_admin gera aviso (não aborta)", () => {
    psql("SET ROLE supabase_admin; CREATE TABLE public.h4tr_plataforma2 (id int); RESET ROLE;");
    psql("REVOKE TRUNCATE ON public.h4tr_plataforma2 FROM anon, authenticated");
    expect(psqlNotices(MIGRATION())).toMatch(/1 tabela\(s\) de public pertencem a supabase_admin/);
    psql("DROP TABLE public.h4tr_plataforma2");
  });
});

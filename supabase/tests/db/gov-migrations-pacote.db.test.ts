import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ID, P } from "@/lib/__tests__/support/h1-profiles";
// @ts-expect-error módulo .mjs sem tipos
import { buildPackage, cliStatements, topLevelStatementCount } from "../../../tools/migrations/pacote-aplicacao.mjs";
import { applyFixture, psql, psqlNotices, startDb, stopDb } from "./harness";

/**
 * GOV-MIGRATIONS-01.3 (P2): o pacote de aplicação aplica a migration e registra a versão no histórico do Supabase
 * num ÚNICO comando (atômico por construção), gravando o mesmo que `supabase migration repair --status applied`.
 *
 * Referência do CLI: `supabase migration repair <v> --status applied` (CLI 3.6.0) contra um PostgreSQL local com a
 * MESMA estrutura de `supabase_migrations.schema_migrations` de produção (version PK, statements, name, created_by,
 * idempotency_key UNIQUE, rollback; sem defaults nem gatilhos). Resultado do CLI, por arquivo: 1 statement, com estes
 * md5, e created_by/idempotency_key/rollback nulos.
 */
const CLI_MD5: Record<string, string> = {
  "20261217060000_h4_1_versiona_gatilho_preco_limpeza.sql": "c9221a16554c6fc049a88fca3064de56",
  "20261217070000_h3c_s2_guide_access_logs_update_por_coluna.sql": "0e1cd8ba4936119ae6ba6b834b0039d8",
  "20261217080000_drift04_versiona_guardas_guest_arrival_status.sql": "ac93bbe9d5964b8f6ddf77117cdf2b08",
};
const S2 = join(process.cwd(), "supabase/migrations/20261217070000_h3c_s2_guide_access_logs_update_por_coluna.sql");

const HIST = `CREATE SCHEMA supabase_migrations;
CREATE TABLE supabase_migrations.schema_migrations (
  version text PRIMARY KEY, statements text[], name text, created_by text, idempotency_key text UNIQUE, rollback text[]);`;
const ROW = `SELECT coalesce((SELECT version||'|'||name||'|'||cardinality(statements)||'|'||md5(statements[1])||'|'||
  coalesce(created_by,'∅')||'|'||coalesce(idempotency_key,'∅')||'|'||coalesce(rollback::text,'∅')
  FROM supabase_migrations.schema_migrations WHERE version = '20261217070000'), 'SEM_REGISTRO')`;
const PRIVS = `SELECT CASE WHEN has_table_privilege('authenticated','public.guide_access_logs','UPDATE') THEN 'TABELA'
  ELSE coalesce((SELECT string_agg(attname, ',' ORDER BY attname) FROM pg_attribute WHERE attrelid='public.guide_access_logs'::regclass
    AND attnum > 0 AND NOT attisdropped AND has_column_privilege('authenticated','public.guide_access_logs',attname,'UPDATE')),'-') END`;

function run(sql: string): string {
  try {
    psql(sql);
    return "";
  } catch (e) {
    return (e as Error).message;
  }
}

beforeAll(() => {
  startDb(`INSERT INTO public.properties (id, owner_id) VALUES ('${ID.PROP_A1}', '${P.OWNER_A}');`);
  applyFixture("guide-access-logs.versionado-2026-07-24.sql");
  psql(HIST);
});
afterAll(() => stopDb());

describe("GOV-MIGRATIONS-01.3 · correspondência com o CLI", () => {
  for (const [file, md5] of Object.entries(CLI_MD5))
    it(`${file}: 1 comando e statements igual ao que o CLI grava`, async () => {
      const { readFileSync } = await import("node:fs");
      const { createHash } = await import("node:crypto");
      const sql = readFileSync(join(process.cwd(), "supabase/migrations", file), "utf8");
      expect(topLevelStatementCount(sql)).toBe(1);
      const st = cliStatements(sql);
      expect(st).toHaveLength(1);
      expect(createHash("md5").update(st[0]).digest("hex")).toBe(md5);
    });

  it("recusa arquivo de vários comandos e arquivo com BEGIN/COMMIT", () => {
    expect(() => buildPackage("/x/20990101000000_a.sql", "create table a(i int); create table b(i int);")).toThrow(
      /UM comando/,
    );
    expect(() => buildPackage("/x/20990101000000_a.sql", "BEGIN")).toThrow(/controle de transação/);
    expect(() => buildPackage("/x/sem_versao.sql", "select 1")).toThrow(/fora do padrão/);
  });

  it("ponto e vírgula dentro de dollar quote, texto e comentário não conta como comando", () => {
    expect(topLevelStatementCount("-- a; b\nDO $x$ BEGIN PERFORM 1; END $x$;\n")).toBe(1);
    expect(topLevelStatementCount("select ';' /* ; */;")).toBe(1);
  });
});

describe("GOV-MIGRATIONS-01.3 · pacote atômico (H3-c S2 como exemplo)", () => {
  const pkg = () => buildPackage(S2).sql as string;

  it("histórico divergente para a versão: ABORTA, migration não roda e histórico fica como estava", () => {
    psql(`INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
          VALUES ('20261217070000', 'h3c_s2_guide_access_logs_update_por_coluna', ARRAY['outro conteúdo']);`);
    const before = psql(ROW);
    expect(run(pkg())).toMatch(/já está no histórico com conteúdo diferente/);
    expect(psql(PRIVS)).toBe("TABELA");
    expect(psql(ROW)).toBe(before);
    psql(`DELETE FROM supabase_migrations.schema_migrations WHERE version = '20261217070000';`);
  });

  it("migration que aborta: nada é registrado e nada muda", () => {
    psql(`CREATE ROLE pacote_herda NOLOGIN; GRANT UPDATE ON public.guide_access_logs TO pacote_herda; GRANT pacote_herda TO authenticated;`);
    expect(run(pkg())).toMatch(/H3-c S2: authenticated ainda tem UPDATE na tabela inteira/);
    expect(psql(ROW)).toBe("SEM_REGISTRO");
    psql(`REVOKE pacote_herda FROM authenticated; REVOKE ALL ON public.guide_access_logs FROM pacote_herda; DROP ROLE pacote_herda;`);
    expect(psql(PRIVS)).toBe("TABELA");
  });

  it("primeira aplicação: aplica E registra exatamente o que o CLI registraria", () => {
    expect(run(pkg())).toBe("");
    expect(psql(PRIVS)).toBe("guest_arrival_time");
    expect(psql(ROW)).toBe(
      `20261217070000|h3c_s2_guide_access_logs_update_por_coluna|1|${CLI_MD5["20261217070000_h3c_s2_guide_access_logs_update_por_coluna.sql"]}|∅|∅|∅`,
    );
  });

  it("segunda aplicação (já registrada, mesmo conteúdo): NÃO executa de novo, avisa e não duplica", () => {
    // Prova observável de não-reexecução: devolve o UPDATE da tabela inteira; se a migration rodasse de novo, ela o
    // retiraria (REVOKE). O pacote tem de deixar tudo como está e só avisar "já registrada e compatível".
    psql(`GRANT UPDATE ON public.guide_access_logs TO authenticated;`);
    const before = psql(ROW);
    const out = psqlNotices(pkg());
    expect(out).toMatch(/já registrada e compatível/);
    expect(out).not.toMatch(/aplicada e registrada/);
    expect(psql(PRIVS)).toBe("TABELA");
    expect(psql(ROW)).toBe(before);
    expect(psql(`SELECT count(*) FROM supabase_migrations.schema_migrations`)).toBe("1");
    psql(`REVOKE UPDATE ON public.guide_access_logs FROM authenticated; GRANT UPDATE (guest_arrival_time) ON public.guide_access_logs TO authenticated;`);
    expect(psql(PRIVS)).toBe("guest_arrival_time");
  });

  it("o pacote é um único comando", () => {
    expect(topLevelStatementCount(pkg())).toBe(1);
  });
});

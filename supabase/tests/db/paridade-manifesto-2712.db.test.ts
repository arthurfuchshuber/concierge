import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error módulo .mjs de ferramenta, sem tipos
import { gerarConsulta } from "../../../tools/migrations/gerar-consulta-v2.mjs";
// @ts-expect-error módulo .mjs de ferramenta, sem tipos
import { subirPostgresDeTeste } from "../../../tools/migrations/gerar-referencia-6.mjs";
// @ts-expect-error módulo .mjs de ferramenta, sem tipos
import { classify } from "../../../tools/migrations/paridade.mjs";
// @ts-expect-error módulo .mjs de ferramenta, sem tipos
import { ESQUELETO_SQL, VERSOES } from "../../../tools/migrations/registro-6-versoes.mjs";

/**
 * GOV-MIGRATIONS-01.4: as entradas do manifesto para as migrations de 26 e 27/12, contra Postgres real e efêmero em que os
 * PRÓPRIOS arquivos foram aplicados. Com tudo no lugar cada uma sai "consistente"; cada mudança por fora vira "drift".
 */
const DIR = join(process.cwd(), "supabase/migrations");
const DOSSIE = "20261227001500_dossie_gravacao_com_permissao";
const COBERTAS = ["20261226174500", "20261226180000", "20261226200000", "20261227001500"];
const inteiro = JSON.parse(readFileSync("tools/migrations/paridade-manifesto.json", "utf8"));
const manifest = { migrations: inteiro.migrations.filter((e: { version: string }) => COBERTAS.includes(e.version)) };

const ANTES_DO_DOSSIE = `
CREATE TYPE public.app_role AS ENUM ('admin');
CREATE TYPE public.member_permission AS ENUM ('library_edit');
CREATE FUNCTION public.has_role(_u uuid, _r public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION public.has_member_permission(_u uuid, _o uuid, _p public.member_permission) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE TABLE public.property_playbook_entries (id uuid PRIMARY KEY, property_id uuid NOT NULL);
ALTER TABLE public.property_playbook_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY property_playbook_entries_access ON public.property_playbook_entries FOR ALL
  USING (public.user_can_access_property(auth.uid(), property_id)) WITH CHECK (public.user_can_access_property(auth.uid(), property_id));
CREATE SCHEMA supabase_migrations;
CREATE TABLE supabase_migrations.schema_migrations (version text PRIMARY KEY);
INSERT INTO supabase_migrations.schema_migrations VALUES ${COBERTAS.map((v) => `('${v}')`).join(", ")};
`;

let pg: { base: string; psql: (sql: string) => string; psqlArquivo: (p: string) => string; parar: () => void };

/** Estado de cada versão depois de `mudanca`, desfeita em seguida. */
function estados(mudanca = ""): Record<string, string> {
  const { corpo } = gerarConsulta(manifest);
  const out = pg.psql(`BEGIN; ${mudanca}; ${corpo.replace(/;\s*$/, "")}; ROLLBACK;`);
  const linha = out.split("\n").find((l) => l.startsWith("{")) as string;
  const snapshot = JSON.parse(linha);
  const files = [...VERSOES.map(([, b]: [string, string]) => `${b}.sql`), `${DOSSIE}.sql`];
  const r = classify({ manifest, files, registered: snapshot.registered_versions, snapshot });
  return Object.fromEntries(r.map((x: { version: string; estado: string }) => [x.version, x.estado]));
}
const TUDO_CERTO = Object.fromEntries(COBERTAS.map((v) => [v, "consistente"]));

beforeAll(() => {
  pg = subirPostgresDeTeste(process.env.PG_BIN ?? "/usr/lib/postgresql/16/bin");
  const esq = join(pg.base, "esqueleto-2712.sql");
  writeFileSync(esq, ESQUELETO_SQL + ANTES_DO_DOSSIE);
  chmodSync(esq, 0o644);
  pg.psqlArquivo(esq);
  for (const [, base] of VERSOES) pg.psqlArquivo(join(DIR, `${base}.sql`));
  pg.psqlArquivo(join(DIR, `${DOSSIE}.sql`));
}, 120_000);
afterAll(() => pg?.parar());

describe("manifesto de 26 e 27/12 contra os próprios arquivos aplicados", () => {
  it("tudo no lugar: as quatro saem consistentes", () => {
    expect(estados()).toEqual(TUDO_CERTO);
  });

  it.each([
    ["20261226174500", "GRANT EXECUTE ON FUNCTION public.guest_ai_reserve_handoff(uuid, integer, numeric, numeric, numeric) TO authenticated"],
    ["20261226180000", "DROP INDEX public.channel_statement_entries_code_idx"],
    ["20261226180000", "GRANT SELECT ON public.channel_statement TO authenticated"],
    ["20261226200000", "GRANT EXECUTE ON FUNCTION public.reservation_listings(uuid[], date, date) TO anon"],
    ["20261226200000", "ALTER FUNCTION public.reservation_listings(uuid[], date, date) SECURITY INVOKER"],
    ["20261227001500", "DROP POLICY property_playbook_entries_delete ON public.property_playbook_entries"],
    ["20261227001500", "CREATE POLICY property_playbook_entries_access ON public.property_playbook_entries FOR ALL USING (true)"],
    ["20261227001500", "ALTER POLICY property_playbook_entries_update ON public.property_playbook_entries WITH CHECK (true)"],
  ])("%s: mudança por fora aparece só nela (%s)", (versao, mudanca) => {
    expect(estados(mudanca)).toEqual({ ...TUDO_CERTO, [versao]: "drift" });
  });
});

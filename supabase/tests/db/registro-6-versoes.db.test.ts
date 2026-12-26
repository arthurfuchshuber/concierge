import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error módulo .mjs de ferramenta, sem tipos
import { gerarReferencia6, subirPostgresDeTeste } from "../../../tools/migrations/gerar-referencia-6.mjs";
// @ts-expect-error módulo .mjs de ferramenta, sem tipos
import { buildRegistro6, ESQUELETO_SQL, VERSOES } from "../../../tools/migrations/registro-6-versoes.mjs";

/**
 * Registro único das 6 versões de 26/12 aplicadas em produção sem registro (140000, 150000, 161022, 174500, 180000, 200000).
 * Contra Postgres real e efêmero: com os objetos certos registra as 6; qualquer divergência aborta sem registro parcial;
 * repetir não muda nada; versão já registrada com conteúdo diferente aborta; "statements" só guarda arquivo e SHA-256.
 */
const DIR = join(process.cwd(), "supabase/migrations");
const REF = JSON.parse(readFileSync(join(process.cwd(), "tools/migrations/registro-6-referencia-pg17.json"), "utf8"));
const SQL: string = buildRegistro6(DIR, REF);
const VERS: string[] = VERSOES.map(([v]: [string]) => v);

type Pg = { base: string; psql: (sql: string, db?: string) => string; psqlArquivo: (p: string, db?: string) => string; parar: () => void };
let pg: Pg;
let n = 0;

const HIST = `CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE supabase_migrations.schema_migrations (version text PRIMARY KEY, statements text[], name text, created_by text, idempotency_key text UNIQUE, rollback text[]);`;

beforeAll(() => {
  pg = subirPostgresDeTeste(process.env.PG_BIN ?? "/usr/lib/postgresql/16/bin");
  pg.psql("CREATE DATABASE modelo");
  const esq = join(pg.base, "esq6.sql");
  writeFileSync(esq, ESQUELETO_SQL + HIST);
  chmodSync(esq, 0o644);
  pg.psqlArquivo(esq, "modelo");
  for (const [, base] of VERSOES) pg.psqlArquivo(join(DIR, `${base}.sql`), "modelo");
  pg.psql("ALTER DATABASE modelo IS_TEMPLATE true");
}, 120_000);
afterAll(() => pg?.parar());

/** Banco novo por teste, copiado do modelo: um estado quebrado nunca vaza para o seguinte. */
const novoBanco = (): string => {
  const db = `t${++n}`;
  pg.psql(`CREATE DATABASE ${db} TEMPLATE modelo`);
  return db;
};
const roda = (db: string, sql = SQL): { status: number; stderr: string } => {
  const f = join(pg.base, `r${n}.sql`);
  writeFileSync(f, sql);
  chmodSync(f, 0o644);
  try {
    pg.psqlArquivo(f, db);
    return { status: 0, stderr: "" };
  } catch (e) {
    return { status: 1, stderr: String((e as Error).message) };
  }
};
const hist = (db: string) =>
  pg.psql("select version || '|' || name || '|' || array_to_string(statements, ' ; ') from supabase_migrations.schema_migrations order by version", db).trim();
const aborta = (db: string, trecho: RegExp) => {
  const r = roda(db);
  expect(r.status).not.toBe(0);
  expect(r.stderr).toMatch(trecho);
  expect(hist(db)).toBe("");
};

describe("registro das 6 versões de 26/12", () => {
  // A referência é do Postgres 17 (versão maior de produção); pg_get_viewdef pode variar entre versões maiores.
  // Com o 17 disponível, regenera tudo e compara. Em outra versão (a CI usa o 16) NÃO compara em silêncio: o teste diz
  // que não pôde regenerar a referência inteira e confere só as seções que não dependem do texto das visões.
  const major = () => Math.floor(Number(pg.psql("show server_version_num").trim()) / 10000);
  it("a referência versionada bate com a gerada agora (visões só com Postgres 17; em outra versão confere as demais seções e avisa)", () => {
    const agora = gerarReferencia6({ pgBin: process.env.PG_BIN ?? "/usr/lib/postgresql/16/bin", dir: DIR });
    if (major() === 17) {
      expect(agora).toEqual(REF);
      return;
    }
    console.warn(`registro-6: Postgres ${major()} no teste; referência das visões (Postgres 17) NÃO regenerada aqui, só as demais seções.`);
    const { visoes: _a, ...resto } = agora;
    const { visoes: _b, ...restoRef } = REF;
    expect(resto).toEqual(restoRef);
  });

  it("registra as 6 versões com statements = arquivo e SHA-256, sem SQL executável", () => {
    const db = novoBanco();
    expect(roda(db).status).toBe(0);
    const linhas = hist(db).split("\n");
    expect(linhas).toHaveLength(6);
    for (const l of linhas) {
      const [v, , st] = l.split("|");
      expect(VERS).toContain(v);
      expect(st).toMatch(/^supabase\/migrations\/\d{14}_[a-z0-9_]+\.sql ; sha256:[0-9a-f]{64}$/);
    }
  });

  it("repetir não muda nada", () => {
    const db = novoBanco();
    roda(db);
    const antes = hist(db);
    const r = roda(db);
    expect(r.status).toBe(0);
    expect(hist(db)).toBe(antes);
  });

  it("versão já registrada com conteúdo diferente aborta sem alterar", () => {
    const db = novoBanco();
    pg.psql(`insert into supabase_migrations.schema_migrations (version, name, statements) values ('20261226140000', 'outro_nome', array['x'])`, db);
    const r = roda(db);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/conteúdo diferente/);
    expect(hist(db).split("\n")).toHaveLength(1);
  });

  const divergencias: [string, string, RegExp][] = [
    ["tabela com política de acesso", `create policy p on public.channel_statement_entries for select to authenticated using (true)`, /tabelas channel_statement_entries/],
    ["tabela aberta para authenticated", `grant select on public.channel_statement_imports to authenticated`, /tabelas channel_statement_imports/],
    ["RLS desligada", `alter table public.channel_statement_entries disable row level security`, /tabelas channel_statement_entries/],
    ["índice a menos", `drop index public.channel_statement_entries_date_idx`, /tabelas channel_statement_entries/],
    ["coluna a mais", `alter table public.channel_statement_imports add column extra text`, /tabelas channel_statement_imports/],
    ["visão sem security_invoker", `alter view public.channel_statement set (security_invoker = false)`, /visoes channel_statement/],
    ["visão aberta para anon", `grant select on public.channel_statement_monthly to anon`, /visoes channel_statement_monthly/],
    ["visão com texto diferente", `create or replace view public.channel_reservation_listing with (security_invoker = true) as select r.id as reservation_id, r.property_id, p.owner_id as account_owner_id, null::text as listing_id, 'none'::text as basis from public.property_reservations r join public.properties p on p.id = r.property_id`, /visoes channel_reservation_listing/],
    ["corpo de função diferente", `create or replace function public.channel_statement_listing_key(p_title text) returns text language sql immutable set search_path = public as $f$ select lower(p_title) $f$`, /funcoes channel_statement_listing_key/],
    ["EXECUTE aberto para authenticated", `grant execute on function public.import_channel_statement(uuid, text, text, text, jsonb, jsonb, date, date, jsonb) to authenticated`, /funcoes import_channel_statement/],
    ["função de reserva sem SECURITY DEFINER", `alter function public.guest_ai_reserve_handoff(uuid, integer, numeric, numeric, numeric) security invoker`, /funcoes guest_ai_reserve_handoff/],
    ["corpo antigo da autoria do lançamento", `create or replace function public.guard_owner_ledger_authorship() returns trigger language plpgsql set search_path to 'public', 'pg_temp' as $f$ begin return new; end $f$`, /funcoes guard_owner_ledger_authorship/],
    ["gatilho desabilitado", `alter table public.owner_ledger_entries disable trigger trg_guard_owner_ledger_authorship`, /gatilhos trg_guard_owner_ledger_authorship/],
    ["gatilho ausente", `drop trigger trg_guard_owner_loose_document_authorship on public.owner_loose_documents`, /gatilhos trg_guard_owner_loose_document_authorship/],
    ["restrição da coluna da passagem ausente", `alter table public.guest_ai_turns drop constraint guest_ai_turns_handoff_ceiling_usd_check`, /colunas_novas guest_ai_turns.handoff_ceiling_usd/],
    ["nota do gêmeo sem restrição", `alter table public.channex_twin_links drop constraint channex_twin_links_airbnb_rating_check`, /colunas_novas channex_twin_links.airbnb_rating/],
    ["preço diferente", `update public.ai_price_versions set price = 9 where rate_category = 'input' and catalog_version = '2026-12-26.1'`, /precos/],
    ["linha de preço ausente", `delete from public.ai_price_versions where rate_category = 'cache_read' and catalog_version = '2026-12-26.1'`, /precos/],
  ];
  for (const [nome, sql, trecho] of divergencias) {
    it(`aborta sem registro parcial: ${nome}`, () => {
      const db = novoBanco();
      pg.psql(sql, db);
      aborta(db, trecho);
    });
  }

  it("visão que difere só na formatação do texto tem classe própria, não é 'igual'", () => {
    const db = novoBanco();
    // O Postgres normaliza o texto da visão; para provar a classe, a referência traz um md5 exato diferente e o mesmo md5 sem espaços.
    const ref = JSON.parse(JSON.stringify(REF));
    ref.visoes.channel_statement_reservations.def_md5 = "0".repeat(32);
    const r = roda(db, buildRegistro6(DIR, ref));
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/difere só na formatação do texto \(classe própria, não é igual\)/);
    expect(hist(db)).toBe("");
  });

  it("service_role com privilégio a mais (padrão do ambiente) passa", () => {
    const db = novoBanco();
    pg.psql(`grant truncate, references, trigger on public.channel_statement_entries, public.channel_statement_imports to service_role;
             grant insert, update, delete, truncate on public.channel_statement_monthly to service_role`, db);
    expect(roda(db).status).toBe(0);
    expect(hist(db).split("\n")).toHaveLength(6);
  });

  it("service_role sem um privilégio que o arquivo concede aborta sem registro parcial", () => {
    for (const sql of [
      `revoke delete on public.channel_statement_entries from service_role`,
      `revoke select on public.channel_statement_monthly from service_role`,
      `revoke execute on function public.import_channel_statement(uuid, text, text, text, jsonb, jsonb, date, date, jsonb) from service_role`,
    ]) {
      const db = novoBanco();
      pg.psql(sql, db);
      aborta(db, /service_role sem o privilégio do arquivo/);
    }
  });

  it("objeto a mais no catálogo (segunda assinatura da mesma função) aborta", () => {
    const db = novoBanco();
    pg.psql(`create function public.reservation_listings(p text) returns int language sql as $f$ select 1 $f$`, db);
    aborta(db, /funcoes reservation_listings/);
  });
});

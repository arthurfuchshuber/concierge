#!/usr/bin/env node
// Registro SEM REEXECUTAR das 6 versões de 26/12 que estão aplicadas em produção sem linha no histórico:
// 20261226140000, 20261226150000, 20261226161022, 20261226174500, 20261226180000, 20261226200000.
// Reconciliação de histórico, não aplicação: nada é criado nem alterado. Gera UM bloco DO (uma transação, trava consultiva,
// lock_timeout 5 s) que lê o catálogo, compara com a REFERÊNCIA e só então grava as 6 linhas, juntas ou nenhuma.
// "statements" guarda só [arquivo, sha256:<hex>] (referência, não SQL executável).
// A REFERÊNCIA (registro-6-referencia-pg17.json) sai de um Postgres de TESTE da mesma versão maior de produção, onde os
// PRÓPRIOS arquivos são aplicados sobre um esqueleto das tabelas de que dependem (gerar-referencia-6.mjs). Nunca do texto
// do arquivo e nunca de produção. Quando uma função ou visão é redefinida por migration posterior, vale a ÚLTIMA.
// Uso: node tools/migrations/registro-6-versoes.mjs
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const q = (s) => `$v$${s}$v$`;

export const VERSOES = [
  ["20261226140000", "20261226140000_autor_do_lancamento_financeiro"],
  ["20261226150000", "20261226150000_autoria_data_de_pagamento_e_documentos"],
  ["20261226161022", "20261226161022_ai_price_catalog_2026_12_26_1"],
  ["20261226174500", "20261226174500_guest_ai_reserva_da_passagem"],
  ["20261226180000", "20261226180000_extrato_dos_canais"],
  ["20261226200000", "20261226200000_visoes_por_anuncio"],
];

const TABELAS = ["channel_statement_imports", "channel_statement_entries"];
const VISOES = [
  "channel_statement_reservations",
  "channel_statement_listing_map",
  "channel_statement",
  "channel_statement_monthly",
  "channel_reservation_listing",
];
const FUNCOES = [
  "guard_owner_ledger_authorship",
  "guard_owner_loose_document_authorship",
  "guest_ai_budget_state",
  "guest_ai_reserve_handoff",
  "channel_statement_listing_key",
  "import_channel_statement",
  "reservation_listings",
];
// Funções de gatilho que a migration NÃO revoga: o EXECUTE delas vem do padrão do ambiente e não é conferido (não é regra do arquivo).
const FUNCOES_SEM_REVOGACAO = ["guard_owner_ledger_authorship", "guard_owner_loose_document_authorship"];
const GATILHOS = ["trg_guard_owner_ledger_authorship", "trg_guard_owner_loose_document_authorship"];
const CHAVES_PRECO = [
  "lovable-gateway|google/gemini-helium|gemini-developer-api:paid:standard|input|2026-12-26T16:10:22Z|r1",
  "lovable-gateway|google/gemini-helium|gemini-developer-api:paid:standard|output|2026-12-26T16:10:22Z|r1",
  "lovable-gateway|google/gemini-helium|gemini-developer-api:paid:standard|cache_read|2026-12-26T16:10:22Z|r1",
];

const lista = (xs) => xs.map((x) => `'${x}'`).join(", ");

// Privilégios de PUBLIC, anon e authenticated: IGUALDADE EXATA (é o que o arquivo garante: revoga tudo e não concede a eles).
// service_role é conferido à parte, como MÍNIMO (seção privilegios_service): em produção ele também tem os privilégios do padrão
// do ambiente (TRUNCATE, REFERENCES, TRIGGER, MAINTAIN etc.), que não vêm do arquivo; os demais papéis variam por ambiente.
const aclDe = (alias, kind, ownerCol, aclCol) => `(SELECT coalesce(jsonb_agg(jsonb_build_array(s.g, s.p) ORDER BY s.g, s.p), '[]'::jsonb)
      FROM (SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS g, a.privilege_type AS p
              FROM aclexplode(coalesce(${alias}.${aclCol}, acldefault('${kind}', ${alias}.${ownerCol}))) a) s
     WHERE s.g IN ('PUBLIC', 'anon', 'authenticated'))`;

/** Expressão SQL (só leitura) que devolve, em jsonb, tudo o que o registro confere. Mesma no Postgres de teste e no bloco. */
export function inspecaoSql() {
  return `jsonb_build_object(
  'tabelas', (SELECT coalesce(jsonb_object_agg(c.relname, jsonb_build_object(
      'colunas', (SELECT jsonb_agg(jsonb_build_array(a.attname, format_type(a.atttypid, a.atttypmod), a.attnotnull, pg_get_expr(d.adbin, d.adrelid)) ORDER BY a.attnum)
                    FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
                   WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped),
      'dono', pg_get_userbyid(c.relowner),
      'rls', jsonb_build_array(c.relrowsecurity, c.relforcerowsecurity),
      'politicas', (SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid),
      'restricoes', (SELECT coalesce(jsonb_agg(jsonb_build_array(k.conname, replace(pg_get_constraintdef(k.oid, true), 'public.', '')) ORDER BY k.conname), '[]'::jsonb)
                       FROM pg_constraint k WHERE k.conrelid = c.oid),
      'indices', (SELECT coalesce(jsonb_agg(jsonb_build_array(i.indexname, replace(i.indexdef, 'public.', '')) ORDER BY i.indexname), '[]'::jsonb)
                    FROM pg_indexes i WHERE i.schemaname = 'public' AND i.tablename = c.relname),
      'acl', ${aclDe("c", "r", "relowner", "relacl")})), '{}'::jsonb)
    FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relname IN (${lista(TABELAS)})),
  'visoes', (SELECT coalesce(jsonb_object_agg(c.relname, jsonb_build_object(
      'opcoes', coalesce(c.reloptions::text, '-'),
      'colunas', (SELECT jsonb_agg(jsonb_build_array(a.attname, format_type(a.atttypid, a.atttypmod)) ORDER BY a.attnum)
                    FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped),
      'dono', pg_get_userbyid(c.relowner),
      'def_md5', md5(pg_get_viewdef(c.oid, true)),
      'def_md5_ws', md5(regexp_replace(pg_get_viewdef(c.oid, true), '\\s+', ' ', 'g')),
      'acl', ${aclDe("c", "r", "relowner", "relacl")})), '{}'::jsonb)
    FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'v' AND c.relname IN (${lista(VISOES)})),
  'funcoes', (SELECT coalesce(jsonb_object_agg(x.nome, x.itens), '{}'::jsonb)
    FROM (SELECT p.proname AS nome, jsonb_agg(jsonb_build_object(
            'args', pg_get_function_identity_arguments(p.oid), 'retorno', pg_get_function_result(p.oid), 'linguagem', l.lanname,
            'secdef', p.prosecdef, 'volatilidade', p.provolatile::text, 'config', coalesce(p.proconfig::text, '-'),
            'dono', pg_get_userbyid(p.proowner), 'corpo_md5', md5(p.prosrc), 'acl', CASE WHEN p.proname IN (${lista(FUNCOES_SEM_REVOGACAO)}) THEN '"nao_conferido"'::jsonb ELSE ${aclDe("p", "f", "proowner", "proacl")} END) ORDER BY pg_get_function_identity_arguments(p.oid)) AS itens
            FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
           WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN (${lista(FUNCOES)}) GROUP BY p.proname) x),
  'gatilhos', (SELECT coalesce(jsonb_object_agg(t.tgname, jsonb_build_array(c.relname, t.tgenabled::text, replace(pg_get_triggerdef(t.oid), 'public.', ''))), '{}'::jsonb)
    FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid WHERE NOT t.tgisinternal AND t.tgname IN (${lista(GATILHOS)})),
  'colunas_novas', (SELECT coalesce(jsonb_object_agg(c.relname || '.' || a.attname, jsonb_build_object(
      'tipo', format_type(a.atttypid, a.atttypmod), 'nulo', NOT a.attnotnull,
      'comentario', coalesce(col_description(c.oid, a.attnum), '-'),
      'restricoes', (SELECT coalesce(jsonb_agg(jsonb_build_array(k.conname, replace(pg_get_constraintdef(k.oid, true), 'public.', '')) ORDER BY k.conname), '[]'::jsonb)
                       FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'c' AND k.conkey = ARRAY[a.attnum]))), '{}'::jsonb)
    FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
   WHERE c.relnamespace = 'public'::regnamespace AND NOT a.attisdropped
     AND ((c.relname = 'guest_ai_turns' AND a.attname = 'handoff_ceiling_usd') OR (c.relname = 'channex_twin_links' AND a.attname = 'airbnb_rating'))),
  'privilegios_service', (SELECT coalesce(jsonb_object_agg(x.chave, x.privs), '{}'::jsonb) FROM (
      SELECT 'relacao:' || c.relname AS chave, (SELECT coalesce(jsonb_agg(a.privilege_type ORDER BY a.privilege_type), '[]'::jsonb)
               FROM aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
              WHERE CASE WHEN a.grantee <> 0 THEN pg_get_userbyid(a.grantee) END = 'service_role') AS privs
        FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN (${lista([...TABELAS, ...VISOES])})
      UNION ALL
      SELECT 'funcao:' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')', (SELECT coalesce(jsonb_agg(a.privilege_type ORDER BY a.privilege_type), '[]'::jsonb)
               FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              WHERE CASE WHEN a.grantee <> 0 THEN pg_get_userbyid(a.grantee) END = 'service_role')
        FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN (${lista(FUNCOES.filter((f) => !FUNCOES_SEM_REVOGACAO.includes(f)))})) x),
  'precos', (SELECT coalesce(jsonb_object_agg(v.version_key, jsonb_build_array(v.route, v.upstream_provider, v.model_id, v.upstream_model_id, v.modality, v.rate_category, v.price::text,
      to_char(v.valid_from AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), v.revision, v.catalog_version, v.origin)), '{}'::jsonb)
    FROM public.ai_price_versions v WHERE v.version_key IN (${lista(CHAVES_PRECO)}))
)`;
}

/** Esqueleto mínimo das tabelas de que as 6 migrations dependem (tipos iguais aos de produção). */
export const ESQUELETO_SQL = `
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
CREATE FUNCTION public.user_can_access_property(_u uuid, _p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE TABLE public.properties (id uuid PRIMARY KEY, owner_id uuid NOT NULL, owner_contact_id uuid);
CREATE TABLE public.property_reservations (id uuid PRIMARY KEY, property_id uuid NOT NULL REFERENCES public.properties(id), status text NOT NULL,
  source text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), guest_contacts jsonb NOT NULL DEFAULT '{}', raw_payload jsonb,
  guest_hint text, external_uid text NOT NULL, reservation_url text, checkin_date date NOT NULL, ota_reservation jsonb);
CREATE TABLE public.property_listing_raw_data (property_id uuid NOT NULL, airbnb_listing_id text NOT NULL, ai_daily_cost_limit_usd numeric,
  airbnb_ai_enabled boolean NOT NULL DEFAULT false);
CREATE TABLE public.channex_raw_records (entity_type text NOT NULL, channex_id text NOT NULL, payload jsonb NOT NULL);
CREATE TABLE public.channex_twin_links (property_id uuid, status text NOT NULL, twin_title text, twin_listing_id text NOT NULL,
  primary_title text, primary_listing_id text NOT NULL, twin_room_type_id text NOT NULL, twin_channex_property_id text NOT NULL,
  primary_room_type_id text NOT NULL, primary_channex_property_id text NOT NULL);
CREATE TABLE public.guest_ai_turns (id uuid PRIMARY KEY, tenant_id uuid NOT NULL, property_id uuid NOT NULL, conversation_id uuid NOT NULL,
  state text NOT NULL, generation_started_at timestamptz NOT NULL DEFAULT now(), gateway_cost_usd numeric NOT NULL DEFAULT 0);
CREATE TABLE public.owner_ledger_entries (id uuid PRIMARY KEY, created_by uuid, account_owner_id uuid, paid_at timestamptz, paid boolean);
CREATE TABLE public.owner_loose_documents (id uuid PRIMARY KEY, created_by uuid, account_owner_id uuid);
CREATE TABLE public.ai_price_versions (version_key text PRIMARY KEY, route text NOT NULL, upstream_provider text NOT NULL, model_id text NOT NULL,
  upstream_model_id text NOT NULL, modality text NOT NULL, rate_category text NOT NULL, price numeric NOT NULL, valid_from timestamptz NOT NULL,
  valid_to timestamptz, revision integer NOT NULL, supersedes_key text, source_url text, source_checked_at timestamptz, catalog_version text NOT NULL,
  origin text NOT NULL, note text);
`;

export function buildRegistro6(dir, ref) {
  const versoes = VERSOES.map(([v, base]) => {
    const sql = readFileSync(join(dir, `${base}.sql`), "utf8");
    return { v, nome: base.slice(v.length + 1), arquivo: `supabase/migrations/${base}.sql`, sha: sha256(sql) };
  });
  const tupla = (xs) => `(${xs.join(", ")})`;
  const vv = versoes.map((x) => tupla([q(x.v), q(x.nome), q(x.arquivo), q(x.sha)])).join(",\n      ");
  return `-- REGISTRO SEM REEXECUTAR das 6 migrations de 26/12 (140000, 150000, 161022, 174500, 180000, 200000), já presentes em produção sem linha no histórico.
-- Registro de ESTADO COMPROVADO no catálogo, não prova de quando nem por quem foi aplicado. Nenhum objeto é criado ou alterado.
-- Compara o catálogo, item a item, com a referência gerada dos próprios arquivos num Postgres de teste e só então grava as 6 versões,
-- juntas ou nenhuma. "statements" guarda só [arquivo, sha256]. Qualquer diferença aborta e não grava nada.
DO $reg$
DECLARE
  r record;
  v_pendentes int := 0;
  v_atual jsonb;
  v_ref jsonb := $ref$${JSON.stringify(ref)}$ref$::jsonb;
BEGIN
  EXECUTE 'SET LOCAL lock_timeout = ''5s''';
  PERFORM set_config('search_path', 'public, pg_catalog', true);
  PERFORM pg_advisory_xact_lock(hashtextextended('registro-sem-reexecutar:6-versoes-26-12', 0));
  IF to_regclass('supabase_migrations.schema_migrations') IS NULL THEN
    RAISE EXCEPTION 'REGISTRO: tabela de histórico ausente; nada registrado';
  END IF;
  IF (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'supabase_migrations' AND table_name = 'schema_migrations'
        AND column_name IN ('version', 'name', 'statements')) <> 3 THEN
    RAISE EXCEPTION 'REGISTRO: estrutura do histórico inesperada; nada registrado';
  END IF;

  -- 1) histórico: ausente = será gravada; já existe com o mesmo name e statements = nada a fazer; diferente = aborta
  FOR r IN SELECT * FROM (VALUES
      ${vv}
    ) AS t(versao, nome, arquivo, sha) LOOP
    IF EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations s WHERE s.version = r.versao) THEN
      IF NOT EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations s WHERE s.version = r.versao AND s.name = r.nome
                     AND s.statements = ARRAY[r.arquivo, 'sha256:' || r.sha]) THEN
        RAISE EXCEPTION 'REGISTRO: versão % já está no histórico com conteúdo diferente; nada alterado', r.versao;
      END IF;
    ELSE
      v_pendentes := v_pendentes + 1;
    END IF;
  END LOOP;
  IF v_pendentes = 0 THEN
    RAISE NOTICE 'REGISTRO: as 6 versões já estão registradas e compatíveis; nada alterado';
    RETURN;
  END IF;

  -- 2) catálogo: tabelas, visões, funções, gatilhos, colunas e linhas de preço, item a item, contra a referência
  SELECT ${inspecaoSql()} INTO v_atual;
  FOR r IN SELECT s.key AS secao, i.key AS item, i.value AS esperado, v_atual -> s.key -> i.key AS atual
             FROM jsonb_each(v_ref) s CROSS JOIN LATERAL jsonb_each(s.value) i WHERE s.key <> 'privilegios_service' LOOP
    IF r.atual IS DISTINCT FROM r.esperado THEN
      IF r.secao = 'visoes' AND r.atual->>'def_md5_ws' = r.esperado->>'def_md5_ws'
         AND (r.atual - 'def_md5' - 'def_md5_ws') = (r.esperado - 'def_md5' - 'def_md5_ws') THEN
        RAISE EXCEPTION 'REGISTRO: visão % difere só na formatação do texto (classe própria, não é igual); nada registrado', r.item;
      END IF;
      RAISE EXCEPTION 'REGISTRO: não confere: % %; nada registrado', r.secao, r.item;
    END IF;
  END LOOP;
  FOR r IN SELECT s.key AS secao, i.key AS item FROM jsonb_each(v_atual) s CROSS JOIN LATERAL jsonb_each(s.value) i
            WHERE NOT (v_ref -> s.key) ? i.key AND s.key <> 'privilegios_service' LOOP
    RAISE EXCEPTION 'REGISTRO: objeto a mais no catálogo: % %; nada registrado', r.secao, r.item;
  END LOOP;
  -- service_role: ao menos o que o arquivo concede; o excedente é o padrão do ambiente e não é regra do arquivo
  FOR r IN SELECT i.key AS item, i.value AS esperado, v_atual -> 'privilegios_service' -> i.key AS atual
             FROM jsonb_each(v_ref -> 'privilegios_service') i LOOP
    IF (r.atual @> r.esperado) IS NOT TRUE THEN
      RAISE EXCEPTION 'REGISTRO: não confere: service_role sem o privilégio do arquivo em %; nada registrado', r.item;
    END IF;
  END LOOP;

  -- 3) grava só o que falta (insere apenas se ausente; sem ON CONFLICT silencioso)
  FOR r IN SELECT * FROM (VALUES
      ${vv}
    ) AS t(versao, nome, arquivo, sha) LOOP
    IF NOT EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations s WHERE s.version = r.versao) THEN
      INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
      VALUES (r.versao, r.nome, ARRAY[r.arquivo, 'sha256:' || r.sha]);
      RAISE NOTICE 'REGISTRO: % registrada sem reexecutar', r.versao;
    END IF;
  END LOOP;
END
$reg$;
`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const ref = JSON.parse(readFileSync("tools/migrations/registro-6-referencia-pg17.json", "utf8"));
  process.stdout.write(buildRegistro6("supabase/migrations", ref));
}

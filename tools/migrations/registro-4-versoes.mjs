#!/usr/bin/env node
// Registro SEM REEXECUTAR das 4 versões de 25 e 26/12 que estão aplicadas em produção sem linha no histórico
// (20261225220000, 20261226004500, 20261226010000, 20261226020000). Reconciliação de histórico, não aplicação.
// Gera UM bloco DO (uma transação, trava consultiva, lock_timeout 5 s): confere o catálogo item a item e só então grava as
// 4 versões, juntas ou nenhuma. Nada é criado ou alterado. "statements" guarda só [arquivo, sha256:<hex>] (referência).
// Corpo das funções: md5 SEM normalizar, tirado do arquivo versionado. Definição de gatilho, constraint e regra de acesso:
// tirada de um Postgres de TESTE da mesma versão maior de produção (referência em registro-4-referencia-pg17.json),
// nunca do texto do arquivo.
// Uso: node tools/migrations/registro-4-versoes.mjs
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { funcoesDoArquivo } from "./gerar-manifesto-v2.mjs";

const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const q = (s) => `$v$${s}$v$`;

export const VERSOES = [
  ["20261225220000", "20261225220000_protecoes_scanner_convites_alertas_colunas"],
  ["20261226004500", "20261226004500_trava_conclusao_checkin_pela_conta_do_titular"],
  ["20261226010000", "20261226010000_registra_funcoes_de_acesso_do_banco"],
  ["20261226020000", "20261226020000_registra_trava_da_conexao_btg"],
];

/** Instruções de definição extraídas dos arquivos (para montar o Postgres de teste). */
export function instrucoesDosArquivos(dir) {
  const out = { gatilhos: [], constraints: [], regras: [], funcoes: [] };
  for (const [, base] of VERSOES) {
    const sql = readFileSync(join(dir, `${base}.sql`), "utf8");
    for (const f of funcoesDoArquivo(sql)) out.funcoes.push({ ...f, versao: base.slice(0, 14) });
    for (const m of sql.matchAll(/create\s+trigger\s+[\s\S]*?;/gi)) out.gatilhos.push(m[0].trim());
    for (const m of sql.matchAll(/alter\s+table\s+public\.\w+\s+add\s+constraint\s+[\s\S]*?;/gi)) out.constraints.push(m[0].trim());
    for (const m of sql.matchAll(/create\s+policy\s+[\s\S]*?;/gi)) out.regras.push(m[0].trim());
  }
  return out;
}

/** SQL do Postgres de teste: esqueleto mínimo + as instruções dos arquivos; devolve a referência em JSON. */
export function sqlDaReferencia(instr) {
  const funcs = [...new Set(instr.gatilhos.flatMap((g) => [...g.matchAll(/execute\s+function\s+public\.(\w+)\(/gi)].map((m) => m[1])))];
  const esqueleto = `
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
CREATE TYPE public.app_role AS ENUM ('admin');
CREATE FUNCTION public.has_role(_u uuid, _r public.app_role) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION public.is_placeholder_credential(raw text) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE TABLE public.account_members (id int);
CREATE TABLE public.account_member_invites (id int);
CREATE TABLE public.properties (id int, owner_id uuid, owner_contact_id uuid, lock_code text, gate_code text, pin_code text, wifi_password text, access_codes_pin text);
CREATE TABLE public.property_reservations (id int);
CREATE TABLE public.account_user_activities (id int);
CREATE TABLE public.guest_arrival_status (id int);
CREATE TABLE public.ai_alerts (id int);
CREATE TABLE public.host_integration_credentials (id int, provider text);
CREATE TABLE public.property_playbook_entries (field_key text, value text);
CREATE TABLE public.admin_invites (status text);
${funcs.map((f) => `CREATE FUNCTION public.${f}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;`).join("\n")}
`;
  const aplicar = [...instr.gatilhos, ...instr.constraints, ...instr.regras].join("\n");
  const leitura = `
SELECT jsonb_build_object(
  'pg_version', current_setting('server_version'),
  'gatilhos', (SELECT coalesce(jsonb_agg(jsonb_build_object('nome', t.tgname, 'tabela', c.relname, 'def', replace(pg_get_triggerdef(t.oid), 'public.', '')) ORDER BY t.tgname), '[]'::jsonb)
                 FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid WHERE NOT t.tgisinternal AND c.relnamespace = 'public'::regnamespace),
  'constraints', (SELECT coalesce(jsonb_agg(jsonb_build_object('nome', k.conname, 'tabela', c.relname, 'def', replace(pg_get_constraintdef(k.oid, true), 'public.', '')) ORDER BY k.conname), '[]'::jsonb)
                    FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid WHERE k.contype = 'c' AND c.relnamespace = 'public'::regnamespace),
  'regras', (SELECT coalesce(jsonb_agg(jsonb_build_object('nome', policyname, 'tabela', tablename, 'cmd', cmd, 'permissive', permissive, 'roles', to_jsonb(roles),
                    'qual', replace(coalesce(qual, ''), 'public.', ''), 'with_check', replace(coalesce(with_check, ''), 'public.', '')) ORDER BY policyname), '[]'::jsonb)
               FROM pg_policies WHERE schemaname = 'public')
) AS referencia;`;
  return { esqueleto, aplicar, leitura };
}

export function buildRegistro4(dir, ref) {
  const instr = instrucoesDosArquivos(dir);
  const versoes = VERSOES.map(([v, base]) => {
    const sql = readFileSync(join(dir, `${base}.sql`), "utf8");
    return { v, nome: base.slice(v.length + 1), arquivo: `supabase/migrations/${base}.sql`, sha: sha256(sql) };
  });
  const cfg = (sp) => (!sp ? "-" : /[,\s]/.test(sp) ? `{"search_path=${sp}"}` : `{search_path=${sp}}`);
  const tupla = (xs) => `(${xs.join(", ")})`;
  const vv = versoes.map((x) => tupla([q(x.v), q(x.nome), q(x.arquivo), q(x.sha)])).join(",\n      ");
  const fv = instr.funcoes
    .map((f) =>
      tupla([
        q(f.nome), q(f.args), q(f.retorno), String(f.securityDefiner), q(f.volatilidade),
        q(cfg(f.searchPath)), `'${f.md5}'`, String(f.revogaExecute),
      ]),
    )
    .join(",\n      ");
  const gv = ref.gatilhos.map((g) => tupla([q(g.nome), q(g.tabela), q(g.def)])).join(",\n      ");
  const cv = ref.constraints.map((k) => tupla([q(k.nome), q(k.tabela), q(k.def)])).join(",\n      ");
  const rv = ref.regras
    .map((r) => tupla([q(r.nome), q(r.tabela), q(r.cmd), q(r.permissive), q(r.roles.join(",")), q(r.qual), q(r.with_check)]))
    .join(",\n      ");
  const falha = (msg) => `RAISE EXCEPTION 'REGISTRO: não confere: ${msg}; nada registrado'`;
  const falhaR = (msg) => `RAISE EXCEPTION 'REGISTRO: não confere: ${msg} %; nada registrado', r.nome`;
  return `-- REGISTRO SEM REEXECUTAR das 4 migrations de 25 e 26/12 (220000, 004500, 010000, 020000), já presentes em produção sem linha no histórico.
-- Registro de ESTADO COMPROVADO no catálogo, não prova de quando nem por quem foi aplicado. Nenhum objeto é criado ou alterado.
-- Confere o catálogo item a item e só então grava as 4 versões, juntas ou nenhuma. "statements" guarda só [arquivo, sha256].
DO $reg$
DECLARE
  r record;
  v_pendentes int := 0;
BEGIN
  EXECUTE 'SET LOCAL lock_timeout = ''5s''';
  PERFORM pg_advisory_xact_lock(hashtextextended('registro-sem-reexecutar:4-versoes-25-26-12', 0));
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
    RAISE NOTICE 'REGISTRO: as 4 versões já estão registradas e compatíveis; nada alterado';
    RETURN;
  END IF;

  -- 2) funções: identidade exata (corpo por md5, argumentos, retorno, SECURITY DEFINER, volatilidade, search_path, dono); EXECUTE só quando a migration o revoga (nenhuma destas)
  FOR r IN SELECT * FROM (VALUES
      ${fv}
    ) AS t(nome, args, ret, secdef, vol, cfg, md5, revoga) LOOP
    IF ((SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = r.nome) = 1 AND EXISTS (
         SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = r.nome
           AND pg_get_function_identity_arguments(p.oid) = r.args AND p.prorettype::regtype::text = r.ret
           AND p.prosecdef = r.secdef AND p.provolatile::text = r.vol AND coalesce(p.proconfig::text, '-') = r.cfg
           AND pg_get_userbyid(p.proowner) = 'postgres' AND md5(p.prosrc) = r.md5)) IS NOT TRUE THEN
      RAISE EXCEPTION 'REGISTRO: não confere: função % (corpo, argumentos, retorno, SECURITY DEFINER, volatilidade, search_path ou dono); nada registrado', r.nome;
    END IF;
    IF r.revoga AND EXISTS (SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f'::"char", p.proowner))) a
                             WHERE p.pronamespace = 'public'::regnamespace AND p.proname = r.nome
                               AND (a.grantee = 0 OR a.grantee IN (SELECT oid FROM pg_roles WHERE rolname IN ('anon','authenticated')))
                               AND a.privilege_type = 'EXECUTE') THEN
      RAISE EXCEPTION 'REGISTRO: não confere: EXECUTE de %; nada registrado', r.nome;
    END IF;
  END LOOP;

  -- 3) gatilhos: tabela, definição exata, habilitado
  FOR r IN SELECT * FROM (VALUES
      ${gv}
    ) AS t(nome, tabela, def) LOOP
    IF (SELECT count(*) FROM pg_trigger x WHERE x.tgname = r.nome AND NOT x.tgisinternal) <> 1
       OR NOT EXISTS (SELECT 1 FROM pg_trigger x WHERE x.tgname = r.nome AND x.tgrelid = to_regclass('public.' || r.tabela)
            AND x.tgenabled = 'O' AND replace(pg_get_triggerdef(x.oid), 'public.', '') = r.def) THEN
      ${falhaR("gatilho")};
    END IF;
  END LOOP;

  -- 4) constraints: tabela, definição exata e validada
  FOR r IN SELECT * FROM (VALUES
      ${cv}
    ) AS t(nome, tabela, def) LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conname = r.nome AND k.conrelid = to_regclass('public.' || r.tabela)
         AND k.convalidated AND replace(pg_get_constraintdef(k.oid, true), 'public.', '') = r.def) THEN
      ${falhaR("restrição")};
    END IF;
  END LOOP;

  -- 5) regras de acesso: comando, tipo, papéis, USING e WITH CHECK exatos; a regra antiga substituída não existe mais
  FOR r IN SELECT * FROM (VALUES
      ${rv}
    ) AS t(nome, tabela, cmd, permissive, roles, qual, wc) LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies x WHERE x.schemaname = 'public' AND x.policyname = r.nome AND x.tablename = r.tabela
         AND x.cmd = r.cmd AND x.permissive = r.permissive AND array_to_string(x.roles, ',') = r.roles
         AND replace(coalesce(x.qual, ''), 'public.', '') = r.qual AND replace(coalesce(x.with_check, ''), 'public.', '') = r.wc) THEN
      ${falhaR("regra de acesso")};
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'admin_invites' AND policyname = 'Admins can view invites') THEN
    ${falha("a regra antiga de convites ainda existe")};
  END IF;

  -- 6) leituras protegidas por coluna e leituras legítimas preservadas (efetivo, com herança e PUBLIC)
  IF (has_column_privilege('authenticated', 'public.account_user_activities', 'ip', 'select')
      OR has_column_privilege('authenticated', 'public.account_user_activities', 'user_agent', 'select')
      OR has_column_privilege('anon', 'public.account_user_activities', 'ip', 'select')
      OR has_column_privilege('anon', 'public.account_user_activities', 'user_agent', 'select')
      OR has_column_privilege('authenticated', 'public.sigma_city_packs', 'notes', 'select')
      OR has_column_privilege('anon', 'public.sigma_city_packs', 'notes', 'select')) IS NOT FALSE THEN
    ${falha("coluna protegida visível")};
  END IF;
  IF (has_column_privilege('authenticated', 'public.sigma_city_packs', 'city_label', 'select')
      AND has_column_privilege('service_role', 'public.sigma_city_packs', 'notes', 'select')
      AND has_column_privilege('service_role', 'public.account_user_activities', 'ip', 'select')) IS NOT TRUE THEN
    ${falha("leitura legítima perdida")};
  END IF;

  -- 7) grava só o que falta (insere apenas se ausente; sem ON CONFLICT silencioso)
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
  const ref = JSON.parse(readFileSync("tools/migrations/registro-4-referencia-pg17.json", "utf8"));
  process.stdout.write(buildRegistro4("supabase/migrations", ref));
}

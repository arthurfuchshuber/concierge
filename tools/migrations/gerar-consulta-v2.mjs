#!/usr/bin/env node
// GOV-MIGRATIONS-01.4 (consulta v2): gera, A PARTIR DO MANIFESTO, o ÚNICO SELECT de catálogo da rodada. Offline: lê o manifesto e
// imprime o SQL; não abre conexão. Só catálogo (pg_proc, pg_trigger, pg_constraint, pg_class, pg_policies) e a lista de versões
// registradas; nenhum dado de cliente. Como a lista de objetos vem do manifesto, a consulta muda quando o manifesto muda, e o
// hash (sha256) impresso na primeira linha é o que o titular autoriza.
//
// Uso: node tools/migrations/gerar-consulta-v2.mjs [manifesto.json]
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
// Lista vazia vira NULL: "IN ()" é erro de sintaxe e "IN (NULL)" não devolve linha nenhuma.
const lista = (xs) => [...new Set(xs)].sort().map(q).join(", ") || "NULL";
const sem = (t) => String(t).replace(/^public\./, "");

export function nomesDoManifesto(manifest) {
  const pcs = [...(manifest.migrations ?? []), ...(manifest.objects ?? [])].flatMap((e) => e.postconditions ?? []);
  const por = (k) => pcs.filter((p) => p.kind === k);
  return {
    funcoes: por("function").map((p) => p.name),
    gatilhos: por("trigger").map((p) => p.name),
    constraints: por("constraint").map((p) => p.name),
    indices: por("index").map((p) => p.name),
    relacoes: por("no_privilege").map((p) => sem(p.relation)),
    regras: [...por("policy"), ...por("policy_absent")].map((p) => p.name),
  };
}

export function gerarConsulta(manifest) {
  const n = nomesDoManifesto(manifest);
  const corpo = `SELECT jsonb_build_object(
  'meta', jsonb_build_object(
    'query_version', 2,
    'captured_at_utc', to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'pg_version', current_setting('server_version')
  ),
  'complete', jsonb_build_object('functions', true, 'triggers', true, 'constraints', true, 'indexes', true, 'privileges', true, 'policies', true, 'inventory', true),
  'registered_versions', (
    SELECT coalesce(jsonb_agg(version ORDER BY version), '[]'::jsonb)
      FROM supabase_migrations.schema_migrations
  ),
  'functions', (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'schema', n.nspname,
      'name', p.proname,
      'args', pg_get_function_identity_arguments(p.oid),
      'definition', pg_get_functiondef(p.oid),
      'body_md5', md5(p.prosrc),
      'return_type', p.prorettype::regtype::text,
      'security_definer', p.prosecdef,
      'volatility', p.provolatile::text,
      'owner', pg_get_userbyid(p.proowner),
      'search_path', coalesce((SELECT substring(cfg.setting FROM '^search_path=(.*)$') FROM unnest(p.proconfig) AS cfg(setting) WHERE cfg.setting LIKE 'search_path=%'), ''),
      'proacl_is_default', p.proacl IS NULL,
      'acl_explicit', (
        SELECT coalesce(jsonb_agg(jsonb_build_object(
          'grantee', CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,
          'privilege', a.privilege_type,
          'grantable', a.is_grantable) ORDER BY a.grantee, a.privilege_type), '[]'::jsonb)
          FROM aclexplode(p.proacl) a
      ),
      'acl_effective', jsonb_build_object('execute',
        (SELECT coalesce(jsonb_agg(r ORDER BY r), '[]'::jsonb) FROM (
           SELECT x.r FROM (VALUES ('anon'), ('authenticated'), ('service_role')) AS x(r)
            WHERE has_function_privilege(x.r, p.oid, 'EXECUTE')
           UNION ALL
           SELECT 'PUBLIC' WHERE p.proacl IS NULL OR EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE')
         ) q(r))
      )
    ) ORDER BY p.proname, pg_get_function_identity_arguments(p.oid)), '[]'::jsonb)
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname IN (${lista(n.funcoes)})
  ),
  'triggers', (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'table', 'public.' || c.relname,
      'name', t.tgname,
      'function', p.proname,
      'enabled', t.tgenabled::text
    ) ORDER BY t.tgname), '[]'::jsonb)
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_proc p ON p.oid = t.tgfoid
     WHERE NOT t.tgisinternal AND n.nspname = 'public' AND t.tgname IN (${lista(n.gatilhos)})
  ),
  'constraints', (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'table', 'public.' || c.relname,
      'name', k.conname,
      'definition', pg_get_constraintdef(k.oid, true)
    ) ORDER BY k.conname), '[]'::jsonb)
      FROM pg_constraint k
      JOIN pg_class c ON c.oid = k.conrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND k.conname IN (${lista(n.constraints)})
  ),
  'indexes', (
    SELECT coalesce(jsonb_agg(jsonb_build_object('table', 'public.' || tablename, 'name', indexname) ORDER BY indexname), '[]'::jsonb)
      FROM pg_indexes
     WHERE schemaname = 'public' AND indexname IN (${lista(n.indices)})
  ),
  'privileges', (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'relation', 'public.' || c.relname,
      'grants', jsonb_build_object(
        'anon', (SELECT coalesce(jsonb_agg(p ORDER BY p), '[]'::jsonb) FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p WHERE has_table_privilege('anon', c.oid, p)),
        'authenticated', (SELECT coalesce(jsonb_agg(p ORDER BY p), '[]'::jsonb) FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p WHERE has_table_privilege('authenticated', c.oid, p))
      )
    )), '[]'::jsonb)
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relname IN (${lista(n.relacoes)})
  ),
  'policies', (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'table', 'public.' || tablename, 'name', policyname, 'cmd', cmd, 'permissive', permissive, 'roles', to_jsonb(roles),
      'qual', coalesce(qual, ''), 'with_check', coalesce(with_check, '')
    ) ORDER BY tablename, policyname), '[]'::jsonb)
      FROM pg_policies
     WHERE schemaname = 'public' AND policyname IN (${lista(n.regras)})
  ),
  'inventory', jsonb_build_object(
    'functions', (SELECT coalesce(jsonb_agg(p.proname ORDER BY p.proname), '[]'::jsonb)
                    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f'
                     AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')),
    'triggers', (SELECT coalesce(jsonb_agg(t.tgname ORDER BY t.tgname), '[]'::jsonb)
                   FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
                  WHERE NOT t.tgisinternal AND c.relnamespace = 'public'::regnamespace)
  )
) AS fotografia;`;
  const sha = createHash("sha256").update(corpo).digest("hex");
  const cabecalho = `-- GOV-MIGRATIONS-01.4, consulta v2 (GERADA do manifesto por tools/migrations/gerar-consulta-v2.mjs). sha256 do SELECT abaixo: ${sha}
-- UM ÚNICO SELECT, SOMENTE LEITURA de catálogo: não cria, altera, apaga, aplica nem registra nada, e não lê dado de cliente.
-- Devolve UMA linha com UM JSON (coluna "fotografia"). Cole no editor SQL, execute, copie a coluna inteira e salve como fotografia.json.
`;
  return { sql: cabecalho + corpo, sha256: sha, corpo };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const manifest = JSON.parse(readFileSync(process.argv[2] ?? "tools/migrations/paridade-manifesto.json", "utf8"));
  process.stdout.write(gerarConsulta(manifest).sql + "\n");
}

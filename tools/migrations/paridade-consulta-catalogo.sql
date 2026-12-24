-- GOV-MIGRATIONS-01.4 — fotografia SOMENTE LEITURA do catálogo para a primeira rodada de paridade.
-- É UM ÚNICO SELECT: não cria, altera, apaga, aplica nem registra nada. Devolve UMA linha com UM JSON (coluna "fotografia").
-- Escopo fechado: só os objetos do manifesto (tools/migrations/paridade-manifesto.json). Não lê dados de negócio:
-- só catálogo (pg_proc, pg_trigger, pg_constraint, pg_class, privilégios) e a lista de versões registradas.
-- Como usar: cole no editor SQL, execute, copie a coluna "fotografia" inteira e salve como fotografia.json.
-- Cada seção diz em "complete" que foi consultada (true), para o classificador distinguir "não existe" de "não consultado".
SELECT jsonb_build_object(
  'meta', jsonb_build_object(
    'query_version', 1,
    'captured_at_utc', to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'pg_version', current_setting('server_version')
  ),
  'complete', jsonb_build_object('functions', true, 'triggers', true, 'constraints', true, 'indexes', true, 'privileges', true),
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
      'owner', pg_get_userbyid(p.proowner),
      'search_path', coalesce((SELECT substring(cfg.setting FROM '^search_path=(.*)$') FROM unnest(p.proconfig) AS cfg(setting) WHERE cfg.setting LIKE 'search_path=%'), ''),
      'proacl_is_default', p.proacl IS NULL,
      -- acl_explicit = SÓ o que está gravado em proacl (vazio quando proacl é nulo = ACL padrão; ver proacl_is_default)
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
    ) ORDER BY p.proname), '[]'::jsonb)
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname IN ('_may_inspect_user', 'has_role', 'cohost_rule_for_property', 'cohost_estimate_apply',
                         'trg_reservation_payout_guard', 'trg_reservation_payout_after', 'guard_account_membership_plan')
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
     WHERE NOT t.tgisinternal AND n.nspname = 'public'
       AND t.tgname IN ('reservation_payout_guard', 'reservation_payout_after', 'trg_guard_account_members_plan', 'trg_guard_account_invites_plan')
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
     WHERE n.nspname = 'public'
       AND k.conname IN ('property_owners_id_account_owner_id_key', 'properties_id_owner_id_key',
                         'owner_ledger_entries_ficha_mesma_conta_fkey', 'owner_ledger_entries_imovel_mesma_conta_fkey',
                         'owner_loose_documents_ficha_mesma_conta_fkey')
  ),
  'indexes', (
    SELECT coalesce(jsonb_agg(jsonb_build_object('table', 'public.' || tablename, 'name', indexname) ORDER BY indexname), '[]'::jsonb)
      FROM pg_indexes
     WHERE schemaname = 'public' AND indexname = 'reservation_payout_events_res_idx'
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
     WHERE n.nspname = 'public' AND c.relname = 'reservation_payout_events'
  )
) AS fotografia;

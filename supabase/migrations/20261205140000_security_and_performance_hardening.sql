-- FASE 1 — BLINDAGEM DE BANCO: SEGURANÇA E PERFORMANCE (05/12/2026)
-- Idempotente: toda alteração verifica a existência do objeto antes (blocos DO $$ / IF EXISTS / IF NOT EXISTS).
--
-- Decisões tomadas com o banco real (conferidas em produção antes de escrever):
--
-- 1) FUNÇÕES SECURITY DEFINER. Das 22 apontadas pelo linter, 12 são chamadas DENTRO de políticas de RLS
--    (has_role em 126 políticas, user_can_access_property em 45, is_account_member em 26 …) ou pela política do
--    canal de presença (can_join_presence_topic). Política de RLS executa a função com o papel de quem consulta:
--    revogar EXECUTE de `authenticated` faria praticamente toda leitura/gravação do painel cair em
--    "permission denied". Outras 6 são chamadas pelo servidor com o cliente DO USUÁRIO (convites, revisão de
--    aprendizado, busca de documentos do sistema, guarda de autorizações do card — gatilho SECURITY INVOKER).
--    Essas 18 ficam executáveis por `authenticated` (de propósito) e recebem só o search_path blindado.
--    Revogadas de authenticated/anon/PUBLIC (só service_role e as funções definer que as chamam): as 4 que não
--    estão em política nem são chamadas pelo cliente do usuário: _may_inspect_user, account_member_role_of,
--    has_active_subscription, user_owns_property_in_city.
--    search_path: todas passam a terminar em pg_temp, PRESERVANDO os schemas que cada uma já usava
--    (auth em current_verified_email, extensions em user_owns_property_in_city) — trocar por "public, pg_temp"
--    quebraria essas duas.
--
-- 2) TABELAS COM RLS E SEM POLÍTICA. Já negam tudo a anon/authenticated (RLS sem política = nada passa) e o
--    service_role ignora RLS. Aqui: revoga os privilégios de tabela que sobraram para anon/authenticated e cria a
--    política explícita de service_role (documenta o "só backend" e cala o linter). O tempo real não é afetado:
--    reservation_records_trash já estava sem privilégio e segue assinada normalmente.
--    Leitura do próprio dono, com limites:
--      · account_companies: SÓ SELECT (escrita direta deixaria alterar CNPJ e campos travados pela Receita sem o
--        validador — regra do titular: CNPJ validado só muda via suporte);
--      · billing_terms: SELECT só das colunas comerciais (sem `notes`/`updated_by`, anotações internas do admin);
--      · billing_period_snapshots: SELECT do próprio dono.
--
-- 3) ÍNDICES DUPLICADOS. Os 5 pares são idênticos (mesmas colunas, ordem e condição); fica o que sustenta
--    restrição (property_assignments_tenant_id_property_id_user_id_key) ou o de nome padrão.

------------------------------------------------------------------------------------------------------------------
-- 1. Funções SECURITY DEFINER
------------------------------------------------------------------------------------------------------------------
DO $$
DECLARE
  r record;
  base text;
  revogar text[] := ARRAY['_may_inspect_user', 'account_member_role_of', 'has_active_subscription', 'user_owns_property_in_city'];
  todas text[] := ARRAY[
    '_may_inspect_user', 'accept_my_account_invite', 'account_member_role_of', 'can_access_stakeholder_data',
    'can_join_presence_topic', 'can_manage_stay_authorizations', 'can_read_permission_catalog', 'can_read_system_doc',
    'current_verified_email', 'decline_my_account_invite', 'guest_ai_learning_review', 'has_active_subscription',
    'has_member_permission', 'has_role', 'is_account_member', 'match_ai_system_docs', 'member_can_see_property',
    'member_sees_all_properties', 'search_ai_system_docs_text', 'user_can_access_property', 'user_is_group_member',
    'user_owns_property_in_city'
  ];
BEGIN
  FOR r IN
    SELECT p.oid, p.proname, p.oid::regprocedure::text AS sig, coalesce(array_to_string(p.proconfig, ','), '') AS cfg
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef AND p.proname = ANY (todas)
  LOOP
    -- search_path atual sem pg_temp, + pg_temp no fim (cada overload tratado pela própria assinatura)
    base := coalesce(nullif(substring(r.cfg FROM 'search_path=([^,]*(,[^=,]*)*)'), ''), 'public');
    base := regexp_replace(regexp_replace(base, '\s*,?\s*pg_temp\s*', '', 'g'), '^\s*,|,\s*$', '', 'g');
    IF base = '' THEN base := 'public'; END IF;
    EXECUTE format('ALTER FUNCTION %s SET search_path = %s, pg_temp', r.sig, base);
    IF r.proname = ANY (revogar) THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
    END IF;
  END LOOP;
END $$;

------------------------------------------------------------------------------------------------------------------
-- 2. Tabelas só de backend: sem privilégio para anon/authenticated + política explícita de service_role
------------------------------------------------------------------------------------------------------------------
DO $$
DECLARE
  t text;
  so_backend text[] := ARRAY[
    'fiscal_attempt_evidence', 'fiscal_audit', 'fiscal_authorization_consumptions', 'fiscal_companies',
    'fiscal_document_files', 'fiscal_documents', 'fiscal_operation_attempts', 'fiscal_operation_authorizations',
    'fiscal_operations', 'fiscal_provider_connections', 'fiscal_services', 'fiscal_tenant_enablement',
    'fiscal_webhook_events',
    'airbnb_accounts', 'airbnb_sender_credentials', 'channex_pricing_keys', 'channex_unit_locks',
    'full_connect_conductors', 'malvo_webhook_events',
    'ai_cost_ledger', 'ai_price_versions', 'ai_usage_events', 'billing_sync_queue', 'account_card_checks',
    'guest_ai_generation_traces', 'guest_ai_guest_identities', 'guest_ai_guest_profiles',
    'guest_ai_listing_ai_periods', 'guest_ai_stay_memory_attempts', 'guest_ai_stay_memory_runs',
    'public_rate_hits', 'reservation_records_trash'
  ];
BEGIN
  FOREACH t IN ARRAY so_backend LOOP
    IF EXISTS (SELECT 1 FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname = t AND c.relkind = 'r') THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated', t);
      EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', t);
      EXECUTE format('DROP POLICY IF EXISTS "service_role_manage_all" ON public.%I', t);
      EXECUTE format('CREATE POLICY "service_role_manage_all" ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)', t);
    END IF;
  END LOOP;
END $$;

-- Leitura do próprio dono (escrita continua só pelo servidor, com validação)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname = 'account_companies' AND c.relkind = 'r') THEN
    ALTER TABLE public.account_companies ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public.account_companies FROM anon, authenticated;
    GRANT SELECT ON TABLE public.account_companies TO authenticated;
    GRANT ALL ON TABLE public.account_companies TO service_role;
    DROP POLICY IF EXISTS "account_companies_owner_access" ON public.account_companies;
    DROP POLICY IF EXISTS "account_companies_owner_read" ON public.account_companies;
    CREATE POLICY "account_companies_owner_read" ON public.account_companies FOR SELECT TO authenticated
      USING ((SELECT auth.uid()) = owner_id);
  END IF;

  IF EXISTS (SELECT 1 FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname = 'billing_terms' AND c.relkind = 'r') THEN
    ALTER TABLE public.billing_terms ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public.billing_terms FROM anon, authenticated;
    -- sem `notes` e `updated_by` (anotações internas do admin do SaaS)
    GRANT SELECT (owner_id, unit_cents, min_units, courtesy, billing_starts_at, updated_at, created_at)
      ON public.billing_terms TO authenticated;
    GRANT ALL ON TABLE public.billing_terms TO service_role;
    DROP POLICY IF EXISTS "billing_terms_owner_read" ON public.billing_terms;
    CREATE POLICY "billing_terms_owner_read" ON public.billing_terms FOR SELECT TO authenticated
      USING ((SELECT auth.uid()) = owner_id);
  END IF;

  IF EXISTS (SELECT 1 FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname = 'billing_period_snapshots' AND c.relkind = 'r') THEN
    ALTER TABLE public.billing_period_snapshots ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public.billing_period_snapshots FROM anon, authenticated;
    GRANT SELECT ON TABLE public.billing_period_snapshots TO authenticated;
    GRANT ALL ON TABLE public.billing_period_snapshots TO service_role;
    DROP POLICY IF EXISTS "billing_snapshots_owner_read" ON public.billing_period_snapshots;
    CREATE POLICY "billing_snapshots_owner_read" ON public.billing_period_snapshots FOR SELECT TO authenticated
      USING ((SELECT auth.uid()) = owner_id);
  END IF;
END $$;

------------------------------------------------------------------------------------------------------------------
-- 3. Índices duplicados (pares idênticos; fica o que sustenta restrição ou o de nome padrão)
------------------------------------------------------------------------------------------------------------------
DROP INDEX IF EXISTS public.city_references_group_idx;         -- = idx_city_references_group_id
DROP INDEX IF EXISTS public.idx_permission_nodes_parent;        -- = permission_nodes_parent_idx
DROP INDEX IF EXISTS public.property_assignments_unique_link;   -- = property_assignments_tenant_id_property_id_user_id_key (restrição UNIQUE)
DROP INDEX IF EXISTS public.idx_chat_conv_property_last;        -- = idx_pcc_property
DROP INDEX IF EXISTS public.idx_chat_msg_conv;                  -- = idx_pcm_conv

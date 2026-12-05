-- FASE 1.1 (05/12/2026) — expurgo definitivo das 24 tabelas da IA antiga + índices nas FKs vivas.
--
-- Conferido em produção antes de aplicar:
--   * nenhuma tabela viva tem FK apontando para as 24; nenhuma view, trigger ou cron job depende delas;
--   * nenhum código do app lê ou grava nelas (só o LiveSync as assinava — removidas no mesmo commit);
--   * 6 funções SQL órfãs as consultam e não são chamadas por ninguém: saem junto, senão ficariam quebradas.
-- PRESERVADAS (nunca tocadas aqui): ai_system_events, ai_cost_ledger, ai_system_docs, ai_alerts,
-- ai_price_versions, ai_usage_events e todas as guest_ai_* e assistant_*.
-- Idempotente: tudo com IF EXISTS / IF NOT EXISTS; pode rodar de novo sem erro.

-- 1) Funções órfãs que só consultavam as tabelas antigas.
DO $$
DECLARE
  orfas text[] := ARRAY[
    'bump_memory_usage', 'match_ai_kb_chunks', 'match_ai_memories', 'match_ai_precedents',
    'search_ai_kb_chunks_text', 'search_ai_memories_text'
  ];
  f regprocedure;
BEGIN
  -- pelo catálogo (qualquer assinatura), para não depender do schema do tipo vector
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p
           WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY (orfas) LOOP
    EXECUTE format('DROP FUNCTION IF EXISTS %s', f);
  END LOOP;
END $$;

-- 2) Tira da publicação do tempo real as tabelas que vão sair (as 11 que o LiveSync assinava e mais 4 que
--    também estavam publicadas).
DO $$
DECLARE
  sair_da_publicacao text[] := ARRAY[
    'ai_property_playbooks', 'ai_conversations', 'ai_conversation_channels', 'ai_conversation_summaries',
    'ai_messages', 'ai_knowledge_gaps', 'ai_precedents', 'ai_memories', 'ai_host_corrections',
    'ai_proactive_actions', 'ai_guest_memory',
    'ai_human_escalations', 'ai_learning_candidates', 'ai_prompt_change_candidates', 'ai_tenant_knowledge'
  ];
  t text;
BEGIN
  FOREACH t IN ARRAY sair_da_publicacao LOOP
    IF EXISTS (SELECT 1 FROM pg_publication_tables
               WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime DROP TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;

-- 3) As 24 tabelas da IA antiga.
DO $$
DECLARE
  dropar text[] := ARRAY[
    'ai_agent_evaluations', 'ai_agent_learning_metrics', 'ai_agent_metrics', 'ai_channel_connections',
    'ai_conversation_channels', 'ai_conversation_summaries', 'ai_conversations', 'ai_global_intelligence',
    'ai_host_corrections', 'ai_learning_impact_logs', 'ai_memories', 'ai_messages',
    'ai_operational_memory', 'ai_prompt_change_candidates', 'ai_tenant_knowledge', 'ai_property_playbooks',
    'ai_learning_candidates', 'ai_guest_memory', 'ai_knowledge_gaps', 'ai_precedents',
    'ai_human_escalations', 'ai_agent_logs', 'ai_proactive_actions', 'ai_kb_chunks'
  ];
  t text;
BEGIN
  FOREACH t IN ARRAY dropar LOOP
    EXECUTE format('DROP TABLE IF EXISTS public.%I CASCADE', t);
  END LOOP;
END $$;

-- 4) Índices nas colunas de FK das tabelas vivas (nenhuma tinha índice com a coluna na 1ª posição).
CREATE INDEX IF NOT EXISTS idx_properties_property_type_id ON public.properties (property_type_id);
CREATE INDEX IF NOT EXISTS idx_account_members_invited_by ON public.account_members (invited_by);
CREATE INDEX IF NOT EXISTS idx_account_member_invites_accepted_user ON public.account_member_invites (accepted_user_id);
CREATE INDEX IF NOT EXISTS idx_account_member_invites_invited_by ON public.account_member_invites (invited_by);
CREATE INDEX IF NOT EXISTS idx_account_member_permissions_member_user ON public.account_member_permissions (member_user_id);
CREATE INDEX IF NOT EXISTS idx_admin_invites_accepted_user ON public.admin_invites (accepted_user_id);
CREATE INDEX IF NOT EXISTS idx_guest_arrival_status_provider ON public.guest_arrival_status (assigned_provider_id);
CREATE INDEX IF NOT EXISTS idx_guest_arrival_status_cred_released_by ON public.guest_arrival_status (credentials_released_by);
CREATE INDEX IF NOT EXISTS idx_guest_arrival_status_late_checkout_by ON public.guest_arrival_status (late_checkout_by);
CREATE INDEX IF NOT EXISTS idx_property_owners_created_by ON public.property_owners (created_by);
CREATE INDEX IF NOT EXISTS idx_service_providers_created_by ON public.service_providers (created_by);
CREATE INDEX IF NOT EXISTS idx_service_providers_member_user ON public.service_providers (member_user_id);
CREATE INDEX IF NOT EXISTS idx_tasks_owner_contact_id ON public.tasks (owner_contact_id);
CREATE INDEX IF NOT EXISTS idx_tasks_provider_report_by ON public.tasks (provider_report_by);
CREATE INDEX IF NOT EXISTS idx_task_completions_resolved_by_provider ON public.task_completions (resolved_by_provider_id);
CREATE INDEX IF NOT EXISTS idx_reservation_records_created_by ON public.reservation_records (created_by);
CREATE INDEX IF NOT EXISTS idx_reservation_records_situation_id ON public.reservation_records (situation_id);
CREATE INDEX IF NOT EXISTS idx_owner_ledger_entries_created_by ON public.owner_ledger_entries (created_by);
CREATE INDEX IF NOT EXISTS idx_owner_ledger_entries_property_id ON public.owner_ledger_entries (property_id);
CREATE INDEX IF NOT EXISTS idx_owner_ledger_entries_stakeholder_id ON public.owner_ledger_entries (stakeholder_id);
CREATE INDEX IF NOT EXISTS idx_permission_assignments_node_id ON public.permission_assignments (permission_node_id);
CREATE INDEX IF NOT EXISTS idx_property_assignments_property_id ON public.property_assignments (property_id);
CREATE INDEX IF NOT EXISTS idx_assistant_messages_user_id ON public.assistant_messages (user_id);

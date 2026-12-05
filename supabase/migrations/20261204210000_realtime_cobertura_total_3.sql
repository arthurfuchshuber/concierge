-- COBERTURA TOTAL DO TEMPO REAL, 3ª PARTE (04/12/2026)
-- Incidente: o app assinava 76 tabelas, mas 35 (as da 2ª parte, 20261109090000, que ficou "aguardando
-- aprovação") nunca entraram na publicação `supabase_realtime`. O Supabase recusa a assinatura inteira quando
-- uma tabela está fora da publicação, então o tempo real ficou fora do ar para todos de 09/11 a 04/12 (o banco
-- não tinha nenhuma assinatura viva). Aplicado em produção em 04/12/2026; este arquivo garante o mesmo estado.
-- Regra (titular): toda ação precisa aparecer na hora para todo mundo. Publica TODA tabela que `LiveSync`
-- assina, com as mesmas salvaguardas: só tabela que existe e tem RLS ligada (o Realtime entrega só as linhas
-- que a política permite). Idempotente: pode rodar de novo sem erro.
-- O teste `live-sync-publication.test.ts` falha se o app assinar uma tabela que nenhuma migration publica.
DO $$
DECLARE
  t text;
  alvo text[] := ARRAY[
    'tasks',
    'task_completions',
    'task_recurrences',
    'reservation_records',
    'guest_arrival_status',
    'property_reservations',
    'properties',
    'property_owners',
    'service_providers',
    'property_providers',
    'property_recommendations',
    'stakeholder_activities',
    'stakeholder_events',
    'property_chat_conversations',
    'property_chat_messages',
    'account_members',
    'property_assignments',
    'guide_access_logs',
    'property_manual_items',
    'property_faqs',
    'property_checkout_items',
    'property_emergency_contacts',
    'property_types',
    'city_references',
    'city_reference_groups',
    'city_reference_group_members',
    'property_details',
    'property_daily_tips',
    'property_listing_raw_data',
    'ai_alerts',
    'account_member_permissions',
    'account_member_invites',
    'permission_assignments',
    'owner_ledger_entries',
    'owner_loose_documents',
    'clicksign_documents',
    'reservation_records_trash',
    'stakeholder_link_aliases',
    'provider_categories',
    'airbnb_accounts',
    'assistant_threads',
    'assistant_messages',
    'channex_twin_links',
    'channex_account_settings',
    'full_connect_conductors',
    'guest_ai_ops_actions',
    'guest_ai_learning_entries',
    'host_faqs',
    'service_situations',
    'profiles',
    'subscriptions',
    'user_roles',
    'property_playbook_entries',
    'ai_property_playbooks',
    'property_rec_exclusions',
    'ai_conversations',
    'ai_conversation_channels',
    'ai_conversation_summaries',
    'ai_messages',
    'ai_knowledge_gaps',
    'ai_precedents',
    'ai_memories',
    'ai_host_corrections',
    'ai_proactive_actions',
    'ai_guest_memory',
    'permission_nodes',
    'poi_categories',
    'poi_tags',
    'sigma_city_faqs',
    'sigma_city_marketplace',
    'sigma_city_packs',
    'sigma_city_recommendations',
    'city_daily_news',
    'guest_ai_turns',
    'guest_ai_human_decisions',
    'guest_ai_regional_situations'
  ];
BEGIN
  FOREACH t IN ARRAY alvo LOOP
    IF EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = t AND c.relkind = 'r' AND c.relrowsecurity
    ) AND NOT EXISTS (
      SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;

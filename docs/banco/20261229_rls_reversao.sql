-- REVERSÃO de supabase/migrations/20261229110000_rls_acesso_uma_vez_por_consulta.sql
-- Devolve cada política do esquema public ao texto que tinha em 29/12/2026, antes do ajuste (lido do banco em produção).
-- NÃO é migration: só rode se precisar desfazer. A função accessible_property_ids() pode ficar (sem uso, é inofensiva).
BEGIN;
SET LOCAL search_path = public;
ALTER POLICY "SaaS admin reads all" ON public.account_member_invites USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads all" ON public.account_member_permissions USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads all" ON public.account_members USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY account_user_activities_select ON public.account_user_activities USING (((account_owner_id = auth.uid()) OR has_role(auth.uid(), 'admin'::app_role) OR (EXISTS ( SELECT 1
   FROM account_members m
  WHERE ((m.owner_id = account_user_activities.account_owner_id) AND (m.member_user_id = auth.uid()) AND (m.role = 'owner'::account_member_role) AND (m.status = 'active'::account_member_status))))));
ALTER POLICY "Admins manage alerts" ON public.ai_alerts USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Admins can view audit logs" ON public.audit_logs USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Admins leem modo de operação" ON public.channex_account_settings USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admins read channex logs" ON public.channex_api_logs USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admins read ari calendar" ON public.channex_ari_calendar USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admins read ari outbox" ON public.channex_ari_outbox USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admins read booking acks" ON public.channex_booking_acks USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Admins read channex raw records" ON public.channex_raw_records USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Twin links visible to owner, members and admins" ON public.channex_twin_links USING ((has_role(auth.uid(), 'admin'::app_role) OR (owner_id = auth.uid()) OR ((owner_id IS NOT NULL) AND is_account_member(auth.uid(), owner_id))));
ALTER POLICY "SaaS admin reads all" ON public.chat_message_feedback USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads" ON public.city_daily_news USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads" ON public.city_daily_pulse USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "members: group members can remove" ON public.city_reference_group_members USING ((user_is_group_member(auth.uid(), group_id) OR (EXISTS ( SELECT 1
   FROM properties p
  WHERE ((p.id = city_reference_group_members.property_id) AND (p.owner_id = auth.uid())))) OR has_role(auth.uid(), 'admin'::app_role)));
ALTER POLICY "members: visible to group members" ON public.city_reference_group_members USING ((user_is_group_member(auth.uid(), group_id) OR has_role(auth.uid(), 'admin'::app_role)));
ALTER POLICY "groups: account holders can create" ON public.city_reference_groups WITH CHECK (((auth.uid() = created_by) AND (has_role(auth.uid(), 'admin'::app_role) OR (EXISTS ( SELECT 1
   FROM properties p
  WHERE (p.owner_id = auth.uid()))))));
ALTER POLICY "groups: members delete" ON public.city_reference_groups USING ((user_is_group_member(auth.uid(), id) OR has_role(auth.uid(), 'admin'::app_role)));
ALTER POLICY "groups: members read" ON public.city_reference_groups USING ((user_is_group_member(auth.uid(), id) OR has_role(auth.uid(), 'admin'::app_role)));
ALTER POLICY "groups: members update" ON public.city_reference_groups USING ((user_is_group_member(auth.uid(), id) OR has_role(auth.uid(), 'admin'::app_role))) WITH CHECK ((user_is_group_member(auth.uid(), id) OR has_role(auth.uid(), 'admin'::app_role)));
ALTER POLICY "city_reference_jobs admin all" ON public.city_reference_jobs USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "admin all city refs" ON public.city_references USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "city_references admin read all" ON public.city_references USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "city_references admin write" ON public.city_references USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "city_references owners read own scope" ON public.city_references USING ((((group_id IS NOT NULL) AND user_is_group_member(( SELECT auth.uid() AS uid), group_id)) OR ((property_id IS NOT NULL) AND user_can_access_property(( SELECT auth.uid() AS uid), property_id))));
ALTER POLICY "SaaS admin reads all" ON public.clicksign_documents USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Admins can read fila_webhooks_channex" ON public.fila_webhooks_channex USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "decisões: membros do imóvel leem" ON public.guest_ai_human_decisions USING (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "ocorrências: membros do imóvel leem" ON public.guest_ai_incidents USING (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "learning entries readable by property team" ON public.guest_ai_learning_entries USING (((owner_id = auth.uid()) OR has_role(auth.uid(), 'admin'::app_role) OR member_can_see_property(auth.uid(), owner_id, property_id)));
ALTER POLICY "learning events readable by property team" ON public.guest_ai_learning_events USING ((EXISTS ( SELECT 1
   FROM guest_ai_learning_entries e
  WHERE ((e.id = guest_ai_learning_events.entry_id) AND ((e.owner_id = auth.uid()) OR has_role(auth.uid(), 'admin'::app_role) OR member_can_see_property(auth.uid(), e.owner_id, e.property_id))))));
ALTER POLICY "ops: membros do imóvel leem a auditoria" ON public.guest_ai_ops_actions USING (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "presence: membros do imóvel leem a auditoria" ON public.guest_ai_presence_shadow USING (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "situações regionais: equipe da conta lê" ON public.guest_ai_regional_situations USING (((owner_id = auth.uid()) OR has_role(auth.uid(), 'admin'::app_role) OR is_account_member(auth.uid(), owner_id)));
ALTER POLICY "ia: membros do imóvel leem turnos vigentes" ON public.guest_ai_turns USING (((expires_at > now()) AND user_can_access_property(auth.uid(), property_id)));
ALTER POLICY "SaaS admin reads all" ON public.guest_arrival_status USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY arrival_status_delete_property_access ON public.guest_arrival_status USING (user_can_access_property(auth.uid(), property_id));
ALTER POLICY arrival_status_insert_property_access ON public.guest_arrival_status WITH CHECK (user_can_access_property(auth.uid(), property_id));
ALTER POLICY arrival_status_select_property_access ON public.guest_arrival_status USING (user_can_access_property(auth.uid(), property_id));
ALTER POLICY arrival_status_update_property_access ON public.guest_arrival_status USING (user_can_access_property(auth.uid(), property_id)) WITH CHECK (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "Members can update guide access logs" ON public.guide_access_logs USING (user_can_access_property(auth.uid(), property_id)) WITH CHECK (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "SaaS admin reads all" ON public.guide_access_logs USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "guide_access_logs member read" ON public.guide_access_logs USING (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "SaaS admin reads all" ON public.guide_section_events USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "guide_section_events member read" ON public.guide_section_events USING (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "SaaS admin reads all" ON public.host_behavior USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads all" ON public.host_faqs USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads all" ON public.host_knowledge USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Owner manages own whatsapp config" ON public.host_whatsapp_config USING (((auth.uid() = owner_id) OR has_role(auth.uid(), 'admin'::app_role))) WITH CHECK (((auth.uid() = owner_id) OR has_role(auth.uid(), 'admin'::app_role)));
ALTER POLICY "Admins can read landing leads" ON public.landing_leads USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads all" ON public.ops_push_log USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads all" ON public.permission_assignments USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads all" ON public.permission_audit USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Admins do SaaS podem ler o status de migracao" ON public.permission_migration_status USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admins read slug history" ON public.permission_node_slug_history USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads all" ON public.permission_nodes USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admins read sync runs" ON public.permission_sync_runs USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Admins manage categories" ON public.poi_categories USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Owners and admins read engagement events" ON public.poi_engagement_events USING ((EXISTS ( SELECT 1
   FROM properties p
  WHERE ((p.id = poi_engagement_events.property_id) AND ((p.owner_id = auth.uid()) OR has_role(auth.uid(), 'admin'::app_role))))));
ALTER POLICY "Admins manage tags" ON public.poi_tags USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Admins can view all profiles" ON public.profiles USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "admin all properties" ON public.properties USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads all" ON public.property_assignments USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Account members can view conversations" ON public.property_chat_conversations USING (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "Chat responders can update conversations" ON public.property_chat_conversations USING ((user_can_access_property(auth.uid(), property_id) AND (EXISTS ( SELECT 1
   FROM properties p
  WHERE ((p.id = property_chat_conversations.property_id) AND has_member_permission(auth.uid(), p.owner_id, 'chat_respond'::member_permission)))))) WITH CHECK ((user_can_access_property(auth.uid(), property_id) AND (EXISTS ( SELECT 1
   FROM properties p
  WHERE ((p.id = property_chat_conversations.property_id) AND has_member_permission(auth.uid(), p.owner_id, 'chat_respond'::member_permission))))));
ALTER POLICY "SaaS admin reads all" ON public.property_chat_conversations USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Account members can view messages" ON public.property_chat_messages USING ((EXISTS ( SELECT 1
   FROM property_chat_conversations c
  WHERE ((c.id = property_chat_messages.conversation_id) AND user_can_access_property(auth.uid(), c.property_id)))));
ALTER POLICY "Chat responders can delete team messages" ON public.property_chat_messages USING (((sender_type IS DISTINCT FROM 'guest'::chat_sender_type) AND (EXISTS ( SELECT 1
   FROM (property_chat_conversations c
     JOIN properties p ON ((p.id = c.property_id)))
  WHERE ((c.id = property_chat_messages.conversation_id) AND user_can_access_property(auth.uid(), c.property_id) AND has_member_permission(auth.uid(), p.owner_id, 'chat_respond'::member_permission))))));
ALTER POLICY "Chat responders can insert team messages" ON public.property_chat_messages WITH CHECK (((sender_type = 'human'::chat_sender_type) AND ((sender_user_id IS NULL) OR (sender_user_id = auth.uid())) AND (EXISTS ( SELECT 1
   FROM (property_chat_conversations c
     JOIN properties p ON ((p.id = c.property_id)))
  WHERE ((c.id = property_chat_messages.conversation_id) AND user_can_access_property(auth.uid(), c.property_id) AND has_member_permission(auth.uid(), p.owner_id, 'chat_respond'::member_permission))))));
ALTER POLICY "Chat responders can update team messages" ON public.property_chat_messages USING (((sender_type IS DISTINCT FROM 'guest'::chat_sender_type) AND (EXISTS ( SELECT 1
   FROM (property_chat_conversations c
     JOIN properties p ON ((p.id = c.property_id)))
  WHERE ((c.id = property_chat_messages.conversation_id) AND user_can_access_property(auth.uid(), c.property_id) AND has_member_permission(auth.uid(), p.owner_id, 'chat_respond'::member_permission)))))) WITH CHECK (((sender_type IS DISTINCT FROM 'guest'::chat_sender_type) AND (EXISTS ( SELECT 1
   FROM (property_chat_conversations c
     JOIN properties p ON ((p.id = c.property_id)))
  WHERE ((c.id = property_chat_messages.conversation_id) AND user_can_access_property(auth.uid(), c.property_id) AND has_member_permission(auth.uid(), p.owner_id, 'chat_respond'::member_permission))))));
ALTER POLICY "SaaS admin reads all" ON public.property_chat_messages USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "admin all checkout" ON public.property_checkout_items USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads all" ON public.property_daily_tips USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Owners and team can read property details" ON public.property_details USING (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "Owners and team can write property details" ON public.property_details USING (user_can_access_property(auth.uid(), property_id)) WITH CHECK (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "SaaS admin reads all" ON public.property_details USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "admin all emergency" ON public.property_emergency_contacts USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "admin all faqs" ON public.property_faqs USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Owner, members and admins read listing data" ON public.property_listing_raw_data USING (((owner_id = auth.uid()) OR has_role(auth.uid(), 'admin'::app_role) OR member_can_see_property(auth.uid(), owner_id, property_id)));
ALTER POLICY "admin all manual" ON public.property_manual_items USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads all" ON public.property_owners USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Scoped members see related owners" ON public.property_owners USING ((has_role(auth.uid(), 'admin'::app_role) OR member_sees_all_properties(auth.uid(), account_owner_id) OR (EXISTS ( SELECT 1
   FROM properties p
  WHERE ((p.owner_contact_id = property_owners.id) AND user_can_access_property(auth.uid(), p.id))))));
ALTER POLICY property_playbook_entries_delete ON public.property_playbook_entries USING ((user_can_access_property(( SELECT auth.uid() AS uid), property_id) AND (( SELECT has_role(auth.uid(), 'admin'::app_role) AS has_role) OR (EXISTS ( SELECT 1
   FROM properties p
  WHERE ((p.id = property_playbook_entries.property_id) AND has_member_permission(( SELECT auth.uid() AS uid), p.owner_id, 'library_edit'::member_permission)))))));
ALTER POLICY property_playbook_entries_insert ON public.property_playbook_entries WITH CHECK ((user_can_access_property(( SELECT auth.uid() AS uid), property_id) AND (( SELECT has_role(auth.uid(), 'admin'::app_role) AS has_role) OR (EXISTS ( SELECT 1
   FROM properties p
  WHERE ((p.id = property_playbook_entries.property_id) AND has_member_permission(( SELECT auth.uid() AS uid), p.owner_id, 'library_edit'::member_permission)))))));
ALTER POLICY property_playbook_entries_read ON public.property_playbook_entries USING (user_can_access_property(auth.uid(), property_id));
ALTER POLICY property_playbook_entries_update ON public.property_playbook_entries USING ((user_can_access_property(( SELECT auth.uid() AS uid), property_id) AND (( SELECT has_role(auth.uid(), 'admin'::app_role) AS has_role) OR (EXISTS ( SELECT 1
   FROM properties p
  WHERE ((p.id = property_playbook_entries.property_id) AND has_member_permission(( SELECT auth.uid() AS uid), p.owner_id, 'library_edit'::member_permission))))))) WITH CHECK ((user_can_access_property(( SELECT auth.uid() AS uid), property_id) AND (( SELECT has_role(auth.uid(), 'admin'::app_role) AS has_role) OR (EXISTS ( SELECT 1
   FROM properties p
  WHERE ((p.id = property_playbook_entries.property_id) AND has_member_permission(( SELECT auth.uid() AS uid), p.owner_id, 'library_edit'::member_permission)))))));
ALTER POLICY "Account can manage property providers" ON public.property_providers USING (((account_owner_id = auth.uid()) OR (is_account_member(auth.uid(), account_owner_id) AND user_can_access_property(auth.uid(), property_id)))) WITH CHECK (((account_owner_id = auth.uid()) OR (is_account_member(auth.uid(), account_owner_id) AND user_can_access_property(auth.uid(), property_id))));
ALTER POLICY "SaaS admin reads all" ON public.property_providers USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads" ON public.property_rec_exclusions USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "admin all recs" ON public.property_recommendations USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Owners/members can manage reservations" ON public.property_reservations USING (user_can_access_property(auth.uid(), property_id)) WITH CHECK (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "Owners/members can read reservations" ON public.property_reservations USING (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "SaaS admin reads all" ON public.property_reservations USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "property_reservations member read" ON public.property_reservations USING (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "Owners and members can read slug history" ON public.property_slug_history USING (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "SaaS admin reads all" ON public.property_slug_history USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads all" ON public.property_types USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Admins can manage propriedades" ON public.propriedades USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads all" ON public.provider_categories USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Admins can manage reservas" ON public.reservas USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads all" ON public.reservation_records USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Staff can delete reservation records" ON public.reservation_records USING (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "Staff can insert reservation records" ON public.reservation_records WITH CHECK (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "Staff can update reservation records" ON public.reservation_records USING (user_can_access_property(auth.uid(), property_id)) WITH CHECK (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "Staff can view reservation records" ON public.reservation_records USING (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "SaaS admin reads all" ON public.service_providers USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Scoped members see related providers" ON public.service_providers USING ((has_role(auth.uid(), 'admin'::app_role) OR member_sees_all_properties(auth.uid(), account_owner_id) OR (member_user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM property_providers pp
  WHERE ((pp.provider_id = service_providers.id) AND user_can_access_property(auth.uid(), pp.property_id))))));
ALTER POLICY sigma_faqs_admin_write ON public.sigma_city_faqs USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY sigma_mkt_admin_write ON public.sigma_city_marketplace USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY sigma_packs_admin_write ON public.sigma_city_packs USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY sigma_recs_admin_write ON public.sigma_city_recommendations USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads all" ON public.stakeholder_activities USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads all" ON public.stakeholder_events USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads all" ON public.stakeholder_link_aliases USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Admins can view all subscriptions" ON public.subscriptions USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "SaaS admin reads all" ON public.task_completions USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY task_recurrences_delete ON public.task_recurrences USING (user_can_access_property(auth.uid(), property_id));
ALTER POLICY task_recurrences_insert ON public.task_recurrences WITH CHECK (user_can_access_property(auth.uid(), property_id));
ALTER POLICY task_recurrences_select ON public.task_recurrences USING (user_can_access_property(auth.uid(), property_id));
ALTER POLICY task_recurrences_update ON public.task_recurrences USING (user_can_access_property(auth.uid(), property_id)) WITH CHECK (user_can_access_property(auth.uid(), property_id));
ALTER POLICY "Account can manage tasks" ON public.tasks USING (((auth.uid() = account_owner_id) OR (is_account_member(auth.uid(), account_owner_id) AND (((property_id IS NOT NULL) AND user_can_access_property(auth.uid(), property_id)) OR ((property_id IS NULL) AND member_sees_all_properties(auth.uid(), account_owner_id)))))) WITH CHECK (((auth.uid() = account_owner_id) OR (is_account_member(auth.uid(), account_owner_id) AND (((property_id IS NOT NULL) AND user_can_access_property(auth.uid(), property_id)) OR ((property_id IS NULL) AND member_sees_all_properties(auth.uid(), account_owner_id))))));
ALTER POLICY "SaaS admin reads all" ON public.tasks USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Admins can view all roles" ON public.user_roles USING (has_role(auth.uid(), 'admin'::app_role));
ALTER POLICY "Owner manages own whatsapp templates" ON public.whatsapp_templates USING (((auth.uid() = owner_id) OR has_role(auth.uid(), 'admin'::app_role))) WITH CHECK (((auth.uid() = owner_id) OR has_role(auth.uid(), 'admin'::app_role)));
COMMIT;

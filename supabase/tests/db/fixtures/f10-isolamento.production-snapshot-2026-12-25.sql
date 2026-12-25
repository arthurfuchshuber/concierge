-- F10 (25/12/2026): fotografia do catálogo de produção (só leitura) das funções e políticas que separam uma conta da
-- outra. Só estrutura, nenhum dado. Usada apenas no banco efêmero dos testes; não é migration e nada aqui é aplicado.
-- O teste confere o md5 do corpo de cada função contra o de produção.

CREATE OR REPLACE FUNCTION public._may_inspect_user(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN coalesce(auth.role(), '') NOT IN ('anon', 'authenticated')
    WHEN _user_id = auth.uid() THEN true
    ELSE public.has_role(auth.uid(), 'admin'::public.app_role)
  END
$function$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case
    when auth.uid() is null then exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
    when _user_id = auth.uid()
      or exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin'::public.app_role)
      then exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
    else false
  end
$function$;

CREATE OR REPLACE FUNCTION public.is_account_member(_user_id uuid, _owner_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT (public._may_inspect_user(_user_id) OR auth.uid() = _owner_id) AND EXISTS (
    SELECT 1 FROM public.account_members
    WHERE member_user_id = _user_id AND owner_id = _owner_id AND status = 'active'
  );
$function$;

CREATE OR REPLACE FUNCTION public.account_member_role_of(_user_id uuid, _owner_id uuid)
 RETURNS account_member_role
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT role FROM public.account_members
  WHERE member_user_id = _user_id AND owner_id = _owner_id AND status = 'active'
    AND (public._may_inspect_user(_user_id) OR _owner_id = auth.uid())
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.member_can_see_property(_user_id uuid, _owner_id uuid, _property_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT (public._may_inspect_user(_user_id) OR _owner_id = auth.uid())
    AND public.is_account_member(_user_id, _owner_id)
    AND (
      EXISTS (SELECT 1 FROM public.account_members am
        WHERE am.member_user_id = _user_id AND am.owner_id = _owner_id
          AND am.status = 'active' AND am.all_properties IS TRUE)
      OR EXISTS (SELECT 1 FROM public.property_assignments pa
        WHERE pa.user_id = _user_id AND pa.property_id = _property_id
          AND pa.tenant_id = _owner_id
          AND COALESCE(pa.status, 'active') = 'active')
    );
$function$;

CREATE OR REPLACE FUNCTION public.member_sees_all_properties(_user_id uuid, _owner_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT (public._may_inspect_user(_user_id) OR auth.uid() = _owner_id) AND (_user_id = _owner_id OR EXISTS (
    SELECT 1 FROM public.account_members am
    WHERE am.member_user_id = _user_id AND am.owner_id = _owner_id
      AND am.status = 'active' AND am.all_properties IS TRUE));
$function$;

CREATE OR REPLACE FUNCTION public.user_can_access_property(_user_id uuid, _property_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    (
      _user_id = (SELECT auth.uid())
      -- Chamadas internas de serviço não possuem papel de usuário final
      OR COALESCE((SELECT auth.role()), '') NOT IN ('authenticated', 'anon')
      OR public.has_role((SELECT auth.uid()), 'admin')
    )
    -- Usuário obrigado a trocar senha não tem permissão para ler ou alterar
    -- dados da propriedade diretamente via PostgREST
    AND (
      COALESCE((auth.jwt() -> 'app_metadata' ->> 'must_change_password')::boolean, false) IS NOT TRUE
      AND COALESCE((auth.jwt() -> 'user_metadata' ->> 'must_change_password')::boolean, false) IS NOT TRUE
    )
    AND EXISTS (
      SELECT 1 FROM public.properties p
      WHERE p.id = _property_id
        AND (
          p.owner_id = _user_id
          OR public.member_can_see_property(_user_id, p.owner_id, p.id)
        )
    );
$function$;

CREATE OR REPLACE FUNCTION public.has_member_permission(_user_id uuid, _owner_id uuid, _permission member_permission)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_row public.account_member_permissions%ROWTYPE;
  v_member_role text;
  v_is_provider boolean;
BEGIN
  IF _user_id IS NULL OR _owner_id IS NULL THEN
    RETURN false;
  END IF;

  -- NOVO: só responde sobre quem o chamador pode inspecionar.
  IF NOT (public._may_inspect_user(_user_id) OR auth.uid() = _owner_id) THEN
    RETURN false;
  END IF;

  IF _user_id = _owner_id THEN
    RETURN true;
  END IF;

  SELECT role INTO v_member_role
  FROM public.account_members
  WHERE owner_id = _owner_id
    AND member_user_id = _user_id
    AND status = 'active';

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- FASE 52: prestador de serviço só enxerga a operação.
  SELECT EXISTS (
    SELECT 1 FROM public.service_providers
    WHERE member_user_id = _user_id
  ) INTO v_is_provider;

  IF v_is_provider THEN
    IF _permission = 'operation_view'::public.member_permission THEN
      RETURN true;
    END IF;
    RETURN false;
  END IF;

  IF v_member_role = 'owner' THEN
    RETURN true;
  END IF;

  SELECT * INTO v_row
  FROM public.account_member_permissions
  WHERE owner_id = _owner_id
    AND member_user_id = _user_id
    AND permission = _permission;

  IF FOUND THEN
    RETURN COALESCE(v_row.granted, false);
  END IF;

  IF v_member_role = 'agent' THEN
    RETURN true;
  END IF;

  IF v_member_role = 'viewer' THEN
    IF _permission::text LIKE '%_view' THEN
      RETURN true;
    END IF;
    RETURN false;
  END IF;

  RETURN false;
END;
$function$;

CREATE OR REPLACE FUNCTION public.can_access_stakeholder_data(_user_id uuid, _owner_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT _user_id IS NOT NULL
     AND _owner_id IS NOT NULL
     AND (auth.uid() IS NULL OR _user_id = auth.uid())
     AND (
       _user_id = _owner_id
       OR public.account_member_role_of(_user_id, _owner_id) = 'owner'
       OR public.has_member_permission(_user_id, _owner_id, 'clients_manage')
       OR public.has_member_permission(_user_id, _owner_id, 'operation_edit')
     );
$function$;

CREATE OR REPLACE FUNCTION public.user_is_group_member(_user_id uuid, _group_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    _user_id IS NOT NULL
    AND (
      COALESCE(current_setting('role', true), 'none')
        NOT IN ('authenticated', 'anon')
      OR _user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1
      FROM public.city_reference_group_members m
      JOIN public.properties p ON p.id = m.property_id
      WHERE m.group_id = _group_id
        AND p.owner_id = _user_id
    );
$function$;

CREATE OR REPLACE FUNCTION public.can_join_presence_topic(_topic text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _kind text;
  _id text;
  _uid uuid := auth.uid();
  _entity uuid;
BEGIN
  IF _uid IS NULL OR _topic IS NULL THEN RETURN false; END IF;
  IF _topic NOT LIKE 'presence:%' THEN RETURN false; END IF;

  _kind := split_part(substring(_topic from 10), ':', 1);
  _id   := split_part(substring(_topic from 10), ':', 2);

  IF public.has_role(_uid, 'admin'::app_role) THEN RETURN true; END IF;

  BEGIN
    _entity := _id::uuid;
  EXCEPTION WHEN others THEN
    RETURN false;
  END;

  IF _kind = 'property' THEN
    RETURN EXISTS (
      SELECT 1 FROM public.properties p
      WHERE p.id = _entity
        AND (p.owner_id = _uid OR public.member_can_see_property(_uid, p.owner_id, p.id))
    );
  ELSIF _kind = 'stakeholder' THEN
    RETURN EXISTS (
      SELECT 1 FROM public.property_owners o
      WHERE o.id = _entity AND public.can_access_stakeholder_data(_uid, o.account_owner_id)
    ) OR EXISTS (
      SELECT 1 FROM public.service_providers s
      WHERE s.id = _entity AND public.can_access_stakeholder_data(_uid, s.account_owner_id)
    );
  END IF;

  -- Catálogos globais ('poi-category', 'poi-tag', 'insight', 'ia-knowledge')
  -- são editados apenas pela equipe interna: já liberados acima pelo has_role
  -- admin. Qualquer outro usuário autenticado não entra nesses canais.
  RETURN false;
END;
$function$;

CREATE OR REPLACE FUNCTION public.can_edit_task_finance(_tenant uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT auth.uid() IS NULL
      OR auth.uid() = _tenant
      OR public.has_role(auth.uid(), 'admin')
      OR public.has_member_permission(auth.uid(), _tenant, 'operation_edit')
$function$;

CREATE OR REPLACE FUNCTION public.current_verified_email()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
  SELECT lower(u.email)
  FROM auth.users u
  WHERE u.id = auth.uid()
    AND u.email_confirmed_at IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM auth.identities i
      WHERE i.user_id = u.id
        AND i.provider IN ('email', 'google', 'apple')
        AND lower(i.identity_data->>'email') = lower(u.email)
    )
$function$;

CREATE OR REPLACE FUNCTION public.decline_my_account_invite(_invite_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  caller_id uuid := auth.uid();
  caller_email text;
BEGIN
  IF caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  caller_email := public.current_verified_email();
  IF caller_email IS NULL OR caller_email = '' THEN
    RAISE EXCEPTION 'E-mail não confirmado' USING ERRCODE = '28000';
  END IF;
  UPDATE public.account_member_invites
     SET status = 'declined', updated_at = now()
   WHERE id = _invite_id AND status = 'pending' AND lower(email) = caller_email;
  RETURN FOUND;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guest_ai_learning_review(p_id uuid, p_action text, p_note text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare e public.guest_ai_learning_entries%rowtype; v_next text;
begin
  if auth.uid() is null then raise exception 'no_reviewer'; end if;
  select * into e from public.guest_ai_learning_entries where id = p_id for update;
  if not found then raise exception 'not_found'; end if;
  if not (e.owner_id = auth.uid()
          or has_role(auth.uid(), 'admin'::app_role)
          or has_member_permission(auth.uid(), e.owner_id, 'ai_train'::member_permission)) then
    raise exception 'not_authorized';
  end if;
  v_next := case
    when e.status = 'pending'  and p_action = 'approve' then 'approved'
    when e.status = 'pending'  and p_action = 'reject'  then 'rejected'
    when e.status = 'approved' and p_action = 'revoke'  then 'revoked'
    else null end;
  if v_next is null then raise exception 'invalid_transition'; end if;
  update public.guest_ai_learning_entries
     set status = v_next, decided_by = auth.uid(), decided_at = now(),
         decision_note = left(nullif(btrim(p_note), ''), 300)
   where id = p_id;
  insert into public.guest_ai_learning_events (entry_id, status, actor, note)
  values (p_id, v_next, auth.uid(), left(nullif(btrim(p_note), ''), 300));
  return v_next;
end $function$;

-- Políticas (uma família de tabela por mecanismo)
CREATE POLICY "Titular gerencia suas chaves de API" ON public.account_api_keys FOR ALL TO authenticated USING ((owner_id = auth.uid())) WITH CHECK ((owner_id = auth.uid()));
CREATE POLICY "calendar_import_select" ON public.channex_calendar_import FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1 FROM properties p WHERE ((p.id = channex_calendar_import.property_id) AND (p.owner_id = auth.uid())))));
CREATE POLICY "Account can manage tasks" ON public.tasks FOR ALL TO authenticated USING (((auth.uid() = account_owner_id) OR (is_account_member(auth.uid(), account_owner_id) AND (((property_id IS NOT NULL) AND user_can_access_property(auth.uid(), property_id)) OR ((property_id IS NULL) AND member_sees_all_properties(auth.uid(), account_owner_id)))))) WITH CHECK (((auth.uid() = account_owner_id) OR (is_account_member(auth.uid(), account_owner_id) AND (((property_id IS NOT NULL) AND user_can_access_property(auth.uid(), property_id)) OR ((property_id IS NULL) AND member_sees_all_properties(auth.uid(), account_owner_id))))));
CREATE POLICY "learning entries readable by property team" ON public.guest_ai_learning_entries FOR SELECT TO authenticated USING (((owner_id = auth.uid()) OR has_role(auth.uid(), 'admin'::app_role) OR member_can_see_property(auth.uid(), owner_id, property_id)));
CREATE POLICY "Account can manage owners" ON public.property_owners FOR ALL TO authenticated USING (can_access_stakeholder_data(auth.uid(), account_owner_id)) WITH CHECK (can_access_stakeholder_data(auth.uid(), account_owner_id));
CREATE POLICY "Scoped members see related owners" ON public.property_owners AS RESTRICTIVE FOR ALL TO authenticated USING ((has_role(auth.uid(), 'admin'::app_role) OR member_sees_all_properties(auth.uid(), account_owner_id) OR (EXISTS ( SELECT 1 FROM properties p WHERE ((p.owner_contact_id = property_owners.id) AND user_can_access_property(auth.uid(), p.id))))));
CREATE POLICY "groups: members read" ON public.city_reference_groups FOR SELECT TO authenticated USING ((user_is_group_member(auth.uid(), id) OR has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "groups: members update" ON public.city_reference_groups FOR UPDATE TO authenticated USING ((user_is_group_member(auth.uid(), id) OR has_role(auth.uid(), 'admin'::app_role))) WITH CHECK ((user_is_group_member(auth.uid(), id) OR has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Owners manage invites" ON public.account_member_invites FOR ALL TO authenticated USING ((owner_id = auth.uid())) WITH CHECK ((owner_id = auth.uid()));
CREATE POLICY "Invitee can view own invite" ON public.account_member_invites FOR SELECT TO authenticated USING (((status = 'pending'::text) AND (lower(email) = current_verified_email())));
CREATE POLICY "Members read their own permission assignments" ON public.permission_assignments FOR SELECT TO authenticated USING ((user_id = auth.uid()));
CREATE POLICY "Owners manage permission assignments" ON public.permission_assignments FOR ALL TO authenticated USING ((tenant_id = auth.uid())) WITH CHECK (((tenant_id = auth.uid()) AND ((user_id = auth.uid()) OR (EXISTS ( SELECT 1 FROM account_members m WHERE ((m.owner_id = permission_assignments.tenant_id) AND (m.member_user_id = permission_assignments.user_id) AND (m.status = ANY (ARRAY['active'::account_member_status, 'pending'::account_member_status]))))))));
CREATE POLICY "account_user_activities_select" ON public.account_user_activities FOR SELECT TO authenticated USING (((account_owner_id = auth.uid()) OR has_role(auth.uid(), 'admin'::app_role) OR (EXISTS ( SELECT 1 FROM account_members m WHERE ((m.owner_id = account_user_activities.account_owner_id) AND (m.member_user_id = auth.uid()) AND (m.role = 'owner'::account_member_role) AND (m.status = 'active'::account_member_status))))));
CREATE POLICY "No direct API access" ON public.guest_push_subscriptions FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY "presence: authorized users can read topic" ON realtime.messages FOR SELECT TO authenticated USING (can_join_presence_topic(( SELECT realtime.topic() AS topic)));
CREATE POLICY "Staff can read chat attachments" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'chat-attachments'::text) AND user_can_access_property(auth.uid(), ((regexp_split_to_array(name, '/'::text))[1])::uuid)));
CREATE POLICY "Staff can upload chat attachments" ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'chat-attachments'::text) AND user_can_access_property(auth.uid(), ((regexp_split_to_array(name, '/'::text))[1])::uuid)));
CREATE POLICY "assistant-exports owner select" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'assistant-exports'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

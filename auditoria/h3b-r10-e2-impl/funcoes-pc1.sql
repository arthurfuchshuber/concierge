-- Motor da revisão pc1 (SHA-256 do trecho: 1a8c27673e973822fddb0577bf137cc5a8a8cdd7d6bed6244574571b3753d55d) sobre definições armazenadas.
with recursive fx(i, nome, args, original) as (values
(1, '_may_inspect_user', '_user_id uuid', 'CREATE OR REPLACE FUNCTION public._may_inspect_user(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN coalesce(auth.role(), '''') NOT IN (''anon'', ''authenticated'')
    WHEN _user_id = auth.uid() THEN true
    ELSE public.has_role(auth.uid(), ''admin''::public.app_role)
  END
$function$
'),
(2, 'accept_account_invite_on_signup', '', 'CREATE OR REPLACE FUNCTION public.accept_account_invite_on_signup()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
BEGIN
  -- No-op: acceptance now requires explicit user action via PendingInviteDialog.
  RETURN NEW;
END;
$function$
'),
(3, 'accept_admin_invite_on_signup', '', 'CREATE OR REPLACE FUNCTION public.accept_admin_invite_on_signup()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
DECLARE inv_id uuid;
BEGIN
  IF NEW.email_confirmed_at IS NULL THEN RETURN NEW; END IF;
  -- Só provedores que comprovam o e-mail (senha com confirmação ou Google).
  IF coalesce(NEW.raw_app_meta_data->>''provider'', '''') NOT IN (''email'', ''google'') THEN RETURN NEW; END IF;
  SELECT id INTO inv_id FROM public.admin_invites
    WHERE lower(email) = lower(NEW.email) AND status = ''pending'' LIMIT 1;
  IF inv_id IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, ''admin'') ON CONFLICT DO NOTHING;
    UPDATE public.admin_invites SET status = ''accepted'', accepted_user_id = NEW.id, accepted_at = now(), updated_at = now() WHERE id = inv_id;
    INSERT INTO public.audit_logs (user_id, user_email, action, entity_type, entity_id, metadata)
    VALUES (NEW.id, NEW.email, ''admin_invite.accepted'', ''admin_invites'', inv_id::text, ''{}''::jsonb);
  END IF;
  RETURN NEW;
END;
$function$
'),
(4, 'accept_my_account_invite', '_invite_id uuid', 'CREATE OR REPLACE FUNCTION public.accept_my_account_invite(_invite_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
DECLARE
  inv RECORD;
  caller_id uuid := auth.uid();
  caller_email text;
BEGIN
  IF caller_id IS NULL THEN
    RAISE EXCEPTION ''Not authenticated'' USING ERRCODE = ''28000'';
  END IF;

  -- Usa o e-mail CONFIRMADO do cadastro, nunca só o claim do token.
  SELECT lower(u.email) INTO caller_email
    FROM auth.users u
   WHERE u.id = caller_id AND u.email_confirmed_at IS NOT NULL;
  IF caller_email IS NULL OR caller_email = '''' THEN
    RAISE EXCEPTION ''E-mail não confirmado'' USING ERRCODE = ''28000'';
  END IF;

  SELECT * INTO inv FROM public.account_member_invites
   WHERE id = _invite_id
     AND status = ''pending''
     AND lower(email) = caller_email
     AND expires_at > now();
  IF NOT FOUND THEN
    RAISE EXCEPTION ''Convite não encontrado ou expirado'' USING ERRCODE = ''P0002'';
  END IF;

  INSERT INTO public.account_members (owner_id, member_user_id, role, status, invited_by)
  VALUES (inv.owner_id, caller_id, inv.role, ''active''::public.account_member_status, inv.invited_by)
  ON CONFLICT (owner_id, member_user_id) DO UPDATE
    SET role = EXCLUDED.role, status = ''active''::public.account_member_status, updated_at = now();

  UPDATE public.account_member_invites
     SET status = ''accepted'', accepted_user_id = caller_id, accepted_at = now(), updated_at = now()
   WHERE id = inv.id;

  INSERT INTO public.audit_logs (user_id, user_email, action, entity_type, entity_id, metadata)
  VALUES (caller_id, caller_email, ''account_invite.accepted'', ''account_member_invites'', inv.id::text,
    jsonb_build_object(''owner_id'', inv.owner_id, ''role'', inv.role, ''via'', ''popup''));
  RETURN TRUE;
END;
$function$
'),
(5, 'account_member_role_of', '_user_id uuid, _owner_id uuid', 'CREATE OR REPLACE FUNCTION public.account_member_role_of(_user_id uuid, _owner_id uuid)
 RETURNS account_member_role
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
  SELECT role FROM public.account_members
  WHERE member_user_id = _user_id AND owner_id = _owner_id AND status = ''active''
    AND (public._may_inspect_user(_user_id) OR _owner_id = auth.uid())
  LIMIT 1;
$function$
'),
(6, 'ai_cost_adjust', 'p jsonb', 'CREATE OR REPLACE FUNCTION public.ai_cost_adjust(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  o public.ai_cost_ledger;
  v_attempt uuid;
  v_kind text := p->>''kind'';
  v_delta numeric;
  v_provider_cost numeric;
  v_current numeric;
begin
  if p is null or jsonb_typeof(p) <> ''object'' then return jsonb_build_object(''result'', ''invalid'', ''reason'', ''payload''); end if;
  begin
    v_attempt := (p->>''attempt_id'')::uuid;
    v_delta := nullif(p->>''calculated_delta_usd'', '''')::numeric;
    v_provider_cost := nullif(p->>''provider_cost_usd'', '''')::numeric;
  exception when others then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''types'');
  end;
  if v_attempt is null or v_kind is null or v_kind not in (''correction'', ''reversal'', ''provider_reconciliation'')
     or length(coalesce(p->>''reason'', '''')) not between 3 and 500
     or (v_kind = ''correction'' and (v_delta is null or v_delta = 0 or v_provider_cost is not null))
     or (v_kind = ''reversal'' and (v_delta is not null or v_provider_cost is not null))
     or (v_kind = ''provider_reconciliation'' and (v_delta is not null or v_provider_cost is null or v_provider_cost < 0
                                                  or coalesce(p->>''provider_cost_source'', '''') = '''')) then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''arguments'');
  end if;
  select * into o from public.ai_cost_ledger where id = v_attempt and event = ''attempt_open'' for update;
  if not found then return jsonb_build_object(''result'', ''missing''); end if;
  select a.calculated_cost_usd into v_current from public.ai_cost_attempts a where a.attempt_id = v_attempt and a.settled_at is not null;
  if not found then return jsonb_build_object(''result'', ''not_settled''); end if;
  if v_kind = ''reversal'' then
    if coalesce(v_current, 0) = 0 then return jsonb_build_object(''result'', ''nothing_to_reverse''); end if;
    v_delta := -v_current;
  elsif v_kind = ''correction'' and coalesce(v_current, 0) + v_delta < 0 then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''negative_total'');
  end if;

  perform set_config(''ai_cost.writer'', ''on'', true);
  insert into public.ai_cost_ledger
    (event, attempt_id, ai_call_id, attempt_no, budget_at, tenant_id, property_id, reservation_id, conversation_id, turn_id,
     message_id, scope, missing_ids, unattributed_reason, origin, budget_domain, route, upstream_provider, model_id, wire,
     price_modality, calculated_cost_usd, provider_cost_usd, provider_cost_source, trace_id, adjustment_kind, reason, metadata)
  values
    (''adjustment'', o.id, o.ai_call_id, o.attempt_no, o.budget_at, o.tenant_id, o.property_id, o.reservation_id,
     o.conversation_id, o.turn_id, o.message_id, o.scope, o.missing_ids, o.unattributed_reason, o.origin, o.budget_domain,
     o.route, o.upstream_provider, o.model_id, o.wire, o.price_modality, v_delta, v_provider_cost,
     case when v_provider_cost is not null then p->>''provider_cost_source'' end, o.trace_id, v_kind, p->>''reason'',
     case when jsonb_typeof(p->''metadata'') = ''object'' then p->''metadata'' else ''{}''::jsonb end);
  perform set_config(''ai_cost.writer'', ''off'', true);
  return jsonb_build_object(''result'', ''adjusted'', ''calculated_delta_usd'', v_delta);
end $function$
'),
(7, 'ai_cost_ledger_guard', '', 'CREATE OR REPLACE FUNCTION public.ai_cost_ledger_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare v_owner name;
begin
  if tg_op <> ''INSERT'' then
    raise exception ''ai_cost_ledger é somente de acréscimo: % recusado'', tg_op using errcode = ''42501'';
  end if;
  select r.rolname into v_owner from pg_catalog.pg_class c join pg_catalog.pg_roles r on r.oid = c.relowner
   where c.oid = ''public.ai_cost_ledger''::regclass;
  if current_user <> v_owner or coalesce(current_setting(''ai_cost.writer'', true), '''') <> ''on'' then
    raise exception ''ai_cost_ledger só é gravado pelas funções do livro de custos (papel %)'', current_user using errcode = ''42501'';
  end if;
  return new;
end $function$
'),
(8, 'ai_cost_open_attempt', 'p jsonb', 'CREATE OR REPLACE FUNCTION public.ai_cost_open_attempt(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  v_id uuid := gen_random_uuid();
  v_origin text := p->>''origin'';
  v_domain text;
  v_call uuid;
  v_no integer;
  v_tenant uuid;
  v_property uuid;
  v_reservation uuid;
  v_conversation uuid;
  v_turn uuid;
  v_message uuid;
  v_found uuid;
  v_found2 uuid;
  v_turn_row public.guest_ai_turns;
  v_covered boolean := false;
  v_budget_at timestamptz := now();
  v_scope text;
  v_missing text[];
  v_reserved numeric;
  v_limit numeric;
  v_ceiling numeric;
  v_reserve numeric;
  v_state record;
  v_blocked boolean := false;
begin
  if p is null or jsonb_typeof(p) <> ''object'' then return jsonb_build_object(''result'', ''invalid'', ''reason'', ''payload''); end if;
  v_domain := public.ai_cost_origin_domain(v_origin);
  if v_domain is null then return jsonb_build_object(''result'', ''invalid'', ''reason'', ''origin''); end if;
  begin
    v_call := (p->>''ai_call_id'')::uuid;
    v_no := (p->>''attempt_no'')::integer;
    v_tenant := nullif(p->>''tenant_id'', '''')::uuid;
    v_property := nullif(p->>''property_id'', '''')::uuid;
    v_reservation := nullif(p->>''reservation_id'', '''')::uuid;
    v_conversation := nullif(p->>''conversation_id'', '''')::uuid;
    v_turn := nullif(p->>''turn_id'', '''')::uuid;
    v_message := nullif(p->>''message_id'', '''')::uuid;
    v_reserved := nullif(p->>''reserved_cost_usd'', '''')::numeric;
    v_limit := nullif(p->>''daily_cost_limit_usd'', '''')::numeric;
    v_ceiling := nullif(p->>''turn_cost_ceiling_usd'', '''')::numeric;
  exception when others then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''types'');
  end;
  if v_call is null or v_no is null or v_no < 1 or v_no > 100
     or coalesce(p->>''route'', '''') = '''' or coalesce(p->>''model_id'', '''') = '''' or coalesce(p->>''wire'', '''') = ''''
     or (v_reserved is not null and v_reserved < 0) then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''arguments'');
  end if;

  -- hierarquia: do identificador mais específico para cima; o que o chamador informou tem de coincidir com o banco
  if v_turn is not null then
    select * into v_turn_row from public.guest_ai_turns where id = v_turn;
    if not found then return jsonb_build_object(''result'', ''invalid'', ''reason'', ''turn''); end if;
    if (v_tenant is not null and v_tenant <> v_turn_row.tenant_id) or (v_property is not null and v_property <> v_turn_row.property_id)
       or (v_conversation is not null and v_conversation <> v_turn_row.conversation_id)
       or (v_message is not null and v_message <> v_turn_row.trigger_message_id) then
      return jsonb_build_object(''result'', ''invalid'', ''reason'', ''scope'');
    end if;
    v_tenant := v_turn_row.tenant_id;
    v_property := v_turn_row.property_id;
    v_conversation := v_turn_row.conversation_id;
    v_message := v_turn_row.trigger_message_id;
    v_budget_at := v_turn_row.generation_started_at;
    v_covered := v_turn_row.state = ''generating'';
  end if;
  -- os identificadores vindos do turno já foram conferidos na reivindicação: não são revalidados (a tentativa de um
  -- turno real nunca é recusada porque uma linha de apoio sumiu)
  if v_message is not null and v_turn is null then
    select m.conversation_id into v_found from public.property_chat_messages m where m.id = v_message;
    if not found then return jsonb_build_object(''result'', ''invalid'', ''reason'', ''message''); end if;
    if v_conversation is not null and v_conversation <> v_found then return jsonb_build_object(''result'', ''invalid'', ''reason'', ''scope''); end if;
    v_conversation := v_found;
  end if;
  if v_conversation is not null then
    select c.property_id, c.reservation_id into v_found, v_found2 from public.property_chat_conversations c where c.id = v_conversation;
    if not found then
      if v_turn is null then return jsonb_build_object(''result'', ''invalid'', ''reason'', ''conversation''); end if;
      v_found := v_property;
      v_found2 := null;
    end if;
    if v_property is not null and v_property <> v_found then return jsonb_build_object(''result'', ''invalid'', ''reason'', ''scope''); end if;
    v_property := v_found;
    -- a reserva da conversa só vale se existir e for do mesmo imóvel; senão o custo fica sem reserva (nunca na alheia)
    if v_found2 is not null and not exists (select 1 from public.property_reservations r where r.id = v_found2 and r.property_id = v_property) then
      v_found2 := null;
    end if;
    if v_reservation is not null and v_reservation is distinct from v_found2 then return jsonb_build_object(''result'', ''invalid'', ''reason'', ''scope''); end if;
    v_reservation := v_found2;
  end if;
  if v_reservation is not null and v_conversation is null then
    select r.property_id into v_found from public.property_reservations r where r.id = v_reservation;
    if not found then return jsonb_build_object(''result'', ''invalid'', ''reason'', ''reservation''); end if;
    if v_property is not null and v_property <> v_found then return jsonb_build_object(''result'', ''invalid'', ''reason'', ''scope''); end if;
    v_property := v_found;
  end if;
  if v_property is not null and v_turn is null then
    select pr.owner_id into v_found from public.properties pr where pr.id = v_property;
    if not found or v_found is null then return jsonb_build_object(''result'', ''invalid'', ''reason'', ''property''); end if;
    if v_tenant is not null and v_tenant <> v_found then return jsonb_build_object(''result'', ''invalid'', ''reason'', ''scope''); end if;
    v_tenant := v_found;
  end if;
  if v_tenant is null and coalesce(p->>''unattributed_reason'', '''') !~ ''^[a-z][a-z0-9_]{2,63}$'' then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''unattributed_reason'');
  end if;
  if v_domain = ''guest_ai'' and (v_tenant is null or v_reserved is null) then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''guest_ai_scope'');
  end if;
  v_scope := case when v_turn is not null then ''turn'' when v_message is not null then ''message''
                  when v_conversation is not null then ''conversation'' when v_reservation is not null then ''reservation''
                  when v_property is not null then ''property'' when v_tenant is not null then ''tenant'' else ''platform'' end;
  v_missing := array_remove(array[
    case when v_tenant is null then ''tenant_id'' end, case when v_property is null then ''property_id'' end,
    case when v_reservation is null then ''reservation_id'' end, case when v_conversation is null then ''conversation_id'' end,
    case when v_turn is null then ''turn_id'' end, case when v_message is null then ''message_id'' end], null);

  -- orçamento existente: chamada da IA de atendimento fora de uma geração em curso passa pela MESMA regra do turno
  if v_domain = ''guest_ai'' and not v_covered and v_limit is not null then
    if v_limit <= 0 or v_ceiling is null or v_ceiling <= 0 or v_ceiling > 1 then
      return jsonb_build_object(''result'', ''invalid'', ''reason'', ''budget_arguments'');
    end if;
    v_reserve := least(v_ceiling, 0.15);
    perform pg_advisory_xact_lock(hashtext(''guest_ai_turns_budget''), hashtext(v_tenant::text));
    select * into v_state from public.guest_ai_budget_state(v_tenant, v_property, v_limit, v_reserve);
    v_blocked := v_state.account_spent + v_reserve > v_state.account_cap
                 or (v_property is not null and v_state.listing_spent + v_reserve > 3 * v_state.unit);
  end if;

  perform set_config(''ai_cost.writer'', ''on'', true);
  insert into public.ai_cost_ledger
    (id, event, attempt_id, ai_call_id, attempt_no, budget_at, tenant_id, property_id, reservation_id, conversation_id,
     turn_id, message_id, scope, missing_ids, unattributed_reason, origin, budget_domain, route, upstream_provider,
     model_id, wire, price_modality, price_input, price_output, price_cache_read, price_keys, catalog_version,
     reserved_cost_usd, trace_id, metadata)
  values
    (v_id, case when v_blocked then ''blocked'' else ''attempt_open'' end, v_id, v_call, v_no, v_budget_at, v_tenant, v_property,
     v_reservation, v_conversation, v_turn, v_message, v_scope, v_missing,
     case when v_tenant is null then p->>''unattributed_reason'' end, v_origin, v_domain, p->>''route'',
     nullif(p->>''upstream_provider'', ''''), p->>''model_id'', p->>''wire'', nullif(p->>''price_modality'', ''''),
     nullif(p->>''price_input'', '''')::numeric, nullif(p->>''price_output'', '''')::numeric, nullif(p->>''price_cache_read'', '''')::numeric,
     case when jsonb_typeof(p->''price_keys'') = ''object'' then p->''price_keys'' end, nullif(p->>''catalog_version'', ''''),
     v_reserved, left(nullif(p->>''trace_id'', ''''), 120),
     case when v_blocked then jsonb_build_object(''blocked_by'', ''budget_daily_exceeded'') else ''{}''::jsonb end);
  perform set_config(''ai_cost.writer'', ''off'', true);

  if v_blocked then return jsonb_build_object(''result'', ''budget_daily_exceeded'', ''attempt_id'', v_id); end if;
  return jsonb_build_object(''result'', ''opened'', ''attempt_id'', v_id, ''budget_domain'', v_domain, ''scope'', v_scope);
end $function$
'),
(9, 'ai_cost_origin_domain', 'p_origin text', 'CREATE OR REPLACE FUNCTION public.ai_cost_origin_domain(p_origin text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
  select case p_origin
    -- origins:begin
    when ''guest_reply.generation'' then ''guest_ai''
    when ''guest_reply.ops_signals'' then ''guest_ai''
    when ''guest_reply.decision_topic'' then ''guest_ai''
    when ''guest_reply.decision_reply'' then ''guest_ai''
    when ''incident.detection'' then ''guest_ai''
    when ''learning.team_message'' then ''guest_ai''
    when ''learning.resolved_conversation'' then ''guest_ai''
    when ''guest_memory.stay_summary'' then ''guest_ai''
    when ''team_assist.instructed_reply'' then ''guest_ai''
    when ''team_assist.scope_warning'' then ''guest_ai''
    when ''team_assist.regional_classification'' then ''guest_ai''
    when ''translation.message'' then ''none''
    when ''guide.daily_tip'' then ''none''
    when ''guide.city_news_curation'' then ''none''
    when ''guide.city_event_dates'' then ''none''
    when ''guide.recommendations_curation'' then ''none''
    when ''document.guest_document_check'' then ''none''
    when ''document.contract_extraction'' then ''none''
    when ''ops.host_milestone'' then ''none''
    when ''panel.assistant'' then ''panel_assistant''
    when ''knowledge.index_embedding'' then ''none''
    when ''knowledge.query_embedding'' then ''none''
    when ''audio.transcription'' then ''none''
    -- origins:end
    else null end;
$function$
'),
(10, 'ai_cost_rollup', 'p_level text, p_from timestamp with time zone, p_to timestamp with time zone, p_tenant_id uuid', 'CREATE OR REPLACE FUNCTION public.ai_cost_rollup(p_level text, p_from timestamp with time zone, p_to timestamp with time zone, p_tenant_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(level_key text, calls bigint, attempts bigint, calculated_cost_usd numeric, unconfirmed_attempts bigint, unconfirmed_reserved_usd numeric, unpriced_attempts bigint, provider_cost_usd numeric, input_tokens numeric, output_tokens numeric)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
begin
  if p_level is null or p_level not in (''tenant'', ''property'', ''reservation'', ''conversation'', ''turn'', ''message'', ''call'', ''attempt'', ''origin'', ''route_model'') then
    raise exception ''nível de consolidação desconhecido: %'', p_level using errcode = ''22023'';
  end if;
  return query
  select x.k, count(distinct x.ai_call_id), count(*), coalesce(sum(x.calculated_cost_usd), 0),
         count(*) filter (where x.cost_status = ''unconfirmed''),
         coalesce(sum(x.reserved_cost_usd) filter (where x.cost_status = ''unconfirmed''), 0),
         count(*) filter (where x.cost_status in (''not_priced'', ''unknown'')),
         sum(x.provider_cost_usd), coalesce(sum(x.input_tokens), 0), coalesce(sum(x.output_tokens), 0)
    from (
      select a.*, case p_level
               when ''tenant'' then a.tenant_id::text when ''property'' then a.property_id::text
               when ''reservation'' then a.reservation_id::text when ''conversation'' then a.conversation_id::text
               when ''turn'' then a.turn_id::text when ''message'' then a.message_id::text
               when ''call'' then a.ai_call_id::text when ''attempt'' then a.attempt_id::text
               when ''origin'' then a.origin else a.route || ''|'' || a.model_id || ''|'' || a.wire end as k
        from public.ai_cost_attempts a
       where a.occurred_at >= p_from and a.occurred_at < p_to and (p_tenant_id is null or a.tenant_id = p_tenant_id)
    ) x
   group by x.k;
end $function$
'),
(11, 'ai_cost_settle_attempt', 'p jsonb', 'CREATE OR REPLACE FUNCTION public.ai_cost_settle_attempt(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  o public.ai_cost_ledger;
  v_attempt uuid;
  v_in bigint;
  v_out bigint;
  v_reasoning bigint;
  v_cached bigint;
  v_consumption text := p->>''consumption'';
  v_source text := p->>''usage_source'';
  v_cost numeric;
  v_basis text;
  v_provider_cost numeric;
begin
  if p is null or jsonb_typeof(p) <> ''object'' then return jsonb_build_object(''result'', ''invalid'', ''reason'', ''payload''); end if;
  begin
    v_attempt := (p->>''attempt_id'')::uuid;
    v_in := nullif(p->>''input_tokens'', '''')::bigint;
    v_out := nullif(p->>''output_tokens'', '''')::bigint;
    v_reasoning := nullif(p->>''reasoning_tokens'', '''')::bigint;
    v_cached := nullif(p->>''cached_input_tokens'', '''')::bigint;
    v_provider_cost := nullif(p->>''provider_cost_usd'', '''')::numeric;
  exception when others then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''types'');
  end;
  if v_attempt is null or coalesce(p->>''outcome'', '''') not in (''ok'', ''error'', ''timeout'', ''aborted'')
     or v_consumption is null or v_consumption not in (''measured'', ''none'', ''unknown'')
     or (v_consumption = ''measured'' and (v_in is null or v_out is null or v_source is null or v_source not in (''provider'', ''estimated'')))
     or coalesce(v_in, 0) < 0 or coalesce(v_out, 0) < 0 or coalesce(v_cached, 0) < 0 or coalesce(v_cached, 0) > coalesce(v_in, 0)
     or (v_provider_cost is not null and (v_provider_cost < 0 or coalesce(p->>''provider_cost_source'', '''') = '''')) then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''arguments'');
  end if;
  select * into o from public.ai_cost_ledger where id = v_attempt and event = ''attempt_open'' for update;
  if not found then return jsonb_build_object(''result'', ''missing''); end if;
  if exists (select 1 from public.ai_cost_ledger s where s.attempt_id = v_attempt and s.event = ''attempt_settled'') then
    return jsonb_build_object(''result'', ''already_settled'');
  end if;

  if v_consumption = ''measured'' then
    if o.price_input is null or (v_out > 0 and o.price_output is null) then
      v_cost := null;
      v_basis := ''not_priced'';
    else
      v_cost := ((v_in - coalesce(v_cached, 0)) * o.price_input
                 + coalesce(v_cached, 0) * coalesce(o.price_cache_read, o.price_input)
                 + v_out * coalesce(o.price_output, 0)) / 1000000;
      v_basis := case v_source when ''provider'' then ''provider_usage'' else ''estimated_usage'' end;
    end if;
  elsif v_consumption = ''none'' then
    v_cost := 0;
    v_basis := ''no_consumption'';
    v_source := ''none'';
  else
    v_cost := o.reserved_cost_usd;
    v_basis := case when o.reserved_cost_usd is null then ''unknown'' else ''worst_case_reserved'' end;
    v_source := ''none'';
  end if;

  perform set_config(''ai_cost.writer'', ''on'', true);
  insert into public.ai_cost_ledger
    (event, attempt_id, ai_call_id, attempt_no, budget_at, tenant_id, property_id, reservation_id, conversation_id, turn_id,
     message_id, scope, missing_ids, unattributed_reason, origin, budget_domain, route, upstream_provider, model_id, wire,
     price_modality, input_tokens, output_tokens, reasoning_tokens, cached_input_tokens, other_units, usage_source,
     price_input, price_output, price_cache_read, price_keys, catalog_version, calculated_cost_usd, cost_basis,
     provider_cost_usd, provider_cost_source, outcome, error_code, http_status, provider_request_id, latency_ms, trace_id)
  values
    (''attempt_settled'', o.id, o.ai_call_id, o.attempt_no, o.budget_at, o.tenant_id, o.property_id, o.reservation_id,
     o.conversation_id, o.turn_id, o.message_id, o.scope, o.missing_ids, o.unattributed_reason, o.origin, o.budget_domain,
     o.route, o.upstream_provider, o.model_id, o.wire, o.price_modality,
     case when v_consumption = ''measured'' then v_in end, case when v_consumption = ''measured'' then v_out end,
     case when v_consumption = ''measured'' then v_reasoning end, case when v_consumption = ''measured'' then v_cached end,
     case when jsonb_typeof(p->''other_units'') = ''object'' then p->''other_units'' end, v_source,
     o.price_input, o.price_output, o.price_cache_read, o.price_keys, o.catalog_version, v_cost, v_basis,
     v_provider_cost, case when v_provider_cost is not null then p->>''provider_cost_source'' end,
     p->>''outcome'', nullif(p->>''error_code'', ''''), nullif(p->>''http_status'', '''')::integer,
     left(nullif(p->>''provider_request_id'', ''''), 200), nullif(p->>''latency_ms'', '''')::integer, o.trace_id);
  perform set_config(''ai_cost.writer'', ''off'', true);
  return jsonb_build_object(''result'', ''settled'', ''calculated_cost_usd'', v_cost, ''cost_basis'', v_basis);
end $function$
'),
(12, 'ai_price_rates_at', 'p_route text, p_model_id text, p_modality text, p_at timestamp with time zone', 'CREATE OR REPLACE FUNCTION public.ai_price_rates_at(p_route text, p_model_id text, p_modality text, p_at timestamp with time zone)
 RETURNS TABLE(rate_category text, version_key text, price numeric, valid_from timestamp with time zone, valid_to timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
  select s.rate_category, s.version_key, s.price, s.valid_from, s.valid_to
    from (
      select distinct on (v.rate_category) v.rate_category, v.version_key, v.price, v.valid_from, v.valid_to
        from public.ai_price_versions v
       where v.route = p_route and v.model_id = p_model_id and v.modality = p_modality and v.valid_from <= p_at
       order by v.rate_category, v.valid_from desc, v.revision desc
    ) s
   where s.valid_to is null or p_at < s.valid_to;
$function$
'),
(13, 'ai_price_versions_guard', '', 'CREATE OR REPLACE FUNCTION public.ai_price_versions_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  v_owner name;
  v_existing public.ai_price_versions;
  v_last public.ai_price_versions;
begin
  if tg_op <> ''INSERT'' then
    raise exception ''ai_price_versions é somente de acréscimo: % recusado'', tg_op using errcode = ''42501'';
  end if;
  select r.rolname into v_owner from pg_catalog.pg_class c join pg_catalog.pg_roles r on r.oid = c.relowner
   where c.oid = ''public.ai_price_versions''::regclass;
  if current_user <> v_owner then
    raise exception ''ai_price_versions só recebe versões por migration (papel %)'', current_user using errcode = ''42501'';
  end if;
  select * into v_existing from public.ai_price_versions where version_key = new.version_key;
  if found then
    if (v_existing.price, v_existing.valid_to, v_existing.supersedes_key, v_existing.source_url, v_existing.upstream_provider, v_existing.upstream_model_id)
       is distinct from (new.price, new.valid_to, new.supersedes_key, new.source_url, new.upstream_provider, new.upstream_model_id) then
      raise exception ''versão de preço % já existe com outro conteúdo: publique uma revisão'', new.version_key using errcode = ''23505'';
    end if;
    return null;
  end if;
  select * into v_last from public.ai_price_versions
   where route = new.route and model_id = new.model_id and modality = new.modality
     and rate_category = new.rate_category and valid_from = new.valid_from
   order by revision desc limit 1;
  if not found then
    if new.revision <> 1 then
      raise exception ''primeira versão de % deve ser a revisão 1'', new.version_key using errcode = ''23514'';
    end if;
  elsif new.revision <> v_last.revision + 1 or new.supersedes_key is distinct from v_last.version_key then
    raise exception ''revisão % fora de sequência ou sem vínculo com %'', new.version_key, v_last.version_key using errcode = ''23514'';
  end if;
  return new;
end $function$
'),
(14, 'armor', 'bytea', 'CREATE OR REPLACE FUNCTION public.armor(bytea)
 RETURNS text
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pg_armor$function$
'),
(15, 'armor', 'bytea, text[], text[]', 'CREATE OR REPLACE FUNCTION public.armor(bytea, text[], text[])
 RETURNS text
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pg_armor$function$
'),
(16, 'assistant_budget_state', 'p_tenant uuid', 'CREATE OR REPLACE FUNCTION public.assistant_budget_state(p_tenant uuid)
 RETURNS TABLE(limit_usd numeric, elastic_cap_usd numeric, spent_usd numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  v_day_start timestamptz := (date_trunc(''day'', now() at time zone ''UTC'')) at time zone ''UTC'';
  v_limit numeric;
  v_spent numeric;
begin
  select s.daily_assistant_cost_limit_usd into v_limit
    from public.assistant_budget_settings s where s.tenant_id = p_tenant;
  v_limit := coalesce(v_limit, 2.50);
  select coalesce(sum(
           case when s.id is not null
                then coalesce(s.calculated_cost_usd, 0)
                     + coalesce((select sum(j.calculated_cost_usd) from public.ai_cost_ledger j
                                  where j.attempt_id = o.id and j.event = ''adjustment''), 0)
                else coalesce(o.reserved_cost_usd, 0) end), 0)
    into v_spent
    from public.ai_cost_ledger o
    left join public.ai_cost_ledger s on s.attempt_id = o.id and s.event = ''attempt_settled''
   where o.event = ''attempt_open'' and o.origin = ''panel.assistant''
     and o.tenant_id = p_tenant and o.budget_at >= v_day_start;
  return query select v_limit, v_limit * 3, v_spent;
end $function$
'),
(17, 'can_access_stakeholder_data', '_user_id uuid, _owner_id uuid', 'CREATE OR REPLACE FUNCTION public.can_access_stakeholder_data(_user_id uuid, _owner_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
  SELECT _user_id IS NOT NULL
     AND _owner_id IS NOT NULL
     AND (auth.uid() IS NULL OR _user_id = auth.uid())
     AND (
       _user_id = _owner_id
       OR public.account_member_role_of(_user_id, _owner_id) = ''owner''
       OR public.has_member_permission(_user_id, _owner_id, ''clients_manage'')
       OR public.has_member_permission(_user_id, _owner_id, ''operation_edit'')
     );
$function$
'),
(18, 'can_edit_task_finance', '_tenant uuid', 'CREATE OR REPLACE FUNCTION public.can_edit_task_finance(_tenant uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
  SELECT auth.uid() IS NULL
      OR auth.uid() = _tenant
      OR public.has_role(auth.uid(), ''admin'')
      OR public.has_member_permission(auth.uid(), _tenant, ''operation_edit'')
$function$
'),
(19, 'can_join_presence_topic', '_topic text', 'CREATE OR REPLACE FUNCTION public.can_join_presence_topic(_topic text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
DECLARE
  _kind text;
  _id text;
  _uid uuid := auth.uid();
  _entity uuid;
BEGIN
  IF _uid IS NULL OR _topic IS NULL THEN RETURN false; END IF;
  IF _topic NOT LIKE ''presence:%'' THEN RETURN false; END IF;

  _kind := split_part(substring(_topic from 10), '':'', 1);
  _id   := split_part(substring(_topic from 10), '':'', 2);

  IF public.has_role(_uid, ''admin''::app_role) THEN RETURN true; END IF;

  BEGIN
    _entity := _id::uuid;
  EXCEPTION WHEN others THEN
    RETURN false;
  END;

  IF _kind = ''property'' THEN
    RETURN EXISTS (
      SELECT 1 FROM public.properties p
      WHERE p.id = _entity
        AND (p.owner_id = _uid OR public.member_can_see_property(_uid, p.owner_id, p.id))
    );
  ELSIF _kind = ''stakeholder'' THEN
    RETURN EXISTS (
      SELECT 1 FROM public.property_owners o
      WHERE o.id = _entity AND public.can_access_stakeholder_data(_uid, o.account_owner_id)
    ) OR EXISTS (
      SELECT 1 FROM public.service_providers s
      WHERE s.id = _entity AND public.can_access_stakeholder_data(_uid, s.account_owner_id)
    );
  END IF;

  -- Catálogos globais (''poi-category'', ''poi-tag'', ''insight'', ''ia-knowledge'')
  -- são editados apenas pela equipe interna: já liberados acima pelo has_role
  -- admin. Qualquer outro usuário autenticado não entra nesses canais.
  RETURN false;
END;
$function$
'),
(20, 'can_manage_stay_authorizations', '_user_id uuid, _property_id uuid', 'CREATE OR REPLACE FUNCTION public.can_manage_stay_authorizations(_user_id uuid, _property_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
  select _user_id is not null
    -- Um cliente comum só pode perguntar sobre SI MESMO (impede sondar a autoridade de terceiros).
    and (coalesce(current_setting(''role'', true), ''none'') not in (''authenticated'', ''anon'') or _user_id = auth.uid())
    and exists (
      select 1 from public.properties p
      where p.id = _property_id
        and (
          p.owner_id = _user_id
          or public.has_role(_user_id, ''admin''::public.app_role)
          or (
            public.member_can_see_property(_user_id, p.owner_id, p.id)
            and public.has_member_permission(_user_id, p.owner_id, ''operation_edit''::public.member_permission)
          )
        )
    );
$function$
'),
(21, 'can_read_permission_catalog', '_user_id uuid', 'CREATE OR REPLACE FUNCTION public.can_read_permission_catalog(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
  SELECT _user_id IS NOT NULL AND public._may_inspect_user(_user_id) AND (
    public.has_role(_user_id, ''admin''::app_role)
    OR EXISTS (SELECT 1 FROM public.account_members am
      WHERE am.member_user_id = _user_id AND am.status = ''active''::account_member_status)
    OR EXISTS (SELECT 1 FROM public.account_members am WHERE am.owner_id = _user_id)
    OR EXISTS (SELECT 1 FROM public.properties p WHERE p.owner_id = _user_id)
    OR EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.user_id = _user_id)
  );
$function$
'),
(22, 'can_read_system_doc', '_audience text[]', 'CREATE OR REPLACE FUNCTION public.can_read_system_doc(_audience text[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
  select
    case
      when auth.uid() is null then false
      when public.has_role(auth.uid(), ''admin''::app_role) then true
      when public.has_role(auth.uid(), ''host''::app_role)
        then coalesce(_audience, ''{}''::text[]) && array[''all'',''public'',''host'',''owner'']::text[]
      else coalesce(_audience, ''{}''::text[]) && array[''public'']::text[]
    end
$function$
'),
(23, 'can_write_owner_finance', '_account_owner_id uuid', 'CREATE OR REPLACE FUNCTION public.can_write_owner_finance(_account_owner_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''public'', ''pg_temp''
AS $function$
  SELECT auth.uid() IS NOT NULL
     AND _account_owner_id IS NOT NULL
     AND (
          _account_owner_id = auth.uid()
       OR public.has_member_permission(auth.uid(), _account_owner_id, ''clients_manage''::public.member_permission)
       OR (public.has_role(auth.uid(), ''admin''::public.app_role)
           AND public.is_account_member(auth.uid(), _account_owner_id))
     );
$function$
'),
(24, 'claim_billing_sync', '_limit integer', 'CREATE OR REPLACE FUNCTION public.claim_billing_sync(_limit integer DEFAULT 10)
 RETURNS TABLE(owner_id uuid, requested_at timestamp with time zone)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
  update public.billing_sync_queue q
     set locked_until = now() + interval ''2 minutes'',
         attempts = q.attempts + 1
   where q.owner_id in (
     select c.owner_id
       from public.billing_sync_queue c
      where c.next_attempt_at <= now()
        and (c.locked_until is null or c.locked_until < now())
      order by c.next_attempt_at
      limit greatest(1, least(_limit, 50))
      for update skip locked
   )
  returning q.owner_id, q.requested_at;
$function$
'),
(25, 'crypt', 'text, text', 'CREATE OR REPLACE FUNCTION public.crypt(text, text)
 RETURNS text
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pg_crypt$function$
'),
(26, 'current_verified_email', '', 'CREATE OR REPLACE FUNCTION public.current_verified_email()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''auth'', ''pg_temp''
AS $function$
  SELECT lower(u.email)
  FROM auth.users u
  WHERE u.id = auth.uid()
    AND u.email_confirmed_at IS NOT NULL
$function$
'),
(27, 'dearmor', 'text', 'CREATE OR REPLACE FUNCTION public.dearmor(text)
 RETURNS bytea
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pg_dearmor$function$
'),
(28, 'decline_my_account_invite', '_invite_id uuid', 'CREATE OR REPLACE FUNCTION public.decline_my_account_invite(_invite_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
DECLARE
  caller_id uuid := auth.uid();
  caller_email text;
BEGIN
  IF caller_id IS NULL THEN
    RAISE EXCEPTION ''Not authenticated'' USING ERRCODE = ''28000'';
  END IF;
  SELECT lower(u.email) INTO caller_email FROM auth.users u
   WHERE u.id = caller_id AND u.email_confirmed_at IS NOT NULL;
  IF caller_email IS NULL OR caller_email = '''' THEN
    RAISE EXCEPTION ''E-mail não confirmado'' USING ERRCODE = ''28000'';
  END IF;
  UPDATE public.account_member_invites
     SET status = ''declined'', updated_at = now()
   WHERE id = _invite_id AND status = ''pending'' AND lower(email) = caller_email;
  RETURN FOUND;
END;
$function$
'),
(29, 'decrypt', 'bytea, bytea, text', 'CREATE OR REPLACE FUNCTION public.decrypt(bytea, bytea, text)
 RETURNS bytea
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pg_decrypt$function$
'),
(30, 'decrypt_iv', 'bytea, bytea, bytea, text', 'CREATE OR REPLACE FUNCTION public.decrypt_iv(bytea, bytea, bytea, text)
 RETURNS bytea
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pg_decrypt_iv$function$
'),
(31, 'digest', 'bytea, text', 'CREATE OR REPLACE FUNCTION public.digest(bytea, text)
 RETURNS bytea
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pg_digest$function$
'),
(32, 'digest', 'text, text', 'CREATE OR REPLACE FUNCTION public.digest(text, text)
 RETURNS bytea
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pg_digest$function$
'),
(33, 'dispatch_guest_ai_turn', 'p_turn jsonb', 'CREATE OR REPLACE FUNCTION public.dispatch_guest_ai_turn(p_turn jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  v_secret text;
  v_id bigint;
begin
  if p_turn is null or jsonb_typeof(p_turn) <> ''object'' then
    raise exception ''dispatch_guest_ai_turn: turno inválido'';
  end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = ''cron_secret'';
  if v_secret is null then
    raise exception ''dispatch_guest_ai_turn: cron_secret ausente'';
  end if;
  select net.http_post(
    url := ''https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/ia/turno'',
    headers := jsonb_build_object(''Content-Type'', ''application/json'', ''x-cron-secret'', v_secret),
    body := p_turn,
    timeout_milliseconds := 150000
  ) into v_id;
  return v_id;
end $function$
'),
(34, 'encrypt', 'bytea, bytea, text', 'CREATE OR REPLACE FUNCTION public.encrypt(bytea, bytea, text)
 RETURNS bytea
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pg_encrypt$function$
'),
(35, 'encrypt_iv', 'bytea, bytea, bytea, text', 'CREATE OR REPLACE FUNCTION public.encrypt_iv(bytea, bytea, bytea, text)
 RETURNS bytea
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pg_encrypt_iv$function$
'),
(36, 'enforce_poi_engagement_rate_limit', '', 'CREATE OR REPLACE FUNCTION public.enforce_poi_engagement_rate_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
DECLARE
  recent_count integer;
BEGIN
  SELECT count(*) INTO recent_count
  FROM public.poi_engagement_events e
  WHERE e.anon_id = NEW.anon_id
    AND e.created_at > now() - interval ''1 hour'';

  IF recent_count >= 300 THEN
    RAISE EXCEPTION ''Rate limit exceeded for engagement events'';
  END IF;

  RETURN NEW;
END;
$function$
'),
(37, 'enforce_published_property_engagement', '', 'CREATE OR REPLACE FUNCTION public.enforce_published_property_engagement()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.properties p
    WHERE p.id = NEW.property_id AND p.published = true
  ) THEN
    RAISE EXCEPTION ''Property is not published'' USING ERRCODE = ''42501'';
  END IF;
  RETURN NEW;
END;
$function$
'),
(38, 'enqueue_billing_sync', '_owner_id uuid', 'CREATE OR REPLACE FUNCTION public.enqueue_billing_sync(_owner_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
begin
  if _owner_id is null then
    return;
  end if;
  insert into public.billing_sync_queue as q (owner_id, requested_at, next_attempt_at, attempts, last_error)
  values (_owner_id, clock_timestamp(), now(), 0, null)
  on conflict (owner_id) do update
     set requested_at = clock_timestamp(),
         next_attempt_at = now(),
         attempts = 0,
         last_error = null;
  perform public.kick_billing_sync();
end;
$function$
'),
(39, 'finish_billing_sync', '_owner_id uuid, _requested_at timestamp with time zone, _error text', 'CREATE OR REPLACE FUNCTION public.finish_billing_sync(_owner_id uuid, _requested_at timestamp with time zone, _error text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
begin
  if _error is null then
    delete from public.billing_sync_queue
     where owner_id = _owner_id and requested_at <= _requested_at;
    update public.billing_sync_queue set locked_until = null where owner_id = _owner_id;
  else
    update public.billing_sync_queue
       set locked_until = null,
           last_error = left(_error, 500),
           next_attempt_at = now() + least(interval ''1 hour'', interval ''1 minute'' * power(2, least(attempts, 6)))
     where owner_id = _owner_id;
  end if;
end;
$function$
'),
(40, 'fiscal_attempt_mark_sent', 'p_attempt uuid, p_authorization uuid, p_permitted_session_users text[], p_dispatch_owner text, p_epsilon interval, p_trigger_origin text, p_trigger_request_id text', 'CREATE OR REPLACE FUNCTION public.fiscal_attempt_mark_sent(p_attempt uuid, p_authorization uuid, p_permitted_session_users text[], p_dispatch_owner text, p_epsilon interval DEFAULT ''00:00:02''::interval, p_trigger_origin text DEFAULT NULL::text, p_trigger_request_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''public'', ''pg_temp''
AS $function$
declare
  v_att public.fiscal_operation_attempts; v_op public.fiscal_operations; v_auth public.fiscal_operation_authorizations;
  v_now timestamptz := clock_timestamp(); v_deny text;
begin
  select * into v_att from public.fiscal_operation_attempts where id = p_attempt for update;
  if not found then raise exception ''fiscal_attempt_not_found'' using errcode = ''P0001''; end if;
  select * into v_op from public.fiscal_operations where id = v_att.operation_id for update;
  select * into v_auth from public.fiscal_operation_authorizations where id = p_authorization;
  if v_att.state <> ''planned'' then raise exception ''fiscal_attempt_state: %'', v_att.state using errcode = ''P0001''; end if;
  if v_op.state <> ''queued'' then raise exception ''fiscal_operation_state: %'', v_op.state using errcode = ''P0001''; end if;
  if p_epsilon is null or p_epsilon < interval ''0'' then raise exception ''fiscal_epsilon_invalid'' using errcode = ''P0001''; end if;

  -- negações (fail-closed). A primeira que casar vence; nenhuma abre exceção ao cliente.
  if not found or v_auth.id is null then v_deny := ''authorization_missing'';
  elsif v_auth.operation_id <> v_op.id or v_auth.owner_id <> v_op.owner_id then v_deny := ''authorization_invalid'';
  elsif v_auth.payload_hash <> v_op.payload_hash or v_auth.payload_hash <> v_att.payload_hash then v_deny := ''authorization_invalid'';
  elsif p_permitted_session_users is null or cardinality(p_permitted_session_users) = 0
        or not (session_user = any (p_permitted_session_users)) then v_deny := ''trigger_identity_denied'';
  elsif p_dispatch_owner is null or current_user <> p_dispatch_owner then v_deny := ''trigger_identity_denied'';
  elsif not exists (select 1 from public.fiscal_attempt_evidence where attempt_id = p_attempt and kind = ''payload_produced'') then v_deny := ''payload_not_persisted'';
  elsif exists (select 1 from public.fiscal_authorization_consumptions where authorization_id = p_authorization) then v_deny := ''authorization_consumed'';
  elsif (v_auth.expires_at - p_epsilon) < v_auth.created_at + p_epsilon then v_deny := ''authorization_invalid'';        -- janela vazia após contração (§7.1)
  elsif v_now < v_auth.created_at + p_epsilon or v_now > v_auth.expires_at - p_epsilon then
    v_deny := case when v_now > v_auth.expires_at - p_epsilon then ''dispatch_deadline_elapsed'' else ''authorization_invalid'' end;
  end if;

  if v_deny is not null then
    if v_deny = ''dispatch_deadline_elapsed'' then
      update public.fiscal_operations set state = ''expired'', state_reason = ''dispatch_deadline_elapsed'' where id = v_op.id;
    end if;
    insert into public.fiscal_attempt_evidence (operation_id, attempt_id, kind, body_redacted)
    values (v_op.id, p_attempt, ''not_dispatched'', jsonb_build_object(''reason'', v_deny));
    insert into public.fiscal_audit (owner_id, action, entity, entity_id, detail)
    values (v_op.owner_id, ''send_denied'', ''attempt'', p_attempt, jsonb_build_object(''reason'', v_deny));
    return jsonb_build_object(''ok'', false, ''reason'', v_deny);
  end if;

  insert into public.fiscal_authorization_consumptions (authorization_id, operation_id, attempt_id, consumed_at, trigger_origin, trigger_request_id)
  values (p_authorization, v_op.id, p_attempt, v_now, p_trigger_origin, p_trigger_request_id);
  update public.fiscal_operation_attempts set state = ''sent'', sent_at = v_now where id = p_attempt;
  update public.fiscal_operations set state = ''in_flight'' where id = v_op.id;
  return jsonb_build_object(''ok'', true, ''sent_at'', v_now);
end $function$
'),
(41, 'fiscal_attempt_mark_unknown', 'p_attempt uuid, p_reason text', 'CREATE OR REPLACE FUNCTION public.fiscal_attempt_mark_unknown(p_attempt uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''public'', ''pg_temp''
AS $function$
declare v_att public.fiscal_operation_attempts; v_op public.fiscal_operations;
begin
  select * into v_att from public.fiscal_operation_attempts where id = p_attempt for update;
  if not found then raise exception ''fiscal_attempt_not_found'' using errcode = ''P0001''; end if;
  if v_att.state = ''unknown_result'' then return; end if;      -- idempotente
  if v_att.state <> ''sent'' then raise exception ''fiscal_attempt_state: %'', v_att.state using errcode = ''P0001''; end if;
  update public.fiscal_operation_attempts set state = ''unknown_result'', unknown_reason = p_reason, unknown_at = clock_timestamp() where id = p_attempt;
  select * into v_op from public.fiscal_operations where id = v_att.operation_id for update;
  if v_op.state = ''in_flight'' then
    update public.fiscal_operations set state = ''unknown_result'', state_reason = p_reason where id = v_op.id;
    if v_op.document_id is not null and v_op.kind in (''issue'', ''cancel'') then
      update public.fiscal_documents set status = ''unknown_result'' where id = v_op.document_id and status in (''pending_issue'', ''processing'', ''cancel_requested'');
    end if;
  end if;
  insert into public.fiscal_audit (owner_id, action, entity, entity_id, detail)
  values (v_op.owner_id, ''attempt_unknown'', ''attempt'', p_attempt, jsonb_build_object(''reason'', p_reason));
end $function$
'),
(42, 'fiscal_attempt_plan', 'p_operation uuid, p_adapter_version text', 'CREATE OR REPLACE FUNCTION public.fiscal_attempt_plan(p_operation uuid, p_adapter_version text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''public'', ''pg_temp''
AS $function$
declare v_op public.fiscal_operations; v_id uuid := gen_random_uuid(); v_no int;
begin
  select * into v_op from public.fiscal_operations where id = p_operation for update;
  if not found then raise exception ''fiscal_operation_not_found'' using errcode = ''P0001''; end if;
  if v_op.state <> ''authorized_by_human'' then raise exception ''fiscal_operation_state: %'', v_op.state using errcode = ''P0001''; end if;
  select coalesce(max(attempt_no), 0) + 1 into v_no from public.fiscal_operation_attempts where operation_id = p_operation;
  insert into public.fiscal_operation_attempts (id, operation_id, attempt_no, ref, payload_hash, adapter_version)
  values (v_id, p_operation, v_no, v_op.ref, v_op.payload_hash, p_adapter_version);     -- índice parcial impede 2ª tentativa aberta
  update public.fiscal_operations set state = ''queued'' where id = p_operation;
  return v_id;
end $function$
'),
(43, 'fiscal_attempt_record_payload', 'p_attempt uuid, p_body_hash text, p_body_redacted jsonb', 'CREATE OR REPLACE FUNCTION public.fiscal_attempt_record_payload(p_attempt uuid, p_body_hash text, p_body_redacted jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''public'', ''pg_temp''
AS $function$
declare v_att public.fiscal_operation_attempts; v_id uuid := gen_random_uuid();
begin
  select * into v_att from public.fiscal_operation_attempts where id = p_attempt for update;
  if not found then raise exception ''fiscal_attempt_not_found'' using errcode = ''P0001''; end if;
  if v_att.state <> ''planned'' then raise exception ''fiscal_attempt_state: %'', v_att.state using errcode = ''P0001''; end if;
  if p_body_hash is distinct from v_att.payload_hash then raise exception ''fiscal_payload_mismatch'' using errcode = ''P0001''; end if;
  insert into public.fiscal_attempt_evidence (id, operation_id, attempt_id, kind, body_hash, body_redacted)
  values (v_id, v_att.operation_id, p_attempt, ''payload_produced'', p_body_hash, p_body_redacted);
  return v_id;
end $function$
'),
(44, 'fiscal_attempt_record_response', 'p_attempt uuid, p_response_class text, p_http_status integer, p_body_hash text, p_body_redacted jsonb', 'CREATE OR REPLACE FUNCTION public.fiscal_attempt_record_response(p_attempt uuid, p_response_class text, p_http_status integer, p_body_hash text, p_body_redacted jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''public'', ''pg_temp''
AS $function$
declare v_att public.fiscal_operation_attempts; v_op public.fiscal_operations;
begin
  select * into v_att from public.fiscal_operation_attempts where id = p_attempt for update;
  if not found then raise exception ''fiscal_attempt_not_found'' using errcode = ''P0001''; end if;
  if v_att.state not in (''sent'', ''unknown_result'') then raise exception ''fiscal_attempt_state: %'', v_att.state using errcode = ''P0001''; end if;
  if v_att.state = ''unknown_result'' and v_att.resolution = ''absent_confirmed'' then
    raise exception ''fiscal_attempt_resolved_absent'' using errcode = ''P0001'';        -- E3 tardio após ausência confirmada: conflito, vai a tratamento humano
  end if;
  select * into v_op from public.fiscal_operations where id = v_att.operation_id for update;
  insert into public.fiscal_attempt_evidence (operation_id, attempt_id, kind, response_class, http_status, body_hash, body_redacted)
  values (v_op.id, p_attempt, ''call_outcome'', p_response_class, p_http_status, p_body_hash, p_body_redacted);
  update public.fiscal_operation_attempts set state = ''responded'', responded_at = clock_timestamp() where id = p_attempt;

  if v_op.state = ''in_flight'' then            -- operação em unknown_result só muda por consulta
    if p_response_class = ''accepted'' then
      if v_op.document_id is not null and v_op.kind = ''issue'' then
        update public.fiscal_documents set status = ''processing'' where id = v_op.document_id and status = ''pending_issue'';
      end if;
    elsif p_response_class in (''rejected_definitive'', ''unsupported'') then
      update public.fiscal_operations set state = ''failed_definitive'', state_reason = p_response_class where id = v_op.id;
      if v_op.document_id is not null and v_op.kind = ''issue'' then
        update public.fiscal_documents set status = ''rejected'' where id = v_op.document_id and status = ''pending_issue'';
      end if;
    elsif p_response_class = ''retryable_before_send'' then
      update public.fiscal_operations set state = ''awaiting_authorization'', state_reason = ''retryable_before_send'' where id = v_op.id;
    elsif p_response_class = ''inconclusive'' then
      update public.fiscal_operations set state = ''unknown_result'', state_reason = ''inconclusive_response'' where id = v_op.id;
      if v_op.document_id is not null and v_op.kind in (''issue'', ''cancel'') then
        update public.fiscal_documents set status = ''unknown_result'' where id = v_op.document_id and status in (''pending_issue'', ''processing'', ''cancel_requested'');
      end if;
    else
      raise exception ''fiscal_response_class_invalid'' using errcode = ''P0001'';
    end if;
  end if;
end $function$
'),
(45, 'fiscal_attempt_sweep_unknown', 'p_threshold interval', 'CREATE OR REPLACE FUNCTION public.fiscal_attempt_sweep_unknown(p_threshold interval DEFAULT ''00:15:00''::interval)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''public'', ''pg_temp''
AS $function$
declare r record; n int := 0;
begin
  for r in select a.id from public.fiscal_operation_attempts a
           where a.state = ''sent'' and a.sent_at < clock_timestamp() - p_threshold
             and not exists (select 1 from public.fiscal_attempt_evidence e where e.attempt_id = a.id and e.kind = ''call_outcome'')
           order by a.sent_at for update of a skip locked loop
    perform public.fiscal_attempt_mark_unknown(r.id, ''crash_after_sent'');
    n := n + 1;
  end loop;
  return n;
end $function$
'),
(46, 'fiscal_attempt_transition_allowed', 'p_from text, p_to text', 'CREATE OR REPLACE FUNCTION public.fiscal_attempt_transition_allowed(p_from text, p_to text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''pg_catalog''
AS $function$
  select p_from = p_to or (p_from, p_to) in (
    (''planned'', ''sent''), (''sent'', ''responded''), (''sent'', ''unknown_result''), (''unknown_result'', ''responded'')
  )
$function$
'),
(47, 'fiscal_authorization_issue', 'p_operation uuid, p_authorized_by uuid, p_payload_hash text, p_config_version bigint, p_key_fingerprint text, p_signature text, p_ttl interval', 'CREATE OR REPLACE FUNCTION public.fiscal_authorization_issue(p_operation uuid, p_authorized_by uuid, p_payload_hash text, p_config_version bigint, p_key_fingerprint text, p_signature text, p_ttl interval)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''public'', ''pg_temp''
AS $function$
declare v_op public.fiscal_operations; v_id uuid := gen_random_uuid();
begin
  select * into v_op from public.fiscal_operations where id = p_operation for update;
  if not found then raise exception ''fiscal_operation_not_found'' using errcode = ''P0001''; end if;
  if v_op.state <> ''awaiting_authorization'' then raise exception ''fiscal_operation_state: %'', v_op.state using errcode = ''P0001''; end if;
  if p_payload_hash is distinct from v_op.payload_hash then raise exception ''fiscal_payload_mismatch'' using errcode = ''P0001''; end if;
  if p_ttl is null or p_ttl <= interval ''0'' or p_ttl > interval ''60 minutes'' then raise exception ''fiscal_ttl_invalid'' using errcode = ''P0001''; end if;
  if p_signature is null or length(p_signature) < 16 or p_key_fingerprint is null then raise exception ''fiscal_signature_required'' using errcode = ''P0001''; end if;
  insert into public.fiscal_operation_authorizations (id, operation_id, owner_id, authorized_by, payload_hash, config_version, key_fingerprint, signature, created_at, expires_at)
  values (v_id, p_operation, v_op.owner_id, p_authorized_by, p_payload_hash, p_config_version, p_key_fingerprint, p_signature, clock_timestamp(), clock_timestamp() + p_ttl);
  update public.fiscal_operations set state = ''authorized_by_human'' where id = p_operation;
  insert into public.fiscal_audit (owner_id, actor, action, entity, entity_id, detail)
  values (v_op.owner_id, p_authorized_by, ''authorization_issue'', ''authorization'', v_id, jsonb_build_object(''operation_id'', p_operation));
  return v_id;
end $function$
'),
(48, 'fiscal_document_apply_query', 'p_operation uuid, p_result text, p_provider_status text, p_protocol text, p_access_key text, p_body_hash text, p_body_redacted jsonb', 'CREATE OR REPLACE FUNCTION public.fiscal_document_apply_query(p_operation uuid, p_result text, p_provider_status text, p_protocol text, p_access_key text, p_body_hash text, p_body_redacted jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''public'', ''pg_temp''
AS $function$
declare v_op public.fiscal_operations; v_doc public.fiscal_documents; v_att public.fiscal_operation_attempts;
begin
  select * into v_op from public.fiscal_operations where id = p_operation for update;
  if not found then raise exception ''fiscal_operation_not_found'' using errcode = ''P0001''; end if;
  if p_result not in (''authorized'', ''rejected'', ''processing'', ''cancelled'', ''absent'', ''unmapped'') then raise exception ''fiscal_query_result_invalid'' using errcode = ''P0001''; end if;
  if p_result = ''authorized'' and (p_protocol is null or length(p_protocol) = 0) and v_op.kind = ''issue'' then
    raise exception ''fiscal_protocol_required'' using errcode = ''P0001'';                        -- I-1
  end if;
  if (v_op.kind = ''issue'' and p_result = ''cancelled'') or (v_op.kind = ''cancel'' and p_result in (''rejected'', ''processing'')) then
    raise exception ''fiscal_query_result_incompatible: % x %'', v_op.kind, p_result using errcode = ''P0001'';
  end if;
  select * into v_att from public.fiscal_operation_attempts where operation_id = p_operation order by attempt_no desc limit 1;
  insert into public.fiscal_attempt_evidence (operation_id, attempt_id, kind, body_hash, body_redacted)
  values (p_operation, v_att.id, ''provider_query_result'', p_body_hash,
          coalesce(p_body_redacted, ''{}''::jsonb) || jsonb_build_object(''result'', p_result, ''provider_status'', p_provider_status));
  if v_op.document_id is not null then select * into v_doc from public.fiscal_documents where id = v_op.document_id for update; end if;
  if v_doc.id is not null then update public.fiscal_documents set last_query_at = clock_timestamp() where id = v_doc.id; end if;

  if p_result in (''absent'', ''unmapped'') then
    if p_result = ''unmapped'' then
      insert into public.fiscal_audit (owner_id, action, entity, entity_id, detail)
      values (v_op.owner_id, ''query_unmapped'', ''operation'', p_operation, jsonb_build_object(''provider_status'', p_provider_status));
    end if;
    return jsonb_build_object(''ok'', true, ''applied'', false);
  end if;

  if v_doc.id is not null then
    if p_result = ''authorized'' then
      update public.fiscal_documents set status = ''authorized'', protocol = coalesce(p_protocol, protocol), access_key = coalesce(p_access_key, access_key), authorized_at = coalesce(authorized_at, clock_timestamp()) where id = v_doc.id;
    elsif p_result = ''rejected'' then update public.fiscal_documents set status = ''rejected'' where id = v_doc.id;
    elsif p_result = ''processing'' then update public.fiscal_documents set status = ''processing'' where id = v_doc.id;
    elsif p_result = ''cancelled'' then update public.fiscal_documents set status = ''cancelled'' where id = v_doc.id;
    end if;
  end if;
  if v_att.id is not null and v_att.state = ''unknown_result'' and v_att.resolution is null and p_result <> ''processing'' then
    update public.fiscal_operation_attempts set resolution = ''found'', resolved_at = clock_timestamp() where id = v_att.id;
  end if;
  if v_op.state in (''in_flight'', ''unknown_result'') then
    if p_result in (''authorized'', ''cancelled'') then update public.fiscal_operations set state = ''completed'' where id = v_op.id;
    elsif p_result = ''rejected'' then update public.fiscal_operations set state = ''failed_definitive'', state_reason = ''provider_rejected'' where id = v_op.id;
    end if;
  end if;
  return jsonb_build_object(''ok'', true, ''applied'', true);
end $function$
'),
(49, 'fiscal_document_transition_allowed', 'p_from text, p_to text', 'CREATE OR REPLACE FUNCTION public.fiscal_document_transition_allowed(p_from text, p_to text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''pg_catalog''
AS $function$
  select p_from = p_to or (p_from, p_to) in (
    (''draft'', ''pending_issue''),
    (''pending_issue'', ''processing''), (''pending_issue'', ''unknown_result''), (''pending_issue'', ''rejected''),
    (''processing'', ''authorized''), (''processing'', ''rejected''), (''processing'', ''unknown_result''),
    (''unknown_result'', ''authorized''), (''unknown_result'', ''rejected''), (''unknown_result'', ''processing''), (''unknown_result'', ''cancelled''), (''unknown_result'', ''pending_issue''),
    (''rejected'', ''draft''),
    (''authorized'', ''cancel_requested''),
    (''cancel_requested'', ''cancelled''), (''cancel_requested'', ''authorized''), (''cancel_requested'', ''unknown_result''),
    (''discovered'', ''authorized''), (''discovered'', ''cancelled''), (''discovered'', ''denied'')
  )
$function$
'),
(50, 'fiscal_file_guard', '', 'CREATE OR REPLACE FUNCTION public.fiscal_file_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''pg_catalog'', ''public'', ''pg_temp''
AS $function$
begin
  if tg_op = ''UPDATE'' then
    raise exception ''fiscal_file_immutable: arquivo fiscal não pode ser alterado'' using errcode = ''P0001'';
  end if;
  if tg_op = ''DELETE'' and old.retain_until > now() then
    raise exception ''fiscal_file_retention: guarda até %'', old.retain_until using errcode = ''P0001'';
  end if;
  if tg_op = ''TRUNCATE'' then
    raise exception ''fiscal_file_retention: TRUNCATE proibido'' using errcode = ''P0001'';
  end if;
  return coalesce(old, new);
end $function$
'),
(51, 'fiscal_forbid_mutation', '', 'CREATE OR REPLACE FUNCTION public.fiscal_forbid_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''pg_catalog'', ''public'', ''pg_temp''
AS $function$
begin
  raise exception ''fiscal_append_only: % em % é proibido'', tg_op, tg_table_name using errcode = ''P0001'';
end $function$
'),
(52, 'fiscal_guard_attempt', '', 'CREATE OR REPLACE FUNCTION public.fiscal_guard_attempt()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''pg_catalog'', ''public'', ''pg_temp''
AS $function$
begin
  if not public.fiscal_attempt_transition_allowed(old.state, new.state) then
    raise exception ''fiscal_transition_forbidden: tentativa % -> %'', old.state, new.state using errcode = ''P0001'';
  end if;
  if new.ref <> old.ref or new.payload_hash <> old.payload_hash or new.operation_id <> old.operation_id or new.attempt_no <> old.attempt_no then
    raise exception ''fiscal_immutable_field: identidade da tentativa não muda'' using errcode = ''P0001'';
  end if;
  return new;
end $function$
'),
(53, 'fiscal_guard_document', '', 'CREATE OR REPLACE FUNCTION public.fiscal_guard_document()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''pg_catalog'', ''public'', ''pg_temp''
AS $function$
begin
  if not public.fiscal_document_transition_allowed(old.status, new.status) then
    raise exception ''fiscal_transition_forbidden: documento % -> %'', old.status, new.status using errcode = ''P0001'';
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $function$
'),
(54, 'fiscal_guard_operation', '', 'CREATE OR REPLACE FUNCTION public.fiscal_guard_operation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''pg_catalog'', ''public'', ''pg_temp''
AS $function$
begin
  if not public.fiscal_operation_transition_allowed(old.state, new.state) then
    raise exception ''fiscal_transition_forbidden: operação % -> %'', old.state, new.state using errcode = ''P0001'';
  end if;
  if new.ref <> old.ref or new.payload_hash <> old.payload_hash or new.payload is distinct from old.payload or new.kind <> old.kind or new.owner_id <> old.owner_id or new.company_id <> old.company_id then
    raise exception ''fiscal_immutable_field: identidade da operação não muda'' using errcode = ''P0001'';
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $function$
'),
(55, 'fiscal_operation_confirm_absence', 'p_operation uuid, p_min_queries integer, p_min_span interval', 'CREATE OR REPLACE FUNCTION public.fiscal_operation_confirm_absence(p_operation uuid, p_min_queries integer DEFAULT 3, p_min_span interval DEFAULT ''00:15:00''::interval)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''public'', ''pg_temp''
AS $function$
declare v_op public.fiscal_operations; v_att public.fiscal_operation_attempts; v_n int; v_first timestamptz; v_last timestamptz;
begin
  select * into v_op from public.fiscal_operations where id = p_operation for update;
  if not found then raise exception ''fiscal_operation_not_found'' using errcode = ''P0001''; end if;
  if v_op.state <> ''unknown_result'' then raise exception ''fiscal_operation_state: %'', v_op.state using errcode = ''P0001''; end if;
  select * into v_att from public.fiscal_operation_attempts where operation_id = p_operation order by attempt_no desc limit 1 for update;
  if v_att.state <> ''unknown_result'' or v_att.resolution is not null then raise exception ''fiscal_attempt_state: %'', v_att.state using errcode = ''P0001''; end if;
  -- só valem consultas POSTERIORES ao momento em que o resultado virou desconhecido
  select count(*), min(recorded_at), max(recorded_at) into v_n, v_first, v_last
    from public.fiscal_attempt_evidence
   where operation_id = p_operation and kind = ''provider_query_result'' and body_redacted ->> ''result'' = ''absent'' and recorded_at >= v_att.unknown_at;
  if v_n < p_min_queries or v_last - v_first < p_min_span then
    return jsonb_build_object(''ok'', false, ''reason'', ''absence_not_proven'', ''queries'', v_n);
  end if;
  update public.fiscal_operation_attempts set resolution = ''absent_confirmed'', resolved_at = clock_timestamp() where id = v_att.id;
  update public.fiscal_operations set state = ''awaiting_authorization'', state_reason = ''absence_confirmed_new_authorization_required'' where id = p_operation;
  if v_op.document_id is not null and v_op.kind = ''issue'' then
    -- família 1: sem efeito remoto comprovado; volta ao estado de espera de emissão (processing→unknown não regride sozinho)
    update public.fiscal_documents set status = ''pending_issue'' where id = v_op.document_id and status = ''unknown_result'';
  end if;
  insert into public.fiscal_audit (owner_id, action, entity, entity_id, detail)
  values (v_op.owner_id, ''absence_confirmed'', ''operation'', p_operation, jsonb_build_object(''queries'', v_n));
  return jsonb_build_object(''ok'', true, ''queries'', v_n);
end $function$
'),
(56, 'fiscal_operation_create', 'p_owner uuid, p_company uuid, p_document uuid, p_kind text, p_payload jsonb, p_created_by uuid', 'CREATE OR REPLACE FUNCTION public.fiscal_operation_create(p_owner uuid, p_company uuid, p_document uuid, p_kind text, p_payload jsonb, p_created_by uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''public'', ''pg_temp''
AS $function$
declare v_id uuid := gen_random_uuid(); v_company public.fiscal_companies; v_doc public.fiscal_documents;
begin
  select * into v_company from public.fiscal_companies where id = p_company and owner_id = p_owner and soft_deleted_at is null;
  if not found then raise exception ''fiscal_company_not_found'' using errcode = ''P0001''; end if;
  if v_company.status <> ''active'' then raise exception ''fiscal_company_not_active'' using errcode = ''P0001''; end if;
  if p_payload is null or jsonb_typeof(p_payload) <> ''object'' then raise exception ''fiscal_payload_required'' using errcode = ''P0001''; end if;
  if p_document is not null then
    select * into v_doc from public.fiscal_documents where id = p_document and owner_id = p_owner and company_id = p_company for update;
    if not found then raise exception ''fiscal_document_not_found'' using errcode = ''P0001''; end if;
  elsif p_kind <> ''inutilize'' and p_kind <> ''event'' then
    raise exception ''fiscal_document_required'' using errcode = ''P0001'';
  end if;
  insert into public.fiscal_operations (id, owner_id, company_id, document_id, kind, ref, payload, payload_hash, created_by)
  values (v_id, p_owner, p_company, p_document, p_kind, ''cia-'' || v_id::text, p_payload, encode(sha256(convert_to(p_payload::text, ''UTF8'')), ''hex''), p_created_by);
  if p_kind = ''issue'' then
    update public.fiscal_documents set status = ''pending_issue'', ref = ''cia-'' || v_id::text where id = p_document;
  elsif p_kind = ''cancel'' then
    update public.fiscal_documents set status = ''cancel_requested'' where id = p_document;   -- só de authorized (guarda)
  end if;
  insert into public.fiscal_audit (owner_id, actor, action, entity, entity_id, detail)
  values (p_owner, p_created_by, ''operation_create'', ''operation'', v_id, jsonb_build_object(''kind'', p_kind));
  return v_id;
end $function$
'),
(57, 'fiscal_operation_transition_allowed', 'p_from text, p_to text', 'CREATE OR REPLACE FUNCTION public.fiscal_operation_transition_allowed(p_from text, p_to text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''pg_catalog''
AS $function$
  select p_from = p_to or (p_from, p_to) in (
    (''awaiting_authorization'', ''authorized_by_human''), (''awaiting_authorization'', ''expired''), (''awaiting_authorization'', ''failed_definitive''),
    (''authorized_by_human'', ''queued''), (''authorized_by_human'', ''expired''),
    (''queued'', ''in_flight''), (''queued'', ''expired''), (''queued'', ''failed_definitive''),
    (''in_flight'', ''completed''), (''in_flight'', ''failed_definitive''), (''in_flight'', ''unknown_result''), (''in_flight'', ''awaiting_authorization''),
    (''unknown_result'', ''completed''), (''unknown_result'', ''failed_definitive''), (''unknown_result'', ''awaiting_authorization'')
  )
$function$
'),
(58, 'fiscal_reconcile_candidates', 'p_stale interval, p_limit integer', 'CREATE OR REPLACE FUNCTION public.fiscal_reconcile_candidates(p_stale interval DEFAULT ''00:02:00''::interval, p_limit integer DEFAULT 50)
 RETURNS TABLE(operation_id uuid, company_id uuid, owner_id uuid, document_id uuid, document_kind text, ref text, op_kind text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''public'', ''pg_temp''
AS $function$
  select o.id, o.company_id, o.owner_id, o.document_id, d.document_kind, o.ref, o.kind
    from public.fiscal_operations o
    join public.fiscal_documents d on d.id = o.document_id
   where (o.state = ''unknown_result'' or (o.state = ''in_flight'' and d.status = ''processing''))
     and coalesce(d.last_query_at, o.updated_at) < clock_timestamp() - p_stale
   order by coalesce(d.last_query_at, o.updated_at)
   limit greatest(1, least(p_limit, 200))
$function$
'),
(59, 'fiscal_webhook_claim', 'p_limit integer', 'CREATE OR REPLACE FUNCTION public.fiscal_webhook_claim(p_limit integer DEFAULT 20)
 RETURNS SETOF fiscal_webhook_events
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''public'', ''pg_temp''
AS $function$
begin
  return query
  with c as (select id from public.fiscal_webhook_events where status = ''pending'' and (claimed_until is null or claimed_until < clock_timestamp()) order by received_at limit greatest(1, least(p_limit, 100)) for update skip locked)
  update public.fiscal_webhook_events e set attempts = e.attempts + 1, claimed_until = clock_timestamp() + interval ''5 minutes'' from c where e.id = c.id returning e.*;
end $function$
'),
(60, 'fiscal_webhook_finish', 'p_event uuid, p_status text, p_error text', 'CREATE OR REPLACE FUNCTION public.fiscal_webhook_finish(p_event uuid, p_status text, p_error text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''public'', ''pg_temp''
AS $function$
begin
  if p_status not in (''processed'', ''ignored'', ''error'', ''pending'') then raise exception ''fiscal_webhook_status_invalid'' using errcode = ''P0001''; end if;
  update public.fiscal_webhook_events
     set status = case when p_status = ''error'' and attempts < 5 then ''pending'' else p_status end,
         last_error = p_error,
         claimed_until = null,
         processed_at = case when p_status in (''processed'', ''ignored'') then clock_timestamp() else processed_at end
   where id = p_event and status = ''pending'';
end $function$
'),
(61, 'fiscal_webhook_ingest', 'p_connection uuid, p_dedupe_key text, p_body_hash text, p_body jsonb, p_ref text', 'CREATE OR REPLACE FUNCTION public.fiscal_webhook_ingest(p_connection uuid, p_dedupe_key text, p_body_hash text, p_body jsonb, p_ref text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''public'', ''pg_temp''
AS $function$
declare v_conn public.fiscal_provider_connections; v_id uuid;
begin
  select * into v_conn from public.fiscal_provider_connections where id = p_connection and status in (''active'', ''pending'');
  if not found then raise exception ''fiscal_connection_not_found'' using errcode = ''P0001''; end if;
  if p_dedupe_key is null or length(p_dedupe_key) < 16 then raise exception ''fiscal_dedupe_key_required'' using errcode = ''P0001''; end if;
  insert into public.fiscal_webhook_events (connection_id, owner_id, dedupe_key, body_hash, body_redacted, ref)
  values (p_connection, v_conn.owner_id, p_dedupe_key, p_body_hash, p_body, p_ref)
  on conflict (connection_id, dedupe_key) do nothing returning id into v_id;
  if v_id is null then return jsonb_build_object(''new'', false); end if;
  return jsonb_build_object(''new'', true, ''id'', v_id);
end $function$
'),
(62, 'gen_random_bytes', 'integer', 'CREATE OR REPLACE FUNCTION public.gen_random_bytes(integer)
 RETURNS bytea
 LANGUAGE c
 PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pg_random_bytes$function$
'),
(63, 'gen_random_uuid', '', 'CREATE OR REPLACE FUNCTION public.gen_random_uuid()
 RETURNS uuid
 LANGUAGE c
 PARALLEL SAFE
AS ''$libdir/pgcrypto'', $function$pg_random_uuid$function$
'),
(64, 'gen_salt', 'text', 'CREATE OR REPLACE FUNCTION public.gen_salt(text)
 RETURNS text
 LANGUAGE c
 PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pg_gen_salt$function$
'),
(65, 'gen_salt', 'text, integer', 'CREATE OR REPLACE FUNCTION public.gen_salt(text, integer)
 RETURNS text
 LANGUAGE c
 PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pg_gen_salt_rounds$function$
'),
(66, 'gin_extract_query_trgm', 'text, internal, smallint, internal, internal, internal, internal', 'CREATE OR REPLACE FUNCTION public.gin_extract_query_trgm(text, internal, smallint, internal, internal, internal, internal)
 RETURNS internal
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$gin_extract_query_trgm$function$
'),
(67, 'gin_extract_value_trgm', 'text, internal', 'CREATE OR REPLACE FUNCTION public.gin_extract_value_trgm(text, internal)
 RETURNS internal
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$gin_extract_value_trgm$function$
'),
(68, 'gin_trgm_consistent', 'internal, smallint, text, integer, internal, internal, internal, internal', 'CREATE OR REPLACE FUNCTION public.gin_trgm_consistent(internal, smallint, text, integer, internal, internal, internal, internal)
 RETURNS boolean
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$gin_trgm_consistent$function$
'),
(69, 'gin_trgm_triconsistent', 'internal, smallint, text, integer, internal, internal, internal', 'CREATE OR REPLACE FUNCTION public.gin_trgm_triconsistent(internal, smallint, text, integer, internal, internal, internal)
 RETURNS "char"
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$gin_trgm_triconsistent$function$
'),
(70, 'gtrgm_compress', 'internal', 'CREATE OR REPLACE FUNCTION public.gtrgm_compress(internal)
 RETURNS internal
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$gtrgm_compress$function$
'),
(71, 'gtrgm_consistent', 'internal, text, smallint, oid, internal', 'CREATE OR REPLACE FUNCTION public.gtrgm_consistent(internal, text, smallint, oid, internal)
 RETURNS boolean
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$gtrgm_consistent$function$
'),
(72, 'gtrgm_decompress', 'internal', 'CREATE OR REPLACE FUNCTION public.gtrgm_decompress(internal)
 RETURNS internal
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$gtrgm_decompress$function$
'),
(73, 'gtrgm_distance', 'internal, text, smallint, oid, internal', 'CREATE OR REPLACE FUNCTION public.gtrgm_distance(internal, text, smallint, oid, internal)
 RETURNS double precision
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$gtrgm_distance$function$
'),
(74, 'gtrgm_in', 'cstring', 'CREATE OR REPLACE FUNCTION public.gtrgm_in(cstring)
 RETURNS gtrgm
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$gtrgm_in$function$
'),
(75, 'gtrgm_options', 'internal', 'CREATE OR REPLACE FUNCTION public.gtrgm_options(internal)
 RETURNS void
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE
AS ''$libdir/pg_trgm'', $function$gtrgm_options$function$
'),
(76, 'gtrgm_out', 'gtrgm', 'CREATE OR REPLACE FUNCTION public.gtrgm_out(gtrgm)
 RETURNS cstring
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$gtrgm_out$function$
'),
(77, 'gtrgm_penalty', 'internal, internal, internal', 'CREATE OR REPLACE FUNCTION public.gtrgm_penalty(internal, internal, internal)
 RETURNS internal
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$gtrgm_penalty$function$
'),
(78, 'gtrgm_picksplit', 'internal, internal', 'CREATE OR REPLACE FUNCTION public.gtrgm_picksplit(internal, internal)
 RETURNS internal
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$gtrgm_picksplit$function$
'),
(79, 'gtrgm_same', 'gtrgm, gtrgm, internal', 'CREATE OR REPLACE FUNCTION public.gtrgm_same(gtrgm, gtrgm, internal)
 RETURNS internal
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$gtrgm_same$function$
'),
(80, 'gtrgm_union', 'internal, internal', 'CREATE OR REPLACE FUNCTION public.gtrgm_union(internal, internal)
 RETURNS gtrgm
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$gtrgm_union$function$
'),
(81, 'guard_city_reference_group_creator', '', 'CREATE OR REPLACE FUNCTION public.guard_city_reference_group_creator()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
BEGIN
  IF NEW.created_by IS DISTINCT FROM OLD.created_by
     AND auth.uid() IS NOT NULL
     AND NOT public.has_role(auth.uid(), ''admin'') THEN
    RAISE EXCEPTION ''O criador do grupo não pode ser alterado'' USING ERRCODE = ''42501'';
  END IF;
  RETURN NEW;
END $function$
'),
(82, 'guard_cleaning_approval', '', 'CREATE OR REPLACE FUNCTION public.guard_cleaning_approval()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''public''
AS $function$
DECLARE
  privileged boolean := current_user IN (''service_role'', ''postgres'', ''supabase_admin'');
BEGIN
  IF privileged THEN
    -- Mesmo pela chave de serviço, completa sem decisão nasce pendente.
    IF NEW.cleaning_type = ''completa'' AND NEW.cleaning_approval_status IS NULL THEN
      NEW.cleaning_approval_status := ''pending'';
    END IF;
    RETURN NEW;
  END IF;

  -- Sessão comum: uma decisão (approved/rejected) só sobrevive se já existia
  -- e a limpeza não mudou. Criar ou alterar uma decisão daqui, nunca.
  IF NEW.cleaning_approval_status IN (''approved'', ''rejected'') THEN
    IF TG_OP = ''INSERT''
       OR OLD.cleaning_approval_status IS DISTINCT FROM NEW.cleaning_approval_status
       OR OLD.cleaning_type IS DISTINCT FROM NEW.cleaning_type
       OR OLD.cleaning_price_cents IS DISTINCT FROM NEW.cleaning_price_cents THEN
      NEW.cleaning_approval_status := NULL;
    END IF;
  END IF;

  IF NEW.cleaning_type = ''completa'' THEN
    IF NEW.cleaning_approval_status IS DISTINCT FROM ''approved'' THEN
      NEW.cleaning_approval_status := ''pending'';
    END IF;
  ELSIF NEW.cleaning_approval_status IS DISTINCT FROM ''rejected'' THEN
    NEW.cleaning_approval_status := NULL;
  END IF;

  IF TG_OP = ''INSERT'' THEN
    NEW.cleaning_approval_by := NULL;
    NEW.cleaning_approval_at := NULL;
    NEW.cleaning_requested_price_cents := NULL;
  ELSIF NEW.cleaning_approval_status IS NOT DISTINCT FROM OLD.cleaning_approval_status THEN
    NEW.cleaning_approval_by := OLD.cleaning_approval_by;
    NEW.cleaning_approval_at := OLD.cleaning_approval_at;
    NEW.cleaning_requested_price_cents := OLD.cleaning_requested_price_cents;
  ELSE
    NEW.cleaning_approval_by := NULL;
    NEW.cleaning_approval_at := NULL;
    NEW.cleaning_requested_price_cents := NULL;
  END IF;

  RETURN NEW;
END;
$function$
'),
(83, 'guard_cleaning_price_change', '', 'CREATE OR REPLACE FUNCTION public.guard_cleaning_price_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
DECLARE v_owner uuid;
BEGIN
  IF NEW.cleaning_price_cents IS NOT DISTINCT FROM OLD.cleaning_price_cents THEN RETURN NEW; END IF;
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF public.has_role(auth.uid(), ''admin''::public.app_role) THEN RETURN NEW; END IF;
  SELECT owner_id INTO v_owner FROM public.properties WHERE id = NEW.property_id;
  IF v_owner IS NOT NULL AND public.has_member_permission(auth.uid(), v_owner, ''operation_edit''::public.member_permission) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION ''Sem permissão para alterar o valor da limpeza'' USING ERRCODE = ''42501'';
END;
$function$
'),
(84, 'guard_invite_email_immutable', '', 'CREATE OR REPLACE FUNCTION public.guard_invite_email_immutable()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''public'', ''pg_temp''
AS $function$
BEGIN
  IF NEW.email IS DISTINCT FROM OLD.email THEN
    RAISE EXCEPTION ''O e-mail do convite não pode ser alterado.'' USING ERRCODE = ''42501'';
  END IF;
  RETURN NEW;
END $function$
'),
(85, 'guard_stay_authorizations', '', 'CREATE OR REPLACE FUNCTION public.guard_stay_authorizations()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''public''
AS $function$
DECLARE
  v_internal boolean := current_user IN (''postgres'', ''supabase_admin'')
                        AND coalesce(current_setting(''conciergeia.internal_actor'', true), '''') <> '''';
  v_actor uuid;
  v_official text;
BEGIN
  IF TG_OP = ''INSERT'' THEN
    -- Criar um cartão NUNCA concede liberação nem autorização.
    NEW.credentials_released_at := NULL;
    NEW.credentials_released_by := NULL;
    NEW.late_checkout_time := NULL;
    NEW.late_checkout_approved_at := NULL;
    NEW.late_checkout_by := NULL;
    RETURN NEW;
  END IF;

  IF current_user = ''authenticated'' THEN
    v_actor := auth.uid();
  ELSIF v_internal THEN
    v_actor := nullif(current_setting(''conciergeia.internal_actor'', true), '''')::uuid;
  ELSE
    v_actor := NULL; -- service_role/postgres direto, anon, sem identidade confiável
  END IF;

  -- ── D13: liberação manual das credenciais
  IF NEW.credentials_released_at IS DISTINCT FROM OLD.credentials_released_at
     OR NEW.credentials_released_by IS DISTINCT FROM OLD.credentials_released_by THEN
    IF OLD.credentials_released_at IS NULL AND NEW.credentials_released_at IS NOT NULL THEN
      IF v_actor IS NULL THEN RAISE EXCEPTION ''credentials_release_requires_identity'' USING ERRCODE = ''42501''; END IF;
      IF NEW.kind IS DISTINCT FROM ''checkin'' THEN RAISE EXCEPTION ''credentials_release_checkin_only'' USING ERRCODE = ''23514''; END IF;
      IF NOT public.can_manage_stay_authorizations(v_actor, NEW.property_id) THEN
        RAISE EXCEPTION ''credentials_release_forbidden'' USING ERRCODE = ''42501'';
      END IF;
      NEW.credentials_released_at := now();
      NEW.credentials_released_by := v_actor;
    ELSIF OLD.credentials_released_at IS NOT NULL AND NEW.credentials_released_at IS NULL THEN
      IF v_actor IS NULL THEN RAISE EXCEPTION ''credentials_release_requires_identity'' USING ERRCODE = ''42501''; END IF;
      IF NOT public.can_manage_stay_authorizations(v_actor, OLD.property_id) THEN
        RAISE EXCEPTION ''credentials_release_forbidden'' USING ERRCODE = ''42501'';
      END IF;
      NEW.credentials_released_by := NULL;
    ELSE
      RAISE EXCEPTION ''credentials_release_tamper'' USING ERRCODE = ''42501'';
    END IF;
  END IF;
  IF NEW.credentials_released_at IS NOT NULL AND NEW.property_id IS DISTINCT FROM OLD.property_id THEN
    RAISE EXCEPTION ''credentials_release_property_change'' USING ERRCODE = ''42501'';
  END IF;

  -- ── R6: autorização formal de late checkout
  IF NEW.late_checkout_time IS DISTINCT FROM OLD.late_checkout_time
     OR NEW.late_checkout_approved_at IS DISTINCT FROM OLD.late_checkout_approved_at
     OR NEW.late_checkout_by IS DISTINCT FROM OLD.late_checkout_by THEN
    IF NEW.late_checkout_time IS NOT DISTINCT FROM OLD.late_checkout_time THEN
      RAISE EXCEPTION ''late_checkout_tamper'' USING ERRCODE = ''42501'';
    END IF;
    IF v_actor IS NULL THEN RAISE EXCEPTION ''late_checkout_requires_identity'' USING ERRCODE = ''42501''; END IF;
    IF NOT public.can_manage_stay_authorizations(v_actor, coalesce(NEW.property_id, OLD.property_id)) THEN
      RAISE EXCEPTION ''late_checkout_forbidden'' USING ERRCODE = ''42501'';
    END IF;
    IF NEW.late_checkout_time IS NULL THEN
      -- Revogação: invalida a autorização vigente (o histórico fica em audit_logs).
      NEW.late_checkout_approved_at := NULL;
      NEW.late_checkout_by := NULL;
    ELSE
      IF NEW.kind IS DISTINCT FROM ''checkout'' THEN RAISE EXCEPTION ''late_checkout_checkout_only'' USING ERRCODE = ''23514''; END IF;
      IF NEW.late_checkout_time !~ ''^([01][0-9]|2[0-3]):[0-5][0-9]$'' THEN
        RAISE EXCEPTION ''late_checkout_invalid_time'' USING ERRCODE = ''22007'';
      END IF;
      SELECT left(p.checkout_time, 5) INTO v_official FROM public.properties p WHERE p.id = NEW.property_id;
      IF v_official IS NULL OR v_official !~ ''^([01][0-9]|2[0-3]):[0-5][0-9]$'' THEN
        RAISE EXCEPTION ''late_checkout_requires_official_checkout'' USING ERRCODE = ''23514'';
      END IF;
      IF NEW.late_checkout_time <= v_official THEN
        RAISE EXCEPTION ''late_checkout_must_be_after_official'' USING ERRCODE = ''23514'';
      END IF;
      -- Aprovação nova OU alteração: sempre nova aprovação, carimbada pelo banco.
      NEW.late_checkout_approved_at := now();
      NEW.late_checkout_by := v_actor;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
'),
(86, 'guard_task_finance', '', 'CREATE OR REPLACE FUNCTION public.guard_task_finance()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
DECLARE tenant uuid; fin_changed boolean; rep_changed boolean;
BEGIN
  IF auth.uid() IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_TABLE_NAME = ''tasks'' THEN
    tenant := COALESCE(NEW.account_owner_id, OLD.account_owner_id);
  ELSE
    SELECT t.account_owner_id INTO tenant FROM public.tasks t WHERE t.id = COALESCE(NEW.task_id, OLD.task_id);
  END IF;
  IF public.can_edit_task_finance(tenant) THEN RETURN COALESCE(NEW, OLD); END IF;

  IF TG_OP = ''DELETE'' THEN
    IF TG_TABLE_NAME = ''task_completions'' AND (OLD.amount_spent_cents IS NOT NULL OR OLD.amount_paid_cents IS NOT NULL OR OLD.amount_due_cents IS NOT NULL) THEN
      RAISE EXCEPTION ''Sem permissão para alterar valores de pagamento.'' USING ERRCODE = ''42501'';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = ''INSERT'' THEN
    fin_changed := NEW.amount_spent_cents IS NOT NULL OR NEW.amount_paid_cents IS NOT NULL OR NEW.amount_due_cents IS NOT NULL
      OR NEW.cost_payer IS NOT NULL OR NEW.paid_by IS NOT NULL OR NEW.difference_cents IS NOT NULL OR NEW.difference_to IS NOT NULL
      OR COALESCE(NEW.resolution_received, false);
  ELSE
    fin_changed := NEW.amount_spent_cents IS DISTINCT FROM OLD.amount_spent_cents
      OR NEW.amount_paid_cents IS DISTINCT FROM OLD.amount_paid_cents
      OR NEW.amount_due_cents IS DISTINCT FROM OLD.amount_due_cents
      OR NEW.cost_payer IS DISTINCT FROM OLD.cost_payer OR NEW.cost_payer_id IS DISTINCT FROM OLD.cost_payer_id
      OR NEW.paid_by IS DISTINCT FROM OLD.paid_by OR NEW.paid_by_id IS DISTINCT FROM OLD.paid_by_id
      OR NEW.difference_cents IS DISTINCT FROM OLD.difference_cents
      OR NEW.difference_to IS DISTINCT FROM OLD.difference_to OR NEW.difference_to_id IS DISTINCT FROM OLD.difference_to_id
      OR NEW.resolution_received IS DISTINCT FROM OLD.resolution_received;
  END IF;
  IF fin_changed THEN
    RAISE EXCEPTION ''Sem permissão para alterar valores de pagamento.'' USING ERRCODE = ''42501'';
  END IF;

  IF TG_TABLE_NAME = ''tasks'' AND TG_OP = ''UPDATE'' THEN
    rep_changed := NEW.provider_report_status IS DISTINCT FROM OLD.provider_report_status
      OR NEW.provider_report_amount_cents IS DISTINCT FROM OLD.provider_report_amount_cents
      OR NEW.provider_report_note IS DISTINCT FROM OLD.provider_report_note
      OR NEW.provider_report_by IS DISTINCT FROM OLD.provider_report_by;
    IF rep_changed AND NOT EXISTS (
      SELECT 1 FROM public.service_providers sp WHERE sp.account_owner_id = tenant AND sp.member_user_id = auth.uid()
    ) THEN
      RAISE EXCEPTION ''Sem permissão para alterar o relato do prestador.'' USING ERRCODE = ''42501'';
    END IF;
  END IF;
  RETURN NEW;
END $function$
'),
(87, 'guest_ai_budget_state', 'p_tenant_id uuid, p_property_id uuid, p_daily_cost_limit_usd numeric, p_reserve numeric', 'CREATE OR REPLACE FUNCTION public.guest_ai_budget_state(p_tenant_id uuid, p_property_id uuid, p_daily_cost_limit_usd numeric, p_reserve numeric)
 RETURNS TABLE(unit numeric, account_cap numeric, account_spent numeric, listing_spent numeric)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  v_day_start timestamptz;
  v_unit numeric;
  v_account_cap numeric;
  v_account_spent numeric;
  v_listing_spent numeric;
begin
  v_day_start := (date_trunc(''day'', now() at time zone ''UTC'')) at time zone ''UTC'';
  select coalesce(
           (select max(l.ai_daily_cost_limit_usd) from public.property_listing_raw_data l where l.property_id = p_property_id),
           p_daily_cost_limit_usd)
    into v_unit;
  select coalesce(sum(coalesce(x.lim, p_daily_cost_limit_usd)), 0)
    into v_account_cap
    from (select l.property_id, max(l.ai_daily_cost_limit_usd) as lim
            from public.property_listing_raw_data l
            join public.properties p on p.id = l.property_id
           where p.owner_id = p_tenant_id and l.airbnb_ai_enabled
           group by l.property_id) x;
  v_account_cap := greatest(v_account_cap, v_unit);

  with turns as (
    select t.id, t.property_id, t.state, t.outcome_code, t.gateway_cost_usd
      from public.guest_ai_turns t
     where t.tenant_id = p_tenant_id and t.generation_started_at >= v_day_start
  ), att as (
    select o.id, o.property_id, o.turn_id, o.reserved_cost_usd, s.id is not null as settled,
           coalesce(s.calculated_cost_usd, 0)
             + coalesce((select sum(j.calculated_cost_usd) from public.ai_cost_ledger j
                          where j.attempt_id = o.id and j.event = ''adjustment''), 0) as cost
      from public.ai_cost_ledger o
      left join public.ai_cost_ledger s on s.attempt_id = o.id and s.event = ''attempt_settled''
     where o.event = ''attempt_open'' and o.budget_domain = ''guest_ai''
       and o.tenant_id = p_tenant_id and o.budget_at >= v_day_start
  ), turn_cost as (
    select a.turn_id, coalesce(sum(a.cost) filter (where a.settled), 0) as settled_cost
      from att a where a.turn_id is not null group by a.turn_id
  ), turn_view as (
    select t.id, t.property_id, tc.turn_id is null as legacy,
           case when tc.turn_id is null then t.gateway_cost_usd else tc.settled_cost end as cost,
           (t.state = ''generating''
            or (t.outcome_code = ''generation_timeout''
                and (case when tc.turn_id is null then t.gateway_cost_usd else tc.settled_cost end) = 0)) as reserved
      from turns t left join turn_cost tc on tc.turn_id = t.id
  ), items as (
    select v.property_id, v.cost as amount from turn_view v where v.legacy
    union all
    select v.property_id, p_reserve from turn_view v where v.reserved
    union all
    select a.property_id, a.cost from att a where a.settled
    union all
    select a.property_id, coalesce(a.reserved_cost_usd, 0) from att a
     where not a.settled and not exists (select 1 from turn_view v where v.id = a.turn_id and v.reserved)
  )
  select coalesce(sum(i.amount), 0), coalesce(sum(i.amount) filter (where i.property_id = p_property_id), 0)
    into v_account_spent, v_listing_spent
    from items i;

  return query select v_unit, v_account_cap, v_account_spent, v_listing_spent;
end $function$
'),
(88, 'guest_ai_claim_stay_memory', 'p_reservation_id uuid, p_lease_seconds integer', 'CREATE OR REPLACE FUNCTION public.guest_ai_claim_stay_memory(p_reservation_id uuid, p_lease_seconds integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  v public.guest_ai_stay_memory_runs;
  s record;
  v_token uuid;
  v_cycle integer;
  v_attempts integer := 0;
  v_deferrals integer := 0;
  v_next timestamptz;
  v_now timestamptz;
begin
  if p_reservation_id is null or p_lease_seconds is null or p_lease_seconds < 60 or p_lease_seconds > 1800 then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''arguments'');
  end if;
  perform pg_advisory_xact_lock(hashtext(''guest_ai_stay_memory''), hashtext(p_reservation_id::text));
  select * into s from public.guest_ai_stay_memory_scope(p_reservation_id);
  if s.tenant_id is null then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''reservation'');
  end if;
  if not s.in_scope then
    return jsonb_build_object(''result'', ''out_of_scope'', ''reason'', s.reason);
  end if;

  select * into v from public.guest_ai_stay_memory_runs where reservation_id = p_reservation_id for update;
  v_now := clock_timestamp();
  if found then
    if v.status in (''done'', ''skipped'') then
      return jsonb_build_object(''result'', ''completed'');
    end if;
    if v.status = ''processing'' and v.lease_expires_at > v_now then
      return jsonb_build_object(''result'', ''busy'');
    end if;
    if v.status = ''processing'' then
      update public.guest_ai_stay_memory_attempts
         set finished_at = v_now, outcome = ''abandoned'', reason = ''lease_expired''
       where lease_token = v.lease_token and finished_at is null;
      v_next := v.lease_expires_at
                + case when v.attempts + 1 >= 3 then interval ''23 hours 50 minutes'' else interval ''50 minutes'' end;
      update public.guest_ai_stay_memory_runs
         set status = ''waiting'', reason = ''lease_expired'', attempts = v.attempts + 1, next_attempt_at = v_next,
             lease_token = null, lease_expires_at = null, canonical_id = null, updated_at = v_now
       where reservation_id = p_reservation_id
       returning * into v;
    end if;
    if v.next_attempt_at > v_now then
      return jsonb_build_object(''result'', ''not_due'', ''next_attempt_at'', v.next_attempt_at);
    end if;
    v_attempts := v.attempts;
    v_deferrals := v.deferrals;
  end if;

  v_token := gen_random_uuid();
  insert into public.guest_ai_stay_memory_runs as m
    (reservation_id, tenant_id, canonical_id, status, reason, attempts, deferrals, cycles, next_attempt_at,
     lease_token, lease_expires_at, updated_at)
  values (p_reservation_id, s.tenant_id, null, ''processing'', null, 0, 0, 1, null, v_token,
          v_now + make_interval(secs => p_lease_seconds), v_now)
  on conflict (reservation_id) do update
    set status = ''processing'', reason = null, canonical_id = null, cycles = m.cycles + 1, next_attempt_at = null,
        lease_token = v_token, lease_expires_at = v_now + make_interval(secs => p_lease_seconds), updated_at = v_now
  returning m.cycles into v_cycle;
  insert into public.guest_ai_stay_memory_attempts (reservation_id, tenant_id, cycle, lease_token)
  values (p_reservation_id, s.tenant_id, v_cycle, v_token);
  return jsonb_build_object(''result'', ''claimed'', ''token'', v_token, ''cycle'', v_cycle, ''attempts'', v_attempts,
    ''deferrals'', v_deferrals, ''tenant_id'', s.tenant_id, ''property_id'', s.property_id,
    ''ai_on'', (select coalesce(jsonb_agg(jsonb_build_object(''from'', lower(x), ''to'', upper(x)) order by lower(x)), ''[]''::jsonb)
                from unnest(s.ai_on) x));
end
$function$
'),
(89, 'guest_ai_claim_turn', 'p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_surface text, p_daily_cost_limit_usd numeric, p_turn_cost_ceiling_usd numeric', 'CREATE OR REPLACE FUNCTION public.guest_ai_claim_turn(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_surface text, p_daily_cost_limit_usd numeric, p_turn_cost_ceiling_usd numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  r public.guest_ai_turns;
  v_reserve numeric;
  v_unit numeric;
  v_account_cap numeric;
  v_account_spent numeric;
  v_listing_spent numeric;
begin
  if p_tenant_id is null or p_property_id is null or p_conversation_id is null or p_trigger_message_id is null
     or p_surface is null or p_surface not in (''guide_chat'', ''whatsapp'', ''airbnb'')
     or (p_daily_cost_limit_usd is not null and p_daily_cost_limit_usd <= 0)
     or p_turn_cost_ceiling_usd is null or p_turn_cost_ceiling_usd <= 0 or p_turn_cost_ceiling_usd > 1 then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''arguments'');
  end if;
  if not exists (select 1 from public.property_chat_conversations c join public.properties p on p.id = c.property_id
                 where c.id = p_conversation_id and c.property_id = p_property_id and p.owner_id = p_tenant_id) then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''scope'');
  end if;
  if not exists (select 1 from public.property_chat_messages m where m.id = p_trigger_message_id and m.conversation_id = p_conversation_id) then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''message'');
  end if;

  delete from public.guest_ai_turns
   where id in (select id from public.guest_ai_turns where expires_at <= now() limit 200);

  update public.guest_ai_turns
     set updated_at = now(), state = ''generation_failed'', outcome_kind = ''technical_error'',
         outcome_code = ''generation_timeout'', generation_finished_at = now()
   where id in (
     select s.id from public.guest_ai_turns s
      where s.state = ''generating'' and s.generation_started_at < now() - interval ''90 seconds''
        and (not (s.conversation_id = p_conversation_id and s.trigger_message_id = p_trigger_message_id)
             or s.generation_attempts >= 10)
      limit 200
      for update skip locked);

  perform pg_advisory_xact_lock(hashtext(''guest_ai_turns_conv''), hashtext(p_conversation_id::text));

  select * into r from public.guest_ai_turns
   where conversation_id = p_conversation_id and trigger_message_id = p_trigger_message_id for update;
  if found then
    if r.state = ''generating'' and r.generation_started_at < now() - interval ''90 seconds'' and r.generation_attempts < 10 then
      update public.guest_ai_turns
         set updated_at = now(), generation_started_at = now(), generation_attempts = generation_attempts + 1
       where id = r.id returning * into r;
      return public.guest_ai_turn_summary(r) || jsonb_build_object(''result'', ''claimed'', ''reclaimed'', true);
    end if;
    return public.guest_ai_turn_summary(r) || jsonb_build_object(''result'', ''exists'');
  end if;

  update public.guest_ai_turns
     set updated_at = now(), state = ''superseded''
   where conversation_id = p_conversation_id and state in (''generating'', ''available'', ''no_suggestion'', ''generation_failed'');

  if p_daily_cost_limit_usd is not null then
    v_reserve := least(p_turn_cost_ceiling_usd, 0.15);
    perform pg_advisory_xact_lock(hashtext(''guest_ai_turns_budget''), hashtext(p_tenant_id::text));
    select b.unit, b.account_cap, b.account_spent, b.listing_spent
      into v_unit, v_account_cap, v_account_spent, v_listing_spent
      from public.guest_ai_budget_state(p_tenant_id, p_property_id, p_daily_cost_limit_usd, v_reserve) b;
    if v_account_spent + v_reserve > v_account_cap or v_listing_spent + v_reserve > 3 * v_unit then
      insert into public.guest_ai_turns
        (tenant_id, property_id, conversation_id, trigger_message_id, surface, state, outcome_kind, outcome_code, generation_finished_at)
      values (p_tenant_id, p_property_id, p_conversation_id, p_trigger_message_id, p_surface, ''generation_failed'', ''blocked'', ''budget_daily_exceeded'', now())
      returning * into r;
      return public.guest_ai_turn_summary(r) || jsonb_build_object(''result'', ''daily_budget_exceeded'');
    end if;
  end if;

  insert into public.guest_ai_turns (tenant_id, property_id, conversation_id, trigger_message_id, surface)
  values (p_tenant_id, p_property_id, p_conversation_id, p_trigger_message_id, p_surface)
  returning * into r;
  return public.guest_ai_turn_summary(r) || jsonb_build_object(''result'', ''claimed'', ''reclaimed'', false);
end $function$
'),
(90, 'guest_ai_decision_claim', 'p_decision_id uuid, p_actor uuid, p_option_id text', 'CREATE OR REPLACE FUNCTION public.guest_ai_decision_claim(p_decision_id uuid, p_actor uuid, p_option_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  v_row public.guest_ai_human_decisions%rowtype;
begin
  if p_decision_id is null or p_actor is null or p_option_id is null then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''arguments'');
  end if;
  select * into v_row from public.guest_ai_human_decisions where id = p_decision_id;
  if not found then return jsonb_build_object(''result'', ''not_found''); end if;
  if not public.user_can_access_property(p_actor, v_row.property_id) then
    return jsonb_build_object(''result'', ''forbidden'');
  end if;
  if not exists (select 1 from jsonb_array_elements(v_row.options) o where o->>''id'' = p_option_id) then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''option'');
  end if;
  update public.guest_ai_human_decisions
     set status = ''decided'', decided_option_id = p_option_id, decided_by = p_actor, decided_at = now()
   where id = p_decision_id and status = ''pending''
  returning * into v_row;
  if not found then
    select * into v_row from public.guest_ai_human_decisions where id = p_decision_id;
    return jsonb_build_object(''result'', ''already_decided'', ''status'', v_row.status,
                              ''decided_option_id'', v_row.decided_option_id, ''decided_by'', v_row.decided_by);
  end if;
  return jsonb_build_object(''result'', ''claimed'', ''id'', v_row.id, ''kind'', v_row.kind,
                            ''option'', (select o from jsonb_array_elements(v_row.options) o where o->>''id'' = p_option_id limit 1));
end $function$
'),
(91, 'guest_ai_decision_consolidate', 'p_decision_id uuid, p_user uuid, p_choice text, p_scope text', 'CREATE OR REPLACE FUNCTION public.guest_ai_decision_consolidate(p_decision_id uuid, p_user uuid, p_choice text, p_scope text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare v_n int;
begin
  update public.guest_ai_human_decisions
     set consolidated_at = now(), consolidated_by = p_user, consolidated_choice = p_choice, consolidated_scope = p_scope
   where id = p_decision_id and status = ''decided'' and consolidated_at is null;
  get diagnostics v_n = row_count;
  return v_n = 1;
end $function$
'),
(92, 'guest_ai_decision_consolidation_release', 'p_decision_id uuid, p_user uuid', 'CREATE OR REPLACE FUNCTION public.guest_ai_decision_consolidation_release(p_decision_id uuid, p_user uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
  update public.guest_ai_human_decisions
     set consolidated_at = null, consolidated_by = null, consolidated_choice = null, consolidated_scope = null
   where id = p_decision_id and consolidated_by = p_user;
$function$
'),
(93, 'guest_ai_decision_expire', 'p_decision_id uuid', 'CREATE OR REPLACE FUNCTION public.guest_ai_decision_expire(p_decision_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
begin
  update public.guest_ai_human_decisions set status = ''expired''
   where id = p_decision_id and status = ''pending'';
  if not found then return jsonb_build_object(''result'', ''noop''); end if;
  return jsonb_build_object(''result'', ''expired'');
end $function$
'),
(94, 'guest_ai_decision_mark_reply', 'p_decision_id uuid, p_status text, p_message_id uuid', 'CREATE OR REPLACE FUNCTION public.guest_ai_decision_mark_reply(p_decision_id uuid, p_status text, p_message_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
begin
  if p_decision_id is null or p_status not in (''sent'', ''silent'', ''error'') then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''arguments'');
  end if;
  if p_status = ''sent'' and p_message_id is null then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''message'');
  end if;
  update public.guest_ai_human_decisions
     set ai_reply_status = p_status, ai_reply_message_id = p_message_id
   where id = p_decision_id and status = ''decided'' and ai_reply_status in (''pending'', ''error'');
  if not found then return jsonb_build_object(''result'', ''noop''); end if;
  return jsonb_build_object(''result'', ''marked'');
end $function$
'),
(95, 'guest_ai_decision_open', 'p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_kind text, p_question_text text, p_options jsonb', 'CREATE OR REPLACE FUNCTION public.guest_ai_decision_open(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_kind text, p_question_text text, p_options jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  v_id uuid;
  v_opt jsonb;
begin
  if p_tenant_id is null or p_property_id is null or p_conversation_id is null or p_trigger_message_id is null
     or p_kind is null or p_question_text is null or p_options is null then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''arguments'');
  end if;
  if not exists (select 1 from public.property_chat_conversations c join public.properties p on p.id = c.property_id
                 where c.id = p_conversation_id and c.property_id = p_property_id and p.owner_id = p_tenant_id) then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''scope'');
  end if;
  if not exists (select 1 from public.property_chat_messages m
                  where m.id = p_trigger_message_id and m.conversation_id = p_conversation_id) then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''message'');
  end if;
  -- cada botão: { id, label, variant, ai_intent } com id curto e rótulo não vazio
  if jsonb_typeof(p_options) <> ''array'' then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''options'');
  end if;
  for v_opt in select * from jsonb_array_elements(p_options) loop
    if jsonb_typeof(v_opt) <> ''object''
       or coalesce(v_opt->>''id'', '''') !~ ''^[a-z][a-z0-9_]{0,31}$''
       or length(btrim(coalesce(v_opt->>''label'', ''''))) not between 1 and 40
       or coalesce(v_opt->>''variant'', '''') not in (''primary'', ''secondary'', ''neutral'', ''assume'')
       or coalesce(v_opt->>''ai_intent'', '''') not in (''approve'', ''charge'', ''decline'', ''assume'') then
      return jsonb_build_object(''result'', ''invalid'', ''reason'', ''options'');
    end if;
  end loop;
  begin
    insert into public.guest_ai_human_decisions
      (tenant_id, property_id, conversation_id, trigger_message_id, kind, question_text, options)
    values
      (p_tenant_id, p_property_id, p_conversation_id, p_trigger_message_id, p_kind, btrim(p_question_text), p_options)
    on conflict (trigger_message_id) do nothing
    returning id into v_id;
  exception
    when unique_violation then return jsonb_build_object(''result'', ''pending_exists'');
    when check_violation then return jsonb_build_object(''result'', ''invalid'', ''reason'', ''values'');
  end;
  if v_id is null then return jsonb_build_object(''result'', ''exists''); end if;
  return jsonb_build_object(''result'', ''opened'', ''id'', v_id);
end $function$
'),
(96, 'guest_ai_finish_stay_memory', 'p_reservation_id uuid, p_token uuid, p_status text, p_reason text, p_call_sent boolean', 'CREATE OR REPLACE FUNCTION public.guest_ai_finish_stay_memory(p_reservation_id uuid, p_token uuid, p_status text, p_reason text, p_call_sent boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  v public.guest_ai_stay_memory_runs;
  v_attempts integer;
  v_next timestamptz;
  v_now timestamptz;
begin
  if p_reservation_id is null or p_token is null or p_call_sent is null
     or p_status is null or p_status not in (''skipped'', ''failed'', ''deferred'')
     or (p_status = ''failed'' and not p_call_sent) or (p_status = ''deferred'' and p_call_sent) then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''arguments'');
  end if;
  select * into v from public.guest_ai_stay_memory_runs
   where reservation_id = p_reservation_id and status = ''processing'' and lease_token = p_token for update;
  if not found then
    return jsonb_build_object(''result'', ''lease_lost'');
  end if;
  v_now := clock_timestamp();
  v_attempts := v.attempts + case when p_status = ''failed'' then 1 else 0 end;
  if p_status in (''failed'', ''deferred'') then
    v_next := v_now + case when p_status = ''failed'' and v_attempts >= 3
                           then interval ''23 hours 50 minutes'' else interval ''50 minutes'' end;
  end if;
  update public.guest_ai_stay_memory_runs
     set status = case when p_status = ''skipped'' then ''skipped'' else ''waiting'' end,
         reason = left(p_reason, 64), attempts = v_attempts,
         deferrals = v.deferrals + case when p_status = ''deferred'' then 1 else 0 end,
         next_attempt_at = v_next, lease_token = null, lease_expires_at = null, updated_at = v_now
   where reservation_id = p_reservation_id;
  update public.guest_ai_stay_memory_attempts
     set finished_at = v_now, outcome = p_status, reason = left(p_reason, 64), call_sent = p_call_sent
   where lease_token = p_token;
  return jsonb_build_object(''result'', ''finished'', ''attempts'', v_attempts, ''next_attempt_at'', v_next);
end
$function$
'),
(97, 'guest_ai_guest_name_compatible', 'a text, b text', 'CREATE OR REPLACE FUNCTION public.guest_ai_guest_name_compatible(a text, b text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
  with n as (
    select
      array_remove(string_to_array(btrim(regexp_replace(lower(translate(coalesce(a, ''''),
        ''ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ'', ''aaaaaaaaaaeeeeeeeeiiiiiiiioooooooooouuuuuuuuccnn'')),
        ''[^a-z]+'', '' '', ''g'')), '' ''), '''') as x,
      array_remove(string_to_array(btrim(regexp_replace(lower(translate(coalesce(b, ''''),
        ''ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ'', ''aaaaaaaaaaeeeeeeeeiiiiiiiioooooooooouuuuuuuuccnn'')),
        ''[^a-z]+'', '' '', ''g'')), '' ''), '''') as y
  )
  select case
    when cardinality(x) = 0 or cardinality(y) = 0 then false
    when least(cardinality(x), cardinality(y)) >= 2 and (x <@ y or y <@ x) then true
    when cardinality(x) >= 2 and cardinality(y) >= 2 and x[1] = y[1]
         and x[2:cardinality(x)] && y[2:cardinality(y)] then true
    else false
  end
  from n
$function$
'),
(98, 'guest_ai_link_guest_identity', 'p_tenant_id uuid, p_canonical_id uuid, p_kind text, p_value text, p_guest_name text', 'CREATE OR REPLACE FUNCTION public.guest_ai_link_guest_identity(p_tenant_id uuid, p_canonical_id uuid, p_kind text, p_value text, p_guest_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  v_profile public.guest_ai_guest_profiles;
  v_other public.guest_ai_guest_profiles;
  v_ident public.guest_ai_guest_identities;
  v_value text;
begin
  if p_tenant_id is null or p_canonical_id is null or p_kind not in (''ota'', ''phone'') or p_value is null then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''arguments'');
  end if;
  v_value := case when p_kind = ''phone'' then public.guest_ai_normalize_phone(p_value) else lower(btrim(p_value)) end;
  if v_value is null
     or (p_kind = ''ota'' and v_value !~ ''^[a-z][a-z0-9_]{1,31}:[a-z0-9_-]{1,64}$'') then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''value'');
  end if;
  select * into v_profile from public.guest_ai_guest_profiles
   where canonical_id = p_canonical_id and tenant_id = p_tenant_id for update;
  if not found then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''profile'');
  end if;

  perform pg_advisory_xact_lock(hashtext(''guest_ai_identity''), hashtext(p_tenant_id::text || ''|'' || p_kind || ''|'' || v_value));
  select * into v_ident from public.guest_ai_guest_identities
   where tenant_id = p_tenant_id and kind = p_kind and value = v_value for update;

  if not found then
    insert into public.guest_ai_guest_identities (tenant_id, kind, value, canonical_id)
    values (p_tenant_id, p_kind, v_value, p_canonical_id);
    update public.guest_ai_guest_profiles
       set ota_account_ids = case when p_kind = ''ota'' then array(select distinct unnest(ota_account_ids || v_value)) else ota_account_ids end,
           phones = case when p_kind = ''phone'' then array(select distinct unnest(phones || v_value)) else phones end,
           updated_at = now()
     where canonical_id = p_canonical_id;
    return jsonb_build_object(''result'', ''linked'', ''canonical_id'', p_canonical_id);
  end if;

  if v_ident.status = ''conflict'' then
    return jsonb_build_object(''result'', ''conflict'');
  end if;
  if v_ident.canonical_id = p_canonical_id then
    return jsonb_build_object(''result'', ''already_linked'', ''canonical_id'', p_canonical_id);
  end if;
  if p_kind = ''ota'' then
    return jsonb_build_object(''result'', ''taken'', ''canonical_id'', v_ident.canonical_id);
  end if;

  select * into v_other from public.guest_ai_guest_profiles where canonical_id = v_ident.canonical_id;
  if public.guest_ai_guest_name_compatible(v_other.guest_name, coalesce(p_guest_name, v_profile.guest_name)) then
    return jsonb_build_object(''result'', ''matches_other_profile'', ''canonical_id'', v_ident.canonical_id);
  end if;
  -- número reciclado: ninguém passa a ser identificado por ele
  update public.guest_ai_guest_identities
     set status = ''conflict'', updated_at = now()
   where tenant_id = p_tenant_id and kind = p_kind and value = v_value;
  update public.guest_ai_guest_profiles
     set phones = array_remove(phones, v_value), updated_at = now()
   where canonical_id = v_ident.canonical_id;
  return jsonb_build_object(''result'', ''conflict'');
end
$function$
'),
(99, 'guest_ai_listing_ai_periods_track', '', 'CREATE OR REPLACE FUNCTION public.guest_ai_listing_ai_periods_track()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  v_now timestamptz := clock_timestamp();
begin
  if tg_op in (''UPDATE'', ''DELETE'') and old.airbnb_ai_enabled
     and (tg_op = ''DELETE'' or not new.airbnb_ai_enabled or new.property_id is distinct from old.property_id) then
    delete from public.guest_ai_listing_ai_periods p where p.listing_id = old.id and p.on_to is null and p.on_from >= v_now;
    update public.guest_ai_listing_ai_periods p set on_to = v_now where p.listing_id = old.id and p.on_to is null;
  end if;
  if tg_op in (''INSERT'', ''UPDATE'') and new.airbnb_ai_enabled
     and (tg_op = ''INSERT'' or not old.airbnb_ai_enabled or new.property_id is distinct from old.property_id) then
    insert into public.guest_ai_listing_ai_periods (listing_id, property_id, on_from, basis)
    values (new.id, new.property_id, v_now, ''recorded'')
    on conflict do nothing;
  end if;
  return null;
end
$function$
'),
(100, 'guest_ai_normalize_phone', 'p_phone text', E'CREATE OR REPLACE FUNCTION public.guest_ai_normalize_phone(p_phone text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
  select case
    when d ~ ''^[1-9][0-9]{7,14}$'' then ''+'' || d
    else null
  end
  from (select regexp_replace(regexp_replace(coalesce(p_phone, ''''), ''\\D'', '''', ''g''), ''^00'', '''') as d) s
$function$
'),
(101, 'guest_ai_ops_claim', 'p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_reservation_id uuid, p_suggestion_id uuid, p_action text, p_evidence_message_id uuid, p_proposed_date date, p_proposed_time text, p_madrugada boolean, p_card_before jsonb', 'CREATE OR REPLACE FUNCTION public.guest_ai_ops_claim(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_reservation_id uuid, p_suggestion_id uuid, p_action text, p_evidence_message_id uuid, p_proposed_date date, p_proposed_time text, p_madrugada boolean, p_card_before jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  v_id uuid;
begin
  if p_tenant_id is null or p_property_id is null or p_conversation_id is null or p_trigger_message_id is null
     or p_reservation_id is null or p_action is null or p_evidence_message_id is null then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''arguments'');
  end if;
  if not exists (select 1 from public.property_chat_conversations c join public.properties p on p.id = c.property_id
                 where c.id = p_conversation_id and c.property_id = p_property_id and p.owner_id = p_tenant_id) then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''scope'');
  end if;
  if not exists (select 1 from public.property_chat_messages m where m.id = p_trigger_message_id and m.conversation_id = p_conversation_id) then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''message'');
  end if;
  if not exists (
       select 1 from public.property_chat_messages m
        where m.id = p_evidence_message_id and m.conversation_id = p_conversation_id
          and coalesce(m.is_internal_note, false) = false
          and ((p_action <> ''late_checkout'' and m.role = ''user'')
               or (p_action = ''late_checkout'' and m.role = ''assistant'' and m.sender_type::text = ''human''))) then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''evidence'');
  end if;
  if not exists (select 1 from public.property_reservations r where r.id = p_reservation_id and r.property_id = p_property_id) then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''reservation'');
  end if;
  begin
    insert into public.guest_ai_ops_actions
      (tenant_id, property_id, conversation_id, trigger_message_id, reservation_id, suggestion_id, action, mode,
       outcome, code, evidence_message_id, proposed_date, proposed_time, madrugada, card_before)
    values
      (p_tenant_id, p_property_id, p_conversation_id, p_trigger_message_id, p_reservation_id, p_suggestion_id, p_action, ''live'',
       ''claimed'', null, p_evidence_message_id, p_proposed_date, nullif(p_proposed_time, ''''), coalesce(p_madrugada, false),
       coalesce(p_card_before, ''{}''::jsonb))
    on conflict do nothing
    returning id into v_id;
  exception when check_violation then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''values'');
  end;
  if v_id is null then return jsonb_build_object(''result'', ''exists''); end if;
  return jsonb_build_object(''result'', ''claimed'', ''id'', v_id);
end $function$
'),
(102, 'guest_ai_ops_finish', 'p_id uuid, p_outcome text, p_code text, p_card_after jsonb', 'CREATE OR REPLACE FUNCTION public.guest_ai_ops_finish(p_id uuid, p_outcome text, p_code text, p_card_after jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  v_id uuid;
begin
  if p_id is null or p_outcome is null or p_outcome not in (''applied'', ''refused'') then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''arguments'');
  end if;
  begin
    update public.guest_ai_ops_actions
       set outcome = p_outcome,
           code = case when p_outcome = ''refused'' then nullif(p_code, '''') else null end,
           card_after = case when p_card_after is null then null else p_card_after end,
           applied_at = case when p_outcome = ''applied'' then now() else null end
     where id = p_id and mode = ''live'' and outcome = ''claimed''
    returning id into v_id;
  exception when check_violation then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''values'');
  end;
  if v_id is null then return jsonb_build_object(''result'', ''invalid_state''); end if;
  return jsonb_build_object(''result'', ''finished'', ''id'', v_id);
end $function$
'),
(103, 'guest_ai_ops_record', 'p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_reservation_id uuid, p_suggestion_id uuid, p_action text, p_mode text, p_outcome text, p_code text, p_evidence_message_id uuid, p_proposed_date date, p_proposed_time text, p_madrugada boolean, p_card_before jsonb', 'CREATE OR REPLACE FUNCTION public.guest_ai_ops_record(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_reservation_id uuid, p_suggestion_id uuid, p_action text, p_mode text, p_outcome text, p_code text, p_evidence_message_id uuid, p_proposed_date date, p_proposed_time text, p_madrugada boolean, p_card_before jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  v_id uuid;
begin
  if p_tenant_id is null or p_property_id is null or p_conversation_id is null or p_trigger_message_id is null
     or p_action is null or p_mode is null or p_outcome is null then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''arguments'');
  end if;
  if p_mode not in (''shadow'', ''live'') then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''mode'');
  end if;
  -- ação aplicada só pelo par claim/finish (nunca registrada direto como `applied`)
  if p_mode = ''live'' and p_outcome <> ''refused'' then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''outcome'');
  end if;
  if not exists (select 1 from public.property_chat_conversations c join public.properties p on p.id = c.property_id
                 where c.id = p_conversation_id and c.property_id = p_property_id and p.owner_id = p_tenant_id) then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''scope'');
  end if;
  if not exists (select 1 from public.property_chat_messages m where m.id = p_trigger_message_id and m.conversation_id = p_conversation_id) then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''message'');
  end if;
  -- evidência: do hóspede; no late checkout, da equipe humana (nunca do hóspede, da IA ou nota interna)
  if p_evidence_message_id is not null and not exists (
       select 1 from public.property_chat_messages m
        where m.id = p_evidence_message_id and m.conversation_id = p_conversation_id
          and coalesce(m.is_internal_note, false) = false
          and ((p_action <> ''late_checkout'' and m.role = ''user'')
               or (p_action = ''late_checkout'' and m.role = ''assistant'' and m.sender_type::text = ''human''))) then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''evidence'');
  end if;
  if p_reservation_id is not null and not exists (
       select 1 from public.property_reservations r where r.id = p_reservation_id and r.property_id = p_property_id) then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''reservation'');
  end if;
  begin
    insert into public.guest_ai_ops_actions
      (tenant_id, property_id, conversation_id, trigger_message_id, reservation_id, suggestion_id, action, mode,
       outcome, code, evidence_message_id, proposed_date, proposed_time, madrugada, card_before)
    values
      (p_tenant_id, p_property_id, p_conversation_id, p_trigger_message_id, p_reservation_id, p_suggestion_id, p_action, p_mode,
       p_outcome, nullif(p_code, ''''), p_evidence_message_id, p_proposed_date, nullif(p_proposed_time, ''''), coalesce(p_madrugada, false),
       coalesce(p_card_before, ''{}''::jsonb))
    on conflict do nothing
    returning id into v_id;
  exception when check_violation then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''values'');
  end;
  if v_id is null then return jsonb_build_object(''result'', ''exists''); end if;
  return jsonb_build_object(''result'', ''recorded'', ''id'', v_id);
end $function$
'),
(104, 'guest_ai_pending_stay_memories', 'p_limit integer', 'CREATE OR REPLACE FUNCTION public.guest_ai_pending_stay_memories(p_limit integer)
 RETURNS TABLE(reservation_id uuid, property_id uuid, tenant_id uuid, checkout_date date, checkout_confirmed_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
#variable_conflict use_column
declare
  v_first date;
begin
  select (min(p.on_from) at time zone ''UTC'')::date into v_first from public.guest_ai_listing_ai_periods p;
  if v_first is null then
    return;
  end if;
  return query
  select q.rid, s.property_id, s.tenant_id, q.co_date, s.confirmed_at
    from (
      select r.id as rid, r.checkout_date::date as co_date, m.reservation_id is not null as retried, m.next_attempt_at as due_at
        from public.property_reservations r
        left join public.guest_ai_stay_memory_runs m on m.reservation_id = r.id
       where r.source = ''channex''
         and coalesce(r.status, '''') <> ''cancelled''
         and r.checkout_date::date >= v_first
         and exists (select 1 from public.guest_arrival_status g
                      where g.reservation_id = r.id and g.kind = ''checkout'' and coalesce(g.status, '''') <> ''no_show''
                        and (g.status = ''done'' or g.done_at is not null or g.concluded_at is not null))
         and (m.reservation_id is null
              or (m.status = ''waiting'' and m.next_attempt_at <= now())
              or (m.status = ''processing'' and m.lease_expires_at <= now()))
    ) q
    cross join lateral public.guest_ai_stay_memory_scope(q.rid) s
   where s.in_scope
   order by q.co_date, q.retried, coalesce(q.due_at, s.confirmed_at), q.rid
   limit greatest(1, least(coalesce(p_limit, 200), 200));
end
$function$
'),
(105, 'guest_ai_property_ai_on', 'p_property_id uuid', 'CREATE OR REPLACE FUNCTION public.guest_ai_property_ai_on(p_property_id uuid)
 RETURNS tstzmultirange
 LANGUAGE sql
 STABLE
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
  with l as (
    select tstzmultirange(tstzrange(x.created_at, null, ''[)'')) as life,
           coalesce((select range_agg(tstzrange(p.on_from, p.on_to, ''[)''))
                       from public.guest_ai_listing_ai_periods p where p.listing_id = x.id), ''{}''::tstzmultirange) as on_mr
      from public.property_listing_raw_data x
     where x.property_id = p_property_id)
  select coalesce(range_agg(l.on_mr), ''{}''::tstzmultirange) - coalesce(range_agg(l.life - l.on_mr), ''{}''::tstzmultirange)
    from l
$function$
'),
(106, 'guest_ai_purge_turns', '', 'CREATE OR REPLACE FUNCTION public.guest_ai_purge_turns()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare n integer;
begin
  delete from public.guest_ai_turns where expires_at <= now();
  get diagnostics n = row_count;
  return jsonb_build_object(''result'', ''purged'', ''deleted'', n);
end $function$
'),
(107, 'guest_ai_record_stay_summary', 'p_reservation_id uuid, p_token uuid, p_summary jsonb, p_behavioral_notes jsonb, p_internal_assessment jsonb, p_call_sent boolean', 'CREATE OR REPLACE FUNCTION public.guest_ai_record_stay_summary(p_reservation_id uuid, p_token uuid, p_summary jsonb, p_behavioral_notes jsonb, p_internal_assessment jsonb, p_call_sent boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  v public.guest_ai_stay_memory_runs;
  g public.guest_ai_guest_profiles;
  v_checkout date;
  v_stays jsonb;
  v_result text := ''recorded'';
  v_now timestamptz;
begin
  if p_reservation_id is null or p_token is null or p_call_sent is null
     or jsonb_typeof(p_summary) is distinct from ''object''
     or jsonb_typeof(p_behavioral_notes) is distinct from ''array'' or jsonb_array_length(p_behavioral_notes) > 20
     or jsonb_typeof(p_internal_assessment) is distinct from ''object'' then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''arguments'');
  end if;
  select * into v from public.guest_ai_stay_memory_runs
   where reservation_id = p_reservation_id and status = ''processing'' and lease_token = p_token for update;
  if not found or v.lease_expires_at <= clock_timestamp() then
    return jsonb_build_object(''result'', ''lease_lost'');
  end if;
  if v.canonical_id is null then
    return jsonb_build_object(''result'', ''not_bound'');
  end if;
  if not public.guest_ai_stay_memory_titular_matches(p_reservation_id, v.tenant_id, v.canonical_id) then
    return jsonb_build_object(''result'', ''titular_mismatch'');
  end if;
  select r.checkout_date::date into v_checkout from public.property_reservations r where r.id = p_reservation_id;
  select * into g from public.guest_ai_guest_profiles
   where canonical_id = v.canonical_id and tenant_id = v.tenant_id for update;
  if not found or v_checkout is null then
    return jsonb_build_object(''result'', ''titular_mismatch'');
  end if;
  -- a espera pela trava do perfil pode ter consumido o prazo: confere de novo, já com as duas linhas travadas
  v_now := clock_timestamp();
  if v.lease_expires_at <= v_now then
    return jsonb_build_object(''result'', ''lease_lost'');
  end if;
  if exists (select 1 from jsonb_array_elements(g.stay_summaries) e where e ->> ''reservation_id'' = p_reservation_id::text) then
    v_result := ''exists'';
  else
    v_stays := g.stay_summaries || jsonb_build_array(
      p_summary || jsonb_build_object(''reservation_id'', p_reservation_id, ''checkout_date'', v_checkout, ''recorded_at'', v_now));
    if jsonb_array_length(v_stays) > 100 then
      v_stays := (select jsonb_agg(e order by ord) from jsonb_array_elements(v_stays) with ordinality t(e, ord)
                   where ord > jsonb_array_length(v_stays) - 100);
    end if;
    update public.guest_ai_guest_profiles
       set stay_summaries = v_stays,
           behavioral_notes = p_behavioral_notes,
           internal_assessment = p_internal_assessment,
           stay_count = g.stay_count + 1,
           last_stay_checkout = greatest(coalesce(g.last_stay_checkout, v_checkout), v_checkout),
           updated_at = v_now
     where canonical_id = v.canonical_id and tenant_id = v.tenant_id;
  end if;
  update public.guest_ai_stay_memory_runs
     set status = ''done'', reason = v_result, next_attempt_at = null, lease_token = null, lease_expires_at = null,
         updated_at = v_now
   where reservation_id = p_reservation_id;
  update public.guest_ai_stay_memory_attempts
     set finished_at = v_now, outcome = ''done'', reason = v_result, call_sent = p_call_sent
   where lease_token = p_token;
  return jsonb_build_object(''result'', v_result);
end
$function$
'),
(108, 'guest_ai_record_trace', 'p_trace jsonb', 'CREATE OR REPLACE FUNCTION public.guest_ai_record_trace(p_trace jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
begin
  if p_trace is null or jsonb_typeof(p_trace) <> ''object'' then return; end if;
  insert into public.guest_ai_generation_traces
    (suggestion_id, autonomous, total_ms, attempts, retry_reason, final_kind, final_code, failed_stage, remaining_ms, tool_rounds, blocked_reply, blocked_detail)
  values (
    (p_trace->>''suggestion_id'')::uuid,
    coalesce((p_trace->>''autonomous'')::boolean, false),
    (p_trace->>''total_ms'')::integer,
    (p_trace->>''attempts'')::smallint,
    nullif(p_trace->>''retry_reason'', ''''),
    nullif(p_trace->>''final_kind'', ''''),
    nullif(p_trace->>''final_code'', ''''),
    nullif(p_trace->>''failed_stage'', ''''),
    (p_trace->>''remaining_ms'')::integer,
    (p_trace->>''tool_rounds'')::smallint,
    left(nullif(p_trace->>''blocked_reply'', ''''), 2000),
    left(nullif(p_trace->>''blocked_detail'', ''''), 500)
  );
end $function$
'),
(109, 'guest_ai_regional_record_use', 'p_ids uuid[], p_conversation_id uuid', 'CREATE OR REPLACE FUNCTION public.guest_ai_regional_record_use(p_ids uuid[], p_conversation_id uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
  update public.guest_ai_regional_situations
     set used_conversation_ids = array_append(used_conversation_ids, p_conversation_id),
         updated_at = now()
   where id = any(p_ids)
     and status = ''active''
     and not (p_conversation_id = any(used_conversation_ids));
$function$
'),
(110, 'guest_ai_release_unsent_turn', 'p_conversation_id uuid, p_trigger_message_id uuid, p_before timestamp with time zone', 'CREATE OR REPLACE FUNCTION public.guest_ai_release_unsent_turn(p_conversation_id uuid, p_trigger_message_id uuid, p_before timestamp with time zone)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare n integer;
begin
  if p_conversation_id is null or p_trigger_message_id is null or p_before is null then return 0; end if;
  delete from public.guest_ai_turns s
   where s.conversation_id = p_conversation_id and s.trigger_message_id = p_trigger_message_id
     and s.created_at < p_before and s.state in (''available'', ''superseded'', ''no_suggestion'', ''generation_failed'');
  get diagnostics n = row_count;
  return n;
end $function$
'),
(111, 'guest_ai_resolve_guest_profile', 'p_tenant_id uuid, p_ota_account_id text, p_phones text[]', 'CREATE OR REPLACE FUNCTION public.guest_ai_resolve_guest_profile(p_tenant_id uuid, p_ota_account_id text, p_phones text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  v_id uuid;
  v_ids uuid[];
  v_phones text[];
begin
  if p_tenant_id is null then
    return jsonb_build_object(''result'', ''invalid'');
  end if;
  if p_ota_account_id is not null then
    select canonical_id into v_id from public.guest_ai_guest_identities
     where tenant_id = p_tenant_id and kind = ''ota'' and value = lower(btrim(p_ota_account_id)) and status = ''active'';
    if found then
      return jsonb_build_object(''result'', ''found'', ''canonical_id'', v_id, ''via'', ''ota'');
    end if;
  end if;
  select array_agg(distinct x) into v_phones
    from (select public.guest_ai_normalize_phone(p) as x from unnest(coalesce(p_phones, ''{}''::text[])) p) s
   where x is not null;
  if v_phones is null then
    return jsonb_build_object(''result'', ''not_found'');
  end if;
  if exists (select 1 from public.guest_ai_guest_identities
              where tenant_id = p_tenant_id and kind = ''phone'' and value = any (v_phones) and status = ''conflict'') then
    return jsonb_build_object(''result'', ''conflict'');
  end if;
  select array_agg(distinct canonical_id) into v_ids from public.guest_ai_guest_identities
   where tenant_id = p_tenant_id and kind = ''phone'' and value = any (v_phones) and status = ''active'';
  if v_ids is null then
    return jsonb_build_object(''result'', ''not_found'');
  end if;
  if cardinality(v_ids) > 1 then
    return jsonb_build_object(''result'', ''conflict'');
  end if;
  return jsonb_build_object(''result'', ''found'', ''canonical_id'', v_ids[1], ''via'', ''phone'');
end
$function$
'),
(112, 'guest_ai_stay_memory_backlog', '', 'CREATE OR REPLACE FUNCTION public.guest_ai_stay_memory_backlog()
 RETURNS TABLE(reservation_id uuid, tenant_id uuid, status text, reason text, attempts integer, deferrals integer, cycles integer, next_attempt_at timestamp with time zone, first_cycle_at timestamp with time zone, alert text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
  select m.reservation_id, m.tenant_id, m.status, m.reason, m.attempts, m.deferrals, m.cycles, m.next_attempt_at,
         (select min(a.started_at) from public.guest_ai_stay_memory_attempts a where a.reservation_id = m.reservation_id),
         case when m.attempts >= 3 then ''falhas_repetidas''
              when m.deferrals >= 24 then ''adiada_repetidamente''
              when m.status = ''processing'' and m.lease_expires_at <= now() then ''posse_abandonada'' end
    from public.guest_ai_stay_memory_runs m
   where m.status in (''waiting'', ''processing'')
$function$
'),
(113, 'guest_ai_stay_memory_bind_titular', 'p_reservation_id uuid, p_token uuid', 'CREATE OR REPLACE FUNCTION public.guest_ai_stay_memory_bind_titular(p_reservation_id uuid, p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  v public.guest_ai_stay_memory_runs;
  t record;
  v_res jsonb;
  v_id uuid;
begin
  if p_reservation_id is null or p_token is null then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''arguments'');
  end if;
  select * into v from public.guest_ai_stay_memory_runs
   where reservation_id = p_reservation_id and status = ''processing'' and lease_token = p_token for update;
  if not found or v.lease_expires_at <= clock_timestamp() then
    return jsonb_build_object(''result'', ''lease_lost'');
  end if;
  select * into t from public.guest_ai_stay_memory_titular(p_reservation_id);
  if not found or t.tenant_id is distinct from v.tenant_id or (t.ota is null and cardinality(t.phones) = 0) then
    return jsonb_build_object(''result'', ''no_anchor'', ''reason'', ''no_anchor'');
  end if;
  v_res := public.guest_ai_upsert_titular_profile(t.tenant_id, t.ota, t.phones, t.guest_name);
  if v_res ->> ''result'' is distinct from ''ok'' then
    return jsonb_build_object(''result'', ''no_anchor'', ''reason'', coalesce(v_res ->> ''reason'', ''unresolved''));
  end if;
  v_id := (v_res ->> ''canonical_id'')::uuid;
  if not public.guest_ai_stay_memory_titular_matches(p_reservation_id, v.tenant_id, v_id) then
    -- telefone reciclado: o perfil recém-criado ficou sem nenhuma identidade ⇒ não sobra perfil órfão
    delete from public.guest_ai_guest_profiles g
     where g.canonical_id = v_id and g.tenant_id = v.tenant_id and g.stay_count = 0
       and (v_res ->> ''created'')::boolean
       and not exists (select 1 from public.guest_ai_guest_identities i where i.canonical_id = v_id);
    return jsonb_build_object(''result'', ''no_anchor'', ''reason'', ''conflict'');
  end if;
  update public.guest_ai_stay_memory_runs set canonical_id = v_id, updated_at = clock_timestamp()
   where reservation_id = p_reservation_id;
  return jsonb_build_object(''result'', ''bound'', ''created'', (v_res ->> ''created'')::boolean);
end
$function$
'),
(114, 'guest_ai_stay_memory_profile', 'p_reservation_id uuid, p_token uuid', 'CREATE OR REPLACE FUNCTION public.guest_ai_stay_memory_profile(p_reservation_id uuid, p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  v public.guest_ai_stay_memory_runs;
  g public.guest_ai_guest_profiles;
begin
  if p_reservation_id is null or p_token is null then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''arguments'');
  end if;
  select * into v from public.guest_ai_stay_memory_runs
   where reservation_id = p_reservation_id and status = ''processing'' and lease_token = p_token for update;
  if not found or v.lease_expires_at <= clock_timestamp() then
    return jsonb_build_object(''result'', ''lease_lost'');
  end if;
  if v.canonical_id is null then
    return jsonb_build_object(''result'', ''not_bound'');
  end if;
  if not public.guest_ai_stay_memory_titular_matches(p_reservation_id, v.tenant_id, v.canonical_id) then
    return jsonb_build_object(''result'', ''titular_mismatch'');
  end if;
  select * into g from public.guest_ai_guest_profiles where canonical_id = v.canonical_id and tenant_id = v.tenant_id;
  if not found then
    return jsonb_build_object(''result'', ''titular_mismatch'');
  end if;
  return jsonb_build_object(''result'', ''ok'', ''behavioral_notes'', g.behavioral_notes,
    ''internal_assessment'', g.internal_assessment, ''stay_summaries'', g.stay_summaries);
end
$function$
'),
(115, 'guest_ai_stay_memory_scope', 'p_reservation_id uuid', 'CREATE OR REPLACE FUNCTION public.guest_ai_stay_memory_scope(p_reservation_id uuid)
 RETURNS TABLE(in_scope boolean, reason text, tenant_id uuid, property_id uuid, confirmed_at timestamp with time zone, ai_on tstzmultirange)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
#variable_conflict use_column
declare
  r record;
  v_conf timestamptz;
  v_on tstzmultirange;
  v_why text;
begin
  select x.property_id as pid, x.source, x.status, x.checkin_date, x.checkout_date, p.owner_id
    into r
    from public.property_reservations x
    join public.properties p on p.id = x.property_id
   where x.id = p_reservation_id;
  if not found or r.owner_id is null then
    return query select false, ''reservation''::text, null::uuid, null::uuid, null::timestamptz, null::tstzmultirange;
    return;
  end if;
  select max(coalesce(g.concluded_at, g.done_at, g.updated_at)) into v_conf
    from public.guest_arrival_status g
   where g.reservation_id = p_reservation_id and g.kind = ''checkout'' and coalesce(g.status, '''') <> ''no_show''
     and (g.status = ''done'' or g.done_at is not null or g.concluded_at is not null);
  v_on := public.guest_ai_property_ai_on(r.pid);
  v_why := case
    when r.source is distinct from ''channex'' then ''source''
    when coalesce(r.status, '''') = ''cancelled'' then ''cancelled''
    when v_conf is null then ''checkout_not_confirmed''
    when r.checkin_date is null or r.checkout_date is null or r.checkout_date::date <= r.checkin_date::date then ''dates''
    when not (v_on @> now()) then ''ai_off''
    when isempty(v_on * tstzmultirange(tstzrange((r.checkin_date::date)::timestamp at time zone ''UTC'',
                                                 (r.checkout_date::date)::timestamp at time zone ''UTC'', ''[)''))) then ''ai_was_off''
  end;
  return query select v_why is null, v_why, r.owner_id, r.pid, v_conf, v_on;
end
$function$
'),
(116, 'guest_ai_stay_memory_titular', 'p_reservation_id uuid', 'CREATE OR REPLACE FUNCTION public.guest_ai_stay_memory_titular(p_reservation_id uuid)
 RETURNS TABLE(tenant_id uuid, property_id uuid, ota text, phones text[], guest_name text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
#variable_conflict use_column
declare
  r record;
  v_ota text;
  v_raw jsonb;
  v_msg jsonb;
  v_gid jsonb;
  v_s text;
  v_phones text[];
  v_name text;
begin
  select x.property_id as pid, x.source, x.external_uid, x.guest_contacts, x.guest_hint, p.owner_id
    into r
    from public.property_reservations x
    join public.properties p on p.id = x.property_id
   where x.id = p_reservation_id;
  if not found or r.owner_id is null or r.source is distinct from ''channex'' then
    return;
  end if;
  v_ota := nullif(lower(btrim(coalesce(r.guest_contacts ->> ''ota_guest_id'', ''''))), '''');
  if v_ota is not null and v_ota !~ ''^[a-z][a-z0-9_]{1,31}:[a-z0-9_-]{1,64}$'' then
    v_ota := null;
  end if;
  if v_ota is null and r.external_uid is not null then
    -- o registro bruto existe em dois formatos: `{ attributes: {...} }` (API) e plano (revisão do webhook);
    -- entre as revisões, vale a primeira que ainda traz o identificador (as mais novas chegam mascaradas)
    select coalesce(b.payload -> ''attributes'', b.payload) into v_raw
      from public.channex_raw_records b
     where b.entity_type = ''booking'' and b.channex_id = r.external_uid::text
       and coalesce(b.payload -> ''attributes'', b.payload) ->> ''raw_message'' ~ ''"guest_id"''
     limit 1;
    if v_raw is null then
      select coalesce(b.payload -> ''attributes'', b.payload) into v_raw
        from public.channex_raw_records b
       where b.entity_type = ''booking_revision''
         and coalesce(b.payload -> ''attributes'', b.payload) ->> ''booking_id'' = r.external_uid::text
         and coalesce(b.payload -> ''attributes'', b.payload) ->> ''raw_message'' ~ ''"guest_id"''
       order by b.channex_id
       limit 1;
    end if;
    if v_raw is not null and jsonb_typeof(v_raw -> ''ota_name'') = ''string'' and (v_raw ->> ''ota_name'') ~* ''airbnb'' then
      v_msg := case jsonb_typeof(v_raw -> ''raw_message'')
                 when ''object'' then v_raw -> ''raw_message''
                 when ''string'' then public.guest_ai_try_jsonb(v_raw ->> ''raw_message'')
               end;
      v_gid := v_msg -> ''reservation'' -> ''guest_id'';
      v_s := case jsonb_typeof(v_gid)
               when ''string'' then btrim(v_gid #>> ''{}'')
               when ''number'' then
                 case when (v_gid #>> ''{}'')::numeric = trunc((v_gid #>> ''{}'')::numeric)
                       and abs((v_gid #>> ''{}'')::numeric) <= 9007199254740991
                      then trunc((v_gid #>> ''{}'')::numeric)::text end
             end;
      if v_s ~ ''^[A-Za-z0-9_-]{1,64}$'' then
        v_ota := ''airbnb:'' || lower(v_s);
      end if;
    end if;
  end if;
  select coalesce(array_agg(distinct s.n), ''{}'') into v_phones
    from (select public.guest_ai_normalize_phone(e #>> ''{}'') as n
            from jsonb_array_elements(case when jsonb_typeof(r.guest_contacts -> ''phones'') = ''array''
                                           then r.guest_contacts -> ''phones'' else ''[]''::jsonb end) e
           where jsonb_typeof(e) = ''string'') s
   where s.n is not null;
  v_name := nullif(btrim(coalesce(
              case when jsonb_typeof(r.guest_contacts -> ''names'' -> 0) = ''string'' then r.guest_contacts -> ''names'' ->> 0 end,
              r.guest_hint, '''')), '''');
  return query select r.owner_id, r.pid, v_ota, v_phones, v_name;
end
$function$
'),
(117, 'guest_ai_stay_memory_titular_matches', 'p_reservation_id uuid, p_tenant_id uuid, p_canonical_id uuid', 'CREATE OR REPLACE FUNCTION public.guest_ai_stay_memory_titular_matches(p_reservation_id uuid, p_tenant_id uuid, p_canonical_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  t record;
  v_res jsonb;
begin
  if p_reservation_id is null or p_tenant_id is null or p_canonical_id is null then
    return false;
  end if;
  select * into t from public.guest_ai_stay_memory_titular(p_reservation_id);
  if not found or t.tenant_id is distinct from p_tenant_id or (t.ota is null and cardinality(t.phones) = 0) then
    return false;
  end if;
  v_res := public.guest_ai_resolve_guest_profile(t.tenant_id, t.ota, t.phones);
  if v_res ->> ''result'' is distinct from ''found'' or (v_res ->> ''canonical_id'')::uuid is distinct from p_canonical_id then
    return false;
  end if;
  if v_res ->> ''via'' = ''phone'' then
    return exists (select 1 from public.guest_ai_guest_profiles g
                    where g.canonical_id = p_canonical_id and g.tenant_id = p_tenant_id
                      and public.guest_ai_guest_name_compatible(g.guest_name, t.guest_name));
  end if;
  return true;
end
$function$
'),
(118, 'guest_ai_store_turn', 'p_suggestion_id uuid, p_attempt integer, p_state text, p_text text, p_internal_question text, p_intents text[], p_strategy text, p_handoff_needed boolean, p_handoff_urgency text, p_outcome_kind text, p_outcome_code text, p_warnings text[], p_context_stay_phase text, p_context_reservation_linked boolean, p_context_history_messages integer, p_context_dossier_entries integer, p_context_credential_policy text, p_context_sender_identity text, p_context_human_in_command boolean, p_model_id text, p_input_tokens integer, p_output_tokens integer, p_cost_usd numeric, p_latency_ms integer, p_gateway_error text', 'CREATE OR REPLACE FUNCTION public.guest_ai_store_turn(p_suggestion_id uuid, p_attempt integer, p_state text, p_text text, p_internal_question text, p_intents text[], p_strategy text, p_handoff_needed boolean, p_handoff_urgency text, p_outcome_kind text, p_outcome_code text, p_warnings text[], p_context_stay_phase text, p_context_reservation_linked boolean, p_context_history_messages integer, p_context_dossier_entries integer, p_context_credential_policy text, p_context_sender_identity text, p_context_human_in_command boolean, p_model_id text, p_input_tokens integer, p_output_tokens integer, p_cost_usd numeric, p_latency_ms integer, p_gateway_error text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  r public.guest_ai_turns;
begin
  if p_state is null or p_state not in (''available'', ''no_suggestion'', ''generation_failed'') then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''state'');
  end if;
  if p_state = ''available'' and (p_text is null or length(p_text) < 1 or length(p_text) > 4000) then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''text'');
  end if;
  select * into r from public.guest_ai_turns where id = p_suggestion_id for update;
  if not found then return jsonb_build_object(''result'', ''missing''); end if;
  if r.state <> ''generating'' or r.generation_attempts <> coalesce(p_attempt, -1) then
    return public.guest_ai_turn_summary(r) || jsonb_build_object(''result'', ''stale'');
  end if;
  update public.guest_ai_turns set
    updated_at = now(), state = p_state,
    suggested_text = case when p_state = ''available'' then p_text else null end,
    internal_question = p_internal_question,
    intents = coalesce(p_intents, ''{}''),
    strategy = p_strategy,
    handoff_needed = coalesce(p_handoff_needed, false),
    handoff_urgency = p_handoff_urgency,
    outcome_kind = p_outcome_kind,
    outcome_code = p_outcome_code,
    warnings = coalesce(p_warnings, ''{}''),
    context_stay_phase = p_context_stay_phase,
    context_reservation_linked = p_context_reservation_linked,
    context_history_messages = p_context_history_messages,
    context_dossier_entries = p_context_dossier_entries,
    context_credential_policy = p_context_credential_policy,
    context_sender_identity = p_context_sender_identity,
    context_human_in_command = p_context_human_in_command,
    model_id = p_model_id,
    gateway_input_tokens = p_input_tokens,
    gateway_output_tokens = p_output_tokens,
    gateway_cost_usd = coalesce(p_cost_usd, 0),
    gateway_latency_ms = p_latency_ms,
    gateway_error = p_gateway_error,
    generation_finished_at = now()
  where id = r.id returning * into r;
  return public.guest_ai_turn_summary(r) || jsonb_build_object(''result'', ''stored'');
end $function$
'),
(119, 'guest_ai_try_jsonb', 'p text', E'CREATE OR REPLACE FUNCTION public.guest_ai_try_jsonb(p text)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
begin
  if p is null or p !~ ''^\\s*\\{'' then
    return null;
  end if;
  return p::jsonb;
exception when others then
  return null;
end
$function$
'),
(120, 'guest_ai_turn_state', 'p_suggestion_id uuid', 'CREATE OR REPLACE FUNCTION public.guest_ai_turn_state(p_suggestion_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
  select coalesce(
    (select jsonb_build_object(''state'', s.state, ''generation_attempts'', s.generation_attempts) from public.guest_ai_turns s where s.id = p_suggestion_id),
    jsonb_build_object(''state'', ''missing'', ''generation_attempts'', 0));
$function$
'),
(121, 'guest_ai_turn_summary', 'r guest_ai_turns', 'CREATE OR REPLACE FUNCTION public.guest_ai_turn_summary(r guest_ai_turns)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
  select jsonb_build_object(
    ''suggestion_id'', r.id, ''state'', r.state, ''conversation_id'', r.conversation_id, ''property_id'', r.property_id,
    ''tenant_id'', r.tenant_id, ''surface'', r.surface, ''trigger_message_id'', r.trigger_message_id,
    ''text'', r.suggested_text, ''generation_attempts'', r.generation_attempts);
$function$
'),
(122, 'guest_ai_upsert_titular_profile', 'p_tenant_id uuid, p_ota_account_id text, p_phones text[], p_guest_name text', 'CREATE OR REPLACE FUNCTION public.guest_ai_upsert_titular_profile(p_tenant_id uuid, p_ota_account_id text, p_phones text[], p_guest_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''pg_catalog'', ''pg_temp''
AS $function$
declare
  v_ota text := nullif(lower(btrim(coalesce(p_ota_account_id, ''''))), '''');
  v_phones text[];
  v_res jsonb;
  v_id uuid;
  v_created boolean := false;
  v_name text := nullif(btrim(coalesce(p_guest_name, '''')), '''');
  p text;
begin
  if p_tenant_id is null then
    return jsonb_build_object(''result'', ''invalid'', ''reason'', ''arguments'');
  end if;
  if v_ota is not null and v_ota !~ ''^[a-z][a-z0-9_]{1,31}:[a-z0-9_-]{1,64}$'' then
    v_ota := null;
  end if;
  select coalesce(array_agg(distinct x), ''{}'') into v_phones
    from (select public.guest_ai_normalize_phone(ph) as x from unnest(coalesce(p_phones, ''{}''::text[])) ph) s
   where x is not null;
  if v_ota is null and cardinality(v_phones) = 0 then
    return jsonb_build_object(''result'', ''skipped'', ''reason'', ''no_anchor'');
  end if;
  perform pg_advisory_xact_lock(hashtext(''guest_ai_titular''), hashtext(p_tenant_id::text));

  v_res := public.guest_ai_resolve_guest_profile(p_tenant_id, v_ota, v_phones);
  if v_res ->> ''result'' = ''found'' then
    v_id := (v_res ->> ''canonical_id'')::uuid;
    if v_res ->> ''via'' = ''phone'' and not exists (
      select 1 from public.guest_ai_guest_profiles g
       where g.canonical_id = v_id and public.guest_ai_guest_name_compatible(g.guest_name, v_name)) then
      v_id := null; -- telefone de outra pessoa (nome incompatível): não reaproveita o perfil
    end if;
  elsif v_res ->> ''result'' = ''conflict'' and v_ota is null then
    return jsonb_build_object(''result'', ''skipped'', ''reason'', ''conflict'');
  end if;

  if v_id is null then
    insert into public.guest_ai_guest_profiles (tenant_id, guest_name) values (p_tenant_id, left(v_name, 200))
    returning canonical_id into v_id;
    v_created := true;
  else
    update public.guest_ai_guest_profiles
       set guest_name = coalesce(guest_name, left(v_name, 200)), updated_at = now()
     where canonical_id = v_id;
  end if;

  if v_ota is not null then
    perform public.guest_ai_link_guest_identity(p_tenant_id, v_id, ''ota'', v_ota, v_name);
  end if;
  foreach p in array v_phones loop
    perform public.guest_ai_link_guest_identity(p_tenant_id, v_id, ''phone'', p, v_name);
  end loop;
  return jsonb_build_object(''result'', ''ok'', ''canonical_id'', v_id, ''created'', v_created);
end
$function$
'),
(123, 'guide_live_ping', '', 'CREATE OR REPLACE FUNCTION public.guide_live_ping()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public'', ''realtime''
AS $function$
DECLARE
  rec jsonb;
  pid uuid;
  slug_v text;
BEGIN
  BEGIN
    rec := CASE WHEN TG_OP = ''DELETE'' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
    IF TG_TABLE_NAME = ''property_chat_messages'' THEN
      SELECT c.property_id INTO pid FROM public.property_chat_conversations c
       WHERE c.id = NULLIF(rec->>''conversation_id'', '''')::uuid;
    ELSIF TG_TABLE_NAME = ''properties'' THEN
      pid := NULLIF(rec->>''id'', '''')::uuid;
    ELSE
      pid := NULLIF(rec->>''property_id'', '''')::uuid;
    END IF;
    IF pid IS NULL THEN RETURN NULL; END IF;
    SELECT p.slug INTO slug_v FROM public.properties p WHERE p.id = pid;
    IF slug_v IS NULL OR slug_v = '''' THEN RETURN NULL; END IF;
    PERFORM realtime.send(
      jsonb_build_object(''k'', TG_ARGV[0]),
      ''ping'',
      ''guide:'' || slug_v,
      false
    );
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NULL;
END $function$
'),
(124, 'handle_new_user', '', 'CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
begin
  insert into public.profiles (id, full_name, avatar_url)
  values (new.id, new.raw_user_meta_data->>''full_name'', new.raw_user_meta_data->>''avatar_url'')
  on conflict (id) do nothing;
  insert into public.user_roles (user_id, role) values (new.id, ''host'') on conflict do nothing;
  return new;
end; $function$
'),
(125, 'has_active_subscription', 'user_uuid uuid, check_env text', 'CREATE OR REPLACE FUNCTION public.has_active_subscription(user_uuid uuid, check_env text DEFAULT ''live''::text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
  select public._may_inspect_user(user_uuid) and exists (
    select 1 from public.subscriptions
    where user_id = user_uuid and environment = check_env
      and ((status in (''active'',''trialing'') and (current_period_end is null or current_period_end > now()))
        or (status = ''canceled'' and current_period_end > now()))
  );
$function$
'),
(126, 'has_member_permission', '_user_id uuid, _owner_id uuid, _permission member_permission', 'CREATE OR REPLACE FUNCTION public.has_member_permission(_user_id uuid, _owner_id uuid, _permission member_permission)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
DECLARE
  v_row public.account_member_permissions%ROWTYPE;
BEGIN
  IF _user_id IS NULL OR _owner_id IS NULL THEN RETURN false; END IF;
  IF NOT (public._may_inspect_user(_user_id) OR _owner_id = auth.uid()) THEN RETURN false; END IF;
  IF _user_id = _owner_id THEN RETURN true; END IF;
  IF NOT public.is_account_member(_user_id, _owner_id) THEN RETURN false; END IF;
  SELECT * INTO v_row FROM public.account_member_permissions
    WHERE owner_id = _owner_id AND member_user_id = _user_id AND permission = _permission;
  IF FOUND THEN RETURN COALESCE(v_row.granted, false); END IF;
  RETURN false;
END;
$function$
'),
(127, 'has_role', '_user_id uuid, _role app_role', 'CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
  select case
    when auth.uid() is null then exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
    when _user_id = auth.uid()
      or exists (select 1 from public.user_roles where user_id = auth.uid() and role = ''admin''::public.app_role)
      then exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
    else false
  end
$function$
'),
(128, 'hmac', 'bytea, bytea, text', 'CREATE OR REPLACE FUNCTION public.hmac(bytea, bytea, text)
 RETURNS bytea
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pg_hmac$function$
'),
(129, 'hmac', 'text, text, text', 'CREATE OR REPLACE FUNCTION public.hmac(text, text, text)
 RETURNS bytea
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pg_hmac$function$
'),
(130, 'internal_set_checkin_credentials_release', '_arrival_status_id uuid, _actor uuid, _release boolean', 'CREATE OR REPLACE FUNCTION public.internal_set_checkin_credentials_release(_arrival_status_id uuid, _actor uuid, _release boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
BEGIN
  IF _actor IS NULL OR _release IS NULL THEN RAISE EXCEPTION ''internal_actor_required'' USING ERRCODE = ''22004''; END IF;
  PERFORM set_config(''conciergeia.internal_actor'', _actor::text, true);
  UPDATE public.guest_arrival_status
     SET credentials_released_at = CASE WHEN _release THEN now() ELSE NULL END,
         credentials_released_by = CASE WHEN _release THEN _actor ELSE NULL END
   WHERE id = _arrival_status_id;
  IF NOT FOUND THEN RAISE EXCEPTION ''arrival_status_not_found'' USING ERRCODE = ''P0002''; END IF;
  PERFORM set_config(''conciergeia.internal_actor'', '''', true);
END;
$function$
'),
(131, 'internal_set_late_checkout', '_arrival_status_id uuid, _actor uuid, _time text', 'CREATE OR REPLACE FUNCTION public.internal_set_late_checkout(_arrival_status_id uuid, _actor uuid, _time text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION ''internal_actor_required'' USING ERRCODE = ''22004''; END IF;
  PERFORM set_config(''conciergeia.internal_actor'', _actor::text, true);
  UPDATE public.guest_arrival_status SET late_checkout_time = _time WHERE id = _arrival_status_id;
  IF NOT FOUND THEN RAISE EXCEPTION ''arrival_status_not_found'' USING ERRCODE = ''P0002''; END IF;
  PERFORM set_config(''conciergeia.internal_actor'', '''', true);
END;
$function$
'),
(132, 'is_account_member', '_user_id uuid, _owner_id uuid', 'CREATE OR REPLACE FUNCTION public.is_account_member(_user_id uuid, _owner_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
  SELECT (public._may_inspect_user(_user_id) OR auth.uid() = _owner_id) AND EXISTS (
    SELECT 1 FROM public.account_members
    WHERE member_user_id = _user_id AND owner_id = _owner_id AND status = ''active''
  );
$function$
'),
(133, 'kick_billing_snapshot', '', 'CREATE OR REPLACE FUNCTION public.kick_billing_snapshot()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
begin
  perform net.http_post(
    url := ''https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/billing-snapshot'',
    headers := jsonb_build_object(
      ''Content-Type'', ''application/json'',
      ''x-cron-secret'', (select decrypted_secret from vault.decrypted_secrets where name = ''cron_secret'')
    ),
    body := ''{}''::jsonb
  );
exception when others then
  null;
end;
$function$
'),
(134, 'kick_billing_sync', '', 'CREATE OR REPLACE FUNCTION public.kick_billing_sync()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
begin
  if current_setting(''billing.kicked'', true) = ''1'' then
    return;
  end if;
  perform set_config(''billing.kicked'', ''1'', true);
  begin
    perform net.http_post(
      url := ''https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/billing-sync'',
      headers := jsonb_build_object(
        ''Content-Type'', ''application/json'',
        ''x-cron-secret'', (select decrypted_secret from vault.decrypted_secrets where name = ''cron_secret'')
      ),
      body := ''{}''::jsonb
    );
  exception when others then
    -- Nunca derruba a transação do usuário; o cron de reserva processa a fila.
    null;
  end;
end;
$function$
'),
(135, 'kick_card_check', '', 'CREATE OR REPLACE FUNCTION public.kick_card_check()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
begin
  perform net.http_post(
    url := ''https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/card-check'',
    headers := jsonb_build_object(
      ''Content-Type'', ''application/json'',
      ''x-cron-secret'', (select decrypted_secret from vault.decrypted_secrets where name = ''cron_secret'')
    ),
    body := ''{}''::jsonb
  );
exception when others then
  null;
end;
$function$
'),
(136, 'log_reservation_event', '', 'CREATE OR REPLACE FUNCTION public.log_reservation_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
DECLARE
  actor uuid := auth.uid();
  old_done timestamptz;
  old_conc timestamptz;
  old_status text;
  old_time text;
  old_date text;
BEGIN
  IF TG_OP = ''UPDATE'' THEN
    old_done := OLD.done_at;
    old_conc := OLD.concluded_at;
    old_status := OLD.status;
    old_time := OLD.arrival_time_override::text;
    old_date := OLD.arrival_date_override::text;
  END IF;

  IF NEW.kind = ''checkin'' THEN
    IF NEW.done_at IS NOT NULL AND old_done IS NULL AND NEW.status IS DISTINCT FROM ''no_show'' THEN
      INSERT INTO reservation_events (property_id, log_id, reservation_id, kind, actor_id)
      VALUES (NEW.property_id, NEW.log_id, NEW.reservation_id, ''checkin'', actor);
    END IF;
    IF NEW.status = ''no_show'' AND old_status IS DISTINCT FROM ''no_show'' THEN
      INSERT INTO reservation_events (property_id, log_id, reservation_id, kind, actor_id)
      VALUES (NEW.property_id, NEW.log_id, NEW.reservation_id, ''no_show'', actor);
    END IF;
  END IF;

  IF NEW.kind = ''checkout'' THEN
    IF NEW.done_at IS NOT NULL AND old_done IS NULL THEN
      INSERT INTO reservation_events (property_id, log_id, reservation_id, kind, actor_id)
      VALUES (NEW.property_id, NEW.log_id, NEW.reservation_id, ''checkout'', actor);
    END IF;
    IF NEW.concluded_at IS NOT NULL AND old_conc IS NULL THEN
      INSERT INTO reservation_events (property_id, log_id, reservation_id, kind, actor_id, detail)
      VALUES (
        NEW.property_id, NEW.log_id, NEW.reservation_id, ''concluded'',
        COALESCE(NEW.cleaning_done_by, actor),
        jsonb_build_object(''cleaning_type'', NEW.cleaning_type, ''price_cents'', NEW.cleaning_price_cents)
      );
    END IF;
  END IF;

  IF NEW.arrival_time_override::text IS DISTINCT FROM old_time
     AND (TG_OP = ''UPDATE'' OR NEW.arrival_time_override IS NOT NULL) THEN
    INSERT INTO reservation_events (property_id, log_id, reservation_id, kind, actor_id, detail)
    VALUES (
      NEW.property_id, NEW.log_id, NEW.reservation_id, ''previsao_hora'', actor,
      jsonb_build_object(''side'', NEW.kind, ''from'', old_time, ''to'', NEW.arrival_time_override::text)
    );
  END IF;

  IF NEW.arrival_date_override::text IS DISTINCT FROM old_date
     AND (TG_OP = ''UPDATE'' OR NEW.arrival_date_override IS NOT NULL) THEN
    INSERT INTO reservation_events (property_id, log_id, reservation_id, kind, actor_id, detail)
    VALUES (
      NEW.property_id, NEW.log_id, NEW.reservation_id, ''previsao_data'', actor,
      jsonb_build_object(''side'', NEW.kind, ''from'', old_date, ''to'', NEW.arrival_date_override::text)
    );
  END IF;

  RETURN NEW;
END;
$function$
'),
(137, 'log_stay_authorization_change', '', 'CREATE OR REPLACE FUNCTION public.log_stay_authorization_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
DECLARE
  v_internal_actor uuid := nullif(current_setting(''conciergeia.internal_actor'', true), '''')::uuid;
  v_actor uuid := coalesce(auth.uid(), v_internal_actor);
  v_base jsonb := jsonb_build_object(
    ''property_id'', NEW.property_id, ''reservation_id'', NEW.reservation_id, ''log_id'', NEW.log_id,
    ''kind'', NEW.kind, ''internal'', (auth.uid() IS NULL AND v_internal_actor IS NOT NULL));
BEGIN
  IF NEW.credentials_released_at IS DISTINCT FROM OLD.credentials_released_at THEN
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, metadata)
    VALUES (v_actor,
            CASE WHEN NEW.credentials_released_at IS NULL THEN ''guest_arrival_status.credentials.revoke''
                 ELSE ''guest_arrival_status.credentials.release'' END,
            ''guest_arrival_status'', NEW.id::text,
            v_base || jsonb_build_object(''released_at'', NEW.credentials_released_at,
                                         ''previous_released_at'', OLD.credentials_released_at,
                                         ''previous_released_by'', OLD.credentials_released_by));
  END IF;
  IF NEW.late_checkout_time IS DISTINCT FROM OLD.late_checkout_time THEN
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, metadata)
    VALUES (v_actor,
            CASE WHEN NEW.late_checkout_time IS NULL THEN ''guest_arrival_status.late_checkout.revoke''
                 WHEN OLD.late_checkout_time IS NULL THEN ''guest_arrival_status.late_checkout.approve''
                 ELSE ''guest_arrival_status.late_checkout.change'' END,
            ''guest_arrival_status'', NEW.id::text,
            v_base || jsonb_build_object(''new_time'', NEW.late_checkout_time,
                                         ''previous_time'', OLD.late_checkout_time,
                                         ''approved_at'', NEW.late_checkout_approved_at,
                                         ''previous_approved_at'', OLD.late_checkout_approved_at,
                                         ''previous_approved_by'', OLD.late_checkout_by));
  END IF;
  RETURN NULL;
END;
$function$
'),
(138, 'log_table_change', '', 'CREATE OR REPLACE FUNCTION public.log_table_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
DECLARE
  acting_user uuid := auth.uid();
  acting_email text;
  entity text := TG_TABLE_NAME;
  entity_id_v text;
  action_v text;
  meta jsonb := ''{}''::jsonb;
BEGIN
  IF acting_user IS NULL THEN
    -- ignore service_role / system actions (logged explicitly via app helper)
    RETURN COALESCE(NEW, OLD);
  END IF;

  BEGIN
    SELECT email INTO acting_email FROM auth.users WHERE id = acting_user;
  EXCEPTION WHEN OTHERS THEN
    acting_email := NULL;
  END;

  IF TG_OP = ''INSERT'' THEN
    action_v := entity || ''.create'';
    BEGIN entity_id_v := (to_jsonb(NEW)->>''id''); EXCEPTION WHEN OTHERS THEN entity_id_v := NULL; END;
    meta := jsonb_build_object(''new'', to_jsonb(NEW));
  ELSIF TG_OP = ''UPDATE'' THEN
    action_v := entity || ''.update'';
    BEGIN entity_id_v := (to_jsonb(NEW)->>''id''); EXCEPTION WHEN OTHERS THEN entity_id_v := NULL; END;
    meta := jsonb_build_object(''changed_keys'', (
      SELECT jsonb_agg(key) FROM jsonb_each(to_jsonb(NEW))
      WHERE to_jsonb(NEW)->key IS DISTINCT FROM to_jsonb(OLD)->key
    ));
  ELSIF TG_OP = ''DELETE'' THEN
    action_v := entity || ''.delete'';
    BEGIN entity_id_v := (to_jsonb(OLD)->>''id''); EXCEPTION WHEN OTHERS THEN entity_id_v := NULL; END;
    meta := jsonb_build_object(''old'', to_jsonb(OLD));
  END IF;

  INSERT INTO public.audit_logs (user_id, user_email, action, entity_type, entity_id, metadata)
  VALUES (acting_user, acting_email, action_v, entity, entity_id_v, meta);

  RETURN COALESCE(NEW, OLD);
END;
$function$
'),
(139, 'match_ai_system_docs', 'query_embedding vector, match_count integer', 'CREATE OR REPLACE FUNCTION public.match_ai_system_docs(query_embedding vector, match_count integer DEFAULT 8)
 RETURNS TABLE(id uuid, doc_key text, kind text, title text, content text, source_path text, audience text[], similarity double precision)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
  select d.id, d.doc_key, d.kind, d.title, d.content, d.source_path, d.audience,
         1 - (d.embedding::halfvec(3072) <=> query_embedding::halfvec(3072)) as similarity
  from public.ai_system_docs d
  where d.embedding is not null
    and public.can_read_system_doc(d.audience)
  order by d.embedding::halfvec(3072) <=> query_embedding::halfvec(3072)
  limit match_count;
$function$
'),
(140, 'member_can_see_property', '_user_id uuid, _owner_id uuid, _property_id uuid', 'CREATE OR REPLACE FUNCTION public.member_can_see_property(_user_id uuid, _owner_id uuid, _property_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
  SELECT (public._may_inspect_user(_user_id) OR _owner_id = auth.uid())
    AND public.is_account_member(_user_id, _owner_id)
    AND (
      EXISTS (SELECT 1 FROM public.account_members am
        WHERE am.member_user_id = _user_id AND am.owner_id = _owner_id
          AND am.status = ''active'' AND am.all_properties IS TRUE)
      OR EXISTS (SELECT 1 FROM public.property_assignments pa
        WHERE pa.user_id = _user_id AND pa.property_id = _property_id
          AND COALESCE(pa.status, ''active'') = ''active'')
    );
$function$
'),
(141, 'member_sees_all_properties', '_user_id uuid, _owner_id uuid', 'CREATE OR REPLACE FUNCTION public.member_sees_all_properties(_user_id uuid, _owner_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
  SELECT (public._may_inspect_user(_user_id) OR auth.uid() = _owner_id) AND (_user_id = _owner_id OR EXISTS (
    SELECT 1 FROM public.account_members am
    WHERE am.member_user_id = _user_id AND am.owner_id = _owner_id
      AND am.status = ''active'' AND am.all_properties IS TRUE));
$function$
'),
(142, 'merge_duplicate_stay', '_keep uuid, _dup uuid', 'CREATE OR REPLACE FUNCTION public.merge_duplicate_stay(_keep uuid, _dup uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
DECLARE d record; k record;
BEGIN
  FOR d IN SELECT * FROM guest_arrival_status WHERE reservation_id = _dup LOOP
    SELECT * INTO k FROM guest_arrival_status WHERE reservation_id = _keep AND kind = d.kind LIMIT 1;
    IF k.id IS NULL THEN
      UPDATE guest_arrival_status SET reservation_id = _keep WHERE id = d.id;
    ELSE
      UPDATE guest_arrival_status SET
        status = CASE WHEN k.status = ''pending'' AND d.status <> ''pending'' THEN d.status ELSE k.status END,
        done_at = COALESCE(k.done_at, d.done_at),
        concluded_at = COALESCE(k.concluded_at, d.concluded_at),
        arrival_time_override = COALESCE(k.arrival_time_override, d.arrival_time_override),
        arrival_date_override = COALESCE(k.arrival_date_override, d.arrival_date_override),
        cleaning_type = COALESCE(k.cleaning_type, d.cleaning_type),
        cleaning_price_cents = COALESCE(k.cleaning_price_cents, d.cleaning_price_cents),
        cleaning_approval_status = COALESCE(k.cleaning_approval_status, d.cleaning_approval_status),
        note = COALESCE(k.note, d.note)
      WHERE id = k.id;
      DELETE FROM guest_arrival_status WHERE id = d.id;
    END IF;
  END LOOP;
  UPDATE property_reservations SET status = ''cancelled_duplicate'' WHERE id = _dup;
END $function$
'),
(143, 'pgp_armor_headers', 'text, OUT key text, OUT value text', 'CREATE OR REPLACE FUNCTION public.pgp_armor_headers(text, OUT key text, OUT value text)
 RETURNS SETOF record
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_armor_headers$function$
'),
(144, 'pgp_key_id', 'bytea', 'CREATE OR REPLACE FUNCTION public.pgp_key_id(bytea)
 RETURNS text
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_key_id_w$function$
'),
(145, 'pgp_pub_decrypt', 'bytea, bytea', 'CREATE OR REPLACE FUNCTION public.pgp_pub_decrypt(bytea, bytea)
 RETURNS text
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_pub_decrypt_text$function$
'),
(146, 'pgp_pub_decrypt', 'bytea, bytea, text', 'CREATE OR REPLACE FUNCTION public.pgp_pub_decrypt(bytea, bytea, text)
 RETURNS text
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_pub_decrypt_text$function$
'),
(147, 'pgp_pub_decrypt', 'bytea, bytea, text, text', 'CREATE OR REPLACE FUNCTION public.pgp_pub_decrypt(bytea, bytea, text, text)
 RETURNS text
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_pub_decrypt_text$function$
'),
(148, 'pgp_pub_decrypt_bytea', 'bytea, bytea', 'CREATE OR REPLACE FUNCTION public.pgp_pub_decrypt_bytea(bytea, bytea)
 RETURNS bytea
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_pub_decrypt_bytea$function$
'),
(149, 'pgp_pub_decrypt_bytea', 'bytea, bytea, text', 'CREATE OR REPLACE FUNCTION public.pgp_pub_decrypt_bytea(bytea, bytea, text)
 RETURNS bytea
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_pub_decrypt_bytea$function$
'),
(150, 'pgp_pub_decrypt_bytea', 'bytea, bytea, text, text', 'CREATE OR REPLACE FUNCTION public.pgp_pub_decrypt_bytea(bytea, bytea, text, text)
 RETURNS bytea
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_pub_decrypt_bytea$function$
'),
(151, 'pgp_pub_encrypt', 'text, bytea', 'CREATE OR REPLACE FUNCTION public.pgp_pub_encrypt(text, bytea)
 RETURNS bytea
 LANGUAGE c
 PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_pub_encrypt_text$function$
'),
(152, 'pgp_pub_encrypt', 'text, bytea, text', 'CREATE OR REPLACE FUNCTION public.pgp_pub_encrypt(text, bytea, text)
 RETURNS bytea
 LANGUAGE c
 PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_pub_encrypt_text$function$
'),
(153, 'pgp_pub_encrypt_bytea', 'bytea, bytea', 'CREATE OR REPLACE FUNCTION public.pgp_pub_encrypt_bytea(bytea, bytea)
 RETURNS bytea
 LANGUAGE c
 PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_pub_encrypt_bytea$function$
'),
(154, 'pgp_pub_encrypt_bytea', 'bytea, bytea, text', 'CREATE OR REPLACE FUNCTION public.pgp_pub_encrypt_bytea(bytea, bytea, text)
 RETURNS bytea
 LANGUAGE c
 PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_pub_encrypt_bytea$function$
'),
(155, 'pgp_sym_decrypt', 'bytea, text', 'CREATE OR REPLACE FUNCTION public.pgp_sym_decrypt(bytea, text)
 RETURNS text
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_sym_decrypt_text$function$
'),
(156, 'pgp_sym_decrypt', 'bytea, text, text', 'CREATE OR REPLACE FUNCTION public.pgp_sym_decrypt(bytea, text, text)
 RETURNS text
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_sym_decrypt_text$function$
'),
(157, 'pgp_sym_decrypt_bytea', 'bytea, text', 'CREATE OR REPLACE FUNCTION public.pgp_sym_decrypt_bytea(bytea, text)
 RETURNS bytea
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_sym_decrypt_bytea$function$
'),
(158, 'pgp_sym_decrypt_bytea', 'bytea, text, text', 'CREATE OR REPLACE FUNCTION public.pgp_sym_decrypt_bytea(bytea, text, text)
 RETURNS bytea
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_sym_decrypt_bytea$function$
'),
(159, 'pgp_sym_encrypt', 'text, text', 'CREATE OR REPLACE FUNCTION public.pgp_sym_encrypt(text, text)
 RETURNS bytea
 LANGUAGE c
 PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_sym_encrypt_text$function$
'),
(160, 'pgp_sym_encrypt', 'text, text, text', 'CREATE OR REPLACE FUNCTION public.pgp_sym_encrypt(text, text, text)
 RETURNS bytea
 LANGUAGE c
 PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_sym_encrypt_text$function$
'),
(161, 'pgp_sym_encrypt_bytea', 'bytea, text', 'CREATE OR REPLACE FUNCTION public.pgp_sym_encrypt_bytea(bytea, text)
 RETURNS bytea
 LANGUAGE c
 PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_sym_encrypt_bytea$function$
'),
(162, 'pgp_sym_encrypt_bytea', 'bytea, text, text', 'CREATE OR REPLACE FUNCTION public.pgp_sym_encrypt_bytea(bytea, text, text)
 RETURNS bytea
 LANGUAGE c
 PARALLEL SAFE STRICT
AS ''$libdir/pgcrypto'', $function$pgp_sym_encrypt_bytea$function$
'),
(163, 'place_photo_known', '_name text', 'CREATE OR REPLACE FUNCTION public.place_photo_known(_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
  WITH n AS (SELECT _name AS a, replace(_name, ''/'', ''%2F'') AS b)
  SELECT length(_name) BETWEEN 10 AND 2000 AND (
    EXISTS (SELECT 1 FROM public.property_recommendations, n WHERE position(n.a in image_url) > 0 OR position(n.b in image_url) > 0)
    OR EXISTS (SELECT 1 FROM public.sigma_city_recommendations, n WHERE position(n.a in image_url) > 0 OR position(n.b in image_url) > 0)
    OR EXISTS (SELECT 1 FROM public.city_references, n WHERE position(n.a in image_url) > 0 OR position(n.b in image_url) > 0)
    OR EXISTS (SELECT 1 FROM public.properties, n WHERE
               position(n.a in coalesce(hero_image_url,'''')) > 0 OR position(n.b in coalesce(hero_image_url,'''')) > 0
               OR position(n.a in coalesce(gallery_images::text,'''')) > 0 OR position(n.b in coalesce(gallery_images::text,'''')) > 0
               OR position(n.a in coalesce(theme_images::text,'''')) > 0 OR position(n.b in coalesce(theme_images::text,'''')) > 0)
    OR EXISTS (SELECT 1 FROM public.city_daily_news, n WHERE position(n.a in coalesce(items::text,'''')) > 0 OR position(n.b in coalesce(items::text,'''')) > 0)
  )
$function$
'),
(164, 'property_is_published', '_property_id uuid', 'CREATE OR REPLACE FUNCTION public.property_is_published(_property_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.properties p
    WHERE p.id = _property_id AND p.published = true
  );
$function$
'),
(165, 'property_playbook_entries_touch', '', 'CREATE OR REPLACE FUNCTION public.property_playbook_entries_touch()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''public''
AS $function$
begin
  new.updated_at = now();
  return new;
end;
$function$
'),
(166, 'public_rate_hit', 'p_key text, p_max integer, p_window_seconds integer', 'CREATE OR REPLACE FUNCTION public.public_rate_hit(p_key text, p_max integer, p_window_seconds integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
declare
  v_count integer;
begin
  insert into public.public_rate_hits as h (key, window_start, count)
  values (p_key, now(), 1)
  on conflict (key) do update
    set window_start = case when h.window_start < now() - make_interval(secs => p_window_seconds) then now() else h.window_start end,
        count = case when h.window_start < now() - make_interval(secs => p_window_seconds) then 1 else h.count + 1 end
  returning count into v_count;

  -- limpeza oportunista de janelas antigas (barata e sem cron)
  if random() < 0.01 then
    delete from public.public_rate_hits where window_start < now() - interval ''1 day'';
  end if;

  return v_count <= p_max;
end;
$function$
'),
(167, 'record_property_slug_change', '', 'CREATE OR REPLACE FUNCTION public.record_property_slug_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
BEGIN
  IF NEW.slug IS DISTINCT FROM OLD.slug AND OLD.slug IS NOT NULL THEN
    DELETE FROM public.property_slug_history WHERE old_slug = NEW.slug;
    INSERT INTO public.property_slug_history (property_id, old_slug)
    VALUES (NEW.id, OLD.slug)
    ON CONFLICT (old_slug) DO UPDATE SET property_id = EXCLUDED.property_id, created_at = now();
  END IF;
  RETURN NEW;
END;
$function$
'),
(168, 'replace_permission_assignment', '_tenant_id uuid, _user_id uuid, _permission_node_id uuid, _access_level permission_access_level, _scope_type permission_scope_type, _scope_id uuid, _created_by uuid', 'CREATE OR REPLACE FUNCTION public.replace_permission_assignment(_tenant_id uuid, _user_id uuid, _permission_node_id uuid, _access_level permission_access_level, _scope_type permission_scope_type, _scope_id uuid DEFAULT NULL::uuid, _created_by uuid DEFAULT NULL::uuid)
 RETURNS permission_assignments
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
DECLARE
  _result public.permission_assignments;
  _lock_key bigint;
BEGIN
  _lock_key := hashtextextended(
    concat_ws('':'', _tenant_id::text, _user_id::text, _permission_node_id::text, _scope_type::text, coalesce(_scope_id::text, ''NULL'')),
    0
  );
  PERFORM pg_advisory_xact_lock(_lock_key);

  DELETE FROM public.permission_assignments
  WHERE tenant_id = _tenant_id
    AND user_id = _user_id
    AND permission_node_id = _permission_node_id
    AND scope_type = _scope_type
    AND scope_id IS NOT DISTINCT FROM _scope_id;

  INSERT INTO public.permission_assignments (
    tenant_id, user_id, permission_node_id, access_level, scope_type, scope_id, created_by
  ) VALUES (
    _tenant_id, _user_id, _permission_node_id, _access_level, _scope_type, _scope_id, _created_by
  )
  RETURNING * INTO _result;

  RETURN _result;
END;
$function$
'),
(169, 'search_ai_system_docs_text', '_query text, match_count integer', 'CREATE OR REPLACE FUNCTION public.search_ai_system_docs_text(_query text, match_count integer DEFAULT 8)
 RETURNS TABLE(id uuid, doc_key text, kind text, title text, content text, source_path text, audience text[], rank real)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
  select d.id, d.doc_key, d.kind, d.title, d.content, d.source_path, d.audience,
         ts_rank(d.tsv, websearch_to_tsquery(''portuguese'', _query)) as rank
  from public.ai_system_docs d
  where d.tsv @@ websearch_to_tsquery(''portuguese'', _query)
    and public.can_read_system_doc(d.audience)
  order by rank desc
  limit match_count;
$function$
'),
(170, 'set_limit', 'real', 'CREATE OR REPLACE FUNCTION public.set_limit(real)
 RETURNS real
 LANGUAGE c
 STRICT
AS ''$libdir/pg_trgm'', $function$set_limit$function$
'),
(171, 'set_permission_migration_updated_at', '', 'CREATE OR REPLACE FUNCTION public.set_permission_migration_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''public''
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$
'),
(172, 'show_limit', '', 'CREATE OR REPLACE FUNCTION public.show_limit()
 RETURNS real
 LANGUAGE c
 STABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$show_limit$function$
'),
(173, 'show_trgm', 'text', 'CREATE OR REPLACE FUNCTION public.show_trgm(text)
 RETURNS text[]
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$show_trgm$function$
'),
(174, 'similarity', 'text, text', 'CREATE OR REPLACE FUNCTION public.similarity(text, text)
 RETURNS real
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$similarity$function$
'),
(175, 'similarity_dist', 'text, text', 'CREATE OR REPLACE FUNCTION public.similarity_dist(text, text)
 RETURNS real
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$similarity_dist$function$
'),
(176, 'similarity_op', 'text, text', 'CREATE OR REPLACE FUNCTION public.similarity_op(text, text)
 RETURNS boolean
 LANGUAGE c
 STABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$similarity_op$function$
'),
(177, 'strict_word_similarity', 'text, text', 'CREATE OR REPLACE FUNCTION public.strict_word_similarity(text, text)
 RETURNS real
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$strict_word_similarity$function$
'),
(178, 'strict_word_similarity_commutator_op', 'text, text', 'CREATE OR REPLACE FUNCTION public.strict_word_similarity_commutator_op(text, text)
 RETURNS boolean
 LANGUAGE c
 STABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$strict_word_similarity_commutator_op$function$
'),
(179, 'strict_word_similarity_dist_commutator_op', 'text, text', 'CREATE OR REPLACE FUNCTION public.strict_word_similarity_dist_commutator_op(text, text)
 RETURNS real
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$strict_word_similarity_dist_commutator_op$function$
'),
(180, 'strict_word_similarity_dist_op', 'text, text', 'CREATE OR REPLACE FUNCTION public.strict_word_similarity_dist_op(text, text)
 RETURNS real
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$strict_word_similarity_dist_op$function$
'),
(181, 'strict_word_similarity_op', 'text, text', 'CREATE OR REPLACE FUNCTION public.strict_word_similarity_op(text, text)
 RETURNS boolean
 LANGUAGE c
 STABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$strict_word_similarity_op$function$
'),
(182, 'sync_nearby_recommendations', '', 'CREATE OR REPLACE FUNCTION public.sync_nearby_recommendations()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
DECLARE
  gid uuid;
  peer_id uuid;
  src_property uuid;
  scope_val text;
BEGIN
  -- Evita recursão: o INSERT/UPDATE/DELETE que fazemos abaixo dispara de novo.
  IF pg_trigger_depth() > 1 THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  scope_val := COALESCE(NEW.scope::text, OLD.scope::text);
  IF scope_val <> ''nearby'' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  src_property := COALESCE(NEW.property_id, OLD.property_id);

  SELECT group_id INTO gid
    FROM public.city_reference_group_members
    WHERE property_id = src_property;
  IF gid IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  FOR peer_id IN
    SELECT property_id FROM public.city_reference_group_members
     WHERE group_id = gid AND property_id <> src_property
  LOOP
    IF TG_OP = ''DELETE'' THEN
      DELETE FROM public.property_recommendations
       WHERE property_id = peer_id
         AND scope = ''nearby''
         AND (
           (OLD.place_id IS NOT NULL AND place_id IS NOT DISTINCT FROM OLD.place_id)
           OR (OLD.place_id IS NULL AND place_id IS NULL AND name = OLD.name)
         );

    ELSIF TG_OP = ''INSERT'' THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.property_recommendations
         WHERE property_id = peer_id AND scope = ''nearby''
           AND (
             (NEW.place_id IS NOT NULL AND place_id IS NOT DISTINCT FROM NEW.place_id)
             OR (NEW.place_id IS NULL AND place_id IS NULL AND name = NEW.name)
           )
      ) THEN
        INSERT INTO public.property_recommendations(
          property_id, scope, type, name, category, rating, distance_text,
          distance_meters, drive_minutes, note, image_url, maps_url, place_id,
          position, user_ratings_total, walk_minutes, opening_hours, last_synced_at
        ) VALUES (
          peer_id, NEW.scope, NEW.type, NEW.name, NEW.category, NEW.rating, NEW.distance_text,
          NEW.distance_meters, NEW.drive_minutes, NEW.note, NEW.image_url, NEW.maps_url, NEW.place_id,
          NEW.position, NEW.user_ratings_total, NEW.walk_minutes, NEW.opening_hours, NEW.last_synced_at
        );
      END IF;

    ELSIF TG_OP = ''UPDATE'' THEN
      UPDATE public.property_recommendations SET
        type = NEW.type,
        name = NEW.name,
        category = NEW.category,
        rating = NEW.rating,
        distance_text = NEW.distance_text,
        distance_meters = NEW.distance_meters,
        drive_minutes = NEW.drive_minutes,
        note = NEW.note,
        image_url = NEW.image_url,
        maps_url = NEW.maps_url,
        position = NEW.position,
        user_ratings_total = NEW.user_ratings_total,
        walk_minutes = NEW.walk_minutes,
        opening_hours = NEW.opening_hours,
        last_synced_at = NEW.last_synced_at
       WHERE property_id = peer_id AND scope = ''nearby''
         AND (
           (NEW.place_id IS NOT NULL AND place_id IS NOT DISTINCT FROM NEW.place_id)
           OR (NEW.place_id IS NULL AND place_id IS NULL AND name = OLD.name)
         );
      IF NOT FOUND THEN
        INSERT INTO public.property_recommendations(
          property_id, scope, type, name, category, rating, distance_text,
          distance_meters, drive_minutes, note, image_url, maps_url, place_id,
          position, user_ratings_total, walk_minutes, opening_hours, last_synced_at
        ) VALUES (
          peer_id, NEW.scope, NEW.type, NEW.name, NEW.category, NEW.rating, NEW.distance_text,
          NEW.distance_meters, NEW.drive_minutes, NEW.note, NEW.image_url, NEW.maps_url, NEW.place_id,
          NEW.position, NEW.user_ratings_total, NEW.walk_minutes, NEW.opening_hours, NEW.last_synced_at
        );
      END IF;
    END IF;
  END LOOP;

  RETURN COALESCE(NEW, OLD);
END;
$function$
'),
(183, 'sync_stakeholder_member_scope', '_owner_id uuid, _user_id uuid', 'CREATE OR REPLACE FUNCTION public.sync_stakeholder_member_scope(_owner_id uuid, _user_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
DECLARE
  _email text;
  _is_stakeholder boolean;
BEGIN
  IF _owner_id IS NULL OR _user_id IS NULL OR _owner_id = _user_id THEN RETURN; END IF;
  SELECT lower(email) INTO _email FROM auth.users WHERE id = _user_id;

  -- vincula o cadastro do prestador/proprietário ao login (mesma conta, mesmo e-mail)
  IF _email IS NOT NULL THEN
    UPDATE public.service_providers SET member_user_id = _user_id
      WHERE account_owner_id = _owner_id AND member_user_id IS NULL AND lower(email) = _email;
  END IF;

  _is_stakeholder := EXISTS (SELECT 1 FROM public.service_providers WHERE account_owner_id=_owner_id AND member_user_id=_user_id)
                  OR EXISTS (SELECT 1 FROM public.property_owners WHERE account_owner_id=_owner_id AND lower(email)=_email);
  IF NOT _is_stakeholder THEN RETURN; END IF;

  -- prestador/proprietário nunca vê a conta inteira: só os imóveis vinculados a ele
  UPDATE public.account_members SET all_properties = false, updated_at = now()
    WHERE owner_id = _owner_id AND member_user_id = _user_id AND all_properties IS DISTINCT FROM false;

  WITH allowed AS (
    SELECT pp.property_id FROM public.property_providers pp
      JOIN public.service_providers sp ON sp.id = pp.provider_id
      WHERE sp.account_owner_id = _owner_id AND sp.member_user_id = _user_id
    UNION
    SELECT p.id FROM public.properties p
      JOIN public.property_owners po ON po.id = p.owner_contact_id
      WHERE p.owner_id = _owner_id AND lower(po.email) = _email
  )
  DELETE FROM public.property_assignments pa
    WHERE pa.tenant_id = _owner_id AND pa.user_id = _user_id
      AND pa.property_id NOT IN (SELECT property_id FROM allowed);

  INSERT INTO public.property_assignments (tenant_id, property_id, user_id, status)
  SELECT _owner_id, a.property_id, _user_id, ''active'' FROM (
    SELECT pp.property_id FROM public.property_providers pp
      JOIN public.service_providers sp ON sp.id = pp.provider_id
      WHERE sp.account_owner_id = _owner_id AND sp.member_user_id = _user_id
    UNION
    SELECT p.id FROM public.properties p
      JOIN public.property_owners po ON po.id = p.owner_contact_id
      WHERE p.owner_id = _owner_id AND lower(po.email) = _email
  ) a
  ON CONFLICT (tenant_id, property_id, user_id) DO UPDATE SET status = ''active'';
END $function$
'),
(184, 'task_completion_visible', '_user_id uuid, _task_id uuid, _log_id uuid, _reservation_id uuid', 'CREATE OR REPLACE FUNCTION public.task_completion_visible(_user_id uuid, _task_id uuid, _log_id uuid, _reservation_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
  SELECT
    (_log_id IS NOT NULL OR _reservation_id IS NOT NULL)
    AND EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = _task_id
        AND public.task_link_visible(_user_id, t.property_id, t.owner_contact_id, t.log_id, t.reservation_id)
    )
    AND (_log_id IS NULL OR EXISTS (
      SELECT 1 FROM public.guide_access_logs l
      WHERE l.id = _log_id AND public.user_can_access_property(_user_id, l.property_id)
    ))
    AND (_reservation_id IS NULL OR EXISTS (
      SELECT 1 FROM public.property_reservations r
      WHERE r.id = _reservation_id AND public.user_can_access_property(_user_id, r.property_id)
    ));
$function$
'),
(185, 'task_link_visible', '_user_id uuid, _property_id uuid, _owner_contact_id uuid, _log_id uuid, _reservation_id uuid', 'CREATE OR REPLACE FUNCTION public.task_link_visible(_user_id uuid, _property_id uuid, _owner_contact_id uuid, _log_id uuid, _reservation_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
  SELECT
    -- mesma regra do "vínculo obrigatório" da tabela, reforçada aqui pra
    -- nunca depender só da CHECK constraint.
    (_property_id IS NOT NULL OR _owner_contact_id IS NOT NULL)
    AND (_property_id IS NULL OR public.user_can_access_property(_user_id, _property_id))
    AND (_owner_contact_id IS NULL OR EXISTS (
      SELECT 1 FROM public.property_owners po
      WHERE po.id = _owner_contact_id
        AND (po.account_owner_id = _user_id OR public.is_account_member(_user_id, po.account_owner_id))
    ))
    -- log_id/reservation_id têm imóvel próprio (podem, em tese, divergir do
    -- property_id gravado na pendência) — cada um valida seu PRÓPRIO imóvel.
    AND (_log_id IS NULL OR EXISTS (
      SELECT 1 FROM public.guide_access_logs l
      WHERE l.id = _log_id AND public.user_can_access_property(_user_id, l.property_id)
    ))
    AND (_reservation_id IS NULL OR EXISTS (
      SELECT 1 FROM public.property_reservations r
      WHERE r.id = _reservation_id AND public.user_can_access_property(_user_id, r.property_id)
    ));
$function$
'),
(186, 'touch_updated_at', '', 'CREATE OR REPLACE FUNCTION public.touch_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''public''
AS $function$
begin new.updated_at = now(); return new; end; $function$
'),
(187, 'trg_billing_sync_listing', '', 'CREATE OR REPLACE FUNCTION public.trg_billing_sync_listing()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
begin
  if tg_op in (''UPDATE'', ''DELETE'') then
    perform public.enqueue_billing_sync((select p.owner_id from public.properties p where p.id = old.property_id));
  end if;
  if tg_op in (''INSERT'', ''UPDATE'') then
    perform public.enqueue_billing_sync((select p.owner_id from public.properties p where p.id = new.property_id));
  end if;
  return null;
end;
$function$
'),
(188, 'trg_billing_sync_property', '', 'CREATE OR REPLACE FUNCTION public.trg_billing_sync_property()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
begin
  if tg_op in (''UPDATE'', ''DELETE'') then
    perform public.enqueue_billing_sync(old.owner_id);
  end if;
  if tg_op = ''UPDATE'' and new.owner_id is distinct from old.owner_id then
    perform public.enqueue_billing_sync(new.owner_id);
  end if;
  return null;
end;
$function$
'),
(189, 'trg_billing_sync_twin', '', 'CREATE OR REPLACE FUNCTION public.trg_billing_sync_twin()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
begin
  if tg_op in (''UPDATE'', ''DELETE'') then
    perform public.enqueue_billing_sync(old.owner_id);
  end if;
  if tg_op in (''INSERT'', ''UPDATE'') and (tg_op = ''INSERT'' or new.owner_id is distinct from old.owner_id) then
    perform public.enqueue_billing_sync(new.owner_id);
  end if;
  return null;
end;
$function$
'),
(190, 'trg_stakeholder_scope_links', '', 'CREATE OR REPLACE FUNCTION public.trg_stakeholder_scope_links()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
DECLARE r record; _owner uuid;
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN COALESCE(NEW, OLD); END IF;
  r := COALESCE(NEW, OLD);
  IF TG_TABLE_NAME = ''properties'' THEN
    _owner := (to_jsonb(r)->>''owner_id'')::uuid;
  ELSE
    _owner := (to_jsonb(r)->>''account_owner_id'')::uuid;
  END IF;
  FOR r IN SELECT member_user_id FROM public.account_members WHERE owner_id = _owner AND status = ''active'' LOOP
    PERFORM public.sync_stakeholder_member_scope(_owner, r.member_user_id);
  END LOOP;
  RETURN COALESCE(NEW, OLD);
END $function$
'),
(191, 'trg_stakeholder_scope_member', '', 'CREATE OR REPLACE FUNCTION public.trg_stakeholder_scope_member()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  IF NEW.status = ''active'' THEN PERFORM public.sync_stakeholder_member_scope(NEW.owner_id, NEW.member_user_id); END IF;
  RETURN NEW;
END $function$
'),
(192, 'unaccent', 'regdictionary, text', 'CREATE OR REPLACE FUNCTION public.unaccent(regdictionary, text)
 RETURNS text
 LANGUAGE c
 STABLE PARALLEL SAFE STRICT
AS ''$libdir/unaccent'', $function$unaccent_dict$function$
'),
(193, 'unaccent', 'text', 'CREATE OR REPLACE FUNCTION public.unaccent(text)
 RETURNS text
 LANGUAGE c
 STABLE PARALLEL SAFE STRICT
AS ''$libdir/unaccent'', $function$unaccent_dict$function$
'),
(194, 'unaccent_init', 'internal', 'CREATE OR REPLACE FUNCTION public.unaccent_init(internal)
 RETURNS internal
 LANGUAGE c
 PARALLEL SAFE
AS ''$libdir/unaccent'', $function$unaccent_init$function$
'),
(195, 'unaccent_lexize', 'internal, internal, internal, internal', 'CREATE OR REPLACE FUNCTION public.unaccent_lexize(internal, internal, internal, internal)
 RETURNS internal
 LANGUAGE c
 PARALLEL SAFE
AS ''$libdir/unaccent'', $function$unaccent_lexize$function$
'),
(196, 'unify_ical_channex_stay', '', 'CREATE OR REPLACE FUNCTION public.unify_ical_channex_stay()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
DECLARE r record;
BEGIN
  IF lower(coalesce(NEW.status,'''')) LIKE ''%cancel%'' OR lower(coalesce(NEW.status,'''')) LIKE ''%block%'' THEN
    RETURN NEW;
  END IF;
  IF NEW.source = ''channex'' THEN
    FOR r IN SELECT id FROM property_reservations
      WHERE property_id = NEW.property_id AND source = ''airbnb''
        AND checkin_date = NEW.checkin_date AND checkout_date = NEW.checkout_date
        AND lower(coalesce(status,'''')) NOT LIKE ''%cancel%'' AND lower(coalesce(status,'''')) NOT LIKE ''%block%''
    LOOP
      PERFORM merge_duplicate_stay(NEW.id, r.id);
    END LOOP;
  ELSIF NEW.source = ''airbnb'' THEN
    SELECT id INTO r FROM property_reservations
      WHERE property_id = NEW.property_id AND source = ''channex''
        AND checkin_date = NEW.checkin_date AND checkout_date = NEW.checkout_date
        AND lower(coalesce(status,'''')) NOT LIKE ''%cancel%''
      ORDER BY created_at DESC LIMIT 1;
    IF r.id IS NOT NULL THEN
      PERFORM merge_duplicate_stay(r.id, NEW.id);
    END IF;
  END IF;
  RETURN NEW;
END $function$
'),
(197, 'update_conversation_last_message', '', 'CREATE OR REPLACE FUNCTION public.update_conversation_last_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
BEGIN
  UPDATE public.property_chat_conversations
    SET last_message_at = COALESCE(NEW.created_at, now())
    WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$function$
'),
(198, 'update_updated_at_column', '', 'CREATE OR REPLACE FUNCTION public.update_updated_at_column()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''public''
AS $function$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $function$
'),
(199, 'user_can_access_property', '_user_id uuid, _property_id uuid', 'CREATE OR REPLACE FUNCTION public.user_can_access_property(_user_id uuid, _property_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.properties p
    WHERE p.id = _property_id
      AND (
        p.owner_id = _user_id
        OR public.member_can_see_property(_user_id, p.owner_id, p.id)
      )
  );
$function$
'),
(200, 'user_is_group_member', '_user_id uuid, _group_id uuid', 'CREATE OR REPLACE FUNCTION public.user_is_group_member(_user_id uuid, _group_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''pg_temp''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.city_reference_group_members m
    JOIN public.properties p ON p.id = m.property_id
    WHERE m.group_id = _group_id AND p.owner_id = _user_id
  );
$function$
'),
(201, 'user_owns_property_in_city', '_user_id uuid, _city_key text', E'CREATE OR REPLACE FUNCTION public.user_owns_property_in_city(_user_id uuid, _city_key text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''public'', ''extensions'', ''pg_temp''
AS $function$
  SELECT public._may_inspect_user(_user_id) AND EXISTS (
    SELECT 1 FROM public.properties p
    WHERE p.owner_id = _user_id
      AND lower(regexp_replace(coalesce(p.city, ''''), ''\\s+'', ''-'', ''g'')) = _city_key
  );
$function$
'),
(202, 'uuid_generate_v1', '', 'CREATE OR REPLACE FUNCTION public.uuid_generate_v1()
 RETURNS uuid
 LANGUAGE c
 PARALLEL SAFE STRICT
AS ''$libdir/uuid-ossp'', $function$uuid_generate_v1$function$
'),
(203, 'uuid_generate_v1mc', '', 'CREATE OR REPLACE FUNCTION public.uuid_generate_v1mc()
 RETURNS uuid
 LANGUAGE c
 PARALLEL SAFE STRICT
AS ''$libdir/uuid-ossp'', $function$uuid_generate_v1mc$function$
'),
(204, 'uuid_generate_v3', 'namespace uuid, name text', 'CREATE OR REPLACE FUNCTION public.uuid_generate_v3(namespace uuid, name text)
 RETURNS uuid
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/uuid-ossp'', $function$uuid_generate_v3$function$
'),
(205, 'uuid_generate_v4', '', 'CREATE OR REPLACE FUNCTION public.uuid_generate_v4()
 RETURNS uuid
 LANGUAGE c
 PARALLEL SAFE STRICT
AS ''$libdir/uuid-ossp'', $function$uuid_generate_v4$function$
'),
(206, 'uuid_generate_v5', 'namespace uuid, name text', 'CREATE OR REPLACE FUNCTION public.uuid_generate_v5(namespace uuid, name text)
 RETURNS uuid
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/uuid-ossp'', $function$uuid_generate_v5$function$
'),
(207, 'uuid_nil', '', 'CREATE OR REPLACE FUNCTION public.uuid_nil()
 RETURNS uuid
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/uuid-ossp'', $function$uuid_nil$function$
'),
(208, 'uuid_ns_dns', '', 'CREATE OR REPLACE FUNCTION public.uuid_ns_dns()
 RETURNS uuid
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/uuid-ossp'', $function$uuid_ns_dns$function$
'),
(209, 'uuid_ns_oid', '', 'CREATE OR REPLACE FUNCTION public.uuid_ns_oid()
 RETURNS uuid
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/uuid-ossp'', $function$uuid_ns_oid$function$
'),
(210, 'uuid_ns_url', '', 'CREATE OR REPLACE FUNCTION public.uuid_ns_url()
 RETURNS uuid
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/uuid-ossp'', $function$uuid_ns_url$function$
'),
(211, 'uuid_ns_x500', '', 'CREATE OR REPLACE FUNCTION public.uuid_ns_x500()
 RETURNS uuid
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/uuid-ossp'', $function$uuid_ns_x500$function$
'),
(212, 'validate_profile_birth_date', '', 'CREATE OR REPLACE FUNCTION public.validate_profile_birth_date()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''public''
AS $function$
BEGIN
  IF NEW.birth_date IS NOT NULL AND NEW.birth_date > CURRENT_DATE THEN
    RAISE EXCEPTION ''Data de nascimento não pode ser no futuro'' USING ERRCODE = ''22007'';
  END IF;
  RETURN NEW;
END;
$function$
'),
(213, 'word_similarity', 'text, text', 'CREATE OR REPLACE FUNCTION public.word_similarity(text, text)
 RETURNS real
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$word_similarity$function$
'),
(214, 'word_similarity_commutator_op', 'text, text', 'CREATE OR REPLACE FUNCTION public.word_similarity_commutator_op(text, text)
 RETURNS boolean
 LANGUAGE c
 STABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$word_similarity_commutator_op$function$
'),
(215, 'word_similarity_dist_commutator_op', 'text, text', 'CREATE OR REPLACE FUNCTION public.word_similarity_dist_commutator_op(text, text)
 RETURNS real
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$word_similarity_dist_commutator_op$function$
'),
(216, 'word_similarity_dist_op', 'text, text', 'CREATE OR REPLACE FUNCTION public.word_similarity_dist_op(text, text)
 RETURNS real
 LANGUAGE c
 IMMUTABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$word_similarity_dist_op$function$
'),
(217, 'word_similarity_op', 'text, text', 'CREATE OR REPLACE FUNCTION public.word_similarity_op(text, text)
 RETURNS boolean
 LANGUAGE c
 STABLE PARALLEL SAFE STRICT
AS ''$libdir/pg_trgm'', $function$word_similarity_op$function$
')
),
b0 as (select f.i::text as id, jsonb_build_object('definicao', f.original) as resultado from fx f),
-- ===== MOTOR DE PROTEÇÃO (idêntico nos 4 blocos) · revisão 9 + E2/L1 (PC1: C1+C2+C3+C4) =====
-- Percorre TODO texto do resultado (qualquer profundidade do JSON). Cada texto é lido em um de três modos:
--   * modo texto: cadeia M1..M8 da revisão 6 mais os passos novos (E'' com escapes, $tag$, comparações,
--     forma invertida, format/RAISE, funções de chave, PASSWORD, literais segmentados, propagação por || e por
--     vírgula de argumentos) e o detector residual correspondente;
--   * modo SQL: só para campos de código SQL (definicao, qual, with_check, indexdef, column_default) cuja estrutura
--     de literais pode ser lida com segurança. Separa código de literal pela paridade das aspas simples. Todo
--     literal depois de nome sensível (atribuição, comparação, IN, LIKE, CASE, função, concatenação, forma
--     invertida, par jsonb) é mascarado; as únicas exceções são literal vazio, resultado de jsonb_typeof e lista
--     IN/ANY em que a palavra sensível não é componente inteiro do valor. Literais segmentados e de alta
--     diversidade são mascarados mesmo sem nome; UUID canônico com ::uuid fica. Concatenação, argumentos e
--     literais adjacentes herdam a máscara (até 8 passos; além disso o texto inteiro é omitido). Se o campo tiver comentário com aspas ou nome sensível, comentário de bloco,
--     $tag$ além do $function$ externo, barra invertida antes de aspas, aspas em número ímpar ou identificador
--     entre aspas duplas com apóstrofo, ele volta ao modo texto e o motivo é informado.
--   * modo ACL: o texto de ACL da Q4 (acl_explicita_texto) sai intacto só se seguir exatamente a gramática
--     papel=privilégios/concedente (papéis só com letras, dígitos, _ e -; privilégios só com as letras do
--     PostgreSQL). Qualquer outra coisa volta ao modo texto.
folhas as (
  select b.id, array[]::text[] as caminho, b.resultado as valor
  from b0 b
  union all
  select f.id, f.caminho || c.chave, c.valor
  from folhas f
  cross join lateral (
    select k.key as chave, k.value as valor
    from jsonb_each(case when jsonb_typeof(f.valor) = 'object' then f.valor else '{}'::jsonb end) k
    union all
    select (e.ord - 1)::text, e.val
    from jsonb_array_elements(case when jsonb_typeof(f.valor) = 'array' then f.valor else '[]'::jsonb end)
         with ordinality as e(val, ord)
  ) c
),
textos as (
  select f.id, f.caminho, f.valor #>> '{}' as original,
         (select b.resultado #>> (f.caminho[1:cardinality(f.caminho) - 1] || array['column_name'])
            from b0 b where b.id = f.id) as coluna_irma,
         f.caminho[cardinality(f.caminho)] in ('definicao', 'qual', 'with_check', 'indexdef', 'column_default') as campo_sql,
         f.caminho[cardinality(f.caminho)] = 'acl_explicita_texto'
           and (f.valor #>> '{}') ~ '^(?:[A-Za-z0-9_-]+)?=[arwdDxtmXUCTcsA*]*/[A-Za-z0-9_-]+(?:, (?:[A-Za-z0-9_-]+)?=[arwdDxtmXUCTcsA*]*/[A-Za-z0-9_-]+)*$' as campo_acl
  from folhas f
  where jsonb_typeof(f.valor) = 'string'
),
-- PC1 · entrada do lexer (D-L1-7): só campos SQL cujo texto tem '--' ou '/*'; os demais seguem a R9 sem mudança.
pc1_entrada as (
  select t.id, t.caminho, t.original as texto
  from textos t
  where t.campo_sql and (position('--' in t.original) > 0 or position('/*' in t.original) > 0)
),
-- >>> PC1-C1 LEXER E1 (início)
-- Trecho gerado por build-pc1.py a partir de h3b-r10-e1/sombra-e1.sql §[1] (sha256 6771ac7d…): mesmas
-- expressões, nomes sb_* -> pc1_* e chave (id, caminho). Nesta etapa (C1) nenhuma CTE do motor o referencia.
pc1_lim(max_octetos, max_tokens, max_prof) as (values (262144, 50000, 64)),
pc1_ent as (
  select e.id, e.caminho, e.texto,
         e.texto is not null and octet_length(e.texto) <= (select l.max_octetos from pc1_lim l) as lexavel
  from pc1_entrada e
),
-- [1] LÉXICO. Um padrão por entrada e por leitura (on = standard_conforming_strings ligado, off = desligado).
-- As tags $tag$ presentes no texto viram alternativas próprias (sem retrorreferência). Alternância POSIX = maior
-- casamento; a alternativa final '.' garante cobertura contígua (todo caractere cai em algum token).
pc1_tag as (
  select e.id, e.caminho, e.texto,
         coalesce((select string_agg(distinct
                     E'\\$' || t.tag || E'\\$(?:[^$]|\\$(?!' || t.tag || E'\\$))*\\$' || t.tag || E'\\$', '|')
                   from (select m[1] as tag
                           from regexp_matches(e.texto, E'\\$((?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?)\\$', 'g') m) t
                   where t.tag <> 'function'), '') as alt_tags
  from pc1_ent e
  where e.lexavel
),
pc1_pad as (
  select t.id, t.caminho, t.texto, v.modo,
         '('
         || E'--[^\\n\\r]*'
         || E'|/\\*(?:[^*]|\\*+[^*/])*\\*+/'
         || E'|[Ee]''(?:[^''\\\\]|\\\\.|'''')*'''
         || E'|[Uu]&''(?:[^'']|'''')*'''
         || E'|[Uu]&"(?:[^"]|"")*"'
         || E'|[BbXx]''[^'']*'''
         || case v.modo when 'on' then E'|[Nn]?''(?:[^'']|'''')*'''
                        else E'|[Nn]?''(?:[^''\\\\]|\\\\.|'''')*''' end
         || case when t.alt_tags <> '' then '|' || t.alt_tags else '' end
         || E'|\\$function\\$'
         || E'|\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$'
         || E'|\\$[0-9]+'
         || E'|"(?:[^"]|"")*"'
         || E'|0[xX][0-9A-Fa-f_]+|0[oO][0-7_]+|0[bB][01_]+'
         || E'|[0-9][0-9_]*(?:[.][0-9_]*)?(?:[eE][+-]?[0-9]+)?|[.][0-9][0-9_]*(?:[eE][+-]?[0-9]+)?'
         -- identificador: '$' interno é aceito, menos quando começa o delimitador $function$ (corpo de função C/SQL
         -- colado ao delimitador, ex.: $function$pg_hmac$function$)
         || E'|[A-Za-z_\\u0080-\\U0010FFFF](?:[A-Za-z0-9_\\u0080-\\U0010FFFF]|\\$(?!function\\$))*'
         || E'|::|:=|=>|<>|!=|<=|>=|->>|->|#>>|#>|\\|\\||@>|<@|\\?\\||\\?&'
         || E'|[ \\t\\n\\r\\f\\v]+'
         || '|.)'
         -- grupo 2: literal, identificador entre aspas ou comentário SEM FECHAMENTO (vai até o fim do texto; só vence
         -- quando não há delimitador de fechamento, porque não pode atravessá-lo)
         || '|('
         || E'/\\*(?:[^*]|\\*+[^*/])*\\**$'
         || E'|[Ee]''(?:[^''\\\\]|\\\\.|'''')*\\\\?$'
         || E'|[Uu]&''(?:[^'']|'''')*$'
         || E'|[Uu]&"(?:[^"]|"")*$'
         || E'|[BbXx]''[^'']*$'
         || case v.modo when 'on' then E'|[Nn]?''(?:[^'']|'''')*$'
                        else E'|[Nn]?''(?:[^''\\\\]|\\\\.|'''')*\\\\?$' end
         || E'|"(?:[^"]|"")*$'
         || ')' as padrao
  from pc1_tag t
  cross join (values ('on'), ('off')) v(modo)
),
pc1_tok0 as (
  select p.id, p.caminho, p.modo, m.n::int as n, coalesce(m.t[1], m.t[2]) as tok, m.t[2] is not null as aberto
  from pc1_pad p
  cross join lateral regexp_matches(p.texto, p.padrao, 'g') with ordinality as m(t, n)
),
pc1_tok as materialized (
  select k.id, k.caminho, k.modo, k.n, k.tok,
         (sum(length(k.tok)) over (partition by k.id, k.caminho, k.modo order by k.n) - length(k.tok) + 1)::int as pos,
         case
           when k.aberto and k.tok ~ '^/' then 'erro_comentario'
           when k.aberto and k.tok ~ '^(?:[Uu]&)?"' then 'erro_ident_aberto'
           when k.aberto then 'erro_literal_aberto'
           when k.tok ~ E'^[ \\t\\n\\r\\f\\v]+$' then 'espaco'
           when k.tok ~ '^--' then 'comentario'
           when k.tok ~ '^/[*]' then 'comentario'
           when k.tok = '$function$' then 'delim_funcao'
           when k.tok ~ '^[$][0-9]+$' then 'parametro'
           when k.tok = '$' then 'erro_dolar'
           when k.tok ~ '^[$]'
                and length(k.tok) >= 2 * length(substring(k.tok from '^[$]([^$]*)[$]')) + 4
                and right(k.tok, length(substring(k.tok from '^[$]([^$]*)[$]')) + 2)
                    = '$' || substring(k.tok from '^[$]([^$]*)[$]') || '$' then 'literal_dolar'
           when k.tok ~ '^[$]' then 'erro_tag'
           when k.tok = '''' then 'erro_aspa'
           when k.tok ~ '^(?:[EeNnBbXx]|[Uu]&)?''' then 'literal'
           when k.tok ~ '^[Uu]&"' then 'ident_unicode'
           when k.tok = '"' then 'erro_aspas_duplas'
           when k.tok ~ '^"' then 'ident_aspas'
           when k.tok ~ '^[0-9.]' and k.tok ~ '[0-9]' then 'numero'
           when k.tok ~ E'^[A-Za-z_\\u0080-\\U0010FFFF]' then 'identificador'
           else 'operador'
         end as tipo
  from pc1_tok0 k
),
pc1_rec0 as (
  select t.id, t.caminho, t.modo, string_agg(t.tok, '' order by t.n) as junta, count(*) as tokens
  from pc1_tok t group by t.id, t.caminho, t.modo
),
pc1_rec as (
  select e.id, e.caminho, v.modo, coalesce(r.junta, '') = e.texto as reconstroi, coalesce(r.tokens, 0) as tokens
  from pc1_ent e
  cross join (values ('on'), ('off')) v(modo)
  left join pc1_rec0 r on r.id = e.id and r.caminho = e.caminho and r.modo = v.modo
  where e.lexavel
),
-- <<< PC1-C1 LEXER E1 (fim)
-- >>> PC1-C2 REGRAS PC-1r (início)
-- Gerado por build-pc1.py com c2sql.py: regras R3, R4, R4b, R5, R4e (versão do servidor), R4c, R4d, R7, R6v,
-- R6 da PC-1r (modelo pc1r_l1_ref.py) e varredura independente (D-L1-5). Saída: pc1_res. Nenhuma CTE da R9 a lê.
pc1_versao as (
  select current_setting('server_version_num')::int >= 170000 as v17
),
-- [C2.1] regras sobre os tokens da E1 (R3, R4, R4b, R5), comentários da E1 e saída candidata
pc1_e1a as (
  select t.id, t.caminho,
         bool_or(t.tipo like 'erro%') as erro,
         array_agg(t.tok order by t.n) filter (where t.modo = 'on') as ton,
         array_agg(t.tok order by t.n) filter (where t.modo = 'off') as toff,
         coalesce(bool_or(t.modo = 'on' and t.tipo = 'comentario' and left(t.tok, 2) = '/*' and position('/*' in substr(t.tok, 3)) > 0), false) as r4,
         coalesce(bool_or(t.modo = 'on' and t.tipo = 'comentario' and t.tok ~ E'\\$[A-Za-z0-9_\\u0080-\\U0010FFFF]*\\$'), false) as r4b,
         coalesce(bool_or(t.modo = 'on' and t.tipo = 'delim_funcao'), false) as tem_delim,
         coalesce(bool_or(t.modo = 'on' and t.tipo = 'literal_dolar' and (position('--' in t.tok) > 0 or position('/*' in t.tok) > 0)), false) as dol_com,
         count(*) filter (where t.modo = 'on' and t.tipo = 'comentario') as ncom,
         string_agg(case when t.tipo <> 'comentario' then t.tok when left(t.tok, 2) = '--' then E'-- comentário omitido' else E'/* comentário omitido */' end, '' order by t.n)
           filter (where t.modo = 'on') as saida,
         coalesce(array_agg((t.pos - 1) || ':' || (t.pos - 1 + length(t.tok)) order by t.pos) filter (where t.modo = 'on' and t.tipo = 'comentario'), '{}') as e1spans
  from pc1_tok t
  group by t.id, t.caminho
),
pc1_c2b as (
  select e.id, e.caminho, e.texto, e.caminho[cardinality(e.caminho)] = 'definicao' as defin, a.ncom, a.saida, a.e1spans,
         case
           when not e.lexavel
                or exists (select 1 from pc1_rec r where r.id = e.id and r.caminho = e.caminho and r.tokens > (select l.max_tokens from pc1_lim l))
                or a.erro or a.ton is distinct from a.toff then 'R3'
           when a.r4 then 'R4'
           when a.r4b then 'R4b'
           when e.caminho[cardinality(e.caminho)] = 'definicao' and not a.tem_delim and a.dol_com then 'R5'
         end as pre
  from pc1_ent e
  left join pc1_e1a a on a.id = e.id and a.caminho = e.caminho
),
-- [C2.2] varredura independente (D-L1-5): original ('o') e saída candidata ('s'), nos dois modos
pc1_sjob as (
  select b.id, b.caminho, 'o'::text as fonte, v.modo, b.defin, 0::bigint as base, b.texto
  from pc1_c2b b cross join (values ('on'), ('off')) v(modo) where b.pre is null
  union all
  select b.id, b.caminho, 's'::text, v.modo, b.defin, 0::bigint, b.saida
  from pc1_c2b b cross join (values ('on'), ('off')) v(modo) where b.pre is null and b.ncom > 0
),
pc1_s0_pad as (
  select j.id, j.caminho, j.fonte, j.modo, j.defin, j.base, j.texto,
         position('/*' in j.texto) > 0 and position('/*' in substr(j.texto, position('/*' in j.texto) + 2)) > 0 as multi,
         case when not (select v.v17 from pc1_versao v) and j.modo = 'on' then E'(--[^\\n\\r]*|/\\*(?:[^*]|\\*+[^*/])*\\*+/|[Ee]''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Uu]&''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[BbXx]''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[Nn]?''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|(?:[Uu]&)?"(?:[^"]|"")*"|\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$|\\$[0-9]+[A-Za-z_\\u0080-\\U0010FFFF]|\\$[0-9]+|[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+|(?:[0-9](?:_?[0-9])*(?:\\.(?:[0-9](?:_?[0-9])*)?)?|\\.[0-9](?:_?[0-9])*)[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[ \\t\\n\\r\\f]+|.' || coalesce((select string_agg(distinct E'|\\$' || q.p || E'\\$(?:[^$]|\\$(?!' || q.p || E'\\$))*\\$' || q.p || E'\\$', '')
                    from (select s.p, s.k, count(*) over () as n from regexp_split_to_table(j.texto, E'\\$') with ordinality s(p, k)) q
                    where q.k > 1 and q.k < q.n and q.p ~ E'^(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?$'), '') || E')|(/\\*(?:[^*]|\\*+[^*/])*\\**$|[Ee]''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Uu]&''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[BbXx]''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[Nn]?''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|(?:[Uu]&)?"(?:[^"]|"")*$)'
              when not (select v.v17 from pc1_versao v) and j.modo = 'off' then E'(--[^\\n\\r]*|/\\*(?:[^*]|\\*+[^*/])*\\*+/|[Ee]''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Nn]?''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Uu]&''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[BbXx]''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|(?:[Uu]&)?"(?:[^"]|"")*"|\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$|\\$[0-9]+[A-Za-z_\\u0080-\\U0010FFFF]|\\$[0-9]+|[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+|(?:[0-9](?:_?[0-9])*(?:\\.(?:[0-9](?:_?[0-9])*)?)?|\\.[0-9](?:_?[0-9])*)[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[ \\t\\n\\r\\f]+|.' || coalesce((select string_agg(distinct E'|\\$' || q.p || E'\\$(?:[^$]|\\$(?!' || q.p || E'\\$))*\\$' || q.p || E'\\$', '')
                    from (select s.p, s.k, count(*) over () as n from regexp_split_to_table(j.texto, E'\\$') with ordinality s(p, k)) q
                    where q.k > 1 and q.k < q.n and q.p ~ E'^(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?$'), '') || E')|(/\\*(?:[^*]|\\*+[^*/])*\\**$|[Ee]''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Nn]?''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Uu]&''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[BbXx]''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|(?:[Uu]&)?"(?:[^"]|"")*$)'
              when (select v.v17 from pc1_versao v) and j.modo = 'on' then E'(--[^\\n\\r]*|/\\*(?:[^*]|\\*+[^*/])*\\*+/|[Ee]''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Uu]&''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[BbXx]''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[Nn]?''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|(?:[Uu]&)?"(?:[^"]|"")*"|\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$|\\$[0-9]+[A-Za-z_\\u0080-\\U0010FFFF]|\\$[0-9]+|[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+|(?:[0-9](?:_?[0-9])*(?:\\.(?:[0-9](?:_?[0-9])*)?)?|\\.[0-9](?:_?[0-9])*)[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[ \\t\\n\\r\\f\\v]+|.' || coalesce((select string_agg(distinct E'|\\$' || q.p || E'\\$(?:[^$]|\\$(?!' || q.p || E'\\$))*\\$' || q.p || E'\\$', '')
                    from (select s.p, s.k, count(*) over () as n from regexp_split_to_table(j.texto, E'\\$') with ordinality s(p, k)) q
                    where q.k > 1 and q.k < q.n and q.p ~ E'^(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?$'), '') || E')|(/\\*(?:[^*]|\\*+[^*/])*\\**$|[Ee]''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Uu]&''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[BbXx]''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[Nn]?''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|(?:[Uu]&)?"(?:[^"]|"")*$)'
              when (select v.v17 from pc1_versao v) and j.modo = 'off' then E'(--[^\\n\\r]*|/\\*(?:[^*]|\\*+[^*/])*\\*+/|[Ee]''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Nn]?''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Uu]&''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[BbXx]''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|(?:[Uu]&)?"(?:[^"]|"")*"|\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$|\\$[0-9]+[A-Za-z_\\u0080-\\U0010FFFF]|\\$[0-9]+|[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+|(?:[0-9](?:_?[0-9])*(?:\\.(?:[0-9](?:_?[0-9])*)?)?|\\.[0-9](?:_?[0-9])*)[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[ \\t\\n\\r\\f\\v]+|.' || coalesce((select string_agg(distinct E'|\\$' || q.p || E'\\$(?:[^$]|\\$(?!' || q.p || E'\\$))*\\$' || q.p || E'\\$', '')
                    from (select s.p, s.k, count(*) over () as n from regexp_split_to_table(j.texto, E'\\$') with ordinality s(p, k)) q
                    where q.k > 1 and q.k < q.n and q.p ~ E'^(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?$'), '') || E')|(/\\*(?:[^*]|\\*+[^*/])*\\**$|[Ee]''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Nn]?''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Uu]&''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[BbXx]''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|(?:[Uu]&)?"(?:[^"]|"")*$)' end as padrao
  from pc1_sjob j
),
pc1_s0_seg as (
  select p.id, p.caminho, p.fonte, p.modo, p.defin, p.base, p.texto, p.multi, p.padrao, 1 as o, x.c::int as c, x.e::int as e
  from pc1_s0_pad p cross join lateral (select n.c, w.e
    from (select min(q.p) as c
            from (select 1 + sum(length(coalesce(m.t[1], m.t[2]))) over (order by m.k) - length(coalesce(m.t[1], m.t[2])) as p, m.t
                    from regexp_matches(case when p.multi then substr(p.texto, 1) else '' end, p.padrao, 'g') with ordinality m(t, k)) q
           where left(q.t[1], 2) = '/*' and position('/*' in substr(q.t[1], 3)) > 0) n
    left join lateral (
      select min(z.p) as e
      from (select n.c + sum(length(m.t[1])) over (order by m.k) as p,
                   sum(case m.t[1] when '/*' then 1 when '*/' then -1 else 0 end) over (order by m.k) as d
              from regexp_matches(substr(p.texto, n.c::int), E'(/\\*|\\*/|[^/*]+|.)', 'g') with ordinality m(t, k)) z
      where z.d = 0) w on n.c is not null) x
  union all
  select s.id, s.caminho, s.fonte, s.modo, s.defin, s.base, s.texto, s.multi, s.padrao, s.e, x.c::int, x.e::int
  from pc1_s0_seg s cross join lateral (select n.c, w.e
    from (select min(q.p) as c
            from (select s.e + sum(length(coalesce(m.t[1], m.t[2]))) over (order by m.k) - length(coalesce(m.t[1], m.t[2])) as p, m.t
                    from regexp_matches(case when s.multi then substr(s.texto, s.e) else '' end, s.padrao, 'g') with ordinality m(t, k)) q
           where left(q.t[1], 2) = '/*' and position('/*' in substr(q.t[1], 3)) > 0) n
    left join lateral (
      select min(z.p) as e
      from (select n.c + sum(length(m.t[1])) over (order by m.k) as p,
                   sum(case m.t[1] when '/*' then 1 when '*/' then -1 else 0 end) over (order by m.k) as d
              from regexp_matches(substr(s.texto, n.c::int), E'(/\\*|\\*/|[^/*]+|.)', 'g') with ordinality m(t, k)) z
      where z.d = 0) w on n.c is not null) x
  where s.e is not null
),
pc1_s0_tk as (
  select s.id, s.caminho, s.fonte, s.modo, s.defin, s.base, q.p, q.tok, q.aberto
  from pc1_s0_seg s cross join lateral (
    select s.o + sum(length(coalesce(m.t[1], m.t[2]))) over (order by m.k) - length(coalesce(m.t[1], m.t[2])) as p, coalesce(m.t[1], m.t[2]) as tok, m.t[2] is not null as aberto
    from regexp_matches(case when s.o = 1 then s.texto else substr(s.texto, s.o) end, s.padrao, 'g') with ordinality m(t, k)) q
  where s.c is null or q.p < s.c
  union all
  select s.id, s.caminho, s.fonte, s.modo, s.defin, s.base, s.c, case when s.e is null then substr(s.texto, s.c) else substr(s.texto, s.c, (s.e - s.c)::int) end, s.e is null
  from pc1_s0_seg s where s.c is not null
),
pc1_s0_cl as (
  select t.id, t.caminho, t.fonte, t.modo, t.defin, t.base + t.p - 1 as a, t.tok,
         case
           when t.aberto and left(t.tok, 2) = '/*' then 'R4c'
           when t.modo = 'off' and t.tok ~ E'^[Uu]&''' then 'R4e'
           when t.aberto then 'R4c'
           when t.tok in ('''', '"') then 'R4c'
           when t.tok = E'\x0b' and not (select v.v17 from pc1_versao v) then 'R4e'
           when t.tok ~ E'^[0-9]|^[.][0-9]' and t.tok !~ E'^(?:[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+)$' then 'R4e'
           when t.tok ~ E'^[$][0-9]+[^0-9]' then 'R4e'
           when t.tok ~ E'^\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$$' then 'R4c'
           when (t.tok ~ E'^[Ee]''' or (t.modo = 'off' and t.tok ~ E'^[Nn]?'''))
                and replace(t.tok, E'\\\\', '') ~ E'[\\\\][uU]' then 'R4e'
           when t.tok ~ E'^[Uu]&''' and position(E'\\' in regexp_replace(t.tok, E'\\\\(?:[0-9A-Fa-f]{4}|\\+[0-9A-Fa-f]{6}|\\\\)', '', 'g')) > 0 then 'R4e'
           when t.tok in ('""', 'U&""', 'u&""') then 'R4e'
           when t.tok ~ E'^[Uu][Ee][Ssſ][Cc][Aa][Pp][Ee]$' then 'R4e'
         end as err,
         case
           when t.tok ~ E'^[ \\t\\n\\r\\f\\v]' then 'esp'
           when left(t.tok, 2) in ('--', '/*') then 'com'
           when t.tok ~ E'^(?:[EeNnBbXx]|[Uu]&)?''' then 'lit'
           when t.tok ~ E'^(?:[Uu]&)?"' then 'qid'
           when t.tok ~ E'^[$][^0-9]' and length(t.tok) > 1 then 'dol'
           else 'cod'
         end as kind
  from pc1_s0_tk t
),
-- corpo de função: literal dólar precedido de AS (nível de topo de 'definicao') é varrido como código
pc1_s0x as (
  select c.*, lag(c.tok) over (partition by c.id, c.caminho, c.fonte, c.modo order by c.a) as ant
  from pc1_s0_cl c where c.kind not in ('esp', 'com')
),
pc1_s0y as (
  select x.*, length(substring(x.tok from E'^[$]([^$]*)[$]')) + 2 as lt,
         x.kind = 'dol' and x.err is null and x.defin and coalesce(x.ant ~ E'^[Aa][Ssſ]$', false) as corpo
  from pc1_s0x x
),
pc1_sjob1 as (
  select y.id, y.caminho, y.fonte, y.modo, false as defin, y.a + y.lt as base, substr(y.tok, y.lt + 1, length(y.tok) - 2 * y.lt) as texto
  from pc1_s0y y where y.corpo
),
pc1_s1_pad as (
  select j.id, j.caminho, j.fonte, j.modo, j.defin, j.base, j.texto,
         position('/*' in j.texto) > 0 and position('/*' in substr(j.texto, position('/*' in j.texto) + 2)) > 0 as multi,
         case when not (select v.v17 from pc1_versao v) and j.modo = 'on' then E'(--[^\\n\\r]*|/\\*(?:[^*]|\\*+[^*/])*\\*+/|[Ee]''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Uu]&''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[BbXx]''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[Nn]?''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|(?:[Uu]&)?"(?:[^"]|"")*"|\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$|\\$[0-9]+[A-Za-z_\\u0080-\\U0010FFFF]|\\$[0-9]+|[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+|(?:[0-9](?:_?[0-9])*(?:\\.(?:[0-9](?:_?[0-9])*)?)?|\\.[0-9](?:_?[0-9])*)[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[ \\t\\n\\r\\f]+|.' || coalesce((select string_agg(distinct E'|\\$' || q.p || E'\\$(?:[^$]|\\$(?!' || q.p || E'\\$))*\\$' || q.p || E'\\$', '')
                    from (select s.p, s.k, count(*) over () as n from regexp_split_to_table(j.texto, E'\\$') with ordinality s(p, k)) q
                    where q.k > 1 and q.k < q.n and q.p ~ E'^(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?$'), '') || E')|(/\\*(?:[^*]|\\*+[^*/])*\\**$|[Ee]''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Uu]&''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[BbXx]''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[Nn]?''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|(?:[Uu]&)?"(?:[^"]|"")*$)'
              when not (select v.v17 from pc1_versao v) and j.modo = 'off' then E'(--[^\\n\\r]*|/\\*(?:[^*]|\\*+[^*/])*\\*+/|[Ee]''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Nn]?''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Uu]&''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[BbXx]''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|(?:[Uu]&)?"(?:[^"]|"")*"|\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$|\\$[0-9]+[A-Za-z_\\u0080-\\U0010FFFF]|\\$[0-9]+|[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+|(?:[0-9](?:_?[0-9])*(?:\\.(?:[0-9](?:_?[0-9])*)?)?|\\.[0-9](?:_?[0-9])*)[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[ \\t\\n\\r\\f]+|.' || coalesce((select string_agg(distinct E'|\\$' || q.p || E'\\$(?:[^$]|\\$(?!' || q.p || E'\\$))*\\$' || q.p || E'\\$', '')
                    from (select s.p, s.k, count(*) over () as n from regexp_split_to_table(j.texto, E'\\$') with ordinality s(p, k)) q
                    where q.k > 1 and q.k < q.n and q.p ~ E'^(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?$'), '') || E')|(/\\*(?:[^*]|\\*+[^*/])*\\**$|[Ee]''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Nn]?''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Uu]&''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[BbXx]''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|(?:[Uu]&)?"(?:[^"]|"")*$)'
              when (select v.v17 from pc1_versao v) and j.modo = 'on' then E'(--[^\\n\\r]*|/\\*(?:[^*]|\\*+[^*/])*\\*+/|[Ee]''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Uu]&''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[BbXx]''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[Nn]?''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|(?:[Uu]&)?"(?:[^"]|"")*"|\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$|\\$[0-9]+[A-Za-z_\\u0080-\\U0010FFFF]|\\$[0-9]+|[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+|(?:[0-9](?:_?[0-9])*(?:\\.(?:[0-9](?:_?[0-9])*)?)?|\\.[0-9](?:_?[0-9])*)[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[ \\t\\n\\r\\f\\v]+|.' || coalesce((select string_agg(distinct E'|\\$' || q.p || E'\\$(?:[^$]|\\$(?!' || q.p || E'\\$))*\\$' || q.p || E'\\$', '')
                    from (select s.p, s.k, count(*) over () as n from regexp_split_to_table(j.texto, E'\\$') with ordinality s(p, k)) q
                    where q.k > 1 and q.k < q.n and q.p ~ E'^(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?$'), '') || E')|(/\\*(?:[^*]|\\*+[^*/])*\\**$|[Ee]''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Uu]&''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[BbXx]''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[Nn]?''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|(?:[Uu]&)?"(?:[^"]|"")*$)'
              when (select v.v17 from pc1_versao v) and j.modo = 'off' then E'(--[^\\n\\r]*|/\\*(?:[^*]|\\*+[^*/])*\\*+/|[Ee]''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Nn]?''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Uu]&''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[BbXx]''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|(?:[Uu]&)?"(?:[^"]|"")*"|\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$|\\$[0-9]+[A-Za-z_\\u0080-\\U0010FFFF]|\\$[0-9]+|[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+|(?:[0-9](?:_?[0-9])*(?:\\.(?:[0-9](?:_?[0-9])*)?)?|\\.[0-9](?:_?[0-9])*)[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[ \\t\\n\\r\\f\\v]+|.' || coalesce((select string_agg(distinct E'|\\$' || q.p || E'\\$(?:[^$]|\\$(?!' || q.p || E'\\$))*\\$' || q.p || E'\\$', '')
                    from (select s.p, s.k, count(*) over () as n from regexp_split_to_table(j.texto, E'\\$') with ordinality s(p, k)) q
                    where q.k > 1 and q.k < q.n and q.p ~ E'^(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?$'), '') || E')|(/\\*(?:[^*]|\\*+[^*/])*\\**$|[Ee]''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Nn]?''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Uu]&''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[BbXx]''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|(?:[Uu]&)?"(?:[^"]|"")*$)' end as padrao
  from pc1_sjob1 j
),
pc1_s1_seg as (
  select p.id, p.caminho, p.fonte, p.modo, p.defin, p.base, p.texto, p.multi, p.padrao, 1 as o, x.c::int as c, x.e::int as e
  from pc1_s1_pad p cross join lateral (select n.c, w.e
    from (select min(q.p) as c
            from (select 1 + sum(length(coalesce(m.t[1], m.t[2]))) over (order by m.k) - length(coalesce(m.t[1], m.t[2])) as p, m.t
                    from regexp_matches(case when p.multi then substr(p.texto, 1) else '' end, p.padrao, 'g') with ordinality m(t, k)) q
           where left(q.t[1], 2) = '/*' and position('/*' in substr(q.t[1], 3)) > 0) n
    left join lateral (
      select min(z.p) as e
      from (select n.c + sum(length(m.t[1])) over (order by m.k) as p,
                   sum(case m.t[1] when '/*' then 1 when '*/' then -1 else 0 end) over (order by m.k) as d
              from regexp_matches(substr(p.texto, n.c::int), E'(/\\*|\\*/|[^/*]+|.)', 'g') with ordinality m(t, k)) z
      where z.d = 0) w on n.c is not null) x
  union all
  select s.id, s.caminho, s.fonte, s.modo, s.defin, s.base, s.texto, s.multi, s.padrao, s.e, x.c::int, x.e::int
  from pc1_s1_seg s cross join lateral (select n.c, w.e
    from (select min(q.p) as c
            from (select s.e + sum(length(coalesce(m.t[1], m.t[2]))) over (order by m.k) - length(coalesce(m.t[1], m.t[2])) as p, m.t
                    from regexp_matches(case when s.multi then substr(s.texto, s.e) else '' end, s.padrao, 'g') with ordinality m(t, k)) q
           where left(q.t[1], 2) = '/*' and position('/*' in substr(q.t[1], 3)) > 0) n
    left join lateral (
      select min(z.p) as e
      from (select n.c + sum(length(m.t[1])) over (order by m.k) as p,
                   sum(case m.t[1] when '/*' then 1 when '*/' then -1 else 0 end) over (order by m.k) as d
              from regexp_matches(substr(s.texto, n.c::int), E'(/\\*|\\*/|[^/*]+|.)', 'g') with ordinality m(t, k)) z
      where z.d = 0) w on n.c is not null) x
  where s.e is not null
),
pc1_s1_tk as (
  select s.id, s.caminho, s.fonte, s.modo, s.defin, s.base, q.p, q.tok, q.aberto
  from pc1_s1_seg s cross join lateral (
    select s.o + sum(length(coalesce(m.t[1], m.t[2]))) over (order by m.k) - length(coalesce(m.t[1], m.t[2])) as p, coalesce(m.t[1], m.t[2]) as tok, m.t[2] is not null as aberto
    from regexp_matches(case when s.o = 1 then s.texto else substr(s.texto, s.o) end, s.padrao, 'g') with ordinality m(t, k)) q
  where s.c is null or q.p < s.c
  union all
  select s.id, s.caminho, s.fonte, s.modo, s.defin, s.base, s.c, case when s.e is null then substr(s.texto, s.c) else substr(s.texto, s.c, (s.e - s.c)::int) end, s.e is null
  from pc1_s1_seg s where s.c is not null
),
pc1_s1_cl as (
  select t.id, t.caminho, t.fonte, t.modo, t.defin, t.base + t.p - 1 as a, t.tok,
         case
           when t.aberto and left(t.tok, 2) = '/*' then 'R4c'
           when t.modo = 'off' and t.tok ~ E'^[Uu]&''' then 'R4e'
           when t.aberto then 'R4c'
           when t.tok in ('''', '"') then 'R4c'
           when t.tok = E'\x0b' and not (select v.v17 from pc1_versao v) then 'R4e'
           when t.tok ~ E'^[0-9]|^[.][0-9]' and t.tok !~ E'^(?:[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+)$' then 'R4e'
           when t.tok ~ E'^[$][0-9]+[^0-9]' then 'R4e'
           when t.tok ~ E'^\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$$' then 'R4c'
           when (t.tok ~ E'^[Ee]''' or (t.modo = 'off' and t.tok ~ E'^[Nn]?'''))
                and replace(t.tok, E'\\\\', '') ~ E'[\\\\][uU]' then 'R4e'
           when t.tok ~ E'^[Uu]&''' and position(E'\\' in regexp_replace(t.tok, E'\\\\(?:[0-9A-Fa-f]{4}|\\+[0-9A-Fa-f]{6}|\\\\)', '', 'g')) > 0 then 'R4e'
           when t.tok in ('""', 'U&""', 'u&""') then 'R4e'
           when t.tok ~ E'^[Uu][Ee][Ssſ][Cc][Aa][Pp][Ee]$' then 'R4e'
         end as err,
         case
           when t.tok ~ E'^[ \\t\\n\\r\\f\\v]' then 'esp'
           when left(t.tok, 2) in ('--', '/*') then 'com'
           when t.tok ~ E'^(?:[EeNnBbXx]|[Uu]&)?''' then 'lit'
           when t.tok ~ E'^(?:[Uu]&)?"' then 'qid'
           when t.tok ~ E'^[$][^0-9]' and length(t.tok) > 1 then 'dlit'
           else 'cod'
         end as kind
  from pc1_s1_tk t
),
pc1_sall as (
  select c.id, c.caminho, c.fonte, c.modo, c.a, c.tok, c.err, case c.kind when 'dol' then 'dlit' else c.kind end as kind
  from pc1_s0_cl c
  where not exists (select 1 from pc1_s0y y where y.corpo and y.id = c.id and y.caminho = c.caminho and y.fonte = c.fonte and y.modo = c.modo and y.a = c.a)
  union all
  select y.id, y.caminho, y.fonte, y.modo, y.a, left(y.tok, y.lt), null, 'dabre' from pc1_s0y y where y.corpo
  union all
  select y.id, y.caminho, y.fonte, y.modo, y.a + length(y.tok) - y.lt, right(y.tok, y.lt), null, 'dfecha' from pc1_s0y y where y.corpo
  union all
  select c.id, c.caminho, c.fonte, c.modo, c.a, c.tok, c.err, c.kind from pc1_s1_cl c
),
-- comentários dentro da continuação de literal (com_cont)
pc1_scc as (
  select s.id, s.caminho, s.fonte, s.modo, s.a + q.p - 1 as a, q.tok
  from pc1_sall s cross join lateral (
    select sum(length(m.t[1])) over (order by m.k) - length(m.t[1]) + 1 as p, m.t[1] as tok
    from regexp_matches(s.tok, case when s.tok ~ E'^[Ee]''' or (s.modo = 'off' and s.tok ~ E'^[Nn]?''')
                                    then E'((?:[EeNnBbXx]|[Uu]&)?''(?:[^''\\\\]|\\\\.|'''')*''|--[^\\n\\r]*|.)' else E'((?:[EeNnBbXx]|[Uu]&)?''(?:[^'']|'''')*''|--[^\\n\\r]*|.)' end, 'g') with ordinality m(t, k)) q
  where s.kind = 'lit' and s.err is null and position('--' in s.tok) > 0 and left(q.tok, 2) = '--'
),
pc1_sres as (
  select j.id, j.caminho, j.fonte, j.modo,
         (select s.err from pc1_sall s where s.id = j.id and s.caminho = j.caminho and s.fonte = j.fonte and s.modo = j.modo and s.err is not null
           order by s.a limit 1) as err,
         coalesce((select array_agg(z.a || ':' || (z.a + length(z.tok)) order by z.a)
                     from (select s.a, s.tok from pc1_sall s where s.id = j.id and s.caminho = j.caminho and s.fonte = j.fonte and s.modo = j.modo and s.kind = 'com'
                           union all
                           select c.a, c.tok from pc1_scc c where c.id = j.id and c.caminho = j.caminho and c.fonte = j.fonte and c.modo = j.modo) z), '{}') as spans,
         exists (select 1 from pc1_scc c where c.id = j.id and c.caminho = j.caminho and c.fonte = j.fonte and c.modo = j.modo) as cc,
         coalesce((select array_agg(s.kind || ':' || s.tok order by s.a) from pc1_sall s
                    where s.id = j.id and s.caminho = j.caminho and s.fonte = j.fonte and s.modo = j.modo and s.kind not in ('esp', 'com')), '{}') as naocom,
         coalesce((select bool_and(s.tok in (E'-- comentário omitido', E'/* comentário omitido */')) from pc1_sall s
                    where s.id = j.id and s.caminho = j.caminho and s.fonte = j.fonte and s.modo = j.modo and s.kind = 'com'), true) as comok
  from pc1_sjob j
),
-- [C2.3] decisão (ordem do modelo pc1r_l1_ref.py)
pc1_res as (
  select b.id, b.caminho,
         case when r.regra in ('R7') then 'INALTERADO_PC1' when r.regra = 'R6' then 'MASCARADO_PC1' else 'OMITIDO_PC1' end as estado,
         r.regra,
         case r.regra when 'R7' then b.texto when 'R6' then b.saida else E'[omitido: comentário sem delimitação segura]' end as saida,
         case r.regra when 'R7' then 0 when 'R6' then b.ncom end as cm
  from pc1_c2b b
  left join pc1_sres o1 on o1.id = b.id and o1.caminho = b.caminho and o1.fonte = 'o' and o1.modo = 'on'
  left join pc1_sres o2 on o2.id = b.id and o2.caminho = b.caminho and o2.fonte = 'o' and o2.modo = 'off'
  left join pc1_sres s1 on s1.id = b.id and s1.caminho = b.caminho and s1.fonte = 's' and s1.modo = 'on'
  left join pc1_sres s2 on s2.id = b.id and s2.caminho = b.caminho and s2.fonte = 's' and s2.modo = 'off'
  cross join lateral (select case
           when b.pre is not null then b.pre
           when coalesce(o1.err, o2.err) is not null then coalesce(o1.err, o2.err)
           when o1.spans <> b.e1spans or o2.spans <> b.e1spans then 'R4c'
           when o1.cc or o2.cc then 'R4d'
           when b.ncom = 0 then 'R7'
           when array(select m[1] from regexp_matches(b.saida, E'(\\$[A-Za-z0-9_\\u0080-\\U0010FFFF]*\\$)', 'g') m) <> array(select m[1] from regexp_matches(b.texto, E'(\\$[A-Za-z0-9_\\u0080-\\U0010FFFF]*\\$)', 'g') m)
                or s1.err is not null or s2.err is not null
                or o1.naocom <> s1.naocom or o2.naocom <> s2.naocom
                or not s1.comok or not s2.comok or s1.cc or s2.cc then 'R6v'
           else 'R6' end as regra) r
),
-- <<< PC1-C2 REGRAS PC-1r (fim)
-- >>> PC1-C3 LIGAÇÃO PROVISÓRIA (início)
-- Saída da cadeia da R9 sobre sem_comentarios(original). Em C3 era VAZIA; em C4 lê seguros_r9 (ligação real).
pc1_i2_cadeia as (
  select s.id, s.caminho, s.texto_seguro as saida_cadeia
  from seguros_r9 s
  join pc1_res p on p.id = s.id and p.caminho = s.caminho
  where p.estado = 'MASCARADO_PC1'
),
-- <<< PC1-C3 LIGAÇÃO PROVISÓRIA (fim)
-- >>> PC1-C3 REINSERÇÃO PC1-I2 (início)
-- Gerado por build-pc1.py com c3sql.py: PC1-I2 (sem_comentarios, alinhamento U1/U2, inserção P1/P2, verificação
-- V1/V2/V3). Saída: pc1_i2_res. Nenhuma CTE da R9 a lê.
pc1_i2_ent as (
  select r.id, r.caminho, e.texto, r.caminho[cardinality(r.caminho)] = 'definicao' as defin
  from pc1_res r join pc1_entrada e on e.id = r.id and e.caminho = r.caminho
  where r.estado = 'MASCARADO_PC1'
),
-- [C3.1] sem_comentarios(original): linha -> '' (ou ' ' logo depois de CR); bloco -> ' ' se a saída não termina em espaço
pc1_i2_t0 as (
  select t.id, t.caminho, t.n, t.tok, t.tipo = 'comentario' as com,
         sum(case when t.tipo <> 'comentario' then 1 else 0 end) over (partition by t.id, t.caminho order by t.n) as run
  from pc1_tok t
  where t.modo = 'on' and exists (select 1 from pc1_i2_ent i where i.id = t.id and i.caminho = t.caminho)
),
pc1_i2_t1 as (
  select x.*, coalesce(max(case when not x.com then right(x.tok, 1) end) over (partition by x.id, x.caminho, x.run), '') as ult
  from pc1_i2_t0 x
),
pc1_i2_t2 as (
  select y.*, y.com and ((left(y.tok, 2) <> '--' and y.ult not in (' ', E'\t', E'\n', E'\r')) or (left(y.tok, 2) = '--' and y.ult = E'\r')) as poe
  from pc1_i2_t1 y
),
pc1_i2_semc as (
  select z.id, z.caminho,
         string_agg(case when not z.com then z.tok when z.poe and z.rk = 1 then ' ' else '' end, '' order by z.n) as sem
  from (select w.*, row_number() over (partition by w.id, w.caminho, w.run, w.poe order by w.n) as rk from pc1_i2_t2 w) z
  group by z.id, z.caminho
),
-- [C3.2] textos a lexar: sem_comentarios ('#s') e saída da cadeia ('#c')
pc1i_entrada as (
  select s.id, s.caminho || array['#s'] as caminho, s.sem as texto
  from pc1_i2_semc s join pc1_i2_cadeia c on c.id = s.id and c.caminho = s.caminho
  where c.saida_cadeia not like '[omitido: %'
  union all
  select c.id, c.caminho || array['#c'], c.saida_cadeia
  from pc1_i2_cadeia c join pc1_i2_ent i on i.id = c.id and i.caminho = c.caminho
  where c.saida_cadeia not like '[omitido: %'
),
-- >>> cópia mecânica do lexer E1 de C1 (pc1_* -> pc1i_*)
pc1i_lim(max_octetos, max_tokens, max_prof) as (values (262144, 50000, 64)),
pc1i_ent as (
  select e.id, e.caminho, e.texto,
         e.texto is not null and octet_length(e.texto) <= (select l.max_octetos from pc1i_lim l) as lexavel
  from pc1i_entrada e
),
-- [1] LÉXICO. Um padrão por entrada e por leitura (on = standard_conforming_strings ligado, off = desligado).
-- As tags $tag$ presentes no texto viram alternativas próprias (sem retrorreferência). Alternância POSIX = maior
-- casamento; a alternativa final '.' garante cobertura contígua (todo caractere cai em algum token).
pc1i_tag as (
  select e.id, e.caminho, e.texto,
         coalesce((select string_agg(distinct
                     E'\\$' || t.tag || E'\\$(?:[^$]|\\$(?!' || t.tag || E'\\$))*\\$' || t.tag || E'\\$', '|')
                   from (select m[1] as tag
                           from regexp_matches(e.texto, E'\\$((?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?)\\$', 'g') m) t
                   where t.tag <> 'function'), '') as alt_tags
  from pc1i_ent e
  where e.lexavel
),
pc1i_pad as (
  select t.id, t.caminho, t.texto, v.modo,
         '('
         || E'--[^\\n\\r]*'
         || E'|/\\*(?:[^*]|\\*+[^*/])*\\*+/'
         || E'|[Ee]''(?:[^''\\\\]|\\\\.|'''')*'''
         || E'|[Uu]&''(?:[^'']|'''')*'''
         || E'|[Uu]&"(?:[^"]|"")*"'
         || E'|[BbXx]''[^'']*'''
         || case v.modo when 'on' then E'|[Nn]?''(?:[^'']|'''')*'''
                        else E'|[Nn]?''(?:[^''\\\\]|\\\\.|'''')*''' end
         || case when t.alt_tags <> '' then '|' || t.alt_tags else '' end
         || E'|\\$function\\$'
         || E'|\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$'
         || E'|\\$[0-9]+'
         || E'|"(?:[^"]|"")*"'
         || E'|0[xX][0-9A-Fa-f_]+|0[oO][0-7_]+|0[bB][01_]+'
         || E'|[0-9][0-9_]*(?:[.][0-9_]*)?(?:[eE][+-]?[0-9]+)?|[.][0-9][0-9_]*(?:[eE][+-]?[0-9]+)?'
         -- identificador: '$' interno é aceito, menos quando começa o delimitador $function$ (corpo de função C/SQL
         -- colado ao delimitador, ex.: $function$pg_hmac$function$)
         || E'|[A-Za-z_\\u0080-\\U0010FFFF](?:[A-Za-z0-9_\\u0080-\\U0010FFFF]|\\$(?!function\\$))*'
         || E'|::|:=|=>|<>|!=|<=|>=|->>|->|#>>|#>|\\|\\||@>|<@|\\?\\||\\?&'
         || E'|[ \\t\\n\\r\\f\\v]+'
         || '|.)'
         -- grupo 2: literal, identificador entre aspas ou comentário SEM FECHAMENTO (vai até o fim do texto; só vence
         -- quando não há delimitador de fechamento, porque não pode atravessá-lo)
         || '|('
         || E'/\\*(?:[^*]|\\*+[^*/])*\\**$'
         || E'|[Ee]''(?:[^''\\\\]|\\\\.|'''')*\\\\?$'
         || E'|[Uu]&''(?:[^'']|'''')*$'
         || E'|[Uu]&"(?:[^"]|"")*$'
         || E'|[BbXx]''[^'']*$'
         || case v.modo when 'on' then E'|[Nn]?''(?:[^'']|'''')*$'
                        else E'|[Nn]?''(?:[^''\\\\]|\\\\.|'''')*\\\\?$' end
         || E'|"(?:[^"]|"")*$'
         || ')' as padrao
  from pc1i_tag t
  cross join (values ('on'), ('off')) v(modo)
),
pc1i_tok0 as (
  select p.id, p.caminho, p.modo, m.n::int as n, coalesce(m.t[1], m.t[2]) as tok, m.t[2] is not null as aberto
  from pc1i_pad p
  cross join lateral regexp_matches(p.texto, p.padrao, 'g') with ordinality as m(t, n)
),
pc1i_tok as materialized (
  select k.id, k.caminho, k.modo, k.n, k.tok,
         (sum(length(k.tok)) over (partition by k.id, k.caminho, k.modo order by k.n) - length(k.tok) + 1)::int as pos,
         case
           when k.aberto and k.tok ~ '^/' then 'erro_comentario'
           when k.aberto and k.tok ~ '^(?:[Uu]&)?"' then 'erro_ident_aberto'
           when k.aberto then 'erro_literal_aberto'
           when k.tok ~ E'^[ \\t\\n\\r\\f\\v]+$' then 'espaco'
           when k.tok ~ '^--' then 'comentario'
           when k.tok ~ '^/[*]' then 'comentario'
           when k.tok = '$function$' then 'delim_funcao'
           when k.tok ~ '^[$][0-9]+$' then 'parametro'
           when k.tok = '$' then 'erro_dolar'
           when k.tok ~ '^[$]'
                and length(k.tok) >= 2 * length(substring(k.tok from '^[$]([^$]*)[$]')) + 4
                and right(k.tok, length(substring(k.tok from '^[$]([^$]*)[$]')) + 2)
                    = '$' || substring(k.tok from '^[$]([^$]*)[$]') || '$' then 'literal_dolar'
           when k.tok ~ '^[$]' then 'erro_tag'
           when k.tok = '''' then 'erro_aspa'
           when k.tok ~ '^(?:[EeNnBbXx]|[Uu]&)?''' then 'literal'
           when k.tok ~ '^[Uu]&"' then 'ident_unicode'
           when k.tok = '"' then 'erro_aspas_duplas'
           when k.tok ~ '^"' then 'ident_aspas'
           when k.tok ~ '^[0-9.]' and k.tok ~ '[0-9]' then 'numero'
           when k.tok ~ E'^[A-Za-z_\\u0080-\\U0010FFFF]' then 'identificador'
           else 'operador'
         end as tipo
  from pc1i_tok0 k
),
pc1i_rec0 as (
  select t.id, t.caminho, t.modo, string_agg(t.tok, '' order by t.n) as junta, count(*) as tokens
  from pc1i_tok t group by t.id, t.caminho, t.modo
),
pc1i_rec as (
  select e.id, e.caminho, v.modo, coalesce(r.junta, '') = e.texto as reconstroi, coalesce(r.tokens, 0) as tokens
  from pc1i_ent e
  cross join (values ('on'), ('off')) v(modo)
  left join pc1i_rec0 r on r.id = e.id and r.caminho = e.caminho and r.modo = v.modo
  where e.lexavel
),
-- <<< fim da cópia do lexer
pc1_i2_lim as (
  select e.id, e.caminho[1:cardinality(e.caminho) - 1] as caminho,
         bool_or(not e.lexavel or exists (select 1 from pc1i_rec r where r.id = e.id and r.caminho = e.caminho and r.tokens > (select l.max_tokens from pc1i_lim l))) as fora
  from pc1i_ent e group by e.id, e.caminho[1:cardinality(e.caminho) - 1]
),
-- [C3.3] unidades: tokens não espaço; '[' seguido do token 'omitido' até o primeiro ']' = uma unidade 'mask'
pc1_i2_u0 as (
  select t.id, t.caminho[1:cardinality(t.caminho) - 1] as caminho, t.caminho[cardinality(t.caminho)] as qual, t.n, t.tok, t.tipo,
         case t.tipo when 'espaco' then 'esp' when 'comentario' then 'com' when 'delim_funcao' then 'delim' when 'parametro' then 'param' when 'literal_dolar' then 'lit' when 'literal' then 'lit' when 'ident_unicode' then 'qid' when 'ident_aspas' then 'qid' when 'numero' then 'num' when 'identificador' then 'ident' when 'operador' then 'op' else 'erro' end as kind,
         t.tok = '[' and t.tipo = 'operador' and lead(t.tok) over (partition by t.id, t.caminho order by t.n) = 'omitido' as abre,
         min(case when t.tok = ']' then t.n end) over (partition by t.id, t.caminho order by t.n rows between current row and unbounded following) as prox_fecha
  from pc1i_tok t where t.modo = 'on'
),
pc1_i2_u1 as (
  select u.*, min(case when u.abre then u.n end) over (partition by u.id, u.caminho, u.qual, u.prox_fecha) as ini_mask
  from pc1_i2_u0 u
),
pc1_i2_u2 as (
  select u.*, (u.ini_mask is not null and u.prox_fecha is not null and u.n >= u.ini_mask) as na_mask,
         (u.ini_mask is not null and u.prox_fecha is not null and u.n = u.ini_mask) or
           (not (u.ini_mask is not null and u.prox_fecha is not null and u.n >= u.ini_mask) and u.tipo <> 'espaco') as eh_unid
  from pc1_i2_u1 u
),
pc1_i2_u3 as (
  select u.*, sum(case when u.eh_unid then 1 else 0 end) over (partition by u.id, u.caminho, u.qual order by u.n) - case when u.eh_unid then 1 else 0 end as idx
  from pc1_i2_u2 u
),
pc1_i2_unid as (
  select u.id, u.caminho, u.qual, u.idx,
         case when u.na_mask then 'mask' else u.kind end as kind,
         case when u.na_mask then (select string_agg(v.tok, '' order by v.n) from pc1_i2_u0 v
                                    where v.id = u.id and v.caminho = u.caminho and v.qual = u.qual and v.n between u.ini_mask and u.prox_fecha)
              else u.tok end as tok
  from pc1_i2_u3 u where u.eh_unid
),
pc1_i2_nunid as (
  select e.id, e.caminho[1:cardinality(e.caminho) - 1] as caminho, e.caminho[cardinality(e.caminho)] as qual,
         (select count(*) from pc1_i2_unid u where u.id = e.id and u.caminho = e.caminho[1:cardinality(e.caminho) - 1] and u.qual = e.caminho[cardinality(e.caminho)]) as nu,
         exists (select 1 from pc1_i2_u0 u where u.id = e.id and u.caminho = e.caminho[1:cardinality(e.caminho) - 1] and u.qual = e.caminho[cardinality(e.caminho)]
                   and u.abre and u.prox_fecha is null) as mask_aberta
  from pc1i_ent e
),
pc1_i2_lac as (
  select u.id, u.caminho, u.qual, u.idx as c, string_agg(u.tok, '' order by u.n) as w
  from pc1_i2_u3 u where u.tipo = 'espaco' and not u.na_mask
  group by u.id, u.caminho, u.qual, u.idx
),
-- U1/U2: mesmas unidades (literal da entrada pode virar literal ou mask na saída)
pc1_i2_alin as (
  select i.id, i.caminho,
         coalesce((select a.mask_aberta or b.mask_aberta or a.nu <> b.nu from pc1_i2_nunid a, pc1_i2_nunid b
                    where a.id = i.id and a.caminho = i.caminho and a.qual = '#s' and b.id = i.id and b.caminho = i.caminho and b.qual = '#c'), true) as u1,
         exists (select 1 from pc1_i2_unid a join pc1_i2_unid b on b.id = a.id and b.caminho = a.caminho and b.qual = '#c' and b.idx = a.idx
                  where a.id = i.id and a.caminho = i.caminho and a.qual = '#s'
                    and not ((a.kind = 'lit' and b.kind in ('mask', 'lit')) or (a.kind = b.kind and a.tok = b.tok))) as u2
  from pc1_i2_ent i
),
-- [C3.4] comentários do original: unidade anterior (contagem crua), nº de quebras e recuo na lacuna antes dele
pc1_i2_c0 as (
  select t.id, t.caminho, t.n, t.tok, t.tipo,
         sum(case when t.tipo not in ('espaco', 'comentario') then 1 else 0 end) over (partition by t.id, t.caminho order by t.n) as u,
         max(case when t.tipo not in ('espaco', 'comentario') then t.n end) over (partition by t.id, t.caminho order by t.n) as ult_unid
  from pc1_tok t
  where t.modo = 'on' and exists (select 1 from pc1_i2_ent i where i.id = t.id and i.caminho = t.caminho)
),
pc1_i2_coms as (
  select c.id, c.caminho, row_number() over (partition by c.id, c.caminho order by c.n) as k, c.u as c, left(c.tok, 2) = '--' as linha,
         array_length(g.p, 1) - 1 as nq, length(g.p[array_length(g.p, 1)]) as rec
  from pc1_i2_c0 c
  cross join lateral (select regexp_split_to_array(coalesce((select string_agg(x.tok, '' order by x.n) from pc1_i2_c0 x
                                                               where x.id = c.id and x.caminho = c.caminho and x.tipo = 'espaco'
                                                                 and x.n > coalesce(c.ult_unid, 0) and x.n < c.n), ''), E'\r\n|\r|\n') as p) g
  where c.tipo = 'comentario'
),
-- quebras de cada lacuna da saída da cadeia: posição logo depois de cada quebra (CRLF conta uma vez)
pc1_i2_qb as (
  select l.id, l.caminho, l.c, q.k, q.p
  from pc1_i2_lac l cross join lateral (
    select row_number() over (order by m.o) as k, sum(length(m.t[1])) over (order by m.o) as p, m.t[1] ~ E'^[\r\n]' as qb
    from regexp_matches(l.w, E'(\r\n|\r|\n|[^\r\n]+)', 'g') with ordinality m(t, o)) q0
  cross join lateral (select q0.k, q0.p) q
  where l.qual = '#c' and q0.qb
),
pc1_i2_qb2 as (
  select q.id, q.caminho, q.c, row_number() over (partition by q.id, q.caminho, q.c order by q.k) as k, q.p from pc1_i2_qb q
),
-- [C3.5] inserção (P1/P2), comentário a comentário, com a posição do marcador anterior na mesma lacuna (CTE recursiva)
pc1_i2_rec as (
  select c.id, c.caminho, c.k, c.c, c.linha, s.j, s.falha
  from pc1_i2_coms c
  cross join lateral (select case when c.c > nb.nu then 'IDX_lacuna_inexistente'
                   when c.nq > qn.nq_lac then 'P1_quebras_de_linha_a_menos_na_lacuna'
                   when c.linha and c.c <> nb.nu and not exists (select 1 from pc1_i2_qb2 q where q.id = c.id and q.caminho = c.caminho and q.c = c.c and q.p - 1 >= j2.j)
                     then 'P2_marcador_de_linha_sem_quebra_depois' end as falha, j2.j
    from (select n.nu from pc1_i2_nunid n where n.id = c.id and n.caminho = c.caminho and n.qual = '#c') nb
    cross join lateral (select coalesce((select l.w from pc1_i2_lac l where l.id = c.id and l.caminho = c.caminho and l.qual = '#c' and l.c = c.c), '') as w) lw
    cross join lateral (select count(*) as nq_lac from pc1_i2_qb2 q where q.id = c.id and q.caminho = c.caminho and q.c = c.c) qn
    cross join lateral (select coalesce((select q.p from pc1_i2_qb2 q where q.id = c.id and q.caminho = c.caminho and q.c = c.c and q.k = c.nq), 0)::int as p0) p0
    cross join lateral (select (p0.p0 + least(c.rec, length(substring(substr(lw.w, p0.p0 + 1) from E'^[ \t]*'))))::int as j0) j0
    cross join lateral (select case when null::int = c.c and null::int > j0.j0 then null::int else j0.j0 end as j1) j1
    cross join lateral (select case when c.linha then j1.j1 + length(substring(substr(lw.w, j1.j1 + 1) from E'^[ \t\f]*')) else j1.j1 end as j) j2) s
  where c.k = 1
  union all
  select c.id, c.caminho, c.k, c.c, c.linha, s.j, s.falha
  from pc1_i2_rec r
  join pc1_i2_coms c on c.id = r.id and c.caminho = r.caminho and c.k = r.k + 1
  cross join lateral (select case when c.c > nb.nu then 'IDX_lacuna_inexistente'
                   when c.nq > qn.nq_lac then 'P1_quebras_de_linha_a_menos_na_lacuna'
                   when c.linha and c.c <> nb.nu and not exists (select 1 from pc1_i2_qb2 q where q.id = c.id and q.caminho = c.caminho and q.c = c.c and q.p - 1 >= j2.j)
                     then 'P2_marcador_de_linha_sem_quebra_depois' end as falha, j2.j
    from (select n.nu from pc1_i2_nunid n where n.id = c.id and n.caminho = c.caminho and n.qual = '#c') nb
    cross join lateral (select coalesce((select l.w from pc1_i2_lac l where l.id = c.id and l.caminho = c.caminho and l.qual = '#c' and l.c = c.c), '') as w) lw
    cross join lateral (select count(*) as nq_lac from pc1_i2_qb2 q where q.id = c.id and q.caminho = c.caminho and q.c = c.c) qn
    cross join lateral (select coalesce((select q.p from pc1_i2_qb2 q where q.id = c.id and q.caminho = c.caminho and q.c = c.c and q.k = c.nq), 0)::int as p0) p0
    cross join lateral (select (p0.p0 + least(c.rec, length(substring(substr(lw.w, p0.p0 + 1) from E'^[ \t]*'))))::int as j0) j0
    cross join lateral (select case when r.c = c.c and r.j > j0.j0 then r.j else j0.j0 end as j1) j1
    cross join lateral (select case when c.linha then j1.j1 + length(substring(substr(lw.w, j1.j1 + 1) from E'^[ \t\f]*')) else j1.j1 end as j) j2) s
  where r.falha is null
),
pc1_i2_pfalha as (
  select r.id, r.caminho, (array_agg(r.falha order by r.k) filter (where r.falha is not null))[1] as falha
  from pc1_i2_rec r group by r.id, r.caminho
),
-- [C3.6] montagem: lacunas da saída da cadeia com os marcadores + unidades da saída da cadeia
pc1_i2_pecas as (
  select g.id, g.caminho, g.c, 0 as ord, x.pk, x.peca
  from (select n.id, n.caminho, gs.c from pc1_i2_nunid n cross join lateral generate_series(0, n.nu::int) gs(c) where n.qual = '#c') g
  cross join lateral (
    select coalesce((select l.w from pc1_i2_lac l where l.id = g.id and l.caminho = g.caminho and l.qual = '#c' and l.c = g.c), '') as w) lw
  cross join lateral (
    select r.k as pk, substr(lw.w, coalesce(lag(r.j) over (order by r.k), 0) + 1, r.j - coalesce(lag(r.j) over (order by r.k), 0))
                      || case when r.linha then E'-- comentário omitido' else E'/* comentário omitido */' end as peca
    from pc1_i2_rec r where r.id = g.id and r.caminho = g.caminho and r.c = g.c
    union all
    select 2147483647, substr(lw.w, coalesce((select max(r.j) from pc1_i2_rec r where r.id = g.id and r.caminho = g.caminho and r.c = g.c), 0) + 1)) x
  union all
  select u.id, u.caminho, u.idx, 1, 0, u.tok from pc1_i2_unid u where u.qual = '#c'
),
pc1_i2_final as (
  select p.id, p.caminho, string_agg(p.peca, '' order by p.c, p.ord, p.pk) as final
  from pc1_i2_pecas p group by p.id, p.caminho
),
pc1_i2_pre as (
  select i.id, i.caminho, i.texto, i.defin, cd.saida_cadeia, f.final,
         case
           when cd.saida_cadeia is null then null
           when cd.saida_cadeia like '[omitido: %' then 'cadeia_omitiu'
           when coalesce(lm.fora, true) then 'LIM_lexer'
           when al.u1 then 'U1_unidades_nao_alinham'
           when al.u2 then 'U2_unidade_nao_literal_mudou'
           when pf.falha is not null then pf.falha
         end as motivo_pre
  from pc1_i2_ent i
  left join pc1_i2_cadeia cd on cd.id = i.id and cd.caminho = i.caminho
  left join pc1_i2_lim lm on lm.id = i.id and lm.caminho = i.caminho
  left join pc1_i2_alin al on al.id = i.id and al.caminho = i.caminho
  left join pc1_i2_pfalha pf on pf.id = i.id and pf.caminho = i.caminho
  left join pc1_i2_final f on f.id = i.id and f.caminho = i.caminho
),
-- [C3.7] verificação final V1/V2/V3 (cópia mecânica da varredura de C2)
pc1_tjob as (
  select p.id, p.caminho, 'f'::text as fonte, v.modo, p.defin, 0::bigint as base, p.final as texto
  from pc1_i2_pre p cross join (values ('on'), ('off')) v(modo) where p.saida_cadeia is not null and p.motivo_pre is null
  union all
  select p.id, p.caminho, 'c'::text, v.modo, p.defin, 0::bigint, p.saida_cadeia
  from pc1_i2_pre p cross join (values ('on'), ('off')) v(modo) where p.saida_cadeia is not null and p.motivo_pre is null
),
pc1_t0_pad as (
  select j.id, j.caminho, j.fonte, j.modo, j.defin, j.base, j.texto,
         position('/*' in j.texto) > 0 and position('/*' in substr(j.texto, position('/*' in j.texto) + 2)) > 0 as multi,
         case when not (select v.v17 from pc1_versao v) and j.modo = 'on' then E'(--[^\\n\\r]*|/\\*(?:[^*]|\\*+[^*/])*\\*+/|[Ee]''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Uu]&''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[BbXx]''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[Nn]?''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|(?:[Uu]&)?"(?:[^"]|"")*"|\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$|\\$[0-9]+[A-Za-z_\\u0080-\\U0010FFFF]|\\$[0-9]+|[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+|(?:[0-9](?:_?[0-9])*(?:\\.(?:[0-9](?:_?[0-9])*)?)?|\\.[0-9](?:_?[0-9])*)[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[ \\t\\n\\r\\f]+|.' || coalesce((select string_agg(distinct E'|\\$' || q.p || E'\\$(?:[^$]|\\$(?!' || q.p || E'\\$))*\\$' || q.p || E'\\$', '')
                    from (select s.p, s.k, count(*) over () as n from regexp_split_to_table(j.texto, E'\\$') with ordinality s(p, k)) q
                    where q.k > 1 and q.k < q.n and q.p ~ E'^(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?$'), '') || E')|(/\\*(?:[^*]|\\*+[^*/])*\\**$|[Ee]''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Uu]&''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[BbXx]''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[Nn]?''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|(?:[Uu]&)?"(?:[^"]|"")*$)'
              when not (select v.v17 from pc1_versao v) and j.modo = 'off' then E'(--[^\\n\\r]*|/\\*(?:[^*]|\\*+[^*/])*\\*+/|[Ee]''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Nn]?''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Uu]&''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[BbXx]''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|(?:[Uu]&)?"(?:[^"]|"")*"|\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$|\\$[0-9]+[A-Za-z_\\u0080-\\U0010FFFF]|\\$[0-9]+|[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+|(?:[0-9](?:_?[0-9])*(?:\\.(?:[0-9](?:_?[0-9])*)?)?|\\.[0-9](?:_?[0-9])*)[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[ \\t\\n\\r\\f]+|.' || coalesce((select string_agg(distinct E'|\\$' || q.p || E'\\$(?:[^$]|\\$(?!' || q.p || E'\\$))*\\$' || q.p || E'\\$', '')
                    from (select s.p, s.k, count(*) over () as n from regexp_split_to_table(j.texto, E'\\$') with ordinality s(p, k)) q
                    where q.k > 1 and q.k < q.n and q.p ~ E'^(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?$'), '') || E')|(/\\*(?:[^*]|\\*+[^*/])*\\**$|[Ee]''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Nn]?''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Uu]&''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[BbXx]''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|(?:[Uu]&)?"(?:[^"]|"")*$)'
              when (select v.v17 from pc1_versao v) and j.modo = 'on' then E'(--[^\\n\\r]*|/\\*(?:[^*]|\\*+[^*/])*\\*+/|[Ee]''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Uu]&''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[BbXx]''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[Nn]?''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|(?:[Uu]&)?"(?:[^"]|"")*"|\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$|\\$[0-9]+[A-Za-z_\\u0080-\\U0010FFFF]|\\$[0-9]+|[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+|(?:[0-9](?:_?[0-9])*(?:\\.(?:[0-9](?:_?[0-9])*)?)?|\\.[0-9](?:_?[0-9])*)[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[ \\t\\n\\r\\f\\v]+|.' || coalesce((select string_agg(distinct E'|\\$' || q.p || E'\\$(?:[^$]|\\$(?!' || q.p || E'\\$))*\\$' || q.p || E'\\$', '')
                    from (select s.p, s.k, count(*) over () as n from regexp_split_to_table(j.texto, E'\\$') with ordinality s(p, k)) q
                    where q.k > 1 and q.k < q.n and q.p ~ E'^(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?$'), '') || E')|(/\\*(?:[^*]|\\*+[^*/])*\\**$|[Ee]''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Uu]&''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[BbXx]''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[Nn]?''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|(?:[Uu]&)?"(?:[^"]|"")*$)'
              when (select v.v17 from pc1_versao v) and j.modo = 'off' then E'(--[^\\n\\r]*|/\\*(?:[^*]|\\*+[^*/])*\\*+/|[Ee]''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Nn]?''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Uu]&''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[BbXx]''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|(?:[Uu]&)?"(?:[^"]|"")*"|\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$|\\$[0-9]+[A-Za-z_\\u0080-\\U0010FFFF]|\\$[0-9]+|[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+|(?:[0-9](?:_?[0-9])*(?:\\.(?:[0-9](?:_?[0-9])*)?)?|\\.[0-9](?:_?[0-9])*)[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[ \\t\\n\\r\\f\\v]+|.' || coalesce((select string_agg(distinct E'|\\$' || q.p || E'\\$(?:[^$]|\\$(?!' || q.p || E'\\$))*\\$' || q.p || E'\\$', '')
                    from (select s.p, s.k, count(*) over () as n from regexp_split_to_table(j.texto, E'\\$') with ordinality s(p, k)) q
                    where q.k > 1 and q.k < q.n and q.p ~ E'^(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?$'), '') || E')|(/\\*(?:[^*]|\\*+[^*/])*\\**$|[Ee]''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Nn]?''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Uu]&''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[BbXx]''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|(?:[Uu]&)?"(?:[^"]|"")*$)' end as padrao
  from pc1_tjob j
),
pc1_t0_seg as (
  select p.id, p.caminho, p.fonte, p.modo, p.defin, p.base, p.texto, p.multi, p.padrao, 1 as o, x.c::int as c, x.e::int as e
  from pc1_t0_pad p cross join lateral (select n.c, w.e
    from (select min(q.p) as c
            from (select 1 + sum(length(coalesce(m.t[1], m.t[2]))) over (order by m.k) - length(coalesce(m.t[1], m.t[2])) as p, m.t
                    from regexp_matches(case when p.multi then substr(p.texto, 1) else '' end, p.padrao, 'g') with ordinality m(t, k)) q
           where left(q.t[1], 2) = '/*' and position('/*' in substr(q.t[1], 3)) > 0) n
    left join lateral (
      select min(z.p) as e
      from (select n.c + sum(length(m.t[1])) over (order by m.k) as p,
                   sum(case m.t[1] when '/*' then 1 when '*/' then -1 else 0 end) over (order by m.k) as d
              from regexp_matches(substr(p.texto, n.c::int), E'(/\\*|\\*/|[^/*]+|.)', 'g') with ordinality m(t, k)) z
      where z.d = 0) w on n.c is not null) x
  union all
  select s.id, s.caminho, s.fonte, s.modo, s.defin, s.base, s.texto, s.multi, s.padrao, s.e, x.c::int, x.e::int
  from pc1_t0_seg s cross join lateral (select n.c, w.e
    from (select min(q.p) as c
            from (select s.e + sum(length(coalesce(m.t[1], m.t[2]))) over (order by m.k) - length(coalesce(m.t[1], m.t[2])) as p, m.t
                    from regexp_matches(case when s.multi then substr(s.texto, s.e) else '' end, s.padrao, 'g') with ordinality m(t, k)) q
           where left(q.t[1], 2) = '/*' and position('/*' in substr(q.t[1], 3)) > 0) n
    left join lateral (
      select min(z.p) as e
      from (select n.c + sum(length(m.t[1])) over (order by m.k) as p,
                   sum(case m.t[1] when '/*' then 1 when '*/' then -1 else 0 end) over (order by m.k) as d
              from regexp_matches(substr(s.texto, n.c::int), E'(/\\*|\\*/|[^/*]+|.)', 'g') with ordinality m(t, k)) z
      where z.d = 0) w on n.c is not null) x
  where s.e is not null
),
pc1_t0_tk as (
  select s.id, s.caminho, s.fonte, s.modo, s.defin, s.base, q.p, q.tok, q.aberto
  from pc1_t0_seg s cross join lateral (
    select s.o + sum(length(coalesce(m.t[1], m.t[2]))) over (order by m.k) - length(coalesce(m.t[1], m.t[2])) as p, coalesce(m.t[1], m.t[2]) as tok, m.t[2] is not null as aberto
    from regexp_matches(case when s.o = 1 then s.texto else substr(s.texto, s.o) end, s.padrao, 'g') with ordinality m(t, k)) q
  where s.c is null or q.p < s.c
  union all
  select s.id, s.caminho, s.fonte, s.modo, s.defin, s.base, s.c, case when s.e is null then substr(s.texto, s.c) else substr(s.texto, s.c, (s.e - s.c)::int) end, s.e is null
  from pc1_t0_seg s where s.c is not null
),
pc1_t0_cl as (
  select t.id, t.caminho, t.fonte, t.modo, t.defin, t.base + t.p - 1 as a, t.tok,
         case
           when t.aberto and left(t.tok, 2) = '/*' then 'R4c'
           when t.modo = 'off' and t.tok ~ E'^[Uu]&''' then 'R4e'
           when t.aberto then 'R4c'
           when t.tok in ('''', '"') then 'R4c'
           when t.tok = E'\x0b' and not (select v.v17 from pc1_versao v) then 'R4e'
           when t.tok ~ E'^[0-9]|^[.][0-9]' and t.tok !~ E'^(?:[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+)$' then 'R4e'
           when t.tok ~ E'^[$][0-9]+[^0-9]' then 'R4e'
           when t.tok ~ E'^\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$$' then 'R4c'
           when (t.tok ~ E'^[Ee]''' or (t.modo = 'off' and t.tok ~ E'^[Nn]?'''))
                and replace(t.tok, E'\\\\', '') ~ E'[\\\\][uU]' then 'R4e'
           when t.tok ~ E'^[Uu]&''' and position(E'\\' in regexp_replace(t.tok, E'\\\\(?:[0-9A-Fa-f]{4}|\\+[0-9A-Fa-f]{6}|\\\\)', '', 'g')) > 0 then 'R4e'
           when t.tok in ('""', 'U&""', 'u&""') then 'R4e'
           when t.tok ~ E'^[Uu][Ee][Ssſ][Cc][Aa][Pp][Ee]$' then 'R4e'
         end as err,
         case
           when t.tok ~ E'^[ \\t\\n\\r\\f\\v]' then 'esp'
           when left(t.tok, 2) in ('--', '/*') then 'com'
           when t.tok ~ E'^(?:[EeNnBbXx]|[Uu]&)?''' then 'lit'
           when t.tok ~ E'^(?:[Uu]&)?"' then 'qid'
           when t.tok ~ E'^[$][^0-9]' and length(t.tok) > 1 then 'dol'
           else 'cod'
         end as kind
  from pc1_t0_tk t
),
-- corpo de função: literal dólar precedido de AS (nível de topo de 'definicao') é varrido como código
pc1_t0x as (
  select c.*, lag(c.tok) over (partition by c.id, c.caminho, c.fonte, c.modo order by c.a) as ant
  from pc1_t0_cl c where c.kind not in ('esp', 'com')
),
pc1_t0y as (
  select x.*, length(substring(x.tok from E'^[$]([^$]*)[$]')) + 2 as lt,
         x.kind = 'dol' and x.err is null and x.defin and coalesce(x.ant ~ E'^[Aa][Ssſ]$', false) as corpo
  from pc1_t0x x
),
pc1_tjob1 as (
  select y.id, y.caminho, y.fonte, y.modo, false as defin, y.a + y.lt as base, substr(y.tok, y.lt + 1, length(y.tok) - 2 * y.lt) as texto
  from pc1_t0y y where y.corpo
),
pc1_t1_pad as (
  select j.id, j.caminho, j.fonte, j.modo, j.defin, j.base, j.texto,
         position('/*' in j.texto) > 0 and position('/*' in substr(j.texto, position('/*' in j.texto) + 2)) > 0 as multi,
         case when not (select v.v17 from pc1_versao v) and j.modo = 'on' then E'(--[^\\n\\r]*|/\\*(?:[^*]|\\*+[^*/])*\\*+/|[Ee]''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Uu]&''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[BbXx]''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[Nn]?''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|(?:[Uu]&)?"(?:[^"]|"")*"|\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$|\\$[0-9]+[A-Za-z_\\u0080-\\U0010FFFF]|\\$[0-9]+|[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+|(?:[0-9](?:_?[0-9])*(?:\\.(?:[0-9](?:_?[0-9])*)?)?|\\.[0-9](?:_?[0-9])*)[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[ \\t\\n\\r\\f]+|.' || coalesce((select string_agg(distinct E'|\\$' || q.p || E'\\$(?:[^$]|\\$(?!' || q.p || E'\\$))*\\$' || q.p || E'\\$', '')
                    from (select s.p, s.k, count(*) over () as n from regexp_split_to_table(j.texto, E'\\$') with ordinality s(p, k)) q
                    where q.k > 1 and q.k < q.n and q.p ~ E'^(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?$'), '') || E')|(/\\*(?:[^*]|\\*+[^*/])*\\**$|[Ee]''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Uu]&''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[BbXx]''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[Nn]?''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|(?:[Uu]&)?"(?:[^"]|"")*$)'
              when not (select v.v17 from pc1_versao v) and j.modo = 'off' then E'(--[^\\n\\r]*|/\\*(?:[^*]|\\*+[^*/])*\\*+/|[Ee]''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Nn]?''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Uu]&''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[BbXx]''(?:[^'']|'''')*''(?:(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|(?:[Uu]&)?"(?:[^"]|"")*"|\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$|\\$[0-9]+[A-Za-z_\\u0080-\\U0010FFFF]|\\$[0-9]+|[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+|(?:[0-9](?:_?[0-9])*(?:\\.(?:[0-9](?:_?[0-9])*)?)?|\\.[0-9](?:_?[0-9])*)[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[ \\t\\n\\r\\f]+|.' || coalesce((select string_agg(distinct E'|\\$' || q.p || E'\\$(?:[^$]|\\$(?!' || q.p || E'\\$))*\\$' || q.p || E'\\$', '')
                    from (select s.p, s.k, count(*) over () as n from regexp_split_to_table(j.texto, E'\\$') with ordinality s(p, k)) q
                    where q.k > 1 and q.k < q.n and q.p ~ E'^(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?$'), '') || E')|(/\\*(?:[^*]|\\*+[^*/])*\\**$|[Ee]''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Nn]?''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Uu]&''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[BbXx]''(?:(?:[^'']|'''')*''(?:[ \\t\\f]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|(?:[Uu]&)?"(?:[^"]|"")*$)'
              when (select v.v17 from pc1_versao v) and j.modo = 'on' then E'(--[^\\n\\r]*|/\\*(?:[^*]|\\*+[^*/])*\\*+/|[Ee]''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Uu]&''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[BbXx]''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[Nn]?''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|(?:[Uu]&)?"(?:[^"]|"")*"|\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$|\\$[0-9]+[A-Za-z_\\u0080-\\U0010FFFF]|\\$[0-9]+|[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+|(?:[0-9](?:_?[0-9])*(?:\\.(?:[0-9](?:_?[0-9])*)?)?|\\.[0-9](?:_?[0-9])*)[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[ \\t\\n\\r\\f\\v]+|.' || coalesce((select string_agg(distinct E'|\\$' || q.p || E'\\$(?:[^$]|\\$(?!' || q.p || E'\\$))*\\$' || q.p || E'\\$', '')
                    from (select s.p, s.k, count(*) over () as n from regexp_split_to_table(j.texto, E'\\$') with ordinality s(p, k)) q
                    where q.k > 1 and q.k < q.n and q.p ~ E'^(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?$'), '') || E')|(/\\*(?:[^*]|\\*+[^*/])*\\**$|[Ee]''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Uu]&''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[BbXx]''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[Nn]?''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|(?:[Uu]&)?"(?:[^"]|"")*$)'
              when (select v.v17 from pc1_versao v) and j.modo = 'off' then E'(--[^\\n\\r]*|/\\*(?:[^*]|\\*+[^*/])*\\*+/|[Ee]''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Nn]?''(?:[^''\\\\]|\\\\.|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^''\\\\]|\\\\.|'''')*'')*|[Uu]&''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|[BbXx]''(?:[^'']|'''')*''(?:(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*''(?:[^'']|'''')*'')*|(?:[Uu]&)?"(?:[^"]|"")*"|\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$|\\$[0-9]+[A-Za-z_\\u0080-\\U0010FFFF]|\\$[0-9]+|[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+|(?:[0-9](?:_?[0-9])*(?:\\.(?:[0-9](?:_?[0-9])*)?)?|\\.[0-9](?:_?[0-9])*)[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_$\\u0080-\\U0010FFFF]*|[ \\t\\n\\r\\f\\v]+|.' || coalesce((select string_agg(distinct E'|\\$' || q.p || E'\\$(?:[^$]|\\$(?!' || q.p || E'\\$))*\\$' || q.p || E'\\$', '')
                    from (select s.p, s.k, count(*) over () as n from regexp_split_to_table(j.texto, E'\\$') with ordinality s(p, k)) q
                    where q.k > 1 and q.k < q.n and q.p ~ E'^(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?$'), '') || E')|(/\\*(?:[^*]|\\*+[^*/])*\\**$|[Ee]''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Nn]?''(?:(?:[^''\\\\]|\\\\.|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^''\\\\]|\\\\.|'''')*\\\\?$|[Uu]&''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|[BbXx]''(?:(?:[^'']|'''')*''(?:[ \\t\\f\\v]|--[^\\n\\r]*(?=[\\n\\r]))*[\\n\\r](?:[ \\t\\f\\v]|[\\n\\r]|--[^\\n\\r]*(?=[\\n\\r]))*'')*(?:[^'']|'''')*$|(?:[Uu]&)?"(?:[^"]|"")*$)' end as padrao
  from pc1_tjob1 j
),
pc1_t1_seg as (
  select p.id, p.caminho, p.fonte, p.modo, p.defin, p.base, p.texto, p.multi, p.padrao, 1 as o, x.c::int as c, x.e::int as e
  from pc1_t1_pad p cross join lateral (select n.c, w.e
    from (select min(q.p) as c
            from (select 1 + sum(length(coalesce(m.t[1], m.t[2]))) over (order by m.k) - length(coalesce(m.t[1], m.t[2])) as p, m.t
                    from regexp_matches(case when p.multi then substr(p.texto, 1) else '' end, p.padrao, 'g') with ordinality m(t, k)) q
           where left(q.t[1], 2) = '/*' and position('/*' in substr(q.t[1], 3)) > 0) n
    left join lateral (
      select min(z.p) as e
      from (select n.c + sum(length(m.t[1])) over (order by m.k) as p,
                   sum(case m.t[1] when '/*' then 1 when '*/' then -1 else 0 end) over (order by m.k) as d
              from regexp_matches(substr(p.texto, n.c::int), E'(/\\*|\\*/|[^/*]+|.)', 'g') with ordinality m(t, k)) z
      where z.d = 0) w on n.c is not null) x
  union all
  select s.id, s.caminho, s.fonte, s.modo, s.defin, s.base, s.texto, s.multi, s.padrao, s.e, x.c::int, x.e::int
  from pc1_t1_seg s cross join lateral (select n.c, w.e
    from (select min(q.p) as c
            from (select s.e + sum(length(coalesce(m.t[1], m.t[2]))) over (order by m.k) - length(coalesce(m.t[1], m.t[2])) as p, m.t
                    from regexp_matches(case when s.multi then substr(s.texto, s.e) else '' end, s.padrao, 'g') with ordinality m(t, k)) q
           where left(q.t[1], 2) = '/*' and position('/*' in substr(q.t[1], 3)) > 0) n
    left join lateral (
      select min(z.p) as e
      from (select n.c + sum(length(m.t[1])) over (order by m.k) as p,
                   sum(case m.t[1] when '/*' then 1 when '*/' then -1 else 0 end) over (order by m.k) as d
              from regexp_matches(substr(s.texto, n.c::int), E'(/\\*|\\*/|[^/*]+|.)', 'g') with ordinality m(t, k)) z
      where z.d = 0) w on n.c is not null) x
  where s.e is not null
),
pc1_t1_tk as (
  select s.id, s.caminho, s.fonte, s.modo, s.defin, s.base, q.p, q.tok, q.aberto
  from pc1_t1_seg s cross join lateral (
    select s.o + sum(length(coalesce(m.t[1], m.t[2]))) over (order by m.k) - length(coalesce(m.t[1], m.t[2])) as p, coalesce(m.t[1], m.t[2]) as tok, m.t[2] is not null as aberto
    from regexp_matches(case when s.o = 1 then s.texto else substr(s.texto, s.o) end, s.padrao, 'g') with ordinality m(t, k)) q
  where s.c is null or q.p < s.c
  union all
  select s.id, s.caminho, s.fonte, s.modo, s.defin, s.base, s.c, case when s.e is null then substr(s.texto, s.c) else substr(s.texto, s.c, (s.e - s.c)::int) end, s.e is null
  from pc1_t1_seg s where s.c is not null
),
pc1_t1_cl as (
  select t.id, t.caminho, t.fonte, t.modo, t.defin, t.base + t.p - 1 as a, t.tok,
         case
           when t.aberto and left(t.tok, 2) = '/*' then 'R4c'
           when t.modo = 'off' and t.tok ~ E'^[Uu]&''' then 'R4e'
           when t.aberto then 'R4c'
           when t.tok in ('''', '"') then 'R4c'
           when t.tok = E'\x0b' and not (select v.v17 from pc1_versao v) then 'R4e'
           when t.tok ~ E'^[0-9]|^[.][0-9]' and t.tok !~ E'^(?:[0-9](?:_?[0-9])*(?:\\.(?!\\.)(?:[0-9](?:_?[0-9])*)?)?(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|\\.[0-9](?:_?[0-9])*(?:[Ee][+-]?[0-9](?:_?[0-9])*)?|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+)$' then 'R4e'
           when t.tok ~ E'^[$][0-9]+[^0-9]' then 'R4e'
           when t.tok ~ E'^\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$$' then 'R4c'
           when (t.tok ~ E'^[Ee]''' or (t.modo = 'off' and t.tok ~ E'^[Nn]?'''))
                and replace(t.tok, E'\\\\', '') ~ E'[\\\\][uU]' then 'R4e'
           when t.tok ~ E'^[Uu]&''' and position(E'\\' in regexp_replace(t.tok, E'\\\\(?:[0-9A-Fa-f]{4}|\\+[0-9A-Fa-f]{6}|\\\\)', '', 'g')) > 0 then 'R4e'
           when t.tok in ('""', 'U&""', 'u&""') then 'R4e'
           when t.tok ~ E'^[Uu][Ee][Ssſ][Cc][Aa][Pp][Ee]$' then 'R4e'
         end as err,
         case
           when t.tok ~ E'^[ \\t\\n\\r\\f\\v]' then 'esp'
           when left(t.tok, 2) in ('--', '/*') then 'com'
           when t.tok ~ E'^(?:[EeNnBbXx]|[Uu]&)?''' then 'lit'
           when t.tok ~ E'^(?:[Uu]&)?"' then 'qid'
           when t.tok ~ E'^[$][^0-9]' and length(t.tok) > 1 then 'dlit'
           else 'cod'
         end as kind
  from pc1_t1_tk t
),
pc1_tall as (
  select c.id, c.caminho, c.fonte, c.modo, c.a, c.tok, c.err, case c.kind when 'dol' then 'dlit' else c.kind end as kind
  from pc1_t0_cl c
  where not exists (select 1 from pc1_t0y y where y.corpo and y.id = c.id and y.caminho = c.caminho and y.fonte = c.fonte and y.modo = c.modo and y.a = c.a)
  union all
  select y.id, y.caminho, y.fonte, y.modo, y.a, left(y.tok, y.lt), null, 'dabre' from pc1_t0y y where y.corpo
  union all
  select y.id, y.caminho, y.fonte, y.modo, y.a + length(y.tok) - y.lt, right(y.tok, y.lt), null, 'dfecha' from pc1_t0y y where y.corpo
  union all
  select c.id, c.caminho, c.fonte, c.modo, c.a, c.tok, c.err, c.kind from pc1_t1_cl c
),
-- comentários dentro da continuação de literal (com_cont)
pc1_tcc as (
  select s.id, s.caminho, s.fonte, s.modo, s.a + q.p - 1 as a, q.tok
  from pc1_tall s cross join lateral (
    select sum(length(m.t[1])) over (order by m.k) - length(m.t[1]) + 1 as p, m.t[1] as tok
    from regexp_matches(s.tok, case when s.tok ~ E'^[Ee]''' or (s.modo = 'off' and s.tok ~ E'^[Nn]?''')
                                    then E'((?:[EeNnBbXx]|[Uu]&)?''(?:[^''\\\\]|\\\\.|'''')*''|--[^\\n\\r]*|.)' else E'((?:[EeNnBbXx]|[Uu]&)?''(?:[^'']|'''')*''|--[^\\n\\r]*|.)' end, 'g') with ordinality m(t, k)) q
  where s.kind = 'lit' and s.err is null and position('--' in s.tok) > 0 and left(q.tok, 2) = '--'
),
pc1_tres as (
  select j.id, j.caminho, j.fonte, j.modo,
         (select s.err from pc1_tall s where s.id = j.id and s.caminho = j.caminho and s.fonte = j.fonte and s.modo = j.modo and s.err is not null
           order by s.a limit 1) as err,
         coalesce((select array_agg(z.a || ':' || (z.a + length(z.tok)) order by z.a)
                     from (select s.a, s.tok from pc1_tall s where s.id = j.id and s.caminho = j.caminho and s.fonte = j.fonte and s.modo = j.modo and s.kind = 'com'
                           union all
                           select c.a, c.tok from pc1_tcc c where c.id = j.id and c.caminho = j.caminho and c.fonte = j.fonte and c.modo = j.modo) z), '{}') as spans,
         exists (select 1 from pc1_tcc c where c.id = j.id and c.caminho = j.caminho and c.fonte = j.fonte and c.modo = j.modo) as cc,
         coalesce((select array_agg(s.kind || ':' || s.tok order by s.a) from pc1_tall s
                    where s.id = j.id and s.caminho = j.caminho and s.fonte = j.fonte and s.modo = j.modo and s.kind not in ('esp', 'com')), '{}') as naocom,
         coalesce((select bool_and(s.tok in (E'-- comentário omitido', E'/* comentário omitido */')) from pc1_tall s
                    where s.id = j.id and s.caminho = j.caminho and s.fonte = j.fonte and s.modo = j.modo and s.kind = 'com'), true) as comok
  from pc1_tjob j
),
pc1_i2_res as (
  select p.id, p.caminho,
         case when m.motivo is null then 'MASCARADO_I2' when m.motivo = 'cadeia_omitiu' then 'OMITIDO_CADEIA' else 'OMITIDO_I2' end as estado,
         case when m.motivo is null then p.final when m.motivo = 'cadeia_omitiu' then p.saida_cadeia else E'[omitido: comentário sem delimitação segura]' end as saida,
         m.motivo
  from pc1_i2_pre p
  left join pc1_tres f1 on f1.id = p.id and f1.caminho = p.caminho and f1.fonte = 'f' and f1.modo = 'on'
  left join pc1_tres c1 on c1.id = p.id and c1.caminho = p.caminho and c1.fonte = 'c' and c1.modo = 'on'
  left join pc1_tres f2 on f2.id = p.id and f2.caminho = p.caminho and f2.fonte = 'f' and f2.modo = 'off'
  left join pc1_tres c2 on c2.id = p.id and c2.caminho = p.caminho and c2.fonte = 'c' and c2.modo = 'off'
  cross join lateral (select case
           when p.motivo_pre is not null then p.motivo_pre
           when f1.err is not null or c1.err is not null then 'V1_saida_nao_varre'
           when f1.naocom <> c1.naocom or not f1.comok or f1.cc then 'V2_tokens_ou_comentarios_diferentes'
           when f2.err is not null or c2.err is not null then 'V1_saida_nao_varre'
           when f2.naocom <> c2.naocom or not f2.comok or f2.cc then 'V2_tokens_ou_comentarios_diferentes'
           when array(select x[1] from regexp_matches(p.final, E'(\\$[A-Za-z0-9_\\u0080-\\U0010FFFF]*\\$)', 'g') x) <> array(select x[1] from regexp_matches(p.saida_cadeia, E'(\\$[A-Za-z0-9_\\u0080-\\U0010FFFF]*\\$)', 'g') x)
             then 'V3_forma_dolar_diferente'
         end as motivo) m
  where p.saida_cadeia is not null
),
-- <<< PC1-C3 REINSERÇÃO PC1-I2 (fim)
classificados as (
  select t.id, t.caminho, t.original, t.campo_sql, t.campo_acl,
         -- todos os literais do campo são mascarados quando o contexto sensível está fora do texto: função cujo
         -- nome termina em palavra forte (get_api_key) ou column_default de coluna com nome sensível
         t.campo_sql and (t.original ~ '[Ff][Uu][Nn][Cc][Tt][Ii][Oo][Nn][[:space:]]+(?:"?[A-Za-z_][A-Za-z0-9_$]*"?[.])?"?(?:(?:(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[_.-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Pp][Aa][Ss][Ss]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])|(?:(?:[Xx]-|[Pp][Rr][Oo][Xx][Yy]-)?[Aa][Uu][Tt][Hh][Oo][Rr][Ii][Zz][Aa][Tt][Ii][Oo][Nn]))"?[[:space:]]*[(]'
                          or (t.caminho[cardinality(t.caminho)] = 'column_default' and t.coluna_irma ~* '(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*'))
           as todos_literais,
         case
           when not t.campo_sql then null
           when (length(t.original) - length(replace(t.original, '''', ''))) % 2 = 1
             then 'aspas simples em número ímpar'
           when position(chr(92) || '''' in t.original) > 0
             then 'barra invertida antes de aspas'
           when regexp_count(t.original, '[$][A-Za-z_0-9]*[$]') <> regexp_count(t.original, '[$]function[$]')
                or regexp_count(t.original, '[$]function[$]') not in (0, 2)
             then 'string com $tag$ além do $function$ externo'
           when t.original ~ '/[*]'
             then 'comentário de bloco'
           when t.original ~* ('(?<=^[^'']*(?:''[^'']*''[^'']*)*)--(?:(?:[^''' || chr(10) || chr(13) || ']*''[^''' || chr(10) || chr(13) || ']*'')*[^''' || chr(10) || chr(13) || ']*''[^''' || chr(10) || chr(13) || ']*(?:[' || chr(10) || chr(13) || ']|$)|[^' || chr(10) || chr(13) || ']*(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:%(?:25)*22|")?''?(?:::[A-Za-z_]+)?[[:space:])]*(?::=|=>|=|:(?!:)|%(?:25)*3[Dd]|%(?:25)*3[Aa]))')
             then 'comentário de linha com aspas em número ímpar ou nome sensível com separador'
           when t.original ~ '^(?:[^''"]|''[^'']*''|"[^"'']*")*"[^"]*'''
             then 'identificador entre aspas duplas com apóstrofo'
           when t.original ~ '[[]omitido'
             then 'texto já contém a marca [omitido'
         end as motivo_modo_texto
  from textos t
),
classificados_m as (
  select t.*,
         case when t.campo_sql and t.motivo_modo_texto is null then 'sql'
              when t.campo_acl then 'acl' else 'texto' end as modo
  from classificados t
),
-- Passos de máscara: uma linha por passo, aplicados em ordem por uma CTE recursiva (cada iteração aplica o MESMO
-- padrão a todos os textos do mesmo modo, o que mantém o padrão compilado em cache).
passos(modo, n, passo, padrao, substituicao, flags) as (values
  -- M1: credenciais em URL (esquema://usuario:senha@host)
  ('texto', 1, 'M1', '(://)[^/@[:space:]"'']+@', E'\\1[omitido]@', 'g'),
  -- M1b: o mesmo em URL codificada, simples ou dupla (%3A%2F%2Fusuario%3Asenha%40host, %253A%252F%252F...%2540)
  ('texto', 2, 'M1b', '(%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff])[^/@[:space:]"''&?#]+(%(25)*40)', E'\\1[omitido]\\5', 'g'),
  -- M2: JWT completo (cabeçalho.carga.assinatura)
  ('texto', 3, 'M2', 'eyJ[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]*', '[omitido:jwt]', 'g'),
  -- M3a: prefixos conhecidos de chaves (Supabase, Stripe, GitHub, GitLab, Slack)
  ('texto', 4, 'M3a', '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|pk_live_|pk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-|xox[abprs]-)[A-Za-z0-9_.-]+', '[omitido:chave]', 'g'),
  -- M3b: formatos com estrutura (AWS, Google, SendGrid, Resend, OpenAI/Anthropic)
  ('texto', 5, 'M3b', 'A(KIA|SIA)[A-Z0-9]{16}|AIza[0-9A-Za-z_-]{35}|SG[.][A-Za-z0-9_-]{16,}[.][A-Za-z0-9_-]{16,}|[[:<:]]re_[A-Za-z0-9_]{16,}|[[:<:]]sk-[A-Za-z0-9_-]{20,}', '[omitido:chave]', 'g'),
  -- M3c: webhooks cujo segredo está no caminho da URL (Slack, Discord, Telegram)
  ('texto', 6, 'M3c', '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[^[:space:]"''?#&]+', E'\\1[omitido]', 'g'),
  -- M4: Bearer / Basic, com espaço literal ou codificado (%20, %2520, +) e concatenação ('Bearer ' || 'valor')
  ('texto', 7, 'M4', '(bearer|basic)([[:space:]]|%(25)*20|[+])+(''[[:space:]]*[|][|][[:space:]]*'')?([^[:space:]"'',;}&%]|%(25)*(?!(2[0Cc6]|7[Dd]|22|27|3[Bb]))[0-9A-Fa-f]{2})+', E'\\1 [omitido]', 'gi'),
  -- TE (revisão 8): nome sensível + separador + E'...' com barra invertida (o valor inteiro, inclusive escapes)
  ('texto', 8, 'TE (revisão 8)', ('(^|[^A-Za-z0-9_])((?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:%(?:25)*22|")?''?(?:::[A-Za-z_]+)?[[:space:])]*(?::=|=>|=|:(?!:))[[:space:]]*)[Ee]''(?:[^''' || repeat(chr(92), 2) || ']|' || repeat(chr(92), 2) || '.|'''')*'''), E'\\1\\2[omitido]', 'gi'),
  -- TD (revisão 8): nome sensível + separador + $tag$...$tag$ (o valor inteiro, com espaços e cifrões)
  ('texto', 9, 'TD (revisão 8)', ('(^|[^A-Za-z0-9_])((?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:%(?:25)*22|")?''?(?:::[A-Za-z_]+)?[[:space:])]*(?::=|=>|=|:(?!:))[[:space:]]*)[$]([A-Za-z_0-9]*)[$].*[$]' || chr(92) || '3[$]'), E'\\1\\2[omitido]', 'gi'),
  -- TK (revisão 8): nome sensível + separador + CASE ... END com literal: a expressão inteira
  ('texto', 10, 'TK (revisão 8)', '(^|[^A-Za-z0-9_])((?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:["'']|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[)]|,[[:space:]]*(?:[Ff][Aa][Ll][Ss][Ee]|[Tt][Rr][Uu][Ee])|[[:space:]])*(?::=|=>|=(?![>~])|:(?![:=])|<>|!=|!?~~?[*]?|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]])|[Tt][Oo](?=[[:space:]])|[Ww][Hh][Ee][Nn](?=[[:space:]])|(?:[Nn][Oo][Tt][[:space:]]+)?(?:[Ii][Ll][Ii][Kk][Ee]|[Ll][Ii][Kk][Ee]|[Ii][Nn])(?=[[:space:]]|[(])|[Ss][Ii][Mm][Ii][Ll][Aa][Rr][[:space:]]+[Tt][Oo](?=[[:space:]])|[Ii][Ss][[:space:]]+(?:[Nn][Oo][Tt][[:space:]]+)?[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm](?=[[:space:]]))[[:space:]]*[(]*)(case(?![A-Za-z0-9_$])(?=[^;]*'')(?:[^;'']|''[^'']*'')*end(?![A-Za-z0-9_$]))', E'\\1\\2[omitido]', 'gi'),
  -- TC (revisão 8): nome sensível + separador ou comparação + expressão (função, ||, cast, U&, tipo) + literal
  ('texto', 11, 'TC (revisão 8)', '(^|[^A-Za-z0-9_])((?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:["'']|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[)]|,[[:space:]]*(?:[Ff][Aa][Ll][Ss][Ee]|[Tt][Rr][Uu][Ee])|[[:space:]])*(?::=|=>|=(?![>~])|:(?![:=])|<>|!=|!?~~?[*]?|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]])|[Tt][Oo](?=[[:space:]])|[Ww][Hh][Ee][Nn](?=[[:space:]])|(?:[Nn][Oo][Tt][[:space:]]+)?(?:[Ii][Ll][Ii][Kk][Ee]|[Ll][Ii][Kk][Ee]|[Ii][Nn])(?=[[:space:]]|[(])|[Ss][Ii][Mm][Ii][Ll][Aa][Rr][[:space:]]+[Tt][Oo](?=[[:space:]])|[Ii][Ss][[:space:]]+(?:[Nn][Oo][Tt][[:space:]]+)?[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm](?=[[:space:]]))[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''(?![A-Za-z0-9$])', E'\\1\\2[omitido]', 'gi'),
  -- M5: nome sensível + separador LITERAL (= : := =>, sem confundir o cast ::); o nome aceita _ - . codificados e pode vir seguido de aspas, cast (::text) e parênteses; preserva "Bearer [omitido]" já mascarado por M4
  ('texto', 12, 'M5', '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=|:(?!:))[[:space:]]*)(?!(bearer|basic)[[:space:]]+[[]omitido)("[^"]*"|''[^'']*''|[^[:space:],&;}"'')]+)', E'\\1\\2[omitido]', 'gi'),
  -- M5e: nome sensível + separador CODIFICADO (%3D %3A, simples ou duplo); valor entre %22...%22 ou até delimitador codificado
  ('texto', 13, 'M5e', '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*)(?!(bearer|basic)[[:space:]]+[[]omitido)("[^"]*"|''[^'']*''|%(25)*22([^%]|%(25)*(?!22)[0-9A-Fa-f]{2})*%(25)*22|([^[:space:],&;}"'')%]|%(25)*(?!(2[0Cc6]|7[Dd]|22|27|3[Bb]))[0-9A-Fa-f]{2})+)', E'\\1\\2[omitido]', 'gi'),
  -- M6a: sequência opaca longa (40+ base64url com dígito)
  ('texto', 14, 'M6a', '(?=[A-Za-z0-9_+=-]*[0-9])[A-Za-z0-9_+=-]{40,}', '[omitido:longo]', 'g'),
  -- M6b: sequência opaca longa (40+ base64 com dígito)
  ('texto', 15, 'M6b', '(?=[A-Za-z0-9+/]*[0-9])[A-Za-z0-9+/]{40,}={0,2}', '[omitido:longo]', 'g'),
  -- M7: hexadecimal longo (32+)
  ('texto', 16, 'M7', '[0-9A-Fa-f]{32,}', '[omitido:hex]', 'g'),
  -- M8: literal SQL opaco entre aspas simples (24+ caracteres, com letra e dígito), mesmo sem nome sensível
  ('texto', 17, 'M8', '''(?=[A-Za-z0-9_+/=.-]*[0-9])(?=[A-Za-z0-9_+/=.-]*[A-Za-z])[A-Za-z0-9_+/=.-]{24,}''', '''[omitido:literal]''', 'g'),
  -- M5b: pares jsonb_build_object('nome', 'valor') com nome sensível
  ('texto', 18, 'M5b', '''([A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*)''[[:space:]]*,[[:space:]]*''[^'']*''', E'''\\1'', ''[omitido]''', 'gi'),
  -- M5d (revisão 7): declaração PL/pgSQL 'nome tipo := literal' (o tipo separa o nome do separador)
  ('texto', 19, 'M5d (revisão 7)', '(^|[^A-Za-z0-9_])((?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[[:space:]]+(?:constant[[:space:]]+)?[a-z_][a-z0-9_.]*(?:[[:space:]]+(?:varying|precision))?(?:[(][0-9, ]*[)])?(?:[[][]])?(?:[[:space:]]+not[[:space:]]+null)?)[[:space:]]*(?::=|=|default[[:space:]])[[:space:]]*)(?:[Ee]?''[^'']*''|"[^"]*")', E'\\1\\2[omitido]', 'gi'),
  -- TI (revisão 8): INSERT com coluna sensível: o literal na mesma posição em VALUES (até 24 colunas antes)
  ('texto', 20, 'TI (revisão 8)', '(?<=insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){0}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){0}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){1}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){1}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){2}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){2}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){3}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){3}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){4}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){4}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){5}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){5}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){6}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){6}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){7}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){7}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){8}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){8}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){9}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){9}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){10}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){10}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){11}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){11}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){12}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){12}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){13}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){13}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){14}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){14}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){15}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){15}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){16}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){16}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){17}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){17}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){18}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){18}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){19}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){19}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){20}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){20}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){21}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){21}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){22}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){22}[[:space:]]*|insert[[:space:]]+into[[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){23}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*values[[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){23}[[:space:]]*)(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''', '''[omitido]''', 'gi'),
  -- TR (revisão 8): literal + (= <> INTO AS) + nome sensível (forma invertida)
  ('texto', 21, 'TR (revisão 8)', '(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''((?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*(?:=|<>|!=|[Ii][Nn][Tt][Oo](?:[[:space:]]+[Ss][Tt][Rr][Ii][Cc][Tt])?(?=[[:space:]])|[Aa][Ss](?=[[:space:]]))[[:space:]]*[(]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?(?![A-Za-z0-9_(.]))', E'[omitido]\\1', 'gi'),
  -- TF (revisão 8): format()/RAISE com texto de formato sensível: argumento literal
  ('texto', 22, 'TF (revisão 8)', '((?:[Ff][Oo][Rr][Mm][Aa][Tt][[:space:]]*[(]|[Rr][Aa][Ii][Ss][Ee][[:space:]]+(?:[A-Za-z]+[[:space:]]+)?)[[:space:]]*(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*(?:(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])|(?:[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc]))(?:[^'']|'''')*''[[:space:]]*,[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''', E'\\1[omitido]', 'g'),
  -- TX (revisão 8): argumentos literais de funções de chave/segredo (vault, pgcrypto, sign)
  ('texto', 23, 'TX (revisão 8)', '((?<![A-Za-z0-9_])(?:(?:[Ee][Xx][Tt][Ee][Nn][Ss][Ii][Oo][Nn][Ss]|[Pp][Gg][Cc][Rr][Yy][Pp][Tt][Oo]|[Pp][Uu][Bb][Ll][Ii][Cc]|[Vv][Aa][Uu][Ll][Tt])[.])?(?:[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]|[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]|[Cc][Rr][Ee][Aa][Tt][Ee]_[Ss][Ee][Cc][Rr][Ee][Tt]|[Uu][Pp][Dd][Aa][Tt][Ee]_[Ss][Ee][Cc][Rr][Ee][Tt]|[Ee][Nn][Cc][Rr][Yy][Pp][Tt]_[Ii][Vv]|[Dd][Ee][Cc][Rr][Yy][Pp][Tt]_[Ii][Vv]|[Ee][Nn][Cc][Rr][Yy][Pp][Tt]|[Dd][Ee][Cc][Rr][Yy][Pp][Tt]|[Vv][Ee][Rr][Ii][Ff][Yy]|[Cc][Rr][Yy][Pp][Tt]|[Hh][Mm][Aa][Cc]|[Ss][Ii][Gg][Nn])(?![A-Za-z0-9_])[[:space:]]*[(][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''', E'\\1[omitido]', 'g'),
  -- TL (revisão 8): literal que termina em 'nome=' / 'password ' / 'Bearer ' concatenado com literal
  ('texto', 24, 'TL (revisão 8)', '(''[^'']*(?:(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*[=:][[:space:]]*"?|(?:[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+)''[[:space:]]*[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''', E'\\1[omitido]', 'g'),
  -- TW (revisão 8): PASSWORD 'literal'
  ('texto', 25, 'TW (revisão 8)', '((?<![A-Za-z0-9_])[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][[:space:]]+)(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''', E'\\1[omitido]', 'g'),
  -- TP (revisão 9): par ('nome', valor) com nome sensível e cast depois do nome (::tipo, ::"tipo", CAST(... AS tipo))
  ('texto', 26, 'TP (revisão 9)', '''((?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*)''((?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[[:space:]]+[Aa][Ss][[:space:]]+(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*[[:space:]]*[)])[[:space:]]*,[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')[[:space:]]*[(][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''', E'''\\1''\\2''[omitido]''', 'g'),
  -- S5g1 (revisão 9): literal ANTES, no mesmo grupo, de comparação com nome sensível: (v = 'x') AND (k = 'apiKey')
  ('texto', 27, 'S5g1 (revisão 9)', '(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''(?=(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*(?:[)](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)+)?[)](?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*[(]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')', '''[omitido]''', 'g'),
  -- S5g2 (revisão 9): o mesmo sem parênteses: v = 'x' and k = 'apiKey'
  ('texto', 28, 'S5g2 (revisão 9)', '(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''(?=(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')', '''[omitido]''', 'g'),
  -- S5g3.1 (revisão 9): literal DEPOIS, no mesmo grupo, de comparação com nome sensível: (k = 'apiKey') AND (v = 'x')
  ('texto', 29, 'S5g3.1 (revisão 9)', '((?:[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?:[(]''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|[(][Nn][Oo][Tt][[:space:]]*[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)][)])(?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*(?:[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''', E'\\1''[omitido]''', 'g'),
  -- S5g4.1 (revisão 9): o mesmo sem parênteses: k = 'apiKey' and v = 'x'
  ('texto', 30, 'S5g4.1 (revisão 9)', '((?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''', E'\\1''[omitido]''', 'g'),
  -- S5g3.2 (revisão 9): literal DEPOIS, no mesmo grupo, de comparação com nome sensível: (k = 'apiKey') AND (v = 'x')
  ('texto', 31, 'S5g3.2 (revisão 9)', '((?:[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?:[(]''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|[(][Nn][Oo][Tt][[:space:]]*[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)][)])(?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*(?:[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''', E'\\1''[omitido]''', 'g'),
  -- S5g4.2 (revisão 9): o mesmo sem parênteses: k = 'apiKey' and v = 'x'
  ('texto', 32, 'S5g4.2 (revisão 9)', '((?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''', E'\\1''[omitido]''', 'g'),
  -- S5g3.3 (revisão 9): literal DEPOIS, no mesmo grupo, de comparação com nome sensível: (k = 'apiKey') AND (v = 'x')
  ('texto', 33, 'S5g3.3 (revisão 9)', '((?:[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?:[(]''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|[(][Nn][Oo][Tt][[:space:]]*[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)][)])(?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*(?:[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''', E'\\1''[omitido]''', 'g'),
  -- S5g4.3 (revisão 9): o mesmo sem parênteses: k = 'apiKey' and v = 'x'
  ('texto', 34, 'S5g4.3 (revisão 9)', '((?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''', E'\\1''[omitido]''', 'g'),
  -- S5g3.4 (revisão 9): literal DEPOIS, no mesmo grupo, de comparação com nome sensível: (k = 'apiKey') AND (v = 'x')
  ('texto', 35, 'S5g3.4 (revisão 9)', '((?:[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?:[(]''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|[(][Nn][Oo][Tt][[:space:]]*[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)][)])(?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*(?:[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''', E'\\1''[omitido]''', 'g'),
  -- S5g4.4 (revisão 9): o mesmo sem parênteses: k = 'apiKey' and v = 'x'
  ('texto', 36, 'S5g4.4 (revisão 9)', '((?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''', E'\\1''[omitido]''', 'g'),
  -- S5g3.5 (revisão 9): literal DEPOIS, no mesmo grupo, de comparação com nome sensível: (k = 'apiKey') AND (v = 'x')
  ('texto', 37, 'S5g3.5 (revisão 9)', '((?:[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?:[(]''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|[(][Nn][Oo][Tt][[:space:]]*[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)][)])(?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*(?:[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''', E'\\1''[omitido]''', 'g'),
  -- S5g4.5 (revisão 9): o mesmo sem parênteses: k = 'apiKey' and v = 'x'
  ('texto', 38, 'S5g4.5 (revisão 9)', '((?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''', E'\\1''[omitido]''', 'g'),
  -- S5g3.6 (revisão 9): literal DEPOIS, no mesmo grupo, de comparação com nome sensível: (k = 'apiKey') AND (v = 'x')
  ('texto', 39, 'S5g3.6 (revisão 9)', '((?:[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?:[(]''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|[(][Nn][Oo][Tt][[:space:]]*[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)][)])(?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*(?:[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''', E'\\1''[omitido]''', 'g'),
  -- S5g4.6 (revisão 9): o mesmo sem parênteses: k = 'apiKey' and v = 'x'
  ('texto', 40, 'S5g4.6 (revisão 9)', '((?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*''', E'\\1''[omitido]''', 'g'),
  -- S8b: literal segmentado (16+, só letras/dígitos/separadores) com 4+ passagens letra→dígito, mesmo atravessando separadores
  ('texto', 41, 'S8b', '(?!''[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}''::uuid)''(?![^'']*://)(?=[A-Za-z0-9_+/=.:~-]{16,}'')(?=(?:[^'']*[A-Za-z][^A-Za-z0-9'']*[0-9]){4})[A-Za-z0-9_+/=.:~-]*''', '''[omitido:literal]''', 'g'),
  -- S8c: literal 24+ com dígito E maiúscula (não é identificador nem versão em minúsculas)
  ('texto', 42, 'S8c', '(?!''[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}''::uuid)''(?![^'']*://)(?=[A-Za-z0-9_+/=.:~|-]{24,}'')(?=[^'']*[0-9])(?=[^'']*[A-Z])[A-Za-z0-9_+/=.:~|-]*''', '''[omitido:literal]''', 'g'),
  -- S8d: literal 16+ com 4+ passagens minúscula→maiúscula (aBcDeF...), mesmo sem dígito
  ('texto', 43, 'S8d', '''(?![^'']*://)(?=[A-Za-z0-9_+/=.:~-]{16,}'')(?=(?:[^'']*[a-z][A-Z]){4})[A-Za-z0-9_+/=.:~-]*''', '''[omitido:literal]''', 'g'),
  -- S8e: literal 20+ com sequência de 10+ dígitos e alguma letra
  ('texto', 44, 'S8e', '(?!''[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}''::uuid)''(?![^'']*://)(?=[A-Za-z0-9_+/=.:~|-]{20,}'')(?=[^'']*[0-9]{10})(?=[^'']*[A-Za-z])[A-Za-z0-9_+/=.:~|-]*''', '''[omitido:literal]''', 'g'),
  -- S8f: literal curto de alta diversidade (10+, minúscula, maiúscula e 3+ passagens letra→dígito)
  ('texto', 45, 'S8f', '(?!''[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}''::uuid)''(?![^'']*://)(?=[A-Za-z0-9_+/=.:~|-]{10,}'')(?=[^'']*[a-z])(?=[^'']*[A-Z])(?=(?:[^'']*[A-Za-z][0-9]){3})[A-Za-z0-9_+/=.:~|-]*''', '''[omitido:literal]''', 'g'),
  -- TU (revisão 8): token sem aspas, 16+ caracteres, 4+ passagens letra→dígito (exceto UUID canônico e URL)
  ('texto', 46, 'TU (revisão 8)', '(?<![A-Za-z0-9_+/=.:~-])(?![A-Za-z0-9_+/=.:~-]*://)(?![0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}(?![A-Za-z0-9_+/=.:~-]))(?=[A-Za-z0-9_+/=.:~-]{16,}(?![A-Za-z0-9_+/=.:~-]))(?=(?:[A-Za-z0-9_+/=.:~-]*[A-Za-z][_+/=.:~-]*[0-9]){4})[A-Za-z0-9_+/=.:~-]+', '[omitido:longo]', 'g'),
  -- PK1.1: literal depois de máscara entre aspas, por || ou adjacência
  ('texto', 47, 'PK1.1', ('(''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*))(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*'''), E'\\1''[omitido]''', 'g'),
  -- PK2.1: literal depois de máscara sem aspas, por ||, vírgula de argumentos ou adjacência
  ('texto', 48, 'PK2.1', ('((?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*))(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*'''), E'\\1[omitido]', 'g'),
  -- PK1.2: literal depois de máscara entre aspas, por || ou adjacência
  ('texto', 49, 'PK1.2', ('(''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*))(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*'''), E'\\1''[omitido]''', 'g'),
  -- PK2.2: literal depois de máscara sem aspas, por ||, vírgula de argumentos ou adjacência
  ('texto', 50, 'PK2.2', ('((?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*))(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*'''), E'\\1[omitido]', 'g'),
  -- PK1.3: literal depois de máscara entre aspas, por || ou adjacência
  ('texto', 51, 'PK1.3', ('(''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*))(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*'''), E'\\1''[omitido]''', 'g'),
  -- PK2.3: literal depois de máscara sem aspas, por ||, vírgula de argumentos ou adjacência
  ('texto', 52, 'PK2.3', ('((?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*))(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*'''), E'\\1[omitido]', 'g'),
  -- PK1.4: literal depois de máscara entre aspas, por || ou adjacência
  ('texto', 53, 'PK1.4', ('(''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*))(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*'''), E'\\1''[omitido]''', 'g'),
  -- PK2.4: literal depois de máscara sem aspas, por ||, vírgula de argumentos ou adjacência
  ('texto', 54, 'PK2.4', ('((?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*))(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*'''), E'\\1[omitido]', 'g'),
  -- PK1.5: literal depois de máscara entre aspas, por || ou adjacência
  ('texto', 55, 'PK1.5', ('(''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*))(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*'''), E'\\1''[omitido]''', 'g'),
  -- PK2.5: literal depois de máscara sem aspas, por ||, vírgula de argumentos ou adjacência
  ('texto', 56, 'PK2.5', ('((?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*))(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*'''), E'\\1[omitido]', 'g'),
  -- PK1.6: literal depois de máscara entre aspas, por || ou adjacência
  ('texto', 57, 'PK1.6', ('(''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*))(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*'''), E'\\1''[omitido]''', 'g'),
  -- PK2.6: literal depois de máscara sem aspas, por ||, vírgula de argumentos ou adjacência
  ('texto', 58, 'PK2.6', ('((?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*))(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*'''), E'\\1[omitido]', 'g'),
  -- PK1.7: literal depois de máscara entre aspas, por || ou adjacência
  ('texto', 59, 'PK1.7', ('(''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*))(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*'''), E'\\1''[omitido]''', 'g'),
  -- PK2.7: literal depois de máscara sem aspas, por ||, vírgula de argumentos ou adjacência
  ('texto', 60, 'PK2.7', ('((?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*))(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*'''), E'\\1[omitido]', 'g'),
  -- PK1.8: literal depois de máscara entre aspas, por || ou adjacência
  ('texto', 61, 'PK1.8', ('(''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*))(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*'''), E'\\1''[omitido]''', 'g'),
  -- PK2.8: literal depois de máscara sem aspas, por ||, vírgula de argumentos ou adjacência
  ('texto', 62, 'PK2.8', ('((?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*))(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''[^'']*'''), E'\\1[omitido]', 'g'),
  -- M1: credenciais em URL (esquema://usuario:senha@host)
  ('sql', 1, 'M1', '(://)[^/@[:space:]"'']+@', E'\\1[omitido]@', 'g'),
  -- M1b: o mesmo em URL codificada, simples ou dupla (%3A%2F%2Fusuario%3Asenha%40host, %253A%252F%252F...%2540)
  ('sql', 2, 'M1b', '(%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff])[^/@[:space:]"''&?#]+(%(25)*40)', E'\\1[omitido]\\5', 'g'),
  -- M2: JWT completo (cabeçalho.carga.assinatura)
  ('sql', 3, 'M2', 'eyJ[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]*', '[omitido:jwt]', 'g'),
  -- M3a: prefixos conhecidos de chaves (Supabase, Stripe, GitHub, GitLab, Slack)
  ('sql', 4, 'M3a', '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|pk_live_|pk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-|xox[abprs]-)[A-Za-z0-9_.-]+', '[omitido:chave]', 'g'),
  -- M3b: formatos com estrutura (AWS, Google, SendGrid, Resend, OpenAI/Anthropic)
  ('sql', 5, 'M3b', 'A(KIA|SIA)[A-Z0-9]{16}|AIza[0-9A-Za-z_-]{35}|SG[.][A-Za-z0-9_-]{16,}[.][A-Za-z0-9_-]{16,}|[[:<:]]re_[A-Za-z0-9_]{16,}|[[:<:]]sk-[A-Za-z0-9_-]{20,}', '[omitido:chave]', 'g'),
  -- M3c: webhooks cujo segredo está no caminho da URL (Slack, Discord, Telegram)
  ('sql', 6, 'M3c', '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[^[:space:]"''?#&]+', E'\\1[omitido]', 'g'),
  -- M4: Bearer / Basic, com espaço literal ou codificado (%20, %2520, +) e concatenação ('Bearer ' || 'valor')
  ('sql', 7, 'M4', '(bearer|basic)([[:space:]]|%(25)*20|[+])+(''[[:space:]]*[|][|][[:space:]]*'')?([^[:space:]"'',;}&%]|%(25)*(?!(2[0Cc6]|7[Dd]|22|27|3[Bb]))[0-9A-Fa-f]{2})+', E'\\1 [omitido]', 'gi'),
  -- S5t: jsonb_typeof(...nome sensível...) comparado a valor FORA do conjunto fixo de tipos
  ('sql', 8, 'S5t', '([Jj][Ss][Oo][Nn](?:[Bb])?_[Tt][Yy][Pp][Ee][Oo][Ff][(][^()]*(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*[^()]*[)][[:space:]]*(?:=|<>|!=)[[:space:]]*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''(?:object|array|string|number|boolean|null)''(?!''))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1[omitido]', 'g'),
  -- S5v: código, nome sensível (forte ou não) + separador/comparação + expressão (parênteses, cast, função, ||) + literal: sempre mascarado; exceções só literal vazio e jsonb_typeof
  ('sql', 9, 'S5v', '(^|[^A-Za-z0-9_])(?<![Jj][Ss][Oo][Nn](?:[Bb])?_[Tt][Yy][Pp][Ee][Oo][Ff][(][^()]*)((?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[[:space:]]+(?:[Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*(?:[[:space:]]+(?:[Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?(?:[(][0-9, ]*[)])?(?:[[][]])?(?:[[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(?:["'']|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[)]|,[[:space:]]*(?:[Ff][Aa][Ll][Ss][Ee]|[Tt][Rr][Uu][Ee])|[[:space:]])*(?::=|=>|=(?![>~])|:(?![:=])|<>|!=|!?~~?[*]?|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]])|[Tt][Oo](?=[[:space:]])|[Ww][Hh][Ee][Nn](?=[[:space:]])|(?:[Nn][Oo][Tt][[:space:]]+)?(?:[Ii][Ll][Ii][Kk][Ee]|[Ll][Ii][Kk][Ee]|[Ii][Nn])(?=[[:space:]]|[(])|[Ss][Ii][Mm][Ii][Ll][Aa][Rr][[:space:]]+[Tt][Oo](?=[[:space:]])|[Ii][Ss][[:space:]]+(?:[Nn][Oo][Tt][[:space:]]+)?[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm](?=[[:space:]]))[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?![Ee]?[''"](?:[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''|"[^"]*")', E'\\1\\2[omitido]', 'g'),
  -- S5k: nome sensível + separador + CASE ... END com literal: a expressão inteira
  ('sql', 10, 'S5k', '(^|[^A-Za-z0-9_])((?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[[:space:]]+(?:[Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*(?:[[:space:]]+(?:[Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?(?:[(][0-9, ]*[)])?(?:[[][]])?(?:[[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(?:["'']|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[)]|,[[:space:]]*(?:[Ff][Aa][Ll][Ss][Ee]|[Tt][Rr][Uu][Ee])|[[:space:]])*(?::=|=>|=(?![>~])|:(?![:=])|<>|!=|!?~~?[*]?|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]])|[Tt][Oo](?=[[:space:]])|[Ww][Hh][Ee][Nn](?=[[:space:]])|(?:[Nn][Oo][Tt][[:space:]]+)?(?:[Ii][Ll][Ii][Kk][Ee]|[Ll][Ii][Kk][Ee]|[Ii][Nn])(?=[[:space:]]|[(])|[Ss][Ii][Mm][Ii][Ll][Aa][Rr][[:space:]]+[Tt][Oo](?=[[:space:]])|[Ii][Ss][[:space:]]+(?:[Nn][Oo][Tt][[:space:]]+)?[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm](?=[[:space:]]))[[:space:]]*[(]*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)([Cc][Aa][Ss][Ee](?![A-Za-z0-9_$])(?=[^;]*'')(?:[^;'']|''(?:[^'']|'''')*'')*[Ee][Nn][Dd](?![A-Za-z0-9_$]))', E'\\1\\2[omitido]', 'g'),
  -- S5i: INSERT com coluna sensível: o literal na mesma posição em VALUES (até 24 colunas antes)
  ('sql', 11, 'S5i', '(?<=[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){0}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){0}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){1}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){1}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){2}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){2}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){3}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){3}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){4}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){4}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){5}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){5}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){6}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){6}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){7}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){7}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){8}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){8}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){9}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){9}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){10}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){10}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){11}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){11}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){12}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){12}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){13}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){13}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){14}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){14}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){15}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){15}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){16}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){16}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){17}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){17}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){18}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){18}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){19}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){19}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){20}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){20}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){21}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){21}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){22}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){22}[[:space:]]*|[Ii][Nn][Ss][Ee][Rr][Tt][[:space:]]+[Ii][Nn][Tt][Oo][[:space:]]+[^;(]*[(](?:[[:space:]]*"?[A-Za-z_][A-Za-z0-9_$]*"?[[:space:]]*,){23}[[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*(?:,[^)]*)?[)][[:space:]]*[Vv][Aa][Ll][Uu][Ee][Ss][[:space:]]*[(](?:[[:space:]]*(?:[^,()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(][^()]*[)])*[)])+,){23}[[:space:]]*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', '''[omitido]''', 'g'),
  -- S5r: forma invertida: literal + (= <> INTO [STRICT] AS) + nome sensível
  ('sql', 12, 'S5r', '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''((?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*(?:=|<>|!=|[Ii][Nn][Tt][Oo](?:[[:space:]]+[Ss][Tt][Rr][Ii][Cc][Tt])?(?=[[:space:]])|[Aa][Ss](?=[[:space:]]))[[:space:]]*[(]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?(?![A-Za-z0-9_(.]))', E'[omitido]\\1', 'g'),
  -- S5f: format()/RAISE cujo texto de formato tem palavra sensível ou Bearer/Basic: argumento literal
  ('sql', 13, 'S5f', '((?:[Ff][Oo][Rr][Mm][Aa][Tt][[:space:]]*[(]|[Rr][Aa][Ii][Ss][Ee][[:space:]]+(?:[A-Za-z]+[[:space:]]+)?)[[:space:]]*(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*(?:(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])|(?:[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc]))(?:[^'']|'''')*''[[:space:]]*,[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1[omitido]', 'g'),
  -- S5x: argumentos literais de funções de chave/segredo (vault.create_secret/update_secret, pgcrypto, sign/verify)
  ('sql', 14, 'S5x', '((?<![A-Za-z0-9_])(?:(?:[Ee][Xx][Tt][Ee][Nn][Ss][Ii][Oo][Nn][Ss]|[Pp][Gg][Cc][Rr][Yy][Pp][Tt][Oo]|[Pp][Uu][Bb][Ll][Ii][Cc]|[Vv][Aa][Uu][Ll][Tt])[.])?(?:[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]|[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]|[Cc][Rr][Ee][Aa][Tt][Ee]_[Ss][Ee][Cc][Rr][Ee][Tt]|[Uu][Pp][Dd][Aa][Tt][Ee]_[Ss][Ee][Cc][Rr][Ee][Tt]|[Ee][Nn][Cc][Rr][Yy][Pp][Tt]_[Ii][Vv]|[Dd][Ee][Cc][Rr][Yy][Pp][Tt]_[Ii][Vv]|[Ee][Nn][Cc][Rr][Yy][Pp][Tt]|[Dd][Ee][Cc][Rr][Yy][Pp][Tt]|[Vv][Ee][Rr][Ii][Ff][Yy]|[Cc][Rr][Yy][Pp][Tt]|[Hh][Mm][Aa][Cc]|[Ss][Ii][Gg][Nn])(?![A-Za-z0-9_])[[:space:]]*[(][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1[omitido]', 'g'),
  -- S5e: literal que termina em 'nome=' / 'password ' / 'Bearer ' concatenado com outro literal
  ('sql', 15, 'S5e', '((?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[^'']|'''')*(?:(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*[=:][[:space:]]*"?|(?:[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+)''[[:space:]]*[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1[omitido]', 'g'),
  -- S5w: PASSWORD 'literal' (ALTER/CREATE ROLE)
  ('sql', 16, 'S5w', '((?<![A-Za-z0-9_])[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][[:space:]]+)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1[omitido]', 'g'),
  -- S5c: DENTRO de literal (conninfo, URL, JSON), nome sensível + separador: qualquer valor
  ('sql', 17, 'S5c', '(^|[^A-Za-z0-9_])((?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:%(?:25)*22|")?''?(?:::[A-Za-z_]+)?[[:space:])]*(?::=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*)(?<=^[^'']*''(?:[^'']*''[^'']*'')*[^'']*)(?![''"]{0,2}(?:[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)("[^"]*"|[^[:space:],&;}"'')]+)', E'\\1\\2[omitido]', 'g'),
  -- S5c2: dentro de literal de array/lista '{nome, valor}': o valor depois do nome sensível
  ('sql', 18, 'S5c2', '([{,][[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*,[[:space:]]*)(?<=^[^'']*''(?:[^'']*''[^'']*'')*[^'']*)"?[^,}"''[:space:]]+', E'\\1[omitido]', 'g'),
  -- S5d: código, nome sensível + valor sem aspas que NÃO é expressão SQL
  ('sql', 19, 'S5d', '(^|[^A-Za-z0-9_])((?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[[:space:]]+(?:[Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*(?:[[:space:]]+(?:[Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?(?:[(][0-9, ]*[)])?(?:[[][]])?(?:[[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(?:%(?:25)*22|")?''?(?:::[A-Za-z_]+)?[[:space:])]*(?::=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!(?:(?:[a-z_][a-z0-9_]*|(?:NULL|TRUE|FALSE|CASE|ANY|ALL|SOME|NOT|EXISTS|ARRAY|ROW|NEW|OLD|DEFAULT|COALESCE|NULLIF|GREATEST|LEAST|CURRENT_DATE|CURRENT_TIMESTAMP|CURRENT_USER|SESSION_USER|LOCALTIMESTAMP)|[A-Z][A-Z_]*(?=[[:space:]]*[(.]))(?:[.][A-Za-z_][A-Za-z0-9_]*)*(?![A-Za-z0-9_$])|-?[0-9]{1,5}(?:[.][0-9]+)?(?![A-Za-z0-9_.])|[$][0-9]+(?![0-9])|[(]|[''"]|[Ee]''|[[]))(?![''"]{0,2}(?:[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)([^[:space:],&;}"'')(]+)', E'\\1\\2[omitido]', 'g'),
  -- M5e: nome sensível + separador CODIFICADO (%3D %3A, simples ou duplo); valor entre %22...%22 ou até delimitador codificado
  ('sql', 20, 'M5e', '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*)(?!(bearer|basic)[[:space:]]+[[]omitido)("[^"]*"|''[^'']*''|%(25)*22([^%]|%(25)*(?!22)[0-9A-Fa-f]{2})*%(25)*22|([^[:space:],&;}"'')%]|%(25)*(?!(2[0Cc6]|7[Dd]|22|27|3[Bb]))[0-9A-Fa-f]{2})+)', E'\\1\\2[omitido]', 'gi'),
  -- S6a: sequência opaca longa (40+ base64url com dígito), exceto identificador minúsculo em trechos curtos
  ('sql', 21, 'S6a', '(?![_-]*[a-z0-9]{1,12}(?:[_-]{1,2}[a-z0-9]{1,12})+(?:[^A-Za-z0-9_+=-]|$))(?=[A-Za-z0-9_+=-]*[0-9])[A-Za-z0-9_+=-]{40,}', '[omitido:longo]', 'g'),
  -- M6b: sequência opaca longa (40+ base64 com dígito)
  ('sql', 22, 'M6b', '(?=[A-Za-z0-9+/]*[0-9])[A-Za-z0-9+/]{40,}={0,2}', '[omitido:longo]', 'g'),
  -- M7: hexadecimal longo (32+)
  ('sql', 23, 'M7', '[0-9A-Fa-f]{32,}', '[omitido:hex]', 'g'),
  -- S8: literal opaco: 24+ caracteres e um trecho CONTÍNUO de 16+ letras/dígitos com letra e dígito
  ('sql', 24, 'S8', '''(?=[A-Za-z0-9_+/=.-]{24,}'')[A-Za-z0-9_+/=.-]*(?=[A-Za-z0-9+/=]*[0-9])(?=[A-Za-z0-9+/=]*[A-Za-z])[A-Za-z0-9+/=]{16,}[A-Za-z0-9_+/=.-]*''', '''[omitido:literal]''', 'g'),
  -- S8b: literal segmentado (16+, só letras/dígitos/separadores) com 4+ passagens letra→dígito, mesmo atravessando separadores
  ('sql', 25, 'S8b', '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}''::uuid)''(?![^'']*://)(?=[A-Za-z0-9_+/=.:~|, -]{16,}'')(?=(?:[^'']*[A-Za-z][^A-Za-z0-9'']*[0-9]){4})[A-Za-z0-9_+/=.:~|, -]*''', '''[omitido:literal]''', 'g'),
  -- S8c: literal 24+ com dígito E maiúscula (não é identificador nem versão em minúsculas)
  ('sql', 26, 'S8c', '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}''::uuid)''(?![^'']*://)(?=[A-Za-z0-9_+/=.:~|-]{24,}'')(?=[^'']*[0-9])(?=[^'']*[A-Z])[A-Za-z0-9_+/=.:~|-]*''', '''[omitido:literal]''', 'g'),
  -- S8d: literal 16+ com 4+ passagens minúscula→maiúscula (aBcDeF...), mesmo sem dígito
  ('sql', 27, 'S8d', '(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?![^'']*://)(?=[A-Za-z0-9_+/=.:~|, -]{16,}'')(?=(?:[^'']*[a-z][A-Z]){4})[A-Za-z0-9_+/=.:~|, -]*''', '''[omitido:literal]''', 'g'),
  -- S8e: literal 20+ com sequência de 10+ dígitos e alguma letra
  ('sql', 28, 'S8e', '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}''::uuid)''(?![^'']*://)(?=[A-Za-z0-9_+/=.:~|-]{20,}'')(?=[^'']*[0-9]{10})(?=[^'']*[A-Za-z])[A-Za-z0-9_+/=.:~|-]*''', '''[omitido:literal]''', 'g'),
  -- S8f: literal curto de alta diversidade (10+, minúscula, maiúscula e 3+ passagens letra→dígito)
  ('sql', 29, 'S8f', '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}''::uuid)''(?![^'']*://)(?=[A-Za-z0-9_+/=.:~|-]{10,}'')(?=[^'']*[a-z])(?=[^'']*[A-Z])(?=(?:[^'']*[A-Za-z][0-9]){3})[A-Za-z0-9_+/=.:~|-]*''', '''[omitido:literal]''', 'g'),
  -- S8u: token sem aspas, 16+ caracteres, 4+ passagens letra→dígito (exceto UUID canônico e URL)
  ('sql', 30, 'S8u', '(?<![A-Za-z0-9_+/=.:~-])(?![A-Za-z0-9_+/=.:~-]*://)(?![0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}(?![A-Za-z0-9_+/=.:~-]))(?=[A-Za-z0-9_+/=.:~-]{16,}(?![A-Za-z0-9_+/=.:~-]))(?=(?:[A-Za-z0-9_+/=.:~-]*[A-Za-z][_+/=.:~-]*[0-9]){4})[A-Za-z0-9_+/=.:~-]+', '[omitido:longo]', 'g'),
  -- S5p1: par ('nome', valor) com nome FORTE (inclui caminho '{a,api_key}' e 'app.api_key'): qualquer valor, inclusive expressão
  ('sql', 31, 'S5p1', '(?<=^[^'']*(?:''[^'']*''[^'']*)*)''((?:[{]?(?:[A-Za-z0-9_.,/-]*[_.,/{-])?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Pp][Aa][Ss][Ss]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])[}]?|(?:(?:[Xx]-|[Pp][Rr][Oo][Xx][Yy]-)?[Aa][Uu][Tt][Hh][Oo][Rr][Ii][Zz][Aa][Tt][Ii][Oo][Nn])))''((?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[[:space:]]+[Aa][Ss][[:space:]]+(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*[[:space:]]*[)])?[[:space:]]*,[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')[[:space:]]*[(][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'''\\1''\\2''[omitido]''', 'g'),
  -- S5p2a: par com nome sensível fora de lista IN/ANY: valor mascarado (exceto literal vazio)
  ('sql', 32, 'S5p2a', '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<!(?:(?:^|[^A-Za-z0-9_])[Ii][Nn][[:space:]]*[(][[:space:]]*(?:(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?|[(][[:space:]]*''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?(?:[[:space:]]*,[[:space:]]*''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?)*[[:space:]]*[)])[[:space:]]*,[[:space:]]*)*(?:[(][[:space:]]*(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*)*)?|(?:[Aa][Nn][Yy]|[Aa][Ll][Ll])[[:space:]]*[(][[:space:]]*[Aa][Rr][Rr][Aa][Yy][[:space:]]*[[][[:space:]]*(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*)*))''([{]?[A-Za-z0-9_.,/-]*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])[A-Za-z0-9_.,/-]*[}]?)''((?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[[:space:]]+[Aa][Ss][[:space:]]+(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*[[:space:]]*[)])?[[:space:]]*,[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')[[:space:]]*[(][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'''\\1''\\2''[omitido]''', 'g'),
  -- S5p2b: par DENTRO de lista IN/ANY: só fica visível se a palavra sensível não for um componente inteiro do nome ('authenticated', 'awaiting_authorization' ficam; 'auth_hint' não)
  ('sql', 33, 'S5p2b', '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<=(?:(?:^|[^A-Za-z0-9_])[Ii][Nn][[:space:]]*[(][[:space:]]*(?:(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?|[(][[:space:]]*''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?(?:[[:space:]]*,[[:space:]]*''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?)*[[:space:]]*[)])[[:space:]]*,[[:space:]]*)*(?:[(][[:space:]]*(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*)*)?|(?:[Aa][Nn][Yy]|[Aa][Ll][Ll])[[:space:]]*[(][[:space:]]*[Aa][Rr][Rr][Aa][Yy][[:space:]]*[[][[:space:]]*(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*)*))''((?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?))''((?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[[:space:]]+[Aa][Ss][[:space:]]+(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*[[:space:]]*[)])?[[:space:]]*,[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')[[:space:]]*[(][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'''\\1''\\2''[omitido]''', 'g'),
  -- S5p2c (revisão 9): par invertido numa linha de IN: (('valor', 'nomeSensível')) com nome sensível inteiro
  ('sql', 34, 'S5p2c (revisão 9)', '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<=(?:(?:^|[^A-Za-z0-9_])[Ii][Nn][[:space:]]*[(][[:space:]]*(?:(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?|[(][[:space:]]*''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?(?:[[:space:]]*,[[:space:]]*''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?)*[[:space:]]*[)])[[:space:]]*,[[:space:]]*)*(?:[(][[:space:]]*(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*)*)?|(?:[Aa][Nn][Yy]|[Aa][Ll][Ll])[[:space:]]*[(][[:space:]]*[Aa][Rr][Rr][Aa][Yy][[:space:]]*[[][[:space:]]*(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*)*))(?<=[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''(?=(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*[)])', '''[omitido]''', 'g'),
  -- S5p3: par com aspas dobradas dentro de literal (EXECUTE '... ''apikey'', ''valor'' ...')
  ('sql', 35, 'S5p3', '''''([{]?[A-Za-z0-9_.,/-]*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])[A-Za-z0-9_.,/-]*[}]?)''''[[:space:]]*,[[:space:]]*''''[^'']*''''', E'''''\\1'''', ''''[omitido]''''', 'g'),
  -- S5g1 (revisão 9): literal ANTES, no mesmo grupo, de comparação com nome sensível: (v = 'x') AND (k = 'apiKey')
  ('sql', 36, 'S5g1 (revisão 9)', '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''(?=(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*(?:[)](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)+)?[)](?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*[(]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')', '''[omitido]''', 'g'),
  -- S5g2 (revisão 9): o mesmo sem parênteses: v = 'x' and k = 'apiKey'
  ('sql', 37, 'S5g2 (revisão 9)', '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''(?=(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')', '''[omitido]''', 'g'),
  -- S5g3.1 (revisão 9): literal DEPOIS, no mesmo grupo, de comparação com nome sensível: (k = 'apiKey') AND (v = 'x')
  ('sql', 38, 'S5g3.1 (revisão 9)', '((?:[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?:[(](?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|[(][Nn][Oo][Tt][[:space:]]*[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)][)])(?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*(?:[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*)*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- S5g4.1 (revisão 9): o mesmo sem parênteses: k = 'apiKey' and v = 'x'
  ('sql', 39, 'S5g4.1 (revisão 9)', '((?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- S5g3.2 (revisão 9): literal DEPOIS, no mesmo grupo, de comparação com nome sensível: (k = 'apiKey') AND (v = 'x')
  ('sql', 40, 'S5g3.2 (revisão 9)', '((?:[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?:[(](?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|[(][Nn][Oo][Tt][[:space:]]*[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)][)])(?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*(?:[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*)*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- S5g4.2 (revisão 9): o mesmo sem parênteses: k = 'apiKey' and v = 'x'
  ('sql', 41, 'S5g4.2 (revisão 9)', '((?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- S5g3.3 (revisão 9): literal DEPOIS, no mesmo grupo, de comparação com nome sensível: (k = 'apiKey') AND (v = 'x')
  ('sql', 42, 'S5g3.3 (revisão 9)', '((?:[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?:[(](?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|[(][Nn][Oo][Tt][[:space:]]*[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)][)])(?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*(?:[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*)*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- S5g4.3 (revisão 9): o mesmo sem parênteses: k = 'apiKey' and v = 'x'
  ('sql', 43, 'S5g4.3 (revisão 9)', '((?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- S5g3.4 (revisão 9): literal DEPOIS, no mesmo grupo, de comparação com nome sensível: (k = 'apiKey') AND (v = 'x')
  ('sql', 44, 'S5g3.4 (revisão 9)', '((?:[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?:[(](?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|[(][Nn][Oo][Tt][[:space:]]*[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)][)])(?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*(?:[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*)*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- S5g4.4 (revisão 9): o mesmo sem parênteses: k = 'apiKey' and v = 'x'
  ('sql', 45, 'S5g4.4 (revisão 9)', '((?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- S5g3.5 (revisão 9): literal DEPOIS, no mesmo grupo, de comparação com nome sensível: (k = 'apiKey') AND (v = 'x')
  ('sql', 46, 'S5g3.5 (revisão 9)', '((?:[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?:[(](?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|[(][Nn][Oo][Tt][[:space:]]*[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)][)])(?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*(?:[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*)*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- S5g4.5 (revisão 9): o mesmo sem parênteses: k = 'apiKey' and v = 'x'
  ('sql', 47, 'S5g4.5 (revisão 9)', '((?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- S5g3.6 (revisão 9): literal DEPOIS, no mesmo grupo, de comparação com nome sensível: (k = 'apiKey') AND (v = 'x')
  ('sql', 48, 'S5g3.6 (revisão 9)', '((?:[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?:[(](?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|[(][Nn][Oo][Tt][[:space:]]*[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)][)])(?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*(?:[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*)*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- S5g4.6 (revisão 9): o mesmo sem parênteses: k = 'apiKey' and v = 'x'
  ('sql', 49, 'S5g4.6 (revisão 9)', '((?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- PK1.1: literal depois de máscara entre aspas, por || ou adjacência
  ('sql', 50, 'PK1.1', '(''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- PK2.1: literal depois de máscara sem aspas, por ||, vírgula de argumentos ou adjacência
  ('sql', 51, 'PK2.1', '((?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1[omitido]', 'g'),
  -- PK1.2: literal depois de máscara entre aspas, por || ou adjacência
  ('sql', 52, 'PK1.2', '(''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- PK2.2: literal depois de máscara sem aspas, por ||, vírgula de argumentos ou adjacência
  ('sql', 53, 'PK2.2', '((?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1[omitido]', 'g'),
  -- PK1.3: literal depois de máscara entre aspas, por || ou adjacência
  ('sql', 54, 'PK1.3', '(''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- PK2.3: literal depois de máscara sem aspas, por ||, vírgula de argumentos ou adjacência
  ('sql', 55, 'PK2.3', '((?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1[omitido]', 'g'),
  -- PK1.4: literal depois de máscara entre aspas, por || ou adjacência
  ('sql', 56, 'PK1.4', '(''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- PK2.4: literal depois de máscara sem aspas, por ||, vírgula de argumentos ou adjacência
  ('sql', 57, 'PK2.4', '((?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1[omitido]', 'g'),
  -- PK1.5: literal depois de máscara entre aspas, por || ou adjacência
  ('sql', 58, 'PK1.5', '(''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- PK2.5: literal depois de máscara sem aspas, por ||, vírgula de argumentos ou adjacência
  ('sql', 59, 'PK2.5', '((?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1[omitido]', 'g'),
  -- PK1.6: literal depois de máscara entre aspas, por || ou adjacência
  ('sql', 60, 'PK1.6', '(''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- PK2.6: literal depois de máscara sem aspas, por ||, vírgula de argumentos ou adjacência
  ('sql', 61, 'PK2.6', '((?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1[omitido]', 'g'),
  -- PK1.7: literal depois de máscara entre aspas, por || ou adjacência
  ('sql', 62, 'PK1.7', '(''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- PK2.7: literal depois de máscara sem aspas, por ||, vírgula de argumentos ou adjacência
  ('sql', 63, 'PK2.7', '((?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1[omitido]', 'g'),
  -- PK1.8: literal depois de máscara entre aspas, por || ou adjacência
  ('sql', 64, 'PK1.8', '(''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1''[omitido]''', 'g'),
  -- PK2.8: literal depois de máscara sem aspas, por ||, vírgula de argumentos ou adjacência
  ('sql', 65, 'PK2.8', '((?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', E'\\1[omitido]', 'g')
),
-- >>> PC1-C4 INTEGRAÇÃO (início) · cadeia
cadeia as (
  -- PC1-C4: passo 0 = sem_comentarios(original) nos campos MASCARADO_PC1 (metadados continuam os do original);
  -- campo OMITIDO_PC1 não passa pela cadeia (sai o marcador de omissão em `seguros`).
  select c.id, c.caminho, c.modo, 0 as n, coalesce(s.sem, c.original) as txt
  from classificados_m c
  left join pc1_i2_semc s on s.id = c.id and s.caminho = c.caminho
  where c.modo <> 'acl'
    and not exists (select 1 from pc1_res p where p.id = c.id and p.caminho = c.caminho and p.estado = 'OMITIDO_PC1')
  union all
  select k.id, k.caminho, k.modo, k.n + 1, regexp_replace(k.txt, p.padrao, p.substituicao, p.flags)
  from cadeia k
  join passos p on p.modo = k.modo and p.n = k.n + 1
),
mascarados as (
  select c.id, c.caminho, c.original, c.campo_sql, c.motivo_modo_texto, c.todos_literais, c.modo,
         case when c.modo = 'acl' then c.original
              when c.modo = 'sql' and c.todos_literais
                then regexp_replace(k.txt, '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''[[]omitido)(?!''''(?!''))(?!(?:[Uu]&|[EeBbXxNn])?''[[]omitido)(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*''', '''[omitido]''', 'g')
              else k.txt end as mascarado
  from classificados_m c
  left join lateral (
    select k.txt from cadeia k where k.id = c.id and k.caminho = c.caminho order by k.n desc limit 1
  ) k on true
),
-- Detector residual: uma linha por padrão, também aplicado em ordem por CTE recursiva.
residuos(modo, n, padrao, flags) as (values
  ('texto', 1, 'eyJ[A-Za-z0-9_-]{8,}', 'i'),
  ('texto', 2, '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-)', 'i'),
  ('texto', 3, '[[:<:]]sk-[A-Za-z0-9_-]{20,}', 'i'),
  ('texto', 4, '(bearer|basic)([[:space:]]|%(25)*20|[+])+[A-Za-z0-9]', 'i'),
  ('texto', 5, '(bearer|basic)[[:space:]]*''[[:space:]]*[|][|][[:space:]]*''[A-Za-z0-9]', 'i'),
  ('texto', 6, '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=|:(?!:)|%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*(%(25)*22|["''])?(?!(bearer|basic)[[:space:]]+[[]omitido)[A-Za-z0-9]', 'i'),
  ('texto', 7, '://[^/@[:space:]]+:[^/@[:space:]]+@', 'i'),
  ('texto', 8, '%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff][^/@[:space:]]+%(25)*3[Aa][^/@[:space:]]+%(25)*40', 'i'),
  ('texto', 9, '%(25)*(3[0-9]|4[1-9A-Fa-f]|5[0-9Aa]|6[1-9A-Fa-f]|7[0-9Aa])', 'i'),
  ('texto', 10, '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[A-Za-z0-9]', 'i'),
  ('texto', 11, '''[A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*''[[:space:]]*,[[:space:]]*''[^''[]', 'i'),
  ('texto', 12, '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(?:[[:space:]]+(?:constant[[:space:]]+)?[a-z_][a-z0-9_.]*(?:[[:space:]]+(?:varying|precision))?(?:[(][0-9, ]*[)])?(?:[[][]])?(?:[[:space:]]+not[[:space:]]+null)?)[[:space:]]*(:=|=|default[[:space:]])[[:space:]]*[Ee]?[''"][A-Za-z0-9]', 'i'),
  ('texto', 13, '((?:[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?:[(]''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|[(][Nn][Oo][Tt][[:space:]]*[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)][)])(?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*(?:[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('texto', 14, '((?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('texto', 15, '(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[][^'']*''(?=(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*(?:[)](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)+)?[)](?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*[(]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')', 'c'),
  ('texto', 16, '(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[][^'']*''(?=(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')', 'c'),
  ('texto', 17, '''(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[[:space:]]+[Aa][Ss][[:space:]]+(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*[[:space:]]*[)])[[:space:]]*,[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')[[:space:]]*[(][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('texto', 18, '(^|[^A-Za-z0-9_])((?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:%(?:25)*22|")?''?(?:::[A-Za-z_]+)?[[:space:])]*(?::=|=>|=|:(?!:))[[:space:]]*)[$][A-Za-z_0-9]*[$][^$[]', 'c'),
  ('texto', 19, '(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:["'']|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[)]|,[[:space:]]*(?:[Ff][Aa][Ll][Ss][Ee]|[Tt][Rr][Uu][Ee])|[[:space:]])*(?::=|=>|=(?![>~])|:(?![:=])|<>|!=|!?~~?[*]?|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]])|[Tt][Oo](?=[[:space:]])|[Ww][Hh][Ee][Nn](?=[[:space:]])|(?:[Nn][Oo][Tt][[:space:]]+)?(?:[Ii][Ll][Ii][Kk][Ee]|[Ll][Ii][Kk][Ee]|[Ii][Nn])(?=[[:space:]]|[(])|[Ss][Ii][Mm][Ii][Ll][Aa][Rr][[:space:]]+[Tt][Oo](?=[[:space:]])|[Ii][Ss][[:space:]]+(?:[Nn][Oo][Tt][[:space:]]+)?[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm](?=[[:space:]]))[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('texto', 20, '(?:[Uu]&|[EeBbXxNn])?''[^''[][^'']*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*(?:=|<>|!=|[Ii][Nn][Tt][Oo](?:[[:space:]]+[Ss][Tt][Rr][Ii][Cc][Tt])?(?=[[:space:]])|[Aa][Ss](?=[[:space:]]))[[:space:]]*[(]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?(?![A-Za-z0-9_(.])', 'c'),
  ('texto', 21, '(?:[Ff][Oo][Rr][Mm][Aa][Tt][[:space:]]*[(]|[Rr][Aa][Ii][Ss][Ee][[:space:]]+(?:[A-Za-z]+[[:space:]]+)?)[[:space:]]*(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*(?:(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])|(?:[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc]))(?:[^'']|'''')*''[[:space:]]*,[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('texto', 22, '(?<![A-Za-z0-9_])(?:(?:[Ee][Xx][Tt][Ee][Nn][Ss][Ii][Oo][Nn][Ss]|[Pp][Gg][Cc][Rr][Yy][Pp][Tt][Oo]|[Pp][Uu][Bb][Ll][Ii][Cc]|[Vv][Aa][Uu][Ll][Tt])[.])?(?:[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]|[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]|[Cc][Rr][Ee][Aa][Tt][Ee]_[Ss][Ee][Cc][Rr][Ee][Tt]|[Uu][Pp][Dd][Aa][Tt][Ee]_[Ss][Ee][Cc][Rr][Ee][Tt]|[Ee][Nn][Cc][Rr][Yy][Pp][Tt]_[Ii][Vv]|[Dd][Ee][Cc][Rr][Yy][Pp][Tt]_[Ii][Vv]|[Ee][Nn][Cc][Rr][Yy][Pp][Tt]|[Dd][Ee][Cc][Rr][Yy][Pp][Tt]|[Vv][Ee][Rr][Ii][Ff][Yy]|[Cc][Rr][Yy][Pp][Tt]|[Hh][Mm][Aa][Cc]|[Ss][Ii][Gg][Nn])(?![A-Za-z0-9_])[[:space:]]*[(][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('texto', 23, '''[^'']*(?:(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*[=:][[:space:]]*"?|(?:[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+)''[[:space:]]*[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('texto', 24, '(?<![A-Za-z0-9_])[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][[:space:]]+(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('texto', 25, ('''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*)(?:[Uu]&|[EeBbXxNn])?''[^''[]'), 'c'),
  ('texto', 26, ('(?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*)(?:[Uu]&|[EeBbXxNn])?''[^''[]'), 'c'),
  ('texto', 27, '(?<!'')[[]omitido[^]'']*[]][A-Za-z0-9$]', 'c'),
  ('texto', 28, '(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:["'']|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[)]|,[[:space:]]*(?:[Ff][Aa][Ll][Ss][Ee]|[Tt][Rr][Uu][Ee])|[[:space:]])*(?::=|=>|=(?![>~])|:(?![:=])|<>|!=|!?~~?[*]?|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]])|[Tt][Oo](?=[[:space:]])|[Ww][Hh][Ee][Nn](?=[[:space:]])|(?:[Nn][Oo][Tt][[:space:]]+)?(?:[Ii][Ll][Ii][Kk][Ee]|[Ll][Ii][Kk][Ee]|[Ii][Nn])(?=[[:space:]]|[(])|[Ss][Ii][Mm][Ii][Ll][Aa][Rr][[:space:]]+[Tt][Oo](?=[[:space:]])|[Ii][Ss][[:space:]]+(?:[Nn][Oo][Tt][[:space:]]+)?[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm](?=[[:space:]]))[[:space:]]*[(]*case(?![A-Za-z0-9_$])[^;]*(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 1, '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<=(?:(?:^|[^A-Za-z0-9_])[Ii][Nn][[:space:]]*[(][[:space:]]*(?:(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?|[(][[:space:]]*''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?(?:[[:space:]]*,[[:space:]]*''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?)*[[:space:]]*[)])[[:space:]]*,[[:space:]]*)*(?:[(][[:space:]]*(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*)*)?|(?:[Aa][Nn][Yy]|[Aa][Ll][Ll])[[:space:]]*[(][[:space:]]*[Aa][Rr][Rr][Aa][Yy][[:space:]]*[[][[:space:]]*(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*)*))(?<=[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[][^'']*''(?=(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*[)])', 'c'),
  ('sql', 2, '((?:[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?:[(](?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|[(][Nn][Oo][Tt][[:space:]]*[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)][)])(?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*(?:[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*)*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 3, '((?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 4, '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[][^'']*''(?=(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*(?:[)](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)+)?[)](?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*[(]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')', 'c'),
  ('sql', 5, '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[][^'']*''(?=(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')', 'c'),
  ('sql', 6, '(?<![Jj][Ss][Oo][Nn](?:[Bb])?_[Tt][Yy][Pp][Ee][Oo][Ff][(][^()]*)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[[:space:]]+(?:[Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*(?:[[:space:]]+(?:[Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?(?:[(][0-9, ]*[)])?(?:[[][]])?(?:[[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(?:["'']|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[)]|,[[:space:]]*(?:[Ff][Aa][Ll][Ss][Ee]|[Tt][Rr][Uu][Ee])|[[:space:]])*(?::=|=>|=(?![>~])|:(?![:=])|<>|!=|!?~~?[*]?|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]])|[Tt][Oo](?=[[:space:]])|[Ww][Hh][Ee][Nn](?=[[:space:]])|(?:[Nn][Oo][Tt][[:space:]]+)?(?:[Ii][Ll][Ii][Kk][Ee]|[Ll][Ii][Kk][Ee]|[Ii][Nn])(?=[[:space:]]|[(])|[Ss][Ii][Mm][Ii][Ll][Aa][Rr][[:space:]]+[Tt][Oo](?=[[:space:]])|[Ii][Ss][[:space:]]+(?:[Nn][Oo][Tt][[:space:]]+)?[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm](?=[[:space:]]))[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?![Ee]?[''"](?:[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?:[Uu]&|[EeBbXxNn])?''[^''[]|"[^"[])', 'c'),
  ('sql', 7, '(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[[:space:]]+(?:[Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*(?:[[:space:]]+(?:[Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?(?:[(][0-9, ]*[)])?(?:[[][]])?(?:[[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(?:["'']|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[)]|,[[:space:]]*(?:[Ff][Aa][Ll][Ss][Ee]|[Tt][Rr][Uu][Ee])|[[:space:]])*(?::=|=>|=(?![>~])|:(?![:=])|<>|!=|!?~~?[*]?|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]])|[Tt][Oo](?=[[:space:]])|[Ww][Hh][Ee][Nn](?=[[:space:]])|(?:[Nn][Oo][Tt][[:space:]]+)?(?:[Ii][Ll][Ii][Kk][Ee]|[Ll][Ii][Kk][Ee]|[Ii][Nn])(?=[[:space:]]|[(])|[Ss][Ii][Mm][Ii][Ll][Aa][Rr][[:space:]]+[Tt][Oo](?=[[:space:]])|[Ii][Ss][[:space:]]+(?:[Nn][Oo][Tt][[:space:]]+)?[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm](?=[[:space:]]))[[:space:]]*[(]*[Cc][Aa][Ss][Ee](?![A-Za-z0-9_$])[^;]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 8, '[Jj][Ss][Oo][Nn](?:[Bb])?_[Tt][Yy][Pp][Ee][Oo][Ff][(][^()]*(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*[^()]*[)][[:space:]]*(?:=|<>|!=)[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''(?:object|array|string|number|boolean|null)''(?!''))(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 9, '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?:[Uu]&|[EeBbXxNn])?''[^''[](?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*(?:=|<>|!=|[Ii][Nn][Tt][Oo](?:[[:space:]]+[Ss][Tt][Rr][Ii][Cc][Tt])?(?=[[:space:]])|[Aa][Ss](?=[[:space:]]))[[:space:]]*[(]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?(?![A-Za-z0-9_(.])', 'c'),
  ('sql', 10, '(?:[Ff][Oo][Rr][Mm][Aa][Tt][[:space:]]*[(]|[Rr][Aa][Ii][Ss][Ee][[:space:]]+(?:[A-Za-z]+[[:space:]]+)?)[[:space:]]*(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*(?:(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])|(?:[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc]))(?:[^'']|'''')*''[[:space:]]*,[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 11, '(?<![A-Za-z0-9_])(?:(?:[Ee][Xx][Tt][Ee][Nn][Ss][Ii][Oo][Nn][Ss]|[Pp][Gg][Cc][Rr][Yy][Pp][Tt][Oo]|[Pp][Uu][Bb][Ll][Ii][Cc]|[Vv][Aa][Uu][Ll][Tt])[.])?(?:[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]|[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]|[Cc][Rr][Ee][Aa][Tt][Ee]_[Ss][Ee][Cc][Rr][Ee][Tt]|[Uu][Pp][Dd][Aa][Tt][Ee]_[Ss][Ee][Cc][Rr][Ee][Tt]|[Ee][Nn][Cc][Rr][Yy][Pp][Tt]_[Ii][Vv]|[Dd][Ee][Cc][Rr][Yy][Pp][Tt]_[Ii][Vv]|[Ee][Nn][Cc][Rr][Yy][Pp][Tt]|[Dd][Ee][Cc][Rr][Yy][Pp][Tt]|[Vv][Ee][Rr][Ii][Ff][Yy]|[Cc][Rr][Yy][Pp][Tt]|[Hh][Mm][Aa][Cc]|[Ss][Ii][Gg][Nn])(?![A-Za-z0-9_])[[:space:]]*[(][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 12, '(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[^'']|'''')*(?:(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*[=:][[:space:]]*"?|(?:[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+)''[[:space:]]*[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 13, '(?<![A-Za-z0-9_])[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][[:space:]]+(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 14, '(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:%(?:25)*22|")?''?(?:::[A-Za-z_]+)?[[:space:])]*(?::=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*(?<=^[^'']*''(?:[^'']*''[^'']*'')*[^'']*)(?![''"]{0,2}(?:[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)[''"]{0,2}[A-Za-z0-9]', 'c'),
  ('sql', 15, '[{,][[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*,[[:space:]]*(?<=^[^'']*''(?:[^'']*''[^'']*'')*[^'']*)"?[^,}"''[[:space:]]', 'c'),
  ('sql', 16, '(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[[:space:]]+(?:[Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*(?:[[:space:]]+(?:[Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?(?:[(][0-9, ]*[)])?(?:[[][]])?(?:[[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(?:%(?:25)*22|")?''?(?:::[A-Za-z_]+)?[[:space:])]*(?::=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!(?:(?:[a-z_][a-z0-9_]*|(?:NULL|TRUE|FALSE|CASE|ANY|ALL|SOME|NOT|EXISTS|ARRAY|ROW|NEW|OLD|DEFAULT|COALESCE|NULLIF|GREATEST|LEAST|CURRENT_DATE|CURRENT_TIMESTAMP|CURRENT_USER|SESSION_USER|LOCALTIMESTAMP)|[A-Z][A-Z_]*(?=[[:space:]]*[(.]))(?:[.][A-Za-z_][A-Za-z0-9_]*)*(?![A-Za-z0-9_$])|-?[0-9]{1,5}(?:[.][0-9]+)?(?![A-Za-z0-9_.])|[$][0-9]+(?![0-9])|[(]|[''"]|[Ee]''|[[]))(?![''"]{0,2}(?:[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)[A-Za-z0-9]', 'c'),
  ('sql', 17, '(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*[_.,/{-])?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Pp][Aa][Ss][Ss]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])[}]?|(?:(?:[Xx]-|[Pp][Rr][Oo][Xx][Yy]-)?[Aa][Uu][Tt][Hh][Oo][Rr][Ii][Zz][Aa][Tt][Ii][Oo][Nn]))''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[[:space:]]+[Aa][Ss][[:space:]]+(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*[[:space:]]*[)])?[[:space:]]*,[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')[[:space:]]*[(][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 18, '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<!(?:(?:^|[^A-Za-z0-9_])[Ii][Nn][[:space:]]*[(][[:space:]]*(?:(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?|[(][[:space:]]*''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?(?:[[:space:]]*,[[:space:]]*''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?)*[[:space:]]*[)])[[:space:]]*,[[:space:]]*)*(?:[(][[:space:]]*(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*)*)?|(?:[Aa][Nn][Yy]|[Aa][Ll][Ll])[[:space:]]*[(][[:space:]]*[Aa][Rr][Rr][Aa][Yy][[:space:]]*[[][[:space:]]*(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*)*))''[{]?[A-Za-z0-9_.,/-]*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])[A-Za-z0-9_.,/-]*[}]?''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[[:space:]]+[Aa][Ss][[:space:]]+(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*[[:space:]]*[)])?[[:space:]]*,[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')[[:space:]]*[(][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 19, '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<=(?:(?:^|[^A-Za-z0-9_])[Ii][Nn][[:space:]]*[(][[:space:]]*(?:(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?|[(][[:space:]]*''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?(?:[[:space:]]*,[[:space:]]*''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?)*[[:space:]]*[)])[[:space:]]*,[[:space:]]*)*(?:[(][[:space:]]*(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*)*)?|(?:[Aa][Nn][Yy]|[Aa][Ll][Ll])[[:space:]]*[(][[:space:]]*[Aa][Rr][Rr][Aa][Yy][[:space:]]*[[][[:space:]]*(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*)*))''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[[:space:]]+[Aa][Ss][[:space:]]+(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*[[:space:]]*[)])?[[:space:]]*,[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')[[:space:]]*[(][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 20, '''''[{]?[A-Za-z0-9_.,/-]*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])[A-Za-z0-9_.,/-]*[}]?''''[[:space:]]*,[[:space:]]*''''[^''[]', 'c'),
  ('sql', 21, '''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 22, '(?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 23, '(?<!'')[[]omitido[^]'']*[]][A-Za-z0-9$]', 'c'),
  ('sql', 24, 'eyJ[A-Za-z0-9_-]{8,}', 'i'),
  ('sql', 25, '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-)', 'i'),
  ('sql', 26, '[[:<:]]sk-[A-Za-z0-9_-]{20,}', 'i'),
  ('sql', 27, '(bearer|basic)([[:space:]]|%(25)*20|[+])+[A-Za-z0-9]', 'i'),
  ('sql', 28, '(bearer|basic)[[:space:]]*''[[:space:]]*[|][|][[:space:]]*''[A-Za-z0-9]', 'i'),
  ('sql', 29, '(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:%(?:25)*22|")?''?(?:::[A-Za-z_]+)?[[:space:])]*(?:%(?:25)*3[Dd]|%(?:25)*3[Aa])(?:[[:space:]]|%(25)*20)*(?:%(?:25)*22|["''])?(?!(?:bearer|basic)[[:space:]]+[[]omitido)[A-Za-z0-9]', 'i'),
  ('sql', 30, '://[^/@[:space:]]+:[^/@[:space:]]+@', 'i'),
  ('sql', 31, '%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff][^/@[:space:]]+%(25)*3[Aa][^/@[:space:]]+%(25)*40', 'i'),
  ('sql', 32, '%(25)*(3[0-9]|4[1-9A-Fa-f]|5[0-9Aa]|6[1-9A-Fa-f]|7[0-9Aa])', 'i'),
  ('sql', 33, '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[A-Za-z0-9]', 'i')
),
verificacao as (
  select m.id, m.caminho, m.modo, 0 as n, false as vestigio
  from mascarados m
  where m.modo <> 'acl'
  union all
  select v.id, v.caminho, v.modo, v.n + 1, v.vestigio or regexp_like(m.mascarado, r.padrao, r.flags)
  from verificacao v
  join residuos r on r.modo = v.modo and r.n = v.n + 1
  join mascarados m on m.id = v.id and m.caminho = v.caminho
),
-- >>> PC1-C4 INTEGRAÇÃO · seguros_r9 = seguros da R9, texto intacto
seguros_r9 as (
  select m.id, m.caminho, m.original, m.campo_sql, m.modo, m.motivo_modo_texto, m.todos_literais,
         case
           when m.modo = 'acl' then m.original
           when m.modo = 'texto' and m.todos_literais and position('''' in m.original) > 0
             then '[omitido: literal em contexto sensível sem leitura segura do SQL]'
           when (select v.vestigio from verificacao v where v.id = m.id and v.caminho = m.caminho
                 order by v.n desc limit 1)
             then '[omitido: possível segredo não mascarado com segurança]'
           else m.mascarado
         end as texto_seguro
  from mascarados m
),
-- >>> PC1-C4 INTEGRAÇÃO · seguros (escolha por campo)
seguros as (
  select s.id, s.caminho, s.original, s.campo_sql, s.modo, s.motivo_modo_texto, s.todos_literais,
         case when p.estado = 'OMITIDO_PC1' then p.saida
              when p.estado = 'MASCARADO_PC1' then coalesce(i.saida, E'[omitido: comentário sem delimitação segura]')
              else s.texto_seguro end as texto_seguro,
         -- D-L1-4 / P-PC1-2: só campo SQL; nº de comentários trocados por marcador; 0 sem comentário trocado; nulo se omitido
         case when not s.campo_sql then null
              when p.estado = 'OMITIDO_PC1' then null
              when p.estado = 'MASCARADO_PC1' then case when i.estado = 'MASCARADO_I2' then p.cm end
              else coalesce(p.cm, 0) end as comentarios_mascarados,
         p.estado as pc1_estado, p.regra as pc1_regra, i.estado as pc1_i2_estado, i.motivo as pc1_i2_motivo
  from seguros_r9 s
  left join pc1_res p on p.id = s.id and p.caminho = s.caminho
  left join pc1_i2_res i on i.id = s.id and i.caminho = s.caminho
),
-- <<< PC1-C4 INTEGRAÇÃO (fim)
alteradas as (
  select s.id, s.caminho, s.texto_seguro,
         row_number() over (partition by s.id order by s.caminho) as n
  from seguros s
  where s.texto_seguro is distinct from s.original
),
reconstrucao as (
  select b.id, 0::bigint as n, b.resultado as doc
  from b0 b
  union all
  select r.id, r.n + 1, jsonb_set(r.doc, a.caminho, to_jsonb(a.texto_seguro))
  from reconstrucao r
  join alteradas a on a.id = r.id and a.n = r.n + 1
),
protegido as (
  select distinct on (r.id) r.id, r.doc
  from reconstrucao r
  order by r.id, r.n desc
),
contagem as (
  select s.id,
         count(*) filter (where s.texto_seguro is distinct from s.original) as textos_alterados_pela_mascara,
         count(*) filter (where s.texto_seguro like '[omitido: %') as textos_omitidos_inteiros,
         count(*) filter (where s.modo = 'sql') as campos_sql_lidos_por_contexto,
         count(*) filter (where s.campo_sql and s.modo = 'texto') as campos_sql_em_modo_texto,
         coalesce(jsonb_agg(jsonb_build_object(
             'caminho', array_to_string(s.caminho, '.'),
             'modo', s.modo,
             'motivo_do_modo_texto', s.motivo_modo_texto,
             'situacao', case when s.original like '[omitido: %' then 'omitido inteiro pela própria consulta'
                              when s.texto_seguro like '[omitido: %' then 'omitido inteiro'
                              when s.texto_seguro is distinct from s.original
                                then 'mascarado em ' || (regexp_count(s.texto_seguro, '[[]omitido') + coalesce(s.comentarios_mascarados, 0)) || ' trecho(s)'
                              else 'intacto' end)
             || case when s.campo_sql then jsonb_build_object('comentarios_mascarados', s.comentarios_mascarados) else '{}'::jsonb end
           order by s.caminho)
           filter (where s.texto_seguro is distinct from s.original or s.texto_seguro like '[omitido: %'
                    or (s.campo_sql and s.modo = 'texto')), '[]'::jsonb)
           as textos_nao_exibidos_integralmente
  from seguros s
  group by s.id
)
-- ===== FIM DO MOTOR =====
select f.i, f.nome, f.args, length(f.original) as tamanho, s.modo, s.motivo_modo_texto,
       case when s.texto_seguro = f.original then 'INALTERADO'
            when s.texto_seguro like '[omitido: %' then 'OMITIDO' else 'MASCARADO' end as resultado,
       case when s.texto_seguro <> f.original then s.texto_seguro end as texto_protegido
from fx f join seguros s on s.id = f.i::text and s.caminho = array['definicao']
order by f.i;

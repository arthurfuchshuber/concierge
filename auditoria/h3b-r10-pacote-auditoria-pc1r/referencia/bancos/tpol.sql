--
-- PostgreSQL database dump
--

\restrict bWAhIpArGIJK5fzhW9N0bVAVV3i4KO915cS5WptIAaCE0HFAArudpsSxBu3lLsc

-- Dumped from database version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'SQL_ASCII';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: auth; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA auth;


--
-- Name: cron; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA cron;


--
-- Name: extensions; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA extensions;


--
-- Name: net; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA net;


--
-- Name: realtime; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA realtime;


--
-- Name: storage; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA storage;


--
-- Name: vault; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA vault;


--
-- Name: pg_trgm; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;


--
-- Name: EXTENSION pg_trgm; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pg_trgm IS 'text similarity measurement and index searching based on trigrams';


--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;


--
-- Name: EXTENSION pgcrypto; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pgcrypto IS 'cryptographic functions';


--
-- Name: unaccent; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA public;


--
-- Name: EXTENSION unaccent; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION unaccent IS 'text search dictionary that removes accents';


--
-- Name: uuid-ossp; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA public;


--
-- Name: EXTENSION "uuid-ossp"; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION "uuid-ossp" IS 'generate universally unique identifiers (UUIDs)';


--
-- Name: access_mode; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.access_mode AS ENUM (
    'public',
    'pin'
);


--
-- Name: account_member_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.account_member_role AS ENUM (
    'owner',
    'agent',
    'viewer'
);


--
-- Name: account_member_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.account_member_status AS ENUM (
    'pending',
    'active',
    'revoked'
);


--
-- Name: app_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.app_role AS ENUM (
    'admin',
    'host'
);


--
-- Name: chat_conversation_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.chat_conversation_status AS ENUM (
    'ai',
    'needs_human',
    'assigned',
    'resolved'
);


--
-- Name: chat_sender_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.chat_sender_type AS ENUM (
    'guest',
    'ai',
    'human',
    'system'
);


--
-- Name: guide_language; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.guide_language AS ENUM (
    'pt',
    'en'
);


--
-- Name: member_permission; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.member_permission AS ENUM (
    'chat_respond',
    'ai_train',
    'library_edit',
    'clients_manage',
    'trial_manage',
    'pricing_override',
    'library_view',
    'ai_view',
    'chat_view',
    'operation_view',
    'operation_edit',
    'guests_view',
    'guests_edit'
);


--
-- Name: permission_access_level; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.permission_access_level AS ENUM (
    'NONE',
    'READ',
    'WRITE'
);


--
-- Name: permission_migration_mode; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.permission_migration_mode AS ENUM (
    'legacy',
    'monitoring',
    'enforced',
    'completed'
);


--
-- Name: permission_node_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.permission_node_type AS ENUM (
    'PAGE',
    'SUBPAGE',
    'TAB',
    'RESOURCE',
    'FIELD',
    'SECTION'
);


--
-- Name: permission_scope_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.permission_scope_type AS ENUM (
    'GLOBAL',
    'TENANT',
    'CLIENT',
    'PROPERTY',
    'RECORD'
);


--
-- Name: permission_system_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.permission_system_role AS ENUM (
    'OWNER',
    'SYSTEM',
    'ADMIN_SAAS',
    'CRON',
    'INTEGRATION'
);


--
-- Name: rec_scope; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.rec_scope AS ENUM (
    'nearby',
    'city'
);


--
-- Name: rec_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.rec_type AS ENUM (
    'restaurant',
    'bar',
    'cafe',
    'beach',
    'attraction',
    'market',
    'pharmacy',
    'park',
    'nightlife',
    'shopping',
    'other'
);


--
-- Name: vector; Type: DOMAIN; Schema: public; Owner: -
--

CREATE DOMAIN public.vector AS real[];


--
-- Name: email(); Type: FUNCTION; Schema: auth; Owner: -
--

CREATE FUNCTION auth.email() RETURNS text
    LANGUAGE sql STABLE
    AS $$ select current_setting('request.jwt.claim.email', true) $$;


--
-- Name: jwt(); Type: FUNCTION; Schema: auth; Owner: -
--

CREATE FUNCTION auth.jwt() RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;


--
-- Name: role(); Type: FUNCTION; Schema: auth; Owner: -
--

CREATE FUNCTION auth.role() RETURNS text
    LANGUAGE sql STABLE
    AS $$ select current_setting('request.jwt.claim.role', true) $$;


--
-- Name: uid(); Type: FUNCTION; Schema: auth; Owner: -
--

CREATE FUNCTION auth.uid() RETURNS uuid
    LANGUAGE sql STABLE
    AS $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;


--
-- Name: alter_job(bigint, text, text, text, text, boolean); Type: FUNCTION; Schema: cron; Owner: -
--

CREATE FUNCTION cron.alter_job(job_id bigint, schedule text DEFAULT NULL::text, command text DEFAULT NULL::text, database text DEFAULT NULL::text, username text DEFAULT NULL::text, active boolean DEFAULT NULL::boolean) RETURNS void
    LANGUAGE sql
    AS $$ select $$;


--
-- Name: schedule(text, text); Type: FUNCTION; Schema: cron; Owner: -
--

CREATE FUNCTION cron.schedule(schedule text, command text) RETURNS bigint
    LANGUAGE sql
    AS $$ insert into cron.job(schedule, command) values (schedule, command) returning jobid $$;


--
-- Name: schedule(text, text, text); Type: FUNCTION; Schema: cron; Owner: -
--

CREATE FUNCTION cron.schedule(job_name text, schedule text, command text) RETURNS bigint
    LANGUAGE sql
    AS $$ insert into cron.job(jobname, schedule, command) values (job_name, schedule, command) returning jobid $$;


--
-- Name: unschedule(bigint); Type: FUNCTION; Schema: cron; Owner: -
--

CREATE FUNCTION cron.unschedule(job_id bigint) RETURNS boolean
    LANGUAGE sql
    AS $$ delete from cron.job where jobid = job_id returning true $$;


--
-- Name: unschedule(text); Type: FUNCTION; Schema: cron; Owner: -
--

CREATE FUNCTION cron.unschedule(job_name text) RETURNS boolean
    LANGUAGE sql
    AS $$ delete from cron.job where jobname = job_name returning true $$;


--
-- Name: http_post(text, jsonb, jsonb, jsonb, integer); Type: FUNCTION; Schema: extensions; Owner: -
--

CREATE FUNCTION extensions.http_post(url text, body jsonb DEFAULT '{}'::jsonb, params jsonb DEFAULT '{}'::jsonb, headers jsonb DEFAULT '{}'::jsonb, timeout_milliseconds integer DEFAULT 5000) RETURNS bigint
    LANGUAGE sql
    AS $$ select 0::bigint $$;


--
-- Name: http_get(text, jsonb, jsonb, integer); Type: FUNCTION; Schema: net; Owner: -
--

CREATE FUNCTION net.http_get(url text, params jsonb DEFAULT '{}'::jsonb, headers jsonb DEFAULT '{}'::jsonb, timeout_milliseconds integer DEFAULT 5000) RETURNS bigint
    LANGUAGE sql
    AS $$ select 0::bigint $$;


--
-- Name: http_post(text, jsonb, jsonb, jsonb, integer); Type: FUNCTION; Schema: net; Owner: -
--

CREATE FUNCTION net.http_post(url text, body jsonb DEFAULT '{}'::jsonb, params jsonb DEFAULT '{}'::jsonb, headers jsonb DEFAULT '{}'::jsonb, timeout_milliseconds integer DEFAULT 5000) RETURNS bigint
    LANGUAGE sql
    AS $$ select 0::bigint $$;


--
-- Name: _may_inspect_user(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public._may_inspect_user(_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN coalesce(auth.role(), '') NOT IN ('anon', 'authenticated')
    WHEN _user_id = auth.uid() THEN true
    ELSE public.has_role(auth.uid(), 'admin'::public.app_role)
  END
$$;


--
-- Name: accept_account_invite_on_signup(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.accept_account_invite_on_signup() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  -- No-op: acceptance now requires explicit user action via PendingInviteDialog.
  RETURN NEW;
END;
$$;


--
-- Name: accept_admin_invite_on_signup(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.accept_admin_invite_on_signup() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE inv_id uuid;
BEGIN
  IF NEW.email_confirmed_at IS NULL THEN RETURN NEW; END IF;
  -- Só provedores que comprovam o e-mail (senha com confirmação ou Google).
  IF coalesce(NEW.raw_app_meta_data->>'provider', '') NOT IN ('email', 'google') THEN RETURN NEW; END IF;
  SELECT id INTO inv_id FROM public.admin_invites
    WHERE lower(email) = lower(NEW.email) AND status = 'pending' LIMIT 1;
  IF inv_id IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin') ON CONFLICT DO NOTHING;
    UPDATE public.admin_invites SET status = 'accepted', accepted_user_id = NEW.id, accepted_at = now(), updated_at = now() WHERE id = inv_id;
    INSERT INTO public.audit_logs (user_id, user_email, action, entity_type, entity_id, metadata)
    VALUES (NEW.id, NEW.email, 'admin_invite.accepted', 'admin_invites', inv_id::text, '{}'::jsonb);
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: accept_my_account_invite(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.accept_my_account_invite(_invite_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  inv RECORD;
  caller_id uuid := auth.uid();
  caller_email text;
BEGIN
  IF caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  -- Usa o e-mail CONFIRMADO do cadastro, nunca só o claim do token.
  SELECT lower(u.email) INTO caller_email
    FROM auth.users u
   WHERE u.id = caller_id AND u.email_confirmed_at IS NOT NULL;
  IF caller_email IS NULL OR caller_email = '' THEN
    RAISE EXCEPTION 'E-mail não confirmado' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO inv FROM public.account_member_invites
   WHERE id = _invite_id
     AND status = 'pending'
     AND lower(email) = caller_email
     AND expires_at > now();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Convite não encontrado ou expirado' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.account_members (owner_id, member_user_id, role, status, invited_by)
  VALUES (inv.owner_id, caller_id, inv.role, 'active'::public.account_member_status, inv.invited_by)
  ON CONFLICT (owner_id, member_user_id) DO UPDATE
    SET role = EXCLUDED.role, status = 'active'::public.account_member_status, updated_at = now();

  UPDATE public.account_member_invites
     SET status = 'accepted', accepted_user_id = caller_id, accepted_at = now(), updated_at = now()
   WHERE id = inv.id;

  INSERT INTO public.audit_logs (user_id, user_email, action, entity_type, entity_id, metadata)
  VALUES (caller_id, caller_email, 'account_invite.accepted', 'account_member_invites', inv.id::text,
    jsonb_build_object('owner_id', inv.owner_id, 'role', inv.role, 'via', 'popup'));
  RETURN TRUE;
END;
$$;


--
-- Name: account_member_role_of(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.account_member_role_of(_user_id uuid, _owner_id uuid) RETURNS public.account_member_role
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT role FROM public.account_members
  WHERE member_user_id = _user_id AND owner_id = _owner_id AND status = 'active'
    AND (public._may_inspect_user(_user_id) OR _owner_id = auth.uid())
  LIMIT 1;
$$;


--
-- Name: ai_cost_adjust(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ai_cost_adjust(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare
  o public.ai_cost_ledger;
  v_attempt uuid;
  v_kind text := p->>'kind';
  v_delta numeric;
  v_provider_cost numeric;
  v_current numeric;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return jsonb_build_object('result', 'invalid', 'reason', 'payload'); end if;
  begin
    v_attempt := (p->>'attempt_id')::uuid;
    v_delta := nullif(p->>'calculated_delta_usd', '')::numeric;
    v_provider_cost := nullif(p->>'provider_cost_usd', '')::numeric;
  exception when others then
    return jsonb_build_object('result', 'invalid', 'reason', 'types');
  end;
  if v_attempt is null or v_kind is null or v_kind not in ('correction', 'reversal', 'provider_reconciliation')
     or length(coalesce(p->>'reason', '')) not between 3 and 500
     or (v_kind = 'correction' and (v_delta is null or v_delta = 0 or v_provider_cost is not null))
     or (v_kind = 'reversal' and (v_delta is not null or v_provider_cost is not null))
     or (v_kind = 'provider_reconciliation' and (v_delta is not null or v_provider_cost is null or v_provider_cost < 0
                                                  or coalesce(p->>'provider_cost_source', '') = '')) then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  select * into o from public.ai_cost_ledger where id = v_attempt and event = 'attempt_open' for update;
  if not found then return jsonb_build_object('result', 'missing'); end if;
  select a.calculated_cost_usd into v_current from public.ai_cost_attempts a where a.attempt_id = v_attempt and a.settled_at is not null;
  if not found then return jsonb_build_object('result', 'not_settled'); end if;
  if v_kind = 'reversal' then
    if coalesce(v_current, 0) = 0 then return jsonb_build_object('result', 'nothing_to_reverse'); end if;
    v_delta := -v_current;
  elsif v_kind = 'correction' and coalesce(v_current, 0) + v_delta < 0 then
    return jsonb_build_object('result', 'invalid', 'reason', 'negative_total');
  end if;

  perform set_config('ai_cost.writer', 'on', true);
  insert into public.ai_cost_ledger
    (event, attempt_id, ai_call_id, attempt_no, budget_at, tenant_id, property_id, reservation_id, conversation_id, turn_id,
     message_id, scope, missing_ids, unattributed_reason, origin, budget_domain, route, upstream_provider, model_id, wire,
     price_modality, calculated_cost_usd, provider_cost_usd, provider_cost_source, trace_id, adjustment_kind, reason, metadata)
  values
    ('adjustment', o.id, o.ai_call_id, o.attempt_no, o.budget_at, o.tenant_id, o.property_id, o.reservation_id,
     o.conversation_id, o.turn_id, o.message_id, o.scope, o.missing_ids, o.unattributed_reason, o.origin, o.budget_domain,
     o.route, o.upstream_provider, o.model_id, o.wire, o.price_modality, v_delta, v_provider_cost,
     case when v_provider_cost is not null then p->>'provider_cost_source' end, o.trace_id, v_kind, p->>'reason',
     case when jsonb_typeof(p->'metadata') = 'object' then p->'metadata' else '{}'::jsonb end);
  perform set_config('ai_cost.writer', 'off', true);
  return jsonb_build_object('result', 'adjusted', 'calculated_delta_usd', v_delta);
end $$;


--
-- Name: ai_cost_ledger_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ai_cost_ledger_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare v_owner name;
begin
  if tg_op <> 'INSERT' then
    raise exception 'ai_cost_ledger é somente de acréscimo: % recusado', tg_op using errcode = '42501';
  end if;
  select r.rolname into v_owner from pg_catalog.pg_class c join pg_catalog.pg_roles r on r.oid = c.relowner
   where c.oid = 'public.ai_cost_ledger'::regclass;
  if current_user <> v_owner or coalesce(current_setting('ai_cost.writer', true), '') <> 'on' then
    raise exception 'ai_cost_ledger só é gravado pelas funções do livro de custos (papel %)', current_user using errcode = '42501';
  end if;
  return new;
end $$;


--
-- Name: ai_cost_open_attempt(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ai_cost_open_attempt(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
declare
  v_id uuid := gen_random_uuid();
  v_origin text := p->>'origin';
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
  if p is null or jsonb_typeof(p) <> 'object' then return jsonb_build_object('result', 'invalid', 'reason', 'payload'); end if;
  v_domain := public.ai_cost_origin_domain(v_origin);
  if v_domain is null then return jsonb_build_object('result', 'invalid', 'reason', 'origin'); end if;
  begin
    v_call := (p->>'ai_call_id')::uuid;
    v_no := (p->>'attempt_no')::integer;
    v_tenant := nullif(p->>'tenant_id', '')::uuid;
    v_property := nullif(p->>'property_id', '')::uuid;
    v_reservation := nullif(p->>'reservation_id', '')::uuid;
    v_conversation := nullif(p->>'conversation_id', '')::uuid;
    v_turn := nullif(p->>'turn_id', '')::uuid;
    v_message := nullif(p->>'message_id', '')::uuid;
    v_reserved := nullif(p->>'reserved_cost_usd', '')::numeric;
    v_limit := nullif(p->>'daily_cost_limit_usd', '')::numeric;
    v_ceiling := nullif(p->>'turn_cost_ceiling_usd', '')::numeric;
  exception when others then
    return jsonb_build_object('result', 'invalid', 'reason', 'types');
  end;
  if v_call is null or v_no is null or v_no < 1 or v_no > 100
     or coalesce(p->>'route', '') = '' or coalesce(p->>'model_id', '') = '' or coalesce(p->>'wire', '') = ''
     or (v_reserved is not null and v_reserved < 0) then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;

  -- hierarquia: do identificador mais específico para cima; o que o chamador informou tem de coincidir com o banco
  if v_turn is not null then
    select * into v_turn_row from public.guest_ai_turns where id = v_turn;
    if not found then return jsonb_build_object('result', 'invalid', 'reason', 'turn'); end if;
    if (v_tenant is not null and v_tenant <> v_turn_row.tenant_id) or (v_property is not null and v_property <> v_turn_row.property_id)
       or (v_conversation is not null and v_conversation <> v_turn_row.conversation_id)
       or (v_message is not null and v_message <> v_turn_row.trigger_message_id) then
      return jsonb_build_object('result', 'invalid', 'reason', 'scope');
    end if;
    v_tenant := v_turn_row.tenant_id;
    v_property := v_turn_row.property_id;
    v_conversation := v_turn_row.conversation_id;
    v_message := v_turn_row.trigger_message_id;
    v_budget_at := v_turn_row.generation_started_at;
    v_covered := v_turn_row.state = 'generating';
  end if;
  -- os identificadores vindos do turno já foram conferidos na reivindicação: não são revalidados (a tentativa de um
  -- turno real nunca é recusada porque uma linha de apoio sumiu)
  if v_message is not null and v_turn is null then
    select m.conversation_id into v_found from public.property_chat_messages m where m.id = v_message;
    if not found then return jsonb_build_object('result', 'invalid', 'reason', 'message'); end if;
    if v_conversation is not null and v_conversation <> v_found then return jsonb_build_object('result', 'invalid', 'reason', 'scope'); end if;
    v_conversation := v_found;
  end if;
  if v_conversation is not null then
    select c.property_id, c.reservation_id into v_found, v_found2 from public.property_chat_conversations c where c.id = v_conversation;
    if not found then
      if v_turn is null then return jsonb_build_object('result', 'invalid', 'reason', 'conversation'); end if;
      v_found := v_property;
      v_found2 := null;
    end if;
    if v_property is not null and v_property <> v_found then return jsonb_build_object('result', 'invalid', 'reason', 'scope'); end if;
    v_property := v_found;
    -- a reserva da conversa só vale se existir e for do mesmo imóvel; senão o custo fica sem reserva (nunca na alheia)
    if v_found2 is not null and not exists (select 1 from public.property_reservations r where r.id = v_found2 and r.property_id = v_property) then
      v_found2 := null;
    end if;
    if v_reservation is not null and v_reservation is distinct from v_found2 then return jsonb_build_object('result', 'invalid', 'reason', 'scope'); end if;
    v_reservation := v_found2;
  end if;
  if v_reservation is not null and v_conversation is null then
    select r.property_id into v_found from public.property_reservations r where r.id = v_reservation;
    if not found then return jsonb_build_object('result', 'invalid', 'reason', 'reservation'); end if;
    if v_property is not null and v_property <> v_found then return jsonb_build_object('result', 'invalid', 'reason', 'scope'); end if;
    v_property := v_found;
  end if;
  if v_property is not null and v_turn is null then
    select pr.owner_id into v_found from public.properties pr where pr.id = v_property;
    if not found or v_found is null then return jsonb_build_object('result', 'invalid', 'reason', 'property'); end if;
    if v_tenant is not null and v_tenant <> v_found then return jsonb_build_object('result', 'invalid', 'reason', 'scope'); end if;
    v_tenant := v_found;
  end if;
  if v_tenant is null and coalesce(p->>'unattributed_reason', '') !~ '^[a-z][a-z0-9_]{2,63}$' then
    return jsonb_build_object('result', 'invalid', 'reason', 'unattributed_reason');
  end if;
  if v_domain = 'guest_ai' and (v_tenant is null or v_reserved is null) then
    return jsonb_build_object('result', 'invalid', 'reason', 'guest_ai_scope');
  end if;
  v_scope := case when v_turn is not null then 'turn' when v_message is not null then 'message'
                  when v_conversation is not null then 'conversation' when v_reservation is not null then 'reservation'
                  when v_property is not null then 'property' when v_tenant is not null then 'tenant' else 'platform' end;
  v_missing := array_remove(array[
    case when v_tenant is null then 'tenant_id' end, case when v_property is null then 'property_id' end,
    case when v_reservation is null then 'reservation_id' end, case when v_conversation is null then 'conversation_id' end,
    case when v_turn is null then 'turn_id' end, case when v_message is null then 'message_id' end], null);

  -- orçamento existente: chamada da IA de atendimento fora de uma geração em curso passa pela MESMA regra do turno
  if v_domain = 'guest_ai' and not v_covered and v_limit is not null then
    if v_limit <= 0 or v_ceiling is null or v_ceiling <= 0 or v_ceiling > 1 then
      return jsonb_build_object('result', 'invalid', 'reason', 'budget_arguments');
    end if;
    v_reserve := least(v_ceiling, 0.15);
    perform pg_advisory_xact_lock(hashtext('guest_ai_turns_budget'), hashtext(v_tenant::text));
    select * into v_state from public.guest_ai_budget_state(v_tenant, v_property, v_limit, v_reserve);
    v_blocked := v_state.account_spent + v_reserve > v_state.account_cap
                 or (v_property is not null and v_state.listing_spent + v_reserve > 3 * v_state.unit);
  end if;

  perform set_config('ai_cost.writer', 'on', true);
  insert into public.ai_cost_ledger
    (id, event, attempt_id, ai_call_id, attempt_no, budget_at, tenant_id, property_id, reservation_id, conversation_id,
     turn_id, message_id, scope, missing_ids, unattributed_reason, origin, budget_domain, route, upstream_provider,
     model_id, wire, price_modality, price_input, price_output, price_cache_read, price_keys, catalog_version,
     reserved_cost_usd, trace_id, metadata)
  values
    (v_id, case when v_blocked then 'blocked' else 'attempt_open' end, v_id, v_call, v_no, v_budget_at, v_tenant, v_property,
     v_reservation, v_conversation, v_turn, v_message, v_scope, v_missing,
     case when v_tenant is null then p->>'unattributed_reason' end, v_origin, v_domain, p->>'route',
     nullif(p->>'upstream_provider', ''), p->>'model_id', p->>'wire', nullif(p->>'price_modality', ''),
     nullif(p->>'price_input', '')::numeric, nullif(p->>'price_output', '')::numeric, nullif(p->>'price_cache_read', '')::numeric,
     case when jsonb_typeof(p->'price_keys') = 'object' then p->'price_keys' end, nullif(p->>'catalog_version', ''),
     v_reserved, left(nullif(p->>'trace_id', ''), 120),
     case when v_blocked then jsonb_build_object('blocked_by', 'budget_daily_exceeded') else '{}'::jsonb end);
  perform set_config('ai_cost.writer', 'off', true);

  if v_blocked then return jsonb_build_object('result', 'budget_daily_exceeded', 'attempt_id', v_id); end if;
  return jsonb_build_object('result', 'opened', 'attempt_id', v_id, 'budget_domain', v_domain, 'scope', v_scope);
end $_$;


--
-- Name: ai_cost_origin_domain(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ai_cost_origin_domain(p_origin text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  select case p_origin
    -- origins:begin
    when 'guest_reply.generation' then 'guest_ai'
    when 'guest_reply.ops_signals' then 'guest_ai'
    when 'guest_reply.decision_topic' then 'guest_ai'
    when 'guest_reply.decision_reply' then 'guest_ai'
    when 'incident.detection' then 'guest_ai'
    when 'learning.team_message' then 'guest_ai'
    when 'learning.resolved_conversation' then 'guest_ai'
    when 'guest_memory.stay_summary' then 'guest_ai'
    when 'team_assist.instructed_reply' then 'guest_ai'
    when 'team_assist.scope_warning' then 'guest_ai'
    when 'team_assist.regional_classification' then 'guest_ai'
    when 'translation.message' then 'none'
    when 'guide.daily_tip' then 'none'
    when 'guide.city_news_curation' then 'none'
    when 'guide.city_event_dates' then 'none'
    when 'guide.recommendations_curation' then 'none'
    when 'document.guest_document_check' then 'none'
    when 'document.contract_extraction' then 'none'
    when 'ops.host_milestone' then 'none'
    when 'panel.assistant' then 'panel_assistant'
    when 'knowledge.index_embedding' then 'none'
    when 'knowledge.query_embedding' then 'none'
    when 'audio.transcription' then 'none'
    -- origins:end
    else null end;
$$;


--
-- Name: ai_cost_rollup(text, timestamp with time zone, timestamp with time zone, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ai_cost_rollup(p_level text, p_from timestamp with time zone, p_to timestamp with time zone, p_tenant_id uuid DEFAULT NULL::uuid) RETURNS TABLE(level_key text, calls bigint, attempts bigint, calculated_cost_usd numeric, unconfirmed_attempts bigint, unconfirmed_reserved_usd numeric, unpriced_attempts bigint, provider_cost_usd numeric, input_tokens numeric, output_tokens numeric)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
begin
  if p_level is null or p_level not in ('tenant', 'property', 'reservation', 'conversation', 'turn', 'message', 'call', 'attempt', 'origin', 'route_model') then
    raise exception 'nível de consolidação desconhecido: %', p_level using errcode = '22023';
  end if;
  return query
  select x.k, count(distinct x.ai_call_id), count(*), coalesce(sum(x.calculated_cost_usd), 0),
         count(*) filter (where x.cost_status = 'unconfirmed'),
         coalesce(sum(x.reserved_cost_usd) filter (where x.cost_status = 'unconfirmed'), 0),
         count(*) filter (where x.cost_status in ('not_priced', 'unknown')),
         sum(x.provider_cost_usd), coalesce(sum(x.input_tokens), 0), coalesce(sum(x.output_tokens), 0)
    from (
      select a.*, case p_level
               when 'tenant' then a.tenant_id::text when 'property' then a.property_id::text
               when 'reservation' then a.reservation_id::text when 'conversation' then a.conversation_id::text
               when 'turn' then a.turn_id::text when 'message' then a.message_id::text
               when 'call' then a.ai_call_id::text when 'attempt' then a.attempt_id::text
               when 'origin' then a.origin else a.route || '|' || a.model_id || '|' || a.wire end as k
        from public.ai_cost_attempts a
       where a.occurred_at >= p_from and a.occurred_at < p_to and (p_tenant_id is null or a.tenant_id = p_tenant_id)
    ) x
   group by x.k;
end $$;


--
-- Name: ai_cost_settle_attempt(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ai_cost_settle_attempt(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare
  o public.ai_cost_ledger;
  v_attempt uuid;
  v_in bigint;
  v_out bigint;
  v_reasoning bigint;
  v_cached bigint;
  v_consumption text := p->>'consumption';
  v_source text := p->>'usage_source';
  v_cost numeric;
  v_basis text;
  v_provider_cost numeric;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return jsonb_build_object('result', 'invalid', 'reason', 'payload'); end if;
  begin
    v_attempt := (p->>'attempt_id')::uuid;
    v_in := nullif(p->>'input_tokens', '')::bigint;
    v_out := nullif(p->>'output_tokens', '')::bigint;
    v_reasoning := nullif(p->>'reasoning_tokens', '')::bigint;
    v_cached := nullif(p->>'cached_input_tokens', '')::bigint;
    v_provider_cost := nullif(p->>'provider_cost_usd', '')::numeric;
  exception when others then
    return jsonb_build_object('result', 'invalid', 'reason', 'types');
  end;
  if v_attempt is null or coalesce(p->>'outcome', '') not in ('ok', 'error', 'timeout', 'aborted')
     or v_consumption is null or v_consumption not in ('measured', 'none', 'unknown')
     or (v_consumption = 'measured' and (v_in is null or v_out is null or v_source is null or v_source not in ('provider', 'estimated')))
     or coalesce(v_in, 0) < 0 or coalesce(v_out, 0) < 0 or coalesce(v_cached, 0) < 0 or coalesce(v_cached, 0) > coalesce(v_in, 0)
     or (v_provider_cost is not null and (v_provider_cost < 0 or coalesce(p->>'provider_cost_source', '') = '')) then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  select * into o from public.ai_cost_ledger where id = v_attempt and event = 'attempt_open' for update;
  if not found then return jsonb_build_object('result', 'missing'); end if;
  if exists (select 1 from public.ai_cost_ledger s where s.attempt_id = v_attempt and s.event = 'attempt_settled') then
    return jsonb_build_object('result', 'already_settled');
  end if;

  if v_consumption = 'measured' then
    if o.price_input is null or (v_out > 0 and o.price_output is null) then
      v_cost := null;
      v_basis := 'not_priced';
    else
      v_cost := ((v_in - coalesce(v_cached, 0)) * o.price_input
                 + coalesce(v_cached, 0) * coalesce(o.price_cache_read, o.price_input)
                 + v_out * coalesce(o.price_output, 0)) / 1000000;
      v_basis := case v_source when 'provider' then 'provider_usage' else 'estimated_usage' end;
    end if;
  elsif v_consumption = 'none' then
    v_cost := 0;
    v_basis := 'no_consumption';
    v_source := 'none';
  else
    v_cost := o.reserved_cost_usd;
    v_basis := case when o.reserved_cost_usd is null then 'unknown' else 'worst_case_reserved' end;
    v_source := 'none';
  end if;

  perform set_config('ai_cost.writer', 'on', true);
  insert into public.ai_cost_ledger
    (event, attempt_id, ai_call_id, attempt_no, budget_at, tenant_id, property_id, reservation_id, conversation_id, turn_id,
     message_id, scope, missing_ids, unattributed_reason, origin, budget_domain, route, upstream_provider, model_id, wire,
     price_modality, input_tokens, output_tokens, reasoning_tokens, cached_input_tokens, other_units, usage_source,
     price_input, price_output, price_cache_read, price_keys, catalog_version, calculated_cost_usd, cost_basis,
     provider_cost_usd, provider_cost_source, outcome, error_code, http_status, provider_request_id, latency_ms, trace_id)
  values
    ('attempt_settled', o.id, o.ai_call_id, o.attempt_no, o.budget_at, o.tenant_id, o.property_id, o.reservation_id,
     o.conversation_id, o.turn_id, o.message_id, o.scope, o.missing_ids, o.unattributed_reason, o.origin, o.budget_domain,
     o.route, o.upstream_provider, o.model_id, o.wire, o.price_modality,
     case when v_consumption = 'measured' then v_in end, case when v_consumption = 'measured' then v_out end,
     case when v_consumption = 'measured' then v_reasoning end, case when v_consumption = 'measured' then v_cached end,
     case when jsonb_typeof(p->'other_units') = 'object' then p->'other_units' end, v_source,
     o.price_input, o.price_output, o.price_cache_read, o.price_keys, o.catalog_version, v_cost, v_basis,
     v_provider_cost, case when v_provider_cost is not null then p->>'provider_cost_source' end,
     p->>'outcome', nullif(p->>'error_code', ''), nullif(p->>'http_status', '')::integer,
     left(nullif(p->>'provider_request_id', ''), 200), nullif(p->>'latency_ms', '')::integer, o.trace_id);
  perform set_config('ai_cost.writer', 'off', true);
  return jsonb_build_object('result', 'settled', 'calculated_cost_usd', v_cost, 'cost_basis', v_basis);
end $$;


--
-- Name: ai_price_rates_at(text, text, text, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ai_price_rates_at(p_route text, p_model_id text, p_modality text, p_at timestamp with time zone) RETURNS TABLE(rate_category text, version_key text, price numeric, valid_from timestamp with time zone, valid_to timestamp with time zone)
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  select s.rate_category, s.version_key, s.price, s.valid_from, s.valid_to
    from (
      select distinct on (v.rate_category) v.rate_category, v.version_key, v.price, v.valid_from, v.valid_to
        from public.ai_price_versions v
       where v.route = p_route and v.model_id = p_model_id and v.modality = p_modality and v.valid_from <= p_at
       order by v.rate_category, v.valid_from desc, v.revision desc
    ) s
   where s.valid_to is null or p_at < s.valid_to;
$$;


--
-- Name: ai_price_versions_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ai_price_versions_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare
  v_owner name;
  v_existing public.ai_price_versions;
  v_last public.ai_price_versions;
begin
  if tg_op <> 'INSERT' then
    raise exception 'ai_price_versions é somente de acréscimo: % recusado', tg_op using errcode = '42501';
  end if;
  select r.rolname into v_owner from pg_catalog.pg_class c join pg_catalog.pg_roles r on r.oid = c.relowner
   where c.oid = 'public.ai_price_versions'::regclass;
  if current_user <> v_owner then
    raise exception 'ai_price_versions só recebe versões por migration (papel %)', current_user using errcode = '42501';
  end if;
  select * into v_existing from public.ai_price_versions where version_key = new.version_key;
  if found then
    if (v_existing.price, v_existing.valid_to, v_existing.supersedes_key, v_existing.source_url, v_existing.upstream_provider, v_existing.upstream_model_id)
       is distinct from (new.price, new.valid_to, new.supersedes_key, new.source_url, new.upstream_provider, new.upstream_model_id) then
      raise exception 'versão de preço % já existe com outro conteúdo: publique uma revisão', new.version_key using errcode = '23505';
    end if;
    return null;
  end if;
  select * into v_last from public.ai_price_versions
   where route = new.route and model_id = new.model_id and modality = new.modality
     and rate_category = new.rate_category and valid_from = new.valid_from
   order by revision desc limit 1;
  if not found then
    if new.revision <> 1 then
      raise exception 'primeira versão de % deve ser a revisão 1', new.version_key using errcode = '23514';
    end if;
  elsif new.revision <> v_last.revision + 1 or new.supersedes_key is distinct from v_last.version_key then
    raise exception 'revisão % fora de sequência ou sem vínculo com %', new.version_key, v_last.version_key using errcode = '23514';
  end if;
  return new;
end $$;


--
-- Name: assistant_budget_state(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.assistant_budget_state(p_tenant uuid) RETURNS TABLE(limit_usd numeric, elastic_cap_usd numeric, spent_usd numeric)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare
  v_day_start timestamptz := (date_trunc('day', now() at time zone 'UTC')) at time zone 'UTC';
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
                                  where j.attempt_id = o.id and j.event = 'adjustment'), 0)
                else coalesce(o.reserved_cost_usd, 0) end), 0)
    into v_spent
    from public.ai_cost_ledger o
    left join public.ai_cost_ledger s on s.attempt_id = o.id and s.event = 'attempt_settled'
   where o.event = 'attempt_open' and o.origin = 'panel.assistant'
     and o.tenant_id = p_tenant and o.budget_at >= v_day_start;
  return query select v_limit, v_limit * 3, v_spent;
end $$;


--
-- Name: can_access_stakeholder_data(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_access_stakeholder_data(_user_id uuid, _owner_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT _user_id IS NOT NULL
     AND _owner_id IS NOT NULL
     AND (auth.uid() IS NULL OR _user_id = auth.uid())
     AND (
       _user_id = _owner_id
       OR public.account_member_role_of(_user_id, _owner_id) = 'owner'
       OR public.has_member_permission(_user_id, _owner_id, 'clients_manage')
       OR public.has_member_permission(_user_id, _owner_id, 'operation_edit')
     );
$$;


--
-- Name: can_edit_task_finance(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_edit_task_finance(_tenant uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT auth.uid() IS NULL
      OR auth.uid() = _tenant
      OR public.has_role(auth.uid(), 'admin')
      OR public.has_member_permission(auth.uid(), _tenant, 'operation_edit')
$$;


--
-- Name: can_join_presence_topic(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_join_presence_topic(_topic text) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: can_manage_stay_authorizations(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_manage_stay_authorizations(_user_id uuid, _property_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select _user_id is not null
    -- Um cliente comum só pode perguntar sobre SI MESMO (impede sondar a autoridade de terceiros).
    and (coalesce(current_setting('role', true), 'none') not in ('authenticated', 'anon') or _user_id = auth.uid())
    and exists (
      select 1 from public.properties p
      where p.id = _property_id
        and (
          p.owner_id = _user_id
          or public.has_role(_user_id, 'admin'::public.app_role)
          or (
            public.member_can_see_property(_user_id, p.owner_id, p.id)
            and public.has_member_permission(_user_id, p.owner_id, 'operation_edit'::public.member_permission)
          )
        )
    );
$$;


--
-- Name: can_read_permission_catalog(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_read_permission_catalog(_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT _user_id IS NOT NULL AND public._may_inspect_user(_user_id) AND (
    public.has_role(_user_id, 'admin'::app_role)
    OR EXISTS (SELECT 1 FROM public.account_members am
      WHERE am.member_user_id = _user_id AND am.status = 'active'::account_member_status)
    OR EXISTS (SELECT 1 FROM public.account_members am WHERE am.owner_id = _user_id)
    OR EXISTS (SELECT 1 FROM public.properties p WHERE p.owner_id = _user_id)
    OR EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.user_id = _user_id)
  );
$$;


--
-- Name: can_read_system_doc(text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_read_system_doc(_audience text[]) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select
    case
      when auth.uid() is null then false
      when public.has_role(auth.uid(), 'admin'::app_role) then true
      when public.has_role(auth.uid(), 'host'::app_role)
        then coalesce(_audience, '{}'::text[]) && array['all','public','host','owner']::text[]
      else coalesce(_audience, '{}'::text[]) && array['public']::text[]
    end
$$;


--
-- Name: can_write_owner_finance(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_write_owner_finance(_account_owner_id uuid) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT auth.uid() IS NOT NULL
     AND _account_owner_id IS NOT NULL
     AND (
          _account_owner_id = auth.uid()
       OR public.has_member_permission(auth.uid(), _account_owner_id, 'clients_manage'::public.member_permission)
       OR (public.has_role(auth.uid(), 'admin'::public.app_role)
           AND public.is_account_member(auth.uid(), _account_owner_id))
     );
$$;


--
-- Name: claim_billing_sync(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.claim_billing_sync(_limit integer DEFAULT 10) RETURNS TABLE(owner_id uuid, requested_at timestamp with time zone)
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  update public.billing_sync_queue q
     set locked_until = now() + interval '2 minutes',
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
$$;


--
-- Name: current_verified_email(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.current_verified_email() RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'auth', 'pg_temp'
    AS $$
  SELECT lower(u.email)
  FROM auth.users u
  WHERE u.id = auth.uid()
    AND u.email_confirmed_at IS NOT NULL
$$;


--
-- Name: decline_my_account_invite(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.decline_my_account_invite(_invite_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  caller_id uuid := auth.uid();
  caller_email text;
BEGIN
  IF caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  SELECT lower(u.email) INTO caller_email FROM auth.users u
   WHERE u.id = caller_id AND u.email_confirmed_at IS NOT NULL;
  IF caller_email IS NULL OR caller_email = '' THEN
    RAISE EXCEPTION 'E-mail não confirmado' USING ERRCODE = '28000';
  END IF;
  UPDATE public.account_member_invites
     SET status = 'declined', updated_at = now()
   WHERE id = _invite_id AND status = 'pending' AND lower(email) = caller_email;
  RETURN FOUND;
END;
$$;


--
-- Name: dispatch_guest_ai_turn(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.dispatch_guest_ai_turn(p_turn jsonb) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare
  v_secret text;
  v_id bigint;
begin
  if p_turn is null or jsonb_typeof(p_turn) <> 'object' then
    raise exception 'dispatch_guest_ai_turn: turno inválido';
  end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if v_secret is null then
    raise exception 'dispatch_guest_ai_turn: cron_secret ausente';
  end if;
  select net.http_post(
    url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/ia/turno',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := p_turn,
    timeout_milliseconds := 150000
  ) into v_id;
  return v_id;
end $$;


--
-- Name: enforce_poi_engagement_rate_limit(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_poi_engagement_rate_limit() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  recent_count integer;
BEGIN
  SELECT count(*) INTO recent_count
  FROM public.poi_engagement_events e
  WHERE e.anon_id = NEW.anon_id
    AND e.created_at > now() - interval '1 hour';

  IF recent_count >= 300 THEN
    RAISE EXCEPTION 'Rate limit exceeded for engagement events';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: enforce_published_property_engagement(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_published_property_engagement() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.properties p
    WHERE p.id = NEW.property_id AND p.published = true
  ) THEN
    RAISE EXCEPTION 'Property is not published' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: enqueue_billing_sync(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enqueue_billing_sync(_owner_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
$$;


--
-- Name: finish_billing_sync(uuid, timestamp with time zone, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.finish_billing_sync(_owner_id uuid, _requested_at timestamp with time zone, _error text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if _error is null then
    delete from public.billing_sync_queue
     where owner_id = _owner_id and requested_at <= _requested_at;
    update public.billing_sync_queue set locked_until = null where owner_id = _owner_id;
  else
    update public.billing_sync_queue
       set locked_until = null,
           last_error = left(_error, 500),
           next_attempt_at = now() + least(interval '1 hour', interval '1 minute' * power(2, least(attempts, 6)))
     where owner_id = _owner_id;
  end if;
end;
$$;


--
-- Name: fiscal_attempt_mark_sent(uuid, uuid, text[], text, interval, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_attempt_mark_sent(p_attempt uuid, p_authorization uuid, p_permitted_session_users text[], p_dispatch_owner text, p_epsilon interval DEFAULT '00:00:02'::interval, p_trigger_origin text DEFAULT NULL::text, p_trigger_request_id text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_att public.fiscal_operation_attempts; v_op public.fiscal_operations; v_auth public.fiscal_operation_authorizations;
  v_now timestamptz := clock_timestamp(); v_deny text;
begin
  select * into v_att from public.fiscal_operation_attempts where id = p_attempt for update;
  if not found then raise exception 'fiscal_attempt_not_found' using errcode = 'P0001'; end if;
  select * into v_op from public.fiscal_operations where id = v_att.operation_id for update;
  select * into v_auth from public.fiscal_operation_authorizations where id = p_authorization;
  if v_att.state <> 'planned' then raise exception 'fiscal_attempt_state: %', v_att.state using errcode = 'P0001'; end if;
  if v_op.state <> 'queued' then raise exception 'fiscal_operation_state: %', v_op.state using errcode = 'P0001'; end if;
  if p_epsilon is null or p_epsilon < interval '0' then raise exception 'fiscal_epsilon_invalid' using errcode = 'P0001'; end if;

  -- negações (fail-closed). A primeira que casar vence; nenhuma abre exceção ao cliente.
  if not found or v_auth.id is null then v_deny := 'authorization_missing';
  elsif v_auth.operation_id <> v_op.id or v_auth.owner_id <> v_op.owner_id then v_deny := 'authorization_invalid';
  elsif v_auth.payload_hash <> v_op.payload_hash or v_auth.payload_hash <> v_att.payload_hash then v_deny := 'authorization_invalid';
  elsif p_permitted_session_users is null or cardinality(p_permitted_session_users) = 0
        or not (session_user = any (p_permitted_session_users)) then v_deny := 'trigger_identity_denied';
  elsif p_dispatch_owner is null or current_user <> p_dispatch_owner then v_deny := 'trigger_identity_denied';
  elsif not exists (select 1 from public.fiscal_attempt_evidence where attempt_id = p_attempt and kind = 'payload_produced') then v_deny := 'payload_not_persisted';
  elsif exists (select 1 from public.fiscal_authorization_consumptions where authorization_id = p_authorization) then v_deny := 'authorization_consumed';
  elsif (v_auth.expires_at - p_epsilon) < v_auth.created_at + p_epsilon then v_deny := 'authorization_invalid';        -- janela vazia após contração (§7.1)
  elsif v_now < v_auth.created_at + p_epsilon or v_now > v_auth.expires_at - p_epsilon then
    v_deny := case when v_now > v_auth.expires_at - p_epsilon then 'dispatch_deadline_elapsed' else 'authorization_invalid' end;
  end if;

  if v_deny is not null then
    if v_deny = 'dispatch_deadline_elapsed' then
      update public.fiscal_operations set state = 'expired', state_reason = 'dispatch_deadline_elapsed' where id = v_op.id;
    end if;
    insert into public.fiscal_attempt_evidence (operation_id, attempt_id, kind, body_redacted)
    values (v_op.id, p_attempt, 'not_dispatched', jsonb_build_object('reason', v_deny));
    insert into public.fiscal_audit (owner_id, action, entity, entity_id, detail)
    values (v_op.owner_id, 'send_denied', 'attempt', p_attempt, jsonb_build_object('reason', v_deny));
    return jsonb_build_object('ok', false, 'reason', v_deny);
  end if;

  insert into public.fiscal_authorization_consumptions (authorization_id, operation_id, attempt_id, consumed_at, trigger_origin, trigger_request_id)
  values (p_authorization, v_op.id, p_attempt, v_now, p_trigger_origin, p_trigger_request_id);
  update public.fiscal_operation_attempts set state = 'sent', sent_at = v_now where id = p_attempt;
  update public.fiscal_operations set state = 'in_flight' where id = v_op.id;
  return jsonb_build_object('ok', true, 'sent_at', v_now);
end $$;


--
-- Name: fiscal_attempt_mark_unknown(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_attempt_mark_unknown(p_attempt uuid, p_reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare v_att public.fiscal_operation_attempts; v_op public.fiscal_operations;
begin
  select * into v_att from public.fiscal_operation_attempts where id = p_attempt for update;
  if not found then raise exception 'fiscal_attempt_not_found' using errcode = 'P0001'; end if;
  if v_att.state = 'unknown_result' then return; end if;      -- idempotente
  if v_att.state <> 'sent' then raise exception 'fiscal_attempt_state: %', v_att.state using errcode = 'P0001'; end if;
  update public.fiscal_operation_attempts set state = 'unknown_result', unknown_reason = p_reason, unknown_at = clock_timestamp() where id = p_attempt;
  select * into v_op from public.fiscal_operations where id = v_att.operation_id for update;
  if v_op.state = 'in_flight' then
    update public.fiscal_operations set state = 'unknown_result', state_reason = p_reason where id = v_op.id;
    if v_op.document_id is not null and v_op.kind in ('issue', 'cancel') then
      update public.fiscal_documents set status = 'unknown_result' where id = v_op.document_id and status in ('pending_issue', 'processing', 'cancel_requested');
    end if;
  end if;
  insert into public.fiscal_audit (owner_id, action, entity, entity_id, detail)
  values (v_op.owner_id, 'attempt_unknown', 'attempt', p_attempt, jsonb_build_object('reason', p_reason));
end $$;


--
-- Name: fiscal_attempt_plan(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_attempt_plan(p_operation uuid, p_adapter_version text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare v_op public.fiscal_operations; v_id uuid := gen_random_uuid(); v_no int;
begin
  select * into v_op from public.fiscal_operations where id = p_operation for update;
  if not found then raise exception 'fiscal_operation_not_found' using errcode = 'P0001'; end if;
  if v_op.state <> 'authorized_by_human' then raise exception 'fiscal_operation_state: %', v_op.state using errcode = 'P0001'; end if;
  select coalesce(max(attempt_no), 0) + 1 into v_no from public.fiscal_operation_attempts where operation_id = p_operation;
  insert into public.fiscal_operation_attempts (id, operation_id, attempt_no, ref, payload_hash, adapter_version)
  values (v_id, p_operation, v_no, v_op.ref, v_op.payload_hash, p_adapter_version);     -- índice parcial impede 2ª tentativa aberta
  update public.fiscal_operations set state = 'queued' where id = p_operation;
  return v_id;
end $$;


--
-- Name: fiscal_attempt_record_payload(uuid, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_attempt_record_payload(p_attempt uuid, p_body_hash text, p_body_redacted jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare v_att public.fiscal_operation_attempts; v_id uuid := gen_random_uuid();
begin
  select * into v_att from public.fiscal_operation_attempts where id = p_attempt for update;
  if not found then raise exception 'fiscal_attempt_not_found' using errcode = 'P0001'; end if;
  if v_att.state <> 'planned' then raise exception 'fiscal_attempt_state: %', v_att.state using errcode = 'P0001'; end if;
  if p_body_hash is distinct from v_att.payload_hash then raise exception 'fiscal_payload_mismatch' using errcode = 'P0001'; end if;
  insert into public.fiscal_attempt_evidence (id, operation_id, attempt_id, kind, body_hash, body_redacted)
  values (v_id, v_att.operation_id, p_attempt, 'payload_produced', p_body_hash, p_body_redacted);
  return v_id;
end $$;


--
-- Name: fiscal_attempt_record_response(uuid, text, integer, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_attempt_record_response(p_attempt uuid, p_response_class text, p_http_status integer, p_body_hash text, p_body_redacted jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare v_att public.fiscal_operation_attempts; v_op public.fiscal_operations;
begin
  select * into v_att from public.fiscal_operation_attempts where id = p_attempt for update;
  if not found then raise exception 'fiscal_attempt_not_found' using errcode = 'P0001'; end if;
  if v_att.state not in ('sent', 'unknown_result') then raise exception 'fiscal_attempt_state: %', v_att.state using errcode = 'P0001'; end if;
  if v_att.state = 'unknown_result' and v_att.resolution = 'absent_confirmed' then
    raise exception 'fiscal_attempt_resolved_absent' using errcode = 'P0001';        -- E3 tardio após ausência confirmada: conflito, vai a tratamento humano
  end if;
  select * into v_op from public.fiscal_operations where id = v_att.operation_id for update;
  insert into public.fiscal_attempt_evidence (operation_id, attempt_id, kind, response_class, http_status, body_hash, body_redacted)
  values (v_op.id, p_attempt, 'call_outcome', p_response_class, p_http_status, p_body_hash, p_body_redacted);
  update public.fiscal_operation_attempts set state = 'responded', responded_at = clock_timestamp() where id = p_attempt;

  if v_op.state = 'in_flight' then            -- operação em unknown_result só muda por consulta
    if p_response_class = 'accepted' then
      if v_op.document_id is not null and v_op.kind = 'issue' then
        update public.fiscal_documents set status = 'processing' where id = v_op.document_id and status = 'pending_issue';
      end if;
    elsif p_response_class in ('rejected_definitive', 'unsupported') then
      update public.fiscal_operations set state = 'failed_definitive', state_reason = p_response_class where id = v_op.id;
      if v_op.document_id is not null and v_op.kind = 'issue' then
        update public.fiscal_documents set status = 'rejected' where id = v_op.document_id and status = 'pending_issue';
      end if;
    elsif p_response_class = 'retryable_before_send' then
      update public.fiscal_operations set state = 'awaiting_authorization', state_reason = 'retryable_before_send' where id = v_op.id;
    elsif p_response_class = 'inconclusive' then
      update public.fiscal_operations set state = 'unknown_result', state_reason = 'inconclusive_response' where id = v_op.id;
      if v_op.document_id is not null and v_op.kind in ('issue', 'cancel') then
        update public.fiscal_documents set status = 'unknown_result' where id = v_op.document_id and status in ('pending_issue', 'processing', 'cancel_requested');
      end if;
    else
      raise exception 'fiscal_response_class_invalid' using errcode = 'P0001';
    end if;
  end if;
end $$;


--
-- Name: fiscal_attempt_sweep_unknown(interval); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_attempt_sweep_unknown(p_threshold interval DEFAULT '00:15:00'::interval) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare r record; n int := 0;
begin
  for r in select a.id from public.fiscal_operation_attempts a
           where a.state = 'sent' and a.sent_at < clock_timestamp() - p_threshold
             and not exists (select 1 from public.fiscal_attempt_evidence e where e.attempt_id = a.id and e.kind = 'call_outcome')
           order by a.sent_at for update of a skip locked loop
    perform public.fiscal_attempt_mark_unknown(r.id, 'crash_after_sent');
    n := n + 1;
  end loop;
  return n;
end $$;


--
-- Name: fiscal_attempt_transition_allowed(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_attempt_transition_allowed(p_from text, p_to text) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'pg_catalog'
    AS $$
  select p_from = p_to or (p_from, p_to) in (
    ('planned', 'sent'), ('sent', 'responded'), ('sent', 'unknown_result'), ('unknown_result', 'responded')
  )
$$;


--
-- Name: fiscal_authorization_issue(uuid, uuid, text, bigint, text, text, interval); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_authorization_issue(p_operation uuid, p_authorized_by uuid, p_payload_hash text, p_config_version bigint, p_key_fingerprint text, p_signature text, p_ttl interval) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare v_op public.fiscal_operations; v_id uuid := gen_random_uuid();
begin
  select * into v_op from public.fiscal_operations where id = p_operation for update;
  if not found then raise exception 'fiscal_operation_not_found' using errcode = 'P0001'; end if;
  if v_op.state <> 'awaiting_authorization' then raise exception 'fiscal_operation_state: %', v_op.state using errcode = 'P0001'; end if;
  if p_payload_hash is distinct from v_op.payload_hash then raise exception 'fiscal_payload_mismatch' using errcode = 'P0001'; end if;
  if p_ttl is null or p_ttl <= interval '0' or p_ttl > interval '60 minutes' then raise exception 'fiscal_ttl_invalid' using errcode = 'P0001'; end if;
  if p_signature is null or length(p_signature) < 16 or p_key_fingerprint is null then raise exception 'fiscal_signature_required' using errcode = 'P0001'; end if;
  insert into public.fiscal_operation_authorizations (id, operation_id, owner_id, authorized_by, payload_hash, config_version, key_fingerprint, signature, created_at, expires_at)
  values (v_id, p_operation, v_op.owner_id, p_authorized_by, p_payload_hash, p_config_version, p_key_fingerprint, p_signature, clock_timestamp(), clock_timestamp() + p_ttl);
  update public.fiscal_operations set state = 'authorized_by_human' where id = p_operation;
  insert into public.fiscal_audit (owner_id, actor, action, entity, entity_id, detail)
  values (v_op.owner_id, p_authorized_by, 'authorization_issue', 'authorization', v_id, jsonb_build_object('operation_id', p_operation));
  return v_id;
end $$;


--
-- Name: fiscal_document_apply_query(uuid, text, text, text, text, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_document_apply_query(p_operation uuid, p_result text, p_provider_status text, p_protocol text, p_access_key text, p_body_hash text, p_body_redacted jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare v_op public.fiscal_operations; v_doc public.fiscal_documents; v_att public.fiscal_operation_attempts;
begin
  select * into v_op from public.fiscal_operations where id = p_operation for update;
  if not found then raise exception 'fiscal_operation_not_found' using errcode = 'P0001'; end if;
  if p_result not in ('authorized', 'rejected', 'processing', 'cancelled', 'absent', 'unmapped') then raise exception 'fiscal_query_result_invalid' using errcode = 'P0001'; end if;
  if p_result = 'authorized' and (p_protocol is null or length(p_protocol) = 0) and v_op.kind = 'issue' then
    raise exception 'fiscal_protocol_required' using errcode = 'P0001';                        -- I-1
  end if;
  if (v_op.kind = 'issue' and p_result = 'cancelled') or (v_op.kind = 'cancel' and p_result in ('rejected', 'processing')) then
    raise exception 'fiscal_query_result_incompatible: % x %', v_op.kind, p_result using errcode = 'P0001';
  end if;
  select * into v_att from public.fiscal_operation_attempts where operation_id = p_operation order by attempt_no desc limit 1;
  insert into public.fiscal_attempt_evidence (operation_id, attempt_id, kind, body_hash, body_redacted)
  values (p_operation, v_att.id, 'provider_query_result', p_body_hash,
          coalesce(p_body_redacted, '{}'::jsonb) || jsonb_build_object('result', p_result, 'provider_status', p_provider_status));
  if v_op.document_id is not null then select * into v_doc from public.fiscal_documents where id = v_op.document_id for update; end if;
  if v_doc.id is not null then update public.fiscal_documents set last_query_at = clock_timestamp() where id = v_doc.id; end if;

  if p_result in ('absent', 'unmapped') then
    if p_result = 'unmapped' then
      insert into public.fiscal_audit (owner_id, action, entity, entity_id, detail)
      values (v_op.owner_id, 'query_unmapped', 'operation', p_operation, jsonb_build_object('provider_status', p_provider_status));
    end if;
    return jsonb_build_object('ok', true, 'applied', false);
  end if;

  if v_doc.id is not null then
    if p_result = 'authorized' then
      update public.fiscal_documents set status = 'authorized', protocol = coalesce(p_protocol, protocol), access_key = coalesce(p_access_key, access_key), authorized_at = coalesce(authorized_at, clock_timestamp()) where id = v_doc.id;
    elsif p_result = 'rejected' then update public.fiscal_documents set status = 'rejected' where id = v_doc.id;
    elsif p_result = 'processing' then update public.fiscal_documents set status = 'processing' where id = v_doc.id;
    elsif p_result = 'cancelled' then update public.fiscal_documents set status = 'cancelled' where id = v_doc.id;
    end if;
  end if;
  if v_att.id is not null and v_att.state = 'unknown_result' and v_att.resolution is null and p_result <> 'processing' then
    update public.fiscal_operation_attempts set resolution = 'found', resolved_at = clock_timestamp() where id = v_att.id;
  end if;
  if v_op.state in ('in_flight', 'unknown_result') then
    if p_result in ('authorized', 'cancelled') then update public.fiscal_operations set state = 'completed' where id = v_op.id;
    elsif p_result = 'rejected' then update public.fiscal_operations set state = 'failed_definitive', state_reason = 'provider_rejected' where id = v_op.id;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'applied', true);
end $$;


--
-- Name: fiscal_document_transition_allowed(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_document_transition_allowed(p_from text, p_to text) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'pg_catalog'
    AS $$
  select p_from = p_to or (p_from, p_to) in (
    ('draft', 'pending_issue'),
    ('pending_issue', 'processing'), ('pending_issue', 'unknown_result'), ('pending_issue', 'rejected'),
    ('processing', 'authorized'), ('processing', 'rejected'), ('processing', 'unknown_result'),
    ('unknown_result', 'authorized'), ('unknown_result', 'rejected'), ('unknown_result', 'processing'), ('unknown_result', 'cancelled'), ('unknown_result', 'pending_issue'),
    ('rejected', 'draft'),
    ('authorized', 'cancel_requested'),
    ('cancel_requested', 'cancelled'), ('cancel_requested', 'authorized'), ('cancel_requested', 'unknown_result'),
    ('discovered', 'authorized'), ('discovered', 'cancelled'), ('discovered', 'denied')
  )
$$;


--
-- Name: fiscal_file_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_file_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'fiscal_file_immutable: arquivo fiscal não pode ser alterado' using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' and old.retain_until > now() then
    raise exception 'fiscal_file_retention: guarda até %', old.retain_until using errcode = 'P0001';
  end if;
  if tg_op = 'TRUNCATE' then
    raise exception 'fiscal_file_retention: TRUNCATE proibido' using errcode = 'P0001';
  end if;
  return coalesce(old, new);
end $$;


--
-- Name: fiscal_forbid_mutation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_forbid_mutation() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  raise exception 'fiscal_append_only: % em % é proibido', tg_op, tg_table_name using errcode = 'P0001';
end $$;


--
-- Name: fiscal_guard_attempt(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_guard_attempt() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  if not public.fiscal_attempt_transition_allowed(old.state, new.state) then
    raise exception 'fiscal_transition_forbidden: tentativa % -> %', old.state, new.state using errcode = 'P0001';
  end if;
  if new.ref <> old.ref or new.payload_hash <> old.payload_hash or new.operation_id <> old.operation_id or new.attempt_no <> old.attempt_no then
    raise exception 'fiscal_immutable_field: identidade da tentativa não muda' using errcode = 'P0001';
  end if;
  return new;
end $$;


--
-- Name: fiscal_guard_document(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_guard_document() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  if not public.fiscal_document_transition_allowed(old.status, new.status) then
    raise exception 'fiscal_transition_forbidden: documento % -> %', old.status, new.status using errcode = 'P0001';
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;


--
-- Name: fiscal_guard_operation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_guard_operation() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  if not public.fiscal_operation_transition_allowed(old.state, new.state) then
    raise exception 'fiscal_transition_forbidden: operação % -> %', old.state, new.state using errcode = 'P0001';
  end if;
  if new.ref <> old.ref or new.payload_hash <> old.payload_hash or new.payload is distinct from old.payload or new.kind <> old.kind or new.owner_id <> old.owner_id or new.company_id <> old.company_id then
    raise exception 'fiscal_immutable_field: identidade da operação não muda' using errcode = 'P0001';
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;


--
-- Name: fiscal_operation_confirm_absence(uuid, integer, interval); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_operation_confirm_absence(p_operation uuid, p_min_queries integer DEFAULT 3, p_min_span interval DEFAULT '00:15:00'::interval) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare v_op public.fiscal_operations; v_att public.fiscal_operation_attempts; v_n int; v_first timestamptz; v_last timestamptz;
begin
  select * into v_op from public.fiscal_operations where id = p_operation for update;
  if not found then raise exception 'fiscal_operation_not_found' using errcode = 'P0001'; end if;
  if v_op.state <> 'unknown_result' then raise exception 'fiscal_operation_state: %', v_op.state using errcode = 'P0001'; end if;
  select * into v_att from public.fiscal_operation_attempts where operation_id = p_operation order by attempt_no desc limit 1 for update;
  if v_att.state <> 'unknown_result' or v_att.resolution is not null then raise exception 'fiscal_attempt_state: %', v_att.state using errcode = 'P0001'; end if;
  -- só valem consultas POSTERIORES ao momento em que o resultado virou desconhecido
  select count(*), min(recorded_at), max(recorded_at) into v_n, v_first, v_last
    from public.fiscal_attempt_evidence
   where operation_id = p_operation and kind = 'provider_query_result' and body_redacted ->> 'result' = 'absent' and recorded_at >= v_att.unknown_at;
  if v_n < p_min_queries or v_last - v_first < p_min_span then
    return jsonb_build_object('ok', false, 'reason', 'absence_not_proven', 'queries', v_n);
  end if;
  update public.fiscal_operation_attempts set resolution = 'absent_confirmed', resolved_at = clock_timestamp() where id = v_att.id;
  update public.fiscal_operations set state = 'awaiting_authorization', state_reason = 'absence_confirmed_new_authorization_required' where id = p_operation;
  if v_op.document_id is not null and v_op.kind = 'issue' then
    -- família 1: sem efeito remoto comprovado; volta ao estado de espera de emissão (processing→unknown não regride sozinho)
    update public.fiscal_documents set status = 'pending_issue' where id = v_op.document_id and status = 'unknown_result';
  end if;
  insert into public.fiscal_audit (owner_id, action, entity, entity_id, detail)
  values (v_op.owner_id, 'absence_confirmed', 'operation', p_operation, jsonb_build_object('queries', v_n));
  return jsonb_build_object('ok', true, 'queries', v_n);
end $$;


--
-- Name: fiscal_operation_create(uuid, uuid, uuid, text, jsonb, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_operation_create(p_owner uuid, p_company uuid, p_document uuid, p_kind text, p_payload jsonb, p_created_by uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare v_id uuid := gen_random_uuid(); v_company public.fiscal_companies; v_doc public.fiscal_documents;
begin
  select * into v_company from public.fiscal_companies where id = p_company and owner_id = p_owner and soft_deleted_at is null;
  if not found then raise exception 'fiscal_company_not_found' using errcode = 'P0001'; end if;
  if v_company.status <> 'active' then raise exception 'fiscal_company_not_active' using errcode = 'P0001'; end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then raise exception 'fiscal_payload_required' using errcode = 'P0001'; end if;
  if p_document is not null then
    select * into v_doc from public.fiscal_documents where id = p_document and owner_id = p_owner and company_id = p_company for update;
    if not found then raise exception 'fiscal_document_not_found' using errcode = 'P0001'; end if;
  elsif p_kind <> 'inutilize' and p_kind <> 'event' then
    raise exception 'fiscal_document_required' using errcode = 'P0001';
  end if;
  insert into public.fiscal_operations (id, owner_id, company_id, document_id, kind, ref, payload, payload_hash, created_by)
  values (v_id, p_owner, p_company, p_document, p_kind, 'cia-' || v_id::text, p_payload, encode(sha256(convert_to(p_payload::text, 'UTF8')), 'hex'), p_created_by);
  if p_kind = 'issue' then
    update public.fiscal_documents set status = 'pending_issue', ref = 'cia-' || v_id::text where id = p_document;
  elsif p_kind = 'cancel' then
    update public.fiscal_documents set status = 'cancel_requested' where id = p_document;   -- só de authorized (guarda)
  end if;
  insert into public.fiscal_audit (owner_id, actor, action, entity, entity_id, detail)
  values (p_owner, p_created_by, 'operation_create', 'operation', v_id, jsonb_build_object('kind', p_kind));
  return v_id;
end $$;


--
-- Name: fiscal_operation_transition_allowed(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_operation_transition_allowed(p_from text, p_to text) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'pg_catalog'
    AS $$
  select p_from = p_to or (p_from, p_to) in (
    ('awaiting_authorization', 'authorized_by_human'), ('awaiting_authorization', 'expired'), ('awaiting_authorization', 'failed_definitive'),
    ('authorized_by_human', 'queued'), ('authorized_by_human', 'expired'),
    ('queued', 'in_flight'), ('queued', 'expired'), ('queued', 'failed_definitive'),
    ('in_flight', 'completed'), ('in_flight', 'failed_definitive'), ('in_flight', 'unknown_result'), ('in_flight', 'awaiting_authorization'),
    ('unknown_result', 'completed'), ('unknown_result', 'failed_definitive'), ('unknown_result', 'awaiting_authorization')
  )
$$;


--
-- Name: fiscal_reconcile_candidates(interval, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_reconcile_candidates(p_stale interval DEFAULT '00:02:00'::interval, p_limit integer DEFAULT 50) RETURNS TABLE(operation_id uuid, company_id uuid, owner_id uuid, document_id uuid, document_kind text, ref text, op_kind text)
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select o.id, o.company_id, o.owner_id, o.document_id, d.document_kind, o.ref, o.kind
    from public.fiscal_operations o
    join public.fiscal_documents d on d.id = o.document_id
   where (o.state = 'unknown_result' or (o.state = 'in_flight' and d.status = 'processing'))
     and coalesce(d.last_query_at, o.updated_at) < clock_timestamp() - p_stale
   order by coalesce(d.last_query_at, o.updated_at)
   limit greatest(1, least(p_limit, 200))
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: fiscal_webhook_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fiscal_webhook_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    connection_id uuid NOT NULL,
    owner_id uuid,
    dedupe_key text NOT NULL,
    body_hash text NOT NULL,
    body_redacted jsonb NOT NULL,
    ref text,
    status text DEFAULT 'pending'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    claimed_until timestamp with time zone,
    last_error text,
    received_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    processed_at timestamp with time zone,
    CONSTRAINT fiscal_webhook_events_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'processed'::text, 'ignored'::text, 'error'::text])))
);


--
-- Name: fiscal_webhook_claim(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_webhook_claim(p_limit integer DEFAULT 20) RETURNS SETOF public.fiscal_webhook_events
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  return query
  with c as (select id from public.fiscal_webhook_events where status = 'pending' and (claimed_until is null or claimed_until < clock_timestamp()) order by received_at limit greatest(1, least(p_limit, 100)) for update skip locked)
  update public.fiscal_webhook_events e set attempts = e.attempts + 1, claimed_until = clock_timestamp() + interval '5 minutes' from c where e.id = c.id returning e.*;
end $$;


--
-- Name: fiscal_webhook_finish(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_webhook_finish(p_event uuid, p_status text, p_error text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  if p_status not in ('processed', 'ignored', 'error', 'pending') then raise exception 'fiscal_webhook_status_invalid' using errcode = 'P0001'; end if;
  update public.fiscal_webhook_events
     set status = case when p_status = 'error' and attempts < 5 then 'pending' else p_status end,
         last_error = p_error,
         claimed_until = null,
         processed_at = case when p_status in ('processed', 'ignored') then clock_timestamp() else processed_at end
   where id = p_event and status = 'pending';
end $$;


--
-- Name: fiscal_webhook_ingest(uuid, text, text, jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fiscal_webhook_ingest(p_connection uuid, p_dedupe_key text, p_body_hash text, p_body jsonb, p_ref text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare v_conn public.fiscal_provider_connections; v_id uuid;
begin
  select * into v_conn from public.fiscal_provider_connections where id = p_connection and status in ('active', 'pending');
  if not found then raise exception 'fiscal_connection_not_found' using errcode = 'P0001'; end if;
  if p_dedupe_key is null or length(p_dedupe_key) < 16 then raise exception 'fiscal_dedupe_key_required' using errcode = 'P0001'; end if;
  insert into public.fiscal_webhook_events (connection_id, owner_id, dedupe_key, body_hash, body_redacted, ref)
  values (p_connection, v_conn.owner_id, p_dedupe_key, p_body_hash, p_body, p_ref)
  on conflict (connection_id, dedupe_key) do nothing returning id into v_id;
  if v_id is null then return jsonb_build_object('new', false); end if;
  return jsonb_build_object('new', true, 'id', v_id);
end $$;


--
-- Name: guard_city_reference_group_creator(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_city_reference_group_creator() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.created_by IS DISTINCT FROM OLD.created_by
     AND auth.uid() IS NOT NULL
     AND NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'O criador do grupo não pode ser alterado' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;


--
-- Name: guard_cleaning_approval(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_cleaning_approval() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  privileged boolean := current_user IN ('service_role', 'postgres', 'supabase_admin');
BEGIN
  IF privileged THEN
    -- Mesmo pela chave de serviço, completa sem decisão nasce pendente.
    IF NEW.cleaning_type = 'completa' AND NEW.cleaning_approval_status IS NULL THEN
      NEW.cleaning_approval_status := 'pending';
    END IF;
    RETURN NEW;
  END IF;

  -- Sessão comum: uma decisão (approved/rejected) só sobrevive se já existia
  -- e a limpeza não mudou. Criar ou alterar uma decisão daqui, nunca.
  IF NEW.cleaning_approval_status IN ('approved', 'rejected') THEN
    IF TG_OP = 'INSERT'
       OR OLD.cleaning_approval_status IS DISTINCT FROM NEW.cleaning_approval_status
       OR OLD.cleaning_type IS DISTINCT FROM NEW.cleaning_type
       OR OLD.cleaning_price_cents IS DISTINCT FROM NEW.cleaning_price_cents THEN
      NEW.cleaning_approval_status := NULL;
    END IF;
  END IF;

  IF NEW.cleaning_type = 'completa' THEN
    IF NEW.cleaning_approval_status IS DISTINCT FROM 'approved' THEN
      NEW.cleaning_approval_status := 'pending';
    END IF;
  ELSIF NEW.cleaning_approval_status IS DISTINCT FROM 'rejected' THEN
    NEW.cleaning_approval_status := NULL;
  END IF;

  IF TG_OP = 'INSERT' THEN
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
$$;


--
-- Name: guard_cleaning_price_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_cleaning_price_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE v_owner uuid;
BEGIN
  IF NEW.cleaning_price_cents IS NOT DISTINCT FROM OLD.cleaning_price_cents THEN RETURN NEW; END IF;
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF public.has_role(auth.uid(), 'admin'::public.app_role) THEN RETURN NEW; END IF;
  SELECT owner_id INTO v_owner FROM public.properties WHERE id = NEW.property_id;
  IF v_owner IS NOT NULL AND public.has_member_permission(auth.uid(), v_owner, 'operation_edit'::public.member_permission) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Sem permissão para alterar o valor da limpeza' USING ERRCODE = '42501';
END;
$$;


--
-- Name: guard_invite_email_immutable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_invite_email_immutable() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.email IS DISTINCT FROM OLD.email THEN
    RAISE EXCEPTION 'O e-mail do convite não pode ser alterado.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;


--
-- Name: guard_stay_authorizations(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_stay_authorizations() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $_$
DECLARE
  v_internal boolean := current_user IN ('postgres', 'supabase_admin')
                        AND coalesce(current_setting('conciergeia.internal_actor', true), '') <> '';
  v_actor uuid;
  v_official text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Criar um cartão NUNCA concede liberação nem autorização.
    NEW.credentials_released_at := NULL;
    NEW.credentials_released_by := NULL;
    NEW.late_checkout_time := NULL;
    NEW.late_checkout_approved_at := NULL;
    NEW.late_checkout_by := NULL;
    RETURN NEW;
  END IF;

  IF current_user = 'authenticated' THEN
    v_actor := auth.uid();
  ELSIF v_internal THEN
    v_actor := nullif(current_setting('conciergeia.internal_actor', true), '')::uuid;
  ELSE
    v_actor := NULL; -- service_role/postgres direto, anon, sem identidade confiável
  END IF;

  -- ── D13: liberação manual das credenciais
  IF NEW.credentials_released_at IS DISTINCT FROM OLD.credentials_released_at
     OR NEW.credentials_released_by IS DISTINCT FROM OLD.credentials_released_by THEN
    IF OLD.credentials_released_at IS NULL AND NEW.credentials_released_at IS NOT NULL THEN
      IF v_actor IS NULL THEN RAISE EXCEPTION 'credentials_release_requires_identity' USING ERRCODE = '42501'; END IF;
      IF NEW.kind IS DISTINCT FROM 'checkin' THEN RAISE EXCEPTION 'credentials_release_checkin_only' USING ERRCODE = '23514'; END IF;
      IF NOT public.can_manage_stay_authorizations(v_actor, NEW.property_id) THEN
        RAISE EXCEPTION 'credentials_release_forbidden' USING ERRCODE = '42501';
      END IF;
      NEW.credentials_released_at := now();
      NEW.credentials_released_by := v_actor;
    ELSIF OLD.credentials_released_at IS NOT NULL AND NEW.credentials_released_at IS NULL THEN
      IF v_actor IS NULL THEN RAISE EXCEPTION 'credentials_release_requires_identity' USING ERRCODE = '42501'; END IF;
      IF NOT public.can_manage_stay_authorizations(v_actor, OLD.property_id) THEN
        RAISE EXCEPTION 'credentials_release_forbidden' USING ERRCODE = '42501';
      END IF;
      NEW.credentials_released_by := NULL;
    ELSE
      RAISE EXCEPTION 'credentials_release_tamper' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF NEW.credentials_released_at IS NOT NULL AND NEW.property_id IS DISTINCT FROM OLD.property_id THEN
    RAISE EXCEPTION 'credentials_release_property_change' USING ERRCODE = '42501';
  END IF;

  -- ── R6: autorização formal de late checkout
  IF NEW.late_checkout_time IS DISTINCT FROM OLD.late_checkout_time
     OR NEW.late_checkout_approved_at IS DISTINCT FROM OLD.late_checkout_approved_at
     OR NEW.late_checkout_by IS DISTINCT FROM OLD.late_checkout_by THEN
    IF NEW.late_checkout_time IS NOT DISTINCT FROM OLD.late_checkout_time THEN
      RAISE EXCEPTION 'late_checkout_tamper' USING ERRCODE = '42501';
    END IF;
    IF v_actor IS NULL THEN RAISE EXCEPTION 'late_checkout_requires_identity' USING ERRCODE = '42501'; END IF;
    IF NOT public.can_manage_stay_authorizations(v_actor, coalesce(NEW.property_id, OLD.property_id)) THEN
      RAISE EXCEPTION 'late_checkout_forbidden' USING ERRCODE = '42501';
    END IF;
    IF NEW.late_checkout_time IS NULL THEN
      -- Revogação: invalida a autorização vigente (o histórico fica em audit_logs).
      NEW.late_checkout_approved_at := NULL;
      NEW.late_checkout_by := NULL;
    ELSE
      IF NEW.kind IS DISTINCT FROM 'checkout' THEN RAISE EXCEPTION 'late_checkout_checkout_only' USING ERRCODE = '23514'; END IF;
      IF NEW.late_checkout_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
        RAISE EXCEPTION 'late_checkout_invalid_time' USING ERRCODE = '22007';
      END IF;
      SELECT left(p.checkout_time, 5) INTO v_official FROM public.properties p WHERE p.id = NEW.property_id;
      IF v_official IS NULL OR v_official !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
        RAISE EXCEPTION 'late_checkout_requires_official_checkout' USING ERRCODE = '23514';
      END IF;
      IF NEW.late_checkout_time <= v_official THEN
        RAISE EXCEPTION 'late_checkout_must_be_after_official' USING ERRCODE = '23514';
      END IF;
      -- Aprovação nova OU alteração: sempre nova aprovação, carimbada pelo banco.
      NEW.late_checkout_approved_at := now();
      NEW.late_checkout_by := v_actor;
    END IF;
  END IF;

  RETURN NEW;
END;
$_$;


--
-- Name: guard_task_finance(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_task_finance() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE tenant uuid; fin_changed boolean; rep_changed boolean;
BEGIN
  IF auth.uid() IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_TABLE_NAME = 'tasks' THEN
    tenant := COALESCE(NEW.account_owner_id, OLD.account_owner_id);
  ELSE
    SELECT t.account_owner_id INTO tenant FROM public.tasks t WHERE t.id = COALESCE(NEW.task_id, OLD.task_id);
  END IF;
  IF public.can_edit_task_finance(tenant) THEN RETURN COALESCE(NEW, OLD); END IF;

  IF TG_OP = 'DELETE' THEN
    IF TG_TABLE_NAME = 'task_completions' AND (OLD.amount_spent_cents IS NOT NULL OR OLD.amount_paid_cents IS NOT NULL OR OLD.amount_due_cents IS NOT NULL) THEN
      RAISE EXCEPTION 'Sem permissão para alterar valores de pagamento.' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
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
    RAISE EXCEPTION 'Sem permissão para alterar valores de pagamento.' USING ERRCODE = '42501';
  END IF;

  IF TG_TABLE_NAME = 'tasks' AND TG_OP = 'UPDATE' THEN
    rep_changed := NEW.provider_report_status IS DISTINCT FROM OLD.provider_report_status
      OR NEW.provider_report_amount_cents IS DISTINCT FROM OLD.provider_report_amount_cents
      OR NEW.provider_report_note IS DISTINCT FROM OLD.provider_report_note
      OR NEW.provider_report_by IS DISTINCT FROM OLD.provider_report_by;
    IF rep_changed AND NOT EXISTS (
      SELECT 1 FROM public.service_providers sp WHERE sp.account_owner_id = tenant AND sp.member_user_id = auth.uid()
    ) THEN
      RAISE EXCEPTION 'Sem permissão para alterar o relato do prestador.' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;


--
-- Name: guest_ai_budget_state(uuid, uuid, numeric, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_budget_state(p_tenant_id uuid, p_property_id uuid, p_daily_cost_limit_usd numeric, p_reserve numeric) RETURNS TABLE(unit numeric, account_cap numeric, account_spent numeric, listing_spent numeric)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare
  v_day_start timestamptz;
  v_unit numeric;
  v_account_cap numeric;
  v_account_spent numeric;
  v_listing_spent numeric;
begin
  v_day_start := (date_trunc('day', now() at time zone 'UTC')) at time zone 'UTC';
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
                          where j.attempt_id = o.id and j.event = 'adjustment'), 0) as cost
      from public.ai_cost_ledger o
      left join public.ai_cost_ledger s on s.attempt_id = o.id and s.event = 'attempt_settled'
     where o.event = 'attempt_open' and o.budget_domain = 'guest_ai'
       and o.tenant_id = p_tenant_id and o.budget_at >= v_day_start
  ), turn_cost as (
    select a.turn_id, coalesce(sum(a.cost) filter (where a.settled), 0) as settled_cost
      from att a where a.turn_id is not null group by a.turn_id
  ), turn_view as (
    select t.id, t.property_id, tc.turn_id is null as legacy,
           case when tc.turn_id is null then t.gateway_cost_usd else tc.settled_cost end as cost,
           (t.state = 'generating'
            or (t.outcome_code = 'generation_timeout'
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
end $$;


--
-- Name: guest_ai_claim_stay_memory(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_claim_stay_memory(p_reservation_id uuid, p_lease_seconds integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  perform pg_advisory_xact_lock(hashtext('guest_ai_stay_memory'), hashtext(p_reservation_id::text));
  select * into s from public.guest_ai_stay_memory_scope(p_reservation_id);
  if s.tenant_id is null then
    return jsonb_build_object('result', 'invalid', 'reason', 'reservation');
  end if;
  if not s.in_scope then
    return jsonb_build_object('result', 'out_of_scope', 'reason', s.reason);
  end if;

  select * into v from public.guest_ai_stay_memory_runs where reservation_id = p_reservation_id for update;
  v_now := clock_timestamp();
  if found then
    if v.status in ('done', 'skipped') then
      return jsonb_build_object('result', 'completed');
    end if;
    if v.status = 'processing' and v.lease_expires_at > v_now then
      return jsonb_build_object('result', 'busy');
    end if;
    if v.status = 'processing' then
      update public.guest_ai_stay_memory_attempts
         set finished_at = v_now, outcome = 'abandoned', reason = 'lease_expired'
       where lease_token = v.lease_token and finished_at is null;
      v_next := v.lease_expires_at
                + case when v.attempts + 1 >= 3 then interval '23 hours 50 minutes' else interval '50 minutes' end;
      update public.guest_ai_stay_memory_runs
         set status = 'waiting', reason = 'lease_expired', attempts = v.attempts + 1, next_attempt_at = v_next,
             lease_token = null, lease_expires_at = null, canonical_id = null, updated_at = v_now
       where reservation_id = p_reservation_id
       returning * into v;
    end if;
    if v.next_attempt_at > v_now then
      return jsonb_build_object('result', 'not_due', 'next_attempt_at', v.next_attempt_at);
    end if;
    v_attempts := v.attempts;
    v_deferrals := v.deferrals;
  end if;

  v_token := gen_random_uuid();
  insert into public.guest_ai_stay_memory_runs as m
    (reservation_id, tenant_id, canonical_id, status, reason, attempts, deferrals, cycles, next_attempt_at,
     lease_token, lease_expires_at, updated_at)
  values (p_reservation_id, s.tenant_id, null, 'processing', null, 0, 0, 1, null, v_token,
          v_now + make_interval(secs => p_lease_seconds), v_now)
  on conflict (reservation_id) do update
    set status = 'processing', reason = null, canonical_id = null, cycles = m.cycles + 1, next_attempt_at = null,
        lease_token = v_token, lease_expires_at = v_now + make_interval(secs => p_lease_seconds), updated_at = v_now
  returning m.cycles into v_cycle;
  insert into public.guest_ai_stay_memory_attempts (reservation_id, tenant_id, cycle, lease_token)
  values (p_reservation_id, s.tenant_id, v_cycle, v_token);
  return jsonb_build_object('result', 'claimed', 'token', v_token, 'cycle', v_cycle, 'attempts', v_attempts,
    'deferrals', v_deferrals, 'tenant_id', s.tenant_id, 'property_id', s.property_id,
    'ai_on', (select coalesce(jsonb_agg(jsonb_build_object('from', lower(x), 'to', upper(x)) order by lower(x)), '[]'::jsonb)
                from unnest(s.ai_on) x));
end
$$;


--
-- Name: guest_ai_claim_turn(uuid, uuid, uuid, uuid, text, numeric, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_claim_turn(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_surface text, p_daily_cost_limit_usd numeric, p_turn_cost_ceiling_usd numeric) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare
  r public.guest_ai_turns;
  v_reserve numeric;
  v_unit numeric;
  v_account_cap numeric;
  v_account_spent numeric;
  v_listing_spent numeric;
begin
  if p_tenant_id is null or p_property_id is null or p_conversation_id is null or p_trigger_message_id is null
     or p_surface is null or p_surface not in ('guide_chat', 'whatsapp', 'airbnb')
     or (p_daily_cost_limit_usd is not null and p_daily_cost_limit_usd <= 0)
     or p_turn_cost_ceiling_usd is null or p_turn_cost_ceiling_usd <= 0 or p_turn_cost_ceiling_usd > 1 then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  if not exists (select 1 from public.property_chat_conversations c join public.properties p on p.id = c.property_id
                 where c.id = p_conversation_id and c.property_id = p_property_id and p.owner_id = p_tenant_id) then
    return jsonb_build_object('result', 'invalid', 'reason', 'scope');
  end if;
  if not exists (select 1 from public.property_chat_messages m where m.id = p_trigger_message_id and m.conversation_id = p_conversation_id) then
    return jsonb_build_object('result', 'invalid', 'reason', 'message');
  end if;

  delete from public.guest_ai_turns
   where id in (select id from public.guest_ai_turns where expires_at <= now() limit 200);

  update public.guest_ai_turns
     set updated_at = now(), state = 'generation_failed', outcome_kind = 'technical_error',
         outcome_code = 'generation_timeout', generation_finished_at = now()
   where id in (
     select s.id from public.guest_ai_turns s
      where s.state = 'generating' and s.generation_started_at < now() - interval '90 seconds'
        and (not (s.conversation_id = p_conversation_id and s.trigger_message_id = p_trigger_message_id)
             or s.generation_attempts >= 10)
      limit 200
      for update skip locked);

  perform pg_advisory_xact_lock(hashtext('guest_ai_turns_conv'), hashtext(p_conversation_id::text));

  select * into r from public.guest_ai_turns
   where conversation_id = p_conversation_id and trigger_message_id = p_trigger_message_id for update;
  if found then
    if r.state = 'generating' and r.generation_started_at < now() - interval '90 seconds' and r.generation_attempts < 10 then
      update public.guest_ai_turns
         set updated_at = now(), generation_started_at = now(), generation_attempts = generation_attempts + 1
       where id = r.id returning * into r;
      return public.guest_ai_turn_summary(r) || jsonb_build_object('result', 'claimed', 'reclaimed', true);
    end if;
    return public.guest_ai_turn_summary(r) || jsonb_build_object('result', 'exists');
  end if;

  update public.guest_ai_turns
     set updated_at = now(), state = 'superseded'
   where conversation_id = p_conversation_id and state in ('generating', 'available', 'no_suggestion', 'generation_failed');

  if p_daily_cost_limit_usd is not null then
    v_reserve := least(p_turn_cost_ceiling_usd, 0.15);
    perform pg_advisory_xact_lock(hashtext('guest_ai_turns_budget'), hashtext(p_tenant_id::text));
    select b.unit, b.account_cap, b.account_spent, b.listing_spent
      into v_unit, v_account_cap, v_account_spent, v_listing_spent
      from public.guest_ai_budget_state(p_tenant_id, p_property_id, p_daily_cost_limit_usd, v_reserve) b;
    if v_account_spent + v_reserve > v_account_cap or v_listing_spent + v_reserve > 3 * v_unit then
      insert into public.guest_ai_turns
        (tenant_id, property_id, conversation_id, trigger_message_id, surface, state, outcome_kind, outcome_code, generation_finished_at)
      values (p_tenant_id, p_property_id, p_conversation_id, p_trigger_message_id, p_surface, 'generation_failed', 'blocked', 'budget_daily_exceeded', now())
      returning * into r;
      return public.guest_ai_turn_summary(r) || jsonb_build_object('result', 'daily_budget_exceeded');
    end if;
  end if;

  insert into public.guest_ai_turns (tenant_id, property_id, conversation_id, trigger_message_id, surface)
  values (p_tenant_id, p_property_id, p_conversation_id, p_trigger_message_id, p_surface)
  returning * into r;
  return public.guest_ai_turn_summary(r) || jsonb_build_object('result', 'claimed', 'reclaimed', false);
end $$;


--
-- Name: guest_ai_decision_claim(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_decision_claim(p_decision_id uuid, p_actor uuid, p_option_id text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare
  v_row public.guest_ai_human_decisions%rowtype;
begin
  if p_decision_id is null or p_actor is null or p_option_id is null then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  select * into v_row from public.guest_ai_human_decisions where id = p_decision_id;
  if not found then return jsonb_build_object('result', 'not_found'); end if;
  if not public.user_can_access_property(p_actor, v_row.property_id) then
    return jsonb_build_object('result', 'forbidden');
  end if;
  if not exists (select 1 from jsonb_array_elements(v_row.options) o where o->>'id' = p_option_id) then
    return jsonb_build_object('result', 'invalid', 'reason', 'option');
  end if;
  update public.guest_ai_human_decisions
     set status = 'decided', decided_option_id = p_option_id, decided_by = p_actor, decided_at = now()
   where id = p_decision_id and status = 'pending'
  returning * into v_row;
  if not found then
    select * into v_row from public.guest_ai_human_decisions where id = p_decision_id;
    return jsonb_build_object('result', 'already_decided', 'status', v_row.status,
                              'decided_option_id', v_row.decided_option_id, 'decided_by', v_row.decided_by);
  end if;
  return jsonb_build_object('result', 'claimed', 'id', v_row.id, 'kind', v_row.kind,
                            'option', (select o from jsonb_array_elements(v_row.options) o where o->>'id' = p_option_id limit 1));
end $$;


--
-- Name: guest_ai_decision_consolidate(uuid, uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_decision_consolidate(p_decision_id uuid, p_user uuid, p_choice text, p_scope text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare v_n int;
begin
  update public.guest_ai_human_decisions
     set consolidated_at = now(), consolidated_by = p_user, consolidated_choice = p_choice, consolidated_scope = p_scope
   where id = p_decision_id and status = 'decided' and consolidated_at is null;
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;


--
-- Name: guest_ai_decision_consolidation_release(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_decision_consolidation_release(p_decision_id uuid, p_user uuid) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  update public.guest_ai_human_decisions
     set consolidated_at = null, consolidated_by = null, consolidated_choice = null, consolidated_scope = null
   where id = p_decision_id and consolidated_by = p_user;
$$;


--
-- Name: guest_ai_decision_expire(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_decision_expire(p_decision_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
begin
  update public.guest_ai_human_decisions set status = 'expired'
   where id = p_decision_id and status = 'pending';
  if not found then return jsonb_build_object('result', 'noop'); end if;
  return jsonb_build_object('result', 'expired');
end $$;


--
-- Name: guest_ai_decision_mark_reply(uuid, text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_decision_mark_reply(p_decision_id uuid, p_status text, p_message_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
begin
  if p_decision_id is null or p_status not in ('sent', 'silent', 'error') then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  if p_status = 'sent' and p_message_id is null then
    return jsonb_build_object('result', 'invalid', 'reason', 'message');
  end if;
  update public.guest_ai_human_decisions
     set ai_reply_status = p_status, ai_reply_message_id = p_message_id
   where id = p_decision_id and status = 'decided' and ai_reply_status in ('pending', 'error');
  if not found then return jsonb_build_object('result', 'noop'); end if;
  return jsonb_build_object('result', 'marked');
end $$;


--
-- Name: guest_ai_decision_open(uuid, uuid, uuid, uuid, text, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_decision_open(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_kind text, p_question_text text, p_options jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
declare
  v_id uuid;
  v_opt jsonb;
begin
  if p_tenant_id is null or p_property_id is null or p_conversation_id is null or p_trigger_message_id is null
     or p_kind is null or p_question_text is null or p_options is null then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  if not exists (select 1 from public.property_chat_conversations c join public.properties p on p.id = c.property_id
                 where c.id = p_conversation_id and c.property_id = p_property_id and p.owner_id = p_tenant_id) then
    return jsonb_build_object('result', 'invalid', 'reason', 'scope');
  end if;
  if not exists (select 1 from public.property_chat_messages m
                  where m.id = p_trigger_message_id and m.conversation_id = p_conversation_id) then
    return jsonb_build_object('result', 'invalid', 'reason', 'message');
  end if;
  -- cada botão: { id, label, variant, ai_intent } com id curto e rótulo não vazio
  if jsonb_typeof(p_options) <> 'array' then
    return jsonb_build_object('result', 'invalid', 'reason', 'options');
  end if;
  for v_opt in select * from jsonb_array_elements(p_options) loop
    if jsonb_typeof(v_opt) <> 'object'
       or coalesce(v_opt->>'id', '') !~ '^[a-z][a-z0-9_]{0,31}$'
       or length(btrim(coalesce(v_opt->>'label', ''))) not between 1 and 40
       or coalesce(v_opt->>'variant', '') not in ('primary', 'secondary', 'neutral', 'assume')
       or coalesce(v_opt->>'ai_intent', '') not in ('approve', 'charge', 'decline', 'assume') then
      return jsonb_build_object('result', 'invalid', 'reason', 'options');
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
    when unique_violation then return jsonb_build_object('result', 'pending_exists');
    when check_violation then return jsonb_build_object('result', 'invalid', 'reason', 'values');
  end;
  if v_id is null then return jsonb_build_object('result', 'exists'); end if;
  return jsonb_build_object('result', 'opened', 'id', v_id);
end $_$;


--
-- Name: guest_ai_finish_stay_memory(uuid, uuid, text, text, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_finish_stay_memory(p_reservation_id uuid, p_token uuid, p_status text, p_reason text, p_call_sent boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare
  v public.guest_ai_stay_memory_runs;
  v_attempts integer;
  v_next timestamptz;
  v_now timestamptz;
begin
  if p_reservation_id is null or p_token is null or p_call_sent is null
     or p_status is null or p_status not in ('skipped', 'failed', 'deferred')
     or (p_status = 'failed' and not p_call_sent) or (p_status = 'deferred' and p_call_sent) then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  select * into v from public.guest_ai_stay_memory_runs
   where reservation_id = p_reservation_id and status = 'processing' and lease_token = p_token for update;
  if not found then
    return jsonb_build_object('result', 'lease_lost');
  end if;
  v_now := clock_timestamp();
  v_attempts := v.attempts + case when p_status = 'failed' then 1 else 0 end;
  if p_status in ('failed', 'deferred') then
    v_next := v_now + case when p_status = 'failed' and v_attempts >= 3
                           then interval '23 hours 50 minutes' else interval '50 minutes' end;
  end if;
  update public.guest_ai_stay_memory_runs
     set status = case when p_status = 'skipped' then 'skipped' else 'waiting' end,
         reason = left(p_reason, 64), attempts = v_attempts,
         deferrals = v.deferrals + case when p_status = 'deferred' then 1 else 0 end,
         next_attempt_at = v_next, lease_token = null, lease_expires_at = null, updated_at = v_now
   where reservation_id = p_reservation_id;
  update public.guest_ai_stay_memory_attempts
     set finished_at = v_now, outcome = p_status, reason = left(p_reason, 64), call_sent = p_call_sent
   where lease_token = p_token;
  return jsonb_build_object('result', 'finished', 'attempts', v_attempts, 'next_attempt_at', v_next);
end
$$;


--
-- Name: guest_ai_guest_name_compatible(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_guest_name_compatible(a text, b text) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  with n as (
    select
      array_remove(string_to_array(btrim(regexp_replace(lower(translate(coalesce(a, ''),
        'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ', 'aaaaaaaaaaeeeeeeeeiiiiiiiioooooooooouuuuuuuuccnn')),
        '[^a-z]+', ' ', 'g')), ' '), '') as x,
      array_remove(string_to_array(btrim(regexp_replace(lower(translate(coalesce(b, ''),
        'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ', 'aaaaaaaaaaeeeeeeeeiiiiiiiioooooooooouuuuuuuuccnn')),
        '[^a-z]+', ' ', 'g')), ' '), '') as y
  )
  select case
    when cardinality(x) = 0 or cardinality(y) = 0 then false
    when least(cardinality(x), cardinality(y)) >= 2 and (x <@ y or y <@ x) then true
    when cardinality(x) >= 2 and cardinality(y) >= 2 and x[1] = y[1]
         and x[2:cardinality(x)] && y[2:cardinality(y)] then true
    else false
  end
  from n
$$;


--
-- Name: guest_ai_link_guest_identity(uuid, uuid, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_link_guest_identity(p_tenant_id uuid, p_canonical_id uuid, p_kind text, p_value text, p_guest_name text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
declare
  v_profile public.guest_ai_guest_profiles;
  v_other public.guest_ai_guest_profiles;
  v_ident public.guest_ai_guest_identities;
  v_value text;
begin
  if p_tenant_id is null or p_canonical_id is null or p_kind not in ('ota', 'phone') or p_value is null then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  v_value := case when p_kind = 'phone' then public.guest_ai_normalize_phone(p_value) else lower(btrim(p_value)) end;
  if v_value is null
     or (p_kind = 'ota' and v_value !~ '^[a-z][a-z0-9_]{1,31}:[a-z0-9_-]{1,64}$') then
    return jsonb_build_object('result', 'invalid', 'reason', 'value');
  end if;
  select * into v_profile from public.guest_ai_guest_profiles
   where canonical_id = p_canonical_id and tenant_id = p_tenant_id for update;
  if not found then
    return jsonb_build_object('result', 'invalid', 'reason', 'profile');
  end if;

  perform pg_advisory_xact_lock(hashtext('guest_ai_identity'), hashtext(p_tenant_id::text || '|' || p_kind || '|' || v_value));
  select * into v_ident from public.guest_ai_guest_identities
   where tenant_id = p_tenant_id and kind = p_kind and value = v_value for update;

  if not found then
    insert into public.guest_ai_guest_identities (tenant_id, kind, value, canonical_id)
    values (p_tenant_id, p_kind, v_value, p_canonical_id);
    update public.guest_ai_guest_profiles
       set ota_account_ids = case when p_kind = 'ota' then array(select distinct unnest(ota_account_ids || v_value)) else ota_account_ids end,
           phones = case when p_kind = 'phone' then array(select distinct unnest(phones || v_value)) else phones end,
           updated_at = now()
     where canonical_id = p_canonical_id;
    return jsonb_build_object('result', 'linked', 'canonical_id', p_canonical_id);
  end if;

  if v_ident.status = 'conflict' then
    return jsonb_build_object('result', 'conflict');
  end if;
  if v_ident.canonical_id = p_canonical_id then
    return jsonb_build_object('result', 'already_linked', 'canonical_id', p_canonical_id);
  end if;
  if p_kind = 'ota' then
    return jsonb_build_object('result', 'taken', 'canonical_id', v_ident.canonical_id);
  end if;

  select * into v_other from public.guest_ai_guest_profiles where canonical_id = v_ident.canonical_id;
  if public.guest_ai_guest_name_compatible(v_other.guest_name, coalesce(p_guest_name, v_profile.guest_name)) then
    return jsonb_build_object('result', 'matches_other_profile', 'canonical_id', v_ident.canonical_id);
  end if;
  -- número reciclado: ninguém passa a ser identificado por ele
  update public.guest_ai_guest_identities
     set status = 'conflict', updated_at = now()
   where tenant_id = p_tenant_id and kind = p_kind and value = v_value;
  update public.guest_ai_guest_profiles
     set phones = array_remove(phones, v_value), updated_at = now()
   where canonical_id = v_ident.canonical_id;
  return jsonb_build_object('result', 'conflict');
end
$_$;


--
-- Name: guest_ai_listing_ai_periods_track(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_listing_ai_periods_track() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare
  v_now timestamptz := clock_timestamp();
begin
  if tg_op in ('UPDATE', 'DELETE') and old.airbnb_ai_enabled
     and (tg_op = 'DELETE' or not new.airbnb_ai_enabled or new.property_id is distinct from old.property_id) then
    delete from public.guest_ai_listing_ai_periods p where p.listing_id = old.id and p.on_to is null and p.on_from >= v_now;
    update public.guest_ai_listing_ai_periods p set on_to = v_now where p.listing_id = old.id and p.on_to is null;
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.airbnb_ai_enabled
     and (tg_op = 'INSERT' or not old.airbnb_ai_enabled or new.property_id is distinct from old.property_id) then
    insert into public.guest_ai_listing_ai_periods (listing_id, property_id, on_from, basis)
    values (new.id, new.property_id, v_now, 'recorded')
    on conflict do nothing;
  end if;
  return null;
end
$$;


--
-- Name: guest_ai_normalize_phone(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_normalize_phone(p_phone text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
  select case
    when d ~ '^[1-9][0-9]{7,14}$' then '+' || d
    else null
  end
  from (select regexp_replace(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '^00', '') as d) s
$_$;


--
-- Name: guest_ai_ops_claim(uuid, uuid, uuid, uuid, uuid, uuid, text, uuid, date, text, boolean, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_ops_claim(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_reservation_id uuid, p_suggestion_id uuid, p_action text, p_evidence_message_id uuid, p_proposed_date date, p_proposed_time text, p_madrugada boolean, p_card_before jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare
  v_id uuid;
begin
  if p_tenant_id is null or p_property_id is null or p_conversation_id is null or p_trigger_message_id is null
     or p_reservation_id is null or p_action is null or p_evidence_message_id is null then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  if not exists (select 1 from public.property_chat_conversations c join public.properties p on p.id = c.property_id
                 where c.id = p_conversation_id and c.property_id = p_property_id and p.owner_id = p_tenant_id) then
    return jsonb_build_object('result', 'invalid', 'reason', 'scope');
  end if;
  if not exists (select 1 from public.property_chat_messages m where m.id = p_trigger_message_id and m.conversation_id = p_conversation_id) then
    return jsonb_build_object('result', 'invalid', 'reason', 'message');
  end if;
  if not exists (
       select 1 from public.property_chat_messages m
        where m.id = p_evidence_message_id and m.conversation_id = p_conversation_id
          and coalesce(m.is_internal_note, false) = false
          and ((p_action <> 'late_checkout' and m.role = 'user')
               or (p_action = 'late_checkout' and m.role = 'assistant' and m.sender_type::text = 'human'))) then
    return jsonb_build_object('result', 'invalid', 'reason', 'evidence');
  end if;
  if not exists (select 1 from public.property_reservations r where r.id = p_reservation_id and r.property_id = p_property_id) then
    return jsonb_build_object('result', 'invalid', 'reason', 'reservation');
  end if;
  begin
    insert into public.guest_ai_ops_actions
      (tenant_id, property_id, conversation_id, trigger_message_id, reservation_id, suggestion_id, action, mode,
       outcome, code, evidence_message_id, proposed_date, proposed_time, madrugada, card_before)
    values
      (p_tenant_id, p_property_id, p_conversation_id, p_trigger_message_id, p_reservation_id, p_suggestion_id, p_action, 'live',
       'claimed', null, p_evidence_message_id, p_proposed_date, nullif(p_proposed_time, ''), coalesce(p_madrugada, false),
       coalesce(p_card_before, '{}'::jsonb))
    on conflict do nothing
    returning id into v_id;
  exception when check_violation then
    return jsonb_build_object('result', 'invalid', 'reason', 'values');
  end;
  if v_id is null then return jsonb_build_object('result', 'exists'); end if;
  return jsonb_build_object('result', 'claimed', 'id', v_id);
end $$;


--
-- Name: guest_ai_ops_finish(uuid, text, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_ops_finish(p_id uuid, p_outcome text, p_code text, p_card_after jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare
  v_id uuid;
begin
  if p_id is null or p_outcome is null or p_outcome not in ('applied', 'refused') then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  begin
    update public.guest_ai_ops_actions
       set outcome = p_outcome,
           code = case when p_outcome = 'refused' then nullif(p_code, '') else null end,
           card_after = case when p_card_after is null then null else p_card_after end,
           applied_at = case when p_outcome = 'applied' then now() else null end
     where id = p_id and mode = 'live' and outcome = 'claimed'
    returning id into v_id;
  exception when check_violation then
    return jsonb_build_object('result', 'invalid', 'reason', 'values');
  end;
  if v_id is null then return jsonb_build_object('result', 'invalid_state'); end if;
  return jsonb_build_object('result', 'finished', 'id', v_id);
end $$;


--
-- Name: guest_ai_ops_record(uuid, uuid, uuid, uuid, uuid, uuid, text, text, text, text, uuid, date, text, boolean, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_ops_record(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_reservation_id uuid, p_suggestion_id uuid, p_action text, p_mode text, p_outcome text, p_code text, p_evidence_message_id uuid, p_proposed_date date, p_proposed_time text, p_madrugada boolean, p_card_before jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare
  v_id uuid;
begin
  if p_tenant_id is null or p_property_id is null or p_conversation_id is null or p_trigger_message_id is null
     or p_action is null or p_mode is null or p_outcome is null then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  if p_mode not in ('shadow', 'live') then
    return jsonb_build_object('result', 'invalid', 'reason', 'mode');
  end if;
  -- ação aplicada só pelo par claim/finish (nunca registrada direto como `applied`)
  if p_mode = 'live' and p_outcome <> 'refused' then
    return jsonb_build_object('result', 'invalid', 'reason', 'outcome');
  end if;
  if not exists (select 1 from public.property_chat_conversations c join public.properties p on p.id = c.property_id
                 where c.id = p_conversation_id and c.property_id = p_property_id and p.owner_id = p_tenant_id) then
    return jsonb_build_object('result', 'invalid', 'reason', 'scope');
  end if;
  if not exists (select 1 from public.property_chat_messages m where m.id = p_trigger_message_id and m.conversation_id = p_conversation_id) then
    return jsonb_build_object('result', 'invalid', 'reason', 'message');
  end if;
  -- evidência: do hóspede; no late checkout, da equipe humana (nunca do hóspede, da IA ou nota interna)
  if p_evidence_message_id is not null and not exists (
       select 1 from public.property_chat_messages m
        where m.id = p_evidence_message_id and m.conversation_id = p_conversation_id
          and coalesce(m.is_internal_note, false) = false
          and ((p_action <> 'late_checkout' and m.role = 'user')
               or (p_action = 'late_checkout' and m.role = 'assistant' and m.sender_type::text = 'human'))) then
    return jsonb_build_object('result', 'invalid', 'reason', 'evidence');
  end if;
  if p_reservation_id is not null and not exists (
       select 1 from public.property_reservations r where r.id = p_reservation_id and r.property_id = p_property_id) then
    return jsonb_build_object('result', 'invalid', 'reason', 'reservation');
  end if;
  begin
    insert into public.guest_ai_ops_actions
      (tenant_id, property_id, conversation_id, trigger_message_id, reservation_id, suggestion_id, action, mode,
       outcome, code, evidence_message_id, proposed_date, proposed_time, madrugada, card_before)
    values
      (p_tenant_id, p_property_id, p_conversation_id, p_trigger_message_id, p_reservation_id, p_suggestion_id, p_action, p_mode,
       p_outcome, nullif(p_code, ''), p_evidence_message_id, p_proposed_date, nullif(p_proposed_time, ''), coalesce(p_madrugada, false),
       coalesce(p_card_before, '{}'::jsonb))
    on conflict do nothing
    returning id into v_id;
  exception when check_violation then
    return jsonb_build_object('result', 'invalid', 'reason', 'values');
  end;
  if v_id is null then return jsonb_build_object('result', 'exists'); end if;
  return jsonb_build_object('result', 'recorded', 'id', v_id);
end $$;


--
-- Name: guest_ai_pending_stay_memories(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_pending_stay_memories(p_limit integer) RETURNS TABLE(reservation_id uuid, property_id uuid, tenant_id uuid, checkout_date date, checkout_confirmed_at timestamp with time zone)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
#variable_conflict use_column
declare
  v_first date;
begin
  select (min(p.on_from) at time zone 'UTC')::date into v_first from public.guest_ai_listing_ai_periods p;
  if v_first is null then
    return;
  end if;
  return query
  select q.rid, s.property_id, s.tenant_id, q.co_date, s.confirmed_at
    from (
      select r.id as rid, r.checkout_date::date as co_date, m.reservation_id is not null as retried, m.next_attempt_at as due_at
        from public.property_reservations r
        left join public.guest_ai_stay_memory_runs m on m.reservation_id = r.id
       where r.source = 'channex'
         and coalesce(r.status, '') <> 'cancelled'
         and r.checkout_date::date >= v_first
         and exists (select 1 from public.guest_arrival_status g
                      where g.reservation_id = r.id and g.kind = 'checkout' and coalesce(g.status, '') <> 'no_show'
                        and (g.status = 'done' or g.done_at is not null or g.concluded_at is not null))
         and (m.reservation_id is null
              or (m.status = 'waiting' and m.next_attempt_at <= now())
              or (m.status = 'processing' and m.lease_expires_at <= now()))
    ) q
    cross join lateral public.guest_ai_stay_memory_scope(q.rid) s
   where s.in_scope
   order by q.co_date, q.retried, coalesce(q.due_at, s.confirmed_at), q.rid
   limit greatest(1, least(coalesce(p_limit, 200), 200));
end
$$;


--
-- Name: guest_ai_property_ai_on(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_property_ai_on(p_property_id uuid) RETURNS tstzmultirange
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  with l as (
    select tstzmultirange(tstzrange(x.created_at, null, '[)')) as life,
           coalesce((select range_agg(tstzrange(p.on_from, p.on_to, '[)'))
                       from public.guest_ai_listing_ai_periods p where p.listing_id = x.id), '{}'::tstzmultirange) as on_mr
      from public.property_listing_raw_data x
     where x.property_id = p_property_id)
  select coalesce(range_agg(l.on_mr), '{}'::tstzmultirange) - coalesce(range_agg(l.life - l.on_mr), '{}'::tstzmultirange)
    from l
$$;


--
-- Name: guest_ai_purge_turns(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_purge_turns() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare n integer;
begin
  delete from public.guest_ai_turns where expires_at <= now();
  get diagnostics n = row_count;
  return jsonb_build_object('result', 'purged', 'deleted', n);
end $$;


--
-- Name: guest_ai_record_stay_summary(uuid, uuid, jsonb, jsonb, jsonb, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_record_stay_summary(p_reservation_id uuid, p_token uuid, p_summary jsonb, p_behavioral_notes jsonb, p_internal_assessment jsonb, p_call_sent boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare
  v public.guest_ai_stay_memory_runs;
  g public.guest_ai_guest_profiles;
  v_checkout date;
  v_stays jsonb;
  v_result text := 'recorded';
  v_now timestamptz;
begin
  if p_reservation_id is null or p_token is null or p_call_sent is null
     or jsonb_typeof(p_summary) is distinct from 'object'
     or jsonb_typeof(p_behavioral_notes) is distinct from 'array' or jsonb_array_length(p_behavioral_notes) > 20
     or jsonb_typeof(p_internal_assessment) is distinct from 'object' then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  select * into v from public.guest_ai_stay_memory_runs
   where reservation_id = p_reservation_id and status = 'processing' and lease_token = p_token for update;
  if not found or v.lease_expires_at <= clock_timestamp() then
    return jsonb_build_object('result', 'lease_lost');
  end if;
  if v.canonical_id is null then
    return jsonb_build_object('result', 'not_bound');
  end if;
  if not public.guest_ai_stay_memory_titular_matches(p_reservation_id, v.tenant_id, v.canonical_id) then
    return jsonb_build_object('result', 'titular_mismatch');
  end if;
  select r.checkout_date::date into v_checkout from public.property_reservations r where r.id = p_reservation_id;
  select * into g from public.guest_ai_guest_profiles
   where canonical_id = v.canonical_id and tenant_id = v.tenant_id for update;
  if not found or v_checkout is null then
    return jsonb_build_object('result', 'titular_mismatch');
  end if;
  -- a espera pela trava do perfil pode ter consumido o prazo: confere de novo, já com as duas linhas travadas
  v_now := clock_timestamp();
  if v.lease_expires_at <= v_now then
    return jsonb_build_object('result', 'lease_lost');
  end if;
  if exists (select 1 from jsonb_array_elements(g.stay_summaries) e where e ->> 'reservation_id' = p_reservation_id::text) then
    v_result := 'exists';
  else
    v_stays := g.stay_summaries || jsonb_build_array(
      p_summary || jsonb_build_object('reservation_id', p_reservation_id, 'checkout_date', v_checkout, 'recorded_at', v_now));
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
     set status = 'done', reason = v_result, next_attempt_at = null, lease_token = null, lease_expires_at = null,
         updated_at = v_now
   where reservation_id = p_reservation_id;
  update public.guest_ai_stay_memory_attempts
     set finished_at = v_now, outcome = 'done', reason = v_result, call_sent = p_call_sent
   where lease_token = p_token;
  return jsonb_build_object('result', v_result);
end
$$;


--
-- Name: guest_ai_record_trace(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_record_trace(p_trace jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
begin
  if p_trace is null or jsonb_typeof(p_trace) <> 'object' then return; end if;
  insert into public.guest_ai_generation_traces
    (suggestion_id, autonomous, total_ms, attempts, retry_reason, final_kind, final_code, failed_stage, remaining_ms, tool_rounds, blocked_reply, blocked_detail)
  values (
    (p_trace->>'suggestion_id')::uuid,
    coalesce((p_trace->>'autonomous')::boolean, false),
    (p_trace->>'total_ms')::integer,
    (p_trace->>'attempts')::smallint,
    nullif(p_trace->>'retry_reason', ''),
    nullif(p_trace->>'final_kind', ''),
    nullif(p_trace->>'final_code', ''),
    nullif(p_trace->>'failed_stage', ''),
    (p_trace->>'remaining_ms')::integer,
    (p_trace->>'tool_rounds')::smallint,
    left(nullif(p_trace->>'blocked_reply', ''), 2000),
    left(nullif(p_trace->>'blocked_detail', ''), 500)
  );
end $$;


--
-- Name: guest_ai_regional_record_use(uuid[], uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_regional_record_use(p_ids uuid[], p_conversation_id uuid) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  update public.guest_ai_regional_situations
     set used_conversation_ids = array_append(used_conversation_ids, p_conversation_id),
         updated_at = now()
   where id = any(p_ids)
     and status = 'active'
     and not (p_conversation_id = any(used_conversation_ids));
$$;


--
-- Name: guest_ai_release_unsent_turn(uuid, uuid, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_release_unsent_turn(p_conversation_id uuid, p_trigger_message_id uuid, p_before timestamp with time zone) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare n integer;
begin
  if p_conversation_id is null or p_trigger_message_id is null or p_before is null then return 0; end if;
  delete from public.guest_ai_turns s
   where s.conversation_id = p_conversation_id and s.trigger_message_id = p_trigger_message_id
     and s.created_at < p_before and s.state in ('available', 'superseded', 'no_suggestion', 'generation_failed');
  get diagnostics n = row_count;
  return n;
end $$;


--
-- Name: guest_ai_resolve_guest_profile(uuid, text, text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_resolve_guest_profile(p_tenant_id uuid, p_ota_account_id text, p_phones text[]) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare
  v_id uuid;
  v_ids uuid[];
  v_phones text[];
begin
  if p_tenant_id is null then
    return jsonb_build_object('result', 'invalid');
  end if;
  if p_ota_account_id is not null then
    select canonical_id into v_id from public.guest_ai_guest_identities
     where tenant_id = p_tenant_id and kind = 'ota' and value = lower(btrim(p_ota_account_id)) and status = 'active';
    if found then
      return jsonb_build_object('result', 'found', 'canonical_id', v_id, 'via', 'ota');
    end if;
  end if;
  select array_agg(distinct x) into v_phones
    from (select public.guest_ai_normalize_phone(p) as x from unnest(coalesce(p_phones, '{}'::text[])) p) s
   where x is not null;
  if v_phones is null then
    return jsonb_build_object('result', 'not_found');
  end if;
  if exists (select 1 from public.guest_ai_guest_identities
              where tenant_id = p_tenant_id and kind = 'phone' and value = any (v_phones) and status = 'conflict') then
    return jsonb_build_object('result', 'conflict');
  end if;
  select array_agg(distinct canonical_id) into v_ids from public.guest_ai_guest_identities
   where tenant_id = p_tenant_id and kind = 'phone' and value = any (v_phones) and status = 'active';
  if v_ids is null then
    return jsonb_build_object('result', 'not_found');
  end if;
  if cardinality(v_ids) > 1 then
    return jsonb_build_object('result', 'conflict');
  end if;
  return jsonb_build_object('result', 'found', 'canonical_id', v_ids[1], 'via', 'phone');
end
$$;


--
-- Name: guest_ai_stay_memory_backlog(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_stay_memory_backlog() RETURNS TABLE(reservation_id uuid, tenant_id uuid, status text, reason text, attempts integer, deferrals integer, cycles integer, next_attempt_at timestamp with time zone, first_cycle_at timestamp with time zone, alert text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  select m.reservation_id, m.tenant_id, m.status, m.reason, m.attempts, m.deferrals, m.cycles, m.next_attempt_at,
         (select min(a.started_at) from public.guest_ai_stay_memory_attempts a where a.reservation_id = m.reservation_id),
         case when m.attempts >= 3 then 'falhas_repetidas'
              when m.deferrals >= 24 then 'adiada_repetidamente'
              when m.status = 'processing' and m.lease_expires_at <= now() then 'posse_abandonada' end
    from public.guest_ai_stay_memory_runs m
   where m.status in ('waiting', 'processing')
$$;


--
-- Name: guest_ai_stay_memory_bind_titular(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_stay_memory_bind_titular(p_reservation_id uuid, p_token uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare
  v public.guest_ai_stay_memory_runs;
  t record;
  v_res jsonb;
  v_id uuid;
begin
  if p_reservation_id is null or p_token is null then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  select * into v from public.guest_ai_stay_memory_runs
   where reservation_id = p_reservation_id and status = 'processing' and lease_token = p_token for update;
  if not found or v.lease_expires_at <= clock_timestamp() then
    return jsonb_build_object('result', 'lease_lost');
  end if;
  select * into t from public.guest_ai_stay_memory_titular(p_reservation_id);
  if not found or t.tenant_id is distinct from v.tenant_id or (t.ota is null and cardinality(t.phones) = 0) then
    return jsonb_build_object('result', 'no_anchor', 'reason', 'no_anchor');
  end if;
  v_res := public.guest_ai_upsert_titular_profile(t.tenant_id, t.ota, t.phones, t.guest_name);
  if v_res ->> 'result' is distinct from 'ok' then
    return jsonb_build_object('result', 'no_anchor', 'reason', coalesce(v_res ->> 'reason', 'unresolved'));
  end if;
  v_id := (v_res ->> 'canonical_id')::uuid;
  if not public.guest_ai_stay_memory_titular_matches(p_reservation_id, v.tenant_id, v_id) then
    -- telefone reciclado: o perfil recém-criado ficou sem nenhuma identidade ⇒ não sobra perfil órfão
    delete from public.guest_ai_guest_profiles g
     where g.canonical_id = v_id and g.tenant_id = v.tenant_id and g.stay_count = 0
       and (v_res ->> 'created')::boolean
       and not exists (select 1 from public.guest_ai_guest_identities i where i.canonical_id = v_id);
    return jsonb_build_object('result', 'no_anchor', 'reason', 'conflict');
  end if;
  update public.guest_ai_stay_memory_runs set canonical_id = v_id, updated_at = clock_timestamp()
   where reservation_id = p_reservation_id;
  return jsonb_build_object('result', 'bound', 'created', (v_res ->> 'created')::boolean);
end
$$;


--
-- Name: guest_ai_stay_memory_profile(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_stay_memory_profile(p_reservation_id uuid, p_token uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare
  v public.guest_ai_stay_memory_runs;
  g public.guest_ai_guest_profiles;
begin
  if p_reservation_id is null or p_token is null then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  select * into v from public.guest_ai_stay_memory_runs
   where reservation_id = p_reservation_id and status = 'processing' and lease_token = p_token for update;
  if not found or v.lease_expires_at <= clock_timestamp() then
    return jsonb_build_object('result', 'lease_lost');
  end if;
  if v.canonical_id is null then
    return jsonb_build_object('result', 'not_bound');
  end if;
  if not public.guest_ai_stay_memory_titular_matches(p_reservation_id, v.tenant_id, v.canonical_id) then
    return jsonb_build_object('result', 'titular_mismatch');
  end if;
  select * into g from public.guest_ai_guest_profiles where canonical_id = v.canonical_id and tenant_id = v.tenant_id;
  if not found then
    return jsonb_build_object('result', 'titular_mismatch');
  end if;
  return jsonb_build_object('result', 'ok', 'behavioral_notes', g.behavioral_notes,
    'internal_assessment', g.internal_assessment, 'stay_summaries', g.stay_summaries);
end
$$;


--
-- Name: guest_ai_stay_memory_scope(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_stay_memory_scope(p_reservation_id uuid) RETURNS TABLE(in_scope boolean, reason text, tenant_id uuid, property_id uuid, confirmed_at timestamp with time zone, ai_on tstzmultirange)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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
    return query select false, 'reservation'::text, null::uuid, null::uuid, null::timestamptz, null::tstzmultirange;
    return;
  end if;
  select max(coalesce(g.concluded_at, g.done_at, g.updated_at)) into v_conf
    from public.guest_arrival_status g
   where g.reservation_id = p_reservation_id and g.kind = 'checkout' and coalesce(g.status, '') <> 'no_show'
     and (g.status = 'done' or g.done_at is not null or g.concluded_at is not null);
  v_on := public.guest_ai_property_ai_on(r.pid);
  v_why := case
    when r.source is distinct from 'channex' then 'source'
    when coalesce(r.status, '') = 'cancelled' then 'cancelled'
    when v_conf is null then 'checkout_not_confirmed'
    when r.checkin_date is null or r.checkout_date is null or r.checkout_date::date <= r.checkin_date::date then 'dates'
    when not (v_on @> now()) then 'ai_off'
    when isempty(v_on * tstzmultirange(tstzrange((r.checkin_date::date)::timestamp at time zone 'UTC',
                                                 (r.checkout_date::date)::timestamp at time zone 'UTC', '[)'))) then 'ai_was_off'
  end;
  return query select v_why is null, v_why, r.owner_id, r.pid, v_conf, v_on;
end
$$;


--
-- Name: guest_ai_stay_memory_titular(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_stay_memory_titular(p_reservation_id uuid) RETURNS TABLE(tenant_id uuid, property_id uuid, ota text, phones text[], guest_name text)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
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
  if not found or r.owner_id is null or r.source is distinct from 'channex' then
    return;
  end if;
  v_ota := nullif(lower(btrim(coalesce(r.guest_contacts ->> 'ota_guest_id', ''))), '');
  if v_ota is not null and v_ota !~ '^[a-z][a-z0-9_]{1,31}:[a-z0-9_-]{1,64}$' then
    v_ota := null;
  end if;
  if v_ota is null and r.external_uid is not null then
    -- o registro bruto existe em dois formatos: `{ attributes: {...} }` (API) e plano (revisão do webhook);
    -- entre as revisões, vale a primeira que ainda traz o identificador (as mais novas chegam mascaradas)
    select coalesce(b.payload -> 'attributes', b.payload) into v_raw
      from public.channex_raw_records b
     where b.entity_type = 'booking' and b.channex_id = r.external_uid::text
       and coalesce(b.payload -> 'attributes', b.payload) ->> 'raw_message' ~ '"guest_id"'
     limit 1;
    if v_raw is null then
      select coalesce(b.payload -> 'attributes', b.payload) into v_raw
        from public.channex_raw_records b
       where b.entity_type = 'booking_revision'
         and coalesce(b.payload -> 'attributes', b.payload) ->> 'booking_id' = r.external_uid::text
         and coalesce(b.payload -> 'attributes', b.payload) ->> 'raw_message' ~ '"guest_id"'
       order by b.channex_id
       limit 1;
    end if;
    if v_raw is not null and jsonb_typeof(v_raw -> 'ota_name') = 'string' and (v_raw ->> 'ota_name') ~* 'airbnb' then
      v_msg := case jsonb_typeof(v_raw -> 'raw_message')
                 when 'object' then v_raw -> 'raw_message'
                 when 'string' then public.guest_ai_try_jsonb(v_raw ->> 'raw_message')
               end;
      v_gid := v_msg -> 'reservation' -> 'guest_id';
      v_s := case jsonb_typeof(v_gid)
               when 'string' then btrim(v_gid #>> '{}')
               when 'number' then
                 case when (v_gid #>> '{}')::numeric = trunc((v_gid #>> '{}')::numeric)
                       and abs((v_gid #>> '{}')::numeric) <= 9007199254740991
                      then trunc((v_gid #>> '{}')::numeric)::text end
             end;
      if v_s ~ '^[A-Za-z0-9_-]{1,64}$' then
        v_ota := 'airbnb:' || lower(v_s);
      end if;
    end if;
  end if;
  select coalesce(array_agg(distinct s.n), '{}') into v_phones
    from (select public.guest_ai_normalize_phone(e #>> '{}') as n
            from jsonb_array_elements(case when jsonb_typeof(r.guest_contacts -> 'phones') = 'array'
                                           then r.guest_contacts -> 'phones' else '[]'::jsonb end) e
           where jsonb_typeof(e) = 'string') s
   where s.n is not null;
  v_name := nullif(btrim(coalesce(
              case when jsonb_typeof(r.guest_contacts -> 'names' -> 0) = 'string' then r.guest_contacts -> 'names' ->> 0 end,
              r.guest_hint, '')), '');
  return query select r.owner_id, r.pid, v_ota, v_phones, v_name;
end
$_$;


--
-- Name: guest_ai_stay_memory_titular_matches(uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_stay_memory_titular_matches(p_reservation_id uuid, p_tenant_id uuid, p_canonical_id uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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
  if v_res ->> 'result' is distinct from 'found' or (v_res ->> 'canonical_id')::uuid is distinct from p_canonical_id then
    return false;
  end if;
  if v_res ->> 'via' = 'phone' then
    return exists (select 1 from public.guest_ai_guest_profiles g
                    where g.canonical_id = p_canonical_id and g.tenant_id = p_tenant_id
                      and public.guest_ai_guest_name_compatible(g.guest_name, t.guest_name));
  end if;
  return true;
end
$$;


--
-- Name: guest_ai_store_turn(uuid, integer, text, text, text, text[], text, boolean, text, text, text, text[], text, boolean, integer, integer, text, text, boolean, text, integer, integer, numeric, integer, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_store_turn(p_suggestion_id uuid, p_attempt integer, p_state text, p_text text, p_internal_question text, p_intents text[], p_strategy text, p_handoff_needed boolean, p_handoff_urgency text, p_outcome_kind text, p_outcome_code text, p_warnings text[], p_context_stay_phase text, p_context_reservation_linked boolean, p_context_history_messages integer, p_context_dossier_entries integer, p_context_credential_policy text, p_context_sender_identity text, p_context_human_in_command boolean, p_model_id text, p_input_tokens integer, p_output_tokens integer, p_cost_usd numeric, p_latency_ms integer, p_gateway_error text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
declare
  r public.guest_ai_turns;
begin
  if p_state is null or p_state not in ('available', 'no_suggestion', 'generation_failed') then
    return jsonb_build_object('result', 'invalid', 'reason', 'state');
  end if;
  if p_state = 'available' and (p_text is null or length(p_text) < 1 or length(p_text) > 4000) then
    return jsonb_build_object('result', 'invalid', 'reason', 'text');
  end if;
  select * into r from public.guest_ai_turns where id = p_suggestion_id for update;
  if not found then return jsonb_build_object('result', 'missing'); end if;
  if r.state <> 'generating' or r.generation_attempts <> coalesce(p_attempt, -1) then
    return public.guest_ai_turn_summary(r) || jsonb_build_object('result', 'stale');
  end if;
  update public.guest_ai_turns set
    updated_at = now(), state = p_state,
    suggested_text = case when p_state = 'available' then p_text else null end,
    internal_question = p_internal_question,
    intents = coalesce(p_intents, '{}'),
    strategy = p_strategy,
    handoff_needed = coalesce(p_handoff_needed, false),
    handoff_urgency = p_handoff_urgency,
    outcome_kind = p_outcome_kind,
    outcome_code = p_outcome_code,
    warnings = coalesce(p_warnings, '{}'),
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
  return public.guest_ai_turn_summary(r) || jsonb_build_object('result', 'stored');
end $$;


--
-- Name: guest_ai_try_jsonb(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_try_jsonb(p text) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
begin
  if p is null or p !~ '^\s*\{' then
    return null;
  end if;
  return p::jsonb;
exception when others then
  return null;
end
$$;


--
-- Name: guest_ai_turn_state(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_turn_state(p_suggestion_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  select coalesce(
    (select jsonb_build_object('state', s.state, 'generation_attempts', s.generation_attempts) from public.guest_ai_turns s where s.id = p_suggestion_id),
    jsonb_build_object('state', 'missing', 'generation_attempts', 0));
$$;


--
-- Name: guest_ai_turns; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guest_ai_turns (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    property_id uuid NOT NULL,
    conversation_id uuid NOT NULL,
    trigger_message_id uuid NOT NULL,
    surface text NOT NULL,
    state text DEFAULT 'generating'::text NOT NULL,
    suggested_text text,
    internal_question text,
    intents text[] DEFAULT '{}'::text[] NOT NULL,
    strategy text,
    handoff_needed boolean DEFAULT false NOT NULL,
    handoff_urgency text,
    outcome_kind text,
    outcome_code text,
    warnings text[] DEFAULT '{}'::text[] NOT NULL,
    context_stay_phase text,
    context_reservation_linked boolean,
    context_history_messages integer,
    context_dossier_entries integer,
    context_credential_policy text,
    context_sender_identity text,
    context_human_in_command boolean,
    model_id text,
    gateway_input_tokens integer,
    gateway_output_tokens integer,
    gateway_cost_usd numeric(14,8) DEFAULT 0 NOT NULL,
    gateway_latency_ms integer,
    gateway_error text,
    generation_attempts integer DEFAULT 1 NOT NULL,
    generation_started_at timestamp with time zone DEFAULT now() NOT NULL,
    generation_finished_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '14 days'::interval) NOT NULL,
    CONSTRAINT guest_ai_turns_context_credential_policy_check CHECK (((context_credential_policy IS NULL) OR (context_credential_policy = ANY (ARRAY['allow'::text, 'deny'::text])))),
    CONSTRAINT guest_ai_turns_context_dossier_entries_check CHECK (((context_dossier_entries IS NULL) OR (context_dossier_entries >= 0))),
    CONSTRAINT guest_ai_turns_context_history_messages_check CHECK (((context_history_messages IS NULL) OR (context_history_messages >= 0))),
    CONSTRAINT guest_ai_turns_context_sender_identity_check CHECK (((context_sender_identity IS NULL) OR (context_sender_identity = ANY (ARRAY['resolved'::text, 'unavailable'::text, 'ambiguous'::text, 'invalid'::text, 'not_applicable'::text, 'not_evaluated'::text])))),
    CONSTRAINT guest_ai_turns_context_stay_phase_check CHECK (((context_stay_phase IS NULL) OR (context_stay_phase = ANY (ARRAY['inquiry'::text, 'pre_stay'::text, 'in_stay'::text, 'post_checkout'::text, 'cancelled'::text, 'no_show'::text, 'unknown'::text])))),
    CONSTRAINT guest_ai_turns_gateway_cost_usd_check CHECK ((gateway_cost_usd >= (0)::numeric)),
    CONSTRAINT guest_ai_turns_gateway_error_check CHECK (((gateway_error IS NULL) OR (gateway_error ~ '^[a-z][a-z0-9_]{0,63}$'::text))),
    CONSTRAINT guest_ai_turns_gateway_input_tokens_check CHECK (((gateway_input_tokens IS NULL) OR (gateway_input_tokens >= 0))),
    CONSTRAINT guest_ai_turns_gateway_latency_ms_check CHECK (((gateway_latency_ms IS NULL) OR (gateway_latency_ms >= 0))),
    CONSTRAINT guest_ai_turns_gateway_output_tokens_check CHECK (((gateway_output_tokens IS NULL) OR (gateway_output_tokens >= 0))),
    CONSTRAINT guest_ai_turns_generation_attempts_check CHECK (((generation_attempts >= 1) AND (generation_attempts <= 10))),
    CONSTRAINT guest_ai_turns_handoff_urgency_check CHECK (((handoff_urgency IS NULL) OR (handoff_urgency = ANY (ARRAY['low'::text, 'normal'::text, 'high'::text])))),
    CONSTRAINT guest_ai_turns_intents_check CHECK ((intents <@ ARRAY['acknowledgment'::text, 'informational_query'::text, 'operational_request'::text, 'problem_report'::text, 'emergency'::text, 'formal_change_request'::text, 'arrival_confirmation'::text, 'departure_confirmation'::text, 'other'::text])),
    CONSTRAINT guest_ai_turns_internal_question_check CHECK (((internal_question IS NULL) OR ((length(internal_question) >= 1) AND (length(internal_question) <= 1000)))),
    CONSTRAINT guest_ai_turns_model_id_check CHECK (((model_id IS NULL) OR (model_id ~ '^[a-z0-9][a-z0-9./_-]{0,63}$'::text))),
    CONSTRAINT guest_ai_turns_outcome_code_check CHECK (((outcome_code IS NULL) OR (outcome_code ~ '^[a-z][a-z0-9_]{0,63}$'::text))),
    CONSTRAINT guest_ai_turns_outcome_kind_check CHECK (((outcome_kind IS NULL) OR (outcome_kind = ANY (ARRAY['reply'::text, 'silence'::text, 'human_action'::text, 'paused'::text, 'urgent_internal_alert'::text, 'refused'::text, 'technical_error'::text, 'blocked'::text])))),
    CONSTRAINT guest_ai_turns_state_check CHECK ((state = ANY (ARRAY['generating'::text, 'available'::text, 'no_suggestion'::text, 'generation_failed'::text, 'superseded'::text]))),
    CONSTRAINT guest_ai_turns_strategy_check CHECK (((strategy IS NULL) OR (strategy = ANY (ARRAY['answer'::text, 'clarify'::text, 'guide'::text, 'suggest_alternatives'::text, 'handoff'::text, 'answer_and_handoff'::text, 'silence'::text])))),
    CONSTRAINT guest_ai_turns_suggested_text_check CHECK (((suggested_text IS NULL) OR ((length(suggested_text) >= 1) AND (length(suggested_text) <= 4000)))),
    CONSTRAINT guest_ai_turns_surface_check CHECK ((surface = ANY (ARRAY['guide_chat'::text, 'whatsapp'::text, 'airbnb'::text]))),
    CONSTRAINT guest_ai_turns_text_when_available CHECK (((state <> 'available'::text) OR (suggested_text IS NOT NULL))),
    CONSTRAINT guest_ai_turns_warnings_check CHECK ((warnings <@ ARRAY['unknown_facts'::text, 'source_conflicts'::text, 'credential_request_denied'::text, 'unauthorized_commitment'::text, 'handoff_recommended'::text, 'emergency'::text, 'sender_identity_unresolved'::text, 'human_in_command'::text, 'reservation_not_linked'::text, 'dossier_unavailable'::text, 'history_unavailable'::text, 'formal_change_request'::text]))
);


--
-- Name: guest_ai_turn_summary(public.guest_ai_turns); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_turn_summary(r public.guest_ai_turns) RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  select jsonb_build_object(
    'suggestion_id', r.id, 'state', r.state, 'conversation_id', r.conversation_id, 'property_id', r.property_id,
    'tenant_id', r.tenant_id, 'surface', r.surface, 'trigger_message_id', r.trigger_message_id,
    'text', r.suggested_text, 'generation_attempts', r.generation_attempts);
$$;


--
-- Name: guest_ai_upsert_titular_profile(uuid, text, text[], text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guest_ai_upsert_titular_profile(p_tenant_id uuid, p_ota_account_id text, p_phones text[], p_guest_name text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
declare
  v_ota text := nullif(lower(btrim(coalesce(p_ota_account_id, ''))), '');
  v_phones text[];
  v_res jsonb;
  v_id uuid;
  v_created boolean := false;
  v_name text := nullif(btrim(coalesce(p_guest_name, '')), '');
  p text;
begin
  if p_tenant_id is null then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  if v_ota is not null and v_ota !~ '^[a-z][a-z0-9_]{1,31}:[a-z0-9_-]{1,64}$' then
    v_ota := null;
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_phones
    from (select public.guest_ai_normalize_phone(ph) as x from unnest(coalesce(p_phones, '{}'::text[])) ph) s
   where x is not null;
  if v_ota is null and cardinality(v_phones) = 0 then
    return jsonb_build_object('result', 'skipped', 'reason', 'no_anchor');
  end if;
  perform pg_advisory_xact_lock(hashtext('guest_ai_titular'), hashtext(p_tenant_id::text));

  v_res := public.guest_ai_resolve_guest_profile(p_tenant_id, v_ota, v_phones);
  if v_res ->> 'result' = 'found' then
    v_id := (v_res ->> 'canonical_id')::uuid;
    if v_res ->> 'via' = 'phone' and not exists (
      select 1 from public.guest_ai_guest_profiles g
       where g.canonical_id = v_id and public.guest_ai_guest_name_compatible(g.guest_name, v_name)) then
      v_id := null; -- telefone de outra pessoa (nome incompatível): não reaproveita o perfil
    end if;
  elsif v_res ->> 'result' = 'conflict' and v_ota is null then
    return jsonb_build_object('result', 'skipped', 'reason', 'conflict');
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
    perform public.guest_ai_link_guest_identity(p_tenant_id, v_id, 'ota', v_ota, v_name);
  end if;
  foreach p in array v_phones loop
    perform public.guest_ai_link_guest_identity(p_tenant_id, v_id, 'phone', p, v_name);
  end loop;
  return jsonb_build_object('result', 'ok', 'canonical_id', v_id, 'created', v_created);
end
$_$;


--
-- Name: guide_live_ping(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guide_live_ping() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'realtime'
    AS $$
DECLARE
  rec jsonb;
  pid uuid;
  slug_v text;
BEGIN
  BEGIN
    rec := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
    IF TG_TABLE_NAME = 'property_chat_messages' THEN
      SELECT c.property_id INTO pid FROM public.property_chat_conversations c
       WHERE c.id = NULLIF(rec->>'conversation_id', '')::uuid;
    ELSIF TG_TABLE_NAME = 'properties' THEN
      pid := NULLIF(rec->>'id', '')::uuid;
    ELSE
      pid := NULLIF(rec->>'property_id', '')::uuid;
    END IF;
    IF pid IS NULL THEN RETURN NULL; END IF;
    SELECT p.slug INTO slug_v FROM public.properties p WHERE p.id = pid;
    IF slug_v IS NULL OR slug_v = '' THEN RETURN NULL; END IF;
    PERFORM realtime.send(
      jsonb_build_object('k', TG_ARGV[0]),
      'ping',
      'guide:' || slug_v,
      false
    );
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NULL;
END $$;


--
-- Name: handle_new_user(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  insert into public.profiles (id, full_name, avatar_url)
  values (new.id, new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'avatar_url')
  on conflict (id) do nothing;
  insert into public.user_roles (user_id, role) values (new.id, 'host') on conflict do nothing;
  return new;
end; $$;


--
-- Name: has_active_subscription(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.has_active_subscription(user_uuid uuid, check_env text DEFAULT 'live'::text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select public._may_inspect_user(user_uuid) and exists (
    select 1 from public.subscriptions
    where user_id = user_uuid and environment = check_env
      and ((status in ('active','trialing') and (current_period_end is null or current_period_end > now()))
        or (status = 'canceled' and current_period_end > now()))
  );
$$;


--
-- Name: has_member_permission(uuid, uuid, public.member_permission); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.has_member_permission(_user_id uuid, _owner_id uuid, _permission public.member_permission) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: has_role(uuid, public.app_role); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select case
    when auth.uid() is null then exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
    when _user_id = auth.uid()
      or exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin'::public.app_role)
      then exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
    else false
  end
$$;


--
-- Name: internal_set_checkin_credentials_release(uuid, uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.internal_set_checkin_credentials_release(_arrival_status_id uuid, _actor uuid, _release boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF _actor IS NULL OR _release IS NULL THEN RAISE EXCEPTION 'internal_actor_required' USING ERRCODE = '22004'; END IF;
  PERFORM set_config('conciergeia.internal_actor', _actor::text, true);
  UPDATE public.guest_arrival_status
     SET credentials_released_at = CASE WHEN _release THEN now() ELSE NULL END,
         credentials_released_by = CASE WHEN _release THEN _actor ELSE NULL END
   WHERE id = _arrival_status_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'arrival_status_not_found' USING ERRCODE = 'P0002'; END IF;
  PERFORM set_config('conciergeia.internal_actor', '', true);
END;
$$;


--
-- Name: internal_set_late_checkout(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.internal_set_late_checkout(_arrival_status_id uuid, _actor uuid, _time text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'internal_actor_required' USING ERRCODE = '22004'; END IF;
  PERFORM set_config('conciergeia.internal_actor', _actor::text, true);
  UPDATE public.guest_arrival_status SET late_checkout_time = _time WHERE id = _arrival_status_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'arrival_status_not_found' USING ERRCODE = 'P0002'; END IF;
  PERFORM set_config('conciergeia.internal_actor', '', true);
END;
$$;


--
-- Name: is_account_member(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_account_member(_user_id uuid, _owner_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT (public._may_inspect_user(_user_id) OR auth.uid() = _owner_id) AND EXISTS (
    SELECT 1 FROM public.account_members
    WHERE member_user_id = _user_id AND owner_id = _owner_id AND status = 'active'
  );
$$;


--
-- Name: kick_billing_snapshot(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.kick_billing_snapshot() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  perform net.http_post(
    url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/billing-snapshot',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb
  );
exception when others then
  null;
end;
$$;


--
-- Name: kick_billing_sync(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.kick_billing_sync() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if current_setting('billing.kicked', true) = '1' then
    return;
  end if;
  perform set_config('billing.kicked', '1', true);
  begin
    perform net.http_post(
      url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/billing-sync',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
      ),
      body := '{}'::jsonb
    );
  exception when others then
    -- Nunca derruba a transação do usuário; o cron de reserva processa a fila.
    null;
  end;
end;
$$;


--
-- Name: kick_card_check(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.kick_card_check() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  perform net.http_post(
    url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/card-check',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb
  );
exception when others then
  null;
end;
$$;


--
-- Name: log_reservation_event(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.log_reservation_event() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  actor uuid := auth.uid();
  old_done timestamptz;
  old_conc timestamptz;
  old_status text;
  old_time text;
  old_date text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    old_done := OLD.done_at;
    old_conc := OLD.concluded_at;
    old_status := OLD.status;
    old_time := OLD.arrival_time_override::text;
    old_date := OLD.arrival_date_override::text;
  END IF;

  IF NEW.kind = 'checkin' THEN
    IF NEW.done_at IS NOT NULL AND old_done IS NULL AND NEW.status IS DISTINCT FROM 'no_show' THEN
      INSERT INTO reservation_events (property_id, log_id, reservation_id, kind, actor_id)
      VALUES (NEW.property_id, NEW.log_id, NEW.reservation_id, 'checkin', actor);
    END IF;
    IF NEW.status = 'no_show' AND old_status IS DISTINCT FROM 'no_show' THEN
      INSERT INTO reservation_events (property_id, log_id, reservation_id, kind, actor_id)
      VALUES (NEW.property_id, NEW.log_id, NEW.reservation_id, 'no_show', actor);
    END IF;
  END IF;

  IF NEW.kind = 'checkout' THEN
    IF NEW.done_at IS NOT NULL AND old_done IS NULL THEN
      INSERT INTO reservation_events (property_id, log_id, reservation_id, kind, actor_id)
      VALUES (NEW.property_id, NEW.log_id, NEW.reservation_id, 'checkout', actor);
    END IF;
    IF NEW.concluded_at IS NOT NULL AND old_conc IS NULL THEN
      INSERT INTO reservation_events (property_id, log_id, reservation_id, kind, actor_id, detail)
      VALUES (
        NEW.property_id, NEW.log_id, NEW.reservation_id, 'concluded',
        COALESCE(NEW.cleaning_done_by, actor),
        jsonb_build_object('cleaning_type', NEW.cleaning_type, 'price_cents', NEW.cleaning_price_cents)
      );
    END IF;
  END IF;

  IF NEW.arrival_time_override::text IS DISTINCT FROM old_time
     AND (TG_OP = 'UPDATE' OR NEW.arrival_time_override IS NOT NULL) THEN
    INSERT INTO reservation_events (property_id, log_id, reservation_id, kind, actor_id, detail)
    VALUES (
      NEW.property_id, NEW.log_id, NEW.reservation_id, 'previsao_hora', actor,
      jsonb_build_object('side', NEW.kind, 'from', old_time, 'to', NEW.arrival_time_override::text)
    );
  END IF;

  IF NEW.arrival_date_override::text IS DISTINCT FROM old_date
     AND (TG_OP = 'UPDATE' OR NEW.arrival_date_override IS NOT NULL) THEN
    INSERT INTO reservation_events (property_id, log_id, reservation_id, kind, actor_id, detail)
    VALUES (
      NEW.property_id, NEW.log_id, NEW.reservation_id, 'previsao_data', actor,
      jsonb_build_object('side', NEW.kind, 'from', old_date, 'to', NEW.arrival_date_override::text)
    );
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: log_stay_authorization_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.log_stay_authorization_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_internal_actor uuid := nullif(current_setting('conciergeia.internal_actor', true), '')::uuid;
  v_actor uuid := coalesce(auth.uid(), v_internal_actor);
  v_base jsonb := jsonb_build_object(
    'property_id', NEW.property_id, 'reservation_id', NEW.reservation_id, 'log_id', NEW.log_id,
    'kind', NEW.kind, 'internal', (auth.uid() IS NULL AND v_internal_actor IS NOT NULL));
BEGIN
  IF NEW.credentials_released_at IS DISTINCT FROM OLD.credentials_released_at THEN
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, metadata)
    VALUES (v_actor,
            CASE WHEN NEW.credentials_released_at IS NULL THEN 'guest_arrival_status.credentials.revoke'
                 ELSE 'guest_arrival_status.credentials.release' END,
            'guest_arrival_status', NEW.id::text,
            v_base || jsonb_build_object('released_at', NEW.credentials_released_at,
                                         'previous_released_at', OLD.credentials_released_at,
                                         'previous_released_by', OLD.credentials_released_by));
  END IF;
  IF NEW.late_checkout_time IS DISTINCT FROM OLD.late_checkout_time THEN
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, metadata)
    VALUES (v_actor,
            CASE WHEN NEW.late_checkout_time IS NULL THEN 'guest_arrival_status.late_checkout.revoke'
                 WHEN OLD.late_checkout_time IS NULL THEN 'guest_arrival_status.late_checkout.approve'
                 ELSE 'guest_arrival_status.late_checkout.change' END,
            'guest_arrival_status', NEW.id::text,
            v_base || jsonb_build_object('new_time', NEW.late_checkout_time,
                                         'previous_time', OLD.late_checkout_time,
                                         'approved_at', NEW.late_checkout_approved_at,
                                         'previous_approved_at', OLD.late_checkout_approved_at,
                                         'previous_approved_by', OLD.late_checkout_by));
  END IF;
  RETURN NULL;
END;
$$;


--
-- Name: log_table_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.log_table_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  acting_user uuid := auth.uid();
  acting_email text;
  entity text := TG_TABLE_NAME;
  entity_id_v text;
  action_v text;
  meta jsonb := '{}'::jsonb;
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

  IF TG_OP = 'INSERT' THEN
    action_v := entity || '.create';
    BEGIN entity_id_v := (to_jsonb(NEW)->>'id'); EXCEPTION WHEN OTHERS THEN entity_id_v := NULL; END;
    meta := jsonb_build_object('new', to_jsonb(NEW));
  ELSIF TG_OP = 'UPDATE' THEN
    action_v := entity || '.update';
    BEGIN entity_id_v := (to_jsonb(NEW)->>'id'); EXCEPTION WHEN OTHERS THEN entity_id_v := NULL; END;
    meta := jsonb_build_object('changed_keys', (
      SELECT jsonb_agg(key) FROM jsonb_each(to_jsonb(NEW))
      WHERE to_jsonb(NEW)->key IS DISTINCT FROM to_jsonb(OLD)->key
    ));
  ELSIF TG_OP = 'DELETE' THEN
    action_v := entity || '.delete';
    BEGIN entity_id_v := (to_jsonb(OLD)->>'id'); EXCEPTION WHEN OTHERS THEN entity_id_v := NULL; END;
    meta := jsonb_build_object('old', to_jsonb(OLD));
  END IF;

  INSERT INTO public.audit_logs (user_id, user_email, action, entity_type, entity_id, metadata)
  VALUES (acting_user, acting_email, action_v, entity, entity_id_v, meta);

  RETURN COALESCE(NEW, OLD);
END;
$$;


--
-- Name: match_ai_system_docs(public.vector, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.match_ai_system_docs(query_embedding public.vector, match_count integer DEFAULT 8) RETURNS TABLE(id uuid, doc_key text, kind text, title text, content text, source_path text, audience text[], similarity double precision)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select d.id, d.doc_key, d.kind, d.title, d.content, d.source_path, d.audience,
         1 - (d.embedding::halfvec(3072) <=> query_embedding::halfvec(3072)) as similarity
  from public.ai_system_docs d
  where d.embedding is not null
    and public.can_read_system_doc(d.audience)
  order by d.embedding::halfvec(3072) <=> query_embedding::halfvec(3072)
  limit match_count;
$$;


--
-- Name: member_can_see_property(uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.member_can_see_property(_user_id uuid, _owner_id uuid, _property_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT (public._may_inspect_user(_user_id) OR _owner_id = auth.uid())
    AND public.is_account_member(_user_id, _owner_id)
    AND (
      EXISTS (SELECT 1 FROM public.account_members am
        WHERE am.member_user_id = _user_id AND am.owner_id = _owner_id
          AND am.status = 'active' AND am.all_properties IS TRUE)
      OR EXISTS (SELECT 1 FROM public.property_assignments pa
        WHERE pa.user_id = _user_id AND pa.property_id = _property_id
          AND COALESCE(pa.status, 'active') = 'active')
    );
$$;


--
-- Name: member_sees_all_properties(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.member_sees_all_properties(_user_id uuid, _owner_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT (public._may_inspect_user(_user_id) OR auth.uid() = _owner_id) AND (_user_id = _owner_id OR EXISTS (
    SELECT 1 FROM public.account_members am
    WHERE am.member_user_id = _user_id AND am.owner_id = _owner_id
      AND am.status = 'active' AND am.all_properties IS TRUE));
$$;


--
-- Name: merge_duplicate_stay(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.merge_duplicate_stay(_keep uuid, _dup uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE d record; k record;
BEGIN
  FOR d IN SELECT * FROM guest_arrival_status WHERE reservation_id = _dup LOOP
    SELECT * INTO k FROM guest_arrival_status WHERE reservation_id = _keep AND kind = d.kind LIMIT 1;
    IF k.id IS NULL THEN
      UPDATE guest_arrival_status SET reservation_id = _keep WHERE id = d.id;
    ELSE
      UPDATE guest_arrival_status SET
        status = CASE WHEN k.status = 'pending' AND d.status <> 'pending' THEN d.status ELSE k.status END,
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
  UPDATE property_reservations SET status = 'cancelled_duplicate' WHERE id = _dup;
END $$;


--
-- Name: place_photo_known(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.place_photo_known(_name text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH n AS (SELECT _name AS a, replace(_name, '/', '%2F') AS b)
  SELECT length(_name) BETWEEN 10 AND 2000 AND (
    EXISTS (SELECT 1 FROM public.property_recommendations, n WHERE position(n.a in image_url) > 0 OR position(n.b in image_url) > 0)
    OR EXISTS (SELECT 1 FROM public.sigma_city_recommendations, n WHERE position(n.a in image_url) > 0 OR position(n.b in image_url) > 0)
    OR EXISTS (SELECT 1 FROM public.city_references, n WHERE position(n.a in image_url) > 0 OR position(n.b in image_url) > 0)
    OR EXISTS (SELECT 1 FROM public.properties, n WHERE
               position(n.a in coalesce(hero_image_url,'')) > 0 OR position(n.b in coalesce(hero_image_url,'')) > 0
               OR position(n.a in coalesce(gallery_images::text,'')) > 0 OR position(n.b in coalesce(gallery_images::text,'')) > 0
               OR position(n.a in coalesce(theme_images::text,'')) > 0 OR position(n.b in coalesce(theme_images::text,'')) > 0)
    OR EXISTS (SELECT 1 FROM public.city_daily_news, n WHERE position(n.a in coalesce(items::text,'')) > 0 OR position(n.b in coalesce(items::text,'')) > 0)
  )
$$;


--
-- Name: property_is_published(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.property_is_published(_property_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.properties p
    WHERE p.id = _property_id AND p.published = true
  );
$$;


--
-- Name: property_playbook_entries_touch(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.property_playbook_entries_touch() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  new.updated_at = now();
  return new;
end;
$$;


--
-- Name: public_rate_hit(text, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.public_rate_hit(p_key text, p_max integer, p_window_seconds integer) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
    delete from public.public_rate_hits where window_start < now() - interval '1 day';
  end if;

  return v_count <= p_max;
end;
$$;


--
-- Name: record_property_slug_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.record_property_slug_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.slug IS DISTINCT FROM OLD.slug AND OLD.slug IS NOT NULL THEN
    DELETE FROM public.property_slug_history WHERE old_slug = NEW.slug;
    INSERT INTO public.property_slug_history (property_id, old_slug)
    VALUES (NEW.id, OLD.slug)
    ON CONFLICT (old_slug) DO UPDATE SET property_id = EXCLUDED.property_id, created_at = now();
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: permission_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permission_assignments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    user_id uuid NOT NULL,
    permission_node_id uuid NOT NULL,
    access_level public.permission_access_level DEFAULT 'NONE'::public.permission_access_level NOT NULL,
    scope_type public.permission_scope_type DEFAULT 'TENANT'::public.permission_scope_type NOT NULL,
    scope_id uuid,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: replace_permission_assignment(uuid, uuid, uuid, public.permission_access_level, public.permission_scope_type, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.replace_permission_assignment(_tenant_id uuid, _user_id uuid, _permission_node_id uuid, _access_level public.permission_access_level, _scope_type public.permission_scope_type, _scope_id uuid DEFAULT NULL::uuid, _created_by uuid DEFAULT NULL::uuid) RETURNS public.permission_assignments
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  _result public.permission_assignments;
  _lock_key bigint;
BEGIN
  _lock_key := hashtextextended(
    concat_ws(':', _tenant_id::text, _user_id::text, _permission_node_id::text, _scope_type::text, coalesce(_scope_id::text, 'NULL')),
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
$$;


--
-- Name: search_ai_system_docs_text(text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.search_ai_system_docs_text(_query text, match_count integer DEFAULT 8) RETURNS TABLE(id uuid, doc_key text, kind text, title text, content text, source_path text, audience text[], rank real)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select d.id, d.doc_key, d.kind, d.title, d.content, d.source_path, d.audience,
         ts_rank(d.tsv, websearch_to_tsquery('portuguese', _query)) as rank
  from public.ai_system_docs d
  where d.tsv @@ websearch_to_tsquery('portuguese', _query)
    and public.can_read_system_doc(d.audience)
  order by rank desc
  limit match_count;
$$;


--
-- Name: set_permission_migration_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_permission_migration_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


--
-- Name: sync_nearby_recommendations(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_nearby_recommendations() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
  IF scope_val <> 'nearby' THEN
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
    IF TG_OP = 'DELETE' THEN
      DELETE FROM public.property_recommendations
       WHERE property_id = peer_id
         AND scope = 'nearby'
         AND (
           (OLD.place_id IS NOT NULL AND place_id IS NOT DISTINCT FROM OLD.place_id)
           OR (OLD.place_id IS NULL AND place_id IS NULL AND name = OLD.name)
         );

    ELSIF TG_OP = 'INSERT' THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.property_recommendations
         WHERE property_id = peer_id AND scope = 'nearby'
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

    ELSIF TG_OP = 'UPDATE' THEN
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
       WHERE property_id = peer_id AND scope = 'nearby'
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
$$;


--
-- Name: sync_stakeholder_member_scope(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_stakeholder_member_scope(_owner_id uuid, _user_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
  SELECT _owner_id, a.property_id, _user_id, 'active' FROM (
    SELECT pp.property_id FROM public.property_providers pp
      JOIN public.service_providers sp ON sp.id = pp.provider_id
      WHERE sp.account_owner_id = _owner_id AND sp.member_user_id = _user_id
    UNION
    SELECT p.id FROM public.properties p
      JOIN public.property_owners po ON po.id = p.owner_contact_id
      WHERE p.owner_id = _owner_id AND lower(po.email) = _email
  ) a
  ON CONFLICT (tenant_id, property_id, user_id) DO UPDATE SET status = 'active';
END $$;


--
-- Name: task_completion_visible(uuid, uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.task_completion_visible(_user_id uuid, _task_id uuid, _log_id uuid, _reservation_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
$$;


--
-- Name: task_link_visible(uuid, uuid, uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.task_link_visible(_user_id uuid, _property_id uuid, _owner_contact_id uuid, _log_id uuid, _reservation_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
$$;


--
-- Name: touch_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.touch_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin new.updated_at = now(); return new; end; $$;


--
-- Name: trg_billing_sync_listing(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trg_billing_sync_listing() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.enqueue_billing_sync((select p.owner_id from public.properties p where p.id = old.property_id));
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.enqueue_billing_sync((select p.owner_id from public.properties p where p.id = new.property_id));
  end if;
  return null;
end;
$$;


--
-- Name: trg_billing_sync_property(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trg_billing_sync_property() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.enqueue_billing_sync(old.owner_id);
  end if;
  if tg_op = 'UPDATE' and new.owner_id is distinct from old.owner_id then
    perform public.enqueue_billing_sync(new.owner_id);
  end if;
  return null;
end;
$$;


--
-- Name: trg_billing_sync_twin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trg_billing_sync_twin() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.enqueue_billing_sync(old.owner_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id) then
    perform public.enqueue_billing_sync(new.owner_id);
  end if;
  return null;
end;
$$;


--
-- Name: trg_stakeholder_scope_links(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trg_stakeholder_scope_links() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE r record; _owner uuid;
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN COALESCE(NEW, OLD); END IF;
  r := COALESCE(NEW, OLD);
  IF TG_TABLE_NAME = 'properties' THEN
    _owner := (to_jsonb(r)->>'owner_id')::uuid;
  ELSE
    _owner := (to_jsonb(r)->>'account_owner_id')::uuid;
  END IF;
  FOR r IN SELECT member_user_id FROM public.account_members WHERE owner_id = _owner AND status = 'active' LOOP
    PERFORM public.sync_stakeholder_member_scope(_owner, r.member_user_id);
  END LOOP;
  RETURN COALESCE(NEW, OLD);
END $$;


--
-- Name: trg_stakeholder_scope_member(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trg_stakeholder_scope_member() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  IF NEW.status = 'active' THEN PERFORM public.sync_stakeholder_member_scope(NEW.owner_id, NEW.member_user_id); END IF;
  RETURN NEW;
END $$;


--
-- Name: unify_ical_channex_stay(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.unify_ical_channex_stay() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE r record;
BEGIN
  IF lower(coalesce(NEW.status,'')) LIKE '%cancel%' OR lower(coalesce(NEW.status,'')) LIKE '%block%' THEN
    RETURN NEW;
  END IF;
  IF NEW.source = 'channex' THEN
    FOR r IN SELECT id FROM property_reservations
      WHERE property_id = NEW.property_id AND source = 'airbnb'
        AND checkin_date = NEW.checkin_date AND checkout_date = NEW.checkout_date
        AND lower(coalesce(status,'')) NOT LIKE '%cancel%' AND lower(coalesce(status,'')) NOT LIKE '%block%'
    LOOP
      PERFORM merge_duplicate_stay(NEW.id, r.id);
    END LOOP;
  ELSIF NEW.source = 'airbnb' THEN
    SELECT id INTO r FROM property_reservations
      WHERE property_id = NEW.property_id AND source = 'channex'
        AND checkin_date = NEW.checkin_date AND checkout_date = NEW.checkout_date
        AND lower(coalesce(status,'')) NOT LIKE '%cancel%'
      ORDER BY created_at DESC LIMIT 1;
    IF r.id IS NOT NULL THEN
      PERFORM merge_duplicate_stay(r.id, NEW.id);
    END IF;
  END IF;
  RETURN NEW;
END $$;


--
-- Name: update_conversation_last_message(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_conversation_last_message() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  UPDATE public.property_chat_conversations
    SET last_message_at = COALESCE(NEW.created_at, now())
    WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;


--
-- Name: update_updated_at_column(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_updated_at_column() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;


--
-- Name: user_can_access_property(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.user_can_access_property(_user_id uuid, _property_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.properties p
    WHERE p.id = _property_id
      AND (
        p.owner_id = _user_id
        OR public.member_can_see_property(_user_id, p.owner_id, p.id)
      )
  );
$$;


--
-- Name: user_is_group_member(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.user_is_group_member(_user_id uuid, _group_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.city_reference_group_members m
    JOIN public.properties p ON p.id = m.property_id
    WHERE m.group_id = _group_id AND p.owner_id = _user_id
  );
$$;


--
-- Name: user_owns_property_in_city(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.user_owns_property_in_city(_user_id uuid, _city_key text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$
  SELECT public._may_inspect_user(_user_id) AND EXISTS (
    SELECT 1 FROM public.properties p
    WHERE p.owner_id = _user_id
      AND lower(regexp_replace(coalesce(p.city, ''), '\s+', '-', 'g')) = _city_key
  );
$$;


--
-- Name: validate_profile_birth_date(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validate_profile_birth_date() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.birth_date IS NOT NULL AND NEW.birth_date > CURRENT_DATE THEN
    RAISE EXCEPTION 'Data de nascimento não pode ser no futuro' USING ERRCODE = '22007';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: send(jsonb, text, text, boolean); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.send(payload jsonb, event text, topic text, private boolean DEFAULT true) RETURNS void
    LANGUAGE sql
    AS $$ select $$;


--
-- Name: topic(); Type: FUNCTION; Schema: realtime; Owner: -
--

CREATE FUNCTION realtime.topic() RETURNS text
    LANGUAGE sql STABLE
    AS $$ select current_setting('realtime.topic', true) $$;


--
-- Name: extension(text); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.extension(name text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$ select reverse(split_part(reverse(name), '.', 1)) $$;


--
-- Name: filename(text); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.filename(name text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$ select (string_to_array(name, '/'))[array_length(string_to_array(name,'/'),1)] $$;


--
-- Name: foldername(text); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.foldername(name text) RETURNS text[]
    LANGUAGE sql IMMUTABLE
    AS $$ select (string_to_array(name, '/'))[1:greatest(array_length(string_to_array(name,'/'),1)-1,0)] $$;


--
-- Name: create_secret(text, text, text); Type: FUNCTION; Schema: vault; Owner: -
--

CREATE FUNCTION vault.create_secret(new_secret text, new_name text DEFAULT NULL::text, new_description text DEFAULT ''::text) RETURNS uuid
    LANGUAGE sql
    AS $$ insert into vault.secrets(name, secret, description) values (new_name, new_secret, new_description) returning id $$;


--
-- Name: update_secret(uuid, text, text, text); Type: FUNCTION; Schema: vault; Owner: -
--

CREATE FUNCTION vault.update_secret(secret_id uuid, new_secret text DEFAULT NULL::text, new_name text DEFAULT NULL::text, new_description text DEFAULT NULL::text) RETURNS void
    LANGUAGE sql
    AS $$ select $$;


--
-- Name: users; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text,
    phone text,
    raw_user_meta_data jsonb,
    raw_app_meta_data jsonb,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone,
    last_sign_in_at timestamp with time zone,
    email_confirmed_at timestamp with time zone,
    banned_until timestamp with time zone,
    deleted_at timestamp with time zone,
    is_anonymous boolean DEFAULT false,
    is_sso_user boolean DEFAULT false,
    confirmed_at timestamp with time zone
);


--
-- Name: job; Type: TABLE; Schema: cron; Owner: -
--

CREATE TABLE cron.job (
    jobid bigint NOT NULL,
    schedule text,
    command text,
    nodename text,
    nodeport integer,
    database text,
    username text,
    active boolean DEFAULT true,
    jobname text
);


--
-- Name: job_jobid_seq; Type: SEQUENCE; Schema: cron; Owner: -
--

CREATE SEQUENCE cron.job_jobid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: job_jobid_seq; Type: SEQUENCE OWNED BY; Schema: cron; Owner: -
--

ALTER SEQUENCE cron.job_jobid_seq OWNED BY cron.job.jobid;


--
-- Name: job_run_details; Type: TABLE; Schema: cron; Owner: -
--

CREATE TABLE cron.job_run_details (
    jobid bigint,
    runid bigint NOT NULL,
    job_pid integer,
    database text,
    username text,
    command text,
    status text,
    return_message text,
    start_time timestamp with time zone,
    end_time timestamp with time zone
);


--
-- Name: job_run_details_runid_seq; Type: SEQUENCE; Schema: cron; Owner: -
--

CREATE SEQUENCE cron.job_run_details_runid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: job_run_details_runid_seq; Type: SEQUENCE OWNED BY; Schema: cron; Owner: -
--

ALTER SEQUENCE cron.job_run_details_runid_seq OWNED BY cron.job_run_details.runid;


--
-- Name: _http_response; Type: TABLE; Schema: net; Owner: -
--

CREATE TABLE net._http_response (
    id bigint,
    status_code integer,
    content text,
    created timestamp with time zone DEFAULT now()
);


--
-- Name: account_card_checks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_card_checks (
    user_id uuid NOT NULL,
    environment text DEFAULT 'live'::text NOT NULL,
    stripe_customer_id text,
    status text DEFAULT 'missing'::text NOT NULL,
    checked_at timestamp with time zone,
    failure_message text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT account_card_checks_status_check CHECK ((status = ANY (ARRAY['ok'::text, 'failed'::text, 'missing'::text])))
);


--
-- Name: account_companies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_companies (
    owner_id uuid NOT NULL,
    is_company boolean,
    answered_at timestamp with time zone,
    cnpj text,
    situation text,
    legal_name text,
    trade_name text,
    email text,
    phone text,
    phone_country text DEFAULT 'BR'::text,
    cep text,
    street text,
    number text,
    neighborhood text,
    city text,
    state text,
    ibge_city_code text,
    cnae_code text,
    cnae_description text,
    simples text,
    tax_regime text,
    municipal_registration text,
    locked_fields text[] DEFAULT '{}'::text[] NOT NULL,
    receita_checked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT account_companies_cnpj_digits CHECK (((cnpj IS NULL) OR (cnpj ~ '^[0-9]{14}$'::text)))
);


--
-- Name: account_member_invites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_member_invites (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    email text NOT NULL,
    role public.account_member_role DEFAULT 'agent'::public.account_member_role NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    invited_by uuid,
    accepted_user_id uuid,
    accepted_at timestamp with time zone,
    expires_at timestamp with time zone DEFAULT (now() + '14 days'::interval) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT account_member_invites_role_not_owner CHECK ((role <> 'owner'::public.account_member_role))
);


--
-- Name: account_member_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_member_permissions (
    owner_id uuid NOT NULL,
    member_user_id uuid NOT NULL,
    permission public.member_permission NOT NULL,
    granted boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid
);


--
-- Name: account_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_members (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    member_user_id uuid NOT NULL,
    role public.account_member_role DEFAULT 'agent'::public.account_member_role NOT NULL,
    status public.account_member_status DEFAULT 'active'::public.account_member_status NOT NULL,
    invited_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    all_properties boolean DEFAULT true NOT NULL,
    CONSTRAINT account_members_owner_role_only_for_owner CHECK (((role <> 'owner'::public.account_member_role) OR (member_user_id = owner_id)))
);

ALTER TABLE ONLY public.account_members REPLICA IDENTITY FULL;


--
-- Name: admin_invites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admin_invites (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    invited_by uuid,
    status text DEFAULT 'pending'::text NOT NULL,
    accepted_user_id uuid,
    accepted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: ai_alerts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_alerts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid,
    property_id uuid,
    kind text NOT NULL,
    severity text DEFAULT 'info'::text NOT NULL,
    title text NOT NULL,
    detail text,
    metric_value numeric,
    baseline_value numeric,
    status text DEFAULT 'open'::text NOT NULL,
    acknowledged_by uuid,
    acknowledged_at timestamp with time zone,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: ai_cost_ledger; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_cost_ledger (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    seq bigint NOT NULL,
    event text NOT NULL,
    attempt_id uuid NOT NULL,
    ai_call_id uuid NOT NULL,
    attempt_no smallint NOT NULL,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    budget_at timestamp with time zone NOT NULL,
    tenant_id uuid,
    property_id uuid,
    reservation_id uuid,
    conversation_id uuid,
    turn_id uuid,
    message_id uuid,
    scope text NOT NULL,
    missing_ids text[] DEFAULT '{}'::text[] NOT NULL,
    unattributed_reason text,
    origin text NOT NULL,
    budget_domain text NOT NULL,
    route text NOT NULL,
    upstream_provider text,
    model_id text NOT NULL,
    wire text NOT NULL,
    price_modality text,
    input_tokens bigint,
    output_tokens bigint,
    reasoning_tokens bigint,
    cached_input_tokens bigint,
    other_units jsonb,
    usage_source text,
    price_input numeric,
    price_output numeric,
    price_cache_read numeric,
    price_keys jsonb,
    catalog_version text,
    reserved_cost_usd numeric,
    calculated_cost_usd numeric,
    cost_basis text,
    provider_cost_usd numeric,
    provider_cost_source text,
    outcome text,
    error_code text,
    http_status integer,
    provider_request_id text,
    latency_ms integer,
    trace_id text,
    adjustment_kind text,
    reason text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    recorded_by name DEFAULT CURRENT_USER NOT NULL,
    CONSTRAINT ai_cost_ledger_adjustment_check CHECK ((((event = 'adjustment'::text) = (adjustment_kind IS NOT NULL)) AND ((adjustment_kind IS NULL) OR (adjustment_kind = ANY (ARRAY['correction'::text, 'reversal'::text, 'provider_reconciliation'::text]))) AND ((event <> 'adjustment'::text) OR ((length(reason) >= 3) AND (length(reason) <= 500))))),
    CONSTRAINT ai_cost_ledger_attempt_no_check CHECK (((attempt_no >= 1) AND (attempt_no <= 100))),
    CONSTRAINT ai_cost_ledger_basis_check CHECK ((((event = 'attempt_settled'::text) = (cost_basis IS NOT NULL)) AND ((cost_basis IS NULL) OR (cost_basis = ANY (ARRAY['provider_usage'::text, 'estimated_usage'::text, 'worst_case_reserved'::text, 'no_consumption'::text, 'not_priced'::text, 'unknown'::text]))) AND ((cost_basis IS NULL) OR ((cost_basis = ANY (ARRAY['not_priced'::text, 'unknown'::text])) = (calculated_cost_usd IS NULL))))),
    CONSTRAINT ai_cost_ledger_cost_place_check CHECK (((event = ANY (ARRAY['attempt_settled'::text, 'adjustment'::text])) OR ((calculated_cost_usd IS NULL) AND (provider_cost_usd IS NULL)))),
    CONSTRAINT ai_cost_ledger_cost_sign_check CHECK (((event = 'adjustment'::text) OR (calculated_cost_usd IS NULL) OR (calculated_cost_usd >= (0)::numeric))),
    CONSTRAINT ai_cost_ledger_domain_check CHECK (((budget_domain = public.ai_cost_origin_domain(origin)) OR ((origin = 'panel.assistant'::text) AND (budget_domain = 'none'::text)))),
    CONSTRAINT ai_cost_ledger_error_code_check CHECK (((error_code IS NULL) OR (error_code ~ '^[a-z][a-z0-9_]{0,63}$'::text))),
    CONSTRAINT ai_cost_ledger_event_check CHECK ((event = ANY (ARRAY['attempt_open'::text, 'attempt_settled'::text, 'adjustment'::text, 'blocked'::text]))),
    CONSTRAINT ai_cost_ledger_guest_ai_check CHECK (((budget_domain <> 'guest_ai'::text) OR ((tenant_id IS NOT NULL) AND ((event <> 'attempt_open'::text) OR (reserved_cost_usd IS NOT NULL))))),
    CONSTRAINT ai_cost_ledger_outcome_check CHECK ((((event = 'attempt_settled'::text) = (outcome IS NOT NULL)) AND ((outcome IS NULL) OR (outcome = ANY (ARRAY['ok'::text, 'error'::text, 'timeout'::text, 'aborted'::text]))))),
    CONSTRAINT ai_cost_ledger_platform_check CHECK (((scope = 'platform'::text) = (tenant_id IS NULL))),
    CONSTRAINT ai_cost_ledger_price_check CHECK (((COALESCE(price_input, (0)::numeric) >= (0)::numeric) AND (COALESCE(price_output, (0)::numeric) >= (0)::numeric) AND (COALESCE(price_cache_read, (0)::numeric) >= (0)::numeric))),
    CONSTRAINT ai_cost_ledger_provider_cost_check CHECK ((((provider_cost_usd IS NULL) = (provider_cost_source IS NULL)) AND ((provider_cost_usd IS NULL) OR (provider_cost_usd >= (0)::numeric)))),
    CONSTRAINT ai_cost_ledger_reserved_check CHECK (((reserved_cost_usd IS NULL) OR (reserved_cost_usd >= (0)::numeric))),
    CONSTRAINT ai_cost_ledger_route_check CHECK (((route ~ '^[a-z0-9][a-z0-9._:/-]{0,95}$'::text) AND (model_id ~ '^[a-z0-9][a-z0-9._:/-]{0,95}$'::text))),
    CONSTRAINT ai_cost_ledger_scope_check CHECK ((scope = ANY (ARRAY['turn'::text, 'message'::text, 'conversation'::text, 'reservation'::text, 'property'::text, 'tenant'::text, 'platform'::text]))),
    CONSTRAINT ai_cost_ledger_self_check CHECK (((event = ANY (ARRAY['attempt_open'::text, 'blocked'::text])) = (attempt_id = id))),
    CONSTRAINT ai_cost_ledger_tokens_check CHECK (((COALESCE(input_tokens, (0)::bigint) >= 0) AND (COALESCE(output_tokens, (0)::bigint) >= 0) AND (COALESCE(reasoning_tokens, (0)::bigint) >= 0) AND (COALESCE(cached_input_tokens, (0)::bigint) >= 0) AND (COALESCE(cached_input_tokens, (0)::bigint) <= COALESCE(input_tokens, (0)::bigint)))),
    CONSTRAINT ai_cost_ledger_trace_check CHECK (((trace_id IS NULL) OR (length(trace_id) <= 120))),
    CONSTRAINT ai_cost_ledger_unattributed_check CHECK (((tenant_id IS NOT NULL) OR (unattributed_reason ~ '^[a-z][a-z0-9_]{2,63}$'::text))),
    CONSTRAINT ai_cost_ledger_usage_source_check CHECK (((usage_source IS NULL) OR (usage_source = ANY (ARRAY['provider'::text, 'estimated'::text, 'none'::text])))),
    CONSTRAINT ai_cost_ledger_wire_check CHECK ((wire = ANY (ARRAY['chat'::text, 'responses'::text, 'embeddings'::text, 'audio_transcription'::text])))
);


--
-- Name: ai_cost_attempts; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.ai_cost_attempts WITH (security_invoker='true') AS
 SELECT o.id AS attempt_id,
    o.ai_call_id,
    o.attempt_no,
    o.occurred_at,
    o.budget_at,
    o.tenant_id,
    o.property_id,
    o.reservation_id,
    o.conversation_id,
    o.turn_id,
    o.message_id,
    o.scope,
    o.missing_ids,
    o.unattributed_reason,
    o.origin,
    o.budget_domain,
    o.route,
    o.upstream_provider,
    o.model_id,
    o.wire,
    o.price_modality,
    s.input_tokens,
    s.output_tokens,
    s.reasoning_tokens,
    s.cached_input_tokens,
    s.other_units,
    s.usage_source,
    o.price_input,
    o.price_output,
    o.price_cache_read,
    o.price_keys,
    o.catalog_version,
    o.reserved_cost_usd,
        CASE
            WHEN (s.id IS NULL) THEN 'unconfirmed'::text
            WHEN ((s.calculated_cost_usd IS NULL) AND (a.delta IS NULL)) THEN s.cost_basis
            ELSE 'settled'::text
        END AS cost_status,
    s.cost_basis,
        CASE
            WHEN ((s.id IS NULL) OR ((s.calculated_cost_usd IS NULL) AND (a.delta IS NULL))) THEN NULL::numeric
            ELSE (COALESCE(s.calculated_cost_usd, (0)::numeric) + COALESCE(a.delta, (0)::numeric))
        END AS calculated_cost_usd,
    COALESCE(a.provider_cost_usd, s.provider_cost_usd) AS provider_cost_usd,
    COALESCE(a.provider_cost_source, s.provider_cost_source) AS provider_cost_source,
    COALESCE(a.n, (0)::bigint) AS adjustments,
    s.outcome,
    s.error_code,
    s.http_status,
    s.provider_request_id,
    s.latency_ms,
    o.trace_id,
    s.occurred_at AS settled_at
   FROM ((public.ai_cost_ledger o
     LEFT JOIN public.ai_cost_ledger s ON (((s.attempt_id = o.id) AND (s.event = 'attempt_settled'::text))))
     LEFT JOIN LATERAL ( SELECT count(*) AS n,
            sum(j.calculated_cost_usd) AS delta,
            (array_agg(j.provider_cost_usd ORDER BY j.seq DESC) FILTER (WHERE (j.provider_cost_usd IS NOT NULL)))[1] AS provider_cost_usd,
            (array_agg(j.provider_cost_source ORDER BY j.seq DESC) FILTER (WHERE (j.provider_cost_usd IS NOT NULL)))[1] AS provider_cost_source
           FROM public.ai_cost_ledger j
          WHERE ((j.attempt_id = o.id) AND (j.event = 'adjustment'::text))) a ON (true))
  WHERE (o.event = 'attempt_open'::text);


--
-- Name: ai_cost_ledger_seq_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.ai_cost_ledger ALTER COLUMN seq ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.ai_cost_ledger_seq_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: ai_price_versions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_price_versions (
    version_key text NOT NULL,
    route text NOT NULL,
    upstream_provider text NOT NULL,
    model_id text NOT NULL,
    upstream_model_id text NOT NULL,
    modality text NOT NULL,
    rate_category text NOT NULL,
    unit text DEFAULT 'per_1m_tokens'::text NOT NULL,
    currency text DEFAULT 'USD'::text NOT NULL,
    price numeric NOT NULL,
    valid_from timestamp with time zone NOT NULL,
    valid_to timestamp with time zone,
    revision integer DEFAULT 1 NOT NULL,
    supersedes_key text,
    source_url text NOT NULL,
    source_checked_at timestamp with time zone NOT NULL,
    basis text DEFAULT 'upstream_list_price'::text NOT NULL,
    catalog_version text NOT NULL,
    origin text NOT NULL,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ai_price_versions_catalog_version_check CHECK ((catalog_version ~ '^\d{4}-\d{2}-\d{2}\.\d+$'::text)),
    CONSTRAINT ai_price_versions_category_check CHECK ((rate_category = ANY (ARRAY['input'::text, 'output'::text, 'cache_read'::text, 'cache_write'::text]))),
    CONSTRAINT ai_price_versions_key_check CHECK ((version_key = ((((((((((route || '|'::text) || model_id) || '|'::text) || modality) || '|'::text) || rate_category) || '|'::text) || to_char((valid_from AT TIME ZONE 'UTC'::text), 'YYYY-MM-DD"T"HH24:MI:SS"Z"'::text)) || '|r'::text) || (revision)::text))),
    CONSTRAINT ai_price_versions_note_check CHECK (((note IS NULL) OR ((length(note) >= 1) AND (length(note) <= 300)))),
    CONSTRAINT ai_price_versions_origin_check CHECK ((origin = ANY (ARRAY['seed'::text, 'sync'::text, 'manual'::text]))),
    CONSTRAINT ai_price_versions_price_check CHECK (((price > (0)::numeric) AND (price = round(price, 6)))),
    CONSTRAINT ai_price_versions_revision_check CHECK (((revision >= 1) AND (((revision = 1) AND (supersedes_key IS NULL)) OR ((revision > 1) AND (supersedes_key IS NOT NULL))))),
    CONSTRAINT ai_price_versions_slug_check CHECK (((route ~ '^[a-z0-9][a-z0-9._:/-]{0,95}$'::text) AND (upstream_provider ~ '^[a-z0-9][a-z0-9._:/-]{0,95}$'::text) AND (model_id ~ '^[a-z0-9][a-z0-9._:/-]{0,95}$'::text) AND (upstream_model_id ~ '^[a-z0-9][a-z0-9._:/-]{0,95}$'::text) AND (modality ~ '^[a-z0-9][a-z0-9._:/-]{0,95}$'::text))),
    CONSTRAINT ai_price_versions_source_check CHECK ((source_url ~ '^https://[a-z0-9.-]+/'::text)),
    CONSTRAINT ai_price_versions_unit_check CHECK (((unit = 'per_1m_tokens'::text) AND (currency = 'USD'::text) AND (basis = 'upstream_list_price'::text))),
    CONSTRAINT ai_price_versions_validity_check CHECK (((valid_to IS NULL) OR (valid_to > valid_from)))
);


--
-- Name: ai_system_docs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_system_docs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    doc_key text NOT NULL,
    kind text DEFAULT 'route'::text NOT NULL,
    title text NOT NULL,
    content text NOT NULL,
    source_path text,
    audience text[] DEFAULT '{}'::text[] NOT NULL,
    embedding public.vector,
    content_hash text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    tsv tsvector GENERATED ALWAYS AS (to_tsvector('portuguese'::regconfig, ((COALESCE(title, ''::text) || ' '::text) || COALESCE(content, ''::text)))) STORED
);


--
-- Name: ai_system_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_system_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid,
    organization_id uuid,
    user_id uuid,
    actor_type text DEFAULT 'SYSTEM'::text NOT NULL,
    actor_id text,
    actor_name text,
    actor_role text,
    permission_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    event_type text NOT NULL,
    event_category text NOT NULL,
    entity_type text,
    entity_id text,
    action text,
    description text,
    reason text,
    source text DEFAULT 'system'::text NOT NULL,
    channel text,
    ip_reference text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    severity text DEFAULT 'info'::text NOT NULL,
    conversation_id uuid,
    property_id uuid,
    correlation_id uuid,
    result text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: ai_usage_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_usage_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    task text NOT NULL,
    model text NOT NULL,
    tokens_in integer DEFAULT 0 NOT NULL,
    tokens_out integer DEFAULT 0 NOT NULL,
    cost_usd numeric(12,6) DEFAULT 0 NOT NULL,
    owner_id uuid,
    property_id uuid,
    conversation_id uuid,
    surface text
);


--
-- Name: airbnb_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.airbnb_accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    channex_channel_id text NOT NULL,
    title text,
    status text DEFAULT 'active'::text NOT NULL,
    connected_at timestamp with time zone DEFAULT now() NOT NULL,
    disconnected_at timestamp with time zone,
    CONSTRAINT airbnb_accounts_status_check CHECK ((status = ANY (ARRAY['active'::text, 'disconnected'::text])))
);


--
-- Name: airbnb_sender_credentials; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.airbnb_sender_credentials (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    channex_channel_id text NOT NULL,
    airbnb_user_id text,
    encrypted_access_token text NOT NULL,
    encrypted_refresh_token text,
    expires_at timestamp with time zone,
    status text DEFAULT 'active'::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT airbnb_sender_credentials_status_check CHECK ((status = ANY (ARRAY['active'::text, 'expired'::text, 'revoked'::text])))
);


--
-- Name: app_user_connections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_user_connections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    connector_id text NOT NULL,
    connection_key_ciphertext text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: assistant_budget_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.assistant_budget_settings (
    tenant_id uuid NOT NULL,
    daily_assistant_cost_limit_usd numeric DEFAULT 2.50 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT assistant_budget_limit_check CHECK (((daily_assistant_cost_limit_usd > (0)::numeric) AND (daily_assistant_cost_limit_usd <= (100)::numeric)))
);


--
-- Name: assistant_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.assistant_messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    thread_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role text NOT NULL,
    content text NOT NULL,
    meta jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT assistant_messages_role_check CHECK ((role = ANY (ARRAY['user'::text, 'assistant'::text])))
);


--
-- Name: assistant_threads; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.assistant_threads (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    title text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: assistant_turn_costs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.assistant_turn_costs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    user_id uuid NOT NULL,
    account_id uuid,
    unattributed_reason text,
    property_id uuid,
    thread_id uuid,
    model_id text,
    steps integer,
    input_tokens bigint DEFAULT 0 NOT NULL,
    output_tokens bigint DEFAULT 0 NOT NULL,
    latency_ms integer,
    calculated_cost_usd numeric,
    cost_basis text DEFAULT 'calculated'::text NOT NULL,
    budget_status text DEFAULT 'ok'::text NOT NULL,
    CONSTRAINT assistant_turn_costs_attr_check CHECK (((account_id IS NOT NULL) OR (unattributed_reason ~ '^[a-z][a-z0-9_]{2,63}$'::text))),
    CONSTRAINT assistant_turn_costs_basis_check CHECK ((cost_basis = ANY (ARRAY['calculated'::text, 'not_priced'::text, 'blocked'::text]))),
    CONSTRAINT assistant_turn_costs_status_check CHECK ((budget_status = ANY (ARRAY['ok'::text, 'elastic'::text, 'blocked'::text]))),
    CONSTRAINT assistant_turn_costs_tokens_check CHECK (((input_tokens >= 0) AND (output_tokens >= 0)))
);


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    user_email text,
    action text NOT NULL,
    entity_type text,
    entity_id text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    ip text,
    user_agent text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: billing_period_snapshots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.billing_period_snapshots (
    owner_id uuid NOT NULL,
    period_date date NOT NULL,
    active_listings integer NOT NULL,
    billed_units integer DEFAULT 0 NOT NULL,
    unit_cents integer DEFAULT 0 NOT NULL,
    monthly_cents integer DEFAULT 0 NOT NULL,
    exempt boolean DEFAULT false NOT NULL,
    courtesy boolean DEFAULT false NOT NULL,
    terms jsonb DEFAULT '{}'::jsonb NOT NULL,
    listing_names text[] DEFAULT '{}'::text[] NOT NULL,
    source text DEFAULT 'cron'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT billing_period_snapshots_active_listings_check CHECK ((active_listings >= 0))
);


--
-- Name: billing_sync_queue; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.billing_sync_queue (
    owner_id uuid NOT NULL,
    requested_at timestamp with time zone DEFAULT now() NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    locked_until timestamp with time zone,
    last_error text
);


--
-- Name: billing_terms; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.billing_terms (
    owner_id uuid NOT NULL,
    unit_cents integer,
    min_units integer,
    courtesy boolean DEFAULT false NOT NULL,
    billing_starts_at timestamp with time zone,
    notes text,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT billing_terms_billing_starts_at_check CHECK (((billing_starts_at IS NULL) OR ((EXTRACT(day FROM (billing_starts_at AT TIME ZONE 'America/Sao_Paulo'::text)) = (25)::numeric) AND (((billing_starts_at AT TIME ZONE 'America/Sao_Paulo'::text))::time without time zone = '00:00:00'::time without time zone)))),
    CONSTRAINT billing_terms_min_units_check CHECK (((min_units IS NULL) OR ((min_units >= 1) AND (min_units <= 999)))),
    CONSTRAINT billing_terms_unit_cents_check CHECK (((unit_cents IS NULL) OR ((unit_cents >= 100) AND (unit_cents <= 1000000))))
);


--
-- Name: TABLE billing_terms; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.billing_terms IS 'Condição comercial negociada (Admin SaaS): valor por anúncio, piso, cortesia total e carência até um dia 25.';


--
-- Name: channex_api_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.channex_api_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    operation text NOT NULL,
    method text NOT NULL,
    endpoint text NOT NULL,
    is_ari boolean DEFAULT false NOT NULL,
    batch_id uuid,
    attempt integer DEFAULT 1 NOT NULL,
    http_status integer,
    request jsonb,
    response jsonb,
    task_id text,
    error text,
    next_retry_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: channex_ari_calendar; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.channex_ari_calendar (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    channex_property_id uuid NOT NULL,
    room_type_id uuid NOT NULL,
    rate_plan_id uuid NOT NULL,
    date date NOT NULL,
    availability integer,
    rate numeric(12,2),
    min_stay integer,
    max_stay integer,
    stop_sell boolean,
    closed_to_arrival boolean,
    closed_to_departure boolean,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: channex_ari_outbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.channex_ari_outbox (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    kind text NOT NULL,
    channex_property_id uuid NOT NULL,
    room_type_id uuid,
    rate_plan_id uuid,
    date_from date NOT NULL,
    date_to date NOT NULL,
    payload jsonb NOT NULL,
    dedupe_key text NOT NULL,
    source text DEFAULT 'delta'::text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    batch_id uuid,
    task_id text,
    last_error text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    sent_at timestamp with time zone,
    CONSTRAINT channex_ari_outbox_kind_check CHECK ((kind = ANY (ARRAY['availability'::text, 'restrictions'::text]))),
    CONSTRAINT channex_ari_outbox_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'sending'::text, 'sent'::text, 'failed'::text, 'superseded'::text])))
);


--
-- Name: channex_booking_acks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.channex_booking_acks (
    revision_id uuid NOT NULL,
    booking_id uuid,
    status text DEFAULT 'pending'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    last_error text,
    acked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT channex_booking_acks_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'acked'::text, 'failed'::text])))
);


--
-- Name: channex_calendar_import; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.channex_calendar_import (
    rate_plan_id text NOT NULL,
    date date NOT NULL,
    property_id uuid,
    channex_property_id text,
    room_type_id text,
    availability integer,
    booked integer,
    stop_sell boolean,
    rate numeric(12,2),
    min_stay integer,
    max_stay integer,
    closed_to_arrival boolean,
    closed_to_departure boolean,
    source text DEFAULT 'webhook'::text NOT NULL,
    synced_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: channex_pricing_keys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.channex_pricing_keys (
    owner_id uuid NOT NULL,
    channex_key_id text NOT NULL,
    api_key text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: channex_raw_records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.channex_raw_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    entity_type text NOT NULL,
    channex_id text NOT NULL,
    parent_id text,
    channex_property_id text,
    property_id uuid,
    payload jsonb NOT NULL,
    source text DEFAULT 'backfill'::text NOT NULL,
    first_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    last_synced_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: channex_schema_registry; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.channex_schema_registry (
    source text NOT NULL,
    path text NOT NULL,
    first_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    last_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    filled_count integer DEFAULT 0 NOT NULL,
    masked_count integer DEFAULT 0 NOT NULL,
    empty_count integer DEFAULT 0 NOT NULL,
    missing_count integer DEFAULT 0 NOT NULL,
    last_state text DEFAULT 'filled'::text NOT NULL,
    last_filled_at timestamp with time zone,
    alerted_at timestamp with time zone,
    filled_streak integer DEFAULT 0 NOT NULL,
    CONSTRAINT channex_schema_registry_last_state_check CHECK ((last_state = ANY (ARRAY['filled'::text, 'masked'::text, 'empty'::text, 'missing'::text])))
);


--
-- Name: channex_twin_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.channex_twin_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid,
    property_id uuid,
    channel_id text NOT NULL,
    primary_listing_id text NOT NULL,
    primary_title text,
    primary_channex_property_id text NOT NULL,
    primary_room_type_id text NOT NULL,
    primary_rate_plan_id text NOT NULL,
    twin_listing_id text NOT NULL,
    twin_title text,
    twin_channex_property_id text NOT NULL,
    twin_room_type_id text NOT NULL,
    twin_rate_plan_id text NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    last_sync_at timestamp with time zone,
    last_error text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: channex_unit_locks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.channex_unit_locks (
    property_id uuid NOT NULL,
    locked_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: channex_writeback_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.channex_writeback_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid,
    owner_id uuid,
    user_id uuid,
    source text DEFAULT 'system'::text NOT NULL,
    operation text NOT NULL,
    request jsonb,
    before jsonb,
    after jsonb,
    status text DEFAULT 'pending'::text NOT NULL,
    http_status integer,
    response jsonb,
    error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: chat_message_feedback; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chat_message_feedback (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    message_id uuid NOT NULL,
    conversation_id uuid NOT NULL,
    property_id uuid NOT NULL,
    owner_id uuid NOT NULL,
    marked_by uuid,
    reason text,
    resolved boolean DEFAULT false NOT NULL,
    behavior_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: city_daily_news; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.city_daily_news (
    city_key text NOT NULL,
    date date NOT NULL,
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: city_daily_pulse; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.city_daily_pulse (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    city_key text NOT NULL,
    date date NOT NULL,
    items jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: city_reference_group_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.city_reference_group_members (
    group_id uuid NOT NULL,
    property_id uuid NOT NULL,
    joined_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: city_reference_groups; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.city_reference_groups (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    city_key text NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: city_reference_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.city_reference_jobs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    city_key text NOT NULL,
    city_label text NOT NULL,
    state text,
    country text DEFAULT 'BR'::text NOT NULL,
    last_refreshed_at timestamp with time zone,
    last_status text,
    last_message text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: city_references; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.city_references (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    city_key text NOT NULL,
    city_label text NOT NULL,
    state text,
    country text DEFAULT 'BR'::text NOT NULL,
    category text NOT NULL,
    type text NOT NULL,
    place_id text,
    name text NOT NULL,
    note text,
    address text,
    rating numeric,
    user_ratings_total integer,
    primary_type text,
    lat double precision,
    lng double precision,
    image_url text,
    maps_url text,
    opening_hours text[],
    source text DEFAULT 'auto'::text NOT NULL,
    is_hidden boolean DEFAULT false NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    last_synced_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    group_id uuid,
    property_id uuid,
    excluded_at timestamp with time zone,
    CONSTRAINT city_references_source_chk CHECK ((source = ANY (ARRAY['auto'::text, 'manual'::text])))
);


--
-- Name: clicksign_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clicksign_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_owner_id uuid NOT NULL,
    document_key text NOT NULL,
    name text,
    status text,
    signers jsonb DEFAULT '[]'::jsonb NOT NULL,
    url_original text,
    url_signed text,
    finished_at timestamp with time zone,
    stakeholder_type text,
    stakeholder_id uuid,
    guest_name text,
    property_id uuid,
    raw jsonb,
    synced_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: email_send_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_send_log (
    id bigint NOT NULL
);


--
-- Name: email_send_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.email_send_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: email_send_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.email_send_log_id_seq OWNED BY public.email_send_log.id;


--
-- Name: email_send_state; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_send_state (
    id bigint NOT NULL
);


--
-- Name: email_send_state_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.email_send_state_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: email_send_state_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.email_send_state_id_seq OWNED BY public.email_send_state.id;


--
-- Name: email_unsubscribe_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_unsubscribe_tokens (
    id bigint NOT NULL
);


--
-- Name: email_unsubscribe_tokens_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.email_unsubscribe_tokens_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: email_unsubscribe_tokens_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.email_unsubscribe_tokens_id_seq OWNED BY public.email_unsubscribe_tokens.id;


--
-- Name: fila_webhooks_channex; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fila_webhooks_channex (
    id bigint NOT NULL,
    payload jsonb NOT NULL,
    evento text,
    processado boolean DEFAULT false NOT NULL,
    tentativas integer DEFAULT 0 NOT NULL,
    erro text,
    processado_em timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: fila_webhooks_channex_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.fila_webhooks_channex ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.fila_webhooks_channex_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: fiscal_attempt_evidence; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fiscal_attempt_evidence (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    operation_id uuid NOT NULL,
    attempt_id uuid,
    kind text NOT NULL,
    response_class text,
    http_status integer,
    body_hash text,
    body_redacted jsonb,
    recorded_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT fiscal_attempt_evidence_kind_check CHECK ((kind = ANY (ARRAY['payload_produced'::text, 'call_outcome'::text, 'not_dispatched'::text, 'provider_query_result'::text]))),
    CONSTRAINT fiscal_attempt_evidence_response_class_check CHECK (((response_class IS NULL) OR (response_class = ANY (ARRAY['accepted'::text, 'rejected_definitive'::text, 'retryable_before_send'::text, 'inconclusive'::text, 'unsupported'::text])))),
    CONSTRAINT fiscal_evidence_call_needs_class CHECK (((kind <> 'call_outcome'::text) OR ((response_class IS NOT NULL) AND (attempt_id IS NOT NULL))))
);


--
-- Name: fiscal_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fiscal_audit (
    id bigint NOT NULL,
    owner_id uuid,
    actor uuid,
    action text NOT NULL,
    entity text NOT NULL,
    entity_id uuid,
    detail jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: fiscal_audit_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.fiscal_audit ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.fiscal_audit_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: fiscal_authorization_consumptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fiscal_authorization_consumptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    authorization_id uuid NOT NULL,
    operation_id uuid NOT NULL,
    attempt_id uuid NOT NULL,
    consumed_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    trigger_session_user text DEFAULT SESSION_USER NOT NULL,
    trigger_current_user text DEFAULT CURRENT_USER NOT NULL,
    trigger_origin text,
    trigger_request_id text
);


--
-- Name: fiscal_companies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fiscal_companies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    connection_id uuid NOT NULL,
    tax_id text NOT NULL,
    legal_name text NOT NULL,
    provider_company_ref text,
    status text DEFAULT 'draft'::text NOT NULL,
    capabilities jsonb DEFAULT '{}'::jsonb NOT NULL,
    soft_deleted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    trade_name text,
    certificate_valid_until timestamp with time zone,
    certificate_updated_at timestamp with time zone,
    municipal_registration text,
    contact_email text,
    contact_phone text,
    simples_option text,
    cnae_code text,
    cnae_description text,
    ibge_city_code text,
    special_regime smallint DEFAULT 0 NOT NULL,
    dps_series text DEFAULT '1'::text NOT NULL,
    dps_next_number integer DEFAULT 1 NOT NULL,
    approximate_taxes text DEFAULT 'none'::text NOT NULL,
    invoice_note text,
    withholding_text_ir text,
    withholding_text_csrf text,
    withholding_text_inss text,
    CONSTRAINT fiscal_companies_approximate_taxes_check CHECK ((approximate_taxes = ANY (ARRAY['none'::text, 'included'::text]))),
    CONSTRAINT fiscal_companies_dps_next_number_check CHECK ((dps_next_number >= 1)),
    CONSTRAINT fiscal_companies_dps_series_check CHECK ((dps_series ~ '^[0-9]{1,5}$'::text)),
    CONSTRAINT fiscal_companies_invoice_note_check CHECK ((char_length(invoice_note) <= 2000)),
    CONSTRAINT fiscal_companies_simples_option_check CHECK ((simples_option = ANY (ARRAY['nao_optante'::text, 'mei'::text, 'me_epp'::text]))),
    CONSTRAINT fiscal_companies_special_regime_check CHECK (((special_regime >= 0) AND (special_regime <= 6))),
    CONSTRAINT fiscal_companies_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'pending_provider'::text, 'awaiting_certificate'::text, 'active'::text, 'suspended'::text, 'provider_error'::text, 'deactivated'::text]))),
    CONSTRAINT fiscal_companies_tax_id_check CHECK ((tax_id ~ '^([0-9]{11}|[0-9]{14})$'::text)),
    CONSTRAINT fiscal_companies_withholding_text_csrf_check CHECK ((char_length(withholding_text_csrf) <= 500)),
    CONSTRAINT fiscal_companies_withholding_text_inss_check CHECK ((char_length(withholding_text_inss) <= 500)),
    CONSTRAINT fiscal_companies_withholding_text_ir_check CHECK ((char_length(withholding_text_ir) <= 500))
);


--
-- Name: fiscal_document_files; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fiscal_document_files (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    company_id uuid NOT NULL,
    document_id uuid NOT NULL,
    kind text NOT NULL,
    storage_path text NOT NULL,
    sha256 text NOT NULL,
    size_bytes bigint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    retain_until timestamp with time zone DEFAULT (now() + '5 years'::interval) NOT NULL,
    CONSTRAINT fiscal_document_files_kind_check CHECK ((kind = ANY (ARRAY['xml'::text, 'pdf'::text]))),
    CONSTRAINT fiscal_document_files_sha256_check CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT fiscal_document_files_size_bytes_check CHECK (((size_bytes > 0) AND (size_bytes <= ((10 * 1024) * 1024)))),
    CONSTRAINT fiscal_file_min_retention CHECK ((retain_until >= (created_at + '5 years'::interval))),
    CONSTRAINT fiscal_file_path_owner CHECK ((storage_path ~~ ((owner_id)::text || '/%'::text)))
);


--
-- Name: fiscal_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fiscal_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    company_id uuid NOT NULL,
    direction text NOT NULL,
    document_kind text NOT NULL,
    natural_key text NOT NULL,
    ref text,
    status text DEFAULT 'draft'::text NOT NULL,
    access_key text,
    protocol text,
    authorized_at timestamp with time zone,
    last_query_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT fiscal_doc_authorized_has_protocol CHECK (((status <> 'authorized'::text) OR (protocol IS NOT NULL))),
    CONSTRAINT fiscal_documents_direction_check CHECK ((direction = ANY (ARRAY['issued'::text, 'received'::text]))),
    CONSTRAINT fiscal_documents_document_kind_check CHECK ((document_kind = ANY (ARRAY['nfe'::text, 'nfse'::text, 'nfsen'::text, 'cte'::text, 'nfce'::text]))),
    CONSTRAINT fiscal_documents_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'discovered'::text, 'pending_issue'::text, 'processing'::text, 'authorized'::text, 'rejected'::text, 'cancel_requested'::text, 'cancelled'::text, 'denied'::text, 'unknown_result'::text])))
);


--
-- Name: fiscal_operation_attempts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fiscal_operation_attempts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    operation_id uuid NOT NULL,
    attempt_no integer NOT NULL,
    state text DEFAULT 'planned'::text NOT NULL,
    ref text NOT NULL,
    payload_hash text NOT NULL,
    adapter_version text NOT NULL,
    planned_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    sent_at timestamp with time zone,
    responded_at timestamp with time zone,
    unknown_at timestamp with time zone,
    unknown_reason text,
    resolution text,
    resolved_at timestamp with time zone,
    CONSTRAINT fiscal_attempt_unknown_fields CHECK ((((state = 'unknown_result'::text) = ((unknown_reason IS NOT NULL) AND (unknown_at IS NOT NULL))) OR (state = 'responded'::text))),
    CONSTRAINT fiscal_operation_attempts_attempt_no_check CHECK ((attempt_no > 0)),
    CONSTRAINT fiscal_operation_attempts_resolution_check CHECK (((resolution IS NULL) OR (resolution = ANY (ARRAY['found'::text, 'absent_confirmed'::text])))),
    CONSTRAINT fiscal_operation_attempts_state_check CHECK ((state = ANY (ARRAY['planned'::text, 'sent'::text, 'responded'::text, 'unknown_result'::text]))),
    CONSTRAINT fiscal_operation_attempts_unknown_reason_check CHECK (((unknown_reason IS NULL) OR (unknown_reason = ANY (ARRAY['timeout'::text, 'connection_lost'::text, 'response_not_persisted'::text, 'crash_after_sent'::text]))))
);


--
-- Name: fiscal_operation_authorizations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fiscal_operation_authorizations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    operation_id uuid NOT NULL,
    owner_id uuid NOT NULL,
    authorized_by uuid NOT NULL,
    payload_hash text NOT NULL,
    config_version bigint NOT NULL,
    key_fingerprint text NOT NULL,
    signature text NOT NULL,
    dispatch_mode text DEFAULT 'immediate'::text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT fiscal_auth_ttl CHECK (((expires_at > created_at) AND (expires_at <= (created_at + '01:00:00'::interval)))),
    CONSTRAINT fiscal_operation_authorizations_dispatch_mode_check CHECK ((dispatch_mode = 'immediate'::text))
);


--
-- Name: fiscal_operations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fiscal_operations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    company_id uuid NOT NULL,
    document_id uuid,
    kind text NOT NULL,
    state text DEFAULT 'awaiting_authorization'::text NOT NULL,
    state_reason text,
    ref text NOT NULL,
    payload jsonb NOT NULL,
    payload_hash text NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT fiscal_operations_kind_check CHECK ((kind = ANY (ARRAY['issue'::text, 'cancel'::text, 'inutilize'::text, 'event'::text, 'manifest'::text]))),
    CONSTRAINT fiscal_operations_state_check CHECK ((state = ANY (ARRAY['awaiting_authorization'::text, 'authorized_by_human'::text, 'queued'::text, 'in_flight'::text, 'completed'::text, 'failed_definitive'::text, 'expired'::text, 'unknown_result'::text])))
);


--
-- Name: fiscal_provider_connections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fiscal_provider_connections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid,
    provider text DEFAULT 'focus'::text NOT NULL,
    environment text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    base_url text NOT NULL,
    secret_ref jsonb,
    token_fingerprint text,
    last_ok_at timestamp with time zone,
    last_error_code text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    webhook_secret_hash text,
    initial_sync_at timestamp with time zone,
    CONSTRAINT fiscal_conn_secret_not_plain CHECK (((secret_ref IS NULL) OR (NOT (secret_ref ? 'token'::text)))),
    CONSTRAINT fiscal_provider_connections_environment_check CHECK ((environment = ANY (ARRAY['homologation'::text, 'production'::text]))),
    CONSTRAINT fiscal_provider_connections_provider_check CHECK ((provider = 'focus'::text)),
    CONSTRAINT fiscal_provider_connections_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'paused'::text, 'error'::text, 'revoked'::text])))
);


--
-- Name: fiscal_services; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fiscal_services (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    company_id uuid NOT NULL,
    national_code text NOT NULL,
    service_code text,
    nbs_code text,
    description text NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    inss_pct numeric(5,2),
    ir_pct numeric(5,2),
    cst text,
    cclass_trib text,
    operation_indicator text,
    soft_deleted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT fiscal_services_cclass_trib_check CHECK ((char_length(cclass_trib) <= 10)),
    CONSTRAINT fiscal_services_cst_check CHECK ((char_length(cst) <= 10)),
    CONSTRAINT fiscal_services_description_check CHECK (((char_length(description) >= 3) AND (char_length(description) <= 2000))),
    CONSTRAINT fiscal_services_inss_pct_check CHECK (((inss_pct IS NULL) OR ((inss_pct >= (0)::numeric) AND (inss_pct <= (100)::numeric)))),
    CONSTRAINT fiscal_services_ir_pct_check CHECK (((ir_pct IS NULL) OR ((ir_pct >= (0)::numeric) AND (ir_pct <= (100)::numeric)))),
    CONSTRAINT fiscal_services_national_code_check CHECK ((national_code ~ '^[0-9]{6}$'::text)),
    CONSTRAINT fiscal_services_nbs_code_check CHECK (((nbs_code IS NULL) OR (nbs_code ~ '^[0-9.]{1,13}$'::text))),
    CONSTRAINT fiscal_services_operation_indicator_check CHECK ((char_length(operation_indicator) <= 10)),
    CONSTRAINT fiscal_services_service_code_check CHECK ((char_length(service_code) <= 20))
);


--
-- Name: fiscal_tenant_enablement; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fiscal_tenant_enablement (
    owner_id uuid NOT NULL,
    enabled boolean DEFAULT false NOT NULL,
    enabled_by uuid,
    enabled_at timestamp with time zone,
    note text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: full_connect_conductors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.full_connect_conductors (
    property_id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: guest_ai_generation_traces; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guest_ai_generation_traces (
    id bigint NOT NULL,
    suggestion_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    autonomous boolean NOT NULL,
    total_ms integer,
    attempts smallint,
    retry_reason text,
    final_kind text,
    final_code text,
    failed_stage text,
    remaining_ms integer,
    tool_rounds smallint,
    blocked_reply text,
    blocked_detail text,
    CONSTRAINT guest_ai_generation_traces_attempts_check CHECK (((attempts IS NULL) OR ((attempts >= 0) AND (attempts <= 10)))),
    CONSTRAINT guest_ai_generation_traces_failed_stage_check CHECK (((failed_stage IS NULL) OR (failed_stage ~ '^[a-z_]{1,40}$'::text))),
    CONSTRAINT guest_ai_generation_traces_final_code_check CHECK (((final_code IS NULL) OR (final_code ~ '^[a-z][a-z0-9_]{0,63}$'::text))),
    CONSTRAINT guest_ai_generation_traces_final_kind_check CHECK (((final_kind IS NULL) OR (final_kind ~ '^[a-z_]{1,40}$'::text))),
    CONSTRAINT guest_ai_generation_traces_retry_reason_check CHECK (((retry_reason IS NULL) OR (retry_reason ~ '^[a-z0-9_ ,]{1,200}$'::text))),
    CONSTRAINT guest_ai_generation_traces_total_ms_check CHECK (((total_ms IS NULL) OR (total_ms >= 0)))
);


--
-- Name: guest_ai_generation_traces_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.guest_ai_generation_traces ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.guest_ai_generation_traces_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: guest_ai_guest_identities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guest_ai_guest_identities (
    tenant_id uuid NOT NULL,
    kind text NOT NULL,
    value text NOT NULL,
    canonical_id uuid NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT guest_ai_guest_identities_kind_check CHECK ((kind = ANY (ARRAY['ota'::text, 'phone'::text]))),
    CONSTRAINT guest_ai_guest_identities_status_check CHECK ((status = ANY (ARRAY['active'::text, 'conflict'::text]))),
    CONSTRAINT guest_ai_guest_identities_value_shape CHECK ((((kind = 'ota'::text) AND (value ~ '^[a-z][a-z0-9_]{1,31}:[A-Za-z0-9_-]{1,64}$'::text)) OR ((kind = 'phone'::text) AND (value ~ '^\+[1-9][0-9]{7,14}$'::text))))
);


--
-- Name: guest_ai_guest_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guest_ai_guest_profiles (
    canonical_id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    ota_account_ids text[] DEFAULT '{}'::text[] NOT NULL,
    phones text[] DEFAULT '{}'::text[] NOT NULL,
    guest_name text,
    behavioral_notes jsonb DEFAULT '[]'::jsonb NOT NULL,
    internal_assessment jsonb DEFAULT '{}'::jsonb NOT NULL,
    stay_summaries jsonb DEFAULT '[]'::jsonb NOT NULL,
    stay_count integer DEFAULT 0 NOT NULL,
    last_stay_checkout date,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT guest_ai_guest_profiles_assessment_shape CHECK ((jsonb_typeof(internal_assessment) = 'object'::text)),
    CONSTRAINT guest_ai_guest_profiles_name_len CHECK (((guest_name IS NULL) OR (char_length(guest_name) <= 200))),
    CONSTRAINT guest_ai_guest_profiles_notes_shape CHECK (((jsonb_typeof(behavioral_notes) = 'array'::text) AND (jsonb_array_length(behavioral_notes) <= 20))),
    CONSTRAINT guest_ai_guest_profiles_stay_count CHECK ((stay_count >= 0)),
    CONSTRAINT guest_ai_guest_profiles_stays_shape CHECK (((jsonb_typeof(stay_summaries) = 'array'::text) AND (jsonb_array_length(stay_summaries) <= 100)))
);


--
-- Name: guest_ai_human_decisions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guest_ai_human_decisions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    property_id uuid NOT NULL,
    conversation_id uuid NOT NULL,
    trigger_message_id uuid NOT NULL,
    kind text NOT NULL,
    question_text text NOT NULL,
    options jsonb NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    decided_option_id text,
    decided_by uuid,
    decided_at timestamp with time zone,
    ai_reply_status text DEFAULT 'pending'::text NOT NULL,
    ai_reply_message_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    consolidated_at timestamp with time zone,
    consolidated_by uuid,
    consolidated_choice text,
    consolidated_scope text,
    CONSTRAINT guest_ai_human_decisions_ai_reply_status_check CHECK ((ai_reply_status = ANY (ARRAY['pending'::text, 'sent'::text, 'silent'::text, 'error'::text]))),
    CONSTRAINT guest_ai_human_decisions_consolidated_choice_check CHECK ((consolidated_choice = ANY (ARRAY['once'::text, 'rule'::text]))),
    CONSTRAINT guest_ai_human_decisions_consolidated_scope_check CHECK ((consolidated_scope = ANY (ARRAY['property'::text, 'multiple'::text, 'city'::text, 'account'::text]))),
    CONSTRAINT guest_ai_human_decisions_decided_fields CHECK (((status = 'decided'::text) = ((decided_option_id IS NOT NULL) AND (decided_by IS NOT NULL) AND (decided_at IS NOT NULL)))),
    CONSTRAINT guest_ai_human_decisions_kind_check CHECK ((kind = ANY (ARRAY['late_checkout'::text, 'early_checkin'::text, 'operational_concession'::text, 'general_decision'::text, 'guest_substitution'::text, 'cancellation_exception'::text, 'commercial_exception'::text, 'fact_confirmation'::text]))),
    CONSTRAINT guest_ai_human_decisions_options_check CHECK (((jsonb_typeof(options) = 'array'::text) AND ((jsonb_array_length(options) >= 2) AND (jsonb_array_length(options) <= 4)))),
    CONSTRAINT guest_ai_human_decisions_question_text_check CHECK (((length(btrim(question_text)) >= 1) AND (length(btrim(question_text)) <= 400))),
    CONSTRAINT guest_ai_human_decisions_reply_after_decision CHECK (((ai_reply_status = 'pending'::text) OR (status = 'decided'::text))),
    CONSTRAINT guest_ai_human_decisions_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'decided'::text, 'expired'::text])))
);


--
-- Name: guest_ai_incidents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guest_ai_incidents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    property_id uuid NOT NULL,
    conversation_id uuid NOT NULL,
    reservation_id uuid,
    status text DEFAULT 'open'::text NOT NULL,
    severity text DEFAULT 'normal'::text NOT NULL,
    category text,
    summary text NOT NULL,
    opened_message_id uuid,
    opened_at timestamp with time zone DEFAULT now() NOT NULL,
    resolved_at timestamp with time zone,
    resolved_by text,
    resolution_reason text,
    reopened_count integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT guest_ai_incidents_category_check CHECK (((category IS NULL) OR (length(category) <= 40))),
    CONSTRAINT guest_ai_incidents_resolution_reason_check CHECK (((resolution_reason IS NULL) OR (length(resolution_reason) <= 300))),
    CONSTRAINT guest_ai_incidents_resolved_by_check CHECK (((resolved_by IS NULL) OR (resolved_by = ANY (ARRAY['ai'::text, 'human'::text])))),
    CONSTRAINT guest_ai_incidents_resolved_fields CHECK (((status = 'resolved'::text) = ((resolved_at IS NOT NULL) AND (resolved_by IS NOT NULL)))),
    CONSTRAINT guest_ai_incidents_severity_check CHECK ((severity = ANY (ARRAY['normal'::text, 'grave'::text]))),
    CONSTRAINT guest_ai_incidents_status_check CHECK ((status = ANY (ARRAY['open'::text, 'resolved'::text]))),
    CONSTRAINT guest_ai_incidents_summary_check CHECK (((length(btrim(summary)) >= 1) AND (length(btrim(summary)) <= 300)))
);


--
-- Name: guest_ai_listing_ai_periods; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guest_ai_listing_ai_periods (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    listing_id uuid NOT NULL,
    property_id uuid NOT NULL,
    on_from timestamp with time zone NOT NULL,
    on_to timestamp with time zone,
    basis text NOT NULL,
    recorded_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT guest_ai_listing_ai_periods_basis_check CHECK ((basis = ANY (ARRAY['last_toggle'::text, 'observed_on'::text, 'owner_declared'::text, 'recorded'::text]))),
    CONSTRAINT guest_ai_listing_ai_periods_order CHECK (((on_to IS NULL) OR (on_to > on_from)))
);


--
-- Name: guest_ai_ops_actions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guest_ai_ops_actions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    property_id uuid NOT NULL,
    conversation_id uuid NOT NULL,
    trigger_message_id uuid NOT NULL,
    reservation_id uuid,
    suggestion_id uuid,
    action text NOT NULL,
    mode text NOT NULL,
    outcome text NOT NULL,
    code text,
    evidence_message_id uuid,
    proposed_date date,
    proposed_time text,
    madrugada boolean DEFAULT false NOT NULL,
    card_before jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    card_after jsonb,
    applied_at timestamp with time zone,
    CONSTRAINT guest_ai_ops_actions_action CHECK ((action = ANY (ARRAY['eta_checkin'::text, 'eta_checkout'::text, 'checkin_done'::text, 'checkout_done'::text, 'early_departure'::text, 'late_checkout'::text]))),
    CONSTRAINT guest_ai_ops_actions_card_after_shape CHECK ((((card_after IS NULL) OR (jsonb_typeof(card_after) = 'object'::text)) AND ((outcome = 'applied'::text) = (applied_at IS NOT NULL)))),
    CONSTRAINT guest_ai_ops_actions_card_before_check CHECK ((jsonb_typeof(card_before) = 'object'::text)),
    CONSTRAINT guest_ai_ops_actions_code_check CHECK (((code IS NULL) OR (code ~ '^[a-z][a-z0-9_]{0,63}$'::text))),
    CONSTRAINT guest_ai_ops_actions_code_when_refused CHECK (((outcome = 'refused'::text) = (code IS NOT NULL))),
    CONSTRAINT guest_ai_ops_actions_eta_fields CHECK (((action = ANY (ARRAY['eta_checkin'::text, 'eta_checkout'::text, 'late_checkout'::text])) OR ((action = 'early_departure'::text) AND (proposed_time IS NULL)) OR ((proposed_date IS NULL) AND (proposed_time IS NULL)))),
    CONSTRAINT guest_ai_ops_actions_madrugada CHECK (((NOT madrugada) OR (action = 'eta_checkin'::text))),
    CONSTRAINT guest_ai_ops_actions_mode_outcome CHECK ((((mode = 'shadow'::text) AND (outcome = ANY (ARRAY['would_apply'::text, 'refused'::text]))) OR ((mode = 'live'::text) AND (outcome = ANY (ARRAY['claimed'::text, 'applied'::text, 'refused'::text]))))),
    CONSTRAINT guest_ai_ops_actions_proposed_time_check CHECK (((proposed_time IS NULL) OR (proposed_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text)))
);


--
-- Name: guest_ai_regional_situations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guest_ai_regional_situations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    city text NOT NULL,
    kind text NOT NULL,
    neighborhoods text DEFAULT 'Toda a cidade'::text NOT NULL,
    ai_text text NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    source_conversation_id uuid,
    source_message_id uuid,
    starts_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone,
    created_by uuid,
    ended_by uuid,
    ended_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    used_conversation_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    CONSTRAINT guest_ai_regional_situations_ai_text_check CHECK (((char_length(btrim(ai_text)) >= 1) AND (char_length(btrim(ai_text)) <= 600))),
    CONSTRAINT guest_ai_regional_situations_city_check CHECK (((char_length(btrim(city)) >= 1) AND (char_length(btrim(city)) <= 120))),
    CONSTRAINT guest_ai_regional_situations_kind_check CHECK (((char_length(btrim(kind)) >= 1) AND (char_length(btrim(kind)) <= 80))),
    CONSTRAINT guest_ai_regional_situations_neighborhoods_check CHECK ((char_length(neighborhoods) <= 200)),
    CONSTRAINT guest_ai_regional_situations_status_check CHECK ((status = ANY (ARRAY['suggested'::text, 'active'::text, 'ended'::text, 'dismissed'::text])))
);


--
-- Name: guest_ai_stay_memory_attempts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guest_ai_stay_memory_attempts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reservation_id uuid NOT NULL,
    tenant_id uuid NOT NULL,
    cycle integer NOT NULL,
    lease_token uuid NOT NULL,
    call_sent boolean,
    outcome text,
    reason text,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    finished_at timestamp with time zone,
    CONSTRAINT guest_ai_stay_memory_attempts_closed CHECK (((finished_at IS NULL) = (outcome IS NULL))),
    CONSTRAINT guest_ai_stay_memory_attempts_cycle_check CHECK ((cycle >= 1)),
    CONSTRAINT guest_ai_stay_memory_attempts_outcome_check CHECK (((outcome IS NULL) OR (outcome = ANY (ARRAY['done'::text, 'skipped'::text, 'failed'::text, 'deferred'::text, 'abandoned'::text])))),
    CONSTRAINT guest_ai_stay_memory_attempts_reason_check CHECK (((reason IS NULL) OR (char_length(reason) <= 64)))
);


--
-- Name: guest_ai_stay_memory_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guest_ai_stay_memory_runs (
    reservation_id uuid NOT NULL,
    tenant_id uuid NOT NULL,
    canonical_id uuid,
    status text NOT NULL,
    reason text,
    attempts integer DEFAULT 0 NOT NULL,
    deferrals integer DEFAULT 0 NOT NULL,
    cycles integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone,
    lease_token uuid,
    lease_expires_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT guest_ai_stay_memory_runs_attempts_check CHECK ((attempts >= 0)),
    CONSTRAINT guest_ai_stay_memory_runs_cycles_check CHECK ((cycles >= 0)),
    CONSTRAINT guest_ai_stay_memory_runs_deferrals_check CHECK ((deferrals >= 0)),
    CONSTRAINT guest_ai_stay_memory_runs_lease CHECK (((status = 'processing'::text) = ((lease_token IS NOT NULL) AND (lease_expires_at IS NOT NULL)))),
    CONSTRAINT guest_ai_stay_memory_runs_reason_check CHECK (((reason IS NULL) OR (char_length(reason) <= 64))),
    CONSTRAINT guest_ai_stay_memory_runs_status_check CHECK ((status = ANY (ARRAY['processing'::text, 'waiting'::text, 'done'::text, 'skipped'::text]))),
    CONSTRAINT guest_ai_stay_memory_runs_waiting CHECK (((status = 'waiting'::text) = (next_attempt_at IS NOT NULL)))
);


--
-- Name: guest_arrival_status; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guest_arrival_status (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    log_id uuid,
    property_id uuid NOT NULL,
    kind text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    note text,
    arrival_time_override text,
    done_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    reservation_id uuid,
    concluded_at timestamp with time zone,
    muted_until timestamp with time zone,
    arrival_date_override date,
    cleaning_type text,
    cleaning_price_cents integer,
    cleaning_approval_status text,
    cleaning_approval_by uuid,
    cleaning_approval_at timestamp with time zone,
    cleaning_done_by uuid,
    cleaning_requested_price_cents integer,
    arrival_time_source text,
    cleaning_price_override_cents integer,
    cleaning_price_original_cents integer,
    cleaning_price_override_reason text,
    cleaning_price_override_by uuid,
    cleaning_price_override_at timestamp with time zone,
    assigned_provider_id uuid,
    manual boolean DEFAULT false NOT NULL,
    manual_date date,
    manual_cleaning_type text,
    manual_reservation_id uuid,
    manual_created_by uuid,
    arrival_date_base date,
    credentials_released_at timestamp with time zone,
    credentials_released_by uuid,
    late_checkout_time text,
    late_checkout_approved_at timestamp with time zone,
    late_checkout_by uuid,
    CONSTRAINT gas_credentials_release_checkin_only CHECK (((credentials_released_at IS NULL) OR (kind = 'checkin'::text))),
    CONSTRAINT gas_late_checkout_checkout_only CHECK (((late_checkout_time IS NULL) OR (kind = 'checkout'::text))),
    CONSTRAINT gas_late_checkout_consistency CHECK (((late_checkout_time IS NULL) = (late_checkout_approved_at IS NULL))),
    CONSTRAINT gas_late_checkout_time_format CHECK (((late_checkout_time IS NULL) OR (late_checkout_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text))),
    CONSTRAINT guest_arrival_status_arrival_time_source_check CHECK (((arrival_time_source IS NULL) OR (arrival_time_source = ANY (ARRAY['guest'::text, 'staff'::text, 'ai'::text, 'guest_ai'::text])))),
    CONSTRAINT guest_arrival_status_cleaning_approval_status_check CHECK ((cleaning_approval_status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text]))),
    CONSTRAINT guest_arrival_status_cleaning_type_check CHECK (((cleaning_type IS NULL) OR (cleaning_type = ANY (ARRAY['normal'::text, 'completa'::text])))),
    CONSTRAINT guest_arrival_status_kind_check CHECK ((kind = ANY (ARRAY['checkin'::text, 'checkout'::text]))),
    CONSTRAINT guest_arrival_status_manual_date_check CHECK (((NOT manual) OR (manual_date IS NOT NULL))),
    CONSTRAINT guest_arrival_status_manual_type_check CHECK (((manual_cleaning_type IS NULL) OR (manual_cleaning_type = ANY (ARRAY['normal'::text, 'completa'::text])))),
    CONSTRAINT guest_arrival_status_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'done'::text, 'no_show'::text]))),
    CONSTRAINT guest_arrival_status_target_check CHECK (((log_id IS NOT NULL) OR (reservation_id IS NOT NULL) OR manual))
);

ALTER TABLE ONLY public.guest_arrival_status REPLICA IDENTITY FULL;


--
-- Name: COLUMN guest_arrival_status.cleaning_type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.guest_arrival_status.cleaning_type IS 'Tipo de limpeza escolhido ao concluir a faxina: normal ou completa.';


--
-- Name: COLUMN guest_arrival_status.cleaning_price_cents; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.guest_arrival_status.cleaning_price_cents IS 'Valor (centavos) cobrado por essa limpeza — snapshot do preço do imóvel no momento da conclusão.';


--
-- Name: COLUMN guest_arrival_status.cleaning_approval_status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.guest_arrival_status.cleaning_approval_status IS 'Aprovação da limpeza completa: pending (fora dos totais), approved, rejected (virou normal). Nulo para limpeza normal.';


--
-- Name: COLUMN guest_arrival_status.cleaning_approval_by; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.guest_arrival_status.cleaning_approval_by IS 'Quem aprovou ou recusou a limpeza completa.';


--
-- Name: COLUMN guest_arrival_status.cleaning_approval_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.guest_arrival_status.cleaning_approval_at IS 'Quando a limpeza completa foi aprovada ou recusada.';


--
-- Name: COLUMN guest_arrival_status.cleaning_done_by; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.guest_arrival_status.cleaning_done_by IS 'Quem concluiu a limpeza na esteira (nulo quando não houve usuário).';


--
-- Name: COLUMN guest_arrival_status.cleaning_requested_price_cents; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.guest_arrival_status.cleaning_requested_price_cents IS 'Valor da completa pedido na conclusão — preservado quando o gestor marca "Foi normal".';


--
-- Name: COLUMN guest_arrival_status.arrival_time_source; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.guest_arrival_status.arrival_time_source IS 'Quem gravou o horário previsto: guest (hóspede, formulário/seletor do guia), staff (equipe, editor de Previsão) ou ai (IA a partir de mensagem do hóspede).';


--
-- Name: COLUMN guest_arrival_status.credentials_released_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.guest_arrival_status.credentials_released_at IS 'D13: quando a equipe liberou manualmente as credenciais neste cartão de check-in (NULL = não liberado). Não supera os vetos da D9.';


--
-- Name: COLUMN guest_arrival_status.credentials_released_by; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.guest_arrival_status.credentials_released_by IS 'D13: quem liberou manualmente as credenciais (auth.users).';


--
-- Name: COLUMN guest_arrival_status.late_checkout_time; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.guest_arrival_status.late_checkout_time IS 'R6: horário (HH:MM, fuso do imóvel) do late checkout FORMALMENTE aprovado, na data de checkout da reserva. NULL = sem autorização. Gravado só pelo gatilho guard_stay_authorizations.';


--
-- Name: COLUMN guest_arrival_status.late_checkout_approved_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.guest_arrival_status.late_checkout_approved_at IS 'R6: momento da aprovação (now() do banco).';


--
-- Name: COLUMN guest_arrival_status.late_checkout_by; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.guest_arrival_status.late_checkout_by IS 'R6: quem aprovou (identidade autenticada e autorizada).';


--
-- Name: guest_itineraries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guest_itineraries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    owner_id uuid NOT NULL,
    guest_key text NOT NULL,
    guest_name text,
    days jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: guest_push_subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guest_push_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    guest_session_id text NOT NULL,
    property_id uuid NOT NULL,
    conversation_id uuid,
    endpoint text NOT NULL,
    p256dh text NOT NULL,
    auth text NOT NULL,
    user_agent text,
    enabled boolean DEFAULT true NOT NULL,
    last_used_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: guide_access_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guide_access_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    guest_name text NOT NULL,
    reservation_code text,
    checkin_date date NOT NULL,
    user_agent text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    guest_phone text,
    guest_phone_country text,
    guest_arrival_time text,
    guest_vehicles jsonb,
    guest_documents jsonb,
    checkout_date date
);

ALTER TABLE ONLY public.guide_access_logs FORCE ROW LEVEL SECURITY;


--
-- Name: guide_section_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guide_section_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    section text NOT NULL,
    guest_session_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: host_behavior; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.host_behavior (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    title text NOT NULL,
    body text NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    source text DEFAULT 'manual'::text NOT NULL,
    source_property_id uuid,
    "position" integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    scope_property_id uuid,
    audience text DEFAULT 'P'::text NOT NULL,
    CONSTRAINT host_behavior_audience_check CHECK ((audience = ANY (ARRAY['G'::text, 'P'::text, 'I'::text])))
);


--
-- Name: host_faqs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.host_faqs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    question text NOT NULL,
    answer text NOT NULL,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    scope_property_id uuid
);


--
-- Name: host_integration_credentials; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.host_integration_credentials (
    owner_id uuid NOT NULL,
    provider text NOT NULL,
    environment text DEFAULT 'production'::text NOT NULL,
    api_token_encrypted text,
    status text DEFAULT 'pending'::text NOT NULL,
    last_verified_at timestamp with time zone,
    last_error text,
    last_sync_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    webhook_secret text,
    webhook_last_event_at timestamp with time zone
);


--
-- Name: host_knowledge; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.host_knowledge (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    title text NOT NULL,
    body text NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    scope_property_id uuid,
    audience text DEFAULT 'P'::text NOT NULL,
    CONSTRAINT host_knowledge_audience_check CHECK ((audience = ANY (ARRAY['G'::text, 'P'::text, 'I'::text])))
);


--
-- Name: host_whatsapp_config; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.host_whatsapp_config (
    owner_id uuid NOT NULL,
    provider text DEFAULT 'sinch'::text NOT NULL,
    service_plan_id text,
    api_token_encrypted text,
    sender_number text,
    app_id text,
    webhook_secret text DEFAULT encode(public.gen_random_bytes(32), 'hex'::text) NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    last_verified_at timestamp with time zone,
    last_error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT host_whatsapp_config_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'testing'::text, 'active'::text, 'error'::text])))
);


--
-- Name: landing_leads; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.landing_leads (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    company text,
    properties_count text,
    whatsapp text,
    email text NOT NULL,
    challenge text,
    source text DEFAULT 'landing'::text NOT NULL,
    user_agent text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: malvo_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.malvo_accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_owner_id uuid NOT NULL,
    malvo_account_id text NOT NULL,
    malvo_item_id text NOT NULL,
    type text,
    subtype text,
    name text,
    marketing_name text,
    number text,
    owner_name text,
    tax_number text,
    currency_code text,
    balance numeric,
    balance_updated_at timestamp with time zone,
    balance_payload jsonb,
    credit_data jsonb,
    bank_data jsonb,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    last_tx_sync_at timestamp with time zone,
    last_synced_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: malvo_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.malvo_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_owner_id uuid NOT NULL,
    malvo_item_id text NOT NULL,
    connector_id text,
    connector_name text,
    institution_type text,
    status text,
    execution_status text,
    status_detail jsonb,
    consent_expires_at timestamp with time zone,
    last_updated_at timestamp with time zone,
    next_auto_sync_at timestamp with time zone,
    environment text,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    identity jsonb,
    deleted_at timestamp with time zone,
    last_synced_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: malvo_raw_records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.malvo_raw_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_owner_id uuid,
    entity_type text NOT NULL,
    malvo_id text NOT NULL,
    parent_id text,
    malvo_item_id text,
    payload jsonb NOT NULL,
    source text DEFAULT 'sync'::text NOT NULL,
    last_synced_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: malvo_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.malvo_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_owner_id uuid NOT NULL,
    malvo_transaction_id text NOT NULL,
    malvo_account_id text NOT NULL,
    malvo_item_id text,
    date timestamp with time zone,
    amount numeric,
    type text,
    status text,
    description text,
    description_raw text,
    currency_code text,
    balance_after numeric,
    category text,
    category_id text,
    provider_code text,
    provider_id text,
    payment_data jsonb,
    credit_card_metadata jsonb,
    merchant jsonb,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    malvo_created_at timestamp with time zone,
    malvo_updated_at timestamp with time zone,
    deleted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: malvo_webhook_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.malvo_webhook_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id text NOT NULL,
    event text NOT NULL,
    malvo_item_id text,
    client_user_id text,
    payload jsonb NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    last_error text,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    processed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: ops_push_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ops_push_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    kind text NOT NULL,
    dedupe_key text NOT NULL,
    payload jsonb,
    sent_count integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: owner_ledger_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.owner_ledger_entries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_owner_id uuid NOT NULL,
    stakeholder_id uuid NOT NULL,
    property_id uuid,
    direction text NOT NULL,
    description text NOT NULL,
    amount numeric(14,2) NOT NULL,
    due_date date NOT NULL,
    paid_at timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT owner_ledger_entries_amount_check CHECK ((amount >= (0)::numeric)),
    CONSTRAINT owner_ledger_entries_direction_check CHECK ((direction = ANY (ARRAY['receivable'::text, 'payable'::text])))
);


--
-- Name: owner_loose_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.owner_loose_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_owner_id uuid NOT NULL,
    stakeholder_id uuid NOT NULL,
    name text NOT NULL,
    storage_path text NOT NULL,
    size_bytes bigint,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: permission_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permission_audit (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    actor_id uuid,
    actor_name text,
    target_user_id uuid,
    permission_node_id uuid,
    previous_access_level public.permission_access_level,
    new_access_level public.permission_access_level,
    scope_type public.permission_scope_type,
    scope_id uuid,
    action text DEFAULT 'update'::text NOT NULL,
    metadata jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: permission_migration_status; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permission_migration_status (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    status public.permission_migration_mode DEFAULT 'legacy'::public.permission_migration_mode NOT NULL,
    activated_at timestamp with time zone,
    activated_by uuid,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: permission_node_slug_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permission_node_slug_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    old_slug text NOT NULL,
    new_slug text NOT NULL,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: permission_nodes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permission_nodes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    parent_id uuid,
    name text NOT NULL,
    slug text NOT NULL,
    type public.permission_node_type NOT NULL,
    description text,
    "order" integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    label text,
    route text,
    icon text,
    display_order integer DEFAULT 0 NOT NULL,
    is_system boolean DEFAULT false NOT NULL,
    is_hidden boolean DEFAULT false NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    deprecated boolean DEFAULT false NOT NULL,
    is_permissionable boolean DEFAULT true NOT NULL,
    source text,
    feature text,
    max_access_level public.permission_access_level DEFAULT 'WRITE'::public.permission_access_level NOT NULL,
    deactivated_at timestamp with time zone,
    last_synced_at timestamp with time zone
);


--
-- Name: permission_sync_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permission_sync_runs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    finished_at timestamp with time zone,
    status text DEFAULT 'running'::text NOT NULL,
    total_nodes integer DEFAULT 0 NOT NULL,
    created_count integer DEFAULT 0 NOT NULL,
    updated_count integer DEFAULT 0 NOT NULL,
    deactivated_count integer DEFAULT 0 NOT NULL,
    errors jsonb DEFAULT '[]'::jsonb NOT NULL,
    triggered_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: poi_categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.poi_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    slug text NOT NULL,
    label text NOT NULL,
    display_order integer DEFAULT 100 NOT NULL,
    is_protected boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    description text
);


--
-- Name: poi_engagement_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.poi_engagement_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    poi_key text NOT NULL,
    poi_type text NOT NULL,
    event_type text NOT NULL,
    anon_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT poi_engagement_events_event_type_check CHECK ((event_type = ANY (ARRAY['view'::text, 'share'::text, 'like'::text, 'dislike'::text]))),
    CONSTRAINT poi_engagement_events_poi_type_check CHECK ((poi_type = ANY (ARRAY['city_reference'::text, 'recommendation'::text, 'sigma_city_reference'::text, 'marketplace_link'::text])))
);


--
-- Name: poi_tags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.poi_tags (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    slug text NOT NULL,
    label text NOT NULL,
    category_id uuid NOT NULL,
    accepted_primary_types text[] DEFAULT '{}'::text[] NOT NULL,
    places_types text[] DEFAULT '{}'::text[] NOT NULL,
    query_variants text[] DEFAULT '{}'::text[] NOT NULL,
    min_reviews integer DEFAULT 150 NOT NULL,
    is_protected boolean DEFAULT false NOT NULL,
    display_order integer DEFAULT 100 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    full_name text,
    avatar_url text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    etiqueta_options text[] DEFAULT ARRAY['Check-In & Check-Out'::text, 'Recomendações Locais'::text, 'Informações do Espaço'::text] NOT NULL,
    onboarding_completed_at timestamp with time zone,
    cpf text,
    phone text,
    phone_country text,
    trade_name text,
    birth_date date,
    job_title text,
    assistant_auto_confirm boolean DEFAULT false NOT NULL
);


--
-- Name: COLUMN profiles.assistant_auto_confirm; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.profiles.assistant_auto_confirm IS 'Assistente do painel: quando true, a ação preparada é executada na hora, sem o cartão de confirmação. Preferência POR USUÁRIO (RLS de profiles), ligada/desligada pela própria conversa. Não amplia permissão: a gravação continua passando pela mesma server function e pelo mesmo RLS da tela.';


--
-- Name: properties; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.properties (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    slug text NOT NULL,
    name text NOT NULL,
    tagline text DEFAULT 'Check-In & Check-Out'::text,
    hero_image_url text,
    address text,
    maps_url text,
    lat double precision,
    lng double precision,
    city text,
    country text,
    checkin_time text DEFAULT '15:00'::text,
    checkout_time text DEFAULT '11:00'::text,
    lock_code text,
    gate_code text,
    address_note text,
    wifi_ssid text,
    wifi_password text,
    host_name text,
    host_phone text,
    access_mode public.access_mode DEFAULT 'public'::public.access_mode NOT NULL,
    pin_code text,
    pin_expires_at timestamp with time zone,
    default_language public.guide_language DEFAULT 'pt'::public.guide_language NOT NULL,
    published boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    gallery_images text[] DEFAULT '{}'::text[] NOT NULL,
    theme_images jsonb DEFAULT '{}'::jsonb NOT NULL,
    checkin_time_max text,
    checkout_time_min text,
    guide_theme text DEFAULT 'dark'::text NOT NULL,
    brand_name text,
    brand_logo_url text,
    checkin_instructions text,
    checkin_media jsonb DEFAULT '[]'::jsonb NOT NULL,
    gate_instructions text,
    gate_media jsonb DEFAULT '[]'::jsonb NOT NULL,
    gate_video_url text,
    checkout_instructions text,
    lock_instructions text,
    lock_video_url text,
    lock_media jsonb DEFAULT '[]'::jsonb NOT NULL,
    marketplace_links jsonb DEFAULT '[]'::jsonb NOT NULL,
    garage_maps_url text,
    require_access_gate boolean DEFAULT true NOT NULL,
    checkin_note text,
    checkout_note text,
    access_codes_pin text,
    gate_label text,
    lock_label text,
    house_rules text,
    state text,
    sigma_pack_city_key text,
    sigma_pack_activated_at timestamp with time zone,
    sigma_pack_snapshot jsonb,
    collect_arrival_time text DEFAULT 'off'::text NOT NULL,
    collect_vehicles text DEFAULT 'off'::text NOT NULL,
    vehicles_max integer DEFAULT 2 NOT NULL,
    collect_document text DEFAULT 'off'::text NOT NULL,
    document_scope text DEFAULT 'main'::text NOT NULL,
    portaria_email text,
    airbnb_ical_url text,
    airbnb_ical_last_sync_at timestamp with time zone,
    airbnb_ical_last_error text,
    airbnb_listing_url text,
    owner_contact_id uuid,
    airbnb_ical_url_2 text,
    property_type_id uuid,
    guide_created boolean DEFAULT false NOT NULL,
    cleaning_price_normal_cents integer,
    cleaning_price_full_cents integer,
    cleaning_duration_minutes integer,
    cleaning_duration_normal_minutes integer,
    cleaning_duration_full_minutes integer,
    airbnb_listing_last_synced_at timestamp with time zone,
    airbnb_listing_last_error text,
    airbnb_listing_last_sync_note text,
    airbnb_rating numeric(3,2),
    airbnb_guest_count smallint,
    airbnb_bedroom_count smallint,
    airbnb_bed_count smallint,
    airbnb_bathroom_count numeric(3,1),
    airbnb_description_full text,
    airbnb_rooms_beds jsonb,
    airbnb_amenities jsonb,
    airbnb_house_rules text,
    airbnb_cancellation_policy text,
    airbnb_safety_info text,
    short_description text,
    ai_evaluation_target boolean DEFAULT false NOT NULL,
    in_condominium boolean DEFAULT false NOT NULL,
    apartment_number text,
    apartment_floor text,
    parking_spots text[] DEFAULT '{}'::text[] NOT NULL,
    has_elevator boolean,
    archived_at timestamp with time zone,
    sync_dismissed_at timestamp with time zone,
    airbnb_instant_booking boolean,
    airbnb_cancellation_category text,
    CONSTRAINT properties_collect_arrival_time_check CHECK ((collect_arrival_time = ANY (ARRAY['off'::text, 'optional'::text, 'required'::text]))),
    CONSTRAINT properties_collect_document_check CHECK ((collect_document = ANY (ARRAY['off'::text, 'optional'::text, 'required'::text]))),
    CONSTRAINT properties_collect_vehicles_check CHECK ((collect_vehicles = ANY (ARRAY['off'::text, 'optional'::text, 'required'::text]))),
    CONSTRAINT properties_document_scope_check CHECK ((document_scope = ANY (ARRAY['main'::text, 'all'::text]))),
    CONSTRAINT properties_guide_theme_check CHECK ((guide_theme = ANY (ARRAY['dark'::text, 'light'::text]))),
    CONSTRAINT properties_vehicles_max_check CHECK (((vehicles_max >= 0) AND (vehicles_max <= 10)))
);

ALTER TABLE ONLY public.properties REPLICA IDENTITY FULL;


--
-- Name: COLUMN properties.cleaning_price_normal_cents; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.properties.cleaning_price_normal_cents IS 'Valor fixo (centavos) cobrado por uma limpeza normal deste imóvel.';


--
-- Name: COLUMN properties.cleaning_price_full_cents; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.properties.cleaning_price_full_cents IS 'Valor fixo (centavos) cobrado por uma limpeza completa deste imóvel.';


--
-- Name: COLUMN properties.cleaning_duration_minutes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.properties.cleaning_duration_minutes IS 'Obsoleto — substituído por cleaning_duration_normal_minutes / cleaning_duration_full_minutes. Mantido apenas para não perder dados históricos.';


--
-- Name: COLUMN properties.cleaning_duration_normal_minutes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.properties.cleaning_duration_normal_minutes IS 'Tempo estimado (em minutos, múltiplos de 30) para uma limpeza normal deste imóvel.';


--
-- Name: COLUMN properties.cleaning_duration_full_minutes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.properties.cleaning_duration_full_minutes IS 'Tempo estimado (em minutos, múltiplos de 30) para uma limpeza completa deste imóvel.';


--
-- Name: COLUMN properties.ai_evaluation_target; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.properties.ai_evaluation_target IS 'Imóvel dedicado a testes da IA. A suíte semanal de avaliação roda contra os imóveis marcados aqui. Marque um imóvel SEM hóspedes — as execuções geram conversas e registros de teste.';


--
-- Name: COLUMN properties.sync_dismissed_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.properties.sync_dismissed_at IS 'Quando a pessoa escolheu NÃO sincronizar este imóvel com o Airbnb. Imóveis com valor aqui não entram em listUnsyncedProperties (aviso obrigatório/alerta).';


--
-- Name: property_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_assignments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    property_id uuid NOT NULL,
    user_id uuid NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.property_assignments REPLICA IDENTITY FULL;


--
-- Name: property_chat_conversations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_chat_conversations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    guest_session_id text NOT NULL,
    guest_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    last_message_at timestamp with time zone DEFAULT now() NOT NULL,
    status public.chat_conversation_status DEFAULT 'ai'::public.chat_conversation_status NOT NULL,
    assigned_to uuid,
    handoff_reason text,
    handoff_urgency text,
    handoff_at timestamp with time zone,
    resolved_at timestamp with time zone,
    ai_paused boolean DEFAULT false NOT NULL,
    claim_requested_by uuid,
    claim_requested_at timestamp with time zone,
    last_reminder_at timestamp with time zone,
    last_guest_followup_at timestamp with time zone,
    paused_until timestamp with time zone,
    ai_reply_due_at timestamp with time zone,
    ai_reply_ctx jsonb,
    reservation_id uuid,
    handoff_reminded_at timestamp with time zone,
    handoff_escalated_at timestamp with time zone
);

ALTER TABLE ONLY public.property_chat_conversations REPLICA IDENTITY FULL;


--
-- Name: COLUMN property_chat_conversations.last_guest_followup_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.property_chat_conversations.last_guest_followup_at IS 'Última vez que a IA voltou sozinha para acompanhar um caso aberto com o hóspede. Segura o ritmo: no máximo um acompanhamento por dia.';


--
-- Name: COLUMN property_chat_conversations.paused_until; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.property_chat_conversations.paused_until IS 'Até quando a IA fica em silêncio nesta conversa. Passou desse horário, ela volta sozinha (expiração preguiçosa, lida no uso). NULL com ai_paused=true = pausa sem prazo (legado ou decisão explícita).';


--
-- Name: COLUMN property_chat_conversations.handoff_reminded_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.property_chat_conversations.handoff_reminded_at IS 'Vigia: 1º lembrete enviado à equipe (encaminhamento sem resposta).';


--
-- Name: COLUMN property_chat_conversations.handoff_escalated_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.property_chat_conversations.handoff_escalated_at IS 'Vigia: 2º aviso (escalonamento) enviado à equipe.';


--
-- Name: property_chat_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_chat_messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    conversation_id uuid NOT NULL,
    role text NOT NULL,
    content text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    sender_type public.chat_sender_type DEFAULT 'ai'::public.chat_sender_type NOT NULL,
    sender_user_id uuid,
    is_internal_note boolean DEFAULT false NOT NULL,
    attachment_path text,
    attachment_type text,
    attachment_mime text,
    attachment_duration_ms integer,
    attachment_size_bytes integer,
    attachment_name text,
    channel text DEFAULT 'web'::text NOT NULL,
    external_id text,
    delivery_status text,
    sent_via_number text,
    edited_at timestamp with time zone,
    attachment_transcript text,
    ai_tokens_in integer,
    ai_tokens_out integer,
    ai_cost_usd numeric(12,6),
    ai_models jsonb,
    guide_context jsonb,
    CONSTRAINT property_chat_messages_channel_check CHECK ((channel = ANY (ARRAY['web'::text, 'whatsapp'::text, 'airbnb'::text]))),
    CONSTRAINT property_chat_messages_delivery_status_check CHECK ((delivery_status = ANY (ARRAY['queued'::text, 'sent'::text, 'delivered'::text, 'read'::text, 'failed'::text]))),
    CONSTRAINT property_chat_messages_guide_context_check CHECK (((guide_context IS NULL) OR ((jsonb_typeof(guide_context) = 'object'::text) AND (guide_context ? 'kind'::text) AND ((guide_context ->> 'kind'::text) = 'city_event'::text) AND (pg_column_size(guide_context) <= 2048)))),
    CONSTRAINT property_chat_messages_role_check CHECK ((role = ANY (ARRAY['user'::text, 'assistant'::text, 'system'::text])))
);

ALTER TABLE ONLY public.property_chat_messages REPLICA IDENTITY FULL;


--
-- Name: COLUMN property_chat_messages.attachment_transcript; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.property_chat_messages.attachment_transcript IS 'Transcrição do áudio/vídeo do anexo. É por ela que a IA "ouve" a conversa: entra no histórico como texto.';


--
-- Name: COLUMN property_chat_messages.guide_context; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.property_chat_messages.guide_context IS 'Evento da página principal do Guia Digital que abriu o chat, conferido pelo servidor: {kind, id, name, type, category}.';


--
-- Name: property_checkout_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_checkout_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    label text NOT NULL,
    "position" integer DEFAULT 0 NOT NULL
);


--
-- Name: property_daily_tips; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_daily_tips (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    date date NOT NULL,
    content jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: property_details; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_details (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    owner_id uuid NOT NULL,
    title text,
    content text DEFAULT ''::text NOT NULL,
    images jsonb DEFAULT '[]'::jsonb NOT NULL,
    source text DEFAULT 'text'::text NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: property_emergency_contacts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_emergency_contacts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    label text NOT NULL,
    number text NOT NULL,
    "position" integer DEFAULT 0 NOT NULL
);


--
-- Name: property_faqs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_faqs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    question text NOT NULL,
    answer text NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    tags text[] DEFAULT '{}'::text[] NOT NULL
);


--
-- Name: property_listing_raw_data; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_listing_raw_data (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    owner_id uuid NOT NULL,
    source text DEFAULT 'channex_airbnb'::text NOT NULL,
    channex_channel_id text,
    channex_property_id text,
    channex_room_type_id text,
    channex_rate_plan_id text,
    airbnb_listing_id text NOT NULL,
    listing_meta jsonb DEFAULT '{}'::jsonb NOT NULL,
    raw_settings jsonb DEFAULT '{}'::jsonb NOT NULL,
    normalized jsonb DEFAULT '{}'::jsonb NOT NULL,
    synced_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    airbnb_ai_enabled boolean DEFAULT true NOT NULL,
    airbnb_ai_toggled_at timestamp with time zone,
    airbnb_ai_toggled_by uuid,
    sync_paused_at timestamp with time zone,
    paused_reason text,
    chat_pending_at timestamp with time zone,
    chat_pending_error text,
    not_found_at timestamp with time zone,
    ai_daily_cost_limit_usd numeric,
    CONSTRAINT property_listing_raw_data_ai_daily_cost_limit_chk CHECK (((ai_daily_cost_limit_usd IS NULL) OR (ai_daily_cost_limit_usd > (0)::numeric))),
    CONSTRAINT property_listing_raw_data_paused_reason_check CHECK ((paused_reason = ANY (ARRAY['manual'::text, 'account_disconnected'::text])))
);


--
-- Name: property_manual_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_manual_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    title text NOT NULL,
    description text,
    body text,
    "position" integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    images text[] DEFAULT '{}'::text[] NOT NULL
);


--
-- Name: property_owners; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_owners (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_owner_id uuid NOT NULL,
    name text NOT NULL,
    trade_name text,
    doc_type text DEFAULT 'cpf'::text NOT NULL,
    doc text,
    email text,
    phone text,
    phone_country text DEFAULT 'BR'::text,
    address text,
    city text,
    state text,
    notes text,
    status text DEFAULT 'active'::text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    person_type text DEFAULT 'pf'::text NOT NULL,
    birth_date date,
    cep text,
    district text,
    created_via text DEFAULT 'manual'::text NOT NULL,
    status_changed_at timestamp with time zone,
    contract_start date,
    contract_end date
);

ALTER TABLE ONLY public.property_owners FORCE ROW LEVEL SECURITY;


--
-- Name: property_playbook_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_playbook_entries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    field_key text NOT NULL,
    value text,
    note text,
    custom_label text,
    custom_audience text,
    section_num smallint,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT property_playbook_entries_custom_audience_check CHECK (((custom_audience IS NULL) OR (custom_audience = ANY (ARRAY['G'::text, 'P'::text, 'I'::text])))),
    CONSTRAINT property_playbook_entries_section_num_check CHECK (((section_num IS NULL) OR ((section_num >= 1) AND (section_num <= 5))))
);


--
-- Name: property_providers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_providers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_owner_id uuid NOT NULL,
    property_id uuid NOT NULL,
    provider_id uuid NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: property_rec_exclusions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_rec_exclusions (
    property_id uuid NOT NULL,
    scope text DEFAULT 'nearby'::text NOT NULL,
    place_id text NOT NULL,
    excluded_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: property_recommendations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_recommendations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    scope public.rec_scope NOT NULL,
    type public.rec_type NOT NULL,
    name text NOT NULL,
    category text,
    rating numeric(2,1),
    distance_text text,
    distance_meters integer,
    drive_minutes integer,
    note text,
    image_url text,
    maps_url text,
    place_id text,
    "position" integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    user_ratings_total integer,
    walk_minutes integer,
    opening_hours text[],
    last_synced_at timestamp with time zone,
    distance_kind text,
    CONSTRAINT property_recommendations_distance_kind_check CHECK (((distance_kind IS NULL) OR (distance_kind = ANY (ARRAY['route'::text, 'straight_line'::text]))))
);

ALTER TABLE ONLY public.property_recommendations REPLICA IDENTITY FULL;


--
-- Name: COLUMN property_recommendations.distance_kind; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.property_recommendations.distance_kind IS 'Procedência de distance_meters: route (trajeto do Google Maps, gravado pela sincronização do servidor), straight_line (linha reta, rota indisponível) ou NULL (não confirmada).';


--
-- Name: property_reservations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_reservations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    source text DEFAULT 'airbnb'::text NOT NULL,
    external_uid text NOT NULL,
    checkin_date date NOT NULL,
    checkout_date date NOT NULL,
    raw_summary text,
    guest_hint text,
    reservation_url text,
    status text DEFAULT 'confirmed'::text NOT NULL,
    synced_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    feed_index smallint DEFAULT 0 NOT NULL,
    guest_contacts jsonb DEFAULT '{}'::jsonb NOT NULL,
    amount numeric,
    currency text,
    ota_commission numeric,
    payment_collect text,
    payment_type text,
    ota_name text,
    occupancy jsonb,
    daily_rates jsonb,
    raw_payload jsonb,
    booking_modality text,
    cancellation_policy_category text,
    cancellation_policy_id text,
    is_non_refundable boolean DEFAULT false NOT NULL,
    is_humanitarian_stay boolean DEFAULT false NOT NULL,
    listing_base_price numeric(12,2),
    cleaning_fee numeric(12,2),
    channel_host_fee numeric(12,2),
    cohost_payout numeric(12,2),
    financial_breakdown jsonb,
    net_total numeric(12,2),
    host_net_payout numeric(12,2),
    ota_reservation jsonb,
    ota_reservation_at timestamp with time zone,
    ota_reservation_facts jsonb,
    ota_reservation_restricted jsonb,
    ota_reviews jsonb,
    CONSTRAINT property_reservations_booking_modality_check CHECK ((booking_modality = ANY (ARRAY['instant_book'::text, 'request_to_book'::text])))
);

ALTER TABLE ONLY public.property_reservations REPLICA IDENTITY FULL;


--
-- Name: COLUMN property_reservations.ota_reservation; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.property_reservations.ota_reservation IS 'Reserva completa do Airbnb pelo proxy da Channex (bruta). Nunca lida pela IA de atendimento.';


--
-- Name: COLUMN property_reservations.ota_reservation_facts; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.property_reservations.ota_reservation_facts IS 'Fatos da estadia classificados na importação (reservation-dynamic-facts.ts): o que a IA lê.';


--
-- Name: COLUMN property_reservations.ota_reservation_restricted; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.property_reservations.ota_reservation_restricted IS 'Credenciais (equipe) e valores (financeiro) da reserva. Bloqueio permanente para a IA.';


--
-- Name: COLUMN property_reservations.ota_reviews; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.property_reservations.ota_reviews IS 'Avaliações da estadia por id (hóspede e anfitrião), objeto completo da Channex. Nunca lida pela IA de atendimento.';


--
-- Name: property_slug_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_slug_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    old_slug text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: property_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_types (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_owner_id uuid NOT NULL,
    slug text NOT NULL,
    label text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: propriedades; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.propriedades (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nome text NOT NULL,
    channex_listing_id text,
    channex_property_id uuid,
    channex_room_type_id uuid,
    channex_rate_plan_id uuid,
    status text DEFAULT 'pendente'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: provider_categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.provider_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_owner_id uuid NOT NULL,
    slug text NOT NULL,
    label text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: public_rate_hits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.public_rate_hits (
    key text NOT NULL,
    window_start timestamp with time zone DEFAULT now() NOT NULL,
    count integer DEFAULT 0 NOT NULL
);


--
-- Name: push_subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.push_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    endpoint text NOT NULL,
    p256dh text NOT NULL,
    auth text NOT NULL,
    user_agent text,
    enabled boolean DEFAULT true NOT NULL,
    sound_enabled boolean DEFAULT true NOT NULL,
    quiet_hours_start smallint,
    quiet_hours_end smallint,
    last_used_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: recs_category_repair_20260924; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recs_category_repair_20260924 (
    tbl text NOT NULL,
    row_id uuid NOT NULL,
    old_category text,
    new_category text,
    repaired_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: recs_dedupe_backup_20260924; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recs_dedupe_backup_20260924 (
    row_data jsonb NOT NULL,
    removed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: recs_orphan_cleanup_20260924; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recs_orphan_cleanup_20260924 (
    row_data jsonb NOT NULL,
    removed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: recs_radius_cleanup_20260924; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recs_radius_cleanup_20260924 (
    row_data jsonb NOT NULL,
    distance_m double precision,
    removed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: reservas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reservas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    propriedade_id uuid,
    codigo_reserva_channex text NOT NULL,
    channex_booking_id uuid,
    channex_revision_id uuid,
    channex_room_type_id uuid,
    channex_rate_plan_id uuid,
    nome_hospede text,
    email_hospede text,
    data_checkin date,
    data_checkout date,
    valor_total numeric(12,2),
    moeda text,
    status text DEFAULT 'new'::text NOT NULL,
    ota_name text,
    payload jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: reservation_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reservation_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    log_id uuid,
    reservation_id uuid,
    kind text NOT NULL,
    detail jsonb DEFAULT '{}'::jsonb NOT NULL,
    actor_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: reservation_group_votes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reservation_group_votes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    checkin_date date NOT NULL,
    checkout_date date NOT NULL,
    guest_name text NOT NULL,
    normalized_name text NOT NULL,
    vote text NOT NULL,
    voted_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT reservation_group_votes_vote_check CHECK ((vote = ANY (ARRAY['individual'::text, 'group'::text])))
);


--
-- Name: reservation_records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reservation_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    log_id uuid,
    reservation_id uuid,
    kind text NOT NULL,
    storage_path text,
    mime text,
    size_bytes bigint,
    duration_ms integer,
    file_name text,
    body text,
    card_mode text,
    created_by uuid,
    created_by_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    category text DEFAULT 'other'::text NOT NULL,
    task_id uuid,
    is_resolution boolean DEFAULT false NOT NULL,
    group_id uuid,
    situation_id uuid,
    CONSTRAINT reservation_records_card_mode_check CHECK ((card_mode = ANY (ARRAY['checkin'::text, 'checkout'::text, 'stay'::text, 'cleaning'::text, 'done'::text, 'no_show'::text]))),
    CONSTRAINT reservation_records_category_check CHECK ((category = ANY (ARRAY['forgotten'::text, 'cleaning'::text, 'damage'::text, 'incident'::text, 'cleaning_audit'::text, 'maintenance'::text, 'other'::text]))),
    CONSTRAINT reservation_records_content_chk CHECK (((storage_path IS NOT NULL) OR (body IS NOT NULL))),
    CONSTRAINT reservation_records_kind_check CHECK ((kind = ANY (ARRAY['photo'::text, 'video'::text, 'audio'::text, 'file'::text, 'note'::text])))
);

ALTER TABLE ONLY public.reservation_records REPLICA IDENTITY FULL;


--
-- Name: COLUMN reservation_records.group_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.reservation_records.group_id IS 'Situação a que a mídia pertence. A linha com id = group_id é a principal: guarda título/descrição (body) e a pendência.';


--
-- Name: reservation_records_trash; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reservation_records_trash (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid NOT NULL,
    records jsonb NOT NULL,
    tasks jsonb DEFAULT '[]'::jsonb NOT NULL,
    storage_paths text[] DEFAULT '{}'::text[] NOT NULL,
    deleted_by uuid,
    deleted_at timestamp with time zone DEFAULT now() NOT NULL,
    purge_at timestamp with time zone DEFAULT (now() + '30 days'::interval) NOT NULL
);


--
-- Name: service_providers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.service_providers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_owner_id uuid NOT NULL,
    member_user_id uuid,
    name text NOT NULL,
    trade_name text,
    category text DEFAULT 'outros'::text NOT NULL,
    doc_type text DEFAULT 'cpf'::text NOT NULL,
    doc text,
    email text,
    phone text,
    phone_country text DEFAULT 'BR'::text,
    address text,
    city text,
    state text,
    hourly_rate_cents integer,
    notes text,
    status text DEFAULT 'active'::text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    person_type text DEFAULT 'pf'::text NOT NULL,
    birth_date date,
    cep text,
    district text,
    created_via text DEFAULT 'manual'::text NOT NULL,
    status_changed_at timestamp with time zone,
    categories text[] DEFAULT '{}'::text[] NOT NULL,
    contract_start date,
    contract_end date
);

ALTER TABLE ONLY public.service_providers FORCE ROW LEVEL SECURITY;


--
-- Name: service_situations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.service_situations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_owner_id uuid NOT NULL,
    name text NOT NULL,
    detail text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT service_situations_detail_check CHECK (((detail IS NULL) OR (char_length(detail) <= 300))),
    CONSTRAINT service_situations_name_check CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 60)))
);


--
-- Name: sigma_city_faqs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sigma_city_faqs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    city_key text NOT NULL,
    question text NOT NULL,
    answer text NOT NULL,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: sigma_city_marketplace; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sigma_city_marketplace (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    city_key text NOT NULL,
    label text NOT NULL,
    url text NOT NULL,
    description text,
    "position" integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: sigma_city_packs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sigma_city_packs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    city_key text NOT NULL,
    city_label text NOT NULL,
    country text,
    cover_url text,
    is_published boolean DEFAULT false NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: sigma_city_recommendations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sigma_city_recommendations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    city_key text NOT NULL,
    type text NOT NULL,
    name text NOT NULL,
    category text,
    rating numeric,
    user_ratings_total integer,
    note text,
    image_url text,
    maps_url text,
    place_id text,
    address text,
    lat double precision,
    lng double precision,
    opening_hours text[],
    "position" integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: stakeholder_activities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stakeholder_activities (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_owner_id uuid NOT NULL,
    stakeholder_type text NOT NULL,
    stakeholder_id uuid NOT NULL,
    property_id uuid,
    title text NOT NULL,
    description text,
    status text DEFAULT 'todo'::text NOT NULL,
    priority text DEFAULT 'normal'::text NOT NULL,
    due_date date,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: stakeholder_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stakeholder_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_owner_id uuid NOT NULL,
    stakeholder_type text NOT NULL,
    stakeholder_id uuid NOT NULL,
    kind text DEFAULT 'note'::text NOT NULL,
    message text NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: stakeholder_link_aliases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stakeholder_link_aliases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_owner_id uuid NOT NULL,
    alias_kind text NOT NULL,
    alias_value text NOT NULL,
    stakeholder_type text NOT NULL,
    stakeholder_id uuid NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT stakeholder_link_aliases_alias_kind_check CHECK ((alias_kind = ANY (ARRAY['email'::text, 'domain'::text, 'doc'::text, 'name'::text, 'event'::text, 'title'::text, 'keyword'::text]))),
    CONSTRAINT stakeholder_link_aliases_stakeholder_type_check CHECK ((stakeholder_type = ANY (ARRAY['owner'::text, 'provider'::text])))
);


--
-- Name: subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    product_id text NOT NULL,
    price_id text NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    current_period_start timestamp with time zone,
    current_period_end timestamp with time zone,
    cancel_at_period_end boolean DEFAULT false,
    environment text DEFAULT 'sandbox'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    trial_ends_at timestamp with time zone,
    admin_notes text,
    is_manual boolean DEFAULT false NOT NULL,
    max_guides_override integer,
    billing_paused boolean DEFAULT false NOT NULL,
    stripe_subscription_id text,
    stripe_customer_id text,
    listing_quantity integer
);


--
-- Name: COLUMN subscriptions.max_guides_override; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.subscriptions.max_guides_override IS 'When set, overrides PLANS[plan].maxGuides for this subscription. Used for custom Enterprise contracts.';


--
-- Name: COLUMN subscriptions.billing_paused; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.subscriptions.billing_paused IS 'Cobrança pausada na Stripe (conta com zero anúncios ativos) ou pausa manual.';


--
-- Name: COLUMN subscriptions.stripe_subscription_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.subscriptions.stripe_subscription_id IS 'Assinatura na Stripe (null = liberação manual do admin).';


--
-- Name: COLUMN subscriptions.listing_quantity; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.subscriptions.listing_quantity IS 'Quantidade cobrada na Stripe (anúncios conectados ativos; nunca 0).';


--
-- Name: suppressed_emails; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.suppressed_emails (
    id bigint NOT NULL
);


--
-- Name: suppressed_emails_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.suppressed_emails_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: suppressed_emails_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.suppressed_emails_id_seq OWNED BY public.suppressed_emails.id;


--
-- Name: task_completions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.task_completions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    task_id uuid NOT NULL,
    log_id uuid,
    reservation_id uuid,
    completed_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_by uuid,
    amount_spent_cents integer,
    resolved_by_provider_id uuid,
    resolution_note text,
    amount_due_cents integer,
    resolution_received boolean DEFAULT false NOT NULL,
    cost_payer text,
    cost_payer_id uuid,
    paid_by text,
    paid_by_id uuid,
    amount_paid_cents integer,
    difference_cents integer,
    difference_to text,
    difference_to_id uuid,
    CONSTRAINT task_completions_amount_due_cents_check CHECK (((amount_due_cents IS NULL) OR (amount_due_cents >= 0))),
    CONSTRAINT task_completions_amount_paid_cents_check CHECK (((amount_paid_cents IS NULL) OR (amount_paid_cents >= 0))),
    CONSTRAINT task_completions_amount_spent_cents_check CHECK (((amount_spent_cents IS NULL) OR (amount_spent_cents >= 0))),
    CONSTRAINT task_completions_cost_payer_check CHECK (((cost_payer IS NULL) OR (cost_payer = ANY (ARRAY['company'::text, 'owner'::text, 'provider'::text, 'guest'::text])))),
    CONSTRAINT task_completions_difference_to_check CHECK (((difference_to IS NULL) OR (difference_to = ANY (ARRAY['company'::text, 'owner'::text, 'provider'::text, 'guest'::text])))),
    CONSTRAINT task_completions_paid_by_check CHECK (((paid_by IS NULL) OR (paid_by = ANY (ARRAY['company'::text, 'owner'::text, 'provider'::text, 'guest'::text])))),
    CONSTRAINT task_completions_target_check CHECK (((log_id IS NOT NULL) OR (reservation_id IS NOT NULL)))
);

ALTER TABLE ONLY public.task_completions REPLICA IDENTITY FULL;


--
-- Name: task_recurrences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.task_recurrences (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_owner_id uuid NOT NULL,
    property_id uuid NOT NULL,
    category text NOT NULL,
    title text NOT NULL,
    description text,
    unit text NOT NULL,
    interval_n integer DEFAULT 1 NOT NULL,
    anchor_day integer NOT NULL,
    start_date date NOT NULL,
    next_date date,
    ends_on date,
    in_cleaning_checklist boolean DEFAULT false NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    series_key uuid,
    CONSTRAINT task_recurrences_anchor_day_check CHECK (((anchor_day >= 1) AND (anchor_day <= 31))),
    CONSTRAINT task_recurrences_category_check CHECK ((category = ANY (ARRAY['maintenance'::text, 'cleaning'::text]))),
    CONSTRAINT task_recurrences_interval_n_check CHECK (((interval_n >= 1) AND (interval_n <= 365))),
    CONSTRAINT task_recurrences_status_check CHECK ((status = ANY (ARRAY['active'::text, 'paused'::text, 'ended'::text]))),
    CONSTRAINT task_recurrences_title_check CHECK (((char_length(title) >= 1) AND (char_length(title) <= 50))),
    CONSTRAINT task_recurrences_unit_check CHECK ((unit = ANY (ARRAY['day'::text, 'week'::text, 'month'::text, 'year'::text])))
);


--
-- Name: tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_owner_id uuid NOT NULL,
    property_id uuid,
    owner_contact_id uuid,
    log_id uuid,
    reservation_id uuid,
    title text NOT NULL,
    description text,
    category text DEFAULT 'other'::text NOT NULL,
    priority text DEFAULT 'medium'::text NOT NULL,
    due_date date,
    show_in_cleaning boolean DEFAULT false NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    completed_at timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    amount_spent_cents integer,
    recurrence_days integer,
    resolved_by_provider_id uuid,
    resolution_note text,
    cost_payer text,
    cost_payer_id uuid,
    paid_by text,
    paid_by_id uuid,
    amount_paid_cents integer,
    amount_due_cents integer,
    resolution_received boolean DEFAULT false NOT NULL,
    difference_cents integer,
    difference_to text,
    difference_to_id uuid,
    situation text,
    recurrence_id uuid,
    auto_link_checkout boolean DEFAULT false NOT NULL,
    provider_report_status text,
    provider_report_amount_cents integer,
    provider_report_note text,
    provider_report_by uuid,
    provider_report_by_name text,
    provider_report_at timestamp with time zone,
    CONSTRAINT tasks_amount_due_cents_check CHECK (((amount_due_cents IS NULL) OR (amount_due_cents >= 0))),
    CONSTRAINT tasks_amount_spent_cents_check CHECK (((amount_spent_cents IS NULL) OR (amount_spent_cents >= 0))),
    CONSTRAINT tasks_category_check CHECK ((category = ANY (ARRAY['maintenance'::text, 'financial'::text, 'guest_request'::text, 'purchase'::text, 'inspection'::text, 'cleaning'::text, 'other'::text]))),
    CONSTRAINT tasks_cost_payer_check CHECK (((cost_payer IS NULL) OR (cost_payer = ANY (ARRAY['company'::text, 'owner'::text, 'provider'::text, 'guest'::text])))),
    CONSTRAINT tasks_difference_to_check CHECK (((difference_to IS NULL) OR (difference_to = ANY (ARRAY['company'::text, 'owner'::text, 'provider'::text, 'guest'::text])))),
    CONSTRAINT tasks_link_required CHECK (((property_id IS NOT NULL) OR (owner_contact_id IS NOT NULL))),
    CONSTRAINT tasks_paid_by_check CHECK (((paid_by IS NULL) OR (paid_by = ANY (ARRAY['company'::text, 'owner'::text, 'provider'::text, 'guest'::text])))),
    CONSTRAINT tasks_priority_check CHECK ((priority = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text]))),
    CONSTRAINT tasks_provider_report_amount_cents_check CHECK (((provider_report_amount_cents IS NULL) OR (provider_report_amount_cents >= 0))),
    CONSTRAINT tasks_provider_report_status_check CHECK ((provider_report_status = ANY (ARRAY['resolved'::text, 'failed'::text]))),
    CONSTRAINT tasks_recurrence_days_check CHECK (((recurrence_days IS NULL) OR (recurrence_days > 0))),
    CONSTRAINT tasks_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'done'::text, 'canceled'::text])))
);

ALTER TABLE ONLY public.tasks REPLICA IDENTITY FULL;


--
-- Name: COLUMN tasks.cost_payer; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.tasks.cost_payer IS 'Responsável pela despesa: quem a conta será cobrada (company/owner/provider/guest). Não é quem executou nem quem pagou de fato.';


--
-- Name: COLUMN tasks.cost_payer_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.tasks.cost_payer_id IS 'Id do proprietário (property_owners) ou do prestador (service_providers) quando cost_payer não é company.';


--
-- Name: COLUMN tasks.paid_by; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.tasks.paid_by IS 'Quem pagou de fato (company/owner/provider/guest) — pode divergir do responsável (cost_payer): a empresa pode adiantar e cobrar depois, por exemplo.';


--
-- Name: COLUMN tasks.paid_by_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.tasks.paid_by_id IS 'Id do proprietário (property_owners) ou do prestador (service_providers) quando paid_by não é company nem guest.';


--
-- Name: COLUMN tasks.amount_paid_cents; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.tasks.amount_paid_cents IS 'Valor efetivamente pago (pode ser menor que amount_spent_cents — a "Valor da Resolução" — em caso de pagamento parcial).';


--
-- Name: user_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    role public.app_role NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: whatsapp_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.whatsapp_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    name text NOT NULL,
    language text DEFAULT 'pt_BR'::text NOT NULL,
    category text DEFAULT 'utility'::text NOT NULL,
    body text NOT NULL,
    variables jsonb DEFAULT '[]'::jsonb NOT NULL,
    sinch_template_id text,
    status text DEFAULT 'pending'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT whatsapp_templates_category_check CHECK ((category = ANY (ARRAY['welcome'::text, 'checkin'::text, 'checkout'::text, 'alert'::text, 'utility'::text, 'marketing'::text]))),
    CONSTRAINT whatsapp_templates_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])))
);


--
-- Name: messages; Type: TABLE; Schema: realtime; Owner: -
--

CREATE TABLE realtime.messages (
    id bigint NOT NULL,
    topic text,
    extension text,
    payload jsonb,
    event text,
    private boolean,
    inserted_at timestamp with time zone DEFAULT now()
);


--
-- Name: messages_id_seq; Type: SEQUENCE; Schema: realtime; Owner: -
--

CREATE SEQUENCE realtime.messages_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: messages_id_seq; Type: SEQUENCE OWNED BY; Schema: realtime; Owner: -
--

ALTER SEQUENCE realtime.messages_id_seq OWNED BY realtime.messages.id;


--
-- Name: buckets; Type: TABLE; Schema: storage; Owner: -
--

CREATE TABLE storage.buckets (
    id text NOT NULL,
    name text,
    owner uuid,
    public boolean DEFAULT false,
    file_size_limit bigint,
    allowed_mime_types text[],
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone
);


--
-- Name: objects; Type: TABLE; Schema: storage; Owner: -
--

CREATE TABLE storage.objects (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    bucket_id text,
    name text,
    owner uuid,
    owner_id text,
    metadata jsonb,
    path_tokens text[],
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone,
    last_accessed_at timestamp with time zone,
    version text
);


--
-- Name: secrets; Type: TABLE; Schema: vault; Owner: -
--

CREATE TABLE vault.secrets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text,
    secret text,
    description text
);


--
-- Name: decrypted_secrets; Type: VIEW; Schema: vault; Owner: -
--

CREATE VIEW vault.decrypted_secrets AS
 SELECT id,
    name,
    secret AS decrypted_secret,
    description
   FROM vault.secrets;


--
-- Name: job jobid; Type: DEFAULT; Schema: cron; Owner: -
--

ALTER TABLE ONLY cron.job ALTER COLUMN jobid SET DEFAULT nextval('cron.job_jobid_seq'::regclass);


--
-- Name: job_run_details runid; Type: DEFAULT; Schema: cron; Owner: -
--

ALTER TABLE ONLY cron.job_run_details ALTER COLUMN runid SET DEFAULT nextval('cron.job_run_details_runid_seq'::regclass);


--
-- Name: email_send_log id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_send_log ALTER COLUMN id SET DEFAULT nextval('public.email_send_log_id_seq'::regclass);


--
-- Name: email_send_state id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_send_state ALTER COLUMN id SET DEFAULT nextval('public.email_send_state_id_seq'::regclass);


--
-- Name: email_unsubscribe_tokens id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_unsubscribe_tokens ALTER COLUMN id SET DEFAULT nextval('public.email_unsubscribe_tokens_id_seq'::regclass);


--
-- Name: suppressed_emails id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppressed_emails ALTER COLUMN id SET DEFAULT nextval('public.suppressed_emails_id_seq'::regclass);


--
-- Name: messages id; Type: DEFAULT; Schema: realtime; Owner: -
--

ALTER TABLE ONLY realtime.messages ALTER COLUMN id SET DEFAULT nextval('realtime.messages_id_seq'::regclass);


--
-- Data for Name: users; Type: TABLE DATA; Schema: auth; Owner: -
--

COPY auth.users (id, email, phone, raw_user_meta_data, raw_app_meta_data, created_at, updated_at, last_sign_in_at, email_confirmed_at, banned_until, deleted_at, is_anonymous, is_sso_user, confirmed_at) FROM stdin;
\.


--
-- Data for Name: job; Type: TABLE DATA; Schema: cron; Owner: -
--

COPY cron.job (jobid, schedule, command, nodename, nodeport, database, username, active, jobname) FROM stdin;
5	*/30 * * * *	\n  SELECT net.http_post(\n    url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron.sync-airbnb-ical',\n    headers := jsonb_build_object(\n      'Content-Type', 'application/json',\n      'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRwb2l4bnVtZ2F3a2NhdmlsendvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEyMDMzODIsImV4cCI6MjA5Njc3OTM4Mn0.d_ymwSgErCuS1xm7y6yz1zONKFK1lJP5S56lWScA0EE'\n    ),\n    body := '{}'::jsonb\n  );\n  	\N	\N	\N	\N	t	sync-airbnb-ical
9	0 7 * * *	\n  SELECT net.http_post(\n    url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/evaluation-suite',\n    headers := jsonb_build_object(\n      'Content-Type', 'application/json',\n      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')\n    ),\n    body := '{}'::jsonb\n  ) AS request_id;\n  	\N	\N	\N	\N	t	ai-evaluation-suite-daily
13	0 2 * * *	\n  SELECT net.http_post(\n    url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/refresh-airbnb-listings',\n    headers := jsonb_build_object(\n      'Content-Type', 'application/json',\n      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')\n    ),\n    body := '{"limit": 100}'::jsonb\n  ) AS request_id;\n  	\N	\N	\N	\N	t	refresh-airbnb-listings-daily
14	*/5 * * * *	\n  SELECT net.http_post(\n    url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/auto-checkout',\n    headers := jsonb_build_object(\n      'Content-Type', 'application/json',\n      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')\n    ),\n    body := '{}'::jsonb,\n    timeout_milliseconds := 30000\n  ) AS request_id;\n  	\N	\N	\N	\N	t	auto-checkout-scan
15	17 * * * *	\n  SELECT net.http_post(\n    url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/reindex-system-knowledge',\n    headers := jsonb_build_object(\n      'Content-Type', 'application/json',\n      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')\n    ),\n    body := '{}'::jsonb,\n    timeout_milliseconds := 120000\n  ) AS request_id;\n  	\N	\N	\N	\N	t	reindex-system-knowledge
18	*/15 * * * *	SELECT net.http_post(\n          url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/conversation-reminders',\n          headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',NULL),\n          body := '{}'::jsonb,\n          timeout_milliseconds := 30000\n        ) AS request_id;	\N	\N	\N	\N	t	conversation-reminders-15min
19	*/30 * * * *	SELECT net.http_post(\n          url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/ops-push',\n          headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',NULL),\n          body := '{}'::jsonb,\n          timeout_milliseconds := 30000\n        ) AS request_id;	\N	\N	\N	\N	t	ops-push-scan
20	*/30 * * * *	SELECT net.http_post(\n          url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/sync-airbnb-ical',\n          headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',NULL),\n          body := '{}'::jsonb,\n          timeout_milliseconds := 60000\n        ) AS request_id;	\N	\N	\N	\N	t	sync-airbnb-ical-30min
21	0 * * * *	SELECT net.http_post(\n          url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/proactive-concierge',\n          headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',NULL),\n          body := '{}'::jsonb,\n          timeout_milliseconds := 120000\n        ) AS request_id;	\N	\N	\N	\N	t	proactive-concierge-hourly
22	25 * * * *	SELECT net.http_post(\n          url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/guest-followup',\n          headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',NULL),\n          body := '{}'::jsonb,\n          timeout_milliseconds := 120000\n        ) AS request_id;	\N	\N	\N	\N	t	guest-followup-hourly
23	0 5 * * *	SELECT net.http_post(\n          url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/learning-loop',\n          headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',NULL),\n          body := '{}'::jsonb,\n          timeout_milliseconds := 120000\n        ) AS request_id;	\N	\N	\N	\N	t	learning-loop-daily
24	0 6 * * *	SELECT net.http_post(\n          url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/refresh-recommendations',\n          headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',NULL),\n          body := '{}'::jsonb,\n          timeout_milliseconds := 120000\n        ) AS request_id;	\N	\N	\N	\N	t	refresh-guide-recommendations-daily
25	0 13 * * *	SELECT net.http_post(\n          url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/refresh-city-news',\n          headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',NULL),\n          body := '{}'::jsonb,\n          timeout_milliseconds := 120000\n        ) AS request_id;	\N	\N	\N	\N	t	refresh-city-news-daily
26	0 3 * * 0	SELECT net.http_post(\n          url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/refresh-city-references',\n          headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',NULL),\n          body := '{}'::jsonb,\n          timeout_milliseconds := 120000\n        ) AS request_id;	\N	\N	\N	\N	t	refresh-city-references-weekly
27	0 7 * * 1	SELECT net.http_post(\n    url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/evaluation-suite',\n    headers := jsonb_build_object(\n      'Content-Type', 'application/json',\n      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')\n    ),\n    body := '{}'::jsonb,\n    timeout_milliseconds := 300000\n  ) AS request_id;	\N	\N	\N	\N	t	ai-evaluation-suite-weekly
28	* * * * *	\n  SELECT net.http_post(\n    url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/channex-ari-retry',\n    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),\n    body := '{}'::jsonb, timeout_milliseconds := 30000) AS request_id;\n	\N	\N	\N	\N	t	channex-ari-retry
30	17 3 * * *	\n  SELECT net.http_post(\n    url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/purge-record-trash',\n    headers := jsonb_build_object(\n      'Content-Type', 'application/json',\n      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')\n    ),\n    body := '{}'::jsonb,\n    timeout_milliseconds := 30000\n  ) AS request_id;\n  	\N	\N	\N	\N	t	purge-record-trash
31	15 seconds	\n      SELECT net.http_post(\n        url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/channex-ari-retry?only=ai',\n        headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),\n        body := '{}'::jsonb, timeout_milliseconds := 30000) AS request_id;\n    	\N	\N	\N	\N	t	channex-ai-reply-due
32	* * * * *	\n    select public.kick_billing_sync()\n     where exists (\n       select 1 from public.billing_sync_queue\n        where next_attempt_at <= now() and (locked_until is null or locked_until < now())\n     );\n  	\N	\N	\N	\N	t	billing-sync-retry
33	0 12-14 20 * *	 select public.kick_card_check(); 	\N	\N	\N	\N	t	card-check-monthly
34	*/5 * * * *	\n  SELECT net.http_post(\n    url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/handoff-watchdog',\n    headers := jsonb_build_object(\n      'Content-Type', 'application/json',\n      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')\n    ),\n    body := '{}'::jsonb,\n    timeout_milliseconds := 30000\n  ) AS request_id;\n  	\N	\N	\N	\N	t	handoff-watchdog-5min
35	*/5 * * * *	\n  SELECT net.http_post(\n    url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/pos-pausa',\n    headers := jsonb_build_object(\n      'Content-Type', 'application/json',\n      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')\n    ),\n    body := '{}'::jsonb,\n    timeout_milliseconds := 60000\n  ) AS request_id;\n  	\N	\N	\N	\N	t	pos-pausa-5min
36	5 3-5 25 * *	 select public.kick_billing_snapshot(); 	\N	\N	\N	\N	t	billing-snapshot-monthly
37	*/5 * * * *	\n  update public.guest_ai_turns\n     set updated_at = now(), state = 'generation_failed', outcome_kind = 'technical_error',\n         outcome_code = 'generation_timeout', generation_finished_at = now()\n   where state = 'generating' and generation_started_at < now() - interval '90 seconds';\n  delete from public.guest_ai_generation_traces where created_at < now() - interval '30 days';\n  	\N	\N	\N	\N	t	ia-geracoes-presas-5min
38	*/5 * * * *	\n    select net.http_post(\n      url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/guest-memory',\n      headers := jsonb_build_object(\n        'Content-Type', 'application/json',\n        'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')\n      ),\n      body := '{}'::jsonb,\n      timeout_milliseconds := 150000\n    ) as request_id;\n    	\N	\N	\N	\N	t	guest-memory-5min
\.


--
-- Data for Name: job_run_details; Type: TABLE DATA; Schema: cron; Owner: -
--

COPY cron.job_run_details (jobid, runid, job_pid, database, username, command, status, return_message, start_time, end_time) FROM stdin;
\.


--
-- Data for Name: _http_response; Type: TABLE DATA; Schema: net; Owner: -
--

COPY net._http_response (id, status_code, content, created) FROM stdin;
\.


--
-- Data for Name: account_card_checks; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.account_card_checks (user_id, environment, stripe_customer_id, status, checked_at, failure_message, updated_at) FROM stdin;
\.


--
-- Data for Name: account_companies; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.account_companies (owner_id, is_company, answered_at, cnpj, situation, legal_name, trade_name, email, phone, phone_country, cep, street, number, neighborhood, city, state, ibge_city_code, cnae_code, cnae_description, simples, tax_regime, municipal_registration, locked_fields, receita_checked_at, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: account_member_invites; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.account_member_invites (id, owner_id, email, role, status, invited_by, accepted_user_id, accepted_at, expires_at, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: account_member_permissions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.account_member_permissions (owner_id, member_user_id, permission, granted, updated_at, updated_by) FROM stdin;
\.


--
-- Data for Name: account_members; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.account_members (id, owner_id, member_user_id, role, status, invited_by, created_at, updated_at, all_properties) FROM stdin;
\.


--
-- Data for Name: admin_invites; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.admin_invites (id, email, invited_by, status, accepted_user_id, accepted_at, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: ai_alerts; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.ai_alerts (id, tenant_id, property_id, kind, severity, title, detail, metric_value, baseline_value, status, acknowledged_by, acknowledged_at, metadata, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: ai_cost_ledger; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.ai_cost_ledger (id, seq, event, attempt_id, ai_call_id, attempt_no, occurred_at, budget_at, tenant_id, property_id, reservation_id, conversation_id, turn_id, message_id, scope, missing_ids, unattributed_reason, origin, budget_domain, route, upstream_provider, model_id, wire, price_modality, input_tokens, output_tokens, reasoning_tokens, cached_input_tokens, other_units, usage_source, price_input, price_output, price_cache_read, price_keys, catalog_version, reserved_cost_usd, calculated_cost_usd, cost_basis, provider_cost_usd, provider_cost_source, outcome, error_code, http_status, provider_request_id, latency_ms, trace_id, adjustment_kind, reason, metadata, recorded_by) FROM stdin;
\.


--
-- Data for Name: ai_price_versions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.ai_price_versions (version_key, route, upstream_provider, model_id, upstream_model_id, modality, rate_category, unit, currency, price, valid_from, valid_to, revision, supersedes_key, source_url, source_checked_at, basis, catalog_version, origin, note, created_at) FROM stdin;
lovable-gateway|google/gemini-3.8-flash|gemini-developer-api:paid:standard|input|2026-11-29T00:00:00Z|r1	lovable-gateway	google	google/gemini-3.8-flash	gemini-3.8-flash	gemini-developer-api:paid:standard	input	per_1m_tokens	USD	0.75	2026-11-29 00:00:00+00	2027-01-01 00:00:00+00	1	\N	https://aistudio.google.com/docs/pricing.md	2026-11-29 00:00:00+00	upstream_list_price	2026-11-30.1	seed	\N	2026-12-08 12:45:59.892266+00
lovable-gateway|google/gemini-3.8-flash|gemini-developer-api:paid:standard|input|2027-01-01T00:00:00Z|r1	lovable-gateway	google	google/gemini-3.8-flash	gemini-3.8-flash	gemini-developer-api:paid:standard	input	per_1m_tokens	USD	1.5	2027-01-01 00:00:00+00	\N	1	\N	https://aistudio.google.com/docs/pricing.md	2026-11-29 00:00:00+00	upstream_list_price	2026-11-30.1	seed	\N	2026-12-08 12:45:59.892266+00
lovable-gateway|google/gemini-3.8-flash|gemini-developer-api:paid:standard|output|2026-11-29T00:00:00Z|r1	lovable-gateway	google	google/gemini-3.8-flash	gemini-3.8-flash	gemini-developer-api:paid:standard	output	per_1m_tokens	USD	3.75	2026-11-29 00:00:00+00	2027-01-01 00:00:00+00	1	\N	https://aistudio.google.com/docs/pricing.md	2026-11-29 00:00:00+00	upstream_list_price	2026-11-30.1	seed	Inclui os tokens de raciocínio.	2026-12-08 12:45:59.892266+00
lovable-gateway|google/gemini-3.8-flash|gemini-developer-api:paid:standard|output|2027-01-01T00:00:00Z|r1	lovable-gateway	google	google/gemini-3.8-flash	gemini-3.8-flash	gemini-developer-api:paid:standard	output	per_1m_tokens	USD	7.5	2027-01-01 00:00:00+00	\N	1	\N	https://aistudio.google.com/docs/pricing.md	2026-11-29 00:00:00+00	upstream_list_price	2026-11-30.1	seed	Inclui os tokens de raciocínio.	2026-12-08 12:45:59.892266+00
lovable-gateway|google/gemini-3.8-flash|gemini-developer-api:paid:standard|cache_read|2026-11-29T00:00:00Z|r1	lovable-gateway	google	google/gemini-3.8-flash	gemini-3.8-flash	gemini-developer-api:paid:standard	cache_read	per_1m_tokens	USD	0.075	2026-11-29 00:00:00+00	2027-01-01 00:00:00+00	1	\N	https://aistudio.google.com/docs/pricing.md	2026-11-29 00:00:00+00	upstream_list_price	2026-11-30.1	seed	\N	2026-12-08 12:45:59.892266+00
lovable-gateway|google/gemini-3.8-flash|gemini-developer-api:paid:standard|cache_read|2027-01-01T00:00:00Z|r1	lovable-gateway	google	google/gemini-3.8-flash	gemini-3.8-flash	gemini-developer-api:paid:standard	cache_read	per_1m_tokens	USD	0.15	2027-01-01 00:00:00+00	\N	1	\N	https://aistudio.google.com/docs/pricing.md	2026-11-29 00:00:00+00	upstream_list_price	2026-11-30.1	seed	\N	2026-12-08 12:45:59.892266+00
lovable-gateway|google/gemini-embedding-2|gemini-developer-api:paid:standard|input|2026-11-29T00:00:00Z|r1	lovable-gateway	google	google/gemini-embedding-2	gemini-embedding-2	gemini-developer-api:paid:standard	input	per_1m_tokens	USD	0.2	2026-11-29 00:00:00+00	\N	1	\N	https://aistudio.google.com/docs/pricing.md	2026-11-29 00:00:00+00	upstream_list_price	2026-11-30.1	seed	Entrada de texto.	2026-12-08 12:45:59.892266+00
lovable-gateway|openai/gpt-6-astra|openai-api:standard:text-tokens|input|2026-11-29T00:00:00Z|r1	lovable-gateway	openai	openai/gpt-6-astra	gpt-6-astra	openai-api:standard:text-tokens	input	per_1m_tokens	USD	10	2026-11-29 00:00:00+00	\N	1	\N	https://developers.openai.com/api/docs/models/gpt-6-astra.md	2026-11-29 00:00:00+00	upstream_list_price	2026-11-30.1	seed	\N	2026-12-08 12:45:59.892266+00
lovable-gateway|openai/gpt-6-astra|openai-api:standard:text-tokens|output|2026-11-29T00:00:00Z|r1	lovable-gateway	openai	openai/gpt-6-astra	gpt-6-astra	openai-api:standard:text-tokens	output	per_1m_tokens	USD	50	2026-11-29 00:00:00+00	\N	1	\N	https://developers.openai.com/api/docs/models/gpt-6-astra.md	2026-11-29 00:00:00+00	upstream_list_price	2026-11-30.1	seed	\N	2026-12-08 12:45:59.892266+00
lovable-gateway|openai/gpt-6-astra|openai-api:standard:text-tokens|cache_read|2026-11-29T00:00:00Z|r1	lovable-gateway	openai	openai/gpt-6-astra	gpt-6-astra	openai-api:standard:text-tokens	cache_read	per_1m_tokens	USD	1	2026-11-29 00:00:00+00	\N	1	\N	https://developers.openai.com/api/docs/models/gpt-6-astra.md	2026-11-29 00:00:00+00	upstream_list_price	2026-11-30.1	seed	\N	2026-12-08 12:45:59.892266+00
lovable-gateway|openai/gpt-6-astra|openai-api:standard:text-tokens|cache_write|2026-11-29T00:00:00Z|r1	lovable-gateway	openai	openai/gpt-6-astra	gpt-6-astra	openai-api:standard:text-tokens	cache_write	per_1m_tokens	USD	12.5	2026-11-29 00:00:00+00	\N	1	\N	https://developers.openai.com/api/docs/models/gpt-6-astra.md	2026-11-29 00:00:00+00	upstream_list_price	2026-11-30.1	seed	\N	2026-12-08 12:45:59.892266+00
lovable-gateway|openai/gpt-image-2.5-sunburst|openai-api:standard:image-tokens|input|2026-11-29T00:00:00Z|r1	lovable-gateway	openai	openai/gpt-image-2.5-sunburst	gpt-image-2.5-sunburst	openai-api:standard:image-tokens	input	per_1m_tokens	USD	8	2026-11-29 00:00:00+00	\N	1	\N	https://developers.openai.com/api/docs/models/gpt-image-2.5-sunburst.md	2026-12-03 00:00:00+00	upstream_list_price	2026-12-03.1	manual	Tabela Image tokens; o pedido só com texto custa menos (US$ 5), então a conta pende para cima.	2026-12-08 12:46:01.321614+00
lovable-gateway|openai/gpt-image-2.5-sunburst|openai-api:standard:image-tokens|output|2026-11-29T00:00:00Z|r1	lovable-gateway	openai	openai/gpt-image-2.5-sunburst	gpt-image-2.5-sunburst	openai-api:standard:image-tokens	output	per_1m_tokens	USD	30	2026-11-29 00:00:00+00	\N	1	\N	https://developers.openai.com/api/docs/models/gpt-image-2.5-sunburst.md	2026-12-03 00:00:00+00	upstream_list_price	2026-12-03.1	manual	Tokens de saída: a imagem gerada.	2026-12-08 12:46:01.321614+00
lovable-gateway|openai/gpt-image-2.5-sunburst|openai-api:standard:image-tokens|cache_read|2026-11-29T00:00:00Z|r1	lovable-gateway	openai	openai/gpt-image-2.5-sunburst	gpt-image-2.5-sunburst	openai-api:standard:image-tokens	cache_read	per_1m_tokens	USD	2	2026-11-29 00:00:00+00	\N	1	\N	https://developers.openai.com/api/docs/models/gpt-image-2.5-sunburst.md	2026-12-03 00:00:00+00	upstream_list_price	2026-12-03.1	manual	\N	2026-12-08 12:46:01.321614+00
\.


--
-- Data for Name: ai_system_docs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.ai_system_docs (id, doc_key, kind, title, content, source_path, audience, embedding, content_hash, updated_at) FROM stdin;
\.


--
-- Data for Name: ai_system_events; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.ai_system_events (id, tenant_id, organization_id, user_id, actor_type, actor_id, actor_name, actor_role, permission_snapshot, event_type, event_category, entity_type, entity_id, action, description, reason, source, channel, ip_reference, metadata, severity, conversation_id, property_id, correlation_id, result, created_at) FROM stdin;
\.


--
-- Data for Name: ai_usage_events; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.ai_usage_events (id, created_at, task, model, tokens_in, tokens_out, cost_usd, owner_id, property_id, conversation_id, surface) FROM stdin;
\.


--
-- Data for Name: airbnb_accounts; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.airbnb_accounts (id, owner_id, channex_channel_id, title, status, connected_at, disconnected_at) FROM stdin;
\.


--
-- Data for Name: airbnb_sender_credentials; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.airbnb_sender_credentials (id, owner_id, channex_channel_id, airbnb_user_id, encrypted_access_token, encrypted_refresh_token, expires_at, status, updated_at) FROM stdin;
\.


--
-- Data for Name: app_user_connections; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.app_user_connections (id, user_id, connector_id, connection_key_ciphertext, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: assistant_budget_settings; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.assistant_budget_settings (tenant_id, daily_assistant_cost_limit_usd, updated_at) FROM stdin;
\.


--
-- Data for Name: assistant_messages; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.assistant_messages (id, thread_id, user_id, role, content, meta, created_at) FROM stdin;
\.


--
-- Data for Name: assistant_threads; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.assistant_threads (id, user_id, title, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: assistant_turn_costs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.assistant_turn_costs (id, created_at, user_id, account_id, unattributed_reason, property_id, thread_id, model_id, steps, input_tokens, output_tokens, latency_ms, calculated_cost_usd, cost_basis, budget_status) FROM stdin;
\.


--
-- Data for Name: audit_logs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.audit_logs (id, user_id, user_email, action, entity_type, entity_id, metadata, ip, user_agent, created_at) FROM stdin;
\.


--
-- Data for Name: billing_period_snapshots; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.billing_period_snapshots (owner_id, period_date, active_listings, billed_units, unit_cents, monthly_cents, exempt, courtesy, terms, listing_names, source, created_at) FROM stdin;
\.


--
-- Data for Name: billing_sync_queue; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.billing_sync_queue (owner_id, requested_at, next_attempt_at, attempts, locked_until, last_error) FROM stdin;
\.


--
-- Data for Name: billing_terms; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.billing_terms (owner_id, unit_cents, min_units, courtesy, billing_starts_at, notes, updated_by, updated_at, created_at) FROM stdin;
\.


--
-- Data for Name: channex_api_logs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.channex_api_logs (id, operation, method, endpoint, is_ari, batch_id, attempt, http_status, request, response, task_id, error, next_retry_at, created_at) FROM stdin;
\.


--
-- Data for Name: channex_ari_calendar; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.channex_ari_calendar (id, channex_property_id, room_type_id, rate_plan_id, date, availability, rate, min_stay, max_stay, stop_sell, closed_to_arrival, closed_to_departure, updated_at) FROM stdin;
\.


--
-- Data for Name: channex_ari_outbox; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.channex_ari_outbox (id, kind, channex_property_id, room_type_id, rate_plan_id, date_from, date_to, payload, dedupe_key, source, status, attempts, next_attempt_at, batch_id, task_id, last_error, created_by, created_at, sent_at) FROM stdin;
\.


--
-- Data for Name: channex_booking_acks; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.channex_booking_acks (revision_id, booking_id, status, attempts, last_error, acked_at, created_at) FROM stdin;
\.


--
-- Data for Name: channex_calendar_import; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.channex_calendar_import (rate_plan_id, date, property_id, channex_property_id, room_type_id, availability, booked, stop_sell, rate, min_stay, max_stay, closed_to_arrival, closed_to_departure, source, synced_at) FROM stdin;
\.


--
-- Data for Name: channex_pricing_keys; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.channex_pricing_keys (owner_id, channex_key_id, api_key, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: channex_raw_records; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.channex_raw_records (id, entity_type, channex_id, parent_id, channex_property_id, property_id, payload, source, first_seen_at, last_synced_at) FROM stdin;
\.


--
-- Data for Name: channex_schema_registry; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.channex_schema_registry (source, path, first_seen_at, last_seen_at, filled_count, masked_count, empty_count, missing_count, last_state, last_filled_at, alerted_at, filled_streak) FROM stdin;
\.


--
-- Data for Name: channex_twin_links; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.channex_twin_links (id, owner_id, property_id, channel_id, primary_listing_id, primary_title, primary_channex_property_id, primary_room_type_id, primary_rate_plan_id, twin_listing_id, twin_title, twin_channex_property_id, twin_room_type_id, twin_rate_plan_id, status, last_sync_at, last_error, created_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: channex_unit_locks; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.channex_unit_locks (property_id, locked_at) FROM stdin;
\.


--
-- Data for Name: channex_writeback_log; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.channex_writeback_log (id, property_id, owner_id, user_id, source, operation, request, before, after, status, http_status, response, error, created_at) FROM stdin;
\.


--
-- Data for Name: chat_message_feedback; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.chat_message_feedback (id, message_id, conversation_id, property_id, owner_id, marked_by, reason, resolved, behavior_id, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: city_daily_news; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.city_daily_news (city_key, date, items, created_at) FROM stdin;
\.


--
-- Data for Name: city_daily_pulse; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.city_daily_pulse (id, city_key, date, items, created_at) FROM stdin;
\.


--
-- Data for Name: city_reference_group_members; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.city_reference_group_members (group_id, property_id, joined_at) FROM stdin;
\.


--
-- Data for Name: city_reference_groups; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.city_reference_groups (id, name, city_key, created_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: city_reference_jobs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.city_reference_jobs (id, city_key, city_label, state, country, last_refreshed_at, last_status, last_message, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: city_references; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.city_references (id, city_key, city_label, state, country, category, type, place_id, name, note, address, rating, user_ratings_total, primary_type, lat, lng, image_url, maps_url, opening_hours, source, is_hidden, display_order, last_synced_at, created_at, updated_at, group_id, property_id, excluded_at) FROM stdin;
\.


--
-- Data for Name: clicksign_documents; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.clicksign_documents (id, account_owner_id, document_key, name, status, signers, url_original, url_signed, finished_at, stakeholder_type, stakeholder_id, guest_name, property_id, raw, synced_at, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: email_send_log; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.email_send_log (id) FROM stdin;
\.


--
-- Data for Name: email_send_state; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.email_send_state (id) FROM stdin;
\.


--
-- Data for Name: email_unsubscribe_tokens; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.email_unsubscribe_tokens (id) FROM stdin;
\.


--
-- Data for Name: fila_webhooks_channex; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.fila_webhooks_channex (id, payload, evento, processado, tentativas, erro, processado_em, created_at) FROM stdin;
\.


--
-- Data for Name: fiscal_attempt_evidence; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.fiscal_attempt_evidence (id, operation_id, attempt_id, kind, response_class, http_status, body_hash, body_redacted, recorded_at) FROM stdin;
\.


--
-- Data for Name: fiscal_audit; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.fiscal_audit (id, owner_id, actor, action, entity, entity_id, detail, created_at) FROM stdin;
\.


--
-- Data for Name: fiscal_authorization_consumptions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.fiscal_authorization_consumptions (id, authorization_id, operation_id, attempt_id, consumed_at, trigger_session_user, trigger_current_user, trigger_origin, trigger_request_id) FROM stdin;
\.


--
-- Data for Name: fiscal_companies; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.fiscal_companies (id, owner_id, connection_id, tax_id, legal_name, provider_company_ref, status, capabilities, soft_deleted_at, created_at, updated_at, trade_name, certificate_valid_until, certificate_updated_at, municipal_registration, contact_email, contact_phone, simples_option, cnae_code, cnae_description, ibge_city_code, special_regime, dps_series, dps_next_number, approximate_taxes, invoice_note, withholding_text_ir, withholding_text_csrf, withholding_text_inss) FROM stdin;
\.


--
-- Data for Name: fiscal_document_files; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.fiscal_document_files (id, owner_id, company_id, document_id, kind, storage_path, sha256, size_bytes, created_at, retain_until) FROM stdin;
\.


--
-- Data for Name: fiscal_documents; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.fiscal_documents (id, owner_id, company_id, direction, document_kind, natural_key, ref, status, access_key, protocol, authorized_at, last_query_at, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: fiscal_operation_attempts; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.fiscal_operation_attempts (id, operation_id, attempt_no, state, ref, payload_hash, adapter_version, planned_at, sent_at, responded_at, unknown_at, unknown_reason, resolution, resolved_at) FROM stdin;
\.


--
-- Data for Name: fiscal_operation_authorizations; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.fiscal_operation_authorizations (id, operation_id, owner_id, authorized_by, payload_hash, config_version, key_fingerprint, signature, dispatch_mode, created_at, expires_at) FROM stdin;
\.


--
-- Data for Name: fiscal_operations; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.fiscal_operations (id, owner_id, company_id, document_id, kind, state, state_reason, ref, payload, payload_hash, created_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: fiscal_provider_connections; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.fiscal_provider_connections (id, owner_id, provider, environment, status, base_url, secret_ref, token_fingerprint, last_ok_at, last_error_code, created_at, updated_at, webhook_secret_hash, initial_sync_at) FROM stdin;
\.


--
-- Data for Name: fiscal_services; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.fiscal_services (id, owner_id, company_id, national_code, service_code, nbs_code, description, is_default, inss_pct, ir_pct, cst, cclass_trib, operation_indicator, soft_deleted_at, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: fiscal_tenant_enablement; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.fiscal_tenant_enablement (owner_id, enabled, enabled_by, enabled_at, note, updated_at) FROM stdin;
\.


--
-- Data for Name: fiscal_webhook_events; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.fiscal_webhook_events (id, connection_id, owner_id, dedupe_key, body_hash, body_redacted, ref, status, attempts, claimed_until, last_error, received_at, processed_at) FROM stdin;
\.


--
-- Data for Name: full_connect_conductors; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.full_connect_conductors (property_id, user_id, created_at) FROM stdin;
\.


--
-- Data for Name: guest_ai_generation_traces; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.guest_ai_generation_traces (id, suggestion_id, created_at, autonomous, total_ms, attempts, retry_reason, final_kind, final_code, failed_stage, remaining_ms, tool_rounds, blocked_reply, blocked_detail) FROM stdin;
\.


--
-- Data for Name: guest_ai_guest_identities; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.guest_ai_guest_identities (tenant_id, kind, value, canonical_id, status, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: guest_ai_guest_profiles; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.guest_ai_guest_profiles (canonical_id, tenant_id, ota_account_ids, phones, guest_name, behavioral_notes, internal_assessment, stay_summaries, stay_count, last_stay_checkout, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: guest_ai_human_decisions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.guest_ai_human_decisions (id, tenant_id, property_id, conversation_id, trigger_message_id, kind, question_text, options, status, decided_option_id, decided_by, decided_at, ai_reply_status, ai_reply_message_id, created_at, consolidated_at, consolidated_by, consolidated_choice, consolidated_scope) FROM stdin;
\.


--
-- Data for Name: guest_ai_incidents; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.guest_ai_incidents (id, tenant_id, property_id, conversation_id, reservation_id, status, severity, category, summary, opened_message_id, opened_at, resolved_at, resolved_by, resolution_reason, reopened_count, updated_at) FROM stdin;
\.


--
-- Data for Name: guest_ai_listing_ai_periods; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.guest_ai_listing_ai_periods (id, listing_id, property_id, on_from, on_to, basis, recorded_at) FROM stdin;
\.


--
-- Data for Name: guest_ai_ops_actions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.guest_ai_ops_actions (id, tenant_id, property_id, conversation_id, trigger_message_id, reservation_id, suggestion_id, action, mode, outcome, code, evidence_message_id, proposed_date, proposed_time, madrugada, card_before, created_at, card_after, applied_at) FROM stdin;
\.


--
-- Data for Name: guest_ai_regional_situations; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.guest_ai_regional_situations (id, owner_id, city, kind, neighborhoods, ai_text, status, source_conversation_id, source_message_id, starts_at, expires_at, created_by, ended_by, ended_at, created_at, updated_at, used_conversation_ids) FROM stdin;
\.


--
-- Data for Name: guest_ai_stay_memory_attempts; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.guest_ai_stay_memory_attempts (id, reservation_id, tenant_id, cycle, lease_token, call_sent, outcome, reason, started_at, finished_at) FROM stdin;
\.


--
-- Data for Name: guest_ai_stay_memory_runs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.guest_ai_stay_memory_runs (reservation_id, tenant_id, canonical_id, status, reason, attempts, deferrals, cycles, next_attempt_at, lease_token, lease_expires_at, updated_at) FROM stdin;
\.


--
-- Data for Name: guest_ai_turns; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.guest_ai_turns (id, tenant_id, property_id, conversation_id, trigger_message_id, surface, state, suggested_text, internal_question, intents, strategy, handoff_needed, handoff_urgency, outcome_kind, outcome_code, warnings, context_stay_phase, context_reservation_linked, context_history_messages, context_dossier_entries, context_credential_policy, context_sender_identity, context_human_in_command, model_id, gateway_input_tokens, gateway_output_tokens, gateway_cost_usd, gateway_latency_ms, gateway_error, generation_attempts, generation_started_at, generation_finished_at, created_at, updated_at, expires_at) FROM stdin;
\.


--
-- Data for Name: guest_arrival_status; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.guest_arrival_status (id, log_id, property_id, kind, status, note, arrival_time_override, done_at, created_at, updated_at, reservation_id, concluded_at, muted_until, arrival_date_override, cleaning_type, cleaning_price_cents, cleaning_approval_status, cleaning_approval_by, cleaning_approval_at, cleaning_done_by, cleaning_requested_price_cents, arrival_time_source, cleaning_price_override_cents, cleaning_price_original_cents, cleaning_price_override_reason, cleaning_price_override_by, cleaning_price_override_at, assigned_provider_id, manual, manual_date, manual_cleaning_type, manual_reservation_id, manual_created_by, arrival_date_base, credentials_released_at, credentials_released_by, late_checkout_time, late_checkout_approved_at, late_checkout_by) FROM stdin;
\.


--
-- Data for Name: guest_itineraries; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.guest_itineraries (id, property_id, owner_id, guest_key, guest_name, days, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: guest_push_subscriptions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.guest_push_subscriptions (id, guest_session_id, property_id, conversation_id, endpoint, p256dh, auth, user_agent, enabled, last_used_at, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: guide_access_logs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.guide_access_logs (id, property_id, guest_name, reservation_code, checkin_date, user_agent, created_at, guest_phone, guest_phone_country, guest_arrival_time, guest_vehicles, guest_documents, checkout_date) FROM stdin;
\.


--
-- Data for Name: guide_section_events; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.guide_section_events (id, property_id, section, guest_session_id, created_at) FROM stdin;
\.


--
-- Data for Name: host_behavior; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.host_behavior (id, owner_id, title, body, enabled, source, source_property_id, "position", created_at, updated_at, scope_property_id, audience) FROM stdin;
\.


--
-- Data for Name: host_faqs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.host_faqs (id, owner_id, question, answer, tags, "position", created_at, updated_at, scope_property_id) FROM stdin;
\.


--
-- Data for Name: host_integration_credentials; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.host_integration_credentials (owner_id, provider, environment, api_token_encrypted, status, last_verified_at, last_error, last_sync_at, created_at, updated_at, webhook_secret, webhook_last_event_at) FROM stdin;
\.


--
-- Data for Name: host_knowledge; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.host_knowledge (id, owner_id, title, body, enabled, "position", created_at, updated_at, scope_property_id, audience) FROM stdin;
\.


--
-- Data for Name: host_whatsapp_config; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.host_whatsapp_config (owner_id, provider, service_plan_id, api_token_encrypted, sender_number, app_id, webhook_secret, status, last_verified_at, last_error, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: landing_leads; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.landing_leads (id, name, company, properties_count, whatsapp, email, challenge, source, user_agent, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: malvo_accounts; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.malvo_accounts (id, account_owner_id, malvo_account_id, malvo_item_id, type, subtype, name, marketing_name, number, owner_name, tax_number, currency_code, balance, balance_updated_at, balance_payload, credit_data, bank_data, payload, last_tx_sync_at, last_synced_at, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: malvo_items; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.malvo_items (id, account_owner_id, malvo_item_id, connector_id, connector_name, institution_type, status, execution_status, status_detail, consent_expires_at, last_updated_at, next_auto_sync_at, environment, payload, identity, deleted_at, last_synced_at, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: malvo_raw_records; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.malvo_raw_records (id, account_owner_id, entity_type, malvo_id, parent_id, malvo_item_id, payload, source, last_synced_at, created_at) FROM stdin;
\.


--
-- Data for Name: malvo_transactions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.malvo_transactions (id, account_owner_id, malvo_transaction_id, malvo_account_id, malvo_item_id, date, amount, type, status, description, description_raw, currency_code, balance_after, category, category_id, provider_code, provider_id, payment_data, credit_card_metadata, merchant, payload, malvo_created_at, malvo_updated_at, deleted_at, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: malvo_webhook_events; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.malvo_webhook_events (id, event_id, event, malvo_item_id, client_user_id, payload, status, attempts, last_error, next_attempt_at, processed_at, created_at) FROM stdin;
\.


--
-- Data for Name: ops_push_log; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.ops_push_log (id, owner_id, kind, dedupe_key, payload, sent_count, created_at) FROM stdin;
\.


--
-- Data for Name: owner_ledger_entries; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.owner_ledger_entries (id, account_owner_id, stakeholder_id, property_id, direction, description, amount, due_date, paid_at, created_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: owner_loose_documents; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.owner_loose_documents (id, account_owner_id, stakeholder_id, name, storage_path, size_bytes, created_by, created_at) FROM stdin;
\.


--
-- Data for Name: permission_assignments; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.permission_assignments (id, tenant_id, user_id, permission_node_id, access_level, scope_type, scope_id, created_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: permission_audit; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.permission_audit (id, tenant_id, actor_id, actor_name, target_user_id, permission_node_id, previous_access_level, new_access_level, scope_type, scope_id, action, metadata, created_at) FROM stdin;
\.


--
-- Data for Name: permission_migration_status; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.permission_migration_status (id, tenant_id, status, activated_at, activated_by, notes, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: permission_node_slug_history; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.permission_node_slug_history (id, old_slug, new_slug, reason, created_at) FROM stdin;
\.


--
-- Data for Name: permission_nodes; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.permission_nodes (id, parent_id, name, slug, type, description, "order", active, created_at, updated_at, label, route, icon, display_order, is_system, is_hidden, version, deprecated, is_permissionable, source, feature, max_access_level, deactivated_at, last_synced_at) FROM stdin;
\.


--
-- Data for Name: permission_sync_runs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.permission_sync_runs (id, started_at, finished_at, status, total_nodes, created_count, updated_count, deactivated_count, errors, triggered_by, created_at) FROM stdin;
\.


--
-- Data for Name: poi_categories; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.poi_categories (id, slug, label, display_order, is_protected, created_at, updated_at, description) FROM stdin;
aa7a255c-ea94-4d6d-9a54-3957613384a3	restaurantes	Restaurantes	10	t	2026-12-08 12:45:29.537082+00	2026-12-08 12:45:29.537082+00	\N
aa995314-748b-4344-8cd8-2c722d009f0f	atracoes	Atrações	20	t	2026-12-08 12:45:29.537082+00	2026-12-08 12:45:29.537082+00	\N
ba9687f9-ee22-4102-a7ad-18485d458266	vida-noturna	Vida noturna	30	t	2026-12-08 12:45:29.537082+00	2026-12-08 12:45:29.537082+00	\N
775e8253-90fc-471c-a000-c9307824b2c0	bares	Bares	40	t	2026-12-08 12:45:29.537082+00	2026-12-08 12:45:29.537082+00	\N
1ff6539b-e95d-4572-97bd-96d2787b55bb	cafes	Cafés	50	t	2026-12-08 12:45:29.537082+00	2026-12-08 12:45:29.537082+00	\N
15cdae90-ee11-42dd-80f5-37bd99cc0928	praias	Praias	60	t	2026-12-08 12:45:29.537082+00	2026-12-08 12:45:29.537082+00	\N
887c052b-42d8-4a49-bedb-9ddb74131f79	mercados	Mercados	70	t	2026-12-08 12:45:29.537082+00	2026-12-08 12:45:29.537082+00	\N
0f174cfc-91ec-4b13-8a26-1bfddaa6d5b2	farmacias	Farmácias	80	t	2026-12-08 12:45:29.537082+00	2026-12-08 12:45:29.537082+00	\N
0789c2c7-3af2-43ac-8dad-ba4050e4e909	parques	Praças, Lagos e Parques	90	t	2026-12-08 12:45:29.537082+00	2026-12-08 12:45:29.537082+00	\N
fe81a89b-fb51-4ff6-bc41-7fd40b9a6ab6	compras	Compras	100	t	2026-12-08 12:45:29.537082+00	2026-12-08 12:45:29.537082+00	\N
7e7013c9-e45c-4771-9bbb-30e2f28b13fa	outros	Outros	999	t	2026-12-08 12:45:29.537082+00	2026-12-08 12:45:29.537082+00	\N
\.


--
-- Data for Name: poi_engagement_events; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.poi_engagement_events (id, property_id, poi_key, poi_type, event_type, anon_id, created_at) FROM stdin;
\.


--
-- Data for Name: poi_tags; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.poi_tags (id, slug, label, category_id, accepted_primary_types, places_types, query_variants, min_reviews, is_protected, display_order, created_at, updated_at) FROM stdin;
064ebc6a-a4c1-4956-b336-92dd2e12c473	restaurant	Restaurante	aa7a255c-ea94-4d6d-9a54-3957613384a3	{restaurant,pizza_restaurant,italian_restaurant,brazilian_restaurant,steak_house,seafood_restaurant,japanese_restaurant,sushi_restaurant,mexican_restaurant,fast_food_restaurant,hamburger_restaurant,barbecue_restaurant,vegetarian_restaurant,vegan_restaurant,meal_takeaway,meal_delivery,fine_dining_restaurant,american_restaurant,chinese_restaurant,french_restaurant}	{restaurant}	{"melhores restaurantes em","restaurantes famosos em","restaurantes tradicionais em","alta gastronomia em"}	150	t	10	2026-12-08 12:45:29.537538+00	2026-12-08 12:45:29.537538+00
a50bec80-de4c-4454-8c7b-fa9f532be04f	attraction	Atração	aa995314-748b-4344-8cd8-2c722d009f0f	{tourist_attraction,museum,art_gallery,amusement_park,aquarium,zoo,historical_landmark,monument,cultural_center,national_park,observation_deck,performing_arts_theater,planetarium,amusement_center,water_park,wildlife_park,ecological_park,garden,botanical_garden,stadium,arena,skydiving_center,scenic_lookout}	{tourist_attraction}	{"pontos turísticos em","atrações turísticas famosas em","o que fazer em","passeios imperdíveis em","marcos históricos em","museus famosos em","mirantes em","experiências turísticas em","tours em"}	200	t	20	2026-12-08 12:45:29.538361+00	2026-12-08 12:45:29.538361+00
dcb27289-a9ff-4f0f-85c0-12152bca6c3d	nightlife	Vida noturna	ba9687f9-ee22-4102-a7ad-18485d458266	{night_club,comedy_club,dance_club,karaoke}	{night_club}	{"vida noturna em","baladas em","casas noturnas em","clubes noturnos em","danceterias em"}	150	t	30	2026-12-08 12:45:29.538751+00	2026-12-08 12:45:29.538751+00
522bfacc-a8a5-4d6d-b7db-bcdaabfc890b	bar	Bar	775e8253-90fc-471c-a000-c9307824b2c0	{bar,pub,wine_bar,sports_bar,bar_and_grill}	{bar}	{"melhores bares em","bares famosos em","pubs em","wine bars em","happy hour em"}	150	t	40	2026-12-08 12:45:29.53902+00	2026-12-08 12:45:29.53902+00
ccd9a5a0-65e5-4581-841b-95182fd62766	cafe	Café	1ff6539b-e95d-4572-97bd-96d2787b55bb	{cafe,coffee_shop,bakery,tea_house,dessert_shop,ice_cream_shop,donut_shop}	{cafe,coffee_shop}	{"melhores cafés em","cafeterias famosas em","padarias artesanais em","doceria em"}	150	t	50	2026-12-08 12:45:29.539252+00	2026-12-08 12:45:29.539252+00
5e5b571c-c20b-45a7-8aa3-01e62da7b44a	beach	Praia	15cdae90-ee11-42dd-80f5-37bd99cc0928	{beach}	{beach}	{"melhores praias em","praias famosas em","praias para visitar em"}	150	t	60	2026-12-08 12:45:29.539481+00	2026-12-08 12:45:29.539481+00
f4bb027d-f687-45ab-a345-86f7b952269b	market	Mercado	887c052b-42d8-4a49-bedb-9ddb74131f79	{supermarket,grocery_store,convenience_store,food_store,market}	{supermarket,grocery_store}	{"supermercados em","mercados em","hipermercados em"}	150	t	70	2026-12-08 12:45:29.539693+00	2026-12-08 12:45:29.539693+00
b3f61a13-8fb0-40e5-9bc9-4f685f46f084	pharmacy	Farmácia	0f174cfc-91ec-4b13-8a26-1bfddaa6d5b2	{pharmacy,drugstore}	{pharmacy}	{"farmácias em","drogarias em","farmácia 24 horas em","drogaria 24h em","rede de farmácia em"}	150	t	80	2026-12-08 12:45:29.539897+00	2026-12-08 12:45:29.539897+00
a99734c6-46ff-452a-a294-10822069ef94	park	Parque	0789c2c7-3af2-43ac-8dad-ba4050e4e909	{park,state_park,dog_park,city_park,plaza,town_square}	{park}	{"praças famosas em","parques urbanos em","parques municipais em","lagos em","áreas verdes em","espaços públicos de lazer em","jardins públicos em"}	150	t	90	2026-12-08 12:45:29.540086+00	2026-12-08 12:45:29.540086+00
5ca9ff6e-b25a-4fcf-adaf-8aae1c8e3a20	shopping	Shopping	fe81a89b-fb51-4ff6-bc41-7fd40b9a6ab6	{shopping_mall,department_store}	{shopping_mall}	{"shoppings em","shopping centers em","centros de compras em"}	150	t	100	2026-12-08 12:45:29.54032+00	2026-12-08 12:45:29.54032+00
f276286b-9c58-4dca-8ab2-d495ecb2b396	other	Outro	7e7013c9-e45c-4771-9bbb-30e2f28b13fa	{}	{}	{}	0	t	999	2026-12-08 12:45:29.540546+00	2026-12-08 12:45:29.540546+00
\.


--
-- Data for Name: profiles; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.profiles (id, full_name, avatar_url, created_at, etiqueta_options, onboarding_completed_at, cpf, phone, phone_country, trade_name, birth_date, job_title, assistant_auto_confirm) FROM stdin;
\.


--
-- Data for Name: properties; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.properties (id, owner_id, slug, name, tagline, hero_image_url, address, maps_url, lat, lng, city, country, checkin_time, checkout_time, lock_code, gate_code, address_note, wifi_ssid, wifi_password, host_name, host_phone, access_mode, pin_code, pin_expires_at, default_language, published, created_at, updated_at, gallery_images, theme_images, checkin_time_max, checkout_time_min, guide_theme, brand_name, brand_logo_url, checkin_instructions, checkin_media, gate_instructions, gate_media, gate_video_url, checkout_instructions, lock_instructions, lock_video_url, lock_media, marketplace_links, garage_maps_url, require_access_gate, checkin_note, checkout_note, access_codes_pin, gate_label, lock_label, house_rules, state, sigma_pack_city_key, sigma_pack_activated_at, sigma_pack_snapshot, collect_arrival_time, collect_vehicles, vehicles_max, collect_document, document_scope, portaria_email, airbnb_ical_url, airbnb_ical_last_sync_at, airbnb_ical_last_error, airbnb_listing_url, owner_contact_id, airbnb_ical_url_2, property_type_id, guide_created, cleaning_price_normal_cents, cleaning_price_full_cents, cleaning_duration_minutes, cleaning_duration_normal_minutes, cleaning_duration_full_minutes, airbnb_listing_last_synced_at, airbnb_listing_last_error, airbnb_listing_last_sync_note, airbnb_rating, airbnb_guest_count, airbnb_bedroom_count, airbnb_bed_count, airbnb_bathroom_count, airbnb_description_full, airbnb_rooms_beds, airbnb_amenities, airbnb_house_rules, airbnb_cancellation_policy, airbnb_safety_info, short_description, ai_evaluation_target, in_condominium, apartment_number, apartment_floor, parking_spots, has_elevator, archived_at, sync_dismissed_at, airbnb_instant_booking, airbnb_cancellation_category) FROM stdin;
\.


--
-- Data for Name: property_assignments; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_assignments (id, tenant_id, property_id, user_id, status, created_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: property_chat_conversations; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_chat_conversations (id, property_id, guest_session_id, guest_name, created_at, updated_at, last_message_at, status, assigned_to, handoff_reason, handoff_urgency, handoff_at, resolved_at, ai_paused, claim_requested_by, claim_requested_at, last_reminder_at, last_guest_followup_at, paused_until, ai_reply_due_at, ai_reply_ctx, reservation_id, handoff_reminded_at, handoff_escalated_at) FROM stdin;
\.


--
-- Data for Name: property_chat_messages; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_chat_messages (id, conversation_id, role, content, created_at, sender_type, sender_user_id, is_internal_note, attachment_path, attachment_type, attachment_mime, attachment_duration_ms, attachment_size_bytes, attachment_name, channel, external_id, delivery_status, sent_via_number, edited_at, attachment_transcript, ai_tokens_in, ai_tokens_out, ai_cost_usd, ai_models, guide_context) FROM stdin;
\.


--
-- Data for Name: property_checkout_items; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_checkout_items (id, property_id, label, "position") FROM stdin;
\.


--
-- Data for Name: property_daily_tips; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_daily_tips (id, property_id, date, content, created_at) FROM stdin;
\.


--
-- Data for Name: property_details; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_details (id, property_id, owner_id, title, content, images, source, "position", created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: property_emergency_contacts; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_emergency_contacts (id, property_id, label, number, "position") FROM stdin;
\.


--
-- Data for Name: property_faqs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_faqs (id, property_id, question, answer, "position", tags) FROM stdin;
\.


--
-- Data for Name: property_listing_raw_data; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_listing_raw_data (id, property_id, owner_id, source, channex_channel_id, channex_property_id, channex_room_type_id, channex_rate_plan_id, airbnb_listing_id, listing_meta, raw_settings, normalized, synced_at, created_at, updated_at, airbnb_ai_enabled, airbnb_ai_toggled_at, airbnb_ai_toggled_by, sync_paused_at, paused_reason, chat_pending_at, chat_pending_error, not_found_at, ai_daily_cost_limit_usd) FROM stdin;
\.


--
-- Data for Name: property_manual_items; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_manual_items (id, property_id, title, description, body, "position", created_at, images) FROM stdin;
\.


--
-- Data for Name: property_owners; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_owners (id, account_owner_id, name, trade_name, doc_type, doc, email, phone, phone_country, address, city, state, notes, status, created_by, created_at, updated_at, person_type, birth_date, cep, district, created_via, status_changed_at, contract_start, contract_end) FROM stdin;
\.


--
-- Data for Name: property_playbook_entries; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_playbook_entries (id, property_id, field_key, value, note, custom_label, custom_audience, section_num, created_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: property_providers; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_providers (id, account_owner_id, property_id, provider_id, created_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: property_rec_exclusions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_rec_exclusions (property_id, scope, place_id, excluded_at) FROM stdin;
\.


--
-- Data for Name: property_recommendations; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_recommendations (id, property_id, scope, type, name, category, rating, distance_text, distance_meters, drive_minutes, note, image_url, maps_url, place_id, "position", created_at, user_ratings_total, walk_minutes, opening_hours, last_synced_at, distance_kind) FROM stdin;
\.


--
-- Data for Name: property_reservations; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_reservations (id, property_id, source, external_uid, checkin_date, checkout_date, raw_summary, guest_hint, reservation_url, status, synced_at, created_at, updated_at, feed_index, guest_contacts, amount, currency, ota_commission, payment_collect, payment_type, ota_name, occupancy, daily_rates, raw_payload, booking_modality, cancellation_policy_category, cancellation_policy_id, is_non_refundable, is_humanitarian_stay, listing_base_price, cleaning_fee, channel_host_fee, cohost_payout, financial_breakdown, net_total, host_net_payout, ota_reservation, ota_reservation_at, ota_reservation_facts, ota_reservation_restricted, ota_reviews) FROM stdin;
\.


--
-- Data for Name: property_slug_history; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_slug_history (id, property_id, old_slug, created_at) FROM stdin;
\.


--
-- Data for Name: property_types; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_types (id, account_owner_id, slug, label, created_at) FROM stdin;
\.


--
-- Data for Name: propriedades; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.propriedades (id, nome, channex_listing_id, channex_property_id, channex_room_type_id, channex_rate_plan_id, status, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: provider_categories; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.provider_categories (id, account_owner_id, slug, label, created_at) FROM stdin;
\.


--
-- Data for Name: public_rate_hits; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.public_rate_hits (key, window_start, count) FROM stdin;
\.


--
-- Data for Name: push_subscriptions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, enabled, sound_enabled, quiet_hours_start, quiet_hours_end, last_used_at, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: recs_category_repair_20260924; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.recs_category_repair_20260924 (tbl, row_id, old_category, new_category, repaired_at) FROM stdin;
\.


--
-- Data for Name: recs_dedupe_backup_20260924; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.recs_dedupe_backup_20260924 (row_data, removed_at) FROM stdin;
\.


--
-- Data for Name: recs_orphan_cleanup_20260924; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.recs_orphan_cleanup_20260924 (row_data, removed_at) FROM stdin;
\.


--
-- Data for Name: recs_radius_cleanup_20260924; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.recs_radius_cleanup_20260924 (row_data, distance_m, removed_at) FROM stdin;
\.


--
-- Data for Name: reservas; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.reservas (id, propriedade_id, codigo_reserva_channex, channex_booking_id, channex_revision_id, channex_room_type_id, channex_rate_plan_id, nome_hospede, email_hospede, data_checkin, data_checkout, valor_total, moeda, status, ota_name, payload, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: reservation_events; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.reservation_events (id, property_id, log_id, reservation_id, kind, detail, actor_id, created_at) FROM stdin;
\.


--
-- Data for Name: reservation_group_votes; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.reservation_group_votes (id, property_id, checkin_date, checkout_date, guest_name, normalized_name, vote, voted_at) FROM stdin;
\.


--
-- Data for Name: reservation_records; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.reservation_records (id, property_id, log_id, reservation_id, kind, storage_path, mime, size_bytes, duration_ms, file_name, body, card_mode, created_by, created_by_name, created_at, category, task_id, is_resolution, group_id, situation_id) FROM stdin;
\.


--
-- Data for Name: reservation_records_trash; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.reservation_records_trash (id, property_id, records, tasks, storage_paths, deleted_by, deleted_at, purge_at) FROM stdin;
\.


--
-- Data for Name: service_providers; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.service_providers (id, account_owner_id, member_user_id, name, trade_name, category, doc_type, doc, email, phone, phone_country, address, city, state, hourly_rate_cents, notes, status, created_by, created_at, updated_at, person_type, birth_date, cep, district, created_via, status_changed_at, categories, contract_start, contract_end) FROM stdin;
\.


--
-- Data for Name: service_situations; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.service_situations (id, account_owner_id, name, detail, created_by, created_at, updated_at, deleted_at) FROM stdin;
\.


--
-- Data for Name: sigma_city_faqs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.sigma_city_faqs (id, city_key, question, answer, tags, "position", created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: sigma_city_marketplace; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.sigma_city_marketplace (id, city_key, label, url, description, "position", created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: sigma_city_packs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.sigma_city_packs (id, city_key, city_label, country, cover_url, is_published, notes, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: sigma_city_recommendations; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.sigma_city_recommendations (id, city_key, type, name, category, rating, user_ratings_total, note, image_url, maps_url, place_id, address, lat, lng, opening_hours, "position", created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: stakeholder_activities; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.stakeholder_activities (id, account_owner_id, stakeholder_type, stakeholder_id, property_id, title, description, status, priority, due_date, created_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: stakeholder_events; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.stakeholder_events (id, account_owner_id, stakeholder_type, stakeholder_id, kind, message, metadata, created_by, created_at) FROM stdin;
\.


--
-- Data for Name: stakeholder_link_aliases; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.stakeholder_link_aliases (id, account_owner_id, alias_kind, alias_value, stakeholder_type, stakeholder_id, created_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: subscriptions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.subscriptions (id, user_id, product_id, price_id, status, current_period_start, current_period_end, cancel_at_period_end, environment, created_at, updated_at, trial_ends_at, admin_notes, is_manual, max_guides_override, billing_paused, stripe_subscription_id, stripe_customer_id, listing_quantity) FROM stdin;
\.


--
-- Data for Name: suppressed_emails; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.suppressed_emails (id) FROM stdin;
\.


--
-- Data for Name: task_completions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.task_completions (id, task_id, log_id, reservation_id, completed_at, completed_by, amount_spent_cents, resolved_by_provider_id, resolution_note, amount_due_cents, resolution_received, cost_payer, cost_payer_id, paid_by, paid_by_id, amount_paid_cents, difference_cents, difference_to, difference_to_id) FROM stdin;
\.


--
-- Data for Name: task_recurrences; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.task_recurrences (id, account_owner_id, property_id, category, title, description, unit, interval_n, anchor_day, start_date, next_date, ends_on, in_cleaning_checklist, status, created_by, created_at, updated_at, series_key) FROM stdin;
\.


--
-- Data for Name: tasks; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.tasks (id, account_owner_id, property_id, owner_contact_id, log_id, reservation_id, title, description, category, priority, due_date, show_in_cleaning, status, completed_at, created_by, created_at, updated_at, amount_spent_cents, recurrence_days, resolved_by_provider_id, resolution_note, cost_payer, cost_payer_id, paid_by, paid_by_id, amount_paid_cents, amount_due_cents, resolution_received, difference_cents, difference_to, difference_to_id, situation, recurrence_id, auto_link_checkout, provider_report_status, provider_report_amount_cents, provider_report_note, provider_report_by, provider_report_by_name, provider_report_at) FROM stdin;
\.


--
-- Data for Name: user_roles; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.user_roles (id, user_id, role, created_at) FROM stdin;
\.


--
-- Data for Name: whatsapp_templates; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.whatsapp_templates (id, owner_id, name, language, category, body, variables, sinch_template_id, status, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: messages; Type: TABLE DATA; Schema: realtime; Owner: -
--

COPY realtime.messages (id, topic, extension, payload, event, private, inserted_at) FROM stdin;
\.


--
-- Data for Name: buckets; Type: TABLE DATA; Schema: storage; Owner: -
--

COPY storage.buckets (id, name, owner, public, file_size_limit, allowed_mime_types, created_at, updated_at) FROM stdin;
reservation-records	reservation-records	\N	f	524288000	\N	2026-12-08 12:45:44.912014+00	\N
owner-documents	owner-documents	\N	f	\N	\N	2026-12-08 12:45:51.730029+00	\N
fiscal-documents	fiscal-documents	\N	f	10485760	{application/xml,text/xml,application/pdf}	2026-12-08 12:45:57.827089+00	\N
assistant-exports	assistant-exports	\N	f	20971520	\N	2026-12-08 12:46:01.013986+00	\N
\.


--
-- Data for Name: objects; Type: TABLE DATA; Schema: storage; Owner: -
--

COPY storage.objects (id, bucket_id, name, owner, owner_id, metadata, path_tokens, created_at, updated_at, last_accessed_at, version) FROM stdin;
\.


--
-- Data for Name: secrets; Type: TABLE DATA; Schema: vault; Owner: -
--

COPY vault.secrets (id, name, secret, description) FROM stdin;
\.


--
-- Name: job_jobid_seq; Type: SEQUENCE SET; Schema: cron; Owner: -
--

SELECT pg_catalog.setval('cron.job_jobid_seq', 38, true);


--
-- Name: job_run_details_runid_seq; Type: SEQUENCE SET; Schema: cron; Owner: -
--

SELECT pg_catalog.setval('cron.job_run_details_runid_seq', 1, false);


--
-- Name: ai_cost_ledger_seq_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.ai_cost_ledger_seq_seq', 1, false);


--
-- Name: email_send_log_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.email_send_log_id_seq', 1, false);


--
-- Name: email_send_state_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.email_send_state_id_seq', 1, false);


--
-- Name: email_unsubscribe_tokens_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.email_unsubscribe_tokens_id_seq', 1, false);


--
-- Name: fila_webhooks_channex_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.fila_webhooks_channex_id_seq', 1, false);


--
-- Name: fiscal_audit_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.fiscal_audit_id_seq', 1, false);


--
-- Name: guest_ai_generation_traces_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.guest_ai_generation_traces_id_seq', 1, false);


--
-- Name: suppressed_emails_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.suppressed_emails_id_seq', 1, false);


--
-- Name: messages_id_seq; Type: SEQUENCE SET; Schema: realtime; Owner: -
--

SELECT pg_catalog.setval('realtime.messages_id_seq', 1, false);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: job job_pkey; Type: CONSTRAINT; Schema: cron; Owner: -
--

ALTER TABLE ONLY cron.job
    ADD CONSTRAINT job_pkey PRIMARY KEY (jobid);


--
-- Name: account_card_checks account_card_checks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_card_checks
    ADD CONSTRAINT account_card_checks_pkey PRIMARY KEY (user_id);


--
-- Name: account_companies account_companies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_companies
    ADD CONSTRAINT account_companies_pkey PRIMARY KEY (owner_id);


--
-- Name: account_member_invites account_member_invites_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_member_invites
    ADD CONSTRAINT account_member_invites_pkey PRIMARY KEY (id);


--
-- Name: account_member_permissions account_member_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_member_permissions
    ADD CONSTRAINT account_member_permissions_pkey PRIMARY KEY (owner_id, member_user_id, permission);


--
-- Name: account_members account_members_owner_id_member_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_members
    ADD CONSTRAINT account_members_owner_id_member_user_id_key UNIQUE (owner_id, member_user_id);


--
-- Name: account_members account_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_members
    ADD CONSTRAINT account_members_pkey PRIMARY KEY (id);


--
-- Name: admin_invites admin_invites_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_invites
    ADD CONSTRAINT admin_invites_email_key UNIQUE (email);


--
-- Name: admin_invites admin_invites_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_invites
    ADD CONSTRAINT admin_invites_pkey PRIMARY KEY (id);


--
-- Name: ai_alerts ai_alerts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_alerts
    ADD CONSTRAINT ai_alerts_pkey PRIMARY KEY (id);


--
-- Name: ai_cost_ledger ai_cost_ledger_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_cost_ledger
    ADD CONSTRAINT ai_cost_ledger_pkey PRIMARY KEY (id);


--
-- Name: ai_price_versions ai_price_versions_identity; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_price_versions
    ADD CONSTRAINT ai_price_versions_identity UNIQUE (route, model_id, modality, rate_category, valid_from, revision);


--
-- Name: ai_price_versions ai_price_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_price_versions
    ADD CONSTRAINT ai_price_versions_pkey PRIMARY KEY (version_key);


--
-- Name: ai_system_docs ai_system_docs_doc_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_system_docs
    ADD CONSTRAINT ai_system_docs_doc_key_key UNIQUE (doc_key);


--
-- Name: ai_system_docs ai_system_docs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_system_docs
    ADD CONSTRAINT ai_system_docs_pkey PRIMARY KEY (id);


--
-- Name: ai_system_events ai_system_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_system_events
    ADD CONSTRAINT ai_system_events_pkey PRIMARY KEY (id);


--
-- Name: ai_usage_events ai_usage_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_usage_events
    ADD CONSTRAINT ai_usage_events_pkey PRIMARY KEY (id);


--
-- Name: airbnb_accounts airbnb_accounts_owner_id_channex_channel_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.airbnb_accounts
    ADD CONSTRAINT airbnb_accounts_owner_id_channex_channel_id_key UNIQUE (owner_id, channex_channel_id);


--
-- Name: airbnb_accounts airbnb_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.airbnb_accounts
    ADD CONSTRAINT airbnb_accounts_pkey PRIMARY KEY (id);


--
-- Name: airbnb_sender_credentials airbnb_sender_credentials_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.airbnb_sender_credentials
    ADD CONSTRAINT airbnb_sender_credentials_pkey PRIMARY KEY (id);


--
-- Name: app_user_connections app_user_connections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_user_connections
    ADD CONSTRAINT app_user_connections_pkey PRIMARY KEY (id);


--
-- Name: app_user_connections app_user_connections_user_id_connector_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_user_connections
    ADD CONSTRAINT app_user_connections_user_id_connector_id_key UNIQUE (user_id, connector_id);


--
-- Name: assistant_budget_settings assistant_budget_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assistant_budget_settings
    ADD CONSTRAINT assistant_budget_settings_pkey PRIMARY KEY (tenant_id);


--
-- Name: assistant_messages assistant_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assistant_messages
    ADD CONSTRAINT assistant_messages_pkey PRIMARY KEY (id);


--
-- Name: assistant_threads assistant_threads_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assistant_threads
    ADD CONSTRAINT assistant_threads_pkey PRIMARY KEY (id);


--
-- Name: assistant_turn_costs assistant_turn_costs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assistant_turn_costs
    ADD CONSTRAINT assistant_turn_costs_pkey PRIMARY KEY (id);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: billing_period_snapshots billing_period_snapshots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.billing_period_snapshots
    ADD CONSTRAINT billing_period_snapshots_pkey PRIMARY KEY (owner_id, period_date);


--
-- Name: billing_sync_queue billing_sync_queue_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.billing_sync_queue
    ADD CONSTRAINT billing_sync_queue_pkey PRIMARY KEY (owner_id);


--
-- Name: billing_terms billing_terms_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.billing_terms
    ADD CONSTRAINT billing_terms_pkey PRIMARY KEY (owner_id);


--
-- Name: channex_api_logs channex_api_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.channex_api_logs
    ADD CONSTRAINT channex_api_logs_pkey PRIMARY KEY (id);


--
-- Name: channex_ari_calendar channex_ari_calendar_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.channex_ari_calendar
    ADD CONSTRAINT channex_ari_calendar_pkey PRIMARY KEY (id);


--
-- Name: channex_ari_calendar channex_ari_calendar_rate_plan_id_date_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.channex_ari_calendar
    ADD CONSTRAINT channex_ari_calendar_rate_plan_id_date_key UNIQUE (rate_plan_id, date);


--
-- Name: channex_ari_outbox channex_ari_outbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.channex_ari_outbox
    ADD CONSTRAINT channex_ari_outbox_pkey PRIMARY KEY (id);


--
-- Name: channex_booking_acks channex_booking_acks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.channex_booking_acks
    ADD CONSTRAINT channex_booking_acks_pkey PRIMARY KEY (revision_id);


--
-- Name: channex_calendar_import channex_calendar_import_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.channex_calendar_import
    ADD CONSTRAINT channex_calendar_import_pkey PRIMARY KEY (rate_plan_id, date);


--
-- Name: channex_pricing_keys channex_pricing_keys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.channex_pricing_keys
    ADD CONSTRAINT channex_pricing_keys_pkey PRIMARY KEY (owner_id);


--
-- Name: channex_raw_records channex_raw_records_entity_type_channex_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.channex_raw_records
    ADD CONSTRAINT channex_raw_records_entity_type_channex_id_key UNIQUE (entity_type, channex_id);


--
-- Name: channex_raw_records channex_raw_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.channex_raw_records
    ADD CONSTRAINT channex_raw_records_pkey PRIMARY KEY (id);


--
-- Name: channex_schema_registry channex_schema_registry_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.channex_schema_registry
    ADD CONSTRAINT channex_schema_registry_pkey PRIMARY KEY (source, path);


--
-- Name: channex_twin_links channex_twin_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.channex_twin_links
    ADD CONSTRAINT channex_twin_links_pkey PRIMARY KEY (id);


--
-- Name: channex_twin_links channex_twin_links_twin_listing_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.channex_twin_links
    ADD CONSTRAINT channex_twin_links_twin_listing_id_key UNIQUE (twin_listing_id);


--
-- Name: channex_unit_locks channex_unit_locks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.channex_unit_locks
    ADD CONSTRAINT channex_unit_locks_pkey PRIMARY KEY (property_id);


--
-- Name: channex_writeback_log channex_writeback_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.channex_writeback_log
    ADD CONSTRAINT channex_writeback_log_pkey PRIMARY KEY (id);


--
-- Name: chat_message_feedback chat_message_feedback_message_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_message_feedback
    ADD CONSTRAINT chat_message_feedback_message_id_key UNIQUE (message_id);


--
-- Name: chat_message_feedback chat_message_feedback_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_message_feedback
    ADD CONSTRAINT chat_message_feedback_pkey PRIMARY KEY (id);


--
-- Name: city_daily_news city_daily_news_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.city_daily_news
    ADD CONSTRAINT city_daily_news_pkey PRIMARY KEY (city_key, date);


--
-- Name: city_daily_pulse city_daily_pulse_city_key_date_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.city_daily_pulse
    ADD CONSTRAINT city_daily_pulse_city_key_date_key UNIQUE (city_key, date);


--
-- Name: city_daily_pulse city_daily_pulse_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.city_daily_pulse
    ADD CONSTRAINT city_daily_pulse_pkey PRIMARY KEY (id);


--
-- Name: city_reference_group_members city_reference_group_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.city_reference_group_members
    ADD CONSTRAINT city_reference_group_members_pkey PRIMARY KEY (group_id, property_id);


--
-- Name: city_reference_group_members city_reference_group_members_property_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.city_reference_group_members
    ADD CONSTRAINT city_reference_group_members_property_id_key UNIQUE (property_id);


--
-- Name: city_reference_groups city_reference_groups_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.city_reference_groups
    ADD CONSTRAINT city_reference_groups_pkey PRIMARY KEY (id);


--
-- Name: city_reference_jobs city_reference_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.city_reference_jobs
    ADD CONSTRAINT city_reference_jobs_pkey PRIMARY KEY (id);


--
-- Name: city_references city_references_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.city_references
    ADD CONSTRAINT city_references_pkey PRIMARY KEY (id);


--
-- Name: clicksign_documents clicksign_documents_account_owner_id_document_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clicksign_documents
    ADD CONSTRAINT clicksign_documents_account_owner_id_document_key_key UNIQUE (account_owner_id, document_key);


--
-- Name: clicksign_documents clicksign_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clicksign_documents
    ADD CONSTRAINT clicksign_documents_pkey PRIMARY KEY (id);


--
-- Name: email_send_log email_send_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_send_log
    ADD CONSTRAINT email_send_log_pkey PRIMARY KEY (id);


--
-- Name: email_send_state email_send_state_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_send_state
    ADD CONSTRAINT email_send_state_pkey PRIMARY KEY (id);


--
-- Name: email_unsubscribe_tokens email_unsubscribe_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_unsubscribe_tokens
    ADD CONSTRAINT email_unsubscribe_tokens_pkey PRIMARY KEY (id);


--
-- Name: fila_webhooks_channex fila_webhooks_channex_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fila_webhooks_channex
    ADD CONSTRAINT fila_webhooks_channex_pkey PRIMARY KEY (id);


--
-- Name: fiscal_attempt_evidence fiscal_attempt_evidence_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_attempt_evidence
    ADD CONSTRAINT fiscal_attempt_evidence_pkey PRIMARY KEY (id);


--
-- Name: fiscal_audit fiscal_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_audit
    ADD CONSTRAINT fiscal_audit_pkey PRIMARY KEY (id);


--
-- Name: fiscal_authorization_consumptions fiscal_authorization_consumptions_authorization_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_authorization_consumptions
    ADD CONSTRAINT fiscal_authorization_consumptions_authorization_id_key UNIQUE (authorization_id);


--
-- Name: fiscal_authorization_consumptions fiscal_authorization_consumptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_authorization_consumptions
    ADD CONSTRAINT fiscal_authorization_consumptions_pkey PRIMARY KEY (id);


--
-- Name: fiscal_companies fiscal_companies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_companies
    ADD CONSTRAINT fiscal_companies_pkey PRIMARY KEY (id);


--
-- Name: fiscal_document_files fiscal_document_files_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_document_files
    ADD CONSTRAINT fiscal_document_files_pkey PRIMARY KEY (id);


--
-- Name: fiscal_document_files fiscal_document_files_storage_path_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_document_files
    ADD CONSTRAINT fiscal_document_files_storage_path_key UNIQUE (storage_path);


--
-- Name: fiscal_documents fiscal_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_documents
    ADD CONSTRAINT fiscal_documents_pkey PRIMARY KEY (id);


--
-- Name: fiscal_operation_attempts fiscal_operation_attempts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_operation_attempts
    ADD CONSTRAINT fiscal_operation_attempts_pkey PRIMARY KEY (id);


--
-- Name: fiscal_operation_authorizations fiscal_operation_authorizations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_operation_authorizations
    ADD CONSTRAINT fiscal_operation_authorizations_pkey PRIMARY KEY (id);


--
-- Name: fiscal_operations fiscal_operations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_operations
    ADD CONSTRAINT fiscal_operations_pkey PRIMARY KEY (id);


--
-- Name: fiscal_provider_connections fiscal_provider_connections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_provider_connections
    ADD CONSTRAINT fiscal_provider_connections_pkey PRIMARY KEY (id);


--
-- Name: fiscal_services fiscal_services_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_services
    ADD CONSTRAINT fiscal_services_pkey PRIMARY KEY (id);


--
-- Name: fiscal_tenant_enablement fiscal_tenant_enablement_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_tenant_enablement
    ADD CONSTRAINT fiscal_tenant_enablement_pkey PRIMARY KEY (owner_id);


--
-- Name: fiscal_webhook_events fiscal_webhook_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_webhook_events
    ADD CONSTRAINT fiscal_webhook_events_pkey PRIMARY KEY (id);


--
-- Name: full_connect_conductors full_connect_conductors_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.full_connect_conductors
    ADD CONSTRAINT full_connect_conductors_pkey PRIMARY KEY (property_id);


--
-- Name: guest_ai_generation_traces guest_ai_generation_traces_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_ai_generation_traces
    ADD CONSTRAINT guest_ai_generation_traces_pkey PRIMARY KEY (id);


--
-- Name: guest_ai_guest_identities guest_ai_guest_identities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_ai_guest_identities
    ADD CONSTRAINT guest_ai_guest_identities_pkey PRIMARY KEY (tenant_id, kind, value);


--
-- Name: guest_ai_guest_profiles guest_ai_guest_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_ai_guest_profiles
    ADD CONSTRAINT guest_ai_guest_profiles_pkey PRIMARY KEY (canonical_id);


--
-- Name: guest_ai_guest_profiles guest_ai_guest_profiles_tenant_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_ai_guest_profiles
    ADD CONSTRAINT guest_ai_guest_profiles_tenant_key UNIQUE (tenant_id, canonical_id);


--
-- Name: guest_ai_human_decisions guest_ai_human_decisions_one_per_message; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_ai_human_decisions
    ADD CONSTRAINT guest_ai_human_decisions_one_per_message UNIQUE (trigger_message_id);


--
-- Name: guest_ai_human_decisions guest_ai_human_decisions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_ai_human_decisions
    ADD CONSTRAINT guest_ai_human_decisions_pkey PRIMARY KEY (id);


--
-- Name: guest_ai_incidents guest_ai_incidents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_ai_incidents
    ADD CONSTRAINT guest_ai_incidents_pkey PRIMARY KEY (id);


--
-- Name: guest_ai_listing_ai_periods guest_ai_listing_ai_periods_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_ai_listing_ai_periods
    ADD CONSTRAINT guest_ai_listing_ai_periods_pkey PRIMARY KEY (id);


--
-- Name: guest_ai_ops_actions guest_ai_ops_actions_one_per_message; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_ai_ops_actions
    ADD CONSTRAINT guest_ai_ops_actions_one_per_message UNIQUE (trigger_message_id, action);


--
-- Name: guest_ai_ops_actions guest_ai_ops_actions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_ai_ops_actions
    ADD CONSTRAINT guest_ai_ops_actions_pkey PRIMARY KEY (id);


--
-- Name: guest_ai_regional_situations guest_ai_regional_situations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_ai_regional_situations
    ADD CONSTRAINT guest_ai_regional_situations_pkey PRIMARY KEY (id);


--
-- Name: guest_ai_stay_memory_attempts guest_ai_stay_memory_attempts_lease_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_ai_stay_memory_attempts
    ADD CONSTRAINT guest_ai_stay_memory_attempts_lease_token_key UNIQUE (lease_token);


--
-- Name: guest_ai_stay_memory_attempts guest_ai_stay_memory_attempts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_ai_stay_memory_attempts
    ADD CONSTRAINT guest_ai_stay_memory_attempts_pkey PRIMARY KEY (id);


--
-- Name: guest_ai_stay_memory_runs guest_ai_stay_memory_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_ai_stay_memory_runs
    ADD CONSTRAINT guest_ai_stay_memory_runs_pkey PRIMARY KEY (reservation_id);


--
-- Name: guest_ai_turns guest_ai_turns_one_per_trigger; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_ai_turns
    ADD CONSTRAINT guest_ai_turns_one_per_trigger UNIQUE (conversation_id, trigger_message_id);


--
-- Name: guest_ai_turns guest_ai_turns_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_ai_turns
    ADD CONSTRAINT guest_ai_turns_pkey PRIMARY KEY (id);


--
-- Name: guest_arrival_status guest_arrival_status_log_id_kind_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_arrival_status
    ADD CONSTRAINT guest_arrival_status_log_id_kind_key UNIQUE (log_id, kind);


--
-- Name: guest_arrival_status guest_arrival_status_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_arrival_status
    ADD CONSTRAINT guest_arrival_status_pkey PRIMARY KEY (id);


--
-- Name: guest_arrival_status guest_arrival_status_reservation_id_kind_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_arrival_status
    ADD CONSTRAINT guest_arrival_status_reservation_id_kind_key UNIQUE (reservation_id, kind);


--
-- Name: guest_itineraries guest_itineraries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_itineraries
    ADD CONSTRAINT guest_itineraries_pkey PRIMARY KEY (id);


--
-- Name: guest_itineraries guest_itineraries_property_id_guest_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_itineraries
    ADD CONSTRAINT guest_itineraries_property_id_guest_key_key UNIQUE (property_id, guest_key);


--
-- Name: guest_push_subscriptions guest_push_subscriptions_endpoint_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_push_subscriptions
    ADD CONSTRAINT guest_push_subscriptions_endpoint_key UNIQUE (endpoint);


--
-- Name: guest_push_subscriptions guest_push_subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_push_subscriptions
    ADD CONSTRAINT guest_push_subscriptions_pkey PRIMARY KEY (id);


--
-- Name: guide_access_logs guide_access_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guide_access_logs
    ADD CONSTRAINT guide_access_logs_pkey PRIMARY KEY (id);


--
-- Name: guide_section_events guide_section_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guide_section_events
    ADD CONSTRAINT guide_section_events_pkey PRIMARY KEY (id);


--
-- Name: host_behavior host_behavior_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.host_behavior
    ADD CONSTRAINT host_behavior_pkey PRIMARY KEY (id);


--
-- Name: host_faqs host_faqs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.host_faqs
    ADD CONSTRAINT host_faqs_pkey PRIMARY KEY (id);


--
-- Name: host_integration_credentials host_integration_credentials_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.host_integration_credentials
    ADD CONSTRAINT host_integration_credentials_pkey PRIMARY KEY (owner_id, provider);


--
-- Name: host_knowledge host_knowledge_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.host_knowledge
    ADD CONSTRAINT host_knowledge_pkey PRIMARY KEY (id);


--
-- Name: host_whatsapp_config host_whatsapp_config_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.host_whatsapp_config
    ADD CONSTRAINT host_whatsapp_config_pkey PRIMARY KEY (owner_id);


--
-- Name: landing_leads landing_leads_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.landing_leads
    ADD CONSTRAINT landing_leads_pkey PRIMARY KEY (id);


--
-- Name: malvo_accounts malvo_accounts_malvo_account_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.malvo_accounts
    ADD CONSTRAINT malvo_accounts_malvo_account_id_key UNIQUE (malvo_account_id);


--
-- Name: malvo_accounts malvo_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.malvo_accounts
    ADD CONSTRAINT malvo_accounts_pkey PRIMARY KEY (id);


--
-- Name: malvo_items malvo_items_malvo_item_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.malvo_items
    ADD CONSTRAINT malvo_items_malvo_item_id_key UNIQUE (malvo_item_id);


--
-- Name: malvo_items malvo_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.malvo_items
    ADD CONSTRAINT malvo_items_pkey PRIMARY KEY (id);


--
-- Name: malvo_raw_records malvo_raw_records_entity_type_malvo_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.malvo_raw_records
    ADD CONSTRAINT malvo_raw_records_entity_type_malvo_id_key UNIQUE (entity_type, malvo_id);


--
-- Name: malvo_raw_records malvo_raw_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.malvo_raw_records
    ADD CONSTRAINT malvo_raw_records_pkey PRIMARY KEY (id);


--
-- Name: malvo_transactions malvo_transactions_malvo_transaction_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.malvo_transactions
    ADD CONSTRAINT malvo_transactions_malvo_transaction_id_key UNIQUE (malvo_transaction_id);


--
-- Name: malvo_transactions malvo_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.malvo_transactions
    ADD CONSTRAINT malvo_transactions_pkey PRIMARY KEY (id);


--
-- Name: malvo_webhook_events malvo_webhook_events_event_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.malvo_webhook_events
    ADD CONSTRAINT malvo_webhook_events_event_id_key UNIQUE (event_id);


--
-- Name: malvo_webhook_events malvo_webhook_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.malvo_webhook_events
    ADD CONSTRAINT malvo_webhook_events_pkey PRIMARY KEY (id);


--
-- Name: ops_push_log ops_push_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ops_push_log
    ADD CONSTRAINT ops_push_log_pkey PRIMARY KEY (id);


--
-- Name: owner_ledger_entries owner_ledger_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.owner_ledger_entries
    ADD CONSTRAINT owner_ledger_entries_pkey PRIMARY KEY (id);


--
-- Name: owner_loose_documents owner_loose_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.owner_loose_documents
    ADD CONSTRAINT owner_loose_documents_pkey PRIMARY KEY (id);


--
-- Name: permission_assignments permission_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_assignments
    ADD CONSTRAINT permission_assignments_pkey PRIMARY KEY (id);


--
-- Name: permission_assignments permission_assignments_tenant_id_user_id_permission_node_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_assignments
    ADD CONSTRAINT permission_assignments_tenant_id_user_id_permission_node_id_key UNIQUE (tenant_id, user_id, permission_node_id, scope_type, scope_id);


--
-- Name: permission_audit permission_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_audit
    ADD CONSTRAINT permission_audit_pkey PRIMARY KEY (id);


--
-- Name: permission_migration_status permission_migration_status_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_migration_status
    ADD CONSTRAINT permission_migration_status_pkey PRIMARY KEY (id);


--
-- Name: permission_migration_status permission_migration_status_tenant_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_migration_status
    ADD CONSTRAINT permission_migration_status_tenant_id_key UNIQUE (tenant_id);


--
-- Name: permission_node_slug_history permission_node_slug_history_old_slug_new_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_node_slug_history
    ADD CONSTRAINT permission_node_slug_history_old_slug_new_slug_key UNIQUE (old_slug, new_slug);


--
-- Name: permission_node_slug_history permission_node_slug_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_node_slug_history
    ADD CONSTRAINT permission_node_slug_history_pkey PRIMARY KEY (id);


--
-- Name: permission_nodes permission_nodes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_nodes
    ADD CONSTRAINT permission_nodes_pkey PRIMARY KEY (id);


--
-- Name: permission_nodes permission_nodes_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_nodes
    ADD CONSTRAINT permission_nodes_slug_key UNIQUE (slug);


--
-- Name: permission_sync_runs permission_sync_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_sync_runs
    ADD CONSTRAINT permission_sync_runs_pkey PRIMARY KEY (id);


--
-- Name: poi_categories poi_categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.poi_categories
    ADD CONSTRAINT poi_categories_pkey PRIMARY KEY (id);


--
-- Name: poi_categories poi_categories_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.poi_categories
    ADD CONSTRAINT poi_categories_slug_key UNIQUE (slug);


--
-- Name: poi_engagement_events poi_engagement_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.poi_engagement_events
    ADD CONSTRAINT poi_engagement_events_pkey PRIMARY KEY (id);


--
-- Name: poi_tags poi_tags_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.poi_tags
    ADD CONSTRAINT poi_tags_pkey PRIMARY KEY (id);


--
-- Name: poi_tags poi_tags_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.poi_tags
    ADD CONSTRAINT poi_tags_slug_key UNIQUE (slug);


--
-- Name: profiles profiles_cpf_digits_chk; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_cpf_digits_chk CHECK (((cpf IS NULL) OR (cpf ~ '^[0-9]{11}$'::text))) NOT VALID;


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);


--
-- Name: properties properties_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.properties
    ADD CONSTRAINT properties_pkey PRIMARY KEY (id);


--
-- Name: properties properties_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.properties
    ADD CONSTRAINT properties_slug_key UNIQUE (slug);


--
-- Name: property_assignments property_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_assignments
    ADD CONSTRAINT property_assignments_pkey PRIMARY KEY (id);


--
-- Name: property_assignments property_assignments_tenant_id_property_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_assignments
    ADD CONSTRAINT property_assignments_tenant_id_property_id_user_id_key UNIQUE (tenant_id, property_id, user_id);


--
-- Name: property_chat_conversations property_chat_conversations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_chat_conversations
    ADD CONSTRAINT property_chat_conversations_pkey PRIMARY KEY (id);


--
-- Name: property_chat_messages property_chat_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_chat_messages
    ADD CONSTRAINT property_chat_messages_pkey PRIMARY KEY (id);


--
-- Name: property_checkout_items property_checkout_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_checkout_items
    ADD CONSTRAINT property_checkout_items_pkey PRIMARY KEY (id);


--
-- Name: property_daily_tips property_daily_tips_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_daily_tips
    ADD CONSTRAINT property_daily_tips_pkey PRIMARY KEY (id);


--
-- Name: property_daily_tips property_daily_tips_property_id_date_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_daily_tips
    ADD CONSTRAINT property_daily_tips_property_id_date_key UNIQUE (property_id, date);


--
-- Name: property_details property_details_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_details
    ADD CONSTRAINT property_details_pkey PRIMARY KEY (id);


--
-- Name: property_emergency_contacts property_emergency_contacts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_emergency_contacts
    ADD CONSTRAINT property_emergency_contacts_pkey PRIMARY KEY (id);


--
-- Name: property_faqs property_faqs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_faqs
    ADD CONSTRAINT property_faqs_pkey PRIMARY KEY (id);


--
-- Name: property_listing_raw_data property_listing_raw_data_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_listing_raw_data
    ADD CONSTRAINT property_listing_raw_data_pkey PRIMARY KEY (id);


--
-- Name: property_listing_raw_data property_listing_raw_data_property_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_listing_raw_data
    ADD CONSTRAINT property_listing_raw_data_property_id_key UNIQUE (property_id);


--
-- Name: property_manual_items property_manual_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_manual_items
    ADD CONSTRAINT property_manual_items_pkey PRIMARY KEY (id);


--
-- Name: property_owners property_owners_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_owners
    ADD CONSTRAINT property_owners_pkey PRIMARY KEY (id);


--
-- Name: property_playbook_entries property_playbook_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_playbook_entries
    ADD CONSTRAINT property_playbook_entries_pkey PRIMARY KEY (id);


--
-- Name: property_playbook_entries property_playbook_entries_property_id_field_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_playbook_entries
    ADD CONSTRAINT property_playbook_entries_property_id_field_key_key UNIQUE (property_id, field_key);


--
-- Name: property_providers property_providers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_providers
    ADD CONSTRAINT property_providers_pkey PRIMARY KEY (id);


--
-- Name: property_providers property_providers_property_id_provider_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_providers
    ADD CONSTRAINT property_providers_property_id_provider_id_key UNIQUE (property_id, provider_id);


--
-- Name: property_rec_exclusions property_rec_exclusions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_rec_exclusions
    ADD CONSTRAINT property_rec_exclusions_pkey PRIMARY KEY (property_id, scope, place_id);


--
-- Name: property_recommendations property_recommendations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_recommendations
    ADD CONSTRAINT property_recommendations_pkey PRIMARY KEY (id);


--
-- Name: property_reservations property_reservations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_reservations
    ADD CONSTRAINT property_reservations_pkey PRIMARY KEY (id);


--
-- Name: property_reservations property_reservations_property_id_source_external_uid_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_reservations
    ADD CONSTRAINT property_reservations_property_id_source_external_uid_key UNIQUE (property_id, source, external_uid);


--
-- Name: property_slug_history property_slug_history_old_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_slug_history
    ADD CONSTRAINT property_slug_history_old_slug_key UNIQUE (old_slug);


--
-- Name: property_slug_history property_slug_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_slug_history
    ADD CONSTRAINT property_slug_history_pkey PRIMARY KEY (id);


--
-- Name: property_types property_types_account_owner_id_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_types
    ADD CONSTRAINT property_types_account_owner_id_slug_key UNIQUE (account_owner_id, slug);


--
-- Name: property_types property_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_types
    ADD CONSTRAINT property_types_pkey PRIMARY KEY (id);


--
-- Name: propriedades propriedades_channex_listing_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.propriedades
    ADD CONSTRAINT propriedades_channex_listing_id_key UNIQUE (channex_listing_id);


--
-- Name: propriedades propriedades_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.propriedades
    ADD CONSTRAINT propriedades_pkey PRIMARY KEY (id);


--
-- Name: provider_categories provider_categories_account_owner_id_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_categories
    ADD CONSTRAINT provider_categories_account_owner_id_slug_key UNIQUE (account_owner_id, slug);


--
-- Name: provider_categories provider_categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_categories
    ADD CONSTRAINT provider_categories_pkey PRIMARY KEY (id);


--
-- Name: public_rate_hits public_rate_hits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.public_rate_hits
    ADD CONSTRAINT public_rate_hits_pkey PRIMARY KEY (key);


--
-- Name: push_subscriptions push_subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id);


--
-- Name: push_subscriptions push_subscriptions_user_id_endpoint_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_user_id_endpoint_key UNIQUE (user_id, endpoint);


--
-- Name: reservas reservas_codigo_reserva_channex_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas
    ADD CONSTRAINT reservas_codigo_reserva_channex_key UNIQUE (codigo_reserva_channex);


--
-- Name: reservas reservas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas
    ADD CONSTRAINT reservas_pkey PRIMARY KEY (id);


--
-- Name: reservation_events reservation_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_events
    ADD CONSTRAINT reservation_events_pkey PRIMARY KEY (id);


--
-- Name: reservation_group_votes reservation_group_votes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_group_votes
    ADD CONSTRAINT reservation_group_votes_pkey PRIMARY KEY (id);


--
-- Name: reservation_group_votes reservation_group_votes_property_id_checkin_date_checkout_d_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_group_votes
    ADD CONSTRAINT reservation_group_votes_property_id_checkin_date_checkout_d_key UNIQUE (property_id, checkin_date, checkout_date, normalized_name);


--
-- Name: reservation_records reservation_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_records
    ADD CONSTRAINT reservation_records_pkey PRIMARY KEY (id);


--
-- Name: reservation_records_trash reservation_records_trash_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_records_trash
    ADD CONSTRAINT reservation_records_trash_pkey PRIMARY KEY (id);


--
-- Name: service_providers service_providers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_providers
    ADD CONSTRAINT service_providers_pkey PRIMARY KEY (id);


--
-- Name: service_situations service_situations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_situations
    ADD CONSTRAINT service_situations_pkey PRIMARY KEY (id);


--
-- Name: sigma_city_faqs sigma_city_faqs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sigma_city_faqs
    ADD CONSTRAINT sigma_city_faqs_pkey PRIMARY KEY (id);


--
-- Name: sigma_city_marketplace sigma_city_marketplace_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sigma_city_marketplace
    ADD CONSTRAINT sigma_city_marketplace_pkey PRIMARY KEY (id);


--
-- Name: sigma_city_packs sigma_city_packs_city_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sigma_city_packs
    ADD CONSTRAINT sigma_city_packs_city_key_key UNIQUE (city_key);


--
-- Name: sigma_city_packs sigma_city_packs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sigma_city_packs
    ADD CONSTRAINT sigma_city_packs_pkey PRIMARY KEY (id);


--
-- Name: sigma_city_recommendations sigma_city_recommendations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sigma_city_recommendations
    ADD CONSTRAINT sigma_city_recommendations_pkey PRIMARY KEY (id);


--
-- Name: stakeholder_activities stakeholder_activities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stakeholder_activities
    ADD CONSTRAINT stakeholder_activities_pkey PRIMARY KEY (id);


--
-- Name: stakeholder_events stakeholder_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stakeholder_events
    ADD CONSTRAINT stakeholder_events_pkey PRIMARY KEY (id);


--
-- Name: stakeholder_link_aliases stakeholder_link_aliases_account_owner_id_alias_kind_alias__key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stakeholder_link_aliases
    ADD CONSTRAINT stakeholder_link_aliases_account_owner_id_alias_kind_alias__key UNIQUE (account_owner_id, alias_kind, alias_value);


--
-- Name: stakeholder_link_aliases stakeholder_link_aliases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stakeholder_link_aliases
    ADD CONSTRAINT stakeholder_link_aliases_pkey PRIMARY KEY (id);


--
-- Name: subscriptions subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_pkey PRIMARY KEY (id);


--
-- Name: subscriptions subscriptions_stripe_subscription_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_stripe_subscription_id_key UNIQUE (stripe_subscription_id);


--
-- Name: suppressed_emails suppressed_emails_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppressed_emails
    ADD CONSTRAINT suppressed_emails_pkey PRIMARY KEY (id);


--
-- Name: task_completions task_completions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_completions
    ADD CONSTRAINT task_completions_pkey PRIMARY KEY (id);


--
-- Name: task_completions task_completions_task_log_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_completions
    ADD CONSTRAINT task_completions_task_log_key UNIQUE (task_id, log_id);


--
-- Name: task_completions task_completions_task_reservation_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_completions
    ADD CONSTRAINT task_completions_task_reservation_key UNIQUE (task_id, reservation_id);


--
-- Name: task_recurrences task_recurrences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_recurrences
    ADD CONSTRAINT task_recurrences_pkey PRIMARY KEY (id);


--
-- Name: tasks tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_pkey PRIMARY KEY (id);


--
-- Name: airbnb_sender_credentials unique_tenant_channel_cred; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.airbnb_sender_credentials
    ADD CONSTRAINT unique_tenant_channel_cred UNIQUE (owner_id, channex_channel_id);


--
-- Name: user_roles user_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_user_id_role_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_role_key UNIQUE (user_id, role);


--
-- Name: whatsapp_templates whatsapp_templates_owner_id_name_language_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_templates
    ADD CONSTRAINT whatsapp_templates_owner_id_name_language_key UNIQUE (owner_id, name, language);


--
-- Name: whatsapp_templates whatsapp_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_templates
    ADD CONSTRAINT whatsapp_templates_pkey PRIMARY KEY (id);


--
-- Name: messages messages_pkey; Type: CONSTRAINT; Schema: realtime; Owner: -
--

ALTER TABLE ONLY realtime.messages
    ADD CONSTRAINT messages_pkey PRIMARY KEY (id);


--
-- Name: buckets buckets_pkey; Type: CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.buckets
    ADD CONSTRAINT buckets_pkey PRIMARY KEY (id);


--
-- Name: objects objects_pkey; Type: CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.objects
    ADD CONSTRAINT objects_pkey PRIMARY KEY (id);


--
-- Name: secrets secrets_name_key; Type: CONSTRAINT; Schema: vault; Owner: -
--

ALTER TABLE ONLY vault.secrets
    ADD CONSTRAINT secrets_name_key UNIQUE (name);


--
-- Name: secrets secrets_pkey; Type: CONSTRAINT; Schema: vault; Owner: -
--

ALTER TABLE ONLY vault.secrets
    ADD CONSTRAINT secrets_pkey PRIMARY KEY (id);


--
-- Name: account_companies_cnpj_uidx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX account_companies_cnpj_uidx ON public.account_companies USING btree (cnpj) WHERE (cnpj IS NOT NULL);


--
-- Name: ai_alerts_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_alerts_status_idx ON public.ai_alerts USING btree (status, created_at DESC);


--
-- Name: ai_alerts_tenant_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_alerts_tenant_idx ON public.ai_alerts USING btree (tenant_id, created_at DESC);


--
-- Name: ai_cost_ledger_attempt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_cost_ledger_attempt_idx ON public.ai_cost_ledger USING btree (attempt_id, event);


--
-- Name: ai_cost_ledger_budget_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_cost_ledger_budget_idx ON public.ai_cost_ledger USING btree (tenant_id, budget_at) WHERE ((event = 'attempt_open'::text) AND (budget_domain = 'guest_ai'::text));


--
-- Name: ai_cost_ledger_call_attempt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ai_cost_ledger_call_attempt_idx ON public.ai_cost_ledger USING btree (ai_call_id, attempt_no) WHERE (event = ANY (ARRAY['attempt_open'::text, 'blocked'::text]));


--
-- Name: ai_cost_ledger_conversation_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_cost_ledger_conversation_idx ON public.ai_cost_ledger USING btree (conversation_id, occurred_at) WHERE (event = 'attempt_open'::text);


--
-- Name: ai_cost_ledger_occurred_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_cost_ledger_occurred_idx ON public.ai_cost_ledger USING btree (occurred_at) WHERE (event = 'attempt_open'::text);


--
-- Name: ai_cost_ledger_one_settlement_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ai_cost_ledger_one_settlement_idx ON public.ai_cost_ledger USING btree (attempt_id) WHERE (event = 'attempt_settled'::text);


--
-- Name: ai_cost_ledger_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_cost_ledger_property_idx ON public.ai_cost_ledger USING btree (property_id, occurred_at) WHERE (event = 'attempt_open'::text);


--
-- Name: ai_cost_ledger_tenant_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_cost_ledger_tenant_idx ON public.ai_cost_ledger USING btree (tenant_id, occurred_at) WHERE (event = 'attempt_open'::text);


--
-- Name: ai_cost_ledger_turn_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_cost_ledger_turn_idx ON public.ai_cost_ledger USING btree (turn_id) WHERE ((event = 'attempt_open'::text) AND (turn_id IS NOT NULL));


--
-- Name: ai_price_versions_lookup_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_price_versions_lookup_idx ON public.ai_price_versions USING btree (route, model_id, modality, rate_category, valid_from DESC, revision DESC);


--
-- Name: ai_system_docs_kind_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_system_docs_kind_idx ON public.ai_system_docs USING btree (kind);


--
-- Name: ai_system_docs_tsv_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_system_docs_tsv_idx ON public.ai_system_docs USING gin (tsv);


--
-- Name: ai_system_events_actor_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_system_events_actor_idx ON public.ai_system_events USING btree (actor_type, actor_id);


--
-- Name: ai_system_events_category_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_system_events_category_idx ON public.ai_system_events USING btree (event_category, created_at DESC);


--
-- Name: ai_system_events_conversation_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_system_events_conversation_idx ON public.ai_system_events USING btree (conversation_id, created_at DESC);


--
-- Name: ai_system_events_correlation_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_system_events_correlation_idx ON public.ai_system_events USING btree (correlation_id, created_at);


--
-- Name: ai_system_events_severity_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_system_events_severity_idx ON public.ai_system_events USING btree (severity, created_at DESC);


--
-- Name: ai_system_events_tenant_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_system_events_tenant_created_idx ON public.ai_system_events USING btree (tenant_id, created_at DESC);


--
-- Name: ai_system_events_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_system_events_type_idx ON public.ai_system_events USING btree (event_type, created_at DESC);


--
-- Name: ai_usage_events_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_usage_events_created_idx ON public.ai_usage_events USING btree (created_at DESC);


--
-- Name: ai_usage_events_owner_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_usage_events_owner_idx ON public.ai_usage_events USING btree (owner_id, created_at DESC);


--
-- Name: ai_usage_events_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_usage_events_property_idx ON public.ai_usage_events USING btree (property_id, created_at DESC);


--
-- Name: airbnb_accounts_channel_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX airbnb_accounts_channel_idx ON public.airbnb_accounts USING btree (channex_channel_id);


--
-- Name: airbnb_sender_credentials_channel_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX airbnb_sender_credentials_channel_idx ON public.airbnb_sender_credentials USING btree (channex_channel_id);


--
-- Name: assistant_messages_thread_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX assistant_messages_thread_idx ON public.assistant_messages USING btree (thread_id, created_at);


--
-- Name: assistant_threads_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX assistant_threads_user_idx ON public.assistant_threads USING btree (user_id, updated_at DESC);


--
-- Name: assistant_turn_costs_account_day; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX assistant_turn_costs_account_day ON public.assistant_turn_costs USING btree (account_id, created_at DESC);


--
-- Name: assistant_turn_costs_user_day; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX assistant_turn_costs_user_day ON public.assistant_turn_costs USING btree (user_id, created_at DESC);


--
-- Name: audit_logs_action_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_logs_action_idx ON public.audit_logs USING btree (action);


--
-- Name: audit_logs_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_logs_created_at_idx ON public.audit_logs USING btree (created_at DESC);


--
-- Name: audit_logs_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_logs_user_id_idx ON public.audit_logs USING btree (user_id);


--
-- Name: channex_api_logs_ari_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX channex_api_logs_ari_idx ON public.channex_api_logs USING btree (is_ari, created_at DESC);


--
-- Name: channex_ari_outbox_dedupe_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX channex_ari_outbox_dedupe_idx ON public.channex_ari_outbox USING btree (dedupe_key) WHERE (status = 'pending'::text);


--
-- Name: channex_ari_outbox_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX channex_ari_outbox_pending_idx ON public.channex_ari_outbox USING btree (status, next_attempt_at);


--
-- Name: channex_calendar_import_prop_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX channex_calendar_import_prop_idx ON public.channex_calendar_import USING btree (property_id, date);


--
-- Name: channex_raw_records_parent_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX channex_raw_records_parent_idx ON public.channex_raw_records USING btree (parent_id);


--
-- Name: channex_raw_records_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX channex_raw_records_property_idx ON public.channex_raw_records USING btree (property_id, entity_type);


--
-- Name: channex_twin_links_owner_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX channex_twin_links_owner_idx ON public.channex_twin_links USING btree (owner_id);


--
-- Name: channex_twin_links_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX channex_twin_links_property_idx ON public.channex_twin_links USING btree (property_id);


--
-- Name: channex_writeback_log_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX channex_writeback_log_property_idx ON public.channex_writeback_log USING btree (property_id, created_at DESC);


--
-- Name: chat_feedback_owner_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chat_feedback_owner_idx ON public.chat_message_feedback USING btree (owner_id, created_at DESC);


--
-- Name: chat_feedback_property_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chat_feedback_property_created_idx ON public.chat_message_feedback USING btree (property_id, created_at DESC);


--
-- Name: chat_feedback_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chat_feedback_property_idx ON public.chat_message_feedback USING btree (property_id);


--
-- Name: city_daily_news_key_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX city_daily_news_key_date_idx ON public.city_daily_news USING btree (city_key, date DESC);


--
-- Name: city_reference_group_members_group_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX city_reference_group_members_group_idx ON public.city_reference_group_members USING btree (group_id);


--
-- Name: city_reference_groups_city_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX city_reference_groups_city_key_idx ON public.city_reference_groups USING btree (city_key);


--
-- Name: city_reference_jobs_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX city_reference_jobs_unique ON public.city_reference_jobs USING btree (city_key, COALESCE(state, ''::text), country);


--
-- Name: city_references_lookup; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX city_references_lookup ON public.city_references USING btree (city_key, country) WHERE (is_hidden = false);


--
-- Name: city_references_unique_group_name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX city_references_unique_group_name ON public.city_references USING btree (group_id, lower(name)) WHERE ((group_id IS NOT NULL) AND (place_id IS NULL));


--
-- Name: city_references_unique_group_place; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX city_references_unique_group_place ON public.city_references USING btree (group_id, place_id) WHERE ((group_id IS NOT NULL) AND (place_id IS NOT NULL));


--
-- Name: city_references_unique_legacy_name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX city_references_unique_legacy_name ON public.city_references USING btree (city_key, COALESCE(state, ''::text), country, lower(name)) WHERE ((property_id IS NULL) AND (group_id IS NULL) AND (place_id IS NULL));


--
-- Name: city_references_unique_legacy_place; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX city_references_unique_legacy_place ON public.city_references USING btree (city_key, COALESCE(state, ''::text), country, place_id) WHERE ((property_id IS NULL) AND (group_id IS NULL) AND (place_id IS NOT NULL));


--
-- Name: city_references_unique_property_name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX city_references_unique_property_name ON public.city_references USING btree (property_id, lower(name)) WHERE ((property_id IS NOT NULL) AND (group_id IS NULL) AND (place_id IS NULL));


--
-- Name: city_references_unique_property_place; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX city_references_unique_property_place ON public.city_references USING btree (property_id, place_id) WHERE ((property_id IS NOT NULL) AND (group_id IS NULL) AND (place_id IS NOT NULL));


--
-- Name: clicksign_documents_account_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX clicksign_documents_account_idx ON public.clicksign_documents USING btree (account_owner_id, status);


--
-- Name: clicksign_documents_stakeholder_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX clicksign_documents_stakeholder_idx ON public.clicksign_documents USING btree (stakeholder_type, stakeholder_id);


--
-- Name: guest_ai_generation_traces_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_ai_generation_traces_created_idx ON public.guest_ai_generation_traces USING btree (created_at DESC);


--
-- Name: guest_ai_generation_traces_suggestion_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_ai_generation_traces_suggestion_idx ON public.guest_ai_generation_traces USING btree (suggestion_id);


--
-- Name: guest_ai_guest_identities_profile_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_ai_guest_identities_profile_idx ON public.guest_ai_guest_identities USING btree (canonical_id);


--
-- Name: guest_ai_guest_profiles_tenant_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_ai_guest_profiles_tenant_idx ON public.guest_ai_guest_profiles USING btree (tenant_id);


--
-- Name: guest_ai_human_decisions_one_pending_per_conv; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX guest_ai_human_decisions_one_pending_per_conv ON public.guest_ai_human_decisions USING btree (conversation_id) WHERE (status = 'pending'::text);


--
-- Name: guest_ai_human_decisions_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_ai_human_decisions_property_idx ON public.guest_ai_human_decisions USING btree (property_id, created_at DESC);


--
-- Name: guest_ai_incidents_open_by_conv; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_ai_incidents_open_by_conv ON public.guest_ai_incidents USING btree (conversation_id) WHERE (status = 'open'::text);


--
-- Name: guest_ai_incidents_open_by_reservation; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_ai_incidents_open_by_reservation ON public.guest_ai_incidents USING btree (reservation_id) WHERE ((status = 'open'::text) AND (reservation_id IS NOT NULL));


--
-- Name: guest_ai_incidents_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_ai_incidents_property_idx ON public.guest_ai_incidents USING btree (property_id, opened_at DESC);


--
-- Name: guest_ai_listing_ai_periods_open_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX guest_ai_listing_ai_periods_open_idx ON public.guest_ai_listing_ai_periods USING btree (listing_id) WHERE (on_to IS NULL);


--
-- Name: guest_ai_listing_ai_periods_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_ai_listing_ai_periods_property_idx ON public.guest_ai_listing_ai_periods USING btree (property_id, on_from);


--
-- Name: guest_ai_ops_actions_one_per_staff_grant; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX guest_ai_ops_actions_one_per_staff_grant ON public.guest_ai_ops_actions USING btree (evidence_message_id, action) WHERE (action = 'late_checkout'::text);


--
-- Name: guest_ai_ops_actions_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_ai_ops_actions_property_idx ON public.guest_ai_ops_actions USING btree (property_id, created_at DESC);


--
-- Name: guest_ai_ops_actions_reservation_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_ai_ops_actions_reservation_idx ON public.guest_ai_ops_actions USING btree (reservation_id);


--
-- Name: guest_ai_regional_situations_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_ai_regional_situations_active_idx ON public.guest_ai_regional_situations USING btree (owner_id, status, expires_at);


--
-- Name: guest_ai_regional_situations_source_msg_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX guest_ai_regional_situations_source_msg_uq ON public.guest_ai_regional_situations USING btree (source_message_id) WHERE ((source_message_id IS NOT NULL) AND (status = ANY (ARRAY['suggested'::text, 'dismissed'::text])));


--
-- Name: guest_ai_stay_memory_attempts_res_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_ai_stay_memory_attempts_res_idx ON public.guest_ai_stay_memory_attempts USING btree (reservation_id);


--
-- Name: guest_ai_stay_memory_runs_due_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_ai_stay_memory_runs_due_idx ON public.guest_ai_stay_memory_runs USING btree (next_attempt_at) WHERE (status = 'waiting'::text);


--
-- Name: guest_ai_turns_budget_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_ai_turns_budget_idx ON public.guest_ai_turns USING btree (generation_started_at);


--
-- Name: guest_ai_turns_conv_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_ai_turns_conv_idx ON public.guest_ai_turns USING btree (conversation_id, created_at DESC);


--
-- Name: guest_ai_turns_expires_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_ai_turns_expires_idx ON public.guest_ai_turns USING btree (expires_at);


--
-- Name: guest_arrival_status_cleaning_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_arrival_status_cleaning_pending_idx ON public.guest_arrival_status USING btree (property_id) WHERE (cleaning_approval_status = 'pending'::text);


--
-- Name: guest_arrival_status_log_kind_uidx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX guest_arrival_status_log_kind_uidx ON public.guest_arrival_status USING btree (log_id, kind) WHERE (log_id IS NOT NULL);


--
-- Name: guest_arrival_status_manual_open_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_arrival_status_manual_open_idx ON public.guest_arrival_status USING btree (property_id, manual_date) WHERE (manual AND (concluded_at IS NULL));


--
-- Name: guest_arrival_status_manual_reservation_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_arrival_status_manual_reservation_idx ON public.guest_arrival_status USING btree (manual_reservation_id) WHERE (manual_reservation_id IS NOT NULL);


--
-- Name: guest_arrival_status_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_arrival_status_property_idx ON public.guest_arrival_status USING btree (property_id, kind);


--
-- Name: guest_arrival_status_reservation_kind_full_uidx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX guest_arrival_status_reservation_kind_full_uidx ON public.guest_arrival_status USING btree (reservation_id, kind);


--
-- Name: guest_push_by_conversation; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_push_by_conversation ON public.guest_push_subscriptions USING btree (conversation_id) WHERE (conversation_id IS NOT NULL);


--
-- Name: guest_push_by_session; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guest_push_by_session ON public.guest_push_subscriptions USING btree (guest_session_id, property_id);


--
-- Name: guide_access_logs_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guide_access_logs_property_idx ON public.guide_access_logs USING btree (property_id, created_at DESC);


--
-- Name: guide_section_events_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guide_section_events_property_idx ON public.guide_section_events USING btree (property_id, created_at DESC);


--
-- Name: guide_section_events_session_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guide_section_events_session_idx ON public.guide_section_events USING btree (guest_session_id, created_at DESC);


--
-- Name: host_behavior_owner_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX host_behavior_owner_idx ON public.host_behavior USING btree (owner_id, "position");


--
-- Name: host_faqs_owner_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX host_faqs_owner_idx ON public.host_faqs USING btree (owner_id, "position");


--
-- Name: host_knowledge_owner_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX host_knowledge_owner_idx ON public.host_knowledge USING btree (owner_id, "position");


--
-- Name: idx_account_card_checks_customer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_account_card_checks_customer ON public.account_card_checks USING btree (stripe_customer_id);


--
-- Name: idx_account_invites_email; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_account_invites_email ON public.account_member_invites USING btree (lower(email));


--
-- Name: idx_account_invites_pending_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_account_invites_pending_unique ON public.account_member_invites USING btree (owner_id, lower(email)) WHERE (status = 'pending'::text);


--
-- Name: idx_account_member_invites_accepted_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_account_member_invites_accepted_user ON public.account_member_invites USING btree (accepted_user_id);


--
-- Name: idx_account_member_invites_invited_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_account_member_invites_invited_by ON public.account_member_invites USING btree (invited_by);


--
-- Name: idx_account_member_permissions_member_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_account_member_permissions_member_user ON public.account_member_permissions USING btree (member_user_id);


--
-- Name: idx_account_members_invited_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_account_members_invited_by ON public.account_members USING btree (invited_by);


--
-- Name: idx_account_members_member; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_account_members_member ON public.account_members USING btree (member_user_id);


--
-- Name: idx_account_members_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_account_members_owner ON public.account_members USING btree (owner_id);


--
-- Name: idx_admin_invites_accepted_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_admin_invites_accepted_user ON public.admin_invites USING btree (accepted_user_id);


--
-- Name: idx_admin_invites_invited_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_admin_invites_invited_by ON public.admin_invites USING btree (invited_by);


--
-- Name: idx_assistant_messages_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_assistant_messages_user_id ON public.assistant_messages USING btree (user_id);


--
-- Name: idx_billing_sync_queue_due; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_billing_sync_queue_due ON public.billing_sync_queue USING btree (next_attempt_at);


--
-- Name: idx_chat_conv_assigned; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_chat_conv_assigned ON public.property_chat_conversations USING btree (assigned_to) WHERE (assigned_to IS NOT NULL);


--
-- Name: idx_chat_conv_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_chat_conv_status ON public.property_chat_conversations USING btree (status);


--
-- Name: idx_chat_message_feedback_conversation_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_chat_message_feedback_conversation_id ON public.chat_message_feedback USING btree (conversation_id);


--
-- Name: idx_city_daily_pulse_lookup; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_city_daily_pulse_lookup ON public.city_daily_pulse USING btree (city_key, date DESC);


--
-- Name: idx_city_reference_groups_created_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_city_reference_groups_created_by ON public.city_reference_groups USING btree (created_by);


--
-- Name: idx_city_references_group_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_city_references_group_id ON public.city_references USING btree (group_id) WHERE (group_id IS NOT NULL);


--
-- Name: idx_city_references_property_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_city_references_property_id ON public.city_references USING btree (property_id) WHERE (property_id IS NOT NULL);


--
-- Name: idx_clicksign_documents_property_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clicksign_documents_property_id ON public.clicksign_documents USING btree (property_id);


--
-- Name: idx_fila_channex_pendentes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fila_channex_pendentes ON public.fila_webhooks_channex USING btree (processado, id) WHERE (processado = false);


--
-- Name: idx_guest_arrival_status_concluded_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_guest_arrival_status_concluded_at ON public.guest_arrival_status USING btree (concluded_at);


--
-- Name: idx_guest_arrival_status_cred_released_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_guest_arrival_status_cred_released_by ON public.guest_arrival_status USING btree (credentials_released_by);


--
-- Name: idx_guest_arrival_status_credentials_released; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_guest_arrival_status_credentials_released ON public.guest_arrival_status USING btree (property_id) WHERE (credentials_released_at IS NOT NULL);


--
-- Name: idx_guest_arrival_status_late_checkout_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_guest_arrival_status_late_checkout_by ON public.guest_arrival_status USING btree (late_checkout_by);


--
-- Name: idx_guest_arrival_status_provider; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_guest_arrival_status_provider ON public.guest_arrival_status USING btree (assigned_provider_id);


--
-- Name: idx_guest_itineraries_property; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_guest_itineraries_property ON public.guest_itineraries USING btree (property_id, guest_key);


--
-- Name: idx_guest_push_subscriptions_property_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_guest_push_subscriptions_property_id ON public.guest_push_subscriptions USING btree (property_id);


--
-- Name: idx_host_behavior_scope; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_host_behavior_scope ON public.host_behavior USING btree (scope_property_id);


--
-- Name: idx_host_behavior_source_property_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_host_behavior_source_property_id ON public.host_behavior USING btree (source_property_id);


--
-- Name: idx_host_faqs_scope; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_host_faqs_scope ON public.host_faqs USING btree (scope_property_id);


--
-- Name: idx_host_knowledge_scope; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_host_knowledge_scope ON public.host_knowledge USING btree (scope_property_id);


--
-- Name: idx_owner_ledger_entries_created_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_owner_ledger_entries_created_by ON public.owner_ledger_entries USING btree (created_by);


--
-- Name: idx_owner_ledger_entries_property_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_owner_ledger_entries_property_id ON public.owner_ledger_entries USING btree (property_id);


--
-- Name: idx_owner_ledger_entries_stakeholder_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_owner_ledger_entries_stakeholder_id ON public.owner_ledger_entries USING btree (stakeholder_id);


--
-- Name: idx_pcc_claim_requested_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pcc_claim_requested_by ON public.property_chat_conversations USING btree (claim_requested_by) WHERE (claim_requested_by IS NOT NULL);


--
-- Name: idx_pcc_property; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pcc_property ON public.property_chat_conversations USING btree (property_id, last_message_at DESC);


--
-- Name: idx_pcc_session; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pcc_session ON public.property_chat_conversations USING btree (guest_session_id);


--
-- Name: idx_pcm_conv; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pcm_conv ON public.property_chat_messages USING btree (conversation_id, created_at);


--
-- Name: idx_permission_assignments_node_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_permission_assignments_node_id ON public.permission_assignments USING btree (permission_node_id);


--
-- Name: idx_permission_assignments_tenant_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_permission_assignments_tenant_user ON public.permission_assignments USING btree (tenant_id, user_id);


--
-- Name: idx_permission_audit_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_permission_audit_tenant ON public.permission_audit USING btree (tenant_id, created_at DESC);


--
-- Name: idx_permission_migration_status_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_permission_migration_status_status ON public.permission_migration_status USING btree (status);


--
-- Name: idx_plrd_channex_property; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_plrd_channex_property ON public.property_listing_raw_data USING btree (channex_property_id);


--
-- Name: idx_plrd_listing; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_plrd_listing ON public.property_listing_raw_data USING btree (airbnb_listing_id);


--
-- Name: idx_properties_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_properties_owner ON public.properties USING btree (owner_id);


--
-- Name: idx_properties_property_type_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_properties_property_type_id ON public.properties USING btree (property_type_id);


--
-- Name: idx_properties_slug; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_properties_slug ON public.properties USING btree (slug);


--
-- Name: idx_property_assignments_property_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_property_assignments_property_id ON public.property_assignments USING btree (property_id);


--
-- Name: idx_property_assignments_tenant_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_property_assignments_tenant_user ON public.property_assignments USING btree (tenant_id, user_id);


--
-- Name: idx_property_chat_messages_sender_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_property_chat_messages_sender_user_id ON public.property_chat_messages USING btree (sender_user_id);


--
-- Name: idx_property_checkout_items_property_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_property_checkout_items_property_id ON public.property_checkout_items USING btree (property_id);


--
-- Name: idx_property_daily_tips_lookup; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_property_daily_tips_lookup ON public.property_daily_tips USING btree (property_id, date DESC);


--
-- Name: idx_property_emergency_contacts_property_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_property_emergency_contacts_property_id ON public.property_emergency_contacts USING btree (property_id);


--
-- Name: idx_property_faqs_property_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_property_faqs_property_id ON public.property_faqs USING btree (property_id);


--
-- Name: idx_property_manual_items_property_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_property_manual_items_property_id ON public.property_manual_items USING btree (property_id);


--
-- Name: idx_property_owners_created_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_property_owners_created_by ON public.property_owners USING btree (created_by);


--
-- Name: idx_property_providers_account; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_property_providers_account ON public.property_providers USING btree (account_owner_id);


--
-- Name: idx_property_providers_property; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_property_providers_property ON public.property_providers USING btree (property_id);


--
-- Name: idx_property_providers_provider; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_property_providers_provider ON public.property_providers USING btree (provider_id);


--
-- Name: idx_property_reservations_feed; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_property_reservations_feed ON public.property_reservations USING btree (property_id, feed_index);


--
-- Name: idx_property_reservations_property_dates; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_property_reservations_property_dates ON public.property_reservations USING btree (property_id, checkin_date, checkout_date);


--
-- Name: idx_push_subscriptions_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_push_subscriptions_user ON public.push_subscriptions USING btree (user_id) WHERE enabled;


--
-- Name: idx_rec_property; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_rec_property ON public.property_recommendations USING btree (property_id, scope, type);


--
-- Name: idx_reservas_checkin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reservas_checkin ON public.reservas USING btree (data_checkin);


--
-- Name: idx_reservas_propriedade; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reservas_propriedade ON public.reservas USING btree (propriedade_id);


--
-- Name: idx_reservation_records_created_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reservation_records_created_by ON public.reservation_records USING btree (created_by);


--
-- Name: idx_reservation_records_situation_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reservation_records_situation_id ON public.reservation_records USING btree (situation_id);


--
-- Name: idx_reservation_votes_lookup; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reservation_votes_lookup ON public.reservation_group_votes USING btree (property_id, checkin_date, checkout_date);


--
-- Name: idx_service_providers_created_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_service_providers_created_by ON public.service_providers USING btree (created_by);


--
-- Name: idx_service_providers_member_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_service_providers_member_user ON public.service_providers USING btree (member_user_id);


--
-- Name: idx_subscriptions_stripe_customer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_subscriptions_stripe_customer ON public.subscriptions USING btree (stripe_customer_id);


--
-- Name: idx_subscriptions_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_subscriptions_user_id ON public.subscriptions USING btree (user_id);


--
-- Name: idx_task_completions_resolved_by_provider; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_task_completions_resolved_by_provider ON public.task_completions USING btree (resolved_by_provider_id);


--
-- Name: idx_tasks_owner_contact_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_owner_contact_id ON public.tasks USING btree (owner_contact_id);


--
-- Name: idx_tasks_provider_report_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_provider_report_by ON public.tasks USING btree (provider_report_by);


--
-- Name: ix_fiscal_auth_op; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fiscal_auth_op ON public.fiscal_operation_authorizations USING btree (operation_id);


--
-- Name: ix_fiscal_company_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fiscal_company_owner ON public.fiscal_companies USING btree (owner_id, status);


--
-- Name: ix_fiscal_evidence_op; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fiscal_evidence_op ON public.fiscal_attempt_evidence USING btree (operation_id, kind, recorded_at);


--
-- Name: ix_fiscal_file_doc; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fiscal_file_doc ON public.fiscal_document_files USING btree (document_id, kind, created_at DESC);


--
-- Name: ix_fiscal_file_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fiscal_file_owner ON public.fiscal_document_files USING btree (owner_id, created_at DESC);


--
-- Name: ix_fiscal_op_owner_state; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fiscal_op_owner_state ON public.fiscal_operations USING btree (owner_id, state);


--
-- Name: ix_fiscal_service_company; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fiscal_service_company ON public.fiscal_services USING btree (company_id, created_at) WHERE (soft_deleted_at IS NULL);


--
-- Name: ix_fiscal_service_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fiscal_service_owner ON public.fiscal_services USING btree (owner_id);


--
-- Name: ix_fiscal_webhook_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_fiscal_webhook_pending ON public.fiscal_webhook_events USING btree (received_at) WHERE (status = 'pending'::text);


--
-- Name: landing_leads_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX landing_leads_created_at_idx ON public.landing_leads USING btree (created_at DESC);


--
-- Name: malvo_accounts_item_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX malvo_accounts_item_idx ON public.malvo_accounts USING btree (malvo_item_id);


--
-- Name: malvo_accounts_owner_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX malvo_accounts_owner_idx ON public.malvo_accounts USING btree (account_owner_id);


--
-- Name: malvo_items_owner_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX malvo_items_owner_idx ON public.malvo_items USING btree (account_owner_id);


--
-- Name: malvo_raw_owner_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX malvo_raw_owner_type_idx ON public.malvo_raw_records USING btree (account_owner_id, entity_type);


--
-- Name: malvo_tx_account_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX malvo_tx_account_idx ON public.malvo_transactions USING btree (malvo_account_id, date DESC);


--
-- Name: malvo_tx_owner_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX malvo_tx_owner_date_idx ON public.malvo_transactions USING btree (account_owner_id, date DESC);


--
-- Name: malvo_webhook_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX malvo_webhook_pending_idx ON public.malvo_webhook_events USING btree (status, next_attempt_at);


--
-- Name: ops_push_log_dedupe_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ops_push_log_dedupe_idx ON public.ops_push_log USING btree (dedupe_key);


--
-- Name: ops_push_log_owner_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ops_push_log_owner_created_idx ON public.ops_push_log USING btree (owner_id, created_at DESC);


--
-- Name: owner_ledger_lookup_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX owner_ledger_lookup_idx ON public.owner_ledger_entries USING btree (account_owner_id, stakeholder_id, due_date DESC);


--
-- Name: owner_loose_docs_lookup_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX owner_loose_docs_lookup_idx ON public.owner_loose_documents USING btree (account_owner_id, stakeholder_id, created_at DESC);


--
-- Name: permission_assignments_unique_scope_null; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX permission_assignments_unique_scope_null ON public.permission_assignments USING btree (tenant_id, user_id, permission_node_id, scope_type) WHERE (scope_id IS NULL);


--
-- Name: permission_nodes_parent_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX permission_nodes_parent_idx ON public.permission_nodes USING btree (parent_id);


--
-- Name: poi_engagement_anon_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX poi_engagement_anon_idx ON public.poi_engagement_events USING btree (anon_id, poi_key);


--
-- Name: poi_engagement_events_anon_recent_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX poi_engagement_events_anon_recent_idx ON public.poi_engagement_events USING btree (anon_id, created_at DESC);


--
-- Name: poi_engagement_prop_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX poi_engagement_prop_created_idx ON public.poi_engagement_events USING btree (property_id, created_at DESC);


--
-- Name: poi_engagement_prop_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX poi_engagement_prop_event_idx ON public.poi_engagement_events USING btree (property_id, event_type);


--
-- Name: poi_engagement_prop_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX poi_engagement_prop_key_idx ON public.poi_engagement_events USING btree (property_id, poi_key);


--
-- Name: poi_engagement_unique_reaction; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX poi_engagement_unique_reaction ON public.poi_engagement_events USING btree (property_id, poi_key, anon_id, event_type) WHERE (event_type = ANY (ARRAY['like'::text, 'dislike'::text]));


--
-- Name: poi_tags_category_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX poi_tags_category_idx ON public.poi_tags USING btree (category_id);


--
-- Name: profiles_cpf_unique_digits; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX profiles_cpf_unique_digits ON public.profiles USING btree (regexp_replace(cpf, '\D'::text, ''::text, 'g'::text)) WHERE ((cpf IS NOT NULL) AND (length(regexp_replace(cpf, '\D'::text, ''::text, 'g'::text)) >= 11));


--
-- Name: profiles_phone_unique_digits; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX profiles_phone_unique_digits ON public.profiles USING btree (regexp_replace(phone, '\D'::text, ''::text, 'g'::text)) WHERE ((phone IS NOT NULL) AND (length(regexp_replace(phone, '\D'::text, ''::text, 'g'::text)) >= 8));


--
-- Name: properties_ai_evaluation_target_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX properties_ai_evaluation_target_idx ON public.properties USING btree (ai_evaluation_target) WHERE ai_evaluation_target;


--
-- Name: properties_owner_contact_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX properties_owner_contact_idx ON public.properties USING btree (owner_contact_id);


--
-- Name: property_chat_conversations_ai_reply_due_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX property_chat_conversations_ai_reply_due_idx ON public.property_chat_conversations USING btree (ai_reply_due_at) WHERE (ai_reply_due_at IS NOT NULL);


--
-- Name: property_chat_conversations_reservation_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX property_chat_conversations_reservation_idx ON public.property_chat_conversations USING btree (reservation_id);


--
-- Name: property_chat_messages_channel_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX property_chat_messages_channel_idx ON public.property_chat_messages USING btree (channel);


--
-- Name: property_chat_messages_external_id_uniq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX property_chat_messages_external_id_uniq ON public.property_chat_messages USING btree (external_id) WHERE (external_id IS NOT NULL);


--
-- Name: property_details_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX property_details_property_idx ON public.property_details USING btree (property_id, "position");


--
-- Name: property_owners_account_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX property_owners_account_idx ON public.property_owners USING btree (account_owner_id);


--
-- Name: property_owners_created_via_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX property_owners_created_via_idx ON public.property_owners USING btree (account_owner_id, created_via);


--
-- Name: property_playbook_entries_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX property_playbook_entries_property_idx ON public.property_playbook_entries USING btree (property_id);


--
-- Name: property_recommendations_sync_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX property_recommendations_sync_idx ON public.property_recommendations USING btree (last_synced_at NULLS FIRST) WHERE (place_id IS NOT NULL);


--
-- Name: property_reservations_guest_contacts_gin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX property_reservations_guest_contacts_gin ON public.property_reservations USING gin (guest_contacts);


--
-- Name: property_slug_history_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX property_slug_history_property_idx ON public.property_slug_history USING btree (property_id);


--
-- Name: reservation_events_log_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reservation_events_log_idx ON public.reservation_events USING btree (log_id) WHERE (log_id IS NOT NULL);


--
-- Name: reservation_events_res_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reservation_events_res_idx ON public.reservation_events USING btree (reservation_id) WHERE (reservation_id IS NOT NULL);


--
-- Name: reservation_records_group_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reservation_records_group_idx ON public.reservation_records USING btree (group_id);


--
-- Name: reservation_records_log_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reservation_records_log_id_idx ON public.reservation_records USING btree (log_id) WHERE (log_id IS NOT NULL);


--
-- Name: reservation_records_property_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reservation_records_property_id_idx ON public.reservation_records USING btree (property_id);


--
-- Name: reservation_records_reservation_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reservation_records_reservation_id_idx ON public.reservation_records USING btree (reservation_id) WHERE (reservation_id IS NOT NULL);


--
-- Name: reservation_records_storage_path_uniq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX reservation_records_storage_path_uniq ON public.reservation_records USING btree (storage_path) WHERE (storage_path IS NOT NULL);


--
-- Name: reservation_records_task_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reservation_records_task_id_idx ON public.reservation_records USING btree (task_id) WHERE (task_id IS NOT NULL);


--
-- Name: reservation_records_trash_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reservation_records_trash_property_idx ON public.reservation_records_trash USING btree (property_id);


--
-- Name: reservation_records_trash_purge_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reservation_records_trash_purge_at_idx ON public.reservation_records_trash USING btree (purge_at);


--
-- Name: service_providers_account_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX service_providers_account_idx ON public.service_providers USING btree (account_owner_id);


--
-- Name: service_providers_created_via_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX service_providers_created_via_idx ON public.service_providers USING btree (account_owner_id, created_via);


--
-- Name: service_situations_owner_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX service_situations_owner_idx ON public.service_situations USING btree (account_owner_id) WHERE (deleted_at IS NULL);


--
-- Name: sigma_recs_city_place_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX sigma_recs_city_place_unique ON public.sigma_city_recommendations USING btree (city_key, place_id) WHERE (place_id IS NOT NULL);


--
-- Name: stakeholder_activities_lookup_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stakeholder_activities_lookup_idx ON public.stakeholder_activities USING btree (account_owner_id, stakeholder_type, stakeholder_id);


--
-- Name: stakeholder_events_lookup_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stakeholder_events_lookup_idx ON public.stakeholder_events USING btree (account_owner_id, stakeholder_type, stakeholder_id, created_at DESC);


--
-- Name: task_completions_log_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX task_completions_log_idx ON public.task_completions USING btree (log_id);


--
-- Name: task_completions_reservation_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX task_completions_reservation_idx ON public.task_completions USING btree (reservation_id);


--
-- Name: task_completions_task_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX task_completions_task_idx ON public.task_completions USING btree (task_id);


--
-- Name: task_recurrences_account_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX task_recurrences_account_idx ON public.task_recurrences USING btree (account_owner_id);


--
-- Name: task_recurrences_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX task_recurrences_property_idx ON public.task_recurrences USING btree (property_id);


--
-- Name: task_recurrences_series_key_property_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX task_recurrences_series_key_property_uq ON public.task_recurrences USING btree (series_key, property_id);


--
-- Name: tasks_account_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_account_idx ON public.tasks USING btree (account_owner_id);


--
-- Name: tasks_account_owner_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_account_owner_idx ON public.tasks USING btree (account_owner_id, status);


--
-- Name: tasks_auto_link_checkout_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_auto_link_checkout_idx ON public.tasks USING btree (property_id) WHERE (auto_link_checkout AND (status = 'pending'::text));


--
-- Name: tasks_log_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_log_idx ON public.tasks USING btree (log_id);


--
-- Name: tasks_owner_contact_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_owner_contact_idx ON public.tasks USING btree (owner_contact_id);


--
-- Name: tasks_property_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_property_idx ON public.tasks USING btree (property_id);


--
-- Name: tasks_provider_report_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_provider_report_pending_idx ON public.tasks USING btree (account_owner_id) WHERE ((provider_report_status = 'resolved'::text) AND (status = 'pending'::text));


--
-- Name: tasks_recurrence_date_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX tasks_recurrence_date_uq ON public.tasks USING btree (recurrence_id, due_date) WHERE (recurrence_id IS NOT NULL);


--
-- Name: tasks_recurrence_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_recurrence_idx ON public.tasks USING btree (recurrence_id);


--
-- Name: tasks_reservation_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_reservation_idx ON public.tasks USING btree (reservation_id);


--
-- Name: tasks_resolved_by_provider_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_resolved_by_provider_idx ON public.tasks USING btree (resolved_by_provider_id) WHERE (resolved_by_provider_id IS NOT NULL);


--
-- Name: tasks_situation_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_situation_idx ON public.tasks USING btree (account_owner_id, situation);


--
-- Name: tasks_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_status_idx ON public.tasks USING btree (status);


--
-- Name: uq_chat_msg_airbnb_guest_external_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_chat_msg_airbnb_guest_external_id ON public.property_chat_messages USING btree (external_id) WHERE ((channel = 'airbnb'::text) AND (sender_type = 'guest'::public.chat_sender_type) AND (external_id IS NOT NULL));


--
-- Name: uq_fiscal_attempt_no; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_fiscal_attempt_no ON public.fiscal_operation_attempts USING btree (operation_id, attempt_no);


--
-- Name: uq_fiscal_attempt_open; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_fiscal_attempt_open ON public.fiscal_operation_attempts USING btree (operation_id) WHERE ((state = ANY (ARRAY['planned'::text, 'sent'::text])) OR ((state = 'unknown_result'::text) AND (resolution IS NULL)));


--
-- Name: uq_fiscal_company_tax_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_fiscal_company_tax_id ON public.fiscal_companies USING btree (tax_id) WHERE (soft_deleted_at IS NULL);


--
-- Name: uq_fiscal_conn_owner_env; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_fiscal_conn_owner_env ON public.fiscal_provider_connections USING btree (owner_id, environment) WHERE (owner_id IS NOT NULL);


--
-- Name: uq_fiscal_conn_platform_env; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_fiscal_conn_platform_env ON public.fiscal_provider_connections USING btree (environment) WHERE (owner_id IS NULL);


--
-- Name: uq_fiscal_doc_natural; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_fiscal_doc_natural ON public.fiscal_documents USING btree (company_id, document_kind, natural_key);


--
-- Name: uq_fiscal_doc_ref; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_fiscal_doc_ref ON public.fiscal_documents USING btree (company_id, ref) WHERE (ref IS NOT NULL);


--
-- Name: uq_fiscal_evidence_call; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_fiscal_evidence_call ON public.fiscal_attempt_evidence USING btree (attempt_id) WHERE (kind = 'call_outcome'::text);


--
-- Name: uq_fiscal_evidence_payload; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_fiscal_evidence_payload ON public.fiscal_attempt_evidence USING btree (attempt_id) WHERE (kind = 'payload_produced'::text);


--
-- Name: uq_fiscal_file_version; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_fiscal_file_version ON public.fiscal_document_files USING btree (document_id, kind, sha256);


--
-- Name: uq_fiscal_op_ref; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_fiscal_op_ref ON public.fiscal_operations USING btree (company_id, ref);


--
-- Name: uq_fiscal_service_default; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_fiscal_service_default ON public.fiscal_services USING btree (company_id) WHERE (is_default AND (soft_deleted_at IS NULL));


--
-- Name: uq_fiscal_webhook_dedupe; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_fiscal_webhook_dedupe ON public.fiscal_webhook_events USING btree (connection_id, dedupe_key);


--
-- Name: uq_pcm_airbnb_external; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_pcm_airbnb_external ON public.property_chat_messages USING btree (external_id) WHERE ((channel = 'airbnb'::text) AND (external_id IS NOT NULL));


--
-- Name: uq_plrd_airbnb_listing_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_plrd_airbnb_listing_id ON public.property_listing_raw_data USING btree (airbnb_listing_id);


--
-- Name: whatsapp_templates_owner_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX whatsapp_templates_owner_idx ON public.whatsapp_templates USING btree (owner_id);


--
-- Name: users on_auth_user_accept_admin_invite; Type: TRIGGER; Schema: auth; Owner: -
--

CREATE TRIGGER on_auth_user_accept_admin_invite AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.accept_admin_invite_on_signup();


--
-- Name: users on_auth_user_created; Type: TRIGGER; Schema: auth; Owner: -
--

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


--
-- Name: users on_auth_user_created_accept_account_invite; Type: TRIGGER; Schema: auth; Owner: -
--

CREATE TRIGGER on_auth_user_created_accept_account_invite AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.accept_account_invite_on_signup();


--
-- Name: users on_auth_user_created_admin_invite; Type: TRIGGER; Schema: auth; Owner: -
--

CREATE TRIGGER on_auth_user_created_admin_invite AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.accept_admin_invite_on_signup();


--
-- Name: ai_alerts ai_alerts_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ai_alerts_touch BEFORE UPDATE ON public.ai_alerts FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: ai_cost_ledger ai_cost_ledger_guard_rows; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ai_cost_ledger_guard_rows BEFORE INSERT OR DELETE OR UPDATE ON public.ai_cost_ledger FOR EACH ROW EXECUTE FUNCTION public.ai_cost_ledger_guard();


--
-- Name: ai_cost_ledger ai_cost_ledger_guard_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ai_cost_ledger_guard_truncate BEFORE TRUNCATE ON public.ai_cost_ledger FOR EACH STATEMENT EXECUTE FUNCTION public.ai_cost_ledger_guard();


--
-- Name: ai_price_versions ai_price_versions_guard_rows; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ai_price_versions_guard_rows BEFORE INSERT OR DELETE OR UPDATE ON public.ai_price_versions FOR EACH ROW EXECUTE FUNCTION public.ai_price_versions_guard();


--
-- Name: ai_price_versions ai_price_versions_guard_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ai_price_versions_guard_truncate BEFORE TRUNCATE ON public.ai_price_versions FOR EACH STATEMENT EXECUTE FUNCTION public.ai_price_versions_guard();


--
-- Name: city_reference_group_members audit_city_reference_group_members; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_city_reference_group_members AFTER INSERT OR DELETE OR UPDATE ON public.city_reference_group_members FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: city_reference_groups audit_city_reference_groups; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_city_reference_groups AFTER INSERT OR DELETE OR UPDATE ON public.city_reference_groups FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: city_references audit_city_references; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_city_references AFTER INSERT OR DELETE OR UPDATE ON public.city_references FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: host_behavior audit_host_behavior; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_host_behavior AFTER INSERT OR DELETE OR UPDATE ON public.host_behavior FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: host_faqs audit_host_faqs; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_host_faqs AFTER INSERT OR DELETE OR UPDATE ON public.host_faqs FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: host_knowledge audit_host_knowledge; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_host_knowledge AFTER INSERT OR DELETE OR UPDATE ON public.host_knowledge FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: poi_categories audit_poi_categories; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_poi_categories AFTER INSERT OR DELETE OR UPDATE ON public.poi_categories FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: poi_tags audit_poi_tags; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_poi_tags AFTER INSERT OR DELETE OR UPDATE ON public.poi_tags FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: properties audit_properties; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_properties AFTER INSERT OR DELETE OR UPDATE ON public.properties FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: property_checkout_items audit_property_checkout_items; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_property_checkout_items AFTER INSERT OR DELETE OR UPDATE ON public.property_checkout_items FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: property_emergency_contacts audit_property_emergency_contacts; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_property_emergency_contacts AFTER INSERT OR DELETE OR UPDATE ON public.property_emergency_contacts FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: property_faqs audit_property_faqs; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_property_faqs AFTER INSERT OR DELETE OR UPDATE ON public.property_faqs FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: property_manual_items audit_property_manual_items; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_property_manual_items AFTER INSERT OR DELETE OR UPDATE ON public.property_manual_items FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: property_recommendations audit_property_recommendations; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_property_recommendations AFTER INSERT OR DELETE OR UPDATE ON public.property_recommendations FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: sigma_city_faqs audit_sigma_city_faqs; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_sigma_city_faqs AFTER INSERT OR DELETE OR UPDATE ON public.sigma_city_faqs FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: sigma_city_marketplace audit_sigma_city_marketplace; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_sigma_city_marketplace AFTER INSERT OR DELETE OR UPDATE ON public.sigma_city_marketplace FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: sigma_city_packs audit_sigma_city_packs; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_sigma_city_packs AFTER INSERT OR DELETE OR UPDATE ON public.sigma_city_packs FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: sigma_city_recommendations audit_sigma_city_recommendations; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_sigma_city_recommendations AFTER INSERT OR DELETE OR UPDATE ON public.sigma_city_recommendations FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: subscriptions audit_subscriptions; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_subscriptions AFTER INSERT OR DELETE OR UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: user_roles audit_user_roles; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_user_roles AFTER INSERT OR DELETE OR UPDATE ON public.user_roles FOR EACH ROW EXECUTE FUNCTION public.log_table_change();


--
-- Name: property_listing_raw_data billing_sync_listing_ins_del; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER billing_sync_listing_ins_del AFTER INSERT OR DELETE ON public.property_listing_raw_data FOR EACH ROW EXECUTE FUNCTION public.trg_billing_sync_listing();


--
-- Name: property_listing_raw_data billing_sync_listing_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER billing_sync_listing_upd AFTER UPDATE ON public.property_listing_raw_data FOR EACH ROW WHEN (((old.airbnb_listing_id IS DISTINCT FROM new.airbnb_listing_id) OR (old.sync_paused_at IS DISTINCT FROM new.sync_paused_at) OR (old.property_id IS DISTINCT FROM new.property_id))) EXECUTE FUNCTION public.trg_billing_sync_listing();


--
-- Name: properties billing_sync_property_del; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER billing_sync_property_del AFTER DELETE ON public.properties FOR EACH ROW EXECUTE FUNCTION public.trg_billing_sync_property();


--
-- Name: properties billing_sync_property_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER billing_sync_property_upd AFTER UPDATE ON public.properties FOR EACH ROW WHEN (((old.archived_at IS DISTINCT FROM new.archived_at) OR (old.owner_id IS DISTINCT FROM new.owner_id))) EXECUTE FUNCTION public.trg_billing_sync_property();


--
-- Name: channex_twin_links billing_sync_twin_ins_del; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER billing_sync_twin_ins_del AFTER INSERT OR DELETE ON public.channex_twin_links FOR EACH ROW EXECUTE FUNCTION public.trg_billing_sync_twin();


--
-- Name: channex_twin_links billing_sync_twin_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER billing_sync_twin_upd AFTER UPDATE ON public.channex_twin_links FOR EACH ROW WHEN (((old.status IS DISTINCT FROM new.status) OR (old.property_id IS DISTINCT FROM new.property_id) OR (old.owner_id IS DISTINCT FROM new.owner_id) OR (old.twin_listing_id IS DISTINCT FROM new.twin_listing_id))) EXECUTE FUNCTION public.trg_billing_sync_twin();


--
-- Name: chat_message_feedback chat_feedback_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER chat_feedback_touch BEFORE UPDATE ON public.chat_message_feedback FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: city_reference_groups city_reference_groups_touch_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER city_reference_groups_touch_updated_at BEFORE UPDATE ON public.city_reference_groups FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: city_reference_jobs city_reference_jobs_touch_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER city_reference_jobs_touch_updated_at BEFORE UPDATE ON public.city_reference_jobs FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: city_references city_references_touch_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER city_references_touch_updated_at BEFORE UPDATE ON public.city_references FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: clicksign_documents clicksign_documents_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER clicksign_documents_touch BEFORE UPDATE ON public.clicksign_documents FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: poi_engagement_events enforce_published_property_engagement; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER enforce_published_property_engagement BEFORE INSERT ON public.poi_engagement_events FOR EACH ROW EXECUTE FUNCTION public.enforce_published_property_engagement();


--
-- Name: city_reference_groups guard_city_reference_group_creator; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guard_city_reference_group_creator BEFORE UPDATE OF created_by ON public.city_reference_groups FOR EACH ROW EXECUTE FUNCTION public.guard_city_reference_group_creator();


--
-- Name: guest_arrival_status guard_cleaning_price_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guard_cleaning_price_change BEFORE UPDATE OF cleaning_price_cents ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.guard_cleaning_price_change();


--
-- Name: property_listing_raw_data guest_ai_listing_ai_periods_track; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guest_ai_listing_ai_periods_track AFTER INSERT OR DELETE OR UPDATE OF airbnb_ai_enabled, property_id ON public.property_listing_raw_data FOR EACH ROW EXECUTE FUNCTION public.guest_ai_listing_ai_periods_track();


--
-- Name: guest_arrival_status guest_arrival_status_guard_cleaning_approval; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guest_arrival_status_guard_cleaning_approval BEFORE INSERT OR UPDATE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.guard_cleaning_approval();


--
-- Name: guest_arrival_status guest_arrival_status_guard_stay_authorizations; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guest_arrival_status_guard_stay_authorizations BEFORE INSERT OR UPDATE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.guard_stay_authorizations();


--
-- Name: guest_arrival_status guest_arrival_status_log_stay_authorizations; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guest_arrival_status_log_stay_authorizations AFTER UPDATE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.log_stay_authorization_change();


--
-- Name: guest_arrival_status guest_arrival_status_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guest_arrival_status_touch BEFORE UPDATE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: guest_arrival_status guide_live_ping; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guide_live_ping AFTER INSERT OR DELETE OR UPDATE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.guide_live_ping('stay');


--
-- Name: guide_access_logs guide_live_ping; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guide_live_ping AFTER INSERT OR DELETE OR UPDATE ON public.guide_access_logs FOR EACH ROW EXECUTE FUNCTION public.guide_live_ping('stay');


--
-- Name: properties guide_live_ping; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guide_live_ping AFTER INSERT OR DELETE OR UPDATE ON public.properties FOR EACH ROW EXECUTE FUNCTION public.guide_live_ping('property');


--
-- Name: property_chat_messages guide_live_ping; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guide_live_ping AFTER INSERT OR DELETE OR UPDATE ON public.property_chat_messages FOR EACH ROW EXECUTE FUNCTION public.guide_live_ping('chat');


--
-- Name: property_reservations guide_live_ping; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guide_live_ping AFTER INSERT OR DELETE OR UPDATE ON public.property_reservations FOR EACH ROW EXECUTE FUNCTION public.guide_live_ping('stay');


--
-- Name: tasks guide_live_ping; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guide_live_ping AFTER INSERT OR DELETE OR UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.guide_live_ping('stay');


--
-- Name: host_behavior host_behavior_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER host_behavior_touch BEFORE UPDATE ON public.host_behavior FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: host_faqs host_faqs_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER host_faqs_touch BEFORE UPDATE ON public.host_faqs FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: host_integration_credentials host_integration_credentials_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER host_integration_credentials_touch BEFORE UPDATE ON public.host_integration_credentials FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: host_knowledge host_knowledge_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER host_knowledge_touch BEFORE UPDATE ON public.host_knowledge FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: host_whatsapp_config host_whatsapp_config_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER host_whatsapp_config_touch BEFORE UPDATE ON public.host_whatsapp_config FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: owner_ledger_entries owner_ledger_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER owner_ledger_touch BEFORE UPDATE ON public.owner_ledger_entries FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: poi_engagement_events poi_engagement_events_rate_limit; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER poi_engagement_events_rate_limit BEFORE INSERT ON public.poi_engagement_events FOR EACH ROW EXECUTE FUNCTION public.enforce_poi_engagement_rate_limit();


--
-- Name: profiles profiles_birth_date_check; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER profiles_birth_date_check BEFORE INSERT OR UPDATE OF birth_date ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.validate_profile_birth_date();


--
-- Name: properties properties_slug_history; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER properties_slug_history AFTER UPDATE OF slug ON public.properties FOR EACH ROW EXECUTE FUNCTION public.record_property_slug_change();


--
-- Name: properties properties_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER properties_touch BEFORE UPDATE ON public.properties FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: property_owners property_owners_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER property_owners_touch BEFORE UPDATE ON public.property_owners FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: property_playbook_entries property_playbook_entries_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER property_playbook_entries_touch BEFORE UPDATE ON public.property_playbook_entries FOR EACH ROW EXECUTE FUNCTION public.property_playbook_entries_touch();


--
-- Name: service_providers service_providers_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER service_providers_touch BEFORE UPDATE ON public.service_providers FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: stakeholder_activities stakeholder_activities_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER stakeholder_activities_touch BEFORE UPDATE ON public.stakeholder_activities FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: account_members stakeholder_scope_member; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER stakeholder_scope_member AFTER INSERT OR UPDATE OF status, all_properties ON public.account_members FOR EACH ROW EXECUTE FUNCTION public.trg_stakeholder_scope_member();


--
-- Name: property_owners stakeholder_scope_po; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER stakeholder_scope_po AFTER INSERT OR UPDATE OF email ON public.property_owners FOR EACH ROW EXECUTE FUNCTION public.trg_stakeholder_scope_links();


--
-- Name: property_providers stakeholder_scope_pp; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER stakeholder_scope_pp AFTER INSERT OR DELETE OR UPDATE ON public.property_providers FOR EACH ROW EXECUTE FUNCTION public.trg_stakeholder_scope_links();


--
-- Name: properties stakeholder_scope_prop; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER stakeholder_scope_prop AFTER UPDATE OF owner_contact_id ON public.properties FOR EACH ROW EXECUTE FUNCTION public.trg_stakeholder_scope_links();


--
-- Name: service_providers stakeholder_scope_sp; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER stakeholder_scope_sp AFTER INSERT OR UPDATE OF email, member_user_id ON public.service_providers FOR EACH ROW EXECUTE FUNCTION public.trg_stakeholder_scope_links();


--
-- Name: property_recommendations sync_nearby_across_group; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER sync_nearby_across_group AFTER INSERT OR DELETE OR UPDATE ON public.property_recommendations FOR EACH ROW EXECUTE FUNCTION public.sync_nearby_recommendations();


--
-- Name: task_recurrences task_recurrences_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER task_recurrences_touch BEFORE UPDATE ON public.task_recurrences FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: tasks tasks_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER tasks_set_updated_at BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.set_permission_migration_updated_at();


--
-- Name: tasks tasks_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER tasks_touch BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: guest_push_subscriptions touch_guest_push_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_guest_push_updated_at BEFORE UPDATE ON public.guest_push_subscriptions FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: poi_categories touch_poi_categories; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_poi_categories BEFORE UPDATE ON public.poi_categories FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: poi_tags touch_poi_tags; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_poi_tags BEFORE UPDATE ON public.poi_tags FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: stakeholder_link_aliases touch_stakeholder_link_aliases; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_stakeholder_link_aliases BEFORE UPDATE ON public.stakeholder_link_aliases FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: account_member_invites trg_account_invites_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_account_invites_touch BEFORE UPDATE ON public.account_member_invites FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: account_members trg_account_members_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_account_members_touch BEFORE UPDATE ON public.account_members FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: property_chat_messages trg_chat_msg_update_conv; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_chat_msg_update_conv AFTER INSERT ON public.property_chat_messages FOR EACH ROW WHEN ((new.is_internal_note = false)) EXECUTE FUNCTION public.update_conversation_last_message();


--
-- Name: fiscal_audit trg_fiscal_audit_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_fiscal_audit_immutable BEFORE DELETE OR UPDATE ON public.fiscal_audit FOR EACH ROW EXECUTE FUNCTION public.fiscal_forbid_mutation();


--
-- Name: fiscal_audit trg_fiscal_audit_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_fiscal_audit_truncate BEFORE TRUNCATE ON public.fiscal_audit FOR EACH STATEMENT EXECUTE FUNCTION public.fiscal_forbid_mutation();


--
-- Name: fiscal_operation_authorizations trg_fiscal_authorizations_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_fiscal_authorizations_immutable BEFORE DELETE OR UPDATE ON public.fiscal_operation_authorizations FOR EACH ROW EXECUTE FUNCTION public.fiscal_forbid_mutation();


--
-- Name: fiscal_operation_authorizations trg_fiscal_authorizations_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_fiscal_authorizations_truncate BEFORE TRUNCATE ON public.fiscal_operation_authorizations FOR EACH STATEMENT EXECUTE FUNCTION public.fiscal_forbid_mutation();


--
-- Name: fiscal_authorization_consumptions trg_fiscal_consumptions_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_fiscal_consumptions_immutable BEFORE DELETE OR UPDATE ON public.fiscal_authorization_consumptions FOR EACH ROW EXECUTE FUNCTION public.fiscal_forbid_mutation();


--
-- Name: fiscal_authorization_consumptions trg_fiscal_consumptions_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_fiscal_consumptions_truncate BEFORE TRUNCATE ON public.fiscal_authorization_consumptions FOR EACH STATEMENT EXECUTE FUNCTION public.fiscal_forbid_mutation();


--
-- Name: fiscal_attempt_evidence trg_fiscal_evidence_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_fiscal_evidence_immutable BEFORE DELETE OR UPDATE ON public.fiscal_attempt_evidence FOR EACH ROW EXECUTE FUNCTION public.fiscal_forbid_mutation();


--
-- Name: fiscal_attempt_evidence trg_fiscal_evidence_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_fiscal_evidence_truncate BEFORE TRUNCATE ON public.fiscal_attempt_evidence FOR EACH STATEMENT EXECUTE FUNCTION public.fiscal_forbid_mutation();


--
-- Name: fiscal_document_files trg_fiscal_file_row; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_fiscal_file_row BEFORE DELETE OR UPDATE ON public.fiscal_document_files FOR EACH ROW EXECUTE FUNCTION public.fiscal_file_guard();


--
-- Name: fiscal_document_files trg_fiscal_file_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_fiscal_file_truncate BEFORE TRUNCATE ON public.fiscal_document_files FOR EACH STATEMENT EXECUTE FUNCTION public.fiscal_file_guard();


--
-- Name: fiscal_operation_attempts trg_fiscal_guard_attempt; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_fiscal_guard_attempt BEFORE UPDATE ON public.fiscal_operation_attempts FOR EACH ROW EXECUTE FUNCTION public.fiscal_guard_attempt();


--
-- Name: fiscal_documents trg_fiscal_guard_document; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_fiscal_guard_document BEFORE UPDATE ON public.fiscal_documents FOR EACH ROW EXECUTE FUNCTION public.fiscal_guard_document();


--
-- Name: fiscal_operations trg_fiscal_guard_operation; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_fiscal_guard_operation BEFORE UPDATE ON public.fiscal_operations FOR EACH ROW EXECUTE FUNCTION public.fiscal_guard_operation();


--
-- Name: task_completions trg_guard_task_completion_finance; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_guard_task_completion_finance BEFORE INSERT OR DELETE OR UPDATE ON public.task_completions FOR EACH ROW EXECUTE FUNCTION public.guard_task_finance();


--
-- Name: tasks trg_guard_task_finance; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_guard_task_finance BEFORE INSERT OR UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.guard_task_finance();


--
-- Name: account_member_invites trg_invite_email_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_invite_email_immutable BEFORE UPDATE ON public.account_member_invites FOR EACH ROW EXECUTE FUNCTION public.guard_invite_email_immutable();


--
-- Name: guest_arrival_status trg_log_reservation_event; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_log_reservation_event AFTER INSERT OR UPDATE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.log_reservation_event();


--
-- Name: property_chat_conversations trg_pcc_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_pcc_updated_at BEFORE UPDATE ON public.property_chat_conversations FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: permission_assignments trg_permission_assignments_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_permission_assignments_updated_at BEFORE UPDATE ON public.permission_assignments FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: permission_migration_status trg_permission_migration_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_permission_migration_updated_at BEFORE UPDATE ON public.permission_migration_status FOR EACH ROW EXECUTE FUNCTION public.set_permission_migration_updated_at();


--
-- Name: permission_nodes trg_permission_nodes_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_permission_nodes_updated_at BEFORE UPDATE ON public.permission_nodes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: property_assignments trg_property_assignments_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_property_assignments_updated_at BEFORE UPDATE ON public.property_assignments FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: property_reservations trg_property_reservations_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_property_reservations_touch BEFORE UPDATE ON public.property_reservations FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: push_subscriptions trg_push_subs_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_push_subs_touch BEFORE UPDATE ON public.push_subscriptions FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: sigma_city_faqs trg_sigma_faqs_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sigma_faqs_updated BEFORE UPDATE ON public.sigma_city_faqs FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: sigma_city_marketplace trg_sigma_mkt_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sigma_mkt_updated BEFORE UPDATE ON public.sigma_city_marketplace FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: sigma_city_packs trg_sigma_packs_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sigma_packs_updated BEFORE UPDATE ON public.sigma_city_packs FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: sigma_city_recommendations trg_sigma_recs_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sigma_recs_updated BEFORE UPDATE ON public.sigma_city_recommendations FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: subscriptions trg_subscriptions_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_subscriptions_updated_at BEFORE UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: property_reservations trg_unify_ical_channex_stay; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_unify_ical_channex_stay AFTER INSERT OR UPDATE OF status, checkin_date, checkout_date ON public.property_reservations FOR EACH ROW EXECUTE FUNCTION public.unify_ical_channex_stay();


--
-- Name: landing_leads update_landing_leads_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_landing_leads_updated_at BEFORE UPDATE ON public.landing_leads FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: property_details update_property_details_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_property_details_updated_at BEFORE UPDATE ON public.property_details FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: property_providers update_property_providers_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_property_providers_updated_at BEFORE UPDATE ON public.property_providers FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: propriedades update_propriedades_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_propriedades_updated_at BEFORE UPDATE ON public.propriedades FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: reservas update_reservas_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_reservas_updated_at BEFORE UPDATE ON public.reservas FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: whatsapp_templates whatsapp_templates_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER whatsapp_templates_touch BEFORE UPDATE ON public.whatsapp_templates FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: account_card_checks account_card_checks_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_card_checks
    ADD CONSTRAINT account_card_checks_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: account_companies account_companies_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_companies
    ADD CONSTRAINT account_companies_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: account_member_invites account_member_invites_accepted_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_member_invites
    ADD CONSTRAINT account_member_invites_accepted_user_id_fkey FOREIGN KEY (accepted_user_id) REFERENCES auth.users(id);


--
-- Name: account_member_invites account_member_invites_invited_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_member_invites
    ADD CONSTRAINT account_member_invites_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES auth.users(id);


--
-- Name: account_member_invites account_member_invites_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_member_invites
    ADD CONSTRAINT account_member_invites_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: account_member_permissions account_member_permissions_member_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_member_permissions
    ADD CONSTRAINT account_member_permissions_member_user_id_fkey FOREIGN KEY (member_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: account_member_permissions account_member_permissions_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_member_permissions
    ADD CONSTRAINT account_member_permissions_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: account_members account_members_invited_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_members
    ADD CONSTRAINT account_members_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES auth.users(id);


--
-- Name: account_members account_members_member_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_members
    ADD CONSTRAINT account_members_member_user_id_fkey FOREIGN KEY (member_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: account_members account_members_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_members
    ADD CONSTRAINT account_members_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: admin_invites admin_invites_accepted_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_invites
    ADD CONSTRAINT admin_invites_accepted_user_id_fkey FOREIGN KEY (accepted_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: admin_invites admin_invites_invited_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_invites
    ADD CONSTRAINT admin_invites_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: ai_cost_ledger ai_cost_ledger_attempt_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_cost_ledger
    ADD CONSTRAINT ai_cost_ledger_attempt_id_fkey FOREIGN KEY (attempt_id) REFERENCES public.ai_cost_ledger(id);


--
-- Name: ai_price_versions ai_price_versions_supersedes_key_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_price_versions
    ADD CONSTRAINT ai_price_versions_supersedes_key_fkey FOREIGN KEY (supersedes_key) REFERENCES public.ai_price_versions(version_key);


--
-- Name: airbnb_sender_credentials airbnb_sender_credentials_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.airbnb_sender_credentials
    ADD CONSTRAINT airbnb_sender_credentials_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: assistant_messages assistant_messages_thread_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assistant_messages
    ADD CONSTRAINT assistant_messages_thread_id_fkey FOREIGN KEY (thread_id) REFERENCES public.assistant_threads(id) ON DELETE CASCADE;


--
-- Name: assistant_messages assistant_messages_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assistant_messages
    ADD CONSTRAINT assistant_messages_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: assistant_threads assistant_threads_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assistant_threads
    ADD CONSTRAINT assistant_threads_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: audit_logs audit_logs_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: billing_period_snapshots billing_period_snapshots_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.billing_period_snapshots
    ADD CONSTRAINT billing_period_snapshots_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: billing_sync_queue billing_sync_queue_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.billing_sync_queue
    ADD CONSTRAINT billing_sync_queue_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: billing_terms billing_terms_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.billing_terms
    ADD CONSTRAINT billing_terms_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: billing_terms billing_terms_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.billing_terms
    ADD CONSTRAINT billing_terms_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: channex_calendar_import channex_calendar_import_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.channex_calendar_import
    ADD CONSTRAINT channex_calendar_import_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: channex_twin_links channex_twin_links_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.channex_twin_links
    ADD CONSTRAINT channex_twin_links_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE SET NULL;


--
-- Name: channex_writeback_log channex_writeback_log_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.channex_writeback_log
    ADD CONSTRAINT channex_writeback_log_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE SET NULL;


--
-- Name: chat_message_feedback chat_message_feedback_behavior_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_message_feedback
    ADD CONSTRAINT chat_message_feedback_behavior_id_fkey FOREIGN KEY (behavior_id) REFERENCES public.host_behavior(id) ON DELETE SET NULL;


--
-- Name: chat_message_feedback chat_message_feedback_conversation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_message_feedback
    ADD CONSTRAINT chat_message_feedback_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES public.property_chat_conversations(id) ON DELETE CASCADE;


--
-- Name: chat_message_feedback chat_message_feedback_marked_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_message_feedback
    ADD CONSTRAINT chat_message_feedback_marked_by_fkey FOREIGN KEY (marked_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: chat_message_feedback chat_message_feedback_message_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_message_feedback
    ADD CONSTRAINT chat_message_feedback_message_id_fkey FOREIGN KEY (message_id) REFERENCES public.property_chat_messages(id) ON DELETE CASCADE;


--
-- Name: chat_message_feedback chat_message_feedback_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_message_feedback
    ADD CONSTRAINT chat_message_feedback_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: chat_message_feedback chat_message_feedback_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_message_feedback
    ADD CONSTRAINT chat_message_feedback_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: city_reference_group_members city_reference_group_members_group_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.city_reference_group_members
    ADD CONSTRAINT city_reference_group_members_group_id_fkey FOREIGN KEY (group_id) REFERENCES public.city_reference_groups(id) ON DELETE CASCADE;


--
-- Name: city_reference_group_members city_reference_group_members_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.city_reference_group_members
    ADD CONSTRAINT city_reference_group_members_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: city_reference_groups city_reference_groups_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.city_reference_groups
    ADD CONSTRAINT city_reference_groups_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: city_references city_references_group_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.city_references
    ADD CONSTRAINT city_references_group_id_fkey FOREIGN KEY (group_id) REFERENCES public.city_reference_groups(id) ON DELETE SET NULL;


--
-- Name: city_references city_references_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.city_references
    ADD CONSTRAINT city_references_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: clicksign_documents clicksign_documents_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clicksign_documents
    ADD CONSTRAINT clicksign_documents_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE SET NULL;


--
-- Name: fiscal_attempt_evidence fiscal_attempt_evidence_attempt_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_attempt_evidence
    ADD CONSTRAINT fiscal_attempt_evidence_attempt_id_fkey FOREIGN KEY (attempt_id) REFERENCES public.fiscal_operation_attempts(id);


--
-- Name: fiscal_attempt_evidence fiscal_attempt_evidence_operation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_attempt_evidence
    ADD CONSTRAINT fiscal_attempt_evidence_operation_id_fkey FOREIGN KEY (operation_id) REFERENCES public.fiscal_operations(id);


--
-- Name: fiscal_authorization_consumptions fiscal_authorization_consumptions_attempt_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_authorization_consumptions
    ADD CONSTRAINT fiscal_authorization_consumptions_attempt_id_fkey FOREIGN KEY (attempt_id) REFERENCES public.fiscal_operation_attempts(id);


--
-- Name: fiscal_authorization_consumptions fiscal_authorization_consumptions_authorization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_authorization_consumptions
    ADD CONSTRAINT fiscal_authorization_consumptions_authorization_id_fkey FOREIGN KEY (authorization_id) REFERENCES public.fiscal_operation_authorizations(id);


--
-- Name: fiscal_authorization_consumptions fiscal_authorization_consumptions_operation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_authorization_consumptions
    ADD CONSTRAINT fiscal_authorization_consumptions_operation_id_fkey FOREIGN KEY (operation_id) REFERENCES public.fiscal_operations(id);


--
-- Name: fiscal_companies fiscal_companies_connection_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_companies
    ADD CONSTRAINT fiscal_companies_connection_id_fkey FOREIGN KEY (connection_id) REFERENCES public.fiscal_provider_connections(id);


--
-- Name: fiscal_document_files fiscal_document_files_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_document_files
    ADD CONSTRAINT fiscal_document_files_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.fiscal_companies(id);


--
-- Name: fiscal_document_files fiscal_document_files_document_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_document_files
    ADD CONSTRAINT fiscal_document_files_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.fiscal_documents(id);


--
-- Name: fiscal_documents fiscal_documents_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_documents
    ADD CONSTRAINT fiscal_documents_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.fiscal_companies(id);


--
-- Name: fiscal_operation_attempts fiscal_operation_attempts_operation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_operation_attempts
    ADD CONSTRAINT fiscal_operation_attempts_operation_id_fkey FOREIGN KEY (operation_id) REFERENCES public.fiscal_operations(id);


--
-- Name: fiscal_operation_authorizations fiscal_operation_authorizations_operation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_operation_authorizations
    ADD CONSTRAINT fiscal_operation_authorizations_operation_id_fkey FOREIGN KEY (operation_id) REFERENCES public.fiscal_operations(id);


--
-- Name: fiscal_operations fiscal_operations_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_operations
    ADD CONSTRAINT fiscal_operations_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.fiscal_companies(id);


--
-- Name: fiscal_operations fiscal_operations_document_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_operations
    ADD CONSTRAINT fiscal_operations_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.fiscal_documents(id);


--
-- Name: fiscal_services fiscal_services_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_services
    ADD CONSTRAINT fiscal_services_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.fiscal_companies(id);


--
-- Name: fiscal_webhook_events fiscal_webhook_events_connection_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fiscal_webhook_events
    ADD CONSTRAINT fiscal_webhook_events_connection_id_fkey FOREIGN KEY (connection_id) REFERENCES public.fiscal_provider_connections(id);


--
-- Name: guest_ai_guest_identities guest_ai_guest_identities_profile_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_ai_guest_identities
    ADD CONSTRAINT guest_ai_guest_identities_profile_fk FOREIGN KEY (tenant_id, canonical_id) REFERENCES public.guest_ai_guest_profiles(tenant_id, canonical_id) ON DELETE CASCADE;


--
-- Name: guest_ai_regional_situations guest_ai_regional_situations_source_conversation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_ai_regional_situations
    ADD CONSTRAINT guest_ai_regional_situations_source_conversation_id_fkey FOREIGN KEY (source_conversation_id) REFERENCES public.property_chat_conversations(id) ON DELETE SET NULL;


--
-- Name: guest_ai_stay_memory_runs guest_ai_stay_memory_runs_profile_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_ai_stay_memory_runs
    ADD CONSTRAINT guest_ai_stay_memory_runs_profile_fk FOREIGN KEY (tenant_id, canonical_id) REFERENCES public.guest_ai_guest_profiles(tenant_id, canonical_id);


--
-- Name: guest_arrival_status guest_arrival_status_assigned_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_arrival_status
    ADD CONSTRAINT guest_arrival_status_assigned_provider_id_fkey FOREIGN KEY (assigned_provider_id) REFERENCES public.service_providers(id) ON DELETE SET NULL;


--
-- Name: guest_arrival_status guest_arrival_status_credentials_released_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_arrival_status
    ADD CONSTRAINT guest_arrival_status_credentials_released_by_fkey FOREIGN KEY (credentials_released_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: guest_arrival_status guest_arrival_status_late_checkout_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_arrival_status
    ADD CONSTRAINT guest_arrival_status_late_checkout_by_fkey FOREIGN KEY (late_checkout_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: guest_arrival_status guest_arrival_status_log_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_arrival_status
    ADD CONSTRAINT guest_arrival_status_log_id_fkey FOREIGN KEY (log_id) REFERENCES public.guide_access_logs(id) ON DELETE CASCADE;


--
-- Name: guest_arrival_status guest_arrival_status_manual_reservation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_arrival_status
    ADD CONSTRAINT guest_arrival_status_manual_reservation_id_fkey FOREIGN KEY (manual_reservation_id) REFERENCES public.property_reservations(id) ON DELETE SET NULL;


--
-- Name: guest_arrival_status guest_arrival_status_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_arrival_status
    ADD CONSTRAINT guest_arrival_status_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: guest_arrival_status guest_arrival_status_reservation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_arrival_status
    ADD CONSTRAINT guest_arrival_status_reservation_id_fkey FOREIGN KEY (reservation_id) REFERENCES public.property_reservations(id) ON DELETE CASCADE;


--
-- Name: guest_itineraries guest_itineraries_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_itineraries
    ADD CONSTRAINT guest_itineraries_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: guest_push_subscriptions guest_push_subscriptions_conversation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_push_subscriptions
    ADD CONSTRAINT guest_push_subscriptions_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES public.property_chat_conversations(id) ON DELETE SET NULL;


--
-- Name: guest_push_subscriptions guest_push_subscriptions_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_push_subscriptions
    ADD CONSTRAINT guest_push_subscriptions_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: guide_access_logs guide_access_logs_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guide_access_logs
    ADD CONSTRAINT guide_access_logs_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: guide_section_events guide_section_events_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guide_section_events
    ADD CONSTRAINT guide_section_events_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: host_behavior host_behavior_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.host_behavior
    ADD CONSTRAINT host_behavior_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: host_behavior host_behavior_scope_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.host_behavior
    ADD CONSTRAINT host_behavior_scope_property_id_fkey FOREIGN KEY (scope_property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: host_behavior host_behavior_source_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.host_behavior
    ADD CONSTRAINT host_behavior_source_property_id_fkey FOREIGN KEY (source_property_id) REFERENCES public.properties(id) ON DELETE SET NULL;


--
-- Name: host_faqs host_faqs_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.host_faqs
    ADD CONSTRAINT host_faqs_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: host_faqs host_faqs_scope_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.host_faqs
    ADD CONSTRAINT host_faqs_scope_property_id_fkey FOREIGN KEY (scope_property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: host_knowledge host_knowledge_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.host_knowledge
    ADD CONSTRAINT host_knowledge_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: host_knowledge host_knowledge_scope_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.host_knowledge
    ADD CONSTRAINT host_knowledge_scope_property_id_fkey FOREIGN KEY (scope_property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: host_whatsapp_config host_whatsapp_config_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.host_whatsapp_config
    ADD CONSTRAINT host_whatsapp_config_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: owner_ledger_entries owner_ledger_entries_account_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.owner_ledger_entries
    ADD CONSTRAINT owner_ledger_entries_account_owner_id_fkey FOREIGN KEY (account_owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: owner_ledger_entries owner_ledger_entries_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.owner_ledger_entries
    ADD CONSTRAINT owner_ledger_entries_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);


--
-- Name: owner_ledger_entries owner_ledger_entries_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.owner_ledger_entries
    ADD CONSTRAINT owner_ledger_entries_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE SET NULL;


--
-- Name: owner_ledger_entries owner_ledger_entries_stakeholder_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.owner_ledger_entries
    ADD CONSTRAINT owner_ledger_entries_stakeholder_id_fkey FOREIGN KEY (stakeholder_id) REFERENCES public.property_owners(id) ON DELETE CASCADE;


--
-- Name: owner_loose_documents owner_loose_documents_account_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.owner_loose_documents
    ADD CONSTRAINT owner_loose_documents_account_owner_id_fkey FOREIGN KEY (account_owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: owner_loose_documents owner_loose_documents_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.owner_loose_documents
    ADD CONSTRAINT owner_loose_documents_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);


--
-- Name: owner_loose_documents owner_loose_documents_stakeholder_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.owner_loose_documents
    ADD CONSTRAINT owner_loose_documents_stakeholder_id_fkey FOREIGN KEY (stakeholder_id) REFERENCES public.property_owners(id) ON DELETE CASCADE;


--
-- Name: permission_assignments permission_assignments_permission_node_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_assignments
    ADD CONSTRAINT permission_assignments_permission_node_id_fkey FOREIGN KEY (permission_node_id) REFERENCES public.permission_nodes(id) ON DELETE CASCADE;


--
-- Name: permission_audit permission_audit_permission_node_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_audit
    ADD CONSTRAINT permission_audit_permission_node_id_fkey FOREIGN KEY (permission_node_id) REFERENCES public.permission_nodes(id) ON DELETE SET NULL;


--
-- Name: permission_nodes permission_nodes_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_nodes
    ADD CONSTRAINT permission_nodes_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.permission_nodes(id) ON DELETE CASCADE;


--
-- Name: poi_engagement_events poi_engagement_events_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.poi_engagement_events
    ADD CONSTRAINT poi_engagement_events_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: poi_tags poi_tags_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.poi_tags
    ADD CONSTRAINT poi_tags_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.poi_categories(id) ON DELETE RESTRICT;


--
-- Name: profiles profiles_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: properties properties_owner_contact_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.properties
    ADD CONSTRAINT properties_owner_contact_id_fkey FOREIGN KEY (owner_contact_id) REFERENCES public.property_owners(id) ON DELETE SET NULL;


--
-- Name: properties properties_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.properties
    ADD CONSTRAINT properties_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: properties properties_property_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.properties
    ADD CONSTRAINT properties_property_type_id_fkey FOREIGN KEY (property_type_id) REFERENCES public.property_types(id) ON DELETE SET NULL;


--
-- Name: property_assignments property_assignments_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_assignments
    ADD CONSTRAINT property_assignments_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: property_chat_conversations property_chat_conversations_assigned_to_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_chat_conversations
    ADD CONSTRAINT property_chat_conversations_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES auth.users(id);


--
-- Name: property_chat_conversations property_chat_conversations_claim_requested_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_chat_conversations
    ADD CONSTRAINT property_chat_conversations_claim_requested_by_fkey FOREIGN KEY (claim_requested_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: property_chat_conversations property_chat_conversations_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_chat_conversations
    ADD CONSTRAINT property_chat_conversations_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: property_chat_messages property_chat_messages_conversation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_chat_messages
    ADD CONSTRAINT property_chat_messages_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES public.property_chat_conversations(id) ON DELETE CASCADE;


--
-- Name: property_chat_messages property_chat_messages_sender_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_chat_messages
    ADD CONSTRAINT property_chat_messages_sender_user_id_fkey FOREIGN KEY (sender_user_id) REFERENCES auth.users(id);


--
-- Name: property_checkout_items property_checkout_items_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_checkout_items
    ADD CONSTRAINT property_checkout_items_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: property_daily_tips property_daily_tips_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_daily_tips
    ADD CONSTRAINT property_daily_tips_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: property_details property_details_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_details
    ADD CONSTRAINT property_details_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: property_emergency_contacts property_emergency_contacts_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_emergency_contacts
    ADD CONSTRAINT property_emergency_contacts_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: property_faqs property_faqs_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_faqs
    ADD CONSTRAINT property_faqs_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: property_listing_raw_data property_listing_raw_data_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_listing_raw_data
    ADD CONSTRAINT property_listing_raw_data_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: property_manual_items property_manual_items_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_manual_items
    ADD CONSTRAINT property_manual_items_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: property_owners property_owners_account_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_owners
    ADD CONSTRAINT property_owners_account_owner_id_fkey FOREIGN KEY (account_owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: property_owners property_owners_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_owners
    ADD CONSTRAINT property_owners_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);


--
-- Name: property_playbook_entries property_playbook_entries_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_playbook_entries
    ADD CONSTRAINT property_playbook_entries_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: property_providers property_providers_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_providers
    ADD CONSTRAINT property_providers_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: property_providers property_providers_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_providers
    ADD CONSTRAINT property_providers_provider_id_fkey FOREIGN KEY (provider_id) REFERENCES public.service_providers(id) ON DELETE CASCADE;


--
-- Name: property_rec_exclusions property_rec_exclusions_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_rec_exclusions
    ADD CONSTRAINT property_rec_exclusions_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: property_recommendations property_recommendations_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_recommendations
    ADD CONSTRAINT property_recommendations_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: property_reservations property_reservations_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_reservations
    ADD CONSTRAINT property_reservations_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: property_slug_history property_slug_history_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_slug_history
    ADD CONSTRAINT property_slug_history_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: push_subscriptions push_subscriptions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: reservas reservas_propriedade_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas
    ADD CONSTRAINT reservas_propriedade_id_fkey FOREIGN KEY (propriedade_id) REFERENCES public.propriedades(id) ON DELETE SET NULL;


--
-- Name: reservation_group_votes reservation_group_votes_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_group_votes
    ADD CONSTRAINT reservation_group_votes_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: reservation_records reservation_records_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_records
    ADD CONSTRAINT reservation_records_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: reservation_records reservation_records_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_records
    ADD CONSTRAINT reservation_records_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: reservation_records reservation_records_situation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_records
    ADD CONSTRAINT reservation_records_situation_id_fkey FOREIGN KEY (situation_id) REFERENCES public.service_situations(id) ON DELETE SET NULL;


--
-- Name: reservation_records reservation_records_task_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_records
    ADD CONSTRAINT reservation_records_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE SET NULL;


--
-- Name: reservation_records_trash reservation_records_trash_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_records_trash
    ADD CONSTRAINT reservation_records_trash_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: service_providers service_providers_account_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_providers
    ADD CONSTRAINT service_providers_account_owner_id_fkey FOREIGN KEY (account_owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: service_providers service_providers_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_providers
    ADD CONSTRAINT service_providers_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);


--
-- Name: service_providers service_providers_member_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_providers
    ADD CONSTRAINT service_providers_member_user_id_fkey FOREIGN KEY (member_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: sigma_city_faqs sigma_city_faqs_city_key_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sigma_city_faqs
    ADD CONSTRAINT sigma_city_faqs_city_key_fkey FOREIGN KEY (city_key) REFERENCES public.sigma_city_packs(city_key) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: sigma_city_marketplace sigma_city_marketplace_city_key_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sigma_city_marketplace
    ADD CONSTRAINT sigma_city_marketplace_city_key_fkey FOREIGN KEY (city_key) REFERENCES public.sigma_city_packs(city_key) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: sigma_city_recommendations sigma_city_recommendations_city_key_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sigma_city_recommendations
    ADD CONSTRAINT sigma_city_recommendations_city_key_fkey FOREIGN KEY (city_key) REFERENCES public.sigma_city_packs(city_key) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: stakeholder_activities stakeholder_activities_account_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stakeholder_activities
    ADD CONSTRAINT stakeholder_activities_account_owner_id_fkey FOREIGN KEY (account_owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: stakeholder_activities stakeholder_activities_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stakeholder_activities
    ADD CONSTRAINT stakeholder_activities_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);


--
-- Name: stakeholder_activities stakeholder_activities_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stakeholder_activities
    ADD CONSTRAINT stakeholder_activities_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE SET NULL;


--
-- Name: stakeholder_events stakeholder_events_account_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stakeholder_events
    ADD CONSTRAINT stakeholder_events_account_owner_id_fkey FOREIGN KEY (account_owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: stakeholder_events stakeholder_events_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stakeholder_events
    ADD CONSTRAINT stakeholder_events_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);


--
-- Name: stakeholder_link_aliases stakeholder_link_aliases_account_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stakeholder_link_aliases
    ADD CONSTRAINT stakeholder_link_aliases_account_owner_id_fkey FOREIGN KEY (account_owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: stakeholder_link_aliases stakeholder_link_aliases_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stakeholder_link_aliases
    ADD CONSTRAINT stakeholder_link_aliases_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);


--
-- Name: subscriptions subscriptions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: task_completions task_completions_completed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_completions
    ADD CONSTRAINT task_completions_completed_by_fkey FOREIGN KEY (completed_by) REFERENCES auth.users(id);


--
-- Name: task_completions task_completions_log_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_completions
    ADD CONSTRAINT task_completions_log_id_fkey FOREIGN KEY (log_id) REFERENCES public.guide_access_logs(id) ON DELETE CASCADE;


--
-- Name: task_completions task_completions_reservation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_completions
    ADD CONSTRAINT task_completions_reservation_id_fkey FOREIGN KEY (reservation_id) REFERENCES public.property_reservations(id) ON DELETE CASCADE;


--
-- Name: task_completions task_completions_resolved_by_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_completions
    ADD CONSTRAINT task_completions_resolved_by_provider_id_fkey FOREIGN KEY (resolved_by_provider_id) REFERENCES public.service_providers(id) ON DELETE SET NULL;


--
-- Name: task_completions task_completions_task_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_completions
    ADD CONSTRAINT task_completions_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE;


--
-- Name: task_recurrences task_recurrences_account_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_recurrences
    ADD CONSTRAINT task_recurrences_account_owner_id_fkey FOREIGN KEY (account_owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: task_recurrences task_recurrences_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_recurrences
    ADD CONSTRAINT task_recurrences_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);


--
-- Name: task_recurrences task_recurrences_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_recurrences
    ADD CONSTRAINT task_recurrences_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: tasks tasks_account_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_account_owner_id_fkey FOREIGN KEY (account_owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: tasks tasks_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);


--
-- Name: tasks tasks_log_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_log_id_fkey FOREIGN KEY (log_id) REFERENCES public.guide_access_logs(id) ON DELETE CASCADE;


--
-- Name: tasks tasks_owner_contact_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_owner_contact_id_fkey FOREIGN KEY (owner_contact_id) REFERENCES public.property_owners(id) ON DELETE CASCADE;


--
-- Name: tasks tasks_property_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE CASCADE;


--
-- Name: tasks tasks_provider_report_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_provider_report_by_fkey FOREIGN KEY (provider_report_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: tasks tasks_recurrence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_recurrence_id_fkey FOREIGN KEY (recurrence_id) REFERENCES public.task_recurrences(id) ON DELETE SET NULL;


--
-- Name: tasks tasks_reservation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_reservation_id_fkey FOREIGN KEY (reservation_id) REFERENCES public.property_reservations(id) ON DELETE CASCADE;


--
-- Name: tasks tasks_resolved_by_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_resolved_by_provider_id_fkey FOREIGN KEY (resolved_by_provider_id) REFERENCES public.service_providers(id) ON DELETE SET NULL;


--
-- Name: user_roles user_roles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: whatsapp_templates whatsapp_templates_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_templates
    ADD CONSTRAINT whatsapp_templates_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: objects objects_bucket_id_fkey; Type: FK CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.objects
    ADD CONSTRAINT objects_bucket_id_fkey FOREIGN KEY (bucket_id) REFERENCES storage.buckets(id);


--
-- Name: stakeholder_activities Account can manage activities; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account can manage activities" ON public.stakeholder_activities TO authenticated USING (public.can_access_stakeholder_data(auth.uid(), account_owner_id)) WITH CHECK (public.can_access_stakeholder_data(auth.uid(), account_owner_id));


--
-- Name: stakeholder_events Account can manage events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account can manage events" ON public.stakeholder_events TO authenticated USING (public.can_access_stakeholder_data(auth.uid(), account_owner_id)) WITH CHECK (public.can_access_stakeholder_data(auth.uid(), account_owner_id));


--
-- Name: stakeholder_link_aliases Account can manage own stakeholder aliases; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account can manage own stakeholder aliases" ON public.stakeholder_link_aliases TO authenticated USING (((account_owner_id = auth.uid()) OR public.is_account_member(auth.uid(), account_owner_id))) WITH CHECK (((account_owner_id = auth.uid()) OR public.is_account_member(auth.uid(), account_owner_id)));


--
-- Name: property_owners Account can manage owners; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account can manage owners" ON public.property_owners TO authenticated USING (public.can_access_stakeholder_data(auth.uid(), account_owner_id)) WITH CHECK (public.can_access_stakeholder_data(auth.uid(), account_owner_id));


--
-- Name: property_providers Account can manage property providers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account can manage property providers" ON public.property_providers TO authenticated USING (((account_owner_id = auth.uid()) OR (public.is_account_member(auth.uid(), account_owner_id) AND public.user_can_access_property(auth.uid(), property_id)))) WITH CHECK (((account_owner_id = auth.uid()) OR (public.is_account_member(auth.uid(), account_owner_id) AND public.user_can_access_property(auth.uid(), property_id))));


--
-- Name: property_types Account can manage property types; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account can manage property types" ON public.property_types TO authenticated USING (((account_owner_id = auth.uid()) OR public.is_account_member(auth.uid(), account_owner_id))) WITH CHECK (((account_owner_id = auth.uid()) OR public.is_account_member(auth.uid(), account_owner_id)));


--
-- Name: provider_categories Account can manage provider categories; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account can manage provider categories" ON public.provider_categories TO authenticated USING (((account_owner_id = auth.uid()) OR public.is_account_member(auth.uid(), account_owner_id))) WITH CHECK (((account_owner_id = auth.uid()) OR public.is_account_member(auth.uid(), account_owner_id)));


--
-- Name: service_providers Account can manage providers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account can manage providers" ON public.service_providers TO authenticated USING (public.can_access_stakeholder_data(auth.uid(), account_owner_id)) WITH CHECK (public.can_access_stakeholder_data(auth.uid(), account_owner_id));


--
-- Name: service_situations Account can manage situations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account can manage situations" ON public.service_situations TO authenticated USING (((auth.uid() = account_owner_id) OR public.is_account_member(auth.uid(), account_owner_id))) WITH CHECK (((auth.uid() = account_owner_id) OR public.is_account_member(auth.uid(), account_owner_id)));


--
-- Name: task_completions Account can manage task completions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account can manage task completions" ON public.task_completions TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.tasks t
  WHERE ((t.id = task_completions.task_id) AND ((auth.uid() = t.account_owner_id) OR public.is_account_member(auth.uid(), t.account_owner_id)))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.tasks t
  WHERE ((t.id = task_completions.task_id) AND ((auth.uid() = t.account_owner_id) OR public.is_account_member(auth.uid(), t.account_owner_id))))));


--
-- Name: tasks Account can manage tasks; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account can manage tasks" ON public.tasks TO authenticated USING (((auth.uid() = account_owner_id) OR (public.is_account_member(auth.uid(), account_owner_id) AND (((property_id IS NOT NULL) AND public.user_can_access_property(auth.uid(), property_id)) OR ((property_id IS NULL) AND public.member_sees_all_properties(auth.uid(), account_owner_id)))))) WITH CHECK (((auth.uid() = account_owner_id) OR (public.is_account_member(auth.uid(), account_owner_id) AND (((property_id IS NOT NULL) AND public.user_can_access_property(auth.uid(), property_id)) OR ((property_id IS NULL) AND public.member_sees_all_properties(auth.uid(), account_owner_id))))));


--
-- Name: property_owners Account can read owners; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account can read owners" ON public.property_owners FOR SELECT TO authenticated USING (public.can_access_stakeholder_data(auth.uid(), account_owner_id));


--
-- Name: service_providers Account can read providers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account can read providers" ON public.service_providers FOR SELECT TO authenticated USING (public.can_access_stakeholder_data(auth.uid(), account_owner_id));


--
-- Name: clicksign_documents Account can view clicksign documents; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account can view clicksign documents" ON public.clicksign_documents FOR SELECT TO authenticated USING (((account_owner_id = auth.uid()) OR public.is_account_member(auth.uid(), account_owner_id)));


--
-- Name: property_chat_messages Account members can delete messages; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account members can delete messages" ON public.property_chat_messages FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.property_chat_conversations c
  WHERE ((c.id = property_chat_messages.conversation_id) AND public.user_can_access_property(auth.uid(), c.property_id)))));


--
-- Name: property_chat_messages Account members can insert messages; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account members can insert messages" ON public.property_chat_messages FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.property_chat_conversations c
  WHERE ((c.id = property_chat_messages.conversation_id) AND public.user_can_access_property(auth.uid(), c.property_id)))));


--
-- Name: property_chat_conversations Account members can update conversations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account members can update conversations" ON public.property_chat_conversations FOR UPDATE TO authenticated USING (public.user_can_access_property(auth.uid(), property_id)) WITH CHECK (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: property_chat_messages Account members can update messages; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account members can update messages" ON public.property_chat_messages FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.property_chat_conversations c
  WHERE ((c.id = property_chat_messages.conversation_id) AND public.user_can_access_property(auth.uid(), c.property_id))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.property_chat_conversations c
  WHERE ((c.id = property_chat_messages.conversation_id) AND public.user_can_access_property(auth.uid(), c.property_id)))));


--
-- Name: property_chat_conversations Account members can view conversations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account members can view conversations" ON public.property_chat_conversations FOR SELECT TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: property_chat_messages Account members can view messages; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account members can view messages" ON public.property_chat_messages FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.property_chat_conversations c
  WHERE ((c.id = property_chat_messages.conversation_id) AND public.user_can_access_property(auth.uid(), c.property_id)))));


--
-- Name: owner_ledger_entries Account reads ledger; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account reads ledger" ON public.owner_ledger_entries FOR SELECT TO authenticated USING (((account_owner_id = auth.uid()) OR public.is_account_member(auth.uid(), account_owner_id)));


--
-- Name: owner_loose_documents Account reads loose docs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Account reads loose docs" ON public.owner_loose_documents FOR SELECT TO authenticated USING (((account_owner_id = auth.uid()) OR public.is_account_member(auth.uid(), account_owner_id)));


--
-- Name: subscriptions Admins can insert subscriptions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can insert subscriptions" ON public.subscriptions FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: propriedades Admins can manage propriedades; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can manage propriedades" ON public.propriedades TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: reservas Admins can manage reservas; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can manage reservas" ON public.reservas TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: fila_webhooks_channex Admins can read fila_webhooks_channex; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can read fila_webhooks_channex" ON public.fila_webhooks_channex FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: landing_leads Admins can read landing leads; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can read landing leads" ON public.landing_leads FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: subscriptions Admins can update all subscriptions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can update all subscriptions" ON public.subscriptions FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: profiles Admins can view all profiles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can view all profiles" ON public.profiles FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: user_roles Admins can view all roles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can view all roles" ON public.user_roles FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: subscriptions Admins can view all subscriptions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can view all subscriptions" ON public.subscriptions FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: audit_logs Admins can view audit logs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can view audit logs" ON public.audit_logs FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: admin_invites Admins can view invites; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can view invites" ON public.admin_invites FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: permission_migration_status Admins do SaaS podem ler o status de migracao; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins do SaaS podem ler o status de migracao" ON public.permission_migration_status FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: ai_alerts Admins manage alerts; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins manage alerts" ON public.ai_alerts TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: poi_categories Admins manage categories; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins manage categories" ON public.poi_categories TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: poi_tags Admins manage tags; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins manage tags" ON public.poi_tags TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: channex_raw_records Admins read channex raw records; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins read channex raw records" ON public.channex_raw_records FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: owner_ledger_entries Clients managers delete ledger; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Clients managers delete ledger" ON public.owner_ledger_entries FOR DELETE TO authenticated USING (public.can_write_owner_finance(account_owner_id));


--
-- Name: owner_loose_documents Clients managers delete loose docs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Clients managers delete loose docs" ON public.owner_loose_documents FOR DELETE TO authenticated USING (public.can_write_owner_finance(account_owner_id));


--
-- Name: owner_ledger_entries Clients managers insert ledger; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Clients managers insert ledger" ON public.owner_ledger_entries FOR INSERT TO authenticated WITH CHECK (public.can_write_owner_finance(account_owner_id));


--
-- Name: owner_loose_documents Clients managers insert loose docs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Clients managers insert loose docs" ON public.owner_loose_documents FOR INSERT TO authenticated WITH CHECK (public.can_write_owner_finance(account_owner_id));


--
-- Name: owner_ledger_entries Clients managers update ledger; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Clients managers update ledger" ON public.owner_ledger_entries FOR UPDATE TO authenticated USING (public.can_write_owner_finance(account_owner_id)) WITH CHECK (public.can_write_owner_finance(account_owner_id));


--
-- Name: owner_loose_documents Clients managers update loose docs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Clients managers update loose docs" ON public.owner_loose_documents FOR UPDATE TO authenticated USING (public.can_write_owner_finance(account_owner_id)) WITH CHECK (public.can_write_owner_finance(account_owner_id));


--
-- Name: malvo_raw_records Dono da conta lê seus dados brutos do Malvo; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Dono da conta lê seus dados brutos do Malvo" ON public.malvo_raw_records FOR SELECT TO authenticated USING ((account_owner_id = auth.uid()));


--
-- Name: malvo_items Dono da conta lê suas conexões bancárias; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Dono da conta lê suas conexões bancárias" ON public.malvo_items FOR SELECT TO authenticated USING ((account_owner_id = auth.uid()));


--
-- Name: malvo_accounts Dono da conta lê suas contas bancárias; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Dono da conta lê suas contas bancárias" ON public.malvo_accounts FOR SELECT TO authenticated USING ((account_owner_id = auth.uid()));


--
-- Name: malvo_transactions Dono da conta lê suas transações; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Dono da conta lê suas transações" ON public.malvo_transactions FOR SELECT TO authenticated USING ((account_owner_id = auth.uid()));


--
-- Name: account_member_invites Invitee can view own invite; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Invitee can view own invite" ON public.account_member_invites FOR SELECT TO authenticated USING (((status = 'pending'::text) AND (lower(email) = public.current_verified_email())));


--
-- Name: account_member_permissions Member reads own permissions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Member reads own permissions" ON public.account_member_permissions FOR SELECT TO authenticated USING ((auth.uid() = member_user_id));


--
-- Name: guide_access_logs Members can update guide access logs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Members can update guide access logs" ON public.guide_access_logs FOR UPDATE TO authenticated USING (public.user_can_access_property(auth.uid(), property_id)) WITH CHECK (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: account_members Members can view their memberships; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Members can view their memberships" ON public.account_members FOR SELECT TO authenticated USING (((member_user_id = auth.uid()) OR (owner_id = auth.uid())));


--
-- Name: permission_assignments Members read their own permission assignments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Members read their own permission assignments" ON public.permission_assignments FOR SELECT TO authenticated USING ((user_id = auth.uid()));


--
-- Name: property_assignments Members read their own property assignments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Members read their own property assignments" ON public.property_assignments FOR SELECT TO authenticated USING ((user_id = auth.uid()));


--
-- Name: guest_push_subscriptions No direct API access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "No direct API access" ON public.guest_push_subscriptions TO anon, authenticated USING (false) WITH CHECK (false);


--
-- Name: property_daily_tips No direct API access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "No direct API access" ON public.property_daily_tips TO anon, authenticated USING (false) WITH CHECK (false);


--
-- Name: clicksign_documents Owner manages clicksign documents; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owner manages clicksign documents" ON public.clicksign_documents TO authenticated USING ((account_owner_id = auth.uid())) WITH CHECK ((account_owner_id = auth.uid()));


--
-- Name: host_integration_credentials Owner manages own integration credentials; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owner manages own integration credentials" ON public.host_integration_credentials TO authenticated USING ((owner_id = auth.uid())) WITH CHECK ((owner_id = auth.uid()));


--
-- Name: host_whatsapp_config Owner manages own whatsapp config; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owner manages own whatsapp config" ON public.host_whatsapp_config TO authenticated USING (((auth.uid() = owner_id) OR public.has_role(auth.uid(), 'admin'::public.app_role))) WITH CHECK (((auth.uid() = owner_id) OR public.has_role(auth.uid(), 'admin'::public.app_role)));


--
-- Name: whatsapp_templates Owner manages own whatsapp templates; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owner manages own whatsapp templates" ON public.whatsapp_templates TO authenticated USING (((auth.uid() = owner_id) OR public.has_role(auth.uid(), 'admin'::public.app_role))) WITH CHECK (((auth.uid() = owner_id) OR public.has_role(auth.uid(), 'admin'::public.app_role)));


--
-- Name: account_member_permissions Owner manages permissions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owner manages permissions" ON public.account_member_permissions TO authenticated USING ((auth.uid() = owner_id)) WITH CHECK (((auth.uid() = owner_id) AND (EXISTS ( SELECT 1
   FROM public.account_members m
  WHERE ((m.owner_id = account_member_permissions.owner_id) AND (m.member_user_id = account_member_permissions.member_user_id) AND (m.status = ANY (ARRAY['active'::public.account_member_status, 'pending'::public.account_member_status])))))));


--
-- Name: property_listing_raw_data Owner, members and admins read listing data; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owner, members and admins read listing data" ON public.property_listing_raw_data FOR SELECT TO authenticated USING (((owner_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.member_can_see_property(auth.uid(), owner_id, property_id)));


--
-- Name: poi_engagement_events Owners and admins read engagement events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owners and admins read engagement events" ON public.poi_engagement_events FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = poi_engagement_events.property_id) AND ((p.owner_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role))))));


--
-- Name: property_slug_history Owners and members can read slug history; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owners and members can read slug history" ON public.property_slug_history FOR SELECT TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: property_details Owners and team can read property details; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owners and team can read property details" ON public.property_details FOR SELECT TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: property_details Owners and team can write property details; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owners and team can write property details" ON public.property_details TO authenticated USING (public.user_can_access_property(auth.uid(), property_id)) WITH CHECK (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: guide_access_logs Owners can read their guide access logs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owners can read their guide access logs" ON public.guide_access_logs FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = guide_access_logs.property_id) AND (p.owner_id = auth.uid())))));


--
-- Name: guide_access_logs Owners can update their guide access logs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owners can update their guide access logs" ON public.guide_access_logs FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = guide_access_logs.property_id) AND (p.owner_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = guide_access_logs.property_id) AND (p.owner_id = auth.uid())))));


--
-- Name: guest_itineraries Owners can view itineraries of their properties; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owners can view itineraries of their properties" ON public.guest_itineraries FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = guest_itineraries.property_id) AND (p.owner_id = auth.uid())))));


--
-- Name: property_chat_messages Owners can view messages of their property conversations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owners can view messages of their property conversations" ON public.property_chat_messages FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM (public.property_chat_conversations c
     JOIN public.properties p ON ((p.id = c.property_id)))
  WHERE ((c.id = property_chat_messages.conversation_id) AND (p.owner_id = auth.uid())))));


--
-- Name: ops_push_log Owners can view their own ops push log; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owners can view their own ops push log" ON public.ops_push_log FOR SELECT TO authenticated USING ((owner_id = auth.uid()));


--
-- Name: property_chat_conversations Owners can view their property conversations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owners can view their property conversations" ON public.property_chat_conversations FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = property_chat_conversations.property_id) AND (p.owner_id = auth.uid())))));


--
-- Name: reservation_group_votes Owners can view votes of their properties; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owners can view votes of their properties" ON public.reservation_group_votes FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = reservation_group_votes.property_id) AND (p.owner_id = auth.uid())))));


--
-- Name: account_member_invites Owners manage invites; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owners manage invites" ON public.account_member_invites TO authenticated USING ((owner_id = auth.uid())) WITH CHECK ((owner_id = auth.uid()));


--
-- Name: permission_assignments Owners manage permission assignments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owners manage permission assignments" ON public.permission_assignments TO authenticated USING ((tenant_id = auth.uid())) WITH CHECK (((tenant_id = auth.uid()) AND ((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM public.account_members m
  WHERE ((m.owner_id = permission_assignments.tenant_id) AND (m.member_user_id = permission_assignments.user_id) AND (m.status = ANY (ARRAY['active'::public.account_member_status, 'pending'::public.account_member_status]))))))));


--
-- Name: property_assignments Owners manage property assignments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owners manage property assignments" ON public.property_assignments TO authenticated USING ((tenant_id = auth.uid())) WITH CHECK ((tenant_id = auth.uid()));


--
-- Name: account_members Owners manage their members; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owners manage their members" ON public.account_members TO authenticated USING ((owner_id = auth.uid())) WITH CHECK ((owner_id = auth.uid()));


--
-- Name: permission_audit Owners read permission audit; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owners read permission audit" ON public.permission_audit FOR SELECT TO authenticated USING ((tenant_id = auth.uid()));


--
-- Name: property_reservations Owners/members can manage reservations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owners/members can manage reservations" ON public.property_reservations TO authenticated USING (public.user_can_access_property(auth.uid(), property_id)) WITH CHECK (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: property_reservations Owners/members can read reservations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Owners/members can read reservations" ON public.property_reservations FOR SELECT TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: permission_nodes Permission catalog readable by account context; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Permission catalog readable by account context" ON public.permission_nodes FOR SELECT TO authenticated USING (public.can_read_permission_catalog(auth.uid()));


--
-- Name: city_daily_news SaaS admin reads; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads" ON public.city_daily_news FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: city_daily_pulse SaaS admin reads; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads" ON public.city_daily_pulse FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: property_rec_exclusions SaaS admin reads; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads" ON public.property_rec_exclusions FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: recs_category_repair_20260924 SaaS admin reads; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads" ON public.recs_category_repair_20260924 FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: recs_dedupe_backup_20260924 SaaS admin reads; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads" ON public.recs_dedupe_backup_20260924 FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: recs_orphan_cleanup_20260924 SaaS admin reads; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads" ON public.recs_orphan_cleanup_20260924 FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: recs_radius_cleanup_20260924 SaaS admin reads; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads" ON public.recs_radius_cleanup_20260924 FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: account_member_invites SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.account_member_invites FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: account_member_permissions SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.account_member_permissions FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: account_members SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.account_members FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: chat_message_feedback SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.chat_message_feedback FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: clicksign_documents SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.clicksign_documents FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: guest_arrival_status SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.guest_arrival_status FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: guide_access_logs SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.guide_access_logs FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: guide_section_events SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.guide_section_events FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: host_behavior SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.host_behavior FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: host_faqs SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.host_faqs FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: host_knowledge SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.host_knowledge FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: ops_push_log SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.ops_push_log FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: permission_assignments SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.permission_assignments FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: permission_audit SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.permission_audit FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: permission_nodes SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.permission_nodes FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: property_assignments SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.property_assignments FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: property_chat_conversations SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.property_chat_conversations FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: property_chat_messages SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.property_chat_messages FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: property_daily_tips SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.property_daily_tips FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: property_details SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.property_details FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: property_owners SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.property_owners FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: property_providers SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.property_providers FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: property_reservations SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.property_reservations FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: property_slug_history SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.property_slug_history FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: property_types SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.property_types FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: provider_categories SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.provider_categories FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: reservation_records SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.reservation_records FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: service_providers SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.service_providers FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: stakeholder_activities SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.stakeholder_activities FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: stakeholder_events SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.stakeholder_events FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: stakeholder_link_aliases SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.stakeholder_link_aliases FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: task_completions SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.task_completions FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: tasks SaaS admin reads all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admin reads all" ON public.tasks FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: channex_ari_calendar SaaS admins read ari calendar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admins read ari calendar" ON public.channex_ari_calendar FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: channex_ari_outbox SaaS admins read ari outbox; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admins read ari outbox" ON public.channex_ari_outbox FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: channex_booking_acks SaaS admins read booking acks; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admins read booking acks" ON public.channex_booking_acks FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: channex_api_logs SaaS admins read channex logs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admins read channex logs" ON public.channex_api_logs FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: permission_node_slug_history SaaS admins read slug history; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admins read slug history" ON public.permission_node_slug_history FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: permission_sync_runs SaaS admins read sync runs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "SaaS admins read sync runs" ON public.permission_sync_runs FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: property_owners Scoped members see related owners; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Scoped members see related owners" ON public.property_owners AS RESTRICTIVE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.member_sees_all_properties(auth.uid(), account_owner_id) OR (EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.owner_contact_id = property_owners.id) AND public.user_can_access_property(auth.uid(), p.id))))));


--
-- Name: service_providers Scoped members see related providers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Scoped members see related providers" ON public.service_providers AS RESTRICTIVE TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR public.member_sees_all_properties(auth.uid(), account_owner_id) OR (member_user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM public.property_providers pp
  WHERE ((pp.provider_id = service_providers.id) AND public.user_can_access_property(auth.uid(), pp.property_id))))));


--
-- Name: email_send_log Service role can insert send log; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Service role can insert send log" ON public.email_send_log FOR INSERT TO service_role WITH CHECK (true);


--
-- Name: suppressed_emails Service role can insert suppressed emails; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Service role can insert suppressed emails" ON public.suppressed_emails FOR INSERT TO service_role WITH CHECK (true);


--
-- Name: email_unsubscribe_tokens Service role can insert tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Service role can insert tokens" ON public.email_unsubscribe_tokens FOR INSERT TO service_role WITH CHECK (true);


--
-- Name: email_send_state Service role can manage send state; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Service role can manage send state" ON public.email_send_state TO service_role USING (true) WITH CHECK (true);


--
-- Name: subscriptions Service role can manage subscriptions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Service role can manage subscriptions" ON public.subscriptions TO service_role USING (true) WITH CHECK (true);


--
-- Name: email_unsubscribe_tokens Service role can mark tokens as used; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Service role can mark tokens as used" ON public.email_unsubscribe_tokens FOR UPDATE TO service_role USING (true) WITH CHECK (true);


--
-- Name: email_send_log Service role can read send log; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Service role can read send log" ON public.email_send_log FOR SELECT TO service_role USING (true);


--
-- Name: suppressed_emails Service role can read suppressed emails; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Service role can read suppressed emails" ON public.suppressed_emails FOR SELECT TO service_role USING (true);


--
-- Name: email_unsubscribe_tokens Service role can read tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Service role can read tokens" ON public.email_unsubscribe_tokens FOR SELECT TO service_role USING (true);


--
-- Name: email_send_log Service role can update send log; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Service role can update send log" ON public.email_send_log FOR UPDATE TO service_role USING (true) WITH CHECK (true);


--
-- Name: reservation_records Staff can delete reservation records; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff can delete reservation records" ON public.reservation_records FOR DELETE TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: reservation_records Staff can insert reservation records; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff can insert reservation records" ON public.reservation_records FOR INSERT TO authenticated WITH CHECK (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: reservation_records Staff can update reservation records; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff can update reservation records" ON public.reservation_records FOR UPDATE TO authenticated USING (public.user_can_access_property(auth.uid(), property_id)) WITH CHECK (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: reservation_records Staff can view reservation records; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Staff can view reservation records" ON public.reservation_records FOR SELECT TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: ai_alerts Tenant reads own alerts; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Tenant reads own alerts" ON public.ai_alerts FOR SELECT TO authenticated USING (((tenant_id = auth.uid()) OR public.is_account_member(auth.uid(), tenant_id)));


--
-- Name: ai_system_events Tenant reads own system events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Tenant reads own system events" ON public.ai_system_events FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR (tenant_id = auth.uid()) OR ((tenant_id IS NOT NULL) AND public.is_account_member(auth.uid(), tenant_id))));


--
-- Name: ai_alerts Tenant updates own alerts; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Tenant updates own alerts" ON public.ai_alerts FOR UPDATE TO authenticated USING ((tenant_id = auth.uid())) WITH CHECK ((tenant_id = auth.uid()));


--
-- Name: channex_twin_links Twin links visible to owner, members and admins; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Twin links visible to owner, members and admins" ON public.channex_twin_links FOR SELECT TO authenticated USING ((public.has_role(auth.uid(), 'admin'::public.app_role) OR (owner_id = auth.uid()) OR ((owner_id IS NOT NULL) AND public.is_account_member(auth.uid(), owner_id))));


--
-- Name: subscriptions Users can view own subscription; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own subscription" ON public.subscriptions FOR SELECT TO authenticated USING ((auth.uid() = user_id));


--
-- Name: push_subscriptions Users manage own push subs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users manage own push subs" ON public.push_subscriptions TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));


--
-- Name: account_card_checks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.account_card_checks ENABLE ROW LEVEL SECURITY;

--
-- Name: account_companies; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.account_companies ENABLE ROW LEVEL SECURITY;

--
-- Name: account_companies account_companies_owner_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY account_companies_owner_read ON public.account_companies FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = owner_id));


--
-- Name: account_member_invites; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.account_member_invites ENABLE ROW LEVEL SECURITY;

--
-- Name: account_member_permissions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.account_member_permissions ENABLE ROW LEVEL SECURITY;

--
-- Name: account_members; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.account_members ENABLE ROW LEVEL SECURITY;

--
-- Name: property_checkout_items admin all checkout; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "admin all checkout" ON public.property_checkout_items TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: city_references admin all city refs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "admin all city refs" ON public.city_references TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: property_emergency_contacts admin all emergency; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "admin all emergency" ON public.property_emergency_contacts TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: property_faqs admin all faqs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "admin all faqs" ON public.property_faqs TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: property_manual_items admin all manual; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "admin all manual" ON public.property_manual_items TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: properties admin all properties; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "admin all properties" ON public.properties TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: property_recommendations admin all recs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "admin all recs" ON public.property_recommendations TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: admin_invites; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.admin_invites ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_alerts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ai_alerts ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_cost_ledger; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ai_cost_ledger ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_price_versions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ai_price_versions ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_system_docs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ai_system_docs ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_system_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ai_system_events ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_usage_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ai_usage_events ENABLE ROW LEVEL SECURITY;

--
-- Name: airbnb_accounts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.airbnb_accounts ENABLE ROW LEVEL SECURITY;

--
-- Name: airbnb_sender_credentials; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.airbnb_sender_credentials ENABLE ROW LEVEL SECURITY;

--
-- Name: app_user_connections; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.app_user_connections ENABLE ROW LEVEL SECURITY;

--
-- Name: app_user_connections app_user_connections own rows; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "app_user_connections own rows" ON public.app_user_connections TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--
-- Name: guest_arrival_status arrival_status_delete_property_access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY arrival_status_delete_property_access ON public.guest_arrival_status FOR DELETE TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: guest_arrival_status arrival_status_insert_property_access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY arrival_status_insert_property_access ON public.guest_arrival_status FOR INSERT TO authenticated WITH CHECK (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: guest_arrival_status arrival_status_select_property_access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY arrival_status_select_property_access ON public.guest_arrival_status FOR SELECT TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: guest_arrival_status arrival_status_update_property_access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY arrival_status_update_property_access ON public.guest_arrival_status FOR UPDATE TO authenticated USING (public.user_can_access_property(auth.uid(), property_id)) WITH CHECK (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: assistant_messages assistant messages own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "assistant messages own" ON public.assistant_messages TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));


--
-- Name: assistant_threads assistant threads own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "assistant threads own" ON public.assistant_threads TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));


--
-- Name: assistant_budget_settings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.assistant_budget_settings ENABLE ROW LEVEL SECURITY;

--
-- Name: assistant_budget_settings assistant_budget_settings_owner_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY assistant_budget_settings_owner_read ON public.assistant_budget_settings FOR SELECT TO authenticated USING ((tenant_id = auth.uid()));


--
-- Name: assistant_messages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.assistant_messages ENABLE ROW LEVEL SECURITY;

--
-- Name: assistant_threads; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.assistant_threads ENABLE ROW LEVEL SECURITY;

--
-- Name: assistant_turn_costs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.assistant_turn_costs ENABLE ROW LEVEL SECURITY;

--
-- Name: assistant_turn_costs assistant_turn_costs_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY assistant_turn_costs_read ON public.assistant_turn_costs FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR (account_id = auth.uid())));


--
-- Name: audit_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: billing_period_snapshots; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.billing_period_snapshots ENABLE ROW LEVEL SECURITY;

--
-- Name: billing_period_snapshots billing_snapshots_owner_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY billing_snapshots_owner_read ON public.billing_period_snapshots FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = owner_id));


--
-- Name: billing_sync_queue; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.billing_sync_queue ENABLE ROW LEVEL SECURITY;

--
-- Name: billing_terms; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.billing_terms ENABLE ROW LEVEL SECURITY;

--
-- Name: billing_terms billing_terms_owner_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY billing_terms_owner_read ON public.billing_terms FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = owner_id));


--
-- Name: channex_calendar_import calendar_import_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY calendar_import_select ON public.channex_calendar_import FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = channex_calendar_import.property_id) AND (p.owner_id = auth.uid())))));


--
-- Name: channex_api_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.channex_api_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: channex_ari_calendar; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.channex_ari_calendar ENABLE ROW LEVEL SECURITY;

--
-- Name: channex_ari_outbox; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.channex_ari_outbox ENABLE ROW LEVEL SECURITY;

--
-- Name: channex_booking_acks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.channex_booking_acks ENABLE ROW LEVEL SECURITY;

--
-- Name: channex_calendar_import; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.channex_calendar_import ENABLE ROW LEVEL SECURITY;

--
-- Name: channex_pricing_keys; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.channex_pricing_keys ENABLE ROW LEVEL SECURITY;

--
-- Name: channex_raw_records; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.channex_raw_records ENABLE ROW LEVEL SECURITY;

--
-- Name: channex_schema_registry; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.channex_schema_registry ENABLE ROW LEVEL SECURITY;

--
-- Name: channex_twin_links; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.channex_twin_links ENABLE ROW LEVEL SECURITY;

--
-- Name: channex_unit_locks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.channex_unit_locks ENABLE ROW LEVEL SECURITY;

--
-- Name: channex_writeback_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.channex_writeback_log ENABLE ROW LEVEL SECURITY;

--
-- Name: chat_message_feedback chat_feedback owner all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "chat_feedback owner all" ON public.chat_message_feedback TO authenticated USING ((owner_id = auth.uid())) WITH CHECK ((owner_id = auth.uid()));


--
-- Name: chat_message_feedback; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.chat_message_feedback ENABLE ROW LEVEL SECURITY;

--
-- Name: property_checkout_items checkout owner all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "checkout owner all" ON public.property_checkout_items TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = property_checkout_items.property_id) AND (p.owner_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = property_checkout_items.property_id) AND (p.owner_id = auth.uid())))));


--
-- Name: city_daily_news; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.city_daily_news ENABLE ROW LEVEL SECURITY;

--
-- Name: city_daily_pulse; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.city_daily_pulse ENABLE ROW LEVEL SECURITY;

--
-- Name: city_reference_group_members; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.city_reference_group_members ENABLE ROW LEVEL SECURITY;

--
-- Name: city_reference_groups; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.city_reference_groups ENABLE ROW LEVEL SECURITY;

--
-- Name: city_reference_jobs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.city_reference_jobs ENABLE ROW LEVEL SECURITY;

--
-- Name: city_reference_jobs city_reference_jobs admin all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "city_reference_jobs admin all" ON public.city_reference_jobs TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: city_references; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.city_references ENABLE ROW LEVEL SECURITY;

--
-- Name: city_references city_references admin read all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "city_references admin read all" ON public.city_references FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: city_references city_references admin write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "city_references admin write" ON public.city_references TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: city_references city_references public read visible; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "city_references public read visible" ON public.city_references FOR SELECT TO anon, authenticated USING (((is_hidden = false) AND ((property_id IS NULL) OR public.property_is_published(property_id))));


--
-- Name: city_references city_references: owners write via group or property; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "city_references: owners write via group or property" ON public.city_references TO authenticated USING ((((group_id IS NOT NULL) AND public.user_is_group_member(auth.uid(), group_id)) OR ((property_id IS NOT NULL) AND public.user_can_access_property(auth.uid(), property_id)))) WITH CHECK ((((group_id IS NOT NULL) AND public.user_is_group_member(auth.uid(), group_id)) OR ((property_id IS NOT NULL) AND public.user_can_access_property(auth.uid(), property_id))));


--
-- Name: clicksign_documents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clicksign_documents ENABLE ROW LEVEL SECURITY;

--
-- Name: guest_ai_human_decisions decisões: membros do imóvel leem; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "decisões: membros do imóvel leem" ON public.guest_ai_human_decisions FOR SELECT TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: property_emergency_contacts emergency owner all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "emergency owner all" ON public.property_emergency_contacts TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = property_emergency_contacts.property_id) AND (p.owner_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = property_emergency_contacts.property_id) AND (p.owner_id = auth.uid())))));


--
-- Name: property_faqs faqs owner all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "faqs owner all" ON public.property_faqs TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = property_faqs.property_id) AND (p.owner_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = property_faqs.property_id) AND (p.owner_id = auth.uid())))));


--
-- Name: fila_webhooks_channex; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fila_webhooks_channex ENABLE ROW LEVEL SECURITY;

--
-- Name: fiscal_attempt_evidence; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fiscal_attempt_evidence ENABLE ROW LEVEL SECURITY;

--
-- Name: fiscal_audit; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fiscal_audit ENABLE ROW LEVEL SECURITY;

--
-- Name: fiscal_authorization_consumptions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fiscal_authorization_consumptions ENABLE ROW LEVEL SECURITY;

--
-- Name: fiscal_companies; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fiscal_companies ENABLE ROW LEVEL SECURITY;

--
-- Name: fiscal_document_files; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fiscal_document_files ENABLE ROW LEVEL SECURITY;

--
-- Name: fiscal_documents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fiscal_documents ENABLE ROW LEVEL SECURITY;

--
-- Name: fiscal_operation_attempts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fiscal_operation_attempts ENABLE ROW LEVEL SECURITY;

--
-- Name: fiscal_operation_authorizations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fiscal_operation_authorizations ENABLE ROW LEVEL SECURITY;

--
-- Name: fiscal_operations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fiscal_operations ENABLE ROW LEVEL SECURITY;

--
-- Name: fiscal_provider_connections; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fiscal_provider_connections ENABLE ROW LEVEL SECURITY;

--
-- Name: fiscal_services; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fiscal_services ENABLE ROW LEVEL SECURITY;

--
-- Name: fiscal_tenant_enablement; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fiscal_tenant_enablement ENABLE ROW LEVEL SECURITY;

--
-- Name: fiscal_webhook_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fiscal_webhook_events ENABLE ROW LEVEL SECURITY;

--
-- Name: full_connect_conductors; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.full_connect_conductors ENABLE ROW LEVEL SECURITY;

--
-- Name: city_reference_groups groups: account holders can create; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "groups: account holders can create" ON public.city_reference_groups FOR INSERT TO authenticated WITH CHECK (((auth.uid() = created_by) AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR (EXISTS ( SELECT 1
   FROM public.properties p
  WHERE (p.owner_id = auth.uid()))))));


--
-- Name: city_reference_groups groups: members delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "groups: members delete" ON public.city_reference_groups FOR DELETE TO authenticated USING ((public.user_is_group_member(auth.uid(), id) OR public.has_role(auth.uid(), 'admin'::public.app_role)));


--
-- Name: city_reference_groups groups: members read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "groups: members read" ON public.city_reference_groups FOR SELECT TO authenticated USING ((public.user_is_group_member(auth.uid(), id) OR public.has_role(auth.uid(), 'admin'::public.app_role)));


--
-- Name: city_reference_groups groups: members update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "groups: members update" ON public.city_reference_groups FOR UPDATE TO authenticated USING ((public.user_is_group_member(auth.uid(), id) OR public.has_role(auth.uid(), 'admin'::public.app_role))) WITH CHECK ((public.user_is_group_member(auth.uid(), id) OR public.has_role(auth.uid(), 'admin'::public.app_role)));


--
-- Name: guest_ai_generation_traces; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guest_ai_generation_traces ENABLE ROW LEVEL SECURITY;

--
-- Name: guest_ai_guest_identities; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guest_ai_guest_identities ENABLE ROW LEVEL SECURITY;

--
-- Name: guest_ai_guest_profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guest_ai_guest_profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: guest_ai_human_decisions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guest_ai_human_decisions ENABLE ROW LEVEL SECURITY;

--
-- Name: guest_ai_incidents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guest_ai_incidents ENABLE ROW LEVEL SECURITY;

--
-- Name: guest_ai_listing_ai_periods; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guest_ai_listing_ai_periods ENABLE ROW LEVEL SECURITY;

--
-- Name: guest_ai_ops_actions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guest_ai_ops_actions ENABLE ROW LEVEL SECURITY;

--
-- Name: guest_ai_regional_situations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guest_ai_regional_situations ENABLE ROW LEVEL SECURITY;

--
-- Name: guest_ai_stay_memory_attempts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guest_ai_stay_memory_attempts ENABLE ROW LEVEL SECURITY;

--
-- Name: guest_ai_stay_memory_runs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guest_ai_stay_memory_runs ENABLE ROW LEVEL SECURITY;

--
-- Name: guest_ai_turns; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guest_ai_turns ENABLE ROW LEVEL SECURITY;

--
-- Name: guest_arrival_status; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guest_arrival_status ENABLE ROW LEVEL SECURITY;

--
-- Name: guest_itineraries; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guest_itineraries ENABLE ROW LEVEL SECURITY;

--
-- Name: guest_push_subscriptions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guest_push_subscriptions ENABLE ROW LEVEL SECURITY;

--
-- Name: guide_access_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guide_access_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: guide_access_logs guide_access_logs deny client inserts; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "guide_access_logs deny client inserts" ON public.guide_access_logs AS RESTRICTIVE FOR INSERT TO anon, authenticated WITH CHECK (false);


--
-- Name: guide_access_logs guide_access_logs member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "guide_access_logs member read" ON public.guide_access_logs FOR SELECT TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: guide_section_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guide_section_events ENABLE ROW LEVEL SECURITY;

--
-- Name: guide_section_events guide_section_events deny client delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "guide_section_events deny client delete" ON public.guide_section_events AS RESTRICTIVE FOR DELETE TO anon, authenticated USING (false);


--
-- Name: guide_section_events guide_section_events deny client insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "guide_section_events deny client insert" ON public.guide_section_events AS RESTRICTIVE FOR INSERT TO anon, authenticated WITH CHECK (false);


--
-- Name: guide_section_events guide_section_events deny client update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "guide_section_events deny client update" ON public.guide_section_events AS RESTRICTIVE FOR UPDATE TO anon, authenticated USING (false);


--
-- Name: guide_section_events guide_section_events insert anon; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "guide_section_events insert anon" ON public.guide_section_events FOR INSERT TO anon, authenticated WITH CHECK (true);


--
-- Name: guide_section_events guide_section_events member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "guide_section_events member read" ON public.guide_section_events FOR SELECT TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: guide_section_events guide_section_events owner read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "guide_section_events owner read" ON public.guide_section_events FOR SELECT TO authenticated USING ((property_id IN ( SELECT properties.id
   FROM public.properties
  WHERE (properties.owner_id = auth.uid()))));


--
-- Name: guide_section_events guide_section_events owner select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "guide_section_events owner select" ON public.guide_section_events FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = guide_section_events.property_id) AND (p.owner_id = auth.uid())))));


--
-- Name: host_behavior; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.host_behavior ENABLE ROW LEVEL SECURITY;

--
-- Name: host_behavior host_behavior owner all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "host_behavior owner all" ON public.host_behavior TO authenticated USING ((owner_id = auth.uid())) WITH CHECK ((owner_id = auth.uid()));


--
-- Name: host_faqs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.host_faqs ENABLE ROW LEVEL SECURITY;

--
-- Name: host_faqs host_faqs owner all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "host_faqs owner all" ON public.host_faqs TO authenticated USING ((owner_id = auth.uid())) WITH CHECK ((owner_id = auth.uid()));


--
-- Name: host_integration_credentials; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.host_integration_credentials ENABLE ROW LEVEL SECURITY;

--
-- Name: host_knowledge; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.host_knowledge ENABLE ROW LEVEL SECURITY;

--
-- Name: host_knowledge host_knowledge owner all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "host_knowledge owner all" ON public.host_knowledge TO authenticated USING ((owner_id = auth.uid())) WITH CHECK ((owner_id = auth.uid()));


--
-- Name: host_whatsapp_config; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.host_whatsapp_config ENABLE ROW LEVEL SECURITY;

--
-- Name: guest_ai_turns ia: membros do imóvel leem turnos vigentes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "ia: membros do imóvel leem turnos vigentes" ON public.guest_ai_turns FOR SELECT TO authenticated USING (((expires_at > now()) AND public.user_can_access_property(auth.uid(), property_id)));


--
-- Name: landing_leads; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.landing_leads ENABLE ROW LEVEL SECURITY;

--
-- Name: malvo_accounts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.malvo_accounts ENABLE ROW LEVEL SECURITY;

--
-- Name: malvo_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.malvo_items ENABLE ROW LEVEL SECURITY;

--
-- Name: malvo_raw_records; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.malvo_raw_records ENABLE ROW LEVEL SECURITY;

--
-- Name: malvo_transactions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.malvo_transactions ENABLE ROW LEVEL SECURITY;

--
-- Name: malvo_webhook_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.malvo_webhook_events ENABLE ROW LEVEL SECURITY;

--
-- Name: property_manual_items manual owner all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "manual owner all" ON public.property_manual_items TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = property_manual_items.property_id) AND (p.owner_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = property_manual_items.property_id) AND (p.owner_id = auth.uid())))));


--
-- Name: city_reference_group_members members: authorized owner can add; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "members: authorized owner can add" ON public.city_reference_group_members FOR INSERT TO authenticated WITH CHECK (((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = city_reference_group_members.property_id) AND (p.owner_id = auth.uid())))) AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR (EXISTS ( SELECT 1
   FROM public.city_reference_groups g
  WHERE ((g.id = city_reference_group_members.group_id) AND (g.created_by = auth.uid())))) OR public.user_is_group_member(auth.uid(), group_id))));


--
-- Name: city_reference_group_members members: group members can remove; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "members: group members can remove" ON public.city_reference_group_members FOR DELETE TO authenticated USING ((public.user_is_group_member(auth.uid(), group_id) OR (EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = city_reference_group_members.property_id) AND (p.owner_id = auth.uid())))) OR public.has_role(auth.uid(), 'admin'::public.app_role)));


--
-- Name: city_reference_group_members members: visible to group members; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "members: visible to group members" ON public.city_reference_group_members FOR SELECT TO authenticated USING ((public.user_is_group_member(auth.uid(), group_id) OR public.has_role(auth.uid(), 'admin'::public.app_role)));


--
-- Name: guest_ai_incidents ocorrências: membros do imóvel leem; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "ocorrências: membros do imóvel leem" ON public.guest_ai_incidents FOR SELECT TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: guest_ai_ops_actions ops: membros do imóvel leem a auditoria; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "ops: membros do imóvel leem a auditoria" ON public.guest_ai_ops_actions FOR SELECT TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: ops_push_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ops_push_log ENABLE ROW LEVEL SECURITY;

--
-- Name: owner_ledger_entries; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.owner_ledger_entries ENABLE ROW LEVEL SECURITY;

--
-- Name: owner_loose_documents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.owner_loose_documents ENABLE ROW LEVEL SECURITY;

--
-- Name: permission_assignments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.permission_assignments ENABLE ROW LEVEL SECURITY;

--
-- Name: permission_audit; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.permission_audit ENABLE ROW LEVEL SECURITY;

--
-- Name: permission_migration_status; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.permission_migration_status ENABLE ROW LEVEL SECURITY;

--
-- Name: permission_node_slug_history; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.permission_node_slug_history ENABLE ROW LEVEL SECURITY;

--
-- Name: permission_nodes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.permission_nodes ENABLE ROW LEVEL SECURITY;

--
-- Name: permission_sync_runs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.permission_sync_runs ENABLE ROW LEVEL SECURITY;

--
-- Name: poi_categories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.poi_categories ENABLE ROW LEVEL SECURITY;

--
-- Name: poi_engagement_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.poi_engagement_events ENABLE ROW LEVEL SECURITY;

--
-- Name: poi_tags; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.poi_tags ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles profiles insert own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "profiles insert own" ON public.profiles FOR INSERT TO authenticated WITH CHECK ((id = auth.uid()));


--
-- Name: profiles profiles select own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "profiles select own" ON public.profiles FOR SELECT TO authenticated USING ((id = auth.uid()));


--
-- Name: profiles profiles update own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "profiles update own" ON public.profiles FOR UPDATE TO authenticated USING ((id = auth.uid())) WITH CHECK ((id = auth.uid()));


--
-- Name: properties; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;

--
-- Name: properties properties member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "properties member read" ON public.properties FOR SELECT TO authenticated USING (public.member_can_see_property(auth.uid(), owner_id, id));


--
-- Name: properties properties owner all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "properties owner all" ON public.properties TO authenticated USING ((owner_id = auth.uid())) WITH CHECK ((owner_id = auth.uid()));


--
-- Name: property_assignments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.property_assignments ENABLE ROW LEVEL SECURITY;

--
-- Name: property_chat_conversations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.property_chat_conversations ENABLE ROW LEVEL SECURITY;

--
-- Name: property_chat_messages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.property_chat_messages ENABLE ROW LEVEL SECURITY;

--
-- Name: property_checkout_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.property_checkout_items ENABLE ROW LEVEL SECURITY;

--
-- Name: property_daily_tips; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.property_daily_tips ENABLE ROW LEVEL SECURITY;

--
-- Name: property_details; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.property_details ENABLE ROW LEVEL SECURITY;

--
-- Name: property_emergency_contacts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.property_emergency_contacts ENABLE ROW LEVEL SECURITY;

--
-- Name: property_faqs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.property_faqs ENABLE ROW LEVEL SECURITY;

--
-- Name: property_listing_raw_data; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.property_listing_raw_data ENABLE ROW LEVEL SECURITY;

--
-- Name: property_manual_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.property_manual_items ENABLE ROW LEVEL SECURITY;

--
-- Name: property_owners; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.property_owners ENABLE ROW LEVEL SECURITY;

--
-- Name: property_playbook_entries; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.property_playbook_entries ENABLE ROW LEVEL SECURITY;

--
-- Name: property_playbook_entries property_playbook_entries_access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY property_playbook_entries_access ON public.property_playbook_entries USING (public.user_can_access_property(auth.uid(), property_id)) WITH CHECK (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: property_providers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.property_providers ENABLE ROW LEVEL SECURITY;

--
-- Name: property_rec_exclusions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.property_rec_exclusions ENABLE ROW LEVEL SECURITY;

--
-- Name: property_recommendations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.property_recommendations ENABLE ROW LEVEL SECURITY;

--
-- Name: property_reservations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.property_reservations ENABLE ROW LEVEL SECURITY;

--
-- Name: property_reservations property_reservations member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "property_reservations member read" ON public.property_reservations FOR SELECT TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: property_slug_history; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.property_slug_history ENABLE ROW LEVEL SECURITY;

--
-- Name: property_types; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.property_types ENABLE ROW LEVEL SECURITY;

--
-- Name: propriedades; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.propriedades ENABLE ROW LEVEL SECURITY;

--
-- Name: provider_categories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.provider_categories ENABLE ROW LEVEL SECURITY;

--
-- Name: public_rate_hits; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.public_rate_hits ENABLE ROW LEVEL SECURITY;

--
-- Name: push_subscriptions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

--
-- Name: property_recommendations rec owner all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "rec owner all" ON public.property_recommendations TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = property_recommendations.property_id) AND (p.owner_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.properties p
  WHERE ((p.id = property_recommendations.property_id) AND (p.owner_id = auth.uid())))));


--
-- Name: recs_category_repair_20260924; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.recs_category_repair_20260924 ENABLE ROW LEVEL SECURITY;

--
-- Name: recs_dedupe_backup_20260924; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.recs_dedupe_backup_20260924 ENABLE ROW LEVEL SECURITY;

--
-- Name: recs_orphan_cleanup_20260924; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.recs_orphan_cleanup_20260924 ENABLE ROW LEVEL SECURITY;

--
-- Name: recs_radius_cleanup_20260924; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.recs_radius_cleanup_20260924 ENABLE ROW LEVEL SECURITY;

--
-- Name: reservas; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.reservas ENABLE ROW LEVEL SECURITY;

--
-- Name: reservation_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.reservation_events ENABLE ROW LEVEL SECURITY;

--
-- Name: reservation_events reservation_events_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY reservation_events_select ON public.reservation_events FOR SELECT TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: reservation_group_votes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.reservation_group_votes ENABLE ROW LEVEL SECURITY;

--
-- Name: reservation_records; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.reservation_records ENABLE ROW LEVEL SECURITY;

--
-- Name: reservation_records_trash; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.reservation_records_trash ENABLE ROW LEVEL SECURITY;

--
-- Name: channex_schema_registry saas admins read schema registry; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "saas admins read schema registry" ON public.channex_schema_registry FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.user_roles r
  WHERE ((r.user_id = auth.uid()) AND (r.role = 'admin'::public.app_role)))));


--
-- Name: service_providers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.service_providers ENABLE ROW LEVEL SECURITY;

--
-- Name: account_card_checks service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.account_card_checks TO service_role USING (true) WITH CHECK (true);


--
-- Name: ai_cost_ledger service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.ai_cost_ledger TO service_role USING (true) WITH CHECK (true);


--
-- Name: ai_price_versions service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.ai_price_versions TO service_role USING (true) WITH CHECK (true);


--
-- Name: ai_usage_events service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.ai_usage_events TO service_role USING (true) WITH CHECK (true);


--
-- Name: airbnb_accounts service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.airbnb_accounts TO service_role USING (true) WITH CHECK (true);


--
-- Name: airbnb_sender_credentials service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.airbnb_sender_credentials TO service_role USING (true) WITH CHECK (true);


--
-- Name: billing_sync_queue service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.billing_sync_queue TO service_role USING (true) WITH CHECK (true);


--
-- Name: channex_pricing_keys service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.channex_pricing_keys TO service_role USING (true) WITH CHECK (true);


--
-- Name: channex_unit_locks service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.channex_unit_locks TO service_role USING (true) WITH CHECK (true);


--
-- Name: fiscal_attempt_evidence service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.fiscal_attempt_evidence TO service_role USING (true) WITH CHECK (true);


--
-- Name: fiscal_audit service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.fiscal_audit TO service_role USING (true) WITH CHECK (true);


--
-- Name: fiscal_authorization_consumptions service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.fiscal_authorization_consumptions TO service_role USING (true) WITH CHECK (true);


--
-- Name: fiscal_companies service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.fiscal_companies TO service_role USING (true) WITH CHECK (true);


--
-- Name: fiscal_document_files service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.fiscal_document_files TO service_role USING (true) WITH CHECK (true);


--
-- Name: fiscal_documents service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.fiscal_documents TO service_role USING (true) WITH CHECK (true);


--
-- Name: fiscal_operation_attempts service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.fiscal_operation_attempts TO service_role USING (true) WITH CHECK (true);


--
-- Name: fiscal_operation_authorizations service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.fiscal_operation_authorizations TO service_role USING (true) WITH CHECK (true);


--
-- Name: fiscal_operations service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.fiscal_operations TO service_role USING (true) WITH CHECK (true);


--
-- Name: fiscal_provider_connections service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.fiscal_provider_connections TO service_role USING (true) WITH CHECK (true);


--
-- Name: fiscal_services service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.fiscal_services TO service_role USING (true) WITH CHECK (true);


--
-- Name: fiscal_tenant_enablement service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.fiscal_tenant_enablement TO service_role USING (true) WITH CHECK (true);


--
-- Name: fiscal_webhook_events service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.fiscal_webhook_events TO service_role USING (true) WITH CHECK (true);


--
-- Name: full_connect_conductors service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.full_connect_conductors TO service_role USING (true) WITH CHECK (true);


--
-- Name: guest_ai_generation_traces service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.guest_ai_generation_traces TO service_role USING (true) WITH CHECK (true);


--
-- Name: guest_ai_guest_identities service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.guest_ai_guest_identities TO service_role USING (true) WITH CHECK (true);


--
-- Name: guest_ai_guest_profiles service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.guest_ai_guest_profiles TO service_role USING (true) WITH CHECK (true);


--
-- Name: guest_ai_listing_ai_periods service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.guest_ai_listing_ai_periods TO service_role USING (true) WITH CHECK (true);


--
-- Name: guest_ai_stay_memory_attempts service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.guest_ai_stay_memory_attempts TO service_role USING (true) WITH CHECK (true);


--
-- Name: guest_ai_stay_memory_runs service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.guest_ai_stay_memory_runs TO service_role USING (true) WITH CHECK (true);


--
-- Name: malvo_webhook_events service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.malvo_webhook_events TO service_role USING (true) WITH CHECK (true);


--
-- Name: public_rate_hits service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.public_rate_hits TO service_role USING (true) WITH CHECK (true);


--
-- Name: reservation_records_trash service_role_manage_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY service_role_manage_all ON public.reservation_records_trash TO service_role USING (true) WITH CHECK (true);


--
-- Name: service_situations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.service_situations ENABLE ROW LEVEL SECURITY;

--
-- Name: sigma_city_faqs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.sigma_city_faqs ENABLE ROW LEVEL SECURITY;

--
-- Name: sigma_city_marketplace; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.sigma_city_marketplace ENABLE ROW LEVEL SECURITY;

--
-- Name: sigma_city_packs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.sigma_city_packs ENABLE ROW LEVEL SECURITY;

--
-- Name: sigma_city_recommendations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.sigma_city_recommendations ENABLE ROW LEVEL SECURITY;

--
-- Name: sigma_city_faqs sigma_faqs_admin_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY sigma_faqs_admin_write ON public.sigma_city_faqs TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: sigma_city_faqs sigma_faqs_public_read_published; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY sigma_faqs_public_read_published ON public.sigma_city_faqs FOR SELECT TO anon, authenticated USING ((EXISTS ( SELECT 1
   FROM public.sigma_city_packs p
  WHERE ((p.city_key = sigma_city_faqs.city_key) AND (p.is_published = true)))));


--
-- Name: sigma_city_marketplace sigma_mkt_admin_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY sigma_mkt_admin_write ON public.sigma_city_marketplace TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: sigma_city_marketplace sigma_mkt_public_read_published; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY sigma_mkt_public_read_published ON public.sigma_city_marketplace FOR SELECT TO anon, authenticated USING ((EXISTS ( SELECT 1
   FROM public.sigma_city_packs p
  WHERE ((p.city_key = sigma_city_marketplace.city_key) AND (p.is_published = true)))));


--
-- Name: sigma_city_packs sigma_packs_admin_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY sigma_packs_admin_write ON public.sigma_city_packs TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: sigma_city_packs sigma_packs_public_read_published; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY sigma_packs_public_read_published ON public.sigma_city_packs FOR SELECT TO anon, authenticated USING ((is_published = true));


--
-- Name: sigma_city_recommendations sigma_recs_admin_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY sigma_recs_admin_write ON public.sigma_city_recommendations TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: sigma_city_recommendations sigma_recs_public_read_published; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY sigma_recs_public_read_published ON public.sigma_city_recommendations FOR SELECT TO anon, authenticated USING ((EXISTS ( SELECT 1
   FROM public.sigma_city_packs p
  WHERE ((p.city_key = sigma_city_recommendations.city_key) AND (p.is_published = true)))));


--
-- Name: guest_ai_regional_situations situações regionais: equipe da conta lê; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "situações regionais: equipe da conta lê" ON public.guest_ai_regional_situations FOR SELECT USING (((owner_id = auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role) OR public.is_account_member(auth.uid(), owner_id)));


--
-- Name: stakeholder_activities; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.stakeholder_activities ENABLE ROW LEVEL SECURITY;

--
-- Name: stakeholder_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.stakeholder_events ENABLE ROW LEVEL SECURITY;

--
-- Name: stakeholder_link_aliases; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.stakeholder_link_aliases ENABLE ROW LEVEL SECURITY;

--
-- Name: subscriptions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_system_docs system docs read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "system docs read" ON public.ai_system_docs FOR SELECT TO authenticated USING (public.can_read_system_doc(audience));


--
-- Name: task_completions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.task_completions ENABLE ROW LEVEL SECURITY;

--
-- Name: task_completions task_completions_delete_access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY task_completions_delete_access ON public.task_completions FOR DELETE TO authenticated USING (public.task_completion_visible(auth.uid(), task_id, log_id, reservation_id));


--
-- Name: task_completions task_completions_insert_access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY task_completions_insert_access ON public.task_completions FOR INSERT TO authenticated WITH CHECK (public.task_completion_visible(auth.uid(), task_id, log_id, reservation_id));


--
-- Name: task_completions task_completions_select_access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY task_completions_select_access ON public.task_completions FOR SELECT TO authenticated USING (public.task_completion_visible(auth.uid(), task_id, log_id, reservation_id));


--
-- Name: task_recurrences; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.task_recurrences ENABLE ROW LEVEL SECURITY;

--
-- Name: task_recurrences task_recurrences_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY task_recurrences_delete ON public.task_recurrences FOR DELETE TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: task_recurrences task_recurrences_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY task_recurrences_insert ON public.task_recurrences FOR INSERT TO authenticated WITH CHECK (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: task_recurrences task_recurrences_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY task_recurrences_select ON public.task_recurrences FOR SELECT TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: task_recurrences task_recurrences_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY task_recurrences_update ON public.task_recurrences FOR UPDATE TO authenticated USING (public.user_can_access_property(auth.uid(), property_id)) WITH CHECK (public.user_can_access_property(auth.uid(), property_id));


--
-- Name: tasks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

--
-- Name: tasks tasks_delete_access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tasks_delete_access ON public.tasks FOR DELETE TO authenticated USING (public.task_link_visible(auth.uid(), property_id, owner_contact_id, log_id, reservation_id));


--
-- Name: tasks tasks_insert_access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tasks_insert_access ON public.tasks FOR INSERT TO authenticated WITH CHECK (public.task_link_visible(auth.uid(), property_id, owner_contact_id, log_id, reservation_id));


--
-- Name: tasks tasks_select_access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tasks_select_access ON public.tasks FOR SELECT TO authenticated USING (public.task_link_visible(auth.uid(), property_id, owner_contact_id, log_id, reservation_id));


--
-- Name: tasks tasks_update_access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tasks_update_access ON public.tasks FOR UPDATE TO authenticated USING (public.task_link_visible(auth.uid(), property_id, owner_contact_id, log_id, reservation_id)) WITH CHECK (public.task_link_visible(auth.uid(), property_id, owner_contact_id, log_id, reservation_id));


--
-- Name: user_roles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

--
-- Name: user_roles user_roles select own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "user_roles select own" ON public.user_roles FOR SELECT TO authenticated USING ((user_id = auth.uid()));


--
-- Name: whatsapp_templates; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.whatsapp_templates ENABLE ROW LEVEL SECURITY;

--
-- Name: channex_writeback_log writeback_log_owner_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY writeback_log_owner_select ON public.channex_writeback_log FOR SELECT USING ((owner_id = auth.uid()));


--
-- Name: messages; Type: ROW SECURITY; Schema: realtime; Owner: -
--

ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

--
-- Name: messages presence: authorized users can read topic; Type: POLICY; Schema: realtime; Owner: -
--

CREATE POLICY "presence: authorized users can read topic" ON realtime.messages FOR SELECT TO authenticated USING (public.can_join_presence_topic(( SELECT realtime.topic() AS topic)));


--
-- Name: messages presence: authorized users can write topic; Type: POLICY; Schema: realtime; Owner: -
--

CREATE POLICY "presence: authorized users can write topic" ON realtime.messages FOR INSERT TO authenticated WITH CHECK (public.can_join_presence_topic(( SELECT realtime.topic() AS topic)));


--
-- Name: objects Authenticated delete own property-images; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "Authenticated delete own property-images" ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'property-images'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));


--
-- Name: objects Authenticated read own property-images; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "Authenticated read own property-images" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'property-images'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));


--
-- Name: objects Authenticated update own property-images; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "Authenticated update own property-images" ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'property-images'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));


--
-- Name: objects Authenticated upload property-images in own folder; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "Authenticated upload property-images in own folder" ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'property-images'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));


--
-- Name: objects Staff can delete reservation record files; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "Staff can delete reservation record files" ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'reservation-records'::text) AND public.user_can_access_property(auth.uid(), ((regexp_split_to_array(name, '/'::text))[1])::uuid)));


--
-- Name: objects Staff can delete their chat attachments; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "Staff can delete their chat attachments" ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'chat-attachments'::text) AND public.user_can_access_property(auth.uid(), ((regexp_split_to_array(name, '/'::text))[1])::uuid)));


--
-- Name: objects Staff can read chat attachments; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "Staff can read chat attachments" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'chat-attachments'::text) AND public.user_can_access_property(auth.uid(), ((regexp_split_to_array(name, '/'::text))[1])::uuid)));


--
-- Name: objects Staff can read reservation record files; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "Staff can read reservation record files" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'reservation-records'::text) AND public.user_can_access_property(auth.uid(), ((regexp_split_to_array(name, '/'::text))[1])::uuid)));


--
-- Name: objects Staff can upload chat attachments; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "Staff can upload chat attachments" ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'chat-attachments'::text) AND public.user_can_access_property(auth.uid(), ((regexp_split_to_array(name, '/'::text))[1])::uuid)));


--
-- Name: objects Staff can upload reservation record files; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "Staff can upload reservation record files" ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'reservation-records'::text) AND public.user_can_access_property(auth.uid(), ((regexp_split_to_array(name, '/'::text))[1])::uuid)));


--
-- Name: objects assistant-exports owner insert; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "assistant-exports owner insert" ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'assistant-exports'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));


--
-- Name: objects assistant-exports owner select; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "assistant-exports owner select" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'assistant-exports'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));


--
-- Name: objects avatars owner delete; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "avatars owner delete" ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'avatars'::text) AND ((auth.uid())::text = (storage.foldername(name))[1])));


--
-- Name: objects avatars owner insert; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "avatars owner insert" ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'avatars'::text) AND ((auth.uid())::text = (storage.foldername(name))[1])));


--
-- Name: objects avatars owner select; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "avatars owner select" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'avatars'::text) AND ((auth.uid())::text = (storage.foldername(name))[1])));


--
-- Name: objects avatars owner update; Type: POLICY; Schema: storage; Owner: -
--

CREATE POLICY "avatars owner update" ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'avatars'::text) AND ((auth.uid())::text = (storage.foldername(name))[1]))) WITH CHECK (((bucket_id = 'avatars'::text) AND ((auth.uid())::text = (storage.foldername(name))[1])));


--
-- Name: objects; Type: ROW SECURITY; Schema: storage; Owner: -
--

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

--
-- Name: supabase_realtime; Type: PUBLICATION; Schema: -; Owner: -
--

CREATE PUBLICATION supabase_realtime WITH (publish = 'insert, update, delete, truncate');


--
-- Name: supabase_realtime account_member_invites; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.account_member_invites;


--
-- Name: supabase_realtime account_member_permissions; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.account_member_permissions;


--
-- Name: supabase_realtime account_members; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.account_members;


--
-- Name: supabase_realtime ai_alerts; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.ai_alerts;


--
-- Name: supabase_realtime airbnb_accounts; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.airbnb_accounts;


--
-- Name: supabase_realtime assistant_messages; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.assistant_messages;


--
-- Name: supabase_realtime assistant_threads; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.assistant_threads;


--
-- Name: supabase_realtime channex_twin_links; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.channex_twin_links;


--
-- Name: supabase_realtime chat_message_feedback; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.chat_message_feedback;


--
-- Name: supabase_realtime city_daily_news; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.city_daily_news;


--
-- Name: supabase_realtime city_reference_group_members; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.city_reference_group_members;


--
-- Name: supabase_realtime city_reference_groups; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.city_reference_groups;


--
-- Name: supabase_realtime city_references; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.city_references;


--
-- Name: supabase_realtime clicksign_documents; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.clicksign_documents;


--
-- Name: supabase_realtime full_connect_conductors; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.full_connect_conductors;


--
-- Name: supabase_realtime guest_ai_human_decisions; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.guest_ai_human_decisions;


--
-- Name: supabase_realtime guest_ai_ops_actions; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.guest_ai_ops_actions;


--
-- Name: supabase_realtime guest_ai_regional_situations; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.guest_ai_regional_situations;


--
-- Name: supabase_realtime guest_ai_turns; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.guest_ai_turns;


--
-- Name: supabase_realtime guest_arrival_status; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.guest_arrival_status;


--
-- Name: supabase_realtime guest_itineraries; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.guest_itineraries;


--
-- Name: supabase_realtime guide_access_logs; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.guide_access_logs (id, property_id, checkin_date, created_at, checkout_date);


--
-- Name: supabase_realtime guide_section_events; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.guide_section_events;


--
-- Name: supabase_realtime host_behavior; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.host_behavior;


--
-- Name: supabase_realtime host_faqs; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.host_faqs;


--
-- Name: supabase_realtime host_knowledge; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.host_knowledge;


--
-- Name: supabase_realtime owner_ledger_entries; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.owner_ledger_entries;


--
-- Name: supabase_realtime owner_loose_documents; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.owner_loose_documents;


--
-- Name: supabase_realtime permission_assignments; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.permission_assignments;


--
-- Name: supabase_realtime permission_nodes; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.permission_nodes;


--
-- Name: supabase_realtime poi_categories; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.poi_categories;


--
-- Name: supabase_realtime poi_tags; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.poi_tags;


--
-- Name: supabase_realtime profiles; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.profiles;


--
-- Name: supabase_realtime properties; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.properties;


--
-- Name: supabase_realtime property_assignments; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.property_assignments;


--
-- Name: supabase_realtime property_chat_conversations; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.property_chat_conversations;


--
-- Name: supabase_realtime property_chat_messages; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.property_chat_messages;


--
-- Name: supabase_realtime property_checkout_items; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.property_checkout_items;


--
-- Name: supabase_realtime property_daily_tips; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.property_daily_tips;


--
-- Name: supabase_realtime property_details; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.property_details;


--
-- Name: supabase_realtime property_emergency_contacts; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.property_emergency_contacts;


--
-- Name: supabase_realtime property_faqs; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.property_faqs;


--
-- Name: supabase_realtime property_listing_raw_data; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.property_listing_raw_data;


--
-- Name: supabase_realtime property_manual_items; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.property_manual_items;


--
-- Name: supabase_realtime property_owners; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.property_owners (id, account_owner_id, status, created_at, updated_at);


--
-- Name: supabase_realtime property_playbook_entries; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.property_playbook_entries;


--
-- Name: supabase_realtime property_providers; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.property_providers;


--
-- Name: supabase_realtime property_rec_exclusions; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.property_rec_exclusions;


--
-- Name: supabase_realtime property_recommendations; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.property_recommendations;


--
-- Name: supabase_realtime property_reservations; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.property_reservations;


--
-- Name: supabase_realtime property_types; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.property_types;


--
-- Name: supabase_realtime provider_categories; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.provider_categories;


--
-- Name: supabase_realtime reservation_records; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.reservation_records;


--
-- Name: supabase_realtime reservation_records_trash; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.reservation_records_trash;


--
-- Name: supabase_realtime service_providers; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.service_providers (id, account_owner_id, member_user_id, status, created_at, updated_at);


--
-- Name: supabase_realtime service_situations; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.service_situations;


--
-- Name: supabase_realtime sigma_city_faqs; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.sigma_city_faqs;


--
-- Name: supabase_realtime sigma_city_marketplace; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.sigma_city_marketplace;


--
-- Name: supabase_realtime sigma_city_packs; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.sigma_city_packs;


--
-- Name: supabase_realtime sigma_city_recommendations; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.sigma_city_recommendations;


--
-- Name: supabase_realtime stakeholder_activities; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.stakeholder_activities;


--
-- Name: supabase_realtime stakeholder_events; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.stakeholder_events;


--
-- Name: supabase_realtime stakeholder_link_aliases; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.stakeholder_link_aliases;


--
-- Name: supabase_realtime subscriptions; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.subscriptions;


--
-- Name: supabase_realtime task_completions; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.task_completions;


--
-- Name: supabase_realtime task_recurrences; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.task_recurrences;


--
-- Name: supabase_realtime tasks; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.tasks;


--
-- Name: supabase_realtime user_roles; Type: PUBLICATION TABLE; Schema: public; Owner: -
--

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.user_roles;


--
-- Name: SCHEMA extensions; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA extensions TO service_role;


--
-- Name: FUNCTION http_post(url text, body jsonb, params jsonb, headers jsonb, timeout_milliseconds integer); Type: ACL; Schema: extensions; Owner: -
--

REVOKE ALL ON FUNCTION extensions.http_post(url text, body jsonb, params jsonb, headers jsonb, timeout_milliseconds integer) FROM PUBLIC;


--
-- Name: FUNCTION _may_inspect_user(_user_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._may_inspect_user(_user_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public._may_inspect_user(_user_id uuid) TO service_role;


--
-- Name: FUNCTION accept_account_invite_on_signup(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.accept_account_invite_on_signup() FROM PUBLIC;


--
-- Name: FUNCTION accept_admin_invite_on_signup(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.accept_admin_invite_on_signup() FROM PUBLIC;


--
-- Name: FUNCTION accept_my_account_invite(_invite_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.accept_my_account_invite(_invite_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.accept_my_account_invite(_invite_id uuid) TO authenticated;


--
-- Name: FUNCTION account_member_role_of(_user_id uuid, _owner_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.account_member_role_of(_user_id uuid, _owner_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.account_member_role_of(_user_id uuid, _owner_id uuid) TO service_role;


--
-- Name: FUNCTION ai_cost_adjust(p jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ai_cost_adjust(p jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ai_cost_adjust(p jsonb) TO service_role;


--
-- Name: FUNCTION ai_cost_ledger_guard(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ai_cost_ledger_guard() FROM PUBLIC;


--
-- Name: FUNCTION ai_cost_open_attempt(p jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ai_cost_open_attempt(p jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ai_cost_open_attempt(p jsonb) TO service_role;


--
-- Name: FUNCTION ai_cost_origin_domain(p_origin text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ai_cost_origin_domain(p_origin text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ai_cost_origin_domain(p_origin text) TO service_role;


--
-- Name: FUNCTION ai_cost_rollup(p_level text, p_from timestamp with time zone, p_to timestamp with time zone, p_tenant_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ai_cost_rollup(p_level text, p_from timestamp with time zone, p_to timestamp with time zone, p_tenant_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ai_cost_rollup(p_level text, p_from timestamp with time zone, p_to timestamp with time zone, p_tenant_id uuid) TO service_role;


--
-- Name: FUNCTION ai_cost_settle_attempt(p jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ai_cost_settle_attempt(p jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ai_cost_settle_attempt(p jsonb) TO service_role;


--
-- Name: FUNCTION ai_price_rates_at(p_route text, p_model_id text, p_modality text, p_at timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ai_price_rates_at(p_route text, p_model_id text, p_modality text, p_at timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ai_price_rates_at(p_route text, p_model_id text, p_modality text, p_at timestamp with time zone) TO service_role;


--
-- Name: FUNCTION ai_price_versions_guard(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ai_price_versions_guard() FROM PUBLIC;


--
-- Name: FUNCTION assistant_budget_state(p_tenant uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.assistant_budget_state(p_tenant uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.assistant_budget_state(p_tenant uuid) TO service_role;


--
-- Name: FUNCTION can_access_stakeholder_data(_user_id uuid, _owner_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_access_stakeholder_data(_user_id uuid, _owner_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_access_stakeholder_data(_user_id uuid, _owner_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_access_stakeholder_data(_user_id uuid, _owner_id uuid) TO service_role;


--
-- Name: FUNCTION can_edit_task_finance(_tenant uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_edit_task_finance(_tenant uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_edit_task_finance(_tenant uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_edit_task_finance(_tenant uuid) TO service_role;


--
-- Name: FUNCTION can_join_presence_topic(_topic text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_join_presence_topic(_topic text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_join_presence_topic(_topic text) TO authenticated;


--
-- Name: FUNCTION can_manage_stay_authorizations(_user_id uuid, _property_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_manage_stay_authorizations(_user_id uuid, _property_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_manage_stay_authorizations(_user_id uuid, _property_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_manage_stay_authorizations(_user_id uuid, _property_id uuid) TO service_role;


--
-- Name: FUNCTION can_read_permission_catalog(_user_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_read_permission_catalog(_user_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_read_permission_catalog(_user_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_read_permission_catalog(_user_id uuid) TO service_role;


--
-- Name: FUNCTION can_read_system_doc(_audience text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_read_system_doc(_audience text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_read_system_doc(_audience text[]) TO authenticated;
GRANT ALL ON FUNCTION public.can_read_system_doc(_audience text[]) TO service_role;


--
-- Name: FUNCTION can_write_owner_finance(_account_owner_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_write_owner_finance(_account_owner_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_write_owner_finance(_account_owner_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_write_owner_finance(_account_owner_id uuid) TO service_role;


--
-- Name: FUNCTION claim_billing_sync(_limit integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.claim_billing_sync(_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.claim_billing_sync(_limit integer) TO service_role;


--
-- Name: FUNCTION current_verified_email(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.current_verified_email() FROM PUBLIC;
GRANT ALL ON FUNCTION public.current_verified_email() TO authenticated;


--
-- Name: FUNCTION decline_my_account_invite(_invite_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.decline_my_account_invite(_invite_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.decline_my_account_invite(_invite_id uuid) TO authenticated;


--
-- Name: FUNCTION dispatch_guest_ai_turn(p_turn jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.dispatch_guest_ai_turn(p_turn jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.dispatch_guest_ai_turn(p_turn jsonb) TO service_role;


--
-- Name: FUNCTION enforce_poi_engagement_rate_limit(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.enforce_poi_engagement_rate_limit() FROM PUBLIC;


--
-- Name: FUNCTION enforce_published_property_engagement(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.enforce_published_property_engagement() FROM PUBLIC;


--
-- Name: FUNCTION enqueue_billing_sync(_owner_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.enqueue_billing_sync(_owner_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.enqueue_billing_sync(_owner_id uuid) TO service_role;


--
-- Name: FUNCTION finish_billing_sync(_owner_id uuid, _requested_at timestamp with time zone, _error text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.finish_billing_sync(_owner_id uuid, _requested_at timestamp with time zone, _error text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.finish_billing_sync(_owner_id uuid, _requested_at timestamp with time zone, _error text) TO service_role;


--
-- Name: FUNCTION fiscal_attempt_mark_sent(p_attempt uuid, p_authorization uuid, p_permitted_session_users text[], p_dispatch_owner text, p_epsilon interval, p_trigger_origin text, p_trigger_request_id text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fiscal_attempt_mark_sent(p_attempt uuid, p_authorization uuid, p_permitted_session_users text[], p_dispatch_owner text, p_epsilon interval, p_trigger_origin text, p_trigger_request_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fiscal_attempt_mark_sent(p_attempt uuid, p_authorization uuid, p_permitted_session_users text[], p_dispatch_owner text, p_epsilon interval, p_trigger_origin text, p_trigger_request_id text) TO service_role;


--
-- Name: FUNCTION fiscal_attempt_mark_unknown(p_attempt uuid, p_reason text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fiscal_attempt_mark_unknown(p_attempt uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fiscal_attempt_mark_unknown(p_attempt uuid, p_reason text) TO service_role;


--
-- Name: FUNCTION fiscal_attempt_plan(p_operation uuid, p_adapter_version text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fiscal_attempt_plan(p_operation uuid, p_adapter_version text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fiscal_attempt_plan(p_operation uuid, p_adapter_version text) TO service_role;


--
-- Name: FUNCTION fiscal_attempt_record_payload(p_attempt uuid, p_body_hash text, p_body_redacted jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fiscal_attempt_record_payload(p_attempt uuid, p_body_hash text, p_body_redacted jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fiscal_attempt_record_payload(p_attempt uuid, p_body_hash text, p_body_redacted jsonb) TO service_role;


--
-- Name: FUNCTION fiscal_attempt_record_response(p_attempt uuid, p_response_class text, p_http_status integer, p_body_hash text, p_body_redacted jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fiscal_attempt_record_response(p_attempt uuid, p_response_class text, p_http_status integer, p_body_hash text, p_body_redacted jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fiscal_attempt_record_response(p_attempt uuid, p_response_class text, p_http_status integer, p_body_hash text, p_body_redacted jsonb) TO service_role;


--
-- Name: FUNCTION fiscal_attempt_sweep_unknown(p_threshold interval); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fiscal_attempt_sweep_unknown(p_threshold interval) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fiscal_attempt_sweep_unknown(p_threshold interval) TO service_role;


--
-- Name: FUNCTION fiscal_authorization_issue(p_operation uuid, p_authorized_by uuid, p_payload_hash text, p_config_version bigint, p_key_fingerprint text, p_signature text, p_ttl interval); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fiscal_authorization_issue(p_operation uuid, p_authorized_by uuid, p_payload_hash text, p_config_version bigint, p_key_fingerprint text, p_signature text, p_ttl interval) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fiscal_authorization_issue(p_operation uuid, p_authorized_by uuid, p_payload_hash text, p_config_version bigint, p_key_fingerprint text, p_signature text, p_ttl interval) TO service_role;


--
-- Name: FUNCTION fiscal_document_apply_query(p_operation uuid, p_result text, p_provider_status text, p_protocol text, p_access_key text, p_body_hash text, p_body_redacted jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fiscal_document_apply_query(p_operation uuid, p_result text, p_provider_status text, p_protocol text, p_access_key text, p_body_hash text, p_body_redacted jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fiscal_document_apply_query(p_operation uuid, p_result text, p_provider_status text, p_protocol text, p_access_key text, p_body_hash text, p_body_redacted jsonb) TO service_role;


--
-- Name: FUNCTION fiscal_file_guard(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fiscal_file_guard() FROM PUBLIC;


--
-- Name: FUNCTION fiscal_operation_confirm_absence(p_operation uuid, p_min_queries integer, p_min_span interval); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fiscal_operation_confirm_absence(p_operation uuid, p_min_queries integer, p_min_span interval) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fiscal_operation_confirm_absence(p_operation uuid, p_min_queries integer, p_min_span interval) TO service_role;


--
-- Name: FUNCTION fiscal_operation_create(p_owner uuid, p_company uuid, p_document uuid, p_kind text, p_payload jsonb, p_created_by uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fiscal_operation_create(p_owner uuid, p_company uuid, p_document uuid, p_kind text, p_payload jsonb, p_created_by uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fiscal_operation_create(p_owner uuid, p_company uuid, p_document uuid, p_kind text, p_payload jsonb, p_created_by uuid) TO service_role;


--
-- Name: FUNCTION fiscal_reconcile_candidates(p_stale interval, p_limit integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fiscal_reconcile_candidates(p_stale interval, p_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fiscal_reconcile_candidates(p_stale interval, p_limit integer) TO service_role;


--
-- Name: TABLE fiscal_webhook_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.fiscal_webhook_events TO service_role;


--
-- Name: FUNCTION fiscal_webhook_claim(p_limit integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fiscal_webhook_claim(p_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fiscal_webhook_claim(p_limit integer) TO service_role;


--
-- Name: FUNCTION fiscal_webhook_finish(p_event uuid, p_status text, p_error text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fiscal_webhook_finish(p_event uuid, p_status text, p_error text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fiscal_webhook_finish(p_event uuid, p_status text, p_error text) TO service_role;


--
-- Name: FUNCTION fiscal_webhook_ingest(p_connection uuid, p_dedupe_key text, p_body_hash text, p_body jsonb, p_ref text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fiscal_webhook_ingest(p_connection uuid, p_dedupe_key text, p_body_hash text, p_body jsonb, p_ref text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fiscal_webhook_ingest(p_connection uuid, p_dedupe_key text, p_body_hash text, p_body jsonb, p_ref text) TO service_role;


--
-- Name: FUNCTION guard_city_reference_group_creator(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guard_city_reference_group_creator() FROM PUBLIC;


--
-- Name: FUNCTION guard_cleaning_price_change(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guard_cleaning_price_change() FROM PUBLIC;


--
-- Name: FUNCTION guest_ai_budget_state(p_tenant_id uuid, p_property_id uuid, p_daily_cost_limit_usd numeric, p_reserve numeric); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_budget_state(p_tenant_id uuid, p_property_id uuid, p_daily_cost_limit_usd numeric, p_reserve numeric) FROM PUBLIC;


--
-- Name: FUNCTION guest_ai_claim_stay_memory(p_reservation_id uuid, p_lease_seconds integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_claim_stay_memory(p_reservation_id uuid, p_lease_seconds integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_claim_stay_memory(p_reservation_id uuid, p_lease_seconds integer) TO service_role;


--
-- Name: FUNCTION guest_ai_claim_turn(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_surface text, p_daily_cost_limit_usd numeric, p_turn_cost_ceiling_usd numeric); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_claim_turn(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_surface text, p_daily_cost_limit_usd numeric, p_turn_cost_ceiling_usd numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_claim_turn(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_surface text, p_daily_cost_limit_usd numeric, p_turn_cost_ceiling_usd numeric) TO service_role;


--
-- Name: FUNCTION guest_ai_decision_claim(p_decision_id uuid, p_actor uuid, p_option_id text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_decision_claim(p_decision_id uuid, p_actor uuid, p_option_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_decision_claim(p_decision_id uuid, p_actor uuid, p_option_id text) TO service_role;


--
-- Name: FUNCTION guest_ai_decision_consolidate(p_decision_id uuid, p_user uuid, p_choice text, p_scope text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_decision_consolidate(p_decision_id uuid, p_user uuid, p_choice text, p_scope text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_decision_consolidate(p_decision_id uuid, p_user uuid, p_choice text, p_scope text) TO service_role;


--
-- Name: FUNCTION guest_ai_decision_consolidation_release(p_decision_id uuid, p_user uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_decision_consolidation_release(p_decision_id uuid, p_user uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_decision_consolidation_release(p_decision_id uuid, p_user uuid) TO service_role;


--
-- Name: FUNCTION guest_ai_decision_expire(p_decision_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_decision_expire(p_decision_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_decision_expire(p_decision_id uuid) TO service_role;


--
-- Name: FUNCTION guest_ai_decision_mark_reply(p_decision_id uuid, p_status text, p_message_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_decision_mark_reply(p_decision_id uuid, p_status text, p_message_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_decision_mark_reply(p_decision_id uuid, p_status text, p_message_id uuid) TO service_role;


--
-- Name: FUNCTION guest_ai_decision_open(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_kind text, p_question_text text, p_options jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_decision_open(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_kind text, p_question_text text, p_options jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_decision_open(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_kind text, p_question_text text, p_options jsonb) TO service_role;


--
-- Name: FUNCTION guest_ai_finish_stay_memory(p_reservation_id uuid, p_token uuid, p_status text, p_reason text, p_call_sent boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_finish_stay_memory(p_reservation_id uuid, p_token uuid, p_status text, p_reason text, p_call_sent boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_finish_stay_memory(p_reservation_id uuid, p_token uuid, p_status text, p_reason text, p_call_sent boolean) TO service_role;


--
-- Name: FUNCTION guest_ai_guest_name_compatible(a text, b text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_guest_name_compatible(a text, b text) FROM PUBLIC;


--
-- Name: FUNCTION guest_ai_link_guest_identity(p_tenant_id uuid, p_canonical_id uuid, p_kind text, p_value text, p_guest_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_link_guest_identity(p_tenant_id uuid, p_canonical_id uuid, p_kind text, p_value text, p_guest_name text) FROM PUBLIC;


--
-- Name: FUNCTION guest_ai_listing_ai_periods_track(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_listing_ai_periods_track() FROM PUBLIC;


--
-- Name: FUNCTION guest_ai_normalize_phone(p_phone text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_normalize_phone(p_phone text) FROM PUBLIC;


--
-- Name: FUNCTION guest_ai_ops_claim(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_reservation_id uuid, p_suggestion_id uuid, p_action text, p_evidence_message_id uuid, p_proposed_date date, p_proposed_time text, p_madrugada boolean, p_card_before jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_ops_claim(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_reservation_id uuid, p_suggestion_id uuid, p_action text, p_evidence_message_id uuid, p_proposed_date date, p_proposed_time text, p_madrugada boolean, p_card_before jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_ops_claim(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_reservation_id uuid, p_suggestion_id uuid, p_action text, p_evidence_message_id uuid, p_proposed_date date, p_proposed_time text, p_madrugada boolean, p_card_before jsonb) TO service_role;


--
-- Name: FUNCTION guest_ai_ops_finish(p_id uuid, p_outcome text, p_code text, p_card_after jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_ops_finish(p_id uuid, p_outcome text, p_code text, p_card_after jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_ops_finish(p_id uuid, p_outcome text, p_code text, p_card_after jsonb) TO service_role;


--
-- Name: FUNCTION guest_ai_ops_record(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_reservation_id uuid, p_suggestion_id uuid, p_action text, p_mode text, p_outcome text, p_code text, p_evidence_message_id uuid, p_proposed_date date, p_proposed_time text, p_madrugada boolean, p_card_before jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_ops_record(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_reservation_id uuid, p_suggestion_id uuid, p_action text, p_mode text, p_outcome text, p_code text, p_evidence_message_id uuid, p_proposed_date date, p_proposed_time text, p_madrugada boolean, p_card_before jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_ops_record(p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_reservation_id uuid, p_suggestion_id uuid, p_action text, p_mode text, p_outcome text, p_code text, p_evidence_message_id uuid, p_proposed_date date, p_proposed_time text, p_madrugada boolean, p_card_before jsonb) TO service_role;


--
-- Name: FUNCTION guest_ai_pending_stay_memories(p_limit integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_pending_stay_memories(p_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_pending_stay_memories(p_limit integer) TO service_role;


--
-- Name: FUNCTION guest_ai_property_ai_on(p_property_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_property_ai_on(p_property_id uuid) FROM PUBLIC;


--
-- Name: FUNCTION guest_ai_purge_turns(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_purge_turns() FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_purge_turns() TO service_role;


--
-- Name: FUNCTION guest_ai_record_stay_summary(p_reservation_id uuid, p_token uuid, p_summary jsonb, p_behavioral_notes jsonb, p_internal_assessment jsonb, p_call_sent boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_record_stay_summary(p_reservation_id uuid, p_token uuid, p_summary jsonb, p_behavioral_notes jsonb, p_internal_assessment jsonb, p_call_sent boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_record_stay_summary(p_reservation_id uuid, p_token uuid, p_summary jsonb, p_behavioral_notes jsonb, p_internal_assessment jsonb, p_call_sent boolean) TO service_role;


--
-- Name: FUNCTION guest_ai_record_trace(p_trace jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_record_trace(p_trace jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_record_trace(p_trace jsonb) TO service_role;


--
-- Name: FUNCTION guest_ai_regional_record_use(p_ids uuid[], p_conversation_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_regional_record_use(p_ids uuid[], p_conversation_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_regional_record_use(p_ids uuid[], p_conversation_id uuid) TO service_role;


--
-- Name: FUNCTION guest_ai_release_unsent_turn(p_conversation_id uuid, p_trigger_message_id uuid, p_before timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_release_unsent_turn(p_conversation_id uuid, p_trigger_message_id uuid, p_before timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_release_unsent_turn(p_conversation_id uuid, p_trigger_message_id uuid, p_before timestamp with time zone) TO service_role;


--
-- Name: FUNCTION guest_ai_resolve_guest_profile(p_tenant_id uuid, p_ota_account_id text, p_phones text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_resolve_guest_profile(p_tenant_id uuid, p_ota_account_id text, p_phones text[]) FROM PUBLIC;


--
-- Name: FUNCTION guest_ai_stay_memory_backlog(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_stay_memory_backlog() FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_stay_memory_backlog() TO service_role;


--
-- Name: FUNCTION guest_ai_stay_memory_bind_titular(p_reservation_id uuid, p_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_stay_memory_bind_titular(p_reservation_id uuid, p_token uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_stay_memory_bind_titular(p_reservation_id uuid, p_token uuid) TO service_role;


--
-- Name: FUNCTION guest_ai_stay_memory_profile(p_reservation_id uuid, p_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_stay_memory_profile(p_reservation_id uuid, p_token uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_stay_memory_profile(p_reservation_id uuid, p_token uuid) TO service_role;


--
-- Name: FUNCTION guest_ai_stay_memory_scope(p_reservation_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_stay_memory_scope(p_reservation_id uuid) FROM PUBLIC;


--
-- Name: FUNCTION guest_ai_stay_memory_titular(p_reservation_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_stay_memory_titular(p_reservation_id uuid) FROM PUBLIC;


--
-- Name: FUNCTION guest_ai_stay_memory_titular_matches(p_reservation_id uuid, p_tenant_id uuid, p_canonical_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_stay_memory_titular_matches(p_reservation_id uuid, p_tenant_id uuid, p_canonical_id uuid) FROM PUBLIC;


--
-- Name: FUNCTION guest_ai_store_turn(p_suggestion_id uuid, p_attempt integer, p_state text, p_text text, p_internal_question text, p_intents text[], p_strategy text, p_handoff_needed boolean, p_handoff_urgency text, p_outcome_kind text, p_outcome_code text, p_warnings text[], p_context_stay_phase text, p_context_reservation_linked boolean, p_context_history_messages integer, p_context_dossier_entries integer, p_context_credential_policy text, p_context_sender_identity text, p_context_human_in_command boolean, p_model_id text, p_input_tokens integer, p_output_tokens integer, p_cost_usd numeric, p_latency_ms integer, p_gateway_error text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_store_turn(p_suggestion_id uuid, p_attempt integer, p_state text, p_text text, p_internal_question text, p_intents text[], p_strategy text, p_handoff_needed boolean, p_handoff_urgency text, p_outcome_kind text, p_outcome_code text, p_warnings text[], p_context_stay_phase text, p_context_reservation_linked boolean, p_context_history_messages integer, p_context_dossier_entries integer, p_context_credential_policy text, p_context_sender_identity text, p_context_human_in_command boolean, p_model_id text, p_input_tokens integer, p_output_tokens integer, p_cost_usd numeric, p_latency_ms integer, p_gateway_error text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_store_turn(p_suggestion_id uuid, p_attempt integer, p_state text, p_text text, p_internal_question text, p_intents text[], p_strategy text, p_handoff_needed boolean, p_handoff_urgency text, p_outcome_kind text, p_outcome_code text, p_warnings text[], p_context_stay_phase text, p_context_reservation_linked boolean, p_context_history_messages integer, p_context_dossier_entries integer, p_context_credential_policy text, p_context_sender_identity text, p_context_human_in_command boolean, p_model_id text, p_input_tokens integer, p_output_tokens integer, p_cost_usd numeric, p_latency_ms integer, p_gateway_error text) TO service_role;


--
-- Name: FUNCTION guest_ai_try_jsonb(p text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_try_jsonb(p text) FROM PUBLIC;


--
-- Name: FUNCTION guest_ai_turn_state(p_suggestion_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_turn_state(p_suggestion_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.guest_ai_turn_state(p_suggestion_id uuid) TO service_role;


--
-- Name: TABLE guest_ai_turns; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.guest_ai_turns TO authenticated;
GRANT SELECT ON TABLE public.guest_ai_turns TO service_role;


--
-- Name: FUNCTION guest_ai_upsert_titular_profile(p_tenant_id uuid, p_ota_account_id text, p_phones text[], p_guest_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guest_ai_upsert_titular_profile(p_tenant_id uuid, p_ota_account_id text, p_phones text[], p_guest_name text) FROM PUBLIC;


--
-- Name: FUNCTION guide_live_ping(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.guide_live_ping() FROM PUBLIC;


--
-- Name: FUNCTION handle_new_user(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
GRANT ALL ON FUNCTION public.handle_new_user() TO service_role;


--
-- Name: FUNCTION has_active_subscription(user_uuid uuid, check_env text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_active_subscription(user_uuid uuid, check_env text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_active_subscription(user_uuid uuid, check_env text) TO service_role;


--
-- Name: FUNCTION has_member_permission(_user_id uuid, _owner_id uuid, _permission public.member_permission); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_member_permission(_user_id uuid, _owner_id uuid, _permission public.member_permission) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_member_permission(_user_id uuid, _owner_id uuid, _permission public.member_permission) TO authenticated;
GRANT ALL ON FUNCTION public.has_member_permission(_user_id uuid, _owner_id uuid, _permission public.member_permission) TO service_role;


--
-- Name: FUNCTION has_role(_user_id uuid, _role public.app_role); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_role(_user_id uuid, _role public.app_role) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_role(_user_id uuid, _role public.app_role) TO service_role;
GRANT ALL ON FUNCTION public.has_role(_user_id uuid, _role public.app_role) TO authenticated;


--
-- Name: FUNCTION internal_set_checkin_credentials_release(_arrival_status_id uuid, _actor uuid, _release boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.internal_set_checkin_credentials_release(_arrival_status_id uuid, _actor uuid, _release boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.internal_set_checkin_credentials_release(_arrival_status_id uuid, _actor uuid, _release boolean) TO service_role;


--
-- Name: FUNCTION internal_set_late_checkout(_arrival_status_id uuid, _actor uuid, _time text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.internal_set_late_checkout(_arrival_status_id uuid, _actor uuid, _time text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.internal_set_late_checkout(_arrival_status_id uuid, _actor uuid, _time text) TO service_role;


--
-- Name: FUNCTION is_account_member(_user_id uuid, _owner_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_account_member(_user_id uuid, _owner_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_account_member(_user_id uuid, _owner_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.is_account_member(_user_id uuid, _owner_id uuid) TO service_role;


--
-- Name: FUNCTION kick_billing_snapshot(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.kick_billing_snapshot() FROM PUBLIC;
GRANT ALL ON FUNCTION public.kick_billing_snapshot() TO service_role;


--
-- Name: FUNCTION kick_billing_sync(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.kick_billing_sync() FROM PUBLIC;


--
-- Name: FUNCTION kick_card_check(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.kick_card_check() FROM PUBLIC;


--
-- Name: FUNCTION log_stay_authorization_change(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.log_stay_authorization_change() FROM PUBLIC;


--
-- Name: FUNCTION log_table_change(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.log_table_change() FROM PUBLIC;


--
-- Name: FUNCTION match_ai_system_docs(query_embedding public.vector, match_count integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.match_ai_system_docs(query_embedding public.vector, match_count integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.match_ai_system_docs(query_embedding public.vector, match_count integer) TO service_role;
GRANT ALL ON FUNCTION public.match_ai_system_docs(query_embedding public.vector, match_count integer) TO authenticated;


--
-- Name: FUNCTION member_can_see_property(_user_id uuid, _owner_id uuid, _property_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.member_can_see_property(_user_id uuid, _owner_id uuid, _property_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.member_can_see_property(_user_id uuid, _owner_id uuid, _property_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.member_can_see_property(_user_id uuid, _owner_id uuid, _property_id uuid) TO service_role;


--
-- Name: FUNCTION member_sees_all_properties(_user_id uuid, _owner_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.member_sees_all_properties(_user_id uuid, _owner_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.member_sees_all_properties(_user_id uuid, _owner_id uuid) TO authenticated;


--
-- Name: FUNCTION merge_duplicate_stay(_keep uuid, _dup uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.merge_duplicate_stay(_keep uuid, _dup uuid) FROM PUBLIC;


--
-- Name: FUNCTION place_photo_known(_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.place_photo_known(_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.place_photo_known(_name text) TO service_role;


--
-- Name: FUNCTION property_is_published(_property_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.property_is_published(_property_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.property_is_published(_property_id uuid) TO service_role;


--
-- Name: FUNCTION property_playbook_entries_touch(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.property_playbook_entries_touch() FROM PUBLIC;


--
-- Name: FUNCTION public_rate_hit(p_key text, p_max integer, p_window_seconds integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.public_rate_hit(p_key text, p_max integer, p_window_seconds integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.public_rate_hit(p_key text, p_max integer, p_window_seconds integer) TO service_role;


--
-- Name: FUNCTION record_property_slug_change(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.record_property_slug_change() FROM PUBLIC;


--
-- Name: TABLE permission_assignments; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.permission_assignments TO authenticated;
GRANT ALL ON TABLE public.permission_assignments TO service_role;


--
-- Name: FUNCTION replace_permission_assignment(_tenant_id uuid, _user_id uuid, _permission_node_id uuid, _access_level public.permission_access_level, _scope_type public.permission_scope_type, _scope_id uuid, _created_by uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.replace_permission_assignment(_tenant_id uuid, _user_id uuid, _permission_node_id uuid, _access_level public.permission_access_level, _scope_type public.permission_scope_type, _scope_id uuid, _created_by uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.replace_permission_assignment(_tenant_id uuid, _user_id uuid, _permission_node_id uuid, _access_level public.permission_access_level, _scope_type public.permission_scope_type, _scope_id uuid, _created_by uuid) TO service_role;


--
-- Name: FUNCTION search_ai_system_docs_text(_query text, match_count integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.search_ai_system_docs_text(_query text, match_count integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.search_ai_system_docs_text(_query text, match_count integer) TO service_role;
GRANT ALL ON FUNCTION public.search_ai_system_docs_text(_query text, match_count integer) TO authenticated;


--
-- Name: FUNCTION set_permission_migration_updated_at(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_permission_migration_updated_at() FROM PUBLIC;


--
-- Name: FUNCTION sync_nearby_recommendations(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sync_nearby_recommendations() FROM PUBLIC;


--
-- Name: FUNCTION sync_stakeholder_member_scope(_owner_id uuid, _user_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sync_stakeholder_member_scope(_owner_id uuid, _user_id uuid) FROM PUBLIC;


--
-- Name: FUNCTION touch_updated_at(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.touch_updated_at() FROM PUBLIC;


--
-- Name: FUNCTION trg_billing_sync_listing(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.trg_billing_sync_listing() FROM PUBLIC;


--
-- Name: FUNCTION trg_billing_sync_property(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.trg_billing_sync_property() FROM PUBLIC;


--
-- Name: FUNCTION trg_billing_sync_twin(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.trg_billing_sync_twin() FROM PUBLIC;


--
-- Name: FUNCTION trg_stakeholder_scope_links(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.trg_stakeholder_scope_links() FROM PUBLIC;


--
-- Name: FUNCTION trg_stakeholder_scope_member(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.trg_stakeholder_scope_member() FROM PUBLIC;


--
-- Name: FUNCTION unify_ical_channex_stay(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.unify_ical_channex_stay() FROM PUBLIC;


--
-- Name: FUNCTION update_conversation_last_message(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.update_conversation_last_message() FROM PUBLIC;


--
-- Name: FUNCTION user_can_access_property(_user_id uuid, _property_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.user_can_access_property(_user_id uuid, _property_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.user_can_access_property(_user_id uuid, _property_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.user_can_access_property(_user_id uuid, _property_id uuid) TO service_role;


--
-- Name: FUNCTION user_is_group_member(_user_id uuid, _group_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.user_is_group_member(_user_id uuid, _group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.user_is_group_member(_user_id uuid, _group_id uuid) TO service_role;
GRANT ALL ON FUNCTION public.user_is_group_member(_user_id uuid, _group_id uuid) TO authenticated;


--
-- Name: FUNCTION user_owns_property_in_city(_user_id uuid, _city_key text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.user_owns_property_in_city(_user_id uuid, _city_key text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.user_owns_property_in_city(_user_id uuid, _city_key text) TO service_role;


--
-- Name: TABLE account_card_checks; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.account_card_checks TO service_role;


--
-- Name: TABLE account_companies; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.account_companies TO service_role;
GRANT SELECT ON TABLE public.account_companies TO authenticated;


--
-- Name: TABLE account_member_invites; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.account_member_invites TO authenticated;
GRANT ALL ON TABLE public.account_member_invites TO service_role;


--
-- Name: TABLE account_member_permissions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.account_member_permissions TO authenticated;
GRANT ALL ON TABLE public.account_member_permissions TO service_role;


--
-- Name: TABLE account_members; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.account_members TO authenticated;
GRANT ALL ON TABLE public.account_members TO service_role;


--
-- Name: TABLE admin_invites; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.admin_invites TO authenticated;
GRANT ALL ON TABLE public.admin_invites TO service_role;


--
-- Name: TABLE ai_alerts; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.ai_alerts TO authenticated;
GRANT ALL ON TABLE public.ai_alerts TO service_role;


--
-- Name: TABLE ai_cost_ledger; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ai_cost_ledger TO service_role;


--
-- Name: TABLE ai_cost_attempts; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.ai_cost_attempts TO service_role;


--
-- Name: TABLE ai_price_versions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ai_price_versions TO service_role;


--
-- Name: TABLE ai_system_docs; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.ai_system_docs TO authenticated;
GRANT ALL ON TABLE public.ai_system_docs TO service_role;


--
-- Name: TABLE ai_system_events; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.ai_system_events TO authenticated;
GRANT ALL ON TABLE public.ai_system_events TO service_role;


--
-- Name: TABLE ai_usage_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ai_usage_events TO service_role;


--
-- Name: TABLE airbnb_accounts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.airbnb_accounts TO service_role;


--
-- Name: TABLE airbnb_sender_credentials; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.airbnb_sender_credentials TO service_role;


--
-- Name: TABLE app_user_connections; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.app_user_connections TO service_role;


--
-- Name: TABLE assistant_budget_settings; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.assistant_budget_settings TO authenticated;
GRANT ALL ON TABLE public.assistant_budget_settings TO service_role;


--
-- Name: TABLE assistant_messages; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT ON TABLE public.assistant_messages TO authenticated;
GRANT ALL ON TABLE public.assistant_messages TO service_role;


--
-- Name: TABLE assistant_threads; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.assistant_threads TO authenticated;
GRANT ALL ON TABLE public.assistant_threads TO service_role;


--
-- Name: TABLE assistant_turn_costs; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.assistant_turn_costs TO authenticated;
GRANT SELECT,INSERT ON TABLE public.assistant_turn_costs TO service_role;


--
-- Name: TABLE audit_logs; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.audit_logs TO authenticated;
GRANT ALL ON TABLE public.audit_logs TO service_role;


--
-- Name: TABLE billing_period_snapshots; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.billing_period_snapshots TO service_role;
GRANT SELECT ON TABLE public.billing_period_snapshots TO authenticated;


--
-- Name: TABLE billing_sync_queue; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.billing_sync_queue TO service_role;


--
-- Name: TABLE billing_terms; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.billing_terms TO service_role;


--
-- Name: COLUMN billing_terms.owner_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(owner_id) ON TABLE public.billing_terms TO authenticated;


--
-- Name: COLUMN billing_terms.unit_cents; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(unit_cents) ON TABLE public.billing_terms TO authenticated;


--
-- Name: COLUMN billing_terms.min_units; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(min_units) ON TABLE public.billing_terms TO authenticated;


--
-- Name: COLUMN billing_terms.courtesy; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(courtesy) ON TABLE public.billing_terms TO authenticated;


--
-- Name: COLUMN billing_terms.billing_starts_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(billing_starts_at) ON TABLE public.billing_terms TO authenticated;


--
-- Name: COLUMN billing_terms.updated_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(updated_at) ON TABLE public.billing_terms TO authenticated;


--
-- Name: COLUMN billing_terms.created_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(created_at) ON TABLE public.billing_terms TO authenticated;


--
-- Name: TABLE channex_api_logs; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.channex_api_logs TO authenticated;
GRANT ALL ON TABLE public.channex_api_logs TO service_role;


--
-- Name: TABLE channex_ari_calendar; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.channex_ari_calendar TO authenticated;
GRANT ALL ON TABLE public.channex_ari_calendar TO service_role;


--
-- Name: TABLE channex_ari_outbox; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.channex_ari_outbox TO authenticated;
GRANT ALL ON TABLE public.channex_ari_outbox TO service_role;


--
-- Name: TABLE channex_booking_acks; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.channex_booking_acks TO authenticated;
GRANT ALL ON TABLE public.channex_booking_acks TO service_role;


--
-- Name: TABLE channex_calendar_import; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.channex_calendar_import TO service_role;
GRANT SELECT ON TABLE public.channex_calendar_import TO authenticated;


--
-- Name: TABLE channex_pricing_keys; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.channex_pricing_keys TO service_role;


--
-- Name: TABLE channex_raw_records; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.channex_raw_records TO authenticated;
GRANT ALL ON TABLE public.channex_raw_records TO service_role;


--
-- Name: TABLE channex_twin_links; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.channex_twin_links TO authenticated;
GRANT ALL ON TABLE public.channex_twin_links TO service_role;


--
-- Name: TABLE channex_unit_locks; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.channex_unit_locks TO service_role;


--
-- Name: TABLE channex_writeback_log; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.channex_writeback_log TO service_role;
GRANT SELECT ON TABLE public.channex_writeback_log TO authenticated;


--
-- Name: TABLE chat_message_feedback; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.chat_message_feedback TO authenticated;
GRANT ALL ON TABLE public.chat_message_feedback TO service_role;


--
-- Name: TABLE city_daily_news; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.city_daily_news TO authenticated;
GRANT ALL ON TABLE public.city_daily_news TO service_role;


--
-- Name: TABLE city_daily_pulse; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.city_daily_pulse TO authenticated;
GRANT ALL ON TABLE public.city_daily_pulse TO service_role;


--
-- Name: TABLE city_reference_group_members; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.city_reference_group_members TO authenticated;
GRANT ALL ON TABLE public.city_reference_group_members TO service_role;


--
-- Name: TABLE city_reference_groups; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.city_reference_groups TO authenticated;
GRANT ALL ON TABLE public.city_reference_groups TO service_role;


--
-- Name: TABLE city_reference_jobs; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.city_reference_jobs TO authenticated;
GRANT ALL ON TABLE public.city_reference_jobs TO service_role;


--
-- Name: TABLE city_references; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.city_references TO service_role;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.city_references TO authenticated;


--
-- Name: COLUMN city_references.id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(id) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.city_key; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(city_key) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.city_label; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(city_label) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.state; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(state) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.country; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(country) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.category; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(category) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.type; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(type) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.place_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(place_id) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.name; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(name) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.note; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(note) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.address; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(address) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.rating; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(rating) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.user_ratings_total; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(user_ratings_total) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.primary_type; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(primary_type) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.lat; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(lat) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.lng; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(lng) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.image_url; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(image_url) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.maps_url; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(maps_url) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.opening_hours; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(opening_hours) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.source; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(source) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.is_hidden; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(is_hidden) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.display_order; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(display_order) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.last_synced_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(last_synced_at) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.created_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(created_at) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.updated_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(updated_at) ON TABLE public.city_references TO anon;


--
-- Name: COLUMN city_references.group_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(group_id) ON TABLE public.city_references TO anon;


--
-- Name: TABLE clicksign_documents; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.clicksign_documents TO authenticated;
GRANT ALL ON TABLE public.clicksign_documents TO service_role;


--
-- Name: TABLE fila_webhooks_channex; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.fila_webhooks_channex TO authenticated;
GRANT ALL ON TABLE public.fila_webhooks_channex TO service_role;


--
-- Name: TABLE fiscal_attempt_evidence; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.fiscal_attempt_evidence TO service_role;


--
-- Name: TABLE fiscal_audit; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.fiscal_audit TO service_role;


--
-- Name: TABLE fiscal_authorization_consumptions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.fiscal_authorization_consumptions TO service_role;


--
-- Name: TABLE fiscal_companies; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.fiscal_companies TO service_role;


--
-- Name: TABLE fiscal_document_files; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.fiscal_document_files TO service_role;


--
-- Name: TABLE fiscal_documents; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.fiscal_documents TO service_role;


--
-- Name: TABLE fiscal_operation_attempts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.fiscal_operation_attempts TO service_role;


--
-- Name: TABLE fiscal_operation_authorizations; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.fiscal_operation_authorizations TO service_role;


--
-- Name: TABLE fiscal_operations; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.fiscal_operations TO service_role;


--
-- Name: TABLE fiscal_provider_connections; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.fiscal_provider_connections TO service_role;


--
-- Name: TABLE fiscal_services; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.fiscal_services TO service_role;


--
-- Name: TABLE fiscal_tenant_enablement; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.fiscal_tenant_enablement TO service_role;


--
-- Name: TABLE full_connect_conductors; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.full_connect_conductors TO service_role;


--
-- Name: TABLE guest_ai_generation_traces; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.guest_ai_generation_traces TO service_role;


--
-- Name: TABLE guest_ai_guest_identities; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.guest_ai_guest_identities TO service_role;


--
-- Name: COLUMN guest_ai_guest_identities.tenant_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(tenant_id) ON TABLE public.guest_ai_guest_identities TO service_role;


--
-- Name: COLUMN guest_ai_guest_identities.kind; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(kind) ON TABLE public.guest_ai_guest_identities TO service_role;


--
-- Name: COLUMN guest_ai_guest_identities.value; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(value) ON TABLE public.guest_ai_guest_identities TO service_role;


--
-- Name: COLUMN guest_ai_guest_identities.canonical_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(canonical_id) ON TABLE public.guest_ai_guest_identities TO service_role;


--
-- Name: COLUMN guest_ai_guest_identities.status; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(status) ON TABLE public.guest_ai_guest_identities TO service_role;


--
-- Name: TABLE guest_ai_guest_profiles; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.guest_ai_guest_profiles TO service_role;


--
-- Name: COLUMN guest_ai_guest_profiles.canonical_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(canonical_id) ON TABLE public.guest_ai_guest_profiles TO service_role;


--
-- Name: COLUMN guest_ai_guest_profiles.tenant_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(tenant_id) ON TABLE public.guest_ai_guest_profiles TO service_role;


--
-- Name: COLUMN guest_ai_guest_profiles.behavioral_notes; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(behavioral_notes) ON TABLE public.guest_ai_guest_profiles TO service_role;


--
-- Name: COLUMN guest_ai_guest_profiles.stay_count; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(stay_count) ON TABLE public.guest_ai_guest_profiles TO service_role;


--
-- Name: COLUMN guest_ai_guest_profiles.last_stay_checkout; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(last_stay_checkout) ON TABLE public.guest_ai_guest_profiles TO service_role;


--
-- Name: TABLE guest_ai_human_decisions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.guest_ai_human_decisions TO authenticated;
GRANT SELECT ON TABLE public.guest_ai_human_decisions TO service_role;


--
-- Name: TABLE guest_ai_incidents; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.guest_ai_incidents TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.guest_ai_incidents TO service_role;


--
-- Name: TABLE guest_ai_listing_ai_periods; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.guest_ai_listing_ai_periods TO service_role;


--
-- Name: TABLE guest_ai_ops_actions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.guest_ai_ops_actions TO authenticated;


--
-- Name: TABLE guest_ai_stay_memory_attempts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.guest_ai_stay_memory_attempts TO service_role;


--
-- Name: TABLE guest_ai_stay_memory_runs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.guest_ai_stay_memory_runs TO service_role;


--
-- Name: TABLE guest_arrival_status; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.guest_arrival_status TO authenticated;
GRANT ALL ON TABLE public.guest_arrival_status TO service_role;


--
-- Name: TABLE guest_itineraries; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.guest_itineraries TO authenticated;
GRANT ALL ON TABLE public.guest_itineraries TO service_role;


--
-- Name: TABLE guest_push_subscriptions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.guest_push_subscriptions TO service_role;


--
-- Name: TABLE guide_access_logs; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,UPDATE ON TABLE public.guide_access_logs TO authenticated;
GRANT ALL ON TABLE public.guide_access_logs TO service_role;


--
-- Name: TABLE guide_section_events; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT ON TABLE public.guide_section_events TO anon;
GRANT SELECT,INSERT ON TABLE public.guide_section_events TO authenticated;
GRANT ALL ON TABLE public.guide_section_events TO service_role;


--
-- Name: TABLE host_behavior; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.host_behavior TO authenticated;
GRANT ALL ON TABLE public.host_behavior TO service_role;


--
-- Name: TABLE host_faqs; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.host_faqs TO authenticated;
GRANT ALL ON TABLE public.host_faqs TO service_role;


--
-- Name: TABLE host_integration_credentials; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT,DELETE,UPDATE ON TABLE public.host_integration_credentials TO authenticated;
GRANT ALL ON TABLE public.host_integration_credentials TO service_role;


--
-- Name: COLUMN host_integration_credentials.owner_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(owner_id) ON TABLE public.host_integration_credentials TO authenticated;


--
-- Name: COLUMN host_integration_credentials.provider; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(provider) ON TABLE public.host_integration_credentials TO authenticated;


--
-- Name: COLUMN host_integration_credentials.environment; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(environment) ON TABLE public.host_integration_credentials TO authenticated;


--
-- Name: COLUMN host_integration_credentials.status; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(status) ON TABLE public.host_integration_credentials TO authenticated;


--
-- Name: COLUMN host_integration_credentials.last_verified_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(last_verified_at) ON TABLE public.host_integration_credentials TO authenticated;


--
-- Name: COLUMN host_integration_credentials.last_error; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(last_error) ON TABLE public.host_integration_credentials TO authenticated;


--
-- Name: COLUMN host_integration_credentials.last_sync_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(last_sync_at) ON TABLE public.host_integration_credentials TO authenticated;


--
-- Name: COLUMN host_integration_credentials.created_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(created_at) ON TABLE public.host_integration_credentials TO authenticated;


--
-- Name: COLUMN host_integration_credentials.updated_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(updated_at) ON TABLE public.host_integration_credentials TO authenticated;


--
-- Name: COLUMN host_integration_credentials.webhook_last_event_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(webhook_last_event_at) ON TABLE public.host_integration_credentials TO authenticated;


--
-- Name: TABLE host_knowledge; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.host_knowledge TO authenticated;
GRANT ALL ON TABLE public.host_knowledge TO service_role;


--
-- Name: TABLE host_whatsapp_config; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT,DELETE,UPDATE ON TABLE public.host_whatsapp_config TO authenticated;
GRANT ALL ON TABLE public.host_whatsapp_config TO service_role;


--
-- Name: COLUMN host_whatsapp_config.owner_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(owner_id) ON TABLE public.host_whatsapp_config TO authenticated;


--
-- Name: COLUMN host_whatsapp_config.provider; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(provider) ON TABLE public.host_whatsapp_config TO authenticated;


--
-- Name: COLUMN host_whatsapp_config.service_plan_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(service_plan_id) ON TABLE public.host_whatsapp_config TO authenticated;


--
-- Name: COLUMN host_whatsapp_config.sender_number; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(sender_number) ON TABLE public.host_whatsapp_config TO authenticated;


--
-- Name: COLUMN host_whatsapp_config.app_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(app_id) ON TABLE public.host_whatsapp_config TO authenticated;


--
-- Name: COLUMN host_whatsapp_config.status; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(status) ON TABLE public.host_whatsapp_config TO authenticated;


--
-- Name: COLUMN host_whatsapp_config.last_verified_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(last_verified_at) ON TABLE public.host_whatsapp_config TO authenticated;


--
-- Name: COLUMN host_whatsapp_config.last_error; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(last_error) ON TABLE public.host_whatsapp_config TO authenticated;


--
-- Name: COLUMN host_whatsapp_config.created_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(created_at) ON TABLE public.host_whatsapp_config TO authenticated;


--
-- Name: COLUMN host_whatsapp_config.updated_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(updated_at) ON TABLE public.host_whatsapp_config TO authenticated;


--
-- Name: TABLE landing_leads; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.landing_leads TO service_role;
GRANT SELECT ON TABLE public.landing_leads TO authenticated;


--
-- Name: TABLE malvo_accounts; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.malvo_accounts TO authenticated;
GRANT ALL ON TABLE public.malvo_accounts TO service_role;


--
-- Name: TABLE malvo_items; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.malvo_items TO authenticated;
GRANT ALL ON TABLE public.malvo_items TO service_role;


--
-- Name: TABLE malvo_raw_records; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.malvo_raw_records TO authenticated;
GRANT ALL ON TABLE public.malvo_raw_records TO service_role;


--
-- Name: TABLE malvo_transactions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.malvo_transactions TO authenticated;
GRANT ALL ON TABLE public.malvo_transactions TO service_role;


--
-- Name: TABLE malvo_webhook_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.malvo_webhook_events TO service_role;


--
-- Name: TABLE ops_push_log; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ops_push_log TO service_role;
GRANT SELECT ON TABLE public.ops_push_log TO authenticated;


--
-- Name: TABLE owner_ledger_entries; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.owner_ledger_entries TO authenticated;
GRANT ALL ON TABLE public.owner_ledger_entries TO service_role;


--
-- Name: TABLE owner_loose_documents; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.owner_loose_documents TO authenticated;
GRANT ALL ON TABLE public.owner_loose_documents TO service_role;


--
-- Name: TABLE permission_audit; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.permission_audit TO authenticated;
GRANT ALL ON TABLE public.permission_audit TO service_role;


--
-- Name: TABLE permission_migration_status; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.permission_migration_status TO authenticated;
GRANT ALL ON TABLE public.permission_migration_status TO service_role;


--
-- Name: TABLE permission_node_slug_history; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.permission_node_slug_history TO authenticated;
GRANT ALL ON TABLE public.permission_node_slug_history TO service_role;


--
-- Name: TABLE permission_nodes; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.permission_nodes TO authenticated;
GRANT ALL ON TABLE public.permission_nodes TO service_role;


--
-- Name: TABLE permission_sync_runs; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.permission_sync_runs TO authenticated;
GRANT ALL ON TABLE public.permission_sync_runs TO service_role;


--
-- Name: TABLE poi_categories; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.poi_categories TO authenticated;
GRANT ALL ON TABLE public.poi_categories TO service_role;


--
-- Name: TABLE poi_engagement_events; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.poi_engagement_events TO authenticated;
GRANT ALL ON TABLE public.poi_engagement_events TO service_role;


--
-- Name: TABLE poi_tags; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.poi_tags TO authenticated;
GRANT ALL ON TABLE public.poi_tags TO service_role;


--
-- Name: TABLE profiles; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.profiles TO authenticated;
GRANT ALL ON TABLE public.profiles TO service_role;


--
-- Name: TABLE properties; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.properties TO authenticated;
GRANT ALL ON TABLE public.properties TO service_role;


--
-- Name: TABLE property_assignments; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.property_assignments TO authenticated;
GRANT ALL ON TABLE public.property_assignments TO service_role;


--
-- Name: TABLE property_chat_conversations; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.property_chat_conversations TO authenticated;
GRANT ALL ON TABLE public.property_chat_conversations TO service_role;


--
-- Name: TABLE property_chat_messages; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.property_chat_messages TO authenticated;
GRANT ALL ON TABLE public.property_chat_messages TO service_role;


--
-- Name: TABLE property_checkout_items; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.property_checkout_items TO authenticated;
GRANT ALL ON TABLE public.property_checkout_items TO service_role;


--
-- Name: TABLE property_daily_tips; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.property_daily_tips TO service_role;
GRANT SELECT ON TABLE public.property_daily_tips TO authenticated;


--
-- Name: TABLE property_details; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.property_details TO authenticated;
GRANT ALL ON TABLE public.property_details TO service_role;


--
-- Name: TABLE property_emergency_contacts; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.property_emergency_contacts TO authenticated;
GRANT ALL ON TABLE public.property_emergency_contacts TO service_role;


--
-- Name: TABLE property_faqs; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.property_faqs TO authenticated;
GRANT ALL ON TABLE public.property_faqs TO service_role;


--
-- Name: TABLE property_listing_raw_data; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.property_listing_raw_data TO authenticated;
GRANT ALL ON TABLE public.property_listing_raw_data TO service_role;


--
-- Name: TABLE property_manual_items; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.property_manual_items TO authenticated;
GRANT ALL ON TABLE public.property_manual_items TO service_role;


--
-- Name: TABLE property_owners; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.property_owners TO authenticated;
GRANT ALL ON TABLE public.property_owners TO service_role;


--
-- Name: TABLE property_playbook_entries; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.property_playbook_entries TO authenticated;
GRANT ALL ON TABLE public.property_playbook_entries TO service_role;


--
-- Name: TABLE property_providers; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.property_providers TO authenticated;
GRANT ALL ON TABLE public.property_providers TO service_role;


--
-- Name: TABLE property_rec_exclusions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.property_rec_exclusions TO authenticated;
GRANT ALL ON TABLE public.property_rec_exclusions TO service_role;


--
-- Name: TABLE property_recommendations; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.property_recommendations TO authenticated;
GRANT ALL ON TABLE public.property_recommendations TO service_role;


--
-- Name: TABLE property_reservations; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.property_reservations TO authenticated;
GRANT ALL ON TABLE public.property_reservations TO service_role;


--
-- Name: TABLE property_slug_history; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.property_slug_history TO authenticated;
GRANT ALL ON TABLE public.property_slug_history TO service_role;


--
-- Name: TABLE property_types; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.property_types TO authenticated;
GRANT ALL ON TABLE public.property_types TO service_role;


--
-- Name: TABLE propriedades; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.propriedades TO authenticated;
GRANT ALL ON TABLE public.propriedades TO service_role;


--
-- Name: TABLE provider_categories; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.provider_categories TO authenticated;
GRANT ALL ON TABLE public.provider_categories TO service_role;


--
-- Name: TABLE public_rate_hits; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.public_rate_hits TO service_role;


--
-- Name: TABLE push_subscriptions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.push_subscriptions TO authenticated;
GRANT ALL ON TABLE public.push_subscriptions TO service_role;


--
-- Name: TABLE recs_category_repair_20260924; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.recs_category_repair_20260924 TO authenticated;
GRANT ALL ON TABLE public.recs_category_repair_20260924 TO service_role;


--
-- Name: TABLE recs_dedupe_backup_20260924; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.recs_dedupe_backup_20260924 TO authenticated;
GRANT ALL ON TABLE public.recs_dedupe_backup_20260924 TO service_role;


--
-- Name: TABLE recs_orphan_cleanup_20260924; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.recs_orphan_cleanup_20260924 TO authenticated;
GRANT ALL ON TABLE public.recs_orphan_cleanup_20260924 TO service_role;


--
-- Name: TABLE recs_radius_cleanup_20260924; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.recs_radius_cleanup_20260924 TO authenticated;
GRANT ALL ON TABLE public.recs_radius_cleanup_20260924 TO service_role;


--
-- Name: TABLE reservas; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.reservas TO authenticated;
GRANT ALL ON TABLE public.reservas TO service_role;


--
-- Name: TABLE reservation_events; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.reservation_events TO authenticated;
GRANT ALL ON TABLE public.reservation_events TO service_role;


--
-- Name: TABLE reservation_group_votes; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.reservation_group_votes TO authenticated;
GRANT ALL ON TABLE public.reservation_group_votes TO service_role;


--
-- Name: TABLE reservation_records; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.reservation_records TO authenticated;


--
-- Name: TABLE reservation_records_trash; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.reservation_records_trash TO service_role;


--
-- Name: TABLE service_providers; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.service_providers TO authenticated;
GRANT ALL ON TABLE public.service_providers TO service_role;


--
-- Name: TABLE sigma_city_faqs; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.sigma_city_faqs TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.sigma_city_faqs TO authenticated;
GRANT ALL ON TABLE public.sigma_city_faqs TO service_role;


--
-- Name: TABLE sigma_city_marketplace; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.sigma_city_marketplace TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.sigma_city_marketplace TO authenticated;
GRANT ALL ON TABLE public.sigma_city_marketplace TO service_role;


--
-- Name: TABLE sigma_city_packs; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.sigma_city_packs TO authenticated;
GRANT ALL ON TABLE public.sigma_city_packs TO service_role;


--
-- Name: COLUMN sigma_city_packs.id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(id) ON TABLE public.sigma_city_packs TO anon;


--
-- Name: COLUMN sigma_city_packs.city_key; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(city_key) ON TABLE public.sigma_city_packs TO anon;


--
-- Name: COLUMN sigma_city_packs.city_label; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(city_label) ON TABLE public.sigma_city_packs TO anon;


--
-- Name: COLUMN sigma_city_packs.country; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(country) ON TABLE public.sigma_city_packs TO anon;


--
-- Name: COLUMN sigma_city_packs.cover_url; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(cover_url) ON TABLE public.sigma_city_packs TO anon;


--
-- Name: COLUMN sigma_city_packs.is_published; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(is_published) ON TABLE public.sigma_city_packs TO anon;


--
-- Name: COLUMN sigma_city_packs.created_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(created_at) ON TABLE public.sigma_city_packs TO anon;


--
-- Name: COLUMN sigma_city_packs.updated_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(updated_at) ON TABLE public.sigma_city_packs TO anon;


--
-- Name: TABLE sigma_city_recommendations; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.sigma_city_recommendations TO anon;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.sigma_city_recommendations TO authenticated;
GRANT ALL ON TABLE public.sigma_city_recommendations TO service_role;


--
-- Name: TABLE stakeholder_activities; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.stakeholder_activities TO authenticated;
GRANT ALL ON TABLE public.stakeholder_activities TO service_role;


--
-- Name: TABLE stakeholder_events; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.stakeholder_events TO authenticated;
GRANT ALL ON TABLE public.stakeholder_events TO service_role;


--
-- Name: TABLE stakeholder_link_aliases; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.stakeholder_link_aliases TO authenticated;
GRANT ALL ON TABLE public.stakeholder_link_aliases TO service_role;


--
-- Name: TABLE subscriptions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.subscriptions TO authenticated;
GRANT ALL ON TABLE public.subscriptions TO service_role;


--
-- Name: TABLE task_completions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.task_completions TO authenticated;
GRANT ALL ON TABLE public.task_completions TO service_role;


--
-- Name: TABLE task_recurrences; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.task_recurrences TO authenticated;
GRANT ALL ON TABLE public.task_recurrences TO service_role;


--
-- Name: TABLE tasks; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.tasks TO authenticated;
GRANT ALL ON TABLE public.tasks TO service_role;


--
-- Name: TABLE user_roles; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.user_roles TO authenticated;
GRANT ALL ON TABLE public.user_roles TO service_role;


--
-- Name: TABLE whatsapp_templates; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.whatsapp_templates TO authenticated;
GRANT ALL ON TABLE public.whatsapp_templates TO service_role;


--
-- PostgreSQL database dump complete
--

\unrestrict bWAhIpArGIJK5fzhW9N0bVAVV3i4KO915cS5WptIAaCE0HFAArudpsSxBu3lLsc


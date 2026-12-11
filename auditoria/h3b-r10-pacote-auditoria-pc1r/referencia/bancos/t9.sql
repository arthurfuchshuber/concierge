--
-- PostgreSQL database dump
--

\restrict 7bjX9VTxjYntWCMXgRVpVf3nfqBQKAVReCRpMmKMK1jbohtThUg7RTh5uuXCWLs

-- Dumped from database version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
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
-- Name: account_member_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.account_member_role AS ENUM (
    'owner',
    'agent'
);


--
-- Name: account_member_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.account_member_status AS ENUM (
    'active',
    'inactive'
);


--
-- Name: app_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.app_role AS ENUM (
    'admin',
    'user'
);


--
-- Name: member_permission; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.member_permission AS ENUM (
    'operation_edit',
    'library_view'
);


--
-- Name: uid(); Type: FUNCTION; Schema: auth; Owner: -
--

CREATE FUNCTION auth.uid() RETURNS uuid
    LANGUAGE sql
    AS $$select null::uuid$$;


--
-- Name: _may_inspect_user(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public._may_inspect_user(_uid uuid) RETURNS boolean
    LANGUAGE plpgsql
    AS $_$
begin
  -- estrutura não reconhecida: $tag$ interna; segredo com espaço dentro de $tag$
  execute $q$ select 1 $q$;
  v_api_key := $k$fxr8dollar spaced$k$;
  return true;
end;
$_$;


--
-- Name: account_member_role_of(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.account_member_role_of(_uid uuid, _owner uuid) RETURNS text
    LANGUAGE sql STABLE
    AS $$
  select case when (_uid, _owner) in (('00000000-0000-4000-8000-000000000001'::uuid, '00000000-0000-4000-8000-000000000002'::uuid))
              then 'authorized_by_human' else 'awaiting_authorization' end;
$$;


--
-- Name: can_manage_stay_authorizations(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_manage_stay_authorizations(_user_id uuid, _property_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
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
-- Name: guard_cleaning_approval(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_cleaning_approval() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_auth_hint text := 'fxrviiisunshine';
  v_x text := 'fX8aB3dE5fG7h-J9kL1mN3pQ_5rS7tU9v';
  api_key text := 'fxr8ca' || 'fxr8cb';
  v_token text := coalesce(new.token, 'fxr8coalesce');
  v_secret text := case when tg_op = 'INSERT' then 'fxr8casea' else 'fxr8caseb' end;
begin
  if new.status in ('authorized', 'rejected') then return new; end if;
  if v_auth_hint <> 'fxr8neq' then return new; end if;
  return new;
end;
$$;


--
-- Name: guard_stay_authorizations(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_stay_authorizations() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_actor uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.credentials_released_at := NULL;
    NEW.credentials_released_by := NULL;
    RETURN NEW;
  END IF;
  IF current_user = 'authenticated' THEN
    v_actor := auth.uid();
  ELSE
    v_actor := NULL; -- service_role/postgres direto, anon, sem identidade confiável
  END IF;
  IF OLD.credentials_released_at IS NULL AND NEW.credentials_released_at IS NOT NULL THEN
    NEW.credentials_released_at := now();
    NEW.credentials_released_by := v_actor;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: has_member_permission(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.has_member_permission(uuid, uuid, text) RETURNS boolean
    LANGUAGE sql
    AS $$ select true $$;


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
-- Name: internal_set_late_checkout(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.internal_set_late_checkout() RETURNS void
    LANGUAGE plpgsql
    AS $$
begin
  -- token=FAKEfixCmt (comentário com segredo: o campo inteiro volta ao modo texto)
  perform 1;
end;
$$;


--
-- Name: log_reservation_event(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.log_reservation_event() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_api_key text := 'FAKEfixR7a';
begin
  perform dblink_connect('host=db.example.com user=app password=fakefixlower');
  perform net.http_post(url := 'https://x.example.com/f', headers := '{"apikey": "fakefixjson"}'::jsonb);
  update public.x set lease_token = p_token where lease_token = v.lease_token;
  return new;
end;
$$;


--
-- Name: log_stay_authorization_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.log_stay_authorization_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  execute format('alter role app_user password %L', 'fxr8pwfmt');
  perform set_config('app.auth_hint', 'fxr8setcfg', false);
  insert into public.app_settings (name, api_token) values ('x', 'fxr8insert');
  return new;
end;
$$;


--
-- Name: member_can_see_property(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.member_can_see_property(_uid uuid, _property uuid) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  select current_setting('app.k', true) = any (array['refreshToken'::text, 'fxrninecameltwo'::text])
      or (current_setting('app.k', true), current_setting('app.v', true)) in ((cast('accessToken' as text), cast('fxrninecastas' as text)))
      or (current_setting('app.k', true), current_setting('app.v', true)) in (('privateKey'::"text", 'fxrninequoted'::"text"));
$$;


--
-- Name: merge_duplicate_stay(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.merge_duplicate_stay(p_id uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
begin
  if not has_member_permission(p_id, auth.uid(), 'operation_edit') then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
end $$;


--
-- Name: notify_hook(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.notify_hook() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ begin return new; end $$;


--
-- Name: touch_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.touch_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  perform net.http_post(url := 'https://x.example.com/f', headers := jsonb_build_object('apikey', 'FAKEfixFn1'));
  perform dblink_connect('host=db.example.com user=app password=FAKEfixFn2');
  return new;
end $$;


--
-- Name: user_can_access_property(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.user_can_access_property(_uid uuid, _property uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if (current_setting('app.k', true), current_setting('app.v', true)) in (('clientSecret', 'fxrninecamelone')) then
    return true;
  end if;
  if (current_setting('app.k', true), current_setting('app.v', true)) in (('CLIENTSECRET'::text, 'fxrninecamelcaps'::text)) then
    return true;
  end if;
  return exists (select 1 from public.properties p where p.id = _property and p.status in ('authenticated', 'awaiting_authorization'));
end;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: job; Type: TABLE; Schema: cron; Owner: -
--

CREATE TABLE cron.job (
    jobid bigint,
    schedule text,
    command text,
    nodename text,
    nodeport integer,
    database text,
    username text,
    active boolean,
    jobname text
);


--
-- Name: job_run_details; Type: TABLE; Schema: cron; Owner: -
--

CREATE TABLE cron.job_run_details (
    jobid bigint,
    runid bigint,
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
-- Name: account_member_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_member_permissions (
    owner_id uuid,
    member_user_id uuid,
    permission public.member_permission,
    granted boolean
);


--
-- Name: account_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_members (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid,
    member_user_id uuid,
    role public.account_member_role,
    status public.account_member_status
);


--
-- Name: guest_arrival_status; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guest_arrival_status (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    log_id uuid,
    reservation_id uuid,
    property_id uuid,
    kind text,
    status text,
    assigned_provider_id uuid,
    concluded_at timestamp with time zone,
    cleaning_type text,
    arrival_date_base date,
    arrival_date_override date,
    webhook_secret text DEFAULT 'sk_live_FAKEfixDef1abcdefghij'::text,
    CONSTRAINT ck_segredo CHECK ((COALESCE(cleaning_type, ''::text) <> 'token=FAKEfixChk1'::text)),
    CONSTRAINT guest_arrival_status_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'done'::text, 'no_show'::text])))
);


--
-- Name: guide_access_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guide_access_logs (
    id uuid NOT NULL,
    property_id uuid,
    checkin_date date,
    checkout_date date,
    guest_arrival_time text
);


--
-- Name: properties; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.properties (
    id uuid NOT NULL,
    owner_id uuid
);


--
-- Name: property_providers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_providers (
    id uuid NOT NULL,
    property_id uuid,
    provider_id uuid
);


--
-- Name: property_reservations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.property_reservations (
    id uuid NOT NULL,
    property_id uuid,
    checkin_date date,
    checkout_date date,
    status text,
    source text
);


--
-- Name: reservation_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reservation_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    property_id uuid,
    log_id uuid,
    reservation_id uuid,
    kind text,
    detail jsonb DEFAULT '{}'::jsonb,
    actor_id uuid,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: service_providers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.service_providers (
    id uuid NOT NULL,
    account_owner_id uuid,
    status text
);


--
-- Name: user_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    role public.app_role
);


--
-- Data for Name: job; Type: TABLE DATA; Schema: cron; Owner: -
--

COPY cron.job (jobid, schedule, command, nodename, nodeport, database, username, active, jobname) FROM stdin;
1	*/5 * * * *	select net.http_post(url:='https://abcd.supabase.co/functions/v1/auto-checkout-scan?apikey=FAKEurlKEY1', headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiZmFrZSJ9.FAKEsigFAKEsig'), body:='{"kind":"checkout"}'::jsonb)	localhost	5432	postgres	postgres	t	auto-checkout-scan
2	*/30 * * * *	select net.http_post(url:='https://user:FAKEpw2@abcd.supabase.co/functions/v1/ops-push-scan', headers:='{"apikey":"sb_secret_FAKEsecretFAKE1234567890"}'::jsonb)	localhost	5432	postgres	postgres	t	ops-push-scan
3	0 * * * *	select net.http_post(url:='https://hooks.slack.com/services/T0FAKE/B0FAKE/FAKEslackE2E', body:=jsonb_build_object('next','https%3A%2F%2Fadm%3AFAKEencPw%40h.example.com%3Ftoken%3DFAKEencTok'), headers:=jsonb_build_object('Authorization','Bearer '||'FAKEconcatE2E'))	localhost	5432	postgres	postgres	f	ops-push-webhook
4	15 3 * * *	select net.http_get(url:='https://h.example.com/cb?next=%2Fpay%3Ftoken%3DFAKEe2eK1%26lang%3Dpt&r=https%253A%252F%252Fadm%253AFAKEe2eK2%2540h2.example.com&x=to%6Ben%3DFAKEe2eK3')	localhost	5432	postgres	postgres	t	auto-checkout-encoded
5	*/10 * * * *	select 1	localhost	5432	postgres	postgres	t	ops-push token=FAKEfixJob1
\.


--
-- Data for Name: job_run_details; Type: TABLE DATA; Schema: cron; Owner: -
--

COPY cron.job_run_details (jobid, runid, job_pid, database, username, command, status, return_message, start_time, end_time) FROM stdin;
1	101	1	postgres	postgres	x	succeeded	1 row	2026-12-07 20:16:12.407183+00	2026-12-07 20:17:12.407183+00
2	102	1	postgres	postgres	x	failed	ERROR: 401 {"message":"Invalid API key","hint":"Bearer FAKEretTok9"}	2026-12-07 20:02:12.407183+00	2026-12-07 20:03:12.407183+00
3	103	1	postgres	postgres	x	failed	ERROR: 401 sk-proj-FAKEFAKEFAKEFAKEFAKE9999 rejected; retry with Authorization%3A%20Bearer%20FAKEe2eEnc	2026-12-07 20:29:24.495469+00	2026-12-07 20:30:24.495469+00
4	104	1	postgres	postgres	x	failed	ERROR: bad request q=%7B%22secret%22%3A%22FAKEe2eRet%22%7D	2026-12-07 21:37:04.11021+00	2026-12-07 21:38:04.11021+00
5	105	1	postgres	postgres	x	failed	ok	2026-12-07 23:06:02.177209+00	2026-12-07 23:07:02.177209+00
\.


--
-- Data for Name: account_member_permissions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.account_member_permissions (owner_id, member_user_id, permission, granted) FROM stdin;
00000000-0000-0000-0000-0000000000f1	00000000-0000-0000-0000-0000000000e1	operation_edit	t
00000000-0000-0000-0000-0000000000f1	00000000-0000-0000-0000-0000000000e3	operation_edit	t
\.


--
-- Data for Name: account_members; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.account_members (id, owner_id, member_user_id, role, status) FROM stdin;
4dc2da1c-ed38-42ee-9ed4-a8a178d7d070	00000000-0000-0000-0000-0000000000f1	00000000-0000-0000-0000-0000000000e1	agent	active
f0eb489a-565f-41f7-8fd4-a82d58746702	00000000-0000-0000-0000-0000000000f1	00000000-0000-0000-0000-0000000000e2	agent	active
73d8ae81-c160-4fc8-b25d-76b8e643b9f0	00000000-0000-0000-0000-0000000000f1	00000000-0000-0000-0000-0000000000e3	agent	inactive
\.


--
-- Data for Name: guest_arrival_status; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.guest_arrival_status (id, log_id, reservation_id, property_id, kind, status, assigned_provider_id, concluded_at, cleaning_type, arrival_date_base, arrival_date_override, webhook_secret) FROM stdin;
f300e13d-ec58-470d-af19-240dd3dbfc3e	\N	00000000-0000-0000-0000-0000000000b2	00000000-0000-0000-0000-00000000000b	checkin	pending	\N	\N	\N	\N	\N	sk_live_FAKEfixDef1abcdefghij
\.


--
-- Data for Name: guide_access_logs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.guide_access_logs (id, property_id, checkin_date, checkout_date, guest_arrival_time) FROM stdin;
\.


--
-- Data for Name: properties; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.properties (id, owner_id) FROM stdin;
00000000-0000-0000-0000-00000000000a	00000000-0000-0000-0000-0000000000f1
00000000-0000-0000-0000-00000000000b	00000000-0000-0000-0000-0000000000f1
00000000-0000-0000-0000-00000000000c	00000000-0000-0000-0000-0000000000f2
\.


--
-- Data for Name: property_providers; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_providers (id, property_id, provider_id) FROM stdin;
\.


--
-- Data for Name: property_reservations; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.property_reservations (id, property_id, checkin_date, checkout_date, status, source) FROM stdin;
aa7ceefa-2abb-4d73-83c5-b16c458c78c6	00000000-0000-0000-0000-00000000000a	2026-12-07	2026-12-08	confirmed	airbnb
bd0adf36-cc18-446f-8461-f67e78aebc1c	00000000-0000-0000-0000-00000000000a	2026-12-06	2026-12-07	confirmed	airbnb
6388ed2a-6bcc-47fe-855c-e2e7eee236a9	00000000-0000-0000-0000-00000000000a	2026-12-05	2026-12-06	confirmed	airbnb
b1767e03-d8c4-4d34-82c7-9a01507bdd06	00000000-0000-0000-0000-00000000000a	2026-12-04	2026-12-05	confirmed	airbnb
1f08bebe-b8dd-49a0-b6b2-e250843a2be0	00000000-0000-0000-0000-00000000000a	2026-12-03	2026-12-04	confirmed	airbnb
a7e2e94b-a090-4954-9c04-6a57692971fa	00000000-0000-0000-0000-00000000000a	2026-12-02	2026-12-03	confirmed	airbnb
2d6c8b05-a2d1-4d49-989b-e719b654e557	00000000-0000-0000-0000-00000000000a	2026-12-01	2026-12-02	confirmed	airbnb
57ebae04-c512-43fe-9897-201f97415b64	00000000-0000-0000-0000-00000000000a	2026-11-30	2026-12-01	confirmed	airbnb
d2fbd594-a8c7-48fc-b32a-b11254d31396	00000000-0000-0000-0000-00000000000a	2026-11-29	2026-11-30	confirmed	airbnb
45478548-d051-4cbb-afa6-6130fff97c6a	00000000-0000-0000-0000-00000000000a	2026-11-28	2026-11-29	confirmed	airbnb
ec8788f9-5321-433e-985d-48206b3e7811	00000000-0000-0000-0000-00000000000a	2026-11-27	2026-11-28	confirmed	airbnb
02e5af8f-f002-433a-895c-19b84cce0e15	00000000-0000-0000-0000-00000000000a	2026-11-26	2026-11-27	confirmed	airbnb
67078de2-5a32-4f8b-83b5-3fcfd13208a4	00000000-0000-0000-0000-00000000000a	2026-11-25	2026-11-26	confirmed	airbnb
bb6a5da4-d4ed-4038-a8c9-7c5d070e1b42	00000000-0000-0000-0000-00000000000a	2026-11-24	2026-11-25	confirmed	airbnb
227c88e5-2275-4627-b732-2f42141be479	00000000-0000-0000-0000-00000000000a	2026-11-23	2026-11-24	confirmed	airbnb
976be21e-b3ae-4284-98d7-2d26c4166113	00000000-0000-0000-0000-00000000000a	2026-11-22	2026-11-23	confirmed	airbnb
09efa0b2-3b0b-4dee-bb44-16bd95586575	00000000-0000-0000-0000-00000000000a	2026-11-21	2026-11-22	confirmed	airbnb
55cf0ebb-de4a-4148-ae7e-403ff9476664	00000000-0000-0000-0000-00000000000a	2026-11-20	2026-11-21	confirmed	airbnb
5a445766-cda3-4d3c-ab32-db6d7c1b6d24	00000000-0000-0000-0000-00000000000a	2026-11-19	2026-11-20	confirmed	airbnb
9d00b31f-0efd-423e-adea-144a4d4ad67d	00000000-0000-0000-0000-00000000000a	2026-11-18	2026-11-19	confirmed	airbnb
2e3863f3-cce7-4a4a-89c2-4b156e2466c4	00000000-0000-0000-0000-00000000000a	2026-11-17	2026-11-18	confirmed	airbnb
0a8ae56a-cbf2-42b8-841b-b8878360a7e9	00000000-0000-0000-0000-00000000000a	2026-11-16	2026-11-17	confirmed	airbnb
da63c318-2b1c-47a9-ac68-587315087c5c	00000000-0000-0000-0000-00000000000a	2026-11-15	2026-11-16	confirmed	airbnb
9457c6ec-2d6c-4f26-92c8-5eecbbb8d6b2	00000000-0000-0000-0000-00000000000a	2026-11-14	2026-11-15	confirmed	airbnb
c1ce0cfa-8c4c-49b0-aa37-6b096fec555a	00000000-0000-0000-0000-00000000000a	2026-11-13	2026-11-14	confirmed	airbnb
25c73379-915d-4b7f-a810-012baa107c19	00000000-0000-0000-0000-00000000000a	2026-11-12	2026-11-13	confirmed	airbnb
2dcb8341-ff2d-4a26-9b23-ee2caaf90d01	00000000-0000-0000-0000-00000000000a	2026-11-11	2026-11-12	confirmed	airbnb
a62c3c34-7f29-4533-bac9-dbac59157223	00000000-0000-0000-0000-00000000000a	2026-11-10	2026-11-11	confirmed	airbnb
0b4feaae-6f72-42b1-a06a-2b5ef1b62d87	00000000-0000-0000-0000-00000000000a	2026-11-09	2026-11-10	confirmed	airbnb
ac6c4b5a-9a95-47fb-8906-77a5eaa72ad5	00000000-0000-0000-0000-00000000000a	2026-11-08	2026-11-09	confirmed	airbnb
81fa9782-e7e8-408a-9977-6211f8b1a8c0	00000000-0000-0000-0000-00000000000a	2026-11-07	2026-11-08	confirmed	airbnb
5394a858-f39f-448d-8ca5-0723314bcb39	00000000-0000-0000-0000-00000000000a	2026-11-06	2026-11-07	confirmed	airbnb
f7b0d685-dac4-47f2-9eb4-350771ec2b11	00000000-0000-0000-0000-00000000000a	2026-11-05	2026-11-06	confirmed	airbnb
67be171c-7c79-4d8b-9c52-5d4f3ecc72d4	00000000-0000-0000-0000-00000000000a	2026-11-04	2026-11-05	confirmed	airbnb
12a628cb-51ac-472d-abe3-1493ca9dc93f	00000000-0000-0000-0000-00000000000a	2026-11-03	2026-11-04	confirmed	airbnb
68bbc01c-b27f-4493-bf7b-b9245aae3ae3	00000000-0000-0000-0000-00000000000a	2026-11-02	2026-11-03	confirmed	airbnb
b203f2bd-3081-4222-aa08-09ea5643f4a2	00000000-0000-0000-0000-00000000000a	2026-11-01	2026-11-02	confirmed	airbnb
33d20be2-8691-4057-b686-8f12f54811ee	00000000-0000-0000-0000-00000000000a	2026-10-31	2026-11-01	confirmed	airbnb
afbf76f3-50d6-4c5b-8aec-7939d78b3dac	00000000-0000-0000-0000-00000000000a	2026-10-30	2026-10-31	confirmed	airbnb
74c85881-ee63-49ce-a1a4-8da01e02d434	00000000-0000-0000-0000-00000000000a	2026-10-29	2026-10-30	confirmed	airbnb
e1071759-3a88-4675-ab72-dd5776602cb1	00000000-0000-0000-0000-00000000000a	2026-10-28	2026-10-29	confirmed	airbnb
5ef3ba01-d183-4683-894f-484ffc886e74	00000000-0000-0000-0000-00000000000a	2026-10-27	2026-10-28	confirmed	airbnb
5f0701c5-9a94-4b04-8e58-60251bdd74b2	00000000-0000-0000-0000-00000000000a	2026-10-26	2026-10-27	confirmed	airbnb
91ee02ea-b73c-4527-8008-da83cd4071f8	00000000-0000-0000-0000-00000000000a	2026-10-25	2026-10-26	confirmed	airbnb
196234d4-9c95-4761-977b-4e8bda581534	00000000-0000-0000-0000-00000000000a	2026-10-24	2026-10-25	confirmed	airbnb
b3134b45-d5d1-4ccf-9899-d1c624149902	00000000-0000-0000-0000-00000000000a	2026-10-23	2026-10-24	confirmed	airbnb
350731ed-2a8e-4b61-9cd2-a2decc6aae5e	00000000-0000-0000-0000-00000000000a	2026-10-22	2026-10-23	confirmed	airbnb
5a3e0144-22dd-47a7-9f47-2105b34e94b8	00000000-0000-0000-0000-00000000000a	2026-10-21	2026-10-22	confirmed	airbnb
b22994fb-46a6-4304-bcd4-4a1825943a9b	00000000-0000-0000-0000-00000000000a	2026-10-20	2026-10-21	confirmed	airbnb
1e368296-35bb-44ce-8b92-99aea3cdf6c5	00000000-0000-0000-0000-00000000000a	2026-10-19	2026-10-20	confirmed	airbnb
bb43d209-1b7c-4593-b20a-415972e6d5b4	00000000-0000-0000-0000-00000000000a	2026-10-18	2026-10-19	confirmed	airbnb
3fc84261-9ee3-4bc0-9af2-eac6c672eec1	00000000-0000-0000-0000-00000000000a	2026-10-17	2026-10-18	confirmed	airbnb
6bdc7080-3912-43ed-8ceb-078710462424	00000000-0000-0000-0000-00000000000a	2026-10-16	2026-10-17	confirmed	airbnb
b12f0e5f-96d6-4f90-816c-f141872afb02	00000000-0000-0000-0000-00000000000a	2026-10-15	2026-10-16	confirmed	airbnb
e566c6d8-2557-4e28-bc3d-2e7bb713889c	00000000-0000-0000-0000-00000000000a	2026-10-14	2026-10-15	confirmed	airbnb
b83ff86c-313a-491d-97c3-14fb75cad5a9	00000000-0000-0000-0000-00000000000a	2026-10-13	2026-10-14	confirmed	airbnb
157ddb7f-71ae-463a-9a6f-93c452cf411e	00000000-0000-0000-0000-00000000000a	2026-10-12	2026-10-13	confirmed	airbnb
e9f2ccfe-6e53-46df-a30a-49bcfdb692f8	00000000-0000-0000-0000-00000000000a	2026-10-11	2026-10-12	confirmed	airbnb
2e26045c-8dfe-44d8-b547-497907329173	00000000-0000-0000-0000-00000000000a	2026-10-10	2026-10-11	confirmed	airbnb
619c566f-7d9f-48d9-92b5-939f34305906	00000000-0000-0000-0000-00000000000a	2026-10-09	2026-10-10	confirmed	airbnb
6ab15d77-a14a-4a4e-b47f-22b9fd949118	00000000-0000-0000-0000-00000000000a	2026-10-08	2026-10-09	confirmed	airbnb
941efd92-7e25-48b4-a02d-e4886b3f955b	00000000-0000-0000-0000-00000000000a	2026-10-07	2026-10-08	confirmed	airbnb
ff9ebc92-e395-4487-8ff3-a562f217cdbb	00000000-0000-0000-0000-00000000000a	2026-10-06	2026-10-07	confirmed	airbnb
f29bf30a-cc21-43f7-b6f8-8c040283c9f2	00000000-0000-0000-0000-00000000000a	2026-10-05	2026-10-06	confirmed	airbnb
4a2b026d-e830-47be-b8e8-ea98414f1b5e	00000000-0000-0000-0000-00000000000a	2026-10-04	2026-10-05	confirmed	airbnb
7a7d791b-ca13-4d8a-a5ff-9f8ec147f807	00000000-0000-0000-0000-00000000000a	2026-10-03	2026-10-04	confirmed	airbnb
0fdf1a73-361f-46d1-8a09-57d6ee413379	00000000-0000-0000-0000-00000000000a	2026-10-02	2026-10-03	confirmed	airbnb
348b756c-4935-4080-ac40-49d2931a0699	00000000-0000-0000-0000-00000000000a	2026-10-01	2026-10-02	confirmed	airbnb
26b84cf7-cd99-4fdf-a2b2-825fb0a099f3	00000000-0000-0000-0000-00000000000a	2026-09-30	2026-10-01	confirmed	airbnb
e0b86acb-47f1-4253-b6d8-90f26ec6b547	00000000-0000-0000-0000-00000000000a	2026-09-29	2026-09-30	confirmed	airbnb
e4f71346-f150-4443-b057-7a48d347da0e	00000000-0000-0000-0000-00000000000a	2026-09-28	2026-09-29	confirmed	airbnb
0e8c23d2-6dc3-409e-a175-3e4420c466ab	00000000-0000-0000-0000-00000000000a	2026-09-27	2026-09-28	confirmed	airbnb
82d7b3a9-d7dc-4ef1-996b-ae61580221cd	00000000-0000-0000-0000-00000000000a	2026-09-26	2026-09-27	confirmed	airbnb
a24ca15b-0ff0-484f-8714-87d0e125b7ed	00000000-0000-0000-0000-00000000000a	2026-09-25	2026-09-26	confirmed	airbnb
1998a619-3e9a-4912-af92-964254d64e0d	00000000-0000-0000-0000-00000000000a	2026-09-24	2026-09-25	confirmed	airbnb
ea611e26-43c0-462d-a63d-badcdea5dc55	00000000-0000-0000-0000-00000000000a	2026-09-23	2026-09-24	confirmed	airbnb
3abeddc3-de9c-4e29-8b6d-e75a46ce14cf	00000000-0000-0000-0000-00000000000a	2026-09-22	2026-09-23	confirmed	airbnb
4887482a-c4dd-4cb5-aab9-557873708b68	00000000-0000-0000-0000-00000000000a	2026-09-21	2026-09-22	confirmed	airbnb
f9d591b8-32bb-4b0a-ada7-c8e623c6a38c	00000000-0000-0000-0000-00000000000a	2026-09-20	2026-09-21	confirmed	airbnb
daeaf990-cc33-47ef-9ff9-0eafe34a8406	00000000-0000-0000-0000-00000000000a	2026-09-19	2026-09-20	confirmed	airbnb
03d177ef-d2e7-4483-89b7-f66b3e304edc	00000000-0000-0000-0000-00000000000a	2026-09-18	2026-09-19	confirmed	airbnb
95171292-fa28-4b73-955f-2948f8f23305	00000000-0000-0000-0000-00000000000a	2026-09-17	2026-09-18	confirmed	airbnb
510d9467-6b09-415a-8426-8dfcfdf51f84	00000000-0000-0000-0000-00000000000a	2026-09-16	2026-09-17	confirmed	airbnb
57cbeef1-f305-401d-865e-5a162b484023	00000000-0000-0000-0000-00000000000a	2026-09-15	2026-09-16	confirmed	airbnb
7b5c1320-ee06-415f-a8bc-f51c7e2f62c5	00000000-0000-0000-0000-00000000000a	2026-09-14	2026-09-15	confirmed	airbnb
d5e84272-63b1-4fb0-83cf-ddf7009df113	00000000-0000-0000-0000-00000000000a	2026-09-13	2026-09-14	confirmed	airbnb
e727a3f6-3a9b-4bb5-93b3-e69394a7ee38	00000000-0000-0000-0000-00000000000a	2026-09-12	2026-09-13	confirmed	airbnb
29d3280d-8957-49c2-b07d-2b895422a8ad	00000000-0000-0000-0000-00000000000a	2026-09-11	2026-09-12	confirmed	airbnb
1b3bc833-3fb2-4e5c-8fc9-017550af24b1	00000000-0000-0000-0000-00000000000a	2026-09-10	2026-09-11	confirmed	airbnb
7a54783c-f3dd-417f-8579-90ae9fd966a5	00000000-0000-0000-0000-00000000000a	2026-09-09	2026-09-10	confirmed	airbnb
cf6787ab-bd91-49a9-b100-1fdd9432c24e	00000000-0000-0000-0000-00000000000a	2026-09-08	2026-09-09	confirmed	airbnb
1ee1c455-2e47-4381-8edd-4c758c15f9e6	00000000-0000-0000-0000-00000000000a	2026-09-07	2026-09-08	confirmed	airbnb
81a80c84-ce32-48f5-b142-bbd10e277db6	00000000-0000-0000-0000-00000000000a	2026-09-06	2026-09-07	confirmed	airbnb
33d1343b-a6d9-4809-9392-499c1425810a	00000000-0000-0000-0000-00000000000a	2026-09-05	2026-09-06	confirmed	airbnb
4cc235d0-ffa1-467a-a26a-5567a5145a47	00000000-0000-0000-0000-00000000000a	2026-09-04	2026-09-05	confirmed	airbnb
d3e5c2f5-e9fe-4904-87e7-2a709d328b80	00000000-0000-0000-0000-00000000000a	2026-09-03	2026-09-04	confirmed	airbnb
eaaca54c-4d9c-4a08-b17b-7ebad7be8096	00000000-0000-0000-0000-00000000000a	2026-09-02	2026-09-03	confirmed	airbnb
97bee3fa-0262-4df0-92e9-35ea52360024	00000000-0000-0000-0000-00000000000a	2026-09-01	2026-09-02	confirmed	airbnb
fb540784-de0c-4797-a862-e45e38de3c80	00000000-0000-0000-0000-00000000000a	2026-08-31	2026-09-01	confirmed	airbnb
bbefa20a-efac-4efa-9ee8-85c678742484	00000000-0000-0000-0000-00000000000a	2026-08-30	2026-08-31	confirmed	airbnb
a9d80651-541c-4e61-b313-6e75ddf6b94e	00000000-0000-0000-0000-00000000000a	2026-08-29	2026-08-30	confirmed	airbnb
a2d34a9b-2547-45c0-a43a-d64e5fdef18d	00000000-0000-0000-0000-00000000000a	2026-08-28	2026-08-29	confirmed	airbnb
9716e221-fa7a-46e4-8d20-dbea628f51d6	00000000-0000-0000-0000-00000000000a	2026-08-27	2026-08-28	confirmed	airbnb
39ce325d-1e88-4f4d-8c4c-c15360c411d8	00000000-0000-0000-0000-00000000000a	2026-08-26	2026-08-27	confirmed	airbnb
6c599358-e3b9-453a-9335-57a13de70db1	00000000-0000-0000-0000-00000000000a	2026-08-25	2026-08-26	confirmed	airbnb
6ce323c2-af33-4c2f-92af-3bfccbe9e44f	00000000-0000-0000-0000-00000000000a	2026-08-24	2026-08-25	confirmed	airbnb
6d4e1f0d-1913-417d-8f50-86e28884dd38	00000000-0000-0000-0000-00000000000a	2026-08-23	2026-08-24	confirmed	airbnb
0cf6a105-22a0-4b35-acbe-82ed7b189acb	00000000-0000-0000-0000-00000000000a	2026-08-22	2026-08-23	confirmed	airbnb
376d308c-4ed1-4c63-9245-f3ca3c43477e	00000000-0000-0000-0000-00000000000a	2026-08-21	2026-08-22	confirmed	airbnb
44eb7f2c-14fe-496b-916e-d8ea3cd0e0dc	00000000-0000-0000-0000-00000000000a	2026-08-20	2026-08-21	confirmed	airbnb
7ec28694-f9a4-429c-b398-b6f12f93aaa7	00000000-0000-0000-0000-00000000000a	2026-08-19	2026-08-20	confirmed	airbnb
39e45468-1fea-4ca9-888b-e2ab796178b0	00000000-0000-0000-0000-00000000000a	2026-08-18	2026-08-19	confirmed	airbnb
a9e2c9a1-9aed-4b8c-8b91-05d0ffd2bce6	00000000-0000-0000-0000-00000000000a	2026-08-17	2026-08-18	confirmed	airbnb
f1fcfb08-5ce8-40b1-8959-aba19b06ad81	00000000-0000-0000-0000-00000000000a	2026-08-16	2026-08-17	confirmed	airbnb
f4489e8d-a605-41c6-96ba-2ed9f5495bdb	00000000-0000-0000-0000-00000000000a	2026-08-15	2026-08-16	confirmed	airbnb
92d79d54-9ef8-4073-9014-48a5f26f38db	00000000-0000-0000-0000-00000000000a	2026-08-14	2026-08-15	confirmed	airbnb
95f6f27f-9171-4aa1-b17e-b134ebd6e479	00000000-0000-0000-0000-00000000000a	2026-08-13	2026-08-14	confirmed	airbnb
6f1047fb-7a38-4cb9-9b10-8d9b68971e6d	00000000-0000-0000-0000-00000000000a	2026-08-12	2026-08-13	confirmed	airbnb
ad65cd65-41b2-4c94-a7b9-ad3b3d247461	00000000-0000-0000-0000-00000000000a	2026-08-11	2026-08-12	confirmed	airbnb
359082a9-cb92-43bb-92d6-44f5dd891d81	00000000-0000-0000-0000-00000000000a	2026-08-10	2026-08-11	confirmed	airbnb
f45a69a0-0a21-47bf-b8fd-5e07eb5ddc9b	00000000-0000-0000-0000-00000000000a	2026-08-09	2026-08-10	confirmed	airbnb
48f96d77-7315-4c3b-b0e0-0f359d1629f8	00000000-0000-0000-0000-00000000000a	2026-08-08	2026-08-09	confirmed	airbnb
6e10cefe-56d8-44b3-b9eb-97280acccc17	00000000-0000-0000-0000-00000000000a	2026-08-07	2026-08-08	confirmed	airbnb
34804a03-40f4-40b3-9bef-0a5b318b9c32	00000000-0000-0000-0000-00000000000a	2026-08-06	2026-08-07	confirmed	airbnb
59096966-ef37-4716-8d2a-af2b1494e189	00000000-0000-0000-0000-00000000000a	2026-08-05	2026-08-06	confirmed	airbnb
cdd1f5e1-26f7-4e34-94bd-865748cc989a	00000000-0000-0000-0000-00000000000a	2026-08-04	2026-08-05	confirmed	airbnb
e110cb57-1002-4f81-bef9-fe600a4194cc	00000000-0000-0000-0000-00000000000a	2026-08-03	2026-08-04	confirmed	airbnb
ca417a7f-ea35-46ab-b41f-cb4f086d20b2	00000000-0000-0000-0000-00000000000a	2026-08-02	2026-08-03	confirmed	airbnb
c2718467-6adc-4459-a88d-200dc8687801	00000000-0000-0000-0000-00000000000a	2026-08-01	2026-08-02	confirmed	airbnb
0ce1b6c4-3b58-47f2-89cf-f4398e2b8a0e	00000000-0000-0000-0000-00000000000a	2026-07-31	2026-08-01	confirmed	airbnb
ff93d502-6561-410d-a158-1f0dbd71daa8	00000000-0000-0000-0000-00000000000a	2026-07-30	2026-07-31	confirmed	airbnb
2f0fd362-5bda-40b0-ab2f-a448df0fd2f4	00000000-0000-0000-0000-00000000000a	2026-07-29	2026-07-30	confirmed	airbnb
5cc1a83d-29c1-4680-af9a-a061facba410	00000000-0000-0000-0000-00000000000a	2026-07-28	2026-07-29	confirmed	airbnb
001e72b7-14dc-4272-8540-7f2dd32e686a	00000000-0000-0000-0000-00000000000a	2026-07-27	2026-07-28	confirmed	airbnb
85517a00-202c-4bff-8407-e28456d1c852	00000000-0000-0000-0000-00000000000a	2026-07-26	2026-07-27	confirmed	airbnb
b88dbbac-99b0-4a7b-8a12-18fee7998a3f	00000000-0000-0000-0000-00000000000a	2026-07-25	2026-07-26	confirmed	airbnb
8bf6b855-3e58-48a0-a5e0-a3f5864639c8	00000000-0000-0000-0000-00000000000a	2026-07-24	2026-07-25	confirmed	airbnb
c604bfa9-30e8-4f13-8ff2-f440a490a3f3	00000000-0000-0000-0000-00000000000a	2026-07-23	2026-07-24	confirmed	airbnb
b281268f-700f-4007-974c-b4b9469d93d3	00000000-0000-0000-0000-00000000000a	2026-07-22	2026-07-23	confirmed	airbnb
c7050cb6-9001-42ce-8b07-14f98f70649c	00000000-0000-0000-0000-00000000000a	2026-07-21	2026-07-22	confirmed	airbnb
af755210-93fe-40b3-9c27-6a8737f98c7d	00000000-0000-0000-0000-00000000000a	2026-07-20	2026-07-21	confirmed	airbnb
7e62979e-6146-4739-a6e1-851cf03274cb	00000000-0000-0000-0000-00000000000a	2026-07-19	2026-07-20	confirmed	airbnb
b001f414-9fe9-4433-b09d-55f727bd173f	00000000-0000-0000-0000-00000000000a	2026-07-18	2026-07-19	confirmed	airbnb
2ac7e7eb-4ea1-49e5-b3ff-21d256c8e7d2	00000000-0000-0000-0000-00000000000a	2026-07-17	2026-07-18	confirmed	airbnb
f9fcb8ce-fbd4-4c8e-97c8-fbe929976a26	00000000-0000-0000-0000-00000000000a	2026-07-16	2026-07-17	confirmed	airbnb
6d83207f-8e66-4e29-85aa-0d296352a449	00000000-0000-0000-0000-00000000000a	2026-07-15	2026-07-16	confirmed	airbnb
a2ce71a6-9620-4cf0-a765-7c5a599ca308	00000000-0000-0000-0000-00000000000a	2026-07-14	2026-07-15	confirmed	airbnb
bdf63773-0471-4e79-b421-9b320f037c8d	00000000-0000-0000-0000-00000000000a	2026-07-13	2026-07-14	confirmed	airbnb
fdc367ae-7524-44e5-a2f5-306382b84818	00000000-0000-0000-0000-00000000000a	2026-07-12	2026-07-13	confirmed	airbnb
ff3051cd-419e-4057-a07a-977fc7912568	00000000-0000-0000-0000-00000000000a	2026-07-11	2026-07-12	confirmed	airbnb
e61e4bc8-5285-4418-9ace-ae094a74fd98	00000000-0000-0000-0000-00000000000a	2026-07-10	2026-07-11	confirmed	airbnb
58327ee9-6666-4bb6-bab8-46b73861400a	00000000-0000-0000-0000-00000000000a	2026-07-09	2026-07-10	confirmed	airbnb
baa65195-2299-4ca6-92eb-0aaadb5592ee	00000000-0000-0000-0000-00000000000a	2026-07-08	2026-07-09	confirmed	airbnb
b5696b01-38e6-40da-9a66-1946f202b0bf	00000000-0000-0000-0000-00000000000a	2026-07-07	2026-07-08	confirmed	airbnb
96f803e4-17a8-44e9-af12-59f63ebece3f	00000000-0000-0000-0000-00000000000a	2026-07-06	2026-07-07	confirmed	airbnb
bfebbcb4-d92c-4778-a48a-6382bf53e561	00000000-0000-0000-0000-00000000000a	2026-07-05	2026-07-06	confirmed	airbnb
0e18412c-ba35-4a17-b8a1-6d2c90fd19f4	00000000-0000-0000-0000-00000000000a	2026-07-04	2026-07-05	confirmed	airbnb
24a367a3-236a-4ed3-a28e-9a41f9702adb	00000000-0000-0000-0000-00000000000a	2026-07-03	2026-07-04	confirmed	airbnb
22ddd733-ec6d-4be8-bfe6-a4d766992cc7	00000000-0000-0000-0000-00000000000a	2026-07-02	2026-07-03	confirmed	airbnb
c75ed10f-c707-46aa-b483-2fffba8f7931	00000000-0000-0000-0000-00000000000a	2026-07-01	2026-07-02	confirmed	airbnb
26f05de4-0e4a-4717-85e1-98d9d71e256b	00000000-0000-0000-0000-00000000000a	2026-06-30	2026-07-01	confirmed	airbnb
b541f2a0-bca4-47f1-8105-168378f58154	00000000-0000-0000-0000-00000000000a	2026-06-29	2026-06-30	confirmed	airbnb
9218a3c3-4cff-4bc4-9d97-da8b9d198e3e	00000000-0000-0000-0000-00000000000a	2026-06-28	2026-06-29	confirmed	airbnb
2969bd7e-0f29-42f8-a821-f804196e9848	00000000-0000-0000-0000-00000000000a	2026-06-27	2026-06-28	confirmed	airbnb
ddfede5a-9156-48e7-9f69-97fd73527642	00000000-0000-0000-0000-00000000000a	2026-06-26	2026-06-27	confirmed	airbnb
31832a43-8106-4ee1-9b5f-1e83a3bc1ec3	00000000-0000-0000-0000-00000000000a	2026-06-25	2026-06-26	confirmed	airbnb
cd07e01d-690e-4ce0-834a-d02f0ed364bd	00000000-0000-0000-0000-00000000000a	2026-06-24	2026-06-25	confirmed	airbnb
dfdacd26-2b62-4f62-bbb6-3928ead1442e	00000000-0000-0000-0000-00000000000a	2026-06-23	2026-06-24	confirmed	airbnb
9858d7c9-95a1-4281-8384-88f765580758	00000000-0000-0000-0000-00000000000a	2026-06-22	2026-06-23	confirmed	airbnb
5345be87-87ef-4d2b-a6a3-9549232f2b4d	00000000-0000-0000-0000-00000000000a	2026-06-21	2026-06-22	confirmed	airbnb
5e06c782-9a2d-45ea-a898-0df8a9b6385d	00000000-0000-0000-0000-00000000000a	2026-06-20	2026-06-21	confirmed	airbnb
778393d4-e40b-4b26-819d-5a7c17a631a6	00000000-0000-0000-0000-00000000000a	2026-06-19	2026-06-20	confirmed	airbnb
bcff8d8f-51f2-48e2-a28f-f0d2f5dc2010	00000000-0000-0000-0000-00000000000a	2026-06-18	2026-06-19	confirmed	airbnb
39b2b69d-8200-4880-84e8-e49a12c972ca	00000000-0000-0000-0000-00000000000a	2026-06-17	2026-06-18	confirmed	airbnb
29eb6aa6-0028-4a92-8af9-322324a594e7	00000000-0000-0000-0000-00000000000a	2026-06-16	2026-06-17	confirmed	airbnb
3cfe791d-ff5e-4ae1-833d-b12c3a798406	00000000-0000-0000-0000-00000000000a	2026-06-15	2026-06-16	confirmed	airbnb
21f73dc3-f124-40ca-bb7b-f0b88e015211	00000000-0000-0000-0000-00000000000a	2026-06-14	2026-06-15	confirmed	airbnb
67751b5f-a5b4-4dc1-a430-5f69c5443ce1	00000000-0000-0000-0000-00000000000a	2026-06-13	2026-06-14	confirmed	airbnb
4c566f20-c51d-454e-ab14-40acb79f94e1	00000000-0000-0000-0000-00000000000a	2026-06-12	2026-06-13	confirmed	airbnb
edd5ccc6-66cb-4f33-9157-e9f8f517c60f	00000000-0000-0000-0000-00000000000a	2026-06-11	2026-06-12	confirmed	airbnb
8490e265-892e-42bd-96b9-46f48defe6aa	00000000-0000-0000-0000-00000000000a	2026-06-10	2026-06-11	confirmed	airbnb
816952cc-6f44-4d67-9529-7ee4562ce4d3	00000000-0000-0000-0000-00000000000a	2026-06-09	2026-06-10	confirmed	airbnb
be9200af-c6be-4208-9e99-e71db0cf73f6	00000000-0000-0000-0000-00000000000a	2026-06-08	2026-06-09	confirmed	airbnb
a613f50c-c1dd-4ad0-a1e9-f272428de50b	00000000-0000-0000-0000-00000000000a	2026-06-07	2026-06-08	confirmed	airbnb
f01dad50-7673-46f6-8504-5557a10f5129	00000000-0000-0000-0000-00000000000a	2026-06-06	2026-06-07	confirmed	airbnb
b628fc36-f408-469e-83a6-cf0708b1f2af	00000000-0000-0000-0000-00000000000a	2026-06-05	2026-06-06	confirmed	airbnb
76b2418d-70c6-457b-be6f-3502d1ddf3a8	00000000-0000-0000-0000-00000000000a	2026-06-04	2026-06-05	confirmed	airbnb
53c28421-20e3-4e7d-9d28-abee895e0b38	00000000-0000-0000-0000-00000000000a	2026-06-03	2026-06-04	confirmed	airbnb
88ac6bb5-aff5-48b5-a0b3-bdd7dcc044f0	00000000-0000-0000-0000-00000000000a	2026-06-02	2026-06-03	confirmed	airbnb
d5f92fd8-e2e3-4024-864a-0fe6d142cee4	00000000-0000-0000-0000-00000000000a	2026-06-01	2026-06-02	confirmed	airbnb
ede88bce-b469-49ff-abaf-5053f9802797	00000000-0000-0000-0000-00000000000a	2026-05-31	2026-06-01	confirmed	airbnb
9dd1fef0-54bd-454c-9fc3-da3eb89246d8	00000000-0000-0000-0000-00000000000a	2026-05-30	2026-05-31	confirmed	airbnb
155ef59a-098c-4f4b-bf33-31cd1a81b5e8	00000000-0000-0000-0000-00000000000a	2026-05-29	2026-05-30	confirmed	airbnb
593c1f89-3d70-4282-b7b1-32126ab17e4d	00000000-0000-0000-0000-00000000000a	2026-05-28	2026-05-29	confirmed	airbnb
e50c321b-4e8c-4587-9f0c-3751d58e8061	00000000-0000-0000-0000-00000000000a	2026-05-27	2026-05-28	confirmed	airbnb
aca2fc81-ce9c-4067-8b43-d3af9a7d56b3	00000000-0000-0000-0000-00000000000a	2026-05-26	2026-05-27	confirmed	airbnb
a0fe43b0-e2ef-45d5-9a71-847a854426df	00000000-0000-0000-0000-00000000000a	2026-05-25	2026-05-26	confirmed	airbnb
f0b9d44b-8321-426b-8d98-0815edc88002	00000000-0000-0000-0000-00000000000a	2026-05-24	2026-05-25	confirmed	airbnb
e249dc8d-7b62-4a94-b466-d493734c568b	00000000-0000-0000-0000-00000000000a	2026-05-23	2026-05-24	confirmed	airbnb
a4cb3c36-cb36-497e-bdc7-1bfa60ad38e6	00000000-0000-0000-0000-00000000000a	2026-05-22	2026-05-23	confirmed	airbnb
f24f40cd-437c-438d-b7c1-bf93052dc183	00000000-0000-0000-0000-00000000000a	2026-05-21	2026-05-22	confirmed	airbnb
b0e4e24b-4a12-47b3-b765-027537963778	00000000-0000-0000-0000-00000000000a	2026-05-20	2026-05-21	confirmed	airbnb
b0207576-5864-411c-8ba0-676f803b0357	00000000-0000-0000-0000-00000000000a	2026-05-19	2026-05-20	confirmed	airbnb
c2bf09cf-560a-43ef-b044-17c5e50acb33	00000000-0000-0000-0000-00000000000a	2026-05-18	2026-05-19	confirmed	airbnb
fe4aead8-1d12-4534-8e07-2037b8976c7b	00000000-0000-0000-0000-00000000000a	2026-05-17	2026-05-18	confirmed	airbnb
e32f8e2c-e90e-454e-8078-47c24b946662	00000000-0000-0000-0000-00000000000a	2026-05-16	2026-05-17	confirmed	airbnb
9ca4fd59-517e-4cbf-be05-e9d62211cef9	00000000-0000-0000-0000-00000000000a	2026-05-15	2026-05-16	confirmed	airbnb
e0d0468f-7836-46a3-9da5-18ded05dd13a	00000000-0000-0000-0000-00000000000a	2026-05-14	2026-05-15	confirmed	airbnb
e8597d18-49ef-402f-bd7d-bbf085ab9650	00000000-0000-0000-0000-00000000000a	2026-05-13	2026-05-14	confirmed	airbnb
0d4193c8-454c-4d80-bb4c-4cc87c688fc1	00000000-0000-0000-0000-00000000000a	2026-05-12	2026-05-13	confirmed	airbnb
d16283fc-c378-4221-9c21-da6010af58fc	00000000-0000-0000-0000-00000000000a	2026-05-11	2026-05-12	confirmed	airbnb
e6ea7181-e558-4862-b7ff-11642579a3e7	00000000-0000-0000-0000-00000000000a	2026-05-10	2026-05-11	confirmed	airbnb
ff569ac9-de80-43c3-92a6-643b74155301	00000000-0000-0000-0000-00000000000a	2026-05-09	2026-05-10	confirmed	airbnb
0f37de8f-9d98-4842-a330-dec60ef0d84f	00000000-0000-0000-0000-00000000000a	2026-05-08	2026-05-09	confirmed	airbnb
893315c8-45ec-43fe-a0c9-f2279f8d8ece	00000000-0000-0000-0000-00000000000a	2026-05-07	2026-05-08	confirmed	airbnb
a26896ef-371a-4a8e-a4e6-48d93754d275	00000000-0000-0000-0000-00000000000a	2026-05-06	2026-05-07	confirmed	airbnb
c85cdec2-119f-4b6b-a58f-68027d0cc26c	00000000-0000-0000-0000-00000000000a	2026-05-05	2026-05-06	confirmed	airbnb
35bc4152-6c0a-46c3-a653-aaf40d22b728	00000000-0000-0000-0000-00000000000a	2026-05-04	2026-05-05	confirmed	airbnb
90b8e9fa-7c06-4e69-9948-3984b30e984d	00000000-0000-0000-0000-00000000000a	2026-05-03	2026-05-04	confirmed	airbnb
3974efbc-fb43-48a8-a75e-a38f70c3b0a7	00000000-0000-0000-0000-00000000000a	2026-05-02	2026-05-03	confirmed	airbnb
461687fe-c243-432f-8ea0-c47fd51603c0	00000000-0000-0000-0000-00000000000a	2026-05-01	2026-05-02	confirmed	airbnb
af5d9747-fd94-423e-ab52-1487f7f65a78	00000000-0000-0000-0000-00000000000a	2026-04-30	2026-05-01	confirmed	airbnb
84b75f1a-0536-435a-b5f7-4f330c1306b6	00000000-0000-0000-0000-00000000000a	2026-04-29	2026-04-30	confirmed	airbnb
cdcb7667-b83d-4f19-846f-87449277f1a8	00000000-0000-0000-0000-00000000000a	2026-04-28	2026-04-29	confirmed	airbnb
969c1d04-d1c6-431a-aa51-431f0d61810a	00000000-0000-0000-0000-00000000000a	2026-04-27	2026-04-28	confirmed	airbnb
caf5149d-19a9-43e2-a5d1-005f65e25410	00000000-0000-0000-0000-00000000000a	2026-04-26	2026-04-27	confirmed	airbnb
73acbea3-658d-4a5f-b57b-35c8d11cab9a	00000000-0000-0000-0000-00000000000a	2026-04-25	2026-04-26	confirmed	airbnb
debab756-7113-42db-b78c-fb3ff60d92e2	00000000-0000-0000-0000-00000000000a	2026-04-24	2026-04-25	confirmed	airbnb
1e7f6374-fc76-4657-880c-427b8417b98b	00000000-0000-0000-0000-00000000000a	2026-04-23	2026-04-24	confirmed	airbnb
f2dd270a-c95e-4855-8b3a-e5d641bdbd20	00000000-0000-0000-0000-00000000000a	2026-04-22	2026-04-23	confirmed	airbnb
c9062716-91ac-4f22-9068-062bfec2731b	00000000-0000-0000-0000-00000000000a	2026-04-21	2026-04-22	confirmed	airbnb
3967c0bb-2d72-4a08-8d14-614a64d935c0	00000000-0000-0000-0000-00000000000a	2026-04-20	2026-04-21	confirmed	airbnb
1138eceb-7a36-4e11-9d76-22235bf75fa4	00000000-0000-0000-0000-00000000000a	2026-04-19	2026-04-20	confirmed	airbnb
d681e9c2-3c1b-4263-a3e2-3b0fb5bbdaa7	00000000-0000-0000-0000-00000000000a	2026-04-18	2026-04-19	confirmed	airbnb
1b626564-4534-43ab-b89e-53a34444a1b7	00000000-0000-0000-0000-00000000000a	2026-04-17	2026-04-18	confirmed	airbnb
eb429e69-13b8-407b-9c8d-67402e975396	00000000-0000-0000-0000-00000000000a	2026-04-16	2026-04-17	confirmed	airbnb
5eb3d060-c670-4678-bf63-41dda073c5ca	00000000-0000-0000-0000-00000000000a	2026-04-15	2026-04-16	confirmed	airbnb
6246923b-422d-4c05-bcaa-3911bdf0334c	00000000-0000-0000-0000-00000000000a	2026-04-14	2026-04-15	confirmed	airbnb
cf02e943-3848-4f1b-b263-add89bfc8e69	00000000-0000-0000-0000-00000000000a	2026-04-13	2026-04-14	confirmed	airbnb
3ce790f5-60a9-41cf-a071-892780f8c122	00000000-0000-0000-0000-00000000000a	2026-04-12	2026-04-13	confirmed	airbnb
d536a96c-7b46-498c-9fd9-000cc9468099	00000000-0000-0000-0000-00000000000a	2026-04-11	2026-04-12	confirmed	airbnb
b7ab999e-38e7-45e5-a522-f845aebd0ac6	00000000-0000-0000-0000-00000000000a	2026-04-10	2026-04-11	confirmed	airbnb
62dbf310-7768-4699-bcd0-c3523da20446	00000000-0000-0000-0000-00000000000a	2026-04-09	2026-04-10	confirmed	airbnb
5ff9ab21-d297-4d31-b662-73a1557fe4a1	00000000-0000-0000-0000-00000000000a	2026-04-08	2026-04-09	confirmed	airbnb
16636e1d-7b80-4434-abff-65887df42559	00000000-0000-0000-0000-00000000000a	2026-04-07	2026-04-08	confirmed	airbnb
aa038590-1b39-47bd-be29-2e10bc340f1e	00000000-0000-0000-0000-00000000000a	2026-04-06	2026-04-07	confirmed	airbnb
cf8216c3-2cf9-4e60-bdb1-def2820136fc	00000000-0000-0000-0000-00000000000a	2026-04-05	2026-04-06	confirmed	airbnb
d155f5cb-7daa-4e4e-8b04-e86f1dcec9ec	00000000-0000-0000-0000-00000000000a	2026-04-04	2026-04-05	confirmed	airbnb
f9d15294-b7ae-4d88-8269-48bceec3c8e7	00000000-0000-0000-0000-00000000000a	2026-04-03	2026-04-04	confirmed	airbnb
82f13225-5a9c-4851-94b5-16518d90c5aa	00000000-0000-0000-0000-00000000000a	2026-04-02	2026-04-03	confirmed	airbnb
8d2fa22d-4910-417f-bb90-7a049bd41047	00000000-0000-0000-0000-00000000000a	2026-04-01	2026-04-02	confirmed	airbnb
eda616e9-6d0a-488a-a78e-465a74fa6375	00000000-0000-0000-0000-00000000000a	2026-03-31	2026-04-01	confirmed	airbnb
56b47e11-0e0a-4a2f-b342-0c1553190e6f	00000000-0000-0000-0000-00000000000a	2026-03-30	2026-03-31	confirmed	airbnb
00b559f5-be4e-45e4-b3d6-a25d237eb245	00000000-0000-0000-0000-00000000000a	2026-03-29	2026-03-30	confirmed	airbnb
d03de44c-7161-46a6-861a-be39903a51e2	00000000-0000-0000-0000-00000000000a	2026-03-28	2026-03-29	confirmed	airbnb
3fcade50-890c-4eaf-b661-3807a415b152	00000000-0000-0000-0000-00000000000a	2026-03-27	2026-03-28	confirmed	airbnb
7899e9cb-1641-415d-a7d7-eb6522683384	00000000-0000-0000-0000-00000000000a	2026-03-26	2026-03-27	confirmed	airbnb
bea730d9-d972-432c-aa51-9865c02f652a	00000000-0000-0000-0000-00000000000a	2026-03-25	2026-03-26	confirmed	airbnb
75a2799b-4a99-4e21-843a-d85b92f1078e	00000000-0000-0000-0000-00000000000a	2026-03-24	2026-03-25	confirmed	airbnb
9845f609-28dc-43bf-9345-6d30bfbf5d10	00000000-0000-0000-0000-00000000000a	2026-03-23	2026-03-24	confirmed	airbnb
d82d6b44-67d0-44bc-8609-f604de23c0fe	00000000-0000-0000-0000-00000000000a	2026-03-22	2026-03-23	confirmed	airbnb
9b490f45-6724-467e-92da-c499ff6e9446	00000000-0000-0000-0000-00000000000a	2026-03-21	2026-03-22	confirmed	airbnb
35d0aa53-2fb3-43b4-aefb-9b934504faa0	00000000-0000-0000-0000-00000000000a	2026-03-20	2026-03-21	confirmed	airbnb
7fedad4f-5ba4-4c5c-8465-6c7dfb894163	00000000-0000-0000-0000-00000000000a	2026-03-19	2026-03-20	confirmed	airbnb
786b7834-92ba-44a8-8e62-88c614482175	00000000-0000-0000-0000-00000000000a	2026-03-18	2026-03-19	confirmed	airbnb
84ad0036-4e5a-4722-8f9c-be5bb3801810	00000000-0000-0000-0000-00000000000a	2026-03-17	2026-03-18	confirmed	airbnb
d2555f8b-7cb8-4880-974b-fe3c38dbb2df	00000000-0000-0000-0000-00000000000a	2026-03-16	2026-03-17	confirmed	airbnb
8383c2dc-aa83-4b2a-8583-c8f195505c27	00000000-0000-0000-0000-00000000000a	2026-03-15	2026-03-16	confirmed	airbnb
ed864fff-7d3f-42a5-a256-e0cee72908c4	00000000-0000-0000-0000-00000000000a	2026-03-14	2026-03-15	confirmed	airbnb
f8eb5a8e-d371-423d-94bc-8375aca2eeab	00000000-0000-0000-0000-00000000000a	2026-03-13	2026-03-14	confirmed	airbnb
da9b1d02-9769-482d-b7d1-761b1836c0a6	00000000-0000-0000-0000-00000000000a	2026-03-12	2026-03-13	confirmed	airbnb
9f692979-a9be-45b5-bb9d-172643e0b220	00000000-0000-0000-0000-00000000000a	2026-03-11	2026-03-12	confirmed	airbnb
4d0920ee-af4d-4d7b-a548-aeb0f9fe8a6a	00000000-0000-0000-0000-00000000000a	2026-03-10	2026-03-11	confirmed	airbnb
f850a49b-aad9-4852-9ba8-215983cc0553	00000000-0000-0000-0000-00000000000a	2026-03-09	2026-03-10	confirmed	airbnb
f298b7e4-216f-41ee-bf6b-897fe14fff21	00000000-0000-0000-0000-00000000000a	2026-03-08	2026-03-09	confirmed	airbnb
bd1c1e34-6239-4af0-b88f-a3c6fae1309b	00000000-0000-0000-0000-00000000000a	2026-03-07	2026-03-08	confirmed	airbnb
8c0d292e-9271-4324-a0e8-f920dbd3f489	00000000-0000-0000-0000-00000000000a	2026-03-06	2026-03-07	confirmed	airbnb
f9a86e7d-ecba-4820-a084-59ff28424997	00000000-0000-0000-0000-00000000000a	2026-03-05	2026-03-06	confirmed	airbnb
0d58ff9d-b38d-42e7-ad88-4c4e5e7cfd9b	00000000-0000-0000-0000-00000000000a	2026-03-04	2026-03-05	confirmed	airbnb
6a7dc536-8867-4626-9caa-df978f77958f	00000000-0000-0000-0000-00000000000a	2026-03-03	2026-03-04	confirmed	airbnb
7a619ed5-a867-4cac-88c4-6326bf4327ea	00000000-0000-0000-0000-00000000000a	2026-03-02	2026-03-03	confirmed	airbnb
987b6aa2-8dce-4fcf-90c0-aa766b1fddf1	00000000-0000-0000-0000-00000000000a	2026-03-01	2026-03-02	confirmed	airbnb
4fdcbd34-cb62-421f-a5ea-41ecf586987b	00000000-0000-0000-0000-00000000000a	2026-02-28	2026-03-01	confirmed	airbnb
49772048-2d92-454b-acb3-d1e45b126ae2	00000000-0000-0000-0000-00000000000a	2026-02-27	2026-02-28	confirmed	airbnb
614d9930-b74f-463a-be12-f4af877c0a9e	00000000-0000-0000-0000-00000000000a	2026-02-26	2026-02-27	confirmed	airbnb
86a132ca-af26-47d3-9747-dc9547703d63	00000000-0000-0000-0000-00000000000a	2026-02-25	2026-02-26	confirmed	airbnb
42e1cb86-a685-4983-a6d7-fe49cd593a29	00000000-0000-0000-0000-00000000000a	2026-02-24	2026-02-25	confirmed	airbnb
d28b3045-b222-42db-b8fc-a564073574a9	00000000-0000-0000-0000-00000000000a	2026-02-23	2026-02-24	confirmed	airbnb
624260a8-90e1-4c55-8bfd-b3611057d923	00000000-0000-0000-0000-00000000000a	2026-02-22	2026-02-23	confirmed	airbnb
6023146b-169b-4cd9-aa43-43a74428e385	00000000-0000-0000-0000-00000000000a	2026-02-21	2026-02-22	confirmed	airbnb
fb75ab25-b26b-4fc4-9724-caa24d2ca3b8	00000000-0000-0000-0000-00000000000a	2026-02-20	2026-02-21	confirmed	airbnb
0a238991-7747-4ca7-b854-8e7976c500ee	00000000-0000-0000-0000-00000000000a	2026-02-19	2026-02-20	confirmed	airbnb
1c3de077-d5de-443a-a376-4ed728c57c13	00000000-0000-0000-0000-00000000000a	2026-02-18	2026-02-19	confirmed	airbnb
b6ea4966-4c27-4af4-9b9f-4949694f1b78	00000000-0000-0000-0000-00000000000a	2026-02-17	2026-02-18	confirmed	airbnb
92a4ac0a-aadf-47b7-8162-9452805bb9c1	00000000-0000-0000-0000-00000000000a	2026-02-16	2026-02-17	confirmed	airbnb
1d7dbf14-26e7-49e8-9dee-e3073d623bb0	00000000-0000-0000-0000-00000000000a	2026-02-15	2026-02-16	confirmed	airbnb
4b4a7a15-400d-48ee-99ee-fe99a6fc0313	00000000-0000-0000-0000-00000000000a	2026-02-14	2026-02-15	confirmed	airbnb
6f368fe7-762e-4f29-bbe8-767d688b07d3	00000000-0000-0000-0000-00000000000a	2026-02-13	2026-02-14	confirmed	airbnb
dd739a10-0df3-482f-ae2f-dbf8a6da453d	00000000-0000-0000-0000-00000000000a	2026-02-12	2026-02-13	confirmed	airbnb
ee6b6472-3895-47cb-b000-256255661bb7	00000000-0000-0000-0000-00000000000a	2026-02-11	2026-02-12	confirmed	airbnb
2f26ff51-5349-4a74-a082-0d8a81f792e6	00000000-0000-0000-0000-00000000000a	2026-02-10	2026-02-11	confirmed	airbnb
6e1ad717-9ce6-4604-943d-33fc11ddba47	00000000-0000-0000-0000-00000000000a	2026-02-09	2026-02-10	confirmed	airbnb
0d2292f6-d988-4d21-902c-db7aef740e3e	00000000-0000-0000-0000-00000000000a	2026-02-08	2026-02-09	confirmed	airbnb
4e84d8e7-0dbb-41de-ad22-5f608528e60d	00000000-0000-0000-0000-00000000000a	2026-02-07	2026-02-08	confirmed	airbnb
9827c48b-0899-4b4c-9266-02b9e4e4474e	00000000-0000-0000-0000-00000000000a	2026-02-06	2026-02-07	confirmed	airbnb
35f0071a-9363-45a8-8a5b-b6126b4a92ab	00000000-0000-0000-0000-00000000000a	2026-02-05	2026-02-06	confirmed	airbnb
ed053bd8-501f-4025-8cbb-70d84865b571	00000000-0000-0000-0000-00000000000a	2026-02-04	2026-02-05	confirmed	airbnb
17147aab-9e69-4621-aa5c-65b094561d73	00000000-0000-0000-0000-00000000000a	2026-02-03	2026-02-04	confirmed	airbnb
327ee69e-bcab-4964-8f83-1aee35a6333f	00000000-0000-0000-0000-00000000000a	2026-02-02	2026-02-03	confirmed	airbnb
f3865b73-c60f-4a63-8837-671a984ddcda	00000000-0000-0000-0000-00000000000a	2026-02-01	2026-02-02	confirmed	airbnb
92e7f06f-6942-4615-8ce0-02eb1083afe1	00000000-0000-0000-0000-00000000000a	2026-01-31	2026-02-01	confirmed	airbnb
81ee2717-d2d6-4b37-9125-c6dad7bc4e59	00000000-0000-0000-0000-00000000000a	2026-01-30	2026-01-31	confirmed	airbnb
c8dbfbe0-b25a-42ae-b81e-7cac626586f2	00000000-0000-0000-0000-00000000000a	2026-01-29	2026-01-30	confirmed	airbnb
fb65e836-c72b-4dbb-bbb1-bfb2bc28c696	00000000-0000-0000-0000-00000000000a	2026-01-28	2026-01-29	confirmed	airbnb
bb05e0a8-b779-4afe-81b9-ba9b9ea8d6a0	00000000-0000-0000-0000-00000000000a	2026-01-27	2026-01-28	confirmed	airbnb
7e39f1d3-c065-40d1-b400-3456cfa1af0b	00000000-0000-0000-0000-00000000000a	2026-01-26	2026-01-27	confirmed	airbnb
01700a02-add6-497b-b0d2-e2c8e4b2655f	00000000-0000-0000-0000-00000000000a	2026-01-25	2026-01-26	confirmed	airbnb
c8d5272b-b286-4978-ae38-1cc11fb0fc12	00000000-0000-0000-0000-00000000000a	2026-01-24	2026-01-25	confirmed	airbnb
5d86d79a-1aef-4c9f-813a-6dac14752e56	00000000-0000-0000-0000-00000000000a	2026-01-23	2026-01-24	confirmed	airbnb
98005cc2-0e1b-4a87-9746-98dccc651c7b	00000000-0000-0000-0000-00000000000a	2026-01-22	2026-01-23	confirmed	airbnb
caa5cc4a-4795-4c73-9729-95042149317c	00000000-0000-0000-0000-00000000000a	2026-01-21	2026-01-22	confirmed	airbnb
adf93a02-e927-4512-b1a2-11234a9241d4	00000000-0000-0000-0000-00000000000a	2026-01-20	2026-01-21	confirmed	airbnb
49ee9436-9d32-488b-94ab-2b78087883dc	00000000-0000-0000-0000-00000000000a	2026-01-19	2026-01-20	confirmed	airbnb
c99fd728-7279-4bb5-8202-c6bf51050016	00000000-0000-0000-0000-00000000000a	2026-01-18	2026-01-19	confirmed	airbnb
ce580f43-7701-44ac-abcf-b807fe64caea	00000000-0000-0000-0000-00000000000a	2026-01-17	2026-01-18	confirmed	airbnb
62ebb1d2-0b3a-4ee1-830f-39f87420f0d2	00000000-0000-0000-0000-00000000000a	2026-01-16	2026-01-17	confirmed	airbnb
3d754c9b-cf2a-412d-b37f-65397e67c748	00000000-0000-0000-0000-00000000000a	2026-01-15	2026-01-16	confirmed	airbnb
79f42290-9865-46d0-b1d7-1e4c1396a526	00000000-0000-0000-0000-00000000000a	2026-01-14	2026-01-15	confirmed	airbnb
14a54844-9e52-4e64-a868-02573dbf0f8e	00000000-0000-0000-0000-00000000000a	2026-01-13	2026-01-14	confirmed	airbnb
dbdc7157-6eb2-469d-92fa-401bca8bdc3a	00000000-0000-0000-0000-00000000000a	2026-01-12	2026-01-13	confirmed	airbnb
5d9afe05-a5e0-42c8-9be3-adf46f4843e4	00000000-0000-0000-0000-00000000000a	2026-01-11	2026-01-12	confirmed	airbnb
28da3ff1-a395-46fd-a514-4fdd9b47eeee	00000000-0000-0000-0000-00000000000a	2026-01-10	2026-01-11	confirmed	airbnb
210f5823-1fc5-4174-a3b6-40ead558d3b2	00000000-0000-0000-0000-00000000000a	2026-01-09	2026-01-10	confirmed	airbnb
7ef5c164-5b5d-4f8c-826c-671668085f18	00000000-0000-0000-0000-00000000000a	2026-01-08	2026-01-09	confirmed	airbnb
878e37ed-5503-4161-b38b-ec8ee2b6177f	00000000-0000-0000-0000-00000000000a	2026-01-07	2026-01-08	confirmed	airbnb
e9d1435c-a3e3-4c3c-b114-b6fadd249d04	00000000-0000-0000-0000-00000000000a	2026-01-06	2026-01-07	confirmed	airbnb
a2430dde-309c-4c5f-ac99-3092c528be62	00000000-0000-0000-0000-00000000000a	2026-01-05	2026-01-06	confirmed	airbnb
357dea1b-974e-4f16-bab0-604c134c5f11	00000000-0000-0000-0000-00000000000a	2026-01-04	2026-01-05	confirmed	airbnb
cdedc940-55d1-4fc3-b057-7beff64ce7fe	00000000-0000-0000-0000-00000000000a	2026-01-03	2026-01-04	confirmed	airbnb
3ca1fe92-77be-4ad4-acc0-e62c8db74aea	00000000-0000-0000-0000-00000000000a	2026-01-02	2026-01-03	confirmed	airbnb
31a4768e-ee09-48ca-9215-a5c1e7f416c3	00000000-0000-0000-0000-00000000000a	2026-01-01	2026-01-02	confirmed	airbnb
2e546017-f59a-4b35-9411-a6eebb1cbebc	00000000-0000-0000-0000-00000000000a	2025-12-31	2026-01-01	confirmed	airbnb
46f17c24-f850-4298-993b-9e3618378bb0	00000000-0000-0000-0000-00000000000a	2025-12-30	2025-12-31	confirmed	airbnb
c0d89515-4406-42c5-8906-a6855a57314b	00000000-0000-0000-0000-00000000000a	2025-12-29	2025-12-30	confirmed	airbnb
be4b3da7-8b42-4f76-8773-bd4321d01920	00000000-0000-0000-0000-00000000000a	2025-12-28	2025-12-29	confirmed	airbnb
9664d13f-9169-4d8d-b303-c0f72aaed3f1	00000000-0000-0000-0000-00000000000a	2025-12-27	2025-12-28	confirmed	airbnb
16e6d6fe-4439-4001-b417-22fcbd005ecc	00000000-0000-0000-0000-00000000000a	2025-12-26	2025-12-27	confirmed	airbnb
346e08ec-b4bc-4804-baaa-46f38bb94365	00000000-0000-0000-0000-00000000000a	2025-12-25	2025-12-26	confirmed	airbnb
6cf45312-0338-415a-b3be-29855184ed66	00000000-0000-0000-0000-00000000000a	2025-12-24	2025-12-25	confirmed	airbnb
eeff9db2-756e-445b-9871-2150191bb4ce	00000000-0000-0000-0000-00000000000a	2025-12-23	2025-12-24	confirmed	airbnb
8f1420ae-e1d5-4bae-a819-45030f0a0890	00000000-0000-0000-0000-00000000000a	2025-12-22	2025-12-23	confirmed	airbnb
2443b349-315a-47cb-8c6c-01ba1afe6b71	00000000-0000-0000-0000-00000000000a	2025-12-21	2025-12-22	confirmed	airbnb
b47a34a2-0580-4e93-869e-763d54102a08	00000000-0000-0000-0000-00000000000a	2025-12-20	2025-12-21	confirmed	airbnb
6fc8cc6b-719e-4402-be33-bbd91d813e52	00000000-0000-0000-0000-00000000000a	2025-12-19	2025-12-20	confirmed	airbnb
a6010adb-4a97-4971-8b65-bb04c58ea548	00000000-0000-0000-0000-00000000000a	2025-12-18	2025-12-19	confirmed	airbnb
6689272b-f1ea-4836-b502-658087a8febe	00000000-0000-0000-0000-00000000000a	2025-12-17	2025-12-18	confirmed	airbnb
90d0ae71-b604-40f7-9131-5797e4858403	00000000-0000-0000-0000-00000000000a	2025-12-16	2025-12-17	confirmed	airbnb
dd536fb9-15b7-4429-a648-1caf38621e49	00000000-0000-0000-0000-00000000000a	2025-12-15	2025-12-16	confirmed	airbnb
f27c8c35-7438-45d7-9af6-9170765f57b9	00000000-0000-0000-0000-00000000000a	2025-12-14	2025-12-15	confirmed	airbnb
9a96f6aa-232f-4d04-8f77-5d8eebb11b8c	00000000-0000-0000-0000-00000000000a	2025-12-13	2025-12-14	confirmed	airbnb
822fee35-88c4-4263-8b58-3d3f84338b4b	00000000-0000-0000-0000-00000000000a	2025-12-12	2025-12-13	confirmed	airbnb
8567992c-8a31-43a6-b833-701827ef7c08	00000000-0000-0000-0000-00000000000a	2025-12-11	2025-12-12	confirmed	airbnb
72616231-4ed0-4127-9457-f9177b7f8326	00000000-0000-0000-0000-00000000000a	2025-12-10	2025-12-11	confirmed	airbnb
df6decf4-e346-4a92-899f-5ff0e98accdd	00000000-0000-0000-0000-00000000000a	2025-12-09	2025-12-10	confirmed	airbnb
62b34911-9047-465f-930b-b5f25b5e8f03	00000000-0000-0000-0000-00000000000a	2025-12-08	2025-12-09	confirmed	airbnb
8707ea5e-eed4-4cc8-ac5d-d826324507d9	00000000-0000-0000-0000-00000000000a	2025-12-07	2025-12-08	confirmed	airbnb
ea9c5e26-20b4-4dc4-83ff-c635350911e1	00000000-0000-0000-0000-00000000000a	2025-12-06	2025-12-07	confirmed	airbnb
9bb40f7f-c42d-412f-aec9-10c1c3430a40	00000000-0000-0000-0000-00000000000a	2025-12-05	2025-12-06	confirmed	airbnb
439506dc-d37c-45e6-a821-1f14ee63146a	00000000-0000-0000-0000-00000000000a	2025-12-04	2025-12-05	confirmed	airbnb
5da947ac-1021-4293-bfed-b58cde65a6c1	00000000-0000-0000-0000-00000000000a	2025-12-03	2025-12-04	confirmed	airbnb
f237f01f-2b48-40ee-ba38-dae05a72cec5	00000000-0000-0000-0000-00000000000a	2025-12-02	2025-12-03	confirmed	airbnb
08f91314-57e3-4238-8e63-57b94eef5d9e	00000000-0000-0000-0000-00000000000a	2025-12-01	2025-12-02	confirmed	airbnb
2776696e-8cfe-49b0-a5e7-85f46ec3ca49	00000000-0000-0000-0000-00000000000a	2025-11-30	2025-12-01	confirmed	airbnb
b79ed884-ae08-4928-ae0e-3f77b5b90b6b	00000000-0000-0000-0000-00000000000a	2025-11-29	2025-11-30	confirmed	airbnb
3e131995-0ab6-4ac9-a603-399b690982a1	00000000-0000-0000-0000-00000000000a	2025-11-28	2025-11-29	confirmed	airbnb
191679bb-8d53-4928-aed9-464ffa137cd7	00000000-0000-0000-0000-00000000000a	2025-11-27	2025-11-28	confirmed	airbnb
885bc155-b3c0-4d30-9ea2-7504d1b6a839	00000000-0000-0000-0000-00000000000a	2025-11-26	2025-11-27	confirmed	airbnb
d556a1e2-c6e3-42e1-9123-fdf56c7077dd	00000000-0000-0000-0000-00000000000a	2025-11-25	2025-11-26	confirmed	airbnb
8e5b697e-6c40-4bab-8489-ca09751792a4	00000000-0000-0000-0000-00000000000a	2025-11-24	2025-11-25	confirmed	airbnb
35ffaccf-ab47-4bcf-be5c-e1628d5fe2dc	00000000-0000-0000-0000-00000000000a	2025-11-23	2025-11-24	confirmed	airbnb
fad89ad7-feae-4f3c-9ea0-f38e0f4ccb6a	00000000-0000-0000-0000-00000000000a	2025-11-22	2025-11-23	confirmed	airbnb
b611bdd5-85e9-4289-80c1-472d4ab8f3bc	00000000-0000-0000-0000-00000000000a	2025-11-21	2025-11-22	confirmed	airbnb
a1d12469-7a5b-4070-a08c-1b5ff34c6046	00000000-0000-0000-0000-00000000000a	2025-11-20	2025-11-21	confirmed	airbnb
5465f554-8de4-4e44-b166-102c26ccbc11	00000000-0000-0000-0000-00000000000a	2025-11-19	2025-11-20	confirmed	airbnb
e24a006f-5bbc-4e73-8a56-5e9bb9f6908a	00000000-0000-0000-0000-00000000000a	2025-11-18	2025-11-19	confirmed	airbnb
c3f0fef8-61c6-4350-9ff0-5b643dc9c10f	00000000-0000-0000-0000-00000000000a	2025-11-17	2025-11-18	confirmed	airbnb
ebf7d85a-78de-44c6-9728-591f187fedfa	00000000-0000-0000-0000-00000000000a	2025-11-16	2025-11-17	confirmed	airbnb
39e808a7-ef92-49bb-a6ce-3a0da435806c	00000000-0000-0000-0000-00000000000a	2025-11-15	2025-11-16	confirmed	airbnb
7f293bed-8d64-4f19-b426-83eb62aa8f6e	00000000-0000-0000-0000-00000000000a	2025-11-14	2025-11-15	confirmed	airbnb
872666a5-85ce-4c12-93f0-e1b51a6575dc	00000000-0000-0000-0000-00000000000a	2025-11-13	2025-11-14	confirmed	airbnb
3a9d6c22-8099-40cf-85a0-965f9e84e36e	00000000-0000-0000-0000-00000000000a	2025-11-12	2025-11-13	confirmed	airbnb
f73871c6-b4bb-413a-a0e1-e77a9ef6d86e	00000000-0000-0000-0000-00000000000a	2025-11-11	2025-11-12	confirmed	airbnb
e4a9ef72-afd0-4d20-830d-d6f4d9e49c00	00000000-0000-0000-0000-00000000000a	2025-11-10	2025-11-11	confirmed	airbnb
0a209892-a59a-4227-b897-590fcd129466	00000000-0000-0000-0000-00000000000a	2025-11-09	2025-11-10	confirmed	airbnb
3b1b578d-664d-446b-9a41-3a3830428db9	00000000-0000-0000-0000-00000000000a	2025-11-08	2025-11-09	confirmed	airbnb
891573d1-6217-4ce2-8046-84f76d92e2e5	00000000-0000-0000-0000-00000000000a	2025-11-07	2025-11-08	confirmed	airbnb
85ead26b-8f03-46b7-87c4-0b5170976ab8	00000000-0000-0000-0000-00000000000a	2025-11-06	2025-11-07	confirmed	airbnb
0721e28a-1060-489d-b7c4-1909729bae46	00000000-0000-0000-0000-00000000000a	2025-11-05	2025-11-06	confirmed	airbnb
c94de408-367e-434e-9360-3e008c10f1b7	00000000-0000-0000-0000-00000000000a	2025-11-04	2025-11-05	confirmed	airbnb
a37bcc3e-a320-4ff4-b47b-a23cb17fc99c	00000000-0000-0000-0000-00000000000a	2025-11-03	2025-11-04	confirmed	airbnb
a2d30839-c638-4f8e-bd6c-217fc68b98b6	00000000-0000-0000-0000-00000000000a	2025-11-02	2025-11-03	confirmed	airbnb
98b094fa-9ac1-4ddd-89cb-9c8c0d20ac7f	00000000-0000-0000-0000-00000000000a	2025-11-01	2025-11-02	confirmed	airbnb
430029a6-7a9b-4db9-ac40-de85d417f6cb	00000000-0000-0000-0000-00000000000a	2025-10-31	2025-11-01	confirmed	airbnb
11e19ac6-8f9b-4427-a1ec-c66d2695de1e	00000000-0000-0000-0000-00000000000a	2025-10-30	2025-10-31	confirmed	airbnb
d5632c5c-d85b-44d4-bd22-4b93f196bf91	00000000-0000-0000-0000-00000000000a	2025-10-29	2025-10-30	confirmed	airbnb
c646dbd6-f363-4288-ba39-e14eaa998e99	00000000-0000-0000-0000-00000000000a	2025-10-28	2025-10-29	confirmed	airbnb
32ac59aa-e6ff-4539-bdbe-0298646b5391	00000000-0000-0000-0000-00000000000a	2025-10-27	2025-10-28	confirmed	airbnb
47d21db7-f937-4de8-8d85-b303b34367c1	00000000-0000-0000-0000-00000000000a	2025-10-26	2025-10-27	confirmed	airbnb
50380879-a8e0-4145-b3aa-f4e45ea5f18e	00000000-0000-0000-0000-00000000000a	2025-10-25	2025-10-26	confirmed	airbnb
aafc4785-5d2c-452e-8081-e99c5ca995f1	00000000-0000-0000-0000-00000000000a	2025-10-24	2025-10-25	confirmed	airbnb
9ec977c3-9dfe-478d-9567-01f19b179be1	00000000-0000-0000-0000-00000000000a	2025-10-23	2025-10-24	confirmed	airbnb
5c891d80-79ad-40da-a304-1ac1a1f02cc9	00000000-0000-0000-0000-00000000000a	2025-10-22	2025-10-23	confirmed	airbnb
e5fdcbcb-df89-4833-8ced-ce2eda568314	00000000-0000-0000-0000-00000000000a	2025-10-21	2025-10-22	confirmed	airbnb
ec0db67d-c07d-4dd1-9fb1-6c27c7390251	00000000-0000-0000-0000-00000000000a	2025-10-20	2025-10-21	confirmed	airbnb
5850c5a6-ab91-4f20-aff4-9f3dd1a74532	00000000-0000-0000-0000-00000000000a	2025-10-19	2025-10-20	confirmed	airbnb
4031e154-0bc9-4674-8e69-ff4ba57ce22e	00000000-0000-0000-0000-00000000000a	2025-10-18	2025-10-19	confirmed	airbnb
20055e45-9a07-4cb2-8823-7874c601b677	00000000-0000-0000-0000-00000000000a	2025-10-17	2025-10-18	confirmed	airbnb
b36cfa60-7045-480c-b275-89177c9224db	00000000-0000-0000-0000-00000000000a	2025-10-16	2025-10-17	confirmed	airbnb
9a8ac365-dfeb-41b6-9707-a58667f6a716	00000000-0000-0000-0000-00000000000a	2025-10-15	2025-10-16	confirmed	airbnb
895ee801-53ca-4816-aa0b-e1875020ffe0	00000000-0000-0000-0000-00000000000a	2025-10-14	2025-10-15	confirmed	airbnb
af989cf4-17a1-46c2-b581-4c13e68507d9	00000000-0000-0000-0000-00000000000a	2025-10-13	2025-10-14	confirmed	airbnb
1e9496c3-ee62-4c58-8735-5ab55dbab73c	00000000-0000-0000-0000-00000000000a	2025-10-12	2025-10-13	confirmed	airbnb
ef44a8af-ed9d-4173-a7ad-dbe82600d2ab	00000000-0000-0000-0000-00000000000a	2025-10-11	2025-10-12	confirmed	airbnb
776ad619-cfdc-45ea-acb7-0ac748524d96	00000000-0000-0000-0000-00000000000a	2025-10-10	2025-10-11	confirmed	airbnb
a7bca97e-68eb-4bea-b572-b22cc1c1c472	00000000-0000-0000-0000-00000000000a	2025-10-09	2025-10-10	confirmed	airbnb
1a670170-4f9d-446f-b69a-18b6ccda5485	00000000-0000-0000-0000-00000000000a	2025-10-08	2025-10-09	confirmed	airbnb
10721a57-6939-4344-843b-53eb76621770	00000000-0000-0000-0000-00000000000a	2025-10-07	2025-10-08	confirmed	airbnb
ceffc166-acaf-4876-ac9e-d038bb02e2df	00000000-0000-0000-0000-00000000000a	2025-10-06	2025-10-07	confirmed	airbnb
bc513388-7b43-461f-b59a-ed2badede17e	00000000-0000-0000-0000-00000000000a	2025-10-05	2025-10-06	confirmed	airbnb
2e375dd2-3b78-45f9-aa54-d7672c29717c	00000000-0000-0000-0000-00000000000a	2025-10-04	2025-10-05	confirmed	airbnb
0a8f6fd0-f642-474c-be0d-f2c83df9c120	00000000-0000-0000-0000-00000000000a	2025-10-03	2025-10-04	confirmed	airbnb
c36f5aa3-69e2-4370-a9f8-3238334f7226	00000000-0000-0000-0000-00000000000a	2025-10-02	2025-10-03	confirmed	airbnb
202c7bd9-1d1b-4ef4-bebc-1cb5ce238d11	00000000-0000-0000-0000-00000000000a	2025-10-01	2025-10-02	confirmed	airbnb
93252e84-a5ad-4dde-81b8-17acf2c68f8b	00000000-0000-0000-0000-00000000000a	2025-09-30	2025-10-01	confirmed	airbnb
e95c1d19-1aa0-4377-9c7c-af3610c995bb	00000000-0000-0000-0000-00000000000a	2025-09-29	2025-09-30	confirmed	airbnb
491f5236-86e9-4038-9c76-74e35c445d0c	00000000-0000-0000-0000-00000000000a	2025-09-28	2025-09-29	confirmed	airbnb
3648356d-4c20-4ca5-b707-e61530bfadbb	00000000-0000-0000-0000-00000000000a	2025-09-27	2025-09-28	confirmed	airbnb
460c837c-3a79-49d1-8728-8d9c7deb3535	00000000-0000-0000-0000-00000000000a	2025-09-26	2025-09-27	confirmed	airbnb
44d0829b-83fe-4847-8fe1-60cace9ef8f7	00000000-0000-0000-0000-00000000000a	2025-09-25	2025-09-26	confirmed	airbnb
8f0c96f3-21a8-4e31-8687-a303e58aa5ce	00000000-0000-0000-0000-00000000000a	2025-09-24	2025-09-25	confirmed	airbnb
63f788d4-a779-48a0-aa3e-46a0e85ce21a	00000000-0000-0000-0000-00000000000a	2025-09-23	2025-09-24	confirmed	airbnb
21032b07-639b-4491-a077-8ac440b24112	00000000-0000-0000-0000-00000000000a	2025-09-22	2025-09-23	confirmed	airbnb
c9ba04c9-dbc7-4f3a-bc07-52bc7442f6a6	00000000-0000-0000-0000-00000000000a	2025-09-21	2025-09-22	confirmed	airbnb
f51996ec-88f0-4c5d-ab79-04639c38543d	00000000-0000-0000-0000-00000000000a	2025-09-20	2025-09-21	confirmed	airbnb
f84d0da5-c36c-407a-80be-3ab061a17154	00000000-0000-0000-0000-00000000000a	2025-09-19	2025-09-20	confirmed	airbnb
8b0ccb62-85d5-4dd2-aec6-ff84a582371a	00000000-0000-0000-0000-00000000000a	2025-09-18	2025-09-19	confirmed	airbnb
c0afb6d8-ff5c-4509-bf5e-f24149d63ad3	00000000-0000-0000-0000-00000000000a	2025-09-17	2025-09-18	confirmed	airbnb
8b8232f9-a621-4aba-a451-3326a2212a75	00000000-0000-0000-0000-00000000000a	2025-09-16	2025-09-17	confirmed	airbnb
f1324e5c-e2cb-4ee3-87ba-7530acfee30b	00000000-0000-0000-0000-00000000000a	2025-09-15	2025-09-16	confirmed	airbnb
5896d5c5-885b-47fc-a5e2-5cce8424461b	00000000-0000-0000-0000-00000000000a	2025-09-14	2025-09-15	confirmed	airbnb
fb113956-450b-47d9-81e1-1e59695f6aec	00000000-0000-0000-0000-00000000000a	2025-09-13	2025-09-14	confirmed	airbnb
5ad90abe-a4a2-4d2a-a11e-aef4e10d928b	00000000-0000-0000-0000-00000000000a	2025-09-12	2025-09-13	confirmed	airbnb
2a54a52f-68c1-4802-afba-f7cdfaffec53	00000000-0000-0000-0000-00000000000a	2025-09-11	2025-09-12	confirmed	airbnb
364224dc-be1c-41f5-8de3-620a0b611a32	00000000-0000-0000-0000-00000000000a	2025-09-10	2025-09-11	confirmed	airbnb
8369aaf9-8299-404b-917c-a5159fa5b0cf	00000000-0000-0000-0000-00000000000a	2025-09-09	2025-09-10	confirmed	airbnb
68cffca5-590a-4a2a-a1c5-1d0b1b182b14	00000000-0000-0000-0000-00000000000a	2025-09-08	2025-09-09	confirmed	airbnb
f7dc45e9-0410-4925-b107-afb825c3c99c	00000000-0000-0000-0000-00000000000a	2025-09-07	2025-09-08	confirmed	airbnb
6142191d-f88f-45b6-98f3-64c82383ba67	00000000-0000-0000-0000-00000000000a	2025-09-06	2025-09-07	confirmed	airbnb
6c8d16fc-b334-4ff1-82f8-445acb1450a6	00000000-0000-0000-0000-00000000000a	2025-09-05	2025-09-06	confirmed	airbnb
304d77cb-1f18-4f10-9e6d-4326bada0da8	00000000-0000-0000-0000-00000000000a	2025-09-04	2025-09-05	confirmed	airbnb
c3a492d0-a1ad-46b5-b7c0-f8a3f428987e	00000000-0000-0000-0000-00000000000a	2025-09-03	2025-09-04	confirmed	airbnb
abfc121e-5d72-43d9-862e-246e5c2c8817	00000000-0000-0000-0000-00000000000a	2025-09-02	2025-09-03	confirmed	airbnb
11e1ca17-11fd-480d-b751-66d4204d4236	00000000-0000-0000-0000-00000000000a	2025-09-01	2025-09-02	confirmed	airbnb
90beee5a-0094-4c65-a590-1f8e197401a7	00000000-0000-0000-0000-00000000000a	2025-08-31	2025-09-01	confirmed	airbnb
a1693c3b-9133-4676-97aa-23b8acf37731	00000000-0000-0000-0000-00000000000a	2025-08-30	2025-08-31	confirmed	airbnb
dbe896e4-c379-43e8-94e2-2b4576cb69c3	00000000-0000-0000-0000-00000000000a	2025-08-29	2025-08-30	confirmed	airbnb
1cae76c6-0e81-45c1-b42c-0263bab9ab43	00000000-0000-0000-0000-00000000000a	2025-08-28	2025-08-29	confirmed	airbnb
fa302f3b-7e83-4f0b-8d16-c7b078c67b30	00000000-0000-0000-0000-00000000000a	2025-08-27	2025-08-28	confirmed	airbnb
e11235d3-26d8-4ca8-b9ff-26902f6049d4	00000000-0000-0000-0000-00000000000a	2025-08-26	2025-08-27	confirmed	airbnb
c3e6c6bf-04e9-4563-b820-1b19f1a4a437	00000000-0000-0000-0000-00000000000a	2025-08-25	2025-08-26	confirmed	airbnb
eb6ecb16-6ce8-4b24-9aa1-1ebeba69f345	00000000-0000-0000-0000-00000000000a	2025-08-24	2025-08-25	confirmed	airbnb
f59dd157-7cb3-4d3e-8771-80158e24755a	00000000-0000-0000-0000-00000000000a	2025-08-23	2025-08-24	confirmed	airbnb
59c2c479-826d-4062-8a93-a702acdcc6de	00000000-0000-0000-0000-00000000000a	2025-08-22	2025-08-23	confirmed	airbnb
61c01a3a-f95b-47a6-b189-fe6f414f5fbc	00000000-0000-0000-0000-00000000000a	2025-08-21	2025-08-22	confirmed	airbnb
96c18b1a-7f2d-4998-a178-82fb2d7b1b37	00000000-0000-0000-0000-00000000000a	2025-08-20	2025-08-21	confirmed	airbnb
a44bf651-f119-4821-a9d2-b92b1d95bf23	00000000-0000-0000-0000-00000000000a	2025-08-19	2025-08-20	confirmed	airbnb
1883d542-5c28-4946-8139-e923c61b51fe	00000000-0000-0000-0000-00000000000a	2025-08-18	2025-08-19	confirmed	airbnb
e4a4b802-8a64-45fd-8d34-89f1429957ec	00000000-0000-0000-0000-00000000000a	2025-08-17	2025-08-18	confirmed	airbnb
aac41338-8720-4a44-baf4-7e7ac59e46df	00000000-0000-0000-0000-00000000000a	2025-08-16	2025-08-17	confirmed	airbnb
344e2512-10cc-4227-bd21-b7d2cd36e630	00000000-0000-0000-0000-00000000000a	2025-08-15	2025-08-16	confirmed	airbnb
891b48a8-797a-4dc6-a2e3-fdae08b4fe04	00000000-0000-0000-0000-00000000000a	2025-08-14	2025-08-15	confirmed	airbnb
7d731936-3509-4f98-a678-e5d58821b9ee	00000000-0000-0000-0000-00000000000a	2025-08-13	2025-08-14	confirmed	airbnb
ace77406-d759-400f-9818-d13692a00b17	00000000-0000-0000-0000-00000000000a	2025-08-12	2025-08-13	confirmed	airbnb
7adeaac9-12d9-4461-92e4-cd5468f7f403	00000000-0000-0000-0000-00000000000a	2025-08-11	2025-08-12	confirmed	airbnb
ad435a54-f271-4bd5-8799-c03aa297f8f2	00000000-0000-0000-0000-00000000000a	2025-08-10	2025-08-11	confirmed	airbnb
145acc7f-9d8e-4c8b-84ca-2acaadc3c069	00000000-0000-0000-0000-00000000000a	2025-08-09	2025-08-10	confirmed	airbnb
1491b154-1e06-46b4-aa16-c7c62427db4b	00000000-0000-0000-0000-00000000000a	2025-08-08	2025-08-09	confirmed	airbnb
6794b96d-0046-437d-afda-5c21124d561d	00000000-0000-0000-0000-00000000000a	2025-08-07	2025-08-08	confirmed	airbnb
cde89aa9-f2ed-488f-a825-0226bfffe4f2	00000000-0000-0000-0000-00000000000a	2025-08-06	2025-08-07	confirmed	airbnb
688261c4-263f-414f-ad5b-2f9ce86b5d68	00000000-0000-0000-0000-00000000000a	2025-08-05	2025-08-06	confirmed	airbnb
1e362231-57d6-4bc0-ad45-64fc8145f60a	00000000-0000-0000-0000-00000000000a	2025-08-04	2025-08-05	confirmed	airbnb
7c01c4bf-b1cc-471f-9000-1d1d10857155	00000000-0000-0000-0000-00000000000a	2025-08-03	2025-08-04	confirmed	airbnb
421a364c-ea24-498a-a56c-9b360af9e921	00000000-0000-0000-0000-00000000000a	2025-08-02	2025-08-03	confirmed	airbnb
7e7e859f-d3eb-4858-8369-fc11bf3022c6	00000000-0000-0000-0000-00000000000a	2025-08-01	2025-08-02	confirmed	airbnb
24c0b78a-95dd-4c39-ba6c-b84f3360a182	00000000-0000-0000-0000-00000000000a	2025-07-31	2025-08-01	confirmed	airbnb
a8116163-c734-4cb2-9080-031f6732b622	00000000-0000-0000-0000-00000000000a	2025-07-30	2025-07-31	confirmed	airbnb
6202755e-cb7c-4a87-a7fc-f8b4295fb91e	00000000-0000-0000-0000-00000000000a	2025-07-29	2025-07-30	confirmed	airbnb
3eada627-e811-4a70-80d0-1923a8b04771	00000000-0000-0000-0000-00000000000a	2025-07-28	2025-07-29	confirmed	airbnb
d9672a7c-c4c8-45de-b3cf-43f86b3e712c	00000000-0000-0000-0000-00000000000a	2025-07-27	2025-07-28	confirmed	airbnb
1d64ffc8-15b9-4d04-baeb-a0510d623e45	00000000-0000-0000-0000-00000000000a	2025-07-26	2025-07-27	confirmed	airbnb
cdb7ec9f-b5e8-4cf1-bfc1-975298287f38	00000000-0000-0000-0000-00000000000a	2025-07-25	2025-07-26	confirmed	airbnb
e6f39f21-cf1f-4441-a4a4-a8ae3dbfb9d0	00000000-0000-0000-0000-00000000000a	2025-07-24	2025-07-25	confirmed	airbnb
7582fe29-a48d-4c9c-b21a-91772a9826b9	00000000-0000-0000-0000-00000000000a	2025-07-23	2025-07-24	confirmed	airbnb
b21e7e07-88bb-4d4f-8d40-b94580990853	00000000-0000-0000-0000-00000000000a	2025-07-22	2025-07-23	confirmed	airbnb
2ddd2d40-b333-408c-8444-c11fe2afb006	00000000-0000-0000-0000-00000000000a	2025-07-21	2025-07-22	confirmed	airbnb
ea8af552-9f9f-4034-82a9-7e431c5d3716	00000000-0000-0000-0000-00000000000a	2025-07-20	2025-07-21	confirmed	airbnb
e635b6b6-a9b9-467d-889f-9e4cee3c4a20	00000000-0000-0000-0000-00000000000a	2025-07-19	2025-07-20	confirmed	airbnb
8e67a2a3-b27a-4bf0-9fdb-26a20b61c425	00000000-0000-0000-0000-00000000000a	2025-07-18	2025-07-19	confirmed	airbnb
9c9e516b-008c-4488-8b54-607916794b00	00000000-0000-0000-0000-00000000000a	2025-07-17	2025-07-18	confirmed	airbnb
e86ce521-bdce-4363-b9d8-7c81f086ea82	00000000-0000-0000-0000-00000000000a	2025-07-16	2025-07-17	confirmed	airbnb
119bc416-0c74-43a2-8a1f-e0be2802a646	00000000-0000-0000-0000-00000000000a	2025-07-15	2025-07-16	confirmed	airbnb
3abf3caa-1160-4491-9d24-13c7e2a1dba5	00000000-0000-0000-0000-00000000000a	2025-07-14	2025-07-15	confirmed	airbnb
37d872ad-6d5e-4f56-9dcc-70eb79acb946	00000000-0000-0000-0000-00000000000a	2025-07-13	2025-07-14	confirmed	airbnb
8dc51835-101b-42d9-86bc-101db63bc684	00000000-0000-0000-0000-00000000000a	2025-07-12	2025-07-13	confirmed	airbnb
9c088f63-fe06-47f9-aa0a-c491a2cb2419	00000000-0000-0000-0000-00000000000a	2025-07-11	2025-07-12	confirmed	airbnb
16c61916-0278-4962-97c7-7936dfc86271	00000000-0000-0000-0000-00000000000a	2025-07-10	2025-07-11	confirmed	airbnb
2021aea5-5219-4038-bbc1-4d28d626a932	00000000-0000-0000-0000-00000000000a	2025-07-09	2025-07-10	confirmed	airbnb
0d0a9177-0566-4474-93c3-1651af8844b9	00000000-0000-0000-0000-00000000000a	2025-07-08	2025-07-09	confirmed	airbnb
da3dcdad-18b0-46e0-a935-393296057a2f	00000000-0000-0000-0000-00000000000a	2025-07-07	2025-07-08	confirmed	airbnb
22d73521-f409-4e93-a824-647ea28a3e54	00000000-0000-0000-0000-00000000000a	2025-07-06	2025-07-07	confirmed	airbnb
4efda94e-50ef-4c13-ba4c-5380a8b021e6	00000000-0000-0000-0000-00000000000a	2025-07-05	2025-07-06	confirmed	airbnb
39c2a2db-e05f-4997-b3d1-f0e5b20dfc46	00000000-0000-0000-0000-00000000000a	2025-07-04	2025-07-05	confirmed	airbnb
dae54587-ab39-49b0-9849-4bbffe59eb52	00000000-0000-0000-0000-00000000000a	2025-07-03	2025-07-04	confirmed	airbnb
e1a29e4e-a700-4635-b72d-55165262aae2	00000000-0000-0000-0000-00000000000a	2025-07-02	2025-07-03	confirmed	airbnb
ad60801f-84a0-4148-b2df-963ada248e4e	00000000-0000-0000-0000-00000000000a	2025-07-01	2025-07-02	confirmed	airbnb
344faeff-b23d-4517-beca-43b49ea83c65	00000000-0000-0000-0000-00000000000a	2025-06-30	2025-07-01	confirmed	airbnb
c21464f7-d59c-4931-a28e-e7ebf1171044	00000000-0000-0000-0000-00000000000a	2025-06-29	2025-06-30	confirmed	airbnb
8f60fda6-f32e-4c41-a584-1f0746efd13b	00000000-0000-0000-0000-00000000000a	2025-06-28	2025-06-29	confirmed	airbnb
3c6755c1-9a96-4c6c-b64c-b6a93e288e8d	00000000-0000-0000-0000-00000000000a	2025-06-27	2025-06-28	confirmed	airbnb
05a8be36-aa1c-4f74-8d5c-13b2d1c9092c	00000000-0000-0000-0000-00000000000a	2025-06-26	2025-06-27	confirmed	airbnb
42fe48c6-3796-4ba4-b58a-cc872827554a	00000000-0000-0000-0000-00000000000a	2025-06-25	2025-06-26	confirmed	airbnb
f8df50f3-aee3-45ce-90a2-fab04387ec43	00000000-0000-0000-0000-00000000000a	2025-06-24	2025-06-25	confirmed	airbnb
de002564-c5af-4753-9e6f-8f4a083048b0	00000000-0000-0000-0000-00000000000a	2025-06-23	2025-06-24	confirmed	airbnb
13f8bcb7-880c-457c-aff4-d7574f0c900c	00000000-0000-0000-0000-00000000000a	2025-06-22	2025-06-23	confirmed	airbnb
f77c65de-15fd-43ad-a41b-91c80fa55ee3	00000000-0000-0000-0000-00000000000a	2025-06-21	2025-06-22	confirmed	airbnb
04da76c5-11ae-49ca-bca2-b54eb293d268	00000000-0000-0000-0000-00000000000a	2025-06-20	2025-06-21	confirmed	airbnb
12eb39af-eaa7-4e8e-a798-6b71824ba704	00000000-0000-0000-0000-00000000000a	2025-06-19	2025-06-20	confirmed	airbnb
85500854-4d83-4f68-9200-178e46e2b20e	00000000-0000-0000-0000-00000000000a	2025-06-18	2025-06-19	confirmed	airbnb
9948c261-12a7-4793-9f32-c268c96c2211	00000000-0000-0000-0000-00000000000a	2025-06-17	2025-06-18	confirmed	airbnb
51917d6c-8124-4bae-862c-0be85537382c	00000000-0000-0000-0000-00000000000a	2025-06-16	2025-06-17	confirmed	airbnb
97fbe295-d77d-47d3-9d2f-be880a9e6b62	00000000-0000-0000-0000-00000000000a	2025-06-15	2025-06-16	confirmed	airbnb
617413eb-03fa-4dc0-9a68-a4dadcd3a0fc	00000000-0000-0000-0000-00000000000a	2025-06-14	2025-06-15	confirmed	airbnb
8a2e9ef0-4d94-4857-aaac-c58a81bb08ed	00000000-0000-0000-0000-00000000000a	2025-06-13	2025-06-14	confirmed	airbnb
83e79549-f858-4108-9b41-7b327d5fa399	00000000-0000-0000-0000-00000000000a	2025-06-12	2025-06-13	confirmed	airbnb
ea1396eb-484a-4fb8-b6d0-8192729e8d43	00000000-0000-0000-0000-00000000000a	2025-06-11	2025-06-12	confirmed	airbnb
ad9d1f49-dcd0-49b3-8994-8d5f19a161fc	00000000-0000-0000-0000-00000000000a	2025-06-10	2025-06-11	confirmed	airbnb
af55dcda-66a6-4bd6-a8d7-152d609d07fe	00000000-0000-0000-0000-00000000000a	2025-06-09	2025-06-10	confirmed	airbnb
56dd5606-a07c-4cec-aeb3-99b6c3eef0a4	00000000-0000-0000-0000-00000000000a	2025-06-08	2025-06-09	confirmed	airbnb
4a4c2343-ae54-43bb-909a-8c72a50b8f78	00000000-0000-0000-0000-00000000000a	2025-06-07	2025-06-08	confirmed	airbnb
bfba0c28-5167-4085-99e6-5027c455b0b9	00000000-0000-0000-0000-00000000000a	2025-06-06	2025-06-07	confirmed	airbnb
ea772b9a-f2e9-46b2-ab91-1c8a5812619b	00000000-0000-0000-0000-00000000000a	2025-06-05	2025-06-06	confirmed	airbnb
25f6cb6c-7161-4e2a-93f6-95c9f489c107	00000000-0000-0000-0000-00000000000a	2025-06-04	2025-06-05	confirmed	airbnb
98510ea7-1aeb-44b8-9d2b-b5ceb4ba885b	00000000-0000-0000-0000-00000000000a	2025-06-03	2025-06-04	confirmed	airbnb
f23448f2-bc11-4a8e-8543-273eb29b49eb	00000000-0000-0000-0000-00000000000a	2025-06-02	2025-06-03	confirmed	airbnb
5e1d44d8-2f2e-4edf-96fb-6f8c3682e1fb	00000000-0000-0000-0000-00000000000a	2025-06-01	2025-06-02	confirmed	airbnb
afccec8f-2f61-40ad-8ccc-ade57b72e384	00000000-0000-0000-0000-00000000000a	2025-05-31	2025-06-01	confirmed	airbnb
35ce5131-704c-46ff-92f9-182b6425ebca	00000000-0000-0000-0000-00000000000a	2025-05-30	2025-05-31	confirmed	airbnb
440bb29f-a22e-4e32-9f3f-c1b62bb35857	00000000-0000-0000-0000-00000000000a	2025-05-29	2025-05-30	confirmed	airbnb
3d51e67f-3a80-4386-9c70-3ecb6d73cc78	00000000-0000-0000-0000-00000000000a	2025-05-28	2025-05-29	confirmed	airbnb
4628c920-0375-4285-a892-e403eb3dc1f7	00000000-0000-0000-0000-00000000000a	2025-05-27	2025-05-28	confirmed	airbnb
6c3de1b5-cc5a-4317-8a80-d8012a2646ee	00000000-0000-0000-0000-00000000000a	2025-05-26	2025-05-27	confirmed	airbnb
ec79ed0a-26c4-4a31-b9cf-034108b43ff9	00000000-0000-0000-0000-00000000000a	2025-05-25	2025-05-26	confirmed	airbnb
211ca149-0f03-4255-a95f-8954d7a59ace	00000000-0000-0000-0000-00000000000a	2025-05-24	2025-05-25	confirmed	airbnb
d4a63a9c-9d4c-4172-89a3-61feb883c0ae	00000000-0000-0000-0000-00000000000a	2025-05-23	2025-05-24	confirmed	airbnb
1931580a-aef8-4a75-b058-3a880217e384	00000000-0000-0000-0000-00000000000a	2025-05-22	2025-05-23	confirmed	airbnb
ae5c2283-13a5-4407-adb3-423be58efcbc	00000000-0000-0000-0000-00000000000a	2025-05-21	2025-05-22	confirmed	airbnb
e7ecca7e-5e9c-438e-b25c-50cb611a2b0f	00000000-0000-0000-0000-00000000000a	2025-05-20	2025-05-21	confirmed	airbnb
3a61f3e2-74a8-441b-aff7-41c410503bab	00000000-0000-0000-0000-00000000000a	2025-05-19	2025-05-20	confirmed	airbnb
e8423116-62ad-4dcf-ab3a-17cdd9102104	00000000-0000-0000-0000-00000000000a	2025-05-18	2025-05-19	confirmed	airbnb
12009284-209e-433d-9a81-afeb9c426d32	00000000-0000-0000-0000-00000000000a	2025-05-17	2025-05-18	confirmed	airbnb
a1230288-1b87-4c08-9066-32b940f37d9f	00000000-0000-0000-0000-00000000000a	2025-05-16	2025-05-17	confirmed	airbnb
0026095d-dbe2-45fb-900c-3955642afee2	00000000-0000-0000-0000-00000000000a	2025-05-15	2025-05-16	confirmed	airbnb
300b34b3-317c-49c3-9cc9-0166e793894f	00000000-0000-0000-0000-00000000000a	2025-05-14	2025-05-15	confirmed	airbnb
fc339aca-cb25-42cb-a470-508affb80cdd	00000000-0000-0000-0000-00000000000a	2025-05-13	2025-05-14	confirmed	airbnb
95f1b99c-859c-4b6d-9a71-e141e2bbb926	00000000-0000-0000-0000-00000000000a	2025-05-12	2025-05-13	confirmed	airbnb
721f2793-6051-433c-8bee-f3aaa6b47ce4	00000000-0000-0000-0000-00000000000a	2025-05-11	2025-05-12	confirmed	airbnb
27d2981e-e653-479c-b7b3-adb92a265bce	00000000-0000-0000-0000-00000000000a	2025-05-10	2025-05-11	confirmed	airbnb
12306f12-ef74-4d20-8b9a-f39267ef183f	00000000-0000-0000-0000-00000000000a	2025-05-09	2025-05-10	confirmed	airbnb
e9f3b4cf-cf75-46e7-8862-d615b6ddc9a3	00000000-0000-0000-0000-00000000000a	2025-05-08	2025-05-09	confirmed	airbnb
2ab73d01-9491-4ba0-acd8-63f6dfd097aa	00000000-0000-0000-0000-00000000000a	2025-05-07	2025-05-08	confirmed	airbnb
a9426262-f551-434b-9abf-2966bd9fd977	00000000-0000-0000-0000-00000000000a	2025-05-06	2025-05-07	confirmed	airbnb
a1889089-24b4-4283-97e6-5dabdc39cc1f	00000000-0000-0000-0000-00000000000a	2025-05-05	2025-05-06	confirmed	airbnb
9082600a-b631-4dac-bf46-7fe35d76060f	00000000-0000-0000-0000-00000000000a	2025-05-04	2025-05-05	confirmed	airbnb
b8aa4c7c-1bf9-439b-89f4-5e9232f4f6a6	00000000-0000-0000-0000-00000000000a	2025-05-03	2025-05-04	confirmed	airbnb
583a29e0-d013-4ae0-b91f-2e5927604589	00000000-0000-0000-0000-00000000000a	2025-05-02	2025-05-03	confirmed	airbnb
0427cb61-c960-4036-b5b1-95d3ec8b00cb	00000000-0000-0000-0000-00000000000a	2025-05-01	2025-05-02	confirmed	airbnb
d0d0e64b-f84c-44fb-acbc-5a71c472b9f9	00000000-0000-0000-0000-00000000000a	2025-04-30	2025-05-01	confirmed	airbnb
ea1b7003-4f6e-4c2e-848e-d0cc152e20fd	00000000-0000-0000-0000-00000000000a	2025-04-29	2025-04-30	confirmed	airbnb
72b65b9f-8615-4100-a119-f25aed729272	00000000-0000-0000-0000-00000000000a	2025-04-28	2025-04-29	confirmed	airbnb
90daa682-a1eb-4fad-9f55-4fe8c38fbf64	00000000-0000-0000-0000-00000000000a	2025-04-27	2025-04-28	confirmed	airbnb
84d1f924-9e09-43b6-ad33-387d30d2cd1a	00000000-0000-0000-0000-00000000000a	2025-04-26	2025-04-27	confirmed	airbnb
4f6a662c-0477-44c1-a7da-53cc8015e265	00000000-0000-0000-0000-00000000000a	2025-04-25	2025-04-26	confirmed	airbnb
6f7608fb-a683-409f-a2c7-b2cacecfb324	00000000-0000-0000-0000-00000000000a	2025-04-24	2025-04-25	confirmed	airbnb
c8d3d370-073c-4a4a-8147-100220594f43	00000000-0000-0000-0000-00000000000a	2025-04-23	2025-04-24	confirmed	airbnb
38aaa8fe-a3aa-443b-87cc-d8f6ad33d846	00000000-0000-0000-0000-00000000000a	2025-04-22	2025-04-23	confirmed	airbnb
17369b34-bc00-49fc-a972-af14f0a58447	00000000-0000-0000-0000-00000000000a	2025-04-21	2025-04-22	confirmed	airbnb
d77daf34-4e1e-44de-a0b7-c0a129096306	00000000-0000-0000-0000-00000000000a	2025-04-20	2025-04-21	confirmed	airbnb
93280363-02fc-40ce-8ba7-b7fde34147cb	00000000-0000-0000-0000-00000000000a	2025-04-19	2025-04-20	confirmed	airbnb
14528d36-548b-482d-b403-54b341371608	00000000-0000-0000-0000-00000000000a	2025-04-18	2025-04-19	confirmed	airbnb
bcfb8322-0592-400c-8006-b9307f975092	00000000-0000-0000-0000-00000000000a	2025-04-17	2025-04-18	confirmed	airbnb
88ee4f66-e1bb-421a-9988-c2de5d28a290	00000000-0000-0000-0000-00000000000a	2025-04-16	2025-04-17	confirmed	airbnb
65e40734-c4a4-4abb-88d5-15553d2224c5	00000000-0000-0000-0000-00000000000a	2025-04-15	2025-04-16	confirmed	airbnb
ec57ca6b-57ee-4df8-8b96-cf552e894666	00000000-0000-0000-0000-00000000000a	2025-04-14	2025-04-15	confirmed	airbnb
85c6d86c-4456-49a3-8623-927f5252433e	00000000-0000-0000-0000-00000000000a	2025-04-13	2025-04-14	confirmed	airbnb
548fef5a-9824-49f2-9127-46ac85c3da70	00000000-0000-0000-0000-00000000000a	2025-04-12	2025-04-13	confirmed	airbnb
bc619197-e369-4185-bfc5-3c45c8e149fb	00000000-0000-0000-0000-00000000000a	2025-04-11	2025-04-12	confirmed	airbnb
e3ac5151-2c26-45cd-b590-0ece80cfb57f	00000000-0000-0000-0000-00000000000a	2025-04-10	2025-04-11	confirmed	airbnb
96e648c2-6b23-47a5-bc0b-03ba7ddfc704	00000000-0000-0000-0000-00000000000a	2025-04-09	2025-04-10	confirmed	airbnb
54028e40-76d9-44fe-bda3-fe14cf56eade	00000000-0000-0000-0000-00000000000a	2025-04-08	2025-04-09	confirmed	airbnb
94b0d02a-00de-4d99-8a56-92c6b54faba8	00000000-0000-0000-0000-00000000000a	2025-04-07	2025-04-08	confirmed	airbnb
6c83bfe2-0a8a-4f8a-98c6-76747a5839c0	00000000-0000-0000-0000-00000000000a	2025-04-06	2025-04-07	confirmed	airbnb
ac0eee69-91e0-49c0-bfbe-d876154f8eea	00000000-0000-0000-0000-00000000000a	2025-04-05	2025-04-06	confirmed	airbnb
d292cc61-cc0b-449a-af1a-defe7f1aec66	00000000-0000-0000-0000-00000000000a	2025-04-04	2025-04-05	confirmed	airbnb
4f210586-c83c-490d-967d-bcf40f2ac476	00000000-0000-0000-0000-00000000000a	2025-04-03	2025-04-04	confirmed	airbnb
0fa490db-aae2-47b1-868a-ae51cf5beadd	00000000-0000-0000-0000-00000000000a	2025-04-02	2025-04-03	confirmed	airbnb
059592f3-85f0-4327-b26d-735126b7fdfc	00000000-0000-0000-0000-00000000000a	2025-04-01	2025-04-02	confirmed	airbnb
cd8d4673-dd5c-451e-9da3-1397a24b459e	00000000-0000-0000-0000-00000000000a	2025-03-31	2025-04-01	confirmed	airbnb
8b0d3c6e-b878-404c-8e51-2cf14c59367d	00000000-0000-0000-0000-00000000000a	2025-03-30	2025-03-31	confirmed	airbnb
8d050e59-4637-4daa-a3b0-6886a3af64a6	00000000-0000-0000-0000-00000000000a	2025-03-29	2025-03-30	confirmed	airbnb
dfd5e0f7-ae3b-45a1-a138-f08144438019	00000000-0000-0000-0000-00000000000a	2025-03-28	2025-03-29	confirmed	airbnb
6bd5fe1b-e39e-4122-b164-9af4d1c53845	00000000-0000-0000-0000-00000000000a	2025-03-27	2025-03-28	confirmed	airbnb
6933fabb-8caf-4598-b486-2fd8bf8f29d2	00000000-0000-0000-0000-00000000000a	2025-03-26	2025-03-27	confirmed	airbnb
a576e6e3-3df9-4192-b9d5-6c9a2f642498	00000000-0000-0000-0000-00000000000a	2025-03-25	2025-03-26	confirmed	airbnb
8c2bc88c-f528-4a7b-9e3d-4a9d5ea18d0a	00000000-0000-0000-0000-00000000000a	2025-03-24	2025-03-25	confirmed	airbnb
fe3ced34-e543-4c50-af77-2cac29a89201	00000000-0000-0000-0000-00000000000a	2025-03-23	2025-03-24	confirmed	airbnb
6e9efa15-3f2e-439c-b990-96a39123fc3d	00000000-0000-0000-0000-00000000000a	2025-03-22	2025-03-23	confirmed	airbnb
692fc19f-f187-4506-92c0-9dc70ddc5c53	00000000-0000-0000-0000-00000000000a	2025-03-21	2025-03-22	confirmed	airbnb
1cad4121-f443-4fd6-8adf-a217b617c4a7	00000000-0000-0000-0000-00000000000a	2025-03-20	2025-03-21	confirmed	airbnb
1417d201-33b0-4be5-ace6-340895f46c58	00000000-0000-0000-0000-00000000000a	2025-03-19	2025-03-20	confirmed	airbnb
4c6de3b3-ac78-41a4-8c80-9216c6c6c878	00000000-0000-0000-0000-00000000000a	2025-03-18	2025-03-19	confirmed	airbnb
d28b5d8e-f499-4f0f-bbb3-c1016454e889	00000000-0000-0000-0000-00000000000a	2025-03-17	2025-03-18	confirmed	airbnb
d2de8e2a-3271-4b9f-8b51-4301587f5c4a	00000000-0000-0000-0000-00000000000a	2025-03-16	2025-03-17	confirmed	airbnb
6a477717-2f1f-4bc8-8062-b8391df22bd6	00000000-0000-0000-0000-00000000000a	2025-03-15	2025-03-16	confirmed	airbnb
35e25d81-7ccf-4307-b6f0-43898f1143cf	00000000-0000-0000-0000-00000000000a	2025-03-14	2025-03-15	confirmed	airbnb
51b208bb-a086-4ebb-aa9b-12de059a3a05	00000000-0000-0000-0000-00000000000a	2025-03-13	2025-03-14	confirmed	airbnb
a97afb38-3d5a-436a-83cc-e3946580f156	00000000-0000-0000-0000-00000000000a	2025-03-12	2025-03-13	confirmed	airbnb
761dc4c5-2642-46f7-8a30-c2b8468012cc	00000000-0000-0000-0000-00000000000a	2025-03-11	2025-03-12	confirmed	airbnb
76a526ff-b629-4c31-90cd-d93b9619f566	00000000-0000-0000-0000-00000000000a	2025-03-10	2025-03-11	confirmed	airbnb
749d417e-199f-4f98-98fc-d708e1e31315	00000000-0000-0000-0000-00000000000a	2025-03-09	2025-03-10	confirmed	airbnb
fe41568d-a653-42f0-9086-a0c9983aaacd	00000000-0000-0000-0000-00000000000a	2025-03-08	2025-03-09	confirmed	airbnb
4de0c39e-7999-4470-b995-e7126a38f65f	00000000-0000-0000-0000-00000000000a	2025-03-07	2025-03-08	confirmed	airbnb
83071630-4980-4a68-a4d8-eb7358ee76de	00000000-0000-0000-0000-00000000000a	2025-03-06	2025-03-07	confirmed	airbnb
62b4905e-9371-4c1e-b952-d5b8dfee8be1	00000000-0000-0000-0000-00000000000a	2025-03-05	2025-03-06	confirmed	airbnb
8d66d33c-6ebc-499a-b47a-a41e7ff2ab2f	00000000-0000-0000-0000-00000000000a	2025-03-04	2025-03-05	confirmed	airbnb
30c9dfce-4b1d-445c-9424-5bc9187a6389	00000000-0000-0000-0000-00000000000a	2025-03-03	2025-03-04	confirmed	airbnb
af7c43a5-9c34-4a77-9c64-251588df26a9	00000000-0000-0000-0000-00000000000a	2025-03-02	2025-03-03	confirmed	airbnb
6305c2ce-1584-487f-997d-16d1a0d24c0f	00000000-0000-0000-0000-00000000000a	2025-03-01	2025-03-02	confirmed	airbnb
8a799a78-aeee-4457-860f-d9b771043ad3	00000000-0000-0000-0000-00000000000a	2025-02-28	2025-03-01	confirmed	airbnb
6a42a742-4ccd-4904-83b4-6475843e2960	00000000-0000-0000-0000-00000000000a	2025-02-27	2025-02-28	confirmed	airbnb
4f90de9a-b11c-4a96-8ce2-bf420e774dcb	00000000-0000-0000-0000-00000000000a	2025-02-26	2025-02-27	confirmed	airbnb
c7b5d1bb-4a96-4624-bdb7-a16e78c30eac	00000000-0000-0000-0000-00000000000a	2025-02-25	2025-02-26	confirmed	airbnb
672bfd8e-fc41-4d7a-896c-59790e837bfb	00000000-0000-0000-0000-00000000000a	2025-02-24	2025-02-25	confirmed	airbnb
9a32d0b7-3739-445e-aa2e-e26d49b6d197	00000000-0000-0000-0000-00000000000a	2025-02-23	2025-02-24	confirmed	airbnb
4e6a6ea8-273d-45c0-90b8-d4fa8ae66519	00000000-0000-0000-0000-00000000000a	2025-02-22	2025-02-23	confirmed	airbnb
27827c7c-1418-4555-9435-5e0874261dcd	00000000-0000-0000-0000-00000000000a	2025-02-21	2025-02-22	confirmed	airbnb
251dddd3-0f97-45c7-b3da-a07fbc2c5751	00000000-0000-0000-0000-00000000000a	2025-02-20	2025-02-21	confirmed	airbnb
252c7633-5683-4c21-8f73-4c5118b0c7ec	00000000-0000-0000-0000-00000000000a	2025-02-19	2025-02-20	confirmed	airbnb
f43b87f2-312f-41d8-9f7e-0eedec6ca581	00000000-0000-0000-0000-00000000000a	2025-02-18	2025-02-19	confirmed	airbnb
4bd9c735-2cb9-4c5b-bce2-d28ec0bfb726	00000000-0000-0000-0000-00000000000a	2025-02-17	2025-02-18	confirmed	airbnb
be50263d-1489-48fd-aadc-f391ae9042b8	00000000-0000-0000-0000-00000000000a	2025-02-16	2025-02-17	confirmed	airbnb
f001dea4-49ed-4435-a080-b3d9763b1f8c	00000000-0000-0000-0000-00000000000a	2025-02-15	2025-02-16	confirmed	airbnb
6dcc182b-f111-4e40-a8f4-4bd34ec67083	00000000-0000-0000-0000-00000000000a	2025-02-14	2025-02-15	confirmed	airbnb
43bf2722-98b3-44b9-b973-4683c725c3fd	00000000-0000-0000-0000-00000000000a	2025-02-13	2025-02-14	confirmed	airbnb
52b9ad34-29b3-4b3e-8fed-b239996999a0	00000000-0000-0000-0000-00000000000a	2025-02-12	2025-02-13	confirmed	airbnb
0f66de1c-a260-43a5-9418-255ed9ec9c7a	00000000-0000-0000-0000-00000000000a	2025-02-11	2025-02-12	confirmed	airbnb
c193c25d-3072-4649-9285-30fa77d2fd8a	00000000-0000-0000-0000-00000000000a	2025-02-10	2025-02-11	confirmed	airbnb
501883fb-53e5-461c-866e-1c3c0cb33812	00000000-0000-0000-0000-00000000000a	2025-02-09	2025-02-10	confirmed	airbnb
af33d45b-e638-4ab4-9ce8-e170536734c6	00000000-0000-0000-0000-00000000000a	2025-02-08	2025-02-09	confirmed	airbnb
dac3e650-29a3-4e93-aeed-12d3c98410c4	00000000-0000-0000-0000-00000000000a	2025-02-07	2025-02-08	confirmed	airbnb
a2080f2f-e2e3-4b8d-baa6-38264fa13f01	00000000-0000-0000-0000-00000000000a	2025-02-06	2025-02-07	confirmed	airbnb
6e5c5dfa-2137-4ff9-8a07-fddff9ba16f7	00000000-0000-0000-0000-00000000000a	2025-02-05	2025-02-06	confirmed	airbnb
2ab9c743-4ff6-44a2-b8c0-089693f7e27c	00000000-0000-0000-0000-00000000000a	2025-02-04	2025-02-05	confirmed	airbnb
c5b644de-876f-4cf3-b57c-f9e39163f63d	00000000-0000-0000-0000-00000000000a	2025-02-03	2025-02-04	confirmed	airbnb
8a2e2510-bd15-4328-9fff-76aacb9d9eb5	00000000-0000-0000-0000-00000000000a	2025-02-02	2025-02-03	confirmed	airbnb
eca3ac54-09b2-40e7-8c7e-913ca3b9624e	00000000-0000-0000-0000-00000000000a	2025-02-01	2025-02-02	confirmed	airbnb
f0108f03-8d0b-4304-9a32-e1af58114cad	00000000-0000-0000-0000-00000000000a	2025-01-31	2025-02-01	confirmed	airbnb
95d03bf5-eb76-4f34-9ddc-61982f0c4eb8	00000000-0000-0000-0000-00000000000a	2025-01-30	2025-01-31	confirmed	airbnb
47a6e018-c8d2-4da2-a0d1-9645c80aaa7d	00000000-0000-0000-0000-00000000000a	2025-01-29	2025-01-30	confirmed	airbnb
1093892f-db92-4b34-9723-af6181c18924	00000000-0000-0000-0000-00000000000a	2025-01-28	2025-01-29	confirmed	airbnb
6f7d9636-d251-4243-916c-ab3fe4b25629	00000000-0000-0000-0000-00000000000a	2025-01-27	2025-01-28	confirmed	airbnb
986a61ef-eb60-4434-b4f2-8540d0bbd844	00000000-0000-0000-0000-00000000000a	2025-01-26	2025-01-27	confirmed	airbnb
940108c1-a8a1-4100-8d76-be9744e56445	00000000-0000-0000-0000-00000000000a	2025-01-25	2025-01-26	confirmed	airbnb
f3a9d05c-c6d1-4a4a-ad5c-12c039e5a8d0	00000000-0000-0000-0000-00000000000a	2025-01-24	2025-01-25	confirmed	airbnb
0a1999df-d155-4643-8949-84a8431a97a7	00000000-0000-0000-0000-00000000000a	2025-01-23	2025-01-24	confirmed	airbnb
ae92439f-38dd-4865-8374-f4feb44a77a3	00000000-0000-0000-0000-00000000000a	2025-01-22	2025-01-23	confirmed	airbnb
85dd5a13-0b92-428d-a6d1-0d49ccc1172f	00000000-0000-0000-0000-00000000000a	2025-01-21	2025-01-22	confirmed	airbnb
d289ccdb-75ca-4eea-bdb4-c3a7b9244414	00000000-0000-0000-0000-00000000000a	2025-01-20	2025-01-21	confirmed	airbnb
9264ebf7-552f-44c3-a044-a25fb4c26b56	00000000-0000-0000-0000-00000000000a	2025-01-19	2025-01-20	confirmed	airbnb
009666f3-025d-4f37-8db8-fb487698cf2f	00000000-0000-0000-0000-00000000000a	2025-01-18	2025-01-19	confirmed	airbnb
a5734834-e731-4d2b-a229-eb0f734d0ded	00000000-0000-0000-0000-00000000000a	2025-01-17	2025-01-18	confirmed	airbnb
dfb1a122-90e5-4e64-8d45-995ccad7193c	00000000-0000-0000-0000-00000000000a	2025-01-16	2025-01-17	confirmed	airbnb
f539edce-4e9d-47c8-b3c0-28aa6c869379	00000000-0000-0000-0000-00000000000a	2025-01-15	2025-01-16	confirmed	airbnb
c07d8890-f45b-49f1-abb0-acfbcd8058e4	00000000-0000-0000-0000-00000000000a	2025-01-14	2025-01-15	confirmed	airbnb
f9e08d1c-d4e2-4eca-bbf3-564ea83976a8	00000000-0000-0000-0000-00000000000a	2025-01-13	2025-01-14	confirmed	airbnb
a2306797-2c25-4b69-9066-81eb235e20c1	00000000-0000-0000-0000-00000000000a	2025-01-12	2025-01-13	confirmed	airbnb
0512cf9e-34b6-415c-aa01-a509e11b8a41	00000000-0000-0000-0000-00000000000a	2025-01-11	2025-01-12	confirmed	airbnb
3ae32b19-0e58-496b-a1ab-eba8fb441338	00000000-0000-0000-0000-00000000000a	2025-01-10	2025-01-11	confirmed	airbnb
41d9f496-9690-4a65-860a-40b405fe04a8	00000000-0000-0000-0000-00000000000a	2025-01-09	2025-01-10	confirmed	airbnb
507d07d0-f937-4012-93c1-ddf9c2cb0a0c	00000000-0000-0000-0000-00000000000a	2025-01-08	2025-01-09	confirmed	airbnb
2cb2fa1c-1403-4b5d-bc21-2a12036625ec	00000000-0000-0000-0000-00000000000a	2025-01-07	2025-01-08	confirmed	airbnb
46a7cf65-0ae2-401c-a613-b33a914fb428	00000000-0000-0000-0000-00000000000a	2025-01-06	2025-01-07	confirmed	airbnb
37465df6-6551-4b40-8ef7-078e295f7757	00000000-0000-0000-0000-00000000000a	2025-01-05	2025-01-06	confirmed	airbnb
6f91aa20-6185-4fff-9f80-c714078954ab	00000000-0000-0000-0000-00000000000a	2025-01-04	2025-01-05	confirmed	airbnb
a6520190-d12e-4a41-ba03-e06658ed819a	00000000-0000-0000-0000-00000000000a	2025-01-03	2025-01-04	confirmed	airbnb
9d71db3c-d094-42d9-a734-0b313e055c41	00000000-0000-0000-0000-00000000000a	2025-01-02	2025-01-03	confirmed	airbnb
a87c112e-4aac-41e3-a589-cd5eb113cecd	00000000-0000-0000-0000-00000000000a	2025-01-01	2025-01-02	confirmed	airbnb
4b990922-8bda-4f49-8827-f8df30c71ffd	00000000-0000-0000-0000-00000000000a	2024-12-31	2025-01-01	confirmed	airbnb
de1061c4-9449-49d4-b90e-b0870a285e74	00000000-0000-0000-0000-00000000000a	2024-12-30	2024-12-31	confirmed	airbnb
1ff1e7e1-8074-4307-bf0f-89c02fad78d6	00000000-0000-0000-0000-00000000000a	2024-12-29	2024-12-30	confirmed	airbnb
5f3002aa-bb77-4489-b4b2-b2fed26a0567	00000000-0000-0000-0000-00000000000a	2024-12-28	2024-12-29	confirmed	airbnb
986abfc8-2ada-4dcd-bee9-82fa047e6d99	00000000-0000-0000-0000-00000000000a	2024-12-27	2024-12-28	confirmed	airbnb
d57f97e6-44b5-4acd-b968-b44eb3307c3f	00000000-0000-0000-0000-00000000000a	2024-12-26	2024-12-27	confirmed	airbnb
9a5d2a18-5a0d-488c-9d78-b4a0e49c9c64	00000000-0000-0000-0000-00000000000a	2024-12-25	2024-12-26	confirmed	airbnb
6781ef9b-d620-4a1b-8375-5e88e58f38c1	00000000-0000-0000-0000-00000000000a	2024-12-24	2024-12-25	confirmed	airbnb
085cda69-eb99-4236-a76d-f1d56c9c86d4	00000000-0000-0000-0000-00000000000a	2024-12-23	2024-12-24	confirmed	airbnb
15db5e78-6b52-4e15-b4bd-f558d06447b1	00000000-0000-0000-0000-00000000000a	2024-12-22	2024-12-23	confirmed	airbnb
07edb160-3b14-4a9c-b4f5-cfef300af154	00000000-0000-0000-0000-00000000000a	2024-12-21	2024-12-22	confirmed	airbnb
1aa93a43-5e2e-402b-bc77-6e91b2f86f47	00000000-0000-0000-0000-00000000000a	2024-12-20	2024-12-21	confirmed	airbnb
2a792599-dfb8-4d42-b85c-633c4916e3b3	00000000-0000-0000-0000-00000000000a	2024-12-19	2024-12-20	confirmed	airbnb
718fdfeb-7b8b-44bd-92ad-f03abdfe7579	00000000-0000-0000-0000-00000000000a	2024-12-18	2024-12-19	confirmed	airbnb
bb8fe62f-870b-4d1c-be4b-dfec8fb6dffd	00000000-0000-0000-0000-00000000000a	2024-12-17	2024-12-18	confirmed	airbnb
aa8a7c7f-884d-43d1-8af2-47428cf61501	00000000-0000-0000-0000-00000000000a	2024-12-16	2024-12-17	confirmed	airbnb
d57da9e3-03ff-4839-9785-daf81dd6f607	00000000-0000-0000-0000-00000000000a	2024-12-15	2024-12-16	confirmed	airbnb
c6cb7bd6-6550-4240-adc6-94e99c21fc61	00000000-0000-0000-0000-00000000000a	2024-12-14	2024-12-15	confirmed	airbnb
b3476cbf-af7c-4009-b69d-f1a822c45225	00000000-0000-0000-0000-00000000000a	2024-12-13	2024-12-14	confirmed	airbnb
5d0525fd-f948-4986-8204-e1394529eb4b	00000000-0000-0000-0000-00000000000a	2024-12-12	2024-12-13	confirmed	airbnb
2b1c3756-13be-424d-9a6d-7f28c8fe256c	00000000-0000-0000-0000-00000000000a	2024-12-11	2024-12-12	confirmed	airbnb
4fafc1e2-1134-463f-ad37-80db20dd1469	00000000-0000-0000-0000-00000000000a	2024-12-10	2024-12-11	confirmed	airbnb
df0d0fd6-a0ae-416a-a25b-4fe47be4823b	00000000-0000-0000-0000-00000000000a	2024-12-09	2024-12-10	confirmed	airbnb
adbc9d13-0e70-4f8f-b7f9-262c804ec774	00000000-0000-0000-0000-00000000000a	2024-12-08	2024-12-09	confirmed	airbnb
9f170e4f-a621-4610-983b-e93ec9b7f55e	00000000-0000-0000-0000-00000000000a	2024-12-07	2024-12-08	confirmed	airbnb
cf9432c3-c956-4fd5-a55b-ac416cb717ae	00000000-0000-0000-0000-00000000000a	2024-12-06	2024-12-07	confirmed	airbnb
0db49a4f-467c-48ea-b0f3-72d620087c2f	00000000-0000-0000-0000-00000000000a	2024-12-05	2024-12-06	confirmed	airbnb
0691b0bc-7f1f-4448-b300-398c6fc29bb7	00000000-0000-0000-0000-00000000000a	2024-12-04	2024-12-05	confirmed	airbnb
d022b74c-e106-4c27-9255-0c0550a37f9c	00000000-0000-0000-0000-00000000000a	2024-12-03	2024-12-04	confirmed	airbnb
cd81f84f-f406-4d0b-bc63-72320557503b	00000000-0000-0000-0000-00000000000a	2024-12-02	2024-12-03	confirmed	airbnb
204362cb-9383-4318-b444-fe36074768be	00000000-0000-0000-0000-00000000000a	2024-12-01	2024-12-02	confirmed	airbnb
18981b37-7f07-4d56-8398-7214401075a5	00000000-0000-0000-0000-00000000000a	2024-11-30	2024-12-01	confirmed	airbnb
f0540ceb-ea01-4651-9215-ee9907e6528e	00000000-0000-0000-0000-00000000000a	2024-11-29	2024-11-30	confirmed	airbnb
3381ce1e-9acf-47f3-9998-3efbabfd489d	00000000-0000-0000-0000-00000000000a	2024-11-28	2024-11-29	confirmed	airbnb
3121326b-f86d-4db9-bbd5-e3f4f708ce77	00000000-0000-0000-0000-00000000000a	2024-11-27	2024-11-28	confirmed	airbnb
38191acc-f4c1-418f-9c46-fa8aa531264e	00000000-0000-0000-0000-00000000000a	2024-11-26	2024-11-27	confirmed	airbnb
9a3c4051-2a38-4d68-ae3f-e57ac2e281fa	00000000-0000-0000-0000-00000000000a	2024-11-25	2024-11-26	confirmed	airbnb
4399b47d-9602-4f0d-957f-5a2b4932b62f	00000000-0000-0000-0000-00000000000a	2024-11-24	2024-11-25	confirmed	airbnb
4a375190-8ac7-41aa-9f65-881ebc1fe062	00000000-0000-0000-0000-00000000000a	2024-11-23	2024-11-24	confirmed	airbnb
6d40afc3-f31f-41b0-a472-26d8b17717dd	00000000-0000-0000-0000-00000000000a	2024-11-22	2024-11-23	confirmed	airbnb
dd170def-9491-4baf-b1cc-5951edf650cd	00000000-0000-0000-0000-00000000000a	2024-11-21	2024-11-22	confirmed	airbnb
8f531ef5-4563-42a5-a7e4-0e5afd514332	00000000-0000-0000-0000-00000000000a	2024-11-20	2024-11-21	confirmed	airbnb
500d11a3-30e0-42eb-ab0d-032832a213bc	00000000-0000-0000-0000-00000000000a	2024-11-19	2024-11-20	confirmed	airbnb
800b0f98-4d61-4b6f-8edb-0666a14a9ff7	00000000-0000-0000-0000-00000000000a	2024-11-18	2024-11-19	confirmed	airbnb
934729c9-185c-4d53-8d13-e205ff561dff	00000000-0000-0000-0000-00000000000a	2024-11-17	2024-11-18	confirmed	airbnb
70294d85-b41d-47d0-a21a-9bca40e10d32	00000000-0000-0000-0000-00000000000a	2024-11-16	2024-11-17	confirmed	airbnb
6e0bad54-531b-4a31-ab96-47518a637271	00000000-0000-0000-0000-00000000000a	2024-11-15	2024-11-16	confirmed	airbnb
f9a7554e-088f-4b64-afcc-993be5ed2c7a	00000000-0000-0000-0000-00000000000a	2024-11-14	2024-11-15	confirmed	airbnb
63b96591-5fb9-4835-bb18-24d6348b1e76	00000000-0000-0000-0000-00000000000a	2024-11-13	2024-11-14	confirmed	airbnb
4d19ce55-440e-4446-848b-5fafe35c6f20	00000000-0000-0000-0000-00000000000a	2024-11-12	2024-11-13	confirmed	airbnb
ebf2b6b4-fbc4-4761-94dc-5ede3118fc01	00000000-0000-0000-0000-00000000000a	2024-11-11	2024-11-12	confirmed	airbnb
b4dc85bd-ff8a-44d4-bc00-49d0000b0c2b	00000000-0000-0000-0000-00000000000a	2024-11-10	2024-11-11	confirmed	airbnb
f21735a3-e7d7-4f36-b488-676e1dee6f03	00000000-0000-0000-0000-00000000000a	2024-11-09	2024-11-10	confirmed	airbnb
80aee0d1-08ef-418a-bcf2-b5b76a57a950	00000000-0000-0000-0000-00000000000a	2024-11-08	2024-11-09	confirmed	airbnb
958c9df1-23a2-47fe-a1f1-c27862b63305	00000000-0000-0000-0000-00000000000a	2024-11-07	2024-11-08	confirmed	airbnb
76d83c16-1a0f-41cf-932b-13c4ef15525a	00000000-0000-0000-0000-00000000000a	2024-11-06	2024-11-07	confirmed	airbnb
ad6067b9-d84d-4ae5-b3ba-ad5366b0e747	00000000-0000-0000-0000-00000000000a	2024-11-05	2024-11-06	confirmed	airbnb
e7c70f20-1bb9-40e3-aa4c-42480528b1f1	00000000-0000-0000-0000-00000000000a	2024-11-04	2024-11-05	confirmed	airbnb
4adadc4a-1ea4-4442-a6fe-c346a576f1d8	00000000-0000-0000-0000-00000000000a	2024-11-03	2024-11-04	confirmed	airbnb
f55d65f7-7b1d-4dcf-ad00-eaa833c76800	00000000-0000-0000-0000-00000000000a	2024-11-02	2024-11-03	confirmed	airbnb
d42cfbe5-ff15-4806-b5ad-b062571562c6	00000000-0000-0000-0000-00000000000a	2024-11-01	2024-11-02	confirmed	airbnb
ba107f09-e38b-4e80-9504-3748c3ee086c	00000000-0000-0000-0000-00000000000a	2024-10-31	2024-11-01	confirmed	airbnb
0bebb120-8f98-4c98-8b76-044bcc6aa212	00000000-0000-0000-0000-00000000000a	2024-10-30	2024-10-31	confirmed	airbnb
34e3165e-dbf0-4d95-910d-6dfb355d5191	00000000-0000-0000-0000-00000000000a	2024-10-29	2024-10-30	confirmed	airbnb
852fec5e-9fdc-429c-9a91-d6b248b2b99c	00000000-0000-0000-0000-00000000000a	2024-10-28	2024-10-29	confirmed	airbnb
af9253ed-45dc-4e83-938b-ac76f83f60e3	00000000-0000-0000-0000-00000000000a	2024-10-27	2024-10-28	confirmed	airbnb
87dce1a5-59d3-4ce8-907f-b3f94a3af837	00000000-0000-0000-0000-00000000000a	2024-10-26	2024-10-27	confirmed	airbnb
b0a2b216-2b36-4056-904e-c3140e6ccfe9	00000000-0000-0000-0000-00000000000a	2024-10-25	2024-10-26	confirmed	airbnb
8ccc252a-f939-48a1-b503-6b37c2aec472	00000000-0000-0000-0000-00000000000a	2024-10-24	2024-10-25	confirmed	airbnb
4573064a-1cbe-4ed3-9227-6dff8f49dcba	00000000-0000-0000-0000-00000000000a	2024-10-23	2024-10-24	confirmed	airbnb
ba5ed1d9-b697-41ee-be6d-ff760f4ef7d7	00000000-0000-0000-0000-00000000000a	2024-10-22	2024-10-23	confirmed	airbnb
460db3ce-9858-4051-a26a-feafc429fa73	00000000-0000-0000-0000-00000000000a	2024-10-21	2024-10-22	confirmed	airbnb
0f43b0cf-fe05-4da5-816e-3e222013797a	00000000-0000-0000-0000-00000000000a	2024-10-20	2024-10-21	confirmed	airbnb
1a444e3b-8b25-49b8-ac3b-c2e880618f9e	00000000-0000-0000-0000-00000000000a	2024-10-19	2024-10-20	confirmed	airbnb
7331ec34-3c19-4de8-beb2-12e5a879e143	00000000-0000-0000-0000-00000000000a	2024-10-18	2024-10-19	confirmed	airbnb
ba00e919-c015-466d-afc5-435766853d11	00000000-0000-0000-0000-00000000000a	2024-10-17	2024-10-18	confirmed	airbnb
13cf92ce-225c-49a4-9767-0945be15fcfd	00000000-0000-0000-0000-00000000000a	2024-10-16	2024-10-17	confirmed	airbnb
4329c99e-184b-42a4-b4b3-6b293b3e207a	00000000-0000-0000-0000-00000000000a	2024-10-15	2024-10-16	confirmed	airbnb
6b768484-532a-47f9-b3a6-b3817470eb7e	00000000-0000-0000-0000-00000000000a	2024-10-14	2024-10-15	confirmed	airbnb
e4052ae3-6b03-4bc0-b3fd-0b22b05778bf	00000000-0000-0000-0000-00000000000a	2024-10-13	2024-10-14	confirmed	airbnb
b7900ebe-8df7-48e6-8a38-97a5c1e3b5e7	00000000-0000-0000-0000-00000000000a	2024-10-12	2024-10-13	confirmed	airbnb
7c61c6a5-b927-41d2-93d7-0695236286f3	00000000-0000-0000-0000-00000000000a	2024-10-11	2024-10-12	confirmed	airbnb
78fb670c-0885-4f30-a6eb-ffad681f70eb	00000000-0000-0000-0000-00000000000a	2024-10-10	2024-10-11	confirmed	airbnb
66e74a82-2504-4fcb-bcef-924c94028a85	00000000-0000-0000-0000-00000000000a	2024-10-09	2024-10-10	confirmed	airbnb
51c143da-1932-41b1-94ee-940a14680704	00000000-0000-0000-0000-00000000000a	2024-10-08	2024-10-09	confirmed	airbnb
ddf138df-3f11-4150-8f30-a8d2aac7a6c5	00000000-0000-0000-0000-00000000000a	2024-10-07	2024-10-08	confirmed	airbnb
ad79f853-e42c-41a6-87e2-25ff61fdec12	00000000-0000-0000-0000-00000000000a	2024-10-06	2024-10-07	confirmed	airbnb
073fc848-c848-4c24-9f88-5bbe90b1d73d	00000000-0000-0000-0000-00000000000a	2024-10-05	2024-10-06	confirmed	airbnb
b8fc8600-bddf-4378-b41c-00db016a5557	00000000-0000-0000-0000-00000000000a	2024-10-04	2024-10-05	confirmed	airbnb
099c5aaf-b99e-460e-adec-0703b2a3a967	00000000-0000-0000-0000-00000000000a	2024-10-03	2024-10-04	confirmed	airbnb
49bef2ae-8975-49af-a31b-d45e6ee1e7cb	00000000-0000-0000-0000-00000000000a	2024-10-02	2024-10-03	confirmed	airbnb
e6b58a17-9bc0-4119-bb0c-d45eaac56787	00000000-0000-0000-0000-00000000000a	2024-10-01	2024-10-02	confirmed	airbnb
b928de87-dd93-4d6a-a5f1-614015e965cb	00000000-0000-0000-0000-00000000000a	2024-09-30	2024-10-01	confirmed	airbnb
52635e99-0ca2-4e3a-a0ed-3f837497bc33	00000000-0000-0000-0000-00000000000a	2024-09-29	2024-09-30	confirmed	airbnb
69ffa127-4495-45f2-ba2c-6494160fc1ec	00000000-0000-0000-0000-00000000000a	2024-09-28	2024-09-29	confirmed	airbnb
ebd9caba-f836-4721-aec2-6ea4d2c96a5d	00000000-0000-0000-0000-00000000000a	2024-09-27	2024-09-28	confirmed	airbnb
d0c44e92-fb91-4456-b53e-25364d9c7120	00000000-0000-0000-0000-00000000000a	2024-09-26	2024-09-27	confirmed	airbnb
5fe2b98c-5cc8-4ff5-bdc2-18d28ea3dff3	00000000-0000-0000-0000-00000000000a	2024-09-25	2024-09-26	confirmed	airbnb
bbb2608b-815b-4fe2-bf1d-28db42729865	00000000-0000-0000-0000-00000000000a	2024-09-24	2024-09-25	confirmed	airbnb
f6c3419f-a05e-4a58-bf57-e2c6cb7c8d62	00000000-0000-0000-0000-00000000000a	2024-09-23	2024-09-24	confirmed	airbnb
dacb6fcf-7b7a-49f4-82dd-4e7a6a2d0259	00000000-0000-0000-0000-00000000000a	2024-09-22	2024-09-23	confirmed	airbnb
db64bae5-36c0-4510-ac3d-8867582fc615	00000000-0000-0000-0000-00000000000a	2024-09-21	2024-09-22	confirmed	airbnb
4fb84f1e-2d1e-4656-bee1-b96aa59d19a4	00000000-0000-0000-0000-00000000000a	2024-09-20	2024-09-21	confirmed	airbnb
f22a4cf2-5065-413d-8bc3-48f5e78aea53	00000000-0000-0000-0000-00000000000a	2024-09-19	2024-09-20	confirmed	airbnb
511d2c34-7126-4612-b78d-a0b0fdb2307d	00000000-0000-0000-0000-00000000000a	2024-09-18	2024-09-19	confirmed	airbnb
a35c2275-bfa2-4e51-9cdf-1ad96c846ef3	00000000-0000-0000-0000-00000000000a	2024-09-17	2024-09-18	confirmed	airbnb
881e6ec3-a4e4-4a86-9561-877bd4b1581c	00000000-0000-0000-0000-00000000000a	2024-09-16	2024-09-17	confirmed	airbnb
8f4e3ec2-2061-4c63-a04b-0974a9ca63d2	00000000-0000-0000-0000-00000000000a	2024-09-15	2024-09-16	confirmed	airbnb
64716f08-60d6-4510-bea9-301e21e88b15	00000000-0000-0000-0000-00000000000a	2024-09-14	2024-09-15	confirmed	airbnb
b45bacff-56b1-4bfa-8c81-669984e690d4	00000000-0000-0000-0000-00000000000a	2024-09-13	2024-09-14	confirmed	airbnb
4e4125ff-cced-4cd1-843e-e56afab58f4b	00000000-0000-0000-0000-00000000000a	2024-09-12	2024-09-13	confirmed	airbnb
39dfc16d-9067-4d98-8af2-148a7bead3c1	00000000-0000-0000-0000-00000000000a	2024-09-11	2024-09-12	confirmed	airbnb
a5b6a5b1-a52c-42d8-8758-d1381cacc4d6	00000000-0000-0000-0000-00000000000a	2024-09-10	2024-09-11	confirmed	airbnb
7eecf5d9-76c4-4585-8ef0-f2b0f88d4d77	00000000-0000-0000-0000-00000000000a	2024-09-09	2024-09-10	confirmed	airbnb
342cc9c5-9251-4eb1-ab59-98b23f25cc6d	00000000-0000-0000-0000-00000000000a	2024-09-08	2024-09-09	confirmed	airbnb
7b23d63f-4ab2-4c17-a2e2-c58e019ddc86	00000000-0000-0000-0000-00000000000a	2024-09-07	2024-09-08	confirmed	airbnb
42f27d9c-bed3-4314-b041-184a25d4c741	00000000-0000-0000-0000-00000000000a	2024-09-06	2024-09-07	confirmed	airbnb
ae4f2469-385f-4baf-9ea3-7c55ad22a174	00000000-0000-0000-0000-00000000000a	2024-09-05	2024-09-06	confirmed	airbnb
2b342ceb-3cd4-49bb-9367-795a71d9f5d9	00000000-0000-0000-0000-00000000000a	2024-09-04	2024-09-05	confirmed	airbnb
a5ead862-e090-4133-9e27-fbf576460d17	00000000-0000-0000-0000-00000000000a	2024-09-03	2024-09-04	confirmed	airbnb
4bdbcd78-32c8-47ff-9a2b-bb13a272b615	00000000-0000-0000-0000-00000000000a	2024-09-02	2024-09-03	confirmed	airbnb
7437354b-e56a-4820-9fce-182ec120a6a0	00000000-0000-0000-0000-00000000000a	2024-09-01	2024-09-02	confirmed	airbnb
5a1c5b9a-1d39-4831-ba94-657855d06cbd	00000000-0000-0000-0000-00000000000a	2024-08-31	2024-09-01	confirmed	airbnb
816b76c1-2516-4e73-9784-708c8cb64425	00000000-0000-0000-0000-00000000000a	2024-08-30	2024-08-31	confirmed	airbnb
61ca3e64-21b1-4ed3-b2ba-b6d9f52885c3	00000000-0000-0000-0000-00000000000a	2024-08-29	2024-08-30	confirmed	airbnb
bb90f735-148d-4bc2-b56a-4dc2b7d51541	00000000-0000-0000-0000-00000000000a	2024-08-28	2024-08-29	confirmed	airbnb
ecf43fc1-d0f5-4174-858e-63a41e6d7912	00000000-0000-0000-0000-00000000000a	2024-08-27	2024-08-28	confirmed	airbnb
2b2e38e2-27aa-4cb3-a867-279b4d143940	00000000-0000-0000-0000-00000000000a	2024-08-26	2024-08-27	confirmed	airbnb
238fd1a4-814d-430c-a576-61566c292b57	00000000-0000-0000-0000-00000000000a	2024-08-25	2024-08-26	confirmed	airbnb
bd0abc4c-0840-49e9-b827-82254103981a	00000000-0000-0000-0000-00000000000a	2024-08-24	2024-08-25	confirmed	airbnb
eab41365-8a83-4c70-9ff4-c205d392d64c	00000000-0000-0000-0000-00000000000a	2024-08-23	2024-08-24	confirmed	airbnb
52067132-c645-4810-8c54-0700e7428534	00000000-0000-0000-0000-00000000000a	2024-08-22	2024-08-23	confirmed	airbnb
924cc008-3c62-42b5-ae26-62d816ea7593	00000000-0000-0000-0000-00000000000a	2024-08-21	2024-08-22	confirmed	airbnb
99373024-04fd-4153-a66f-25203ad79c03	00000000-0000-0000-0000-00000000000a	2024-08-20	2024-08-21	confirmed	airbnb
f916e46b-9439-41a0-b683-35955af989b9	00000000-0000-0000-0000-00000000000a	2024-08-19	2024-08-20	confirmed	airbnb
3c450342-79d7-43d4-a327-464fa935f12e	00000000-0000-0000-0000-00000000000a	2024-08-18	2024-08-19	confirmed	airbnb
1265cd47-6f82-4db1-bdb8-2ef132ccd97e	00000000-0000-0000-0000-00000000000a	2024-08-17	2024-08-18	confirmed	airbnb
e27799c1-7313-4133-b683-025373d7f5b0	00000000-0000-0000-0000-00000000000a	2024-08-16	2024-08-17	confirmed	airbnb
352c21ce-39e4-4515-a96c-63e56d8af410	00000000-0000-0000-0000-00000000000a	2024-08-15	2024-08-16	confirmed	airbnb
986dcac8-97ef-4123-a8f5-3dd38a993833	00000000-0000-0000-0000-00000000000a	2024-08-14	2024-08-15	confirmed	airbnb
50c12e92-2dbc-4d88-afcf-51429d8466f3	00000000-0000-0000-0000-00000000000a	2024-08-13	2024-08-14	confirmed	airbnb
22ebc531-2365-4d3c-b19a-2e45659a6239	00000000-0000-0000-0000-00000000000a	2024-08-12	2024-08-13	confirmed	airbnb
3f34de05-4639-4b9d-9b5a-1a066f2536e6	00000000-0000-0000-0000-00000000000a	2024-08-11	2024-08-12	confirmed	airbnb
3bde20d1-d5b6-4adb-8718-d74df55c14ff	00000000-0000-0000-0000-00000000000a	2024-08-10	2024-08-11	confirmed	airbnb
9fb9cca4-25c9-4fae-b7b7-45ff13946d11	00000000-0000-0000-0000-00000000000a	2024-08-09	2024-08-10	confirmed	airbnb
e1d22ed4-4aa6-4515-aa2c-a29ef3e4de13	00000000-0000-0000-0000-00000000000a	2024-08-08	2024-08-09	confirmed	airbnb
2f4d7d62-dd59-4bdb-a586-abcfb21f657e	00000000-0000-0000-0000-00000000000a	2024-08-07	2024-08-08	confirmed	airbnb
560407d4-fe5d-49b5-8f0b-8ce6d12323b4	00000000-0000-0000-0000-00000000000a	2024-08-06	2024-08-07	confirmed	airbnb
727177b1-43e2-4a3b-9061-8b880590d5ff	00000000-0000-0000-0000-00000000000a	2024-08-05	2024-08-06	confirmed	airbnb
31ab7f71-e226-45b8-93dc-b6793fbd1848	00000000-0000-0000-0000-00000000000a	2024-08-04	2024-08-05	confirmed	airbnb
11d2f183-0016-4f93-ae0e-f797987c1263	00000000-0000-0000-0000-00000000000a	2024-08-03	2024-08-04	confirmed	airbnb
88c00294-bd6d-40e2-928e-82a1c1fae124	00000000-0000-0000-0000-00000000000a	2024-08-02	2024-08-03	confirmed	airbnb
5bc872f8-9218-493e-9e2d-49c4bce69eaf	00000000-0000-0000-0000-00000000000a	2024-08-01	2024-08-02	confirmed	airbnb
8774d0ba-42aa-43c6-8730-a7eca987cf64	00000000-0000-0000-0000-00000000000a	2024-07-31	2024-08-01	confirmed	airbnb
e10d209b-ef91-4ad7-b45f-8a88bd805514	00000000-0000-0000-0000-00000000000a	2024-07-30	2024-07-31	confirmed	airbnb
ee4780a5-50e9-4528-8681-66958e00fc34	00000000-0000-0000-0000-00000000000a	2024-07-29	2024-07-30	confirmed	airbnb
d65114fa-6e3d-433f-945f-517419d8ddc2	00000000-0000-0000-0000-00000000000a	2024-07-28	2024-07-29	confirmed	airbnb
4e088be4-ddfc-4233-8eef-436d47cc46c7	00000000-0000-0000-0000-00000000000a	2024-07-27	2024-07-28	confirmed	airbnb
5a1c538c-f0f7-4451-924e-e4c30259aadd	00000000-0000-0000-0000-00000000000a	2024-07-26	2024-07-27	confirmed	airbnb
8f6129dd-1ad6-4f5c-adec-99aac67af88f	00000000-0000-0000-0000-00000000000a	2024-07-25	2024-07-26	confirmed	airbnb
04351284-aabf-4b61-8029-d0fbfebfda8b	00000000-0000-0000-0000-00000000000a	2024-07-24	2024-07-25	confirmed	airbnb
c6d23dee-bcd0-47c7-abd3-60e1ffdba114	00000000-0000-0000-0000-00000000000a	2024-07-23	2024-07-24	confirmed	airbnb
03e09184-a40c-4177-931e-239290b246c3	00000000-0000-0000-0000-00000000000a	2024-07-22	2024-07-23	confirmed	airbnb
e7528bf7-3204-4d9b-a22e-29181787d932	00000000-0000-0000-0000-00000000000a	2024-07-21	2024-07-22	confirmed	airbnb
64d4fd2c-60ba-4c65-87d6-1b77b5c1c21a	00000000-0000-0000-0000-00000000000a	2024-07-20	2024-07-21	confirmed	airbnb
224a3d5c-c407-457a-b6f3-ebe050b784e6	00000000-0000-0000-0000-00000000000a	2024-07-19	2024-07-20	confirmed	airbnb
c28053e3-c985-430c-aa08-98c4afdbb469	00000000-0000-0000-0000-00000000000a	2024-07-18	2024-07-19	confirmed	airbnb
a8c65778-d651-4c0b-86dc-849db12e1f3c	00000000-0000-0000-0000-00000000000a	2024-07-17	2024-07-18	confirmed	airbnb
024214c4-1cd6-4dca-8cb8-a91b7dca7943	00000000-0000-0000-0000-00000000000a	2024-07-16	2024-07-17	confirmed	airbnb
f368cb7f-757b-43d5-84dc-2fcd4bf316f9	00000000-0000-0000-0000-00000000000a	2024-07-15	2024-07-16	confirmed	airbnb
78b33f1b-0dce-4d18-8cf1-09f16b91f5be	00000000-0000-0000-0000-00000000000a	2024-07-14	2024-07-15	confirmed	airbnb
24d02038-933b-4197-bc12-db5927527f03	00000000-0000-0000-0000-00000000000a	2024-07-13	2024-07-14	confirmed	airbnb
ff5d4c9d-39ca-4a48-a97c-8140b17ef8de	00000000-0000-0000-0000-00000000000a	2024-07-12	2024-07-13	confirmed	airbnb
f0ad62df-19fe-46fa-acd8-4e6988f6c2c3	00000000-0000-0000-0000-00000000000a	2024-07-11	2024-07-12	confirmed	airbnb
e318958d-b3c8-498c-8fad-ef3de86fa642	00000000-0000-0000-0000-00000000000a	2024-07-10	2024-07-11	confirmed	airbnb
8267a03d-3ee5-4470-b9c8-9e9ddcbcf1fe	00000000-0000-0000-0000-00000000000a	2024-07-09	2024-07-10	confirmed	airbnb
49a54fef-b3ae-464e-8591-325c402e8d0f	00000000-0000-0000-0000-00000000000a	2024-07-08	2024-07-09	confirmed	airbnb
32f23bfb-0317-4e25-88a5-fee300929ad8	00000000-0000-0000-0000-00000000000a	2024-07-07	2024-07-08	confirmed	airbnb
09a37c85-3da1-4a90-a7b5-4a51ecdb1910	00000000-0000-0000-0000-00000000000a	2024-07-06	2024-07-07	confirmed	airbnb
08733272-6aad-4e45-94d2-a71ee9ce01fd	00000000-0000-0000-0000-00000000000a	2024-07-05	2024-07-06	confirmed	airbnb
00b3c62d-893e-41ad-8335-af3e48df6848	00000000-0000-0000-0000-00000000000a	2024-07-04	2024-07-05	confirmed	airbnb
26bc5bb0-e2fa-451d-901c-20dc95db17c5	00000000-0000-0000-0000-00000000000a	2024-07-03	2024-07-04	confirmed	airbnb
7178bd0b-cfb9-4b5d-9dd8-0c29936106ae	00000000-0000-0000-0000-00000000000a	2024-07-02	2024-07-03	confirmed	airbnb
f8369790-15ca-4fda-b8fa-fdff7852f88a	00000000-0000-0000-0000-00000000000a	2024-07-01	2024-07-02	confirmed	airbnb
d9c5bbe0-e312-420d-ade4-333012d54be9	00000000-0000-0000-0000-00000000000a	2024-06-30	2024-07-01	confirmed	airbnb
7d488731-fe63-4dc0-9588-d608cfb81fec	00000000-0000-0000-0000-00000000000a	2024-06-29	2024-06-30	confirmed	airbnb
0037ec23-cc91-4fcc-b0a9-8014a6daa61d	00000000-0000-0000-0000-00000000000a	2024-06-28	2024-06-29	confirmed	airbnb
0d24cbb3-8af2-419c-b113-bf23132070de	00000000-0000-0000-0000-00000000000a	2024-06-27	2024-06-28	confirmed	airbnb
87e09caf-be7b-4673-a534-8c3973c7719a	00000000-0000-0000-0000-00000000000a	2024-06-26	2024-06-27	confirmed	airbnb
e288693e-cf38-4616-b976-888ea60cc610	00000000-0000-0000-0000-00000000000a	2024-06-25	2024-06-26	confirmed	airbnb
2e0922e1-2a36-4cab-a54c-37d5979b2019	00000000-0000-0000-0000-00000000000a	2024-06-24	2024-06-25	confirmed	airbnb
a7543aa0-b3c7-4a01-b728-76cd2e74203a	00000000-0000-0000-0000-00000000000a	2024-06-23	2024-06-24	confirmed	airbnb
a8e142b5-7fbd-40a8-9ad6-826b8f178cc2	00000000-0000-0000-0000-00000000000a	2024-06-22	2024-06-23	confirmed	airbnb
eac3a7b1-5a8f-4ea3-9adc-9a046d7602b0	00000000-0000-0000-0000-00000000000a	2024-06-21	2024-06-22	confirmed	airbnb
e6e496f7-1550-4cff-a291-60eb0c40528a	00000000-0000-0000-0000-00000000000a	2024-06-20	2024-06-21	confirmed	airbnb
772024c1-80e1-4336-8ecc-9d63fe888630	00000000-0000-0000-0000-00000000000a	2024-06-19	2024-06-20	confirmed	airbnb
3d8d4174-c944-48ff-97e7-7bd5f14729bc	00000000-0000-0000-0000-00000000000a	2024-06-18	2024-06-19	confirmed	airbnb
deda713f-98c1-4607-9224-2c079455adea	00000000-0000-0000-0000-00000000000a	2024-06-17	2024-06-18	confirmed	airbnb
eeeb438a-433c-499a-999d-69e853c1a99d	00000000-0000-0000-0000-00000000000a	2024-06-16	2024-06-17	confirmed	airbnb
6b6044e1-dd44-4d70-8a09-0bbcf881d8b3	00000000-0000-0000-0000-00000000000a	2024-06-15	2024-06-16	confirmed	airbnb
7d47a091-56a9-4ba1-b172-4c0a29aca4e0	00000000-0000-0000-0000-00000000000a	2024-06-14	2024-06-15	confirmed	airbnb
726adc5d-3cdd-4d0a-a871-90051073b8b5	00000000-0000-0000-0000-00000000000a	2024-06-13	2024-06-14	confirmed	airbnb
6da6757c-709d-40f4-8b62-f8ad0e018fc7	00000000-0000-0000-0000-00000000000a	2024-06-12	2024-06-13	confirmed	airbnb
8a5178aa-effb-4545-ad6a-3785a1f45be2	00000000-0000-0000-0000-00000000000a	2024-06-11	2024-06-12	confirmed	airbnb
466dfd18-a4b6-4bbe-9d89-1b2da7bbb002	00000000-0000-0000-0000-00000000000a	2024-06-10	2024-06-11	confirmed	airbnb
ed26c333-31f8-46c1-b602-5b60db1f6df0	00000000-0000-0000-0000-00000000000a	2024-06-09	2024-06-10	confirmed	airbnb
028aa9db-d6a7-4cd9-b2c9-3c1e77c2a04d	00000000-0000-0000-0000-00000000000a	2024-06-08	2024-06-09	confirmed	airbnb
15c9dfbc-085f-4f11-832a-ce89ed5795a8	00000000-0000-0000-0000-00000000000a	2024-06-07	2024-06-08	confirmed	airbnb
701a266f-0e2d-4bec-84c3-5dce5d268035	00000000-0000-0000-0000-00000000000a	2024-06-06	2024-06-07	confirmed	airbnb
f11b0e45-9cd3-4237-9d97-9c5f073c0d9a	00000000-0000-0000-0000-00000000000a	2024-06-05	2024-06-06	confirmed	airbnb
a8cc1a77-f5b3-44f0-825e-ee332bcc67a7	00000000-0000-0000-0000-00000000000a	2024-06-04	2024-06-05	confirmed	airbnb
7527e75e-dc16-4a80-8b1c-242575d55fd5	00000000-0000-0000-0000-00000000000a	2024-06-03	2024-06-04	confirmed	airbnb
74724ada-166f-47b6-b936-1cf4d5c04777	00000000-0000-0000-0000-00000000000a	2024-06-02	2024-06-03	confirmed	airbnb
4403f398-564c-40d2-a4ba-ad86f4435ef5	00000000-0000-0000-0000-00000000000a	2024-06-01	2024-06-02	confirmed	airbnb
1b88ef81-52db-406b-be74-54a5747da154	00000000-0000-0000-0000-00000000000a	2024-05-31	2024-06-01	confirmed	airbnb
9e3364e8-965e-4b17-bc04-c605a660833d	00000000-0000-0000-0000-00000000000a	2024-05-30	2024-05-31	confirmed	airbnb
aa54120a-15f4-4d7c-9655-dfc02c0bc0bf	00000000-0000-0000-0000-00000000000a	2024-05-29	2024-05-30	confirmed	airbnb
19854f9d-fc52-4136-b3f0-a7ce5b1cb21a	00000000-0000-0000-0000-00000000000a	2024-05-28	2024-05-29	confirmed	airbnb
e149da3a-80aa-4be5-acde-d95769e2958e	00000000-0000-0000-0000-00000000000a	2024-05-27	2024-05-28	confirmed	airbnb
f6d627ff-391f-4199-8f97-2d83d48a47e4	00000000-0000-0000-0000-00000000000a	2024-05-26	2024-05-27	confirmed	airbnb
d671e576-7d3d-40a3-aaaf-5ab4b76062b0	00000000-0000-0000-0000-00000000000a	2024-05-25	2024-05-26	confirmed	airbnb
b08a2034-dfc1-4925-b97f-14bd24729845	00000000-0000-0000-0000-00000000000a	2024-05-24	2024-05-25	confirmed	airbnb
a1096623-7bf4-40b2-bf68-b709109218f8	00000000-0000-0000-0000-00000000000a	2024-05-23	2024-05-24	confirmed	airbnb
5cb90620-430b-4566-91cd-27225bf7c11d	00000000-0000-0000-0000-00000000000a	2024-05-22	2024-05-23	confirmed	airbnb
725ea9f5-6439-4d4d-8cac-62102c2765fb	00000000-0000-0000-0000-00000000000a	2024-05-21	2024-05-22	confirmed	airbnb
23fc69c5-ebee-4df8-8552-ed4aaf65f196	00000000-0000-0000-0000-00000000000a	2024-05-20	2024-05-21	confirmed	airbnb
eaff9d5f-7859-42c8-82fa-14b92e5fcab3	00000000-0000-0000-0000-00000000000a	2024-05-19	2024-05-20	confirmed	airbnb
c45e4839-1b52-4f46-9a16-3595270e3590	00000000-0000-0000-0000-00000000000a	2024-05-18	2024-05-19	confirmed	airbnb
6d60b419-a68b-434c-9c66-9b043fee9733	00000000-0000-0000-0000-00000000000a	2024-05-17	2024-05-18	confirmed	airbnb
9e781601-ec7b-4393-99c8-cde6151ec4cd	00000000-0000-0000-0000-00000000000a	2024-05-16	2024-05-17	confirmed	airbnb
0217a26a-50e2-480f-adab-c5871a52f474	00000000-0000-0000-0000-00000000000a	2024-05-15	2024-05-16	confirmed	airbnb
f60d96bc-783c-4a09-97ff-21514c26f2a0	00000000-0000-0000-0000-00000000000a	2024-05-14	2024-05-15	confirmed	airbnb
a9cd4230-d492-4ffb-88e7-1fbd425b8705	00000000-0000-0000-0000-00000000000a	2024-05-13	2024-05-14	confirmed	airbnb
ad4d4dfc-0f1c-4a8e-9ae1-a749c08c3fe4	00000000-0000-0000-0000-00000000000a	2024-05-12	2024-05-13	confirmed	airbnb
2fae58b3-4de0-428c-9048-cc5f4f1b9e12	00000000-0000-0000-0000-00000000000a	2024-05-11	2024-05-12	confirmed	airbnb
a9ca2b55-b3c5-4463-a17d-ac7309e80ef6	00000000-0000-0000-0000-00000000000a	2024-05-10	2024-05-11	confirmed	airbnb
20c80f04-f0c2-454a-8d4f-6364b8827307	00000000-0000-0000-0000-00000000000a	2024-05-09	2024-05-10	confirmed	airbnb
1c54ae2e-c77d-4504-8298-7ec63b223486	00000000-0000-0000-0000-00000000000a	2024-05-08	2024-05-09	confirmed	airbnb
5b45124b-2250-4e69-9bd7-611e56976163	00000000-0000-0000-0000-00000000000a	2024-05-07	2024-05-08	confirmed	airbnb
e609e138-f186-4beb-8eb0-d78ad59230e4	00000000-0000-0000-0000-00000000000a	2024-05-06	2024-05-07	confirmed	airbnb
6cbfe6eb-4bd1-44e6-8a39-bf2f38023bab	00000000-0000-0000-0000-00000000000a	2024-05-05	2024-05-06	confirmed	airbnb
a6ee6ddb-83d0-4e72-ab09-3faa2bbf282c	00000000-0000-0000-0000-00000000000a	2024-05-04	2024-05-05	confirmed	airbnb
5d1a2dfa-b079-40c2-b43e-e03670770499	00000000-0000-0000-0000-00000000000a	2024-05-03	2024-05-04	confirmed	airbnb
0b66e52d-e2cf-4c69-a655-bb4002a5fbc3	00000000-0000-0000-0000-00000000000a	2024-05-02	2024-05-03	confirmed	airbnb
3cf674e1-c01b-4ef5-af1c-3be949e3245d	00000000-0000-0000-0000-00000000000a	2024-05-01	2024-05-02	confirmed	airbnb
20ecaf2b-e8d8-4ef2-b409-328c851ad1ae	00000000-0000-0000-0000-00000000000a	2024-04-30	2024-05-01	confirmed	airbnb
6e6f2ac3-3f0f-4867-9d23-77ce8b68c2e9	00000000-0000-0000-0000-00000000000a	2024-04-29	2024-04-30	confirmed	airbnb
12c3a0ca-92ad-4124-8726-52ac4ac8bff5	00000000-0000-0000-0000-00000000000a	2024-04-28	2024-04-29	confirmed	airbnb
c62181ce-bcae-4fe9-8c3a-6aeeff3541d1	00000000-0000-0000-0000-00000000000a	2024-04-27	2024-04-28	confirmed	airbnb
ae530609-f428-4428-9911-12a772a6c510	00000000-0000-0000-0000-00000000000a	2024-04-26	2024-04-27	confirmed	airbnb
7163fe1f-ca49-40db-99f4-8c46387662fc	00000000-0000-0000-0000-00000000000a	2024-04-25	2024-04-26	confirmed	airbnb
c2c54678-e760-459d-aef0-47f049110a0c	00000000-0000-0000-0000-00000000000a	2024-04-24	2024-04-25	confirmed	airbnb
ca44a9bf-21cb-4188-b102-4d15f01ba93e	00000000-0000-0000-0000-00000000000a	2024-04-23	2024-04-24	confirmed	airbnb
d5922e5b-d069-44c3-aa74-59f32a373240	00000000-0000-0000-0000-00000000000a	2024-04-22	2024-04-23	confirmed	airbnb
8d8cb53f-815b-4c58-964d-a24b0e241c59	00000000-0000-0000-0000-00000000000a	2024-04-21	2024-04-22	confirmed	airbnb
457392b1-faf6-4207-a834-4360d908ce15	00000000-0000-0000-0000-00000000000a	2024-04-20	2024-04-21	confirmed	airbnb
50c05afe-69f0-4de1-9165-9846367051a7	00000000-0000-0000-0000-00000000000a	2024-04-19	2024-04-20	confirmed	airbnb
67ddeb0d-8951-48a6-aadd-a883a6dda7b3	00000000-0000-0000-0000-00000000000a	2024-04-18	2024-04-19	confirmed	airbnb
c53c4bdb-0e75-4659-8f73-d5b2418c9f08	00000000-0000-0000-0000-00000000000a	2024-04-17	2024-04-18	confirmed	airbnb
d0cdb417-8383-49ac-ae0a-1e344a247091	00000000-0000-0000-0000-00000000000a	2024-04-16	2024-04-17	confirmed	airbnb
0c0e1b6c-a4a4-4e81-bfab-1bb9497abd3d	00000000-0000-0000-0000-00000000000a	2024-04-15	2024-04-16	confirmed	airbnb
5d574286-2ce7-4e95-b8f3-d05cbad0ffdb	00000000-0000-0000-0000-00000000000a	2024-04-14	2024-04-15	confirmed	airbnb
8768f509-b475-447a-ae56-efba35b2ec82	00000000-0000-0000-0000-00000000000a	2024-04-13	2024-04-14	confirmed	airbnb
8e7f88ef-0ddb-4d42-a3d0-4c70151d774e	00000000-0000-0000-0000-00000000000a	2024-04-12	2024-04-13	confirmed	airbnb
748390e4-cd31-4331-9701-2da5964ae348	00000000-0000-0000-0000-00000000000a	2024-04-11	2024-04-12	confirmed	airbnb
773efd02-c138-418d-a2c9-7ea8b221c80a	00000000-0000-0000-0000-00000000000a	2024-04-10	2024-04-11	confirmed	airbnb
4d18901a-d7c2-485b-8b0e-4e902296c8e9	00000000-0000-0000-0000-00000000000a	2024-04-09	2024-04-10	confirmed	airbnb
744bc7c9-c4f7-4d99-b72f-82a56d1114ba	00000000-0000-0000-0000-00000000000a	2024-04-08	2024-04-09	confirmed	airbnb
17c41437-3c49-4b06-b9bd-b1ca90284257	00000000-0000-0000-0000-00000000000a	2024-04-07	2024-04-08	confirmed	airbnb
d90bf42e-fb2c-4781-9113-182e7aeaefb2	00000000-0000-0000-0000-00000000000a	2024-04-06	2024-04-07	confirmed	airbnb
23a5a103-f0b4-4a30-bd71-3b5716e966d4	00000000-0000-0000-0000-00000000000a	2024-04-05	2024-04-06	confirmed	airbnb
884a7374-f6ff-45ee-87aa-19c12291b645	00000000-0000-0000-0000-00000000000a	2024-04-04	2024-04-05	confirmed	airbnb
cf864ae1-d65c-4221-9c9f-9d12e141d0eb	00000000-0000-0000-0000-00000000000a	2024-04-03	2024-04-04	confirmed	airbnb
0c85730c-87f8-4426-b00c-75f07b35e06d	00000000-0000-0000-0000-00000000000a	2024-04-02	2024-04-03	confirmed	airbnb
5cfef335-69a2-4e96-8b88-8b2651ab88fb	00000000-0000-0000-0000-00000000000a	2024-04-01	2024-04-02	confirmed	airbnb
5264af26-4142-4893-9f4e-4ff21d606d4d	00000000-0000-0000-0000-00000000000a	2024-03-31	2024-04-01	confirmed	airbnb
0c86b884-da4c-4428-8963-f8f7aa9c652b	00000000-0000-0000-0000-00000000000a	2024-03-30	2024-03-31	confirmed	airbnb
6ae88e01-7776-4684-93f4-875505f5d4a1	00000000-0000-0000-0000-00000000000a	2024-03-29	2024-03-30	confirmed	airbnb
84c97f36-9006-46ea-803d-7c6a0ab12fdb	00000000-0000-0000-0000-00000000000a	2024-03-28	2024-03-29	confirmed	airbnb
9ec5691b-6061-4470-9c63-edbb25646345	00000000-0000-0000-0000-00000000000a	2024-03-27	2024-03-28	confirmed	airbnb
04f06609-632d-4e3b-89dd-c89c872729b7	00000000-0000-0000-0000-00000000000a	2024-03-26	2024-03-27	confirmed	airbnb
ec0143f0-426d-4126-a903-83622aa051d7	00000000-0000-0000-0000-00000000000a	2024-03-25	2024-03-26	confirmed	airbnb
e0f7e097-0af4-494d-b84f-0cc5cf6f21a1	00000000-0000-0000-0000-00000000000a	2024-03-24	2024-03-25	confirmed	airbnb
2aefe8e4-ea6f-498d-b765-4419f9b0909f	00000000-0000-0000-0000-00000000000a	2024-03-23	2024-03-24	confirmed	airbnb
66a8ac75-8aa7-421c-89f7-a780ae045a83	00000000-0000-0000-0000-00000000000a	2024-03-22	2024-03-23	confirmed	airbnb
04692aa0-dd2d-41e6-ad12-442e9a9e59e0	00000000-0000-0000-0000-00000000000a	2024-03-21	2024-03-22	confirmed	airbnb
bead92d1-e101-4d24-b95e-923759017519	00000000-0000-0000-0000-00000000000a	2024-03-20	2024-03-21	confirmed	airbnb
6eb0fc4f-9bdb-4e44-beba-878147f27d28	00000000-0000-0000-0000-00000000000a	2024-03-19	2024-03-20	confirmed	airbnb
e881cfe9-e8a2-418c-b40b-f54a96036481	00000000-0000-0000-0000-00000000000a	2024-03-18	2024-03-19	confirmed	airbnb
c9043460-62e2-47a5-936d-18200d68b21d	00000000-0000-0000-0000-00000000000a	2024-03-17	2024-03-18	confirmed	airbnb
c4902baa-4d09-41c4-8842-e8ab3efd48ec	00000000-0000-0000-0000-00000000000a	2024-03-16	2024-03-17	confirmed	airbnb
569ef375-1a91-4829-9c3d-0088f98dd7c8	00000000-0000-0000-0000-00000000000a	2024-03-15	2024-03-16	confirmed	airbnb
5b004ac7-3624-469f-b608-c86bd107564e	00000000-0000-0000-0000-00000000000a	2024-03-14	2024-03-15	confirmed	airbnb
2ab901e3-2ba9-434a-bb0e-84119b956798	00000000-0000-0000-0000-00000000000a	2024-03-13	2024-03-14	confirmed	airbnb
00000000-0000-0000-0000-0000000000b1	00000000-0000-0000-0000-00000000000b	2021-06-16	2026-12-10	confirmed	channex
00000000-0000-0000-0000-0000000000b2	00000000-0000-0000-0000-00000000000b	2021-03-08	2021-04-27	confirmed	channex
00000000-0000-0000-0000-0000000000c1	00000000-0000-0000-0000-00000000000c	2024-03-13	2026-12-09	confirmed	airbnb
\.


--
-- Data for Name: reservation_events; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.reservation_events (id, property_id, log_id, reservation_id, kind, detail, actor_id, created_at) FROM stdin;
b90a0000-08b4-414f-8f50-047ab4402680	00000000-0000-0000-0000-00000000000a	\N	\N	no_show	{}	00000000-0000-0000-0000-0000000000e2	2026-12-07 20:04:45.464892+00
ff91a53e-c1fa-469d-9862-895cb2500efe	00000000-0000-0000-0000-00000000000a	\N	\N	checkin	{}	00000000-0000-0000-0000-0000000000e3	2026-12-07 20:04:45.464892+00
f365e918-2909-47d4-8bd8-2b9213697c60	00000000-0000-0000-0000-00000000000a	\N	\N	checkin	{}	00000000-0000-0000-0000-0000000000e1	2026-12-07 20:04:45.464892+00
df0338fa-624f-42f2-8740-4c53c143ce97	00000000-0000-0000-0000-00000000000a	\N	\N	checkin	{}	00000000-0000-0000-0000-0000000000f1	2026-12-07 20:04:45.464892+00
326adbf5-b4e1-4551-957f-8ff0819ad32a	00000000-0000-0000-0000-00000000000a	\N	\N	previsao_hora apikey=FAKEfixKind1	{"to": "password=FAKEfixDet1", "from": "14:00", "side": "checkin"}	00000000-0000-0000-0000-0000000000e2	2026-12-07 23:07:02.177733+00
\.


--
-- Data for Name: service_providers; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.service_providers (id, account_owner_id, status) FROM stdin;
\.


--
-- Data for Name: user_roles; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.user_roles (id, user_id, role) FROM stdin;
\.


--
-- Name: account_members account_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_members
    ADD CONSTRAINT account_members_pkey PRIMARY KEY (id);


--
-- Name: guest_arrival_status guest_arrival_status_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guest_arrival_status
    ADD CONSTRAINT guest_arrival_status_pkey PRIMARY KEY (id);


--
-- Name: guide_access_logs guide_access_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guide_access_logs
    ADD CONSTRAINT guide_access_logs_pkey PRIMARY KEY (id);


--
-- Name: properties properties_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.properties
    ADD CONSTRAINT properties_pkey PRIMARY KEY (id);


--
-- Name: property_providers property_providers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_providers
    ADD CONSTRAINT property_providers_pkey PRIMARY KEY (id);


--
-- Name: property_reservations property_reservations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.property_reservations
    ADD CONSTRAINT property_reservations_pkey PRIMARY KEY (id);


--
-- Name: reservation_events reservation_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_events
    ADD CONSTRAINT reservation_events_pkey PRIMARY KEY (id);


--
-- Name: service_providers service_providers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_providers
    ADD CONSTRAINT service_providers_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);


--
-- Name: ix_segredo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_segredo ON public.guest_arrival_status USING btree (kind) WHERE (cleaning_type <> 'Qw12Er34Ty56Ui78Op90As12'::text);


--
-- Name: guest_arrival_status t_hook; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER t_hook AFTER UPDATE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.notify_hook('https://hooks.slack.com/services/T0/B0/FAKEfixTrg1');


--
-- Name: guest_arrival_status p_legit; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_legit ON public.guest_arrival_status FOR UPDATE TO authenticated USING ((property_id IS NOT NULL)) WITH CHECK ((status <> 'blocked'::text));


--
-- Name: guest_arrival_status p_r7_city; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_r7_city ON public.guest_arrival_status FOR UPDATE TO authenticated USING (((kind = 'checkin'::text) AND (cleaning_type = COALESCE(kind, 'x'::text)))) WITH CHECK ((kind = ANY (ARRAY['checkin'::text, 'checkout'::text])));


--
-- Name: guest_arrival_status p_r7_segredo; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_r7_segredo ON public.guest_arrival_status FOR SELECT TO authenticated USING ((((current_setting('request.headers'::text, true))::json ->> 'x-webhook-secret'::text) = 'FAKEfixPolR7'::text));


--
-- Name: guest_arrival_status p_r8_hint; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_r8_hint ON public.guest_arrival_status FOR SELECT TO authenticated USING ((((current_setting('request.headers'::text, true))::json ->> 'x-auth-hint'::text) = 'fxr8polhint'::text));


--
-- Name: guest_arrival_status p_r8_seg; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_r8_seg ON public.guest_arrival_status FOR UPDATE TO authenticated USING ((kind = 'fXr8Pq2Wm4-Zt6Yn8Kd-Lb3Vc5Hs'::text)) WITH CHECK ((kind = ANY (ARRAY['checkin'::text, 'checkout'::text])));


--
-- Name: guest_arrival_status p_r9_camel; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_r9_camel ON public.guest_arrival_status FOR SELECT TO authenticated USING ((((current_setting('app.k'::text, true) = 'apiKeyPrimary'::text) AND (current_setting('app.v'::text, true) = 'fxrninepolicy'::text)) OR ((current_setting('app.k'::text, true) = 'mode'::text) AND (current_setting('app.v'::text, true) = 'calm'::text))));


--
-- Name: guest_arrival_status p_segredo; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_segredo ON public.guest_arrival_status FOR SELECT TO authenticated USING ((((current_setting('request.headers'::text, true))::json ->> 'x-api-key'::text) = 'FAKEfixPol1'::text));


--
-- Name: TABLE account_member_permissions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.account_member_permissions TO leitor;


--
-- Name: TABLE account_members; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.account_members TO leitor;


--
-- Name: TABLE guest_arrival_status; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.guest_arrival_status TO leitor;


--
-- Name: TABLE guide_access_logs; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.guide_access_logs TO leitor;
GRANT SELECT,UPDATE ON TABLE public.guide_access_logs TO authenticated;


--
-- Name: COLUMN guide_access_logs.checkin_date; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(checkin_date) ON TABLE public.guide_access_logs TO authenticated;


--
-- Name: TABLE properties; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.properties TO leitor;


--
-- Name: TABLE property_providers; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.property_providers TO leitor;


--
-- Name: TABLE property_reservations; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.property_reservations TO leitor;


--
-- Name: TABLE reservation_events; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.reservation_events TO leitor;


--
-- Name: TABLE service_providers; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.service_providers TO leitor;


--
-- Name: TABLE user_roles; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.user_roles TO leitor;


--
-- PostgreSQL database dump complete
--

\unrestrict 7bjX9VTxjYntWCMXgRVpVf3nfqBQKAVReCRpMmKMK1jbohtThUg7RTh5uuXCWLs


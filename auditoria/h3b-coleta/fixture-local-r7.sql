-- Fixture LOCAL da revisão 7 (complementa fixture-local.sql). Valores FICTÍCIOS. Nunca rodar em produção.
-- Recria 3 funções da Q6 com o corpo real do repositório (main 4e55162) no formato que o pg_get_functiondef devolve,
-- e acrescenta funções e políticas com segredos fictícios em contextos SQL.
set check_function_bodies = off;
create or replace function public.can_manage_stay_authorizations(_user_id uuid, _property_id uuid)
 returns boolean language sql stable security definer set search_path to 'public' as $function$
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
$function$;
create or replace function public.internal_set_checkin_credentials_release(_arrival_status_id uuid, _actor uuid, _release boolean)
 returns void language plpgsql security definer set search_path to 'public' as $function$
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
$function$;
create or replace function public.guard_stay_authorizations()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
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
$function$;
-- segredos fictícios em contexto SQL
create or replace function public.log_reservation_event()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare
  v_api_key text := 'FAKEfixR7a';
begin
  perform dblink_connect('host=db.example.com user=app password=fakefixlower');
  perform net.http_post(url := 'https://x.example.com/f', headers := '{"apikey": "fakefixjson"}'::jsonb);
  update public.x set lease_token = p_token where lease_token = v.lease_token;
  return new;
end;
$function$;
create or replace function public.internal_set_late_checkout()
 returns void language plpgsql as $function$
begin
  -- token=FAKEfixCmt (comentário com segredo: o campo inteiro volta ao modo texto)
  perform 1;
end;
$function$;
create policy p_r7_segredo on public.guest_arrival_status for select to authenticated
  using (((current_setting('request.headers', true))::json ->> 'x-webhook-secret') = 'FAKEfixPolR7');
create policy p_r7_city on public.guest_arrival_status for update to authenticated
  using (kind = 'checkin' and cleaning_type = coalesce(kind, 'x')) with check (kind in ('checkin', 'checkout'));

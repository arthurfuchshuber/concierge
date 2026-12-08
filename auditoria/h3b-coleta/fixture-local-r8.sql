-- Fixture LOCAL da revisão 8 (complementa fixture-local.sql e fixture-local-r7.sql). Valores FICTÍCIOS.
-- Nunca rodar em produção. Funções da lista da Q6 e políticas com os caminhos de vazamento da auditoria da r7:
-- E05 (nome fraco + minúsculas), E06 (literal segmentado), concatenação, CASE/função, estruturas não reconhecidas.
set check_function_bodies = off;
create or replace function public.guard_cleaning_approval()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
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
$function$;
create or replace function public.log_stay_authorization_change()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  execute format('alter role app_user password %L', 'fxr8pwfmt');
  perform set_config('app.auth_hint', 'fxr8setcfg', false);
  insert into public.app_settings (name, api_token) values ('x', 'fxr8insert');
  return new;
end;
$function$;
create or replace function public._may_inspect_user(_uid uuid)
 returns boolean language plpgsql as $function$
begin
  -- estrutura não reconhecida: $tag$ interna; segredo com espaço dentro de $tag$
  execute $q$ select 1 $q$;
  v_api_key := $k$fxr8dollar spaced$k$;
  return true;
end;
$function$;
create or replace function public.account_member_role_of(_uid uuid, _owner uuid)
 returns text language sql stable as $function$
  select case when (_uid, _owner) in (('00000000-0000-4000-8000-000000000001'::uuid, '00000000-0000-4000-8000-000000000002'::uuid))
              then 'authorized_by_human' else 'awaiting_authorization' end;
$function$;
create policy p_r8_hint on public.guest_arrival_status for select to authenticated
  using (((current_setting('request.headers', true))::json ->> 'x-auth-hint') = 'fxr8polhint');
create policy p_r8_seg on public.guest_arrival_status for update to authenticated
  using (kind = 'fXr8Pq2Wm4-Zt6Yn8Kd-Lb3Vc5Hs') with check (kind = any (array['checkin', 'checkout']));

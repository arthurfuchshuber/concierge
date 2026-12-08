-- Fixture LOCAL da revisão 9 (complementa fixture-local.sql, -r7.sql e -r8.sql). Valores FICTÍCIOS.
-- Nunca rodar em produção. Caminho da auditoria da r8: par ('nomeCamelCase', valor) dentro de IN (...) / ANY (ARRAY[...]),
-- com valores de baixa entropia (só minúsculas) para não serem pegos pelas regras de literal opaco.
set check_function_bodies = off;
create or replace function public.user_can_access_property(_uid uuid, _property uuid)
 returns boolean language plpgsql stable security definer set search_path to 'public' as $function$
begin
  if (current_setting('app.k', true), current_setting('app.v', true)) in (('clientSecret', 'fxrninecamelone')) then
    return true;
  end if;
  if (current_setting('app.k', true), current_setting('app.v', true)) in (('CLIENTSECRET'::text, 'fxrninecamelcaps'::text)) then
    return true;
  end if;
  return exists (select 1 from public.properties p where p.id = _property and p.status in ('authenticated', 'awaiting_authorization'));
end;
$function$;
create or replace function public.member_can_see_property(_uid uuid, _property uuid)
 returns boolean language sql stable as $function$
  select current_setting('app.k', true) = any (array['refreshToken'::text, 'fxrninecameltwo'::text])
      or (current_setting('app.k', true), current_setting('app.v', true)) in ((cast('accessToken' as text), cast('fxrninecastas' as text)))
      or (current_setting('app.k', true), current_setting('app.v', true)) in (('privateKey'::"text", 'fxrninequoted'::"text"));
$function$;
create policy p_r9_camel on public.guest_arrival_status for select to authenticated
  using (((current_setting('app.k', true), current_setting('app.v', true)) in (('apiKeyPrimary', 'fxrninepolicy'), ('mode', 'calm'))));

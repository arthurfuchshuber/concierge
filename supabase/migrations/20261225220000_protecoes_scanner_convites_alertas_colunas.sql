-- =====================================================================================================
-- Proteções apontadas pelo scanner de segurança (25/12/2026), versão conferida no banco real
--
-- QUANDO APLICAR: DEPOIS de publicar o código do mesmo pull request. A tela de administração das
-- recomendações por cidade passa a ler a anotação interna pelo servidor; com o código antigo no ar, essa tela
-- (só do administrador da plataforma) pararia de abrir.
--
-- O que faz:
--   1) registro de atividade: endereço de internet e navegador deixam de ser lidos direto pelo navegador.
--      Nenhuma tela mostra esses dois dados; o servidor continua gravando e lendo normalmente;
--   2) recomendações por cidade: a anotação interna deixa de ser lida por quem não é o servidor;
--   3) convites de equipe: a data de criação não muda por escrita direta, nem nasce com data inventada;
--   4) alertas da IA: tipo e data de criação não mudam por escrita direta. Reconhecer e resolver continuam.
--
-- O que NÃO faz, de propósito:
--   - reativar pessoa da equipe sem plano: já é barrado no banco (trg_guard_account_member_direct_write), com a
--     regra de plano correta, que inclui teste grátis e pagamento em atraso dentro do período;
--   - convites de administrador: a leitura já é só de administrador; nenhuma regra nova é criada.
--
-- Um único comando (bloco DO): ou tudo entra, ou nada muda. Pode rodar de novo sem efeito colateral.
-- Não apaga nem altera nenhum dado. O servidor (service_role) e o editor SQL não são afetados.
--
-- Conferência (só leitura), rodar depois. Esperado: f, f, t, t, 2
-- select has_column_privilege('authenticated','public.account_user_activities','ip','select')  as le_ip,
--        has_column_privilege('authenticated','public.sigma_city_packs','notes','select')      as le_anotacao,
--        has_column_privilege('authenticated','public.account_user_activities','summary','select') as le_atividade,
--        has_column_privilege('authenticated','public.sigma_city_packs','city_label','select') as le_cidade,
--        (select count(*) from pg_trigger where tgname in ('trg_guard_account_invites_created_at','trg_guard_ai_alerts_update')) as gatilhos;
-- =====================================================================================================

do $mig$
declare
  v_cols text;
begin

-- 1) Registro de atividade: tudo menos endereço de internet e navegador -----------------------------------
-- Retirar a leitura de uma coluna não tem efeito enquanto existe leitura da tabela inteira. Por isso a leitura
-- da tabela sai e volta coluna por coluna, sem as duas protegidas. Quem vê quais LINHAS continua igual (RLS).
revoke select on public.account_user_activities from public, anon, authenticated;
select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into v_cols
  from information_schema.columns
 where table_schema = 'public' and table_name = 'account_user_activities'
   and column_name not in ('ip', 'user_agent');
execute format('grant select (%s) on public.account_user_activities to authenticated', v_cols);

-- 2) Recomendações por cidade: tudo menos a anotação interna (a coluna se chama "notes") ------------------
-- O visitante sem login já não lia a anotação; as permissões dele não mudam.
revoke select on public.sigma_city_packs from public, authenticated;
select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into v_cols
  from information_schema.columns
 where table_schema = 'public' and table_name = 'sigma_city_packs'
   and column_name <> 'notes';
execute format('grant select (%s) on public.sigma_city_packs to authenticated', v_cols);

-- 3) Convites de equipe: data de criação ------------------------------------------------------------------
-- SECURITY INVOKER de propósito: current_user diz se a escrita veio direto do navegador.
create or replace function public.guard_account_invite_created_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    return new;
  end if;
  if new.created_at is distinct from old.created_at then
    raise exception 'A data de criação do convite não pode ser alterada.' using errcode = '42501';
  end if;
  return new;
end;
$fn$;

drop trigger if exists trg_guard_account_invites_created_at on public.account_member_invites;
create trigger trg_guard_account_invites_created_at
  before insert or update on public.account_member_invites
  for each row execute function public.guard_account_invite_created_at();

-- 4) Alertas da IA: tipo e data de criação ----------------------------------------------------------------
create or replace function public.guard_ai_alert_identity()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
begin
  if current_user in ('authenticated', 'anon')
     and (new.kind is distinct from old.kind or new.created_at is distinct from old.created_at) then
    raise exception 'O tipo e a data do alerta não podem ser alterados.' using errcode = '42501';
  end if;
  return new;
end;
$fn$;

drop trigger if exists trg_guard_ai_alerts_update on public.ai_alerts;
create trigger trg_guard_ai_alerts_update
  before update on public.ai_alerts
  for each row execute function public.guard_ai_alert_identity();

-- 5) Trava final: se algo não ficou como esperado, nada é gravado -----------------------------------------
if has_column_privilege('authenticated', 'public.account_user_activities', 'ip', 'select')
   or has_column_privilege('authenticated', 'public.account_user_activities', 'user_agent', 'select')
   or has_column_privilege('anon', 'public.account_user_activities', 'ip', 'select')
   or has_column_privilege('authenticated', 'public.sigma_city_packs', 'notes', 'select')
   or has_column_privilege('anon', 'public.sigma_city_packs', 'notes', 'select') then
  raise exception 'Uma coluna protegida continuou visível. Nada foi alterado.';
end if;
if not has_column_privilege('authenticated', 'public.sigma_city_packs', 'city_label', 'select')
   or not has_column_privilege('service_role', 'public.sigma_city_packs', 'notes', 'select')
   or not has_column_privilege('service_role', 'public.account_user_activities', 'ip', 'select') then
  raise exception 'Uma leitura legítima teria sido perdida. Nada foi alterado.';
end if;

end;
$mig$;

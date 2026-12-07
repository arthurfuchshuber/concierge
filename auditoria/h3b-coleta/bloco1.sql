-- BLOCO 1 de 4 · Estrutura e permissões (Q1, Q2, Q3, Q4, Q5, Q7, Q8, Q9, Q16)
-- Somente leitura: um único SELECT, sem nenhuma escrita.
select b.consulta, b.descricao,
       jsonb_array_length(b.resultado) as linhas,
       length(b.resultado::text) as tamanho_caracteres,
       b.resultado
from (
select 'Q1' as consulta, 'Políticas RLS com expressões completas' as descricao,
       coalesce(jsonb_agg(to_jsonb(x) order by x.tablename, x.policyname), '[]'::jsonb) as resultado
from (
  select tablename, policyname, permissive, roles, cmd, qual, with_check
  from pg_policies
  where schemaname = 'public'
    and tablename in ('guest_arrival_status', 'guide_access_logs', 'service_providers',
                      'property_providers', 'reservation_events')
) x
union all
select 'Q2', 'RLS ligada e forçada',
       coalesce(jsonb_agg(to_jsonb(x) order by x.tabela), '[]'::jsonb)
from (
  select c.relname as tabela, c.relrowsecurity as rls_ligada, c.relforcerowsecurity as rls_forcada
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname in ('guest_arrival_status', 'guide_access_logs', 'service_providers',
                      'property_providers', 'reservation_events')
) x
union all
select 'Q3', 'Privilégios de tabela por papel',
       coalesce(jsonb_agg(to_jsonb(x) order by x.tabela, x.papel), '[]'::jsonb)
from (
  select t.tbl as tabela, r.papel,
         has_table_privilege(r.papel, format('public.%I', t.tbl), 'SELECT')     as sel,
         has_table_privilege(r.papel, format('public.%I', t.tbl), 'INSERT')     as ins,
         has_table_privilege(r.papel, format('public.%I', t.tbl), 'UPDATE')     as upd,
         has_table_privilege(r.papel, format('public.%I', t.tbl), 'DELETE')     as del,
         has_table_privilege(r.papel, format('public.%I', t.tbl), 'TRUNCATE')   as trunc,
         has_table_privilege(r.papel, format('public.%I', t.tbl), 'REFERENCES') as refs,
         has_table_privilege(r.papel, format('public.%I', t.tbl), 'TRIGGER')    as trig
  from (values ('guest_arrival_status'), ('guide_access_logs'), ('service_providers'),
               ('property_providers'), ('reservation_events')) as t(tbl)
  cross join (values ('anon'), ('authenticated'), ('service_role')) as r(papel)
) x
union all
select 'Q4', 'Privilégios por coluna de authenticated',
       coalesce(jsonb_agg(to_jsonb(x) order by x.tabela, x.posicao), '[]'::jsonb)
from (
  select c.relname as tabela, a.attnum as posicao, a.attname as coluna,
         has_column_privilege('authenticated', c.oid, a.attnum, 'INSERT') as ins,
         has_column_privilege('authenticated', c.oid, a.attnum, 'UPDATE') as upd,
         array_to_string(a.attacl, ', ') as acl_explicita_texto,
         (select jsonb_agg(jsonb_build_object(
                    'beneficiario', case when e.grantee = 0 then 'PUBLIC' else coalesce(gr.rolname, e.grantee::text) end,
                    'concedente',   coalesce(go.rolname, e.grantor::text),
                    'privilegio',   e.privilege_type,
                    'repassavel',   e.is_grantable)
                  order by gr.rolname, e.privilege_type)
          from aclexplode(a.attacl) e
          left join pg_roles gr on gr.oid = e.grantee
          left join pg_roles go on go.oid = e.grantor) as acl_explicita_detalhada
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  where n.nspname = 'public'
    and c.relname in ('guest_arrival_status', 'guide_access_logs')
) x
union all
select 'Q5', 'Gatilhos com definição completa',
       coalesce(jsonb_agg(to_jsonb(x) order by x.tabela, x.gatilho), '[]'::jsonb)
from (
  select c.relname as tabela, t.tgname as gatilho,
         case t.tgenabled when 'O' then 'ligado' when 'D' then 'desligado'
                          when 'R' then 'replica' when 'A' then 'sempre' end as estado,
         p.proname as funcao, p.prosecdef as security_definer,
         pg_get_triggerdef(t.oid) as definicao
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
  join pg_proc p on p.oid = t.tgfoid
  where n.nspname = 'public'
    and c.relname in ('guest_arrival_status', 'guide_access_logs', 'service_providers',
                      'property_providers', 'property_reservations')
    and not t.tgisinternal
) x
union all
select 'Q7', 'Quem pode executar as funções',
       coalesce(jsonb_agg(to_jsonb(x) order by x.funcao, x.argumentos), '[]'::jsonb)
from (
  select p.proname as funcao,
         pg_get_function_identity_arguments(p.oid) as argumentos,
         has_function_privilege('anon', p.oid, 'EXECUTE')          as anon,
         has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
         has_function_privilege('service_role', p.oid, 'EXECUTE')  as service_role
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in ('user_can_access_property', 'member_can_see_property', 'member_sees_all_properties',
                      'has_member_permission', 'has_role', 'is_account_member', 'account_member_role_of',
                      'can_manage_stay_authorizations', 'can_access_stakeholder_data',
                      'guard_stay_authorizations', 'log_stay_authorization_change', 'guard_cleaning_approval',
                      'guard_cleaning_price_change', 'log_reservation_event', 'touch_updated_at',
                      'internal_set_checkin_credentials_release', 'internal_set_late_checkout',
                      'merge_duplicate_stay', '_may_inspect_user')
) x
union all
select 'Q8a', 'Restrições de guest_arrival_status',
       coalesce(jsonb_agg(to_jsonb(x) order by x.restricao), '[]'::jsonb)
from (
  select con.conname as restricao, con.contype as tipo, pg_get_constraintdef(con.oid) as definicao
  from pg_constraint con
  join pg_class c on c.oid = con.conrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'guest_arrival_status'
) x
union all
select 'Q8b', 'Índices de guest_arrival_status',
       coalesce(jsonb_agg(to_jsonb(x) order by x.indexname), '[]'::jsonb)
from (
  select indexname, indexdef
  from pg_indexes
  where schemaname = 'public' and tablename = 'guest_arrival_status'
) x
union all
select 'Q9', 'Colunas de guest_arrival_status',
       coalesce(jsonb_agg(to_jsonb(x) order by x.posicao), '[]'::jsonb)
from (
  select ordinal_position as posicao, column_name, data_type, is_nullable, column_default
  from information_schema.columns
  where table_schema = 'public' and table_name = 'guest_arrival_status'
) x
union all
select 'Q16', 'Inventário exploratório: funções cujo código cita as tabelas',
       coalesce(jsonb_agg(to_jsonb(x) order by x.esquema, x.funcao), '[]'::jsonb)
from (
  select n.nspname as esquema, p.proname as funcao,
         pg_get_function_identity_arguments(p.oid) as argumentos,
         p.prosecdef as security_definer,
         p.prosrc ilike '%guest_arrival_status%' as cita_guest_arrival_status,
         p.prosrc ilike '%guide_access_logs%'    as cita_guide_access_logs,
         p.prosrc ilike '%service_providers%'    as cita_service_providers
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname not in ('pg_catalog', 'information_schema')
    and (p.prosrc ilike '%guest_arrival_status%'
         or p.prosrc ilike '%guide_access_logs%'
         or p.prosrc ilike '%service_providers%')
) x
) b
order by array_position(array['Q1','Q2','Q3','Q4','Q5','Q7','Q8a','Q8b','Q9','Q16'], b.consulta);

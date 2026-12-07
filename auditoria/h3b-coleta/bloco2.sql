-- BLOCO 2 de 4 · Definições completas das funções (Q6)
-- Somente leitura. Uma linha por função; a coluna "definicao" traz o código inteiro.
select 'Q6' as consulta,
       p.proname as funcao,
       pg_get_function_identity_arguments(p.oid) as argumentos,
       p.prosecdef as security_definer,
       case p.provolatile when 'i' then 'immutable' when 's' then 'stable' when 'v' then 'volatile' end as volatilidade,
       array_to_string(p.proconfig, '; ') as configuracao,
       length(pg_get_functiondef(p.oid)) as tamanho_caracteres,
       pg_get_functiondef(p.oid) as definicao
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prokind = 'f'
  and p.proname in ('user_can_access_property', 'member_can_see_property', 'member_sees_all_properties',
                    'has_member_permission', 'has_role', 'is_account_member', 'account_member_role_of',
                    'can_manage_stay_authorizations', 'can_access_stakeholder_data',
                    'guard_stay_authorizations', 'log_stay_authorization_change', 'guard_cleaning_approval',
                    'guard_cleaning_price_change', 'log_reservation_event', 'touch_updated_at',
                    'internal_set_checkin_credentials_release', 'internal_set_late_checkout',
                    'merge_duplicate_stay', '_may_inspect_user')
order by p.proname, argumentos;

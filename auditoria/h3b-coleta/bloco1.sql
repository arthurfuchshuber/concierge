-- BLOCO 1 de 4 · Estrutura e permissões (Q1, Q2, Q3, Q4, Q5, Q7, Q8, Q9, Q16)
-- Somente leitura: um único SELECT, sem nenhuma escrita. Revisão 7 (consultas idênticas desde a revisão 2; muda só o motor de proteção).
-- Proteção de segredos (revisão 7, igual nos 4 blocos):
--   * TODO texto do resultado passa pelo motor de proteção antes de sair do banco. Números, booleanos, datas e
--     nulos não são texto e saem como estão.
--   * Campos de texto livre (comandos de cron, retornos, configurações, nomes) usam o modo texto: a cadeia M1..M8
--     e o detector residual da revisão 6, sem mudança.
--   * Campos de código SQL (definicao, qual, with_check, indexdef, column_default) usam o modo SQL quando a
--     estrutura de literais pode ser lida com segurança; senão voltam ao modo texto, com o motivo informado.
--   * Se sobrar vestígio de segredo, o texto inteiro vira "[omitido: possível segredo não mascarado com
--     segurança]". As colunas textos_alterados_pela_mascara, textos_omitidos_inteiros,
--     campos_sql_lidos_por_contexto, campos_sql_em_modo_texto e textos_nao_exibidos_integralmente dizem
--     exatamente quais textos não saíram inteiros e por quê.
--   * As referências de grupo da substituição usam literais E'\\1' etc. (iguais em standard_conforming_strings
--     ON e OFF). Nenhum outro literal usa barra invertida.
with recursive b0 as (
  select u.consulta as id, u.consulta, u.descricao, u.resultado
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
  ) u
),
-- ===== MOTOR DE PROTEÇÃO (idêntico nos 4 blocos) · revisão 7 =====
-- Percorre TODO texto do resultado (qualquer profundidade do JSON). Cada texto é lido em um de dois modos:
--   * modo texto: cadeia M1..M8 e detector residual da revisão 6, sem nenhuma mudança (rígido);
--   * modo SQL: só para campos de código SQL (definicao, qual, with_check, indexdef, column_default) cuja estrutura
--     de literais pode ser lida com segurança. Separa código de literal pela paridade das aspas simples: no código,
--     um valor sem aspas é identificador ou expressão do SQL (não pode ser segredo); dentro de literal, tudo é
--     tratado como no modo texto. Se o campo tiver comentário com aspas ou nome sensível, comentário de bloco,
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
         f.caminho[cardinality(f.caminho)] in ('definicao', 'qual', 'with_check', 'indexdef', 'column_default') as campo_sql,
         f.caminho[cardinality(f.caminho)] = 'acl_explicita_texto'
           and (f.valor #>> '{}') ~ '^([A-Za-z0-9_-]+)?=[arwdDxtmXUCTcsA*]*/[A-Za-z0-9_-]+(, ([A-Za-z0-9_-]+)?=[arwdDxtmXUCTcsA*]*/[A-Za-z0-9_-]+)*$' as campo_acl
  from folhas f
  where jsonb_typeof(f.valor) = 'string'
),
classificados as (
  select t.id, t.caminho, t.original, t.campo_sql, t.campo_acl,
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
           when t.original ~* ('(?<=^[^'']*(''[^'']*''[^'']*)*)--(([^''' || chr(10) || chr(13) || ']*''[^''' || chr(10) || chr(13) || ']*'')*[^''' || chr(10) || chr(13) || ']*''[^''' || chr(10) || chr(13) || ']*([' || chr(10) || chr(13) || ']|$)|[^' || chr(10) || chr(13) || ']*([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=|:(?!:)|%(25)*3[Dd]|%(25)*3[Aa]))')
             then 'comentário de linha com aspas em número ímpar ou nome sensível com separador'
           when t.original ~ '(?<=^[^'']*(''[^'']*''[^'']*)*)"[^"]*'''
             then 'identificador entre aspas duplas com apóstrofo'
         end as motivo_modo_texto
  from textos t
),
mascarados as (
  select t.id, t.caminho, t.original, t.campo_sql, t.motivo_modo_texto,
         case when t.campo_sql and t.motivo_modo_texto is null then 'sql'
              when t.campo_acl then 'acl' else 'texto' end as modo,
         case when t.campo_acl then t.original
              when t.campo_sql and t.motivo_modo_texto is null
           then regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
           coalesce(t.original, ''),
           -- M1: credenciais em URL (esquema://usuario:senha@host)
           '(://)[^/@[:space:]"'']+@', E'\\1[omitido]@', 'g'),
           -- M1b: o mesmo em URL codificada, simples ou dupla (%3A%2F%2Fusuario%3Asenha%40host, %253A%252F%252F...%2540)
           '(%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff])[^/@[:space:]"''&?#]+(%(25)*40)', E'\\1[omitido]\\5', 'g'),
           -- M2: JWT completo (cabeçalho.carga.assinatura)
           'eyJ[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]*', '[omitido:jwt]', 'g'),
           -- M3a: prefixos conhecidos de chaves (Supabase, Stripe, GitHub, GitLab, Slack)
           '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|pk_live_|pk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-|xox[abprs]-)[A-Za-z0-9_.-]+', '[omitido:chave]', 'g'),
           -- M3b: formatos com estrutura (AWS, Google, SendGrid, Resend, OpenAI/Anthropic)
           'A(KIA|SIA)[A-Z0-9]{16}|AIza[0-9A-Za-z_-]{35}|SG[.][A-Za-z0-9_-]{16,}[.][A-Za-z0-9_-]{16,}|[[:<:]]re_[A-Za-z0-9_]{16,}|[[:<:]]sk-[A-Za-z0-9_-]{20,}', '[omitido:chave]', 'g'),
           -- M3c: webhooks cujo segredo está no caminho da URL (Slack, Discord, Telegram)
           '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[^[:space:]"''?#&]+', E'\\1[omitido]', 'g'),
           -- M4: Bearer / Basic, com espaço literal ou codificado (%20, %2520, +) e concatenação ('Bearer ' || 'valor')
           '(bearer|basic)([[:space:]]|%(25)*20|[+])+(''[[:space:]]*[|][|][[:space:]]*'')?([^[:space:]"'',;}&%]|%(25)*(?!(2[0Cc6]|7[Dd]|22|27|3[Bb]))[0-9A-Fa-f]{2})+', E'\\1 [omitido]', 'gi'),
           -- S5a: código, nome FORTE (último componente key, token, secret, password...) + separador + literal entre aspas ('...', E'...', "...")
           '(^|[^A-Za-z0-9_])(((([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([_.-]|%(25)*(5[Ff]|2[Dd]|2[Ee])))?([Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Pp][Aa][Ss][Ss]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])|(([Xx]-|[Pp][Rr][Oo][Xx][Yy]-)?[Aa][Uu][Tt][Hh][Oo][Rr][Ii][Zz][Aa][Tt][Ii][Oo][Nn]))([[:space:]]+([Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*([[:space:]]+([Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?([(][0-9, ]*[)])?([[][]])?([[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*[(]*)(?<=^[^'']*(''[^'']*''[^'']*)*)(?![Ee]?[''"]([Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)([Ee]?''[^'']*''|"[^"]*")', E'\\1\\2[omitido]', 'g'),
           -- S5b: código, nome sensível + literal entre aspas que NÃO é valor de enum (minúsculas e _, ou vazio)
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([[:space:]]+([Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*([[:space:]]+([Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?([(][0-9, ]*[)])?([[][]])?([[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*[(]*)(?<=^[^'']*(''[^'']*''[^'']*)*)(?![Ee]?[''"]([Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)(?![Ee]?''([a-z]+(_[a-z]+)*)?''|"([a-z]+(_[a-z]+)*)?")([Ee]?''[^'']*''|"[^"]*")', E'\\1\\2[omitido]', 'g'),
           -- S5c: DENTRO de literal (conninfo, URL, JSON), nome sensível + separador: qualquer valor
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*)(?<=^[^'']*''([^'']*''[^'']*'')*[^'']*)(?![''"]{0,2}([Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)("[^"]*"|[^[:space:],&;}"'')]+)', E'\\1\\2[omitido]', 'g'),
           -- S5d: código, nome sensível + valor sem aspas que NÃO é expressão SQL (identificador minúsculo, palavra-chave, função, número curto, $n)
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([[:space:]]+([Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*([[:space:]]+([Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?([(][0-9, ]*[)])?([[][]])?([[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*)(?<=^[^'']*(''[^'']*''[^'']*)*)(?!(([a-z_][a-z0-9_]*|(NULL|TRUE|FALSE|CASE|ANY|ALL|SOME|NOT|EXISTS|ARRAY|ROW|NEW|OLD|DEFAULT|COALESCE|NULLIF|GREATEST|LEAST|CURRENT_DATE|CURRENT_TIMESTAMP|CURRENT_USER|SESSION_USER|LOCALTIMESTAMP)|[A-Z][A-Z_]*(?=[[:space:]]*[(.]))([.][A-Za-z_][A-Za-z0-9_]*)*(?![A-Za-z0-9_$])|-?[0-9]{1,5}([.][0-9]+)?(?![A-Za-z0-9_.])|[$][0-9]+(?![0-9])|[(]|[''"]|[Ee]''|[[]))(?![''"]{0,2}([Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)([^[:space:],&;}"'')(]+)', E'\\1\\2[omitido]', 'g'),
           -- M5e: nome sensível + separador CODIFICADO (%3D %3A, simples ou duplo); valor entre %22...%22 ou até delimitador codificado
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*)(?!(bearer|basic)[[:space:]]+[[]omitido)("[^"]*"|''[^'']*''|%(25)*22([^%]|%(25)*(?!22)[0-9A-Fa-f]{2})*%(25)*22|([^[:space:],&;}"'')%]|%(25)*(?!(2[0Cc6]|7[Dd]|22|27|3[Bb]))[0-9A-Fa-f]{2})+)', E'\\1\\2[omitido]', 'gi'),
           -- S6a: sequência opaca longa (40+ base64url com dígito), exceto identificador minúsculo em trechos curtos (snake_case, prefixo--UUID)
           '(?![_-]*[a-z0-9]{1,12}([_-]{1,2}[a-z0-9]{1,12})+([^A-Za-z0-9_+=-]|$))(?=[A-Za-z0-9_+=-]*[0-9])[A-Za-z0-9_+=-]{40,}', '[omitido:longo]', 'g'),
           -- M6b: sequência opaca longa (40+ base64 com dígito)
           '(?=[A-Za-z0-9+/]*[0-9])[A-Za-z0-9+/]{40,}={0,2}', '[omitido:longo]', 'g'),
           -- M7: hexadecimal longo (32+)
           '[0-9A-Fa-f]{32,}', '[omitido:hex]', 'g'),
           -- S8: literal opaco: 24+ caracteres e um trecho CONTÍNUO de 16+ letras/dígitos (+ / =) com letra e dígito (UUID, nomes e versões ficam)
           '''(?=[A-Za-z0-9_+/=.-]{24,}'')[A-Za-z0-9_+/=.-]*(?=[A-Za-z0-9+/=]*[0-9])(?=[A-Za-z0-9+/=]*[A-Za-z])[A-Za-z0-9+/=]{16,}[A-Za-z0-9_+/=.-]*''', '''[omitido:literal]''', 'g'),
           -- S5p1: par jsonb_build_object('nome', 'valor') com nome FORTE: qualquer valor
           '''((([A-Za-z0-9_.-]*[_.-])?([Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Pp][Aa][Ss][Ss]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])|(([Xx]-|[Pp][Rr][Oo][Xx][Yy]-)?[Aa][Uu][Tt][Hh][Oo][Rr][Ii][Zz][Aa][Tt][Ii][Oo][Nn])))''[[:space:]]*,[[:space:]]*[Ee]?''[^'']*''', E'''\\1'', ''[omitido]''', 'g'),
           -- S5p2: par com nome sensível e valor que NÃO é enum
           '''([A-Za-z0-9_-]*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])[A-Za-z0-9_-]*)''[[:space:]]*,[[:space:]]*[Ee]?''(?!([a-z]+(_[a-z]+)*)?'')[^'']*''', E'''\\1'', ''[omitido]''', 'g'),
           -- S5p3: par com aspas dobradas dentro de literal (EXECUTE '... ''apikey'', ''valor'' ...')
           '''''([A-Za-z0-9_-]*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])[A-Za-z0-9_-]*)''''[[:space:]]*,[[:space:]]*''''[^'']*''''', E'''''\\1'''', ''''[omitido]''''', 'g')
           else regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
           coalesce(t.original, ''),
           -- M1: credenciais em URL (esquema://usuario:senha@host)
           '(://)[^/@[:space:]"'']+@', E'\\1[omitido]@', 'g'),
           -- M1b: o mesmo em URL codificada, simples ou dupla (%3A%2F%2Fusuario%3Asenha%40host, %253A%252F%252F...%2540)
           '(%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff])[^/@[:space:]"''&?#]+(%(25)*40)', E'\\1[omitido]\\5', 'g'),
           -- M2: JWT completo (cabeçalho.carga.assinatura)
           'eyJ[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]*', '[omitido:jwt]', 'g'),
           -- M3a: prefixos conhecidos de chaves (Supabase, Stripe, GitHub, GitLab, Slack)
           '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|pk_live_|pk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-|xox[abprs]-)[A-Za-z0-9_.-]+', '[omitido:chave]', 'g'),
           -- M3b: formatos com estrutura (AWS, Google, SendGrid, Resend, OpenAI/Anthropic)
           'A(KIA|SIA)[A-Z0-9]{16}|AIza[0-9A-Za-z_-]{35}|SG[.][A-Za-z0-9_-]{16,}[.][A-Za-z0-9_-]{16,}|[[:<:]]re_[A-Za-z0-9_]{16,}|[[:<:]]sk-[A-Za-z0-9_-]{20,}', '[omitido:chave]', 'g'),
           -- M3c: webhooks cujo segredo está no caminho da URL (Slack, Discord, Telegram)
           '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[^[:space:]"''?#&]+', E'\\1[omitido]', 'g'),
           -- M4: Bearer / Basic, com espaço literal ou codificado (%20, %2520, +) e concatenação ('Bearer ' || 'valor')
           '(bearer|basic)([[:space:]]|%(25)*20|[+])+(''[[:space:]]*[|][|][[:space:]]*'')?([^[:space:]"'',;}&%]|%(25)*(?!(2[0Cc6]|7[Dd]|22|27|3[Bb]))[0-9A-Fa-f]{2})+', E'\\1 [omitido]', 'gi'),
           -- M5: nome sensível + separador LITERAL (= : := =>, sem confundir o cast ::); o nome aceita _ - . codificados e pode vir seguido de aspas, cast (::text) e parênteses; preserva "Bearer [omitido]" já mascarado por M4
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=|:(?!:))[[:space:]]*)(?!(bearer|basic)[[:space:]]+[[]omitido)("[^"]*"|''[^'']*''|[^[:space:],&;}"'')]+)', E'\\1\\2[omitido]', 'gi'),
           -- M5e: nome sensível + separador CODIFICADO (%3D %3A, simples ou duplo); valor entre %22...%22 ou até delimitador codificado
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*)(?!(bearer|basic)[[:space:]]+[[]omitido)("[^"]*"|''[^'']*''|%(25)*22([^%]|%(25)*(?!22)[0-9A-Fa-f]{2})*%(25)*22|([^[:space:],&;}"'')%]|%(25)*(?!(2[0Cc6]|7[Dd]|22|27|3[Bb]))[0-9A-Fa-f]{2})+)', E'\\1\\2[omitido]', 'gi'),
           -- M6a: sequência opaca longa (40+ base64url com dígito)
           '(?=[A-Za-z0-9_+=-]*[0-9])[A-Za-z0-9_+=-]{40,}', '[omitido:longo]', 'g'),
           -- M6b: sequência opaca longa (40+ base64 com dígito)
           '(?=[A-Za-z0-9+/]*[0-9])[A-Za-z0-9+/]{40,}={0,2}', '[omitido:longo]', 'g'),
           -- M7: hexadecimal longo (32+)
           '[0-9A-Fa-f]{32,}', '[omitido:hex]', 'g'),
           -- M8: literal SQL opaco entre aspas simples (24+ caracteres, com letra e dígito), mesmo sem nome sensível
           '''(?=[A-Za-z0-9_+/=.-]*[0-9])(?=[A-Za-z0-9_+/=.-]*[A-Za-z])[A-Za-z0-9_+/=.-]{24,}''', '''[omitido:literal]''', 'g'),
           -- M5b: pares jsonb_build_object('nome', 'valor') com nome sensível
           '''([A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*)''[[:space:]]*,[[:space:]]*''[^'']*''', E'''\\1'', ''[omitido]''', 'gi'),
           -- M5d (revisão 7): declaração PL/pgSQL 'nome tipo := literal' (o tipo separa o nome do separador)
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([[:space:]]+(constant[[:space:]]+)?[a-z_][a-z0-9_.]*([[:space:]]+(varying|precision))?([(][0-9, ]*[)])?([[][]])?([[:space:]]+not[[:space:]]+null)?)[[:space:]]*(:=|=|default[[:space:]])[[:space:]]*)([Ee]?''[^'']*''|"[^"]*")', E'\\1\\2[omitido]', 'gi')
         end as mascarado
  from classificados t
),
seguros as (
  select m.id, m.caminho, m.original, m.campo_sql, m.modo, m.motivo_modo_texto,
         case
           when m.modo = 'acl' then m.original
           when m.modo = 'sql' and (m.mascarado ~ '((([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([_.-]|%(25)*(5[Ff]|2[Dd]|2[Ee])))?([Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Pp][Aa][Ss][Ss]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])|(([Xx]-|[Pp][Rr][Oo][Xx][Yy]-)?[Aa][Uu][Tt][Hh][Oo][Rr][Ii][Zz][Aa][Tt][Ii][Oo][Nn]))([[:space:]]+([Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*([[:space:]]+([Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?([(][0-9, ]*[)])?([[][]])?([[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*[(]*(?<=^[^'']*(''[^'']*''[^'']*)*)(?![Ee]?[''"]([Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)[Ee]?[''"][A-Za-z0-9]'
            or m.mascarado ~ '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([[:space:]]+([Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*([[:space:]]+([Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?([(][0-9, ]*[)])?([[][]])?([[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*[(]*(?<=^[^'']*(''[^'']*''[^'']*)*)(?![Ee]?[''"]([Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)(?![Ee]?''([a-z]+(_[a-z]+)*)?''|"([a-z]+(_[a-z]+)*)?")[Ee]?[''"][A-Za-z0-9]'
            or m.mascarado ~ '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*(?<=^[^'']*''([^'']*''[^'']*'')*[^'']*)(?![''"]{0,2}([Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)[''"]{0,2}[A-Za-z0-9]'
            or m.mascarado ~ '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([[:space:]]+([Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*([[:space:]]+([Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?([(][0-9, ]*[)])?([[][]])?([[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*(?<=^[^'']*(''[^'']*''[^'']*)*)(?!(([a-z_][a-z0-9_]*|(NULL|TRUE|FALSE|CASE|ANY|ALL|SOME|NOT|EXISTS|ARRAY|ROW|NEW|OLD|DEFAULT|COALESCE|NULLIF|GREATEST|LEAST|CURRENT_DATE|CURRENT_TIMESTAMP|CURRENT_USER|SESSION_USER|LOCALTIMESTAMP)|[A-Z][A-Z_]*(?=[[:space:]]*[(.]))([.][A-Za-z_][A-Za-z0-9_]*)*(?![A-Za-z0-9_$])|-?[0-9]{1,5}([.][0-9]+)?(?![A-Za-z0-9_.])|[$][0-9]+(?![0-9])|[(]|[''"]|[Ee]''|[[]))(?![''"]{0,2}([Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)[A-Za-z0-9]'
            or m.mascarado ~ '''(([A-Za-z0-9_.-]*[_.-])?([Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Pp][Aa][Ss][Ss]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])|(([Xx]-|[Pp][Rr][Oo][Xx][Yy]-)?[Aa][Uu][Tt][Hh][Oo][Rr][Ii][Zz][Aa][Tt][Ii][Oo][Nn]))''[[:space:]]*,[[:space:]]*[Ee]?''[^''[]'
            or m.mascarado ~ '''[A-Za-z0-9_-]*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])[A-Za-z0-9_-]*''[[:space:]]*,[[:space:]]*[Ee]?''(?!([a-z]+(_[a-z]+)*)?'')[^''[]'
            or m.mascarado ~ '''''[A-Za-z0-9_-]*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])[A-Za-z0-9_-]*''''[[:space:]]*,[[:space:]]*''''[^''[]'
            or m.mascarado ~* 'eyJ[A-Za-z0-9_-]{8,}'
            or m.mascarado ~* '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-)'
            or m.mascarado ~* '[[:<:]]sk-[A-Za-z0-9_-]{20,}'
            or m.mascarado ~* '(bearer|basic)([[:space:]]|%(25)*20|[+])+[A-Za-z0-9]'
            or m.mascarado ~* '(bearer|basic)[[:space:]]*''[[:space:]]*[|][|][[:space:]]*''[A-Za-z0-9]'
            or m.mascarado ~* '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*(%(25)*22|["''])?(?!(bearer|basic)[[:space:]]+[[]omitido)[A-Za-z0-9]'
            or m.mascarado ~* '://[^/@[:space:]]+:[^/@[:space:]]+@'
            or m.mascarado ~* '%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff][^/@[:space:]]+%(25)*3[Aa][^/@[:space:]]+%(25)*40'
            or m.mascarado ~* '%(25)*(3[0-9]|4[1-9A-Fa-f]|5[0-9Aa]|6[1-9A-Fa-f]|7[0-9Aa])'
            or m.mascarado ~* '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[A-Za-z0-9]')
             then '[omitido: possível segredo não mascarado com segurança]'
           when m.modo = 'texto' and (m.mascarado ~* 'eyJ[A-Za-z0-9_-]{8,}'
            or m.mascarado ~* '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-)'
            or m.mascarado ~* '[[:<:]]sk-[A-Za-z0-9_-]{20,}'
            or m.mascarado ~* '(bearer|basic)([[:space:]]|%(25)*20|[+])+[A-Za-z0-9]'
            or m.mascarado ~* '(bearer|basic)[[:space:]]*''[[:space:]]*[|][|][[:space:]]*''[A-Za-z0-9]'
            or m.mascarado ~* '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=|:(?!:)|%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*(%(25)*22|["''])?(?!(bearer|basic)[[:space:]]+[[]omitido)[A-Za-z0-9]'
            or m.mascarado ~* '://[^/@[:space:]]+:[^/@[:space:]]+@'
            or m.mascarado ~* '%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff][^/@[:space:]]+%(25)*3[Aa][^/@[:space:]]+%(25)*40'
            or m.mascarado ~* '%(25)*(3[0-9]|4[1-9A-Fa-f]|5[0-9Aa]|6[1-9A-Fa-f]|7[0-9Aa])'
            or m.mascarado ~* '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[A-Za-z0-9]'
            or m.mascarado ~* '''[A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*''[[:space:]]*,[[:space:]]*''[^''[]'
            or m.mascarado ~* '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([[:space:]]+(constant[[:space:]]+)?[a-z_][a-z0-9_.]*([[:space:]]+(varying|precision))?([(][0-9, ]*[)])?([[][]])?([[:space:]]+not[[:space:]]+null)?)[[:space:]]*(:=|=|default[[:space:]])[[:space:]]*[Ee]?[''"][A-Za-z0-9]')
             then '[omitido: possível segredo não mascarado com segurança]'
           else m.mascarado
         end as texto_seguro
  from mascarados m
),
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
                                then 'mascarado em ' || regexp_count(s.texto_seguro, '[[]omitido') || ' trecho(s)'
                              else 'intacto' end)
           order by s.caminho)
           filter (where s.texto_seguro is distinct from s.original or s.texto_seguro like '[omitido: %'
                    or (s.campo_sql and s.modo = 'texto')), '[]'::jsonb)
           as textos_nao_exibidos_integralmente
  from seguros s
  group by s.id
)
-- ===== FIM DO MOTOR =====
select b.consulta, b.descricao,
       jsonb_array_length(p.doc) as linhas,
       length(p.doc::text) as tamanho_caracteres,
       coalesce(c.textos_alterados_pela_mascara, 0) as textos_alterados_pela_mascara,
       coalesce(c.textos_omitidos_inteiros, 0) as textos_omitidos_inteiros,
       coalesce(c.campos_sql_lidos_por_contexto, 0) as campos_sql_lidos_por_contexto,
       coalesce(c.campos_sql_em_modo_texto, 0) as campos_sql_em_modo_texto,
       coalesce(c.textos_nao_exibidos_integralmente, '[]'::jsonb) as textos_nao_exibidos_integralmente,
       p.doc as resultado
from b0 b
join protegido p on p.id = b.id
left join contagem c on c.id = b.id
order by array_position(array['Q1','Q2','Q3','Q4','Q5','Q7','Q8a','Q8b','Q9','Q16'], b.consulta);

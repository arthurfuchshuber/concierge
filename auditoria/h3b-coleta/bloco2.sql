-- BLOCO 2 de 4 · Definições das funções (Q6) · revisão 7
-- Somente leitura: um único SELECT, sem nenhuma escrita. Uma linha por função.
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
--   * Aqui a definição inteira (pg_get_functiondef) é lida no modo SQL quando a estrutura permite.
--     As colunas definicao_integral, situacao_da_definicao, modo_da_definicao e motivo_do_modo_texto dizem
--     se a definição saiu inteira, mascarada (quantos trechos) ou omitida, e em que modo foi lida.
--     Se for omitida, ficam só os metadados (nome, argumentos, configuração, security definer,
--     volatilidade, tamanho original).
with recursive b0 as (
  select row_number() over (order by p.proname, pg_get_function_identity_arguments(p.oid))::text as id,
         'Q6' as consulta,
         jsonb_build_object(
           'funcao', p.proname,
           'argumentos', pg_get_function_identity_arguments(p.oid),
           'security_definer', p.prosecdef,
           'volatilidade', case p.provolatile when 'i' then 'immutable' when 's' then 'stable' when 'v' then 'volatile' end,
           'configuracao', array_to_string(p.proconfig, '; '),
           'tamanho_original_da_definicao', length(pg_get_functiondef(p.oid)),
           'definicao', pg_get_functiondef(p.oid)) as resultado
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
select b.consulta,
       p.doc ->> 'funcao' as funcao,
       p.doc ->> 'argumentos' as argumentos,
       (p.doc ->> 'security_definer')::boolean as security_definer,
       p.doc ->> 'volatilidade' as volatilidade,
       p.doc ->> 'configuracao' as configuracao,
       (p.doc ->> 'tamanho_original_da_definicao')::integer as tamanho_original_da_definicao,
       coalesce(c.textos_alterados_pela_mascara, 0) as textos_alterados_pela_mascara,
       coalesce(c.textos_omitidos_inteiros, 0) as textos_omitidos_inteiros,
       (p.doc ->> 'definicao') = (b.resultado ->> 'definicao') as definicao_integral,
       d.situacao as situacao_da_definicao,
       d.modo as modo_da_definicao,
       d.motivo_do_modo_texto,
       coalesce(c.textos_nao_exibidos_integralmente, '[]'::jsonb) as textos_nao_exibidos_integralmente,
       p.doc ->> 'definicao' as definicao
from b0 b
join protegido p on p.id = b.id
left join contagem c on c.id = b.id
left join lateral (
  select s.modo, s.motivo_modo_texto as motivo_do_modo_texto,
         case when s.texto_seguro like '[omitido: %' then 'omitida inteira: possível segredo não mascarado com segurança'
              when s.texto_seguro is distinct from s.original
                then 'mascarada em ' || regexp_count(s.texto_seguro, '[[]omitido') || ' trecho(s): não é a definição integral'
              else 'integral' end as situacao
  from seguros s
  where s.id = b.id and s.caminho = array['definicao']
) d on true
order by b.id::integer;

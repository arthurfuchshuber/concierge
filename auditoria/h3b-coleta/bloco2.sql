-- BLOCO 2 de 4 · Definições das funções (Q6) · revisão 6
-- Somente leitura: um único SELECT, sem nenhuma escrita. Uma linha por função.
-- Proteção de segredos (revisão 6, igual nos 4 blocos):
--   * TODO texto do resultado (nomes, expressões, definições, comandos, retornos, valores de
--     configuração, rótulos) passa pela mesma cadeia de máscaras M1..M8 e pelo mesmo detector residual
--     antes de sair do banco. Números, booleanos, datas e nulos não são texto e saem como estão.
--   * Se sobrar vestígio de segredo, o texto inteiro vira "[omitido: possível segredo não mascarado com
--     segurança]". As colunas textos_alterados_pela_mascara e textos_omitidos_inteiros contam isso.
--   * As referências de grupo da substituição usam literais E'\\1' etc.: o PostgreSQL entrega \1 ao
--     regexp_replace com standard_conforming_strings ON ou OFF. Nenhum outro literal usa barra invertida.
--   * Aqui isso vale para a definição inteira (pg_get_functiondef), a configuração e os nomes.
--     Se a definição tiver vestígio de segredo que não dê para mascarar, ela sai omitida inteira e
--     ficam só os metadados (nome, argumentos, security definer, volatilidade, tamanho original).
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
-- ===== MOTOR DE PROTEÇÃO (idêntico nos 4 blocos) =====
-- Percorre TODO texto do resultado (qualquer profundidade do JSON), aplica a cadeia de máscaras
-- M1..M8 e o detector residual, e remonta o JSON trocando só os textos alterados.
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
  select f.id, f.caminho, f.valor #>> '{}' as original
  from folhas f
  where jsonb_typeof(f.valor) = 'string'
),
mascarados as (
  select t.id, t.caminho, t.original,
         regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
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
           '''([A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*)''[[:space:]]*,[[:space:]]*''[^'']*''', E'''\\1'', ''[omitido]''', 'gi') as mascarado
  from textos t
),
seguros as (
  select m.id, m.caminho, m.original,
         case
           when (m.mascarado ~* 'eyJ[A-Za-z0-9_-]{8,}'
            or m.mascarado ~* '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-)'
            or m.mascarado ~* '[[:<:]]sk-[A-Za-z0-9_-]{20,}'
            or m.mascarado ~* '(bearer|basic)([[:space:]]|%(25)*20|[+])+[A-Za-z0-9]'
            or m.mascarado ~* '(bearer|basic)[[:space:]]*''[[:space:]]*[|][|][[:space:]]*''[A-Za-z0-9]'
            or m.mascarado ~* '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=|:(?!:)|%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*(%(25)*22|["''])?(?!(bearer|basic)[[:space:]]+[[]omitido)[A-Za-z0-9]'
            or m.mascarado ~* '://[^/@[:space:]]+:[^/@[:space:]]+@'
            or m.mascarado ~* '%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff][^/@[:space:]]+%(25)*3[Aa][^/@[:space:]]+%(25)*40'
            or m.mascarado ~* '%(25)*(3[0-9]|4[1-9A-Fa-f]|5[0-9Aa]|6[1-9A-Fa-f]|7[0-9Aa])'
            or m.mascarado ~* '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[A-Za-z0-9]'
            or m.mascarado ~* '''[A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*''[[:space:]]*,[[:space:]]*''[^''[]')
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
         count(*) filter (where s.texto_seguro like '[omitido: %') as textos_omitidos_inteiros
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
       p.doc ->> 'definicao' as definicao
from b0 b
join protegido p on p.id = b.id
left join contagem c on c.id = b.id
order by b.id::integer;

-- BLOCO 4 de 4 · Crons e configuração (Q13a, Q13b, Q13c e complemento Q15c) · revisão 6
-- Somente leitura: um único SELECT, sem nenhuma escrita.
-- Fica separado porque o acesso ao esquema "cron" pode ser negado; se der erro de permissão,
-- os blocos 1 a 3 continuam valendo.
-- Proteção de segredos (revisão 6, igual nos 4 blocos):
--   * TODO texto do resultado (nomes, expressões, definições, comandos, retornos, valores de
--     configuração, rótulos) passa pela mesma cadeia de máscaras M1..M8 e pelo mesmo detector residual
--     antes de sair do banco. Números, booleanos, datas e nulos não são texto e saem como estão.
--   * Se sobrar vestígio de segredo, o texto inteiro vira "[omitido: possível segredo não mascarado com
--     segurança]". As colunas textos_alterados_pela_mascara e textos_omitidos_inteiros contam isso.
--   * As referências de grupo da substituição usam literais E'\\1' etc.: o PostgreSQL entrega \1 ao
--     regexp_replace com standard_conforming_strings ON ou OFF. Nenhum outro literal usa barra invertida.
--   * Aqui isso vale para comando, URL extraída do comando, return_message, jobname, schedule,
--     database, username, status, nomes e valores de configuração.
--   * Valor de configuração cujo NOME contém secret, jwt, key, password ou token sai como
--     "[omitido: nome de parâmetro sensível]" sem nem passar pela máscara.
--   * O tamanho original de cada texto livre é mantido; o conteúdo original nunca é devolvido.
--   * A URL do cron (url_sem_parametros) é cortada antes de ?, # e aspas e também passa pela máscara.
with recursive b0 as (
  select 'Q13a' as id, 'Q13a' as consulta, 'Crons que reconciliam o funil (textos protegidos)' as descricao,
         coalesce(jsonb_agg(to_jsonb(x) order by x.jobid), '[]'::jsonb) as resultado
  from (
    select j.jobid, j.jobname, j.schedule, j.active, j.database, j.username,
           length(j.command) as tamanho_original_do_comando,
           substring(j.command from 'https?://[^[:space:]"''?#]+') as url_sem_parametros,
           j.command as comando
    from cron.job j
    where j.jobname ilike any (array['%auto-checkout%', '%ops-push%'])
  ) x
  union all
  select 'Q13b', 'Q13b', 'Últimas 20 execuções desses crons (textos protegidos)',
         coalesce(jsonb_agg(to_jsonb(x) order by x.start_time desc, x.runid desc), '[]'::jsonb)
  from (
    select d.runid, j.jobname, d.status, d.start_time, d.end_time,
           length(d.return_message) as tamanho_original_do_retorno,
           d.return_message as retorno
    from cron.job_run_details d
    join cron.job j on j.jobid = d.jobid
    where j.jobname ilike any (array['%auto-checkout%', '%ops-push%'])
    order by d.start_time desc, d.runid desc
    limit 20
  ) x
  union all
  select 'Q13c', 'Q13c', 'Resumo das execuções nas últimas 24 horas',
         coalesce(jsonb_agg(to_jsonb(x) order by x.jobid, x.status), '[]'::jsonb)
  from (
    select j.jobid, j.jobname, d.status, count(*) as execucoes,
           max(d.end_time - d.start_time) as maior_duracao
    from cron.job_run_details d
    join cron.job j on j.jobid = d.jobid
    where j.jobname ilike any (array['%auto-checkout%', '%ops-push%'])
      and d.start_time >= now() - interval '24 hours'
    group by j.jobid, j.jobname, d.status
  ) x
  union all
  select 'Q15c', 'Q15c', 'Configurações observadas no banco (por banco, por papel e da sessão); NÃO é a configuração completa da API',
         jsonb_build_array(
           jsonb_build_object(
             'origem', 'pg_db_role_setting: parâmetros gravados com ALTER DATABASE / ALTER ROLE',
             'itens', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'banco', coalesce(d.datname, '(todos os bancos)'),
                        'papel', coalesce(r.rolname, '(todos os papéis)'),
                        'parametro', split_part(cfg, '=', 1),
                        'tamanho_original_do_valor', length(substr(cfg, length(split_part(cfg, '=', 1)) + 2)),
                        'valor', case when split_part(cfg, '=', 1) ~* '(secret|jwt|key|password|token)'
                                      then '[omitido: nome de parâmetro sensível]'
                                      else substr(cfg, length(split_part(cfg, '=', 1)) + 2) end)
                      order by coalesce(d.datname, ''), coalesce(r.rolname, ''), cfg)
               from pg_db_role_setting s
               left join pg_database d on d.oid = s.setdatabase
               left join pg_roles r on r.oid = s.setrole
               cross join lateral unnest(s.setconfig) as cfg
               where (d.datname is null or d.datname = current_database())
                 and (split_part(cfg, '=', 1) ilike 'pgrst.%'
                      or r.rolname in ('authenticator', 'anon', 'authenticated', 'service_role')
                      or s.setrole = 0)
             ), '[]'::jsonb)),
           jsonb_build_object(
             'origem', 'parâmetros efetivos nesta sessão do editor (papel e banco do editor, não do PostgREST)',
             'papel_da_sessao', current_user,
             'usuario_da_sessao', session_user,
             'banco', current_database(),
             'pgrst.db_max_rows', current_setting('pgrst.db_max_rows', true),
             'pgrst.db_schemas', current_setting('pgrst.db_schemas', true),
             'pgrst.db_extra_search_path', current_setting('pgrst.db_extra_search_path', true),
             'pgrst.db_pre_request', current_setting('pgrst.db_pre_request', true),
             'pgrst.db_aggregates_enabled', current_setting('pgrst.db_aggregates_enabled', true),
             'statement_timeout', current_setting('statement_timeout', true),
             'TimeZone', current_setting('TimeZone', true),
             'standard_conforming_strings', current_setting('standard_conforming_strings', true)),
           jsonb_build_object(
             'origem', 'pg_settings: parâmetros pgrst.* carregados nesta sessão',
             'itens', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'parametro', name,
                        'tamanho_original_do_valor', length(setting),
                        'valor', case when name ~* '(secret|jwt|key|password|token)'
                                      then '[omitido: nome de parâmetro sensível]' else setting end)
                      order by name)
               from pg_settings
               where name ilike 'pgrst.%'
             ), '[]'::jsonb)),
           jsonb_build_object(
             'origem', 'fora do alcance do SQL',
             'observacao', 'Variáveis de ambiente e arquivo de configuração do serviço PostgREST (por exemplo PGRST_DB_MAX_ROWS ou o campo Max rows do painel) não aparecem no banco. Ausência de valor acima não prova que não existe limite: o padrão do Supabase é 1000.')
         )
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
select b.consulta, b.descricao,
       jsonb_array_length(p.doc) as linhas,
       length(p.doc::text) as tamanho_caracteres,
       coalesce(c.textos_alterados_pela_mascara, 0) as textos_alterados_pela_mascara,
       coalesce(c.textos_omitidos_inteiros, 0) as textos_omitidos_inteiros,
       p.doc as resultado
from b0 b
join protegido p on p.id = b.id
left join contagem c on c.id = b.id
order by array_position(array['Q13a', 'Q13b', 'Q13c', 'Q15c'], b.consulta);

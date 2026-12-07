-- BLOCO 4 de 4 · Crons e configuração (Q13a, Q13b, Q13c e complemento Q15c) · revisão 5
-- Somente leitura: um único SELECT, sem nenhuma escrita.
-- Fica separado porque o acesso ao esquema "cron" pode ser negado; se der erro de permissão,
-- os blocos 1 a 3 continuam valendo.
--
-- Proteção de segredos (revisão 5):
--   * Todo texto livre (comando do cron, URL extraída do comando, return_message, valores de
--     configuração gravados no banco e valores de configuração da sessão exibidos em Q15c) passa
--     pela mesma cadeia de máscaras M1 a M7 antes de sair do banco.
--   * Texto codificado em URL (%XX, inclusive codificação dupla %25XX) é tratado sem decodificar:
--     os padrões aceitam as formas codificadas de _ - . " : = e espaço; letras ou dígitos
--     codificados (desnecessários em URL) fazem o detector residual omitir o campo.
--   * Ficam sem máscara apenas identificadores: jobid, jobname, schedule, active, database,
--     username, status, horários, contagens, nomes de banco, de papel e de parâmetro.
--   * As expressões não usam barra invertida para escapar pontos (usam [.] e classes POSIX); a única
--     barra invertida é a referência \1 / \2 na substituição, com standard_conforming_strings = on
--     (padrão do PostgreSQL e do Supabase).
--   * Depois da máscara, um detector residual procura qualquer vestígio de segredo. Se encontrar,
--     o campo inteiro é OMITIDO e só ficam o tamanho e o motivo.
--   * O tamanho original de cada texto é mantido; o conteúdo original nunca é devolvido.
--   * A URL do cron (url_sem_parametros) é cortada antes de ?, # e aspas e também passa pela máscara.
with brutos as (
  select 'comando'::text as tipo, j.jobid::text as chave, j.command as original
  from cron.job j
  where j.jobname ilike any (array['%auto-checkout%', '%ops-push%'])
  union all
  select 'url', j.jobid::text, substring(j.command from 'https?://[^[:space:]"''?#]+')
  from cron.job j
  where j.jobname ilike any (array['%auto-checkout%', '%ops-push%'])
  union all
  select 'retorno', d.runid::text, d.return_message
  from cron.job_run_details d
  join cron.job j on j.jobid = d.jobid
  where j.jobname ilike any (array['%auto-checkout%', '%ops-push%'])
  union all
  select 'config_banco_papel',
         coalesce(d.datname, '(todos os bancos)') || '|' || coalesce(r.rolname, '(todos os papéis)') || '|' || split_part(cfg, '=', 1),
         substr(cfg, length(split_part(cfg, '=', 1)) + 2)
  from pg_db_role_setting s
  left join pg_database d on d.oid = s.setdatabase
  left join pg_roles r on r.oid = s.setrole
  cross join lateral unnest(s.setconfig) as cfg
  where (d.datname is null or d.datname = current_database())
    and (split_part(cfg, '=', 1) ilike 'pgrst.%'
         or r.rolname in ('authenticator', 'anon', 'authenticated', 'service_role')
         or s.setrole = 0)
  union all
  select 'config_sessao', n, current_setting(n, true)
  from unnest(array['pgrst.db_max_rows', 'pgrst.db_schemas', 'pgrst.db_extra_search_path',
                    'pgrst.db_pre_request', 'pgrst.db_aggregates_enabled', 'statement_timeout',
                    'TimeZone', 'standard_conforming_strings']) as n
  union all
  select 'config_sessao', 'papel_da_sessao', current_user::text
  union all
  select 'config_sessao', 'usuario_da_sessao', session_user::text
  union all
  select 'config_sessao', 'banco', current_database()::text
  union all
  select 'config_pg_settings', name, setting
  from pg_settings
  where name ilike 'pgrst.%'
),
mascarados as (
  select t.tipo, t.chave, length(t.original) as tamanho_original,
         regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
           coalesce(t.original, ''),
           -- M1: credenciais em URL (esquema://usuario:senha@host)
           '(://)[^/@[:space:]"'']+@', '\1[omitido]@', 'g'),
           -- M1b: o mesmo em URL codificada, simples ou dupla (%3A%2F%2Fusuario%3Asenha%40host, %253A%252F%252F...%2540)
           '(%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff])[^/@[:space:]"''&?#]+(%(25)*40)', '\1[omitido]\5', 'g'),
           -- M2: JWT completo (cabeçalho.carga.assinatura)
           'eyJ[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]*', '[omitido:jwt]', 'g'),
           -- M3: prefixos conhecidos de chaves (Supabase, Stripe, GitHub, GitLab, Slack, AWS, Google, SendGrid, Resend, OpenAI/Anthropic)
           '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|pk_live_|pk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-|xox[abprs]-)[A-Za-z0-9_.-]+', '[omitido:chave]', 'g'),
           'A(KIA|SIA)[A-Z0-9]{16}|AIza[0-9A-Za-z_-]{35}|SG[.][A-Za-z0-9_-]{16,}[.][A-Za-z0-9_-]{16,}|[[:<:]]re_[A-Za-z0-9_]{16,}|[[:<:]]sk-[A-Za-z0-9_-]{20,}', '[omitido:chave]', 'g'),
           -- M3c: webhooks cujo segredo está no caminho da URL (Slack, Discord, Telegram)
           '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[^[:space:]"''?#&]+', '\1[omitido]', 'g'),
           -- M4: esquemas de autorização (Bearer / Basic), também com espaço codificado (%20, %2520 ou +)
           --     e com concatenação literal ('Bearer ' || 'valor'); o valor termina em delimitador
           --     literal ou codificado (%20 %2C %26 %7D %22 %27 %3B)
           '(bearer|basic)([[:space:]]|%(25)*20|[+])+(''[[:space:]]*[|][|][[:space:]]*'')?([^[:space:]"'',;}&%]|%(25)*(?!(2[0Cc6]|7[Dd]|22|27|3[Bb]))[0-9A-Fa-f]{2})+', '\1 [omitido]', 'gi'),
           -- M5: pares nome=valor, nome: valor, nome := valor ou nome => valor com separador LITERAL, cujo NOME
           --     contém auth, token, secret, key, pass, pwd, signature, cookie, session ou credential; o nome
           --     aceita _ - . codificados (%5F %2D %2E, simples ou duplos). O valor vai até o próximo
           --     delimitador literal (inclui qualquer %XX, para não deixar resto de segredo).
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?[[:space:]]*(:=|=>|[:=])[[:space:]]*)("[^"]*"|''[^'']*''|[^[:space:],&;}"'')]+)',
           '\1\2[omitido]', 'gi'),
           -- M5e: o mesmo com separador CODIFICADO (%3D ou %3A, simples ou duplo), típico de URL aninhada ou
           --     JSON codificado. Valor entre aspas codificadas (%22...%22) ou até um delimitador codificado,
           --     para preservar os parâmetros seguintes (por exemplo %26lang%3Dpt).
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?[[:space:]]*(%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*)("[^"]*"|''[^'']*''|%(25)*22([^%]|%(25)*(?!22)[0-9A-Fa-f]{2})*%(25)*22|([^[:space:],&;}"'')%]|%(25)*(?!(2[0Cc6]|7[Dd]|22|27|3[Bb]))[0-9A-Fa-f]{2})+)',
           '\1\2[omitido]', 'gi'),
           -- M6: sequências opacas longas (base64/base64url com 40+ caracteres e ao menos um dígito;
           --     o dígito evita apagar nomes longos de funções como reconcile_superseded_stays_...)
           '(?=[A-Za-z0-9_+=-]*[0-9])[A-Za-z0-9_+=-]{40,}', '[omitido:longo]', 'g'),
           '(?=[A-Za-z0-9+/]*[0-9])[A-Za-z0-9+/]{40,}={0,2}', '[omitido:longo]', 'g'),
           -- M7: hexadecimal longo (32+), típico de segredos e assinaturas
           '[0-9A-Fa-f]{32,}', '[omitido:hex]', 'g'),
           -- M5b: pares no formato jsonb_build_object('nome', 'valor') com nome sensível
           '''([A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*)''[[:space:]]*,[[:space:]]*''[^'']*''',
           '''\1'', ''[omitido]''', 'gi') as mascarado
  from brutos t
),
seguros as (
  select m.tipo, m.chave, m.tamanho_original,
         case
           when m.tamanho_original is null then null
           when m.tipo like 'config%' and m.chave ~* '(secret|jwt|key|password|token)'
             then '[omitido: nome de parâmetro sensível]'
           when (m.mascarado ~* 'eyJ[A-Za-z0-9_-]{8,}'
            or m.mascarado ~* '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-)'
            or m.mascarado ~* '[[:<:]]sk-[A-Za-z0-9_-]{20,}'
            or m.mascarado ~* '(bearer|basic)([[:space:]]|%(25)*20|[+])+[A-Za-z0-9]'
            or m.mascarado ~* '(bearer|basic)[[:space:]]*''[[:space:]]*[|][|][[:space:]]*''[A-Za-z0-9]'
            or m.mascarado ~* '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?[[:space:]]*(:=|=>|[:=]|%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*(%(25)*22|["''])?[A-Za-z0-9]'
            or m.mascarado ~* '://[^/@[:space:]]+:[^/@[:space:]]+@'
            or m.mascarado ~* '%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff][^/@[:space:]]+%(25)*3[Aa][^/@[:space:]]+%(25)*40'
            or m.mascarado ~* '%(25)*(3[0-9]|4[1-9A-Fa-f]|5[0-9Aa]|6[1-9A-Fa-f]|7[0-9Aa])'
            or m.mascarado ~* '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[A-Za-z0-9]'
            or m.mascarado ~* '''[A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*''[[:space:]]*,[[:space:]]*''[^''[]')
             then '[omitido: possível segredo não mascarado com segurança]'
           else m.mascarado
         end as texto_seguro
  from mascarados m
)
select b.consulta, b.descricao,
       jsonb_array_length(b.resultado) as linhas,
       length(b.resultado::text) as tamanho_caracteres,
       b.resultado
from (
  select 'Q13a' as consulta, 'Crons que reconciliam o funil (segredos mascarados)' as descricao,
         coalesce(jsonb_agg(to_jsonb(x) order by x.jobname), '[]'::jsonb) as resultado
  from (
    select j.jobid, j.jobname, j.schedule, j.active, j.database, j.username,
           sg.tamanho_original as tamanho_original_do_comando,
           case when su.tamanho_original is null then null else su.texto_seguro end as url_sem_parametros,
           sg.texto_seguro as comando
    from cron.job j
    left join seguros sg on sg.tipo = 'comando' and sg.chave = j.jobid::text
    left join seguros su on su.tipo = 'url' and su.chave = j.jobid::text
    where j.jobname ilike any (array['%auto-checkout%', '%ops-push%'])
  ) x
  union all
  select 'Q13b', 'Últimas 20 execuções desses crons (retorno mascarado)',
         coalesce(jsonb_agg(to_jsonb(x) order by x.start_time desc), '[]'::jsonb)
  from (
    select d.runid, j.jobname, d.status, d.start_time, d.end_time,
           sg.tamanho_original as tamanho_original_do_retorno,
           sg.texto_seguro as retorno
    from cron.job_run_details d
    join cron.job j on j.jobid = d.jobid
    left join seguros sg on sg.tipo = 'retorno' and sg.chave = d.runid::text
    where j.jobname ilike any (array['%auto-checkout%', '%ops-push%'])
    order by d.start_time desc
    limit 20
  ) x
  union all
  select 'Q13c', 'Resumo das execuções nas últimas 24 horas',
         coalesce(jsonb_agg(to_jsonb(x) order by x.jobname, x.status), '[]'::jsonb)
  from (
    select j.jobname, d.status, count(*) as execucoes,
           max(d.end_time - d.start_time) as maior_duracao
    from cron.job_run_details d
    join cron.job j on j.jobid = d.jobid
    where j.jobname ilike any (array['%auto-checkout%', '%ops-push%'])
      and d.start_time >= now() - interval '24 hours'
    group by 1, 2
  ) x
  union all
  select 'Q15c', 'Configurações observadas no banco (por banco, por papel e da sessão); NÃO é a configuração completa da API',
         jsonb_build_array(
           jsonb_build_object(
             'origem', 'pg_db_role_setting: parâmetros gravados com ALTER DATABASE / ALTER ROLE',
             'itens', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'banco', split_part(sg.chave, '|', 1),
                        'papel', split_part(sg.chave, '|', 2),
                        'parametro', split_part(sg.chave, '|', 3),
                        'tamanho_original_do_valor', sg.tamanho_original,
                        'valor', sg.texto_seguro)
                      order by sg.chave)
               from seguros sg
               where sg.tipo = 'config_banco_papel'
             ), '[]'::jsonb)),
           jsonb_build_object(
             'origem', 'parâmetros efetivos nesta sessão do editor (papel e banco do editor, não do PostgREST); valores mascarados')
             || coalesce((
               select jsonb_object_agg(sg.chave, sg.texto_seguro)
               from seguros sg
               where sg.tipo = 'config_sessao'
             ), '{}'::jsonb),
           jsonb_build_object(
             'origem', 'pg_settings: parâmetros pgrst.* carregados nesta sessão',
             'itens', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'parametro', sg.chave,
                        'tamanho_original_do_valor', sg.tamanho_original,
                        'valor', sg.texto_seguro)
                      order by sg.chave)
               from seguros sg
               where sg.tipo = 'config_pg_settings'
             ), '[]'::jsonb)),
           jsonb_build_object(
             'origem', 'fora do alcance do SQL',
             'observacao', 'Variáveis de ambiente e arquivo de configuração do serviço PostgREST (por exemplo PGRST_DB_MAX_ROWS ou o campo Max rows do painel) não aparecem no banco. Ausência de valor acima não prova que não existe limite: o padrão do Supabase é 1000.')
         )
) b
order by array_position(array['Q13a', 'Q13b', 'Q13c', 'Q15c'], b.consulta);

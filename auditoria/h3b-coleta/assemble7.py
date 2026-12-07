ENGINE=open('engine.sql').read(); HDR=open('common_hdr.txt').read()
def final_std(order):
    return f"""select b.consulta, b.descricao,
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
order by array_position(array[{order}], b.consulta);
"""
# ---------- bloco 1
s=open('bloco1.r5.sql').read()
hdr_end=s.index("select b.consulta, b.descricao,")
head=s[:hdr_end]; body=s[hdr_end:]
i=body.index("from (\n")+len("from (\n"); j=body.rindex(") b\norder by")
union=body[i:j]
order=body[body.rindex("array[")+6:body.rindex("], b.consulta")]
head=head.replace("-- Somente leitura: um único SELECT, sem nenhuma escrita.\n","-- Somente leitura: um único SELECT, sem nenhuma escrita. Revisão 7 (consultas idênticas desde a revisão 2; muda só o motor de proteção).\n"+HDR)
b1=head+"with recursive b0 as (\n  select u.consulta as id, u.consulta, u.descricao, u.resultado\n  from (\n"+union+"  ) u\n),\n"+ENGINE+"\n"+final_std(order)
open('bloco1.sql','w').write(b1)
# ---------- bloco 3
s=open('bloco3.r5.sql').read()
s=s.replace("-- Somente leitura: um único SELECT, sem nenhuma escrita.\n","-- Somente leitura: um único SELECT, sem nenhuma escrita. Revisão 7 (consultas idênticas desde a revisão 2; muda só o motor de proteção).\n"+HDR,1)
assert s.count("\nwith par as (")==1; s=s.replace("\nwith par as (","\nwith recursive par as (",1)
k=s.index("select b.consulta, b.descricao,\n       jsonb_array_length(b.resultado)")
pre=s[:k]; body=s[k:]
i=body.index("from (\n")+len("from (\n"); j=body.rindex(") b\norder by")
union=body[i:j]; order=body[body.rindex("array[")+6:body.rindex("], b.consulta")]
pre=pre.rstrip("\n")
assert pre.endswith(")")
b3=pre+",\nb0 as (\n  select u.consulta as id, u.consulta, u.descricao, u.resultado\n  from (\n"+union+"  ) u\n),\n"+ENGINE+"\n"+final_std(order)
open('bloco3.sql','w').write(b3)
# ---------- bloco 2
NAMES="""('user_can_access_property', 'member_can_see_property', 'member_sees_all_properties',
                    'has_member_permission', 'has_role', 'is_account_member', 'account_member_role_of',
                    'can_manage_stay_authorizations', 'can_access_stakeholder_data',
                    'guard_stay_authorizations', 'log_stay_authorization_change', 'guard_cleaning_approval',
                    'guard_cleaning_price_change', 'log_reservation_event', 'touch_updated_at',
                    'internal_set_checkin_credentials_release', 'internal_set_late_checkout',
                    'merge_duplicate_stay', '_may_inspect_user')"""
assert NAMES in open('bloco2.r5.sql').read()
b2=f"""-- BLOCO 2 de 4 · Definições das funções (Q6) · revisão 7
-- Somente leitura: um único SELECT, sem nenhuma escrita. Uma linha por função.
{HDR}--   * Aqui a definição inteira (pg_get_functiondef) é lida no modo SQL quando a estrutura permite.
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
    and p.proname in {NAMES}
),
{ENGINE}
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
"""
open('bloco2.sql','w').write(b2)
# ---------- bloco 4
F="j.jobname ilike any (array['%auto-checkout%', '%ops-push%'])"
b4=f"""-- BLOCO 4 de 4 · Crons e configuração (Q13a, Q13b, Q13c e complemento Q15c) · revisão 7
-- Somente leitura: um único SELECT, sem nenhuma escrita.
-- Fica separado porque o acesso ao esquema "cron" pode ser negado; se der erro de permissão,
-- os blocos 1 a 3 continuam valendo.
{HDR}--   * Aqui isso vale para comando, URL extraída do comando, return_message, jobname, schedule,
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
    where {F}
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
    where {F}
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
    where {F}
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
{ENGINE}
"""+final_std("'Q13a', 'Q13b', 'Q13c', 'Q15c'")
open('bloco4.sql','w').write(b4)
for n in (1,2,3,4):
    t=open(f'bloco{n}.sql').read(); assert ENGINE in t
print('ok')

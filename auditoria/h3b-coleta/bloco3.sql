-- BLOCO 3 de 4 · Dados operacionais e integridade (Q10, Q10b, Q11, Q12, Q14, Q15)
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
-- Regra de gestão usada em Q10b e Q11 (has_member_permission do repositório, 20260818181850):
--   o titular da conta tem permissão implícita; um membro só tem operation_edit se estiver ATIVO
--   e tiver linha em account_member_permissions com granted = true; sem linha = sem permissão.
--   (A definição de produção vem no bloco 2, Q6, para confirmar.)
with recursive par as (
  -- Mesma data do cron: todayISO() do servidor usa o fuso fixo America/Sao_Paulo.
  -- Limite de linhas assumido: 1000 (padrão do PostgREST no Supabase). Ver Q15c no bloco 4.
  select (now() at time zone 'America/Sao_Paulo')::date as hoje_sao_paulo,
         1000 as limite_linhas
),
-- Leitura 1 do cron (reconcileSupersededStays):
--   property_reservations.select(id, property_id, checkin_date, checkout_date, status)
--   .in(property_id, TODOS os imóveis).in(source, [airbnb, channex]).lte(checkin_date, hoje)
--   .order(checkin_date, desc)  -- sem desempate: empates na fronteira têm ordem indefinida
sup as (
  select r.id, r.property_id, r.checkin_date, r.checkout_date, r.status,
         rank() over (order by r.checkin_date desc) - 1 as linhas_estritamente_mais_novas,
         count(*) over (order by r.checkin_date desc
                        range between unbounded preceding and current row) as linhas_mais_novas_ou_empatadas,
         (lower(coalesce(r.status, '')) not like '%cancel%' and lower(coalesce(r.status, '')) <> 'blocked') as elegivel
  from public.property_reservations r, par
  where r.property_id in (select id from public.properties)
    and r.source in ('airbnb', 'channex')
    and r.checkin_date <= par.hoje_sao_paulo
),
sup_pos as (
  select s.*,
         case when s.linhas_mais_novas_ou_empatadas <= par.limite_linhas then 'dentro'
              when s.linhas_estritamente_mais_novas >= par.limite_linhas then 'fora'
              else 'indeterminado_empate' end as posicao
  from sup s, par
),
atual as (
  -- Reserva iniciada mais recente e elegível de cada imóvel (o "begunByProperty" do código).
  select distinct on (property_id) property_id, id, checkin_date, posicao
  from sup_pos
  where elegivel
  order by property_id, checkin_date desc
),
substituidas as (
  -- Mesma regra do código: outra reserva do imóvel, com checkout <= check-in da atual e checkout < hoje.
  select s.id, s.posicao
  from sup_pos s
  join atual a on a.property_id = s.property_id
  cross join par
  where s.id <> a.id
    and s.checkout_date is not null
    and s.checkout_date <= a.checkin_date
    and s.checkout_date < par.hoje_sao_paulo
),
pendentes_de_cura as (
  -- Linha de check-in que o cron fecharia: concluded_at nulo e (status <> done ou já existe linha de checkout).
  select sb.id as reservation_id, sb.posicao
  from substituidas sb
  join public.guest_arrival_status g on g.reservation_id = sb.id and g.kind = 'checkin' and g.concluded_at is null
  where g.status is distinct from 'done'
     or exists (select 1 from public.guest_arrival_status c
                where c.reservation_id = sb.id and c.kind = 'checkout')
),
-- Leitura 2 do cron (reconcilePostponedCheckouts):
--   .in(property_id, TODOS).in(source, [airbnb, channex]).gt(checkout_date, hoje)  -- SEM order: ordem indefinida
adiadas as (
  select r.id, r.status
  from public.property_reservations r, par
  where r.property_id in (select id from public.properties)
    and r.source in ('airbnb', 'channex')
    and r.checkout_date > par.hoje_sao_paulo
),
b0 as (
  select u.consulta as id, u.consulta, u.descricao, u.resultado
  from (
  select 'Q10' as consulta, 'Eventos de reserva dos últimos 30 dias por tipo e autoria' as descricao,
         coalesce(jsonb_agg(to_jsonb(x) order by x.kind, x.sem_autor), '[]'::jsonb) as resultado
  from (
    select kind, (actor_id is null) as sem_autor, count(*) as eventos, max(created_at) as ultimo
    from public.reservation_events
    where created_at >= now() - interval '30 days'
    group by 1, 2
  ) x
  union all
  select 'Q10b', 'Eventos de atores que não são gestão hoje (30 dias), por categoria do ator',
         coalesce(jsonb_agg(to_jsonb(x) order by x.eventos desc, x.kind), '[]'::jsonb)
  from (
    select e.kind,
           e.detail ->> 'side' as lado,
           e.detail ->> 'from' as de,
           e.detail ->> 'to'   as para,
           case when am.member_user_id is null then 'nao_e_membro_da_conta'
                when am.status <> 'active'    then 'membro_inativo'
                else 'membro_ativo_sem_operation_edit' end as categoria_ator,
           coalesce(mp.granted, false) as tem_linha_concedida,
           count(*) as eventos,
           count(distinct e.actor_id) as atores_distintos,
           count(distinct e.property_id) as imoveis_distintos,
           max(e.created_at) as ultimo
    from public.reservation_events e
    join public.properties p on p.id = e.property_id
    left join public.account_members am
           on am.owner_id = p.owner_id and am.member_user_id = e.actor_id
    left join public.account_member_permissions mp
           on mp.owner_id = p.owner_id and mp.member_user_id = e.actor_id
          and mp.permission = 'operation_edit'
    where e.created_at >= now() - interval '30 days'
      and e.actor_id is not null
      and e.actor_id <> p.owner_id
      and not (coalesce(am.status::text, '') = 'active' and coalesce(mp.granted, false))
    group by 1, 2, 3, 4, 5, 6
  ) x
  union all
  select 'Q11', 'Quem tem operation_edit: titulares (implícito) e membros por situação da concessão',
         coalesce(jsonb_agg(to_jsonb(x) order by x.ordem, x.papel), '[]'::jsonb)
  from (
    select 1 as ordem, 'titular_permissao_implicita' as categoria, null::text as papel,
           count(distinct p.owner_id) as usuarios, true as tem_operation_edit
    from public.properties p
    union all
    select 2, case when am.status <> 'active'          then 'membro_inativo'
                   when mp.member_user_id is null      then 'membro_ativo_sem_linha'
                   when coalesce(mp.granted, false)    then 'membro_ativo_concessao_explicita'
                   else 'membro_ativo_linha_negada' end,
           am.role::text,
           count(*),
           bool_and(am.status = 'active' and coalesce(mp.granted, false))
    from public.account_members am
    left join public.account_member_permissions mp
           on mp.owner_id = am.owner_id and mp.member_user_id = am.member_user_id
          and mp.permission = 'operation_edit'
    group by 2, 3
  ) x
  union all
  select 'Q12', 'Administradores SaaS e contas em que são membros ativos',
         coalesce(jsonb_agg(to_jsonb(x) order by x.user_id), '[]'::jsonb)
  from (
    select ur.user_id,
           (select count(*) from public.account_members am
            where am.member_user_id = ur.user_id and am.status = 'active') as contas_como_membro_ativo,
           (select count(*) from public.properties p where p.owner_id = ur.user_id) as imoveis_proprios
    from public.user_roles ur
    where ur.role = 'admin'
  ) x
  union all
  select 'Q14', 'Integridade atual dos dados (4 indicadores)',
         jsonb_build_array(
           jsonb_build_object('caso', 'reserva de outro imóvel', 'linhas',
             (select count(*) from public.guest_arrival_status g
              join public.property_reservations r on r.id = g.reservation_id
              where r.property_id <> g.property_id)),
           jsonb_build_object('caso', 'registro do guia de outro imóvel', 'linhas',
             (select count(*) from public.guest_arrival_status g
              join public.guide_access_logs l on l.id = g.log_id
              where l.property_id <> g.property_id)),
           jsonb_build_object('caso', 'prestador cancelado ou inativo (limpeza aberta)', 'linhas',
             (select count(*) from public.guest_arrival_status g
              join public.service_providers s on s.id = g.assigned_provider_id
              where g.concluded_at is null
                and lower(coalesce(s.status, '')) in ('canceled', 'cancelled', 'cancelado', 'inactive', 'inativo'))),
           jsonb_build_object('caso', 'prestador de outra conta', 'linhas',
             (select count(*) from public.guest_arrival_status g
              join public.service_providers s on s.id = g.assigned_provider_id
              join public.properties p on p.id = g.property_id
              where s.account_owner_id <> p.owner_id))
         )
  union all
  select 'Q15', 'Leituras do cron de reconciliação frente ao limite de linhas da API',
         jsonb_build_array(jsonb_build_object(
           'data_de_referencia_america_sao_paulo', (select hoje_sao_paulo from par),
           'data_do_servidor_do_banco', current_date,
           'fuso_da_sessao_do_banco', current_setting('TimeZone'),
           'limite_assumido', (select limite_linhas from par),
           'imoveis_lidos_pelo_cron', (select count(*) from public.properties),
           'leitura1_substituidas_linhas_sem_corte', (select count(*) from sup),
           'leitura1_linhas_certamente_dentro', (select count(*) from sup_pos where posicao = 'dentro'),
           'leitura1_linhas_certamente_fora', (select count(*) from sup_pos where posicao = 'fora'),
           'leitura1_linhas_empate_na_fronteira', (select count(*) from sup_pos where posicao = 'indeterminado_empate'),
           'leitura1_imoveis_reserva_atual_dentro', (select count(*) from atual where posicao = 'dentro'),
           'leitura1_imoveis_reserva_atual_fora', (select count(*) from atual where posicao = 'fora'),
           'leitura1_imoveis_reserva_atual_empate', (select count(*) from atual where posicao = 'indeterminado_empate'),
           'leitura1_curas_pendentes_total', (select count(*) from pendentes_de_cura),
           'leitura1_curas_pendentes_fora_do_corte', (select count(*) from pendentes_de_cura where posicao = 'fora'),
           'leitura1_curas_pendentes_em_empate', (select count(*) from pendentes_de_cura where posicao = 'indeterminado_empate'),
           'leitura2_adiadas_linhas_sem_corte', (select count(*) from adiadas),
           'leitura2_excede_limite', (select count(*) > (select limite_linhas from par) from adiadas),
           'leitura2_candidatas_a_cura',
             (select count(*) from public.guest_arrival_status g
              where g.kind = 'checkout'
                and g.reservation_id in (select id from adiadas
                                         where lower(coalesce(status, '')) not like '%cancel%'
                                           and lower(coalesce(status, '')) <> 'blocked')
                and g.arrival_date_base is not null
                and g.arrival_date_override is not null
                and g.cleaning_type is null
                and g.concluded_at is null)
         ))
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
order by array_position(array['Q10', 'Q10b', 'Q11', 'Q12', 'Q14', 'Q15'], b.consulta);

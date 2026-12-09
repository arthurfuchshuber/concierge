-- BLOCO 3 de 4 · Dados operacionais e integridade (Q10, Q10b, Q11, Q12, Q14, Q15)
-- Somente leitura: um único SELECT, sem nenhuma escrita. Revisão 8 (consultas idênticas desde a revisão 2; muda só o motor de proteção).
-- Proteção de segredos (revisão 9, igual nos 4 blocos):
--   * TODO texto do resultado passa pelo motor de proteção antes de sair do banco. Números, booleanos, datas e
--     nulos não são texto e saem como estão.
--   * Campos de texto livre (comandos de cron, retornos, configurações, nomes) usam o modo texto: a cadeia M1..M8
--     da revisão 6 com os passos da revisão 8 (E'' com escapes, $tag$, comparações, forma invertida,
--     format/RAISE, funções de chave, PASSWORD, literais segmentados e propagação) e o detector residual.
--   * Campos de código SQL (definicao, qual, with_check, indexdef, column_default) usam o modo SQL quando a
--     estrutura de literais pode ser lida com segurança; senão voltam ao modo texto, com o motivo informado.
--   * Se sobrar vestígio de segredo, o texto inteiro vira "[omitido: possível segredo não mascarado com
--     segurança]". As colunas textos_alterados_pela_mascara, textos_omitidos_inteiros,
--     campos_sql_lidos_por_contexto, campos_sql_em_modo_texto e textos_nao_exibidos_integralmente dizem
--     exatamente quais textos não saíram inteiros e por quê.
--   * As referências de grupo da substituição usam literais E'\\1' etc. (iguais em standard_conforming_strings
--     ON e OFF). Nenhum outro literal usa barra invertida: onde o padrão precisa de uma barra, ela é montada com
--     chr(92), que também não depende de standard_conforming_strings.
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
sb_folhas as (
  select b.id::text as id, array[]::text[] as caminho, b.resultado as valor from b0 b
  union all
  select f.id, f.caminho || c.chave, c.valor
  from sb_folhas f
  cross join lateral (
    select k.key as chave, k.value as valor
    from jsonb_each(case when jsonb_typeof(f.valor) = 'object' then f.valor else '{}'::jsonb end) k
    union all
    select (e.ord - 1)::text, e.val
    from jsonb_array_elements(case when jsonb_typeof(f.valor) = 'array' then f.valor else '[]'::jsonb end) with ordinality as e(val, ord)
  ) c
),
entradas_sombra as (
  select f.id || ':' || array_to_string(f.caminho, '.') as id, f.valor #>> '{}' as texto, null::text as candidata, 'sql'::text as modo_residual
  from sb_folhas f
  where jsonb_typeof(f.valor) = 'string'
    and f.caminho[cardinality(f.caminho)] in ('definicao', 'qual', 'with_check', 'indexdef', 'column_default')
),
-- ===== SOMBRA R10 · E1: ANALISADOR LÉXICO + PORTÕES G1–G8 (modo sombra; não altera nenhuma saída) =====
-- Requer a CTE entradas_sombra(id text, texto text, candidata text, modo_residual text):
--   texto          campo SQL a analisar (definicao, qual, with_check, indexdef, column_default);
--   candidata      saída a conferir pelo G8 (na E1: a saída da r9 para o mesmo campo; nula = G8 não avaliado);
--   modo_residual  'sql' ou 'texto': conjunto de padrões do detector residual r9 aplicado à candidata.
-- Produz sb_diag (um diagnóstico por portão acionado) e sb_resultado (decisão de sombra por entrada).
-- Somente SELECT; sem DDL, extensão ou função criada. Todo padrão com barra invertida está em E'' (independe de
-- standard_conforming_strings); classes de caracteres explícitas (independe de locale).
sb_lim(max_octetos, max_tokens, max_prof) as (values (262144, 50000, 64)),
sb_ent as (
  select e.id, e.texto, e.candidata, e.modo_residual,
         e.texto is not null and octet_length(e.texto) <= (select l.max_octetos from sb_lim l) as lexavel
  from entradas_sombra e
),
-- [1] LÉXICO. Um padrão por entrada e por leitura (on = standard_conforming_strings ligado, off = desligado).
-- As tags $tag$ presentes no texto viram alternativas próprias (sem retrorreferência). Alternância POSIX = maior
-- casamento; a alternativa final '.' garante cobertura contígua (todo caractere cai em algum token).
sb_tag as (
  select e.id, e.texto,
         coalesce((select string_agg(distinct
                     E'\\$' || t.tag || E'\\$(?:[^$]|\\$(?!' || t.tag || E'\\$))*\\$' || t.tag || E'\\$', '|')
                   from (select m[1] as tag
                           from regexp_matches(e.texto, E'\\$((?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?)\\$', 'g') m) t
                   where t.tag <> 'function'), '') as alt_tags
  from sb_ent e
  where e.lexavel
),
sb_pad as (
  select t.id, t.texto, v.modo,
         '('
         || E'--[^\\n\\r]*'
         || E'|/\\*(?:[^*]|\\*+[^*/])*\\*+/'
         || E'|[Ee]''(?:[^''\\\\]|\\\\.|'''')*'''
         || E'|[Uu]&''(?:[^'']|'''')*'''
         || E'|[Uu]&"(?:[^"]|"")*"'
         || E'|[BbXx]''[^'']*'''
         || case v.modo when 'on' then E'|[Nn]?''(?:[^'']|'''')*'''
                        else E'|[Nn]?''(?:[^''\\\\]|\\\\.|'''')*''' end
         || case when t.alt_tags <> '' then '|' || t.alt_tags else '' end
         || E'|\\$function\\$'
         || E'|\\$(?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?\\$'
         || E'|\\$[0-9]+'
         || E'|"(?:[^"]|"")*"'
         || E'|0[xX][0-9A-Fa-f_]+|0[oO][0-7_]+|0[bB][01_]+'
         || E'|[0-9][0-9_]*(?:[.][0-9_]*)?(?:[eE][+-]?[0-9]+)?|[.][0-9][0-9_]*(?:[eE][+-]?[0-9]+)?'
         -- identificador: '$' interno é aceito, menos quando começa o delimitador $function$ (corpo de função C/SQL
         -- colado ao delimitador, ex.: $function$pg_hmac$function$)
         || E'|[A-Za-z_\\u0080-\\U0010FFFF](?:[A-Za-z0-9_\\u0080-\\U0010FFFF]|\\$(?!function\\$))*'
         || E'|::|:=|=>|<>|!=|<=|>=|->>|->|#>>|#>|\\|\\||@>|<@|\\?\\||\\?&'
         || E'|[ \\t\\n\\r\\f\\v]+'
         || '|.)'
         -- grupo 2: literal, identificador entre aspas ou comentário SEM FECHAMENTO (vai até o fim do texto; só vence
         -- quando não há delimitador de fechamento, porque não pode atravessá-lo)
         || '|('
         || E'/\\*(?:[^*]|\\*+[^*/])*\\**$'
         || E'|[Ee]''(?:[^''\\\\]|\\\\.|'''')*\\\\?$'
         || E'|[Uu]&''(?:[^'']|'''')*$'
         || E'|[Uu]&"(?:[^"]|"")*$'
         || E'|[BbXx]''[^'']*$'
         || case v.modo when 'on' then E'|[Nn]?''(?:[^'']|'''')*$'
                        else E'|[Nn]?''(?:[^''\\\\]|\\\\.|'''')*\\\\?$' end
         || E'|"(?:[^"]|"")*$'
         || ')' as padrao
  from sb_tag t
  cross join (values ('on'), ('off')) v(modo)
),
sb_tok0 as (
  select p.id, p.modo, m.n::int as n, coalesce(m.t[1], m.t[2]) as tok, m.t[2] is not null as aberto
  from sb_pad p
  cross join lateral regexp_matches(p.texto, p.padrao, 'g') with ordinality as m(t, n)
),
sb_tok as materialized (
  select k.id, k.modo, k.n, k.tok,
         (sum(length(k.tok)) over (partition by k.id, k.modo order by k.n) - length(k.tok) + 1)::int as pos,
         case
           when k.aberto and k.tok ~ '^/' then 'erro_comentario'
           when k.aberto and k.tok ~ '^(?:[Uu]&)?"' then 'erro_ident_aberto'
           when k.aberto then 'erro_literal_aberto'
           when k.tok ~ E'^[ \\t\\n\\r\\f\\v]+$' then 'espaco'
           when k.tok ~ '^--' then 'comentario'
           when k.tok ~ '^/[*]' then 'comentario'
           when k.tok = '$function$' then 'delim_funcao'
           when k.tok ~ '^[$][0-9]+$' then 'parametro'
           when k.tok = '$' then 'erro_dolar'
           when k.tok ~ '^[$]'
                and length(k.tok) >= 2 * length(substring(k.tok from '^[$]([^$]*)[$]')) + 4
                and right(k.tok, length(substring(k.tok from '^[$]([^$]*)[$]')) + 2)
                    = '$' || substring(k.tok from '^[$]([^$]*)[$]') || '$' then 'literal_dolar'
           when k.tok ~ '^[$]' then 'erro_tag'
           when k.tok = '''' then 'erro_aspa'
           when k.tok ~ '^(?:[EeNnBbXx]|[Uu]&)?''' then 'literal'
           when k.tok ~ '^[Uu]&"' then 'ident_unicode'
           when k.tok = '"' then 'erro_aspas_duplas'
           when k.tok ~ '^"' then 'ident_aspas'
           when k.tok ~ '^[0-9.]' and k.tok ~ '[0-9]' then 'numero'
           when k.tok ~ E'^[A-Za-z_\\u0080-\\U0010FFFF]' then 'identificador'
           else 'operador'
         end as tipo
  from sb_tok0 k
),
sb_rec0 as (
  select t.id, t.modo, string_agg(t.tok, '' order by t.n) as junta, count(*) as tokens
  from sb_tok t group by t.id, t.modo
),
sb_rec as (
  select e.id, v.modo, coalesce(r.junta, '') = e.texto as reconstroi, coalesce(r.tokens, 0) as tokens
  from sb_ent e
  cross join (values ('on'), ('off')) v(modo)
  left join sb_rec0 r on r.id = e.id and r.modo = v.modo
  where e.lexavel
),
-- tokens significativos (sem espaço e comentário), com profundidade e grupo/segmento para o G6
sb_sig as (
  select t.*,
         row_number() over (partition by t.id, t.modo order by t.n) as k,
         sum(case when t.tok in ('(', '[') then 1 when t.tok in (')', ']') then -1 else 0 end)
           over (partition by t.id, t.modo order by t.n) as prof
  from sb_tok t
  where t.tipo not in ('espaco', 'comentario')
),
-- G7 (correspondência e ordem): cada fechamento fecha o último delimitador aberto ainda não fechado. Esse abridor é o
-- token anterior no mesmo nível, onde nível = profundidade depois de um abridor ou antes de um fechamento: enquanto a
-- profundidade não fica negativa, abridores e fechamentos de um mesmo nível se alternam (é a pilha, sem recursão).
-- Fechamento cujo abridor é do outro tipo = delimitador cruzado ou trocado. Sem abridor = já é profundidade_indefinida.
sb_delim as (
  select s.id, s.modo, s.n, s.pos, s.tok,
         lag(s.tok) over (partition by s.id, s.modo, case when s.tok in ('(', '[') then s.prof else s.prof + 1 end
                          order by s.n) as abridor
  from sb_sig s
  where s.tok in ('(', '[', ')', ']')
),
sb_sig2 as (
  select s.*,
         sum(case when s.tok in ('(', '[') then 1 else 0 end) over (partition by s.id, s.modo, s.prof order by s.n) as grp,
         lag(s.tok, 1) over w as l1, lag(s.tipo, 1) over w as l1t, lag(s.tok, 2) over w as l2,
         lag(s.tok, 3) over w as l3, lag(s.tipo, 3) over w as l3t, lag(s.tok, 4) over w as l4,
         lag(s.tok, 5) over w as l5, lag(s.tipo, 5) over w as l5t, lag(s.tipo, 4) over w as l4t, lag(s.tipo, 2) over w as l2t,
         lead(s.tok, 1) over w as r1, lead(s.tipo, 1) over w as r1t, lead(s.tok, 2) over w as r2,
         lead(s.tipo, 2) over w as r2t, lead(s.tok, 3) over w as r3, lead(s.tipo, 3) over w as r3t, lead(s.tok, 4) over w as r4
  from sb_sig s
  window w as (partition by s.id, s.modo order by s.n)
),
sb_sig3 as materialized (
  select s.*,
         sum(case when s.tok in (',', ';') then 1 else 0 end) over (partition by s.id, s.modo, s.prof, s.grp order by s.n) as seg
  from sb_sig2 s
),
-- operando à esquerda de || (pula até dois casts ::tipo) e à direita; constante = literal, número, NULL/true/false,
-- ou chr(<número>)
sb_concat as (
  select s.id, s.modo, s.n, s.pos, s.prof, s.grp, s.seg,
         case
           when s.l1t = 'identificador' and s.l2 = '::' and s.l3t = 'identificador' and s.l4 = '::' then s.l5t || ':' || coalesce(s.l5, '')
           when s.l1t = 'identificador' and s.l2 = '::' then s.l3t || ':' || coalesce(s.l3, '')
           else s.l1t || ':' || coalesce(s.l1, '')
         end as esq,
         case
           when lower(s.r1) = 'chr' and s.r2 = '(' and s.r3t = 'numero' and s.r4 = ')' then 'constante'
           else s.r1t || ':' || coalesce(s.r1, '')
         end as dir,
         -- ')' que fecha chr(<número>)
         (s.l1 = ')' and s.l2t = 'numero' and s.l3 = '(' and lower(s.l4) = 'chr') as esq_chr_const
  from sb_sig3 s
  where s.tok = '||'
),
sb_dinamico as (
  select c.*
  from sb_concat c
  where (not c.esq_chr_const and (c.esq ~ '^(identificador|ident_aspas|ident_unicode|parametro):' or c.esq in ('operador:)', 'operador:]'))
         and lower(c.esq) not in ('identificador:null', 'identificador:true', 'identificador:false'))
     or ((c.dir ~ '^(identificador|ident_aspas|ident_unicode|parametro):' or c.dir in ('operador:(', 'operador:['))
         and lower(c.dir) not in ('identificador:null', 'identificador:true', 'identificador:false'))
),
-- chr() de variável: chr seguido de ( e de algo que não seja <número> )
sb_chr_var as (
  select s.id, s.modo, s.n, s.pos, s.prof, s.grp, s.seg
  from sb_sig3 s
  where lower(s.tok) = 'chr' and s.r1 = '(' and not (s.r2t = 'numero' and s.r3 = ')')
),
sb_seg as (
  select s.id, s.modo, s.prof, s.grp, s.seg, min(s.n) as n_ini, max(s.n) as n_fim
  from sb_sig3 s
  group by s.id, s.modo, s.prof, s.grp, s.seg
),
sb_seg_din as materialized (
  select g.*, d.pos_din
  from sb_seg g
  join (select u.id, u.modo, u.prof, u.grp, u.seg, min(u.pos) as pos_din
          from (select id, modo, prof, grp, seg, pos from sb_dinamico
                union all select id, modo, prof, grp, seg, pos from sb_chr_var) u
         group by u.id, u.modo, u.prof, u.grp, u.seg) d
    on d.id = g.id and d.modo = g.modo and d.prof = g.prof and d.grp = g.grp and d.seg = g.seg
),
sb_frag(f) as (values
  ('secret'), ('password'), ('passwd'), ('pwd'), ('passphrase'), ('token'), ('apikey'), ('privatekey'), ('credential'),
  ('jwt'), ('bearer'), ('signature'), ('pin'), ('otp'), ('authorization'), ('auth'), ('pass'), ('key'), ('session'),
  ('cookie')),
sb_frag_comp(f) as (values
  ('clientsecret'), ('accesstoken'), ('refreshtoken'), ('servicerolekey'), ('servicekey'), ('anonkey'), ('webhooksecret'),
  ('signingkey'), ('clientkey'), ('xapikey')),
sb_lit as materialized (
  select t.id, t.modo, t.n, t.pos, t.tok from sb_tok t where t.tipo in ('literal', 'literal_dolar')
),
-- literais dentro do trecho de um segmento com concatenação dinâmica (inclui os de grupos internos)
sb_g6_lit as materialized (
  select g.id, g.modo, g.pos_din, l.pos as pos_lit,
         lower(regexp_replace(coalesce(substring(l.tok from '^(?:[EeNnBbXx]|[Uu]&)?''(.*)''$'),
                                       substring(l.tok from '^[$][^$]*[$](.*)[$][^$]*[$]$'), ''), '[^A-Za-z0-9]', '', 'g')) as norm
  from sb_seg_din g
  join sb_lit l on l.id = g.id and l.modo = g.modo and l.n between g.n_ini and g.n_fim
),
sb_g6 as (
  select l.id, l.modo, l.pos_din, l.pos_lit,
         (select string_agg(f.f, '+' order by f.f) from (select f from sb_frag union all select f from sb_frag_comp) f
           where position(f.f in l.norm) > 0 or (length(l.norm) >= 3 and position(l.norm in f.f) > 0)) as fragmentos
  from sb_g6_lit l
),
-- escapes de E'' (nas duas leituras) e de literais comuns/N'' na leitura off
sb_esc as (
  select t.id, t.modo, t.pos, m.e[1] as esc
  from sb_tok t
  cross join lateral regexp_matches(substring(t.tok from '''(.*)''$'),
                                    E'\\\\([0-7]{1,3}|x[0-9A-Fa-f]{0,2}|u[0-9A-Fa-f]{0,4}|U[0-9A-Fa-f]{0,8}|.)', 'g') as m(e)
  where t.tipo = 'literal' and position(chr(92) in t.tok) > 0
    and (t.tok ~ '^[Ee]''' or (t.modo = 'off' and t.tok ~ '^[Nn]?'''))
),
sb_esc_ruim as (
  select x.*,
         case
           when x.esc ~ '^[0-7]' then
             case when (select sum(substr(x.esc, i, 1)::int * (8 ^ (length(x.esc) - i))::int) from generate_series(1, length(x.esc)) i) = 0
                    then 'octal_zero'
                  when (select sum(substr(x.esc, i, 1)::int * (8 ^ (length(x.esc) - i))::int) from generate_series(1, length(x.esc)) i) >= 128
                    then 'octal_byte_cru' end
           when x.esc ~ '^x' then
             case when length(x.esc) = 1 then 'hex_sem_digito'
                  when ('x' || lpad(substr(x.esc, 2), 8, '0'))::bit(32)::int = 0 then 'hex_zero'
                  when ('x' || lpad(substr(x.esc, 2), 8, '0'))::bit(32)::int >= 128 then 'hex_byte_cru' end
           when x.esc ~ '^u' then
             case when length(x.esc) < 5 then 'u_incompleto'
                  when ('x' || lpad(substr(x.esc, 2), 8, '0'))::bit(32)::int = 0 then 'u_zero'
                  when ('x' || lpad(substr(x.esc, 2), 8, '0'))::bit(32)::int between 55296 and 57343 then 'u_substituto' end
           when x.esc ~ '^U' then
             case when length(x.esc) < 9 then 'U_incompleto'
                  when ('x' || lpad(substr(x.esc, 2), 16, '0'))::bit(64)::bigint = 0 then 'U_zero'
                  when ('x' || lpad(substr(x.esc, 2), 16, '0'))::bit(64)::bigint between 55296 and 57343 then 'U_substituto'
                  when ('x' || lpad(substr(x.esc, 2), 16, '0'))::bit(64)::bigint > 1114111 then 'U_fora_do_unicode' end
         end as problema
  from sb_esc x
),
-- [2] PORTÕES G1–G8 (cada linha: portão, leitura, motivo, posição de caractere 1-based, evidência sem conteúdo de literal)
-- detector residual r9: cópia byte a byte de bloco4.sql (SHA-256 7a62cc5b…)
sb_residuos(modo, n, padrao, flags) as (values
  ('texto', 1, 'eyJ[A-Za-z0-9_-]{8,}', 'i'),
  ('texto', 2, '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-)', 'i'),
  ('texto', 3, '[[:<:]]sk-[A-Za-z0-9_-]{20,}', 'i'),
  ('texto', 4, '(bearer|basic)([[:space:]]|%(25)*20|[+])+[A-Za-z0-9]', 'i'),
  ('texto', 5, '(bearer|basic)[[:space:]]*''[[:space:]]*[|][|][[:space:]]*''[A-Za-z0-9]', 'i'),
  ('texto', 6, '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=|:(?!:)|%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*(%(25)*22|["''])?(?!(bearer|basic)[[:space:]]+[[]omitido)[A-Za-z0-9]', 'i'),
  ('texto', 7, '://[^/@[:space:]]+:[^/@[:space:]]+@', 'i'),
  ('texto', 8, '%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff][^/@[:space:]]+%(25)*3[Aa][^/@[:space:]]+%(25)*40', 'i'),
  ('texto', 9, '%(25)*(3[0-9]|4[1-9A-Fa-f]|5[0-9Aa]|6[1-9A-Fa-f]|7[0-9Aa])', 'i'),
  ('texto', 10, '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[A-Za-z0-9]', 'i'),
  ('texto', 11, '''[A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*''[[:space:]]*,[[:space:]]*''[^''[]', 'i'),
  ('texto', 12, '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(?:[[:space:]]+(?:constant[[:space:]]+)?[a-z_][a-z0-9_.]*(?:[[:space:]]+(?:varying|precision))?(?:[(][0-9, ]*[)])?(?:[[][]])?(?:[[:space:]]+not[[:space:]]+null)?)[[:space:]]*(:=|=|default[[:space:]])[[:space:]]*[Ee]?[''"][A-Za-z0-9]', 'i'),
  ('texto', 13, '((?:[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?:[(]''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|[(][Nn][Oo][Tt][[:space:]]*[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)][)])(?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*(?:[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('texto', 14, '((?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('texto', 15, '(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[][^'']*''(?=(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*(?:[)](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)+)?[)](?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*[(]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')', 'c'),
  ('texto', 16, '(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[][^'']*''(?=(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')', 'c'),
  ('texto', 17, '''(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[[:space:]]+[Aa][Ss][[:space:]]+(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*[[:space:]]*[)])[[:space:]]*,[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')[[:space:]]*[(][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('texto', 18, '(^|[^A-Za-z0-9_])((?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:%(?:25)*22|")?''?(?:::[A-Za-z_]+)?[[:space:])]*(?::=|=>|=|:(?!:))[[:space:]]*)[$][A-Za-z_0-9]*[$][^$[]', 'c'),
  ('texto', 19, '(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:["'']|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[)]|,[[:space:]]*(?:[Ff][Aa][Ll][Ss][Ee]|[Tt][Rr][Uu][Ee])|[[:space:]])*(?::=|=>|=(?![>~])|:(?![:=])|<>|!=|!?~~?[*]?|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]])|[Tt][Oo](?=[[:space:]])|[Ww][Hh][Ee][Nn](?=[[:space:]])|(?:[Nn][Oo][Tt][[:space:]]+)?(?:[Ii][Ll][Ii][Kk][Ee]|[Ll][Ii][Kk][Ee]|[Ii][Nn])(?=[[:space:]]|[(])|[Ss][Ii][Mm][Ii][Ll][Aa][Rr][[:space:]]+[Tt][Oo](?=[[:space:]])|[Ii][Ss][[:space:]]+(?:[Nn][Oo][Tt][[:space:]]+)?[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm](?=[[:space:]]))[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('texto', 20, '(?:[Uu]&|[EeBbXxNn])?''[^''[][^'']*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*(?:=|<>|!=|[Ii][Nn][Tt][Oo](?:[[:space:]]+[Ss][Tt][Rr][Ii][Cc][Tt])?(?=[[:space:]])|[Aa][Ss](?=[[:space:]]))[[:space:]]*[(]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?(?![A-Za-z0-9_(.])', 'c'),
  ('texto', 21, '(?:[Ff][Oo][Rr][Mm][Aa][Tt][[:space:]]*[(]|[Rr][Aa][Ii][Ss][Ee][[:space:]]+(?:[A-Za-z]+[[:space:]]+)?)[[:space:]]*(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*(?:(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])|(?:[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc]))(?:[^'']|'''')*''[[:space:]]*,[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('texto', 22, '(?<![A-Za-z0-9_])(?:(?:[Ee][Xx][Tt][Ee][Nn][Ss][Ii][Oo][Nn][Ss]|[Pp][Gg][Cc][Rr][Yy][Pp][Tt][Oo]|[Pp][Uu][Bb][Ll][Ii][Cc]|[Vv][Aa][Uu][Ll][Tt])[.])?(?:[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]|[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]|[Cc][Rr][Ee][Aa][Tt][Ee]_[Ss][Ee][Cc][Rr][Ee][Tt]|[Uu][Pp][Dd][Aa][Tt][Ee]_[Ss][Ee][Cc][Rr][Ee][Tt]|[Ee][Nn][Cc][Rr][Yy][Pp][Tt]_[Ii][Vv]|[Dd][Ee][Cc][Rr][Yy][Pp][Tt]_[Ii][Vv]|[Ee][Nn][Cc][Rr][Yy][Pp][Tt]|[Dd][Ee][Cc][Rr][Yy][Pp][Tt]|[Vv][Ee][Rr][Ii][Ff][Yy]|[Cc][Rr][Yy][Pp][Tt]|[Hh][Mm][Aa][Cc]|[Ss][Ii][Gg][Nn])(?![A-Za-z0-9_])[[:space:]]*[(][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('texto', 23, '''[^'']*(?:(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*[=:][[:space:]]*"?|(?:[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+)''[[:space:]]*[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('texto', 24, '(?<![A-Za-z0-9_])[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][[:space:]]+(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('texto', 25, ('''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*)(?:[Uu]&|[EeBbXxNn])?''[^''[]'), 'c'),
  ('texto', 26, ('(?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*|[ 	]*[' || chr(10) || chr(13) || '][[:space:]]*)(?:[Uu]&|[EeBbXxNn])?''[^''[]'), 'c'),
  ('texto', 27, '(?<!'')[[]omitido[^]'']*[]][A-Za-z0-9$]', 'c'),
  ('texto', 28, '(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:["'']|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[)]|,[[:space:]]*(?:[Ff][Aa][Ll][Ss][Ee]|[Tt][Rr][Uu][Ee])|[[:space:]])*(?::=|=>|=(?![>~])|:(?![:=])|<>|!=|!?~~?[*]?|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]])|[Tt][Oo](?=[[:space:]])|[Ww][Hh][Ee][Nn](?=[[:space:]])|(?:[Nn][Oo][Tt][[:space:]]+)?(?:[Ii][Ll][Ii][Kk][Ee]|[Ll][Ii][Kk][Ee]|[Ii][Nn])(?=[[:space:]]|[(])|[Ss][Ii][Mm][Ii][Ll][Aa][Rr][[:space:]]+[Tt][Oo](?=[[:space:]])|[Ii][Ss][[:space:]]+(?:[Nn][Oo][Tt][[:space:]]+)?[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm](?=[[:space:]]))[[:space:]]*[(]*case(?![A-Za-z0-9_$])[^;]*(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 1, '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<=(?:(?:^|[^A-Za-z0-9_])[Ii][Nn][[:space:]]*[(][[:space:]]*(?:(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?|[(][[:space:]]*''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?(?:[[:space:]]*,[[:space:]]*''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?)*[[:space:]]*[)])[[:space:]]*,[[:space:]]*)*(?:[(][[:space:]]*(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*)*)?|(?:[Aa][Nn][Yy]|[Aa][Ll][Ll])[[:space:]]*[(][[:space:]]*[Aa][Rr][Rr][Aa][Yy][[:space:]]*[[][[:space:]]*(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*)*))(?<=[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[][^'']*''(?=(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*[)])', 'c'),
  ('sql', 2, '((?:[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?:[(](?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)]|[(][Nn][Oo][Tt][[:space:]]*[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[)][)])(?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*(?:[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*)*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 3, '((?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*)(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 4, '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[][^'']*''(?=(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*(?:[)](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)+)?[)](?:[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*''|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*[)])*[)])*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[(](?:[^()'']|[(](?:[^()'']|''(?:[^'']|'''')*'')*[)])*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*[(]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')', 'c'),
  ('sql', 5, '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[][^'']*''(?=(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)*[[:space:]]+(?:[Aa][Nn][Dd]|[Oo][Rr])[[:space:]]+[^()'';]*(?:=|<>|!=|[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm])[[:space:]]*''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)'')', 'c'),
  ('sql', 6, '(?<![Jj][Ss][Oo][Nn](?:[Bb])?_[Tt][Yy][Pp][Ee][Oo][Ff][(][^()]*)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[[:space:]]+(?:[Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*(?:[[:space:]]+(?:[Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?(?:[(][0-9, ]*[)])?(?:[[][]])?(?:[[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(?:["'']|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[)]|,[[:space:]]*(?:[Ff][Aa][Ll][Ss][Ee]|[Tt][Rr][Uu][Ee])|[[:space:]])*(?::=|=>|=(?![>~])|:(?![:=])|<>|!=|!?~~?[*]?|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]])|[Tt][Oo](?=[[:space:]])|[Ww][Hh][Ee][Nn](?=[[:space:]])|(?:[Nn][Oo][Tt][[:space:]]+)?(?:[Ii][Ll][Ii][Kk][Ee]|[Ll][Ii][Kk][Ee]|[Ii][Nn])(?=[[:space:]]|[(])|[Ss][Ii][Mm][Ii][Ll][Aa][Rr][[:space:]]+[Tt][Oo](?=[[:space:]])|[Ii][Ss][[:space:]]+(?:[Nn][Oo][Tt][[:space:]]+)?[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm](?=[[:space:]]))[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?![Ee]?[''"](?:[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:(?<![Cc][Uu][Rr][Rr][Ee][Nn][Tt]_[Ss][Ee][Tt][Tt][Ii][Nn][Gg][[:space:]]*[(][[:space:]]*)(?:[Uu]&|[EeBbXxNn])?''[^''[]|"[^"[])', 'c'),
  ('sql', 7, '(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[[:space:]]+(?:[Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*(?:[[:space:]]+(?:[Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?(?:[(][0-9, ]*[)])?(?:[[][]])?(?:[[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(?:["'']|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[)]|,[[:space:]]*(?:[Ff][Aa][Ll][Ss][Ee]|[Tt][Rr][Uu][Ee])|[[:space:]])*(?::=|=>|=(?![>~])|:(?![:=])|<>|!=|!?~~?[*]?|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]])|[Tt][Oo](?=[[:space:]])|[Ww][Hh][Ee][Nn](?=[[:space:]])|(?:[Nn][Oo][Tt][[:space:]]+)?(?:[Ii][Ll][Ii][Kk][Ee]|[Ll][Ii][Kk][Ee]|[Ii][Nn])(?=[[:space:]]|[(])|[Ss][Ii][Mm][Ii][Ll][Aa][Rr][[:space:]]+[Tt][Oo](?=[[:space:]])|[Ii][Ss][[:space:]]+(?:[Nn][Oo][Tt][[:space:]]+)?[Dd][Ii][Ss][Tt][Ii][Nn][Cc][Tt][[:space:]]+[Ff][Rr][Oo][Mm](?=[[:space:]]))[[:space:]]*[(]*[Cc][Aa][Ss][Ee](?![A-Za-z0-9_$])[^;]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 8, '[Jj][Ss][Oo][Nn](?:[Bb])?_[Tt][Yy][Pp][Ee][Oo][Ff][(][^()]*(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*[^()]*[)][[:space:]]*(?:=|<>|!=)[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''(?:object|array|string|number|boolean|null)''(?!''))(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 9, '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?:[Uu]&|[EeBbXxNn])?''[^''[](?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*(?:=|<>|!=|[Ii][Nn][Tt][Oo](?:[[:space:]]+[Ss][Tt][Rr][Ii][Cc][Tt])?(?=[[:space:]])|[Aa][Ss](?=[[:space:]]))[[:space:]]*[(]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?(?![A-Za-z0-9_(.])', 'c'),
  ('sql', 10, '(?:[Ff][Oo][Rr][Mm][Aa][Tt][[:space:]]*[(]|[Rr][Aa][Ii][Ss][Ee][[:space:]]+(?:[A-Za-z]+[[:space:]]+)?)[[:space:]]*(?:[Uu]&|[EeBbXxNn])?''(?:[^'']|'''')*(?:(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])|(?:[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc]))(?:[^'']|'''')*''[[:space:]]*,[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 11, '(?<![A-Za-z0-9_])(?:(?:[Ee][Xx][Tt][Ee][Nn][Ss][Ii][Oo][Nn][Ss]|[Pp][Gg][Cc][Rr][Yy][Pp][Tt][Oo]|[Pp][Uu][Bb][Ll][Ii][Cc]|[Vv][Aa][Uu][Ll][Tt])[.])?(?:[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]_[Bb][Yy][Tt][Ee][Aa]|[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]|[Pp][Gg][Pp]_[Ss][Yy][Mm]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Ee][Nn][Cc][Rr][Yy][Pp][Tt]|[Pp][Gg][Pp]_[Pp][Uu][Bb]_[Dd][Ee][Cc][Rr][Yy][Pp][Tt]|[Cc][Rr][Ee][Aa][Tt][Ee]_[Ss][Ee][Cc][Rr][Ee][Tt]|[Uu][Pp][Dd][Aa][Tt][Ee]_[Ss][Ee][Cc][Rr][Ee][Tt]|[Ee][Nn][Cc][Rr][Yy][Pp][Tt]_[Ii][Vv]|[Dd][Ee][Cc][Rr][Yy][Pp][Tt]_[Ii][Vv]|[Ee][Nn][Cc][Rr][Yy][Pp][Tt]|[Dd][Ee][Cc][Rr][Yy][Pp][Tt]|[Vv][Ee][Rr][Ii][Ff][Yy]|[Cc][Rr][Yy][Pp][Tt]|[Hh][Mm][Aa][Cc]|[Ss][Ii][Gg][Nn])(?![A-Za-z0-9_])[[:space:]]*[(][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 12, '(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[^'']|'''')*(?:(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*[=:][[:space:]]*"?|(?:[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+)''[[:space:]]*[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 13, '(?<![A-Za-z0-9_])[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][[:space:]]+(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 14, '(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:%(?:25)*22|")?''?(?:::[A-Za-z_]+)?[[:space:])]*(?::=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*(?<=^[^'']*''(?:[^'']*''[^'']*'')*[^'']*)(?![''"]{0,2}(?:[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)[''"]{0,2}[A-Za-z0-9]', 'c'),
  ('sql', 15, '[{,][[:space:]]*"?(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*"?[[:space:]]*,[[:space:]]*(?<=^[^'']*''(?:[^'']*''[^'']*'')*[^'']*)"?[^,}"''[[:space:]]', 'c'),
  ('sql', 16, '(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:[[:space:]]+(?:[Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*(?:[[:space:]]+(?:[Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?(?:[(][0-9, ]*[)])?(?:[[][]])?(?:[[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(?:%(?:25)*22|")?''?(?:::[A-Za-z_]+)?[[:space:])]*(?::=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!(?:(?:[a-z_][a-z0-9_]*|(?:NULL|TRUE|FALSE|CASE|ANY|ALL|SOME|NOT|EXISTS|ARRAY|ROW|NEW|OLD|DEFAULT|COALESCE|NULLIF|GREATEST|LEAST|CURRENT_DATE|CURRENT_TIMESTAMP|CURRENT_USER|SESSION_USER|LOCALTIMESTAMP)|[A-Z][A-Z_]*(?=[[:space:]]*[(.]))(?:[.][A-Za-z_][A-Za-z0-9_]*)*(?![A-Za-z0-9_$])|-?[0-9]{1,5}(?:[.][0-9]+)?(?![A-Za-z0-9_.])|[$][0-9]+(?![0-9])|[(]|[''"]|[Ee]''|[[]))(?![''"]{0,2}(?:[Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)[A-Za-z0-9]', 'c'),
  ('sql', 17, '(?<=^[^'']*(?:''[^'']*''[^'']*)*)''(?:[{]?(?:[A-Za-z0-9_.,/-]*[_.,/{-])?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Pp][Aa][Ss][Ss]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])[}]?|(?:(?:[Xx]-|[Pp][Rr][Oo][Xx][Yy]-)?[Aa][Uu][Tt][Hh][Oo][Rr][Ii][Zz][Aa][Tt][Ii][Oo][Nn]))''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[[:space:]]+[Aa][Ss][[:space:]]+(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*[[:space:]]*[)])?[[:space:]]*,[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')[[:space:]]*[(][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 18, '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<!(?:(?:^|[^A-Za-z0-9_])[Ii][Nn][[:space:]]*[(][[:space:]]*(?:(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?|[(][[:space:]]*''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?(?:[[:space:]]*,[[:space:]]*''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?)*[[:space:]]*[)])[[:space:]]*,[[:space:]]*)*(?:[(][[:space:]]*(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*)*)?|(?:[Aa][Nn][Yy]|[Aa][Ll][Ll])[[:space:]]*[(][[:space:]]*[Aa][Rr][Rr][Aa][Yy][[:space:]]*[[][[:space:]]*(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*)*))''[{]?[A-Za-z0-9_.,/-]*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])[A-Za-z0-9_.,/-]*[}]?''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[[:space:]]+[Aa][Ss][[:space:]]+(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*[[:space:]]*[)])?[[:space:]]*,[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')[[:space:]]*[(][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 19, '(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?<=(?:(?:^|[^A-Za-z0-9_])[Ii][Nn][[:space:]]*[(][[:space:]]*(?:(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?|[(][[:space:]]*''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?(?:[[:space:]]*,[[:space:]]*''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?)*[[:space:]]*[)])[[:space:]]*,[[:space:]]*)*(?:[(][[:space:]]*(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*)*)?|(?:[Aa][Nn][Yy]|[Aa][Ll][Ll])[[:space:]]*[(][[:space:]]*[Aa][Rr][Rr][Aa][Yy][[:space:]]*[[][[:space:]]*(?:''(?:[^'']|'''')*''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*)?[[:space:]]*,[[:space:]]*)*))''(?:[{]?(?:[A-Za-z0-9_.,/-]*(?:[_.,/{-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])))?(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Cc][Oo][Oo][Kk][Ii][Ee][Ss]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy][Ss]|[Pp][Aa][Ss][Ss]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])(?:(?:[_.,/{-]|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))[A-Za-z0-9_.,/-]*)?[}]?|[{]?[A-Za-z0-9_.,/-]*(?:[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd][Ss]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Ss][Ee][Cc][Rr][Ee][Tt][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy][Ss]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Tt][Oo][Kk][Ee][Nn][Ss]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn])[}]?)''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[[:space:]]+[Aa][Ss][[:space:]]+(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*[[:space:]]*[)])?[[:space:]]*,[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*(?:(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')[[:space:]]*[(][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?!''''(?![[:space:]]*(?:[|][|]|'')))(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 20, '''''[{]?[A-Za-z0-9_.,/-]*(?:[Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])[A-Za-z0-9_.,/-]*[}]?''''[[:space:]]*,[[:space:]]*''''[^''[]', 'c'),
  ('sql', 21, '''[[]omitido[^]'']*[]]''(?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:[|][|][[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 22, '(?<!'')[[]omitido[^]'']*[]](?:::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|[])])*[[:space:]]*(?:(?:,|[|][|])[[:space:]]*(?:(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|::(?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*")(?:[.](?:[A-Za-z_][A-Za-z0-9_$]*|"[A-Za-z_][A-Za-z0-9_ ]*"))*(?:[[:space:]]+(?:(?:[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]|[Vv][Aa][Rr][Yy][Ii][Nn][Gg])))?(?:[(][0-9, ]*[)])?(?:[[][]])*|(?<![[])(?!(?:[Rr][Ee][Tt][Uu][Rr][Nn][Ii][Nn][Gg]|[Bb][Ee][Tt][Ww][Ee][Ee][Nn]|[Pp][Ee][Rr][Ff][Oo][Rr][Mm]|[Ee][Xx][Ee][Cc][Uu][Tt][Ee]|[Dd][Ee][Cc][Ll][Aa][Rr][Ee]|[Ss][Ee][Ll][Ee][Cc][Tt]|[Rr][Ee][Tt][Uu][Rr][Nn]|[Hh][Aa][Vv][Ii][Nn][Gg]|[Vv][Aa][Ll][Uu][Ee][Ss]|[Ww][Hh][Ee][Rr][Ee]|[Ii][Ll][Ii][Kk][Ee]|[Uu][Ss][Ii][Nn][Gg]|[Oo][Rr][Dd][Ee][Rr]|[Gg][Rr][Oo][Uu][Pp]|[Ll][Ii][Mm][Ii][Tt]|[Rr][Aa][Ii][Ss][Ee]|[Ee][Ll][Ss][Ii][Ff]|[Bb][Ee][Gg][Ii][Nn]|[Tt][Hh][Ee][Nn]|[Ee][Ll][Ss][Ee]|[Ww][Hh][Ee][Nn]|[Ff][Rr][Oo][Mm]|[Ii][Nn][Tt][Oo]|[Ll][Oo][Oo][Pp]|[Cc][Aa][Ss][Ee]|[Ll][Ii][Kk][Ee]|[Aa][Nn][Dd]|[Nn][Oo][Tt]|[Ee][Nn][Dd]|[Ss][Ee][Tt]|[Oo][Rr]|[Ii][Ss]|[Ii][Nn]|[Aa][Ss]|[Oo][Nn]|[Bb][Yy]|[Ii][Ff]|[Tt][Oo])(?![A-Za-z0-9_$]))[A-Za-z_][A-Za-z0-9_$]*(?:[.][A-Za-z_][A-Za-z0-9_$]*)*(?=[[:space:]]*(?:[]()[,]|[|][|]|::)|[[:space:]]+'')|[$][0-9]+|-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_]))[[:space:]]*)*)?(?<=^[^'']*(?:''[^'']*''[^'']*)*)(?:[Uu]&|[EeBbXxNn])?''[^''[]', 'c'),
  ('sql', 23, '(?<!'')[[]omitido[^]'']*[]][A-Za-z0-9$]', 'c'),
  ('sql', 24, 'eyJ[A-Za-z0-9_-]{8,}', 'i'),
  ('sql', 25, '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-)', 'i'),
  ('sql', 26, '[[:<:]]sk-[A-Za-z0-9_-]{20,}', 'i'),
  ('sql', 27, '(bearer|basic)([[:space:]]|%(25)*20|[+])+[A-Za-z0-9]', 'i'),
  ('sql', 28, '(bearer|basic)[[:space:]]*''[[:space:]]*[|][|][[:space:]]*''[A-Za-z0-9]', 'i'),
  ('sql', 29, '(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:auth|token|secret|key|pass|pwd|signature|cookie|session|credential)(?:[A-Za-z0-9_-]|%(?:25)*(?:5[Ff]|2[Dd]|2[Ee]))*(?:%(?:25)*22|")?''?(?:::[A-Za-z_]+)?[[:space:])]*(?:%(?:25)*3[Dd]|%(?:25)*3[Aa])(?:[[:space:]]|%(25)*20)*(?:%(?:25)*22|["''])?(?!(?:bearer|basic)[[:space:]]+[[]omitido)[A-Za-z0-9]', 'i'),
  ('sql', 30, '://[^/@[:space:]]+:[^/@[:space:]]+@', 'i'),
  ('sql', 31, '%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff][^/@[:space:]]+%(25)*3[Aa][^/@[:space:]]+%(25)*40', 'i'),
  ('sql', 32, '%(25)*(3[0-9]|4[1-9A-Fa-f]|5[0-9Aa]|6[1-9A-Fa-f]|7[0-9Aa])', 'i'),
  ('sql', 33, '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[A-Za-z0-9]', 'i')
),
sb_diag(id, portao, modo, motivo, posicao, evidencia) as (
  -- G1: leituras on e off divergem (primeiro token diferente)
  select d.id, 'G1', 'on/off', 'leituras_divergentes', min(d.pos),
         'primeiro token divergente na posição ' || min(d.n)
  from (select coalesce(a.id, b.id) as id, coalesce(a.n, b.n) as n, coalesce(a.pos, b.pos) as pos
          from (select * from sb_tok where modo = 'on') a
          full join (select * from sb_tok where modo = 'off') b on a.id = b.id and a.n = b.n
         where a.tok is distinct from b.tok) d
  group by d.id
  union all
  -- G2: entrada ausente, tokens de erro, reconstrução divergente (falha interna: nunca segue como segura)
  select e.id, 'G2', '-', 'texto_nulo', null::int, 'entrada ausente' from sb_ent e where e.texto is null
  union all
  select t.id, 'G2', t.modo, t.tipo, t.pos, 'token ' || t.tipo || ' (' || length(t.tok) || ' caractere)'
  from sb_tok t where t.tipo in ('erro_aspa', 'erro_aspas_duplas', 'erro_dolar', 'erro_comentario', 'erro_literal_aberto', 'erro_ident_aberto')
  union all
  select r.id, 'G2', r.modo, 'reconstrucao_divergente', null, 'concatenação dos tokens difere do texto'
  from sb_rec r where not r.reconstroi
  union all
  -- G3: comentário de bloco que contém outro /* (o PostgreSQL aninha; a leitura por regex não)
  select t.id, 'G3', t.modo, 'comentario_aninhado', t.pos, 'comentário de ' || length(t.tok) || ' caracteres com /* interno'
  from sb_tok t where t.tipo = 'comentario' and t.tok ~ '^/[*]' and position('/*' in substr(t.tok, 3)) > 0
  union all
  -- G4: $function$ fora de {0, 2}; tag $..$ sem par
  select t.id, 'G4', t.modo, 'delim_funcao_' || count(*), min(t.pos), count(*) || ' ocorrências de $function$'
  from sb_tok t where t.tipo = 'delim_funcao' group by t.id, t.modo having count(*) not in (0, 2)
  union all
  select t.id, 'G4', t.modo, 'tag_sem_par', t.pos, 'tag ' || t.tok
  from sb_tok t where t.tipo = 'erro_tag'
  union all
  -- G5: U& com escape, UESCAPE, escape que não decodifica com segurança
  select t.id, 'G5', t.modo, 'u&_com_escape', t.pos, t.tipo || ' U& com barra invertida'
  from sb_tok t where t.tipo in ('literal', 'ident_unicode') and t.tok ~ '^[Uu]&' and position(chr(92) in t.tok) > 0
  union all
  select s.id, 'G5', s.modo, 'uescape', s.pos, 'palavra UESCAPE'
  from sb_sig s where s.tipo = 'identificador' and lower(s.tok) = 'uescape'
  union all
  select x.id, 'G5', x.modo, 'escape_' || x.problema, x.pos, 'escape ' || chr(92) || left(x.esc, 1) || ' em literal'
  from sb_esc_ruim x where x.problema is not null
  union all
  -- G6: concatenação dinâmica (|| com operando não constante, ou chr() de variável) com fragmento de nome sensível
  select g.id, 'G6', g.modo, 'nome_sensivel_dinamico', min(g.pos_din), 'fragmentos: ' || string_agg(distinct g.fragmentos, ', ')
  from sb_g6 g where g.fragmentos is not null group by g.id, g.modo
  union all
  -- G7: tamanho, quantidade de tokens, profundidade
  select e.id, 'G7', '-', 'tamanho', null, octet_length(e.texto) || ' bytes > ' || (select l.max_octetos from sb_lim l)
  from sb_ent e where e.texto is not null and not e.lexavel
  union all
  select r.id, 'G7', r.modo, 'tokens', null, r.tokens || ' tokens > ' || (select l.max_tokens from sb_lim l)
  from sb_rec r where r.tokens > (select l.max_tokens from sb_lim l)
  union all
  select s.id, 'G7', s.modo, 'profundidade', min(s.pos) filter (where s.prof > (select l.max_prof from sb_lim l)),
         'profundidade ' || max(s.prof) || ' > ' || (select l.max_prof from sb_lim l)
  from sb_sig s group by s.id, s.modo having max(s.prof) > (select l.max_prof from sb_lim l)
  union all
  select s.id, 'G7', s.modo, 'profundidade_indefinida', min(s.pos) filter (where s.prof < 0),
         'parênteses/colchetes desbalanceados (mínimo ' || min(s.prof) || ', final ' ||
         (array_agg(s.prof order by s.n desc))[1] || ')'
  from sb_sig s group by s.id, s.modo having min(s.prof) < 0 or (array_agg(s.prof order by s.n desc))[1] <> 0
  union all
  select d.id, 'G7', d.modo, 'delimitador_cruzado', min(d.pos),
         count(*) || ' fechamento(s) de tipo diferente do último delimitador aberto (1º: '
         || (array_agg(d.abridor || ' fechado por ' || d.tok order by d.n))[1] || ')'
  from sb_delim d
  where d.tok in (')', ']') and d.abridor in ('(', '[')
    and d.abridor <> case d.tok when ')' then '(' else '[' end
  group by d.id, d.modo
  union all
  -- G8: detector residual da r9 (padrões copiados byte a byte do motor) sobre a saída candidata
  select e.id, 'G8', coalesce(e.modo_residual, '-'), 'vestigio_residual', null,
         'padrões do detector r9 (' || e.modo_residual || '): ' || string_agg(r.n::text, ',' order by r.n)
  -- padrão por fora e entradas por dentro (LATERAL): o mesmo padrão é aplicado em sequência e fica compilado no
  -- cache de expressões regulares, como no motor r9
  from sb_residuos r
  cross join lateral (select x.id, x.modo_residual from sb_ent x
                      where x.candidata is not null and x.modo_residual = r.modo
                        and regexp_like(x.candidata, r.padrao, r.flags) offset 0) e
  group by e.id, e.modo_residual
  union all
  select e.id, 'G8', '-', 'modo_residual_invalido', null, 'modo_residual fora de {sql, texto}'
  from sb_ent e where e.candidata is not null and e.modo_residual is distinct from 'sql' and e.modo_residual is distinct from 'texto'
),
sb_diag_ag as (
  select d.id, string_agg(distinct d.portao, ',' order by d.portao) as portoes,
         jsonb_agg(jsonb_build_object('portao', d.portao, 'leitura', d.modo, 'motivo', d.motivo,
                                      'posicao', d.posicao, 'evidencia', d.evidencia)
                   order by d.portao, d.modo, d.posicao, d.motivo) as diagnosticos
  from sb_diag d group by d.id
),
sb_rec_ag as (
  select r.id, bool_and(r.reconstroi) as reconstroi,
         max(r.tokens) filter (where r.modo = 'on') as tokens_on, max(r.tokens) filter (where r.modo = 'off') as tokens_off
  from sb_rec r group by r.id
),
sb_prof_ag as (select s.id, max(s.prof) as profundidade_max from sb_sig s group by s.id),
sb_resultado as (
  select e.id,
         case when d.id is not null then 'OMITIR' else 'SEGUIR_E2' end as decisao,
         coalesce(d.portoes, '') as portoes,
         case when not e.lexavel then null else coalesce(r.reconstroi, false) end as integridade_lexica,
         r.tokens_on, r.tokens_off, p.profundidade_max,
         coalesce(d.diagnosticos, '[]'::jsonb) as diagnosticos
  from sb_ent e
  left join sb_diag_ag d on d.id = e.id
  left join sb_rec_ag r on r.id = e.id
  left join sb_prof_ag p on p.id = e.id
)
-- ===== FIM DA SOMBRA E1 =====

select r.id, r.decisao, r.portoes, r.integridade_lexica, r.tokens_on, r.tokens_off, r.profundidade_max, r.diagnosticos
from sb_resultado r order by r.id;

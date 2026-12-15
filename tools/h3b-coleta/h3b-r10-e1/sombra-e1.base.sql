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
@@RESIDUOS@@,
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

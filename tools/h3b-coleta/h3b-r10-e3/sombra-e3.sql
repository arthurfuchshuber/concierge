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
),
-- ===== FIM DA SOMBRA E1 =====
-- ===== SOMBRA R10 · E2 (L1 · C5: ALIN revisão 3 / R-ALIN-19): ANOTAÇÕES (decodificação, nomes, papel, posição, dobra, segmentos, alinhamento) =====
-- Acrescentada depois das CTEs da sombra E1 aprovada (65cc421), que não são alteradas. Lê só sb_ent, sb_tok, sb_sig3,
-- sb_dinamico e sb_lim.
-- Produz só sb2_anot(id, componente, alvo, posicao, valor, classe, evidencia). Não toca sb_diag nem sb_resultado.
-- Somente SELECT; sem DDL, extensão ou função criada; léxico em VALUES (gerado de lexico-e2.tsv); todo padrão com barra
-- invertida em E''; sem lower/upper/initcap (dobra de caixa ASCII por translate); chr/convert_from/normalize e casts
-- numéricos só dentro de CASE com guarda sobre o dado; codificação do servidor lida em tempo de execução.
sb2_cfg as (
  select current_setting('server_encoding') as enc
),
sb2_lex(tipo, termo) as (values
  ('NUCLEO_FORTE', 'secret'),
  ('NUCLEO_FORTE', 'secrets'),
  ('NUCLEO_FORTE', 'password'),
  ('NUCLEO_FORTE', 'passwords'),
  ('NUCLEO_FORTE', 'passwd'),
  ('NUCLEO_FORTE', 'pwd'),
  ('NUCLEO_FORTE', 'passphrase'),
  ('NUCLEO_FORTE', 'token'),
  ('NUCLEO_FORTE', 'tokens'),
  ('NUCLEO_FORTE', 'apikey'),
  ('NUCLEO_FORTE', 'privatekey'),
  ('NUCLEO_FORTE', 'credential'),
  ('NUCLEO_FORTE', 'credentials'),
  ('NUCLEO_FORTE', 'jwt'),
  ('NUCLEO_FORTE', 'bearer'),
  ('NUCLEO_FORTE', 'signature'),
  ('NUCLEO_FORTE', 'pin'),
  ('NUCLEO_FORTE', 'otp'),
  ('NUCLEO_KEY', 'key'),
  ('NUCLEO_KEY', 'keys'),
  ('NUCLEO_CODE', 'code'),
  ('NUCLEO_COMPOSTO', 'pass'),
  ('NUCLEO_COMPOSTO', 'auth'),
  ('NUCLEO_AUTHORIZATION', 'authorization'),
  ('QUALIFICADOR_AUTHORIZATION', 'x'),
  ('QUALIFICADOR_AUTHORIZATION', 'proxy'),
  ('QUALIFICADOR_AUTHORIZATION', 'http'),
  ('QUALIFICADOR_AUTHORIZATION', 'basic'),
  ('QUALIFICADOR_AUTHORIZATION', 'bearer'),
  ('NUCLEO_AMBIGUO', 'session'),
  ('NUCLEO_AMBIGUO', 'sessionid'),
  ('NUCLEO_AMBIGUO', 'sid'),
  ('NUCLEO_AMBIGUO', 'cookie'),
  ('EXCECAO_AMBIGUO', 'session_id'),
  ('EXCECAO_AMBIGUO', 'sessionid'),
  ('EXCECAO_AMBIGUO', 'sid'),
  ('QUALIFICADOR_FORTE', 'api'),
  ('QUALIFICADOR_FORTE', 'private'),
  ('QUALIFICADOR_FORTE', 'secret'),
  ('QUALIFICADOR_FORTE', 'access'),
  ('QUALIFICADOR_FORTE', 'client'),
  ('QUALIFICADOR_FORTE', 'signing'),
  ('QUALIFICADOR_FORTE', 'encryption'),
  ('QUALIFICADOR_FORTE', 'master'),
  ('QUALIFICADOR_FORTE', 'service'),
  ('QUALIFICADOR_FORTE', 'anon'),
  ('QUALIFICADOR_FORTE', 'webhook'),
  ('QUALIFICADOR_FORTE', 'hmac'),
  ('QUALIFICADOR_FORTE', 'ssh'),
  ('QUALIFICADOR_FORTE', 'gpg'),
  ('QUALIFICADOR_FORTE', 'license'),
  ('QUALIFICADOR_FORTE', 'server'),
  ('QUALIFICADOR_FORTE', 'app'),
  ('QUALIFICADOR_FORTE', 'admin'),
  ('QUALIFICADOR_FORTE', 'root'),
  ('QUALIFICADOR_FORTE', 'publishable'),
  ('QUALIFICADOR_FORTE', 'stripe'),
  ('QUALIFICADOR_FORTE', 'openai'),
  ('QUALIFICADOR_FORTE', 'aws'),
  ('QUALIFICADOR_FORTE', 'smtp'),
  ('QUALIFICADOR_FORTE', 'basic'),
  ('QUALIFICADOR_CODE', 'door'),
  ('QUALIFICADOR_CODE', 'lock'),
  ('QUALIFICADOR_CODE', 'gate'),
  ('QUALIFICADOR_CODE', 'entry'),
  ('QUALIFICADOR_CODE', 'wifi'),
  ('QUALIFICADOR_CODE', 'alarm'),
  ('QUALIFICADOR_CODE', 'keypad'),
  ('QUALIFICADOR_CODE', 'verification'),
  ('QUALIFICADOR_CODE', 'otp'),
  ('QUALIFICADOR_CODE', 'recovery'),
  ('QUALIFICADOR_CODE', 'safe'),
  ('QUALIFICADOR_CODE', 'lockbox'),
  ('QUALIFICADOR_CODE', 'access'),
  ('QUALIFICADOR_NEGOCIO_KEY', 'primary'),
  ('QUALIFICADOR_NEGOCIO_KEY', 'foreign'),
  ('QUALIFICADOR_NEGOCIO_KEY', 'sort'),
  ('QUALIFICADOR_NEGOCIO_KEY', 'partition'),
  ('QUALIFICADOR_NEGOCIO_KEY', 'cache'),
  ('QUALIFICADOR_NEGOCIO_KEY', 'storage'),
  ('QUALIFICADOR_NEGOCIO_KEY', 'object'),
  ('QUALIFICADOR_NEGOCIO_KEY', 'idempotency'),
  ('QUALIFICADOR_NEGOCIO_KEY', 'dedupe'),
  ('QUALIFICADOR_NEGOCIO_KEY', 'lookup'),
  ('QUALIFICADOR_NEGOCIO_KEY', 'price'),
  ('QUALIFICADOR_NEGOCIO_KEY', 'lock'),
  ('QUALIFICADOR_NEGOCIO_KEY', 'changed'),
  ('QUALIFICADOR_NEGOCIO_TOKEN', 'input'),
  ('QUALIFICADOR_NEGOCIO_TOKEN', 'output'),
  ('QUALIFICADOR_NEGOCIO_TOKEN', 'max'),
  ('QUALIFICADOR_NEGOCIO_TOKEN', 'total'),
  ('QUALIFICADOR_NEGOCIO_TOKEN', 'prompt'),
  ('QUALIFICADOR_NEGOCIO_TOKEN', 'completion'),
  ('QUALIFICADOR_NEGOCIO_TOKEN', 'reasoning'),
  ('QUALIFICADOR_NEGOCIO_TOKEN', 'cached'),
  ('QUALIFICADOR_NEGOCIO_TOKEN', 'used'),
  ('QUALIFICADOR_NEGOCIO_TOKEN', 'remaining'),
  ('QUALIFICADOR_NEGOCIO_TOKEN', 'count'),
  ('QUALIFICADOR_LISTA', 'redact'),
  ('QUALIFICADOR_LISTA', 'redacted'),
  ('QUALIFICADOR_LISTA', 'mask'),
  ('QUALIFICADOR_LISTA', 'masked'),
  ('QUALIFICADOR_LISTA', 'strip'),
  ('QUALIFICADOR_LISTA', 'stripped'),
  ('QUALIFICADOR_LISTA', 'hide'),
  ('QUALIFICADOR_LISTA', 'hidden'),
  ('QUALIFICADOR_LISTA', 'omit'),
  ('QUALIFICADOR_LISTA', 'omitted'),
  ('QUALIFICADOR_LISTA', 'sensitive'),
  ('QUALIFICADOR_LISTA', 'blocked'),
  ('QUALIFICADOR_LISTA', 'denied'),
  ('QUALIFICADOR_LISTA', 'allowed'),
  ('QUALIFICADOR_LISTA', 'required'),
  ('QUALIFICADOR_LISTA', 'expected'),
  ('QUALIFICADOR_LISTA', 'known'),
  ('DERIVADO', 'hash'),
  ('DERIVADO', 'hashed'),
  ('DERIVADO', 'digest'),
  ('DERIVADO', 'sha1'),
  ('DERIVADO', 'sha256'),
  ('DERIVADO', 'sha512'),
  ('DERIVADO', 'md5'),
  ('DERIVADO', 'bcrypt'),
  ('DERIVADO', 'scrypt'),
  ('DERIVADO', 'argon2'),
  ('DERIVADO', 'encrypted'),
  ('DERIVADO', 'enc'),
  ('DERIVADO', 'cipher'),
  ('DERIVADO', 'ciphertext'),
  ('DERIVADO', 'encoded'),
  ('DERIVADO', 'b64'),
  ('DERIVADO', 'base64'),
  ('DERIVADO', 'hex'),
  ('DERIVADO', 'sealed'),
  ('DERIVADO', 'wrapped'),
  ('DERIVADO', 'salted'),
  ('VALOR', 'value'),
  ('VALOR', 'val'),
  ('VALOR', 'raw'),
  ('VALOR', 'plain'),
  ('VALOR', 'plaintext'),
  ('VALOR', 'data'),
  ('PARCIAL', 'hint'),
  ('PARCIAL', 'last4'),
  ('PARCIAL', 'last_four'),
  ('PARCIAL', 'prefix'),
  ('PARCIAL', 'suffix'),
  ('PARCIAL', 'masked'),
  ('PARCIAL', 'preview'),
  ('PARCIAL', 'fingerprint'),
  ('PARCIAL', 'partial'),
  ('METADADO', 'expires'),
  ('METADADO', 'expiry'),
  ('METADADO', 'expiration'),
  ('METADADO', 'expires_at'),
  ('METADADO', 'expires_in'),
  ('METADADO', 'created'),
  ('METADADO', 'created_at'),
  ('METADADO', 'updated'),
  ('METADADO', 'updated_at'),
  ('METADADO', 'rotated'),
  ('METADADO', 'rotated_at'),
  ('METADADO', 'revoked'),
  ('METADADO', 'revoked_at'),
  ('METADADO', 'issued'),
  ('METADADO', 'issued_at'),
  ('METADADO', 'last_used'),
  ('METADADO', 'last_used_at'),
  ('METADADO', 'used'),
  ('METADADO', 'used_at'),
  ('METADADO', 'ttl'),
  ('METADADO', 'length'),
  ('METADADO', 'min'),
  ('METADADO', 'max'),
  ('METADADO', 'count'),
  ('METADADO', 'id'),
  ('METADADO', 'uuid'),
  ('METADADO', 'name'),
  ('METADADO', 'label'),
  ('METADADO', 'type'),
  ('METADADO', 'kind'),
  ('METADADO', 'scope'),
  ('METADADO', 'scopes'),
  ('METADADO', 'version'),
  ('METADADO', 'provider'),
  ('METADADO', 'source'),
  ('METADADO', 'policy'),
  ('METADADO', 'rules'),
  ('METADADO', 'strength'),
  ('METADADO', 'format'),
  ('METADADO', 'pattern'),
  ('METADADO', 'timeout'),
  ('ESTADO', 'pending'),
  ('ESTADO', 'released'),
  ('ESTADO', 'release'),
  ('ESTADO', 'forbidden'),
  ('ESTADO', 'required'),
  ('ESTADO', 'missing'),
  ('ESTADO', 'invalid'),
  ('ESTADO', 'issue'),
  ('ESTADO', 'consumed'),
  ('ESTADO', 'expired'),
  ('ESTADO', 'granted'),
  ('ESTADO', 'denied'),
  ('ESTADO', 'enabled'),
  ('ESTADO', 'disabled'),
  ('ESTADO', 'failed'),
  ('ESTADO', 'mismatch'),
  ('ESTADO', 'reset'),
  ('ESTADO', 'requested'),
  ('ESTADO', 'sent'),
  ('ESTADO', 'verified'),
  ('ESTADO', 'consent'),
  ('ESTADO', 'ok'),
  ('ESTADO', 'error'),
  ('ESTADO', 'tamper'),
  ('PALAVRA_COMUM', 'monkey'),
  ('PALAVRA_COMUM', 'turkey'),
  ('PALAVRA_COMUM', 'whiskey'),
  ('PALAVRA_COMUM', 'hockey'),
  ('PALAVRA_COMUM', 'jockey'),
  ('PALAVRA_COMUM', 'donkey'),
  ('PALAVRA_COMUM', 'bypass'),
  ('PALAVRA_COMUM', 'compass'),
  ('PALAVRA_COMUM', 'overpass'),
  ('PALAVRA_COMUM', 'trespass'),
  ('PALAVRA_COMUM', 'passport'),
  ('PALAVRA_COMUM', 'keyboard'),
  ('PALAVRA_COMUM', 'keyword'),
  ('PALAVRA_COMUM', 'author'),
  ('PALAVRA_COMUM', 'authority'),
  ('PALAVRA_COMUM', 'authenticated'),
  ('PALAVRA_COMUM', 'authentication'),
  ('PALAVRA_COMUM', 'possession'),
  ('PALAVRA_COMUM', 'oauth'),
  ('MODIFICADOR_SENSIVEL', 'oauth'),
  ('COLADO_LONGO', 'password'),
  ('COLADO_LONGO', 'passwords'),
  ('COLADO_LONGO', 'passwd'),
  ('COLADO_LONGO', 'passphrase'),
  ('COLADO_LONGO', 'secret'),
  ('COLADO_LONGO', 'secrets'),
  ('COLADO_LONGO', 'token'),
  ('COLADO_LONGO', 'tokens'),
  ('COLADO_LONGO', 'credential'),
  ('COLADO_LONGO', 'credentials'),
  ('COLADO_LONGO', 'signature'),
  ('COLADO_LONGO', 'apikey'),
  ('COLADO_LONGO', 'privatekey'),
  ('COLADO_CURTO', 'key'),
  ('COLADO_CURTO', 'keys'),
  ('COLADO_CURTO', 'pass'),
  ('COLADO_CURTO', 'auth'),
  ('COLADO_CURTO', 'session'),
  ('COLADO_CURTO', 'cookie'),
  ('PREFIXO_VARIAVEL', 'v'),
  ('PREFIXO_VARIAVEL', 'p'),
  ('PAPEL_CHAVE', 'k'),
  ('PAPEL_CHAVE', 'key'),
  ('PAPEL_CHAVE', 'name'),
  ('PAPEL_CHAVE', 'setting'),
  ('PAPEL_CHAVE', 'setting_name'),
  ('PAPEL_CHAVE', 'setting_key'),
  ('PAPEL_CHAVE', 'param'),
  ('PAPEL_CHAVE', 'param_name'),
  ('PAPEL_CHAVE', 'field'),
  ('PAPEL_CHAVE', 'header'),
  ('PAPEL_CHAVE', 'header_name'),
  ('PAPEL_CHAVE', 'var'),
  ('PAPEL_CHAVE', 'variable'),
  ('PAPEL_CHAVE', 'option'),
  ('PAPEL_CHAVE', 'property'),
  ('PAPEL_CHAVE', 'config_key'),
  ('PAPEL_VALOR', 'v'),
  ('PAPEL_VALOR', 'value'),
  ('PAPEL_VALOR', 'val'),
  ('PAPEL_VALOR', 'data'),
  ('PAPEL_VALOR', 'content'),
  ('PAPEL_VALOR', 'payload'),
  ('PAPEL_VALOR', 'raw'),
  ('PAPEL_VALOR', 'plain'),
  ('PAPEL_CLASSIFICADOR', 'kind'),
  ('PAPEL_CLASSIFICADOR', 'type'),
  ('PAPEL_CLASSIFICADOR', 'category'),
  ('PAPEL_CLASSIFICADOR', 'entity'),
  ('PAPEL_CLASSIFICADOR', 'entity_type'),
  ('PAPEL_CLASSIFICADOR', 'action'),
  ('PAPEL_CLASSIFICADOR', 'status'),
  ('PAPEL_CLASSIFICADOR', 'state'),
  ('PAPEL_CLASSIFICADOR', 'stage'),
  ('PAPEL_CLASSIFICADOR', 'event'),
  ('PAPEL_CLASSIFICADOR', 'event_type'),
  ('PAPEL_CLASSIFICADOR', 'scope'),
  ('PAPEL_CLASSIFICADOR', 'source'),
  ('PAPEL_CLASSIFICADOR', 'provider'),
  ('PAPEL_CLASSIFICADOR', 'method'),
  ('PAPEL_CLASSIFICADOR', 'channel'),
  ('PAPEL_CLASSIFICADOR', 'severity'),
  ('PAPEL_CLASSIFICADOR', 'level'),
  ('PAPEL_CLASSIFICADOR', 'reason'),
  ('PAPEL_CLASSIFICADOR', 'metric'),
  ('PAPEL_CLASSIFICADOR', 'unit'),
  ('PAPEL_CLASSIFICADOR', 'role'),
  ('FUNCAO_SEM_PARENTESES', 'user'),
  ('FUNCAO_SEM_PARENTESES', 'current_user'),
  ('FUNCAO_SEM_PARENTESES', 'session_user'),
  ('FUNCAO_SEM_PARENTESES', 'current_role'),
  ('FUNCAO_SEM_PARENTESES', 'current_schema'),
  ('FUNCAO_SEM_PARENTESES', 'current_catalog')
),
-- recortes do léxico (consultados por token): papéis e funções sem parênteses
sb2_lexpap as materialized (select l.tipo, l.termo from sb2_lex l where l.tipo like 'PAPEL%'),
sb2_lexfsp as materialized (select l.tipo, l.termo from sb2_lex l where l.tipo = 'FUNCAO_SEM_PARENTESES'),
-- palavras-chave: símbolo próprio na codificação estrutural (um caractere por token significativo)
sb2_kw(kw, sym) as (values
  ('set', 'S'), ('declare', 'D'), ('select', 'Q'), ('with', 'Q'), ('as', 'a'), ('null', 'Z'), ('true', 'b'),
  ('false', 'b'), ('collate', 'k'), ('variadic', 'w'), ('case', 'c'), ('when', 'c'), ('then', 'c'), ('else', 'c'),
  ('end', 'c'), ('execute', 'e'), ('return', 'e'), ('raise', 'e'), ('perform', 'e'), ('in', 'i'),
  ('from', 'K'), ('where', 'K'), ('and', 'K'), ('or', 'K'), ('not', 'K'), ('on', 'K'), ('is', 'K'), ('order', 'K'),
  ('by', 'K'), ('group', 'K'), ('having', 'K'), ('limit', 'K'), ('offset', 'K'), ('if', 'K'), ('elsif', 'K'),
  ('loop', 'K'), ('while', 'K'), ('for', 'K'), ('foreach', 'K'), ('returns', 'K'), ('returning', 'K'),
  ('into', 'K'), ('values', 'K'), ('update', 'K'), ('insert', 'K'), ('delete', 'K'), ('begin', 'K'), ('using', 'K'),
  ('distinct', 'K'), ('all', 'K'), ('any', 'K'), ('some', 'K'), ('like', 'K'), ('ilike', 'K'), ('similar', 'K'),
  ('between', 'K'), ('exists', 'K'), ('join', 'K'), ('left', 'K'), ('right', 'K'), ('inner', 'K'), ('outer', 'K'),
  ('full', 'K'), ('cross', 'K'), ('union', 'K'), ('intersect', 'K'), ('except', 'K'), ('create', 'K'),
  ('alter', 'K'), ('drop', 'K'), ('grant', 'K'), ('revoke', 'K'), ('table', 'K'), ('language', 'K'),
  ('security', 'K'), ('definer', 'K'), ('stable', 'K'), ('immutable', 'K'), ('volatile', 'K'), ('strict', 'K'),
  ('notice', 'K'), ('exception', 'K'), ('constant', 'K'), ('default', 'K'), ('asc', 'K'), ('desc', 'K'),
  ('nulls', 'K'), ('over', 'K'), ('partition', 'K'), ('window', 'K'), ('filter', 'K'), ('within', 'K'),
  ('lateral', 'K'), ('only', 'K'), ('cascade', 'K'), ('restrict', 'K'), ('cast', 'K'), ('array', 'K'),
  ('interval', 'K'), ('escape', 'K'), ('do', 'K'), ('continue', 'K'), ('exit', 'K'), ('call', 'K')),
-- [S] tokens significativos da E1 com dobra ASCII, palavra-chave e símbolo estrutural
sb2_s0 as (
  -- k (bigint de row_number) vira int com guarda: a E1 limita a 50.000 tokens por entrada
  select s.id, s.modo, s.n, case when s.k between 1 and 2147483647 then s.k::int end as k, s.pos, s.tok, s.tipo,
         s.prof, s.grp, s.seg,
         case when s.tipo = 'identificador'
              then translate(s.tok, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') end as dob
  from sb_sig3 s
),
sb2_s1 as (
  select s.*,
         case
           when s.tipo = 'identificador' then coalesce(w.sym, 'I')
           when s.tipo in ('ident_aspas', 'ident_unicode') then 'I'
           when s.tipo = 'parametro' then 'p'
           when s.tipo = 'literal' and s.tok ~ '^[BbXx]''' then 'X'
           when s.tipo in ('literal', 'literal_dolar') then 'L'
           when s.tipo = 'numero' then 'N'
           when s.tok = '.' then '.'
           when s.tok in ('(', '[') then '('
           when s.tok in (')', ']') then ')'
           when s.tok = '::' then 'C'
           when s.tok in ('=', '<>', '!=') then '='
           when s.tok in ('<', '<=', '>', '>=') then 'o'
           when s.tok = ':=' then 'A'
           when s.tok = '=>' then 'R'
           when s.tok = '||' then 'P'
           when s.tok = ',' then ','
           when s.tok = ';' then ';'
           when s.tok in ('->', '->>', '#>', '#>>', '?') then 'J'
           else 'x'
         end as sym
  from sb2_s0 s
  left join sb2_kw w on w.kw = s.dob
),
-- vizinhos de cada token por janela (sem junção por deslocamento de k, que o planejador executa em laço aninhado)
sb2_s as materialized (
  select x.*,
         lag(x.sym) over w as sym_m1, lag(x.dob) over w as dob_m1, lag(x.tipo) over w as tipo_m1, lag(x.seg) over w as seg_m1,
         lag(x.sym, 2) over w as sym_m2, lag(x.dob, 2) over w as dob_m2, lag(x.tok, 2) over w as tok_m2,
         lag(x.sym, 3) over w as sym_m3, lag(x.dob, 3) over w as dob_m3,
         lead(x.sym) over w as sym_p1, lead(x.dob) over w as dob_p1, lead(x.sym, 2) over w as sym_p2,
         lead(x.sym, 3) over w as sym_p3, lead(x.sym, 4) over w as sym_p4
  from sb2_s1 x
  -- correção de estimativa: o planejador estima dezenas de tokens para o lexer da E1 (função de conjunto com
  -- estimativa fixa) e escolheria laço aninhado nas junções; uma constante de 1 linha estimada em 30 linhas (filtro
  -- de desigualdade sobre VALUES: seletividade padrão 1/3) multiplica a estimativa sem mudar o resultado
  cross join (select v.u from (values (1),(2),(3),(4),(5),(6),(7),(8),(9),(10),(11),(12),(13),(14),(15),(16),(17),(18),(19),(20),(21),(22),(23),(24),(25),(26),(27),(28),(29),(30),(31),(32),(33),(34),(35),(36),(37),(38),(39),(40),(41),(42),(43),(44),(45),(46),(47),(48),(49),(50),(51),(52),(53),(54),(55),(56),(57),(58),(59),(60),(61),(62),(63),(64),(65),(66),(67),(68),(69),(70),(71),(72),(73),(74),(75),(76),(77),(78),(79),(80),(81),(82),(83),(84),(85),(86),(87),(88),(89),(90)) v(u) where v.u <= 1) infla
  window w as (partition by x.id, x.modo order by x.k)
),
-- cadeia de símbolos por entrada e leitura: o caractere k corresponde ao token significativo k
sb2_str as materialized (
  select s.id, s.modo, string_agg(s.sym, '' order by s.k) as str, max(s.k) as kmax
  from sb2_s s group by s.id, s.modo
),
-- pares de delimitadores (mesma técnica do G7 da E1): fechamento ↔ último abridor do mesmo nível
sb2_par0 as (
  select x.*,
         lag(x.k) over w as k_ab, lag(x.tok) over w as tok_ab, lag(x.prof) over w as prof_ab,
         lag(x.sym_m1) over w as sym_m1_ab, lag(x.dob_m1) over w as dob_m1_ab, lag(x.tipo_m1) over w as tipo_m1_ab,
         lag(x.sym_m2) over w as sym_m2_ab, lag(x.dob_m2) over w as dob_m2_ab, lag(x.tok_m2) over w as tok_m2_ab,
         lag(x.dob_m3) over w as dob_m3_ab
  from (select s.*, case when s.tok in ('(', '[') then s.prof else s.prof + 1 end as nivel
          from sb2_s s where s.tok in ('(', '[', ')', ']')) x
  window w as (partition by x.id, x.modo, x.nivel order by x.n)
),
-- grupo = (abridor, fechamento); profundidade do conteúdo = prof do abridor; chamador = token antes do abridor;
-- qualificado = esquema '.' antes do chamador
sb2_grp as materialized (
  select p.id, p.modo, p.k_ab, p.k as k_fe, p.prof_ab as d,
         case when p.sym_m1_ab is not null then p.k_ab - 1 end as k_cham, p.sym_m1_ab as sym_cham, p.dob_m1_ab as dob_cham,
         p.tipo_m1_ab as tipo_cham,
         case when p.tok_m2_ab = '.' and p.k_ab > 3 then p.dob_m3_ab end as dob_esquema,
         coalesce(p.tok_m2_ab = '.' and p.k_ab > 3, false) as qualificado,
         p.sym_m2_ab as sym_ant_cham, p.dob_m2_ab as dob_ant_cham
  from sb2_par0 p
  where p.tok in (')', ']') and p.tok_ab in ('(', '[')
),
-- [D] DECODIFICAÇÃO (§2.2). Forma de cada token de texto, corpo sem delimitadores e modo de escape por leitura.
sb2_d0 as (
  select s.id, s.modo, s.k, s.pos, s.tok, s.tipo,
         case
           when s.tipo = 'literal_dolar' then 'DOLAR'
           when s.tipo = 'literal' and s.tok ~ '^[BbXx]''' then 'BIT'
           when s.tipo = 'literal' and s.tok ~ '^[Ee]''' then 'E'
           when s.tipo = 'literal' and s.tok ~ '^[Uu]&''' then 'U'
           when s.tipo = 'literal' and s.tok ~ '^[Nn]''' then 'N'
           when s.tipo = 'literal' then 'S'
           when s.tipo = 'ident_unicode' then 'UI'
           when s.tipo = 'ident_aspas' then 'QI'
           else 'II'
         end as forma,
         (s.dob_p1 = 'uescape') as uescape
  from sb2_s s
  where s.tipo in ('literal', 'literal_dolar', 'ident_unicode', 'ident_aspas', 'identificador')
),
sb2_d1 as (
  select d.*,
         case d.forma
           when 'DOLAR' then substring(d.tok from E'^\\$[^$]*\\$(.*)\\$[^$]*\\$$')
           when 'E' then substr(d.tok, 3, length(d.tok) - 3)
           when 'N' then substr(d.tok, 3, length(d.tok) - 3)
           when 'S' then substr(d.tok, 2, length(d.tok) - 2)
           when 'U' then substr(d.tok, 4, length(d.tok) - 4)
           when 'UI' then substr(d.tok, 4, length(d.tok) - 4)
           when 'QI' then substr(d.tok, 2, length(d.tok) - 2)
           else d.tok
         end as corpo,
         case
           when d.forma = 'BIT' then 'NAO_TEXTO'
           when d.forma in ('U', 'UI') and d.uescape then 'UESCAPE'
           when d.forma = 'U' and d.modo = 'off' then 'U_SCS_OFF'
           when d.forma in ('U', 'UI') then 'ESC_U'
           when d.forma = 'E' or (d.forma in ('S', 'N') and d.modo = 'off') then 'ESC_E'
           else 'CRU'
         end as esc
  from sb2_d0 d
),
-- pedaços: escape, aspas duplicadas ou trecho sem escape (alternância POSIX = maior casamento)
sb2_d2 as (
  select d.id, d.modo, d.k, m.o as p, m.t[1] as pc, d.esc
  from sb2_d1 d
  cross join lateral regexp_matches(d.corpo,
    E'\\\\(?:[0-7]{1,3}|x[0-9A-Fa-f]{1,2}|u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8}|.)|''''|[^\\\\'']+', 'g')
    with ordinality as m(t, o)
  where d.esc = 'ESC_E'
  union all
  select d.id, d.modo, d.k, m.o, m.t[1], d.esc
  from sb2_d1 d
  cross join lateral regexp_matches(d.corpo,
    case when d.forma = 'U' then E'\\\\\\\\|\\\\\\+[0-9A-Fa-f]{6}|\\\\[0-9A-Fa-f]{4}|\\\\|''''|[^\\\\'']+'
         else E'\\\\\\\\|\\\\\\+[0-9A-Fa-f]{6}|\\\\[0-9A-Fa-f]{4}|\\\\|""|[^\\\\"]+' end, 'g')
    with ordinality as m(t, o)
  where d.esc = 'ESC_U'
),
-- valor de cada pedaço: classe (OCT, HEX, UNI, INC, CHR, BS, INV, QQ, TXT) → tipo t (texto), c (ponto de código),
-- y (byte cru >= 0x80) ou e (erro, com motivo)
sb2_d3 as (
  select x.id, x.modo, x.k, x.p, x.pc, x.cls,
         case
           when x.cls = 'OCT' then case when x.v8 = 0 then 'e' when x.v8 < 128 then 'c' else 'y' end
           when x.cls = 'HEX' then case when x.vh = 0 then 'e' when x.vh < 128 then 'c' else 'y' end
           when x.cls = 'UNI' then case when x.vh = 0 or x.vh > 1114111 then 'e' else 'c' end
           when x.cls in ('INC', 'INV') then 'e'
           else 't'
         end as tp,
         case when x.cls = 'OCT' then x.v8 when x.cls in ('HEX', 'UNI') then x.vh end as v,
         case
           when x.cls = 'OCT' and x.v8 = 0 then 'octal_zero'
           when x.cls = 'HEX' and x.vh = 0 then 'hex_zero'
           when x.cls = 'UNI' and x.vh = 0 then 'unicode_zero'
           when x.cls = 'UNI' and x.vh > 1114111 then 'unicode_fora_do_intervalo'
           when x.cls = 'INC' then 'unicode_incompleto'
           when x.cls = 'INV' then 'escape_unicode_invalido'
         end as erro,
         case x.cls
           when 'CHR' then case substr(x.pc, 2, 1) when 'b' then chr(8) when 'f' then chr(12) when 'n' then chr(10)
                                                when 'r' then chr(13) when 't' then chr(9) else substr(x.pc, 2, 1) end
           when 'BS' then E'\\'
           when 'QQ' then substr(x.pc, 1, 1)
           when 'TXT' then x.pc
         end as txt
  from (
    select y.*,
           -- octal: até 3 dígitos, valor módulo 256 (como o PostgreSQL); aritmética por ascii(), sem cast
           case when y.cls = 'OCT' then
             (case length(y.pc) - 1
                when 1 then ascii(substr(y.pc, 2, 1)) - 48
                when 2 then (ascii(substr(y.pc, 2, 1)) - 48) * 8 + ascii(substr(y.pc, 3, 1)) - 48
                else (ascii(substr(y.pc, 2, 1)) - 48) * 64 + (ascii(substr(y.pc, 3, 1)) - 48) * 8
                     + ascii(substr(y.pc, 4, 1)) - 48 end) % 256 end as v8,
           -- hexadecimal: só sobre 1–8 dígitos já casados; ('x' || lpad(h, 16, '0'))::bit(64)::bigint não estoura
           case when y.cls in ('HEX', 'UNI') and substring(y.pc from '([0-9A-Fa-f]+)$') ~ '^[0-9A-Fa-f]{1,8}$' then
             ('x' || lpad(substring(y.pc from '([0-9A-Fa-f]+)$'), 16, '0'))::bit(64)::bigint
           end as vh
    from (
      select z.*,
             case
               when z.esc = 'ESC_E' then
                 case when z.pc ~ E'^\\\\[0-7]{1,3}$' then 'OCT'
                      when z.pc ~ E'^\\\\x[0-9A-Fa-f]{1,2}$' then 'HEX'
                      when z.pc ~ E'^\\\\u[0-9A-Fa-f]{4}$' or z.pc ~ E'^\\\\U[0-9A-Fa-f]{8}$' then 'UNI'
                      when z.pc in (E'\\u', E'\\U') then 'INC'
                      when z.pc ~ E'^\\\\' then 'CHR'
                      when z.pc = '''''' then 'QQ'
                      else 'TXT' end
               else
                 case when z.pc = E'\\\\' then 'BS'
                      when z.pc ~ E'^\\\\[0-9A-Fa-f]{4}$' or z.pc ~ E'^\\\\\\+[0-9A-Fa-f]{6}$' then 'UNI'
                      when z.pc = E'\\' then 'INV'
                      when z.pc in ('''''', '""') then 'QQ'
                      else 'TXT' end
             end as cls
      from sb2_d2 z
    ) y
  ) x
),
-- pares substitutos: alto (D800–DBFF) seguido imediatamente de baixo (DC00–DFFF) vira um ponto de código
sb2_d4 as (
  select z.*,
         case
           when z.tp = 'c' and z.v between 55296 and 56319 and z.prox_tp = 'c' and z.prox_v between 56320 and 57343
             then 'par_alto'
           when z.tp = 'c' and z.v between 56320 and 57343 and z.ant_tp = 'c' and z.ant_v between 55296 and 56319
             then 'par_baixo'
           when z.tp = 'c' and z.v between 55296 and 57343 then 'substituto_isolado'
         end as subst
  from (
    select d.*, lead(d.tp) over w as prox_tp, lead(d.v) over w as prox_v,
           lag(d.tp) over w as ant_tp, lag(d.v) over w as ant_v
    from sb2_d3 d
    window w as (partition by d.id, d.modo, d.k order by d.p)
  ) z
),
-- bytes crus consecutivos formam uma sequência; só vira texto se for UTF-8 estrito e o servidor for UTF8
sb2_d5 as (
  select d.*, (select c.enc from sb2_cfg c) as enc,
         case when d.tp = 'y' then d.p - row_number() over (partition by d.id, d.modo, d.k, d.tp order by d.p) end as ilha
  from sb2_d4 d
),
sb2_d6 as (
  select d.id, d.modo, d.k, d.ilha, min(d.p) as p0,
         string_agg(lpad(to_hex(d.v), 2, '0'), '' order by d.p) as hx, max(d.enc) as enc
  from sb2_d5 d where d.tp = 'y' group by d.id, d.modo, d.k, d.ilha
),
sb2_d7 as (
  select h.*,
         h.hx ~ ('^(?:[0-7][0-9a-f]|(?:c[2-9a-f]|d[0-9a-f])[89ab][0-9a-f]|e0[ab][0-9a-f][89ab][0-9a-f]'
                 || '|(?:e[1-9a-c]|e[ef])[89ab][0-9a-f][89ab][0-9a-f]|ed[89][0-9a-f][89ab][0-9a-f]'
                 || '|f0[9ab][0-9a-f][89ab][0-9a-f][89ab][0-9a-f]|f[1-3][89ab][0-9a-f][89ab][0-9a-f][89ab][0-9a-f]'
                 || '|f48[0-9a-f][89ab][0-9a-f][89ab][0-9a-f])+$') as utf8_estrito
  from sb2_d6 h
),
sb2_d8 as (
  select d.id, d.modo, d.k, d.p,
         case
           when d.tp = 'e' then d.erro
           when d.subst = 'substituto_isolado' then 'substituto_isolado'
           when d.tp = 'c' and d.subst is null and d.v > 127 and d.enc <> 'UTF8' then 'codificacao_nao_utf8'
           when d.tp = 'c' and d.subst = 'par_alto' and d.enc <> 'UTF8' then 'codificacao_nao_utf8'
           when d.tp = 'y' and d.enc <> 'UTF8' then 'codificacao_nao_utf8'
           when d.tp = 'y' and not h.utf8_estrito then 'utf8_invalido'
         end as erro,
         case
           when d.tp = 't' then d.txt
           when d.subst = 'par_baixo' then ''
           when d.tp = 'c' then
             case when d.subst = 'par_alto' then
                    case when d.enc = 'UTF8' then chr((65536 + (d.v - 55296) * 1024 + (d.prox_v - 56320))::int) end
                  when d.v between 1 and 127
                       or (d.enc = 'UTF8' and d.v between 128 and 1114111 and d.v not between 55296 and 57343)
                    then chr(d.v::int) end
           when d.tp = 'y' then
             case when d.p = h.p0 and d.enc = 'UTF8' and h.utf8_estrito then convert_from(decode(h.hx, 'hex'), 'UTF8')
                  when d.enc = 'UTF8' and h.utf8_estrito then '' end
         end as val
  from sb2_d5 d
  left join sb2_d7 h on h.id = d.id and h.modo = d.modo and h.k = d.k and h.ilha = d.ilha and d.tp = 'y'
),
sb2_d9 as (
  select d.id, d.modo, d.k,
         (array_agg(d.erro order by d.p) filter (where d.erro is not null))[1] as erro,
         string_agg(d.val, '' order by d.p) as val
  from sb2_d8 d group by d.id, d.modo, d.k
),
-- valor por token de texto: decodificavel, valor (nulo se não decodificável), motivo
sb2_dec as materialized (
  select d.id, d.modo, d.k, d.pos, d.tok, d.tipo, d.forma, d.esc,
         case
           when d.esc = 'NAO_TEXTO' then null
           when d.esc in ('UESCAPE', 'U_SCS_OFF') then false
           when d.esc in ('ESC_E', 'ESC_U') then coalesce(x.erro is null, true)
           else true
         end as decodificavel,
         case
           when d.esc = 'NAO_TEXTO' then 'nao_texto'
           when d.esc = 'UESCAPE' then 'uescape'
           when d.esc = 'U_SCS_OFF' then 'u&_com_scs_off'
           else x.erro
         end as motivo,
         case
           when d.esc in ('NAO_TEXTO', 'UESCAPE', 'U_SCS_OFF') then null
           when d.esc in ('ESC_E', 'ESC_U') then case when x.erro is null then coalesce(x.val, '') end
           when d.forma = 'S' or d.forma = 'N' then replace(d.corpo, '''''', '''')
           when d.forma = 'QI' then replace(d.corpo, '""', '"')
           else d.corpo
         end as valor
  from sb2_d1 d
  left join sb2_d9 x on x.id = d.id and x.modo = d.modo and x.k = d.k
),
-- grupo que envolve cada token (abridor do mesmo nível mais recente) e seu chamador
sb2_env as materialized (
  select x.id, x.modo, x.k, x.k_env, g.k_cham, g.sym_cham, g.dob_cham, g.qualificado, g.dob_esquema
  from (
    select s.id, s.modo, s.k,
           case when s.prof > 0 and s.sym <> '(' then
             max(case when s.sym = '(' then s.k end) over (partition by s.id, s.modo, s.prof order by s.k) end as k_env
    from sb2_s s
  ) x
  left join sb2_grp g on g.id = x.id and g.modo = x.modo and g.k_ab = x.k_env
),
-- instrução com comando de papel (CREATE/ALTER ROLE|USER|GROUP), para OPCAO_COMANDO_SENSIVEL
sb2_si as materialized (
  select s.id, s.modo, s.k, lag(s.dob) over w as ant,
         sum(case when s.sym = ';' then 1 else 0 end) over w as instr
  from sb2_s s window w as (partition by s.id, s.modo order by s.k)
),
sb2_cmdrole as (
  select distinct s.id, s.modo, s.instr
  from sb2_si s join sb2_s t on t.id = s.id and t.modo = s.modo and t.k = s.k
  where t.dob in ('role', 'user', 'group') and s.ant in ('create', 'alter')
),
-- [Q] POSIÇÃO (§2.4), por contexto lexical sobre a cadeia de símbolos (janela de 128 tokens de cada lado)
sb2_q0 as (
  select s.id, s.modo, s.k, s.pos, s.tok, s.tipo, s.sym, s.dob,
         substr(t.str, greatest(1, s.k - 128), s.k - greatest(1, s.k - 128)) as esq,
         substr(t.str, s.k + 1, 128) as dir,
         e.k_env, e.sym_cham, e.dob_cham,
         s.sym_m1 as s_ant, s.dob_m1 as d_ant, s.seg,
         (r.instr is not null) as cmd_role
  from sb2_s s
  join sb2_str t on t.id = s.id and t.modo = s.modo
  join sb2_env e on e.id = s.id and e.modo = s.modo and e.k = s.k
  join sb2_si si on si.id = s.id and si.modo = s.modo and si.k = s.k
  left join sb2_cmdrole r on r.id = s.id and r.modo = s.modo and r.instr = si.instr
  where s.sym in ('I', 'L') or (s.tipo = 'identificador' and s.sym not in ('I', 'L'))
),
sb2_pos as materialized (
  select q.id, q.modo, q.k, q.pos, q.tok,
         case
           when q.sym not in ('I', 'L') then 'OUTRA'
           when q.sym = 'I' and q.dir ~ E'^\\.' then 'QUALIFICADOR'
           when q.sym = 'I' and q.dir ~ E'^\\(' then 'FUNCAO'
           when q.sym = 'I' and (q.s_ant = 'C' or (q.d_ant = 'as' and q.dob_cham = 'cast')) then 'TIPO'
           when q.sym = 'I' and q.esq ~ '[D;]I[IK]*$' and q.dir ~ E'^(?:\\([N,]*\\))?(?:\\(\\))*A' then 'TIPO'
           when q.tipo = 'identificador' and q.esq !~ E'\\.$'
                and exists (select 1 from sb2_lexfsp l where l.tipo = 'FUNCAO_SEM_PARENTESES' and l.termo = q.dob)
             then 'FUNCAO_SEM_PARENTESES'
           when q.tipo = 'identificador' and q.dob = 'password' and q.cmd_role then 'OPCAO_COMANDO_SENSIVEL'
           when q.sym = 'I' and q.dir ~ E'^(?:\\.I)*=' and q.esq ~ E'S(?:[^;QSKce]*,)?(?:I\\.)*$' then 'ALVO_SET'
           when q.sym = 'I' and q.esq ~ '(?:D|;)$' and q.dir ~ E'^[IK]+(?:\\([N,]*\\))?(?:\\(\\))*A' then 'ALVO_DECLARACAO'
           when q.sym = 'I' and q.dir ~ E'^(?:\\.I)*A' then 'ALVO_ATRIBUICAO'
           when q.sym = 'I' and q.dir ~ '^R' and q.sym_cham = 'I' then 'PARAMETRO_NOMEADO'
           when q.sym = 'L' and q.esq ~ 'J$' then 'CHAVE_JSON'
           when q.sym = 'L' and q.dob_cham in ('jsonb_build_object', 'json_build_object') and q.sym_cham = 'I'
                and q.esq ~ '[(,]$' and q.dir ~ '^[,)]' and q.seg % 2 = 0 then 'ARG_CONSTRUTOR_CHAVE'
           -- valor à direita de SET col = (não é operando de comparação)
           when q.esq ~ E'S(?:[^;QSKce]*,)?(?:I\\.)*I=\\(*(?:I\\.)*$' then 'OUTRA'
           when (q.esq ~ E'(?:^|[KcSDe,;=ARoQi])\\(*(?:I\\.)*$'
                 and q.dir ~ E'^(?:\\.I)*(?:\\)|C[IK]+(?:\\([N,]*\\))?(?:\\(\\))*)*=')
             or (q.esq ~ E'=\\(*(?:I\\.)*$'
                 and q.dir ~ E'^(?:\\.I)*(?:\\)|C[IK]+(?:\\([N,]*\\))?(?:\\(\\))*)*(?:$|[KcS,;)=o])') then 'OPERANDO_COMPARACAO'
           when (q.esq ~ E'(?:^|[KcSDe,;=ARoQi])\\(*(?:I\\.)*$'
                 and q.dir ~ E'^(?:\\.I)*(?:\\)|C[IK]+(?:\\([N,]*\\))?(?:\\(\\))*)*o')
             or (q.esq ~ E'o\\(*(?:I\\.)*$'
                 and q.dir ~ E'^(?:\\.I)*(?:\\)|C[IK]+(?:\\([N,]*\\))?(?:\\(\\))*)*(?:$|[KcS,;)=o])') then 'OPERANDO_ORDEM'
           when q.esq ~ E'P\\(*(?:I\\.)*$' or q.dir ~ E'^(?:\\.I)*(?:\\)|C[IK]+(?:\\([N,]*\\))?(?:\\(\\))*)*P' then 'OPERANDO_CONCAT'
           when q.sym_cham = 'I' then 'ARGUMENTO_FUNCAO'
           when q.esq ~ E'\\.$' then 'MEMBRO_QUALIFICADO'
           else 'OUTRA'
         end as posicao
  from sb2_q0 q
),
-- [P] PAPEL (§2.4): último componente de cada referência (identificador não seguido de '.'), lista exata do v3
-- início de cada referência qualificada (lag com deslocamento = nº de tokens "I." antes) e cláusula UESCAPE do U&"…"
sb2_sref as materialized (
  select x.id, x.modo, x.k, x.pos, x.sym, x.sym_p1, x.tipo, x.dob,
         lag(x.pos, x.m) over w as pos_ini,
         case when lead(x.dob) over w = 'uescape' and lead(x.tipo, 2) over w = 'literal'
              then lead(x.pos, 2) over w + length(lead(x.tok, 2) over w) else x.pos + length(x.tok) end as pos_fim
  from (
    select s.*, coalesce(length(substring(substr(t.str, greatest(1, s.k - 128), s.k - greatest(1, s.k - 128))
                                          from E'(?:I\\.)*$')), 0) as m
    from sb2_s s join sb2_str t on t.id = s.id and t.modo = s.modo
  ) x
  window w as (partition by x.id, x.modo order by x.k)
),
sb2_papel0 as materialized (
  select s.id, s.modo, s.k, s.pos, r.pos_ini, r.pos_fim,
         case
           when s.tipo = 'ident_unicode' and not d.decodificavel then 'INDETERMINADO'
           else coalesce((select max(case l.tipo when 'PAPEL_CHAVE' then 'CHAVE' when 'PAPEL_VALOR' then 'VALOR'
                                                 else 'CLASSIFICADOR' end)
                            from sb2_lexpap l where l.tipo like 'PAPEL%'
                              and l.termo = case when s.tipo = 'identificador' then s.dob else d.valor end), 'DESCONHECIDO')
         end as papel,
         s.tipo
  -- token (sb2_sref) e decodificação (sb2_dec), no máximo uma linha de cada por (id, modo, k): reunidos por agrupamento
  from (
    select u.id, u.modo, u.k, bool_or(u.de_r) as de_r, max(u.pos) as pos, max(u.pos_ini) as pos_ini,
           max(u.pos_fim) as pos_fim, max(u.tipo) as tipo, max(u.dob) as dob, bool_or(u.decodificavel) as decodificavel,
           max(u.valor) as valor
    from (
      select r.id, r.modo, r.k, true as de_r, r.pos, r.pos_ini, r.pos_fim, r.tipo, r.dob, null::boolean as decodificavel,
             null::text as valor
      from sb2_sref r where r.sym = 'I' and coalesce(r.sym_p1, '') <> '.'
      union all
      select d.id, d.modo, d.k, false, null, null, null, null, null, d.decodificavel, d.valor from sb2_dec d
    ) u
    group by u.id, u.modo, u.k
  ) x
  cross join lateral (select x.id, x.modo, x.k, x.pos, x.tipo, x.dob) s
  cross join lateral (select x.pos_ini, x.pos_fim) r
  cross join lateral (select x.decodificavel, x.valor) d
  where x.de_r
),
sb2_papel as materialized (
  select p.id, p.modo, p.k, p.pos, substr(e.texto, p.pos_ini, p.pos_fim - p.pos_ini) as referencia, p.papel, p.tipo
  from sb2_papel0 p join sb_ent e on e.id = p.id
),
-- [F] DOBRA DE CONSTANTES (§2.5, §2.5.1). Avaliação de baixo para cima: a cada passo, os grupos ( ) mais profundos
-- viram um único átomo no lugar do fechamento. Átomos: T texto constante, Z NULL, N não texto, E recusado pelo PG,
-- D não decodificável, V variável, U função sem parênteses, F outra função, H concat fora de pg_catalog,
-- S subconsulta, O lista/linha, R constante não dobrável (motivo em mot), C ::, Y text/varchar, W outro tipo,
-- y tamanho/arranjo de tipo, k COLLATE, q nome da colação, w VARIADIC, P ||; demais símbolos como em sb2_s.
-- Prioridade dos motivos (o de menor ordem vence): erro_pg, variavel, subconsulta, funcao_sem_parenteses,
-- funcao_fora_da_lista, qualificado_fora, variadic, collate, cast_restrito, tipo_nao_texto, nao_decodificavel,
-- nao_expressao.
sb2_mot(rk, mot, atomo) as (values
  (1, 'erro_pg', 'E'), (2, 'variavel', 'V'), (3, 'subconsulta', 'S'), (4, 'funcao_sem_parenteses', 'U'),
  (5, 'funcao_fora_da_lista', 'F'), (6, 'qualificado_fora', 'H'), (7, 'variadic', 'R'), (8, 'collate', 'R'),
  (9, 'cast_restrito', 'R'), (10, 'tipo_nao_texto', 'R'), (11, 'nao_decodificavel', 'R'), (12, 'nao_expressao', 'O')),
-- atributos de cada grupo: chamador é tipo (tamanho/arranjo), início da expressão do grupo (chamador ou abridor)
sb2_gattr as materialized (
  select g.*,
         (g.sym_ant_cham = 'C' or (g.dob_ant_cham = 'as' and e.dob_cham = 'cast')) and g.sym_cham = 'I' as cham_tipo,
         case when g.sym_cham = 'I' and g.qualificado then g.k_cham - 2 when g.sym_cham = 'I' then g.k_cham
              else g.k_ab end as k_ini
  from sb2_grp g
  left join sb2_env e on e.id = g.id and e.modo = g.modo and e.k = g.k_cham
),
-- (nulo inteiro tipado como nullif(0, 0), sem conversão ::int)
-- cada busca por chave (id, modo, k) é feita por agrupamento ou janela sobre a união das fontes, sem junção entre
-- tabelas grandes (o planejador estima poucas linhas para o lexer da E1 e escolheria laço aninhado)
-- A: por token k — token, grupo envolvente (sb2_env), decodificação, grupo fechado em k (f), grupo cujo chamador é k
--    (c), ou o esquema/ponto de um chamador qualificado (c2 em k_cham-1, c3 em k_cham-2)
sb2_r0a as (
  select u.id, u.modo, u.k,
         bool_or(u.src = 's') as de_s, max(u.prof) as prof, max(u.sym) as sym, max(u.sym_m1) as sym_m1,
         max(u.dob_m1) as dob_m1, max(u.sym_p1) as sym_p1, max(u.dob) as dob, max(u.tipo) as tipo, max(u.tok) as tok,
         max(u.k_env) as k_env, max(u.env_dob_cham) as env_dob_cham,
         bool_or(u.d_decodificavel) as d_decodificavel, max(u.d_esc) as d_esc, max(u.d_motivo) as d_motivo,
         max(u.d_valor) as d_valor,
         max(u.g_k_ab) filter (where u.src = 'f') as f_k_ab, max(u.g_d) filter (where u.src = 'f') as f_d,
         bool_or(u.g_cham_tipo) filter (where u.src = 'f') as f_cham_tipo,
         max(u.g_sym_cham) filter (where u.src = 'f') as f_sym_cham, max(u.g_dob_cham) filter (where u.src = 'f') as f_dob_cham,
         bool_or(u.g_qualificado) filter (where u.src = 'f') as f_qualificado,
         max(u.g_dob_esquema) filter (where u.src = 'f') as f_dob_esquema,
         max(u.g_k_ab) filter (where u.src = 'c') as c_k_ab, max(u.g_d) filter (where u.src = 'c') as c_d,
         bool_or(u.g_cham_tipo) filter (where u.src = 'c') as c_cham_tipo,
         max(u.g_k_ab) filter (where u.src = 'c2') as c2_k_ab, max(u.g_d) filter (where u.src = 'c2') as c2_d,
         max(u.g_k_ab) filter (where u.src = 'c3') as c3_k_ab, max(u.g_d) filter (where u.src = 'c3') as c3_d
  from (
    select s.id, s.modo, s.k, 's' as src, s.prof, s.sym, s.sym_m1, s.dob_m1, s.sym_p1, s.dob, s.tipo, s.tok,
           nullif(0, 0) as k_env, null::text as env_dob_cham, null::boolean as d_decodificavel, null::text as d_esc,
           null::text as d_motivo, null::text as d_valor, nullif(0, 0) as g_k_ab, nullif(0, 0) as g_d,
           null::boolean as g_cham_tipo, null::text as g_sym_cham, null::text as g_dob_cham, null::boolean as g_qualificado,
           null::text as g_dob_esquema
    from sb2_s s where s.sym <> '('
    union all
    select e.id, e.modo, e.k, 'e', null, null, null, null, null, null, null, null, e.k_env, e.dob_cham,
           null, null, null, null, null, null, null, null, null, null, null
    from sb2_env e
    union all
    select d.id, d.modo, d.k, 'd', null, null, null, null, null, null, null, null, null, null,
           d.decodificavel, d.esc, d.motivo, d.valor, null, null, null, null, null, null, null
    from sb2_dec d
    union all
    select g.id, g.modo, g.k_fe, 'f', null, null, null, null, null, null, null, null, null, null, null, null, null, null,
           g.k_ab, g.d, g.cham_tipo, g.sym_cham, g.dob_cham, g.qualificado, g.dob_esquema
    from sb2_gattr g
    union all
    -- chamador que faz parte da expressão do grupo: nome de função ou palavra-chave de construção (CAST, ARRAY, EXISTS,
    -- ANY/SOME/ALL, VALUES); operador, vírgula, := ou || antes do parêntese não são chamadores
    select g.id, g.modo, g.k_cham, 'c', null, null, null, null, null, null, null, null, null, null, null, null, null, null,
           g.k_ab, g.d, g.cham_tipo, null, null, null, null
    from sb2_gattr g
    where g.k_cham is not null
      and (g.sym_cham = 'I' or g.dob_cham in ('cast', 'array', 'exists', 'any', 'some', 'all', 'values'))
    union all
    select g.id, g.modo, g.k_cham - 1, 'c2', null, null, null, null, null, null, null, null, null, null, null, null, null,
           null, g.k_ab, g.d, null, null, null, null, null
    from sb2_gattr g where g.qualificado and g.sym_cham = 'I'
    union all
    select g.id, g.modo, g.k_cham - 2, 'c3', null, null, null, null, null, null, null, null, null, null, null, null, null,
           null, g.k_ab, g.d, null, null, null, null, null
    from sb2_gattr g where g.qualificado and g.sym_cham = 'I'
  ) u
  group by u.id, u.modo, u.k
),
-- B: atributos do grupo envolvente (abridor k_env) por janela; entradas sem || nem concat/concat_ws/chr/format não têm
--    dobra a fazer (sb2_fent)
sb2_r0b as (
  select v.* from (
    select v.*,
           bool_or(v.de_s and (v.sym = 'P' or (v.sym = 'I' and v.dob in ('concat', 'concat_ws', 'chr', 'format'))))
             over (partition by v.id, v.modo) as fent,
           bool_or(v.g_cham_tipo) filter (where not v.de_s) over wg as eg_cham_tipo,
           max(v.g_sym_cham) filter (where not v.de_s) over wg as eg_sym_cham,
           max(v.g_dob_cham) filter (where not v.de_s) over wg as eg_dob_cham,
           bool_or(v.g_qualificado) filter (where not v.de_s) over wg as eg_qualificado,
           max(v.g_dob_esquema) filter (where not v.de_s) over wg as eg_dob_esquema
    from (
      select a.*, a.k_env as chave, null::boolean as g_cham_tipo, null::text as g_sym_cham, null::text as g_dob_cham,
             null::boolean as g_qualificado, null::text as g_dob_esquema
      from sb2_r0a a where a.de_s
      union all
      select a.*, g.k_ab, g.cham_tipo, g.sym_cham, g.dob_cham, g.qualificado, g.dob_esquema
      from sb2_gattr g
      cross join lateral (select g.id, g.modo, nullif(0, 0) as k, false as de_s, nullif(0, 0) as prof, null::text as sym,
                                 null::text as sym_m1, null::text as dob_m1, null::text as sym_p1, null::text as dob,
                                 null::text as tipo, null::text as tok, nullif(0, 0) as k_env, null::text as env_dob_cham,
                                 null::boolean as d_decodificavel, null::text as d_esc, null::text as d_motivo,
                                 null::text as d_valor, nullif(0, 0) as f_k_ab, nullif(0, 0) as f_d, null::boolean as f_cham_tipo,
                                 null::text as f_sym_cham, null::text as f_dob_cham, null::boolean as f_qualificado,
                                 null::text as f_dob_esquema, nullif(0, 0) as c_k_ab, nullif(0, 0) as c_d,
                                 null::boolean as c_cham_tipo, nullif(0, 0) as c2_k_ab, nullif(0, 0) as c2_d,
                                 nullif(0, 0) as c3_k_ab, nullif(0, 0) as c3_d) a
    ) v
    window wg as (partition by v.id, v.modo, v.chave)
  ) v
  where v.de_s and v.fent
),
sb2_r0 as (
  select s.id, s.modo, s.k, coalesce(e.k_env, 0) as gk, s.prof as d,
         x.eg_cham_tipo, x.eg_sym_cham, x.eg_dob_cham, x.eg_qualificado, x.eg_dob_esquema,
         f.cham_tipo as f_cham_tipo, f.sym_cham as f_sym_cham, f.dob_cham as f_dob_cham, f.qualificado as f_qualificado,
         f.dob_esquema as f_dob_esquema,
         f.k_ab as fecha, f.d as fecha_d,
         coalesce(c.k_ab, c2.k_ab, c3.k_ab) as cham, coalesce(c.d, c2.d, c3.d) as cham_d,
         coalesce(c.cham_tipo, false) as cham_tipo,
         case
           when s.sym = 'L' then case when d.decodificavel then 'T' when d.esc = 'NAO_TEXTO' then 'N'
                                      when d.motivo in ('uescape', 'codificacao_nao_utf8') then 'D' else 'E' end
           when s.sym in ('N', 'b', 'X') then 'N'
           when s.sym = 'p' then 'V'
           when s.sym = 'I' and (s.sym_m1 = 'C' or (s.dob_m1 = 'as' and e.dob_cham = 'cast'))
             then case when s.dob in ('text', 'varchar') then 'Y' else 'W' end
           when s.sym = 'I' and s.sym_m1 = 'k' then 'q'
           when s.sym = 'I' and s.tipo = 'identificador' and coalesce(s.sym_m1, '') <> '.'
                and coalesce(s.sym_p1, '') not in ('(', '.')
                and exists (select 1 from sb2_lexfsp l where l.tipo = 'FUNCAO_SEM_PARENTESES' and l.termo = s.dob) then 'U'
           when s.sym = 'I' then 'V'
           else s.sym
         end as atomo,
         case when s.sym = 'L' and d.decodificavel then d.valor when s.sym = 'N' then s.tok end as v
  from sb2_r0b x
  cross join lateral (select x.id, x.modo, x.k, x.prof, x.sym, x.sym_m1, x.dob_m1, x.sym_p1, x.dob, x.tipo, x.tok) s
  cross join lateral (select x.k_env, x.env_dob_cham as dob_cham) e
  cross join lateral (select x.d_decodificavel as decodificavel, x.d_esc as esc, x.d_motivo as motivo, x.d_valor as valor) d
  cross join lateral (select x.f_k_ab as k_ab, x.f_d as d, x.f_cham_tipo as cham_tipo, x.f_sym_cham as sym_cham,
                             x.f_dob_cham as dob_cham, x.f_qualificado as qualificado, x.f_dob_esquema as dob_esquema) f
  cross join lateral (select x.c_k_ab as k_ab, x.c_d as d, x.c_cham_tipo as cham_tipo) c
  cross join lateral (select x.c2_k_ab as k_ab, x.c2_d as d) c2
  cross join lateral (select x.c3_k_ab as k_ab, x.c3_d as d) c3
),
sb2_red as materialized (
  with recursive r(it, id, modo, k, gk, d, fecha, fecha_d, cham, cham_d, cham_tipo, atomo, v, mot, linha, anot,
                   eg_cham_tipo, eg_sym_cham, eg_dob_cham, eg_qualificado, eg_dob_esquema, f_cham_tipo, f_sym_cham, f_dob_cham, f_qualificado, f_dob_esquema) as (
    select 0, x.id, x.modo, x.k, x.gk, x.d, x.fecha, x.fecha_d, x.cham, x.cham_d, x.cham_tipo, x.atomo, x.v,
           null::text, 'estado', null::text,
           x.eg_cham_tipo, x.eg_sym_cham, x.eg_dob_cham, x.eg_qualificado, x.eg_dob_esquema, x.f_cham_tipo, x.f_sym_cham, x.f_dob_cham, x.f_qualificado, x.f_dob_esquema
    from sb2_r0 x
    union all
    select y.it + 1, y.id, y.modo, y.k, y.gk, y.d, y.fecha, y.fecha_d, y.cham, y.cham_d, y.cham_tipo,
           case when lo.linha = 'estado' and y.fecha_d = y.dmax then y.g_atomo else y.atomo end,
           case when lo.linha = 'estado' and y.fecha_d = y.dmax then y.g_v else y.v end,
           case when lo.linha = 'estado' and y.fecha_d = y.dmax then y.g_mot else y.mot end,
           lo.linha,
           case when lo.linha = 'estado' and y.fecha_d = y.dmax then y.g_anot end,
           y.eg_cham_tipo, y.eg_sym_cham, y.eg_dob_cham, y.eg_qualificado, y.eg_dob_esquema, y.f_cham_tipo, y.f_sym_cham, y.f_dob_cham, y.f_qualificado, y.f_dob_esquema
    from (
      -- L5: resultado do grupo (usado só na linha do fechamento)
      select z.*,
             case
               when z.ga_cham_tipo then 'y'
               when z.e_concat and z.ga_qualificado and z.ga_dob_esquema is distinct from 'pg_catalog' then 'H'
               when z.e_concat then
                 case when z.g_nargs = 0 or (z.ga_dob_cham = 'concat_ws' and z.g_nargs = 1) then 'E'
                      when z.g_rk is not null then (select m.atomo from sb2_mot m where m.rk = z.g_rk)
                      when z.ga_dob_cham = 'concat_ws' and z.g_sep_nulo then 'Z'
                      else 'T' end
               when z.e_chr then
                 case when z.g_cs = 'N' and z.g_cp_ok then 'T' when z.g_cs = 'N' then 'E'
                      when z.g_rk = 2 then 'V' else 'F' end
               when z.ga_sym_cham = 'I' then 'F'
               when z.g_cs ~ '^Q' then 'S'
               when z.ga_dob_cham in ('in', 'values', 'array', 'exists', 'any', 'some', 'all') or z.g_cs ~ ','
                    or z.g_cs = '' then 'O'
               when z.g_rk is not null then (select m.atomo from sb2_mot m where m.rk = z.g_rk)
               when z.g_tem_z then 'Z'
               else 'T'
             end as g_atomo,
             case
               when z.ga_cham_tipo then null
               when z.e_concat and z.ga_qualificado and z.ga_dob_esquema is distinct from 'pg_catalog' then null
               when z.e_concat and z.ga_dob_cham = 'concat' and z.g_nargs > 0 and z.g_rk is null
                 then coalesce(z.g_concat, '')
               when z.e_concat and z.ga_dob_cham = 'concat_ws' and z.g_nargs > 1 and z.g_rk is null and not z.g_sep_nulo
                 then coalesce(z.g_concat_ws, '')
               when z.e_chr then case when z.g_cs = 'N' and z.g_cp_ok then chr(z.g_cp) end
               when z.ga_sym_cham = 'I' or z.g_cs ~ '^Q' or z.g_cs ~ ',' or z.g_cs = '' then null
               when z.ga_dob_cham in ('in', 'values', 'array', 'exists', 'any', 'some', 'all') then null
               when z.g_rk is null and not z.g_tem_z then coalesce(z.g_val, '')
             end as g_v,
             case
               when z.ga_cham_tipo then 'cast_restrito'
               when z.e_concat and z.ga_qualificado and z.ga_dob_esquema is distinct from 'pg_catalog' then 'qualificado_fora'
               when z.e_concat then
                 case when z.g_nargs = 0 or (z.ga_dob_cham = 'concat_ws' and z.g_nargs = 1) then 'erro_pg'
                      when z.g_rk is not null then (select m.mot from sb2_mot m where m.rk = z.g_rk)
                      when z.ga_dob_cham = 'concat_ws' and z.g_sep_nulo then 'resultado_nulo' end
               when z.e_chr then
                 case when z.g_cs = 'N' and z.g_cp_ok then null when z.g_cs = 'N' then 'erro_pg'
                      when z.g_rk = 2 then 'variavel' else 'funcao_fora_da_lista' end
               when z.ga_sym_cham = 'I' then 'funcao_fora_da_lista'
               when z.g_cs ~ '^Q' then 'subconsulta'
               when z.ga_dob_cham in ('in', 'values', 'array', 'exists', 'any', 'some', 'all') or z.g_cs ~ ','
                    or z.g_cs = '' then 'nao_expressao'
               when z.g_rk is not null then (select m.mot from sb2_mot m where m.rk = z.g_rk)
               when z.g_tem_z then 'resultado_nulo'
             end as g_mot,
             case when z.ga_sym_cham = 'I' and z.ga_dob_cham in ('concat', 'concat_ws', 'format') then z.ga_dob_cham end as g_anot
      from (
        -- L4: agregados do grupo
        select w.*,
               coalesce(string_agg(w.atomo, '') filter (where w.conteudo) over wg, '') as g_cs,
               count(*) filter (where w.conteudo and w.primeiro) over wg0 as g_nargs,
               min(w.a_rk) filter (where w.conteudo and w.primeiro) over wg0 as g_rk,
               coalesce(bool_or(w.a_nulo) filter (where w.conteudo and w.primeiro) over wg0, false) as g_tem_z,
               coalesce(bool_or(w.argn = 0 and w.a_nulo) filter (where w.conteudo and w.primeiro) over wg0, false) as g_sep_nulo,
               string_agg(w.v, '') filter (where w.conteudo and w.atomo = 'T') over wg as g_val,
               string_agg(w.a_val, '') filter (where w.conteudo and w.primeiro and not w.a_nulo) over wg as g_concat,
               string_agg(w.a_val, w.sep) filter (where w.conteudo and w.primeiro and not w.a_nulo and w.argn > 0) over wg as g_concat_ws,
               case when max(case when w.conteudo and w.atomo = 'N' then w.v end) over wg0 ~ '^[0-9]{1,7}$'
                    then (max(case when w.conteudo and w.atomo = 'N' then w.v end) over wg0)::int end as g_cp,
               coalesce(ga.cham_tipo, false) as ga_cham_tipo, ga.sym_cham as ga_sym_cham, ga.dob_cham as ga_dob_cham,
               coalesce(ga.qualificado, false) as ga_qualificado, ga.dob_esquema as ga_dob_esquema,
               coalesce(ga.sym_cham = 'I' and ga.dob_cham in ('concat', 'concat_ws'), false) as e_concat,
               coalesce(ga.sym_cham = 'I' and ga.dob_cham = 'chr' and not ga.qualificado, false) as e_chr
        from (
          -- L3: resultado de cada argumento; separador do concat_ws
          select v3.*,
                 max(case when v3.argn = 0 and v3.primeiro then v3.a_val end) over (partition by v3.id, v3.modo, v3.g) as sep
          from (
            select u2.*,
                   u2.a_cs ~ '^[TZ](?:[Ca]Y)*(?:P[TZ](?:[Ca]Y)*)*$' as a_ok,
                   case when u2.a_cs ~ '^[TZ](?:[Ca]Y)*(?:P[TZ](?:[Ca]Y)*)*$' then null else coalesce(u2.a_rk0, 12) end as a_rk,
                   u2.a_cs ~ '^[TZ](?:[Ca]Y)*(?:P[TZ](?:[Ca]Y)*)*$' and u2.a_nulo0 as a_nulo,
                   u2.a_val0 as a_val
            from (
              -- L2: por argumento (separado por vírgula do próprio nível)
              select u.*,
                     coalesce(string_agg(u.atomo, '') filter (where u.atomo <> ',') over wa, '') as a_cs,
                     coalesce(string_agg(u.v, '') filter (where u.atomo = 'T') over wa, '') as a_val0,
                     coalesce(bool_or(u.atomo = 'Z') over wa, false) as a_nulo0,
                     min(u.rk) over wa as a_rk0,
                     coalesce(u.k = min(u.k) filter (where u.atomo <> ',') over (partition by u.id, u.modo, u.g, u.argn), false) as primeiro
              from (
                -- L1: linha de conteúdo do grupo mais profundo; grupo; nº do argumento; ordem do motivo
                select t.*,
                       t.d = t.dmax and t.dmax > 0 as conteudo,
                       case when t.d = t.dmax and t.dmax > 0 then t.gk when t.fecha_d = t.dmax then t.fecha end as g,
                       -- atributos do grupo g (sb2_gattr do abridor g), pela mesma escolha de g: envolvente ou fechado
                       case when t.d = t.dmax and t.dmax > 0 then t.eg_cham_tipo when t.fecha_d = t.dmax then t.f_cham_tipo end as ga0_cham_tipo,
                       case when t.d = t.dmax and t.dmax > 0 then t.eg_sym_cham when t.fecha_d = t.dmax then t.f_sym_cham end as ga0_sym_cham,
                       case when t.d = t.dmax and t.dmax > 0 then t.eg_dob_cham when t.fecha_d = t.dmax then t.f_dob_cham end as ga0_dob_cham,
                       case when t.d = t.dmax and t.dmax > 0 then t.eg_qualificado when t.fecha_d = t.dmax then t.f_qualificado end as ga0_qualificado,
                       case when t.d = t.dmax and t.dmax > 0 then t.eg_dob_esquema when t.fecha_d = t.dmax then t.f_dob_esquema end as ga0_dob_esquema,
                       case when t.d = t.dmax and t.dmax > 0
                            then sum(case when t.atomo = ',' then 1 else 0 end) over (partition by t.id, t.modo, t.gk, t.d order by t.k)
                       end as argn,
                       case when t.atomo in ('T', 'Z', 'C', 'Y', 'P', 'a', ',') then null
                            when t.atomo = 'E' then 1 when t.atomo = 'V' then 2 when t.atomo = 'S' then 3
                            when t.atomo = 'U' then 4 when t.atomo = 'F' then 5 when t.atomo = 'H' then 6
                            when t.atomo = 'w' then 7 when t.atomo in ('k', 'q') then 8 when t.atomo in ('W', 'y') then 9
                            when t.atomo = 'N' then 10 when t.atomo = 'D' then 11
                            when t.atomo = 'R' then (select m.rk from sb2_mot m where m.mot = t.mot)
                            else 12 end as rk
                from (select r.*, max(r.d) over (partition by r.id, r.modo) as dmax from r where r.linha = 'estado') t
              ) u
              window wa as (partition by u.id, u.modo, u.g, u.argn order by u.k rows between unbounded preceding and unbounded following)
            ) u2
          ) v3
        ) w
        cross join lateral (select w.ga0_cham_tipo as cham_tipo, w.ga0_sym_cham as sym_cham, w.ga0_dob_cham as dob_cham,
                                   w.ga0_qualificado as qualificado, w.ga0_dob_esquema as dob_esquema) ga
        window wg as (partition by w.id, w.modo, w.g order by w.k rows between unbounded preceding and unbounded following),
               wg0 as (partition by w.id, w.modo, w.g)
      ) z0
      cross join lateral (select z0.*,
                                 z0.g_cp is not null and (z0.g_cp between 1 and 127
                                   or ((select c.enc from sb2_cfg c) = 'UTF8' and z0.g_cp between 128 and 1114111
                                       and z0.g_cp not between 55296 and 57343)) as g_cp_ok) z
    ) y
    cross join (values ('estado'), ('nivel')) lo(linha)
    where y.dmax > 0
      and ((lo.linha = 'estado' and not y.conteudo and not (coalesce(y.cham_d = y.dmax, false) and not y.cham_tipo))
           or (lo.linha = 'nivel' and y.conteudo))
  )
  select * from r
),
-- linhas de cada nível já reduzido: conteúdo dos grupos (no passo em que foram reduzidos) e o nível superior final
sb2_niv as materialized (
  select r.id, r.modo, r.gk as g, r.k, r.atomo, r.v, r.mot, r.fecha
  from sb2_red r where r.linha = 'nivel'
  union all
  select r.id, r.modo, 0, r.k, r.atomo, r.v, r.mot, r.fecha
  from (select x.*, max(x.it) over (partition by x.id, x.modo) as itmax from sb2_red x) r
  where r.linha = 'estado' and r.d = 0 and r.it = r.itmax
),
-- cadeias ||: operandos (cabeça + casts/COLLATE) ligados por P no mesmo nível
sb2_c0 as (
  select n.*,
         n.atomo in ('T', 'Z', 'N', 'E', 'D', 'V', 'U', 'F', 'H', 'S', 'O', 'R') as cabeca,
         n.atomo in ('C', 'Y', 'W', 'y', 'k', 'q') as cauda,
         lag(n.atomo) over (partition by n.id, n.modo, n.g order by n.k) as ant
  from sb2_niv n
),
sb2_c1 as (
  select c.*,
         sum(case when not (c.cabeca or c.cauda or c.atomo = 'P') then 1
                  when c.cabeca and coalesce(c.ant, '') <> 'P' then 1 else 0 end)
           over (partition by c.id, c.modo, c.g order by c.k) as cid
  from sb2_c0 c
),
sb2_c2 as (
  select c.*,
         sum(case when c.cabeca then 1 else 0 end) over (partition by c.id, c.modo, c.g, c.cid order by c.k) as opn,
         bool_or(c.atomo = 'P') over (partition by c.id, c.modo, c.g, c.cid) as tem_p
  from sb2_c1 c
),
-- operando: cabeça, valor, restrição por cast/COLLATE
sb2_op as (
  select c.id, c.modo, c.g, c.cid, c.opn,
         min(c.k) as k0, max(c.k) as k1,
         max(c.atomo) filter (where c.cabeca) as cab, max(c.v) filter (where c.cabeca) as v,
         max(c.mot) filter (where c.cabeca) as mot, max(c.fecha) filter (where c.cabeca) as fecha,
         bool_or(c.atomo in ('W', 'y', 'k', 'q')) as restrito,
         min(case when c.atomo in ('W', 'y') then 9 when c.atomo in ('k', 'q') then 8 end) as rk_cauda
  from sb2_c2 c where c.tem_p and c.atomo <> 'P' and c.opn > 0
  group by c.id, c.modo, c.g, c.cid, c.opn
),
sb2_op2 as (
  select o.*,
         case when o.cab = 'T' and not o.restrito then 'T' when o.cab = 'Z' and not o.restrito then 'Z' end as const,
         least(case o.cab when 'E' then 1 when 'V' then 2 when 'S' then 3 when 'U' then 4 when 'F' then 5
                          when 'H' then 6 when 'N' then 10 when 'D' then 11 when 'O' then 12
                          when 'R' then (select m.rk from sb2_mot m where m.mot = o.mot) end, o.rk_cauda) as rk,
         o.cab in ('V', 'S', 'U', 'F', 'H') as dinamico,
         case when o.fecha is not null then a.k_ini else o.k0 end as k_ini
  from sb2_op o
  left join sb2_gattr a on a.id = o.id and a.modo = o.modo and a.k_ab = o.fecha
),
-- cadeia: valor dobrado, motivo, se é segmento dinâmico, extensão em tokens
sb2_cad as materialized (
  select o.id, o.modo, o.g, o.cid, min(o.k_ini) as k_ini, max(o.k1) as k_fim, count(*) as nop,
         bool_and(o.const is not null) as todos_const, bool_or(o.const = 'Z') as tem_nulo,
         string_agg(o.v, '' order by o.opn) filter (where o.const = 'T') as valor,
         (select m.mot from sb2_mot m where m.rk = min(o.rk)) as mot, bool_or(o.dinamico) as dinamico
  from sb2_op2 o
  group by o.id, o.modo, o.g, o.cid
),
-- cadeia é segmento dinâmico se tem operando não constante (E2) ou se a E1 a marca como dinâmica (sb_dinamico: o
-- G6 da E1 trata '(' e ')' junto a || como dinâmicos, G01/G02); a anotação [G] segue a E1 para não perder segmento
sb2_cadseg as materialized (
  select c.*, p.e1din, c.nop >= 2 and (c.dinamico or p.e1din) as segmento
  from sb2_cad c
  join (select c.id, c.modo, c.g, c.cid, bool_or(d.n is not null) as e1din
          from sb2_c2 c
          join sb2_s s on s.id = c.id and s.modo = c.modo and s.k = c.k
          left join sb_dinamico d on d.id = s.id and d.modo = s.modo and d.n = s.n
         where c.atomo = 'P'
         group by c.id, c.modo, c.g, c.cid) p
    on p.id = c.id and p.modo = c.modo and p.g = c.g and p.cid = c.cid
),
-- corridas de operandos constantes consecutivos (FRAG examina a dobra de cada corrida)
sb2_corr_cad as (
  select x.id, x.modo, 'c' || x.g || ':' || x.cid as seg, x.corr, string_agg(x.v, '' order by x.opn) as valor
  from (
    select o.*, sum(case when o.const = 'T' then 0 else 1 end) over (partition by o.id, o.modo, o.g, o.cid order by o.opn) as corr
    from sb2_op2 o
  ) x
  join sb2_cadseg c on c.id = x.id and c.modo = x.modo and c.g = x.g and c.cid = x.cid
  where x.const = 'T' and c.segmento
  group by x.id, x.modo, x.g, x.cid, x.corr
),
-- chamadas concat/concat_ws: resultado (linha do fechamento) e argumentos (conteúdo do grupo)
sb2_cc as materialized (
  select r.id, r.modo, r.fecha as g, r.anot as funcao, r.atomo, r.v, r.mot, a.k_ini, a.k_fe as k_fim,
         r.atomo in ('V', 'S', 'U', 'F') and r.anot in ('concat', 'concat_ws') as dinamico
  from sb2_red r
  join sb2_gattr a on a.id = r.id and a.modo = r.modo and a.k_ab = r.fecha
  where r.anot is not null
),
sb2_ccarg as (
  select n.id, n.modo, n.g, n.argn,
         string_agg(n.atomo, '' order by n.k) as cs, string_agg(n.v, '' order by n.k) filter (where n.atomo = 'T') as v
  from (
    select n.*, sum(case when n.atomo = ',' then 1 else 0 end) over (partition by n.id, n.modo, n.g order by n.k) as argn
    from sb2_niv n
    join (select distinct c.id, c.modo, c.g from sb2_cc c where c.dinamico) c on c.id = n.id and c.modo = n.modo and c.g = n.g
  ) n
  where n.atomo <> ','
  group by n.id, n.modo, n.g, n.argn
),
sb2_corr_cc as (
  select y.id, y.modo, 'f' || y.g as seg, y.corr,
         string_agg(y.v, case when c.funcao = 'concat_ws' then coalesce(s0.v, '') else '' end order by y.argn) as valor
  from (
    select a.*, a.cs ~ '^T(?:[Ca]Y)*$' as const,
           sum(case when a.cs ~ '^T(?:[Ca]Y)*$' then 0 else 1 end) over (partition by a.id, a.modo, a.g order by a.argn) as corr
    from sb2_ccarg a
  ) y
  join sb2_cc c on c.id = y.id and c.modo = y.modo and c.g = y.g
  left join sb2_ccarg s0 on s0.id = y.id and s0.modo = y.modo and s0.g = y.g and s0.argn = 0 and s0.cs ~ '^T(?:[Ca]Y)*$'
  where y.const and not (c.funcao = 'concat_ws' and y.argn = 0)
  group by y.id, y.modo, y.g, y.corr, c.funcao, s0.v
),
-- valores dobrados que entram na classificação de nomes (FRAG)
sb2_nomes_extra as (
  select c.id, c.modo, 'r:' || c.seg || ':' || c.corr as ref, 'lit' as tipo_nome, c.valor as txt from sb2_corr_cad c
  union all
  select c.id, c.modo, 'r:' || c.seg || ':' || c.corr, 'lit', c.valor from sb2_corr_cc c
),
-- [N] NOMES (5.3 do v3; §2.3, §2.3.1). Fontes: identificadores (sem aspas: texto original, para o camelCase; entre
-- aspas e U&"…": valor decodificado), literais (valor decodificado) e valores dobrados/alvos de associação (abaixo).
-- ref identifica a fonte; tipo_nome 'ident' ou 'lit'; indet = não decodificável (→ INDETERMINADO).
sb2_n0 as (
  select d.id, d.modo, 'k' || d.k as ref,
         case when d.tipo like 'literal%' then 'lit' else 'ident' end as tipo_nome,
         case when d.tipo = 'identificador' then d.tok else d.valor end as txt,
         not coalesce(d.decodificavel, true) as indet
  from sb2_dec d
  where d.esc <> 'NAO_TEXTO'
  union all
  select x.id, x.modo, x.ref, x.tipo_nome, x.txt, x.txt is null from sb2_nomes_extra x
),
-- caracteres não ASCII: esqueleto NFD sem marcas combinantes após letra ASCII, só com servidor UTF8 (D-E2-3)
sb2_n1 as (
  select n.*,
         n.txt ~ E'[^\\x01-\\x7F]' as nao_ascii,
         case when n.txt ~ E'[^\\x01-\\x7F]' and (select c.enc from sb2_cfg c) = 'UTF8'
              then regexp_replace(normalize(n.txt, NFD), E'([A-Za-z])[\\u0300-\\u036F]+', E'\\1', 'g') end as esq
  -- a classe depende só de (tipo_nome, txt): classifica cada nome distinto uma vez (desempenho; mesmo resultado)
  from (select distinct d.tipo_nome, d.txt from sb2_n0 d where not d.indet) n
),
sb2_n2 as (
  select n.tipo_nome, n.txt, n.nao_ascii, n.esq,
         case when not n.nao_ascii then n.txt when n.esq !~ E'[^\\x01-\\x7F]' then n.esq end as nm
  from sb2_n1 n
),
-- componentes: OAuth é uma palavra; camelCase; em literal também letra↔dígito; separadores _ - . espaço (literal:
-- qualquer não alfanumérico); dobra ASCII; descarta o 1º componente v, p ou vazio (se houver outro)
sb2_n3 as (
  select n.tipo_nome, n.txt, c.c, c.o
  from sb2_n2 n
  -- unnest(regexp_split_to_array(..)) = regexp_split_to_table(..) na ordem; estimativa de 100 linhas em vez de 1.000
  -- (mantém o custo estimado da consulta abaixo do limiar de JIT)
  cross join lateral unnest(regexp_split_to_array(
    regexp_replace(regexp_replace(
      case when n.tipo_nome = 'lit'
           then regexp_replace(regexp_replace(regexp_replace(n.nm, 'OAuth', 'Oauth', 'g'),
                                              '([A-Za-z])([0-9])', E'\\1_\\2', 'g'), '([0-9])([A-Za-z])', E'\\1_\\2', 'g')
           else regexp_replace(n.nm, 'OAuth', 'Oauth', 'g') end,
      '([a-z0-9])([A-Z])', E'\\1_\\2', 'g'), '([A-Z])([A-Z][a-z])', E'\\1_\\2', 'g'),
    case when n.tipo_nome = 'lit' then '[^A-Za-z0-9]+' else '[-_. ]+' end)) with ordinality as c(c, o)
  where n.nm is not null
),
sb2_n4 as (
  select x.tipo_nome, x.txt, x.c, row_number() over (partition by x.tipo_nome, x.txt order by x.o) as i
  from (
    select c.tipo_nome, c.txt, translate(c.c, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') as c, c.o,
           count(*) over (partition by c.tipo_nome, c.txt) as tot,
           first_value(translate(c.c, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz'))
             over (partition by c.tipo_nome, c.txt order by c.o) as c1
    from sb2_n3 c
  ) x
  where x.c <> '' and not (x.o = 1 and x.tot > 1 and x.c in ('v', 'p'))
),
-- tipos de cada componente (léxico) e sufixo colado mais longo
-- léxico agregado por termo (uma linha por termo; junção por igualdade em vez de varredura por componente)
sb2_lexa as materialized (
  select l.termo, bool_or(l.tipo = 'NUCLEO_FORTE') as nf, bool_or(l.tipo = 'NUCLEO_KEY') as ky,
           bool_or(l.tipo = 'NUCLEO_CODE') as cd, bool_or(l.tipo = 'NUCLEO_COMPOSTO') as cp,
           bool_or(l.tipo = 'NUCLEO_AUTHORIZATION') as az, bool_or(l.tipo = 'NUCLEO_AMBIGUO') as na,
           bool_or(l.tipo = 'QUALIFICADOR_FORTE') as qf, bool_or(l.tipo = 'QUALIFICADOR_CODE') as qc,
           bool_or(l.tipo = 'QUALIFICADOR_NEGOCIO_KEY') as qk, bool_or(l.tipo = 'QUALIFICADOR_NEGOCIO_TOKEN') as qt,
           bool_or(l.tipo = 'QUALIFICADOR_LISTA') as ql, bool_or(l.tipo = 'QUALIFICADOR_AUTHORIZATION') as qa,
           bool_or(l.tipo = 'DERIVADO') as dv, bool_or(l.tipo = 'VALOR') as vl, bool_or(l.tipo = 'PARCIAL') as pa,
           bool_or(l.tipo = 'METADADO') as me, bool_or(l.tipo = 'ESTADO') as es,
           bool_or(l.tipo = 'PALAVRA_COMUM') as co, bool_or(l.tipo = 'MODIFICADOR_SENSIVEL') as mo,
           -- "algum tipo" do passo 7 = as linhas da tabela de tipos da 5.3 (QUALIFICADOR_AUTHORIZATION só vale como
           -- qualificador de authorization e não é linha da tabela)
           bool_or(l.tipo not in ('PAPEL_CHAVE', 'PAPEL_VALOR', 'PAPEL_CLASSIFICADOR', 'FUNCAO_SEM_PARENTESES',
                                  'PREFIXO_VARIAVEL', 'COLADO_LONGO', 'COLADO_CURTO', 'EXCECAO_AMBIGUO',
                                  'QUALIFICADOR_AUTHORIZATION')) as algum
  from sb2_lex l group by l.termo
),
-- termos colados (COLADO_LONGO/COLADO_CURTO), separados para a busca de sufixo por componente
sb2_lexcol as materialized (
  select l.termo, l.tipo from sb2_lex l where l.tipo in ('COLADO_LONGO', 'COLADO_CURTO')
),
sb2_n5 as (
  select c.*,
         coalesce(t.nf, false) as nf, coalesce(t.ky, false) as ky, coalesce(t.cd, false) as cd,
         coalesce(t.cp, false) as cp, coalesce(t.az, false) as az, coalesce(t.na, false) as na,
         coalesce(t.qf, false) as qf, coalesce(t.qc, false) as qc, coalesce(t.qk, false) as qk,
         coalesce(t.qt, false) as qt, coalesce(t.ql, false) as ql, coalesce(t.qa, false) as qa,
         coalesce(t.dv, false) as dv, coalesce(t.vl, false) as vl, coalesce(t.pa, false) as pa,
         coalesce(t.me, false) as me, coalesce(t.es, false) as es, coalesce(t.co, false) as co,
         coalesce(t.mo, false) as mo, coalesce(t.algum, false) as algum,
         g.termo as col_termo, g.tipo as col_tipo, g.prefixo as col_prefixo
  from sb2_n4 c
  left join sb2_lexa t on t.termo = c.c
  left join lateral (
    select l.termo, l.tipo, left(c.c, length(c.c) - length(l.termo)) as prefixo
    from sb2_lexcol l
    where length(c.c) > length(l.termo)
      and right(c.c, length(l.termo)) = l.termo
    order by l.tipo = 'COLADO_LONGO' desc, length(l.termo) desc
    limit 1
  ) g on true
),
-- núcleo de cada componente: FORTE, AMBIGUO, ANULADO (núcleo anulado por qualificador) ou nulo; termo = rótulo
sb2_n6 as (
  select x.*,
         case
           when x.nf and x.c in ('token', 'tokens') and x.p_qt then 'ANULADO'
           when x.nf then 'FORTE'
           when x.ky and x.qf_antes then 'FORTE'
           when x.ky and x.p_qk then 'ANULADO'
           when x.ky and x.c = 'keys' and x.i = x.tot and x.p_ql then 'ANULADO'
           when x.ky then 'AMBIGUO'
           when x.cd and x.p_qc then 'FORTE'
           when x.cp and x.tot > 1 then 'FORTE'
           when x.cp then 'AMBIGUO'
           when x.az and (x.tot = 1 or x.p_qa or x.i < x.tot) then 'FORTE'
           when x.az then 'ANULADO'
           when x.na then 'AMBIGUO'
           -- colado (componente fora do léxico e fora de PALAVRA_COMUM, terminado num termo sensível)
           when x.algum or x.co or x.col_termo is null then null
           when x.col_termo in ('token', 'tokens') and x.pre_qt then 'ANULADO'
           when x.col_termo in ('key', 'keys') and x.pre_qf then 'FORTE'
           when x.col_termo in ('key', 'keys') and x.pre_qk then 'ANULADO'
           when x.col_termo in ('key', 'keys', 'session', 'cookie') then 'AMBIGUO'
           else 'FORTE'
         end as nucleo,
         case when x.nf or x.ky or x.cd or x.cp or x.az or x.na then x.c
              when not (x.algum or x.co) then x.col_termo end as termo
  from (
    select c.*,
           count(*) over w0 as tot,
           coalesce(lag(c.qt) over w, false) as p_qt, coalesce(lag(c.qk) over w, false) as p_qk,
           coalesce(lag(c.ql) over w, false) as p_ql, coalesce(lag(c.qc) over w, false) as p_qc,
           coalesce(lag(c.qa) over w, false) as p_qa,
           coalesce(bool_or(c.qf) over (w rows between unbounded preceding and 1 preceding), false) as qf_antes,
           coalesce(pr.qf, false) as pre_qf,
           coalesce(pr.qk, false) as pre_qk,
           coalesce(pr.qt, false) as pre_qt
    from sb2_n5 c
    left join sb2_lexa pr on pr.termo = c.col_prefixo
    window w0 as (partition by c.tipo_nome, c.txt), w as (partition by c.tipo_nome, c.txt order by c.i)
  ) x
),
-- precedência 5.3 (leitura fixada no CONGELAMENTO-E2.md §4), por nome: j = último núcleo FORTE/AMBIGUO
-- por nome: total de componentes, j = último núcleo FORTE/AMBIGUO e agregados; os valores por nome entram nas linhas
-- dos componentes por janela (sem junção da tabela com ela mesma)
sb2_n7 as (
  select x.*, lead(x.c) over (partition by x.tipo_nome, x.txt order by x.i) as prox,
         max(x.i) filter (where x.nucleo in ('FORTE', 'AMBIGUO')) over (partition by x.tipo_nome, x.txt) as j
  from sb2_n6 x
),
sb2_n8 as (
  select c.tipo_nome, c.txt, max(c.tot) as tot, max(c.j) as j,
         bool_or(c.nucleo is not null or c.mo) as sensivel_algum,
         string_agg(c.c, '_' order by c.i) as junto,
         max(c.nucleo) filter (where c.i = c.j) as nucleo_j, max(c.termo) filter (where c.i = c.j) as termo_j,
         -- últimas unidades de 1, 2 e 3 componentes (só as que começam depois do núcleo)
         max(c.c) filter (where c.i = c.tot and c.tot > c.j) as u1,
         string_agg(c.c, '_' order by c.i) filter (where c.i >= c.tot - 1 and c.tot - 1 > c.j) as u2,
         string_agg(c.c, '_' order by c.i) filter (where c.i >= c.tot - 2 and c.tot - 2 > c.j) as u3,
         coalesce(bool_or((c.i > c.j and (c.dv or c.vl)) or (c.i < c.j and c.dv)), false) as p4,
         coalesce(bool_or(c.i > c.j and (c.pa or (c.c = 'last' and c.prox = 'four'))), false) as p5,
         coalesce(bool_or(c.i > c.j and not (c.algum or c.co or c.nucleo is not null)), false) as p7
  from sb2_n7 c
  group by c.tipo_nome, c.txt
),
sb2_n9 as (
  select c.*,
         c.j is not null and exists (select 1 from sb2_lex l where l.tipo in ('METADADO', 'ESTADO')
                                       and l.termo in (c.u1, c.u2, c.u3)) as p3,
         exists (select 1 from sb2_lex l where l.tipo = 'PALAVRA_COMUM' and l.termo = c.junto) as comum,
         exists (select 1 from sb2_lex l where l.tipo = 'EXCECAO_AMBIGUO' and l.termo = c.junto) as excecao
  from sb2_n8 c
),
sb2_nome as materialized (
  select n.id, n.modo, n.ref, n.tipo_nome,
         case
           when n.indet then 'INDETERMINADO'
           when p.nm is null then 'AMBIGUO'
           when c.junto is null then 'NENHUM'
           when c.comum then 'NENHUM'
           when c.excecao then 'AMBIGUO'
           when c.j is null then case when c.sensivel_algum then 'FRACO' else 'NENHUM' end
           when c.p3 then 'FRACO'
           when c.p4 then 'FORTE'
           when c.p5 then 'AMBIGUO'
           when c.j = c.tot then c.nucleo_j
           when c.p7 then 'AMBIGUO'
           else 'FRACO'
         end as classe,
         case
           when n.indet then 'indeterminado'
           when p.nm is null then 'nao_ascii'
           when c.junto is null then null
           when c.excecao then c.junto
           else c.termo_j
         end as termo,
         case
           when n.indet then 'nao_decodificavel'
           when p.nm is null then 'caractere_nao_ascii'
           when c.junto is null then 'sem_componente'
           when c.comum then 'passo1'
           when c.excecao then 'passo2'
           when c.j is null then case when c.sensivel_algum then 'passo8' else 'passo9' end
           when c.p3 then 'passo3' when c.p4 then 'passo4' when c.p5 then 'passo5'
           when c.j = c.tot then 'passo6' when c.p7 then 'passo7' else 'passo8'
         end as passo,
         c.junto as componentes, p.esq as esqueleto
  -- n0 tem no máximo uma linha por (id, modo, ref); n2 e n9, uma por (tipo_nome, txt). Os valores por nome entram
  -- nas linhas de n0 por janela sobre a união (sem junção: o planejador escolhia laço aninhado nas entradas grandes)
  from (
    select u.id, u.modo, u.ref, u.tipo_nome, u.indet, u.de_n0,
           max(u.nm) over k as nm, max(u.esq) over k as esq, max(u.junto) over k as junto,
           bool_or(u.comum) over k as comum, bool_or(u.excecao) over k as excecao, max(u.j) over k as j,
           max(u.tot) over k as tot, bool_or(u.sensivel_algum) over k as sensivel_algum, bool_or(u.p3) over k as p3,
           bool_or(u.p4) over k as p4, bool_or(u.p5) over k as p5, bool_or(u.p7) over k as p7,
           max(u.nucleo_j) over k as nucleo_j, max(u.termo_j) over k as termo_j
    from (
      select n.id, n.modo, n.ref, n.tipo_nome, n.txt, n.indet, true as de_n0, null::text as nm, null::text as esq,
             null::text as junto, null::boolean as comum, null::boolean as excecao, nullif(0, 0) as j, nullif(0, 0) as tot,
             null::boolean as sensivel_algum, null::boolean as p3, null::boolean as p4, null::boolean as p5,
             null::boolean as p7, null::text as nucleo_j, null::text as termo_j
      from sb2_n0 n where not n.indet
      union all
      select null, null, null, p.tipo_nome, p.txt, false, false, p.nm, p.esq, null, null, null, null, null, null, null,
             null, null, null, null, null
      from sb2_n2 p
      union all
      select null, null, null, c.tipo_nome, c.txt, false, false, null, null, c.junto, c.comum, c.excecao, c.j, c.tot,
             c.sensivel_algum, c.p3, c.p4, c.p5, c.p7, c.nucleo_j, c.termo_j
      from sb2_n9 c
    ) u
    window k as (partition by u.tipo_nome, u.txt)
    union all
    -- não decodificáveis: sem classificação por nome
    select n.id, n.modo, n.ref, n.tipo_nome, true, true, null, null, null, null, null, null, null, null, null, null,
           null, null, null, null
    from sb2_n0 n where n.indet
  ) n
  cross join lateral (select n.nm, n.esq) p
  cross join lateral (select n.junto, n.comum, n.excecao, n.j, n.tot, n.sensivel_algum, n.p3, n.p4, n.p5, n.p7,
                             n.nucleo_j, n.termo_j) c
  where n.de_n0
),
-- [F] anotação da dobra: cadeias || (2+ operandos) e chamadas concat/concat_ws/format
sb2_dobra as materialized (
  select c.id, c.modo, c.k_ini, c.k_fim, 'cadeia' as origem,
         c.todos_const and not c.tem_nulo as dobra,
         case when c.todos_const and not c.tem_nulo then coalesce(c.valor, '') end as valor,
         case when c.todos_const and c.tem_nulo then 'resultado_nulo'
              when not c.todos_const then coalesce(c.mot, 'nao_expressao') end as motivo
  from sb2_cadseg c where c.nop >= 2
  union all
  select c.id, c.modo, c.k_ini, c.k_fim, c.funcao, c.atomo = 'T',
         case when c.atomo = 'T' then coalesce(c.v, '') end,
         case when c.atomo = 'T' then null when c.atomo = 'Z' then 'resultado_nulo' else coalesce(c.mot, 'nao_expressao') end
  from sb2_cc c
  union all
  -- concat() e concat_ws() sem argumento (grupo vazio): o PG recusa
  select g.id, g.modo, g.k_ini, g.k_fe, g.dob_cham, false, null, 'erro_pg'
  from sb2_gattr g
  where g.k_fe = g.k_ab + 1 and g.sym_cham = 'I' and g.dob_cham in ('concat', 'concat_ws')
    and (not g.qualificado or g.dob_esquema = 'pg_catalog')
    and not exists (select 1 from sb2_cc c where c.id = g.id and c.modo = g.modo and c.g = g.k_ab)
),
-- [G] SEGMENTOS DINÂMICOS (§2.6): cadeias || da E1/E2 com operando não constante e chamadas concat/concat_ws com
-- argumento não constante (R-C1)
sb2_seg as (
  select c.id, c.modo, 'c' || c.g || ':' || c.cid as seg, 'cadeia' as forma, c.k_ini, c.k_fim
  from sb2_cadseg c where c.segmento
  union all
  select c.id, c.modo, 'f' || c.g, c.funcao, c.k_ini, c.k_fim from sb2_cc c where c.dinamico
),
-- expressão do segmento: estende por parênteses de agrupamento (sem chamador de função/lista) e casts ::tipo
sb2_segx as materialized (
  with recursive x(id, modo, seg, forma, k_ini, k_fim, a, b, passo) as (
    select s.id, s.modo, s.seg, s.forma, s.k_ini, s.k_fim, s.k_ini,
           s.k_fim + length(substring(substr(t.str, s.k_fim + 1, 256) from E'^(?:CI+(?:\\([N,]*\\))*)*')), 0
    from sb2_seg s join sb2_str t on t.id = s.id and t.modo = s.modo
    union all
    select x.id, x.modo, x.seg, x.forma, x.k_ini, x.k_fim, g.k_ab,
           g.k_fe + length(substring(substr(t.str, g.k_fe + 1, 256) from E'^(?:CI+(?:\\([N,]*\\))*)*')), x.passo + 1
    from x
    join sb2_grp g on g.id = x.id and g.modo = x.modo and g.k_ab = x.a - 1 and g.k_fe = x.b + 1
    join sb2_str t on t.id = x.id and t.modo = x.modo
    where coalesce(g.sym_cham, '') not in ('I', 'i', 'Q')
      and coalesce(g.dob_cham, '') not in ('values', 'any', 'all', 'some', 'array', 'exists', 'cast', 'over', 'filter',
                                           'within', 'using', 'check')
      and x.passo < 64
  )
  select distinct on (x.id, x.modo, x.seg) x.* from x order by x.id, x.modo, x.seg, x.passo desc
),
-- construtor json(b)_build_object que é valor direto de um par de outro construtor: chave literal do par externo
sb2_jctor as materialized (
  select g.id, g.modo, g.k_ab, g.k_ini, g.k_fe, g.d
  from sb2_gattr g
  where g.sym_cham = 'I' and g.dob_cham in ('jsonb_build_object', 'json_build_object')
    and (not g.qualificado or g.dob_esquema = 'pg_catalog')
),
sb2_jpar as materialized (
  -- símbolos: k_ini-3 = ',' ou '(' do externo, k_ini-2 = literal (chave), k_ini-1 = ','; depois do fecho: ',' ou ')';
  -- o externo é o grupo que envolve o chamador (sb2_env); posição de valor = seg ímpar da vírgula antes
  select c.id, c.modo, c.k_ab, o.k_ab as k_ab_ext, c.k_ini - 2 as k_chave
  from sb2_jctor c
  join sb2_str t on t.id = c.id and t.modo = c.modo
  join sb2_env e on e.id = c.id and e.modo = c.modo and e.k = c.k_ini
  join sb2_jctor o on o.id = e.id and o.modo = e.modo and o.k_ab = e.k_env
  join sb2_s v on v.id = c.id and v.modo = c.modo and v.k = c.k_ini
  where c.k_ini > 3 and substr(t.str, c.k_ini - 3, 3) ~ '^[,(]L,$' and substr(t.str, c.k_fe + 1, 1) in (',', ')')
    and (substr(t.str, c.k_ini - 3, 1) = ',' or c.k_ini - 3 = o.k_ab)
    and v.seg_m1 % 2 = 1
),
-- grupo pai de cada grupo (abridor que envolve o fechamento) e último ';' antes de cada token
sb2_gpar as materialized (
  select g.id, g.modo, g.k_ab, e.k_env as k_par
  from sb2_grp g join sb2_env e on e.id = g.id and e.modo = g.modo and e.k = g.k_fe
),
sb2_pv as materialized (
  select s.id, s.modo, s.k,
         max(case when s.sym = ';' then s.k end) over (partition by s.id, s.modo order by s.k rows between unbounded preceding and 1 preceding) as k_pv,
         -- último alvo de atribuição/declaração até este token (inclusive)
         max(case when p.posicao in ('ALVO_ATRIBUICAO', 'ALVO_DECLARACAO') then s.k end)
           over (partition by s.id, s.modo order by s.k) as k_alvo_atr
  from sb2_s s left join sb2_pos p on p.id = s.id and p.modo = s.modo and p.k = s.k
),
-- grupo imediato: abridor que envolve o último token da expressão (sb2_env); ancestrais pela cadeia de pais
sb2_seg1 as materialized (
  select x.*, e.k_env as ge_ab
  from sb2_segx x left join sb2_env e on e.id = x.id and e.modo = x.modo and e.k = x.b
),
sb2_sanc as materialized (
  with recursive a(id, modo, seg, k_ab, nivel) as (
    select x.id, x.modo, x.seg, x.ge_ab, 1 from sb2_seg1 x where x.ge_ab is not null
    union all
    select a.id, a.modo, a.seg, p.k_par, a.nivel + 1
    from a join sb2_gpar p on p.id = a.id and p.modo = a.modo and p.k_ab = a.k_ab
    where p.k_par is not null and a.nivel < 128
  )
  select a.*, g.k_ini, g.k_fe, g.sym_cham, substr(t.str, a.k_ab + 1, 1) = 'Q' as subconsulta,
         (j.k_ab is not null) as ctor
  from a
  join sb2_gattr g on g.id = a.id and g.modo = a.modo and g.k_ab = a.k_ab
  join sb2_str t on t.id = a.id and t.modo = a.modo
  left join sb2_jctor j on j.id = a.id and j.modo = a.modo and j.k_ab = a.k_ab
),
sb2_sanc_ag as (
  select a.id, a.modo, a.seg, bool_or(a.subconsulta) as em_subconsulta, bool_or(a.ctor and a.nivel > 1) as ctor_fora,
         (array_agg(a.k_ini order by a.nivel desc) filter (where a.sym_cham = 'I'))[1] as ft_ini,
         (array_agg(a.k_fe order by a.nivel desc) filter (where a.sym_cham = 'I'))[1] as ft_fe
  from sb2_sanc a group by a.id, a.modo, a.seg
),
-- contexto imediato da expressão do segmento
sb2_segc as materialized (
  select x.id, x.modo, x.seg, x.forma, x.k_ini, x.k_fim, x.a, x.b, x.passo,
         sa.sym_m1 as s_p1, sa.sym_m2 as s_p2, sb.sym_p1 as s_n1, sb.sym_p2 as s_n2, sb.sym_p3 as s_n3,
         sb.sym_p4 as s_n4, sa.sym_m3 as s_p3, x.a - 3 as k_p3,
         ge.k_ab as ge_ab, ge.sym_cham as ge_sym, ge.dob_cham as ge_dob, ge.d as ge_d,
         (ge.qualificado and ge.dob_esquema <> 'pg_catalog') as ge_qualif_fora,
         coalesce(an.em_subconsulta, false) as em_subconsulta,
         case when sa.sym_m1 = ',' then sa.seg_m1 when sa.sym_m1 = '(' then 0 end as ge_arg,
         an.ft_ini, an.ft_fe, coalesce(an.ctor_fora, false) as ctor_fora,
         pv.k_pv, pv2.k_alvo_atr
  from sb2_seg1 x
  join sb2_s sa on sa.id = x.id and sa.modo = x.modo and sa.k = x.a
  join sb2_s sb on sb.id = x.id and sb.modo = x.modo and sb.k = x.b
  left join sb2_grp ge on ge.id = x.id and ge.modo = x.modo and ge.k_ab = x.ge_ab
  left join sb2_sanc_ag an on an.id = x.id and an.modo = x.modo and an.seg = x.seg
  left join sb2_pv pv on pv.id = x.id and pv.modo = x.modo and pv.k = x.a
  left join sb2_pv pv2 on pv2.id = x.id and pv2.modo = x.modo and pv2.k = x.a - 2
),
-- associação: vias EXATA (atribuição/set/declaração/alias, chave irmã/ancestral, comparação) ou INDETERMINADO com motivo
sb2_assoc0 as (
  select c.*,
         case
           when c.em_subconsulta then 'I:subconsulta'
           when c.s_p1 = 'c' or c.s_n1 = 'c' then 'I:case'
           when c.s_p1 in ('(', ',') and c.s_n1 in (',', ')') and c.ge_sym = 'I'
                and c.ge_dob in ('jsonb_build_object', 'json_build_object') and not coalesce(c.ge_qualif_fora, false) then
             case when c.ge_arg % 2 = 0 then 'I:argumento_de_funcao'
                  when c.s_p1 = ',' and c.s_p2 = 'L' and (c.s_p3 = ',' or c.k_p3 = c.ge_ab) then 'E:chave_irma'
                  else 'I:chave_nao_literal' end
           when c.s_p1 in ('(', ',') and c.s_n1 in (',', ')') and c.ge_sym = 'I' then 'F'
           when c.s_p1 in ('(', ',') and c.s_n1 in (',', ')')
                and (c.ge_sym = 'i' or c.ge_dob in ('values', 'any', 'all', 'some', 'array')
                     or c.s_p1 = ',' or c.s_n1 = ',') then 'I:lista'
           when c.s_p1 = 'A' and (c.s_n1 is null or c.s_n1 in (';', ',', ')')) then 'E:atribuicao'
           when c.s_p1 = '=' and c.s_p2 = 'I' and qp2.posicao = 'ALVO_SET'
                and (c.s_n1 is null or c.s_n1 in (';', ',', ')', 'K')) then 'E:set'
           when c.s_p1 = '=' and c.s_p2 = 'I' and qp2.posicao = 'OPERANDO_COMPARACAO'
                and (c.s_n1 is null or c.s_n1 in (';', ',', ')', 'K', 'c')) then 'E:comparacao_esq'
           when c.s_n1 = '=' and (c.s_p1 is null or c.s_p1 in ('K', '(', ',', 'c', 'Q', ';'))
                and c.s_n2 = 'I' and (c.s_n3 is distinct from '.') and qn2.posicao = 'OPERANDO_COMPARACAO' then 'E:comparacao_dir'
           when c.s_n1 = '=' and (c.s_p1 is null or c.s_p1 in ('K', '(', ',', 'c', 'Q', ';'))
                and c.s_n2 = 'I' and c.s_n3 = '.' and c.s_n4 = 'I' and qn4.posicao = 'OPERANDO_COMPARACAO' then 'E:comparacao_dir2'
           when c.s_n1 = 'a' and c.s_n2 = 'I' then 'E:alias'
           when c.s_p1 = 'e' then 'I:sem_alvo'
           when c.ge_sym = 'I' then 'F'
           else 'I:sem_alvo'
         end as via0
  from sb2_segc c
  left join sb2_pos qp2 on qp2.id = c.id and qp2.modo = c.modo and qp2.k = c.a - 2
  left join sb2_pos qn2 on qn2.id = c.id and qn2.modo = c.modo and qn2.k = c.b + 2
  left join sb2_pos qn4 on qn4.id = c.id and qn4.modo = c.modo and qn4.k = c.b + 4
),
-- sensibilidade de um nome-alvo (identificador ou chave literal) pela classe 5.3
sb2_nsens as (
  select n.id, n.modo, n.ref, n.classe, n.classe in ('FORTE', 'AMBIGUO', 'INDETERMINADO') as sensivel from sb2_nome n
),
-- cadeia de chaves ancestrais (construtor valor direto de par de outro construtor), com profundidade
sb2_janc as materialized (
  with recursive a(id, modo, seg, k_ab, k_chave, prof) as (
    select c.id, c.modo, c.seg, j.k_ab_ext, j.k_chave, 1
    from sb2_assoc0 c join sb2_jpar j on j.id = c.id and j.modo = c.modo and j.k_ab = c.ge_ab
    where c.via0 = 'E:chave_irma'
    union all
    select a.id, a.modo, a.seg, j.k_ab_ext, j.k_chave, a.prof + 1
    from a join sb2_jpar j on j.id = a.id and j.modo = a.modo and j.k_ab = a.k_ab
    where a.prof < 64
  )
  select * from a
),
sb2_assoc as materialized (
  select c.id, c.modo, c.seg, c.forma, c.k_ini, c.k_fim, c.a, c.b,
         case
           when c.via0 like 'E:%' and alvo.k is not null then 'EXATA' else 'INDETERMINADO'
         end as assoc,
         case
           when c.via0 = 'E:chave_irma' and not coalesce(si.sensivel, false) and anc.k_chave is not null then 'chave_ancestral'
           when c.via0 like 'E:comparacao%' then 'comparacao'
           when c.via0 = 'E:atribuicao' and alvo.posicao = 'ALVO_DECLARACAO' then 'declaracao'
           when c.via0 like 'E:%' and alvo.k is not null then substr(c.via0, 3)
         end as via,
         case
           when c.via0 like 'E:%' and alvo.k is null then 'sem_alvo'
           when c.via0 like 'I:%' then substr(c.via0, 3)
           when c.via0 = 'F' and (pft.sym_m1 in ('A', '=', 'o') or nft.sym_p1 in ('a', '=', 'o') or c.ctor_fora) then 'funcao_no_caminho'
           when c.via0 = 'F' then 'argumento_de_funcao'
         end as motivo,
         case when c.via0 = 'E:chave_irma' and not coalesce(si.sensivel, false) and anc.k_chave is not null
              then anc.k_chave else alvo.k end as k_alvo
  from sb2_assoc0 c
  left join lateral (
    select case
             when c.via0 = 'E:atribuicao' then
               case when c.k_alvo_atr > coalesce(c.k_pv, 0) then c.k_alvo_atr end
             when c.via0 in ('E:set', 'E:comparacao_esq', 'E:chave_irma') then c.a - 2
             when c.via0 in ('E:comparacao_dir', 'E:alias') then c.b + 2
             when c.via0 = 'E:comparacao_dir2' then c.b + 4
           end as k
  ) k0 on true
  left join sb2_pos alvo on alvo.id = c.id and alvo.modo = c.modo and alvo.k = k0.k
  left join sb2_nsens si on si.id = c.id and si.modo = c.modo and si.ref = 'k' || k0.k
  left join lateral (
    select a.k_chave from sb2_janc a
    join sb2_nsens s on s.id = a.id and s.modo = a.modo and s.ref = 'k' || a.k_chave
    where a.id = c.id and a.modo = c.modo and a.seg = c.seg and s.sensivel
    order by a.prof limit 1
  ) anc on true
  left join sb2_s pft on pft.id = c.id and pft.modo = c.modo and pft.k = c.ft_ini
  left join sb2_s nft on nft.id = c.id and nft.modo = c.modo and nft.k = c.ft_fe
),
-- FRAG: classe 5.3 de cada corrida de constantes do segmento (literal isolado = corrida de 1)
sb2_frag as (
  select x.id, x.modo, split_part(x.ref, ':', 2) || case when x.ref like 'r:c%' then ':' || split_part(x.ref, ':', 3) else '' end as seg,
         string_agg(distinct n.termo, ',' order by n.termo) filter (where n.classe in ('FORTE', 'AMBIGUO', 'INDETERMINADO')) as termos,
         jsonb_agg(jsonb_build_object('valor', x.txt, 'classe', n.classe, 'termo', n.termo, 'passo', n.passo) order by x.ref) as corridas
  from sb2_nomes_extra x
  join sb2_nome n on n.id = x.id and n.modo = x.modo and n.ref = x.ref
  group by 1, 2, 3
),
sb2_din as materialized (
  select a.id, a.modo, a.seg, a.forma, a.k_ini, a.k_fim, a.a, a.b, a.assoc, a.via, a.motivo, a.k_alvo,
         case when s.tipo = 'identificador' then s.tok else d.valor end as alvo,
         case when a.assoc <> 'EXATA' then '-' when n.classe in ('FORTE', 'AMBIGUO', 'INDETERMINADO') then 'SENSIVEL'
              else 'NEUTRO' end as nome,
         n.classe as nome_classe,
         case when f.termos is not null then 'SENSIVEL(' || f.termos || ')' else 'NEUTRO' end as frag,
         f.corridas
  from sb2_assoc a
  left join sb2_s s on s.id = a.id and s.modo = a.modo and s.k = a.k_alvo and a.assoc = 'EXATA'
  left join sb2_dec d on d.id = a.id and d.modo = a.modo and d.k = a.k_alvo and a.assoc = 'EXATA'
  left join sb2_nome n on n.id = a.id and n.modo = a.modo and n.ref = 'k' || a.k_alvo and a.assoc = 'EXATA'
  left join sb2_frag f on f.id = a.id and f.modo = a.modo and f.seg = a.seg
),
-- [A] ALINHAMENTO COM A SAÍDA DA R9 (§2.7) — L1/C5: regra ALIN da revisão 3 (alin_ref3.py, D-E2-ALIN-01 variante A,
-- R-ALIN-11'..18, R-ALIN-12'' e R-ALIN-19), literal a literal e com falha fechada. A candidata é lexada por uma cópia do
-- lexer da E1 (só nomes trocados); o original usa os tokens da E1 (sb_tok). Só anota: nada aqui altera sb_diag/sb_resultado.
-- Espaços da forma de marcador = ESP34 (contrato C2 v5); 'omitido' sem distinguir caixa ASCII (classe [Oo][Mm]...).
sb2c_ent as (
  select e.id, e.candidata as texto,
         e.candidata is not null and octet_length(e.candidata) <= (select l.max_octetos from sb_lim l) as lexavel
  from sb_ent e
),
-- lexer da E1 copiado (só nomes trocados)
sb2c_tag as (
  select e.id, e.texto,
         coalesce((select string_agg(distinct
                     E'\\$' || t.tag || E'\\$(?:[^$]|\\$(?!' || t.tag || E'\\$))*\\$' || t.tag || E'\\$', '|')
                   from (select m[1] as tag
                           from regexp_matches(e.texto, E'\\$((?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?)\\$', 'g') m) t
                   where t.tag <> 'function'), '') as alt_tags
  from sb2c_ent e
  where e.lexavel
),
sb2c_pad as (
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
  from sb2c_tag t
  cross join (values ('on'), ('off')) v(modo)
),
sb2c_tok0 as (
  select p.id, p.modo, m.n::int as n, coalesce(m.t[1], m.t[2]) as tok, m.t[2] is not null as aberto
  from sb2c_pad p
  cross join lateral regexp_matches(p.texto, p.padrao, 'g') with ordinality as m(t, n)
),
sb2c_tok as materialized (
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
  from sb2c_tok0 k
),
-- literais contados (§2.4, inalterado): dentro de cadeias || (2+ operandos) e de chamadas concat/concat_ws
sb2_alcont as (
  select distinct s.id, s.modo, s.n
  from sb2_s s
  join (select c.id, c.modo, c.k_ini, c.k_fim from sb2_cadseg c where c.nop >= 2
        union all
        select c.id, c.modo, c.k_ini, c.k_fim from sb2_cc c where c.funcao in ('concat', 'concat_ws')) x
    on x.id = s.id and x.modo = s.modo and s.k between x.k_ini and x.k_fim
  where s.sym = 'L'
),
sb2_alalvo as materialized (
  select distinct k.id, k.modo from sb2_alcont k
),
-- tokens dos dois lados (o = original, c = candidata) com o tipo do modelo: esp, com, lit, erro, ident, qid, num,
-- param, delim, op
sb2_alt as materialized (
  select x.lado, x.id, x.modo, x.n, x.tok,
         case
           when x.tipo = 'espaco' then 'esp'
           when x.tipo = 'comentario' then 'com'
           when x.tipo in ('literal', 'literal_dolar') then 'lit'
           when x.tipo like 'erro%' then 'erro'
           when x.tipo = 'identificador' then 'ident'
           when x.tipo in ('ident_aspas', 'ident_unicode') then 'qid'
           when x.tipo = 'numero' then 'num'
           when x.tipo = 'parametro' then 'param'
           when x.tipo = 'delim_funcao' then 'delim'
           else 'op'
         end as tp
  from (select 'o' as lado, t.id, t.modo, t.n, t.tok, t.tipo
          from sb_tok t join sb2_alalvo a on a.id = t.id and a.modo = t.modo
        union all
        select 'c', t.id, t.modo, t.n, t.tok, t.tipo
          from sb2c_tok t join sb2_alalvo a on a.id = t.id and a.modo = t.modo) x
),
-- marcador entre colchetes (só na candidata, R-ALIN-13/14): '[' cujo próximo token não espaço é identificador que
-- começa por 'omitido' (depois de ESP34); vai até o primeiro ']' e para antes de literal, erro, comentário, ';', '['
-- ou espaço com quebra de linha (aí não fecha). Válido = fechado, texto exato da lista fechada, e vizinhos
-- (token imediatamente anterior e o seguinte ao marcador) não colados.
sb2_alc1 as (
  select t.*,
         lag(t.tp) over w as tp_ant, lag(t.tok) over w as tok_ant,
         min(case when t.tok = ']' or t.tp in ('lit', 'erro', 'com') or t.tok in (';', '[')
                       or (t.tp = 'esp' and t.tok ~ E'[\\n\\r]') then t.n end)
           over (w rows between 1 following and unbounded following) as para,
         min(case when t.tok = ']' then t.n end) over (w rows between 1 following and unbounded following) as fecha,
         max(t.n) over (partition by t.id, t.modo) as ultimo
  from sb2_alt t where t.lado = 'c'
  window w as (partition by t.id, t.modo order by t.n)
),
sb2_alc2 as (
  select s.id, s.modo, s.n, lead(s.tp) over w as tp_prox, lead(s.tok) over w as tok_prox
  from sb2_alt s where s.lado = 'c' and s.tp <> 'esp'
  window w as (partition by s.id, s.modo order by s.n)
),
sb2_almk as materialized (
  select c.id, c.modo, c.n as k, c.tp_ant, c.tok_ant,
         c.para is not null and c.para = c.fecha as fechado,
         case when c.para is not null and c.para = c.fecha then c.para + 1 else coalesce(c.para, c.ultimo + 1) end as fim
  from sb2_alc1 c
  join sb2_alc2 j on j.id = c.id and j.modo = c.modo and j.n = c.n
  where c.tp = 'op' and c.tok = '[' and j.tp_prox = 'ident'
    and j.tok_prox ~ E'^[\\x09-\\x0d\\x1c-\\x20\\u0085\\u00a0\\u1680\\u2000-\\u200d\\u2028\\u2029\\u202f\\u205f\\u2060\\u3000\\ufeff]*[Oo][Mm][Ii][Tt][Ii][Dd][Oo]'
),
-- dono de cada token da candidata: o marcador cujo intervalo [k, fim) o contém (os intervalos não se sobrepõem e
-- crescem com k)
sb2_alc3 as (
  select t.*, m.k as mk, m.fim as mfim
  from (select t.*,
               max(m.k) over (partition by t.id, t.modo order by t.n) as k_ult
          from sb2_alt t
          left join sb2_almk m on m.id = t.id and m.modo = t.modo and m.k = t.n
         where t.lado = 'c') t
  left join sb2_almk m on m.id = t.id and m.modo = t.modo and m.k = t.k_ult and t.n < m.fim
),
sb2_almv as materialized (
  select m.id, m.modo, m.k,
         m.fechado
         and x.txt in ('[omitido]', '[omitido:chave]', '[omitido:hex]', '[omitido:jwt]', '[omitido:literal]', '[omitido:longo]')
         and not coalesce(m.tp_ant in ('ident', 'qid', 'num', 'lit', 'param', 'delim') or m.tok_ant in (')', ']'), false)
         and not coalesce(p.tp in ('ident', 'qid', 'num', 'lit', 'param', 'erro', 'delim') or p.tok in ('[', '.'), false) as valido
  from sb2_almk m
  join (select c.id, c.modo, c.mk, string_agg(c.tok, '' order by c.n) as txt from sb2_alc3 c where c.mk is not null
        group by c.id, c.modo, c.mk) x on x.id = m.id and x.modo = m.modo and x.mk = m.k
  left join sb2_alt p on p.lado = 'c' and p.id = m.id and p.modo = m.modo and p.n = m.fim
),
-- unidades (sem espaço): esq | lit | marca | com; na candidata, literal com forma de marcador (corpo, depois de
-- ESP34, começa por '[' ESP34* 'omitido') é marca, válida só sem prefixo e com corpo exato da lista fechada
sb2_alu as (
  select 'o' as lado, t.id, t.modo, t.n, t.tok,
         case t.tp when 'lit' then 'lit' when 'com' then 'com' else 'esq' end as cl, null::boolean as valido
  from sb2_alt t where t.lado = 'o' and t.tp <> 'esp'
  union all
  select 'c', c.id, c.modo, c.n, c.tok,
         case
           when c.mk = c.n then 'marca'
           when c.tp = 'lit' and (c.tok ~ E'^(?:[Uu]&|[EeNnBbXx])?''[\\x09-\\x0d\\x1c-\\x20\\u0085\\u00a0\\u1680\\u2000-\\u200d\\u2028\\u2029\\u202f\\u205f\\u2060\\u3000\\ufeff]*\\[[\\x09-\\x0d\\x1c-\\x20\\u0085\\u00a0\\u1680\\u2000-\\u200d\\u2028\\u2029\\u202f\\u205f\\u2060\\u3000\\ufeff]*[Oo][Mm][Ii][Tt][Ii][Dd][Oo]'
                                 or c.tok ~ E'^\\$[^$]*\\$[\\x09-\\x0d\\x1c-\\x20\\u0085\\u00a0\\u1680\\u2000-\\u200d\\u2028\\u2029\\u202f\\u205f\\u2060\\u3000\\ufeff]*\\[[\\x09-\\x0d\\x1c-\\x20\\u0085\\u00a0\\u1680\\u2000-\\u200d\\u2028\\u2029\\u202f\\u205f\\u2060\\u3000\\ufeff]*[Oo][Mm][Ii][Tt][Ii][Dd][Oo]') then 'marca'
           when c.tp = 'lit' then 'lit'
           when c.tp = 'com' then 'com'
           else 'esq'
         end,
         case
           when c.mk = c.n then v.valido
           when c.tp = 'lit' then c.tok in ('''[omitido]''', '''[omitido:chave]''', '''[omitido:hex]''', '''[omitido:jwt]''',
                                            '''[omitido:literal]''', '''[omitido:longo]''')
         end
  from sb2_alc3 c
  left join sb2_almv v on v.id = c.id and v.modo = c.modo and v.k = c.n
  where c.tp <> 'esp' and (c.mk is null or c.mk = c.n)
),
-- '||' entre duas unidades significativas lit/marca liga a corrida (não é esqueleto); fenda = corrida de unidades
-- entre dois tokens de esqueleto, com chave = nº de tokens de esqueleto antes dela
sb2_als1 as (
  select u.*,
         case when u.cl = 'esq' and u.tok = '||' and lag(u.cl) over w in ('lit', 'marca') and lead(u.cl) over w in ('lit', 'marca')
              then 'liga' else u.cl end as cs
  from sb2_alu u where u.cl <> 'com'
  window w as (partition by u.lado, u.id, u.modo order by u.n)
),
sb2_als as materialized (
  select s.*,
         count(*) filter (where s.cs = 'esq') over (partition by s.lado, s.id, s.modo order by s.n
                                                     rows between unbounded preceding and 1 preceding) as chave
  from sb2_als1 s
),
sb2_als2 as materialized (
  select s.*,
         count(*) filter (where s.cs in ('lit', 'marca')) over (partition by s.lado, s.id, s.modo, s.chave order by s.n) as cuf
  from sb2_als s
),
-- comentários (R-ALIN-12''): assinatura interior ('i', fenda, unidades da fenda antes, antes/depois do elo) quando o
-- item significativo anterior e o seguinte são da mesma fenda; senão exterior ('e', esqueleto antes, fase)
sb2_alcm0 as (
  select u.lado, u.id, u.modo, u.n, u.tok, u.cl,
         max(case when u.cl <> 'com' then u.n end) over (partition by u.lado, u.id, u.modo order by u.n
                                                         rows between unbounded preceding and 1 preceding) as n_ant,
         min(case when u.cl <> 'com' then u.n end) over (partition by u.lado, u.id, u.modo order by u.n
                                                         rows between 1 following and unbounded following) as n_seg
  from sb2_alu u
),
sb2_alcm as materialized (
  select c.lado, c.id, c.modo, c.n, c.tok,
         case
           when a.cs in ('lit', 'marca', 'liga') and b.cs in ('lit', 'marca', 'liga')
             then 'i:' || a.chave || ':' || a.cuf || ':' || case when b.cs = 'liga' then 'antes' else 'depois' end
           else 'e:' || coalesce(case when a.cs = 'esq' then a.chave + 1 else a.chave end, 0) || ':'
                || case when a.cs in ('lit', 'marca', 'liga') then '1' else '0' end
         end as assin,
         row_number() over (partition by c.lado, c.id, c.modo order by c.n) as ord
  from sb2_alcm0 c
  left join sb2_als2 a on a.lado = c.lado and a.id = c.id and a.modo = c.modo and a.n = c.n_ant
  left join sb2_als2 b on b.lado = c.lado and b.id = c.id and b.modo = c.modo and b.n = c.n_seg
  where c.cl = 'com'
),
-- comparação dos comentários: iguais (lista ordenada de assinatura e texto) ou R-ALIN-19 (mesmas assinaturas e todo
-- comentário que difere trocado pelo marcador EXATO do mesmo tipo)
sb2_alcmp as (
  select coalesce(o.id, c.id) as id, coalesce(o.modo, c.modo) as modo,
         bool_and(o.ord is not null and c.ord is not null and o.assin = c.assin and o.tok = c.tok) as iguais,
         bool_and(o.ord is not null and c.ord is not null and o.assin = c.assin
                  and (o.tok = c.tok or c.tok = case when o.tok like '--%' then '-- comentário omitido'
                                                     else '/* comentário omitido */' end)) as r19
  from (select x.id, x.modo, x.ord, x.assin, x.tok from sb2_alcm x where x.lado = 'o') o
  full join (select x.id, x.modo, x.ord, x.assin, x.tok from sb2_alcm x where x.lado = 'c') c
    on c.id = o.id and c.modo = o.modo and c.ord = o.ord
  group by 1, 2
),
-- fendas: unidades lit/marca por chave, na ordem; contado = literal do original na contagem §2.4
sb2_alfu as materialized (
  select s.lado, s.id, s.modo, s.chave, s.cuf as ordf, s.cs, s.tok, s.n,
         s.lado = 'o' and k.n is not null as cont
  from sb2_als2 s
  left join sb2_alcont k on s.lado = 'o' and k.id = s.id and k.modo = s.modo and k.n = s.n
  where s.cs in ('lit', 'marca')
),
sb2_alfk as (
  select coalesce(o.id, c.id) as id, coalesce(o.modo, c.modo) as modo, coalesce(o.chave, c.chave) as chave,
         coalesce(o.nu, 0) as no, coalesce(o.ncont, 0) as ncont, coalesce(c.nu, 0) as nc, coalesce(c.so_marca, false) as so_marca
  from (select f.id, f.modo, f.chave, count(*) as nu, count(*) filter (where f.cont) as ncont
          from sb2_alfu f where f.lado = 'o' group by f.id, f.modo, f.chave) o
  full join (select f.id, f.modo, f.chave, count(*) as nu, count(*) = 1 and bool_and(f.cs = 'marca') as so_marca
               from sb2_alfu f where f.lado = 'c' group by f.id, f.modo, f.chave) c
    on c.id = o.id and c.modo = o.modo and c.chave = o.chave
),
-- por fenda: só na candidata -> fenda_incompativel; candidata = um único marcador -> cobre todos os contados; número
-- de unidades diferente -> fenda_incompativel; senão literal a literal: marcador cobre, literal igual (texto exato)
-- não cobre, literal diferente -> literal_divergente. Motivo = o primeiro no texto (chave, posição na fenda).
sb2_alev as (
  select k.id, k.modo, k.chave, 0 as ordf, 'fenda_incompativel' as motivo, 0 as cob
  from sb2_alfk k where k.no = 0 or (not k.so_marca and k.no <> k.nc)
  union all
  select k.id, k.modo, k.chave, 0, null, k.ncont from sb2_alfk k where k.no > 0 and k.so_marca
  union all
  select k.id, k.modo, k.chave, o.ordf,
         case when c.cs = 'marca' or c.tok = o.tok then null else 'literal_divergente' end,
         case when c.cs = 'marca' and o.cont then 1 else 0 end
  from sb2_alfk k
  join sb2_alfu o on o.lado = 'o' and o.id = k.id and o.modo = k.modo and o.chave = k.chave
  join sb2_alfu c on c.lado = 'c' and c.id = k.id and c.modo = k.modo and c.chave = k.chave and c.ordf = o.ordf
  where k.no > 0 and not k.so_marca and k.no = k.nc
),
sb2_alres as (
  select e.id, e.modo, sum(e.cob) as n_cob,
         (array_agg(e.motivo order by e.chave, e.ordf) filter (where e.motivo is not null))[1] as motivo
  from sb2_alev e group by e.id, e.modo
),
sb2_alesq as (
  select u.lado, u.id, u.modo, array_agg(u.tok order by u.n) as esq
  from sb2_als u where u.cs = 'esq' group by u.lado, u.id, u.modo
),
sb2_alnl as (
  select k.id, k.modo, count(*) as n_lit from sb2_alcont k group by k.id, k.modo
),
sb2_alerr as (
  select distinct t.id, t.modo from sb2_alt t where t.lado = 'c' and t.tp = 'erro'
),
sb2_alinv as (
  select distinct u.id, u.modo from sb2_alu u where u.lado = 'c' and u.cl = 'marca' and not u.valido
),
-- precedência (alin_ref3.avalia): candidata nula > não lexável > texto com marcador > esqueleto > comentário >
-- marcador inválido > fenda/literal (o primeiro no texto) > comentario_nao_verificavel (tudo coberto e há comentário)
sb2_alin0 as (
  select a.id, a.modo, nl.n_lit, coalesce(r.n_cob, 0) as n_cob, r.motivo as motivo1, cm.id is not null as tem_com,
         case
           when e.candidata is null then 'candidata_nula'
           when not ce.lexavel or er.id is not null then 'candidata_nao_lexavel'
           when e.texto ~ E'\\[[\\x09-\\x0d\\x1c-\\x20\\u0085\\u00a0\\u1680\\u2000-\\u200d\\u2028\\u2029\\u202f\\u205f\\u2060\\u3000\\ufeff]*[Oo][Mm][Ii][Tt][Ii][Dd][Oo]'
             then 'texto_com_marcador'
           when coalesce(eo.esq, '{}') is distinct from coalesce(ec.esq, '{}') then 'esqueleto_diferente'
           when cm.id is not null and not cm.iguais and not cm.r19 then 'comentario_divergente'
           when iv.id is not null then 'marcador_invalido'
         end as motivo0
  from sb2_alalvo a
  join sb2_alnl nl on nl.id = a.id and nl.modo = a.modo
  join sb_ent e on e.id = a.id
  join sb2c_ent ce on ce.id = a.id
  left join sb2_alerr er on er.id = a.id and er.modo = a.modo
  left join sb2_alinv iv on iv.id = a.id and iv.modo = a.modo
  left join sb2_alres r on r.id = a.id and r.modo = a.modo
  left join sb2_alcmp cm on cm.id = a.id and cm.modo = a.modo
  left join sb2_alesq eo on eo.lado = 'o' and eo.id = a.id and eo.modo = a.modo
  left join sb2_alesq ec on ec.lado = 'c' and ec.id = a.id and ec.modo = a.modo
),
sb2_alin as materialized (
  select x.id, x.modo,
         case when x.motivo0 is null then x.n_lit end as n_lit,
         case when x.motivo0 is null then x.n_cob end as n_cob,
         case when coalesce(x.motivo0, x.motivo1) is not null or (x.n_cob = x.n_lit and x.tem_com) then 'INDETERMINADO'
              when x.n_cob = x.n_lit then 'R9_COBRE' else 'R9_NAO_COBRE' end as classe,
         coalesce(x.motivo0, x.motivo1, case when x.n_cob = x.n_lit and x.tem_com then 'comentario_nao_verificavel' end) as motivo
  from sb2_alin0 x
),
-- token de cada nome anotado: k da referência 'k<n>' ou início do segmento da referência 'r:…', como coluna
-- (materializada) para a saída juntar com sb2_s por (id, modo, k): com o k como expressão sobre duas tabelas o
-- planejador fazia junção por (id, modo) com filtro em k, um produto dentro de cada entrada grande
sb2_nomek as materialized (
  select n.*, x.txt as x_txt, n.ref ~ '^k[0-9]{1,9}$' as ref_k,
         case when n.ref ~ '^k[0-9]{1,9}$' then substr(n.ref, 2)::int else sg.k_ini end as k_alvo
  from sb2_nome n
  left join sb2_nomes_extra x on n.ref like 'r:%' and x.id = n.id and x.modo = n.modo and x.ref = n.ref
  left join sb2_seg sg on n.ref like 'r:%' and sg.id = n.id and sg.modo = n.modo
        and sg.seg = split_part(n.ref, ':', 2) || case when n.ref like 'r:c%' then ':' || split_part(n.ref, ':', 3) else '' end
),
-- SAÍDA ÚNICA DA E2: anotações por entrada e leitura (evidencia traz a leitura); nada aqui altera sb_diag/sb_resultado
sb2_anot as materialized (
  select d.id, 'DEC' as componente, d.tok as alvo, d.pos as posicao, d.valor,
         case when d.esc = 'NAO_TEXTO' then 'NAO_TEXTO' when d.decodificavel then 'DECODIFICAVEL'
              else 'NAO_DECODIFICAVEL' end as classe,
         jsonb_build_object('leitura', d.modo, 'k', d.k, 'tipo', d.tipo, 'forma', d.forma, 'escape', d.esc,
                            'motivo', d.motivo) as evidencia
  from sb2_dec d
  union all
  select n.id, 'NOME', coalesce(case when n.ref_k then s.tok end, n.x_txt), s.pos, n.termo, n.classe,
         jsonb_build_object('leitura', n.modo, 'ref', n.ref, 'tipo_nome', n.tipo_nome, 'passo', n.passo,
                            'componentes', n.componentes, 'esqueleto', n.esqueleto)
  from sb2_nomek n
  left join sb2_s s on s.id = n.id and s.modo = n.modo and s.k = n.k_alvo
  union all
  select p.id, 'PAPEL', p.referencia, p.pos, null, p.papel, jsonb_build_object('leitura', p.modo, 'k', p.k, 'tipo', p.tipo)
  from sb2_papel p
  union all
  select q.id, 'POS', q.tok, q.pos, null, q.posicao, jsonb_build_object('leitura', q.modo, 'k', q.k)
  from sb2_pos q
  union all
  select f.id, 'DOBRA', substr(e.texto, s0.pos, s1.pos + length(s1.tok) - s0.pos), s0.pos, f.valor,
         case when f.dobra then 'DOBRA' else 'NAO_DOBRAVEL' end,
         jsonb_build_object('leitura', f.modo, 'origem', f.origem, 'motivo', f.motivo, 'k_ini', f.k_ini, 'k_fim', f.k_fim)
  from sb2_dobra f
  join sb_ent e on e.id = f.id
  join sb2_s s0 on s0.id = f.id and s0.modo = f.modo and s0.k = f.k_ini
  join sb2_s s1 on s1.id = f.id and s1.modo = f.modo and s1.k = f.k_fim
  union all
  select g.id, 'DIN', substr(e.texto, s0.pos, s1.pos + length(s1.tok) - s0.pos), s0.pos,
         'ASSOC=' || g.assoc || '(' || coalesce(g.via || ':' || g.alvo, g.motivo, '?') || '); NOME=' || g.nome || '; FRAG=' || g.frag,
         g.assoc,
         jsonb_build_object('leitura', g.modo, 'segmento', g.seg, 'forma', g.forma, 'via', g.via, 'motivo', g.motivo,
                            'alvo', g.alvo, 'k_alvo', g.k_alvo, 'nome', g.nome, 'nome_classe', g.nome_classe,
                            'frag', g.frag, 'corridas', g.corridas, 'k_ini', g.k_ini, 'k_fim', g.k_fim,
                            'expr_ini', g.a, 'expr_fim', g.b)
  from sb2_din g
  join sb_ent e on e.id = g.id
  join sb2_s s0 on s0.id = g.id and s0.modo = g.modo and s0.k = g.k_ini
  join sb2_s s1 on s1.id = g.id and s1.modo = g.modo and s1.k = g.k_fim
  union all
  select a.id, 'ALIN', null, null, a.n_cob || '/' || a.n_lit, a.classe,
         jsonb_build_object('leitura', a.modo, 'motivo', a.motivo, 'literais', a.n_lit, 'cobertos', a.n_cob)
  from sb2_alin a
),

-- ===== SOMBRA R10 · E3: REGRAS R1–R9 SOBRE A E1+E2 (decisão por literal, cessão do G6/G6c, decisão combinada) =====
-- Acrescentada depois das CTEs da E1 e da E2 aprovadas, que não são alteradas. Lê sb_ent, sb_sig3, sb_resultado,
-- sb_lim, sb2_anot e, na cópia renomeada do alinhamento, as CTEs internas da E2 que o [A] já lia.
-- Produz sb3_l (decisão por literal e leitura) e sb3_campo (decisão combinada por campo). Só diagnóstico: nada aqui
-- altera a R9, sb_diag, sb_resultado nem sb2_anot.
-- Somente SELECT; sem DDL, extensão ou função criada; dobra de caixa só ASCII por translate; subconsultas derivadas
-- com "offset 0" (barreira do planejador).
-- ===== SOMBRA R10 · E3: REGRAS R1–R9 SOBRE A E1+E2 (só observação; não altera a R9, a E1 nem a E2) =====
-- [P] por campo e leitura: arrays de tokens significativos (1..n) e mapas das anotações da E2; tudo calculado dentro do
--     próprio campo (LATERAL), sem junção entre campos diferentes
sb3_anot as (select a.id, a.componente, a.alvo, a.posicao, a.valor, a.classe, a.evidencia from sb2_anot a),
sb3_a0 as (
  select s.id, s.modo, count(*)::int as n, array_agg(s.tok order by s.k) as tok, array_agg(s.tipo order by s.k) as tipo,
         array_agg(s.k::int order by s.k) as kk
  from sb_sig3 s group by s.id, s.modo
),
sb3_am as (
  select a.id, a.evidencia ->> 'leitura' as modo,
         coalesce(jsonb_object_agg(substr(a.evidencia ->> 'ref', 2), a.classe order by a.classe collate "C" desc nulls first) filter (where a.componente = 'NOME' and a.evidencia ->> 'ref' ~ '^k[0-9]{1,9}$'), '{}'::jsonb) as nome,
         coalesce(jsonb_object_agg(a.evidencia ->> 'k', a.classe order by a.classe collate "C" desc nulls first) filter (where a.componente = 'PAPEL' and a.evidencia ->> 'k' ~ '^[0-9]{1,9}$'), '{}'::jsonb) as papel,
         coalesce(jsonb_object_agg(a.evidencia ->> 'k', a.valor order by a.valor collate "C" desc nulls first) filter (where a.componente = 'DEC' and a.evidencia ->> 'k' ~ '^[0-9]{1,9}$'), '{}'::jsonb) as dec,
         coalesce(jsonb_object_agg(a.evidencia ->> 'k', a.classe order by a.classe collate "C" desc nulls first) filter (where a.componente = 'POS' and a.evidencia ->> 'k' ~ '^[0-9]{1,9}$'), '{}'::jsonb) as pos,
         (count(*) filter (where a.componente = 'NOME' and a.evidencia ->> 'ref' ~ '^k[0-9]{1,9}$')
            <> count(distinct a.evidencia ->> 'ref') filter (where a.componente = 'NOME' and a.evidencia ->> 'ref' ~ '^k[0-9]{1,9}$')
          or count(*) filter (where a.componente = 'PAPEL' and a.evidencia ->> 'k' ~ '^[0-9]{1,9}$')
            <> count(distinct a.evidencia ->> 'k') filter (where a.componente = 'PAPEL' and a.evidencia ->> 'k' ~ '^[0-9]{1,9}$')
          or count(*) filter (where a.componente = 'DEC' and a.evidencia ->> 'k' ~ '^[0-9]{1,9}$')
            <> count(distinct a.evidencia ->> 'k') filter (where a.componente = 'DEC' and a.evidencia ->> 'k' ~ '^[0-9]{1,9}$')
          or count(*) filter (where a.componente = 'POS' and a.evidencia ->> 'k' ~ '^[0-9]{1,9}$')
            <> count(distinct a.evidencia ->> 'k') filter (where a.componente = 'POS' and a.evidencia ->> 'k' ~ '^[0-9]{1,9}$')) as dup,
         coalesce(array_agg((a.evidencia ->> 'k_ini')::numeric) filter (where a.componente = 'DOBRA' and a.classe = 'DOBRA'), '{}') as dbki,
         coalesce(array_agg((a.evidencia ->> 'k_fim')::numeric) filter (where a.componente = 'DOBRA' and a.classe = 'DOBRA'), '{}') as dbkf,
         coalesce(jsonb_agg(a.evidencia || jsonb_build_object('classe', a.classe) order by (a.evidencia ->> 'k_ini')::numeric, (a.evidencia ->> 'k_fim')::numeric, a.evidencia ->> 'forma', a.classe) filter (where a.componente = 'DIN'), '[]'::jsonb) as din,
         coalesce(array_agg((a.evidencia ->> 'k_ini')::numeric) filter (where a.componente = 'DIN'), '{}') as dki,
         coalesce(array_agg((a.evidencia ->> 'k_fim')::numeric) filter (where a.componente = 'DIN'), '{}') as dkf
  from sb3_anot a
  group by a.id, a.evidencia ->> 'leitura'
),
sb3_fr(f) as (values ('secret'), ('password'), ('passwd'), ('pwd'), ('passphrase'), ('token'), ('apikey'), ('privatekey'), ('credential'), ('jwt'), ('bearer'), ('signature'), ('pin'), ('otp'), ('authorization'), ('auth'), ('pass'), ('key'), ('session'), ('cookie'), ('clientsecret'), ('accesstoken'), ('refreshtoken'), ('servicerolekey'), ('servicekey'), ('anonkey'), ('webhooksecret'), ('signingkey'), ('clientkey'), ('xapikey')),
sb3_e as materialized (
  select a.id, a.modo, a.n, a.tok, a.tipo, a.kk, p1.low, p1.mt, p1.gk, p1.nnp, p1.pnp, p1.nty, p1.ok,
         p2.issq, p2.fn, p2.fq, p2.hascm, p2.sqo, p2.cls, p2.pap, p2.lit, p2.isid, p2.kwv, p2.trig, p2.nev, p2.frag,
         p2.dbi, p2.dbf, coalesce(m.din, '[]'::jsonb) as din, coalesce(m.dki, '{}') as dki, coalesce(m.dkf, '{}') as dkf, p2.ct0
  from sb3_a0 a
  left join sb3_am m on m.id = a.id and m.modo = a.modo
  -- fase 1: pares de delimitadores, abridor envolvente, vizinhos que não são '(', prefixo de tipo
  cross join lateral (
    with x as (
      select v.*, case when v.pd = 1 then v.sd - 1 else v.sd end as dp
      from (
        select u.*, sum(u.pd) over (order by u.g rows unbounded preceding)::int as sd,
               max(case when u.tok <> '(' then u.g end) over (order by u.g rows between unbounded preceding and 1 preceding) as pnp,
               min(case when u.tok <> '(' then u.g end) over (order by u.g desc rows between unbounded preceding and 1 preceding) as nnp,
               sum(case when u.tyok then 0 else 1 end) over (order by u.g rows unbounded preceding)::int as nty
        from (
          select g, a.tok[g] as tok,
                 case when a.tipo[g] = 'identificador' then translate(a.tok[g], 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') else a.tok[g] end as low,
                 case when a.tipo[g] = 'operador' and a.tok[g] in ('(', '[') then 1 when a.tipo[g] = 'operador' and a.tok[g] in (')', ']') then -1 else 0 end as pd,
                 (a.tipo[g] in ('identificador', 'ident_aspas', 'ident_unicode') or a.tok[g] in ('.', '[', ']', '(', ')', ',') or a.tipo[g] = 'numero') as tyok
          from generate_series(1, a.n) g) u) v
    ),
    xm as (
      select x.*, case when x.pd = 1 and lead(x.pd) over wd = -1 then lead(x.g) over wd
                       when x.pd = -1 and lag(x.pd) over wd = 1 then lag(x.g) over wd end as mt
      from x window wd as (partition by x.pd <> 0, x.dp order by x.g)
    ),
    xk as (
      select r.*, case when r.pd = -1 then r.mt else coalesce(max(case when r.ini then r.g end) over wk, 0) end as gk
      from (select xm.g, xm.dp as lvl, false as ini, xm.pd, xm.mt, xm.low, xm.nnp, xm.pnp, xm.nty, xm.sd from xm
            union all
            select xm.g, xm.dp + 1, true, null, null, null, null, null, null, null from xm where xm.pd = 1 offset 0) r
      window wk as (partition by r.lvl order by r.g, r.ini rows between unbounded preceding and 1 preceding)
    )
    select array_agg(k.low order by k.g) as low, array_agg(k.mt order by k.g) as mt, array_agg(k.gk order by k.g) as gk,
           array_agg(k.nnp order by k.g) as nnp, array_agg(k.pnp order by k.g) as pnp, array_agg(k.nty order by k.g) as nty,
           coalesce(min(k.sd) >= 0 and (array_agg(k.sd order by k.g desc))[1] = 0, true) as ok
    from xk k where not k.ini
  ) p1
  -- fase 2: atributos que dependem dos arrays da fase 1 e das anotações
  cross join lateral (
    select array_agg(s.issq order by s.g) as issq, array_agg(s.fn order by s.g) as fn, array_agg(s.fq order by s.g) as fq,
           array_agg(s.g = any(c.cm) order by s.g) as hascm,
           array_agg(coalesce((select max(o) from unnest(c.sq) o where o < s.g and p1.mt[o] > s.g), 0) order by s.g) as sqo,
           array_agg(s.cls order by s.g) as cls, array_agg(s.pap order by s.g) as pap, array_agg(s.lit order by s.g) as lit,
           array_agg(s.isid order by s.g) as isid, array_agg(s.kwv order by s.g) as kwv, array_agg(coalesce(s.cls in ('FORTE', 'AMBIGUO', 'INDETERMINADO'), false) order by s.g) as trig,
           array_agg(coalesce(s.dv = '', false) order by s.g) as nev,
           array_agg(case when s.lit then exists (
             select 1 from sb3_fr f,
               lateral (select translate(regexp_replace(coalesce(substring(a.tok[s.g] from E'^(?:[EeNnBbXx]|[Uu]&)?''(.*)''$'),
                                                             substring(a.tok[s.g] from E'^\\$[^$]*\\$(.*)\\$[^$]*\\$$'), ''),
                                                    '[^A-Za-z0-9]', '', 'g'), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') as nrm offset 0) zz
             where position(f.f in zz.nrm) > 0 or (length(zz.nrm) >= 3 and position(zz.nrm in f.f) > 0)) else false end order by s.g) as frag,
           (select coalesce(array_agg(array_position(a.kk, d.ki::int) order by d.n), '{}') from unnest(m.dbki, m.dbkf) with ordinality d(ki, kf, n)
             where array_position(a.kk, d.ki::int) is not null and array_position(a.kk, d.kf::int) is not null) as dbi,
           (select coalesce(array_agg(array_position(a.kk, d.kf::int) order by d.n), '{}') from unnest(m.dbki, m.dbkf) with ordinality d(ki, kf, n)
             where array_position(a.kk, d.ki::int) is not null and array_position(a.kk, d.kf::int) is not null) as dbf,
           case when coalesce(m.dup, false) then 1
                when bool_or((s.lit or s.isid) and not (s.tem_nome and s.tem_dec and s.tem_pos)) then 2
                when exists (select 1 from (select jsonb_object_keys(m.nome) as k union all select jsonb_object_keys(m.papel)
                                            union all select jsonb_object_keys(m.dec) union all select jsonb_object_keys(m.pos) offset 0) kz
                             where not (kz.k::numeric = any(a.kk::numeric[]))) then 3 end as ct0
    from (
      select g,
             coalesce(a.tok[g] = '(' and p1.mt[g] is not null and a.tipo[g] = 'operador' and p1.nnp[g] < p1.mt[g]
                      and a.tipo[p1.nnp[g]] = 'identificador' and p1.low[p1.nnp[g]] in ('select', 'with', 'values'), false) as issq,
             case when a.tipo[g] = 'operador' and a.tok[g] in ('(', '[') and g > 1 and a.tipo[g - 1] in ('identificador', 'ident_aspas', 'ident_unicode')
                       and not (a.tipo[g - 1] = 'identificador' and p1.low[g - 1] in ('select', 'from', 'where', 'group', 'order', 'having', 'limit', 'offset', 'returning', 'values', 'set', 'into', 'then', 'else', 'elsif', 'when', 'loop', 'using', 'on', 'join', 'union', 'except', 'intersect', 'window', 'if', 'while', 'perform', 'return', 'execute', 'raise', 'begin', 'end', 'declare', 'insert', 'update', 'delete', 'for', 'foreach', 'exit', 'continue', 'case', 'returns', 'language', 'as', 'create', 'with', 'do', 'and', 'or', 'not', 'in', 'any', 'all', 'some', 'exists', 'array', 'row', 'values', 'is', 'like', 'ilike', 'between', 'distinct', 'variadic')) then p1.low[g - 1] end as fn,
             case when a.tipo[g] = 'operador' and a.tok[g] in ('(', '[') and g > 3 and a.tok[g - 2] = '.'
                       and a.tipo[g - 3] in ('identificador', 'ident_aspas', 'ident_unicode') then p1.low[g - 3] end as fq,
             m.nome ->> a.kk[g]::text as cls, m.papel ->> a.kk[g]::text as pap, m.dec ->> a.kk[g]::text as dv,
             coalesce(m.nome ? a.kk[g]::text, false) as tem_nome, coalesce(m.dec ? a.kk[g]::text, false) as tem_dec,
             coalesce(m.pos ? a.kk[g]::text, false) as tem_pos,
             a.tipo[g] in ('literal', 'literal_dolar') as lit, a.tipo[g] in ('identificador', 'ident_aspas', 'ident_unicode') as isid,
             case when a.tipo[g] = 'identificador' then p1.low[g] end as kwv
      from generate_series(1, a.n) g) s
    cross join lateral (
      select coalesce((select array_agg(p1.gk[h]) from generate_series(1, a.n) h where a.tok[h] = ',' and p1.gk[h] > 0), '{}') as cm,
             coalesce((select array_agg(h) from generate_series(1, a.n) h
                       where a.tok[h] = '(' and p1.mt[h] is not null and a.tipo[h] = 'operador' and p1.nnp[h] < p1.mt[h]
                         and a.tipo[p1.nnp[h]] = 'identificador' and p1.low[p1.nnp[h]] in ('select', 'with', 'values')), '{}') as sq) c
  ) p2
),
-- [L] decisão das regras por leitura (campo isolado: sem junção entre campos)
sb3_l as materialized (
  select e.id, e.modo, r.dec, r.g9, r.ct, r.g6c, r.opaco, r.seg
  from sb3_e e cross join lateral (
  -- [W] interpretador da descida recursiva: cada linha é uma tarefa (filhas) ou um fato (F:*) com caminho ordenável
  with recursive w(p, tp, sq, k, a, b, j, rg, rc, rf, bnd) as (
    select array[0]::bigint[], array[]::bigint[], 0, 'STMTS'::text, 1, e.n + 1, null::jsonb, null::jsonb, null::jsonb, null::jsonb, null::jsonb
    where e.ok
    union all
    select case when x.f then case when x.v ? 'o' then w.p || (x.v ->> 'o')::bigint else w.p end
                else w.p || coalesce((x.v ->> 'o')::bigint, 2 * (x.n - 1)) end,
           w.p, x.n::int, x.v ->> 'k', (x.v ->> 'a')::int, (x.v ->> 'b')::int, x.v -> 'j', x.v -> 'rg', x.v -> 'rc', x.v -> 'rf', x.v -> 'bnd'
    from w
    cross join lateral (select case w.k when 'ATOMC' then (select jsonb_build_object('c', case
   when x.lt = 'TUPLA' and x.rt = 'ROWS' then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select r.n, 0, jsonb_strip_nulls(jsonb_build_object('k', 'ROWU', 'j', jsonb_build_object('cols', x.cu, 'el', r.v, 'regra', 'R3'))) from jsonb_array_elements(x.r -> 'r') with ordinality r(v, n) offset 0) q(s1, s2, v))
   when x.lt = 'TUPLA' and x.rt = 'TUPLA' then case when (select bool_and(u ->> 't' in ('COL', 'JSON')) from jsonb_array_elements(x.ru) u)
        then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'ROWU', 'j', jsonb_build_object('cols', x.ru, 'el', x.l -> 'p', 'regra', 'R3')))) else jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'ROWU', 'j', jsonb_build_object('cols', x.cu, 'el', x.r -> 'p', 'regra', 'R3')))) end
   when x.lt = 'TUPLA' and x.rt = 'INLISTA' then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select r.n, 0, jsonb_strip_nulls(jsonb_build_object('k', 'ROWU', 'j', jsonb_build_object('cols', x.cu, 'el', r.v, 'regra', 'R3')))
        from jsonb_array_elements((select case when jsonb_array_length(q.rows2) = 1 and jsonb_array_length(q.rows2 -> 0) = 1 and jsonb_array_length(x.cu) > 1
                                              then jsonb_build_array(x.r -> 'p') else q.rows2 end
                                   from (select coalesce(jsonb_agg(case when s.u ->> 't' = 'TUPLA' then s.u -> 'p' else jsonb_build_array(s.v) end order by s.n), '[]'::jsonb) as rows2
                                         from (select p.v, p.n, (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((p.v ->> 0)::int) + _pz.k, ((p.v ->> 1)::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((p.v ->> 1)::int) - ((p.v ->> 0)::int), 0) / 2 + 1) t where not coalesce((((p.v ->> 1)::int) - t) - (((p.v ->> 0)::int) + t) >= 2 and e.tok[((p.v ->> 0)::int) + t] = '(' and e.mt[((p.v ->> 0)::int) + t] = (((p.v ->> 1)::int) - t) - 1 and not e.issq[((p.v ->> 0)::int) + t] and not e.hascm[((p.v ->> 0)::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((p.v ->> 0)::int)::int, ((p.v ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) as u
                                               from jsonb_array_elements(x.r -> 'p') with ordinality p(v, n) offset 0) s offset 0) q)) with ordinality r(v, n) offset 0) q(s1, s2, v))
   when x.rt in ('INLISTA', 'ANYLISTA') or x.lt in ('INLISTA', 'ANYLISTA') then (select jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'LISTA', 'j', jsonb_build_object('L', y.bb, 'ev', y.ev, 'colu', y.aa, 'sens', coalesce((y.info ->> 0)::boolean, false)), 'rg', w.rg, 'rc', w.rc, 'rf', w.rf)))
        || case when y.aa ->> 't' not in ('COL', 'JSON') then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'SIDE', 'j', jsonb_build_object('U', y.aa), 'rg', w.rg, 'rc', w.rc, 'rf', w.rf))) else '[]'::jsonb end
        from (select v.*, case when not (v.info ->> 0)::boolean and v.info ->> 1 = 'CHAVE' then 'E2' when not (v.info ->> 0)::boolean and v.info ->> 1 = 'CLASSIFICADOR' then 'A' end as ev
              from (select u.aa, u.bb, (case u.aa ->> 't' when 'COL' then jsonb_build_array(e.trig[(u.aa ->> 'i')::int], coalesce(e.pap[(u.aa ->> 'i')::int], 'DESCONHECIDO')) when 'JSON' then jsonb_build_array(e.trig[(u.aa ->> 'i')::int], 'DESCONHECIDO') end) as info from (select case when x.rt in ('INLISTA', 'ANYLISTA') then x.l else x.r end as aa,
                                                                        case when x.rt in ('INLISTA', 'ANYLISTA') then x.r else x.l end as bb offset 0) u offset 0) v offset 0) y)
   else jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'SIDE', 'o', 2, 'j', jsonb_build_object('U', x.l, 'info', (case x.r ->> 't' when 'COL' then jsonb_build_array(e.trig[(x.r ->> 'i')::int], coalesce(e.pap[(x.r ->> 'i')::int], 'DESCONHECIDO')) when 'JSON' then jsonb_build_array(e.trig[(x.r ->> 'i')::int], 'DESCONHECIDO') end)), 'rg', w.rg, 'rc', w.rc, 'rf', w.rf)),
                          jsonb_strip_nulls(jsonb_build_object('k', 'SIDE', 'o', 4, 'j', jsonb_build_object('U', x.r, 'info', (case x.l ->> 't' when 'COL' then jsonb_build_array(e.trig[(x.l ->> 'i')::int], coalesce(e.pap[(x.l ->> 'i')::int], 'DESCONHECIDO')) when 'JSON' then jsonb_build_array(e.trig[(x.l ->> 'i')::int], 'DESCONHECIDO') end)), 'rg', w.rg, 'rc', w.rc, 'rf', w.rf))) end, 'f', case
   when x.lt = 'TUPLA' and x.rt in ('ROWS', 'TUPLA', 'INLISTA') then '[]'::jsonb
   when x.rt in ('INLISTA', 'ANYLISTA') then case when (x.l ->> 't' = 'COL' and e.pap[(x.l ->> 'i')::int] is null) then jsonb_build_array(jsonb_build_object('k', 'F:CT', 'j', '{}'::jsonb)) else '[]'::jsonb end
   when x.lt in ('INLISTA', 'ANYLISTA') then case when (x.r ->> 't' = 'COL' and e.pap[(x.r ->> 'i')::int] is null) then jsonb_build_array(jsonb_build_object('k', 'F:CT', 'j', '{}'::jsonb)) else '[]'::jsonb end
   else (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select 1, 0, jsonb_build_object('k', 'F:CT', 'j', '{}'::jsonb) where (x.l ->> 't' = 'COL' and e.pap[(x.l ->> 'i')::int] is null) union all select 2, 0, jsonb_build_object('k', 'F:CT', 'j', '{}'::jsonb) where (x.r ->> 't' = 'COL' and e.pap[(x.r ->> 'i')::int] is null)
                 union all select 3, 0, jsonb_build_object('k', 'F:PUT', 'o', 0, 'j', jsonb_build_object('i', (x.l ->> 'i')::int, 'dec', 'PRESERVAR', 'regra', 'R1', 'ev', '(b)')) where x.lt = 'JSON'
                 union all select 4, 0, jsonb_build_object('k', 'F:PUT', 'o', 0, 'j', jsonb_build_object('i', (x.r ->> 'i')::int, 'dec', 'PRESERVAR', 'regra', 'R1', 'ev', '(b)')) where x.rt = 'JSON' offset 0) q(s1, s2, v)) end)
  from (select y.*, case when y.lt = 'TUPLA' and y.rt in ('ROWS', 'TUPLA', 'INLISTA') then (select coalesce(jsonb_agg((select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((_np.v ->> 0)::int) + _pz.k, ((_np.v ->> 1)::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((_np.v ->> 1)::int) - ((_np.v ->> 0)::int), 0) / 2 + 1) t where not coalesce((((_np.v ->> 1)::int) - t) - (((_np.v ->> 0)::int) + t) >= 2 and e.tok[((_np.v ->> 0)::int) + t] = '(' and e.mt[((_np.v ->> 0)::int) + t] = (((_np.v ->> 1)::int) - t) - 1 and not e.issq[((_np.v ->> 0)::int) + t] and not e.hascm[((_np.v ->> 0)::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((_np.v ->> 0)::int)::int, ((_np.v ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) order by _np.n), '[]'::jsonb) from jsonb_array_elements(y.l -> 'p') with ordinality _np(v, n)) end as cu,
               case when y.lt = 'TUPLA' and y.rt = 'TUPLA' then (select coalesce(jsonb_agg((select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((_np.v ->> 0)::int) + _pz.k, ((_np.v ->> 1)::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((_np.v ->> 1)::int) - ((_np.v ->> 0)::int), 0) / 2 + 1) t where not coalesce((((_np.v ->> 1)::int) - t) - (((_np.v ->> 0)::int) + t) >= 2 and e.tok[((_np.v ->> 0)::int) + t] = '(' and e.mt[((_np.v ->> 0)::int) + t] = (((_np.v ->> 1)::int) - t) - 1 and not e.issq[((_np.v ->> 0)::int) + t] and not e.hascm[((_np.v ->> 0)::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((_np.v ->> 0)::int)::int, ((_np.v ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) order by _np.n), '[]'::jsonb) from jsonb_array_elements(y.r -> 'p') with ordinality _np(v, n)) end as ru
        from (select w.j -> 'L' as l, w.j -> 'R' as r, w.j -> 'L' ->> 't' as lt, w.j -> 'R' ->> 't' as rt offset 0) y offset 0) x) when 'BOOLROOT' then (select jsonb_build_object('c', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select d.n, 0, jsonb_strip_nulls(jsonb_build_object('k', 'GROUP', 'j', jsonb_build_object('at', (with recursive _cc(a, b, o, d) as (
    select ((d.v ->> 0)::int)::int, ((d.v ->> 1)::int)::int, array[]::int[], false
    union all
    select _cn.a, _cn.b, _cc.o || _cn.o, _cn.d from _cc cross join lateral (
      select _cr.* from (select _cq.p[1] as a2, _cq.p[2] as b2 from (select (select array[(_cc.a) + _pz.k, (_cc.b) - _pz.k] from (select min(t) as k from generate_series(0, greatest((_cc.b) - (_cc.a), 0) / 2 + 1) t where not coalesce(((_cc.b) - t) - ((_cc.a) + t) >= 2 and e.tok[(_cc.a) + t] = '(' and e.mt[(_cc.a) + t] = ((_cc.b) - t) - 1 and not e.issq[(_cc.a) + t] and not e.hascm[(_cc.a) + t], false) offset 0) _pz) as p offset 0) _cq offset 0) _cs
      cross join lateral (select (select coalesce(array_remove(array_agg((select min(h) from generate_series((_cs.a2), (_cs.b2) - 1) h where (e.gk[h] < (_cs.a2) or e.mt[e.gk[h]] >= (_cs.b2)) and h > g and e.kwv[h] = 'and')), null), '{}'::int[]) from generate_series((_cs.a2), (_cs.b2) - 1) g where (e.gk[g] < (_cs.a2) or e.mt[e.gk[g]] >= (_cs.b2)) and e.kwv[g] = 'between') as v offset 0) _cbt
      cross join lateral (select (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_cs.a2)) as x, _ss.g as y from (select g from generate_series((_cs.a2), (_cs.b2) - 1) g where (e.gk[g] < (_cs.a2) or e.mt[e.gk[g]] >= (_cs.b2)) and (e.kwv[g] in ('and', 'or') and not (g = any(_cbt.v))) union all select (_cs.b2) offset 0) _ss offset 0) _sz) as ps offset 0) _cpt
      cross join lateral (
        select (_cx.v ->> 0)::int as a, (_cx.v ->> 1)::int as b, _cx.n::int as o, false as d
        from jsonb_array_elements(_cpt.ps) with ordinality _cx(v, n) where jsonb_array_length(_cpt.ps) > 1
        union all
        select _cz.ra, _cz.rb, 0, _cz.rd from (
          select case when _cy.cnd and _cy.cnd2 and (_cy.x, _cy.y) <> (_cc.a, _cc.b) then _cy.x when _cy.cnd and _cy.cnd2 then _cy.x2 else _cy.x end as ra,
                 case when _cy.cnd and _cy.cnd2 and (_cy.x, _cy.y) <> (_cc.a, _cc.b) then _cy.y when _cy.cnd and _cy.cnd2 then _cy.y2 else _cy.y end as rb,
                 not (_cy.cnd and _cy.cnd2 and (_cy.x, _cy.y) <> (_cc.a, _cc.b)) as rd
          from (select _cv.x, _cv.y, _cv.cnd, _csp2.p[1] as x2, _csp2.p[2] as y2,
                       ((_csp2.p[1], _csp2.p[2]) <> (_cv.x, _cv.y) or (_cv.x, _cv.y) <> (_cs.a2, _cs.b2)) as cnd2
                from (select _cw0.x, _cs.b2 as y,
                             (((_cw0.x, _cs.b2) <> (_cc.a, _cc.b) and (_cw0.x, _cs.b2) <> (_cs.a2, _cs.b2)) or coalesce((_cs.b2) - (_cw0.x) >= 2 and e.tok[_cw0.x] = '(' and e.mt[_cw0.x] = (_cs.b2) - 1 and not e.issq[_cw0.x] and not e.hascm[_cw0.x], false)) as cnd
                      from (select (select min(h) from generate_series(_cs.a2, _cs.b2) h where h = _cs.b2 or e.kwv[h] is distinct from 'not') as x offset 0) _cw0 offset 0) _cv
                cross join lateral (select (select array[(_cv.x) + _pz.k, (_cv.y) - _pz.k] from (select min(t) as k from generate_series(0, greatest((_cv.y) - (_cv.x), 0) / 2 + 1) t where not coalesce(((_cv.y) - t) - ((_cv.x) + t) >= 2 and e.tok[(_cv.x) + t] = '(' and e.mt[(_cv.x) + t] = ((_cv.y) - t) - 1 and not e.issq[(_cv.x) + t] and not e.hascm[(_cv.x) + t], false) offset 0) _pz) as p offset 0) _csp2 offset 0) _cy) _cz
        where jsonb_array_length(_cpt.ps) = 1
      ) _cr
    ) _cn where not _cc.d)
  select coalesce(jsonb_agg(jsonb_build_array(_cc.a, _cc.b) order by _cc.o), '[]'::jsonb) from _cc where _cc.d), 'fo', false)))
   from jsonb_array_elements((with recursive _dc(a, b, o, d) as (
    select (w.a)::int, (w.b)::int, array[]::int[], false
    union all
    select _dn.a, _dn.b, _dc.o || _dn.o, _dn.d from _dc cross join lateral (
      select _dr.* from (select _dq.p[1] as a2, _dq.p[2] as b2 from (select (select array[(_dc.a) + _pz.k, (_dc.b) - _pz.k] from (select min(t) as k from generate_series(0, greatest((_dc.b) - (_dc.a), 0) / 2 + 1) t where not coalesce(((_dc.b) - t) - ((_dc.a) + t) >= 2 and e.tok[(_dc.a) + t] = '(' and e.mt[(_dc.a) + t] = ((_dc.b) - t) - 1 and not e.issq[(_dc.a) + t] and not e.hascm[(_dc.a) + t], false) offset 0) _pz) as p offset 0) _dq offset 0) _ds
      cross join lateral (select (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_ds.a2)) as x, _ss.g as y from (select g from generate_series((_ds.a2), (_ds.b2) - 1) g where (e.gk[g] < (_ds.a2) or e.mt[e.gk[g]] >= (_ds.b2)) and (e.kwv[g] = 'or') union all select (_ds.b2) offset 0) _ss offset 0) _sz) as ps offset 0) _dpt
      cross join lateral (
        select (_dx.v ->> 0)::int as a, (_dx.v ->> 1)::int as b, _dx.n::int as o, false as d
        from jsonb_array_elements(_dpt.ps) with ordinality _dx(v, n) where jsonb_array_length(_dpt.ps) > 1
        union all select _dc.a, _dc.b, 0, true where jsonb_array_length(_dpt.ps) = 1) _dr
    ) _dn where not _dc.d)
  select coalesce(jsonb_agg(jsonb_build_array(_dc.a, _dc.b) order by _dc.o), '[]'::jsonb) from _dc where _dc.d)) with ordinality d(v, n) where w.a < w.b offset 0) q(s1, s2, v)), 'f', '[]'::jsonb)) when 'CALL' then (select jsonb_build_object('c', case
   when x.br = 1 then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select pr.n, 0, jsonb_strip_nulls(jsonb_build_object('k', 'WALK', 'o', 2 * pr.kx, 'a', pr.kx, 'b', pr.ky, 'rc', w.rc, 'rf', w.rf)) from (select (k.v ->> 0)::int as kx, (k.v ->> 1)::int as ky, (v.v ->> 0)::int as vx, (v.v ->> 1)::int as vy, k.n
          from jsonb_array_elements(x.a) with ordinality k(v, n) join jsonb_array_elements(x.a) with ordinality v(v, n) on v.n = k.n + 1
          where k.n % 2 = 1 offset 0) pr cross join lateral (select (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[(pr.kx) + _pz.k, (pr.ky) - _pz.k] from (select min(t) as k from generate_series(0, greatest((pr.ky) - (pr.kx), 0) / 2 + 1) t where not coalesce(((pr.ky) - t) - ((pr.kx) + t) >= 2 and e.tok[(pr.kx) + t] = '(' and e.mt[(pr.kx) + t] = ((pr.ky) - t) - 1 and not e.issq[(pr.kx) + t] and not e.hascm[(pr.kx) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select (pr.kx)::int, (pr.ky)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) as ku offset 0) kq where kq.ku ->> 't' <> 'LIT'
        union all select pr.n, 1, jsonb_strip_nulls(jsonb_build_object('k', 'WALK', 'o', 2 * pr.vx, 'a', pr.vx, 'b', pr.vy, 'rc', w.rc, 'rf', w.rf)) from (select (k.v ->> 0)::int as kx, (k.v ->> 1)::int as ky, (v.v ->> 0)::int as vx, (v.v ->> 1)::int as vy, k.n
          from jsonb_array_elements(x.a) with ordinality k(v, n) join jsonb_array_elements(x.a) with ordinality v(v, n) on v.n = k.n + 1
          where k.n % 2 = 1 offset 0) pr cross join lateral (select (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[(pr.kx) + _pz.k, (pr.ky) - _pz.k] from (select min(t) as k from generate_series(0, greatest((pr.ky) - (pr.kx), 0) / 2 + 1) t where not coalesce(((pr.ky) - t) - ((pr.kx) + t) >= 2 and e.tok[(pr.kx) + t] = '(' and e.mt[(pr.kx) + t] = ((pr.ky) - t) - 1 and not e.issq[(pr.kx) + t] and not e.hascm[(pr.kx) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select (pr.kx)::int, (pr.ky)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) as ku offset 0) kq where kq.ku ->> 't' <> 'LIT'
        union all select pr.n, 2, case when coalesce(kq.ku ->> 't' = 'LIT' and exists (select 1 from jsonb_array_elements_text(kq.ku -> 'l') z(v) where e.trig[z.v::int]), false) then jsonb_strip_nulls(jsonb_build_object('k', 'MASKR', 'o', 2 * pr.vx, 'a', pr.vx, 'b', pr.vy, 'j', jsonb_build_object('regra', 'R1' || (select case when exists (select 1 from generate_series((_8q.p[1]), (_8q.p[2]) - 1) g where (e.gk[g] < (_8q.p[1]) or e.mt[e.gk[g]] >= (_8q.p[2])) and (e.tok[g] = '||')) or (case when (_8q.p[2]) - (_8q.p[1]) >= 3 and e.tok[(_8q.p[2]) - 1] = ')' and e.mt[(_8q.p[2]) - 1] is not null and e.fn[e.mt[(_8q.p[2]) - 1]] in ('concat', 'concat_ws', 'format') and (e.mt[(_8q.p[2]) - 1] - (_8q.p[1]) = 1 or (e.mt[(_8q.p[2]) - 1] - (_8q.p[1]) = 3 and e.tok[(_8q.p[1]) + 1] = '.')) then e.mt[(_8q.p[2]) - 1] end) is not null then '+R8' else '' end from (select (with recursive _tsp(a, b, d) as (select (pr.vx)::int, (pr.vy)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p offset 0) _8q))))
                                       else jsonb_strip_nulls(jsonb_build_object('k', 'R1NS', 'o', 2 * pr.vx, 'a', pr.vx, 'b', pr.vy, 'rc', w.rc, 'rf', w.rf)) end from (select (k.v ->> 0)::int as kx, (k.v ->> 1)::int as ky, (v.v ->> 0)::int as vx, (v.v ->> 1)::int as vy, k.n
          from jsonb_array_elements(x.a) with ordinality k(v, n) join jsonb_array_elements(x.a) with ordinality v(v, n) on v.n = k.n + 1
          where k.n % 2 = 1 offset 0) pr cross join lateral (select (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[(pr.kx) + _pz.k, (pr.ky) - _pz.k] from (select min(t) as k from generate_series(0, greatest((pr.ky) - (pr.kx), 0) / 2 + 1) t where not coalesce(((pr.ky) - t) - ((pr.kx) + t) >= 2 and e.tok[(pr.kx) + t] = '(' and e.mt[(pr.kx) + t] = ((pr.ky) - t) - 1 and not e.issq[(pr.kx) + t] and not e.hascm[(pr.kx) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select (pr.kx)::int, (pr.ky)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) as ku offset 0) kq where kq.ku ->> 't' = 'LIT' offset 0) q(s1, s2, v))
   when x.br = 2 and x.kn is not null and x.vv is not null then case when sc.ku ->> 't' <> 'LIT'
        then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'WALK', 'o', 2, 'a', (x.kn ->> 0)::int, 'b', (x.kn ->> 1)::int, 'rc', w.rc, 'rf', w.rf)), jsonb_strip_nulls(jsonb_build_object('k', 'WALK', 'o', 4, 'a', (x.vv ->> 0)::int, 'b', (x.vv ->> 1)::int, 'rc', w.rc, 'rf', w.rf)))
        when coalesce(sc.ku ->> 't' = 'LIT' and exists (select 1 from jsonb_array_elements_text(sc.ku -> 'l') z(v) where e.trig[z.v::int]), false) then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'MASKR', 'o', 2, 'a', (x.vv ->> 0)::int, 'b', (x.vv ->> 1)::int, 'j', jsonb_build_object('regra', 'R1' || (select case when exists (select 1 from generate_series((_8q.p[1]), (_8q.p[2]) - 1) g where (e.gk[g] < (_8q.p[1]) or e.mt[e.gk[g]] >= (_8q.p[2])) and (e.tok[g] = '||')) or (case when (_8q.p[2]) - (_8q.p[1]) >= 3 and e.tok[(_8q.p[2]) - 1] = ')' and e.mt[(_8q.p[2]) - 1] is not null and e.fn[e.mt[(_8q.p[2]) - 1]] in ('concat', 'concat_ws', 'format') and (e.mt[(_8q.p[2]) - 1] - (_8q.p[1]) = 1 or (e.mt[(_8q.p[2]) - 1] - (_8q.p[1]) = 3 and e.tok[(_8q.p[1]) + 1] = '.')) then e.mt[(_8q.p[2]) - 1] end) is not null then '+R8' else '' end from (select (with recursive _tsp(a, b, d) as (select ((x.vv ->> 0)::int)::int, ((x.vv ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p offset 0) _8q)))))
        else jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'R1NS', 'o', 2, 'a', (x.vv ->> 0)::int, 'b', (x.vv ->> 1)::int, 'rc', w.rc, 'rf', w.rf))) end
   when x.br = 2 then '[]'::jsonb
   when x.br = 3 and x.na = 1 and ob.u0 ->> 't' = 'LISTA' then (select jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'PAIRS', 'j', jsonb_build_object('ks', (select coalesce(jsonb_agg(p.v order by p.n), '[]'::jsonb) from jsonb_array_elements(el.s) with ordinality p(v, n) where p.n % 2 = 1), 'vs', (select coalesce(jsonb_agg(p.v order by p.n), '[]'::jsonb) from jsonb_array_elements(el.s) with ordinality p(v, n) where p.n % 2 = 0)), 'rc', w.rc, 'rf', w.rf)))
        from (select (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, ((ob.u0 ->> 'x')::int)) as x, _ss.g as y from (select g from generate_series(((ob.u0 ->> 'x')::int), ((ob.u0 ->> 'y')::int) - 1) g where (e.gk[g] < ((ob.u0 ->> 'x')::int) or e.mt[e.gk[g]] >= ((ob.u0 ->> 'y')::int)) and (e.tok[g] = ',') union all select ((ob.u0 ->> 'y')::int) offset 0) _ss offset 0) _sz) as s offset 0) el)
   when x.br = 3 and x.na = 2 and ob.u0 ->> 't' = 'LISTA' and ob.u1 ->> 't' = 'LISTA' then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'PAIRS', 'j', jsonb_build_object('ks', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, ((ob.u0 ->> 'x')::int)) as x, _ss.g as y from (select g from generate_series(((ob.u0 ->> 'x')::int), ((ob.u0 ->> 'y')::int) - 1) g where (e.gk[g] < ((ob.u0 ->> 'x')::int) or e.mt[e.gk[g]] >= ((ob.u0 ->> 'y')::int)) and (e.tok[g] = ',') union all select ((ob.u0 ->> 'y')::int) offset 0) _ss offset 0) _sz), 'vs', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, ((ob.u1 ->> 'x')::int)) as x, _ss.g as y from (select g from generate_series(((ob.u1 ->> 'x')::int), ((ob.u1 ->> 'y')::int) - 1) g where (e.gk[g] < ((ob.u1 ->> 'x')::int) or e.mt[e.gk[g]] >= ((ob.u1 ->> 'y')::int)) and (e.tok[g] = ',') union all select ((ob.u1 ->> 'y')::int) offset 0) _ss offset 0) _sz)), 'rc', w.rc, 'rf', w.rf)))
   when x.br = 3 and ((x.na = 1 and ob.u0 ->> 't' in ('LIT', 'LISTALIT')) or (x.na = 2 and ob.u0 ->> 't' = 'LIT' and ob.u1 ->> 't' = 'LIT')) then '[]'::jsonb
   when x.pz is not null then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select ar.n, 0, jsonb_strip_nulls(jsonb_build_object('k', 'MASKR', 'o', 2 * (ar.v ->> 0)::int, 'a', (ar.v ->> 0)::int, 'b', (ar.v ->> 1)::int, 'j', jsonb_build_object('regra', 'R1'))) from jsonb_array_elements(x.a) with ordinality ar(v, n) where ar.n = x.pz offset 0) q(s1, s2, v))
   when x.e1 is not null then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select ar.n, 0, jsonb_strip_nulls(jsonb_build_object('k', 'WALK', 'o', 2 * (ar.v ->> 0)::int, 'a', (ar.v ->> 0)::int, 'b', (ar.v ->> 1)::int, 'rc', w.rc, 'rf', w.rf)) from jsonb_array_elements(x.a) with ordinality ar(v, n) where ar.n < x.e1 offset 0) q(s1, s2, v))
   when x.n in ('concat', 'concat_ws', 'format') and (x.q is null or x.q = 'pg_catalog') then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select ar.n, 0, jsonb_strip_nulls(jsonb_build_object('k', 'WALK', 'o', 2 * (ar.v ->> 0)::int, 'a', (ar.v ->> 0)::int, 'b', (ar.v ->> 1)::int, 'rc', w.rc, 'rf', w.rf)) from jsonb_array_elements(x.a) with ordinality ar(v, n) offset 0) q(s1, s2, v))
   else jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'UNKCALL', 'j', jsonb_build_object('A', x.a), 'rc', w.rc, 'rf', w.rf))) end, 'f', case
   when x.br = 1 then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select 0, 0, jsonb_build_object('k', 'F:G9', 'j', jsonb_build_object('m', 'associacao_indeterminavel')) where jsonb_array_length(x.a) % 2 = 1
        union all select pr.n, 0, jsonb_build_object('k', 'F:G9', 'j', jsonb_build_object('m', 'chave_dinamica')) from (select (k.v ->> 0)::int as kx, (k.v ->> 1)::int as ky, (v.v ->> 0)::int as vx, (v.v ->> 1)::int as vy, k.n
          from jsonb_array_elements(x.a) with ordinality k(v, n) join jsonb_array_elements(x.a) with ordinality v(v, n) on v.n = k.n + 1
          where k.n % 2 = 1 offset 0) pr cross join lateral (select (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[(pr.kx) + _pz.k, (pr.ky) - _pz.k] from (select min(t) as k from generate_series(0, greatest((pr.ky) - (pr.kx), 0) / 2 + 1) t where not coalesce(((pr.ky) - t) - ((pr.kx) + t) >= 2 and e.tok[(pr.kx) + t] = '(' and e.mt[(pr.kx) + t] = ((pr.ky) - t) - 1 and not e.issq[(pr.kx) + t] and not e.hascm[(pr.kx) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select (pr.kx)::int, (pr.ky)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) as ku offset 0) kq where kq.ku ->> 't' <> 'LIT'
              and cardinality((select coalesce(array_agg(g order by g), '{}'::int[]) from generate_series((pr.vx), (pr.vy) - 1) g where e.lit[g] and not e.nev[g] and (e.sqo[g] < (pr.vx) or e.mt[e.sqo[g]] >= (pr.vy)))) > 0 and not (select coalesce(e.tok[_9q.p[1]] = '(' and e.mt[_9q.p[1]] = _9q.p[2] - 1 and e.issq[_9q.p[1]], false) from (select (with recursive _tsp(a, b, d) as (select (pr.vx)::int, (pr.vy)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p offset 0) _9q)
        union all select pr.n, l.v::int, jsonb_build_object('k', 'F:PUT', 'o', 2 * pr.kx, 'j', jsonb_build_object('i', l.v::int, 'dec', 'PRESERVAR', 'regra', 'R1', 'ev', '(b)')) from (select (k.v ->> 0)::int as kx, (k.v ->> 1)::int as ky, (v.v ->> 0)::int as vx, (v.v ->> 1)::int as vy, k.n
          from jsonb_array_elements(x.a) with ordinality k(v, n) join jsonb_array_elements(x.a) with ordinality v(v, n) on v.n = k.n + 1
          where k.n % 2 = 1 offset 0) pr cross join lateral (select (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[(pr.kx) + _pz.k, (pr.ky) - _pz.k] from (select min(t) as k from generate_series(0, greatest((pr.ky) - (pr.kx), 0) / 2 + 1) t where not coalesce(((pr.ky) - t) - ((pr.kx) + t) >= 2 and e.tok[(pr.kx) + t] = '(' and e.mt[(pr.kx) + t] = ((pr.ky) - t) - 1 and not e.issq[(pr.kx) + t] and not e.hascm[(pr.kx) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select (pr.kx)::int, (pr.ky)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) as ku offset 0) kq
              cross join lateral jsonb_array_elements_text(kq.ku -> 'l') l(v) where kq.ku ->> 't' = 'LIT' offset 0) q(s1, s2, v))
   when x.br = 2 then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select 0, 0, jsonb_build_object('k', 'F:G9', 'j', jsonb_build_object('m', 'chave_dinamica')) where x.kn is not null and x.vv is not null and sc.ku ->> 't' <> 'LIT'
              and cardinality((select coalesce(array_agg(g order by g), '{}'::int[]) from generate_series(((x.vv ->> 0)::int), ((x.vv ->> 1)::int) - 1) g where e.lit[g] and not e.nev[g] and (e.sqo[g] < ((x.vv ->> 0)::int) or e.mt[e.sqo[g]] >= ((x.vv ->> 1)::int)))) > 0
        union all select 1, l.v::int, jsonb_build_object('k', 'F:PUT', 'o', 0, 'j', jsonb_build_object('i', l.v::int, 'dec', 'PRESERVAR', 'regra', 'R1', 'ev', '(b)')) from jsonb_array_elements_text(sc.ku -> 'l') l(v)
              where x.kn is not null and x.vv is not null and sc.ku ->> 't' = 'LIT'
        union all select 2 + ar.n, l, jsonb_build_object('k', 'F:PUT', 'o', 2000000000, 'j', jsonb_build_object('i', l, 'dec', 'PRESERVAR', 'regra', 'R1', 'ev', '(b)')) from jsonb_array_elements(x.a) with ordinality ar(v, n) cross join lateral unnest((select coalesce(array_agg(g order by g), '{}'::int[]) from generate_series(((ar.v ->> 0)::int), ((ar.v ->> 1)::int) - 1) g where e.lit[g] and (e.sqo[g] < ((ar.v ->> 0)::int) or e.mt[e.sqo[g]] >= ((ar.v ->> 1)::int)))) l
              where ar.n is distinct from x.kni and ar.n is distinct from x.vvi offset 0) q(s1, s2, v))
   when x.br = 3 and x.na = 1 and ob.u0 ->> 't' = 'LISTA' then case when jsonb_array_length((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, ((ob.u0 ->> 'x')::int)) as x, _ss.g as y from (select g from generate_series(((ob.u0 ->> 'x')::int), ((ob.u0 ->> 'y')::int) - 1) g where (e.gk[g] < ((ob.u0 ->> 'x')::int) or e.mt[e.gk[g]] >= ((ob.u0 ->> 'y')::int)) and (e.tok[g] = ',') union all select ((ob.u0 ->> 'y')::int) offset 0) _ss offset 0) _sz)) % 2 = 1
        then jsonb_build_array(jsonb_build_object('k', 'F:G9', 'j', jsonb_build_object('m', 'associacao_indeterminavel'))) else '[]'::jsonb end
   when x.br = 3 and x.na = 2 and ob.u0 ->> 't' = 'LISTA' and ob.u1 ->> 't' = 'LISTA' then case when jsonb_array_length((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, ((ob.u0 ->> 'x')::int)) as x, _ss.g as y from (select g from generate_series(((ob.u0 ->> 'x')::int), ((ob.u0 ->> 'y')::int) - 1) g where (e.gk[g] < ((ob.u0 ->> 'x')::int) or e.mt[e.gk[g]] >= ((ob.u0 ->> 'y')::int)) and (e.tok[g] = ',') union all select ((ob.u0 ->> 'y')::int) offset 0) _ss offset 0) _sz))
        <> jsonb_array_length((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, ((ob.u1 ->> 'x')::int)) as x, _ss.g as y from (select g from generate_series(((ob.u1 ->> 'x')::int), ((ob.u1 ->> 'y')::int) - 1) g where (e.gk[g] < ((ob.u1 ->> 'x')::int) or e.mt[e.gk[g]] >= ((ob.u1 ->> 'y')::int)) and (e.tok[g] = ',') union all select ((ob.u1 ->> 'y')::int) offset 0) _ss offset 0) _sz)) then jsonb_build_array(jsonb_build_object('k', 'F:G9', 'j', jsonb_build_object('m', 'associacao_indeterminavel'))) else '[]'::jsonb end
   when x.br = 3 and ((x.na = 1 and ob.u0 ->> 't' in ('LIT', 'LISTALIT')) or (x.na = 2 and ob.u0 ->> 't' = 'LIT' and ob.u1 ->> 't' = 'LIT')) then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (
        select u.n, 0, case when e.trig[u.l] then jsonb_build_object('k', 'F:G9', 'j', jsonb_build_object('m', 'associacao_indeterminavel')) else jsonb_build_object('k', 'F:PUT', 'o', 0, 'j', jsonb_build_object('i', u.l, 'dec', 'PRESERVAR', 'regra', 'R1', 'ev', '(b)')) end
        from (select 1 as n, case when ob.u0 ->> 't' = 'LIT' then (ob.u0 -> 'l' ->> 0)::int else (ob.u0 ->> 'i')::int end as l
              union all select 2, (ob.u1 -> 'l' ->> 0)::int where x.na = 2 offset 0) u) q(s1, s2, v))
   when x.pz is not null then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select ar.n, l, jsonb_build_object('k', 'F:PUT', 'o', 2 * (ar.v ->> 0)::int, 'j', jsonb_build_object('i', l, 'dec', 'PRESERVAR', 'regra', 'R1', 'ev', '(b)')) from jsonb_array_elements(x.a) with ordinality ar(v, n) cross join lateral unnest((select coalesce(array_agg(g order by g), '{}'::int[]) from generate_series(((ar.v ->> 0)::int), ((ar.v ->> 1)::int) - 1) g where e.lit[g] and (e.sqo[g] < ((ar.v ->> 0)::int) or e.mt[e.sqo[g]] >= ((ar.v ->> 1)::int)))) l where ar.n <> x.pz offset 0) q(s1, s2, v))
   when x.e1 is not null then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select ar.n, l, jsonb_build_object('k', 'F:PUT', 'o', 2 * (ar.v ->> 0)::int, 'j', jsonb_build_object('i', l, 'dec', 'PRESERVAR', 'regra', 'R6', 'ev', '(d)')) from jsonb_array_elements(x.a) with ordinality ar(v, n) cross join lateral unnest((select coalesce(array_agg(g order by g), '{}'::int[]) from generate_series(((ar.v ->> 0)::int), ((ar.v ->> 1)::int) - 1) g where e.lit[g] and (e.sqo[g] < ((ar.v ->> 0)::int) or e.mt[e.sqo[g]] >= ((ar.v ->> 1)::int)))) l where ar.n >= x.e1 offset 0) q(s1, s2, v))
   else '[]'::jsonb end)
  from (select y.*, case when y.br = 0 then case when y.n = 'create_secret' and y.q = 'vault' then 1 when y.n = 'update_secret' and y.q = 'vault' then 2 when y.n = 'crypt' and (y.q is null or y.q in ('pg_catalog', 'public', 'extensions')) then 1 when y.n = 'pgp_sym_encrypt' and (y.q is null or y.q in ('pg_catalog', 'public', 'extensions')) then 2 when y.n = 'pgp_sym_decrypt' and (y.q is null or y.q in ('pg_catalog', 'public', 'extensions')) then 2 when y.n = 'hmac' and (y.q is null or y.q in ('pg_catalog', 'public', 'extensions')) then 2 when y.n = 'encrypt' and (y.q is null or y.q in ('pg_catalog', 'public', 'extensions')) then 2 when y.n = 'decrypt' and (y.q is null or y.q in ('pg_catalog', 'public', 'extensions')) then 2 when y.n = 'sign' and (y.q is null or y.q in ('pg_catalog', 'public', 'extensions')) then 2 end end as pz,
               case when y.br = 0 and (y.q is null or y.q = 'pg_catalog') then case y.n when 'jsonb_extract_path' then 2 when 'jsonb_extract_path_text' then 2 when 'json_extract_path' then 2 when 'json_extract_path_text' then 2 when 'jsonb_exists_any' then 2 when 'jsonb_exists_all' then 2 end end as e1,
               case when y.kni is not null then y.a -> (y.kni - 1)::int end as kn, case when y.vvi is not null then y.a -> (y.vvi - 1)::int end as vv
        from (select z.*, case when z.n in ('jsonb_build_object', 'json_build_object') and (z.q is null or z.q = 'pg_catalog') then 1
                               when z.n = 'set_config' and (z.q is null or z.q = 'pg_catalog') then 2
                               when z.n in ('jsonb_object', 'json_object', 'hstore') and (z.q is null or z.q in ('pg_catalog', 'public')) and z.na in (1, 2) then 3 else 0 end as br,
                     coalesce((select max(n) from jsonb_array_elements(z.a) with ordinality s(v, n) where s.v ->> 2 = 'setting_name'),
                              (select min(n) from jsonb_array_elements(z.a) with ordinality s(v, n) where s.v ->> 2 is null)) as kni,
                     coalesce((select max(n) from jsonb_array_elements(z.a) with ordinality s(v, n) where s.v ->> 2 = 'new_value'),
                              (select n from jsonb_array_elements(z.a) with ordinality s(v, n) where s.v ->> 2 is null order by n offset 1 limit 1)) as vvi
              from (select w.j ->> 'q' as q, w.j ->> 'n' as n, t.a, jsonb_array_length(t.a) as na from (select (select coalesce(jsonb_agg(jsonb_build_array(_av.x2 + case when e.kwv[_av.x2] = 'variadic' and _av.x2 < _av.y then 1 else 0 end, _av.y, _av.nm)
                order by _av.y), '[]'::jsonb)
  from (select _as.y, _as.nm, case when _as.nm is not null then _as.x + 2 else _as.x end as x2
        from (select (_ap.v ->> 0)::int as x, (_ap.v ->> 1)::int as y,
                     case when (_ap.v ->> 1)::int - (_ap.v ->> 0)::int >= 2 and e.isid[(_ap.v ->> 0)::int] and e.tok[(_ap.v ->> 0)::int + 1] in ('=>', ':=')
                          then e.low[(_ap.v ->> 0)::int] end as nm
              from jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (w.a + 1)) as x, _ss.g as y from (select g from generate_series((w.a + 1), (w.b) - 1) g where (e.gk[g] < (w.a + 1) or e.mt[e.gk[g]] >= (w.b)) and (e.tok[g] = ',') union all select (w.b) offset 0) _ss offset 0) _sz)) _ap(v) offset 0) _as offset 0) _av
  where (w.a + 1) <> (w.b)) as a offset 0) t offset 0) z offset 0) y offset 0) x
  cross join lateral (select case when x.br = 2 and x.kn is not null then (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((x.kn ->> 0)::int) + _pz.k, ((x.kn ->> 1)::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((x.kn ->> 1)::int) - ((x.kn ->> 0)::int), 0) / 2 + 1) t where not coalesce((((x.kn ->> 1)::int) - t) - (((x.kn ->> 0)::int) + t) >= 2 and e.tok[((x.kn ->> 0)::int) + t] = '(' and e.mt[((x.kn ->> 0)::int) + t] = (((x.kn ->> 1)::int) - t) - 1 and not e.issq[((x.kn ->> 0)::int) + t] and not e.hascm[((x.kn ->> 0)::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((x.kn ->> 0)::int)::int, ((x.kn ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) end as ku offset 0) sc
  cross join lateral (select case when x.br = 3 then (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((x.a -> 0 ->> 0)::int) + _pz.k, ((x.a -> 0 ->> 1)::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((x.a -> 0 ->> 1)::int) - ((x.a -> 0 ->> 0)::int), 0) / 2 + 1) t where not coalesce((((x.a -> 0 ->> 1)::int) - t) - (((x.a -> 0 ->> 0)::int) + t) >= 2 and e.tok[((x.a -> 0 ->> 0)::int) + t] = '(' and e.mt[((x.a -> 0 ->> 0)::int) + t] = (((x.a -> 0 ->> 1)::int) - t) - 1 and not e.issq[((x.a -> 0 ->> 0)::int) + t] and not e.hascm[((x.a -> 0 ->> 0)::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((x.a -> 0 ->> 0)::int)::int, ((x.a -> 0 ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) end as u0,
                             case when x.br = 3 and x.na = 2 then (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((x.a -> 1 ->> 0)::int) + _pz.k, ((x.a -> 1 ->> 1)::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((x.a -> 1 ->> 1)::int) - ((x.a -> 1 ->> 0)::int), 0) / 2 + 1) t where not coalesce((((x.a -> 1 ->> 1)::int) - t) - (((x.a -> 1 ->> 0)::int) + t) >= 2 and e.tok[((x.a -> 1 ->> 0)::int) + t] = '(' and e.mt[((x.a -> 1 ->> 0)::int) + t] = (((x.a -> 1 ->> 1)::int) - t) - 1 and not e.issq[((x.a -> 1 ->> 0)::int) + t] and not e.hascm[((x.a -> 1 ->> 0)::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((x.a -> 1 ->> 0)::int)::int, ((x.a -> 1 ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) end as u1 offset 0) ob) when 'CASE' then (select jsonb_build_object('c', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select m.i, 0, case
              when m.k = 'when' and x.s0 is not null then jsonb_strip_nulls(jsonb_build_object('k', 'ATOMC', 'o', 2 * m.i, 'j', jsonb_build_object('L', x.su, 'R', (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[(m.i + 1) + _pz.k, (m.y) - _pz.k] from (select min(t) as k from generate_series(0, greatest((m.y) - (m.i + 1), 0) / 2 + 1) t where not coalesce(((m.y) - t) - ((m.i + 1) + t) >= 2 and e.tok[(m.i + 1) + t] = '(' and e.mt[(m.i + 1) + t] = ((m.y) - t) - 1 and not e.issq[(m.i + 1) + t] and not e.hascm[(m.i + 1) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select (m.i + 1)::int, (m.y)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu), 'op', m.i), 'rg', to_jsonb(w.p || (2 * m.i)::bigint), 'rc', w.rc, 'rf', to_jsonb(w.p || (2 * m.i)::bigint)))
              when m.k = 'when' then jsonb_strip_nulls(jsonb_build_object('k', 'BOOLROOT', 'o', 2 * m.i, 'a', m.i + 1, 'b', m.y))
              when m.k = 'then' and m.sens_then then jsonb_strip_nulls(jsonb_build_object('k', 'MASKR', 'o', 2 * m.i, 'a', m.i + 1, 'b', m.y, 'j', jsonb_build_object('regra', 'R5')))
              else jsonb_strip_nulls(jsonb_build_object('k', 'WALK', 'o', 2 * m.i, 'a', m.i + 1, 'b', m.y, 'rc', w.rc, 'rf', w.rf)) end
            from (select n.*, coalesce(case when n.k = 'then' then (select (array_agg(p.sens order by p.i desc))[1] = true and (array_agg(p.k order by p.i desc))[1] = 'when'
                                                    from (select z.i, z.k, z.y,
          case when z.k = 'when' then (exists (select 1 from generate_series((z.i + 1), (z.y) - 1) g where e.lit[g] and e.trig[g] and (e.sqo[g] < (z.i + 1) or e.mt[e.sqo[g]] >= (z.y))) or case when x.s0 is not null then coalesce(x.su ->> 't' = 'COL' and e.trig[(x.su ->> 'i')::int], false)
                                       else exists (select 1 from generate_series(z.i + 1, z.y - 1) h where e.isid[h] and e.trig[h] and not coalesce(e.tok[h + 1] in ('(', '.'), false)) end) end as sens
          from (select g as i, e.kwv[g] as k, coalesce(lead(g) over (order by g), w.b) as y from generate_series((w.a + 1), (w.b) - 1) g where (e.gk[g] < (w.a + 1) or e.mt[e.gk[g]] >= (w.b)) and e.kwv[g] in ('when', 'then', 'else') offset 0) z offset 0) p where p.i < n.i and p.k in ('when', 'then')) end, false) as sens_then
                       from (select z.i, z.k, z.y,
          case when z.k = 'when' then (exists (select 1 from generate_series((z.i + 1), (z.y) - 1) g where e.lit[g] and e.trig[g] and (e.sqo[g] < (z.i + 1) or e.mt[e.sqo[g]] >= (z.y))) or case when x.s0 is not null then coalesce(x.su ->> 't' = 'COL' and e.trig[(x.su ->> 'i')::int], false)
                                       else exists (select 1 from generate_series(z.i + 1, z.y - 1) h where e.isid[h] and e.trig[h] and not coalesce(e.tok[h + 1] in ('(', '.'), false)) end) end as sens
          from (select g as i, e.kwv[g] as k, coalesce(lead(g) over (order by g), w.b) as y from generate_series((w.a + 1), (w.b) - 1) g where (e.gk[g] < (w.a + 1) or e.mt[e.gk[g]] >= (w.b)) and e.kwv[g] in ('when', 'then', 'else') offset 0) z offset 0) n offset 0) m offset 0) q(s1, s2, v)), 'f', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select m.i, 0, jsonb_build_object('k', 'F:RES', 'o', 2 * m.i + 1, 'j', jsonb_build_object('r', to_jsonb(w.p || (2 * m.i)::bigint), 'regra', 'R4')) from (select n.*, coalesce(case when n.k = 'then' then (select (array_agg(p.sens order by p.i desc))[1] = true and (array_agg(p.k order by p.i desc))[1] = 'when'
                                                    from (select z.i, z.k, z.y,
          case when z.k = 'when' then (exists (select 1 from generate_series((z.i + 1), (z.y) - 1) g where e.lit[g] and e.trig[g] and (e.sqo[g] < (z.i + 1) or e.mt[e.sqo[g]] >= (z.y))) or case when x.s0 is not null then coalesce(x.su ->> 't' = 'COL' and e.trig[(x.su ->> 'i')::int], false)
                                       else exists (select 1 from generate_series(z.i + 1, z.y - 1) h where e.isid[h] and e.trig[h] and not coalesce(e.tok[h + 1] in ('(', '.'), false)) end) end as sens
          from (select g as i, e.kwv[g] as k, coalesce(lead(g) over (order by g), w.b) as y from generate_series((w.a + 1), (w.b) - 1) g where (e.gk[g] < (w.a + 1) or e.mt[e.gk[g]] >= (w.b)) and e.kwv[g] in ('when', 'then', 'else') offset 0) z offset 0) p where p.i < n.i and p.k in ('when', 'then')) end, false) as sens_then
                       from (select z.i, z.k, z.y,
          case when z.k = 'when' then (exists (select 1 from generate_series((z.i + 1), (z.y) - 1) g where e.lit[g] and e.trig[g] and (e.sqo[g] < (z.i + 1) or e.mt[e.sqo[g]] >= (z.y))) or case when x.s0 is not null then coalesce(x.su ->> 't' = 'COL' and e.trig[(x.su ->> 'i')::int], false)
                                       else exists (select 1 from generate_series(z.i + 1, z.y - 1) h where e.isid[h] and e.trig[h] and not coalesce(e.tok[h + 1] in ('(', '.'), false)) end) end as sens
          from (select g as i, e.kwv[g] as k, coalesce(lead(g) over (order by g), w.b) as y from generate_series((w.a + 1), (w.b) - 1) g where (e.gk[g] < (w.a + 1) or e.mt[e.gk[g]] >= (w.b)) and e.kwv[g] in ('when', 'then', 'else') offset 0) z offset 0) n offset 0) m where m.k = 'when' and x.s0 is not null offset 0) q(s1, s2, v)))
  from (select y.*, case when y.s0 is not null then (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[(w.a + 1) + _pz.k, (y.s0) - _pz.k] from (select min(t) as k from generate_series(0, greatest((y.s0) - (w.a + 1), 0) / 2 + 1) t where not coalesce(((y.s0) - t) - ((w.a + 1) + t) >= 2 and e.tok[(w.a + 1) + t] = '(' and e.mt[(w.a + 1) + t] = ((y.s0) - t) - 1 and not e.issq[(w.a + 1) + t] and not e.hascm[(w.a + 1) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select (w.a + 1)::int, (y.s0)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) end as su
        from (select (select min(g) from generate_series((w.a + 1), (w.b) - 1) g where (e.gk[g] < (w.a + 1) or e.mt[e.gk[g]] >= (w.b)) and e.kwv[g] in ('when', 'then', 'else') having min(g) > w.a + 1) as s0 offset 0) y offset 0) x) when 'CLAUSES' then (select jsonb_build_object('c', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (
   select m.c, (p.v ->> 0)::int,
     case when m.w = 'select' then jsonb_strip_nulls(jsonb_build_object('k', 'BOOLROOT', 'a', (p.v ->> 0)::int, 'b', coalesce((select min(g) from generate_series(((p.v ->> 0)::int), ((p.v ->> 1)::int) - 1) g where (e.gk[g] < ((p.v ->> 0)::int) or e.mt[e.gk[g]] >= ((p.v ->> 1)::int)) and (e.kwv[g] = 'as')), (p.v ->> 1)::int)))
          when m.w = 'values' then case when (p.v ->> 0)::int < (p.v ->> 1)::int and e.tok[(p.v ->> 0)::int] = '(' and e.mt[(p.v ->> 0)::int] = (p.v ->> 1)::int - 1 then jsonb_strip_nulls(jsonb_build_object('k', 'ROWU', 'j', jsonb_build_object('cols', 'null'::jsonb, 'el', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, ((p.v ->> 0)::int + 1)) as x, _ss.g as y from (select g from generate_series(((p.v ->> 0)::int + 1), ((p.v ->> 1)::int - 1) - 1) g where (e.gk[g] < ((p.v ->> 0)::int + 1) or e.mt[e.gk[g]] >= ((p.v ->> 1)::int - 1)) and (e.tok[g] = ',') union all select ((p.v ->> 1)::int - 1) offset 0) _ss offset 0) _sz), 'regra', 'R3'))) else jsonb_strip_nulls(jsonb_build_object('k', 'BOOLROOT', 'a', (p.v ->> 0)::int, 'b', (p.v ->> 1)::int)) end
          else jsonb_strip_nulls(jsonb_build_object('k', 'BOOLROOT', 'a', (p.v ->> 0)::int, 'b', (p.v ->> 1)::int)) end
   from (select k.c, k.e, k.w, k.x, k.x + case when k.w = 'select' and k.x < k.e and e.kwv[k.x] = 'distinct' then 1 else 0 end as x2
        from (select j.c, j.e, e.kwv[j.c] as w, j.c + case when e.kwv[j.c] in ('select', 'from', 'where', 'group', 'order', 'having', 'limit', 'offset', 'returning', 'values', 'set', 'into', 'then', 'else', 'elsif', 'when', 'loop', 'using', 'on', 'join', 'union', 'except', 'intersect', 'window', 'if', 'while', 'perform', 'return', 'execute', 'raise', 'begin', 'end', 'declare', 'insert', 'update', 'delete', 'for', 'foreach', 'exit', 'continue', 'case', 'returns', 'language', 'as', 'create', 'with', 'do') then 1 else 0 end as x
              from (select i.g as c, coalesce(lead(i.g) over (order by i.g), w.b) as e
                    from (select _kz.g from (select _ky.g, coalesce(lag(_ky.d) over (order by _ky.g), 0) as db from (select _kx.g, _kx.s - least(0, min(_kx.s) over (order by _kx.g rows unbounded preceding)) as d from (select g, sum(case when e.kwv[g] = 'case' then 1 when e.kwv[g] = 'end' then -1 else 0 end) over (order by g rows unbounded preceding) as s from generate_series((w.a), (w.b) - 1) g where (e.gk[g] < (w.a) or e.mt[e.gk[g]] >= (w.b)) offset 0) _kx offset 0) _ky offset 0) _kz where _kz.db = 0 and e.kwv[_kz.g] is distinct from 'case' offset 0) i where (e.kwv[i.g] in ('select', 'from', 'where', 'group', 'order', 'having', 'limit', 'offset', 'returning', 'values', 'set', 'into', 'then', 'else', 'elsif', 'when', 'loop', 'using', 'on', 'join', 'union', 'except', 'intersect', 'window', 'if', 'while', 'perform', 'return', 'execute', 'raise', 'begin', 'end', 'declare', 'insert', 'update', 'delete', 'for', 'foreach', 'exit', 'continue', 'returns', 'language', 'as', 'create', 'with', 'do')) or i.g = w.a offset 0) j offset 0) k offset 0) m cross join lateral jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (m.x2)) as x, _ss.g as y from (select g from generate_series((m.x2), (m.e) - 1) g where (e.gk[g] < (m.x2) or e.mt[e.gk[g]] >= (m.e)) and (e.tok[g] = ',') union all select (m.e) offset 0) _ss offset 0) _sz)) p(v)
   where m.w in ('select', 'values', 'where', 'having', 'on', 'when', 'if', 'elsif', 'while', 'then', 'else', 'returning', 'using', 'group', 'order', 'limit', 'offset', 'from', 'join', 'into')
   union all
   select m.c, 0, case m.w when 'insert' then jsonb_strip_nulls(jsonb_build_object('k', 'INSERT', 'a', m.c, 'b', m.e)) when 'update' then jsonb_strip_nulls(jsonb_build_object('k', 'UPDATE', 'a', m.c, 'b', m.e))
                           when 'execute' then jsonb_strip_nulls(jsonb_build_object('k', 'EXECUTE', 'a', m.x, 'b', m.e)) else jsonb_strip_nulls(jsonb_build_object('k', 'BOOLROOT', 'a', m.x, 'b', m.e)) end
   from (select k.c, k.e, k.w, k.x, k.x + case when k.w = 'select' and k.x < k.e and e.kwv[k.x] = 'distinct' then 1 else 0 end as x2
        from (select j.c, j.e, e.kwv[j.c] as w, j.c + case when e.kwv[j.c] in ('select', 'from', 'where', 'group', 'order', 'having', 'limit', 'offset', 'returning', 'values', 'set', 'into', 'then', 'else', 'elsif', 'when', 'loop', 'using', 'on', 'join', 'union', 'except', 'intersect', 'window', 'if', 'while', 'perform', 'return', 'execute', 'raise', 'begin', 'end', 'declare', 'insert', 'update', 'delete', 'for', 'foreach', 'exit', 'continue', 'case', 'returns', 'language', 'as', 'create', 'with', 'do') then 1 else 0 end as x
              from (select i.g as c, coalesce(lead(i.g) over (order by i.g), w.b) as e
                    from (select _kz.g from (select _ky.g, coalesce(lag(_ky.d) over (order by _ky.g), 0) as db from (select _kx.g, _kx.s - least(0, min(_kx.s) over (order by _kx.g rows unbounded preceding)) as d from (select g, sum(case when e.kwv[g] = 'case' then 1 when e.kwv[g] = 'end' then -1 else 0 end) over (order by g rows unbounded preceding) as s from generate_series((w.a), (w.b) - 1) g where (e.gk[g] < (w.a) or e.mt[e.gk[g]] >= (w.b)) offset 0) _kx offset 0) _ky offset 0) _kz where _kz.db = 0 and e.kwv[_kz.g] is distinct from 'case' offset 0) i where (e.kwv[i.g] in ('select', 'from', 'where', 'group', 'order', 'having', 'limit', 'offset', 'returning', 'values', 'set', 'into', 'then', 'else', 'elsif', 'when', 'loop', 'using', 'on', 'join', 'union', 'except', 'intersect', 'window', 'if', 'while', 'perform', 'return', 'execute', 'raise', 'begin', 'end', 'declare', 'insert', 'update', 'delete', 'for', 'foreach', 'exit', 'continue', 'returns', 'language', 'as', 'create', 'with', 'do')) or i.g = w.a offset 0) j offset 0) k offset 0) m where m.w in ('insert', 'update', 'execute') or (m.w is null or m.w not in ('select', 'values', 'where', 'having', 'on', 'when', 'if', 'elsif', 'while', 'then', 'else', 'returning', 'using', 'group', 'order', 'limit', 'offset', 'from', 'join', 'into')) and m.x < m.e) q(s1, s2, v)), 'f', '[]'::jsonb)) when 'CREATE' then (select jsonb_build_object('c', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select g, 0, jsonb_strip_nulls(jsonb_build_object('k', 'GROUP', 'o', 2 * g, 'j', jsonb_build_object('at', jsonb_build_array(jsonb_build_array(g, g + 1)), 'fo', true))) from generate_series((w.a), (w.b) - 1) g where (e.gk[g] < (w.a) or e.mt[e.gk[g]] >= (w.b)) and e.lit[g] and not (g = any(sp.l)) offset 0) q(s1, s2, v)), 'f', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select l, 0, jsonb_build_object('k', 'F:PUT', 'o', 0, 'j', jsonb_build_object('i', l, 'dec', 'PRESERVAR', 'regra', 'R9', 'ev', '(e)')) from unnest(sp.l) l offset 0) q(s1, s2, v)))
  from (select coalesce(array_agg(l order by l), '{}'::int[]) as l from (
          select r.s0, coalesce((select min(h) from generate_series(r.s0, w.b - 1) h where not (e.lit[h] or e.tok[h] = ',')), w.b) as r1
          from (select g + 1 + case when g + 1 < w.b and (e.kwv[g + 1] = 'to' or e.tok[g + 1] = '=') then 1 else 0 end as s0
                from generate_series((w.a), (w.b) - 1) g where (e.gk[g] < (w.a) or e.mt[e.gk[g]] >= (w.b)) and e.kwv[g] = 'search_path' and g > w.a and e.kwv[g - 1] = 'set' offset 0) r) rr
        cross join lateral generate_series(rr.s0, rr.r1 - 1) l where e.lit[l] offset 0) sp) when 'EXECUTE' then (select jsonb_build_object('c', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select 1, 0, jsonb_strip_nulls(jsonb_build_object('k', 'VALEXPR', 'a', w.a, 'b', x.e, 'j', '{}'::jsonb))
            union all select 2, 0, jsonb_strip_nulls(jsonb_build_object('k', 'CLAUSES', 'a', x.e, 'b', w.b)) where x.e < w.b offset 0) q(s1, s2, v)), 'f', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select l, 0, jsonb_build_object('k', 'F:G6C', 'j', jsonb_build_object('m', 'sql_dinamico_opaco')) from unnest((select coalesce(array_agg(g order by g), '{}'::int[]) from generate_series((w.a), (x.e) - 1) g where e.lit[g] and (e.sqo[g] < (w.a) or e.mt[e.sqo[g]] >= (x.e)))) l
            where e.frag[l] and not exists (select 1 from generate_subscripts(e.dki, 1) d where e.dki[d] <= e.kk[l] and e.kk[l] <= e.dkf[d]) offset 0) q(s1, s2, v)))
  from (select coalesce((select min(g) from generate_series((w.a), (w.b) - 1) g where (e.gk[g] < (w.a) or e.mt[e.gk[g]] >= (w.b)) and (e.kwv[g] in ('using', 'into'))), w.b) as e offset 0) x) when 'GROUP' then (select jsonb_build_object('c', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select z.n, 0, case when z.c is null then jsonb_strip_nulls(jsonb_build_object('k', 'WALK', 'o', 2 * (z.n - 1), 'a', z.x, 'b', z.y, 'rc', to_jsonb(w.p), 'rf', to_jsonb(w.p)))
                       else jsonb_strip_nulls(jsonb_build_object('k', 'ATOMC', 'o', 2 * (z.n - 1), 'j', jsonb_build_object('L', z.l, 'R', z.r, 'op', (z.c ->> 'op')::int), 'rg', to_jsonb(w.p), 'rc', to_jsonb(w.p), 'rf', to_jsonb(w.p))) end
            from (
    select a.n, a.x, a.y, a.c, a.l,
           case when a.opt = 'in' and a.l ->> 't' = 'TUPLA' then jsonb_build_object('t', 'ROWS', 'r', (select case when not coalesce(e.tok[_rs.a] = '(' and e.mt[_rs.a] = _rs.b - 1, false) then '[]'::jsonb
              when bool_or(_rr.rw is null) then case when count(*) = (jsonb_array_length(a.l -> 'p')) then jsonb_build_array(jsonb_agg(_rr.v order by _rr.n))
                                                   else jsonb_agg(jsonb_build_array(_rr.v) order by _rr.n) end
              else jsonb_agg(_rr.rw order by _rr.n) end
  from (select _rq.p[1] as a, _rq.p[2] as b from (select (with recursive _tsp(a, b, d) as (select (a.rr)::int, ((a.c ->> 'rb')::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p offset 0) _rq offset 0) _rs
  left join lateral (
    select _rx.v, _rx.n, case when coalesce(e.tok[_rc.p[1]] = '(' and e.mt[_rc.p[1]] = _rc.p[2] - 1, false) then (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_rc.p[1] + 1)) as x, _ss.g as y from (select g from generate_series((_rc.p[1] + 1), (_rc.p[2] - 1) - 1) g where (e.gk[g] < (_rc.p[1] + 1) or e.mt[e.gk[g]] >= (_rc.p[2] - 1)) and (e.tok[g] = ',') union all select (_rc.p[2] - 1) offset 0) _ss offset 0) _sz) end as rw
    from jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_rs.a + 1)) as x, _ss.g as y from (select g from generate_series((_rs.a + 1), (_rs.b - 1) - 1) g where (e.gk[g] < (_rs.a + 1) or e.mt[e.gk[g]] >= (_rs.b - 1)) and (e.tok[g] = ',') union all select (_rs.b - 1) offset 0) _ss offset 0) _sz)) with ordinality _rx(v, n)
    cross join lateral (select (select case when _xq.c0 > ((_rx.v ->> 0)::int) and ((_xq.c0 + 1) < ((_rx.v ->> 1)::int) and e.nty[((_rx.v ->> 1)::int) - 1] = coalesce(e.nty[(_xq.c0 + 1) - 1], 0)) then array[((_rx.v ->> 0)::int), _xq.c0] else array[((_rx.v ->> 0)::int), ((_rx.v ->> 1)::int)] end from (select max(g) as c0 from generate_series(((_rx.v ->> 0)::int), ((_rx.v ->> 1)::int) - 1) g where (e.gk[g] < ((_rx.v ->> 0)::int) or e.mt[e.gk[g]] >= ((_rx.v ->> 1)::int)) and e.tok[g] = '::' offset 0) _xq) as p offset 0) _rc
    where coalesce(e.tok[_rs.a] = '(' and e.mt[_rs.a] = _rs.b - 1, false)) _rr on true
  group by _rs.a, _rs.b))
                when e.kwv[(a.c ->> 'ra')::int] in ('any', 'all', 'some') and (a.r1 ->> 't' in ('LISTA', 'LISTALIT') or (a.r1 ->> 't' = 'LIT' and jsonb_array_length(a.r1 -> 'l') = 1))
                  then jsonb_build_object('t', 'ANYLISTA', 'u', a.r1)
                else a.r1 end as r
    from (select b.*, case when b.opt = 'in' and b.r0 ->> 't' = 'TUPLA' then jsonb_build_object('t', 'INLISTA', 'p', b.r0 -> 'p') else b.r0 end as r1
          from (select c.*, case when c.c is not null then (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((c.c ->> 'la')::int) + _pz.k, ((c.c ->> 'lb')::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((c.c ->> 'lb')::int) - ((c.c ->> 'la')::int), 0) / 2 + 1) t where not coalesce((((c.c ->> 'lb')::int) - t) - (((c.c ->> 'la')::int) + t) >= 2 and e.tok[((c.c ->> 'la')::int) + t] = '(' and e.mt[((c.c ->> 'la')::int) + t] = (((c.c ->> 'lb')::int) - t) - 1 and not e.issq[((c.c ->> 'la')::int) + t] and not e.hascm[((c.c ->> 'la')::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((c.c ->> 'la')::int)::int, ((c.c ->> 'lb')::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) end as l,
                       case when c.c is not null then (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[(c.rr) + _pz.k, ((c.c ->> 'rb')::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((c.c ->> 'rb')::int) - (c.rr), 0) / 2 + 1) t where not coalesce((((c.c ->> 'rb')::int) - t) - ((c.rr) + t) >= 2 and e.tok[(c.rr) + t] = '(' and e.mt[(c.rr) + t] = (((c.c ->> 'rb')::int) - t) - 1 and not e.issq[(c.rr) + t] and not e.hascm[(c.rr) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select (c.rr)::int, ((c.c ->> 'rb')::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) end as r0
                from (select c0.*, e.low[(c0.c ->> 'op')::int] as opt,
                             (c0.c ->> 'ra')::int + case when (c0.c ->> 'ra')::int < (c0.c ->> 'rb')::int and e.kwv[(c0.c ->> 'ra')::int] in ('any', 'all', 'some') then 1 else 0 end as rr
                      from (select t.n, (t.v ->> 0)::int as x, (t.v ->> 1)::int as y,
                                   case when (w.j ->> 'fo')::boolean then null else (select jsonb_build_object('op', _mc.i, 'la', ((t.v ->> 0)::int),
            'lb', case when e.low[_mc.i] in ('like', 'ilike', 'in') and _mc.i > ((t.v ->> 0)::int) and e.kwv[_mc.i - 1] = 'not' then _mc.i - 1 else _mc.i end,
            'ra', _mc.i + 1, 'rb', ((t.v ->> 1)::int))
   from (select min(g) as i from generate_series(((t.v ->> 0)::int), ((t.v ->> 1)::int) - 1) g where (e.gk[g] < ((t.v ->> 0)::int) or e.mt[e.gk[g]] >= ((t.v ->> 1)::int))
         and ((e.tipo[g] = 'operador' and e.low[g] in ('=', '<>', '!=', '<', '>', '<=', '>=', '~~', '!~~', '~~*', '!~~*', '~', '~*', '!~', '!~*', '@>', '<@', '&&', 'like', 'ilike', 'in', 'is', 'similar')) or (e.tipo[g] = 'identificador' and e.low[g] in ('like', 'ilike', 'in', 'similar'))) offset 0) _mc
   where _mc.i is not null) end as c
                            from jsonb_array_elements(w.j -> 'at') with ordinality t(v, n) offset 0) c0 offset 0) c offset 0) b offset 0) a) z offset 0) q(s1, s2, v)), 'f', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select z.n, 0, jsonb_build_object('k', 'F:GU', 'o', 2 * (z.n - 1), 'j', jsonb_build_object('r', to_jsonb(w.p), 'u', jsonb_build_object('t', 'RANGE', 'x', z.x, 'y', z.y))) from (
    select a.n, a.x, a.y, a.c, a.l,
           case when a.opt = 'in' and a.l ->> 't' = 'TUPLA' then jsonb_build_object('t', 'ROWS', 'r', (select case when not coalesce(e.tok[_rs.a] = '(' and e.mt[_rs.a] = _rs.b - 1, false) then '[]'::jsonb
              when bool_or(_rr.rw is null) then case when count(*) = (jsonb_array_length(a.l -> 'p')) then jsonb_build_array(jsonb_agg(_rr.v order by _rr.n))
                                                   else jsonb_agg(jsonb_build_array(_rr.v) order by _rr.n) end
              else jsonb_agg(_rr.rw order by _rr.n) end
  from (select _rq.p[1] as a, _rq.p[2] as b from (select (with recursive _tsp(a, b, d) as (select (a.rr)::int, ((a.c ->> 'rb')::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p offset 0) _rq offset 0) _rs
  left join lateral (
    select _rx.v, _rx.n, case when coalesce(e.tok[_rc.p[1]] = '(' and e.mt[_rc.p[1]] = _rc.p[2] - 1, false) then (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_rc.p[1] + 1)) as x, _ss.g as y from (select g from generate_series((_rc.p[1] + 1), (_rc.p[2] - 1) - 1) g where (e.gk[g] < (_rc.p[1] + 1) or e.mt[e.gk[g]] >= (_rc.p[2] - 1)) and (e.tok[g] = ',') union all select (_rc.p[2] - 1) offset 0) _ss offset 0) _sz) end as rw
    from jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_rs.a + 1)) as x, _ss.g as y from (select g from generate_series((_rs.a + 1), (_rs.b - 1) - 1) g where (e.gk[g] < (_rs.a + 1) or e.mt[e.gk[g]] >= (_rs.b - 1)) and (e.tok[g] = ',') union all select (_rs.b - 1) offset 0) _ss offset 0) _sz)) with ordinality _rx(v, n)
    cross join lateral (select (select case when _xq.c0 > ((_rx.v ->> 0)::int) and ((_xq.c0 + 1) < ((_rx.v ->> 1)::int) and e.nty[((_rx.v ->> 1)::int) - 1] = coalesce(e.nty[(_xq.c0 + 1) - 1], 0)) then array[((_rx.v ->> 0)::int), _xq.c0] else array[((_rx.v ->> 0)::int), ((_rx.v ->> 1)::int)] end from (select max(g) as c0 from generate_series(((_rx.v ->> 0)::int), ((_rx.v ->> 1)::int) - 1) g where (e.gk[g] < ((_rx.v ->> 0)::int) or e.mt[e.gk[g]] >= ((_rx.v ->> 1)::int)) and e.tok[g] = '::' offset 0) _xq) as p offset 0) _rc
    where coalesce(e.tok[_rs.a] = '(' and e.mt[_rs.a] = _rs.b - 1, false)) _rr on true
  group by _rs.a, _rs.b))
                when e.kwv[(a.c ->> 'ra')::int] in ('any', 'all', 'some') and (a.r1 ->> 't' in ('LISTA', 'LISTALIT') or (a.r1 ->> 't' = 'LIT' and jsonb_array_length(a.r1 -> 'l') = 1))
                  then jsonb_build_object('t', 'ANYLISTA', 'u', a.r1)
                else a.r1 end as r
    from (select b.*, case when b.opt = 'in' and b.r0 ->> 't' = 'TUPLA' then jsonb_build_object('t', 'INLISTA', 'p', b.r0 -> 'p') else b.r0 end as r1
          from (select c.*, case when c.c is not null then (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((c.c ->> 'la')::int) + _pz.k, ((c.c ->> 'lb')::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((c.c ->> 'lb')::int) - ((c.c ->> 'la')::int), 0) / 2 + 1) t where not coalesce((((c.c ->> 'lb')::int) - t) - (((c.c ->> 'la')::int) + t) >= 2 and e.tok[((c.c ->> 'la')::int) + t] = '(' and e.mt[((c.c ->> 'la')::int) + t] = (((c.c ->> 'lb')::int) - t) - 1 and not e.issq[((c.c ->> 'la')::int) + t] and not e.hascm[((c.c ->> 'la')::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((c.c ->> 'la')::int)::int, ((c.c ->> 'lb')::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) end as l,
                       case when c.c is not null then (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[(c.rr) + _pz.k, ((c.c ->> 'rb')::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((c.c ->> 'rb')::int) - (c.rr), 0) / 2 + 1) t where not coalesce((((c.c ->> 'rb')::int) - t) - ((c.rr) + t) >= 2 and e.tok[(c.rr) + t] = '(' and e.mt[(c.rr) + t] = (((c.c ->> 'rb')::int) - t) - 1 and not e.issq[(c.rr) + t] and not e.hascm[(c.rr) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select (c.rr)::int, ((c.c ->> 'rb')::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) end as r0
                from (select c0.*, e.low[(c0.c ->> 'op')::int] as opt,
                             (c0.c ->> 'ra')::int + case when (c0.c ->> 'ra')::int < (c0.c ->> 'rb')::int and e.kwv[(c0.c ->> 'ra')::int] in ('any', 'all', 'some') then 1 else 0 end as rr
                      from (select t.n, (t.v ->> 0)::int as x, (t.v ->> 1)::int as y,
                                   case when (w.j ->> 'fo')::boolean then null else (select jsonb_build_object('op', _mc.i, 'la', ((t.v ->> 0)::int),
            'lb', case when e.low[_mc.i] in ('like', 'ilike', 'in') and _mc.i > ((t.v ->> 0)::int) and e.kwv[_mc.i - 1] = 'not' then _mc.i - 1 else _mc.i end,
            'ra', _mc.i + 1, 'rb', ((t.v ->> 1)::int))
   from (select min(g) as i from generate_series(((t.v ->> 0)::int), ((t.v ->> 1)::int) - 1) g where (e.gk[g] < ((t.v ->> 0)::int) or e.mt[e.gk[g]] >= ((t.v ->> 1)::int))
         and ((e.tipo[g] = 'operador' and e.low[g] in ('=', '<>', '!=', '<', '>', '<=', '>=', '~~', '!~~', '~~*', '!~~*', '~', '~*', '!~', '!~*', '@>', '<@', '&&', 'like', 'ilike', 'in', 'is', 'similar')) or (e.tipo[g] = 'identificador' and e.low[g] in ('like', 'ilike', 'in', 'similar'))) offset 0) _mc
   where _mc.i is not null) end as c
                            from jsonb_array_elements(w.j -> 'at') with ordinality t(v, n) offset 0) c0 offset 0) c offset 0) b offset 0) a) z where z.c is null
            union all select 1e9, 0, jsonb_build_object('k', 'F:RES', 'o', 2000000000, 'j', jsonb_build_object('r', to_jsonb(w.p), 'regra', 'R4')) offset 0) q(s1, s2, v)))
  from (select 1 offset 0) d0) when 'INSERT' then (select jsonb_build_object('c', case when x.v is not null then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (
      select 1, (p.v ->> 0)::int, case when (p.v ->> 0)::int < (p.v ->> 1)::int and e.tok[(p.v ->> 0)::int] = '(' and e.mt[(p.v ->> 0)::int] = (p.v ->> 1)::int - 1 then jsonb_strip_nulls(jsonb_build_object('k', 'ROWU', 'j', jsonb_build_object('cols', x.cols, 'el', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, ((p.v ->> 0)::int + 1)) as x, _ss.g as y from (select g from generate_series(((p.v ->> 0)::int + 1), ((p.v ->> 1)::int - 1) - 1) g where (e.gk[g] < ((p.v ->> 0)::int + 1) or e.mt[e.gk[g]] >= ((p.v ->> 1)::int - 1)) and (e.tok[g] = ',') union all select ((p.v ->> 1)::int - 1) offset 0) _ss offset 0) _sz), 'regra', 'R3'))) else jsonb_strip_nulls(jsonb_build_object('k', 'BOOLROOT', 'a', (p.v ->> 0)::int, 'b', (p.v ->> 1)::int)) end
      from jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (x.v + 1)) as x, _ss.g as y from (select g from generate_series((x.v + 1), (x.e) - 1) g where (e.gk[g] < (x.v + 1) or e.mt[e.gk[g]] >= (x.e)) and (e.tok[g] = ',') union all select (x.e) offset 0) _ss offset 0) _sz)) p(v)
      union all select 2, 0, jsonb_strip_nulls(jsonb_build_object('k', 'CLAUSES', 'a', x.e, 'b', w.b)) where x.e < w.b) q(s1, s2, v))
    when x.sel is not null then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'CLAUSES', 'a', x.sel, 'b', w.b))) else '[]'::jsonb end, 'f', '[]'::jsonb)
  from (select y.*, case when y.v is not null then coalesce((select min(g) from generate_series((y.v + 1), (w.b) - 1) g where (e.gk[g] < (y.v + 1) or e.mt[e.gk[g]] >= (w.b)) and (e.kwv[g] in ('returning', 'on'))), w.b) end as e,
               case when y.i0 is not null then (select case when bool_and((p.v ->> 1)::int - (p.v ->> 0)::int = 1 and e.isid[(p.v ->> 0)::int])
                                                            then jsonb_agg(jsonb_build_object('t', 'COL', 'i', (p.v ->> 0)::int) order by (p.v ->> 0)::int) end
                                                from jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (y.i0 + 1)) as x, _ss.g as y from (select g from generate_series((y.i0 + 1), (e.mt[y.i0]) - 1) g where (e.gk[g] < (y.i0 + 1) or e.mt[e.gk[g]] >= (e.mt[y.i0])) and (e.tok[g] = ',') union all select (e.mt[y.i0]) offset 0) _ss offset 0) _sz)) p(v)) end as cols
        from (select coalesce((select min(g) from generate_series((w.a), (w.b) - 1) g where (e.gk[g] < (w.a) or e.mt[e.gk[g]] >= (w.b)) and (e.tok[g] = '(' and e.mt[g] is not null and g > w.a and e.isid[g - 1] and coalesce(e.kwv[g - 1] not in ('select', 'from', 'where', 'group', 'order', 'having', 'limit', 'offset', 'returning', 'values', 'set', 'into', 'then', 'else', 'elsif', 'when', 'loop', 'using', 'on', 'join', 'union', 'except', 'intersect', 'window', 'if', 'while', 'perform', 'return', 'execute', 'raise', 'begin', 'end', 'declare', 'insert', 'update', 'delete', 'for', 'foreach', 'exit', 'continue', 'case', 'returns', 'language', 'as', 'create', 'with', 'do'), true))), null) as i0,
                     coalesce((select min(g) from generate_series((w.a), (w.b) - 1) g where (e.gk[g] < (w.a) or e.mt[e.gk[g]] >= (w.b)) and (e.kwv[g] = 'values')), null) as v,
                     coalesce((select min(g) from generate_series((w.a), (w.b) - 1) g where (e.gk[g] < (w.a) or e.mt[e.gk[g]] >= (w.b)) and (e.kwv[g] in ('select', 'with'))), null) as sel offset 0) y offset 0) x) when 'LISTA' then (select jsonb_build_object('c', case
     when x.sens then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select l.n, 0, jsonb_strip_nulls(jsonb_build_object('k', 'MASKR', 'o', 2 * l.n, 'a', (l.u ->> 'x')::int, 'b', (l.u ->> 'y')::int, 'j', jsonb_build_object('regra', 'R2'))) from jsonb_array_elements(x.els) with ordinality l(u, n) where l.u ->> 't' = 'EXPR' offset 0) q(s1, s2, v))
     when x.temgat then '[]'::jsonb
     else (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select l.n, 0, jsonb_strip_nulls(jsonb_build_object('k', 'WALK', 'o', 2 * (l.n - 1), 'a', (l.u ->> 'x')::int, 'b', (l.u ->> 'y')::int, 'rc', w.rc, 'rf', w.rf)) from jsonb_array_elements(x.els) with ordinality l(u, n) where l.u ->> 't' = 'EXPR' offset 0) q(s1, s2, v)) end, 'f', case
     when x.sens then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select l, 0, jsonb_build_object('k', 'F:PUT', 'o', 0, 'j', jsonb_build_object('i', l, 'dec', 'MASCARAR', 'regra', 'R2', 'ev', '-')) from unnest(x.lits) with ordinality u(l, n) offset 0) q(s1, s2, v))
     when x.temgat and x.ev is not null then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select l, 0, jsonb_build_object('k', 'F:PUT', 'o', 0, 'j', jsonb_build_object('i', l, 'dec', 'PRESERVAR', 'regra', 'R6', 'ev', case when x.ev = 'A' then '(a)' else '(d)' end)) from unnest(x.lits) with ordinality u(l, n) offset 0) q(s1, s2, v))
     when x.temgat then jsonb_build_array(jsonb_build_object('k', 'F:G9', 'j', jsonb_build_object('m', 'associacao_indeterminavel')))
     else (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select 0, 0, jsonb_build_object('k', 'F:CT', 'j', '{}'::jsonb) where w.j -> 'colu' is not null and ((w.j -> 'colu') ->> 't' = 'COL' and e.pap[((w.j -> 'colu') ->> 'i')::int] is null)
          union all select l.n, 0, jsonb_build_object('k', 'F:GU', 'o', 2 * (l.n - 1), 'j', jsonb_build_object('r', w.rg, 'u', l.u, 'info', (case (w.j -> 'colu') ->> 't' when 'COL' then jsonb_build_array(e.trig[((w.j -> 'colu') ->> 'i')::int], coalesce(e.pap[((w.j -> 'colu') ->> 'i')::int], 'DESCONHECIDO')) when 'JSON' then jsonb_build_array(e.trig[((w.j -> 'colu') ->> 'i')::int], 'DESCONHECIDO') end)))
          from jsonb_array_elements(x.els) with ordinality l(u, n) where l.u ->> 't' = 'LIT' and w.rg is not null offset 0) q(s1, s2, v)) end)
  from (select y.*, exists (select 1 from unnest(y.lits) l where e.trig[l]) as temgat
        from (select z.els, z.sens, z.ev,
                     (select coalesce(array_agg(l.v::int order by s.n, l.n), '{}'::int[]) from jsonb_array_elements(z.els) with ordinality s(u, n)
                      cross join lateral jsonb_array_elements_text(s.u -> 'l') with ordinality l(v, n) where s.u ->> 't' = 'LIT') as lits
              from (select coalesce((w.j ->> 'sens')::boolean, false) as sens, w.j ->> 'ev' as ev,
                           case when w.j -> 'L' ->> 't' = 'INLISTA' then (select coalesce(jsonb_agg((select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((_np.v ->> 0)::int) + _pz.k, ((_np.v ->> 1)::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((_np.v ->> 1)::int) - ((_np.v ->> 0)::int), 0) / 2 + 1) t where not coalesce((((_np.v ->> 1)::int) - t) - (((_np.v ->> 0)::int) + t) >= 2 and e.tok[((_np.v ->> 0)::int) + t] = '(' and e.mt[((_np.v ->> 0)::int) + t] = (((_np.v ->> 1)::int) - t) - 1 and not e.issq[((_np.v ->> 0)::int) + t] and not e.hascm[((_np.v ->> 0)::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((_np.v ->> 0)::int)::int, ((_np.v ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) order by _np.n), '[]'::jsonb) from jsonb_array_elements(w.j -> 'L' -> 'p') with ordinality _np(v, n))
                                when w.j -> 'L' -> 'u' ->> 't' = 'LISTA' then case when (w.j -> 'L' -> 'u' ->> 'x')::int < (w.j -> 'L' -> 'u' ->> 'y')::int
                                     then (select coalesce(jsonb_agg((select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((_np.v ->> 0)::int) + _pz.k, ((_np.v ->> 1)::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((_np.v ->> 1)::int) - ((_np.v ->> 0)::int), 0) / 2 + 1) t where not coalesce((((_np.v ->> 1)::int) - t) - (((_np.v ->> 0)::int) + t) >= 2 and e.tok[((_np.v ->> 0)::int) + t] = '(' and e.mt[((_np.v ->> 0)::int) + t] = (((_np.v ->> 1)::int) - t) - 1 and not e.issq[((_np.v ->> 0)::int) + t] and not e.hascm[((_np.v ->> 0)::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((_np.v ->> 0)::int)::int, ((_np.v ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) order by _np.n), '[]'::jsonb) from jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, ((w.j -> 'L' -> 'u' ->> 'x')::int)) as x, _ss.g as y from (select g from generate_series(((w.j -> 'L' -> 'u' ->> 'x')::int), ((w.j -> 'L' -> 'u' ->> 'y')::int) - 1) g where (e.gk[g] < ((w.j -> 'L' -> 'u' ->> 'x')::int) or e.mt[e.gk[g]] >= ((w.j -> 'L' -> 'u' ->> 'y')::int)) and (e.tok[g] = ',') union all select ((w.j -> 'L' -> 'u' ->> 'y')::int) offset 0) _ss offset 0) _sz)) with ordinality _np(v, n)) else '[]'::jsonb end
                                when w.j -> 'L' -> 'u' ->> 't' = 'LIT' then jsonb_build_array(w.j -> 'L' -> 'u')
                                when w.j -> 'L' -> 'u' ->> 't' = 'LISTALIT' then jsonb_build_array(jsonb_build_object('t', 'LIT', 'l', jsonb_build_array((w.j -> 'L' -> 'u' ->> 'i')::int)))
                                when w.j -> 'L' -> 'u' ->> 't' = 'TUPLA' then (select coalesce(jsonb_agg((select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((_np.v ->> 0)::int) + _pz.k, ((_np.v ->> 1)::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((_np.v ->> 1)::int) - ((_np.v ->> 0)::int), 0) / 2 + 1) t where not coalesce((((_np.v ->> 1)::int) - t) - (((_np.v ->> 0)::int) + t) >= 2 and e.tok[((_np.v ->> 0)::int) + t] = '(' and e.mt[((_np.v ->> 0)::int) + t] = (((_np.v ->> 1)::int) - t) - 1 and not e.issq[((_np.v ->> 0)::int) + t] and not e.hascm[((_np.v ->> 0)::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((_np.v ->> 0)::int)::int, ((_np.v ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) order by _np.n), '[]'::jsonb) from jsonb_array_elements(w.j -> 'L' -> 'u' -> 'p') with ordinality _np(v, n))
                                else '[]'::jsonb end as els offset 0) z offset 0) y offset 0) x) when 'MASKR' then (select jsonb_build_object('c', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select s.i, 0, jsonb_strip_nulls(jsonb_build_object('k', 'STMTS', 'o', 2 * s.i, 'a', s.i + 1, 'b', e.mt[s.i])) from unnest(st.r) s(i) where e.tok[s.i] = '(' and e.mt[s.i] < w.b and e.issq[s.i]
            union all select (z.v ->> 0)::int, 0, jsonb_strip_nulls(jsonb_build_object('k', 'MASKR', 'o', 2 * (z.v ->> 0)::int, 'a', (z.v ->> 0)::int, 'b', (z.v ->> 1)::int, 'j', jsonb_build_object('regra', w.j -> 'regra')))
            from (select s.i, ar.v, ar.n from unnest(st.r) s(i) cross join lateral jsonb_array_elements((select coalesce(jsonb_agg(jsonb_build_array(_av.x2 + case when e.kwv[_av.x2] = 'variadic' and _av.x2 < _av.y then 1 else 0 end, _av.y, _av.nm)
                order by _av.y), '[]'::jsonb)
  from (select _as.y, _as.nm, case when _as.nm is not null then _as.x + 2 else _as.x end as x2
        from (select (_ap.v ->> 0)::int as x, (_ap.v ->> 1)::int as y,
                     case when (_ap.v ->> 1)::int - (_ap.v ->> 0)::int >= 2 and e.isid[(_ap.v ->> 0)::int] and e.tok[(_ap.v ->> 0)::int + 1] in ('=>', ':=')
                          then e.low[(_ap.v ->> 0)::int] end as nm
              from jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (s.i + 1)) as x, _ss.g as y from (select g from generate_series((s.i + 1), (e.mt[s.i]) - 1) g where (e.gk[g] < (s.i + 1) or e.mt[e.gk[g]] >= (e.mt[s.i])) and (e.tok[g] = ',') union all select (e.mt[s.i]) offset 0) _ss offset 0) _sz)) _ap(v) offset 0) _as offset 0) _av
  where (s.i + 1) <> (e.mt[s.i]))) with ordinality ar(v, n) where e.tok[s.i] = '(' and e.mt[s.i] < w.b and not e.issq[s.i] and e.fn[s.i] in ('jsonb_build_object', 'json_build_object', 'set_config') offset 0) z where not ((e.fn[z.i] in ('jsonb_build_object', 'json_build_object') and (z.n - 1) % 2 = 0) or (e.fn[z.i] = 'set_config' and (z.v ->> 2 = 'setting_name' or (z.v ->> 2 is null and z.n = 1)))) offset 0) q(s1, s2, v)), 'f', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select l, 0, jsonb_build_object('k', 'F:PUT', 'o', 2 * l, 'j', jsonb_build_object('i', l, 'dec', 'PRESERVAR', 'regra', 'R1', 'ev', '(b)'))
            from (select s.i, ar.v, ar.n from unnest(st.r) s(i) cross join lateral jsonb_array_elements((select coalesce(jsonb_agg(jsonb_build_array(_av.x2 + case when e.kwv[_av.x2] = 'variadic' and _av.x2 < _av.y then 1 else 0 end, _av.y, _av.nm)
                order by _av.y), '[]'::jsonb)
  from (select _as.y, _as.nm, case when _as.nm is not null then _as.x + 2 else _as.x end as x2
        from (select (_ap.v ->> 0)::int as x, (_ap.v ->> 1)::int as y,
                     case when (_ap.v ->> 1)::int - (_ap.v ->> 0)::int >= 2 and e.isid[(_ap.v ->> 0)::int] and e.tok[(_ap.v ->> 0)::int + 1] in ('=>', ':=')
                          then e.low[(_ap.v ->> 0)::int] end as nm
              from jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (s.i + 1)) as x, _ss.g as y from (select g from generate_series((s.i + 1), (e.mt[s.i]) - 1) g where (e.gk[g] < (s.i + 1) or e.mt[e.gk[g]] >= (e.mt[s.i])) and (e.tok[g] = ',') union all select (e.mt[s.i]) offset 0) _ss offset 0) _sz)) _ap(v) offset 0) _as offset 0) _av
  where (s.i + 1) <> (e.mt[s.i]))) with ordinality ar(v, n) where e.tok[s.i] = '(' and e.mt[s.i] < w.b and not e.issq[s.i] and e.fn[s.i] in ('jsonb_build_object', 'json_build_object', 'set_config') offset 0) z cross join lateral unnest((select coalesce(array_agg(g order by g), '{}'::int[]) from generate_series(((z.v ->> 0)::int), ((z.v ->> 1)::int) - 1) g where e.lit[g] and (e.sqo[g] < ((z.v ->> 0)::int) or e.mt[e.sqo[g]] >= ((z.v ->> 1)::int)))) l where ((e.fn[z.i] in ('jsonb_build_object', 'json_build_object') and (z.n - 1) % 2 = 0) or (e.fn[z.i] = 'set_config' and (z.v ->> 2 = 'setting_name' or (z.v ->> 2 is null and z.n = 1))))
            union all select s.i, 0, jsonb_build_object('k', 'F:PUT', 'o', 2 * s.i, 'j', jsonb_build_object('i', s.i, 'dec', 'MASCARAR', 'regra', w.j ->> 'regra', 'ev', '-')) from unnest(st.r) s(i) where e.lit[s.i] offset 0) q(s1, s2, v)))
  from (select (with recursive st(i) as (select w.a union all
      select case when e.tok[st.i] = '(' and e.mt[st.i] < w.b and (e.issq[st.i] or e.fn[st.i] in ('jsonb_build_object', 'json_build_object', 'set_config')) then e.mt[st.i] + 1 else st.i + 1 end
      from st where st.i < w.b) select coalesce(array_agg(st.i), '{}'::int[]) from st where st.i < w.b) as r offset 0) st) when 'PAIRS' then (select jsonb_build_object('c', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select pr.n, 0, case when coalesce(kq.ku ->> 't' = 'LIT' and exists (select 1 from jsonb_array_elements_text(kq.ku -> 'l') z(v) where e.trig[z.v::int]), false) then jsonb_strip_nulls(jsonb_build_object('k', 'MASKR', 'o', 2 * pr.vx, 'a', pr.vx, 'b', pr.vy, 'j', jsonb_build_object('regra', 'R1')))
                                else jsonb_strip_nulls(jsonb_build_object('k', 'R1NS', 'o', 2 * pr.vx, 'a', pr.vx, 'b', pr.vy, 'rc', w.rc, 'rf', w.rf)) end from (select (k.v ->> 0)::int as kx, (k.v ->> 1)::int as ky, (v.v ->> 0)::int as vx, (v.v ->> 1)::int as vy, k.n
          from jsonb_array_elements(w.j -> 'ks') with ordinality k(v, n) join jsonb_array_elements(w.j -> 'vs') with ordinality v(v, n) on v.n = k.n offset 0) pr
         cross join lateral (select (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[(pr.kx) + _pz.k, (pr.ky) - _pz.k] from (select min(t) as k from generate_series(0, greatest((pr.ky) - (pr.kx), 0) / 2 + 1) t where not coalesce(((pr.ky) - t) - ((pr.kx) + t) >= 2 and e.tok[(pr.kx) + t] = '(' and e.mt[(pr.kx) + t] = ((pr.ky) - t) - 1 and not e.issq[(pr.kx) + t] and not e.hascm[(pr.kx) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select (pr.kx)::int, (pr.ky)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) as ku offset 0) kq where kq.ku ->> 't' = 'LIT' offset 0) q(s1, s2, v)), 'f', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select pr.n, 0, jsonb_build_object('k', 'F:G9', 'j', jsonb_build_object('m', 'chave_dinamica')) from (select (k.v ->> 0)::int as kx, (k.v ->> 1)::int as ky, (v.v ->> 0)::int as vx, (v.v ->> 1)::int as vy, k.n
          from jsonb_array_elements(w.j -> 'ks') with ordinality k(v, n) join jsonb_array_elements(w.j -> 'vs') with ordinality v(v, n) on v.n = k.n offset 0) pr
         cross join lateral (select (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[(pr.kx) + _pz.k, (pr.ky) - _pz.k] from (select min(t) as k from generate_series(0, greatest((pr.ky) - (pr.kx), 0) / 2 + 1) t where not coalesce(((pr.ky) - t) - ((pr.kx) + t) >= 2 and e.tok[(pr.kx) + t] = '(' and e.mt[(pr.kx) + t] = ((pr.ky) - t) - 1 and not e.issq[(pr.kx) + t] and not e.hascm[(pr.kx) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select (pr.kx)::int, (pr.ky)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) as ku offset 0) kq where kq.ku ->> 't' <> 'LIT' and cardinality((select coalesce(array_agg(g order by g), '{}'::int[]) from generate_series((pr.vx), (pr.vy) - 1) g where e.lit[g] and (e.sqo[g] < (pr.vx) or e.mt[e.sqo[g]] >= (pr.vy)))) > 0
            union all select pr.n, l.v::int, jsonb_build_object('k', 'F:PUT', 'o', 2 * pr.kx, 'j', jsonb_build_object('i', l.v::int, 'dec', 'PRESERVAR', 'regra', 'R1', 'ev', '(b)')) from (select (k.v ->> 0)::int as kx, (k.v ->> 1)::int as ky, (v.v ->> 0)::int as vx, (v.v ->> 1)::int as vy, k.n
          from jsonb_array_elements(w.j -> 'ks') with ordinality k(v, n) join jsonb_array_elements(w.j -> 'vs') with ordinality v(v, n) on v.n = k.n offset 0) pr
         cross join lateral (select (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[(pr.kx) + _pz.k, (pr.ky) - _pz.k] from (select min(t) as k from generate_series(0, greatest((pr.ky) - (pr.kx), 0) / 2 + 1) t where not coalesce(((pr.ky) - t) - ((pr.kx) + t) >= 2 and e.tok[(pr.kx) + t] = '(' and e.mt[(pr.kx) + t] = ((pr.ky) - t) - 1 and not e.issq[(pr.kx) + t] and not e.hascm[(pr.kx) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select (pr.kx)::int, (pr.ky)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) as ku offset 0) kq
                  cross join lateral jsonb_array_elements_text(kq.ku -> 'l') l(v) where kq.ku ->> 't' = 'LIT'
            union all select 1e9 + k.n, l, jsonb_build_object('k', 'F:G9', 'j', jsonb_build_object('m', 'associacao_indeterminavel')) from jsonb_array_elements(w.j -> 'ks') with ordinality k(v, n)
                  cross join lateral unnest((select coalesce(array_agg(g order by g), '{}'::int[]) from generate_series(((k.v ->> 0)::int), ((k.v ->> 1)::int) - 1) g where e.lit[g] and (e.sqo[g] < ((k.v ->> 0)::int) or e.mt[e.sqo[g]] >= ((k.v ->> 1)::int)))) l
                  where k.n > jsonb_array_length(w.j -> 'vs') and e.trig[l] offset 0) q(s1, s2, v)))) when 'R1NS' then (select jsonb_build_object('c', case when x.u ->> 't' = 'LIT' then '[]'::jsonb
     when x.ch is not null then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select i.n, 0, jsonb_strip_nulls(jsonb_build_object('k', 'WALK', 'o', 2 * i.n, 'a', (i.v ->> 0)::int, 'b', (i.v ->> 1)::int, 'rc', w.rc, 'rf', w.rf)) from jsonb_array_elements(x.ch -> 'i') with ordinality i(v, n) offset 0) q(s1, s2, v))
     else jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'WALK', 'o', 0, 'a', w.a, 'b', w.b, 'rc', w.rc, 'rf', w.rf))) end, 'f', case when x.u ->> 't' = 'LIT' then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select l.v::int, 0, jsonb_build_object('k', 'F:PUT', 'o', 0, 'j', jsonb_build_object('i', l.v::int, 'dec', 'PRESERVAR', 'regra', 'R1', 'ev', '(b)')) from jsonb_array_elements_text(x.u -> 'l') l(v) offset 0) q(s1, s2, v))
     when x.ch is not null then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select l.n, 0, jsonb_build_object('k', 'F:PUT', 'o', 0, 'j', jsonb_build_object('i', l.v::int, 'dec', 'PRESERVAR', 'regra', 'R1', 'ev', '(b)')) from jsonb_array_elements_text(x.ch -> 'l') with ordinality l(v, n) offset 0) q(s1, s2, v))
     else '[]'::jsonb end)
  from (select y.u, case when y.u ->> 't' <> 'LIT' then (with recursive _hc(a, b, o, st) as (
    select _hq.p[1], _hq.p[2], array[]::int[], 'n'::text from (select (with recursive _tsp(a, b, d) as (select (w.a)::int, (w.b)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p offset 0) _hq
    union all
    select _hn.a, _hn.b, _hc.o || _hn.o, _hn.st from _hc cross join lateral (
      select _hr.* from (select (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_hc.a)) as x, _ss.g as y from (select g from generate_series((_hc.a), (_hc.b) - 1) g where (e.gk[g] < (_hc.a) or e.mt[e.gk[g]] >= (_hc.b)) and (e.tok[g] = '||') union all select (_hc.b) offset 0) _ss offset 0) _sz) as ps offset 0) _hop
      cross join lateral (select case when jsonb_array_length(_hop.ps) = 1 then (case when (_hc.b) - (_hc.a) >= 3 and e.tok[(_hc.b) - 1] = ')' and e.mt[(_hc.b) - 1] is not null and e.fn[e.mt[(_hc.b) - 1]] in ('concat', 'concat_ws', 'format') and (e.mt[(_hc.b) - 1] - (_hc.a) = 1 or (e.mt[(_hc.b) - 1] - (_hc.a) = 3 and e.tok[(_hc.a) + 1] = '.')) then e.mt[(_hc.b) - 1] end) end as cf offset 0) _hf
      cross join lateral (
        select _hc.a, _hc.b, 0 as o, case when cardinality(_hc.o) = 0 then 'x' when _hc.a < _hc.b then 'i' else 'z' end as st
        where jsonb_array_length(_hop.ps) = 1 and _hf.cf is null
        union all
        select _hz.p[1], _hz.p[2], _hx.n::int, case when _hz.p[2] - _hz.p[1] = 1 and e.lit[_hz.p[1]] then 'l' else 'n' end
        from jsonb_array_elements(case when jsonb_array_length(_hop.ps) > 1 then _hop.ps
                                       when _hf.cf is not null then (select coalesce(jsonb_agg(jsonb_build_array(_av.x2 + case when e.kwv[_av.x2] = 'variadic' and _av.x2 < _av.y then 1 else 0 end, _av.y, _av.nm)
                order by _av.y), '[]'::jsonb)
  from (select _as.y, _as.nm, case when _as.nm is not null then _as.x + 2 else _as.x end as x2
        from (select (_ap.v ->> 0)::int as x, (_ap.v ->> 1)::int as y,
                     case when (_ap.v ->> 1)::int - (_ap.v ->> 0)::int >= 2 and e.isid[(_ap.v ->> 0)::int] and e.tok[(_ap.v ->> 0)::int + 1] in ('=>', ':=')
                          then e.low[(_ap.v ->> 0)::int] end as nm
              from jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_hf.cf + 1)) as x, _ss.g as y from (select g from generate_series((_hf.cf + 1), (_hc.b - 1) - 1) g where (e.gk[g] < (_hf.cf + 1) or e.mt[e.gk[g]] >= (_hc.b - 1)) and (e.tok[g] = ',') union all select (_hc.b - 1) offset 0) _ss offset 0) _sz)) _ap(v) offset 0) _as offset 0) _av
  where (_hf.cf + 1) <> (_hc.b - 1)) end) with ordinality _hx(v, n)
        cross join lateral (select (with recursive _tsp(a, b, d) as (select ((_hx.v ->> 0)::int)::int, ((_hx.v ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p offset 0) _hz
      ) _hr
    ) _hn where _hc.st = 'n')
  select case when bool_or(_hc.st = 'x') then null else jsonb_build_object(
           'l', coalesce(jsonb_agg(_hc.a order by _hc.o) filter (where _hc.st = 'l'), '[]'::jsonb),
           'i', coalesce(jsonb_agg(jsonb_build_array(_hc.a, _hc.b) order by _hc.o) filter (where _hc.st = 'i'), '[]'::jsonb)) end
  from _hc where _hc.st in ('x', 'l', 'i')) end as ch from (select (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[(w.a) + _pz.k, (w.b) - _pz.k] from (select min(t) as k from generate_series(0, greatest((w.b) - (w.a), 0) / 2 + 1) t where not coalesce(((w.b) - t) - ((w.a) + t) >= 2 and e.tok[(w.a) + t] = '(' and e.mt[(w.a) + t] = ((w.b) - t) - 1 and not e.issq[(w.a) + t] and not e.hascm[(w.a) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select (w.a)::int, (w.b)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) as u offset 0) y offset 0) x) when 'RAISE' then (select jsonb_build_object('c', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (
      select 0, 0, jsonb_strip_nulls(jsonb_build_object('k', 'GROUP', 'j', jsonb_build_object('at', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (x.i)) as x, _ss.g as y from (select g from generate_series((x.i), (x.u) - 1) g where (e.gk[g] < (x.i) or e.mt[e.gk[g]] >= (x.u)) and (e.tok[g] = ',') union all select (x.u) offset 0) _ss offset 0) _sz), 'fo', false))) where x.i < x.u
      union all
      select 1, z.x, case when z.eq = z.x + 1 and e.isid[z.x] then jsonb_strip_nulls(jsonb_build_object('k', 'VALEXPR', 'a', z.eq + 1, 'b', z.y, 'j', jsonb_build_object('t', z.x)))
                         else jsonb_strip_nulls(jsonb_build_object('k', 'GROUP', 'j', jsonb_build_object('at', jsonb_build_array(jsonb_build_array(z.x, z.y)), 'fo', false))) end
      from (select p.x, p.y, coalesce((select min(g) from generate_series((p.x), (p.y) - 1) g where (e.gk[g] < (p.x) or e.mt[e.gk[g]] >= (p.y)) and (e.tok[g] in ('=', ':='))), null) as eq
            from (select (v ->> 0)::int as x, (v ->> 1)::int as y from jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (x.u + 1)) as x, _ss.g as y from (select g from generate_series((x.u + 1), (w.b) - 1) g where (e.gk[g] < (x.u + 1) or e.mt[e.gk[g]] >= (w.b)) and (e.tok[g] = ',') union all select (w.b) offset 0) _ss offset 0) _sz)) v offset 0) p offset 0) z
      where x.u < w.b) q(s1, s2, v)), 'f', '[]'::jsonb)
  from (select y.i, coalesce((select min(g) from generate_series((y.i), (w.b) - 1) g where (e.gk[g] < (y.i) or e.mt[e.gk[g]] >= (w.b)) and (e.kwv[g] = 'using')), w.b) as u
        from (select w.a + case when w.a < w.b and e.kwv[w.a] in ('exception', 'notice', 'warning', 'info', 'log', 'debug') then 1 else 0 end as i offset 0) y offset 0) x) when 'ROWU' then (select jsonb_build_object('c', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select r.x, 0, case when r.sens or r.u ->> 't' = 'EXPR' then jsonb_strip_nulls(jsonb_build_object('k', 'SIDE', 'o', 2 * r.x, 'j', jsonb_build_object('U', r.u, 'info', r.info), 'rg', to_jsonb(w.p), 'rc', to_jsonb(w.p), 'rf', to_jsonb(w.p)))
                               else jsonb_strip_nulls(jsonb_build_object('k', 'WALK', 'o', 2 * r.x, 'a', r.x, 'b', r.y, 'rc', to_jsonb(w.p), 'rf', to_jsonb(w.p))) end
            from (select q.*, coalesce((q.info ->> 0)::boolean, false) as sens from (
        select (s.v ->> 0)::int as x, (s.v ->> 1)::int as y, w.j -> 'cols' -> (s.n::int - 1) as col,
               (case (w.j -> 'cols' -> (s.n::int - 1)) ->> 't' when 'COL' then jsonb_build_array(e.trig[((w.j -> 'cols' -> (s.n::int - 1)) ->> 'i')::int], coalesce(e.pap[((w.j -> 'cols' -> (s.n::int - 1)) ->> 'i')::int], 'DESCONHECIDO')) when 'JSON' then jsonb_build_array(e.trig[((w.j -> 'cols' -> (s.n::int - 1)) ->> 'i')::int], 'DESCONHECIDO') end) as info, (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((s.v ->> 0)::int) + _pz.k, ((s.v ->> 1)::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((s.v ->> 1)::int) - ((s.v ->> 0)::int), 0) / 2 + 1) t where not coalesce((((s.v ->> 1)::int) - t) - (((s.v ->> 0)::int) + t) >= 2 and e.tok[((s.v ->> 0)::int) + t] = '(' and e.mt[((s.v ->> 0)::int) + t] = (((s.v ->> 1)::int) - t) - 1 and not e.issq[((s.v ->> 0)::int) + t] and not e.hascm[((s.v ->> 0)::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((s.v ->> 0)::int)::int, ((s.v ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) as u
        from jsonb_array_elements(w.j -> 'el') with ordinality s(v, n)) q offset 0) r where r.sens or r.u ->> 't' <> 'LIT' offset 0) q(s1, s2, v)), 'f', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select r.x, 0, jsonb_build_object('k', 'F:CT', 'j', '{}'::jsonb) from (select q.*, coalesce((q.info ->> 0)::boolean, false) as sens from (
        select (s.v ->> 0)::int as x, (s.v ->> 1)::int as y, w.j -> 'cols' -> (s.n::int - 1) as col,
               (case (w.j -> 'cols' -> (s.n::int - 1)) ->> 't' when 'COL' then jsonb_build_array(e.trig[((w.j -> 'cols' -> (s.n::int - 1)) ->> 'i')::int], coalesce(e.pap[((w.j -> 'cols' -> (s.n::int - 1)) ->> 'i')::int], 'DESCONHECIDO')) when 'JSON' then jsonb_build_array(e.trig[((w.j -> 'cols' -> (s.n::int - 1)) ->> 'i')::int], 'DESCONHECIDO') end) as info, (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((s.v ->> 0)::int) + _pz.k, ((s.v ->> 1)::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((s.v ->> 1)::int) - ((s.v ->> 0)::int), 0) / 2 + 1) t where not coalesce((((s.v ->> 1)::int) - t) - (((s.v ->> 0)::int) + t) >= 2 and e.tok[((s.v ->> 0)::int) + t] = '(' and e.mt[((s.v ->> 0)::int) + t] = (((s.v ->> 1)::int) - t) - 1 and not e.issq[((s.v ->> 0)::int) + t] and not e.hascm[((s.v ->> 0)::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((s.v ->> 0)::int)::int, ((s.v ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) as u
        from jsonb_array_elements(w.j -> 'el') with ordinality s(v, n)) q offset 0) r where r.col is not null and (r.col ->> 't' = 'COL' and e.pap[(r.col ->> 'i')::int] is null)
            union all select r.x, 1, jsonb_build_object('k', 'F:GU', 'o', 2 * r.x, 'j', jsonb_build_object('r', to_jsonb(w.p), 'u', r.u, 'info', r.info)) from (select q.*, coalesce((q.info ->> 0)::boolean, false) as sens from (
        select (s.v ->> 0)::int as x, (s.v ->> 1)::int as y, w.j -> 'cols' -> (s.n::int - 1) as col,
               (case (w.j -> 'cols' -> (s.n::int - 1)) ->> 't' when 'COL' then jsonb_build_array(e.trig[((w.j -> 'cols' -> (s.n::int - 1)) ->> 'i')::int], coalesce(e.pap[((w.j -> 'cols' -> (s.n::int - 1)) ->> 'i')::int], 'DESCONHECIDO')) when 'JSON' then jsonb_build_array(e.trig[((w.j -> 'cols' -> (s.n::int - 1)) ->> 'i')::int], 'DESCONHECIDO') end) as info, (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((s.v ->> 0)::int) + _pz.k, ((s.v ->> 1)::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((s.v ->> 1)::int) - ((s.v ->> 0)::int), 0) / 2 + 1) t where not coalesce((((s.v ->> 1)::int) - t) - (((s.v ->> 0)::int) + t) >= 2 and e.tok[((s.v ->> 0)::int) + t] = '(' and e.mt[((s.v ->> 0)::int) + t] = (((s.v ->> 1)::int) - t) - 1 and not e.issq[((s.v ->> 0)::int) + t] and not e.hascm[((s.v ->> 0)::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((s.v ->> 0)::int)::int, ((s.v ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) as u
        from jsonb_array_elements(w.j -> 'el') with ordinality s(v, n)) q offset 0) r where not r.sens and r.u ->> 't' = 'LIT'
            union all select r.x, 2, jsonb_build_object('k', 'F:TR', 'o', 2 * r.x, 'j', jsonb_build_object('r', to_jsonb(w.p), 'u', r.u, 'info', r.info)) from (select q.*, coalesce((q.info ->> 0)::boolean, false) as sens from (
        select (s.v ->> 0)::int as x, (s.v ->> 1)::int as y, w.j -> 'cols' -> (s.n::int - 1) as col,
               (case (w.j -> 'cols' -> (s.n::int - 1)) ->> 't' when 'COL' then jsonb_build_array(e.trig[((w.j -> 'cols' -> (s.n::int - 1)) ->> 'i')::int], coalesce(e.pap[((w.j -> 'cols' -> (s.n::int - 1)) ->> 'i')::int], 'DESCONHECIDO')) when 'JSON' then jsonb_build_array(e.trig[((w.j -> 'cols' -> (s.n::int - 1)) ->> 'i')::int], 'DESCONHECIDO') end) as info, (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((s.v ->> 0)::int) + _pz.k, ((s.v ->> 1)::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((s.v ->> 1)::int) - ((s.v ->> 0)::int), 0) / 2 + 1) t where not coalesce((((s.v ->> 1)::int) - t) - (((s.v ->> 0)::int) + t) >= 2 and e.tok[((s.v ->> 0)::int) + t] = '(' and e.mt[((s.v ->> 0)::int) + t] = (((s.v ->> 1)::int) - t) - 1 and not e.issq[((s.v ->> 0)::int) + t] and not e.hascm[((s.v ->> 0)::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((s.v ->> 0)::int)::int, ((s.v ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) as u
        from jsonb_array_elements(w.j -> 'el') with ordinality s(v, n)) q offset 0) r where not r.sens and coalesce(r.u ->> 't' = 'LIT' and exists (select 1 from jsonb_array_elements_text(r.u -> 'l') z(v) where e.trig[z.v::int]), false)
            union all select 1e10, 0, jsonb_build_object('k', 'F:RES', 'o', 2000000000, 'j', jsonb_build_object('r', to_jsonb(w.p), 'regra', w.j ->> 'regra')) offset 0) q(s1, s2, v)))) when 'SIDE' then (select jsonb_build_object('c', case
   when x.t in ('COL', 'JSON') then '[]'::jsonb
   when x.sens and x.t in ('EXPR', 'TUPLA') then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select r.n, 0, jsonb_strip_nulls(jsonb_build_object('k', 'MASKR', 'o', 2 * r.n, 'a', r.x, 'b', r.y, 'j', jsonb_build_object('regra', 'R2' || (select case when exists (select 1 from generate_series((_8q.p[1]), (_8q.p[2]) - 1) g where (e.gk[g] < (_8q.p[1]) or e.mt[e.gk[g]] >= (_8q.p[2])) and (e.tok[g] = '||')) or (case when (_8q.p[2]) - (_8q.p[1]) >= 3 and e.tok[(_8q.p[2]) - 1] = ')' and e.mt[(_8q.p[2]) - 1] is not null and e.fn[e.mt[(_8q.p[2]) - 1]] in ('concat', 'concat_ws', 'format') and (e.mt[(_8q.p[2]) - 1] - (_8q.p[1]) = 1 or (e.mt[(_8q.p[2]) - 1] - (_8q.p[1]) = 3 and e.tok[(_8q.p[1]) + 1] = '.')) then e.mt[(_8q.p[2]) - 1] end) is not null then '+R8' else '' end from (select (with recursive _tsp(a, b, d) as (select (r.x)::int, (r.y)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p offset 0) _8q)))) from (select 1::bigint as n, (x.u ->> 'x')::int as x, (x.u ->> 'y')::int as y where x.t = 'EXPR'
                       union all select p.n, (p.v ->> 0)::int, (p.v ->> 1)::int from jsonb_array_elements(x.u -> 'p') with ordinality p(v, n) where x.t = 'TUPLA' offset 0) r offset 0) q(s1, s2, v))
   when x.sens and x.t = 'LISTA' then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'MASKR', 'a', (x.u ->> 'x')::int, 'b', (x.u ->> 'y')::int, 'j', jsonb_build_object('regra', 'R2'))))
   when x.sens then '[]'::jsonb
   when x.t = 'LIT' then '[]'::jsonb
   when x.t in ('LISTA', 'LISTALIT') then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'LISTA', 'j', jsonb_build_object('L', jsonb_build_object('t', 'ANYLISTA', 'u', x.u), 'sens', false), 'rg', w.rg, 'rc', w.rc, 'rf', w.rf)))
   when x.t = 'EXPR' and x.ch is not null then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select (i.v ->> 0)::int, 0, jsonb_strip_nulls(jsonb_build_object('k', 'WALK', 'o', 2 * (i.v ->> 0)::int, 'a', (i.v ->> 0)::int, 'b', (i.v ->> 1)::int, 'rc', w.rc, 'rf', w.rf)) from jsonb_array_elements(x.ch -> 'i') i(v) offset 0) q(s1, s2, v))
   when x.t = 'EXPR' then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'WALK', 'o', 0, 'a', (x.u ->> 'x')::int, 'b', (x.u ->> 'y')::int, 'rc', w.rc, 'rf', w.rf, 'bnd', x.info)))
   when x.t = 'TUPLA' then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select (i.v ->> 0)::int, 0, jsonb_strip_nulls(jsonb_build_object('k', 'WALK', 'o', 2 * (i.v ->> 0)::int, 'a', (i.v ->> 0)::int, 'b', (i.v ->> 1)::int, 'rc', w.rc, 'rf', w.rf)) from jsonb_array_elements(x.u -> 'p') i(v) offset 0) q(s1, s2, v))
   else '[]'::jsonb end, 'f', case
   when x.t in ('COL', 'JSON') then '[]'::jsonb
   when x.sens and x.t = 'LIT' then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select 1, (l.v)::int, jsonb_build_object('k', 'F:PUT', 'o', 0, 'j', jsonb_build_object('i', l.v::int, 'dec', 'MASCARAR', 'regra', 'R2', 'ev', '-')) from jsonb_array_elements_text(x.u -> 'l') l(v) union all select 2, 0, jsonb_build_object('k', 'F:GU', 'j', jsonb_build_object('r', w.rg, 'u', x.u, 'info', x.info)) offset 0) q(s1, s2, v))
   when x.sens and x.t in ('EXPR', 'TUPLA') then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select r.n, 0, jsonb_build_object('k', 'F:GU', 'j', jsonb_build_object('r', w.rg, 'u', jsonb_build_object('t', 'RANGE', 'x', r.x, 'y', r.y), 'info', x.info)) from (select 1::bigint as n, (x.u ->> 'x')::int as x, (x.u ->> 'y')::int as y where x.t = 'EXPR'
                       union all select p.n, (p.v ->> 0)::int, (p.v ->> 1)::int from jsonb_array_elements(x.u -> 'p') with ordinality p(v, n) where x.t = 'TUPLA' offset 0) r offset 0) q(s1, s2, v))
   when x.sens and x.t = 'LISTALIT' then jsonb_build_array(jsonb_build_object('k', 'F:PUT', 'o', 0, 'j', jsonb_build_object('i', (x.u ->> 'i')::int, 'dec', 'MASCARAR', 'regra', 'R2', 'ev', '-')))
   when x.sens then '[]'::jsonb
   when x.t = 'LIT' then jsonb_build_array(jsonb_build_object('k', 'F:GU', 'j', jsonb_build_object('r', w.rg, 'u', x.u, 'info', x.info)))
        || case when coalesce(x.u ->> 't' = 'LIT' and exists (select 1 from jsonb_array_elements_text(x.u -> 'l') z(v) where e.trig[z.v::int]), false) then jsonb_build_array(jsonb_build_object('k', 'F:TR', 'j', jsonb_build_object('r', w.rf, 'u', x.u, 'info', x.info))) else '[]'::jsonb end
   when x.t = 'EXPR' and x.ch is not null then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select l.n, 0, jsonb_build_object('k', 'F:GU', 'o', -2, 'j', jsonb_build_object('r', w.rg, 'u', jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(l.v::int)), 'info', x.info))
          from jsonb_array_elements_text(x.ch -> 'l') with ordinality l(v, n)
          union all select l.n, 1, jsonb_build_object('k', 'F:TR', 'o', -2, 'j', jsonb_build_object('r', w.rf, 'u', jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(l.v::int)), 'info', x.info))
          from jsonb_array_elements_text(x.ch -> 'l') with ordinality l(v, n) where e.trig[l.v::int]
          union all select 1e9, (i.v ->> 0)::int, jsonb_build_object('k', 'F:GU', 'o', 2 * (i.v ->> 0)::int, 'j', jsonb_build_object('r', w.rg, 'u', jsonb_build_object('t', 'RANGE', 'x', (i.v ->> 0)::int, 'y', (i.v ->> 1)::int), 'info', x.info))
          from jsonb_array_elements(x.ch -> 'i') i(v) offset 0) q(s1, s2, v))
   when x.t = 'EXPR' then jsonb_build_array(jsonb_build_object('k', 'F:GU', 'j', jsonb_build_object('r', w.rg, 'u', jsonb_build_object('t', 'RANGE', 'x', (x.u ->> 'x')::int, 'y', (x.u ->> 'y')::int), 'info', x.info)))
   else '[]'::jsonb end)
  from (select y.*, case when not y.sens and y.t = 'EXPR' then (with recursive _hc(a, b, o, st) as (
    select _hq.p[1], _hq.p[2], array[]::int[], 'n'::text from (select (with recursive _tsp(a, b, d) as (select ((y.u ->> 'x')::int)::int, ((y.u ->> 'y')::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p offset 0) _hq
    union all
    select _hn.a, _hn.b, _hc.o || _hn.o, _hn.st from _hc cross join lateral (
      select _hr.* from (select (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_hc.a)) as x, _ss.g as y from (select g from generate_series((_hc.a), (_hc.b) - 1) g where (e.gk[g] < (_hc.a) or e.mt[e.gk[g]] >= (_hc.b)) and (e.tok[g] = '||') union all select (_hc.b) offset 0) _ss offset 0) _sz) as ps offset 0) _hop
      cross join lateral (select case when jsonb_array_length(_hop.ps) = 1 then (case when (_hc.b) - (_hc.a) >= 3 and e.tok[(_hc.b) - 1] = ')' and e.mt[(_hc.b) - 1] is not null and e.fn[e.mt[(_hc.b) - 1]] in ('concat', 'concat_ws', 'format') and (e.mt[(_hc.b) - 1] - (_hc.a) = 1 or (e.mt[(_hc.b) - 1] - (_hc.a) = 3 and e.tok[(_hc.a) + 1] = '.')) then e.mt[(_hc.b) - 1] end) end as cf offset 0) _hf
      cross join lateral (
        select _hc.a, _hc.b, 0 as o, case when cardinality(_hc.o) = 0 then 'x' when _hc.a < _hc.b then 'i' else 'z' end as st
        where jsonb_array_length(_hop.ps) = 1 and _hf.cf is null
        union all
        select _hz.p[1], _hz.p[2], _hx.n::int, case when _hz.p[2] - _hz.p[1] = 1 and e.lit[_hz.p[1]] then 'l' else 'n' end
        from jsonb_array_elements(case when jsonb_array_length(_hop.ps) > 1 then _hop.ps
                                       when _hf.cf is not null then (select coalesce(jsonb_agg(jsonb_build_array(_av.x2 + case when e.kwv[_av.x2] = 'variadic' and _av.x2 < _av.y then 1 else 0 end, _av.y, _av.nm)
                order by _av.y), '[]'::jsonb)
  from (select _as.y, _as.nm, case when _as.nm is not null then _as.x + 2 else _as.x end as x2
        from (select (_ap.v ->> 0)::int as x, (_ap.v ->> 1)::int as y,
                     case when (_ap.v ->> 1)::int - (_ap.v ->> 0)::int >= 2 and e.isid[(_ap.v ->> 0)::int] and e.tok[(_ap.v ->> 0)::int + 1] in ('=>', ':=')
                          then e.low[(_ap.v ->> 0)::int] end as nm
              from jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_hf.cf + 1)) as x, _ss.g as y from (select g from generate_series((_hf.cf + 1), (_hc.b - 1) - 1) g where (e.gk[g] < (_hf.cf + 1) or e.mt[e.gk[g]] >= (_hc.b - 1)) and (e.tok[g] = ',') union all select (_hc.b - 1) offset 0) _ss offset 0) _sz)) _ap(v) offset 0) _as offset 0) _av
  where (_hf.cf + 1) <> (_hc.b - 1)) end) with ordinality _hx(v, n)
        cross join lateral (select (with recursive _tsp(a, b, d) as (select ((_hx.v ->> 0)::int)::int, ((_hx.v ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p offset 0) _hz
      ) _hr
    ) _hn where _hc.st = 'n')
  select case when bool_or(_hc.st = 'x') then null else jsonb_build_object(
           'l', coalesce(jsonb_agg(_hc.a order by _hc.o) filter (where _hc.st = 'l'), '[]'::jsonb),
           'i', coalesce(jsonb_agg(jsonb_build_array(_hc.a, _hc.b) order by _hc.o) filter (where _hc.st = 'i'), '[]'::jsonb)) end
  from _hc where _hc.st in ('x', 'l', 'i')) end as ch
        from (select w.j -> 'U' as u, w.j -> 'U' ->> 't' as t, w.j -> 'info' as info, coalesce((w.j -> 'info' ->> 0)::boolean, false) as sens offset 0) y offset 0) x) when 'STMT' then (select jsonb_build_object('c', case
   when z.w in ('perform', 'return') then case when w.a + 1 < w.b then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'STMT', 'a', w.a + 1, 'b', w.b))) else '[]'::jsonb end
   when z.w = 'execute' then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'EXECUTE', 'a', w.a + 1, 'b', w.b)))
   when z.w = 'raise' then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'RAISE', 'a', w.a + 1, 'b', w.b)))
   when z.w in ('if', 'elsif', 'while') then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'BOOLROOT', 'a', w.a + 1, 'b', z.t)))
        || case when z.t + 1 < w.b then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'STMT', 'a', z.t + 1, 'b', w.b))) else '[]'::jsonb end
   when z.w in ('else', 'begin', 'loop', 'then', 'declare') then case when w.a + 1 < w.b then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'STMT', 'a', w.a + 1, 'b', w.b))) else '[]'::jsonb end
   when z.w = 'end' then '[]'::jsonb
   when z.w = 'create' then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'CREATE', 'a', w.a, 'b', w.b)))
   when z.v is not null then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'VALEXPR', 'a', z.v + 1, 'b', w.b, 'j', jsonb_build_object('t', w.a))))
   when z.w = 'insert' then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'INSERT', 'a', w.a, 'b', w.b)))
   when z.w = 'update' then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'UPDATE', 'a', w.a, 'b', w.b)))
   when z.w in ('select', 'with', 'values', 'delete') then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'CLAUSES', 'a', w.a, 'b', w.b)))
   when z.anycl then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'CLAUSES', 'a', w.a, 'b', w.b)))
   else jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'BOOLROOT', 'a', w.a, 'b', w.b))) end, 'f', '[]'::jsonb)
  from (select y.*, (select min(tc.g) from (select _kz.g from (select _ky.g, coalesce(lag(_ky.d) over (order by _ky.g), 0) as db from (select _kx.g, _kx.s - least(0, min(_kx.s) over (order by _kx.g rows unbounded preceding)) as d from (select g, sum(case when e.kwv[g] = 'case' then 1 when e.kwv[g] = 'end' then -1 else 0 end) over (order by g rows unbounded preceding) as s from generate_series((w.a), (w.b) - 1) g where (e.gk[g] < (w.a) or e.mt[e.gk[g]] >= (w.b)) offset 0) _kx offset 0) _ky offset 0) _kz where _kz.db = 0 and e.kwv[_kz.g] is distinct from 'case' offset 0) tc where (e.tok[tc.g] = ':=' or (e.tok[tc.g] = '=' and y.w is not distinct from 'default'))
                      and (y.c1 is null or tc.g < y.c1)) as v
        from (select e.kwv[w.a] as w,
                     case when e.kwv[w.a] in ('if', 'elsif', 'while') then coalesce((select min(g) from generate_series((w.a + 1), (w.b) - 1) g where (e.gk[g] < (w.a + 1) or e.mt[e.gk[g]] >= (w.b)) and (e.kwv[g] in ('then', 'loop'))), w.b) end as t,
                     (select min(tc.g) from (select _kz.g from (select _ky.g, coalesce(lag(_ky.d) over (order by _ky.g), 0) as db from (select _kx.g, _kx.s - least(0, min(_kx.s) over (order by _kx.g rows unbounded preceding)) as d from (select g, sum(case when e.kwv[g] = 'case' then 1 when e.kwv[g] = 'end' then -1 else 0 end) over (order by g rows unbounded preceding) as s from generate_series((w.a), (w.b) - 1) g where (e.gk[g] < (w.a) or e.mt[e.gk[g]] >= (w.b)) offset 0) _kx offset 0) _ky offset 0) _kz where _kz.db = 0 and e.kwv[_kz.g] is distinct from 'case' offset 0) tc where e.kwv[tc.g] in ('select', 'from', 'where', 'group', 'order', 'having', 'limit', 'offset', 'returning', 'values', 'set', 'into', 'then', 'else', 'elsif', 'when', 'loop', 'using', 'on', 'join', 'union', 'except', 'intersect', 'window', 'if', 'while', 'perform', 'return', 'execute', 'raise', 'begin', 'end', 'declare', 'insert', 'update', 'delete', 'for', 'foreach', 'exit', 'continue', 'returns', 'language', 'as', 'create', 'with', 'do') and tc.g > w.a) as c1,
                     exists (select 1 from (select _kz.g from (select _ky.g, coalesce(lag(_ky.d) over (order by _ky.g), 0) as db from (select _kx.g, _kx.s - least(0, min(_kx.s) over (order by _kx.g rows unbounded preceding)) as d from (select g, sum(case when e.kwv[g] = 'case' then 1 when e.kwv[g] = 'end' then -1 else 0 end) over (order by g rows unbounded preceding) as s from generate_series((w.a), (w.b) - 1) g where (e.gk[g] < (w.a) or e.mt[e.gk[g]] >= (w.b)) offset 0) _kx offset 0) _ky offset 0) _kz where _kz.db = 0 and e.kwv[_kz.g] is distinct from 'case' offset 0) tc where e.kwv[tc.g] in ('select', 'from', 'where', 'group', 'order', 'having', 'limit', 'offset', 'returning', 'values', 'set', 'into', 'then', 'else', 'elsif', 'when', 'loop', 'using', 'on', 'join', 'union', 'except', 'intersect', 'window', 'if', 'while', 'perform', 'return', 'execute', 'raise', 'begin', 'end', 'declare', 'insert', 'update', 'delete', 'for', 'foreach', 'exit', 'continue', 'returns', 'language', 'as', 'create', 'with', 'do')) as anycl offset 0) y offset 0) z) when 'STMTS' then (select jsonb_build_object('c', case when d.p2 is not null then (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (
      select 1, 0, jsonb_strip_nulls(jsonb_build_object('k', 'CREATE', 'a', w.a, 'b', d.p1)) where w.a < d.p1
      union all select 2, 0, jsonb_strip_nulls(jsonb_build_object('k', 'STMTS', 'a', d.p1 + 1, 'b', d.p2))
      union all select 3, 0, jsonb_strip_nulls(jsonb_build_object('k', 'STMTS', 'a', d.p2 + 1, 'b', w.b)) where d.p2 + 1 < w.b) q(s1, s2, v))
    else (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select z.x, 0, jsonb_strip_nulls(jsonb_build_object('k', 'STMT', 'o', 2 * z.x, 'a', z.x, 'b', z.y)) from (select (v ->> 0)::int as x, (v ->> 1)::int as y
          from jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (w.a)) as x, _ss.g as y from (select g from generate_series((w.a), (w.b) - 1) g where (e.gk[g] < (w.a) or e.mt[e.gk[g]] >= (w.b)) and (e.tok[g] = ';') union all select (w.b) offset 0) _ss offset 0) _sz)) v offset 0) z where z.x < z.y offset 0) q(s1, s2, v)) end, 'f', '[]'::jsonb)
  from (select min(g) as p1, (array_agg(g order by g))[2] as p2 from generate_series(w.a, w.b - 1) g where e.tipo[g] = 'delim_funcao' offset 0) d) when 'UNKCALL' then (select jsonb_build_object('c', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select a.n, 0, case when a.v ->> 2 is not null
               then jsonb_strip_nulls(jsonb_build_object('k', 'SIDE', 'o', 2 * (a.v ->> 0)::int, 'j', jsonb_build_object('U', a.u, 'info', jsonb_build_array(e.trig[(a.v ->> 0)::int - 2], coalesce(e.pap[(a.v ->> 0)::int - 2], 'DESCONHECIDO'))), 'rg', w.rc, 'rc', w.rc, 'rf', w.rf))
               else jsonb_strip_nulls(jsonb_build_object('k', 'WALK', 'o', 2 * (a.v ->> 0)::int, 'a', (a.v ->> 0)::int, 'b', (a.v ->> 1)::int, 'rc', w.rc, 'rf', w.rf)) end
            from (select s.v, s.n, (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((s.v ->> 0)::int) + _pz.k, ((s.v ->> 1)::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((s.v ->> 1)::int) - ((s.v ->> 0)::int), 0) / 2 + 1) t where not coalesce((((s.v ->> 1)::int) - t) - (((s.v ->> 0)::int) + t) >= 2 and e.tok[((s.v ->> 0)::int) + t] = '(' and e.mt[((s.v ->> 0)::int) + t] = (((s.v ->> 1)::int) - t) - 1 and not e.issq[((s.v ->> 0)::int) + t] and not e.hascm[((s.v ->> 0)::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((s.v ->> 0)::int)::int, ((s.v ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) as u from jsonb_array_elements(w.j -> 'A') with ordinality s(v, n) offset 0) a where a.v ->> 2 is not null or a.u ->> 't' <> 'LIT' offset 0) q(s1, s2, v)), 'f', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select a.n, l.v::int, jsonb_build_object('k', 'F:FL', 'o', 2 * (a.v ->> 0)::int, 'j', jsonb_build_object('r', w.rf, 'i', l.v::int)) from (select s.v, s.n, (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((s.v ->> 0)::int) + _pz.k, ((s.v ->> 1)::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((s.v ->> 1)::int) - ((s.v ->> 0)::int), 0) / 2 + 1) t where not coalesce((((s.v ->> 1)::int) - t) - (((s.v ->> 0)::int) + t) >= 2 and e.tok[((s.v ->> 0)::int) + t] = '(' and e.mt[((s.v ->> 0)::int) + t] = (((s.v ->> 1)::int) - t) - 1 and not e.issq[((s.v ->> 0)::int) + t] and not e.hascm[((s.v ->> 0)::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((s.v ->> 0)::int)::int, ((s.v ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) as u from jsonb_array_elements(w.j -> 'A') with ordinality s(v, n) offset 0) a cross join lateral jsonb_array_elements_text(a.u -> 'l') l(v)
              where a.v ->> 2 is null and a.u ->> 't' = 'LIT'
            union all select a.n, 1e9, jsonb_build_object('k', 'F:TR', 'o', 2 * (a.v ->> 0)::int, 'j', jsonb_build_object('r', w.rf, 'u', a.u)) from (select s.v, s.n, (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((s.v ->> 0)::int) + _pz.k, ((s.v ->> 1)::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((s.v ->> 1)::int) - ((s.v ->> 0)::int), 0) / 2 + 1) t where not coalesce((((s.v ->> 1)::int) - t) - (((s.v ->> 0)::int) + t) >= 2 and e.tok[((s.v ->> 0)::int) + t] = '(' and e.mt[((s.v ->> 0)::int) + t] = (((s.v ->> 1)::int) - t) - 1 and not e.issq[((s.v ->> 0)::int) + t] and not e.hascm[((s.v ->> 0)::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((s.v ->> 0)::int)::int, ((s.v ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) as u from jsonb_array_elements(w.j -> 'A') with ordinality s(v, n) offset 0) a where a.v ->> 2 is null and coalesce(a.u ->> 't' = 'LIT' and exists (select 1 from jsonb_array_elements_text(a.u -> 'l') z(v) where e.trig[z.v::int]), false) offset 0) q(s1, s2, v)))) when 'UPDATE' then (select jsonb_build_object('c', case when x.st is null then case when e.kwv[w.a] = 'update' and w.a + 1 < w.b then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'CLAUSES', 'a', w.a + 1, 'b', w.b))) else '[]'::jsonb end
  else (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (
      select 1, z.x, case
        when z.eq is null then jsonb_strip_nulls(jsonb_build_object('k', 'BOOLROOT', 'a', z.x, 'b', z.y))
        when e.tok[z.x] = '(' and e.mt[z.x] = z.eq - 1 then
          case when e.tok[z.r0] = '(' and e.mt[z.r0] = z.y - 1
               then jsonb_strip_nulls(jsonb_build_object('k', 'ROWU', 'j', jsonb_build_object('cols', (select jsonb_agg(jsonb_build_object('t', 'COL', 'i', (c.v ->> 0)::int) order by (c.v ->> 0)::int) from jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (z.x + 1)) as x, _ss.g as y from (select g from generate_series((z.x + 1), (z.eq - 1) - 1) g where (e.gk[g] < (z.x + 1) or e.mt[e.gk[g]] >= (z.eq - 1)) and (e.tok[g] = ',') union all select (z.eq - 1) offset 0) _ss offset 0) _sz)) c(v)), 'el', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (z.r0 + 1)) as x, _ss.g as y from (select g from generate_series((z.r0 + 1), (z.y - 1) - 1) g where (e.gk[g] < (z.r0 + 1) or e.mt[e.gk[g]] >= (z.y - 1)) and (e.tok[g] = ',') union all select (z.y - 1) offset 0) _ss offset 0) _sz), 'regra', 'R3')))
               else jsonb_strip_nulls(jsonb_build_object('k', 'BOOLROOT', 'a', z.eq + 1, 'b', z.y)) end
        else jsonb_strip_nulls(jsonb_build_object('k', 'VALEXPR', 'a', z.eq + 1, 'b', z.y, 'j', jsonb_build_object('t', (select max(h) from generate_series(z.x, z.eq - 1) h where e.isid[h])))) end
      from (select p.*, p.eq + 1 + case when e.kwv[p.eq + 1] = 'row' then 1 else 0 end as r0
            from (select (v ->> 0)::int as x, (v ->> 1)::int as y, coalesce((select min(g) from generate_series(((v ->> 0)::int), ((v ->> 1)::int) - 1) g where (e.gk[g] < ((v ->> 0)::int) or e.mt[e.gk[g]] >= ((v ->> 1)::int)) and (e.tok[g] = '=')), null) as eq
                  from jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (x.st + 1)) as x, _ss.g as y from (select g from generate_series((x.st + 1), (x.e) - 1) g where (e.gk[g] < (x.st + 1) or e.mt[e.gk[g]] >= (x.e)) and (e.tok[g] = ',') union all select (x.e) offset 0) _ss offset 0) _sz)) v offset 0) p offset 0) z
      union all select 2, 0, jsonb_strip_nulls(jsonb_build_object('k', 'CLAUSES', 'a', x.e, 'b', w.b)) where x.e < w.b) q(s1, s2, v)) end, 'f', '[]'::jsonb)
  from (select y.st, case when y.st is not null then coalesce((select min(g) from generate_series((y.st + 1), (w.b) - 1) g where (e.gk[g] < (y.st + 1) or e.mt[e.gk[g]] >= (w.b)) and (e.kwv[g] in ('where', 'from', 'returning'))), w.b) end as e
        from (select coalesce((select min(g) from generate_series((w.a), (w.b) - 1) g where (e.gk[g] < (w.a) or e.mt[e.gk[g]] >= (w.b)) and (e.kwv[g] = 'set')), null) as st offset 0) y offset 0) x) when 'VALEXPR' then (select jsonb_build_object('c', case
     when x.c1 then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'SIDE', 'j', jsonb_build_object('U', x.u, 'info', x.info))))
     when x.c2 then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'LISTA', 'j', jsonb_build_object('L', jsonb_build_object('t', 'ANYLISTA', 'u', x.u), 'ev', case when (select cardinality(c.c) = 2 and c.c[1] in ('redact', 'redacted', 'mask', 'masked', 'strip', 'stripped', 'hide', 'hidden', 'omit', 'omitted', 'sensitive', 'blocked', 'denied', 'allowed', 'required', 'expected', 'known') and c.c[2] in ('keys', 'fields', 'names', 'columns', 'attributes')
         from (select case when b.c[1] in ('v', 'p') and left(b.nm, length(b.c[1]) + 1) = b.c[1] || '_' then b.c[2:] else b.c end as c
               from (select a.nm, array(select p from unnest(regexp_split_to_array(a.nm, '_+')) p where p <> '') as c
                     from (select translate(e.tok[x.t], 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') as nm offset 0) a offset 0) b offset 0) c) and e.cls[x.t] in ('FRACO', 'NENHUM') and x.allit then 'E3' end, 'sens', false))))
     else jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'SIDE', 'o', 0, 'j', jsonb_build_object('U', x.u, 'info', x.info), 'rg', to_jsonb(w.p), 'rc', to_jsonb(w.p), 'rf', to_jsonb(w.p)))) end, 'f', case when x.c1 or x.c2 then '[]'::jsonb else jsonb_build_array(jsonb_build_object('k', 'F:RES', 'o', 2000000000, 'j', jsonb_build_object('r', to_jsonb(w.p), 'regra', 'R2'))) end)
  from (select y.*,
          y.ul and y.t is not null and e.cls[y.t] is distinct from 'FORTE' and not exists (select 1 from unnest(y.lits0) l where e.trig[l]) and e.trig[y.t] as c1,
          y.u ->> 't' = 'LISTA' and y.t is not null and e.cls[y.t] is distinct from 'FORTE' as c2
        from (select z.*, z.u ->> 't' in ('LISTA', 'LISTALIT') as ul,
                case when z.u ->> 't' = 'LISTALIT' then array[(z.u ->> 'i')::int]
                     when z.u ->> 't' = 'LISTA' then (select coalesce(array_agg(l.v::int order by s.n, l.n), '{}'::int[]) from jsonb_array_elements(z.els) with ordinality s(u, n)
                        cross join lateral jsonb_array_elements_text(s.u -> 'l') with ordinality l(v, n) where s.u ->> 't' = 'LIT') end as lits0,
                coalesce((select bool_and(s.u ->> 't' = 'LIT' and jsonb_array_length(s.u -> 'l') = 1 and e.cls[(s.u -> 'l' ->> 0)::int] in ('FORTE', 'AMBIGUO', 'FRACO'))
                          from jsonb_array_elements(z.els) s(u)), true) as allit
              from (select q.*, case when q.u ->> 't' = 'LISTA' then (select coalesce(jsonb_agg((select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((_np.v ->> 0)::int) + _pz.k, ((_np.v ->> 1)::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((_np.v ->> 1)::int) - ((_np.v ->> 0)::int), 0) / 2 + 1) t where not coalesce((((_np.v ->> 1)::int) - t) - (((_np.v ->> 0)::int) + t) >= 2 and e.tok[((_np.v ->> 0)::int) + t] = '(' and e.mt[((_np.v ->> 0)::int) + t] = (((_np.v ->> 1)::int) - t) - 1 and not e.issq[((_np.v ->> 0)::int) + t] and not e.hascm[((_np.v ->> 0)::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((_np.v ->> 0)::int)::int, ((_np.v ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) order by _np.n), '[]'::jsonb) from jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, ((q.u ->> 'x')::int)) as x, _ss.g as y from (select g from generate_series(((q.u ->> 'x')::int), ((q.u ->> 'y')::int) - 1) g where (e.gk[g] < ((q.u ->> 'x')::int) or e.mt[e.gk[g]] >= ((q.u ->> 'y')::int)) and (e.tok[g] = ',') union all select ((q.u ->> 'y')::int) offset 0) _ss offset 0) _sz)) with ordinality _np(v, n)) end as els
                    from (select (w.j ->> 't')::int as t, (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[(w.a) + _pz.k, (w.b) - _pz.k] from (select min(t) as k from generate_series(0, greatest((w.b) - (w.a), 0) / 2 + 1) t where not coalesce(((w.b) - t) - ((w.a) + t) >= 2 and e.tok[(w.a) + t] = '(' and e.mt[(w.a) + t] = ((w.b) - t) - 1 and not e.issq[(w.a) + t] and not e.hascm[(w.a) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select (w.a)::int, (w.b)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu) as u,
                                 case when w.j ->> 't' is not null then jsonb_build_array(e.trig[(w.j ->> 't')::int], coalesce(e.pap[(w.j ->> 't')::int], 'DESCONHECIDO')) end as info offset 0) q offset 0) z offset 0) y offset 0) x) when 'WALK' then (select jsonb_build_object('c', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select v.i, 0, case v.ev
              when 'SQ' then jsonb_strip_nulls(jsonb_build_object('k', 'STMTS', 'o', 2 * v.i, 'a', v.i + 1, 'b', e.mt[v.i]))
              when 'CALL' then jsonb_strip_nulls(jsonb_build_object('k', 'CALL', 'o', 2 * v.i, 'a', v.i, 'b', e.mt[v.i], 'j', jsonb_build_object('q', e.fq[v.i], 'n', e.fn[v.i]), 'rc', w.rc, 'rf', w.rf))
              when 'ROW' then jsonb_strip_nulls(jsonb_build_object('k', 'ROWU', 'o', 2 * v.i, 'j', jsonb_build_object('el', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (v.i + 1)) as x, _ss.g as y from (select g from generate_series((v.i + 1), (e.mt[v.i]) - 1) g where (e.gk[g] < (v.i + 1) or e.mt[e.gk[g]] >= (e.mt[v.i])) and (e.tok[g] = ',') union all select (e.mt[v.i]) offset 0) _ss offset 0) _sz), 'regra', 'R3')))
              when 'ARR' then jsonb_strip_nulls(jsonb_build_object('k', 'LISTA', 'o', 2 * v.i, 'j', jsonb_build_object('L', jsonb_build_object('t', 'ANYLISTA', 'u', jsonb_build_object('t', 'LISTA', 'x', v.i + 2, 'y', e.mt[v.i + 1])), 'ev', case when v.prev in ('?', '?|', '?&', '-', '#-', '#>', '#>>') then 'E1' end, 'sens', false), 'rg', w.rc, 'rc', w.rc, 'rf', w.rf))
              when 'LCAST' then jsonb_strip_nulls(jsonb_build_object('k', 'LISTA', 'o', 2 * v.i, 'j', jsonb_build_object('L', jsonb_build_object('t', 'ANYLISTA', 'u', jsonb_build_object('t', 'LISTALIT', 'i', v.i)), 'ev', case when v.prev in ('?', '?|', '?&', '-', '#-', '#>', '#>>') then 'E1' end, 'sens', false), 'rg', w.rc, 'rc', w.rc, 'rf', w.rf))
              when 'CASE' then jsonb_strip_nulls(jsonb_build_object('k', 'CASE', 'o', 2 * v.i, 'a', v.i, 'b', (select coalesce(min(_ez.g) filter (where e.kwv[_ez.g] = 'end' and _ez.d = 0), (sp.b) - 1) from (select g, sum(case when e.kwv[g] = 'case' then 1 when e.kwv[g] = 'end' then -1 else 0 end) over (order by g) as d from generate_series((v.i), (sp.b) - 1) g where (e.gk[g] < (v.i) or e.mt[e.gk[g]] >= (sp.b)) offset 0) _ez), 'rc', w.rc, 'rf', w.rf)) end
            from (select s.i,
     case when e.tok[s.i] = '(' and e.mt[s.i] < sp.b then
            case when e.issq[s.i] then 'SQ' when e.fn[s.i] is not null then 'CALL'
                 when (s.i > sp.a and e.kwv[s.i - 1] = 'row') or e.hascm[s.i] then 'ROW' else 'PAR' end
          when e.kwv[s.i] = 'array' and s.i + 1 < sp.b and e.tok[s.i + 1] = '[' and e.mt[s.i + 1] is not null then 'ARR'
          when e.kwv[s.i] = 'case' then 'CASE'
          when e.lit[s.i] and s.i + 1 < sp.b and e.tok[s.i + 1] = '::' and coalesce((select '[' = any(e.tok[s.i + 2:q.ee - 1]) from
            (select coalesce(min(h), sp.b) as ee from generate_series(s.i + 2, sp.b - 1) h where not (e.isid[h] or e.tok[h] in ('[', ']'))) q), false) then 'LCAST'
          when e.lit[s.i] then 'LIT' end as ev,
     (case when e.pnp[s.i] >= (sp.a) and e.tipo[e.pnp[s.i]] = 'operador' then e.tok[e.pnp[s.i]] end) as prev
   from unnest(st.r) s(i) offset 0) v where v.ev in ('SQ', 'CALL', 'ROW', 'ARR', 'LCAST', 'CASE')
            union all
            select v.i, 0, jsonb_strip_nulls(jsonb_build_object('k', 'WALK', 'o', 2 * v.i, 'a', v.i + 1, 'b', e.mt[v.i], 'rc', w.rc, 'rf', w.rf, 'bnd', w.bnd))
            from (select s.i,
     case when e.tok[s.i] = '(' and e.mt[s.i] < sp.b then
            case when e.issq[s.i] then 'SQ' when e.fn[s.i] is not null then 'CALL'
                 when (s.i > sp.a and e.kwv[s.i - 1] = 'row') or e.hascm[s.i] then 'ROW' else 'PAR' end
          when e.kwv[s.i] = 'array' and s.i + 1 < sp.b and e.tok[s.i + 1] = '[' and e.mt[s.i + 1] is not null then 'ARR'
          when e.kwv[s.i] = 'case' then 'CASE'
          when e.lit[s.i] and s.i + 1 < sp.b and e.tok[s.i + 1] = '::' and coalesce((select '[' = any(e.tok[s.i + 2:q.ee - 1]) from
            (select coalesce(min(h), sp.b) as ee from generate_series(s.i + 2, sp.b - 1) h where not (e.isid[h] or e.tok[h] in ('[', ']'))) q), false) then 'LCAST'
          when e.lit[s.i] then 'LIT' end as ev,
     (case when e.pnp[s.i] >= (sp.a) and e.tipo[e.pnp[s.i]] = 'operador' then e.tok[e.pnp[s.i]] end) as prev
   from unnest(st.r) s(i) offset 0) v cross join lateral (select (with recursive _cc(a, b, o, d) as (
    select (v.i + 1)::int, (e.mt[v.i])::int, array[]::int[], false
    union all
    select _cn.a, _cn.b, _cc.o || _cn.o, _cn.d from _cc cross join lateral (
      select _cr.* from (select _cq.p[1] as a2, _cq.p[2] as b2 from (select (select array[(_cc.a) + _pz.k, (_cc.b) - _pz.k] from (select min(t) as k from generate_series(0, greatest((_cc.b) - (_cc.a), 0) / 2 + 1) t where not coalesce(((_cc.b) - t) - ((_cc.a) + t) >= 2 and e.tok[(_cc.a) + t] = '(' and e.mt[(_cc.a) + t] = ((_cc.b) - t) - 1 and not e.issq[(_cc.a) + t] and not e.hascm[(_cc.a) + t], false) offset 0) _pz) as p offset 0) _cq offset 0) _cs
      cross join lateral (select (select coalesce(array_remove(array_agg((select min(h) from generate_series((_cs.a2), (_cs.b2) - 1) h where (e.gk[h] < (_cs.a2) or e.mt[e.gk[h]] >= (_cs.b2)) and h > g and e.kwv[h] = 'and')), null), '{}'::int[]) from generate_series((_cs.a2), (_cs.b2) - 1) g where (e.gk[g] < (_cs.a2) or e.mt[e.gk[g]] >= (_cs.b2)) and e.kwv[g] = 'between') as v offset 0) _cbt
      cross join lateral (select (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_cs.a2)) as x, _ss.g as y from (select g from generate_series((_cs.a2), (_cs.b2) - 1) g where (e.gk[g] < (_cs.a2) or e.mt[e.gk[g]] >= (_cs.b2)) and (e.kwv[g] in ('and', 'or') and not (g = any(_cbt.v))) union all select (_cs.b2) offset 0) _ss offset 0) _sz) as ps offset 0) _cpt
      cross join lateral (
        select (_cx.v ->> 0)::int as a, (_cx.v ->> 1)::int as b, _cx.n::int as o, false as d
        from jsonb_array_elements(_cpt.ps) with ordinality _cx(v, n) where jsonb_array_length(_cpt.ps) > 1
        union all
        select _cz.ra, _cz.rb, 0, _cz.rd from (
          select case when _cy.cnd and _cy.cnd2 and (_cy.x, _cy.y) <> (_cc.a, _cc.b) then _cy.x when _cy.cnd and _cy.cnd2 then _cy.x2 else _cy.x end as ra,
                 case when _cy.cnd and _cy.cnd2 and (_cy.x, _cy.y) <> (_cc.a, _cc.b) then _cy.y when _cy.cnd and _cy.cnd2 then _cy.y2 else _cy.y end as rb,
                 not (_cy.cnd and _cy.cnd2 and (_cy.x, _cy.y) <> (_cc.a, _cc.b)) as rd
          from (select _cv.x, _cv.y, _cv.cnd, _csp2.p[1] as x2, _csp2.p[2] as y2,
                       ((_csp2.p[1], _csp2.p[2]) <> (_cv.x, _cv.y) or (_cv.x, _cv.y) <> (_cs.a2, _cs.b2)) as cnd2
                from (select _cw0.x, _cs.b2 as y,
                             (((_cw0.x, _cs.b2) <> (_cc.a, _cc.b) and (_cw0.x, _cs.b2) <> (_cs.a2, _cs.b2)) or coalesce((_cs.b2) - (_cw0.x) >= 2 and e.tok[_cw0.x] = '(' and e.mt[_cw0.x] = (_cs.b2) - 1 and not e.issq[_cw0.x] and not e.hascm[_cw0.x], false)) as cnd
                      from (select (select min(h) from generate_series(_cs.a2, _cs.b2) h where h = _cs.b2 or e.kwv[h] is distinct from 'not') as x offset 0) _cw0 offset 0) _cv
                cross join lateral (select (select array[(_cv.x) + _pz.k, (_cv.y) - _pz.k] from (select min(t) as k from generate_series(0, greatest((_cv.y) - (_cv.x), 0) / 2 + 1) t where not coalesce(((_cv.y) - t) - ((_cv.x) + t) >= 2 and e.tok[(_cv.x) + t] = '(' and e.mt[(_cv.x) + t] = ((_cv.y) - t) - 1 and not e.issq[(_cv.x) + t] and not e.hascm[(_cv.x) + t], false) offset 0) _pz) as p offset 0) _csp2 offset 0) _cy) _cz
        where jsonb_array_length(_cpt.ps) = 1
      ) _cr
    ) _cn where not _cc.d)
  select coalesce(jsonb_agg(jsonb_build_array(_cc.a, _cc.b) order by _cc.o), '[]'::jsonb) from _cc where _cc.d) as sub offset 0) c
            where v.ev = 'PAR' and not (jsonb_array_length(c.sub) > 1 or (select jsonb_build_object('op', _mc.i, 'la', (v.i + 1),
            'lb', case when e.low[_mc.i] in ('like', 'ilike', 'in') and _mc.i > (v.i + 1) and e.kwv[_mc.i - 1] = 'not' then _mc.i - 1 else _mc.i end,
            'ra', _mc.i + 1, 'rb', (e.mt[v.i]))
   from (select min(g) as i from generate_series((v.i + 1), (e.mt[v.i]) - 1) g where (e.gk[g] < (v.i + 1) or e.mt[e.gk[g]] >= (e.mt[v.i]))
         and ((e.tipo[g] = 'operador' and e.low[g] in ('=', '<>', '!=', '<', '>', '<=', '>=', '~~', '!~~', '~~*', '!~~*', '~', '~*', '!~', '!~*', '@>', '<@', '&&', 'like', 'ilike', 'in', 'is', 'similar')) or (e.tipo[g] = 'identificador' and e.low[g] in ('like', 'ilike', 'in', 'similar'))) offset 0) _mc
   where _mc.i is not null) is not null)
            union all
            select v.i, (sb.v ->> 0)::int, case when sb.c is null then jsonb_strip_nulls(jsonb_build_object('k', 'WALK', 'o', 2 * (sb.v ->> 0)::int, 'a', (sb.v ->> 0)::int, 'b', (sb.v ->> 1)::int, 'rc', w.rc, 'rf', w.rf))
                 else jsonb_strip_nulls(jsonb_build_object('k', 'ATOMC', 'o', 2 * (sb.v ->> 0)::int, 'j', jsonb_build_object('L', (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((sb.c ->> 'la')::int) + _pz.k, ((sb.c ->> 'lb')::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((sb.c ->> 'lb')::int) - ((sb.c ->> 'la')::int), 0) / 2 + 1) t where not coalesce((((sb.c ->> 'lb')::int) - t) - (((sb.c ->> 'la')::int) + t) >= 2 and e.tok[((sb.c ->> 'la')::int) + t] = '(' and e.mt[((sb.c ->> 'la')::int) + t] = (((sb.c ->> 'lb')::int) - t) - 1 and not e.issq[((sb.c ->> 'la')::int) + t] and not e.hascm[((sb.c ->> 'la')::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((sb.c ->> 'la')::int)::int, ((sb.c ->> 'lb')::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu), 'R', (select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and ((_uu.a1 + 2) < (_uu.b1) and e.nty[(_uu.b1) - 1] = coalesce(e.nty[(_uu.a1 + 2) - 1], 0))
     then jsonb_build_object('t', 'LISTALIT', 'i', _uu.a1)
   when _uu.a >= _uu.b then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
   when _uu.b - _uu.a = 1 and e.lit[_uu.a] then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a))
   when _uu.b - _uu.a = 2 and e.isid[_uu.a] and e.lit[_uu.a + 1] and e.kwv[_uu.a] in ('date', 'timestamp', 'interval', 'time', 'uuid', 'json', 'jsonb', 'text')
     then jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(_uu.a + 1))
   when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)
     then jsonb_build_object('t', 'LIT', 'l', (select coalesce(jsonb_agg(g order by g), '[]'::jsonb) from generate_series(_uu.a, _uu.b - 1) g where e.lit[g]))
   when (_uu.b - _uu.a) % 2 = 1 and not exists (select 1 from generate_series(_uu.a, _uu.b - 1) g
                                             where not coalesce(case when (g - _uu.a) % 2 = 0 then e.isid[g] else e.tok[g] = '.' end, false))
     then case when _uu.b - _uu.a = 1 and e.kwv[_uu.a] in ('null', 'true', 'false') then jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b)
               else jsonb_build_object('t', 'COL', 'i', _uu.b - 1) end
   when _uu.b - _uu.a >= 3 and e.tok[_uu.b - 2] in ('->', '->>', '#>', '#>>') and e.lit[_uu.b - 1] then jsonb_build_object('t', 'JSON', 'i', _uu.b - 1)
   when e.tok[_uu.a] = '(' and e.mt[_uu.a] = _uu.b - 1 and not e.issq[_uu.a]
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 1)) as x, _ss.g as y from (select g from generate_series((_uu.a + 1), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 1) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_uu.a + 2)) as x, _ss.g as y from (select g from generate_series((_uu.a + 2), (_uu.b - 1) - 1) g where (e.gk[g] < (_uu.a + 2) or e.mt[e.gk[g]] >= (_uu.b - 1)) and (e.tok[g] = ',') union all select (_uu.b - 1) offset 0) _ss offset 0) _sz))
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select (select array[((sb.c ->> 'ra')::int) + _pz.k, ((sb.c ->> 'rb')::int) - _pz.k] from (select min(t) as k from generate_series(0, greatest(((sb.c ->> 'rb')::int) - ((sb.c ->> 'ra')::int), 0) / 2 + 1) t where not coalesce((((sb.c ->> 'rb')::int) - t) - (((sb.c ->> 'ra')::int) + t) >= 2 and e.tok[((sb.c ->> 'ra')::int) + t] = '(' and e.mt[((sb.c ->> 'ra')::int) + t] = (((sb.c ->> 'rb')::int) - t) - 1 and not e.issq[((sb.c ->> 'ra')::int) + t] and not e.hascm[((sb.c ->> 'ra')::int) + t], false) offset 0) _pz) as p1, (with recursive _tsp(a, b, d) as (select ((sb.c ->> 'ra')::int)::int, ((sb.c ->> 'rb')::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p2 offset 0) _uq offset 0) _uu), 'op', (sb.c ->> 'op')::int), 'rg', w.rc, 'rc', w.rc, 'rf', w.rf)) end
            from (select s.i,
     case when e.tok[s.i] = '(' and e.mt[s.i] < sp.b then
            case when e.issq[s.i] then 'SQ' when e.fn[s.i] is not null then 'CALL'
                 when (s.i > sp.a and e.kwv[s.i - 1] = 'row') or e.hascm[s.i] then 'ROW' else 'PAR' end
          when e.kwv[s.i] = 'array' and s.i + 1 < sp.b and e.tok[s.i + 1] = '[' and e.mt[s.i + 1] is not null then 'ARR'
          when e.kwv[s.i] = 'case' then 'CASE'
          when e.lit[s.i] and s.i + 1 < sp.b and e.tok[s.i + 1] = '::' and coalesce((select '[' = any(e.tok[s.i + 2:q.ee - 1]) from
            (select coalesce(min(h), sp.b) as ee from generate_series(s.i + 2, sp.b - 1) h where not (e.isid[h] or e.tok[h] in ('[', ']'))) q), false) then 'LCAST'
          when e.lit[s.i] then 'LIT' end as ev,
     (case when e.pnp[s.i] >= (sp.a) and e.tipo[e.pnp[s.i]] = 'operador' then e.tok[e.pnp[s.i]] end) as prev
   from unnest(st.r) s(i) offset 0) v cross join lateral (select (with recursive _cc(a, b, o, d) as (
    select (v.i + 1)::int, (e.mt[v.i])::int, array[]::int[], false
    union all
    select _cn.a, _cn.b, _cc.o || _cn.o, _cn.d from _cc cross join lateral (
      select _cr.* from (select _cq.p[1] as a2, _cq.p[2] as b2 from (select (select array[(_cc.a) + _pz.k, (_cc.b) - _pz.k] from (select min(t) as k from generate_series(0, greatest((_cc.b) - (_cc.a), 0) / 2 + 1) t where not coalesce(((_cc.b) - t) - ((_cc.a) + t) >= 2 and e.tok[(_cc.a) + t] = '(' and e.mt[(_cc.a) + t] = ((_cc.b) - t) - 1 and not e.issq[(_cc.a) + t] and not e.hascm[(_cc.a) + t], false) offset 0) _pz) as p offset 0) _cq offset 0) _cs
      cross join lateral (select (select coalesce(array_remove(array_agg((select min(h) from generate_series((_cs.a2), (_cs.b2) - 1) h where (e.gk[h] < (_cs.a2) or e.mt[e.gk[h]] >= (_cs.b2)) and h > g and e.kwv[h] = 'and')), null), '{}'::int[]) from generate_series((_cs.a2), (_cs.b2) - 1) g where (e.gk[g] < (_cs.a2) or e.mt[e.gk[g]] >= (_cs.b2)) and e.kwv[g] = 'between') as v offset 0) _cbt
      cross join lateral (select (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_cs.a2)) as x, _ss.g as y from (select g from generate_series((_cs.a2), (_cs.b2) - 1) g where (e.gk[g] < (_cs.a2) or e.mt[e.gk[g]] >= (_cs.b2)) and (e.kwv[g] in ('and', 'or') and not (g = any(_cbt.v))) union all select (_cs.b2) offset 0) _ss offset 0) _sz) as ps offset 0) _cpt
      cross join lateral (
        select (_cx.v ->> 0)::int as a, (_cx.v ->> 1)::int as b, _cx.n::int as o, false as d
        from jsonb_array_elements(_cpt.ps) with ordinality _cx(v, n) where jsonb_array_length(_cpt.ps) > 1
        union all
        select _cz.ra, _cz.rb, 0, _cz.rd from (
          select case when _cy.cnd and _cy.cnd2 and (_cy.x, _cy.y) <> (_cc.a, _cc.b) then _cy.x when _cy.cnd and _cy.cnd2 then _cy.x2 else _cy.x end as ra,
                 case when _cy.cnd and _cy.cnd2 and (_cy.x, _cy.y) <> (_cc.a, _cc.b) then _cy.y when _cy.cnd and _cy.cnd2 then _cy.y2 else _cy.y end as rb,
                 not (_cy.cnd and _cy.cnd2 and (_cy.x, _cy.y) <> (_cc.a, _cc.b)) as rd
          from (select _cv.x, _cv.y, _cv.cnd, _csp2.p[1] as x2, _csp2.p[2] as y2,
                       ((_csp2.p[1], _csp2.p[2]) <> (_cv.x, _cv.y) or (_cv.x, _cv.y) <> (_cs.a2, _cs.b2)) as cnd2
                from (select _cw0.x, _cs.b2 as y,
                             (((_cw0.x, _cs.b2) <> (_cc.a, _cc.b) and (_cw0.x, _cs.b2) <> (_cs.a2, _cs.b2)) or coalesce((_cs.b2) - (_cw0.x) >= 2 and e.tok[_cw0.x] = '(' and e.mt[_cw0.x] = (_cs.b2) - 1 and not e.issq[_cw0.x] and not e.hascm[_cw0.x], false)) as cnd
                      from (select (select min(h) from generate_series(_cs.a2, _cs.b2) h where h = _cs.b2 or e.kwv[h] is distinct from 'not') as x offset 0) _cw0 offset 0) _cv
                cross join lateral (select (select array[(_cv.x) + _pz.k, (_cv.y) - _pz.k] from (select min(t) as k from generate_series(0, greatest((_cv.y) - (_cv.x), 0) / 2 + 1) t where not coalesce(((_cv.y) - t) - ((_cv.x) + t) >= 2 and e.tok[(_cv.x) + t] = '(' and e.mt[(_cv.x) + t] = ((_cv.y) - t) - 1 and not e.issq[(_cv.x) + t] and not e.hascm[(_cv.x) + t], false) offset 0) _pz) as p offset 0) _csp2 offset 0) _cy) _cz
        where jsonb_array_length(_cpt.ps) = 1
      ) _cr
    ) _cn where not _cc.d)
  select coalesce(jsonb_agg(jsonb_build_array(_cc.a, _cc.b) order by _cc.o), '[]'::jsonb) from _cc where _cc.d) as sub offset 0) c
            cross join lateral (select x.v, (select jsonb_build_object('op', _mc.i, 'la', ((x.v ->> 0)::int),
            'lb', case when e.low[_mc.i] in ('like', 'ilike', 'in') and _mc.i > ((x.v ->> 0)::int) and e.kwv[_mc.i - 1] = 'not' then _mc.i - 1 else _mc.i end,
            'ra', _mc.i + 1, 'rb', ((x.v ->> 1)::int))
   from (select min(g) as i from generate_series(((x.v ->> 0)::int), ((x.v ->> 1)::int) - 1) g where (e.gk[g] < ((x.v ->> 0)::int) or e.mt[e.gk[g]] >= ((x.v ->> 1)::int))
         and ((e.tipo[g] = 'operador' and e.low[g] in ('=', '<>', '!=', '<', '>', '<=', '>=', '~~', '!~~', '~~*', '!~~*', '~', '~*', '!~', '!~*', '@>', '<@', '&&', 'like', 'ilike', 'in', 'is', 'similar')) or (e.tipo[g] = 'identificador' and e.low[g] in ('like', 'ilike', 'in', 'similar'))) offset 0) _mc
   where _mc.i is not null) as c from jsonb_array_elements(c.sub) x(v) offset 0) sb
            where v.ev = 'PAR' and (jsonb_array_length(c.sub) > 1 or (select jsonb_build_object('op', _mc.i, 'la', (v.i + 1),
            'lb', case when e.low[_mc.i] in ('like', 'ilike', 'in') and _mc.i > (v.i + 1) and e.kwv[_mc.i - 1] = 'not' then _mc.i - 1 else _mc.i end,
            'ra', _mc.i + 1, 'rb', (e.mt[v.i]))
   from (select min(g) as i from generate_series((v.i + 1), (e.mt[v.i]) - 1) g where (e.gk[g] < (v.i + 1) or e.mt[e.gk[g]] >= (e.mt[v.i]))
         and ((e.tipo[g] = 'operador' and e.low[g] in ('=', '<>', '!=', '<', '>', '<=', '>=', '~~', '!~~', '~~*', '!~~*', '~', '~*', '!~', '!~*', '@>', '<@', '&&', 'like', 'ilike', 'in', 'is', 'similar')) or (e.tipo[g] = 'identificador' and e.low[g] in ('like', 'ilike', 'in', 'similar'))) offset 0) _mc
   where _mc.i is not null) is not null) offset 0) q(s1, s2, v)), 'f', (select coalesce(jsonb_agg(q.v order by q.s1, q.s2), '[]'::jsonb) from (select v.i, 0, case when v.prev in ('?', '?|', '?&', '-', '#-', '#>', '#>>') then jsonb_build_object('k', 'F:PUT', 'o', 2 * v.i, 'j', jsonb_build_object('i', v.i, 'dec', 'PRESERVAR', 'regra', 'R6', 'ev', '(d)'))
                                else jsonb_build_object('k', 'F:PUT', 'o', 2 * v.i, 'j', jsonb_build_object('i', v.i, 'dec', 'PRESERVAR', 'regra', 'R1', 'ev', '(b)')) end
            from (select s.i,
     case when e.tok[s.i] = '(' and e.mt[s.i] < sp.b then
            case when e.issq[s.i] then 'SQ' when e.fn[s.i] is not null then 'CALL'
                 when (s.i > sp.a and e.kwv[s.i - 1] = 'row') or e.hascm[s.i] then 'ROW' else 'PAR' end
          when e.kwv[s.i] = 'array' and s.i + 1 < sp.b and e.tok[s.i + 1] = '[' and e.mt[s.i + 1] is not null then 'ARR'
          when e.kwv[s.i] = 'case' then 'CASE'
          when e.lit[s.i] and s.i + 1 < sp.b and e.tok[s.i + 1] = '::' and coalesce((select '[' = any(e.tok[s.i + 2:q.ee - 1]) from
            (select coalesce(min(h), sp.b) as ee from generate_series(s.i + 2, sp.b - 1) h where not (e.isid[h] or e.tok[h] in ('[', ']'))) q), false) then 'LCAST'
          when e.lit[s.i] then 'LIT' end as ev,
     (case when e.pnp[s.i] >= (sp.a) and e.tipo[e.pnp[s.i]] = 'operador' then e.tok[e.pnp[s.i]] end) as prev
   from unnest(st.r) s(i) offset 0) v where v.ev = 'LIT' and v.prev in ('?', '?|', '?&', '-', '#-', '#>', '#>>', '->', '->>')
            union all
            select v.i, 1, case when w.bnd is not null then jsonb_build_object('k', 'F:GU', 'o', 2 * v.i, 'j', jsonb_build_object('r', w.rc, 'u', jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(v.i)), 'info', w.bnd))
                                else jsonb_build_object('k', 'F:FL', 'o', 2 * v.i, 'j', jsonb_build_object('r', w.rf, 'i', v.i)) end
            from (select s.i,
     case when e.tok[s.i] = '(' and e.mt[s.i] < sp.b then
            case when e.issq[s.i] then 'SQ' when e.fn[s.i] is not null then 'CALL'
                 when (s.i > sp.a and e.kwv[s.i - 1] = 'row') or e.hascm[s.i] then 'ROW' else 'PAR' end
          when e.kwv[s.i] = 'array' and s.i + 1 < sp.b and e.tok[s.i + 1] = '[' and e.mt[s.i + 1] is not null then 'ARR'
          when e.kwv[s.i] = 'case' then 'CASE'
          when e.lit[s.i] and s.i + 1 < sp.b and e.tok[s.i + 1] = '::' and coalesce((select '[' = any(e.tok[s.i + 2:q.ee - 1]) from
            (select coalesce(min(h), sp.b) as ee from generate_series(s.i + 2, sp.b - 1) h where not (e.isid[h] or e.tok[h] in ('[', ']'))) q), false) then 'LCAST'
          when e.lit[s.i] then 'LIT' end as ev,
     (case when e.pnp[s.i] >= (sp.a) and e.tipo[e.pnp[s.i]] = 'operador' then e.tok[e.pnp[s.i]] end) as prev
   from unnest(st.r) s(i) offset 0) v where v.ev = 'LIT' and (v.prev is null or v.prev not in ('?', '?|', '?&', '-', '#-', '#>', '#>>', '->', '->>'))
            union all
            select v.i, 2, jsonb_build_object('k', 'F:TR', 'o', 2 * v.i, 'j', jsonb_build_object('r', w.rf, 'u', jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(v.i)), 'info', w.bnd))
            from (select s.i,
     case when e.tok[s.i] = '(' and e.mt[s.i] < sp.b then
            case when e.issq[s.i] then 'SQ' when e.fn[s.i] is not null then 'CALL'
                 when (s.i > sp.a and e.kwv[s.i - 1] = 'row') or e.hascm[s.i] then 'ROW' else 'PAR' end
          when e.kwv[s.i] = 'array' and s.i + 1 < sp.b and e.tok[s.i + 1] = '[' and e.mt[s.i + 1] is not null then 'ARR'
          when e.kwv[s.i] = 'case' then 'CASE'
          when e.lit[s.i] and s.i + 1 < sp.b and e.tok[s.i + 1] = '::' and coalesce((select '[' = any(e.tok[s.i + 2:q.ee - 1]) from
            (select coalesce(min(h), sp.b) as ee from generate_series(s.i + 2, sp.b - 1) h where not (e.isid[h] or e.tok[h] in ('[', ']'))) q), false) then 'LCAST'
          when e.lit[s.i] then 'LIT' end as ev,
     (case when e.pnp[s.i] >= (sp.a) and e.tipo[e.pnp[s.i]] = 'operador' then e.tok[e.pnp[s.i]] end) as prev
   from unnest(st.r) s(i) offset 0) v where v.ev = 'LIT' and (v.prev is null or v.prev not in ('?', '?|', '?&', '-', '#-', '#>', '#>>', '->', '->>')) and e.trig[v.i] offset 0) q(s1, s2, v)))
  from (select q.p[1] as a, q.p[2] as b from (select (select array[(w.a) + _pz.k, (w.b) - _pz.k] from (select min(t) as k from generate_series(0, greatest((w.b) - (w.a), 0) / 2 + 1) t where not coalesce(((w.b) - t) - ((w.a) + t) >= 2 and e.tok[(w.a) + t] = '(' and e.mt[(w.a) + t] = ((w.b) - t) - 1 and not e.issq[(w.a) + t] and not e.hascm[(w.a) + t], false) offset 0) _pz) as p offset 0) q offset 0) sp
  cross join lateral (select (with recursive st(i) as (select sp.a union all
      select case
        when e.tok[st.i] = '(' and e.mt[st.i] < sp.b then e.mt[st.i] + 1
        when e.kwv[st.i] = 'array' and st.i + 1 < sp.b and e.tok[st.i + 1] = '[' and e.mt[st.i + 1] is not null then e.mt[st.i + 1] + 1
        when e.kwv[st.i] = 'case' then (select coalesce(min(_ez.g) filter (where e.kwv[_ez.g] = 'end' and _ez.d = 0), (sp.b) - 1) from (select g, sum(case when e.kwv[g] = 'case' then 1 when e.kwv[g] = 'end' then -1 else 0 end) over (order by g) as d from generate_series((st.i), (sp.b) - 1) g where (e.gk[g] < (st.i) or e.mt[e.gk[g]] >= (sp.b)) offset 0) _ez) + 1
        when e.lit[st.i] and st.i + 1 < sp.b and e.tok[st.i + 1] = '::' and lc.ee is not null then lc.ee
        else st.i + 1 end
      from st cross join lateral (select case when e.lit[st.i] and st.i + 1 < sp.b and e.tok[st.i + 1] = '::' then
          (select case when '[' = any(e.tok[st.i + 2:q.ee - 1]) then q.ee end from
            (select coalesce(min(h), sp.b) as ee from generate_series(st.i + 2, sp.b - 1) h where not (e.isid[h] or e.tok[h] in ('[', ']'))) q) end as ee offset 0) lc
      where st.i < sp.b) select coalesce(array_agg(st.i), '{}'::int[]) from st where st.i < sp.b) as r offset 0) st) end as r offset 0) r
    cross join lateral (select false as f, c.v, c.n from jsonb_array_elements(r.r -> 'c') with ordinality c(v, n)
                        union all
                        select true, c.v, c.n from jsonb_array_elements(r.r -> 'f') with ordinality c(v, n) offset 0) x
    where w.k not like 'F:%' and cardinality(w.p) < 400
  ),
  f as materialized (select w.p as fp, cardinality(w.tp) as ctp, w.tp, w.sq, substr(w.k, 3) as k, w.j from w where w.k like 'F:%'),
  -- [R] resolução por escopo (resolve_group)
  gu as (select f.j -> 'r' as rid, f.j -> 'u' as u, f.j -> 'info' as info,
                row_number() over (partition by f.j -> 'r' order by f.fp, f.ctp, f.tp, f.sq) as rn
         from f where f.k = 'GU' and f.j -> 'r' is not null),
  fl as (select f.j -> 'r' as rid, (f.j ->> 'i')::int as i,
                row_number() over (partition by f.j -> 'r' order by f.fp, f.ctp, f.tp, f.sq) as rn
         from f where f.k = 'FL' and f.j -> 'r' is not null),
  tr as (select f.j -> 'r' as rid, f.j -> 'u' as u, f.j -> 'info' ->> 1 as pa,
                row_number() over (partition by f.j -> 'r' order by f.fp, f.ctp, f.tp, f.sq) as rn
         from f where f.k = 'TR' and f.j -> 'r' is not null),
  rs as (select r.j -> 'r' as rid, r.j ->> 'regra' as regra, r.fp, t.ancora
         from f r join (select t.rid, coalesce(bool_or(t.pa in ('CHAVE', 'CLASSIFICADOR')), false) as ancora from tr t group by t.rid offset 0) t on t.rid = r.j -> 'r'
         where r.k = 'RES'),
  ul as (select g.rid, g.u -> 'l' as ul, l.v::int as l from gu g cross join lateral jsonb_array_elements_text(g.u -> 'l') l(v) where g.u ->> 't' = 'LIT'
         union all
         select gr.rid, null, l from gu gr cross join lateral unnest((select coalesce(array_agg(g order by g), '{}'::int[]) from generate_series(((gr.u ->> 'x')::int), ((gr.u ->> 'y')::int) - 1) g where e.lit[g] and (e.sqo[g] < ((gr.u ->> 'x')::int) or e.mt[e.sqo[g]] >= ((gr.u ->> 'y')::int)))) l where gr.u ->> 't' = 'RANGE'
         union all
         select fl.rid, jsonb_build_array(fl.i), fl.i from fl),
  rt as (select r.rid, r.regra, r.fp, r.ancora, t.rn, t.u, t.pa,
                exists (select 1 from ul o where o.rid = t.rid and (o.ul is null or o.ul <> t.u -> 'l') and not e.nev[o.l]
                          and not (t.u -> 'l') @> to_jsonb(o.l)) as outros
         from rs r join tr t on t.rid = r.rid),
  -- máscara da âncora sobre RANGE (mask_closure)
  mc(fp, rn, a, b, st, i) as (
    select r.fp, g.rn, (g.u ->> 'x')::int, (g.u ->> 'y')::int, 'R'::text, null::int
    from rs r join gu g on g.rid = r.rid
    where r.ancora and g.u ->> 't' = 'RANGE' and coalesce(g.info ->> 1 not in ('CHAVE', 'CLASSIFICADOR'), true)
    union all
    select m.fp, m.rn, o.a, o.b, o.st, o.i
    from mc m
    cross join lateral (select (with recursive st(i) as (select m.a union all
      select case when e.tok[st.i] = '(' and e.mt[st.i] < m.b and (e.issq[st.i] or e.fn[st.i] in ('jsonb_build_object', 'json_build_object', 'set_config')) then e.mt[st.i] + 1 else st.i + 1 end
      from st where st.i < m.b) select coalesce(array_agg(st.i), '{}'::int[]) from st where st.i < m.b) as r offset 0) st
    cross join lateral (
      select null::int as a, null::int as b, 'M'::text as st, s.i from unnest(st.r) s(i) where e.lit[s.i]
      union all
      select (z.v ->> 0)::int, (z.v ->> 1)::int, case when ((e.fn[z.i] in ('jsonb_build_object', 'json_build_object') and (z.n - 1) % 2 = 0) or (e.fn[z.i] = 'set_config' and (z.v ->> 2 = 'setting_name' or (z.v ->> 2 is null and z.n = 1)))) then 'K' else 'R' end, null
      from (select s.i, ar.v, ar.n from unnest(st.r) s(i) cross join lateral jsonb_array_elements((select coalesce(jsonb_agg(jsonb_build_array(_av.x2 + case when e.kwv[_av.x2] = 'variadic' and _av.x2 < _av.y then 1 else 0 end, _av.y, _av.nm)
                order by _av.y), '[]'::jsonb)
  from (select _as.y, _as.nm, case when _as.nm is not null then _as.x + 2 else _as.x end as x2
        from (select (_ap.v ->> 0)::int as x, (_ap.v ->> 1)::int as y,
                     case when (_ap.v ->> 1)::int - (_ap.v ->> 0)::int >= 2 and e.isid[(_ap.v ->> 0)::int] and e.tok[(_ap.v ->> 0)::int + 1] in ('=>', ':=')
                          then e.low[(_ap.v ->> 0)::int] end as nm
              from jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (s.i + 1)) as x, _ss.g as y from (select g from generate_series((s.i + 1), (e.mt[s.i]) - 1) g where (e.gk[g] < (s.i + 1) or e.mt[e.gk[g]] >= (e.mt[s.i])) and (e.tok[g] = ',') union all select (e.mt[s.i]) offset 0) _ss offset 0) _sz)) _ap(v) offset 0) _as offset 0) _av
  where (s.i + 1) <> (e.mt[s.i]))) with ordinality ar(v, n)
            where e.tok[s.i] = '(' and e.mt[s.i] < m.b and not e.issq[s.i] and e.fn[s.i] in ('jsonb_build_object', 'json_build_object', 'set_config') offset 0) z
    ) o
    where m.st = 'R'
  ),
  mcl as (select m.fp, m.rn, m.i, 'M' as st from mc m where m.st = 'M'
          union all
          select m.fp, m.rn, l, 'K' from mc m cross join lateral unnest((select coalesce(array_agg(g order by g), '{}'::int[]) from generate_series((m.a), (m.b) - 1) g where e.lit[g] and (e.sqo[g] < (m.a) or e.mt[e.sqo[g]] >= (m.b)))) l where m.st = 'K'),
  pp as (
    select t.fp || array[2000000000::bigint, 1, t.rn, l.n] as fp, l.v::int as i,
           case when t.pa in ('CHAVE', 'CLASSIFICADOR') then 'PRESERVAR' else 'MASCARAR' end as dec,
           case when t.pa in ('CHAVE', 'CLASSIFICADOR') then t.regra else 'U' end as regra,
           case t.pa when 'CHAVE' then '(c)' when 'CLASSIFICADOR' then '(a)' else '-' end as ev
    from rt t cross join lateral jsonb_array_elements_text(t.u -> 'l') with ordinality l(v, n)
    where t.pa in ('CHAVE', 'CLASSIFICADOR') or (not t.ancora and not t.outros)
    union all
    select r.fp || array[2000000000::bigint, 2, g.rn, l.n], l.v::int,
           case when g.info ->> 1 in ('CHAVE', 'CLASSIFICADOR') then 'PRESERVAR' else 'MASCARAR' end, r.regra,
           case g.info ->> 1 when 'CHAVE' then '(c)' when 'CLASSIFICADOR' then '(a)' else '-' end
    from rs r join gu g on g.rid = r.rid cross join lateral jsonb_array_elements_text(g.u -> 'l') with ordinality l(v, n)
    where r.ancora and g.u ->> 't' = 'LIT'
    union all
    select m.fp || array[2000000000::bigint, 2, m.rn, m.i], m.i,
           case when m.st = 'K' then 'PRESERVAR' else 'MASCARAR' end, case when m.st = 'K' then 'R1' else r.regra end,
           case when m.st = 'K' then '(b)' else '-' end
    from mcl m join rs r on r.fp = m.fp
    union all
    select r.fp || array[2000000000::bigint, 3, f.rn, 0], f.i, 'MASCARAR', r.regra, '-'
    from rs r join fl f on f.rid = r.rid where r.ancora
  ),
  -- [D] decisão por literal: 1ª MASCARAR na ordem dos caminhos, senão 1ª PRESERVAR; literal vazio nunca é mascarado
  pu as (select (f.j ->> 'i')::int as i, f.j ->> 'dec' as dec, f.j ->> 'regra' as regra, f.j ->> 'ev' as ev, f.fp, f.ctp, f.tp, f.sq
         from f where f.k = 'PUT'
         union all
         select p.i, p.dec, p.regra, p.ev, p.fp, 0, array[]::bigint[], 0 from pp p),
  dl as (select distinct on (x.i) x.i, x.dec, x.regra, x.ev
         from (select p.i, p.fp, p.ctp, p.tp, p.sq,
                      case when p.dec = 'MASCARAR' and e.nev[p.i] then 'PRESERVAR' else p.dec end as dec,
                      case when p.dec = 'MASCARAR' and e.nev[p.i] then p.regra || ':vazio' else p.regra end as regra,
                      case when p.dec = 'MASCARAR' and e.nev[p.i] then 'vazio' else p.ev end as ev
               from pu p offset 0) x
         order by x.i, (x.dec = 'MASCARAR') desc, x.fp, x.ctp, x.tp, x.sq),
  dc as (select e.kk[g] as k, g as i,
                coalesce(d.dec, case when e.trig[g] and not e.nev[g] then 'MASCARAR' else 'PRESERVAR' end) as dec,
                coalesce(d.regra, case when e.trig[g] and e.nev[g] then 'U:vazio' when e.trig[g] then 'U' else 'f' end) as regra,
                coalesce(d.ev, case when e.trig[g] and e.nev[g] then 'vazio' when e.trig[g] then '-' else '(f)' end) as ev
         from generate_series(1, e.n) g left join dl d on d.i = g
         where e.lit[g] and e.ok),
  -- [G] primeiro G9 (estrutura, tarefas e resolução) e G6c
  g9 as (select x.m from (
           select f.j ->> 'm' as m, f.fp, f.ctp, f.tp, f.sq from f where f.k = 'G9'
           union all
           select 'associacao_indeterminavel', t.fp || array[2000000000::bigint, 1, t.rn], 0, array[]::bigint[], 0
           from rt t where t.pa is distinct from 'CHAVE' and t.pa is distinct from 'CLASSIFICADOR' and not t.ancora and t.outros
           union all
           select 'estrutura_nao_modelada', array[]::bigint[], -1, array[]::bigint[], 0 where not e.ok) x
         order by x.fp, x.ctp, x.tp, x.sq limit 1),
  g6c as (select 'sql_dinamico_opaco' as forma, 0 as o from f where f.k = 'G6C'
          union all
          select case when n.nm = 'format' then 'format' else 'concat' end, o
          from generate_series(2, e.n) o
          cross join lateral (select case when e.tipo[o - 1] = 'identificador' then e.low[o - 1] else e.tok[o - 1] end as nm offset 0) n
          where e.tok[o] = '(' and e.mt[o] is not null and e.isid[o - 1] and n.nm in ('concat', 'concat_ws', 'format')
            and exists (select 1 from jsonb_array_elements((select coalesce(jsonb_agg(jsonb_build_array(_av.x2 + case when e.kwv[_av.x2] = 'variadic' and _av.x2 < _av.y then 1 else 0 end, _av.y, _av.nm)
                order by _av.y), '[]'::jsonb)
  from (select _as.y, _as.nm, case when _as.nm is not null then _as.x + 2 else _as.x end as x2
        from (select (_ap.v ->> 0)::int as x, (_ap.v ->> 1)::int as y,
                     case when (_ap.v ->> 1)::int - (_ap.v ->> 0)::int >= 2 and e.isid[(_ap.v ->> 0)::int] and e.tok[(_ap.v ->> 0)::int + 1] in ('=>', ':=')
                          then e.low[(_ap.v ->> 0)::int] end as nm
              from jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (o + 1)) as x, _ss.g as y from (select g from generate_series((o + 1), (e.mt[o]) - 1) g where (e.gk[g] < (o + 1) or e.mt[e.gk[g]] >= (e.mt[o])) and (e.tok[g] = ',') union all select (e.mt[o]) offset 0) _ss offset 0) _sz)) _ap(v) offset 0) _as offset 0) _av
  where (o + 1) <> (e.mt[o]))) a(v)
                        where not ((a.v ->> 1)::int - (a.v ->> 0)::int = 1 and (e.lit[(a.v ->> 0)::int] or e.tipo[(a.v ->> 0)::int] = 'numero')))
            and exists (select 1 from generate_series(o + 1, e.mt[o] - 1) l where e.lit[l] and e.frag[l])),
  g6cs as (select g6c.forma, g6c.o from g6c where g6c.o > 0)
  ,
  dn as (select d.v, d.n, array_position(e.kk, (d.v ->> 'k_ini')::int) as a, array_position(e.kk, (d.v ->> 'k_fim')::int) as b
         from jsonb_array_elements(e.din) with ordinality d(v, n)),
  sg as (
    -- G6 da E1: cadeias anotadas pela E2 com literal que casa com o predicado de fragmento
    select 1 as o1, dn.n as o2, 'G6' as tipo, case when dn.a is null or dn.b is null then '[false, []]'::jsonb else (select jsonb_build_array(
        coalesce((dn.v) ->> 'classe' = 'EXATA' and (dn.v) ->> 'nome_classe' in ('FORTE', 'AMBIGUO') and e.ok
          and not exists (select 1 from unnest(_ct.top) t(i) left join dc on dc.i = t.i
                          where dc.i is null or dc.dec <> 'MASCARAR' or dc.regra !~ 'R1|R2|R8')
          and not exists (select 1 from generate_series((dn.a), (dn.b)) t(i) left join dc on dc.i = t.i
                          where e.lit[t.i] and not (t.i = any(_ct.top))
                            and (dc.i is null or not (dc.dec = 'MASCARAR'
                                 or (dc.ev in ('(a)', '(c)') and e.cls[t.i] in ('FORTE', 'AMBIGUO', 'FRACO'))))), false),
        (select coalesce(jsonb_agg(e.kk[t.i] order by t.i), '[]'::jsonb) from unnest(_ct.top) t(i)))
      from (select case when _cc.c is null then (select coalesce(array_agg(t.i order by t.i), '{}'::int[])
                                                  from generate_series((dn.a), (dn.b)) t(i) where e.lit[t.i])
                        else (select coalesce(array_agg(x.v::int order by x.n), '{}'::int[]) from jsonb_array_elements_text(_cc.c -> 'l') with ordinality x(v, n)) end as top
            from (select (with recursive _hc(a, b, o, st) as (
    select _hq.p[1], _hq.p[2], array[]::int[], 'n'::text from (select (with recursive _tsp(a, b, d) as (select (dn.a)::int, ((dn.b) + 1)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p offset 0) _hq
    union all
    select _hn.a, _hn.b, _hc.o || _hn.o, _hn.st from _hc cross join lateral (
      select _hr.* from (select (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_hc.a)) as x, _ss.g as y from (select g from generate_series((_hc.a), (_hc.b) - 1) g where (e.gk[g] < (_hc.a) or e.mt[e.gk[g]] >= (_hc.b)) and (e.tok[g] = '||') union all select (_hc.b) offset 0) _ss offset 0) _sz) as ps offset 0) _hop
      cross join lateral (select case when jsonb_array_length(_hop.ps) = 1 then (case when (_hc.b) - (_hc.a) >= 3 and e.tok[(_hc.b) - 1] = ')' and e.mt[(_hc.b) - 1] is not null and e.fn[e.mt[(_hc.b) - 1]] in ('concat', 'concat_ws', 'format') and (e.mt[(_hc.b) - 1] - (_hc.a) = 1 or (e.mt[(_hc.b) - 1] - (_hc.a) = 3 and e.tok[(_hc.a) + 1] = '.')) then e.mt[(_hc.b) - 1] end) end as cf offset 0) _hf
      cross join lateral (
        select _hc.a, _hc.b, 0 as o, case when cardinality(_hc.o) = 0 then 'x' when _hc.a < _hc.b then 'i' else 'z' end as st
        where jsonb_array_length(_hop.ps) = 1 and _hf.cf is null
        union all
        select _hz.p[1], _hz.p[2], _hx.n::int, case when _hz.p[2] - _hz.p[1] = 1 and e.lit[_hz.p[1]] then 'l' else 'n' end
        from jsonb_array_elements(case when jsonb_array_length(_hop.ps) > 1 then _hop.ps
                                       when _hf.cf is not null then (select coalesce(jsonb_agg(jsonb_build_array(_av.x2 + case when e.kwv[_av.x2] = 'variadic' and _av.x2 < _av.y then 1 else 0 end, _av.y, _av.nm)
                order by _av.y), '[]'::jsonb)
  from (select _as.y, _as.nm, case when _as.nm is not null then _as.x + 2 else _as.x end as x2
        from (select (_ap.v ->> 0)::int as x, (_ap.v ->> 1)::int as y,
                     case when (_ap.v ->> 1)::int - (_ap.v ->> 0)::int >= 2 and e.isid[(_ap.v ->> 0)::int] and e.tok[(_ap.v ->> 0)::int + 1] in ('=>', ':=')
                          then e.low[(_ap.v ->> 0)::int] end as nm
              from jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_hf.cf + 1)) as x, _ss.g as y from (select g from generate_series((_hf.cf + 1), (_hc.b - 1) - 1) g where (e.gk[g] < (_hf.cf + 1) or e.mt[e.gk[g]] >= (_hc.b - 1)) and (e.tok[g] = ',') union all select (_hc.b - 1) offset 0) _ss offset 0) _sz)) _ap(v) offset 0) _as offset 0) _av
  where (_hf.cf + 1) <> (_hc.b - 1)) end) with ordinality _hx(v, n)
        cross join lateral (select (with recursive _tsp(a, b, d) as (select ((_hx.v ->> 0)::int)::int, ((_hx.v ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p offset 0) _hz
      ) _hr
    ) _hn where _hc.st = 'n')
  select case when bool_or(_hc.st = 'x') then null else jsonb_build_object(
           'l', coalesce(jsonb_agg(_hc.a order by _hc.o) filter (where _hc.st = 'l'), '[]'::jsonb),
           'i', coalesce(jsonb_agg(jsonb_build_array(_hc.a, _hc.b) order by _hc.o) filter (where _hc.st = 'i'), '[]'::jsonb)) end
  from _hc where _hc.st in ('x', 'l', 'i')) as c offset 0) _cc offset 0) _ct) end as r
    from dn where dn.v ->> 'forma' = 'cadeia'
      and (dn.a is null or dn.b is null or exists (select 1 from generate_series(dn.a, dn.b) t(i) where e.lit[t.i] and e.frag[t.i]))
    union all
    -- G6c: format nunca cede; concat/concat_ws cede pelo DIN da mesma chamada
    select 2, c.o, 'G6c', case when c.forma = 'format' or x.v is null then '[false, []]'::jsonb else (select jsonb_build_array(
        coalesce((x.v) ->> 'classe' = 'EXATA' and (x.v) ->> 'nome_classe' in ('FORTE', 'AMBIGUO') and e.ok
          and not exists (select 1 from unnest(_ct.top) t(i) left join dc on dc.i = t.i
                          where dc.i is null or dc.dec <> 'MASCARAR' or dc.regra !~ 'R1|R2|R8')
          and not exists (select 1 from generate_series((x.a), (x.b)) t(i) left join dc on dc.i = t.i
                          where e.lit[t.i] and not (t.i = any(_ct.top))
                            and (dc.i is null or not (dc.dec = 'MASCARAR'
                                 or (dc.ev in ('(a)', '(c)') and e.cls[t.i] in ('FORTE', 'AMBIGUO', 'FRACO'))))), false),
        (select coalesce(jsonb_agg(e.kk[t.i] order by t.i), '[]'::jsonb) from unnest(_ct.top) t(i)))
      from (select case when _cc.c is null then (select coalesce(array_agg(t.i order by t.i), '{}'::int[])
                                                  from generate_series((x.a), (x.b)) t(i) where e.lit[t.i])
                        else (select coalesce(array_agg(x.v::int order by x.n), '{}'::int[]) from jsonb_array_elements_text(_cc.c -> 'l') with ordinality x(v, n)) end as top
            from (select (with recursive _hc(a, b, o, st) as (
    select _hq.p[1], _hq.p[2], array[]::int[], 'n'::text from (select (with recursive _tsp(a, b, d) as (select (x.a)::int, ((x.b) + 1)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p offset 0) _hq
    union all
    select _hn.a, _hn.b, _hc.o || _hn.o, _hn.st from _hc cross join lateral (
      select _hr.* from (select (select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_hc.a)) as x, _ss.g as y from (select g from generate_series((_hc.a), (_hc.b) - 1) g where (e.gk[g] < (_hc.a) or e.mt[e.gk[g]] >= (_hc.b)) and (e.tok[g] = '||') union all select (_hc.b) offset 0) _ss offset 0) _sz) as ps offset 0) _hop
      cross join lateral (select case when jsonb_array_length(_hop.ps) = 1 then (case when (_hc.b) - (_hc.a) >= 3 and e.tok[(_hc.b) - 1] = ')' and e.mt[(_hc.b) - 1] is not null and e.fn[e.mt[(_hc.b) - 1]] in ('concat', 'concat_ws', 'format') and (e.mt[(_hc.b) - 1] - (_hc.a) = 1 or (e.mt[(_hc.b) - 1] - (_hc.a) = 3 and e.tok[(_hc.a) + 1] = '.')) then e.mt[(_hc.b) - 1] end) end as cf offset 0) _hf
      cross join lateral (
        select _hc.a, _hc.b, 0 as o, case when cardinality(_hc.o) = 0 then 'x' when _hc.a < _hc.b then 'i' else 'z' end as st
        where jsonb_array_length(_hop.ps) = 1 and _hf.cf is null
        union all
        select _hz.p[1], _hz.p[2], _hx.n::int, case when _hz.p[2] - _hz.p[1] = 1 and e.lit[_hz.p[1]] then 'l' else 'n' end
        from jsonb_array_elements(case when jsonb_array_length(_hop.ps) > 1 then _hop.ps
                                       when _hf.cf is not null then (select coalesce(jsonb_agg(jsonb_build_array(_av.x2 + case when e.kwv[_av.x2] = 'variadic' and _av.x2 < _av.y then 1 else 0 end, _av.y, _av.nm)
                order by _av.y), '[]'::jsonb)
  from (select _as.y, _as.nm, case when _as.nm is not null then _as.x + 2 else _as.x end as x2
        from (select (_ap.v ->> 0)::int as x, (_ap.v ->> 1)::int as y,
                     case when (_ap.v ->> 1)::int - (_ap.v ->> 0)::int >= 2 and e.isid[(_ap.v ->> 0)::int] and e.tok[(_ap.v ->> 0)::int + 1] in ('=>', ':=')
                          then e.low[(_ap.v ->> 0)::int] end as nm
              from jsonb_array_elements((select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, (_hf.cf + 1)) as x, _ss.g as y from (select g from generate_series((_hf.cf + 1), (_hc.b - 1) - 1) g where (e.gk[g] < (_hf.cf + 1) or e.mt[e.gk[g]] >= (_hc.b - 1)) and (e.tok[g] = ',') union all select (_hc.b - 1) offset 0) _ss offset 0) _sz)) _ap(v) offset 0) _as offset 0) _av
  where (_hf.cf + 1) <> (_hc.b - 1)) end) with ordinality _hx(v, n)
        cross join lateral (select (with recursive _tsp(a, b, d) as (select ((_hx.v ->> 0)::int)::int, ((_hx.v ->> 1)::int)::int, false union all select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, (_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select (select _tq.c0 from (select max(g) as c0 from generate_series((_tsp.a), (_tsp.b) - 1) g where (e.gk[g] < (_tsp.a) or e.mt[e.gk[g]] >= (_tsp.b)) and e.tok[g] = '::' offset 0) _tq where _tq.c0 > _tsp.a and ((_tq.c0 + 1) < (_tsp.b) and e.nty[(_tsp.b) - 1] = coalesce(e.nty[(_tq.c0 + 1) - 1], 0))) as c, coalesce((_tsp.b) - (_tsp.a) >= 2 and e.tok[_tsp.a] = '(' and e.mt[_tsp.a] = (_tsp.b) - 1 and not e.issq[_tsp.a] and not e.hascm[_tsp.a], false) as p, (select _tq.s0 from (select max(g) as s0 from generate_series((_tsp.a + 2), (_tsp.b - 1) - 1) g where (e.gk[g] < (_tsp.a + 2) or e.mt[e.gk[g]] >= (_tsp.b - 1)) and e.kwv[g] = 'as' offset 0) _tq where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 and _tq.s0 is not null and ((_tq.s0 + 1) < (_tsp.b - 1) and e.nty[(_tsp.b - 1) - 1] = coalesce(e.nty[(_tq.s0 + 1) - 1], 0))) as s offset 0) _tn where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d) as p offset 0) _hz
      ) _hr
    ) _hn where _hc.st = 'n')
  select case when bool_or(_hc.st = 'x') then null else jsonb_build_object(
           'l', coalesce(jsonb_agg(_hc.a order by _hc.o) filter (where _hc.st = 'l'), '[]'::jsonb),
           'i', coalesce(jsonb_agg(jsonb_build_array(_hc.a, _hc.b) order by _hc.o) filter (where _hc.st = 'i'), '[]'::jsonb)) end
  from _hc where _hc.st in ('x', 'l', 'i')) as c offset 0) _cc offset 0) _ct) end
    from g6cs c
    left join lateral (select dn.v, dn.a, dn.b from dn where (dn.v ->> 'k_ini')::int = e.kk[c.o - 1] and dn.v ->> 'forma' in ('concat', 'concat_ws')
                       order by dn.n limit 1 offset 0) x on true
  )
  select (select coalesce(jsonb_object_agg(dc.k::text, jsonb_build_array(dc.dec, dc.regra, dc.ev)), '{}'::jsonb) from dc) as dec,
         (select g9.m from g9) as g9,
         case e.ct0 when 1 then 'E2:anotacao_duplicada' when 2 then 'E2:anotacao_ausente' when 3 then 'E2:anotacao_incoerente'
              else case when exists (select 1 from f where f.k = 'CT') then 'E2:anotacao_ausente' end end as ct,
         (select coalesce(jsonb_agg(g6c.forma order by g6c.forma), '[]'::jsonb) from g6c) as g6c,
         exists (select 1 from g6c where g6c.forma = 'sql_dinamico_opaco') as opaco,
         (select coalesce(jsonb_agg(jsonb_build_array(sg.tipo, sg.r -> 0, sg.r -> 1) order by sg.o1, sg.o2), '[]'::jsonb) from sg) as seg
) r
),
-- [C] contrato da candidata R9 (§7): só quando a matriz/coleta fornece candidata; NULL = AUSENTE (G8d supersedido)
sb3_res as (select r.id, r.decisao, string_to_array(r.portoes, ',') as port, 'G8' = any(string_to_array(r.portoes, ',')) as vest from sb_resultado r),
sb3_cand as (
  select e.id,
         case when e.modo_residual is null or e.modo_residual not in ('sql', 'texto') then 'G8:modo_residual_invalido'
              when e.candidata is null then 'G8:candidata_ausente'
              when e.candidata is distinct from e.texto and e.candidata ~ E'^[\\x09-\\x0d\\x1c-\\x20\\u0085\\u00a0\\u1680\\u2000-\\u200d\\u2028\\u2029\\u202f\\u205f\\u2060\\u3000\\ufeff]*$' then 'G8:candidata_vazia'
              when left(e.candidata, 10) = '[omitido: ' then 'candidata_omitida'
              when coalesce(al.classe = 'INDETERMINADO', e.candidata is distinct from e.texto) then 'G8:candidata_invalida'
              when r.vest then 'G8:vestigio_residual'
              when r.vest is null then 'G8:erro_residual'
         end as situacao
  from sb_ent e
  left join sb3_res r on r.id = e.id
  left join lateral (select a.classe from sb3_anot a where a.id = e.id and a.componente = 'ALIN' and a.evidencia ->> 'leitura' = 'on'
                     order by a.posicao, a.classe limit 1 offset 0) al on true
),
-- [M] montagem em sombra: leitura on, marcador só nos literais MASCARAR
sb3_proj0 as (
  select e.id, e.texto, l.dec, l.seg, l.opaco, o.dec as dec_off, o.seg as seg_off,
         (select coalesce(string_agg(substr(e.texto, x.ini, x.pos - x.ini) || '''[omitido]''', '' order by x.pos), '')
                 || substr(e.texto, coalesce(max(x.pos + length(x.tok)), 1))
          from (select s.pos, s.tok, coalesce(lag(s.pos + length(s.tok)) over (order by s.pos), 1) as ini
                from sb_sig3 s where s.id = e.id and s.modo = 'on' and l.dec -> (s.k::text) ->> 0 = 'MASCARAR' offset 0) x) as texto_proj
  from sb_ent e
  left join sb3_l l on l.id = e.id and l.modo = 'on'
  left join sb3_l o on o.id = e.id and o.modo = 'off'
),
sb3_projf as (select p.id, p.texto_proj as texto from sb3_proj0 p),
-- campo que pode ceder o G6/G6c pelas condições C-G6-2..5 nas duas leituras: só nele a projeção é relexada e alinhada
sb3_proj as (
  select p.id, pj.texto,
         coalesce(not p.opaco and jsonb_array_length(p.seg) > 0
                  and jsonb_array_length(p.seg_off) > 0
                  -- todos os segmentos das DUAS leituras com C-G6-2..5 (sem jsonpath: o modo lax desembrulha o par)
                  and not exists (select 1 from jsonb_array_elements(p.seg || p.seg_off) x(v) where (x.v -> 1) is distinct from 'true'::jsonb), false) as cede
  from sb3_proj0 p join sb3_projf pj on pj.id = p.id
),
sb3c_ent as (
  select p.id, p.texto, p.texto is not null and octet_length(p.texto) <= (select l.max_octetos from sb_lim l) as lexavel
  from sb3_proj p where p.cede
),
sb3c_tag as (
  select e.id, e.texto,
         coalesce((select string_agg(distinct
                     E'\\$' || t.tag || E'\\$(?:[^$]|\\$(?!' || t.tag || E'\\$))*\\$' || t.tag || E'\\$', '|')
                   from (select m[1] as tag
                           from regexp_matches(e.texto, E'\\$((?:[A-Za-z_\\u0080-\\U0010FFFF][A-Za-z0-9_\\u0080-\\U0010FFFF]*)?)\\$', 'g') m offset 0) t
                   where t.tag <> 'function'), '') as alt_tags
  from sb3c_ent e
  where e.lexavel
),
sb3c_pad as (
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
  from sb3c_tag t
  cross join (values ('on'), ('off')) v(modo)
),
sb3c_tok0 as (
  select p.id, p.modo, m.n::int as n, coalesce(m.t[1], m.t[2]) as tok, m.t[2] is not null as aberto
  from sb3c_pad p
  cross join lateral regexp_matches(p.texto, p.padrao, 'g') with ordinality as m(t, n)
),
sb3c_tok as materialized (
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
  from sb3c_tok0 k
),
sb3a_alcont as (
  select distinct s.id, s.modo, s.n
  from sb2_s s
  join (select c.id, c.modo, c.k_ini, c.k_fim from sb2_cadseg c where c.nop >= 2
        union all
        select c.id, c.modo, c.k_ini, c.k_fim from sb2_cc c where c.funcao in ('concat', 'concat_ws') offset 0) x
    on x.id = s.id and x.modo = s.modo and s.k between x.k_ini and x.k_fim
  where s.sym = 'L' and s.id in (select c.id from sb3c_ent c)
),
sb3a_alalvo as materialized (
  select distinct k.id, k.modo from sb3a_alcont k
),
-- tokens dos dois lados (o = original, c = candidata) com o tipo do modelo: esp, com, lit, erro, ident, qid, num,
-- param, delim, op
sb3a_alt as materialized (
  select x.lado, x.id, x.modo, x.n, x.tok,
         case
           when x.tipo = 'espaco' then 'esp'
           when x.tipo = 'comentario' then 'com'
           when x.tipo in ('literal', 'literal_dolar') then 'lit'
           when x.tipo like 'erro%' then 'erro'
           when x.tipo = 'identificador' then 'ident'
           when x.tipo in ('ident_aspas', 'ident_unicode') then 'qid'
           when x.tipo = 'numero' then 'num'
           when x.tipo = 'parametro' then 'param'
           when x.tipo = 'delim_funcao' then 'delim'
           else 'op'
         end as tp
  from (select 'o' as lado, t.id, t.modo, t.n, t.tok, t.tipo
          from sb_tok t join sb3a_alalvo a on a.id = t.id and a.modo = t.modo
        union all
        select 'c', t.id, t.modo, t.n, t.tok, t.tipo
          from sb3c_tok t join sb3a_alalvo a on a.id = t.id and a.modo = t.modo offset 0) x
),
-- marcador entre colchetes (só na candidata, R-ALIN-13/14): '[' cujo próximo token não espaço é identificador que
-- começa por 'omitido' (depois de ESP34); vai até o primeiro ']' e para antes de literal, erro, comentário, ';', '['
-- ou espaço com quebra de linha (aí não fecha). Válido = fechado, texto exato da lista fechada, e vizinhos
-- (token imediatamente anterior e o seguinte ao marcador) não colados.
sb3a_alc1 as (
  select t.*,
         lag(t.tp) over w as tp_ant, lag(t.tok) over w as tok_ant,
         min(case when t.tok = ']' or t.tp in ('lit', 'erro', 'com') or t.tok in (';', '[')
                       or (t.tp = 'esp' and t.tok ~ E'[\\n\\r]') then t.n end)
           over (w rows between 1 following and unbounded following) as para,
         min(case when t.tok = ']' then t.n end) over (w rows between 1 following and unbounded following) as fecha,
         max(t.n) over (partition by t.id, t.modo) as ultimo
  from sb3a_alt t where t.lado = 'c'
  window w as (partition by t.id, t.modo order by t.n)
),
sb3a_alc2 as (
  select s.id, s.modo, s.n, lead(s.tp) over w as tp_prox, lead(s.tok) over w as tok_prox
  from sb3a_alt s where s.lado = 'c' and s.tp <> 'esp'
  window w as (partition by s.id, s.modo order by s.n)
),
sb3a_almk as materialized (
  select c.id, c.modo, c.n as k, c.tp_ant, c.tok_ant,
         c.para is not null and c.para = c.fecha as fechado,
         case when c.para is not null and c.para = c.fecha then c.para + 1 else coalesce(c.para, c.ultimo + 1) end as fim
  from sb3a_alc1 c
  join sb3a_alc2 j on j.id = c.id and j.modo = c.modo and j.n = c.n
  where c.tp = 'op' and c.tok = '[' and j.tp_prox = 'ident'
    and j.tok_prox ~ E'^[\\x09-\\x0d\\x1c-\\x20\\u0085\\u00a0\\u1680\\u2000-\\u200d\\u2028\\u2029\\u202f\\u205f\\u2060\\u3000\\ufeff]*[Oo][Mm][Ii][Tt][Ii][Dd][Oo]'
),
-- dono de cada token da candidata: o marcador cujo intervalo [k, fim) o contém (os intervalos não se sobrepõem e
-- crescem com k)
sb3a_alc3 as (
  select t.*, m.k as mk, m.fim as mfim
  from (select t.*,
               max(m.k) over (partition by t.id, t.modo order by t.n) as k_ult
          from sb3a_alt t
          left join sb3a_almk m on m.id = t.id and m.modo = t.modo and m.k = t.n
         where t.lado = 'c' offset 0) t
  left join sb3a_almk m on m.id = t.id and m.modo = t.modo and m.k = t.k_ult and t.n < m.fim
),
sb3a_almv as materialized (
  select m.id, m.modo, m.k,
         m.fechado
         and x.txt in ('[omitido]', '[omitido:chave]', '[omitido:hex]', '[omitido:jwt]', '[omitido:literal]', '[omitido:longo]')
         and not coalesce(m.tp_ant in ('ident', 'qid', 'num', 'lit', 'param', 'delim') or m.tok_ant in (')', ']'), false)
         and not coalesce(p.tp in ('ident', 'qid', 'num', 'lit', 'param', 'erro', 'delim') or p.tok in ('[', '.'), false) as valido
  from sb3a_almk m
  join (select c.id, c.modo, c.mk, string_agg(c.tok, '' order by c.n) as txt from sb3a_alc3 c where c.mk is not null
        group by c.id, c.modo, c.mk offset 0) x on x.id = m.id and x.modo = m.modo and x.mk = m.k
  left join sb3a_alt p on p.lado = 'c' and p.id = m.id and p.modo = m.modo and p.n = m.fim
),
-- unidades (sem espaço): esq | lit | marca | com; na candidata, literal com forma de marcador (corpo, depois de
-- ESP34, começa por '[' ESP34* 'omitido') é marca, válida só sem prefixo e com corpo exato da lista fechada
sb3a_alu as (
  select 'o' as lado, t.id, t.modo, t.n, t.tok,
         case t.tp when 'lit' then 'lit' when 'com' then 'com' else 'esq' end as cl, null::boolean as valido
  from sb3a_alt t where t.lado = 'o' and t.tp <> 'esp'
  union all
  select 'c', c.id, c.modo, c.n, c.tok,
         case
           when c.mk = c.n then 'marca'
           when c.tp = 'lit' and (c.tok ~ E'^(?:[Uu]&|[EeNnBbXx])?''[\\x09-\\x0d\\x1c-\\x20\\u0085\\u00a0\\u1680\\u2000-\\u200d\\u2028\\u2029\\u202f\\u205f\\u2060\\u3000\\ufeff]*\\[[\\x09-\\x0d\\x1c-\\x20\\u0085\\u00a0\\u1680\\u2000-\\u200d\\u2028\\u2029\\u202f\\u205f\\u2060\\u3000\\ufeff]*[Oo][Mm][Ii][Tt][Ii][Dd][Oo]'
                                 or c.tok ~ E'^\\$[^$]*\\$[\\x09-\\x0d\\x1c-\\x20\\u0085\\u00a0\\u1680\\u2000-\\u200d\\u2028\\u2029\\u202f\\u205f\\u2060\\u3000\\ufeff]*\\[[\\x09-\\x0d\\x1c-\\x20\\u0085\\u00a0\\u1680\\u2000-\\u200d\\u2028\\u2029\\u202f\\u205f\\u2060\\u3000\\ufeff]*[Oo][Mm][Ii][Tt][Ii][Dd][Oo]') then 'marca'
           when c.tp = 'lit' then 'lit'
           when c.tp = 'com' then 'com'
           else 'esq'
         end,
         case
           when c.mk = c.n then v.valido
           when c.tp = 'lit' then c.tok in ('''[omitido]''', '''[omitido:chave]''', '''[omitido:hex]''', '''[omitido:jwt]''',
                                            '''[omitido:literal]''', '''[omitido:longo]''')
         end
  from sb3a_alc3 c
  left join sb3a_almv v on v.id = c.id and v.modo = c.modo and v.k = c.n
  where c.tp <> 'esp' and (c.mk is null or c.mk = c.n)
),
-- '||' entre duas unidades significativas lit/marca liga a corrida (não é esqueleto); fenda = corrida de unidades
-- entre dois tokens de esqueleto, com chave = nº de tokens de esqueleto antes dela
sb3a_als1 as (
  select u.*,
         case when u.cl = 'esq' and u.tok = '||' and lag(u.cl) over w in ('lit', 'marca') and lead(u.cl) over w in ('lit', 'marca')
              then 'liga' else u.cl end as cs
  from sb3a_alu u where u.cl <> 'com'
  window w as (partition by u.lado, u.id, u.modo order by u.n)
),
sb3a_als as materialized (
  select s.*,
         count(*) filter (where s.cs = 'esq') over (partition by s.lado, s.id, s.modo order by s.n
                                                     rows between unbounded preceding and 1 preceding) as chave
  from sb3a_als1 s
),
sb3a_als2 as materialized (
  select s.*,
         count(*) filter (where s.cs in ('lit', 'marca')) over (partition by s.lado, s.id, s.modo, s.chave order by s.n) as cuf
  from sb3a_als s
),
-- comentários (R-ALIN-12''): assinatura interior ('i', fenda, unidades da fenda antes, antes/depois do elo) quando o
-- item significativo anterior e o seguinte são da mesma fenda; senão exterior ('e', esqueleto antes, fase)
sb3a_alcm0 as (
  select u.lado, u.id, u.modo, u.n, u.tok, u.cl,
         max(case when u.cl <> 'com' then u.n end) over (partition by u.lado, u.id, u.modo order by u.n
                                                         rows between unbounded preceding and 1 preceding) as n_ant,
         min(case when u.cl <> 'com' then u.n end) over (partition by u.lado, u.id, u.modo order by u.n
                                                         rows between 1 following and unbounded following) as n_seg
  from sb3a_alu u
),
sb3a_alcm as materialized (
  select c.lado, c.id, c.modo, c.n, c.tok,
         case
           when a.cs in ('lit', 'marca', 'liga') and b.cs in ('lit', 'marca', 'liga')
             then 'i:' || a.chave || ':' || a.cuf || ':' || case when b.cs = 'liga' then 'antes' else 'depois' end
           else 'e:' || coalesce(case when a.cs = 'esq' then a.chave + 1 else a.chave end, 0) || ':'
                || case when a.cs in ('lit', 'marca', 'liga') then '1' else '0' end
         end as assin,
         row_number() over (partition by c.lado, c.id, c.modo order by c.n) as ord
  from sb3a_alcm0 c
  left join sb3a_als2 a on a.lado = c.lado and a.id = c.id and a.modo = c.modo and a.n = c.n_ant
  left join sb3a_als2 b on b.lado = c.lado and b.id = c.id and b.modo = c.modo and b.n = c.n_seg
  where c.cl = 'com'
),
-- comparação dos comentários: iguais (lista ordenada de assinatura e texto) ou R-ALIN-19 (mesmas assinaturas e todo
-- comentário que difere trocado pelo marcador EXATO do mesmo tipo)
sb3a_alcmp as (
  select coalesce(o.id, c.id) as id, coalesce(o.modo, c.modo) as modo,
         bool_and(o.ord is not null and c.ord is not null and o.assin collate "C" = c.assin collate "C" and o.tok collate "C" = c.tok collate "C") as iguais,
         bool_and(o.ord is not null and c.ord is not null and o.assin collate "C" = c.assin collate "C"
                  and (o.tok collate "C" = c.tok collate "C" or c.tok collate "C" = case when o.tok collate "C" like '--%' then '-- comentário omitido'
                                                     else '/* comentário omitido */' end)) as r19
  from (select x.id, x.modo, x.ord, x.assin, x.tok from sb3a_alcm x where x.lado = 'o' offset 0) o
  full join (select x.id, x.modo, x.ord, x.assin, x.tok from sb3a_alcm x where x.lado = 'c' offset 0) c
    on c.id = o.id and c.modo = o.modo and c.ord = o.ord
  group by 1, 2
),
-- fendas: unidades lit/marca por chave, na ordem; contado = literal do original na contagem §2.4
sb3a_alfu as materialized (
  select s.lado, s.id, s.modo, s.chave, s.cuf as ordf, s.cs, s.tok, s.n,
         s.lado = 'o' and k.n is not null as cont
  from sb3a_als2 s
  left join sb3a_alcont k on s.lado = 'o' and k.id = s.id and k.modo = s.modo and k.n = s.n
  where s.cs in ('lit', 'marca')
),
sb3a_alfk as (
  select coalesce(o.id, c.id) as id, coalesce(o.modo, c.modo) as modo, coalesce(o.chave, c.chave) as chave,
         coalesce(o.nu, 0) as no, coalesce(o.ncont, 0) as ncont, coalesce(c.nu, 0) as nc, coalesce(c.so_marca, false) as so_marca
  from (select f.id, f.modo, f.chave, count(*) as nu, count(*) filter (where f.cont) as ncont
          from sb3a_alfu f where f.lado = 'o' group by f.id, f.modo, f.chave offset 0) o
  full join (select f.id, f.modo, f.chave, count(*) as nu, count(*) = 1 and bool_and(f.cs = 'marca') as so_marca
               from sb3a_alfu f where f.lado = 'c' group by f.id, f.modo, f.chave offset 0) c
    on c.id = o.id and c.modo = o.modo and c.chave = o.chave
),
-- por fenda: só na candidata -> fenda_incompativel; candidata = um único marcador -> cobre todos os contados; número
-- de unidades diferente -> fenda_incompativel; senão literal a literal: marcador cobre, literal igual (texto exato)
-- não cobre, literal diferente -> literal_divergente. Motivo = o primeiro no texto (chave, posição na fenda).
sb3a_alev as (
  select k.id, k.modo, k.chave, 0 as ordf, 'fenda_incompativel' as motivo, 0 as cob
  from sb3a_alfk k where k.no = 0 or (not k.so_marca and k.no <> k.nc)
  union all
  select k.id, k.modo, k.chave, 0, null, k.ncont from sb3a_alfk k where k.no > 0 and k.so_marca
  union all
  select k.id, k.modo, k.chave, o.ordf,
         case when c.cs = 'marca' or c.tok = o.tok then null else 'literal_divergente' end,
         case when c.cs = 'marca' and o.cont then 1 else 0 end
  from sb3a_alfk k
  join sb3a_alfu o on o.lado = 'o' and o.id = k.id and o.modo = k.modo and o.chave = k.chave
  join sb3a_alfu c on c.lado = 'c' and c.id = k.id and c.modo = k.modo and c.chave = k.chave and c.ordf = o.ordf
  where k.no > 0 and not k.so_marca and k.no = k.nc
),
sb3a_alres as (
  select e.id, e.modo, sum(e.cob) as n_cob,
         (array_agg(e.motivo order by e.chave, e.ordf) filter (where e.motivo is not null))[1] as motivo
  from sb3a_alev e group by e.id, e.modo
),
sb3a_alesq as (
  select u.lado, u.id, u.modo, array_agg(u.tok order by u.n) as esq
  from sb3a_als u where u.cs = 'esq' group by u.lado, u.id, u.modo
),
sb3a_alnl as (
  select k.id, k.modo, count(*) as n_lit from sb3a_alcont k group by k.id, k.modo
),
sb3a_alerr as (
  select distinct t.id, t.modo from sb3a_alt t where t.lado = 'c' and t.tp = 'erro'
),
sb3a_alinv as (
  select distinct u.id, u.modo from sb3a_alu u where u.lado = 'c' and u.cl = 'marca' and not u.valido
),
-- precedência (alin_ref3.avalia): candidata nula > não lexável > texto com marcador > esqueleto > comentário >
-- marcador inválido > fenda/literal (o primeiro no texto) > comentario_nao_verificavel (tudo coberto e há comentário)
sb3a_alin0 as (
  select a.id, a.modo, nl.n_lit, coalesce(r.n_cob, 0) as n_cob, r.motivo as motivo1, cm.id is not null as tem_com,
         case
           when ce.texto is null then 'candidata_nula'
           when not ce.lexavel or er.id is not null then 'candidata_nao_lexavel'
           when e.texto ~ E'\\[[\\x09-\\x0d\\x1c-\\x20\\u0085\\u00a0\\u1680\\u2000-\\u200d\\u2028\\u2029\\u202f\\u205f\\u2060\\u3000\\ufeff]*[Oo][Mm][Ii][Tt][Ii][Dd][Oo]'
             then 'texto_com_marcador'
           when coalesce(eo.esq, '{}') is distinct from coalesce(ec.esq, '{}') then 'esqueleto_diferente'
           when cm.id is not null and not cm.iguais and not cm.r19 then 'comentario_divergente'
           when iv.id is not null then 'marcador_invalido'
         end as motivo0
  from sb3a_alalvo a
  join sb3a_alnl nl on nl.id = a.id and nl.modo = a.modo
  join sb_ent e on e.id = a.id
  join sb3c_ent ce on ce.id = a.id
  left join sb3a_alerr er on er.id = a.id and er.modo = a.modo
  left join sb3a_alinv iv on iv.id = a.id and iv.modo = a.modo
  left join sb3a_alres r on r.id = a.id and r.modo = a.modo
  left join sb3a_alcmp cm on cm.id = a.id and cm.modo = a.modo
  left join sb3a_alesq eo on eo.lado = 'o' and eo.id = a.id and eo.modo = a.modo
  left join sb3a_alesq ec on ec.lado = 'c' and ec.id = a.id and ec.modo = a.modo
),
sb3a_alin as materialized (
  select x.id, x.modo,
         case when x.motivo0 is null then x.n_lit end as n_lit,
         case when x.motivo0 is null then x.n_cob end as n_cob,
         case when coalesce(x.motivo0, x.motivo1) is not null or (x.n_cob = x.n_lit and x.tem_com) then 'INDETERMINADO'
              when x.n_cob = x.n_lit then 'R9_COBRE' else 'R9_NAO_COBRE' end as classe,
         coalesce(x.motivo0, x.motivo1, case when x.n_cob = x.n_lit and x.tem_com then 'comentario_nao_verificavel' end) as motivo
  from sb3a_alin0 x
),
-- literais do original cobertos por marcador na projeção (fenda só com marcador, ou marcador na mesma posição)
sb3a_cob as materialized (
  select o.id, o.modo, o.n from sb3a_alfu o
  join sb3a_alfk k on k.id = o.id and k.modo = o.modo and k.chave = o.chave
  where o.lado = 'o' and k.so_marca
  union
  select o.id, o.modo, o.n from sb3a_alfu o
  join sb3a_alfk k on k.id = o.id and k.modo = o.modo and k.chave = o.chave
  join sb3a_alfu c on c.lado = 'c' and c.id = o.id and c.modo = o.modo and c.chave = o.chave and c.ordf = o.ordf
  where o.lado = 'o' and not k.so_marca and k.no = k.nc and c.cs = 'marca'
),
-- [S] segmentos: CEDE só com C-G6-2..5 na leitura, C-G6-6 (projeção alinhada sem motivo, ou só com
-- comentario_nao_verificavel e comentários byte a byte iguais, porque a montagem nunca toca comentário; e cada
-- literal de topo coberto por marcador) e
-- C-G6-7 (as duas leituras cedem)
sb3_seg as (
  select p.id, l.modo, s.n, s.v ->> 0 as origem,
         coalesce((s.v ->> 1)::boolean and pr.cede and (exists (select 1 from sb3a_alin a where a.id = p.id and a.modo = l.modo
                       and (a.motivo is null
                            or (a.motivo = 'comentario_nao_verificavel'
                                and exists (select 1 from sb3a_alcmp c where c.id = a.id and c.modo = a.modo and c.iguais))))
           and not exists (select 1 from jsonb_array_elements_text(s.v -> 2) t(k)
                           join sb_sig3 g on g.id = p.id and g.modo = l.modo and g.k = t.k::int
                           where not exists (select 1 from sb3a_cob c where c.id = p.id and c.modo = l.modo and c.n = g.n))), false) as cede
  from sb3_proj0 p
  join sb3_proj pr on pr.id = p.id
  join sb3_l l on l.id = p.id
  cross join lateral jsonb_array_elements(l.seg) with ordinality s(v, n)
),
-- [F] decisão combinada (só diagnóstico; nada aqui altera a R9, a E1 ou a E2)
sb3_f0 as (
  select e.id, e.texto, r.decisao as decisao_e1, r.port, c.situacao as g8, p.texto_proj,
         coalesce(l.dec, '{}'::jsonb) as dec, coalesce(o.dec, '{}'::jsonb) as dec_off,
         array_remove(array[
           (select string_agg(g, ';' order by g) from unnest(r.port) g where g in ('G1', 'G2', 'G3', 'G4', 'G5', 'G7')),
           coalesce(l.ct, o.ct),
           'G9:' || coalesce(l.g9, o.g9),
           case when g6.nav then null
                when l.opaco then 'G6c:sql_dinamico_opaco'
                else (select x.origem || ':mantem' from (
                        select 'G6' as origem, 0 as ord, 0 as n where 'G6' = any(r.port)
                          and not exists (select 1 from sb3_seg s where s.id = e.id and s.modo = 'on' and s.origem = 'G6')
                        union all
                        select s.origem, s.n, s.n from sb3_seg s
                        where s.id = e.id and (('G6' = any(r.port)) or s.origem = 'G6c')
                          and not (s.cede and exists (select 1 from sb3_seg z where z.id = s.id and z.modo <> s.modo and z.n = s.n and z.cede))
                          and s.modo = 'on') x order by x.ord, x.n limit 1) end,
           case when not coalesce('G1' = any(r.port), false)
                 and (select coalesce(jsonb_object_agg(k, v -> 0), '{}') from jsonb_each(coalesce(l.dec, '{}'))  x(k, v))
                     is distinct from (select coalesce(jsonb_object_agg(k, v -> 0), '{}') from jsonb_each(coalesce(o.dec, '{}')) x(k, v) offset 0)
                then 'E3:leituras_divergentes' end,
           case when pj.texto is null and e.texto is not null then 'G8:projecao_ausente'
                when pj.texto = '' and e.texto <> '' then 'G8:projecao_vazia' end
         ], null) as mot,
         case when not (coalesce('G6' = any(r.port), false) or coalesce(l.opaco, false)
                        or exists (select 1 from sb3_seg s where s.id = e.id and s.modo = 'on' and s.origem = 'G6c')) then null
              when g6.nav then 'NAO_AVALIADO' end as g6_nav,
         (select coalesce(array_agg(s.origem || ':cede' order by s.origem = 'G6c', s.n), '{}') from sb3_seg s
          where s.id = e.id and s.modo = 'on' and (s.origem = 'G6c' or 'G6' = any(r.port)) and s.cede) as cede_info
  from sb_ent e
  left join sb3_res r on r.id = e.id
  left join sb3_cand c on c.id = e.id
  left join sb3_proj0 p on p.id = e.id
  left join sb3_projf pj on pj.id = e.id
  left join sb3_l l on l.id = e.id and l.modo = 'on'
  left join sb3_l o on o.id = e.id and o.modo = 'off'
  -- C-G6-1: outro portão da E1 (G1–G5, G7) ou contrato das anotações violado → a E3 não avalia o G6/G6c
  cross join lateral (select coalesce(r.port && array['G1', 'G2', 'G3', 'G4', 'G5', 'G7'], false)
                             or coalesce(l.ct, o.ct) is not null as nav offset 0) g6
),
sb3_f1 as (
  select f.*,
         case when cardinality(f.mot) > 0 then 'OMITIDO'
              when exists (select 1 from jsonb_each(f.dec) x(k, v) where x.v ->> 0 = 'MASCARAR') then 'MASCARADO' else 'INALTERADO' end as decisao_regras
  from sb3_f0 f
),
sb3_campo as materialized (
  select f.id, f.decisao_e1, f.decisao_regras,
         case when f.g8 is not null then 'OMITIDO' else f.decisao_regras end as decisao_e3,
         array_to_string(array_remove(array[f.g8], null) || m.mr, ';') as motivos,
         array_to_string(m.mr, ';') as motivos_regras,
         case when f.g6_nav is not null then f.g6_nav
              when exists (select 1 from unnest(f.mot) x where x like 'G6%:mantem' or x = 'G6c:sql_dinamico_opaco') then 'MANTEM'
              when cardinality(f.cede_info) > 0 then 'CEDE' end as g6,
         f.texto_proj
  from sb3_f1 f
  cross join lateral (select case when f.decisao_regras = 'MASCARADO' then
            (select array_agg(distinct v ->> 1 order by v ->> 1) from jsonb_each(f.dec) x(k, v) where v ->> 0 = 'MASCARAR') || f.cede_info
            else f.mot end as mr offset 0) m
)

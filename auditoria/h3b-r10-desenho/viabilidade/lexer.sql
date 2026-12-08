-- PROVA DE VIABILIDADE R10 (descartável, não é o motor): lexer SQL de passagem única em SELECT puro.
-- Um padrão por texto (as tags $..$ internas viram alternativas sem retrorreferência); alternância POSIX
-- (mais longa) = "maximal munch"; alternativa '.' final garante cobertura contígua. Duas leituras: ON e OFF.
\timing on
drop table if exists lex;
create table lex as
with base as (
  select e.id, e.campo, e.texto,
         coalesce((select string_agg(distinct '\$' || t[1] || '\$(?:[^$]|\$(?!' || t[1] || '\$))*\$' || t[1] || '\$', '|')
                     from regexp_matches(e.texto, '\$([A-Za-z_][A-Za-z0-9_]*)?\$', 'g') t
                    where coalesce(t[1], '') <> 'function' and t[1] is not null), '') as dol_tag,
         -- $$ (tag vazia)
         case when position('$$' in e.texto) > 0 then '\$\$(?:[^$]|\$(?!\$))*\$\$' else '' end as dol_vazio
  from entradas e
),
pad as (
  select b.*, v.modo,
         '(--[^\n]*'
         || '|/\*(?:[^*]|\*+[^*/])*\*+/'
         || '|[Ee]''(?:[^''\\]|\\.|'''')*'''
         || '|(?:[Uu]&|[BbXxNn])''(?:[^'']|'''')*'''
         || case v.modo when 'on' then '|''(?:[^'']|'''')*''' else '|''(?:[^''\\]|\\.|'''')*''' end
         || case when b.dol_tag <> '' then '|' || b.dol_tag else '' end
         || case when b.dol_vazio <> '' then '|' || b.dol_vazio else '' end
         || '|\$function\$'
         || '|"(?:[^"]|"")*"'
         || '|[0-9]+(?:[.][0-9]*)?(?:[eE][+-]?[0-9]+)?'
         || '|[A-Za-z_\u0080-￿][A-Za-z0-9_$\u0080-￿]*'
         || '|::|:=|=>|<>|!=|<=|>=|->>|->|#>>|#>|\|\||@>|<@|\?\||\?&'
         || '|[(),;\[\].:=<>+*/%~!@#^&|`?-]'
         || '|\s+'
         || '|.)' as padrao
  from base b cross join (values ('on'), ('off')) v(modo)
)
select p.id, p.modo, m.ord::int as n, m.t[1] as tok
from pad p
cross join lateral regexp_matches(p.texto, p.padrao, 'g') with ordinality as m(t, ord);
create index on lex(id, modo, n);
-- 1) cobertura sem perda: concatenação dos tokens = texto original
select 'sem_perda' as verif, modo, count(*) filter (where ok) as ok, count(*) filter (where not ok) as falha
from (select e.id, l.modo, string_agg(l.tok, '' order by l.n) = e.texto as ok
        from entradas e join lex l using (id) group by e.id, l.modo, e.texto) s group by modo;
-- 2) ON e OFF produzem a mesma sequência de tokens?
select 'on_igual_off' as verif, count(*) filter (where a = b) as iguais, count(*) filter (where a <> b) as diferentes
from (select id, array_agg(tok order by n) filter (where modo='on') a, array_agg(tok order by n) filter (where modo='off') b
        from lex group by id) s;

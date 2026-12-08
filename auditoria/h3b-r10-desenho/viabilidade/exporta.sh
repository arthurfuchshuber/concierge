#!/bin/bash
# Exporta as evidências da prova de viabilidade (banco local tspike; nada de produção).
q(){ runuser -u postgres -- psql -X -q --csv -d tspike -c "$1" > "$2"; }
q "select l.modo, count(distinct l.id) textos, count(*) tokens from lex l group by 1 order by 1" v-tokens.csv
q "select e.origem, count(*) filter (where s.ok) sem_perda, count(*) filter (where not s.ok) com_perda from (select e.id, l.modo, string_agg(l.tok,'' order by l.n)=e.texto ok from entradas e join lex l using(id) where l.modo='on' group by e.id,l.modo,e.texto) s join entradas e using(id) group by 1 order by 1" v-sem-perda.csv
q "select e.origem, e.ref, case when a=b then 'iguais' else 'divergem' end on_off from (select id, array_agg(tok order by n) filter (where modo='on') a, array_agg(tok order by n) filter (where modo='off') b from lex group by id) s join entradas e using(id) where a<>b" v-on-off-divergentes.csv
q "select e.origem, l.classe, count(*) literais from lit l join entradas e using(id) where l.classe is not null group by 1,2 order by 1,2" v-classes-por-origem.csv
q "select e.origem, e.ref, s.conteudo, s.classe, s.tipo, s.antes, s.regra from escopo s join entradas e using(id) where e.origem !~ '^caso' order by 1,2" v-nomes-sensiveis-objetos-reais.csv
q "select e.origem, e.ref, m.tok literal_que_seria_mascarado, m.regra, (select conteudo from lit where id=m.id and n=m.nome_n) nome from mascara m join entradas e using(id) where e.origem !~ '^caso' order by 1,2,3" v-mascaras-objetos-reais.csv
q "select e.ref caso, (select string_agg(conteudo||':'||classe,' ') from lit l where l.id=e.id and classe in ('FORTE','AMBIGUO')) nomes, (select string_agg(distinct regra,',') from escopo s where s.id=e.id) regra, (select string_agg(m.tok,' ' order by m.n) from mascara m where m.id=e.id) mascarados from entradas e where e.origem='caso:casos-adversariais-r9a.tsv' order by 1" v-casos-r9a.csv

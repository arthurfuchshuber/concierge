-- PROVA DE VIABILIDADE R10 (descartável): escopo estrutural dos nomes sensíveis e literais que seriam mascarados.
\timing on
drop table if exists lit;
create table lit as
select t.id, t.n, t.tok, t.grp, t.stmt,
       case when t.tok ~ '^''' then replace(substr(t.tok, 2, length(t.tok)-2), '''''', '''')
            when t.tok ~ '^[Ee]''' and position('\' in t.tok) = 0 then replace(substr(t.tok, 3, length(t.tok)-3), '''''', '''') end as conteudo
from tk t where t.k = 'str' and length(t.tok) >= 2;
alter table lit add column classe text;
update lit set classe = cls_nome(conteudo);
create index on lit(id, n);
drop table if exists anc;
create table anc as
with recursive a(id, g, anc) as (
  select id, g, g from grupos
  union all select a.id, a.g, gr.pai from a join grupos gr on gr.id = a.id and gr.g = a.anc where gr.pai <> 0)
select * from a;
create index on anc(id, g);
-- escopo de cada nome FORTE/AMBIGUO
drop table if exists escopo;
create table escopo as
with recursive nomes as (
  select l.id, l.n, l.conteudo, l.classe, l.grp, l.stmt, g.tipo, g.antes, g.tem_virgula
  from lit l left join grupos g on g.id = l.id and g.g = l.grp
  where l.classe in ('FORTE','AMBIGUO')),
-- posição do argumento dentro da chamada (vírgulas do mesmo grupo antes do literal)
pos as (
  select nm.*, (select count(*) from tk t where t.id = nm.id and t.grp = nm.grp and t.tok = ',' and t.n < nm.n and t.delta = 0) + 1 as arg
  from nomes nm),
sobe(id, n, s) as (
  select p.id, p.n, p.grp from pos p where coalesce(p.tipo, 'grupo') = 'grupo' and not coalesce(p.tem_virgula, false)
  union all
  select s.id, s.n, g.pai from sobe s join grupos g on g.id = s.id and g.g = s.s
  join grupos gp on gp.id = g.id and gp.g = g.pai
  where g.pai <> 0 and gp.tipo = 'grupo' and not gp.tem_or and not gp.tem_virgula and not g.tem_or),
topo as (select id, n, min(s) as s from sobe group by id, n)
select p.id, p.n, p.conteudo, p.classe, coalesce(p.tipo,'topo') as tipo, p.antes, p.arg,
  case
    when p.tipo = 'chamada' and lower(p.antes) in ('jsonb_build_object','json_build_object') then
      case when p.arg % 2 = 1 then 'par_valor:' || (p.arg + 1) else 'nome_e_valor' end
    when p.tipo = 'chamada' and lower(p.antes) = 'set_config' then case when p.arg = 1 then 'par_valor:2' else 'nome_e_valor' end
    when p.tipo = 'chamada' then 'args_da_chamada'
    when p.tipo in ('array','lista') then 'pares_nao_nome'
    when p.tem_virgula then 'tupla'
    else 'booleano' end as regra,
  case when p.tipo = 'chamada' or p.tipo in ('array','lista') or p.tem_virgula then p.grp
       else (select s from topo t where t.id = p.id and t.n = p.n) end as escopo_grp,
  p.grp, p.stmt
from pos p;
-- literais mascarados
drop table if exists mascara;
create table mascara as
select distinct e.id, l.n, l.tok, e.n as nome_n, e.regra
from escopo e
join lit l on l.id = e.id and l.n <> e.n and coalesce(l.classe,'X') not in ('FORTE','AMBIGUO','FRACO') and l.tok not in ('''''')
where case
  when e.regra = 'nome_e_valor' then false
  when e.regra like 'par_valor:%' then l.grp <> 0 and (l.grp = e.grp and (select count(*) from tk t where t.id=l.id and t.grp=l.grp and t.tok=',' and t.n < l.n and t.delta=0)+1 = split_part(e.regra,':',2)::int
                                         or exists (select 1 from anc a join tk o on o.id=a.id and o.n=a.g where a.id=l.id and a.g=l.grp and o.grp = e.grp
                                                    and (select count(*) from tk t where t.id=o.id and t.grp=o.grp and t.tok=',' and t.n < o.n and t.delta=0)+1 = split_part(e.regra,':',2)::int))
  when e.regra = 'pares_nao_nome' then l.grp = e.grp and l.classe is null
  when e.escopo_grp = 0 or e.escopo_grp is null then l.stmt = e.stmt
  else l.grp = e.escopo_grp or exists (select 1 from anc a where a.id = l.id and a.g = l.grp and a.anc = e.escopo_grp)
end;

# Montagem: pré-cálculo + interpretador por campo (LATERAL com WITH RECURSIVE) + pós-processamento por campo.
from e3_macros import *
from e3_pre import PRE
from e3_tipos import K, STEP_MASKR, KEYARG, R1C
import e3_fence

KINDS = ' '.join(f"when '{k}' then {v}" for k, v in sorted(K.items()))
KA = KEYARG.replace('s.i', 'z.i').replace('ar.', 'z.')

PER = f"""
  -- [W] interpretador da descida recursiva: cada linha é uma tarefa (filhas) ou um fato (F:*) com caminho ordenável
  with recursive w(p, tp, sq, k, a, b, j, rg, rc, rf, bnd) as (
    select array[0]::bigint[], array[]::bigint[], 0, 'STMTS'::text, 1, e.n + 1, null::jsonb, null::jsonb, null::jsonb, null::jsonb, null::jsonb
    where e.ok
    union all
    select case when x.f then case when x.v ? 'o' then w.p || (x.v ->> 'o')::bigint else w.p end
                else w.p || coalesce((x.v ->> 'o')::bigint, 2 * (x.n - 1)) end,
           w.p, x.n::int, x.v ->> 'k', (x.v ->> 'a')::int, (x.v ->> 'b')::int, x.v -> 'j', x.v -> 'rg', x.v -> 'rc', x.v -> 'rf', x.v -> 'bnd'
    from w
    cross join lateral (select case w.k {KINDS} end as r) r
    cross join lateral (select false as f, c.v, c.n from jsonb_array_elements(r.r -> 'c') with ordinality c(v, n)
                        union all
                        select true, c.v, c.n from jsonb_array_elements(r.r -> 'f') with ordinality c(v, n)) x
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
         from f r join (select t.rid, coalesce(bool_or(t.pa in ('CHAVE', 'CLASSIFICADOR')), false) as ancora from tr t group by t.rid) t on t.rid = r.j -> 'r'
         where r.k = 'RES'),
  ul as (select g.rid, g.u -> 'l' as ul, l.v::int as l from gu g cross join lateral jsonb_array_elements_text(g.u -> 'l') l(v) where g.u ->> 't' = 'LIT'
         union all
         select gr.rid, null, l from gu gr cross join lateral unnest({LITS("(gr.u ->> 'x')::int", "(gr.u ->> 'y')::int")}) l where gr.u ->> 't' = 'RANGE'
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
    cross join lateral (select {STEP_MASKR.replace('w.a', 'm.a').replace('w.b', 'm.b')} as r) st
    cross join lateral (
      select null::int as a, null::int as b, 'M'::text as st, s.i from unnest(st.r) s(i) where e.lit[s.i]
      union all
      select (z.v ->> 0)::int, (z.v ->> 1)::int, case when {KA} then 'K' else 'R' end, null
      from (select s.i, ar.v, ar.n from unnest(st.r) s(i) cross join lateral jsonb_array_elements({ARGS('s.i + 1', 'e.mt[s.i]')}) with ordinality ar(v, n)
            where e.tok[s.i] = '(' and e.mt[s.i] < m.b and not e.issq[s.i] and e.fn[s.i] in ({R1C})) z
    ) o
    where m.st = 'R'
  ),
  mcl as (select m.fp, m.rn, m.i, 'M' as st from mc m where m.st = 'M'
          union all
          select m.fp, m.rn, l, 'K' from mc m cross join lateral unnest({LITS('m.a', 'm.b')}) l where m.st = 'K'),
  pp as (
    select t.fp || array[{INF}::bigint, 1, t.rn, l.n] as fp, l.v::int as i,
           case when t.pa in ('CHAVE', 'CLASSIFICADOR') then 'PRESERVAR' else 'MASCARAR' end as dec,
           case when t.pa in ('CHAVE', 'CLASSIFICADOR') then t.regra else 'U' end as regra,
           case t.pa when 'CHAVE' then '(c)' when 'CLASSIFICADOR' then '(a)' else '-' end as ev
    from rt t cross join lateral jsonb_array_elements_text(t.u -> 'l') with ordinality l(v, n)
    where t.pa in ('CHAVE', 'CLASSIFICADOR') or (not t.ancora and not t.outros)
    union all
    select r.fp || array[{INF}::bigint, 2, g.rn, l.n], l.v::int,
           case when g.info ->> 1 in ('CHAVE', 'CLASSIFICADOR') then 'PRESERVAR' else 'MASCARAR' end, r.regra,
           case g.info ->> 1 when 'CHAVE' then '(c)' when 'CLASSIFICADOR' then '(a)' else '-' end
    from rs r join gu g on g.rid = r.rid cross join lateral jsonb_array_elements_text(g.u -> 'l') with ordinality l(v, n)
    where r.ancora and g.u ->> 't' = 'LIT'
    union all
    select m.fp || array[{INF}::bigint, 2, m.rn, m.i], m.i,
           case when m.st = 'K' then 'PRESERVAR' else 'MASCARAR' end, case when m.st = 'K' then 'R1' else r.regra end,
           case when m.st = 'K' then '(b)' else '-' end
    from mcl m join rs r on r.fp = m.fp
    union all
    select r.fp || array[{INF}::bigint, 3, f.rn, 0], f.i, 'MASCARAR', r.regra, '-'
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
               from pu p) x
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
           select 'associacao_indeterminavel', t.fp || array[{INF}::bigint, 1, t.rn], 0, array[]::bigint[], 0
           from rt t where t.pa is distinct from 'CHAVE' and t.pa is distinct from 'CLASSIFICADOR' and not t.ancora and t.outros
           union all
           select 'estrutura_nao_modelada', array[]::bigint[], -1, array[]::bigint[], 0 where not e.ok) x
         order by x.fp, x.ctp, x.tp, x.sq limit 1),
  g6c as (select 'sql_dinamico_opaco' as forma from f where f.k = 'G6C'
          union all
          select case when n.nm = 'format' then 'format' else 'concat' end
          from generate_series(2, e.n) o
          cross join lateral (select case when e.tipo[o - 1] = 'identificador' then e.low[o - 1] else e.tok[o - 1] end as nm) n
          where e.tok[o] = '(' and e.mt[o] is not null and e.isid[o - 1] and n.nm in ({lst(R8_FUN)})
            and exists (select 1 from jsonb_array_elements({ARGS('o + 1', 'e.mt[o]')}) a(v)
                        where not ((a.v ->> 1)::int - (a.v ->> 0)::int = 1 and (e.lit[(a.v ->> 0)::int] or e.tipo[(a.v ->> 0)::int] = 'numero')))
            and exists (select 1 from generate_series(o + 1, e.mt[o] - 1) l where e.lit[l] and e.frag[l]))
  select (select coalesce(jsonb_object_agg(dc.k::text, jsonb_build_array(dc.dec, dc.regra, dc.ev)), '{{}}'::jsonb) from dc) as dec,
         (select g9.m from g9) as g9,
         case e.ct0 when 1 then 'E2:anotacao_duplicada' when 2 then 'E2:anotacao_ausente' when 3 then 'E2:anotacao_incoerente'
              else case when exists (select 1 from f where f.k = 'CT') then 'E2:anotacao_ausente' end end as ct,
         (select coalesce(jsonb_agg(g6c.forma order by g6c.forma), '[]'::jsonb) from g6c) as g6c
"""

W = f"""
-- [L] decisão das regras por leitura (campo isolado: sem junção entre campos)
sb3_l as materialized (
  select e.id, e.modo, r.dec, r.g9, r.ct, r.g6c
  from sb3_e e cross join lateral ({PER}) r
)"""

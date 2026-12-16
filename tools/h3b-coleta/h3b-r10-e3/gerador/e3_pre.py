from e3_macros import *
PRE = r"""
-- ===== SOMBRA R10 · E3: REGRAS R1–R9 SOBRE A E1+E2 (só observação; não altera a R9, a E1 nem a E2) =====
-- [P] por campo e leitura: arrays de tokens significativos (1..n) e mapas das anotações da E2; tudo calculado dentro do
--     próprio campo (LATERAL), sem junção entre campos diferentes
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
         coalesce(array_agg((a.evidencia ->> 'k_ini')::numeric) filter (where a.componente = 'DIN'), '{}') as dki,
         coalesce(array_agg((a.evidencia ->> 'k_fim')::numeric) filter (where a.componente = 'DIN'), '{}') as dkf
  from sb2_anot a
  group by a.id, a.evidencia ->> 'leitura'
),
sb3_fr(f) as (values @FRAG@),
sb3_e as materialized (
  select a.id, a.modo, a.n, a.tok, a.tipo, a.kk, p1.low, p1.mt, p1.gk, p1.nnp, p1.pnp, p1.nty, p1.ok,
         p2.issq, p2.fn, p2.fq, p2.hascm, p2.sqo, p2.cls, p2.pap, p2.lit, p2.isid, p2.kwv, p2.trig, p2.nev, p2.frag,
         p2.dbi, p2.dbf, coalesce(m.dki, '{}') as dki, coalesce(m.dkf, '{}') as dkf, p2.ct0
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
            select xm.g, xm.dp + 1, true, null, null, null, null, null, null, null from xm where xm.pd = 1) r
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
                                                    '[^A-Za-z0-9]', '', 'g'), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') as nrm) zz
             where position(f.f in zz.nrm) > 0 or (length(zz.nrm) >= 3 and position(zz.nrm in f.f) > 0)) else false end order by s.g) as frag,
           (select coalesce(array_agg(array_position(a.kk, d.ki::int) order by d.n), '{}') from unnest(m.dbki, m.dbkf) with ordinality d(ki, kf, n)
             where array_position(a.kk, d.ki::int) is not null and array_position(a.kk, d.kf::int) is not null) as dbi,
           (select coalesce(array_agg(array_position(a.kk, d.kf::int) order by d.n), '{}') from unnest(m.dbki, m.dbkf) with ordinality d(ki, kf, n)
             where array_position(a.kk, d.ki::int) is not null and array_position(a.kk, d.kf::int) is not null) as dbf,
           case when coalesce(m.dup, false) then 1
                when bool_or((s.lit or s.isid) and not (s.tem_nome and s.tem_dec and s.tem_pos)) then 2
                when exists (select 1 from (select jsonb_object_keys(m.nome) as k union all select jsonb_object_keys(m.papel)
                                            union all select jsonb_object_keys(m.dec) union all select jsonb_object_keys(m.pos)) kz
                             where not (kz.k::numeric = any(a.kk::numeric[]))) then 3 end as ct0
    from (
      select g,
             coalesce(a.tok[g] = '(' and p1.mt[g] is not null and a.tipo[g] = 'operador' and p1.nnp[g] < p1.mt[g]
                      and a.tipo[p1.nnp[g]] = 'identificador' and p1.low[p1.nnp[g]] in ('select', 'with', 'values'), false) as issq,
             case when a.tipo[g] = 'operador' and a.tok[g] in ('(', '[') and g > 1 and a.tipo[g - 1] in ('identificador', 'ident_aspas', 'ident_unicode')
                       and not (a.tipo[g - 1] = 'identificador' and p1.low[g - 1] in (@FNEXCL@)) then p1.low[g - 1] end as fn,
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
)""".replace('@FNEXCL@', lst(FN_EXCL)).replace('@FRAG@', ', '.join("('%s')" % f for f in FRAG))

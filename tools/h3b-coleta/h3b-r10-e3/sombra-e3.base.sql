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

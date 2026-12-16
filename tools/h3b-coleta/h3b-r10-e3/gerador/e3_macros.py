# Gerador do SQL da E3 — parte 1: constantes, pré-cálculo e macros (índices 1-based; intervalos [a,b)).
# REGRA: argumentos das macros devem ser expressões simples (colunas/aritmética), nunca subconsultas.
CLAUSE = ['select', 'from', 'where', 'group', 'order', 'having', 'limit', 'offset', 'returning', 'values', 'set', 'into',
          'then', 'else', 'elsif', 'when', 'loop', 'using', 'on', 'join', 'union', 'except', 'intersect', 'window', 'if',
          'while', 'perform', 'return', 'execute', 'raise', 'begin', 'end', 'declare', 'insert', 'update', 'delete',
          'for', 'foreach', 'exit', 'continue', 'case', 'returns', 'language', 'as', 'create', 'with', 'do']
FN_EXCL = CLAUSE + ['and', 'or', 'not', 'in', 'any', 'all', 'some', 'exists', 'array', 'row', 'values', 'is', 'like',
                    'ilike', 'between', 'distinct', 'variadic']
CMPOPS = ['=', '<>', '!=', '<', '>', '<=', '>=', '~~', '!~~', '~~*', '!~~*', '~', '~*', '!~', '!~*', '@>', '<@', '&&',
          'like', 'ilike', 'in', 'is', 'similar']
JSONKEYOPS = ['?', '?|', '?&', '-', '#-', '#>', '#>>']
R1_CONS = ['jsonb_build_object', 'json_build_object']
R1_OBJ = ['jsonb_object', 'json_object', 'hstore']
R8_FUN = ['concat', 'concat_ws', 'format']
E1_FUN = {'jsonb_extract_path': 2, 'jsonb_extract_path_text': 2, 'json_extract_path': 2, 'json_extract_path_text': 2,
          'jsonb_exists_any': 2, 'jsonb_exists_all': 2}
R1_POS = [('vault', 'create_secret', 1), ('vault', 'update_secret', 2), (None, 'crypt', 1), (None, 'pgp_sym_encrypt', 2),
          (None, 'pgp_sym_decrypt', 2), (None, 'hmac', 2), (None, 'encrypt', 2), (None, 'decrypt', 2), (None, 'sign', 2)]
QUAL_LISTA = ['redact', 'redacted', 'mask', 'masked', 'strip', 'stripped', 'hide', 'hidden', 'omit', 'omitted', 'sensitive',
              'blocked', 'denied', 'allowed', 'required', 'expected', 'known']
FRAG = ['secret', 'password', 'passwd', 'pwd', 'passphrase', 'token', 'apikey', 'privatekey', 'credential', 'jwt', 'bearer',
        'signature', 'pin', 'otp', 'authorization', 'auth', 'pass', 'key', 'session', 'cookie', 'clientsecret', 'accesstoken',
        'refreshtoken', 'servicerolekey', 'servicekey', 'anonkey', 'webhooksecret', 'signingkey', 'clientkey', 'xapikey']
INF = 2000000000  # ordem "depois de tudo" (já na escala 2x)


def lst(xs): return ', '.join("'" + x.replace("'", "''") + "'" for x in xs)


def P(x): return f'({x})'


# ---------------- macros elementares
def TOPC_(a, b, v='g'):
    """condição 'v é de topo em [a,b)' (não está dentro de par fechado dentro do intervalo)"""
    return f"(e.gk[{v}] < ({a}) or e.mt[e.gk[{v}]] >= ({b}))"


def TOPS(a, b, v='g'):
    return f"generate_series(({a}), ({b}) - 1) {v} where {TOPC_(a, b, v)}"


def FIRSTTOP(a, b, pred, dflt='null'):
    return f"coalesce((select min(g) from {TOPS(a, b)} and ({pred})), {dflt})"


def LASTTOP(a, b, pred):
    return f"(select max(g) from {TOPS(a, b)} and ({pred}))"


def ANYTOP(a, b, pred):
    return f"exists (select 1 from {TOPS(a, b)} and ({pred}))"


def ISTYPE(a, b):
    return f"(({a}) < ({b}) and e.nty[({b}) - 1] = coalesce(e.nty[({a}) - 1], 0))"


def PAREN(a, b):
    return (f"coalesce(({b}) - ({a}) >= 2 and e.tok[{a}] = '(' and e.mt[{a}] = ({b}) - 1 and not e.issq[{a}] "
            f"and not e.hascm[{a}], false)")


def SPLIT(a, b, pred):
    """partes (inclusive vazias) separadas por tokens de topo que satisfazem pred(g): jsonb [[x,y],...]"""
    return (f"(select jsonb_agg(jsonb_build_array(_sz.x, _sz.y) order by _sz.y) from (select coalesce(lag(_ss.g) over (order by _ss.g) + 1, ({a})) as x, "
            f"_ss.g as y from (select g from {TOPS(a, b)} and ({pred}) union all select ({b})) _ss) _sz)")


def SPLITC(a, b): return SPLIT(a, b, "e.tok[g] = ','")


def LITS(a, b):
    """literais de [a,b) sem atravessar subconsulta: int[]"""
    return (f"(select coalesce(array_agg(g order by g), '{{}}'::int[]) from generate_series(({a}), ({b}) - 1) g "
            f"where e.lit[g] and (e.sqo[g] < ({a}) or e.mt[e.sqo[g]] >= ({b})))")


def LITSNN(a, b):
    return (f"(select coalesce(array_agg(g order by g), '{{}}'::int[]) from generate_series(({a}), ({b}) - 1) g "
            f"where e.lit[g] and not e.nev[g] and (e.sqo[g] < ({a}) or e.mt[e.sqo[g]] >= ({b})))")


def ANYTRIG(a, b):
    return (f"exists (select 1 from generate_series(({a}), ({b}) - 1) g "
            f"where e.lit[g] and e.trig[g] and (e.sqo[g] < ({a}) or e.mt[e.sqo[g]] >= ({b})))")


def STRIPP(a, b):
    return (f"(select array[({a}) + _pz.k, ({b}) - _pz.k] from (select min(t) as k from generate_series(0, greatest(({b}) - ({a}), 0) / 2 + 1) t "
            f"where not {PAREN(f'({a}) + t', f'({b}) - t')}) _pz)")


def STRIP(a, b):
    """tira cast final, parênteses externos e CAST(x AS t): int[2]"""
    c = (f"(select _tq.c0 from (select max(g) as c0 from {TOPS('_tsp.a', '_tsp.b')} and e.tok[g] = '::') _tq "
         f"where _tq.c0 > _tsp.a and {ISTYPE('_tq.c0 + 1', '_tsp.b')})")
    s = (f"(select _tq.s0 from (select max(g) as s0 from {TOPS('_tsp.a + 2', '_tsp.b - 1')} and e.kwv[g] = 'as') _tq "
         f"where _tsp.b - _tsp.a >= 5 and e.kwv[_tsp.a] = 'cast' and e.tok[_tsp.a + 1] = '(' and e.mt[_tsp.a + 1] = _tsp.b - 1 "
         f"and _tq.s0 is not null and {ISTYPE('_tq.s0 + 1', '_tsp.b - 1')})")
    return (f"(with recursive _tsp(a, b, d) as (select ({a})::int, ({b})::int, false union all "
            f"select case when _tn.c is not null then _tsp.a when _tn.p then _tsp.a + 1 when _tn.s is not null then _tsp.a + 2 else _tsp.a end, "
            f"case when _tn.c is not null then _tn.c when _tn.p then _tsp.b - 1 when _tn.s is not null then _tn.s else _tsp.b end, "
            f"(_tn.c is null and not _tn.p and _tn.s is null) from _tsp cross join lateral (select {c} as c, {PAREN('_tsp.a', '_tsp.b')} as p, {s} as s) _tn "
            f"where not _tsp.d) select array[_tsp.a, _tsp.b] from _tsp where _tsp.d)")


def UNIT(a, b):
    """lado de comparação → jsonb {t:LISTALIT|EXPR|LIT|COL|JSON|TUPLA|LISTA, ...}"""
    return f"""(select case
   when _uu.b1 - _uu.a1 >= 4 and e.lit[_uu.a1] and e.tok[_uu.a1 + 1] = '::' and '[' = any(e.tok[_uu.a1 + 2:_uu.b1 - 1]) and {ISTYPE('_uu.a1 + 2', '_uu.b1')}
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
     then jsonb_build_object('t', 'TUPLA', 'p', {SPLITC('_uu.a + 1', '_uu.b - 1')})
   when e.kwv[_uu.a] = 'row' and _uu.b - _uu.a >= 3 and e.tok[_uu.a + 1] = '(' and e.mt[_uu.a + 1] = _uu.b - 1
     then jsonb_build_object('t', 'TUPLA', 'p', {SPLITC('_uu.a + 2', '_uu.b - 1')})
   when e.kwv[_uu.a] = 'array' and e.tok[_uu.a + 1] = '[' and e.mt[_uu.a + 1] = _uu.b - 1 then jsonb_build_object('t', 'LISTA', 'x', _uu.a + 2, 'y', _uu.b - 1)
   else jsonb_build_object('t', 'EXPR', 'x', _uu.a, 'y', _uu.b) end
 from (select _uq.p1[1] as a1, _uq.p1[2] as b1, _uq.p2[1] as a, _uq.p2[2] as b from (select {STRIPP(a, b)} as p1, {STRIP(a, b)} as p2) _uq) _uu)"""


def ARGS(a, b):
    """args → jsonb [[x, y, nome|null], ...] (nome tira 'x =>'; VARIADIC pulado)"""
    return f"""(select coalesce(jsonb_agg(jsonb_build_array(_av.x2 + case when e.kwv[_av.x2] = 'variadic' and _av.x2 < _av.y then 1 else 0 end, _av.y, _av.nm)
                order by _av.y), '[]'::jsonb)
  from (select _as.y, _as.nm, case when _as.nm is not null then _as.x + 2 else _as.x end as x2
        from (select (_ap.v ->> 0)::int as x, (_ap.v ->> 1)::int as y,
                     case when (_ap.v ->> 1)::int - (_ap.v ->> 0)::int >= 2 and e.isid[(_ap.v ->> 0)::int] and e.tok[(_ap.v ->> 0)::int + 1] in ('=>', ':=')
                          then e.low[(_ap.v ->> 0)::int] end as nm
              from jsonb_array_elements({SPLITC(a, b)}) _ap(v)) _as) _av
  where ({a}) <> ({b}))"""


def CMP(a, b):
    """cmp_split → jsonb {op, la, lb, ra, rb} ou null"""
    return f"""(select jsonb_build_object('op', _mc.i, 'la', ({a}),
            'lb', case when e.low[_mc.i] in ('like', 'ilike', 'in') and _mc.i > ({a}) and e.kwv[_mc.i - 1] = 'not' then _mc.i - 1 else _mc.i end,
            'ra', _mc.i + 1, 'rb', ({b}))
   from (select min(g) as i from {TOPS(a, b)}
         and ((e.tipo[g] = 'operador' and e.low[g] in ({lst(CMPOPS)})) or (e.tipo[g] = 'identificador' and e.low[g] in ('like', 'ilike', 'in', 'similar')))) _mc
   where _mc.i is not null)"""


def PREVOP(a, i):
    return f"(case when e.pnp[{i}] >= ({a}) and e.tipo[e.pnp[{i}]] = 'operador' then e.tok[e.pnp[{i}]] end)"


def CASEEND(i, b):
    return (f"(select coalesce(min(_ez.g) filter (where e.kwv[_ez.g] = 'end' and _ez.d = 0), ({b}) - 1) from (select g, "
            f"sum(case when e.kwv[g] = 'case' then 1 when e.kwv[g] = 'end' then -1 else 0 end) over (order by g) as d "
            f"from {TOPS(i, b)}) _ez)")


def CONJ(a, b):
    """conjuncts → jsonb [[x,y],...]"""
    btw = (f"(select coalesce(array_remove(array_agg((select min(h) from {TOPS('_cs.a2', '_cs.b2', 'h')} and h > g and e.kwv[h] = 'and')), null), '{{}}'::int[]) "
           f"from {TOPS('_cs.a2', '_cs.b2')} and e.kwv[g] = 'between')")
    parts = SPLIT('_cs.a2', '_cs.b2', "e.kwv[g] in ('and', 'or') and not (g = any(_cbt.v))")
    return f"""(with recursive _cc(a, b, o, d) as (
    select ({a})::int, ({b})::int, array[]::int[], false
    union all
    select _cn.a, _cn.b, _cc.o || _cn.o, _cn.d from _cc cross join lateral (
      select _cr.* from (select _cq.p[1] as a2, _cq.p[2] as b2 from (select {STRIPP('_cc.a', '_cc.b')} as p) _cq) _cs
      cross join lateral (select {btw} as v) _cbt
      cross join lateral (select {parts} as ps) _cpt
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
                             (((_cw0.x, _cs.b2) <> (_cc.a, _cc.b) and (_cw0.x, _cs.b2) <> (_cs.a2, _cs.b2)) or {PAREN('_cw0.x', '_cs.b2')}) as cnd
                      from (select (select min(h) from generate_series(_cs.a2, _cs.b2) h where h = _cs.b2 or e.kwv[h] is distinct from 'not') as x) _cw0) _cv
                cross join lateral (select {STRIPP('_cv.x', '_cv.y')} as p) _csp2) _cy) _cz
        where jsonb_array_length(_cpt.ps) = 1
      ) _cr
    ) _cn where not _cc.d)
  select coalesce(jsonb_agg(jsonb_build_array(_cc.a, _cc.b) order by _cc.o), '[]'::jsonb) from _cc where _cc.d)"""


def DISJ(a, b):
    """disjuncts → jsonb [[x,y],...]"""
    parts = SPLIT('_ds.a2', '_ds.b2', "e.kwv[g] = 'or'")
    return f"""(with recursive _dc(a, b, o, d) as (
    select ({a})::int, ({b})::int, array[]::int[], false
    union all
    select _dn.a, _dn.b, _dc.o || _dn.o, _dn.d from _dc cross join lateral (
      select _dr.* from (select _dq.p[1] as a2, _dq.p[2] as b2 from (select {STRIPP('_dc.a', '_dc.b')} as p) _dq) _ds
      cross join lateral (select {parts} as ps) _dpt
      cross join lateral (
        select (_dx.v ->> 0)::int as a, (_dx.v ->> 1)::int as b, _dx.n::int as o, false as d
        from jsonb_array_elements(_dpt.ps) with ordinality _dx(v, n) where jsonb_array_length(_dpt.ps) > 1
        union all select _dc.a, _dc.b, 0, true where jsonb_array_length(_dpt.ps) = 1) _dr
    ) _dn where not _dc.d)
  select coalesce(jsonb_agg(jsonb_build_array(_dc.a, _dc.b) order by _dc.o), '[]'::jsonb) from _dc where _dc.d)"""


def CHAINFUN(a, b):
    """abridor o da cadeia concat/concat_ws/format que fecha [a,b) ou null"""
    return (f"(case when ({b}) - ({a}) >= 3 and e.tok[({b}) - 1] = ')' and e.mt[({b}) - 1] is not null "
            f"and e.fn[e.mt[({b}) - 1]] in ({lst(R8_FUN)}) and (e.mt[({b}) - 1] - ({a}) = 1 or (e.mt[({b}) - 1] - ({a}) = 3 and e.tok[({a}) + 1] = '.')) "
            f"then e.mt[({b}) - 1] end)")


def CHAIN(a, b):
    """chain_lits → jsonb {l:[...], i:[[x,y],...]} ou null"""
    ops = SPLIT('_hc.a', '_hc.b', "e.tok[g] = '||'")
    return f"""(with recursive _hc(a, b, o, st) as (
    select _hq.p[1], _hq.p[2], array[]::int[], 'n'::text from (select {STRIP(a, b)} as p) _hq
    union all
    select _hn.a, _hn.b, _hc.o || _hn.o, _hn.st from _hc cross join lateral (
      select _hr.* from (select {ops} as ps) _hop
      cross join lateral (select case when jsonb_array_length(_hop.ps) = 1 then {CHAINFUN('_hc.a', '_hc.b')} end as cf) _hf
      cross join lateral (
        select _hc.a, _hc.b, 0 as o, case when cardinality(_hc.o) = 0 then 'x' when _hc.a < _hc.b then 'i' else 'z' end as st
        where jsonb_array_length(_hop.ps) = 1 and _hf.cf is null
        union all
        select _hz.p[1], _hz.p[2], _hx.n::int, case when _hz.p[2] - _hz.p[1] = 1 and e.lit[_hz.p[1]] then 'l' else 'n' end
        from jsonb_array_elements(case when jsonb_array_length(_hop.ps) > 1 then _hop.ps
                                       when _hf.cf is not null then {ARGS('_hf.cf + 1', '_hc.b - 1')} end) with ordinality _hx(v, n)
        cross join lateral (select {STRIP("(_hx.v ->> 0)::int", "(_hx.v ->> 1)::int")} as p) _hz
      ) _hr
    ) _hn where _hc.st = 'n')
  select case when bool_or(_hc.st = 'x') then null else jsonb_build_object(
           'l', coalesce(jsonb_agg(_hc.a order by _hc.o) filter (where _hc.st = 'l'), '[]'::jsonb),
           'i', coalesce(jsonb_agg(jsonb_build_array(_hc.a, _hc.b) order by _hc.o) filter (where _hc.st = 'i'), '[]'::jsonb)) end
  from _hc where _hc.st in ('x', 'l', 'i'))"""


def TOPCQ(a, b):
    """tokens de topo fora de CASE…END (topc): subconsulta com coluna g"""
    return (f"(select _kz.g from (select _ky.g, coalesce(lag(_ky.d) over (order by _ky.g), 0) as db from (select _kx.g, "
            f"_kx.s - least(0, min(_kx.s) over (order by _kx.g rows unbounded preceding)) as d from (select g, "
            f"sum(case when e.kwv[g] = 'case' then 1 when e.kwv[g] = 'end' then -1 else 0 end) over (order by g rows unbounded preceding) as s "
            f"from {TOPS(a, b)}) _kx) _ky) _kz where _kz.db = 0 and e.kwv[_kz.g] is distinct from 'case')")


def UNITS(parts):
    return (f"(select coalesce(jsonb_agg({UNIT('(_np.v ->> 0)::int', '(_np.v ->> 1)::int')} order by _np.n), '[]'::jsonb) "
            f"from jsonb_array_elements({parts}) with ordinality _np(v, n))")


def STRIPCAST(a, b):
    return (f"(select case when _xq.c0 > ({a}) and {ISTYPE('_xq.c0 + 1', b)} then array[({a}), _xq.c0] else array[({a}), ({b})] end "
            f"from (select max(g) as c0 from {TOPS(a, b)} and e.tok[g] = '::') _xq)")


def INROWS(a, b, n):
    """in_rows → jsonb [[[x,y],...], ...]"""
    return f"""(select case when not coalesce(e.tok[_rs.a] = '(' and e.mt[_rs.a] = _rs.b - 1, false) then '[]'::jsonb
              when bool_or(_rr.rw is null) then case when count(*) = ({n}) then jsonb_build_array(jsonb_agg(_rr.v order by _rr.n))
                                                   else jsonb_agg(jsonb_build_array(_rr.v) order by _rr.n) end
              else jsonb_agg(_rr.rw order by _rr.n) end
  from (select _rq.p[1] as a, _rq.p[2] as b from (select {STRIP(a, b)} as p) _rq) _rs
  left join lateral (
    select _rx.v, _rx.n, case when coalesce(e.tok[_rc.p[1]] = '(' and e.mt[_rc.p[1]] = _rc.p[2] - 1, false) then {SPLITC('_rc.p[1] + 1', '_rc.p[2] - 1')} end as rw
    from jsonb_array_elements({SPLITC('_rs.a + 1', '_rs.b - 1')}) with ordinality _rx(v, n)
    cross join lateral (select {STRIPCAST("(_rx.v ->> 0)::int", "(_rx.v ->> 1)::int")} as p) _rc
    where coalesce(e.tok[_rs.a] = '(' and e.mt[_rs.a] = _rs.b - 1, false)) _rr on true
  group by _rs.a, _rs.b)"""


def R8SUF(a, b):
    return (f"(select case when {ANYTOP('_8q.p[1]', '_8q.p[2]', "e.tok[g] = '||'")} or {CHAINFUN('_8q.p[1]', '_8q.p[2]')} is not null "
            f"then '+R8' else '' end from (select {STRIP(a, b)} as p) _8q)")


def SUBQONLY(a, b):
    return (f"(select coalesce(e.tok[_9q.p[1]] = '(' and e.mt[_9q.p[1]] = _9q.p[2] - 1 and e.issq[_9q.p[1]], false) "
            f"from (select {STRIP(a, b)} as p) _9q)")


def COLINFO(u):
    return (f"(case {u} ->> 't' when 'COL' then jsonb_build_array(e.trig[({u} ->> 'i')::int], coalesce(e.pap[({u} ->> 'i')::int], 'DESCONHECIDO')) "
            f"when 'JSON' then jsonb_build_array(e.trig[({u} ->> 'i')::int], 'DESCONHECIDO') end)")


def CTMISS(u):
    """col_info registra contrato quando a coluna não tem PAPEL"""
    return f"({u} ->> 't' = 'COL' and e.pap[({u} ->> 'i')::int] is null)"


def UTRIG(u):
    """unit_trig: LIT com algum literal gatilho"""
    return (f"coalesce({u} ->> 't' = 'LIT' and exists (select 1 from jsonb_array_elements_text({u} -> 'l') z(v) "
            f"where e.trig[z.v::int]), false)")


# ---------------- construtores de saída (filhas e fatos)
def J(**kw):
    items = []
    for k, v in kw.items():
        items.append(f"'{k}', {v}")
    return 'jsonb_build_object(' + ', '.join(items) + ')'


def C(kind, o=None, a=None, b=None, j=None, rg=None, rc=None, rf=None, bnd=None):
    d = {'k': f"'{kind}'"}
    for k, v in (('o', o), ('a', a), ('b', b), ('j', j), ('rg', rg), ('rc', rc), ('rf', rf), ('bnd', bnd)):
        if v is not None: d[k] = v
    return 'jsonb_strip_nulls(' + J(**d) + ')'


def CX(kind, o=None, a=None, b=None, j=None, rg='w.rg', bnd=None):
    """filha que herda rC/rF da tarefa"""
    return C(kind, o, a, b, j, rg if rg != 'none' else None, 'w.rc', 'w.rf', bnd)


def F(kind, o=None, **j):
    d = {'k': f"'F:{kind}'"}
    if o is not None: d['o'] = o
    d['j'] = J(**j) if j else "'{}'::jsonb"
    return J(**d)


def PUT(o, i, dec, regra, ev="'-'"):
    return F('PUT', o, i=i, dec=f"'{dec}'", regra=regra, ev=ev)


def G9(motivo, o=None):
    return F('G9', o, m=f"'{motivo}'")


def AGG(rows, empty="'[]'::jsonb"):
    """rows: subconsulta com colunas (s1, s2, v) → jsonb array ordenado"""
    return f"(select coalesce(jsonb_agg(q.v order by q.s1, q.s2), {empty}) from ({rows}) q(s1, s2, v))"


def RET(c="'[]'::jsonb", f="'[]'::jsonb"):
    return f"jsonb_build_object('c', {c}, 'f', {f})"

from e3_macros import *
K = {}
A, B = 'w.a', 'w.b'
RID = 'to_jsonb(w.p)'
CLS_SEM_CASE = lst([c for c in CLAUSE if c != 'case'])

# ---- STMTS
K['STMTS'] = f"""(select {RET(f'''case when d.p2 is not null then {AGG(f"""
      select 1, 0, {C('CREATE', a='w.a', b='d.p1')} where w.a < d.p1
      union all select 2, 0, {C('STMTS', a='d.p1 + 1', b='d.p2')}
      union all select 3, 0, {C('STMTS', a='d.p2 + 1', b='w.b')} where d.p2 + 1 < w.b""")}
    else {AGG(f"""select z.x, 0, {C('STMT', o='2 * z.x', a='z.x', b='z.y')} from (select (v ->> 0)::int as x, (v ->> 1)::int as y
          from jsonb_array_elements({SPLIT(A, B, "e.tok[g] = ';'")}) v) z where z.x < z.y""")} end''')}
  from (select min(g) as p1, (array_agg(g order by g))[2] as p2 from generate_series(w.a, w.b - 1) g where e.tipo[g] = 'delim_funcao') d)"""

# ---- STMT
def one(x): return f"jsonb_build_array({x})"
K['STMT'] = f"""(select {RET(f'''case
   when z.w in ('perform', 'return') then case when w.a + 1 < w.b then {one(C('STMT', a='w.a + 1', b='w.b'))} else '[]'::jsonb end
   when z.w = 'execute' then {one(C('EXECUTE', a='w.a + 1', b='w.b'))}
   when z.w = 'raise' then {one(C('RAISE', a='w.a + 1', b='w.b'))}
   when z.w in ('if', 'elsif', 'while') then {one(C('BOOLROOT', a='w.a + 1', b='z.t'))}
        || case when z.t + 1 < w.b then {one(C('STMT', a='z.t + 1', b='w.b'))} else '[]'::jsonb end
   when z.w in ('else', 'begin', 'loop', 'then', 'declare') then case when w.a + 1 < w.b then {one(C('STMT', a='w.a + 1', b='w.b'))} else '[]'::jsonb end
   when z.w = 'end' then '[]'::jsonb
   when z.w = 'create' then {one(C('CREATE', a='w.a', b='w.b'))}
   when z.v is not null then {one(C('VALEXPR', a='z.v + 1', b='w.b', j=J(t='w.a')))}
   when z.w = 'insert' then {one(C('INSERT', a='w.a', b='w.b'))}
   when z.w = 'update' then {one(C('UPDATE', a='w.a', b='w.b'))}
   when z.w in ('select', 'with', 'values', 'delete') then {one(C('CLAUSES', a='w.a', b='w.b'))}
   when z.anycl then {one(C('CLAUSES', a='w.a', b='w.b'))}
   else {one(C('BOOLROOT', a='w.a', b='w.b'))} end''')}
  from (select y.*, (select min(tc.g) from {TOPCQ(A, B)} tc where (e.tok[tc.g] = ':=' or (e.tok[tc.g] = '=' and y.w is not distinct from 'default'))
                      and (y.c1 is null or tc.g < y.c1)) as v
        from (select e.kwv[w.a] as w,
                     case when e.kwv[w.a] in ('if', 'elsif', 'while') then {FIRSTTOP('w.a + 1', B, "e.kwv[g] in ('then', 'loop')", 'w.b')} end as t,
                     (select min(tc.g) from {TOPCQ(A, B)} tc where e.kwv[tc.g] in ({CLS_SEM_CASE}) and tc.g > w.a) as c1,
                     exists (select 1 from {TOPCQ(A, B)} tc where e.kwv[tc.g] in ({CLS_SEM_CASE})) as anycl) y) z)"""

# ---- CREATE (search_path preservado por R9 (e); literais de topo como grupo livre)
K['CREATE'] = f"""(select {RET(
    AGG(f"select g, 0, {C('GROUP', o='2 * g', j=J(at='jsonb_build_array(jsonb_build_array(g, g + 1))', fo='true'))} from {TOPS(A, B)} and e.lit[g] and not (g = any(sp.l))"),
    AGG(f"select l, 0, {PUT('0', 'l', 'PRESERVAR', "'R9'", "'(e)'")} from unnest(sp.l) l"))}
  from (select coalesce(array_agg(l order by l), '{{}}'::int[]) as l from (
          select r.s0, coalesce((select min(h) from generate_series(r.s0, w.b - 1) h where not (e.lit[h] or e.tok[h] = ',')), w.b) as r1
          from (select g + 1 + case when g + 1 < w.b and (e.kwv[g + 1] = 'to' or e.tok[g + 1] = '=') then 1 else 0 end as s0
                from {TOPS(A, B)} and e.kwv[g] = 'search_path' and g > w.a and e.kwv[g - 1] = 'set') r) rr
        cross join lateral generate_series(rr.s0, rr.r1 - 1) l where e.lit[l]) sp)"""

# ---- EXECUTE
K['EXECUTE'] = f"""(select {RET(
    AGG(f"""select 1, 0, {C('VALEXPR', a='w.a', b='x.e', j="'{}'::jsonb")}
            union all select 2, 0, {C('CLAUSES', a='x.e', b='w.b')} where x.e < w.b"""),
    AGG(f"""select l, 0, {F('G6C', m="'sql_dinamico_opaco'")} from unnest({LITS('w.a', 'x.e')}) l
            where e.frag[l] and not exists (select 1 from generate_subscripts(e.dki, 1) d where e.dki[d] <= e.kk[l] and e.kk[l] <= e.dkf[d])"""))}
  from (select {FIRSTTOP(A, B, "e.kwv[g] in ('using', 'into')", 'w.b')} as e) x)"""

# ---- RAISE
K['RAISE'] = f"""(select {RET(AGG(f"""
      select 0, 0, {C('GROUP', j=J(at=SPLITC('x.i', 'x.u'), fo='false'))} where x.i < x.u
      union all
      select 1, z.x, case when z.eq = z.x + 1 and e.isid[z.x] then {C('VALEXPR', a='z.eq + 1', b='z.y', j=J(t='z.x'))}
                         else {C('GROUP', j=J(at='jsonb_build_array(jsonb_build_array(z.x, z.y))', fo='false'))} end
      from (select p.x, p.y, {FIRSTTOP('p.x', 'p.y', "e.tok[g] in ('=', ':=')")} as eq
            from (select (v ->> 0)::int as x, (v ->> 1)::int as y from jsonb_array_elements({SPLITC('x.u + 1', 'w.b')}) v) p) z
      where x.u < w.b"""))}
  from (select y.i, {FIRSTTOP('y.i', B, "e.kwv[g] = 'using'", 'w.b')} as u
        from (select w.a + case when w.a < w.b and e.kwv[w.a] in ('exception', 'notice', 'warning', 'info', 'log', 'debug') then 1 else 0 end as i) y) x)"""

# ---- INSERT
ROWU_OR_BR = lambda cols, x, y: (f"case when {x} < {y} and e.tok[{x}] = '(' and e.mt[{x}] = {y} - 1 "
                                  f"then {C('ROWU', j=J(cols=cols, el=SPLITC(f'{x} + 1', f'{y} - 1'), regra=chr(39) + 'R3' + chr(39)))} "
                                  f"else {C('BOOLROOT', a=x, b=y)} end")
K['INSERT'] = f"""(select {RET(f'''case when x.v is not null then {AGG(f"""
      select 1, (p.v ->> 0)::int, {ROWU_OR_BR('x.cols', '(p.v ->> 0)::int', '(p.v ->> 1)::int')}
      from jsonb_array_elements({SPLITC('x.v + 1', 'x.e')}) p(v)
      union all select 2, 0, {C('CLAUSES', a='x.e', b='w.b')} where x.e < w.b""")}
    when x.sel is not null then {one(C('CLAUSES', a='x.sel', b='w.b'))} else '[]'::jsonb end''')}
  from (select y.*, case when y.v is not null then {FIRSTTOP('y.v + 1', B, "e.kwv[g] in ('returning', 'on')", 'w.b')} end as e,
               case when y.i0 is not null then (select case when bool_and((p.v ->> 1)::int - (p.v ->> 0)::int = 1 and e.isid[(p.v ->> 0)::int])
                                                            then jsonb_agg(jsonb_build_object('t', 'COL', 'i', (p.v ->> 0)::int) order by (p.v ->> 0)::int) end
                                                from jsonb_array_elements({SPLITC('y.i0 + 1', 'e.mt[y.i0]')}) p(v)) end as cols
        from (select {FIRSTTOP(A, B, f"e.tok[g] = '(' and e.mt[g] is not null and g > w.a and e.isid[g - 1] and coalesce(e.kwv[g - 1] not in ({lst(CLAUSE)}), true)")} as i0,
                     {FIRSTTOP(A, B, "e.kwv[g] = 'values'")} as v,
                     {FIRSTTOP(A, B, "e.kwv[g] in ('select', 'with')")} as sel) y) x)"""

# ---- UPDATE
K['UPDATE'] = f"""(select {RET(f'''case when x.st is null then case when e.kwv[w.a] = 'update' and w.a + 1 < w.b then {one(C('CLAUSES', a='w.a + 1', b='w.b'))} else '[]'::jsonb end
  else {AGG(f"""
      select 1, z.x, case
        when z.eq is null then {C('BOOLROOT', a='z.x', b='z.y')}
        when e.tok[z.x] = '(' and e.mt[z.x] = z.eq - 1 then
          case when e.tok[z.r0] = '(' and e.mt[z.r0] = z.y - 1
               then {C('ROWU', j=J(cols=f"(select jsonb_agg(jsonb_build_object('t', 'COL', 'i', (c.v ->> 0)::int) order by (c.v ->> 0)::int) from jsonb_array_elements({SPLITC('z.x + 1', 'z.eq - 1')}) c(v))",
                                    el=SPLITC('z.r0 + 1', 'z.y - 1'), regra="'R3'"))}
               else {C('BOOLROOT', a='z.eq + 1', b='z.y')} end
        else {C('VALEXPR', a='z.eq + 1', b='z.y', j=J(t='(select max(h) from generate_series(z.x, z.eq - 1) h where e.isid[h])'))} end
      from (select p.*, p.eq + 1 + case when e.kwv[p.eq + 1] = 'row' then 1 else 0 end as r0
            from (select (v ->> 0)::int as x, (v ->> 1)::int as y, {FIRSTTOP("(v ->> 0)::int", "(v ->> 1)::int", "e.tok[g] = '='")} as eq
                  from jsonb_array_elements({SPLITC('x.st + 1', 'x.e')}) v) p) z
      union all select 2, 0, {C('CLAUSES', a='x.e', b='w.b')} where x.e < w.b""")} end''')}
  from (select y.st, case when y.st is not null then {FIRSTTOP('y.st + 1', B, "e.kwv[g] in ('where', 'from', 'returning')", 'w.b')} end as e
        from (select {FIRSTTOP(A, B, "e.kwv[g] = 'set'")} as st) y) x)"""

# ---- CLAUSES
LISTA_W = lst(['where', 'having', 'on', 'when', 'if', 'elsif', 'while', 'then', 'else', 'returning', 'using', 'group', 'order',
               'limit', 'offset', 'from', 'join', 'into'])
K['CLAUSES'] = f"""(select {RET(AGG(f"""
   select m.c, (p.v ->> 0)::int,
     case when m.w = 'select' then {C('BOOLROOT', a="(p.v ->> 0)::int", b=FIRSTTOP("(p.v ->> 0)::int", "(p.v ->> 1)::int", "e.kwv[g] = 'as'", "(p.v ->> 1)::int"))}
          when m.w = 'values' then {ROWU_OR_BR("'null'::jsonb", '(p.v ->> 0)::int', '(p.v ->> 1)::int')}
          else {C('BOOLROOT', a="(p.v ->> 0)::int", b="(p.v ->> 1)::int")} end
   from mk m cross join lateral jsonb_array_elements({SPLITC('m.x2', 'm.e')}) p(v)
   where m.w in ('select', 'values', {LISTA_W})
   union all
   select m.c, 0, case m.w when 'insert' then {C('INSERT', a='m.c', b='m.e')} when 'update' then {C('UPDATE', a='m.c', b='m.e')}
                           when 'execute' then {C('EXECUTE', a='m.x', b='m.e')} else {C('BOOLROOT', a='m.x', b='m.e')} end
   from mk m where m.w in ('insert', 'update', 'execute') or (m.w is null or m.w not in ('select', 'values', {LISTA_W})) and m.x < m.e"""
   ).replace('from mk m', f"""from (select k.c, k.e, k.w, k.x, k.x + case when k.w = 'select' and k.x < k.e and e.kwv[k.x] = 'distinct' then 1 else 0 end as x2
        from (select j.c, j.e, e.kwv[j.c] as w, j.c + case when e.kwv[j.c] in ({lst(CLAUSE)}) then 1 else 0 end as x
              from (select i.g as c, coalesce(lead(i.g) over (order by i.g), w.b) as e
                    from {TOPCQ(A, B)} i where (e.kwv[i.g] in ({CLS_SEM_CASE})) or i.g = w.a) j) k) m"""))})"""

# ---- BOOLROOT
K['BOOLROOT'] = f"""(select {RET(AGG(f"""select d.n, 0, {C('GROUP', j=J(at=CONJ("(d.v ->> 0)::int", "(d.v ->> 1)::int"), fo='false'))}
   from jsonb_array_elements({DISJ(A, B)}) with ordinality d(v, n) where w.a < w.b"""))})"""

# ---- GROUP (R4 no grupo AND maximal): átomos sem comparação viram RANGE + WALK; com comparação, ATOMC
K['GROUP'] = f"""(select {RET(
    AGG(f"""select z.n, 0, case when z.c is null then {C('WALK', o='2 * (z.n - 1)', a='z.x', b='z.y', rc=RID, rf=RID)}
                       else {C('ATOMC', o='2 * (z.n - 1)', j=J(L='z.l', R='z.r', op="(z.c ->> 'op')::int"), rg=RID, rc=RID, rf=RID)} end
            from gz z"""),
    AGG(f"""select z.n, 0, {F('GU', '2 * (z.n - 1)', r=RID, u="jsonb_build_object('t', 'RANGE', 'x', z.x, 'y', z.y)")} from gz z where z.c is null
            union all select 1e9, 0, {F('RES', str(INF), r=RID, regra="'R4'")}"""))}
  from (select 1) d0)""".replace('from gz z', f"""from (
    select a.n, a.x, a.y, a.c, a.l,
           case when a.opt = 'in' and a.l ->> 't' = 'TUPLA' then jsonb_build_object('t', 'ROWS', 'r', {INROWS('a.rr', "(a.c ->> 'rb')::int", "jsonb_array_length(a.l -> 'p')")})
                when e.kwv[(a.c ->> 'ra')::int] in ('any', 'all', 'some') and (a.r1 ->> 't' in ('LISTA', 'LISTALIT') or (a.r1 ->> 't' = 'LIT' and jsonb_array_length(a.r1 -> 'l') = 1))
                  then jsonb_build_object('t', 'ANYLISTA', 'u', a.r1)
                else a.r1 end as r
    from (select b.*, case when b.opt = 'in' and b.r0 ->> 't' = 'TUPLA' then jsonb_build_object('t', 'INLISTA', 'p', b.r0 -> 'p') else b.r0 end as r1
          from (select c.*, case when c.c is not null then {UNIT("(c.c ->> 'la')::int", "(c.c ->> 'lb')::int")} end as l,
                       case when c.c is not null then {UNIT('c.rr', "(c.c ->> 'rb')::int")} end as r0
                from (select c0.*, e.low[(c0.c ->> 'op')::int] as opt,
                             (c0.c ->> 'ra')::int + case when (c0.c ->> 'ra')::int < (c0.c ->> 'rb')::int and e.kwv[(c0.c ->> 'ra')::int] in ('any', 'all', 'some') then 1 else 0 end as rr
                      from (select t.n, (t.v ->> 0)::int as x, (t.v ->> 1)::int as y,
                                   case when (w.j ->> 'fo')::boolean then null else {CMP("(t.v ->> 0)::int", "(t.v ->> 1)::int")} end as c
                            from jsonb_array_elements(w.j -> 'at') with ordinality t(v, n)) c0) c) b) a) z""")

# ---- ATOMC
K['ATOMC'] = f"""(select {RET(f'''case
   when x.lt = 'TUPLA' and x.rt = 'ROWS' then {AGG(f"select r.n, 0, {C('ROWU', j=J(cols='x.cu', el='r.v', regra=chr(39)+'R3'+chr(39)))} from jsonb_array_elements(x.r -> 'r') with ordinality r(v, n)")}
   when x.lt = 'TUPLA' and x.rt = 'TUPLA' then case when (select bool_and(u ->> 't' in ('COL', 'JSON')) from jsonb_array_elements(x.ru) u)
        then {one(C('ROWU', j=J(cols='x.ru', el="x.l -> 'p'", regra="'R3'")))} else {one(C('ROWU', j=J(cols='x.cu', el="x.r -> 'p'", regra="'R3'")))} end
   when x.lt = 'TUPLA' and x.rt = 'INLISTA' then {AGG(f"""select r.n, 0, {C('ROWU', j=J(cols='x.cu', el='r.v', regra=chr(39)+'R3'+chr(39)))}
        from jsonb_array_elements((select case when jsonb_array_length(q.rows2) = 1 and jsonb_array_length(q.rows2 -> 0) = 1 and jsonb_array_length(x.cu) > 1
                                              then jsonb_build_array(x.r -> 'p') else q.rows2 end
                                   from (select coalesce(jsonb_agg(case when s.u ->> 't' = 'TUPLA' then s.u -> 'p' else jsonb_build_array(s.v) end order by s.n), '[]'::jsonb) as rows2
                                         from (select p.v, p.n, {UNIT("(p.v ->> 0)::int", "(p.v ->> 1)::int")} as u
                                               from jsonb_array_elements(x.r -> 'p') with ordinality p(v, n)) s) q)) with ordinality r(v, n)""")}
   when x.rt in ('INLISTA', 'ANYLISTA') or x.lt in ('INLISTA', 'ANYLISTA') then (select {one(C('LISTA', j=J(L='y.bb', ev='y.ev', colu='y.aa', sens="coalesce((y.info ->> 0)::boolean, false)"), rg='w.rg', rc='w.rc', rf='w.rf'))}
        || case when y.aa ->> 't' not in ('COL', 'JSON') then {one(C('SIDE', j=J(U='y.aa'), rg='w.rg', rc='w.rc', rf='w.rf'))} else '[]'::jsonb end
        from (select v.*, case when not (v.info ->> 0)::boolean and v.info ->> 1 = 'CHAVE' then 'E2' when not (v.info ->> 0)::boolean and v.info ->> 1 = 'CLASSIFICADOR' then 'A' end as ev
              from (select u.aa, u.bb, {COLINFO('u.aa')} as info from (select case when x.rt in ('INLISTA', 'ANYLISTA') then x.l else x.r end as aa,
                                                                        case when x.rt in ('INLISTA', 'ANYLISTA') then x.r else x.l end as bb) u) v) y)
   else jsonb_build_array({C('SIDE', o='2', j=J(U='x.l', info=COLINFO('x.r')), rg='w.rg', rc='w.rc', rf='w.rf')},
                          {C('SIDE', o='4', j=J(U='x.r', info=COLINFO('x.l')), rg='w.rg', rc='w.rc', rf='w.rf')}) end''',
  f'''case
   when x.lt = 'TUPLA' and x.rt in ('ROWS', 'TUPLA', 'INLISTA') then '[]'::jsonb
   when x.rt in ('INLISTA', 'ANYLISTA') then case when {CTMISS('x.l')} then jsonb_build_array({F('CT')}) else '[]'::jsonb end
   when x.lt in ('INLISTA', 'ANYLISTA') then case when {CTMISS('x.r')} then jsonb_build_array({F('CT')}) else '[]'::jsonb end
   else {AGG(f"""select 1, 0, {F('CT')} where {CTMISS('x.l')} union all select 2, 0, {F('CT')} where {CTMISS('x.r')}
                 union all select 3, 0, {PUT('0', "(x.l ->> 'i')::int", 'PRESERVAR', "'R1'", "'(b)'")} where x.lt = 'JSON'
                 union all select 4, 0, {PUT('0', "(x.r ->> 'i')::int", 'PRESERVAR', "'R1'", "'(b)'")} where x.rt = 'JSON'""")} end''')}
  from (select y.*, case when y.lt = 'TUPLA' and y.rt in ('ROWS', 'TUPLA', 'INLISTA') then {UNITS("y.l -> 'p'")} end as cu,
               case when y.lt = 'TUPLA' and y.rt = 'TUPLA' then {UNITS("y.r -> 'p'")} end as ru
        from (select w.j -> 'L' as l, w.j -> 'R' as r, w.j -> 'L' ->> 't' as lt, w.j -> 'R' ->> 't' as rt) y) x)"""

# ---- SIDE
K['SIDE'] = f"""(select {RET(f'''case
   when x.t in ('COL', 'JSON') then '[]'::jsonb
   when x.sens and x.t in ('EXPR', 'TUPLA') then {AGG(f"select r.n, 0, {C('MASKR', o='2 * r.n', a='r.x', b='r.y', j=J(regra=chr(39)+'R2'+chr(39)+' || ' + R8SUF('r.x', 'r.y')))} from rs r")}
   when x.sens and x.t = 'LISTA' then {one(C('MASKR', a="(x.u ->> 'x')::int", b="(x.u ->> 'y')::int", j=J(regra="'R2'")))}
   when x.sens then '[]'::jsonb
   when x.t = 'LIT' then '[]'::jsonb
   when x.t in ('LISTA', 'LISTALIT') then {one(C('LISTA', j=J(L="jsonb_build_object('t', 'ANYLISTA', 'u', x.u)", sens='false'), rg='w.rg', rc='w.rc', rf='w.rf'))}
   when x.t = 'EXPR' and x.ch is not null then {AGG(f"select (i.v ->> 0)::int, 0, {C('WALK', o="2 * (i.v ->> 0)::int", a="(i.v ->> 0)::int", b="(i.v ->> 1)::int", rc='w.rc', rf='w.rf')} from jsonb_array_elements(x.ch -> 'i') i(v)")}
   when x.t = 'EXPR' then {one(C('WALK', o='0', a="(x.u ->> 'x')::int", b="(x.u ->> 'y')::int", rc='w.rc', rf='w.rf', bnd='x.info'))}
   when x.t = 'TUPLA' then {AGG(f"select (i.v ->> 0)::int, 0, {C('WALK', o="2 * (i.v ->> 0)::int", a="(i.v ->> 0)::int", b="(i.v ->> 1)::int", rc='w.rc', rf='w.rf')} from jsonb_array_elements(x.u -> 'p') i(v)")}
   else '[]'::jsonb end''',
  f'''case
   when x.t in ('COL', 'JSON') then '[]'::jsonb
   when x.sens and x.t = 'LIT' then {AGG(f"select 1, (l.v)::int, {PUT('0', 'l.v::int', 'MASCARAR', "'R2'")} from jsonb_array_elements_text(x.u -> 'l') l(v) union all select 2, 0, {F('GU', r='w.rg', u='x.u', info='x.info')}")}
   when x.sens and x.t in ('EXPR', 'TUPLA') then {AGG(f"select r.n, 0, {F('GU', r='w.rg', u="jsonb_build_object('t', 'RANGE', 'x', r.x, 'y', r.y)", info='x.info')} from rs r")}
   when x.sens and x.t = 'LISTALIT' then jsonb_build_array({PUT('0', "(x.u ->> 'i')::int", 'MASCARAR', "'R2'")})
   when x.sens then '[]'::jsonb
   when x.t = 'LIT' then jsonb_build_array({F('GU', r='w.rg', u='x.u', info='x.info')})
        || case when {UTRIG('x.u')} then jsonb_build_array({F('TR', r='w.rf', u='x.u', info='x.info')}) else '[]'::jsonb end
   when x.t = 'EXPR' and x.ch is not null then {AGG(f"""select l.n, 0, {F('GU', '-2', r='w.rg', u="jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(l.v::int))", info='x.info')}
          from jsonb_array_elements_text(x.ch -> 'l') with ordinality l(v, n)
          union all select l.n, 1, {F('TR', '-2', r='w.rf', u="jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(l.v::int))", info='x.info')}
          from jsonb_array_elements_text(x.ch -> 'l') with ordinality l(v, n) where e.trig[l.v::int]
          union all select 1e9, (i.v ->> 0)::int, {F('GU', "2 * (i.v ->> 0)::int", r='w.rg', u="jsonb_build_object('t', 'RANGE', 'x', (i.v ->> 0)::int, 'y', (i.v ->> 1)::int)", info='x.info')}
          from jsonb_array_elements(x.ch -> 'i') i(v)""")}
   when x.t = 'EXPR' then jsonb_build_array({F('GU', r='w.rg', u="jsonb_build_object('t', 'RANGE', 'x', (x.u ->> 'x')::int, 'y', (x.u ->> 'y')::int)", info='x.info')})
   else '[]'::jsonb end''')}
  from (select y.*, case when not y.sens and y.t = 'EXPR' then {CHAIN("(y.u ->> 'x')::int", "(y.u ->> 'y')::int")} end as ch
        from (select w.j -> 'U' as u, w.j -> 'U' ->> 't' as t, w.j -> 'info' as info, coalesce((w.j -> 'info' ->> 0)::boolean, false) as sens) y) x)""".replace(
    'from rs r', """from (select 1::bigint as n, (x.u ->> 'x')::int as x, (x.u ->> 'y')::int as y where x.t = 'EXPR'
                       union all select p.n, (p.v ->> 0)::int, (p.v ->> 1)::int from jsonb_array_elements(x.u -> 'p') with ordinality p(v, n) where x.t = 'TUPLA') r""")

# ---- MASKR (máscara herdada; para em subconsulta; chave de construtor R1 por (b))
R1C = lst(R1_CONS + ['set_config'])
STEP_MASKR = f"""(with recursive st(i) as (select w.a union all
      select case when e.tok[st.i] = '(' and e.mt[st.i] < w.b and (e.issq[st.i] or e.fn[st.i] in ({R1C})) then e.mt[st.i] + 1 else st.i + 1 end
      from st where st.i < w.b) select coalesce(array_agg(st.i), '{{}}'::int[]) from st where st.i < w.b)"""
KEYARG = (f"((e.fn[s.i] in ({lst(R1_CONS)}) and (ar.n - 1) % 2 = 0) or (e.fn[s.i] = 'set_config' and "
          f"(ar.v ->> 2 = 'setting_name' or (ar.v ->> 2 is null and ar.n = 1))))")
R1ARGS = f"(select s.i, ar.v, ar.n from unnest(st.r) s(i) cross join lateral jsonb_array_elements({ARGS('s.i + 1', 'e.mt[s.i]')}) with ordinality ar(v, n) where e.tok[s.i] = '(' and e.mt[s.i] < w.b and not e.issq[s.i] and e.fn[s.i] in ({R1C}))"
K['MASKR'] = f"""(select {RET(
    AGG(f"""select s.i, 0, {C('STMTS', o='2 * s.i', a='s.i + 1', b='e.mt[s.i]')} from unnest(st.r) s(i) where e.tok[s.i] = '(' and e.mt[s.i] < w.b and e.issq[s.i]
            union all select (z.v ->> 0)::int, 0, {C('MASKR', o="2 * (z.v ->> 0)::int", a="(z.v ->> 0)::int", b="(z.v ->> 1)::int", j=J(regra="w.j -> 'regra'"))}
            from {R1ARGS} z where not {KEYARG.replace('s.i', 'z.i').replace('ar.', 'z.')}"""),
    AGG(f"""select l, 0, {PUT('2 * l', 'l', 'PRESERVAR', "'R1'", "'(b)'")}
            from {R1ARGS} z cross join lateral unnest({LITS("(z.v ->> 0)::int", "(z.v ->> 1)::int")}) l where {KEYARG.replace('s.i', 'z.i').replace('ar.', 'z.')}
            union all select s.i, 0, {PUT('2 * s.i', 's.i', 'MASCARAR', "w.j ->> 'regra'")} from unnest(st.r) s(i) where e.lit[s.i]"""))}
  from (select {STEP_MASKR} as r) st)"""

# ---- WALK (percurso de expressão sem comparação de topo)
JK = lst(JSONKEYOPS)
STEP_WALK = f"""(with recursive st(i) as (select sp.a union all
      select case
        when e.tok[st.i] = '(' and e.mt[st.i] < sp.b then e.mt[st.i] + 1
        when e.kwv[st.i] = 'array' and st.i + 1 < sp.b and e.tok[st.i + 1] = '[' and e.mt[st.i + 1] is not null then e.mt[st.i + 1] + 1
        when e.kwv[st.i] = 'case' then {CASEEND('st.i', 'sp.b')} + 1
        when e.lit[st.i] and st.i + 1 < sp.b and e.tok[st.i + 1] = '::' and lc.ee is not null then lc.ee
        else st.i + 1 end
      from st cross join lateral (select case when e.lit[st.i] and st.i + 1 < sp.b and e.tok[st.i + 1] = '::' then
          (select case when '[' = any(e.tok[st.i + 2:q.ee - 1]) then q.ee end from
            (select coalesce(min(h), sp.b) as ee from generate_series(st.i + 2, sp.b - 1) h where not (e.isid[h] or e.tok[h] in ('[', ']'))) q) end as ee) lc
      where st.i < sp.b) select coalesce(array_agg(st.i), '{{}}'::int[]) from st where st.i < sp.b)"""
EV_WALK = f"""(select s.i,
     case when e.tok[s.i] = '(' and e.mt[s.i] < sp.b then
            case when e.issq[s.i] then 'SQ' when e.fn[s.i] is not null then 'CALL'
                 when (s.i > sp.a and e.kwv[s.i - 1] = 'row') or e.hascm[s.i] then 'ROW' else 'PAR' end
          when e.kwv[s.i] = 'array' and s.i + 1 < sp.b and e.tok[s.i + 1] = '[' and e.mt[s.i + 1] is not null then 'ARR'
          when e.kwv[s.i] = 'case' then 'CASE'
          when e.lit[s.i] and s.i + 1 < sp.b and e.tok[s.i + 1] = '::' and coalesce((select '[' = any(e.tok[s.i + 2:q.ee - 1]) from
            (select coalesce(min(h), sp.b) as ee from generate_series(s.i + 2, sp.b - 1) h where not (e.isid[h] or e.tok[h] in ('[', ']'))) q), false) then 'LCAST'
          when e.lit[s.i] then 'LIT' end as ev,
     {PREVOP('sp.a', 's.i')} as prev
   from unnest(st.r) s(i))"""
E1EV = f"case when v.prev in ({JK}) then 'E1' end"
K['WALK'] = f"""(select {RET(
    AGG(f"""select v.i, 0, case v.ev
              when 'SQ' then {C('STMTS', o='2 * v.i', a='v.i + 1', b='e.mt[v.i]')}
              when 'CALL' then {CX('CALL', o='2 * v.i', a='v.i', b='e.mt[v.i]', j=J(q='e.fq[v.i]', n='e.fn[v.i]'), rg='none')}
              when 'ROW' then {C('ROWU', o='2 * v.i', j=J(el=SPLITC('v.i + 1', 'e.mt[v.i]'), regra="'R3'"))}
              when 'ARR' then {CX('LISTA', o='2 * v.i', j=J(L="jsonb_build_object('t', 'ANYLISTA', 'u', jsonb_build_object('t', 'LISTA', 'x', v.i + 2, 'y', e.mt[v.i + 1]))", ev=E1EV, sens='false'), rg='w.rc')}
              when 'LCAST' then {CX('LISTA', o='2 * v.i', j=J(L="jsonb_build_object('t', 'ANYLISTA', 'u', jsonb_build_object('t', 'LISTALIT', 'i', v.i))", ev=E1EV, sens='false'), rg='w.rc')}
              when 'CASE' then {CX('CASE', o='2 * v.i', a='v.i', b=CASEEND('v.i', 'sp.b'), rg='none')} end
            from {EV_WALK} v where v.ev in ('SQ', 'CALL', 'ROW', 'ARR', 'LCAST', 'CASE')
            union all
            select v.i, 0, {CX('WALK', o='2 * v.i', a='v.i + 1', b='e.mt[v.i]', rg='none', bnd='w.bnd')}
            from {EV_WALK} v cross join lateral (select {CONJ('v.i + 1', 'e.mt[v.i]')} as sub) c
            where v.ev = 'PAR' and not (jsonb_array_length(c.sub) > 1 or {CMP('v.i + 1', 'e.mt[v.i]')} is not null)
            union all
            select v.i, (sb.v ->> 0)::int, case when sb.c is null then {CX('WALK', o="2 * (sb.v ->> 0)::int", a="(sb.v ->> 0)::int", b="(sb.v ->> 1)::int", rg='none')}
                 else {CX('ATOMC', o="2 * (sb.v ->> 0)::int", j=J(L=UNIT("(sb.c ->> 'la')::int", "(sb.c ->> 'lb')::int"), R=UNIT("(sb.c ->> 'ra')::int", "(sb.c ->> 'rb')::int"), op="(sb.c ->> 'op')::int"), rg='w.rc')} end
            from {EV_WALK} v cross join lateral (select {CONJ('v.i + 1', 'e.mt[v.i]')} as sub) c
            cross join lateral (select x.v, {CMP("(x.v ->> 0)::int", "(x.v ->> 1)::int")} as c from jsonb_array_elements(c.sub) x(v)) sb
            where v.ev = 'PAR' and (jsonb_array_length(c.sub) > 1 or {CMP('v.i + 1', 'e.mt[v.i]')} is not null)"""),
    AGG(f"""select v.i, 0, case when v.prev in ({JK}) then {PUT('2 * v.i', 'v.i', 'PRESERVAR', "'R6'", "'(d)'")}
                                else {PUT('2 * v.i', 'v.i', 'PRESERVAR', "'R1'", "'(b)'")} end
            from {EV_WALK} v where v.ev = 'LIT' and v.prev in ({JK}, '->', '->>')
            union all
            select v.i, 1, case when w.bnd is not null then {F('GU', '2 * v.i', r='w.rc', u="jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(v.i))", info='w.bnd')}
                                else {F('FL', '2 * v.i', r='w.rf', i='v.i')} end
            from {EV_WALK} v where v.ev = 'LIT' and (v.prev is null or v.prev not in ({JK}, '->', '->>'))
            union all
            select v.i, 2, {F('TR', '2 * v.i', r='w.rf', u="jsonb_build_object('t', 'LIT', 'l', jsonb_build_array(v.i))", info='w.bnd')}
            from {EV_WALK} v where v.ev = 'LIT' and (v.prev is null or v.prev not in ({JK}, '->', '->>')) and e.trig[v.i]"""))}
  from (select q.p[1] as a, q.p[2] as b from (select {STRIPP(A, B)} as p) q) sp
  cross join lateral (select {STEP_WALK} as r) st)"""

# ---- CASE
K['CASE'] = f"""(select {RET(
    AGG(f"""select m.i, 0, case
              when m.k = 'when' and x.s0 is not null then {C('ATOMC', o='2 * m.i', j=J(L='x.su', R=UNIT('m.i + 1', 'm.y'), op='m.i'), rg='to_jsonb(w.p || (2 * m.i)::bigint)', rc='w.rc', rf='to_jsonb(w.p || (2 * m.i)::bigint)')}
              when m.k = 'when' then {C('BOOLROOT', o='2 * m.i', a='m.i + 1', b='m.y')}
              when m.k = 'then' and m.sens_then then {C('MASKR', o='2 * m.i', a='m.i + 1', b='m.y', j=J(regra="'R5'"))}
              else {CX('WALK', o='2 * m.i', a='m.i + 1', b='m.y', rg='none')} end
            from mk m"""),
    AGG(f"""select m.i, 0, {F('RES', '2 * m.i + 1', r='to_jsonb(w.p || (2 * m.i)::bigint)', regra="'R4'")} from mk m where m.k = 'when' and x.s0 is not null"""))}
  from (select y.*, case when y.s0 is not null then {UNIT('w.a + 1', 'y.s0')} end as su
        from (select (select min(g) from {TOPS('w.a + 1', B)} and e.kwv[g] in ('when', 'then', 'else') having min(g) > w.a + 1) as s0) y) x)""".replace(
    'from mk m', f"""from (select n.*, coalesce(case when n.k = 'then' then (select (array_agg(p.sens order by p.i desc))[1] = true and (array_agg(p.k order by p.i desc))[1] = 'when'
                                                    from mk0 p where p.i < n.i and p.k in ('when', 'then')) end, false) as sens_then
                       from mk0 n) m""").replace('mk0', f"""(select z.i, z.k, z.y,
          case when z.k = 'when' then ({ANYTRIG('z.i + 1', 'z.y')} or case when x.s0 is not null then coalesce(x.su ->> 't' = 'COL' and e.trig[(x.su ->> 'i')::int], false)
                                       else exists (select 1 from generate_series(z.i + 1, z.y - 1) h where e.isid[h] and e.trig[h] and not coalesce(e.tok[h + 1] in ('(', '.'), false)) end) end as sens
          from (select g as i, e.kwv[g] as k, coalesce(lead(g) over (order by g), w.b) as y from {TOPS('w.a + 1', B)} and e.kwv[g] in ('when', 'then', 'else')) z)""")

# ---- CALL
R1POS_SQL = ' '.join(
    f"when x.n = '{n}' and " + (f"x.q = '{q}'" if q else "(x.q is null or x.q in ('pg_catalog', 'public', 'extensions'))") + f" then {pz}"
    for q, n, pz in R1_POS)
E1_SQL = ' '.join(f"when '{n}' then {t}" for n, t in E1_FUN.items())
QN = "(x.q is null or x.q = 'pg_catalog')"
AR = "jsonb_array_elements(x.a) with ordinality ar(v, n)"
AX, AY = "(ar.v ->> 0)::int", "(ar.v ->> 1)::int"
# pares chave/valor do construtor R1
PR = f"""(select (k.v ->> 0)::int as kx, (k.v ->> 1)::int as ky, (v.v ->> 0)::int as vx, (v.v ->> 1)::int as vy, k.n
          from jsonb_array_elements(x.a) with ordinality k(v, n) join jsonb_array_elements(x.a) with ordinality v(v, n) on v.n = k.n + 1
          where k.n % 2 = 1) pr cross join lateral (select {UNIT('pr.kx', 'pr.ky')} as ku) kq"""
K['CALL'] = f"""(select {RET(f'''case
   when x.br = 1 then {AGG(f"""select pr.n, 0, {CX('WALK', o='2 * pr.kx', a='pr.kx', b='pr.ky', rg='none')} from {PR} where kq.ku ->> 't' <> 'LIT'
        union all select pr.n, 1, {CX('WALK', o='2 * pr.vx', a='pr.vx', b='pr.vy', rg='none')} from {PR} where kq.ku ->> 't' <> 'LIT'
        union all select pr.n, 2, case when {UTRIG('kq.ku')} then {C('MASKR', o='2 * pr.vx', a='pr.vx', b='pr.vy', j=J(regra="'R1' || " + R8SUF('pr.vx', 'pr.vy')))}
                                       else {CX('R1NS', o='2 * pr.vx', a='pr.vx', b='pr.vy', rg='none')} end from {PR} where kq.ku ->> 't' = 'LIT'""")}
   when x.br = 2 and x.kn is not null and x.vv is not null then case when sc.ku ->> 't' <> 'LIT'
        then jsonb_build_array({CX('WALK', o='2', a="(x.kn ->> 0)::int", b="(x.kn ->> 1)::int", rg='none')}, {CX('WALK', o='4', a="(x.vv ->> 0)::int", b="(x.vv ->> 1)::int", rg='none')})
        when {UTRIG('sc.ku')} then {one(C('MASKR', o='2', a="(x.vv ->> 0)::int", b="(x.vv ->> 1)::int", j=J(regra="'R1' || " + R8SUF("(x.vv ->> 0)::int", "(x.vv ->> 1)::int"))))}
        else {one(CX('R1NS', o='2', a="(x.vv ->> 0)::int", b="(x.vv ->> 1)::int", rg='none'))} end
   when x.br = 2 then '[]'::jsonb
   when x.br = 3 and x.na = 1 and ob.u0 ->> 't' = 'LISTA' then (select {one(CX('PAIRS', j=J(ks="(select coalesce(jsonb_agg(p.v order by p.n), '[]'::jsonb) from jsonb_array_elements(el.s) with ordinality p(v, n) where p.n % 2 = 1)", vs="(select coalesce(jsonb_agg(p.v order by p.n), '[]'::jsonb) from jsonb_array_elements(el.s) with ordinality p(v, n) where p.n % 2 = 0)"), rg='none'))}
        from (select {SPLITC("(ob.u0 ->> 'x')::int", "(ob.u0 ->> 'y')::int")} as s) el)
   when x.br = 3 and x.na = 2 and ob.u0 ->> 't' = 'LISTA' and ob.u1 ->> 't' = 'LISTA' then {one(CX('PAIRS', j=J(ks=SPLITC("(ob.u0 ->> 'x')::int", "(ob.u0 ->> 'y')::int"), vs=SPLITC("(ob.u1 ->> 'x')::int", "(ob.u1 ->> 'y')::int")), rg='none'))}
   when x.br = 3 and ((x.na = 1 and ob.u0 ->> 't' in ('LIT', 'LISTALIT')) or (x.na = 2 and ob.u0 ->> 't' = 'LIT' and ob.u1 ->> 't' = 'LIT')) then '[]'::jsonb
   when x.pz is not null then {AGG(f"select ar.n, 0, {C('MASKR', o=f'2 * {AX}', a=AX, b=AY, j=J(regra=chr(39)+'R1'+chr(39)))} from {AR} where ar.n = x.pz")}
   when x.e1 is not null then {AGG(f"select ar.n, 0, {CX('WALK', o=f'2 * {AX}', a=AX, b=AY, rg='none')} from {AR} where ar.n < x.e1")}
   when x.n in ({lst(R8_FUN)}) and {QN} then {AGG(f"select ar.n, 0, {CX('WALK', o=f'2 * {AX}', a=AX, b=AY, rg='none')} from {AR}")}
   else {one(CX('UNKCALL', j=J(A='x.a'), rg='none'))} end''',
  f'''case
   when x.br = 1 then {AGG(f"""select 0, 0, {G9('associacao_indeterminavel')} where jsonb_array_length(x.a) % 2 = 1
        union all select pr.n, 0, {G9('chave_dinamica')} from {PR} where kq.ku ->> 't' <> 'LIT'
              and cardinality({LITSNN('pr.vx', 'pr.vy')}) > 0 and not {SUBQONLY('pr.vx', 'pr.vy')}
        union all select pr.n, l.v::int, {PUT('2 * pr.kx', 'l.v::int', 'PRESERVAR', "'R1'", "'(b)'")} from {PR}
              cross join lateral jsonb_array_elements_text(kq.ku -> 'l') l(v) where kq.ku ->> 't' = 'LIT'""")}
   when x.br = 2 then {AGG(f"""select 0, 0, {G9('chave_dinamica')} where x.kn is not null and x.vv is not null and sc.ku ->> 't' <> 'LIT'
              and cardinality({LITSNN("(x.vv ->> 0)::int", "(x.vv ->> 1)::int")}) > 0
        union all select 1, l.v::int, {PUT('0', 'l.v::int', 'PRESERVAR', "'R1'", "'(b)'")} from jsonb_array_elements_text(sc.ku -> 'l') l(v)
              where x.kn is not null and x.vv is not null and sc.ku ->> 't' = 'LIT'
        union all select 2 + ar.n, l, {PUT(str(INF), 'l', 'PRESERVAR', "'R1'", "'(b)'")} from {AR} cross join lateral unnest({LITS(AX, AY)}) l
              where ar.n is distinct from x.kni and ar.n is distinct from x.vvi""")}
   when x.br = 3 and x.na = 1 and ob.u0 ->> 't' = 'LISTA' then case when jsonb_array_length({SPLITC("(ob.u0 ->> 'x')::int", "(ob.u0 ->> 'y')::int")}) % 2 = 1
        then jsonb_build_array({G9('associacao_indeterminavel')}) else '[]'::jsonb end
   when x.br = 3 and x.na = 2 and ob.u0 ->> 't' = 'LISTA' and ob.u1 ->> 't' = 'LISTA' then case when jsonb_array_length({SPLITC("(ob.u0 ->> 'x')::int", "(ob.u0 ->> 'y')::int")})
        <> jsonb_array_length({SPLITC("(ob.u1 ->> 'x')::int", "(ob.u1 ->> 'y')::int")}) then jsonb_build_array({G9('associacao_indeterminavel')}) else '[]'::jsonb end
   when x.br = 3 and ((x.na = 1 and ob.u0 ->> 't' in ('LIT', 'LISTALIT')) or (x.na = 2 and ob.u0 ->> 't' = 'LIT' and ob.u1 ->> 't' = 'LIT')) then {AGG(f"""
        select u.n, 0, case when e.trig[u.l] then {G9('associacao_indeterminavel')} else {PUT('0', 'u.l', 'PRESERVAR', "'R1'", "'(b)'")} end
        from (select 1 as n, case when ob.u0 ->> 't' = 'LIT' then (ob.u0 -> 'l' ->> 0)::int else (ob.u0 ->> 'i')::int end as l
              union all select 2, (ob.u1 -> 'l' ->> 0)::int where x.na = 2) u""")}
   when x.pz is not null then {AGG(f"select ar.n, l, {PUT(f'2 * {AX}', 'l', 'PRESERVAR', "'R1'", "'(b)'")} from {AR} cross join lateral unnest({LITS(AX, AY)}) l where ar.n <> x.pz")}
   when x.e1 is not null then {AGG(f"select ar.n, l, {PUT(f'2 * {AX}', 'l', 'PRESERVAR', "'R6'", "'(d)'")} from {AR} cross join lateral unnest({LITS(AX, AY)}) l where ar.n >= x.e1")}
   else '[]'::jsonb end''')}
  from (select y.*, case when y.br = 0 then case {R1POS_SQL.replace('x.', 'y.')} end end as pz,
               case when y.br = 0 and {QN.replace('x.', 'y.')} then case y.n {E1_SQL} end end as e1,
               case when y.kni is not null then y.a -> (y.kni - 1)::int end as kn, case when y.vvi is not null then y.a -> (y.vvi - 1)::int end as vv
        from (select z.*, case when z.n in ({lst(R1_CONS)}) and {QN.replace('x.', 'z.')} then 1
                               when z.n = 'set_config' and {QN.replace('x.', 'z.')} then 2
                               when z.n in ({lst(R1_OBJ)}) and (z.q is null or z.q in ('pg_catalog', 'public')) and z.na in (1, 2) then 3 else 0 end as br,
                     coalesce((select max(n) from jsonb_array_elements(z.a) with ordinality s(v, n) where s.v ->> 2 = 'setting_name'),
                              (select min(n) from jsonb_array_elements(z.a) with ordinality s(v, n) where s.v ->> 2 is null)) as kni,
                     coalesce((select max(n) from jsonb_array_elements(z.a) with ordinality s(v, n) where s.v ->> 2 = 'new_value'),
                              (select n from jsonb_array_elements(z.a) with ordinality s(v, n) where s.v ->> 2 is null order by n offset 1 limit 1)) as vvi
              from (select w.j ->> 'q' as q, w.j ->> 'n' as n, t.a, jsonb_array_length(t.a) as na from (select {ARGS('w.a + 1', 'w.b')} as a) t) z) y) x
  cross join lateral (select case when x.br = 2 and x.kn is not null then {UNIT("(x.kn ->> 0)::int", "(x.kn ->> 1)::int")} end as ku) sc
  cross join lateral (select case when x.br = 3 then {UNIT("(x.a -> 0 ->> 0)::int", "(x.a -> 0 ->> 1)::int")} end as u0,
                             case when x.br = 3 and x.na = 2 then {UNIT("(x.a -> 1 ->> 0)::int", "(x.a -> 1 ->> 1)::int")} end as u1) ob)"""

# ---- R1NS (valor de chave R1 não sensível)
K['R1NS'] = f"""(select {RET(f'''case when x.u ->> 't' = 'LIT' then '[]'::jsonb
     when x.ch is not null then {AGG(f"select i.n, 0, {CX('WALK', o='2 * i.n', a="(i.v ->> 0)::int", b="(i.v ->> 1)::int", rg='none')} from jsonb_array_elements(x.ch -> 'i') with ordinality i(v, n)")}
     else {one(CX('WALK', o='0', a='w.a', b='w.b', rg='none'))} end''',
  f'''case when x.u ->> 't' = 'LIT' then {AGG(f"select l.v::int, 0, {PUT('0', 'l.v::int', 'PRESERVAR', "'R1'", "'(b)'")} from jsonb_array_elements_text(x.u -> 'l') l(v)")}
     when x.ch is not null then {AGG(f"select l.n, 0, {PUT('0', 'l.v::int', 'PRESERVAR', "'R1'", "'(b)'")} from jsonb_array_elements_text(x.ch -> 'l') with ordinality l(v, n)")}
     else '[]'::jsonb end''')}
  from (select y.u, case when y.u ->> 't' <> 'LIT' then {CHAIN(A, B)} end as ch from (select {UNIT(A, B)} as u) y) x)"""

# ---- PAIRS (jsonb_object/hstore)
PP = f"""(select (k.v ->> 0)::int as kx, (k.v ->> 1)::int as ky, (v.v ->> 0)::int as vx, (v.v ->> 1)::int as vy, k.n
          from jsonb_array_elements(w.j -> 'ks') with ordinality k(v, n) join jsonb_array_elements(w.j -> 'vs') with ordinality v(v, n) on v.n = k.n) pr
         cross join lateral (select {UNIT('pr.kx', 'pr.ky')} as ku) kq"""
K['PAIRS'] = f"""(select {RET(
    AGG(f"""select pr.n, 0, case when {UTRIG('kq.ku')} then {C('MASKR', o='2 * pr.vx', a='pr.vx', b='pr.vy', j=J(regra="'R1'"))}
                                else {CX('R1NS', o='2 * pr.vx', a='pr.vx', b='pr.vy', rg='none')} end from {PP} where kq.ku ->> 't' = 'LIT'"""),
    AGG(f"""select pr.n, 0, {G9('chave_dinamica')} from {PP} where kq.ku ->> 't' <> 'LIT' and cardinality({LITS('pr.vx', 'pr.vy')}) > 0
            union all select pr.n, l.v::int, {PUT('2 * pr.kx', 'l.v::int', 'PRESERVAR', "'R1'", "'(b)'")} from {PP}
                  cross join lateral jsonb_array_elements_text(kq.ku -> 'l') l(v) where kq.ku ->> 't' = 'LIT'
            union all select 1e9 + k.n, l, {G9('associacao_indeterminavel')} from jsonb_array_elements(w.j -> 'ks') with ordinality k(v, n)
                  cross join lateral unnest({LITS("(k.v ->> 0)::int", "(k.v ->> 1)::int")}) l
                  where k.n > jsonb_array_length(w.j -> 'vs') and e.trig[l]"""))})"""

# ---- UNKCALL (função desconhecida: argumentos nomeados ligam ao nome; posicionais livres)
K['UNKCALL'] = f"""(select {RET(
    AGG(f"""select a.n, 0, case when a.v ->> 2 is not null
               then {C('SIDE', o="2 * (a.v ->> 0)::int", j=J(U='a.u', info="jsonb_build_array(e.trig[(a.v ->> 0)::int - 2], coalesce(e.pap[(a.v ->> 0)::int - 2], 'DESCONHECIDO'))"), rg='w.rc', rc='w.rc', rf='w.rf')}
               else {CX('WALK', o="2 * (a.v ->> 0)::int", a="(a.v ->> 0)::int", b="(a.v ->> 1)::int", rg='none')} end
            from ua a where a.v ->> 2 is not null or a.u ->> 't' <> 'LIT'"""),
    AGG(f"""select a.n, l.v::int, {F('FL', "2 * (a.v ->> 0)::int", r='w.rf', i='l.v::int')} from ua a cross join lateral jsonb_array_elements_text(a.u -> 'l') l(v)
              where a.v ->> 2 is null and a.u ->> 't' = 'LIT'
            union all select a.n, 1e9, {F('TR', "2 * (a.v ->> 0)::int", r='w.rf', u='a.u')} from ua a where a.v ->> 2 is null and {UTRIG('a.u')}"""))})""".replace(
    'from ua a', f"from (select s.v, s.n, {UNIT('(s.v ->> 0)::int', '(s.v ->> 1)::int')} as u from jsonb_array_elements(w.j -> 'A') with ordinality s(v, n)) a")

# ---- LISTA
K['LISTA'] = f"""(select {RET(f'''case
     when x.sens then {AGG(f"select l.n, 0, {C('MASKR', o='2 * l.n', a="(l.u ->> 'x')::int", b="(l.u ->> 'y')::int", j=J(regra="'R2'"))} from jsonb_array_elements(x.els) with ordinality l(u, n) where l.u ->> 't' = 'EXPR'")}
     when x.temgat then '[]'::jsonb
     else {AGG(f"select l.n, 0, {CX('WALK', o='2 * (l.n - 1)', a="(l.u ->> 'x')::int", b="(l.u ->> 'y')::int", rg='none')} from jsonb_array_elements(x.els) with ordinality l(u, n) where l.u ->> 't' = 'EXPR'")} end''',
  f'''case
     when x.sens then {AGG(f"select l, 0, {PUT('0', 'l', 'MASCARAR', "'R2'")} from unnest(x.lits) with ordinality u(l, n)")}
     when x.temgat and x.ev is not null then {AGG(f"select l, 0, {PUT('0', 'l', 'PRESERVAR', "'R6'", "case when x.ev = 'A' then '(a)' else '(d)' end")} from unnest(x.lits) with ordinality u(l, n)")}
     when x.temgat then jsonb_build_array({G9('associacao_indeterminavel')})
     else {AGG(f"""select 0, 0, {F('CT')} where w.j -> 'colu' is not null and {CTMISS("(w.j -> 'colu')")}
          union all select l.n, 0, {F('GU', '2 * (l.n - 1)', r='w.rg', u='l.u', info=COLINFO("(w.j -> 'colu')"))}
          from jsonb_array_elements(x.els) with ordinality l(u, n) where l.u ->> 't' = 'LIT' and w.rg is not null""")} end''')}
  from (select y.*, exists (select 1 from unnest(y.lits) l where e.trig[l]) as temgat
        from (select z.els, z.sens, z.ev,
                     (select coalesce(array_agg(l.v::int order by s.n, l.n), '{{}}'::int[]) from jsonb_array_elements(z.els) with ordinality s(u, n)
                      cross join lateral jsonb_array_elements_text(s.u -> 'l') with ordinality l(v, n) where s.u ->> 't' = 'LIT') as lits
              from (select coalesce((w.j ->> 'sens')::boolean, false) as sens, w.j ->> 'ev' as ev,
                           case when w.j -> 'L' ->> 't' = 'INLISTA' then {UNITS("w.j -> 'L' -> 'p'")}
                                when w.j -> 'L' -> 'u' ->> 't' = 'LISTA' then case when (w.j -> 'L' -> 'u' ->> 'x')::int < (w.j -> 'L' -> 'u' ->> 'y')::int
                                     then {UNITS(SPLITC("(w.j -> 'L' -> 'u' ->> 'x')::int", "(w.j -> 'L' -> 'u' ->> 'y')::int"))} else '[]'::jsonb end
                                when w.j -> 'L' -> 'u' ->> 't' = 'LIT' then jsonb_build_array(w.j -> 'L' -> 'u')
                                when w.j -> 'L' -> 'u' ->> 't' = 'LISTALIT' then jsonb_build_array(jsonb_build_object('t', 'LIT', 'l', jsonb_build_array((w.j -> 'L' -> 'u' ->> 'i')::int)))
                                when w.j -> 'L' -> 'u' ->> 't' = 'TUPLA' then {UNITS("w.j -> 'L' -> 'u' -> 'p'")}
                                else '[]'::jsonb end as els) z) y) x)"""

# ---- ROWU
K['ROWU'] = f"""(select {RET(
    AGG(f"""select r.x, 0, case when r.sens or r.u ->> 't' = 'EXPR' then {C('SIDE', o='2 * r.x', j=J(U='r.u', info='r.info'), rg=RID, rc=RID, rf=RID)}
                               else {C('WALK', o='2 * r.x', a='r.x', b='r.y', rc=RID, rf=RID)} end
            from rr r where r.sens or r.u ->> 't' <> 'LIT'"""),
    AGG(f"""select r.x, 0, {F('CT')} from rr r where r.col is not null and {CTMISS('r.col')}
            union all select r.x, 1, {F('GU', '2 * r.x', r=RID, u='r.u', info='r.info')} from rr r where not r.sens and r.u ->> 't' = 'LIT'
            union all select r.x, 2, {F('TR', '2 * r.x', r=RID, u='r.u', info='r.info')} from rr r where not r.sens and {UTRIG('r.u')}
            union all select 1e10, 0, {F('RES', str(INF), r=RID, regra="w.j ->> 'regra'")}"""))})""".replace(
    'from rr r', f"""from (select q.*, coalesce((q.info ->> 0)::boolean, false) as sens from (
        select (s.v ->> 0)::int as x, (s.v ->> 1)::int as y, w.j -> 'cols' -> (s.n::int - 1) as col,
               {COLINFO("(w.j -> 'cols' -> (s.n::int - 1))")} as info, {UNIT('(s.v ->> 0)::int', '(s.v ->> 1)::int')} as u
        from jsonb_array_elements(w.j -> 'el') with ordinality s(v, n)) q) r""")

# ---- VALEXPR (atribuição/valor com alvo)
VNAME = f"""(select cardinality(c.c) = 2 and c.c[1] in ({lst(QUAL_LISTA)}) and c.c[2] in ('keys', 'fields', 'names', 'columns', 'attributes')
         from (select case when b.c[1] in ('v', 'p') and left(b.nm, length(b.c[1]) + 1) = b.c[1] || '_' then b.c[2:] else b.c end as c
               from (select a.nm, array(select p from unnest(regexp_split_to_array(a.nm, '_+')) p where p <> '') as c
                     from (select translate(e.tok[x.t], 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') as nm) a) b) c)"""
K['VALEXPR'] = f"""(select {RET(f'''case
     when x.c1 then {one(C('SIDE', j=J(U='x.u', info='x.info')))}
     when x.c2 then {one(C('LISTA', j=J(L="jsonb_build_object('t', 'ANYLISTA', 'u', x.u)", ev=f"case when {VNAME} and e.cls[x.t] in ('FRACO', 'NENHUM') and x.allit then 'E3' end", sens='false')))}
     else {one(C('SIDE', o='0', j=J(U='x.u', info='x.info'), rg=RID, rc=RID, rf=RID))} end''',
  f'''case when x.c1 or x.c2 then '[]'::jsonb else jsonb_build_array({F('RES', str(INF), r=RID, regra="'R2'")}) end''')}
  from (select y.*,
          y.ul and y.t is not null and e.cls[y.t] is distinct from 'FORTE' and not exists (select 1 from unnest(y.lits0) l where e.trig[l]) and e.trig[y.t] as c1,
          y.u ->> 't' = 'LISTA' and y.t is not null and e.cls[y.t] is distinct from 'FORTE' as c2
        from (select z.*, z.u ->> 't' in ('LISTA', 'LISTALIT') as ul,
                case when z.u ->> 't' = 'LISTALIT' then array[(z.u ->> 'i')::int]
                     when z.u ->> 't' = 'LISTA' then (select coalesce(array_agg(l.v::int order by s.n, l.n), '{{}}'::int[]) from jsonb_array_elements(z.els) with ordinality s(u, n)
                        cross join lateral jsonb_array_elements_text(s.u -> 'l') with ordinality l(v, n) where s.u ->> 't' = 'LIT') end as lits0,
                coalesce((select bool_and(s.u ->> 't' = 'LIT' and jsonb_array_length(s.u -> 'l') = 1 and e.cls[(s.u -> 'l' ->> 0)::int] in ('FORTE', 'AMBIGUO', 'FRACO'))
                          from jsonb_array_elements(z.els) s(u)), true) as allit
              from (select q.*, case when q.u ->> 't' = 'LISTA' then {UNITS(SPLITC("(q.u ->> 'x')::int", "(q.u ->> 'y')::int"))} end as els
                    from (select (w.j ->> 't')::int as t, {UNIT(A, B)} as u,
                                 case when w.j ->> 't' is not null then jsonb_build_array(e.trig[(w.j ->> 't')::int], coalesce(e.pap[(w.j ->> 't')::int], 'DESCONHECIDO')) end as info) q) z) y) x)"""

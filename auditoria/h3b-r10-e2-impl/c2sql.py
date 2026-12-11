# L1.1 · C2: texto SQL da PC-1r (regras R3, R4, R4b, R5, R4e, R4c, R4d, R7, R6v, R6) dentro do motor, gerado por
# build-pc1.py. A varredura independente (scan_pg do modelo pc1r_l1_ref.py) é escrita em SQL SEM usar o lexer E1
# (D-L1-5): uma expressão regular própria com alternância POSIX (maior casamento) e as decisões do scan.l:
#   * literais com continuação (quotecontinue) e comentários no separador (com_cont -> R4d);
#   * comentário de bloco aninhado: a expressão casa até o primeiro '*/' e, quando o comentário contém '/*', a
#     varredura recomeça depois do fechamento real (contagem de profundidade), em CTE recursiva;
#   * corpo 'AS $tag$ ... $tag$' em 'definicao' varrido como código num segundo passe (nível 1);
#   * R4e por token (lixo depois de número/parâmetro, \v fora de literal só antes do 17, U& com scs off, escapes
#     Unicode, "" vazio, UESCAPE). A versão vem de current_setting('server_version_num') (D-L1-1).
# Este arquivo só produz texto; não acessa banco.
import re

ML = '-- comentário omitido'
MB = '/* comentário omitido */'
OM = '[omitido: comentário sem delimitação segura]'

def E(s):
    """literal SQL E'' (independe de standard_conforming_strings)."""
    return "E'" + s.replace('\\', '\\\\').replace("'", "''") + "'"

ID0 = r'[A-Za-z_\u0080-\U0010FFFF]'
IDT = r'[A-Za-z0-9_\u0080-\U0010FFFF]'
IDC = r'[A-Za-z0-9_$\u0080-\U0010FFFF]'
DEC = r'[0-9](?:_?[0-9])*'
NUMVAL = (DEC + r'(?:\.(?!\.)(?:' + DEC + r')?)?(?:[Ee][+-]?' + DEC + r')?|\.' + DEC + r'(?:[Ee][+-]?' + DEC + r')?'
          r'|0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+')
NUMJUNK = r'(?:' + DEC + r'(?:\.(?:' + DEC + r')?)?|\.' + DEC + r')' + ID0 + IDC + '*'
TAGBARE = r'\$(?:' + ID0 + IDT + r'*)?\$'
BQ, BE = r"(?:[^']|'')*'", r"(?:[^'\\]|\\.|'')*'"
OQ, OE = r"(?:[^']|'')*$", r"(?:[^'\\]|\\.|'')*\\?$"
UESC_OK = r'\\(?:[0-9A-Fa-f]{4}|\+[0-9A-Fa-f]{6}|\\)'
FORMA = r'\$[A-Za-z0-9_\u0080-\U0010FFFF]*\$'

def grupos(modo, v17):
    H = r'[ \t\f\v]' if v17 else r'[ \t\f]'
    WS = r'[ \t\n\r\f\v]+' if v17 else r'[ \t\n\r\f]+'
    SEP = r'(?:' + H + r'|--[^\n\r]*(?=[\n\r]))*[\n\r](?:' + H + r'|[\n\r]|--[^\n\r]*(?=[\n\r]))*'
    esc = [r'[Ee]'] + ([r'[Nn]?'] if modo == 'off' else [])
    noesc = [r'[Uu]&', r'[BbXx]'] + ([r'[Nn]?'] if modo == 'on' else [])
    lit_f = [p + "'" + B + r'(?:' + SEP + "'" + B + r')*' for ps, B in ((esc, BE), (noesc, BQ)) for p in ps]
    lit_a = [p + "'" + r'(?:' + B + SEP + "')*" + O for ps, B, O in ((esc, BE, OE), (noesc, BQ, OQ)) for p in ps]
    g1 = ([r'--[^\n\r]*', r'/\*(?:[^*]|\*+[^*/])*\*+/'] + lit_f +
          [r'(?:[Uu]&)?"(?:[^"]|"")*"', TAGBARE, r'\$[0-9]+' + ID0, r'\$[0-9]+', NUMVAL, NUMJUNK,
           ID0 + IDC + '*', WS, '.'])
    g2 = [r'/\*(?:[^*]|\*+[^*/])*\**$'] + lit_a + [r'(?:[Uu]&)?"(?:[^"]|"")*$']
    return '|'.join(g1), '|'.join(g2)

def peca(esc):
    return (r"((?:[EeNnBbXx]|[Uu]&)?'" + (BE if esc else BQ) + r'|--[^\n\r]*|.)')

def padrao_sql(j):
    """expressão SQL do padrão da varredura para a linha j (colunas modo, texto)."""
    def ramo(modo, v17):
        return E('(' + grupos(modo, v17)[0])
    def g2(modo, v17):
        return E(')|(' + grupos(modo, v17)[1] + ')')
    tags = ("coalesce((select string_agg(distinct " + E('|\\$') + " || q.p || " + E('\\$(?:[^$]|\\$(?!') + " || q.p || "
            + E('\\$))*\\$') + " || q.p || " + E('\\$') + ", '')\n"
            "                    from (select s.p, s.k, count(*) over () as n from regexp_split_to_table(" + j + ".texto, " + E('\\$') + ") with ordinality s(p, k)) q\n"
            "                    where q.k > 1 and q.k < q.n and q.p ~ " + E('^(?:' + ID0 + IDT + '*)?$') + "), '')")
    out = []
    for v17 in (False, True):
        for modo in ('on', 'off'):
            out.append(f"when {'' if v17 else 'not '}(select v.v17 from pc1_versao v) and {j}.modo = '{modo}' then "
                       + ramo(modo, v17) + ' || ' + tags + ' || ' + g2(modo, v17))
    return 'case ' + '\n              '.join(out) + ' end'

def varredura(P, J, nivel):
    """CTEs {P}_pad, {P}_seg (recursiva: recomeço depois de comentário aninhado), {P}_tk (tokens), {P}_cl
    (classificação). J: (id, caminho, fonte, modo, defin, base, texto)."""
    tok = 'coalesce(m.t[1], m.t[2])'
    def aninhado(alvo, o):
        return f"""select n.c, w.e
    from (select min(q.p) as c
            from (select {o} + sum(length({tok})) over (order by m.k) - length({tok}) as p, m.t
                    from regexp_matches(case when {alvo}.multi then substr({alvo}.texto, {o}) else '' end, {alvo}.padrao, 'g') with ordinality m(t, k)) q
           where left(q.t[1], 2) = '/*' and position('/*' in substr(q.t[1], 3)) > 0) n
    left join lateral (
      select min(z.p) as e
      from (select n.c + sum(length(m.t[1])) over (order by m.k) as p,
                   sum(case m.t[1] when '/*' then 1 when '*/' then -1 else 0 end) over (order by m.k) as d
              from regexp_matches(substr({alvo}.texto, n.c::int), {E('(/\\*|\\*/|[^/*]+|.)')}, 'g') with ordinality m(t, k)) z
      where z.d = 0) w on n.c is not null"""
    return f"""{P}_pad as (
  select j.id, j.caminho, j.fonte, j.modo, j.defin, j.base, j.texto,
         position('/*' in j.texto) > 0 and position('/*' in substr(j.texto, position('/*' in j.texto) + 2)) > 0 as multi,
         {padrao_sql('j')} as padrao
  from {J} j
),
{P}_seg as (
  select p.id, p.caminho, p.fonte, p.modo, p.defin, p.base, p.texto, p.multi, p.padrao, 1 as o, x.c::int as c, x.e::int as e
  from {P}_pad p cross join lateral ({aninhado('p', '1')}) x
  union all
  select s.id, s.caminho, s.fonte, s.modo, s.defin, s.base, s.texto, s.multi, s.padrao, s.e, x.c::int, x.e::int
  from {P}_seg s cross join lateral ({aninhado('s', 's.e')}) x
  where s.e is not null
),
{P}_tk as (
  select s.id, s.caminho, s.fonte, s.modo, s.defin, s.base, q.p, q.tok, q.aberto
  from {P}_seg s cross join lateral (
    select s.o + sum(length({tok})) over (order by m.k) - length({tok}) as p, {tok} as tok, m.t[2] is not null as aberto
    from regexp_matches(case when s.o = 1 then s.texto else substr(s.texto, s.o) end, s.padrao, 'g') with ordinality m(t, k)) q
  where s.c is null or q.p < s.c
  union all
  select s.id, s.caminho, s.fonte, s.modo, s.defin, s.base, s.c, case when s.e is null then substr(s.texto, s.c) else substr(s.texto, s.c, (s.e - s.c)::int) end, s.e is null
  from {P}_seg s where s.c is not null
),
{P}_cl as (
  select t.id, t.caminho, t.fonte, t.modo, t.defin, t.base + t.p - 1 as a, t.tok,
         case
           when t.aberto and left(t.tok, 2) = '/*' then 'R4c'
           when t.modo = 'off' and t.tok ~ {E("^[Uu]&'")} then 'R4e'
           when t.aberto then 'R4c'
           when t.tok in ('''', '"') then 'R4c'
           when t.tok = E'\\x0b' and not (select v.v17 from pc1_versao v) then 'R4e'
           when t.tok ~ {E('^[0-9]|^[.][0-9]')} and t.tok !~ {E('^(?:' + NUMVAL + ')$')} then 'R4e'
           when t.tok ~ {E('^[$][0-9]+[^0-9]')} then 'R4e'
           when t.tok ~ {E('^' + TAGBARE + '$')} then 'R4c'
           when (t.tok ~ {E("^[Ee]'")} or (t.modo = 'off' and t.tok ~ {E("^[Nn]?'")}))
                and replace(t.tok, {E(chr(92) * 2)}, '') ~ {E('[' + chr(92) * 2 + '][uU]')} then 'R4e'
           when t.tok ~ {E("^[Uu]&'")} and position({E(chr(92))} in regexp_replace(t.tok, {E(UESC_OK)}, '', 'g')) > 0 then 'R4e'
           when t.tok in ('""', 'U&""', 'u&""') then 'R4e'
           when t.tok ~ {E('^[Uu][Ee][Ssſ][Cc][Aa][Pp][Ee]$')} then 'R4e'
         end as err,
         case
           when t.tok ~ {E('^[ \\t\\n\\r\\f\\v]')} then 'esp'
           when left(t.tok, 2) in ('--', '/*') then 'com'
           when t.tok ~ {E("^(?:[EeNnBbXx]|[Uu]&)?'")} then 'lit'
           when t.tok ~ {E('^(?:[Uu]&)?"')} then 'qid'
           when t.tok ~ {E('^[$][^0-9]')} and length(t.tok) > 1 then '{'dol' if nivel == 0 else 'dlit'}'
           else 'cod'
         end as kind
  from {P}_tk t
)"""

def secao_c2():
    """CTEs pc1_versao .. pc1_res. Saída: pc1_res(id, caminho, estado, regra, saida, cm)."""
    as_re = E('^[Aa][Ssſ]$')
    forma = E(FORMA)
    forma_g = E('(' + FORMA + ')')
    s0 = varredura('pc1_s0', 'pc1_sjob', 0)
    s1 = varredura('pc1_s1', 'pc1_sjob1', 1)
    return f"""pc1_versao as (
  select current_setting('server_version_num')::int >= 170000 as v17
),
-- [C2.1] regras sobre os tokens da E1 (R3, R4, R4b, R5), comentários da E1 e saída candidata
pc1_e1a as (
  select t.id, t.caminho,
         bool_or(t.tipo like 'erro%') as erro,
         array_agg(t.tok order by t.n) filter (where t.modo = 'on') as ton,
         array_agg(t.tok order by t.n) filter (where t.modo = 'off') as toff,
         coalesce(bool_or(t.modo = 'on' and t.tipo = 'comentario' and left(t.tok, 2) = '/*' and position('/*' in substr(t.tok, 3)) > 0), false) as r4,
         coalesce(bool_or(t.modo = 'on' and t.tipo = 'comentario' and t.tok ~ {forma}), false) as r4b,
         coalesce(bool_or(t.modo = 'on' and t.tipo = 'delim_funcao'), false) as tem_delim,
         coalesce(bool_or(t.modo = 'on' and t.tipo = 'literal_dolar' and (position('--' in t.tok) > 0 or position('/*' in t.tok) > 0)), false) as dol_com,
         count(*) filter (where t.modo = 'on' and t.tipo = 'comentario') as ncom,
         string_agg(case when t.tipo <> 'comentario' then t.tok when left(t.tok, 2) = '--' then {E(ML)} else {E(MB)} end, '' order by t.n)
           filter (where t.modo = 'on') as saida,
         coalesce(array_agg((t.pos - 1) || ':' || (t.pos - 1 + length(t.tok)) order by t.pos) filter (where t.modo = 'on' and t.tipo = 'comentario'), '{{}}') as e1spans
  from pc1_tok t
  group by t.id, t.caminho
),
pc1_c2b as (
  select e.id, e.caminho, e.texto, e.caminho[cardinality(e.caminho)] = 'definicao' as defin, a.ncom, a.saida, a.e1spans,
         case
           when not e.lexavel
                or exists (select 1 from pc1_rec r where r.id = e.id and r.caminho = e.caminho and r.tokens > (select l.max_tokens from pc1_lim l))
                or a.erro or a.ton is distinct from a.toff then 'R3'
           when a.r4 then 'R4'
           when a.r4b then 'R4b'
           when e.caminho[cardinality(e.caminho)] = 'definicao' and not a.tem_delim and a.dol_com then 'R5'
         end as pre
  from pc1_ent e
  left join pc1_e1a a on a.id = e.id and a.caminho = e.caminho
),
-- [C2.2] varredura independente (D-L1-5): original ('o') e saída candidata ('s'), nos dois modos
pc1_sjob as (
  select b.id, b.caminho, 'o'::text as fonte, v.modo, b.defin, 0::bigint as base, b.texto
  from pc1_c2b b cross join (values ('on'), ('off')) v(modo) where b.pre is null
  union all
  select b.id, b.caminho, 's'::text, v.modo, b.defin, 0::bigint, b.saida
  from pc1_c2b b cross join (values ('on'), ('off')) v(modo) where b.pre is null and b.ncom > 0
),
{s0},
-- corpo de função: literal dólar precedido de AS (nível de topo de 'definicao') é varrido como código
pc1_s0x as (
  select c.*, lag(c.tok) over (partition by c.id, c.caminho, c.fonte, c.modo order by c.a) as ant
  from pc1_s0_cl c where c.kind not in ('esp', 'com')
),
pc1_s0y as (
  select x.*, length(substring(x.tok from {E('^[$]([^$]*)[$]')})) + 2 as lt,
         x.kind = 'dol' and x.err is null and x.defin and coalesce(x.ant ~ {as_re}, false) as corpo
  from pc1_s0x x
),
pc1_sjob1 as (
  select y.id, y.caminho, y.fonte, y.modo, false as defin, y.a + y.lt as base, substr(y.tok, y.lt + 1, length(y.tok) - 2 * y.lt) as texto
  from pc1_s0y y where y.corpo
),
{s1},
pc1_sall as (
  select c.id, c.caminho, c.fonte, c.modo, c.a, c.tok, c.err, case c.kind when 'dol' then 'dlit' else c.kind end as kind
  from pc1_s0_cl c
  where not exists (select 1 from pc1_s0y y where y.corpo and y.id = c.id and y.caminho = c.caminho and y.fonte = c.fonte and y.modo = c.modo and y.a = c.a)
  union all
  select y.id, y.caminho, y.fonte, y.modo, y.a, left(y.tok, y.lt), null, 'dabre' from pc1_s0y y where y.corpo
  union all
  select y.id, y.caminho, y.fonte, y.modo, y.a + length(y.tok) - y.lt, right(y.tok, y.lt), null, 'dfecha' from pc1_s0y y where y.corpo
  union all
  select c.id, c.caminho, c.fonte, c.modo, c.a, c.tok, c.err, c.kind from pc1_s1_cl c
),
-- comentários dentro da continuação de literal (com_cont)
pc1_scc as (
  select s.id, s.caminho, s.fonte, s.modo, s.a + q.p - 1 as a, q.tok
  from pc1_sall s cross join lateral (
    select sum(length(m.t[1])) over (order by m.k) - length(m.t[1]) + 1 as p, m.t[1] as tok
    from regexp_matches(s.tok, case when s.tok ~ {E("^[Ee]'")} or (s.modo = 'off' and s.tok ~ {E("^[Nn]?'")})
                                    then {E(peca(True))} else {E(peca(False))} end, 'g') with ordinality m(t, k)) q
  where s.kind = 'lit' and s.err is null and position('--' in s.tok) > 0 and left(q.tok, 2) = '--'
),
pc1_sres as (
  select j.id, j.caminho, j.fonte, j.modo,
         (select s.err from pc1_sall s where s.id = j.id and s.caminho = j.caminho and s.fonte = j.fonte and s.modo = j.modo and s.err is not null
           order by s.a limit 1) as err,
         coalesce((select array_agg(z.a || ':' || (z.a + length(z.tok)) order by z.a)
                     from (select s.a, s.tok from pc1_sall s where s.id = j.id and s.caminho = j.caminho and s.fonte = j.fonte and s.modo = j.modo and s.kind = 'com'
                           union all
                           select c.a, c.tok from pc1_scc c where c.id = j.id and c.caminho = j.caminho and c.fonte = j.fonte and c.modo = j.modo) z), '{{}}') as spans,
         exists (select 1 from pc1_scc c where c.id = j.id and c.caminho = j.caminho and c.fonte = j.fonte and c.modo = j.modo) as cc,
         coalesce((select array_agg(s.kind || ':' || s.tok order by s.a) from pc1_sall s
                    where s.id = j.id and s.caminho = j.caminho and s.fonte = j.fonte and s.modo = j.modo and s.kind not in ('esp', 'com')), '{{}}') as naocom,
         coalesce((select bool_and(s.tok in ({E(ML)}, {E(MB)})) from pc1_sall s
                    where s.id = j.id and s.caminho = j.caminho and s.fonte = j.fonte and s.modo = j.modo and s.kind = 'com'), true) as comok
  from pc1_sjob j
),
-- [C2.3] decisão (ordem do modelo pc1r_l1_ref.py)
pc1_res as (
  select b.id, b.caminho,
         case when r.regra in ('R7') then 'INALTERADO_PC1' when r.regra = 'R6' then 'MASCARADO_PC1' else 'OMITIDO_PC1' end as estado,
         r.regra,
         case r.regra when 'R7' then b.texto when 'R6' then b.saida else {E(OM)} end as saida,
         case r.regra when 'R7' then 0 when 'R6' then b.ncom end as cm
  from pc1_c2b b
  left join pc1_sres o1 on o1.id = b.id and o1.caminho = b.caminho and o1.fonte = 'o' and o1.modo = 'on'
  left join pc1_sres o2 on o2.id = b.id and o2.caminho = b.caminho and o2.fonte = 'o' and o2.modo = 'off'
  left join pc1_sres s1 on s1.id = b.id and s1.caminho = b.caminho and s1.fonte = 's' and s1.modo = 'on'
  left join pc1_sres s2 on s2.id = b.id and s2.caminho = b.caminho and s2.fonte = 's' and s2.modo = 'off'
  cross join lateral (select case
           when b.pre is not null then b.pre
           when coalesce(o1.err, o2.err) is not null then coalesce(o1.err, o2.err)
           when o1.spans <> b.e1spans or o2.spans <> b.e1spans then 'R4c'
           when o1.cc or o2.cc then 'R4d'
           when b.ncom = 0 then 'R7'
           when array(select m[1] from regexp_matches(b.saida, {forma_g}, 'g') m) <> array(select m[1] from regexp_matches(b.texto, {forma_g}, 'g') m)
                or s1.err is not null or s2.err is not null
                or o1.naocom <> s1.naocom or o2.naocom <> s2.naocom
                or not s1.comok or not s2.comok or s1.cc or s2.cc then 'R6v'
           else 'R6' end as regra) r
)"""

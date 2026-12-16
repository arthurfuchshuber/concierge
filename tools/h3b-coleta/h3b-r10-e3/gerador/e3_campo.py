# Decisão por campo da E3 (sb3_cand/sb3_proj/sb3a_*/sb3_seg/sb3_campo), sobre sb3_l (decisão por literal e leitura).
import os, re
from e3_macros import *
import e3_interp, e3_fence
from e3_pre import PRE

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
E1B = os.path.join(RAIZ, 'h3b-r10-e1', 'sombra-e1.base.sql')
E2B = os.path.join(RAIZ, 'h3b-r10-e2', 'sombra-e2-impl.base.sql')
MASK = "'''[omitido]'''"  # literal SQL do marcador com aspas: '[omitido]'
ESP34 = ''.join(map(chr, [0x9, 0xa, 0xb, 0xc, 0xd, 0x1c, 0x1d, 0x1e, 0x1f, 0x20, 0x85, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002,
                          0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f,
                          0x3000, 0x200b, 0x200c, 0x200d, 0x2060, 0xfeff]))
ESPRE = "E'^[\\\\x09-\\\\x0d\\\\x1c-\\\\x20\\\\u0085\\\\u00a0\\\\u1680\\\\u2000-\\\\u200d\\\\u2028\\\\u2029\\\\u202f\\\\u205f\\\\u2060\\\\u3000\\\\ufeff]*$'"

# ---- segmentos do G6 (E1, cadeias da [G] da E2) e do G6c, por leitura, com as condições C-G6-2..5 ----
def CEDE(d, a, b):
    """d: jsonb do DIN; a..b (inclusive) índices dos tokens; devolve jsonb [cede, [k dos literais de topo]]"""
    ch = CHAIN(a, f'({b}) + 1')
    return f"""(select jsonb_build_array(
        coalesce(({d}) ->> 'classe' = 'EXATA' and ({d}) ->> 'nome_classe' in ('FORTE', 'AMBIGUO') and e.ok
          and not exists (select 1 from unnest(_ct.top) t(i) left join dc on dc.i = t.i
                          where dc.i is null or dc.dec <> 'MASCARAR' or dc.regra !~ 'R1|R2|R8')
          and not exists (select 1 from generate_series(({a}), ({b})) t(i) left join dc on dc.i = t.i
                          where e.lit[t.i] and not (t.i = any(_ct.top))
                            and (dc.i is null or not (dc.dec = 'MASCARAR'
                                 or (dc.ev in ('(a)', '(c)') and e.cls[t.i] in ('FORTE', 'AMBIGUO', 'FRACO'))))), false),
        (select coalesce(jsonb_agg(e.kk[t.i] order by t.i), '[]'::jsonb) from unnest(_ct.top) t(i)))
      from (select case when _cc.c is null then (select coalesce(array_agg(t.i order by t.i), '{{}}'::int[])
                                                  from generate_series(({a}), ({b})) t(i) where e.lit[t.i])
                        else (select coalesce(array_agg(x.v::int order by x.n), '{{}}'::int[]) from jsonb_array_elements_text(_cc.c -> 'l') with ordinality x(v, n)) end as top
            from (select {ch} as c) _cc) _ct)"""

SEG = f"""
  ,
  dn as (select d.v, d.n, array_position(e.kk, (d.v ->> 'k_ini')::int) as a, array_position(e.kk, (d.v ->> 'k_fim')::int) as b
         from jsonb_array_elements(e.din) with ordinality d(v, n)),
  sg as (
    -- G6 da E1: cadeias anotadas pela E2 com literal que casa com o predicado de fragmento
    select 1 as o1, dn.n as o2, 'G6' as tipo, case when dn.a is null or dn.b is null then '[false, []]'::jsonb else {CEDE('dn.v', 'dn.a', 'dn.b')} end as r
    from dn where dn.v ->> 'forma' = 'cadeia'
      and (dn.a is null or dn.b is null or exists (select 1 from generate_series(dn.a, dn.b) t(i) where e.lit[t.i] and e.frag[t.i]))
    union all
    -- G6c: format nunca cede; concat/concat_ws cede pelo DIN da mesma chamada
    select 2, c.o, 'G6c', case when c.forma = 'format' or x.v is null then '[false, []]'::jsonb else {CEDE('x.v', 'x.a', 'x.b')} end
    from g6cs c
    left join lateral (select dn.v, dn.a, dn.b from dn where (dn.v ->> 'k_ini')::int = e.kk[c.o - 1] and dn.v ->> 'forma' in ('concat', 'concat_ws')
                       order by dn.n limit 1) x on true
  )"""

# g6c do PER passa a guardar a posição da chamada (o) para o SEG
def patch_per(per):
    a = "select case when n.nm = 'format' then 'format' else 'concat' end\n"
    assert per.count(a) == 1
    per = per.replace(a, "select case when n.nm = 'format' then 'format' else 'concat' end, o\n")
    a = "g6c as (select 'sql_dinamico_opaco' as forma from f where f.k = 'G6C'"
    assert per.count(a) == 1
    per = per.replace(a, "g6c as (select 'sql_dinamico_opaco' as forma, 0 as o from f where f.k = 'G6C'")
    a = "\n  select (select coalesce(jsonb_object_agg(dc.k::text"
    assert per.count(a) == 1
    per = per.replace(a, ",\n  g6cs as (select g6c.forma, g6c.o from g6c where g6c.o > 0)" + SEG + a)
    a = "         (select coalesce(jsonb_agg(g6c.forma order by g6c.forma), '[]'::jsonb) from g6c) as g6c\n"
    assert per.count(a) == 1
    per = per.replace(a, a.rstrip('\n') + ",\n         exists (select 1 from g6c where g6c.forma = 'sql_dinamico_opaco') as opaco,\n"
                      "         (select coalesce(jsonb_agg(jsonb_build_array(sg.tipo, sg.r -> 0, sg.r -> 1) order by sg.o1, sg.o2), '[]'::jsonb) from sg) as seg\n")
    return per

PER = patch_per(e3_interp.PER)
W = f"""
-- [L] decisão das regras por leitura (campo isolado: sem junção entre campos)
sb3_l as materialized (
  select e.id, e.modo, r.dec, r.g9, r.ct, r.g6c, r.opaco, r.seg
  from sb3_e e cross join lateral ({PER}) r
)"""

def pre_din(pre):
    a = "         coalesce(array_agg((a.evidencia ->> 'k_ini')::numeric) filter (where a.componente = 'DIN'), '{}') as dki,"
    assert pre.count(a) == 1
    pre = pre.replace(a, "         coalesce(jsonb_agg(a.evidencia || jsonb_build_object('classe', a.classe) order by (a.evidencia ->> 'k_ini')::numeric, (a.evidencia ->> 'k_fim')::numeric, a.evidencia ->> 'forma', a.classe) filter (where a.componente = 'DIN'), '[]'::jsonb) as din,\n" + a)
    a = "coalesce(m.dki, '{}') as dki,"
    assert pre.count(a) == 1
    return pre.replace(a, "coalesce(m.din, '[]'::jsonb) as din, " + a)

# ---- cópia renomeada do [A] da E2 com a projeção no lugar da candidata (§7.2, DV-03) ----
def copia_alin():
    b1 = open(E1B, encoding='utf-8').read()
    lx = b1[b1.index('sb_tag as ('):b1.index('sb_rec0 as (')]
    for x, y in (('sb_tok0', 'sb3c_tok0'), ('sb_tok ', 'sb3c_tok '), ('sb_tag', 'sb3c_tag'), ('sb_pad', 'sb3c_pad'),
                 ('from sb_ent e', 'from sb3c_ent e')):
        assert x in lx, x
        lx = lx.replace(x, y)
    assert 'sb_' not in lx.replace('sb3c_', '').replace('sb_lim', ''), 'lexer da projeção referencia CTE da E1'
    b2 = open(E2B, encoding='utf-8').read()
    al = b2[b2.index('sb2_alcont as ('):b2.index('-- token de cada nome anotado')]
    al = re.sub(r'\bsb2_al', 'sb3a_al', al).replace('sb2c_', 'sb3c_')
    x = "  where s.sym = 'L'\n"
    assert al.count(x) == 1
    al = al.replace(x, x.rstrip('\n') + " and s.id in (select c.id from sb3c_ent c)\n")
    x = "when e.candidata is null then 'candidata_nula'"
    assert al.count(x) == 1
    al = al.replace(x, "when ce.texto is null then 'candidata_nula'")
    assert '.candidata' not in al and 'sb_ent e' in al, 'cópia do [A] ainda lê a candidata'
    ent = """sb3c_ent as (
  select p.id, p.texto, p.texto is not null and octet_length(p.texto) <= (select l.max_octetos from sb_lim l) as lexavel
  from sb3_proj p where p.cede
),
"""
    # comparação dos comentários byte a byte, independente da collation do banco (parecer G4 do GPT, 3.1): só na
    # cópia sb3a_*; o [A] da E2 não é tocado
    for x, y, n in (("o.assin = c.assin", 'o.assin collate "C" = c.assin collate "C"', 2),
                    ("o.tok = c.tok", 'o.tok collate "C" = c.tok collate "C"', 2),
                    ("or c.tok = case when", 'or c.tok collate "C" = case when', 1),
                    ("case when o.tok like '--%'", "case when o.tok collate \"C\" like '--%'", 1)):
        assert al.count(x) == n, x
        al = al.replace(x, y)
    return ent + lx + al.rstrip().rstrip(',')

# C-G6-6: a projeção montada, relexada e alinhada pela cópia do [A], não tem motivo (ou só comentario_nao_verificavel
# com comentários byte a byte iguais) e cada literal de topo do segmento está coberto por marcador
CG66 = """(exists (select 1 from sb3a_alin a where a.id = p.id and a.modo = l.modo
                       and (a.motivo is null
                            or (a.motivo = 'comentario_nao_verificavel'
                                and exists (select 1 from sb3a_alcmp c where c.id = a.id and c.modo = a.modo and c.iguais))))
           and not exists (select 1 from jsonb_array_elements_text(s.v -> 2) t(k)
                           join sb_sig3 g on g.id = p.id and g.modo = l.modo and g.k = t.k::int
                           where not exists (select 1 from sb3a_cob c where c.id = p.id and c.modo = l.modo and c.n = g.n)))"""

FIELD = f"""
-- [C] contrato da candidata R9 (§7): só quando a matriz/coleta fornece candidata; NULL = AUSENTE (G8d supersedido)
sb3_res as (select r.id, r.decisao, string_to_array(r.portoes, ',') as port, 'G8' = any(string_to_array(r.portoes, ',')) as vest from sb_resultado r),
sb3_cand as (
  select e.id,
         case when e.modo_residual is null or e.modo_residual not in ('sql', 'texto') then 'G8:modo_residual_invalido'
              when e.candidata is null then 'G8:candidata_ausente'
              when e.candidata is distinct from e.texto and e.candidata ~ {ESPRE} then 'G8:candidata_vazia'
              when left(e.candidata, 10) = '[omitido: ' then 'candidata_omitida'
              when coalesce(al.classe = 'INDETERMINADO', e.candidata is distinct from e.texto) then 'G8:candidata_invalida'
              when r.vest then 'G8:vestigio_residual'
              when r.vest is null then 'G8:erro_residual'
         end as situacao
  from sb_ent e
  left join sb3_res r on r.id = e.id
  left join lateral (select a.classe from sb3_anot a where a.id = e.id and a.componente = 'ALIN' and a.evidencia ->> 'leitura' = 'on'
                     order by a.posicao, a.classe limit 1) al on true
),
-- [M] montagem em sombra: leitura on, marcador só nos literais MASCARAR
sb3_proj0 as (
  select e.id, e.texto, l.dec, l.seg, l.opaco, o.dec as dec_off, o.seg as seg_off,
         (select coalesce(string_agg(substr(e.texto, x.ini, x.pos - x.ini) || {MASK}, '' order by x.pos), '')
                 || substr(e.texto, coalesce(max(x.pos + length(x.tok)), 1))
          from (select s.pos, s.tok, coalesce(lag(s.pos + length(s.tok)) over (order by s.pos), 1) as ini
                from sb_sig3 s where s.id = e.id and s.modo = 'on' and l.dec -> (s.k::text) ->> 0 = 'MASCARAR') x) as texto_proj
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
{copia_alin()},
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
         coalesce((s.v ->> 1)::boolean and pr.cede and {CG66}, false) as cede
  from sb3_proj0 p
  join sb3_proj pr on pr.id = p.id
  join sb3_l l on l.id = p.id
  cross join lateral jsonb_array_elements(l.seg) with ordinality s(v, n)
),
-- [F] decisão combinada (só diagnóstico; nada aqui altera a R9, a E1 ou a E2)
sb3_f0 as (
  select e.id, e.texto, r.decisao as decisao_e1, r.port, c.situacao as g8, p.texto_proj,
         coalesce(l.dec, '{{}}'::jsonb) as dec, coalesce(o.dec, '{{}}'::jsonb) as dec_off,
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
                 and (select coalesce(jsonb_object_agg(k, v -> 0), '{{}}') from jsonb_each(coalesce(l.dec, '{{}}'))  x(k, v))
                     is distinct from (select coalesce(jsonb_object_agg(k, v -> 0), '{{}}') from jsonb_each(coalesce(o.dec, '{{}}')) x(k, v))
                then 'E3:leituras_divergentes' end,
           case when pj.texto is null and e.texto is not null then 'G8:projecao_ausente'
                when pj.texto = '' and e.texto <> '' then 'G8:projecao_vazia' end
         ], null) as mot,
         case when not (coalesce('G6' = any(r.port), false) or coalesce(l.opaco, false)
                        or exists (select 1 from sb3_seg s where s.id = e.id and s.modo = 'on' and s.origem = 'G6c')) then null
              when g6.nav then 'NAO_AVALIADO' end as g6_nav,
         (select coalesce(array_agg(s.origem || ':cede' order by s.origem = 'G6c', s.n), '{{}}') from sb3_seg s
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
                             or coalesce(l.ct, o.ct) is not null as nav) g6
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
            else f.mot end as mr) m
)"""

ANOT = "sb3_anot as (select a.id, a.componente, a.alvo, a.posicao, a.valor, a.classe, a.evidencia from sb2_anot a)"

def E3():
    pre = pre_din(PRE)
    assert pre.count('from sb2_anot a') == 1
    pre = pre.replace('from sb2_anot a', 'from sb3_anot a')
    i = pre.index('sb3_a0 as (')
    pre = pre[:i] + ANOT + ",\n" + pre[i:]
    return e3_fence.e3_fence(pre + "," + W + "," + FIELD)

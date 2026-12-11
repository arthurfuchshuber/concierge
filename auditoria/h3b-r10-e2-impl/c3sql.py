# L1.1 · C3: texto SQL da PC1-I2 (sem_comentarios e reinserção dos marcadores por alinhamento de unidades), gerado por
# build-pc1.py. Referência: pc1r_l1_ref.sem_comentarios / _unidades / _quebras / reinsere (modelo congelado).
#   * pc1_i2_ent: campos MASCARADO_PC1 de pc1_res (C2);
#   * pc1_i2_semc: sem_comentarios(original) a partir dos tokens 'on' da E1 (C1);
#   * pc1_i2_cadeia: saída da cadeia da R9 sobre sem_comentarios (LIGAÇÃO: definida FORA deste trecho; em C3 o motor
#     tem uma ligação provisória vazia, a ligação real à cadeia é C4);
#   * cópia mecânica do lexer E1 (pc1i_*, mesmo texto de C1 com outros nomes) para lexar sem_comentarios e a saída da
#     cadeia; unidades (com '[' + 'omitido' ... ']' fundidos), lacunas de espaço, alinhamento U1/U2;
#   * posição de cada comentário do original (unidade, nº de quebras, recuo), inserção P1/P2 em CTE recursiva;
#   * verificação final V1/V2/V3 com uma cópia mecânica da varredura de C2 (pc1_t*, mesmo texto com outros nomes).
# Saída: pc1_i2_res(id, caminho, estado, saida, motivo). estado: MASCARADO_I2 | OMITIDO_I2 | OMITIDO_CADEIA.
# Limite declarado: texto da saída da cadeia ou de sem_comentarios acima do limite do lexer E1 -> OMITIDO_I2 (LIM);
# o modelo não tem limite.
import re
import c2sql
from c2sql import E, ML, MB, OM, FORMA

KIND_SQL = ("case {t} when 'espaco' then 'esp' when 'comentario' then 'com' when 'delim_funcao' then 'delim' "
            "when 'parametro' then 'param' when 'literal_dolar' then 'lit' when 'literal' then 'lit' when 'ident_unicode' then 'qid' "
            "when 'ident_aspas' then 'qid' when 'numero' then 'num' when 'identificador' then 'ident' when 'operador' then 'op' else 'erro' end")

def lexer_copia(lexer_c1_texto):
    """cópia mecânica do trecho do lexer de C1: pc1_* -> pc1i_*, entrada pc1_entrada -> pc1i_entrada."""
    s = re.sub(r'\bpc1_(lim|ent|tag|pad|tok0|tok|rec0|rec)\b', r'pc1i_\1', lexer_c1_texto)
    s = s.replace('from pc1_entrada e', 'from pc1i_entrada e')
    assert 'pc1_' not in s.replace('pc1i_', ''), 'nome pc1_ restante na cópia do lexer'
    return s

def varredura_copia():
    """cópia mecânica da varredura de C2 (pc1_s0_pad .. pc1_sres) com nomes pc1_t*; jobs em pc1_tjob."""
    s = c2sql.secao_c2()
    seg = s[s.index('pc1_s0_pad as ('):s.index('-- [C2.3]')]
    seg = re.sub(r'\bpc1_s(?=(0_|1_|0x\b|0y\b|job1\b|job\b|all\b|cc\b|res\b))', 'pc1_t', seg)
    assert not re.search(r'\bpc1_s', seg)
    return seg.rstrip().rstrip(',')

def secao_c3(lexer_c1_texto):
    k = KIND_SQL.format(t='t.tipo')
    return f"""pc1_i2_ent as (
  select r.id, r.caminho, e.texto, r.caminho[cardinality(r.caminho)] = 'definicao' as defin
  from pc1_res r join pc1_entrada e on e.id = r.id and e.caminho = r.caminho
  where r.estado = 'MASCARADO_PC1'
),
-- [C3.1] sem_comentarios(original): linha -> '' (ou ' ' logo depois de CR); bloco -> ' ' se a saída não termina em espaço
pc1_i2_t0 as (
  select t.id, t.caminho, t.n, t.tok, t.tipo = 'comentario' as com,
         sum(case when t.tipo <> 'comentario' then 1 else 0 end) over (partition by t.id, t.caminho order by t.n) as run
  from pc1_tok t
  where t.modo = 'on' and exists (select 1 from pc1_i2_ent i where i.id = t.id and i.caminho = t.caminho)
),
pc1_i2_t1 as (
  select x.*, coalesce(max(case when not x.com then right(x.tok, 1) end) over (partition by x.id, x.caminho, x.run), '') as ult
  from pc1_i2_t0 x
),
pc1_i2_t2 as (
  select y.*, y.com and ((left(y.tok, 2) <> '--' and y.ult not in (' ', E'\\t', E'\\n', E'\\r')) or (left(y.tok, 2) = '--' and y.ult = E'\\r')) as poe
  from pc1_i2_t1 y
),
pc1_i2_semc as (
  select z.id, z.caminho,
         string_agg(case when not z.com then z.tok when z.poe and z.rk = 1 then ' ' else '' end, '' order by z.n) as sem
  from (select w.*, row_number() over (partition by w.id, w.caminho, w.run, w.poe order by w.n) as rk from pc1_i2_t2 w) z
  group by z.id, z.caminho
),
-- [C3.2] textos a lexar: sem_comentarios ('#s') e saída da cadeia ('#c')
pc1i_entrada as (
  select s.id, s.caminho || array['#s'] as caminho, s.sem as texto
  from pc1_i2_semc s join pc1_i2_cadeia c on c.id = s.id and c.caminho = s.caminho
  where c.saida_cadeia not like '[omitido: %'
  union all
  select c.id, c.caminho || array['#c'], c.saida_cadeia
  from pc1_i2_cadeia c join pc1_i2_ent i on i.id = c.id and i.caminho = c.caminho
  where c.saida_cadeia not like '[omitido: %'
),
-- >>> cópia mecânica do lexer E1 de C1 (pc1_* -> pc1i_*)
{lexer_copia(lexer_c1_texto)},
-- <<< fim da cópia do lexer
pc1_i2_lim as (
  select e.id, e.caminho[1:cardinality(e.caminho) - 1] as caminho,
         bool_or(not e.lexavel or exists (select 1 from pc1i_rec r where r.id = e.id and r.caminho = e.caminho and r.tokens > (select l.max_tokens from pc1i_lim l))) as fora
  from pc1i_ent e group by e.id, e.caminho[1:cardinality(e.caminho) - 1]
),
-- [C3.3] unidades: tokens não espaço; '[' seguido do token 'omitido' até o primeiro ']' = uma unidade 'mask'
pc1_i2_u0 as (
  select t.id, t.caminho[1:cardinality(t.caminho) - 1] as caminho, t.caminho[cardinality(t.caminho)] as qual, t.n, t.tok, t.tipo,
         {k} as kind,
         t.tok = '[' and t.tipo = 'operador' and lead(t.tok) over (partition by t.id, t.caminho order by t.n) = 'omitido' as abre,
         min(case when t.tok = ']' then t.n end) over (partition by t.id, t.caminho order by t.n rows between current row and unbounded following) as prox_fecha
  from pc1i_tok t where t.modo = 'on'
),
pc1_i2_u1 as (
  select u.*, min(case when u.abre then u.n end) over (partition by u.id, u.caminho, u.qual, u.prox_fecha) as ini_mask
  from pc1_i2_u0 u
),
pc1_i2_u2 as (
  select u.*, (u.ini_mask is not null and u.prox_fecha is not null and u.n >= u.ini_mask) as na_mask,
         (u.ini_mask is not null and u.prox_fecha is not null and u.n = u.ini_mask) or
           (not (u.ini_mask is not null and u.prox_fecha is not null and u.n >= u.ini_mask) and u.tipo <> 'espaco') as eh_unid
  from pc1_i2_u1 u
),
pc1_i2_u3 as (
  select u.*, sum(case when u.eh_unid then 1 else 0 end) over (partition by u.id, u.caminho, u.qual order by u.n) - case when u.eh_unid then 1 else 0 end as idx
  from pc1_i2_u2 u
),
pc1_i2_unid as (
  select u.id, u.caminho, u.qual, u.idx,
         case when u.na_mask then 'mask' else u.kind end as kind,
         case when u.na_mask then (select string_agg(v.tok, '' order by v.n) from pc1_i2_u0 v
                                    where v.id = u.id and v.caminho = u.caminho and v.qual = u.qual and v.n between u.ini_mask and u.prox_fecha)
              else u.tok end as tok
  from pc1_i2_u3 u where u.eh_unid
),
pc1_i2_nunid as (
  select e.id, e.caminho[1:cardinality(e.caminho) - 1] as caminho, e.caminho[cardinality(e.caminho)] as qual,
         (select count(*) from pc1_i2_unid u where u.id = e.id and u.caminho = e.caminho[1:cardinality(e.caminho) - 1] and u.qual = e.caminho[cardinality(e.caminho)]) as nu,
         exists (select 1 from pc1_i2_u0 u where u.id = e.id and u.caminho = e.caminho[1:cardinality(e.caminho) - 1] and u.qual = e.caminho[cardinality(e.caminho)]
                   and u.abre and u.prox_fecha is null) as mask_aberta
  from pc1i_ent e
),
pc1_i2_lac as (
  select u.id, u.caminho, u.qual, u.idx as c, string_agg(u.tok, '' order by u.n) as w
  from pc1_i2_u3 u where u.tipo = 'espaco' and not u.na_mask
  group by u.id, u.caminho, u.qual, u.idx
),
-- U1/U2: mesmas unidades (literal da entrada pode virar literal ou mask na saída)
pc1_i2_alin as (
  select i.id, i.caminho,
         coalesce((select a.mask_aberta or b.mask_aberta or a.nu <> b.nu from pc1_i2_nunid a, pc1_i2_nunid b
                    where a.id = i.id and a.caminho = i.caminho and a.qual = '#s' and b.id = i.id and b.caminho = i.caminho and b.qual = '#c'), true) as u1,
         exists (select 1 from pc1_i2_unid a join pc1_i2_unid b on b.id = a.id and b.caminho = a.caminho and b.qual = '#c' and b.idx = a.idx
                  where a.id = i.id and a.caminho = i.caminho and a.qual = '#s'
                    and not ((a.kind = 'lit' and b.kind in ('mask', 'lit')) or (a.kind = b.kind and a.tok = b.tok))) as u2
  from pc1_i2_ent i
),
-- [C3.4] comentários do original: unidade anterior (contagem crua), nº de quebras e recuo na lacuna antes dele
pc1_i2_c0 as (
  select t.id, t.caminho, t.n, t.tok, t.tipo,
         sum(case when t.tipo not in ('espaco', 'comentario') then 1 else 0 end) over (partition by t.id, t.caminho order by t.n) as u,
         max(case when t.tipo not in ('espaco', 'comentario') then t.n end) over (partition by t.id, t.caminho order by t.n) as ult_unid
  from pc1_tok t
  where t.modo = 'on' and exists (select 1 from pc1_i2_ent i where i.id = t.id and i.caminho = t.caminho)
),
pc1_i2_coms as (
  select c.id, c.caminho, row_number() over (partition by c.id, c.caminho order by c.n) as k, c.u as c, left(c.tok, 2) = '--' as linha,
         array_length(g.p, 1) - 1 as nq, length(g.p[array_length(g.p, 1)]) as rec
  from pc1_i2_c0 c
  cross join lateral (select regexp_split_to_array(coalesce((select string_agg(x.tok, '' order by x.n) from pc1_i2_c0 x
                                                               where x.id = c.id and x.caminho = c.caminho and x.tipo = 'espaco'
                                                                 and x.n > coalesce(c.ult_unid, 0) and x.n < c.n), ''), E'\\r\\n|\\r|\\n') as p) g
  where c.tipo = 'comentario'
),
-- quebras de cada lacuna da saída da cadeia: posição logo depois de cada quebra (CRLF conta uma vez)
pc1_i2_qb as (
  select l.id, l.caminho, l.c, q.k, q.p
  from pc1_i2_lac l cross join lateral (
    select row_number() over (order by m.o) as k, sum(length(m.t[1])) over (order by m.o) as p, m.t[1] ~ E'^[\\r\\n]' as qb
    from regexp_matches(l.w, E'(\\r\\n|\\r|\\n|[^\\r\\n]+)', 'g') with ordinality m(t, o)) q0
  cross join lateral (select q0.k, q0.p) q
  where l.qual = '#c' and q0.qb
),
pc1_i2_qb2 as (
  select q.id, q.caminho, q.c, row_number() over (partition by q.id, q.caminho, q.c order by q.k) as k, q.p from pc1_i2_qb q
),
-- [C3.5] inserção (P1/P2), comentário a comentário, com a posição do marcador anterior na mesma lacuna (CTE recursiva)
pc1_i2_rec as (
  select c.id, c.caminho, c.k, c.c, c.linha, s.j, s.falha
  from pc1_i2_coms c
  cross join lateral (select case when c.c > nb.nu then 'IDX_lacuna_inexistente'
                   when c.nq > qn.nq_lac then 'P1_quebras_de_linha_a_menos_na_lacuna'
                   when c.linha and c.c <> nb.nu and not exists (select 1 from pc1_i2_qb2 q where q.id = c.id and q.caminho = c.caminho and q.c = c.c and q.p - 1 >= j2.j)
                     then 'P2_marcador_de_linha_sem_quebra_depois' end as falha, j2.j
    from (select n.nu from pc1_i2_nunid n where n.id = c.id and n.caminho = c.caminho and n.qual = '#c') nb
    cross join lateral (select coalesce((select l.w from pc1_i2_lac l where l.id = c.id and l.caminho = c.caminho and l.qual = '#c' and l.c = c.c), '') as w) lw
    cross join lateral (select count(*) as nq_lac from pc1_i2_qb2 q where q.id = c.id and q.caminho = c.caminho and q.c = c.c) qn
    cross join lateral (select coalesce((select q.p from pc1_i2_qb2 q where q.id = c.id and q.caminho = c.caminho and q.c = c.c and q.k = c.nq), 0)::int as p0) p0
    cross join lateral (select (p0.p0 + least(c.rec, length(substring(substr(lw.w, p0.p0 + 1) from E'^[ \\t]*'))))::int as j0) j0
    cross join lateral (select case when null::int = c.c and null::int > j0.j0 then null::int else j0.j0 end as j1) j1
    cross join lateral (select case when c.linha then j1.j1 + length(substring(substr(lw.w, j1.j1 + 1) from E'^[ \\t\\f]*')) else j1.j1 end as j) j2) s
  where c.k = 1
  union all
  select c.id, c.caminho, c.k, c.c, c.linha, s.j, s.falha
  from pc1_i2_rec r
  join pc1_i2_coms c on c.id = r.id and c.caminho = r.caminho and c.k = r.k + 1
  cross join lateral (select case when c.c > nb.nu then 'IDX_lacuna_inexistente'
                   when c.nq > qn.nq_lac then 'P1_quebras_de_linha_a_menos_na_lacuna'
                   when c.linha and c.c <> nb.nu and not exists (select 1 from pc1_i2_qb2 q where q.id = c.id and q.caminho = c.caminho and q.c = c.c and q.p - 1 >= j2.j)
                     then 'P2_marcador_de_linha_sem_quebra_depois' end as falha, j2.j
    from (select n.nu from pc1_i2_nunid n where n.id = c.id and n.caminho = c.caminho and n.qual = '#c') nb
    cross join lateral (select coalesce((select l.w from pc1_i2_lac l where l.id = c.id and l.caminho = c.caminho and l.qual = '#c' and l.c = c.c), '') as w) lw
    cross join lateral (select count(*) as nq_lac from pc1_i2_qb2 q where q.id = c.id and q.caminho = c.caminho and q.c = c.c) qn
    cross join lateral (select coalesce((select q.p from pc1_i2_qb2 q where q.id = c.id and q.caminho = c.caminho and q.c = c.c and q.k = c.nq), 0)::int as p0) p0
    cross join lateral (select (p0.p0 + least(c.rec, length(substring(substr(lw.w, p0.p0 + 1) from E'^[ \\t]*'))))::int as j0) j0
    cross join lateral (select case when r.c = c.c and r.j > j0.j0 then r.j else j0.j0 end as j1) j1
    cross join lateral (select case when c.linha then j1.j1 + length(substring(substr(lw.w, j1.j1 + 1) from E'^[ \\t\\f]*')) else j1.j1 end as j) j2) s
  where r.falha is null
),
pc1_i2_pfalha as (
  select r.id, r.caminho, (array_agg(r.falha order by r.k) filter (where r.falha is not null))[1] as falha
  from pc1_i2_rec r group by r.id, r.caminho
),
-- [C3.6] montagem: lacunas da saída da cadeia com os marcadores + unidades da saída da cadeia
pc1_i2_pecas as (
  select g.id, g.caminho, g.c, 0 as ord, x.pk, x.peca
  from (select n.id, n.caminho, gs.c from pc1_i2_nunid n cross join lateral generate_series(0, n.nu::int) gs(c) where n.qual = '#c') g
  cross join lateral (
    select coalesce((select l.w from pc1_i2_lac l where l.id = g.id and l.caminho = g.caminho and l.qual = '#c' and l.c = g.c), '') as w) lw
  cross join lateral (
    select r.k as pk, substr(lw.w, coalesce(lag(r.j) over (order by r.k), 0) + 1, r.j - coalesce(lag(r.j) over (order by r.k), 0))
                      || case when r.linha then {E(ML)} else {E(MB)} end as peca
    from pc1_i2_rec r where r.id = g.id and r.caminho = g.caminho and r.c = g.c
    union all
    select 2147483647, substr(lw.w, coalesce((select max(r.j) from pc1_i2_rec r where r.id = g.id and r.caminho = g.caminho and r.c = g.c), 0) + 1)) x
  union all
  select u.id, u.caminho, u.idx, 1, 0, u.tok from pc1_i2_unid u where u.qual = '#c'
),
pc1_i2_final as (
  select p.id, p.caminho, string_agg(p.peca, '' order by p.c, p.ord, p.pk) as final
  from pc1_i2_pecas p group by p.id, p.caminho
),
pc1_i2_pre as (
  select i.id, i.caminho, i.texto, i.defin, cd.saida_cadeia, f.final,
         case
           when cd.saida_cadeia is null then null
           when cd.saida_cadeia like '[omitido: %' then 'cadeia_omitiu'
           when coalesce(lm.fora, true) then 'LIM_lexer'
           when al.u1 then 'U1_unidades_nao_alinham'
           when al.u2 then 'U2_unidade_nao_literal_mudou'
           when pf.falha is not null then pf.falha
         end as motivo_pre
  from pc1_i2_ent i
  left join pc1_i2_cadeia cd on cd.id = i.id and cd.caminho = i.caminho
  left join pc1_i2_lim lm on lm.id = i.id and lm.caminho = i.caminho
  left join pc1_i2_alin al on al.id = i.id and al.caminho = i.caminho
  left join pc1_i2_pfalha pf on pf.id = i.id and pf.caminho = i.caminho
  left join pc1_i2_final f on f.id = i.id and f.caminho = i.caminho
),
-- [C3.7] verificação final V1/V2/V3 (cópia mecânica da varredura de C2)
pc1_tjob as (
  select p.id, p.caminho, 'f'::text as fonte, v.modo, p.defin, 0::bigint as base, p.final as texto
  from pc1_i2_pre p cross join (values ('on'), ('off')) v(modo) where p.saida_cadeia is not null and p.motivo_pre is null
  union all
  select p.id, p.caminho, 'c'::text, v.modo, p.defin, 0::bigint, p.saida_cadeia
  from pc1_i2_pre p cross join (values ('on'), ('off')) v(modo) where p.saida_cadeia is not null and p.motivo_pre is null
),
{varredura_copia()},
pc1_i2_res as (
  select p.id, p.caminho,
         case when m.motivo is null then 'MASCARADO_I2' when m.motivo = 'cadeia_omitiu' then 'OMITIDO_CADEIA' else 'OMITIDO_I2' end as estado,
         case when m.motivo is null then p.final when m.motivo = 'cadeia_omitiu' then p.saida_cadeia else {E(OM)} end as saida,
         m.motivo
  from pc1_i2_pre p
  left join pc1_tres f1 on f1.id = p.id and f1.caminho = p.caminho and f1.fonte = 'f' and f1.modo = 'on'
  left join pc1_tres c1 on c1.id = p.id and c1.caminho = p.caminho and c1.fonte = 'c' and c1.modo = 'on'
  left join pc1_tres f2 on f2.id = p.id and f2.caminho = p.caminho and f2.fonte = 'f' and f2.modo = 'off'
  left join pc1_tres c2 on c2.id = p.id and c2.caminho = p.caminho and c2.fonte = 'c' and c2.modo = 'off'
  cross join lateral (select case
           when p.motivo_pre is not null then p.motivo_pre
           when f1.err is not null or c1.err is not null then 'V1_saida_nao_varre'
           when f1.naocom <> c1.naocom or not f1.comok or f1.cc then 'V2_tokens_ou_comentarios_diferentes'
           when f2.err is not null or c2.err is not null then 'V1_saida_nao_varre'
           when f2.naocom <> c2.naocom or not f2.comok or f2.cc then 'V2_tokens_ou_comentarios_diferentes'
           when array(select x[1] from regexp_matches(p.final, {E('(' + FORMA + ')')}, 'g') x) <> array(select x[1] from regexp_matches(p.saida_cadeia, {E('(' + FORMA + ')')}, 'g') x)
             then 'V3_forma_dolar_diferente'
         end as motivo) m
  where p.saida_cadeia is not null
)"""

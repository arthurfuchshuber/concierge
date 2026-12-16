# Os 51 mutantes de h3b-r10-e3/MUTANTES-E3.tsv (CE3-12), como substituições exatas no GERADOR da E3 (gerador/*.py)
# aplicadas numa cópia temporária; a cópia regenera a sombra (gera-sombra-e3.py) e a consulta mutante roda contra os
# casos matadores. Cada substituição confere o número exato de ocorrências (senão a mutação "não se aplica" e o
# mutante conta como falha do teste, nunca como morto).
# matadores: 'M:<id>' = caso da matriz (com a injeção dele, se houver); 'O:<chave>' = linha do oráculo v4;
# 'regra:<Rn>' = até 5 linhas do oráculo cuja linha de base usa a regra Rn em algum literal (quando o caso citado na
# lista congelada não existe com esse nome no oráculo v4, como "O11").
import os, shutil, subprocess, sys

P, I, T, C, PRE = 'e3_campo.py', 'e3_interp.py', 'e3_tipos.py', 'e3_campo.py', 'e3_pre.py'
DL = "               from pu p) x"


def dl(cond):
    """filtro na entrada da decisão por literal: descarta os fatos que satisfazem cond (regra/evidência desligada)"""
    return [(I, DL, f"               from pu p where not ({cond})) x", 1)]


M = lambda *ids: ['M:' + i for i in ids]
MUTANTES = {
    # ---- cessão do G6
    # C-G6-2 inteira desligada (associação e classe do nome): na E2 a nome_classe só existe com associação EXATA
    # (sb2_din: junção com sb2_nome só quando assoc = 'EXATA'), então tirar só a 1ª metade seria equivalente
    'M01': dict(subs=[(C, "({d}) ->> 'classe' = 'EXATA' and ({d}) ->> 'nome_classe' in ('FORTE', 'AMBIGUO') and e.ok", "e.ok", 1)],
                matadores=M('Y16', 'Y05', 'Y09')),
    # Y18 (nome FRACO) também falha em C-G6-3 (R2 não mascara sob nome FRACO): matador complementar = Y16b com a
    # classe do nome da anotação DIN trocada para FRACO (o resto do caso cederia)
    'M02': dict(subs=[(C, "({d}) ->> 'nome_classe' in ('FORTE', 'AMBIGUO')", "({d}) ->> 'nome_classe' in ('FORTE', 'AMBIGUO', 'FRACO')", 1)],
                matadores=M('Y18') + ['J:Y16b:din_nome_fraco']),
    # associação EXATA por alias aceita como prova (a C-G6-3, que exige máscara R1/R2/R8 no literal de topo, é pulada)
    'M03': dict(subs=[(C, "where dc.i is null or dc.dec <> 'MASCARAR' or dc.regra !~ 'R1|R2|R8')",
                       "where coalesce(({d}) ->> 'via', '') <> 'alias' and (dc.i is null or dc.dec <> 'MASCARAR' or dc.regra !~ 'R1|R2|R8'))", 1)],
                matadores=M('Y08', 'RC17')),
    'M04': dict(subs=[(C, "(dc.ev in ('(a)', '(c)')", "(dc.ev in ('(a)', '(c)', '(f)')", 1),
                      (C, "e.cls[t.i] in ('FORTE', 'AMBIGUO', 'FRACO')", "coalesce(e.cls[t.i], 'FRACO') in ('FORTE', 'AMBIGUO', 'FRACO', 'NENHUM')", 1)],
                matadores=M('Y13')),
    # AR01 só tem literal aninhado (f) (é o matador do M04): matador complementar com literal aninhado (b) (chave de
    # jsonb_build_object dentro da subconsulta), mesma forma do AR01
    'M05': dict(subs=[(C, "(dc.ev in ('(a)', '(c)')", "(dc.ev in ('(a)', '(c)', '(b)')", 1)], matadores=M('AR01') + ['X:AR01b']),
    # K24/K25 não têm segmento G6 (o g6 do campo é '-'): matador complementar = Y16b com a montagem devolvendo o
    # texto original (literal de topo sem marcador), que a C-G6-6 tem de recusar
    'M06': dict(subs=[(C, "and pr.cede and {CG66}, false) as cede", "and pr.cede, false) as cede", 1)],
                matadores=M('K24', 'K25') + ['J:Y16b:proj_original']),
    'M07': dict(subs=[(C, "or coalesce(l.ct, o.ct) is not null as nav) g6", "and false as nav) g6", 1)], matadores=M('Y12')),
    'M08': dict(subs=[(C, "                          and s.modo = 'on') x order by x.ord, x.n limit 1) end,",
                       "                          and s.modo = 'on' and not exists (select 1 from sb3_seg z2 where z2.id = s.id and z2.cede)) x order by x.ord, x.n limit 1) end,", 1),
                      (C, "where (x.v -> 1) is distinct from 'true'::jsonb), false) as cede",
                       "where (x.v -> 1) is distinct from 'true'::jsonb) or exists (select 1 from jsonb_array_elements(p.seg) y(v) where (y.v -> 1) = 'true'::jsonb), false) as cede", 1)],
                matadores=M('Y22', 'Y11')),
    # a E3 não tem camada [9]: a única outra origem de MASCARAR é a regra U; Y14 falha antes em C-G6-2 (nome NENHUM),
    # matador complementar = Y08 (associação EXATA, nome FORTE, literal de topo mascarado só pela U)
    'M09': dict(subs=[(C, "dc.regra !~ 'R1|R2|R8'", "dc.regra !~ 'R1|R2|R8|U'", 1)], matadores=M('Y14', 'Y08')),
    # ---- contrato da candidata
    'M10': dict(subs=[(C, "              when e.candidata is null then 'G8:candidata_ausente'\n", "", 1)], matadores=M('K01', 'K21')),
    'M11': dict(subs=[(C, "              when e.candidata is distinct from e.texto and e.candidata ~ {ESPRE} then 'G8:candidata_vazia'\n", "", 1)], matadores=M('K02', 'K03', 'K04')),
    'M12': dict(subs=[(C, r"\\\\u2000-\\\\u200d", r"\\\\u2000-\\\\u200a", 1), (C, r"\\\\u3000\\\\ufeff]*$", r"\\\\u3000]*$", 1)], matadores=M('K05', 'K06', 'K10')),
    'M13': dict(subs=[(C, "when e.candidata is distinct from e.texto and e.candidata ~ {ESPRE}", "when e.candidata ~ {ESPRE}", 1)], matadores=M('K18', 'K19')),
    'M14': dict(subs=[(C, "when coalesce(al.classe = 'INDETERMINADO', e.candidata is distinct from e.texto)", "when coalesce(false, e.candidata is distinct from e.texto)", 1)], matadores=M('K11')),
    'M15': dict(subs=[(C, "left join lateral (select a.classe from sb3_anot a", "left join lateral (select case when a.evidencia ->> 'motivo' in ('marcador_invalido', 'texto_com_marcador', 'literal_divergente') then 'R9_COBRE' else a.classe end as classe from sb3_anot a", 1)],
                matadores=M('K12', 'K13')),
    'M16': dict(subs=[(C, "              when r.vest is null then 'G8:erro_residual'\n", "", 1)], matadores=M('K20')),
    # ---- regras / E2
    'M17': dict(subs=[(T, "(e.issq[st.i] or e.fn[st.i] in ({R1C}))", "(e.fn[st.i] in ({R1C}))", 1),
                      (T, "select s.i, 0, {C('STMTS', o='2 * s.i', a='s.i + 1', b='e.mt[s.i]')} from unnest(st.r) s(i) where e.tok[s.i] = '(' and e.mt[s.i] < w.b and e.issq[s.i]",
                       "select s.i, 0, {C('STMTS', o='2 * s.i', a='s.i + 1', b='e.mt[s.i]')} from unnest(st.r) s(i) where false", 1)],
                matadores=M('AR04', 'Y04')),
    'M18': dict(subs=[(I, "select f.j ->> 'm' as m, f.fp, f.ctp, f.tp, f.sq from f where f.k = 'G9'", "select f.j ->> 'm' as m, f.fp, f.ctp, f.tp, f.sq from f where f.k = 'G9' and f.j ->> 'm' <> 'chave_dinamica'", 1)],
                matadores=M('AR06', 'AR07', 'RC09')),
    'M19': dict(subs=[("e3_macros.py", "when exists (select 1 from generate_subscripts(e.dbi, 1) _ud where e.dbi[_ud] = _uu.a and e.dbf[_ud] = _uu.b - 1)", "when false", 1)], matadores=M('RC10')),
    'M20': dict(subs=[(I, "and e.isid[o - 1] and n.nm in ({lst(R8_FUN)})", "and e.isid[o - 1] and n.nm in ('concat', 'concat_ws')", 1)], matadores=M('RC14', 'RC15')),
    'M21': dict(subs=[(I, "and e.isid[o - 1] and n.nm in ({lst(R8_FUN)})", "and e.isid[o - 1] and o > 3 and e.tok[o - 2] = '.' and e.low[o - 3] = 'pg_catalog' and n.nm in ({lst(R8_FUN)})", 1)], matadores=M('RC13')),
    'M22': dict(subs=[(T, "where e.frag[l] and not exists (select 1 from generate_subscripts(e.dki, 1) d", "where false and e.frag[l] and not exists (select 1 from generate_subscripts(e.dki, 1) d", 1)], matadores=M('RC21')),
    'M23': dict(subs=[(PRE, "when bool_or((s.lit or s.isid) and not (s.tem_nome and s.tem_dec and s.tem_pos)) then 2", "when false then 2", 1)], matadores=M('AN01')),
    'M24': dict(subs=[(PRE, "case when coalesce(m.dup, false) then 1", "case when false then 1", 1)], matadores=M('AN03')),
    # associação INDETERMINADO passa na C-G6-2 como se fosse EXATA (sem nome: a classe do nome não é exigida)
    'M25': dict(subs=[(C, "({d}) ->> 'classe' = 'EXATA' and ({d}) ->> 'nome_classe' in ('FORTE', 'AMBIGUO')",
                       "(({d}) ->> 'classe' = 'EXATA' and ({d}) ->> 'nome_classe' in ('FORTE', 'AMBIGUO') or ({d}) ->> 'classe' = 'INDETERMINADO')", 1)],
                matadores=M('Y16', 'Y05')),
    'M26': dict(subs=[(I, "in ('CHAVE', 'CLASSIFICADOR')", "in ('CHAVE', 'CLASSIFICADOR', 'DESCONHECIDO')", 6)], matadores=M('AN08', 'AN10')),
    'M27': dict(subs=[(T, "union all select s.i, 0, {PUT('2 * s.i', 's.i', 'MASCARAR', \"w.j ->> 'regra'\")} from unnest(st.r) s(i) where e.lit[s.i]\"",
                       "union all select s.i, 0, {PUT('2 * s.i', 's.i', 'MASCARAR', \"w.j ->> 'regra'\")} from unnest(st.r) s(i) where e.lit[s.i] and not (s.i > 2 and e.tok[s.i - 1] = '(' and e.fn[s.i - 1] = 'concat_ws')\"", 1)],
                matadores=M('RC03', 'RC18')),
    'M28': dict(subs=[("e3_macros.py", "      select _cr.* from (select _cq.p[1] as a2, _cq.p[2] as b2 from (select {STRIPP('_cc.a', '_cc.b')} as p) _cq) _cs",
                       "      select _cr.* from (select _cc.a as a2, _cc.b as b2) _cs", 1)], matadores=M('AR03'),
                equivalente=('o átomo entre parênteses entra no grupo como RANGE e a R4 mascara todo literal do RANGE '
                             '(modelo e3ref: group(), RANGE em G; resolve_group); parar o achatamento no parêntese não muda '
                             'o conjunto mascarado (2 mutações diferentes conferidas, AR02/AR03/AR10/AR11 iguais)')),
    # ---- regras desligadas (a máscara da regra não acontece; o literal cai na regra seguinte ou na U)
    'MR1': dict(subs=dl("p.dec = 'MASCARAR' and p.regra ~ '^R1'"), matadores=M('FN04', 'K17', 'Y02')),
    'MR2': dict(subs=dl("p.dec = 'MASCARAR' and p.regra ~ '^R2'"), matadores=M('FN01', 'FN02', 'AN05')),
    'MR3': dict(subs=dl("p.dec = 'MASCARAR' and p.regra ~ '^R3'"),
                matadores=['O:L3a', 'O:L3b', 'O:L3c', 'O:L4a', 'O:L4b', 'O:L4c', 'O:L4d', 'O:L4e', 'O:L4f', 'O:L4g',
                           'O:T01#r7', 'O:T02#r7', 'O:T03#r7', 'O:T04#r7', 'O:T05#r7']),
    'MR4': dict(subs=dl("p.dec = 'MASCARAR' and p.regra ~ '^R4'"), matadores=M('AR02', 'AR10', 'AR11')),
    'MR5': dict(subs=dl("p.dec = 'MASCARAR' and p.regra ~ '^R5'"), matadores=['regra:R5']),
    'MR6': dict(subs=[(T, "     when x.temgat then jsonb_build_array({G9('associacao_indeterminavel')})\n", "     when x.temgat then '[]'::jsonb\n", 1)],
                matadores=['O:E04#157-sql', 'O:E05#r7', 'O:E06#r7', 'O:E07#r7', 'O:L3d']),
    'MR7': dict(subs=[(T, "              where a.v ->> 2 is null and a.u ->> 't' = 'LIT'\n", "              where false\n", 1),
                      (T, "from ua a where a.v ->> 2 is null and {UTRIG('a.u')}", "from ua a where false", 1)],
                matadores=['O:L3e', 'O:T08#r7']),
    'MR8': dict(subs=dl("p.dec = 'MASCARAR' and p.regra ~ '\\+R8'"), matadores=M('FN01', 'FN03', 'RC05', 'RC23')),
    'MR9': dict(subs=[(T, "e.kwv[g] = 'search_path' and g > w.a", "false and e.kwv[g] = 'search_path' and g > w.a", 1)], matadores=['O:R10G02']),
    # ---- evidências desligadas (o PRESERVAR com essa evidência deixa de existir)
    'MEa': dict(subs=dl("p.dec = 'PRESERVAR' and p.ev = '(a)'"), matadores=M('AN07', 'AN09', 'AN11')),
    'MEb': dict(subs=dl("p.dec = 'PRESERVAR' and p.ev = '(b)'"), matadores=M('FN04', 'K17', 'AR08')),
    'MEc': dict(subs=dl("p.dec = 'PRESERVAR' and p.ev = '(c)'"), matadores=M('AR02', 'AR10')),
    'MEd': dict(subs=dl("p.dec = 'PRESERVAR' and p.ev = '(d)'"),
                matadores=['O:R10E01', 'O:R10E02', 'O:R10E03', 'O:R10G04', 'O:R10G21']),
    'MEe': dict(subs=dl("p.dec = 'PRESERVAR' and p.ev = '(e)'"), matadores=['O:R10G02']),
    'MEf': dict(subs=[(I, "coalesce(d.dec, case when e.trig[g] and not e.nev[g] then 'MASCARAR' else 'PRESERVAR' end) as dec",
                       "coalesce(d.dec, case when e.trig[g] and not e.nev[g] then 'MASCARAR' when e.nev[g] then 'PRESERVAR' else 'MASCARAR' end) as dec", 1)],
                matadores=M('RC11', 'RC22', 'AR05')),
    # ---- passos da §2.1
    'MP1': dict(subs=[(C, "           (select string_agg(g, ';' order by g) from unnest(r.port) g where g in ('G1', 'G2', 'G3', 'G4', 'G5', 'G7')),\n", "           null,\n", 1)],
                matadores=M('Y12', 'AN04', 'AN06')),
    'MP2': dict(subs=[(C, "           coalesce(l.ct, o.ct),\n", "           null,\n", 1)], matadores=M('AN01', 'AN02', 'AN03')),
    'MP3': dict(subs=[(C, "case when f.g8 is not null then 'OMITIDO' else f.decisao_regras end as decisao_e3", "f.decisao_regras as decisao_e3", 1)],
                matadores=M('K01', 'K02', 'K11', 'K13')),
    'MP4': dict(subs=[(C, "           'G9:' || coalesce(l.g9, o.g9),\n", "           null,\n", 1)], matadores=M('AR06', 'AR07', 'RC09')),
    'MP5': dict(subs=[(C, "           case when g6.nav then null\n", "           case when true then null\n", 1)], matadores=M('Y06', 'RC01', 'RC14')),
    'MP6': dict(subs=[(C, "case when pj.texto is null and e.texto is not null then 'G8:projecao_ausente'", "case when false then 'G8:projecao_ausente'", 1),
                      (C, "when pj.texto = '' and e.texto <> '' then 'G8:projecao_vazia' end", "when false then 'G8:projecao_vazia' end", 1)],
                matadores=M('K24', 'K25')),
    'MP7': dict(subs=[(C, "when exists (select 1 from jsonb_each(f.dec) x(k, v) where x.v ->> 0 = 'MASCARAR') then 'MASCARADO'", "when false then 'MASCARADO'", 1)], matadores=M('FN01', 'AR02')),
    'MP8': dict(subs=[(C, "else 'INALTERADO' end as decisao_regras", "else 'MASCARADO' end as decisao_regras", 1)], matadores=M('RC11', 'AN07', 'K18')),
}


# matadores complementares (fora da matriz congelada; registrados como tais no resultado)
EXTRAS = {
    'AR01b': "h := jsonb_build_object('Authorization', 'Bearer ' || (select jsonb_build_object('apikey', v_p)::text));",
}
# injeções complementares: (âncora no SQL da sombra, substituição) com {q} = id do caso como literal SQL
ANOT = "sb3_anot as (select a.id, a.componente, a.alvo, a.posicao, a.valor, a.classe, a.evidencia from sb2_anot a)"
INJ = {
    'din_nome_fraco': (ANOT, "sb3_anot as (select a.id, a.componente, a.alvo, a.posicao, a.valor, a.classe, "
                             "case when a.id = {q} and a.componente = 'DIN' and a.evidencia ->> 'nome_classe' in ('FORTE', 'AMBIGUO') "
                             "then jsonb_set(a.evidencia, '{{nome_classe}}', '\"FRACO\"') else a.evidencia end from sb2_anot a)"),
    'proj_original': ("sb3_projf as (select p.id, p.texto_proj as texto from sb3_proj0 p)",
                      "sb3_projf as (select p.id, case when p.id = {q} then p.texto else p.texto_proj end as texto from sb3_proj0 p)"),
}


def injeta_extra(sql, caso, nome):
    a, b = INJ[nome]
    assert sql.count(a) == 1, nome
    return sql.replace(a, b.format(q="'" + caso.replace("'", "''") + "'"))


def aplica(spec, raiz, tmp):
    """cópia de h3b-r10-e1/e2 (bases) e h3b-r10-e3 numa pasta temporária, substituições no gerador e regeneração"""
    d = os.path.join(tmp, 'mutante'); shutil.rmtree(d, ignore_errors=True); os.makedirs(d)
    for p in ('h3b-r10-e1', 'h3b-r10-e2', 'h3b-r10-e3'):
        shutil.copytree(os.path.join(raiz, p), os.path.join(d, p), ignore=shutil.ignore_patterns('__pycache__'))
    for arq, de, para, n in spec['subs']:
        p = os.path.join(d, 'h3b-r10-e3', 'gerador', arq)
        s = open(p, encoding='utf-8').read()
        if s.count(de) != n: raise ValueError(f'{arq}: {s.count(de)} ocorrências (esperado {n}) de {de[:80]!r}')
        open(p, 'w', encoding='utf-8').write(s.replace(de, para))
    saida = os.path.join(d, 'sombra-mutante.sql')
    r = subprocess.run([sys.executable, '-I', '-B', 'gera-sombra-e3.py', os.path.join(d, 'base.sql'), saida],
                       cwd=os.path.join(d, 'h3b-r10-e3'), capture_output=True, text=True, env=dict(os.environ, PYTHONDONTWRITEBYTECODE='1'))
    if r.returncode: raise RuntimeError(r.stderr[-500:] + r.stdout[-300:])
    return open(saida, encoding='utf-8').read()

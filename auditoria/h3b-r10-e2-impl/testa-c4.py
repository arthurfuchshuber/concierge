# L1.1 · C4: testa a INTEGRAÇÃO da PC-1r (C1 lexer, C2 regras, C3 reinserção PC1-I2) com a cadeia da R9 dentro do motor
# engine-pc1.sql (e dos blocos bloco{1..4}-pc1.sql), em cada sessão (standard_conforming_strings on e off), no servidor
# de PGHOST/PGPORT. Autor: Claude (NÃO independente). Só leitura nos bancos.
# Oráculo de comparação = EMULAÇÃO do desenho (h3b-r10-e2-revisao3/emula_pc1r3.py, motor R9 EXATO 43502ea5) mais o
# modelo versionado pc1r_l1_ref.py, como em gera-casos-l1.py: R9 sobre o ORIGINAL dá os metadados; PC-1r do modelo;
# OMITIDO_PC1 -> marcador de omissão; MASCARADO_PC1 -> R9 sobre sem_comentarios(original) com os metadados do original
# forçados e reinsere() do modelo; demais -> R9 sobre o original. comentarios_mascarados: nulo em OMITIDO_PC1 e quando a
# reinserção não dá MASCARADO_I2; senão o cm do modelo (0 em R2/R7); só campo SQL.
#   T9   casos-l1.tsv (28, com LG-01): texto final = final_<versão>_<sessão>, cm = cm_<versão>, modo = modo_original,
#        estado PC-1r = estado_<versão>; situação e chave comentarios_mascarados conferidas (D-L1-4).
#   T10  cadeia REAL contra a emulação, por campo: populações de C2 (PC todos; DF, RI e FZ, semente 4: 250 textos
#        MASCARADO_PC1 pelo modelo + 100 dos demais estados), campos definicao e qual. Critério: texto, modo, motivo, todos_literais e cm iguais à
#        emulação; item de textos_nao_exibidos_integralmente coerente (situação com N = [omitido + cm; chave cm só em
#        campo SQL). Diferença no estado/regra da PC-1r só é EXPLICADA por REF-PC1R-01 se o modelo com os tokens da E1
#        SQL injetados der o estado/regra do SQL (mesmo critério de C2); explicada = listada, texto não comparado.
#   T11  IN-01..06 (revisão 3, vigente com correcao-congelamento-revisao3.tsv): metadados do original preservados,
#        segredo ausente, deve_aparecer presente. CM01–CM17 (adendo, campo/coluna do registro T05#r7 como em
#        mede-comentarios-r9.py): deve_sumir ausente e texto = emulação; deve_permanecer ausente é LISTADO (utilidade).
#   T12  R9 com e sem a PC-1r, por campo, com classificação da diferença:
#        oráculo v4 (935), R9A (529 expressões + 217 funções) e blocos 1–4 sobre t3, t9, tpol e tr (os dois motores na
#        MESMA transação). Campo fora da PC-1r (não SQL ou sem '--' e '/*'): texto, modo, motivo e todos_literais iguais
#        à R9 e item da lista igual à R9 salvo a chave nova comentarios_mascarados (= 0 em campo SQL). Campo da PC-1r:
#        modo/motivo/todos_literais iguais à R9 (roteador inalterado, TA-9) e texto = emulação. Contagens por registro:
#        diferença só em registro com campo da PC-1r.
#        Oráculo remedido: classe obtida (INALTERADO/MASCARADO/OMITIDO) contra esperado_vigente, deve_sumir_vigente,
#        deve_permanecer_vigente (conforme aplica_deve_permanecer) e modo_esperado, nos dois motores; falha nova da
#        PC-1r só é aceita nos 7 registros dos supersedes propostos S-PC1-1..7 (aplicados só em C6).
#        Blocos inteiros (bloco{n}.sql e bloco{n}-pc1.sql, mesma transação): folhas do resultado diferentes só em campos
#        da PC-1r; 55 segredos semeados ausentes da saída da PC-1r em t9 (e nos demais bancos).
#        Suíte R9 (teste-mascara.sql, 747) com o motor trocado por engine-pc1.sql: aprovado por caso; reprovação nova
#        listada caso a caso.
#   TEMPOS por componente (mesmos textos, motor engine-pc1.sql; cada consulta só avalia as CTEs que a saída usa):
#        R9 sem PC-1r (engine.sql), C1 (pc1_tok), C1+C2 (pc1_res), C1+C2+C3 (pc1_i2_res, que puxa a cadeia) e motor
#        inteiro (protegido + contagem), no oráculo e nos blocos de tpol (mediana de 3).
# A regressão de C1, C2 e C3 é feita rodando testa-c1.py (T1/T2; o T3 "R9 byte a byte" deixa de valer a partir de C4
# porque a saída muda por desenho e é substituído pelo T12), testa-c2.py e testa-c3.py com o motor C1+C2+C3+C4.
# Saídas brutas em brutos/<UTC>-c4-<servidor>/ (sem texto de segredo semeado: só contagens), resumo.json,
# SHA256SUMS sobre o conteúdo descomprimido, gzip -9 -n.
# Uso: AUD=... E4DIR=... PSQL="runuser -u postgres -- psql" [PGHOST=/tmp PGPORT=5437] python3 -I -B testa-c4.py
import csv, hashlib, importlib.util, io, json, os, random, re, statistics, subprocess, sys, tempfile, time
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
spec = importlib.util.spec_from_file_location('testa_c2', os.path.join(AQUI, 'testa-c2.py'))
C2 = importlib.util.module_from_spec(spec); spec.loader.exec_module(C2)        # confere as 17 bases e engine-pc1.sql
C1, B, N, L = C2.C1, C2.B, C2.N, C2.L
ENG, ENG0 = C1.ENG, C1.ENG0
dec, sha, q, tem = C2.dec, C2.sha, C2.q, C2.tem
csv.field_size_limit(10**9)
RAIZ = os.path.join(AQUI, '..'); REF = os.path.join(RAIZ, 'h3b-r10-pacote-auditoria-pc1r', 'referencia', 'auditoria')
R3DIR = os.path.join(RAIZ, 'h3b-r10-e2-revisao3'); ADE = os.path.join(RAIZ, 'h3b-r10-e2-adendo')
AUD = os.environ['AUD']; os.environ.setdefault('E4DIR', '/tmp/e4/auditoria/h3b-r10-e4-desenho')
sys.path.insert(1, R3DIR); import emula_pc1r3 as EM
OM = '[omitido: comentário sem delimitação segura]'
A_, Z_ = B.A_, B.Z_
CAMPOS_SQL = ('definicao', 'qual', 'with_check', 'indexdef', 'column_default')

def roda(sql, scs, banco='t3'):
    d = tempfile.mkdtemp(); os.chmod(d, 0o755); p = os.path.join(d, 'q.sql')
    open(p, 'w', encoding='utf-8').write(sql); os.chmod(p, 0o644)
    env = dict(os.environ, PGOPTIONS=f'-c default_transaction_read_only=on -c standard_conforming_strings={scs} -c jit=off')
    t0 = time.perf_counter()
    r = subprocess.run(C2.PSQL + ['-X', '-q', '--csv', '-v', 'ON_ERROR_STOP=1', '-d', banco, '-f', p], capture_output=True, env=env)
    if r.returncode != 0: raise RuntimeError(r.stderr.decode('utf-8', 'replace')[:3000])
    return r.stdout, time.perf_counter() - t0
def linhas(b): return list(csv.reader(io.StringIO(b.decode('utf-8'), newline='')))

# saída por campo: mesmas colunas nos dois motores (no engine.sql as colunas da PC-1r saem vazias)
COLS = ['id', 'caminho', 'campo_sql', 'modo', 'motivo', 'todos_literais', 'texto_seguro', 'original', 'cm', 'e1', 'r1', 'e2', 'm2', 'item',
        'alterados', 'omitidos', 'sql_contexto', 'sql_texto']
def fim(pc1):
    x = ("coalesce(s.comentarios_mascarados::text, 'null') as cm, coalesce(s.pc1_estado, '') as e1, coalesce(s.pc1_regra, '') as r1, coalesce(s.pc1_i2_estado, '') as e2, coalesce(s.pc1_i2_motivo, '') as m2"
         if pc1 else "'null' as cm, '' as e1, '' as r1, '' as e2, '' as m2")
    return f"""
select s.id, array_to_string(s.caminho, '.') as caminho, s.campo_sql::text as campo_sql, s.modo, coalesce(s.motivo_modo_texto, '') as motivo,
       s.todos_literais::text as todos_literais, s.texto_seguro, s.original, {x},
       coalesce((select e::text from jsonb_array_elements(c.textos_nao_exibidos_integralmente) e where e ->> 'caminho' = array_to_string(s.caminho, '.')), '') as item,
       c.textos_alterados_pela_mascara as alterados, c.textos_omitidos_inteiros as omitidos, c.campos_sql_lidos_por_contexto as sql_contexto,
       c.campos_sql_em_modo_texto as sql_texto
from seguros s left join contagem c on c.id = s.id
order by 1, 2;
"""
def por_campo(b): return {(r[0], r[1]): dict(zip(COLS, r)) for r in linhas(b)[1:]}

def pre_casos(itens):
    vals = ',\n'.join('(' + ', '.join(q(x) for x in (o['chave'], o['campo'], o['coluna'], o['entrada'])) + ')' for o in itens)
    return (f"with recursive casos(chave, campo, coluna, entrada) as (values\n{vals}\n),\nb0 as (\n  select c.chave as id,\n"
            "         case when c.coluna = '' then jsonb_build_object(c.campo, c.entrada)\n"
            "              else jsonb_build_object('column_name', c.coluna, c.campo, c.entrada) end as resultado\n  from casos c\n),\n")

# ---------------- emulação do desenho (oráculo de C4) ----------------
def emula(itens, scs, lex=None):
    """itens: dicts chave/campo/coluna/entrada (um campo-alvo por registro). Devolve {chave: dict} do campo-alvo.
    lex: {(texto, modo): tokens} para injetar os tokens da E1 SQL no modelo (REF-PC1R-01)."""
    out = {}
    if not itens: return out
    orig = L.lex
    if lex: L.lex = lambda texto, scs_='on': lex.get((texto, scs_)) or orig(texto, scs_)
    try:
        base = EM.roda(itens, scs)
        idx = {}
        for (k, cam), r in base.items(): idx.setdefault(k, {})[cam] = r
        meta = {k: {cam: {'modo': r['modo'], 'todos_literais': EM._bool(r['todos_literais']), 'motivo': r['motivo'],
                          'aspas': 'true' if "'" in r['original'] else 'false'} for cam, r in d.items()} for k, d in idx.items()}
        pc = {o['chave']: (N.pc1r3(o['campo'], o['entrada']) if o['campo'] in CAMPOS_SQL else ('FORA_PC1', 'R1', o['entrada'], None)) for o in itens}
        msk = [o for o in itens if pc[o['chave']][0] == 'MASCARADO_PC1']
        ri2 = EM.roda([dict(o, entrada=N.sem_comentarios(o['entrada'])) for o in msk], scs, meta) if msk else {}
        for o in itens:
            k = o['chave']; e, g, s, cm = pc[k]; r = idx[k][o['campo']]; i2 = None
            if e == 'OMITIDO_PC1': fin, cmf = OM, None
            elif e == 'MASCARADO_PC1':
                i2, fin = N.reinsere(o['entrada'], ri2[(k, o['campo'])]['texto_seguro'], o['campo']); cmf = cm if i2 == 'MASCARADO_I2' else None
            else: fin, cmf = r['texto_seguro'], (cm if o['campo'] in CAMPOS_SQL else None)
            if o['campo'] in CAMPOS_SQL and e in ('FORA_PC1',) : cmf = 0
            out[k] = {'texto': fin, 'cm': cmf, 'modo': r['modo'], 'motivo': r['motivo'] or '', 'todos_literais': EM._bool(r['todos_literais']),
                      'e1': e, 'r1': g, 'e2': i2 or ''}
    finally: L.lex = orig
    return out

def item_esperado(campo_sql, original, texto, modo, cm):
    """objeto de textos_nao_exibidos_integralmente esperado (D-L1-4), sem caminho/modo/motivo; None se o campo não é listado."""
    if not (texto != original or texto.startswith('[omitido: ') or (campo_sql and modo == 'texto')): return None
    if original.startswith('[omitido: '): sit = 'omitido inteiro pela própria consulta'
    elif texto.startswith('[omitido: '): sit = 'omitido inteiro'
    elif texto != original: sit = f"mascarado em {len(re.findall(r'\[omitido', texto)) + (cm or 0)} trecho(s)"
    else: sit = 'intacto'
    return sit

def confere_item(g, cm_esp):
    """g: linha do motor PC-1r. Confere a situação e a chave comentarios_mascarados do item da lista."""
    sql = g['campo_sql'] == 'true'
    sit = item_esperado(sql, g['original'], g['texto_seguro'], g['modo'], None if g['cm'] == 'null' else int(g['cm']))
    if sit is None: return g['item'] == ''
    if not g['item']: return False
    it = json.loads(g['item'])
    if it.get('situacao') != sit: return False
    if sql: return 'comentarios_mascarados' in it and it['comentarios_mascarados'] == cm_esp
    return 'comentarios_mascarados' not in it

def compara_emulacao(itens, got, scs, W, nome):
    """got: {chave: linha do motor} do campo-alvo. Devolve (divergências, explicadas)."""
    esp = emula(itens, scs)
    div, expl = [], []
    for o in itens:
        k = o['chave']; g = got.get(k); e = esp[k]
        if g is None: div.append((k, 'sem linha')); continue
        cm_g = None if g['cm'] == 'null' else int(g['cm'])
        if (g['e1'] or 'FORA_PC1', g['r1'] or 'R1') != (e['e1'] if e['e1'] != 'FORA_PC1' else 'FORA_PC1', e['r1']) and not (g['e1'] == '' and e['e1'] in ('FORA_PC1',) ) and not (g['e1'] == '' and e['r1'] == 'R2'):
            tk = tokens(o, scs)
            if tk and C2.modelo_injetado(o['campo'], o['entrada'], tk)[:2] == (g['e1'], g['r1']):
                expl.append((k, o['campo'], o['entrada'][:200], (e['e1'], e['r1']), (g['e1'], g['r1']))); continue
        ok = (g['texto_seguro'] == e['texto'] and g['modo'] == e['modo'] and g['motivo'] == e['motivo']
              and g['todos_literais'] == e['todos_literais'] and cm_g == e['cm'] and confere_item(g, e['cm'] if g['campo_sql'] == 'true' else None))
        if not ok:
            div.append((k, o['campo'], o['entrada'][:300], {x: e[x] for x in ('texto', 'cm', 'modo', 'motivo', 'todos_literais', 'e1', 'r1', 'e2')},
                        {x: g[x] for x in ('texto_seguro', 'cm', 'modo', 'motivo', 'todos_literais', 'e1', 'r1', 'e2', 'm2', 'item')}))
    return div, expl

def tokens(o, scs):
    v = f"('0', array['x', '{o['campo']}'], {q(o['entrada'])})"
    out, _ = roda(f"with recursive pc1_entrada(id, caminho, texto) as (values\n{v}\n),\n{C2.TRECHO}\npc1_fim_teste as (select 1)\n"
                  "select json_agg(json_build_array(t.modo, t.tipo, t.tok) order by t.modo, t.n) from pc1_tok t;\n", scs)
    r = linhas(out)[1:]
    return json.loads(r[0][0]) if r and r[0][0] else None

def motor_itens(itens, scs, W, nome, lote=60):
    """roda engine-pc1.sql sobre itens (um registro por item) e devolve {chave: linha do campo-alvo}."""
    got, tempo = {}, 0.0
    for i in range(0, len(itens), lote):
        parte = itens[i:i + lote]
        out, tt = roda(pre_casos(parte) + ENG + fim(True), scs); tempo += tt
        W(f'{nome}-{scs}-{i // lote:03d}.csv', out)
        pc = por_campo(out)
        for o in parte: got[o['chave']] = pc.get((o['chave'], o['campo']))
    return got, tempo

# ---------------- T9 ----------------
def t9(scs, srv, W):
    vv = '16' if srv < 170000 else '17'
    FN = 'CREATE OR REPLACE FUNCTION public.f() RETURNS void LANGUAGE plpgsql AS $function$'
    rows = list(csv.DictReader(open(os.path.join(AQUI, 'casos-l1.tsv'), encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE))
    itens = [dict(chave=r['id'], campo=r['campo'], coluna='', entrada=(FN + "begin perform 1; end; " * 12000 + "-- c\n$function$") if r['texto'].startswith('GERADO:') else dec(r['texto'])) for r in rows]
    got, tt = motor_itens(itens, scs, W, 'T9')
    falhas = []
    for r, o in zip(rows, itens):
        g = got.get(o['chave'])
        if g is None: falhas.append((r['id'], 'sem linha')); continue
        cm = None if r[f'cm_{vv}'] == 'None' else int(r[f'cm_{vv}'])
        cm_g = None if g['cm'] == 'null' else int(g['cm'])
        e1 = r[f'estado_{vv}']
        ok = (g['texto_seguro'] == dec(r[f'final_{vv}_{scs}']) and cm_g == cm and (r['modo_original'] in ('-', g['modo']))
              and (g['e1'] == e1 or (g['e1'] == '' and e1 in ('FORA_PC1', 'INALTERADO_PC1') and r[f'regra_{vv}'] in ('R1', 'R2')))
              and confere_item(g, cm if g['campo_sql'] == 'true' else None))
        if not ok: falhas.append((r['id'], {k: g[k] for k in ('texto_seguro', 'cm', 'modo', 'e1', 'r1', 'e2', 'm2', 'item')}))
    return {'itens': len(itens), 'falhas': [repr(x)[:600] for x in falhas], 'tempo_s': round(tt, 2),
            'estados': {o['chave']: (got[o['chave']] or {}).get('e1', '') + '/' + (got[o['chave']] or {}).get('e2', '') for o in itens}}

# ---------------- T10 ----------------
def t10(pops, scs, W):
    res = {}
    for nome, pares in pops.items():
        itens = [dict(chave=f'{nome}{i}', campo=c, coluna='', entrada=t) for i, (c, t) in enumerate(pares)]
        got, tt = motor_itens(itens, scs, W, f'T10-{nome}')
        div, expl = compara_emulacao(itens, got, scs, W, nome)
        from collections import Counter
        est = Counter((g or {}).get('e1', '?') + '/' + (g or {}).get('e2', '') + ('/' + g['m2'] if g and g['m2'] else '') for g in got.values())
        res[nome] = {'itens': len(itens), 'divergencias': len(div), 'explicadas_REF_PC1R_01': len(expl), 'tempo_motor_s': round(tt, 2),
                     'estados_motor': dict(est), 'exemplos_div': [repr(x)[:800] for x in div[:20]], 'explicadas': [repr(x)[:400] for x in expl]}
        print('T10', nome, scs, len(div), len(expl), flush=True)
    return res

# ---------------- T11 ----------------
def t11(scs, W):
    rows = [r for r in csv.DictReader(open(os.path.join(R3DIR, 'casos-revisao3.tsv'), encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE) if r['grupo'] == 'IN']
    corr = {}
    for c in csv.DictReader(open(os.path.join(R3DIR, 'correcao-congelamento-revisao3.tsv'), encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE):
        corr[c['id']] = dict(zip(c['campo_corrigido (vários separados por ;;)'].split(';;'), c['valor_vigente'].split(';;')))
    for r in rows: r.update(corr.get(r['id'], {}))
    itens = [dict(chave=r['id'], campo=r['campo'], coluna=r['coluna'], entrada=dec(r['texto'])) for r in rows]
    got, _ = motor_itens(itens, scs, W, 'T11-IN')
    fin = []
    for r in rows:
        g = got[r['id']]; m, tl, mo = r['metadados_original'].split('|')
        ok = (g['modo'] == m and g['todos_literais'] == ('true' if tl == 't' else 'false') and g['motivo'] == ('' if mo == '-' else mo)
              and (not r['segredo'] or r['segredo'] not in g['texto_seguro']) and (not r['deve_aparecer'] or r['deve_aparecer'] in g['texto_seguro']))
        if not ok: fin.append((r['id'], g['modo'], g['todos_literais'], g['motivo'], g['texto_seguro'][:300]))
    ORA = {o['chave']: o for o in C1.ORA}; base = ORA['T05#r7']
    CM = list(csv.DictReader(open(os.path.join(ADE, 'casos-comentarios-r9.tsv'), encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE))
    assert len(CM) == 17
    itc = [dict(chave='CM@' + c['id'], campo=base['campo'], coluna=base['coluna'], entrada=c['entrada'].replace('{{NL}}', '\n')) for c in CM]
    gc, _ = motor_itens(itc, scs, W, 'T11-CM')
    div, expl = compara_emulacao(itc, gc, scs, W, 'CM')
    vaza, perde = [], []
    for c, o in zip(CM, itc):
        s = gc[o['chave']]['texto_seguro']
        v = [x for x in c['deve_sumir'].split('||') if x and x in s]
        if v: vaza.append((c['id'], len(v)))
        p = [x for x in c['deve_permanecer'].split('||') if x and x not in s]
        if p: perde.append((c['id'], p, gc[o['chave']]['e1'], gc[o['chave']]['r1'], gc[o['chave']]['e2'], gc[o['chave']]['m2']))
    return {'IN': {'itens': len(rows), 'falhas': [repr(x)[:500] for x in fin]},
            'CM': {'itens': len(CM), 'segredo_presente': vaza, 'divergencias_emulacao': [repr(x)[:800] for x in div], 'explicadas': [repr(x) for x in expl],
                   'deve_permanecer_ausente_LISTADO': [repr(x) for x in perde],
                   'estados': {o['chave']: gc[o['chave']]['e1'] + '/' + gc[o['chave']]['r1'] + '/' + gc[o['chave']]['e2'] for o in itc}}}

# ---------------- T12 ----------------
def classifica(r0, r1, quem, W_falhas):
    """r0, r1: {(id, caminho): linha} da R9 e da PC-1r sobre os MESMOS registros. Devolve (alvos da PC-1r com texto,
    falhas). Alvo = campo SQL com '--' ou '/*' (D-L1-7)."""
    falhas, alvos = [], []
    if set(r0) != set(r1): falhas.append((quem, 'campos diferentes', len(set(r0) ^ set(r1))))
    regs_pc1 = set()
    for k in sorted(set(r0) & set(r1)):
        a, b = r0[k], r1[k]
        alvo = a['campo_sql'] == 'true' and tem(a['original'])
        if alvo: regs_pc1.add(k[0])
        if (a['modo'], a['motivo'], a['todos_literais'], a['original']) != (b['modo'], b['motivo'], b['todos_literais'], b['original']):
            falhas.append((quem, k, 'metadado ou original mudou', a['modo'], b['modo'], a['motivo'], b['motivo'])); continue
        if alvo:
            if b['texto_seguro'] != a['texto_seguro']: alvos.append(k)
            elif b['e1'] in ('MASCARADO_PC1', 'OMITIDO_PC1'): alvos.append(k)
            if not b['e1']: falhas.append((quem, k, 'campo alvo sem estado da PC-1r'))
            continue
        if b['texto_seguro'] != a['texto_seguro'] or b['e1']:
            falhas.append((quem, k, 'campo fora da PC-1r mudou')); continue
        ia = json.loads(a['item']) if a['item'] else None; ib = json.loads(b['item']) if b['item'] else None
        if (ia is None) != (ib is None): falhas.append((quem, k, 'item da lista apareceu/sumiu')); continue
        if ib is not None:
            cmk = ib.pop('comentarios_mascarados', 'AUSENTE')
            if ia != ib or (a['campo_sql'] == 'true' and cmk != 0) or (a['campo_sql'] != 'true' and cmk != 'AUSENTE'):
                falhas.append((quem, k, 'item da lista mudou', ia, ib, cmk))
    for k in set(r0) & set(r1):
        if k[0] in regs_pc1: continue
        a, b = r0[k], r1[k]
        if (a['alterados'], a['omitidos'], a['sql_contexto'], a['sql_texto']) != (b['alterados'], b['omitidos'], b['sql_contexto'], b['sql_texto']):
            falhas.append((quem, k, 'contagem mudou em registro sem campo da PC-1r'))
    return alvos, falhas

def coluna_irma(r1, k):
    """column_name irmão do campo (para column_default)."""
    cam = k[1].split('.')
    irma = '.'.join(cam[:-1] + ['column_name'])
    x = r1.get((k[0], irma))
    return x['original'] if x else ''

def alvos_vs_emulacao(r1, alvos, scs, quem):
    itens = []
    for n, k in enumerate(alvos):
        campo = k[1].split('.')[-1]
        itens.append(dict(chave=f'A{n}', campo=campo, coluna=coluna_irma(r1, k) if campo == 'column_default' else '', entrada=r1[k]['original']))
    got = {f'A{n}': r1[k] for n, k in enumerate(alvos)}
    div, expl = compara_emulacao(itens, got, scs, None, quem) if itens else ([], [])
    return [(quem,) + tuple(d) for d in div], [(quem,) + tuple(e) for e in expl]

ORA_SUP = {r['chave'] for r in csv.DictReader(open(os.path.join(ADE, 'supersede-pc1-proposto.tsv'), encoding='utf-8'), delimiter='\t')}
def avalia_oraculo(rs, o):
    g = rs.get((o['chave'], o['campo']))
    if g is None: return 'sem linha'
    s = g['texto_seguro']
    cl = 'INALTERADO' if s == o['entrada'] else ('OMITIDO' if s.startswith('[omitido: ') else 'MASCARADO')
    p = []
    if cl not in o['esperado_vigente'].split('|'): p.append('classe ' + cl)
    if any(x and x in s for x in o['deve_sumir_vigente'].split('||')): p.append('deve_sumir presente')
    ap = o['aplica_deve_permanecer']
    if ap.startswith('sempre') or (ap.startswith('só se') and cl == 'MASCARADO'):
        if any(x and x not in s for x in o['deve_permanecer_vigente'].split('||')): p.append('deve_permanecer ausente')
    if o['modo_esperado'] and o['modo_esperado'] != g['modo']: p.append('modo ' + g['modo'])
    return ';'.join(p)

def t12(scs, srv, W):
    res = {'falhas': [], 'divergencias_emulacao': [], 'explicadas_REF_PC1R_01': [], 'alvos': {}, 'oraculo': {}, 'blocos': {}, 'suite': {}}
    # oráculo v4
    r0, r1 = {}, {}
    for i in range(0, len(C1.ORA), 60):
        pre = C1.oraculo_pre(C1.ORA[i:i + 60])
        a, _ = roda(pre + ENG0 + fim(False), scs); b, _ = roda(pre + ENG + fim(True), scs)
        W(f'T12-oraculo-{scs}-{i // 60:02d}-engine.csv', a); W(f'T12-oraculo-{scs}-{i // 60:02d}-engine-pc1.csv', b)
        r0.update(por_campo(a)); r1.update(por_campo(b))
    al, fa = classifica(r0, r1, 'oraculo', None); res['falhas'] += fa
    d, e = alvos_vs_emulacao(r1, al, scs, 'oraculo'); res['divergencias_emulacao'] += d; res['explicadas_REF_PC1R_01'] += e
    res['alvos']['oraculo'] = len(al)
    f0 = {o['chave']: avalia_oraculo(r0, o) for o in C1.ORA}; f1 = {o['chave']: avalia_oraculo(r1, o) for o in C1.ORA}
    novas = sorted(k for k in f1 if f1[k] and f1[k] != f0[k]); corrigidas = sorted(k for k in f1 if f0[k] and not f1[k])
    res['oraculo'] = {'registros': len(C1.ORA), 'falhas_r9': sum(1 for v in f0.values() if v), 'falhas_pc1': sum(1 for v in f1.values() if v),
                      'falhas_novas_pc1': {k: f1[k] for k in novas}, 'falhas_novas_fora_dos_supersedes': sorted(set(novas) - ORA_SUP),
                      'supersedes_sem_falha_nova': sorted(ORA_SUP - set(novas)), 'corrigidas_pela_pc1': corrigidas,
                      'falhas_r9_lista': {k: v for k, v in f0.items() if v}}
    # R9A
    for nome, itens in (('r9a-armazenadas', C1.ARM), ('r9a-funcoes', C1.FUN)):
        pre = C1.r9a_pre(itens)
        a, _ = roda(pre + ENG0 + fim(False), scs); b, _ = roda(pre + ENG + fim(True), scs)
        W(f'T12-{nome}-{scs}-engine.csv', a); W(f'T12-{nome}-{scs}-engine-pc1.csv', b)
        ra, rb = por_campo(a), por_campo(b)
        al, fa = classifica(ra, rb, nome, None); res['falhas'] += fa
        d, e = alvos_vs_emulacao(rb, al, scs, nome); res['divergencias_emulacao'] += d; res['explicadas_REF_PC1R_01'] += e
        res['alvos'][nome] = len(al)
    # blocos por campo e inteiros, mesma transação
    segs = [x.strip() for f in ('', '-r7', '-r8', '-r9') for x in open(os.path.join(AUD, 'h3b-coleta', f'segredos-semeados{f}.txt')) if x.strip()]
    assert len(segs) == 55, len(segs)
    BLC = B.blocos(ENG)
    for banco in ('t3', 't9', 'tpol', 'tr'):
        for n in range(1, 5):
            t = open(os.path.join(REF, 'h3b-coleta', f'bloco{n}.sql'), encoding='utf-8').read()
            i = t.index(A_); pref = t[:i]
            # por campo (R9 e PC-1r na mesma transação) e blocos inteiros (bloco{n}.sql e bloco{n}-pc1.sql na mesma transação)
            def dois(sql):
                out, tt = roda(f"begin read only;\n{sql}commit;\n", scs, banco=banco); txt = out.decode('utf-8')
                cab = txt[:txt.index('\n') + 1]; k = txt.index('\n' + cab, 1) + 1
                return txt[:k], txt[k:], tt
            a, b, tt = dois(f"{pref}{ENG0}{fim(False)}\n{pref}{ENG}{fim(True)}\n")
            x0, x1, tt2 = dois(f"{t.rstrip()}\n{BLC[n].rstrip()}\n"); tt += tt2
            W(f'T12-bloco{n}-{banco}-{scs}-engine.csv', a.encode()); W(f'T12-bloco{n}-{banco}-{scs}-engine-pc1.csv', b.encode())
            W(f'T12-bloco{n}-{banco}-{scs}-inteiro.sha256', f"{sha(x0.encode())}  bloco{n}.sql\n{sha(x1.encode())}  bloco{n}-pc1.sql\n")
            ra, rb = por_campo(a.encode()), por_campo(b.encode())
            al, fa = classifica(ra, rb, f'bloco{n}/{banco}', None); res['falhas'] += fa
            d, e = alvos_vs_emulacao(rb, al, scs, f'bloco{n}/{banco}'); res['divergencias_emulacao'] += d; res['explicadas_REF_PC1R_01'] += e
            # bloco inteiro: linha diferente só em registro com campo da PC-1r alterado; nesse registro, folhas do resultado
            # diferentes só nos campos da PC-1r (blocos 1, 3, 4) ou, no bloco 2, a situação da definição com N = [omitido + cm
            L0 = list(csv.DictReader(io.StringIO(x0, newline=''))); L1 = list(csv.DictReader(io.StringIO(x1, newline='')))
            folhas_dif, fora = 0, []
            alvos_id = {}
            for kk in al: alvos_id.setdefault(kk[0], set()).add(kk[1])
            if len(L0) != len(L1): fora.append(('n_linhas', len(L0), len(L1)))
            def sem_cm(l, rid):
                """tira a chave nova comentarios_mascarados da lista; fora de registro da PC-1r ela tem de valer 0."""
                l = dict(l); lst = json.loads(l['textos_nao_exibidos_integralmente'])
                for it in lst:
                    v = it.pop('comentarios_mascarados', 'AUSENTE')
                    if rid not in alvos_id and v not in (0, 'AUSENTE'): fora.append((rid, 'comentarios_mascarados != 0 fora da PC-1r', v))
                l['textos_nao_exibidos_integralmente'] = json.dumps(lst, sort_keys=True); return l
            def sem_cm0(l):
                l = dict(l); l['textos_nao_exibidos_integralmente'] = json.dumps(json.loads(l['textos_nao_exibidos_integralmente']), sort_keys=True); return l
            for nl, (l0, l1) in enumerate(zip(L0, L1), 1):
                rid = str(nl) if n == 2 else l0['consulta']
                if sem_cm0(l0) == sem_cm(l1, rid): continue
                if rid not in alvos_id: fora.append((rid, 'linha mudou sem campo da PC-1r')); continue
                if n == 2:
                    g = rb[(rid, 'definicao')]; dfn = l1['definicao']
                    cmv = 0 if g['cm'] == 'null' else int(g['cm'])
                    sit = ('omitida inteira: possível segredo não mascarado com segurança' if dfn.startswith('[omitido: ')
                           else f"mascarada em {len(re.findall(r'\[omitido', dfn)) + cmv} trecho(s): não é a definição integral" if dfn != g['original'] else 'integral')
                    if dfn != g['texto_seguro'] or l1['situacao_da_definicao'] != sit: fora.append((rid, 'bloco 2: definição ou situação', l1['situacao_da_definicao'], sit))
                    folhas_dif += 1
                    continue
                d0, d1 = json.loads(l0['resultado']), json.loads(l1['resultado'])
                for cam, v0, v1 in folhas_diferentes(d0, d1):
                    folhas_dif += 1
                    if cam not in alvos_id[rid]: fora.append((rid, cam))
            vz = [s_ for s_ in segs if s_ in x1]
            res['blocos'][f'bloco{n}/{banco}'] = {'campos': len(rb), 'alvos_pc1_mudados_ou_estado': len(al), 'folhas_diferentes': folhas_dif,
                                                  'folhas_fora_da_pc1': len(fora), 'segredos_semeados_presentes_pc1': len(vz),
                                                  'segredos_semeados_presentes_r9': len([s_ for s_ in segs if s_ in x0]), 'linhas': [len(L0), len(L1)], 'tempo_s': round(tt, 2)}
            if fora or vz: res['falhas'].append((f'bloco{n}/{banco}', 'folhas fora da PC-1r' if fora else '', fora[:5], 'segredos' if vz else '', len(vz)))
    # suíte R9 (747) com o motor trocado
    t = open(os.path.join(AUD, 'h3b-coleta', 'teste-mascara.sql'), encoding='utf-8').read()
    i, j = t.index(A_), t.index(Z_) + len(Z_)
    assert sha(t[i:j].encode()) == B.SHA['engine.sql']
    a, _ = roda(t, scs); b, _ = roda(t[:i] + ENG + t[j:], scs)
    W(f'T12-suite-{scs}-engine.csv', a); W(f'T12-suite-{scs}-engine-pc1.csv', b)
    sa = {r['id'] + '#' + r['grupo']: r for r in csv.DictReader(io.StringIO(a.decode(), newline=''))}
    sb = {r['id'] + '#' + r['grupo']: r for r in csv.DictReader(io.StringIO(b.decode(), newline=''))}
    novas = {k: (sb[k]['classe_obtida'], sb[k]['esperado'], sb[k]['segredo_ausente'], sb[k]['estrutura_preservada'], sb[k]['modo_obtido'])
             for k in sb if sb[k]['aprovado'] != 't' and sa[k]['aprovado'] == 't'}
    res['suite'] = {'casos': len(sb), 'aprovados_r9': sum(r['aprovado'] == 't' for r in sa.values()), 'aprovados_pc1': sum(r['aprovado'] == 't' for r in sb.values()),
                    'reprovacoes_novas': novas, 'segredo_presente_pc1': sorted(k for k, r in sb.items() if r['segredo_ausente'] != 't'),
                    'reprovacoes_novas_fora_dos_supersedes': sorted(k for k in novas if k not in ORA_SUP)}
    return res

def folhas_diferentes(a, b, cam=()):
    if isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(set(a) | set(b)):
            yield from folhas_diferentes(a.get(k), b.get(k), cam + (k,))
    elif isinstance(a, list) and isinstance(b, list) and len(a) == len(b):
        for i, (x, y) in enumerate(zip(a, b)): yield from folhas_diferentes(x, y, cam + (str(i),))
    elif a != b: yield ('.'.join(cam), a, b)

# ---------------- tempos ----------------
def tempos(scs):
    """mediana de 3, mesmos registros (oráculo inteiro em lotes de 60 e bloco 4 de tpol)."""
    fins = {'R9 (engine.sql)': None, 'C1 (pc1_tok)': "\nselect count(*) from pc1_tok;\n", 'C1+C2 (pc1_res)': "\nselect count(*) from pc1_res;\n",
            'C1+C2+C3 com cadeia (pc1_i2_res)': "\nselect count(*) from pc1_i2_res;\n", 'motor inteiro (protegido+contagem)': C1.FIM_R9}
    out = {}
    for nome, fm in fins.items():
        vs = []
        for _ in range(3):
            tot = 0.0
            for i in range(0, len(C1.ORA), 60):
                pre = C1.oraculo_pre(C1.ORA[i:i + 60])
                _, tt = roda(pre + (ENG0 + C1.FIM_R9 if fm is None else ENG + fm), scs); tot += tt
            vs.append(tot)
        out['oraculo/' + nome] = round(statistics.median(vs), 2)
        t = open(os.path.join(REF, 'h3b-coleta', 'bloco4.sql'), encoding='utf-8').read(); pref = t[:t.index(A_)]
        vs = [roda(pref + (ENG0 + C1.FIM_R9 if fm is None else ENG + fm), scs, banco='tpol')[1] for _ in range(3)]
        out['bloco4-tpol/' + nome] = round(statistics.median(vs), 2)
    return out

def main():
    srv = int(linhas(roda("select current_setting('server_version_num')", 'on')[0])[1][0])
    tag = {160016: '16.16', 170006: '17.6'}[srv]; N.VERSAO = srv
    dst = os.path.join(AQUI, 'brutos', time.strftime('%Y%m%d-%H%M', time.gmtime()) + f'-c4-{tag}'); os.makedirs(dst)
    def W(nome, dado):
        open(os.path.join(dst, nome), 'wb' if isinstance(dado, bytes) else 'w', **({} if isinstance(dado, bytes) else {'encoding': 'utf-8'})).write(dado)
    H = lambda p: sha(open(os.path.join(AQUI, p), 'rb').read())
    res = {'servidor': tag, 'server_version_num': srv, 'modelo_VERSAO': N.VERSAO,
           'sha256': {p: H(p) for p in ('engine-pc1.sql', 'c2sql.py', 'c3sql.py', 'build-pc1.py', 'testa-c4.py', 'pc1r_l1_ref.py', 'alin_ref3.py', 'casos-l1.tsv')
                      | {f'bloco{n}-pc1.sql': H(f'bloco{n}-pc1.sql') for n in range(1, 5)}},
           'sha256_emula_pc1r3': sha(open(os.path.join(R3DIR, 'emula_pc1r3.py'), 'rb').read()), 'T9': {}, 'T10': {}, 'T11': {}, 'T12': {}, 'tempos_s': {}}
    rnd = random.Random(4)
    pops = {'PC': C2.pop_pc()}
    for nome, f in (('DF', C2.pop_df), ('RI', C2.pop_ri), ('FZ', C2.pop_fz)):
        p = f(); rnd.shuffle(p)
        m = [x for x in p if N.pc1r3(*x)[0] == 'MASCARADO_PC1'][:250]; o = [x for x in p if N.pc1r3(*x)[0] != 'MASCARADO_PC1'][:100]
        pops[nome] = m + o
    res['populacoes'] = {k: len(v) for k, v in pops.items()}
    for scs in ('on', 'off'):
        res['T9'][scs] = t9(scs, srv, W); print('T9', scs, len(res['T9'][scs]['falhas']), flush=True)
        res['T11'][scs] = t11(scs, W); print('T11', scs, res['T11'][scs]['IN']['falhas'], res['T11'][scs]['CM']['segredo_presente'], len(res['T11'][scs]['CM']['divergencias_emulacao']), flush=True)
        res['T12'][scs] = t12(scs, srv, W); print('T12', scs, len(res['T12'][scs]['falhas']), len(res['T12'][scs]['divergencias_emulacao']), flush=True)
        res['T10'][scs] = t10(pops, scs, W)
        res['tempos_s'][scs] = tempos(scs); print('tempos', scs, res['tempos_s'][scs], flush=True)
    ok = (all(not v['falhas'] for v in res['T9'].values())
          and all(not v['IN']['falhas'] and not v['CM']['segredo_presente'] and not v['CM']['divergencias_emulacao'] for v in res['T11'].values())
          and all(not v['falhas'] and not v['divergencias_emulacao'] and not v['oraculo']['falhas_novas_fora_dos_supersedes']
                  and not v['suite']['segredo_presente_pc1'] and not v['suite']['reprovacoes_novas_fora_dos_supersedes'] for v in res['T12'].values())
          and all(x['divergencias'] == 0 for v in res['T10'].values() for x in v.values()))
    res['RESULTADO'] = 'APROVADO' if ok else 'REPROVADO'
    W('resumo.json', json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True, default=str))
    hs = sorted((f, sha(open(os.path.join(dst, f), 'rb').read())) for f in os.listdir(dst))
    W('SHA256SUMS', ''.join(f'{h}  {f}\n' for f, h in hs))
    subprocess.run(['gzip', '-9', '-n'] + [os.path.join(dst, f) for f, _ in hs if f.endswith('.csv')], check=True)
    print(dst, res['RESULTADO'])
    return 0 if ok else 1

if __name__ == '__main__':
    sys.exit(main())

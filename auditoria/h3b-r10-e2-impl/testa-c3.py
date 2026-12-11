# L1.1 · C3: testa a PC1-I2 escrita em SQL (c3sql.py, trecho C3 do engine-pc1.sql) contra o modelo versionado
# pc1r_l1_ref.py (reinsere, sem_comentarios), em cada sessão (standard_conforming_strings on e off), no servidor de
# PGHOST/PGPORT. O trecho C3 lê a saída da cadeia em pc1_i2_cadeia; no motor de C3 essa ligação é provisória e vazia
# (C4 liga a cadeia real), por isso o teste fornece pc1_i2_cadeia.
#   T7  pares (texto, saída da cadeia): textos MASCARADO_PC1 pelo modelo nas populações de C2 (PC todos; DF, RI e FZ
#       amostra de 250 com semente 3), e para cada texto até 7 saídas de cadeia: sem_comentarios (identidade), todos os
#       literais trocados por '[omitido:literal]', metade dos literais por '[omitido]' (semente), quebras de linha
#       trocadas por espaço (força P1/P2), cadeia omitida '[omitido: x]', unidade a mais no fim (força U1), 1º
#       identificador trocado (força U2).
#       Critério: estado e saída iguais a reinsere(texto, saída, campo) do modelo. Diferença só EXPLICADA por
#       REF-PC1R-01 quando os tokens da E1 SQL diferem do lexer Python em algum dos 3 textos e o modelo com os
#       tokens da E1 SQL injetados dá o resultado do SQL.
#   T8  cadeia REAL: casos-l1.tsv MASCARADO_PC1 (T6, T7, NG, VT); saída da cadeia da R9 sobre sem_comentarios com
#       os metadados do original forçados, pela emulação do desenho (h3b-r10-e2-revisao3/emula_pc1r3.py, motor R9
#       exato), e texto final comparado com final_<versão>_<sessão> congelado em casos-l1.tsv.
# A regressão de C1 e C2 é feita rodando testa-c1.py e testa-c2.py com o motor C1+C2+C3.
# Saídas brutas em brutos/<UTC>-c3-<servidor>/, resumo.json, SHA256SUMS sobre o conteúdo descomprimido, gzip -9 -n.
# Uso: AUD=... E4DIR=... PSQL="runuser -u postgres -- psql" [PGHOST=/tmp PGPORT=5437] python3 -I -B testa-c3.py
import csv, hashlib, importlib.util, io, json, os, random, subprocess, sys, time
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
spec = importlib.util.spec_from_file_location('testa_c2', os.path.join(AQUI, 'testa-c2.py'))
C2 = importlib.util.module_from_spec(spec); spec.loader.exec_module(C2)        # confere bases e engine-pc1.sql
B, ENG, N, L = C2.B, C2.ENG, C2.N, C2.L
TR = B.trecho_lexer(ENG) + '\n' + B.trecho_c2(ENG); TR3 = B.trecho_c3(ENG)
roda, linhas, q, dec, sha = C2.roda, C2.linhas, C2.q, C2.dec, C2.sha
R3DIR = os.path.join(AQUI, '..', 'h3b-r10-e2-revisao3')

def consulta(itens, tokens=False):
    """itens: (id, campo, texto, saida_cadeia). tokens=True só para reconsultar as linhas divergentes (os json_agg
    correlacionados sobre pc1_tok/pc1i_tok em todas as linhas deixavam o teste ~5 min por lote: correção após 9390c7f)."""
    v = ',\n'.join(f"('{i}', array['x', '{c}'], {q(t)})" for i, c, t, _ in itens)
    cv = ',\n'.join(f"('{i}', array['x', '{c}'], {q(cd)})" for i, c, _, cd in itens)
    return (f"with recursive pc1_entrada(id, caminho, texto) as (values\n{v}\n),\n{TR}\npc1_i2_cadeia(id, caminho, saida_cadeia) as (values\n{cv}\n),\n{TR3}\n"
            "pc1_fim_teste as (select 1)\nselect r.id, r.estado, r.saida, coalesce(r.motivo, '') as motivo" + (",\n"
            "  (select json_agg(json_build_array('o', t.modo, t.tipo, t.tok) order by t.modo, t.n) from pc1_tok t where t.id = r.id) as tk_o,\n"
            "  (select json_agg(json_build_array(t.caminho[3], t.modo, t.tipo, t.tok) order by t.caminho[3], t.modo, t.n) from pc1i_tok t where t.id = r.id) as tk_i" if tokens else "") + "\n"
            "from pc1_i2_res r order by r.id::int;\n")

KIND = C2.KIND
def kinds(toks, qual, md): return [(KIND.get(tp, 'erro' if tp.startswith('erro') else '?'), x) for qq, mm, tp, x in toks if qq == qual and mm == md]
def injetado(c, t, cd, tk):
    m = {}
    sem = N.sem_comentarios(t)
    for qual, texto in (('o', t), ('#s', sem), ('#c', cd)):
        for md in ('on', 'off'):
            k = kinds(tk, qual, md)
            if k: m[(texto, md)] = k
    orig = L.lex
    L.lex = lambda texto, scs='on': m.get((texto, scs)) or orig(texto, scs)
    try:
        e2 = N.pc1r3(c, t)
        if e2[0] != 'MASCARADO_PC1': return None
        return N.reinsere(t, cd, c)
    finally: L.lex = orig

def variantes(rnd, t):
    sem = N.sem_comentarios(t); toks = L.lex(sem, 'on'); out = [sem]
    out.append(''.join('[omitido:literal]' if k == 'lit' else x for k, x in toks))
    out.append(''.join(('[omitido]' if (k == 'lit' and rnd.random() < .5) else x) for k, x in toks))
    out.append(sem.replace('\n', ' ').replace('\r', ' '))
    out.append('[omitido: x]')
    out.append(sem + ' zz')
    idn = [i for i, (k, x) in enumerate(toks) if k == 'ident']
    if idn: out.append(''.join(('zz' if j == idn[0] else x) for j, (k, x) in enumerate(toks)))
    return out

def t7(itens, scs, W, nome, lote=300):
    from collections import Counter
    div, expl, mot, tempo = [], [], Counter(), 0.0
    for k in range(0, len(itens), lote):
        parte = [(i, c, t, cd) for i, (c, t, cd) in enumerate(itens[k:k + lote], k)]
        out, tt = roda(consulta(parte), scs); tempo += tt
        W(f'T7-{nome}-{scs}-{k // lote:03d}.csv', out)
        got = {int(r[0]): r for r in linhas(out)}
        esp, mo = {}, {}
        for i, c, t, cd in parte:
            esp[i] = N.reinsere(t, cd, c); mo[i] = N.MOTIVO_I2; mot[esp[i][0] + ':' + (mo[i] or '')] += 1
        ruins = [x for x in parte if got.get(x[0]) is None or (got[x[0]][1], got[x[0]][2]) != esp[x[0]]]
        if ruins:
            out2, _ = roda(consulta(ruins, tokens=True), scs); W(f'T7-{nome}-{scs}-{k // lote:03d}-divergentes.csv', out2)
            got.update({int(r[0]): r for r in linhas(out2)})
        for i, c, t, cd in ruins:
            e, s = esp[i]
            g = got.get(i)
            if g is not None:
                tk = (json.loads(g[4]) if g[4] else []) + (json.loads(g[5]) if g[5] else [])
                lexdif = any(kinds(tk, qq, md) != L.lex(x, md) for qq, x in (('o', t), ('#s', N.sem_comentarios(t)), ('#c', cd))
                             for md in ('on', 'off') if kinds(tk, qq, md))
                if lexdif and injetado(c, t, cd, tk) == (g[1], g[2]): expl.append((c, t, cd, e, g[1])); continue
            div.append((c, t, cd, (e, mo[i]), g and (g[1], g[3])))
    return {'itens': sum(1 for _ in itens), 'divergencias': len(div), 'explicadas_REF_PC1R_01': len(expl), 'tempo_s': round(tempo, 2),
            'estados_modelo': dict(mot), 'exemplos_div': [repr(x)[:500] for x in div[:20]], 'explicadas': [repr(x)[:400] for x in expl[:40]]}

def t8(scs, srv, W):
    os.environ.setdefault('E4DIR', '/tmp/e4/auditoria/h3b-r10-e4-desenho')
    sys.path.insert(1, R3DIR); import emula_pc1r3 as EM
    vv = '16' if srv < 170000 else '17'
    rows = [r for r in csv.DictReader(open(os.path.join(AQUI, 'casos-l1.tsv'), encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE)
            if r[f'estado_{vv}'] == 'MASCARADO_PC1']
    itens = [dict(chave=r['id'], campo=r['campo'], coluna='', entrada=dec(r['texto'])) for r in rows]
    base = EM.roda(itens, scs)
    meta = {o['chave']: {cam: {'modo': x['modo'], 'todos_literais': EM._bool(x['todos_literais']), 'motivo': x['motivo'],
            'aspas': 'true' if "'" in x['original'] else 'false'}} for (k, cam), x in base.items() for o in itens if o['chave'] == k}
    ri2 = EM.roda([dict(o, entrada=N.sem_comentarios(o['entrada'])) for o in itens], scs, meta)
    par = [(i, o['campo'], o['entrada'], ri2[(o['chave'], o['campo'])]['texto_seguro']) for i, o in enumerate(itens)]
    out, tt = roda(consulta(par), scs); W(f'T8-{scs}.csv', out)
    got = {int(r[0]): r for r in linhas(out)}
    falhas = []
    for (i, c, t, cd), r in zip(par, rows):
        g = got.get(i); esp = dec(r[f'final_{vv}_{scs}'])
        fin = g[2] if g else None
        if fin != esp: falhas.append((r['id'], esp, fin, g and g[3]))
    return {'itens': len(par), 'falhas': [repr(x)[:500] for x in falhas], 'tempo_s': round(tt, 2),
            'casos': [r['id'] for r in rows], 'estados_sql': {r['id']: got[i][1] + ':' + got[i][3] for (i, _, _, _), r in zip(par, rows) if i in got}}

def main():
    srv = int(linhas(roda("select current_setting('server_version_num')", 'on')[0])[0][0])
    tag = {160016: '16.16', 170006: '17.6'}[srv]; N.VERSAO = srv
    dst = os.path.join(AQUI, 'brutos', time.strftime('%Y%m%d-%H%M', time.gmtime()) + f'-c3-{tag}'); os.makedirs(dst)
    def W(nome, dado):
        open(os.path.join(dst, nome), 'wb' if isinstance(dado, bytes) else 'w', **({} if isinstance(dado, bytes) else {'encoding': 'utf-8'})).write(dado)
    H = lambda p: sha(open(os.path.join(AQUI, p), 'rb').read())
    res = {'servidor': tag, 'server_version_num': srv, 'modelo_VERSAO': N.VERSAO,
           'sha256': {p: H(p) for p in ('engine-pc1.sql', 'c2sql.py', 'c3sql.py', 'build-pc1.py', 'testa-c3.py', 'pc1r_l1_ref.py', 'alin_ref3.py', 'casos-l1.tsv')},
           'sha256_emula_pc1r3': sha(open(os.path.join(R3DIR, 'emula_pc1r3.py'), 'rb').read()), 'T7': {}, 'T8': {}}
    rnd = random.Random(3); P = {}
    for nome, pop in (('PC', C2.pop_pc()), ('DF', C2.pop_df()), ('RI', C2.pop_ri()), ('FZ', C2.pop_fz())):
        m = [(c, t) for c, t in pop if N.pc1r3(c, t)[0] == 'MASCARADO_PC1']
        if nome != 'PC': rnd.shuffle(m); m = m[:250]
        P[nome] = [(c, t, cd) for c, t in m for cd in variantes(rnd, t)]
    res['populacoes'] = {k: len(v) for k, v in P.items()}
    for scs in ('on', 'off'):
        for nome, itens in P.items():
            res['T7'][f'{nome}/{scs}'] = t7(itens, scs, W, nome); print(nome, scs, res['T7'][f'{nome}/{scs}']['divergencias'], flush=True)
        res['T8'][scs] = t8(scs, srv, W); print('T8', scs, len(res['T8'][scs]['falhas']), flush=True)
    ok = all(v['divergencias'] == 0 for v in res['T7'].values()) and all(not v['falhas'] for v in res['T8'].values())
    res['RESULTADO'] = 'APROVADO' if ok else 'REPROVADO'
    W('resumo.json', json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True))
    hs = sorted((f, sha(open(os.path.join(dst, f), 'rb').read())) for f in os.listdir(dst))
    W('SHA256SUMS', ''.join(f'{h}  {f}\n' for f, h in hs))
    subprocess.run(['gzip', '-9', '-n'] + [os.path.join(dst, f) for f, _ in hs if f.endswith('.csv')], check=True)
    print(dst, res['RESULTADO'])
    return 0 if ok else 1

if __name__ == '__main__':
    sys.exit(main())

# Ferramenta de DESENHO (F7 da revisão 2): os 37 mutantes de mutantes-revisao2.tsv (congelado em 976429c) aplicados ao
# validador da revisão 2 (alin_ref2.py) sobre os 152 casos (116 anteriores + 36 AL-R2-*).
# Critério F7 (mais estrito que o CA-7 da revisão 1): CADA caso listado como matador individual mata o mutante
# (resultado diferente do esperado em pelo menos uma leitura léxica). MR01–MR30: listas tiradas da execução da
# revisão 1 (declarado, não cego); MR31–MR37: declaradas antes da execução.
# Uso: PSQL=... AUD=<auditoria/ de 2e59ed3> python3 -I -B mutantes-ref-alin2.py [saida.tsv]
import os, sys, csv
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
import exporta_alin as X, alin_ref2 as A
src = open(os.path.join(AQUI, 'verifica-casos-revisao2.py'), encoding='utf-8').read()
src = src[:src.index('# P1')]                     # só a carga dos 152 casos
G = {'__file__': os.path.join(AQUI, 'verifica-casos-revisao2.py')}; exec(compile(src, 'verifica-casos-revisao2.py', 'exec'), G)
casos, fmt = G['casos'], G['fmt']
MUT = list(csv.DictReader(open(os.path.join(AQUI, 'mutantes-revisao2.tsv'), encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
assert len(MUT) == 37
R, _ = X.exporta(ent=[(i, t, c, 'sql') for i, _, t, c, _ in casos], scs='on')
K = {}
for r in R:
    ns = sorted(n for x in r['fendas'] if x['lado'] == 'o' for n in (x['ns'] or []))
    pos = {n: k for k, n in enumerate(ns)}; K[(r['id'], r['modo'])] = {pos[n] for n in r['contados'] if n in pos}
def roda():
    return {(i, m): fmt(A.avalia(t, c, m, K=K[(i, m)])) for i, _, t, c, esp in casos for m in ('on', 'off')}
A.MUT.clear(); base = roda()
esp = {(i, m): e[m] for i, _, _, _, e in casos for m in ('on', 'off')}
assert base == esp, [k for k in base if base[k] != esp[k]]
ids = {c[0] for c in casos}
lin = []; falhas = []
for mu in MUT:
    mid = mu['mutante']; mat = mu['matadores_individuais'].split()
    assert set(mat) <= ids, (mid, set(mat) - ids)
    A.MUT.clear(); A.MUT.add(mid); res = roda(); A.MUT.clear()
    mortos = sorted({i for (i, m) in res if res[(i, m)] != esp[(i, m)]})
    nao = [x for x in mat if x not in mortos]
    lin.append((mid, mu['descricao'], ' '.join(mat), mu['origem_da_lista'], str(len(mortos)), ' '.join(nao) or '-', 'MORTO_POR_TODOS' if not nao else 'FALHA'))
    if nao: falhas.append((mid, nao))
txt = 'mutante\tdescricao\tmatadores_individuais\torigem_da_lista\tcasos_que_matam\tmatadores_que_nao_matam\tresultado\n' + ''.join('\t'.join(x) + '\n' for x in lin)
if len(sys.argv) > 1: open(sys.argv[1], 'w', encoding='utf-8').write(txt)
print(txt); print('falhas:', falhas)
sys.exit(0 if not falhas else 1)

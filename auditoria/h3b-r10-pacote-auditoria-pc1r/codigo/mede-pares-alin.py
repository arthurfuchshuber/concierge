# Ferramenta de DESENHO: efeito da regra proposta (modelo_alin.py, regra consolidada) sobre todos os pares
# texto × candidata que já têm anotação ALIN na E2 9124ecb: 298 casos congelados, 7 complementares, 106 casos da E1,
# regressão de 1.949 entradas e os 4 blocos reais (banco tpol). Sessões on e off. Só leitura.
# Uso: AUD=<auditoria/ de 2e59ed3> PSQL=... python3 -I -B mede-pares-alin.py [saida.tsv]
import csv, os, sys, json, collections, importlib.util
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
import exporta_alin as X, modelo_alin as M
E2 = X.E2; E1 = os.path.join(E2, '..', 'h3b-r10-e1'); AUD = os.environ['AUD']
from sombra_comum_e2 import roda, linhas, sombra
def ld(p): return list(csv.DictReader(open(p, encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
nc = lambda c: None if c in ('-', 'NULL') else c
spec = importlib.util.spec_from_file_location('ti', os.path.join(E2, 'testa-e1-inalterada-e2.py')); ti = importlib.util.module_from_spec(spec); spec.loader.exec_module(ti)
SB = sombra(); sb1 = open(os.path.join(E1, 'sombra-e1.sql'), encoding='utf-8').read()
src = open(os.path.join(E1, 'mede-blocos-e1.py'), encoding='utf-8').read(); i = src.index('FOLHAS = """') + len('FOLHAS = """'); FOLHAS = src[i:src.index('"""', i)]
def pos(R):
    for r in R:
        r['fendas'] = json.loads(r['fendas'] or '[]'); r['contados'] = json.loads(r['contados'] or '[]'); r['marcas'] = json.loads(r['marcas'] or '{}')
        r['esq_igual'] = r['esq_igual'] == 't'
        if r['cnull'] == 't': r['candidata'] = None
        r['c_lexavel'] = r['c_lexavel'] == 't' or r['candidata'] is None
    return R
conj = {}
for scs in ('on', 'off'):
    conj[('casos298', scs)] = X.exporta(ent=[(t['id'], t['texto'], nc(t['candidata']), 'sql') for t in ld(os.path.join(E2, 'textos-e2.tsv'))], scs=scs)[0]
    conj[('complementares', scs)] = X.exporta(ent=[(t['id'], t['texto'], nc(t['candidata']), 'sql') for t in ld(os.path.join(E2, 'casos-complementares-e2.tsv'))], scs=scs)[0]
    for nome, arq in (('casos106_e1', 'testa-casos-e1.sql'), ('regressao1949', 'testa-regressao-e1.sql')):
        conj[(nome, scs)] = X.exporta(prefixo=ti.troca(arq, sb1, SB), scs=scs)[0]
    for n in (1, 2, 3, 4):
        b = open(os.path.join(AUD, 'h3b-coleta', f'bloco{n}.sql'), encoding='utf-8').read(); j = b.index('-- ===== MOTOR DE PROTEÇÃO')
        conj[(f'bloco{n}', scs)] = pos(linhas(roda(b[:j] + FOLHAS + SB + '\n' + X.EXP + ';\n', scs, 'tpol')[0]))
lin = []; resumo = collections.OrderedDict()
for (nome, scs), R in conj.items():
    c = collections.Counter()
    for r in R:
        a = M.novo(r)
        atual = r['classe'] + ('' if r['classe'] == 'INDETERMINADO' else f" {r['n_cob']}/{r['n_lit']}")
        fa = a[0] + (f' {a[1]}' if a[0] == 'INDETERMINADO' else f' {a[3]}/{a[2]}')
        c['anotacoes'] += 1; c['muda'] += a[0] != r['classe']
        c['cobre_vira_outro'] += r['classe'] == 'R9_COBRE' and a[0] != 'R9_COBRE'
        c['outro_vira_cobre'] += r['classe'] != 'R9_COBRE' and a[0] == 'R9_COBRE'
        if a[0] != r['classe']:
            lin.append((nome, scs, r['id'], r['modo'], atual, fa))
    resumo[f'{nome}/{scs}'] = dict(c)
cab = ('conjunto', 'sessao', 'id', 'leitura', 'implementacao_9124ecb', 'regra_consolidada')
txt = '\t'.join(cab) + '\n' + ''.join('\t'.join(x) + '\n' for x in sorted(lin))
if len(sys.argv) > 1:
    open(sys.argv[1], 'w', encoding='utf-8').write(txt)
    json.dump(resumo, open(sys.argv[1].replace('.tsv', '.json'), 'w'), ensure_ascii=False, indent=1)
    ids = sorted({r['id'].split(':', 1)[1] if r['id'].startswith(('caso:', 'corpus:', 'funcao:')) and r['id'].startswith('caso:') else r['id'] for (n, _), R in conj.items() if n == 'regressao1949' for r in R})
    open(sys.argv[1].replace('.tsv', '-ids-regressao.txt'), 'w', encoding='utf-8').write('\n'.join(ids) + '\n')
print(txt); print(json.dumps(resumo, ensure_ascii=False, indent=1))
# o critério do adendo: nenhum par passa a R9_COBRE; as únicas mudanças são as declaradas (CX05 e C01#157-sql)
assert all(v.get('outro_vira_cobre', 0) == 0 for v in resumo.values())
assert {x[2] for x in lin} <= {'CX05', 'caso:C01#157-sql'}, sorted({x[2] for x in lin})

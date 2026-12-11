# Ferramenta de DESENHO (conferência; não é teste de comportamento nem revisão independente). REVISÃO 3 (P4): cópia de
# ../h3b-r10-e2-adendo/valida-ref-alin2.py (intacto) que compara alin_ref2 (revisão 2) com alin_ref3 (R-ALIN-19 dentro
# de avalia()). Critério novo: a revisão 3 nunca cria R9_COBRE e toda mudança vem de comentario_divergente.
# Mesmos pares reais e sintéticos anotados pela E2 9124ecb que valida-ref-alin.py (298 casos, 7 complementares, 106 da
# E1, regressão 1.949, 4 blocos reais em tpol; sessões on/off; leituras on/off). Compara:
#   (1) alin_ref.py, regra da revisão 1 (rev=True)      -> linha de base;
#   (2) alin_ref2.py, regra da revisão 2                -> efeito da revisão 2.
# Mantém a conferência cruzada modelo_alin.py (unidades da 9124ecb) = alin_ref.py consolidada (lexer próprio).
# Critérios: lexer sem divergência; conferência cruzada integral; a revisão 2 NUNCA cria R9_COBRE.
# Uso: AUD=<auditoria/ de 2e59ed3> PSQL=... python3 -I -B valida-ref-alin2.py [saida.tsv]
import csv, os, sys, json, collections, importlib.util
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(AQUI, '..', 'h3b-r10-e2-adendo')); sys.path.insert(1, AQUI)
import exporta_alin as X, modelo_alin as M, alin_ref as A, alin_ref2 as A2, alin_ref3 as A3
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
fmt = lambda a: a[0] + (f' {a[1]}' if a[0] == 'INDETERMINADO' else f' {a[3]}/{a[2]}')
def kimport(r):
    """contagem da E2 (§2.4, aprovada e inalterada) como ordinais entre os literais do texto; None se o número de
    literais do texto difere entre a E2 e o lexer próprio (divergência de lexer, reportada)."""
    ns = sorted(n for f in r['fendas'] if f['lado'] == 'o' for n in (f['ns'] or []))
    nlit = sum(1 for t in A.lex(r['texto'], r['modo']) if t[0] == 'lit')
    if len(ns) != nlit: return None
    pos = {n: i for i, n in enumerate(ns)}
    return {pos[n] for n in r['contados'] if n in pos}
lin = []; resumo = collections.OrderedDict()
for (nome, scs), R in conj.items():
    c = collections.Counter()
    for r in R:
        K = kimport(r)
        m = fmt(M.novo(r))
        if K is None:
            c['lexer_diverge'] += 1; lin.append((nome, scs, r['id'], r['modo'], m, '-', '-', '-', 'lexer_diverge')); continue
        a0 = A.avalia(r['texto'], r['candidata'], r['modo'], rev=False, K=K); a1 = A.avalia(r['texto'], r['candidata'], r['modo'], rev=True, K=K)
        a2 = A2.avalia(r['texto'], r['candidata'], r['modo'], K=K); a3 = A3.avalia(r['texto'], r['candidata'], r['modo'], K=K)
        f0, f1, f2, f3 = fmt(a0), fmt(a1), fmt(a2), fmt(a3)
        c['rev3_muda'] += f3 != f2
        c['rev3_muda_fora_de_comentario_divergente'] += f3 != f2 and not (a2[0] == 'INDETERMINADO' and a2[1] == 'comentario_divergente')
        c['rev3_outro_vira_cobre'] += a2[0] != 'R9_COBRE' and a3[0] == 'R9_COBRE'
        c['classe_v3_' + a3[0]] += 1
        Kp = A.contados_aprox(A.lex(r['texto'], r['modo']))
        c['anotacoes'] += 1; c['texto_com_comentario'] += any(t[0] == 'com' for t in A.lex(r['texto'], r['modo']))
        c['contagem_aprox_igual_e2'] += Kp == K
        c['modelo_igual_ref_consolidada'] += m == f0
        c['texto_com_marcador_v2'] += A2.texto_com_marcador(r['texto'])
        c['rev2_muda'] += f2 != f1
        c['rev2_cobre_vira_outro'] += a1[0] == 'R9_COBRE' and a2[0] != 'R9_COBRE'
        c['rev2_outro_vira_cobre'] += a1[0] != 'R9_COBRE' and a2[0] == 'R9_COBRE'
        c['classe_v2_' + a2[0]] += 1
        if m != f0 or f2 != f1 or f3 != f2:
            lin.append((nome, scs, r['id'], r['modo'], m, f0, f1, f2, f3, 'cruzada_difere' if m != f0 else ('revisao3' if f3 != f2 else 'revisao2')))
    resumo[f'{nome}/{scs}'] = dict(c)
cab = ('conjunto', 'sessao', 'id', 'leitura', 'modelo_unidades_9124ecb', 'ref_consolidada', 'ref_revisao1', 'ref_revisao2', 'ref_revisao3', 'tipo')
txt = '\t'.join(cab) + '\n' + ''.join('\t'.join(x) + '\n' for x in sorted(lin))
if len(sys.argv) > 1:
    open(sys.argv[1], 'w', encoding='utf-8').write(txt)
    json.dump(resumo, open(sys.argv[1].replace('.tsv', '.json'), 'w'), ensure_ascii=False, indent=1)
print(txt); print(json.dumps(resumo, ensure_ascii=False, indent=1))
# critérios: lexer próprio concorda com a 9124ecb em todos os pares; regra consolidada reproduzida; revisão nunca
# cria R9_COBRE
assert all(v.get('lexer_diverge', 0) == 0 and v.get('modelo_igual_ref_consolidada', 0) == v.get('anotacoes', 0) for v in resumo.values())
assert all(v.get('rev2_outro_vira_cobre', 0) == 0 for v in resumo.values())
assert all(v.get('rev3_outro_vira_cobre', 0) == 0 and v.get('rev3_muda_fora_de_comentario_divergente', 0) == 0 for v in resumo.values())
print('VALIDA_REF_ALIN3 OK')

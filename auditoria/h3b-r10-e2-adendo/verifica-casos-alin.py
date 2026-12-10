# Ferramenta de DESENHO (não é teste de comportamento): para cada caso de casos-alin-propostos.tsv, nas sessões
# standard_conforming_strings on e off e nas duas leituras léxicas, compara o esperado com
#   (a) a implementação E2 9124ecb (linha de base: o que ela dá hoje) e
#   (b) o modelo de referência da regra proposta (modelo_alin.py) aplicado às unidades exportadas da própria E2.
# (b) é conferência de consistência entre o texto da regra e os esperados escritos à mão, não validação de código.
# Uso: PSQL=... python3 -I -B verifica-casos-alin.py [saida.tsv]
import csv, os, sys, collections
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
import exporta_alin as X, modelo_alin as M
def cand(c):
    if c == 'NULL': return None
    if c == '<vazia>': return ''
    if c == '<brancos>': return '   '
    if c.startswith('<pad:'):
        n, resto = c[5:].split('>', 1); return resto + ' /*' + 'x' * int(n) + '*/'
    return c
C = list(csv.DictReader(open(os.path.join(AQUI, 'casos-alin-propostos.tsv'), encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
ent = [(c['id'], c['texto'], cand(c['candidata']), 'sql') for c in C]
saida = []; tot = collections.Counter()
for scs in ('on', 'off'):
    R, _ = X.exporta(ent=ent, scs=scs)
    por = collections.defaultdict(list)
    for r in R: por[r['id']].append(r)
    for c in C:
        rs = por.get(c['id'], [])
        if not rs:
            saida.append((c['id'], scs, '-', 'SEM_ANOTACAO_ALIN', '-', '-', 'FALHA')); tot['sem_anotacao'] += 1; continue
        for r in rs:
            atual = r['classe'] + ('' if r['classe'] == 'INDETERMINADO' else ' ' + r['n_cob'] + '/' + r['n_lit'])
            m = M.novo(r)
            mod = m[0] + (' ' + (m[1] or '') if m[0] == 'INDETERMINADO' else f' {m[3]}/{m[2]}')
            esp = c['esperado_classe'] + (' ' + c['esperado_motivo'] if c['esperado_classe'] == 'INDETERMINADO' else ' ' + c['esperado_valor'])
            mc = M.novo(r, 'C'); modc = mc[0] + (' ' + (mc[1] or '') if mc[0] == 'INDETERMINADO' else f' {mc[3]}/{mc[2]}')
            ok_mod = mod == esp
            ok_atual = r['classe'] == c['esperado_classe'] and (r['classe'] == 'INDETERMINADO' or r['n_cob'] + '/' + r['n_lit'] == c['esperado_valor'])
            saida.append((c['id'], scs, r['modo'], esp, atual + (' ' + r['motivo'] if r['motivo'] else ''), mod,
                          'OK' if ok_mod else 'FALHA', 'igual' if ok_atual else 'DIFERE', modc))
            tot['modelo_' + ('ok' if ok_mod else 'falha')] += 1; tot['9124ecb_' + ('igual' if ok_atual else 'difere')] += 1
cab = ('id', 'sessao', 'leitura', 'esperado', 'implementacao_9124ecb', 'modelo_regra_proposta', 'modelo_x_esperado', '9124ecb_x_esperado', 'modelo_variante_C')
txt = '\t'.join(cab) + '\n' + ''.join('\t'.join(map(str, s)) + '\n' for s in saida)
if len(sys.argv) > 1: open(sys.argv[1], 'w', encoding='utf-8').write(txt)
print(txt); print(dict(tot))
dif = sorted({s[0] for s in saida if len(s) > 7 and s[7] == 'DIFERE'}); print('casos em que a 9124ecb difere do esperado:', len(dif), ' '.join(dif))
sys.exit(0 if tot['modelo_falha'] == 0 and tot['sem_anotacao'] == 0 else 1)

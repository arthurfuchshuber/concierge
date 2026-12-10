# Ferramenta de DESENHO (L6; conferência, não teste de comportamento): aplica a regra ALIN REVISADA (revisão documental
# corretiva 1) aos 55 casos anteriores (41 de 9d1e54d + 14 de af6f3f8, com os supersedes declarados em
# supersede-revisao1.tsv) e aos 61 casos AL-R1-* congelados em 6ae7340, nas sessões standard_conforming_strings on/off
# e nas duas leituras léxicas. Para cada linha compara o esperado com:
#   ref_K  = alin_ref.py (lexer e regra próprios) com a contagem de literais da E2 (§2.4, aprovada e inalterada);
#   ref_ap = alin_ref.py só com a aproximação própria da contagem (nenhuma entrada da 9124ecb);
#   e registra, só como linha de base, o que a 9124ecb dá hoje.
# Critério: ref_K = esperado em todas as linhas e nenhuma divergência de lexer. ref_ap é só informativo: a contagem de
# literais é da §2.4 da E2 (não muda neste adendo) e a aproximação própria pode contar diferente.
# Uso: PSQL=... python3 -I -B verifica-casos-revisao1.py [saida.tsv]
import csv, os, sys, re, collections
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
import exporta_alin as X, alin_ref as A
def ld(f): return list(csv.DictReader(open(os.path.join(AQUI, f), encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
def expande(c):
    if c == 'NULL': return None
    if c == '<vazia>': return ''
    if c == '<brancos>': return '   '
    if c.startswith('<pad:'):
        n, resto = c[5:].split('>', 1); return resto + ' /*' + 'x' * int(n) + '*/'
    c = re.sub(r'\{\{REP:(.):(\d+)\}\}', lambda m: m.group(1) * int(m.group(2)), c)
    m = re.search(r'\{\{ATE:(\d+)\}\}$', c)
    if m:
        c = c[:m.start()]; c = c + ' ' * (int(m.group(1)) - len(c.encode('utf-8')))
        assert len(c.encode('utf-8')) == int(m.group(1))
    return c
fmt = lambda a: a[0] + (f' {a[1]}' if a[0] == 'INDETERMINADO' else f' {a[3]}/{a[2]}')
sup = {s['id']: s for s in ld('supersede-revisao1.tsv')}
casos = []
for f in ('casos-alin-propostos.tsv', 'casos-alin-consolidados.tsv'):
    for c in ld(f):
        e = c['esperado_classe'] + (' ' + c['esperado_motivo'] if c['esperado_classe'] == 'INDETERMINADO' else ' ' + c['esperado_valor'])
        if c['id'] in sup:
            assert sup[c['id']]['esperado_anterior'] == e, c['id']; e = sup[c['id']]['esperado_revisado']
        casos.append((c['id'], f, expande(c['texto']), expande(c['candidata']), {'on': e, 'off': e}))
for c in ld('casos-alin-revisao1.tsv'):
    casos.append((c['id'], 'casos-alin-revisao1.tsv', expande(c['texto']), expande(c['candidata']), {'on': c['esperado_on'], 'off': c['esperado_off']}))
assert len(casos) == 116 and set(sup) <= {c[0] for c in casos}
ent = [(i, t, c, 'sql') for i, _, t, c, _ in casos]
saida = []; tot = collections.Counter()
for scs in ('on', 'off'):
    R, _ = X.exporta(ent=ent, scs=scs)
    por = collections.defaultdict(dict)
    for r in R: por[r['id']][r['modo']] = r
    for i, f, t, c, esp in casos:
        for modo in ('on', 'off'):
            r = por[i].get(modo)
            K = None; base = 'SEM_ANOTACAO'
            if r is not None:
                base = r['classe'] + ('' if r['classe'] == 'INDETERMINADO' else f" {r['n_cob']}/{r['n_lit']}") + (' ' + r['motivo'] if r['motivo'] else '')
                ns = sorted(n for x in r['fendas'] if x['lado'] == 'o' for n in (x['ns'] or []))
                if len(ns) == sum(1 for tk in A.lex(t, modo) if tk[0] == 'lit'):
                    pos = {n: k for k, n in enumerate(ns)}; K = {pos[n] for n in r['contados'] if n in pos}
                else:
                    tot['lexer_diverge'] += 1
            rk = fmt(A.avalia(t, c, modo, rev=True, K=K)) if K is not None else 'SEM_CONTAGEM_E2'
            ra = fmt(A.avalia(t, c, modo, rev=True))
            ok_k = rk == esp[modo]
            ok_a = ra == esp[modo]
            tot['ref_K_' + ('ok' if ok_k else 'falha')] += 1; tot['ref_ap_' + ('ok' if ok_a else 'falha')] += 1
            tot['base_9124ecb_falso_cobre'] += base.startswith('R9_COBRE') and not esp[modo].startswith('R9_COBRE')
            saida.append((i, scs, modo, esp[modo], rk, ra, base, 'OK' if ok_k else 'FALHA', 'OK' if ok_a else 'FALHA'))
cab = ('id', 'sessao', 'leitura', 'esperado_revisado', 'ref_contagem_e2', 'ref_contagem_propria', 'linha_de_base_9124ecb', 'ref_K', 'ref_ap')
txt = '\t'.join(cab) + '\n' + ''.join('\t'.join(s) + '\n' for s in saida)
if len(sys.argv) > 1: open(sys.argv[1], 'w', encoding='utf-8').write(txt)
print(txt); print(dict(tot))
print('ref_ap (informativo) difere em:', sorted({s[0] for s in saida if s[8] == 'FALHA'}))
print('9124ecb dá R9_COBRE onde o esperado revisado não é R9_COBRE:', sorted({s[0] for s in saida if s[6].startswith('R9_COBRE') and not s[3].startswith('R9_COBRE')}))
sys.exit(0 if tot['ref_K_falha'] == 0 and tot['lexer_diverge'] == 0 else 1)

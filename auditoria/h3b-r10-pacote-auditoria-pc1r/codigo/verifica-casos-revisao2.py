# Ferramenta de DESENHO (conferência pelo validador de referência, não teste de comportamento da E2): aplica a regra
# ALIN da REVISÃO 2 (alin_ref2.py) aos 116 casos anteriores (55 de 9d1e54d/af6f3f8 com o supersede da revisão 1 e 61
# AL-R1-* de 6ae7340) e aos 36 AL-R2-* congelados em 976429c, nas sessões standard_conforming_strings on/off e nas
# duas leituras léxicas. Nenhum caso anterior tem supersede na revisão 2 (declarado no congelamento): os 116 esperados
# valem como estavam.
# Contagem de literais = E2 9124ecb (§2.4, aprovada e inalterada), como na revisão 1.
# Também confere:
#   P1  ESP34 do validador = ESPACOS do contrato C2 v5 (mesmo conjunto, mesma ordem);
#   P2  coerência F5: para toda candidata cuja forma de marcador aparece num token IDÊNTICO ao do original,
#       texto_com_marcador(original) é verdadeiro (varredura de 34 espaços x 3 posições x 4 grafias x 2 formas);
#   P3  revisão 1 intacta: alin_ref.py (v1) continua dando os esperados da revisão 1 nos 116 casos.
# Uso: PSQL=... AUD=<auditoria/ de 2e59ed3> python3 -I -B verifica-casos-revisao2.py [saida.tsv]
import csv, os, sys, re, collections
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
import exporta_alin as X, alin_ref as A1, alin_ref2 as A
src = open(os.path.join(AQUI, 'verifica-casos-revisao1.py'), encoding='utf-8').read()
src = src[:src.index('ent = [(i, t, c,')]          # só a carga dos 116 casos da revisão 1 (sem a execução)
G = {'__file__': os.path.join(AQUI, 'verifica-casos-revisao1.py')}; exec(compile(src, 'verifica-casos-revisao1.py', 'exec'), G)
casos_ant, fmt, ld, expande1 = G['casos'], G['fmt'], G['ld'], G['expande']
def expande(c):
    c = c.replace('{{NL}}', '\n')
    return expande1(re.sub(r'\{\{U\+([0-9A-F]{4})\}\}', lambda m: chr(int(m.group(1), 16)), c))
novos = [(c['id'], 'casos-alin-revisao2.tsv', expande(c['texto']), expande(c['candidata']), {'on': c['esperado_on'], 'off': c['esperado_off']})
         for c in ld('casos-alin-revisao2.tsv')]
assert len(casos_ant) == 116 and len(novos) == 36
casos = casos_ant + novos
# P1
sys.path.insert(0, os.path.join(os.environ['AUD'], 'h3b-r10-desenho-v5')); import oraculo_c2_v5 as V5
assert A.ESP34 == V5.ESPACOS and len(A.ESP34) == 34 and sum(1 for i in range(0x110000) if chr(i).isspace()) == 29
# P2
p2 = 0
for e in A.ESP34:
    for g in ('omitido', 'OMITIDO', 'Omitido', 'oMiTiDo'):
        for corpo in (e + '[' + g + ']', '[' + e + g + ']', '[' + g + e + ']'):
            t = f"api_key := '{corpo}' || 'b';"; c = f"api_key := '{corpo}' || '[omitido]';"
            p2 += 1; assert A.texto_com_marcador(t), repr(t)
        for solto in ('[' + e + g + ']',):
            t = f"api_key := x{solto} || 'b';"
            p2 += 1; assert A.texto_com_marcador(t), repr(t)
ent = [(i, t, c, 'sql') for i, _, t, c, _ in casos]
saida = []; tot = collections.Counter()
for scs in ('on', 'off'):
    R, _ = X.exporta(ent=ent, scs=scs)
    por = collections.defaultdict(dict)
    for r in R: por[r['id']][r['modo']] = r
    for i, f, t, c, esp in casos:
        for modo in ('on', 'off'):
            r = por[i].get(modo); K = None
            if r is not None:
                ns = sorted(n for x in r['fendas'] if x['lado'] == 'o' for n in (x['ns'] or []))
                if len(ns) == sum(1 for tk in A.lex(t, modo) if tk[0] == 'lit'):
                    pos = {n: k for k, n in enumerate(ns)}; K = {pos[n] for n in r['contados'] if n in pos}
                else:
                    tot['lexer_diverge'] += 1
            r2 = fmt(A.avalia(t, c, modo, rev=True, K=K)) if K is not None else 'SEM_CONTAGEM_E2'
            r1 = fmt(A1.avalia(t, c, modo, rev=True, K=K)) if K is not None else 'SEM_CONTAGEM_E2'
            ok = r2 == esp[modo]
            tot['v2_' + ('ok' if ok else 'falha')] += 1
            if f != 'casos-alin-revisao2.tsv':
                tot['v1_rev1_' + ('ok' if r1 == esp[modo] else 'falha')] += 1   # P3
            saida.append((i, scs, modo, esp[modo], r2, r1, 'OK' if ok else 'FALHA'))
cab = ('id', 'sessao', 'leitura', 'esperado', 'validador_v2', 'validador_v1_informativo', 'v2')
txt = '\t'.join(cab) + '\n' + ''.join('\t'.join(s) + '\n' for s in saida)
if len(sys.argv) > 1: open(sys.argv[1], 'w', encoding='utf-8').write(txt)
print(txt); print(dict(tot), 'P1 ok, P2 ok:', p2)
print('falhas v2:', sorted({s[0] for s in saida if s[6] == 'FALHA'}))
print('casos novos em que v1 e v2 diferem:', sorted({s[0] for s in saida if s[0].startswith('AL-R2') and s[4] != s[5]}))
sys.exit(0 if tot['v2_falha'] == 0 and tot['lexer_diverge'] == 0 and tot['v1_rev1_falha'] == 0 else 1)

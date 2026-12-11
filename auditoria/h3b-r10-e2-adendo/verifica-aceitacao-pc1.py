# Ferramenta de DESENHO: confere o modelo de referência pc1r_ref.py contra os 30 casos de aceitação congelados em
# 46115ce (estado, regra e texto exato), e as propriedades do protocolo de aceitação no nível da etapa PC-1:
#   P-SEG  o segredo do caso não aparece na saída;
#   P-PER  todo deve_permanecer aparece na saída;
#   P-EST  saída MASCARADO_PC1 tem o mesmo esqueleto E1 (tokens sem espaço e sem comentário) do texto, nas leituras
#          on e off, e o mesmo número e tipo (linha/bloco) de comentários;
#   P-OMI  saída OMITIDO_PC1 é exatamente o marcador da lista fechada proposta.
# Conferência de consistência do desenho, não teste de implementação (não existe implementação).
# Uso: python3 -I -B verifica-aceitacao-pc1.py [saida.tsv]
import csv, os, sys
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
import pc1r_ref as P, alin_ref2 as L
ex = lambda s: s.replace('{{NL}}', '\n').replace('{{CR}}', '\r')
C = list(csv.DictReader(open(os.path.join(AQUI, 'casos-aceitacao-pc1.tsv'), encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
assert len(C) == 30
def kinds(t, m): return [x[1][:2] for x in L.lex(t, m) if x[0] == 'com']
lin = []; falhas = 0
for c in C:
    t = ex(c['texto']); esp = t if c['esperado_texto'] == '=' else ex(c['esperado_texto'])
    est, reg, out = P.pc1r(c['campo'], t)
    chk = {'estado': est == c['esperado_estado'], 'regra': reg == c['esperado_regra'], 'texto': out == esp,
           'P-SEG': not c['segredo'] or c['segredo'] not in out,
           'P-PER': not c['deve_permanecer'] or ex(c['deve_permanecer']) in out}
    if est == 'MASCARADO_PC1':
        chk['P-EST'] = all(P.esqueleto(out, m) == P.esqueleto(t, m) and kinds(out, m) == kinds(t, m) for m in ('on', 'off'))
    if est == 'OMITIDO_PC1':
        chk['P-OMI'] = out == P.OM
    ok = all(chk.values()); falhas += not ok
    lin.append((c['id'], c['esperado_estado'] + '/' + c['esperado_regra'], est + '/' + reg,
                ' '.join(k for k, v in chk.items() if not v) or '-', 'OK' if ok else 'FALHA'))
txt = 'id\tesperado\tobtido_modelo\tverificacoes_que_falharam\tresultado\n' + ''.join('\t'.join(x) + '\n' for x in lin)
if len(sys.argv) > 1: open(sys.argv[1], 'w', encoding='utf-8').write(txt)
print(txt); print('falhas:', falhas)
sys.exit(0 if falhas == 0 else 1)

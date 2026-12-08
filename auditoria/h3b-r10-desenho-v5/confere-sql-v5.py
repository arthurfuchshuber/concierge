# Confere o avaliador SQL v5 (avalia-oraculo-v5-{on,off}.csv) com o Python v5, saída a saída (classe, veredito, motivos),
# e resume o avaliador SQL v4 sobre as negativas (avalia-v4-negativos-{on,off}.csv). Uso: python3 confere-sql-v5.py
import csv, collections, sys
def rt(p): return list(csv.DictReader(open(p, newline=''), delimiter='\t'))
P = {}
for r in rt('regressao-sintetica-v5.tsv'): P[(r['chave'], r['variante'])] = (r['classe_obtida_v5'], r['aprovado_v5'], r['motivos_v5'])
NEG = {}
for r in rt('verificacao-negativa-v5.tsv'):
    P[(r['chave'], 'NEG:' + r['variante'])] = (r['classe_v5'], r['aprovado_v5'], r['motivos_v5']); NEG[(r['chave'], 'NEG:' + r['variante'])] = r
ok = True
for m in ('on', 'off'):
    Q = list(csv.DictReader(open(f'avalia-oraculo-v5-{m}.csv', newline='')))
    d = [(r['chave'], r['variante']) for r in Q if P.get((r['chave'], r['variante'])) != (r['classe_obtida'], r['aprovado'], r['motivos'])]
    neg = [r for r in Q if r['variante'].startswith('NEG:')]
    print(f"{m}: saidas {len(Q)} (sinteticas v4 {len(Q)-len(neg)}, negativas {len(neg)}); iguais ao Python {len(Q)-len(d)}; divergentes {len(d)} {d[:3]}")
    print(f"{m}: negativas invalidas aprovadas pelo SQL v5: {sum(1 for r in neg if r['aprovado']=='t' and NEG[(r['chave'], r['variante'])]['veredito_esperado']=='f')}")
    ok &= not d and len(Q) == len(P)
    Q4 = list(csv.DictReader(open(f'avalia-v4-negativos-{m}.csv', newline='')))
    c = collections.Counter((NEG[(r['chave'], r['variante'])]['motivos_esperados'] or 'valida', r['aprovado']) for r in Q4
                            if NEG[(r['chave'], r['variante'])]['veredito_esperado'] == 'f')
    print(f"{m}: SQL v4 (defeito) sobre as negativas invalidas, por motivo esperado e veredito v4: {dict(sorted(c.items()))}")
print('SQL v5 = Python v5:', ok)
sys.exit(0 if ok else 1)

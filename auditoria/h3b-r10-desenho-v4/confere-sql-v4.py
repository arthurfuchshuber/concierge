# Confere o avaliador SQL (avalia-oraculo-v4-{on,off}.csv) com o de referência em Python (verificacao-sintetica-v4.tsv):
# mesma classe obtida, mesmo veredito e mesmos motivos, saída a saída. Uso: python3 confere-sql-v4.py
import csv, collections
P = {(r['chave'], r['variante']): r for r in csv.DictReader(open('verificacao-sintetica-v4.tsv', newline=''), delimiter='\t')}
ok = True
for m in ('on', 'off'):
    Q = list(csv.DictReader(open(f'avalia-oraculo-v4-{m}.csv', newline='')))
    d = [(r['chave'], r['variante']) for r in Q
         if (p := P[(r['chave'], r['variante'])]) and (r['classe_obtida'] != p['classe_obtida'] or r['aprovado'] != p['aprovado_v4']
             or sorted(filter(None, r['motivos'].split(','))) != sorted(filter(None, p['motivos_v4'].split(','))))]
    print(m, 'saidas', len(Q), 'iguais ao Python', len(Q) - len(d), 'divergentes', d[:5],
          'aprovadas', sum(r['aprovado'] == 't' for r in Q))
    ok &= not d and len(Q) == len(P)
print('SQL = Python:', ok)

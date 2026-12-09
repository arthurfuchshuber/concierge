# Linha de base da E1 aprovada (65cc421, sombra-e1.sql intacta) nos 298 casos da matriz congelada: decisão, portões,
# integridade e diagnósticos, nas leituras on e off. Gravada no congelamento, antes de qualquer código da E2; o CE8
# exige que a sombra E1+E2 reproduza estes arquivos byte a byte.
# Uso: PSQL="runuser -u postgres -- psql" python3 linha-de-base-e1-e2.py
import csv, sys
sys.path.insert(0, '../h3b-r10-e1')
from sombra_comum import consulta, roda
T = list(csv.DictReader(open('textos-e2.tsv', encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
ent = [(t['id'], t['texto'], None if t['candidata'] in ('-', 'NULL') else t['candidata'], 'sql') for t in T]
sql = consulta(ent, open('../h3b-r10-e1/sombra-e1.sql', encoding='utf-8').read())
for m in ('on', 'off'):
    txt, dt = roda(sql, m)
    open(f'linha-de-base-e1-e2-{m}.csv', 'w', encoding='utf-8').write(txt)
    print(m, txt.count('\n') - 1, 'linhas', round(dt, 2), 's')

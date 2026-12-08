# Prova de viabilidade R10 (descartável): carrega entradas no banco tspike. Não é o motor.
import csv, glob, sys, os
csv.field_size_limit(10**9)
A='/tmp/audwt9a/auditoria/h3b-coleta'; W='/tmp/h3bq/r9a/work'; R9A='/tmp/audwt9a/auditoria/h3b-coleta-r9a'
rows=[]
for r in csv.DictReader(open(f'{W}/armazenadas-r9-on.csv')):
    rows.append(('armazenada', f"{r['migration']}|{r['tabela']}|{r['politica']}|{r['campo']}|{r['i']}", r['campo'], r['original']))
for r in csv.DictReader(open(f'{W}/final-funcoes.csv')):
    rows.append(('funcao_armazenada', f"{r['esquema']}.{r['nome']}({r['args']})", 'definicao', r['definicao']))
for r in csv.DictReader(open(f'{A}/corpus-repositorio.tsv'), delimiter='\t'):
    rows.append(('corpus_'+r['tipo'], f"{r['nome']}|{r['arquivo']}", 'definicao' if r['tipo']=='funcao' else 'qual', r['texto']))
for f in sorted(glob.glob(f'{A}/casos-teste*.tsv'))+[f'{R9A}/casos-adversariais-r9a.tsv']:
    for r in csv.DictReader(open(f), delimiter='\t'):
        rows.append(('caso:'+os.path.basename(f), r['id'], r.get('campo') or 'definicao', r['entrada']))
w=csv.writer(sys.stdout)
for i,r in enumerate(rows,1): w.writerow((i,)+r)

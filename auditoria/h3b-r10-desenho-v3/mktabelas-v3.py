# Gera (1) tabelas Markdown das linhas de base com '|' escapado (os CSVs não mudam), (2) a matriz consolidada
# vigente (R9A + v1 + v2 + v3, com reclassificação e supersedes) e (3) as contagens usadas nos critérios.
import csv, collections, sys, os
B=sys.argv[1] if len(sys.argv)>1 else '..'   # pasta auditoria/ do repositório
def tsv(p): return list(csv.DictReader(open(p,newline=''),delimiter='\t'))
def esc(s): return s.replace('|','\\|')
V1=f'{B}/h3b-r10-desenho'; V2=f'{B}/h3b-r10-desenho-v2'; V3=f'{B}/h3b-r10-desenho-v3'
def tabela(csvp, casos, saida, titulo):
    cl={x['id']:x['classe_semantica'] for x in tsv(casos)}
    out=[f'# {titulo}','',f'Gerada por `mktabelas-v3.py` a partir de `{os.path.basename(csvp)}` (CSV inalterado). O `|` dos valores está escapado como `\\|`.','',
         '| ID | Classe semântica | Esperado | Classe obtida r9 | Situação r9 |','|---|---|---|---|---|']
    for x in csv.DictReader(open(csvp)):
        sit='ok' if x['aprovado']=='t' else ('**VAZA**' if x['segredo_ausente']=='f' else ('**falso positivo**' if x['esperado']=='INALTERADO' else 'protege, mas não omite' if x['esperado']=='OMITIDO' else 'estrutura'))
        out.append(f"| {x['id']} | {cl[x['id']]} | {esc(x['esperado'])} | {x['classe_obtida']} | {sit} |")
    open(saida,'w').write('\n'.join(out)+'\n')
tabela(f'{V1}/linha-de-base-r9-casos-r10-on.csv', f'{V1}/casos-r10-novos.tsv', f'{V3}/tabela-linha-de-base-v1-corrigida.md','Linha de base r9 nos casos R10 v1 (64), tabela corrigida')
tabela(f'{V2}/linha-de-base-r9-casos-r10-v2-on.csv', f'{V2}/casos-r10-v2-novos.tsv', f'{V3}/tabela-linha-de-base-v2-corrigida.md','Linha de base r9 nos casos R10 v2 (58), tabela corrigida')
tabela(f'{V3}/linha-de-base-r9-casos-r10-v3-on.csv', f'{V3}/casos-r10-v3-novos.tsv', f'{V3}/tabela-linha-de-base-v3.md','Linha de base r9 nos casos R10 v3 (17)')
# matriz consolidada vigente
rows=[]
rec={x['id']:x for x in tsv(f'{V1}/reclassificacao-r9a.tsv')}
s2={x['id']:x for x in tsv(f'{V2}/supersede-r10-v2.tsv')}
s3={x['id']:x for x in tsv(f'{V3}/supersede-r10-v3.tsv')}
for x in tsv(f'{B}/h3b-coleta-r9a/casos-adversariais-r9a.tsv'):
    r=rec[x['id']]; esp, cla, fonte = r['esperado_r10'], r['classe_semantica'], 'reclassificacao-r9a.tsv (v1)'
    if x['id'] in s2: esp, cla, fonte = s2[x['id']]['esperado_v2'], s2[x['id']]['classe_v2'], 'supersede-r10-v2.tsv'
    rows.append([x['id'],'R9A',x['esperado'],esp,cla,x['segredos'],fonte])
for x in tsv(f'{V1}/casos-r10-novos.tsv'):
    esp, cla, fonte = x['esperado'], x['classe_semantica'], 'casos-r10-novos.tsv'
    if x['id'] in s2: esp, cla, fonte = s2[x['id']]['esperado_v2'], s2[x['id']]['classe_v2'], 'supersede-r10-v2.tsv'
    rows.append([x['id'],'R10v1',x['esperado'],esp,cla,x['segredos'],fonte])
for x in tsv(f'{V2}/casos-r10-v2-novos.tsv'):
    esp, cla, fonte = x['esperado'], x['classe_semantica'], 'casos-r10-v2-novos.tsv'
    if x['id'] in s3: esp, cla, fonte = s3[x['id']]['esperado_v3'], s3[x['id']]['classe_v3'], 'supersede-r10-v3.tsv'
    rows.append([x['id'],'R10v2',x['esperado'],esp,cla,x['segredos'],fonte])
for x in tsv(f'{V3}/casos-r10-v3-novos.tsv'):
    rows.append([x['id'],'R10v3',x['esperado'],x['esperado'],x['classe_semantica'],x['segredos'],'casos-r10-v3-novos.tsv'])
w=csv.writer(open(f'{V3}/matriz-consolidada-r10-v3.tsv','w'),delimiter='\t',lineterminator='\n')
w.writerow(['id','conjunto','esperado_no_arquivo_congelado','esperado_vigente','classe_vigente','segredos','fonte_da_expectativa_vigente']); w.writerows(rows)
# contagens
c=collections.Counter((r[1],r[4]) for r in rows); e=collections.Counter(r[3] for r in rows)
print('casos', len(rows)); print('por conjunto', collections.Counter(r[1] for r in rows))
print('classe', collections.Counter(r[4] for r in rows)); print('esperado', e)
print('INALTERADO vigente (C4)', sum(1 for r in rows if r[3]=='INALTERADO'))
print('INDETERMINAVEL (C17)', sum(1 for r in rows if r[4]=='INDETERMINAVEL'), 'todos OMITIDO:', all(r[3]=='OMITIDO' for r in rows if r[4]=='INDETERMINAVEL'))
print('com segredo e esperado != INALTERADO', sum(1 for r in rows if r[5] and r[3]!='INALTERADO'))
print('C16 (v2/v3 grupos H,S,T,I,R,E,A com segredo)', sum(1 for r in rows if r[1] in ('R10v2','R10v3') and r[0][3] in 'HSTIREA' and r[5] and r[3]!='INALTERADO'))
for k in sorted(c): print(k, c[k])

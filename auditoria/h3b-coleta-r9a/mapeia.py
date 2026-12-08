# Mapeia cada política do corpus (arquivo da migration + nome) para a forma ARMAZENADA (pg_policies) logo depois
# daquela migration. Saída: politicas-armazenadas.tsv
import csv,os,glob,re,collections,sys
csv.field_size_limit(10**9)
corpus=[r for r in csv.DictReader(open('/tmp/h3bq/r9/corpus-repositorio.tsv'),delimiter='\t') if r['tipo']=='politica']
apl=[l.split()[:3] for l in open('aplicacao.txt')]
idx={f:n for n,f,_ in apl}
def snap(n):
    return {(r['schemaname'],r['tablename'],r['policyname']):r for r in csv.DictReader(open(f'snap/{n}.csv'))}
prev={}; nova={}   # (arquivo, chave) -> linha armazenada
for n,f,_ in apl:
    s=snap(n)
    for k,r in s.items():
        p=prev.get(k)
        if p is None or (p['qual'],p['with_check'],p['cmd'],p['roles'])!=(r['qual'],r['with_check'],r['cmd'],r['roles']):
            nova[(f,k)]=r
    # também conta como "tocada" se a política foi recriada igual (drop+create na mesma migration): registra mesmo assim
    for k,r in s.items(): nova.setdefault((f,k),None) if False else None
    prev=s
final=prev
out=[]; falta=[]
for i,c in enumerate(corpus):
    f=os.path.basename(c['arquivo']); m=re.match(r'(.*) on ([^.]+)\.(.+)$',c['nome'])
    pol,sch,tab=m.group(1),m.group(2),m.group(3)
    if '%' in c['nome']:   # política gerada em laço (format com %I): todas as criadas naquela migration com o mesmo padrão
        rx=re.compile('^'+re.escape(pol).replace('%I','.+').replace('%s','.+')+'$'); rt=re.compile('^'+re.escape(tab).replace('%I','.+').replace('%s','.+')+'$')
        hits=[(k,r) for (ff,k),r in nova.items() if ff==f and r is not None and rx.match(k[2]) and rt.match(k[1])]
        if not hits: falta.append((i,f,c['nome'])); continue
        for k,r in sorted(hits):
            out.append(dict(n=f"{i+1}.{k[1]}",migration=f,esquema=k[0],tabela=k[1],politica=k[2],cmd=r['cmd'],roles=r['roles'],
                qual=r['qual'],with_check=r['with_check'],origem='gerada em laço (%I) nesta migration',
                na_versao_final=('sim' if final.get(k) and (final[k]['qual'],final[k]['with_check'])==(r['qual'],r['with_check']) else 'não')))
        continue
    k=(sch,tab,pol); r=nova.get((f,k))
    origem='criada/alterada nesta migration'
    if r is None:
        # recriada idêntica (drop + create) na mesma migration: forma armazenada = a do retrato daquela migration
        s=snap(idx[f]); r=s.get(k); origem='presente depois desta migration (sem mudança de texto armazenado)'
    if r is None: falta.append((i,f,c['nome'])); continue
    out.append(dict(n=i+1,migration=f,esquema=sch,tabela=tab,politica=pol,cmd=r['cmd'],roles=r['roles'],
                    qual=r['qual'],with_check=r['with_check'],origem=origem,
                    na_versao_final=('sim' if final.get(k) and (final[k]['qual'],final[k]['with_check'])==(r['qual'],r['with_check']) else 'não')))
w=csv.DictWriter(open('politicas-armazenadas.tsv','w',newline=''),fieldnames=list(out[0]),delimiter='\t',lineterminator='\n')
w.writeheader(); [w.writerow(o) for o in out]
print('corpus',len(corpus),'reproduzidas',len(out),'faltam',len(falta))
for x in falta: print(' FALTA',x)
print('expressões não nulas: qual',sum(1 for o in out if o['qual']),'with_check',sum(1 for o in out if o['with_check']))
print('políticas na versão final do banco',len(final))

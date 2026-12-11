# Gera armazenadas-<rev>.sql: aplica o MOTOR exato (trecho do bloco4.sql do commit da revisão) às expressões
# ARMAZENADAS em pg_policies (qual e with_check) no banco local tpol. Campos com os mesmos nomes do bloco 1.
# Conjunto A: as 307 políticas do corpus (381 instâncias: laços %I expandidos), na forma logo depois da migration
# que as criou. Conjunto B: políticas da versão final do banco que não estão em A (ex.: criadas por drizzle/migrations).
import csv,hashlib,sys
csv.field_size_limit(10**9)
rev=sys.argv[1]
A="-- ===== MOTOR DE PROTEÇÃO"; Z="-- ===== FIM DO MOTOR ====="
t=open(f'motores/bloco4-{rev}.sql').read(); E=t[t.index(A):t.index(Z)+len(Z)]
a=list(csv.DictReader(open('politicas-armazenadas.tsv'),delimiter='\t'))
fin=list(csv.DictReader(open('final-pg_policies.csv')))
vistos={(r['esquema'],r['tabela'],r['politica'],r['qual'],r['with_check']) for r in a}
rows=[]
for r in a:
    for campo in ('qual','with_check'):
        if r[campo]: rows.append(('A',r['n'],r['migration'],f"{r['esquema']}.{r['tabela']}",r['politica'],r['cmd'],campo,r[campo]))
for r in fin:
    if (r['schemaname'],r['tablename'],r['policyname'],r['qual'],r['with_check']) in vistos: continue
    for campo in ('qual','with_check'):
        if r[campo]: rows.append(('B','final','(versão final do banco)',f"{r['schemaname']}.{r['tablename']}",r['policyname'],r['cmd'],campo,r[campo]))
def q(x):
    if '\\' in x: return "E'"+x.replace('\\','\\\\').replace("'","''")+"'"
    return "'"+x.replace("'","''")+"'"
vals=",\n".join("("+", ".join([str(i)]+[q(x) for x in r])+")" for i,r in enumerate(rows,1))
sql=f"""-- Motor da revisão {rev} (SHA-256 do trecho: {hashlib.sha256(E.encode()).hexdigest()}) sobre expressões armazenadas.
with recursive exprs(i, conjunto, item, migration, tabela, politica, cmd, campo, original) as (values
{vals}
),
b0 as (select e.i::text as id, jsonb_build_object(e.campo, e.original) as resultado from exprs e),
{E}
select e.i, e.conjunto, e.item, e.migration, e.tabela, e.politica, e.cmd, e.campo, length(e.original) as tamanho, s.modo, s.motivo_modo_texto,
       case when s.texto_seguro = e.original then 'INALTERADO'
            when s.texto_seguro like '[omitido: %' then 'OMITIDO' else 'MASCARADO' end as resultado,
       e.original, case when s.texto_seguro <> e.original then s.texto_seguro end as texto_protegido
from exprs e join seguros s on s.id = e.i::text and s.caminho = array[e.campo]
order by e.i;
"""
open(f'armazenadas-{rev}.sql','w').write(sql); print(rev,len(rows),'expressões', hashlib.sha256(E.encode()).hexdigest()[:16])

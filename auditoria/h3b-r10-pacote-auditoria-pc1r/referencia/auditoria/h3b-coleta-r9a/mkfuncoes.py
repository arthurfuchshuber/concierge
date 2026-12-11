# Aplica o motor exato da revisão às definições ARMAZENADAS (pg_get_functiondef) das funções do esquema public no banco
# local tpol (campo "definicao", como na Q6). Complemento: a Q6 lê só uma lista de funções; aqui vão todas.
import csv,hashlib,sys
csv.field_size_limit(10**9)
rev=sys.argv[1]
A="-- ===== MOTOR DE PROTEÇÃO"; Z="-- ===== FIM DO MOTOR ====="
t=open(f'motores/bloco4-{rev}.sql').read(); E=t[t.index(A):t.index(Z)+len(Z)]
fn=list(csv.DictReader(open('final-funcoes.csv')))
def q(x):
    if '\\' in x: return "E'"+x.replace('\\','\\\\').replace("'","''")+"'"
    return "'"+x.replace("'","''")+"'"
vals=",\n".join(f"({i}, {q(f['nome'])}, {q(f['args'])}, {q(f['definicao'])})" for i,f in enumerate(fn,1))
sql=f"""-- Motor da revisão {rev} (SHA-256 do trecho: {hashlib.sha256(E.encode()).hexdigest()}) sobre definições armazenadas.
with recursive fx(i, nome, args, original) as (values
{vals}
),
b0 as (select f.i::text as id, jsonb_build_object('definicao', f.original) as resultado from fx f),
{E}
select f.i, f.nome, f.args, length(f.original) as tamanho, s.modo, s.motivo_modo_texto,
       case when s.texto_seguro = f.original then 'INALTERADO'
            when s.texto_seguro like '[omitido: %' then 'OMITIDO' else 'MASCARADO' end as resultado,
       case when s.texto_seguro <> f.original then s.texto_seguro end as texto_protegido
from fx f join seguros s on s.id = f.i::text and s.caminho = array['definicao']
order by f.i;
"""
open(f'funcoes-{rev}.sql','w').write(sql); print(rev,len(fn))

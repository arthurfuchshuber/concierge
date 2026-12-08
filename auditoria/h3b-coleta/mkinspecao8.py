# Gera inspecao-repositorio.sql: aplica o MOTOR (cópia byte a byte do bloco4.sql) ao código real do repositório
# (corpus-repositorio.tsv: corpo das funções e políticas em supabase/migrations, main 4e55162).
# Funções entram no campo "definicao" e políticas no campo "qual", como nos blocos.
import csv,hashlib
csv.field_size_limit(10**9)
A="-- ===== MOTOR DE PROTEÇÃO"; Z="-- ===== FIM DO MOTOR ====="
t=open('bloco4.sql').read(); E=t[t.index(A):t.index(Z)+len(Z)]
rows=list(csv.DictReader(open('corpus-repositorio.tsv'),delimiter='\t'))
def q(x):
    if '\\' in x: return "E'"+x.replace('\\','\\\\').replace("'","''")+"'"
    return "'"+x.replace("'","''")+"'"
vals=",\n".join(f"({n}, {q(r['tipo'])}, {q(r['nome'])}, {q(r['arquivo'])}, {q('definicao' if r['tipo']=='funcao' else 'qual')}, {q(r['texto'])})" for n,r in enumerate(rows,1))
sql=f"""-- Inspeção (expectativa congelada: todo item INALTERADO): motor de proteção aplicado ao código real do repositório.
-- SHA-256 do motor: {hashlib.sha256(E.encode()).hexdigest()}
with recursive corpus(n, tipo, nome, arquivo, campo, original) as (values
{vals}
),
b0 as (select c.n::text as id, jsonb_build_object(c.campo, c.original) as resultado from corpus c),
{E}
select c.tipo, c.nome, c.arquivo, length(c.original) as tamanho, s.modo, s.motivo_modo_texto,
       case when s.texto_seguro = c.original then 'INALTERADO'
            when s.texto_seguro like '[omitido: %' then 'OMITIDO' else 'MASCARADO' end as resultado,
       case when s.texto_seguro <> c.original then s.texto_seguro end as texto_protegido
from corpus c
join seguros s on s.id = c.n::text and s.caminho = array[c.campo]
order by c.tipo, c.nome, c.n;
"""
open('inspecao-repositorio.sql','w').write(sql); print(len(rows))

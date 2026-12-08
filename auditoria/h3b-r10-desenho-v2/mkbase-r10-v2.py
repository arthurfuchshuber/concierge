# R10 (linha de base): roda o motor EXATO da r9 (trecho do bloco4.sql do commit da revisão) nos casos adversariais congelados.
import csv,hashlib,sys
rev=sys.argv[1]
A="-- ===== MOTOR DE PROTEÇÃO"; Z="-- ===== FIM DO MOTOR ====="
t=open(f'motores/bloco4-{rev}.sql').read(); E=t[t.index(A):t.index(Z)+len(Z)]
def rd(f): return list(csv.reader(open(f,newline=''),delimiter='\t'))[1:]
rows=[]
for r in rd('casos-r10-v2-novos.tsv'):
    i,campo,cond,ent,seg,esp,keep,modo,classe,integ=r; col=''
    rows.append([i,'r10',campo,col,cond,ent,seg,esp,esp,keep,modo])
def q(x):
    if '\\' in x: return "E'"+x.replace('\\','\\\\').replace("'","''")+"'"
    return "'"+x.replace("'","''")+"'"
vals=",\n".join("(%s)"%", ".join(q(x) for x in [r[0]+'#'+r[1]]+r) for r in rows)
grupos="array['r10']"
sql=f"""-- Testes do motor de proteção com valores FICTÍCIOS. Nenhuma credencial real.
-- Gerado por mkbase-r10-v2.py com o motor da revisão {rev}.
-- SHA-256 do motor: {hashlib.sha256(E.encode()).hexdigest()}
-- Somente leitura: um único SELECT sobre uma lista VALUES.
with recursive casos(chave, id, grupo, campo, coluna, condicao, entrada, segredos, esperado, esperado_r7, deve_permanecer, modo_esperado) as (values
{vals}
),
b0 as (
  select c.chave as id,
         case when c.coluna = '' then jsonb_build_object(c.campo, c.entrada)
              else jsonb_build_object('column_name', c.coluna, c.campo, c.entrada) end as resultado
  from casos c
),
{E}
,
classificado as (
  select c.*, p.doc ->> c.campo as obtido, s.modo as modo_obtido, s.motivo_modo_texto,
         case when (p.doc ->> c.campo) = c.entrada then 'INALTERADO'
              when (p.doc ->> c.campo) like '[omitido: %' then 'OMITIDO'
              else 'MASCARADO' end as classe_obtida
  from casos c
  join protegido p on p.id = c.chave
  join seguros s on s.id = c.chave and s.caminho = array[c.campo]
),
avaliado as (
  select k.*,
         coalesce((select bool_and(position(x in k.obtido) = 0) from unnest(string_to_array(nullif(k.segredos,''), '||')) x), true) as segredo_ausente,
         coalesce((select bool_and(position(x in k.obtido) > 0) from unnest(string_to_array(nullif(k.deve_permanecer,''), '||')) x), true) as estrutura_preservada
  from classificado k
)
select id, grupo, campo, coluna, condicao, entrada, esperado, esperado_r7, classe_obtida, obtido, modo_esperado, modo_obtido,
       motivo_modo_texto, segredo_ausente, estrutura_preservada,
       (classe_obtida = any (string_to_array(esperado, '|')) and segredo_ausente and estrutura_preservada
        and (modo_esperado = '' or modo_esperado = modo_obtido)) as aprovado
from avaliado
order by array_position({grupos}, grupo), id;
"""
open(f'linha-de-base-{rev}-casos-r10-v2.sql','w').write(sql); print(rev,len(rows))
print('motor_sha256',hashlib.sha256(E.encode()).hexdigest(),'linhas',len(rows))

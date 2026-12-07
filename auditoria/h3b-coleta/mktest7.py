# Uso: python3 mktest7.py   (na pasta dos blocos)
# Gera teste-mascara.sql: aplica o MOTOR DE PROTEÇÃO copiado byte a byte do bloco4.sql (e conferido igual nos
# blocos 1, 2 e 3) a todos os casos congelados:
#   * casos-teste.tsv (157) no modo texto (campo texto_livre), com o resultado esperado original;
#   * os mesmos 157 num campo de código SQL (campo definicao), com esperado-157-modo-sql.tsv;
#   * casos-teste-r7.tsv (94), casos-teste-r7-complemento.tsv (11) e casos-teste-r7-complemento2.tsv (4).
import csv,hashlib
A="-- ===== MOTOR DE PROTEÇÃO"; Z="-- ===== FIM DO MOTOR ====="
def engine(f):
    t=open(f).read(); i=t.index(A); j=t.index(Z)+len(Z); return t[i:j]
E=engine('bloco4.sql')
for n in (1,2,3): assert engine(f'bloco{n}.sql')==E, f'motor diferente no bloco{n}'
old=list(csv.reader(open('casos-teste.tsv',newline=''),delimiter='\t'))[1:]
sqlexp={r[0]:r[2] for r in list(csv.reader(open('esperado-157-modo-sql.tsv',newline=''),delimiter='\t'))[1:]}
rows=[]
for r in old:
    i,cond,ent,seg,esp,keep=r
    rows.append([i+'/texto','157-texto','texto_livre',cond,ent,seg,esp,keep,'texto'])
    rows.append([i+'/sql','157-sql','definicao',cond,ent,seg,sqlexp[i],keep,''])
for f,g in (('casos-teste-r7.tsv','r7'),('casos-teste-r7-complemento.tsv','r7-complemento'),('casos-teste-r7-complemento2.tsv','r7-complemento2')):
    for r in list(csv.reader(open(f,newline=''),delimiter='\t'))[1:]:
        i,campo,cond,ent,seg,esp,keep,modo=r
        rows.append([i,g,campo,cond,ent,seg,esp,keep,modo])
assert len({r[0] for r in rows})==len(rows)
def q(x):
    if '\\' in x: return "E'"+x.replace('\\','\\\\').replace("'","''")+"'"
    return "'"+x.replace("'","''")+"'"
vals=",\n".join("(%s)"%", ".join(q(x) for x in r) for r in rows)
sql=f"""-- Testes do motor de proteção com valores FICTÍCIOS. Nenhuma credencial real.
-- Gerado por mktest7.py. O motor abaixo é cópia byte a byte do bloco4.sql (igual nos blocos 1, 2 e 3).
-- SHA-256 do motor: {hashlib.sha256(E.encode()).hexdigest()}
-- Somente leitura: um único SELECT sobre uma lista VALUES.
with recursive casos(id, grupo, campo, condicao, entrada, segredos, esperado, deve_permanecer, modo_esperado) as (values
{vals}
),
b0 as (
  select c.id, jsonb_build_object(c.campo, c.entrada) as resultado from casos c
),
{E}
,
classificado as (
  select c.*, p.doc ->> c.campo as obtido, s.modo as modo_obtido, s.motivo_modo_texto,
         case when (p.doc ->> c.campo) = c.entrada then 'INALTERADO'
              when (p.doc ->> c.campo) like '[omitido: %' then 'OMITIDO'
              else 'MASCARADO' end as classe_obtida
  from casos c
  join protegido p on p.id = c.id
  join seguros s on s.id = c.id and s.caminho = array[c.campo]
),
avaliado as (
  select k.*,
         coalesce((select bool_and(position(x in k.obtido) = 0) from unnest(string_to_array(nullif(k.segredos,''), '||')) x), true) as segredo_ausente,
         coalesce((select bool_and(position(x in k.obtido) > 0) from unnest(string_to_array(nullif(k.deve_permanecer,''), '||')) x), true) as estrutura_preservada
  from classificado k
)
select id, grupo, campo, condicao, entrada, esperado, classe_obtida, obtido, modo_esperado, modo_obtido,
       motivo_modo_texto, segredo_ausente, estrutura_preservada,
       (classe_obtida = esperado and segredo_ausente and estrutura_preservada
        and (modo_esperado = '' or modo_esperado = modo_obtido)) as aprovado
from avaliado
order by array_position(array['157-texto','157-sql','r7','r7-complemento','r7-complemento2'], grupo), id;
"""
open('teste-mascara.sql','w').write(sql)
print('motor_sha256',hashlib.sha256(E.encode()).hexdigest(),'linhas',len(rows))

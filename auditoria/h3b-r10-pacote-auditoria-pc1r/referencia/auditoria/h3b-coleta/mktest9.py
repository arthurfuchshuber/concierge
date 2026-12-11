# Uso: python3 mktest9.py   (na pasta dos blocos)
# Gera teste-mascara.sql: aplica o MOTOR DE PROTEÇÃO copiado byte a byte do bloco4.sql (conferido igual nos
# blocos 1, 2 e 3) a todos os casos congelados:
#   * casos-teste.tsv (157) no modo texto e no campo de código SQL (esperado-157-modo-sql.tsv);
#   * casos-teste-r7.tsv (94), -r7-complemento.tsv (11), -r7-complemento2.tsv (4)  [revisão 7];
#   * casos-teste-r8.tsv (114) e casos-teste-r8-complemento.tsv (36) [revisão 8]; casos-teste-r9.tsv (67) e -r9-complemento.tsv (60) e -r9-complemento2.tsv (47) [revisão 9].
# supersede-r8.tsv (congelado antes) e supersede-r8-pos-execucao.tsv (decidido depois da 1ª execução) trocam o esperado de 4 + 3 casos da r7 (o esperado da r7 continua na matriz, coluna esperado_r7).
# Esperado "A|B" aceita qualquer das classes. Campo "column_default@coluna" vira {"column_name": coluna,
# "column_default": entrada}.
import csv,hashlib
A="-- ===== MOTOR DE PROTEÇÃO"; Z="-- ===== FIM DO MOTOR ====="
def engine(f):
    t=open(f).read(); i=t.index(A); j=t.index(Z)+len(Z); return t[i:j]
E=engine('bloco4.sql')
for n in (1,2,3): assert engine(f'bloco{n}.sql')==E, f'motor diferente no bloco{n}'
def rd(f): return list(csv.reader(open(f,newline=''),delimiter='\t'))[1:]
sup={r[0]+'/'+r[1]:r for r in rd('supersede-r8.tsv')+rd('supersede-r8-pos-execucao.tsv')+rd('supersede-r9-pos-execucao.tsv')}
old=rd('casos-teste.tsv')
sqlexp={r[0]:r[2] for r in rd('esperado-157-modo-sql.tsv')}
rows=[]
def add(i,g,campo,cond,ent,seg,esp,keep,modo):
    e7=esp
    s=sup.pop(i+'/'+g,None)
    if s: esp,seg,keep=s[3],s[4],s[5]
    col=''
    if '@' in campo: campo,col=campo.split('@')
    rows.append([i,g,campo,col,cond,ent,seg,esp,e7,keep,modo])
for r in old:
    i,cond,ent,seg,esp,keep=r
    add(i,'157-texto','texto_livre',cond,ent,seg,esp,keep,'texto')
    add(i,'157-sql','definicao',cond,ent,seg,sqlexp[i],keep,'')
G=[('casos-teste-r7.tsv','r7'),('casos-teste-r7-complemento.tsv','r7-complemento'),('casos-teste-r7-complemento2.tsv','r7-complemento2'),
   ('casos-teste-r8.tsv','r8'),('casos-teste-r8-complemento.tsv','r8-complemento'),
   ('casos-teste-r9.tsv','r9'),('casos-teste-r9-complemento.tsv','r9-complemento'),
   ('casos-teste-r9-complemento2.tsv','r9-complemento2')]
for f,g in G:
    for r in rd(f): add(r[0],g,*r[1:])
assert not sup, sup
assert len({(r[0],r[1]) for r in rows})==len(rows)
def q(x):
    if '\\' in x: return "E'"+x.replace('\\','\\\\').replace("'","''")+"'"
    return "'"+x.replace("'","''")+"'"
vals=",\n".join("(%s)"%", ".join(q(x) for x in [r[0]+'#'+r[1]]+r) for r in rows)
grupos="array['157-texto','157-sql','r7','r7-complemento','r7-complemento2','r8','r8-complemento','r9','r9-complemento','r9-complemento2']"
sql=f"""-- Testes do motor de proteção com valores FICTÍCIOS. Nenhuma credencial real.
-- Gerado por mktest9.py. O motor abaixo é cópia byte a byte do bloco4.sql (igual nos blocos 1, 2 e 3).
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
open('teste-mascara.sql','w').write(sql)
print('motor_sha256',hashlib.sha256(E.encode()).hexdigest(),'linhas',len(rows))

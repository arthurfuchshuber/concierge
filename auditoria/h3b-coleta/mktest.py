import csv,sys,hashlib
# Uso: python3 mktest.py bloco4.sql casos-teste.tsv teste-mascara.sql
bloco=sys.argv[1]; casos=sys.argv[2]; saida=sys.argv[3]
b4=open(bloco).read()
mask=b4[b4.index("regexp_replace(regexp_replace("):b4.index(" as mascarado")]
# os 4 blocos precisam conter a mesma cadeia e o mesmo detector, byte a byte
import os
for n in (1,2,3):
    o=open(os.path.join(os.path.dirname(os.path.abspath(bloco)),f"bloco{n}.sql")).read()
    assert mask in o, f"cadeia diferente no bloco{n}"
res=b4[b4.index("when (m.mascarado")+5:b4.index("\n             then '[omitido: possível")]
for n in (1,2,3):
    o=open(os.path.join(os.path.dirname(os.path.abspath(bloco)),f"bloco{n}.sql")).read()
    assert res in o, f"detector diferente no bloco{n}"
rows=list(csv.reader(open(casos,newline=''),delimiter='\t'))[1:]
def q(x):
    # literais com barra invertida (só nas descrições dos casos) vão como E'' para ler igual em ON e OFF
    if '\\' in x: return "E'"+x.replace('\\','\\\\').replace("'","''")+"'"
    return "'"+x.replace("'","''")+"'"
vals=",\n".join("(%s)"%", ".join(q(x) for x in r) for r in rows)
sql=f"""-- Testes da máscara do bloco 4 com valores FICTÍCIOS. Nenhuma credencial real.
-- Gerado por mktest.py a partir de: {bloco.split('/')[-1]} (cadeia de máscaras e detector residual copiados
-- byte a byte) e casos-teste.tsv (entradas e resultados esperados, congelados antes da execução).
-- SHA-256 da cadeia copiada: {hashlib.sha256(mask.encode()).hexdigest()}
-- SHA-256 do detector copiado: {hashlib.sha256(res.encode()).hexdigest()}
-- Somente leitura: um único SELECT sobre uma lista VALUES.
with casos(id, condicao, entrada, segredos, esperado, deve_permanecer) as (values
{vals}
),
mascarados as (
  select c.*, {mask.replace('coalesce(t.original', 'coalesce(c.entrada')} as mascarado
  from casos c
),
final as (
  select m.*,
         ({res}) as residual_acionado
  from mascarados m
),
avaliado as (
  select f.*,
         case when f.residual_acionado then '[omitido: possível segredo não mascarado com segurança]' else f.mascarado end as obtido
  from final f
),
classificado as (
  select a.*,
         case when a.obtido = a.entrada then 'INALTERADO'
              when a.obtido like '[omitido: %' then 'OMITIDO'
              else 'MASCARADO' end as classe_obtida,
         coalesce((select bool_and(position(s in a.obtido) = 0) from unnest(string_to_array(nullif(a.segredos,''), '||')) s), true) as segredo_ausente,
         coalesce((select bool_and(position(s in a.obtido) > 0) from unnest(string_to_array(nullif(a.deve_permanecer,''), '||')) s), true) as estrutura_preservada
  from avaliado a
)
select id, condicao, entrada, esperado, classe_obtida, obtido, mascarado as saida_da_mascara_antes_do_detector,
       residual_acionado, segredo_ausente, estrutura_preservada,
       (classe_obtida = esperado and segredo_ausente and estrutura_preservada) as aprovado
from classificado
order by array_position(array['P','N','C','V','U','K','R','D','W','Q','F','E'], left(id,1)), id;
"""
open(saida,'w').write(sql)
# conferência: a cadeia e o detector aparecem byte a byte no bloco e no teste
t=open(saida).read()
assert mask.replace('coalesce(t.original', 'coalesce(c.entrada') in t and res in t
print("cadeia_sha256", hashlib.sha256(mask.encode()).hexdigest()); print("detector_sha256", hashlib.sha256(res.encode()).hexdigest()); print("casos", len(rows))

# Complemento da revisão 8, congelado ANTES da implementação: os 30 casos da revisão independente
# (casos-novos.tsv, gerado por gen_revisao_independente.py, sem leitura do motor) com dois ajustes de modo
# (R03 e R27: o fallback ao modo texto é o comportamento conservador correto para $function$ dentro do corpo e
# para $$ com tag vazia; o modo passa a ser livre) + 5 casos de column_default com o nome da coluna ao lado.
# O campo "column_default@coluna" significa: objeto {"column_name": coluna, "column_default": entrada}.
import csv
rows=list(csv.reader(open('casos-novos.tsv',newline=''),delimiter='\t'))
H,R=rows[0],rows[1:]
for r in R:
    if r[0] in ('R03','R27'): r[7]=''
C=[]
def c(*r): C.append(list(r))
c('D01','column_default@api_token','column_default de coluna com nome forte',"'lowerd01tok'::text",'lowerd01tok','MASCARADO','::text','sql')
c('D02','column_default@status','column_default de enum em coluna neutra fica',"'pending'::text",'','INALTERADO',"'pending'::text",'sql')
c('D03','column_default@auth_hint','column_default de coluna com nome fraco',"'sunshinecol'::text",'sunshinecol','MASCARADO','::text','sql')
c('D04','column_default@cleaning_price_cents','column_default numérico fica','0','','INALTERADO','0','sql')
c('D05','column_default@status','column_default segmentado sem nome sensível',"'aB3dE5fG7h-J9kL1mN3pQ'::text",'aB3dE5fG7h||J9kL1mN3pQ','MASCARADO','::text','sql')
c('D06','column_default@session_token','column_default de coluna sensível com função fica',"gen_random_uuid()",'','INALTERADO','gen_random_uuid()','sql')
w=csv.writer(open('casos-teste-r8-complemento.tsv','w',newline=''),delimiter='\t',lineterminator='\n')
w.writerow(H)
for r in R+C: w.writerow(r)
print(len(R)+len(C))

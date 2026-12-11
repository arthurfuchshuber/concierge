# Segundo complemento da revisão 7 (comentários de linha), congelado antes de rodar os testes com o ajuste
# do detector de comentários (motivo: a regra "comentário com aspas ou palavra sensível" mandava ao modo texto
# 5 funções do repositório por causa de prosa como "passa" e "authorized"; foi restrita a aspas em número
# ímpar ou nome sensível com separador).
import csv
C=[]
def c(*r): C.append(list(r))
D='definicao'
c('X11',D,'comentário com aspa ímpar compensada por outro comentário (aspas totais pares)',"-- it's\nperform dblink_connect('password=fakecomp');\n-- isn't",'fakecomp','MASCARADO','perform dblink_connect(','texto')
c('X12',D,'comentário com aspas em número par (prosa citando literal)',"-- usa 'x' aqui\nv_token := gen_random_uuid();",'','INALTERADO',"-- usa 'x' aqui||v_token := gen_random_uuid();",'sql')
c('X13',D,'comentário com nome sensível e separador',"-- exemplo: api_key = FAKEx13\nselect 1;",'FAKEx13','MASCARADO','select 1;','texto')
c('X14',D,'comentário em prosa com palavra sensível, sem separador',"-- o token passa pela mesma regra (authorized)\nlease_token = p_token;",'','INALTERADO','lease_token = p_token;','sql')
w=csv.writer(open('casos-teste-r7-complemento2.tsv','w',newline=''),delimiter='\t',lineterminator='\n')
w.writerow(['id','campo','condicao','entrada','segredos','esperado','deve_permanecer','modo_esperado'])
for r in C: w.writerow(r)
print(len(C))

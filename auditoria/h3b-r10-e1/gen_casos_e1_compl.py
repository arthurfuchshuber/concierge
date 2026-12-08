# Casos COMPLEMENTARES da E1, escritos DEPOIS da primeira execução dos mutantes (não são cegos): cobrem os dois
# mutantes que sobreviveram aos 83 casos congelados e à regressão (M17 chr() de variável sem ||; M24 modo residual
# inválido). Os 83 casos congelados em c6f1512 não foram alterados. Mesmo formato de gen_casos_e1.py.
# Uso: python3 gen_casos_e1_compl.py > casos-e1-compl.jsonl
import json
C = []
def c(i, g, d, t, p=(), cand=None, modo='sql', integ=True):
    C.append(dict(id=i, grupo=g, descricao=d, texto=t, candidata=cand, modo_residual=modo, portoes=sorted(p), integridade_lexica=integ))
c('CM1','CM','chr() de variável no mesmo segmento de literal sensível, sem ||',"select 'secret' like chr(k)",['G6'])
c('CM2','CM','chr(<número>) constante, sem ||: não aciona',"select 'secret' like chr(65)")
c('CM3','CM','modo residual inválido com candidata presente',"select 1",['G8'],cand='select 1',modo='xyz')
c('CM4','CM','modo residual nulo com candidata presente',"select 1",['G8'],cand='select 1',modo=None)
c('CM5','CM','modo residual texto válido, candidata limpa: não aciona',"select 1",[],cand='select 1',modo='texto')
for x in C: print(json.dumps(x, ensure_ascii=False, sort_keys=True))

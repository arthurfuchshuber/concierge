# Casos COMPLEMENTARES DE AUDITORIA 1 da E1 (G7: correspondência e ordem de delimitadores), CONGELADOS antes de
# qualquer alteração da sombra. Origem: auditoria independente de 08/12/2026, contraexemplo `select ([)]` (profundidade
# numérica termina em zero sem acionar o G7). Os 83 casos de c6f1512 e os 5 CM não mudam.
# Mesmo formato de gen_casos_e1.py. Uso: python3 gen_casos_e1_aud1.py > casos-e1-aud1.jsonl
# Na sombra de 4deb317 (antes da correção), os casos A01–A11 NÃO acionam o G7 (lacuna reproduzida;
# saída em linha-de-base-aud1-4deb317.csv); A12 (desbalanceado) já aciona.
import json
C = []
def c(i, g, d, t, p=(), cand=None, modo='sql', integ=True):
    C.append(dict(id=i, grupo=g, descricao=d, texto=t, candidata=cand, modo_residual=modo, portoes=sorted(p), integridade_lexica=integ))
# --- A: cruzamento / tipo trocado com profundidade numérica final zero e nunca negativa (todos rejeitados pelo PG)
c('A01','A','contraexemplo da auditoria: ([)]',"select ([)]",['G7'])
c('A02','A','cruzamento inverso: [(])',"select [(])",['G7'])
c('A03','A','( fechado por ]',"select (]",['G7'])
c('A04','A','[ fechado por )',"select [)",['G7'])
c('A05','A','subscrito fechado por )',"select a[1)",['G7'])
c('A06','A','par interno trocado: ((])',"select ((])",['G7'])
c('A07','A','cruzamento no meio de uma lista',"select (a, [b)], c",['G7'])
c('A08','A','cruzamento em chamada com subscrito',"select f(x[1)] + 1",['G7'])
c('A09','A','quatro níveis com o último fechamento trocado',"select ((((a)))]",['G7'])
c('A10','A','cruzamento com espaços: ( [ ( ] ) )',"select ([ ( ] ) )",['G7'])
c('A11','A','cruzamento só na leitura on (na off fica dentro de literal; G1 e G2 também)',"select 'a\\', ([)], 'b'",['G1','G2','G7'])
c('A12','A','desbalanceado já coberto antes (regressão): ())(',"select ())(",['G7'])
# --- V: aninhamento correto não aciona
c('V01','V','([a]) correto',"select ([a])")
c('V02','V','a[(1)] correto',"select a[(1)]")
c('V03','V','fatia e subscrito duplo',"select a[1:2], b[1][2], f((a), array[b])")
c('V04','V','delimitadores cruzados só em literal, identificador, comentário e dólar',"select '([)]' || \"(]\" -- ([)]\n /* [) */ $$([)]$$")
c('V05','V','64 níveis alternando ( e [ corretamente (no limite)',"select " + "([" * 32 + "x" + "])" * 32)
c('V06','V','vários grupos irmãos corretos',"select (a)[1], [b](c), ((d)[2])")
for x in C: print(json.dumps(x, ensure_ascii=False, sort_keys=True))

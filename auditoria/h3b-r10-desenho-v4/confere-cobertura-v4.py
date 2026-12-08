# Confere (1) cobertura: as chaves do oráculo são exatamente as 747 da regressão (resultado-execucao-on.csv da r9) mais os
# 188 da matriz da v3; (2) consistência com a v3: para os 188, expectativa vigente, classe e segredos iguais aos de
# matriz-consolidada-r10-v3.tsv; (3) para os 747, expectativa vigente igual à que a r9 avaliou (coluna esperado).
# Uso: python3 confere-cobertura-v4.py [pasta auditoria/]
import csv, sys
B = sys.argv[1] if len(sys.argv) > 1 else '..'
O = {o['chave']: o for o in csv.DictReader(open('oraculo-r10-v4.tsv', newline=''), delimiter='\t')}
R9 = {x['id'] + '#' + x['grupo']: x for x in csv.DictReader(open(f'{B}/h3b-coleta/resultado-execucao-on.csv'))}
M3 = {x['id']: x for x in csv.DictReader(open(f'{B}/h3b-r10-desenho-v3/matriz-consolidada-r10-v3.tsv', newline=''), delimiter='\t')}
ok = set(O) == set(R9) | set(M3) and len(R9) == 747 and len(M3) == 188 and not (set(R9) & set(M3))
print('cobertura 935 = 747 + 188:', ok, len(O))
d3 = [k for k, m in M3.items() if (O[k]['esperado_vigente'], O[k]['classe_semantica_vigente'], O[k]['segredos_congelados'], O[k]['esperado_congelado'])
      != (m['esperado_vigente'], m['classe_vigente'], m['segredos'], m['esperado_no_arquivo_congelado'])]
print('188 iguais à matriz da v3 (expectativa, classe, segredos, esperado congelado):', not d3, d3)
d9 = [k for k, x in R9.items() if O[k]['esperado_vigente'] != x['esperado'] or O[k]['entrada'] != x['entrada']]
print('747 com a mesma expectativa e entrada avaliadas pela r9:', not d9, d9[:5])
sys.exit(0 if ok and not d3 and not d9 else 1)

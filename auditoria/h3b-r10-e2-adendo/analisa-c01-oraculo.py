# Ferramenta de DESENHO: conflito C01#157-sql × variante A. Lê o oráculo v4 (só leitura) e lista os registros em que um
# segredo de deve_sumir e um trecho de deve_permanecer estão DENTRO DO MESMO literal SQL: neles, qualquer saída
# MASCARADO que cumpra o C2 tem de mascarar o literal em parte, e um literal mascarado em parte é literal divergente
# (D-E2-ALIN-01 + Q-ALIN-2 = A). Cruza com as anotações ALIN medidas (resultado-pares-alin.tsv / mede-pares-alin.py).
# Uso: AUD=<auditoria/ de 2e59ed3> python3 -I -B analisa-c01-oraculo.py [saida.tsv]
import csv, os, re, sys
AQUI = os.path.dirname(os.path.abspath(__file__))
O = os.path.join(os.environ['AUD'], 'h3b-r10-desenho-v4', 'oraculo-r10-v4.tsv'); csv.field_size_limit(10 ** 9)
R = list(csv.DictReader(open(O, encoding='utf-8'), delimiter='\t'))
assert len(R) == 935, len(R)
def literais(s): return [m.group(0) for m in re.finditer(r"'(?:[^']|'')*'", s)]
# entradas com anotação ALIN na regressão (as únicas em que a E3 usa o ALIN para a validade da candidata R9)
COM_ALIN = set(open(os.path.join(os.getcwd(), 'resultado-pares-alin-ids-regressao.txt'), encoding='utf-8').read().split())  # gerado por mede-pares-alin.py na mesma execução (pasta de saída)
out = [('chave', 'esperado_vigente', 'aplica_deve_permanecer', 'tem_anotacao_ALIN', 'literal_compartilhado')]
for r in R:
    s = [x for x in r['deve_sumir_vigente'].split('||') if x]; p = [x for x in r['deve_permanecer_vigente'].split('||') if x]
    co = [L for L in literais(r['entrada']) if any(a in L for a in s) and any(b in L for b in p)]
    if co: out.append((r['chave'], r['esperado_vigente'], r['aplica_deve_permanecer'], 'sim' if r['chave'] in COM_ALIN else 'não', co[0]))
txt = ''.join('\t'.join(x) + '\n' for x in out)
if len(sys.argv) > 1: open(sys.argv[1], 'w', encoding='utf-8').write(txt)
print(txt)
assert [x[0] for x in out[1:] if x[3] == 'sim'] == ['C01#157-sql'], 'conflito ativo diferente do declarado'

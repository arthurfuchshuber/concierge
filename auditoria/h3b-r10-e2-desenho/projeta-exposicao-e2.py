# Projeção (só leitura) de onde, no material REAL, um identificador encontra um literal em comparação ou atribuição
# direta (ident OP literal, ou literal OP ident; OP em = := <> != =>), cruzada com a classe proposta no inventário.
# Mede a exposição a falso positivo que a classificação de nomes da E2 levaria para a regra R2 (E3).
# Uso (na pasta auditoria/h3b-r10-e2-desenho): PSQL=... python3 projeta-exposicao-e2.py  -> projecao-exposicao-e2.tsv
import collections, csv, sys
sys.path.insert(0, '../h3b-r10-e1')
from sombra_comum import roda, linhas
SB = open('../h3b-r10-e1/sombra-e1.sql', encoding='utf-8').read()
REG = open('../h3b-r10-e1/testa-regressao-e1.sql', encoding='utf-8').read()
i = REG.index(SB) + len(SB)
fim = """
select s.id, s.tok as nome, s.r1 as op, 'direita' as lado
from sb_sig3 s
where s.modo = 'on' and s.id not like 'caso:%' and s.tipo in ('identificador', 'ident_aspas')
  and s.r1 in ('=', ':=', '<>', '!=', '=>') and s.r2t = 'literal'
union all
select s.id, s.tok, s.l1, 'esquerda'
from sb_sig3 s
where s.modo = 'on' and s.id not like 'caso:%' and s.tipo in ('identificador', 'ident_aspas')
  and s.l1 in ('=', '<>', '!=') and s.l2t = 'literal'
order by 2, 1, 4;
"""
R = linhas(roda(REG[:i] + fim, 'on')[0])
cls = {r['identificador'].lower(): r['classe_proposta']
       for r in csv.DictReader(open('inventario-identificadores-reais.tsv', encoding='utf-8'), delimiter='\t')}
cont = collections.Counter(); out = ['id\tnome\top\tlado_do_literal\tclasse_proposta']
for r in R:
    c = cls.get(r['nome'].lower(), '?'); cont[c] += 1
    out.append('\t'.join([r['id'], r['nome'], r['op'], r['lado'], c]))
open('projecao-exposicao-e2.tsv', 'w', encoding='utf-8').write('\n'.join(out) + '\n')
print('pares identificador×literal em material real:', len(R), dict(cont))

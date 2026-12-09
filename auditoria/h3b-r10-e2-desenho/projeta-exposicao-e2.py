# Projeção (só leitura) de onde, no material REAL, um identificador encontra um literal em formas LEXICAIS ADJACENTES,
# cruzada com a classe proposta no inventário. Formas examinadas (coluna `forma`):
#   direta      ident OP literal          OP em = := <> != =>
#   invertida   literal OP ident          OP em = <> !=
#   cast        ident :: tipo OP literal  OP em = <> !=
#   in_like     ident IN ( literal | ident [I]LIKE literal
# NÃO examinadas (ver DESENHO-E2.md §7): parênteses/funções entre ident e literal, NOT IN, ANY/ARRAY, tuplas e
# INSERT ... VALUES, DECLARE com tipo, CASE, jsonb_build_object, operadores JSON, SQL dinâmico em literais, corpos
# dólar opacos (0 no material real), e qualquer material fora das 1.949 entradas.
# Mede a exposição a falso positivo que a classificação de nomes da E2 levaria para a regra R2 (E3).
# Uso (na pasta auditoria/h3b-r10-e2-desenho): PSQL=... python3 projeta-exposicao-e2.py  -> projecao-exposicao-e2.tsv
import collections, csv, sys
sys.path.insert(0, '../h3b-r10-e1')
from sombra_comum import roda, linhas
SB = open('../h3b-r10-e1/sombra-e1.sql', encoding='utf-8').read()
REG = open('../h3b-r10-e1/testa-regressao-e1.sql', encoding='utf-8').read()
i = REG.index(SB) + len(SB)
fim = """
select s.id, s.tok as nome, s.r1 as op, 'direta' as forma
from sb_sig3 s
where s.modo = 'on' and s.id not like 'caso:%' and s.tipo in ('identificador', 'ident_aspas')
  and s.r1 in ('=', ':=', '<>', '!=', '=>') and s.r2t = 'literal'
union all
select s.id, s.tok, s.l1, 'invertida'
from sb_sig3 s
where s.modo = 'on' and s.id not like 'caso:%' and s.tipo in ('identificador', 'ident_aspas')
  and s.l1 in ('=', '<>', '!=') and s.l2t = 'literal'
union all
select s.id, s.tok, s.r3, 'cast'
from sb_sig3 s
where s.modo = 'on' and s.id not like 'caso:%' and s.tipo in ('identificador', 'ident_aspas')
  and s.r1 = '::' and s.r3 in ('=', '<>', '!=') and s.r4 is not null
  and exists (select 1 from sb_sig3 x where x.id = s.id and x.modo = s.modo and x.k = s.k + 4 and x.tipo = 'literal')
union all
select s.id, s.tok, lower(s.r1), 'in_like'
from sb_sig3 s
where s.modo = 'on' and s.id not like 'caso:%' and s.tipo in ('identificador', 'ident_aspas')
  and ((lower(s.r1) = 'in' and s.r2 = '(' and s.r3t = 'literal') or (lower(s.r1) in ('like', 'ilike') and s.r2t = 'literal'))
order by 2, 1, 4;
"""
R = linhas(roda(REG[:i] + fim, 'on')[0])
cls = {r['identificador'].lower(): r['classe_proposta']
       for r in csv.DictReader(open('inventario-identificadores-reais.tsv', encoding='utf-8'), delimiter='\t')}
cont = collections.Counter(); porforma = collections.Counter(); out = ['id\tnome\top\tforma\tclasse_proposta']
for r in R:
    c = cls.get(r['nome'].lower(), '?'); cont[c] += 1; porforma[r['forma']] += 1
    out.append('\t'.join([r['id'], r['nome'], r['op'], r['forma'], c]))
open('projecao-exposicao-e2.tsv', 'w', encoding='utf-8').write('\n'.join(out) + '\n')
print('pares identificador×literal (formas adjacentes examinadas) em material real:', len(R), dict(cont), dict(porforma))

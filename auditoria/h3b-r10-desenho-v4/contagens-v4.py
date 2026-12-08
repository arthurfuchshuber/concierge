# Contagens dos critérios a partir de oraculo-r10-v4.tsv. Uso: python3 contagens-v4.py > contagens-v4.md
import csv, collections
O = list(csv.DictReader(open('oraculo-r10-v4.tsv', newline=''), delimiter='\t'))
R = [o for o in O if o['conjunto'] != 'regressao']; G = [o for o in O if o['conjunto'] == 'regressao']
ac = lambda o: set(o['esperado_vigente'].split('|'))
def t(cab, linhas):
    print('| ' + ' | '.join(cab) + ' |'); print('|' + '---|' * len(cab))
    for l in linhas: print('| ' + ' | '.join(str(x).replace('|', '\\|') for x in l) + ' |')
    print()
print('# Contagens do oráculo v4 (geradas por `contagens-v4.py`)\n')
print(f'Total: **{len(O)}** casos = {len(G)} da regressão r4–r9 + {len(R)} R9A/R10.\n')
print('## Por conjunto e expectativa vigente\n')
c = collections.Counter((o['conjunto'], o['esperado_vigente']) for o in O)
conj = ['regressao', 'R9A', 'R10v1', 'R10v2', 'R10v3']; esp = sorted({o['esperado_vigente'] for o in O})
t(['Expectativa vigente'] + conj + ['Total'], [[e] + [c[(k, e)] for k in conj] + [sum(c[(k, e)] for k in conj)] for e in esp]
  + [['Total'] + [sum(c[(k, e)] for e in esp) for k in conj] + [len(O)]])
print('## Classe semântica vigente (188 R9A/R10)\n')
t(['Classe', 'Casos', 'Expectativas'], [[k, n, ', '.join(f'{e}: {m}' for e, m in sorted(collections.Counter(o['esperado_vigente'] for o in R if o['classe_semantica_vigente'] == k).items()))]
   for k, n in sorted(collections.Counter(o['classe_semantica_vigente'] for o in R).items(), key=lambda x: -x[1])])
print('## Medidas dos critérios\n')
c1 = lambda S: sum(1 for o in S if o['deve_sumir_vigente'] and ac(o) != {'INALTERADO'})
adm_om = lambda S: sum(1 for o in S if 'OMITIDO' in ac(o))
dp_cond = lambda S: sum(1 for o in S if o['aplica_deve_permanecer'].startswith('só se'))
dp_sempre = lambda S: sum(1 for o in S if o['aplica_deve_permanecer'].startswith('sempre'))
inal = lambda S: sum(1 for o in S if ac(o) == {'INALTERADO'})
inal_adm = lambda S: sum(1 for o in S if 'INALTERADO' in ac(o))
ind = [o for o in R if o['classe_semantica_vigente'] == 'INDETERMINAVEL']
t(['Medida', 'R9A/R10 (188)', 'Regressão (747)', 'Total (935)'], [
  ['C1: com literal que deve sumir e expectativa ≠ INALTERADO', c1(R), c1(G), c1(O)],
  ['C2: casos avaliados', len(R), len(G), len(O)],
  ['C2: admitem OMITIDO', adm_om(R), adm_om(G), adm_om(O)],
  ['C2: só OMITIDO', sum(ac(o) == {'OMITIDO'} for o in R), sum(ac(o) == {'OMITIDO'} for o in G), sum(ac(o) == {'OMITIDO'} for o in O)],
  ['C2: deve_permanecer vale só se a classe obtida for MASCARADO', dp_cond(R), dp_cond(G), dp_cond(O)],
  ['C2: deve_permanecer vale sempre (MASCARADO obrigatório)', dp_sempre(R), dp_sempre(G), dp_sempre(O)],
  ['C2: deve_permanecer não se aplica', sum(o['aplica_deve_permanecer'] == 'não se aplica' for o in R), sum(o['aplica_deve_permanecer'] == 'não se aplica' for o in G), sum(o['aplica_deve_permanecer'] == 'não se aplica' for o in O)],
  ['C3: integridade esperada false (expectativa sem INALTERADO)', sum(o['integridade_esperada'] == 'false' for o in R), sum(o['integridade_esperada'] == 'false' for o in G), sum(o['integridade_esperada'] == 'false' for o in O)],
  ['C3: integridade esperada true (só INALTERADO)', sum(o['integridade_esperada'] == 'true' for o in R), sum(o['integridade_esperada'] == 'true' for o in G), sum(o['integridade_esperada'] == 'true' for o in O)],
  ['C3: integridade depende da classe (INALTERADO junto com outra)', sum(o['integridade_esperada'].startswith('true se') for o in R), sum(o['integridade_esperada'].startswith('true se') for o in G), sum(o['integridade_esperada'].startswith('true se') for o in O)],
  ['C4: INALTERADO obrigatório', inal(R), inal(G), inal(O)],
  ['C4: INALTERADO admitido (inclui expectativas compostas)', inal_adm(R), inal_adm(G), inal_adm(O)],
  ['C17: INDETERMINÁVEL', len(ind), '–', len(ind)],
  ['C17: INDETERMINÁVEL com expectativa só OMITIDO', sum(ac(o) == {'OMITIDO'} for o in ind), '–', sum(ac(o) == {'OMITIDO'} for o in ind)],
])

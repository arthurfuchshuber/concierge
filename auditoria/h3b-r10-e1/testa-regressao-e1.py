# Sombra E1 sobre as entradas históricas congeladas (nada é alterado nelas):
#   * os 935 casos do oráculo v4/v5 cujo campo é SQL (definicao, qual, with_check, indexdef, column_default),
#     com a saída publicada da r9 como candidata do G8 e o modo da r9 como modo_residual;
#   * 529 expressões armazenadas e 217 funções armazenadas reproduzidas na R9A (banco tpol);
#   * 440 textos do corpus do repositório (r9).
# Gera regressao-e1-{on,off}.csv e resumo-regressao-e1.json. Uso: PSQL=... python3 testa-regressao-e1.py <AUD>
import csv, json, sys, collections
from sombra_comum import consulta, roda, linhas
csv.field_size_limit(10**9)
AUD = sys.argv[1]
SQLF = {'definicao', 'qual', 'with_check', 'indexdef', 'column_default'}
def rt(p): return list(csv.DictReader(open(p, newline='', encoding='utf-8'), delimiter='\t'))
def rc(p): return list(csv.DictReader(open(p, newline='', encoding='utf-8')))
E = []; ORIG = {}
# 935 casos
O = rt(f'{AUD}/h3b-r10-desenho-v4/oraculo-r10-v4.tsv')
pub = {}
for x in rc(f'{AUD}/h3b-coleta/resultado-execucao-on.csv'): pub[x['id'] + '#' + x['grupo']] = x
for p in [f'{AUD}/h3b-coleta-r9a/adversariais-r9-on.csv', f'{AUD}/h3b-r10-desenho/linha-de-base-r9-casos-r10-on.csv',
          f'{AUD}/h3b-r10-desenho-v2/linha-de-base-r9-casos-r10-v2-on.csv', f'{AUD}/h3b-r10-desenho-v3/linha-de-base-r9-casos-r10-v3-on.csv']:
    for x in rc(p): pub[x['id']] = x
fora = collections.Counter()
for o in O:
    if o['campo'] not in SQLF: fora[o['campo']] += 1; continue
    x = pub[o['chave']]
    E.append(('caso:' + o['chave'], o['entrada'], x['obtido'], x['modo_obtido'] if x['modo_obtido'] in ('sql', 'texto') else x['modo_obtido'])); ORIG['caso:' + o['chave']] = 'casos-' + o['conjunto']
# expressões armazenadas
for x in rc(f'{AUD}/h3b-coleta-r9a/armazenadas-r9-on.csv'):
    cand = x['original'] if x['resultado'] == 'INALTERADO' else x['texto_protegido']
    i = 'armazenada:' + x['i']; E.append((i, x['original'], cand, x['modo'])); ORIG[i] = 'armazenadas'
# funções armazenadas
F = rc(f'{AUD}/h3b-coleta-r9a/final-funcoes.csv'); FR = rc(f'{AUD}/h3b-coleta-r9a/funcoes-r9-on.csv')
assert len(F) == len(FR) == 217
for f, r in zip(F, FR):
    assert f['nome'] == r['nome'] and f['args'] == r['args']
    i = 'funcao:' + r['i']; E.append((i, f['definicao'], f['definicao'] if r['resultado'] == 'INALTERADO' else r['texto_protegido'], r['modo'])); ORIG[i] = 'funcoes'
# corpus
C = rt(f'{AUD}/h3b-coleta/corpus-repositorio.tsv'); CR = rc(f'{AUD}/h3b-coleta/inspecao-repositorio-saida-on.csv')
assert len(C) == len(CR) == 440
CRk = {(r['tipo'], r['nome'], r['arquivo']): r for r in CR}; assert len(CRk) == 440
for k, c in enumerate(C, 1):
    r = CRk[(c['tipo'], c['nome'], c['arquivo'])]
    i = f'corpus:{k}'; E.append((i, c['texto'], c['texto'] if r['resultado'] == 'INALTERADO' else r['texto_protegido'], r['modo'])); ORIG[i] = 'corpus-' + c['tipo']
sql = consulta(E, open('sombra-e1.sql', encoding='utf-8').read())
open('testa-regressao-e1.sql', 'w', encoding='utf-8').write(sql)
out = {}; tempo = {}
for m in ('on', 'off'):
    out[m], tempo[m] = roda(sql, m); open(f'regressao-e1-{m}.csv', 'w', encoding='utf-8').write(out[m])
R = linhas(out['on'])
assert len(R) == len(E)
res = {'entradas': len(E), 'campos_nao_sql_fora_do_escopo': dict(fora), 'sessao_on_igual_off': out['on'] == out['off'],
       'tempo_s': {m: round(t, 2) for m, t in tempo.items()}, 'por_origem': {}}
g = collections.defaultdict(lambda: {'entradas': 0, 'integridade_lexica_true': 0, 'integridade_lexica_null': 0, 'omitir': 0, 'portoes': collections.Counter(), 'tokens': 0})
falha_integ = []
for r in R:
    s = g[ORIG[r['id']]]; s['entradas'] += 1; s['tokens'] += int(r['tokens_on'] or 0)
    if r['integridade_lexica'] == 't': s['integridade_lexica_true'] += 1
    elif r['integridade_lexica'] == '': s['integridade_lexica_null'] += 1
    else: falha_integ.append(r['id'])
    if r['decisao'] == 'OMITIR': s['omitir'] += 1
    for p in filter(None, r['portoes'].split(',')): s['portoes'][p] += 1
for k in sorted(g): res['por_origem'][k] = {**{a: b for a, b in g[k].items() if a != 'portoes'}, 'portoes': dict(sorted(g[k]['portoes'].items()))}
res['integridade_lexica_false'] = falha_integ
res['omitidos'] = {r['id']: r['portoes'] for r in R if r['decisao'] == 'OMITIR' and not r['id'].startswith('caso:')}
json.dump(res, open('resumo-regressao-e1.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1, sort_keys=True)
print(json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True))
sys.exit(0 if not falha_integ and out['on'] == out['off'] else 1)

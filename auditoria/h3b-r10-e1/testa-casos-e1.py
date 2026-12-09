# Roda a sombra E1 nos 83 casos congelados (casos-e1.jsonl), com a sessão em standard_conforming_strings on e off.
# Gera resultado-casos-e1-{on,off}.csv e confere: portões obtidos = esperados; integridade léxica = esperada; on = off.
# Uso: PSQL="runuser -u postgres -- psql" python3 testa-casos-e1.py
import json, sys
from sombra_comum import consulta, roda, linhas
C = [json.loads(l) for l in open('casos-e1.jsonl', encoding='utf-8')]
# complementares (escritos depois dos mutantes, ver gen_casos_e1_compl.py): rodam na mesma consulta, contados à parte
CC = [json.loads(l) for l in open('casos-e1-compl.jsonl', encoding='utf-8')]
# complementares de auditoria 1 (G7 cruzamento; congelados em d34ed61 antes da correção), contados à parte
CA = [json.loads(l) for l in open('casos-e1-aud1.jsonl', encoding='utf-8')]
sql = consulta([(c['id'], c['texto'], c['candidata'], c['modo_residual']) for c in C + CC + CA], open('sombra-e1.sql', encoding='utf-8').read())
open('testa-casos-e1.sql', 'w', encoding='utf-8').write(sql)
out = {}
for m in ('on', 'off'):
    txt, dt = roda(sql, m); out[m] = txt
    open(f'resultado-casos-e1-{m}.csv', 'w', encoding='utf-8').write(txt)
R = {r['id']: r for r in linhas(out['on'])}
falhas = []
for c in C + CC + CA:
    r = R[c['id']]; obt = sorted(filter(None, r['portoes'].split(',')))
    integ = {'t': True, 'f': False, '': None}[r['integridade_lexica']]
    if obt != c['portoes'] or integ != c['integridade_lexica'] or (r['decisao'] == 'OMITIR') != bool(c['portoes']):
        falhas.append((c['id'], c['portoes'], obt, c['integridade_lexica'], integ, r['diagnosticos'][:300]))
fc = [f for f in falhas if f[0] in {c['id'] for c in C}]
print('casos', len(C), 'conferem', len(C) - len(fc), 'falhas', len(fc))
ic = {c['id'] for c in CC}; ia = {c['id'] for c in CA}
print('complementares', len(CC), 'conferem', len(CC) - sum(f[0] in ic for f in falhas), 'falhas', sum(f[0] in ic for f in falhas))
print('auditoria1', len(CA), 'conferem', len(CA) - sum(f[0] in ia for f in falhas), 'falhas', sum(f[0] in ia for f in falhas))
for f in falhas: print('  FALHA', f)
print('sessão on = off (byte a byte):', out['on'] == out['off'])
sys.exit(0 if not falhas and out['on'] == out['off'] else 1)

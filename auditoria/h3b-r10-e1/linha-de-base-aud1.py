# Linha de base dos casos de auditoria 1 na sombra ANTES da correção (4deb317). Uso: PSQL=... python3 linha-de-base-aud1.py
import json, sys
sys.path.insert(0, '.')
from sombra_comum import consulta, roda, linhas
C = [json.loads(l) for l in open('casos-e1-aud1.jsonl', encoding='utf-8')]
sql = consulta([(c['id'], c['texto'], c['candidata'], c['modo_residual']) for c in C], open('sombra-e1.sql', encoding='utf-8').read())
o = {m: roda(sql, m)[0] for m in ('on', 'off')}
open('linha-de-base-aud1-4deb317.csv', 'w', encoding='utf-8').write(o['on'])
R = {r['id']: r for r in linhas(o['on'])}
ok = 0
for c in C:
    r = R[c['id']]; obt = sorted(filter(None, r['portoes'].split(',')))
    m = obt == c['portoes']; ok += m
    print(c['id'], 'confere' if m else 'DIVERGE', 'esperado', c['portoes'], 'obtido', obt)
print('confere', ok, 'de', len(C), '| on = off:', o['on'] == o['off'])

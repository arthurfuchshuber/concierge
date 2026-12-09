# Teste diferencial do G7 (correspondência e ordem de delimitadores) contra uma pilha de referência em Python.
# Exaustivo: TODAS as sequências de 1 a 7 delimitadores sobre { ( [ ) ] } (21.844 textos "select <seq>").
# Referência: pilha clássica. Fechamento com pilha vazia ou pilha não vazia no fim = desbalanceado; fechamento cujo
# topo é do outro tipo = cruzado. Confere: G7 aciona  <=>  a sequência não é bem formada; e, quando a profundidade nunca
# fica negativa, o motivo delimitador_cruzado aparece  <=>  a referência acha cruzamento.
# Uso: PSQL=... python3 testa-delim-e1.py  -> resumo-delim-e1.json
import itertools, json
from sombra_comum import consulta, roda, linhas
PAR = {')': '(', ']': '['}
def ref(seq):
    pilha, cruz, neg = [], False, False
    for ch in seq:
        if ch in '([': pilha.append(ch)
        elif not pilha: neg = True
        else:
            if pilha.pop() != PAR[ch]: cruz = True
    return {'bem_formada': not (cruz or neg or pilha), 'cruzado': cruz, 'negativa': neg}
S = [''.join(p) for k in range(1, 8) for p in itertools.product('([)]', repeat=k)]
E = [(f'd{i:05d}', 'select ' + s, None, 'sql') for i, s in enumerate(S)]
fin = ("select r.id, r.portoes, coalesce((select string_agg(distinct d->>'motivo', ',') from jsonb_array_elements(r.diagnosticos) d"
       " where d->>'portao' = 'G7'), '') as motivos_g7 from sb_resultado r order by r.id")
sql = consulta(E, open('sombra-e1.sql', encoding='utf-8').read(), fin)
out = {m: roda(sql, m)[0] for m in ('on', 'off')}
R = {r['id']: r for r in linhas(out['on'])}
falha_g7, falha_motivo, cont = [], [], {'bem_formadas': 0, 'cruzadas': 0, 'so_desbalanceadas': 0}
for (i, t, _, _), s in zip(E, S):
    x = ref(s); r = R[i]; g7 = 'G7' in r['portoes'].split(',')
    cont['bem_formadas' if x['bem_formada'] else 'cruzadas' if x['cruzado'] else 'so_desbalanceadas'] += 1
    if g7 == x['bem_formada']: falha_g7.append(s)
    if not x['negativa'] and ('delimitador_cruzado' in r['motivos_g7'].split(',')) != x['cruzado']: falha_motivo.append(s)
res = {'sequencias': len(S), **cont, 'sessao_on_igual_off': out['on'] == out['off'],
       'g7_diverge_da_referencia': falha_g7, 'motivo_cruzado_diverge': falha_motivo}
json.dump(res, open('resumo-delim-e1.json', 'w'), ensure_ascii=False, indent=1, sort_keys=True)
print(json.dumps({k: (len(v) if isinstance(v, list) else v) for k, v in res.items()}, ensure_ascii=False))

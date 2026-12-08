# Fuzz determinístico (semente fixa) do analisador léxico: 4.000 textos montados com os pedaços que mais estressam
# o lexer (aspas, barras, $tags$, comentários, prefixos E/U&/B/X/N, Unicode, controles). Confere em cada texto:
# reconstrução exata nas leituras on e off; decisão idêntica com a sessão em on e em off; G1 acionado se e só se as
# sequências de tokens on e off diferem (conferido à parte com uma segunda consulta que devolve os tokens).
# Uso: PSQL=... python3 testa-fuzz-e1.py
import random, sys, json, hashlib
from sombra_comum import consulta, roda, linhas
random.seed(20261208)
P = ["'", "''", '"', '""', '\\', "\\'", '$', '$$', '$a$', '$A$', '$function$', '$1', '/*', '*/', '--', '\n', '\r', '\t', ' ',
     'E', "E'", "U&'", 'U&"', "B'", "X'", "N'", 'e', 'u&', 'select', 'abc', 'key', 'token', 'v_x', '||', '(', ')', '[', ']',
     '::', ';', ',', '0', '1.5', '\\x41', '\\u00e9', '\\000', 'UESCAPE', 'chr', 'é', '☕', '😀', ' ', '​', '\x01', '\x7f', '%', '#']
T = []
for i in range(4000):
    T.append(('fz%04d' % i, ''.join(random.choice(P) for _ in range(random.randint(0, 40))), None, 'sql'))
sb = open('sombra-e1.sql', encoding='utf-8').read()
fin = ("select r.id, r.decisao, r.portoes, r.integridade_lexica, r.tokens_on, r.tokens_off, "
       "(select array_agg(t.tok order by t.n) from sb_tok t where t.id = r.id and t.modo = 'on') is not distinct from "
       "(select array_agg(t.tok order by t.n) from sb_tok t where t.id = r.id and t.modo = 'off') as tokens_iguais "
       "from sb_resultado r order by r.id")
sql = consulta(T, sb, fin)
out = {m: roda(sql, m)[0] for m in ('on', 'off')}
R = linhas(out['on'])
perda = [r['id'] for r in R if r['integridade_lexica'] != 't']
g1 = [r['id'] for r in R if (r['tokens_iguais'] == 'f') != ('G1' in r['portoes'].split(','))]
res = {'textos': len(T), 'semente': 20261208, 'sha256_textos': hashlib.sha256(json.dumps(T, ensure_ascii=False).encode()).hexdigest(),
       'reconstrucao_exata': len(T) - len(perda), 'com_perda': perda, 'sessao_on_igual_off': out['on'] == out['off'],
       'g1_coerente_com_tokens': len(T) - len(g1), 'g1_incoerente': g1,
       'omitir': sum(r['decisao'] == 'OMITIR' for r in R), 'tokens_on_total': sum(int(r['tokens_on'] or 0) for r in R)}
json.dump(res, open('resumo-fuzz-e1.json', 'w'), ensure_ascii=False, indent=1, sort_keys=True)
print(json.dumps(res, ensure_ascii=False))
sys.exit(0 if not perda and not g1 and out['on'] == out['off'] else 1)

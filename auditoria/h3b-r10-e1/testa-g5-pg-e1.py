# G5 contra o próprio PostgreSQL: para cada literal com escape, o PostgreSQL local avalia `select <literal>` (só
# leitura, um comando por literal). Exigência de falha fechada: todo literal que o PostgreSQL REJEITA tem de acionar
# G5 (ou G2). Literais aceitos podem acionar G5 por cautela (bytes crus >= 0x80, zero, U& com escape): são contados
# e listados como conservadores. Uso: PSQL=... python3 testa-g5-pg-e1.py
import itertools, json, os, shlex, subprocess, sys
from sombra_comum import consulta, roda, linhas
esc = ['\\0', '\\00', '\\000', '\\1', '\\101', '\\177', '\\200', '\\377', '\\400', '\\777', '\\x', '\\x0', '\\x00', '\\x41', '\\x7f',
       '\\x80', '\\xC3', '\\xC3\\xA9', '\\xFF', '\\xg', '\\u', '\\u1', '\\u12', '\\u123', '\\u0000', '\\u0041', '\\u00e9', '\\uD800',
       '\\uDBFF\\uDC00', '\\uDFFF', '\\uFFFF', '\\U', '\\U0001F600', '\\U0000D800', '\\U00110000', '\\U0011FFFF', '\\U00000000',
       '\\U0001F60', '\\n', '\\t', '\\b', '\\f', '\\r', '\\\\', "\\'", '\\q', '\\8', '\\9']
L = []
for k, e in enumerate(esc):
    L.append((f'E{k:02d}', f"E'a{e}b'", 'on'))
    L.append((f'C{k:02d}', f"'a{e}b'", 'off'))           # literal comum: escapes só valem com standard_conforming_strings off
uni = ['\\0041', '\\+000041', '\\00e9', '\\D800', '\\+110000', '\\', '\\\\', '\\12', '\\+0041', '\\DBFF\\DC00']
for k, e in enumerate(uni): L.append((f'U{k:02d}', f"U&'a{e}b'", 'on'))
L.append(('UE1', "U&'a!0041b' UESCAPE '!'", 'on'))
psql = shlex.split(os.environ.get('PSQL', 'psql'))
aceita = {}
for i, lit, scs in L:
    env = dict(os.environ, PGOPTIONS=f'-c default_transaction_read_only=on -c standard_conforming_strings={scs}')
    r = subprocess.run(psql + ['-X', '-q', '-At', '-d', 't3', '-c', f'select {lit}'], capture_output=True, text=True, env=env)
    aceita[i] = r.returncode == 0
# sombra (a leitura relevante para o literal comum com escape é a off; G5 é avaliado nas duas leituras)
R = {r['id']: r for r in linhas(roda(consulta([(i, f'select {lit}', None, 'sql') for i, lit, _ in L], open('sombra-e1.sql').read()), 'on')[0])}
falha, conservador, linhas_ = [], [], []
for i, lit, scs in L:
    p = set(filter(None, R[i]['portoes'].split(','))); g = bool(p & {'G5', 'G2'})
    if not aceita[i] and not g: falha.append(i)
    if aceita[i] and 'G5' in p: conservador.append(i)
    linhas_.append([i, lit, scs, 'aceita' if aceita[i] else 'rejeita', ','.join(sorted(p))])
open('g5-pg-e1.tsv', 'w', encoding='utf-8').write('id\tliteral\tscs_no_postgres\tpostgres\tportoes_sombra\n' + ''.join('\t'.join(x) + '\n' for x in linhas_))
res = {'literais': len(L), 'rejeitados_pelo_postgres': sum(not v for v in aceita.values()),
       'rejeitados_sem_G5_ou_G2': falha, 'aceitos_com_G5_conservador': conservador}
json.dump(res, open('resumo-g5-pg-e1.json', 'w'), ensure_ascii=False, indent=1, sort_keys=True)
print(json.dumps(res, ensure_ascii=False))
sys.exit(0 if not falha else 1)

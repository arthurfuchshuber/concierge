# Análise individual dos 12 literais que o PostgreSQL ACEITA e o G5 omite (revisão de auditoria 1).
# Para cada um: valor decodificado pelo próprio PostgreSQL (texto e octetos UTF-8 em hex), codificação do banco,
# motivo do G5 na sombra (leitura on/off) e em quais das entradas do material histórico (1.949
# da regressão) aciona o G5. Não altera o G5. Uso: PSQL=... python3 analisa-g5-fp-e1.py  -> analise-g5-fp-e1.json
import csv, json, os, re, shlex, subprocess
from sombra_comum import consulta, roda, linhas
L = [r for r in csv.DictReader(open('g5-pg-e1.tsv', encoding='utf-8'), delimiter='\t')
     if r['postgres'] == 'aceita' and 'G5' in r['portoes_sombra'].split(',')]
psql = shlex.split(os.environ.get('PSQL', 'psql'))
def pg(sql, scs):
    env = dict(os.environ, PGOPTIONS=f'-c default_transaction_read_only=on -c standard_conforming_strings={scs}')
    r = subprocess.run(psql + ['-X', '-q', '-At', '-d', 't3', '-c', sql], capture_output=True, text=True, env=env)
    return r.stdout.strip() if r.returncode == 0 else 'ERRO: ' + r.stderr.strip()[:120]
cod = pg('show server_encoding', 'on')
R = {r['id']: r for r in linhas(roda(consulta([(x['id'], 'select ' + x['literal'], None, 'sql') for x in L],
                                              open('sombra-e1.sql', encoding='utf-8').read()), 'on')[0])}
# material histórico: portão G5 nas 1.949 entradas da regressão (regressao-e1-on.csv, saída da própria sombra)
csv.field_size_limit(10**9)
hist = {r['id']: sorted({d['motivo'] for d in json.loads(r['diagnosticos']) if d['portao'] == 'G5'})
        for r in csv.DictReader(open('regressao-e1-on.csv', encoding='utf-8')) if 'G5' in r['portoes'].split(',')}
out = []
for x in L:
    v = pg(f"select {x['literal']}", x['scs_no_postgres'])
    h = pg(f"select encode(convert_to({x['literal']}, 'UTF8'), 'hex')", x['scs_no_postgres'])
    d = [{'leitura': y['leitura'], 'motivo': y['motivo']} for y in json.loads(R[x['id']]['diagnosticos']) if y['portao'] == 'G5']
    out.append({'id': x['id'], 'literal': x['literal'], 'scs': x['scs_no_postgres'], 'valor_postgres': v, 'octetos_utf8_hex': h,
                'motivos_g5': sorted({f"{y['leitura']}:{y['motivo']}" for y in d})})
res = {'codificacao_do_banco_local': cod, 'casos': out, 'g5_na_regressao_1949': hist}
json.dump(res, open('analise-g5-fp-e1.json', 'w'), ensure_ascii=False, indent=1)
for o in out: print(o['id'], o['literal'], '->', repr(o['valor_postgres']), o['octetos_utf8_hex'], o['motivos_g5'])
print(cod, hist)

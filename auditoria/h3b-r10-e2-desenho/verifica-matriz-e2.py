# Confere a matriz PROPOSTA da E2 contra fontes independentes (só leitura; nenhum código da E2 existe):
#  1. DEC: valor esperado = valor que o PostgreSQL local (UTF8) devolve para o literal na scs indicada; REJEITADO =
#     o PostgreSQL recusa; NAO_DECODIFICAR = o PostgreSQL aceita e a sombra E1 aprovada aciona G5 (proteção mantida);
#     NAO_TEXTO = pg_typeof é bit.
#  2. DOBRA: valor esperado = resultado do PostgreSQL para a expressão; NAO_DOBRAVEL tem variável, format, NULL ou falha.
#  3. NOME: nenhum nome contradiz a classe congelada em nomes-r10-v3.tsv.
#  4. DIN/ALIN de origem "regressão": entrada e saída da R9 iguais às publicadas (resultado-execucao-on.csv).
#  5. Ids únicos; os 4 falsos negativos e os 5 conflitos do G6 da revisão E1 estão presentes.
# Uso (na pasta auditoria/h3b-r10-e2-desenho): PSQL=... python3 verifica-matriz-e2.py <AUD = auditoria/ de 2e59ed3>
import csv, json, os, shlex, subprocess, sys
sys.path.insert(0, '../h3b-r10-e1')
from sombra_comum import consulta, roda, linhas
AUD = sys.argv[1]
psql = shlex.split(os.environ.get('PSQL', 'psql'))
M = list(csv.DictReader(open('matriz-e2-proposta.tsv', encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
def pg(sql, scs='on'):
    env = dict(os.environ, PGOPTIONS=f'-c default_transaction_read_only=on -c standard_conforming_strings={scs}')
    r = subprocess.run(psql + ['-X', '-q', '-At', '-d', 't3', '-c', sql], capture_output=True, text=True, env=env)
    return (r.returncode == 0, r.stdout[:-1] if r.stdout.endswith('\n') else r.stdout)
ok, falhas = 0, []
def chk(nome, cond):
    global ok
    if cond: ok += 1
    else: falhas.append(nome)
chk('ids únicos', len({m['id'] for m in M}) == len(M))
chk('codificação UTF8', pg('show server_encoding')[1] == 'UTF8')
sb = open('../h3b-r10-e1/sombra-e1.sql', encoding='utf-8').read()
for m in M:
    if m['componente'] != 'DEC': continue
    scs = m['contexto'].split('=')[1]; e = m['esperado']
    if e == 'REJEITADO': chk(m['id'], not pg(f"select {m['entrada']}", scs)[0])
    elif e == 'NAO_TEXTO': chk(m['id'], pg(f"select pg_typeof({m['entrada']})", scs)[1] == 'bit')
    elif e == 'NAO_DECODIFICAR':
        r = linhas(roda(consulta([('x', 'select ' + m['entrada'], None, 'sql')], sb), scs)[0])[0]
        chk(m['id'], pg(f"select {m['entrada']}", scs)[0] and 'G5' in r['portoes'].split(','))
    else:
        a, v = pg(f"select to_json({m['entrada']}::text)", scs)
        chk(m['id'], a and json.loads(v) == json.loads(e))
for m in M:
    if m['componente'] != 'DOBRA': continue
    if m['esperado'] == 'NAO_DOBRAVEL':
        e = m['entrada']; a, v = pg(f'select {e}')
        chk(m['id'], (' v ' in f' {e} '.replace('(', ' ').replace(')', ' ')) or 'format(' in e or 'NULL' in e or not a or v == '')
    else:
        a, v = pg(f"select to_json(({m['entrada']})::text)")
        chk(m['id'], a and json.loads(v) == json.loads(m['esperado']))
V3 = {r['nome']: r['classe_esperada'] for r in csv.DictReader(open(f'{AUD}/h3b-r10-desenho-v3/nomes-r10-v3.tsv', encoding='utf-8'), delimiter='\t')}
conf = [m['id'] for m in M if m['componente'] == 'NOME' and m['entrada'] in V3 and V3[m['entrada']] != m['esperado']]
chk('NOME sem contradição com nomes-r10-v3 ' + str(conf), not conf)
pub = {}
for x in csv.DictReader(open(f'{AUD}/h3b-coleta/resultado-execucao-on.csv', encoding='utf-8')): pub[x['entrada']] = x['obtido']
for m in M:
    if m['componente'] == 'DIN' and m['origem'].startswith('regressão'):
        chk(m['id'] + ' entrada publicada (inteira ou instrução dela)', m['entrada'] in pub or any(m['entrada'] in k for k in pub))
    if m['componente'] == 'ALIN' and m['natureza'] == 'positivo':
        chk(m['id'] + ' candidata = saída R9 publicada', pub.get(m['entrada']) == m['contexto'][len('candidata='):])
A5 = m = [x for x in M if x['componente'] == 'ALIN' and 'colapso' in x['esperado']][0]
chk('A05 candidata = saída R9 publicada (parte)', any(A5['contexto'][len('candidata='):] in v for v in pub.values()))
fn = {'FN C03', 'FN C24', 'FN C06', 'FN C11'}; cf = {'C07', 'C17', 'T18', 'F05', 'R30'}
chk('4 FN presentes', fn <= {m['justificativa'][:6] for m in M if m['componente'] == 'DIN'})
chk('5 conflitos G6 presentes', all(any(('conflito G6 ' + k) in m['justificativa'] for m in M) for k in cf))
print('verificações', ok, 'de', ok + len(falhas)); [print('FALHA', f) for f in falhas]
sys.exit(1 if falhas else 0)

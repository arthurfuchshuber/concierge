# P6 corrigido: testes NEGATIVOS (e de variação válida) do comparador novo. Os 29 testes, o resultado esperado e o
# motivo esperado estão CONGELADOS em testes-negativos-p6.tsv (commit anterior ao código). Cada teste copia as saídas
# reais da execução para uma pasta temporária, faz a alteração e roda: (1) compara-linha-de-base-p6.py e confere
# resultado E motivo (o nome do artefato que tem de aparecer na lista de falhas); (2) o comparador ANTIGO da revisão 3
# (../h3b-r10-e2-revisao3/compara-linha-de-base.py, intacto), só para registrar o contraexemplo (C1, C2 etc.).
# Uso: python3 -I -B testes-negativos-p6.py <OUT> <AUD>
import sys, os, shutil, subprocess, tempfile, csv, io, json, copy, datetime
csv.field_size_limit(10 ** 9)
O, A = sys.argv[1], sys.argv[2]; D = os.path.dirname(os.path.abspath(__file__)); C = f'{A}/h3b-coleta'
ANTIGO = f'{D}/../h3b-r10-e2-revisao3/compara-linha-de-base.py'
SEG = next(x.strip() for x in open(f'{C}/segredos-semeados.txt') if x.strip())
le = lambda p: list(csv.reader(open(p, encoding='utf-8', newline='')))
def grava(p, rows):
    s = io.StringIO(); csv.writer(s, lineterminator='\n').writerows(rows); open(p, 'w', encoding='utf-8', newline='').write(s.getvalue())
dump = lambda o: json.dumps(o, ensure_ascii=False)
def dia(v, n): return (datetime.date.fromisoformat(v[:10]) + datetime.timedelta(days=n)).isoformat() + v[10:]
def seg(v, n):
    t = datetime.datetime.strptime(v[:19], '%Y-%m-%dT%H:%M:%S') + datetime.timedelta(seconds=n); return t.strftime('%Y-%m-%dT%H:%M:%S') + v[19:]
def json_row(arq, consulta, f):            # altera o resultado (JSON) de uma consulta e recalcula tamanho_caracteres
    def g(d):
        rows = le(f'{d}/{arq}'); r = next(r for r in rows if r and r[0] == consulta)
        res = json.loads(r[9]); f(res); r[9] = dump(res); r[3] = str(len(r[9])); grava(f'{d}/{arq}', rows)
    return g
def troca(arq, c1, c2):
    def g(d):
        rows = le(f'{d}/{arq}'); i = next(i for i, r in enumerate(rows) if r[0] == c1); j = next(i for i, r in enumerate(rows) if r[0] == c2)
        rows[i], rows[j] = rows[j], rows[i]; grava(f'{d}/{arq}', rows)
    return g
def tira(arq, c):
    def g(d): grava(f'{d}/{arq}', [r for r in le(f'{d}/{arq}') if r[0] != c])
    return g
def oraculo(db, f, quais=('antes', 'depois')):
    def g(d):
        for w in quais:
            p = f'{d}/relogio-{db}-{w}.json'; o = json.load(open(p, encoding='utf-8')); f(o); open(p, 'w', encoding='utf-8').write(dump(o))
    return g
def q13c_com(db, m, indices, muda=None):   # Q13c com elementos da referência (índices), coerente com o mascaramento
    def g(d):
        ref = next(r for r in le(f'{C}/saida-bloco4-{m}.csv') if r[0] == 'Q13c'); res = json.loads(ref[9]); mas = json.loads(ref[8])
        novo, nm = [], []
        for k, i in enumerate(indices):
            novo.append(copy.deepcopy(res[i]))
            for x in mas:
                a, _, b = x['caminho'].partition('.')
                if int(a) == i: y = dict(x); y['caminho'] = f'{k}.{b}'; nm.append(y)
        if muda: muda(novo)
        rows = le(f'{d}/bloco4-{db}-{m}.csv'); r = next(r for r in rows if r[0] == 'Q13c')
        r[9] = dump(novo); r[8] = dump(nm); r[2] = str(len(novo)); r[3] = str(len(r[9])); r[4] = str(len(nm)); grava(f'{d}/bloco4-{db}-{m}.csv', rows)
    return g
def grupo(jobid, status): return lambda o: o.__setitem__('q13c', [{'jobid': jobid, 'status': status, 'execucoes': 1, 'maior_duracao': '00:01:00'}])
def varios(*fs):
    def g(d): [f(d) for f in fs]
    return g
def injeta(arq):
    def g(d):
        rows = le(f'{d}/{arq}')
        if rows[0][-1] != 'resultado':              # bloco 2: última coluna é texto (definição), não JSON
            rows[-1][-1] += ' ' + SEG; return grava(f'{d}/{arq}', rows)
        for r in reversed(rows[1:]):
            res = json.loads(r[9]); alvo = []
            def anda(x):
                if alvo: return
                if isinstance(x, dict):
                    for k, v in x.items():
                        if isinstance(v, str) and not alvo: x[k] = v + ' ' + SEG; alvo.append(1)
                        else: anda(v)
                elif isinstance(x, list): [anda(v) for v in x]
            anda(res)
            if alvo: r[9] = dump(res); r[3] = str(len(r[9])); break
        grava(f'{d}/{arq}', rows)
    return g
def fixture_quebrada(d):
    p = f'{d}/fixture-tr.json'; o = json.load(open(p, encoding='utf-8')); o['v3_conferencias'][0]['ok'] = False; open(p, 'w', encoding='utf-8').write(dump(o))
def suite(d):
    rows = le(f'{d}/suite-r9-on.csv'); rows[5][-1] += ' '; grava(f'{d}/suite-r9-on.csv', rows)
def bloco1(d):
    rows = le(f'{d}/bloco1-t9-on.csv'); r = next(r for r in rows if r[0] == 'Q1'); r[-1] = r[-1].replace('a', 'b', 1); grava(f'{d}/bloco1-t9-on.csv', rows)
def q15_datas(n):
    def f(res): res[0]['data_de_referencia_america_sao_paulo'] = dia(res[0]['data_de_referencia_america_sao_paulo'], n); res[0]['data_do_servidor_do_banco'] = dia(res[0]['data_do_servidor_do_banco'], n)
    return f
def o_datas(n):
    def f(o): o['hoje_sp'] = dia(o['hoje_sp'], n); o['data_servidor'] = dia(o['data_servidor'], n)
    return f
M = {
 'C1': json_row('bloco3-tr-on.csv', 'Q10', lambda r: r[0].__setitem__('ultimo', dia(r[0]['ultimo'], 1))),
 'C2': json_row('bloco3-t9-on.csv', 'Q15', lambda r: r[0].__setitem__('limite_assumido', 1001)),
 'T01a': json_row('bloco3-t9-on.csv', 'Q10b', lambda r: r[0].__setitem__('ultimo', dia(r[0]['ultimo'], -1))),
 'T01b': json_row('bloco3-tr-on.csv', 'Q10b', lambda r: r[0].__setitem__('ultimo', dia(r[0]['ultimo'], -1))),
 'T02a': json_row('bloco4-t9-on.csv', 'Q13b', lambda r: r[0].__setitem__('end_time', seg(r[0]['end_time'], 1))),
 'T02b': json_row('bloco4-tr-on.csv', 'Q13b', lambda r: r[0].__setitem__('end_time', seg(r[0]['end_time'], 1))),
 'T03a': json_row('bloco3-t9-on.csv', 'Q15', lambda r: r[0].__setitem__('fuso_da_sessao_do_banco', 'Etc/GMT')),
 'T03b': json_row('bloco3-tr-on.csv', 'Q15', lambda r: r[0].__setitem__('fuso_da_sessao_do_banco', 'Etc/GMT')),
 'T04a': json_row('bloco4-tr-off.csv', 'Q13c', lambda r: r[0].__setitem__('status', 'failed')),
 'T04b': varios(oraculo('t9', grupo(1, 'succeeded')), q13c_com('t9', 'off', [0]),
                q13c_com('t9', 'on', [0], lambda n: n[0].__setitem__('jobname', n[0]['jobname'][:-1] + 'X'))),
 'T05a': json_row('bloco3-t9-on.csv', 'Q15', lambda r: r[0].__setitem__('data_do_servidor_do_banco', dia(r[0]['data_do_servidor_do_banco'], 1))),
 'T05b': json_row('bloco3-t9-on.csv', 'Q15', lambda r: r[0].__setitem__('leitura2_adiadas_linhas_sem_corte', r[0]['leitura2_adiadas_linhas_sem_corte'] + 1)),
 'T05c': json_row('bloco3-tr-on.csv', 'Q15', lambda r: r[0].__setitem__('data_de_referencia_america_sao_paulo', dia(r[0]['data_de_referencia_america_sao_paulo'], 1))),
 'T06a': q13c_com('t9', 'on', [0]),
 'T06b': json_row('bloco4-tr-on.csv', 'Q13c', lambda r: r[0].__setitem__('execucoes', 2)),
 'T07a': varios(oraculo('t9', o_datas(1)), json_row('bloco3-t9-on.csv', 'Q15', q15_datas(1)), json_row('bloco3-t9-off.csv', 'Q15', q15_datas(1))),
 'T07b': varios(oraculo('t9', grupo(1, 'succeeded')), q13c_com('t9', 'on', [0]), q13c_com('t9', 'off', [0])),
 'T07c': varios(oraculo('t9', grupo(5, 'failed')), q13c_com('t9', 'on', [4]), q13c_com('t9', 'off', [4])),
 'T08a': troca('bloco3-t9-on.csv', 'Q11', 'Q12'),
 'T08b': troca('bloco4-tr-on.csv', 'Q13a', 'Q13b'),
 'T09a': tira('bloco4-t9-off.csv', 'Q13a'),
 'T09b': tira('bloco3-tr-on.csv', 'Q15'),
 'T11': oraculo('t9', o_datas(1), ('depois',)),
 'T12': fixture_quebrada,
 'T13': oraculo('t9', lambda o: o.__setitem__('v1_eventos_dentro_de_30_dias', False)),
 'T14': suite, 'T15': bloco1, 'N0': lambda d: None,
}
T10 = [(f'T10.{n}-{db}-{m}', f'bloco{n}-{db}-{m}.csv', f'bloco{n} ({db}) segredos semeados/{m}')
       for db, ns in (('t9', (1, 2, 3, 4)), ('tr', (3, 4))) for n in ns for m in ('on', 'off')]
def roda(script, d):
    r = subprocess.run([sys.executable, '-I', '-B', script, d, A], capture_output=True, text=True)
    fl = [x for x in r.stdout.splitlines() if x.startswith('LINHA_DE_BASE')]
    return ('OK' if r.returncode == 0 else 'FALHA' if r.returncode == 1 and fl else f'ERRO{r.returncode}'), (fl[0] if fl else r.stderr[-300:])
def caso(f):
    d = tempfile.mkdtemp(prefix='p6neg-')
    for x in os.listdir(O):
        if x.endswith(('.csv', '.json')): shutil.copy(f'{O}/{x}', d)
    f(d); novo = roda(f'{D}/compara-linha-de-base-p6.py', d); ant = roda(ANTIGO, d); shutil.rmtree(d); return novo, ant
L = ['teste\tdescricao\tesperado_novo\tobtido_novo\tmotivo_esperado\tmotivo_confere\tconfere\tprevisto_antigo\tobtido_antigo\tantigo_como_previsto']
ok = True
for t in csv.DictReader(open(f'{D}/testes-negativos-p6.tsv', encoding='utf-8'), delimiter='\t'):
    var = T10 if t['id'] == 'T10' else [(t['id'], None, t['motivo_esperado'])]
    for vid, arq, mot in var:
        (on, fl), (oa, _) = caso(injeta(arq) if arq else M[t['id']])
        mc = (mot == '-' and on == 'OK') or (mot != '-' and mot in fl)
        conf = on == t['esperado_novo'] and mc; ok &= conf
        L.append('\t'.join((vid, t['descricao'], t['esperado_novo'], on, mot, 'SIM' if mc else 'NAO', 'SIM' if conf else 'NAO',
                            t['esperado_antigo'], oa, 'SIM' if oa == t['esperado_antigo'] else 'NAO')))
L.append('TESTES_NEGATIVOS_P6\t-\t-\t-\t-\t-\t' + ('OK' if ok else 'FALHA'))
print('\n'.join(L)); sys.exit(0 if ok else 1)

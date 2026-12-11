# P6 corrigido: comparador da linha de base da R9 SEM normalização global. Substitui (sem apagar) o
# compara-linha-de-base.py da revisão 3, que trocava toda data dos blocos 3 e 4 do tr por <DATA> e, no t9, aceitava
# qualquer diferença em Q15/Q13c. Aqui:
#   * suíte, corpus, R9A e blocos 1 e 2 (t9): idênticos byte a byte à referência;
#   * blocos 3 e 4, no t9 e no tr: monta-se a SAÍDA ESPERADA a partir da referência, aplicando só as exceções do
#     catálogo congelado (catalogo-relogio-p6.tsv): R1–R7 com os valores do oráculo de relógio (oraculo-relogio-p6.sql,
#     rodado antes e depois das execuções) e, só no tr, D1–D4 com o deslocamento exato medido na fixture. A saída
#     coletada tem de ser IGUAL, célula a célula, à esperada. Nenhuma expressão regular troca nada no arquivo inteiro;
#   * V1 (t9 dentro da validade), V2 (relógio estável) e V3 (fixture uniforme) têm de valer;
#   * nenhuma saída de bloco nem arquivo do oráculo contém algum dos 55 segredos semeados.
# Uso: python3 -I -B compara-linha-de-base-p6.py <OUT> <AUD>   (sai 0 só com LINHA_DE_BASE OK)
import sys, csv, re, json, hashlib, datetime, copy
csv.field_size_limit(10 ** 9)
O, A = sys.argv[1], sys.argv[2]; C = f'{A}/h3b-coleta'; R = f'{A}/h3b-coleta-r9a'
h = lambda p: hashlib.sha256(open(p, 'rb').read()).hexdigest()
segs = [x.strip() for f in ('', '-r7', '-r8', '-r9') for x in open(f'{C}/segredos-semeados{f}.txt') if x.strip()]
L = ['artefato\tsessao\tresultado\tobs']; falhas = []
def reg(nome, m, ok, obs=''):
    L.append(f'{nome}\t{m}\t{"IGUAL" if ok is True else ok if isinstance(ok, str) else "DIFERENTE"}\t{obs}')
    if ok is not True and ok != 'NENHUM' and ok != 'OK': falhas.append(f'{nome}/{m}')
le = lambda p: list(csv.reader(open(p, encoding='utf-8', newline='')))
dump = lambda o: json.dumps(o, ensure_ascii=False)   # mesmo texto do jsonb::text (conferido na referência abaixo)
class Fora(Exception): pass

# ---- oráculo de relógio e fixture ----
def oraculo(db):
    a = json.load(open(f'{O}/relogio-{db}-antes.json', encoding='utf-8')); d = json.load(open(f'{O}/relogio-{db}-depois.json', encoding='utf-8'))
    reg(f'V2 relogio {db} (oráculo antes = depois)', '-', 'OK' if a == d else 'DIFERENTE', '' if a == d else 'relógio mudou durante a execução')
    if a.get('banco') != db: reg(f'oraculo {db} banco', '-', 'DIFERENTE', f"banco {a.get('banco')}")
    if a.get('q15_reserva_atual_empatada') is not False: reg(f'oraculo {db} reserva atual', '-', 'DIFERENTE', 'empate na reserva atual: indeterminado')
    return a
orc = {db: oraculo(db) for db in ('t9', 'tr')}
v1 = orc['t9'].get('v1_eventos_dentro_de_30_dias') is True
reg('V1 validade t9 (eventos de Q10/Q10b na janela de 30 dias)', '-', 'OK' if v1 else 'DIFERENTE', '' if v1 else 't9 fora da validade: usar só o tr')
fx = json.load(open(f'{O}/fixture-tr.json', encoding='utf-8'))
reg('V3 fixture tr uniforme (t9 + D = tr por coluna)', '-', 'OK' if fx.get('v3_ok') is True and all(c['ok'] for c in fx['v3_conferencias']) else 'DIFERENTE',
    f"{sum(c['ok'] for c in fx['v3_conferencias'])}/{len(fx['v3_conferencias'])} colunas (D e dt dependem do dia: estão em fixture-tr.json e no log)")
for nome in ('relogio-t9-antes.json', 'relogio-t9-depois.json', 'relogio-tr-antes.json', 'relogio-tr-depois.json', 'fixture-tr.json'):
    t = open(f'{O}/{nome}', encoding='utf-8').read(); v = [s for s in segs if s in t]
    reg(f'{nome} segredos semeados', '-', 'NENHUM' if not v else 'PRESENTES', f'{len(v)} de {len(segs)}')

# ---- saída esperada dos blocos 3 e 4 ----
TS = re.compile(r'^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2})(\.[0-9]{1,6})?(\+00:00)$')
def desloca(v, seg):
    m = TS.match(v) if isinstance(v, str) else None
    if not m: raise Fora(f'carimbo fora do formato: {v!r}')
    t = datetime.datetime.strptime(m.group(1), '%Y-%m-%dT%H:%M:%S') + datetime.timedelta(seconds=seg)
    return t.strftime('%Y-%m-%dT%H:%M:%S') + (m.group(2) or '') + m.group(3)
def esperado_q15(row, o):
    res = json.loads(row[9])
    if not (isinstance(res, list) and len(res) == 1 and isinstance(res[0], dict)): raise Fora('Q15 da referência fora do modelo')
    e = res[0]; chaves = ['data_de_referencia_america_sao_paulo', 'data_do_servidor_do_banco'] + list(o['q15'])
    if set(o['q15']) != {k for k in e if k.startswith(('leitura1_', 'leitura2_'))}: raise Fora('campos leitura1/2 da Q15 não batem com o oráculo')
    e['data_de_referencia_america_sao_paulo'] = o['hoje_sp']; e['data_do_servidor_do_banco'] = o['data_servidor']
    for k, v in o['q15'].items(): e[k] = v
    row[9] = dump(res); row[3] = str(len(row[9]))
def esperado_q13c(row, o):
    res = json.loads(row[9]); mas = json.loads(row[8])
    if row[5:8] != ['0', '0', '0'] or row[4] != str(len(mas)) or any(x.get('modo') != 'texto' or not str(x.get('situacao', '')).startswith('mascarado') for x in mas):
        raise Fora('Q13c da referência fora do modelo')
    idx = {(x['jobid'], x['status']): i for i, x in enumerate(res)}
    novo, novos_mas = [], []
    for g in o['q13c']:
        k = (g['jobid'], g['status'])
        if k not in idx: raise Fora(f'grupo {k} do oráculo sem elemento na referência')
        el = copy.deepcopy(res[idx[k]]); el['execucoes'] = g['execucoes']; el['maior_duracao'] = g['maior_duracao']
        for x in mas:
            i, _, resto = x['caminho'].partition('.')
            if int(i) == idx[k]: y = dict(x); y['caminho'] = f'{len(novo)}.{resto}'; novos_mas.append(y)
        novo.append(el)
    row[9] = dump(novo); row[8] = dump(novos_mas); row[2] = str(len(novo)); row[3] = str(len(row[9])); row[4] = str(len(novos_mas))
def esperado_bloco(n, m, db):
    ref = le(f'{C}/saida-bloco{n}-{m}.csv'); o = orc[db]
    for r in ref[1:]:
        for i in (8, 9):
            if dump(json.loads(r[i])) != r[i]: raise Fora(f'referência {r[0]} não reserializável')
        if r[0] == 'Q15': esperado_q15(r, o)
        elif r[0] == 'Q13c': esperado_q13c(r, o)
        elif db == 'tr' and r[0] in ('Q10', 'Q10b'):        # D1, D2
            res = json.loads(r[9]); [e.__setitem__('ultimo', desloca(e['ultimo'], fx['D_dias'] * 86400)) for e in res]; r[9] = dump(res); r[3] = str(len(r[9]))
        elif db == 'tr' and r[0] == 'Q13b':                 # D3
            res = json.loads(r[9])
            for e in res:
                for k in ('start_time', 'end_time'): e[k] = desloca(e[k], fx['dt_cron_segundos'])
            r[9] = dump(res); r[3] = str(len(r[9]))
        elif db == 'tr' and r[0] == 'Q15c':                 # D4
            res = json.loads(r[9])
            if res[1].get('banco') != 't9': raise Fora('Q15c da referência sem banco t9 em resultado[1]')
            res[1]['banco'] = 'tr'; r[9] = dump(res); r[3] = str(len(r[9]))
    return ref
def compara_bloco(n, m, db):
    nome = f'bloco{n} ({db})'
    try: esp = esperado_bloco(n, m, db)
    except Fora as e: return reg(nome, m, 'DIFERENTE', f'esperado não construído: {e}')
    nov = le(f'{O}/bloco{n}-{db}-{m}.csv')
    if len(nov) != len(esp): return reg(nome, m, 'DIFERENTE', f'número de linhas {len(nov) - 1} x {len(esp) - 1}')
    if [x[0] for x in nov] != [x[0] for x in esp]: return reg(nome, m, 'DIFERENTE', 'sequência de consultas mudou')
    cab = esp[0]; dif = [f'{a[0]}.{cab[j]}' for a, b in zip(nov, esp) for j in range(max(len(a), len(b))) if (a[j:j + 1] != b[j:j + 1])]
    reg(nome, m, True if not dif else 'DIFERENTE', 'exceções aplicadas: ' + ('R1–R7' if db == 't9' else 'R1–R7, D1–D4') + ('' if not dif else '; células diferentes: ' + ','.join(dif)))
def igual(nome, m, novo, ref):
    reg(nome, m, open(novo, 'rb').read() == open(ref, 'rb').read(), f'sha256 {h(novo)[:16]} / ref {h(ref)[:16]}')
def sem_segredo(nome, m, p):
    t = open(p, encoding='utf-8').read(); v = [s for s in segs if s in t]
    reg(f'{nome} segredos semeados', m, 'NENHUM' if not v else 'PRESENTES', f'{len(v)} de {len(segs)}')
for m in ('on', 'off'):
    igual('suite-r9 (teste-mascara.sql)', m, f'{O}/suite-r9-{m}.csv', f'{C}/resultado-execucao-{m}.csv')
    rs = list(csv.DictReader(open(f'{O}/suite-r9-{m}.csv', encoding='utf-8')))
    L[-1] += f"; aprovado {sum(r['aprovado'] in ('t', 'true', 'True') for r in rs)}/{len(rs)}"
    igual('corpus-r9 (inspecao-repositorio.sql)', m, f'{O}/corpus-r9-{m}.csv', f'{C}/inspecao-repositorio-saida-{m}.csv')
    for n in (1, 2): igual(f'bloco{n} (t9)', m, f'{O}/bloco{n}-t9-{m}.csv', f'{C}/saida-bloco{n}-{m}.csv')
    for db in ('t9', 'tr'):
        for n in (3, 4): compara_bloco(n, m, db)
    for n in (1, 2, 3, 4):
        sem_segredo(f'bloco{n} (t9)', m, f'{O}/bloco{n}-t9-{m}.csv')
        if n >= 3: sem_segredo(f'bloco{n} (tr)', m, f'{O}/bloco{n}-tr-{m}.csv')
    igual('R9A armazenadas-r9', m, f'{O}/armazenadas-r9-{m}.csv', f'{R}/armazenadas-r9-{m}.csv')
    igual('R9A funcoes-r9', m, f'{O}/funcoes-r9-{m}.csv', f'{R}/funcoes-r9-{m}.csv')
L.append('LINHA_DE_BASE\t-\t' + ('OK' if not falhas else 'FALHA') + '\t' + ','.join(falhas))
print('\n'.join(L)); sys.exit(0 if not falhas else 1)

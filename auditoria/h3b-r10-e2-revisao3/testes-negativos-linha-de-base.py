# P6: testes NEGATIVOS do comparador da linha de base. Cada teste copia as saídas reais para uma pasta temporária,
# faz UMA alteração artificial e roda compara-linha-de-base.py; o teste passa se o comparador der o resultado esperado.
# Uso: python3 -I -B testes-negativos-linha-de-base.py <OUT> <AUD>
import sys, os, shutil, subprocess, tempfile, csv, io
csv.field_size_limit(10 ** 9)
O, A = sys.argv[1], sys.argv[2]; D = os.path.dirname(os.path.abspath(__file__))
SEG = next(x.strip() for x in open(f'{A}/h3b-coleta/segredos-semeados.txt') if x.strip())
def le(p): return list(csv.reader(open(p, encoding='utf-8', newline='')))
def grava(p, rows):
    s = io.StringIO(); csv.writer(s, lineterminator='\n').writerows(rows); open(p, 'w', encoding='utf-8', newline='').write(s.getvalue())
def muda_celula(arq, consulta, f):
    def g(d):
        rows = le(f'{d}/{arq}'); i = next(i for i, r in enumerate(rows) if r and r[0] == consulta); rows[i][-1] = f(rows[i][-1]); grava(f'{d}/{arq}', rows)
    return g
def tira_linha(arq, consulta):
    def g(d):
        rows = le(f'{d}/{arq}'); grava(f'{d}/{arq}', [r for r in rows if not (r and r[0] == consulta)])
    return g
def muda_suite(d):
    rows = le(f'{d}/suite-r9-on.csv'); rows[5][-1] = rows[5][-1] + ' '; grava(f'{d}/suite-r9-on.csv', rows)
T = [
 ('N1', 'Q1 do bloco 1 alterada (1 caractere)', muda_celula('bloco1-t9-on.csv', 'Q1', lambda s: s.replace('a', 'b', 1)), 'FALHA'),
 ('N2', 'Q10 do bloco 3 (não depende do relógio) alterada', muda_celula('bloco3-t9-on.csv', 'Q10', lambda s: s + ' '), 'FALHA'),
 ('N3', 'linha a menos no bloco 4 (Q13a removida)', tira_linha('bloco4-t9-off.csv', 'Q13a'), 'FALHA'),
 ('N4', 'linha a menos no bloco 3 justamente na consulta de relógio (Q15 removida)', tira_linha('bloco3-t9-on.csv', 'Q15'), 'FALHA'),
 ('N5', 'segredo semeado injetado na Q15 do bloco 3 (consulta de relógio)', muda_celula('bloco3-t9-on.csv', 'Q15', lambda s: s + SEG), 'FALHA'),
 ('N6', 'Q15 alterada no fixture temporal tr (deixa de ser só data)', muda_celula('bloco3-tr-on.csv', 'Q15', lambda s: s.replace('1000', '1001', 1)), 'FALHA'),
 ('N7', 'Q13c alterada no fixture temporal tr', muda_celula('bloco4-tr-off.csv', 'Q13c', lambda s: s.replace('succeeded', 'failed', 1)), 'FALHA'),
 ('N8', 'suíte R9 com 1 caractere a mais', muda_suite, 'FALHA'),
 ('N9', 'Q13c alterada só no fixture t9 (aceita como relógio; coberta pelo tr)', muda_celula('bloco4-t9-on.csv', 'Q13c', lambda s: s + ' '), 'OK'),
 ('N0', 'controle: nenhuma alteração', lambda d: None, 'OK'),
]
L = ['teste\tdescricao\tesperado\tobtido\tconfere']; ok = True
for tid, desc, f, esp in T:
    d = tempfile.mkdtemp(prefix='lbneg-')
    for x in os.listdir(O):
        if x.endswith('.csv'): shutil.copy(f'{O}/{x}', d)
    f(d)
    r = subprocess.run([sys.executable, '-I', '-B', f'{D}/compara-linha-de-base.py', d, A], capture_output=True, text=True)
    obt = 'OK' if r.returncode == 0 else 'FALHA'
    L.append(f'{tid}\t{desc}\t{esp}\t{obt}\t{"SIM" if obt == esp else "NAO"}'); ok &= obt == esp
    shutil.rmtree(d)
L.append('TESTES_NEGATIVOS\t-\t-\t-\t' + ('OK' if ok else 'FALHA'))
print('\n'.join(L)); sys.exit(0 if ok else 1)

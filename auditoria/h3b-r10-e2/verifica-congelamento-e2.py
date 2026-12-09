# Confere o congelamento da E2 (antes do código). Uso: python3 verifica-congelamento-e2.py <auditoria/ de 2e59ed3>
# 1) matriz-e2.tsv = matriz-e2-proposta.tsv do desenho aprovado (00b0d1b), exceto N46 (classe e justificativa);
# 2) inventario-e2.tsv = inventário do desenho, exceto 3 nomes (classe e justificativa); classes finais conferidas;
# 3) referências SHA-256 (nomes do v3 etc.) conferem; 4) léxico: todo termo com origem v3 §5.3/§5.4 aparece no texto
#    do v3; nenhum termo repetido no mesmo tipo; 5) textos-e2.tsv regenerado idêntico.
import csv, hashlib, re, subprocess, sys
AUD = sys.argv[1]; F = []
def ok(nome, cond): print(('OK    ' if cond else 'FALHA ') + nome); F.append(cond)
def tsv(p): return [l.split('\t') for l in open(p, encoding='utf-8').read().split('\n')]
def delta(a, b):
    A, B = tsv(a), tsv(b)
    if len(A) != len(B) or any(len(x) != len(y) for x, y in zip(A, B)): return None
    return sorted((x[0], i, x[i], y[i]) for x, y in zip(A, B) for i in range(len(x)) if x[i] != y[i])
d = delta('../h3b-r10-e2-desenho/matriz-e2-proposta.tsv', 'matriz-e2.tsv')
ok('matriz: 298 casos; só N46 muda (classe NENHUM→AMBIGUO + justificativa)',
   d is not None and len(tsv('matriz-e2.tsv')) == 300 and [(x[0], x[1]) for x in d] == [('N46', 5), ('N46', 6)]
   and d[0][2:] == ('NENHUM', 'AMBIGUO'))
d = delta('../h3b-r10-e2-desenho/inventario-identificadores-reais.tsv', 'inventario-e2.tsv')
alvo = ['credentials_released_at', 'credentials_released_by', 'pgp_key_id_w']
ok('inventário: 1.276 identificadores; só 3 nomes mudam (FRACO→AMBIGUO + justificativa)',
   d is not None and sorted({x[0] for x in d}) == alvo and {x[1] for x in d} == {6, 7}
   and all(x[2:] == ('FRACO', 'AMBIGUO') for x in d if x[1] == 6))
inv = list(csv.DictReader(open('inventario-e2.tsv', encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
frag = [r for r in inv if r['tem_fragmento'] == 'sim']
ok('inventário: 79 com fragmento (classe congelada) e 1.197 sem fragmento = NENHUM',
   len(inv) == 1276 and len(frag) == 79 and all(r['classe_proposta'] == 'NENHUM' for r in inv if r['tem_fragmento'] != 'sim'))
ref = [l.split('  ', 1) for l in open('referencias-e2.sha256', encoding='utf-8').read().splitlines()]
ok('referências SHA-256 (nomes-r10-v3.tsv, DESENHO-R10-v3.md, oráculo v4, sombra-e1.sql, proposta, inventário, desenho)',
   all(hashlib.sha256(open(p.replace('AUD/', AUD + '/', 1), 'rb').read()).hexdigest() == h for h, p in ref) and len(ref) == 7)
ok('pasta auditoria/ no commit 2e59ed3', subprocess.run(['git', '-C', AUD, 'rev-parse', 'HEAD'], capture_output=True, text=True).stdout.strip() == '2e59ed365ae8903511dedf1c12f0c7e789bd721d')
v3 = open(f'{AUD}/h3b-r10-desenho-v3/DESENHO-R10-v3.md', encoding='utf-8').read()
s53 = v3[v3.index('### 5.3'):v3.index('### 5.5')]
L = list(csv.DictReader(open('lexico-e2.tsv', encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
fora = [(r['tipo'], r['termo']) for r in L if r['origem'].startswith('v3 §5') and
        not re.search(r'(?<![A-Za-z])' + re.escape(r['termo']).replace('_', '[_(]?_?') + r'(?![a-z])', s53, re.I)
        and not (r['termo'].endswith('s') and re.search(r'(?<![A-Za-z])' + re.escape(r['termo'][:-1]) + r'\(s\)', s53))]
ok(f'léxico: {len(L)} termos; todo termo de origem v3 aparece no texto do v3 §5.3/§5.4 (fora: {fora})', not fora)
ok('léxico: sem termo repetido no mesmo tipo', len({(r['tipo'], r['termo']) for r in L}) == len(L))
antes = open('textos-e2.tsv', encoding='utf-8').read()
subprocess.run([sys.executable, 'gera-textos-e2.py'], check=True, capture_output=True)
ok('textos-e2.tsv regenerado idêntico', open('textos-e2.tsv', encoding='utf-8').read() == antes)
print(f'verificações: {sum(F)}/{len(F)}'); sys.exit(0 if all(F) else 1)

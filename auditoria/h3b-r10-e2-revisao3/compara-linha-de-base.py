# P6: comparador da linha de base da R9 (revisão 3). Corrige o comparador da revisão 2 (linha-de-base-r9.sh, intacto
# na pasta do adendo), que aceitava QUALQUER diferença no bloco 3 desde que o número de linhas fosse igual.
# Regras:
#   * suíte, corpus, R9A e blocos 1 e 2 (fixture t9): idênticos byte a byte à referência;
#   * blocos 3 e 4 no fixture t9 (datas da época da referência): mesma sequência de consultas e mesmo número de linhas
#     (diferença de linhas FALHA); a única consulta que pode diferir é Q15 no bloco 3 e Q13c no bloco 4 (dependem do
#     relógio); qualquer outra consulta diferente FALHA;
#   * blocos 3 e 4 no fixture temporal relativo tr (fixture-temporal.sh): idênticos à referência depois de normalizar
#     SÓ as datas (e o nome do banco na Q15c); é isto que cobre Q15 e Q13c de verdade;
#   * nenhuma saída de bloco (t9 e tr) contém algum dos 55 segredos semeados.
# Uso: python3 -I -B compara-linha-de-base.py <OUT> <AUD>   (sai 0 só com LINHA_DE_BASE OK)
import sys, csv, re, hashlib
csv.field_size_limit(10 ** 9)
O, A = sys.argv[1], sys.argv[2]; C = f'{A}/h3b-coleta'; R = f'{A}/h3b-coleta-r9a'
h = lambda p: hashlib.sha256(open(p, 'rb').read()).hexdigest()
segs = [x.strip() for f in ('', '-r7', '-r8', '-r9') for x in open(f'{C}/segredos-semeados{f}.txt') if x.strip()]
DATA = re.compile(r'20[0-9]{2}-[0-9]{2}-[0-9]{2}([ T][0-9:.+-]+)?')
L = ['artefato\tsessao\tlinhas\tsha256_novo\tsha256_referencia\tresultado\tobs']; falhas = []
def linha(nome, m, novo, ref, res, obs=''):
    n = len(list(csv.reader(open(novo, encoding='utf-8')))) - 1
    hn = 'depende_da_data' if ('(tr' in nome or nome.startswith(('bloco3 (t9)', 'bloco4 (t9)'))) else h(novo)[:16]
    L.append('\t'.join((nome, m, str(n), hn, h(ref)[:16], res, obs)))
    if res not in ('IGUAL', 'SO_RELOGIO'): falhas.append(f'{nome}/{m}')
def igual(nome, m, novo, ref, norm=None, obs=''):
    a, b = open(novo, encoding='utf-8').read(), open(ref, encoding='utf-8').read()
    if norm: a, b = norm(a), norm(b)
    linha(nome, m, novo, ref, 'IGUAL' if a == b else 'DIFERENTE', obs)
def relogio(nome, m, novo, ref, consulta):
    a = list(csv.reader(open(novo, encoding='utf-8'))); b = list(csv.reader(open(ref, encoding='utf-8')))
    if len(a) != len(b): return linha(nome, m, novo, ref, 'DIFERENTE', f'número de linhas {len(a) - 1} x {len(b) - 1}')
    if [x[0] for x in a] != [x[0] for x in b]: return linha(nome, m, novo, ref, 'DIFERENTE', 'sequência de consultas mudou')
    dif = [x[0] for x, y in zip(a, b) if x != y]
    if not dif: return linha(nome, m, novo, ref, 'IGUAL')
    linha(nome, m, novo, ref, 'SO_RELOGIO' if set(dif) == {consulta} else 'DIFERENTE', 'consultas diferentes: ' + ','.join(dif))
def sem_segredo(nome, m, p):
    t = open(p, encoding='utf-8').read(); v = [s for s in segs if s in t]
    L.append(f'{nome} segredos semeados\t{m}\t-\t-\t-\t{"NENHUM" if not v else "PRESENTES"}\t{len(v)} de {len(segs)}')
    if v: falhas.append(f'{nome}/{m}/segredo')
tr = lambda s: DATA.sub('<DATA>', s.replace('"banco"": ""tr""', '"banco"": ""t9""'))
for m in ('on', 'off'):
    igual('suite-r9 (teste-mascara.sql)', m, f'{O}/suite-r9-{m}.csv', f'{C}/resultado-execucao-{m}.csv')
    rs = list(csv.DictReader(open(f'{O}/suite-r9-{m}.csv', encoding='utf-8')))
    L[-1] += f"; aprovado {sum(r['aprovado'] in ('t', 'true', 'True') for r in rs)}/{len(rs)}"
    igual('corpus-r9 (inspecao-repositorio.sql)', m, f'{O}/corpus-r9-{m}.csv', f'{C}/inspecao-repositorio-saida-{m}.csv')
    for n in (1, 2):
        igual(f'bloco{n} (t9)', m, f'{O}/bloco{n}-t9-{m}.csv', f'{C}/saida-bloco{n}-{m}.csv')
    relogio('bloco3 (t9)', m, f'{O}/bloco3-t9-{m}.csv', f'{C}/saida-bloco3-{m}.csv', 'Q15')
    relogio('bloco4 (t9)', m, f'{O}/bloco4-t9-{m}.csv', f'{C}/saida-bloco4-{m}.csv', 'Q13c')
    for n in (3, 4):
        igual(f'bloco{n} (tr, fixture temporal)', m, f'{O}/bloco{n}-tr-{m}.csv', f'{C}/saida-bloco{n}-{m}.csv', norm=tr, obs='só datas e nome do banco normalizados')
    for n in (1, 2, 3, 4):
        sem_segredo(f'bloco{n} (t9)', m, f'{O}/bloco{n}-t9-{m}.csv')
        if n >= 3: sem_segredo(f'bloco{n} (tr)', m, f'{O}/bloco{n}-tr-{m}.csv')
    igual('R9A armazenadas-r9', m, f'{O}/armazenadas-r9-{m}.csv', f'{R}/armazenadas-r9-{m}.csv')
    igual('R9A funcoes-r9', m, f'{O}/funcoes-r9-{m}.csv', f'{R}/funcoes-r9-{m}.csv')
L.append('LINHA_DE_BASE\t-\t-\t-\t-\t' + ('OK' if not falhas else 'FALHA') + '\t' + ','.join(falhas))
print('\n'.join(L))
sys.exit(0 if not falhas else 1)

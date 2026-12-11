# Adendo da pré-validação PG 17.6 (ressalvas do avaliador sobre R07 e a classificação 16 x 17).
# Os arquivos brutos da 1ª execução NÃO foram preservados: foram sobrescritos antes do commit be7e9fe. Este script
# reconstitui, de forma determinística e sem intervenção manual, o que a 1ª execução mostrava. Ele roda os verificadores
# COMMITADOS (intactos) com as mudanças posteriores à 1ª execução desligadas, uma de cada vez, por troca textual
# conferida (cada troca tem de casar exatamente uma vez). Não grava nada nos resultados vigentes.
# Variantes:
#   C0 verificador de casos vigente (controle: tem de reproduzir resultado-casos-pg17.tsv)
#   C1 sem a sobreposição correcao-congelamento-pg17.tsv (expectativas exatamente como congeladas em efe942b)
#   C2 C1 e sem a redução dos códigos de palavra-chave (> 275) a 'KW'
#   C3 C1 e com a precedência antiga (símbolo \v decidido antes da continuação de literal)
#   L0 comparação 16 x 17 vigente (controle) · L1 sem o refinamento 'so_palavra_chave_nova'
# C2 e C3 reconstituem os defeitos do verificador descritos nas notas da 1ª execução; o código exato daquela versão
# não foi guardado, então são reconstituições, não os bytes originais.
# Uso: python3 -I -B reconstroi-primeira-execucao.py <saida.tsv>   (exige 16.16 local e 17.6 em /tmp:5437)
import os, sys, io, contextlib, tempfile, collections, hashlib
AQUI = os.path.dirname(os.path.abspath(__file__)); SAI = os.path.abspath(sys.argv[1]); ARGV0 = list(sys.argv)
def troca(src, pares):
    for a, b in pares:
        assert src.count(a) == 1, f'troca não casa exatamente 1 vez: {a[:60]!r}'
        src = src.replace(a, b)
    return src
def roda(nome, pares, args):
    src = troca(open(os.path.join(AQUI, nome), encoding='utf-8').read(), pares)
    cwd = os.getcwd(); sys.argv = [nome] + args; g = {'__file__': os.path.join(AQUI, nome), '__name__': '__main__'}
    buf = io.StringIO(); rc = 0
    try:
        with contextlib.redirect_stdout(buf): exec(compile(src, nome, 'exec'), g)
    except SystemExit as e: rc = e.code or 0
    finally: os.chdir(cwd); sys.argv = ARGV0; sys.path[:] = [p for p in sys.path if 'h3b-r10-e2-revisao3' not in p]
    return rc, buf.getvalue()
SEM_COR = [("COR = {r['id']: r for r in csv.DictReader(open(os.path.join(AQUI, 'correcao-congelamento-pg17.tsv'), encoding='utf-8'), delimiter='\\t')}", 'COR = {}')]
SEM_KW = [("kw = lambda tk: [(a, b, c if c <= 275 else 'KW') for a, b, c, *_ in tk]", 'kw = lambda tk: [(a, b, c) for a, b, c, *_ in tk]')]
PREC = [("""    if "'a'" in texto and "'b'" in texto:                     # casos de continuação: a continuação decide a classe
        return 'CONTINUACAO' if any(x[2] == 261 and x[3] == 'ab' for x in tk) else 'SEM_CONTINUACAO'
    if '\\v' in [x[3] for x in tk]: return 'ACEITA_COM_SIMBOLO_VT'""",
         """    if '\\v' in [x[3] for x in tk]: return 'ACEITA_COM_SIMBOLO_VT'
    if "'a'" in texto and "'b'" in texto:
        return 'CONTINUACAO' if any(x[2] == 261 and x[3] == 'ab' for x in tk) else 'SEM_CONTINUACAO'""")]
SEM_REF = [('if not vt and pal(x) == pal(y):', 'if False:')]
T = tempfile.mkdtemp(); L = ['variante\tid_ou_classe\tsessao\tvalor']
vig = {l.split('\t')[0] + '|' + l.split('\t')[1]: l.split('\t') for l in open(os.path.join(AQUI, 'resultado-casos-pg17.tsv'), encoding='utf-8').read().splitlines()[1:]}
for v, pares in (('C0', []), ('C1', SEM_COR), ('C2', SEM_COR + SEM_KW), ('C3', SEM_COR + PREC)):
    f = os.path.join(T, v + '.tsv'); rc, _ = roda('verifica-casos-pg17.py', pares, [f])
    linhas = open(f, encoding='utf-8').read().splitlines()
    if v == 'C0':
        L.append(f'C0\tcontrole\t-\t' + ('IGUAL ao resultado-casos-pg17.tsv' if open(f, encoding='utf-8').read() == open(os.path.join(AQUI, 'resultado-casos-pg17.tsv'), encoding='utf-8').read() else 'DIFERENTE'))
        continue
    for l in linhas[1:]:
        c = l.split('\t')
        if c[0] == 'CASOS_PG17': L.append(f'{v}\tTOTAL\t-\t{c[8]} (rc={rc})'); continue
        if c[8].startswith('NAO'):
            L.append(f'{v}\t{c[0]}\t{c[1]}\tesperado 16/17/modelo={c[2]}/{c[4]}/{c[6]} obtido={c[3]}/{c[5]}/{c[7]}')
rc0, out0 = roda('compara-lexer-16-17.py', [], ['60000', os.path.join(T, 'L0.tsv')])
L.append('L0\tcontrole\t-\t' + ('IGUAL ao resultado-lexer-16-17.tsv' if open(os.path.join(T, 'L0.tsv'), encoding='utf-8').read() == open(os.path.join(AQUI, 'resultado-lexer-16-17.tsv'), encoding='utf-8').read() else 'DIFERENTE'))
ex1 = collections.defaultdict(list)
rc1, out1 = roda('compara-lexer-16-17.py', SEM_REF, ['60000', os.path.join(T, 'L1.tsv')])
for l in open(os.path.join(T, 'L1.tsv'), encoding='utf-8').read().splitlines()[1:]:
    c = l.split('\t')
    if len(c) == 4 and c[2] in ('MUDA_SEM_VT', 'so_palavra_chave_nova'): L.append(f'L1\t{c[0]}:{c[2]}\t{c[1]}\t{c[3]}')
    elif c[0] == 'TOTAL': L.append('L1\tTOTAL\t-\t' + ' | '.join(c[1:]))
    elif c[0] == 'EXEMPLO' and 'SEM' in c[3]: ex1[(c[2], c[1])].append(c[3][7:])
# os textos dos exemplos não são gravados (o corpus tem segredos FALSOS de teste); grava-se a contagem e um sha256 curto
for (ses, corp), xs in sorted(ex1.items()):
    L.append(f'L1\tREGISTROS_SEM_VT\t{ses}\t{corp}: {len(xs)} registros, {len(set(xs))} textos distintos (120 primeiros caracteres), sha256[:12] ' + ' '.join(sorted({hashlib.sha256(x.encode()).hexdigest()[:12] for x in xs})))
open(SAI, 'w', encoding='utf-8').write('\n'.join(L) + '\n'); print('\n'.join(L))

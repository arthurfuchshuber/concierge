# L1.0: confere que pc1r_l1_ref.py (modelo versionado) só difere do pc1r3_ref.py (revisão 3, intacto) pelo \v.
# Textos: todos os campos 'texto'/'entrada' dos casos congelados do adendo, da revisão 3 e da L1, mais 40.000 textos
# aleatórios (semente fixa) num alfabeto com aspas, comentários, $, \v, quebras e escapes. Para cada texto e campo
# (definicao e qual): VERSAO=160000 tem de ser IDÊNTICO a pc1r3_ref (pc1r3 e, se mascarado, reinsere da própria
# saída sem cadeia); VERSAO=170000 só pode diferir em texto que contém \v.
# Uso: python3 -I -B diferencia-modelo-l1.py <saida.txt>
import os, sys, csv, glob, random
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
import pc1r_l1_ref as N
sys.path.insert(1, os.path.join(AQUI, '..', 'h3b-r10-e2-revisao3')); import importlib.util
spec = importlib.util.spec_from_file_location('pc1r3_ref', os.path.join(AQUI, '..', 'h3b-r10-e2-revisao3', 'pc1r3_ref.py'))
V = importlib.util.module_from_spec(spec); spec.loader.exec_module(V)
dec = lambda s: s.replace('{{CR}}', '\r').replace('{{NL}}', '\n').replace('{{VT}}', '\x0b').replace('{{TAB}}', '\t').replace('{{U+00A0}}', '\xa0')
T = set()
for f in glob.glob(os.path.join(AQUI, '..', 'h3b-r10-e2-adendo', 'casos-*.tsv')) + glob.glob(os.path.join(AQUI, '..', 'h3b-r10-e2-revisao3', 'casos-*.tsv')) + [os.path.join(AQUI, 'casos-l1.tsv')]:
    for r in csv.DictReader(open(f, encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE):
        for k in ('texto', 'entrada'):
            if r.get(k) and not r[k].startswith('GERADO:'): T.add(dec(r[k]))
rnd = random.Random(20261211)
ALF = ["'", "''", "--", "/*", "*/", "$", "$$", "$function$", "$f$", "\n", "\r", "\x0b", " ", "\t", "E'", "U&'", "\\", '"', "a", "b", "1", "1_0", ".5", "x", "AS", "(", ")", "||", ",", ";", "-", "/", "*", "é"]
for _ in range(40000): T.add(''.join(rnd.choice(ALF) for _ in range(rnd.randint(1, 18))))
def r(M, campo, t):
    try: e = M.pc1r3(campo, t)
    except Exception as x: return ('EXC', type(x).__name__)
    return e
dif16 = dif17v = dif17sem = 0; ex = []
for t in sorted(T):
    for campo in ('definicao', 'qual'):
        a = r(V, campo, t); N.VERSAO = 160000; b = r(N, campo, t); N.VERSAO = 170000; c = r(N, campo, t)
        if a != b: dif16 += 1; ex.append(('16', campo, repr(t)[:80]))
        if a != c:
            if '\x0b' in t: dif17v += 1
            else: dif17sem += 1; ex.append(('17-sem-vt', campo, repr(t)[:80]))
N.VERSAO = 160000
out = (f'textos {len(T)} x 2 campos\nVERSAO=160000 difere do pc1r3_ref: {dif16}\nVERSAO=170000 difere em texto com \\v: {dif17v}\n'
       f'VERSAO=170000 difere em texto SEM \\v: {dif17sem}\n' + ''.join(f'EXEMPLO\t{a}\t{b}\t{c}\n' for a, b, c in ex[:20]) +
       ('RESULTADO\tOK\n' if dif16 == 0 and dif17sem == 0 else 'RESULTADO\tDIVERGE\n'))
open(sys.argv[1], 'w', encoding='utf-8').write(out); print(out, end=''); sys.exit(0 if dif16 == 0 and dif17sem == 0 else 1)

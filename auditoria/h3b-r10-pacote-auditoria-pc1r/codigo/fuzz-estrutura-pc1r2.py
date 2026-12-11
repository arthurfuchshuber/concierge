# Demonstração estrutural da PC-1r revisada (modelo de desenho): enumeração exaustiva de textos curtos sobre um
# alfabeto que contém todos os caracteres estruturais ($, ', -, /, *, LF, CR), sozinhos e dentro de um corpo
# '... AS $function$<x>$function$', mais amostra aleatória longa. Para cada saída MASCARADA confere, FORA do portão:
#   VE-1 (sequência bruta de formas $...$ igual à da entrada) e VE-2 (varredura independente da saída sem erro, mesma
#   sequência de tokens não comentário, só marcadores como comentário, aberturas e fechamentos de corpo pareados).
# Conta quantas vezes o portão PC1-R6v precisou agir (esperado 0: R4b e R4c já barram) e roda 3 mutantes de desenho.
import itertools, random, sys, collections
sys.dont_write_bytecode = True
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); os.chdir(os.path.dirname(os.path.abspath(__file__)))
import pc1r2_ref as P
ALF = ['$', 'f', '1', '-', '/', '*', "'", '\n', '\r', ' ', 'a']
HDR, FTR = 'CREATE FUNCTION f() RETURNS void LANGUAGE sql AS $function$', '$function$'
def textos(nmax, semente=11, nale=60000):
    for n in range(1, nmax + 1):
        for p in itertools.product(ALF, repeat=n):
            s = ''.join(p)
            yield 'definicao', s
            yield 'definicao', HDR + s + FTR
            yield 'qual', s
    rnd = random.Random(semente)
    pecas = ALF + ['--', '/*', '*/', '$function$', '$$', '$x$', '$1', "''", 'v := ', "'tok'", '||', ',', 'AS ']
    for _ in range(nale):
        s = ''.join(rnd.choice(pecas) for _ in range(rnd.randint(1, 18)))
        yield 'definicao', s
        yield 'definicao', HDR + s + FTR
def roda(mut, nmax):
    P.MUT.clear(); P.MUT.update(mut)
    est = collections.Counter(); viol = collections.Counter(); exemplo = {}
    for campo, t in textos(nmax):
        e, g, s, cm = P.pc1r2(campo, t)
        est[g] += 1
        if e != 'MASCARADO_PC1': continue
        if not mut:   # PC1-I2 com cadeia identidade: reinserção sobre o texto sem comentários
            ei2, si2 = P.reinsere(t, P.sem_comentarios(t)); est['I2:' + ei2] += 1
            if ei2 == 'MASCARADO_I2' and (P.FORMA_DOLAR.findall(si2) != P.FORMA_DOLAR.findall(t) or ''.join(si2.split()) != ''.join(s.split())):
                viol['I2_DIFERE_DE_M2'] += 1; exemplo.setdefault('I2_DIFERE_DE_M2', (campo, t, s, si2))
        f = sorted({x for m in ('on', 'off') for x in P.verifica_saida(t, s, m, campo)})
        for x in f:
            viol[x] += 1; exemplo.setdefault(x, (campo, t, s))
        if P.FORMA_DOLAR.findall(s) != P.FORMA_DOLAR.findall(t):
            viol['DELIM_PERDIDO'] += 1; exemplo.setdefault('DELIM_PERDIDO', (campo, t, s))
    P.MUT.clear()
    return est, viol, exemplo
nmax = int(sys.argv[1]) if len(sys.argv) > 1 else 5
res = {}
for nome, mut in (('modelo', ()), ('sem_R4b', ('sem_R4b',)), ('sem_R4b_R4c', ('sem_R4b', 'sem_R4c')),
                  ('sem_R4b_R4c_R6v', ('sem_R4b', 'sem_R4c', 'sem_R6v'))):
    est, viol, ex = roda(mut, nmax)
    tot = sum(v for k, v in est.items() if not k.startswith('I2:'))
    print(f'{nome}: textos {tot}; regras {dict(sorted(est.items()))}; violações fora do portão {dict(viol) or 0}')
    for k, v in ex.items(): print(f'   exemplo {k}: {v!r}')
    res[nome] = (est, viol)
ok = not res['modelo'][1] and res['modelo'][0].get('R6v', 0) == 0 and res['sem_R4b_R4c_R6v'][1].get('DELIM_PERDIDO', 0) > 0 \
    and not res['sem_R4b'][1] and not res['sem_R4b_R4c'][1]
print('RESULTADO', 'OK' if ok else 'FALHA'); sys.exit(0 if ok else 1)

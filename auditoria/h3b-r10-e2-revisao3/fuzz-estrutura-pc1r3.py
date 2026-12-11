# Demonstração estrutural da PC-1r da REVISÃO 3 (modelo de desenho; não é código da R9). Mesmos textos da revisão 2
# (fuzz-estrutura-pc1r2.py: enumeração exaustiva até nmax sobre o alfabeto estrutural, sozinhos e dentro de um corpo
# '... AS $function$<x>$function$', mais 60.000 aleatórios), agora com:
#   * VE-1/VE-2 do modelo e VR-1/VR-2 no LEXER REAL (oraculo_real.py) para TODA saída MASCARADA, sessões on e off;
#   * P2: classificação de TODA omissão da PC1-I2 (reinserção com cadeia identidade) pelo primeiro passo que falhou e
#     conferência de que cada omissão é falha fechada (o campo inteiro sai como marcador de omissão, nunca texto);
#   * P7/TA-11: mutantes INDIVIDUAIS, cada um desligando UMA regra nomeada (sem_R4b, sem_R4c, sem_R4d, sem_R4e,
#     sem_R6v, sem_cont) e o combinado antigo sem_R4b+R4c+R6v; sem_I2ws/sem_I2cr desligam os 2 ajustes de reinserção
#     da revisão 3 (só utilidade: medem quantas omissões da I2 eles evitam); para cada um, quantas violações aparecem fora do portão
#     e no lexer real. Um mutante é "morto" se produz ao menos uma violação no modelo ou no lexer real.
# Uso: python3 -I -B fuzz-estrutura-pc1r3.py <nmax> [saida.txt]
import itertools, random, sys, collections, os
sys.dont_write_bytecode = True
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI); os.chdir(AQUI)
import pc1r3_ref as P, oraculo_real as O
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
TX = list(textos(int(sys.argv[1])))

def motivo_i2(x, sc):
    return P.MOTIVO_I2

def roda(mut):
    P.MUT.clear(); P.MUT.update(mut)
    est = collections.Counter(); viol = collections.Counter(); ex = {}; masc = []; omi = collections.Counter(); exo = {}
    for campo, t in TX:
        e, g, s, cm = P.pc1r3(campo, t)
        est[g] += 1
        if e != 'MASCARADO_PC1': continue
        masc.append((campo, t, s))
        if True:
            ei2, si2 = P.reinsere(t, P.sem_comentarios(t), campo); est['I2:' + ei2] += 1
            if ei2 == 'OMITIDO_I2':
                assert si2 == P.OM                                                   # falha fechada: campo inteiro omitido
                m = motivo_i2(t, P.sem_comentarios(t)); omi[m] += 1; exo.setdefault(m, (campo, t))
            elif P.FORMA_DOLAR.findall(si2) != P.FORMA_DOLAR.findall(t) or ''.join(si2.split()) != ''.join(s.split()):
                viol['I2_DIFERE_DE_M2'] += 1; ex.setdefault('I2_DIFERE_DE_M2', (campo, t, s, si2))
        for x in sorted({x for m in ('on', 'off') for x in P.verifica_saida(t, s, m, campo)}):
            viol[x] += 1; ex.setdefault(x, (campo, t, s))
        if P.FORMA_DOLAR.findall(s) != P.FORMA_DOLAR.findall(t): viol['DELIM_PERDIDO'] += 1; ex.setdefault('DELIM_PERDIDO', (campo, t, s))
    P.MUT.clear()
    real = collections.Counter()
    for scs in ('on', 'off'):
        Re = O.lote([(t, c) for c, t, s in masc], scs); Rs = O.lote([(s, c) for c, t, s in masc], scs)
        for (c, t, s), a, b in zip(masc, Re, Rs):
            if isinstance(a, tuple): real['entrada_rejeitada_pelo_servidor:' + scs] += 1; continue
            for f in O.vr(t, s, a, b, scs): real[f + ':' + scs] += 1; ex.setdefault('real_' + f, (c, t, s))
    return est, viol, real, ex, omi, exo

MUTS = [('modelo', ()), ('sem_R4b', ('sem_R4b',)), ('sem_R4c', ('sem_R4c',)), ('sem_R4d', ('sem_R4d',)), ('sem_R4e', ('sem_R4e',)),
        ('sem_R6v', ('sem_R6v',)), ('sem_cont', ('sem_cont',)), ('sem_cont+sem_R4c', ('sem_cont', 'sem_R4c')),
        ('sem_R4b+R4c+R6v(antigo)', ('sem_R4b', 'sem_R4c', 'sem_R6v')),
        ('sem_I2ws', ('sem_I2ws',)), ('sem_I2cr', ('sem_I2cr',))]
L = []; res = {}
for nome, mut in MUTS:
    est, viol, real, ex, omi, exo = roda(mut)
    tot = sum(v for k, v in est.items() if not k.startswith('I2:'))
    L.append(f'{nome}: textos {tot}; regras {dict(sorted(est.items()))}; violações modelo {dict(viol) or 0}; lexer real {dict(real) or 0}')
    if omi: L.append(f'   omissões I2 por motivo: {dict(omi)}')
    for k, v in exo.items(): L.append(f'   exemplo omissão {k}: {v!r}')
    for k, v in list(ex.items())[:4]: L.append(f'   exemplo {k}: {v!r}')
    res[nome] = (est, viol, real)
def violou(n): return bool(res[n][1]) or any(not k.startswith('entrada_rejeitada') for k in res[n][2])
ok = not violou('modelo') and res['modelo'][0].get('R6v', 0) == 0
L.append('MUTANTES: ' + ', '.join(f"{n}={'morto' if violou(n) else 'vivo'}(R6v {res[n][0].get('R6v', 0)}, I2 omitidos {res[n][0].get('I2:OMITIDO_I2', 0)})" for n, m in MUTS[1:]))
L.append('RESULTADO ' + ('OK' if ok else 'FALHA') + ' (modelo sem violação no modelo nem no lexer real; R6v nunca precisou agir)')
print('\n'.join(L))
if len(sys.argv) > 2: open(sys.argv[2], 'w', encoding='utf-8').write('\n'.join(L) + '\n')
sys.exit(0 if ok else 1)

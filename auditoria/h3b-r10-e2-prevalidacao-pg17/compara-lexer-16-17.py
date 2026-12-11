# Pré-validação TA-13, E-3: o lexer REAL do 16.16 e o do 17.6 nos MESMOS textos (os corpora e a semente do diferencial
# da revisão 3, montados uma vez a partir do 16.16, inclusive os catálogos). Para cada texto e sessão compara a
# tokenização real (com os corpos de função varridos de novo), com os códigos de palavra-chave (> 275) reduzidos a 'KW'
# porque a numeração delas muda entre as versões. Esperado congelado: todo texto que muda contém \v.
# Uso: AUD=... E4DIR=... python3 -I -B compara-lexer-16-17.py <n_adversarial> <saida.tsv>
import os, sys, collections
AQUI = os.path.dirname(os.path.abspath(__file__)); R3 = os.path.abspath(os.path.join(AQUI, '..', 'h3b-r10-e2-revisao3'))
NADV, SAI = sys.argv[1], sys.argv[2]
sys.argv = ['diferencial-lexer.py', '4', NADV]; sys.path.insert(0, R3); os.chdir(R3)
g = {'__file__': os.path.join(R3, 'diferencial-lexer.py'), '__name__': 'dl'}
exec(open(g['__file__'], encoding='utf-8').read().split('\nfor scs in')[0], g)     # só as definições e a lista de textos
import oraculo_real as O
itens = g['itens']
def srv(v):
    for k in ('PGHOST', 'PGPORT'): os.environ.pop(k, None)
    if v == '17': os.environ.update({'PGHOST': '/tmp', 'PGPORT': '5437'})
norm = lambda x: ('erro',) if isinstance(x, tuple) else [(a, b, c if c <= 275 else 'KW') for a, b, c, *_ in x]
# refinamento declarado DEPOIS da 1ª execução: o 17 tem palavras-chave novas (ex.: plan, keep, source, path, do
# JSON_TABLE); a mesma palavra sai IDENT (258) no 16 e palavra-chave no 17. É classe gramatical, não fronteira léxica:
# 'palavra' junta IDENT e palavra-chave. Uma mudança só por isso é contada à parte (so_palavra_chave_nova).
pal = lambda x: ('erro',) if isinstance(x, tuple) else [(a, b, 'PALAVRA' if (c == 258 or c > 275) else c) for a, b, c, *_ in x]
novas = collections.Counter()
cont = collections.Counter(); ex = []
for scs in ('on', 'off'):
    for i in range(0, len(itens), 20000):
        bloco = [(t, c) for o, c, t in itens[i:i + 20000]]
        srv('16'); a = O.lote(bloco, scs); srv('17'); b = O.lote(bloco, scs)
        for (orig, campo, t), x, y in zip(itens[i:i + 20000], a, b):
            k = orig.split(':')[0]
            if norm(x) == norm(y): cont[(k, scs, 'igual')] += 1; continue
            vt = '\v' in t
            if not vt and pal(x) == pal(y):
                cont[(k, scs, 'so_palavra_chave_nova')] += 1
                for p, q in zip(x, y):
                    if (p[2] == 258) != (q[2] == 258): novas[p[3].lower()] += 1
                continue
            cont[(k, scs, 'muda_com_vt' if vt else 'MUDA_SEM_VT')] += 1
            if not vt or len(ex) < 8: ex.append((k, scs, 'com \\v' if vt else 'SEM \\v', repr(t[:120])))
srv('16')
L = ['corpus\tsessao\tclasse\ttextos'] + ['\t'.join(k) + f'\t{v}' for k, v in sorted(cont.items())]
sem = sum(v for k, v in cont.items() if k[2] == 'MUDA_SEM_VT')
L += [f'EXEMPLO\t{a}\t{b}\t{c}' for a, b, c, *_ in [(e[0], e[1], e[2] + ' ' + e[3]) for e in ex]]
L.append('PALAVRAS_CHAVE_NOVAS_17\t' + ', '.join(f'{w} ({n})' for w, n in sorted(novas.items())))
L.append(f'TOTAL\t{len(itens)} textos por sessão\tmudam com \\v: {sum(v for k, v in cont.items() if k[2] == "muda_com_vt")}\tmudam SEM \\v: {sem}')
L.append('E3_LEXER_16_17\t-\t-\t' + ('OK' if sem == 0 else 'DIVERGE'))
open(os.path.join(AQUI, SAI), 'w', encoding='utf-8').write('\n'.join(L) + '\n'); print('\n'.join(L)); sys.exit(0 if sem == 0 else 1)

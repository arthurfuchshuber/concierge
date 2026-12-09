# Projeção, sobre o MATERIAL REAL da regressão da E1 (funções, expressões armazenadas e corpus; casos de teste fora),
# do custo das três regras de falha fechada que o desenho da E3 acrescenta (só leitura; lexer da E1 aprovado):
#   G6c  chamada concat/concat_ws/format (qualquer schema) com argumento não constante e literal com fragmento sb_frag;
#   CHD  construtor R1 (jsonb_build_object/json_build_object, set_config) com chave/nome não literal e valor literal;
#   OPQ  EXECUTE com literal (SQL dinâmico opaco) que contém fragmento sb_frag.
# É contagem lexical, não execução da E3. Grava projecao-real-e3.tsv; imprime o resumo.
# Uso (na pasta auditoria/h3b-r10-e3-desenho): PSQL=... python3 projeta-real-e3.py
import collections, re, sys
sys.path.insert(0, '../h3b-r10-e1')
from sombra_comum import roda, linhas
SB = open('../h3b-r10-e1/sombra-e1.sql', encoding='utf-8').read()
REG = open('../h3b-r10-e1/testa-regressao-e1.sql', encoding='utf-8').read()
i = REG.index(SB) + len(SB)
fim = """
select s.id, s.n, s.tipo, s.tok from sb_sig3 s where s.modo = 'on' and s.id not like 'caso:%' order by s.id, s.n;
"""
T = collections.defaultdict(list)
for r in linhas(roda(REG[:i] + fim, 'on')[0]): T[r['id']].append((r['tipo'], r['tok']))
FR = re.search(r'sb_frag\(f\) as \(values(.*?)\)\),\s*sb_frag_comp\(f\) as \(values(.*?)\)\),\s*sb_lit', SB, re.S)
FRAG = re.findall(r"\('([a-z]+)'", FR.group(1) + FR.group(2))
assert len(FRAG) == 30, len(FRAG)
def norm(tok):
    m = re.match(r"^(?:[EeNnBbXx]|[Uu]&)?'(.*)'$", tok, re.S) or re.match(r'^\$[^$]*\$(.*)\$[^$]*\$$', tok, re.S)
    return re.sub('[^a-z0-9]', '', (m.group(1) if m else '').lower())
def frags(tok):
    n = norm(tok); return sorted(f for f in FRAG if f in n or (len(n) >= 3 and n in f))
LIT = ('literal', 'literal_dolar')
def args(toks, k):  # toks[k] == '(' ; devolve lista de argumentos (listas de tokens) e índice do ')'
    d, cur, out = 0, [], []
    for j in range(k + 1, len(toks)):
        t = toks[j][1]
        if t in ('(', '['): d += 1
        elif t in (')', ']'):
            if d == 0: out.append(cur); return out, j
            d -= 1
        if t == ',' and d == 0: out.append(cur); cur = []; continue
        cur.append(toks[j])
    return out, len(toks)
def constante(a):
    for j, (tp, t) in enumerate(a):
        if tp in ('identificador', 'ident_aspas', 'ident_unicode', 'parametro'):
            if t.lower() in ('null', 'true', 'false', 'variadic', 'array'): continue
            if j > 0 and a[j - 1][1] == '::': continue          # tipo do cast
            if j + 1 < len(a) and a[j + 1][1] == '(' and t.lower() == 'chr': continue
            return False
    return True
def trecho(toks, a, b): return ' '.join(t for _, t in toks[a:b + 1])[:200]
res = []
exam = collections.Counter()
for i_, toks in T.items():
    for k, (tp, t) in enumerate(toks):
        nome = t.lower()
        if tp == 'identificador' and nome in ('concat', 'concat_ws', 'format', 'jsonb_build_object', 'json_build_object', 'set_config') and k + 1 < len(toks) and toks[k + 1][1] == '(':
            exam[nome] += 1
        if tp == 'identificador' and nome == 'execute': exam['execute'] += 1
        if tp == 'identificador' and nome in ('concat', 'concat_ws', 'format') and k + 1 < len(toks) and toks[k + 1][1] == '(':
            A, fimk = args(toks, k + 1)
            if all(constante(a) for a in A): continue
            f = sorted({x for a in A for tp2, t2 in a if tp2 in LIT for x in frags(t2)})
            res.append(('G6c' if f else 'G6c_sem_fragmento', i_, nome, '+'.join(f) or '-', trecho(toks, k, fimk)))
        if tp == 'identificador' and nome in ('jsonb_build_object', 'json_build_object', 'set_config') and k + 1 < len(toks) and toks[k + 1][1] == '(':
            A, fimk = args(toks, k + 1)
            pares = [(A[0], A[1])] if nome == 'set_config' and len(A) >= 2 else [(A[j], A[j + 1]) for j in range(0, len(A) - 1, 2)]
            for ch, va in pares:
                ch_lit = len(ch) == 1 and ch[0][0] in LIT
                va_lit = any(tp2 in LIT and norm(t2) != '' for tp2, t2 in va)
                if not ch_lit and va_lit:
                    res.append(('CHD', i_, nome, '-', trecho(toks, k, fimk)))
        if tp == 'identificador' and nome == 'execute':
            j = k + 1; f = set(); tem_lit = False
            while j < len(toks) and toks[j][1] != ';':
                if toks[j][0] in LIT: tem_lit = True; f |= set(frags(toks[j][1]))
                j += 1
            if tem_lit: res.append(('OPQ' if f else 'OPQ_sem_fragmento', i_, nome, '+'.join(sorted(f)) or '-', trecho(toks, k, j)))
with open('projecao-real-e3.tsv', 'w', encoding='utf-8') as w:
    w.write('regra\tid\tfuncao\tfragmentos\ttrecho\n')
    for k in sorted(exam): w.write(f'EXAMINADO\t-\t{k}\t-\t{exam[k]} ocorrências no material real\n')
    for r in sorted(res): w.write('\t'.join(x.replace('\t', ' ').replace('\n', ' ') for x in r) + '\n')
print('entradas de material real:', len(T))
for k in sorted(exam): print(f'examinado {k:20} {exam[k]}')
c = collections.Counter(r[0] for r in res); e = collections.defaultdict(set)
for r in res: e[r[0]].add(r[1])
for k in sorted(c): print(f'{k:20} ocorrências {c[k]:4}  entradas {len(e[k]):4}')

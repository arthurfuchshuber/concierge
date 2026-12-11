# P1 (revisão 3): teste DIFERENCIAL da varredura independente scan_pg3 (pc1r3_ref.py) contra o lexer REAL do servidor
# (core_yylex via oraculo-lexer/pgscan), em standard_conforming_strings on e off. Para cada texto, classifica cada
# caractere como token (T), espaço (W) ou comentário (C) pelos dois lados e compara. O corpo de função (literal dólar
# depois de AS no topo de 'definicao') é varrido de novo nos dois lados. Um literal juntado por continuação é T inteiro
# nos dois lados (o modelo marca o comentário interno como com_cont e a regra R4d omite o campo).
# Corpora: (a) casos congelados de todas as revisões; (b) oráculo v4 (941); (c) catálogos reais dos bancos t3, t9 e
# tpol (políticas, funções, índices, defaults); (d) enumeração exaustiva curta do fuzz anterior; (e) gerador adversarial
# novo com prefixos, continuação, operadores, números, dólar e identificadores.
# Uso: E4DIR=... AUD=... python3 -I -B diferencial-lexer.py <nmax> <n_adversarial> [saida.tsv]
import csv, itertools, os, random, subprocess, sys, collections, json
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI); os.chdir(AQUI)
import pc1r3_ref as P, oraculo_real as O
csv.field_size_limit(10 ** 9)
dec = lambda s: s.replace('{{CR}}', '\r').replace('{{NL}}', '\n')
NMAX = int(sys.argv[1]); NADV = int(sys.argv[2]); SAI = sys.argv[3] if len(sys.argv) > 3 else None

def casos():
    out = []
    for d in ('../h3b-r10-e2-adendo', '.'):
        for f in sorted(os.listdir(d)):
            if not (f.startswith('casos-') and f.endswith('.tsv')) or 'lexico' in f: continue
            for r in csv.DictReader(open(f'{d}/{f}', encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE):
                for col in ('texto', 'candidata', 'entrada'):
                    t = r.get(col)
                    if not t or t in ('-',): continue
                    campo = r.get('campo') if r.get('campo') in P.CAMPOS_SQL else None
                    for c in ([campo] if campo else ['qual', 'definicao']): out.append(('casos:' + f, c, dec(t)))
    return out

def oraculo():
    sys.path.insert(0, os.environ['E4DIR']); _cwd = os.getcwd(); os.chdir(os.environ['E4DIR'])
    _a = sys.argv; sys.argv = [_a[0], os.environ['AUD']]
    import motor_r9_e4 as H
    sys.argv = _a; os.chdir(_cwd)
    return [('oraculo_v4', o['campo'] if o['campo'] in P.CAMPOS_SQL else 'qual', o['entrada']) for o in H.O]

CAT = """
select 'qual', qual from pg_policies where qual is not null
union all select 'with_check', with_check from pg_policies where with_check is not null
union all select 'definicao', pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname not in ('pg_catalog', 'information_schema') and p.prokind in ('f', 'p')
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
union all select 'indexdef', indexdef from pg_indexes where schemaname not in ('pg_catalog', 'information_schema')
union all select 'column_default', pg_get_expr(d.adbin, d.adrelid) from pg_attrdef d
"""
def catalogos():
    out = []
    for db in ('t3', 't9', 'tpol'):
        r = subprocess.run(['runuser', '-u', 'postgres', '--', 'psql', '-X', '-q', '--csv', '-t', '-d', db, '-c', CAT],
                           capture_output=True, text=True, check=True)
        for campo, t in csv.reader(r.stdout.splitlines(True)): out.append((f'catalogo:{db}', campo, t))
    return out

ALF = ['$', 'f', '1', '-', '/', '*', "'", '\n', '\r', ' ', 'a']
def fuzz():
    HDR, FTR = 'CREATE FUNCTION f() RETURNS void LANGUAGE sql AS $function$', '$function$'
    out = []
    for n in range(1, NMAX + 1):
        for p in itertools.product(ALF, repeat=n):
            s = ''.join(p); out += [('fuzz', 'definicao', s), ('fuzz', 'definicao', HDR + s + FTR), ('fuzz', 'qual', s)]
    return out

PECAS = ["'", "''", "'a'", "E'", "e'x\\'y'", "N'n'", "B'01'", "X'1F'", "U&'d\\0061'", 'U&"i"', ' UESCAPE ', "'!'",
         '--', '-- c', '/*', '*/', '/* b */', '\n', '\r\n', '\r', ' ', '\t', '\f', '\v', '$', '$$', '$a$', '$1', 'a$b',
         '"q""--"', '"', 'x', 'AS', ' AS ', '1', '1.5e3', '0x1F', '1_000', '.', '..', '::', '+', '-', '*', '/', '<', '>',
         '=', '!=', '<>', '||', '(', ')', ',', ';', 'á', '\\', 'select ', ' -- é\n']
def adversarial(n, semente=17):
    rnd = random.Random(semente); out = []
    HDR, FTR = 'CREATE FUNCTION f() RETURNS text LANGUAGE sql AS $function$', '$function$'
    for _ in range(n):
        s = ''.join(rnd.choice(PECAS) for _ in range(rnd.randint(1, 14)))
        out += [('adversarial', 'qual', s), ('adversarial', 'definicao', HDR + s + FTR)]
    return out

def modelo(t, campo, scs):
    try: S = P.scan_pg(t, scs, campo)
    except P.ErroVarredura as e: return ('erro', str(e))
    k = ['W' if ch in ' \t\n\r\f\v' else 'X' for ch in t]
    for tipo, a, b in S:
        if tipo == 'com':
            for i in range(a, b):
                if k[i] != 'W': k[i] = 'C'   # espaço dentro de comentário conta como espaço nos dois lados
    for tipo, a, b in S:
        if tipo not in ('com', 'com_cont'):
            for i in range(a, b): k[i] = 'T'
    return k

def compara(itens, scs, res, ex):
    R = O.lote([(t, c) for o, c, t in itens], scs)
    for (orig, campo, t), r in zip(itens, R):
        m = modelo(t, campo, scs)
        if isinstance(r, tuple) and isinstance(m, tuple): cl = 'ambos_erro'
        elif isinstance(r, tuple): cl = 'modelo_aceita_texto_que_o_real_rejeita'
        elif isinstance(m, tuple): cl = 'modelo_rejeita_texto_valido(falha_fechada)'
        else:
            kr = O.classes(t, r)
            cl = 'igual' if kr == m else 'DIVERGE'
            if cl == 'DIVERGE':
                i = next(i for i in range(len(t)) if kr[i] != m[i])
                ex.setdefault((orig.split(':')[0], scs), []).append((campo, t, i, kr[i], m[i]))
        res[(orig.split(':')[0], scs, cl)] += 1

itens = casos() + oraculo() + catalogos() + fuzz() + adversarial(NADV)
itens = list(dict.fromkeys(itens))
res = collections.Counter(); ex = {}
for scs in ('on', 'off'):
    for i in range(0, len(itens), 20000): compara(itens[i:i + 20000], scs, res, ex)
L = ['corpus\tsessao\tclasse\ttextos']
for k, v in sorted(res.items()): L.append('\t'.join(k) + f'\t{v}')
print('\n'.join(L))
for k, v in sorted(ex.items()):
    print(f'DIVERGE {k}: {len(v)}; primeiros:')
    for x in v[:6]: print('   ', repr(x))
ndiv_valido = sum(v for k, v in res.items() if k[2] == 'DIVERGE' and k[0] in ('catalogo', 'oraculo_v4', 'casos'))
print('TOTAL textos', len(itens), 'por sessão; divergências em texto aceito pelos dois lados:',
      sum(v for k, v in res.items() if k[2] == 'DIVERGE'), '(casos/oráculo/catálogos:', ndiv_valido, ')')
if SAI:
    open(SAI, 'w', encoding='utf-8').write('\n'.join(L) + '\n' + ''.join(
        f'#DIVERGE\t{k[0]}\t{k[1]}\t{json.dumps(x, ensure_ascii=False)}\n' for k, v in sorted(ex.items()) for x in v[:50]))

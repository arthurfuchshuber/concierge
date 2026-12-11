# Harness comum da medição da E4 (só leitura, PostgreSQL local): motor r9 EXATO recortado dos 4 blocos, variante com
# passos desligados, oráculo v4 no b0 do mktest9.py (banco t3) e os 4 blocos (banco tpol). Extraído sem mudança de
# lógica de mede-motor-r9-e4.py na revisão corretiva 1, para uso também por mede-pares-e4.py e investiga-encoding-e4.py.
import collections, csv, hashlib, re, sys
sys.dont_write_bytecode = True
sys.path.insert(0, '../h3b-r10-e1')
from sombra_comum import roda, linhas, q
AUD = sys.argv[1]
BANCO_ORACULO = 't3'      # padrão de sombra_comum.roda (E1)
BANCO_BLOCOS = 'tpol'     # banco da R9A com os objetos reais reproduzidos
csv.field_size_limit(10**9)
A_ = '-- ===== MOTOR DE PROTEÇÃO'; Z_ = '-- ===== FIM DO MOTOR ====='
BL = {}
for n in range(1, 5):
    t = open(f'{AUD}/h3b-coleta/bloco{n}.sql', encoding='utf-8').read(); i, j = t.index(A_), t.index(Z_) + len(Z_)
    BL[n] = (t[:i], t[i:j])
MOTOR = BL[4][1]; SHA_MOTOR = hashlib.sha256(MOTOR.encode()).hexdigest()
assert SHA_MOTOR.startswith('43502ea5') and all(BL[n][1] == MOTOR for n in BL)
# passos e grupos (classificação proposta; a medição não muda a classificação, só a documenta)
P = MOTOR[MOTOR.index('passos(modo, n, passo'):MOTOR.index('cadeia as (')]
PAS, com = [], []
for l in P.split('\n'):
    s = l.strip()
    if s.startswith('--'): com.append(s[2:].strip()); continue
    m = re.match(r"\('(texto|sql)', (\d+), '([^']*)'", s)
    if m: PAS.append((m.group(1), int(m.group(2)), m.group(3), ' '.join(com))); com = []
SQLP = [(n, nome, d) for mo, n, nome, d in PAS if mo == 'sql']
assert len(PAS) == 127 and len(SQLP) == 65
CONT = {'M1', 'M1b', 'M2', 'M3a', 'M3b', 'M3c', 'M4', 'M5e', 'S6a', 'M6b', 'M7', 'S8', 'S8b', 'S8c', 'S8d', 'S8e', 'S8f', 'S8u'}
SEMEQ = {'S5t', 'S5f', 'S5x', 'S5e', 'S5w', 'S5c', 'S5c2', 'S5p3', 'S5d'}
SUB = {'S5v': 'R2 (+R8)', 'S5k': 'R5', 'S5i': 'R3', 'S5r': 'R2', 'S5p1': 'R1', 'S5p2a': 'R1', 'S5p2b': 'R6', 'S5p2c (revisão 9)': 'R3'}
def grupo(nome):
    if nome in CONT: return 'CONTEUDO'
    if nome in SEMEQ: return 'SEM_EQUIVALENTE'
    if nome.startswith('PK'): return 'PROPAGACAO'
    return 'ESTRUTURAL'
def subst(nome):
    if nome.startswith('PK'): return 'R8'
    if nome.startswith('S5g'): return 'R4'
    return SUB.get(nome, '-')
REM = [(n, nome) for n, nome, d in SQLP if grupo(nome) in ('ESTRUTURAL', 'PROPAGACAO')]
assert len(REM) == 38 and sum(grupo(x) == 'ESTRUTURAL' for _, x in REM) == 22
RESID = MOTOR[MOTOR.index('residuos(modo, n, padrao, flags) as (values'):MOTOR.index('verificacao as (')].rstrip().rstrip(',')
NRES = collections.Counter(m for m in re.findall(r"^\s*\('(texto|sql)', \d+", RESID, re.M)); assert NRES['sql'] == 33 and NRES['texto'] == 28
CHAMADA = 'regexp_replace(k.txt, p.padrao, p.substituicao, p.flags)'; assert MOTOR.count(CHAMADA) == 1
def variante(excl):
    if not excl: return MOTOR
    return MOTOR.replace(CHAMADA, f"case when p.modo = 'sql' and p.n in ({','.join(map(str, excl))}) then k.txt else {CHAMADA} end")
FIM = """
,
sb4_disp as (
  select k.id, k.caminho, string_agg(k.n::text, ',' order by k.n) as d
  from cadeia k join cadeia k0 on k0.id = k.id and k0.caminho = k.caminho and k0.n = k.n - 1
  where k.txt is distinct from k0.txt group by k.id, k.caminho
),
sb4_ult as (select distinct on (k.id, k.caminho) k.id, k.caminho, k.txt from cadeia k order by k.id, k.caminho, k.n desc),
sb4_res as (
  select m.id, m.caminho, string_agg(r.n::text, ',' order by r.n) as h
  from mascarados m join residuos r on r.modo = m.modo and regexp_like(m.mascarado, r.padrao, r.flags)
  group by m.id, m.caminho
)
select m.id, array_to_string(m.caminho, '.') as caminho, m.modo, m.campo_sql, coalesce(m.motivo_modo_texto, '') as motivo,
       m.todos_literais, coalesce(d.d, '') as disparos, u.txt is distinct from m.mascarado as final_alterou,
       coalesce(rs.h, '') as residuos, s.texto_seguro, m.original
from mascarados m join seguros s on s.id = m.id and s.caminho = m.caminho
left join sb4_disp d on d.id = m.id and d.caminho = m.caminho
left join sb4_ult u on u.id = m.id and u.caminho = m.caminho
left join sb4_res rs on rs.id = m.id and rs.caminho = m.caminho
order by 1, 2;
"""
TRACO = """
select k.id, k.n, k.txt from cadeia k join cadeia k0 on k0.id = k.id and k0.caminho = k.caminho and k0.n = k.n - 1
where k.modo = 'sql' and k.txt is distinct from k0.txt order by 1, 2;
"""
O = list(csv.DictReader(open(f'{AUD}/h3b-r10-desenho-v4/oraculo-r10-v4.tsv', newline='', encoding='utf-8'), delimiter='\t'))
OM = {o['chave']: o for o in O}
def pre(lote):
    vals = ',\n'.join('(' + ', '.join(q(x) for x in (o['chave'], o['campo'], o['coluna'], o['entrada'])) + ')' for o in lote)
    return f"""with recursive casos(chave, campo, coluna, entrada) as (values
{vals}
),
b0 as (
  select c.chave as id,
         case when c.coluna = '' then jsonb_build_object(c.campo, c.entrada)
              else jsonb_build_object('column_name', c.coluna, c.campo, c.entrada) end as resultado
  from casos c
),
"""
LOTE = 60
LOTES = [O[i:i + LOTE] for i in range(0, len(O), LOTE)]
from concurrent.futures import ThreadPoolExecutor
POOL = ThreadPoolExecutor(4)
def oraculo(excl=(), scs='on', fim=FIM, chaves=None):
    # desligar um passo só muda a saída dos textos em que ele disparou: a ablação roda só nesses registros
    base = O if chaves is None else [o for o in O if o['chave'] in chaves]
    lotes = [base[i:i + LOTE] for i in range(0, len(base), LOTE)]
    return [r for rs in POOL.map(lambda l: linhas(roda(pre(l) + variante(excl) + fim, scs)[0]), lotes) for r in rs]
def blocos(excl=(), scs='on', banco=BANCO_BLOCOS, fim=None):
    def um(n):
        rs = linhas(roda(BL[n][0] + variante(excl) + (fim or FIM), scs, banco=banco)[0])
        for r in rs: r['bloco'] = str(n)
        return rs
    return [r for rs in POOL.map(um, list(BL)) for r in rs]
def so(rs): return {(r.get('bloco', ''), r['id'], r['caminho']): r for r in rs}
def itens(s): return [x for x in (s or '').split('||') if x]

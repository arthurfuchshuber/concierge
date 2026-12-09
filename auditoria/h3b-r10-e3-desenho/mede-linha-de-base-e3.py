# Linha de base dos casos propostos da E3 (só leitura, PostgreSQL local): o que a E1 APROVADA (sombra, inalterada) e o
# motor EXATO da R9 (trecho do bloco4 de ba9ee85, o mesmo usado na linha de base do v3) fazem hoje com cada entrada.
# NÃO testa a E3 (não existe código da E3). Serve para: (1) conferir as premissas da matriz sobre a E1; (2) projetar
# as diferenças "R9 × E3 proposta" (sai/fica) que a E3 terá de explicar.
# Uso (na pasta auditoria/h3b-r10-e3-desenho): PSQL=... python3 mede-linha-de-base-e3.py <AUD = auditoria/ de 2e59ed3>
import ast, csv, hashlib, sys
sys.path.insert(0, '../h3b-r10-e1')
from sombra_comum import consulta, roda, linhas, q
AUD = sys.argv[1]
csv.field_size_limit(10**9)
M = list(csv.DictReader(open('matriz-e3-proposta.tsv', encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
PUB = {}
for r in csv.DictReader(open(f'{AUD}/h3b-coleta/resultado-execucao-on.csv', encoding='utf-8', newline='')):
    PUB.setdefault(r['id'] + '#' + r['grupo'], []).append(r)
def candidata(m):
    c = m['candidata']
    if c.startswith('R9:'):
        p = PUB.get(c[3:], [])
        assert len(p) == 1, c
        return p[0]['obtido']
    return ast.literal_eval(c)
SB = open('../h3b-r10-e1/sombra-e1.sql', encoding='utf-8').read()
fim = """select r.id, r.decisao, r.portoes,
  exists (select 1 from sb_seg_din g where g.id = r.id and g.modo = 'on') as dinamico,
  exists (select 1 from sb_seg_din g where g.id = r.id and g.modo = 'off') as dinamico_off
from sb_resultado r order by r.id"""
ent = [(m['id'], m['entrada'], candidata(m), ast.literal_eval(m['modo_residual'])) for m in M]
E1 = {s: {r['id']: r for r in linhas(roda(consulta(ent, SB, fim), s)[0])} for s in ('on', 'off')}
# motor r9 exato (mesmo recorte do mkbase-r10-v3.py)
A = "-- ===== MOTOR DE PROTEÇÃO"; Z = "-- ===== FIM DO MOTOR ====="
t = open(f'{AUD}/h3b-r10-desenho-v3/motores/bloco4-r9.sql', encoding='utf-8').read(); MOTOR = t[t.index(A):t.index(Z) + len(Z)]
vals = ",\n".join("(%s, %s)" % (q(m['id']), q(m['entrada'])) for m in M)
sql = f"""with recursive casos(id, entrada) as (values
{vals}
),
b0 as (select c.id, jsonb_build_object('definicao', c.entrada) as resultado from casos c),
{MOTOR}
select c.id, p.doc ->> 'definicao' as obtido from casos c join protegido p on p.id = c.id order by c.id;
"""
R9 = {s: {r['id']: r['obtido'] for r in linhas(roda(sql, s)[0])} for s in ('on', 'off')}
def classe(ent, obt):
    if obt is None: return 'NULA'
    if obt == ent: return 'INALTERADO'
    if obt.startswith('[omitido: '): return 'OMITIDO'
    return 'MASCARADO'
H = ['id', 'componente', 'e1_decisao', 'e1_portoes_on', 'e1_portoes_off', 'e1_segmento_leitura_on', 'e1_segmento_leitura_off', 'r9_classe', 'r9_on_igual_off', 'r9_obtido',
     'e3_esperado', 'e3_motivo', 'r9_x_e3']
w = open('linha-de-base-e3.tsv', 'w', encoding='utf-8')
w.write('# motor r9 SHA-256 ' + hashlib.sha256(MOTOR.encode()).hexdigest() + ' (recorte de h3b-r10-desenho-v3/motores/bloco4-r9.sql)\n')
w.write('\t'.join(H) + '\n')
from collections import Counter
cont = Counter()
for m in M:
    i = m['id']; e = E1['on'][i]; ro = R9['on'].get(i); c = classe(m['entrada'], ro)
    d = 'IGUAL' if c == m['esperado_campo'] else f"{c}→{m['esperado_campo']}"
    cont[d] += 1
    row = [i, m['componente'], e['decisao'], e['portoes'] or '-', E1['off'][i]['portoes'] or '-', e['dinamico'], e['dinamico_off'], c, str(ro == R9['off'].get(i)).lower(),
           (ro or '').replace('\t', '\\t').replace('\n', '\\n'), m['esperado_campo'], m['motivo'], d]
    w.write('\t'.join(row) + '\n')
w.close()
print('motor_sha256', hashlib.sha256(MOTOR.encode()).hexdigest())
for k, v in sorted(cont.items()): print(f'{k:24} {v}')

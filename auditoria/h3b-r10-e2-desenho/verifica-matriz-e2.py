# Verificador de CONSISTÊNCIA da matriz proposta da E2. NÃO testa comportamento da E2: o código da E2 não existe.
# Para cada caso, executa a conferência indicada na coluna `conferencia` (quando há uma executável hoje):
#   PG_VALOR           o valor esperado é o que o PostgreSQL local devolve para a expressão (DEC/DOBRA)
#   PG_REJEITA         o PostgreSQL recusa o literal
#   PG_TIPO_BIT        pg_typeof é bit (B''/X'' não são texto)
#   E1_G5_E_PG_ACEITA  o PostgreSQL aceita e a sombra E1 aprovada aciona G5 (a proteção continua)
#   E1_G5              a sombra E1 aprovada aciona G5 em "select <entrada>" (a anotação da E2 não libera nada)
#   V3_NOME            o nome está em nomes-r10-v3.tsv e a classe é a mesma (se não estiver: sem conferência)
#   E1_LEX             o alvo aparece (ou não, se NAO_IDENTIFICADOR) como token identificador/literal no lexer da E1
#   E1_SEGMENTO_DINAMICO  a E1 aprovada acha segmento com concatenação dinâmica na entrada (o caso exercita o G6)
#   PUBLICADO          entrada/candidata iguais às publicadas da R9 (resultado-execucao-on.csv)
#   FORMA              NAO_DOBRAVEL: tem variável, format, NULL, ou o PostgreSQL falha
#   NENHUMA            sem conferência executável antes da implementação
# Grava resultado-verificacao-e2.tsv (um resultado por caso e conferência) e imprime o resumo por componente.
# Uso (na pasta auditoria/h3b-r10-e2-desenho): PSQL=... python3 verifica-matriz-e2.py <AUD = auditoria/ de 2e59ed3>
import collections, csv, json, os, shlex, subprocess, sys
sys.path.insert(0, '../h3b-r10-e1')
from sombra_comum import consulta, roda, linhas
AUD = sys.argv[1]
psql = shlex.split(os.environ.get('PSQL', 'psql'))
M = list(csv.DictReader(open('matriz-e2-proposta.tsv', encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
SB = open('../h3b-r10-e1/sombra-e1.sql', encoding='utf-8').read()
def pg(sql, scs='on'):
    env = dict(os.environ, PGOPTIONS=f'-c default_transaction_read_only=on -c standard_conforming_strings={scs}')
    r = subprocess.run(psql + ['-X', '-q', '-At', '-d', 't3', '-c', sql], capture_output=True, text=True, env=env)
    return (r.returncode == 0, r.stdout[:-1] if r.stdout.endswith('\n') else r.stdout)
V3 = {r['nome']: r['classe_esperada'] for r in csv.DictReader(open(f'{AUD}/h3b-r10-desenho-v3/nomes-r10-v3.tsv', encoding='utf-8'), delimiter='\t')}
pub = {x['entrada']: x['obtido'] for x in csv.DictReader(open(f'{AUD}/h3b-coleta/resultado-execucao-on.csv', encoding='utf-8'))}
# sombra E1 aprovada: tokens, G5 e segmentos dinâmicos, numa consulta só
ent = []
for m in M:
    e = m['entrada'] if m['componente'] in ('POS', 'DIN') else 'select ' + m['entrada']
    ent.append((m['id'], e, None, 'sql'))
fim = """select r.id, r.portoes,
  (select string_agg(t.tipo || chr(31) || t.tok, chr(30) order by t.n) from sb_tok t where t.id = r.id and t.modo = 'on'
     and t.tipo in ('identificador', 'ident_aspas', 'ident_unicode', 'literal')) as toks,
  exists (select 1 from sb_seg_din g where g.id = r.id and g.modo = 'on') as dinamico
from sb_resultado r order by r.id"""
E1 = {r['id']: r for r in linhas(roda(consulta(ent, SB, fim), 'on')[0])}
res = []
def regista(m, conf, ok, nota=''):
    res.append((m['id'], m['componente'], conf, 'OK' if ok is True else 'FALHA' if ok is False else 'SEM_CONFERENCIA', nota))
for m in M:
    comp, esp, e1 = m['componente'], m['esperado'], E1[m['id']]
    for conf in m['conferencia'].split('+'):
        if conf == 'PG_VALOR':
            scs = m['contexto'].split('=')[1] if m['contexto'].startswith('scs=') else 'on'
            a, v = pg(f"select to_json(({m['entrada']})::text)", scs); regista(m, conf, a and json.loads(v) == json.loads(esp))
        elif conf == 'PG_REJEITA': regista(m, conf, not pg(f"select {m['entrada']}", m['contexto'].split('=')[1])[0])
        elif conf == 'PG_TIPO_BIT': regista(m, conf, pg(f"select pg_typeof({m['entrada']})")[1] == 'bit')
        elif conf == 'E1_G5_E_PG_ACEITA': regista(m, conf, pg(f"select {m['entrada']}")[0] and 'G5' in e1['portoes'].split(','))
        elif conf == 'E1_G5': regista(m, conf, 'G5' in e1['portoes'].split(','))
        elif conf == 'V3_NOME?':
            if m['entrada'] in V3: regista(m, 'V3_NOME', V3[m['entrada']] == esp)
            else: regista(m, 'NENHUMA', None, 'nome novo (não está no v3)')
        elif conf == 'E1_LEX':
            toks = [x.split(chr(31), 1) for x in (e1['toks'] or '').split(chr(30)) if x]
            alvo = m['contexto']
            norm = lambda tp, tk: tk.lower() if tp == 'identificador' else tk
            achou = any(norm(tp, tk) == (alvo.lower() if not alvo.startswith(('"', "'", 'U&')) else alvo) for tp, tk in toks)
            regista(m, conf, (not achou) if esp == 'NAO_IDENTIFICADOR' else achou)
        elif conf == 'E1_SEGMENTO_DINAMICO': regista(m, conf, e1['dinamico'] == 't')
        elif conf == 'PUBLICADO':
            if comp == 'DIN': regista(m, conf, m['entrada'] in pub or any(m['entrada'] in k for k in pub))
            else:
                cand = m['contexto'][len('candidata='):]
                regista(m, conf, pub.get(m['entrada']) == cand or any(cand in v for v in pub.values()))
        elif conf == 'FORMA':
            e = m['entrada']; a, v = pg(f'select {e}')
            regista(m, conf, (' v ' in f' {e} '.replace('(', ' ').replace(')', ' ')) or 'format(' in e or 'NULL' in e or not a or v == '')
        else: regista(m, 'NENHUMA', None)
# conferências globais
glob = [('ids únicos', len({m['id'] for m in M}) == len(M)), ('codificação do banco local = UTF8', pg('show server_encoding')[1] == 'UTF8'),
        ('4 FN da revisão E1 presentes (DIN)', all(any(('FN ' + k) in m['justificativa'] for m in M) for k in ('C03', 'C24', 'C06', 'C11'))),
        ('5 conflitos do G6 presentes (DIN)', all(any(('conflito G6 ' + k) in m['justificativa'] for m in M) for k in ('C07', 'C17', 'T18', 'F05', 'R30')))]
open('resultado-verificacao-e2.tsv', 'w', encoding='utf-8').write(
    'id\tcomponente\tconferencia\tresultado\tnota\n' + ''.join('\t'.join(r) + '\n' for r in res))
por = collections.defaultdict(collections.Counter); casos = collections.Counter(m['componente'] for m in M)
com_conf = collections.defaultdict(set)
for i, comp, conf, r, _ in res:
    por[comp][r] += 1
    if r != 'SEM_CONFERENCIA': com_conf[comp].add(i)
print('Testes de comportamento da E2 executados: 0 (código da E2 inexistente; todos pendentes).')
print('componente  casos_especificados  casos_com_conferencia_executavel  conferencias_OK  FALHA  casos_sem_conferencia')
for comp in sorted(casos):
    print(f"{comp:10s}  {casos[comp]:19d}  {len(com_conf[comp]):32d}  {por[comp]['OK']:15d}  {por[comp]['FALHA']:5d}  {casos[comp] - len(com_conf[comp]):21d}")
tot_ok = sum(p['OK'] for p in por.values()); tot_f = sum(p['FALHA'] for p in por.values())
print(f"TOTAL       {len(M):19d}  {sum(len(v) for v in com_conf.values()):32d}  {tot_ok:15d}  {tot_f:5d}  {len(M) - sum(len(v) for v in com_conf.values()):21d}")
for n, ok in glob: print(('OK    ' if ok else 'FALHA ') + n)
fal = [r for r in res if r[3] == 'FALHA'] + [n for n, ok in glob if not ok]
for f in fal: print('FALHA', f)
sys.exit(1 if fal else 0)

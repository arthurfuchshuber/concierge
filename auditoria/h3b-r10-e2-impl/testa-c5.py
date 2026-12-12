# L1.1 · C5: testa o ALIN da revisão 3 (R-ALIN-19 integrada) escrito em SQL na sb2_anot (sombra-e2-impl.base.sql,
# derivado de h3b-r10-e2/sombra-e2.base.sql, que fica intacto), em cada sessão (standard_conforming_strings on e off) e
# nas duas leituras léxicas (modo on/off da E1), no servidor de PGHOST/PGPORT. Autor: Claude (NÃO independente).
# Só leitura nos bancos. Modelo de referência = h3b-r10-e2-revisao3/alin_ref3.py (sha256 b46eb9b9…), com a contagem de
# literais (§2.4, inalterada) tirada da própria execução SQL (ordinais entre os literais do original); divergência de
# lexer (número de literais do original diferente entre a E1 SQL e o lexer do modelo) é listada à parte, como REF-PC1R-01.
#   T13  casos congelados do ALIN: 41 de casos-alin-propostos (9d1e54d) + 14 de casos-alin-consolidados (af6f3f8), com o
#        supersede da revisão 1, 61 AL-R1 (6ae7340), 36 AL-R2 (976429c) e 12 AL3 (cc9221c) = 164 casos x 2 leituras:
#        classe/valor/motivo do SQL = esperado congelado vigente e = modelo; 0 R9_COBRE onde o esperado não é R9_COBRE.
#   T14  pares reais anotados (os mesmos de valida-ref-alin3.py): 298 casos da E2, 7 complementares, 106 casos da E1,
#        regressão 1.949, blocos 1–4 em tpol: SQL = modelo; classes e transições 9124ecb -> C5 listadas.
#   T15  modo sombra: sb_resultado, sb_diag e toda anotação da sb2_anot que não é ALIN iguais byte a byte entre
#        h3b-r10-e2/sombra-e2.sql (9124ecb, aprovada) e a sombra gerada de sombra-e2-impl.base.sql, nas mesmas populações.
#   Tempos: cada população com as duas sombras (uma execução; TA-12 é medido na integrada).
# A sombra é gerada pelo gerador congelado h3b-r10-e2/gera-sombra-e2.py (leitura estática CE14 incluída), sem arquivo
# novo fora da lista fechada: o .sql gerado vai só para a pasta de brutos (sha256 no resumo).
# Saídas brutas em brutos/<UTC>-c5-<servidor>/ (stdout do psql em bytes), resumo.json, SHA256SUMS sobre o conteúdo
# descomprimido, gzip -9 -n.
# Uso: AUD=... PSQL="runuser -u postgres -- psql" [PGHOST=/tmp PGPORT=5437] python3 -I -B testa-c5.py
import collections, csv, hashlib, importlib.util, io, json, os, re, shlex, subprocess, sys, tempfile, time
AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.join(AQUI, '..'); E2 = os.path.join(RAIZ, 'h3b-r10-e2'); E1 = os.path.join(RAIZ, 'h3b-r10-e1')
R3 = os.path.join(RAIZ, 'h3b-r10-e2-revisao3'); ADE = os.path.join(RAIZ, 'h3b-r10-e2-adendo')
AUD = os.environ['AUD']
sha = lambda b: hashlib.sha256(b).hexdigest()
BASES = {os.path.join(E2, 'sombra-e2.base.sql'): '3d00d5465d2e53b27e79e13699b9cbd70c6c4f436eed21e66b80736d2fb79735',
         os.path.join(E1, 'sombra-e1.sql'): '6771ac7d0195f650f053dfcace22e48c359e4117b4d92d0a067bd1476a50cb7f',
         os.path.join(R3, 'alin_ref3.py'): 'b46eb9b9e74a9a730281af86dd1038e8dab7d2af347e4a2b0ab1dfdcdfef43c9'}
for p, h in BASES.items(): assert sha(open(p, 'rb').read()) == h, 'base alterada: ' + p
sys.path.insert(0, E2); sys.path.insert(1, R3); sys.path.insert(2, E1)
import alin_ref3 as A                                   # noqa: E402
from sombra_comum import consulta                       # noqa: E402  (E1 aprovada)
spec = importlib.util.spec_from_file_location('gs', os.path.join(E2, 'gera-sombra-e2.py')); GS = importlib.util.module_from_spec(spec); spec.loader.exec_module(GS)
spec = importlib.util.spec_from_file_location('ti', os.path.join(E2, 'testa-e1-inalterada-e2.py')); TI = importlib.util.module_from_spec(spec); spec.loader.exec_module(TI)
PSQL = shlex.split(os.environ.get('PSQL', 'psql'))
csv.field_size_limit(10**9)
SB0 = open(os.path.join(E2, 'sombra-e2.sql'), encoding='utf-8').read()          # 9124ecb (aprovada, intacta)
BASE = open(os.path.join(AQUI, 'sombra-e2-impl.base.sql'), encoding='utf-8').read()
SB1, _, ACHADOS = GS.gera(BASE)                                                     # CE14 dentro de gera()
SB1_SHA = sha(SB1.encode())
SB_E1 = open(os.path.join(E1, 'sombra-e1.sql'), encoding='utf-8').read()
src = open(os.path.join(E1, 'mede-blocos-e1.py'), encoding='utf-8').read(); i = src.index('FOLHAS = """') + len('FOLHAS = """'); FOLHAS = src[i:src.index('"""', i)]

def roda(sql, scs, banco='t3'):
    d = tempfile.mkdtemp(); os.chmod(d, 0o755); p = os.path.join(d, 'q.sql')
    open(p, 'w', encoding='utf-8').write(sql); os.chmod(p, 0o644)
    env = dict(os.environ, PGOPTIONS=f'-c default_transaction_read_only=on -c standard_conforming_strings={scs} -c jit=off')
    t0 = time.perf_counter()
    r = subprocess.run(PSQL + ['-X', '-q', '--csv', '-v', 'ON_ERROR_STOP=1', '-d', banco, '-f', p], capture_output=True, env=env)
    if r.returncode != 0: raise RuntimeError(r.stderr.decode('utf-8', 'replace')[:3000])
    return r.stdout, time.perf_counter() - t0
def linhas(b): return list(csv.DictReader(io.StringIO(b.decode('utf-8'), newline='')))

EXP = """select a.id, a.modo, a.classe, coalesce(a.motivo, '') as motivo, coalesce(a.n_lit::text, '') as n_lit,
       coalesce(a.n_cob::text, '') as n_cob, coalesce(l.lits::text, '[]') as lits, coalesce(k.cont::text, '[]') as cont,
       (select coalesce(x.valor, '') || '|' || x.classe || '|' || x.evidencia::text from sb2_anot x
         where x.componente = 'ALIN' and x.id = a.id and x.evidencia ->> 'leitura' = a.modo) as anot
from sb2_alin a
left join (select t.id, t.modo, jsonb_agg(t.n order by t.n) as lits from sb_tok t where t.tipo in ('literal', 'literal_dolar')
           group by t.id, t.modo) l on l.id = a.id and l.modo = a.modo
left join (select k.id, k.modo, jsonb_agg(k.n order by k.n) as cont from sb2_alcont k group by k.id, k.modo) k
  on k.id = a.id and k.modo = a.modo
order by a.id, a.modo"""
ANT = """select a.id, a.evidencia ->> 'leitura' as modo, a.classe, coalesce(a.evidencia ->> 'motivo', '') as motivo,
       coalesce(a.valor, '') as valor
from sb2_anot a where a.componente = 'ALIN' order by 1, 2"""
INV = """select 'R' as t, row_to_json(r)::text as l from sb_resultado r
union all select 'D', row_to_json(d)::text from sb_diag d
union all select 'A', row_to_json(a)::text from sb2_anot a where a.componente <> 'ALIN'
order by 1, 2"""

def fmt(a):
    if a[0] == 'SEM_ANOTACAO': return 'SEM_ANOTACAO'
    return a[0] + (f' {a[1]}' if a[0] == 'INDETERMINADO' else f' {a[3]}/{a[2]}')
def fmt_sql(r):
    return r['classe'] + (f" {r['motivo']}" if r['classe'] == 'INDETERMINADO' else f" {r['n_cob']}/{r['n_lit']}")

def compara(R, texto):
    """R: linhas do EXP; texto(id) -> (texto, candidata). Devolve {(id, modo): (sql, modelo|LEXER_DIVERGE)}."""
    out = {}
    for r in R:
        t, c = texto[r['id']]; m = r['modo']
        s = fmt_sql(r)
        lits = json.loads(r['lits']); cont = set(json.loads(r['cont']))
        if len(lits) != sum(1 for x in A.lex(t, m) if x[0] == 'lit'):
            out[(r['id'], m)] = (s, 'LEXER_DIVERGE'); continue
        K = {j for j, n in enumerate(lits) if n in cont}
        out[(r['id'], m)] = (s, fmt(A.avalia(t, c, m, K=K)))
        # anotação publicada = sb2_alin (valor n_cob/n_lit, classe, motivo e leitura na evidência)
        v, cl, ev = r['anot'].split('|', 2); ev = json.loads(ev)
        if not (cl == r['classe'] and (ev.get('motivo') or '') == r['motivo'] and v == (f"{r['n_cob']}/{r['n_lit']}" if r['n_lit'] else '')):
            out[(r['id'], m)] = (s, 'ANOTACAO_INCOERENTE')
    return out

# ---------------- populações ----------------
def casos164():
    src = open(os.path.join(ADE, 'verifica-casos-revisao2.py'), encoding='utf-8').read()
    src = src[:src.index('# P1')]                       # só a carga dos 152 casos (116 da revisão 1 + 36 AL-R2)
    G = {'__file__': os.path.join(ADE, 'verifica-casos-revisao2.py'), '__name__': 'carga'}
    exec(compile(src, 'verifica-casos-revisao2.py', 'exec'), G)
    C = list(G['casos'])
    dec = lambda s: s.replace('{{CR}}', '\r').replace('{{NL}}', '\n').replace('{{U+00A0}}', '\xa0')
    for r in csv.DictReader(open(os.path.join(R3, 'casos-revisao3.tsv'), encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE):
        if r['grupo'] != 'AL3': continue
        e = r['esperado_estado'] + ('' if r['esperado_regra'] in ('-', '') else ' ' + r['esperado_regra'])
        C.append((r['id'], 'casos-revisao3.tsv', dec(r['texto']), dec(r['candidata']), {'on': e, 'off': e}))
    assert len(C) == 164, len(C)
    return C
def esperado_ok(sq, e, arq):
    if arq != 'casos-revisao3.tsv': return sq == e
    # AL3 (verifica-casos-revisao3.py): só classe e motivo
    return sq.split(' ')[0] == e.split(' ')[0] and (not sq.startswith('INDETERMINADO') or sq == e)

def ld(p): return list(csv.DictReader(open(p, encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
nc = lambda c: None if c in ('-', 'NULL') else c
def populacoes():
    """(nome, montador(sombra, final) -> sql, banco, textos {id: (texto, candidata)})."""
    P = []
    for nome, arq in (('casos298', 'textos-e2.tsv'), ('complementares', 'casos-complementares-e2.tsv')):
        ent = [(t['id'], t['texto'], nc(t['candidata']), 'sql') for t in ld(os.path.join(E2, arq))]
        P.append((nome, (lambda ent: lambda sb, fim: consulta(ent, sb, fim))(ent), 't3', {i: (t, c) for i, t, c, _ in ent}))
    for nome, arq in (('casos106_e1', 'testa-casos-e1.sql'), ('regressao1949', 'testa-regressao-e1.sql')):
        pre = TI.troca(arq, SB_E1, SB0)
        P.append((nome, (lambda pre: lambda sb, fim: pre + sb + '\n' + fim + ';\n')(pre), 't3', None))
    for n in (1, 2, 3, 4):
        b = open(os.path.join(AUD, 'h3b-coleta', f'bloco{n}.sql'), encoding='utf-8').read(); j = b.index('-- ===== MOTOR DE PROTEÇÃO')
        P.append((f'bloco{n}', (lambda pre: lambda sb, fim: pre + FOLHAS + sb + '\n' + fim + ';\n')(b[:j]), 'tpol', None))
    return P
TXT = """select e.id, e.texto, e.candidata, e.candidata is null as cnull from sb_ent e order by e.id"""

def main():
    srv = int(linhas(roda("select current_setting('server_version_num') as v", 'on')[0])[0]['v'])
    tag = {160016: '16.16', 170006: '17.6'}[srv]
    dst = os.path.join(AQUI, 'brutos', time.strftime('%Y%m%d-%H%M', time.gmtime()) + f'-c5-{tag}'); os.makedirs(dst)
    def W(nome, dado):
        open(os.path.join(dst, nome), 'wb' if isinstance(dado, bytes) else 'w', **({} if isinstance(dado, bytes) else {'encoding': 'utf-8'})).write(dado)
    W('sombra-e2-impl.sql', SB1)
    H = lambda p: sha(open(os.path.join(AQUI, p), 'rb').read())
    res = {'servidor': tag, 'server_version_num': srv,
           'sha256': {p: H(p) for p in ('sombra-e2-impl.base.sql', 'testa-c5.py')},
           'sha256_sombra_gerada': SB1_SHA, 'sha256_sombra_9124ecb': sha(SB0.encode()),
           'leitura_estatica_ce14': [f'{t}@{l}' for t, l, _ in ACHADOS],
           'bases': {os.path.relpath(p, RAIZ): h for p, h in BASES.items()}, 'T13': {}, 'T14': {}, 'T15': {}, 'tempos_s': {}}
    C = casos164(); texto = {i: (t, c) for i, _, t, c, _ in C}
    ent = [(i, t, c, 'sql') for i, _, t, c, _ in C]
    pops = populacoes()
    for scs in ('on', 'off'):
        # T13
        b, dt = roda(consulta(ent, SB1, EXP), scs); W(f'T13-{scs}.csv', b)
        cmp_ = compara(linhas(b), texto)
        cnt = collections.Counter(); falhas = []
        for i, arq, t, c, esp in C:
            for m in ('on', 'off'):
                sq, mo = cmp_.get((i, m), ('SEM_ANOTACAO', 'SEM_ANOTACAO'))
                e = esp[m]; ok_e = esperado_ok(sq, e, arq); ok_m = sq == mo
                cnt['linhas'] += 1; cnt['igual_esperado'] += ok_e; cnt['igual_modelo'] += ok_m
                cnt['falso_r9_cobre'] += sq.startswith('R9_COBRE') and not e.startswith('R9_COBRE')
                cnt['classe_' + sq.split(' ')[0]] += 1
                if not (ok_e and ok_m): falhas.append([i, arq, m, e, sq, mo])
        res['T13'][scs] = {'contagem': dict(cnt), 'falhas': falhas, 'tempo_s': round(dt, 2)}
        print('T13', scs, dict(cnt), len(falhas), flush=True)
        # T14 e T15
        res['T14'][scs] = {}; res['T15'][scs] = {}; res['tempos_s'][scs] = {}
        for nome, monta, banco, tx in pops:
            b1, t1 = roda(monta(SB1, EXP), scs, banco); W(f'T14-{nome}-{scs}-c5.csv', b1)
            b0, t0 = roda(monta(SB0, ANT), scs, banco); W(f'T14-{nome}-{scs}-9124ecb.csv', b0)
            if tx is None:
                bt, _ = roda(monta(SB1, TXT), scs, banco)
                tx = {r['id']: (r['texto'], None if r['cnull'] == 't' else r['candidata']) for r in linhas(bt)}
            R1 = linhas(b1); cmp_ = compara(R1, tx)
            ant = {(r['id'], r['modo']): r['classe'] + (f" {r['motivo']}" if r['classe'] == 'INDETERMINADO' else f" {r['valor']}") for r in linhas(b0)}
            cnt = collections.Counter(); difs = []; trans = collections.Counter()
            for k, (sq, mo) in sorted(cmp_.items()):
                cnt['anotacoes'] += 1; cnt['classe_' + sq.split(' ')[0]] += 1
                if mo == 'LEXER_DIVERGE': cnt['lexer_diverge'] += 1; difs.append([k[0], k[1], sq, mo]); continue
                if sq != mo: cnt['difere_modelo'] += 1; difs.append([k[0], k[1], sq, mo])
                a = ant.get(k, 'SEM_ANOTACAO')
                if a != sq: trans[f"{a.split(' ')[0]} {a.split(' ')[1] if a.startswith('INDETERMINADO') else ''}".strip() + ' -> ' + (sq if sq.startswith('INDETERMINADO') else sq.split(' ')[0])] += 1
                cnt['r9_cobre_novo'] += sq.startswith('R9_COBRE') and not a.startswith('R9_COBRE')
            cnt['so_na_9124ecb'] = len(set(ant) - set(cmp_))
            res['T14'][scs][nome] = {'contagem': dict(cnt), 'divergencias': difs, 'transicoes_9124ecb_para_c5': dict(trans)}
            i0, ti0 = roda(monta(SB0, INV), scs, banco); i1, ti1 = roda(monta(SB1, INV), scs, banco)
            W(f'T15-{nome}-{scs}.sha256', f'{sha(i0)}  9124ecb\n{sha(i1)}  c5\n')
            res['T15'][scs][nome] = {'linhas': i0.count(b'\n') - 1, 'iguais': i0 == i1}
            res['tempos_s'][scs][nome] = {'9124ecb_inv': round(ti0, 2), 'c5_inv': round(ti1, 2), 'c5_exp': round(t1, 2)}
            print('T14/T15', scs, nome, dict(cnt), res['T15'][scs][nome], flush=True)
    ok = (all(not v['falhas'] and v['contagem']['falso_r9_cobre'] == 0 for v in res['T13'].values())
          and all(x['contagem'].get('difere_modelo', 0) == 0 and x['contagem'].get('so_na_9124ecb', 0) == 0
                  and x['contagem'].get('lexer_diverge', 0) == 0 for v in res['T14'].values() for x in v.values())
          and all(x['iguais'] for v in res['T15'].values() for x in v.values()))
    res['RESULTADO'] = 'APROVADO' if ok else 'REPROVADO'
    W('resumo.json', json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True, default=str))
    hs = sorted((f, sha(open(os.path.join(dst, f), 'rb').read())) for f in os.listdir(dst))
    W('SHA256SUMS', ''.join(f'{h}  {f}\n' for f, h in hs))
    subprocess.run(['gzip', '-9', '-n'] + [os.path.join(dst, f) for f, _ in hs if f.endswith('.csv') or f.endswith('.sql')], check=True)
    print(dst, res['RESULTADO'])
    return 0 if ok else 1

if __name__ == '__main__':
    sys.exit(main())

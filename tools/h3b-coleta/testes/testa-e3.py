# Testes da E3 do R10 em sombra (tools/h3b-coleta/h3b-r10-e3), bateria do G4 (critérios CE3-1..13 do desenho
# congelado 228521c3). Só leitura nos bancos: toda execução usa default_transaction_read_only=on.
# Os insumos congelados NÃO são copiados para cá: são lidos por git, nos commits fixos de CONGELAMENTO-E3.tsv.
#
#   R  reprodução: SHA256SUMS; gerador regenera sombra-e3.base.sql e sombra-e3.sql byte a byte; sombra-e3.sql começa
#      pela sombra-e2-impl.sql aprovada; insumos do congelamento com o SHA-256 registrado; E1/E2/R9/ferramenta byte a
#      byte iguais à main 3272ff30 (exceto sombra.py, README.md, SHA256SUMS e a pasta nova h3b-r10-e3/) (A7);
#      sombra.py monta (E1+E2) igual ao da main byte a byte.
#   M  matriz (CE3-2/4/5): 99 casos × PG 16/17 × sessão on/off; classe, motivos, G6 e decisão por literal (errata
#      versionada ERRATA-LITERAIS-E3.tsv, sem editar a matriz congelada); 6 injeções (AN01–03, K20, K24, K25);
#      sessão on = sessão off byte a byte.
#   A  alinhamento (E3.5): a cópia sb3a_* com a candidata da entrada no lugar da projeção dá o MESMO resultado do [A]
#      original (sb2_alin) em todos os casos (matriz com candidata e regressão de 1.949 entradas com candidata).
#   O  oráculo em sombra (CE3-9, CE3-8, CE3-7): medida A (188 R9A/R10, avaliador C2 da v5), medida B (747 da
#      regressão do oráculo, composta com a R9 publicada), material real (529 expressões, 217 funções, 440 corpus).
#   E  E1/E2/R9 inalteradas (CE3-1): saída da E1 (sb_resultado, sb_diag) e da E2 (sb2_anot) byte a byte iguais com
#      sombra-e2-impl.sql e com sombra-e3.sql nos 106 casos da E1 e nas 1.949 entradas da regressão; R9 isolada ×
#      R9 seguida da sombra E3 (mesma transação) nos 4 blocos, bancos tpol e t9.
#   F  fuzz (CE3-11/10): ≥ 10.000 entradas por codificação (UTF8 t3, LATIN1 tl1, SQL_ASCII tpol; PG 16.16), itens da
#      E2 dentro de estruturas aninhadas; 0 erro do PostgreSQL; uma decisão por entrada; sessão on = off.
#   D  desempenho (CE3-13): monta-e3 por bloco (tpol), PG 16/17, mediana de 3; < 30 s por bloco; razão sobre a R9
#      registrada sem limiar.
#   X  mutação (CE3-12): os 51 mutantes de MUTANTES-E3.tsv aplicados ao gerador (cópia temporária); MORTO quando
#      algum caso matador muda em relação à linha de base.
#
# Uso: PSQL="runuser -u postgres -- psql" python3 -I -B testa-e3.py --repo <clone com as branches de auditoria>
#      --saida <pasta> [--so R,M,A,O,E,F,D,X]   (grava MATRIZ-TESTES-E3.tsv e RESUMO-E3.json; saída 0 = tudo atendido)
import argparse, ast, collections, csv, hashlib, importlib.util, io, json, os, random, re, shlex, shutil, statistics, \
    subprocess, sys, tempfile, time

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
E3D = os.path.join(RAIZ, 'h3b-r10-e3')
sys.path.insert(0, RAIZ)
import sombra as S  # noqa: E402

csv.field_size_limit(10 ** 9)
SERVIDORES = {'16': {'socket': '/var/run/postgresql', 'porta': 5432}, '17': {'socket': '/tmp', 'porta': 5437}}
MAIN = '3272ff30f6975ba77911b6edb04e6da452e2a843'
DES = '228521c31d578fd068a1c7d521942c4c4e17a892'
AUD = '2e59ed365ae8903511dedf1c12f0c7e789bd721d'
SHA_E2 = 'a82848db5553d1b46bd0e9472291e71bc49131760fecda352eaa93b8a8f6c47b'
PERMITIDOS = {'sombra.py', 'README.md', 'SHA256SUMS'}
sha = lambda b: hashlib.sha256(b if isinstance(b, bytes) else b.encode()).hexdigest()

ap = argparse.ArgumentParser()
ap.add_argument('--repo', required=True)
ap.add_argument('--saida', required=True)
ap.add_argument('--so', default='R,M,A,O,E,F,D,X')
ap.add_argument('--fuzz', type=int, default=10000)
ap.add_argument('--e-servidores', default='16,17')  # teste E (identidade E1/E2): permite rodar um servidor por vez
A = ap.parse_args()
PSQL = shlex.split(os.environ.get('PSQL', 'psql'))
SO = set(A.so.split(','))
os.makedirs(A.saida, exist_ok=True)
TMP = tempfile.mkdtemp(prefix='h3b-e3-'); os.chmod(TMP, 0o755)
MATRIZ = []
RESUMO = {}


def git(commit, caminho):
    return subprocess.run(['git', '-C', A.repo, 'show', f'{commit}:{caminho}'], check=True, capture_output=True).stdout


def tsv(b):
    t = b.decode('utf-8')
    return list(csv.DictReader((l for l in io.StringIO(t, newline='') if not l.startswith('# ')), delimiter='\t',
                               quoting=csv.QUOTE_NONE))


def reg(teste, caso, classe, valor, detalhe=''):
    MATRIZ.append((teste, caso, classe, str(valor), str(detalhe)))
    print(f'{teste}\t{caso}\t{classe}\t{valor}\t{str(detalhe)[:400]}', flush=True)


def arq(nome, texto):
    p = os.path.join(TMP, nome); open(p, 'w', encoding='utf-8').write(texto); os.chmod(p, 0o644); return p


def psql(srv, banco, arquivos, scs='on', fmt='at', um=False, opc=''):
    s = SERVIDORES[srv]
    env = dict(os.environ, PGOPTIONS=f'-c default_transaction_read_only=on -c standard_conforming_strings={scs} -c jit=off '
                                     f'-c statement_timeout=900000 {opc}'.rstrip(), PGAPPNAME='h3b-e3')
    cmd = PSQL + ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-h', s['socket'], '-p', str(s['porta']), '-d', banco]
    cmd += ['--csv'] if fmt == 'csv' else ['-A', '-t']
    if um: cmd += ['-1']
    for a in arquivos: cmd += ['-f', a]
    t0 = time.perf_counter(); r = subprocess.run(cmd, capture_output=True, env=env); dt = time.perf_counter() - t0
    return r.returncode, r.stdout, r.stderr.decode('utf-8', 'replace'), dt


def qlit(x):
    if x is None: return 'null::text'
    return "E'" + x.replace('\\', '\\\\').replace("'", "\\'") + "'"


def consulta(ents, sombra_sql, final):
    vals = ',\n'.join('(' + ', '.join([qlit(i), qlit(t), qlit(c), qlit(m)]) + ')' for i, t, c, m in ents)
    return (f'with recursive entradas_sombra(id, texto, candidata, modo_residual) as (values\n{vals}\n),\n'
            f'{sombra_sql}\n{final};\n')


def roda(ents, sombra_sql, final, srv='16', scs='on', banco='t3'):
    p = arq(f'q-{len(MATRIZ)}-{time.monotonic_ns()}.sql', consulta(ents, sombra_sql, final))
    rc, out, err, dt = psql(srv, banco, [p], scs)
    os.remove(p)
    if rc: raise RuntimeError(f'psql rc={rc}: {err[:1500]}')
    return [json.loads(l) for l in out.decode('utf-8', 'surrogateescape').splitlines() if l.strip()], dt


def lotes(ents, n):
    for i in range(0, len(ents), n): yield ents[i:i + n]


SOMBRA_E3 = open(os.path.join(E3D, 'sombra-e3.sql'), encoding='utf-8').read()
SOMBRA_E2 = S.sombra()
# saída por campo: decisão combinada + decisões por literal das duas leituras (para conferir literal, on/off e mutantes)
FIM_CAMPO = """select jsonb_build_object('id', c.id, 'e1', c.decisao_e1, 'dr', c.decisao_regras, 'de', c.decisao_e3,
  'mot', c.motivos, 'mr', c.motivos_regras, 'proj', c.texto_proj, 'g6', c.g6,
  'lit', (select coalesce(jsonb_agg(jsonb_build_array(s.tok, l.dec -> (s.k::text)) order by s.k), '[]'::jsonb)
          from sb_sig3 s join sb3_l l on l.id = s.id and l.modo = s.modo
          where s.id = c.id and s.modo = 'on' and s.tipo in ('literal', 'literal_dolar')),
  'don', (select l.dec from sb3_l l where l.id = c.id and l.modo = 'on'),
  'doff', (select l.dec from sb3_l l where l.id = c.id and l.modo = 'off'))::text
from sb3_campo c order by c.id collate "C\""""


# ------------------------------------------------------------------ insumos congelados
def insumos():
    cong = tsv(open(os.path.join(E3D, 'CONGELAMENTO-E3.tsv'), 'rb').read())
    return {c['artefato']: c for c in cong}


def matriz():
    return tsv(git(DES, 'auditoria/h3b-r10-e3-desenho/matriz-e3-proposta.tsv'))


def publicado():
    pub = collections.defaultdict(list)
    for r in csv.DictReader(io.StringIO(git(AUD, 'auditoria/h3b-coleta/resultado-execucao-on.csv').decode('utf-8'), newline='')):
        pub[r['id'] + '#' + r['grupo']].append(r)
    return pub


def entradas_matriz(M, pub):
    out = []
    for m in M:
        c = m['candidata']
        cand = pub[c[3:]][0]['obtido'] if c.startswith('R9:') else ast.literal_eval(c)
        out.append(('M:' + m['id'], m['entrada'], cand, ast.literal_eval(m['modo_residual'])))
    return out


def v5():
    p = arq('oraculo_c2_v5.py', git(AUD, 'auditoria/h3b-r10-desenho-v5/oraculo_c2_v5.py').decode('utf-8'))
    spec = importlib.util.spec_from_file_location('oraculo_c2_v5', p)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m


def regressao_1949():
    """entradas_sombra da regressão da E1 (testa-regressao-e1.sql congelado no desenho): 1.949 entradas"""
    reg_sql = git(DES, 'auditoria/h3b-r10-e1/testa-regressao-e1.sql').decode('utf-8')
    i = reg_sql.index('entradas_sombra(')
    j = reg_sql.index('\n),\n', i)
    corpo = reg_sql[reg_sql.index('(values', i) + len('(values'):j]
    return corpo  # VALUES (id, texto, candidata, modo_residual) em SQL


# ------------------------------------------------------------------ injeções (E3.8) por substituição de texto
def injeta(sql, i, t):
    q = "'" + i.replace("'", "''") + "'"
    anot = ("sb3_anot as (select a.id, a.componente, a.alvo, a.posicao, a.valor, a.classe, a.evidencia from sb2_anot a)")
    if t.startswith('avaliação do detector residual devolve NULL'):
        a = "'G8' = any(string_to_array(r.portoes, ',')) as vest"
        b = f"case when r.id = {q} then null else 'G8' = any(string_to_array(r.portoes, ',')) end as vest"
    elif t.startswith('montagem da E3 devolve projeção vazia') or t.startswith('montagem da E3 devolve NULL'):
        a = "sb3_projf as (select p.id, p.texto_proj as texto from sb3_proj0 p)"
        v = "''" if 'vazia' in t else 'null'
        b = f"sb3_projf as (select p.id, case when p.id = {q} then {v} else p.texto_proj end as texto from sb3_proj0 p)"
    elif t.startswith('anotação [N] do alvo api_key removida'):
        a = anot; b = anot[:-1] + f" where not (a.id = {q} and a.componente = 'NOME' and a.alvo = 'api_key'))"
    elif t.startswith('anotação [P] aponta para posição sem token'):
        a = anot
        b = ("sb3_anot as (select a.id, a.componente, a.alvo, a.posicao, a.valor, a.classe, "
             f"case when a.id = {q} and a.componente = 'PAPEL' and (a.evidencia ->> 'k')::int = (select min((z.evidencia ->> 'k')::int) "
             "from sb2_anot z where z.id = a.id and z.componente = 'PAPEL' and z.evidencia ->> 'leitura' = a.evidencia ->> 'leitura') "
             "then jsonb_set(a.evidencia, '{k}', '999') else a.evidencia end from sb2_anot a)")
    elif t.startswith('duas anotações [P] para name'):
        a = anot
        b = anot[:-1] + (" union all select a.id, a.componente, a.alvo, a.posicao, a.valor, 'VALOR', a.evidencia from sb2_anot a "
                         f"where a.id = {q} and a.componente = 'PAPEL' and a.alvo = 'name' and a.evidencia ->> 'leitura' = 'off')")
    else:
        raise ValueError(t)
    assert sql.count(a) == 1, a
    return sql.replace(a, b)


def roda_matriz(sombra_sql, srv, scs, M, ents, pub=None):
    inj = {('M:' + m['id']): m['injecao'] for m in M if m['injecao'] != '-'}
    base = [e for e in ents if e[0] not in inj]
    out, dt = roda(base, sombra_sql, FIM_CAMPO, srv, scs) if base else ([], 0.0)
    for e in ents:
        if e[0] in inj:
            o, d = roda([e], injeta(sombra_sql, e[0], inj[e[0]]), FIM_CAMPO, srv, scs); out += o; dt += d
    return {r['id']: r for r in out}, dt


# ------------------------------------------------------------------ critérios da matriz
def errata():
    E = {}
    for r in tsv(open(os.path.join(E3D, 'ERRATA-LITERAIS-E3.tsv'), 'rb').read()):
        E[(r['id'], r['literal'])] = (r['esperado_corrigido'])
    return E


def confere_caso(m, r, ERR):
    """(ok_classe, ok_motivo, ok_g6, ok_literais, detalhe)"""
    g8 = m['componente'] == 'G8'
    dec = r['de'] if g8 else r['dr']
    mot = (r['mot'] if g8 else r['mr']) or ''
    mots = [x for x in mot.split(';') if x]
    exp_m = re.findall(r'(G\d+c?:?[a-z_]*|E2:[a-z_]+|candidata_omitida)', m['motivo'])
    ok_c = dec == m['esperado_campo']
    ok_m = all(any(x == e or x.startswith(e) for x in mots) for e in exp_m) if dec == 'OMITIDO' else True
    if m['g6'] == 'CEDE': ok_g = any(x.endswith(':cede') for x in mots)
    elif m['g6'] == 'MANTEM': ok_g = any(x.endswith(':mantem') or x == 'G6c:sql_dinamico_opaco' for x in mots)
    else: ok_g = True
    det = []
    ok_l = True
    if m['literais'] not in ('-', '') and not g8:
        tr = collections.defaultdict(list)
        for tok, d in r['lit']: tr[tok].append(d)
        for part in re.split(r';\s*(?=(?:E?\'|instrução|segmento|todos|sem))', m['literais']):
            mm = re.match(r"^((?:E?'(?:[^']|'')*'(?:,\s*)?)+)=(MASCARAR|PRESERVAR|G9)(?:\(([^)]*)\))?", part.strip())
            if not mm: continue
            for t in re.findall(r"E?'(?:[^']|'')*'", mm.group(1)):
                exp, ev = mm.group(2), mm.group(3) or ''
                if (m['id'], t) in ERR:
                    exp, ev = re.match(r'^(MASCARAR|PRESERVAR|G9)(?:\(([^)]*)\))?$', ERR[(m['id'], t)]).groups(); ev = ev or ''
                got = tr.get(t)
                if not got: ok_l = False; det.append(f'{t}:nao_encontrado'); continue
                g = got[0]
                if exp == 'G9':
                    ok = dec == 'OMITIDO' and any(x.startswith('G9') for x in mots)
                elif exp == 'MASCARAR':  # a regra entre parênteses na matriz é descritiva ("R1 herdado+R8"): confere a decisão
                    ok = g is not None and g[0] == 'MASCARAR'
                else:
                    ok = g is not None and g[0] == 'PRESERVAR' and ev[:1] in g[2]
                if not ok: ok_l = False; det.append(f'{t}: esperado {exp}({ev}) obtido {g}')
    return ok_c, ok_m, ok_g, ok_l, '; '.join(det)


# ------------------------------------------------------------------ R
def teste_r():
    somas = [l for l in open(os.path.join(RAIZ, 'SHA256SUMS'), encoding='utf-8').read().split('\n') if l]
    ruins = [n for h, n in (l.split('  ', 1) for l in somas) if sha(open(os.path.join(RAIZ, n), 'rb').read()) != h]
    listados = {l.split('  ', 1)[1] for l in somas}
    presentes = {os.path.relpath(os.path.join(d, f), RAIZ) for d, _, fs in os.walk(RAIZ) for f in fs
                 if '__pycache__' not in d and f != 'SHA256SUMS'}
    reg('R', 'SHA256SUMS', 'ATENDIDO' if not ruins and listados == presentes else 'NAO_ATENDIDO', f'{len(listados)} arquivos',
        f'divergentes={ruins}; fora={sorted(presentes - listados)}; ausentes={sorted(listados - presentes)}')
    c = os.path.join(TMP, 'copia'); shutil.copytree(RAIZ, c, ignore=shutil.ignore_patterns('__pycache__', 'testes'))
    r = subprocess.run([sys.executable, '-I', '-B', 'gera-sombra-e3.py', '/dev/null', os.path.join(TMP, 'x.sql')],
                       cwd=os.path.join(c, 'h3b-r10-e3'), capture_output=True, text=True,
                       env=dict(os.environ, PYTHONDONTWRITEBYTECODE='1'))
    r2 = subprocess.run([sys.executable, '-I', '-B', 'gera-sombra-e3.py', os.path.join(TMP, 'b.sql'), os.path.join(TMP, 'y.sql')],
                        cwd=os.path.join(c, 'h3b-r10-e3'), capture_output=True, text=True,
                        env=dict(os.environ, PYTHONDONTWRITEBYTECODE='1', PYTHONHASHSEED='12345'))
    for nome, ger in (('sombra-e3.sql', 'y.sql'), ('sombra-e3.base.sql', 'b.sql')):
        a = open(os.path.join(E3D, nome), 'rb').read()
        b = open(os.path.join(TMP, ger), 'rb').read() if r2.returncode == 0 else b''
        reg('R', f'regenera {nome}', 'ATENDIDO' if r.returncode == 0 and a == b else 'NAO_ATENDIDO', sha(b)[:16], r2.stderr[-300:])
    e2 = open(os.path.join(RAIZ, 'h3b-r10-e2', 'sombra-e2-impl.sql'), encoding='utf-8').read()
    reg('R', 'sombra-e3.sql começa pela E2 aprovada', 'ATENDIDO' if sha(e2) == SHA_E2 and SOMBRA_E3.startswith(e2.rstrip('\n'))
        else 'NAO_ATENDIDO', sha(e2)[:16])
    for nome, c0 in insumos().items():
        h = sha(git(c0['commit'], c0['caminho']))
        reg('R', f'insumo {nome}', 'ATENDIDO' if h == c0['sha256'] else 'NAO_ATENDIDO', h[:16], c0['commit'][:8])
    # A7: tudo o que já existia na main fica byte a byte igual, exceto os 3 permitidos
    ls = subprocess.run(['git', '-C', A.repo, 'ls-tree', '-r', '--name-only', MAIN, 'tools/h3b-coleta/'], check=True,
                        capture_output=True, text=True).stdout.split()
    dif = [p for p in ls if os.path.relpath(p, 'tools/h3b-coleta') not in PERMITIDOS
           and git(MAIN, p) != open(os.path.join(RAIZ, os.path.relpath(p, 'tools/h3b-coleta')), 'rb').read()]
    reg('R', 'E1/E2/R9/ferramenta = main 3272ff30 (A7)', 'ATENDIDO' if not dif and ls else 'NAO_ATENDIDO', f'{len(ls)} arquivos', dif)
    spec = importlib.util.spec_from_file_location('sombra_main', arq('sombra_main.py', git(MAIN, 'tools/h3b-coleta/sombra.py').decode()))
    sm = importlib.util.module_from_spec(spec); sm.__file__ = os.path.join(RAIZ, 'sombra.py'); spec.loader.exec_module(sm)
    sm.AQUI = RAIZ; sm.R9 = os.path.join(RAIZ, 'h3b-coleta'); sm.SOMBRA = os.path.join(RAIZ, 'h3b-r10-e2', 'sombra-e2-impl.sql')
    iguais = all(sm.envolve(sm.monta(n)) == S.envolve(S.monta(n)) for n in (1, 2, 3, 4))
    reg('R', 'sombra.py monta (E1+E2) = main', 'ATENDIDO' if iguais else 'NAO_ATENDIDO', '4 blocos')


# ------------------------------------------------------------------ M
def teste_m():
    M = matriz(); pub = publicado(); ents = entradas_matriz(M, pub); ERR = errata()
    res = {}
    for srv in ('16', '17'):
        for scs in ('on', 'off'):
            out, dt = roda_matriz(SOMBRA_E3, srv, scs, M, ents)
            res[(srv, scs)] = out
            cont = collections.Counter(); falhas = []
            for m in M:
                r = out.get('M:' + m['id'])
                if r is None: cont['sem_saida'] += 1; falhas.append(m['id']); continue
                ok = confere_caso(m, r, ERR)
                cont['classe'] += ok[0]; cont['motivo'] += ok[1]; cont['g6'] += ok[2]; cont['literais'] += ok[3]
                if not all(ok[:4]): falhas.append((m['id'], ok))
            reg('M', f'matriz 99 PG{srv} sessão {scs}', 'ATENDIDO' if not falhas else 'NAO_ATENDIDO',
                f"classe {cont['classe']}/99 motivo {cont['motivo']}/99 g6 {cont['g6']}/99 literais {cont['literais']}/99 ({dt:.1f} s)", falhas[:10])
        a, b = res[(srv, 'on')], res[(srv, 'off')]
        reg('M', f'PG{srv} sessão on = off', 'ATENDIDO' if a == b else 'NAO_ATENDIDO', sum(a[k] == b.get(k) for k in a))
    a, b = res[('16', 'on')], res[('17', 'on')]
    reg('M', 'PG16 = PG17', 'ATENDIDO' if a == b else 'NAO_ATENDIDO', sum(a[k] == b.get(k) for k in a))
    inj = [m for m in M if m['injecao'] != '-']
    reg('M', '6 injeções fecham em OMITIDO', 'ATENDIDO' if all(res[k]['M:' + m['id']]['de' if m['componente'] == 'G8' else 'dr'] == 'OMITIDO'
                                                          for k in res for m in inj) and len(inj) == 6 else 'NAO_ATENDIDO', len(inj))
    RESUMO['matriz_base'] = {f'{k[0]}-{k[1]}': v for k, v in res.items()}


# ------------------------------------------------------------------ A
ALIN_CMP = """select jsonb_build_object('id', coalesce(o.id, c.id), 'modo', coalesce(o.modo, c.modo), 'o', to_jsonb(o), 'c', to_jsonb(c))::text
from sb2_alin o full join sb3a_alin c on c.id = o.id and c.modo = o.modo order by 1"""


def sb3a_com_candidata(sql):
    a = ("sb3c_ent as (\n  select p.id, p.texto, p.texto is not null and octet_length(p.texto) <= (select l.max_octetos from sb_lim l) as lexavel\n"
         "  from sb3_proj p where p.cede\n)")
    b = ("sb3c_ent as (\n  select e.id, e.candidata as texto, e.candidata is not null and octet_length(e.candidata) <= (select l.max_octetos from sb_lim l) as lexavel\n"
         "  from sb_ent e\n)")
    assert sql.count(a) == 1
    return sql.replace(a, b)


def teste_a():
    M = matriz(); pub = publicado()
    ents = [e for e in entradas_matriz(M, pub) if e[2] is not None]
    sq = sb3a_com_candidata(SOMBRA_E3)
    for srv in ('16', '17'):
        out, dt = roda(ents, sq, ALIN_CMP, srv)
        dif = [r['id'] + ':' + r['modo'] for r in out if r['o'] != r['c']]
        reg('A', f'sb3a = [A] original, matriz com candidata PG{srv}', 'ATENDIDO' if not dif and out else 'NAO_ATENDIDO',
            f'{len(out)} (campo×leitura)', dif[:10])
    corpo = regressao_1949()
    fim = ALIN_CMP
    for srv in ('16',):
        sql = f'with recursive entradas_sombra(id, texto, candidata, modo_residual) as (values{corpo}\n),\n{sq}\n{fim};\n'
        p = arq('a1949.sql', sql)
        rc, o, err, dt = psql(srv, 't3', [p])
        if rc: reg('A', f'sb3a = [A] original, regressão 1.949 PG{srv}', 'NAO_ATENDIDO', 'erro', err[:300]); continue
        out = [json.loads(l) for l in o.decode().splitlines() if l.strip()]
        dif = [r['id'] + ':' + r['modo'] for r in out if r['o'] != r['c']]
        reg('A', f'sb3a = [A] original, regressão 1.949 PG{srv}', 'ATENDIDO' if not dif and out else 'NAO_ATENDIDO',
            f'{len(out)} (campo×leitura), {dt:.0f} s', dif[:10])


# ------------------------------------------------------------------ O
def obtido(o, r):
    dec = r['dr']
    if dec == 'OMITIDO': return '[omitido: ' + r['mr'] + ']'
    if dec == 'INALTERADO': return o['entrada']
    return r['proj']


def teste_o():
    V5 = v5()
    OR = list(csv.DictReader(io.StringIO(git(AUD, 'auditoria/h3b-r10-desenho-v4/oraculo-r10-v4.tsv').decode('utf-8'), newline=''), delimiter='\t'))
    ents = [('O:' + o['chave'], o['entrada'], None, 'sql' if o['campo'] in ('definicao', 'qual', 'with_check', 'column_default')
             else o['modo_esperado'] or 'texto') for o in OR]
    out = {}
    for lt in lotes(ents, 300):
        o, _ = roda(lt, SOMBRA_E3, FIM_CAMPO); out.update({r['id']: r for r in o})
    # medida A
    cont = collections.Counter(); perdas = []
    for o in OR:
        if o['conjunto'] == 'regressao': continue
        r = out['O:' + o['chave']]
        ok, cl, m = V5.avalia(o, obtido(o, r), r['dr'] == 'INALTERADO', '')
        cont[ok] += 1; cont['vazamento'] += 'segredo_presente' in m
        if not ok: perdas.append((o['chave'], r['dr'], m))
    reg('O', 'medida A (188 R9A/R10, C2 v5)', 'ATENDIDO' if cont[True] == 186 and cont['vazamento'] == 0
        and sorted(p[0] for p in perdas) == ['R10V03', 'R10V05'] else 'NAO_ATENDIDO', f'{cont[True]}/{cont[True] + cont[False]}, vazamento {cont["vazamento"]}', perdas)
    # medida B (composta com a R9 publicada, CE3-9 interpretação aprovada)
    pub = {k: v[0] for k, v in publicado().items()}
    cont = collections.Counter(); falhas = []
    for o in OR:
        if o['conjunto'] != 'regressao': continue
        r = out['O:' + o['chave']]; p = pub.get(o['id'] + '#' + o['grupo'])
        dr = r['dr']
        if o['campo'] not in ('definicao', 'qual', 'with_check', 'column_default', 'indexdef'): dr = 'INALTERADO'
        if dr == 'INALTERADO': ob = p['obtido']; integ = ob == o['entrada']; mo = p['modo_obtido']
        else: ob = obtido(o, dict(r, dr=dr)); integ = False; mo = o['modo_esperado'] or ''
        ok, cl, m = V5.avalia(o, ob, integ, mo)
        cont[ok] += 1; cont['vazamento'] += 'segredo_presente' in m
        if not ok: falhas.append(o['chave'])
    reg('O', 'medida B (747, composta)', 'ATENDIDO' if cont[True] == 701 and cont['vazamento'] == 0 else 'NAO_ATENDIDO',
        f'{cont[True]}/{cont[True] + cont[False]}, vazamento {cont["vazamento"]}', sorted(falhas))
    RESUMO['medida_b_reprovados'] = sorted(falhas)
    # material real (CE3-7)
    corpo = regressao_1949()
    sql = f'with recursive entradas_sombra(id, texto, candidata, modo_residual) as (values{corpo}\n),\n{SOMBRA_E3}\n{FIM_CAMPO};\n'
    rc, o, err, dt = psql('16', 't3', [arq('o1949.sql', sql)])
    if rc: reg('O', 'material real (CE3-7)', 'NAO_ATENDIDO', 'erro', err[:300]); return
    rr = [json.loads(l) for l in o.decode().splitlines() if l.strip()]
    for pre in ('armazenada', 'funcao', 'corpus'):
        c = collections.Counter(r['dr'] for r in rr if r['id'].startswith(pre + ':'))
        reg('O', f'material real {pre}', 'REGISTRO', dict(c), [r['id'] for r in rr if r['id'].startswith(pre + ':') and r['dr'] != 'INALTERADO'])
    c = collections.Counter(r['dr'] for r in rr if r['id'].startswith('armazenada:'))
    reg('O', 'CE3-7 expressões armazenadas sem omissão nem máscara nova', 'ATENDIDO' if c == collections.Counter({'INALTERADO': 529}) else 'NAO_ATENDIDO', dict(c))
    RESUMO['material_real_s'] = round(dt, 1)


# ------------------------------------------------------------------ E
FIM_E1E2 = """select z::text from (
  select 'R' as t, r.id, row_to_json(r)::text as d from sb_resultado r
  union all select 'D', d.id, row_to_json(d)::text from sb_diag d
  union all select 'A', a.id, row_to_json(a)::text from sb2_anot a) z
order by z.t, z.id collate "C", z.d collate "C\""""


def teste_e():
    casos = []
    for nome in ('casos-e1.jsonl', 'casos-e1-aud1.jsonl', 'casos-e1-compl.jsonl'):
        c0 = insumos_e1().get(nome)
        for l in git(c0[0], c0[1]).decode('utf-8').splitlines():
            if l.strip():
                j = json.loads(l); casos.append(('caso:' + j['id'], j['texto'], j.get('candidata'), j.get('modo_residual', 'sql')))
    corpo = regressao_1949()
    # PG 17.6: a E2 aprovada tem a regressão de desempenho homologada na L2.10 (antes da DIN; ~20x o PG16, passa do
    # statement_timeout de 900 s já nos 106 casos). Só neste teste de identidade o PG17 roda com enable_nestloop=off
    # (intervenção I03 da L2.10, que traz o 17 ao tempo do 16); a saída comparada é a mesma consulta ordenada, então o
    # plano não muda o resultado, e o hash tem de bater com o do PG16. A ferramenta (sombra.py) não muda nada disso.
    for srv in A.e_servidores.split(','):
        opc = '-c enable_nestloop=off' if srv == '17' else ''
        for scs in ('on', 'off'):
            hs = []
            for sb in (SOMBRA_E2, SOMBRA_E3):
                o1, _ = roda_txt(casos, sb, FIM_E1E2, srv, scs, opc)
                sql = f'with recursive entradas_sombra(id, texto, candidata, modo_residual) as (values{corpo}\n),\n{sb}\n{FIM_E1E2};\n'
                rc, o2, err, dt = psql(srv, 't3', [arq('e1949.sql', sql)], scs, opc=opc)
                if rc: raise RuntimeError(err[:500])
                hs.append((sha(o1), sha(o2)))
            reg('E', f'E1+E2 com sombra-e3 = com sombra-e2 (106 casos, 1.949) PG{srv} {scs}{" (enable_nestloop=off)" if opc else ""}',
                'ATENDIDO' if hs[0] == hs[1] else 'NAO_ATENDIDO', f'{hs[0][0][:12]} {hs[0][1][:12]}', hs[1])
    for srv in ('16', '17'):
        for banco in ('tpol', 't9'):
            for scs in ('on', 'off'):
                for n in (1, 2, 3, 4):
                    r9 = arq('r9.sql', S.bloco(n))
                    sb = arq('sb.sql', S.envolve(S.monta_e3(n)))
                    _, a1, e1, _ = psql(srv, banco, [r9], scs, fmt='csv')
                    _, b1, e2, _ = psql(srv, banco, [r9, sb], scs, fmt='csv')
                    _, a2, e3, _ = psql(srv, banco, [r9], scs, fmt='csv')
                    cond = a1 == a2
                    ok = cond and b1.startswith(a1)
                    reg('E', f'R9 bloco{n} isolada × R9 + sombra E3 {banco} PG{srv} {scs}',
                        'ATENDIDO' if ok else ('INCONCLUSIVO' if not cond else 'NAO_ATENDIDO'), sha(a1)[:12], (e1 + e2 + e3)[:200])


def roda_txt(ents, sombra_sql, final, srv, scs, opc=''):
    p = arq('t.sql', consulta(ents, sombra_sql, final))
    rc, out, err, dt = psql(srv, 't3', [p], scs, opc=opc)
    if rc: raise RuntimeError(err[:800])
    return out, dt


def insumos_e1():
    # casos da E1 (conjuntos-regressao-e3.tsv, local BRANCH = branch da E1 aprovada 65cc4213)
    return {n: ('65cc4213e1356d31a08df774aacfbc9dd84c2635', 'auditoria/h3b-r10-e1/' + n)
            for n in ('casos-e1.jsonl', 'casos-e1-aud1.jsonl', 'casos-e1-compl.jsonl')}


# ------------------------------------------------------------------ F
SEMENTE = 20261216
ESC = ['\\x41', '\\x', '\\xZZ', '\\x80', '\\xC3\\xA9', '\\101', '\\0', '\\u00e9', '\\uD800', '\\U0001F600', '\\n', '\\q', '\\\\', "\\'", '\\']
TXT = ['a', 'key', 'pass', 'word', 'token', 'Bearer ', ' ', '_', '0', "''", '%s', '-', '.', '[omitido]']
RAW = {'t3': ['é', 'ß', '😀', 'а'], 'tl1': ['é', 'ß'], 'tpol': ['é', '😀']}
NOMES = ['api_key', 'password', 'name', 'v_token', 'x', 'secret', 'authorization', 'p_note', 'credentials', 'theme', 'k']
MOLDES = ["select {a}", "v := {a};", "{n} := {a};", "jsonb_build_object('{n}', {a}, 'name', {b})", "{n} := v_p || {a};",
          "where {n} = {a} and name = {b}", "case when {n} = {a} then {b} else 'z' end", "concat({a}, {n}, {b})",
          "concat_ws({a}, {n}, {b})", "format({a}, {n})", "perform set_config({a}, {b}, true);",
          "insert into t({n}, name) values ({a}, {b});", "update t set {n} = {a} where id = {b};", "raise exception {a}, {n};",
          "execute 'select ' || {a};", "select (select {a} from (select {b}) s)", "crypt({a}, gen_salt({b}))",
          "extensions.sign(p, {a})", "headers := jsonb_build_object('Authorization', {a} || {n})", "{n} in ({a}, {b})",
          "row({a}, {b})", "array[{a}, {b}]", "{n}->>{a} = {b}", "set search_path = {a}, public", "values ({a}, {b}), ({b}, {a})",
          "if {n} = {a} then return {b}; end if;", "$f$ begin v := {a}; end $f$", "{a}::text || {b}", "({n} = {a}) and ({n} <> {b})"]
ENVOLT = ['f({x})', '({x})', 'coalesce({x}, null)', 'array[{x}]', 'jsonb_build_object(\'k\', {x})', '{x} || \'\'']


def gera_fuzz(banco, n):
    r = random.Random(SEMENTE + sum(map(ord, banco))); out = []
    def lit():
        pre = r.choice(['', 'E', 'N', 'U&', '$$', '$t$', 'B', 'X', '', ''])
        if pre in ('$$', '$t$'): return pre + ''.join(r.choice(TXT[:-2] + RAW[banco]) for _ in range(r.randint(0, 4))) + pre
        if pre in ('B', 'X'): return pre + "'" + ''.join(r.choice('01ab') for _ in range(r.randint(0, 4))) + "'"
        pool = TXT + (ESC if pre == 'E' else []) + RAW[banco]
        return pre + "'" + ''.join(r.choice(pool) for _ in range(r.randint(0, 5))) + "'"
    for i in range(n):
        x = r.choice(MOLDES).format(a=lit(), b=lit(), n=r.choice(NOMES))
        for _ in range(r.choice([0, 0, 1, 1, 2, 3, 6])):
            x = r.choice(ENVOLT).format(x=x)
        if r.random() < 0.05: x = x + ' -- ' + r.choice(TXT)
        if r.random() < 0.03: x = x[:r.randint(0, len(x))]
        out.append(('fz%05d' % i, x, None, 'sql'))
    return out


FIM_FUZZ = """select jsonb_build_object('id', c.id, 'dr', c.decisao_regras, 'de', c.decisao_e3, 'mr', c.motivos_regras,
  'h', md5(coalesce(c.texto_proj, '')))::text from sb3_campo c order by c.id collate "C\""""


def teste_f():
    """CE3-11/A5: >= 10.000 entradas por encoding, nas duas sessões; as 6 rodadas (encoding x sessão) correm em
    paralelo (3 de cada vez), cada uma em lotes de 200, para caber no tempo"""
    import concurrent.futures as cf
    def uma(banco, ents, scs):
        erro = None; out = []; t0 = time.perf_counter()
        for lt in lotes(ents, 200):
            try:
                o, _ = roda(lt, SOMBRA_E3, FIM_FUZZ, '16', scs, banco); out += o
            except RuntimeError as e:
                erro = str(e)[:300]; break
        return out, erro, time.perf_counter() - t0
    bases = (('t3', 'UTF8'), ('tl1', 'LATIN1'), ('tpol', 'SQL_ASCII'))
    E = {b: gera_fuzz(b, A.fuzz) for b, _ in bases}
    with cf.ThreadPoolExecutor(max_workers=3) as ex:
        fut = {(b, scs): ex.submit(uma, b, E[b], scs) for b, _ in bases for scs in ('on', 'off')}
        R = {k: f.result() for k, f in fut.items()}
    for banco, enc in bases:
        ents = E[banco]; hs = sha(json.dumps(ents, ensure_ascii=False))
        for scs in ('on', 'off'):
            out, erro, dt = R[(banco, scs)]
            ids = [r['id'] for r in out]
            c = collections.Counter(r['dr'] for r in out)
            ok = erro is None and sorted(ids) == sorted(e[0] for e in ents) and set(c) <= {'INALTERADO', 'MASCARADO', 'OMITIDO'}
            reg('F', f'fuzz {enc} ({banco}) sessão {scs}', 'ATENDIDO' if ok else 'NAO_ATENDIDO',
                f'{len(out)}/{len(ents)} entradas, 0 erro' if erro is None else 'erro', f'{dict(c)} seed={SEMENTE} sha={hs[:16]} {dt:.0f} s {erro or ""}')
        on, off = R[(banco, 'on')][0], R[(banco, 'off')][0]
        reg('F', f'fuzz {enc} sessão on = off', 'ATENDIDO' if on == off and len(on) == len(ents) else 'NAO_ATENDIDO',
            sum(a == b for a, b in zip(on, off)))


# ------------------------------------------------------------------ D
def teste_d():
    for srv in ('16', '17'):
        for n in (1, 2, 3, 4):
            r9 = arq('r9d.sql', S.bloco(n)); sb = arq('sbd.sql', S.envolve(S.monta_e3(n)))
            tr, ts = [], []
            for _ in range(3):
                rc, _, e1, d1 = psql(srv, 'tpol', [r9], fmt='csv'); tr.append(d1)
                rc2, _, e2, d2 = psql(srv, 'tpol', [sb]); ts.append(d2)
                if rc or rc2: break
            mr, ms = statistics.median(tr), statistics.median(ts)
            reg('D', f'bloco{n} tpol PG{srv}', 'ATENDIDO' if not (rc or rc2) and ms < 30 else 'NAO_ATENDIDO',
                f'E1+E2+E3 {ms:.1f} s', f'R9 {mr:.2f} s; razão (R9+sombra)/R9 {(mr + ms) / mr:.1f}× (registro, sem limiar) {(e1 + e2)[:200]}')


# ------------------------------------------------------------------ X
def teste_x():
    sys.path.insert(0, AQUI)
    import mutantes_e3 as MX  # noqa: E402
    M = matriz(); pub = publicado(); ents = entradas_matriz(M, pub)
    OR = list(csv.DictReader(io.StringIO(git(AUD, 'auditoria/h3b-r10-desenho-v4/oraculo-r10-v4.tsv').decode('utf-8'), newline=''), delimiter='\t'))
    oents = {('O:' + o['chave']): ('O:' + o['chave'], o['entrada'], None, 'sql') for o in OR}
    lista = tsv(open(os.path.join(E3D, 'MUTANTES-E3.tsv'), 'rb').read())
    base_m, _ = roda_matriz(SOMBRA_E3, '16', 'on', M, ents)
    base_o = {}
    for lt in lotes(list(oents.values()), 300):
        o, _ = roda(lt, SOMBRA_E3, FIM_CAMPO); base_o.update({r['id']: r for r in o})
    def por_regra(rg):
        return sorted(k for k, r in base_o.items() if any(d and d[0] == 'MASCARAR' and d[1].startswith(rg) for _, d in r['lit']))[:5]
    cont = collections.Counter()
    for mu in lista:
        mid = mu['id']
        if mid not in MX.MUTANTES:
            reg('X', mid, 'NAO_ATENDIDO', 'sem implementação'); cont['faltando'] += 1; continue
        spec = MX.MUTANTES[mid]
        try:
            sql = MX.aplica(spec, RAIZ, TMP)
        except Exception as e:
            reg('X', mid, 'NAO_ATENDIDO', 'mutação não aplicável', repr(e)[:300]); cont['erro'] += 1; continue
        mat = [c for c in spec.get('matadores', []) if c.startswith('M:')]
        ora = [c for c in spec.get('matadores', []) if c.startswith('O:')]
        for c in spec.get('matadores', []):
            if c.startswith('regra:'): ora += ['O:' + k[2:] if not k.startswith('O:') else k for k in por_regra(c[6:])]
        ora = [k for k in ora if k in oents]
        mortos = []
        ext = [c for c in spec.get('matadores', []) if c.startswith(('X:', 'J:'))]
        try:
            for c in ext:
                # matador complementar: entrada nova (X:) ou caso da matriz com injeção complementar (J:caso:injeção),
                # linha de base e mutante nas mesmas condições
                if c.startswith('X:'):
                    e = [(c, MX.EXTRAS[c[2:]], None, 'sql')]; sb, sm = SOMBRA_E3, sql
                else:
                    _, caso, nome = c.split(':')
                    e = [x for x in ents if x[0] == 'M:' + caso]
                    sb, sm = MX.injeta_extra(SOMBRA_E3, 'M:' + caso, nome), MX.injeta_extra(sql, 'M:' + caso, nome)
                ob, _ = roda(e, sb, FIM_CAMPO); om, _ = roda(e, sm, FIM_CAMPO)
                if ob != om: mortos.append(c)
            if mat:
                sel = [m for m in M if 'M:' + m['id'] in mat]
                o, _ = roda_matriz(sql, '16', 'on', sel, [e for e in ents if e[0] in mat])
                mortos += [k for k in mat if o.get(k) != base_m.get(k)]
            if ora:
                o2, _ = roda([oents[k] for k in ora], sql, FIM_CAMPO)
                b2 = {r['id']: r for r in o2}
                mortos += [k for k in ora if base_o.get(k) != b2.get(k)]
        except RuntimeError as e:
            # erro do servidor não mata mutante (CE3-12: morte = diferença de saída); conta como falha do teste
            reg('X', mid, 'NAO_ATENDIDO', 'erro_pg', str(e)[:300]); cont['erro'] += 1; continue
        estado = 'MORTO' if mortos else ('EQUIVALENTE' if spec.get('equivalente') else 'SOBREVIVENTE')
        cont[estado] += 1
        reg('X', mid, 'ATENDIDO' if estado != 'SOBREVIVENTE' else 'NAO_ATENDIDO', estado, f"{mu['mutacao']} | matadores {mortos[:6]} {spec.get('equivalente', '')}")
    reg('X', '51 mutantes', 'ATENDIDO' if cont['SOBREVIVENTE'] == 0 and not cont['faltando'] and not cont['erro'] else 'NAO_ATENDIDO', dict(cont))


def main():
    t0 = time.time()
    for k, f in (('R', teste_r), ('M', teste_m), ('A', teste_a), ('O', teste_o), ('E', teste_e), ('F', teste_f),
                 ('D', teste_d), ('X', teste_x)):
        if k in SO:
            try:
                f()
            except Exception as e:
                import traceback
                reg(k, 'execução', 'NAO_ATENDIDO', 'exceção', traceback.format_exc()[-800:])
    with open(os.path.join(A.saida, 'MATRIZ-TESTES-E3.tsv'), 'w', encoding='utf-8', newline='') as f:
        w = csv.writer(f, delimiter='\t', lineterminator='\n'); w.writerow(['teste', 'caso', 'classe', 'valor', 'detalhe'])
        for l in MATRIZ: w.writerow(l)
    falhas = [l for l in MATRIZ if l[2] in ('NAO_ATENDIDO', 'INCONCLUSIVO')]
    RESUMO.update({'testes': sorted(SO), 'linhas': len(MATRIZ), 'nao_atendidos': len(falhas), 'segundos': round(time.time() - t0)})
    RESUMO.pop('matriz_base', None)
    json.dump(RESUMO, open(os.path.join(A.saida, 'RESUMO-E3.json'), 'w'), ensure_ascii=False, indent=1)
    print('NAO_ATENDIDOS:', len(falhas))
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()

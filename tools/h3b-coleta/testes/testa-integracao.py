# Testes T1–T5 da integração da sombra R10 (E1 + E2) em tools/h3b-coleta/.
#
# Só leitura nos bancos: toda execução usa default_transaction_read_only=on (e as da ferramenta, transação READ ONLY).
# Os oráculos aprovados NÃO são copiados para cá: são lidos por git, em commits fixos das branches de auditoria.
#
#   T1  reprodução: a consulta ALIN-FINAL-1 montada pela ferramenta tem o MESMO sha256 do texto executado na etapa ALIN
#       (homologada, fe12b84d) e a saída tem o mesmo sha256, nos blocos 1–4 × standard_conforming_strings on/off × PG
#       16/17 (banco tpol); a saída da E1 (sb_resultado) é igual byte a byte à publicada na E1 aprovada (65cc4213),
#       tanto com sombra-e1.sql quanto com a sombra E2 gerada.
#   T2  não interferência: saída da R9 isolada × R9 seguida da sombra × sombra seguida da R9 (mesma transação),
#       byte a byte, nos bancos tpol e t9, PG 16/17, on/off; a R9 isolada roda antes e depois e tem de se repetir
#       (condições equivalentes), senão INCONCLUSIVO. Informativo: R9 isolada no tpol = publicação R9A (datas do Q15
#       normalizadas, como na E1).
#   T3  segurança por efeito: leitura estática (CE14) da sombra e das partes da ferramenta; nenhuma função chamada é
#       VOLATILE no catálogo nem colide com função de usuário; nenhum xid atribuído após a sombra (nada gravado);
#       a transação da ferramenta é READ ONLY com statement_timeout/lock_timeout locais; tempo esgotado e tentativa de
#       escrita param o psql sem saída; só statement_timeout (inteiro de 1 a 900000 ms) é parametrizável: valor fora
#       disso, texto, injeção e qualquer outra configuração são recusados.
#   T4  desempenho: mediana de 3 execuções da R9 e da sombra, razão (R9 + sombra) / R9. Só registro, sem limiar.
#   T5  reprodutibilidade: SHA256SUMS confere; regenerar sombra-e1.sql e sombra-e2-impl.sql dá os mesmos bytes;
#       blocos R9 = hashes do ORACULO-A da L2.12+L2.13; sombra E2 = sha256_sombra da ALIN.
#
# Revisão 9.1 (16/12/2026, COL): blocos 1 e 3 derivados da revisão 9 por h3b-coleta/revisao91.py; T1 e T5 provam
#   a derivação (reverter a 9.1 devolve exatamente o texto aprovado) e a saída da 9.1 = saída aprovada onde a tabela existe.
# Uso: PSQL="runuser -u postgres -- psql" python3 -I -B testa-integracao.py --repo <clone git com as branches de
#      auditoria> --saida <pasta>   (grava MATRIZ-TESTES.tsv e RESUMO.json na pasta; código de saída 0 = tudo atendido)
import argparse, csv, hashlib, importlib.util, io, json, os, re, shlex, shutil, statistics, subprocess, sys, tempfile, time

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
sys.path.insert(0, RAIZ)
import sombra as S  # noqa: E402
sys.path.insert(0, os.path.join(RAIZ, 'h3b-coleta'))
import revisao91 as R91  # noqa: E402  (revisão 9.1: blocos 1 e 3 derivados da revisão 9 por substituição exata)
import revisao92 as R92  # noqa: E402  (revisão 9.2: comentários nunca saem)

SERVIDORES = {'16': {'socket': '/var/run/postgresql', 'porta': 5432, 'versao': 160016},
              '17': {'socket': '/tmp', 'porta': 5437, 'versao': 170006}}
COMMIT_ALIN = 'fe12b84d3fd78f3ac7499f034dff28f5bf18be19'      # ALIN homologada (14/12/2026)
COMMIT_E1 = '65cc4213e1356d31a08df774aacfbc9dd84c2635'        # E1 aprovada
COMMIT_R9A = '970c1ed01b765d355cbef76a172a250bd41ec2f2'       # publicação R9A (tpol)
COMMIT_L1213 = 'c9dbcc452698a24378a638b77febd9c0ddde60af'     # L2.12+L2.13 homologada (ORACULO-A)
SHA_SOMBRA_E1 = '6771ac7d0195f650f053dfcace22e48c359e4117b4d92d0a067bd1476a50cb7f'
E1_FINAL = ('select r.id, r.decisao, r.portoes, r.integridade_lexica, r.tokens_on, r.tokens_off, r.profundidade_max, '
            'r.diagnosticos\nfrom sb_resultado r order by r.id')
DATA_Q15 = re.compile(r'(""(?:data_do_servidor_do_banco|data_de_referencia_america_sao_paulo)"": "")\d{4}-\d{2}-\d{2}(?="")')
sha = lambda b: hashlib.sha256(b if isinstance(b, bytes) else b.encode()).hexdigest()

ap = argparse.ArgumentParser()
ap.add_argument('--repo', required=True)
ap.add_argument('--saida', required=True)
ap.add_argument('--so', default='T1,T2,T3,T4,T5')
A = ap.parse_args()
PSQL = shlex.split(os.environ.get('PSQL', 'psql'))
SO = set(A.so.split(','))
os.makedirs(A.saida, exist_ok=True)
TMP = tempfile.mkdtemp(prefix='h3b-integ-'); os.chmod(TMP, 0o755)
MATRIZ = []


def git(commit, caminho):
    return subprocess.run(['git', '-C', A.repo, 'show', f'{commit}:{caminho}'], check=True, capture_output=True).stdout


def reg(teste, caso, classe, valor, detalhe=''):
    MATRIZ.append((teste, caso, classe, valor, detalhe))
    print(f'{teste}\t{caso}\t{classe}\t{valor}\t{detalhe}', flush=True)


def arq(nome, texto):
    p = os.path.join(TMP, nome); open(p, 'w', encoding='utf-8').write(texto); os.chmod(p, 0o644); return p


def psql(srv, banco, arquivos, scs='on', fmt='csv', um=False, extra_pgo=''):
    s = SERVIDORES[srv]
    env = dict(os.environ, PGOPTIONS=f'-c default_transaction_read_only=on -c standard_conforming_strings={scs} -c jit=off {extra_pgo}'.strip(),
               PGAPPNAME='h3b-integracao')
    cmd = PSQL + ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-h', s['socket'], '-p', str(s['porta']), '-d', banco]
    cmd += ['--csv'] if fmt == 'csv' else ['-A', '-t']
    if um: cmd += ['-1']
    for a in arquivos: cmd += ['-f', a]
    t0 = time.perf_counter(); r = subprocess.run(cmd, capture_output=True, env=env); dt = time.perf_counter() - t0
    return r.returncode, r.stdout, r.stderr.decode('utf-8', 'replace'), dt


def ok(rc, err, o=''):
    if rc != 0: raise RuntimeError(f'psql rc={rc} {o}: {err[:800]}')


def identidade(srv):
    p = arq('ident.sql', "select current_setting('server_version_num');\n")
    rc, out, err, _ = psql(srv, 'postgres', [p], fmt='at'); ok(rc, err)
    return int(out.decode().strip())


# ------------------------------------------------------------------ T5 (primeiro: confere o que será testado)
def t5():
    somas = open(os.path.join(RAIZ, 'SHA256SUMS'), encoding='utf-8').read().split('\n')
    ruins = []
    for l in filter(None, somas):
        h, nome = l.split('  ', 1)
        if sha(open(os.path.join(RAIZ, nome), 'rb').read()) != h: ruins.append(nome)
    listados = {l.split('  ', 1)[1] for l in filter(None, somas)}
    presentes = {os.path.relpath(os.path.join(d, f), RAIZ) for d, _, fs in os.walk(RAIZ) for f in fs
                 if '__pycache__' not in d and f != 'SHA256SUMS'}
    reg('T5', 'SHA256SUMS', 'ATENDIDO' if not ruins and listados == presentes else 'NAO_ATENDIDO',
        f'{len(listados)} arquivos', f'divergentes={ruins}; fora_da_lista={sorted(presentes - listados)}; ausentes={sorted(listados - presentes)}')
    oa = json.loads(git(COMMIT_L1213, 'auditoria/h3b-r10-e2-l2.1213/A/ORACULO-A.json'))
    for e in oa['entradas']:
        if not re.fullmatch(r'bloco[1-4]', e['papel']): continue
        n = int(e['papel'][-1]); atual = open(os.path.join(RAIZ, 'h3b-coleta', e['papel'] + '.sql'), encoding='utf-8').read()
        try:
            r91 = R92.reverte(atual); h = sha(R91.reverte(r91, n)); ida = R92.aplica(R91.aplica(R91.reverte(r91, n), n)) == atual
        except ValueError as x:
            h, ida = f'erro: {x}', False
        rot = 'revisões 9.2 e 9.1 revertidas' if R91.SUBST.get(n) else 'revisão 9.2 revertida'
        reg('T5', f"R9 {e['papel']} ({rot}) = ORACULO-A", 'ATENDIDO' if h == e['sha256'] and ida else 'NAO_ATENDIDO', h[:16],
            f"oráculo {e['sha256'][:16]}; aplica(reverte(atual)) = atual: {ida}")
    oal = json.loads(git(COMMIT_ALIN, 'auditoria/h3b-r10-e2-alin/ORACULO-ALIN.json'))
    h2 = sha(S.sombra())
    reg('T5', 'sombra E2 = sha256_sombra ALIN', 'ATENDIDO' if h2 == oal['sha256_sombra'] else 'NAO_ATENDIDO', h2[:16], f"oráculo {oal['sha256_sombra'][:16]}")
    h1 = sha(open(os.path.join(RAIZ, 'h3b-r10-e1', 'sombra-e1.sql'), 'rb').read())
    reg('T5', 'sombra E1 = aprovada', 'ATENDIDO' if h1 == SHA_SOMBRA_E1 else 'NAO_ATENDIDO', h1[:16], f'aprovada {SHA_SOMBRA_E1[:16]}')
    # regeneração numa cópia: os geradores escrevem só na cópia
    c = os.path.join(TMP, 'copia'); shutil.copytree(RAIZ, c, ignore=shutil.ignore_patterns('__pycache__', 'testes'))
    for d in ('h3b-r10-e1', 'h3b-r10-e2'):
        nome = 'sombra-e1.sql' if d == 'h3b-r10-e1' else 'sombra-e2-impl.sql'
        os.remove(os.path.join(c, d, nome))
    env = dict(os.environ, PYTHONDONTWRITEBYTECODE='1')
    r1 = subprocess.run([sys.executable, '-I', '-B', 'gera-sombra-e1.py', '..'], cwd=os.path.join(c, 'h3b-r10-e1'), capture_output=True, text=True, env=env)
    r2 = subprocess.run([sys.executable, '-I', '-B', 'gera-sombra-e2.py', 'sombra-e2-impl.base.sql', 'sombra-e2-impl.sql'],
                        cwd=os.path.join(c, 'h3b-r10-e2'), capture_output=True, text=True, env=env)
    for d, nome, r in (('h3b-r10-e1', 'sombra-e1.sql', r1), ('h3b-r10-e2', 'sombra-e2-impl.sql', r2)):
        novo = os.path.join(c, d, nome)
        igual = r.returncode == 0 and os.path.exists(novo) and open(novo, 'rb').read() == open(os.path.join(RAIZ, d, nome), 'rb').read()
        reg('T5', f'regeneração {nome}', 'ATENDIDO' if igual else 'NAO_ATENDIDO', 'byte a byte' if igual else f'rc={r.returncode}',
            (r.stdout.strip() or r.stderr.strip())[:300])


# ------------------------------------------------------------------ T1
def t1():
    oal = json.loads(git(COMMIT_ALIN, 'auditoria/h3b-r10-e2-alin/ORACULO-ALIN.json'))
    rep = list(csv.DictReader(io.StringIO(git(COMMIT_ALIN, 'auditoria/h3b-r10-e2-alin/MATRIZ-REPRODUTIBILIDADE.tsv').decode()), delimiter='\t'))
    final = oal['consulta_final']
    for n in (1, 2, 3, 4):
        q = S.monta(n, final); p = arq(f't1-alin-{n}.sql', q)
        hq = sha(R91.reverte(q, n))   # texto: o da ALIN depois de desfazer só as substituições da revisão 9.1 (blocos 2 e 4: idêntico)
        for srv in SERVIDORES:
            for scs in ('on', 'off'):
                ref = [r for r in rep if r['populacao'] == f'bloco{n}' and r['scs'] == scs and r['servidor'] == srv and r['estado'] == 'CONCLUIDA']
                rsql = {r['sha256_sql'] for r in ref}; rsai = {r['sha256_saida'] for r in ref}
                rc, out, err, dt = psql(srv, 'tpol', [p], scs, fmt='at'); ok(rc, err, f'T1 bloco{n}')
                hs = sha('\n'.join(x for x in out.decode('utf-8').split('\n') if x))   # convenção da ALIN: linhas não vazias unidas por \n
                bom = len(rsql) == 1 and len(rsai) == 1 and hq in rsql and hs in rsai
                reg('T1', f'ALIN-FINAL-1 bloco{n} tpol {scs} PG{srv}', 'ATENDIDO' if bom else 'NAO_ATENDIDO',
                    f'sql={hq[:16]} saida={hs[:16]} linhas={len(out.splitlines())}', f'oráculo sql={sorted(rsql)} saida={[x[:16] for x in rsai]}; {dt:.2f}s')
    s1 = open(os.path.join(RAIZ, 'h3b-r10-e1', 'sombra-e1.sql'), encoding='utf-8').read()
    for n in (1, 2, 3, 4):
        for scs in ('on', 'off'):
            pub = git(COMMIT_E1, f'auditoria/h3b-r10-e1/sombra-bloco{n}-tpol-{scs}.csv')
            for rot, sb in (('sombra-e1.sql', s1), ('sombra-e2-impl.sql', S.sombra())):
                p = arq(f't1-e1-{n}-{scs}.sql', S.monta(n, E1_FINAL, sb))
                for srv in SERVIDORES:
                    rc, out, err, dt = psql(srv, 'tpol', [p], scs); ok(rc, err, f'T1-E1 bloco{n}')
                    reg('T1', f'E1 bloco{n} tpol {scs} PG{srv} via {rot}', 'ATENDIDO' if out == pub else 'NAO_ATENDIDO',
                        f'{len(out.splitlines()) - 1} campos', f'saida={sha(out)[:16]} publicada={sha(pub)[:16]}')


# ------------------------------------------------------------------ T2 + T4
T4 = []
def t2_t4(fazer_t2, fazer_t4):
    for n in (1, 2, 3, 4):
        pr9 = arq(f'r9-{n}.sql', S.bloco(n)); psb = arq(f'sb-{n}.sql', S.monta(n))
        for banco in ('tpol', 't9'):
            for srv in SERVIDORES:
                for scs in ('on', 'off'):
                    caso = f'bloco{n} {banco} {scs} PG{srv}'
                    if fazer_t2:
                        rc, iso1, err, _ = psql(srv, banco, [pr9], scs); ok(rc, err, caso)
                        rc, c1, err, _ = psql(srv, banco, [pr9, psb], scs, um=True); ok(rc, err, caso)
                        rc, c2, err, _ = psql(srv, banco, [psb, pr9], scs, um=True); ok(rc, err, caso)
                        rc, iso2, err, _ = psql(srv, banco, [pr9], scs); ok(rc, err, caso)
                        if iso1 != iso2:
                            reg('T2', caso, 'INCONCLUSIVO', 'R9 isolada não se repetiu', f'{sha(iso1)[:16]} × {sha(iso2)[:16]}')
                        else:
                            a, b = c1.startswith(iso1), c2.endswith(iso1)
                            sombra_vazia = len(c1) == len(iso1)
                            reg('T2', caso, 'ATENDIDO' if a and b and not sombra_vazia else 'NAO_ATENDIDO',
                                f'r9={sha(iso1)[:16]}', f'R9→sombra prefixo igual={a}; sombra→R9 sufixo igual={b}; '
                                f'linhas_sombra={c1[len(iso1):].count(b"\n") - 1}')
                            if banco == 'tpol':
                                pub = git(COMMIT_R9A, f'auditoria/h3b-coleta-r9a/bloco{n}-tpol-{scs}.csv').decode()
                                igual = DATA_Q15.sub(r'\1<data>', iso1.decode()) == DATA_Q15.sub(r'\1<data>', pub)
                                reg('T2-info', caso + ' = publicação R9A', 'ATENDIDO' if igual else 'NAO_ATENDIDO',
                                    'igual (datas Q15 normalizadas)' if igual else 'diferente', 'informativo: estado de referência do tpol')
                    if fazer_t4:
                        tr, ts = [], []
                        for _ in range(3):
                            rc, _, err, d = psql(srv, banco, [pr9], scs); ok(rc, err, caso); tr.append(d)
                            rc, _, err, d = psql(srv, banco, [psb], scs); ok(rc, err, caso); ts.append(d)
                        mr, ms = statistics.median(tr), statistics.median(ts)
                        T4.append({'caso': caso, 't_r9_s': round(mr, 3), 't_sombra_s': round(ms, 3), 'razao': round((mr + ms) / mr, 3)})
                        reg('T4', caso, 'REGISTRADO', f'r9={mr:.3f}s sombra={ms:.3f}s razão={(mr + ms) / mr:.3f}',
                            'tempos ' + ';'.join(f'{x:.3f}' for x in tr) + ' | ' + ';'.join(f'{x:.3f}' for x in ts))


# ------------------------------------------------------------------ T3
def t3():
    spec = importlib.util.spec_from_file_location('gs', os.path.join(RAIZ, 'h3b-r10-e2', 'gera-sombra-e2.py'))
    GS = importlib.util.module_from_spec(spec); spec.loader.exec_module(GS)
    base = open(os.path.join(RAIZ, 'h3b-r10-e2', 'sombra-e2-impl.base.sql'), encoding='utf-8').read()
    for rot, txt in (('base E2 (CE14)', base), ('folhas + consulta final da ferramenta', S.FOLHAS + S.FINAL_OPERADOR)):
        try:
            GS.estatica(txt); reg('T3', f'leitura estática: {rot}', 'ATENDIDO', 'sem DDL/DML/COPY/DO/set_config/pg_read/dblink/lo_')
        except Exception as e:
            reg('T3', f'leitura estática: {rot}', 'NAO_ATENDIDO', str(e)[:200])
    s1 = open(os.path.join(RAIZ, 'h3b-r10-e1', 'sombra-e1.sql'), encoding='utf-8').read()
    try:
        GS._sem_literais(s1); reg('T3', 'leitura estática: E1 (literais sem barra invertida)', 'ATENDIDO', 'ok')
    except Exception as e:
        reg('T3', 'leitura estática: E1', 'NAO_ATENDIDO', str(e)[:200])
    cod = GS._sem_literais(S.sombra() + '\n' + S.FOLHAS + '\n' + S.FINAL_OPERADOR)
    nomes = sorted({m.group(1).lower() for m in re.finditer(r'\b([A-Za-z_][A-Za-z0-9_]*)\s*\(', cod)})
    lista = ','.join("'" + x + "'" for x in nomes)
    q = arq('t3-vol.sql', f"""select p.proname, n.nspname, p.provolatile, p.prokind from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where p.proname in ({lista}) and (p.provolatile = 'v' or n.nspname <> 'pg_catalog') order by 1, 2;\n""")
    for srv in SERVIDORES:
        for banco in ('tpol', 't9'):
            rc, out, err, _ = psql(srv, banco, [q], fmt='at'); ok(rc, err, 'T3 volatilidade')
            achados = out.decode().strip()
            reg('T3', f'funções chamadas: nenhuma VOLATILE nem de usuário ({banco} PG{srv})', 'ATENDIDO' if not achados else 'NAO_ATENDIDO',
                f'{len(nomes)} nomes conferidos', achados.replace('\n', '; ')[:400] or 'nenhuma')
    # Revisão 9.1: a única função VOLATILE admitida nos blocos R9 é query_to_xml, só no bloco 3, só com texto fixo
    # entre $r91$ (a consulta da revisão 9 sobre public.reservation_events) e só sob o guarda to_regclass.
    vol = {}
    for n in (1, 2, 3, 4):
        cb = GS._sem_literais(re.sub(r'\$r91\$.*?\$r91\$', "''", S.bloco(n), flags=re.S))
        vol[n] = sorted({m.group(1).lower() for m in re.finditer(r'\b([A-Za-z_][A-Za-z0-9_]*)\s*\(', cb)})
    todos = sorted(set(sum(vol.values(), [])))
    qv = arq('t3-vol-r9.sql', "select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname in ("
             + ','.join("'" + x + "'" for x in todos) + ") and (p.provolatile = 'v' or n.nspname <> 'pg_catalog') group by 1 order by 1;\n")
    b3 = S.bloco(3)
    fixos = re.findall(r'query_to_xml\(\$r91\$(.*?)\$r91\$, false, true, \'\'\)', b3, flags=re.S)
    guarda = b3.count("case when to_regclass('public.reservation_events') is null") == 2
    for srv in SERVIDORES:
        rc, out, err, _ = psql(srv, 'tpol', [qv], fmt='at'); ok(rc, err, 'T3 volatilidade R9')
        achados = sorted(set(out.decode().split()))
        por_bloco = {n: sorted(set(vol[n]) & set(achados)) for n in vol}
        bom = (achados == ['query_to_xml'] and por_bloco == {1: [], 2: [], 3: ['query_to_xml'], 4: []}
               and b3.count('query_to_xml(') == 2 and len(fixos) == 2 and guarda
               and all('public.reservation_events' in f and '$' not in f for f in fixos))
        reg('T3', f'R9 9.1: única VOLATILE = query_to_xml (bloco 3, 2 chamadas, texto fixo, sob to_regclass) PG{srv}',
            'ATENDIDO' if bom else 'NAO_ATENDIDO', f'volateis={achados}', f'por bloco={por_bloco}; textos fixos={len(fixos)}; guarda={guarda}')
    for n in (1, 2, 3, 4):
        p = arq(f't3-xid-{n}.sql', 'begin transaction read only;\n' + S.monta(n, 'select count(*) from sb_resultado') +
                "select 'XID:' || coalesce(pg_current_xact_id_if_assigned()::text, 'NULO');\nrollback;\n")
        for srv in SERVIDORES:
            rc, out, err, _ = psql(srv, 'tpol', [p], fmt='at'); ok(rc, err, 'T3 xid')
            ult = out.decode().strip().splitlines()[-1]
            reg('T3', f'nada gravado: xid após a sombra bloco{n} tpol PG{srv}', 'ATENDIDO' if ult == 'XID:NULO' else 'NAO_ATENDIDO', ult)
    pc = arq('t3-conf.sql', S.envolve("select current_setting('transaction_read_only') || '|' || current_setting('statement_timeout') || '|' || "
                                      "current_setting('lock_timeout') || '|' || current_setting('jit');\n"))
    pt = arq('t3-timeout.sql', S.envolve(S.monta(2), 300))
    pw = arq('t3-escrita.sql', S.envolve('create temp table h3b_sonda_escrita (x int);\n'))
    for srv in SERVIDORES:
        env_o = dict(os.environ); s = SERVIDORES[srv]
        base_cmd = PSQL + ['-X', '-q', '-A', '-t', '-h', s['socket'], '-p', str(s['porta']), '-d', 'tpol', '-f']
        r = subprocess.run(base_cmd + [pc], capture_output=True, env=env_o)
        reg('T3', f'transação da ferramenta PG{srv}', 'ATENDIDO' if r.returncode == 0 and r.stdout.decode().strip() == 'on|15min|5s|off' else 'NAO_ATENDIDO',
            r.stdout.decode().strip(), 'read_only|statement_timeout|lock_timeout|jit, sem PGOPTIONS')
        r = subprocess.run(base_cmd + [pt], capture_output=True, env=env_o)
        reg('T3', f'falha fechada: tempo esgotado PG{srv}', 'ATENDIDO' if r.returncode != 0 and not r.stdout.strip() and 'canceling statement due to statement timeout' in r.stderr.decode() else 'NAO_ATENDIDO',
            f'rc={r.returncode} bytes_saida={len(r.stdout)}', r.stderr.decode().strip().splitlines()[-1][:200] if r.stderr else '')
        r = subprocess.run(base_cmd + [pw], capture_output=True, env=env_o)
        reg('T3', f'escrita recusada pela transação PG{srv}', 'ATENDIDO' if r.returncode != 0 and 'read-only transaction' in r.stderr.decode() else 'NAO_ATENDIDO',
            f'rc={r.returncode}', r.stderr.decode().strip().splitlines()[-1][:200] if r.stderr else '')
    # política da transação: só statement_timeout inteiro de 1 a 900000 ms; nada mais é parametrizável
    for v in (0, -1, 900001, 10**9, '300', '1s', "1s'; drop table x; --", True, 1.5, None):
        try:
            S.envolve('select 1;\n', v); reg('T3', f'valor de statement_timeout recusado: {v!r}', 'NAO_ATENDIDO', 'aceito')
        except ValueError as e:
            reg('T3', f'valor de statement_timeout recusado: {v!r}', 'ATENDIDO', str(e))
    for k, v in (('jit', 'on'), ('lock_timeout', 0), ('search_path', 'x')):
        try:
            S.envolve('select 1;\n', **{k: v}); reg('T3', f'configuração não parametrizável recusada: {k}', 'NAO_ATENDIDO', 'aceito')
        except TypeError as e:
            reg('T3', f'configuração não parametrizável recusada: {k}', 'ATENDIDO', str(e)[:120])
    cab = S.envolve('-- consulta\n').split('-- consulta')[0]
    esperado = ('\\set ON_ERROR_STOP on\nbegin transaction isolation level repeatable read, read only;\n'
                'set local statement_timeout = 900000;\nset local lock_timeout = 5000;\nset local jit = off;\n')
    reg('T3', 'cabeçalho da transação = política fixa', 'ATENDIDO' if cab == esperado else 'NAO_ATENDIDO', repr(cab)[:200])


for srv, s in SERVIDORES.items():
    v = identidade(srv)
    if v != s['versao']: sys.exit(f'PG{srv}: versão {v} ≠ {s["versao"]}')
inicio = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
if 'T5' in SO: t5()
if 'T1' in SO: t1()
if 'T3' in SO: t3()
if 'T2' in SO or 'T4' in SO: t2_t4('T2' in SO, 'T4' in SO)
fim = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
with open(os.path.join(A.saida, 'MATRIZ-TESTES.tsv'), 'w', encoding='utf-8', newline='') as f:
    w = csv.writer(f, delimiter='\t', lineterminator='\n'); w.writerow(['teste', 'caso', 'classe', 'valor', 'detalhe']); w.writerows(MATRIZ)
cont = {}
for t, _, c, _, _ in MATRIZ: cont.setdefault(t, {}).setdefault(c, 0); cont[t][c] += 1
falhas = [m for m in MATRIZ if m[2] in ('NAO_ATENDIDO', 'INCONCLUSIVO') and m[0] != 'T2-info']
json.dump({'inicio': inicio, 'fim': fim, 'contagem': cont, 'falhas': len(falhas), 't4': T4,
           'sha256_testa_integracao': sha(open(os.path.abspath(__file__), 'rb').read())},
          open(os.path.join(A.saida, 'RESUMO.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1, sort_keys=True)
shutil.rmtree(TMP, ignore_errors=True)
print('RESULTADO', 'ATENDIDO' if not falhas else f'{len(falhas)} FALHA(S)', json.dumps(cont, ensure_ascii=False))
sys.exit(0 if not falhas else 1)

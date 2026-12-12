# L1.1 · C7: R9A e preservação. Autor: Claude (NÃO independente).
# Critério congelado (CONGELAMENTO-L1 §5, TA-5; PREPARACAO-L1-E2 C7): "R9A original preservada; a variante PC1 é gerada
# do motor novo; as diferenças contra a R9A ficam só em campos com comentário; diferenças classificadas uma a uma;
# 0 diferença sem comentário; comparação linha a linha 529 + 217". Liberação do avaliador (12/12/2026): C7.1–C7.10.
#   C7.1/C7.2  entradas da R9A (mkarmazenadas.py, mkfuncoes.py, politicas-armazenadas.tsv, final-pg_policies.csv,
#              final-funcoes.csv) e as saídas congeladas armazenadas-r9-{on,off}.csv e funcoes-r9-{on,off}.csv conferidas
#              contra o SHA256SUMS do próprio pacote R9A; armazenadas-pc1.sql e funcoes-pc1.sql commitados = gerados AGORA
#              por build-pc1.py (geradores originais, motor trocado).
#   C7.3       só leitura (default_transaction_read_only=on), banco t3, como na R9A.
#   C7.4       R9 preservada: os mesmos geradores com o motor da R9 (bloco4.sql do pacote, motor 43502ea5…) reproduzem
#              BYTE A BYTE armazenadas-r9-{scs}.csv e funcoes-r9-{scs}.csv congelados (no 16.16 e no 17.6).
#   C7.5       C1..C6 preservados: build-pc1.py ainda gera engine-pc1.sql e bloco1..4-pc1.sql com o sha256 aprovado;
#              c2sql.py, c3sql.py, sombra-e2-impl.base.sql, supersede-pc1.tsv, testa-c1..c6.py com o sha256 aprovado;
#              oráculo v4 (a7458558…) intacto.
#   C7.6       servidor de PGHOST/PGPORT (rodar no 16.16 e no 17.6), sessões standard_conforming_strings on e off.
#   C7.8/C7.9  variante PC1 x R9 (mesmo servidor, mesma sessão), linha a linha pela chave i (529 + 217): cada linha é
#              IGUAL ou DIFERENTE; toda DIFERENTE é classificada (com_comentario = original contém -- ou /*, regra
#              D-L1-7; transição resultado R9 -> PC1; modo); DIFERENTE sem comentário = REPROVADO. Lista em
#              c7-{armazenadas,funcoes}-{scs}.tsv.
# Saídas: brutos/<UTC>-c7-<servidor>/, resumo.json, SHA256SUMS, gzip -9 -n.
# Uso: AUD=... PSQL="runuser -u postgres -- psql" [PGHOST=/tmp PGPORT=5437] python3 -I -B testa-c7.py
#
# COMPLEMENTO (parecer de C7, 12/12/2026: C7-A..C7-D), acrescentado DEPOIS da execução oficial ac22fa03/682f882f e
# commitado antes de rodar; a função main() acima NÃO mudou. Modo `--complemento`: só leitura de arquivos, do git e dos
# brutos já commitados (sem banco). Saída em brutos/<UTC>-c7comp/.
#   C7-A/C7-B  sha256 atual de sombra-e2-impl.base.sql e testa-c1.py..testa-c6.py = referência tirada de evidência JÁ
#              congelada (nunca recalculada do arquivo atual): o sha256 gravado no resumo.json da execução aprovada; onde
#              o resumo não grava (testa-c1.py), o blob do arquivo no commit que publicou os brutos aprovados. Também:
#              o último commit que mudou cada arquivo é ancestral do commit da execução de referência.
#   C7-C       build-pc1.py de ac22fa03^ (antes de C7) x atual, pela árvore sintática (ast.dump): todo nó de topo antigo
#              existe igual; nós novos só imports (shutil, subprocess, tempfile), R9A, R9A_SHA, r9a_sha(), r9a(); no
#              bloco __main__, o corpo antigo é prefixo do novo e o acréscimo só grava a saída de r9a().
#   C7-D       as 29 funções diferentes, uma a uma, sobre os brutos da execução oficial (c7-funcoes-{r9,pc1}-{on,off}):
#              (1) o original tem comentário segundo o lexer E1 do modelo (alin_ref3.lex, leituras on e off);
#              (2) R9 = original (INALTERADO); (3) os tokens que não são comentário nem espaço são IGUAIS entre original
#              e texto PC1; (4) cada comentário do original vira, na mesma ordem, o marcador do mesmo tipo
#              (-- comentário omitido / /* comentário omitido */) e o texto PC1 não tem outro comentário;
#              (5) nenhum corpo de comentário do original (fora o próprio marcador) aparece no texto PC1.
import csv, hashlib, importlib.util, io, json, os, shlex, subprocess, sys, tempfile, time
AQUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('build_pc1', os.path.join(AQUI, 'build-pc1.py')); B = importlib.util.module_from_spec(spec); spec.loader.exec_module(B)
sha = lambda b: hashlib.sha256(b).hexdigest()
H = lambda p: sha(open(p, 'rb').read())
PSQL = shlex.split(os.environ.get('PSQL', 'psql'))
csv.field_size_limit(10**9)
APROVADO = {'engine-pc1.sql': '1a8c27673e973822fddb0577bf137cc5a8a8cdd7d6bed6244574571b3753d55d',
            'bloco1-pc1.sql': '34d71d3f02389871e2e040f262486462c68a1768f38e5416c975981adbd5d51f',
            'bloco2-pc1.sql': 'a68c88928fdfdca984bb3ec890a5dc99add861d41c525c47d4e8ae56ebbd5c2b',
            'bloco3-pc1.sql': '57ae1914bac552d80d766b788d6c4e226a9ff47850a0133af422589c386d8c62',
            'bloco4-pc1.sql': '063e2f173bd68d934576f4d5908e881234db3343a5a84fb9f9df25e4a7f793c4',
            'c2sql.py': '9884077f4da12f7a92e5ba18875f90eb6843578543a2268ae5e8110695102d67',
            'c3sql.py': 'f448eb989fc91302440ffc99d9803c2826fcb38bcc1bbaec3066ae24b10bbe03',
            'supersede-pc1.tsv': '1f9db0c212d103cc3790766283137b4afed3662ef9b81585e41477cf6c5b8d65',
            'testa-c4.py': '4d58cd5ac08b4be8a9ac126acc37d0a99515e9451b577f83c099adbef8c1db29'}
ORA = os.path.join(AQUI, '..', 'h3b-r10-pacote-auditoria-pc1r', 'referencia', 'auditoria', 'h3b-r10-desenho-v4', 'oraculo-r10-v4.tsv')
ORA_SHA = 'a74585581f4a49154e749d1771abb07a32cf9410378b48f391a23c9751e107eb'
CONG = ['armazenadas-r9-on.csv', 'armazenadas-r9-off.csv', 'funcoes-r9-on.csv', 'funcoes-r9-off.csv']

def roda(sql, scs, banco='t3'):
    d = tempfile.mkdtemp(); os.chmod(d, 0o755); p = os.path.join(d, 'q.sql')
    open(p, 'w', encoding='utf-8').write(sql); os.chmod(p, 0o644)
    env = dict(os.environ, PGOPTIONS=f'-c default_transaction_read_only=on -c standard_conforming_strings={scs}')
    t0 = time.perf_counter()
    r = subprocess.run(PSQL + ['-X', '-q', '--csv', '-v', 'ON_ERROR_STOP=1', '-d', banco, '-f', p], capture_output=True, env=env)
    if r.returncode != 0: raise RuntimeError(r.stderr.decode('utf-8', 'replace')[:3000])
    return r.stdout, time.perf_counter() - t0

def main():
    falhas = []
    ref = {}
    for l in open(os.path.join(B.R9A, 'SHA256SUMS'), encoding='utf-8'):
        h, f = l.split(None, 1); ref[f.strip().lstrip('*')] = h
    cong = {f: H(os.path.join(B.R9A, f)) for f in CONG}
    falhas += [f'R9A congelada alterada: {f}' for f in CONG if cong[f] != ref.get(f)]
    ent = B.r9a_sha()                                             # sai do processo se alguma entrada mudou
    eng = B.motor(); bl = B.blocos(eng)
    ger = {'engine-pc1.sql': sha(eng.encode())} | {f'bloco{n}-pc1.sql': sha(t.encode()) for n, t in bl.items()}
    falhas += [f'build-pc1.py gera {f} diferente do aprovado' for f in ger if ger[f] != APROVADO[f]]
    disco = {f: H(os.path.join(AQUI, f)) for f in APROVADO}
    falhas += [f'{f} difere do aprovado' for f in APROVADO if disco[f] != APROVADO[f]]
    if H(ORA) != ORA_SHA: falhas.append('oráculo v4 alterado')
    pc1 = B.r9a(bl[4], 'pc1')
    for nome in ('armazenadas', 'funcoes'):
        if open(os.path.join(AQUI, f'{nome}-pc1.sql'), encoding='utf-8').read() != pc1[nome]: falhas.append(f'{nome}-pc1.sql difere do gerado agora')
    b4 = open(os.path.join(B.REF, 'bloco4.sql'), encoding='utf-8').read()
    r9 = B.r9a(b4, 'r9')
    srv = int(list(csv.reader(io.StringIO(roda("select current_setting('server_version_num') as v", 'on')[0].decode())))[1][0])
    tag = {160016: '16.16', 170006: '17.6'}[srv]
    dst = os.path.join(AQUI, 'brutos', time.strftime('%Y%m%d-%H%M', time.gmtime()) + f'-c7-{tag}'); os.makedirs(dst)
    W = lambda n, d: open(os.path.join(dst, n), 'wb').write(d)
    for nome in ('armazenadas', 'funcoes'): W(f'{nome}-r9.sql', r9[nome].encode())
    res = {'servidor': tag, 'server_version_num': srv, 'sha256_entradas_r9a': ent, 'sha256_r9a_congelada': cong,
           'sha256_gerado_build': ger, 'sha256_arquivos': disco | {f'{n}-pc1.sql': sha(pc1[n].encode()) for n in pc1} | {f'{n}-r9.sql': sha(r9[n].encode()) for n in r9},
           'sha256_testa_c7': H(os.path.abspath(__file__)), 'sha256_build_pc1': H(os.path.join(AQUI, 'build-pc1.py')), 'sessoes': {}}
    for scs in ('on', 'off'):
        res['sessoes'][scs] = {}
        for nome in ('armazenadas', 'funcoes'):
            a, ta = roda(r9[nome], scs); b, tb = roda(pc1[nome], scs)
            W(f'c7-{nome}-r9-{scs}.csv', a); W(f'c7-{nome}-pc1-{scs}.csv', b)
            congelado = open(os.path.join(B.R9A, f'{nome}-r9-{scs}.csv'), 'rb').read()
            igual_cong = a == congelado
            if not igual_cong: falhas.append(f'R9 não reproduz {nome}-r9-{scs}.csv')
            A = {r['i']: r for r in csv.DictReader(io.StringIO(a.decode('utf-8'), newline=''))}
            Bq = {r['i']: r for r in csv.DictReader(io.StringIO(b.decode('utf-8'), newline=''))}
            orig = (lambda r: r['original']) if nome == 'armazenadas' else None
            if nome == 'funcoes':
                fx = {str(i): f['definicao'] for i, f in enumerate(csv.DictReader(open(os.path.join(B.R9A, 'final-funcoes.csv'), encoding='utf-8')), 1)}
                orig = lambda r: fx[r['i']]
            cnt = {'linhas_r9': len(A), 'linhas_pc1': len(Bq), 'iguais': 0, 'diferentes_com_comentario': 0, 'diferentes_sem_comentario': 0, 'transicoes': {}}
            lin = []
            if set(A) != set(Bq): falhas.append(f'{nome} {scs}: chaves diferentes entre R9 e PC1')
            for k in sorted(A, key=int):
                ra, rb = A[k], Bq.get(k)
                if rb is None: continue
                o = orig(ra); com = ('--' in o) or ('/*' in o)
                igual = ra == rb
                if igual: cnt['iguais'] += 1; continue
                t = f"{ra['resultado']}->{rb['resultado']}"; cnt['transicoes'][t] = cnt['transicoes'].get(t, 0) + 1
                cnt['diferentes_com_comentario' if com else 'diferentes_sem_comentario'] += 1
                cols = sorted(c for c in ra if ra[c] != rb[c])
                lin.append([k, int(com), ra['resultado'], rb['resultado'], ra['modo'], rb['modo'], ','.join(cols),
                            sha((ra['texto_protegido'] or '').encode())[:16], sha((rb['texto_protegido'] or '').encode())[:16],
                            int('[omitido' in (rb['texto_protegido'] or '')), int('comentário omitido' in (rb['texto_protegido'] or ''))])
                if not com: falhas.append(f'{nome} {scs} i={k}: diferença SEM comentário')
            W(f'c7-{nome}-{scs}.tsv', ('\t'.join(['i', 'com_comentario', 'resultado_r9', 'resultado_pc1', 'modo_r9', 'modo_pc1', 'colunas_diferentes',
                                                   'sha16_texto_r9', 'sha16_texto_pc1', 'pc1_tem_[omitido', 'pc1_tem_marcador_comentario']) + '\n'
                                        + ''.join('\t'.join(map(str, l)) + '\n' for l in lin)).encode())
            cnt['r9_igual_congelado'] = igual_cong; cnt['tempo_s'] = {'r9': round(ta, 1), 'pc1': round(tb, 1)}
            res['sessoes'][scs][nome] = cnt
            print(scs, nome, json.dumps(cnt, ensure_ascii=False), flush=True)
    if H(ORA) != ORA_SHA: falhas.append('oráculo v4 alterado durante a execução')
    res['falhas'] = falhas; res['RESULTADO'] = 'REPROVADO' if falhas else 'APROVADO'
    W('resumo.json', json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True).encode())
    hs = sorted((f, H(os.path.join(dst, f))) for f in os.listdir(dst))
    W('SHA256SUMS', ''.join(f'{h}  {f}\n' for f, h in hs).encode())
    subprocess.run(['gzip', '-9', '-n'] + [os.path.join(dst, f) for f, _ in hs if f.endswith(('.csv', '.tsv', '.sql'))], check=True)
    print(dst, res['RESULTADO'], falhas[:10])
    return 0 if not falhas else 1

def complemento():
    import ast, gzip
    git = lambda *a: subprocess.run(['git', '-C', AQUI] + list(a), capture_output=True, check=True).stdout
    BR = os.path.join(AQUI, 'brutos'); P = 'auditoria/h3b-r10-e2-impl/'
    rj = lambda d: json.load(open(os.path.join(BR, d, 'resumo.json'), encoding='utf-8'))
    def commit_de(d): return git('log', '--diff-filter=A', '--format=%H', '-1', '--', ':(top)' + P + 'brutos/' + d).decode().strip()
    falhas = []; res = {'C7-A/B': {}, 'C7-C': {}, 'C7-D': {}}
    REFS = {'sombra-e2-impl.base.sql': ('20261212-0222-c5-16.16', lambda r: r['sha256']['sombra-e2-impl.base.sql']),
            'testa-c2.py': ('20261212-0008-c2-16.16', lambda r: r['sha256']['testa-c2.py']),
            'testa-c3.py': ('20261212-0032-c3-16.16', lambda r: r['sha256']['testa-c3.py']),
            'testa-c4.py': ('20261211-2352-c4-16.16', lambda r: r['sha256']['testa-c4.py']),
            'testa-c5.py': ('20261212-0222-c5-16.16', lambda r: r['sha256']['testa-c5.py']),
            'testa-c6.py': ('20261212-1304-c6-16.16', lambda r: r['sha256_testa_c6']),
            'testa-c1.py': ('20261212-0008-c1-16.16', None)}
    for f, (d, get) in REFS.items():
        c = commit_de(d)
        if get: ref, fonte = get(rj(d)), f'brutos/{d}/resumo.json'
        else: ref, fonte = sha(git('show', f'{c}:{P}{f}')), f'git show {c[:8]}:{f} (commit dos brutos {d})'
        atual = H(os.path.join(AQUI, f))
        ult = git('log', '--format=%H', '-1', '--', ':(top)' + P + f).decode().strip()
        anc = subprocess.run(['git', '-C', AQUI, 'merge-base', '--is-ancestor', ult, c]).returncode == 0
        res['C7-A/B'][f] = {'referencia': ref, 'fonte': fonte, 'atual': atual, 'igual': atual == ref, 'ultimo_commit_do_arquivo': ult[:8],
                            'commit_da_execucao_de_referencia': c[:8], 'ultimo_commit_e_ancestral': anc}
        if atual != ref or not anc: falhas.append(f'C7-A/B {f}')
    # C7-C
    old = ast.parse(git('show', f'ac22fa03^:{P}build-pc1.py').decode()); new = ast.parse(open(os.path.join(AQUI, 'build-pc1.py'), encoding='utf-8').read())
    nome = lambda n: n.name if isinstance(n, (ast.FunctionDef, ast.ClassDef)) else (n.targets[0].id if isinstance(n, ast.Assign) and isinstance(n.targets[0], ast.Name) else ('__main__' if isinstance(n, ast.If) else ('import' if isinstance(n, (ast.Import, ast.ImportFrom)) else ast.dump(n)[:40])))
    O = {nome(n): n for n in old.body if nome(n) not in ('import', '__main__')}; N = {nome(n): n for n in new.body if nome(n) not in ('import', '__main__')}
    iguais = {k: (k in N and ast.dump(O[k]) == ast.dump(N[k])) for k in O}
    novos = sorted(set(N) - set(O))
    imp = lambda t: sorted(a.name for n in t.body if isinstance(n, ast.Import) for a in n.names)
    mo = [n for n in old.body if nome(n) == '__main__'][0].body; mn = [n for n in new.body if nome(n) == '__main__'][0].body
    prefixo = [ast.dump(x) for x in mn[:len(mo)]] == [ast.dump(x) for x in mo]
    extra = ''.join(ast.dump(x) for x in mn[len(mo):])
    res['C7-C'] = {'nos_antigos_iguais': iguais, 'nos_novos': novos, 'imports_antigos': imp(old), 'imports_novos': imp(new),
                   'main_antigo_e_prefixo': prefixo, 'acrescimo_main_so_r9a': ("attr='items'" in extra and "id='r9a'" in extra and len(mn) - len(mo) == 1)}
    if not all(iguais.values()) or novos != ['R9A', 'R9A_SHA', 'r9a', 'r9a_sha'] or set(imp(new)) - set(imp(old)) != {'shutil', 'subprocess', 'tempfile'} \
       or not set(imp(old)) <= set(imp(new)) or not prefixo or not res['C7-C']['acrescimo_main_so_r9a']: falhas.append('C7-C')
    # C7-D
    sys.path.insert(0, AQUI); import alin_ref3 as L
    ML, MB = '-- comentário omitido', '/* comentário omitido */'
    fx = {str(i): f['definicao'] for i, f in enumerate(csv.DictReader(open(os.path.join(B.R9A, 'final-funcoes.csv'), encoding='utf-8')), 1)}
    lin = []
    for d in ('20261212-1313-c7-16.16', '20261212-1313-c7-17.6'):
        for scs in ('on', 'off'):
            le = lambda n: {r['i']: r for r in csv.DictReader(io.StringIO(gzip.open(os.path.join(BR, d, n + '.gz')).read().decode('utf-8'), newline=''))}
            A, Bq = le(f'c7-funcoes-r9-{scs}.csv'), le(f'c7-funcoes-pc1-{scs}.csv')
            dif = sorted((k for k in A if A[k] != Bq[k]), key=int)
            res['C7-D'][f'{d}/{scs}'] = len(dif)
            for k in dif:
                o = fx[k]; t = Bq[k]['texto_protegido'] or ''
                ok = {}
                for m in ('on', 'off'):
                    To, Tt = L.lex(o, m), L.lex(t, m)
                    co = [x for kk, x in To if kk == 'com']; ct = [x for kk, x in Tt if kk == 'com']
                    ok[m] = (len(co) > 0 and [(kk, x) for kk, x in To if kk not in ('com', 'esp')] == [(kk, x) for kk, x in Tt if kk not in ('com', 'esp')]
                             and ct == [ML if x.startswith('--') else MB for x in co]
                             and not any(x in t for x in co if x not in (ML, MB)))
                    ok[m + '_n'] = len(co)
                r9_ok = A[k]['resultado'] == 'INALTERADO' and (A[k]['texto_protegido'] or '') == ''
                lin.append([d, scs, k, A[k]['nome'], ok['on_n'], int(r9_ok), int(ok['on']), int(ok['off'])])
                if not (r9_ok and ok['on'] and ok['off']): falhas.append(f'C7-D {d} {scs} i={k}')
    if any(v != 29 for v in res['C7-D'].values()): falhas.append('C7-D: número de diferenças != 29')
    res['falhas'] = falhas; res['RESULTADO'] = 'REPROVADO' if falhas else 'APROVADO'
    res['sha256_testa_c7'] = H(os.path.abspath(__file__))
    dst = os.path.join(BR, time.strftime('%Y%m%d-%H%M', time.gmtime()) + '-c7comp'); os.makedirs(dst)
    open(os.path.join(dst, 'c7d-29-funcoes.tsv'), 'w', encoding='utf-8').write('\t'.join(['execucao', 'sessao', 'i', 'funcao', 'comentarios_no_original', 'r9_inalterado', 'ligado_ao_comentario_on', 'ligado_ao_comentario_off']) + '\n' + ''.join('\t'.join(map(str, l)) + '\n' for l in lin))
    open(os.path.join(dst, 'resumo.json'), 'w', encoding='utf-8').write(json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True))
    hs = sorted((f, H(os.path.join(dst, f))) for f in os.listdir(dst))
    open(os.path.join(dst, 'SHA256SUMS'), 'w').write(''.join(f'{h}  {f}\n' for f, h in hs))
    print(json.dumps({k: res[k] for k in ('C7-D', 'falhas', 'RESULTADO')}, ensure_ascii=False)); print(dst)
    return 0 if not falhas else 1

if __name__ == '__main__':
    sys.exit(complemento() if '--complemento' in sys.argv else main())

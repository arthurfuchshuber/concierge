# L1.1 · C2: testa as regras da PC-1r e a varredura independente escritas em SQL (c2sql.py, trecho C2 do
# engine-pc1.sql) contra o modelo versionado pc1r_l1_ref.py (VERSAO = server_version_num do servidor), em cada sessão
# (standard_conforming_strings on e off), no servidor indicado por PGHOST/PGPORT.
#   T4  trecho (lexer C1 + C2) sobre pc1_entrada, por população:
#       PC  textos dos casos congelados (adendo, revisão 3, casos-l1.tsv), campos definicao e qual;
#       DF  40.000 textos aleatórios da diferencia-modelo-l1.py (semente 20261211), definicao e qual;
#       RI  30.000 textos aleatórios num alfabeto rico (semente 1: AS/corpo, aninhamento, U&, escapes, números e
#           parâmetros com lixo, UESCAPE, \v, CR), definicao e qual;
#       FZ  gerador textos(3) do fuzz-estrutura-pc1r3.py (revisão 3), copiado por execução do próprio arquivo;
#       (só textos com '--' ou '/*': os demais não entram em pc1_entrada, D-L1-7)
#       Critério: estado, regra, saída e comentarios_mascarados iguais ao modelo. Uma diferença só é EXPLICADA
#       quando (a) os tokens do lexer E1 SQL (aprovado, C1) diferem dos tokens do lexer Python do modelo
#       (alin_ref3.lex) para aquele texto e (b) o modelo, recebendo os tokens da E1 SQL no lugar dos seus, dá o
#       mesmo resultado do SQL. Toda diferença explicada é listada; diferença não explicada reprova.
#   T5  casos congelados com esperado por versão: casos-l1.tsv (estado/regra por versão; cm só fora de MASCARADO,
#       porque a coluna cm é a FINAL, depois da PC1-I2) e
#       casos-l1-limites.tsv mais LG-01 (estado/regra/cm e saída da etapa como sha256:octetos).
#   T6  integração: os textos da PC dentro do motor inteiro (b0 -> textos -> pc1_entrada -> ... -> pc1_res), com
#       a mesma saída do T4 (prova que o trecho funciona com a entrada real do motor).
# A regressão de C1 (lexer intacto, R9 com saída idêntica) é feita rodando testa-c1.py com o motor C1+C2.
# Saídas brutas em brutos/<UTC>-c2-<servidor>/ (stdout do psql em bytes, sem conversão de fim de linha), resumo.json,
# SHA256SUMS sobre o conteúdo descomprimido, depois gzip -9 -n.
# Uso (na pasta): AUD=... PSQL="runuser -u postgres -- psql" [PGHOST=/tmp PGPORT=5437] python3 -I -B testa-c2.py
import csv, glob, hashlib, importlib.util, io, json, os, random, shlex, subprocess, sys, tempfile, time
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
spec = importlib.util.spec_from_file_location('testa_c1', os.path.join(AQUI, 'testa-c1.py'))
C1 = importlib.util.module_from_spec(spec); spec.loader.exec_module(C1)        # confere as 17 bases e engine-pc1.sql
B = C1.B; ENG = C1.ENG
import pc1r_l1_ref as N, alin_ref3 as L
TRECHO = B.trecho_lexer(ENG) + '\n' + B.trecho_c2(ENG)
PSQL = shlex.split(os.environ.get('PSQL', 'psql'))
dec = lambda s: s.replace('{{CR}}', '\r').replace('{{NL}}', '\n').replace('{{VT}}', '\x0b').replace('{{TAB}}', '\t').replace('{{U+00A0}}', '\xa0')
sha = lambda b: hashlib.sha256(b).hexdigest()
tem = lambda t: '--' in t or '/*' in t

def roda(sql, scs):
    d = tempfile.mkdtemp(); os.chmod(d, 0o755); p = os.path.join(d, 'q.sql')
    open(p, 'w', encoding='utf-8').write(sql); os.chmod(p, 0o644)
    env = dict(os.environ, PGOPTIONS=f'-c default_transaction_read_only=on -c standard_conforming_strings={scs} -c jit=off')
    t0 = time.perf_counter()
    r = subprocess.run(PSQL + ['-X', '-q', '--csv', '-v', 'ON_ERROR_STOP=1', '-d', 't3', '-f', p], capture_output=True, env=env)
    if r.returncode != 0: raise RuntimeError(r.stderr.decode('utf-8', 'replace')[:3000])
    return r.stdout, time.perf_counter() - t0
def linhas(b): return list(csv.reader(io.StringIO(b.decode('utf-8'), newline='')))[1:]

# ---------------- populações ----------------
def pop_pc():
    T = set()
    for f in sorted(glob.glob(os.path.join(AQUI, '..', 'h3b-r10-e2-adendo', 'casos-*.tsv')) + glob.glob(os.path.join(AQUI, '..', 'h3b-r10-e2-revisao3', 'casos-*.tsv'))) + [os.path.join(AQUI, 'casos-l1.tsv')]:
        for r in csv.DictReader(open(f, encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE):
            for k in ('texto', 'entrada'):
                if r.get(k) and not r[k].startswith('GERADO:'): T.add(dec(r[k]))
    return [(c, t) for t in sorted(T) if tem(t) for c in ('definicao', 'qual')]
def pop_df():
    rnd = random.Random(20261211); T = set()
    ALF = ["'", "''", "--", "/*", "*/", "$", "$$", "$function$", "$f$", "\n", "\r", "\x0b", " ", "\t", "E'", "U&'", "\\", '"', "a", "b", "1", "1_0", ".5", "x", "AS", "(", ")", "||", ",", ";", "-", "/", "*", "é"]
    for _ in range(40000): T.add(''.join(rnd.choice(ALF) for _ in range(rnd.randint(1, 18))))
    return [(c, t) for t in sorted(T) if tem(t) for c in ('definicao', 'qual')]
def pop_ri():
    rnd = random.Random(1); T = set()
    A2 = ["'", "''", "--", "/*", "*/", "/**/", "$", "$$", "$f$", "$a$", "$function$", " AS ", " as ", "aſ", "AS", "\n", "\r", "\x0b", " ", "\t", "\f",
          "E'", "e'", "N'", "B'", "X'", "U&'", 'u&"', "\\", "\\u", "\\U", "\\+00", "\\0041", '"', '""', "a", "1", "1_0", "1__0", ".5", "1.", "1..", "1e", "1e+", "1e5",
          "0x1F", "0x", "0b2", "$1", "$1a", "x", "UESCAPE", "uescape", "(", ")", "||", ",", ";", "-", "/", "*", "é", "é", "-- c\n", "'\n'", "begin ", "end;"]
    for _ in range(30000): T.add(''.join(rnd.choice(A2) for _ in range(rnd.randint(1, 30))))
    return [(c, t) for t in sorted(T) if tem(t) for c in ('definicao', 'qual')]
FZF = os.path.join(AQUI, '..', 'h3b-r10-e2-revisao3', 'fuzz-estrutura-pc1r3.py')
def pop_fz():
    src = open(FZF, encoding='utf-8').read(); src = src[src.index('ALF = '):src.index('TX = list')]
    g = {}; exec('import itertools, random\n' + src, g)
    vis = set(); out = []
    for c, t in g['textos'](3):
        if tem(t) and (c, t) not in vis: vis.add((c, t)); out.append((c, t))
    return out

# ---------------- T4 ----------------
KIND = {'espaco': 'esp', 'comentario': 'com', 'delim_funcao': 'delim', 'parametro': 'param', 'literal_dolar': 'lit', 'literal': 'lit',
        'ident_unicode': 'qid', 'ident_aspas': 'qid', 'numero': 'num', 'identificador': 'ident', 'operador': 'op'}
def kinds(toks, md): return [(KIND.get(tp, 'erro' if tp.startswith('erro') else '?'), x) for mm, tp, x in toks if mm == md]
def modelo_injetado(c, t, toks):
    m = {md: kinds(toks, md) for md in ('on', 'off')}; orig = L.lex
    L.lex = lambda texto, scs='on': m[scs] if texto == t else orig(texto, scs)
    try: return N.pc1r3(c, t)
    finally: L.lex = orig
def q(x): return "E'" + x.replace('\\', '\\\\').replace("'", "''") + "'"
FIM_T4 = ("pc1_fim_teste as (select 1)\nselect r.id, r.estado, r.regra, r.saida, coalesce(r.cm::text, 'None') as cm,\n"
          "       (select json_agg(json_build_array(t.modo, t.tipo, t.tok) order by t.modo, t.n) from pc1_tok t where t.id = r.id) as tokens\n"
          "from pc1_res r order by r.id;\n")
def t4(itens, scs, W, nome, lote=1500):
    div, expl, tempo, n = [], [], 0.0, 0
    for k in range(0, len(itens), lote):
        parte = itens[k:k + lote]
        v = ',\n'.join(f"({i}, array['x', '{c}'], {q(t)})" for i, (c, t) in enumerate(parte, k))
        out, tt = roda(f"with recursive pc1_entrada(id, caminho, texto) as (values\n{v}\n),\n{TRECHO}\n{FIM_T4}", scs); tempo += tt
        W(f'T4-{nome}-{scs}-{k // lote:03d}.csv', out)
        got = {}
        for r in linhas(out): got[int(r[0])] = ((r[1], r[2], r[3], None if r[4] == 'None' else int(r[4])), json.loads(r[5]) if r[5] else None)
        for i, (c, t) in enumerate(parte, k):
            n += 1; e = N.pc1r3(c, t); g = got.get(i)
            if g is None: div.append((c, t, e, None, 'sem linha')); continue
            if g[0] == e: continue
            if g[1] and (kinds(g[1], 'on') != L.lex(t, 'on') or kinds(g[1], 'off') != L.lex(t, 'off')) and modelo_injetado(c, t, g[1]) == g[0]:
                expl.append((c, t, e[:2], g[0][:2]))
            else: div.append((c, t, e, g[0], ''))
    return {'itens': n, 'divergencias': len(div), 'explicadas_lexer_e1': len(expl), 'tempo_s': round(tempo, 2),
            'exemplos_div': [repr(x)[:400] for x in div[:20]], 'explicadas': [repr(x)[:300] for x in expl]}

# ---------------- T5 ----------------
def t5(scs, srv, W):
    res = {}
    rows = list(csv.DictReader(open(os.path.join(AQUI, 'casos-l1.tsv'), encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE))
    vv = '16' if srv < 170000 else '17'
    src = open(os.path.join(AQUI, 'gera-casos-l1-limites.py'), encoding='utf-8').read(); src = src[src.index('LIM_OCT'):src.index('def mede_e1')]
    g = {}; exec(src, g); GER = {c[0]: c[2] for c in g['C']}
    FN = 'CREATE OR REPLACE FUNCTION public.f() RETURNS void LANGUAGE plpgsql AS $function$'
    GER['LG-01'] = FN + "begin perform 1; end; " * 12000 + "-- c\n$function$"
    itens = []
    for r in rows:
        t = GER[r['id']] if r['texto'].startswith('GERADO:') else dec(r['texto'])
        # cm_16/cm_17 de casos-l1.tsv é o valor FINAL (depois da reinserção PC1-I2, C3): para MASCARADO_PC1 não é o
        # cm da etapa (correção do teste após a 1ª execução, 6aee6fe); o cm da etapa de MASCARADO é conferido no T4.
        cmf = None if r[f'cm_{vv}'] == 'None' else int(r[f'cm_{vv}'])
        esp = (r[f'estado_{vv}'], r[f'regra_{vv}'], None, 'NAO_CONFERIR' if r[f'estado_{vv}'] == 'MASCARADO_PC1' else cmf)
        itens.append((r['id'], r['campo'], t, esp))
    for r in csv.DictReader(open(os.path.join(AQUI, 'casos-l1-limites.tsv'), encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE):
        t = GER[r['id']]; assert sha(t.encode()) == r['sha256_texto']
        itens.append((r['id'], r['campo'], t, (r[f'estado_{vv}'], r[f'regra_{vv}'], r[f'saida_etapa_{vv}'], None if r[f'cm_{vv}'] in ('None', '') else int(r[f'cm_{vv}']))))
    fora = [(cid, e[1]) for cid, c, t, e in itens if c not in N.CAMPOS_SQL or not tem(t)]
    itens = [x for x in itens if x[1] in N.CAMPOS_SQL and tem(x[2])]
    v = ',\n'.join(f"({i}, array['x', '{c}'], {q(t)})" for i, (_, c, t, _) in enumerate(itens))
    out, tt = roda(f"with recursive pc1_entrada(id, caminho, texto) as (values\n{v}\n),\n{TRECHO}\npc1_fim_teste as (select 1)\n"
                   "select r.id, r.estado, r.regra, encode(sha256(convert_to(r.saida, 'UTF8')), 'hex') || ':' || octet_length(r.saida), "
                   "coalesce(r.cm::text, 'None'), case when octet_length(r.saida) < 200 then r.saida end from pc1_res r order by r.id;\n", scs)
    W(f'T5-{scs}.csv', out)
    got = {int(r[0]): r for r in linhas(out)}
    falhas = []
    for i, (cid, c, t, (est, reg, sai, cm)) in enumerate(itens):
        r = got.get(i)
        if r is None: falhas.append((cid, 'sem linha')); continue
        ok = r[1] == est and r[2] == reg and (cm == 'NAO_CONFERIR' or (None if r[4] == 'None' else int(r[4])) == cm)
        if sai and sai.startswith('sha256:'): ok = ok and 'sha256:' + r[3] == sai
        if not ok: falhas.append((cid, est, reg, cm, sai, r[1:5]))
    falhas += [(cid, 'fora da entrada (D-L1-7) com esperado', g) for cid, g in fora if g not in ('R1', 'R2')]
    return {'itens': len(itens), 'fora_da_entrada_R1_R2': fora, 'falhas': [repr(x)[:300] for x in falhas], 'tempo_s': round(tt, 2)}

# ---------------- T6 ----------------
def t6(itens, scs, W, lote=1500):
    dif = 0; tempo = 0.0
    for k in range(0, len(itens), lote):
        parte = itens[k:k + lote]
        v = ',\n'.join(f"('{i}', jsonb_build_object('{c}', {q(t)}))" for i, (c, t) in enumerate(parte, k))
        a, ta = roda(f"with recursive b0(id, resultado) as (values\n{v}\n),\n{ENG}\n"
                     "select r.id, r.estado, r.regra, r.saida, coalesce(r.cm::text, 'None') from pc1_res r order by r.id::int;\n", scs)
        v2 = ',\n'.join(f"('{i}', array['{c}'], {q(t)})" for i, (c, t) in enumerate(parte, k))
        b, tb = roda(f"with recursive pc1_entrada(id, caminho, texto) as (values\n{v2}\n),\n{TRECHO}\npc1_fim_teste as (select 1)\n"
                     "select r.id, r.estado, r.regra, r.saida, coalesce(r.cm::text, 'None') from pc1_res r order by r.id::int;\n", scs)
        W(f'T6-{scs}-{k // lote:03d}-motor.csv', a); W(f'T6-{scs}-{k // lote:03d}-trecho.csv', b); tempo += ta
        if a != b: dif += 1
    return {'itens': len(itens), 'lotes_diferentes': dif, 'tempo_motor_s': round(tempo, 2)}

def main():
    srv = int(linhas(roda("select current_setting('server_version_num')", 'on')[0])[0][0])
    tag = {160016: '16.16', 170006: '17.6'}[srv]; N.VERSAO = srv
    dst = os.path.join(AQUI, 'brutos', time.strftime('%Y%m%d-%H%M', time.gmtime()) + f'-c2-{tag}'); os.makedirs(dst)
    def W(nome, dado):
        open(os.path.join(dst, nome), 'wb' if isinstance(dado, bytes) else 'w', **({} if isinstance(dado, bytes) else {'encoding': 'utf-8'})).write(dado)
    H = lambda p: sha(open(os.path.join(AQUI, p), 'rb').read())
    res = {'servidor': tag, 'server_version_num': srv, 'modelo_VERSAO': N.VERSAO,
           'sha256': {p: H(p) for p in ('engine-pc1.sql', 'c2sql.py', 'build-pc1.py', 'testa-c2.py', 'pc1r_l1_ref.py', 'alin_ref3.py', 'casos-l1.tsv', 'casos-l1-limites.tsv')},
           'sha256_fuzz_revisao3': sha(open(FZF, 'rb').read()), 'T4': {}, 'T5': {}, 'T6': {}}
    P = {'PC': pop_pc(), 'DF': pop_df(), 'RI': pop_ri(), 'FZ': pop_fz()}
    res['populacoes'] = {k: len(v) for k, v in P.items()}
    for scs in ('on', 'off'):
        for nome, itens in P.items():
            res['T4'][f'{nome}/{scs}'] = t4(itens, scs, W, nome); print(nome, scs, res['T4'][f'{nome}/{scs}']['divergencias'], flush=True)
        res['T5'][scs] = t5(scs, srv, W); print('T5', scs, len(res['T5'][scs]['falhas']), flush=True)
        res['T6'][scs] = t6(P['PC'], scs, W); print('T6', scs, res['T6'][scs]['lotes_diferentes'], flush=True)
    ok = (all(v['divergencias'] == 0 for v in res['T4'].values()) and all(not v['falhas'] for v in res['T5'].values())
          and all(v['lotes_diferentes'] == 0 for v in res['T6'].values()))
    res['RESULTADO'] = 'APROVADO' if ok else 'REPROVADO'
    W('resumo.json', json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True))
    hs = sorted((f, sha(open(os.path.join(dst, f), 'rb').read())) for f in os.listdir(dst))
    W('SHA256SUMS', ''.join(f'{h}  {f}\n' for f, h in hs))
    subprocess.run(['gzip', '-9', '-n'] + [os.path.join(dst, f) for f, _ in hs if f.endswith('.csv')], check=True)
    print(dst, res['RESULTADO'])
    return 0 if ok else 1

if __name__ == '__main__':
    sys.exit(main())

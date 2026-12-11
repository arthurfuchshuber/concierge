# L1.1 · teste do componente C1 (lexer E1 dentro do motor), conforme CONGELAMENTO-L1-AJUSTES.md §1.
# Autor: Claude (NÃO independente). Só leitura nos bancos (default_transaction_read_only=on).
# Para UM servidor (o do ambiente PGHOST/PGPORT) e as duas sessões (standard_conforming_strings on/off):
#   T1 lexer, unidade: o trecho do lexer, recortado BYTE A BYTE de engine-pc1.sql entre os marcadores, roda sobre as
#      populações P1–P4 e é comparado com sombra-e1.sql congelado (mesmo servidor, mesma sessão): lexavel, sequência
#      (n, pos, tipo, sha256 do token em UTF-8) nas leituras on/off, tokens e reconstroi.
#   T2 lexer, no motor: engine-pc1.sql inteiro, com os textos de P1–P4 que têm '--' ou '/*' no campo 'qual' do b0;
#      tokens do motor (pc1_tok) = referência; e textos sem comentário não entram no lexer (D-L1-7).
#   T3 preservação da R9: saída (protegido + contagem; nos blocos, a saída inteira) de engine.sql x engine-pc1.sql,
#      byte a byte, no oráculo (935), na R9A (529 expressões + 217 funções) e nos blocos 1–4 sobre t3, t9 e tpol
#      (os dois motores na MESMA transação, para o relógio ser o mesmo).
# Saídas brutas (sem texto de segredo: só sha256) em brutos/<AAAAMMDD-HHMM>-c1-<servidor>/. Uso:
#   AUD=<auditoria de 2e59ed3> PSQL="runuser -u postgres -- psql" [PGHOST=/tmp PGPORT=5437] python3 -I -B testa-c1.py
import csv, hashlib, importlib.util, io, json, os, re, shlex, subprocess, sys, tempfile, time
AQUI = os.path.dirname(os.path.abspath(__file__)); RAIZ = os.path.join(AQUI, '..')
AUD = os.environ['AUD']; PSQL = shlex.split(os.environ.get('PSQL', 'psql'))
csv.field_size_limit(10**9)
REF = os.path.join(RAIZ, 'h3b-r10-pacote-auditoria-pc1r', 'referencia', 'auditoria')
spec = importlib.util.spec_from_file_location('build_pc1', os.path.join(AQUI, 'build-pc1.py'))
B = importlib.util.module_from_spec(spec); spec.loader.exec_module(B)

# ---- bases e código: conferência antes de rodar ----
_P = 'h3b-r10-pacote-auditoria-pc1r/referencia/auditoria/'
BASES = {  # CONGELAMENTO-L1.md §1 (caminhos relativos a auditoria/)
    _P + 'h3b-coleta/engine.sql': '43502ea50762efe7560f3cb013195e0549498f5c523a55b5db935d5fd75fda40',
    _P + 'h3b-coleta/build9.py': '22bdc05a95b70940161d8feafbf458561011c01092eb9ad963606bd06d69854b',
    _P + 'h3b-coleta/assemble9.py': 'a5d951aadd8be0b7c504a814acaedb9c9926a19c88030fd55f198efecb1f6a38',
    _P + 'h3b-coleta/casos-teste.tsv': '6275bf58f16648484f0e816c60e51ea88ff30bece60521c0826a240297e1e561',
    _P + 'h3b-r10-desenho-v4/oraculo-r10-v4.tsv': 'a74585581f4a49154e749d1771abb07a32cf9410378b48f391a23c9751e107eb',
    'h3b-r10-e1/sombra-e1.sql': '6771ac7d0195f650f053dfcace22e48c359e4117b4d92d0a067bd1476a50cb7f',
    'h3b-r10-e2/sombra-e2.base.sql': '3d00d5465d2e53b27e79e13699b9cbd70c6c4f436eed21e66b80736d2fb79735',
    'h3b-r10-e2-revisao3/pc1r3_ref.py': '932ca5bf3f66b2ea579840ec7715a8ae0427420580c04aec4aba157e9927f4bf',
    'h3b-r10-e2-revisao3/alin_ref3.py': 'b46eb9b9e74a9a730281af86dd1038e8dab7d2af347e4a2b0ab1dfdcdfef43c9',
    'h3b-r10-e2-revisao3/correcao-congelamento-revisao3.tsv': 'ee294c6a11becbeb561e81ffa0a484c2f2606acedd55c4b1f2949af8fed90b68',
    'h3b-r10-e2-adendo/supersede-pc1-proposto.tsv': '1f9db0c212d103cc3790766283137b4afed3662ef9b81585e41477cf6c5b8d65',
    'h3b-r10-e2-adendo/casos-aceitacao-pc1.tsv': '75948a28553b6020d386398b7a75aadb0089e1f7d4a0e578c95b25c6c12944f4',
    'h3b-r10-e2-adendo/casos-correcao-f1f2.tsv': '20a320f44df5ea4118c0d63bd44e86c3aabd3a1cc200d324553fd7b712ccb67d',
    'h3b-r10-e2-adendo/casos-correcao-f1f2-ap2.tsv': 'e6082527dbc76d65b6906cfff835ec6d809b65da60d84960f5e889cb9c9bcf64',
    'h3b-r10-e2-adendo/correcao-congelamento-f1-17.tsv': '63b55e328466aa929d40532bce8c8c40696c73e17529a115473d12f64edbbbcf',
    'h3b-r10-e2-p6/catalogo-relogio-p6.tsv': '631f658eba4d2f1b810827247339d79a8a05bb0af20bcf257cef35ffa77bb768',
    'h3b-r10-e2-p6/testes-negativos-p6.tsv': '2a0fa9f1674a2ddb5f8c66045fcb5c34c1a724ea3e19f72f65ab94d242b934e3',
}
assert len(BASES) == 17
for p, h in BASES.items():
    if hashlib.sha256(open(os.path.join(RAIZ, p), 'rb').read()).hexdigest() != h: sys.exit(f'BASE ALTERADA: {p}')
ENG0 = open(os.path.join(REF, 'h3b-coleta', 'engine.sql'), encoding='utf-8').read()
ENG = open(os.path.join(AQUI, 'engine-pc1.sql'), encoding='utf-8').read()
if ENG != B.motor(): sys.exit('engine-pc1.sql difere do gerado por build-pc1.py')
TRECHO = B.trecho_lexer(ENG)
E1SQL = open(os.path.join(RAIZ, 'h3b-r10-e1', 'sombra-e1.sql'), encoding='utf-8').read()

def q(x):
    if x is None: return 'null::text'
    if '\\' in x: return "E'" + x.replace('\\', '\\\\').replace("'", "''") + "'"
    return "'" + x.replace("'", "''") + "'"

def roda(sql, scs, banco='t3'):
    d = tempfile.mkdtemp(); os.chmod(d, 0o755); p = os.path.join(d, 'q.sql')
    open(p, 'w', encoding='utf-8').write(sql); os.chmod(p, 0o644)
    env = dict(os.environ, PGOPTIONS=f'-c default_transaction_read_only=on -c standard_conforming_strings={scs} -c jit=off')
    t0 = time.perf_counter()
    r = subprocess.run(PSQL + ['-X', '-q', '--csv', '-v', 'ON_ERROR_STOP=1', '-d', banco, '-f', p], capture_output=True, text=True, env=env)
    if r.returncode != 0: raise RuntimeError(r.stderr[:3000])
    return r.stdout, time.perf_counter() - t0

def linhas(t): return list(csv.reader(io.StringIO(t)))

# ---- populações (CONGELAMENTO-L1-AJUSTES.md §1.1) ----
def p1():
    src = open(os.path.join(RAIZ, 'h3b-r10-e1', 'testa-regressao-e1.py'), encoding='utf-8').read()
    src = src[:src.index('sql = consulta(')]
    g = {'__name__': 'p1'}; argv = sys.argv; sys.argv = ['x', AUD]; cwd = os.getcwd()
    sys.path.insert(0, os.path.join(RAIZ, 'h3b-r10-e1')); os.chdir(os.path.join(RAIZ, 'h3b-r10-e1'))
    try: exec(compile(src, 'testa-regressao-e1.py', 'exec'), g)
    finally: sys.argv = argv; os.chdir(cwd)
    return [t for _, t, _, _ in g['E']]
def p2():
    return [r['texto'] for r in csv.DictReader(open(os.path.join(RAIZ, 'h3b-r10-e2', 'textos-e2.tsv'), encoding='utf-8'), delimiter='\t')]
def p3():
    return [json.loads(l)['texto'] for f in ('casos-e1.jsonl', 'casos-e1-aud1.jsonl', 'casos-e1-compl.jsonl')
            for l in open(os.path.join(RAIZ, 'h3b-r10-e1', f), encoding='utf-8') if l.strip()]
def p4():
    src = open(os.path.join(AQUI, 'gera-casos-l1-limites.py'), encoding='utf-8').read()
    g = {}; exec(compile(src[src.index('LIM_OCT, LIM_TOK'):src.index('def mede_e1')], 'gera-casos-l1-limites.py', 'exec'), g)
    esper = {r['id']: r['sha256_texto'] for r in csv.DictReader(open(os.path.join(AQUI, 'casos-l1-limites.tsv'), encoding='utf-8'), delimiter='\t')}
    out = []
    for c in g['C']:
        assert hashlib.sha256(c[2].encode()).hexdigest() == esper[c[0]], c[0]; out.append(c[2])
    fn = 'CREATE OR REPLACE FUNCTION public.f() RETURNS void LANGUAGE plpgsql AS $function$'
    out.append(fn + 'begin perform 1; end; ' * 12000 + '-- c\n$function$')          # LG-01 (gera-casos-l1.py)
    return out
POP = {'P1': p1(), 'P2': p2(), 'P3': p3(), 'P4': p4()}
assert [len(POP[k]) for k in POP] == [1949, 298, 106, 8], [len(POP[k]) for k in POP]

# ---- consultas ----
FINAL_REF = """select 'E' as k, e.id, '' as modo, '' as n, '' as pos, '' as tipo, e.lexavel::text as h from sb_ent e
union all select 'R', r.id, r.modo, r.tokens::text, '', '', r.reconstroi::text from sb_rec r
union all select 'T', t.id, t.modo, t.n::text, t.pos::text, t.tipo, encode(sha256(convert_to(t.tok, 'UTF8')), 'hex') from sb_tok t
order by 1, 2, 3, 4"""
FINAL_MOT = FINAL_REF.replace('sb_ent', 'pc1_ent').replace('sb_rec', 'pc1_rec').replace('sb_tok', 'pc1_tok')

def q_ref(textos, pref):
    v = ',\n'.join(f"({q(pref + str(i))}, {q(t)}, null::text, 'sql')" for i, t in enumerate(textos))
    return f"with entradas_sombra(id, texto, candidata, modo_residual) as (values\n{v}\n),\n{E1SQL}\n{FINAL_REF};\n"

def q_mot(textos, pref):
    v = ',\n'.join(f"({q(pref + str(i))}, array['qual'], {q(t)})" for i, t in enumerate(textos))
    return f"with recursive pc1_entrada(id, caminho, texto) as (values\n{v}\n),\n{TRECHO}\npc1_fim_teste as (select 1)\n{FINAL_MOT};\n"

def q_integrado(textos, pref):
    v = ',\n'.join(f"({q(pref + str(i))}, jsonb_build_object('qual', {q(t)}))" for i, t in enumerate(textos))
    fin = FINAL_MOT.replace("select 'E' as k, e.id,", "select 'E' as k, e.id || '|' || array_to_string(e.caminho, '.'),") \
                   .replace("select 'R', r.id,", "select 'R', r.id || '|' || array_to_string(r.caminho, '.'),") \
                   .replace("select 'T', t.id,", "select 'T', t.id || '|' || array_to_string(t.caminho, '.'),")
    return f"with recursive b0(id, resultado) as (values\n{v}\n),\n{ENG}\n{fin};\n"

FIM_R9 = """
select b.id, encode(sha256(convert_to(p.doc::text, 'UTF8')), 'hex') as doc,
       encode(sha256(convert_to(to_jsonb(c)::text, 'UTF8')), 'hex') as contagem
from b0 b join protegido p on p.id = b.id left join contagem c on c.id = b.id order by 1;
"""
def oraculo_pre(lote):
    vals = ',\n'.join('(' + ', '.join(q(x) for x in (o['chave'], o['campo'], o['coluna'], o['entrada'])) + ')' for o in lote)
    return (f"with recursive casos(chave, campo, coluna, entrada) as (values\n{vals}\n),\nb0 as (\n  select c.chave as id,\n"
            "         case when c.coluna = '' then jsonb_build_object(c.campo, c.entrada)\n"
            "              else jsonb_build_object('column_name', c.coluna, c.campo, c.entrada) end as resultado\n  from casos c\n),\n")
ORA = list(csv.DictReader(open(os.path.join(REF, 'h3b-r10-desenho-v4', 'oraculo-r10-v4.tsv'), encoding='utf-8'), delimiter='\t'))
assert len(ORA) == 935
R9A = os.path.join(AUD, 'h3b-coleta-r9a')
ARM = [(r['campo'], r['original']) for r in csv.DictReader(open(os.path.join(R9A, 'armazenadas-r9-on.csv'), encoding='utf-8'))]
FUN = [('definicao', r['definicao']) for r in csv.DictReader(open(os.path.join(R9A, 'final-funcoes.csv'), encoding='utf-8'))]
assert len(ARM) == 529 and len(FUN) == 217
def r9a_pre(itens):
    v = ',\n'.join(f"({q(str(i))}, jsonb_build_object({q(c)}, {q(t)}))" for i, (c, t) in enumerate(itens, 1))
    return f"with recursive b0(id, resultado) as (values\n{v}\n),\n"

def main():
    srv = linhas(roda("select current_setting('server_version_num')", 'on')[0])[1][0]
    tag = {'160016': '16.16', '170006': '17.6'}[srv]
    dst = os.path.join(AQUI, 'brutos', time.strftime('%Y%m%d-%H%M', time.gmtime()) + f'-c1-{tag}')
    os.makedirs(dst)
    W = lambda nome, txt: open(os.path.join(dst, nome), 'w', encoding='utf-8').write(txt)
    res = {'servidor': tag, 'server_version_num': srv, 'engine_pc1_sha256': hashlib.sha256(ENG.encode()).hexdigest(),
           'trecho_lexer_sha256': hashlib.sha256(TRECHO.encode()).hexdigest(), 'bases': BASES, 'T1': {}, 'T2': {}, 'T3': {}, 'tempos_s': {}}
    REFS = {}
    for scs in ('on', 'off'):
        for k, tx in POP.items():
            a, ta = roda(q_ref(tx, k + ':'), scs); b, tb = roda(q_mot(tx, k + ':'), scs)
            W(f'T1-{k}-{scs}-referencia.csv', a); W(f'T1-{k}-{scs}-motor.csv', b)
            la, lb = linhas(a)[1:], linhas(b)[1:]; REFS[(k, scs)] = la
            div = sum(1 for x, y in zip(la, lb) if x != y) + abs(len(la) - len(lb))
            res['T1'][f'{k}/{scs}'] = {'linhas_ref': len(la), 'linhas_motor': len(lb), 'divergencias': div,
                                       'tokens_T': sum(x[0] == 'T' for x in la), 'sha256_ref': hashlib.sha256(a.encode()).hexdigest(),
                                       'sha256_motor': hashlib.sha256(b.encode()).hexdigest()}
            res['tempos_s'][f'T1-{k}-{scs}'] = {'referencia_e1': round(ta, 2), 'lexer_no_motor': round(tb, 2)}
        # T2: motor inteiro, só textos com comentário entram no lexer
        for k, tx in POP.items():
            c, tc = roda(q_integrado(tx, k + ':'), scs); W(f'T2-{k}-{scs}-motor.csv', c)
            lc = linhas(c)[1:]
            com = {f'{k}:{i}' for i, t in enumerate(tx) if t is not None and ('--' in t or '/*' in t)}   # texto nulo: não é string no b0
            esp = [[x[0], x[1] + '|qual'] + x[2:] for x in REFS[(k, scs)] if x[1] in com]
            esp.sort(); lc.sort()
            ids_motor = {x[1].split('|')[0] for x in lc}
            res['T2'][f'{k}/{scs}'] = {'textos': len(tx), 'com_comentario': len(com), 'ids_no_lexer': len(ids_motor),
                                       'fora_do_filtro_no_lexer': len(ids_motor - com), 'divergencias': (lc != esp) and sum(1 for x, y in zip(lc, esp) if x != y) + abs(len(lc) - len(esp)) or 0}
            res['tempos_s'][f'T2-{k}-{scs}'] = round(tc, 2)
        # T3: preservação da R9
        o0 = []; o1 = []; t0 = t1 = 0
        for i in range(0, len(ORA), 60):
            pre = oraculo_pre(ORA[i:i + 60])
            a, ta = roda(pre + ENG0 + FIM_R9, scs); b, tb = roda(pre + ENG + FIM_R9, scs); o0.append(a); o1.append(b); t0 += ta; t1 += tb
        W(f'T3-oraculo-{scs}-engine.csv', ''.join(o0)); W(f'T3-oraculo-{scs}-engine-pc1.csv', ''.join(o1))
        res['T3'][f'oraculo/{scs}'] = {'registros': sum(len(linhas(x)) - 1 for x in o0), 'iguais': o0 == o1}
        res['tempos_s'][f'T3-oraculo-{scs}'] = {'engine': round(t0, 2), 'engine_pc1': round(t1, 2)}
        for nome, itens in (('r9a-armazenadas', ARM), ('r9a-funcoes', FUN)):
            pre = r9a_pre(itens)
            a, ta = roda(pre + ENG0 + FIM_R9, scs); b, tb = roda(pre + ENG + FIM_R9, scs)
            W(f'T3-{nome}-{scs}-engine.csv', a); W(f'T3-{nome}-{scs}-engine-pc1.csv', b)
            res['T3'][f'{nome}/{scs}'] = {'registros': len(linhas(a)) - 1, 'iguais': a == b}
            res['tempos_s'][f'T3-{nome}-{scs}'] = {'engine': round(ta, 2), 'engine_pc1': round(tb, 2)}
        BLC = B.blocos(ENG)
        for banco in ('t3', 't9', 'tpol'):
            for n in range(1, 5):
                t = open(os.path.join(REF, 'h3b-coleta', f'bloco{n}.sql'), encoding='utf-8').read()
                sql = f"begin read only;\n{t.rstrip()}\n{BLC[n].rstrip()}\ncommit;\n"
                out, tt = roda(sql, scs, banco=banco)
                cab = out[:out.index('\n') + 1]; k = out.index('\n' + cab, 1) + 1          # dois resultados com o mesmo cabeçalho
                a, b = out[:k], out[k:]
                W(f'T3-bloco{n}-{banco}-{scs}.sha256', f"{hashlib.sha256(a.encode()).hexdigest()}  engine\n{hashlib.sha256(b.encode()).hexdigest()}  engine-pc1\n")
                res['T3'][f'bloco{n}/{banco}/{scs}'] = {'linhas': len(linhas(a)) - 1, 'iguais': a == b}
                res['tempos_s'][f'T3-bloco{n}-{banco}-{scs}'] = round(tt, 2)
    ok = (all(v['divergencias'] == 0 for v in res['T1'].values())
          and all(v['divergencias'] == 0 and v['fora_do_filtro_no_lexer'] == 0 for v in res['T2'].values())
          and all(v['iguais'] for v in res['T3'].values()))
    res['RESULTADO'] = 'APROVADO' if ok else 'REPROVADO'
    W('resumo.json', json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True))
    hs = sorted((f, hashlib.sha256(open(os.path.join(dst, f), 'rb').read()).hexdigest()) for f in os.listdir(dst))
    W('SHA256SUMS', ''.join(f'{h}  {f}\n' for f, h in hs))       # sobre o conteúdo descomprimido
    subprocess.run(['gzip', '-9', '-n'] + [os.path.join(dst, f) for f, _ in hs if f.endswith('.csv')], check=True)
    print(dst, res['RESULTADO'])
    return 0 if ok else 1

if __name__ == '__main__':
    sys.exit(main())

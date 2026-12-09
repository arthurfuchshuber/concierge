# C13 por bloco e não interferência. Para cada um dos 4 blocos r9 (lidos, sem alteração, de <AUD>/h3b-coleta):
#   * gera sombra-bloco{n}.sql = prefixo do bloco até o motor (só as consultas de catálogo que montam b0) + leitura das
#     folhas SQL de b0 + sombra E1. É um comando SEPARADO: o bloco operacional não é editado nem conectado à sombra;
#   * mede, no banco local tpol (objetos reais reproduzidos na R9A), 3 execuções de cada (mediana), em on e off:
#     t_r9 = bloco original; t_sombra = sombra-bloco; razão = (t_r9 + t_sombra) / t_r9 (meta ≤ 2) e total < 30 s;
#   * não interferência: executa bloco e sombra na MESMA transação (psql -1) e confere que a saída do bloco é byte a
#     byte igual à da execução isolada e à publicada na R9A (bloco{n}-tpol-{on,off}.csv).
#     O bloco 3 (Q15) grava a data do dia (data_do_servidor_do_banco, data_de_referencia_america_sao_paulo); por isso a
#     comparação com a R9A troca SÓ esses dois valores por <data> nas duas saídas (revisão de auditoria 1, 09/12/2026:
#     em outro dia a comparação byte a byte falhava só por eles). A comparação com a execução isolada segue byte a byte.
# Uso: PSQL=... python3 mede-blocos-e1.py <AUD>
import hashlib, json, os, re, shlex, statistics, subprocess, sys, tempfile, time
from sombra_comum import roda
AUD = sys.argv[1]; psql = shlex.split(os.environ.get('PSQL', 'psql'))
SB = open('sombra-e1.sql', encoding='utf-8').read()
DATA = re.compile(r'(""(?:data_do_servidor_do_banco|data_de_referencia_america_sao_paulo)"": "")\d{4}-\d{2}-\d{2}(?="")')
def sem_data(t): return DATA.sub(r'\1<data>', t)
FOLHAS = """sb_folhas as (
  select b.id::text as id, array[]::text[] as caminho, b.resultado as valor from b0 b
  union all
  select f.id, f.caminho || c.chave, c.valor
  from sb_folhas f
  cross join lateral (
    select k.key as chave, k.value as valor
    from jsonb_each(case when jsonb_typeof(f.valor) = 'object' then f.valor else '{}'::jsonb end) k
    union all
    select (e.ord - 1)::text, e.val
    from jsonb_array_elements(case when jsonb_typeof(f.valor) = 'array' then f.valor else '[]'::jsonb end) with ordinality as e(val, ord)
  ) c
),
entradas_sombra as (
  select f.id || ':' || array_to_string(f.caminho, '.') as id, f.valor #>> '{}' as texto, null::text as candidata, 'sql'::text as modo_residual
  from sb_folhas f
  where jsonb_typeof(f.valor) = 'string'
    and f.caminho[cardinality(f.caminho)] in ('definicao', 'qual', 'with_check', 'indexdef', 'column_default')
),
"""
FIM = """
select r.id, r.decisao, r.portoes, r.integridade_lexica, r.tokens_on, r.tokens_off, r.profundidade_max, r.diagnosticos
from sb_resultado r order by r.id;
"""
def run(arqs, scs, um=False):
    env = dict(os.environ, PGOPTIONS=f'-c default_transaction_read_only=on -c standard_conforming_strings={scs}')
    cmd = psql + ['-X', '-q', '--csv', '-v', 'ON_ERROR_STOP=1', '-d', 'tpol'] + (['-1'] if um else [])
    for a in arqs: cmd += ['-f', a]
    t0 = time.perf_counter(); r = subprocess.run(cmd, capture_output=True, text=True, env=env); dt = time.perf_counter() - t0
    if r.returncode: raise RuntimeError(r.stderr[:1500])
    return r.stdout, dt
d = tempfile.mkdtemp(); os.chmod(d, 0o755)
res = {}
for n in (1, 2, 3, 4):
    b = open(f'{AUD}/h3b-coleta/bloco{n}.sql', encoding='utf-8').read()
    i = b.index('-- ===== MOTOR DE PROTEÇÃO')
    sb = b[:i] + FOLHAS + SB + FIM
    open(f'sombra-bloco{n}.sql', 'w', encoding='utf-8').write(sb)
    pb = os.path.join(d, f'b{n}.sql'); ps = os.path.join(d, f's{n}.sql')
    open(pb, 'w', encoding='utf-8').write(b); open(ps, 'w', encoding='utf-8').write(sb); os.chmod(pb, 0o644); os.chmod(ps, 0o644)
    for m in ('on', 'off'):
        tb, ts, saida = [], [], None
        for _ in range(3):
            o, t = run([pb], m); tb.append(t); saida = o
            o2, t2 = run([ps], m); ts.append(t2); sombra = o2
        junto, _ = run([pb, ps], m, um=True)
        pub = open(f'{AUD}/h3b-coleta-r9a/bloco{n}-tpol-{m}.csv', encoding='utf-8').read()
        open(f'sombra-bloco{n}-tpol-{m}.csv', 'w', encoding='utf-8').write(sombra)
        lin = sombra.splitlines()[1:]
        t_r9, t_sb = statistics.median(tb), statistics.median(ts)
        res[f'bloco{n}/{m}'] = {
            't_r9_s': round(t_r9, 3), 't_sombra_s': round(t_sb, 3), 'razao': round((t_r9 + t_sb) / t_r9, 3), 'total_s': round(t_r9 + t_sb, 3),
            'saida_r9_igual_publicada_r9a': sem_data(saida) == sem_data(pub), 'datas_normalizadas': len(DATA.findall(pub)), 'saida_r9_na_mesma_transacao_igual': junto.startswith(saida),
            'campos_sql_analisados': len(lin), 'omitir': sum(1 for l in lin if ',OMITIR,' in l),
            'sha256_saida_r9': hashlib.sha256(saida.encode()).hexdigest()[:16]}
        print(n, m, res[f'bloco{n}/{m}'], flush=True)
json.dump(res, open('resumo-blocos-e1.json', 'w'), ensure_ascii=False, indent=1, sort_keys=True)
ok = all(v['razao'] <= 2 and v['total_s'] < 30 and v['saida_r9_igual_publicada_r9a'] and v['saida_r9_na_mesma_transacao_igual'] for v in res.values())
print('C13 e não interferência:', ok); sys.exit(0 if ok else 1)

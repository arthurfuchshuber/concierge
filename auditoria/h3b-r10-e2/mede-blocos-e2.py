# CE8 (blocos) e CE13 (custo). Para cada um dos 4 blocos r9 (lidos de <AUD>/h3b-coleta, sem alteração), monta o mesmo
# comando de sombra da E1 (../h3b-r10-e1/mede-blocos-e1.py: prefixo do bloco + folhas SQL de b0 + sombra), agora com
# a sombra E1+E2, e um SELECT final que força sb2_anot e imprime só as colunas da E1. Comando separado: o bloco
# operacional não é editado. No banco tpol (objetos reais da R9A), 3 execuções de cada (mediana), sessões on e off:
#   * CE8: saída da sombra E1+E2 = ../h3b-r10-e1/sombra-bloco{n}-tpol-{m}.csv (E1 aprovada), byte a byte;
#   * CE13: razão = (t_r9 + t_sombra_e2) / t_r9 ≤ 2 e total < 30 s, medida com jit=off e com o jit padrão do
#     servidor (o PG decide pelo custo estimado; com o custo alto da consulta, o JIT pode dominar o tempo);
#   * não interferência: bloco e sombra na mesma transação (psql -1): saída do bloco = execução isolada.
# Uso: PSQL=... python3 mede-blocos-e2.py <AUD> [resumo.json]
import hashlib, json, os, shlex, statistics, subprocess, sys, tempfile, time
from sombra_comum_e2 import AQUI, sombra
AUD = sys.argv[1]; psql = shlex.split(os.environ.get('PSQL', 'psql'))
E1 = os.path.join(AQUI, '..', 'h3b-r10-e1')
sys.path.insert(0, E1)
src = open(os.path.join(E1, 'mede-blocos-e1.py'), encoding='utf-8').read()
_i = src.index('FOLHAS = """') + len('FOLHAS = """')
FOLHAS = src[_i:src.index('"""', _i)]
assert FOLHAS.startswith('sb_folhas as (')
COLS = "r.id, r.decisao, r.portoes, r.integridade_lexica, r.tokens_on, r.tokens_off, r.profundidade_max, r.diagnosticos"
FIM = f"\nselect {COLS}\nfrom sb_resultado r cross join (select count(*) as n from sb2_anot) z where z.n >= 0 order by r.id;\n"
CONTA = "\nselect count(*) as anotacoes from sb2_anot;\n"
def run(arqs, scs, jit=None, um=False):
    o = f'-c default_transaction_read_only=on -c standard_conforming_strings={scs}' + (f' -c jit={jit}' if jit else '')
    env = dict(os.environ, PGOPTIONS=o)
    cmd = psql + ['-X', '-q', '--csv', '-v', 'ON_ERROR_STOP=1', '-d', 'tpol'] + (['-1'] if um else [])
    for a in arqs: cmd += ['-f', a]
    t0 = time.perf_counter(); r = subprocess.run(cmd, capture_output=True, text=True, env=env); dt = time.perf_counter() - t0
    if r.returncode: raise RuntimeError(r.stderr[:1500])
    return r.stdout, dt
def executa(sombra_sql=None):
    SB = sombra_sql or sombra(); d = tempfile.mkdtemp(); os.chmod(d, 0o755); res = {}
    for n in (1, 2, 3, 4):
        b = open(f'{AUD}/h3b-coleta/bloco{n}.sql', encoding='utf-8').read()
        i = b.index('-- ===== MOTOR DE PROTEÇÃO')
        sb = b[:i] + FOLHAS + SB + FIM; sc = b[:i] + FOLHAS + SB + CONTA
        pb, ps, pc = (os.path.join(d, f'{x}{n}.sql') for x in ('b', 's', 'c'))
        for p, t in ((pb, b), (ps, sb), (pc, sc)): open(p, 'w', encoding='utf-8').write(t); os.chmod(p, 0o644)
        for m in ('on', 'off'):
            e1 = open(os.path.join(E1, f'sombra-bloco{n}-tpol-{m}.csv'), encoding='utf-8').read()
            tb, ts, tsj = [], [], []
            for _ in range(3):
                saida, t = run([pb], m); tb.append(t)
                o2, t2 = run([ps], m, jit='off'); ts.append(t2)
                o3, t3 = run([ps], m); tsj.append(t3)
            junto, _ = run([pb, ps], m, jit='off', um=True)
            na, _ = run([pc], m, jit='off')
            t_r9, t_sb, t_sbj = statistics.median(tb), statistics.median(ts), statistics.median(tsj)
            res[f'bloco{n}/{m}'] = {
                'igual_sombra_e1_aprovada': o2 == e1, 'igual_com_jit_padrao': o3 == e1,
                'saida_r9_na_mesma_transacao_igual': junto.startswith(saida),
                'anotacoes': int(na.splitlines()[1]), 'campos_sql': o2.count('\n') - 1,
                't_r9_s': round(t_r9, 3), 't_sombra_e2_jit_off_s': round(t_sb, 3), 't_sombra_e2_jit_padrao_s': round(t_sbj, 3),
                'razao_jit_off': round((t_r9 + t_sb) / t_r9, 3), 'total_jit_off_s': round(t_r9 + t_sb, 3),
                'razao_jit_padrao': round((t_r9 + t_sbj) / t_r9, 3), 'total_jit_padrao_s': round(t_r9 + t_sbj, 3),
                'sha256_sombra': hashlib.sha256(o2.encode()).hexdigest()[:16]}
            print(n, m, res[f'bloco{n}/{m}'], flush=True)
    return res
if __name__ == '__main__':
    res = executa()
    if len(sys.argv) > 2: json.dump(res, open(sys.argv[2], 'w'), ensure_ascii=False, indent=1, sort_keys=True)
    ce8 = all(v['igual_sombra_e1_aprovada'] and v['igual_com_jit_padrao'] and v['saida_r9_na_mesma_transacao_igual'] for v in res.values())
    ce13_off = all(v['razao_jit_off'] <= 2 and v['total_jit_off_s'] < 30 for v in res.values())
    ce13_pad = all(v['razao_jit_padrao'] <= 2 and v['total_jit_padrao_s'] < 30 for v in res.values())
    print('CE8 blocos:', ce8, '| CE13 jit=off:', ce13_off, '| CE13 jit padrão:', ce13_pad)
    sys.exit(0 if ce8 and ce13_off else 1)

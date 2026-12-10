# Ferramenta de DESENHO: parcela do ALIN no tempo da sombra E1+E2 do bloco 2 (tpol), mediana de 7 execuções, jit=off.
# Forçar só sb2_alin, só os outros componentes ou sb2_anot inteira mostra quanto do custo é próprio do ALIN.
# Uso: AUD=<auditoria/ de 2e59ed3> PSQL=... python3 -I -B ce13-parcela-alin.py
import sys, os, statistics, subprocess, time, shlex, tempfile
AQUI = os.path.dirname(os.path.abspath(__file__)); E2 = os.path.join(AQUI, '..', 'h3b-r10-e2'); sys.path.insert(0, E2)
from sombra_comum_e2 import sombra
src = open(os.path.join(E2, '..', 'h3b-r10-e1', 'mede-blocos-e1.py'), encoding='utf-8').read(); i = src.index('FOLHAS = """') + len('FOLHAS = """'); FOLHAS = src[i:src.index('"""', i)]
SB = sombra(); psql = shlex.split(os.environ['PSQL'])
Q = [('E1 (sb_resultado)', 'select count(*) from sb_resultado'),
     ('E1 + ALIN (sb2_alin)', 'select (select count(*) from sb_resultado) + (select count(*) from sb2_alin)'),
     ('E1 + E2 sem ALIN', 'select (select count(*) from sb_resultado) + (select count(*) from sb2_dec) + (select count(*) from sb2_nomek) + (select count(*) from sb2_papel) + (select count(*) from sb2_pos) + (select count(*) from sb2_dobra) + (select count(*) from sb2_din)'),
     ('E1 + E2 completa (sb2_anot)', 'select (select count(*) from sb_resultado) + (select count(*) from sb2_anot)')]
b = open(os.path.join(os.environ['AUD'], 'h3b-coleta', 'bloco2.sql'), encoding='utf-8').read(); j = b.index('-- ===== MOTOR DE PROTEÇÃO')
d = tempfile.mkdtemp(); os.chmod(d, 0o755)
for m in ('on', 'off'):
    for k, q in Q:
        p = os.path.join(d, 'q.sql'); open(p, 'w', encoding='utf-8').write(b[:j] + FOLHAS + SB + '\n' + q + ';\n'); os.chmod(p, 0o644)
        env = dict(os.environ, PGOPTIONS=f'-c default_transaction_read_only=on -c standard_conforming_strings={m} -c jit=off')
        ts = []
        for _ in range(7):
            t0 = time.perf_counter(); r = subprocess.run(psql + ['-X', '-q', '--csv', '-d', 'tpol', '-f', p], capture_output=True, text=True, env=env); ts.append(time.perf_counter() - t0)
            assert r.returncode == 0, r.stderr[:500]
        print(f'bloco2\t{m}\t{k}\tmediana_s={statistics.median(ts):.3f}\tmin_s={min(ts):.3f}\tmax_s={max(ts):.3f}')

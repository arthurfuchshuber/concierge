# Utilitários dos harnesses da E2: montagem da consulta (mesma citação da E1, sombra_comum.consulta) e execução no
# PostgreSQL local, só leitura. JIT: as execuções de teste usam jit=off por padrão; o custo
# estimado da consulta ficou abaixo de jit_above_cost (100.000), então o JIT padrão não dispara (CE13 medido nos dois modos). PSQL e PGBANCO vêm do ambiente.
import csv, io, os, shlex, subprocess, sys, tempfile, time
AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(AQUI, '..', 'h3b-r10-e1'))
from sombra_comum import consulta, q  # noqa: E402  (E1 aprovada, sem alteração)
def sombra(caminho=None):
    return open(caminho or os.path.join(AQUI, 'sombra-e2.sql'), encoding='utf-8').read()
def roda(sql, scs='on', banco=None, jit='off', psql=None):
    psql = shlex.split(psql or os.environ.get('PSQL', 'psql'))
    banco = banco or os.environ.get('PGBANCO', 't3')
    d = tempfile.mkdtemp(); os.chmod(d, 0o755); p = os.path.join(d, 'q.sql')
    open(p, 'w', encoding='utf-8').write(sql); os.chmod(p, 0o644)
    env = dict(os.environ, PGOPTIONS=f'-c default_transaction_read_only=on -c standard_conforming_strings={scs} -c jit={jit}')
    t0 = time.perf_counter()
    r = subprocess.run(psql + ['-X', '-q', '--csv', '-v', 'ON_ERROR_STOP=1', '-d', banco, '-f', p], capture_output=True, text=True, env=env)
    dt = time.perf_counter() - t0
    if r.returncode != 0: raise RuntimeError(r.stderr[:3000])
    return r.stdout, dt
def linhas(csvtxt):
    csv.field_size_limit(10**9); return list(csv.DictReader(io.StringIO(csvtxt)))
ANOT = "select a.id, a.componente, a.alvo, a.posicao, a.valor, a.classe, a.evidencia::text as evidencia from sb2_anot a order by a.id, a.componente, a.posicao, a.alvo, a.evidencia::text"
def anotacoes(entradas, scs='on', banco=None, sombra_sql=None, jit='off'):
    """entradas: lista de (id, texto, candidata). Devolve (linhas de sb2_anot, segundos)."""
    ent = [(i, t, c, 'sql') for i, t, c in entradas]
    o, dt = roda(consulta(ent, sombra_sql or sombra(), ANOT), scs, banco, jit)
    return linhas(o), dt

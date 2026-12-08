# Utilitários comuns dos harnesses da E1: citação SQL independente de standard_conforming_strings, montagem da
# consulta de sombra e execução no PostgreSQL local (só leitura). Nada aqui conecta a E1 aos blocos operacionais.
import csv, io, os, shlex, subprocess, tempfile, time
def q(x):
    if x is None: return 'null::text'
    if '\\' in x: return "E'" + x.replace('\\', '\\\\').replace("'", "''") + "'"
    return "'" + x.replace("'", "''") + "'"
def consulta(entradas, sombra, final="select r.id, r.decisao, r.portoes, r.integridade_lexica, r.tokens_on, r.tokens_off, r.profundidade_max, r.diagnosticos from sb_resultado r order by r.id"):
    """entradas: lista de (id, texto, candidata, modo_residual)."""
    v = ",\n".join("(" + ", ".join([q(i), q(t), q(c), q(m)]) + ")" for i, t, c, m in entradas)
    return f"with entradas_sombra(id, texto, candidata, modo_residual) as (values\n{v}\n),\n{sombra}\n{final};\n"
def roda(sql, scs='on', banco='t3', psql=None):
    psql = shlex.split(psql or os.environ.get('PSQL', 'psql'))
    d = tempfile.mkdtemp(); os.chmod(d, 0o755); p = os.path.join(d, 'q.sql')
    open(p, 'w', encoding='utf-8').write(sql); os.chmod(p, 0o644)
    env = dict(os.environ, PGOPTIONS=f'-c default_transaction_read_only=on -c standard_conforming_strings={scs}')
    t0 = time.perf_counter()
    r = subprocess.run(psql + ['-X', '-q', '--csv', '-v', 'ON_ERROR_STOP=1', '-d', banco, '-f', p], capture_output=True, text=True, env=env)
    dt = time.perf_counter() - t0
    if r.returncode != 0: raise RuntimeError(r.stderr[:2000])
    return r.stdout, dt
def linhas(csvtxt):
    csv.field_size_limit(10**9); return list(csv.DictReader(io.StringIO(csvtxt)))

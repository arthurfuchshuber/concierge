# Mutação do avaliador C2 v5 em SQL. Cada mutante troca UM trecho do bloco AVALIADOR dentro de avalia-oraculo-v5.sql,
# roda no PostgreSQL local (só leitura) e compara com avalia-oraculo-v5-on.csv. Morto = algum (veredito, motivos) muda.
# Uso: PSQL="runuser -u postgres -- psql" python3 mutantes-sql-v5.py
import csv, os, shlex, subprocess, tempfile
psql = shlex.split(os.environ.get('PSQL', 'psql'))
sql = open('avalia-oraculo-v5.sql').read()
M = [
 ('S1 sem bloqueio de NULL', "case when s.obtido is null then 'saida_nula'\n              when", "case when"),
 ('S2 sem bloqueio de saída vazia ou branca', "when s.obtido is distinct from o.entrada\n                   and translate(", "when false and translate("),
 ('S3 saída vazia só quando exatamente vazia', "and translate(s.obtido, E'", "and s.obtido = '' and translate(s.obtido, E'"),
 ('S4 falha de contrato não interrompe as demais regras', "case when k.falha_contrato is not null then array[k.falha_contrato] else", "case when false then null else"),
 ('S5 contrato inteiro removido (NULL e vazio)', "case when s.obtido is null then 'saida_nula'", "case when false then 'saida_nula'", "when s.obtido is distinct from o.entrada\n                   and translate(", "when false and translate("),
]
def run(texto):
    d = tempfile.mkdtemp(); os.chmod(d, 0o755); p = os.path.join(d, 'm.sql'); open(p, 'w').write(texto); os.chmod(p, 0o644)
    env = dict(os.environ, PGOPTIONS='-c default_transaction_read_only=on -c standard_conforming_strings=on')
    out = subprocess.run(psql + ['-X', '-q', '--csv', '-v', 'ON_ERROR_STOP=1', '-d', 't3', '-f', p], capture_output=True, text=True, env=env)
    return {(r['chave'], r['variante']): (r['aprovado'], r['motivos']) for r in csv.DictReader(out.stdout.splitlines())} if out.returncode == 0 else None
base = {(r['chave'], r['variante']): (r['aprovado'], r['motivos']) for r in csv.DictReader(open('avalia-oraculo-v5-on.csv', newline=''))}
assert run(sql) == base, 'execução sem mutação difere do publicado'
mortos = 0
for nome, *tr in M:
    t = sql
    for a, b in zip(tr[::2], tr[1::2]):
        assert t.count(a) == 1, nome
        t = t.replace(a, b)
    r = run(t)
    if r is None: print(f'{nome}: MORTO (erro de execução)'); mortos += 1; continue
    dm = sum(1 for k in base if r.get(k) != base[k]); dv = sum(1 for k in base if r.get(k, ('?',))[0] != base[k][0])
    neg_ap = sum(1 for k in base if k[1].startswith('NEG:') and r.get(k, ('?',))[0] == 't' and base[k][0] == 'f')
    mortos += bool(dm); print(f'{nome}: {"MORTO" if dm else "VIVO"} (resultados que mudam {dm}; vereditos {dv}; negativas inválidas aprovadas {neg_ap})')
print('mortos', mortos, 'de', len(M))

# Gera a tabela do PLANO DE LINHA DE BASE (REVISAO2-CORRECAO-F1F2.md §8): cada artefato com papel, dependências,
# SHA-256 calculado agora, comando de reprodução, critério de comparação e se foi EXECUTADO nesta etapa (com o arquivo
# de evidência) ou só planejado. Nunca escreve "executado" sem o arquivo de resultado correspondente versionado.
# Uso: AUD=<auditoria/ de 2e59ed3> python3 -I -B gera-plano-linha-de-base.py [saida.md]
import os, sys, hashlib, glob
AQUI = os.path.dirname(os.path.abspath(__file__)); os.chdir(AQUI); A = os.environ['AUD']
RAIZ = os.path.abspath(os.path.join(AQUI, '..', '..'))
def h(p):
    return hashlib.sha256(open(p, 'rb').read()).hexdigest()[:16] if os.path.isfile(p) else 'AUSENTE'
EV = 'resultado-linha-de-base-r9.tsv'
exe = os.path.isfile(EV)
C, R = f'{A}/h3b-coleta', f'{A}/h3b-coleta-r9a'
LINHAS = [
 # (grupo, caminho exibido, caminho real, papel, dependências, comando, critério, executado?)
 ('Suíte R9', 'h3b-coleta/teste-mascara.sql', f'{C}/teste-mascara.sql', '747 casos (casos-teste*.tsv + casos-novos*.tsv), gerado por mktest9.py', 't3 (UTF8), motor 43502ea5', 'linha-de-base-r9.sh (psql -f, on e off)', 'CSV byte a byte = resultado-execucao-{on,off}.csv; aprovado=True 747/747', exe),
 ('Suíte R9', 'h3b-coleta/mktest9.py', f'{C}/mktest9.py', 'gerador da suíte', 'casos-teste*.tsv, bloco4.sql', 'python3 mktest9.py (só regenerar e comparar o SQL)', 'SQL gerado = teste-mascara.sql', False),
 ('Suíte R9', 'h3b-coleta/resultado-execucao-on.csv', f'{C}/resultado-execucao-on.csv', 'referência on', '-', '-', 'referência', False),
 ('Suíte R9', 'h3b-coleta/resultado-execucao-off.csv', f'{C}/resultado-execucao-off.csv', 'referência off', '-', '-', 'referência', False),
 ('Corpus 440', 'h3b-coleta/inspecao-repositorio.sql', f'{C}/inspecao-repositorio.sql', '133 funções + 307 políticas do repositório (440 itens)', 't3, corpus-repositorio.tsv, mkinspecao9.py', 'linha-de-base-r9.sh', 'CSV byte a byte = inspecao-repositorio-saida-{on,off}.csv (438/440 intactos)', exe),
 ('Corpus 440', 'h3b-coleta/corpus-repositorio.tsv', f'{C}/corpus-repositorio.tsv', 'entrada do corpus', '-', '-', 'hash', False),
 ('Corpus 440', 'h3b-coleta/mkinspecao9.py', f'{C}/mkinspecao9.py', 'gerador da inspeção', 'corpus-repositorio.tsv', 'python3 mkinspecao9.py', 'SQL gerado = inspecao-repositorio.sql', False),
 ('Fixture 55', 'h3b-coleta/fixture-local*.sql (4)', f'{C}/fixture-local-r9.sql', 'fixture local t9 (fixture-local, -r7, -r8, -r9)', 'PostgreSQL 16 local, banco t9 descartável', 'já aplicada no t9 local; reaplicar só em banco novo', 'hash dos 4 arquivos', False),
 ('Fixture 55', 'h3b-coleta/segredos-semeados*.txt (4)', f'{C}/segredos-semeados-r9.txt', '55 segredos semeados (27+5+17+6)', '-', '-', 'nenhum segredo em nenhuma saída dos 4 blocos', exe),
 ('Fixture 55', 'h3b-coleta/bloco1..4.sql', f'{C}/bloco4.sql', 'os 4 blocos (motor idêntico 43502ea5)', 't9', 'linha-de-base-r9.sh', 'blocos 1 e 2 byte a byte; 3 e 4 só diferenças dependentes do relógio', exe),
 ('Fixture 55', 'h3b-coleta/verifica9.py', f'{C}/verifica9.py', 'verificação dos blocos (somente leitura, sqlparse)', 'saida-bloco*.csv, sqlparse 0.6.1', 'python3 verifica9.py', 'verificacao-blocos.md igual', False),
 ('Ferramentas', 'h3b-coleta/build9.py', f'{C}/build9.py', 'monta os passos da r9', 'engine.sql', 'python3 build9.py', 'motor gerado com SHA 43502ea5', False),
 ('Ferramentas', 'h3b-coleta/assemble9.py', f'{C}/assemble9.py', 'monta os 4 blocos', 'common_hdr.txt, engine.sql', 'python3 assemble9.py', 'bloco1..4.sql iguais aos versionados', False),
 ('Ferramentas', 'h3b-coleta/engine.sql', f'{C}/engine.sql', 'motor fonte', '-', '-', 'hash', False),
 ('R9A', 'h3b-coleta-r9a/runall-r9a.sh', f'{R}/runall-r9a.sh', 'reprodução completa da R9A (migrations do repositório)', '../src = 4e55162, tpol', 'runall-r9a.sh (NÃO executado: reaplica migrations)', 'tabelas resultado-*.md iguais', False),
 ('R9A', 'h3b-coleta-r9a/mkarmazenadas.py', f'{R}/mkarmazenadas.py', '529 expressões (307 políticas, 381 instâncias + conjunto B)', 'politicas-armazenadas.tsv, final-pg_policies.csv, motores/bloco4-r9.sql (ba9ee85)', 'linha-de-base-r9.sh', 'armazenadas-r9-{on,off}.csv byte a byte', exe),
 ('R9A', 'h3b-coleta-r9a/mkfuncoes.py', f'{R}/mkfuncoes.py', '217 funções armazenadas (pg_get_functiondef)', 'final-funcoes.csv, motores/bloco4-r9.sql', 'linha-de-base-r9.sh', 'funcoes-r9-{on,off}.csv byte a byte', exe),
 ('R9A', 'h3b-coleta-r9a/mktest-r9a.py', f'{R}/mktest-r9a.py', 'casos adversariais da R9A', 'casos-adversariais-r9a.tsv', 'python3 mktest-r9a.py r9 + psql', 'adversariais-r9-{on,off}.csv', False),
 ('E1', 'h3b-r10-e1/entradas-congeladas.sha256', os.path.join(RAIZ, 'auditoria/h3b-r10-e1/entradas-congeladas.sha256'), '23 entradas congeladas da E1 (blocos, oráculo v4...)', 'AUD de 2e59ed3', 'sha256sum -c (dentro de AUD)', 'todas OK', False),
 ('ALIN', 'h3b-r10-e2-adendo/mede-pares-alin.py', 'mede-pares-alin.py', 'pares texto × candidata com ALIN (298+7+106+1.949+blocos)', 'E2 9124ecb, modelo_alin.py, t3, tpol', 'python3 -I -B mede-pares-alin.py', 'resultado-pares-alin.tsv igual', False),
 ('ALIN', 'h3b-r10-e2-adendo/ce13-parcela-alin.py', 'ce13-parcela-alin.py', 'tempo da parcela ALIN no bloco 2 (CE13)', 'tpol, jit off, 7 execuções', 'python3 -I -B ce13-parcela-alin.py', 'informativo (tempo); meta CE13 ≤ 2', False),
 ('Histórico', 'h3b-r10-desenho/ (v1)', f'{A}/h3b-r10-desenho/DESENHO-R10.md', 'R10 v1: só histórico', '-', '-', 'não é linha de base', False),
 ('Histórico', 'h3b-r10-desenho-v2/', f'{A}/h3b-r10-desenho-v2/DESENHO-R10-v2.md', 'R10 v2: só histórico', '-', '-', 'não é linha de base', False),
 ('Histórico', 'h3b-r10-desenho-v3/', f'{A}/h3b-r10-desenho-v3/DESENHO-R10-v3.md', 'R10 v3: só histórico', '-', '-', 'não é linha de base', False),
 ('Oráculo', 'h3b-r10-desenho-v4/oraculo-r10-v4.tsv', f'{A}/h3b-r10-desenho-v4/oraculo-r10-v4.tsv', 'oráculo v4 (935 registros); NÃO muda', '-', '-', 'sha256 a7458558…', False),
 ('Oráculo', 'h3b-r10-desenho-v5/oraculo_c2_v5.py', f'{A}/h3b-r10-desenho-v5/oraculo_c2_v5.py', 'contrato C2 v5 (avaliador); v5 = desenho aprovado na E0', '-', '-', 'hash', False),
]
T = ['| grupo | artefato | sha256 (16) | papel | dependências | reprodução | critério | executado nesta etapa |', '|---|---|---|---|---|---|---|---|']
for g, nome, p, papel, dep, cmd, crit, e in LINHAS:
    T.append(f'| {g} | `{nome}` | {h(p)} | {papel} | {dep} | {cmd} | {crit} | {"SIM, evidência " + EV if e else "não"} |')
txt = '\n'.join(T) + '\n'
out = sys.argv[1] if len(sys.argv) > 1 else None
if out: open(out, 'w', encoding='utf-8').write(txt)
print(txt)

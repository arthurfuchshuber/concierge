# Pacote da revisão dirigida (R07, C2, C3): evidência BRUTA atual, sem classificação nenhuma, para o revisor conferir
# os verificadores. (1) tokens crus do core_yylex (oráculo pgscan intacto) no 16.16 e no 17.6, códigos SEM redução
# a 'KW'; (2) o que o SERVIDOR completo (parser inteiro) responde a R07 e R06 no 16.16 e no 17.6. Não grava nada além
# da saída. Não é a saída da 1ª execução (perdida): é uma execução nova, de hoje, dos mesmos casos congelados.
# Uso: python3 -I -B evidencias-revisao-dirigida.py <saida.tsv>
import ast, csv, os, subprocess, sys
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(AQUI, '..', 'h3b-r10-e2-revisao3'))
import oraculo_real as O
SERV = {'16': {}, '17': {'PGHOST': '/tmp', 'PGPORT': '5437'}}
def tok(t, scs, v):
    for k in ('PGHOST', 'PGPORT'): os.environ.pop(k, None)
    os.environ.update(SERV[v]); x = O.tokens([t], scs)[0]
    return repr(x) if isinstance(x, tuple) else repr([(a, b, c, d) for a, b, c, d, *_ in x])
L = ['tipo\tid\tversao\tvalor']
for r in csv.DictReader(open(os.path.join(AQUI, 'casos-pg17.tsv'), encoding='utf-8'), delimiter='\t'):
    if r['id'] in ('V03', 'V04', 'V05', 'V06', 'V07', 'V08', 'R06', 'R07', 'R08'):
        t = ast.literal_eval(r['texto_repr'])
        for v in ('16', '17'): L.append(f"TOKENS_CRUS\t{r['id']}\t{v}\t{tok(t, r['scs'], v)}")
for cid, sql in (('R06', "select E'\\u12'"), ('R07', "select U&'\\00'")):
    for v in ('16', '17'):
        env = dict(os.environ); [env.pop(k, None) for k in ('PGHOST', 'PGPORT')]; env.update(SERV[v])
        p = subprocess.run(['runuser', '-u', 'postgres', '--', 'env'] + [f'{k}={x}' for k, x in SERV[v].items()] +
                           ['psql', '-X', '-At', '-v', 'VERBOSITY=verbose', '-d', 't_lexer', '-c', sql],
                           capture_output=True, text=True)
        msg = ' | '.join(l.strip() for l in (p.stdout + p.stderr).splitlines() if l.strip())
        L.append(f'SERVIDOR\t{cid}\t{v}\t{msg}')
open(sys.argv[1], 'w', encoding='utf-8').write('\n'.join(L) + '\n'); print('\n'.join(L))

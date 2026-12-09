# CE2/CE9: classe 5.3 da E2 nos 111 nomes do v3 (nomes-r10-v3.tsv, conferido por SHA-256 em referencias-e2.sha256) e
# nos 1.276 identificadores reais do inventário congelado (inventario-e2.tsv, 145e5a2). Cada nome vira `select <nome>`
# (entre aspas quando não é identificador simples); compara-se a anotação NOME do identificador (ref k2), leitura on.
# Uso: AUD=<pasta auditoria/ de 2e59ed3> python3 testa-nomes-e2.py [saida.tsv] [--sombra arquivo]
import csv, hashlib, json, os, re, sys
from sombra_comum_e2 import anotacoes, AQUI
def ident(n): return n if re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*', n) else '"' + n.replace('"', '""') + '"'
def listas():
    aud = os.environ.get('AUD', '/tmp/audwt10v5/auditoria')
    p = os.path.join(aud, 'h3b-r10-desenho-v3', 'nomes-r10-v3.tsv')
    assert hashlib.sha256(open(p, 'rb').read()).hexdigest() == 'beae29bd56418481c8f4b9c59aa06b547da3af280a52ca4e5dda7f7eafbe36e9', p
    v3 = [('v3', r['nome'], r['classe_esperada']) for r in csv.DictReader(open(p, encoding='utf-8'), delimiter='\t')]
    inv = []
    for r in csv.DictReader(open(os.path.join(AQUI, 'inventario-e2.tsv'), encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE):
        n = r['identificador']; n = n[1:-1].replace('""', '"') if n.startswith('"') else n
        inv.append(('inventario', n, r['classe_proposta']))
    return v3, inv
def executa(sombra_sql=None, banco=None):
    res = []
    for lista in listas():
        ents = [(str(i), 'select ' + ident(n), None) for i, (_, n, _) in enumerate(lista)]
        A, dt = anotacoes(ents, 'on', banco, sombra_sql)
        ob = {a['id']: a for a in A if a['componente'] == 'NOME' and json.loads(a['evidencia'])['ref'] == 'k2'
              and json.loads(a['evidencia'])['leitura'] == 'on'}
        for i, (fonte, n, e) in enumerate(lista):
            a = ob.get(str(i)); c = a['classe'] if a else 'SEM_ANOTACAO'
            res.append((fonte, n, e, c, json.loads(a['evidencia'])['passo'] if a else '-', c == e))
    return res
if __name__ == '__main__':
    args = sys.argv[1:]; sb = None
    if '--sombra' in args: i = args.index('--sombra'); sb = open(args[i + 1], encoding='utf-8').read(); del args[i:i + 2]
    res = executa(sb)
    if args:
        with open(args[0], 'w', encoding='utf-8') as f:
            f.write('fonte\tnome\tesperado\tobtido\tpasso\tresultado\n')
            for r in res: f.write('\t'.join([r[0], r[1], r[2], r[3], str(r[4]), 'OK' if r[5] else 'FALHA']) + '\n')
    for fonte in ('v3', 'inventario'):
        R = [r for r in res if r[0] == fonte]
        print('%-10s %4d/%4d' % (fonte, sum(r[5] for r in R), len(R)))
    for r in res:
        if not r[5]: print('FALHA', r[0], r[1], 'esperado', r[2], 'obtido', r[3], r[4])
    sys.exit(0 if all(r[5] for r in res) and len(res) == 111 + 1276 else 1)

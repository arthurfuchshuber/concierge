# CE1/CE11: fuzz determinístico (semente fixa) de 10.000 literais e identificadores com escapes válidos e inválidos,
# nos bancos locais t3 (UTF8), tl1 (LATIN1) e tpol (SQL_ASCII), sessões on e off. Para cada entrada:
#   * a consulta da sombra E1+E2 não pode falhar (0 erro do PostgreSQL);
#   * referência = o próprio PostgreSQL do banco/sessão: literal avaliado por `select <literal>`; identificador entre
#     aspas/U& pelo nome da coluna (chave de row_to_json). Cada referência é um comando separado (erro não interrompe);
#   * PG recusa → a anotação DEC não pode ser DECODIFICAVEL;
#   * PG aceita e a anotação é DECODIFICAVEL → valor idêntico ao do PG;
#   * PG aceita e a anotação não decodifica → só com motivo conservador previsto no desenho: codificacao_nao_utf8
#     (fora de UTF8), uescape; NAO_TEXTO só para B''/X''. Qualquer outro caso conta como divergência;
#   * fora de UTF8, nenhum valor DECODIFICAVEL tem caractere acima de 0x7F; a anotação NOME de entrada não ASCII não
#     tem esqueleto (normalize não é chamado).
# Uso: PSQL=... python3 testa-fuzz-e2.py [resumo.json]
import csv, hashlib, io, json, os, random, shlex, subprocess, sys, tempfile
from sombra_comum_e2 import anotacoes
SEMENTE = 20261209
BANCOS = {'t3': 'UTF8', 'tl1': 'LATIN1', 'tpol': 'SQL_ASCII'}
ESC = ['\\x41', '\\x4', '\\x', '\\xZZ', '\\x7f', '\\x80', '\\xC3\\xA9', '\\xC3', '\\xE9', '\\xF0\\x9F\\x98\\x80', '\\xED\\xA0\\x80',
       '\\xC0\\xAF', '\\101', '\\1', '\\0', '\\000', '\\400', '\\777', '\\351', '\\u00e9', '\\u0041', '\\u0000', '\\uD800', '\\uDC00',
       '\\uD83D\\uDE00', '\\uD83D', '\\u12', '\\U0001F600', '\\U00110000', '\\U00000041', '\\U0000', '\\b', '\\f', '\\n',
       '\\r', '\\t', '\\q', '\\\\', "\\'", '\\', '\\a', '\\v']
UESC = ['\\0041', '\\00e9', '\\+000041', '\\+01F600', '\\D800', '\\DC00', '\\D83D\\DE00', '\\0000', '\\\\', '\\', '\\00', '\\+11FFFF', '\\zz']
TXT = ['a', 'B', 'key', 'pass', 'word', ' ', '_', '0', '9', "''", '%', '-', '.']
RAW = {'t3': ['é', 'ß', 'ç', '😀', 'а', '́'], 'tl1': ['é', 'ß', 'ç'], 'tpol': ['é', 'ß', '😀']}
def gera(banco, n=10000):
    r = random.Random(SEMENTE); out = []
    for i in range(n):
        tipo = r.random(); pecas = r.randint(0, 6); raw = RAW[banco]
        if tipo < 0.80:
            pre = r.choice(['', 'E', 'e', 'N', 'U&', 'u&', 'E', 'U&', '$$', '$t$', 'B', 'X'])
            if pre in ('$$', '$t$'):
                corpo = ''.join(r.choice(TXT[:-2] + ESC[:6] + raw) for _ in range(pecas)); lit = pre + corpo + pre
            elif pre in ('B', 'X'):
                lit = pre + "'" + ''.join(r.choice('01' if pre == 'B' else '0123456789abcdefg') for _ in range(pecas)) + "'"
            else:
                pool = TXT + (UESC if pre.lower() == 'u&' else ESC) + raw
                corpo = ''.join(r.choice(pool) for _ in range(pecas))
                lit = pre + "'" + corpo + "'"
                if pre.lower() == 'u&' and r.random() < 0.15: lit = lit.replace('\\', '!') + " UESCAPE '!'"
            out.append(('fz%05d' % i, 'lit', lit))
        else:
            u = r.random() < 0.6
            pool = ['a', 'k', 'ey', '_', ' ', 'X', '""'] + (UESC if u else []) + raw
            corpo = ''.join(r.choice(pool) for _ in range(max(1, pecas)))
            ident = ('U&"' if u else '"') + corpo + '"'
            if u and r.random() < 0.15: ident = ident.replace('\\', '!') + " UESCAPE '!'"
            out.append(('fz%05d' % i, 'ident', ident))
    return out
def referencia(banco, scs, itens):
    """Avalia cada item no próprio PG (um comando por item; erros não interrompem). Devolve {id: valor}."""
    linhas = []
    for i, t, x in itens:
        if t == 'lit': linhas.append(f"select '{i}', concat({x});")
        else: linhas.append(f"select '{i}', k from json_object_keys(row_to_json((select r from (select 1 as {x}) r))::json) k;")
    d = tempfile.mkdtemp(); os.chmod(d, 0o755); p = os.path.join(d, 'ref.sql')
    open(p, 'w', encoding='utf-8').write('\n'.join(linhas) + '\n'); os.chmod(p, 0o644)
    env = dict(os.environ, PGOPTIONS=f'-c default_transaction_read_only=on -c standard_conforming_strings={scs}')
    r = subprocess.run(shlex.split(os.environ.get('PSQL', 'psql')) + ['-X', '-q', '--csv', '-t', '-d', banco, '-f', p],
                       capture_output=True, env=env)
    out = r.stdout.decode('utf-8', 'replace')
    return {row[0]: row[1] for row in csv.reader(io.StringIO(out)) if len(row) == 2}
def executa():
    res = {'semente': SEMENTE, 'bancos': {}}; ok = True; amostras = []
    for banco, enc in BANCOS.items():
        itens = gera(banco)
        res['bancos'][banco] = {'codificacao': enc, 'entradas': len(itens),
                                'sha256_entradas': hashlib.sha256(json.dumps(itens, ensure_ascii=False).encode()).hexdigest()}
        for scs in ('on', 'off'):
            ref = referencia(banco, scs, itens)
            A = []; erro = None
            for j in range(0, len(itens), 2500):
                lote = itens[j:j + 2500]
                ents = [(i, ('select ' + x) if t == 'lit' else ('select 1 as ' + x), None) for i, t, x in lote]
                try:
                    a, _ = anotacoes(ents, scs, banco); A += a
                except RuntimeError as e:
                    erro = str(e)[:300]; break
            c = {'erro_pg_na_sombra': erro, 'pg_aceita': len(ref), 'pg_recusa': len(itens) - len(ref),
                 'decodificavel_igual_pg': 0, 'divergencias': 0, 'conservador': {}, 'nao_ascii_decodificado_fora_utf8': 0,
                 'esqueleto_fora_utf8': 0, 'nao_texto': 0}
            dec = {}
            for a in A:
                e = json.loads(a['evidencia'])
                if e['leitura'] != scs: continue
                if a['componente'] == 'DEC' and e['tipo'] in ('literal', 'literal_dolar', 'ident_aspas', 'ident_unicode'):
                    dec.setdefault(a['id'], (a, e))
                if a['componente'] == 'NOME' and enc != 'UTF8' and e.get('esqueleto'): c['esqueleto_fora_utf8'] += 1
            for i, t, x in itens:
                if i not in dec: c['divergencias'] += 1; amostras.append((banco, scs, i, x, 'sem_anotacao', ref.get(i))); continue
                a, e = dec[i]; pg = ref.get(i)
                if a['classe'] == 'DECODIFICAVEL':
                    if pg is None or a['valor'] != pg:
                        c['divergencias'] += 1; amostras.append((banco, scs, i, x, a['valor'], pg))
                    else: c['decodificavel_igual_pg'] += 1
                    if enc != 'UTF8' and any(ord(ch) > 0x7F for ch in a['valor']): c['nao_ascii_decodificado_fora_utf8'] += 1
                elif a['classe'] == 'NAO_TEXTO':
                    c['nao_texto'] += 1
                    if not (t == 'lit' and x[:1] in 'BbXx'): c['divergencias'] += 1; amostras.append((banco, scs, i, x, 'NAO_TEXTO', pg))
                elif pg is not None:
                    m = e['motivo']
                    if m == 'uescape' or (m == 'codificacao_nao_utf8' and enc != 'UTF8'):
                        c['conservador'][m] = c['conservador'].get(m, 0) + 1
                    else:
                        c['divergencias'] += 1; amostras.append((banco, scs, i, x, 'NAO_DECODIFICAVEL:' + str(m), pg))
            res['bancos'][banco][scs] = c
            ok = ok and erro is None and c['divergencias'] == 0 and c['nao_ascii_decodificado_fora_utf8'] == 0 and c['esqueleto_fora_utf8'] == 0
            print(banco, scs, json.dumps(c, ensure_ascii=False), flush=True)
    res['amostras_divergencia'] = amostras[:40]; res['ok'] = ok
    return res
if __name__ == '__main__':
    res = executa()
    if len(sys.argv) > 1: json.dump(res, open(sys.argv[1], 'w'), ensure_ascii=False, indent=1)
    for a in res['amostras_divergencia'][:40]: print('DIV', a)
    print('CE1/CE11:', res['ok']); sys.exit(0 if res['ok'] else 1)

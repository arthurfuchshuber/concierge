# CE1/CE11: fuzz determinístico (semente fixa) de 10.000 literais e identificadores com escapes válidos e inválidos,
# nos bancos locais t3 (UTF8), tl1 (LATIN1) e tpol (SQL_ASCII), sessões on e off. Para cada entrada:
#   * a consulta da sombra E1+E2 não pode falhar (0 erro do PostgreSQL);
#   * referência = o próprio PostgreSQL do banco/sessão: literal avaliado por `select <literal>`; identificador entre
#     aspas/U& pelo nome da coluna (chave de row_to_json). Cada referência roda isolada num bloco DO (item entre aspas
#     de dólar, SQL dinâmico, exceção = recusa), para que um literal sem fecho não engula os itens seguintes;
#   * PG recusa → a anotação DEC não pode ser DECODIFICAVEL;
#   * PG aceita e a anotação é DECODIFICAVEL → valor idêntico ao do PG;
#   * PG aceita e a anotação não decodifica → só com motivo conservador previsto no desenho: codificacao_nao_utf8
#     (fora de UTF8), uescape; NAO_TEXTO só para B''/X''. Qualquer outro caso conta como divergência;
#   * fora de UTF8, nenhum valor DECODIFICAVEL tem caractere acima de 0x7F vindo de escape (caractere cru do texto é
#     copiado, não decodificado); a anotação NOME de entrada não ASCII não
#     tem esqueleto (normalize não é chamado).
# Uso: PSQL=... python3 testa-fuzz-e2.py [resumo.json]
import csv, hashlib, io, json, os, random, shlex, subprocess, sys, tempfile
from sombra_comum_e2 import consulta, linhas, roda, sombra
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
    """Avalia cada item no próprio PG, isolado num bloco DO com o item entre aspas de dólar (um literal sem fecho não
    engole os itens seguintes) e SQL dinâmico analisado na sessão (scs); erro do PG = item recusado. O valor sai em
    hexadecimal dos bytes na codificação do servidor (RAISE NOTICE). Devolve {id: valor}."""
    linhas = []
    for i, t, x in itens:
        assert '$fzi$' not in x
        if t == 'lit': q = "'select concat(' || $fzi$" + x + "$fzi$ || ')'"
        else: q = ("'select k from json_object_keys(row_to_json((select r from (select 1 as ' || $fzi$" + x +
                   "$fzi$ || ') r))::json) k'")
        linhas.append("do $fzq$ declare v text; begin execute " + q + " into v; "
                      "raise notice 'FZREF|%|%', '" + i + "', encode(convert_to(v, current_setting('server_encoding')), 'hex'); "
                      "exception when others then null; end $fzq$;")
    d = tempfile.mkdtemp(); os.chmod(d, 0o755); p = os.path.join(d, 'ref.sql')
    open(p, 'w', encoding='utf-8').write('\n'.join(linhas) + '\n'); os.chmod(p, 0o644)
    env = dict(os.environ, PGOPTIONS=f'-c default_transaction_read_only=on -c standard_conforming_strings={scs}')
    r = subprocess.run(shlex.split(os.environ.get('PSQL', 'psql')) + ['-X', '-q', '-d', banco, '-f', p],
                       capture_output=True, env=env)
    ref = {}
    for l in r.stderr.decode('ascii', 'replace').splitlines():
        if 'FZREF|' in l:
            _, i, hx = l[l.index('FZREF|'):].split('|')
            ref[i] = bytes.fromhex(hx.strip()).decode('utf-8', 'surrogateescape')
    return ref
def nao_ascii_decodificado(valor, fonte):
    """Caracteres acima de 0x7F no valor que não estão crus no texto-fonte (vieram de escape)."""
    from collections import Counter
    a = Counter(ch for ch in valor if ord(ch) > 0x7F); b = Counter(ch for ch in fonte if ord(ch) > 0x7F)
    return sum((a - b).values())
HEX = ("select a.id, a.componente, encode(convert_to(a.alvo, current_setting('server_encoding')), 'hex') as alvo_hex, "
       "encode(convert_to(a.valor, current_setting('server_encoding')), 'hex') as valor_hex, a.classe, "
       "a.evidencia::text as evidencia from sb2_anot a where a.componente in ('DEC', 'NOME') order by a.id, a.posicao")
def dehex(h): return bytes.fromhex(h).decode('utf-8', 'surrogateescape') if h else ('' if h == '' else None)
def executa():
    """Referência por TOKEN: o valor do PG é o do próprio token anotado (alvo da DEC) avaliado isolado na mesma sessão;
    a referência do item inteiro serve para (a) item que o PG aceita e não tem token de texto anotado = divergência e
    (b) conferir que, quando o item é um único token, as duas referências coincidem. Valores trafegam em hexadecimal
    dos bytes do servidor (sem conversão de fim de linha do cliente)."""
    res = {'semente': SEMENTE, 'bancos': {}}; ok = True; amostras = []
    for banco, enc in BANCOS.items():
        itens = gera(banco)
        res['bancos'][banco] = {'codificacao': enc, 'entradas': len(itens),
                                'sha256_entradas': hashlib.sha256(json.dumps(itens, ensure_ascii=False).encode()).hexdigest()}
        for scs in ('on', 'off'):
            ref_item = referencia(banco, scs, itens)
            A = []; erro = None
            for j in range(0, len(itens), 2500):
                lote = itens[j:j + 2500]
                ents = [(i, ('select ' + x) if t == 'lit' else ('select 1 as ' + x), None, 'sql') for i, t, x in lote]
                try:
                    o, _ = roda(consulta(ents, sombra(), HEX), scs, banco); A += linhas(o)
                except RuntimeError as e:
                    erro = str(e)[:300]; break
            c = {'erro_pg_na_sombra': erro, 'pg_aceita_item': len(ref_item), 'pg_recusa_item': len(itens) - len(ref_item),
                 'com_token_de_texto': 0, 'sem_token_de_texto': 0, 'pg_aceita_token': 0, 'pg_recusa_token': 0,
                 'decodificavel_igual_pg': 0, 'divergencias': 0, 'conservador': {}, 'nao_ascii_decodificado_fora_utf8': 0,
                 'esqueleto_fora_utf8': 0, 'nao_texto': 0, 'item_unitario': 0, 'item_unitario_ref_igual': 0}
            dec = {}
            for a in A:
                e = json.loads(a['evidencia'])
                if e['leitura'] != scs: continue
                if a['componente'] == 'DEC' and e['tipo'] in ('literal', 'literal_dolar', 'ident_aspas', 'ident_unicode'):
                    dec.setdefault(a['id'], (a, e))
                if a['componente'] == 'NOME' and enc != 'UTF8' and e.get('esqueleto'): c['esqueleto_fora_utf8'] += 1
            tipo = {i: t for i, t, x in itens}
            toks = [(i, tipo[i], dehex(dec[i][0]['alvo_hex'])) for i in dec]
            ref_tok = referencia(banco, scs, [(i, 'lit' if dec[i][1]['tipo'].startswith('literal') else 'ident', x)
                                              for i, t, x in toks])
            for i, t, x in itens:
                if i not in dec:
                    c['sem_token_de_texto'] += 1
                    if i in ref_item: c['divergencias'] += 1; amostras.append((banco, scs, i, x, 'sem_anotacao', ref_item[i]))
                    continue
                c['com_token_de_texto'] += 1
                a, e = dec[i]; alvo = dehex(a['alvo_hex']); pg = ref_tok.get(i); val = dehex(a['valor_hex'])
                c['pg_aceita_token' if pg is not None else 'pg_recusa_token'] += 1
                if alvo == x:
                    c['item_unitario'] += 1
                    if ref_item.get(i) == pg: c['item_unitario_ref_igual'] += 1
                    else: c['divergencias'] += 1; amostras.append((banco, scs, i, x, 'ref_item_difere_ref_token', ref_item.get(i), pg))
                if a['classe'] == 'DECODIFICAVEL':
                    if pg is None or val != pg:
                        c['divergencias'] += 1; amostras.append((banco, scs, i, alvo, val, pg))
                    else: c['decodificavel_igual_pg'] += 1
                    if enc != 'UTF8' and nao_ascii_decodificado(val, alvo) > 0: c['nao_ascii_decodificado_fora_utf8'] += 1
                elif a['classe'] == 'NAO_TEXTO':
                    c['nao_texto'] += 1
                    if not (e['tipo'] == 'literal' and alvo[:1] in 'BbXx'): c['divergencias'] += 1; amostras.append((banco, scs, i, alvo, 'NAO_TEXTO', pg))
                elif pg is not None:
                    m = e['motivo']
                    if m == 'uescape' or (m == 'codificacao_nao_utf8' and enc != 'UTF8'):
                        c['conservador'][m] = c['conservador'].get(m, 0) + 1
                    else:
                        c['divergencias'] += 1; amostras.append((banco, scs, i, alvo, 'NAO_DECODIFICAVEL:' + str(m), pg))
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

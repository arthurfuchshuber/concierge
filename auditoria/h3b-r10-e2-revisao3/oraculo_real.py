# Oráculo REAL (só testes): tokens do core_yylex do servidor PostgreSQL local (scan.l real), pela função de teste
# pgscan_tokens (oraculo-lexer/), no banco descartável t_lexer. Nada aqui entra na R9 nem na E2.
#   tokens(textos, scs) -> lista com, para cada texto, lista de (pos, fim, tok, valor) ou ('erro', mensagem)
#   reais(texto, campo, tk) -> tokens planos, com o corpo de função (literal dólar logo depois de AS, no nível de topo
#       de 'definicao') varrido de novo e com as posições deslocadas: o mesmo tratamento que o scan_pg dá ao corpo.
#   vr(entrada, saida, campo, scs) -> falhas das verificações reais VR-1 e VR-2 de uma saída MASCARADA.
import csv, json, os, subprocess, tempfile
ML, MB = '-- comentário omitido', '/* comentário omitido */'
SCONSTS = {261, 262, 263, 264}          # SCONST, USCONST, BCONST, XCONST (gram.h 16.15 = 16.16)
AS_KW = 'as'
DB = os.environ.get('LEXER_DB', 't_lexer')
csv.field_size_limit(10 ** 9)

def tokens(textos, scs):
    if not textos: return []
    d = tempfile.mkdtemp(prefix='oraculo-'); os.chmod(d, 0o777)
    ent, sai = os.path.join(d, 'e.csv'), os.path.join(d, 's.csv')
    with open(ent, 'w', encoding='utf-8', newline='') as f:
        w = csv.writer(f)
        for i, t in enumerate(textos): w.writerow([i, t])
    os.chmod(ent, 0o644)
    sql = (f"set standard_conforming_strings = {scs};\n"
           "create temp table e(id int, t text);\n"
           f"\\copy e from '{ent}' csv\n"
           f"\\copy (select id, pgscan_seguro(t)::text from e order by id) to '{sai}' csv\n")
    r = subprocess.run(['runuser', '-u', 'postgres', '--', 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', DB],
                       input=sql, text=True, capture_output=True)
    if r.returncode: raise RuntimeError(r.stderr)
    out = [None] * len(textos)
    for i, j in csv.reader(open(sai, encoding='utf-8', newline='')):
        v = json.loads(j)
        out[int(i)] = ('erro', v['erro']) if isinstance(v, dict) else [tuple(x) for x in v]
    for p in (ent, sai): os.remove(p)
    os.rmdir(d)
    return out

def corpos(texto, campo, tk):
    """[(início, fim, abertura, fechamento)] dos corpos de função no nível de topo de 'definicao'."""
    if campo != 'definicao' or isinstance(tk, tuple): return []
    r = []
    for a, b in zip(tk, tk[1:]):
        if a[2] > 274 and (a[3] or '').lower() == AS_KW and b[2] == 261 and texto[b[0]] == '$':
            tag = texto[b[0]:texto.index('$', b[0] + 1) + 1]
            if texto[b[0]:b[1]].endswith(tag) and b[1] - b[0] >= 2 * len(tag):
                r.append((b[0] + len(tag), b[1] - len(tag), tag))
    return r

def reais(texto, campo, tk, tk_corpos):
    """tokens planos: tk com cada corpo trocado por (abre, tokens do corpo deslocados, fecha)."""
    if isinstance(tk, tuple): return tk
    cs = corpos(texto, campo, tk); out = []
    for t in tk:
        c = next((x for x in cs if x[0] - len(x[2]) == t[0]), None)
        if not c: out.append(t); continue
        sub = tk_corpos[(c[0], c[1])]
        if isinstance(sub, tuple): return ('erro', 'corpo: ' + sub[1])
        out.append((t[0], c[0], -1, c[2]))
        out += [(p + c[0], f + c[0], k, v) for p, f, k, v in sub]
        out.append((c[1], t[1], -2, c[2]))
    return out

def lote(itens, scs):
    """itens: [(texto, campo)] -> tokens planos reais (com corpos), em 2 rodadas no servidor."""
    tk = tokens([t for t, c in itens], scs)
    pend = []
    for (t, c), x in zip(itens, tk):
        for a, b, tag in corpos(t, c, x): pend.append(t[a:b])
    u = sorted(set(pend)); sub = dict(zip(u, tokens(u, scs))) if u else {}
    res = []
    for (t, c), x in zip(itens, tk):
        res.append(reais(t, c, x, {(a, b): sub[t[a:b]] for a, b, tag in corpos(t, c, x)}))
    return res

def classes(texto, R):
    """classe real de cada caractere: T token, W espaço, C resto (comentário) — fora dos tokens."""
    k = ['W' if ch in ' \t\n\r\f\v' else 'C' for ch in texto]
    for p, f, tok, v in R:
        for i in range(p, f): k[i] = 'T'
    return k

def separadores_string(texto, p, f, scs):
    """pedaços ENTRE as partes de um literal de aspas simples que o lexer real juntou (continuação)."""
    s = texto[p:f]; i = s.index("'"); esc = s[:i].lower() == 'e' or scs == 'off'; seps = []
    while True:
        i += 1
        while i < len(s):
            if esc and s[i] == '\\': i += 2; continue
            if s[i] == "'":
                if i + 1 < len(s) and s[i + 1] == "'": i += 2; continue
                break
            i += 1
        j = i + 1
        if j >= len(s): return seps
        k = s.index("'", j); seps.append(s[j:k]); i = k

def vr(entrada, saida, Re, Rs, scs):
    """VR-1: mesma sequência real (código, valor) na entrada e na saída (comentário é espaço para o lexer real).
       VR-2: na saída, tudo o que não é token nem espaço é marcador exato; e nenhum literal real juntado por
       continuação tem comentário entre as partes."""
    f = []
    if isinstance(Re, tuple) or isinstance(Rs, tuple): return ['VR-erro']
    if [(t[2], t[3]) for t in Re] != [(t[2], t[3]) for t in Rs]: f.append('VR-1')
    if not _so_marcas(saida, classes(saida, Rs)): f.append('VR-2a')
    for p, fim, tok, v in Rs:
        if tok in SCONSTS and saida[p] != '$' and any(x.strip() for x in separadores_string(saida, p, fim, scs)): f.append('VR-2b')
    return f

def _spans(k):
    i = 0
    while i < len(k):
        if k[i] == 'C':
            j = i
            while j < len(k) and k[j] == 'C': j += 1
            yield i, j; i = j
        else: i += 1

def _so_marcas(saida, k):
    """os trechos fora de token, sem espaço, são só os marcadores exatos (lacunas inteiras)."""
    i = 0; n = len(saida)
    while i < n:
        if k[i] == 'T': i += 1; continue
        j = i
        while j < n and k[j] != 'T': j += 1
        g = saida[i:j]; x = 0
        while x < len(g):
            if g[x] in ' \t\n\r\f\v': x += 1
            elif g.startswith(ML, x): x += len(ML)
            elif g.startswith(MB, x): x += len(MB)
            else: return False
        i = j
    return True

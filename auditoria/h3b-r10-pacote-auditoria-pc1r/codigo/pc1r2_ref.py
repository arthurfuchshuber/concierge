# Ferramenta de DESENHO (não é implementação da R9): modelo de referência da PC-1r REVISADA (correção F-1/F-2,
# REVISAO2-CORRECAO-F1F2.md §2). pc1r_ref.py (4c24a72) fica intacto para reprodução. Mudanças:
#   * marcador sem colchetes (candidato F-2): '-- comentário omitido' e '/* comentário omitido */';
#   * PC1-R4b: comentário que contém QUALQUER forma $...$ (inclui $$ e $1$) -> campo omitido (F-1);
#   * PC1-R4c: varredura independente (scan_pg, escrita a partir das regras do scan.l do PostgreSQL, sem usar a E1)
#     com erro, ou com posições de comentário diferentes das da E1 -> campo omitido;
#   * PC1-R6v: verificação da SAÍDA (VE-1 sequência bruta de formas $...$, VE-2 varredura independente) -> se falhar,
#     campo omitido (falha fechada);
#   * comentarios_mascarados (P-PC1-2).
# Limite: escrito pelo mesmo autor das regras e dos casos; NÃO substitui revisão independente nem código.
import re
import alin_ref2 as L
CAMPOS_SQL = ('definicao', 'qual', 'with_check', 'indexdef', 'column_default')
ML = '-- comentário omitido'
MB = '/* comentário omitido */'
OM = '[omitido: comentário sem delimitação segura]'
FORMA_DOLAR = re.compile(r'\$[A-Za-z0-9_\u0080-\U0010FFFF]*\$')          # VE-1 e PC1-R4b (mesma expressão)
_ID0 = re.compile(r'[A-Za-z_\u0080-\U0010FFFF]')
_IDC = re.compile(r'[A-Za-z0-9_$\u0080-\U0010FFFF]')
_TAG = re.compile(r'\$([A-Za-z_\u0080-\U0010FFFF][A-Za-z0-9_\u0080-\U0010FFFF]*)?\$')

MUT = set()   # mutantes de desenho (só fuzz-estrutura-pc1r2.py): sem_R4b, sem_R4c, sem_R6v

class ErroVarredura(Exception):
    pass

def _scan(t, ini, fim, scs, campo, corpo, out):
    """Varredura independente (regras do scan.l): emite (tipo, início, fim). tipo: com, lit, qid, dabre, dfecha,
    dlit, cod. No nível de topo de 'definicao', um literal dólar precedido da palavra AS é corpo de função e é
    varrido como código (como o PL/pgSQL e o SQL fazem ao ler o corpo)."""
    i = ini; ult = []                                   # últimos tokens significativos (para detectar AS)
    while i < fim:
        ch = t[i]
        if t.startswith('--', i):
            j = i + 2
            while j < fim and t[j] not in '\n\r': j += 1
            out.append(('com', i, j)); i = j; continue
        if t.startswith('/*', i):
            d = 1; j = i + 2
            while j < fim and d:
                if t.startswith('/*', j): d += 1; j += 2
                elif t.startswith('*/', j): d -= 1; j += 2
                else: j += 1
            if d: raise ErroVarredura('comentário de bloco aberto')
            out.append(('com', i, j)); i = j; continue
        if ch in " \t\n\r\f\v": i += 1; continue
        if ch == "'" or ((ch in 'EeNnBbXx') and i + 1 < fim and t[i + 1] == "'" and not (i > ini and _IDC.match(t[i - 1]))) \
                or (ch in 'Uu' and t.startswith('&\'', i + 1) and not (i > ini and _IDC.match(t[i - 1]))):
            esc = ch in 'Ee' or (ch == "'" and scs == 'off')
            j = t.index("'", i) + 1
            while True:
                if j >= fim: raise ErroVarredura('literal aberto')
                if esc and t[j] == '\\': j += 2; continue
                if t[j] == "'":
                    if j + 1 < fim and t[j + 1] == "'": j += 2; continue
                    j += 1; break
                j += 1
            out.append(('lit', i, j)); ult.append('lit'); i = j; continue
        if ch == '"' or (ch in 'Uu' and t.startswith('&"', i + 1)):
            j = t.index('"', i) + 1
            while True:
                if j >= fim: raise ErroVarredura('identificador aberto')
                if t[j] == '"':
                    if j + 1 < fim and t[j + 1] == '"': j += 2; continue
                    j += 1; break
                j += 1
            out.append(('qid', i, j)); ult.append('qid'); i = j; continue
        if ch == '$':
            m = _TAG.match(t, i, fim)
            if m:
                k = t.find(m.group(0), m.end(), fim)
                if k < 0: raise ErroVarredura('literal dólar aberto')
                if campo == 'definicao' and not corpo and ult and ult[-1] == 'AS':
                    out.append(('dabre', i, m.end()))
                    _scan(t, m.end(), k, scs, campo, True, out)
                    out.append(('dfecha', k, k + len(m.group(0))))
                else:
                    out.append(('dlit', i, k + len(m.group(0))))
                ult.append('dol'); i = k + len(m.group(0)); continue
            j = i + 1
            while j < fim and t[j].isdigit(): j += 1
            out.append(('cod', i, j)); ult.append('param'); i = j; continue
        if _ID0.match(ch):
            j = i + 1
            while j < fim and _IDC.match(t[j]): j += 1
            out.append(('cod', i, j)); ult.append('AS' if t[i:j].upper() == 'AS' else 'id'); i = j; continue
        out.append(('cod', i, i + 1)); ult.append(ch); i += 1
    return out

def scan_pg(t, scs, campo):
    return _scan(t, 0, len(t), scs, campo, False, [])

def _com_e1(T):
    p = 0; s = []
    for k, x in T:
        if k == 'com': s.append((p, p + len(x)))
        p += len(x)
    return s

def nao_com(t, S):
    return [(k, t[a:b]) for k, a, b in S if k != 'com']

def verifica_saida(entrada, saida, scs, campo):
    """VE-1 e VE-2 sobre a saída MASCARADA. Devolve lista de falhas (vazia = aprovada)."""
    f = []
    if FORMA_DOLAR.findall(saida) != FORMA_DOLAR.findall(entrada): f.append('VE-1')
    try:
        Si, So = scan_pg(entrada, scs, campo), scan_pg(saida, scs, campo)
        if nao_com(entrada, Si) != nao_com(saida, So): f.append('VE-2a')
        if any(saida[a:b] not in (ML, MB) for k, a, b in So if k == 'com'): f.append('VE-2b')
        if sum(k == 'dabre' for k, a, b in So) != sum(k == 'dfecha' for k, a, b in So): f.append('VE-2c')
    except ErroVarredura:
        f.append('VE-2e')
    return f

def pc1r2(campo, texto, falha_saida=None):
    """(estado, regra, saída, comentarios_mascarados)."""
    if campo not in CAMPOS_SQL: return 'FORA_PC1', 'R1', texto, None                                # PC1-R1
    if '--' not in texto and '/*' not in texto: return 'INALTERADO_PC1', 'R2', texto, 0               # PC1-R2
    lt = {m: L.lex(texto, m) for m in ('on', 'off')}
    if any(t[0] == 'erro' for m in lt for t in lt[m]) or lt['on'] != lt['off']:
        return 'OMITIDO_PC1', 'R3', OM, None                                                         # PC1-R3
    T = lt['on']
    if any(t[0] == 'com' and t[1].startswith('/*') and '/*' in t[1][2:] for t in T):
        return 'OMITIDO_PC1', 'R4', OM, None                                                         # PC1-R4
    if 'sem_R4b' not in MUT and any(t[0] == 'com' and FORMA_DOLAR.search(t[1]) for t in T):
        return 'OMITIDO_PC1', 'R4b', OM, None                                                        # PC1-R4b (F-1)
    if campo == 'definicao' and not any(t[0] == 'delim' for t in T) and any(
            t[0] == 'lit' and t[1].startswith('$') and ('--' in t[1] or '/*' in t[1]) for t in T):
        return 'OMITIDO_PC1', 'R5', OM, None                                                         # PC1-R5
    if 'sem_R4c' in MUT: ci = None
    else:
      try:
        ci = {m: [(a, b) for k, a, b in scan_pg(texto, m, campo) if k == 'com'] for m in ('on', 'off')}
      except ErroVarredura:
        return 'OMITIDO_PC1', 'R4c', OM, None                                                        # PC1-R4c
    if ci and (ci['on'] != _com_e1(T) or ci['off'] != _com_e1(T)):
        return 'OMITIDO_PC1', 'R4c', OM, None                                                        # PC1-R4c
    n = sum(t[0] == 'com' for t in T)
    if not n: return 'INALTERADO_PC1', 'R7', texto, 0                                                # PC1-R7
    saida = ''.join((ML if t[1].startswith('--') else MB) if t[0] == 'com' else t[1] for t in T)
    if falha_saida: saida = falha_saida(saida)                                                       # só mutantes
    if 'sem_R6v' not in MUT and any(verifica_saida(texto, saida, m, campo) for m in ('on', 'off')):
        return 'OMITIDO_PC1', 'R6v', OM, None                                                        # PC1-R6v
    return 'MASCARADO_PC1', 'R6', saida, n                                                           # PC1-R6

def pc1r_antigo_sem_r4b(campo, texto):
    """PC-1r de 4c24a72 (marcadores com colchetes, sem R4b/R4c/R6v): só para mostrar que os casos F-1 a reprovam."""
    import pc1r_ref
    return pc1r_ref.pc1r(campo, texto)

# ---------------- PC1-I2 (alternativa desenhada para F-2: a cadeia ignora os spans de comentário) ----------------
# A cadeia roda sobre o texto SEM comentários (linha -> '', bloco -> ' '); depois os marcadores são reinseridos por
# alinhamento de unidades (tokens não espaço; '[omitido...]' conta como uma unidade). Falha de alinhamento, marcador de
# linha sem quebra de linha antes da unidade seguinte, ou verificação estrutural da saída falha -> campo omitido.
def sem_comentarios(texto):
    # bloco -> ' ' só quando não há espaço antes (evita colar tokens); ajuste feito após a 1ª rodada (só espaçamento)
    out = ''
    for t in L.lex(texto, 'on'):
        if t[0] != 'com': out += t[1]
        elif not t[1].startswith('--') and not (out[-1:] in (' ', '\t', '\n', '\r')): out += ' '
    return out

def _unidades(texto):
    T = L.lex(texto, 'on'); U = []; W = ['']; i = 0
    while i < len(T):
        k, x = T[i]
        if k == 'esp': W[-1] += x; i += 1; continue
        if k == 'op' and x == '[' and i + 1 < len(T) and T[i + 1][1] == 'omitido':
            j = i
            while j < len(T) and T[j][1] != ']': j += 1
            if j == len(T): return None
            U.append(('mask', ''.join(t[1] for t in T[i:j + 1]))); W.append(''); i = j + 1; continue
        U.append((k, x)); W.append(''); i += 1
    return U, W

def _quebras(w):
    """posições logo após cada quebra de linha (CRLF conta uma vez)."""
    p = []; i = 0
    while i < len(w):
        if w.startswith('\r\n', i): i += 2; p.append(i)
        elif w[i] in '\r\n': i += 1; p.append(i)
        else: i += 1
    return p

def reinsere(texto, saida_cadeia):
    """(estado, saída). texto = original (com comentários); saida_cadeia = saída da cadeia sobre sem_comentarios(texto).
    Cada marcador volta ao intervalo entre as mesmas unidades, depois do mesmo número de quebras de linha e do mesmo
    recuo que o comentário tinha no original (limitado ao espaço disponível)."""
    if saida_cadeia.startswith('[omitido: '): return 'OMITIDO_CADEIA', saida_cadeia
    T = L.lex(texto, 'on'); coms = []; u = 0; gap = ''
    for k, x in T:
        if k == 'com':
            q = _quebras(gap); rec = len(gap) - (q[-1] if q else 0)
            coms.append((u, x.startswith('--'), len(q), rec))
        elif k == 'esp': gap += x
        else: u += 1; gap = ''
    a, b = _unidades(sem_comentarios(texto)), _unidades(saida_cadeia)
    if a is None or b is None or len(a[0]) != len(b[0]): return 'OMITIDO_I2', OM
    for (ka, xa), (kb, xb) in zip(a[0], b[0]):
        if ka == 'lit' and kb in ('mask', 'lit'): continue
        if (ka, xa) != (kb, xb): return 'OMITIDO_I2', OM
    U, W = b
    W = list(W); ins = [[] for _ in W]
    for c, linha, nq, rec in coms:
        w = W[c]; q = _quebras(w)
        if nq > len(q): return 'OMITIDO_I2', OM
        p0 = q[nq - 1] if nq else 0
        j = p0
        while j < len(w) and j - p0 < rec and w[j] in ' \t': j += 1
        if ins[c] and ins[c][-1][0] > j: j = ins[c][-1][0]
        if linha and not any(x >= j for x in [y - 1 for y in q]) and c != len(U): return 'OMITIDO_I2', OM
        ins[c].append((j, ML if linha else MB))
    for c in range(len(W)):
        w = W[c]; out = ''; k = 0
        for j, m in ins[c]:
            out += w[k:j] + m; k = j
        W[c] = out + w[k:]
    final = ''.join(W[i] + U[i][1] for i in range(len(U))) + W[len(U)]
    for m in ('on', 'off'):
        try:
            So, Sc = scan_pg(final, m, 'definicao'), scan_pg(saida_cadeia, m, 'definicao')
        except ErroVarredura:
            return 'OMITIDO_I2', OM
        if nao_com(final, So) != nao_com(saida_cadeia, Sc) or any(final[x:y] not in (ML, MB) for k, x, y in So if k == 'com'):
            return 'OMITIDO_I2', OM
    if FORMA_DOLAR.findall(final) != FORMA_DOLAR.findall(saida_cadeia): return 'OMITIDO_I2', OM
    return 'MASCARADO_I2', final

# MODELO DE REFERÊNCIA DA IMPLEMENTAÇÃO L1 (C2/C3): cópia de ../h3b-r10-e2-revisao3/pc1r3_ref.py (intacto) com UMA
# mudança, prevista no escopo C2 do PREPARACAO-L1-E2.md ("R4e PARAMETRIZADA por server_version_num"): VERSAO.
#   VERSAO <  170000 (PG 16): \v fora de literal -> ErroVarredura PC1-R4e (igual ao pc1r3_ref.py);
#   VERSAO >= 170000 (PG 17): \v é espaço (scan.l REL_17_6: space e non_newline_space), inclusive no separador da
#                             continuação de literal. Os demais itens da R4e ficam (pré-validação PG 17.6: mesmos erros).
# Diferença conferida por diferencia-modelo-l1.py: com VERSAO = 160000 este arquivo é idêntico ao pc1r3_ref.py em
# todo texto; com 170000 difere só em textos com \v.
# Ferramenta de DESENHO (não é implementação da R9): modelo de referência da PC-1r, REVISÃO 3 (resposta à auditoria
# independente P1–P7, REVISAO3-CORRETIVA-E2.md). pc1r2_ref.py (pasta h3b-r10-e2-adendo) fica intacto. Mudanças:
#   * scan_pg3: a varredura independente passa a implementar a CONTINUAÇÃO de literais do scan.l (quotecontinue):
#     depois de um literal entre aspas simples ('', E'', N'', B'', X'', U&''), espaço horizontal e comentários de
#     linha, uma quebra de linha, mais espaço e comentários de linha seguidos de quebra, e uma aspa simples continuam
#     o MESMO literal. Comentários nesse separador saem como 'com_cont'. Auditoria P1-01.
#   * PC1-R4d (nova): comentário dentro de continuação de literal -> campo omitido (falha fechada). A E1 e a cadeia da
#     R9 veem as partes como literais separados; o lexer real vê um só.
#   * a verificação estrutural VE-2 (R6v) e a verificação final da PC1-I2 usam scan_pg3.
# A prova de fidelidade NÃO é feita contra este modelo: diferencial-lexer.py compara scan_pg3 com o core_yylex do
# servidor (oraculo-lexer/), e os testes conferem toda saída MASCARADA com o lexer real (oraculo_real.py, VR-1/VR-2).
# Limite: escrito pelo mesmo autor das regras e dos casos; NÃO substitui revisão independente nem código.
import re
import alin_ref3 as L
CAMPOS_SQL = ('definicao', 'qual', 'with_check', 'indexdef', 'column_default')
ML = '-- comentário omitido'
MB = '/* comentário omitido */'
OM = '[omitido: comentário sem delimitação segura]'
FORMA_DOLAR = re.compile(r'\$[A-Za-z0-9_\u0080-\U0010FFFF]*\$')          # VE-1 e PC1-R4b (mesma expressão)
_ID0 = re.compile(r'[A-Za-z_\u0080-\U0010FFFF]')
_IDC = re.compile(r'[A-Za-z0-9_$\u0080-\U0010FFFF]')
_TAG = re.compile(r'\$([A-Za-z_\u0080-\U0010FFFF][A-Za-z0-9_\u0080-\U0010FFFF]*)?\$')

MUT = set()   # mutantes de desenho (só fuzz-estrutura-pc1r3.py): sem_R4b, sem_R4c, sem_R4d, sem_R6v, sem_cont (scan_pg3 sem continuação), sem_R4e (\v como espaço e sem lixo numérico)
VERSAO = 160000      # server_version_num do servidor alvo (ver cabeçalho)
def _hws(): return ' \t\f\v' if VERSAO >= 170000 else ' \t\f'
_DEC = re.compile(r'[0-9](?:_?[0-9])*')
_ESPECIAL = re.compile(r'0[xX](?:_?[0-9A-Fa-f])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+')
_ID0A = re.compile(r'[A-Za-z_\u0080-\U0010FFFF]')
_NUMERIC = re.compile(r'[0-9](?:_?[0-9])*\.(?:[0-9](?:_?[0-9])*)?|\.[0-9](?:_?[0-9])*')
_UESC_OK = re.compile(r'\\(?:[0-9A-Fa-f]{4}|\+[0-9A-Fa-f]{6}|\\)')

def _fim_ident(t, j, fim):
    while j < fim and _IDC.match(t[j]): j += 1
    return j

def _fim_numero(t, i, fim):
    """fim do número no scan.l do PG 16 (maior casamento, empate a favor do válido); lixo -> ErroVarredura (R4e)."""
    validos, lixo = [], []
    m = _ESPECIAL.match(t, i, fim)
    if m: validos.append(m.end())
    nucleos = []
    d = _DEC.match(t, i, fim)
    if d:
        nucleos.append(d.end()); validos.append(d.end())
        if d.end() < fim and t[d.end()] == '.' and not t.startswith('..', d.end()):
            e = _DEC.match(t, d.end() + 1, fim); n = e.end() if e else d.end() + 1
            nucleos.append(n); validos.append(n)
    elif t[i] == '.':
        e = _DEC.match(t, i + 1, fim)
        if e: nucleos.append(e.end()); validos.append(e.end())
    for p in range(i + 1, max(validos) + 1):                                  # junk que começa DENTRO do número: 1_000$1, 0x1F$
        if p < fim and _ID0A.match(t[p]) and (_DEC.fullmatch(t, i, p) or _NUMERIC.fullmatch(t, i, p)):
            lixo.append(_fim_ident(t, p, fim))
    for n in nucleos:
        if n < fim and t[n] in 'Ee':
            k = n + 1 + (n + 1 < fim and t[n + 1] in '+-')
            e = _DEC.match(t, k, fim)
            if e: validos.append(e.end())
            elif k > n + 1: lixo.append(k)                                       # realfail: 1e+
        if n < fim and _ID0A.match(t[n]): lixo.append(_fim_ident(t, n, fim))     # integer/numeric/real_junk
    v = max(validos)
    if 'sem_R4e' not in MUT and lixo and max(lixo) > v: raise ErroVarredura('PC1-R4e: lixo depois de número (PG >= 15 rejeita)')
    return v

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
        if ch in " \t\n\r\f" or (ch == '\v' and VERSAO >= 170000): i += 1; continue
        if ch == '\v' and 'sem_R4e' in MUT: i += 1; continue
        if ch == '\v': raise ErroVarredura('PC1-R4e: \\v fora de literal (depende da versão do PostgreSQL)')
        if ch in '0123456789' or (ch == '.' and i + 1 < fim and t[i + 1] in '0123456789'):
            j = _fim_numero(t, i, fim)
            out.append(('cod', i, j)); ult.append('num'); i = j; continue
        if ch == "'" or ((ch in 'EeNnBbXx') and i + 1 < fim and t[i + 1] == "'") or (ch in 'Uu' and t.startswith('&\'', i + 1)):
            if ch in 'Uu' and scs == 'off' and 'sem_R4e' not in MUT: raise ErroVarredura("PC1-R4e: U&'' com standard_conforming_strings off")
            esc = ch in 'Ee' or (ch in "'Nn" and scs == 'off')
            j = t.index("'", i) + 1
            while True:
                if j >= fim: raise ErroVarredura('literal aberto')
                if esc and t[j] == '\\': j += 2; continue
                if t[j] == "'":
                    if j + 1 < fim and t[j + 1] == "'": j += 2; continue
                    j += 1; break
                j += 1
            while 'sem_cont' not in MUT:                                    # quotecontinue do scan.l
                k, cs, nl = j, [], False
                while k < fim:
                    if t[k] in _hws(): k += 1
                    elif t[k] in '\n\r': nl = True; k += 1
                    elif t.startswith('--', k):
                        m = k + 2
                        while m < fim and t[m] not in '\n\r': m += 1
                        if m >= fim: break                                      # comentário sem quebra depois: não continua
                        cs.append((k, m)); k = m
                    else: break
                if not (nl and k < fim and t[k] == "'"): break
                j = k + 1
                while True:
                    if j >= fim: raise ErroVarredura('literal aberto')
                    if esc and t[j] == '\\': j += 2; continue
                    if t[j] == "'":
                        if j + 1 < fim and t[j + 1] == "'": j += 2; continue
                        j += 1; break
                    j += 1
                for a, b in cs: out.append(('com_cont', a, b))
            if 'sem_R4e' not in MUT:
                if esc and re.search(r'\\[uU]', t[i:j].replace('\\\\', '')):
                    raise ErroVarredura('PC1-R4e: escape Unicode em literal E (validação do servidor)')
                if ch in 'Uu' and re.sub(_UESC_OK, '', t[i:j]).count('\\'):
                    raise ErroVarredura('PC1-R4e: escape Unicode em literal U& (validação do servidor)')
            out.append(('lit', i, j)); ult.append('lit'); i = j; continue
        if ch == '"' or (ch in 'Uu' and t.startswith('&"', i + 1)):
            j = t.index('"', i) + 1
            while True:
                if j >= fim: raise ErroVarredura('identificador aberto')
                if t[j] == '"':
                    if j + 1 < fim and t[j + 1] == '"': j += 2; continue
                    j += 1; break
                j += 1
            if t[i:j] in ('""', 'U&""', 'u&""') and 'sem_R4e' not in MUT: raise ErroVarredura('PC1-R4e: identificador entre aspas vazio')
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
            while j < fim and t[j] in '0123456789': j += 1
            if j > i + 1 and j < fim and _ID0A.match(t[j]) and 'sem_R4e' not in MUT: raise ErroVarredura('PC1-R4e: lixo depois de parâmetro')
            out.append(('cod', i, j)); ult.append('param'); i = j; continue
        if _ID0.match(ch):
            j = i + 1
            while j < fim and _IDC.match(t[j]): j += 1
            if t[i:j].upper() == 'UESCAPE' and 'sem_R4e' not in MUT: raise ErroVarredura('PC1-R4e: UESCAPE (troca o caractere de escape)')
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
    return [(k, t[a:b]) for k, a, b in S if k not in ('com', 'com_cont')]

def verifica_saida(entrada, saida, scs, campo):
    """VE-1 e VE-2 sobre a saída MASCARADA. Devolve lista de falhas (vazia = aprovada)."""
    f = []
    if FORMA_DOLAR.findall(saida) != FORMA_DOLAR.findall(entrada): f.append('VE-1')
    try:
        Si, So = scan_pg(entrada, scs, campo), scan_pg(saida, scs, campo)
        if nao_com(entrada, Si) != nao_com(saida, So): f.append('VE-2a')
        if any(saida[a:b] not in (ML, MB) for k, a, b in So if k == 'com'): f.append('VE-2b')
        if any(k == 'com_cont' for k, a, b in So): f.append('VE-2d')
        if sum(k == 'dabre' for k, a, b in So) != sum(k == 'dfecha' for k, a, b in So): f.append('VE-2c')
    except ErroVarredura:
        f.append('VE-2e')
    return f

def pc1r3(campo, texto, falha_saida=None):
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
        S3 = {m: scan_pg(texto, m, campo) for m in ('on', 'off')}
        ci = {m: sorted((a, b) for k, a, b in S3[m] if k in ('com', 'com_cont')) for m in ('on', 'off')}
      except ErroVarredura as e:
        return 'OMITIDO_PC1', ('R4e' if str(e).startswith('PC1-R4e') else 'R4c'), OM, None          # PC1-R4e / PC1-R4c
    if ci and (ci['on'] != _com_e1(T) or ci['off'] != _com_e1(T)):
        return 'OMITIDO_PC1', 'R4c', OM, None                                                        # PC1-R4c
    if 'sem_R4d' not in MUT and ci is not None and any(k == 'com_cont' for m in S3 for k, a, b in S3[m]):
        return 'OMITIDO_PC1', 'R4d', OM, None                                                        # PC1-R4d (P1)
    n = sum(t[0] == 'com' for t in T)
    if not n: return 'INALTERADO_PC1', 'R7', texto, 0                                                # PC1-R7
    saida = ''.join((ML if t[1].startswith('--') else MB) if t[0] == 'com' else t[1] for t in T)
    if falha_saida: saida = falha_saida(saida)                                                       # só mutantes
    if 'sem_R6v' not in MUT and any(verifica_saida(texto, saida, m, campo) for m in ('on', 'off')):
        return 'OMITIDO_PC1', 'R6v', OM, None                                                        # PC1-R6v
    return 'MASCARADO_PC1', 'R6', saida, n                                                           # PC1-R6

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
        elif t[1].startswith('--') and out[-1:] == '\r' and 'sem_I2cr' not in MUT: out += ' '   # revisão 3 (P2): CR + comentário + LF
            # não pode virar CRLF (uma quebra só), senão a reinserção perde a quebra que precedia o comentário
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

MOTIVO_I2 = None   # diagnóstico (P2): primeiro passo da reinserção que falhou; não muda o resultado
def reinsere(texto, saida_cadeia, campo='definicao'):
    """(estado, saída). texto = original (com comentários); saida_cadeia = saída da cadeia sobre sem_comentarios(texto).
    Cada marcador volta ao intervalo entre as mesmas unidades, depois do mesmo número de quebras de linha e do mesmo
    recuo que o comentário tinha no original (limitado ao espaço disponível)."""
    global MOTIVO_I2
    MOTIVO_I2 = None
    if saida_cadeia.startswith('[omitido: '): MOTIVO_I2 = 'cadeia_omitiu'; return 'OMITIDO_CADEIA', saida_cadeia
    T = L.lex(texto, 'on'); coms = []; u = 0; gap = ''
    for k, x in T:
        if k == 'com':
            q = _quebras(gap); rec = len(gap) - (q[-1] if q else 0)
            coms.append((u, x.startswith('--'), len(q), rec))
        elif k == 'esp': gap += x
        else: u += 1; gap = ''
    a, b = _unidades(sem_comentarios(texto)), _unidades(saida_cadeia)
    if a is None or b is None or len(a[0]) != len(b[0]): MOTIVO_I2 = 'U1_unidades_nao_alinham'; return 'OMITIDO_I2', OM
    for (ka, xa), (kb, xb) in zip(a[0], b[0]):
        if ka == 'lit' and kb in ('mask', 'lit'): continue
        if (ka, xa) != (kb, xb): MOTIVO_I2 = 'U2_unidade_nao_literal_mudou'; return 'OMITIDO_I2', OM
    U, W = b
    W = list(W); ins = [[] for _ in W]
    for c, linha, nq, rec in coms:
        w = W[c]; q = _quebras(w)
        if nq > len(q): MOTIVO_I2 = 'P1_quebras_de_linha_a_menos_na_lacuna'; return 'OMITIDO_I2', OM
        p0 = q[nq - 1] if nq else 0
        j = p0
        while j < len(w) and j - p0 < rec and w[j] in ' \t': j += 1
        if ins[c] and ins[c][-1][0] > j: j = ins[c][-1][0]
        if linha and 'sem_I2ws' not in MUT:                                  # revisão 3 (P2): o marcador de linha vai DEPOIS do espaço
            while j < len(w) and w[j] in ' \t\f': j += 1                  # horizontal que antecede a quebra (senão o espaço entra no
                                                                            # comentário e a verificação final omite o campo)
        if linha and not any(x >= j for x in [y - 1 for y in q]) and c != len(U): MOTIVO_I2 = 'P2_marcador_de_linha_sem_quebra_depois'; return 'OMITIDO_I2', OM
        ins[c].append((j, ML if linha else MB))
    for c in range(len(W)):
        w = W[c]; out = ''; k = 0
        for j, m in ins[c]:
            out += w[k:j] + m; k = j
        W[c] = out + w[k:]
    final = ''.join(W[i] + U[i][1] for i in range(len(U))) + W[len(U)]
    for m in ('on', 'off'):
        try:
            So, Sc = scan_pg(final, m, campo), scan_pg(saida_cadeia, m, campo)
        except ErroVarredura:
            MOTIVO_I2 = 'V1_saida_nao_varre'; return 'OMITIDO_I2', OM
        if nao_com(final, So) != nao_com(saida_cadeia, Sc) or any(final[x:y] not in (ML, MB) for k, x, y in So if k == 'com') \
                or any(k == 'com_cont' for k, x, y in So):
            MOTIVO_I2 = 'V2_tokens_ou_comentarios_diferentes'; return 'OMITIDO_I2', OM
    if FORMA_DOLAR.findall(final) != FORMA_DOLAR.findall(saida_cadeia): MOTIVO_I2 = 'V3_forma_dolar_diferente'; return 'OMITIDO_I2', OM
    return 'MASCARADO_I2', final

pc1r2 = pc1r3   # nome antigo, para ferramentas copiadas

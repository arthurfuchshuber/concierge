# Ferramenta de DESENHO (não é implementação): validador de referência da regra ALIN, REVISÃO 2
# REVISÃO 3 (cópia de alin_ref2.py): R-ALIN-19 integrada em avalia() (função r_alin_19, mutante MR40 a desliga).
# (ADENDO-E2-ALIN-REV2.md). Cópia de alin_ref.py (revisão 1, mantido intacto para reprodução) com três mudanças:
#   R-ALIN-12'' posição formal de comentário (estrutura: assinatura interior/exterior);
#   R-ALIN-17   conjunto de espaços = ESP34 (o mesmo do contrato C2 v5) na forma de marcador;
#   R-ALIN-18   texto_com_marcador = forma de marcador em qualquer lugar do texto, sem distinguir caixa.
# Mutantes novos MR31..MR37 (mutantes-revisao2.tsv).
# Não usa unidades, fendas, esqueleto, marcas nem comentários exportados da E2 9124ecb: tem lexer próprio em Python,
# escrito a partir da especificação léxica APROVADA da E1 (sombra-e1.sql §[1], inalterada), e aplica a regra a partir
# do texto do adendo. Única entrada opcional vinda da E2: o conjunto de literais CONTADOS (§2.4 da E2, aprovado e não
# alterado pelo adendo), passado como ordinais; sem ele usa uma aproximação própria (contados_aprox).
# Limite declarado: escrito pelo mesmo autor da regra e dos casos; NÃO substitui a revisão independente.
import re
LIMITE_OCTETOS = 262144
MARCADORES = ('[omitido]', '[omitido:chave]', '[omitido:hex]', '[omitido:jwt]', '[omitido:literal]', '[omitido:longo]')
MUT = set()  # mutantes da regra, ligados só pelos scripts de mutantes
ESP34 = ''.join(map(chr, [0x9, 0xa, 0xb, 0xc, 0xd, 0x1c, 0x1d, 0x1e, 0x1f, 0x20, 0x85, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0x200b, 0x200c, 0x200d, 0x2060, 0xfeff]))
ESP_E1 = ' \t\n\r\f\v'
def _esp(): return ESP_E1 if 'MR36' in MUT else ESP34
def _forma_re(): return re.compile(r'\[[' + re.escape(_esp()) + r']*omitido')
def texto_com_marcador(texto):
    if 'MR35' in MUT: return '[omitido' in texto
    return _forma_re().search(texto.lower()) is not None
L = r'A-Za-z_\u0080-\U0010FFFF'; LD = r'A-Za-z0-9_\u0080-\U0010FFFF'
TAG = re.compile(r'\$((?:[' + L + '][' + LD + r']*)?)\$')

def _alternativas(texto, scs):
    a = [r'--[^\n\r]*', r'/\*(?:[^*]|\*+[^*/])*\*+/', r"[Ee]'(?:[^'\\]|\\.|'')*'", r"[Uu]&'(?:[^']|'')*'",
         r'[Uu]&"(?:[^"]|"")*"', r"[BbXx]'[^']*'",
         r"[Nn]?'(?:[^']|'')*'" if scs == 'on' else r"[Nn]?'(?:[^'\\]|\\.|'')*'"]
    for t in sorted({m.group(1) for m in TAG.finditer(texto)} - {'function'}):
        e = re.escape(t); a.append(r'\$' + e + r'\$(?:[^$]|\$(?!' + e + r'\$))*\$' + e + r'\$')
    a += [r'\$function\$', r'\$(?:[' + L + '][' + LD + r']*)?\$', r'\$[0-9]+', r'"(?:[^"]|"")*"',
          r'0[xX][0-9A-Fa-f_]+|0[oO][0-7_]+|0[bB][01_]+',
          r'[0-9][0-9_]*(?:[.][0-9_]*)?(?:[eE][+-]?[0-9]+)?|[.][0-9][0-9_]*(?:[eE][+-]?[0-9]+)?',
          r'[' + L + r'](?:[' + LD + r']|\$(?!function\$))*',
          r'::|:=|=>|<>|!=|<=|>=|->>|->|#>>|#>|\|\||@>|<@|\?\||\?&', r'[ \t\n\r\f\v]+', r'(?s:.)']
    g1 = [re.compile(x) for x in a]
    g2 = [re.compile(x) for x in (r'/\*(?:[^*]|\*+[^*/])*\**\Z', r"[Ee]'(?:[^'\\]|\\.|'')*\\?\Z", r"[Uu]&'(?:[^']|'')*\Z",
          r'[Uu]&"(?:[^"]|"")*\Z', r"[BbXx]'[^']*\Z",
          r"[Nn]?'(?:[^']|'')*\Z" if scs == 'on' else r"[Nn]?'(?:[^'\\]|\\.|'')*\\?\Z", r'"(?:[^"]|"")*\Z')]
    return g1, g2

def _tipo(tok, aberto):
    if aberto: return 'erro'
    if re.fullmatch(r'[ \t\n\r\f\v]+', tok): return 'esp'
    if tok.startswith('--') or tok.startswith('/*'): return 'com'
    if tok == '$function$': return 'delim'
    if re.fullmatch(r'\$[0-9]+', tok): return 'param'
    if tok == '$': return 'erro'
    if tok.startswith('$'):
        m = re.match(r'\$([^$]*)\$', tok)
        if m and len(tok) >= 2 * len(m.group(1)) + 4 and tok.endswith('$' + m.group(1) + '$'): return 'lit'
        return 'erro'
    if tok in ("'", '"'): return 'erro'
    if re.match(r"(?:[EeNnBbXx]|[Uu]&)?'", tok): return 'lit'
    if re.match(r'(?:[Uu]&)?"', tok): return 'qid'
    if re.match(r'[0-9.]', tok) and re.search(r'[0-9]', tok): return 'num'
    if re.match('[' + L + ']', tok): return 'ident'
    return 'op'

def lex(texto, scs='on'):
    """tokens (tipo, texto) pela especificação léxica da E1: em cada posição, o MAIOR casamento entre as alternativas
    (alternância POSIX); grupo 2 = literal/identificador/comentário sem fechamento até o fim do texto (tipo 'erro')."""
    g1, g2 = _alternativas(texto, scs); T = []; i = 0
    while i < len(texto):
        best = None
        for aberto, grupo in ((False, g1), (True, g2)):
            for r in grupo:
                m = r.match(texto, i)
                if m and m.end() > i and (best is None or m.end() > best[0]): best = (m.end(), aberto)
        fim, aberto = best; tok = texto[i:fim]
        T.append((_tipo(tok, aberto), tok)); i = fim
    return T

def corpo_literal(tok):
    """prefixo e corpo de um token literal (o que fica entre os delimitadores)."""
    if tok.startswith('$'):
        d = re.match(r'\$[^$]*\$', tok).group(0); return '$', tok[len(d):-len(d)]
    m = re.match(r"(?i)(u&|e|n|b|x)?'", tok); p = (m.group(1) or '').lower()
    return p, tok[len(m.group(0)):-1]


def _decod(tok):
    """só para o mutante MR25 (comparação decodificada): corpo com '' e \\xNN resolvidos."""
    p, c = corpo_literal(tok) if tok[:1] in "'$EeNnBbXxUu" else ('', tok)
    c = c.replace("''", "'")
    return re.sub(r'\\x([0-9A-Fa-f]{2})', lambda m: chr(int(m.group(1), 16)), c) if p == 'e' else c

def unidades(T, rev=True, lado='c'):
    """itens (classe, texto, posição[, válido]) com classe esq | lit | marca | com. rev=True: R-ALIN-13/14 (forma de
    marcador e delimitação do marcador solto revisadas); rev=False: detecção consolidada de 5548cdb/9124ecb."""
    out = []; k = 0; n = len(T)
    def sig(j):
        while j < n and (T[j][0] == 'esp' or ('MR37' in MUT and T[j][0] == 'com')): j += 1
        return j
    while k < n:
        t = T[k]
        if t[0] == 'esp': k += 1; continue
        if t[0] == 'op' and t[1] == '[' and lado == 'c':
            j = sig(k + 1)
            if rev:
                idt = T[j][1].lstrip(_esp()) if j < n else ''
                forma = j < n and T[j][0] == 'ident' and (idt.startswith('omitido') if 'MR08' in MUT else idt.lower().startswith('omitido'))
            else:
                forma = j < n and T[j][1] == 'omitido'
            if forma:
                m = k + 1; fechado = False
                while m < n:
                    if T[m][1] == ']': fechado = True; break
                    if rev and (T[m][0] in ('lit', 'erro') or (T[m][0] == 'com' and 'MR37' not in MUT) or T[m][1] in (';', '[')
                                or (T[m][0] == 'esp' and ('\n' in T[m][1] or '\r' in T[m][1]))):
                        break
                    m += 1
                if rev and 'MR12' in MUT and not fechado:
                    out.append(('esq', t[1], k)); k += 1; continue
                fim = m + 1 if fechado else m
                txt = ''.join(x[1] for x in T[k:fim])
                if rev:
                    ante = T[k - 1] if k > 0 else None; pos = T[fim] if fim < n else None
                    ok_ante = ante is None or 'MR14' in MUT or not (ante[0] in ('ident', 'qid', 'num', 'lit', 'param', 'delim') or ante[1] in (')', ']'))
                    ok_pos = pos is None or 'MR13' in MUT or not (pos[0] in ('ident', 'qid', 'num', 'lit', 'param', 'erro', 'delim') or pos[1] in ('[', '.'))
                    valido = fechado and (txt in MARCADORES or ('MR19' in MUT and txt.startswith('[omitido'))) and ok_ante and ok_pos
                else:
                    valido = txt in MARCADORES
                out.append(('marca', txt, k, valido)); k = fim; continue
        if t[0] == 'lit' and lado == 'o':  # no texto original todo literal é literal (só a candidata tem marcador)
            out.append(('lit', t[1], k)); k += 1; continue
        if t[0] == 'lit':
            p, c = corpo_literal(t[1])
            if rev:
                cc = c if 'MR11' in MUT else c.lstrip(_esp())
                fr = _forma_re()
                forma = bool(fr.match(cc) if 'MR08' in MUT else fr.match(cc.lower()))
                if 'MR10' in MUT and p == '$': forma = False
                okp = p == '' or ('MR09' in MUT and p in ('e', 'u&', 'n'))
                valido = okp and (c in MARCADORES or ('MR19' in MUT and c.startswith('[omitido')))
            else:
                forma = re.match(r"[EeNn]?'\[omitido", t[1]) is not None
                valido = t[1].startswith("'") and t[1][1:-1] in MARCADORES
            out.append(('marca', t[1], k, valido) if forma else ('lit', t[1], k)); k += 1; continue
        out.append(('com' if t[0] == 'com' else 'esq', t[1], k)); k += 1
    return out

def estrutura(U):
    """'||' entre duas unidades (lit/marca) liga a corrida; fenda = corrida maximal de unidades ligadas; esqueleto =
    demais itens sem comentário. R-ALIN-12'': cada comentário recebe uma ASSINATURA de posição:
      ('int', f, i, lado): o item significativo anterior e o seguinte são da MESMA fenda f (unidade ou elo ||);
                           i = unidades da fenda antes do comentário; lado = 'antes' se o próximo item é um elo ||,
                           'depois' se é uma unidade;
      ('ext', k, fase):    senão; k = tokens do esqueleto antes; fase 1 se a fenda da lacuna k já começou antes do
                           comentário, 0 se não começou ou a lacuna não tem fenda.
    Comparação: lista ORDENADA (assinatura, texto exato) do original = da candidata."""
    S = [u for u in U if u[0] != 'com']; uni = lambda u: u[0] in ('lit', 'marca')
    liga = set()
    for j in range(1, len(S) - 1):
        if S[j][0] == 'esq' and S[j][1] == '||' and uni(S[j - 1]) and uni(S[j + 1]): liga.add(S[j][2])
    esq = []; F = {}; ini = {}; memb = {}; nesq = {}; atual = None; com_v1 = []; nf = 0
    for x, u in enumerate(U):
        nesq[x] = len(esq)
        if u[0] == 'com':
            com_v1.append(((len(esq), nf if atual is not None else 0), u[1])); continue
        if uni(u):
            if atual is None: atual = len(esq); F[atual] = []; ini[atual] = x; nf = 0
            F[atual].append(u); memb[x] = (atual, 'u'); nf += 1
        elif u[2] in liga:
            memb[x] = (atual, 'l')
        else:
            atual = None; esq.append(u[1])
    if 'MR32' in MUT: return esq, F, com_v1
    sig = [x for x, u in enumerate(U) if u[0] != 'com']
    com = []
    for x, u in enumerate(U):
        if u[0] != 'com': continue
        a = max((y for y in sig if y < x), default=None); b = min((y for y in sig if y > x), default=None)
        if a in memb and b in memb and memb[a][0] == memb[b][0]:
            f = memb[a][0]; i = sum(1 for y in memb if memb[y] == (f, 'u') and y < x)
            lado = 'antes' if memb[b][1] == 'l' else 'depois'
            s_ = ('int', f, i) if 'MR31' in MUT else ('int', f, i, lado)
        else:
            k = nesq[x]; s_ = ('ext', k, 1 if k in F and ini[k] < x else 0)
        com.append((s_, u[1]))
    if 'MR34' in MUT: com = [c for c in com if not re.fullmatch(r'--[ \t]*|/\*\s*\*/', c[1])]
    if 'MR33' in MUT: com = sorted(com, key=repr)
    return esq, F, com

def contados_aprox(T):
    """aproximação própria da contagem (só quando não há a contagem da E2): literal vizinho de '||' ou argumento direto
    de concat/concat_ws. Devolve ordinais entre os literais do texto."""
    S = [t for t in T if t[0] not in ('esp', 'com')]; K = set(); pilha = []; ordl = -1
    for j, t in enumerate(S):
        if t[1] == '(':
            f = S[j - 1][1].lower().strip('"') if j > 0 and S[j - 1][0] in ('ident', 'qid') else ''
            pilha.append(f in ('concat', 'concat_ws'))
        elif t[1] == ')' and pilha: pilha.pop()
        if t[0] != 'lit': continue
        ordl += 1
        p = S[j - 1][1] if j > 0 else ''; q = S[j + 1][1] if j + 1 < len(S) else ''
        if p == '||' or q == '||' or (pilha and pilha[-1] and p in ('(', ',') and q in (',', ')')): K.add(ordl)
    return K

ML19, MB19 = '-- comentário omitido', '/* comentário omitido */'
def r_alin_19(a, b):
    """R-ALIN-19 (revisão 3: dentro do fluxo do avaliador, não em rotina auxiliar). a, b = listas ordenadas
    (assinatura de posição, texto) dos comentários do original e da candidata. Verdadeiro só se as duas listas têm o
    mesmo tamanho e as mesmas assinaturas e cada comentário que difere foi trocado pelo marcador EXATO do mesmo tipo
    (linha -> '-- comentário omitido', bloco -> '/* comentário omitido */'). Nesse caso a avaliação SEGUE para os
    literais e, se tudo estiver coberto, termina em comentario_nao_verificavel (regra final), nunca R9_COBRE."""
    if len(a) != len(b): return False
    for (sa, ta), (sb, tb) in zip(a, b):
        if sa != sb: return False
        if ta != tb and tb != (ML19 if ta.startswith('--') else MB19): return False
    return True

def avalia(texto, cand, scs='on', rev=True, K=None):
    """(classe, motivo, n_lit, n_cob). K = ordinais dos literais contados do texto (contagem da E2); None = aproximação.
    rev=False reproduz a regra consolidada de 5548cdb (para conferência cruzada com modelo_alin.py)."""
    To = lex(texto, scs)
    if K is None: K = contados_aprox(To)
    if not K: return ('SEM_ANOTACAO', None, None, None)
    if cand is None: return ('INDETERMINADO', 'candidata_nula', None, None)
    lim = LIMITE_OCTETOS - (1 if 'MR01' in MUT else 0) + (1 if 'MR02' in MUT else 0)
    tam = len(cand) if 'MR03' in MUT else len(cand.encode('utf-8'))
    Tc = lex(cand, scs) if tam <= lim else None
    erro = Tc is None or (rev and 'MR15' not in MUT and any(t[0] == 'erro' for t in Tc))
    tm = texto_com_marcador(texto)
    if 'MR18' in MUT and tm: return ('INDETERMINADO', 'texto_com_marcador', None, None)
    if erro and (rev or Tc is None): return ('INDETERMINADO', 'candidata_nao_lexavel', None, None)
    if tm and 'MR28' not in MUT: return ('INDETERMINADO', 'texto_com_marcador', None, None)
    Uo, Uc = unidades(To, rev, 'o'), unidades(Tc, rev, 'c')
    ordo = {}; c = 0
    for u in Uo:
        if u[0] in ('lit', 'marca'): ordo[u[2]] = c; c += 1
    eo, Fo, co = estrutura(Uo); ec, Fc, cc = estrutura(Uc)
    inval = any(u[0] == 'marca' and not u[3] for u in Uc)
    if 'MR28' in MUT and eo != ec: return ('INDETERMINADO', 'esqueleto_diferente', None, None)
    if 'MR28' in MUT and tm: return ('INDETERMINADO', 'texto_com_marcador', None, None)
    if 'MR29' in MUT and inval: return ('INDETERMINADO', 'marcador_invalido', None, None)
    passos = ['esq', 'com'] if 'MR16' not in MUT else ['com', 'esq']
    for p in passos:
        if p == 'esq' and eo != ec: return ('INDETERMINADO', 'esqueleto_diferente', None, None)
        if p == 'com' and rev and 'MR04' not in MUT:
            if 'MR17' in MUT and inval: return ('INDETERMINADO', 'marcador_invalido', None, None)
            a, b = (co, cc) if 'MR06' not in MUT else ([x[1] for x in co], [x[1] for x in cc])
            if 'MR05' not in MUT and a != b and not ('MR40' not in MUT and r_alin_19(a, b)):
                return ('INDETERMINADO', 'comentario_divergente', None, None)
    if inval and 'MR30' not in MUT: return ('INDETERMINADO', 'marcador_invalido', None, None)
    n_lit = n_cob = 0; motivo = None
    for f in sorted(set(Fo) | set(Fc)):
        uo, uc = Fo.get(f, []), Fc.get(f, [])
        cont = [u for u in uo if ordo[u[2]] in K]
        if not uo:
            motivo = motivo or 'fenda_incompativel'; continue
        if len(uc) == 1 and uc[0][0] == 'marca':
            n_lit += len(cont); n_cob += len(cont); continue
        if 'MR20' in MUT and len(uc) < len(uo) and any(x[0] == 'marca' for x in uc):
            n_lit += len(cont); n_cob += len(cont); continue
        if 'MR22' in MUT and len(uc) > len(uo) and all(x[0] == 'marca' for x in uc[len(uo):]):
            uc = uc[:len(uo)]
        if len(uc) != len(uo):
            motivo = (motivo if 'MR23' not in MUT else None) or 'fenda_incompativel'; n_lit += len(cont); continue
        for o, x in zip(uo, uc):
            ct = ordo[o[2]] in K
            if x[0] == 'marca': n_lit += ct; n_cob += ct
            elif x[1] == o[1] or 'MR21' in MUT or ('MR24' in MUT and x[1].lower() == o[1].lower()) \
                    or ('MR25' in MUT and _decod(x[1]) == _decod(o[1])) or ('MR26' in MUT and not ct) \
                    or ('MR27' in MUT and '[omitido' in x[1]): n_lit += ct
            else: motivo = (motivo if 'MR23' not in MUT else None) or 'literal_divergente'; n_lit += ct
    if 'MR30' in MUT and inval and not motivo: return ('INDETERMINADO', 'marcador_invalido', None, None)
    if motivo: return ('INDETERMINADO', motivo, n_lit, n_cob)
    if n_cob == n_lit and rev and (co or cc) and 'MR07' not in MUT and 'MR04' not in MUT:
        return ('INDETERMINADO', 'comentario_nao_verificavel', n_lit, n_cob)
    return ('R9_COBRE' if n_cob == n_lit else 'R9_NAO_COBRE', None, n_lit, n_cob)

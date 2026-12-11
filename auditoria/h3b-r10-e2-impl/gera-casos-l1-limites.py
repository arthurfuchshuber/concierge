# L1.0 AJUSTE 2 (parecer do avaliador sobre f87abbd): casos de FRONTEIRA do limite do lexer E1, congelados antes do
# código. casos-l1.tsv (f87abbd) fica intacto; este arquivo gera casos-l1-limites.tsv.
# Limites do lexer E1 (sombra-e1.sql, sb_lim): 262.144 OCTETOS (octet_length) e 50.000 tokens do sb_tok (contagem
# inclui espaço e comentário). Decisão D-L1-8: acima de qualquer um dos dois = OMITIDO_PC1, regra R3.
# Esperado:
#   * dentro do limite: estado, regra, comentarios_mascarados e saída da ETAPA PC-1r pelo modelo versionado
#     (pc1r_l1_ref.py), nos dois servidores (a saída final pela cadeia da R9 não é congelada aqui: ver etapa());
#   * acima do limite: escrito à mão (OMITIDO_PC1/R3, saída = marcador de omissão), porque o modelo não tem limite.
# Cada texto é GERADO de forma determinística (coluna gerador); o TSV guarda octetos, caracteres, sha256 do texto,
# e a contagem de tokens e a decisão G7 medidas AGORA pelo lexer E1 congelado (sombra-e1.sql) em cada servidor.
# Saídas finais grandes ficam como sha256 + tamanho (não como texto).
# Uso: PSQL=... (16.16 local e 17.6 em /tmp:5437) python3 -I -B gera-casos-l1-limites.py casos-l1-limites.tsv
import os, sys, hashlib
AQUI = os.path.dirname(os.path.abspath(__file__)); R3 = os.path.join(AQUI, '..', 'h3b-r10-e2-revisao3')
E1 = os.path.join(AQUI, '..', 'h3b-r10-e1')
sys.path.insert(0, AQUI); import pc1r_l1_ref as P
sys.path.insert(2, E1); import sombra_comum as S
LIM_OCT, LIM_TOK = 262144, 50000
PRE, SUF = "(a = '", "') -- c"

def por_octetos(n, multibyte):
    """qual com um literal longo e comentário de linha no fim, com exatamente n octetos UTF-8."""
    resto = n - len((PRE + SUF).encode())
    if multibyte:
        k = resto // 2; fill = 'é' * k + 'x' * (resto - 2 * k)               # 'é' = 2 octetos
    else:
        fill = 'x' * resto
    t = PRE + fill + SUF
    assert len(t.encode('utf-8')) == n
    return t

def por_tokens(k, colado):
    """qual '(a = 1 or b or b ... ) -- c' (colado: ')-- c', um token de espaço a menos)."""
    return '(a = 1' + ' or b' * k + (')-- c' if colado else ') -- c')

C = [  # id, gerador, texto, acima_do_limite, justificativa
 ('LG-02', 'por_octetos(262143, ascii)', por_octetos(LIM_OCT - 1, False), False, '262.143 octetos ASCII: processamento normal'),
 ('LG-03', 'por_octetos(262144, ascii)', por_octetos(LIM_OCT, False), False, '262.144 octetos ASCII (limite exato, <=): processamento normal'),
 ('LG-04', 'por_octetos(262145, ascii)', por_octetos(LIM_OCT + 1, False), True, '262.145 octetos ASCII: OMITIDO_PC1/R3 (D-L1-8)'),
 ('LG-05', 'por_octetos(262144, multibyte)', por_octetos(LIM_OCT, True), False, "262.144 octetos com 'é' (2 octetos): ~131 mil caracteres, processamento normal"),
 ('LG-06', 'por_octetos(262145, multibyte)', por_octetos(LIM_OCT + 1, True), True, "262.145 octetos com 'é': MENOS de 262.144 caracteres e mesmo assim OMITIDO_PC1/R3 (limite em octetos, não em caracteres)"),
 ('LG-07', 'por_tokens(12498, colado)', por_tokens(12498, True), False, '50.000 tokens E1 (limite exato, <=): processamento normal'),
 ('LG-08', 'por_tokens(12498, espaco)', por_tokens(12498, False), True, '50.001 tokens E1: OMITIDO_PC1/R3 (D-L1-8)'),
]

def mede_e1(porta):
    for k in ('PGHOST', 'PGPORT'): os.environ.pop(k, None)
    if porta: os.environ.update(PGHOST='/tmp', PGPORT=porta)
    sombra = open(os.path.join(E1, 'sombra-e1.sql'), encoding='utf-8').read()
    out = {}
    for scs in ('on', 'off'):
        sql = S.consulta([(c[0], c[2], None, 'sql') for c in C], sombra)
        for r in S.linhas(S.roda(sql, scs)[0]):
            out[(r['id'], scs)] = (r['tokens_on'], r['tokens_off'], 'G7' in (r['portoes'] or ''))
    return out

def etapa(versao):
    """estado/regra/saída/cm da ETAPA PC-1r (modelo versionado). A saída final pela cadeia da R9 NÃO é congelada
    aqui: a R9 atual leva minutos por execução em textos de ~262 mil octetos (lookbehind ancorado no início), e o
    alvo destes casos é a fronteira do lexer. A saída final destes casos é conferida no C4 pelas propriedades
    declaradas em CONGELAMENTO-L1-AJUSTES.md §2 (estado, marcador no lugar do comentário, ausência de '-- c')."""
    P.VERSAO = versao
    out = {}
    for c in C:
        if c[3]: out[c[0]] = ('OMITIDO_PC1', 'R3', P.OM, None); continue
        e, g, s, cm = P.pc1r3('qual', c[2])
        out[c[0]] = (e, g, s, cm)
    return out

h = lambda s: hashlib.sha256(s.encode('utf-8')).hexdigest()
fin = lambda s: s if len(s) < 200 else f'sha256:{h(s)}:{len(s.encode())}'
M = {'16': mede_e1(None), '17': mede_e1('5437')}
R = {v: etapa(v) for v in (160000, 170000)}
for k in ('PGHOST', 'PGPORT'): os.environ.pop(k, None)
L = ['id\tcampo\tgerador\toctetos\tcaracteres\tsha256_texto\ttokens_e1_16\tg7_16\ttokens_e1_17\tg7_17\testado_16\tregra_16\testado_17\tregra_17\tcm_16\tcm_17\tsaida_etapa_16\tsaida_etapa_17\tesperado_a_mao\tjustificativa']
for c in C:
    k = c[0]
    for sv in ('16', '17'):
        assert M[sv][(k, 'on')] == M[sv][(k, 'off')], (k, sv)
        assert M[sv][(k, 'on')][2] == c[3], ('G7 diverge do esperado', k, sv, M[sv][(k, 'on')])
    a, b = R[160000][k], R[170000][k]
    L.append('\t'.join([k, 'qual', c[1], str(len(c[2].encode())), str(len(c[2])), h(c[2]),
                        M['16'][(k, 'on')][0] or '-', str(M['16'][(k, 'on')][2]).lower(), M['17'][(k, 'on')][0] or '-', str(M['17'][(k, 'on')][2]).lower(),
                        a[0], a[1], b[0], b[1], str(a[3]), str(b[3]), fin(a[2]), fin(b[2]),
                        'sim' if c[3] else 'nao', c[4]]))
open(sys.argv[1], 'w', encoding='utf-8').write('\n'.join(L) + '\n')
for l in L: print('\t'.join(l.split('\t')[:16]))

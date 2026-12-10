# Modelo de referência (Python; ferramenta de DESENHO, não implementação) da regra proposta D-E2-ALIN-01 / R-ALIN-1..10
# do ADENDO-E2-ALIN.md, aplicado às unidades exportadas da E2 9124ecb (exporta_alin.py).
import re
MARCADORES = ('[omitido]', '[omitido:chave]', '[omitido:hex]', '[omitido:jwt]', '[omitido:literal]', '[omitido:longo]')
def marcador_valido(r, cl, tok, n):
    """R-ALIN-2: unidade marcadora só se for exatamente um marcador da lista fechada, entre aspas simples comuns
    ('[omitido]') ou solto e contíguo ([omitido]); qualquer outra forma não é marcador."""
    if cl != 'marca': return False
    if tok.startswith("'"): return tok[1:-1] in MARCADORES and tok.endswith("'") and "''" not in tok[1:-1]
    return r['marcas'].get(str(n)) in MARCADORES
def fendas(r, lado):
    F = {}
    for f in r['fendas']:
        if f['lado'] == lado:
            F[f['fenda']] = list(zip(f['cls'] or [], f['toks'] or [], f['ns'] or []))
    return F
def mascara_interna(tc, to):
    """Variante C: o literal da candidata é o literal original com trechos trocados por marcadores da lista fechada
    (cada marcador substitui 1 ou mais caracteres); comparação do token bruto, ancorada nas duas pontas."""
    pedacos = re.split('(' + '|'.join(re.escape(m) for m in MARCADORES) + ')', tc)
    if len(pedacos) == 1: return False
    rx = ''.join('.+' if i % 2 else re.escape(x) for i, x in enumerate(pedacos))
    return re.fullmatch(rx, to, re.S) is not None
def novo(r, variante='A'):
    """(classe, motivo, n_lit, n_cob). Q-ALIN-2, literal FORA de cadeia contada que difere do original:
    A = INDETERMINADO sempre; B = não conferido; C (recomendada) = aceito só se for máscara interna (mascara_interna),
    senão INDETERMINADO. Nos literais contados as três variantes são iguais (1:1 estrito)."""
    if variante is True: variante = 'A'
    if variante is False: variante = 'B'
    todas_fendas = variante != 'B'
    if r['candidata'] is None: return ('INDETERMINADO', 'candidata_nula', None, None)
    if not r.get('c_lexavel', True): return ('INDETERMINADO', 'candidata_nao_lexavel', None, None)
    if '[omitido' in r['texto']: return ('INDETERMINADO', 'texto_com_marcador', None, None)
    Fo, Fc = fendas(r, 'o'), fendas(r, 'c'); K = set(r['contados'])
    # R-ALIN-8 (precedência): esqueleto antes da validade do marcador. Unidade com forma de marcador (literal que
    # começa por [omitido, ou sequência solta [ omitido … ]) fora da lista fechada: marcador_invalido
    if not r['esq_igual']: return ('INDETERMINADO', 'esqueleto_diferente', None, None)
    for f, us in Fc.items():
        for cl, tok, n in us:
            if cl == 'marca' and not marcador_valido(r, cl, tok, n):
                return ('INDETERMINADO', 'marcador_invalido', None, None)
    n_lit = n_cob = 0; motivo = None
    for f in sorted(set(Fo) | set(Fc)):
        uo, uc = Fo.get(f, []), Fc.get(f, [])
        cont = [u for u in uo if u[2] in K]
        if not uo and not uc: continue
        if not todas_fendas and not cont: continue
        if not uo:
            motivo = motivo or 'fenda_incompativel'; continue
        if len(uc) == 1 and uc[0][0] == 'marca':
            n_lit += len(cont); n_cob += len(cont); continue
        if len(uc) != len(uo):
            motivo = motivo or 'fenda_incompativel'; n_lit += len(cont); continue
        for (clo, to, no), (clc, tc, nc) in zip(uo, uc):
            c = no in K
            if clc == 'marca': n_lit += c; n_cob += c
            elif tc == to: n_lit += c
            elif not c and variante == 'C' and clo == 'lit' and mascara_interna(tc, to): pass
            else: motivo = motivo or 'literal_divergente'; n_lit += c
    if motivo: return ('INDETERMINADO', motivo, n_lit, n_cob)
    return ('R9_COBRE' if n_cob == n_lit else 'R9_NAO_COBRE', None, n_lit, n_cob)

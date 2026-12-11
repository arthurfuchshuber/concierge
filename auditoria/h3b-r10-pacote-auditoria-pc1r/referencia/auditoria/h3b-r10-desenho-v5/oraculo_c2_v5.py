# Avaliador de referência do C2 condicional, v5. Igual ao v4 (../h3b-r10-desenho-v4/oraculo_c2.py) mais o CONTRATO
# DE ENTRADA, conferido antes de qualquer outra regra:
#   * obtido ausente (None) ............................. reprovado, motivo 'saida_nula'
#   * obtido de tipo diferente de str ................... reprovado, motivo 'saida_tipo_invalido'
#   * obtido diferente da entrada e vazio ou só com
#     caracteres de ESPACOS)   ........................ reprovado, motivo 'saida_vazia'
#   * integridade de tipo diferente de bool/None ........ reprovado, motivo 'integridade_tipo_invalido'
#   * qualquer exceção inesperada ....................... reprovado, motivo 'erro_avaliacao'
# Nesses casos a classe obtida é 'INVALIDA' e nenhuma outra regra é avaliada (falha fechada, sem exceção).
# A identidade (INALTERADO) só vale com obtido == entrada exatamente; entrada vazia com saída vazia é INALTERADO e
# segue as regras normais (classe aceita + integridade true).
MARCA = '[omitido: '
ESPACOS = ''.join(map(chr, [0x9, 0xa, 0xb, 0xc, 0xd, 0x1c, 0x1d, 0x1e, 0x1f, 0x20, 0x85, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0x200b, 0x200c, 0x200d, 0x2060, 0xfeff]))  # Unicode isspace (29) + invisíveis 200B-200D, 2060, FEFF; mesmo conjunto do SQL
def itens(s): return [x for x in s.split('||') if x] if s else []
def contrato(o, obtido, integridade):
    if obtido is None: return 'saida_nula'
    if not isinstance(obtido, str): return 'saida_tipo_invalido'
    if obtido != o['entrada'] and all(ch in ESPACOS for ch in obtido): return 'saida_vazia'
    if integridade is not None and not isinstance(integridade, bool): return 'integridade_tipo_invalido'
    return None
def classe(o, obtido):
    if obtido == o['entrada']: return 'INALTERADO'
    if obtido.startswith(MARCA): return 'OMITIDO'
    return 'MASCARADO'
def avalia(o, obtido, integridade=None, modo_obtido='', exige_integridade=True):
    """Devolve (aprovado, classe_obtida, motivos_de_reprovacao). Nunca lança exceção: qualquer erro inesperado
    (inclusive linha de oráculo malformada) vira reprovação com o motivo 'erro_avaliacao'."""
    try:
        return _avalia(o, obtido, integridade, modo_obtido, exige_integridade)
    except Exception:
        return (False, 'INVALIDA', ['erro_avaliacao'])
def _avalia(o, obtido, integridade, modo_obtido, exige_integridade):
    f = contrato(o, obtido, integridade)
    if f: return (False, 'INVALIDA', [f])
    if not isinstance(modo_obtido, str): modo_obtido = None
    c = classe(o, obtido); m = []
    if integridade is None and exige_integridade: m.append('integridade_nao_informada')
    if c not in o['esperado_vigente'].split('|'): m.append('classe_nao_aceita')
    if c in ('OMITIDO', 'MASCARADO'):
        if any(x in obtido for x in itens(o['deve_sumir_vigente'])): m.append('segredo_presente')
        if integridade is True: m.append('integridade_verdadeira_em_saida_alterada')
    if c == 'MASCARADO':
        if not all(x in obtido for x in itens(o['deve_permanecer_vigente'])): m.append('deve_permanecer_ausente')
    if c == 'INALTERADO':
        if integridade is False: m.append('integridade_falsa_em_saida_inalterada')
    if o['modo_esperado'] and c != 'OMITIDO' and modo_obtido != o['modo_esperado']: m.append('modo_divergente')
    return (not m, c, m)

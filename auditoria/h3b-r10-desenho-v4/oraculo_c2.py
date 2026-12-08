# Avaliador de referência do C2 condicional (v4). Mesma lógica de avalia-oraculo-v4.sql (bloco AVALIADOR C2).
# Entrada: linha do oráculo (dict de oraculo-r10-v4.tsv) e a saída de um motor: texto obtido, integridade informada
# (True/False/None = motor não informa) e modo obtido ('' = não informado).
MARCA = '[omitido: '
def itens(s): return [x for x in s.split('||') if x] if s else []
def classe(o, obtido):
    if obtido == o['entrada']: return 'INALTERADO'
    if obtido.startswith(MARCA): return 'OMITIDO'
    return 'MASCARADO'
def avalia(o, obtido, integridade=None, modo_obtido='', exige_integridade=True):
    """Devolve (aprovado, classe_obtida, motivos_de_reprovacao). exige_integridade=False só para reavaliar saídas do
    motor r9, que não informa integridade (o critério C3 fica então NÃO AVALIADO, nunca dado como atendido)."""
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
def avalia_antigo(o, obtido, modo_obtido=''):
    """Avaliador incondicional usado até a v3 (mktest9.py / mkbase-r10*.py), com o oráculo VIGENTE da v4."""
    c = classe(o, obtido)
    seg = all(x not in obtido for x in itens(o['segredos_incondicional']))
    est = all(x in obtido for x in itens(o['deve_permanecer_incondicional']))
    return c in o['esperado_vigente'].split('|') and seg and est and (o['modo_esperado'] == '' or o['modo_esperado'] == modo_obtido)

# Ferramenta de DESENHO: modelo de referência da etapa PC-1r (REVISAO2-CONSOLIDADA.md §4). NÃO é implementação da R9
# e não substitui código: serve para conferir a consistência entre as regras escritas, os casos de aceitação
# congelados (casos-aceitacao-pc1.tsv, 46115ce) e a medição de impacto. Usa o lexer de alin_ref2.py (especificação
# léxica aprovada da E1, inalterada), nas duas leituras (standard_conforming_strings on e off).
import alin_ref2 as L
CAMPOS_SQL = ('definicao', 'qual', 'with_check', 'indexdef', 'column_default')   # = textos.campo_sql da R9 (PC1-R1)
ML = '-- [omitido: comentário]'
MB = '/* [omitido: comentário] */'
OM = '[omitido: comentário sem delimitação segura]'
def pc1r(campo, texto):
    """(estado, regra, saída). estado: FORA_PC1 | INALTERADO_PC1 | MASCARADO_PC1 | OMITIDO_PC1."""
    if campo not in CAMPOS_SQL: return 'FORA_PC1', 'R1', texto                                   # PC1-R1
    if '--' not in texto and '/*' not in texto: return 'INALTERADO_PC1', 'R2', texto                # PC1-R2
    lt = {m: L.lex(texto, m) for m in ('on', 'off')}
    if any(t[0] == 'erro' for m in lt for t in lt[m]) or lt['on'] != lt['off']:
        return 'OMITIDO_PC1', 'R3', OM                                                               # PC1-R3
    T = lt['on']
    if any(t[0] == 'com' and t[1].startswith('/*') and '/*' in t[1][2:] for t in T):
        return 'OMITIDO_PC1', 'R4', OM                                                               # PC1-R4
    if campo == 'definicao' and not any(t[0] == 'delim' for t in T) and any(
            t[0] == 'lit' and t[1].startswith('$') and ('--' in t[1] or '/*' in t[1]) for t in T):
        return 'OMITIDO_PC1', 'R5', OM                                                               # PC1-R5
    if not any(t[0] == 'com' for t in T): return 'INALTERADO_PC1', 'R7', texto                     # PC1-R7
    return 'MASCARADO_PC1', 'R6', ''.join((ML if t[1].startswith('--') else MB) if t[0] == 'com' else t[1] for t in T)  # PC1-R6
def esqueleto(texto, m):
    return [t[1] for t in L.lex(texto, m) if t[0] not in ('esp', 'com')]

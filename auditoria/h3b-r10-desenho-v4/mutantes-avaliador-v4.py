# Mutação do avaliador C2 v4: cada mutante troca UMA linha de oraculo_c2.py; tem de ser morto (algum veredito
# sintético muda). Uso: python3 mutantes-avaliador-v4.py   (depois de verifica-oraculo-v4.py)
import csv, types
src = open('oraculo_c2.py').read()
M = [
 ('M1 deve_permanecer incondicional (defeito da v3)', "    if c == 'MASCARADO':\n        if not all", "    if True:\n        if not all"),
 ('M2 sem conferência de deve_permanecer', "m.append('deve_permanecer_ausente')", "None"),
 ('M3 segredo só conferido na máscara', "if c in ('OMITIDO', 'MASCARADO'):\n        if any", "if c == 'MASCARADO':\n        if any"),
 ('M4 sem conferência de segredo', "m.append('segredo_presente')", "None"),
 ('M5 aceita integridade verdadeira em saída alterada', "m.append('integridade_verdadeira_em_saida_alterada')", "None"),
 ('M6 aceita integridade falsa em saída inalterada', "m.append('integridade_falsa_em_saida_inalterada')", "None"),
 ('M7 aceita integridade não informada', "m.append('integridade_nao_informada')", "None"),
 ('M8 aceita qualquer classe', "m.append('classe_nao_aceita')", "None"),
 ('M9 sem conferência de modo', "m.append('modo_divergente')", "None"),
 ('M10 marcador de omissão sem o prefixo completo', "obtido.startswith(MARCA)", "obtido.startswith('[omitido')"),
 ('M11 omissão sem conferir segredo e máscara sem estrutura', "if c in ('OMITIDO', 'MASCARADO'):\n        if any", "if c == 'INALTERADO':\n        if any"),
]
O = {o['chave']: o for o in csv.DictReader(open('oraculo-r10-v4.tsv', newline=''), delimiter='\t')}
S = list(csv.DictReader(open('saidas-sinteticas-v4.tsv', newline=''), delimiter='\t'))
iv = {'true': True, 'false': False, '': None}
def run(mod): return [mod.avalia(O[s['chave']], s['obtido'], iv[s['integridade']], s['modo_obtido'])[0] for s in S]
def load(code):
    m = types.ModuleType('m'); exec(code, m.__dict__); return m
base = run(load(src)); esperado = [s['veredito_esperado'] == 't' for s in S]
assert base == esperado
out = []
for nome, a, b in M:
    assert src.count(a) == 1, nome
    r = run(load(src.replace(a, b)))
    d = sum(x != y for x, y in zip(r, base)); out.append((nome, d))
    print(f'{nome}: {"MORTO" if d else "VIVO"} ({d} vereditos mudam)')
print('mortos', sum(1 for _, d in out if d), 'de', len(out))

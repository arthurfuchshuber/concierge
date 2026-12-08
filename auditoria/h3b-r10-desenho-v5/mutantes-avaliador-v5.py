# Mutação do avaliador C2 v5 (Python). Cada mutante troca UM trecho de oraculo_c2_v5.py. Morto = algum resultado
# (veredito ou motivos) muda, ou o avaliador lança exceção, em: 7.940 saídas sintéticas da v4 + saídas negativas da v5
# + testes de tipo. M1–M11 são os mutantes da v4 reaplicados; M12–M19 são os novos (contrato de entrada).
# Uso: python3 mutantes-avaliador-v5.py   (depois de verifica-oraculo-v5.py)
import csv, sys, types
B = sys.argv[1] if len(sys.argv) > 1 else '..'
src = open('oraculo_c2_v5.py').read()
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
 ('M12 sem bloqueio de NULL', "    if obtido is None: return 'saida_nula'\n", ""),
 ('M13 sem bloqueio de saída vazia ou branca', "    if obtido != o['entrada'] and all(ch in ESPACOS for ch in obtido): return 'saida_vazia'\n", ""),
 ('M14 saída vazia só quando exatamente vazia (brancos passam)', "all(ch in ESPACOS for ch in obtido)", "obtido == ''"),
 ('M15 brancos só ASCII', "all(ch in ESPACOS for ch in obtido)", "all(ch in ' \\t\\n\\r\\f\\v' for ch in obtido)"),
 ('M16 sem rede de exceções', "    try:\n        return _avalia(o, obtido, integridade, modo_obtido, exige_integridade)\n    except Exception:\n        return (False, 'INVALIDA', ['erro_avaliacao'])", "    return _avalia(o, obtido, integridade, modo_obtido, exige_integridade)"),
 ('M17 identidade aproximada (ignora brancos nas pontas)', "if obtido != o['entrada'] and all(", "if obtido.strip() != o['entrada'].strip() and all("),
 ('M18 sem contrato (NULL e vazio), rede de exceções mantida', "    f = contrato(o, obtido, integridade)\n", "    f = None\n"),
 ('M19 sem contrato e sem rede de exceções', "    f = contrato(o, obtido, integridade)\n", "    f = None\n", "    try:\n        return _avalia(o, obtido, integridade, modo_obtido, exige_integridade)\n    except Exception:\n        return (False, 'INVALIDA', ['erro_avaliacao'])", "    return _avalia(o, obtido, integridade, modo_obtido, exige_integridade)"),
]
def rt(p): return list(csv.DictReader(open(p, newline=''), delimiter='\t'))
O = {o['chave']: o for o in rt(f'{B}/h3b-r10-desenho-v4/oraculo-r10-v4.tsv')}
for f in rt('oraculo-fixture-v5.tsv'): O[f['chave']] = f
IV = {'true': True, 'false': False, '': None}
T = [(O[s['chave']], s['obtido'], IV[s['integridade']], s['modo_obtido']) for s in rt(f'{B}/h3b-r10-desenho-v4/saidas-sinteticas-v4.tsv')]
T += [(O[s['chave']], None if s['obtido_nulo'] == 't' else s['obtido'], IV[s['integridade']], s['modo_obtido']) for s in rt('saidas-negativas-v5.tsv')]
fx = O['FX-M']; fx_sem = {k: v for k, v in fx.items() if k != 'entrada'}
T += [(fx, 123, False, ''), (fx, b'x', False, ''), (fx, ['x'], False, ''), (fx, {'a': 1}, False, ''), (fx, float('nan'), False, ''),
      (fx, 'v_x := [omitido]', 'false', ''), (fx, 'v_x := [omitido]', 0, ''), (fx, 'v_x := [omitido]', False, None), (fx_sem, 'v_x', False, '')]
def run(code):
    m = types.ModuleType('m'); exec(code, m.__dict__); out = []
    for t in T:
        try: ap, cl, mot = m.avalia(*t); out.append((ap, tuple(mot)))
        except Exception as e: out.append(('EXCECAO', type(e).__name__))
    return out
base = run(src)
assert all(x[0] != 'EXCECAO' for x in base)
mortos = 0
for nome, *tr in M:
    code = src
    for a, b in zip(tr[::2], tr[1::2]):
        assert code.count(a) == 1, nome
        code = code.replace(a, b)
    r = run(code)
    dv = sum(1 for x, y in zip(r, base) if x[0] != y[0]); dm = sum(1 for x, y in zip(r, base) if x != y)
    ex = sum(1 for x in r if x[0] == 'EXCECAO'); mortos += bool(dm)
    print(f'{nome}: {"MORTO" if dm else "VIVO"} (resultados que mudam {dm}; vereditos {dv}; exceções {ex})')
print('mortos', mortos, 'de', len(M))

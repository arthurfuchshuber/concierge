# Confere os casos congelados da revisão 3 (casos-revisao3.tsv, commit cc9221c) contra os modelos de desenho e contra o
# LEXER REAL do servidor (oraculo_real.py). LX: estado, regra, texto e comentarios_mascarados da PC-1r revisada; toda
# saída MASCARADA passa por VR-1/VR-2 no lexer real em standard_conforming_strings on e off; para todo caso registra
# também o que o lexer real faz com a entrada. AL3: classe e motivo do avaliador ALIN (alin_ref3, R-ALIN-19 integrada).
# IN: conferido por emula_pc1r3.py (precisa da R9 no PostgreSQL). Sai com código 1 se algum caso não bate.
# Uso: python3 -I -B verifica-casos-revisao3.py [saida.tsv]
import csv, os, sys
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI); os.chdir(AQUI)
import pc1r3_ref as P, alin_ref3 as A, oraculo_real as O
dec = lambda s: s.replace('{{CR}}', '\r').replace('{{NL}}', '\n').replace('{{U+00A0}}', ' ')
rd = lambda f: list(csv.DictReader(open(f, encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE))
C = rd('casos-revisao3.tsv')
# vigente = congelado (cc9221c) + sobreposição por id do artefato corretivo (o congelado não é editado)
for c in rd('correcao-congelamento-revisao3.tsv'):
    r = next(x for x in C if x['id'] == c['id'])
    for k, v in zip(c[next(k for k in c if k.startswith('campo_corrigido'))].split(';;'), c['valor_vigente'].split(';;')): r[k] = v
# casos complementares (escritos DEPOIS do diferencial; não cegos)
C += rd('casos-complementares-revisao3.tsv')
linhas = ['id\tobtido_estado\tobtido_regra\tobtido_cm\tconfere\tlexer_real_on\tlexer_real_off\tVR\tnota']
falhas = 0
lx = [r for r in C if r['grupo'] in ('LX', 'CX3')]
reais = {m: O.lote([(dec(r['texto']), r['campo']) for r in lx], m) for m in ('on', 'off')}
def resumo(R):
    if isinstance(R, tuple): return 'erro:' + R[1].split(' at ')[0]
    return f'{len(R)} tokens'
for n, r in enumerate(lx):
    t = dec(r['texto']); est, reg, sai, cm = P.pc1r3(r['campo'], t)
    esp_txt = P.OM if r['esperado_texto'] == 'OM' else dec(r['esperado_texto'])
    esp_cm = None if r['esperado_cm'] == 'null' else int(r['esperado_cm'])
    ok = (est, reg, sai, cm) == (r['esperado_estado'], r['esperado_regra'], esp_txt, esp_cm)
    vr = '-'
    if est == 'MASCARADO_PC1':
        Rs = {m: O.lote([(sai, r['campo'])], m)[0] for m in ('on', 'off')}
        f = sorted(set(x + ':' + m for m in ('on', 'off') for x in O.vr(t, sai, reais[m][n], Rs[m], m)))
        vr = ','.join(f) or 'OK'
        if f: ok = False
    falhas += not ok
    linhas.append('\t'.join([r['id'], est, reg, str(cm), 'OK' if ok else 'FALHA', resumo(reais['on'][n]), resumo(reais['off'][n]),
                             vr, '' if ok else f"esperado {r['esperado_estado']}/{r['esperado_regra']}"]))
for r in C:
    if r['grupo'] != 'AL3': continue
    cl, mot = A.avalia(dec(r['texto']), dec(r['candidata']))[:2]
    esp = (r['esperado_estado'], None if r['esperado_regra'] in ('-', '') else r['esperado_regra'])
    ok = (cl, mot) == esp; falhas += not ok
    linhas.append('\t'.join([r['id'], cl, str(mot), '-', 'OK' if ok else 'FALHA', '-', '-', '-', '' if ok else f'esperado {esp}']))
# mutante MR40 (R-ALIN-19 desligada): tem de mudar ao menos um AL3 aprovado pela regra
A.MUT.add('MR40')
morto = any(A.avalia(dec(r['texto']), dec(r['candidata']))[:2] != (r['esperado_estado'], None if r['esperado_regra'] in ('-', '') else r['esperado_regra'])
            for r in C if r['grupo'] == 'AL3')
A.MUT.discard('MR40')
linhas.append(f'#MR40\t{"morto" if morto else "VIVO"}')
falhas += not morto
out = '\n'.join(linhas) + f'\n#TOTAL\tLX+CX3 {len(lx)} + AL3 {sum(r["grupo"] == "AL3" for r in C)}\tfalhas {falhas}\n'
print(out, end='')
if len(sys.argv) > 1: open(sys.argv[1], 'w', encoding='utf-8').write(out)
sys.exit(1 if falhas else 0)

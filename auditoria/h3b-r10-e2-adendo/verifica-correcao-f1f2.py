# Confere o modelo revisado (pc1r2_ref.py) contra os casos congelados em 2917232 (F1, F2 parte PC-1r, NC, PA) e
# mostra, para contraste, o que a PC-1r de 4c24a72 (pc1r_ref.py) faz nos mesmos casos. Também roda a parte AP
# (P-ALIN-PC1) contra alin_ref2.py (desenho atual) e contra a regra proposta R-ALIN-19. Só modelo de desenho.
import csv, sys, json
sys.dont_write_bytecode = True
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); os.chdir(os.path.dirname(os.path.abspath(__file__)))
import pc1r2_ref as P, pc1r_ref as P0, alin_ref2 as L
R = list(csv.DictReader(open('casos-correcao-f1f2.tsv', encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE))
dec = lambda s: s.replace('{{CR}}', '\r').replace('{{NL}}', '\n')
out = []; falhas = 0; antigos = 0
for r in R:
    if r['grupo'] == 'AP': continue
    t = dec(r['texto']); est, regra, s, cm = P.pc1r2(r['campo'], t)
    esp_t = t if r['esperado_texto'] == '=' else P.OM if r['esperado_texto'] == 'OM' else dec(r['esperado_texto'])
    seq = P.FORMA_DOLAR.findall(s) if est != 'OMITIDO_PC1' else []
    esp_seq = [] if r['seq_dolar_saida'] == '-' else r['seq_dolar_saida'].split(',')
    if est == 'INALTERADO_PC1': esp_seq_ok = seq == P.FORMA_DOLAR.findall(t)
    else: esp_seq_ok = seq == esp_seq or (r['seq_dolar_saida'] == '-' and seq == P.FORMA_DOLAR.findall(t))
    ve = [] if est != 'MASCARADO_PC1' else sorted({x for m in ('on', 'off') for x in P.verifica_saida(t, s, m, r['campo'])})
    seg_ok = r['grupo'] == 'F2' or not r['segredo'] or r['segredo'] not in s   # F2: o segredo é literal, quem mascara é a R9 (mede-f2-r9.py)
    per_ok = not r['deve_permanecer'] or est == 'OMITIDO_PC1' or r['deve_permanecer'] in s
    ok = (est, regra, s, str(cm) if cm is not None else 'null') == (r['esperado_estado'], r['esperado_regra'], esp_t, r['esperado_cm']) \
        and esp_seq_ok and not ve and seg_ok and per_ok
    e0, g0, s0 = P0.pc1r(r['campo'], t)
    perde0 = e0 == 'MASCARADO_PC1' and P.FORMA_DOLAR.findall(s0) != P.FORMA_DOLAR.findall(t)
    antigos += perde0
    falhas += not ok
    out.append((r['id'], r['grupo'], est, regra, str(cm), ','.join(seq) or '-', ','.join(ve) or '-', 'OK' if ok else 'FALHA',
                f'{e0}/{g0}' + ('/PERDE_DELIM' if perde0 else '')))
# AP: P-ALIN-PC1
def r_alin_19(orig, cand):
    """R-ALIN-19 (proposta): comentário da candidata EXATAMENTE igual a um marcador da PC-1r, na mesma posição de um
    comentário do original -> o par é tratado como comentario_nao_verificavel (nunca R9_COBRE)."""
    To = [t for t in L.lex(orig) if t[0] != 'esp']; Tc = [t for t in L.lex(cand) if t[0] != 'esp']
    if len(To) != len(Tc): return None
    troca = False
    for a, b in zip(To, Tc):
        if a[0] == 'com' and b[0] == 'com' and a[1] != b[1]:
            if b[1] not in (P.ML, P.MB) or (b[1] == P.ML) != a[1].startswith('--'): return 'comentario_divergente'
            troca = True
    return 'comentario_nao_verificavel' if troca else None
nap = 0
for r in R:
    if r['grupo'] != 'AP': continue
    o, c = dec(r['texto']), dec(r['esperado_texto'])
    cl, mo = L.avalia(o, c, 'on', True, None)[:2]
    nap += cl == 'SEM_ANOTACAO'
    out.append((r['id'], 'AP', cl, mo or '-', '-', '-', '-', 'NAO_EXERCITA' if cl == 'SEM_ANOTACAO' else 'VER', 'caso sem literal contado'))
A2 = list(csv.DictReader(open('casos-correcao-f1f2-ap2.tsv', encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE))
for r in A2:
    o, c = dec(r['texto']), dec(r['candidata'])
    cl, mo = L.avalia(o, c, 'on', True, None)[:2]
    mo19 = (r_alin_19(o, c) or mo) if (cl, mo) == ('INDETERMINADO', 'comentario_divergente') else mo
    cl19 = 'INDETERMINADO' if mo19 else cl
    esp = r['esperado_motivo']
    okm = mo19 in ('esqueleto_diferente', 'comentario_divergente') if esp == 'esqueleto_ou_comentario' else mo19 == esp
    ok = cl19 == r['esperado_classe'] and okm and cl19 != 'R9_COBRE'
    falhas += not ok
    out.append((r['id'], 'AP2', cl19, mo19 or '-', '-', '-', '-', 'OK' if ok else 'FALHA', f'alin_ref2:{cl}/{mo}'))
# os 30 PA de 46115ce sob o modelo revisado: mesma decisão (estado e regra), marcador trocado pelo novo
PA = list(csv.DictReader(open('casos-aceitacao-pc1.tsv', encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE))
mpa = 0
for r in PA:
    t = dec(r['texto']); est, regra, s, cm = P.pc1r2(r['campo'], t)
    esp = t if r['esperado_texto'] == '=' else P.OM if r['esperado_estado'] == 'OMITIDO_PC1' else dec(r['esperado_texto']).replace(P0.ML, P.ML).replace(P0.MB, P.MB)
    ok = (est, regra, s) == (r['esperado_estado'], r['esperado_regra'], esp)
    mpa += ok
    out.append((r['id'], 'PA30', est, regra, str(cm), '-', '-', 'OK' if ok else 'MUDA', f"46115ce:{r['esperado_estado']}/{r['esperado_regra']}"))
OUT = sys.argv[1] if len(sys.argv) > 1 else 'resultado-correcao-f1f2.tsv'
with open(OUT, 'w', encoding='utf-8') as f:
    f.write('id\tgrupo\testado\tregra\tcm\tseq_dolar\tve\tconfere\tpc1r_4c24a72\n')
    for x in out: f.write('\t'.join(x) + '\n')
n = len(out)
fl = sorted(x[0] for x in out if x[7] == 'FALHA')
print(f'casos novos {n - len(PA)} (AP sem literal contado: {nap}, não exercitam): confere {sum(x[7] == "OK" for x in out if x[1] != "PA30")}, falha {falhas} {fl}; PA30 mesma decisão {mpa}/{len(PA)}; PC-1r de 4c24a72 perde delimitador em {antigos} casos')
for x in out:
    if x[7] not in ('OK',): print('  ', *x)

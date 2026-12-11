# Confere o modelo de desenho (pc1r2_ref.py) contra os CASOS VIGENTES (CONGELAMENTO-CORRETIVO-F1-17.md):
# casos-correcao-f1f2.tsv (2917232) com correcao-congelamento-f1-17.tsv (860fa4f) sobreposto por id, mais AP2
# (d5a23e9). Mesma lógica de verifica-correcao-f1f2.py (que fica intacto, para reprodução do histórico).
import csv, sys, os
sys.dont_write_bytecode = True
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI); os.chdir(AQUI)
import pc1r2_ref as P, alin_ref2 as L
ler = lambda f: list(csv.DictReader(open(f, encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE))
dec = lambda s: s.replace('{{CR}}', '\r').replace('{{NL}}', '\n')
R = ler('casos-correcao-f1f2.tsv'); COR = {r['id']: r for r in ler('correcao-congelamento-f1-17.tsv')}
import hashlib
assert all(c['sha256_original'] == hashlib.sha256(open('casos-correcao-f1f2.tsv', 'rb').read()).hexdigest() for c in COR.values())
for r in R:
    c = COR.get(r['id'])
    if c:
        assert c['texto'] == r['texto'] and c['campo'] == r['campo'] and c['esperado_estado_anterior'] == r['esperado_estado']
        r.update(esperado_estado=c['esperado_estado_vigente'], esperado_regra=c['esperado_regra_vigente'], esperado_texto=c['esperado_texto_vigente'],
                 esperado_cm=c['esperado_cm_vigente'], seq_dolar_saida=c['esperado_seq_dolar_vigente'], deve_permanecer=c['deve_permanecer_vigente'])
out = []; falhas = []
for r in R:
    if r['grupo'] == 'AP': out.append((r['id'], 'AP', '-', '-', '-', 'NAO_EXERCITA', 'sem literal contado; substituído por AP2')); continue
    t = dec(r['texto']); est, regra, s, cm = P.pc1r2(r['campo'], t)
    esp = t if r['esperado_texto'] == '=' else P.OM if r['esperado_texto'] == 'OM' else dec(r['esperado_texto'])
    seq = P.FORMA_DOLAR.findall(s) if est != 'OMITIDO_PC1' else []
    seq_ok = seq == P.FORMA_DOLAR.findall(t) if est != 'OMITIDO_PC1' else True
    if r['seq_dolar_saida'] not in ('-', '') and est != 'OMITIDO_PC1': seq_ok = seq_ok and seq == r['seq_dolar_saida'].split(',')
    ve = [] if est != 'MASCARADO_PC1' else [x for m in ('on', 'off') for x in P.verifica_saida(t, s, m, r['campo'])]
    seg_ok = r['grupo'] == 'F2' or not r['segredo'] or r['segredo'] not in s
    per_ok = not r['deve_permanecer'] or est == 'OMITIDO_PC1' or r['deve_permanecer'] in s
    ok = (est, regra, s, 'null' if cm is None else str(cm)) == (r['esperado_estado'], r['esperado_regra'], esp, r['esperado_cm']) and seq_ok and not ve and seg_ok and per_ok
    if not ok: falhas.append(r['id'])
    out.append((r['id'], r['grupo'], est, regra, 'null' if cm is None else str(cm), 'OK' if ok else 'FALHA', 'corretivo 860fa4f' if r['id'] in COR else 'original 2917232'))
def r_alin_19(orig, cand):
    To = [t for t in L.lex(orig) if t[0] != 'esp']; Tc = [t for t in L.lex(cand) if t[0] != 'esp']
    if len(To) != len(Tc): return None
    troca = False
    for a, b in zip(To, Tc):
        if a[0] == 'com' and b[0] == 'com' and a[1] != b[1]:
            if b[1] not in (P.ML, P.MB) or (b[1] == P.ML) != a[1].startswith('--'): return 'comentario_divergente'
            troca = True
    return 'comentario_nao_verificavel' if troca else None
for r in ler('casos-correcao-f1f2-ap2.tsv'):
    o, c = dec(r['texto']), dec(r['candidata'])
    cl, mo = L.avalia(o, c, 'on', True, None)[:2]
    mo19 = (r_alin_19(o, c) or mo) if (cl, mo) == ('INDETERMINADO', 'comentario_divergente') else mo
    cl19 = 'INDETERMINADO' if mo19 else cl
    esp = r['esperado_motivo']
    okm = mo19 in ('esqueleto_diferente', 'comentario_divergente') if esp == 'esqueleto_ou_comentario' else mo19 == esp
    ok = cl19 == r['esperado_classe'] and okm and cl19 != 'R9_COBRE'
    if not ok: falhas.append(r['id'])
    out.append((r['id'], 'AP2', cl19, mo19 or '-', '-', 'OK' if ok else 'FALHA', 'd5a23e9'))
OUT = sys.argv[1] if len(sys.argv) > 1 else 'resultado-vigente-f1f2.tsv'
open(OUT, 'w', encoding='utf-8').write('id\tgrupo\testado\tregra\tcm\tconfere\tversao_congelada\n' + ''.join('\t'.join(x) + '\n' for x in out))
n = sum(x[5] in ('OK', 'FALHA') for x in out)
print(f'casos vigentes avaliáveis {n}: confere {sum(x[5] == "OK" for x in out)}, falha {len(falhas)} {falhas}; AP sem literal contado (não exercitam) {sum(x[5] == "NAO_EXERCITA" for x in out)}')

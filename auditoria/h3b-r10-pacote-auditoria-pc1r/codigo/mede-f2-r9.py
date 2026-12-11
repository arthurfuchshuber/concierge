# F-2: roda a R9 REAL (motor exato, sem mudança) e a EMULAÇÃO do ponto de integração (emula_pc1r2.py), sessões
# standard_conforming_strings on e off, sobre os casos congelados em 2917232 (F2, NC, PA e os F1 não omitidos).
# Compara o marcador candidato sem colchetes ('-- comentário omitido') com o marcador de 4c24a72 ('-- [omitido:
# comentário]') e com a referência "a cadeia ignora comentários" (R9 emulada sobre o texto SEM comentários).
# Critérios (TA-7): EXTRA = literal mascarado com o marcador e não na referência (exigido 0); NEUTRO = saída com o
# marcador, sem os marcadores, idêntica à da referência; PERDA = literal mascarado pela R9 atual sobre o original e
# não mascarado com a PC-1r (classificação perdida); disparos de passo que só acontecem com o marcador.
# Uso: E4DIR=... AUD=... python3 -I -B mede-f2-r9.py [prefixo_saida]
import os, sys, csv, json, collections
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI); os.chdir(AQUI)
import emula_pc1r2 as EM, pc1r2_ref as P, pc1r_ref as P0
PREF = sys.argv[1] if len(sys.argv) > 1 else None
R = list(csv.DictReader(open('casos-correcao-f1f2.tsv', encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE))
dec = lambda s: s.replace('{{CR}}', '\r').replace('{{NL}}', '\n')
esc = lambda s: s.replace('\\', '\\\\').replace('\n', '\\n').replace('\r', '\\r').replace('\t', '\\t')
casos = []
for r in R:
    if r['grupo'] == 'AP': continue
    x = dec(r['texto']); e, g, p, cm = P.pc1r2(r['campo'], x)
    if e == 'OMITIDO_PC1' and r['grupo'] == 'F1': continue
    casos.append((r, x, e, p, P0.pc1r(r['campo'], x)[2], P.sem_comentarios(x)))
mascarado = lambda l: '[omitido' in l
import re
norm = lambda t: re.sub('[ \t]+', ' ', t)   # igualdade sem diferença de espaço horizontal fora de literal
def pares(a, b):
    la, lb = EM.literais(a), EM.literais(b)
    return list(zip(la, lb)) if len(la) == len(lb) else None
lin = []; tot = collections.Counter(); disp = collections.Counter()
for scs in ('on', 'off'):
    it = lambda txt_fn: [(r['id'], r['campo'], '', txt_fn(c), '') for c in casos for r in [c[0]]]
    A = EM.roda([(c[0]['id'], c[0]['campo'], '', c[1], '') for c in casos], scs, False)
    modo0 = {k: A[k]['modo'] for k in A}
    B = EM.roda([(c[0]['id'], c[0]['campo'], '', c[3], '') for c in casos], scs, False)
    C = EM.roda([(c[0]['id'], c[0]['campo'], '', c[3], modo0[c[0]['id']]) for c in casos], scs, True)
    D = EM.roda([(c[0]['id'], c[0]['campo'], '', c[4], modo0[c[0]['id']]) for c in casos], scs, True)
    E = EM.roda([(c[0]['id'], c[0]['campo'], '', c[5], modo0[c[0]['id']]) for c in casos], scs, True)
    for r, x, e, p, p0, s in casos:
        k = r['id']; a, b, c, d, ref = A[k]['texto_seguro'], B[k]['texto_seguro'], C[k]['texto_seguro'], D[k]['texto_seguro'], E[k]['texto_seguro']
        if e == 'MASCARADO_PC1':
            cr = EM.tira_marcadores(c, P.ML, P.MB); dr = EM.tira_marcadores(d, P0.ML, P0.MB)
            neutro, neutro0 = norm(cr) == norm(ref), norm(dr) == norm(ref)
            pr, pr0 = pares(cr, ref), pares(dr, ref)
            extra = None if pr is None else sum(mascarado(u) and not mascarado(v) for u, v in pr)
            falta = None if pr is None else sum(mascarado(v) and not mascarado(u) for u, v in pr)
            extra0 = None if pr0 is None else sum(mascarado(u) and not mascarado(v) for u, v in pr0)
        else:
            neutro = neutro0 = c == a; extra = falta = extra0 = 0
        pa = pares(c, a)
        perda = None if pa is None else sum(mascarado(v) and not mascarado(u) for u, v in pa)
        er = r['esperado_r9']
        if er == '=': esp_ok = c == x
        elif er == 'REL': esp_ok = neutro
        elif er == '-': esp_ok = True
        else: esp_ok = c == dec(er)
        seg_ok = not r['segredo'] or r['segredo'] not in c
        per_ok = not r['deve_permanecer'] or r['deve_permanecer'] in c
        modo_ok = r['modo_original'] in ('-', modo0[k])
        sc = set(C[k]['disparos'].split(',')) - {''}; se = set(E[k]['disparos'].split(',')) - {''}
        so_marc = sorted(sc - se, key=int)
        for n in so_marc: disp[f'{scs}:{n}'] += 1
        # PC1-I2 (alternativa): cadeia sobre o texto sem comentários + reinserção dos marcadores
        if e == 'MASCARADO_PC1':
            ei2, i2 = P.reinsere(x, ref)
        else:
            ei2, i2 = 'NAO_SE_APLICA', c
        if er == '=': i2_ok = i2 == x
        elif er == 'REL': i2_ok = ei2 == 'MASCARADO_I2' and norm(EM.tira_marcadores(i2, P.ML, P.MB)) == norm(ref)
        elif er == '-': i2_ok = ei2 != 'OMITIDO_I2'
        else: i2_ok = i2 == dec(er)
        i2_ok = i2_ok and (not r['segredo'] or r['segredo'] not in i2) and (not r['deve_permanecer'] or r['deve_permanecer'] in i2)
        tot[f'{scs}/I2_{"OK" if i2_ok else "FALHA"}'] += 1
        ok = (extra == 0) and esp_ok and seg_ok and per_ok and modo_ok
        tot[f'{scs}/{"OK" if ok else "FALHA"}'] += 1
        tot[f'{scs}/neutro_novo={neutro}'] += 1; tot[f'{scs}/neutro_4c24a72={neutro0}'] += 1
        if extra0: tot[f'{scs}/extra_4c24a72>0'] += 1
        if perda: tot[f'{scs}/perda>0'] += 1
        if falta: tot[f'{scs}/falta>0'] += 1
        tot[f'{scs}/r9_real_modo_igual={B[k]["modo"] == modo0[k]}'] += 1
        lin.append((k, scs, modo0[k], B[k]['modo'], e, str(neutro), str(extra), str(falta), str(perda), str(neutro0), str(extra0),
                    ','.join(so_marc) or '-', 'OK' if esp_ok else 'FALHA', 'OK' if seg_ok and per_ok else 'FALHA', 'OK' if ok else 'FALHA', ei2, 'OK' if i2_ok else 'FALHA', esc(c), esc(ref), esc(i2)))
H = 'id\tsessao\tmodo_original\tmodo_r9_real_sobre_pc1r\testado_pc1r\tneutro\textra\tfalta\tperda\tneutro_4c24a72\textra_4c24a72\tpassos_so_com_marcador\tesperado_r9\tsegredo_permanece\tconfere\testado_i2\tconfere_i2\tsaida_emulada\treferencia_sem_comentarios\tsaida_i2\n'
txt = H + ''.join('\t'.join(x) + '\n' for x in lin)
res = {'totais': dict(sorted(tot.items())), 'passos_so_com_marcador': dict(disp)}
print(json.dumps(res, ensure_ascii=False, indent=1))
for x in lin:
    if x[14] != 'OK' or x[16] != 'OK' or x[5] != 'True' or (x[8] not in ('0', 'None')): print(' ', *x[:17])
if PREF:
    open(PREF + '.tsv', 'w', encoding='utf-8').write(txt); json.dump(res, open(PREF + '.json', 'w'), ensure_ascii=False, indent=1)
# saída 0 sempre: os critérios são conferidos em confere-consistencia-f1f2.py (C8) sobre o arquivo gravado

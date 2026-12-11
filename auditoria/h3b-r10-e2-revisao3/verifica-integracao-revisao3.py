# P3: confere os casos IN congelados (casos-revisao3.tsv, cc9221c) pela emulação da integração (emula_pc1r3.py):
# metadados do ORIGINAL iguais ao congelado, metadados usados pela cadeia iguais aos do original, segredo ausente e
# texto esperado presente, em standard_conforming_strings on e off. Mutante EM1: emulação antiga (só modo forçado,
# como emula_pc1r2) tem de vazar o segredo em ao menos um caso (IN-01). Uso: E4DIR=... AUD=... python3 -I -B <este> [saida]
import csv, os, sys
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
import emula_pc1r3 as E
dec = lambda s: s.replace('{{CR}}', '\r').replace('{{NL}}', '\n')
rd = lambda f: list(csv.DictReader(open(os.path.join(AQUI, f), encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE))
C = [r for r in rd('casos-revisao3.tsv') if r['grupo'] == 'IN']
# vigente = congelado (cc9221c) + sobreposição por id (correcao-congelamento-revisao3.tsv); o congelado não é editado
for c in rd('correcao-congelamento-revisao3.tsv'):
    for r in C:
        if r['id'] == c['id']:
            for k, v in zip(c[next(k for k in c if k.startswith('campo_corrigido'))].split(';;'), c['valor_vigente'].split(';;')): r[k] = v
import re
LIT = re.compile(r"(?:[EeNnBbXx]|[Uu]&)?'(?:[^']|'')*'")
itens = [{'chave': r['id'], 'campo': r['campo'], 'coluna': r['coluna'], 'entrada': dec(r['texto'])} for r in C]
L = ['id\tsessao\testado_pc1\tregra\tmeta_original\tmeta_usada\tsegredo_ausente\tesperado_presente\tconfere\ttexto_final']
falhas = 0
for scs in ('on', 'off'):
    R = E.integra(itens, scs); B = E.roda(itens, scs)
    for r in C:
        d = R[(r['id'], r['campo'])]
        mo = d['meta_original']; mo_s = f"{mo['modo']}|{mo['todos_literais'][0]}|{mo['motivo'] or '-'}"
        mu = d['meta_usada']; mu_s = '-' if mu is None else f"{mu['modo']}|{mu['todos_literais'][0]}|{mu['motivo'] or '-'}"
        seg = not r['segredo'] or r['segredo'] not in d['texto']
        pres = not r['deve_aparecer'] or r['deve_aparecer'] in d['texto']
        # sem regressão: todo literal visível no texto final já estava visível na saída da R9 atual sobre o original
        regr = set(LIT.findall(d['texto'])) - set(LIT.findall(B[(r['id'], r['campo'])]['texto_seguro']))
        ok = mo_s == r['metadados_original'] and (mu is None or mu_s == mo_s) and seg and pres and not regr
        falhas += not ok
        L.append('\t'.join([r['id'], scs, d['estado_pc1'], d['regra_pc1'], mo_s, mu_s, str(seg), str(pres) + ('' if not regr else ' REGRESSAO:' + ','.join(sorted(regr))), 'OK' if ok else 'FALHA',
                            d['texto'].replace('\n', '{{NL}}')[-110:]]))
# mutante EM1: só o modo forçado (todos_literais e motivo do texto mascarado; aspas da saída)
E.MOTOR_EMUL = E.H.MOTOR.replace(E.CM_OLD, E.CM_OLD.replace("case when t.campo_sql", "coalesce((select fm.modo from sb_meta fm where fm.id = t.id and fm.caminho = array_to_string(t.caminho, '.')), case when t.campo_sql").replace("end as modo", "end) as modo"))
R = E.integra(itens, 'on')
vaza = [r['id'] for r in C if r['segredo'] and r['segredo'] in R[(r['id'], r['campo'])]['texto']]
L.append(f"#EM1\t{'morto' if vaza else 'VIVO'}\tvaza em {','.join(vaza) or '-'}")
falhas += not vaza
out = '\n'.join(L) + f'\n#TOTAL\tIN {len(C)} x 2 sessões\tfalhas {falhas}\n'
print(out, end='')
if len(sys.argv) > 1: open(sys.argv[1], 'w', encoding='utf-8').write(out)
sys.exit(1 if falhas else 0)

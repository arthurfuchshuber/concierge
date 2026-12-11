# P5: revisão dos 7 supersedes propostos (../h3b-r10-e2-adendo/supersede-pc1-proposto.tsv, intacto; o oráculo NÃO é
# editado) e dos controles NC-01..08 (../h3b-r10-e2-adendo/casos-correcao-f1f2.tsv, intacto). Lê a remedição da
# revisão 3 (resultado-pc1r3-deve-sumir.tsv e -oraculo.tsv, gerados por mede-pc1r3.py) e roda os NC pela PC-1r da
# revisão 3 e pela integração emulada (a saída tem de ser idêntica à da R9 atual). Uso: PSQL=... E4DIR=... AUD=... python3 -I -B <este> [saida]
import csv, os, sys, collections
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI); os.chdir(AQUI)
import pc1r3_ref as P, emula_pc1r3 as E
rd = lambda f: list(csv.DictReader(open(f, encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE))
dec = lambda s: s.replace('{{CR}}', '\r').replace('{{NL}}', '\n')
SUP = rd('../h3b-r10-e2-adendo/supersede-pc1-proposto.tsv'); DS = rd('resultado-pc1r3-deve-sumir.tsv')
L = ['id\tchave\tesperado_vigente\tesperado_proposto\tdeve_permanecer_vigente\tdeve_permanecer_proposto\tmotivo\testado_pc1r_r3\tC2_sem_supersede(M2,I2 x on,off)\tC2_com_supersede\tsegredo_deve_sumir\tparecer_do_autor']
ok = True
for s in SUP:
    d = [x for x in DS if x['chave'] == s['chave']]
    sem = sorted({x['c2_sem_supersede'] for x in d}); com = sorted({x['c2_com_supersede'] for x in d}); seg = sorted({x['segredo'] for x in d})
    est = sorted({x['estado_pc1r'] for x in d})
    necessario = all(v.startswith('REPROVA') for v in sem); aprova = com == ['aprova']; sem_seg = seg == ['nenhum segredo na saída']
    ok &= len(d) == 4 and necessario and aprova and sem_seg
    parecer = ('necessário (sem ele o C2 reprova) e suficiente (com ele aprova); nenhum segredo de deve_sumir aparece' if necessario and aprova and sem_seg else 'REVER')
    L.append('\t'.join([s['id'], s['chave'], s['esperado_vigente'] or '-', s['esperado_proposto'], s['deve_permanecer_vigente'] or '-', s['deve_permanecer_proposto'],
                        s['motivo'], ','.join(est), ','.join(sem), ','.join(com), ','.join(seg), parecer]))
NC = [r for r in rd('../h3b-r10-e2-adendo/casos-correcao-f1f2.tsv') if r['grupo'] == 'NC']
L.append(''); L.append('id\tcampo\testado_esperado\tregra_esperada\tobtido_r3\tsaida_integrada_igual_R9_atual(on,off)\tconfere')
itens = [{'chave': r['id'], 'campo': r['campo'], 'coluna': '', 'entrada': dec(r['texto'])} for r in NC]
R = {m: E.integra(itens, m) for m in ('on', 'off')}; B = {m: E.roda(itens, m) for m in ('on', 'off')}
for r in NC:
    e, g, s, cm = P.pc1r3(r['campo'], dec(r['texto']))
    ig = [R[m][(r['id'], r['campo'])]['texto'] == B[m][(r['id'], r['campo'])]['texto_seguro'] for m in ('on', 'off')]
    c = (e, g) == (r['esperado_estado'], r['esperado_regra']) and all(ig); ok &= c
    L.append(f"{r['id']}\t{r['campo']}\t{r['esperado_estado']}\t{r['esperado_regra']}\t{e}/{g}\t{ig}\t{'OK' if c else 'FALHA'}")
L.append('REVISAO_SUPERSEDES_NC\t' + ('OK' if ok else 'FALHA'))
out = '\n'.join(L) + '\n'; print(out, end='')
if len(sys.argv) > 1: open(sys.argv[1], 'w', encoding='utf-8').write(out)
sys.exit(0 if ok else 1)

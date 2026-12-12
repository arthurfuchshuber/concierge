#!/usr/bin/env python3
"""Formalização documental SUP-T3-C4 (pedida pelo GPT na avaliação de C4, ressalva R1).

NÃO executa nada no banco: só lê saídas brutas JÁ PRESERVADAS e commitadas
  - regressão C1 com o motor C1+C2+C3+C4: brutos/20261212-0008-c1-{16.16,17.6}  (T3 original, byte a byte)
  - execução oficial de C4:                brutos/20261211-2352-c4-{16.16,17.6}  (T12, campo a campo)
e decompõe cada diferença do T3 original em:
  F  = campo fora da PC-1r (não é campo SQL com '--' ou '/*', D-L1-7): exige texto_seguro, modo, motivo,
       todos_literais, original, contagens e item da lista IGUAIS byte a byte à R9, exceto a chave nova
       comentarios_mascarados do item (D-L1-4: 0 em campo SQL, ausente em campo não SQL);
  A  = campo-alvo da PC-1r (campo SQL com '--' ou '/*'): igualdade byte a byte com a R9 deixa de valer por
       desenho; verificação substituta = T12 (classificação + emulação), já APROVADA.
Contagens do registro (alterados, omitidos, sql_contexto, sql_texto): iguais à R9 em todo registro sem campo-alvo.
Saída: SUP-T3-C4.tsv (uma linha por servidor x sessão x população) e resumo na tela. Falha = código 1.
"""
import csv, glob, gzip, io, json, os, sys
csv.field_size_limit(10**9)
AQUI = os.path.dirname(os.path.abspath(__file__))
B = os.path.join(AQUI, 'brutos')
C1 = {'16.16': '20261212-0008-c1-16.16', '17.6': '20261212-0008-c1-17.6'}
C4 = {'16.16': '20261211-2352-c4-16.16', '17.6': '20261211-2352-c4-17.6'}
META = ('modo', 'motivo', 'todos_literais', 'original')                     # por campo
CONT = ('alterados', 'omitidos', 'sql_contexto', 'sql_texto')               # por REGISTRO (repetidas em cada campo)

def tem(t): return '--' in t or '/*' in t

def le(caminho):
    with gzip.open(caminho, 'rt', encoding='utf-8', newline='') as f:
        return list(csv.DictReader(f))

def junta(arqs):
    out = {}
    for a in arqs:
        for r in le(a):
            out[(r['id'], r['caminho'])] = r
    return out

def decompoe(r0, r1):
    d = dict(campos=len(r0), campos_F=0, campos_A=0, F_iguais_byte=0, F_difere_so_cm=0, F_outra_diferenca=0,
             A_texto_igual=0, A_texto_mudou=0, registros_com_A=set(), registros_com_sql=set(), falhas=[],
             reg_sem_A_contagem_igual=0, reg_com_A_contagem_mudou=0)
    if set(r0) != set(r1): d['falhas'].append(('conjunto de campos difere', len(set(r0) ^ set(r1))))
    for k in sorted(set(r0) & set(r1)):
        a, b = r0[k], r1[k]
        sqlc = a['campo_sql'] == 'true'
        if sqlc: d['registros_com_sql'].add(k[0])
        if sqlc and tem(a['original']):
            d['campos_A'] += 1; d['registros_com_A'].add(k[0])
            if a['texto_seguro'] == b['texto_seguro']: d['A_texto_igual'] += 1
            else: d['A_texto_mudou'] += 1
            continue
        d['campos_F'] += 1
        if any(a[c] != b[c] for c in META) or a['texto_seguro'] != b['texto_seguro'] or b['e1']:
            d['F_outra_diferenca'] += 1; d['falhas'].append((k, 'campo fora da PC-1r mudou')); continue
        if a['item'] == b['item']:
            d['F_iguais_byte'] += 1; continue
        ia = json.loads(a['item']) if a['item'] else None; ib = json.loads(b['item']) if b['item'] else None
        cm = ib.pop('comentarios_mascarados', 'AUSENTE') if ib is not None else 'AUSENTE'
        if ia == ib and ((sqlc and cm == 0) or (not sqlc and cm == 'AUSENTE')):
            d['F_difere_so_cm'] += 1
        else:
            d['F_outra_diferenca'] += 1; d['falhas'].append((k, 'item mudou além de comentarios_mascarados', ia, ib, cm))
    # contagens do registro: iguais à R9 em todo registro SEM campo-alvo; num registro COM campo-alvo podem mudar
    # por desenho (o campo mascarado/omitido entra em alterados/omitidos), e o T12 confere o item do campo-alvo.
    regs = {}
    for k in set(r0) & set(r1): regs.setdefault(k[0], []).append(k)
    for rid, ks in regs.items():
        igual = all(r0[k][c] == r1[k][c] for k in ks for c in CONT)
        if rid in d['registros_com_A']: d['reg_com_A_contagem_mudou'] += (not igual)
        elif igual: d['reg_sem_A_contagem_igual'] += 1
        else: d['falhas'].append((rid, 'contagem mudou em registro sem campo-alvo'))
    d['registros'] = len(regs)
    return d

def t3_registros(srv, scs, nome):
    """ids do T3 original (hash por registro) que diferem entre engine.sql e engine-pc1.sql."""
    a = {r['id']: r for r in le(os.path.join(B, C1[srv], f'T3-{nome}-{scs}-engine.csv.gz'))}
    b = {r['id']: r for r in le(os.path.join(B, C1[srv], f'T3-{nome}-{scs}-engine-pc1.csv.gz'))}
    return len(a), {i for i in a if a[i] != b.get(i)} | (set(a) ^ set(b))

linhas, ok = [], True
for srv in ('16.16', '17.6'):
    res1 = json.load(open(os.path.join(B, C1[srv], 'resumo.json')))
    for scs in ('on', 'off'):
        pops = {'oraculo': (sorted(glob.glob(os.path.join(B, C4[srv], f'T12-oraculo-{scs}-??-engine.csv.gz'))),
                            sorted(glob.glob(os.path.join(B, C4[srv], f'T12-oraculo-{scs}-??-engine-pc1.csv.gz'))))}
        for n in ('r9a-armazenadas', 'r9a-funcoes'):   # suíte 747: formato próprio, coberta pelo T12 (740/747 = só os 7 S-PC1)
            pops[n] = ([os.path.join(B, C4[srv], f'T12-{n}-{scs}-engine.csv.gz')], [os.path.join(B, C4[srv], f'T12-{n}-{scs}-engine-pc1.csv.gz')])
        for f0 in sorted(glob.glob(os.path.join(B, C4[srv], f'T12-bloco?-*-{scs}-engine.csv.gz'))):
            n = os.path.basename(f0)[4:].rsplit(f'-{scs}-engine.csv.gz', 1)[0]
            pops[n] = ([f0], [f0.replace('-engine.csv.gz', '-engine-pc1.csv.gz')])
        for nome, (a0, a1) in pops.items():
            d = decompoe(junta(a0), junta(a1))
            t3 = '-'
            if nome in ('oraculo', 'r9a-armazenadas', 'r9a-funcoes'):
                tot, dif = t3_registros(srv, scs, nome)
                fora = dif - d['registros_com_sql']          # registro sem nenhum campo SQL não pode diferir
                t3 = f"T3 original: {len(dif)}/{tot} registros diferem; {len(dif & d['registros_com_A'])} com campo-alvo; {len(fora)} sem campo SQL"
                if fora: d['falhas'].append(('registro sem campo SQL difere no T3', sorted(fora)[:5]))
            elif nome.startswith('bloco') and nome.count('-') == 1 and nome.split('-')[1] in ('t3', 't9', 'tpol'):
                v = res1['T3'].get(f"{nome.replace('-', '/')}/{scs}")
                t3 = f"T3 original: saída inteira {'igual' if v and v['iguais'] else 'difere'}"
            est = 'OK' if not d['falhas'] else 'FALHA'
            ok &= not d['falhas']
            linhas.append([srv, scs, nome, d['campos'], d['campos_F'], d['F_iguais_byte'], d['F_difere_so_cm'], d['F_outra_diferenca'],
                           d['campos_A'], d['A_texto_igual'], d['A_texto_mudou'], d['registros'], d['reg_sem_A_contagem_igual'],
                           len(d['registros_com_A']), d['reg_com_A_contagem_mudou'], t3, est])
            for f in d['falhas'][:10]: print('FALHA', srv, scs, nome, f)

cab = ['servidor', 'sessao', 'populacao', 'campos', 'campos_fora_pc1', 'fora_iguais_byte_a_byte', 'fora_difere_so_chave_cm',
       'fora_outra_diferenca', 'campos_alvo_pc1', 'alvo_texto_igual_r9', 'alvo_texto_mudou', 'registros',
       'reg_sem_alvo_contagem_igual', 'reg_com_alvo', 'reg_com_alvo_contagem_mudou', 't3_original', 'estado']
with open(os.path.join(AQUI, 'SUP-T3-C4.tsv'), 'w', encoding='utf-8', newline='') as f:
    w = csv.writer(f, delimiter='\t', lineterminator='\n'); w.writerow(cab); w.writerows(linhas)
tot = lambda i: sum(l[i] for l in linhas)
print(f"linhas {len(linhas)}; campos {tot(3)}; fora da PC-1r {tot(4)} (iguais {tot(5)}, só chave cm {tot(6)}, outra diferença {tot(7)}); "
      f"alvo {tot(8)} (texto igual {tot(9)}, mudou {tot(10)}) -> {'OK' if ok else 'FALHA'}")
sys.exit(0 if ok else 1)

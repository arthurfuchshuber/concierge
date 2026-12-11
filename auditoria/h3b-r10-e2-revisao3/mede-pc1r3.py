# Remedição (só leitura, PostgreSQL local) da PC-1r da REVISÃO 3 (pc1r3_ref: R4d/R4e e varredura com continuação) no
# oráculo v4 (C2 v5) e nos 4 blocos reais, por EMULAÇÃO com TODOS os metadados do original (emula_pc1r3.py, P3),
# sessões on e off, nas duas formas de integração: M2 (marcador antes da cadeia) e I2 (cadeia sobre o texto sem
# comentários + reinserção). Para toda saída MASCARADA (M2 e I2): VE-1/VE-2 do modelo E VR-1/VR-2 no LEXER REAL
# (oraculo_real.py). Sobreposição dos 7 supersedes (../h3b-r10-e2-adendo/supersede-pc1-proposto.tsv, intacto),
# deve_sumir individual, classificação de toda omissão da I2 (P2) e comparação com a revisão 2 (resultado-pc1r2-*).
# Uso: PSQL=... E4DIR=... AUD=... python3 -I -B mede-pc1r3.py [prefixo]
import os, sys, csv, json, collections
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI); os.chdir(AQUI)
import emula_pc1r3 as E, pc1r3_ref as P, oraculo_real as O
H = E.H
sys.path.insert(0, f"{os.environ['AUD']}/h3b-r10-desenho-v5"); import oraculo_c2_v5 as V5
PREF = sys.argv[1] if len(sys.argv) > 1 else None
esc = lambda s: s.replace('\\', '\\\\').replace('\n', '\\n').replace('\r', '\\r').replace('\t', '\\t')
SUP = {r['chave']: r for r in csv.DictReader(open('../h3b-r10-e2-adendo/supersede-pc1-proposto.tsv', encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE)}
def sobrepoe(o):
    s = SUP.get(o['chave'])
    return o if not s else dict(o, esperado_vigente=s['esperado_proposto'], deve_permanecer_vigente=s['deve_permanecer_proposto'])

def motivo_i2(x, saida_cadeia, campo):
    """P2: primeiro passo da reinserção da I2 que falhou (P.MOTIVO_I2, gravado por reinsere)."""
    return P.MOTIVO_I2

def variantes(itens, scs, banco):
    """itens: dicts chave/campo/coluna/entrada + atual. Devolve {chave: dict}."""
    base = E.roda(itens, scs, banco=banco)
    meta = {o['chave']: {} for o in itens}
    for (k, cam), r in base.items():
        meta[k][cam] = {'modo': r['modo'], 'todos_literais': E._bool(r['todos_literais']), 'motivo': r['motivo'], 'aspas': 'true' if "'" in r['original'] else 'false'}
    pc = {o['chave']: P.pc1r3(o['campo'], o['entrada']) for o in itens}
    msk = [o for o in itens if pc[o['chave']][0] == 'MASCARADO_PC1']
    rm2 = E.roda([dict(o, entrada=pc[o['chave']][2]) for o in msk], scs, meta, banco=banco) if msk else {}
    ri2 = E.roda([dict(o, entrada=P.sem_comentarios(o['entrada'])) for o in msk], scs, meta, banco=banco) if msk else {}
    out = {}
    for o in itens:
        k, x = o['chave'], o['entrada']; e, g, s, cm = pc[k]; cam = o['caminho']
        d = {'estado': e, 'regra': g, 'cm': cm, 'modo0': base[(k, cam)]['modo'], 'atual': base[(k, cam)]['texto_seguro'], 'ei2': '-', 'mi2': '-'}
        if e == 'OMITIDO_PC1': d.update(m2=P.OM, i2=P.OM, ei2='OMITIDO_PC1')
        elif e == 'MASCARADO_PC1':
            sc = ri2[(k, cam)]['texto_seguro']; ei2, si2 = P.reinsere(x, sc, o['campo']); mi = P.MOTIVO_I2
            d.update(m2=rm2[(k, cam)]['texto_seguro'], i2=si2, ei2=ei2, mi2=mi if ei2 != 'MASCARADO_I2' else '-',
                     meta_ok=all(rr[(k, cam)][c] == base[(k, cam)][c] for rr in (rm2, ri2) for c in ('modo', 'todos_literais', 'motivo')))
        else: d.update(m2=d['atual'], i2=d['atual'])
        out[k] = d
    return out

def vr_reais(pares, campo_de, scs, final=False):
    """VR no lexer real para (chave, entrada, saida) que não começam por '[omitido: '. Na saída da PC-1r (antes da
    cadeia) valem VR-1 e VR-2. Na saída FINAL a cadeia da R9 já trocou literais por [omitido] (muda tokens de propósito),
    então VR-1 não se aplica: confere-se VR-2 (só marcadores fora de token; nenhuma continuação com comentário) e que a
    saída é lexável pelo servidor."""
    alvo = [(k, x, s) for k, x, s in pares if not s.startswith('[omitido: ')]
    if not alvo: return {}
    Re = O.lote([(x, campo_de[k]) for k, x, s in alvo], scs); Rs = O.lote([(s, campo_de[k]) for k, x, s in alvo], scs)
    out = {}
    for (k, x, s), a, b in zip(alvo, Re, Rs):
        f = O.vr(x, s, a, b, scs)
        out[k] = [z for z in f if z != 'VR-1'] if final and not isinstance(b, tuple) else f
    return out

ef = collections.Counter(); lin = []; sup = {'M2': {}, 'I2': {}}; ds = []; blo = []; vrf = collections.Counter(); omi = []
for scs in ('on', 'off'):
    alvo = [dict(chave=o['chave'], campo=o['campo'], coluna=o['coluna'], entrada=o['entrada'], caminho=o['campo'])
            for o in H.O if P.pc1r3(o['campo'], o['entrada'])[1] not in ('R1', 'R2')]
    V = variantes(alvo, scs, 't3')
    campo_de = {o['chave']: o['campo'] for o in alvo}
    for k, f in vr_reais([(o['chave'], o['entrada'], P.pc1r3(o['campo'], o['entrada'])[2]) for o in alvo
                          if V[o['chave']]['estado'] == 'MASCARADO_PC1'], campo_de, scs).items():
        vrf[f'oraculo/{scs}/saida_pc1r(VR-1+VR-2)/' + (','.join(f) or 'VR_OK')] += 1
    for nome in ('m2', 'i2'):
        for k, f in vr_reais([(o['chave'], o['entrada'], V[o['chave']][nome]) for o in alvo if V[o['chave']]['estado'] == 'MASCARADO_PC1'
                              and (nome == 'm2' or V[o['chave']]['ei2'] == 'MASCARADO_I2')], campo_de, scs, final=True).items():
            vrf[f'oraculo/{scs}/final_{nome}(VR-2)/' + (','.join(f) or 'VR_OK')] += 1
    for o in alvo:
        k = o['chave']; d = V[k]; oo = H.OM[k]
        ef[f"oraculo/{scs}/{d['estado']}/{d['regra']}"] += 1
        if d['estado'] == 'MASCARADO_PC1': ef[f"oraculo/{scs}/metadados_iguais_ao_original/{d['meta_ok']}"] += 1
        if d['ei2'] == 'OMITIDO_I2': omi.append(('oraculo', scs, k, d['mi2'])); ef[f"oraculo/{scs}/I2_omitido/{d['mi2']}"] += 1
        a9 = V5.avalia(oo, d['atual'], None, d['modo0'], exige_integridade=False); res = {}
        for nome, s in (('M2', d['m2']), ('I2', d['i2'])):
            av = V5.avalia(oo, s, None, d['modo0'], exige_integridade=False); avs = V5.avalia(sobrepoe(oo), s, None, d['modo0'], exige_integridade=False)
            res[nome] = av
            if a9[0] and not av[0]: sup[nome].setdefault(k, set()).add((scs, ','.join(av[2])))
            ef[f'oraculo/{scs}/{nome}/c2_{"aprova" if a9[0] else "reprova"}->{"aprova" if av[0] else "reprova"}'] += 1
            if k in SUP:
                ef[f'oraculo/{scs}/{nome}/com_supersede_{"aprova" if avs[0] else "REPROVA"}'] += 1
                segs = [z for z in (oo['deve_sumir_vigente'] or '').split('||') if z]
                ds.append((k, scs, nome, SUP[k]['id'], SUP[k]['esperado_vigente'], SUP[k]['esperado_proposto'], d['estado'] + '/' + d['regra'],
                           str(len(segs)), 'nenhum segredo na saída' if not any(z in s for z in segs) else 'SEGREDO PRESENTE',
                           'aprova' if avs[0] else 'REPROVA:' + ','.join(avs[2]), 'aprova' if av[0] else 'REPROVA:' + ','.join(av[2])))
        lin.append(('oraculo', scs, k, d['modo0'], d['estado'], d['regra'], str(d['cm']), d['ei2'], d['mi2'], 'aprova' if a9[0] else 'REPROVA',
                    'aprova' if res['M2'][0] else 'REPROVA:' + ','.join(res['M2'][2]), 'aprova' if res['I2'][0] else 'REPROVA:' + ','.join(res['I2'][2]),
                    'sim' if k in SUP else '-', esc(d['m2']), esc(d['i2'])))
    B = H.blocos(scs=scs); por = collections.defaultdict(list)
    for r in B:
        campo = r['caminho'].split('.')[-1]
        if P.pc1r3(campo, r['original'])[1] in ('R1', 'R2'): continue
        por[r['bloco']].append(dict(chave=f"B{r['bloco']}:{r['id']}:{r['caminho']}", campo=campo, coluna='', entrada=r['original'], caminho=campo, atual=r['texto_seguro']))
    for b, it in sorted(por.items()):
        V = variantes(it, scs, 'tpol'); campo_de = {o['chave']: o['campo'] for o in it}
        for k, f in vr_reais([(o['chave'], o['entrada'], P.pc1r3(o['campo'], o['entrada'])[2]) for o in it if V[o['chave']]['estado'] == 'MASCARADO_PC1'], campo_de, scs).items():
            vrf[f'blocos/{scs}/saida_pc1r(VR-1+VR-2)/' + (','.join(f) or 'VR_OK')] += 1
        for k, f in vr_reais([(o['chave'], o['entrada'], V[o['chave']]['m2']) for o in it if V[o['chave']]['estado'] == 'MASCARADO_PC1'], campo_de, scs, final=True).items():
            vrf[f'blocos/{scs}/final_m2(VR-2)/' + (','.join(f) or 'VR_OK')] += 1
        for o in it:
            k = o['chave']; d = V[k]
            ef[f"blocos/{scs}/{d['estado']}/{d['regra']}"] += 1
            if d['ei2'] == 'OMITIDO_I2': omi.append(('blocos', scs, k, d['mi2']))
            neutro = d['m2'].replace(P.ML, '').replace(P.MB, ' ').split() == d['i2'].replace(P.ML, '').replace(P.MB, ' ').split()
            blo.append((k, scs, d['modo0'], d['estado'], d['regra'], str(d['cm']), d['ei2'], 'M2=I2' if neutro else 'M2<>I2',
                        'igual_atual_com_marcadores' if d['m2'].replace(P.ML, '').replace(P.MB, ' ').split() == P.sem_comentarios(o['atual']).split() else 'DIFERE', esc(d['m2'])))
res = {'efeito': dict(sorted(ef.items())), 'vr_lexer_real': dict(sorted(vrf.items())),
       'supersede_necessario': {n: {k: sorted(map(list, v)) for k, v in sorted(d.items())} for n, d in sup.items()},
       'supersede_proposto': sorted(SUP), 'omissoes_i2': collections.Counter(x[3] for x in omi)}
T1 = 'conjunto\tsessao\tchave\tmodo_original\testado_pc1r\tregra\tcm\testado_i2\tmotivo_omissao_i2\tc2_r9_atual\tc2_M2\tc2_I2\tsupersede_proposto\tsaida_M2\tsaida_I2\n' + ''.join('\t'.join(x) + '\n' for x in sorted(lin))
T2 = 'chave\tsessao\tvariante\tsupersede\tesperado_vigente\tesperado_proposto\testado_pc1r\tn_deve_sumir\tsegredo\tc2_com_supersede\tc2_sem_supersede\n' + ''.join('\t'.join(x) + '\n' for x in sorted(ds))
T3 = 'objeto\tsessao\tmodo_original\testado_pc1r\tregra\tcm\testado_i2\tM2_vs_I2\tM2_vs_r9_atual\tsaida_M2\n' + ''.join('\t'.join(x) + '\n' for x in sorted(blo))
print(json.dumps(res, ensure_ascii=False, indent=1)); print(T2)
if PREF:
    open(PREF + '-oraculo.tsv', 'w', encoding='utf-8').write(T1); open(PREF + '-deve-sumir.tsv', 'w', encoding='utf-8').write(T2)
    open(PREF + '-blocos.tsv', 'w', encoding='utf-8').write(T3); json.dump(res, open(PREF + '.json', 'w'), ensure_ascii=False, indent=1)

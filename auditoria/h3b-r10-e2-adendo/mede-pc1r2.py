# Remedição (só leitura, PostgreSQL local) da PC-1r REVISADA no oráculo v4 (C2 v5) e nos 4 blocos reais, por EMULAÇÃO
# do ponto de integração (emula_pc1r2.py), sessões on e off, para as duas formas de integração desenhadas:
#   M2 = marcador sem colchetes trocado ANTES da cadeia (cadeia vê o marcador);
#   I2 = cadeia sobre o texto SEM comentários + reinserção dos marcadores (PC1-I2).
# Campos OMITIDO_PC1 -> marcador de omissão; INALTERADO/FORA -> saída atual da R9. Diferente de mede-pc1r.py
# (4c24a72), aqui nada é estimado: a saída vem do motor exato com o modo do original.
# Também: sobreposição dos 7 supersedes propostos (supersede-pc1-proposto.tsv), conferência individual de deve_sumir
# (o supersede não muda deve_sumir; confere-se que o segredo não aparece na saída), e os 3 objetos do bloco 2.
# Uso: E4DIR=... AUD=... python3 -I -B mede-pc1r2.py [prefixo]
import os, sys, csv, json, collections
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI); os.chdir(AQUI)
import emula_pc1r2 as EM, pc1r2_ref as P
H = EM.H
sys.path.insert(0, f"{os.environ['AUD']}/h3b-r10-desenho-v5"); import oraculo_c2_v5 as V5
PREF = sys.argv[1] if len(sys.argv) > 1 else None
esc = lambda s: s.replace('\\', '\\\\').replace('\n', '\\n').replace('\r', '\\r').replace('\t', '\\t')
SUP = {r['chave']: r for r in csv.DictReader(open('supersede-pc1-proposto.tsv', encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE)}
def sobrepoe(o):
    s = SUP.get(o['chave'])
    if not s: return o
    return dict(o, esperado_vigente=s['esperado_proposto'], deve_permanecer_vigente=s['deve_permanecer_proposto'])
def variantes(itens, scs, banco):
    """itens: (chave, campo, coluna, original, modo0, saida_atual). Devolve {chave: (estado, regra, cm, saida_M2, saida_I2)}."""
    pc = {k: P.pc1r2(campo, x) for k, campo, col, x, m0, a in itens}
    msk = [(k, campo, col, x, m0) for k, campo, col, x, m0, a in itens if pc[k][0] == 'MASCARADO_PC1']
    rm2 = EM.roda([(k, campo, col, pc[k][2], m0) for k, campo, col, x, m0 in msk], scs, True, banco=banco) if msk else {}
    ri2 = EM.roda([(k, campo, col, P.sem_comentarios(x), m0) for k, campo, col, x, m0 in msk], scs, True, banco=banco) if msk else {}
    out = {}
    for k, campo, col, x, m0, a in itens:
        e, g, s, cm = pc[k]
        if e == 'OMITIDO_PC1': out[k] = (e, g, cm, P.OM, P.OM, 'OMITIDO_PC1')
        elif e == 'MASCARADO_PC1':
            ei2, si2 = P.reinsere(x, ri2[k]['texto_seguro'])
            out[k] = (e, g, cm, rm2[k]['texto_seguro'], si2, ei2)
        else: out[k] = (e, g, cm, a, a, '-')
    return out
ef = collections.Counter(); lin = []; sup = {'M2': {}, 'I2': {}}; ds = []; blo = []
for scs in ('on', 'off'):
    R = H.so(H.oraculo(scs=scs))
    itens = []
    for o in H.O:
        r = R[('', o['chave'], o['campo'])]
        itens.append((o['chave'], o['campo'], o['coluna'], o['entrada'], r['modo'], r['texto_seguro']))
    alvo = [i for i in itens if P.pc1r2(i[1], i[3])[1] not in ('R1', 'R2')]
    V = variantes(alvo, scs, 't3')
    for k, campo, col, x, m0, a in alvo:
        o = H.OM[k]; e, g, cm, s2, si2, ei2 = V[k]
        ef[f'oraculo/{scs}/{e}/{g}'] += 1
        a9 = V5.avalia(o, a, None, m0, exige_integridade=False)
        res = {}
        for nome, s in (('M2', s2), ('I2', si2)):
            av = V5.avalia(o, s, None, m0, exige_integridade=False)
            avs = V5.avalia(sobrepoe(o), s, None, m0, exige_integridade=False)
            res[nome] = (av, avs)
            if a9[0] and not av[0]: sup[nome].setdefault(k, set()).add((scs, ','.join(av[2])))
            ef[f'oraculo/{scs}/{nome}/c2_{"aprova" if a9[0] else "reprova"}->{"aprova" if av[0] else "reprova"}'] += 1
            if k in SUP: ef[f'oraculo/{scs}/{nome}/com_supersede_{"aprova" if avs[0] else "REPROVA"}'] += 1
            if k in SUP:
                segs = [z for z in (o['deve_sumir_vigente'] or '').split('||') if z]
                ds.append((k, scs, nome, str(len(segs)), 'nenhum segredo na saída' if not any(z in s for z in segs) else 'SEGREDO PRESENTE',
                           'aprova' if avs[0] else 'REPROVA:' + ','.join(avs[2])))
        lin.append(('oraculo', scs, k, m0, e, g, str(cm), ei2, 'aprova' if a9[0] else 'REPROVA',
                    'aprova' if res['M2'][0][0] else 'REPROVA:' + ','.join(res['M2'][0][2]),
                    'aprova' if res['I2'][0][0] else 'REPROVA:' + ','.join(res['I2'][0][2]),
                    'sim' if k in SUP else '-', esc(s2), esc(si2)))
    # blocos reais
    B = H.blocos(scs=scs)
    por = collections.defaultdict(list)
    for r in B:
        campo = r['caminho'].split('.')[-1]
        if P.pc1r2(campo, r['original'])[1] in ('R1', 'R2'): continue
        por[r['bloco']].append((f"B{r['bloco']}:{r['id']}:{r['caminho']}", campo, '', r['original'], r['modo'], r['texto_seguro']))
    for b, it in sorted(por.items()):
        V = variantes(it, scs, 'tpol')
        for k, campo, col, x, m0, a in it:
            e, g, cm, s2, si2, ei2 = V[k]
            ef[f'blocos/{scs}/{e}/{g}'] += 1
            ident_m2 = P.FORMA_DOLAR.findall(s2) == P.FORMA_DOLAR.findall(x) if e == 'MASCARADO_PC1' else None
            neutro = EM.tira_marcadores(s2, P.ML, P.MB).split() == EM.tira_marcadores(si2, P.ML, P.MB).split()
            blo.append((k, scs, m0, e, g, str(cm), ei2, str(ident_m2), 'M2=I2' if neutro else 'M2<>I2',
                        'igual_atual' if s2 == a else ('atual_com_marcadores' if EM.tira_marcadores(s2, P.ML, P.MB).split() == P.sem_comentarios(a).split() else 'DIFERE'),
                        esc(s2)))
res = {'efeito': dict(sorted(ef.items())),
       'supersede_necessario': {n: {k: sorted(map(list, v)) for k, v in sorted(d.items())} for n, d in sup.items()},
       'supersede_proposto': sorted(SUP)}
T1 = 'conjunto\tsessao\tchave\tmodo_original\testado_pc1r\tregra\tcm\testado_i2\tc2_r9_atual\tc2_M2\tc2_I2\tsupersede_proposto\tsaida_M2\tsaida_I2\n' + ''.join('\t'.join(x) + '\n' for x in sorted(lin))
T2 = 'chave\tsessao\tvariante\tn_deve_sumir\tsegredo\tc2_com_supersede\n' + ''.join('\t'.join(x) + '\n' for x in sorted(ds))
T3 = 'objeto\tsessao\tmodo_original\testado_pc1r\tregra\tcm\testado_i2\tdelim_preservado_M2\tM2_vs_I2\tM2_vs_r9_atual\tsaida_M2\n' + ''.join('\t'.join(x) + '\n' for x in sorted(blo))
print(json.dumps(res, ensure_ascii=False, indent=1)); print(T2); print(T3[:4000])
if PREF:
    open(PREF + '-oraculo.tsv', 'w', encoding='utf-8').write(T1); open(PREF + '-deve-sumir.tsv', 'w', encoding='utf-8').write(T2)
    open(PREF + '-blocos.tsv', 'w', encoding='utf-8').write(T3); json.dump(res, open(PREF + '.json', 'w'), ensure_ascii=False, indent=1)

# Ferramenta de DESENHO (só leitura, PostgreSQL local): impacto ESTIMADO da PC-1r (pc1r_ref.py) no oráculo v4 e nos 4
# blocos reais (tpol). NÃO executa a R9 corrigida (não existe): aplica a PC-1r ao ORIGINAL de cada campo, como manda a
# integração especificada (REVISAO2-CONSOLIDADA.md §5), e estima a saída final assim:
#   OMITIDO_PC1   -> marcador de omissão (exato pela especificação: ramo novo de `seguros`);
#   MASCARADO_PC1 -> se a R9 atual deixa o campo intacto: a saída da PC-1r (premissa H-PC1-A: nenhum passo da cadeia
#                    reage ao marcador de comentário; a conferir no protocolo, TA-7); senão: a saída atual da R9 com os
#                    comentários trocados pelo mesmo lexer, se ela for lexável nas duas leituras com os mesmos comentários
#                    do original; senão NAO_ESTIMAVEL;
#   demais        -> saída atual da R9.
# Avalia a estimativa no C2 v5 e lista os registros que precisariam de supersede (aprovam hoje e reprovariam).
# Uso: E4DIR=<auditoria/h3b-r10-e4-desenho de 042cb04> AUD=<auditoria/ de 2e59ed3> PSQL=... python3 -I -B mede-pc1r.py [prefixo]
import os, sys, json, collections
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
import pc1r_ref as P, alin_ref2 as L
E4DIR = os.environ['E4DIR']; AUD = os.environ['AUD']; PREF = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else None
os.chdir(E4DIR); sys.argv = [sys.argv[0], AUD]; sys.path.insert(0, E4DIR)
import motor_r9_e4 as H
sys.path.insert(0, f'{AUD}/h3b-r10-desenho-v5'); import oraculo_c2_v5 as V5
def com(t, m): return [x[1][:2] for x in L.lex(t, m) if x[0] == 'com']
def estima(campo, original, saida_r9):
    est, reg, out = P.pc1r(campo, original)
    if est == 'OMITIDO_PC1': return est, reg, out, 'exata'
    if est != 'MASCARADO_PC1': return est, reg, saida_r9, 'exata'
    if saida_r9 == original: return est, reg, out, 'premissa_H-PC1-A'
    lt = {m: L.lex(saida_r9, m) for m in ('on', 'off')}
    if any(t[0] == 'erro' for m in lt for t in lt[m]) or lt['on'] != lt['off'] or com(saida_r9, 'on') != com(original, 'on'):
        return est, reg, None, 'NAO_ESTIMAVEL'
    return est, reg, ''.join((P.ML if t[1].startswith('--') else P.MB) if t[0] == 'com' else t[1] for t in lt['on']), 'saida_r9_relexada'
ef = collections.Counter(); lin = []; sup = {}
for scs in ('on', 'off'):
    R = H.so(H.oraculo(scs=scs))
    for o in H.O:
        r = R[('', o['chave'], o['campo'])]
        est, reg, out, como = estima(o['campo'], o['entrada'], r['texto_seguro'])
        ef[f'oraculo/{scs}/{est}/{reg}'] += 1
        if est not in ('MASCARADO_PC1', 'OMITIDO_PC1'): continue
        a9 = V5.avalia(o, r['texto_seguro'], None, r['modo'], exige_integridade=False)
        if out is None:
            ef[f'oraculo/{scs}/nao_estimavel'] += 1; lin.append(('oraculo', scs, o['chave'], r['modo'], est, reg, como, 'aprova' if a9[0] else 'REPROVA', '-', '-', o['esperado_vigente'], '-')); continue
        ap = V5.avalia(o, out, None, r['modo'], exige_integridade=False)
        ef[f'oraculo/{scs}/c2_{"aprova" if a9[0] else "reprova"}->{"aprova" if ap[0] else "reprova"}'] += 1
        lin.append(('oraculo', scs, o['chave'], r['modo'], est, reg, como, 'aprova' if a9[0] else 'REPROVA', 'aprova' if ap[0] else 'REPROVA', ','.join(ap[2]) or '-', o['esperado_vigente'], out.replace('\\', '\\\\').replace('\n', '\\n').replace('\r', '\\r').replace('\t', '\\t')))
        if a9[0] and not ap[0]: sup.setdefault(o['chave'], set()).add((scs, ','.join(ap[2]), est, reg))
    for r in H.blocos(scs=scs):
        campo = r['caminho'].split('.')[-1]
        est, reg, out, como = estima(campo, r['original'], r['texto_seguro'])
        ef[f'blocos/{scs}/{est}/{reg}'] += 1
        if est in ('MASCARADO_PC1', 'OMITIDO_PC1'):
            lin.append(('bloco' + r['bloco'], scs, r['id'] + '#' + r['caminho'], r['modo'], est, reg, como, '-', '-', '-', '-', '-'))
res = {'efeito': dict(sorted(ef.items())), 'supersede_necessario': {k: sorted(map(list, v)) for k, v in sorted(sup.items())}}
txt = 'conjunto\tsessao\tchave\tmodo_r9\testado_pc1r\tregra\testimativa\tc2_r9_atual\tc2_estimado\tmotivos\tesperado_vigente\tsaida_estimada (\\n \\r \\t \\\\ escapados)\n' + ''.join('\t'.join(x) + '\n' for x in sorted(lin))
print(txt); print(json.dumps(res, ensure_ascii=False, indent=1))
if PREF:
    open(PREF + '.tsv', 'w', encoding='utf-8').write(txt)
    json.dump(res, open(PREF + '.json', 'w'), ensure_ascii=False, indent=1)

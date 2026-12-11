# Ferramenta de DESENHO (item 5 da revisão 2; só leitura, PostgreSQL local). NÃO altera a R9 nem implementa a correção.
# (1) Mede a R9 ATUAL (motor r9 exato, SHA-256 43502ea5…, pelo harness da E4 rc1) nos 17 casos CM congelados em
#     976429c, sessões standard_conforming_strings on/off: modo, saída, segredo presente; compara com a previsão.
# (2) Simula a política PC-1 (CONGELAMENTO-REVISAO2.md) sobre a saída da R9 e confere o critério congelado: nenhum item
#     de deve_sumir na saída e todo item de deve_permanecer presente (conferência sobre o TEXTO, não sobre o modo).
# (3) Efeito da PC-1 no oráculo v4 (935 registros, C2 v5 sobre a saída R9 e sobre R9+PC-1) e nos 4 blocos reais (tpol).
# Uso: E4DIR=<auditoria/h3b-r10-e4-desenho de 042cb04> AUD=<auditoria/ de 2e59ed3> PSQL=... python3 -I -B mede-comentarios-r9.py [prefixo_saida]
import os, sys, csv, re, collections, json
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
import alin_ref2 as L
E4DIR = os.environ['E4DIR']; AUD = os.environ['AUD']; PREF = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else None
os.chdir(E4DIR); sys.argv = [sys.argv[0], AUD]; sys.path.insert(0, E4DIR)
import motor_r9_e4 as H
sys.path.insert(0, f'{AUD}/h3b-r10-desenho-v5'); import oraculo_c2_v5 as V5
ML = '-- [omitido: comentario]'; MB = '/* [omitido: comentario] */'; OMI = '[omitido: comentario_nao_lexavel]'
def pc1_sql(s):
    """modo sql: E1 nas leituras on e off; erro, divergência de comentários ou bloco aninhado -> campo inteiro omitido."""
    lt = {m: L.lex(s, m) for m in ('on', 'off')}
    if any(t[0] == 'erro' for m in lt for t in lt[m]): return OMI, 'erro_lexico'
    com = {m: [(i, t[1]) for i, t in enumerate(lt[m]) if t[0] == 'com'] for m in lt}
    if com['on'] != com['off'] or [t[1] for t in lt['on']] != [t[1] for t in lt['off']]:
        return OMI, 'leituras_divergem'
    if any(t[1].startswith('/*') and '/*' in t[1][2:] for t in lt['on']): return OMI, 'bloco_aninhado'
    out = ''.join((ML if t[1].startswith('--') else MB) if t[0] == 'com' else t[1] for t in lt['on'])
    return out, ('mascarou' if com['on'] else 'sem_comentario')
def pc1_texto(s):
    """campo SQL rebaixado a texto: sem lexer; -- até o fim da linha; /* até o */ correspondente com aninhamento."""
    out = []; i = 0; n = len(s); mudou = False
    while i < n:
        if s.startswith('--', i):
            j = i
            while j < n and s[j] not in '\n\r': j += 1
            out.append(ML); i = j; mudou = True; continue
        if s.startswith('/*', i):
            d = 0; j = i
            while j < n:
                if s.startswith('/*', j): d += 1; j += 2; continue
                if s.startswith('*/', j):
                    d -= 1; j += 2
                    if d == 0: break
                    continue
                j += 1
            out.append(MB); i = j; mudou = True; continue
        out.append(s[i]); i += 1
    return ''.join(out), ('mascarou' if mudou else 'sem_comentario')
def campo_sql(r):
    return r['modo'] == 'sql' or bool(r.get('motivo'))   # sql, ou campo SQL rebaixado pelo roteador (com motivo)
def pc1(r):
    if r['modo'] == 'sql': return pc1_sql(r['texto_seguro'])
    if campo_sql(r): return pc1_texto(r['texto_seguro'])
    return r['texto_seguro'], 'fora_da_pc1'
def itens(s): return [x for x in (s or '').split('||') if x]
def expande(c): return c.replace('{{NL}}', '\n')
CM = list(csv.DictReader(open(os.path.join(AQUI, 'casos-comentarios-r9.tsv'), encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
assert len(CM) == 17
base = H.OM['T05#r7']
lin = []; tot = collections.Counter()
for scs in ('on', 'off'):
    lst = [dict(base, chave=f'CM@{c["id"]}', entrada=expande(c['entrada'])) for c in CM]
    rs = H.so(H.linhas(H.roda(H.pre(lst) + H.variante(()) + H.FIM, scs)[0]))
    for c in CM:
        r = rs[('', f'CM@{c["id"]}', base['campo'])]
        s9 = r['texto_seguro']; vaza = [x for x in itens(c['deve_sumir']) if x in s9]
        p, como = pc1(r)
        vaza_p = [x for x in itens(c['deve_sumir']) if x in p]; falta_p = [x for x in itens(c['deve_permanecer']) if x not in p]
        prev_ok = r['modo'] == c['previsao_r9_modo'] and ('vaza' if vaza else 'nao_vaza') == c['previsao_r9_atual']
        ok = not vaza_p and not falta_p
        tot['r9_vaza'] += bool(vaza); tot['previsao_' + ('ok' if prev_ok else 'errada')] += 1; tot['pc1_' + ('ok' if ok else 'falha')] += 1
        lin.append((c['id'], scs, r['modo'], r.get('motivo') or '-', s9.replace('\n', '\\n'), ','.join(vaza) or '-',
                    c['previsao_r9_modo'] + '/' + c['previsao_r9_atual'], 'previsao_ok' if prev_ok else 'PREVISAO_ERRADA',
                    como, p.replace('\n', '\\n'), ','.join(vaza_p) or '-', ','.join(falta_p) or '-', 'OK' if ok else 'FALHA'))
# (4) só para os CM em modo sql: camada [9] da E4 emulada (os 38 passos estruturais/PK desligados; E3 não toca em
#     comentário: HIPÓTESE, sem código da E3) e passos que dispararam no R9 completo
NOME = {n: nome for n, nome, d in H.SQLP}
c9 = []
for scs in ('on', 'off'):
    lst = [dict(base, chave=f'CM@{c["id"]}', entrada=expande(c['entrada'])) for c in CM]
    r9 = H.so(H.linhas(H.roda(H.pre(lst) + H.variante(()) + H.FIM, scs)[0]))
    rc = H.so(H.linhas(H.roda(H.pre(lst) + H.variante([n for n, _ in H.REM]) + H.FIM, scs)[0]))
    for c in CM:
        k = ('', f'CM@{c["id"]}', base['campo']); a9, b9 = r9[k], rc[k]
        if a9['modo'] != 'sql': continue
        disp = ','.join(NOME.get(int(x), x) for x in a9['disparos'].split(',') if x) or '-'
        vz = [x for x in itens(c['deve_sumir']) if x in b9['texto_seguro']]
        tot['camada9_vaza'] += bool(vz)
        c9.append((c['id'], scs, disp, b9['texto_seguro'].replace('\n', '\\n'), ','.join(vz) or '-'))
c9txt = 'id\tsessao\tpassos_sql_que_dispararam_no_r9\tsaida_camada9_emulada\tsegredo_na_saida\n' + ''.join('\t'.join(x) + '\n' for x in c9)
print(c9txt)
cab = ('id', 'sessao', 'modo_r9', 'motivo_r9', 'saida_r9', 'segredo_na_saida_r9', 'previsao', 'previsao_confere', 'pc1', 'saida_r9_pc1', 'segredo_pc1', 'deve_permanecer_faltando_pc1', 'criterio_pc1')
txt = '\t'.join(cab) + '\n' + ''.join('\t'.join(x) + '\n' for x in lin)
print(txt); print(dict(tot))
# (3) efeito no oráculo e nos blocos
ef = collections.Counter(); det = []
for scs in ('on', 'off'):
    R = H.so(H.oraculo(scs=scs))
    for o in H.O:
        r = R[('', o['chave'], o['campo'])]; s9 = r['texto_seguro']; p, como = pc1(r)
        ef[f'oraculo/{scs}/{como}'] += 1
        a9 = V5.avalia(o, s9, None, r['modo'], exige_integridade=False); ap = V5.avalia(o, p, None, r['modo'], exige_integridade=False)
        if p != s9:
            ef[f'oraculo/{scs}/saida_muda'] += 1
            ef[f'oraculo/{scs}/c2_{"aprova" if a9[0] else "reprova"}->{"aprova" if ap[0] else "reprova"}'] += 1
            det.append(('oraculo', scs, o['chave'], r['modo'], como, 'aprova' if a9[0] else 'REPROVA', 'aprova' if ap[0] else 'REPROVA', ','.join(ap[2]) or '-', o['esperado_vigente']))
    for r in H.blocos(scs=scs):
        p, como = pc1(r)
        ef[f'blocos/{scs}/{como}'] += 1
        if p != r['texto_seguro']:
            ef[f'blocos/{scs}/saida_muda'] += 1
            det.append(('bloco' + r['bloco'], scs, r['id'] + '#' + r['caminho'], r['modo'], como, '-', '-', '-', '-'))
print(json.dumps(dict(sorted(ef.items())), ensure_ascii=False, indent=1))
dtxt = 'conjunto\tsessao\tchave\tmodo_r9\tpc1\tc2_r9\tc2_r9_pc1\tmotivos_pc1\tesperado_vigente\n' + ''.join('\t'.join(x) + '\n' for x in sorted(det))
print(dtxt)
if PREF:
    open(PREF + '-casos.tsv', 'w', encoding='utf-8').write(txt)
    open(PREF + '-efeito.tsv', 'w', encoding='utf-8').write(dtxt)
    open(PREF + '-camada9.tsv', 'w', encoding='utf-8').write(c9txt)
    json.dump({'casos': dict(tot), 'efeito': dict(sorted(ef.items()))}, open(PREF + '.json', 'w'), ensure_ascii=False, indent=1)
sys.exit(0 if tot['pc1_falha'] == 0 else 1)

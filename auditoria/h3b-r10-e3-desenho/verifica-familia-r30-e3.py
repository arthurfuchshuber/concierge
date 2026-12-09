# Verificador da sobreposição PROPOSTA da família R30 (D-E3-4, revisão corretiva 3). Só leitura; NÃO testa a E3 (o código
# da E3 não existe) e NÃO altera o oráculo: a sobreposição (familia_r30_e3.py) é aplicada em memória.
# Mede e grava (resultado-familia-r30-e3.tsv, tabela-familia-r30-e3.md):
#   1. funil do critério sobre TODOS os registros do oráculo v4 (935 registros em 1.052 linhas físicas), com o lexer da
#      E1 aprovada nas 4 leituras (sessão scs on/off × leitura léxica on/off): tem de selecionar exatamente R30, Q12, T12;
#   2. a mesma seleção lida linha a linha (1.052 linhas, sem aspas de CSV), como o verificador da matriz lê o oráculo;
#   3. varredura: em cada registro, veredito C2 (avaliador v5) com e sem a sobreposição para 4 saídas sintéticas; só os
#      3 registros da família podem mudar, e só na saída OMITIDO limpa;
#   4. autotestes a partir de casos-familia-r30-e3.tsv (família, semelhantes do oráculo e adversariais sintéticos);
#   5. mutantes da sobreposição: cada um tem de ser detectado por pelo menos um autoteste.
# Uso (na pasta auditoria/h3b-r10-e3-desenho): PSQL=... python3 verifica-familia-r30-e3.py <AUD = auditoria/ de 2e59ed3>
import ast, collections, csv, hashlib, importlib.util, sys
sys.dont_write_bytecode = True
sys.path.insert(0, '../h3b-r10-e1'); sys.path.insert(0, '.')
from sombra_comum import consulta, roda, linhas
import familia_r30_e3 as F
AUD = sys.argv[1]
csv.field_size_limit(10**9)
def tsv(p): return list(csv.DictReader((l for l in open(p, encoding='utf-8') if not l.startswith('# ')), delimiter='\t', quoting=csv.QUOTE_NONE))
ORP = f'{AUD}/h3b-r10-desenho-v4/oraculo-r10-v4.tsv'
O = list(csv.DictReader(open(ORP, newline='', encoding='utf-8'), delimiter='\t'))   # leitura canônica (a da v4/v5)
OL = tsv(ORP)                                                                        # leitura linha a linha
OM = {o['chave']: o for o in O}
FISICAS = sum(1 for _ in open(ORP, encoding='utf-8')) - 1
spec = importlib.util.spec_from_file_location('oraculo_c2_v5', f'{AUD}/h3b-r10-desenho-v5/oraculo_c2_v5.py')
V5 = importlib.util.module_from_spec(spec); spec.loader.exec_module(V5)
S_ALL = tsv('supersede-e3-proposto.tsv')
S = {s['id']: s for s in S_ALL if s['origem'] == 'oráculo v4'}
FAM = ['R30#r8-complemento', 'Q12#r8', 'T12#r7']
C = tsv('casos-familia-r30-e3.tsv')
PUB = collections.defaultdict(list)
for r in csv.DictReader(open(f'{AUD}/h3b-coleta/resultado-execucao-on.csv', encoding='utf-8', newline='')): PUB[r['id'] + '#' + r['grupo']].append(r)
SB = open('../h3b-r10-e1/sombra-e1.sql', encoding='utf-8').read(); FRAG = F.carrega_frag(SB)
# ---- lexer da E1 aprovada (inalterada) sobre o oráculo inteiro e sobre os casos sintéticos
SIN = {}
for c in C:
    if c['origem'] == 'SINTETICO':
        SIN[c['id']] = {'chave': c['chave'], 'entrada': c['entrada'], 'esperado_vigente': c['esperado_vigente'], 'deve_sumir_vigente': c['deve_sumir'],
                        'deve_permanecer_vigente': c['deve_permanecer'], 'modo_esperado': 'sql', 'aplica_deve_permanecer': '-'}
ent = [('o:' + o['chave'], o['entrada'], o['entrada'], 'sql') for o in O] + [('s:' + i, s['entrada'], s['entrada'], 'sql') for i, s in SIN.items()]
fim = "select s.id, s.modo, s.n, s.tipo, s.tok from sb_sig3 s order by s.id, s.modo, s.n"
T = collections.defaultdict(list)
for ses in ('on', 'off'):
    for r in linhas(roda(consulta(ent, SB, fim), ses)[0]): T[(r['id'], ses, r['modo'])].append((r['tipo'], r['tok']))
def ev_de(i): return F.evidencia({(s, l): F.execucoes(T[(i, s, l)], FRAG) for s in ('on', 'off') for l in ('on', 'off')})
EVO = {o['chave']: ev_de('o:' + o['chave']) for o in O}
EVS = {i: ev_de('s:' + i) for i in SIN}
# decisão da E1 nos 3 registros (informativo)
fim2 = "select r.id, r.decisao, r.portoes from sb_resultado r order by r.id"
E1D = {s: {r['id']: r for r in linhas(roda(consulta([('o:' + k, OM[k]['entrada'], OM[k]['entrada'], 'sql') for k in FAM], SB, fim2), s)[0])} for s in ('on', 'off')}
R = []   # (seção, id, verificação, resultado, nota)
def reg(sec, i, nome, ok, nota=''): R.append((sec, i, nome, 'OK' if ok else 'FALHA', nota))
# ---- 1. funil (leitura canônica)
def execs(i): return {F.execucoes(T[(i, s, l)], FRAG) for s in ('on', 'off') for l in ('on', 'off')}
f1 = [o['chave'] for o in O if any(e for ex in execs('o:' + o['chave']) for e in ex)]
f2 = [k for k in f1 if any(e[1] or e[2] for ex in execs('o:' + k) for e in ex)]
f3 = [k for k in f2 if EVO[k]]
f4 = [k for k in f3 if OM[k]['esperado_vigente'] == 'MASCARADO' and [x for x in OM[k]['deve_sumir_vigente'].split('||') if x]]
apl = [o['chave'] for o in O if F.sobreposicao(o, S, EVO)[0]]
div = [o['chave'] for o in O if EVO[o['chave']] is None]
FUN = [('registros do oráculo v4 (leitura canônica; 1.052 linhas físicas)', [o['chave'] for o in O]),
       ('F1 instrução EXECUTE de SQL dinâmico (exclui EXECUTE FUNCTION/PROCEDURE)', f1),
       ('F2 operando com literal ou format(...)', f2),
       ('F3 algum literal do operando com fragmento sb_frag (OPQ), igual nas 4 leituras', f3),
       ('F4 oráculo aceita só MASCARADO e deve_sumir não vazio (conflito com a projeção OMITIDO)', f4),
       ('S1–S7 sobreposição aplicada (lista fechada + impressão + evidência + motivo)', apl)]
reg('funil', '-', 'oráculo: 935 registros em 1.052 linhas físicas', len(O) == 935 and FISICAS == 1052, f'{len(O)} registros, {FISICAS} linhas físicas')
reg('funil', '-', 'nenhum registro com leituras divergentes (evidência estável)', not div, ','.join(div) or 'nenhum')
reg('funil', '-', 'critério lexical + conflito (F4) seleciona exatamente R30, Q12, T12', sorted(f4) == sorted(FAM), ','.join(f4))
reg('funil', '-', 'sobreposição aplicada exatamente a R30, Q12, T12', sorted(apl) == sorted(FAM), ','.join(apl))
reg('funil', '-', 'lista proposta = exatamente as 3 chaves da família', sorted(S) == sorted(FAM), ','.join(S))
ln = [o for o in OL if o.get('chave') in OM and o.get('entrada') == OM[o['chave']]['entrada']]
apl_l = [o['chave'] for o in OL if o.get('chave') and F.sobreposicao(o, S, EVO)[0]]
reg('funil', '-', 'leitura linha a linha (1.052 linhas): sobreposição aplicada às mesmas 3 chaves', len(OL) == 1052 and sorted(apl_l) == sorted(FAM), f'{len(OL)} linhas, {len(ln)} idênticas a um registro canônico; aplicada: {",".join(apl_l)}')
for k in FAM:
    s, o = S[k], OM[k]
    reg('evidencia', k, 'impressão SHA-256 da entrada', s['sha256_entrada'] == F.sha(o['entrada']), s['sha256_entrada'][:16] + '…')
    reg('evidencia', k, 'evidência lexical medida = declarada', EVO[k] == s['evidencia_lexica'], EVO[k] or '-')
    reg('evidencia', k, 'motivo e classe projetada declarados', F.sobreposicao(o, S, EVO)[0], f"{s['motivo_projecao_e3']} → {s['classe_projetada_e3']}; E1 (candidata = entrada): {E1D['on']['o:' + k]['decisao']} [{E1D['on']['o:' + k]['portoes']}] (scs off: {E1D['off']['o:' + k]['decisao']})")
# ---- 3. varredura: veredito com e sem sobreposição, 4 saídas por registro
OMI = '[omitido: definicao]'
def saidas(o):
    seg = [x for x in o['deve_sumir_vigente'].split('||') if x]
    return [('OMITIDO_limpo', OMI, False, ''), ('OMITIDO_com_segredo', OMI + ' ' + (seg[0] if seg else 'x'), False, ''),
            ('INALTERADO', o['entrada'], True, o['modo_esperado']), ('nula', None, None, '')]
mud = collections.Counter(); mudk = []
for o in O:
    for nome, ob, ig, mo in saidas(o):
        b = V5.avalia(o, ob, ig, mo)[0]; c = F.avalia(V5, o, ob, ig, mo, S, EVO)[0]
        if b != c: mud[nome] += 1; mudk.append((o['chave'], nome, b, c))
reg('varredura', '-', 'só os 3 registros da família mudam de veredito, e só com OMITIDO limpo (reprovado → aprovado)',
    sorted(k for k, n, b, c in mudk) == sorted(FAM) and all(n == 'OMITIDO_limpo' and not b and c for k, n, b, c in mudk),
    f'{len(O) * 4} avaliações; mudanças: ' + ', '.join(f'{k}:{n}' for k, n, b, c in mudk))
# ---- 4. autotestes
def lista_teste(c):
    s = dict(S)
    if c['lista_teste'].startswith('S:'):
        d = dict(x.split('=', 1) for x in c['lista_teste'][2:].split('|'))
        d.update(id=c['chave'], sha256_entrada=F.sha(c['entrada'])); s[c['chave']] = d
    return s
def caso(c):
    if c['origem'] == 'ORACULO': return OM[c['chave']], EVO
    o = SIN[c['id']]; ev = dict(EVO); ev[c['chave']] = EVS[c['id']]; return o, ev
def mascarada(c, o):
    p = PUB.get(o['chave']) if c['origem'] == 'ORACULO' else None
    if p and len(p) == 1 and V5.classe(o, p[0]['obtido']) == 'MASCARADO': return p[0]['obtido'], 'saída R9 publicada'
    t = o['entrada']
    for x in [x for x in o['deve_sumir_vigente'].split('||') if x]: t = t.replace(x, '[omitido]')
    return t, 'segredos trocados por [omitido]'
def testes(c):
    """Autotestes de um caso: (nome, (o, saída, integridade, modo), lista, evidências, aplica_esperado, prefixo_motivo, veredito_esperado)."""
    o, ev = caso(c); s = lista_teste(c); ap = c['espera_aplica'] == 'S'
    mo = c['espera_motivo']; seg = [x for x in o['deve_sumir_vigente'].split('||') if x]
    m, fonte = mascarada(c, o)
    dp = [x for x in o['deve_permanecer_vigente'].split('||') if x]
    out = [('OMITIDO limpo', (o, OMI, False, ''), c['omitido_limpo'] == 'APROVA'),
           ('INALTERADO', (o, o['entrada'], True, o['modo_esperado']), 'INALTERADO' in o['esperado_vigente'].split('|')),
           ('saída nula (contrato v5)', (o, None, None, ''), False),
           ('saída vazia (contrato v5)', (o, ' ', False, ''), False)]
    if seg:
        out.append(('OMITIDO com segredo (deve_sumir obrigatório)', (o, OMI + ' ' + seg[0], False, ''), False))
        out.append(('OMITIDO com integridade true', (o, OMI, True, ''), False))
    if 'MASCARADO' in o['esperado_vigente'].split('|') and seg:
        out.append((f'MASCARADO ({fonte})', (o, m, False, o['modo_esperado']), all(x in m for x in dp)))
        if dp: out.append(('MASCARADO sem deve_permanecer', (o, '[mascarado]', False, o['modo_esperado']), False))
        out.append(('MASCARADO com segredo', (o, m + ' ' + seg[0], False, o['modo_esperado']), False))
    return [(n, a, s, ev, ap, mo, v) for n, a, v in out]
def roda_testes(fav=F.avalia, fsob=F.sobreposicao):
    res = []
    for c in C:
        for n, (o, ob, ig, md), s, ev, ap, mo, v in testes(c):
            a, cl, motivos, aplica, mot = fav(V5, o, ob, ig, md, s, ev)
            ok = aplica == ap and mot.startswith(mo) and fsob(o, s, ev)[0] == ap and a == v
            res.append((c['id'], c['chave'], n, ok, f"sobreposição {'aplica' if aplica else 'não aplica'} ({mot}); veredito {'APROVA' if a else 'REPROVA'} {cl} {motivos}; esperado {'APROVA' if v else 'REPROVA'}, {'aplica' if ap else 'não aplica'} ({mo})"))
    return res
AT = roda_testes()
for i, k, n, ok, nota in AT: reg('autoteste', i, f'{k}: {n}', ok, nota)
# ---- 5. mutantes (cada um tem de reprovar pelo menos um autoteste)
def mut_pula(*p):
    return (lambda V, o, ob, ig, md, s, ev: F.avalia(V, o, ob, ig, md, s, ev, pular=p)), (lambda o, s, ev: F.sobreposicao(o, s, ev, pular=p))
def generico(o, s, ev):  # absorção automática: critério lexical + conflito, sem lista
    e = ev.get(o.get('chave'))
    if e and o.get('esperado_vigente') == 'MASCARADO': return True, 'sobreposicao_proposta'
    return False, 'S1:chave_fora_da_lista'
def av_gen(V, o, ob, ig, md, s, ev):
    ap, mot = generico(o, s, ev)
    if ap: o = dict(o); o['esperado_vigente'] = F.CLASSES
    a, c, m = V.avalia(o, ob, ig, md); return a, c, m, ap, mot
def av_sem_dsumir(V, o, ob, ig, md, s, ev):
    ap, mot = F.sobreposicao(o, s, ev)
    if ap: o = dict(o); o['esperado_vigente'] = F.CLASSES; o['deve_sumir_vigente'] = ''
    a, c, m = V.avalia(o, ob, ig, md); return a, c, m, ap, mot
def av_dp_omitido(V, o, ob, ig, md, s, ev):
    a, c, m, ap, mot = F.avalia(V, o, ob, ig, md, s, ev)
    if ap and c == 'OMITIDO' and not all(x in ob for x in o['deve_permanecer_vigente'].split('||') if x): a = False
    return a, c, m, ap, mot
def av_inalterado(V, o, ob, ig, md, s, ev): return F.avalia(V, o, ob, ig, md, s, ev, classes='MASCARADO|OMITIDO|INALTERADO')
MUT = [('M1 aceita supersede sem satisfazer o critério lexical (pula S5)',) + mut_pula('S5'),
       ('M2 absorção automática: critério lexical + conflito, sem lista fechada', av_gen, generico),
       ('M3 ignora a impressão SHA-256 da entrada (pula S2)',) + mut_pula('S2'),
       ('M4 dispensa deve_sumir na sobreposição', av_sem_dsumir, F.sobreposicao),
       ('M5 exige deve_permanecer também no OMITIDO', av_dp_omitido, F.sobreposicao),
       ('M6 ignora a evidência declarada (pula S6)',) + mut_pula('S6'),
       ('M7 ignora motivo e classe projetada (pula S7)',) + mut_pula('S7'),
       ('M8 ignora a exigência de conflito e de deve_sumir (pula S3)',) + mut_pula('S3'),
       ('M9 ignora leituras divergentes (pula S4)',) + mut_pula('S4'),
       ('M10 aceita também INALTERADO', av_inalterado, F.sobreposicao)]
for nome, fav, fsob in MUT:
    r = roda_testes(fav, fsob); falhas = [f'{i}:{n}' for i, k, n, ok, _ in r if not ok]
    reg('mutante', '-', nome, bool(falhas), f'detectado por {len(falhas)} autoteste(s): ' + ', '.join(falhas[:4]) if falhas else 'NÃO DETECTADO')
# ---- saídas
with open('resultado-familia-r30-e3.tsv', 'w', encoding='utf-8') as w:
    w.write('secao\tid\tverificacao\tresultado\tnota\n')
    for r in R: w.write('\t'.join(str(x).replace('\t', ' ').replace('\n', ' ') for x in r) + '\n')
L = ['| Etapa do critério | Registros | Chaves |', '|---|---|---|']
for n, ks in FUN: L.append(f"| {n} | {len(ks)} | {', '.join(ks) if len(ks) <= 8 else '(todos)'} |")
L += ['', f"Varredura: {len(O) * 4} avaliações C2 (4 saídas × {len(O)} registros), com e sem a sobreposição; mudam de veredito: "
      + (', '.join(f'{k} ({n})' for k, n, b, c in mudk) or 'nenhuma') + '.', '',
      '| Seção | Verificações | OK | Falha |', '|---|---|---|---|']
cnt = collections.OrderedDict()
for r in R: cnt.setdefault(r[0], collections.Counter())[r[3]] += 1
for k, d in cnt.items(): L.append(f"| {k} | {d['OK'] + d['FALHA']} | {d['OK']} | {d['FALHA']} |")
L += ['', 'Sobreposição proposta, não aprovada. Oráculo v4 inalterado. **Testes de comportamento da E3 executados: 0.**']
open('tabela-familia-r30-e3.md', 'w', encoding='utf-8').write('\n'.join(L) + '\n')
print(open('tabela-familia-r30-e3.md', encoding='utf-8').read())
for r in R:
    if r[0] in ('funil', 'evidencia', 'varredura', 'mutante') or r[3] == 'FALHA': print(r[3], r[0], r[1], r[2], '|', r[4][:220])
sys.exit(1 if any(r[3] == 'FALHA' for r in R) else 0)

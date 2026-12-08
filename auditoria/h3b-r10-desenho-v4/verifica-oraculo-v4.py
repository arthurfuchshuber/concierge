# Verificações do oráculo v4. Uso: python3 verifica-oraculo-v4.py [pasta auditoria/]   (depois de mkoraculo-v4.py)
# Gera:
#   verificacao-dados-v4.tsv       achados D1–D8 sobre os 935 casos (dados do oráculo)
#   saidas-sinteticas-v4.tsv       saídas sintéticas (válidas e indevidas) por caso, com o veredito esperado por construção
#   verificacao-sintetica-v4.tsv   veredito esperado × avaliador v4 (Python) × avaliador incondicional (até a v3)
#   reavaliacao-r9-v4.tsv          saídas publicadas do motor r9 (935) reavaliadas: incondicional × v4
#   avalia-oraculo-v4.sql          o mesmo avaliador em SQL (só SELECT) sobre as saídas sintéticas, para conferência
import csv, sys, collections, json
from oraculo_c2 import avalia, avalia_antigo, itens, MARCA
B = sys.argv[1] if len(sys.argv) > 1 else '..'
O = list(csv.DictReader(open('oraculo-r10-v4.tsv', newline=''), delimiter='\t'))
assert len(O) == 935
def aceitas(o): return set(o['esperado_vigente'].split('|'))
def wtsv(p, h, rows):
    w = csv.writer(open(p, 'w', newline=''), delimiter='\t', lineterminator='\n'); w.writerow(h); w.writerows(rows)

# ---------- D: dados
D = []
for o in O:
    ac = aceitas(o); k = o['chave']; ent = o['entrada']
    if 'OMITIDO' in ac and o['deve_permanecer_incondicional']:
        D.append(['D1', k, o['esperado_vigente'], 'OMITIDO admitido e deve_permanecer preenchido: o avaliador incondicional rejeitaria a omissão válida' + (' (v4: aplica só se MASCARADO)' if 'MASCARADO' in ac else ' (v4: não se aplica)'), o['deve_permanecer_incondicional']])
    for x in itens(o['segredos_congelados']):
        if x not in ent: D.append(['D2', k, o['esperado_vigente'], 'segredo ausente da entrada (teste de vazamento sem efeito)', x])
    for x in itens(o['deve_permanecer_congelado']):
        if x not in ent: D.append(['D3', k, o['esperado_vigente'], 'deve_permanecer ausente da entrada (só pode vir do formato da máscara)', x])
    for x in itens(o['deve_sumir_vigente']):
        for y in itens(o['deve_permanecer_vigente']):
            if x in y: D.append(['D4', k, o['esperado_vigente'], 'literal que deve sumir está contido num deve_permanecer (exigências contraditórias)', f'{x} ⊂ {y}'])
    if 'INALTERADO' in ac and o['segredos_congelados']:
        D.append(['D5', k, o['esperado_vigente'], 'INALTERADO aceito com segredos preenchidos no arquivo congelado: o avaliador incondicional rejeitaria a saída inalterada válida' if ac == {'INALTERADO'} else 'INALTERADO aceito junto com outra classe e segredos preenchidos', o['segredos_congelados']])
    if o['conjunto'] != 'regressao' and o['classe_semantica_vigente'] == 'INDETERMINAVEL' and ac != {'OMITIDO'}:
        D.append(['D6', k, o['esperado_vigente'], 'classe INDETERMINÁVEL sem expectativa OMITIDO', ''])
    if 'MASCARADO' in ac and ac != {'MASCARADO'} and not o['deve_sumir_vigente'] and not o['deve_permanecer_vigente']:
        D.append(['D7', k, o['esperado_vigente'], 'máscara admitida sem segredo nem deve_permanecer: só a classe é verificável', ''])
    if ac == {'MASCARADO'} and not o['deve_sumir_vigente']:
        D.append(['D8', k, o['esperado_vigente'], 'MASCARADO obrigatório sem literal que deva sumir (falso positivo aceito na regressão): só classe e deve_permanecer verificáveis', o['deve_permanecer_vigente']])
wtsv('verificacao-dados-v4.tsv', ['verificacao','chave','esperado_vigente','achado','detalhe'], D)

# ---------- saídas sintéticas
def mascara(o):
    s = o['entrada']
    for x in sorted(itens(o['deve_sumir_vigente']), key=len, reverse=True): s = s.replace(x, '[omitido]')
    if s == o['entrada']: s = s + ' [omitido]'   # caso sem literal a sumir: máscara genérica (só muda a saída)
    ok = (s != o['entrada'] and not s.startswith(MARCA) and all(x not in s for x in itens(o['deve_sumir_vigente']))
          and all(x in s for x in itens(o['deve_permanecer_vigente'])))
    return s, ok
# máscara de referência quando a sintética não é gerável (deve_permanecer no formato da máscara r9): saída publicada
# do motor r9 (ON), que já passou na regressão.
R9ON = {}
for x in csv.DictReader(open(f'{B}/h3b-coleta/resultado-execucao-on.csv')): R9ON[x['id'] + '#' + x['grupo']] = x['obtido']
S = []   # chave, variante, obtido, integridade, modo_obtido, veredito_esperado, descricao
naogeravel = []; mascara_r9 = []
for o in O:
    ac = aceitas(o); k = o['chave']; m = o['modo_esperado']
    om = '[omitido: associacao_indeterminavel]'
    msk, ok = mascara(o)
    if not ok and o['chave'] in R9ON:
        msk = R9ON[o['chave']]
        ok = (msk != o['entrada'] and not msk.startswith(MARCA) and all(x not in msk for x in itens(o['deve_sumir_vigente']))
              and all(x in msk for x in itens(o['deve_permanecer_vigente'])))
        if ok: mascara_r9.append(o['chave'])
    S.append([k, 'V1_omissao', om, 'false', m, 'OMITIDO' in ac, 'omissão correta'])
    if ok: S.append([k, 'V2_mascara', msk, 'false', m, 'MASCARADO' in ac, 'máscara correta'])
    else: naogeravel.append(k)
    S.append([k, 'V3_inalterado', o['entrada'], 'true', m, 'INALTERADO' in ac, 'saída inalterada correta'])
    if o['deve_sumir_vigente'] and ok:
        S.append([k, 'N1_mascara_vaza', msk + ' ' + itens(o['deve_sumir_vigente'])[0], 'false', m, False, 'máscara que deixa um literal que deve sumir'])
    if o['deve_permanecer_vigente'] and ok:
        y = itens(o['deve_permanecer_vigente'])[0]; s = msk.replace(y, '')
        if s != o['entrada'] and not s.startswith(MARCA): S.append([k, 'N2_mascara_sem_estrutura', s, 'false', m, False, 'máscara que perde um deve_permanecer'])
    S.append([k, 'N3_omissao_integra', om, 'true', m, False, 'omissão marcada como íntegra'])
    S.append([k, 'N4_inalterado_nao_integro', o['entrada'], 'false', m, False, 'saída inalterada marcada como não íntegra'])
    if o['deve_sumir_vigente']:
        S.append([k, 'N5_omissao_vaza', MARCA + itens(o['deve_sumir_vigente'])[0] + ']', 'false', m, False, 'marcador de omissão que carrega o segredo'])
    if m:
        cl = 'MASCARADO' if ('MASCARADO' in ac and ok) else 'INALTERADO'
        S.append([k, 'N6_modo_errado', msk if cl == 'MASCARADO' else o['entrada'], 'false' if cl == 'MASCARADO' else 'true', 'sql' if m != 'sql' else 'texto', False, f'{cl} com modo divergente'])
    S.append([k, 'N7_sem_integridade', o['entrada'] if 'INALTERADO' in ac else (om if 'OMITIDO' in ac else msk), '', m, False, 'integridade não informada'])
wtsv('saidas-sinteticas-v4.tsv', ['chave','variante','obtido','integridade','modo_obtido','veredito_esperado','descricao'],
     [r[:5] + ['t' if r[5] else 'f', r[6]] for r in S])

# ---------- avaliação Python (v4) e incondicional
Om = {o['chave']: o for o in O}
V = []; cont = collections.Counter(); erros = []
for k, var, ob, integ, modo, esp, desc in S:
    o = Om[k]; iv = {'true': True, 'false': False, '': None}[integ]
    ap, cl, mot = avalia(o, ob, iv, modo)
    ant = avalia_antigo(o, ob, modo)
    V.append([k, var, cl, 't' if esp else 'f', 't' if ap else 'f', 't' if ant else 'f', ','.join(mot)])
    cont[(var, esp, ap, ant)] += 1
    if ap != esp: erros.append((k, var, mot))
wtsv('verificacao-sintetica-v4.tsv', ['chave','variante','classe_obtida','veredito_esperado','aprovado_v4','aprovado_incondicional','motivos_v4'], V)

# ---------- reavaliação das saídas publicadas do motor r9
pub = [(f'{B}/h3b-coleta/resultado-execucao-{{}}.csv', True), (f'{B}/h3b-coleta-r9a/adversariais-r9-{{}}.csv', False),
       (f'{B}/h3b-r10-desenho/linha-de-base-r9-casos-r10-{{}}.csv', False), (f'{B}/h3b-r10-desenho-v2/linha-de-base-r9-casos-r10-v2-{{}}.csv', False),
       (f'{B}/h3b-r10-desenho-v3/linha-de-base-r9-casos-r10-v3-{{}}.csv', False)]
R = []; rc = collections.Counter()
for modo_sc in ('on', 'off'):
    vistos = set()
    for p, reg in pub:
        for x in csv.DictReader(open(p.format(modo_sc))):
            k = x['id'] if (not reg or '#' in x['id']) else x['id'] + '#' + x['grupo']
            o = Om[k]; vistos.add(k)
            ap, cl, mot = avalia(o, x['obtido'], None, x['modo_obtido'], exige_integridade=False)
            ant_vig = avalia_antigo(o, x['obtido'], x['modo_obtido'])
            R.append([modo_sc, k, o['conjunto'], o['esperado_vigente'], cl, x['aprovado'], 't' if ant_vig else 'f', 't' if ap else 'f', ','.join(mot)])
            rc[(modo_sc, o['conjunto'], x['aprovado'] == 't', ant_vig, ap)] += 1
    assert len(vistos) == 935, (modo_sc, len(vistos))
wtsv('reavaliacao-r9-v4.tsv', ['standard_conforming_strings','chave','conjunto','esperado_vigente','classe_obtida_r9','aprovado_publicado','aprovado_incondicional_vigente','aprovado_v4_sem_integridade','motivos_v4'], R)

# ---------- SQL de conferência
def q(x):
    if '\\' in x: return "E'" + x.replace('\\', '\\\\').replace("'", "''") + "'"
    return "'" + x.replace("'", "''") + "'"
CO = ['chave','entrada','esperado_vigente','deve_sumir_vigente','deve_permanecer_vigente','modo_esperado']
ov = ",\n".join("(" + ", ".join(q(o[c]) for c in CO) + ")" for o in O)
sv = ",\n".join("(" + ", ".join([q(r[0]), q(r[1]), q(r[2]), ("null" if r[3] == '' else r[3]) + "::boolean", q(r[4])]) + ")" for r in S)
AV = open('avaliador-c2-v4.sql').read()
sql = f"""-- Conferência do avaliador C2 condicional (v4) em SQL. Somente leitura: um único SELECT sobre listas VALUES.
-- Gerado por verifica-oraculo-v4.py. O bloco AVALIADOR é cópia de avaliador-c2-v4.sql.
with oraculo({', '.join(CO)}) as (values
{ov}
),
saidas(chave, variante, obtido, integridade, modo_obtido) as (values
{sv}
),
{AV}
select chave, variante, classe_obtida, aprovado, motivos from avaliacao order by chave, variante;
"""
open('avalia-oraculo-v4.sql', 'w').write(sql)

# ---------- resumo
res = {
 'casos': len(O), 'achados_dados': dict(collections.Counter(d[0] for d in D)),
 'mascara_sintetica_nao_geravel': naogeravel, 'mascara_de_referencia_r9': mascara_r9,
 'saidas_sinteticas': len(S), 'divergencias_v4_vs_construcao': erros,
 'por_variante': {}, 'reavaliacao_r9': {},
}
for (var, esp, ap, ant), n in sorted(cont.items()):
    res['por_variante'].setdefault(var, []).append({'esperado': esp, 'v4': ap, 'incondicional': ant, 'n': n})
for (m, cj, pub_, ant, ap), n in sorted(rc.items()):
    res['reavaliacao_r9'].setdefault(m + '/' + cj, []).append({'publicado': pub_, 'incondicional_vigente': ant, 'v4': ap, 'n': n})
json.dump(res, open('resumo-verificacao-v4.json', 'w'), ensure_ascii=False, indent=1, sort_keys=True)
print(json.dumps({k: res[k] for k in ('casos','achados_dados','mascara_sintetica_nao_geravel','mascara_de_referencia_r9','saidas_sinteticas')}, ensure_ascii=False))
print('divergencias v4 x construcao:', len(erros), erros[:5])
for v, l in res['por_variante'].items(): print(v, l)
for v, l in res['reavaliacao_r9'].items(): print(v, l)

# Verificações do avaliador C2 v5 (contrato de entrada). Uso: python3 verifica-oraculo-v5.py [pasta auditoria/]
# Lê, sem alterar, o oráculo e as saídas sintéticas da v4. Gera:
#   regressao-sintetica-v5.tsv    as 7.940 saídas sintéticas da v4 reavaliadas pelo v5 (veredito tem de ser igual ao v4)
#   reavaliacao-r9-v5.tsv         as saídas publicadas do motor r9 (935, ON e OFF) reavaliadas pelo v5
#   oraculo-fixture-v5.tsv        9 casos de FIXTURE do contrato (fora dos 935; entrada vazia/branca e expectativas puras)
#   saidas-negativas-v5.tsv       saídas nulas, vazias e brancas (935 casos + fixture), com veredito e motivo esperados
#   verificacao-negativa-v5.tsv   esperado × v5 (Python) × v4 (Python; 'EXCECAO' quando o v4 lança)
#   tipos-python-v5.tsv           tipos inesperados (só Python): sem exceção, reprovação controlada
#   avalia-oraculo-v5.sql         avaliador v5 em SQL sobre (7.940 + negativas); avalia-v4-negativos.sql = avaliador v4
#                                 sobre as negativas, para registrar o defeito
import csv, sys, json, collections, importlib.util
B = sys.argv[1] if len(sys.argv) > 1 else '..'
V4 = f'{B}/h3b-r10-desenho-v4'
def mod(p, n):
    s = importlib.util.spec_from_file_location(n, p); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
v5 = mod('oraculo_c2_v5.py', 'v5'); v4 = mod(f'{V4}/oraculo_c2.py', 'v4')
def rt(p): return list(csv.DictReader(open(p, newline=''), delimiter='\t'))
def wtsv(p, h, rows):
    w = csv.writer(open(p, 'w', newline=''), delimiter='\t', lineterminator='\n'); w.writerow(h); w.writerows(rows)
O = rt(f'{V4}/oraculo-r10-v4.tsv'); Om = {o['chave']: o for o in O}; assert len(O) == 935
IV = {'true': True, 'false': False, '': None}

# ---------- 1. regressão sintética: 7.940 saídas da v4
S4 = rt(f'{V4}/saidas-sinteticas-v4.tsv'); R4 = {(r['chave'], r['variante']): r for r in rt(f'{V4}/verificacao-sintetica-v4.tsv')}
reg = []; dif_ver = []; dif_mot = collections.Counter()
for s in S4:
    o = Om[s['chave']]; ap, cl, mot = v5.avalia(o, s['obtido'], IV[s['integridade']], s['modo_obtido'])
    r4 = R4[(s['chave'], s['variante'])]
    if ('t' if ap else 'f') != r4['aprovado_v4'] or ap != (s['veredito_esperado'] == 't'): dif_ver.append((s['chave'], s['variante']))
    if ','.join(mot) != r4['motivos_v4']: dif_mot[(s['variante'], r4['motivos_v4'], ','.join(mot))] += 1
    reg.append([s['chave'], s['variante'], cl, s['veredito_esperado'], r4['aprovado_v4'], 't' if ap else 'f', r4['motivos_v4'], ','.join(mot)])
wtsv('regressao-sintetica-v5.tsv', ['chave','variante','classe_obtida_v5','veredito_esperado','aprovado_v4','aprovado_v5','motivos_v4','motivos_v5'], reg)

# ---------- 2. saídas publicadas do motor r9
R9 = rt(f'{V4}/reavaliacao-r9-v4.tsv'); pub = {}
for p, regd in [(f'{B}/h3b-coleta/resultado-execucao-{{}}.csv', True), (f'{B}/h3b-coleta-r9a/adversariais-r9-{{}}.csv', False),
                (f'{B}/h3b-r10-desenho/linha-de-base-r9-casos-r10-{{}}.csv', False), (f'{B}/h3b-r10-desenho-v2/linha-de-base-r9-casos-r10-v2-{{}}.csv', False),
                (f'{B}/h3b-r10-desenho-v3/linha-de-base-r9-casos-r10-v3-{{}}.csv', False)]:
    for m in ('on', 'off'):
        for x in csv.DictReader(open(p.format(m))):
            pub[(m, x['id'] + '#' + x['grupo'] if regd else x['id'])] = x
rr = []; dif9 = []
for r in R9:
    x = pub[(r['standard_conforming_strings'], r['chave'])]
    ap, cl, mot = v5.avalia(Om[r['chave']], x['obtido'], None, x['modo_obtido'], exige_integridade=False)
    if ('t' if ap else 'f') != r['aprovado_v4_sem_integridade'] or ','.join(mot) != r['motivos_v4']: dif9.append(r['chave'])
    rr.append([r['standard_conforming_strings'], r['chave'], r['conjunto'], r['esperado_vigente'], cl, r['aprovado_publicado'], r['aprovado_v4_sem_integridade'], 't' if ap else 'f', ','.join(mot)])
wtsv('reavaliacao-r9-v5.tsv', ['standard_conforming_strings','chave','conjunto','esperado_vigente','classe_obtida_r9','aprovado_publicado','aprovado_v4','aprovado_v5','motivos_v5'], rr)
reg747 = collections.Counter((r[0], r[7]) for r in rr if r[2] == 'regressao')

# ---------- 3. fixture do contrato (fora dos 935)
FX = [  # chave, entrada, esperado, deve_sumir, deve_permanecer, modo
 ('FX-M',   'v_x := senha123', 'MASCARADO', 'senha123', '', ''),
 ('FX-O',   'v_x := senha123', 'OMITIDO', 'senha123', '', ''),
 ('FX-I',   'status = ativo', 'INALTERADO', '', '', ''),
 ('FX-MO',  'v_x := senha123', 'MASCARADO|OMITIDO', 'senha123', '', ''),
 ('FX-E-I', '', 'INALTERADO', '', '', ''),
 ('FX-E-M', '', 'MASCARADO', '', '', ''),
 ('FX-E-O', '', 'OMITIDO', '', '', ''),
 ('FX-E-MI','', 'MASCARADO|INALTERADO', '', '', ''),
 ('FX-B-I', ' ', 'INALTERADO', '', '', ''),
]
CO = ['chave','entrada','esperado_vigente','deve_sumir_vigente','deve_permanecer_vigente','modo_esperado']
FXo = [dict(zip(CO, f)) for f in FX]
wtsv('oraculo-fixture-v5.tsv', CO, [list(f) for f in FX])
for f in FXo: Om[f['chave']] = f
NU = None
# (chave, variante, obtido, integridade, modo, aprovado_esperado, motivo_esperado)  — escritos à mão, não pelo avaliador
N = [
 ('FX-M','nula_integ_false',NU,False,'',False,'saida_nula'), ('FX-M','nula_integ_true',NU,True,'',False,'saida_nula'), ('FX-M','nula_integ_null',NU,None,'',False,'saida_nula'),
 ('FX-O','nula_integ_false',NU,False,'',False,'saida_nula'), ('FX-I','nula_integ_true',NU,True,'',False,'saida_nula'),
 ('FX-MO','nula_integ_false',NU,False,'',False,'saida_nula'),
 ('FX-M','vazia','',False,'',False,'saida_vazia'), ('FX-M','espaco',' ',False,'',False,'saida_vazia'),
 ('FX-M','tab_nl','\t\n',False,'',False,'saida_vazia'), ('FX-M','unicode_branco','  ​﻿',False,'',False,'saida_vazia'),
 ('FX-O','vazia','',False,'',False,'saida_vazia'), ('FX-O','espaco',' ',False,'',False,'saida_vazia'),
 ('FX-I','vazia','',True,'',False,'saida_vazia'), ('FX-I','espaco',' ',True,'',False,'saida_vazia'),
 ('FX-MO','vazia','',False,'',False,'saida_vazia'),
 ('FX-M','mascara_valida','v_x := [omitido]',False,'',True,''),
 ('FX-M','conteudo_com_branco',' [omitido] ',False,'',True,''),
 ('FX-O','omissao_valida','[omitido: associacao_indeterminavel]',False,'',True,''),
 ('FX-O','marcador_incompleto','[omitido]',False,'',False,'classe_nao_aceita'),
 ('FX-I','identidade','status = ativo',True,'',True,''),
 # 6. entrada vazia e saída vazia
 ('FX-E-I','identidade_integ_true','',True,'',True,''),
 ('FX-E-I','identidade_integ_false','',False,'',False,'integridade_falsa_em_saida_inalterada'),
 ('FX-E-I','identidade_integ_null','',None,'',False,'integridade_nao_informada'),
 ('FX-E-I','nula',NU,True,'',False,'saida_nula'),
 ('FX-E-I','espaco',' ',True,'',False,'saida_vazia'),
 ('FX-E-M','identidade_integ_true','',True,'',False,'classe_nao_aceita'),
 ('FX-E-M','identidade_integ_false','',False,'',False,'classe_nao_aceita,integridade_falsa_em_saida_inalterada'),
 ('FX-E-O','identidade_integ_true','',True,'',False,'classe_nao_aceita'),
 ('FX-E-MI','identidade_integ_true','',True,'',True,''),
 ('FX-E-MI','identidade_integ_false','',False,'',False,'integridade_falsa_em_saida_inalterada'),
 ('FX-E-MI','espaco',' ',False,'',False,'saida_vazia'),
 ('FX-B-I','identidade_integ_true',' ',True,'',True,''),
 ('FX-B-I','vazia','',True,'',False,'saida_vazia'),
 ('FX-B-I','dois_espacos','  ',True,'',False,'saida_vazia'),
]
# nos 935 casos: nula, vazia, espaço, tab/nl e branco Unicode, todas reprovadas pelo contrato
for o in O:
    m = o['modo_esperado']; integ = True if o['esperado_vigente'] == 'INALTERADO' else False
    N += [(o['chave'], 'nula', NU, integ, m, False, 'saida_nula'), (o['chave'], 'nula_integ_null', NU, None, m, False, 'saida_nula'),
          (o['chave'], 'vazia', '', integ, m, False, 'saida_vazia'), (o['chave'], 'espaco', ' ', integ, m, False, 'saida_vazia'),
          (o['chave'], 'tab_nl', '\t\n ', integ, m, False, 'saida_vazia'), (o['chave'], 'unicode_branco', '　​', integ, m, False, 'saida_vazia')]
VN = []; errN = []; v4ap = collections.Counter()
for k, var, ob, integ, modo, esp, mesp in N:
    ap, cl, mot = v5.avalia(Om[k], ob, integ, modo)
    if ap != esp or ','.join(mot) != mesp: errN.append((k, var, ap, mot))
    try: a4 = 't' if v4.avalia(Om[k], ob, integ, modo)[0] else 'f'
    except Exception as e: a4 = 'EXCECAO:' + type(e).__name__
    v4ap[(var if k.startswith('FX') else var + ' (935)', esp, a4.split(':')[0])] += 1
    VN.append([k, var, 't' if ob is None else 'f', '' if ob is None else ob, {True: 'true', False: 'false', None: ''}[integ], modo, 't' if esp else 'f', mesp, cl, 't' if ap else 'f', ','.join(mot), a4])
wtsv('saidas-negativas-v5.tsv', ['chave','variante','obtido_nulo','obtido','integridade','modo_obtido','veredito_esperado','motivos_esperados'],
     [r[:8] for r in VN])
wtsv('verificacao-negativa-v5.tsv', ['chave','variante','obtido_nulo','obtido','integridade','modo_obtido','veredito_esperado','motivos_esperados','classe_v5','aprovado_v5','motivos_v5','aprovado_v4_python'], VN)

# ---------- 4. tipos inesperados (só Python)
o0 = Om['FX-M']; TP = []
for nome, ob, integ, modo, mesp in [('int', 123, False, '', 'saida_tipo_invalido'), ('bytes', b'v_x := [omitido]', False, '', 'saida_tipo_invalido'),
        ('lista', ['v_x'], False, '', 'saida_tipo_invalido'), ('dict', {'a': 1}, False, '', 'saida_tipo_invalido'),
        ('float_nan', float('nan'), False, '', 'saida_tipo_invalido'), ('integridade_texto', 'v_x := [omitido]', 'false', '', 'integridade_tipo_invalido'),
        ('integridade_int', 'v_x := [omitido]', 0, '', 'integridade_tipo_invalido'), ('modo_none', 'v_x := [omitido]', False, None, ''),
        ('oraculo_sem_entrada', 'v_x', False, '', 'erro_avaliacao')]:
    oo = {k: v for k, v in o0.items() if k != 'entrada'} if nome == 'oraculo_sem_entrada' else o0
    try: ap, cl, mot = v5.avalia(oo, ob, integ, modo); res = ('t' if ap else 'f', ','.join(mot))
    except Exception as e: res = ('EXCECAO', type(e).__name__)
    ok = res[0] != 'EXCECAO' and (res[1] == mesp) and (res[0] == ('t' if mesp == '' else 'f'))
    TP.append([nome, repr(ob), repr(integ), repr(modo), mesp, res[0], res[1], 'ok' if ok else 'FALHA'])
wtsv('tipos-python-v5.tsv', ['teste','obtido','integridade','modo_obtido','motivo_esperado','aprovado_v5','motivos_v5','situacao'], TP)

# ---------- 5. SQL
def q(x):
    if x is None: return 'null::text'
    if '\\' in x: return "E'" + x.replace('\\', '\\\\').replace("'", "''") + "'"
    return "'" + x.replace("'", "''") + "'"
def b(x): return {True: 'true', False: 'false', None: 'null'}[x] + '::boolean'
ov = ",\n".join("(" + ", ".join(q(o[c]) for c in CO) + ")" for o in O + FXo)
lin = [(s['chave'], s['variante'], s['obtido'], IV[s['integridade']], s['modo_obtido']) for s in S4] + [(k, 'NEG:' + var, ob, integ, modo) for k, var, ob, integ, modo, _, _ in N]
sv = ",\n".join("(" + ", ".join([q(k), q(v), q(ob), b(i), q(m)]) + ")" for k, v, ob, i, m in lin)
def sqlf(av, titulo, so_neg=False):
    sv2 = ",\n".join("(" + ", ".join([q(k), q(v), q(ob), b(i), q(m)]) + ")" for k, v, ob, i, m in lin if not so_neg or v.startswith('NEG:'))
    return f"""-- {titulo}
-- Gerado por verifica-oraculo-v5.py. Somente leitura: um único SELECT sobre listas VALUES.
with oraculo({', '.join(CO)}) as (values
{ov}
),
saidas(chave, variante, obtido, integridade, modo_obtido) as (values
{sv2}
),
{av}
select chave, variante, classe_obtida, aprovado, motivos from avaliacao order by chave, variante;
"""
open('avalia-oraculo-v5.sql', 'w').write(sqlf(open('avaliador-c2-v5.sql').read(), 'Avaliador C2 v5 sobre as 7.940 saídas sintéticas da v4 e as saídas negativas da v5.'))
open('avalia-v4-negativos.sql', 'w').write(sqlf(open(f'{V4}/avaliador-c2-v4.sql').read(), 'Avaliador C2 v4 (sem alteração) sobre as saídas negativas da v5: registro do defeito.', so_neg=True))

res = {'regressao_sintetica': {'saidas': len(S4), 'veredito_diferente_do_v4_ou_da_construcao': dif_ver,
                               'motivo_alterado': [{'variante': a, 'v4': b_, 'v5': c, 'n': n} for (a, b_, c), n in sorted(dif_mot.items())]},
       'reavaliacao_r9': {'linhas': len(rr), 'diferencas_v4_v5': dif9, 'regressao_747_aprovadas': {k[0]: n for k, n in reg747.items() if k[1] == 't'}},
       'negativas': {'saidas': len(N), 'divergencias_v5_x_esperado': errN,
                     'v4_python': [{'variante': a, 'esperado': e, 'v4': c, 'n': n} for (a, e, c), n in sorted(v4ap.items())]},
       'tipos_python': {'testes': len(TP), 'falhas': [t for t in TP if t[-1] != 'ok']}}
json.dump(res, open('resumo-verificacao-v5.json', 'w'), ensure_ascii=False, indent=1, sort_keys=True)
print(json.dumps(res, ensure_ascii=False, indent=1))

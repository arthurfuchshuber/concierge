# Pré-validação TA-13: confere os 17 casos congelados (casos-pg17.tsv) no lexer REAL do 16.16 (cluster local padrão)
# e do 17.6 (/opt/pg17, porta 5437), pelo oráculo pgscan (intacto), e no modelo vigente: varredura scan_pg de
# pc1r3_ref.py (intacto), onde a R4e se manifesta como ErroVarredura. Não corrige nada: só registra.
# Uso: python3 -I -B verifica-casos-pg17.py <saida.tsv>
import ast, csv, os, sys
AQUI = os.path.dirname(os.path.abspath(__file__)); R3 = os.path.join(AQUI, '..', 'h3b-r10-e2-revisao3'); sys.path.insert(0, R3)
import pc1r3_ref as P, oraculo_real as O
SERV = {'16': {}, '17': {'PGHOST': '/tmp', 'PGPORT': '5437'}}
def reais(texto, scs, v):
    for k in ('PGHOST', 'PGPORT'): os.environ.pop(k, None)
    os.environ.update(SERV[v]); return O.tokens([texto], scs)[0]
def classe(tk, texto):
    if isinstance(tk, tuple): return 'ERRO'
    if "'a'" in texto and "'b'" in texto:                     # casos de continuação: a continuação decide a classe
        return 'CONTINUACAO' if any(x[2] == 261 and x[3] == 'ab' for x in tk) else 'SEM_CONTINUACAO'
    if '\v' in [x[3] for x in tk]: return 'ACEITA_COM_SIMBOLO_VT'
    return 'ACEITA'
# códigos de palavra-chave (> 275) mudam de número entre 16 e 17 (gram.h ganha palavras); compara-se só a classe
kw = lambda tk: [(a, b, c if c <= 275 else 'KW') for a, b, c, *_ in tk]
COR = {r['id']: r for r in csv.DictReader(open(os.path.join(AQUI, 'correcao-congelamento-pg17.tsv'), encoding='utf-8'), delimiter='\t')}
L = ['id\tscs\tesperado_16\tobtido_16\tesperado_17\tobtido_17\tesperado_modelo\tobtido_modelo\tconfere\ttokens_17']; ok = True
for r in csv.DictReader(open(os.path.join(AQUI, 'casos-pg17.tsv'), encoding='utf-8'), delimiter='\t'):
    t = ast.literal_eval(r['texto_repr']); scs = r['scs']; cor = ''
    if r['id'] in COR:                                       # sobreposição justificada, sem editar o congelado
        for k, v in zip(COR[r['id']]['campo'].split(';;'), COR[r['id']]['corrigido'].split(';;')): r[k] = v
        cor = ' (corretivo)'
    t16, t17 = reais(t, scs, '16'), reais(t, scs, '17')
    c16, c17 = classe(t16, t), classe(t17, t)
    if r['esperado_real_16'] == 'MESMOS_TOKENS' or r['esperado_real_17'] == 'MESMOS_TOKENS':
        same = not isinstance(t16, tuple) and not isinstance(t17, tuple) and kw(t16) == kw(t17)
        c16 = c17 = 'MESMOS_TOKENS' if same else f'DIFERENTES({c16}/{c17})'
    if r['esperado_real_17'] == 'ACEITA_VT_ESPACO' and c17 == 'ACEITA': c17 = 'ACEITA_VT_ESPACO'
    try: P.scan_pg(t, scs, 'qual'); m = 'ACEITA'
    except P.ErroVarredura as e: m = 'RECUSA_R4E' if str(e).startswith('PC1-R4e') else 'RECUSA_OUTRA'
    conf = (c16, c17, m) == (r['esperado_real_16'], r['esperado_real_17'], r['esperado_modelo']); ok &= conf
    L.append('\t'.join((r['id'], scs, r['esperado_real_16'], c16, r['esperado_real_17'], c17, r['esperado_modelo'], m,
                        ('SIM' if conf else 'NAO') + cor, str(t17 if isinstance(t17, tuple) else [x[:3] for x in t17])[:160])))
L.append('CASOS_PG17\t-\t-\t-\t-\t-\t-\t-\t' + ('OK' if ok else 'DIVERGE'))
open(sys.argv[1], 'w', encoding='utf-8').write('\n'.join(L) + '\n'); print('\n'.join(L)); sys.exit(0 if ok else 1)

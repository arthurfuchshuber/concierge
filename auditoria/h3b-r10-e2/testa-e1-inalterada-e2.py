# CE8: a sombra E1+E2 (sombra-e2.sql) reproduz BYTE A BYTE a saída da E1 aprovada, com as CTEs da E2 calculadas na
# mesma consulta (o SELECT final força sb2_anot por um count em junção cruzada e imprime só as colunas da E1).
#   * 298 casos: linha-de-base-e1-e2-{on,off}.csv (gravadas no congelamento 145e5a2, antes do código);
#   * 1.949 entradas da regressão da E1: ../h3b-r10-e1/testa-regressao-e1.sql com a sombra E1 trocada pela E1+E2,
#     comparada a ../h3b-r10-e1/regressao-e1-{on,off}.csv (aprovadas).
# Também conta as anotações (consulta à parte) e confere CE10 (saída da sessão on = da sessão off).
# Uso: PSQL=... python3 testa-e1-inalterada-e2.py [resumo.json]
import csv, hashlib, json, os, sys
from sombra_comum_e2 import AQUI, consulta, roda, sombra, linhas
E1 = os.path.join(AQUI, '..', 'h3b-r10-e1')
COLS = "r.id, r.decisao, r.portoes, r.integridade_lexica, r.tokens_on, r.tokens_off, r.profundidade_max, r.diagnosticos"
FORCA = f"select {COLS} from sb_resultado r cross join (select count(*) as n from sb2_anot) z where z.n >= 0 order by r.id"
CONTA = "select a.componente, count(*) as n from sb2_anot a group by a.componente order by 1"
def h(t): return hashlib.sha256(t.encode()).hexdigest()
def executa(sombra_sql=None):
    sb2 = sombra_sql or sombra(); sb1 = open(os.path.join(E1, 'sombra-e1.sql'), encoding='utf-8').read()
    res = {}
    # 298
    T = list(csv.DictReader(open(os.path.join(AQUI, 'textos-e2.tsv'), encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
    ent = [(t['id'], t['texto'], None if t['candidata'] in ('-', 'NULL') else t['candidata'], 'sql') for t in T]
    saidas = {}
    for m in ('on', 'off'):
        base = open(os.path.join(AQUI, f'linha-de-base-e1-e2-{m}.csv'), encoding='utf-8').read()
        o, dt = roda(consulta(ent, sb2, FORCA), m); saidas[('298', m)] = o
        c, _ = roda(consulta(ent, sb2, CONTA), m)
        res[f'casos298/{m}'] = {'igual_linha_de_base': o == base, 'linhas': o.count('\n') - 1, 'sha256': h(o)[:16],
                                'tempo_s': round(dt, 2), 'anotacoes': {r['componente']: int(r['n']) for r in linhas(c)}}
    # 1.949
    reg = open(os.path.join(E1, 'testa-regressao-e1.sql'), encoding='utf-8').read()
    assert reg.count(sb1) == 1
    sel = reg[reg.index(sb1) + len(sb1):]
    assert sel.strip() == f"select {COLS} from sb_resultado r order by r.id;", sel[:200]
    pre = reg[:reg.index(sb1)]
    for m in ('on', 'off'):
        base = open(os.path.join(E1, f'regressao-e1-{m}.csv'), encoding='utf-8').read()
        o, dt = roda(pre + sb2 + '\n' + FORCA + ';\n', m); saidas[('1949', m)] = o
        c, dtc = roda(pre + sb2 + '\n' + CONTA + ';\n', m)
        res[f'regressao1949/{m}'] = {'igual_e1_aprovada': o == base, 'linhas': o.count('\n') - 1, 'sha256': h(o)[:16],
                                     'tempo_s': round(dt, 2), 'anotacoes': {r['componente']: int(r['n']) for r in linhas(c)}}
    res['CE10_sessao_on_igual_off'] = {k: saidas[(k, 'on')] == saidas[(k, 'off')] for k in ('298', '1949')}
    return res
if __name__ == '__main__':
    res = executa()
    if len(sys.argv) > 1: json.dump(res, open(sys.argv[1], 'w'), ensure_ascii=False, indent=1, sort_keys=True)
    print(json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True))
    ok = all(v.get('igual_linha_de_base', v.get('igual_e1_aprovada', True)) for k, v in res.items() if '/' in k) \
         and all(res['CE10_sessao_on_igual_off'].values())
    print('CE8:', ok); sys.exit(0 if ok else 1)

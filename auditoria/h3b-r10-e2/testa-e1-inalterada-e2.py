# CE8: a sombra E1+E2 (sombra-e2.sql) reproduz BYTE A BYTE a saída da E1 aprovada, com as CTEs da E2 calculadas na
# mesma consulta (o SELECT final força sb2_anot por um count em junção cruzada e imprime só as colunas da E1):
#   * 298 casos da E2: linha-de-base-e1-e2-{on,off}.csv (gravadas no congelamento 145e5a2, antes do código);
#   * 106 casos da E1 (testa-casos-e1.sql) e 1.949 entradas da regressão (testa-regressao-e1.sql), com a sombra E1
#     trocada pela E1+E2, comparados às saídas aprovadas da E1 (resultado-casos-e1-*.csv, regressao-e1-*.csv);
#   * fuzz da E2 (10.000 entradas por banco, t3/tl1/tpol): E1 sozinha × E1+E2 na mesma sessão.
# CE10: assinatura (contagem por componente + SHA-256 de todas as linhas de sb2_anot) igual nas sessões on e off.
# Uso: PSQL=... python3 testa-e1-inalterada-e2.py [resumo.json]
#   E1I_CACHE=<pasta> (opcional): grava cada unidade (conjunto × sessão) ao terminar e pula as já gravadas ao
#   rodar de novo (retomada depois de reinício do ambiente). A reprodução não usa cache.
import csv, hashlib, json, os, sys
from sombra_comum_e2 import AQUI, consulta, roda, sombra, linhas
E1 = os.path.join(AQUI, '..', 'h3b-r10-e1')
COLS = "r.id, r.decisao, r.portoes, r.integridade_lexica, r.tokens_on, r.tokens_off, r.profundidade_max, r.diagnosticos"
FORCA = f"select {COLS} from sb_resultado r cross join (select count(*) as n from sb2_anot) z where z.n >= 0 order by r.id"
# assinatura das anotações: contagem por componente e SHA-256 de todas as linhas de sb2_anot (texto da linha, ordem
# determinística), calculados no servidor (sem conversão de fim de linha do cliente)
ASSINA = ("select (select jsonb_object_agg(c.componente, c.n) from (select a.componente, count(*) as n from sb2_anot a "
          "group by a.componente) c)::text as contagem, encode(sha256(convert_to(coalesce(string_agg(a::text, chr(10) "
          "order by a::text), ''), current_setting('server_encoding'))), 'hex') as sha256 from sb2_anot a")
def h(t): return hashlib.sha256(t.encode()).hexdigest()
def troca(arq, sb1, sb2):
    """Arquivo SQL de teste da E1 (entradas + sombra E1 + SELECT final) → (prefixo, SELECT final) com a sombra trocada."""
    reg = open(os.path.join(E1, arq), encoding='utf-8').read()
    assert reg.count(sb1) == 1
    sel = reg[reg.index(sb1) + len(sb1):]
    assert sel.strip() == f"select {COLS} from sb_resultado r order by r.id;", sel[:200]
    return reg[:reg.index(sb1)]
def executa(sombra_sql=None):
    sb2 = sombra_sql or sombra(); sb1 = open(os.path.join(E1, 'sombra-e1.sql'), encoding='utf-8').read()
    res = {}; saidas = {}; ass = {}
    cache = os.environ.get('E1I_CACHE')
    def feito(nome, m):
        if not cache or not os.path.exists(os.path.join(cache, f'{nome}-{m}.json')): return False
        c = json.load(open(os.path.join(cache, f'{nome}-{m}.json')))
        res[f'{nome}/{m}'] = c['res']; ass[(nome, m)] = c['ass']; saidas[(nome, m)] = c['saida']; return True
    def guarda(nome, m):
        if cache:
            os.makedirs(cache, exist_ok=True)
            json.dump({'res': res[f'{nome}/{m}'], 'ass': ass[(nome, m)], 'saida': saidas[(nome, m)]},
                      open(os.path.join(cache, f'{nome}-{m}.json'), 'w'))
    def registra(nome, m, o, dt, base, pre_ou_ent):
        if isinstance(pre_ou_ent, str): a, _ = roda(pre_ou_ent + sb2 + '\n' + ASSINA + ';\n', m)
        else: a, _ = roda(consulta(pre_ou_ent, sb2, ASSINA), m)
        a = linhas(a)[0]; ass[(nome, m)] = a['sha256']
        res[f'{nome}/{m}'] = {'igual_e1_aprovada': o == base, 'linhas': o.count('\n') - 1, 'sha256': h(o)[:16],
                              'tempo_s': round(dt, 2), 'anotacoes': json.loads(a['contagem'] or '{}'),
                              'sha256_anotacoes': a['sha256'][:16]}
        saidas[(nome, m)] = h(o); guarda(nome, m)
    # 298 casos da E2: linha de base gravada no congelamento (145e5a2)
    T = list(csv.DictReader(open(os.path.join(AQUI, 'textos-e2.tsv'), encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
    ent = [(t['id'], t['texto'], None if t['candidata'] in ('-', 'NULL') else t['candidata'], 'sql') for t in T]
    for m in ('on', 'off'):
        base = open(os.path.join(AQUI, f'linha-de-base-e1-e2-{m}.csv'), encoding='utf-8').read()
        if feito('casos298', m): continue
        o, dt = roda(consulta(ent, sb2, FORCA), m); registra('casos298', m, o, dt, base, ent)
    # 106 casos da E1 (83 + 5 complementares + 18 da auditoria 1) e 1.949 entradas da regressão: saídas aprovadas da E1
    for nome, arq, pub in (('casos106_e1', 'testa-casos-e1.sql', 'resultado-casos-e1-{m}.csv'),
                           ('regressao1949', 'testa-regressao-e1.sql', 'regressao-e1-{m}.csv')):
        pre = troca(arq, sb1, sb2)
        for m in ('on', 'off'):
            if feito(nome, m): continue
            base = open(os.path.join(E1, pub.format(m=m)), encoding='utf-8').read()
            o, dt = roda(pre + sb2 + '\n' + FORCA + ';\n', m); registra(nome, m, o, dt, base, pre)
    # fuzz da E2 (10.000 entradas por banco, mesma semente): saída da E1 sozinha × E1+E2, nos 3 bancos
    import importlib.util
    spec = importlib.util.spec_from_file_location('fz', os.path.join(AQUI, 'testa-fuzz-e2.py'))
    fz = importlib.util.module_from_spec(spec); spec.loader.exec_module(fz)
    for banco in fz.BANCOS:
        ents = [(i, ('select ' + x) if t == 'lit' else ('select 1 as ' + x), None, 'sql') for i, t, x in fz.gera(banco)]
        for m in ('on', 'off'):
            if feito(f'fuzz_{banco}', m): continue
            o1, _ = roda(consulta(ents, sb1, f"select {COLS} from sb_resultado r order by r.id"), m, banco)
            o2, dt = roda(consulta(ents, sb2, FORCA), m, banco)
            a, _ = roda(consulta(ents, sb2, ASSINA), m, banco); a = linhas(a)[0]
            nome = f'fuzz_{banco}'; ass[(nome, m)] = a['sha256']; saidas[(nome, m)] = h(o2)
            res[f'{nome}/{m}'] = {'igual_e1_aprovada': o1 == o2, 'linhas': o2.count('\n') - 1, 'sha256': h(o2)[:16],
                                  'tempo_s': round(dt, 2), 'anotacoes': json.loads(a['contagem'] or '{}'),
                                  'sha256_anotacoes': a['sha256'][:16]}
            guarda(nome, m)
    nomes = sorted({k[0] for k in saidas})
    # CE10: anotações da sessão on = da sessão off (a E1 lê as duas leituras em cada sessão; a anotação traz a leitura)
    res['CE10_anotacoes_on_igual_off'] = {k: ass[(k, 'on')] == ass[(k, 'off')] for k in nomes}
    res['saida_e1_on_igual_off'] = {k: saidas[(k, 'on')] == saidas[(k, 'off')] for k in nomes}
    return res
if __name__ == '__main__':
    res = executa()
    if len(sys.argv) > 1: json.dump(res, open(sys.argv[1], 'w'), ensure_ascii=False, indent=1, sort_keys=True)
    print(json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True))
    ok = all(v['igual_e1_aprovada'] for k, v in res.items() if '/' in k) and all(res['CE10_anotacoes_on_igual_off'].values())
    print('CE8:', ok); sys.exit(0 if ok else 1)

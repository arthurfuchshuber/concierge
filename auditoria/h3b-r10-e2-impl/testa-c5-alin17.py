# L1.1 · C5 · VARIANTE COMPLEMENTAR DECLARADA (alternativa B do parecer do GPT de 12/12/2026) para o PG 17.6.
# Autor: Claude (NÃO independente). Commitada ANTES de rodar. Não altera o código de C5 (f09bca91): importa testa-c5.py
# (mesmas bases por sha256, mesma sombra gerada de sombra-e2-impl.base.sql, mesmos casos, esperados e modelo alin_ref3).
# Diferenças em relação a testa-c5.py, todas para NÃO materializar a sb2_anot (que contém a DIN, gargalo PERF-DIN-17):
#   T13  igual a testa-c5 (164 casos x 2 leituras, SQL = esperado vigente e = modelo, 0 falso R9_COBRE), lendo só sb2_alin.
#        A conferência de coerência sb2_alin -> linha ALIN da sb2_anot NÃO é feita aqui (só no 16.16, 8d576082).
#   T14  igual a testa-c5 (8 populações, SQL = modelo, divergência de lexer listada), lendo só sb2_alin; as transições
#        9124ecb -> C5 vêm da sb2_alin da sombra 9124ecb (mesmos valores que a linha ALIN da sb2_anot dela:
#        valor = n_cob/n_lit, classe, motivo).
#   T15  NÃO executado (preservação de sb_resultado/sb_diag/anotações não ALIN): fica PENDENTE para a validação integrada
#        de L2 no 17.6; não pode ser inferido do 16.16.
# Saídas em brutos/<UTC>-c5alin-<servidor>/, resumo.json, SHA256SUMS sobre o descomprimido, gzip -9 -n.
# Uso: AUD=... PSQL="runuser -u postgres -- psql" PGHOST=/tmp PGPORT=5437 python3 -I -B testa-c5-alin17.py
import collections, importlib.util, json, os, subprocess, sys, time
AQUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('tc5', os.path.join(AQUI, 'testa-c5.py')); T = importlib.util.module_from_spec(spec); spec.loader.exec_module(T)
sha = T.sha; roda = T.roda; linhas = T.linhas

EXP = """select a.id, a.modo, a.classe, coalesce(a.motivo, '') as motivo, coalesce(a.n_lit::text, '') as n_lit,
       coalesce(a.n_cob::text, '') as n_cob, coalesce(l.lits::text, '[]') as lits, coalesce(k.cont::text, '[]') as cont
from sb2_alin a
left join (select t.id, t.modo, jsonb_agg(t.n order by t.n) as lits from sb_tok t where t.tipo in ('literal', 'literal_dolar')
           group by t.id, t.modo) l on l.id = a.id and l.modo = a.modo
left join (select k.id, k.modo, jsonb_agg(k.n order by k.n) as cont from sb2_alcont k group by k.id, k.modo) k
  on k.id = a.id and k.modo = a.modo
order by a.id, a.modo"""
ANT = """select a.id, a.modo, a.classe, coalesce(a.motivo, '') as motivo,
       coalesce(a.n_cob || '/' || a.n_lit, '') as valor
from sb2_alin a order by 1, 2"""

def compara(R, texto):
    out = {}
    for r in R:
        t, c = texto[r['id']]; m = r['modo']; s = T.fmt_sql(r)
        lits = json.loads(r['lits']); cont = set(json.loads(r['cont']))
        if len(lits) != sum(1 for x in T.A.lex(t, m) if x[0] == 'lit'):
            out[(r['id'], m)] = (s, 'LEXER_DIVERGE'); continue
        K = {j for j, n in enumerate(lits) if n in cont}
        out[(r['id'], m)] = (s, T.fmt(T.A.avalia(t, c, m, K=K)))
    return out

def main():
    srv = int(linhas(roda("select current_setting('server_version_num') as v", 'on')[0])[0]['v'])
    tag = {160016: '16.16', 170006: '17.6'}[srv]
    dst = os.path.join(AQUI, 'brutos', time.strftime('%Y%m%d-%H%M', time.gmtime()) + f'-c5alin-{tag}'); os.makedirs(dst)
    def W(nome, dado):
        open(os.path.join(dst, nome), 'wb' if isinstance(dado, bytes) else 'w', **({} if isinstance(dado, bytes) else {'encoding': 'utf-8'})).write(dado)
    W('sombra-e2-impl.sql', T.SB1)
    H = lambda p: sha(open(os.path.join(AQUI, p), 'rb').read())
    res = {'servidor': tag, 'server_version_num': srv, 'variante': 'complementar declarada, alternativa B (sem sb2_anot/DIN; T15 pendente L2)',
           'sha256': {p: H(p) for p in ('sombra-e2-impl.base.sql', 'testa-c5.py', 'testa-c5-alin17.py')},
           'sha256_sombra_gerada': T.SB1_SHA, 'sha256_sombra_9124ecb': sha(T.SB0.encode()),
           'leitura_estatica_ce14': [f'{t}@{l}' for t, l, _ in T.ACHADOS],
           'bases': {os.path.relpath(p, T.RAIZ): h for p, h in T.BASES.items()}, 'T13': {}, 'T14': {}, 'T15': 'NAO_EXECUTADO (pendente L2)', 'tempos_s': {}}
    C = T.casos164(); texto = {i: (t, c) for i, _, t, c, _ in C}
    ent = [(i, t, c, 'sql') for i, _, t, c, _ in C]
    pops = T.populacoes()
    for scs in ('on', 'off'):
        b, dt = roda(T.consulta(ent, T.SB1, EXP), scs); W(f'T13-{scs}.csv', b)
        cmp_ = compara(linhas(b), texto)
        cnt = collections.Counter(); falhas = []
        for i, arq, t, c, esp in C:
            for m in ('on', 'off'):
                sq, mo = cmp_.get((i, m), ('SEM_ANOTACAO', 'SEM_ANOTACAO'))
                e = esp[m]; ok_e = T.esperado_ok(sq, e, arq); ok_m = sq == mo
                cnt['linhas'] += 1; cnt['igual_esperado'] += ok_e; cnt['igual_modelo'] += ok_m
                cnt['falso_r9_cobre'] += sq.startswith('R9_COBRE') and not e.startswith('R9_COBRE')
                cnt['classe_' + sq.split(' ')[0]] += 1
                if not (ok_e and ok_m): falhas.append([i, arq, m, e, sq, mo])
        res['T13'][scs] = {'contagem': dict(cnt), 'falhas': falhas, 'tempo_s': round(dt, 2)}
        print('T13', scs, dict(cnt), len(falhas), flush=True)
        res['T14'][scs] = {}; res['tempos_s'][scs] = {}
        for nome, monta, banco, tx in pops:
            b1, t1 = roda(monta(T.SB1, EXP), scs, banco); W(f'T14-{nome}-{scs}-c5.csv', b1)
            b0, t0 = roda(monta(T.SB0, ANT), scs, banco); W(f'T14-{nome}-{scs}-9124ecb.csv', b0)
            if tx is None:
                bt, _ = roda(monta(T.SB1, T.TXT), scs, banco)
                tx = {r['id']: (r['texto'], None if r['cnull'] == 't' else r['candidata']) for r in linhas(bt)}
            cmp_ = compara(linhas(b1), tx)
            ant = {(r['id'], r['modo']): r['classe'] + (f" {r['motivo']}" if r['classe'] == 'INDETERMINADO' else f" {r['valor']}") for r in linhas(b0)}
            cnt = collections.Counter(); difs = []; trans = collections.Counter()
            for k, (sq, mo) in sorted(cmp_.items()):
                cnt['anotacoes'] += 1; cnt['classe_' + sq.split(' ')[0]] += 1
                if mo == 'LEXER_DIVERGE': cnt['lexer_diverge'] += 1; difs.append([k[0], k[1], sq, mo]); continue
                if sq != mo: cnt['difere_modelo'] += 1; difs.append([k[0], k[1], sq, mo])
                a = ant.get(k, 'SEM_ANOTACAO')
                if a != sq: trans[f"{a.split(' ')[0]} {a.split(' ')[1] if a.startswith('INDETERMINADO') else ''}".strip() + ' -> ' + (sq if sq.startswith('INDETERMINADO') else sq.split(' ')[0])] += 1
                cnt['r9_cobre_novo'] += sq.startswith('R9_COBRE') and not a.startswith('R9_COBRE')
            cnt['so_na_9124ecb'] = len(set(ant) - set(cmp_))
            res['T14'][scs][nome] = {'contagem': dict(cnt), 'divergencias': difs, 'transicoes_9124ecb_para_c5': dict(trans)}
            res['tempos_s'][scs][nome] = {'c5_alin': round(t1, 2), '9124ecb_alin': round(t0, 2)}
            print('T14', scs, nome, dict(cnt), dict(trans), res['tempos_s'][scs][nome], flush=True)
    ok = (all(not v['falhas'] and v['contagem']['falso_r9_cobre'] == 0 for v in res['T13'].values())
          and all(x['contagem'].get('difere_modelo', 0) == 0 and x['contagem'].get('so_na_9124ecb', 0) == 0
                  and x['contagem'].get('lexer_diverge', 0) == 0 for v in res['T14'].values() for x in v.values()))
    res['RESULTADO'] = ('APROVADO' if ok else 'REPROVADO') + ' (T13/T14; T15 NAO EXECUTADO)'
    W('resumo.json', json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True, default=str))
    hs = sorted((f, sha(open(os.path.join(dst, f), 'rb').read())) for f in os.listdir(dst))
    W('SHA256SUMS', ''.join(f'{h}  {f}\n' for f, h in hs))
    subprocess.run(['gzip', '-9', '-n'] + [os.path.join(dst, f) for f, _ in hs if f.endswith('.csv') or f.endswith('.sql')], check=True)
    print(dst, res['RESULTADO'])
    return 0 if ok else 1

if __name__ == '__main__':
    sys.exit(main())

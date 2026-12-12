# L1.1 · C5 · VARIANTE DECLARADA SÓ DO T15 no PG 17.6 (pedida no parecer de C5/G-1 de 12/12/2026: "resolver o T15 de C5
# em PG17.6 antes de C6, sem modificar o código ALIN"). Autor: Claude (NÃO independente). Commitada ANTES de rodar.
# Importa testa-c5.py (f09bca91) sem alterá-lo: mesmas bases por sha256, mesma sombra gerada de sombra-e2-impl.base.sql,
# mesma sombra 9124ecb, mesmas 8 populações e a MESMA consulta INV do T15 (sb_resultado, sb_diag e toda anotação da
# sb2_anot que não é ALIN, ordenadas), nas sessões on e off. Critério = o do testa-c5: saída 9124ecb == saída C5 byte a
# byte em cada população e sessão.
# Diferenças declaradas em relação ao testa-c5 (só de execução, não de critério):
#   1. só T15 (T13/T14 do 17.6 já aprovados na variante testa-c5-alin17.py, 55b38fa7);
#   2. as 32 consultas (8 populações x 2 sombras x 2 sessões) rodam em até 4 conexões simultâneas (4 núcleos), as
#      pesadas primeiro; cada consulta é só leitura e independente das outras;
#   3. retomada: cada consulta concluída grava na hora um arquivo de unidade (sha256 e nº de linhas do stdout do psql);
#      se o ambiente reiniciar, a mesma execução é retomada com `--dst <pasta>` e só roda as unidades que faltam, com o
#      mesmo código (o script confere o próprio sha256 e o da sombra gerada contra o registrado na pasta; diferente =
#      aborta). Toda retomada fica registrada em retomadas.txt na pasta.
# Saída em brutos/<UTC>-c5t15-<servidor>/; resumo.json; SHA256SUMS. Log em logs/.
# Uso: AUD=... PSQL="runuser -u postgres -- psql" PGHOST=/tmp PGPORT=5437 python3 -I -B testa-c5-t15-17.py [--dst PASTA]
import concurrent.futures, importlib.util, json, os, sys, time
AQUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('tc5', os.path.join(AQUI, 'testa-c5.py')); T = importlib.util.module_from_spec(spec); spec.loader.exec_module(T)
sha = T.sha
EU = sha(open(os.path.abspath(__file__), 'rb').read())
PESADAS = ('casos106_e1', 'regressao1949')

def main():
    srv = int(T.linhas(T.roda("select current_setting('server_version_num') as v", 'on')[0])[0]['v'])
    tag = {160016: '16.16', 170006: '17.6'}[srv]
    if '--dst' in sys.argv:
        dst = os.path.abspath(sys.argv[sys.argv.index('--dst') + 1])
        reg = json.load(open(os.path.join(dst, 'execucao.json')))
        assert reg['sha256_script'] == EU and reg['sha256_sombra_gerada'] == T.SB1_SHA and reg['servidor'] == tag, 'código ou servidor diferente: abortado'
        open(os.path.join(dst, 'retomadas.txt'), 'a').write(time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()) + ' retomada\n')
    else:
        dst = os.path.join(AQUI, 'brutos', time.strftime('%Y%m%d-%H%M', time.gmtime()) + f'-c5t15-{tag}'); os.makedirs(dst)
        open(os.path.join(dst, 'execucao.json'), 'w').write(json.dumps(
            {'servidor': tag, 'server_version_num': srv, 'sha256_script': EU, 'sha256_sombra_gerada': T.SB1_SHA,
             'sha256_sombra_9124ecb': sha(T.SB0.encode()), 'sha256_testa_c5': sha(open(os.path.join(AQUI, 'testa-c5.py'), 'rb').read()),
             'sha256_base': sha(open(os.path.join(AQUI, 'sombra-e2-impl.base.sql'), 'rb').read()),
             'bases': {os.path.relpath(p, T.RAIZ): h for p, h in T.BASES.items()}}, indent=1, sort_keys=True))
    pops = {n: (m, b) for n, m, b, _ in T.populacoes()}
    unid = [(n, scs, s) for n in sorted(pops, key=lambda n: (n not in PESADAS, n)) for scs in ('on', 'off') for s in ('9124ecb', 'c5')]
    falta = [u for u in unid if not os.path.exists(os.path.join(dst, 'U-%s-%s-%s.json' % u))]
    print(dst, 'unidades:', len(unid), 'faltam:', len(falta), flush=True)
    def roda(u):
        n, scs, s = u; m, b = pops[n]
        out, dt = T.roda(m(T.SB0 if s == '9124ecb' else T.SB1, T.INV), scs, b)
        r = {'populacao': n, 'sessao': scs, 'sombra': s, 'sha256': sha(out), 'linhas': out.count(b'\n') - 1, 'tempo_s': round(dt, 2)}
        p = os.path.join(dst, 'U-%s-%s-%s.json' % u); open(p + '.tmp', 'w').write(json.dumps(r, sort_keys=True)); os.replace(p + '.tmp', p)
        print('unidade', r, flush=True); return r
    with concurrent.futures.ThreadPoolExecutor(4) as ex:
        list(ex.map(roda, falta))
    U = {(r['populacao'], r['sessao'], r['sombra']): r for r in (json.load(open(os.path.join(dst, f))) for f in os.listdir(dst) if f.startswith('U-') and f.endswith('.json'))}
    res = {'servidor': tag, 'variante': 'T15 declarado no 17.6 (parecer C5/G-1)', 'T15': {}, 'tempos_s': {}}
    for scs in ('on', 'off'):
        res['T15'][scs] = {}; res['tempos_s'][scs] = {}
        for n in sorted(pops):
            a, c = U[(n, scs, '9124ecb')], U[(n, scs, 'c5')]
            res['T15'][scs][n] = {'linhas': a['linhas'], 'iguais': a['sha256'] == c['sha256']}
            res['tempos_s'][scs][n] = {'9124ecb_inv': a['tempo_s'], 'c5_inv': c['tempo_s']}
    ok = all(x['iguais'] for v in res['T15'].values() for x in v.values())
    res['RESULTADO'] = 'APROVADO' if ok else 'REPROVADO'
    open(os.path.join(dst, 'resumo.json'), 'w').write(json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True))
    hs = sorted((f, sha(open(os.path.join(dst, f), 'rb').read())) for f in os.listdir(dst) if f != 'SHA256SUMS')
    open(os.path.join(dst, 'SHA256SUMS'), 'w').write(''.join(f'{h}  {f}\n' for f, h in hs))
    print(json.dumps(res['T15'], sort_keys=True)); print(dst, res['RESULTADO'])
    return 0 if ok else 1

if __name__ == '__main__':
    sys.exit(main())

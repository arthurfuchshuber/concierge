# L1.1 · C6: supersedes S-PC1-1..7 como SOBREPOSIÇÃO ao oráculo v4 (sem editar o oráculo). Autor: Claude (NÃO independente).
# Critério congelado (CONGELAMENTO-L1 §5, TA-4): "só os 7 mudam e aprovam; oráculo intacto" — C2 v5 nos 935 registros com
# sobreposição; sha256 do oráculo antes e depois. Liberação do avaliador (12/12/2026): C6.1–C6.10.
#   C6.1/C6.2  supersede-pc1.tsv = cópia byte a byte de h3b-r10-e2-adendo/supersede-pc1-proposto.tsv (base congelada 1f9db0c2…).
#   C6.3       sobreposição só nas 7 chaves do arquivo (esperado_vigente, deve_permanecer_vigente e aplica_deve_permanecer
#              trocados pelos valores *_proposto); deve_sumir_vigente NÃO muda; demais 928 registros = oráculo, campo a campo.
#   C6.4/C6.5  oráculo v4 inteiro (935) pelo motor R9 (engine.sql) e pelo motor C1..C4 (engine-pc1.sql), em lotes de 60 como em
#              testa-c4 T12, avaliados pelo verificador oficial C2 v5 (oraculo_c2_v5.avalia, integridade não exigida: o motor
#              R9 não publica integridade por campo; mesma regra das medições do desenho mede-pc1r2/mede-pc1r3):
#                (a) motor C1..C4 + sobreposição: os registros reprovados são EXATAMENTE os reprovados pelo motor R9 com o oráculo
#                    vigente (nenhuma reprovação nova, nenhuma correção);
#                (b) as 7 chaves: reprovadas com o vigente e aprovadas com a sobreposição no motor C1..C4; deve_sumir ausente;
#                (c) nenhuma outra chave muda de veredito entre vigente e sobreposição (motor C1..C4 e motor R9).
#   C6.6/C6.7  sha256 do oráculo (a7458558…) e do proposto conferidos ANTES e DEPOIS; o teste só lê.
#   C6.8       servidor de PGHOST/PGPORT (16.16 e 17.6, rodar nos dois), sessões standard_conforming_strings on e off.
#   C6.9       brutos em brutos/<UTC>-c6-<servidor>/ (stdout do psql em bytes), resumo.json, SHA256SUMS, gzip -9 -n.
#   C6.10      regressão C1..C5: C6 não muda nenhum arquivo de código das etapas anteriores; o teste confere o sha256 de
#              engine-pc1.sql, bloco1..4-pc1.sql, build-pc1.py, c2sql.py, c3sql.py e sombra-e2-impl.base.sql contra os valores
#              das execuções aprovadas (c4 20261211-2352, c5 f09bca91). Diferente = REPROVADO.
# Uso: AUD=... PSQL="runuser -u postgres -- psql" [PGHOST=/tmp PGPORT=5437] python3 -I -B testa-c6.py
import csv, hashlib, importlib.util, json, os, subprocess, sys, time
AQUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('testa_c4', os.path.join(AQUI, 'testa-c4.py')); C4 = importlib.util.module_from_spec(spec); spec.loader.exec_module(C4)
C1 = C4.C1; sha = C4.sha
REF = C4.REF
ORA_P = os.path.join(REF, 'h3b-r10-desenho-v4', 'oraculo-r10-v4.tsv'); ORA_SHA = 'a74585581f4a49154e749d1771abb07a32cf9410378b48f391a23c9751e107eb'
PROP_P = os.path.join(AQUI, '..', 'h3b-r10-e2-adendo', 'supersede-pc1-proposto.tsv'); PROP_SHA = '1f9db0c212d103cc3790766283137b4afed3662ef9b81585e41477cf6c5b8d65'
SUP_P = os.path.join(AQUI, 'supersede-pc1.tsv')
V5_P = os.path.join(REF, 'h3b-r10-desenho-v5', 'oraculo_c2_v5.py'); V5_SHA = '9beba5f257fab886130714507816c2c70b493e8c622d1d543ea92ab06d7bd19f'
CODIGO = {'engine-pc1.sql': '1a8c27673e973822fddb0577bf137cc5a8a8cdd7d6bed6244574571b3753d55d',
          'bloco1-pc1.sql': '34d71d3f02389871e2e040f262486462c68a1768f38e5416c975981adbd5d51f',
          'bloco2-pc1.sql': 'a68c88928fdfdca984bb3ec890a5dc99add861d41c525c47d4e8ae56ebbd5c2b',
          'bloco3-pc1.sql': '57ae1914bac552d80d766b788d6c4e226a9ff47850a0133af422589c386d8c62',
          'bloco4-pc1.sql': '063e2f173bd68d934576f4d5908e881234db3343a5a84fb9f9df25e4a7f793c4',
          'build-pc1.py': '20356759beb53d9147f545b9b1aaec54a7cb315f226c4b0b0af5d6eb7d61530c',
          'c2sql.py': '9884077f4da12f7a92e5ba18875f90eb6843578543a2268ae5e8110695102d67',
          'c3sql.py': 'f448eb989fc91302440ffc99d9803c2826fcb38bcc1bbaec3066ae24b10bbe03',
          'sombra-e2-impl.base.sql': '63f94b17f2ac0dd35d38'}
H = lambda p: sha(open(p, 'rb').read())
spec = importlib.util.spec_from_file_location('v5', V5_P); V5 = importlib.util.module_from_spec(spec); spec.loader.exec_module(V5)

def main():
    antes = {'oraculo': H(ORA_P), 'proposto': H(PROP_P), 'supersede-pc1.tsv': H(SUP_P), 'v5': H(V5_P)}
    srv = int(C4.linhas(C4.roda("select current_setting('server_version_num') as v", 'on')[0])[1][0])
    tag = {160016: '16.16', 170006: '17.6'}[srv]
    dst = os.path.join(AQUI, 'brutos', time.strftime('%Y%m%d-%H%M', time.gmtime()) + f'-c6-{tag}'); os.makedirs(dst)
    W = lambda n, d: open(os.path.join(dst, n), 'wb').write(d)
    ORA = list(csv.DictReader(open(ORA_P, encoding='utf-8'), delimiter='\t')); assert len(ORA) == 935
    SUP = {r['chave']: r for r in csv.DictReader(open(SUP_P, encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE)}
    sob = lambda o: o if o['chave'] not in SUP else dict(o, esperado_vigente=SUP[o['chave']]['esperado_proposto'],
                                                         deve_permanecer_vigente=SUP[o['chave']]['deve_permanecer_proposto'],
                                                         aplica_deve_permanecer=SUP[o['chave']]['aplica_deve_permanecer_proposto'])
    codigo = {f: H(os.path.join(AQUI, f)) for f in CODIGO}
    res = {'servidor': tag, 'server_version_num': srv, 'sha256_antes': antes, 'sha256_codigo_c1_c5': codigo,
           'sha256_testa_c6': H(os.path.abspath(__file__)), 'supersedes': sorted(SUP), 'sessoes': {}}
    falhas = []
    if antes['oraculo'] != ORA_SHA: falhas.append('oraculo alterado antes')
    if antes['proposto'] != PROP_SHA: falhas.append('proposto alterado')
    if antes['supersede-pc1.tsv'] != PROP_SHA: falhas.append('supersede-pc1.tsv difere do proposto')
    if antes['v5'] != V5_SHA: falhas.append('C2 v5 alterado')
    if len(SUP) != 7 or not set(SUP) <= {o['chave'] for o in ORA}: falhas.append('sobreposição fora das 7 chaves do oráculo')
    for f, h in CODIGO.items():
        if not codigo[f].startswith(h): falhas.append('código de etapa anterior mudou: ' + f)
    mudados = [o['chave'] for o in ORA if sob(o) != o]
    if sorted(mudados) != sorted(SUP): falhas.append('sobreposição tocou registro fora dos 7')
    if any(sob(o)['deve_sumir_vigente'] != o['deve_sumir_vigente'] for o in ORA): falhas.append('deve_sumir mudou')
    for scs in ('on', 'off'):
        r0, r1 = {}, {}; t0 = time.perf_counter()
        for i in range(0, len(ORA), 60):
            pre = C1.oraculo_pre(ORA[i:i + 60])
            a, _ = C4.roda(pre + C4.ENG0 + C4.fim(False), scs); b, _ = C4.roda(pre + C4.ENG + C4.fim(True), scs)
            W(f'c6-oraculo-{scs}-{i // 60:02d}-engine.csv', a); W(f'c6-oraculo-{scs}-{i // 60:02d}-engine-pc1.csv', b)
            r0.update(C4.por_campo(a)); r1.update(C4.por_campo(b))
        av = lambda rs, o, oo: (lambda g: (False, 'SEM_LINHA', ['sem linha']) if g is None else V5.avalia(oo, g['texto_seguro'], None, g['modo'], exige_integridade=False))(rs.get((o['chave'], o['campo'])))
        lin = []; s = {'r9_vig': set(), 'r9_sob': set(), 'pc1_vig': set(), 'pc1_sob': set()}
        for o in ORA:
            v = {'r9_vig': av(r0, o, o), 'r9_sob': av(r0, o, sob(o)), 'pc1_vig': av(r1, o, o), 'pc1_sob': av(r1, o, sob(o))}
            for k, x in v.items():
                if not x[0]: s[k].add(o['chave'])
            g = r1.get((o['chave'], o['campo'])) or {}
            sumiu = all(x not in (g.get('texto_seguro') or '') for x in V5.itens(o['deve_sumir_vigente']))
            lin.append([o['chave'], o['campo']] + [f"{int(v[k][0])}:{v[k][1]}:{'/'.join(v[k][2])}" for k in ('r9_vig', 'r9_sob', 'pc1_vig', 'pc1_sob')] + [int(sumiu), int(o['chave'] in SUP)])
        W(f'c6-vereditos-{scs}.tsv', ('\t'.join(['chave', 'campo', 'r9_vigente', 'r9_sobreposicao', 'pc1_vigente', 'pc1_sobreposicao', 'deve_sumir_ausente_pc1', 'supersede']) + '\n'
                                      + ''.join('\t'.join(map(str, l)) + '\n' for l in lin)).encode())
        mud_pc1 = s['pc1_vig'] ^ s['pc1_sob']; mud_r9 = s['r9_vig'] ^ s['r9_sob']
        sete_ok = all(k in s['pc1_vig'] and k not in s['pc1_sob'] for k in SUP)
        ds = [l[0] for l in lin if l[-1] == 1 and l[-2] == 0]
        st = {'registros': len(ORA), 'reprovados_r9_vigente': len(s['r9_vig']), 'reprovados_pc1_vigente': len(s['pc1_vig']),
              'reprovados_pc1_sobreposicao': len(s['pc1_sob']), 'reprovados_r9_sobreposicao': len(s['r9_sob']),
              'pc1_sob_igual_r9_vig': s['pc1_sob'] == s['r9_vig'], 'novas_pc1_sob_vs_r9': sorted(s['pc1_sob'] - s['r9_vig']),
              'corrigidas_pc1_sob_vs_r9': sorted(s['r9_vig'] - s['pc1_sob']), 'mudam_veredito_pc1': sorted(mud_pc1),
              'mudam_veredito_r9': sorted(mud_r9), 'os_7_reprovam_vigente_e_aprovam_sobreposicao': sete_ok,
              'deve_sumir_presente_nos_7': ds, 'tempo_s': round(time.perf_counter() - t0, 1)}
        res['sessoes'][scs] = st; print(scs, json.dumps(st, ensure_ascii=False), flush=True)
        if not (st['pc1_sob_igual_r9_vig'] and sorted(mud_pc1) == sorted(SUP) and sete_ok and not ds and not (mud_r9 - set(SUP))):
            falhas.append(f'critério C6 falhou na sessão {scs}')
    depois = {'oraculo': H(ORA_P), 'proposto': H(PROP_P), 'supersede-pc1.tsv': H(SUP_P), 'v5': H(V5_P)}
    res['sha256_depois'] = depois
    if depois != antes: falhas.append('arquivo de referência mudou durante a execução')
    res['falhas'] = falhas; res['RESULTADO'] = 'REPROVADO' if falhas else 'APROVADO'
    W('resumo.json', json.dumps(res, ensure_ascii=False, indent=1, sort_keys=True).encode())
    hs = sorted((f, H(os.path.join(dst, f))) for f in os.listdir(dst))
    W('SHA256SUMS', ''.join(f'{h}  {f}\n' for f, h in hs).encode())
    subprocess.run(['gzip', '-9', '-n'] + [os.path.join(dst, f) for f, _ in hs if f.endswith('.csv') or f.endswith('.tsv')], check=True)
    print(dst, res['RESULTADO'], falhas)
    return 0 if not falhas else 1

if __name__ == '__main__':
    sys.exit(main())

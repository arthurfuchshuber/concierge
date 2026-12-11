# Ferramenta de DESENHO (S1 × S4 e família latente; só leitura, PostgreSQL local). NÃO é E3 nem E4: não há código delas.
# Pergunta: se a E3 NÃO mascarar inteiro o literal composto (segredo + trecho que deve permanecer) e o entregar à
# camada [9] da E4 (conteúdo + sem equivalente + passo final, modo decidido sobre o original: D-E4-8), a saída final
# passa no C2 congelado (v5) com o oráculo v4 INALTERADO? E se a E3 mascarar o literal inteiro (projeção sintética da
# E4 rc1)? E a S1 (supersede MASCARADO|OMITIDO só para o C01#157-sql) com saída OMITIDO?
# Usa o harness da E4 rc1 (motor r9 exato, SHA-256 43502ea5…, recortado dos blocos) e o avaliador C2 v5.
# HIPÓTESE H-E3-1 (a conferir no código da E3): a E3 só troca por marcador literal com associação EXATA a nome
# sensível (§3 do desenho da E3); as projeções abaixo seguem isso à mão, uma por registro, e estão escritas no arquivo.
# Uso: E4DIR=<auditoria/h3b-r10-e4-desenho de 042cb04> AUD=<auditoria/ de 2e59ed3> PSQL=... python3 -I -B simula-s4-familia.py [saida.tsv]
import os, sys, csv
E4DIR = os.environ['E4DIR']; AUD = os.environ['AUD']; SAIDA = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else None
os.chdir(E4DIR); sys.argv = [sys.argv[0], AUD]; sys.path.insert(0, E4DIR)
import motor_r9_e4 as H
sys.path.insert(0, f'{AUD}/h3b-r10-desenho-v5'); import oraculo_c2_v5 as V5
OM = H.OM
C01 = OM['C01#157-sql']['entrada']
PROJ = [  # (chave, cenário, projeção da E3 que entra na camada [9])
    ('C01#157-sql', 'S4/H-E3-1: E3 mascara só os valores de Authorization e apikey; URL intacta para a [9]',
     C01.replace("'Bearer '||'FAKEc1bear'", "'[omitido]'").replace("'sb_secret_FAKEc1sb000000'", "'[omitido]'")),
    ('C01#157-sql', 'E3 mascara inteiro o literal composto (projeção sintética da E4 rc1)',
     C01.replace("'https://u:FAKEc1pw@x.example.com/f?token=FAKEc1tok'", "'[omitido]'").replace("'Bearer '||'FAKEc1bear'", "'[omitido]'").replace("'sb_secret_FAKEc1sb000000'", "'[omitido]'")),
    ('D04#157-sql', 'H-E3-1: argumento de dblink_connect sem associação a nome sensível; literal intacto', OM['D04#157-sql']['entrada']),
    ('D04#157-sql', 'E3 mascara inteiro o literal composto', OM['D04#157-sql']['entrada'].replace("'host=db.example.com user=app password=FAKEd04'", "'[omitido]'")),
    ('T05#r7', 'H-E3-1: literal intacto', OM['T05#r7']['entrada']),
    ('T05#r7', 'E3 mascara inteiro', OM['T05#r7']['entrada'].replace("'host=db.example.com user=app password=fakelowerpw'", "'[omitido]'")),
    ('T06#r7', 'H-E3-1: url sem nome sensível; literal intacto', OM['T06#r7']['entrada']),
    ('T06#r7', 'E3 mascara inteiro', OM['T06#r7']['entrada'].replace("'https://x.example.com/f?token=fakelowertok&a=1'", "'[omitido]'")),
    ('T07#r7', 'H-E3-1: headers sem nome sensível; literal intacto', OM['T07#r7']['entrada']),
    ('T07#r7', 'E3 mascara inteiro', OM['T07#r7']['entrada'].replace("""'{"x-api-key": "fakejsonkey"}'""", "'[omitido]'")),
    ('R21#r8-complemento', 'H-E3-1: v_cfg intacto; par de json_object com auth_hint (AMBIGUO) mascarado pela R1',
     OM['R21#r8-complemento']['entrada'].replace("'{auth_hint, rzjsonobjarr}'", "'[omitido]'")),
    ('R21#r8-complemento', 'H-E3-1 alternativa: os dois literais intactos para a [9]', OM['R21#r8-complemento']['entrada']),
    ('R21#r8-complemento', 'E3 mascara inteiro os dois literais', OM['R21#r8-complemento']['entrada'].replace("""'{"auth_hint": "rzjsonlit"}'""", "'[omitido]'").replace("'{auth_hint, rzjsonobjarr}'", "'[omitido]'")),
]
SEM_ROTEADOR_MARCA = H.variante(()).replace(
    "           when t.original ~ '[[]omitido'\n             then 'texto já contém a marca [omitido'\n", '')
assert SEM_ROTEADOR_MARCA != H.variante(())
lin = []
for scs in ('on', 'off'):
    lst = [dict(OM[k], chave=f'{k}@{i}', entrada=p) for i, (k, _, p) in enumerate(PROJ)]
    rs = H.so(H.linhas(H.roda(H.pre(lst) + SEM_ROTEADOR_MARCA + H.FIM, scs)[0]))
    for i, (k, cen, p) in enumerate(PROJ):
        o = OM[k]; r = rs[('', f'{k}@{i}', o['campo'])]
        assert r['modo'] == 'sql', (k, r['modo'])
        ap, cl, mot = V5.avalia(o, r['texto_seguro'], None, r['modo'], exige_integridade=False)
        vaza = [s for s in H.itens(o['deve_sumir_vigente']) if s in r['texto_seguro']]
        falta = [s for s in H.itens(o['deve_permanecer_vigente']) if s not in r['texto_seguro']]
        lin.append((k, scs, cen, r['texto_seguro'], cl, 'aprova' if ap else 'REPROVA', ','.join(mot) or '-', ','.join(vaza) or '-', ','.join(falta) or '-'))
# S1 para o C01#157-sql: saída OMITIDO da E3 (G8:candidata_invalida) avaliada contra o oráculo vigente e contra a
# sobreposição proposta (MASCARADO|OMITIDO, deve_permanecer só se MASCARADO), sem alterar o oráculo.
o = OM['C01#157-sql']; om = '[omitido: G8:candidata_invalida]'
for nome, oo in (('oráculo vigente (MASCARADO)', o),
                 ('S1: sobreposição MASCARADO|OMITIDO', dict(o, esperado_vigente='MASCARADO|OMITIDO', aplica_deve_permanecer='só se a classe obtida for MASCARADO'))):
    ap, cl, mot = V5.avalia(oo, om, False, None, exige_integridade=False)
    lin.append(('C01#157-sql', 'on', 'S1, saída OMITIDO, ' + nome, om, cl, 'aprova' if ap else 'REPROVA', ','.join(mot) or '-', '-', '-'))
txt = 'chave\tsessao\tcenario\tsaida_final\tclasse_c2\tc2\tmotivos\tsegredo_restante\tdeve_permanecer_faltando\n' + ''.join('\t'.join(x) + '\n' for x in lin)
if SAIDA: open(SAIDA, 'w', encoding='utf-8').write(txt)
print(txt)

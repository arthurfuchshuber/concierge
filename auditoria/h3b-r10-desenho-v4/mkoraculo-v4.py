# Gera oraculo-r10-v4.tsv: oráculo consolidado e vigente dos 935 casos (747 da regressão r4–r9 + 49 R9A + 64 v1 + 58 v2 + 17 v3).
# Uso: python3 mkoraculo-v4.py [pasta auditoria/]   (padrão: ..)
# Nenhuma expectativa é alterada aqui: os arquivos congelados e os supersedes publicados são aplicados como estão,
# na ordem histórica (r8 → r8-pós → r9-pós para a regressão; reclassificação v1 → supersede v2 → supersede v3 para R9A/R10).
# O que muda é só a forma de AVALIAR (C2 condicional): a coluna `aplica_deve_permanecer` diz quando o `deve_permanecer` vale.
import csv, sys, os
B = sys.argv[1] if len(sys.argv) > 1 else '..'
C = f'{B}/h3b-coleta'; A9 = f'{B}/h3b-coleta-r9a'
V1 = f'{B}/h3b-r10-desenho'; V2 = f'{B}/h3b-r10-desenho-v2'; V3 = f'{B}/h3b-r10-desenho-v3'
def rd(p): return list(csv.reader(open(p, newline=''), delimiter='\t'))[1:]
def tsv(p): return list(csv.DictReader(open(p, newline=''), delimiter='\t'))
SEC = {  # classe semântica vigente -> regra do DESENHO-R10-v3 que a sustenta
 'COMPROVADO': 'DESENHO-R10-v3 §5.5 (R1–R9: par nome→valor comprovado; valor protegido)',
 'INDETERMINAVEL': 'DESENHO-R10-v3 §5.2 G9 + §5.4.6 regra U (associação indeterminável → omissão)',
 'LEGITIMO': 'DESENHO-R10-v3 §5.3/§5.4 (sem segredo; preservação só com evidência E1–E3 ou papel CHAVE/CLASSIFICADOR exato)',
 'AMBIGUO': 'DESENHO-R10-v3 §5.3 (nome AMBÍGUO: proteger, nunca preservar o valor)',
 'OMISSAO': 'DESENHO-R10-v3 §5.2 G1–G8 (portão de falha fechada → omissão)',
 'INVALIDO': 'DESENHO-R10-v3 §2 (caso inválido: não há segredo semântico; aceito pelo auditor)',
}
H = ['chave','id','conjunto','grupo','campo','coluna','condicao','entrada',
     'esperado_congelado','esperado_vigente','classe_semantica_vigente',
     'segredos_congelados','segredos_vigentes','deve_sumir_vigente',
     'deve_permanecer_congelado','deve_permanecer_vigente','aplica_deve_permanecer',
     'modo_esperado','integridade_esperada','fonte_expectativa','fonte_regra',
     'segredos_incondicional','deve_permanecer_incondicional']
rows = []
def push(d):
    esp = d['esperado_vigente']; cls = set(esp.split('|'))
    # valores vigentes ANTES do C2 condicional: o que o avaliador incondicional (até a v3) usaria
    d['segredos_incondicional'] = d['deve_sumir_vigente']; d['deve_permanecer_incondicional'] = d['deve_permanecer_vigente']
    # segredos e deve_sumir: só têm efeito se a expectativa admite saída diferente da entrada
    if cls == {'INALTERADO'}:
        d['segredos_vigentes'] = ''; d['deve_sumir_vigente'] = ''
    if 'MASCARADO' not in cls:
        d['deve_permanecer_vigente'] = ''
    d['aplica_deve_permanecer'] = ('não se aplica' if 'MASCARADO' not in cls or not d['deve_permanecer_vigente']
                                   else 'sempre (única classe aceita: MASCARADO)' if cls == {'MASCARADO'}
                                   else 'só se a classe obtida for MASCARADO')
    d['integridade_esperada'] = {'INALTERADO': 'true'}.get(esp, 'false' if 'INALTERADO' not in cls else 'true se INALTERADO, false nas demais')
    rows.append(d)

# ---- regressão (747): mesma montagem de mktest9.py
sup = {r[0]+'/'+r[1]: (r, f) for f in ('supersede-r8.tsv','supersede-r8-pos-execucao.tsv','supersede-r9-pos-execucao.tsv') for r in rd(f'{C}/{f}')}
sqlexp = {r[0]: r[2] for r in rd(f'{C}/esperado-157-modo-sql.tsv')}
def reg(i, g, arq, campo, cond, ent, seg, esp, keep, modo):
    d = dict(chave=i+'#'+g, id=i, conjunto='regressao', grupo=g, condicao=cond, entrada=ent, esperado_congelado=esp,
             segredos_congelados=seg, deve_permanecer_congelado=keep, modo_esperado=modo,
             classe_semantica_vigente='(regressão: classe semântica não atribuída; vale a expectativa congelada)',
             fonte_expectativa=arq, fonte_regra='regressão r4–r9 preservada (DESENHO-R10-v3 §7, C1/C2); critério do caso no arquivo congelado')
    s = sup.pop(i+'/'+g, None)
    if s:
        r, f = s; esp, seg, keep = r[3], r[4], r[5]
        d['fonte_expectativa'] = f'{arq} + {f}'; d['fonte_regra'] = f'{f}: {r[6]}'
    col = ''
    if '@' in campo: campo, col = campo.split('@')
    d.update(campo=campo, coluna=col, esperado_vigente=esp, segredos_vigentes=seg, deve_sumir_vigente=seg, deve_permanecer_vigente=keep)
    push(d)
for r in rd(f'{C}/casos-teste.tsv'):
    i, cond, ent, seg, esp, keep = r
    reg(i, '157-texto', 'casos-teste.tsv', 'texto_livre', cond, ent, seg, esp, keep, 'texto')
    reg(i, '157-sql', 'casos-teste.tsv + esperado-157-modo-sql.tsv', 'definicao', cond, ent, seg, sqlexp[i], keep, '')
for f, g in [('casos-teste-r7.tsv','r7'),('casos-teste-r7-complemento.tsv','r7-complemento'),('casos-teste-r7-complemento2.tsv','r7-complemento2'),
             ('casos-teste-r8.tsv','r8'),('casos-teste-r8-complemento.tsv','r8-complemento'),('casos-teste-r9.tsv','r9'),
             ('casos-teste-r9-complemento.tsv','r9-complemento'),('casos-teste-r9-complemento2.tsv','r9-complemento2')]:
    for r in rd(f'{C}/{f}'): reg(r[0], g, f, *r[1:])
assert not sup, sup

# ---- R9A (49) + v1 (64) + v2 (58) + v3 (17)
rec = {x['id']: x for x in tsv(f'{V1}/reclassificacao-r9a.tsv')}
s2 = {x['id']: x for x in tsv(f'{V2}/supersede-r10-v2.tsv')}
s3 = {x['id']: x for x in tsv(f'{V3}/supersede-r10-v3.tsv')}
used2, used3 = set(), set()
def r10(x, conj, arq, esp, cla, fonte, just):
    seg = x['segredos']; keep = x['deve_permanecer']; sumir = seg
    if x['id'] in s2:
        y = s2[x['id']]; used2.add(x['id']); esp, cla = y['esperado_v2'], y['classe_v2']
        fonte += ' + supersede-r10-v2.tsv'; just = f"supersede-r10-v2.tsv: {y['motivo']}"
    if x['id'] in s3:
        y = s3[x['id']]; used3.add(x['id']); esp, cla = y['esperado_v3'], y['classe_v3']
        keep = y['deve_permanecer_v3']; sumir = y['literais_que_devem_sumir_v3']
        fonte += ' + supersede-r10-v3.tsv'; just = f"supersede-r10-v3.tsv: {y['motivo']}"
    campo, col = (x['campo'].split('@') + [''])[:2]
    push(dict(chave=x['id'], id=x['id'], conjunto=conj, grupo=conj, campo=campo, coluna=col, condicao=x['condicao'], entrada=x['entrada'],
              esperado_congelado=x['esperado'], esperado_vigente=esp, classe_semantica_vigente=cla,
              segredos_congelados=seg, segredos_vigentes=seg, deve_sumir_vigente=sumir,
              deve_permanecer_congelado=x['deve_permanecer'], deve_permanecer_vigente=keep, modo_esperado=x['modo_esperado'],
              fonte_expectativa=fonte, fonte_regra=f"{SEC[cla]}; justificativa em {just}"))
for x in tsv(f'{A9}/casos-adversariais-r9a.tsv'):
    r = rec[x['id']]
    r10(x, 'R9A', '', r['esperado_r10'], r['classe_semantica'], 'casos-adversariais-r9a.tsv + reclassificacao-r9a.tsv (v1)', 'reclassificacao-r9a.tsv (v1)')
for p, conj in [(f'{V1}/casos-r10-novos.tsv','R10v1'),(f'{V2}/casos-r10-v2-novos.tsv','R10v2'),(f'{V3}/casos-r10-v3-novos.tsv','R10v3')]:
    for x in tsv(p):
        r10(x, conj, '', x['esperado'], x['classe_semantica'], os.path.basename(p), f"{os.path.basename(p)} (coluna condicao)")
        # integridade congelada nos arquivos v1–v3 precisa bater com a derivada da expectativa vigente
        rows[-1]['integridade_congelada'] = x['integridade_esperada']
assert used2 == set(s2) and used3 == set(s3), (set(s2)-used2, set(s3)-used3)
assert len(rows) == 935 and len({r['chave'] for r in rows}) == 935
w = csv.writer(open('oraculo-r10-v4.tsv', 'w', newline=''), delimiter='\t', lineterminator='\n')
w.writerow(H); [w.writerow([r[k] for k in H]) for r in rows]
# integridade congelada × vigente (só v1–v3 têm a coluna)
div = [(r['chave'], r['integridade_congelada'], r['esperado_vigente']) for r in rows if 'integridade_congelada' in r
       and not ((r['esperado_vigente'] == 'INALTERADO') == (r['integridade_congelada'] == 'true'))]
print('casos', len(rows), 'integridade_congelada divergente da expectativa vigente:', div)

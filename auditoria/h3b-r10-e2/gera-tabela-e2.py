# Gera tabela-resultados-e2.md a partir dos arquivos de resultado publicados (nenhum total escrito à mão, CE16).
# Só entram números determinísticos; os tempos medidos (CE13) ficam em resumo-blocos-e2.json e o relatório os cita
# como medição da execução publicada. Uso: python3 gera-tabela-e2.py > tabela-resultados-e2.md
import csv, json, os
from collections import Counter, OrderedDict
AQUI = os.path.dirname(os.path.abspath(__file__))
def tsv(arq): return list(csv.DictReader(open(os.path.join(AQUI, arq), encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
def js(arq): return json.load(open(os.path.join(AQUI, arq), encoding='utf-8'))
def n(x): return format(x, ',').replace(',', '.')
out = []; p = out.append
p('<!-- gerado por gera-tabela-e2.py a partir dos arquivos de resultado; não editar à mão -->')
# 1. teste de comportamento: 298 casos congelados
R = tsv('resultado-casos-e2.tsv'); M = tsv('matriz-e2.tsv')
comps = list(OrderedDict.fromkeys(m['componente'] for m in M))
p('')
p('**A. Teste de comportamento: 298 casos congelados (matriz-e2.tsv), por componente e sessão**')
p('')
p('| Componente | Casos | Sessão on | Sessão off | Aprovados em todas as sessões |')
p('|---|---|---|---|---|')
for c in comps + ['Total']:
    ids = [m['id'] for m in M if c in ('Total', m['componente'])]
    rr = [r for r in R if r['id'] in set(ids)]
    on = [r for r in rr if r['sessao'] == 'on']; off = [r for r in rr if r['sessao'] == 'off']
    falhos = {r['id'] for r in rr if r['resultado'] != 'OK'}
    p('| %s | %s | %s/%s | %s/%s | %s/%s |' % (c, n(len(ids)), n(sum(r['resultado'] == 'OK' for r in on)), n(len(on)),
      n(sum(r['resultado'] == 'OK' for r in off)), n(len(off)), n(len(set(ids) - falhos)), n(len(ids))))
R1 = tsv('resultado-casos-e2-1a-execucao.tsv')
p('')
p('1ª execução completa (antes de qualquer correção): %s de %s linhas OK; falhas: %s.' % (
  n(sum(r['resultado'] == 'OK' for r in R1)), n(len(R1)),
  ', '.join(sorted('%s/%s' % (r['id'], r['sessao']) for r in R1 if r['resultado'] != 'OK')) or 'nenhuma'))
# 2. complementares
K = tsv('resultado-complementares-e2.tsv')
p('')
p('**B. Casos complementares (escritos depois dos mutantes; não cegos): %s de %s linhas OK** (%s casos × 2 sessões)' % (
  n(sum(r['resultado'] == 'OK' for r in K)), n(len(K)), n(len({r['id'] for r in K}))))
# 3. nomes
N = tsv('resultado-nomes-e2.tsv')
p('')
p('**C. Nomes (CE2/CE9)**')
p('')
p('| Fonte | Nomes | OK | Esperado por classe |')
p('|---|---|---|---|')
for f in ('v3', 'inventario'):
    rr = [r for r in N if r['fonte'] == f]; cc = Counter(r['esperado'] for r in rr)
    p('| %s | %s | %s | %s |' % (f, n(len(rr)), n(sum(r['resultado'] == 'OK' for r in rr)),
      ', '.join('%s %s' % (k, n(v)) for k, v in sorted(cc.items()))))
# 4. codificação
X = [l for l in open(os.path.join(AQUI, 'resultado-codificacao-e2.txt'), encoding='utf-8').read().splitlines() if l.strip()]
p('')
p('**D. Codificação (X01–X10 × t3/tl1/tpol): %s de %s OK**' % (n(sum(' OK ' in l for l in X)), n(len(X))))
# 5. fuzz
F = js('resumo-fuzz-e2.json')
p('')
p('**E. CE1/CE11: fuzz (semente %s), referência = PostgreSQL do mesmo banco e sessão, por token**' % F['semente'])
p('')
p('| Banco | Sessão | Entradas | Erro do PG na sombra | Token aceito pelo PG | DECODIFICAVEL = PG | Conservador (motivo) | NAO_TEXTO | Divergências | > 0x7F por escape fora de UTF8 | Esqueleto fora de UTF8 |')
p('|---|---|---|---|---|---|---|---|---|---|---|')
for b, v in F['bancos'].items():
    for s in ('on', 'off'):
        c = v[s]
        p('| %s (%s) | %s | %s | %s | %s | %s | %s | %s | %s | %s | %s |' % (b, v['codificacao'], s, n(v['entradas']),
          c['erro_pg_na_sombra'] or 0, n(c['pg_aceita_token']), n(c['decodificavel_igual_pg']),
          ', '.join('%s %s' % (k, n(x)) for k, x in sorted(c['conservador'].items())) or '0', n(c['nao_texto']),
          n(c['divergencias']), n(c['nao_ascii_decodificado_fora_utf8']), n(c['esqueleto_fora_utf8'])))
p('')
p('Resultado do fuzz: %s.' % ('aprovado' if F['ok'] else 'REPROVADO'))
# 6. E1 inalterada
E = js('resumo-e1-inalterada-e2.json')
p('')
p('**F. CE8/CE10: saída da E1 com as CTEs da E2 na mesma consulta**')
p('')
p('| Conjunto | Sessão | Linhas | Igual à E1 aprovada | Anotações da E2 |')
p('|---|---|---|---|---|')
for k in sorted(k for k in E if '/' in k):
    v = E[k]; a, s = k.split('/')
    p('| %s | %s | %s | %s | %s |' % (a, s, n(v['linhas']), 'sim' if v['igual_e1_aprovada'] else 'NÃO', n(sum(v['anotacoes'].values()))))
p('')
p('Anotações idênticas nas sessões on e off (SHA-256 de todas as linhas): %s.' % ', '.join(
  '%s %s' % (k, 'sim' if v else 'NÃO') for k, v in sorted(E['CE10_anotacoes_on_igual_off'].items())))
B = js('resumo-blocos-e2.json')
p('')
p('Blocos reais (tpol): E1 byte a byte igual à aprovada em %s de %s execuções (bloco × sessão, jit off e padrão); saída da R9 inalterada na mesma transação em %s de %s.' % (
  n(sum(v['igual_sombra_e1_aprovada'] and v['igual_com_jit_padrao'] for v in B.values())), n(len(B)),
  n(sum(v['saida_r9_na_mesma_transacao_igual'] for v in B.values())), n(len(B))))
p('Anotações por bloco e sessão: %s.' % '; '.join('%s %s' % (k, n(v['anotacoes'])) for k, v in sorted(B.items())))
# 7. mutantes
for arq, tit in (('resultado-mutantes-e2-1a-rodada.tsv', '1ª rodada (antes dos complementares e da correção do §2.7)'),
                 ('resultado-mutantes-e2.tsv', 'rodada final')):
    U = tsv(arq); cc = Counter(r['resultado'] for r in U)
    p('')
    p('**G. CE12: mutantes, %s: %s**' % (tit, '; '.join('%s %s' % (k, n(v)) for k, v in sorted(cc.items()))))
    if any(r['resultado'] != 'MORTO' for r in U):
        p('')
        p('| Mutante | Componente | Descrição | Resultado |')
        p('|---|---|---|---|')
        for r in U:
            if r['resultado'] != 'MORTO': p('| %s | %s | %s | %s |' % (r['mutante'], r['componente'], r['descricao'], r['resultado']))
# 8. CE13 (tempos da execução publicada; a reprodução mede de novo e confere só a meta)
def d(x): return ('%.2f' % x).replace('.', ',')
p('')
p('**H. CE13: desempenho nos blocos reais (tpol), execução publicada em resumo-blocos-e2.json** (razão = (t_r9 + t_E1+E2) / t_r9; meta ≤ 2 e total < 30 s)')
p('')
p('| Bloco | Sessão | t_r9 (s) | E1+E2, jit off (s) | E1+E2, jit padrão (s) | Razão jit off | Razão jit padrão | Total jit off (s) |')
p('|---|---|---|---|---|---|---|---|')
for k, v in sorted(B.items()):
    b, s_ = k.split('/')
    p('| %s | %s | %s | %s | %s | %s | %s | %s |' % (b, s_, d(v['t_r9_s']), d(v['t_sombra_e2_jit_off_s']), d(v['t_sombra_e2_jit_padrao_s']),
      d(v['razao_jit_off']), d(v['razao_jit_padrao']), d(v['total_jit_off_s'])))
print('\n'.join(out))

# Verificador de CONSISTÊNCIA da matriz proposta da E3. NÃO testa comportamento da E3: o código da E3 não existe.
# Conferências por caso (coluna `conferencia`):
#   E1_PREMISSA          a sombra da E1 APROVADA (inalterada), rodada agora no PostgreSQL local, confirma o fato que o caso
#                        pressupõe (SEGUIR = decisão SEGUIR_E2; Gn = portão n acionado nas leituras on e off;
#                        SEM_SEGMENTO = a E1 não acha segmento dinâmico)
#   E2_ANOT              o caso da matriz E2 aprovada (00b0d1b) citado em e2_ref existe e a expectativa dele contém e2_contem
#   ORACULO              a classe esperada na E3 pertence ao esperado_vigente do oráculo v4 para a chave id#grupo; se o caso
#                        declara CONFLITO, a conferência só passa se o conflito for real (classe fora do aceito) e é contada
#                        como CONFLITO, nunca como OK
#   R9_LOCAL_PUBLICADO   o motor r9 exato, rodado agora (linha-de-base-e3.tsv), dá a mesma saída publicada no registro id#grupo
#                        (valida o harness da linha de base)
#   CONTRATO_V5          o contrato de entrada do avaliador C2 da v5 (oraculo_c2_v5.contrato, importado do pacote congelado)
#                        classifica a candidata como o motivo do caso: G8:candidata_ausente ⇔ saida_nula,
#                        G8:candidata_vazia ⇔ saida_vazia; qualquer outro motivo ⇔ contrato sem objeção
#   CANDIDATA_DE_OUTRO   a candidata é a saída publicada de OUTRO registro e difere da saída do registro de origem
#   NENHUMA              sem conferência executável antes da implementação
# Conferências globais: conjuntos de referência (SHA-256 e contagem), lista de 34 espaços, supersede proposto, motor r9.
# Grava resultado-verificacao-e3.tsv, tabela-conferencias-e3.md e tabela-diferencas-r9-e3.md.
# Uso (na pasta auditoria/h3b-r10-e3-desenho): PSQL=... python3 verifica-matriz-e3.py <AUD = auditoria/ de 2e59ed3>
import ast, collections, csv, hashlib, importlib.util, json, os, sys
sys.dont_write_bytecode = True  # não grava __pycache__ no pacote congelado (AUD)
sys.path.insert(0, '../h3b-r10-e1')
from sombra_comum import consulta, roda, linhas
AUD = sys.argv[1]
csv.field_size_limit(10**9)
def tsv(p): return list(csv.DictReader((l for l in open(p, encoding='utf-8') if not l.startswith('# ')), delimiter='\t', quoting=csv.QUOTE_NONE))
M = tsv('matriz-e3-proposta.tsv')
LB = {r['id']: r for r in tsv('linha-de-base-e3.tsv')}
E2 = {r['id']: r for r in tsv('../h3b-r10-e2-desenho/matriz-e2-proposta.tsv')}
OR = {o['chave']: o for o in tsv(f'{AUD}/h3b-r10-desenho-v4/oraculo-r10-v4.tsv')}
PUB = collections.defaultdict(list)
for r in csv.DictReader(open(f'{AUD}/h3b-coleta/resultado-execucao-on.csv', encoding='utf-8', newline='')): PUB[r['id'] + '#' + r['grupo']].append(r)
spec = importlib.util.spec_from_file_location('oraculo_c2_v5', f'{AUD}/h3b-r10-desenho-v5/oraculo_c2_v5.py')
V5 = importlib.util.module_from_spec(spec); spec.loader.exec_module(V5)
def candidata(m):
    c = m['candidata']
    if c.startswith('R9:'): p = PUB[c[3:]]; assert len(p) == 1; return p[0]['obtido']
    return ast.literal_eval(c)
# sombra E1 aprovada, rodada aqui (independente da linha de base)
SB = open('../h3b-r10-e1/sombra-e1.sql', encoding='utf-8').read()
fim = """select r.id, r.decisao, r.portoes, exists (select 1 from sb_seg_din g where g.id = r.id and g.modo = 'on') as dinamico
from sb_resultado r order by r.id"""
ent = [(m['id'], m['entrada'], candidata(m), ast.literal_eval(m['modo_residual'])) for m in M]
E1 = {s: {r['id']: r for r in linhas(roda(consulta(ent, SB, fim), s)[0])} for s in ('on', 'off')}
res = []
def reg(m, conf, ok, nota=''):
    res.append((m['id'], m['componente'], conf, ok if isinstance(ok, str) else ('OK' if ok else 'FALHA'), nota))
for m in M:
    for conf in m['conferencia'].split('+'):
        if conf == 'NENHUMA': reg(m, conf, 'SEM_CONFERENCIA', 'depende do código da E3 (injeção de falha ou regra sem oráculo executável)'); continue
        if conf == 'E1_PREMISSA':
            on, off = E1['on'][m['id']], E1['off'][m['id']]; ok = True
            for p in m['premissa_e1'].split('+'):
                if p == 'SEGUIR': ok &= on['decisao'] == 'SEGUIR_E2' and off['decisao'] == 'SEGUIR_E2'
                elif p == 'SEM_SEGMENTO': ok &= on['dinamico'] == 'f'
                else: ok &= p in on['portoes'].split(',') and p in off['portoes'].split(',')
            reg(m, conf, ok, f"E1 on: {on['decisao']} [{on['portoes']}] dinâmico={on['dinamico']}")
        elif conf == 'E2_ANOT':
            e = E2.get(m['e2_ref']); reg(m, conf, bool(e) and m['e2_contem'] in e['esperado'], e and e['esperado'][:80] or 'caso E2 ausente')
        elif conf == 'ORACULO':
            o = OR.get(m['origem']); ac = o['esperado_vigente'].split('|') if o else []
            if m['oraculo'].startswith('CONFLITO'): reg(m, conf, 'CONFLITO' if o and m['esperado_campo'] not in ac else 'FALHA', f"oráculo aceita {ac}; E3 projeta {m['esperado_campo']} ({m['oraculo']})")
            else: reg(m, conf, bool(o) and m['esperado_campo'] in ac, f'oráculo aceita {ac}')
        elif conf == 'R9_LOCAL_PUBLICADO':
            p = PUB.get(m['origem'], []); lb = LB[m['id']]['r9_obtido'].replace('\\n', '\n').replace('\\t', '\t')
            reg(m, conf, len(p) == 1 and p[0]['obtido'] == lb, 'saída local = publicada' if len(p) == 1 and p[0]['obtido'] == lb else 'diverge')
        elif conf == 'CONTRATO_V5':
            c = V5.contrato({'entrada': m['entrada']}, candidata(m), None)
            alvo = {'G8:candidata_ausente': 'saida_nula', 'G8:candidata_vazia': 'saida_vazia'}.get(m['motivo'])
            reg(m, conf, c == alvo, f'contrato v5: {c}')
        elif conf == 'CANDIDATA_DE_OUTRO':
            k = m['candidata'][3:]; a, b = PUB.get(k, []), PUB.get(m['origem'], [])
            reg(m, conf, k != m['origem'] and len(a) == 1 and len(b) == 1 and a[0]['obtido'] != b[0]['obtido'], f'candidata = saída de {k}')
        else: raise SystemExit('conferência desconhecida ' + conf)
# globais
G = []
def glob(nome, ok, nota=''): G.append((nome, 'OK' if ok else 'FALHA', nota))
for c in tsv('conjuntos-regressao-e3.tsv'):
    p = (AUD + '/' if c['local'] == 'AUD' else '../') + c['arquivo']
    h = hashlib.sha256(open(p, 'rb').read()).hexdigest()
    if p.endswith('.jsonl'): n = sum(1 for l in open(p, encoding='utf-8') if l.strip())
    elif p.endswith('.py'): n = len(V5.ESPACOS)
    elif p.endswith('.sql'): t = open(p, encoding='utf-8').read(); n = sum(t.count("('" + x + ':') for x in ('caso', 'corpus', 'funcao', 'armazenada'))
    elif p.endswith('.csv'): n = sum(1 for _ in csv.DictReader(open(p, encoding='utf-8', newline='')))
    else: n = len(tsv(p))
    glob('conjunto ' + c['conjunto'], h == c['sha256'] and str(n) == c['contagem'], f'sha256 {h[:12]}…, {n} {c["unidade"]}')
k10 = [m for m in M if m['id'] == 'K10'][0]
glob('K10 usa exatamente os 34 caracteres do contrato C2 da v5', candidata(k10) == V5.ESPACOS and len(V5.ESPACOS) == 34)
S = tsv('supersede-e3-proposto.tsv')
e1ids = {json.loads(l)['id'] for f in ('casos-e1.jsonl', 'casos-e1-aud1.jsonl', 'casos-e1-compl.jsonl') for l in open('../h3b-r10-e1/' + f, encoding='utf-8') if l.strip()}
glob('supersede proposto: G8d existe na E1 e R30 no oráculo', 'G8d' in e1ids and 'R30#r8-complemento' in OR and len(S) == 2)
mot = open('linha-de-base-e3.tsv', encoding='utf-8').readline().split()[4]
glob('motor r9 da linha de base = motor da linha de base do v3', mot in open(f'{AUD}/h3b-r10-desenho-v3/linha-de-base-r9-casos-r10-v3.sql', encoding='utf-8').read(), mot[:12] + '…')
glob('linha de base: R9 on = off em todos os casos', all(r['r9_on_igual_off'] == 'true' for r in LB.values()))
glob('linha de base cobre todos os casos da matriz', set(LB) == {m['id'] for m in M})
# saídas
with open('resultado-verificacao-e3.tsv', 'w', encoding='utf-8') as w:
    w.write('id\tcomponente\tconferencia\tresultado\tnota\n')
    for r in res: w.write('\t'.join(x.replace('\t', ' ').replace('\n', ' ') for x in r) + '\n')
    for r in G: w.write('\t'.join(['GLOBAL', '-', r[0], r[1], r[2]]) + '\n')
comp = collections.OrderedDict()
for m in M:
    d = comp.setdefault(m['componente'], collections.Counter()); d['casos'] += 1; d[m['tipo']] += 1
    rs = [r for r in res if r[0] == m['id']]
    if any(r[3] != 'SEM_CONFERENCIA' for r in rs): d['com'] += 1
    else: d['sem'] += 1
    for r in rs: d[r[3]] += 1
L = ['| Componente | Casos especificados | Positivos | Negativos | Adversariais | Casos com conferência executável | Conferências OK | Conflitos declarados | Falhas | Casos sem conferência executável |',
     '|---|---|---|---|---|---|---|---|---|---|']
tot = collections.Counter()
for c, d in comp.items():
    L.append(f"| {c} | {d['casos']} | {d['positivo']} | {d['negativo']} | {d['adversarial']} | {d['com']} | {d['OK']} | {d['CONFLITO']} | {d['FALHA']} | {d['sem']} |"); tot.update(d)
L.append(f"| **Total** | **{tot['casos']}** | {tot['positivo']} | {tot['negativo']} | {tot['adversarial']} | {tot['com']} | {tot['OK']} | {tot['CONFLITO']} | {tot['FALHA']} | {tot['sem']} |")
L.append(''); L.append(f"Conferências globais: {sum(g[1] == 'OK' for g in G)} OK, {sum(g[1] == 'FALHA' for g in G)} falha. "
                       f"**Testes de comportamento da E3 executados: 0** (o código da E3 não existe).")
open('tabela-conferencias-e3.md', 'w', encoding='utf-8').write('\n'.join(L) + '\n')
# diferenças R9 (motor exato, hoje) × E3 proposta, por componente
D = collections.OrderedDict()
for m in M:
    D.setdefault(m['componente'], collections.Counter())[LB[m['id']]['r9_x_e3']] += 1
ks = sorted({k for d in D.values() for k in d}, key=lambda k: (k != 'IGUAL', k))
L = ['| Componente | ' + ' | '.join(k.replace('→', ' → ') for k in ks) + ' |', '|---|' + '---|' * len(ks)]
for c, d in D.items(): L.append(f'| {c} | ' + ' | '.join(str(d[k]) for k in ks) + ' |')
L.append('| **Total** | ' + ' | '.join(str(sum(d[k] for d in D.values())) for k in ks) + ' |')
L.append(''); L.append('Coluna "A → B": a R9 (rodada hoje sobre a entrada, sem candidata) dá A; a E3 proposta projeta B. Projeção do desenho, não execução da E3.')
open('tabela-diferencas-r9-e3.md', 'w', encoding='utf-8').write('\n'.join(L) + '\n')
print('Testes de comportamento da E3 executados: 0 (código da E3 inexistente).')
print(open('tabela-conferencias-e3.md', encoding='utf-8').read())
for g in G: print('GLOBAL', g[1], g[0], g[2])
for r in res:
    if r[3] in ('FALHA', 'CONFLITO'): print(r[3], r[0], r[2], r[4])
sys.exit(1 if any(r[3] == 'FALHA' for r in res) or any(g[1] == 'FALHA' for g in G) else 0)

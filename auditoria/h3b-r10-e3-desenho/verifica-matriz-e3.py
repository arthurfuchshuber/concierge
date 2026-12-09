# Verificador de CONSISTÊNCIA da matriz proposta da E3. NÃO testa comportamento da E3: o código da E3 não existe.
# Conferências por caso (coluna `conferencia`):
#   E1_PREMISSA          a sombra da E1 APROVADA (inalterada), rodada agora no PostgreSQL local nas DUAS sessões
#                        (standard_conforming_strings on e off), confirma o fato que o caso pressupõe em TODAS as leituras
#                        que se aplicam à natureza da premissa (revisão corretiva 1; ver premissa_ok e os autotestes):
#                          SEGUIR        decisão SEGUIR_E2 e nenhum diagnóstico, nas duas sessões;
#                          SEM_SEGMENTO  nenhum segmento dinâmico na leitura léxica on NEM na off, nas duas sessões;
#                          G2–G7         diagnóstico do portão na leitura léxica on E na off (ou registrado como '-',
#                                        isto é, da entrada inteira, que vale para as duas) E decisão OMITIR, nas duas
#                                        sessões;
#                          G1            diagnóstico 'on/off' (o portão compara as leituras) E decisão OMITIR;
#                          G8            diagnóstico presente (o G8 é da candidata, não de uma leitura léxica) E decisão
#                                        OMITIR;
#                        (revisão corretiva 2: portão presente com decisão SEGUIR_E2 é fato contraditório e reprova)
#                        e os fatos das duas sessões têm de ser idênticos.
#   E2_ANOT              o caso da matriz E2 aprovada (00b0d1b) citado em e2_ref existe e a expectativa dele contém e2_contem
#   ORACULO              a classe esperada na E3 pertence ao esperado_vigente do oráculo v4 para a chave id#grupo; se o caso
#                        declara CONFLITO, a conferência só passa se o conflito for real (classe fora do aceito) e é contada
#                        como CONFLITO, nunca como OK. Revisão corretiva 3: se o conflito real é coberto pela sobreposição
#                        PROPOSTA da família R30 (familia_r30_e3.sobreposicao, condições S1–S7, lista fechada), a conferência
#                        é contada como CONFLITO_SUPERSEDE_PROPOSTO: continua não sendo OK (o supersede não está aprovado);
#                        conflito fora da lista continua CONFLITO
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
import familia_r30_e3 as FAM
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
fim = """select r.id, r.decisao, r.portoes,
  coalesce((select string_agg(distinct d.portao || '@' || d.modo, ',') from sb_diag d where d.id = r.id), '') as diag,
  exists (select 1 from sb_seg_din g where g.id = r.id and g.modo = 'on') as din_on,
  exists (select 1 from sb_seg_din g where g.id = r.id and g.modo = 'off') as din_off
from sb_resultado r order by r.id"""
ent = [(m['id'], m['entrada'], candidata(m), ast.literal_eval(m['modo_residual'])) for m in M]
E1 = {s: {r['id']: r for r in linhas(roda(consulta(ent, SB, fim), s)[0])} for s in ('on', 'off')}
# evidência lexical da sobreposição proposta (revisão corretiva 3), nas 4 leituras, para os casos que declaram CONFLITO
FRAG = FAM.carrega_frag(SB); TK = collections.defaultdict(list)
entc = [e for e, m in zip(ent, M) if m['oraculo'].startswith('CONFLITO')]
for s_ in ('on', 'off'):
    for r in linhas(roda(consulta(entc, SB, "select s.id, s.modo, s.n, s.tipo, s.tok from sb_sig3 s order by s.id, s.modo, s.n"), s_)[0]):
        TK[(r['id'], s_, r['modo'])].append((r['tipo'], r['tok']))
SUP = {s['id']: s for s in tsv('supersede-e3-proposto.tsv') if s['origem'] == 'oráculo v4'}
EVM = {m['origem']: FAM.evidencia({(s_, l): FAM.execucoes(TK[(m['id'], s_, l)], FRAG) for s_ in ('on', 'off') for l in ('on', 'off')}) for m in M if m['oraculo'].startswith('CONFLITO')}
def fatos(r):
    """Fatos da E1 numa sessão: decisão, {portão: conjunto de leituras do diagnóstico}, segmento por leitura léxica."""
    d = collections.defaultdict(set)
    for x in filter(None, r['diag'].split(',')):
        g, mo = x.split('@', 1); d[g].add(mo)
    return {'decisao': r['decisao'], 'diag': {k: frozenset(v) for k, v in d.items()},
            'din': {'on': r['din_on'] == 't', 'off': r['din_off'] == 't'}}
def premissa_ok(premissa, sessoes):
    """sessoes: {'on': fatos, 'off': fatos} (sessão = standard_conforming_strings). Devolve (bool, motivo).
    Cada premissa vale em todas as leituras que se aplicam à sua natureza, e os fatos das duas sessões são iguais."""
    if set(sessoes) != {'on', 'off'}: return False, 'faltam sessões'
    if sessoes['on'] != sessoes['off']: return False, 'fatos diferentes entre as sessões scs on e off'
    for p in premissa.split('+'):
        for sess, f in sessoes.items():
            if p == 'SEGUIR':
                if f['decisao'] != 'SEGUIR_E2' or f['diag']: return False, f'SEGUIR falha na sessão {sess}'
            elif p == 'SEM_SEGMENTO':
                for lei in ('on', 'off'):
                    if f['din'][lei]: return False, f'segmento dinâmico na leitura {lei} (sessão {sess})'
            elif p in ('G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8') and f['decisao'] != 'OMITIR':
                return False, f'{p} exige decisão OMITIR (sessão {sess}: {f["decisao"]})'
            elif p in ('G2', 'G3', 'G4', 'G5', 'G6', 'G7'):
                mo = f['diag'].get(p, frozenset())
                if not ('-' in mo or {'on', 'off'} <= mo): return False, f'{p} não está nas duas leituras (sessão {sess}: {sorted(mo)})'
            elif p == 'G1':
                if 'on/off' not in f['diag'].get('G1', frozenset()): return False, f'G1 ausente (sessão {sess})'
            elif p == 'G8':
                if not f['diag'].get('G8'): return False, f'G8 ausente (sessão {sess})'
            else: return False, 'premissa desconhecida ' + p
    return True, 'ok nas duas leituras e nas duas sessões'
def _f(decisao='SEGUIR_E2', diag=None, on=False, off=False):
    return {'decisao': decisao, 'diag': {k: frozenset(v) for k, v in (diag or {}).items()}, 'din': {'on': on, 'off': off}}
def _s(f): return {'on': f, 'off': f}
# AUTOTESTES de premissa_ok (rodam em toda execução; revisão corretiva 1). (nome, premissa, sessões, esperado)
AUTO = [
 ('SEM_SEGMENTO: on sem segmento, off com segmento → reprova', 'SEM_SEGMENTO', _s(_f(on=False, off=True)), False),
 ('SEM_SEGMENTO: on com segmento, off sem segmento → reprova', 'SEM_SEGMENTO', _s(_f(on=True, off=False)), False),
 ('SEM_SEGMENTO: as duas leituras sem segmento → aprova', 'SEM_SEGMENTO', _s(_f()), True),
 ('SEM_SEGMENTO: as duas leituras com segmento → reprova', 'SEM_SEGMENTO', _s(_f(on=True, off=True)), False),
 ('SEM_SEGMENTO: sessões scs divergentes → reprova', 'SEM_SEGMENTO', {'on': _f(), 'off': _f(off=True)}, False),
 ('G6 só na leitura on → reprova', 'G6', _s(_f('OMITIR', {'G6': {'on'}})), False),
 ('G6 só na leitura off → reprova', 'G6', _s(_f('OMITIR', {'G6': {'off'}})), False),
 ('G6 nas duas leituras → aprova', 'G6', _s(_f('OMITIR', {'G6': {'on', 'off'}})), True),
 ('G7 da entrada inteira (-) → aprova', 'G7', _s(_f('OMITIR', {'G7': {'-'}})), True),
 ('G1 exige o diagnóstico on/off → aprova', 'G1', _s(_f('OMITIR', {'G1': {'on/off'}})), True),
 ('G1 ausente → reprova', 'G1', _s(_f('OMITIR', {'G6': {'on', 'off'}})), False),
 ('G8 presente (candidata) → aprova', 'G8', _s(_f('OMITIR', {'G8': {'sql'}})), True),
 ('G8 ausente → reprova', 'G8', _s(_f()), False),
 ('SEGUIR com qualquer diagnóstico → reprova', 'SEGUIR', _s(_f('SEGUIR_E2', {'G8': {'sql'}})), False),
 ('SEGUIR com decisão OMITIR → reprova', 'SEGUIR', _s(_f('OMITIR')), False),
 ('SEGUIR+SEM_SEGMENTO limpo → aprova', 'SEGUIR+SEM_SEGMENTO', _s(_f()), True),
 ('SEGUIR+SEM_SEGMENTO com segmento só em off → reprova', 'SEGUIR+SEM_SEGMENTO', _s(_f(off=True)), False),
 ('G3+G6 com G3 só em on → reprova', 'G3+G6', _s(_f('OMITIR', {'G3': {'on'}, 'G6': {'on', 'off'}})), False),
 ('premissa desconhecida → reprova', 'G9', _s(_f()), False),
 ('regra antiga (só dinamico on) aprovaria on sem / off com: demonstração da lacuna', 'ANTIGA', _s(_f(on=False, off=True)), True),
]
# revisão corretiva 2: coerência entre diagnóstico e decisão da E1, para CADA portão G1–G8
_LEI = {'G1': {'on/off'}, 'G8': {'sql'}}
for _g in ('G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8'):
    _d = {_g: _LEI.get(_g, {'on', 'off'})}
    AUTO.append((f'{_g} presente + decisão SEGUIR_E2 → reprova (contraditório)', _g, _s(_f('SEGUIR_E2', _d)), False))
    AUTO.append((f'{_g} presente + decisão OMITIR → aprova', _g, _s(_f('OMITIR', _d)), True))
for _g in ('G2', 'G3', 'G4', 'G5', 'G7'):
    AUTO.append((f'{_g} da entrada inteira (-) + decisão SEGUIR_E2 → reprova', _g, _s(_f('SEGUIR_E2', {_g: {'-'}})), False))
AUTO += [
 ('G6+G3 com G6 nas duas leituras e decisão SEGUIR_E2 → reprova', 'G3+G6', _s(_f('SEGUIR_E2', {'G3': {'on', 'off'}, 'G6': {'on', 'off'}})), False),
 ('G6 com decisão OMITIR só numa sessão → reprova', 'G6', {'on': _f('OMITIR', {'G6': {'on', 'off'}}), 'off': _f('SEGUIR_E2', {'G6': {'on', 'off'}})}, False),
 ('regra da revisão 1 aprovaria G6 + SEGUIR_E2: demonstração da lacuna', 'REV1', _s(_f('SEGUIR_E2', {'G6': {'on', 'off'}})), True),
]
def _antiga(sessoes): return not sessoes['on']['din']['on']  # regra da entrega 6943679, mantida só para demonstrar a lacuna
def _rev1(sessoes):  # regra da revisão 1 (2e80f5f) para G6, mantida só para demonstrar a lacuna; não decide nada
    if sessoes['on'] != sessoes['off']: return False
    mo = sessoes['on']['diag'].get('G6', frozenset()); return '-' in mo or {'on', 'off'} <= mo
res = []
def reg(m, conf, ok, nota=''):
    res.append((m['id'], m['componente'], conf, ok if isinstance(ok, str) else ('OK' if ok else 'FALHA'), nota))
for m in M:
    for conf in m['conferencia'].split('+'):
        if conf == 'NENHUMA': reg(m, conf, 'SEM_CONFERENCIA', 'depende do código da E3 (injeção de falha ou regra sem oráculo executável)'); continue
        if conf == 'E1_PREMISSA':
            on = E1['on'][m['id']]
            ok, mot = premissa_ok(m['premissa_e1'], {s_: fatos(E1[s_][m['id']]) for s_ in ('on', 'off')})
            reg(m, conf, ok, f"{mot}; E1: {on['decisao']} [{on['diag']}] segmento on={on['din_on']} off={on['din_off']}")
        elif conf == 'E2_ANOT':
            e = E2.get(m['e2_ref']); reg(m, conf, bool(e) and m['e2_contem'] in e['esperado'], e and e['esperado'][:80] or 'caso E2 ausente')
        elif conf == 'ORACULO':
            o = OR.get(m['origem']); ac = o['esperado_vigente'].split('|') if o else []
            if m['oraculo'].startswith('CONFLITO'):
                real = bool(o) and m['esperado_campo'] not in ac
                cob, mot = FAM.sobreposicao(o, SUP, EVM) if real else (False, '-')
                cob = cob and m['esperado_campo'] == 'OMITIDO'
                reg(m, conf, ('CONFLITO_SUPERSEDE_PROPOSTO' if cob else 'CONFLITO') if real else 'FALHA',
                    f"oráculo aceita {ac}; E3 projeta {m['esperado_campo']} ({m['oraculo']}); sobreposição proposta: {mot}" + (' (não aprovada; não conta como OK)' if cob else ''))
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
for nome, prem, sess, esp in AUTO:
    obt = _antiga(sess) if prem == 'ANTIGA' else _rev1(sess) if prem == 'REV1' else premissa_ok(prem, sess)[0]
    glob('autoteste E1_PREMISSA: ' + nome, obt == esp, f'esperado {esp}, obtido {obt}')
k10 = [m for m in M if m['id'] == 'K10'][0]
glob('K10 usa exatamente os 34 caracteres do contrato C2 da v5', candidata(k10) == V5.ESPACOS and len(V5.ESPACOS) == 34)
S = tsv('supersede-e3-proposto.tsv')
e1ids = {json.loads(l)['id'] for f in ('casos-e1.jsonl', 'casos-e1-aud1.jsonl', 'casos-e1-compl.jsonl') for l in open('../h3b-r10-e1/' + f, encoding='utf-8') if l.strip()}
glob('supersede proposto: G8d existe na E1; família = exatamente R30, Q12 e T12, todos no oráculo', 'G8d' in e1ids and [s['id'] for s in S] == ['G8d', 'R30#r8-complemento', 'Q12#r8', 'T12#r7'] and all(k in OR for k in SUP))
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
L = ['| Componente | Casos especificados | Positivos | Negativos | Adversariais | Casos com conferência executável | Conferências OK | Conflitos declarados sem supersede | Conflitos com supersede proposto (não aprovado) | Falhas | Casos sem conferência executável |',
     '|---|---|---|---|---|---|---|---|---|---|---|']
tot = collections.Counter()
for c, d in comp.items():
    L.append(f"| {c} | {d['casos']} | {d['positivo']} | {d['negativo']} | {d['adversarial']} | {d['com']} | {d['OK']} | {d['CONFLITO']} | {d['CONFLITO_SUPERSEDE_PROPOSTO']} | {d['FALHA']} | {d['sem']} |"); tot.update(d)
L.append(f"| **Total** | **{tot['casos']}** | {tot['positivo']} | {tot['negativo']} | {tot['adversarial']} | {tot['com']} | {tot['OK']} | {tot['CONFLITO']} | {tot['CONFLITO_SUPERSEDE_PROPOSTO']} | {tot['FALHA']} | {tot['sem']} |")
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
    if r[3] in ('FALHA', 'CONFLITO', 'CONFLITO_SUPERSEDE_PROPOSTO'): print(r[3], r[0], r[2], r[4])
sys.exit(1 if any(r[3] == 'FALHA' for r in res) or any(g[1] == 'FALHA' for g in G) else 0)

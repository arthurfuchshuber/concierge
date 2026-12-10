# Ferramenta de DESENHO: efeito de retirar `smtp` e/ou `basic` de QUALIFICADOR_FORTE. Gera, numa cópia temporária da
# pasta da E2 9124ecb, a sombra com o léxico reduzido (gera-sombra-e2.py sem alteração) e compara a classe 5.3 com a da
# sombra entregue: 111 nomes do v3, 1.276 do inventário, 47 sondas com smtp/basic e todas as anotações dos 298 casos
# (sessões on e off). A E2 entregue não é tocada. Uso: AUD=<auditoria/ de 2e59ed3> PSQL=... python3 -I -B lexico-smtp-basic.py [saida.tsv]
import sys, os, csv, json, shutil, subprocess, tempfile, importlib.util
AQUI = os.path.dirname(os.path.abspath(__file__)); E2 = os.path.abspath(os.path.join(AQUI, '..', 'h3b-r10-e2')); E1 = os.path.abspath(os.path.join(E2, '..', 'h3b-r10-e1'))
sys.path.insert(0, E2)
from sombra_comum_e2 import anotacoes, sombra
spec = importlib.util.spec_from_file_location('tn', os.path.join(E2, 'testa-nomes-e2.py')); tn = importlib.util.module_from_spec(spec); spec.loader.exec_module(tn)
v3, inv = tn.listas()
SONDAS = ['smtp_key','basic_key','smtpkey','basickey','smtp_keys','basic_keys','smtp_token','basic_token','smtp_secret','basic_secret',
 'smtp_pass','smtppass','SMTPPASS','smtp_password','basic_auth','basicauth','BasicAuth','basic_authorization','smtp_auth','smtpauth',
 'smtp_host','smtp_port','smtp_user','smtp_username','smtp_from','basic_plan','basic_info','basic_tier','smtp_settings','smtp_config',
 'smtp_code','basic_code','smtpKey','basicKey','smtp_api_key','smtp_key_id','basic_key_hint','smtp_session','basic_cookie','basic_pin',
 'smtp_credentials','smtp_credential','basic_hash','smtp_key_name','smtp_key_label','smtp_sid','basicKeyId']
ENT = [(f'{i:05d}|{f}|{n}', 'select ' + tn.ident(n), None) for i, (f, n) in enumerate([('v3', n) for _, n, _ in v3] + [('inventario', n) for _, n, _ in inv] + [('sonda', n) for n in SONDAS])]
T = list(csv.DictReader(open(os.path.join(E2, 'textos-e2.tsv'), encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
CASOS = [(t['id'], t['texto'], None if t['candidata'] in ('-', 'NULL') else t['candidata']) for t in T]
def nomes(sb):
    A, _ = anotacoes(ENT, 'on', None, sb)
    return {a['id']: a['classe'] for a in A if a['componente'] == 'NOME' and json.loads(a['evidencia'])['ref'] == 'k2' and json.loads(a['evidencia'])['leitura'] == 'on'}
def casos(sb):
    return {m: set(tuple(a.values()) for a in anotacoes(CASOS, m, None, sb)[0]) for m in ('on', 'off')}
def variante(retira):
    d = tempfile.mkdtemp(); shutil.copytree(E1, os.path.join(d, 'h3b-r10-e1')); shutil.copytree(E2, os.path.join(d, 'h3b-r10-e2'))
    p = os.path.join(d, 'h3b-r10-e2', 'lexico-e2.tsv'); L = open(p, encoding='utf-8').read().split('\n')
    L2 = [l for l in L if not any(l.startswith(f'QUALIFICADOR_FORTE\t{t}\t') for t in retira)]
    assert len(L) - len(L2) == len(retira); open(p, 'w', encoding='utf-8').write('\n'.join(L2))
    s = os.path.join(d, 'sombra.sql')
    subprocess.run([sys.executable, '-I', '-B', os.path.join(d, 'h3b-r10-e2', 'gera-sombra-e2.py'), os.path.join(d, 'h3b-r10-e2', 'sombra-e2.base.sql'), s], check=True, capture_output=True)
    t = open(s, encoding='utf-8').read(); shutil.rmtree(d); return t
base_n, base_c = nomes(sombra()), casos(sombra())
out = [('variante', 'fonte', 'nome', 'classe_9124ecb', 'classe_variante')]
for n in sorted(base_n):
    if '|sonda|' in n: out.append(('9124ecb', 'sonda', n.split('|')[2], base_n[n], base_n[n]))
res = {}
for nome, retira in (('sem_smtp', ['smtp']), ('sem_basic', ['basic']), ('sem_ambos', ['smtp', 'basic'])):
    sb = variante(retira); n, c = nomes(sb), casos(sb)
    d = [k for k in sorted(set(base_n) | set(n)) if base_n.get(k) != n.get(k)]
    for k in d: out.append((nome, k.split('|')[1], k.split('|')[2], base_n.get(k), n.get(k)))
    res[nome] = {'nomes_alterados': {f: sum(1 for k in d if k.split('|')[1] == f) for f in ('v3', 'inventario', 'sonda')},
                 'anotacoes_298_diferentes': {m: len(base_c[m] ^ c[m]) for m in c}}
# casos de léxico consolidados (af6f3f8): classe esperada com o léxico decidido (Q-LEX-1: sem smtp e basic)
LX = list(csv.DictReader(open(os.path.join(AQUI, 'casos-lexico-consolidados.tsv'), encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
A, _ = anotacoes([(str(i), 'select ' + tn.ident(r['nome']), None) for i, r in enumerate(LX)], 'on', None, variante(['smtp', 'basic']))
ob = {a['id']: a['classe'] for a in A if a['componente'] == 'NOME' and json.loads(a['evidencia'])['ref'] == 'k2' and json.loads(a['evidencia'])['leitura'] == 'on'}
lx_falhas = 0
for i, r in enumerate(LX):
    ok = ob.get(str(i)) == r['classe_esperada']; lx_falhas += not ok
    out.append(('caso_lexico', 'sem_ambos', r['nome'], r['classe_esperada'], ob.get(str(i)) or '-') + (() if ok else ('FALHA',)))
res['casos_lexico_consolidados'] = {'total': len(LX), 'falhas': lx_falhas}
txt = ''.join('\t'.join(map(str, x)) + '\n' for x in out)
if len(sys.argv) > 1: open(sys.argv[1], 'w', encoding='utf-8').write(txt)
print(txt); print(json.dumps(res, indent=1))
assert lx_falhas == 0
assert all(v['nomes_alterados']['v3'] == 0 and v['nomes_alterados']['inventario'] == 0 and not any(v['anotacoes_298_diferentes'].values()) for k, v in res.items() if k.startswith('sem_'))

# Ferramenta de DESENHO: conferência de consistência entre REVISAO2-CONSOLIDADA.md e os artefatos (só leitura).
#   C1  oráculo v4 com o SHA-256 conhecido;
#   C2  supersede-pc1-proposto.tsv: chaves = supersede_necessario de resultado-pc1r.json; valores vigentes = oráculo;
#       deve_sumir não muda; com a proposta como sobreposição, a saída estimada aprova no C2 v5 nas sessões on e off;
#   C3  a tabela de supersedes do documento tem as mesmas chaves e ids do TSV;
#   C4  identificadores: A1..A9, H-E3-1..3, D-R9-COM-1, PC1-R1..R7, TA-1..TA-12, S-PC1-1..7 presentes no documento;
#   C5  hashes citados no documento (`arquivo` ... sha256) = arquivos;
#   C6  commits citados (976429c d02ab8b 1578d2c 07307ee 46115ce e congelamentos anteriores) existem e são ancestrais do
#       HEAD; b423916 (fase 1 refeita) NÃO é ancestral;
#   C7  propriedade P-DOB: no Unicode inteiro, só U+0130 tem minúscula com o, m, i, t ou d fora do ASCII, e nenhuma grafia
#       com U+0130 casa 'omitido' depois de str.lower();
#   C8  a família latente (C01-sql, D04-sql, T05, T06, T07, R21) não tem -- nem /* (afirmação do §7).
# Uso: AUD=<auditoria/ de 2e59ed3> python3 -I -B confere-consistencia-rev2c.py
import csv, hashlib, json, os, re, subprocess, sys, itertools
AQUI = os.path.dirname(os.path.abspath(__file__)); AUD = os.environ['AUD']
csv.field_size_limit(10**9)
sys.path.insert(0, f'{AUD}/h3b-r10-desenho-v5'); import oraculo_c2_v5 as V5
DOC = open(os.path.join(AQUI, 'REVISAO2-CONSOLIDADA.md'), encoding='utf-8').read()
res = {}
def ok(nome, cond): res[nome] = bool(cond); print(('OK    ' if cond else 'FALHA ') + nome)
ORA = f'{AUD}/h3b-r10-desenho-v4/oraculo-r10-v4.tsv'
ok('C1 oráculo SHA-256', hashlib.sha256(open(ORA, 'rb').read()).hexdigest() == 'a74585581f4a49154e749d1771abb07a32cf9410378b48f391a23c9751e107eb')
O = {o['chave']: o for o in csv.DictReader(open(ORA, newline='', encoding='utf-8'), delimiter='\t')}
S = list(csv.DictReader(open(os.path.join(AQUI, 'supersede-pc1-proposto.tsv'), encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
J = json.load(open(os.path.join(AQUI, 'resultado-pc1r.json'), encoding='utf-8'))
ok('C2a chaves = medidas', {s['chave'] for s in S} == set(J['supersede_necessario']))
ok('C2b vigentes = oráculo', all(O[s['chave']]['esperado_vigente'] == s['esperado_vigente'] and O[s['chave']]['deve_permanecer_vigente'] == s['deve_permanecer_vigente'] for s in S))
und = lambda x: re.sub(r'\\(.)', lambda m: {'n': '\n', 'r': '\r', 't': '\t', '\\': '\\'}[m.group(1)], x)
E = {}
for l in list(csv.reader(open(os.path.join(AQUI, 'resultado-pc1r.tsv'), encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))[1:]:
    if l[0] == 'oraculo': E[(l[2], l[1])] = (l[3], und(l[11]))
c2c = True
for s in S:
    o = dict(O[s['chave']], esperado_vigente=s['esperado_proposto'], deve_permanecer_vigente=s['deve_permanecer_proposto'],
             aplica_deve_permanecer=s['aplica_deve_permanecer_proposto'])
    for scs in ('on', 'off'):
        modo, out = E[(s['chave'], scs)]
        ap = V5.avalia(o, out, None, modo, exige_integridade=False)
        antes = V5.avalia(O[s['chave']], out, None, modo, exige_integridade=False)
        c2c &= ap[0] and not antes[0] and all(x not in out for x in V5.itens(O[s['chave']]['deve_sumir_vigente']))
ok('C2c sobreposição aprova, vigente reprova, deve_sumir ausente', c2c)
linhas_doc = [l for l in DOC.splitlines() if l.startswith('| S-PC1-')]
ok('C3 tabela do documento = TSV', sorted((re.match(r'\| (S-PC1-\d) \| (\S+) ', l).groups()) for l in linhas_doc) == sorted((s['id'], s['chave']) for s in S))
ids = [f'A{i}' for i in range(1, 10)] + [f'H-E3-{i}' for i in (1, 2, 3)] + ['D-R9-COM-1'] + [f'PC1-R{i}' for i in range(1, 8)] + [f'TA-{i}' for i in range(1, 13)] + [f'S-PC1-{i}' for i in range(1, 8)]
falt = [i for i in ids if not re.search(re.escape(i) + r'(?![0-9])', DOC)]
ok('C4 identificadores presentes ' + (str(falt) if falt else ''), not falt)
hs = re.findall(r'^\| `([A-Za-z0-9_.-]+)` \|[^\n]*\| ([0-9a-f]{64}) \|$', DOC, re.M)
ok(f'C5 hashes citados ({len(hs)})', len(hs) >= 5 and all(hashlib.sha256(open(os.path.join(AQUI, f), 'rb').read()).hexdigest() == h for f, h in hs))
git = lambda *a: subprocess.run(['git', '-C', AQUI] + list(a), capture_output=True).returncode
anc = ['9d1e54d', 'af6f3f8', '6ae7340', '976429c', 'd02ab8b', '1578d2c', '07307ee', '46115ce']
ok('C6 commits citados e ancestralidade', all(c in DOC for c in anc + ['b423916']) and all(git('merge-base', '--is-ancestor', c, 'HEAD') == 0 for c in anc)
   and git('merge-base', '--is-ancestor', 'b423916', 'HEAD') != 0)
fora = [i for i in range(0x80, 0x110000) if any(ch in 'omitd' for ch in chr(i).lower())]
grafias = (''.join(p) for p in itertools.product(*[(ch, 'İ') if ch == 'i' else (ch,) for ch in 'omitido']))
ok('C7 P-DOB (dobra ASCII = str.lower para omitido)', fora == [0x130] and not any('omitido' in g.lower() for g in grafias if 'İ' in g))
ok('C8 família latente sem -- nem /*', all('--' not in O[k]['entrada'] and '/*' not in O[k]['entrada'] for k in ('C01#157-sql', 'D04#157-sql', 'T05#r7', 'T06#r7', 'T07#r7', 'R21#r8-complemento')))
sys.exit(0 if all(res.values()) else 1)

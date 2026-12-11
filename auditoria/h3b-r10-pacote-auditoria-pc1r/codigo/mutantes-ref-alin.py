# Ferramenta de DESENHO (CA-7): conjunto FECHADO de 30 mutantes da regra ALIN revisada, aplicados ao validador de
# referência (alin_ref.py). Cada mutante tem, declarado ANTES da execução, o grupo de casos que deve matá-lo.
# Critério CA-7: todo mutante é morto (resultado ≠ esperado) por pelo menos um caso do seu grupo declarado.
# Equivalente declarado e fora da lista: trocar candidata_nula com candidata_nao_lexavel (candidata nula não tem
# octetos nem tokens; as duas condições nunca valem juntas).
# Uso: PSQL=... python3 -I -B mutantes-ref-alin.py [saida.tsv]
import os, sys, collections, importlib.util
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
import exporta_alin as X, alin_ref as A
src = open(os.path.join(AQUI, 'verifica-casos-revisao1.py'), encoding='utf-8').read()
src = src[:src.index('ent = [(i, t, c,')]          # só a carga dos 116 casos (sem a execução)
G = {'__file__': os.path.join(AQUI, 'verifica-casos-revisao1.py')}; exec(compile(src, 'verifica-casos-revisao1.py', 'exec'), G)
casos, fmt = G['casos'], G['fmt']
MUTANTES = [
    ('MR01', 'limite 262.143 (262.144 deixa de ser lexável)', ['AL-R1-F01', 'AL-R1-F03']),
    ('MR02', 'limite 262.145', ['AL-R1-F02']),
    ('MR03', 'limite contado em caracteres, não octetos', ['AL-R1-F04']),
    ('MR04', 'comentários ignorados (regra consolidada)', ['AL-R1-C01', 'AL-R1-C02', 'AL-R1-C03', 'AL-R1-C05']),
    ('MR05', 'comentários não comparados', ['AL-R1-C01', 'AL-R1-C02', 'AL-R1-C03', 'AL-R1-C04', 'AL-R1-C07', 'AL-R1-C09', 'AL-R1-C15']),
    ('MR06', 'posição do comentário ignorada', ['AL-R1-C09']),
    ('MR07', 'sem comentario_nao_verificavel', ['AL-R1-C05', 'AL-R1-C08']),
    ('MR08', 'forma de marcador sensível a maiúsculas', ['AL-R1-P09', 'AL-R1-B11']),
    ('MR09', "prefixos E/U&/N aceitos como marcador", ['AL-R1-P01', 'AL-R1-P02', 'AL-R1-P05']),
    ('MR10', 'literal dólar fora da forma de marcador', ['AL-R1-P03', 'AL-R1-P04']),
    ('MR11', 'sem ignorar espaço inicial do corpo', ['AL-R1-P11']),
    ('MR12', 'marcador solto sem ] vira esqueleto', ['AL-R1-B03']),
    ('MR13', 'sem conferência do que vem depois do ]', ['AL-R1-B05', 'AL-R1-B15']),
    ('MR14', 'sem conferência do que vem antes do [', ['AL-R1-B08']),
    ('MR15', 'token de erro da E1 não torna a candidata não lexável', ['AL-R1-X01', 'AL-R1-X02', 'AL-R1-X03', 'AL-R1-X04', 'AL-R1-X05', 'AL-R1-X06', 'AL-R1-C13', 'AL-F05']),
    ('MR16', 'comentario_divergente antes de esqueleto_diferente', ['AL-R1-C11']),
    ('MR17', 'marcador_invalido antes de comentario_divergente', ['AL-R1-C12']),
    ('MR18', 'texto_com_marcador antes de candidata_nao_lexavel', ['AL-R1-X07']),
    ('MR19', 'marcador reconhecido por prefixo (G-2 da 9124ecb)', ['AL-D06', 'AL-D07', 'AL-D08']),
    ('MR20', 'colapso parcial aceito (G-4)', ['AL-P04', 'AL-P05']),
    ('MR21', 'sem comparação de conteúdo (G-1)', ['AL-D01', 'AL-D02', 'AL-D03', 'AL-R1-P14']),
    ('MR22', 'marcadores a mais aceitos (G-3)', ['AL-E05']),
    ('MR23', 'motivo do último conflito no texto, não do primeiro', ['AL-Q07', 'AL-Q08']),
    ('MR24', 'comparação sem distinguir caixa', ['AL-D05']),
    ('MR25', 'comparação decodificada', ['AL-D03']),
    ('MR26', 'literal não contado sem conferência (variante B)', ['AL-A01', 'AL-A02', 'AL-A03', 'AL-A04', 'AL-X01', 'AL-D10']),
    ('MR27', 'máscara interna aceita (variante C)', ['AL-D04', 'AL-A05']),
    ('MR28', 'esqueleto_diferente antes de texto_com_marcador', ['AL-Q03']),
    ('MR29', 'marcador_invalido antes de esqueleto_diferente', ['AL-Q04']),
    ('MR30', 'marcador_invalido só depois dos conflitos de fenda', ['AL-Q06']),
]
# contagem da E2 por caso e leitura (uma exportação; a sessão on basta: a leitura é a dimensão léxica)
R, _ = X.exporta(ent=[(i, t, c, 'sql') for i, _, t, c, _ in casos], scs='on')
K = {}
for r in R:
    ns = sorted(n for x in r['fendas'] if x['lado'] == 'o' for n in (x['ns'] or []))
    pos = {n: k for k, n in enumerate(ns)}; K[(r['id'], r['modo'])] = {pos[n] for n in r['contados'] if n in pos}
def roda():
    return {(i, m): fmt(A.avalia(t, c, m, rev=True, K=K[(i, m)])) for i, _, t, c, esp in casos for m in ('on', 'off')}
A.MUT.clear(); base = roda()
esp = {(i, m): e[m] for i, _, _, _, e in casos for m in ('on', 'off')}
assert base == esp, [k for k in base if base[k] != esp[k]]
lin = []; vivos = []
for mid, desc, grupo in MUTANTES:
    A.MUT.clear(); A.MUT.add(mid); res = roda(); A.MUT.clear()
    mortos = sorted({i for (i, m) in res if res[(i, m)] != esp[(i, m)]})
    no_grupo = sorted(set(mortos) & set(grupo))
    lin.append((mid, desc, ' '.join(grupo), str(len(mortos)), ' '.join(no_grupo) or '-', 'MORTO' if no_grupo else 'VIVO'))
    if not no_grupo: vivos.append(mid)
txt = 'mutante\tdescricao\tgrupo_declarado\tcasos_que_matam\tmortos_no_grupo\tresultado\n' + ''.join('\t'.join(x) + '\n' for x in lin)
if len(sys.argv) > 1: open(sys.argv[1], 'w', encoding='utf-8').write(txt)
print(txt); print('vivos:', vivos)
sys.exit(0 if not vivos else 1)

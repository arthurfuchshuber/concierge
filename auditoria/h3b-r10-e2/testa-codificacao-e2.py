# Complementar (escrito antes da 1ª execução completa; não faz parte dos 298 congelados): garantia 2 da §2.2 e
# D-E2-3 em servidores não UTF8. Mesmos textos em t3 (UTF8), tl1 (LATIN1) e tpol (SQL_ASCII); esperado por banco.
# Fora de UTF8: só ASCII decodifica (não ASCII → NAO_DECODIFICAVEL, motivo codificacao_nao_utf8) e nome com
# caractere não ASCII fica sem esqueleto (AMBIGUO, caractere_nao_ascii). Nenhuma execução pode falhar.
import json, sys
from sombra_comum_e2 import anotacoes
NU8 = ('tl1', 'tpol')
CASOS = [  # (id, texto, componente, esperado em UTF8, esperado fora de UTF8)
    ('X01', "select E'caf\\u00e9'", 'DEC', 'DECODIFICAVEL:café', 'NAO_DECODIFICAVEL:codificacao_nao_utf8'),
    ('X02', "select E'\\xC3\\xA9'", 'DEC', 'DECODIFICAVEL:é', 'NAO_DECODIFICAVEL:codificacao_nao_utf8'),
    ('X03', "select E'p\\x61ss'", 'DEC', 'DECODIFICAVEL:pass', 'DECODIFICAVEL:pass'),
    ('X04', "select E'\\uD83D\\uDE00'", 'DEC', 'DECODIFICAVEL:😀', 'NAO_DECODIFICAVEL:codificacao_nao_utf8'),
    ('X05', "select U&'caf\\00e9'", 'DEC', 'DECODIFICAVEL:café', 'NAO_DECODIFICAVEL:codificacao_nao_utf8'),
    ('X06', "select E'\\351'", 'DEC', 'NAO_DECODIFICAVEL:utf8_invalido', 'NAO_DECODIFICAVEL:codificacao_nao_utf8'),
    ('X07', 'select pàssword', 'NOME', 'FORTE', 'AMBIGUO'),
    ('X08', 'select café_status', 'NOME', 'NENHUM', 'AMBIGUO'),
    ('X09', 'select api_key', 'NOME', 'FORTE', 'FORTE'),
    ('X10', "select concat(E'p\\u00e1', 'ss')", 'DOBRA', 'DOBRA:páss', 'NAO_DOBRAVEL:nao_decodificavel'),
]
def obtido(A, cid, comp):
    L = [a for a in A if a['id'] == cid and a['componente'] == comp and json.loads(a['evidencia'])['leitura'] == 'on']
    if comp == 'DEC': L = [a for a in L if json.loads(a['evidencia'])['tipo'] in ('literal', 'literal_dolar')]
    if comp == 'NOME': L = [a for a in L if json.loads(a['evidencia'])['ref'] == 'k2']
    L.sort(key=lambda a: int(a['posicao'] or 0))
    if not L: return 'SEM_ANOTACAO'
    a = L[0]; e = json.loads(a['evidencia'])
    if comp == 'DEC': return a['classe'] + ':' + (a['valor'] if a['classe'] == 'DECODIFICAVEL' else str(e['motivo']))
    if comp == 'DOBRA': return a['classe'] + ':' + (a['valor'] if a['classe'] == 'DOBRA' else str(e['motivo']))
    return a['classe']
def executa(sombra_sql=None):
    res = []
    for banco in ('t3',) + NU8:
        try:
            A, _ = anotacoes([(c[0], c[1], None) for c in CASOS], 'on', banco, sombra_sql)
        except RuntimeError as e:
            res.append((banco, '*', 'execução', 'sem erro', 'ERRO ' + str(e)[:200], False)); continue
        for cid, txt, comp, eu8, enu8 in CASOS:
            esp = eu8 if banco == 't3' else enu8; ob = obtido(A, cid, comp)
            res.append((banco, cid, comp, esp, ob, ob == esp))
    return res
if __name__ == '__main__':
    sb = open(sys.argv[2], encoding='utf-8').read() if len(sys.argv) > 2 and sys.argv[1] == '--sombra' else None
    res = executa(sb)
    for r in res: print('%-5s %-4s %-5s %-5s esperado=%s obtido=%s' % (r[0], r[1], r[2], 'OK' if r[5] else 'FALHA', r[3], r[4]))
    sys.exit(0 if all(r[5] for r in res) else 1)

# Teste de comportamento da E2: compara sb2_anot com a coluna `esperado` dos 298 casos (matriz-e2.tsv congelada em
# 145e5a2), pelo contrato do CONGELAMENTO-E2.md §5. Textos de textos-e2.tsv (gerados antes do código). Cada caso roda
# nas sessões indicadas (scs on/off); compara-se a anotação da leitura igual à sessão.
# Uso: python3 testa-casos-e2.py [saida.tsv] [--sombra arquivo]   (sai 0 só se 298/298 em todas as sessões)
import csv, json, os, re, sys
from sombra_comum_e2 import anotacoes, AQUI
def carrega():
    M = {r['id']: r for r in csv.DictReader(open(os.path.join(AQUI, 'matriz-e2.tsv'), encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE)}
    T = list(csv.DictReader(open(os.path.join(AQUI, 'textos-e2.tsv'), encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
    return M, T
def ev(a): return json.loads(a['evidencia'])
def primeira_palavra(s): return re.split(r'[\s;(]', s.strip(), maxsplit=1)[0]
def julga(caso, texto, A, scs):
    """A: anotações da entrada na leitura = sessão. Devolve (ok, obtido)."""
    comp, esp, ctx = caso['componente'], caso['esperado'], caso['contexto']
    por = lambda c: sorted([a for a in A if a['componente'] == c], key=lambda a: (int(a['posicao'] or 0), -len(a['alvo'] or '')))
    if comp == 'DEC':
        L = [a for a in por('DEC') if ev(a)['tipo'] in ('literal', 'literal_dolar')]
        if not L: return False, 'sem_literal'
        a = L[0]; ob = a['classe'] + (':' + json.dumps(a['valor'], ensure_ascii=False) if a['classe'] == 'DECODIFICAVEL' else '')
        if esp.startswith('"'): return a['classe'] == 'DECODIFICAVEL' and a['valor'] == json.loads(esp), ob
        if esp in ('NAO_DECODIFICAR', 'REJEITADO'): return a['classe'] == 'NAO_DECODIFICAVEL', ob
        if esp == 'NAO_TEXTO': return a['classe'] == 'NAO_TEXTO', ob
        return False, 'esperado_fora_do_contrato'
    if comp == 'NOME':
        L = [a for a in por('NOME') if ev(a)['ref'] == 'k2']
        if not L: return False, 'sem_nome'
        return L[0]['classe'] == esp, L[0]['classe'] + ' (' + str(ev(L[0])['passo']) + ')'
    if comp == 'PAPEL':
        L = [a for a in por('PAPEL') if a['alvo'] == caso['entrada']]
        if not L: return False, 'sem_papel'
        return L[0]['classe'] == primeira_palavra(esp), L[0]['classe']
    if comp == 'POS':
        L = [a for a in por('POS') if a['alvo'] == ctx]
        if esp == 'NAO_IDENTIFICADOR': return not L, (L[0]['classe'] if L else 'NAO_IDENTIFICADOR')
        if not L: return False, 'sem_posicao'
        return L[0]['classe'] == esp, L[0]['classe']
    if comp == 'DOBRA':
        L = por('DOBRA')
        if not L: return False, 'sem_dobra'
        a = L[0]; e = ev(a)
        ob = 'DOBRA:' + json.dumps(a['valor'], ensure_ascii=False) if a['classe'] == 'DOBRA' else 'NAO_DOBRAVEL:' + str(e['motivo'])
        if esp.startswith('"'): return a['classe'] == 'DOBRA' and a['valor'] == json.loads(esp), ob
        m = re.fullmatch(r'motivo=(\w+)', ctx)
        return esp == 'NAO_DOBRAVEL' and m is not None and a['classe'] == 'NAO_DOBRAVEL' and e['motivo'] == m.group(1), ob
    if comp == 'DIN':
        L = por('DIN')
        m = re.fullmatch(r'SEM_SEGMENTO \(dobra: (.*)\)', esp)
        if m:
            D = por('DOBRA')
            ob = 'segmentos=%d; dobra=%s' % (len(L), D[0]['valor'] if D else None)
            return not L and bool(D) and D[0]['classe'] == 'DOBRA' and D[0]['valor'] == m.group(1), ob
        # segmento examinado: o primeiro (por posição) que tem corrida de constantes; senão o primeiro
        C = [a for a in L if ev(a)['corridas'] is not None] or L
        if not C: return False, 'sem_segmento'
        return C[0]['valor'] == esp, C[0]['valor']
    if comp == 'ALIN':
        L = por('ALIN')
        if not L: return False, 'sem_alinhamento'
        a = L[0]; ok = a['classe'] == primeira_palavra(esp)
        m = re.search(r'(\d+)/(\d+)', esp)
        if m: ok = ok and a['valor'] == m.group(0)
        return ok, a['classe'] + ' ' + a['valor'] + (' ' + ev(a)['motivo'] if ev(a)['motivo'] else '')
    return False, 'componente_desconhecido'
def executa(sombra_sql=None, banco=None):
    M, T = carrega()
    res, tempos, brutas = [], {}, {}
    for scs in ('on', 'off'):
        casos = [t for t in T if scs in t['scs'].split(',')]
        ents = [(t['id'], t['texto'], None if t['candidata'] in ('NULL', '-', '') else t['candidata']) for t in casos]
        A, dt = anotacoes(ents, scs, banco, sombra_sql); tempos[scs] = dt; brutas[scs] = A
        for t in casos:
            AA = [a for a in A if a['id'] == t['id'] and ev(a)['leitura'] == scs]
            ok, ob = julga(M[t['id']], t['texto'], AA, scs)
            res.append((t['id'], t['componente'], scs, M[t['id']]['esperado'], ob, ok))
    return res, tempos, brutas
if __name__ == '__main__':
    args = sys.argv[1:]; sb = None
    if '--sombra' in args: i = args.index('--sombra'); sb = open(args[i + 1], encoding='utf-8').read(); del args[i:i + 2]
    res, tempos, _ = executa(sb)
    if args:
        with open(args[0], 'w', encoding='utf-8') as f:
            f.write('id\tcomponente\tsessao\tesperado\tobtido\tresultado\n')
            for r in res: f.write('\t'.join([r[0], r[1], r[2], r[3], r[4], 'OK' if r[5] else 'FALHA']) + '\n')
    from collections import Counter
    tot = Counter((r[1], r[2]) for r in res); ok = Counter((r[1], r[2]) for r in res if r[5])
    for k in sorted(tot): print('%-6s %-3s %3d/%3d' % (k[0], k[1], ok[k], tot[k]))
    for r in res:
        if not r[5]: print('FALHA', r[0], r[2], '| esperado:', r[3], '| obtido:', r[4])
    ids = {r[0] for r in res}; falhos = {r[0] for r in res if not r[5]}
    print('casos: %d; aprovados em todas as sessões: %d; tempos: %s' % (len(ids), len(ids - falhos), {k: round(v, 2) for k, v in tempos.items()}))
    sys.exit(0 if not falhos and len(ids) == 298 else 1)

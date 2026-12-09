# Casos complementares da E2, escritos DEPOIS do código e da 1ª rodada de mutantes (não cegos; CONGELAMENTO-E2.md §6:
# arquivo próprio, a matriz de 298 não muda). Cada um mata um mutante sobrevivente e tem o esperado tirado do texto do
# desenho aprovado (coluna justificativa). Mesmo contrato do testa-casos-e2.py (julga), com duas extensões só aqui:
#   * DIN: '*' no esperado casa qualquer texto (motivo de INDETERMINADO que o desenho não fixa);
#   * ALIN: se motivo_esperado vier preenchido, o motivo da anotação também tem de ser igual.
# Uso: python3 testa-complementares-e2.py [saida.tsv] [--sombra arquivo]
import csv, fnmatch, importlib.util, os, sys
from sombra_comum_e2 import anotacoes, AQUI
spec = importlib.util.spec_from_file_location('tc', os.path.join(AQUI, 'testa-casos-e2.py'))
tc = importlib.util.module_from_spec(spec); spec.loader.exec_module(tc)
def carrega():
    return list(csv.DictReader(open(os.path.join(AQUI, 'casos-complementares-e2.tsv'), encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
def executa(sombra_sql=None, banco=None):
    C = carrega(); res = []
    for scs in ('on', 'off'):
        casos = [c for c in C if scs in c['scs'].split(',')]
        ents = [(c['id'], c['texto'], None if c['candidata'] in ('NULL', '-', '') else c['candidata']) for c in casos]
        A, _ = anotacoes(ents, scs, banco, sombra_sql)
        for c in casos:
            AA = [a for a in A if a['id'] == c['id'] and tc.ev(a)['leitura'] == scs]
            if c['componente'] == 'DIN' and '*' in c['esperado']:
                D = sorted([a for a in AA if a['componente'] == 'DIN'], key=lambda a: int(a['posicao'] or 0))
                D = [a for a in D if tc.ev(a)['corridas'] is not None] or D
                ob = D[0]['valor'] if D else 'sem_segmento'
                ok = bool(D) and fnmatch.fnmatchcase(ob, c['esperado'].replace('(', '[(]').replace(')', '[)]'))
            else:
                ok, ob = tc.julga(c, c['texto'], AA, scs)
            if c['componente'] == 'ALIN' and c['motivo_esperado']:
                L = [a for a in AA if a['componente'] == 'ALIN']
                mot = tc.ev(L[0])['motivo'] if L else None
                ok = ok and mot == c['motivo_esperado']
            res.append((c['id'], c['componente'], scs, c['esperado'], ob, ok))
    return res
if __name__ == '__main__':
    args = sys.argv[1:]; sb = None
    if '--sombra' in args: i = args.index('--sombra'); sb = open(args[i + 1], encoding='utf-8').read(); del args[i:i + 2]
    res = executa(sb)
    if args:
        with open(args[0], 'w', encoding='utf-8') as f:
            f.write('id\tcomponente\tsessao\tesperado\tobtido\tresultado\n')
            for r in res: f.write('\t'.join([r[0], r[1], r[2], r[3], r[4], 'OK' if r[5] else 'FALHA']) + '\n')
    for r in res: print('%-5s %-5s %-3s %-5s esperado=%s | obtido=%s' % (r[0], r[1], r[2], 'OK' if r[5] else 'FALHA', r[3], r[4]))
    print('complementares: %d de %d' % (sum(r[5] for r in res), len(res))); sys.exit(0 if all(r[5] for r in res) else 1)

# Conferência de FORMATO dos casos congelados da correção F-1/F-2 (não valida comportamento: só estrutura do arquivo).
import csv, hashlib, sys, collections
A = 'casos-correcao-f1f2.tsv'
SHA = open('CONGELAMENTO-F1F2.md', encoding='utf-8').read().split('sha256 `')[1].split('`')[0]
ok = hashlib.sha256(open(A, 'rb').read()).hexdigest() == SHA
R = list(csv.DictReader(open(A, encoding='utf-8', newline=''), delimiter='\t', quoting=csv.QUOTE_NONE))
G = collections.Counter(r['grupo'] for r in R)
ok &= G == {'F1': 18, 'F2': 22, 'NC': 8, 'PA': 6, 'AP': 5} and len({r['id'] for r in R}) == len(R) == 59
ok &= all(r['esperado_estado'] in ('INALTERADO_PC1', 'MASCARADO_PC1', 'OMITIDO_PC1', 'INDETERMINADO') for r in R)
ok &= all((r['esperado_texto'] == 'OM') == (r['esperado_estado'] == 'OMITIDO_PC1') for r in R if r['grupo'] != 'AP')
ok &= any('real:pg_get_functiondef' in r['origem'] and '-- fim$function$' in r['texto'] for r in R)
print('casos', len(R), dict(G), 'OK' if ok else 'FALHA'); sys.exit(0 if ok else 1)

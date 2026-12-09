# Gera textos-e2.tsv: o texto SQL que cada caso da matriz congelada (matriz-e2.tsv) entrega à sombra E1+E2, a leitura
# de standard_conforming_strings e a candidata do alinhamento. Regra fixada no congelamento (antes do código):
#   POS e DIN: a entrada é o texto; ALIN: a entrada é o texto e a candidata vem do contexto ('candidata=NULL' = nula);
#   NOME e PAPEL com contexto "entre aspas" e entrada sem aspas: a entrada vai entre aspas duplas ("" dobrado);
#   demais: 'select ' + entrada. scs vem do contexto 'scs=on|off' (DEC); nos outros componentes, on e off.
import csv, sys
csv.field_size_limit(10**9)
M = list(csv.DictReader(open('matriz-e2.tsv', encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
out = ['id\tcomponente\ttexto\tscs\tcandidata']
for m in M:
    c, e, ctx = m['componente'], m['entrada'], m['contexto']
    cand = '-'
    if c in ('POS', 'DIN'): t = e
    elif c == 'ALIN':
        t = e; cand = ctx[len('candidata='):]; assert ctx.startswith('candidata=')
    else:
        if c in ('NOME', 'PAPEL') and ctx.startswith('entre aspas') and not e.startswith('"'): e = '"' + e.replace('"', '""') + '"'
        t = 'select ' + e
    scs = ctx.split('=')[1] if ctx.startswith('scs=') else 'on,off'
    for x in (t, cand): assert '\t' not in x and '\n' not in x
    out.append('\t'.join([m['id'], c, t, scs, cand]))
open('textos-e2.tsv', 'w', encoding='utf-8').write('\n'.join(out) + '\n')
print('textos', len(out) - 1)

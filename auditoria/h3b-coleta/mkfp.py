# Inspeção dos falsos positivos: compara, item a item, a revisão 6 (inspecao-repositorio-saida.r6.csv) e a 7.
import csv
csv.field_size_limit(10**9)
r6={}
for r in csv.DictReader(open('inspecao-repositorio-saida.r6.csv')): r6.setdefault((r['tipo'],r['nome']),[]).append(r['resultado'])
r7={}
for r in csv.DictReader(open('inspecao-repositorio-saida-on.csv')): r7.setdefault((r['tipo'],r['nome']),[]).append((r['resultado'],r['modo'],r['motivo_modo_texto']))
L=["# Inspeção dos falsos positivos no código real do repositório (main 4e55162)","",
"Gerado por `mkfp.py` a partir de `inspecao-repositorio-saida.r6.csv` (revisão 6) e `inspecao-repositorio-saida-on.csv` (revisão 7). Funções entram no campo `definicao`; políticas, no campo `qual`.","",
f"- Revisão 6: {sum(v.count('MASCARADO') for v in r6.values())} itens mascarados, {sum(v.count('OMITIDO') for v in r6.values())} omitidos, de {sum(len(v) for v in r6.values())}.",
f"- Revisão 7: {sum(1 for v in r7.values() for x in v if x[0]=='MASCARADO')} mascarados, {sum(1 for v in r7.values() for x in v if x[0]=='OMITIDO')} omitidos, de {sum(len(v) for v in r7.values())}; {sum(1 for v in r7.values() for x in v if x[1]=='sql')} lidos no modo SQL e {sum(1 for v in r7.values() for x in v if x[1]=='texto')} no modo texto.","",
"## Itens que a revisão 6 alterava","","| Tipo | Nome | Revisão 6 | Revisão 7 | Modo na revisão 7 |","|---|---|---|---|---|"]
for k,v in sorted(r6.items()):
    if any(x!='INALTERADO' for x in v):
        L.append(f"| {k[0]} | {k[1]} | {', '.join(v)} | {', '.join(x[0] for x in r7[k])} | {', '.join(x[1] for x in r7[k])} |")
L+=["","## Itens lidos no modo texto na revisão 7","","| Tipo | Nome | Resultado | Motivo |","|---|---|---|---|"]
for k,v in sorted(r7.items()):
    for x in v:
        if x[1]!='sql': L.append(f"| {k[0]} | {k[1]} | {x[0]} | {x[2]} |")
open('inspecao-falsos-positivos.md','w').write('\n'.join(L)+'\n'); print('\n'.join(L[:8]))

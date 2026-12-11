# Inspeção dos falsos positivos: compara, item a item, as revisões 6, 7 e 8 sobre o código do repositório.
import csv,re
csv.field_size_limit(10**9)
def load(f):
    d={}
    for r in csv.DictReader(open(f)): d.setdefault((r['tipo'],r['nome']),[]).append(r)
    return d
r6=load('inspecao-repositorio-saida.r6.csv'); r7=load('inspecao-repositorio-saida.r7.csv'); r8=load('inspecao-repositorio-saida.r8.csv'); r9=load('inspecao-repositorio-saida-on.csv')
def cnt(d,v): return sum(1 for x in d.values() for r in x if r['resultado']==v)
L=["# Inspeção dos falsos positivos no código real do repositório (main 4e55162)","",
"Gerado por `mkfp9.py` a partir de `inspecao-repositorio-saida.r6.csv`, `inspecao-repositorio-saida.r7.csv`, `inspecao-repositorio-saida.r8.csv` e `inspecao-repositorio-saida-on.csv` (revisão 9). Funções entram no campo `definicao`; políticas, no campo `qual`. O código do repositório não contém segredo: todo item alterado é falso positivo.","",
f"- Revisão 6: {cnt(r6,'MASCARADO')} mascarados, {cnt(r6,'OMITIDO')} omitidos, de {sum(len(v) for v in r6.values())}.",
f"- Revisão 7: {cnt(r7,'MASCARADO')} mascarados, {cnt(r7,'OMITIDO')} omitidos, de {sum(len(v) for v in r7.values())}.",
f"- Revisão 8: {cnt(r8,'MASCARADO')} mascarados, {cnt(r8,'OMITIDO')} omitidos, de {sum(len(v) for v in r8.values())}.",
f"- Revisão 9: {cnt(r9,'MASCARADO')} mascarados, {cnt(r9,'OMITIDO')} omitidos, de {sum(len(v) for v in r9.values())}; {sum(1 for v in r9.values() for r in v if r['modo']=='sql')} lidos no modo SQL e {sum(1 for v in r9.values() for r in v if r['modo']=='texto')} no modo texto. Saída da r9 idêntica à da r8 byte a byte: {open('inspecao-repositorio-saida.r8.csv','rb').read()==open('inspecao-repositorio-saida-on.csv','rb').read()}.","",
"## Itens alterados em alguma revisão","","| Tipo | Nome | Revisão 6 | Revisão 7 | Revisão 8 | Revisão 9 | Modo na r9 |","|---|---|---|---|---|---|---|"]
for k in sorted(set(r6)|set(r8)|set(r9)):
    a=[r['resultado'] for r in r6.get(k,[])]; b=[r['resultado'] for r in r7.get(k,[])]; c=[r['resultado'] for r in r8.get(k,[])]; d=[r['resultado'] for r in r9.get(k,[])]
    if any(x!='INALTERADO' for x in a+b+c+d):
        L.append(f"| {k[0]} | {k[1]} | {', '.join(a)} | {', '.join(b)} | {', '.join(c)} | {', '.join(d)} | {', '.join(r['modo'] for r in r9.get(k,[]))} |")
L+=["","## Trechos mascarados na revisão 9 (falsos positivos documentados, os mesmos da r8)",""]
for k,v in sorted(r9.items()):
    for r in v:
        if r['resultado']!='INALTERADO':
            L.append(f"- **{k[1]}** ({r['resultado']}):")
            for m in re.finditer(r'.{0,80}\[omitido[^\]]*\].{0,40}',r['texto_protegido']): L.append("  - `"+m.group(0).replace('\n','⏎').replace('`',"'")+"`")
L+=["","## Itens lidos no modo texto na revisão 9","","| Tipo | Nome | Resultado | Motivo |","|---|---|---|---|"]
for k,v in sorted(r9.items()):
    for r in v:
        if r['modo']!='sql': L.append(f"| {k[0]} | {k[1]} | {r['resultado']} | {r['motivo_modo_texto']} |")
open('inspecao-falsos-positivos.md','w').write('\n'.join(L)+'\n'); print('\n'.join(L))

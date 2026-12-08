# Gera resultado-adversariais.md e resultado-armazenadas.md direto dos CSVs do psql (sem edição manual).
import csv,collections,re
csv.field_size_limit(10**9)
c=lambda x:('`'+x.replace('|','\\|').replace('\n','⏎').replace('`',"'")+'`') if x else ''
# --- adversariais
R={r:{x['id']:x for x in csv.DictReader(open(f'adversariais-{r}-on.csv'))} for r in ('r8','r9')}
same={r:open(f'adversariais-{r}-on.csv','rb').read()==open(f'adversariais-{r}-off.csv','rb').read() for r in R}
def cl(x):
    if x['segredo_ausente']=='f': return 'VAZA'
    return 'ok' if x['aprovado']=='t' else ('falso positivo' if x['id'].startswith('F') else 'estrutura')
L=["# R9A · casos adversariais: resultado da execução (motor r9 exato, comparado ao r8)","",
   "Gerado por `mktabelas.py` a partir de `adversariais-r9-on.csv` e `adversariais-r8-on.csv` (psql --csv). Casos congelados no commit `a83434a`, antes da execução.",
   f"ON e OFF idênticos byte a byte: r8 {same['r8']}, r9 {same['r9']}.","",
   "| ID | Condição | Classe r9 | Segredo ausente r9 | Estrutura | Situação r9 | Situação r8 | Saída r9 |","|---|---|---|---|---|---|---|---|"]
for i,x in R['r9'].items():
    L.append(f"| {i} | {x['condicao']} | {x['classe_obtida']} | {x['segredo_ausente']} | {x['estrutura_preservada']} | **{cl(x)}** | {cl(R['r8'][i])} | {c(x['obtido'])} |")
cnt={r:collections.Counter(((i[:2] if i[0]=='L' else 'F'),cl(x)) for i,x in R[r].items()) for r in R}
L+=["","## Totais","","| Grupo | r9 | r8 |","|---|---|---|"]
for g in ('L1','L2','L3','L4','F'):
    f=lambda r:', '.join(f"{k[1]}: {v}" for k,v in sorted(cnt[r].items()) if k[0]==g)
    L.append(f"| {g} | {f('r9')} | {f('r8')} |")
open('resultado-adversariais.md','w').write('\n'.join(L)+'\n')
# --- armazenadas
A={r:list(csv.DictReader(open(f'armazenadas-{r}-on.csv'))) for r in ('r8','r9')}
F={r:list(csv.DictReader(open(f'funcoes-{r}-on.csv'))) for r in ('r8','r9')}
M=["# R9A · motor sobre a forma ARMAZENADA das políticas e funções (banco local tpol)","",
   "Gerado por `mktabelas.py` a partir de `armazenadas-r{8,9}-on.csv` e `funcoes-r{8,9}-on.csv`.","",
   "| Conjunto | Expressões | r8 INALTERADO / MASCARADO / OMITIDO | r9 INALTERADO / MASCARADO / OMITIDO | Diferenças r8×r9 | ON = OFF |","|---|---|---|---|---|---|"]
def tri(rows): k=collections.Counter(x['resultado'] for x in rows); return f"{k['INALTERADO']} / {k['MASCARADO']} / {k['OMITIDO']}"
for nome,D,arq in (('Políticas do corpus (A) e da versão final fora do corpus (B): qual + with_check',A,'armazenadas'),('Funções do esquema public na versão final (pg_get_functiondef)',F,'funcoes')):
    dif=sum(1 for a,b in zip(D['r8'],D['r9']) if (a['texto_protegido'],a['modo'])!=(b['texto_protegido'],b['modo']))
    eq=all(open(f'{arq}-{r}-on.csv','rb').read()==open(f'{arq}-{r}-off.csv','rb').read() for r in ('r8','r9'))
    M.append(f"| {nome} | {len(D['r9'])} | {tri(D['r8'])} | {tri(D['r9'])} | {dif} | {eq} |")
M+=["","Por conjunto (políticas, r9): "+', '.join(f"{k[0]} {k[1]}: {v}" for k,v in sorted(collections.Counter((x['conjunto'],x['resultado']) for x in A['r9']).items())),"",
    "## Itens alterados (r9)",""]
for x in A['r9']+F['r9']:
    if x['resultado']!='INALTERADO':
        nome=x.get('politica') and f"política {x['tabela']}.{x['politica']} ({x['campo']})" or f"função {x['nome']}({x['args']})"
        M.append(f"- {nome}: {x['resultado']}, modo {x['modo']}")
        for m in re.finditer(r'.{0,70}\[omitido[^\]]*\].{0,30}',x['texto_protegido'] or ''): M.append("  - "+c(m.group(0)))
open('resultado-armazenadas.md','w').write('\n'.join(M)+'\n')
print('ok')

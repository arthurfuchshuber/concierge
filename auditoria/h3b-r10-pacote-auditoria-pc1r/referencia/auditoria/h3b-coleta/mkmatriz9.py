# Uso: python3 mkmatriz9.py — lê resultado-execucao-on.csv e -off.csv (psql --csv) e escreve teste-mascara-resultado.md.
import csv,collections
csv.field_size_limit(10**9)
on=list(csv.DictReader(open('resultado-execucao-on.csv'))); off={(r['grupo'],r['id']):r for r in csv.DictReader(open('resultado-execucao-off.csv'))}
same=open('resultado-execucao-on.csv','rb').read()==open('resultado-execucao-off.csv','rb').read()
G={'157-texto':'Os 157 casos anteriores no modo texto (campo texto_livre), com o resultado esperado original',
   '157-sql':'Os mesmos 157 casos num campo de código SQL (campo definicao), com esperado-157-modo-sql.tsv',
   'r7':'Casos da revisão 7 (S, T, X, L, E05–E08); E05, E06, E08 e L02 cobrados pelo esperado da r8, S22, S25 e S26 pelo esperado decidido depois da execução','r7-complemento':'Complemento 1 da revisão 7 (A: ACL da Q4; T31–T35 e S37–S38: declarações PL/pgSQL)',
   'r7-complemento2':'Complemento 2 da revisão 7 (X11–X14: comentários de linha)',
   'r8':'Casos novos da revisão 8 (N: E05; G: E06; C: concatenação e expressões; Q: estruturas SQL e fallback)',
   'r8-complemento':'Complemento da revisão 8 (R01–R30 da revisão independente; D01–D06 column_default)',
   'r9':'Casos da revisão 9 (K: vazamento camelCase em IN/ANY, inclusive os 10 da auditoria; P: preservação e coerência)',
   'r9-complemento':'Complemento 1 da revisão 9 (V01–V60, revisão independente sem o motor)',
   'r9-complemento2':'Complemento 2 da revisão 9 (IN reescrito pelo PostgreSQL em grupos AND/OR: X, Y e W01–W24 da 2ª revisão independente; W14 com o formato da máscara decidido depois da execução)'}
c=lambda x:('`'+x.replace('|','\\|').replace('\n','⏎').replace('`',"'")+'`') if x else ''
yn=lambda v:'sim' if v=='t' else 'NÃO'
L=["# Matriz dos testes do motor de proteção (revisão 9) — gerada da execução real","",
"Gerada por `mkmatriz9.py` diretamente da saída CSV do PostgreSQL 16.15 (`psql --csv -f teste-mascara.sql`), sem edição manual. Casos e resultados esperados publicados antes da execução: `casos-teste.tsv` (157, commits `3c52b52` e `20f12b9`), `esperado-157-modo-sql.tsv` e `casos-teste-r7.tsv` (commit `0befb38`), `casos-teste-r7-complemento.tsv` (commit `c7f3389`), `casos-teste-r7-complemento2.tsv` (commit `4ea02b0`), `casos-teste-r8.tsv` e `supersede-r8.tsv` (commits `fb3a9fc` e `a416930`), `casos-teste-r8-complemento.tsv` (commit `a416930`). `supersede-r8-pos-execucao.tsv` (S22, S25, S26) foi decidido DEPOIS da primeira execução e está marcado assim. Revisão 9: `casos-teste-r9.tsv` e `casos-teste-r9-complemento.tsv` (commit `94a17c8`), `casos-teste-r9-complemento2.tsv` (commit `6828df8`); `supersede-r9-pos-execucao.tsv` (W14: só o formato exigido da máscara, `= [omitido]::text` em vez de `= '[omitido]'::text`) foi decidido DEPOIS da execução.","",
"Ambiente: banco local descartável, UTF-8, sessão com `default_transaction_read_only = on`.","",
"Aprovado = classe obtida igual à esperada, nenhum segredo fictício na saída, todos os trechos de `deve_permanecer` presentes e, quando informado, modo obtido igual ao esperado.","",
"| Conjunto | Casos | Aprovados com ON | Aprovados com OFF |","|---|---|---|---|"]
for g in G:
    rs=[r for r in on if r['grupo']==g]
    L.append(f"| {G[g]} | {len(rs)} | {sum(r['aprovado']=='t' for r in rs)} | {sum(off[(r['grupo'],r['id'])]['aprovado']=='t' for r in rs)} |")
L+=["",f"Total: {sum(r['aprovado']=='t' for r in on)} de {len(on)} com ON e {sum(r['aprovado']=='t' for r in off.values())} de {len(off)} com OFF. "
    +("Os dois arquivos CSV (ON e OFF) são idênticos byte a byte: a saída do teste não inclui nenhum valor de configuração." if same else "Os arquivos CSV de ON e OFF DIFEREM.")]
L+=["","Colunas: **Modo** = esperado/obtido (sql, texto ou acl). **Motivo** = por que um campo SQL foi lido no modo texto. **Off** = o mesmo caso com OFF (A = aprovado; = = mesma saída que ON)."]
cur=None
for r in on:
    if r['grupo']!=cur:
        cur=r['grupo']; L+=["",f"## {G[cur]}","","| ID | Campo | Condição | Entrada fictícia | Esperado | Esperado na r7 | Obtido | Modo | Motivo | Valor obtido | Segredo ausente | Estrutura | Aprovado | Off |","|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    o=off[(r['grupo'],r['id'])]
    offs=('A' if o['aprovado']=='t' else 'a!')+('=' if o['obtido']==r['obtido'] else '≠')
    L.append(f"| {r['id']} | {r['campo']}{('@'+r['coluna']) if r['coluna'] else ''} | {r['condicao']} | {c(r['entrada'])} | {r['esperado']} | {'' if r['esperado_r7']==r['esperado'] else r['esperado_r7']} | {r['classe_obtida']} | {r['modo_esperado'] or '—'}/{r['modo_obtido']} | {r['motivo_modo_texto']} | {c(r['obtido'])} | {yn(r['segredo_ausente'])} | {yn(r['estrutura_preservada'])} | {yn(r['aprovado'])} | {offs} |")
open('teste-mascara-resultado.md','w').write('\n'.join(L)+'\n'); print(len(on))

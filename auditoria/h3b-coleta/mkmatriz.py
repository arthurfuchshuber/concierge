import csv,sys,hashlib
# Uso: python3 mkmatriz.py  (lê resultado-execucao-on.csv e resultado-execucao-off.csv, gerados por
#   psql --csv -f teste-mascara.sql com standard_conforming_strings on/off; escreve teste-mascara-resultado.md)
on=list(csv.DictReader(open('resultado-execucao-on.csv'))); off={r['id']:r for r in csv.DictReader(open('resultado-execucao-off.csv'))}
grp={'P':'Segredos por padrão (P01–P36)','N':'Textos legítimos (N01–N10)','C':'Combinações e múltiplos segredos','V':'Maiúsculas e minúsculas','U':'URLs codificadas (U01–U07, incluindo U04 e U05)','K':'Codificação: casos novos desta rodada (K01–K25)','W':'Webhooks e prefixos adicionais','Q':'Padrões próximos que não devem ser mascarados','F':'Falsos positivos conhecidos e aceitos','E':'Limitações conhecidas'}
c=lambda x:('`'+x.replace('|','\\|').replace('\n','⏎').replace('`',"'")+'`') if x else ''
yn=lambda v:'sim' if v=='t' else 'NÃO'
L=["# Matriz dos testes da máscara do bloco 4 (revisão 5) — gerada da execução real","",
"Este arquivo foi gerado por `mkmatriz.py` diretamente da saída CSV do PostgreSQL 16.15 (`psql --csv`), sem edição manual. As entradas e os resultados esperados vêm de `casos-teste.tsv`, publicado no commit `3c52b52` antes da execução desta revisão.","",
"Ambiente: PostgreSQL 16.15 local e descartável, banco UTF-8, sessão com `default_transaction_read_only = on`.","",
f"- `standard_conforming_strings = on`: **{sum(r['aprovado']=='t' for r in on)} de {len(on)}** casos com classe esperada, segredo ausente e estrutura preservada.",
f"- `standard_conforming_strings = off`: {sum(r['segredo_ausente']=='t' for r in off.values())} de {len(off)} com segredo ausente, {sum(r['classe_obtida']==r['esperado'] for r in off.values())} de {len(off)} com a classe esperada, {sum(r['estrutura_preservada']=='t' for r in off.values())} de {len(off)} com a estrutura preservada (com `off`, `\\1` vira o caractere 0x01 e a máscara apaga também o trecho que deveria manter).","",
"Colunas: **Esperado** e **Obtido** são as classes (MASCARADO, OMITIDO, INALTERADO). **Saída da máscara** é o texto antes do detector residual; **Residual** diz se o detector residual foi acionado (e então o campo inteiro sai omitido). **Off** resume o caso com `standard_conforming_strings = off` (S = segredo ausente, C = classe esperada, E = estrutura preservada)."]
cur=None
for r in on:
    g=r['id'][0]
    if g!=cur:
        cur=g; L+=["",f"## {grp[g]}","","| ID | Condição | Entrada fictícia | Esperado | Obtido | Valor obtido | Saída da máscara | Residual | Segredo ausente | Estrutura preservada | Aprovado | Off |","|---|---|---|---|---|---|---|---|---|---|---|---|"]
    o=off[r['id']]
    offs=('S' if o['segredo_ausente']=='t' else 's!')+('C' if o['classe_obtida']==o['esperado'] else 'c!')+('E' if o['estrutura_preservada']=='t' else 'e!')
    L.append(f"| {r['id']} | {r['condicao']} | {c(r['entrada'])} | {r['esperado']} | {r['classe_obtida']} | {c(r['obtido'])} | {c(r['saida_da_mascara_antes_do_detector'])} | {yn(r['residual_acionado'])} | {yn(r['segredo_ausente'])} | {yn(r['estrutura_preservada'])} | {yn(r['aprovado'])} | {offs} |")
open('teste-mascara-resultado.md','w').write('\n'.join(L)+'\n')
print(len(on))

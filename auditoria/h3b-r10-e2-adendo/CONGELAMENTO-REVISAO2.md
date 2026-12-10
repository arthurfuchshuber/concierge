# Congelamento da revisão documental corretiva 2 (antes de qualquer execução)

Este commit contém só casos, resultados esperados e a política proposta. Nenhum validador da revisão 2 existe ainda e
nenhum caso abaixo foi executado contra o validador v2 nem contra a R9 depois de escrito.

## Arquivos

- `casos-alin-revisao2.tsv`: 36 casos AL-R2-* (F2 posição de comentário: 24; F5 espaços/marcador/texto: 11; F6 escopo: 1).
  Esperado igual nas sessões standard_conforming_strings on e off e nas duas leituras léxicas.
- `casos-comentarios-r9.tsv`: 17 casos CM01–CM17 (item 5, comentários com segredo na R9). Colunas `previsao_r9_*` =
  previsão do comportamento da R9 ATUAL (descritiva; erro de previsão é registrado, não corrigido).
- `mutantes-revisao2.tsv`: matador individual esperado de cada mutante (F7). MR01–MR30: lista tirada da execução da
  revisão 1 (NÃO cega, declarado). MR31–MR37: declarados aqui, antes da execução.

## Resultado esperado da política proposta (PC-1, só desenho)

Para todo CMnn, nas sessões on e off: depois da R9 atual seguida da PC-1, nenhum item de `deve_sumir` aparece na saída
e todo item de `deve_permanecer` aparece. A conferência é sobre o TEXTO da saída, não sobre o modo.

PC-1 (aplicada à saída da R9, campo SQL):
1. modo sql: lexar a saída com a especificação da E1 nas leituras on e off; se alguma leitura tiver token de erro, se
   as duas leituras divergirem nos comentários, ou se algum comentário de bloco contiver `/*` no corpo (aninhamento que
   a E1 não modela), o campo inteiro vira `[omitido: comentario_nao_lexavel]`. Senão cada comentário de linha vira
   `-- [omitido: comentario]` e cada comentário de bloco vira `/* [omitido: comentario] */`.
2. modo texto (campo SQL rebaixado): de cada `--` até o fim da linha vira `-- [omitido: comentario]`; de cada `/*` até
   o `*/` correspondente, contando aninhamento como o PostgreSQL, vira `/* [omitido: comentario] */`; `/*` sem fechamento
   leva até o fim do texto. Sem lexer: pode mascarar `--` ou `/*` dentro de literal (excesso aceito, falha fechada).
3. Campos que não são SQL (texto, ACL): fora da PC-1.

## Independência

Casos, esperados, política e validador são do mesmo autor. 11 casos AL-R2 e 7 CM têm equivalente já exercitado antes
(coluna `origem`); os demais foram escritos com conhecimento prévio do validador v1 e da R9. Nada aqui é cego.

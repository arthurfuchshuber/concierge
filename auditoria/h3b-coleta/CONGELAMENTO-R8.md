# Revisão 8 · casos e resultados esperados congelados ANTES da implementação

Publicado antes de qualquer alteração no motor de proteção da revisão 7 (commit 790b60b). A implementação da
revisão 8 vem em commit posterior.

## Arquivos congelados

- `casos-teste-r8.tsv` (gerado por `gen_casos8.py`): 114 casos novos.
  - N01–N40: E05 (valor depois de nome sensível que não é forte): valores curtos, longos, minúsculos, com
    underscores; nomes `auth_hint`, `token_hint`, `password_hint`, `secret_hint`, `session_hint`, `cookie_hint`,
    camelCase, com ponto; formas `:=`, `=`, `<>`, `!=`, `IN`, `LIKE`, `IS DISTINCT FROM`, invertida, `INTO`, `AS`,
    literal tipado, `U&''`, pares jsonb (com e sem cast), `set_config`, `jsonb_object(array[...])`, `INSERT`.
    Exceções legítimas que devem continuar visíveis, cada uma por contexto verificável: literal vazio,
    `jsonb_typeof(...) = 'object|array|...'`, listas `IN (...)`, `IN` de linhas e `= ANY (ARRAY[...])`.
  - G01–G24: E06 (literal secreto dividido por `-`, `_`, `.`, `+`, `/`), com comprimentos e combinações variadas,
    e os literais legítimos que devem ficar (UUID com `::uuid`, versões, ids de modelo, datas, nomes técnicos,
    URL com `project--<UUID>`). UUID sem cast e sem nome sensível passa a ser mascarado (G12).
  - C01–C24: concatenação e expressões depois de nome sensível (espaços, parênteses, casts, vários operadores,
    variáveis, `concat`, `format`, `coalesce`, `CASE`, pares jsonb, `UPDATE SET`), com limite de propagação (C14
    espera OMITIDO) e casos que não podem perder estrutura (C17, C18, C21, C22).
  - Q01–Q26: estruturas SQL não reconhecidas e fallback (`E''` com `\'`, `$tag$` com espaço e com `$`, comentários
    de bloco e de linha, aspas dobradas, identificadores delimitados, `U&''`, `RAISE`, `EXECUTE format(... %L)`,
    `ALTER ROLE ... PASSWORD`, conninfo, `$tag$` interna, `;` e `--` dentro de literal, `INSERT`, texto livre).
  - Esperado `MASCARADO|OMITIDO` (C23) aceita as duas classes; o segredo tem de estar ausente nas duas.
- `supersede-r8.tsv`: os três casos da r7 cujo esperado a auditoria mandou endurecer (E05, E06, E08:
  INALTERADO → MASCARADO). Os arquivos da r7 **não** foram editados; a matriz mostra o esperado da r7 e o da r8.
- `fixture-local-r8.sql`, `segredos-semeados-r8.txt`, `devem-aparecer-r8.txt`: complemento da fixture local
  (4 funções da lista da Q6 e 2 políticas com os caminhos de vazamento; trechos legítimos que devem aparecer).

## Critérios definidos antes da execução

1. Os 423 casos da revisão 7 com o resultado esperado congelado, em ON e OFF, exceto os 3 de `supersede-r8.tsv`,
   cobrados pelo esperado novo.
2. Os 114 casos novos, em ON e OFF (classe, segredo ausente, trechos preservados e modo).
3. Inspeção do repositório: os 440 itens devem sair INALTERADOS. Qualquer divergência é relatada com o motivo; a
   expectativa não é alterada.
4. Os quatro blocos completos com as três fixtures, em ON e OFF: nenhum segredo semeado (r6 + r7 + r8) aparece; os
   trechos de `devem-aparecer-r7.txt` e `devem-aparecer-r8.txt` aparecem; sem erro e sem aviso.
5. Q6: nenhuma definição com texto alterado, mascarado ou omitido pode aparecer com `definicao_integral = true`.

## Segundo congelamento (antes da implementação): revisão independente dos casos

Um revisor independente leu só os casos (sem o motor) e apontou expectativas permissivas e lacunas
(`REVISAO-INDEPENDENTE-CASOS-R8.md`). Tudo foi incorporado ANTES de qualquer mudança no motor:

- `casos-teste-r8.tsv` regenerado com cobrança mais estrita: todos os trechos de cada segredo segmentado listados
  (antes bastava mascarar um pedaço), mais trechos de estrutura que devem permanecer depois do valor, valores
  minúsculos em N16/N36/N40, segredos curtos com aspas (N04, N05), Q10 com trecho sem barra, Q11 com critério.
  **G22 deixa de ser limitação**: passa a MASCARADO.
- `casos-teste-r8-complemento.tsv` (`gen_complemento8.py`): os 30 casos novos do revisor (R01–R30, gerados por
  `gen_revisao_independente.py`, com o modo de R03 e R27 liberado: nos dois o fallback ao modo texto é o
  comportamento conservador correto) e 6 casos de `column_default` com o nome da coluna ao lado (D01–D06; o
  campo `column_default@coluna` vira o objeto `{"column_name": coluna, "column_default": entrada}`).
- `supersede-r8.tsv`: inclui o r7 L02 (UUID sem cast num par jsonb), que contradiz o G12; agora com o segredo e
  os trechos cobrados na r8.

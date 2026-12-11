# H3-b / R10 · E2 · L1.0 · Ajustes do congelamento (commit corretivo, sem código)

Data: 11/12/2026. Autor: Claude (**NÃO independente**). Origem: parecer do avaliador sobre f87abbd ("aprovado com
ressalvas", três ajustes documentais antes de C1). O commit f87abbd fica intacto: `CONGELAMENTO-L1.md`,
`casos-l1.tsv` e os demais arquivos dele não são editados. Este documento e os arquivos novos abaixo COMPLEMENTAM o
congelamento; onde houver diferença, vale este documento. Nenhuma linha de código do motor existe neste commit.

## 1. Matriz de aceitação de C1 (ajuste 1)

C1 = as CTEs do lexer E1 (`sombra-e1.sql` §[1]: `sb_lim`, `sb_ent`, `sb_tag`, `sb_pad`, `sb_tok0`, `sb_tok`,
`sb_rec0`, `sb_rec`) dentro de `engine-pc1.sql`, aplicadas aos campos SQL. Em C1 nada mais muda no motor: a saída
da R9 tem de ficar byte a byte igual (§1.4).

### 1.1 Populações

| população | origem (arquivo congelado) | finalidade | entradas | textos únicos |
|---|---|---|---|---|
| P1 regressão 1.949 | montada por `h3b-r10-e1/testa-regressao-e1.py` (sem editar) a partir de: oráculo v4 (só campos SQL: regressão 575, R9A 49, R10v1 64, R10v2 58, R10v3 17 = 763 dos 935 registros), `h3b-coleta-r9a/armazenadas-r9-on.csv` (529), funções armazenadas da R9A (217), corpus do repositório (função 133, política 307 = 440) | os textos reais e históricos que a E1 aprovada já leu: provar que o lexer dentro do motor é o MESMO lexer | 1.949 | 1.418 |
| P2 casos E2 298 | `h3b-r10-e2/textos-e2.tsv` (matriz congelada da E2: NOME 71, PAPEL 52, DOBRA 52, DIN 42, POS 35, DEC 30, ALIN 16) | entradas adversariais da E2 (escapes, $tag$, U&, nomes): bordas do lexer | 298 | 282 |
| P3 casos E1 106 | `h3b-r10-e1/casos-e1.jsonl` (83) + `casos-e1-aud1.jsonl` (18) + `casos-e1-compl.jsonl` (5) | casos de aceitação da própria E1 (portões, erros léxicos) | 106 | 99 |
| P4 limites | `casos-l1-limites.tsv` (LG-02..LG-08, §2) + LG-01 de `casos-l1.tsv` | fronteira de 262.144 octetos e de 50.000 tokens | 8 | 8 |

Contagem (corrigida em 11/12 a pedido do avaliador). Termos:
- entrada = um texto de uma população (P1–P4);
- sessão = valor de `standard_conforming_strings` da conexão (on ou off);
- execução de entrada = uma entrada processada em uma sessão de um servidor;
- sequência de tokens = o resultado de UMA leitura do lexer (`on` ou `off`) em uma execução de entrada (toda
  execução produz as duas leituras).

| | conta | total |
|---|---|---|
| entradas | 1.949 + 298 + 106 + 8 | 2.361 |
| execuções de entrada por servidor | 2.361 × 2 sessões | 4.722 |
| sequências de tokens por servidor | 4.722 × 2 leituras | 9.444 |
| execuções de entrada nos dois servidores (16.16 e 17.6) | 4.722 × 2 | 9.444 |
| sequências de tokens nos dois servidores | 9.444 × 2 | 18.888 |

### 1.2 Critério exato da comparação byte a byte

Referência = `sombra-e1.sql` congelado (sha256 6771ac7d…) rodando no MESMO servidor e na MESMA sessão que o motor.
Para cada (entrada, leitura on/off):

1. `lexavel` igual (mesma decisão de limite de octetos);
2. a sequência de linhas (`n`, `tok`, `pos`, `tipo`) do lexer do motor = a do `sb_tok` da referência, comparadas
   como bytes UTF-8 (`convert_to(tok, 'UTF8')`), na ordem de `n`, sem normalização de espaço, CR ou `\v`;
3. `tokens` e `reconstroi` de `sb_rec` iguais.

Evidência: um TSV bruto por (servidor, sessão, população) com `id, modo, n, pos, tipo, sha256(tok)` dos dois lados,
e o sha256 do arquivo inteiro. Resultado de C1 = número de divergências (exigido: 0).

### 1.3 Resultado esperado por versão

- 16.16: 0 divergência motor × referência 16.16 nas quatro populações e nas duas sessões.
- 17.6: 0 divergência motor × referência 17.6, idem.
- A comparação é SEMPRE com a referência da mesma versão; não se compara o motor do 17 com a referência do 16.
  Como registro (não critério de C1), a referência 16 × referência 17 é comparada e a diferença é listada: o lexer
  E1 é feito de expressões regulares e trata `\v` como espaço nas duas versões, então a expectativa é 0 diferença;
  se houver, ela é relatada e não é "corrigida" em C1 (a dependência de versão é assunto da R4e, em C2).
- P4: G7/limite conforme §2 nos dois servidores (medido agora: idêntico no 16.16 e no 17.6).

### 1.4 Preservação da R9 em C1

Com só C1 integrado, a saída do motor (`protegido`, `contagem`) tem de ser byte a byte igual à de `engine.sql`
(43502ea5…) nos casos do oráculo (935), nos blocos 1–4 sobre t3/t9/tpol e na R9A (529 + 217), nos dois servidores
e nas duas sessões. Uma diferença = C1 reprovado.

### 1.5 Divergência

Qualquer divergência: as saídas brutas são commitadas como estão, C1 fica REPROVADO na matriz TA, e a causa é
registrada. Se a causa estiver fora de C1 (por exemplo, na referência E1), a execução para e a pendência é
documentada; não se altera nada fora de C1.

## 2. Limites do lexer (ajuste 2)

`casos-l1-limites.tsv` (gerado por `gera-casos-l1-limites.py`, determinístico; texto guardado como gerador +
octetos + caracteres + sha256). Medido AGORA pelo lexer E1 congelado nos dois servidores, nas duas sessões:

| id | texto | octetos | caracteres | tokens E1 | G7 (16 e 17) | esperado PC-1r (16 e 17) |
|---|---|---|---|---|---|---|
| LG-02 | literal ASCII + `-- c` | 262.143 | 262.143 | 9 | não | MASCARADO_PC1 / R6 / 1 |
| LG-03 | idem | 262.144 | 262.144 | 9 | não | MASCARADO_PC1 / R6 / 1 |
| LG-04 | idem | 262.145 | 262.145 | — | sim | OMITIDO_PC1 / R3 / nulo (à mão) |
| LG-05 | literal com `é` (2 octetos) | 262.144 | 131.079 | 9 | não | MASCARADO_PC1 / R6 / 1 |
| LG-06 | idem | 262.145 | 131.079 | — | sim | OMITIDO_PC1 / R3 / nulo (à mão): menos de 262.144 caracteres, mas acima do limite em octetos |
| LG-07 | `(a = 1 or b … )-- c` | 62.501 | 62.501 | 50.000 | não | MASCARADO_PC1 / R6 / 1 |
| LG-08 | idem com `) -- c` | 62.502 | 62.502 | 50.001 | sim | OMITIDO_PC1 / R3 / nulo (à mão) |
| LG-01 | (de `casos-l1.tsv`) corpo de função > 262.144 octetos | > 262.144 | | | sim | OMITIDO_PC1 / R3 / nulo |

O limite é medido em octetos (`octet_length`), não em caracteres: LG-05 e LG-06 têm o mesmo número de caracteres e
decisões diferentes. Os dois limites (octetos e tokens) valem nas duas leituras.

Esperado congelado: estado, regra, `comentarios_mascarados` e saída da ETAPA PC-1r (sha256 + tamanho) pelo modelo
versionado. A saída FINAL pela cadeia da R9 NÃO é congelada para estes casos: a R9 atual leva vários minutos por
execução em textos de ~262 mil octetos (o gerador com emulação completa passou de 10 minutos sem terminar e foi
interrompido; nada foi gravado). Para eles, o C4 confere propriedades: nos casos OMITIDO, saída = marcador de
omissão; nos casos MASCARADO, estado MASCARADO_PC1, `comentarios_mascarados` = 1, a saída final contém
`-- comentário omitido` e não contém `-- c` no fim. Observação: a saída mascarada de LG-03 e LG-05 tem mais de
262.144 octetos (o marcador é maior que o comentário); a verificação final da PC1-I2 usa a varredura independente,
que não tem esse limite, então isso não muda a decisão.

## 3. Regras verificáveis da lista fechada de arquivos (ajuste 3)

1. Bases, referências e oráculos (CONGELAMENTO-L1.md §1) são imutáveis. `verifica-l1.sh` confere os 17 sha256 no
   início de toda execução e confere, por `git diff --name-only 420e7c2..HEAD`, que nenhum arquivo fora de
   `auditoria/h3b-r10-e2-impl/` mudou. Falha = execução inválida.
2. `brutos/` e `logs/` só recebem saídas geradas pelas execuções autorizadas (uma subpasta por execução, nome
   `AAAAMMDD-HHMM-<etapa>-<servidor>`), nunca arquivos editados à mão.
3. Nenhum arquivo auxiliar fora da lista do CONGELAMENTO-L1.md §3 (mais `CONGELAMENTO-L1-AJUSTES.md`,
   `gera-casos-l1-limites.py`, `casos-l1-limites.tsv`, `SHA256SUMS-AJUSTES` e a pasta `logs/`) pode ser criado para viabilizar
   a implementação. `verifica-l1.sh` lista os arquivos da pasta e falha se houver nome fora da lista.
4. Qualquer necessidade adicional é registrada como pendência no relatório da etapa e só entra depois de aprovada.

## 4. Confirmação

Nenhuma implementação do motor foi iniciada: não existe `engine-pc1.sql` nem outro arquivo de código da lista.
C1 só começa depois da revisão deste commit.

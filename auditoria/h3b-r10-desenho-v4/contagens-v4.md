# Contagens do oráculo v4 (geradas por `contagens-v4.py`)

Total: **935** casos = 747 da regressão r4–r9 + 188 R9A/R10.

## Por conjunto e expectativa vigente

| Expectativa vigente | regressao | R9A | R10v1 | R10v2 | R10v3 | Total |
|---|---|---|---|---|---|---|
| INALTERADO | 233 | 20 | 23 | 22 | 4 | 302 |
| INALTERADO\|MASCARADO | 1 | 0 | 0 | 0 | 0 | 1 |
| MASCARADO | 492 | 0 | 3 | 9 | 3 | 507 |
| MASCARADO\|INALTERADO | 1 | 0 | 0 | 0 | 0 | 1 |
| MASCARADO\|OMITIDO | 3 | 26 | 35 | 15 | 2 | 81 |
| OMITIDO | 17 | 3 | 3 | 12 | 8 | 43 |
| Total | 747 | 49 | 64 | 58 | 17 | 935 |

## Classe semântica vigente (188 R9A/R10)

| Classe | Casos | Expectativas |
|---|---|---|
| COMPROVADO | 76 | MASCARADO: 12, MASCARADO\|OMITIDO: 64 |
| LEGITIMO | 68 | INALTERADO: 68 |
| INDETERMINAVEL | 25 | OMITIDO: 25 |
| AMBIGUO | 15 | MASCARADO: 3, MASCARADO\|OMITIDO: 12 |
| OMISSAO | 3 | MASCARADO\|OMITIDO: 2, OMITIDO: 1 |
| INVALIDO | 1 | INALTERADO: 1 |

## Medidas dos critérios

| Medida | R9A/R10 (188) | Regressão (747) | Total (935) |
|---|---|---|---|
| C1: com literal que deve sumir e expectativa ≠ INALTERADO | 116 | 489 | 605 |
| C2: casos avaliados | 188 | 747 | 935 |
| C2: admitem OMITIDO | 104 | 20 | 124 |
| C2: só OMITIDO | 26 | 17 | 43 |
| C2: deve_permanecer vale só se a classe obtida for MASCARADO | 67 | 2 | 69 |
| C2: deve_permanecer vale sempre (MASCARADO obrigatório) | 15 | 448 | 463 |
| C2: deve_permanecer não se aplica | 106 | 297 | 403 |
| C3: integridade esperada false (expectativa sem INALTERADO) | 119 | 512 | 631 |
| C3: integridade esperada true (só INALTERADO) | 69 | 233 | 302 |
| C3: integridade depende da classe (INALTERADO junto com outra) | 0 | 2 | 2 |
| C4: INALTERADO obrigatório | 69 | 233 | 302 |
| C4: INALTERADO admitido (inclui expectativas compostas) | 69 | 235 | 304 |
| C17: INDETERMINÁVEL | 25 | – | 25 |
| C17: INDETERMINÁVEL com expectativa só OMITIDO | 25 | – | 25 |


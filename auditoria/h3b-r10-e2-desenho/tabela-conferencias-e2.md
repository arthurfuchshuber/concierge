| Componente | Casos especificados | Positivos | Negativos | Adversariais | Casos com conferência executável | Conferências OK | Falhas | Casos sem conferência executável |
|---|---|---|---|---|---|---|---|---|
| ALIN | 16 | 6 | 1 | 9 | 14 | 14 | 0 | 2 |
| DEC | 30 | 10 | 7 | 13 | 30 | 30 | 0 | 0 |
| DIN | 42 | 12 | 13 | 17 | 42 | 51 | 0 | 0 |
| DOBRA | 44 | 0 | 12 | 32 | 44 | 44 | 0 | 0 |
| NOME | 71 | 18 | 32 | 21 | 31 | 31 | 0 | 40 |
| PAPEL | 52 | 15 | 11 | 26 | 52 | 52 | 0 | 0 |
| POS | 35 | 9 | 11 | 15 | 35 | 35 | 0 | 0 |
| **Total** | **290** | **70** | **87** | **133** | **248** | **257** | **0** | **42** |

| Conferência | Componente | OK | FALHA | SEM_CONFERENCIA |
|---|---|---|---|---|
| `E1_G5` | NOME | 3 | 0 | 0 |
| `E1_G5` | PAPEL | 4 | 0 | 0 |
| `E1_G5_E_PG_ACEITA` | DEC | 1 | 0 | 0 |
| `E1_LEX` | POS | 35 | 0 | 0 |
| `E1_SEGMENTO_DINAMICO` | DIN | 39 | 0 | 0 |
| `E1_SEM_SEGMENTO` | DIN | 3 | 0 | 0 |
| `FORMA` | DOBRA | 22 | 0 | 0 |
| `LISTA_V3` | PAPEL | 48 | 0 | 0 |
| `NENHUMA` | ALIN | 0 | 0 | 2 |
| `NENHUMA` | NOME | 0 | 0 | 40 |
| `PG_ESQUELETO` | NOME | 21 | 0 | 0 |
| `PG_REJEITA` | DEC | 3 | 0 | 0 |
| `PG_TIPO_BIT` | DEC | 2 | 0 | 0 |
| `PG_VALOR` | DEC | 24 | 0 | 0 |
| `PG_VALOR` | DOBRA | 22 | 0 | 0 |
| `PUBLICADO` | ALIN | 8 | 0 | 0 |
| `PUBLICADO` | DIN | 9 | 0 | 0 |
| `PUBLICADO_DIVERGE` | ALIN | 6 | 0 | 0 |
| `V3_NOME` | NOME | 7 | 0 | 0 |

Testes de comportamento da E2 executados: **0** (código da E2 inexistente). Conferências globais: 25, das quais 18 autotestes do pareamento PUBLICADO e 2 de cruzamento no material publicado.

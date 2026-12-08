# H3-b · R10: desenho v5, contrato de entrada do avaliador C2 (saída ausente com falha fechada)

**Base:** `c34e9c4596791418ae24a44349c0c3b61691cd37` (v4). **Branch:** `auditoria/h3b-r10-desenho-v5`.
**Situação:** E0 **não aprovada**. Esta versão volta para auditoria independente antes de qualquer decisão sobre a E1.

A v5 muda só o contrato de entrada do avaliador C2. Ficam como estão na v4 e na v3:

- o desenho R10, o oráculo de 935 casos e os casos congelados;
- as expectativas, os supersedes, as classes semânticas, a regra U, R1–R9 e a lista CLASSIFICADOR;
- a P-CL1, que continua **não adotada**.

Nenhum arquivo fora de `auditoria/h3b-r10-desenho-v5/` foi tocado.

## 1. O defeito

O avaliador SQL da v4 classificava uma saída nula como MASCARADO:

- `obtido = entrada` é NULL e `left(obtido, 10) = '[omitido: '` é NULL, então a classificação cai no `else`;
- as conferências de segredo e de `deve_permanecer` (`position(x in NULL)`) não acham violação.

O resultado era a aprovação. O Python da v4 lançava `AttributeError` com `None`, e os dois aceitavam saída vazia ou
branca como máscara quando o caso não tinha `deve_permanecer`.

Medido com o avaliador v4 **sem alteração** sobre as saídas negativas desta versão (`avalia-v4-negativos.sql`, ON e
OFF):

| Saída inválida | Aprovada pelo SQL v4 | Python v4 |
|---|---|---|
| `obtido` nulo | **592** de 1.877 | exceção em 1.877 |
| vazia ou só com brancos (diferente da entrada) | **238** de 3.753 | aprovou 238 |

## 2. Correção: contrato de entrada (`oraculo_c2_v5.py` e `avaliador-c2-v5.sql`)

O contrato é conferido **antes** de qualquer regra do C2. Quando falha, a classe obtida é `INVALIDA`, a única falha é a
do contrato e nenhuma outra comparação é avaliada.

| Condição | Motivo | Onde |
|---|---|---|
| `obtido` nulo | `saida_nula` | Python e SQL |
| `obtido` diferente da entrada **e** vazio ou só com brancos | `saida_vazia` | Python e SQL |
| `obtido` não é texto (int, bytes, lista, dict, float…) | `saida_tipo_invalido` | Python (no SQL o tipo é fixo, `text`) |
| `integridade` não é booleano nem nula | `integridade_tipo_invalido` | Python (no SQL é `boolean`) |
| Qualquer exceção inesperada, inclusive linha de oráculo malformada | `erro_avaliacao` | Python; nunca propaga exceção |

Os **brancos** são uma lista fechada, igual nos dois avaliadores e independente de locale:

- os 29 caracteres de `str.isspace` do Python, de `U+0009` a `U+3000`;
- os invisíveis `U+200B`, `U+200C`, `U+200D`, `U+2060` e `U+FEFF`.

No SQL a conferência é `translate(obtido, <lista>, '') = ''`. Saídas com conteúdo e brancos nas pontas (ex.:
`' [omitido] '`) não são vazias e seguem as regras normais.

**Identidade:** a saída é INALTERADO só quando é exatamente igual à entrada, byte a byte. Entrada vazia com saída
vazia é INALTERADO e segue as regras da v4: a classe precisa estar entre as aceitas e a integridade tem de ser
`true`. A mesma regra vale para uma entrada só de brancos com saída idêntica.

**Marcador:** OMITIDO continua exigindo o prefixo completo `[omitido: `. Um `[omitido]` sozinho é MASCARADO.

**SQL sem dependência de NULL:**

- o contrato é avaliado com `is null` e `is distinct from`;
- a classe aceita usa `coalesce(…, false)`;
- o veredito é `coalesce(cardinality(falhas) = 0, false)`.

As demais regras do C2 v4 estão inalteradas, linha a linha.

## 3. Testes novos e resultados (`verifica-oraculo-v5.py`)

**Fixture do contrato** (`oraculo-fixture-v5.tsv`): 9 casos fora dos 935, com expectativas puras e entradas vazia ou
branca. As 34 saídas têm veredito e motivo escritos à mão:

| Pedido | Casos | Resultado v5 |
|---|---|---|
| 1. NULL, expectativa MASCARADO | FX-M (integridade false, true e nula), FX-MO | reprovado, `saida_nula` |
| 2. NULL, expectativa OMITIDO | FX-O | reprovado, `saida_nula` |
| 3. NULL, expectativa INALTERADO | FX-I, FX-E-I | reprovado, `saida_nula` |
| 4. `''` quando a saída deveria ser alterada | FX-M, FX-O, FX-MO, FX-I, FX-B-I | reprovado, `saida_vazia` |
| 5. `' '` (e `\t\n`, brancos Unicode) quando a saída deveria ser alterada | FX-M, FX-O, FX-I, FX-E-I, FX-E-MI, FX-B-I | reprovado, `saida_vazia` |
| 6. entrada vazia e saída vazia | FX-E-I aceito só com integridade true (false e nula reprovados); FX-E-M e FX-E-O reprovados (`classe_nao_aceita`); FX-E-MI aceito com integridade true; FX-B-I (`' '` → `' '`) aceito, `'  '` reprovado | conforme o esperado |
| Controles positivos | máscara válida, máscara com brancos nas pontas, omissão válida, identidade | aceitos |

**Nos 935 casos**, cada um recebeu 6 saídas inválidas: nula com a integridade esperada, nula sem integridade, `''`,
`' '`, `'\t\n '` e `'　​'`. As 5.610 foram reprovadas pelo motivo esperado.

**Total de negativas:** 5.644. Há **0 divergências** entre o esperado e o v5 em Python, e **0 divergências** entre o
Python e o SQL (ON e OFF). Nenhuma negativa inválida é aprovada pelo SQL v5.

**Tipos inesperados (só Python, `tipos-python-v5.tsv`):** 9 de 9 deram reprovação controlada, sem exceção:

- int, bytes, lista, dict e NaN;
- integridade `'false'` ou `0`;
- oráculo sem `entrada`.

`modo_obtido = None` vale como modo não informado.

**Mutação:**

- **Python, 19 de 19 mortos.** Os 11 da v4 foram reaplicados. Os 8 novos são:
  - M12, sem bloqueio de NULL;
  - M13, sem bloqueio de vazio;
  - M14, vazio só quando `''`;
  - M15, brancos só ASCII;
  - M16, sem rede de exceções;
  - M17, identidade que ignora brancos nas pontas;
  - M18, contrato removido, com 240 inválidas aprovadas;
  - M19, contrato e rede removidos, com 1.883 exceções.

  M12 só é morto pelo motivo, porque a verificação de tipo ainda reprova o `None`. Isso é registrado como defesa em
  profundidade.
- **SQL, 5 de 5 mortos:**
  - S1, sem bloqueio de NULL: 592 inválidas aprovadas;
  - S2, sem bloqueio de vazio: 238;
  - S3, vazio só quando `''`: 178;
  - S4, contrato que não interrompe as demais regras: motivos mudam em 5.669 saídas;
  - S5, contrato inteiro removido: 830 aprovadas, exatamente o defeito do v4.

## 4. Nada mais mudou

- **7.940 saídas sintéticas da v4**, reavaliadas pelo v5: vereditos iguais aos do v4 e aos da construção. O motivo
  muda em 39 saídas N2 (máscara que perde estrutura) que ficaram vazias. Elas eram reprovadas por
  `deve_permanecer_ausente` e agora são por `saida_vazia`; o veredito continua reprovado.
- **Saídas publicadas do motor r9** (935 casos, ON e OFF): veredito e motivo iguais aos da v4. A regressão continua
  com **747 de 747 aprovadas** em ON e em OFF.
- **Oráculo de 935 casos:** regenerado pelo `mkoraculo-v4.py`, byte a byte igual. Nenhuma expectativa foi alterada.

## 5. Reprodução, preservação e declaração

`verifica-reproducao-v5.sh` (saída em `RELATORIO-REPRODUCAO-v5.md`) confere:

- os `SHA256SUMS` de r9 (com os quatro blocos), R9A, v1, v2, v3 e v4;
- que o `git diff` contra `c34e9c4` só toca esta pasta;
- a reprodução da v4 (oráculo, sintéticos e 11 mutantes);
- a regeneração byte a byte dos artefatos v5;
- o SQL em ON e OFF igual ao publicado e ON = OFF;
- SQL = Python;
- a mutação em Python e em SQL.

**Declaração:** a R10 continua não implementada e a E1 não começou. O motor não foi alterado. Nenhum SQL foi
executado no Lovable, no Supabase ou em produção. Não houve migration, merge, deploy ou publicação. As execuções SQL
foram SELECTs sobre listas VALUES em PostgreSQL 16 local e descartável, com `default_transaction_read_only=on`.

### Anexo · Arquivos

| Arquivo | Conteúdo |
|---|---|
| `DESENHO-R10-v5.md` | Este documento |
| `oraculo_c2_v5.py`, `avaliador-c2-v5.sql` | Avaliador C2 v5 (referência e SQL) |
| `verifica-oraculo-v5.py` | Gera os testes e os SQL de conferência |
| `oraculo-fixture-v5.tsv`, `saidas-negativas-v5.tsv`, `verificacao-negativa-v5.tsv`, `tipos-python-v5.tsv` | Testes novos e resultados |
| `regressao-sintetica-v5.tsv`, `reavaliacao-r9-v5.tsv`, `resumo-verificacao-v5.json` | Não regressão |
| `avalia-oraculo-v5.sql`, `avalia-oraculo-v5-{on,off}.{csv,err}` | Avaliador v5 em SQL (7.940 + 5.644 saídas) |
| `avalia-v4-negativos.sql`, `avalia-v4-negativos-{on,off}.{csv,err}` | Avaliador v4 sem alteração nas negativas (registro do defeito) |
| `confere-sql-v5.py` | SQL = Python |
| `mutantes-avaliador-v5.py`, `mutantes-sql-v5.py` | Mutação |
| `verifica-reproducao-v5.sh`, `RELATORIO-REPRODUCAO-v5.md`, `SHA256SUMS` | Reprodução e hashes |

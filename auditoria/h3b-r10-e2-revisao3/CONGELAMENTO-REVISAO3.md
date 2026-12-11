# Congelamento da revisão corretiva 3 da E2 (resposta à auditoria independente P1–P7)

Este commit é feito ANTES de qualquer modelo novo, emulação nova ou medição desta revisão.

- Base: `4c7a38069cb5827e8cc7c82441d237820f1b3c06` (HEAD auditado), branch `auditoria/h3b-r10-e2-revisao3`.
- Pasta nova: `auditoria/h3b-r10-e2-revisao3/`. A pasta `auditoria/h3b-r10-e2-adendo/` e o pacote
  `auditoria/h3b-r10-pacote-auditoria-pc1r/` ficam intactos como histórico da auditoria.

## Arquivos congelados

| arquivo | conteúdo |
|---|---|
| `casos-revisao3.tsv` | 44 casos: LX-01..26 (fidelidade lexical, P1), IN-01..06 (integração com a R9, P3), AL3-01..12 (R-ALIN-19 integrada, P4) |
| `gera-casos-revisao3.py` | gerador dos casos (esperados escritos à mão, a partir da especificação e do lexer real) |
| `oraculo-lexer/` | oráculo de teste: função C `pgscan_tokens(text)` que chama o `core_yylex` do próprio servidor (scan.l real) e devolve cada token com posição inicial e final em caracteres, código e valor |

## O que o autor já tinha visto antes de congelar

Declarado para o auditor avaliar a cegueira dos casos:

- Rodei o psql (PostgreSQL 16.15) em 5 entradas avulsas: `'a' -- c LF 'b'` dá `ab` (continuação), `'a' LF -- c LF 'b'` dá
  `ab`, `'a' /* c */ LF 'b'` e `'a' LF /* c */ LF 'b'` dão erro de sintaxe, `'a' LF LF 'b'` dá `ab`. Também confirmei que a
  continuação vale no corpo de função SQL.
- Rodei o `pglast` 6.17 (libpg_query, PG 16.1) e 7.25 (PG 17.7) nas mesmas entradas. Ele NÃO junta `'a' -- c LF 'b'` (dá
  dois SCONST e erro de sintaxe no parse). Por isso ele não serve de oráculo, e o oráculo é o `core_yylex` do servidor.
- Rodei o `pgscan_tokens` em 3 entradas de teste do próprio oráculo (continuação, operadores, `::`, `<>`).
- NÃO rodei `pc1r2_ref.py`, nem modelo novo, nem emulação em nenhum caso desta revisão antes deste commit.

## Esperados

- LX: estado, regra, texto e `comentarios_mascarados` da PC-1r revisada (revisão 3), com a regra nova R4d (comentário dentro
  de continuação de literal → campo omitido). Para todo MASCARADO, a verificação real VR-1/VR-2 (§2 do documento) tem de
  passar no lexer real, em `standard_conforming_strings` on e off.
- IN: metadados do ORIGINAL (`modo|todos_literais|motivo_modo_texto`) que a emulação tem de preservar, segredo que não pode
  aparecer na saída e texto que tem de aparecer (marcador ou literal não sensível).
- AL3: classe e motivo do avaliador ALIN com a R-ALIN-19 integrada.

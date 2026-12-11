# Congelamento da correção complementar P6 (antes de qualquer código)

Base: `20d4e7b` (revisão 3, publicada). Esta pasta é nova; a pasta `auditoria/h3b-r10-e2-revisao3/` não é alterada.

Congelados neste commit, antes de escrever o comparador novo, o oráculo de relógio e os testes:

- `catalogo-relogio-p6.tsv`: lista FECHADA das exceções. R1–R7 são os campos que dependem do relógio em Q15 e Q13c
  (valem no t9 e no tr) e a regra de cada um; D1–D4 são os campos que o fixture temporal tr desloca de propósito
  (valem só no tr, com deslocamento exato, não normalização); V1–V3 são condições de validade que, se falharem,
  fazem o comparador FALHAR. Todo campo fora deste catálogo é comparado byte a byte com a referência.
- `testes-negativos-p6.tsv`: 29 testes com o resultado esperado do comparador novo, o motivo que deve aparecer na
  lista de falhas e o resultado que eu prevejo para o comparador antigo da revisão 3 (`esperado_antigo`). C1 e C2
  são os contraexemplos do parecer independente: o comparador antigo deve dar OK (é o buraco); o novo, FALHA.

Regra de leitura: se um resultado obtido divergir do congelado, a divergência é registrada no relatório e não se
corrige este arquivo.

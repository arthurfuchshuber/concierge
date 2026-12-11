# Congelamento corretivo do caso F1-17 (H3-b / R10 / E2, adendo ALIN)

Decisão do titular em 11/12/2026: o esperado de F1-17 passa a ser OMITIDO_PC1 (regra R4c). Este commit registra a
correção ANTES de qualquer nova execução de modelo ou medição. O arquivo congelado original NÃO foi editado.

- Original (preservado): `casos-correcao-f1f2.tsv`, commit 2917232, sha256 `20a320f44df5ea4118c0d63bd44e86c3aabd3a1cc200d324553fd7b712ccb67d`
- Corretivo (novo): `correcao-congelamento-f1-17.tsv`, sha256 `63b55e328466aa929d40532bce8c8c40696c73e17529a115473d12f64edbbbcf`
- Complemento AP2 (inalterado): `casos-correcao-f1f2-ap2.tsv`, commit d5a23e9

Esperado anterior: INALTERADO_PC1 / R7 / texto idêntico / comentarios_mascarados 0.
Esperado vigente: OMITIDO_PC1 / R4c / '[omitido: comentário sem delimitação segura]' / comentarios_mascarados nulo.
Justificativa: coluna `justificativa` do arquivo corretivo.

## Versão congelada VIGENTE (TA-1)

CASOS-VIGENTES = `casos-correcao-f1f2.tsv` (2917232) com as linhas de `correcao-congelamento-f1-17.tsv`
sobrepostas por `id` (só as colunas *_vigente substituem as colunas esperado_* correspondentes), mais
`casos-correcao-f1f2-ap2.tsv` (d5a23e9). Qualquer outra versão é histórico.

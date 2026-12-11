# Congelamento dos casos da correção F-1/F-2 (H3-b / R10 / E2, adendo ALIN)

Commit de congelamento feito ANTES de qualquer modelo revisado, sonda, execução da R9 ou medição desta etapa.
Base: 4c24a72 (preservada, inalterada). Autor: o mesmo assistente que escreveu o desenho (não independente).

- Arquivo: `casos-correcao-f1f2.tsv`, 59 casos, sha256 `20a320f44df5ea4118c0d63bd44e86c3aabd3a1cc200d324553fd7b712ccb67d`
- Gerador (cópia fiel, só para leitura): `gera-casos-f1f2.py`, sha256 `3e2ed7b03d719d94a96d22cd59751717af1c543b494326a3e39d623ec0cd9d23`
- Conferência de formato (não valida comportamento): `python3 verifica-casos-f1f2.py`

Grupos: F1 (18: comentário com delimitador dollar-quote; inclui as 3 saídas reais de pg_get_functiondef do PG 16.15,
obtidas em transação desfeita), F2 (22: vírgula, ||, literal na linha seguinte, CRLF, CR, linha e bloco; com e sem
contexto sensível), NC (8 controles negativos INALTERADO que substituem N06, S36, X12 e X14 como controles; o oráculo
não muda), PA (6: with_check e indexdef), AP (5: ALIN com o marcador de comentário, P-ALIN-PC1).

Notação: {{NL}} = LF, {{CR}} = CR. esperado_texto: '=' idêntico, 'OM' = '[omitido: comentário sem delimitação segura]'.
esperado_cm = valor esperado de comentarios_mascarados (null para campo omitido). seq_dolar_saida = sequência esperada
de formas $...$ na saída ('-' = nenhuma). esperado_r9: saída esperada da R9 com a PC-1r no ponto de integração
('=' igual à entrada; 'REL' = critério relacional: igual à R9 sobre o texto sem comentários, com os marcadores
reinseridos; '-' = não se aplica). Marcador CANDIDATO congelado: '-- comentário omitido' / '/* comentário omitido */'
(sem colchetes). Para AP: texto = original, esperado_texto = candidata, esperado_estado/regra = classe/motivo ALIN.

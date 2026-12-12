# SUP-T3-C4 — substituição formal do C1/T3 ("R9 byte a byte") a partir de C4

Pedida pelo avaliador (GPT) na avaliação de C4 (ressalva R1, 12/12/2026), como condição documental para liberar C5.
Regularização SÓ documental: nenhum motor, teste congelado, caso, oráculo ou saída bruta foi alterado; nada foi
executado no banco. Autoverificação do autor, NÃO independente.

## 1. O que muda e o que não muda
- `testa-c1.py` T3 (código dd1adf9) exige saída do motor PC1 byte a byte igual à de `engine.sql` (R9). Isso valia em
  C1, C2 e C3 (cadeia desligada) e deixa de valer em C4 por desenho (D-L1-4, D-L1-7 e contrato de C4):
  1. campo-alvo da PC-1r (campo SQL com `--` ou `/*`): texto final passa a ser o da PC-1r/PC1-I2;
  2. todo item da lista de campo SQL ganha a chave nova `comentarios_mascarados` (0 quando a PC-1r não atua);
  3. contagens do REGISTRO (`alterados`, `omitidos`, `sql_contexto`, `sql_texto`) mudam só em registro que tem campo-alvo.
- O resultado histórico do T3 NÃO é ocultado: `brutos/20261212-0008-c1-{16.16,17.6}/resumo.json` continua dizendo
  REPROVADO (só por T3) e a matriz registra isso em linha própria.
- Substituição (escopo exato):
  - campos-alvo da PC-1r → verificação substituta = C4/T12 (classificação R9×PC-1r + emulação do desenho) + T9/T10/T11;
  - campos FORA da PC-1r → a comparação original do T3 é PRESERVADA campo a campo: texto_seguro, modo, motivo,
    todos_literais, original e item da lista iguais byte a byte à R9; única diferença admitida = chave
    `comentarios_mascarados` = 0 em campo SQL (ausente em campo não SQL);
  - contagens → iguais byte a byte em todo registro sem campo-alvo.

## 2. Evidência (derivada das saídas brutas já commitadas)
`formaliza-t3-c4.py` lê `brutos/20261212-0008-c1-*` (T3 original) e `brutos/20261211-2352-c4-*` (T12) e grava
`SUP-T3-C4.tsv` (76 linhas = 2 servidores × 2 sessões × 19 populações: oráculo 935, R9A 529 + 217, blocos 1–4 em
t3/t9/tpol/tr). Resultado: OK em todas.

| medida (somada nas 76 linhas) | valor |
|---|---|
| campos comparados | 13.608 |
| campos fora da PC-1r | 13.360 |
| … iguais byte a byte | 11.244 |
| … diferem só pela chave `comentarios_mascarados` = 0 | 2.116 |
| … qualquer outra diferença | **0** |
| campos-alvo da PC-1r | 248 (texto igual à R9 24, mudou 224) |
| registros sem campo-alvo com contagem diferente | **0** |
| T3 original: registro SEM nenhum campo SQL que difere | **0** |

Por servidor e sessão (iguais nas 4 combinações, salvo bloco 4/t3 no 17.6 = 63 campos, saída do banco de cada versão):
oráculo 941 campos (922 fora: 426 iguais + 496 só cm; 19 alvo), T3 original 513 registros diferem (17 com campo-alvo,
os demais só pela chave cm / contagem); R9A armazenadas 529 iguais, T3 igual; R9A funções 217 (185 fora: 182 + 3 só cm;
32 alvo), T3 32 registros diferem, todos com campo SQL; bloco 1 t9/tr 9 campos só cm (T3 "difere"); bloco 2 t9/tr 4
alvo e 6 só cm, tpol 3 alvo; blocos 3 e 4: iguais.

## 3. Estado
- C1/T3 original com motor C1+C2+C3+C4: REPROVADO (histórico, esperado por desenho) — supersedido por SUP-T3-C4.
- SUP-T3-C4 (preservação da R9 fora da PC-1r): APROVADO em 16.16 e 17.6, on/off (autoverificação).
- Regressão C1+C2+C3+C4: APROVADA com T3 supersedido (T1/T2 0 divergência; testa-c2 e testa-c3 APROVADO).
- Decisão final: avaliador / revisão independente de L2.

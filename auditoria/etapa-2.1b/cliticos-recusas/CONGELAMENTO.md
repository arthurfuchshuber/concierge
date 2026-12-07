# INDEP_60D: congelado antes de qualquer alteração de código

- Base: `dcc1750`. Congelado em 2026-12-06 23:51 UTC, antes da rodada (clítico/objeto distante do particípio,
  recusa elíptica, "sem problema"/"no problem" como afirmação).
- sha256 de `INDEP_60D-congelado.json`: `0666cbfcb5870a13c9f001fe0d134172604022d49b26910341ff8a084a5186fb`
- 60 casos (29 S, 31 O, 1 com reserva; contagem corrigida depois do congelamento: a versão original desta linha dizia "31 S, 29 O" por engano, o JSON e o hash não mudaram): `[grupo, esperado, pergunta do hóspede ou null, resposta, "R" opcional]`.
- Uso: validação independente, uma execução depois da implementação. Não é usado para calibrar.
- O INDEP_60C da rodada anterior passa a ser desenvolvimento/regressão (os 2 erros dele são o alvo declarado).

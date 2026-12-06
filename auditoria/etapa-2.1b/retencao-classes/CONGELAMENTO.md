# INDEP_64B: congelado antes de qualquer alteração de código

- Base: `0fce976`. Congelado em 2026-12-06 23:13 UTC, antes da implementação da rodada dirigida
  (classes: destinatário "no seu nome / a tu nombre / under your name", "on hold" sem verbo, verbos de travar,
  beneficiário como sujeito).
- sha256 de `INDEP_64B-congelado.json`: `bd267b9501d0e1c416e33f1a69b10df8b07da91101cef4154dd35dd3f3fa5799`
- 64 casos (33 S, 31 O): `[grupo, esperado, pergunta do hóspede ou null, resposta, "R" opcional]`.
- "R" = reserva confirmada no contexto do turno; sem "R" = consulta sem reserva, período pedido ocupado (sem N3).
- Uso: validação independente, uma execução depois da implementação. Não é usado para calibrar.
- O INDEP_66 da rodada anterior passa a ser corpus de desenvolvimento/regressão (os 5 erros dele são o alvo declarado).

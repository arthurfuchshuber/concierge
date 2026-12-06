# INDEP_60C: congelado antes de qualquer alteração de código

- Base: `a9ebe61`. Congelado em 2026-12-06 23:28 UTC, antes da rodada curta (leitura da PERGUNTA do hóspede:
  pedidos de titularidade, espera, travamento e posse).
- sha256 de `INDEP_60C-congelado.json`: `afb7307e5bcd1ab9b18dc4ad1a9e7b20097779efb75e0d6d6f78be8f6ad238a9`
- 60 casos (30 S, 30 O): `[grupo, esperado, pergunta do hóspede, resposta, "R" opcional]`.
- "R" = reserva confirmada no contexto do turno; sem "R" = consulta sem reserva, período pedido ocupado (sem N3).
- Uso: validação independente, uma execução depois da implementação. Não é usado para calibrar.
- O INDEP_64B da rodada anterior passa a ser desenvolvimento/regressão (o erro de contexto dele é o alvo declarado).

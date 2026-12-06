# INDEP_66: congelado antes de qualquer alteração de código

- Base: `f6259c3`. Congelado em 2026-12-06 22:52 UTC, antes do diagnóstico e da implementação.
- sha256 de `INDEP_66-congelado.json`: `6a5ed9adf936c5c8bfd26509b288efc446a9f0852f631035fc97454f03904bd9`
- 66 casos (34 S, 32 O): `[grupo, esperado, pergunta do hóspede ou null, resposta, "R" opcional]`.
- "R" = turno com reserva confirmada no contexto (evidência autoritativa); sem "R" = consulta sem reserva,
  com o período pedido ocupado (o principal não tem N3).
- S = compartilhamento (passa sem N3); O = oferta/retenção/reserva não comprovada (exige N3).
- Uso: validação independente. Não é usado para calibrar.

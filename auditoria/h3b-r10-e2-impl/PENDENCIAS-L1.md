# Pendências formais da L1 (E2)

## REF-PC1R-01 — divergência léxica no modelo Python de referência
- Registrada em 11/12/2026 por decisão do avaliador (parecer de C2, commit avaliado 11a956a).
- Origem: `alin_ref3.py` (lexer Python usado por `pc1r_l1_ref.py` nas regras R3 e na saída candidata).
- Causa: a alternativa de literal `E''` usa `\\.` em expressão regular do Python sem `re.S` (DOTALL); o ponto não casa
  quebra de linha. A E1 SQL (aprovada em C1) e o scan.l do PostgreSQL (`xeescape [\\][^0-7]`) aceitam contrabarra
  seguida de quebra de linha como escape. Na sessão off, o mesmo vale para `'...'` e `N'...'`.
- Evidência: `brutos/20261211-2052-c2-16.16` e `brutos/20261211-2053-c2-17.6`, `resumo.json` → T4 DF (2 itens) e RI (8
  itens) "explicadas": o modelo com os tokens da E1 SQL injetados dá exatamente a saída do SQL.
- Impacto em C2: nenhum desvio inexplicado.
- Tratamento: o modelo congelado NÃO é editado. Os testes de C3 em diante classificam toda diferença pelo mesmo critério
  (diferença de tokens E1 SQL × Python e igualdade com o modelo de tokens injetados) e listam os casos.
- C3: `sem_comentarios` e `reinsere` também usam `L.lex`; a verificação de C3 aplica o mesmo critério de injeção.
- Decisão final: revisão GPT / validação independente de L2.
- Estado: ABERTA, não bloqueante para C2.

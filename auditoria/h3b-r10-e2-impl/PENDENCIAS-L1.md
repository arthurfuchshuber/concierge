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

## Ressalvas da avaliação de C4 (12/12/2026)
- R1 — C1/T3 byte a byte deixa de valer em C4: regularizado por SUP-T3-C4 (SUPERSEDE-T3-C4.md, SUP-T3-C4.tsv); aguarda conferência do avaliador.
- R2 — P6 (linha de base de relógio) não executado sobre a saída PC-1r: obrigatório em L2.4.
- R3 — REF-PC1R-01 aberta: revisão independente em L2.
- R4 — mutantes ML01–ML23 (TA-11) não executados: L2.
- R5 — rótulo genérico de omissão no bloco 2: pendência de contrato, sem alterar agora.
- R6 — interpretação de comentarios_mascarados = 0 em campos SQL sem atuação da PC-1r: confirmar em revisão independente.
- R7 — modelo, código e testes do mesmo autor: verificação independente em L2.
- R8 — execução duplicada e 1ª execução interrompida por erro do teste: evidências preservadas (097473f, 8e52ed3, b335439).

## G-1 — arquivos fora da lista fechada (CONGELAMENTO-L1 §3, condição G)
- `SUPERSEDE-T3-C4.md`, `formaliza-t3-c4.py` e `SUP-T3-C4.tsv` (ebc2f5f) não estão na lista fechada do §3. Foram criados
  a pedido do avaliador para encerrar R1 (avaliação de C4, 12/12/2026); são só documento e derivação sobre brutos já
  commitados, sem código do motor. Registrado aqui como exige a condição G; decisão: avaliador / L2.

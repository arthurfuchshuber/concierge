| Etapa do critério | Registros | Chaves |
|---|---|---|
| registros do oráculo v4 (leitura canônica; 1.052 linhas físicas) | 935 | (todos) |
| F1 instrução EXECUTE de SQL dinâmico (exclui EXECUTE FUNCTION/PROCEDURE) | 7 | T12#r7, T13#r7, X08#r7, Q12#r8, Q15#r8, R30#r8-complemento, R10B04 |
| F2 operando com literal ou format(...) | 7 | T12#r7, T13#r7, X08#r7, Q12#r8, Q15#r8, R30#r8-complemento, R10B04 |
| F3 algum literal do operando com fragmento sb_frag (OPQ), igual nas 4 leituras | 5 | T12#r7, T13#r7, Q12#r8, R30#r8-complemento, R10B04 |
| F4 oráculo aceita só MASCARADO e deve_sumir não vazio (conflito com a projeção OMITIDO) | 3 | T12#r7, Q12#r8, R30#r8-complemento |
| S1–S7 sobreposição aplicada (lista fechada + impressão + evidência + motivo) | 3 | T12#r7, Q12#r8, R30#r8-complemento |

Varredura: 3740 avaliações C2 (4 saídas × 935 registros), com e sem a sobreposição; mudam de veredito: T12#r7 (OMITIDO_limpo), Q12#r8 (OMITIDO_limpo), R30#r8-complemento (OMITIDO_limpo).

| Seção | Verificações | OK | Falha |
|---|---|---|---|
| funil | 6 | 6 | 0 |
| evidencia | 9 | 9 | 0 |
| varredura | 1 | 1 | 0 |
| autoteste | 188 | 188 | 0 |
| mutante | 10 | 10 | 0 |

Sobreposição proposta, não aprovada. Oráculo v4 inalterado. **Testes de comportamento da E3 executados: 0.**

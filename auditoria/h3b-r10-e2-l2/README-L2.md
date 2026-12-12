# L2 — validação da E2 (H3-b R10)

Pasta de trabalho de L2, segregada de L1. Branch `h3b-r10-e2-l2`, criada exatamente em
`9d7ec12b6c360e398761acb6dc2bc17654c7e86c` (referência congelada de L1, branch `h3b-r10-e2-impl`).

- `auditoria/h3b-r10-e2-impl/` (L1) é imutável: nenhum byte muda em L2. Conferência: `verifica-l1.sh` e
  `git diff --quiet 9d7ec12b HEAD -- auditoria/h3b-r10-e2-impl`.
- Cada subetapa só começa com autorização do avaliador (GPT) e validação do titular, e só cria os arquivos da sua lista
  fechada. Autorizada até agora: L2.1 (reprodução do congelamento). L2.2–L2.13 bloqueadas.
- Papéis (ressalva R7): Claude é o autor do código, do modelo e dos testes de L1 e atua em L2 só como operador; a
  conclusão independente exige pessoa sem autoria em L1, indicada pelo titular. Outro modelo é revisor auxiliar.
- Sem PR, merge, migration, deploy, produção, secrets; TA-14 fora.

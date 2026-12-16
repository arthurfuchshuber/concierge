# E3 · congelamento (G3), antes de qualquer código

- Autorização: titular, 15/12/2026 16:05:19 UTC ("Autorizo a E3 em sombra"). Escopo G2 aceito pelo avaliador com os
  ajustes A1–A10.
- Base da implementação: `main` 3272ff30f6975ba77911b6edb04e6da452e2a843 (E1+E2 em `tools/h3b-coleta/`).
- Desenho congelado: `auditoria/h3b-r10-e3-revalidacao` 228521c31d578fd068a1c7d521942c4c4e17a892. Os insumos ficam
  fora da `main`; os testes os leem por `git show <commit>:<caminho>` e conferem o SHA-256 de `CONGELAMENTO-E3.tsv`.
- `MUTANTES-E3.tsv`: os 28 mutantes da §10.1 (M01–M28), um por regra R1–R9 (MR1–MR9), um por evidência (a)–(f)
  (MEa–MEf) e um por passo da §2.1 (MP1–MP8): 51 no total, com os casos que devem matá-los. Mutante declarado
  equivalente só com justificativa escrita no relatório.
- Matriz: 99 casos (25 positivos, 14 negativos, 60 adversariais), expectativas de `matriz-e3-proposta.tsv` sem mudança.
  Regressão separada: oráculo v4 (935 casos vigentes), regressão da E1 (1.949 entradas) e casos da E1 (106).
- Falha fechada (A9) e C01#157-sql em INVALIDA/OMITIDO (A10).
- Execução autoral, não independente (R7).

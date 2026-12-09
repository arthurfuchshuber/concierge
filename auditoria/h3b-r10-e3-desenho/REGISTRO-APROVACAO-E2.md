# Registro da aprovação do desenho da E2 (H3-b · R10)

Documento novo, em pasta própria. Nenhum artefato da E2 (`auditoria/h3b-r10-e2-desenho/`), da E1, da v1–v5, da R9
ou da R9A foi alterado. As declarações "não aprovado" dentro do `../h3b-r10-e2-desenho/DESENHO-E2.md` continuam valendo como registro do
estado na data em que foram escritas.

## Decisão

| Item | Conteúdo |
|---|---|
| Data | 09/12/2026, 11:50 UTC (08:50 em Brasília), mensagem do titular que autoriza o desenho da E3 |
| Decisão registrada | A auditoria independente aprovou o **desenho** da E2 |
| Objeto aprovado | Branch `auditoria/h3b-r10-e2-desenho`, head `00b0d1b922d5942704a6b5a2390611c6a5209185` (pasta `auditoria/h3b-r10-e2-desenho/`) |
| Histórico | `f40035e` 1º desenho → `6c1da8f` revisão 1 → `34c46b5`/`d650ed5` revisão 2 → `fd714a2` evidência → `ece8496`/`549ad65`/`c9e755a` revisão 3 → `e0a6191`/`32b2ca8`/`00b0d1b` revisão 4 |
| Evidência de reprodução | `../h3b-r10-e2-desenho/verifica-desenho-e2.sh` 12/12 em modo estrito (`../h3b-r10-e2-desenho/reproducao-desenho-e2.log`), `../h3b-r10-e2-desenho/SHA256SUMS` |
| O que a aprovação cobre | Só o **desenho**. A implementação da E2 não foi autorizada e **não existe código da E2** |

## Pendências da E2 que seguem abertas e são herdadas pela E3

1. **Versão e codificação do PostgreSQL de produção desconhecidas.** `normalize` exige PostgreSQL 13 (D-E2-3). O
   desenho da E3 (§9) mostra que a dependência mais forte já está na R9 e na E1: `regexp_like` e `regexp_count`
   exigem PostgreSQL 15.
2. **R-C1:** a E1 aprovada não vê `concat`/`concat_ws` com variável como segmento dinâmico. O tratamento proposto
   está no `DESENHO-E3.md` §6, sem alterar a E1.
3. **Formas que o scanner auxiliar da auditoria não suporta** (`NaoSuportado` → `SEM_CONFERENCIA`). Ficam como
   limitação da conferência, não do motor.
4. **R-N6 e R-N7:** léxico só em inglês; falsos positivos assumidos da política conservadora de caracteres.
5. **42 casos da E2 sem conferência executável** e **0 testes de comportamento** da E2.
6. **A E2 é diagnóstica:** produz `sb2_anot` e não aprova, libera nem altera decisão nenhuma (D-E2-8, D-E2-9,
   D-E2-10). A E3 preserva esta propriedade (`DESENHO-E3.md` §3).

## Dependência de ordem

O código da E3 lê `sb2_anot`. Por isso, mesmo com o desenho da E3 aprovado, **a implementação da E3 depende de a
implementação da E2 existir, ter sido autorizada e aprovada** (`DESENHO-E3.md` §11, dependência DEP-1).

## O que continua proibido até nova autorização

- Implementar a E2, a E3 ou as etapas E4–E6.
- Alterar G5, G6 ou G8, a E1, a E2 aprovada, a R9, a R9A, os quatro blocos, o oráculo ou a `main`.
- PR, merge, migration, deploy; Supabase, Lovable ou produção.

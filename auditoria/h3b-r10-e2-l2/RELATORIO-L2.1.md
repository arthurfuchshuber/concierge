# RELATORIO-L2.1 — reprodução do congelamento L1

Operador: Claude, autor de L1. **Reprodução do autor, NÃO independente.** A avaliação independente não foi realizada
(decisão do titular, 12/12/2026 14:22 UTC: "sem pessoa por enquanto"). Este relatório não aprova L2.1 nem a E2.

Referência: `h3b-r10-e2-impl` @ `9d7ec12b6c360e398761acb6dc2bc17654c7e86c`. Branch de trabalho `h3b-r10-e2-l2`, criada
exatamente nesse commit. Hash de `logs/l2.1-hashes-finais.log`:
`afd8a8008d8696463aa568e3a9c65d1f3f1382f421fc67d3bd58705ec595c97d`.

## Resultados (evidência integral nos logs)

| verificação | resultado | log |
|---|---|---|
| refs de L1 local/remota e de L2 = 9d7ec12b antes de escrever; árvore limpa | conferido | execucao-autor |
| verifica-l1.sh na branch L2 antes de escrever | 7.064 OK, 0 falha | execucao-autor |
| clone completo novo do GitHub; não raso; HEAD 9d7ec12b | conferido | execucao-autor |
| ancestralidade de 20 commits (420e7c2 … 9d7ec12b), um a um | 20/20 ancestrais | execucao-autor |
| arquivos versionados em auditoria/h3b-r10-e2-impl | 3.549 | execucao-autor |
| verifica-l1.sh no clone novo | 7.064 OK, 0 falha; 2 POS; MATRIZ +827 e PENDENCIAS +1.484 octetos append-only | execucao-autor |
| conferência cruzada sem a lógica do verificador (cruza.py, git ls-files -z) | 3.546 do manifesto presentes; 3.544 iguais + 2 APPEND com prefixo igual; 0 divergente; 0 extra; 3.423 itens dos SHA256SUMS internos de 36 pastas de brutos iguais (4 pastas interrompidas sem SHA256SUMS, declaradas) | execucao-autor |
| testes negativos/positivos (14) | 14/14 com o resultado esperado (12 rejeitados, 2 aceitos) | testes-negativos |

Testes: extra commitado; extra ignorado pelo .gitignore; falta; código divergente; bruto divergente; base alterada;
mudança fora da pasta; prefixo append alterado; renomeação; alteração sem commit; história reescrita (git replace de
92c57ef6, novo nesta etapa); clone raso real (--depth 1) = REJEITADOS. Acréscimo append-only e __pycache__ local
ignorado = ACEITOS.

## Inspeção do verificador: o que ele NÃO cobre
1. Não executa nada: não conecta a banco, não roda C1–C7 nem confere se os brutos são os resultados corretos; garante
   integridade e rastreabilidade, não correção técnica (isso é L2.2 em diante).
2. Confia no próprio manifesto embutido: um verificador trocado junto com os arquivos passaria. Mitigação: o hash do
   verificador (31e24128…) está no relatório de L1.2, no MANIFESTO-L2.1 e foi conferido de fora; a conferência cruzada
   desta etapa não usa a lógica dele.
3. V6 só confere que os resumos brutos CITAM os hashes, não o conteúdo dos resumos.
4. V7 aceita por nome 4 pastas sem SHA256SUMS e `console.log` fora dos SHA256SUMS internos (exceções de L1.2).
5. APPEND aceita qualquer acréscimo no fim de MATRIZ e PENDENCIAS; o conteúdo acrescentado não é validado.
6. Precisa do histórico completo desde 420e7c2; em clone raso falha fechado (comprovado).
7. História reescrita com git replace é pega pelo V5 (teste N14); V1–V4 leem só a árvore de trabalho.

## Conferência pós-commit
Registrada no relatório ao avaliador (não pode estar neste arquivo, que é commitado antes dela): `git diff --name-only
9d7ec12b..HEAD` = os 9 caminhos; `git diff --quiet 9d7ec12b HEAD -- auditoria/h3b-r10-e2-impl`; ref remota de L1 =
9d7ec12b; verifica-l1.sh na branch L2 depois do commit.

## Limitação
Sem avaliação independente, L2.1 fica como reprodução do autor. Os logs `l2.1-clone-independente.log` e
`l2.1-verificacao-independente.log` registram "independência não realizada".

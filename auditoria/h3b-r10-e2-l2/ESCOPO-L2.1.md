# ESCOPO-L2.1 — reprodução do congelamento L1

Plano aprovado pelo avaliador (revisão 1, com 2 ajustes: hashes com caminhos seguros `git ls-files -z`; ancestralidade
registrada commit a commit). Início validado pelo titular em 12/12/2026 14:22 UTC, opção "sem pessoa por enquanto":
a avaliação independente NÃO é realizada nesta execução e fica registrada como limitação.

## Lista fechada (9 caminhos exatos)
`README-L2.md`, `ESCOPO-L2.1.md`, `MANIFESTO-L2.1.sha256`, `RELATORIO-L2.1.md`, `logs/l2.1-execucao-autor.log`,
`logs/l2.1-clone-independente.log`, `logs/l2.1-verificacao-independente.log`, `logs/l2.1-testes-negativos.log`,
`logs/l2.1-hashes-finais.log`. Os logs entram com `git add -f` caminho a caminho (o .gitignore ignora *.log).

## Atividades
1. Estado inicial antes de escrever: refs de `h3b-r10-e2-impl` (local e remota) e de `h3b-r10-e2-l2` = 9d7ec12b; árvore
   limpa; `verifica-l1.sh` = 0 falha.
2. MANIFESTO-L2.1.sha256 antes da execução: commit de referência, ambiente, ferramentas, entradas de L1, 17 bases e os
   2 scripts temporários (`/tmp/l21/neg-l21.sh`, `/tmp/l21/cruza.py`; conteúdo integral nos logs).
3. Clone completo novo: HEAD, não raso, ancestralidade de 20 commits um a um, 3.549 arquivos, `verifica-l1.sh`.
4. Conferência cruzada sem a lógica do verificador (`cruza.py`): hash próprio de cada arquivo versionado comparado com o
   manifesto embutido e com os SHA256SUMS internos dos brutos.
5. Testes negativos e positivos em cópias descartáveis (`neg-l21.sh`), incluindo clone raso real e história reescrita.
6. Hashes de todas as saídas em `l2.1-hashes-finais.log`; commit único dos 9 caminhos; conferência pós-commit
   (`git diff --name-only 9d7ec12b..HEAD` = os 9; nenhum byte de L1 mudou; ref remota de L1 = 9d7ec12b;
   `verifica-l1.sh` = 0 falha).

## Critérios
Aprovação e reprovação conforme a tabela do avaliador. Divergência inesperada é registrada e volta para orientação, sem
correção improvisada. A aprovação de L2.1 não aprova a E2 nem libera L2.2.

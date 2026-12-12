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

## G-1 — arquivos fora da lista fechada (CONGELAMENTO-L1 §3, condição G) — inventário completo para regularização

Inventário mecânico de 12/12/2026 (`git ls-tree HEAD` da pasta × lista do CONGELAMENTO-L1 §3 + AJUSTES §3.3; commit de
criação por `git log --diff-filter=A`). Nenhum arquivo fora de `auditoria/h3b-r10-e2-impl/` foi alterado. Os arquivos do
L1.0 (alin_ref3.py, pc1r_l1_ref.py, casos-l1*.tsv, gera-casos-l1*.py, diferencia-modelo-l1.py,
resultado-diferencia-modelo-l1.txt, CONGELAMENTO*, SHA256SUMS*) fazem parte do congelamento aprovado e não entram aqui.

| arquivo | criado em | sha256 (16) | natureza | motivo |
|---|---|---|---|---|
| `c2sql.py` | 4700359 | 9884077f4da12f7a | gerador de código (C2) | trecho SQL da PC-1r gerado à parte e incluído por build-pc1.py; declarado no relatório de C2 |
| `c3sql.py` | e6dc471 | f448eb989fc91302 | gerador de código (C3) | trecho SQL da PC1-I2; declarado no relatório de C3 |
| `PENDENCIAS-L1.md` | 9fffee8 | (muda a cada registro) | documento | registro de pendências exigido pela regra 4 do AJUSTES §3 e pelo avaliador (REF-PC1R-01, R1–R8) |
| `SUPERSEDE-T3-C4.md` | ebc2f5f | dc8c6b5c4fbd9f23 | documento | R1 da avaliação de C4 (pedido do avaliador) |
| `formaliza-t3-c4.py` | ebc2f5f | a7a19b515bf00ae7 | derivação sobre brutos (só leitura) | R1 |
| `SUP-T3-C4.tsv` | ebc2f5f | 47eaa31694620af5 | saída de formaliza-t3-c4.py | R1 |
| `testa-c5-alin17.py` | 55b38fa | 79f8418ee7273070 | teste (variante declarada) | alternativa B do parecer de C5 (17.6 sem DIN) |
| `brutos/20261212-0223-c5-17.6/INTERROMPIDA.md` | a3acd785 | 4c657e43cba1c8a3 | nota escrita à mão DENTRO de brutos/ | registra a interrupção ambiental; fere a regra 2 do AJUSTES §3 (brutos só com saídas geradas). Os brutos em si não foram tocados (SHA256SUMS cobre a nota e os arquivos gerados) |

Proposta de regularização (decisão do avaliador): (1) aprovar esta lista como adendo formal à lista fechada, sem editar
os documentos congelados; (2) `verifica-l1.sh` (L1.2) passa a aceitar exatamente estes nomes, com os sha256 finais
conferidos no congelamento do código; (3) daqui em diante, nota de interrupção vai para `logs/`, não para `brutos/`;
(4) qualquer arquivo novo fora da lista volta a ser registrado aqui ANTES do commit que o cria.

## PERF-DIN-17 — desempenho da DIN (sb2_din, E2 já aprovada) no PG 17.6
- Medido em C5 (casos106 da E1, sombra 9124ecb, jit off): sb2_din 90,5 s no 16.16 e mais de 150 s no 17.6 (limite);
  a E1 sozinha leva 3 s nos dois. Fora do escopo de C5 (o ALIN não muda a DIN). Risco para TA-12/TA-13 (produção 17.6).
- Decisão do avaliador (parecer de C5): investigação específica, fora de C5; o T15 das populações pesadas no 17.6 fica
  PENDENTE para a validação integrada de L2 e não pode ser inferido do 16.16.

## G-1 — decisão do avaliador (parecer de C5/G-1, 12/12/2026) e registro append-only
- REGULARIZADA como governança (não aprovação técnica dos conteúdos): os 7 arquivos do inventário acima entram como
  adendo formal à lista fechada; INTERROMPIDA.md fica como exceção histórica intacta, sem repetição (novas notas em
  `logs/`). CONGELAMENTO-L1.md e CONGELAMENTO-L1-AJUSTES.md não são editados. `verifica-l1.sh` (L1.2) aceita só os
  caminhos enumerados, sem curinga, com sha256 completos conferidos no congelamento. Este arquivo passa a ser append-only.
- Registro ANTES do commit de criação (condição 4): `testa-c5-t15-17.py` — variante declarada só do T15 de C5 no 17.6,
  pedida no mesmo parecer ("resolver o T15 de C5 em PG17.6 antes de C6"); aguarda aceite do avaliador no relatório.

## BUILD-C7 — build-pc1.py modificado em C7 (registro append-only, modelo do SUP-T3-C4; decisão do avaliador no parecer de C7)
- Hash histórico (referência de C1–C6, preservado nos resumos de C2–C6): `build-pc1.py` = 20356759beb53d9147f545b9b1aaec54a7cb315f226c4b0b0af5d6eb7d61530c.
- Hash da versão modificada em C7 (ac22fa03): 50d05ff0742d637bee32d67e8ac712f6db02cb0d73173443d47a33f66f41437a.
- Trecho acrescentado: imports shutil/subprocess/tempfile; R9A, R9A_SHA, r9a_sha(), r9a(); no `__main__`, um laço que grava
  armazenadas-pc1.sql e funcoes-pc1.sql. motor(), blocos() e os demais nós de topo são iguais pela árvore sintática
  (verificação C7-C em testa-c7.py --complemento).
- motor() e blocos() continuam gerando engine-pc1.sql (1a8c2767…) e bloco1..4-pc1.sql com o sha256 aprovado (testa-c7 C7.5).
- testa-c6.py fixa o hash histórico de build-pc1.py: não pode ser reproduzido literalmente contra a versão nova sem
  atualizar essa referência; os resultados de C6 (31e6d9c3) NÃO são alterados. Tratamento final no congelamento L1.2.
- Lacuna apontada pelo avaliador em C7.5 (o cabeçalho de testa-c7 citava sombra e testa-c1..c6, mas o dicionário APROVADO
  não os conferia): fechada pelo modo `--complemento` (C7-A/B), commitado antes de rodar.

## L1.2 — reconciliação documental (ressalvas do parecer de L1.2, 12/12/2026; registro append-only)
- Contagem final: a pasta versiona 3.549 arquivos = 3.546 do manifesto (inclui RELATORIO-L1.md) + verifica-l1.sh + 2 registros POS (logs/l12-verifica-worktree.log e logs/l12-verifica-clone-limpo.log, ambos sobre b742e25e). O RELATORIO-L1.md (congelado no manifesto) cita 3.547 porque foi escrito antes dos registros POS; não é editado, esta linha o complementa.
- Verificação do estado final b5109c8f (clone limpo novo do GitHub, saída integral abaixo). O commit que acrescenta esta seção só altera PENDENCIAS-L1.md (APPEND), o que o próprio V3 confere pelo prefixo congelado. Autoverificação, não independente.

```
== verifica-l1.sh  HEAD=b5109c8fa4dd9bb2e00f3bde6a9b9d46bf1ba084
== V1 bases imutáveis
== V2 nada fora da pasta mudou desde 420e7c2
== V3 lista fechada (3546 arquivos no manifesto + verifica-l1.sh + registros POS)
   registros POS versionados: 2
   MATRIZ-TA-L1.tsv: 827 octetos acrescentados depois do congelamento (append-only)
   categorias: ADENDO-G1=7 APPEND=2 BRUTO=3496 CODIGO=8 DOC-L1.2=1 EXCECAO-HISTORICA=1 GERADO-C7=2 L1.0-AJUSTES=4 L1.0-CONGELADO=8 LOG=10 TESTE=7 
== V4 árvore de trabalho
== V5 hashes históricos no git
== V6 hashes citados nas evidências brutas
== V7 integridade interna dos brutos
== V8 SHA256SUMS do L1.0
== V9 nomes das pastas de brutos
== RESULTADO: 7064 conferências OK, 0 falhas
CONGELAMENTO L1 ÍNTEGRO
```

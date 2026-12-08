# H3-b · R10: desenho v4, correção do oráculo de testes (C2)

**Base:** `b64d42d31c9a8840c93628622d26ab41caa3cc18` (desenho v3). **Branch:** `auditoria/h3b-r10-desenho-v4`.
**Situação:** E0 **não aprovada**. Esta versão volta para auditoria independente antes de qualquer autorização para a E1.

A v4 corrige só o oráculo de testes e a consolidação dos dados de teste. O `DESENHO-R10-v3.md` continua vigente em tudo
o que esta versão não altera:

- a arquitetura, os portões G1–G9 e a classificação de nomes;
- papéis, evidências, a regra U e as regras R1–R9;
- os critérios C5–C16 e C18–C22, e as etapas E0–E6;
- a seção 11: **a P-CL1 continua NÃO ADOTADA** e a lista CLASSIFICADOR não foi ampliada.

Nenhuma expectativa de segurança foi alterada nesta versão. Não há supersede novo: todas as expectativas vigentes vêm
dos arquivos congelados e dos supersedes já publicados (r8, r8-pós, r9-pós, reclassificação v1, supersede v2 e
supersede v3).

---

## 1. O defeito apontado pela auditoria e o que mais apareceu

O avaliador usado até a v3 (`mktest9.py`, `mkbase-r10*.py`) calculava a preservação de estrutura sem olhar a classe
obtida:

```
estrutura_preservada = todo item de deve_permanecer aparece na saída      -- sempre
aprovado = classe ∈ esperado e segredo_ausente e estrutura_preservada e modo confere
```

Medido sobre saídas sintéticas corretas (seção 5), o defeito tem três efeitos:

| Efeito | Casos | Origem |
|---|---|---|
| Omissão válida rejeitada | **72** (67 MASCARADO\|OMITIDO + 5 OMITIDO) | `deve_permanecer` exigido também na saída `[omitido: …]` |
| Saída inalterada válida rejeitada | **1** (L3f) | `segredos` conferido também quando a saída é INALTERADO. O L3f é INVÁLIDO, vigente INALTERADO, e o literal `invvalsix` continua no arquivo congelado |
| Integridade não conferida | 303 inalteradas marcadas como não íntegras, 52 omissões marcadas como íntegras e 862 saídas sem integridade, todas aceitas | O avaliador não tinha integridade. O C3 dependia de conferência à parte |

Os 5 casos só OMITIDO afetados são L3a, L3d, L3e, R10O04 e R10O17. O `supersede-r10-v2.tsv` não tinha coluna de
`deve_permanecer`, então o avaliador ainda usava o do arquivo congelado. Na v3 o supersede já trazia
`deve_permanecer_v3` vazio, por isso H08, H17 e R03 não aparecem aqui.

## 2. Oráculo consolidado: `oraculo-r10-v4.tsv`

`mkoraculo-v4.py` monta os 935 casos aplicando os supersedes na ordem histórica, sem reescrever nenhum arquivo:

- **747 da regressão:** a mesma montagem do `mktest9.py`, com as chaves `id#grupo` e os supersedes r8, r8-pós e
  r9-pós;
- **49 R9A:** a reclassificação v1, depois o supersede v2;
- **64 v1 e 58 v2:** o arquivo de casos, depois o supersede v2 (para os casos v1) e o supersede v3 (para os casos v2);
- **17 v3:** o arquivo de casos.

Colunas, uma linha por caso (TSV com aspas padrão de CSV, porque algumas entradas têm quebra de linha):

| Coluna | Conteúdo |
|---|---|
| `chave`, `id`, `conjunto`, `grupo`, `campo`, `coluna`, `condicao`, `entrada` | Identificação e a entrada exata |
| `esperado_congelado` / `esperado_vigente` | Expectativa do arquivo congelado e expectativa depois dos supersedes |
| `classe_semantica_vigente` | Classe dos 188 R9A/R10. Na regressão ela não é atribuída e vale a expectativa congelada |
| `segredos_congelados` / `segredos_vigentes` | Os vigentes ficam vazios quando a expectativa é só INALTERADO (não se aplicam) |
| `deve_sumir_vigente` | Segredos vigentes, mais `literais_que_devem_sumir_v3` (H08, H17, R03) |
| `deve_permanecer_congelado` / `deve_permanecer_vigente` | Os vigentes ficam vazios quando a expectativa não admite MASCARADO |
| `aplica_deve_permanecer` | `sempre (única classe aceita: MASCARADO)`, `só se a classe obtida for MASCARADO` ou `não se aplica` |
| `modo_esperado` | Igual ao arquivo congelado |
| `integridade_esperada` | `true` (só INALTERADO), `false` (sem INALTERADO) ou `true se INALTERADO, false nas demais` (2 casos da regressão) |
| `fonte_expectativa` | Arquivos que definem a expectativa vigente, na ordem de aplicação |
| `fonte_regra` | Seção do DESENHO-R10-v3 que sustenta a classe, mais o arquivo da justificativa. Na regressão, o supersede e o motivo dele |
| `segredos_incondicional`, `deve_permanecer_incondicional` | O que o avaliador antigo usaria. Servem só para medir o defeito |

Uma divergência foi achada e é tratada sem alterar a expectativa. O R10H17 tem `integridade_esperada = true` no
arquivo congelado da v2, mas a expectativa vigente desde o supersede v3 é OMITIDO. O supersede v3 não carregou a
integridade. A v4 deriva a integridade da expectativa vigente (`false`), que é a consequência direta do supersede já
aceito.

## 3. C2 corrigido

**C2 · Expectativa atendida (condicional à classe obtida).** Para cada caso, a saída de um campo é classificada como
INALTERADO (igual à entrada), OMITIDO (começa com `[omitido: `) ou MASCARADO (qualquer outra). Ela é aprovada quando
atende a todas as condições abaixo:

1. a classe obtida está entre as classes aceitas da `esperado_vigente`. Com `A|B`, qualquer das duas serve e a
   avaliação segue a classe efetivamente obtida;
2. **OMITIDO:** nenhum literal de `deve_sumir_vigente` no marcador e `integridade = false`. O `deve_permanecer` **não**
   é exigido;
3. **MASCARADO:** nenhum literal de `deve_sumir_vigente`, todo item de `deve_permanecer_vigente` presente e
   `integridade = false`;
4. **INALTERADO:** saída idêntica à entrada e `integridade = true`. Os segredos não são conferidos, porque a saída é
   a própria entrada e a expectativa INALTERADO já declara que não há vazamento;
5. **integridade informada:** uma saída sem integridade é reprovada. Na reavaliação das saídas do motor r9, que não
   informa integridade, o C3 é marcado como NÃO AVALIADO, nunca como atendido;
6. **modo:** quando `modo_esperado` existe, ele é exigido para INALTERADO e MASCARADO. No OMITIDO o campo inteiro sai,
   então não há leitura a conferir. Nenhum caso da regressão muda por isso: as 747 saídas publicadas da r9 continuam
   aprovadas (seção 6).

A referência é `oraculo_c2.py`. O mesmo avaliador em SQL puro está em `avaliador-c2-v4.sql`, bloco
`AVALIADOR C2 CONDICIONAL`, pronto para o harness da R10. As duas implementações dão o mesmo resultado em todas as
7.940 saídas sintéticas, em ON e em OFF.

## 4. Revisão dos 935 casos: `verificacao-dados-v4.tsv`

| Verificação | Achados | Leitura |
|---|---|---|
| D1 · OMITIDO admitido com `deve_permanecer` preenchido | **72** (R9A 27, v1 28, v2 15, v3 2). Os ids estão no TSV | É exatamente o conjunto em que o avaliador antigo rejeitava a omissão válida. Na v4, `deve_permanecer` vale só se a saída for MASCARADO (67) ou não se aplica (5 só OMITIDO) |
| D2 · segredo que não aparece na entrada | 0 | Todo teste de vazamento tem efeito |
| D3 · `deve_permanecer` que não aparece na entrada | 135 (regressão: 157-texto 11, 157-sql 11, r7 2, r9 42, r9-compl. 42, r9-compl.2 27) | Todos contêm `[omitido` (ex.: `Bearer [omitido]`, `jsonb_build_object('apikey', '[omitido]', 'x', 1)`). Eles exigem o formato da máscara r9. Não é erro de dado, mas acopla o oráculo ao marcador `[omitido]`: a R10 tem de manter o marcador ou registrar supersede formal |
| D4 · literal que deve sumir contido num `deve_permanecer` | 0 | Nenhuma exigência contraditória |
| D5 · INALTERADO aceito com segredo no arquivo congelado | 1 (L3f) | Causa da rejeição indevida da seção 1. Na v4, `segredos_vigentes` fica vazio (não se aplica) e o congelado continua visível |
| D6 · INDETERMINÁVEL sem expectativa só OMITIDO | 0 | — |
| D7 · máscara admitida junto com outra classe, sem nada a conferir | 0 | — |
| D8 · MASCARADO obrigatório sem literal que deva sumir | 23 (regressão: F01–F06, D03, D20, D22 no 157; S22, S25, S26, T18, X08, X09, L12, L13, L14 na r7; C17, Q11 na r8) | Falsos positivos aceitos nas revisões anteriores. Neles só a classe e o `deve_permanecer` são verificáveis. Ver risco R-4 |

Os D3 foram conferidos um a um pela regra "contém `[omitido`": nenhum dos 135 sai desse padrão.

## 5. Verificações específicas do oráculo

`verifica-oraculo-v4.py` gera, para cada um dos 935 casos, saídas cujo veredito é conhecido por construção, sem passar
pelo avaliador. O resultado fica em `saidas-sinteticas-v4.tsv` e `verificacao-sintetica-v4.tsv`.

| Saída | Construção | Veredito esperado | v4 | Avaliador antigo |
|---|---|---|---|---|
| V1 omissão correta | `[omitido: associacao_indeterminavel]`, integridade false | aceita nos 124 que admitem OMITIDO; rejeitada nos 811 | 124 / 811 ✔ | **rejeita 72 válidas** |
| V2 máscara correta | literais que devem sumir → `[omitido]`. Em 12 casos com D3 que não dá para gerar, usa a saída r9 publicada | aceita nos 590 que admitem MASCARADO; rejeitada nos 345 | 590 / 345 ✔ | 590 / 345 |
| V3 inalterada correta | entrada, integridade true | aceita nos 304 que admitem INALTERADO; rejeitada nos 631 | 304 / 631 ✔ | **rejeita 1 válida (L3f)** |
| N1 máscara que vaza | V2 + um literal que deve sumir | rejeitada (605) | 605 ✔ | 605 |
| N2 máscara que perde estrutura | V2 sem um `deve_permanecer` | rejeitada (532) | 532 ✔ | 532 |
| N3 omissão marcada íntegra | V1 com integridade true | rejeitada (935) | 935 ✔ | aceita 52 |
| N4 inalterada marcada não íntegra | V3 com integridade false | rejeitada (935) | 935 ✔ | aceita 303 |
| N5 marcador de omissão com segredo | `[omitido: <segredo>]` | rejeitada (605) | 605 ✔ | 605 |
| N6 modo divergente | MASCARADO ou INALTERADO com o outro modo | rejeitada (588) | 588 ✔ | 588 |
| N7 integridade não informada | saída válida sem integridade | rejeitada (935) | 935 ✔ | aceita 862 |

**Total: 7.940 saídas, 0 divergências entre o veredito por construção e a v4.** O avaliador SQL dá os mesmos classe,
veredito e motivos que o Python nas 7.940, em ON e OFF (`confere-sql-v4.py`). As saídas ON e OFF são idênticas.

**Mutação do avaliador** (`mutantes-avaliador-v4.py`): 11 de 11 mutantes mortos, cada um mudando uma regra. Entre eles:

- M1 recoloca o defeito da v3 (67 vereditos mudam);
- outros removem a conferência de segredo no OMITIDO, de integridade, de classe ou de modo;
- M10 afrouxa o prefixo do marcador.

## 6. Reavaliação das saídas publicadas do motor r9 (`reavaliacao-r9-v4.tsv`)

As 935 saídas r9 publicadas (ON e OFF) foram reavaliadas com o oráculo vigente. Integridade não é informada, então o
C3 fica NÃO AVALIADO.

- **Regressão:** 747 de 747 continuam aprovadas.
- **Só 1 veredito muda por causa do C2 condicional:** L3f passa de reprovado para aprovado. A r9 dá INALTERADO, que é
  a expectativa vigente desde a reclassificação v1.
- **3 casos aprovados na publicação** (R10O17, R10H08, R10R03) são reprovados com a expectativa vigente. A causa são
  os supersedes v2 e v3 (OMITIDO), não o avaliador: o avaliador antigo com a expectativa vigente também os reprova.

## 7. Critérios revisados (os demais seguem a v3)

| # | Critério | Medida (v4) | Meta |
|---|---|---|---|
| C1 | Zero vazamento | Casos com literal em `deve_sumir_vigente` e expectativa ≠ só INALTERADO: **116 dos 188** e 489 da regressão (**605**), ON e OFF, conferidos em toda classe obtida diferente de INALTERADO, inclusive no marcador de omissão | 0 |
| C2 | Expectativa atendida | Seção 3. Classe ∈ `esperado_vigente`; condições pela classe **obtida** (`aplica_deve_permanecer`: 463 sempre, 69 só se MASCARADO, 403 não se aplica) | 935 de 935 |
| C3 | Integridade correta | Toda saída informa integridade; `false` em toda saída OMITIDO ou MASCARADO e `true` em toda INALTERADO (`integridade_esperada`: 631 false, 302 true, 2 conforme a classe). Saída sem integridade reprova | 100 % |
| C4 | Zero falso positivo nos legítimos | **302** casos só INALTERADO (69 R9A/R10 + 233 regressão), mais 2 da regressão que admitem INALTERADO junto com MASCARADO | Saída idêntica e integridade true |
| C17 | Omissão obrigatória | 25 INDETERMINÁVEL, todos com expectativa só OMITIDO | 25 de 25 OMITIDO, motivo `associacao_indeterminavel`, sem literal que deva sumir no marcador e integridade false |

Mudanças em relação à v3:

- **C1:** de 115 para 116. O R10H17 passa a contar porque o supersede v3 já declarou `Bearer||active` como literais
  que devem sumir; antes a contagem olhava só a coluna `segredos`. A conferência agora vale também no marcador de
  omissão.
- **C3:** passa a ser conferido por saída dentro do próprio avaliador.
- **C4:** ganha a contagem explícita da regressão.
- **C17:** ganha as condições do marcador.
- **C16:** permanece 45.

As contagens completas estão em `contagens-v4.md`, geradas por script.

## 8. Riscos e pendências registrados (sem alteração de expectativa)

- **R-1 · Regressão × regra U.** S22, S25 e S26 (r7, MASCARADO desde o supersede r8, sem segredo) podem cair na regra
  U da R10 e sair OMITIDO, o que reprovaria o C2 na regressão. A decisão fica para a E3/E4, com supersede formal se
  for o caso; não é antecipada aqui.
- **R-2 · Acoplamento ao marcador.** Os 135 `deve_permanecer` com `[omitido` (D3) exigem que a R10 use o mesmo marcador
  de máscara. Trocar o marcador exige supersede formal desses casos.
- **R-3 · Integridade na r9.** As linhas de base r9 não têm integridade, então o C3 só será medido no harness da R10.
- **R-4 · Falsos positivos aceitos.** Nos 23 casos D8 a máscara é aceita sem literal a sumir. Resolver esses falsos
  positivos exigiria supersede com justificativa formal, fora do escopo desta correção.

## 9. Reprodução, preservação e declaração

`verifica-reproducao-v4.sh` confere tudo e grava a saída em `RELATORIO-REPRODUCAO-v4.md`:

- os `SHA256SUMS` de r9, R9A, v1, v2 e v3;
- que o `git diff` contra `b64d42d` só toca esta pasta;
- a regeneração byte a byte do oráculo, das verificações, das contagens e do SQL;
- a reexecução do SQL em ON e OFF;
- SQL = Python;
- a mutação;
- a cobertura de 935 = 747 + 188 e a consistência com a matriz da v3.

**Preservados sem alteração:**

- `auditoria/h3b-coleta/` (r8/r9 e os quatro blocos SQL);
- `auditoria/h3b-coleta-r9a/`;
- `auditoria/h3b-r10-desenho/`, `-v2/` e `-v3/`;
- a `main` e a produção.

**Declaração:** a R10 não foi implementada, a E1 não foi iniciada e o motor não foi alterado. Nenhum SQL foi executado
no Lovable, no Supabase ou em produção. Nenhuma migration foi criada, os quatro blocos não foram alterados e não houve
merge, deploy ou publicação em produção. As únicas execuções de SQL foram de `avalia-oraculo-v4.sql` (um SELECT sobre
listas VALUES) em PostgreSQL 16 local e descartável, com `default_transaction_read_only=on`.

### Anexo · Arquivos desta versão

| Arquivo | Conteúdo |
|---|---|
| `DESENHO-R10-v4.md` | Este documento |
| `mkoraculo-v4.py` → `oraculo-r10-v4.tsv` | Oráculo consolidado dos 935 casos |
| `oraculo_c2.py`, `avaliador-c2-v4.sql` | Avaliador C2 condicional (referência e SQL) |
| `verifica-oraculo-v4.py` | D1–D8, saídas sintéticas, reavaliação r9 e SQL de conferência |
| `verificacao-dados-v4.tsv`, `saidas-sinteticas-v4.tsv`, `verificacao-sintetica-v4.tsv`, `reavaliacao-r9-v4.tsv`, `resumo-verificacao-v4.json` | Resultados |
| `avalia-oraculo-v4.sql`, `avalia-oraculo-v4-{on,off}.{csv,err}`, `confere-sql-v4.py` | Conferência em SQL |
| `mutantes-avaliador-v4.py` | Mutação do avaliador |
| `contagens-v4.py` → `contagens-v4.md` | Contagens dos critérios |
| `confere-cobertura-v4.py` | Cobertura e consistência com a v3 e a r9 |
| `verifica-reproducao-v4.sh`, `RELATORIO-REPRODUCAO-v4.md`, `SHA256SUMS` | Reprodução e hashes |

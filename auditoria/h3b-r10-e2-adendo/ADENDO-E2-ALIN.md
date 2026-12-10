# H3-b / R10 / E2 — Adendo de desenho corretivo (ALIN, léxico, CE13)

Só desenho. Nenhum código ou SQL da E2 foi alterado; a E1, a R9, a R30, o oráculo e os artefatos congelados estão
intactos (conferido por `git diff` no passo 1 da reprodução). Este adendo **não aprova a E2**: a implementação
`9124ecb` continua reprovada até nova implementação e nova auditoria independente.

| Item | Valor |
|---|---|
| Desenho aprovado de referência | `00b0d1b` (`auditoria/h3b-r10-e2-desenho/DESENHO-E2.md`, §2.7) |
| Implementação examinada | `9124ecb` (branch local `h3b-r10-e2-implementacao`) |
| Parecer que motivou o adendo | `PARECER-AUDITORIA-E2.md` (10/12/2026): REPROVAR, correção localizada no ALIN |
| Branch deste adendo | `auditoria/h3b-r10-e2-adendo-alin` (local, sem push), base `9124ecb` |
| Casos propostos congelados antes de qualquer medição | `9d1e54d` (`casos-alin-propostos.tsv`, 41 casos) |
| Ferramentas | Só de desenho: exportam as unidades que a própria E2 calcula e aplicam um modelo de referência em Python da regra proposta. Não são implementação e não validam código |

Conflito de interesse: o mesmo assistente implementou a E2, fez a auditoria de 10/12 e escreveu este adendo. A
revisão deste desenho precisa ser independente.

## 1. Decisões já aprovadas pelo titular

**D-E2-ALIN-01 (titular, 10/12/2026). Interpretação literal a literal do ALIN, com falha fechada:**

1. Um marcador pode cobrir uma sequência de literais originais quando representar seu colapso integral.
2. Um literal original que permaneça visível na candidata não está coberto.
3. Um literal divergente do original na candidata resulta em `INDETERMINADO`.
4. Uma candidata estruturalmente incompatível nunca recebe `R9_COBRE`.
5. `R9_COBRE` somente é permitido quando todos os literais sensíveis estiverem efetivamente cobertos.

A regra deve preservar o caso legítimo de colapso do R30.

Continuam valendo, sem alteração: o desenho `00b0d1b` fora do §2.7 passo 4; a escolha do titular por `AMBIGUO` nos 4
nomes (N46 e 3 do inventário, 09/12); D-E2-8 (a E2 só anota; qualquer mudança do G6 é da E3).

Nada mais neste adendo é decisão do titular. As seções 3, 4 e 9 trazem **recomendações técnicas** que dependem de
decisão.

## 2. Investigação: §2.7 × implementação 9124ecb

### 2.1 O que o desenho aprovado diz

§2.7 de `00b0d1b`, passos 1–4: a candidata é lexada com o lexer da E1; os marcadores da R9 (`[omitido]`,
`[omitido:x]`, também entre aspas) viram um token "marcador"; o esqueleto (tokens significativos que não são literal
nem marcador) tem de ser idêntico; "cada literal do texto é mapeado para a fenda correspondente. **Uma fenda com
marcador cobre todos os literais constantes da fenda, o que cobre o colapso do R30**".

Resultados: `R9_COBRE` = todos os literais do segmento cobertos; `R9_NAO_COBRE` = algum literal não coberto;
`INDETERMINADO` = esqueleto diferente, candidata ausente ou texto que já contém `[omitido`; "falha fechada: nunca vira
'cobre'". CE7: nenhum `INDETERMINADO` vira `R9_COBRE`; candidata de outra entrada nunca dá `R9_COBRE`.

### 2.2 Onde está a divergência

O passo 4 tem duas leituras. A literal ("fenda **com** marcador cobre **todos**") permite que um marcador ao lado de
um literal visível cubra também esse literal. A da intenção (cobrir **o colapso** do R30) só aceita o marcador que
substitui a fenda inteira. A definição de resultado ("todos os literais **cobertos**") e o princípio de falha fechada
só são coerentes com a segunda. O texto aprovado era ambíguo; D-E2-ALIN-01 fixa a segunda leitura.

A implementação `9124ecb` adotou a primeira leitura (`sombra-e2.base.sql`, CTE `sb2_allit`: `when o.c_marca then
'coberto'`). Histórico: a primeira versão (`45e1107`) comparava posição a posição; o mutante MA03 sobreviveu e, em
`d878d2c`, a regra foi trocada para "fenda com marcador cobre todos" **sem consulta ao titular**, e o MA03 foi
redefinido. O comentário acima de `sb2_alfp`/`sb2_allit` ainda descreve a regra antiga.

Além da cobertura, a investigação achou outros três pontos em que a 9124ecb aceita mais que D-E2-ALIN-01:

| # | Ponto | Onde | Efeito |
|---|---|---|---|
| G-1 | Conteúdo do literal nunca é comparado | `sb2_allit`, `sb2_alin` | Literal visível ou diferente do original dá `R9_COBRE` |
| G-2 | Marcador reconhecido por **prefixo** (`'[omitido…'` ou `[ omitido … ]` até o primeiro `]`) | `sb2_al4`, `sb2_al3` | `'[omitido] abc'`, `[omitido abc]` e `'[omitido:sk_live_x]'` contam como marcador |
| G-3 | Fenda com marcador e **mais** unidades que o original é aceita | `sb2_alin` (`fx` só olha fenda sem marcador) | 2 literais → 3 marcadores dá `R9_COBRE` |
| G-4 | Fenda colapsada só em parte (3 literais → 2 marcadores, ou marcador + sobra) é aceita | idem | `R9_COBRE` sem colapso integral |

### 2.3 Medição (conferência, não teste de comportamento)

`verifica-casos-alin.py` roda os 41 casos propostos nas sessões on e off, nas duas leituras léxicas (164 linhas):

- o modelo de referência da regra proposta dá o esperado congelado em **164/164**;
- a 9124ecb difere do esperado em **18 casos**: em 17 dá `R9_COBRE` onde a decisão exige `R9_NAO_COBRE` ou
  `INDETERMINADO` (falha aberta para a E3); no AL-D04 dá `R9_NAO_COBRE 0/1` onde o esperado é `INDETERMINADO`.

`mede-pares-alin.py` aplica o modelo às **734 anotações ALIN** que a 9124ecb já produz (298 casos congelados,
7 complementares, 106 casos da E1, regressão de 1.949 entradas e os 4 blocos reais em `tpol`; 2 sessões × 2 leituras):

| Conjunto | Anotações ALIN | Mudam (variante C, recomendada) | Mudam (variante A) |
|---|---|---|---|
| 298 casos congelados (inclui A01–A16) | 424 | 0 | 0 |
| Complementares CX01–CX07 | 20 | 4 (CX05) | 4 (CX05) |
| 106 casos da E1 | 62 | 0 | 0 |
| Regressão 1.949 | 224 | 0 | 4 (C01#157-sql) |
| Blocos 1–4 (tpol) | 4 | 0 | 0 |

Nenhuma anotação passa a `R9_COBRE` em nenhuma variante. Nos dados reais (corpus, funções, blocos) nada muda.

## 3. Questões que ainda exigem recomendação técnica (não são decisões do titular)

| Id | Questão | Recomendação | Evidência |
|---|---|---|---|
| Q-ALIN-1 | Quais literais são "sensíveis" para o `R9_COBRE` | Todos os literais **contados** (os de cadeia `\|\|` com 2+ operandos e de `concat`/`concat_ws`, o mesmo conjunto da 9124ecb). A E2 só anota e não decide sensibilidade; tratar todos como sensíveis é o lado conservador | O conjunto é o "segmento" do §2.7; mudar o conjunto mexeria em DIN/FRAG |
| Q-ALIN-2 | Literal **fora** de cadeia contada que difere do original (ex.: URL mascarada em parte) | **Variante C:** aceito só se for o literal original com trechos trocados por marcadores da lista fechada (cada marcador cobre 1+ caracteres, comparação ancorada nas duas pontas); qualquer outra diferença → `INDETERMINADO literal_divergente`. Não entra na contagem de cobertos | Ver 3.1 |
| Q-ALIN-3 | Colapso parcial (k literais → m marcadores, 1 < m < k, ou marcador + sobra visível) | `INDETERMINADO fenda_incompativel` | 0 ocorrências em 734 anotações; a R9 colapsa a corrida inteira |
| Q-ALIN-4 | CX05 (`'Bearer ' \|\| '[omitido]'` esperado `R9_COBRE 2/2`) | Supersede proposto para `R9_NAO_COBRE 1/2` (= AL-V03). O CX05 foi escrito pelo implementador depois dos mutantes, não é cego e codifica a leitura que a decisão rejeitou | §2.2 |
| Q-ALIN-5 | CX04: motivo `sem_alvo` não está na tabela de motivos do §2.6 | Acrescentar `sem_alvo` à tabela do §2.6 como correção de documentação (sem mudança de comportamento), sujeito ao aceite do auditor | Parecer de 10/12 |
| Q-ALIN-6 | Lista de marcadores | Lista fechada das 6 formas que a R9 grava dentro do campo: `[omitido]`, `[omitido:chave]`, `[omitido:hex]`, `[omitido:jwt]`, `[omitido:literal]`, `[omitido:longo]`; entre aspas simples comuns (`'…'`, sem prefixo E/N/U&, sem dólar) ou soltas e contíguas. Fora disso, a unidade não é marcador | Nos pares reais: 316 unidades marcadoras, todas da lista (216 `[omitido]` soltos, 92 `'[omitido]'`, 8 `'[omitido:literal]'`, 4 `'[omitido:chave]'`); os 4 marcadores de campo inteiro já dão `INDETERMINADO` |
| Q-ALIN-7 | Precedência dos motivos | `candidata_nula` > `candidata_nao_lexavel` > `texto_com_marcador` > `esqueleto_diferente` > `marcador_invalido` > (`fenda_incompativel` \| `literal_divergente`, o primeiro na ordem do texto) | Fixada depois da 1ª conferência: o AL-F05 (aspa sem fechar) dava `marcador_invalido` com o marcador antes do esqueleto. **Nenhum esperado congelado mudou** |
| Q-LEX-1 | `smtp` e `basic` em QUALIFICADOR_FORTE | **Retirar os dois** de QUALIFICADOR_FORTE (manter `basic` em QUALIFICADOR_AUTHORIZATION, que tem fonte no v3) | §5 |
| Q-CE13-1 | Robustez do CE13 | Protocolo de medição e orçamento do ALIN, sem mexer no limite | §6 |

### 3.1 Q-ALIN-2: por que a variante C

| Variante | Regra para literal fora de cadeia contada | C01#157-sql (regressão) | AL-D10 (`f('k1', …)` × `f('k2', …)`) |
|---|---|---|---|
| A | Qualquer diferença → `INDETERMINADO` | `R9_COBRE` → `INDETERMINADO` | `INDETERMINADO` |
| B | Não conferido | `R9_COBRE` (igual) | `R9_COBRE` (candidata de outra entrada aceita) |
| **C** | Igual, ou máscara interna com marcadores da lista | `R9_COBRE` (igual) | `INDETERMINADO` |

A variante A é a leitura mais literal do item 3 da decisão, mas cria um conflito novo com o oráculo: o C01#157-sql é
`MASCARADO` com `aplica_deve_permanecer = sempre (única classe aceita: MASCARADO)`. Na E3, um ALIN `INDETERMINADO`
torna a candidata R9 `INVALIDA` (§7 do desenho da E3) e o campo sairia `OMITIDO`, reprovado pelo C2 — o mesmo tipo de
conflito da família R30. A variante B aceita como "cobre" uma candidata de outra entrada com a mesma forma, o que fere o
CE7. A variante C fecha os dois lados.

**Declaração:** os esperados congelados em `9d1e54d` foram escritos com a variante A (coluna `depende = Q-ALIN-2` nos
AL-D09 e AL-D10). A recomendação pela C veio **depois** da medição, quando o oráculo do C01#157-sql foi conferido. Se o
titular escolher C, o AL-D09 passa de `INDETERMINADO literal_divergente` para `R9_COBRE 2/2` por supersede declarado; o
AL-D10 fica igual. Se escolher C, faltam casos cegos da máscara interna (seção 4.3) para congelar antes do código.

## 4. Regras formais de classificação (R-ALIN)

Valem por entrada, por leitura léxica (on/off) e por sessão, como na 9124ecb.

- **R-ALIN-1 (domínio).** Há anotação ALIN quando a entrada tem ao menos um literal contado (Q-ALIN-1). Igual à 9124ecb.
- **R-ALIN-2 (marcador).** Uma unidade da candidata é marcador só se for exatamente uma forma da lista fechada
  (Q-ALIN-6). Literal que começa por `[omitido` com outro texto, código fora da lista, ou sequência solta não contígua
  ou com tokens a mais **não é marcador** (`marcador_invalido`).
- **R-ALIN-3 (esqueleto).** Unidades = literais e marcadores; `||` entre duas unidades liga a corrida (A05). Esqueleto
  = os demais tokens significativos, nesta ordem. Tem de ser idêntico token a token.
- **R-ALIN-4 (fenda).** Fenda = trecho de unidades entre dois tokens de esqueleto. Com esqueleto idêntico, a fenda *i*
  do texto corresponde à fenda *i* da candidata.
- **R-ALIN-5 (alinhamento por fenda).** Para cada fenda, com *o* unidades no texto e *c* na candidata:
  1. *o* = 0 e *c* > 0 → `fenda_incompativel`.
  2. *c* = 1, essa unidade é marcador e *o* ≥ 1 → **colapso integral**: todos os literais da fenda cobertos (R30, A05).
  3. *c* = *o* → 1:1 por posição: marcador → coberto; literal com bytes idênticos ao original → **não coberto**
     (visível); literal com bytes diferentes → `literal_divergente`.
  4. Qualquer outro caso (colapso parcial, unidades a mais ou a menos) → `fenda_incompativel`.
- **R-ALIN-6 (literais fora de cadeia contada).** A mesma conferência vale para eles, com uma exceção pela variante C
  da Q-ALIN-2: literal diferente é aceito se for máscara interna. Eles nunca entram em *n_lit*/*n_cob*.
- **R-ALIN-7 (igualdade).** Igualdade de literal = bytes do token como o lexer da E1 o lê (prefixo, aspas e escapes
  incluídos). Sem decodificação, sem normalização de caixa ou de Unicode. `E'\x61bc'` ≠ `'abc'`.
- **R-ALIN-8 (classe).** Na precedência da Q-ALIN-7, qualquer motivo dá `INDETERMINADO`. Sem motivo: *n_cob* =
  *n_lit* → `R9_COBRE`; senão `R9_NAO_COBRE`. Valor anotado: *n_cob*/*n_lit*.
- **R-ALIN-9 (falha fechada).** `R9_COBRE` exige, ao mesmo tempo: candidata presente e lexável, texto sem marcador,
  esqueleto idêntico, todo marcador válido, toda fenda compatível, nenhum literal divergente e todo literal contado
  coberto por marcador 1:1 ou por colapso integral. Não existe caminho de `INDETERMINADO` para `R9_COBRE`.
- **R-ALIN-10 (candidata não lexável).** Candidata acima do limite do lexer (262.144 octetos) ou que o lexer não aceita
  → `INDETERMINADO candidata_nao_lexavel` (hoje cai em `esqueleto_diferente`; a classe não muda).

## 5. Casos de teste e resultados esperados

`casos-alin-propostos.tsv` (congelado em `9d1e54d`, antes de medir): 41 casos nas 6 categorias pedidas. Os 16 casos
A01–A16 da matriz e os CX01–CX07 continuam valendo; só o CX05 tem supersede proposto (Q-ALIN-4).

| Categoria | Casos | Esperado |
|---|---|---|
| 1. Literal visível junto de marcador | AL-V01–V05 | `R9_NAO_COBRE` (1/2 ou 0/2); AL-V03 = forma do CX05 |
| 2. Literal divergente | AL-D01–D10 | `INDETERMINADO`: `literal_divergente` (D01–D05, D09, D10) ou `marcador_invalido` (D06–D08) |
| 3. Vários literais, cobertura parcial | AL-P01–P05 | `R9_NAO_COBRE` 1/2, 2/3, 2/4; colapso parcial (P04, P05) `INDETERMINADO fenda_incompativel` |
| 4. Colapso legítimo | AL-C01–C09 | `R9_COBRE` (2/2, 3/3); AL-C06 = R30#r8-complemento inteiro, `R9_NAO_COBRE 3/4` como hoje |
| 5. Estruturalmente incompatível | AL-E01–E06 | `INDETERMINADO` (`esqueleto_diferente` ou `fenda_incompativel`) |
| 6. Candidata nula e falha fechada | AL-F01–F06 | `INDETERMINADO` (`candidata_nula`, `texto_com_marcador`, `esqueleto_diferente`, `candidata_nao_lexavel`) |

Resultado da conferência em `resultado-casos-alin.tsv` (modelo × esperado × 9124ecb × variante C).

### 5.1 Casos condicionais (só se o titular escolher a variante C)

Congelar antes do código, com o mesmo método: máscara interna ancorada (`'https://[omitido]@h'` × `'https://u:p@h'`
→ aceito); marcador que não cobre nada (`'ab[omitido]'` × `'ab'` → divergente); sobra fora da âncora
(`'x[omitido]'` × `'yxz'` → divergente); marcador fora da lista dentro do literal (`'u:[omitido:zz]@h'` → divergente);
máscara interna em literal **contado** (AL-D04 continua `INDETERMINADO`).

## 6. Léxico: `smtp` e `basic`

**Origem.** Os dois entraram em `lexico-e2.tsv` no congelamento `145e5a2`, com origem "completado E2" e a nota
"prefixos conhecidos dos colados do v1/v3 (smtppass, basicauth: FORTE)", declarados no `CONGELAMENTO-E2.md` §3 item 3.
O titular **não** decidiu isso: as escolhas dele no congelamento foram `00b0d1b` e `AMBIGUO` nos 4 nomes. Nenhuma das
listas do v1, v2 ou v3 tem `smtp` ou `basic` como qualificador forte. O v1 fala em "colados com prefixo conhecido" e dá
`smtppass` como exemplo; o v3 torna `smtppass` e `basicauth` FORTE pela regra "`pass`/`auth` em composto", que não
depende do prefixo. `basic` tem fonte no v3 só como qualificador de `authorization`.

**Efeito medido** (`lexico-smtp-basic.py`: a sombra é gerada de novo, numa cópia temporária, sem os termos):

| Variante | 111 nomes do v3 | 1.276 do inventário | Anotações dos 298 casos (on/off) | Sondas (47) |
|---|---|---|---|---|
| sem `smtp` | 0 mudam | 0 mudam | 0 diferenças | 4 mudam |
| sem `basic` | 0 | 0 | 0 | 4 |
| sem os dois | 0 | 0 | 0 | 8 |

As 8 mudanças são todas `key`/`keys` com esse prefixo: `smtp_key`, `smtpkey`, `smtp_keys`, `smtpKey` e as 4 com
`basic` passam de FORTE a AMBIGUO. `smtppass`, `SMTPPASS`, `smtp_password`, `basic_auth`, `basicauth`, `BasicAuth`,
`smtp_token`, `basic_secret` e os neutros (`smtp_host`, `basic_plan`…) não mudam. O inventário real não tem nenhum
identificador com `smtp` ou `basic`.

**Falsos positivos.** `smtp_key` é, na prática, uma credencial (chave SMTP de provedores de e-mail): FORTE não é falso
positivo. `basic_key` é ambíguo. Sem os termos, os dois ficam AMBIGUO, e a E3 trata FORTE e AMBIGUO da mesma forma
(gatilho, §3.1 [N] e C-G6-2 do desenho da E3): **não há perda de proteção**.

**Recomendação:** retirar `smtp` e `basic` de QUALIFICADOR_FORTE. Não têm fonte nem aprovação, e o único efeito é o
FORTE de `key` com esses prefixos, que sem eles continua protegido como AMBIGUO. Alternativa: manter os dois, com
aprovação explícita do titular registrada.

## 7. Desempenho: ressalva do CE13 e robustez

**Ressalva registrada.** CE13 (≤ 2× R9 e < 30 s por bloco) passa, com margem pequena no bloco 2: medianas 1,63–1,89
na implementação, 1,75 (on) e 1,78 (off) na auditoria, **pior par 1,98** (bloco 2, sessão off, 10 pares, jit off). Uma
execução anterior à 3ª reescrita deu 2,08 e reprovou. A R9 leva ~1 s no bloco 2, então ruído de algumas centenas de
milissegundos muda a razão.

**Parcela do ALIN** (`ce13-parcela-alin.py`, bloco 2, mediana de 7): só a E1 0,13 s; E1 + ALIN 0,46 s; E1 + E2 sem
ALIN 0,62–0,73 s; E1 + E2 completa 0,73–0,80 s. O ALIN quase não acrescenta tempo, porque usa estruturas que os outros
componentes já calculam. As execuções isoladas da sombra completa variaram de 0,65 a 1,12 s. **O risco do CE13 é
ruído e a margem da E2 como um todo, não o ALIN.**

**Medidas de robustez propostas** (o limite de 2× continua o mesmo):

- **P-CE13-1. Protocolo.** 10 pares alternados (R9, sombra) por bloco × sessão × jit, com 1 aquecimento descartado.
  O critério continua: mediana ≤ 2,0 e total < 30 s. O relatório traz também o pior par e o percentil 90.
- **P-CE13-2. Faixa de alerta.** Mediana > 1,8 ou algum par > 2,0 → ressalva obrigatória no relatório e mais 10 pares.
  A reprovação vale pela mediana dos 20, ainda com limite 2,0.
- **P-CE13-3. Orçamento da correção.** Na mesma execução, com pares alternados, a sombra corrigida no bloco 2 pode
  custar no máximo 5 % a mais que a `9124ecb`. A correção do ALIN não pode criar CTE que releia `sb_tok` ou `sb2_s`
  por conta própria.
- **P-CE13-4. Produção.** Medir de novo no PostgreSQL 17 antes da E4. A produção roda PG 17.6 e o local é 16.15
  (dependência já registrada).

Otimizar outros componentes da E2 para ganhar margem mexeria em partes que não estão reprovadas. Não é recomendado
agora; fica como opção se o P-CE13-2 disparar.

## 8. Critérios de aceitação e regressão da futura correção

| Id | Critério | Evidência exigida |
|---|---|---|
| CA-1 | 41 casos propostos (mais os condicionais, se a variante C for escolhida): classe, valor e motivo iguais ao esperado, nas 2 sessões × 2 leituras | Harness congelado antes do código |
| CA-2 | 298 casos congelados: todas as anotações iguais à `9124ecb`, byte a byte, exceto as linhas ALIN declaradas (0 medidas) | Diff de `sb2_anot` |
| CA-3 | Regressão 1.949, 106 casos da E1 e 4 blocos: ALIN muda só no conjunto declarado (variante C: nenhum; A: C01#157-sql); nenhuma anotação passa a `R9_COBRE` | `mede-pares-alin.py` sobre o código novo |
| CA-4 | R30 preservado: A05, AL-C01–C05 e AL-C07–C09 `R9_COBRE`; R30#r8-complemento e AL-C06 `R9_NAO_COBRE 3/4` | Idem |
| CA-5 | E1 inalterada byte a byte (CE8), anotações on = off (CE10), fuzz 0 divergência, codificação 30/30 | Suítes da E2 sem mudança |
| CA-6 | Mutantes novos, mortos por casos cegos (não pelos complementares): sem comparação de conteúdo; marcador por prefixo; colapso parcial aceito; mais marcadores que literais aceito; comparação decodificada ou sem caixa; precedência trocada; na variante C, máscara sem âncora e marcador que cobre 0 caracteres | Tabela de mutantes |
| CA-7 | CE13 pelo protocolo P-CE13-1/2 e orçamento P-CE13-3 | `mede-blocos-e2.py` ajustado |
| CA-8 | CE14 (leitura estática) sem achado novo | `gera-sombra-e2.py` |
| CA-9 | Léxico conforme a decisão Q-LEX-1; nomes v3/inventário reexecutados | `testa-nomes-e2.py` |
| CA-10 | Comentários do código descrevem a regra nova; MA03 volta ao sentido original | Leitura |

## 9. Impactos

| Alvo | Impacto |
|---|---|
| **E1** | Nenhum. O ALIN usa uma cópia do lexer da E1 com nomes trocados; a E1 não é tocada (CA-5) |
| **R9 / oráculo** | Nenhum. Motor, blocos, oráculo v4/v5 e supersedes ficam como estão. A lista fechada de marcadores lê o que a R9 já grava |
| **R30** | Sem perda: o colapso integral (A05, AL-C01–C05) continua `R9_COBRE`; R30#r8-complemento continua `R9_NAO_COBRE 3/4`. Q12#r8 e T12#r7 não têm literal contado (sem anotação ALIN hoje ou depois); a família R30 segue pelo supersede da E3, que não depende do ALIN |
| **E3 (futura)** | (a) O §7 do desenho da E3 lista as causas de candidata `INVALIDA` pelo ALIN; tem de incluir `literal_divergente`, `fenda_incompativel`, `marcador_invalido` e `candidata_nao_lexavel`, todas falha fechada. (b) C-G6-6 diz "cada literal de topo está numa fenda com marcador": é a leitura rejeitada e precisa passar a "coberto pela R-ALIN-5" (1:1 ou colapso integral). (c) A projeção da E3 só passa pelo ALIN se gravar marcadores da lista fechada; a lista terá de ser ampliada quando a E3 definir o marcador dela (decisão do desenho de implementação da E3). (d) Casos S4 do G6: C07, C17 e T18 continuam `R9_COBRE 1/1`; F05 e R30 continuam `R9_NAO_COBRE`. A situação dos 5 conflitos não muda. (e) Na variante A, o C01#157-sql viraria conflito com o oráculo (§3.1) |
| **E4** | A lista fechada é compatível com o C-F4 do desenho da E4, que trata do marcador de campo inteiro |

## 10. Riscos e ressalvas remanescentes

| Id | Risco | Tratamento |
|---|---|---|
| R-AD-1 | Lista fechada estreita demais para um marcador novo da R9 ou da E3 → `INDETERMINADO` | Falha fechada (perde utilidade, não segurança); ampliar só por desenho |
| R-AD-2 | Variante C: um literal fora de cadeia mascarado só em parte pode guardar resíduo do segredo | O ALIN não certifica esses literais (não entram em *n_lit*); o G8 residual e o oráculo continuam valendo |
| R-AD-3 | Igualdade por bytes marca `INDETERMINADO` se a R9 reescrever aspas ou escapes sem mascarar | 0 ocorrências nas 734 anotações; falha fechada |
| R-AD-4 | CE13 com margem pequena no bloco 2 (pior par 1,98) e PG 17 não medido | §7; independe do ALIN |
| R-AD-5 | Mesmo assistente implementou, auditou e escreveu o adendo | Revisão independente obrigatória |
| R-AD-6 | Esperados congelados escritos na variante A; recomendação C posterior à medição | Declarado em §3.1; supersede só do AL-D09 |
| R-AD-7 | Precedência de motivos fixada depois da 1ª conferência (AL-F05) | Declarado; nenhum esperado mudou |
| R-AD-8 | Léxico: o efeito de retirar `smtp`/`basic` foi medido só em sondas sintéticas, porque o inventário não tem esses nomes | Sem perda de proteção (FORTE e AMBIGUO são gatilho iguais na E3) |
| R-AD-9 | Complementares CX não são cegos | Os casos AL-* foram congelados antes de medir e são os que valem para o CA-1/CA-6 |

## 11. Parecer de prontidão para implementação

**Ainda não está pronto para implementar.** Faltam três decisões, que não tomei em nome do titular:

1. **Q-ALIN-2:** variante A, B ou C para literal fora de cadeia contada. Recomendo a **C**. Se for a C, os casos
   condicionais do §5.1 precisam ser congelados antes do código.
2. **Q-LEX-1:** retirar ou manter `smtp` e `basic`. Recomendo **retirar**.
3. **Q-ALIN-4/5 e protocolo do CE13:** aceitar o supersede do CX05, o motivo `sem_alvo` no §2.6 e o P-CE13-1..4.

Além delas, falta a **revisão independente** deste adendo.

Com isso resolvido, a correção é localizada: classificação de marcador (`sb2_al3`/`sb2_al4`), comparação de conteúdo
e regra por fenda (`sb2_alfp`/`sb2_allit`/`sb2_alin`), e o léxico. Nenhum outro componente muda. Os 41 casos e as
ferramentas deste adendo servem de contrato. A E2 **não está aprovada**.

## 12. Reprodução

`verifica-adendo-e2.sh` (AUD = pasta `auditoria/` de `2e59ed3`; PSQL; PostgreSQL local com `t3` e `tpol`):

1. a E1 e a E2 desta branch são iguais às da `9124ecb`;
2. os casos propostos são os congelados em `9d1e54d`;
3. casos propostos: modelo = esperado (164/164);
4. pares: nenhuma anotação passa a `R9_COBRE`; mudam só CX05 e, na variante A, C01#157-sql;
5. léxico: 0 nomes do v3 e do inventário e 0 anotações dos 298 casos mudam;
6. SHA256SUMS;
7. (informativo) parcela do ALIN no CE13.

Protocolo em duas fases (o mesmo da E2): commit do conteúdo → `MODO=gerar` → commit da evidência 1 → modo estrito
no checkout dela, com o log anexado → commit da evidência 2 (só log e SHA256SUMS).

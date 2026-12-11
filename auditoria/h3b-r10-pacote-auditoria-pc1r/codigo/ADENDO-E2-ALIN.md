# H3-b / R10 / E2 — Adendo de desenho corretivo, versão consolidada (ALIN, léxico, CE13)

Este adendo é só desenho:

- Nenhum código ou SQL da E2 foi alterado.
- A E1, a R9, a R30, o oráculo, o C2 e os artefatos congelados estão intactos (o passo 1 da reprodução confere com
  `git diff`).
- Este adendo **não aprova a E2**. A `9124ecb` continua reprovada até haver uma nova implementação e uma nova auditoria
  independente.

| Item | Valor |
|---|---|
| Desenho aprovado de referência | `00b0d1b` (§2.7) |
| Implementação examinada | `9124ecb` |
| Versão anterior deste adendo | `0f099e1` (propostas) |
| Branch | `auditoria/h3b-r10-e2-adendo-alin`, só local, base `9124ecb` |
| Casos congelados antes de qualquer medição | 41 em `9d1e54d` (`casos-alin-propostos.tsv`); 14 em `af6f3f8` (`casos-alin-consolidados.tsv`); 27 nomes em `af6f3f8` (`casos-lexico-consolidados.tsv`) |
| Supersede | `supersede-adendo-e2.tsv` (CX05), também em `af6f3f8` |
| Ferramentas | Só de desenho. Pegam as unidades que a própria E2 já calcula e aplicam um modelo de referência, em Python, da regra consolidada. Não são implementação e não validam código |

**Conflito de interesse:** quem implementou a E2, fez a auditoria de 10/12 e escreveu este adendo é o mesmo assistente.
A revisão precisa ser independente.

**Registro de ordem.** Às 12:36 UTC, o titular escolheu no cartão a variante C da Q-ALIN-2. Às 12:38 UTC, a diretiva
escrita "Consolidação final" adotou a **variante A**, e esta é a que vale. Os casos da variante C (`ba244be`) saíram
da pasta em `af6f3f8` e continuam só no histórico.

## 1. Decisões do titular

### 1.1 D-E2-ALIN-01 (10/12/2026), integralmente válida

O ALIN confere literal a literal, com falha fechada:

1. Um marcador pode cobrir uma sequência de literais originais quando representa o colapso integral dela.
2. Um literal original que continue visível na candidata não está coberto.
3. Um literal na candidata diferente do original resulta em `INDETERMINADO`.
4. Uma candidata estruturalmente incompatível nunca recebe `R9_COBRE`.
5. `R9_COBRE` só é permitido quando todos os literais sensíveis estiverem efetivamente cobertos.

A regra preserva o colapso legítimo do R30. **Nenhuma exceção pode permitir que um literal divergente seja
certificado como coberto.**

### 1.2 Consolidação (10/12/2026, 12:38 UTC)

| Id | Decisão |
|---|---|
| Q-ALIN-1 | Todos os literais **contados** são tratados como sensíveis |
| Q-ALIN-2 | **Variante A:** qualquer literal diferente do original, contado ou não, resulta em `INDETERMINADO` |
| Q-ALIN-3 | Colapso parcial resulta em `INDETERMINADO` |
| Q-ALIN-4 | Supersede do CX05 para `R9_NAO_COBRE 1/2` |
| Q-ALIN-5 | Documentar `sem_alvo` no §2.6 |
| Q-ALIN-6 | Lista fechada de marcadores aprovada |
| Q-ALIN-7 | Precedência aprovada, desde que formalizada e testada (R-ALIN-8 e casos AL-Q01 a Q08) |
| Q-LEX-1 | Retirar `smtp` e `basic` de QUALIFICADOR_FORTE, preservando as demais classificações e os 4 nomes AMBIGUO decididos em 09/12 |
| P-CE13-1 a 4 | Aprovados, com estes parâmetros: mediana ≤ 2×; total < 30 s por bloco; alerta se a mediana passar de 1,8 ou algum par passar de 2; mais 10 pares quando o alerta disparar; no máximo 5% a mais que a `9124ecb` no bloco 2; medição em PG 17 antes da E4 |

### 1.3 Decisões anteriores que continuam valendo

- O desenho `00b0d1b` fora do §2.7, passo 4.
- `AMBIGUO` nos 4 nomes (09/12/2026).
- D-E2-8: a E2 só anota; mudar o G6 cabe à E3.

## 2. Investigação: §2.7 × implementação 9124ecb

### 2.1 O que o desenho aprovado diz

O §2.7, passo 4, de `00b0d1b`: "cada literal do texto é mapeado para a fenda correspondente. Uma fenda com marcador
cobre todos os literais constantes da fenda, o que cobre o colapso do R30".

Os resultados definidos são:
- `R9_COBRE`: todos os literais do segmento cobertos;
- `R9_NAO_COBRE`: algum literal não coberto;
- `INDETERMINADO`: esqueleto diferente, candidata ausente ou texto que já contém `[omitido`.

"Falha fechada: nunca vira 'cobre'". O CE7 exige que nenhum `INDETERMINADO` vire `R9_COBRE` e que uma candidata de
outra entrada nunca dê `R9_COBRE`.

### 2.2 Onde está a divergência

O passo 4 permite duas leituras:
- **Literal:** "fenda com marcador cobre todos". Um marcador ao lado de um literal visível também cobriria esse literal.
- **Pela intenção:** cobrir o colapso do R30. Só o marcador que substitui a fenda inteira cobre.

A segunda é a única coerente com a definição de resultado e com a falha fechada. A D-E2-ALIN-01 fixa essa leitura.

A `9124ecb` adotou a primeira (`sb2_allit`: `when o.c_marca then 'coberto'`). Como isso aconteceu:
- A versão `45e1107` comparava posição a posição.
- Em `d878d2c`, depois que o mutante MA03 sobreviveu, a regra foi trocada **sem consulta ao titular**, e o MA03 foi
  redefinido.
- O comentário no código ainda descreve a regra antiga.

Há mais quatro pontos em que a `9124ecb` aceita mais do que a decisão permite:

| # | Ponto | Onde | Efeito |
|---|---|---|---|
| G-1 | O conteúdo do literal nunca é comparado | `sb2_allit`, `sb2_alin` | Literal visível ou diferente do original dá `R9_COBRE` |
| G-2 | O marcador é reconhecido só pelo prefixo | `sb2_al3`, `sb2_al4` | `'[omitido] abc'`, `[omitido abc]` e `'[omitido:sk_live_x]'` contam como marcador |
| G-3 | Fenda com mais marcadores que literais é aceita | `sb2_alin` | 2 literais trocados por 3 marcadores dão `R9_COBRE` |
| G-4 | Colapso parcial é aceito | idem | 3 literais trocados por 2 marcadores dão `R9_COBRE` |

### 2.3 Medição (conferência de consistência, não teste de comportamento)

**Os 55 casos congelados** (41 + 14), nas 2 sessões × 2 leituras (220 linhas):
- o modelo da regra consolidada dá o esperado em **220 de 220**;
- a `9124ecb` erra **25 casos**: AL-V01 a V04, AL-D01 a D10, AL-P02, AL-P04, AL-P05, AL-E05, AL-A01 a A05, AL-Q06 e
  AL-X01.

**As 734 anotações ALIN que a `9124ecb` já produz:**

| Conjunto | Anotações | Mudam com a regra consolidada |
|---|---|---|
| 298 casos congelados (inclui A01–A16) | 424 | 0 |
| Complementares CX01–CX07 | 20 | 4 (CX05, supersede aprovado) |
| 106 casos da E1 | 62 | 0 |
| Regressão de 1.949 entradas | 224 | 4 (**C01#157-sql**, ver §3) |
| Blocos 1–4 (tpol) | 4 | 0 |

Nenhuma anotação passa a `R9_COBRE`. Nos dados reais (corpus, funções e blocos), nada muda.

## 3. Conflito C01#157-sql × variante A

### 3.1 Origem da expectativa MASCARADO

O caso C01 nasceu em `h3b-coleta/casos-teste.tsv`, um dos 122 casos da máscara congelados em 07/12/2026 (commit
`3c52b52f`, antes da revisão 5 da R9):
- condição "combinação: URL com senha + token na query + Bearer concatenado + apikey sb_secret no mesmo comando";
- esperado `MASCARADO`;
- deve_permanecer `net.http_post||x.example.com/f`.

O `esperado-157-modo-sql.tsv` repetiu `MASCARADO` para o modo SQL ("igual ao modo texto").

O oráculo v4 carregou essa expectativa como regressão preservada, com `aplica_deve_permanecer = sempre (única classe
aceita: MASCARADO)` e fonte "regressão r4–r9 preservada (DESENHO-R10-v3 §7, C1/C2)". Nas revisões v2 e v3, 72
expectativas passaram a aceitar `MASCARADO|OMITIDO` (D1 da v4), mas o C01 não foi revisitado: ele herdou a
expectativa da R9, que mascara pedaços de um literal.

A saída aprovada da R9 (`teste-mascara-resultado.md`, linha 192) é:

`select net.http_post(url:='https://[omitido]@x.example.com/f?token=[omitido]', headers:=jsonb_build_object('Authorization','[omitido]', 'apikey','[omitido:chave]'))`

### 3.2 Por que a variante A dá INDETERMINADO

O literal da URL, `'https://u:FAKEc1pw@x.example.com/f?token=FAKEc1tok'`, tem ao mesmo tempo dois segredos
(`FAKEc1pw`, `FAKEc1tok`) e um trecho que o oráculo exige manter (`x.example.com/f`). Qualquer saída MASCARADO que
cumpra o C2 tem de mascarar esse literal **em parte**, e um literal mascarado em parte é um literal diferente do
original.

Pela D-E2-ALIN-01, item 3, e pela Q-ALIN-2 = A, isso dá `INDETERMINADO literal_divergente`. Não depende da R9: vale
para qualquer candidata que cumpra o oráculo, inclusive uma projeção futura da E3. O caso foi congelado como AL-X01.

### 3.3 Existe interpretação compatível sem aceitar literal divergente?

**Dentro da E2, sim.** A E2 só anota. A anotação `INDETERMINADO literal_divergente` do C01#157-sql é correta pela
decisão e não fere nenhum critério da E2. A E2 pode ser corrigida sem tocar no conflito.

**No conjunto E2 + E3 + oráculo, não.** O conflito aparece no consumo. O §7 do desenho aprovado da E3 define a
candidata R9 como `INVALIDA` quando o ALIN dá `INDETERMINADO`, e decide `OMITIDO G8:candidata_invalida`. O oráculo só
aceita `MASCARADO`. Analisei três saídas:

| Saída | O que muda | Aceita literal divergente como coberto? | Avaliação |
|---|---|---|---|
| S1. Rever a expectativa do oráculo para `MASCARADO\|OMITIDO`, por supersede declarado (sobreposição; o arquivo do oráculo não muda), com deve_permanecer só se MASCARADO | Expectativa de 1 registro | Não | Mesmo mecanismo da família R30 (D-E3-4). Custo: o campo sai omitido em vez de mascarado (perde utilidade, não segurança) |
| S2. Separar, na E3, "cobertura" de "validade da candidata": `literal_divergente` deixaria a candidata não coberta, mas ainda utilizável como saída | §7 do desenho da E3 | Não certifica cobertura, mas aceita como saída uma candidata com literais quaisquer | Reabre o risco do AL-D10 (candidata de outra entrada com a mesma forma). Para fechar esse risco seria preciso conferir o conteúdo, ou seja, a variante C, que o titular não adotou |
| S3. Ensinar a E3 a mascarar dentro do literal | Regras R1–R8 da E3 | Não | A E3 mascara por literal inteiro. Mascarar a URL inteira apaga `x.example.com/f` e também reprova o C2. Seria capacidade nova, fora do desenho aprovado |

Nenhuma interpretação do desenho aprovado resolve o caso sem mudar o oráculo (S1), o desenho da E3 (S2 ou S3) ou a
decisão sobre a variante. **O conflito está declarado.**

### 3.4 Impactos

| Alvo | Impacto |
|---|---|
| C2 | Com o oráculo atual, a E3 projetaria `OMITIDO` para o C01#157-sql e o C2 reprovaria (só MASCARADO). Com S1, aprova |
| E3 | O §7 precisa incluir os novos motivos de `INVALIDA` (§8). Na tabela de diferenças R9 × E3, o C01#157-sql passa de MASCARADO para OMITIDO |
| G6 | Nenhum: o C01#157-sql não aciona portão (a E1 decide `SEGUIR_E2` sem diagnóstico). Os 5 conflitos do G6 (C07, C17, F05, R30, T18) mantêm a classe ALIN |
| C01#157-texto | Modo texto, sem ALIN. Não é afetado |
| C01#r8 | Continua `R9_COBRE 2/2` |
| Família latente | `analisa-c01-oraculo.py` acha **8** registros MASCARADO-only do oráculo em que segredo e deve_permanecer dividem o mesmo literal: C01#157-texto, C01#157-sql, D04#157-texto, D04#157-sql, T05#r7, T06#r7, T07#r7 e R21#r8-complemento (há um 9º, R10A02, que já aceita OMITIDO). Só o C01#157-sql tem anotação ALIN hoje (é o único com cadeia contada). Os demais não entram em conflito pelo ALIN, mas qualquer saída que cumpra o C2 neles também exige mascarar dentro do literal. A E3 terá de examinar isso quando projetar a própria saída (S3) |
| E4 | Se S1 for adotada, o avaliador C2 do contrato final precisa do supersede na lista fechada, como a família R30 e o G8d |

### 3.5 Recomendação (não é decisão)

Recomendo a **S1**: rever a expectativa do C01#157-sql para `MASCARADO|OMITIDO` por supersede documentado, com o
oráculo inalterado como arquivo e deve_permanecer exigido só se MASCARADO. Motivos:
- mantém a falha fechada pura;
- tem precedente aprovado (a família R30);
- o custo é perder utilidade em 1 campo sintético de regressão, não segurança;
- a expectativa foi fixada em 07/12 para o motor da R9, antes da filosofia de falha fechada da R10.

A decisão cabe ao titular e ao auditor. **Até haver uma decisão arquitetural documentada, a implementação continua
bloqueada.**

Uma observação para essa decisão: o conflito nasce no consumo pela E3, e a correção da E2 sozinha não o cria nem o
agrava. Se o titular quiser, pode registrar que a correção da E2 avança enquanto o C01 é decidido no âmbito da E3.
Isso também cabe ao titular.

## 4. Regras formais (R-ALIN)

As regras valem por entrada, por leitura léxica (on/off) e por sessão.

- **R-ALIN-1 (domínio).** Há anotação quando a entrada tem ao menos 1 literal contado: em cadeia `||` com 2 ou mais
  operandos, ou em `concat`/`concat_ws` (Q-ALIN-1).
- **R-ALIN-2 (marcador).** Só é marcador uma das 6 formas da lista fechada: `[omitido]`, `[omitido:chave]`,
  `[omitido:hex]`, `[omitido:jwt]`, `[omitido:literal]` e `[omitido:longo]`. Vale entre aspas simples comuns (sem
  prefixo E/N/U&, sem dólar) ou solta e contígua. Uma unidade com forma de marcador fora da lista dá
  `marcador_invalido`. Isso inclui: literal que começa com `[omitido` e tem mais texto, código fora da lista, e
  sequência solta não contígua ou com tokens a mais.
- **R-ALIN-3 (esqueleto).** Unidades são literais e marcadores. Um `||` entre duas unidades liga as duas (A05). O
  esqueleto são os demais tokens significativos, na ordem, e tem de ser idêntico token a token.
- **R-ALIN-4 (fenda).** Fenda é o trecho de unidades entre dois tokens de esqueleto. A fenda i do texto corresponde à
  fenda i da candidata.
- **R-ALIN-5 (por fenda).** Sendo o as unidades do texto e c as da candidata:
  1. o = 0 e c > 0: `fenda_incompativel`.
  2. c = 1, essa unidade é marcador e o ≥ 1: **colapso integral**, todos os literais da fenda ficam cobertos (R30, A05).
  3. c = o: compara posição a posição. Marcador cobre. Literal com os mesmos bytes do original fica **não coberto**
     (visível). Literal com bytes diferentes dá `literal_divergente`.
  4. Qualquer outro caso (colapso parcial, unidades a mais ou a menos): `fenda_incompativel` (Q-ALIN-3).
- **R-ALIN-6 (literais não contados).** Passam pela mesma R-ALIN-5, **sem exceção** (Q-ALIN-2 = A): um literal
  diferente dá `literal_divergente`, mesmo que seja máscara interna. Eles não entram em n_lit nem em n_cob.
- **R-ALIN-7 (igualdade).** Compara os bytes do token como o lexer da E1 o lê (prefixo, aspas e escapes incluídos),
  sem decodificar nem normalizar caixa ou Unicode. `E'\x61bc'` é diferente de `'abc'`.
- **R-ALIN-8 (precedência, Q-ALIN-7).** O primeiro motivo que se aplica, nesta ordem:
  1. `candidata_nula`
  2. `candidata_nao_lexavel`
  3. `texto_com_marcador`
  4. `esqueleto_diferente`
  5. `marcador_invalido` (em qualquer posição)
  6. `fenda_incompativel` ou `literal_divergente`, o que aparecer **primeiro no texto**; dentro de uma fenda, a
     incompatibilidade é conferida antes do conteúdo

  Os casos AL-Q01 a Q08 testam cada par vizinho.
- **R-ALIN-9 (classe).** Qualquer motivo dá `INDETERMINADO`. Sem motivo, n_cob = n_lit dá `R9_COBRE` e qualquer outro
  caso dá `R9_NAO_COBRE`. O valor anotado é n_cob/n_lit.
- **R-ALIN-10 (falha fechada).** `R9_COBRE` exige tudo ao mesmo tempo:
  - candidata presente e lexável;
  - texto sem marcador;
  - esqueleto idêntico;
  - todo marcador válido;
  - toda fenda compatível;
  - nenhum literal divergente (contado ou não);
  - todo literal contado coberto, posição a posição ou por colapso integral.

  Não há caminho de `INDETERMINADO` para `R9_COBRE`.
- **R-ALIN-11 (não lexável).** Candidata acima de 262.144 octetos, ou que o lexer não aceita, dá
  `INDETERMINADO candidata_nao_lexavel`.
- **§2.6 (Q-ALIN-5).** A tabela de motivos do DIN passa a documentar `sem_alvo`: a referência não tem alvo nomeável
  (curinga `*`), como no CX04. O comportamento não muda.

## 5. Casos e resultados esperados

### 5.1 Casos de 9d1e54d (41)

| Caso | Texto → candidata | Esperado |
|---|---|---|
| **1. Literal visível junto de marcador** | | |
| AL-V01 | `'sk_live_abc' \|\| 'def'` → `'sk_live_abc' \|\| '[omitido]'` | `R9_NAO_COBRE 1/2` |
| AL-V02 | idem → `'[omitido]' \|\| 'def'` | `R9_NAO_COBRE 1/2` |
| AL-V03 | `'Bearer ' \|\| 'rzbearercat'` → `'Bearer ' \|\| '[omitido]'` (forma do CX05) | `R9_NAO_COBRE 1/2` |
| AL-V04 | marcador solto com literal visível | `R9_NAO_COBRE 1/2` |
| AL-V05 | candidata idêntica ao texto | `R9_NAO_COBRE 0/2` |
| **2. Literal divergente** | | |
| AL-D01 | `'zzz_outro' \|\| '[omitido]'` | `INDETERMINADO literal_divergente` |
| AL-D02 | `'a'\|\|'b'\|\|'c'` → `'[omitido]'\|\|'b'\|\|'zz'` | `INDETERMINADO literal_divergente` |
| AL-D03 | `E'\x61bc'` no lugar de `'abc'` | `INDETERMINADO literal_divergente` |
| AL-D04 | `'Bearer abc' \|\| v_k` → `'Bearer [omitido]' \|\| v_k` | `INDETERMINADO literal_divergente` |
| AL-D05 | só a caixa difere | `INDETERMINADO literal_divergente` |
| AL-D06 | `'[omitido] abc'` | `INDETERMINADO marcador_invalido` |
| AL-D07 | `[omitido abc]` solto | `INDETERMINADO marcador_invalido` |
| AL-D08 | `'[omitido:sk_live_x]'` | `INDETERMINADO marcador_invalido` |
| AL-D09 | URL mascarada em parte, fora de cadeia | `INDETERMINADO literal_divergente` |
| AL-D10 | `f('k1', 'a'\|\|'b')` → `f('k2', '[omitido]')` | `INDETERMINADO literal_divergente` |
| **3. Vários literais, cobertura parcial** | | |
| AL-P01 | `'a9' \|\| v_mid \|\| 'b9'` → `[omitido] \|\| v_mid \|\| 'b9'` | `R9_NAO_COBRE 1/2` |
| AL-P02 | `'[omitido]'\|\|'b'\|\|'[omitido]'` | `R9_NAO_COBRE 2/3` |
| AL-P03 | duas corridas, uma colapsada e a outra visível | `R9_NAO_COBRE 2/4` |
| AL-P04 | 3 literais → 2 marcadores | `INDETERMINADO fenda_incompativel` |
| AL-P05 | 3 literais → `'[omitido]' \|\| 'c'` | `INDETERMINADO fenda_incompativel` |
| **4. Colapso legítimo** | | |
| AL-C01 | `'Bearer ' \|\| 'rzbearercat'` → `'[omitido]'` (A05) | `R9_COBRE 2/2` |
| AL-C02 a AL-C04 | 3 literais → `'[omitido]'`, `[omitido]` ou `'[omitido:chave]'` | `R9_COBRE 3/3` |
| AL-C05 | 1ª instrução do R30 | `R9_COBRE 2/2` |
| AL-C06 | R30#r8-complemento inteiro | `R9_NAO_COBRE 3/4` |
| AL-C07 a AL-C09 | A01, A06 e casts | `R9_COBRE 2/2` |
| **5. Estruturalmente incompatível** | | |
| AL-E01 | `key :=` em vez de `api_key :=` | `INDETERMINADO esqueleto_diferente` |
| AL-E02 | marcador engoliu uma variável | `INDETERMINADO esqueleto_diferente` |
| AL-E03 | candidata de outra entrada | `INDETERMINADO esqueleto_diferente` |
| AL-E04 | literal sumiu sem marcador | `INDETERMINADO fenda_incompativel` |
| AL-E05 | 2 literais → 3 marcadores | `INDETERMINADO fenda_incompativel` |
| AL-E06 | marcador no lugar de variável | `INDETERMINADO esqueleto_diferente` |
| **6. Falha fechada** | | |
| AL-F01 | candidata nula | `INDETERMINADO candidata_nula` |
| AL-F02 | texto já contém marcador | `INDETERMINADO texto_com_marcador` |
| AL-F03 a AL-F05 | candidata vazia, só espaços ou com aspa sem fechar | `INDETERMINADO esqueleto_diferente` |
| AL-F06 | candidata acima do limite do lexer | `INDETERMINADO candidata_nao_lexavel` |

### 5.2 Casos de af6f3f8 (14)

| Caso | Texto → candidata | Esperado |
|---|---|---|
| AL-A01 | `url:='https://u:p@h'` → `'https://[omitido]@h'` (máscara interna fora de cadeia) | `INDETERMINADO literal_divergente` |
| AL-A02 | `'ab'` → `'ab[omitido]'` | `INDETERMINADO literal_divergente` |
| AL-A03 | `'yxz'` → `'x[omitido]'` | `INDETERMINADO literal_divergente` |
| AL-A04 | `'u:p@h'` → `'u:[omitido:zz]@h'` | `INDETERMINADO literal_divergente` |
| AL-A05 | máscara interna em literal contado | `INDETERMINADO literal_divergente` |
| AL-X01 | C01#157-sql inteiro com a saída real da R9 | `INDETERMINADO literal_divergente` (conflito do §3) |
| AL-Q01 | texto com marcador, candidata nula | `candidata_nula` |
| AL-Q02 | texto com marcador, candidata acima do limite | `candidata_nao_lexavel` |
| AL-Q03 | texto com marcador, candidata de outra forma | `texto_com_marcador` |
| AL-Q04 | esqueleto diferente e marcador inválido | `esqueleto_diferente` |
| AL-Q05 | marcador inválido e fenda incompatível | `marcador_invalido` |
| AL-Q06 | literal divergente antes de um marcador inválido no texto | `marcador_invalido` |
| AL-Q07 | fenda incompatível antes de literal divergente | `fenda_incompativel` |
| AL-Q08 | literal divergente antes de fenda incompatível | `literal_divergente` |

Todos os AL-Q dão `INDETERMINADO`.

### 5.3 Léxico (27 nomes, af6f3f8)

| Nome | Esperado |
|---|---|
| `smtp_key`, `smtpkey`, `smtp_keys`, `smtpKey` e os 4 equivalentes com `basic` | AMBIGUO |
| `smtp_pass`, `smtppass`, `SMTPPASS`, `smtp_password`, `smtp_token`, `smtp_secret`, `basic_auth`, `basicauth`, `BasicAuth`, `basic_authorization`, `basic_secret` | FORTE |
| `smtp_host`, `smtp_user`, `basic_plan`, `basic_tier` | NENHUM |
| `session_user`, `credentials_released_at`, `credentials_released_by`, `pgp_key_id_w` | AMBIGUO (decisão de 09/12, preservada) |

### 5.4 Supersede

| Id | Esperado anterior | Esperado novo | Decisão |
|---|---|---|---|
| CX05 | `R9_COBRE 2/2` | `R9_NAO_COBRE 1/2` | Q-ALIN-4 |

O supersede S1 do C01#157-sql (§3.5) é **proposto, não aprovado**.

## 6. Léxico: `smtp` e `basic` (decidido em Q-LEX-1)

**Origem.** Os dois entraram em `lexico-e2.tsv` no congelamento `145e5a2`, com origem "completado E2", sem fonte no
v1, no v2 ou no v3 e sem decisão do titular. O v3 já torna `smtppass` e `basicauth` FORTE pela regra "`pass`/`auth` em
composto". `basic` continua em QUALIFICADOR_AUTHORIZATION, onde tem fonte no v3.

**Efeito medido sem os dois termos:**

| Conjunto | Resultado |
|---|---|
| 111 nomes do v3 | 0 mudam |
| 1.276 nomes do inventário | 0 mudam |
| Anotações dos 298 casos | 0 mudam |
| Sondas com os prefixos | 8 mudam: só `key`/`keys` com esses prefixos, de FORTE para AMBIGUO |
| 27 nomes congelados (§5.3) | 27 de 27 |

A E3 trata FORTE e AMBIGUO igualmente como gatilho, então não há perda de proteção.

## 7. Desempenho: CE13 (decidido em P-CE13-1 a 4)

**Ressalva registrada.** No bloco 2:
- medianas de 1,63 a 1,89 na implementação, e de 1,75/1,78 na auditoria;
- **pior par 1,98** (sessão off, 10 pares);
- uma execução antes da 3ª reescrita deu 2,08 e reprovou.

O ALIN quase não pesa: a sombra sem ALIN fica entre 0,62 e 0,81 s, e a completa entre 0,68 e 0,84 s. O risco é o
ruído da medição e a margem da E2 inteira.

**Regras aprovadas para a correção:**

- **P-CE13-1.** 10 pares alternados (R9, sombra) por bloco × sessão × jit, com 1 aquecimento descartado. Mediana ≤ 2,0
  e total < 30 s por bloco. O relatório traz também o pior par e o percentil 90.
- **P-CE13-2.** Se a mediana passar de 1,8 ou algum par passar de 2,0: ressalva obrigatória e mais 10 pares. Reprova
  se a mediana dos 20 passar de 2,0.
- **P-CE13-3.** Medida na mesma execução, com pares alternados, a sombra corrigida pode custar no máximo 5% a mais
  que a `9124ecb` no bloco 2. A correção não pode criar CTE que releia `sb_tok` ou `sb2_s` por conta própria.
- **P-CE13-4.** Medir de novo no PostgreSQL 17 antes da E4.

## 8. Critérios de aceitação e regressão da futura correção

| Id | Critério |
|---|---|
| CA-1 | Os 55 casos (§5.1 e §5.2) dão classe, valor e motivo esperados, nas 2 sessões × 2 leituras |
| CA-2 | Os 27 nomes de §5.3 dão a classe esperada. Os 111 nomes do v3 e os 1.276 do inventário ficam iguais aos da `9124ecb` |
| CA-3 | Nos 298 casos congelados, todas as anotações ficam iguais às da `9124ecb`, byte a byte |
| CA-4 | Na regressão de 1.949 entradas, nos 106 casos da E1 e nos blocos, o ALIN muda só no C01#157-sql. Nos complementares, só no CX05, conforme o supersede. Nenhuma anotação passa a `R9_COBRE` |
| CA-5 | R30 preservado: A05, AL-C01 a C05 e AL-C07 a C09 dão `R9_COBRE`. O R30#r8-complemento e o AL-C06 dão `R9_NAO_COBRE 3/4` |
| CA-6 | E1 inalterada byte a byte, anotações on = off, fuzz sem divergência, codificação 30/30 |
| CA-7 | Mutantes novos, mortos por casos cegos (AL-*), não pelos complementares (lista abaixo) |
| CA-8 | CE13 por P-CE13-1 a 3 |
| CA-9 | CE14 (leitura estática) sem achado novo |
| CA-10 | Comentários do código descrevem a regra nova, e o MA03 volta ao sentido original |
| CA-11 | §2.6 documenta `sem_alvo`, e o CX05 é avaliado pelo esperado do supersede |
| CA-12 | A correção não começa antes da decisão arquitetural do §3 |

Mutantes do CA-7:
- sem comparação de conteúdo;
- marcador reconhecido por prefixo;
- colapso parcial aceito;
- mais marcadores que literais aceito;
- comparação decodificada ou sem distinguir caixa;
- máscara interna aceita fora de cadeia (variante C);
- literais não contados sem conferência (variante B);
- cada troca de vizinhos na precedência.

## 9. Impactos

- **E1:** nenhum. O ALIN usa uma cópia do lexer da E1.
- **R9, oráculo e C2:** nada é alterado nesta etapa. O conflito do C01#157-sql está declarado no §3, e a S1 é só
  proposta.
- **R30:** sem perda.
  - O colapso integral continua `R9_COBRE`.
  - O R30#r8-complemento continua `R9_NAO_COBRE 3/4`.
  - Q12#r8 e T12#r7 não têm literal contado, então não têm anotação ALIN. A família R30 segue pelo supersede da E3.
- **E3 (futura):**
  - O §7 precisa listar `literal_divergente`, `fenda_incompativel`, `marcador_invalido` e `candidata_nao_lexavel`
    como causas de `INVALIDA`, todas em falha fechada.
  - O C-G6-6 diz "fenda com marcador", que é a leitura rejeitada. Precisa passar a "coberto pela R-ALIN-5".
  - A projeção da E3 só passa pelo ALIN se gravar marcadores da lista fechada; ampliar a lista é decisão de desenho.
  - Os casos S4 do G6 não mudam.
  - O conflito C01 e a família latente do §3.4 precisam ser resolvidos.
- **E4:** a lista fechada é compatível com o C-F4. Com a S1, o avaliador C2 precisa do supersede na lista fechada.

## 10. Riscos e ressalvas

| Id | Risco | Tratamento |
|---|---|---|
| R-AD-1 | A lista fechada pode ser estreita demais para um marcador novo, que daria `INDETERMINADO` | É falha fechada: perde utilidade, não segurança |
| R-AD-2 | Com a variante A, toda máscara parcial dentro de um literal dá `INDETERMINADO` quando a entrada tem ALIN | É o conflito do §3. Hoje afeta 1 entrada; há 7 latentes |
| R-AD-3 | A igualdade por bytes dá `INDETERMINADO` se a R9 reescrever aspas ou escapes | 0 ocorrências nas 734 anotações |
| R-AD-4 | Margem pequena no CE13 e PG 17 não medido | P-CE13-1 a 4 |
| R-AD-5 | Quem implementou, auditou e escreveu o adendo é o mesmo assistente | Revisão independente obrigatória |
| R-AD-6 | A precedência foi fixada depois da 1ª conferência (AL-F05) | Declarado; nenhum esperado congelado mudou |
| R-AD-7 | O efeito no léxico foi medido só com sondas sintéticas | O inventário real não tem esses nomes |
| R-AD-8 | Os casos complementares CX não são cegos | Para o CA-1 e o CA-7 valem os AL-*, congelados antes da medição |
| R-AD-9 | O cartão (variante C) e a diretiva escrita (variante A) divergiram | Vale a diretiva escrita, mais recente, registrada no cabeçalho |

## 11. Parecer de prontidão

**Bloqueado para implementação.** As regras, os casos, os supersedes e os critérios estão completos e congelados.
Falta uma decisão arquitetural documentada sobre o conflito C01#157-sql (§3). A recomendação é a S1, e a decisão cabe
ao titular e ao auditor.

Depois dessa decisão e da revisão independente deste adendo, a correção é localizada:
- classificação de marcador (`sb2_al3`, `sb2_al4`);
- comparação de conteúdo e regra por fenda (`sb2_alfp`, `sb2_allit`, `sb2_alin`);
- léxico (retirar 2 linhas);
- §2.6 e CX05.

Nenhum outro componente muda. A E2 **não está aprovada**.

## 12. Reprodução

`verifica-adendo-e2.sh` (AUD = pasta `auditoria/` de `2e59ed3`; PSQL; PostgreSQL local com `t3` e `tpol`) confere:
1. a E1 e a E2 desta branch são iguais às da `9124ecb`;
2. os casos são os congelados em `9d1e54d` e `af6f3f8`;
3. os 55 casos dão o esperado pelo modelo (220 de 220);
4. nenhuma anotação passa a `R9_COBRE`, e mudam só o CX05 e o C01#157-sql;
5. a família do conflito C01 no oráculo bate com o declarado (só o C01#157-sql tem ALIN);
6. o léxico: 27 de 27 nomes e nenhuma mudança no v3, no inventário ou nos 298 casos;
7. os SHA256SUMS;
8. (informativo) a parcela do ALIN no CE13.

Protocolo em 2 fases: conteúdo → `MODO=gerar` → evidência 1 → modo estrito no checkout dela → evidência 2.

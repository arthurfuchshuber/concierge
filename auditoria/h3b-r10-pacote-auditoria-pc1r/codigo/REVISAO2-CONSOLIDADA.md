# Revisão corretiva consolidada da Revisão 2 do ALIN (E2 do R10) e especificação da PC-1 na R9

Pacote só documental, preparado para auditoria independente. Nada foi implementado. R9, E1, E2, E3, E4, os casos
congelados, os resultados anteriores e o oráculo v4 não foram alterados. Não houve push, PR, merge, publicação nem
migração. **A E2 continua REPROVADA. E3 e E4 não estão autorizadas.**

Este documento vale por cima de `ADENDO-E2-ALIN-REV2.md` (que fica intacto, como registro histórico) nos pontos em
que os dois diferem. Ele responde ao parecer de 10/12/2026 (achados A1 a A9).

## 0. Limites de independência (ler primeiro)

- Regras, casos, modelos de referência, medições e reprodução são do MESMO autor. O parecer de 10/12 também foi do
  mesmo autor. Nada aqui é revisão independente.
- Nenhum caso é cego. Os 30 casos de aceitação novos (PA01–PA30) foram congelados antes do modelo de referência, mas
  12 têm equivalente já exercitado (coluna `origem`).
- Toda conta de impacto da PC-1 nesta revisão é **estimativa de desenho** feita com um modelo em Python sobre o texto
  original e sobre a saída atual da R9. Não é execução da R9 corrigida, que não existe.

## 1. Decisões registradas

| id | decisão | quem | quando |
|---|---|---|---|
| D-R9-COM-1 | **Alternativa (a): corrigir a R9 com a PC-1** (mascarar o conteúdo de todo comentário em campo SQL, preservando a estrutura). Não autoriza implementação. | titular | 10/12/2026 |
| D-REV2C-1 | A PC-1 da Revisão 2 (aplicada depois da R9, com varredura textual no modo texto) é substituída pela **PC-1r** (§4), aplicada ao original, sempre com o lexer da E1. | proposta do autor, para auditoria | 11/12/2026 |
| S1 / S4 | S1 continua como alternativa provisória; S4 continua NÃO comprovada e cobre só `literal_divergente`. Nenhuma decisão definitiva antes de código da E3. | titular (mantida) | 10/12/2026 |

A recomendação (b) da Revisão 2 (§3.5 de `ADENDO-E2-ALIN-REV2.md`) está **superada** por D-R9-COM-1 (achado A5).

## 2. Rastreabilidade dos achados A1–A9

| achado | tipo | onde se resolve | evidência | estado |
|---|---|---|---|---|
| A1 ponto de integração | bloqueador | §5 | especificação | resolvido no desenho; implementação pendente |
| A2 nova linha de base E1/E4 | bloqueador | §6 e §7 | `supersede-pc1-proposto.tsv`, `resultado-pc1r.*` | plano pronto; execução depende de autorização |
| A3 protocolo de aceitação | evidência insuficiente | §8 | `casos-aceitacao-pc1.tsv` (46115ce) | protocolo pronto; execução depende de implementação e PG 17.6 |
| A4 modo texto | lógica | §4 (PC1-R3, R6, R7) | PA03–PA06, PA08–PA10, PA12 | resolvido no desenho |
| A5 recomendação × decisão | documental | §1 | este documento | resolvido |
| A6 H-E3-3 | segurança residual | §9 | — | registrado como hipótese pendente |
| A7 omissão por erro léxico | lógica | §4 (PC1-R2, R3, R7) | PA11, PA12, PA04 | resolvido no desenho |
| A8 campo SQL e dobra de caixa | documental | §3 | propriedade P-DOB (conferida) | resolvido |
| A9 commit da fase 1 refeito | reprodução | §10 | `git` | registrado |

## 3. Definições exatas (A8)

**Campo SQL.** É o critério da própria R9 (`textos.campo_sql` no motor r9): o último componente do caminho JSON é
`definicao`, `qual`, `with_check`, `indexdef` ou `column_default`. ACL (`acl_explicita_texto`) e os demais campos não
são campo SQL.

- `pc1r_ref.py` usa essa lista diretamente.
- `mede-comentarios-r9.py` (Revisão 2) usou `modo = 'sql' ou motivo de rebaixamento presente`. É equivalente por
  construção, porque o roteador só preenche o motivo quando `campo_sql` é verdadeiro. A nova medição (`mede-pc1r.py`)
  usa o critério direto.

**Dobra de caixa da R-ALIN-18 e da forma de marcador.** É **dobra ASCII**: só A–Z viram a–z. Uma implementação em SQL
deve usar `translate(x, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz')`, e não `lower()`, que depende do
collation. O validador em Python usa `str.lower()`. As duas dão o mesmo resultado para o padrão `omitido`: a única
letra fora do ASCII cuja minúscula contém uma das letras o, m, i, t, d é U+0130 (İ → `i` + U+0307), e o U+0307 impede
o casamento contíguo. Isso é conferido de forma exaustiva no Unicode inteiro por `confere-consistencia-rev2c.py`
(propriedade P-DOB).

**Espaços.** Continua o ESP34 da R-ALIN-17 (idêntico ao contrato C2 v5).

## 4. PC-1r: regras (substituem a PC-1 da Revisão 2)

Entrada: o texto ORIGINAL de um campo. A saída alimenta a cadeia de passos da R9 (§5). Regras em ordem; a primeira
que se aplica decide:

| regra | condição | resultado |
|---|---|---|
| PC1-R1 | o campo não é campo SQL (§3) | FORA_PC1: texto intacto |
| PC1-R2 | o texto não contém `--` nem `/*` | INALTERADO_PC1 (A7: erro léxico sem essas sequências nunca omite pela PC-1) |
| PC1-R3 | lexado pela E1 nas leituras on e off: alguma tem token de erro, ou as duas sequências de tokens diferem | OMITIDO_PC1 |
| PC1-R4 | algum comentário de bloco contém `/*` depois da abertura (aninhamento, que a E1 não modela) | OMITIDO_PC1 |
| PC1-R5 | campo `definicao` sem o delimitador `$function$` e com literal dólar que contém `--` ou `/*` (o corpo da função é literal para a E1) | OMITIDO_PC1 |
| PC1-R6 | há comentário | MASCARADO_PC1: cada comentário de linha vira `-- [omitido: comentário]`, cada comentário de bloco vira `/* [omitido: comentário] */`; o resto fica byte a byte igual |
| PC1-R7 | não há comentário (as sequências só aparecem dentro de literal ou identificador) | INALTERADO_PC1 |

O marcador de omissão é `[omitido: comentário sem delimitação segura]`.

**Modo texto (A4).** O modo de leitura da R9 não muda a PC-1r: campo SQL rebaixado também passa pelo lexer. Não existe
mais varredura textual.

- `--` ou `/*` dentro de literal (aspas simples, E'', U&'', dólar) ou de identificador entre aspas duplas **nunca é
  mascarado**: a estrutura fica intacta (PA03–PA06, PA17).
- Se o lexer não consegue delimitar (erro, leituras divergentes, aninhamento, corpo dólar sem `$function$`) e existe
  sequência de comentário, o campo inteiro é omitido. A falha é fechada e nunca há saída com estrutura quebrada.
- Consequência: a saída da PC-1r é sempre uma de três coisas: o texto intacto, o texto com o mesmo esqueleto E1 e os
  comentários trocados, ou o marcador de omissão. Isso é conferido nos 30 casos (propriedade P-EST).

**Escopo e riscos residuais declarados.**

- R-PC1-1: comentário dentro de SQL dinâmico guardado em literal (`execute 'select 1 -- x'`, `$q$…$q$` dentro de
  `$function$`) é conteúdo de literal, domínio da R9 e da E3 (G6c). A PC-1r não o mascara (PA25, PA26).
- R-PC1-2: texto de campos não SQL e ACL fica fora (PA20, PA30).
- R-PC1-3: segredo fora de comentário (por exemplo `/* a */ abc123 */`) não é assunto da PC-1r.

**Conferência.** Os 30 casos congelados conferem com o modelo `pc1r_ref.py`: estado, regra, texto exato, segredo
ausente, `deve_permanecer` presente, estrutura e marcador (`resultado-aceitacao-pc1.tsv`). É conferência de
consistência do desenho, não teste de implementação.

## 5. Integração da PC-1r na R9 (A1)

Ordem das CTEs do motor r9 com a correção (só as mudanças estão marcadas):

```
folhas → textos → classificados → classificados_m        (roteador INALTERADO, decide o modo sobre o ORIGINAL)
       → comentarios_pc1  [NOVA]                          (PC-1r sobre o original de cada campo SQL)
       → passos / cadeia  [base n=0 MUDA]                 (txt0 = texto da PC-1r se MASCARADO_PC1, senão o original)
       → mascarados                                       (inalterada)
       → residuos / verificacao                           (inalterada; roda sobre o texto já sem comentários)
       → seguros          [1 ramo NOVO]                   (OMITIDO_PC1 → marcador de omissão)
       → alteradas / reconstrucao / protegido / contagem  (inalteradas)
```

1. **Roteador.** Continua igual e roda sobre o original. A PC-1r não muda o modo nem o motivo de nenhum campo
   (TA-9). Os campos com comentário de bloco continuam no modo texto, como hoje.
2. **`comentarios_pc1`**, por (id, caminho) com `campo_sql`: `pc1_estado`, `pc1_regra`, `pc1_txt`. Exige que o lexer da
   E1 (`sombra-e1.sql` §[1]) seja incorporado ao motor, nas duas leituras, qualquer que seja a sessão.
3. **Cadeia.** O passo 0 usa `pc1_txt` quando o estado é MASCARADO_PC1. Os passos de conteúdo e estruturais deixam de
   ver o conteúdo dos comentários.
4. **Detector residual.** Continua depois da cadeia, sem mudança, sobre o texto já mascarado. Não perde cobertura: o
   conteúdo dos comentários já foi removido.
5. **`seguros`.** Primeiro ramo depois do ACL: `pc1_estado = 'OMITIDO_PC1'` dá
   `[omitido: comentário sem delimitação segura]`. Ele vem antes dos ramos `todos_literais` e de vestígio residual; os
   três omitem o campo inteiro e a precedência só fixa qual marcador sai.
6. **Situação e integridade.**
   - Omitido pela PC-1r: `situacao = 'omitido inteiro'` (regra existente, o texto começa com `[omitido: `).
   - Mascarado: `situacao = 'mascarado em N trecho(s)'`, e N passa a contar os marcadores de comentário (eles contêm
     `[omitido`).
   - Saída diferente da entrada: `textos_alterados_pela_mascara` conta o campo. Na E4, `integridade = false`
     (C-F6).
   - Proposta P-PC1-2, que depende de decisão: acrescentar a chave `comentarios_mascarados` (número) ao objeto de
     `textos_nao_exibidos_integralmente`.
7. **Marcadores e contrato final da E4.** O marcador de omissão novo precisa entrar na lista fechada do C-F4 (hoje: 3
   textos literais dos blocos e `[omitido: <código>]`). O marcador de comentário fica no meio do texto e não está
   sujeito ao C-F4, salvo se o campo começar por ele, o que não acontece: começa por `--` ou `/*`.
8. **Premissa H-PC1-A**, a conferir no TA-7: nenhum passo da cadeia reage ao marcador de comentário. Risco
   identificado: o passo PK2.8 propaga máscara de `[omitido…]` seguido de `,` ou `||` para o literal seguinte. Um
   comentário de linha mascarado, seguido na linha de baixo por `|| 'x'`, pode fazer o `'x'` ser mascarado. É excesso de
   máscara (falha fechada), mas muda saídas e precisa ser medido. Se acontecer, a correção é a cadeia ignorar spans de
   comentário, o que é uma decisão de implementação a registrar.

## 6. Matriz dos supersedes (A2; PROPOSTA, oráculo inalterado)

A Revisão 2 contou 6 supersedes com a PC-1 antiga. Com a PC-1r são **7**. O sétimo (R03#r8-complemento) vem da regra
PC1-R5: delimitador externo `$functionx$`, corpo invisível para a E1, campo omitido.

Fonte: `resultado-pc1r.json` (`supersede_necessario`, sessões on e off iguais). Arquivo: `supersede-pc1-proposto.tsv`.

| id | chave | esperado vigente | esperado proposto | deve_permanecer vigente → proposto | causa |
|---|---|---|---|---|---|
| S-PC1-1 | N06#157-sql | INALTERADO | MASCARADO | (vazio) → `select public.run_auto_checkout_scan();` | comentário sem segredo mascarado |
| S-PC1-2 | S36#r7 | INALTERADO | MASCARADO | (vazio) → `v_actor := NULL;` | idem |
| S-PC1-3 | X12#r7-complemento2 | INALTERADO | MASCARADO | (vazio) → `v_token := gen_random_uuid();` | idem |
| S-PC1-4 | X14#r7-complemento2 | INALTERADO | MASCARADO | (vazio) → `lease_token = p_token;` | idem |
| S-PC1-5 | T34#r7-complemento | MASCARADO | MASCARADO | `-- it's` → `declare v_api_key text :=` | o deve_permanecer vigente estava dentro do comentário |
| S-PC1-6 | X03#r7 | MASCARADO | MASCARADO | `-- it's ok` → `perform dblink_connect(` | idem |
| S-PC1-7 | R03#r8-complemento | MASCARADO | MASCARADO\|OMITIDO | igual, aplicado só se MASCARADO | PC1-R5 (novo) |

- `deve_sumir` não muda em nenhum deles.
- `confere-consistencia-rev2c.py` confere que:
  - o conjunto de chaves é exatamente o medido;
  - os valores vigentes batem com o oráculo (SHA-256 a7458558…);
  - aplicando a proposta como sobreposição, a saída estimada aprova no C2 v5 nas duas sessões.
- Outros 9 registros mudam de saída e continuam aprovando: Q04, Q05, Q06, X01, X02, X11 e X13 mascarados, mais
  R10B02 e R26 omitidos, que o oráculo já aceita.
- Nos blocos reais mudam só os mesmos 3 objetos (bloco 2, ids 4, 5 e 7). Os comentários deles documentam regras de
  segurança e não têm segredo; mascarar esses comentários tira contexto da coleta. É escolha já feita em D-R9-COM-1.
- Os supersedes só valem depois de autorização explícita do titular, e só como sobreposição (como na família R30).

## 7. Plano de nova linha de base E1/E4 (A2)

Corrigir a R9 muda o motor r9 (SHA-256 43502ea5…), que está embutido nos 4 blocos e é premissa de vários artefatos.
Inventário das dependências, levantado por busca no repositório:

| artefato | dependência | o que refazer |
|---|---|---|
| pacote H3-b (`bloco1..4.sql`) | contém o motor | gerar R9-PC1, nova revisão do pacote, com novo SHA; rodar os blocos com a fixture antes de declarar pronto (lição da r9) |
| E1: `gera-sombra-e1.py`, `sombra-bloco1..4.sql`, `mede-blocos-e1.py`, `verifica-reproducao-e1.sh`, `RELATORIO-E1.md` | a sombra embute o motor; a E1 provou "saída R9 = R9A publicada nos 4 blocos × on/off" | regenerar a sombra com o R9-PC1; refazer a igualdade com a nova saída de referência (a R9A deixa de ser referência nos campos com comentário); a regressão 1.949 e os 83 casos usam saídas da R9 nos textos com comentário |
| E2: `sombra-e2.sql`, `mede-blocos-e2.py` (CE13), `valida-ref-alin*.py` | anotações dos blocos usam a saída da R9 como candidata | refazer CE13 (tempo dos blocos, agora com o lexer na R9) e as anotações dos campos com comentário |
| ALIN | com a PC-1r, todo candidato com comentário difere do original nos comentários | sem regra nova: `comentario_divergente`, INDETERMINADO, e a E3 omite (S4 já não cobre comentário). Proposta P-ALIN-PC1, que depende de decisão: tratar o marcador PC-1r da mesma espécie e na mesma assinatura (R-ALIN-12'') como igual, o que mantém `comentario_nao_verificavel` (também INDETERMINADO); a classe não muda |
| E3 (desenho) | candidata = saída da R9; contrato G8; §7 | refazer as conferências que usam saídas com comentário; incluir os PA em modo E3 |
| E4 (desenho): `motor_r9_e4.py` (afirma o SHA), D-E4-5 e TP11 ("R9 inalterada"), ablação, pares, equivalência dos 38 passos, residual, lista fechada C-F4 | todo o desenho assume a R9 atual | trocar a premissa por "R9-PC1"; refazer ablação, pares e equivalência só nos campos com comentário (fora deles a PC-1r é identidade: PC1-R2/R7); incluir o marcador novo no C-F4 |
| Revisões 1 e 2 do adendo (`simula-s4-familia.py`, `mede-comentarios-r9.py`) | harness da E4 | ficam como histórico; refazer a S4 só se a família tiver comentário (hoje nenhum dos 6 sql tem) |
| oráculo v4 | 7 expectativas | sobreposição S-PC1-1..7, se autorizada; o arquivo do oráculo não muda |

**Sequência proposta**, cada passo com seu congelamento antes da execução:

1. autorizar os supersedes e a implementação da PC-1r;
2. implementar o R9-PC1;
3. rodar o protocolo do §8;
4. regenerar as sombras da E1 e refazer a reprodução;
5. refazer as medições da E2 que dependem dos blocos;
6. refazer as medições da E4 e trocar a premissa;
7. auditoria independente de cada etapa.

**Fora de dúvida:** campos sem `--` e sem `/*` têm saída idêntica (PC1-R2), o que limita o trabalho de linha de base
aos campos com essas sequências. No oráculo são 19 registros com `--` ou `/*` (16 mudam de saída) e nos blocos 3
objetos (`resultado-pc1r.json`).

## 8. Protocolo de aceitação da R9-PC1 (A3)

Critério: **todos** os itens passam nas sessões on e off, no PostgreSQL 16 local e no **PostgreSQL 17.6 UTF8**
(versão de produção). Qualquer falha bloqueia.

| id | verificação | passa se |
|---|---|---|
| TA-1 | casos PA01–PA30 (46115ce) na etapa `comentarios_pc1` | estado, regra e texto exatos em 30/30 |
| TA-2 | estrutura | para todo campo MASCARADO_PC1 (casos, oráculo, blocos): esqueleto E1 da saída da etapa = esqueleto do original (on e off), mesmos tipos de comentário; a saída final difere da R9 atual só dentro dos spans de comentário, salvo o que o TA-7 listar e justificar |
| TA-3 | segredo | CM01–CM17 (976429c) e os PA com segredo: segredo ausente na saída FINAL, não só na etapa |
| TA-4 | oráculo | C2 v5 nos 935 registros, com a sobreposição S-PC1-1..7: nenhum registro que aprova hoje reprova; os 7 aprovam |
| TA-5 | blocos reais (tpol) | só mudam campos com comentário (hoje bloco 2, ids 4, 5 e 7); todo o resto é byte a byte igual à R9 atual |
| TA-6 | tipos de campo | ao menos um caso aprovado por campo SQL (`definicao`, `qual`, `with_check`, `indexdef`, `column_default`), mais campo não SQL e ACL intactos. Os PA cobrem `definicao`, `qual` e `column_default`; faltam `with_check` e `indexdef`, que entram no congelamento da implementação |
| TA-7 | neutralidade do marcador (H-PC1-A) | para cada campo MASCARADO_PC1: saída da cadeia sobre o texto da PC-1r = saída da R9 atual com os comentários trocados depois; toda diferença é listada; casos dedicados de PK2.8 (marcador de linha seguido de `\|\|` e de `,` na linha seguinte) congelados antes |
| TA-8 | PostgreSQL 17.6 | TA-1 a TA-7 repetidos em 17.6 UTF8; além disso, contar (consulta só de leitura, com autorização) quantas definições de produção têm `--` ou `/*` e quantas cairiam em PC1-R3, R4 ou R5 |
| TA-9 | roteador | modo e motivo de todo campo iguais aos da R9 atual |
| TA-10 | situação e integridade | omitido pela PC-1r: `omitido inteiro`; mascarado: N conta os marcadores de comentário; E4: integridade false em toda saída alterada |
| TA-11 | mutantes da implementação, cada um com matador individual declarado antes | PC-1r antes do roteador (TA-9); sem a leitura off (PA10); sem PC1-R4 (PA07); sem PC1-R5 (PA24); sem PC1-R2 (PA11); mascarar `--` dentro de literal (PA03, PA04); varredura textual em vez de lexer (PA06); omissão ausente no `seguros` (PA08) |
| TA-12 | desempenho | CE13 dos blocos com o lexer na R9 dentro do limite já usado na E2 |

O ambiente local hoje só tem PostgreSQL 16.15; o 17.6 não pôde ser instalado (repositório bloqueado). O TA-8 depende
de ambiente com 17.6.

## 9. Hipóteses pendentes da E3 (exigem código real)

| id | hipótese | como validar |
|---|---|---|
| H-E3-1 | a E3 só troca por marcador o literal com associação EXATA a nome sensível e não mascara inteiro o literal composto da família (C01-sql, D04-sql, T05, T06, T07, R21) | casos de aceitação executáveis no código da E3 |
| H-E3-2 | a E3 reconhece argumentos nomeados (`:=`, `=>`), por exemplo `net.http_post(url := …, headers := …)`, sem classificar `headers :=` como nó OUTRO e sem G9 | casos novos de argumento nomeado (o desenho da E3 não tem nenhum) |
| H-E3-3 (A6) | a E3 **não** interpreta `R9_COBRE` como certificação de proteção integral do campo: ele vale só para os literais contados da cadeia; literal não contado (AL-R2-S01, `sk_live_REAL` visível) e comentário continuam exigindo os demais portões | caso de aceitação da E3 com literal não contado sensível ao lado de cadeia coberta |

As três seguem **hipóteses não provadas**. A simulação S4 da revisão 1 não prova nenhuma delas.

## 10. Rastreabilidade de commits (A9)

- Branch local `auditoria/h3b-r10-e2-adendo-alin`. Revisão 2: 976429c (congelamento), d02ab8b (conteúdo),
  1578d2c (fase 1), 07307ee (fase 2).
- **Fase 1 refeita:** o primeiro commit da fase 1 foi `b423916` e incluía por engano
  `__pycache__/alin_ref2.cpython-313.pyc`, cache do Python gerado por uma importação manual fora da reprodução. O
  arquivo foi removido do índice e do disco, e o commit foi refeito com `--amend` como `1578d2c`. O conteúdo dos demais
  arquivos é idêntico. O log da fase 1 registra o commit de conteúdo `d02ab8b`, e a fase 2 roda sobre `1578d2c`.
- `b423916` não é ancestral de nenhum commit da branch e não foi publicado.
- Esta revisão consolidada: 46115ce (congelamento dos casos de aceitação), commit de conteúdo, fase 1 e fase 2, com os
  hashes nos logs `reproducao-revisao2c-fase*.log`.

## 11. Critérios objetivos para o auditor independente

O auditor deve poder responder SIM ou NÃO a cada item, com a evidência indicada:

1. Os congelamentos (9d1e54d, af6f3f8, 6ae7340, 976429c, 46115ce) estão intactos no head, e cada arquivo de casos é
   anterior ao validador ou modelo que o usa (`git log --format=%ci`).
2. `verifica-revisao2c-e2.sh` em modo estrito, num clone limpo do head, termina sem FALHA.
3. As regras R-ALIN-1 a 18, a R-ALIN-12'' e a precedência estão escritas sem ambiguidade (`ADENDO-E2-ALIN-REV1.md`,
   `ADENDO-E2-ALIN-REV2.md` §4, este §3). As sondas próprias do auditor não produzem falso `R9_COBRE` com
   `alin_ref2.py`.
4. A PC-1r (§4) é inequívoca para todo texto: o auditor consegue prever estado e saída de casos próprios, inclusive em
   modo texto, e nenhum caso dele produz saída com estrutura E1 quebrada.
5. A integração (§5) define ordem, base da cadeia, ramo de omissão, situação e integridade, sem passo omitido.
6. Os 7 supersedes (§6) são necessários e suficientes segundo `resultado-pc1r.json`, e nenhum enfraquece `deve_sumir`.
7. O plano de linha de base (§7) lista toda dependência do SHA 43502ea5 (busca própria do auditor no repositório).
8. O protocolo (§8) tem critério de passa/falha objetivo em cada item e cobre modo sql, modo texto, os 5 tipos de campo
   SQL e o PG 17.6.
9. H-E3-1 a H-E3-3 continuam marcadas como hipóteses e nenhuma simulação é apresentada como execução.
10. Nenhum documento declara a E2 aprovada nem autoriza E3, E4 ou implementação.

## 12. Pontos ainda não resolvidos

- Execução real de qualquer coisa da R9-PC1 (não autorizada).
- PostgreSQL 17.6 indisponível no ambiente (TA-8).
- Medição de comentários em produção (precisa de autorização e acesso, TA-8).
- Decisões pendentes:
  - P-PC1-2: chave `comentarios_mascarados`;
  - P-ALIN-PC1: igualdade do marcador PC-1r no ALIN;
  - autorização dos 7 supersedes;
  - eventual reconhecimento de `$functionx$` como delimitador, que evitaria o S-PC1-7 e exigiria mudar a E1.
- H-PC1-A (neutralidade do marcador na cadeia), a medir no TA-7.
- `with_check` e `indexdef` sem caso PA (TA-6).
- Independência: tudo aqui é do mesmo autor.

## 13. Arquivos desta revisão

Criados (nenhum arquivo anterior foi alterado, exceto `SHA256SUMS`):

- `CONGELAMENTO-REVISAO2C.md`, `casos-aceitacao-pc1.tsv` (46115ce);
- `REVISAO2-CONSOLIDADA.md` (este), `pc1r_ref.py`, `verifica-aceitacao-pc1.py`, `mede-pc1r.py`,
  `confere-consistencia-rev2c.py`, `verifica-revisao2c-e2.sh`, `supersede-pc1-proposto.tsv`;
- resultados `resultado-aceitacao-pc1.tsv`, `resultado-pc1r.tsv`, `resultado-pc1r.json`, logs
  `reproducao-revisao2c-fase1.log` e `reproducao-revisao2c-fase2.log`.

| arquivo | conteúdo | sha256 |
|---|---|---|
| `casos-aceitacao-pc1.tsv` | 30 casos PA, congelados em 46115ce | 75948a28553b6020d386398b7a75aadb0089e1f7d4a0e578c95b25c6c12944f4 |
| `supersede-pc1-proposto.tsv` | 7 supersedes propostos (não aplicados) | 1f9db0c212d103cc3790766283137b4afed3662ef9b81585e41477cf6c5b8d65 |
| `casos-alin-revisao2.tsv` | 36 AL-R2, 976429c (inalterado) | 23c6427ec282063cfebc75e9e7834557460eb85bbf2e6338115a0cbdd5e1040e |
| `casos-comentarios-r9.tsv` | 17 CM, 976429c (inalterado) | 5a0f845f1516d193892b70af245e3dde7fe92aa7348676c2071df3118eabba1f |
| `mutantes-revisao2.tsv` | 37 matadores, 976429c (inalterado) | 31739359ec272170d18ffa07db08b2d279825d4b6c779ce3b2d493b6f48f076d |

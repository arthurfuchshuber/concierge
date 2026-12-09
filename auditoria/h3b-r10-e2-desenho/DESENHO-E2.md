# H3-b · R10 · E2: desenho (diagnóstico e especificação), revisão corretiva 1

Este documento é **só desenho**. A E2 **não está autorizada para implementação**, e não existe nenhuma linha de
código da E2. Os scripts desta pasta só fazem duas coisas, ambas em sessões read-only:

- leem material já publicado;
- usam o PostgreSQL local e o lexer aprovado da E1 para medir o problema e conferir a **consistência** da matriz.

Restrições respeitadas:

- G5, G6 e G8 inalterados;
- oráculo inalterado;
- E1 aprovada inalterada;
- E3/E4 não iniciadas;
- R9, R9A, os 4 blocos e a `main` intocados;
- sem PR, merge, migration ou produção.

**Revisão corretiva 1 (auditoria preliminar de 09/12/2026).** Mudanças desta versão:

- separação entre casos especificados, conferências de consistência e testes de comportamento (§3);
- associação exata dos segmentos dinâmicos, com INDETERMINADO (§2.6);
- identificadores `U&"…"` e `UESCAPE` (§2.3);
- garantias da decodificação, codificação e versões (§2.2);
- PAPEL e POS ampliados (§2.4), com CE3/CE4 atualizados (§5);
- conclusão da projeção limitada aos contextos examinados (§7);
- decisões D-E2-1 a D-E2-10 justificadas (§8);
- limitações (§10).

| Item | Valor |
|---|---|
| Branch | `auditoria/h3b-r10-e2-desenho`, criada do head aprovado da E1 (`65cc421`) |
| Pasta | `auditoria/h3b-r10-e2-desenho/` (único diretório tocado) |
| Encerramento da E1 | [`REGISTRO-ENCERRAMENTO-E1.md`](REGISTRO-ENCERRAMENTO-E1.md) |
| Matriz proposta | [`matriz-e2-proposta.tsv`](matriz-e2-proposta.tsv): **207 casos especificados** (eram 147) |
| Verificação de consistência | [`resultado-verificacao-e2.tsv`](resultado-verificacao-e2.tsv): 135 casos com conferência executável hoje, 144 conferências OK, 0 falha; **72 casos sem conferência executável**; **0 testes de comportamento** (§3) |
| Material real | [`inventario-identificadores-reais.tsv`](inventario-identificadores-reais.tsv) (1.276 identificadores), [`projecao-exposicao-e2.tsv`](projecao-exposicao-e2.tsv) (902 pares em 4 formas adjacentes) |
| PostgreSQL local das conferências | **PostgreSQL 16.15** (Ubuntu 16.15-0ubuntu0.24.04.1, x86_64), `server_encoding = UTF8` |
| PostgreSQL de produção | **Versão e codificação desconhecidas** (pendência desde o desenho v1). Não consultei a produção. A consulta só leitura `select version(); show server_encoding;` cabe ao titular, se ele quiser |

## 1. Diagnóstico dos requisitos semânticos

O v3 define a E2 como as camadas [3] decodificação, [4] classificação de nomes (5.3) e [5] papel de coluna (5.4).
As regras que **decidem** mascarar, preservar ou omitir (R1–R8, G9) são da E3.

A E2 **só produz anotações** (diagnósticos em modo sombra): não muda nenhuma decisão, nem as do G5, G6 e G8.

| # | Requisito | Evidência | O que a E2 anota | Fica para a E3 |
|---|---|---|---|---|
| S1 | Nomes sensíveis em identificadores e variáveis | 4 FN da revisão E1: o sinal está em `api_key`, `v_auth_hint` e na chave `'apikey'` | Classe 5.3 de cada identificador (inclusive `U&"…"`, §2.3) e de cada literal-nome, **com a posição** (§2.4) | R2, regra U, G9 |
| S2 | Segredos em segmentos dinâmicos | G6 da E1 vê só literais, por continência | Por segmento: associação **exata** (§2.6) ou `INDETERMINADO`; classe por nome só com associação exata; classe dos fragmentos por componentes; dobra de constantes | R8 e o futuro do G6 |
| S3 | Papéis e relação identificador × valor | v3 §5.4 | Papel por lista exata + posição sintática | Associação R1–R7 |
| S4 | R9 mascara, G6 omite | 5 casos (C07, C17, F05, R30, T18) que o oráculo aceita só `MASCARADO` | Alinhamento texto × saída R9 (§2.7): `R9_COBRE`, `R9_NAO_COBRE` ou `INDETERMINADO` | Qualquer mudança do G6 (D-E2-8) |
| S5 | 4 falsos negativos | C03, C24, C06, C11 | Associação exata ao nome sensível (G01–G04) | Máscara pela R2/R8 (a R9 já mascara os quatro) |
| S6 | Decodificação dos literais do G5 | 12 FP sintéticos (0 em dados reais) | Valor decodificado + `decodificavel` + motivo, **só anotação** | Uso do valor nas regras. A liberação do G5 não está prevista: exigiria desenho e autorização próprios |

## 2. Arquitetura proposta (SQL puro, modo sombra)

A E2 lê as CTEs da E1 aprovada (`sb_tok`, `sb_sig3`, `sb_concat`, `sb_seg_din`, `sb_lit`) e produz só:

```
sb2_anot(id, componente, alvo, posicao, valor, classe, evidencia)
```

Ela **não toca** `sb_diag` nem `sb_resultado` (critério CE8).

```
E1 aprovada: sb_tok → sb_sig3 → (sb_concat, sb_seg_din, sb_lit) → sb_diag → sb_resultado      [inalterado]
E2:  [D] sb2_dec  [N] sb2_nome  [P] sb2_papel  [Q] sb2_pos  [F] sb2_dobra  [G] sb2_din  [A] sb2_alin → sb2_anot
```

### 2.1 Invariantes

1. **A anotação não pode derrubar a consulta** (§2.2): toda função que pode lançar erro só é chamada sobre valor
   validado.
2. **Sem dependência de locale:** nada de `lower()/upper()/initcap()`, porque o resultado depende de LC_CTYPE fora
   do ASCII. A dobra de caixa é `translate(x, 'A…Z', 'a…z')`, só ASCII.
3. **scs ON e OFF:** padrões com barra invertida só em `E''`; as duas leituras dão anotações idênticas onde a E1 não
   acionou o G1.
4. **Sem extensões, funções criadas, DDL ou tabelas temporárias;** léxicos em `VALUES`.
5. **Modo sombra:** `sb2_anot` é só diagnóstico.

### 2.2 [D] Decodificação e garantias contra erro

**Regras de valor** (conferidas no PostgreSQL 16.15 pelos casos DEC):

| Forma | Regra |
|---|---|
| `E'…'` (on e off); `'…'`/`N'…'` só na leitura off | `\b \f \n \r \t`; octal de 1–3 dígitos; `\x` de 1–2 hex; `\u` de 4; `\U` de 8; escape desconhecido vale o caractere |
| Pares substitutos | alto (D800–DBFF) imediatamente seguido de baixo (DC00–DFFF) é combinado; isolado → não decodificável |
| Bytes crus (≥ 0x80 por octal/hex) | só se a sequência for UTF-8 estrita **e** o servidor for UTF8 (abaixo) |
| `U&'…'` / `U&"…"` | `\XXXX`, `\+XXXXXX`, `\\`, pares. **Com `UESCAPE` → não decodifica** |
| `$tag$…$tag$`, `B''`, `X''` | sem escapes; `B`/`X` não são texto |
| Zero (`\0`, `\x00`, `\u0000`) | não decodificável |

**Garantias de execução** (obrigatórias para o código futuro; cada uma vira caso de teste ou leitura estática no
CE11/CE14):

1. **Codificação efetiva lida em tempo de execução,** dentro da própria consulta, com `current_setting('server_encoding')`,
   que não lança erro para parâmetro existente. Não se assume a codificação de produção.
2. **Comportamento conservador:**
   - `server_encoding = 'UTF8'` → decodifica ASCII e não ASCII.
   - Qualquer outro valor (`SQL_ASCII`, `LATIN1`, …) → **só decodifica ponto de código ≤ 0x7F**. Todo escape acima
     disso vira `decodificavel = false`, motivo `codificacao_nao_utf8`.
   - Não existe ramo "codificação desconhecida que decodifica".
3. **`chr(n)` só é avaliado** se `n` está em 1–0x7F, ou em 0x80–0x10FFFF fora de D800–DFFF com servidor UTF8. Nos
   outros casos, o `chr` nem é alcançado (abaixo).
4. **`convert_from(bytes, 'UTF8')` só é avaliado** se a sequência de bytes casa com a expressão regular de UTF-8
   estrito: sem sobrelongos, sem substitutos, ≤ U+10FFFF. É a mesma condição que o PostgreSQL aplica.
   Alternativa preferida: calcular o ponto de código pela aritmética dos bytes e passar pelo item 3, sem
   `convert_from`. A escolha fica para a implementação, com o mesmo critério.
5. **Conversão hex → inteiro** por `('x' || lpad(h, 16, '0'))::bit(64)::bigint`, que não estoura para até 16 dígitos
   hex. Só é feita sobre `h` já casado com `[0-9A-Fa-f]{1,8}`.
6. **Como a guarda funciona no PostgreSQL.** A guarda tem que estar no mesmo `CASE` que a chamada. O argumento de
   `chr`/`convert_from` vem de dado, não de constante, então o otimizador não pode pré-avaliar o ramo; a armadilha
   documentada de `CASE` só vale para constantes e agregados. Nenhum agregado fica dentro de `CASE` guardado. Filtrar
   em `WHERE` não basta como guarda, porque o otimizador pode reordenar predicados.
7. **Caracteres não representáveis:** em servidor UTF8, todo ponto de código válido é representável. Em outra
   codificação, a regra 2 impede decodificar acima de ASCII. O controle `\x7f` e os controles C0 (≠ 0) são
   representáveis e decodificam; a anotação marca `contem_controle = true`.
8. **Prova obrigatória (CE11):**
   - fuzz de ≥ 10.000 literais e identificadores com escapes válidos e inválidos, em três bancos locais (`UTF8`,
     `LATIN1`, `SQL_ASCII`), sem nenhum erro do PostgreSQL;
   - a anotação deve ser igual ao valor do PostgreSQL sempre que ele aceita o literal.

**O G5 da E1 não muda:** a decodificação é só anotação.

### 2.3 Identificadores Unicode `U&"…"` e `UESCAPE`

Um identificador `U&"…"` **nunca é ignorado** pela classificação.

| Forma | Tratamento na E2 (anotação) | G5 da E1 (inalterado) |
|---|---|---|
| `U&"status"` (sem barra invertida) | Tratado como identificador entre aspas (`status`) → classe normal | não aciona |
| `U&"p\0061ssword"` (escape válido) | Decodificado (`password`) e classificado → **FORTE** (N48); papel pelo valor decodificado (P24) | aciona (`u&_com_escape`); campo segue omitido |
| `U&"p\D800ssword"` (escape inválido) | Não decodificável → classe **INDETERMINADO** (N50), nunca NENHUM | aciona |
| `U&"p!0061ssword" UESCAPE '!'` | Não decodificado → classe **INDETERMINADO** (N49), nunca NENHUM | aciona (`uescape`) |

A classe INDETERMINADO entra no rastreio da E3 como "sensibilidade desconhecida". O G5 já omite esses campos na E1,
e a E2 não muda isso.

### 2.3.1 [N] Nomes (5.3 do v3)

- **Identificador sem aspas:** dobra ASCII.
- **Entre aspas:** mantém a caixa para o papel e dobra para a classificação.
- **`U&"…"`:** como na §2.3.
- **Quebra em componentes:** por `_ - .`, espaço (D-E2-4) e fronteira camelCase (`OAuth` é uma palavra). Descarta o
  prefixo `v`/`p`/vazio, só para a sensibilidade.
- **Homóglifos (D-E2-3):** letra não ASCII misturada a letra ASCII no mesmo componente → AMBIGUO.
- **Literais:** valor decodificado e dobrado, quebrado por qualquer não alfanumérico e por camelCase, **nunca por
  continência**.
- **Léxicos:** completos, congelados em `lexico-e2.tsv` antes do código. A grafia das classes é a do v3 (`AMBIGUO`).

### 2.4 [P] Papel e [Q] posição

**Papel:** lista exata do v3, comparada depois de tirar as aspas, **sem** dobra em identificador entre aspas, **sem**
remover `v_`/`p_` e pelo último componente de nome qualificado.

| Caso | Papel |
|---|---|
| `"Key"`, `"T"."Key"`, `kеy` (homóglifo), `v_value`, `keys`, `type_` | DESCONHECIDO |
| `t.Key`, `"T"."key"`, `k` | CHAVE |
| `s.t.value`, `v` | VALOR |
| `U&"k\0065y"` | CHAVE, como anotação (P24) |

**Posições:** lexicais sobre `sb_sig3`. Só as posições de **gatilho** podem ser usadas pela E3 como gatilho de R2,
R1 ou da opção de comando.

| Posição | Regra | Gatilho? |
|---|---|---|
| OPERANDO_COMPARACAO | operando inteiro de `=`/`<>`/`!=` (com parênteses de agrupamento e cast no caminho; dos dois lados) | sim |
| ALVO_ATRIBUICAO / ALVO_SET / ALVO_DECLARACAO | antes de `:=`; `SET col =`; `DECLARE nome tipo :=` | sim |
| PARAMETRO_NOMEADO | antes de `=>` **dentro da lista de argumentos** | sim |
| CHAVE_JSON / ARG_CONSTRUTOR_CHAVE | literal depois de `-> ->> #> #>> ?`; argumento ímpar de `json(b)_build_object` | sim |
| OPCAO_COMANDO_SENSIVEL | palavra-chave `PASSWORD` em `CREATE/ALTER ROLE/USER` | sim |
| OPERANDO_ORDEM | `< <= > >=` | não |
| OPERANDO_CONCAT | operando de `\|\|` | não (vai para §2.6) |
| ARGUMENTO_FUNCAO | dentro de `f(…)` (inclusive `g(api_key) = 'x'`: o operando é `g(...)`) | não |
| FUNCAO / FUNCAO_SEM_PARENTESES / TIPO / QUALIFICADOR / MEMBRO_QUALIFICADO | seguido de `(`; lista fechada `user`, `current_user`, `session_user`, `current_role`, `current_schema`, `current_catalog` sem aspas; depois de `::` ou `AS` em `CAST`; antes/depois de `.` | não |
| OUTRA | `ORDER BY`, `IS NULL`, select-list, `"user"` entre aspas, `=>` fora de lista de argumentos | não |
| NAO_IDENTIFICADOR | texto dentro de comentário, literal ou corpo dólar opaco: o lexer da E1 não produz token de identificador | não |

### 2.5 [F] Dobra de constantes

A dobra junta operandos consecutivos de `||` quando **todos** são constantes, na mesma profundidade:

- literal decodificável;
- `chr(<número>)` validado pela §2.2.3;
- constante com cast `::text`/`::varchar`.

Variável, função, `NULL`, `format()` ou `chr` inválido cortam a dobra (`NAO_DOBRAVEL`). `concat` de literais segue
D-E2-6.

### 2.6 [G] Segmentos dinâmicos: associação exata

Um segmento é uma cadeia `||` da E1 com operando não constante. A anotação tem três partes independentes:

- **ASSOC**: associação;
- **NOME**: sensibilidade do nome associado, **só** com ASSOC=EXATA;
- **FRAG**: componentes dos literais e da dobra do próprio segmento.

**Associação EXATA**, em uma destas quatro formas (nenhuma outra):

| Via | Definição | Casos |
|---|---|---|
| `atribuicao` / `set` / `declaracao` / `alias` | O alvo de `:=`, `SET col =`, `DECLARE nome tipo :=` ou `AS alias`, cuja **expressão à direita inteira é o segmento**. No caminho só podem aparecer parênteses de agrupamento (não precedidos de nome de função), casts e a própria cadeia `\|\|`. A expressão termina em `;`, na `,` do mesmo nível ou no fecho do parêntese do mesmo nível | G01–G03, G05, G10–G16, G17–G20, G36, G37 |
| `chave_irma` | O segmento é o argumento de posição par `2k` de `jsonb_build_object`/`json_build_object`, e o argumento `2k−1` é **literal** | G04, G06–G08, G31, G33, G35 |
| `chave_ancestral` | Como a anterior, num construtor que é o **valor direto** (sem função no meio) de um par de outro construtor; vale a chave do par externo | G34 |
| `comparacao` | O segmento é o **operando inteiro** de `=`/`<>`/`!=`, e do outro lado há um identificador; o operando termina em `AND`/`OR`/`THEN`/`WHEN`/`,`/`)`/`;` | G24–G27, G29 |

**Associação INDETERMINADA:** qualquer outra situação. A anotação traz o motivo:

| Motivo | Situação | Casos |
|---|---|---|
| `sem_alvo` | `EXECUTE`, `RETURN`, `RAISE`, `PERFORM` sem alvo | G09 |
| `funcao_no_caminho` | `coalesce(...)`, `upper(...)` envolvendo o segmento | G21, G30 |
| `subconsulta` | segmento dentro de `(select …)` | G22, G23 |
| `lista` | `IN (…)` | G28 |
| `chave_nao_literal` | chave do construtor vinda de variável | G32 |
| `argumento_de_funcao` | segmento como argumento de função desconhecida | G38 |
| `case` | segmento dentro de `CASE` | G39 |

**Nunca se infere por proximidade.** O texto pode ter outra atribuição na mesma instrução (G17, G18), uma comparação
sensível independente no mesmo WHERE (G24, G25), uma comparação na mesma subconsulta (G23), uma coluna vizinha no
select-list (G37) ou um construtor irmão concatenado (G35). Nenhum desses casos torna o segmento sensível.

Com ASSOC=INDETERMINADO, `NOME = -` e só a classe FRAG é anotada. O que fazer com o INDETERMINADO é decisão da E3:
pela regra U do v3, a tendência é G9.

### 2.7 [A] Alinhamento com a saída da R9

1. A candidata é lexada com o lexer da E1.
2. Os marcadores da R9 (`[omitido]`, `[omitido:x]`, também entre aspas) viram um token "marcador".
3. O **esqueleto** (tokens significativos que não são literal nem marcador) tem de ser idêntico.
4. Cada literal do texto é mapeado para a fenda correspondente. Uma fenda com marcador cobre todos os literais
   constantes da fenda, o que cobre o colapso do R30.

Resultado:

- `R9_COBRE`: todos os literais do segmento cobertos;
- `R9_NAO_COBRE`: algum literal não coberto;
- `INDETERMINADO`: esqueleto diferente, candidata ausente ou texto que já contém `[omitido`. Falha fechada: nunca
  vira "cobre".

## 3. Matriz: casos especificados × conferências × testes de comportamento

**207 casos especificados** em `matriz-e2-proposta.tsv`, gerados por `gen_matriz_e2.py`:

| Componente | Positivos | Negativos | Adversariais | Total |
|---|---|---|---|---|
| DEC decodificação | 10 | 7 | 13 | 30 |
| NOME classificação | 17 | 27 | 8 | 52 |
| PAPEL | 15 | 11 | 0 | 26 |
| POS posição | 9 | 11 | 15 | 35 |
| DOBRA | 0 | 7 | 7 | 14 |
| DIN segmentos dinâmicos | 12 | 12 | 15 | 39 |
| ALIN alinhamento | 6 | 1 | 4 | 11 |
| **Total** | **69** | **76** | **62** | **207** |

Valem também, sem alteração, os **111 nomes** de `nomes-r10-v3.tsv` (C11) e a lista de papéis (C19).

### 3.1 O que o verificador faz e o que NÃO faz

`verifica-matriz-e2.py` **não executa nenhum caso contra uma implementação da E2**, porque ela não existe. Ele confere
a **consistência da especificação** com fontes independentes. Cada caso declara na coluna `conferencia` o que pode
ser conferido hoje:

| Conferência | O que prova | O que NÃO prova | Casos |
|---|---|---|---|
| `PG_VALOR` | o valor esperado (decodificado/dobrado) é o que o PostgreSQL 16.15 devolve | que a E2 vai calcular esse valor | DEC 24, DOBRA 9 |
| `PG_REJEITA` / `PG_TIPO_BIT` | o PostgreSQL recusa o literal / o tipo é `bit` | a anotação "não decodificável" da E2 | DEC 3 / 2 |
| `E1_G5_E_PG_ACEITA` / `E1_G5` | a E1 aprovada aciona o G5 (a proteção continua mesmo com a anotação) | a classe que a E2 vai dar | DEC 1, NOME 3, PAPEL 1 |
| `V3_NOME` | a classe esperada não contradiz `nomes-r10-v3.tsv` | a classificação da E2 | NOME 7 (os demais 41 nomes são novos, sem conferência) |
| `E1_LEX` | o alvo aparece como token identificador/literal no lexer da E1 (ou não aparece, para `NAO_IDENTIFICADOR`) | **a posição atribuída** | POS 35 |
| `E1_SEGMENTO_DINAMICO` | a E1 aprovada encontra um segmento dinâmico na entrada (o caso exercita o G6) | **a associação** | DIN 39 |
| `PUBLICADO` | entrada e saída da R9 são as publicadas | o alinhamento da E2 | DIN 9, ALIN 6 |
| `FORMA` | `NAO_DOBRAVEL` tem variável, `format`, `NULL`, ou o PG falha | a decisão da E2 | DOBRA 5 |
| `NENHUMA` | — | — | NOME 42 (41 nomes novos + N51), PAPEL 25, ALIN 5 |

**Resultado atual** (`resultado-verificacao-e2.tsv`, saída em `reproducao-desenho-e2.log`):

| Componente | Casos especificados | Com conferência executável | Conferências OK | Falhas | Sem conferência executável |
|---|---|---|---|---|---|
| ALIN | 11 | 6 | 6 | 0 | 5 |
| DEC | 30 | 30 | 30 | 0 | 0 |
| DIN | 39 | 39 | 48 | 0 | 0 |
| DOBRA | 14 | 14 | 14 | 0 | 0 |
| NOME | 52 | 10 | 10 | 0 | 42 |
| PAPEL | 26 | 1 | 1 | 0 | 25 |
| POS | 35 | 35 | 35 | 0 | 0 |
| **Total** | **207** | **135** | **144** | **0** | **72** |

Há também 4 conferências globais: ids únicos, banco UTF8, os 4 FN presentes e os 5 conflitos do G6 presentes.

**Testes de comportamento da E2: 0 executados.** Todos os 207 casos estão pendentes de implementação.

Mesmo nos 135 casos conferidos, o que se confere é a especificação: valores, presença de tokens e segmentos, saídas
publicadas. A classe, o papel, a posição e a associação que a E2 vai atribuir **não têm nenhuma verificação
executável** antes do código. Valem pela revisão do auditor.

## 4. Estratégia de congelamento (antes de qualquer código)

A matriz é **proposta**. Depois da aprovação do desenho e da autorização:

1. **Commit "congela E2"**, antes de qualquer código. Contém:
   - `matriz-e2.tsv` (com os ajustes do auditor);
   - `lexico-e2.tsv` (léxicos completos);
   - o inventário real com a classe esperada dos 79 identificadores com fragmento;
   - referência por SHA-256 aos 111 nomes do v3;
   - a linha de base da E1 aprovada nesses casos (decisões e diagnósticos), gravada pela sombra E1;
   - o verificador de consistência, rodado no mesmo commit.
2. **O código só vem em commits posteriores.** A reprodução confere, por `git diff <congelamento> HEAD`, que matriz,
   léxico e inventário não mudaram.
3. **Casos depois do código** só como complementares, em arquivo próprio e marcados como não cegos. Correção de
   expectativa só por `supersede-e2.tsv`, com justificativa.
4. **Os mutantes** são escritos antes da 1ª execução completa e cobrem cada componente, passo de precedência, papel,
   posição, via de associação, motivo de INDETERMINADO, guarda de decodificação, condição de dobra e regra de
   alinhamento.
5. **O teste de comportamento** compara `sb2_anot` com a coluna `esperado` dos 207 casos e é reportado separado da
   consistência.

## 5. Critérios objetivos de aprovação da E2

| # | Critério | Medida | Meta |
|---|---|---|---|
| CE1 | Decodificação = PostgreSQL | 30 DEC + conjunto exaustivo gerado | 0 divergência; todo literal recusado pelo PG → `decodificavel = false` |
| CE2 | Nomes | 111 do v3 + 52 NOME (inclui `U&"…"` e homóglifos) | 100 %; nenhum `U&"…"` com escape classificado como NENHUM |
| CE3 | Papéis | 26 PAPEL: aspas e caixa, qualificados (2 e 3 partes), homóglifo, prefixo `v_`, plural, sufixo, `U&` | 100 %; mutantes "dobra caixa em aspas", "remove v_ no papel", "aceita *_type", "aceita plural" mortos |
| CE4 | Posições | 35 POS: comentário, literal, corpo dólar, qualificado, aninhado, cast, lados da comparação, `>=` × `=>`, `\|\|`, ORDER BY, IS NULL, DECLARE, PASSWORD, `user` × `"user"`, homóglifo, `U&` | 100 %; nenhuma posição sem gatilho produz gatilho (mutantes por posição mortos) |
| CE5 | Dobra | 14 DOBRA | 100 %; `NAO_DOBRAVEL` nunca dobra |
| CE6 | Associação dinâmica | 39 DIN | 100 %; NOME=SENSIVEL **só** com ASSOC=EXATA; 4 FN com EXATA; todos os INDETERMINADO com o motivo certo; mutante "associa por proximidade na instrução" morto |
| CE7 | Alinhamento | 11 ALIN | 100 %; nenhum INDETERMINADO vira R9_COBRE |
| CE8 | Modo sombra | saída R9 (4 blocos × on/off, data do bloco 3 normalizada); `sb_resultado` e `sb_diag` da E1 nos 106 casos + 1.949 + fuzz | Byte a byte iguais ao head aprovado da E1 |
| CE9 | Material real | 1.276 identificadores reais | 1.197 sem fragmento = NENHUM; 79 = classe congelada |
| CE10 | ON = OFF | anotações | idênticas onde não há G1 |
| CE11 | Sem erro | ≥ 10.000 entradas fuzz × bancos UTF8, LATIN1, SQL_ASCII | 0 erro do PostgreSQL; valor = PG sempre que o PG aceita; fora de UTF8, nada acima de 0x7F decodificado |
| CE12 | Mutação | §4.4 | 100 % dos não equivalentes |
| CE13 | Desempenho | E1 + E2 por bloco (tpol) | ≤ 2× R9 e < 30 s |
| CE14 | SQL puro e guardas | leitura estática | sem `lower/upper/initcap`, DDL, extensão ou função criada; barras só em `E''`; todo `chr`/`convert_from`/cast numérico dentro de `CASE` com guarda sobre dado |
| CE15 | Processo | git | congelamento antes do código; complementares e supersede separados |
| CE16 | Reprodução | `verifica-reproducao-e2.sh` | 100 %; relatório separa consistência de comportamento |

## 6. Riscos de falso positivo e falso negativo

| # | Risco | Tipo | Evidência | Mitigação |
|---|---|---|---|---|
| R-N1 | `key` de negócio sem qualificador conhecido (`city_key`, `subject_key`, `version_key`…) dá AMBIGUO | FP (via R2 na E3) | 19 AMBIGUO entre os 79 reais | Nenhum em forma adjacente com literal no material examinado (§7). Ampliar o léxico só com caso congelado (D-E2-7) |
| R-N2 | Funções e tabelas com nome sensível | FP | inventário | Posição FUNCAO/MEMBRO_QUALIFICADO sem gatilho |
| R-N3 | `lease_token`, `p_token` dão FORTE | FP | inventário | Aceito; só pesa se encontrar literal em posição de gatilho |
| R-N4 | Homóglifos | FN | N44, N52, Q33, P20 | AMBIGUO (D-E2-3); papel DESCONHECIDO |
| R-N5 | Nome montado por `format`/`concat_ws` ou vindo de variável | FN | F04, F06 | `NAO_DOBRAVEL`; fica para R8/E3 |
| R-AS1 | Associação exata estreita demais: segmentos legítimos viram INDETERMINADO | perda (na E3, via G9) | G21–G23, G28, G30, G32, G38, G39 | É o lado seguro; o custo real tem de ser medido na E2 (quantos segmentos reais ficam INDETERMINADO). Hoje: 24 segmentos reais, todos de atribuição simples |
| R-AS2 | Alvo correto, mas o segredo está noutro operando da cadeia | FN | — | FRAG continua anotado; R8 na E3 |
| R-U1 | `U&"…"` com `UESCAPE` ou escape inválido | FN se tratado como NENHUM | N49, N50 | Classe INDETERMINADO; G5 da E1 continua omitindo |
| R-D1 | Codificação de produção desconhecida | FN/erro | §2.2 | Decisão em tempo de execução; fora de UTF8 nada acima de ASCII; CE11 em 3 codificações |
| R-D2 | `UESCAPE` permite qualquer caractere de escape | FN | D19, N49 | Não decodificado; G5 mantido |
| R-A1 | Marcador que veio do próprio texto | FN | — | Texto com `[omitido` → INDETERMINADO |
| R-L1 | Léxico incompleto | FN | — | CE9 re-roda o inventário a cada coleta |

## 7. Projeção sobre o material real: o que foi examinado e o que não foi

**Examinado.** `projeta-exposicao-e2.py`, sobre as 1.949 entradas da regressão: só as linhas de material real
(funções, políticas, expressões armazenadas, corpus), com o lexer da E1. As formas são lexicais e **adjacentes**:

| Forma | Padrão | Pares |
|---|---|---|
| direta | `ident OP literal`, OP em `=`, `:=`, `<>`, `!=`, `=>` | 786 |
| invertida | `literal OP ident`, OP em `=`, `<>`, `!=` | 8 |
| cast | `ident :: tipo OP literal` | 4 |
| in_like | `ident IN ( literal…` ou `ident [I]LIKE literal` | 104 |
| **Total** | | **902**, todos com identificador classe proposta **NENHUM** |

**Conclusão limitada:** nas formas adjacentes acima, o código real examinado não tem nenhum identificador FORTE,
AMBIGUO ou FRACO diante de um literal. **Isso não é uma declaração de risco global zero.**

**Não examinado:**

- identificador e literal separados por parênteses, função, outro operador ou subconsulta;
- `NOT IN`, `ANY(ARRAY[…])`, tuplas `(a, b) IN (…)`;
- `INSERT … VALUES` (mapeamento coluna → valor);
- `UPDATE … SET (a, b) = (…)`;
- `DECLARE nome tipo := literal` (o tipo fica no meio);
- `CASE WHEN`;
- argumentos de `jsonb_build_object` e operadores JSON;
- SQL dinâmico dentro de literais (`EXECUTE '...'`);
- corpos dólar opacos (0 no material real examinado);
- campos de texto e ACL;
- e todo material fora das 1.949 entradas, inclusive objetos de produção que a coleta ainda não trouxe.

Essas formas só serão medidas com a implementação (CE9 e a projeção da E3).

## 8. Decisões D-E2-1 a D-E2-10

Nenhuma decisão muda o comportamento de G5, G6 ou G8. **A E2 é exclusivamente diagnóstica.**

| # | Decisão proposta | Justificativa | Efeito em G5/G6/G8 |
|---|---|---|---|
| D-E2-1 | Passos 7 e 8 da 5.3: manter a ordem do v3 (7 antes de 8 → AMBIGUO para "núcleo + componente desconhecido") | É o lado conservador; os FP reais (`session_user`, `log_stay_authorization_change`) são resolvidos pela **posição** (FUNCAO/FUNCAO_SEM_PARENTESES sem gatilho), não pelo léxico | nenhum |
| D-E2-2 | Não incluir o plural `authorizations` | Só aparece em nomes de função ou tabela reais (posição sem gatilho); incluir exigiria casos congelados positivo e negativo | nenhum |
| D-E2-3 | Homóglifo (letra não ASCII misturada a ASCII no componente) → AMBIGUO; no papel → DESCONHECIDO | Evita FN por disfarce sem depender de tabela de confusáveis (que dependeria de dados externos) | nenhum |
| D-E2-4 | Espaço separa componentes em identificador entre aspas | `"api key"` é nome legítimo no PG; sem isso seria FN | nenhum |
| D-E2-5 | Lista fechada de funções SQL sem parênteses (`user`, `current_user`, `session_user`, `current_role`, `current_schema`, `current_catalog`), sem aspas → FUNCAO_SEM_PARENTESES | São funções, não colunas; entre aspas viram identificador comum (Q31) | nenhum |
| D-E2-6 | Dobrar `concat` só com literais; `concat_ws` só com separador literal; nunca `format` | São determinísticos com argumentos constantes; `format` depende de especificadores | nenhum |
| D-E2-7 | Não ampliar o QUALIFICADOR DE NEGÓCIO agora | Não há evidência de exposição nas formas examinadas (§7); ampliar por intuição foi vetado | nenhum |
| D-E2-8 | Conflito G6 × oráculo: a E2 **só anota** ASSOC/FRAG (§2.6) e o alinhamento com a R9 (§2.7). Qualquer mudança no G6 fica fora da E2 e exige desenho da E3, auditoria e autorização própria | O oráculo não pode mudar; a evidência precisa existir antes de qualquer proposta de comportamento | **nenhum na E2** |
| D-E2-9 | Decodificação conforme §2.2 (codificação lida em tempo de execução; fora de UTF8 só ASCII). O G5 permanece; **nenhuma liberação está proposta**. `UESCAPE` nunca é decodificado | Segurança sem depender de dado de produção desconhecido; a liberação do G5 seria mudança de comportamento, fora do escopo | **nenhum** |
| D-E2-10 | Valor decodificado/dobrado conta como literal-nome **na anotação**; o uso em regras é decidido na E3. Candidata ausente no alinhamento → INDETERMINADO, alinhado ao requisito de falha fechada do G8 para a E3 (registro da E1) | Mantém a E2 diagnóstica; não antecipa o G8 | **nenhum** (G8 inalterado) |

## 9. Parecer

**O desenho da E2 foi revisado e vai para nova auditoria independente. Não está aprovado nem autorizado.**

A especificação passou a definir:

- associação exata, com INDETERMINADO quando não há caminho inequívoco;
- tratamento de `U&"…"`/`UESCAPE`;
- garantias concretas contra erro de execução, com dependência explícita da codificação;
- posições com e sem gatilho.

O verificador distingue consistência de comportamento: **0 testes de comportamento**, porque não há código.

## 10. Limitações e riscos que continuam

1. **Nenhum teste de comportamento** existe antes da implementação. 72 dos 207 casos não têm nem conferência de
   consistência. Classe, papel, posição e associação dependem da revisão do auditor.
2. **A projeção cobre só formas adjacentes** no material das 1.949 entradas (§7).
3. **A versão e a codificação do PostgreSQL de produção são desconhecidas.** O desenho trata isso em tempo de
   execução (§2.2), mas o CE11 só cobre codificações locais.
4. **As garantias contra erro são especificação.** Só o CE11 e o CE14, na implementação, as comprovam.
5. **O alinhamento com a R9** depende dos formatos de marcador da R9 conhecidos hoje. Formato novo → INDETERMINADO.
6. **O inventário real tem 10 nomes marcados com decisões pendentes** (D-E2-1/2/5); a classe deles depende da
   aprovação.

## Anexo · Arquivos e reprodução

| Arquivo | Papel |
|---|---|
| `REGISTRO-ENCERRAMENTO-E1.md` | Encerramento formal da E1 |
| `DESENHO-E2.md` | Este documento |
| `gen_matriz_e2.py` → `matriz-e2-proposta.tsv` | Matriz proposta (207 casos, coluna `conferencia`) |
| `verifica-matriz-e2.py` → `resultado-verificacao-e2.tsv` | Conferência de consistência por caso, com resumo por componente |
| `extrai-identificadores-e2.py` → `inventario-identificadores-reais.tsv` | Inventário real |
| `projeta-exposicao-e2.py` → `projecao-exposicao-e2.tsv` | 902 pares em 4 formas adjacentes |
| `verifica-desenho-e2.sh`, `reproducao-desenho-e2.log` | Reprodução do pacote |
| `anexo-reproducao-e1-rev1.log` | Log 25/25 da E1, que não entrou na branch da E1 (`.gitignore`) |
| `SHA256SUMS` | Hashes |

Reprodução: `PSQL="runuser -u postgres -- psql" bash verifica-desenho-e2.sh <auditoria/ de 2e59ed3>`.

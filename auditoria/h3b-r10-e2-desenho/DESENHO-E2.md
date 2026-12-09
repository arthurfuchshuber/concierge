# H3-b · R10 · E2: desenho (diagnóstico e especificação), revisão corretiva 4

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

**Revisão corretiva 4 (auditoria independente de 09/12/2026, sobre o head `c9e755a`).** Mudanças desta versão:

| Item da auditoria | O que mudou | Onde |
|---|---|---|
| 1. Fronteira do prefixo `U&` | Na revisão 3, bastavam os 2 caracteres `U&` antes da aspa para ler uma string Unicode, sem conferir se `U&` começava um token. Assim, `xU&'a\'` (identificador `xU`, operador `&`, literal comum) era lido como Unicode: a barra deixava de escapar a aspa, e a divisão saía errada sem aviso. Agora um prefixo (`U&`, `E`, `B`, `X`) só vale se o caractere anterior não é de identificador. Colado a dígito ou `$`, a leitura depende da versão do PostgreSQL e vira `NaoSuportado`. O texto também passa a ser lido duas vezes, com `standard_conforming_strings` on e off. A leitura que o PostgreSQL recusa (`U&'…'` com off) é descartada. Se as leituras válidas divergem, ou se alguma não é suportada, o resultado é `NaoSuportado` | §3.1, `verifica-matriz-e2.py` (`_prefixo`, `_varre`, `instrucoes`) |
| 2. Testes | 36 autotestes novos do scanner (27 de divisão, 7 de pareamento, 2 que demonstram a lacuna da revisão 3) e 17 confirmações no PostgreSQL 16.15 local, com scs on e off | §3.1 |

**Revisão corretiva 3 (histórico, sobre o head `d650ed5`).** Mudanças daquela versão:

| Item da auditoria | O que mudou | Onde |
|---|---|---|
| 1. Divergência da reprodução | O log publicado em `d650ed5` só tinha a execução que o gerou (10/10, rastreabilidade N/A). A reexecução real em `d650ed5` (12/12, rastreabilidade executada e aprovada) foi registrada no commit de evidência `fd714a2`, sem mudar conteúdo. O protocolo passou a ter duas fases, as duas no log, e o modo estrito é o padrão do script | Anexo, `verifica-desenho-e2.sh` |
| 2. Scanner de instruções do PUBLICADO | `instrucoes()` virou um scanner lexical: `""` duplicado, `--`, `/* */` aninhado, tag dólar com dígitos, `E''`, `$1` e `a$b$`. O que ele não reconhece com segurança (construção não terminada, barra invertida em literal comum, `;` dentro de parênteses, `BEGIN ATOMIC`) lança `NaoSuportado`, e o pareamento vira `SEM_CONFERENCIA`. São 38 autotestes novos | §3.1, `verifica-matriz-e2.py` |
| 3. `NULL` em `concat_ws` | Regra única: dobra exige argumentos constantes **e** resultado não `NULL`. Resultado `NULL` → `NAO_DOBRAVEL(resultado_nulo)`. Resultado vazio dobra para `''`, sem nome. Há 8 casos novos (F45–F52) | §2.5.1, D-E2-6 |

**Revisão corretiva 2 (histórico; números da época, `d650ed5`).** Mudanças daquela versão:

| Item da auditoria | O que mudou | Onde |
|---|---|---|
| 1. Conferência PUBLICADO | Par exato entrada × saída **no mesmo registro publicado** (origem `id#grupo`), instrução por instrução; sem busca global por substring; sem par inequívoco → `SEM_CONFERENCIA`. Nova conferência `PUBLICADO_DIVERGE`, 6 casos ALIN que usam saída de **outra** entrada, 18 autotestes do pareamento e um cruzamento com 6.382 saídas de outros registros (0 aprovadas; a regra da revisão 1 aprovaria 6.286) | §3.1, `verifica-matriz-e2.py`, A08–A09, A12–A16 |
| 2. Números de NOME | A tabela de totais deixou de ser escrita à mão: `tabela-conferencias-e2.md` é gerada pelo verificador e embutida aqui; a reprodução confere que a cópia embutida é idêntica | §3 |
| 3. PAPEL adversarial | 26 casos adversariais (P27–P52) e conferência executável `LISTA_V3` contra a lista exata do v3; lista do v3 inalterada | §2.4, CE3 |
| 4. Homóglifos | D-E2-3 revista: acento latino legítimo é classificado pelo esqueleto; a política conservadora (AMBIGUO) vale só para o que não decompõe em ASCII + marca. 19 casos novos quantificam acertos e FP; conferência `PG_ESQUELETO` | §2.3.1, D-E2-3, N53–N71 |
| 5. `concat`/`concat_ws` | Contrato fechado (§2.5.1): todos os argumentos constantes, `NULL` pela semântica do PG, casts permitidos, formas não dobradas e motivos de `NAO_DOBRAVEL`. 30 casos DOBRA novos e 3 DIN. **Achado:** a E1 aprovada não vê `concat`/`concat_ws` com variável como segmento dinâmico (R-C1) | §2.5.1, D-E2-6, F15–F44, G40–G42 |
| 6. Rastreabilidade da reprodução | O log registra o commit do conteúdo verificado e o SHA-256 de cada arquivo verificado; o commit seguinte só acrescenta o log e o `SHA256SUMS`, e o `verifica-desenho-e2.sh` confere isso | Anexo |

| Item | Valor |
|---|---|
| Branch | `auditoria/h3b-r10-e2-desenho`, criada do head aprovado da E1 (`65cc421`) |
| Pasta | `auditoria/h3b-r10-e2-desenho/` (único diretório tocado) |
| Encerramento da E1 | [`REGISTRO-ENCERRAMENTO-E1.md`](REGISTRO-ENCERRAMENTO-E1.md) |
| Matriz proposta | [`matriz-e2-proposta.tsv`](matriz-e2-proposta.tsv): **298 casos especificados** (290 na revisão 2, 207 na revisão 1 e 147 no primeiro desenho) |
| Verificação de consistência | [`resultado-verificacao-e2.tsv`](resultado-verificacao-e2.tsv) e [`tabela-conferencias-e2.md`](tabela-conferencias-e2.md): 256 casos com conferência executável hoje, 265 conferências OK, 0 falha; **42 casos sem conferência executável**; 116 conferências globais OK (18 autotestes do pareamento, 38 do scanner da revisão 3, 36 do scanner da revisão 4, 17 confirmações no PostgreSQL com scs on/off, 2 de cruzamento e 5 de presença); **0 testes de comportamento** (§3) |
| Material real | [`inventario-identificadores-reais.tsv`](inventario-identificadores-reais.tsv) (1.276 identificadores, nenhum com caractere não ASCII), [`projecao-exposicao-e2.tsv`](projecao-exposicao-e2.tsv) (902 pares em 4 formas adjacentes) |
| PostgreSQL local das conferências | **PostgreSQL 16.15** (Ubuntu 16.15-0ubuntu0.24.04.1, x86_64), `server_encoding = UTF8` |
| PostgreSQL de produção | **Versão e codificação desconhecidas** (pendência desde o desenho v1). Não consultei a produção. A consulta só leitura `select version(); show server_encoding;` cabe ao titular, se ele quiser. A §2.3.1 passou a depender dela (`normalize` existe a partir do PostgreSQL 13) |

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

### 2.3.1 [N] Nomes (5.3 do v3) e caracteres não ASCII

- **Identificador sem aspas:** dobra ASCII.
- **Entre aspas:** mantém a caixa para o papel e dobra para a classificação.
- **`U&"…"`:** como na §2.3.
- **Quebra em componentes:** por `_ - .`, espaço (D-E2-4) e fronteira camelCase (`OAuth` é uma palavra). Descarta o
  prefixo `v`/`p`/vazio, só para a sensibilidade.
- **Literais:** valor decodificado e dobrado, quebrado por qualquer não alfanumérico e por camelCase, **nunca por
  continência**.
- **Léxicos:** completos, congelados em `lexico-e2.tsv` antes do código. A grafia das classes é a do v3 (`AMBIGUO`).

**Caracteres não ASCII (D-E2-3, revista).** A revisão 1 dava AMBIGUO a todo componente que misturasse letra ASCII e
não ASCII. Isso pegava também nomes legítimos com acento, como `autenticação_token`. A regra agora separa três casos,
sem tabela de confusáveis e sem dependência externa. O único insumo é a decomposição canônica (NFD) do próprio
PostgreSQL:

1. **Esqueleto.** `esq = regexp_replace(normalize(nome, NFD), E'([A-Za-z])[\\u0300-\\u036F]+', E'\\1', 'g')`: decompõe
   e tira as marcas combinantes (U+0300–U+036F) que vêm depois de uma letra ASCII. A conferência `PG_ESQUELETO`
   calcula esse valor no PostgreSQL 16.15 para cada caso.
2. **Acento latino legítimo** (`esq` só tem ASCII): o nome é classificado **pelo esqueleto**, com as regras normais
   da 5.3, e **não** vira AMBIGUO.
   - `autenticação_token` → `autenticacao_token` → FORTE (N53).
   - `configuração`, `descrição_curta`, `nome_usuário`, `café_status` → NENHUM (N54–N57). Na revisão 1, os quatro
     davam AMBIGUO, ou seja, FP.
   - O mesmo mecanismo desfaz o disfarce por diacrítico: `pàssword`, `pa`+U+0307+`ssword` → `password` → FORTE
     (N59, N60); `äpi_key` → `api_key` (N61).
3. **Qualquer outro caractere fora do ASCII** (`esq` ainda tem não ASCII) → **AMBIGUO**. Isto é uma **política
   conservadora de caracteres**, não uma detecção específica de homóglifos. Ela alcança:
   - homóglifos de outro alfabeto: `pаssword` com а cirílico (N44), `api_kеy` (N52), `αpi_key` grego (N65);
   - confusáveis de script inteiro: `кеу`, todo em cirílico, parece `key` (N63);
   - largura total `ｐａｓｓｗｏｒｄ` (N66) e a ligadura `ﬁ` (N62), que só a NFKD converteria;
   - caracteres invisíveis de formatação: U+200B (N67);
   - **e também nomes legítimos** que geram FP. São letras latinas que não decompõem: `größe`, `straße_id` (ß),
     `øre_valor` (ø), `ınput_tokens` (ı, que daria FRACO e vira AMBIGUO) (N68–N71). Também nomes inteiros em outro
     alfabeto, como `пароль` (N64).

**Impacto quantificado.** No material real, nenhum dos 1.276 identificadores tem caractere não ASCII, então o FP
medido é 0. O FP potencial está nos 5 casos N64 e N68–N71, deixados de propósito na matriz como `FP DA POLÍTICA`.
Contra a regra da revisão 1, a nova regra deixa de dar AMBIGUO a 5 nomes legítimos com acento (N53–N57) e passa a dar
FORTE a 3 disfarces por diacrítico (N59–N61).

**Por que não uma regra mais estreita.** Separar "latino legítimo" de "confusável" para letras como ß, ø e ı, ou
para nomes inteiros em cirílico, exigiria uma tabela de confusáveis (UTS #39). Isso é dado externo e não auditado
aqui. Sem ela, o lado seguro é AMBIGUO, que na E3 leva a mascarar ou omitir, nunca a liberar.

**Guardas de execução da regra:**

- `normalize(…, NFD)` exige `server_encoding = UTF8` e PostgreSQL ≥ 13.
- **Codificação diferente de UTF8**, lida em tempo de execução: `normalize` não é chamado, e todo nome com byte não
  ASCII → AMBIGUO.
- **PostgreSQL < 13:** a função não existe, e a referência a ela falharia já na análise da consulta. Uma guarda em
  `CASE` não resolve isso. A versão de produção tem de ser conhecida **antes da implementação**. Se for < 13, o
  código não referencia `normalize`, e vale só o ramo conservador.
- **Papel:** **não** usa o esqueleto (§2.4).

**Limitação de idioma (R-N6).** O léxico do v3 é inglês. `senha` (N58) é NENHUM antes e depois desta revisão.
Ampliar o léxico para outros idiomas é proposta separada, não feita aqui (D-E2-7).

### 2.4 [P] Papel e [Q] posição

**Papel:** a lista exata do v3 (§5.4 do `DESENHO-R10-v3.md`) **não muda**: CHAVE, VALOR e CLASSIFICADOR são os
nomes listados lá, e qualquer outro nome é DESCONHECIDO. Nenhum classificador novo foi incluído. A comparação usa:

- o **último componente** de um nome qualificado (2 ou 3 partes);
- as aspas retiradas, **sem** dobra de caixa em identificador entre aspas e **com** dobra ASCII sem aspas;
- **sem** remover `v_`/`p_`;
- **sem** o esqueleto da §2.3.1: um acento ou homóglifo nunca faz um nome entrar na lista;
- **sem** busca de fragmento: `key`, `value` ou `type` dentro de um nome maior não dão papel;
- `U&"…"` sem barra invertida igual a `"…"`. Com escape válido, papel pelo valor decodificado, só como anotação
  (G5 continua). Com `UESCAPE` ou escape inválido, papel **INDETERMINADO**, nunca CHAVE/VALOR/CLASSIFICADOR.

O papel é conservador nos dois sentidos. Dar CHAVE ou CLASSIFICADOR a mais pode **preservar** literal na E3. Por
isso, nenhuma regra de normalização amplia a lista. Os nomes sensíveis continuam sendo pegos pela classe (§2.3.1),
que prevalece sobre o papel (invariante 1 da 5.4).

| Caso (adversariais em **negrito**) | Papel |
|---|---|
| `"Key"`, `"T"."Key"`, `kеy`, `v_value`, `keys`, `type_`, **`U&"Key"`, `"kеy"`, `"vаlue"`, `"ｋｅｙ"`, `"public"."Value"`, `key.t`, `s.value.x`, `t."key "`, `"KEY"`, `"Kind"`, `kéy`, `válue`, `valor`, `keyword`, `monkey`, `key_value`, `value_type`, `prototype`, `entity_types`, `typed_value`** | DESCONHECIDO |
| `t.Key`, `"T"."key"`, `k`, **`U&"key"`, `s."T".key`** | CHAVE |
| `s.t.value`, `v` | VALOR |
| **`KIND`** | CLASSIFICADOR |
| `U&"k\0065y"`, **`U&"v\0061lue"`** | CHAVE / VALOR, como anotação (G5 aciona) |
| **`U&"k!0065y" UESCAPE '!'`, `U&"k\D800y"`** | INDETERMINADO (G5 aciona) |

A conferência `LISTA_V3` recalcula, a partir da tabela do v3 lida do pacote congelado, o papel do último componente
de cada caso PAPEL sem escape Unicode, e compara com o esperado. Os 4 casos com escape são conferidos por `E1_G5`.
A conferência prova que o esperado segue a lista exata. Não prova que a E2 vai seguir.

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
- constante com cast `::text`/`::varchar` (sem tamanho).

Variável, função, `NULL`, `format()` ou `chr` inválido cortam a dobra (`NAO_DOBRAVEL`). Não há dobra parcial: em
`'pa' || v || 'ssword'`, os literais são examinados um a um (FRAG), não juntados.

### 2.5.1 Contrato de `concat` e `concat_ws` (D-E2-6)

Semântica do PostgreSQL (conferida no 16.15):

- `concat` ignora argumentos `NULL`: `concat('pa', NULL, 'ssword')` = `password`;
- `concat_ws(sep, …)` pula argumentos `NULL` sem repetir o separador, e devolve `NULL` se `sep` for `NULL`;
- `concat_ws` com só o separador e `concat()` sem argumentos são recusados.

**Dobra** quando, e só quando, **todas** as condições valem:

1. A função é `concat` ou `concat_ws`, sem qualificação ou com `pg_catalog.`.
2. **Todo** argumento, **inclusive o separador**, é constante de uma destas formas:
   - literal de texto decodificável (§2.2);
   - `chr(<número>)` validado;
   - `NULL`, com ou sem `::text`;
   - cast `::text`, `::varchar` ou `CAST(… AS text|varchar)`, sem tamanho, de uma destas formas;
   - `||` de constantes;
   - `concat`/`concat_ws` aninhado que também dobra.
3. O valor calculado pela semântica acima **não é `NULL`**. Esta é a única exceção à condição 2: todos os
   argumentos podem ser constantes e mesmo assim o resultado é `NULL`, como com separador `NULL` em `concat_ws`
   ou `||` com `NULL`. Nesse caso não há texto a classificar, e a anotação é `NAO_DOBRAVEL`, motivo
   `resultado_nulo`. A expressão **não** é dobrada para "constante `NULL`", e o separador `NULL` **não** vira
   separador vazio (F46: `concat_ws(NULL::text, 'pass', 'word')` não produz `password`).
4. Resultado **vazio** (`''`) é dobra válida, com valor vazio e sem nome. É o caso de `concat(NULL)` e de
   `concat_ws('_', NULL)` (F50–F52). A semântica do PostgreSQL não muda: o que se escolhe é só se a anotação
   registra um valor.
5. O valor dobrado entra na classificação de nomes (§2.3.1) e na FRAG.

**`NAO_DOBRAVEL`**, com motivo anotado:

| Motivo | Forma | Casos |
|---|---|---|
| `variavel` | algum argumento é variável, coluna ou parâmetro (`v`, `$1`). **Separador literal não torna o resto constante** | F29–F32 |
| `resultado_nulo` | argumentos constantes, mas o PG devolve `NULL` (separador `NULL` em `concat_ws`; `\|\|` com `NULL`): não há texto | F33, F34, F45–F47, F08 |
| `tipo_nao_texto` | argumento numérico ou booleano: a saída depende do tipo; fora do contrato | F35 |
| `cast_restrito` | cast com tamanho (`varchar(1)` trunca: o PG dá `pssword`), `char(n)` (brancos), `name` (trunca em 63 bytes) ou outro tipo | F36–F38 |
| `variadic` | `concat(VARIADIC ARRAY[…])` | F39 |
| `qualificado_fora` | schema diferente de `pg_catalog` (`public.concat` é função de usuário) | F40 |
| `collate` | `COLLATE` em argumento | F41 |
| `erro_pg` | forma recusada pelo PG | F28, F42, F14 |
| `subconsulta` | `(select …)` como argumento, mesmo que o PG a avalie (`api_key`) | F43 |
| `funcao_sem_parenteses` | `current_user` e a lista da D-E2-5 | F44 |
| `funcao_fora_da_lista` | `format` e qualquer outra função | F06 |

**Segmento dinâmico.** Uma chamada `concat`/`concat_ws` com algum argumento não constante é **segmento dinâmico**
para a anotação da §2.6, exatamente como uma cadeia `||` com variável. Valem as mesmas vias de associação EXATA e
os mesmos motivos de INDETERMINADO (G40, G41). Se todos os argumentos são constantes, não há segmento: há dobra
(G42).

**Achado (R-C1).** A E1 aprovada **não** vê `concat`/`concat_ws` como segmento dinâmico. Em
`v_h := concat_ws(' ', 'Bearer', v_tok);` o G6 não aciona. A conferência `E1_SEM_SEGMENTO` registra esse fato nos
3 casos. Isto **não** muda a E1. A lacuna fica documentada como entrada para o desenho da E3, que decide se e como
tratá-la, com auditoria e autorização próprias.

Conferências nos 52 casos DOBRA:

- **`PG_VALOR`**, nos 27 que dobram: o valor esperado, inclusive `""` e `"pa"`, é o do PostgreSQL.
- **`FORMA`**, nos 25 que não dobram: o predicado do motivo vale para a expressão. Para `variavel`, o PG recusa a
  expressão por coluna ou parâmetro inexistente. Para `resultado_nulo`, o PG devolve `NULL`.

Nenhuma das duas prova o que a E2 vai calcular.

### 2.6 [G] Segmentos dinâmicos: associação exata

Um segmento é uma cadeia `||` da E1 com operando não constante, ou uma chamada `concat`/`concat_ws` com argumento
não constante (§2.5.1; a E1 não detecta esta segunda forma, R-C1). A anotação tem três partes independentes:

- **ASSOC**: associação;
- **NOME**: sensibilidade do nome associado, **só** com ASSOC=EXATA;
- **FRAG**: componentes dos literais e da dobra do próprio segmento.

**Associação EXATA**, em uma destas quatro formas (nenhuma outra):

| Via | Definição | Casos |
|---|---|---|
| `atribuicao` / `set` / `declaracao` / `alias` | O alvo de `:=`, `SET col =`, `DECLARE nome tipo :=` ou `AS alias`, cuja **expressão à direita inteira é o segmento**. No caminho só podem aparecer parênteses de agrupamento (não precedidos de nome de função), casts e a própria cadeia `\|\|`. A expressão termina em `;`, na `,` do mesmo nível ou no fecho do parêntese do mesmo nível | G01–G03, G05, G10–G16, G17–G20, G36, G37; com `concat`/`concat_ws`: G40, G41 |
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

**298 casos especificados** em `matriz-e2-proposta.tsv`, gerados por `gen_matriz_e2.py`. Valem também, sem
alteração, os **111 nomes** de `nomes-r10-v3.tsv` (C11) e a lista de papéis do v3 (C19).

Os totais abaixo **não são escritos à mão**:

- `verifica-matriz-e2.py` gera `tabela-conferencias-e2.md` a partir do próprio resultado;
- o bloco entre os marcadores é uma cópia byte a byte desse arquivo;
- `verifica-desenho-e2.sh` confere a cópia.

<!-- inicio: tabela-conferencias-e2.md (gerada pelo verificador; não editar) -->
| Componente | Casos especificados | Positivos | Negativos | Adversariais | Casos com conferência executável | Conferências OK | Falhas | Casos sem conferência executável |
|---|---|---|---|---|---|---|---|---|
| ALIN | 16 | 6 | 1 | 9 | 14 | 14 | 0 | 2 |
| DEC | 30 | 10 | 7 | 13 | 30 | 30 | 0 | 0 |
| DIN | 42 | 12 | 13 | 17 | 42 | 51 | 0 | 0 |
| DOBRA | 52 | 0 | 19 | 33 | 52 | 52 | 0 | 0 |
| NOME | 71 | 18 | 32 | 21 | 31 | 31 | 0 | 40 |
| PAPEL | 52 | 15 | 11 | 26 | 52 | 52 | 0 | 0 |
| POS | 35 | 9 | 11 | 15 | 35 | 35 | 0 | 0 |
| **Total** | **298** | **70** | **94** | **134** | **256** | **265** | **0** | **42** |

| Conferência | Componente | OK | FALHA | SEM_CONFERENCIA |
|---|---|---|---|---|
| `E1_G5` | NOME | 3 | 0 | 0 |
| `E1_G5` | PAPEL | 4 | 0 | 0 |
| `E1_G5_E_PG_ACEITA` | DEC | 1 | 0 | 0 |
| `E1_LEX` | POS | 35 | 0 | 0 |
| `E1_SEGMENTO_DINAMICO` | DIN | 39 | 0 | 0 |
| `E1_SEM_SEGMENTO` | DIN | 3 | 0 | 0 |
| `FORMA` | DOBRA | 25 | 0 | 0 |
| `LISTA_V3` | PAPEL | 48 | 0 | 0 |
| `NENHUMA` | ALIN | 0 | 0 | 2 |
| `NENHUMA` | NOME | 0 | 0 | 40 |
| `PG_ESQUELETO` | NOME | 21 | 0 | 0 |
| `PG_REJEITA` | DEC | 3 | 0 | 0 |
| `PG_TIPO_BIT` | DEC | 2 | 0 | 0 |
| `PG_VALOR` | DEC | 24 | 0 | 0 |
| `PG_VALOR` | DOBRA | 27 | 0 | 0 |
| `PUBLICADO` | ALIN | 8 | 0 | 0 |
| `PUBLICADO` | DIN | 9 | 0 | 0 |
| `PUBLICADO_DIVERGE` | ALIN | 6 | 0 | 0 |
| `V3_NOME` | NOME | 7 | 0 | 0 |

Testes de comportamento da E2 executados: **0** (código da E2 inexistente). Conferências globais: 116, das quais 18 autotestes do pareamento PUBLICADO, 38 autotestes do scanner de instruções (revisão 3, com pareamento), 36 autotestes do scanner para U& e scs on/off (revisão 4, com pareamento), 17 confirmações no PostgreSQL local (scs on e off) e 2 de cruzamento no material publicado.
<!-- fim: tabela-conferencias-e2.md -->

**Leitura dos números de NOME** (é a inconsistência apontada na auditoria):

- dos 71 casos, **31 têm conferência executável**: 3 `E1_G5`, 7 `V3_NOME` (o nome está em `nomes-r10-v3.tsv` e a
  classe coincide) e 21 `PG_ESQUELETO`;
- **40 não têm**: 39 nomes novos, ausentes do v3, mais o N51.

Na revisão 1, o documento citava só os 7 do v3 e o resultado mostrava 10, porque somava os 3 `E1_G5`. Agora as duas
contagens saem do mesmo arquivo.

### 3.1 O que cada conferência prova e o que NÃO prova

`verifica-matriz-e2.py` **não executa nenhum caso contra uma implementação da E2**, porque ela não existe. Ele confere
a **consistência da especificação** com fontes independentes. Os casos por conferência estão na segunda tabela
acima.

| Conferência | O que prova | O que NÃO prova |
|---|---|---|
| `PG_VALOR` | o valor esperado (decodificado/dobrado) é o que o PostgreSQL 16.15 devolve | que a E2 vai calcular esse valor |
| `PG_REJEITA` / `PG_TIPO_BIT` | o PostgreSQL recusa o literal / o tipo é `bit` | a anotação "não decodificável" da E2 |
| `E1_G5_E_PG_ACEITA` / `E1_G5` | a E1 aprovada aciona o G5 (a proteção continua mesmo com a anotação) | a classe ou o papel que a E2 vai dar |
| `V3_NOME` | a classe esperada é a de `nomes-r10-v3.tsv` | a classificação da E2 |
| `PG_ESQUELETO` | o esqueleto da §2.3.1 calculado pelo PostgreSQL; AMBIGUO ⇔ esqueleto não ASCII; esqueleto no v3 ⇒ mesma classe. Fora do v3 confere só o esqueleto | a classe por componentes da E2 |
| `LISTA_V3` | o papel esperado é o que a lista exata do v3 dá ao último componente | o papel que a E2 vai dar |
| `E1_LEX` | o alvo aparece como token identificador/literal no lexer da E1 (ou não aparece, para `NAO_IDENTIFICADOR`) | **a posição atribuída** |
| `E1_SEGMENTO_DINAMICO` / `E1_SEM_SEGMENTO` | a E1 aprovada encontra / não encontra segmento dinâmico | **a associação** |
| `PUBLICADO` | ver abaixo | o alinhamento da E2 |
| `PUBLICADO_DIVERGE` | o par exato existe e a candidata **não** é a saída publicada daquele registro | o resultado INDETERMINADO da E2 |
| `FORMA` | o predicado do motivo de `NAO_DOBRAVEL` vale (§2.5.1) | a decisão da E2 |
| `NENHUMA` | — | — |

**Garantias da conferência `PUBLICADO` (corrigida).**

1. O caso declara, na coluna `origem`, o registro publicado de onde vem (`id#grupo` de
   `h3b-coleta/resultado-execucao-on.csv`, no pacote congelado `2e59ed3`). O par `(id, grupo)` é único no arquivo.
2. Entrada e saída do registro são divididas em instruções no `;` de nível superior por um **scanner lexical**
   (revisões corretivas 3 e 4). Ele reconhece:
   - literal `'…'` com `''`;
   - prefixos `E`, `U&`, `B`, `X` e `N`, **só quando começam um token**, ou seja, quando o caractere anterior não
     é de identificador:
     - `xU&'…'` é o identificador `xU`, o operador `&` e um literal comum;
     - `3&U&'…'` e `,U&'…'` são strings Unicode;
     - prefixo colado a dígito ou `$` → `NaoSuportado` (o PostgreSQL ≥ 15 recusa `1U&'…'`; versões anteriores
       separavam os tokens);
   - o papel da barra em cada forma:
     - em `E'…'`, a barra escapa o caractere seguinte;
     - em `U&'…'`, `B'…'` e `X'…'`, a barra não escapa a aspa;
     - no literal comum (e em `N'…'`), depende de `standard_conforming_strings`;
   - identificador `"…"` com `""`, inclusive `U&"…"`;
   - comentário `--` até o fim da linha;
   - comentário `/* */` com aninhamento;
   - corpo `$tag$…$tag$`, com tag vazia ou identificador com dígitos depois do 1º caractere. `$1` e `a$b$` não
     abrem corpo.

   **Leitura dupla (revisão 4).** O texto é lido com `standard_conforming_strings` on e com off:
   - a leitura que o próprio PostgreSQL recusa é descartada (só `U&'…'` com off);
   - se sobra alguma leitura válida e todas as válidas dão a **mesma** divisão, ela é usada;
   - divisões diferentes, nenhuma leitura válida ou `NaoSuportado` em qualquer leitura → `NaoSuportado`.

   Com isso, o literal comum com barra **que não muda a fronteira** (`'x\y;z'`) passa a ser aceito: a divisão é a
   mesma nas duas configurações. Na revisão 3 ele era recusado por inteiro. Já `'x\'` muda a fronteira e continua
   recusado.

   **Formas não suportadas → `SEM_CONFERENCIA`:**
   - literal, identificador, comentário, corpo dólar ou parêntese não terminado;
   - barra que muda a fronteira de um literal entre scs on e off;
   - prefixo colado a dígito ou `$` (inclusive logo depois de um corpo dólar, que o PostgreSQL 16 aceitaria; aqui
     fica no lado conservador);
   - `;` dentro de parênteses;
   - `BEGIN ATOMIC`.

   O scanner nunca tenta adivinhar.

   A entrada do caso também passa pelo scanner: tem de ser **uma** instrução, igual a **exatamente uma** instrução
   da entrada do registro.
3. A saída correspondente é a instrução de **mesma posição** na saída do registro. Se o número de instruções
   difere, não há par.
4. **DIN:** OK quando o par existe. A nota grava a saída publicada pareada.
   **ALIN:** OK só se a candidata é **igual** a essa saída.
   **`PUBLICADO_DIVERGE`:** OK só se é **diferente**.
5. **Sem par inequívoco**, a conferência é `SEM_CONFERENCIA`, nunca OK. Isso vale para registro ausente ou repetido,
   entrada que não é instrução dele, instrução repetida, contagem diferente ou forma lexical não suportada.
6. **Não há busca global.** A regra da revisão 1 aceitava a candidata se ela aparecesse em **qualquer** saída
   publicada. O cruzamento abaixo mede o defeito.

**Testes do próprio verificador** (conferências globais, rodam em toda execução):

- **36 autotestes do scanner para `U&` e scs on/off** (revisão corretiva 4):
  - **19 com divisão esperada.** `U&'…'` no início da instrução e depois de espaço, vírgula, parêntese, operador
    `&` e comentário; `u&` minúsculo; barra antes da aspa final; barra dupla seguida de `;`; `UESCAPE` com `;` na
    string; identificador colado a `U&` sem barra; `&` seguido de literal comum; `U& '…'` com espaço; identificador
    terminado em `e`; `B'…'` com barra; barra no meio de literal comum; `E''` com barra antes da aspa; `U&` sem
    barra (leitura off descartada); e um caso combinado com `;` dentro e fora das strings.
  - **8 `NaoSuportado`.** Identificador colado a `U&` com barra antes da aspa: lido como comum, a fronteira muda
    com scs. Se fosse lido como `U&`, seria aceito, então isso prova a classificação. Também: `&` + literal comum
    com barra antes da aspa; `U& '…'` com barra; `1U&'…'`; `$$…$$U&'…'`; `1E'…'`; barra antes da aspa em literal
    comum; barra e aspas duplicadas junto ao fim.
  - **7 de pareamento.** Num registro com `U&`, `&` + literal comum e várias instruções, cada instrução pareia só
    com a sua saída. Um pedaço partido pelo `;` da string `U&` não é instrução. Registros com identificador colado
    + barra ou com `1U&` dão sem conferência.
  - **2 demonstrações da lacuna.** A versão da revisão 3 lia `xU&'a\'` e `1U&'a\'` como string Unicode e dividia
    em 2. O correto é `NaoSuportado`.
- **17 confirmações no PostgreSQL 16.15 local**, `server_encoding` UTF8. São 14 com `standard_conforming_strings`
  on e 3 com off. Elas conferem os fatos léxicos em que o scanner se apoia:
  - `U&'…'` reconhecido no início, depois de parêntese, vírgula, `&` e comentário, e em minúsculas;
  - barra dupla e `UESCAPE`;
  - `xU&'…'` dá erro `column "xu"`, ou seja, é identificador seguido de `&`;
  - `U& '…'` dá erro `column "u"`;
  - `U&'…'` com off: "unsafe use of string constant with Unicode escapes";
  - `1U&'…'` e `1E'…'` dão "trailing junk";
  - `'a\'b'` é recusado com on e dá `a'b` com off;
  - `length('a\y')` dá 3 com on e 2 com off (mesma fronteira, valores diferentes);
  - `B''` é cadeia de bits.
- **38 autotestes do scanner de instruções** (revisão corretiva 3):
  - **16 positivos.** O `;` interno não divide em: `""` duplicado, `U&"…"`, `--` (também no fim, sem quebra),
    `/* */`, `/* */` aninhado, tag dólar com dígitos, tag vazia, tag diferente dentro do corpo, `$1`, `a$b$`,
    `E'…\'…'`, `''` duplicado, `--` e `/*` dentro de literal. Há também um caso combinado com aspas, comentários
    aninhados, dólar com dígitos e `E''`.
  - **8 negativos.** Retornam `NaoSuportado`: literal, identificador, comentário e corpo dólar não terminados;
    barra que muda a fronteira do literal entre scs on e off (na revisão 3: "barra invertida em literal comum");
    `;` em parênteses; parêntese não fechado; `BEGIN ATOMIC`.
  - **5 demonstrações do defeito.** A versão da revisão 2 dividia errado em `--`, `/* */`, `/* */` aninhado e tag
    com dígitos. Em `""` duplicado ela acertava só por coincidência, porque fechava e reabria aspas em sequência.
    Isso ficou registrado como igual.
  - **9 de pareamento sobre registros com esses elementos.** A instrução certa pareia. A saída de outra instrução
    **não** aprova. Um pedaço partido pelo `;` de um comentário não é instrução. Um registro com literal ambíguo
    dá sem conferência, e uma entrada com duas instruções também.
- **18 autotestes do pareamento** sobre registros sintéticos, entre eles:
  - saída de outro registro não aprova;
  - trecho da própria saída não aprova;
  - candidata contida em outra saída não aprova;
  - outra instrução do mesmo registro não aprova;
  - registro ausente, repetido, com instrução repetida ou com contagem diferente → sem conferência;
  - `;` dentro de literal não divide;
  - a regra antiga aprovava a saída de outro registro.
- **Cruzamento no material publicado:** para cada caso ALIN `PUBLICADO`, toda instrução de saída de **todos os
  outros** registros foi usada como candidata. Resultado: **6.326 tentativas, 0 aprovadas** pela regra nova. A regra
  da revisão 1 aprovaria **6.246**. Os 48 pares caso × registro cujo registro tem forma não suportada pelo scanner
  ficaram fora do cruzamento (são 6 registros do material publicado, nenhum referenciado pela matriz: 8 casos × 6).
- **Casos na matriz:** A12, A14 (saída de C24 e de C11 como candidata), A13 (trecho da saída) e A15 (outra
  instrução do mesmo registro R30) conferem como `PUBLICADO_DIVERGE`. A16 confere a 2ª instrução do R30 como
  `PUBLICADO`.

**Testes de comportamento da E2: 0 executados.** Todos os 298 casos estão pendentes de implementação.

Mesmo nos 256 casos conferidos, o que se confere é a especificação: valores, esqueletos, listas, presença de tokens e
segmentos, saídas publicadas. A classe, o papel, a posição, a associação e o alinhamento que a E2 vai atribuir **não
têm nenhuma verificação executável** antes do código. Valem pela revisão do auditor.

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
5. **O teste de comportamento** compara `sb2_anot` com a coluna `esperado` dos 298 casos e é reportado separado da
   consistência.

## 5. Critérios objetivos de aprovação da E2

| # | Critério | Medida | Meta |
|---|---|---|---|
| CE1 | Decodificação = PostgreSQL | 30 DEC + conjunto exaustivo gerado | 0 divergência; todo literal recusado pelo PG → `decodificavel = false` |
| CE2 | Nomes | 111 do v3 + 71 NOME (inclui `U&"…"`, acentos, homóglifos e os FP da política) | 100 %; nenhum `U&"…"` com escape classificado como NENHUM; nenhum nome com caractere que não decompõe em ASCII + marca abaixo de AMBIGUO; nenhum nome com acento latino legítimo forçado a AMBIGUO; mutantes "ignora marca combinante", "aplica esqueleto fora de UTF8", "trata ß como ASCII" mortos |
| CE3 | Papéis | 52 PAPEL: 15 positivos, 11 negativos, **26 adversariais**. Cobrem `U&` válido, `UESCAPE` e escape inválido; homóglifos e largura total entre aspas; qualificados de 2 e 3 partes, inclusive com o nome-chave no qualificador; caixa em delimitado; acentos; português; fragmentos `key`/`value`/`type` dentro de nomes maiores | 100 %, **lista exata do v3 inalterada**; nenhum `UESCAPE`/escape inválido com papel diferente de INDETERMINADO; mutantes mortos: "dobra caixa em aspas", "remove v_ no papel", "aceita *_type", "aceita plural", "usa esqueleto no papel", "papel por fragmento", "papel pelo primeiro componente" |
| CE4 | Posições | 35 POS: comentário, literal, corpo dólar, qualificado, aninhado, cast, lados da comparação, `>=` × `=>`, `\|\|`, ORDER BY, IS NULL, DECLARE, PASSWORD, `user` × `"user"`, homóglifo, `U&` | 100 %; nenhuma posição sem gatilho produz gatilho (mutantes por posição mortos) |
| CE5 | Dobra | 52 DOBRA (37 de `concat`/`concat_ws` e 1 de `||` com `NULL`) | 100 %; `NAO_DOBRAVEL` nunca dobra; motivo anotado igual ao da matriz; separador literal com argumento variável nunca dobra; resultado `NULL` nunca dobra e separador `NULL` nunca vira vazio; mutantes "dobra com separador literal", "ignora NULL do separador", "aceita varchar(n)" mortos |
| CE6 | Associação dinâmica | 42 DIN | 100 %; NOME=SENSIVEL **só** com ASSOC=EXATA; 4 FN com EXATA; todos os INDETERMINADO com o motivo certo; `concat`/`concat_ws` com variável anotado como segmento (G40, G41); mutante "associa por proximidade na instrução" morto |
| CE7 | Alinhamento | 16 ALIN | 100 %; nenhum INDETERMINADO vira R9_COBRE; candidata de outra entrada (A12–A15) nunca dá R9_COBRE |
| CE8 | Modo sombra | saída R9 (4 blocos × on/off, data do bloco 3 normalizada); `sb_resultado` e `sb_diag` da E1 nos 106 casos + 1.949 + fuzz | Byte a byte iguais ao head aprovado da E1 |
| CE9 | Material real | 1.276 identificadores reais | 1.197 sem fragmento = NENHUM; 79 = classe congelada |
| CE10 | ON = OFF | anotações | idênticas onde não há G1 |
| CE11 | Sem erro | ≥ 10.000 entradas fuzz × bancos UTF8, LATIN1, SQL_ASCII, incluindo nomes não ASCII | 0 erro do PostgreSQL; valor = PG sempre que o PG aceita; fora de UTF8, nada acima de 0x7F decodificado e `normalize` não chamado |
| CE12 | Mutação | §4.4 | 100 % dos não equivalentes |
| CE13 | Desempenho | E1 + E2 por bloco (tpol) | ≤ 2× R9 e < 30 s |
| CE14 | SQL puro e guardas | leitura estática | sem `lower/upper/initcap`, DDL, extensão ou função criada; barras só em `E''`; todo `chr`/`convert_from`/cast numérico dentro de `CASE` com guarda sobre dado; `normalize` só com versão de produção ≥ 13 confirmada |
| CE15 | Processo | git | congelamento antes do código; complementares e supersede separados |
| CE16 | Reprodução | `verifica-reproducao-e2.sh` | 100 %; relatório separa consistência de comportamento; totais gerados, nunca escritos à mão |

## 6. Riscos de falso positivo e falso negativo

| # | Risco | Tipo | Evidência | Mitigação |
|---|---|---|---|---|
| R-N1 | `key` de negócio sem qualificador conhecido (`city_key`, `subject_key`, `version_key`…) dá AMBIGUO | FP (via R2 na E3) | 19 AMBIGUO entre os 79 reais | Nenhum em forma adjacente com literal no material examinado (§7). Ampliar o léxico só com caso congelado (D-E2-7) |
| R-N2 | Funções e tabelas com nome sensível | FP | inventário | Posição FUNCAO/MEMBRO_QUALIFICADO sem gatilho |
| R-N3 | `lease_token`, `p_token` dão FORTE | FP | inventário | Aceito; só pesa se encontrar literal em posição de gatilho |
| R-N4 | Homóglifos e confusáveis | FN | N44, N52, N62–N67, Q33, P20, P32–P34 | Política conservadora de caracteres (D-E2-3): AMBIGUO; papel DESCONHECIDO |
| R-N5 | Nome montado por `format`, `concat`/`concat_ws` com variável, ou vindo de variável | FN | F04, F06, F29–F32 | `NAO_DOBRAVEL`; fragmentos examinados um a um; fica para R8/E3 |
| R-N6 | Nome sensível em outro idioma (`senha`, `chave`) | FN | N58 | Léxico do v3 é inglês; ampliação só por proposta separada (D-E2-7) |
| R-N7 | Letra latina legítima que não decompõe (ß, ø, ı) ou nome inteiro em outro alfabeto dá AMBIGUO | FP | N64, N68–N71; **0 no material real** (nenhum identificador não ASCII) | É o custo assumido da política conservadora sem tabela de confusáveis (§2.3.1) |
| R-C1 | **A E1 aprovada não trata `concat`/`concat_ws` com variável como segmento dinâmico** (G6 não aciona) | FN na E1 | G40, G41 (`E1_SEM_SEGMENTO`) | Registrado; E1 inalterada; a E2 anota; tratamento é decisão do desenho da E3 |
| R-AS1 | Associação exata estreita demais: segmentos legítimos viram INDETERMINADO | perda (na E3, via G9) | G21–G23, G28, G30, G32, G38, G39 | É o lado seguro; o custo real tem de ser medido na E2 (quantos segmentos reais ficam INDETERMINADO). Hoje: 24 segmentos reais, todos de atribuição simples |
| R-AS2 | Alvo correto, mas o segredo está noutro operando da cadeia | FN | — | FRAG continua anotado; R8 na E3 |
| R-U1 | `U&"…"` com `UESCAPE` ou escape inválido | FN se tratado como NENHUM | N49, N50, P28, P29 | Classe e papel INDETERMINADO; G5 da E1 continua omitindo |
| R-D1 | Codificação e versão de produção desconhecidas | FN/erro | §2.2, §2.3.1 | Decisão em tempo de execução para a codificação; versão confirmada antes do código (por causa de `normalize`); CE11 em 3 codificações |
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
| D-E2-3 (revista) | **Política conservadora de caracteres**, não detecção de homóglifos (§2.3.1): esqueleto NFD sem marcas após letra ASCII; esqueleto ASCII → classe pelo esqueleto; qualquer outro não ASCII → AMBIGUO; fora de UTF8 → todo não ASCII AMBIGUO; papel nunca usa o esqueleto | A regra da revisão 1 tratava acento latino legítimo como homóglifo (FP em N53–N57). Separar confusáveis de letras legítimas que não decompõem exigiria tabela externa (UTS #39), vetada. O custo (FP em ß, ø, ı e nomes em outro alfabeto) está quantificado: 5 casos sintéticos, 0 no material real | nenhum |
| D-E2-4 | Espaço separa componentes em identificador entre aspas | `"api key"` é nome legítimo no PG; sem isso seria FN | nenhum |
| D-E2-5 | Lista fechada de funções SQL sem parênteses (`user`, `current_user`, `session_user`, `current_role`, `current_schema`, `current_catalog`), sem aspas → FUNCAO_SEM_PARENTESES | São funções, não colunas; entre aspas viram identificador comum (Q31) | nenhum |
| D-E2-6 (revista na rev. 3) | `concat`/`concat_ws` dobram **só** com **todos** os argumentos constantes, inclusive o separador, **e** resultado não `NULL` (resultado `NULL` → `NAO_DOBRAVEL(resultado_nulo)`; resultado vazio dobra para `''`), pela semântica de `NULL` do PG; casts só `text`/`varchar` sem tamanho; `VARIADIC`, `COLLATE`, schema diferente de `pg_catalog`, subconsulta, função e tipo não texto → `NAO_DOBRAVEL` com motivo; com argumento variável a chamada é **segmento dinâmico** (§2.5.1); `format` nunca | São determinísticos só com argumentos constantes; o separador literal não diz nada sobre os outros argumentos; formas fora da lista fechada têm semântica que a anotação teria de reimplementar (truncamento, brancos, colação, função de usuário) | nenhum (a lacuna R-C1 da E1 fica registrada, não corrigida) |
| D-E2-7 | Não ampliar o QUALIFICADOR DE NEGÓCIO nem o léxico para outros idiomas agora | Não há evidência de exposição nas formas examinadas (§7); ampliar por intuição foi vetado | nenhum |
| D-E2-8 | Conflito G6 × oráculo: a E2 **só anota** ASSOC/FRAG (§2.6) e o alinhamento com a R9 (§2.7). Qualquer mudança no G6, inclusive para a R-C1, fica fora da E2 e exige desenho da E3, auditoria e autorização própria | O oráculo não pode mudar; a evidência precisa existir antes de qualquer proposta de comportamento | **nenhum na E2** |
| D-E2-9 | Decodificação conforme §2.2 (codificação lida em tempo de execução; fora de UTF8 só ASCII). O G5 permanece; **nenhuma liberação está proposta**. `UESCAPE` nunca é decodificado | Segurança sem depender de dado de produção desconhecido; a liberação do G5 seria mudança de comportamento, fora do escopo | **nenhum** |
| D-E2-10 | Valor decodificado/dobrado conta como literal-nome **na anotação**; o uso em regras é decidido na E3. Candidata ausente no alinhamento → INDETERMINADO, alinhado ao requisito de falha fechada do G8 para a E3 (registro da E1) | Mantém a E2 diagnóstica; não antecipa o G8 | **nenhum** (G8 inalterado) |

## 9. Parecer

**O desenho da E2 foi revisado pela quarta vez e vai para nova auditoria independente. Não está aprovado nem
autorizado.**

Na revisão corretiva 4:

- o prefixo `U&` (e `E`, `B`, `X`) só vale como início de token;
- a leitura dupla com scs on e off tornou a divisão independente da configuração, ou `NaoSuportado`;
- entraram 36 autotestes novos e 17 confirmações no PostgreSQL.

Na revisão corretiva 3:

- a reprodução de `d650ed5` foi registrada com a saída real (12/12);
- o protocolo de evidência passou a ter duas fases;
- o pareamento PUBLICADO passou a usar um scanner lexical que devolve `SEM_CONFERENCIA` para o que não reconhece;
- a exceção de `NULL` em `concat_ws` virou regra única.

Na revisão corretiva 2:

- a conferência PUBLICADO passou a exigir par exato no mesmo registro, com autotestes e cruzamento;
- os totais do documento passaram a ser gerados do resultado;
- PAPEL ganhou 26 casos adversariais com conferência executável;
- a regra de caracteres foi reescrita como política conservadora explícita, com custo quantificado;
- `concat`/`concat_ws` ganharam contrato fechado.

Uma lacuna da E1 aprovada ficou registrada (R-C1), sem mudança de comportamento.

O verificador distingue consistência de comportamento: **0 testes de comportamento**, porque não há código.

## 10. Limitações e riscos que continuam

1. **Nenhum teste de comportamento** existe antes da implementação. 42 dos 298 casos não têm nem conferência de
   consistência (40 NOME, 2 ALIN). Classe, papel, posição, associação e alinhamento dependem da revisão do auditor.
2. **A projeção cobre só formas adjacentes** no material das 1.949 entradas (§7).
3. **A versão e a codificação do PostgreSQL de produção são desconhecidas.** A codificação é tratada em tempo de
   execução (§2.2). A versão precisa ser conhecida antes do código por causa de `normalize` (§2.3.1). O CE11 só cobre
   codificações locais.
4. **As garantias contra erro são especificação.** Só o CE11 e o CE14, na implementação, as comprovam.
5. **O alinhamento com a R9** depende dos formatos de marcador da R9 conhecidos hoje. Formato novo → INDETERMINADO.
6. **A conferência PUBLICADO** depende de a entrada do caso ser instrução inteira de um registro. Casos sintéticos
   (A10, A11) ficam sem conferência. O scanner devolve `SEM_CONFERENCIA` para várias formas:
   - barra que muda a fronteira de um literal entre scs on e off;
   - prefixo de literal colado a dígito ou `$`;
   - `;` em parênteses;
   - `BEGIN ATOMIC`;
   - construção não terminada.

   São 6 registros do material publicado, nenhum usado pela matriz. O scanner é auxiliar da auditoria e não
   reproduz o lexer do PostgreSQL inteiro. Cobre o que a divisão em instruções precisa, e o que não cobre com
   segurança vira `NaoSuportado`.
7. **A política de caracteres** tem FP assumidos (R-N7) e não cobre idiomas (R-N6).
8. **A lacuna R-C1 da E1** continua: `concat`/`concat_ws` com variável não aciona o G6.
9. **O inventário real tem 10 nomes marcados com decisões pendentes** (D-E2-1/2/5). A classe deles depende da
   aprovação.

## Anexo · Arquivos e reprodução

| Arquivo | Papel |
|---|---|
| `REGISTRO-ENCERRAMENTO-E1.md` | Encerramento formal da E1 |
| `DESENHO-E2.md` | Este documento |
| `gen_matriz_e2.py` → `matriz-e2-proposta.tsv` | Matriz proposta (298 casos, colunas `origem` e `conferencia`) |
| `verifica-matriz-e2.py` → `resultado-verificacao-e2.tsv`, `tabela-conferencias-e2.md` | Conferência de consistência por caso, autotestes, cruzamento e tabela de totais |
| `extrai-identificadores-e2.py` → `inventario-identificadores-reais.tsv` | Inventário real |
| `projeta-exposicao-e2.py` → `projecao-exposicao-e2.tsv` | 902 pares em 4 formas adjacentes |
| `verifica-desenho-e2.sh`, `reproducao-desenho-e2.log` | Reprodução do pacote |
| `anexo-reproducao-e1-rev1.log` | Log 25/25 da E1, que não entrou na branch da E1 (`.gitignore`) |
| `SHA256SUMS` | Hashes |

Reprodução: `PSQL="runuser -u postgres -- psql" bash verifica-desenho-e2.sh <auditoria/ de 2e59ed3>`.

**Rastreabilidade da reprodução (protocolo da revisão corretiva 3).** O log não pode conter o hash do commit que o
publica. Por isso o pacote sai em **três commits**, e as duas execuções ficam no log:

1. **Conteúdo (C):** tudo, menos o log e o `SHA256SUMS`.
2. **Evidência, fase 1 (E1).** `MODO=gerar bash verifica-desenho-e2.sh …` roda no checkout de C. As verificações de
   rastreabilidade não se aplicam e não contam no total; a saída imprime `N/A` e diz por quê. O log é escrito com:
   - o commit de conteúdo C;
   - a versão do PostgreSQL;
   - o SHA-256 de cada arquivo verificado.

   E1 acrescenta só o log e o `SHA256SUMS`.
3. **Evidência, fase 2 (E2, head final).** `bash verifica-desenho-e2.sh …`, em **modo estrito** (o padrão), roda no
   checkout de E1. Ele exige que o log registre C, que o diff C→HEAD só toque o log e o `SHA256SUMS` e que os SHA-256
   do log batam com os arquivos. A saída **real e completa** é acrescentada ao log como "FASE 2". E2 acrescenta só o
   log e o `SHA256SUMS`.

Rodado depois em qualquer checkout de E2, o modo estrito continua passando, porque E2 também só mudou o log e o
`SHA256SUMS`. Uma execução no próprio E2 não pode ficar registrada dentro de E2 (seria preciso outro commit). Ela é
informada só na mensagem de entrega.

**Correção da revisão 2.** O log publicado em `d650ed5` só tinha a fase 1 (10/10 com `N/A`), embora a reexecução
em `d650ed5` tivesse dado 12/12. O commit de evidência `fd714a2` acrescentou a saída real dessa reexecução, sem mudar
conteúdo.

A reprodução foi executada **pelo próprio processo de validação** desta revisão, e não pelo auditor. Nenhuma
reprodução independente é declarada aqui.

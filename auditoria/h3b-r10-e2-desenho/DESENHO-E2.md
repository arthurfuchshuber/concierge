# H3-b · R10 · E2: desenho (diagnóstico e especificação)

Este documento é **só desenho**. A E2 **não está autorizada para implementação**, e nenhuma linha de código da E2
foi escrita. Os scripts desta pasta só leem material já publicado e o PostgreSQL local (sessões read-only), para
medir o problema e conferir a matriz.

Restrições respeitadas:

- G5, G6 e G8 inalterados;
- oráculo vigente inalterado;
- E3 não iniciada;
- R9, R9A, os 4 blocos e a `main` intocados;
- sem PR nem merge.

| Item | Valor |
|---|---|
| Branch | `auditoria/h3b-r10-e2-desenho`, criada do head aprovado da E1 (`65cc421`) |
| Pasta | `auditoria/h3b-r10-e2-desenho/` (único diretório tocado) |
| Encerramento da E1 | [`REGISTRO-ENCERRAMENTO-E1.md`](REGISTRO-ENCERRAMENTO-E1.md) |
| Matriz proposta | [`matriz-e2-proposta.tsv`](matriz-e2-proposta.tsv) (147 casos), gerada por `gen_matriz_e2.py` e conferida por `verifica-matriz-e2.py` (65/65) |
| Material real | [`inventario-identificadores-reais.tsv`](inventario-identificadores-reais.tsv) (1.276 identificadores) e [`projecao-exposicao-e2.tsv`](projecao-exposicao-e2.tsv) (794 pares identificador × literal) |

## 1. Diagnóstico dos requisitos semânticos

O v3 define a E2 como as camadas [3] decodificação, [4] classificação de nomes (5.3) e [5] papel de coluna (5.4).
As regras que **decidem** mascarar, preservar ou omitir (R1–R8, G9) são da E3.

O titular pediu que a E2 também identifique:

- nomes em identificadores;
- segredos em segmentos dinâmicos;
- relações entre identificador e valor;
- os casos em que a R9 já mascara e o G6 omite;
- os 4 falsos negativos.

Para não antecipar a E3, a proposta é: **a E2 produz anotações (diagnósticos em modo sombra) e não muda nenhuma
decisão.** Quem decide é a E3.

| # | Requisito | Evidência do problema | O que a E2 entrega (anotação) | O que fica para a E3 |
|---|---|---|---|---|
| S1 | Nomes sensíveis em identificadores e variáveis | Os 4 FN da revisão E1: o sinal está em `api_key`, `v_auth_hint` e na chave irmã `'apikey'`, não no literal | Classe 5.3 (FORTE/AMBIGUO/FRACO/NENHUM) de cada identificador e de cada literal-nome, **por posição** (§2.4) | R2 (máscara do operando), regra U, G9 |
| S2 | Segredos em segmentos dinâmicos | G6 da E1 vê só o literal e usa continência ("not priced" → `otp`) | Para cada segmento com `\|\|` não constante, junta: alvo da atribuição, chave irmã no construtor, classe dos literais (componentes, não continência) e dobra de constantes. Resultado: `SENSIVEL_POR_NOME`, `SENSIVEL_POR_FRAGMENTO`, ambos, ou `NEUTRO` | R8 (herança da máscara) e o futuro G6 |
| S3 | Papéis de coluna e relação identificador × valor | v3 §5.4 | Papel por lista exata (CHAVE/VALOR/CLASSIFICADOR/DESCONHECIDO) + posição sintática do identificador | Associação R1–R7 (árvore) |
| S4 | R9 já mascara, G6 omite | 5 casos (C07, C17, F05, R30, T18) que o oráculo aceita só `MASCARADO` | **Alinhamento texto × saída da R9** (§2.7): para cada literal do segmento, se a R9 o substituiu por marcador. Resultado: `R9_COBRE`, `R9_NAO_COBRE` ou `INDETERMINADO` | Decisão de o G6 ceder à máscara (D-E2-8) |
| S5 | Os 4 falsos negativos | C03, C24 (alvo `api_key`), C06 (`v_auth_hint`), C11 (chave irmã `apikey`) | Todos anotados `SENSIVEL_POR_NOME` (casos G01–G04) | Máscara pela R2/R8 (a R9 já mascara os quatro hoje) |
| S6 | Decodificação dos literais do G5 | 12 FP sintéticos (0 em dados reais) | Decodificador em SQL puro, **só em sombra**: valor decodificado + "decodificável com segurança" (sim/não). **O G5 continua omitindo**; a liberação é decisão posterior (D-E2-9) | Usar o valor decodificado nas regras; eventual liberação do G5 só na E4, caso a caso |

**Sobre o conflito do G6.** O oráculo não pode ser modificado para acomodar o motor. Isso exclui a opção (a) da
revisão de auditoria 1 (supersede dos 5 casos). Resta a opção (b): o G6 cede quando a máscara cobre todos os
literais do segmento.

A E2 entrega a evidência para (b), com S4 e S2. A regra que faz o G6 ceder só pode existir depois da E3. Até lá, o
G6 da E1 segue como está.

## 2. Arquitetura proposta (SQL puro, modo sombra)

A E2 entra depois da E1 e lê as CTEs da E1 (`sb_tok`, `sb_sig3`, `sb_concat`, `sb_seg_din`, `sb_lit`). Ela produz só
`sb2_anot(id, componente, alvo, posicao, valor, classe, evidencia)`.

**Não toca `sb_diag` nem `sb_resultado`:** a decisão da E1 e a saída da R9 têm de sair idênticas, e isso é o critério
CE8.

```
E1: sb_tok → sb_sig3 → (sb_concat, sb_seg_din, sb_lit) → sb_diag → sb_resultado   [inalterado]
E2:  ├─ [D] sb2_dec      decodificação de literais (E'', U&, comum/N com scs off)
     ├─ [N] sb2_nome     normalização + componentes + precedência 5.3 (léxicos em VALUES)
     ├─ [P] sb2_papel    papel por lista exata (5.4)
     ├─ [Q] sb2_pos      posição sintática de identificadores e literais
     ├─ [F] sb2_dobra    dobra de constantes concatenadas (literal decodificado, chr(<n>), ::text/varchar)
     ├─ [G] sb2_din      anotação dos segmentos dinâmicos (alvo, chave irmã, literais, dobra)
     └─ [A] sb2_alin     alinhamento texto × candidata (saída r9), lexando a candidata com o lexer da E1
     → sb2_anot
```

### 2.1 Invariantes de implementação (obrigatórios)

1. **Sem erro em tempo de execução.** Um erro derruba a consulta inteira, e com ela os 4 blocos se um dia forem
   ligados. Por isso nenhuma função que possa lançar erro (`chr`, `convert_from`, casts numéricos) é chamada sem
   pré-validação na mesma expressão.
   - `chr()` só com ponto de código em 1–0x10FFFF, fora de D800–DFFF.
   - Bytes crus só passam por `convert_from` depois de casarem com a expressão regular de sequência UTF-8 válida.
     Fora disso, a decodificação fica "não decodificável" e a anotação diz por quê.
2. **Sem dependência de locale.** Nada de `lower()`/`upper()`/`initcap()`, que dependem de LC_CTYPE fora do ASCII:
   a dobra de caixa é `translate(x, 'ABC…Z', 'abc…z')`. Classes de caracteres explícitas, como na E1.
3. **scs ON e OFF:** todo padrão com barra invertida em `E''`, como na E1. As duas leituras são calculadas e devem
   produzir anotações idênticas onde a E1 não acionou o G1.
4. **Sem extensões, funções criadas, DDL ou tabelas temporárias.** Léxicos em `VALUES` dentro do próprio fragmento.
5. **Modo sombra:** `sb2_anot` é só diagnóstico; a saída da R9 e `sb_resultado` não mudam.

### 2.2 [D] Decodificação

Regras (conferidas no PostgreSQL 16 pelos casos D01–D30):

| Forma | Regra |
|---|---|
| `E'…'` nas duas leituras; `'…'`/`N'…'` só na leitura off | Escapes `\b \f \n \r \t`, octal de 1–3 dígitos, `\x` de 1–2 dígitos hex, `\u` de 4, `\U` de 8; escape desconhecido vale o próprio caractere (`\q` → `q`, `\x` sem dígito → `x`) |
| Pares substitutos | `\u` alto (D800–DBFF) seguido imediatamente de `\u` baixo (DC00–DFFF) é combinado; substituto isolado → não decodificável (o PG rejeita) |
| Bytes crus (octal/hex ≥ 0x80) | Só decodifica a sequência que casa com UTF-8 estrito, porque o banco local é UTF8. Fica condicionado a confirmar a codificação de produção (D-E2-9) |
| `U&'…'` | `\XXXX`, `\+XXXXXX`, `\\`, pares. **Com `UESCAPE` → não decodifica** (G5 permanente, recomendação) |
| `$tag$…$tag$`, `B''`, `X''` | Sem escapes; `B`/`X` não são texto |
| Zero (`\0`, `\x00`, `\u0000`) | Não decodificável (o PG rejeita) |

Saída: `valor_decodificado` (ou nulo) e `decodificavel` (true/false) com o motivo. **O G5 da E1 não muda.** O
critério CE1 exige igualdade com o PostgreSQL num conjunto exaustivo gerado (mesmo método do `testa-g5-pg-e1.py`,
ampliado).

### 2.3 [N] Nomes (5.3 do v3)

- Normalização de nomes: o identificador sem aspas é dobrado em ASCII; o identificador entre aspas mantém a caixa
  só para o papel e é dobrado para a classificação.
- Quebra por `_ - .` e fronteira camelCase (`OAuth` como palavra). Descarta o prefixo `v`/`p`/vazio.
- Tipos de componente e precedência exatamente como na 5.3, com os léxicos **completos** congelados em
  `lexico-e2.tsv` antes do código. O v3 diz "versão completa congelada na E2"; a parte ainda aberta está em §8.
- Literais: a classe é calculada sobre o valor **decodificado** e **dobrado** (§2.6), quebrado por qualquer não
  alfanumérico e por camelCase. **Nunca por continência**: `notpriced` não contém o componente `otp`.
- A classificação de cada nome distinto é feita uma vez (agrupamento por nome), por desempenho.

### 2.4 [P] Papel e [Q] posição

O papel é atribuído por lista exata, comparada **depois** de tirar as aspas e **sem** dobra no identificador entre
aspas: `"Key"` é DESCONHECIDO (P03). Em nome qualificado, vale o último componente (P05).

Posições, todas lexicais sobre `sb_sig3`:

| Posição | Regra |
|---|---|
| FUNCAO | seguido de `(` |
| FUNCAO_SEM_PARENTESES | lista fechada: `current_user`, `session_user`, `current_role`, `user`, `current_schema`, `current_catalog` (D-E2-5) |
| TIPO | depois de `::` ou de `AS` dentro de `CAST(` |
| QUALIFICADOR | antes de `.` |
| MEMBRO_QUALIFICADO | depois de `.` |
| ALVO_ATRIBUICAO | antes de `:=` |
| ALVO_SET | `SET col =` |
| OPERANDO_COMPARACAO | antes ou depois de `= <> != IN LIKE` |
| PARAMETRO_NOMEADO | antes de `=>` |
| CHAVE_JSON | literal depois de `-> ->> #> #>> ?` |
| ARG_CONSTRUTOR_CHAVE | argumento ímpar de `jsonb_build_object`/`json_build_object` |

Nome de função e de tipo **é classificado mas marcado pela posição**, e a E3 não o usa como gatilho de R2. Isso
elimina falsos positivos como `pgp_sym_encrypt` e `log_stay_authorization_change`.

### 2.5 [F] Dobra de constantes

Junta operandos consecutivos de `||` quando **todos** são constantes, na mesma profundidade:

- literal decodificado;
- `chr(<número>)` válido;
- constante com cast `::text`/`::varchar`.

Qualquer variável, função, `NULL`, `format()` ou `chr` inválido corta a dobra (`NAO_DOBRAVEL`). A dobra de `concat` e
`concat_ws` com só literais é proposta, mas depende de decisão (D-E2-6).

O resultado é classificado como literal-nome. Esse é o caminho de `'pa' || 'ssword'` → FORTE, que hoje nenhum portão
vê.

### 2.6 [G] Segmentos dinâmicos

Para cada segmento da E1 com concatenação dinâmica:

1. **Alvo:** o identificador da posição ALVO_ATRIBUICAO, ALVO_SET ou OPERANDO_COMPARACAO que governa o segmento, na
   mesma instrução (até `;`).
2. **Chave irmã:** o argumento ímpar anterior, quando o segmento é argumento par de `jsonb_build_object`.
3. **Literais do segmento:** classe dos componentes, depois de decodificar e dobrar.

Resultado:

- `SENSIVEL_POR_NOME` quando o alvo ou a chave irmã é FORTE/AMBIGUO;
- `SENSIVEL_POR_FRAGMENTO` quando algum literal ou dobra tem componente FORTE/AMBIGUO;
- ambos, quando as duas condições valem;
- `NEUTRO` caso contrário.

Casos: G01–G16. Cobre os 4 FN (G01–G04) e os 5 conflitos (G05–G09).

### 2.7 [A] Alinhamento com a saída da R9

1. A candidata (saída da R9) é lexada pelo mesmo lexer da E1.
2. Os marcadores da R9 (`[omitido]`, `[omitido:x]`, inclusive entre aspas) são reconhecidos como um token "marcador".
3. O **esqueleto** (tokens significativos que não são literal nem marcador) tem de ser idêntico nas duas sequências.
   Se não for: `INDETERMINADO`.
4. Cada literal do texto é mapeado para a "fenda" correspondente da candidata (posição entre dois tokens do
   esqueleto). Uma fenda com um marcador cobre todos os literais constantes da mesma fenda; é o colapso visto no R30.
5. Resultado por segmento:
   - `R9_COBRE`: todo literal do segmento foi coberto;
   - `R9_NAO_COBRE`: algum não foi;
   - `INDETERMINADO`: o esqueleto difere ou a candidata está ausente. **Falha fechada: nunca vira "cobre".**

Casos: A01–A11. O A11 (candidata ausente) liga este requisito ao da G8 na E3.

## 3. Matriz de casos (proposta)

147 casos, gerados por `gen_matriz_e2.py`:

| Componente | Positivos | Negativos | Adversariais | Total |
|---|---|---|---|---|
| DEC decodificação | 10 | 7 | 13 | 30 |
| NOME classificação | 17 | 26 | 4 | 47 |
| PAPEL | 9 | 6 | 0 | 15 |
| POS posição | 14 | 0 | 0 | 14 |
| DOBRA | 0 | 7 | 7 | 14 |
| DIN segmentos dinâmicos | 6 | 4 | 6 | 16 |
| ALIN alinhamento com a R9 | 6 | 1 | 4 | 11 |

Valem também, sem alteração:

- os **111 nomes** de `nomes-r10-v3.tsv` (C11);
- a lista exata de papéis (C19).

**Conferência independente** (`verifica-matriz-e2.py`, 65/65):

- todo valor DEC e DOBRA esperado é o que o PostgreSQL devolve;
- todo `REJEITADO` é recusado pelo PostgreSQL;
- o `UESCAPE` é aceito pelo PG e aciona o G5 na E1;
- nenhum nome contradiz o v3;
- as entradas e saídas R9 dos casos vindos da regressão são as publicadas;
- os 4 FN e os 5 conflitos estão presentes.

**Material real como conjunto negativo:**

- `inventario-identificadores-reais.tsv`: 1.276 identificadores reais. Os 1.197 sem fragmento sensível devem dar
  NENHUM. Os 79 com fragmento têm classe proposta (12 FORTE, 19 AMBIGUO, 21 FRACO, 27 NENHUM).
- `projecao-exposicao-e2.tsv`: nos 794 pares diretos identificador × literal do código real, **todos** os
  identificadores são NENHUM (`status`, `errcode`, `kind`…). A exposição projetada de falso positivo para a R2 é
  **zero** nessa forma.

## 4. Estratégia de congelamento (antes de qualquer código)

A matriz atual é **proposta**: pode mudar pela auditoria do desenho. Depois da aprovação e da autorização, a ordem é:

1. **Commit "congela E2"**, antes de qualquer código. Contém:
   - `matriz-e2.tsv` (a proposta com os ajustes do auditor);
   - `lexico-e2.tsv` (léxicos completos da 5.3 e das decisões D-E2);
   - o inventário real com a classe esperada de cada um dos 79;
   - os 111 nomes do v3, por referência e SHA-256;
   - a linha de base: anotações da E2 inexistentes; decisões da E1 e saída da R9 nesses casos, gravadas pela sombra
     E1 aprovada.
2. **Conferência da matriz congelada** contra o PostgreSQL (`verifica-matriz-e2.py`) no mesmo commit.
3. **Código só em commits posteriores.** A reprodução confere, por `git diff <commit de congelamento> HEAD`, que
   matriz, léxico e inventário não mudaram.
4. **Casos novos depois do código** só como "complementares" (arquivo próprio, marcados não cegos). Correção de
   expectativa só por `supersede-e2.tsv`, com justificativa, nunca por edição silenciosa.
5. Os **mutantes** são escritos antes da 1ª execução completa e cobrem cada tipo de componente, passo de precedência,
   papel, posição, regra de decodificação, condição de dobra e regra de alinhamento.

## 5. Critérios objetivos de aprovação da E2

Nenhum critério é declarado aprovado sem evidência reproduzível.

| # | Critério | Medida | Meta |
|---|---|---|---|
| CE1 | Decodificação = PostgreSQL | DEC + conjunto exaustivo gerado (todas as formas de escape × prefixos × scs) | 0 divergência. Todo literal que o PG rejeita sai "não decodificável" |
| CE2 | Nomes | 111 do v3 (C11) + 47 NOME | 100 % |
| CE3 | Papéis | 15 PAPEL + C19 (mutante que aceita `*_type` morto) | 100 % |
| CE4 | Posições | 14 POS | 100 % |
| CE5 | Dobra | 14 DOBRA | 100 %; `NAO_DOBRAVEL` nunca dobra |
| CE6 | Segmentos dinâmicos | 16 DIN | 100 %; G01–G04 (4 FN) `SENSIVEL_POR_NOME`; negativos `NEUTRO` |
| CE7 | Alinhamento | 11 ALIN | 100 %; nenhum `INDETERMINADO` vira `R9_COBRE` (mutante morto) |
| CE8 | Modo sombra | saída R9 nos 4 blocos × on/off (data do bloco 3 normalizada) e `sb_resultado` da E1 nos 106 casos + 1.949 + fuzz | Byte a byte iguais ao head aprovado da E1 |
| CE9 | Material real | 1.276 identificadores reais | Os 1.197 sem fragmento = NENHUM; os 79 = classe congelada; FORTE/AMBIGUO só onde congelado |
| CE10 | ON = OFF | Anotações em todas as entradas sem G1 | Idênticas |
| CE11 | Sem erro em tempo de execução | Fuzz de literais e identificadores (≥ 10.000) | 0 erro do PostgreSQL |
| CE12 | Mutação | Mutantes por componente (§4.5) | 100 % dos não equivalentes mortos |
| CE13 | Desempenho | E1 + E2 por bloco, tpol | ≤ 2× R9 e < 30 s (como C13) |
| CE14 | SQL puro | Leitura estática do fragmento | Sem `lower/upper/initcap`, sem DDL/extensão/função criada; barras só em `E''` |
| CE15 | Processo | git | Congelamento antes do código; complementares e supersede separados |
| CE16 | Reprodução | `verifica-reproducao-e2.sh` | 100 % das verificações |

## 6. Riscos de falso positivo e falso negativo

| # | Risco | Tipo | Evidência | Mitigação |
|---|---|---|---|---|
| R-N1 | `key` de negócio sem qualificador conhecido (`city_key`, `subject_key`, `version_key`, `poi_key`, `doc_key`, `level_key`, `supersedes_key`) dá AMBIGUO | FP (na E3, via R2) | 19 AMBIGUO entre os 79 reais | Hoje 0 em comparação direta com literal (projeção). Ampliar o QUALIFICADOR DE NEGÓCIO só com caso congelado positivo e negativo (D-E2-7) |
| R-N2 | Funções e tabelas com nome sensível (`log_stay_authorization_change`, `decrypted_secrets`) | FP | Inventário (posições `funcao`) | Posição FUNCAO/MEMBRO_QUALIFICADO marcada; a E3 não usa como gatilho |
| R-N3 | `lease_token`, `p_token` (token de controle, não credencial) dão FORTE | FP | Inventário | Aceito: token é núcleo forte. Só vira FP se encontrar literal (hoje 0) |
| R-N4 | Homóglifos (`pаssword` com letra cirílica) | FN | N44 | Letra não ASCII misturada a ASCII → AMBIGUO (D-E2-3) |
| R-N5 | Nome sensível montado por `format()`/`concat_ws` com separador, ou vindo de variável | FN | F06, F04 | Fora da E2: R8 (E3) e G6. A anotação diz `NAO_DOBRAVEL` |
| R-N6 | Sinal só no corpo de função (dólar), que a E1 trata como um token | FN | Limitação da E1 | Fora do escopo da E2; as funções são analisadas pelo campo `definicao` inteiro (texto, modo r9) |
| R-D1 | Decodificação de bytes crus depende da codificação do banco | FN/FP | D10, D20 | Só decodifica UTF-8 estrito; confirmar `server_encoding` de produção (D-E2-9) |
| R-D2 | `UESCAPE` permite qualquer caractere de escape | FN | D19 | Mantido no G5 de forma permanente (recomendação) |
| R-A1 | O alinhamento aceita uma cobertura que não é da R9 (por exemplo, o marcador veio do próprio texto) | FN | — | Exigir esqueleto idêntico e marcador só onde o texto tinha literal; texto que já contém `[omitido` → INDETERMINADO |
| R-A2 | A R9 muda a estrutura (colapso) de outra forma | FP de `INDETERMINADO` | A05 | `INDETERMINADO` é falha fechada; custo medido na E2 sobre a regressão |
| R-L1 | Léxico incompleto (componente novo no código real) | FN | — | CE9 re-roda o inventário a cada coleta; um nome novo com fragmento sem classe congelada falha o critério |

## 7. Projeção sobre o material real (já medida, sem código da E2)

- 1.276 identificadores distintos em funções, políticas, expressões armazenadas e corpus; 79 com fragmento sensível.
- 794 comparações ou atribuições diretas entre identificador e literal: 100 % com identificador NENHUM.
- 24 segmentos dinâmicos reais (revisão E1): todos com literais neutros, devem sair `NEUTRO`.

**Conclusão:** a E2, como especificada, não deve introduzir anotação sensível em código real fora dos casos já
conhecidos. Isso é uma projeção e será medido de fato no CE9.

## 8. Decisões pendentes (para o auditor/titular, antes do congelamento)

| # | Decisão | Recomendação |
|---|---|---|
| D-E2-1 | Conflito entre os passos 7 ("núcleo + desconhecido → AMBIGUO") e 8 ("palavra sensível só como modificador → FRACO") da 5.3. Afeta `session_user`, `p_permitted_session_users`, `log_stay_authorization_change`, `credentials_released_by` | Manter a ordem do v3 (7 antes de 8 → AMBIGUO) e tratar funções por posição (R-N2); é o lado seguro |
| D-E2-2 | Plural `authorizations` não está no léxico (`credential(s)`, `secret(s)` estão) | Não incluir: aparece só em nomes de função ou tabela reais; incluir exigiria casos congelados |
| D-E2-3 | Homóglifos | Letra não ASCII misturada a letras ASCII no mesmo componente → AMBIGUO |
| D-E2-4 | Espaço como separador em identificador entre aspas (`"api key"`) | Sim |
| D-E2-5 | Funções SQL sem parênteses (`session_user`, `current_user`…) | Lista fechada → posição FUNCAO_SEM_PARENTESES, classe NENHUM para fins de gatilho |
| D-E2-6 | Dobrar `concat`/`concat_ws` só de literais | Sim para `concat`; `concat_ws` só se o separador for literal |
| D-E2-7 | Ampliar QUALIFICADOR DE NEGÓCIO (`city`, `subject`, `level`, `version`, `poi`, `doc`, `supersedes`) | Não agora: hoje não há exposição (projeção 0). Reavaliar com dados da E3 |
| D-E2-8 | Conflito G6 × oráculo (5 casos) | Opção (b), porque o oráculo não pode mudar: o G6 cede quando `R9_COBRE`/máscara R cobre o segmento. Desenho na E3, aplicação na E4 |
| D-E2-9 | Decodificação de bytes crus e liberação futura do G5 | Exige `show server_encoding` em produção, consulta só leitura feita pelo titular. Liberação só na E4, na ordem da revisão E1 §5; `UESCAPE` nunca |
| D-E2-10 | Classe do valor dobrado/decodificado conta como "literal-nome" para G6/R6? | Sim, na anotação; o uso é decidido na E3 |

## 9. Parecer

**Desenho da E2 pronto para auditoria independente. Não está aprovado nem autorizado.**

A especificação cobre os seis requisitos pedidos (S1–S6) sem antecipar a E3:

- a E2 só anota;
- G5, G6 e G8 ficam como estão;
- o oráculo não muda.

A matriz de 147 casos está conferida contra o PostgreSQL e contra o material publicado. O material real indica
exposição projetada zero.

Antes do congelamento, faltam:

- a decisão das pendências D-E2-1 a D-E2-10;
- a consulta de codificação de produção (D-E2-9), se a decodificação de bytes crus entrar no escopo.

## Anexo · Arquivos e reprodução

| Arquivo | Papel |
|---|---|
| `REGISTRO-ENCERRAMENTO-E1.md` | Encerramento formal da E1 |
| `DESENHO-E2.md` | Este documento |
| `gen_matriz_e2.py` → `matriz-e2-proposta.tsv` | Matriz proposta (147 casos) |
| `verifica-matriz-e2.py` | Confere a matriz no PostgreSQL local e no material publicado (65/65) |
| `extrai-identificadores-e2.py` → `inventario-identificadores-reais.tsv` | Inventário real com classe proposta (usa o lexer aprovado da E1) |
| `projeta-exposicao-e2.py` → `projecao-exposicao-e2.tsv` | Pares identificador × literal no código real |
| `verifica-desenho-e2.sh` | Reprodução deste pacote |
| `SHA256SUMS` | Hashes |

Reprodução: `PSQL="runuser -u postgres -- psql" bash verifica-desenho-e2.sh <auditoria/ de 2e59ed3>`. Requer o
PostgreSQL local com o banco `t3` e esta branch em checkout.

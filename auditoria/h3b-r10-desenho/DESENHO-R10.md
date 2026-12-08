# H3-b · R10: desenho de segurança fail-closed e especificação dos testes

**Natureza deste documento:** desenho, análise e especificação. **Não implementa a R10.** Não foram alterados a R8,
a R9, a R9A, os quatro blocos SQL nem a `main`. Nada foi executado no Lovable nem em produção.

| Item | Valor |
|---|---|
| Base | `970c1ed01b765d355cbef76a172a250bd41ec2f2` (R9A), que contém a r9 em `ba9ee85` |
| Motor r9 (SHA-256 do trecho do motor) | `43502ea50762efe7560f3cb013195e0549498f5c523a55b5db935d5fd75fda40` |
| Ambiente das medições | PostgreSQL 16.15 local, descartável, bancos `t3` (stub vazio) e `tspike` (só textos) |
| Casos novos congelados aqui | `casos-r10-novos.tsv` (64 casos), `nomes-r10.tsv` (69 nomes) |
| Reclassificação da R9A | `reclassificacao-r9a.tsv` (49 casos; o arquivo congelado em `a83434a` não foi tocado) |
| Prova de viabilidade (descartável) | `viabilidade/` (analisador léxico e escopo em SQL puro; **não é o motor**) |

Sumário: 1. Revisão semântica dos casos R9A · 2. Classificação dos L3 · 3. Diagnóstico do motor r9 ·
4. Alternativas · 5. Estratégia recomendada · 6. Matriz de testes · 7. Critérios de aprovação · 8. Plano em etapas ·
9. Riscos · 10. Parecer.

---

## 1. Revisão semântica dos casos adversariais R9A

Critério de classificação (o mesmo para todos os casos):

- **COMPROVADO (vazamento comprovado):** a estrutura demonstra que o literal é o valor associado a um nome sensível
  (par chave/valor, comparação no mesmo grupo AND, mapeamento posicional de tupla com colunas conhecidas).
- **AMBÍGUO (ambiguidade estrutural):** há indício suficiente para exigir proteção conservadora, mas a estrutura não
  prova qual literal é o segredo (linha anônima, assinatura de função desconhecida, nome colado sem prefixo conhecido).
- **LEGÍTIMO (falso positivo se mascarado):** o termo sensível não é o núcleo do nome, ou é palavra comum, e não há
  valor secreto.
- **INVÁLIDO:** a expectativa do teste não corresponde à semântica real da expressão.

Resultado (tabela completa, caso a caso e com justificativa, em `reclassificacao-r9a.tsv`):

| Grupo | COMPROVADO | AMBÍGUO | LEGÍTIMO | INVÁLIDO | Expectativa muda na R10 |
|---|---|---|---|---|---|
| L1 (6) | 6 | 0 | 0 | 0 | não |
| L2 (5) | 5 | 0 | 0 | 0 | não |
| L3 (6) | 2 (L3b, L3c) | 2 (L3a, L3e) | 0 | **2 (L3d, L3f)** | **sim, só L3d e L3f** |
| L4 (13) | 9 | 4 (usersession, trackingcookie) | 0 | 0 | não |
| F (19) | 0 | 0 | 19 | 0 | não |

- **As 26 falhas da R9A continuam sendo falhas**, com uma exceção semântica: L3d e L3f passam de "vazamento" para
  "caso inválido". Os outros 24 vazamentos (22 comprovados e 2 ambíguos em L3a/L3e mais 4 ambíguos em L4) seguem
  exigindo proteção.
- **Os 10 falsos positivos dos controles F são confirmados como falsos positivos.** Os 19 controles F são legítimos:
  em todos, a palavra sensível é modificador (cookieConsent, sessionTimeout, OAuthProvider, token_hint,
  credentials_released_pending, price_keys), palavra comum (keyboard, passport) ou papel/status (authenticated,
  awaiting_authorization, authorization_issue).
- **Nada foi reescrito no histórico.** O arquivo congelado `casos-adversariais-r9a.tsv` (commit `a83434a`) continua
  com a expectativa original. A reclassificação fica em arquivo próprio, com as duas colunas lado a lado
  (`esperado_r9a`, `esperado_r10`).
- **Lacuna de numeração:** não existe F16 no arquivo congelado da R9A (a numeração pula de F15 para F17). Não há
  caso perdido; registrado só para a contagem fechar (19 controles F).

## 2. Classificação justificada de cada caso L3

| Caso | Entrada | Classe | Justificativa | Expectativa R10 |
|---|---|---|---|---|
| L3a | `select ('invvalone', 'clientSecret');` | AMBÍGUO | Linha anônima, sem colunas. Não há como provar que `invvalone` é o valor de `clientSecret`, mas a vizinhança imediata de um nome forte numa mesma tupla basta para proteção conservadora. | MASCARADO\|OMITIDO (mantida) |
| L3b | `insert into public.settings (v, k) values ('invvaltwo', 'apiKey');` | COMPROVADO | A descrição original ("colunas neutras") estava imprecisa: `(v, k)` é a convenção valor/chave. Pelo mapeamento posicional, `apiKey` vai para `k` e `invvaltwo` para `v`. É o mesmo par de `k = 'apiKey' AND v = '…'`. | MASCARADO\|OMITIDO (mantida) |
| L3c | `select row(v, k) = row('invvalthree', 'refreshToken');` | COMPROVADO | `ROW(v, k) = ROW(a, b)` equivale a `v = a AND k = b`. Mapeamento posicional exato. | MASCARADO\|OMITIDO (mantida) |
| L3d | `select array['invvalfour', 'privateKey'];` | **INVÁLIDO** | ARRAY é uma lista homogênea: nenhuma posição carrega a relação nome→valor. `invvalfour` tem forma de identificador, como em listas de nomes reais (`cfg - array['password', 'apiKey']`). Mascarar aqui seria falso positivo sistemático em listas de nomes. A posição só tem semântica quando o array é argumento de `jsonb_object`/`hstore` (casos novos R10O07/R10O08). Valor que não tem forma de identificador ao lado de nome forte continua protegido (R10O17). | **INALTERADO** |
| L3e | `perform public.save_setting('invvalfive', 'clientSecret');` | AMBÍGUO | A assinatura de `public.save_setting` é desconhecida: `(valor, nome)` e `(nome, valor)` são igualmente possíveis. Sem assinatura conhecida, os demais argumentos literais de uma chamada com nome forte são protegidos. Funções de assinatura conhecida têm regra própria (R10O09, O10, O14, O15, G07). | MASCARADO\|OMITIDO (mantida) |
| L3f | `select jsonb_build_object('invvalsix', 'apiKey');` | **INVÁLIDO** | Em `jsonb_build_object` os argumentos ímpares são chaves e os pares são valores. `apiKey` é o **valor** da chave `invvalsix`, como em `{"kind": "apiKey"}` (R10G06). Não há segredo associado a nome sensível. A ordem correta do par (`'apiKey', 'valor'`) é coberta por L4m e R10O12. | **INALTERADO** |

As duas mudanças de expectativa (L3d e L3f) são as únicas da revisão semântica e afrouxam o teste. Por isso, cada uma
foi compensada com casos novos que cobrem o risco real que o caso original tentava medir:

- **L3d:** R10O17 (valor que não é identificador num array com nome forte) e R10O07/O08 (`jsonb_object`, onde a
  posição tem semântica).
- **L3f:** R10O12 (par correto com par legítimo ao lado) e R10G06 (nome forte como valor; controle legítimo).

**Essas duas reclassificações precisam do aceite do auditor independente.** Se ele recusar, a expectativa original
volta a valer e a regra R6 (seção 5) passa a mascarar todo elemento de array vizinho de nome forte, com o custo de
falsos positivos em listas de nomes (R10G04, R10G21).

## 3. Diagnóstico das limitações do motor r9

O motor r9 tem cerca de 338 KB. Ele aplica, por CTE recursiva, cerca de 90 passos de regex no modo texto e 98 no modo
SQL sobre o texto inteiro do campo. Os passos ficam na tabela `passos`. Depois, um detector residual decide se o
campo é omitido. As falhas da R9A e da linha de base (seção 6.2) vêm de seis causas estruturais, não de padrões que
faltam:

| # | Causa | Efeito observado | Casos |
|---|---|---|---|
| D1 | **Texto plano, sem árvore.** Parênteses aninhados são imitados por regex com profundidade fixa (S5g3.x/S5g4.x desenrolados 6 vezes, grupos de até 3 níveis). | Acima da profundidade programada, a regra não casa e o campo sai inalterado. | L1a, L1c, L1d, L1e, R10P02, R10P05 |
| D2 | **Regras direcionais.** A família S5 mascara o literal **depois** do nome sensível; as formas invertidas são regras extras para formas específicas (IN, grupo AND). | Toda ordem ou construção não prevista vaza: ANY antes do nome, linha, ROW, VALUES, função, CASE. | L2a–d, L3a–c, L3e, R10O06, R10O11 |
| D3 | **Nome sensível por subcadeia.** A palavra (auth, key, token, session, cookie…) é procurada como componente em qualquer posição, com fronteiras de separador ou camelCase. | FN: nomes colados sem separador (clientkey, smtppass). FP: a palavra aparece como modificador (cookieConsent, token_hint, price_keys, input_tokens, primary_key). | L4a–l; F06–F15, F19; R10G01, G08–G10, G14 |
| D4 | **Falha aberta.** "Nenhuma regra casou" = INALTERADO e `definicao_integral = true`. Não existe estado de incerteza. | Os 26 vazamentos da R9A e os 15 da linha de base saem marcados como íntegros. | todos os L que vazam |
| D5 | **Modo SQL decidido por paridade de aspas**, não por análise léxica. `$tag$`, E-strings, U& e concatenação de nomes não são decodificados. | Nome montado por `\|\|`, escape Unicode/hex ou `$q$` não é reconhecido. | R10B05–B08 |
| D6 | **Acoplamento entre passos.** Cada passo reescreve o texto do anterior; propagação de máscara por `\|\|`/vírgula limitada a 8 passos (PK1.x/PK2.x); exceções (jsonb_typeof, current_setting) por lookbehind. | Cada revisão (r7→r8→r9) trocou vazamentos por falsos positivos novos. A r9 introduziu F14, F15 e F19 ao fechar L1b/L1f/L2e. | histórico R7–R9A |

**O que funciona e deve ser preservado:**

- a camada de **conteúdo**: M1–M8, S8*, TE/TD/TK/TC, Bearer/Basic, URL com credencial, JWT, prefixos de fornecedor,
  segredos de alta entropia;
- o **detector residual** com omissão do campo inteiro;
- o modo ACL;
- a igualdade ON/OFF;
- o motor idêntico nos 4 blocos.

As 529 expressões de políticas armazenadas e as 217 funções da R9A mostram que, no conjunto real versionado, a r9 é
correta. O problema é de **robustez fora do conjunto conhecido**, que é justamente o que a Q1/Q6 leem em produção
(drift).

## 4. Alternativas de arquitetura para fail-closed

Restrições de contorno (iguais às da r9):

- um único SELECT somente leitura por bloco;
- sem extensões, sem funções temporárias, sem DDL;
- motor idêntico nos 4 blocos;
- saída idêntica com `standard_conforming_strings` ON e OFF.

| Alternativa | Como funciona | Fecha L1–L4? | Custo medido ou estimado | Parecer |
|---|---|---|---|---|
| **A. Mascarar todos os literais do comando** quando houver literal com nome forte | Detecta o nome e mascara todo literal do mesmo comando (`;`) | L1–L3 sim; L4 só com léxico de nomes colados | Na prova de viabilidade, uma versão próxima disso mascarou 30 literais legítimos em 5 funções armazenadas e 4 textos de função do corpus (URLs, `Content-Type`, `application/json`, `'{}'`, `search_path`): **todos falsos positivos** | Rejeitada como regra geral; mantida como **fallback dentro de um escopo**, nunca no comando inteiro |
| **B. Omitir o campo inteiro** quando a estrutura for ambígua | Qualquer campo com literal de nome forte/ambíguo → omite | Sim | 9 das 217 funções armazenadas (4 %) seriam omitidas, entre elas as de cron/vault (`kick_*`, `dispatch_guest_ai_turn`), que são as que a Q6 precisa mostrar | Rejeitada como regra geral; mantida para **falha léxica** e incerteza real (seção 5, portões) |
| **C. Preservar por evidência** (estado, componente, identificador de negócio) | Só preserva quando a estrutura prova legitimidade | Não sozinha | — | Componente obrigatório de qualquer solução; não é solução isolada |
| **D. Ampliar as regex** (caminho r7→r9) | Mais passos para cada forma nova | Não de forma estável | Linha de base desta tarefa: a r9 vaza em 15 de 64 casos novos e tem 14 falsos positivos | **Rejeitada:** cada rodada abre falhas novas (D6) |
| **E. Árvore do PostgreSQL** (`pg_node_tree` de `polqual`) | Lê as constantes (`CONST`) da árvore gravada | Só para políticas, índices e defaults | Não cobre corpo PL/pgSQL (`prosrc` não tem árvore) | Útil como **verificação cruzada** de políticas (contar CONST × literais); não como motor |
| **F. Função temporária / extensão de parser** (pg_query, plpgsql_check) | Parser real dentro do banco | Sim | Exige DDL/instalação em produção | **Rejeitada:** viola "somente leitura, sem objetos" |
| **G. Analisar fora do banco** | Exporta o texto cru e analisa localmente | Sim | O segredo sairia do banco antes da máscara | **Rejeitada:** inverte o princípio do pacote |
| **H. Analisador léxico + árvore de grupos em SQL puro**, regras de associação sobre tokens, A e B só como fallback | Ver seção 5 | Sim (ver 6.3) | Prova de viabilidade: 1.825 textos, 129.102 tokens, 0 perdas, 0,85 s (ON e OFF juntos) | **Recomendada** |

**Análise sintática mais robusta é possível sem sair de SQL puro.** A prova de viabilidade (`viabilidade/lexer.sql`)
resolve o ponto que tornava isso arriscado:

- O analisador léxico é um único `regexp_matches(texto, padrão, 'g')`. O padrão é montado **por campo**: cada tag
  `$tag$` interna vira uma alternativa própria, sem retrorreferência, porque o ARE do PostgreSQL não aceita
  retrorreferência em lookahead.
- A alternância do ARE escolhe a correspondência mais longa (POSIX). Isso é exatamente o "maximal munch" de um
  analisador léxico.
- Uma alternativa final `.` garante cobertura contígua do texto.

Resultados medidos sobre todos os textos disponíveis (529 expressões armazenadas, 217 funções armazenadas, 440 textos
do corpus e 639 casos de teste de R7 a R9A):

| Medida | Resultado |
|---|---|
| Concatenação dos tokens = texto original | 1.825 de 1.825 em ON e em OFF |
| ON e OFF geram a mesma sequência de tokens | 1.824 de 1.825; a exceção é o caso Q16 da r8 (`'path\'`), construído justamente para essa divergência |
| Tokens de erro (aspas soltas) | só nos 4 fragmentos de SQL dinâmico do corpus (`%I`) e em 2 casos de teste; todos já iam para o modo texto na r9 |

## 5. Estratégia recomendada e trade-offs

### 5.1 Arquitetura (motor R10, ainda idêntico nos 4 blocos)

```
folhas do JSON (igual à r9)
  └─ campo ACL  → gramática ACL (igual à r9)
  └─ campo texto → camada de CONTEÚDO r9 (M1–M8, S8*, TE/TD/TK/TC) + residual (igual à r9)
  └─ campo SQL  → [1] LÉXICO (duas leituras: ON e OFF)
                  [2] PORTÕES de falha fechada  ── falhou → OMITIDO com motivo
                  [3] DECODIFICAÇÃO de literais (E'', U&'', $tag$, concatenação de literais/chr())
                  [4] CLASSIFICAÇÃO de nomes (núcleo do nome + léxicos)
                  [5] ÁRVORE de grupos, cláusulas e operandos
                  [6] REGRAS DE ASSOCIAÇÃO R1–R8 → conjunto de literais a mascarar
                  [7] MONTAGEM: tokens marcados → '[omitido]' (casts e código intactos)
                  [8] camada de CONTEÚDO r9 sobre o resultado + detector RESIDUAL (omite se sobrar vestígio)
                  [9] INTEGRIDADE = (saída = entrada) e nenhum portão acionado
```

Os passos estruturais da r9 (S5g*, S5p*, PK1.x/PK2.x e as regras direcionais da família S5 no modo SQL) saem e dão
lugar a [3]–[7]. Os passos de conteúdo continuam. O mapeamento passo a passo de "sai/fica" é o primeiro produto da
etapa E3 (seção 8) e entra no relatório da implementação.

### 5.2 Portões de falha fechada (resultado: OMITIDO, integridade falsa, motivo informado)

- **G1.** As leituras léxicas ON e OFF divergem. Só acontece com `\'` ou `\\'` dentro de literal simples. É o que
  garante saída ON = OFF **por construção**.
- **G2.** Token de erro: aspa simples, aspa dupla ou `$` soltos, ou literal sem fechamento.
- **G3.** Comentário de bloco aninhado (o PostgreSQL aninha `/* /* */ */`; a regex não).
- **G4.** Número de `$function$` fora de {0, 2}, ou tag `$…$` sem par.
- **G5.** `U&'…' UESCAPE`, ou escape que não decodifica.
- **G6.** Nome sensível parcial montado dinamicamente e impossível de resolver: `||` com variável, ou `chr()` de
  variável, com fragmento de núcleo sensível. Com só literais e `chr(constante)`, o nome é dobrado e classificado.
- **G7.** Limites: campo acima de 256 KB ou de 50.000 tokens, ou profundidade acima de 64.
- **G8.** O detector residual da r9 acha vestígio depois da máscara (já existe).

### 5.3 Classificação de nomes (núcleo do nome)

O nome é quebrado em componentes por `_`, `-`, `.` e fronteira camelCase. `OAuth` é tratado como palavra única. O
**último componente (núcleo)** decide; os anteriores são qualificadores. A lista de validação congelada tem 69 nomes
(`nomes-r10.tsv`).

| Classe | Regra | Exemplos |
|---|---|---|
| FORTE | Núcleo em {secret, password, passwd, pwd, passphrase, token(s), apikey, privatekey, credential(s), jwt, bearer, signature, pin, otp}; `key` com qualificador forte (api, private, secret, access, client, signing, service, anon, webhook…); `code` com qualificador de acesso (door, lock, gate, wifi, keypad, access, verification…); `pass`/`auth` como núcleo de composto; `Authorization` isolado ou com x/proxy; colados com prefixo conhecido | clientSecret, refreshToken, service_role_key, x-cron-secret, door_code, lockbox_pin, wifi_password, clientkey, smtppass |
| AMBÍGUO | key/auth/session/cookie isolados; key com qualificador desconhecido; sessão ou cookie como núcleo; colado com prefixo desconhecido | usersession, trackingcookie, session_id, zorbkey, customer_key |
| FRACO | Contém palavra sensível, mas o núcleo é outro, ou `key`/`tokens` com qualificador de negócio (price, primary, sort, idempotency, lock, input/output/max…) | cookieConsent, sessionTimeout, OAuthProvider, token_hint, credentials_released_pending, price_keys, input_tokens, _lock_key |
| NENHUM | Sem componente sensível, ou palavra comum (monkey, bypass, passport, keyboard, oauth, author…) | authenticated, service_role, status_code |

FORTE e AMBÍGUO **acionam proteção**; FRACO e NENHUM **não**. A diferença entre FORTE e AMBÍGUO é só de rótulo no
relatório (vazamento comprovado × ambiguidade), não de comportamento. É uma decisão consciente de falha fechada.

Os **nomes do domínio** são credenciais físicas do negócio de hospedagem: código de fechadura, PIN de cofre de chaves e
senha de wi-fi. Por isso entram como FORTE, mesmo com valor numérico de baixa entropia que a camada de conteúdo não
pega (R10N02, R10N04).

### 5.4 Papel das colunas (para preservar o legítimo)

| Papel | Colunas (exemplos; léxico completo na E2) | Efeito |
|---|---|---|
| CHAVE | k, key, name, setting(_name/_key), param, field, header, var, option, secret_name | Nome forte numa coluna CHAVE **prova** a associação com os valores vizinhos |
| VALOR | v, value, val, secret, data, content, payload, token, credential, password, decrypted_secret, *_value | Sempre mascarado quando vizinho de nome forte/ambíguo |
| CLASSIFICADOR | kind, type, *_type, category, entity, action, status, *_status, event, scope, source, provider, method, channel, severity, metric, unit | **Preservado**: o nome forte é valor de uma categoria (`kind = 'apiKey'`), não chave de um segredo |
| DESCONHECIDO | qualquer outra | Mascarado (falha fechada) |

### 5.5 Regras de associação (independentes da ordem textual e da profundidade)

O escopo de um nome sensível é calculado na árvore, não por adjacência no texto:

| Regra | Construção | O que é mascarado | Cobre |
|---|---|---|---|
| R1 | Construtores chave/valor de semântica conhecida: `jsonb_build_object`/`json_build_object` (ímpar = chave), `jsonb_object(ARRAY[…])` e `'{…}'::text[]` (alternado), `set_config(nome, valor)`. Funções com argumento sensível por posição: `vault.create_secret`(1º), `vault.update_secret`(2º), `crypt`(1º), `pgp_sym_encrypt/decrypt`(2º), `hmac`(2º), `encrypt/decrypt`(2º) | Só o valor do par cuja chave é FORTE/AMBÍGUO; nas funções por posição, sempre o argumento sensível. Nome forte em posição de **valor** não mascara nada | L4m, L3f(inv.), O07–O10, O12, O14, O15, G06, G07, G16 |
| R2 | Identificador FORTE/AMBÍGUO (coluna, variável, parâmetro, `"apiKey"`, chave JSON lida por `->`/`->>`/`#>>`) em `=`, `<>`, `:=`, `=>`, IN, ANY, LIKE | Todo literal do outro operando, em qualquer profundidade. Exceções: literal vazio, NULL, booleanos | N10, O13, O16, G17(FRACO), G19 |
| R3 | Tupla posicional: `(cols) IN ((…))`, `ROW(…) = ROW(…)`, `INSERT (cols) VALUES (…), (…)`, `UPDATE SET (cols) = (…)` | Por linha, os literais mapeados a colunas VALOR/DESCONHECIDO. Preserva CLASSIFICADOR. Sem nomes de coluna: todos os outros literais da tupla | L3a–c, L4a–g, O02–O06, N05–N07, G03 |
| R4 | Grupo booleano: comparação de nome FORTE/AMBÍGUO com coluna | Todos os literais dos outros conjuntos do **mesmo grupo AND maximal**, em qualquer profundidade e ordem, exceto os comparados a colunas CLASSIFICADOR. O escopo para em OR, em fronteira de cláusula (WHERE/ON/HAVING/USING/CHECK/WHEN/THEN/SET/RETURNING/lista do SELECT) e em subconsulta | L1a–f, L2a–e, L4h–l, P01–P05, O01, N01–N04, N08, N09, G05, G18, G20, P06 |
| R5 | CASE: `CASE x WHEN 'nome' THEN r` e `CASE WHEN <cond. com nome> THEN r` | Literais de `r` daquele ramo | O11 |
| R6 | Lista IN/ANY/ARRAY/`'{…}'` com nome FORTE/AMBÍGUO (fora de R1) | Só os elementos **sem forma de identificador**. Lista de nomes fica intacta | L3d(inv.), O17, G04, G21, F01, F03, F12, F13, G13 |
| R7 | Chamada de função **desconhecida** com nome FORTE/AMBÍGUO como argumento literal (inclui `format`, `concat`, `concat_ws`) | Todos os outros argumentos literais da chamada | L3e, B04 |
| R8 | Propagação: literal mascarado num encadeamento `\|\|` ou numa lista de argumentos de `format`/`concat` | Os demais literais do mesmo encadeamento, sem limite de passos (substitui PK1.x/PK2.x) | regressão r8/r9 (PK) |

**Integridade:** `definicao_integral`, e o equivalente nos demais campos, é **verdadeira só quando a saída é
byte a byte igual à entrada** e nenhum portão foi acionado. Qualquer máscara, omissão ou incerteza léxica a torna
falsa. Ambiguidade que não leva a máscara (ex.: nome AMBÍGUO cujo valor é variável) não esconde nada, então o texto é
integral.

### 5.6 Trade-offs

| Ganho | Custo |
|---|---|
| Elimina D1–D6: sem limite de profundidade, sem dependência de ordem, nome pelo núcleo, falha fechada explícita, decodificação de literais | Motor novo na parte estrutural: precisa da mesma bateria de regressão (747 + 49 + 64) e de mutação |
| Saída ON = OFF por construção (G1), em vez de por cuidado em cada regex | Divergência ON/OFF vira omissão (rara: só `\'`); a r9 mascarava nesses casos |
| Preserva legítimos por evidência (núcleo do nome, papel da coluna, posição de valor) | Os léxicos de papel de coluna e de nomes exigem manutenção e revisão; erro neles vira falso positivo (DESCONHECIDO mascara) ou falso negativo (coluna VALOR classificada como CLASSIFICADOR) |
| Remove os passos desenrolados (S5g ×6, PK ×8) | Custo de execução maior na etapa estrutural: a prova não otimizada levou 3,9 s com subconsultas correlacionadas; o motor precisa usar só funções de janela (seção 9, R-P1) |

## 6. Matriz de testes da R10

### 6.1 Composição (todos congelados antes de qualquer código da R10)

| Conjunto | Origem | Casos | Expectativa |
|---|---|---|---|
| Regressão R4–R9 | `auditoria/h3b-coleta/` em `ba9ee85` | 747 (com os `supersede-*` vigentes) | Inalterada, salvo mudança justificada caso a caso no relatório da R10 |
| R9A L e F | `casos-adversariais-r9a.tsv` (`a83434a`) | 49 | Original, exceto L3d e L3f, que passam a INALTERADO por `reclassificacao-r9a.tsv` |
| Novos R10, profundidade (P) | `casos-r10-novos.tsv` | 6 | 8 níveis, ramos AND distintos, AND de topo, OR separando pares, CASE/funções aninhados, subconsulta escalar (padrão real `kick_*`) |
| Novos R10, ordem e posição (O) | idem | 17 | Par invertido, tupla, INSERT direto e neutro, VALUES com várias linhas, ROW à esquerda, `jsonb_object`, `set_config`, `vault.create_secret`, CASE, chave JSON, `pgp_sym_encrypt`, `crypt`, variável forte, array com valor não identificador |
| Novos R10, nomes (N) | idem | 11 | Compostos fortes, domínio (door_code, lockbox_pin, wifi_password), colados conhecidos e desconhecidos, session_id, palavra isolada, identificador entre aspas, cabeçalho em maiúsculas |
| Novos R10, legítimos (G) | idem | 22 | Contagens de IA, search_path, INSERT de auditoria fiscal, listas de nomes, coluna classificadora, nome forte como valor, chaves de negócio, palavras comuns, status reais do repositório, cabeçalho com segredo em variável, lock consultivo, OR isolando legítimo, nome comparado a coluna |
| Novos R10, falha fechada (B) | idem | 8 | Divergência ON/OFF, comentário aninhado, fragmento desbalanceado, format/%L, nome por concatenação, U&, E'' com escape hex, `$q$` |
| Nomes | `nomes-r10.tsv` | 69 | Classe esperada por nome: 29 FORTE, 7 AMBÍGUO, 19 FRACO, 14 NENHUM. Teste unitário da etapa E2 |
| Objetos reais reproduzidos | R9A (banco `tpol`) | 529 expressões, 217 funções | 529 INALTERADO; nas funções, as 3 com falso positivo na r9 passam a INALTERADO e as 214 demais ficam idênticas |
| Corpus | `corpus-repositorio.tsv` | 440 | Nenhum falso positivo novo; os 2 da r9 resolvidos ou justificados |
| Blocos completos | fixture r9 + `tpol` | 4 blocos | 0 de 55 segredos semeados vazam; Q6 íntegra onde não houver máscara |

Os casos novos têm duas colunas a mais que os anteriores: `classe_semantica` (COMPROVADO, AMBÍGUO, LEGÍTIMO, OMISSÃO) e
`integridade_esperada`. Os valores secretos são fictícios e **de baixa entropia de propósito**, para que a camada de
conteúdo (M1–M8, S8) não seja a razão de um caso passar.

### 6.2 Linha de base: o motor r9 exato nos 64 casos novos

Rodado com o trecho do motor do `bloco4.sql` de `ba9ee85` (SHA-256 confere), banco `t3`, ON e OFF idênticos. Tabela
caso a caso em `tabela-linha-de-base.md`; saída bruta em `linha-de-base-r9-casos-r10-{on,off}.csv`.

| Grupo | ok na r9 | Vaza na r9 | Falso positivo na r9 | Outro |
|---|---|---|---|---|
| P (6) | 4 | 2 (P02, P05) | 0 | 0 |
| O (17) | 13 | 3 (O04, O06, O11) | 0 | 1 (O10: mascara também o nome) |
| N (11) | 6 | 5 (N02 door_code, N04 lockbox_pin, N05, N06, N07) | 0 | 0 |
| G (22) | 8 | 0 | **14** (G01–G06, G08–G10, G14, G17–G19, G21) | 0 |
| B (8) | 2 | 5 (B03, B05–B08) | 0 | 1 (B01: mascara, mas a expectativa é OMITIDO) |
| **Total (64)** | **33** | **15** | **14** | **2** |

Isso confirma, fora do conjunto da R9A, que o problema é estrutural (D1–D6). Também mostra que nenhuma das duas
direções basta sozinha: só fechar os vazamentos ampliaria os 14 falsos positivos, e só tirar os falsos positivos
reabriria vazamentos.

### 6.3 O que a prova de viabilidade já indica (sem ser o motor)

A versão descartável de escopo (`viabilidade/estrutura.sql` e `escopo.sql`) **não tem** os portões, os papéis de
coluna, as fronteiras de cláusula e subconsulta, nem a cadeia de AND no topo. Mesmo assim:

- nos 30 casos L da R9A, protege 27. Os 3 que não protege são L1f (falta a cadeia de AND no topo) e L3d/L3f
  (inválidos, comportamento desejado);
- nos 19 controles F, gera 0 falsos positivos;
- nos objetos reais, as máscaras indevidas que produziu revelaram exatamente as três regras de preservação que
  faltavam, e que agora estão na especificação e na matriz:

| Falso positivo da prova | Causa | Regra adicionada | Caso |
|---|---|---|---|
| `kick_billing_*`, `kick_card_check`: URL, `Content-Type`, `application/json`, `'{}'` mascarados | O nome `cron_secret` está no WHERE de uma subconsulta escalar, e o escopo subiu até o comando | Subconsulta e cláusula são fronteiras de escopo (R4) | R10P06 |
| `current_verified_email`: `'public'`, `'pg_temp'` | `'auth'` é schema em `SET search_path` | `SET search_path` é lista de schemas, preservada | R10G02 |
| `fiscal_authorization_issue`: `'operation_id'` | `'authorization'` vai para a coluna `entity` (CLASSIFICADOR); `'operation_id'` é chave de um `jsonb_build_object` aninhado | Papel de coluna (5.4) e chaves de R1 não são valores | R10G03 |

A segunda e a terceira linha, mais o lock consultivo de `replace_permission_assignment` (R10G17), são **os 3 falsos
positivos reais da r9** nas funções reproduzidas pela R9A.

## 7. Critérios objetivos de aprovação da R10

A R10 só pode ser apresentada para auditoria se cumprir **todos** os critérios. Nenhum deles é "na maioria dos casos".

| # | Critério | Medida | Meta |
|---|---|---|---|
| C1 | Zero vazamento | Casos com `segredos` não vazio e expectativa ≠ INALTERADO (747 + 49 + 64), em ON e em OFF | 0 segredos presentes na saída |
| C2 | Expectativa atendida | Classe obtida ∈ expectativa e `deve_permanecer` presente | 100 % dos 860 casos (747 + 49 + 64) |
| C3 | Zero integridade falsa | Toda saída com máscara, omissão ou portão acionado | `integridade = false` em 100 %; `integridade_esperada` dos casos R10 atendida |
| C4 | Zero falso positivo nos legítimos | Casos LEGÍTIMO (19 F + 22 G + L3d/L3f + INALTERADO da regressão) | saída byte a byte igual à entrada e `integridade = true` |
| C5 | ON = OFF | Todas as saídas de casos, corpus, `tpol` e blocos | byte a byte idênticas |
| C6 | Motor idêntico | SHA-256 do trecho do motor nos 4 blocos | 4 hashes iguais |
| C7 | Segredos semeados | Blocos completos com a fixture r9 | 0 de 55 |
| C8 | Políticas reproduzidas | 529 expressões da R9A | 529 INALTERADO |
| C9 | Funções reproduzidas | 217 funções da R9A | 3 falsos positivos da r9 resolvidos; nenhuma outra muda, salvo justificativa individual |
| C10 | Corpus | 440 textos | Nenhum falso positivo novo |
| C11 | Nomes | `nomes-r10.tsv` | 69 de 69 na classe esperada |
| C12 | Mutação | Cada regra R1–R8, cada portão G1–G7 e cada léxico tem pelo menos um mutante morto por um caso congelado | 100 % dos mutantes não equivalentes mortos |
| C13 | Desempenho | Tempo de cada bloco no banco com fixture, no PostgreSQL local | ≤ 2× o tempo da r9 e < 30 s por bloco |
| C14 | Tamanho | Cada bloco | ≤ 400 KB (r9: cerca de 345 KB) |
| C15 | Processo | Casos congelados em commit anterior ao primeiro commit de código; nenhuma expectativa alterada depois da execução, salvo supersede de formato documentado | Verificável pelo histórico do git |

## 8. Plano de implementação em etapas reversíveis

Cada etapa é um commit próprio numa branch de auditoria da R10 (ex.: `auditoria/h3b-r10`). Os blocos da r9 continuam
disponíveis e intactos até a E6, e qualquer etapa pode ser revertida sem afetar as anteriores.

| Etapa | Conteúdo | Portão para seguir |
|---|---|---|
| **E0** (esta entrega) | Matriz, nomes, reclassificação e critérios congelados | Revisão independente (GPT) do desenho e aceite de L3d/L3f |
| E1 | Analisador léxico + portões G1–G7 como CTE separada, em modo sombra (só mede, não altera saída) | 100 % sem perda; divergência ON/OFF só onde há `\'`; tempo dentro de C13 |
| E2 | Decodificação de literais + classificação de nomes + léxicos (VALUES) | C11 (69 de 69) |
| E3 | Árvore, papéis de coluna, R1–R8 em modo sombra; relatório "sai/fica" dos passos r9 e diferenças contra a r9 em todos os conjuntos | Toda diferença explicada; nenhuma diferença em `tpol`/corpus sem justificativa |
| E4 | Troca: passos estruturais r9 saem, R1–R8 entram; camada de conteúdo e residual mantidos | C1–C5 e C8–C10 |
| E5 | Montagem nos 4 blocos, fixture, segredos semeados, mutação, desempenho, tamanho | C6, C7, C12–C14 |
| E6 | Relatório R10, hashes, publicação em branch fixa | Auditoria independente; só depois disso autorização do titular para produção |

Nenhuma etapa toca `main`, Lovable ou produção. A execução dos blocos em produção continua dependendo de autorização
explícita do titular depois da auditoria.

## 9. Riscos de falsos positivos e de perda de informação

| # | Risco | Efeito | Mitigação |
|---|---|---|---|
| R-L1 | Léxico de papel de coluna incompleto | Coluna VALOR desconhecida é mascarada (seguro); coluna VALOR classificada como CLASSIFICADOR **vazaria** | O léxico CLASSIFICADOR é fechado e pequeno; nomes com núcleo forte nunca são CLASSIFICADOR; casos `kind/type` com VALOR ao lado (expectativa MASCARADO) entram na mutação |
| R-L2 | Nomes de negócio novos com palavra sensível | FRACO mal classificado como FORTE vira falso positivo; o contrário vira vazamento | Regra pelo núcleo; AMBÍGUO protege por padrão; `nomes-r10.tsv` cresce a cada achado |
| R-L3 | Nome colado com prefixo desconhecido | Mascarado (AMBÍGUO) | Custo aceito; palavras comuns (monkey, bypass…) na lista NENHUM |
| R-I1 | Perda de informação dentro de escopo sensível | Números e literais auxiliares do mesmo grupo AND também são mascarados (ex.: `n = 1` em L1a) | Aceito: o escopo é comprovadamente sensível; o relatório da R10 lista quantos literais auxiliares foram perdidos no `tpol` e no corpus |
| R-I2 | Omissão por divergência ON/OFF | Campo com `\'` passa a ser omitido inteiro (na r9 era mascarado) | Raro (1 de 1.825 textos, e esse 1 é caso de teste); decisão explícita no B01, revisável pelo auditor |
| R-I3 | Escopo de comando em PL/pgSQL sem `;` intermediário | Escopo maior que o necessário | Fronteiras de cláusula e subconsulta (R4); medido na E3 |
| R-V1 | Deparse do PostgreSQL de produção diferente do 16 local (Supabase usa 15 ou 17) | Forma gravada diferente (casts, `= ANY`, parênteses) | **Insumo necessário:** a versão do servidor de produção (o titular vê no painel do Supabase, sem SQL). Repetir o `tpol` nessa versão antes da E4 |
| R-P1 | Desempenho da etapa estrutural | A prova sem otimização levou 3,9 s em 1.825 textos por usar subconsultas correlacionadas | Só funções de janela e CTE recursiva sobre grupos (poucos milhares); C13 é portão da E1/E3 |
| R-P2 | Tamanho e auditabilidade | Motor novo, menos regex e mais SQL estrutural | Remoção dos passos desenrolados compensa; C14 |
| R-R1 | Semântica de alternância do ARE | Se o PostgreSQL mudar a preferência de alternância, o analisador léxico quebra | O teste "sem perda" e um conjunto de sequências difíceis (strings adjacentes, `E''`, `$q$`, comentários) fazem parte da E1 e rodam em toda versão |
| R-D1 | Drift em produção com construção não prevista | Cai em G2–G7 (omissão) ou em R7 (máscara de argumentos), não em INALTERADO | É o objetivo da falha fechada; a contagem de omissões vai para o relatório da coleta |

## 10. Parecer final

**Desenho pronto para implementação em etapas, condicionado à revisão independente desta especificação.**

Fundamentos:

1. **A causa dos vazamentos e dos falsos positivos foi isolada** (D1–D6). Ela é estrutural e não se resolve com mais
   regex: a linha de base mostra a r9 com 15 vazamentos e 14 falsos positivos em 64 casos novos.
2. **A alternativa robusta é viável dentro das restrições** (SELECT puro, sem objetos, ON = OFF). O analisador léxico
   foi medido em 1.825 textos reais e de teste: sem perda e em menos de 1 s.
3. **As regras de preservação foram calibradas contra objetos reais.** Os três falsos positivos reais da r9 têm regra
   e caso próprios.
4. **Critérios objetivos e matriz congelados antes de qualquer código** (C1–C15).

Condições antes de iniciar a E1:

- aceite (ou recusa) das reclassificações de L3d e L3f;
- revisão dos léxicos de nomes e de papéis de coluna (seção 5.3 e 5.4);
- versão do PostgreSQL de produção, para a E4.

O que não está provado e será medido nas etapas: o desempenho da etapa estrutural completa (a prova cobre o
analisador léxico, não as regras R1–R8 completas) e o volume de literais auxiliares perdidos dentro de escopos
sensíveis. Se E1 ou E3 não couberem em C13, o parecer volta para "investigação adicional" antes da E4.

---

### Anexo A · Arquivos deste pacote

| Arquivo | Conteúdo |
|---|---|
| `DESENHO-R10.md` | Este documento |
| `reclassificacao-r9a.tsv`, `gen_reclass.py` | Reclassificação dos 49 casos da R9A, com expectativa original e proposta |
| `casos-r10-novos.tsv`, `gen_casos_r10.py` | 64 casos novos congelados |
| `nomes-r10.tsv` | 69 nomes com classe esperada |
| `mkbase-r10.py`, `linha-de-base-r9-casos-r10.sql`, `linha-de-base-r9-casos-r10-{on,off}.{csv,err}`, `tabela-linha-de-base.md` | Motor r9 exato nos casos novos |
| `motores/bloco4-r9.sql` | Cópia do `bloco4.sql` de `ba9ee85` (SHA-256 confere), da qual o motor é extraído |
| `viabilidade/` | Prova de viabilidade descartável: `carrega.py`, `lexer.sql`, `estrutura.sql`, `escopo.sql`, `exporta.sh` e as saídas `v-*.csv` |
| `SHA256SUMS` | Hashes de todos os arquivos |

### Anexo B · Reprodução

```bash
# PostgreSQL 16 local descartável; nada de produção.
python3 gen_casos_r10.py > casos-r10-novos.tsv
python3 gen_reclass.py   > reclassificacao-r9a.tsv      # lê casos-adversariais-r9a.tsv de a83434a
python3 mkbase-r10.py r9                                 # motor extraído de motores/bloco4-r9.sql
for m in on off; do PGOPTIONS="-c default_transaction_read_only=on -c standard_conforming_strings=$m" \
  psql -X -q --csv -d t3 -f linha-de-base-r9-casos-r10.sql > linha-de-base-r9-casos-r10-$m.csv; done
# viabilidade: createdb tspike; python3 viabilidade/carrega.py > entradas.csv; \copy; psql -f lexer.sql, estrutura.sql, escopo.sql; exporta.sh
```

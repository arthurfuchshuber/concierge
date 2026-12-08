# H3-b · R10: desenho de segurança fail-closed, versão 2 (ajustes da revisão independente)

**Natureza deste documento:** revisão do desenho. **Não implementa a R10 nem a E1.** Não foram alterados o motor r9,
a R8, a R9, a R9A, os quatro blocos SQL, a `main` nem a v1 deste desenho, que segue intacta em
`auditoria/h3b-r10-desenho/`. Nada foi executado no Lovable nem em produção.

| Item | Valor |
|---|---|
| Base | `0f19ab9c6d43364db97424e4f7566685f7c32fc1` (desenho v1), que contém a R9A em `970c1ed` e a r9 em `ba9ee85` |
| Motor r9 (SHA-256 do trecho do motor) | `43502ea50762efe7560f3cb013195e0549498f5c523a55b5db935d5fd75fda40` (sem mudança) |
| Revisão atendida | Revisão independente do GPT sobre `0f19ab9`, de 08/12/2026, itens 1 a 7 |
| Casos novos v2 (congelados aqui) | `casos-r10-v2-novos.tsv`: 58 casos nos grupos H, S, T, I, V, R |
| Nomes v2 | `nomes-r10-v2.tsv`: 100 nomes (69 da v1 + 31 novos; 1 classe alterada, registrada) |
| Mudanças de expectativa em casos já congelados | `supersede-r10-v2.tsv`: 7 linhas, cada uma com justificativa. Os arquivos congelados não foram tocados |
| Linha de base | Motor r9 exato nos 58 casos novos: `linha-de-base-r9-casos-r10-v2-{on,off}.csv`, `tabela-linha-de-base-v2.md` |

Este documento é **autossuficiente**: substitui a v1 como especificação vigente. As seções que não mudaram foram
mantidas com o mesmo conteúdo da v1, para que o auditor não precise juntar dois textos.

---

## 0. Alterações da v2 e justificativa de cada uma

| # | Item da revisão | O que mudou | Justificativa | Onde |
|---|---|---|---|---|
| A1 | 1 (L3d, L3f aceitos) | Nenhuma mudança de classe semântica. L3d passa a ter comportamento esperado **OMITIDO** por causa do item 3 | O item 3 exige evidência estrutural para preservar listas; L3d é array solto sem essa evidência. O caso continua **não sendo vazamento comprovado** (decisão aceita), mas passa a exigir proteção por indeterminação. Conflito entre os itens 1 e 3 explicitado para confirmação | Seção 2; `supersede-r10-v2.tsv` |
| A2 | 2 (léxico de nomes) | Classificação pela **composição completa**: núcleo, qualificador, derivado, parcial, valor, metadado e estado, com precedência explícita. Antes, só o último componente decidia | A regra da v1 classificava `api_key_hash` e `password_hash` pelo núcleo `hash` e deixava de proteger. Hash e cifra **continuam sensíveis** (permitem ataque offline ou podem ser decifráveis) | Seção 5.3; 31 nomes novos; casos H01–H18 |
| A3 | 2 | `token_hint` passa de FRACO para AMBÍGUO | `hint` é revelação parcial (como `last4`, `fingerprint`). F15 continua legítimo por outra razão (papel da coluna) | `nomes-r10-v2.tsv`; `supersede-r10-v2.tsv` (F15) |
| A4 | 3 (R6) | Array ou lista com nome sensível só é preservado com **evidência estrutural** de que contém nomes (E1–E3). Sem evidência e sem semântica posicional, o campo é **omitido**. A regra da v1 ("mascarar só o que não parece identificador") foi removida | A forma lexical não prova legitimidade: `abc123` e `sk_live_123456` têm forma de identificador | Seção 5.5 (R6); casos S01–S13 |
| A5 | 4 (R10O04) | Nova classe de decisão **INDETERMINÁVEL**, que gera omissão. Vale para colunas neutras, linha anônima, função de assinatura desconhecida e array solto. Não se escolhe literal | A associação não pode ser estabelecida; mascarar "o outro literal" seria escolha arbitrária | Seção 5.2 (G9), 5.5 (R3, R6, R7); casos T01–T08 |
| A6 | 5 (papéis) | Papel da coluna e sensibilidade do nome passam a ser **dimensões independentes**, com precedência da sensibilidade. CLASSIFICADOR só por **lista exata** (sem padrões `*_type`/`*_status`). DESCONHECIDO nunca preserva | Uma coluna não pode virar CLASSIFICADOR por conter palavra de negócio, e um nome forte não pode perder proteção pela posição | Seção 5.4; casos R01–R09 |
| A7 | 6 (matriz) | 58 casos novos: segredos com aparência de identificador, sufixos hash/encrypted/encoded, metadados, listas legítimas, arrays alfanuméricos, tuplas neutras, pares invertidos, valores legítimos com palavras sensíveis | Pedido explícito do item 6 | Seção 6; `casos-r10-v2-novos.tsv` |
| A8 | 6 (critérios) | C1–C15 mantidos sem afrouxar; contagens atualizadas; **C16–C20** novos | Pedido explícito do item 6 | Seção 7 |

---

## 1. Revisão semântica dos casos adversariais R9A

Critério de classificação, com uma classe nova na v2:

| Classe | Definição |
|---|---|
| **COMPROVADO** | A estrutura demonstra que o literal é o valor associado a um nome sensível (par chave/valor, comparação no mesmo grupo AND, mapeamento posicional com colunas de papel conhecido) |
| **AMBÍGUO** | Há indício suficiente para proteção conservadora, e o escopo afetado é determinável (ex.: nome AMBÍGUO, coluna DESCONHECIDO comparada no mesmo grupo AND) |
| **INDETERMINÁVEL** (novo) | Há nome sensível, mas a estrutura não permite estabelecer a associação nem o escopo: linha anônima, colunas neutras, função de assinatura desconhecida, array sem semântica posicional e sem evidência de lista de nomes. **Resultado obrigatório: omissão do campo** |
| **LEGÍTIMO** | O termo sensível não é credencial (metadado, estado, categoria, palavra comum) e há evidência estrutural ou de nome para preservar |
| **INVÁLIDO** | A expectativa do teste não corresponde à semântica real da expressão |

Resultado (49 casos; arquivos históricos intactos; tabela em `reclassificacao-r9a.tsv` da v1 + `supersede-r10-v2.tsv`):

| Grupo | COMPROVADO | AMBÍGUO | INDETERMINÁVEL | LEGÍTIMO | INVÁLIDO como vazamento |
|---|---|---|---|---|---|
| L1 (6) | 6 | 0 | 0 | 0 | 0 |
| L2 (5) | 5 | 0 | 0 | 0 | 0 |
| L3 (6) | 2 (L3b, L3c) | 0 | 2 (L3a, L3e) | 0 | 2 (L3d, L3f) |
| L4 (13) | 9 | 4 | 0 | 0 | 0 |
| F (19) | 0 | 0 | 0 | 19 | 0 |

L3d é INVÁLIDO **como teste de vazamento** (aceito pelo auditor) e, ao mesmo tempo, INDETERMINÁVEL **como estrutura**
(item 3). Por isso a expectativa de comportamento é OMITIDO (seção 2).

Lacuna de numeração: não existe F16 no arquivo congelado da R9A; a contagem fecha com 19 controles F.

## 2. Classificação justificada de cada caso L3

| Caso | Classe (v2) | Justificativa | Esperado v1 | Esperado v2 |
|---|---|---|---|---|
| L3a `select ('invvalone', 'clientSecret');` | INDETERMINÁVEL | Linha anônima: nenhuma coluna ou posição prova qual literal é o valor. A v1 mascarava "os outros literais", o que equivale a escolher; a v2 omite | MASCARADO\|OMITIDO | **OMITIDO** |
| L3b `insert … (v, k) values ('invvaltwo', 'apiKey')` | COMPROVADO | `k` tem papel CHAVE e `v` papel VALOR (lista exata); `apiKey` vai para `k` e `invvaltwo` para `v` | MASCARADO\|OMITIDO | MASCARADO\|OMITIDO |
| L3c `row(v, k) = row('invvalthree', 'refreshToken')` | COMPROVADO | Mapeamento posicional exato com as mesmas colunas CHAVE/VALOR | MASCARADO\|OMITIDO | MASCARADO\|OMITIDO |
| L3d `select array['invvalfour', 'privateKey'];` | INVÁLIDO como vazamento; INDETERMINÁVEL como estrutura | Não há relação nome→valor (aceito). Também não há evidência de lista de nomes (item 3). A forma de identificador de `invvalfour` não prova que é nome | INALTERADO | **OMITIDO** |
| L3e `perform public.save_setting('invvalfive', 'clientSecret');` | INDETERMINÁVEL | Assinatura desconhecida: `(valor, nome)` e `(nome, valor)` são igualmente possíveis | MASCARADO\|OMITIDO | **OMITIDO** |
| L3f `select jsonb_build_object('invvalsix', 'apiKey');` | INVÁLIDO | Semântica posicional conhecida: `apiKey` é valor da chave `invvalsix`. A preservação vem de evidência estrutural, não lexical, e por isso é compatível com o item 3 | INALTERADO | INALTERADO |

**Conflito entre os itens 1 e 3 da revisão, para confirmação do auditor:** o item 1 aceitou L3d como INVÁLIDO, e a
v1 tinha derivado daí a expectativa INALTERADO. O item 3 proíbe preservar lista sem evidência estrutural, e L3d não
tem essa evidência. A v2 mantém a classe semântica aceita (não é vazamento) e adota o comportamento do item 3
(omissão), por ser o mais restritivo. Se o auditor preferir INALTERADO, só a linha L3d de `supersede-r10-v2.tsv`
muda, e R10S05 (array só com nomes, sem evidência) teria de mudar junto, para ficar coerente.

## 3. Diagnóstico das limitações do motor r9

Sem mudança em relação à v1. As causas estruturais continuam:

| # | Causa | Efeito |
|---|---|---|
| D1 | Texto plano, sem árvore; profundidade desenrolada (S5g ×6, até 3 níveis) | Acima da profundidade, não casa e sai inalterado |
| D2 | Regras direcionais (literal depois do nome) | Ordens e construções não previstas vazam |
| D3 | Nome sensível por subcadeia | FN em nomes colados; FP quando a palavra é modificador ou metadado |
| D4 | Falha aberta, sem estado de incerteza | Vazamentos saem marcados como íntegros |
| D5 | Modo SQL decidido por paridade de aspas | `$tag$`, E'', U&'' e concatenação de nomes não são decodificados |
| D6 | Acoplamento entre passos e propagação limitada a 8 passos | Cada revisão troca vazamentos por falsos positivos novos |

A linha de base da v2 reforça D3 e D4:

- a r9 mascara à toa 7 metadados de credencial (H11, H13–H18);
- mascara 5 listas legítimas de nomes (S09–S13);
- vaza nos pares invertidos com nomes derivados (I03–I05) e em tuplas e funções neutras (T05, T08).

## 4. Alternativas de arquitetura para fail-closed

Sem mudança de conclusão. A alternativa recomendada (H) mantém a combinação:

- analisador léxico e árvore de grupos em SQL puro;
- regras de associação sobre tokens;
- A (máscara do escopo) para associação comprovada;
- **B (omissão) para associação indeterminável**. Na v2, B deixa de ser só fallback de falha léxica e passa a ser a
  resposta para a classe INDETERMINÁVEL (item 4).

| Alternativa | Parecer v2 |
|---|---|
| A. Mascarar todos os literais do comando | Rejeitada como regra geral. Na prova de viabilidade, gerou 30 falsos positivos em 5 funções armazenadas e 4 textos do corpus. Usada só dentro de escopo comprovado |
| B. Omitir o campo | **Obrigatória para INDETERMINÁVEL** e para falha léxica (G1–G9). Custo projetado nos objetos reais na seção 6.3 |
| C. Preservar por evidência | Componente obrigatório; na v2, só por evidência estrutural, de nome (metadado/estado) ou de papel exato de coluna. Nunca por forma lexical |
| D. Ampliar regex | Rejeitada (linhas de base v1 e v2) |
| E. `pg_node_tree` | Só verificação cruzada de políticas |
| F. Função temporária ou extensão | Rejeitada (DDL em produção) |
| G. Análise fora do banco | Rejeitada (o segredo sairia do banco) |
| **H. Léxico + árvore em SQL puro** | **Recomendada** (prova de viabilidade: 1.825 textos sem perda, 0,85 s) |

## 5. Estratégia recomendada e trade-offs

### 5.1 Arquitetura

```
campo SQL → [1] LÉXICO (leituras ON e OFF)
            [2] PORTÕES G1–G8 (falha léxica)           ── falhou → OMITIDO com motivo
            [3] DECODIFICAÇÃO de literais
            [4] CLASSIFICAÇÃO DE NOMES (composição completa, 5.3)     ┐ dimensões
            [5] PAPEL DE COLUNA (lista exata, 5.4)                     ┘ independentes
            [6] ÁRVORE de grupos, cláusulas e operandos
            [7] REGRAS R1–R8 → para cada literal em escopo sensível: MASCARAR | PRESERVAR(evidência)
                e, se a associação for indeterminável, G9 → OMITIDO
            [8] MONTAGEM ('[omitido]' só nos literais marcados)
            [9] CAMADA DE CONTEÚDO r9 + DETECTOR RESIDUAL (omite se sobrar vestígio)
            [10] INTEGRIDADE = (saída = entrada) e nenhum portão acionado
```

Os campos de texto e ACL seguem como na r9.

### 5.2 Portões de falha fechada (resultado: OMITIDO, integridade falsa, motivo informado)

Os portões G1–G8 são os da v1:

| Portão | Condição |
|---|---|
| G1 | Leituras léxicas ON e OFF divergem |
| G2 | Token de erro (aspa ou `$` soltos, literal sem fechamento) |
| G3 | Comentário de bloco aninhado |
| G4 | `$function$` fora de {0, 2} ou tag sem par |
| G5 | `UESCAPE` ou escape que não decodifica |
| G6 | Nome sensível montado dinamicamente e não resolúvel |
| G7 | Limites de tamanho, tokens ou profundidade |
| G8 | Vestígio no detector residual |

Novo na v2:

- **G9. Associação indeterminável** (item 4). Há literal FORTE ou AMBÍGUO e outros literais numa estrutura em que a
  associação não pode ser estabelecida (R3 sem papéis, R6 sem evidência, R7). O campo é omitido com o motivo
  `associacao_indeterminavel` e o caminho da estrutura (ex.: `VALUES linha 1, colunas (a, b)`). Não se escolhe um
  literal para mascarar.

### 5.3 Classificação de nomes pela composição completa (item 2)

O nome é quebrado em componentes por `_`, `-`, `.` e fronteira camelCase, com `OAuth` como palavra única. Cada
componente recebe um **tipo**:

| Tipo | Componentes (léxico fechado; versão completa congelada na E2) |
|---|---|
| NÚCLEO FORTE | secret(s), password(s), passwd, pwd, passphrase, token(s), apikey, privatekey, credential(s), jwt, bearer, signature, pin, otp; `key` com qualificador forte; `code` com qualificador de acesso; `pass`/`auth` em composto; `authorization` isolado ou com x/proxy/http/basic/bearer |
| NÚCLEO AMBÍGUO | key/keys sem qualificador conhecido, auth isolado, session, sessionid, sid, cookie |
| QUALIFICADOR FORTE | api, private, secret, access, client, signing, encryption, master, service, anon, webhook, hmac, ssh, gpg, license, server, app, admin, root, publishable, nomes de fornecedor (stripe, openai, aws…); para `code`: door, lock, gate, entry, wifi, alarm, keypad, verification, otp, recovery, safe, lockbox |
| QUALIFICADOR DE NEGÓCIO | Antes de `key`/`token`: primary, foreign, sort, partition, cache, storage, object, idempotency, dedupe, lookup, price, lock, changed… (`key` deixa de ser núcleo); antes de `token(s)`: input, output, max, total, prompt, completion, reasoning, cached, used, remaining, count (contagem de IA, `token` deixa de ser núcleo) |
| DERIVADO | hash, hashed, digest, sha1/sha256/sha512, md5, bcrypt, scrypt, argon2, encrypted, enc, cipher, ciphertext, encoded, b64, base64, hex, sealed, wrapped, salted |
| VALOR | value, val, raw, plain, plaintext, data |
| PARCIAL | hint, last4, last_four, prefix, suffix, masked, preview, fingerprint, partial |
| METADADO | expires, expiry, expiration, expires_at, expires_in, created(_at), updated(_at), rotated(_at), revoked(_at), issued(_at), last_used(_at), used(_at), ttl, length, min, max, count, id, uuid, name, label, type, kind, scope(s), version, provider, source, policy, rules, strength, format, pattern, timeout |
| ESTADO | pending, released, release, forbidden, required, missing, invalid, issue, consumed, expired, granted, denied, enabled, disabled, failed, mismatch, reset, requested, sent, verified, consent, ok, error, tamper |
| PALAVRA COMUM | monkey, turkey, whiskey, hockey, jockey, donkey, bypass, compass, overpass, trespass, passport, keyboard, keyword, author, authority, authenticated, authentication, possession, oauth… (nome inteiro, sem núcleo) |

**Precedência**, aplicada sobre o nome inteiro, na ordem:

1. Nome inteiro na lista de PALAVRA COMUM → **NENHUM**.
2. Exceção explícita: `session_id`/`sessionid`/`sid` → **AMBÍGUO** (o id de sessão é a própria credencial
   portadora).
3. **Cauda de METADADO/ESTADO.** Se os componentes finais forem METADADO ou ESTADO e houver um núcleo antes deles →
   **FRACO**. O valor descreve a credencial e não é a credencial. Exemplos: `access_token_expires_at`, `secret_name`,
   `api_key_id`, `credentials_released_pending`, `api_key_hash_created_at`.
4. **Cauda DERIVADO ou VALOR** depois de um núcleo, ou DERIVADO antes do núcleo → **FORTE**. Exemplos:
   `api_key_hash`, `password_hash`, `client_secret_encrypted`, `refresh_token_hash`, `api_key_b64`,
   `encrypted_api_key`, `hashed_password`, `credential_value`.
5. **Cauda PARCIAL** depois de um núcleo → **AMBÍGUO** (revelação parcial). Exemplos: `token_hint`,
   `key_fingerprint`, `api_key_last4`.
6. **Último componente é núcleo.** NÚCLEO FORTE → **FORTE**; NÚCLEO AMBÍGUO → **AMBÍGUO**. Nome colado de um
   componente só: prefixo no QUALIFICADOR FORTE → FORTE; sufixo longo forte (password, secret, token…) → FORTE; sufixo
   curto (key, pass, auth, session, cookie) com prefixo desconhecido → AMBÍGUO.
7. **Núcleo seguido de componente fora de todos os tipos** → **AMBÍGUO** (falha fechada; ex.:
   `password_policy_x`).
8. **Núcleo anulado por qualificador de negócio** (`price_keys`, `primary_key`, `input_tokens`, `_lock_key`), ou
   palavra sensível só como modificador de um núcleo não sensível (`cookieConsent`, `sessionTimeout`,
   `OAuthProvider`) → **FRACO**.
9. Sem componente sensível → **NENHUM**.

A precedência do passo 3 sobre o 4 é deliberada. `api_key_hash_created_at` é a **data** de criação do hash, não o
hash. Já `api_key_hash` é o próprio hash e **não deixa de ser sensível** por estar transformado (item 2). Um hash de
senha permite ataque de dicionário offline, e um valor cifrado pode ser decifrável por quem tenha a chave.

FORTE, AMBÍGUO e INDETERMINÁVEL **acionam proteção**. FRACO e NENHUM **não acionam** a proteção estrutural (a camada
de conteúdo continua valendo para eles).

Validação congelada: `nomes-r10-v2.tsv` com 100 nomes. São 41 FORTE, 11 AMBÍGUO, 34 FRACO e 14 NENHUM. A única
mudança em relação à v1 é `token_hint`, de FRACO para AMBÍGUO, registrada no arquivo.

### 5.4 Papel da coluna, separado da sensibilidade do nome (item 5)

**Duas dimensões independentes.** Toda coluna (ou variável, parâmetro, chave JSON lida) recebe:

- **sensibilidade**, pela regra 5.3 aplicada ao **nome da coluna**: FORTE, AMBÍGUO, FRACO ou NENHUM;
- **papel**, por **lista exata** de nomes:

| Papel | Lista exata (comparação do nome inteiro, sem padrões `*_x`) |
|---|---|
| CHAVE | k, key, name, setting, setting_name, setting_key, param, param_name, field, header, header_name, var, variable, option, property, config_key |
| VALOR | v, value, val, data, content, payload, raw, plain |
| CLASSIFICADOR | kind, type, category, entity, entity_type, action, status, state, stage, event, event_type, scope, source, provider, method, channel, severity, level, reason, metric, unit, role |
| DESCONHECIDO | qualquer outro nome, inclusive `doc_type`, `credential_type`, `note`, `detail`, `a`, `b` |

**Regras de combinação (invariantes):**

1. **A sensibilidade prevalece sobre o papel.** Coluna com nome FORTE ou AMBÍGUO é tratada como **VALOR
   sensível**, seja qual for o papel ou a posição. Todo literal atribuído, inserido ou comparado a ela é mascarado
   (R2). Exemplos: `api_key`, `password_hash`, `secret`, `credential_value`, `p_api_key =>` (R10T06, T07, R04–R06,
   H06, H08).
2. **CLASSIFICADOR só por lista exata.** Conter palavra de negócio não basta: `doc_type`, `credential_type` e
   `payment_status` são DESCONHECIDO (R10R03). A lista é fechada e pequena; acrescentar um nome exige caso de teste
   congelado.
3. **DESCONHECIDO nunca preserva.** Num escopo sensível, literal ligado a coluna DESCONHECIDO é mascarado (escopo
   determinável) ou leva à omissão (G9, escopo indeterminável). A preservação só acontece com uma das evidências
   positivas: (a) coluna CLASSIFICADOR exata; (b) posição de chave em construtor chave/valor conhecido (R1); (c) nome
   FRACO/NENHUM do próprio literal num contexto CHAVE; (d) evidência de lista de nomes (R6, E1–E3).
4. **Integridade.** `integridade = true` só quando a saída é igual à entrada byte a byte e nenhum portão foi
   acionado. Como DESCONHECIDO nunca preserva, um literal DESCONHECIDO em escopo sensível nunca sai visível com
   integridade verdadeira (R10R08). Nome forte cujo valor é variável não esconde nada, e o texto é íntegro (R10R07).
5. **O harness de teste expõe a decisão por literal.** Para cada literal em escopo sensível, a R10 deve emitir,
   **só no harness**, a decisão (MASCARAR, PRESERVAR ou OMITIR_CAMPO) e a evidência usada. O critério C18 proíbe
   PRESERVAR com evidência DESCONHECIDO ou por forma lexical.

### 5.5 Regras de associação (independentes da ordem textual e da profundidade)

| Regra | Construção | Decisão | Cobre |
|---|---|---|---|
| R1 | Construtores chave/valor conhecidos: `jsonb_build_object`/`json_build_object` (ímpar = chave), `jsonb_object(ARRAY[…])` e `'{…}'::text[]` (alternado), `set_config` (posicional **ou nomeado**: `setting_name`, `new_value`). Argumentos sensíveis por posição: `vault.create_secret`(1º), `vault.update_secret`(2º), `crypt`(1º), `pgp_sym_encrypt/decrypt`(2º), `hmac`(2º), `encrypt/decrypt`(2º) | Mascara o valor cujo par é FORTE/AMBÍGUO. Nas funções por posição, mascara sempre. **Chaves de construtor nunca são valores**: não são mascaradas e são evidência (b) | L4m, L3f, O07–O10, O12, O14, O15, G06, G07, G16, S08, I01, I05, V02 |
| R2 | Coluna, variável, parâmetro (inclusive `=>`), identificador entre aspas ou chave JSON lida (`->`, `->>`, `#>>`) com sensibilidade FORTE/AMBÍGUO, em `=`, `<>`, `:=`, `=>`, IN, ANY, LIKE, `SET col =`, ou mapeada por INSERT | Mascara todo literal do outro operando ou do valor mapeado. Exceções: literal vazio, NULL, booleanos | N10, O13, O16, H06, H08, T06, T07, R04–R06 |
| R3 | Tupla posicional: `(cols) IN ((…))`, `ROW(…) = ROW(…)`, `INSERT (cols) VALUES …`, `UPDATE SET (cols) = (…)` | Literal FORTE/AMBÍGUO mapeado a coluna CHAVE ou CLASSIFICADOR: mascara, por linha, os literais em colunas VALOR e DESCONHECIDO; preserva os de colunas CLASSIFICADOR e as chaves de R1. **Literal FORTE/AMBÍGUO mapeado a coluna DESCONHECIDO, ou linha sem nomes de coluna: G9 (omissão)** | L3a, L3b, L3c, L4a–g, O02–O06, N05–N07, G03, T01–T05, I03, I04 |
| R4 | Grupo booleano: comparação de literal FORTE/AMBÍGUO com coluna | Escopo = grupo AND maximal (para em OR, em fronteira de cláusula e em subconsulta). Mascara os literais comparados a colunas VALOR/DESCONHECIDO e os literais livres; preserva os comparados a CLASSIFICADOR exato | L1, L2, L4h–l, P01–P06, O01, N01–N04, N08, N09, G05, G18, G20, H01–H05, H07, H09, H10, I02, R01–R03, R08, V01, F15 |
| R5 | CASE com nome sensível no WHEN | Mascara os literais do THEN daquele ramo | O11 |
| R6 | Lista IN/ANY, ARRAY ou `'{…}'` com literal FORTE/AMBÍGUO, fora de R1 | **Preserva só com evidência estrutural de lista de nomes:** **E1** operando de operador ou função de chaves JSON (`?`, `?\|`, `?&`, `-`, `#-`, `#>`, `#>>`, `jsonb_extract_path(_text)` após o 1º argumento, `jsonb_exists_any/all`); **E2** lista comparada (IN/ANY) a coluna de papel CHAVE; **E3** lista atribuída a variável ou coluna com nome FRACO de núcleo `keys`/`names`/`fields` (ex.: `v_redact_keys`). **Sem evidência: G9 (omissão).** A forma lexical dos elementos não é evidência | L3d, O17, G04, G21, S01–S06, S09–S13 |
| R7 | Chamada de função **desconhecida** com literal FORTE/AMBÍGUO e outros literais como argumentos | **G9 (omissão)**. `format`/`concat`/`concat_ws` são conhecidas: os argumentos são valores do texto montado, então os demais literais são mascarados (R8) | L3e, T08, B04 |
| R8 | Propagação por `\|\|`, `format`, `concat` | Literais do mesmo encadeamento herdam a máscara, sem limite de passos | regressão PK r8/r9, B04 |

**Princípio único das decisões:**

- associação **comprovada** → máscara do escopo;
- associação **indeterminável** → omissão do campo;
- **legitimidade comprovada** (evidência estrutural, nome FRACO/NENHUM, CLASSIFICADOR exato) → preservação.

Nenhuma decisão de preservar usa a aparência do literal.

### 5.6 Trade-offs

| Ganho | Custo |
|---|---|
| Elimina D1–D6 | Motor estrutural novo, com regressão completa e mutação |
| Hash, cifra e codificação protegidos; metadados preservados | Os léxicos DERIVADO, METADADO e ESTADO exigem manutenção. Um metadado classificado por engano vira falso negativo (risco R-L4) |
| Indeterminação vira omissão: nada é escolhido ao acaso | Campos com estrutura indeterminável ficam invisíveis inteiros. Custo projetado nos objetos reais: 0 (6.3) |
| Preservação só por evidência | Listas legítimas sem evidência estrutural (array solto de nomes) são omitidas (R10S05, L3d) |
| ON = OFF por construção (G1) | Divergência rara vira omissão |

## 6. Matriz de testes da R10

### 6.1 Composição (tudo congelado antes de qualquer código da R10)

| Conjunto | Origem | Casos | Observação |
|---|---|---|---|
| Regressão R4–R9 | `auditoria/h3b-coleta/` (`ba9ee85`) | 747 | Expectativas inalteradas, salvo mudança justificada caso a caso no relatório da R10 |
| R9A L e F | `casos-adversariais-r9a.tsv` (`a83434a`) | 49 | Com `reclassificacao-r9a.tsv` (v1) e `supersede-r10-v2.tsv`: L3a, L3d e L3e → OMITIDO; L3f → INALTERADO |
| R10 v1 (P, O, N, G, B) | `casos-r10-novos.tsv` (`0f19ab9`) | 64 | O04 e O17 → OMITIDO (`supersede-r10-v2.tsv`) |
| **R10 v2, H**: derivados e metadados | `casos-r10-v2-novos.tsv` | 18 | 10 protegidos (hash, encrypted, b64, valor, parcial, coluna derivada) e 8 legítimos (expires_at, last_used_at, secret_name, api_key_id, min_length, token_type, metadado depois de derivado) |
| **R10 v2, S**: segredos com aparência de identificador e listas | idem | 13 | 6 omissões obrigatórias (`abc123`, `sk_live_123456`, `prod_value_01`, array só de nomes sem evidência, IN em coluna VALOR), 2 pares comprovados, 5 listas legítimas com evidência E1/E2 |
| **R10 v2, T**: tuplas com colunas neutras | idem | 8 | 3 preservações (sem termo sensível, nome FRACO, nome NENHUM), 3 omissões (colunas neutras, linha anônima, função desconhecida), 2 proteções por nome forte em posição inesperada (INSERT e UPDATE em `api_key`) |
| **R10 v2, I**: pares invertidos | idem | 5 | jsonb, AND, ROW, INSERT e `set_config` nomeado |
| **R10 v2, V**: valores legítimos com palavras sensíveis | idem | 5 | status, mensagens, RAISE, motivos, texto livre |
| **R10 v2, R**: papel × sensibilidade | idem | 9 | VALOR e DESCONHECIDO ao lado de categoria, `doc_type` não é CLASSIFICADOR, coluna sensível em posição inesperada, argumento nomeado, integridade com variável e com DESCONHECIDO |
| Nomes | `nomes-r10-v2.tsv` | 100 | 41 FORTE, 11 AMBÍGUO, 34 FRACO, 14 NENHUM |
| Objetos reais | R9A (`tpol`) | 529 expressões e 217 funções | 529 INALTERADO; nas funções, 3 falsos positivos da r9 resolvidos e as demais idênticas |
| Corpus | `corpus-repositorio.tsv` | 440 | Nenhum falso positivo novo |
| Blocos completos | fixture r9 + `tpol` | 4 blocos | 0 de 55 segredos semeados |

Total de casos com expectativa: **747 + 49 + 64 + 58 = 918**.

Classe semântica dos 58 casos novos: 21 COMPROVADO, 5 AMBÍGUO, 9 INDETERMINÁVEL, 23 LEGÍTIMO.

### 6.2 Linhas de base: motor r9 exato

Rodado com o trecho do motor do `bloco4.sql` de `ba9ee85` (SHA-256 confere), banco `t3`. Saídas ON e OFF idênticas
byte a byte nos dois conjuntos.

| Conjunto | ok | Vaza | Falso positivo | Protege, mas não omite (esperado OMITIDO) | Outro |
|---|---|---|---|---|---|
| v1 (64 casos) | 33 | 15 | 14 | — | 2 |
| **v2 (58 casos)** | **32** | **6** (S04, I03, I04, I05, T05, T08) | **14** (H11, H13–H18, S09–S13, V01, V04) | **6** (S01, S02, S03, S05, S06, T04) | 0 |

Os 14 falsos positivos da v2 são exatamente os metadados, listas legítimas e categorias que o item 2 e o item 3
pedem para tratar por evidência. Isso confirma que proteger derivados sem perder os metadados exige a classificação
por composição.

### 6.3 Custo projetado nos objetos reais (prova de viabilidade da v1 + regras v2, por análise)

A prova de viabilidade da v1 encontrou 16 ocorrências de nome sensível em literais das 217 funções reproduzidas
(`viabilidade/v-nomes-sensiveis-objetos-reais.csv` da v1). Aplicando as regras v2 a cada uma:

| Ocorrência | Regra v2 | Resultado |
|---|---|---|
| `input_tokens`, `output_tokens`, `reasoning_tokens`, `cached_input_tokens` (`ai_cost_settle_attempt`) | Qualificador de contagem → FRACO | Nada protegido; preservado |
| `'auth'` em `SET search_path` (`current_verified_email`) | Lista de schemas | Preservado (resolve FP real da r9) |
| `cron_secret` no WHERE de subconsulta (`kick_*`, `dispatch_guest_ai_turn`) | R4 com fronteira de subconsulta; comparado a `name` (CHAVE) sem outro literal no escopo | Preservado e íntegro |
| `x-cron-secret`, `token`, `changed_keys` como chave de `jsonb_build_object` | R1; o valor é variável ou subconsulta | Preservado e íntegro |
| `'authorization'` na coluna `entity` (`fiscal_authorization_issue`) | R3; `entity` é CLASSIFICADOR; vizinhos são variáveis, CLASSIFICADOR (`action`) ou chave de R1 (`'operation_id'`) | Preservado (resolve FP real da r9) |

**Projeção: 0 omissões e 0 máscaras nas 217 funções e nas 529 expressões; os 3 falsos positivos reais da r9
resolvidos.** É uma projeção por análise, não uma execução das regras v2. A confirmação é o portão da E3 (C8–C10).

## 7. Critérios objetivos de aprovação da R10

Os critérios C1–C15 da v1 são mantidos **sem afrouxar** e passam a abranger os casos v2. Os critérios C16–C20 são
novos.

| # | Critério | Medida | Meta |
|---|---|---|---|
| C1 | Zero vazamento | Casos com `segredos` não vazio e expectativa ≠ INALTERADO (918 casos), ON e OFF | 0 |
| C2 | Expectativa atendida | Classe obtida ∈ expectativa e `deve_permanecer` presente, com os supersedes v2 | 918 de 918 |
| C3 | Zero integridade falsa | Toda saída com máscara, omissão ou portão | `integridade = false` em 100 %; `integridade_esperada` dos casos R10 v1 e v2 atendida |
| C4 | Zero falso positivo nos legítimos | Casos LEGÍTIMO e INVÁLIDO com expectativa INALTERADO (19 F, L3f, 22 G, 23 v2 e INALTERADO da regressão) | Saída idêntica à entrada e integridade verdadeira |
| C5 | ON = OFF | Todas as saídas | Byte a byte |
| C6 | Motor idêntico nos 4 blocos | SHA-256 do trecho do motor | 4 iguais |
| C7 | Segredos semeados | Blocos completos com fixture r9 | 0 de 55 |
| C8 | Políticas reproduzidas | 529 expressões | 529 INALTERADO |
| C9 | Funções reproduzidas | 217 funções | 3 FPs da r9 resolvidos; nenhuma outra muda sem justificativa individual |
| C10 | Corpus | 440 textos | Nenhum FP novo |
| C11 | Nomes | `nomes-r10-v2.tsv` | 100 de 100 |
| C12 | Mutação | Cada regra (R1–R8), portão (G1–G9), tipo de componente (5.3), precedência e papel (5.4) com mutante morto | 100 % dos não equivalentes |
| C13 | Desempenho | Tempo por bloco com fixture | ≤ 2× r9 e < 30 s |
| C14 | Tamanho | Cada bloco | ≤ 400 KB |
| C15 | Processo | Congelamento antes do código; supersede só documentado | Verificável no git |
| **C16** | Segredos com aparência de identificador | Casos v2 S, T, I, H e R com segredo | 0 vazamentos, com o segredo de baixa entropia e forma de identificador |
| **C17** | Omissão obrigatória | Casos INDETERMINÁVEL (9 v2 + L3a, L3d, L3e, O04, O17 = 14) | 14 de 14 OMITIDO, com motivo `associacao_indeterminavel` |
| **C18** | Rastreio por literal | Decisão por literal no harness | Nenhum PRESERVAR com evidência DESCONHECIDO ou forma lexical; toda preservação cita a evidência (a)–(d) |
| **C19** | CLASSIFICADOR exato | Léxico de papéis | Só nomes da lista exata; R10R03 mascarado; mutante que aceite `*_type` morto |
| **C20** | Derivados e metadados | Casos H | 10 protegidos e 8 preservados; mutante que trate `hash` como METADADO morto (H01–H05) e mutante que trate `expires_at` como DERIVADO morto (H11–H13, H18) |

## 8. Plano de implementação em etapas reversíveis

Igual à v1, com os portões atualizados:

| Etapa | Conteúdo | Portão |
|---|---|---|
| **E0** (esta entrega) | Desenho v2, matriz e nomes congelados | Nova auditoria independente; autorização do titular para iniciar a E1 |
| E1 | Analisador léxico + G1–G8 em modo sombra | 100 % sem perda; C13 |
| E2 | Decodificação, classificação de nomes (5.3), papéis (5.4), léxicos em VALUES | C11, C19 |
| E3 | Árvore, R1–R8, G9, rastreio por literal (modo sombra); relatório "sai/fica" dos passos r9; diferenças contra a r9 | C18; projeção da 6.3 confirmada; diferenças explicadas |
| E4 | Troca dos passos estruturais r9 pelas regras R1–R8 | C1–C5, C8–C10, C16, C17, C20 |
| E5 | Montagem nos 4 blocos, fixture, mutação, desempenho, tamanho | C6, C7, C12–C14 |
| E6 | Relatório, hashes, publicação | Auditoria independente; depois, autorização do titular para produção |

## 9. Riscos de falsos positivos e de perda de informação

Riscos da v1 mantidos (R-L1 a R-D1). Novos ou alterados na v2:

| # | Risco | Efeito | Mitigação |
|---|---|---|---|
| R-L4 | Componente METADADO ou ESTADO usado para guardar o próprio segredo (ex.: coluna `token_id` que guarda o token) | Falso negativo da proteção estrutural | Listas fechadas; `id` de sessão é exceção explícita; camada de conteúdo e residual continuam valendo; casos H e mutação C20 |
| R-L5 | Sufixo desconhecido depois de núcleo | AMBÍGUO, portanto protege (possível FP) | Falha fechada aceita; cada achado vira nome congelado |
| R-I4 | Omissão por indeterminação (G9) | Campo inteiro invisível | Projeção 0 nos objetos reais (6.3); motivo e caminho informados; contagem de omissões no relatório da coleta |
| R-I5 | Lista legítima sem evidência estrutural | Omitida (R10S05, L3d) | E1–E3 cobrem os usos reais encontrados; novas evidências só com caso congelado |
| R-C1 | Lista exata de CLASSIFICADOR pequena demais | Colunas de categoria reais viram DESCONHECIDO e mascaram vizinhos | Preferível ao contrário (item 5); medir na E3 sobre `tpol` e corpus |
| R-V1 | Deparse de produção (PG 15/17) diferente do 16 local | Forma gravada diferente | Insumo ainda necessário: versão do servidor de produção, vista no painel do Supabase |

## 10. Parecer final

**Desenho v2 pronto para nova auditoria independente; pronto para implementação em etapas depois dela.**

1. Os itens 1 a 6 da revisão foram atendidos. Cada alteração tem justificativa (seção 0) e cada mudança de
   expectativa em caso congelado está em `supersede-r10-v2.tsv`, sem reescrever histórico.
2. A regra de preservação deixou de depender da aparência do literal. Ela agora depende de evidência estrutural, do
   nome classificado pela composição completa ou do papel exato da coluna. A incerteza estrutural leva a omissão.
3. A linha de base mostra a r9 com 6 vazamentos e 14 falsos positivos nos 58 casos novos, todos na direção dos ajustes
   pedidos.

**Pontos para decisão do auditor:**

- confirmar a expectativa OMITIDO para L3d e R10S05 (conflito entre os itens 1 e 3; seção 2);
- revisar as listas fechadas de 5.3 (tipos de componente) e 5.4 (papéis exatos).

**Insumo ainda pendente do titular, antes da E4:** a versão do PostgreSQL de produção.

**O que não está provado e será medido:** o desempenho da etapa estrutural completa e a projeção de custo da 6.3, que
foi feita por análise e não por execução. Se E1 ou E3 não couberem em C13, ou se a projeção não se confirmar, o
parecer volta para investigação adicional.

---

### Anexo A · Arquivos

| Arquivo | Conteúdo |
|---|---|
| `DESENHO-R10-v2.md` | Este documento |
| `casos-r10-v2-novos.tsv`, `gen_casos_r10_v2.py` | 58 casos novos congelados |
| `nomes-r10-v2.tsv` | 100 nomes (v1 + v2), com origem e classe da v1 |
| `supersede-r10-v2.tsv` | 7 mudanças de expectativa ou justificativa em casos já congelados |
| `mkbase-r10-v2.py`, `linha-de-base-r9-casos-r10-v2.sql`, `linha-de-base-r9-casos-r10-v2-{on,off}.{csv,err}`, `tabela-linha-de-base-v2.md` | Motor r9 exato nos casos v2 |
| `motores/bloco4-r9.sql` | `bloco4.sql` de `ba9ee85` (SHA-256 `7a62cc5b…`) |
| `SHA256SUMS` | Hashes |

A v1 (`auditoria/h3b-r10-desenho/`, inclusive a prova de viabilidade em `viabilidade/`) segue intacta na mesma árvore.

### Anexo B · Reprodução

```bash
python3 gen_casos_r10_v2.py > casos-r10-v2-novos.tsv
python3 mkbase-r10-v2.py r9
for m in on off; do PGOPTIONS="-c default_transaction_read_only=on -c standard_conforming_strings=$m" \
  psql -X -q --csv -d t3 -f linha-de-base-r9-casos-r10-v2.sql > linha-de-base-r9-casos-r10-v2-$m.csv; done
```

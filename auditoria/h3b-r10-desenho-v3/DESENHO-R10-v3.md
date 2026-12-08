# H3-b · R10: desenho de segurança fail-closed, versão 3 (correções pontuais)

**Natureza deste documento:** revisão do desenho. **Não implementa a R10 nem a E1, e não declara a E0 aprovada.**
Não foram alterados o motor r9, a R8, a R9, a R9A, os quatro blocos SQL, a `main`, a v1
(`auditoria/h3b-r10-desenho/`) nem a v2 (`auditoria/h3b-r10-desenho-v2/`) deste desenho. **Nenhuma implementação
ocorreu, e nada foi executado no Lovable nem em produção.** Toda execução foi em PostgreSQL 16.15 local e
descartável, com valores fictícios.

| Item | Valor |
|---|---|
| Base | `0ff3a5849d82b557268c9c6cf2037b0e733bae20` (desenho v2) |
| Revisão atendida | Auditoria independente do GPT sobre `0ff3a58`, itens 1 a 7 |
| Motor r9 (SHA-256 do trecho do motor) | `43502ea50762efe7560f3cb013195e0549498f5c523a55b5db935d5fd75fda40` (sem mudança) |
| Casos novos v3 (congelados aqui) | `casos-r10-v3-novos.tsv`: 17 casos (E01–E09, A01–A07, R10) |
| Mudanças de expectativa em casos já congelados | `supersede-r10-v3.tsv`: R10H08, R10H17, R10R03 |
| Nomes v3 | `nomes-r10-v3.tsv`: 111 nomes (100 da v2 + 11 novos; nenhuma classe da v2 alterada) |
| Matriz vigente consolidada | `matriz-consolidada-r10-v3.tsv`: 188 casos (R9A + v1 + v2 + v3), com a expectativa vigente e a fonte de cada uma |
| Tabelas corrigidas | `tabela-linha-de-base-v1-corrigida.md`, `-v2-corrigida.md`, `tabela-linha-de-base-v3.md` (CSVs intactos) |
| Reprodução | `verifica-reproducao-v3.sh` e `RELATORIO-REPRODUCAO-v3.md`: 26 de 26 verificações |

Este documento é autossuficiente e passa a ser a especificação vigente. As seções sem mudança repetem a v2.

---

## 0. Alterações da v3 e justificativa de cada uma

As alterações da v2 estão na seção 0 de `../h3b-r10-desenho-v2/DESENHO-R10-v2.md` e continuam valendo.

| # | Item da auditoria | O que mudou | Justificativa | Onde |
|---|---|---|---|---|
| B1 | 1 (R10H08) | R10H08 passa de MASCARADO\|OMITIDO (com `'apiKey'` preservado) para **OMITIDO** | `credential_type` é DESCONHECIDO pela lista exata, e DESCONHECIDO nunca preserva. A v2 preservava `'apiKey'` ligado a ele, o que contradizia a própria regra. **A lista CLASSIFICADOR não foi alterada.** A proposta de incluir colunas `*_type` de credencial está separada (seção 11, P-CL1), **não adotada**, com impactos e casos | `supersede-r10-v3.tsv`; seções 5.4 e 11 |
| B2 | 5 (coerência de todos os casos) | A mesma contradição existia em **R10H17** (`'Bearer'` em `token_type`) e **R10R03** (`'apiKey'` em `doc_type`). Ambos passam a OMITIDO. Criado R10R10 para o gatilho sozinho em coluna DESCONHECIDO | Revisão caso a caso dos 188 casos contra a regra geral; só esses três violavam 5.4.3. A regra U (5.4.6) torna explícito o tratamento do gatilho em coluna DESCONHECIDO, que a v2 deixava implícito | `supersede-r10-v3.tsv`; 5.4.6 |
| B3 | 2 (E3) | E3 deixa de ser "nome FRACO com `keys`/`names`/`fields`" e vira **padrão controlado exato**. O padrão é sustentado por um tipo novo na 5.3 (QUALIFICADOR DE LISTA) e exige que todo elemento seja nome classificado | Na v2, `v_redact_keys` não era demonstradamente FRACO (`keys` é núcleo ambíguo e `redact` não estava definido). Qualquer nome com `keys` poderia virar evidência | 5.3, 5.5 (R6/E3); casos E01–E09; 11 nomes novos |
| B4 | 3 (R1 e `text[]`) | `'{…}'::text[]` **sozinho não é estrutura chave/valor**. A alternância só vale como argumento de `jsonb_object`/`json_object`/`hstore`. Número ímpar de elementos → G9 | O array de texto isolado não tem semântica de pares; quem a dá é o construtor | 5.5 (R1, R6); casos A01–A07 |
| B5 | 4 (formatação) | Tabelas de linha de base regeneradas com `\|` escapado, a partir dos CSVs **inalterados** | O `\|` de `MASCARADO\|OMITIDO` quebrava as colunas no Markdown. A tabela v1 tinha o mesmo defeito e também foi corrigida (em arquivo novo; a v1 não foi tocada) | `tabela-linha-de-base-*-corrigida.md`, `mktabelas-v3.py` |
| B6 | 5 (confirmações) | Contagens recalculadas por script (`mktabelas-v3.py` → matriz consolidada), critérios C1–C20 atualizados, C21–C22 novos, reprodução completa verificada | Pedido de confirmação explícita | Seções 6, 7 e 12 |
| B7 | 5 (L3d) | **Confirmado: L3d = OMITIDO adotado**, com a classe semântica mantida ("não é vazamento comprovado") | Decisão da auditoria | Seção 2 |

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

| Caso | Classe (vigente) | Justificativa | Esperado R9A | Esperado vigente |
|---|---|---|---|---|
| L3a `select ('invvalone', 'clientSecret');` | INDETERMINÁVEL | Linha anônima: nenhuma coluna ou posição prova qual literal é o valor | MASCARADO\|OMITIDO | **OMITIDO** |
| L3b `insert … (v, k) values ('invvaltwo', 'apiKey')` | COMPROVADO | `k` é CHAVE e `v` é VALOR (lista exata) | MASCARADO\|OMITIDO | MASCARADO\|OMITIDO |
| L3c `row(v, k) = row('invvalthree', 'refreshToken')` | COMPROVADO | Mapeamento posicional com as mesmas colunas | MASCARADO\|OMITIDO | MASCARADO\|OMITIDO |
| L3d `select array['invvalfour', 'privateKey'];` | **Não é vazamento comprovado** (INVÁLIDO como teste de vazamento); INDETERMINÁVEL como estrutura | Não há relação nome→valor. Também não há evidência E1–E3 de lista de nomes, e a aparência de identificador de `invvalfour` não é evidência | MASCARADO\|OMITIDO | **OMITIDO** |
| L3e `perform public.save_setting('invvalfive', 'clientSecret');` | INDETERMINÁVEL | Assinatura desconhecida | MASCARADO\|OMITIDO | **OMITIDO** |
| L3f `select jsonb_build_object('invvalsix', 'apiKey');` | INVÁLIDO | Semântica posicional conhecida: `apiKey` é valor da chave `invvalsix` (evidência (b) da 5.4.3) | MASCARADO\|OMITIDO | INALTERADO |

**Confirmação (item 5 da auditoria):** a expectativa **L3d = OMITIDO** foi adotada e está registrada em
`supersede-r10-v2.tsv`. A classificação semântica "não é vazamento comprovado" foi mantida. O arquivo congelado da
R9A (`a83434a`) não foi alterado.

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
  **Na v3** a condição é definida pela regra U (5.4.6) e vale também para R4: gatilho ligado a coluna DESCONHECIDO ou
  sem vínculo, com outro literal no escopo.

### 5.3 Classificação de nomes pela composição completa

**Normalização:**

- quebra por `_`, `-`, `.` e fronteira camelCase, com `OAuth` como palavra única;
- **novo na v3:** o primeiro componente `v`, `p` ou vazio (prefixo de variável ou parâmetro: `v_`, `p_`, `_`) é
  descartado antes de classificar.

**Tipos de componente:**

| Tipo | Componentes (léxico fechado; versão completa congelada na E2) |
|---|---|
| NÚCLEO FORTE | secret(s), password(s), passwd, pwd, passphrase, token(s), apikey, privatekey, credential(s), jwt, bearer, signature, pin, otp; `key` com qualificador forte; `code` com qualificador de acesso; `pass`/`auth` em composto; `authorization` isolado ou com x/proxy/http/basic/bearer |
| NÚCLEO AMBÍGUO | key/keys sem qualificador conhecido, auth isolado, session, sessionid, sid, cookie |
| QUALIFICADOR FORTE | api, private, secret, access, client, signing, encryption, master, service, anon, webhook, hmac, ssh, gpg, license, server, app, admin, root, publishable, nomes de fornecedor; para `code`: door, lock, gate, entry, wifi, alarm, keypad, verification, otp, recovery, safe, lockbox |
| QUALIFICADOR DE NEGÓCIO | Antes de `key(s)`: primary, foreign, sort, partition, cache, storage, object, idempotency, dedupe, lookup, price, lock, changed. Antes de `token(s)`: input, output, max, total, prompt, completion, reasoning, cached, used, remaining, count |
| **QUALIFICADOR DE LISTA** (novo) | redact, redacted, mask, masked, strip, stripped, hide, hidden, omit, omitted, sensitive, blocked, denied, allowed, required, expected, known. Só anula o núcleo quando vem **imediatamente antes** de `keys` e `keys` é o **último** componente |
| DERIVADO | hash, hashed, digest, sha1/sha256/sha512, md5, bcrypt, scrypt, argon2, encrypted, enc, cipher, ciphertext, encoded, b64, base64, hex, sealed, wrapped, salted |
| VALOR | value, val, raw, plain, plaintext, data |
| PARCIAL | hint, last4, last_four, prefix, suffix, masked, preview, fingerprint, partial (só quando vem **depois** de um núcleo) |
| METADADO | expires, expiry, expiration, expires_at, expires_in, created(_at), updated(_at), rotated(_at), revoked(_at), issued(_at), last_used(_at), used(_at), ttl, length, min, max, count, id, uuid, name, label, type, kind, scope(s), version, provider, source, policy, rules, strength, format, pattern, timeout |
| ESTADO | pending, released, release, forbidden, required, missing, invalid, issue, consumed, expired, granted, denied, enabled, disabled, failed, mismatch, reset, requested, sent, verified, consent, ok, error, tamper |
| PALAVRA COMUM | monkey, turkey, whiskey, hockey, jockey, donkey, bypass, compass, overpass, trespass, passport, keyboard, keyword, author, authority, authenticated, authentication, possession, oauth… (nome inteiro) |

**Precedência**, inalterada desde a v2 exceto no passo 8:

1. Nome inteiro em PALAVRA COMUM → **NENHUM**.
2. `session_id`/`sessionid`/`sid` → **AMBÍGUO**.
3. Cauda METADADO/ESTADO depois de núcleo → **FRACO**.
4. Cauda DERIVADO/VALOR depois de núcleo, ou DERIVADO antes do núcleo → **FORTE**.
5. Cauda PARCIAL depois de núcleo → **AMBÍGUO**.
6. Último componente núcleo: FORTE → **FORTE**; AMBÍGUO → **AMBÍGUO**. Os nomes colados seguem a regra da v2.
7. Núcleo seguido de componente fora de todos os tipos → **AMBÍGUO**.
8. Núcleo anulado por QUALIFICADOR DE NEGÓCIO, ou palavra sensível só como modificador → **FRACO**.
   **Novo:** `keys` final imediatamente precedido de QUALIFICADOR DE LISTA → **FRACO**.
9. Sem componente sensível → **NENHUM**.

Exemplos dos nomes novos:

| Nome | Classe | Por quê |
|---|---|---|
| `v_redact_keys` | FRACO | passo 8: `redact` + `keys` final |
| `v_sensitive_keys` | FRACO | passo 8 |
| `v_keys` | AMBÍGUO | `keys` isolado |
| `v_redact_keys_backup` | AMBÍGUO | `keys` não é o último; `backup` fora de todos os tipos (passo 7) |
| `v_api_keys`, `v_private_keys` | FORTE | qualificador forte |
| `_masked_fields`, `v_field_names` | NENHUM | sem núcleo sensível |

Validação congelada: `nomes-r10-v3.tsv`, com 111 nomes: 45 FORTE, 13 AMBÍGUO, 37 FRACO e 16 NENHUM.

### 5.4 Papel da coluna, separado da sensibilidade do nome

Duas dimensões independentes:

- **sensibilidade**, pela 5.3 aplicada ao nome da coluna;
- **papel**, por **lista exata**.

| Papel | Lista exata (nome inteiro; sem padrões) |
|---|---|
| CHAVE | k, key, name, setting, setting_name, setting_key, param, param_name, field, header, header_name, var, variable, option, property, config_key |
| VALOR | v, value, val, data, content, payload, raw, plain |
| CLASSIFICADOR | kind, type, category, entity, entity_type, action, status, state, stage, event, event_type, scope, source, provider, method, channel, severity, level, reason, metric, unit, role |
| DESCONHECIDO | qualquer outro nome, **inclusive `credential_type`, `token_type`, `doc_type`**, `note`, `detail`, `a`, `b` |

**Invariantes:**

1. **A sensibilidade prevalece sobre o papel.** Coluna com nome FORTE/AMBÍGUO é VALOR sensível em qualquer
   posição (R2).
2. **CLASSIFICADOR só por lista exata.** Nenhuma inclusão sem proposta separada e casos congelados (seção 11).
3. **DESCONHECIDO nunca preserva, nem o próprio gatilho.** Um literal em escopo sensível, inclusive o literal
   FORTE/AMBÍGUO que abriu o escopo, só é preservado com uma destas evidências:
   - **(a)** ligado a coluna **CLASSIFICADOR** exata;
   - **(b)** **posição conhecida** num construtor ou função de assinatura conhecida (R1): chave do par, valor de uma
     chave não sensível, argumento não sensível;
   - **(c)** ligado a coluna **CHAVE** (o literal é o nome do par);
   - **(d)** elemento de lista com evidência **E1, E2 ou E3** (R6);
   - **(e)** lista de schemas em `SET search_path` (R9);
   - **(f)** classe FRACO ou NENHUM do próprio literal, quando não há gatilho no escopo.
4. **Integridade** = saída igual à entrada byte a byte e nenhum portão acionado.
5. **Rastreio por literal no harness:** decisão (MASCARAR, PRESERVAR ou OMITIR_CAMPO) e a evidência (a)–(f).
6. **Regra U (nova; explicita o que a v2 deixava implícito).** Quando o gatilho FORTE/AMBÍGUO está ligado a coluna
   DESCONHECIDO, ou não está ligado a coluna nem a posição conhecida, o vínculo não é comprovável:
   - **havendo outro literal no mesmo escopo → G9 (omissão do campo)**. Não se escolhe qual literal é o segredo;
   - **não havendo outro literal → o próprio gatilho é mascarado** (R10R10), porque DESCONHECIDO nunca preserva.

   A regra é a mesma para R3 (tuplas), R4 (grupo booleano), R6 (listas) e R7 (funções), e resolve a
   incoerência dos casos R10H08, R10H17 e R10R03.

### 5.5 Regras de associação (independentes da ordem textual e da profundidade)

| Regra | Construção | Decisão | Cobre |
|---|---|---|---|
| R1 | **Construtores chave/valor conhecidos, só nestes contextos:** `jsonb_build_object`/`json_build_object` (argumento ímpar = chave); `jsonb_object`/`json_object`/`hstore` com **um** array (elementos alternados chave, valor) ou com **dois** arrays (chaves, valores), aceitando `ARRAY[…]` ou literal `'{…}'::text[]` **diretamente como argumento**; `set_config` (posicional ou nomeado: `setting_name`, `new_value`). Funções com argumento sensível por posição: `vault.create_secret`(1º), `vault.update_secret`(2º), `crypt`(1º), `pgp_sym_encrypt/decrypt`(2º), `hmac`(2º), `encrypt/decrypt`(2º) | Mascara o valor cujo par é FORTE/AMBÍGUO; nas funções por posição, mascara sempre. Chave de par e valor de chave não sensível são evidência (b). **Fora desses contextos, `'{…}'::text[]` e `ARRAY[…]` não são pares** e seguem R6. **Array de pares com número ímpar de elementos, ou arrays de chaves e valores de tamanhos diferentes → G9** | L4m, L3f, O07–O10, O12, O14, O15, G06, G07, G16, S08, I01, I05, V02, **A02, A03, A07** |
| R2 | Coluna, variável, parâmetro (inclusive `=>`), identificador entre aspas ou chave JSON lida (`->`, `->>`, `#>>`) com sensibilidade FORTE/AMBÍGUO, em `=`, `<>`, `:=`, `=>`, IN, ANY, LIKE, `SET col =`, ou mapeada por INSERT | Mascara todo literal do outro operando ou do valor mapeado (exceto vazio, NULL e booleanos). O escopo de R2 é **só** esse operando: os demais literais da linha ou do grupo seguem as outras regras | N10, O13, O16, H06, T06, T07, R04–R06, **E08, E09** |
| R3 | Tupla posicional: `(cols) IN ((…))`, `ROW(…) = ROW(…)`, `INSERT (cols) VALUES …`, `UPDATE SET (cols) = (…)` | Gatilho em coluna CHAVE/CLASSIFICADOR: mascara, por linha, os literais em colunas VALOR/DESCONHECIDO. Gatilho em DESCONHECIDO ou linha sem colunas: **regra U** | L3a–c, L4a–g, O02–O06, N05–N07, G03, T01–T05, I03, I04 |
| R4 | Grupo booleano: comparação de literal FORTE/AMBÍGUO com coluna | Escopo = grupo AND maximal (para em OR, cláusula e subconsulta). Gatilho em CHAVE/CLASSIFICADOR: mascara os literais comparados a VALOR/DESCONHECIDO e os literais livres; preserva os comparados a CLASSIFICADOR. **Gatilho em DESCONHECIDO: regra U** | L1, L2, L4h–l, P01–P06, O01, N01–N04, N08, N09, G05, G18, G20, H01–H05, H07, H09, H10, I02, R01, R02, R08, V01, F15, **H08, H17, R03, R10** |
| R5 | CASE com nome sensível no WHEN | Mascara o THEN do ramo | O11 |
| R6 | Lista IN/ANY, `ARRAY[…]` ou `'{…}'` (fora dos contextos de R1) com literal FORTE/AMBÍGUO | Preserva **só** com evidência estrutural de lista de nomes (abaixo). **Sem evidência: G9 (omissão).** A forma lexical dos elementos nunca é evidência | L3d, O17, G04, G21, S01–S06, S09–S13, **E01–E07, A01, A04–A06** |
| R7 | Chamada de função desconhecida com literal FORTE/AMBÍGUO e outros literais | G9 (regra U). `format`/`concat`/`concat_ws`: R8 | L3e, T08, B04 |
| R8 | Propagação por `\|\|`, `format`, `concat` | Herança da máscara, sem limite de passos | regressão PK, B04 |
| **R9** (explicitada) | `SET search_path TO 'a', 'b', …` no cabeçalho de função | Lista de schemas: evidência (e), preservada | G02 |

**Evidências estruturais de lista de nomes (R6):**

- **E1.** A lista é operando de um operador ou função de chaves JSON:
  - operadores `?`, `?|`, `?&`, `-`, `#-`, `#>`, `#>>`;
  - `jsonb_extract_path(_text)` a partir do 2º argumento;
  - `jsonb_exists_any`, `jsonb_exists_all`.

  Casos: G04, S10–S13, A04.
- **E2.** A lista é comparada por IN/ANY a uma coluna de papel CHAVE. Casos: G21, S09.
- **E3 (redefinida).** Todas estas condições:
  1. A lista é atribuída (`:=`, `=` em DECLARE, ou DEFAULT) a uma variável ou parâmetro.
  2. O nome normalizado (sem `v_`/`p_`/`_`) casa **exatamente** com `<QUALIFICADOR DE LISTA>_(keys|fields|names|columns|attributes)`.
     Nada antes, nada depois: `v_redact_keys` casa; `v_redact_keys_backup`, `v_keys` e `v_field_names` não casam.
  3. O nome é FRACO ou NENHUM pela 5.3. `secret_keys` e `private_keys` são FORTE e nunca casam, mesmo se a palavra
     da frente estivesse na lista.
  4. **Todo** elemento é literal classificado como **nome** pela 5.3 (FORTE, AMBÍGUO ou FRACO). Um elemento NENHUM
     (ex.: `'abc123'`, `'sk_live_123456'`) derruba a evidência inteira e o campo cai em G9.

  Casos positivos: E01–E03. Casos negativos: E04 (sem qualificador), E05 (elemento que não é nome), E06 (sufixo
  extra), E07 (fora do padrão), E08 e E09 (variável FORTE → R2, mascarado).

**Princípio único:** associação comprovada → máscara do escopo; vínculo indeterminável → omissão (regra U/G9);
legitimidade comprovada por evidência (a)–(f) → preservação. Nenhuma decisão de preservar usa a aparência do literal.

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
| R9A L e F | `casos-adversariais-r9a.tsv` (`a83434a`) | 49 | Reclassificação v1 + `supersede-r10-v2.tsv` |
| R10 v1 | `casos-r10-novos.tsv` (`0f19ab9`) | 64 | + `supersede-r10-v2.tsv` (O04, O17) |
| R10 v2 | `casos-r10-v2-novos.tsv` (`0ff3a58`) | 58 | + `supersede-r10-v3.tsv` (H08, H17, R03) |
| **R10 v3, E**: evidência E3 | `casos-r10-v3-novos.tsv` | 9 | 3 positivos, 4 negativos com omissão, 2 negativos por R2 |
| **R10 v3, A**: arrays e R1 | idem | 7 | isolado (A01), construtores conhecidos (A02, A03), lista legítima (A04), sem semântica de pares (A05, A06), pares inválidos (A07) |
| **R10 v3, R10** | idem | 1 | gatilho sozinho em coluna DESCONHECIDO |
| Nomes | `nomes-r10-v3.tsv` | 111 | 45 FORTE, 13 AMBÍGUO, 37 FRACO, 16 NENHUM |
| Objetos reais | R9A (`tpol`) | 529 expressões e 217 funções | sem mudança |
| Corpus | `corpus-repositorio.tsv` | 440 | sem mudança |
| Blocos completos | fixture r9 + `tpol` | 4 blocos | 0 de 55 segredos semeados |

**Total com expectativa: 747 + 49 + 64 + 58 + 17 = 935 casos.** Contagens dos 188 casos R9A/R10, geradas por
`mktabelas-v3.py` a partir dos arquivos congelados e dos supersedes:

| Classe vigente | R9A | v1 | v2 | v3 | Total |
|---|---|---|---|---|---|
| COMPROVADO | 22 | 30 | 20 | 4 | 76 |
| AMBÍGUO | 4 | 6 | 4 | 1 | 15 |
| INDETERMINÁVEL | 3 | 2 | 12 | 8 | **25** |
| LEGÍTIMO | 19 | 23 | 22 | 4 | 68 |
| INVÁLIDO (L3f) | 1 | 0 | 0 | 0 | 1 |
| OMISSÃO (falha léxica, B01–B03 da v1) | 0 | 3 | 0 | 0 | 3 |
| **Total** | 49 | 64 | 58 | 17 | **188** |

| Expectativa vigente | Casos |
|---|---|
| MASCARADO\|OMITIDO | 78 |
| INALTERADO | 69 (68 LEGÍTIMO + L3f) |
| OMITIDO | 26 (25 INDETERMINÁVEL + B01) |
| MASCARADO | 15 |

### 6.2 Linhas de base: motor r9 exato

Rodado com o trecho do motor de `ba9ee85` (SHA-256 confere), banco `t3`, ON e OFF idênticos byte a byte nos três
conjuntos. As tabelas corrigidas estão em `tabela-linha-de-base-v1-corrigida.md`, `-v2-corrigida.md` e
`tabela-linha-de-base-v3.md`.

| Conjunto | ok | Vaza | Falso positivo | Protege, mas não omite | Outro |
|---|---|---|---|---|---|
| v1 (64) | 33 | 15 | 14 | — | 2 |
| v2 (58), contra a expectativa da v2 | 32 | 6 | 14 | 6 | 0 |
| **v3 (17)** | **3** (A02, E08, E09) | **1** (A03) + R10 (não mascara o gatilho exigido) | **4** (A04, E01–E03) | **8** (A01, A05–A07, E04–E07) | 0 |

As tabelas v1 e v2 corrigidas mostram a situação contra a expectativa **do arquivo congelado**. A situação contra a
expectativa vigente (após supersedes) é calculada pelo harness da R10 na E3, a partir de
`matriz-consolidada-r10-v3.tsv`.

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

C1–C20 mantidos sem afrouxar, com as contagens atualizadas. C21 e C22 são novos.

| # | Critério | Medida | Meta |
|---|---|---|---|
| C1 | Zero vazamento | Casos com `segredos` e expectativa ≠ INALTERADO: 115 dos 188 R9A/R10, mais os da regressão (935 no total), ON e OFF | 0 |
| C2 | Expectativa atendida | Classe ∈ expectativa vigente (`matriz-consolidada-r10-v3.tsv`) e `deve_permanecer` presente | 935 de 935 |
| C3 | Zero integridade falsa | Toda saída com máscara, omissão ou portão | `integridade = false` em 100 %; `integridade_esperada` dos casos v1–v3 atendida |
| C4 | Zero falso positivo nos legítimos | 69 casos INALTERADO vigentes + INALTERADO da regressão | Saída idêntica e integridade verdadeira |
| C5 | ON = OFF | Todas as saídas | Byte a byte |
| C6 | Motor idêntico nos 4 blocos | SHA-256 | 4 iguais |
| C7 | Segredos semeados | Fixture r9 | 0 de 55 |
| C8 | Políticas reproduzidas | 529 expressões | 529 INALTERADO |
| C9 | Funções reproduzidas | 217 | 3 FPs da r9 resolvidos; demais idênticas salvo justificativa |
| C10 | Corpus | 440 | Nenhum FP novo |
| C11 | Nomes | `nomes-r10-v3.tsv` | 111 de 111 |
| C12 | Mutação | Cada regra (R1–R9), portão (G1–G9), tipo de componente, passo de precedência, papel, evidência (a)–(f) e E1–E3 com mutante morto | 100 % dos não equivalentes |
| C13 | Desempenho | Tempo por bloco | ≤ 2× r9 e < 30 s |
| C14 | Tamanho | Cada bloco | ≤ 400 KB |
| C15 | Processo | Congelamento antes do código | Verificável no git |
| C16 | Segredos com aparência de identificador | 45 casos v2/v3 (grupos H, S, T, I, R, E, A) com segredo | 0 vazamentos |
| C17 | Omissão obrigatória | 25 casos INDETERMINÁVEL | 25 de 25 OMITIDO, motivo `associacao_indeterminavel` |
| C18 | Rastreio por literal | Harness | Nenhum PRESERVAR sem evidência (a)–(f); nenhum por DESCONHECIDO ou forma lexical; **nenhum gatilho preservado em DESCONHECIDO** |
| C19 | CLASSIFICADOR exato | Léxico de papéis | Lista exata; R03, H08, H17 omitidos; mutante que aceite `*_type` morto |
| C20 | Derivados e metadados | Casos H | H01–H07, H09, H10 protegidos; H08 e H17 omitidos (regra U); H11–H16 e H18 preservados; mutantes "hash como METADADO" e "expires_at como DERIVADO" mortos |
| **C21** | Evidência E3 | E01–E09 | 3 positivos INALTERADO; 4 negativos OMITIDO; 2 por R2 MASCARADO; mutantes que aceitem `keys` sem qualificador, sufixo extra ou elemento NENHUM mortos (E04–E06) |
| **C22** | Arrays e R1 | A01–A07 | Só A02/A03 tratados como pares; A01, A05, A06, A07 omitidos; A04 preservado; mutante que trate `'{…}'::text[]` isolado como pares morto (A01) |

## 8. Plano de implementação em etapas reversíveis

Igual à v1, com os portões atualizados:

| Etapa | Conteúdo | Portão |
|---|---|---|
| **E0** (esta entrega) | Desenho v3, matriz e nomes congelados (E0 **não** declarada aprovada) | Nova auditoria independente; autorização do titular para iniciar a E1 |
| E1 | Analisador léxico + G1–G8 em modo sombra | 100 % sem perda; C13 |
| E2 | Decodificação, classificação de nomes (5.3), papéis (5.4), léxicos em VALUES | C11, C19 |
| E3 | Árvore, R1–R8, G9, rastreio por literal (modo sombra); relatório "sai/fica" dos passos r9; diferenças contra a r9 | C18; projeção da 6.3 confirmada; diferenças explicadas |
| E4 | Troca dos passos estruturais r9 pelas regras R1–R8 | C1–C5, C8–C10, C16, C17, C20 |
| E5 | Montagem nos 4 blocos, fixture, mutação, desempenho, tamanho | C6, C7, C12–C14 |
| E6 | Relatório, hashes, publicação | Auditoria independente; depois, autorização do titular para produção |

## 9. Riscos de falsos positivos e de perda de informação

Riscos da v1 e da v2 mantidos. Novos ou alterados na v3:

| # | Risco | Efeito | Mitigação |
|---|---|---|---|
| R-U1 | Regra U omite campos em que o gatilho está numa coluna de categoria fora da lista exata (`credential_type`, `token_type`) | Campo legítimo invisível (H17) | Proposta P-CL1 (seção 11) para decisão do auditor; custo nos objetos reais continua projetado em 0 (6.3: nenhum gatilho real está em coluna DESCONHECIDO) |
| R-E3 | Padrão E3 estreito demais | Listas legítimas com outro nome de variável são omitidas | Ampliar só com caso congelado positivo e negativo; nunca por padrão aberto |
| R-E3b | Elemento de lista E3 que é nome FRACO mas guarda segredo | Falso negativo | Exigência de que **todo** elemento seja nome classificado; camada de conteúdo e residual continuam |
| R-A1 | Construtor de pares com argumento não literal (array vindo de variável) | Não há literal para mascarar | Fora do escopo: sem literal, nada a esconder; o valor vem de variável |

## 10. Parecer

**Desenho v3 pronto para nova auditoria independente. A E0 não está declarada aprovada.**

1. As três inconsistências apontadas foram corrigidas pela regra geral, sem alterar a lista CLASSIFICADOR. A
   revisão de todos os 188 casos achou mais dois casos com a mesma contradição do R10H08 (R10H17 e R10R03), corrigidos
   pela mesma regra U.
2. E3 virou padrão exato e verificável, sustentado pela 5.3. R1 só reconhece pares onde o construtor dá a semântica.
3. Contagens, critérios, hashes, reprodução e ON/OFF foram conferidos por script (seção 12).

**Para decisão do auditor:** a proposta P-CL1 (seção 11), que **não está adotada**.

**Insumo pendente do titular, antes da E4:** a versão do PostgreSQL de produção.

**A implementação continua dependendo da autorização do titular depois da nova auditoria.**

## 11. Proposta separada P-CL1 (NÃO adotada nesta versão)

**Proposta:** aceitar como CLASSIFICADOR as colunas cujo nome tenha **núcleo de credencial seguido exatamente de
`type`, `kind` ou `scheme`** (ex.: `credential_type`, `token_type`, `auth_type`, `key_type`, `auth_scheme`).

**Justificativa arquitetural:** esse padrão descreve a categoria de credencial (OAuth `token_type = 'Bearer'`, tipo de
credencial de um provedor). Ele é diferente de `doc_type` ou `payment_status`, que não têm núcleo de credencial e
continuariam DESCONHECIDO.

**Impactos, se adotada:**

| Caso | Hoje (v3) | Com P-CL1 |
|---|---|---|
| R10H08 `credential_type = 'apiKey' AND credential_value = '…'` | OMITIDO | MASCARADO (`credential_value` mascarado por R2; `'apiKey'` preservado por (a)) |
| R10H17 `token_type = 'Bearer' AND status = 'active'` | OMITIDO | INALTERADO |
| R10R03 `doc_type = 'apiKey' AND doc_number = '…'` | OMITIDO | OMITIDO (sem núcleo de credencial: não muda) |
| R10R10 `doc_type = 'apiKey'` | MASCARADO | MASCARADO (não muda) |

**Riscos:** uma coluna `token_type` que guarde o próprio token. Isso é improvável, mas a proteção estrutural
deixaria de cobri-la; a camada de conteúdo continuaria valendo.

**Testes necessários antes de adotar** (não congelados nesta versão, para não misturar a proposta com a matriz
vigente):

- `token_type` com valor que pareça token (deve mascarar pela camada de conteúdo ou omitir);
- `auth_scheme = 'Basic'` (deve preservar);
- `key_type_backup` (sufixo extra; não pode casar);
- `secret_type` com VALOR ao lado (deve mascarar o VALOR).

A adoção exige decisão explícita do auditor e uma nova versão do desenho.

## 12. Relatório de reprodução, arquivos preservados e declaração

**Reprodução** (`verifica-reproducao-v3.sh`; saída completa em `RELATORIO-REPRODUCAO-v3.md`): 26 de 26
verificações OK.

- `SHA256SUMS` de `h3b-coleta` (r9), `h3b-coleta-r9a`, `h3b-r10-desenho` (v1) e `h3b-r10-desenho-v2` conferem;
- os arquivos de casos v1, v2 e v3 e a reclassificação são regenerados byte a byte pelos scripts;
- os SQL de linha de base v1, v2 e v3 são regenerados iguais;
- reexecutados em ON e OFF, eles dão CSVs idênticos aos publicados, e ON = OFF nos três;
- `motores/bloco4-r9.sql` é igual nas três versões e igual a `auditoria/h3b-coleta/bloco4.sql` (SHA-256 `7a62cc5b…`);
- as tabelas corrigidas e a matriz consolidada são regeneradas iguais.

**Arquivos preservados, sem nenhuma alteração** (verificado com `git diff` contra a base e com os `SHA256SUMS`):

| Pasta | Conteúdo | Base |
|---|---|---|
| `auditoria/h3b-coleta/` | r9: os quatro blocos, motor, casos R4–R9, relatórios | `ba9ee85` |
| `auditoria/h3b-coleta-r9a/` | R9A: casos congelados `a83434a`, resultados, relatório | `970c1ed` |
| `auditoria/h3b-r10-desenho/` | Desenho v1, casos v1, reclassificação, prova de viabilidade | `0f19ab9` |
| `auditoria/h3b-r10-desenho-v2/` | Desenho v2, casos v2, nomes v2, supersede v2 e a tabela original (com o defeito de formatação, mantida como estava) | `0ff3a58` |

A `main` não foi tocada: esta branch descende só das branches de auditoria.

**Declaração:** nenhuma parte da R10 foi implementada, a E1 não foi iniciada, nenhum SQL foi executado no Lovable ou
em produção, nenhuma migration foi criada e não houve merge, publicação ou deploy. Todas as execuções desta versão
rodaram em PostgreSQL 16.15 local e descartável:

- o motor r9 exato nos 17 casos novos;
- a reexecução das linhas de base v1 e v2 para conferência.

---

### Anexo A · Arquivos desta versão

| Arquivo | Conteúdo |
|---|---|
| `DESENHO-R10-v3.md` | Este documento |
| `casos-r10-v3-novos.tsv`, `gen_casos_r10_v3.py` | 17 casos novos congelados |
| `supersede-r10-v3.tsv` | H08, H17, R03: expectativa e classe vigentes, literais que devem sumir, justificativa |
| `nomes-r10-v3.tsv` | 111 nomes (v2 + 11 novos) |
| `matriz-consolidada-r10-v3.tsv` | 188 casos R9A/R10 com expectativa vigente e fonte |
| `mktabelas-v3.py` | Gera as tabelas corrigidas, a matriz e as contagens |
| `tabela-linha-de-base-v1-corrigida.md`, `tabela-linha-de-base-v2-corrigida.md`, `tabela-linha-de-base-v3.md` | Tabelas com `\|` escapado |
| `mkbase-r10-v3.py`, `linha-de-base-r9-casos-r10-v3.sql`, `linha-de-base-r9-casos-r10-v3-{on,off}.{csv,err}` | Motor r9 exato nos casos v3 |
| `motores/bloco4-r9.sql` | Cópia do `bloco4.sql` de `ba9ee85` |
| `verifica-reproducao-v3.sh`, `RELATORIO-REPRODUCAO-v3.md` | Reprodução |
| `SHA256SUMS` | Hashes |

### Anexo B · Reprodução

```bash
cd auditoria/h3b-r10-desenho-v3
PSQL="psql" ./verifica-reproducao-v3.sh      # requer banco local t3 (stubs da R9A); nada de produção
```

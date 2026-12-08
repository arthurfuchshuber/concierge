# Revisão independente: casos-teste-r9.tsv

Escopo: só li `/tmp/h3bq/rev9/casos-teste-r9.tsv` (71 casos: K01–K40, P01–P26). Não li o motor nem executei SQL. As conclusões vêm só da regra descrita (componente inteiro delimitado por `_ . , / { -` + fronteira camelCase dentro de IN/ANY/ALL; fora disso, basta o nome conter a palavra).

## 1. Achados de maior impacto

### A1. P19 contradiz a regra declarada e o P25 (incoerência, ALTA)
`credentials_released_pending` / `credentials_released_done`: `credentials` é **componente inteiro** delimitado por `_`, e `credentials` está na lista. Pela regra antiga, que só usa separadores, o literal depois de `'credentials_released_pending'` (ou seja, `'credentials_released_done'`) seria mascarado. Mesmo assim o caso espera INALTERADO. O P25 (`cookie_consent`), que tem a mesma estrutura (palavra sensível como 1º componente separado por `_`), espera MASCARADO. As duas expectativas só convivem se houver uma exceção que a regra descrita não menciona, por exemplo "o literal seguinte também é um nome sensível, então não é valor", ou uma lista de status. Isso é exatamente o tipo de exceção genérica que a correção diz evitar.
Recomendação: decidir e documentar.
- Se a exceção existe, ela tem de ser descrita e testada nos dois sentidos. O caso V60 (allowlist de nomes `'apiKey', 'clientSecret'`) cobre isso. Também falta um caso que mostre que a exceção não abre vazamento, por exemplo `('credentials_x', 'valorreal')`.
- Se não existe, o P19 deveria aceitar `MASCARADO|INALTERADO` e ter em deve_permanecer pelo menos `'credentials_released_pending'::text`. Sem segredo real, ser permissivo aqui não abre vazamento.

### A2. deve_permanecer só cobre o prefixo em vários casos K (lacuna, MÉDIA-ALTA)
K31–K38 e K40 checam apenas o trecho **até a aspa de abertura** do valor, por exemplo `any (array['clientSecret', '`. Um motor que engolisse o fim da expressão (`'])`, `'));`, `::text)))`, ou o resto da definição) passaria. Os K11–K27 checam prefixo e sufixo, que é o padrão correto. Exemplos:
- K31: a linha secreta é a **última**, então nada verifica que a máscara não avança além dela. Falta o caso inverso, com a linha secreta primeiro (V37).
- K33/K34/K38: falta `']);` / `'::text]);`.
- K36 (política): falta `'::text)))`, o fechamento da política.
- K39 (PL/pgSQL): não exige que `'clientSecret'` nem `IF (k, v) IN ((` permaneçam. Se o motor mascarasse o próprio nome ou a linha toda do IF, o caso continuaria passando, desde que THEN/RETURN/END IF sobrevivessem.
- K30: não verifica `select (k, v) in ((`.

### A3. Nenhum caso MASCARADO verifica o marcador (MÉDIA)
Nenhum deve_permanecer inclui `[omitido`. Um motor que **apagasse** o valor (`'clientSecret', ''`) ou o trocasse por outra coisa passaria em todos os K11–K40. Isso muda a semântica do SQL exibido e esconde que houve mascaramento. Sugiro acrescentar `[omitido` (prefixo comum de `[omitido]` e `[omitido:literal]`) ao deve_permanecer dos casos MASCARADO. Os casos novos já fazem isso.

### A4. Casos de "auditoria" K01–K10 não isolam a regra (MÉDIA)
Os valores `FAKE_SECRET_CAMELCASE_123` etc. têm maiúsculas, dígitos e `_`. As regras de entropia ou de formato podem mascará-los por conta própria, então o caso passa mesmo que a regra camelCase não exista. Além disso, contêm a palavra `SECRET` no próprio valor. Os valores também se repetem entre pares (K01/K06, K02/K07, …, K05/K10). Esses casos valem como regressão, mas não provam a correção. K11–K27 já cobrem o ponto com valores isolados. Sugiro rotular K01–K10 explicitamente como "não discriminantes".

## 2. Achados menores

- **P11**: a condição diz `passportNumber`, mas a entrada usa `passportCountry` (descrição incoerente com a entrada).
- **P25/P26**: o mesmo segredo `grantedall` aparece nos dois casos (não é único). Também estão na série P (preservação), mas esperam MASCARADO. Convém renomear para série de coerência ou adicionar uma nota. A expectativa em si está **correta**: `cookie` é componente inteiro nos dois. É um falso positivo aceito pela regra, coerente com "sem exceções genéricas".
- **P22** (literal vazio → INALTERADO): coerente, mas depende de o motor não trocar `''` por `'[omitido]'`. Se trocar, o resultado seria MASCARADO sem prejuízo de segurança. A expectativa estrita é aceitável desde que seja intencional.
- **P13/P14** (tudo em maiúsculas): corretos, porque não há fronteira camelCase em `AUTHENTICATED` e `TOKENIZER`. O caso simétrico perigoso, `CLIENTSECRET` (segredo real em maiúsculas sem fronteira), não existe. Adicionei como sonda (V12).
- Nenhum caso aceita OMITIDO. Está correto: não há por que omitir o campo inteiro aqui.

## 3. Verificação de cada preservação (P01–P24)
Conferi cada nome contra o critério "a palavra sensível é componente inteiro?":
- `authenticated`, `awaiting_authorization`, `authorization_issue`, `awaitingAuthorization`, `authorizationIssue`, `authenticatedUsers`, `authorName`: auth só aparece como prefixo de outra palavra. INALTERADO correto.
- `keyboardLayout`, `monkey`, `turkeyLeg`, `hotkeyEnabled`: key é parcial. Correto.
- `tokenizerName`, `TOKENIZER`: correto. `passengerCount`, `passportCountry`, `compassHeading`, `bypassMode`: correto. `secretaryName`, `sessionized`: correto.
- **Exceção: P19** (ver A1). `credentials` é componente inteiro.
Nenhum caso de preservação esconde um componente inteiro além do P19. Nenhum caso K tem expectativa errada: todos os nomes K11–K40 têm a palavra como componente inteiro pela fronteira camelCase, de sigla ou dígito→maiúscula. Isso inclui `oauth2Token` (oauth2|Token), `APIKey` (API|Key) e `clientSECRET`/`appSECRET` (minúscula→maiúscula, com o componente em maiúsculas indo até o fim).

## 4. Lacunas de cobertura (cobertas por casos novos)
1. **Formas de fronteira**: PascalCase com palavra no fim (`ClientSecret`), sigla + Maiúscula+minúscula (`JWTSecret`, `AWSSecretAccessKey`, `userAPIKey`, `HTTPSession`, `OAuthToken`), dígito→maiúscula (`v2ApiKey`), palavra no **meio** (`apiKeyPrimary`, `signingSecretHex`), cauda em maiúsculas (`apiKEY`), nome todo em maiúsculas (`APIKEY`, `CLIENTSECRET`).
2. **Plurais**: `apiKeys`, `refreshTokens`, `userCredentials` (na lista). Também `clientSecrets` e `dbPasswords`. **Atenção**: `secrets` e `passwords` não estão na lista de palavras. Por isso `clientSecrets` / `client_secrets` dentro de IN provavelmente vazam, inclusive com separadores, ou seja, a lacuna é anterior à correção. V17/V18 são sondas: esperam MASCARADO e, se falharem, a lista deve ganhar secrets/passwords/cookies/sessions/signatures/pwds.
3. **Armadilhas de preservação que devem mascarar**: `authorizedKeysPath` (Keys é inteiro), `sessionTimeout`, `passThrough`. Estes testam o critério na direção oposta.
4. **Sintaxes**: `IN (VALUES …)`, IN com subconsulta sobre VALUES, `ARRAY[…]::text[]`, literal de array `'{clientSecret,valor}'::text[]`, `ANY ((ARRAY[…]))`, `SOME`, linha com 3 elementos, IN simples com 4 elementos (detecta máscara em cascata), linha secreta seguida de linha normal, duas linhas secretas, forma do `pg_get_expr` em maiúsculas.
5. **Par invertido** `(v, k) in (('valor', 'clientSecret'))`: a regra "valor depois do nome" não cobre e o segredo vaza. V36 é sonda e espera MASCARADO. Se falhar, é uma limitação real a documentar, não algo para afrouxar no teste.
6. **Casts**: `::character varying` só no nome e nos dois lados, `CAST(x AS text)` (o nome não é seguido de vírgula logo depois), tipo entre aspas `::"text"`.
7. **Preservações novas**: passwordless|Login, PASSPORT|Number, KEYBOARD|Layout, AUTHOR|Name, O|Author|Name, credentialing|Status, keynote|Speaker, tokenomics|Model, cookiecutter|Template, signatureless|Mode, user_author|Name (separador + parcial), keyboard2|Layout, Tokenizer|Name, monkey|Business com casts, nome sensível seguido de coluna (não literal).
8. **Allowlist só de nomes** (`k in ('apiKey', 'clientSecret')`, V60): não há segredo, então aceita as duas classes, mas exige que `'apiKey'` permaneça. Isso documenta a mesma questão do P19.

## 5. Arquivo de casos novos
`/tmp/h3bq/rev9/casos-novos-r9.tsv`: 60 casos (V01–V60). São 44 com expectativa MASCARADO (4 deles sondas de limite/lacuna: V12, V17, V18, V36), 15 com INALTERADO e 1 com `INALTERADO|MASCARADO` (V60, sem segredo). Os valores usam só letras minúsculas, sem dígitos e sem palavras sensíveis, e são únicos entre todos os casos. Isso foi verificado por script. Nos casos MASCARADO, deve_permanecer inclui o prefixo **e** o sufixo em volta do valor, mais `[omitido`. As exceções são V31 (o literal inteiro contém nome e valor) e V36 (sonda). Nos casos INALTERADO, deve_permanecer é a entrada inteira.

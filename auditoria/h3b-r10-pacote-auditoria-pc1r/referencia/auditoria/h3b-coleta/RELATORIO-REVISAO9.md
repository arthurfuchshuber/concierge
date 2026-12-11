# H3-b · Pacote de coleta · Revisão 9: nomes sensíveis camelCase em IN/ANY

**Situação: NÃO aprovado.** O pacote foi preparado para nova auditoria independente.

Nesta revisão:
- nada rodou no Lovable nem em produção;
- nenhum dado real foi acessado;
- nenhuma migration foi criada ou aplicada;
- o código da aplicação não mudou.

Todos os testes rodaram num PostgreSQL 16.15 local e descartável, em sessão `default_transaction_read_only = on`.

## 1. Ordem dos fatos

1. **Reprodução com o motor r8 intacto**, antes de qualquer mudança. O motor era o do commit `cfaa756`, com
   `engine.sql` `d75bb109…`. O registro está em `reproducao-r8.txt`.
2. **Primeiro congelamento** (`94a17c8`), feito antes da 1ª correção:
   - 67 casos (`casos-teste-r9.tsv`);
   - 60 casos de uma revisão independente feita sem ver o motor (`casos-teste-r9-complemento.tsv` e
     `REVISAO-INDEPENDENTE-CASOS-R9.md`);
   - o resultado do motor r8 nesses casos (`resultado-motor-r8-nos-casos-r9-*.csv`): 62 vazamentos.
3. **Primeira correção** (fronteira camelCase), com o motor intermediário `d4c39954…`, gerado por
   `build9a-intermediario.py`.
4. **Segundo achado**, feito pela fixture da r9 e não pelos casos. O PostgreSQL grava a política
   `(k, v) IN (('apiKeyPrimary', 'valor'))` como `((k = 'apiKeyPrimary'::text) AND (v = 'valor'::text))`. O
   segredo semeado vazou na saída do bloco 1.
5. **Segundo congelamento** (`6828df8`), feito antes da regra de grupos:
   - 21 casos;
   - 24 casos de uma 2ª revisão independente sem o motor (`REVISAO-INDEPENDENTE-CASOS-R9B.md`), com os achados
     incorporados;
   - 2 preservações;
   - os resultados do motor r8 e do intermediário nesses casos.
6. **Correção final**, com o motor `43502ea5…`.
7. **Uma expectativa alterada depois da execução:** W14, em `supersede-r9-pos-execucao.tsv`. Só o formato exigido
   da máscara mudou; a classe e o segredo cobrado continuam os mesmos (ver 5.1). Nenhuma outra expectativa congelada
   mudou.

O registro completo está em `CONGELAMENTO-R9.md`.

## 2. Problema reproduzido

### 2.1 O P0 da auditoria: camelCase dentro de IN/ANY

**Reproduzido**, com uma ressalva sobre os casos exatos da auditoria.

**Os 5 comandos da auditoria, sem cast e com cast, não vazaram na r8**, mas por outro motivo. Os valores
`FAKE_SECRET_*_123` têm 24 ou mais caracteres, com letra e dígito, e a regra S8 (literal opaco) os troca por
`[omitido:literal]`. A regra do par não atuou.

**O caminho apontado pela auditoria existe.** Com valor de baixa entropia (só minúsculas, sem dígito), a r8 deixa o
valor visível:
- `select (k, v) in (('clientSecret', 'opensesame'));`
- `select (k, v) in (('refreshToken', 'sunsetriver'));`

Fora de IN/ANY, o mesmo par é mascarado pela S5p2a.

**Causa:** `PNAME_WHOLE` exigia um separador explícito (`_ . , / { -`) antes e depois da palavra sensível.
- `apiKey` e `ApiKey` não vazavam porque `apikey` inteiro está na lista e a comparação ignora maiúsculas.
- `clientSecret`, `refreshToken`, `secretKey`, `APIKey`, `oauth2Token` e os demais vazavam.

**Contagem:** o motor r8 falhou em 62 dos 127 casos do 1º congelamento, todos por vazamento.

**Outras formas que vazavam na r8 e foram cobertas na r9:**
- cast `::"text"` (a r8 também desviava esse caso ao modo texto por engano, ver 3.3);
- `CAST('nome' AS text)`;
- nome em maiúsculas sem fronteira (`CLIENTSECRET`);
- par invertido dentro de IN (`(('valor', 'clientSecret'))`).

### 2.2 Achado novo: a forma que o PostgreSQL grava

Em `pg_policies.qual`, e também em CHECK, índices e defaults, o PostgreSQL reescreve as comparações com IN:

| Forma escrita | Forma gravada |
|---|---|
| `(k, v) IN (('nome', 'valor'))` | `((k = 'nome'::text) AND (v = 'valor'::text))` |
| IN de várias linhas | OR de grupos AND |
| `NOT IN` | `((k <> 'nome') OR (v <> 'valor'))` |
| `x IN ('a', 'b')` | `x = ANY (ARRAY['a'::text, 'b'::text])` |

Nas três primeiras formas, a lista IN desaparece. As formas foram obtidas criando políticas num banco local. Para o
bloco 1, que lê políticas, a forma gravada é a única que importa.

O resultado em `resultado-motor-r8-nos-casos-r9b-*.csv`:
- **motor r8:** vaza em 27 dos 47 casos dessa forma;
- **motor intermediário:** vaza em 26 dos 47.

Em funções, a fonte é guardada como foi escrita, então a forma IN continua relevante para a Q6.

## 3. Problema não reproduzido

- **Os 10 comandos literais da auditoria (K01–K10):** a r8 não os vaza, porque a S8 os mascara. Eles continuam na
  matriz como regressão.
- **`auth_hint` (K05/K10):** já é componente inteiro com separador, e a r8 o mascarava também com valor de baixa
  entropia.
- **Desvio indevido ao modo texto por `::"text"`.** O detector de identificador com apóstrofo tomava o `"` de
  fechamento por um de abertura e mandava o campo ao modo texto. Isso foi encontrado e corrigido. A r8 não
  *vazava* nesse caso por causa do desvio, e sim porque o modo texto não aceitava cast no par (ver 4.3).

## 4. Correção implementada

As mudanças estão em `build9.py`; o diff completo está em `diff-revisao8-para-revisao9.diff`. O motor continua
idêntico nos 4 blocos.

### 4.1 Fronteira camelCase em `PNAME_WHOLE` (regra S5p2b e seu detector residual)

A palavra sensível conta como componente inteiro quando começa:
- no início do nome;
- depois de um separador;
- numa passagem minúscula/dígito → Maiúscula (`client|Secret`, `oauth2|Token`);
- numa passagem SIGLA → Maiúscula+minúscula (`API|Key`, `HTTP|Session`).

E quando termina:
- no fim do nome;
- antes de um separador;
- antes de Maiúscula depois de minúscula;
- antes de Maiúscula+minúscula (`TOKEN|Value`);
- antes de um dígito.

Ficam visíveis os casos em que a palavra sensível é só parte de outra palavra: `authenticated`,
`awaitingAuthorization`, `authorizationIssue`, `keyboardLayout`, `monkey`, `tokenizerName`, `passengerCount`,
`secretaryName`, `AUTHENTICATED`, `TOKENIZER`, `OAuthorName` e `passwordlessLogin`. Não há exceção por lista de
palavras.

### 4.2 Nome sem separador nem fronteira

Inclui formas como `CLIENTSECRET` e `stripeapikey`. O nome conta como sensível quando **termina** numa palavra forte
longa: `secret(s)`, `password(s)`, `passwd`, `token(s)`, `apikey(s)` ou `credential(s)`.

`key`, `pass`, `auth`, `session` e `cookie` ficaram de fora, porque terminam palavras comuns (`monkey`, `bypass`,
`oauth`).

### 4.3 Casts no par

- `CAST` agora aceita tipo entre aspas duplas (`::"text"`).
- Os pares aceitam `CAST('nome' AS tipo)` (S5p1, S5p2a, S5p2b e residuais).
- **Modo texto (fallback): regra nova TP.** Um par com cast depois do nome é mascarado, e o detector residual foi
  atualizado. Na r8, o modo texto deixava `('privateKey'::text, 'valor'::text)` visível.

### 4.4 Detector de `"ident'"`

O detector agora consome literais e identificadores anteriores como unidades e só dispara num `"` de abertura fora de
literal. Os casos que já desviavam ao modo texto continuam desviando, por exemplo `"it''s"`.

### 4.5 Par invertido numa linha de IN (S5p2c)

Em `(('valor', 'nomeSensível'))`, o valor é mascarado quando:
- o nome é componente inteiro;
- o par está no início de uma linha de IN;
- o par fecha a linha.

Listas simples de valores, como `ARRAY['credentials_released_pending', 'credentials_released_done']`, não são
afetadas.

### 4.6 Grupos AND/OR, a forma gravada pelo PostgreSQL (S5g1–S5g4, no modo SQL e no modo texto, com residuais)

O literal é mascarado quando está no mesmo grupo de uma comparação (`= <> != IS DISTINCT FROM`) com um literal que é
nome sensível inteiro. O mesmo grupo significa conjuntos ligados por AND/OR no mesmo nível de parênteses.

A regra vale:
- antes ou depois do nome;
- a vários conjuntos de distância (todos os literais do grupo);
- com `NOT (... IS DISTINCT FROM ...)`, casts compostos e ANY no conjunto vizinho;
- na forma sem parênteses escrita à mão (`k = 'apiKey' and v = 'x'`).

A regra não atravessa para outro grupo do OR: em `((k='mode') AND (v='serene')) OR ((k='apiKey') AND (v=…))`, o
`'serene'` fica.

Ficam visíveis:
- o literal vazio;
- o primeiro argumento de `current_setting(...)`.

## 5. Testes aprovados

### 5.1 Casos

| Conjunto | Casos | ON | OFF |
|---|---|---|---|
| r6 a r8, sem mudança de expectativa | 573 | 573 | 573 |
| r9 (K, P) | 67 | 67 | 67 |
| r9, revisão independente 1 (V) | 60 | 60 | 60 |
| r9, forma gravada (X, Y) e revisão independente 2 (W) | 47 | 47 | 47 |
| **Total** | **747** | **747** | **747** |

- Os CSVs de ON e OFF são idênticos byte a byte. A matriz está em `teste-mascara-resultado.md` e os brutos em
  `resultado-execucao-{on,off}.csv/.err`, com stderr vazio.
- N35, C08 e C09 continuam aprovados.
- **W14 (decidido depois da execução).** O revisor exigiu `= '[omitido]'::text` e avisou que bastava mudar a
  constante se o motor usasse outro formato. A S5v da r8 já mascara esse caso no formato `= [omitido]::text`, com o
  segredo ausente desde a r8. Testei uma regra nova para chave JSON (`->>`), mas ela era redundante e quebrava a
  isenção de `jsonb_typeof` (S18, N28), então foi retirada.

### 5.2 Corpus do repositório (133 funções e 307 políticas)

- A saída é idêntica à da r8, byte a byte: 438 de 440 itens intactos.
- Os 2 falsos positivos documentados são os mesmos (`fiscal_authorization_issue` e
  `replace_permission_assignment`); não havia solução localizada que não reabrisse o N35.
- ON e OFF são idênticos.
- O detalhe está em `inspecao-falsos-positivos.md`.

### 5.3 Os quatro blocos com fixtures (banco `t9` = r6 + r7 + r8 + `fixture-local-r9.sql`)

- O motor é idêntico nos 4 blocos (`43502ea5…`) e no teste.
- Todos rodaram com rc = 0 e stderr vazio.
- **Nenhum dos 55 segredos semeados aparece em nenhuma saída**: são os 49 anteriores mais 6 da r9, entre eles o da
  política reescrita.
- Os trechos obrigatórios estão presentes.
- Na Q6, toda função alterada sai com `definicao_integral = false`.
- Os blocos 1 a 3 são iguais em ON e OFF. O bloco 4 difere só no valor de `standard_conforming_strings`.
- O detalhe está em `verificacao-blocos.md`.

### 5.4 Varredura de escrita e reprodutibilidade

- `varredura-escrita.txt`: nenhum comando de escrita; os 6 arquivos são um único SELECT cada.
- Regenerar os blocos a partir de `build9.py` e `assemble9.py` reproduz os mesmos bytes.

## 6. Limitações remanescentes

1. **O par invertido fora de IN continua visível.** É o caso `select ('valor', 'clientSecret')` numa função, igual à
   r8. Ele está fora do escopo desta correção.
2. **Os grupos AND/OR são reconhecidos por padrão textual, com até 3 níveis de parênteses por conjunto.**
   - Um conjunto-alvo mais aninhado não é mascarado.
   - Um literal-alvo dentro de lista, no conjunto anterior ao nome, também não. Exemplo:
     `(v = ANY (ARRAY['x'])) AND (k = 'apiKey')`.
   - O caso simétrico, com o nome antes da lista, é mascarado.
3. **O nome sensível precisa ser um literal.** Se a chave vem de outra coluna ou de uma subconsulta, não há como
   saber.
4. **Nome sem separador terminado em `key`, `pass`, `auth`, `session` ou `cookie`** (ex.: `clientkey`) não conta
   como sensível dentro de IN e de grupos. Fora deles, PNAMEX continua mascarando.
5. **Falsos positivos conscientes, por coerência com o snake_case:**
   - `cookieConsent` e `sessionTimeout` mascaram o valor;
   - `OAuthProvider` é lido como `O|Auth|Provider` e mascara o valor;
   - `x IN ('mode', 'apiKey')` mascara `'mode'` (S5p2c).
6. **Os blocos ficaram maiores:** de cerca de 200 KB para 343 a 352 KB cada. Antes de colar no editor SQL do
   Lovable, conferir se ele aceita esse tamanho.

## 7. Riscos ainda não eliminados

1. **O corpus é o texto das migrations, não a forma gravada.**
   - As 307 políticas foram testadas como estão escritas no repositório.
   - A taxa de falso positivo das regras de grupo sobre a forma gravada em produção (com `::text` e parênteses
     extras) não foi medida.
   - Medir exige aplicar o corpus num banco local e ler `pg_policies`, o que não foi feito nesta revisão.
2. **Toda proteção por padrão textual é incompleta.** Um segredo de baixa entropia, sem nome sensível perto e fora
   destas estruturas, continua indistinguível de um valor legítimo. O motor não substitui a revisão humana da saída
   antes de enviá-la.
3. **As revisões independentes foram feitas por outro agente de IA sem acesso ao motor**, não por uma pessoa.
4. **A correção cresceu além do P0 original** (itens 4.5 e 4.6). As regras novas precisam da mesma auditoria
   independente que o P0.

## 8. Arquivos

O SHA-256 de todos os arquivos da pasta está em `SHA256SUMS`.

**Blocos e motor:**
- `bloco1.sql` `b5a995f9…`
- `bloco2.sql` `5eafd9d2…`
- `bloco3.sql` `1eb23b14…`
- `bloco4.sql` `7a62cc5b…`
- `engine.sql` `43502ea5…`

**Fontes:** `build9.py` (+ `r6parts.py`), `assemble9.py`, `mktest9.py`, `mkinspecao9.py`, `mkmatriz9.py`,
`mkfp9.py`, `verifica9.py`, `runtests9.sh` e `runblocks9.sh`.

**Casos e revisões:**
- `casos-teste-r9*.tsv`;
- `REVISAO-INDEPENDENTE-CASOS-R9.md` e `REVISAO-INDEPENDENTE-CASOS-R9B.md`;
- `CONGELAMENTO-R9.md`;
- `supersede-r9-pos-execucao.tsv`.

**Resultados:**
- `resultado-motor-r8-nos-casos-r9*.csv` e `resultado-motor-r9a-nos-casos-r9b-*.csv`;
- `resultado-execucao-*.csv/.err`;
- `inspecao-repositorio-saida-*.csv/.err` e `inspecao-repositorio-saida.r8.csv`;
- `saida-bloco*-*.csv/.err`.

**Fixtures:** `fixture-local-r9.sql`, `segredos-semeados-r9.txt` e `devem-aparecer-r9.txt`.

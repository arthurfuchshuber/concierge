# Matriz dos testes da máscara do bloco 4 (revisão 4)

Todos os valores são fictícios; nenhuma credencial real foi usada. Executado em PostgreSQL 16.15 local e descartável, banco UTF-8, sessão com `default_transaction_read_only = on` e `standard_conforming_strings = on`. A cadeia de máscaras e o detector residual do teste são copiados automaticamente do `bloco4.sql` entregue (script `teste-mascara.sql`).

Classes de resultado: **MASCARADO** (o segredo some e o resto útil do texto fica), **OMITIDO** (o campo inteiro sai como `[omitido: possível segredo não mascarado com segurança]`), **INALTERADO** (o texto sai idêntico à entrada).

Um caso só é aprovado quando três condições valem juntas: a classe obtida é a esperada; nenhum dos trechos secretos listados aparece no valor obtido; e os trechos úteis listados para aquele caso continuam no texto.

**Resultado: 97 de 97 aprovados.** Os 46 casos originais (P01–P36, N01–N10) estão incluídos com os mesmos identificadores e entradas.


## Segredos por padrão (casos originais P01–P36)

| ID | Condição testada | Entrada fictícia | Esperado | Obtido | Valor obtido | Segredo ausente | Estrutura preservada | Aprovado |
|---|---|---|---|---|---|---|---|---|
| P01 | JWT completo solto | `token antigo eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM fim` | MASCARADO | MASCARADO | `token antigo [omitido:jwt] fim` | sim | sim | sim |
| P02 | Authorization: Bearer em JSON | `{"Authorization":"Bearer FAKEtoken123abcDEF456"}` | MASCARADO | MASCARADO | `{"Authorization":[omitido]}` | sim | sim | sim |
| P03 | Authorization: Bearer com JWT em headers:= | `headers:='{"Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM"}'::jsonb` | MASCARADO | MASCARADO | `headers:='{"Authorization": [omitido]}'::jsonb` | sim | sim | sim |
| P04 | cabeçalho apikey em JSON | `{"apikey":"fakeShortKey99"}` | MASCARADO | MASCARADO | `{"apikey":[omitido]}` | sim | sim | sim |
| P05 | apikey em jsonb_build_object | `jsonb_build_object('apikey', 'fakeShortKey77', 'Content-Type', 'application/json')` | MASCARADO | MASCARADO | `jsonb_build_object('apikey', '[omitido]', 'Content-Type', 'application/json')` | sim | sim | sim |
| P06 | Authorization em jsonb_build_object | `jsonb_build_object('Authorization', 'Bearer fakeTok55', 'x', 1)` | MASCARADO | MASCARADO | `jsonb_build_object('Authorization', '[omitido]', 'x', 1)` | sim | sim | sim |
| P07 | cabeçalho x-api-key | `{"x-api-key": "FAKEXAPIKEY0001"}` | MASCARADO | MASCARADO | `{"x-api-key": [omitido]}` | sim | sim | sim |
| P08 | prefixo sb_secret_ | `key sb_secret_FAKEfakeFAKE1234567890abc` | MASCARADO | MASCARADO | `key [omitido:chave]` | sim | sim | sim |
| P09 | prefixo sb_publishable_ | `sb_publishable_FAKEpub0987654321zzz` | MASCARADO | MASCARADO | `[omitido:chave]` | sim | sim | sim |
| P10 | Stripe sk_live_ | `sk_live_FAKE51Habcdefghijklmnop` | MASCARADO | MASCARADO | `[omitido:chave]` | sim | sim | sim |
| P11 | GitHub ghp_ | `ghp_FAKEaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa` | MASCARADO | MASCARADO | `[omitido:chave]` | sim | sim | sim |
| P12 | AWS AKIA | `aws AKIAFAKEFAKEFAKE1234 ok` | MASCARADO | MASCARADO | `aws [omitido:chave] ok` | sim | sim | sim |
| P13 | Google AIza | `AIzaFAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE123` | MASCARADO | MASCARADO | `[omitido:chave]` | sim | sim | sim |
| P14 | parâmetro de URL api_key | `https://api.example.com/v1/x?api_key=FAKEQ1234&lang=pt` | MASCARADO | MASCARADO | `https://api.example.com/v1/x?api_key=[omitido]&lang=pt` | sim | sim | sim |
| P15 | parâmetro de URL apikey | `https://api.example.com/v1/x?apikey=FAKEQ5678` | MASCARADO | MASCARADO | `https://api.example.com/v1/x?apikey=[omitido]` | sim | sim | sim |
| P16 | parâmetro de URL token | `https://h.example.com/cb?id=7&token=FAKETOK9` | MASCARADO | MASCARADO | `https://h.example.com/cb?id=7&token=[omitido]` | sim | sim | sim |
| P17 | parâmetro de URL key | `https://maps.example.com/api?key=FAKEKEYZ&q=a` | MASCARADO | MASCARADO | `https://maps.example.com/api?key=[omitido]&q=a` | sim | sim | sim |
| P18 | parâmetro de URL password | `https://h.example.com/login?user=a&password=FAKEPASS1` | MASCARADO | MASCARADO | `https://h.example.com/login?user=a&password=[omitido]` | sim | sim | sim |
| P19 | URL de conexão postgres com senha | `postgresql://app_user:FAKEdbPass!@db.example.com:5432/postgres` | MASCARADO | MASCARADO | `postgresql://[omitido]@db.example.com:5432/postgres` | sim | sim | sim |
| P20 | URL https com usuário e senha | `https://admin:FAKEhttpPw@hooks.example.com/x` | MASCARADO | MASCARADO | `https://[omitido]@hooks.example.com/x` | sim | sim | sim |
| P21 | conninfo password= | `host=db.example.com user=app password=FAKEconnPw dbname=postgres` | MASCARADO | MASCARADO | `host=db.example.com user=app password=[omitido] dbname=postgres` | sim | sim | sim |
| P22 | return_message com JWT após Bearer | `ERROR: 401 invalid token "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM"` | MASCARADO | MASCARADO | `ERROR: 401 invalid token "Bearer [omitido]"` | sim | sim | sim |
| P23 | return_message com apikey em JSON | `response: {"message":"bad","apikey":"FAKERET111"}` | MASCARADO | MASCARADO | `response: {"message":"bad","apikey":[omitido]}` | sim | sim | sim |
| P24 | segredo opaco longo (base64) | `secretvalue FAKEbase64QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo0123456789` | MASCARADO | MASCARADO | `secretvalue [omitido:longo]` | sim | sim | sim |
| P25 | hexadecimal longo | `sig 0123456789abcdef0123456789abcdef0123` | MASCARADO | MASCARADO | `sig [omitido:hex]` | sim | sim | sim |
| P26 | Authorization: Basic | `Authorization: Basic RkFLRTpGQUtFcGFzcw==` | MASCARADO | MASCARADO | `Authorization: [omitido] [omitido]` | sim | sim | sim |
| P27 | client_secret em formulário | `grant_type=client_credentials&client_secret=FAKECS42` | MASCARADO | MASCARADO | `grant_type=client_credentials&client_secret=[omitido]` | sim | sim | sim |
| P28 | cabeçalho em texto (apikey: valor) | `apikey: FAKEhdr31` | MASCARADO | MASCARADO | `apikey: [omitido]` | sim | sim | sim |
| P29 | service_role_key em JSON | `{"service_role_key": "FAKEsrk77"}` | MASCARADO | MASCARADO | `{"service_role_key": [omitido]}` | sim | sim | sim |
| P30 | atribuição plpgsql := | `v_secret := 'FAKEplsql1';` | MASCARADO | MASCARADO | `v_secret := [omitido];` | sim | sim | sim |
| P31 | argumento nomeado => | `fn(api_key => 'FAKEnamed2')` | MASCARADO | MASCARADO | `fn(api_key => [omitido])` | sim | sim | sim |
| P32 | cabeçalho customizado X-Custom-Auth | `{"X-Custom-Auth": "FAKEcust3"}` | MASCARADO | MASCARADO | `{"X-Custom-Auth": [omitido]}` | sim | sim | sim |
| P33 | cookie de sessão | `Cookie: session=FAKEsess4` | MASCARADO | MASCARADO | `Cookie: [omitido]` | sim | sim | sim |
| P34 | return_message com senha em conninfo | `could not connect: password=FAKEret5 host=x` | MASCARADO | MASCARADO | `could not connect: password=[omitido] host=x` | sim | sim | sim |
| P35 | JWT truncado em 2 partes (rede de segurança) | `falha: token eyJhbGciOiJIUzI1NiJ9.eyJmYWtlIjp0cnVlfQ no cabeçalho` | OMITIDO | OMITIDO | `[omitido: possível segredo não mascarado com segurança]` | sim | sim | sim |
| P36 | sb_secret_ partido por quebra de linha (rede de segurança) | `x sb_secret_⏎FAKEbroken6` | OMITIDO | OMITIDO | `[omitido: possível segredo não mascarado com segurança]` | sim | sim | sim |

## Textos legítimos (casos originais N01–N10)

| ID | Condição testada | Entrada fictícia | Esperado | Obtido | Valor obtido | Segredo ausente | Estrutura preservada | Aprovado |
|---|---|---|---|---|---|---|---|---|
| N01 | comando sem segredo (http_post só com URL) | `select net.http_post(url:='https://abcd.supabase.co/functions/v1/auto-checkout-scan', body:='{}'::jsonb)` | INALTERADO | INALTERADO | `select net.http_post(url:='https://abcd.supabase.co/functions/v1/auto-checkout-scan', body:='{}'::jsonb)` | sim | sim | sim |
| N02 | cabeçalho Content-Type | `jsonb_build_object('Content-Type', 'application/json')` | INALTERADO | INALTERADO | `jsonb_build_object('Content-Type', 'application/json')` | sim | sim | sim |
| N03 | return_message comum | `1 row` | INALTERADO | INALTERADO | `1 row` | sim | sim | sim |
| N04 | erro sem segredo | `ERROR: function net.http_post(url => text) does not exist` | INALTERADO | INALTERADO | `ERROR: function net.http_post(url => text) does not exist` | sim | sim | sim |
| N05 | UUID com hífens | `property 6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b ok` | INALTERADO | INALTERADO | `property 6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b ok` | sim | sim | sim |
| N06 | SQL simples e agenda | `select public.run_auto_checkout_scan(); -- */5 * * * *` | INALTERADO | INALTERADO | `select public.run_auto_checkout_scan(); -- */5 * * * *` | sim | sim | sim |
| N07 | URL com parâmetros inofensivos | `https://api.example.com/v1/x?lang=pt&page=2` | INALTERADO | INALTERADO | `https://api.example.com/v1/x?lang=pt&page=2` | sim | sim | sim |
| N08 | corpo JSON inofensivo | `body:='{"kind":"checkout","range":"today"}'::jsonb` | INALTERADO | INALTERADO | `body:='{"kind":"checkout","range":"today"}'::jsonb` | sim | sim | sim |
| N09 | leitura do Vault pelo nome | `(select decrypted_secret from vault.decrypted_secrets where name = 'cron_url')` | INALTERADO | INALTERADO | `(select decrypted_secret from vault.decrypted_secrets where name = 'cron_url')` | sim | sim | sim |
| N10 | timeout e Content-Type | `timeout_milliseconds := 5000, headers := jsonb_build_object('Content-Type', 'application/json')` | INALTERADO | INALTERADO | `timeout_milliseconds := 5000, headers := jsonb_build_object('Content-Type', 'application/json')` | sim | sim | sim |

## Combinações e múltiplos segredos no mesmo texto

| ID | Condição testada | Entrada fictícia | Esperado | Obtido | Valor obtido | Segredo ausente | Estrutura preservada | Aprovado |
|---|---|---|---|---|---|---|---|---|
| C01 | combinação: URL com senha + token na query + Bearer concatenado + apikey sb_secret no mesmo comando | `select net.http_post(url:='https://u:FAKEc1pw@x.example.com/f?token=FAKEc1tok', headers:=jsonb_build_object('Authorization','Bearer '\|\|'FAKEc1bear', 'apikey','sb_secret_FAKEc1sb000000'))` | MASCARADO | MASCARADO | `select net.http_post(url:='https://[omitido]@x.example.com/f?token=[omitido]', headers:=jsonb_build_object('Authorization', '[omitido]', 'apikey', '[omitido]'))` | sim | sim | sim |
| C02 | dois JWTs diferentes no mesmo texto | `old=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM new=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlMiJ9.RkFLRXNpZ25hdHVyZTJGQUtF` | MASCARADO | MASCARADO | `old=[omitido:jwt] new=[omitido:jwt]` | sim | sim | sim |
| C03 | return_message com Bearer e apikey | `{"error":"forbidden","sent":{"Authorization":"Bearer FAKEc3bear","apikey":"FAKEc3key"}}` | MASCARADO | MASCARADO | `{"error":"forbidden","sent":{"Authorization":[omitido],"apikey":[omitido]}}` | sim | sim | sim |
| C04 | mesmo segredo repetido três vezes | `apikey=FAKEc4rep; retry apikey=FAKEc4rep; final apikey=FAKEc4rep` | MASCARADO | MASCARADO | `apikey=[omitido]; retry apikey=[omitido]; final apikey=[omitido]` | sim | sim | sim |
| C05 | URL com senha, token na query e fragmento | `https://svc:FAKEc5pw@h.example.com/p?a=1&access_token=FAKEc5tok#frag` | MASCARADO | MASCARADO | `https://[omitido]@h.example.com/p?a=1&access_token=[omitido]` | sim | sim | sim |
| C06 | JWT + Stripe + AWS na mesma linha de erro | `ERROR jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlMiJ9.RkFLRXNpZ25hdHVyZTJGQUtF stripe=sk_test_FAKEc6abcdefghijkl aws=AKIAFAKEC6FAKEC61234` | MASCARADO | MASCARADO | `ERROR jwt=[omitido:jwt] stripe=[omitido:chave] aws=[omitido:chave]` | sim | sim | sim |

## Variações de maiúsculas e minúsculas

| ID | Condição testada | Entrada fictícia | Esperado | Obtido | Valor obtido | Segredo ausente | Estrutura preservada | Aprovado |
|---|---|---|---|---|---|---|---|---|
| V01 | AUTHORIZATION: BEARER em maiúsculas | `AUTHORIZATION: BEARER FAKEv1up` | MASCARADO | MASCARADO | `AUTHORIZATION: [omitido] [omitido]` | sim | sim | sim |
| V02 | ApiKey= com maiúsculas mistas | `ApiKey=FAKEv2mix` | MASCARADO | MASCARADO | `ApiKey=[omitido]` | sim | sim | sim |
| V03 | Password: com inicial maiúscula | `Password: FAKEv3pw` | MASCARADO | MASCARADO | `Password: [omitido]` | sim | sim | sim |
| V04 | SB_SECRET_ em maiúsculas (prefixo fora do padrão) | `SB_SECRET_FAKEv4uppercase` | OMITIDO | OMITIDO | `[omitido: possível segredo não mascarado com segurança]` | sim | sim | sim |
| V05 | bearer em minúsculas | `bearer fakev5lower` | MASCARADO | MASCARADO | `bearer [omitido]` | sim | sim | sim |
| V06 | APIKEY em JSON maiúsculo | `{"APIKEY":"FAKEv6"}` | MASCARADO | MASCARADO | `{"APIKEY":[omitido]}` | sim | sim | sim |
| V07 | Sk_Live_ com maiúsculas mistas | `Sk_Live_FAKEv7mixedcase` | OMITIDO | OMITIDO | `[omitido: possível segredo não mascarado com segurança]` | sim | sim | sim |
| V08 | x-API-Key: com maiúsculas mistas | `x-API-Key: FAKEv8hdr` | MASCARADO | MASCARADO | `x-API-Key: [omitido]` | sim | sim | sim |

## URLs codificadas

| ID | Condição testada | Entrada fictícia | Esperado | Obtido | Valor obtido | Segredo ausente | Estrutura preservada | Aprovado |
|---|---|---|---|---|---|---|---|---|
| U01 | token dentro de URL codificada (%3F, %3D, %26) | `https://h.example.com/cb?next=%2Fpay%3Ftoken%3DFAKEu1tok%26x%3D1` | MASCARADO | MASCARADO | `https://h.example.com/cb?next=%2Fpay%3Ftoken%3D[omitido]` | sim | sim | sim |
| U02 | usuário e senha em URL codificada (%3A%2F%2F ... %40) | `https://h.example.com/r?redirect=https%3A%2F%2Fadmin%3AFAKEu2pw%40h2.example.com%2Fx` | MASCARADO | MASCARADO | `https://h.example.com/r?redirect=https%3A%2F%2F[omitido]%40h2.example.com%2Fx` | sim | sim | sim |
| U03 | Authorization%3A%20Bearer%20 codificado | `headers=Authorization%3A%20Bearer%20FAKEu3tok` | MASCARADO | MASCARADO | `headers=Authorization%3A%20[omitido] [omitido]` | sim | sim | sim |
| U04 | nome do parâmetro codificado (api%5Fkey) | `https://h.example.com/x?api%5Fkey=FAKEu4` | MASCARADO | MASCARADO | `https://h.example.com/x?api%5Fkey=[omitido]` | sim | sim | sim |
| U05 | JSON codificado (%22apikey%22%3A%22...%22) | `q=%7B%22apikey%22%3A%22FAKEu5%22%7D` | MASCARADO | MASCARADO | `q=%7B%22apikey%22%3A[omitido]` | sim | sim | sim |
| U06 | separador codificado em minúsculas (%3d) | `https://h.example.com/x?state=1&token%3dFAKEu6lower` | MASCARADO | MASCARADO | `https://h.example.com/x?state=1&token%3d[omitido]` | sim | sim | sim |
| U07 | Bearer com + (formulário codificado) | `Authorization=Bearer+FAKEu7plus` | MASCARADO | MASCARADO | `Authorization=[omitido] [omitido]` | sim | sim | sim |

## Webhooks e prefixos adicionais

| ID | Condição testada | Entrada fictícia | Esperado | Obtido | Valor obtido | Segredo ausente | Estrutura preservada | Aprovado |
|---|---|---|---|---|---|---|---|---|
| W01 | Slack webhook (segredo no caminho) | `https://hooks.slack.com/services/T0FAKE/B0FAKE/FAKEslackPathSecret` | MASCARADO | MASCARADO | `https://hooks.slack.com/services/[omitido]` | sim | sim | sim |
| W02 | Discord webhook (segredo no caminho) | `https://discord.com/api/webhooks/123456/FAKEdiscordTok` | MASCARADO | MASCARADO | `https://discord.com/api/webhooks/[omitido]` | sim | sim | sim |
| W03 | Telegram bot (token no caminho) | `https://api.telegram.org/bot123456:FAKEtgTok/sendMessage` | MASCARADO | MASCARADO | `https://api.telegram.org/bot[omitido]` | sim | sim | sim |
| W04 | OpenAI sk-proj- | `key sk-proj-FAKEFAKEFAKEFAKEFAKE1234` | MASCARADO | MASCARADO | `key [omitido:chave]` | sim | sim | sim |
| W05 | Anthropic sk-ant- | `sk-ant-api03-FAKEFAKEFAKEFAKEFAKE` | MASCARADO | MASCARADO | `[omitido:chave]` | sim | sim | sim |
| W06 | Resend re_ | `send re_FAKE1234567890abcdef ok` | MASCARADO | MASCARADO | `send [omitido:chave] ok` | sim | sim | sim |

## Padrões próximos que não devem ser mascarados

| ID | Condição testada | Entrada fictícia | Esperado | Obtido | Valor obtido | Segredo ausente | Estrutura preservada | Aprovado |
|---|---|---|---|---|---|---|---|---|
| Q01 | palavra com 'key' sem separador | `keyboard layout updated` | INALTERADO | INALTERADO | `keyboard layout updated` | sim | sim | sim |
| Q02 | palavra 'tokens' em texto | `tokens processados 12` | INALTERADO | INALTERADO | `tokens processados 12` | sim | sim | sim |
| Q03 | 'password' em frase | `password reset email sent to guest` | INALTERADO | INALTERADO | `password reset email sent to guest` | sim | sim | sim |
| Q04 | caminho com 'keys' | `/rest/v1/rpc/get_api_keys_count` | INALTERADO | INALTERADO | `/rest/v1/rpc/get_api_keys_count` | sim | sim | sim |
| Q05 | nome longo de função sem dígito (>40 caracteres) | `select public.reconcile_superseded_stays_and_postponed_checkouts_for_all()` | INALTERADO | INALTERADO | `select public.reconcile_superseded_stays_and_postponed_checkouts_for_all()` | sim | sim | sim |
| Q06 | 'sk-' no meio de palavra | `risk-assessment-report` | INALTERADO | INALTERADO | `risk-assessment-report` | sim | sim | sim |
| Q07 | 're_' no meio de identificador | `ignore_conflicts_on_insert_or_update` | INALTERADO | INALTERADO | `ignore_conflicts_on_insert_or_update` | sim | sim | sim |
| Q08 | 'eyJ' curto em prosa | `prefixo eyJ indica JSON` | INALTERADO | INALTERADO | `prefixo eyJ indica JSON` | sim | sim | sim |
| Q09 | prefixo parecido com sb_ | `sb_temp_table` | INALTERADO | INALTERADO | `sb_temp_table` | sim | sim | sim |
| Q10 | pk_ que não é chave Stripe | `pk_id = 42` | INALTERADO | INALTERADO | `pk_id = 42` | sim | sim | sim |
| Q11 | AKIA em minúsculas (não é chave AWS) | `akiafakefakefake1234` | INALTERADO | INALTERADO | `akiafakefakefake1234` | sim | sim | sim |
| Q12 | sk- curto | `sk-short` | INALTERADO | INALTERADO | `sk-short` | sim | sim | sim |
| Q13 | métrica com sinal de igual | `status=succeeded duration=1532ms` | INALTERADO | INALTERADO | `status=succeeded duration=1532ms` | sim | sim | sim |
| Q14 | URL de função Supabase sem segredo | `https://abcd.supabase.co/functions/v1/auto-checkout-scan` | INALTERADO | INALTERADO | `https://abcd.supabase.co/functions/v1/auto-checkout-scan` | sim | sim | sim |
| Q15 | data e hora ISO | `timestamp 2026-12-07T20:25:38Z` | INALTERADO | INALTERADO | `timestamp 2026-12-07T20:25:38Z` | sim | sim | sim |
| Q16 | concatenação de objetos JSON inofensivos | `jsonb_build_object('Content-Type','application/json') \|\| jsonb_build_object('x-run','1')` | INALTERADO | INALTERADO | `jsonb_build_object('Content-Type','application/json') \|\| jsonb_build_object('x-run','1')` | sim | sim | sim |

## Falsos positivos conhecidos e aceitos (mascara a mais, sem perder segurança)

| ID | Condição testada | Entrada fictícia | Esperado | Obtido | Valor obtido | Segredo ausente | Estrutura preservada | Aprovado |
|---|---|---|---|---|---|---|---|---|
| F01 | falso positivo aceito: 'basic' em prosa | `basic plan activated` | MASCARADO | MASCARADO | `basic [omitido] activated` | sim | sim | sim |
| F02 | falso positivo aceito: nome com 'key' e separador | `monkey=banana` | MASCARADO | MASCARADO | `monkey=[omitido]` | sim | sim | sim |
| F03 | falso positivo aceito: 'author' contém 'auth' | `author_id=42` | MASCARADO | MASCARADO | `author_id=[omitido]` | sim | sim | sim |
| F04 | falso positivo aceito: UUID sem hífens (32 hex) | `id a1b2c3d4e5f60718293a4b5c6d7e8f90` | MASCARADO | MASCARADO | `id [omitido:hex]` | sim | sim | sim |
| F05 | falso positivo aceito: Bearer concatenado com Vault perde só o literal 'Bearer ' | `jsonb_build_object('Authorization', 'Bearer ' \|\| (select decrypted_secret from vault.decrypted_secrets where name = 'service_key'))` | MASCARADO | MASCARADO | `jsonb_build_object('Authorization', '[omitido]' \|\| (select decrypted_secret from vault.decrypted_secrets where name = 'service_key'))` | sim | sim | sim |
| F06 | falso positivo aceito: identificador longo com dígito | `public.reconcile_superseded_stays_v2_and_postponed_checkouts` | MASCARADO | MASCARADO | `public.[omitido:longo]` | sim | sim | sim |

## Limitações conhecidas (segredo que não é reconhecível)

| ID | Condição testada | Entrada fictícia | Esperado | Obtido | Valor obtido | Segredo ausente | Estrutura preservada | Aprovado |
|---|---|---|---|---|---|---|---|---|
| E01 | limitação: segredo curto sem nome nem prefixo | `valor X9fAkE7q` | INALTERADO | INALTERADO | `valor X9fAkE7q` | sim | sim | sim |
| E02 | limitação: sequência longa sem dígito (40+) | `QUJDREVGRhSktMTUPUFFSURVVldYWVphYmNkZWZnaGlqaxtABCDEFGHIJ` | INALTERADO | INALTERADO | `QUJDREVGRhSktMTUPUFFSURVVldYWVphYmNkZWZnaGlqaxtABCDEFGHIJ` | sim | sim | sim |

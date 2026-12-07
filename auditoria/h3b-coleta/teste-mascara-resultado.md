# Matriz dos testes da máscara do bloco 4 (revisão 6) — gerada da execução real

Este arquivo foi gerado por `mkmatriz.py` diretamente da saída CSV do PostgreSQL 16.15 (`psql --csv`), sem edição manual. As entradas e os resultados esperados vêm de `casos-teste.tsv`, publicado antes da execução: os 122 primeiros casos no commit `3c52b52` e os 35 novos (R, D, E03, E04) no commit `20f12b9`.

Ambiente: PostgreSQL 16.15 local e descartável, banco UTF-8, sessão com `default_transaction_read_only = on`.

- `standard_conforming_strings = on`: **157 de 157** casos com classe esperada, segredo ausente e estrutura preservada.
- `standard_conforming_strings = off`: 157 de 157 com segredo ausente, 157 de 157 com a classe esperada, 157 de 157 com a estrutura preservada.

Colunas: **Esperado** e **Obtido** são as classes (MASCARADO, OMITIDO, INALTERADO). **Saída da máscara** é o texto antes do detector residual; **Residual** diz se o detector residual foi acionado (e então o campo inteiro sai omitido). **Off** resume o caso com `standard_conforming_strings = off` (S = segredo ausente, C = classe esperada, E = estrutura preservada).

## Segredos por padrão (P01–P36)

| ID | Condição | Entrada fictícia | Esperado | Obtido | Valor obtido | Saída da máscara | Residual | Segredo ausente | Estrutura preservada | Aprovado | Off |
|---|---|---|---|---|---|---|---|---|---|---|---|
| P01 | JWT completo solto | `token antigo eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM fim` | MASCARADO | MASCARADO | `token antigo [omitido:jwt] fim` | `token antigo [omitido:jwt] fim` | NÃO | sim | sim | sim | SCE |
| P02 | Authorization: Bearer em JSON | `{"Authorization":"Bearer FAKEtoken123abcDEF456"}` | MASCARADO | MASCARADO | `{"Authorization":[omitido]}` | `{"Authorization":[omitido]}` | NÃO | sim | sim | sim | SCE |
| P03 | Authorization: Bearer com JWT em headers:= | `headers:='{"Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM"}'::jsonb` | MASCARADO | MASCARADO | `headers:='{"Authorization": [omitido]}'::jsonb` | `headers:='{"Authorization": [omitido]}'::jsonb` | NÃO | sim | sim | sim | SCE |
| P04 | cabeçalho apikey em JSON | `{"apikey":"fakeShortKey99"}` | MASCARADO | MASCARADO | `{"apikey":[omitido]}` | `{"apikey":[omitido]}` | NÃO | sim | sim | sim | SCE |
| P05 | apikey em jsonb_build_object | `jsonb_build_object('apikey', 'fakeShortKey77', 'Content-Type', 'application/json')` | MASCARADO | MASCARADO | `jsonb_build_object('apikey', '[omitido]', 'Content-Type', 'application/json')` | `jsonb_build_object('apikey', '[omitido]', 'Content-Type', 'application/json')` | NÃO | sim | sim | sim | SCE |
| P06 | Authorization em jsonb_build_object | `jsonb_build_object('Authorization', 'Bearer fakeTok55', 'x', 1)` | MASCARADO | MASCARADO | `jsonb_build_object('Authorization', '[omitido]', 'x', 1)` | `jsonb_build_object('Authorization', '[omitido]', 'x', 1)` | NÃO | sim | sim | sim | SCE |
| P07 | cabeçalho x-api-key | `{"x-api-key": "FAKEXAPIKEY0001"}` | MASCARADO | MASCARADO | `{"x-api-key": [omitido]}` | `{"x-api-key": [omitido]}` | NÃO | sim | sim | sim | SCE |
| P08 | prefixo sb_secret_ | `key sb_secret_FAKEfakeFAKE1234567890abc` | MASCARADO | MASCARADO | `key [omitido:chave]` | `key [omitido:chave]` | NÃO | sim | sim | sim | SCE |
| P09 | prefixo sb_publishable_ | `sb_publishable_FAKEpub0987654321zzz` | MASCARADO | MASCARADO | `[omitido:chave]` | `[omitido:chave]` | NÃO | sim | sim | sim | SCE |
| P10 | Stripe sk_live_ | `sk_live_FAKE51Habcdefghijklmnop` | MASCARADO | MASCARADO | `[omitido:chave]` | `[omitido:chave]` | NÃO | sim | sim | sim | SCE |
| P11 | GitHub ghp_ | `ghp_FAKEaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa` | MASCARADO | MASCARADO | `[omitido:chave]` | `[omitido:chave]` | NÃO | sim | sim | sim | SCE |
| P12 | AWS AKIA | `aws AKIAFAKEFAKEFAKE1234 ok` | MASCARADO | MASCARADO | `aws [omitido:chave] ok` | `aws [omitido:chave] ok` | NÃO | sim | sim | sim | SCE |
| P13 | Google AIza | `AIzaFAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE123` | MASCARADO | MASCARADO | `[omitido:chave]` | `[omitido:chave]` | NÃO | sim | sim | sim | SCE |
| P14 | parâmetro de URL api_key | `https://api.example.com/v1/x?api_key=FAKEQ1234&lang=pt` | MASCARADO | MASCARADO | `https://api.example.com/v1/x?api_key=[omitido]&lang=pt` | `https://api.example.com/v1/x?api_key=[omitido]&lang=pt` | NÃO | sim | sim | sim | SCE |
| P15 | parâmetro de URL apikey | `https://api.example.com/v1/x?apikey=FAKEQ5678` | MASCARADO | MASCARADO | `https://api.example.com/v1/x?apikey=[omitido]` | `https://api.example.com/v1/x?apikey=[omitido]` | NÃO | sim | sim | sim | SCE |
| P16 | parâmetro de URL token | `https://h.example.com/cb?id=7&token=FAKETOK9` | MASCARADO | MASCARADO | `https://h.example.com/cb?id=7&token=[omitido]` | `https://h.example.com/cb?id=7&token=[omitido]` | NÃO | sim | sim | sim | SCE |
| P17 | parâmetro de URL key | `https://maps.example.com/api?key=FAKEKEYZ&q=a` | MASCARADO | MASCARADO | `https://maps.example.com/api?key=[omitido]&q=a` | `https://maps.example.com/api?key=[omitido]&q=a` | NÃO | sim | sim | sim | SCE |
| P18 | parâmetro de URL password | `https://h.example.com/login?user=a&password=FAKEPASS1` | MASCARADO | MASCARADO | `https://h.example.com/login?user=a&password=[omitido]` | `https://h.example.com/login?user=a&password=[omitido]` | NÃO | sim | sim | sim | SCE |
| P19 | URL de conexão postgres com senha | `postgresql://app_user:FAKEdbPass!@db.example.com:5432/postgres` | MASCARADO | MASCARADO | `postgresql://[omitido]@db.example.com:5432/postgres` | `postgresql://[omitido]@db.example.com:5432/postgres` | NÃO | sim | sim | sim | SCE |
| P20 | URL https com usuário e senha | `https://admin:FAKEhttpPw@hooks.example.com/x` | MASCARADO | MASCARADO | `https://[omitido]@hooks.example.com/x` | `https://[omitido]@hooks.example.com/x` | NÃO | sim | sim | sim | SCE |
| P21 | conninfo password= | `host=db.example.com user=app password=FAKEconnPw dbname=postgres` | MASCARADO | MASCARADO | `host=db.example.com user=app password=[omitido] dbname=postgres` | `host=db.example.com user=app password=[omitido] dbname=postgres` | NÃO | sim | sim | sim | SCE |
| P22 | return_message com JWT após Bearer | `ERROR: 401 invalid token "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM"` | MASCARADO | MASCARADO | `ERROR: 401 invalid token "Bearer [omitido]"` | `ERROR: 401 invalid token "Bearer [omitido]"` | NÃO | sim | sim | sim | SCE |
| P23 | return_message com apikey em JSON | `response: {"message":"bad","apikey":"FAKERET111"}` | MASCARADO | MASCARADO | `response: {"message":"bad","apikey":[omitido]}` | `response: {"message":"bad","apikey":[omitido]}` | NÃO | sim | sim | sim | SCE |
| P24 | segredo opaco longo (base64) | `secretvalue FAKEbase64QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo0123456789` | MASCARADO | MASCARADO | `secretvalue [omitido:longo]` | `secretvalue [omitido:longo]` | NÃO | sim | sim | sim | SCE |
| P25 | hexadecimal longo | `sig 0123456789abcdef0123456789abcdef0123` | MASCARADO | MASCARADO | `sig [omitido:hex]` | `sig [omitido:hex]` | NÃO | sim | sim | sim | SCE |
| P26 | Authorization: Basic | `Authorization: Basic RkFLRTpGQUtFcGFzcw==` | MASCARADO | MASCARADO | `Authorization: Basic [omitido]` | `Authorization: Basic [omitido]` | NÃO | sim | sim | sim | SCE |
| P27 | client_secret em formulário | `grant_type=client_credentials&client_secret=FAKECS42` | MASCARADO | MASCARADO | `grant_type=client_credentials&client_secret=[omitido]` | `grant_type=client_credentials&client_secret=[omitido]` | NÃO | sim | sim | sim | SCE |
| P28 | cabeçalho em texto (apikey: valor) | `apikey: FAKEhdr31` | MASCARADO | MASCARADO | `apikey: [omitido]` | `apikey: [omitido]` | NÃO | sim | sim | sim | SCE |
| P29 | service_role_key em JSON | `{"service_role_key": "FAKEsrk77"}` | MASCARADO | MASCARADO | `{"service_role_key": [omitido]}` | `{"service_role_key": [omitido]}` | NÃO | sim | sim | sim | SCE |
| P30 | atribuição plpgsql := | `v_secret := 'FAKEplsql1';` | MASCARADO | MASCARADO | `v_secret := [omitido];` | `v_secret := [omitido];` | NÃO | sim | sim | sim | SCE |
| P31 | argumento nomeado => | `fn(api_key => 'FAKEnamed2')` | MASCARADO | MASCARADO | `fn(api_key => [omitido])` | `fn(api_key => [omitido])` | NÃO | sim | sim | sim | SCE |
| P32 | cabeçalho customizado X-Custom-Auth | `{"X-Custom-Auth": "FAKEcust3"}` | MASCARADO | MASCARADO | `{"X-Custom-Auth": [omitido]}` | `{"X-Custom-Auth": [omitido]}` | NÃO | sim | sim | sim | SCE |
| P33 | cookie de sessão | `Cookie: session=FAKEsess4` | MASCARADO | MASCARADO | `Cookie: [omitido]` | `Cookie: [omitido]` | NÃO | sim | sim | sim | SCE |
| P34 | return_message com senha em conninfo | `could not connect: password=FAKEret5 host=x` | MASCARADO | MASCARADO | `could not connect: password=[omitido] host=x` | `could not connect: password=[omitido] host=x` | NÃO | sim | sim | sim | SCE |
| P35 | JWT truncado em 2 partes (rede de segurança) | `falha: token eyJhbGciOiJIUzI1NiJ9.eyJmYWtlIjp0cnVlfQ no cabeçalho` | OMITIDO | OMITIDO | `[omitido: possível segredo não mascarado com segurança]` | `falha: token eyJhbGciOiJIUzI1NiJ9.eyJmYWtlIjp0cnVlfQ no cabeçalho` | sim | sim | sim | sim | SCE |
| P36 | sb_secret_ partido por quebra de linha (rede de segurança) | `x sb_secret_⏎FAKEbroken6` | OMITIDO | OMITIDO | `[omitido: possível segredo não mascarado com segurança]` | `x sb_secret_⏎FAKEbroken6` | sim | sim | sim | sim | SCE |

## Textos legítimos (N01–N10)

| ID | Condição | Entrada fictícia | Esperado | Obtido | Valor obtido | Saída da máscara | Residual | Segredo ausente | Estrutura preservada | Aprovado | Off |
|---|---|---|---|---|---|---|---|---|---|---|---|
| N01 | comando sem segredo (http_post só com URL) | `select net.http_post(url:='https://abcd.supabase.co/functions/v1/auto-checkout-scan', body:='{}'::jsonb)` | INALTERADO | INALTERADO | `select net.http_post(url:='https://abcd.supabase.co/functions/v1/auto-checkout-scan', body:='{}'::jsonb)` | `select net.http_post(url:='https://abcd.supabase.co/functions/v1/auto-checkout-scan', body:='{}'::jsonb)` | NÃO | sim | sim | sim | SCE |
| N02 | cabeçalho Content-Type | `jsonb_build_object('Content-Type', 'application/json')` | INALTERADO | INALTERADO | `jsonb_build_object('Content-Type', 'application/json')` | `jsonb_build_object('Content-Type', 'application/json')` | NÃO | sim | sim | sim | SCE |
| N03 | return_message comum | `1 row` | INALTERADO | INALTERADO | `1 row` | `1 row` | NÃO | sim | sim | sim | SCE |
| N04 | erro sem segredo | `ERROR: function net.http_post(url => text) does not exist` | INALTERADO | INALTERADO | `ERROR: function net.http_post(url => text) does not exist` | `ERROR: function net.http_post(url => text) does not exist` | NÃO | sim | sim | sim | SCE |
| N05 | UUID com hífens | `property 6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b ok` | INALTERADO | INALTERADO | `property 6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b ok` | `property 6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b ok` | NÃO | sim | sim | sim | SCE |
| N06 | SQL simples e agenda | `select public.run_auto_checkout_scan(); -- */5 * * * *` | INALTERADO | INALTERADO | `select public.run_auto_checkout_scan(); -- */5 * * * *` | `select public.run_auto_checkout_scan(); -- */5 * * * *` | NÃO | sim | sim | sim | SCE |
| N07 | URL com parâmetros inofensivos | `https://api.example.com/v1/x?lang=pt&page=2` | INALTERADO | INALTERADO | `https://api.example.com/v1/x?lang=pt&page=2` | `https://api.example.com/v1/x?lang=pt&page=2` | NÃO | sim | sim | sim | SCE |
| N08 | corpo JSON inofensivo | `body:='{"kind":"checkout","range":"today"}'::jsonb` | INALTERADO | INALTERADO | `body:='{"kind":"checkout","range":"today"}'::jsonb` | `body:='{"kind":"checkout","range":"today"}'::jsonb` | NÃO | sim | sim | sim | SCE |
| N09 | leitura do Vault pelo nome | `(select decrypted_secret from vault.decrypted_secrets where name = 'cron_url')` | INALTERADO | INALTERADO | `(select decrypted_secret from vault.decrypted_secrets where name = 'cron_url')` | `(select decrypted_secret from vault.decrypted_secrets where name = 'cron_url')` | NÃO | sim | sim | sim | SCE |
| N10 | timeout e Content-Type | `timeout_milliseconds := 5000, headers := jsonb_build_object('Content-Type', 'application/json')` | INALTERADO | INALTERADO | `timeout_milliseconds := 5000, headers := jsonb_build_object('Content-Type', 'application/json')` | `timeout_milliseconds := 5000, headers := jsonb_build_object('Content-Type', 'application/json')` | NÃO | sim | sim | sim | SCE |

## Combinações e múltiplos segredos

| ID | Condição | Entrada fictícia | Esperado | Obtido | Valor obtido | Saída da máscara | Residual | Segredo ausente | Estrutura preservada | Aprovado | Off |
|---|---|---|---|---|---|---|---|---|---|---|---|
| C01 | combinação: URL com senha + token na query + Bearer concatenado + apikey sb_secret no mesmo comando | `select net.http_post(url:='https://u:FAKEc1pw@x.example.com/f?token=FAKEc1tok', headers:=jsonb_build_object('Authorization','Bearer '\|\|'FAKEc1bear', 'apikey','sb_secret_FAKEc1sb000000'))` | MASCARADO | MASCARADO | `select net.http_post(url:='https://[omitido]@x.example.com/f?token=[omitido]', headers:=jsonb_build_object('Authorization', '[omitido]', 'apikey', '[omitido]'))` | `select net.http_post(url:='https://[omitido]@x.example.com/f?token=[omitido]', headers:=jsonb_build_object('Authorization', '[omitido]', 'apikey', '[omitido]'))` | NÃO | sim | sim | sim | SCE |
| C02 | dois JWTs diferentes no mesmo texto | `old=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM new=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlMiJ9.RkFLRXNpZ25hdHVyZTJGQUtF` | MASCARADO | MASCARADO | `old=[omitido:jwt] new=[omitido:jwt]` | `old=[omitido:jwt] new=[omitido:jwt]` | NÃO | sim | sim | sim | SCE |
| C03 | return_message com Bearer e apikey | `{"error":"forbidden","sent":{"Authorization":"Bearer FAKEc3bear","apikey":"FAKEc3key"}}` | MASCARADO | MASCARADO | `{"error":"forbidden","sent":{"Authorization":[omitido],"apikey":[omitido]}}` | `{"error":"forbidden","sent":{"Authorization":[omitido],"apikey":[omitido]}}` | NÃO | sim | sim | sim | SCE |
| C04 | mesmo segredo repetido três vezes | `apikey=FAKEc4rep; retry apikey=FAKEc4rep; final apikey=FAKEc4rep` | MASCARADO | MASCARADO | `apikey=[omitido]; retry apikey=[omitido]; final apikey=[omitido]` | `apikey=[omitido]; retry apikey=[omitido]; final apikey=[omitido]` | NÃO | sim | sim | sim | SCE |
| C05 | URL com senha, token na query e fragmento | `https://svc:FAKEc5pw@h.example.com/p?a=1&access_token=FAKEc5tok#frag` | MASCARADO | MASCARADO | `https://[omitido]@h.example.com/p?a=1&access_token=[omitido]` | `https://[omitido]@h.example.com/p?a=1&access_token=[omitido]` | NÃO | sim | sim | sim | SCE |
| C06 | JWT + Stripe + AWS na mesma linha de erro | `ERROR jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlMiJ9.RkFLRXNpZ25hdHVyZTJGQUtF stripe=sk_test_FAKEc6abcdefghijkl aws=AKIAFAKEC6FAKEC61234` | MASCARADO | MASCARADO | `ERROR jwt=[omitido:jwt] stripe=[omitido:chave] aws=[omitido:chave]` | `ERROR jwt=[omitido:jwt] stripe=[omitido:chave] aws=[omitido:chave]` | NÃO | sim | sim | sim | SCE |

## Maiúsculas e minúsculas

| ID | Condição | Entrada fictícia | Esperado | Obtido | Valor obtido | Saída da máscara | Residual | Segredo ausente | Estrutura preservada | Aprovado | Off |
|---|---|---|---|---|---|---|---|---|---|---|---|
| V01 | AUTHORIZATION: BEARER em maiúsculas | `AUTHORIZATION: BEARER FAKEv1up` | MASCARADO | MASCARADO | `AUTHORIZATION: BEARER [omitido]` | `AUTHORIZATION: BEARER [omitido]` | NÃO | sim | sim | sim | SCE |
| V02 | ApiKey= com maiúsculas mistas | `ApiKey=FAKEv2mix` | MASCARADO | MASCARADO | `ApiKey=[omitido]` | `ApiKey=[omitido]` | NÃO | sim | sim | sim | SCE |
| V03 | Password: com inicial maiúscula | `Password: FAKEv3pw` | MASCARADO | MASCARADO | `Password: [omitido]` | `Password: [omitido]` | NÃO | sim | sim | sim | SCE |
| V04 | SB_SECRET_ em maiúsculas (prefixo fora do padrão) | `SB_SECRET_FAKEv4uppercase` | OMITIDO | OMITIDO | `[omitido: possível segredo não mascarado com segurança]` | `SB_SECRET_FAKEv4uppercase` | sim | sim | sim | sim | SCE |
| V05 | bearer em minúsculas | `bearer fakev5lower` | MASCARADO | MASCARADO | `bearer [omitido]` | `bearer [omitido]` | NÃO | sim | sim | sim | SCE |
| V06 | APIKEY em JSON maiúsculo | `{"APIKEY":"FAKEv6"}` | MASCARADO | MASCARADO | `{"APIKEY":[omitido]}` | `{"APIKEY":[omitido]}` | NÃO | sim | sim | sim | SCE |
| V07 | Sk_Live_ com maiúsculas mistas | `Sk_Live_FAKEv7mixedcase` | OMITIDO | OMITIDO | `[omitido: possível segredo não mascarado com segurança]` | `Sk_Live_FAKEv7mixedcase` | sim | sim | sim | sim | SCE |
| V08 | x-API-Key: com maiúsculas mistas | `x-API-Key: FAKEv8hdr` | MASCARADO | MASCARADO | `x-API-Key: [omitido]` | `x-API-Key: [omitido]` | NÃO | sim | sim | sim | SCE |

## URLs codificadas (U01–U07, incluindo U04 e U05)

| ID | Condição | Entrada fictícia | Esperado | Obtido | Valor obtido | Saída da máscara | Residual | Segredo ausente | Estrutura preservada | Aprovado | Off |
|---|---|---|---|---|---|---|---|---|---|---|---|
| U01 | token dentro de URL codificada (%3F, %3D, %26) | `https://h.example.com/cb?next=%2Fpay%3Ftoken%3DFAKEu1tok%26x%3D1` | MASCARADO | MASCARADO | `https://h.example.com/cb?next=%2Fpay%3Ftoken%3D[omitido]%26x%3D1` | `https://h.example.com/cb?next=%2Fpay%3Ftoken%3D[omitido]%26x%3D1` | NÃO | sim | sim | sim | SCE |
| U02 | usuário e senha em URL codificada (%3A%2F%2F ... %40) | `https://h.example.com/r?redirect=https%3A%2F%2Fadmin%3AFAKEu2pw%40h2.example.com%2Fx` | MASCARADO | MASCARADO | `https://h.example.com/r?redirect=https%3A%2F%2F[omitido]%40h2.example.com%2Fx` | `https://h.example.com/r?redirect=https%3A%2F%2F[omitido]%40h2.example.com%2Fx` | NÃO | sim | sim | sim | SCE |
| U03 | Authorization%3A%20Bearer%20 codificado | `headers=Authorization%3A%20Bearer%20FAKEu3tok` | MASCARADO | MASCARADO | `headers=Authorization%3A%20Bearer [omitido]` | `headers=Authorization%3A%20Bearer [omitido]` | NÃO | sim | sim | sim | SCE |
| U04 | nome do parâmetro codificado (api%5Fkey) | `https://h.example.com/x?api%5Fkey=FAKEu4` | MASCARADO | MASCARADO | `https://h.example.com/x?api%5Fkey=[omitido]` | `https://h.example.com/x?api%5Fkey=[omitido]` | NÃO | sim | sim | sim | SCE |
| U05 | JSON codificado (%22apikey%22%3A%22...%22) | `q=%7B%22apikey%22%3A%22FAKEu5%22%7D` | MASCARADO | MASCARADO | `q=%7B%22apikey%22%3A[omitido]%7D` | `q=%7B%22apikey%22%3A[omitido]%7D` | NÃO | sim | sim | sim | SCE |
| U06 | separador codificado em minúsculas (%3d) | `https://h.example.com/x?state=1&token%3dFAKEu6lower` | MASCARADO | MASCARADO | `https://h.example.com/x?state=1&token%3d[omitido]` | `https://h.example.com/x?state=1&token%3d[omitido]` | NÃO | sim | sim | sim | SCE |
| U07 | Bearer com + (formulário codificado) | `Authorization=Bearer+FAKEu7plus` | MASCARADO | MASCARADO | `Authorization=Bearer [omitido]` | `Authorization=Bearer [omitido]` | NÃO | sim | sim | sim | SCE |

## Codificação: casos novos desta rodada (K01–K25)

| ID | Condição | Entrada fictícia | Esperado | Obtido | Valor obtido | Saída da máscara | Residual | Segredo ausente | Estrutura preservada | Aprovado | Off |
|---|---|---|---|---|---|---|---|---|---|---|---|
| K01 | nome com _ codificado (%5F) e parâmetro seguinte | `https://h.example.com/x?client%5Fsecret=FAKEk01&lang=pt` | MASCARADO | MASCARADO | `https://h.example.com/x?client%5Fsecret=[omitido]&lang=pt` | `https://h.example.com/x?client%5Fsecret=[omitido]&lang=pt` | NÃO | sim | sim | sim | SCE |
| K02 | nome com _ codificado em minúsculas (%5f) | `https://h.example.com/x?api%5fkey=FAKEk02` | MASCARADO | MASCARADO | `https://h.example.com/x?api%5fkey=[omitido]` | `https://h.example.com/x?api%5fkey=[omitido]` | NÃO | sim | sim | sim | SCE |
| K03 | token em URL aninhada (%3F, %3D, %26) preservando o parâmetro seguinte | `next=%2Fcb%3Ftoken%3DFAKEk03%26lang%3Dpt` | MASCARADO | MASCARADO | `next=%2Fcb%3Ftoken%3D[omitido]%26lang%3Dpt` | `next=%2Fcb%3Ftoken%3D[omitido]%26lang%3Dpt` | NÃO | sim | sim | sim | SCE |
| K04 | JSON codificado com apikey, hex em minúsculas (%7b %22 %3a) | `q=%7b%22apikey%22%3a%22FAKEk04%22%7d` | MASCARADO | MASCARADO | `q=%7b%22apikey%22%3a[omitido]%7d` | `q=%7b%22apikey%22%3a[omitido]%7d` | NÃO | sim | sim | sim | SCE |
| K05 | JSON codificado com authorization e Bearer%20 | `h=%7B%22authorization%22%3A%22Bearer%20FAKEk05%22%7D` | MASCARADO | MASCARADO | `h=%7B%22authorization%22%3A[omitido]%7D` | `h=%7B%22authorization%22%3A[omitido]%7D` | NÃO | sim | sim | sim | SCE |
| K06 | JSON codificado com token e outro campo depois | `%7B%22token%22%3A%22FAKEk06%22%2C%22x%22%3A%221%22%7D` | MASCARADO | MASCARADO | `%7B%22token%22%3A[omitido]%2C%22x%22%3A%221%22%7D` | `%7B%22token%22%3A[omitido]%2C%22x%22%3A%221%22%7D` | NÃO | sim | sim | sim | SCE |
| K07 | JSON codificado com SECRET em maiúsculas | `%7B%22SECRET%22%3A%22FAKEk07%22%7D` | MASCARADO | MASCARADO | `%7B%22SECRET%22%3A[omitido]%7D` | `%7B%22SECRET%22%3A[omitido]%7D` | NÃO | sim | sim | sim | SCE |
| K08 | JSON codificado com maiúsculas e minúsculas misturadas (%7b ... %3A ... %7D) | `%7b%22ApiKey%22%3A%22FAKEk08%22%7D` | MASCARADO | MASCARADO | `%7b%22ApiKey%22%3A[omitido]%7D` | `%7b%22ApiKey%22%3A[omitido]%7D` | NÃO | sim | sim | sim | SCE |
| K09 | token em URL aninhada com codificação dupla (%253D) | `r=https%253A%252F%252Fh.example.com%252Fcb%253Ftoken%253DFAKEk09` | MASCARADO | MASCARADO | `r=https%253A%252F%252Fh.example.com%252Fcb%253Ftoken%253D[omitido]` | `r=https%253A%252F%252Fh.example.com%252Fcb%253Ftoken%253D[omitido]` | NÃO | sim | sim | sim | SCE |
| K10 | usuário e senha em URL aninhada com codificação dupla (%253A ... %2540) | `r=https%253A%252F%252Fadm%253AFAKEk10%2540h.example.com%252Fx` | MASCARADO | MASCARADO | `r=https%253A%252F%252F[omitido]%2540h.example.com%252Fx` | `r=https%253A%252F%252F[omitido]%2540h.example.com%252Fx` | NÃO | sim | sim | sim | SCE |
| K11 | nome sensível partido por letra codificada (to%6Ben): máscara não reconhece, detector residual omite | `x=to%6Ben%3DFAKEk11` | OMITIDO | OMITIDO | `[omitido: possível segredo não mascarado com segurança]` | `x=to%6Ben%3DFAKEk11` | sim | sim | sim | sim | SCE |
| K12 | nome sensível inteiro codificado (%61%70%69%6B%65%79): detector residual omite | `%61%70%69%6B%65%79%3DFAKEk12` | OMITIDO | OMITIDO | `[omitido: possível segredo não mascarado com segurança]` | `%61%70%69%6B%65%79%3DFAKEk12` | sim | sim | sim | sim | SCE |
| K13 | separador e espaço codificados (apikey%3A%20valor) | `apikey%3A%20FAKEk13` | MASCARADO | MASCARADO | `apikey%3A%20[omitido]` | `apikey%3A%20[omitido]` | NÃO | sim | sim | sim | SCE |
| K14 | _ codificado com separador de codificação dupla (api%5Fkey%253D) | `api%5Fkey%253DFAKEk14` | MASCARADO | MASCARADO | `api%5Fkey%253D[omitido]` | `api%5Fkey%253D[omitido]` | NÃO | sim | sim | sim | SCE |
| K15 | password em query aninhada entre outros parâmetros | `cb=%3Fuser%3Da%26password%3DFAKEk15%26lang%3Dpt` | MASCARADO | MASCARADO | `cb=%3Fuser%3Da%26password%3D[omitido]%26lang%3Dpt` | `cb=%3Fuser%3Da%26password%3D[omitido]%26lang%3Dpt` | NÃO | sim | sim | sim | SCE |
| K16 | Bearer com %2B dentro do token | `Authorization: Bearer abc%2BFAKEk16` | MASCARADO | MASCARADO | `Authorization: Bearer [omitido]` | `Authorization: Bearer [omitido]` | NÃO | sim | sim | sim | SCE |
| K17 | legítimo: acento codificado em UTF-8 (%C3%A9) | `https://h.example.com/x?q=caf%C3%A9&lang=pt` | INALTERADO | INALTERADO | `https://h.example.com/x?q=caf%C3%A9&lang=pt` | `https://h.example.com/x?q=caf%C3%A9&lang=pt` | NÃO | sim | sim | sim | SCE |
| K18 | legítimo: caminho e query aninhados sem nome sensível | `next=%2Fdashboard%3Ftab%3Dreservas` | INALTERADO | INALTERADO | `next=%2Fdashboard%3Ftab%3Dreservas` | `next=%2Fdashboard%3Ftab%3Dreservas` | NÃO | sim | sim | sim | SCE |
| K19 | legítimo: JSON codificado sem nome sensível | `q=%7B%22kind%22%3A%22checkout%22%7D` | INALTERADO | INALTERADO | `q=%7B%22kind%22%3A%22checkout%22%7D` | `q=%7B%22kind%22%3A%22checkout%22%7D` | NÃO | sim | sim | sim | SCE |
| K20 | legítimo: texto codificado com vírgula e %25 | `msg=sucesso%20total%2C%20100%25` | INALTERADO | INALTERADO | `msg=sucesso%20total%2C%20100%25` | `msg=sucesso%20total%2C%20100%25` | NÃO | sim | sim | sim | SCE |
| K21 | legítimo: nome com 'key' codificado sem separador | `name=monkey%5Fpatch` | INALTERADO | INALTERADO | `name=monkey%5Fpatch` | `name=monkey%5Fpatch` | NÃO | sim | sim | sim | SCE |
| K22 | legítimo: padrões de LIKE e formato de data no comando | `select to_char(now(), 'YYYY-MM-DD') where jobname like '%ops-push%'` | INALTERADO | INALTERADO | `select to_char(now(), 'YYYY-MM-DD') where jobname like '%ops-push%'` | `select to_char(now(), 'YYYY-MM-DD') where jobname like '%ops-push%'` | NÃO | sim | sim | sim | SCE |
| K23 | legítimo: caminho codificado contendo 'keys' sem separador | `path=%2Fapi%2Fkeys%2Flist` | INALTERADO | INALTERADO | `path=%2Fapi%2Fkeys%2Flist` | `path=%2Fapi%2Fkeys%2Flist` | NÃO | sim | sim | sim | SCE |
| K24 | aspas codificadas sem fechamento: máscara não reconhece, detector residual omite | `auth%3D%22FAKEk24` | OMITIDO | OMITIDO | `[omitido: possível segredo não mascarado com segurança]` | `auth%3D%22FAKEk24` | sim | sim | sim | sim | SCE |
| K25 | Bearer com espaço de codificação dupla (%2520) | `Bearer%2520FAKEk25` | MASCARADO | MASCARADO | `Bearer [omitido]` | `Bearer [omitido]` | NÃO | sim | sim | sim | SCE |

## Referências de grupo na substituição (\1, \2, \5) com ON e OFF

| ID | Condição | Entrada fictícia | Esperado | Obtido | Valor obtido | Saída da máscara | Residual | Segredo ausente | Estrutura preservada | Aprovado | Off |
|---|---|---|---|---|---|---|---|---|---|---|---|
| R01 | referência \1 em M1 (URL com credencial) preservada nos dois modos | `postgresql://u:FAKEr01@db.example.com/x` | MASCARADO | MASCARADO | `postgresql://[omitido]@db.example.com/x` | `postgresql://[omitido]@db.example.com/x` | NÃO | sim | sim | sim | SCE |
| R02 | referências \1 e \5 em M1b (URL codificada) | `r=https%3A%2F%2Fu%3AFAKEr02%40h.example.com` | MASCARADO | MASCARADO | `r=https%3A%2F%2F[omitido]%40h.example.com` | `r=https%3A%2F%2F[omitido]%40h.example.com` | NÃO | sim | sim | sim | SCE |
| R03 | referências \1 e \5 em M1b (codificação dupla) | `r=https%253A%252F%252Fu%253AFAKEr03%2540h.example.com` | MASCARADO | MASCARADO | `r=https%253A%252F%252F[omitido]%2540h.example.com` | `r=https%253A%252F%252F[omitido]%2540h.example.com` | NÃO | sim | sim | sim | SCE |
| R04 | referência \1 em M3c (webhook) | `https://hooks.slack.com/services/T0/B0/FAKEr04` | MASCARADO | MASCARADO | `https://hooks.slack.com/services/[omitido]` | `https://hooks.slack.com/services/[omitido]` | NÃO | sim | sim | sim | SCE |
| R05 | referência \1 em M4 (Bearer) | `Authorization: Bearer FAKEr05` | MASCARADO | MASCARADO | `Authorization: Bearer [omitido]` | `Authorization: Bearer [omitido]` | NÃO | sim | sim | sim | SCE |
| R06 | referências \1 e \2 em M5 (query string) | `https://h.example.com/x?api_key=FAKEr06&lang=pt` | MASCARADO | MASCARADO | `https://h.example.com/x?api_key=[omitido]&lang=pt` | `https://h.example.com/x?api_key=[omitido]&lang=pt` | NÃO | sim | sim | sim | SCE |
| R07 | referências \1 e \2 em M5e (separador codificado) | `next=%2Fcb%3Ftoken%3DFAKEr07%26lang%3Dpt` | MASCARADO | MASCARADO | `next=%2Fcb%3Ftoken%3D[omitido]%26lang%3Dpt` | `next=%2Fcb%3Ftoken%3D[omitido]%26lang%3Dpt` | NÃO | sim | sim | sim | SCE |
| R08 | referência \1 em M5b (jsonb_build_object) | `jsonb_build_object('apikey', 'FAKEr08', 'x', 1)` | MASCARADO | MASCARADO | `jsonb_build_object('apikey', '[omitido]', 'x', 1)` | `jsonb_build_object('apikey', '[omitido]', 'x', 1)` | NÃO | sim | sim | sim | SCE |
| R09 | referências em M5 com := e literal entre aspas | `v_secret := 'FAKEr09';` | MASCARADO | MASCARADO | `v_secret := [omitido];` | `v_secret := [omitido];` | NÃO | sim | sim | sim | SCE |
| R10 | referência \1 em M4 (Basic) | `Authorization: Basic RkFLRXIxMA==` | MASCARADO | MASCARADO | `Authorization: Basic [omitido]` | `Authorization: Basic [omitido]` | NÃO | sim | sim | sim | SCE |

## Definições de funções, políticas, gatilhos, índices, restrições e metadados (jobname, schedule, papéis, parâmetros)

| ID | Condição | Entrada fictícia | Esperado | Obtido | Valor obtido | Saída da máscara | Residual | Segredo ausente | Estrutura preservada | Aprovado | Off |
|---|---|---|---|---|---|---|---|---|---|---|---|
| D01 | definição de função com apikey literal no cabeçalho | `perform net.http_post(url := 'https://x.example.com/f', headers := jsonb_build_object('apikey', 'FAKEd01'));` | MASCARADO | MASCARADO | `perform net.http_post(url := 'https://x.example.com/f', headers := jsonb_build_object('apikey', '[omitido]'));` | `perform net.http_post(url := 'https://x.example.com/f', headers := jsonb_build_object('apikey', '[omitido]'));` | NÃO | sim | sim | sim | SCE |
| D02 | definição legítima de guarda (permissão e erro) | `if not has_member_permission(v_owner, auth.uid(), 'operation_edit') then raise exception 'sem permissão' using errcode = '42501'; end if;` | INALTERADO | INALTERADO | `if not has_member_permission(v_owner, auth.uid(), 'operation_edit') then raise exception 'sem permissão' using errcode = '42501'; end if;` | `if not has_member_permission(v_owner, auth.uid(), 'operation_edit') then raise exception 'sem permissão' using errcode = '42501'; end if;` | NÃO | sim | sim | sim | SCE |
| D03 | falso positivo aceito: variável v_token recebe função | `v_token := gen_random_uuid()::text;` | MASCARADO | MASCARADO | `v_token := [omitido])::text;` | `v_token := [omitido])::text;` | NÃO | sim | sim | sim | SCE |
| D04 | definição de função com senha em conninfo | `perform dblink_connect('host=db.example.com user=app password=FAKEd04');` | MASCARADO | MASCARADO | `perform dblink_connect('host=db.example.com user=app password=[omitido]');` | `perform dblink_connect('host=db.example.com user=app password=[omitido]');` | NÃO | sim | sim | sim | SCE |
| D05 | definição legítima com RAISE e format | `raise notice 'chegada % em %', v_id, v_data;` | INALTERADO | INALTERADO | `raise notice 'chegada % em %', v_id, v_data;` | `raise notice 'chegada % em %', v_id, v_data;` | NÃO | sim | sim | sim | SCE |
| D06 | definição legítima com LIKE | `where jobname like '%auto-checkout%' and status = 'failed'` | INALTERADO | INALTERADO | `where jobname like '%auto-checkout%' and status = 'failed'` | `where jobname like '%auto-checkout%' and status = 'failed'` | NÃO | sim | sim | sim | SCE |
| D07 | expressão de política legítima | `(user_can_access_property(property_id) AND has_member_permission(owner_id, auth.uid(), 'operation_edit'::member_permission))` | INALTERADO | INALTERADO | `(user_can_access_property(property_id) AND has_member_permission(owner_id, auth.uid(), 'operation_edit'::member_permission))` | `(user_can_access_property(property_id) AND has_member_permission(owner_id, auth.uid(), 'operation_edit'::member_permission))` | NÃO | sim | sim | sim | SCE |
| D08 | expressão de política comparando cabeçalho com literal secreto (formato pg_get_expr) | `((current_setting('request.headers'::text, true))::json ->> 'x-api-key'::text) = 'FAKEd08'::text` | MASCARADO | MASCARADO | `((current_setting('request.headers'::text, true))::json ->> 'x-api-key'::text) = [omitido]::text` | `((current_setting('request.headers'::text, true))::json ->> 'x-api-key'::text) = [omitido]::text` | NÃO | sim | sim | sim | SCE |
| D09 | definição de gatilho com webhook no argumento | `CREATE TRIGGER t AFTER UPDATE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.notify_hook('https://hooks.slack.com/services/T0/B0/FAKEd09')` | MASCARADO | MASCARADO | `CREATE TRIGGER t AFTER UPDATE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.notify_hook('https://hooks.slack.com/services/[omitido]')` | `CREATE TRIGGER t AFTER UPDATE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.notify_hook('https://hooks.slack.com/services/[omitido]')` | NÃO | sim | sim | sim | SCE |
| D10 | valor padrão de coluna com chave Stripe | `'sk_live_FAKEd10abcdefghijkl'::text` | MASCARADO | MASCARADO | `'[omitido:chave]'::text` | `'[omitido:chave]'::text` | NÃO | sim | sim | sim | SCE |
| D11 | definição de índice legítima | `CREATE UNIQUE INDEX uq_x ON public.guest_arrival_status USING btree (log_id, kind) WHERE (status <> 'cancelled'::text)` | INALTERADO | INALTERADO | `CREATE UNIQUE INDEX uq_x ON public.guest_arrival_status USING btree (log_id, kind) WHERE (status <> 'cancelled'::text)` | `CREATE UNIQUE INDEX uq_x ON public.guest_arrival_status USING btree (log_id, kind) WHERE (status <> 'cancelled'::text)` | NÃO | sim | sim | sim | SCE |
| D12 | restrição CHECK legítima | `CHECK ((status = ANY (ARRAY['pending'::text, 'done'::text, 'no_show'::text])))` | INALTERADO | INALTERADO | `CHECK ((status = ANY (ARRAY['pending'::text, 'done'::text, 'no_show'::text])))` | `CHECK ((status = ANY (ARRAY['pending'::text, 'done'::text, 'no_show'::text])))` | NÃO | sim | sim | sim | SCE |
| D13 | jobname arbitrário contendo segredo | `auto-checkout token=FAKEd13` | MASCARADO | MASCARADO | `auto-checkout token=[omitido]` | `auto-checkout token=[omitido]` | NÃO | sim | sim | sim | SCE |
| D14 | jobname legítimo | `auto-checkout-scan` | INALTERADO | INALTERADO | `auto-checkout-scan` | `auto-checkout-scan` | NÃO | sim | sim | sim | SCE |
| D15 | schedule legítimo | `*/5 * * * *` | INALTERADO | INALTERADO | `*/5 * * * *` | `*/5 * * * *` | NÃO | sim | sim | sim | SCE |
| D16 | nome de papel legítimo | `authenticator` | INALTERADO | INALTERADO | `authenticator` | `authenticator` | NÃO | sim | sim | sim | SCE |
| D17 | nome de parâmetro legítimo | `pgrst.db_max_rows` | INALTERADO | INALTERADO | `pgrst.db_max_rows` | `pgrst.db_max_rows` | NÃO | sim | sim | sim | SCE |
| D18 | status do pg_cron | `succeeded` | INALTERADO | INALTERADO | `succeeded` | `succeeded` | NÃO | sim | sim | sim | SCE |
| D19 | leitura do Vault pelo nome dentro de função | `select decrypted_secret into v_key from vault.decrypted_secrets where name = 'ops_push_key';` | INALTERADO | INALTERADO | `select decrypted_secret into v_key from vault.decrypted_secrets where name = 'ops_push_key';` | `select decrypted_secret into v_key from vault.decrypted_secrets where name = 'ops_push_key';` | NÃO | sim | sim | sim | SCE |
| D20 | falso positivo aceito: v_secret recebe current_setting | `v_secret := current_setting('app.settings.jwt_secret');` | MASCARADO | MASCARADO | `v_secret := [omitido]'app.settings.jwt_secret');` | `v_secret := [omitido]'app.settings.jwt_secret');` | NÃO | sim | sim | sim | SCE |
| D21 | literal opaco longo sem nome sensível dentro de função | `v_hook := 'Ab12Cd34Ef56Gh78Ij90Kl12';` | MASCARADO | MASCARADO | `v_hook := '[omitido:literal]';` | `v_hook := '[omitido:literal]';` | NÃO | sim | sim | sim | SCE |
| D22 | falso positivo aceito: UUID literal em função | `if auth.uid() = '6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b'::uuid then` | MASCARADO | MASCARADO | `if auth.uid() = '[omitido:literal]'::uuid then` | `if auth.uid() = '[omitido:literal]'::uuid then` | NÃO | sim | sim | sim | SCE |
| D23 | literal de versão legítimo curto | `v_versao := 'system.2026-12-06.1';` | INALTERADO | INALTERADO | `v_versao := 'system.2026-12-06.1';` | `v_versao := 'system.2026-12-06.1';` | NÃO | sim | sim | sim | SCE |

## Webhooks e prefixos adicionais

| ID | Condição | Entrada fictícia | Esperado | Obtido | Valor obtido | Saída da máscara | Residual | Segredo ausente | Estrutura preservada | Aprovado | Off |
|---|---|---|---|---|---|---|---|---|---|---|---|
| W01 | Slack webhook (segredo no caminho) | `https://hooks.slack.com/services/T0FAKE/B0FAKE/FAKEslackPathSecret` | MASCARADO | MASCARADO | `https://hooks.slack.com/services/[omitido]` | `https://hooks.slack.com/services/[omitido]` | NÃO | sim | sim | sim | SCE |
| W02 | Discord webhook (segredo no caminho) | `https://discord.com/api/webhooks/123456/FAKEdiscordTok` | MASCARADO | MASCARADO | `https://discord.com/api/webhooks/[omitido]` | `https://discord.com/api/webhooks/[omitido]` | NÃO | sim | sim | sim | SCE |
| W03 | Telegram bot (token no caminho) | `https://api.telegram.org/bot123456:FAKEtgTok/sendMessage` | MASCARADO | MASCARADO | `https://api.telegram.org/bot[omitido]` | `https://api.telegram.org/bot[omitido]` | NÃO | sim | sim | sim | SCE |
| W04 | OpenAI sk-proj- | `key sk-proj-FAKEFAKEFAKEFAKEFAKE1234` | MASCARADO | MASCARADO | `key [omitido:chave]` | `key [omitido:chave]` | NÃO | sim | sim | sim | SCE |
| W05 | Anthropic sk-ant- | `sk-ant-api03-FAKEFAKEFAKEFAKEFAKE` | MASCARADO | MASCARADO | `[omitido:chave]` | `[omitido:chave]` | NÃO | sim | sim | sim | SCE |
| W06 | Resend re_ | `send re_FAKE1234567890abcdef ok` | MASCARADO | MASCARADO | `send [omitido:chave] ok` | `send [omitido:chave] ok` | NÃO | sim | sim | sim | SCE |

## Padrões próximos que não devem ser mascarados

| ID | Condição | Entrada fictícia | Esperado | Obtido | Valor obtido | Saída da máscara | Residual | Segredo ausente | Estrutura preservada | Aprovado | Off |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Q01 | palavra com 'key' sem separador | `keyboard layout updated` | INALTERADO | INALTERADO | `keyboard layout updated` | `keyboard layout updated` | NÃO | sim | sim | sim | SCE |
| Q02 | palavra 'tokens' em texto | `tokens processados 12` | INALTERADO | INALTERADO | `tokens processados 12` | `tokens processados 12` | NÃO | sim | sim | sim | SCE |
| Q03 | 'password' em frase | `password reset email sent to guest` | INALTERADO | INALTERADO | `password reset email sent to guest` | `password reset email sent to guest` | NÃO | sim | sim | sim | SCE |
| Q04 | caminho com 'keys' | `/rest/v1/rpc/get_api_keys_count` | INALTERADO | INALTERADO | `/rest/v1/rpc/get_api_keys_count` | `/rest/v1/rpc/get_api_keys_count` | NÃO | sim | sim | sim | SCE |
| Q05 | nome longo de função sem dígito (>40 caracteres) | `select public.reconcile_superseded_stays_and_postponed_checkouts_for_all()` | INALTERADO | INALTERADO | `select public.reconcile_superseded_stays_and_postponed_checkouts_for_all()` | `select public.reconcile_superseded_stays_and_postponed_checkouts_for_all()` | NÃO | sim | sim | sim | SCE |
| Q06 | 'sk-' no meio de palavra | `risk-assessment-report` | INALTERADO | INALTERADO | `risk-assessment-report` | `risk-assessment-report` | NÃO | sim | sim | sim | SCE |
| Q07 | 're_' no meio de identificador | `ignore_conflicts_on_insert_or_update` | INALTERADO | INALTERADO | `ignore_conflicts_on_insert_or_update` | `ignore_conflicts_on_insert_or_update` | NÃO | sim | sim | sim | SCE |
| Q08 | 'eyJ' curto em prosa | `prefixo eyJ indica JSON` | INALTERADO | INALTERADO | `prefixo eyJ indica JSON` | `prefixo eyJ indica JSON` | NÃO | sim | sim | sim | SCE |
| Q09 | prefixo parecido com sb_ | `sb_temp_table` | INALTERADO | INALTERADO | `sb_temp_table` | `sb_temp_table` | NÃO | sim | sim | sim | SCE |
| Q10 | pk_ que não é chave Stripe | `pk_id = 42` | INALTERADO | INALTERADO | `pk_id = 42` | `pk_id = 42` | NÃO | sim | sim | sim | SCE |
| Q11 | AKIA em minúsculas (não é chave AWS) | `akiafakefakefake1234` | INALTERADO | INALTERADO | `akiafakefakefake1234` | `akiafakefakefake1234` | NÃO | sim | sim | sim | SCE |
| Q12 | sk- curto | `sk-short` | INALTERADO | INALTERADO | `sk-short` | `sk-short` | NÃO | sim | sim | sim | SCE |
| Q13 | métrica com sinal de igual | `status=succeeded duration=1532ms` | INALTERADO | INALTERADO | `status=succeeded duration=1532ms` | `status=succeeded duration=1532ms` | NÃO | sim | sim | sim | SCE |
| Q14 | URL de função Supabase sem segredo | `https://abcd.supabase.co/functions/v1/auto-checkout-scan` | INALTERADO | INALTERADO | `https://abcd.supabase.co/functions/v1/auto-checkout-scan` | `https://abcd.supabase.co/functions/v1/auto-checkout-scan` | NÃO | sim | sim | sim | SCE |
| Q15 | data e hora ISO | `timestamp 2026-12-07T20:25:38Z` | INALTERADO | INALTERADO | `timestamp 2026-12-07T20:25:38Z` | `timestamp 2026-12-07T20:25:38Z` | NÃO | sim | sim | sim | SCE |
| Q16 | concatenação de objetos JSON inofensivos | `jsonb_build_object('Content-Type','application/json') \|\| jsonb_build_object('x-run','1')` | INALTERADO | INALTERADO | `jsonb_build_object('Content-Type','application/json') \|\| jsonb_build_object('x-run','1')` | `jsonb_build_object('Content-Type','application/json') \|\| jsonb_build_object('x-run','1')` | NÃO | sim | sim | sim | SCE |

## Falsos positivos conhecidos e aceitos

| ID | Condição | Entrada fictícia | Esperado | Obtido | Valor obtido | Saída da máscara | Residual | Segredo ausente | Estrutura preservada | Aprovado | Off |
|---|---|---|---|---|---|---|---|---|---|---|---|
| F01 | falso positivo aceito: 'basic' em prosa | `basic plan activated` | MASCARADO | MASCARADO | `basic [omitido] activated` | `basic [omitido] activated` | NÃO | sim | sim | sim | SCE |
| F02 | falso positivo aceito: nome com 'key' e separador | `monkey=banana` | MASCARADO | MASCARADO | `monkey=[omitido]` | `monkey=[omitido]` | NÃO | sim | sim | sim | SCE |
| F03 | falso positivo aceito: 'author' contém 'auth' | `author_id=42` | MASCARADO | MASCARADO | `author_id=[omitido]` | `author_id=[omitido]` | NÃO | sim | sim | sim | SCE |
| F04 | falso positivo aceito: UUID sem hífens (32 hex) | `id a1b2c3d4e5f60718293a4b5c6d7e8f90` | MASCARADO | MASCARADO | `id [omitido:hex]` | `id [omitido:hex]` | NÃO | sim | sim | sim | SCE |
| F05 | falso positivo aceito: Bearer concatenado com Vault perde só o literal 'Bearer ' | `jsonb_build_object('Authorization', 'Bearer ' \|\| (select decrypted_secret from vault.decrypted_secrets where name = 'service_key'))` | MASCARADO | MASCARADO | `jsonb_build_object('Authorization', '[omitido]' \|\| (select decrypted_secret from vault.decrypted_secrets where name = 'service_key'))` | `jsonb_build_object('Authorization', '[omitido]' \|\| (select decrypted_secret from vault.decrypted_secrets where name = 'service_key'))` | NÃO | sim | sim | sim | SCE |
| F06 | falso positivo aceito: identificador longo com dígito | `public.reconcile_superseded_stays_v2_and_postponed_checkouts` | MASCARADO | MASCARADO | `public.[omitido:longo]` | `public.[omitido:longo]` | NÃO | sim | sim | sim | SCE |

## Limitações conhecidas

| ID | Condição | Entrada fictícia | Esperado | Obtido | Valor obtido | Saída da máscara | Residual | Segredo ausente | Estrutura preservada | Aprovado | Off |
|---|---|---|---|---|---|---|---|---|---|---|---|
| E01 | limitação: segredo curto sem nome nem prefixo | `valor X9fAkE7q` | INALTERADO | INALTERADO | `valor X9fAkE7q` | `valor X9fAkE7q` | NÃO | sim | sim | sim | SCE |
| E02 | limitação: sequência longa sem dígito (40+) | `QUJDREVGRhSktMTUPUFFSURVVldYWVphYmNkZWZnaGlqaxtABCDEFGHIJ` | INALTERADO | INALTERADO | `QUJDREVGRhSktMTUPUFFSURVVldYWVphYmNkZWZnaGlqaxtABCDEFGHIJ` | `QUJDREVGRhSktMTUPUFFSURVVldYWVphYmNkZWZnaGlqaxtABCDEFGHIJ` | NÃO | sim | sim | sim | SCE |
| E03 | limitação: literal secreto curto ANTES do nome sensível | `('FAKEe03'::text = ((current_setting('request.headers'::text, true))::json ->> 'apikey'::text))` | INALTERADO | INALTERADO | `('FAKEe03'::text = ((current_setting('request.headers'::text, true))::json ->> 'apikey'::text))` | `('FAKEe03'::text = ((current_setting('request.headers'::text, true))::json ->> 'apikey'::text))` | NÃO | sim | sim | sim | SCE |
| E04 | literal secreto longo antes do nome sensível (pego pelo literal opaco) | `('Zz98Yy87Xx76Ww65Vv54Uu43'::text = ((current_setting('request.headers'::text, true))::json ->> 'apikey'::text))` | MASCARADO | MASCARADO | `('[omitido:literal]'::text = ((current_setting('request.headers'::text, true))::json ->> 'apikey'::text))` | `('[omitido:literal]'::text = ((current_setting('request.headers'::text, true))::json ->> 'apikey'::text))` | NÃO | sim | sim | sim | SCE |

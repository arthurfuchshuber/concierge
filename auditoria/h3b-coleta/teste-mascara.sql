-- Testes do motor de proteção com valores FICTÍCIOS. Nenhuma credencial real.
-- Gerado por mktest7.py. O motor abaixo é cópia byte a byte do bloco4.sql (igual nos blocos 1, 2 e 3).
-- SHA-256 do motor: d958c2704110d5950694a69c289e25e88a47404869189eb08f4decbd8690bed1
-- Somente leitura: um único SELECT sobre uma lista VALUES.
with recursive casos(id, grupo, campo, condicao, entrada, segredos, esperado, deve_permanecer, modo_esperado) as (values
('P01/texto', '157-texto', 'texto_livre', 'JWT completo solto', 'token antigo eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM fim', 'InR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9', 'MASCARADO', 'token antigo||fim', 'texto'),
('P01/sql', '157-sql', 'definicao', 'JWT completo solto', 'token antigo eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM fim', 'InR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9', 'MASCARADO', 'token antigo||fim', ''),
('P02/texto', '157-texto', 'texto_livre', 'Authorization: Bearer em JSON', '{"Authorization":"Bearer FAKEtoken123abcDEF456"}', 'FAKEtoken123abcDEF456', 'MASCARADO', 'Authorization', 'texto'),
('P02/sql', '157-sql', 'definicao', 'Authorization: Bearer em JSON', '{"Authorization":"Bearer FAKEtoken123abcDEF456"}', 'FAKEtoken123abcDEF456', 'MASCARADO', 'Authorization', ''),
('P03/texto', '157-texto', 'texto_livre', 'Authorization: Bearer com JWT em headers:=', 'headers:=''{"Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM"}''::jsonb', 'JIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic', 'MASCARADO', 'headers:=', 'texto'),
('P03/sql', '157-sql', 'definicao', 'Authorization: Bearer com JWT em headers:=', 'headers:=''{"Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM"}''::jsonb', 'JIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic', 'MASCARADO', 'headers:=', ''),
('P04/texto', '157-texto', 'texto_livre', 'cabeçalho apikey em JSON', '{"apikey":"fakeShortKey99"}', 'fakeShortKey99', 'MASCARADO', 'apikey', 'texto'),
('P04/sql', '157-sql', 'definicao', 'cabeçalho apikey em JSON', '{"apikey":"fakeShortKey99"}', 'fakeShortKey99', 'MASCARADO', 'apikey', ''),
('P05/texto', '157-texto', 'texto_livre', 'apikey em jsonb_build_object', 'jsonb_build_object(''apikey'', ''fakeShortKey77'', ''Content-Type'', ''application/json'')', 'fakeShortKey77', 'MASCARADO', '''Content-Type'', ''application/json''', 'texto'),
('P05/sql', '157-sql', 'definicao', 'apikey em jsonb_build_object', 'jsonb_build_object(''apikey'', ''fakeShortKey77'', ''Content-Type'', ''application/json'')', 'fakeShortKey77', 'MASCARADO', '''Content-Type'', ''application/json''', ''),
('P06/texto', '157-texto', 'texto_livre', 'Authorization em jsonb_build_object', 'jsonb_build_object(''Authorization'', ''Bearer fakeTok55'', ''x'', 1)', 'fakeTok55', 'MASCARADO', '''x'', 1', 'texto'),
('P06/sql', '157-sql', 'definicao', 'Authorization em jsonb_build_object', 'jsonb_build_object(''Authorization'', ''Bearer fakeTok55'', ''x'', 1)', 'fakeTok55', 'MASCARADO', '''x'', 1', ''),
('P07/texto', '157-texto', 'texto_livre', 'cabeçalho x-api-key', '{"x-api-key": "FAKEXAPIKEY0001"}', 'FAKEXAPIKEY0001', 'MASCARADO', 'x-api-key', 'texto'),
('P07/sql', '157-sql', 'definicao', 'cabeçalho x-api-key', '{"x-api-key": "FAKEXAPIKEY0001"}', 'FAKEXAPIKEY0001', 'MASCARADO', 'x-api-key', ''),
('P08/texto', '157-texto', 'texto_livre', 'prefixo sb_secret_', 'key sb_secret_FAKEfakeFAKE1234567890abc', 'FAKEfakeFAKE1234567890abc', 'MASCARADO', '', 'texto'),
('P08/sql', '157-sql', 'definicao', 'prefixo sb_secret_', 'key sb_secret_FAKEfakeFAKE1234567890abc', 'FAKEfakeFAKE1234567890abc', 'MASCARADO', '', ''),
('P09/texto', '157-texto', 'texto_livre', 'prefixo sb_publishable_', 'sb_publishable_FAKEpub0987654321zzz', 'FAKEpub0987654321zzz', 'MASCARADO', '', 'texto'),
('P09/sql', '157-sql', 'definicao', 'prefixo sb_publishable_', 'sb_publishable_FAKEpub0987654321zzz', 'FAKEpub0987654321zzz', 'MASCARADO', '', ''),
('P10/texto', '157-texto', 'texto_livre', 'Stripe sk_live_', 'sk_live_FAKE51Habcdefghijklmnop', 'FAKE51Habcdefghijklmnop', 'MASCARADO', '', 'texto'),
('P10/sql', '157-sql', 'definicao', 'Stripe sk_live_', 'sk_live_FAKE51Habcdefghijklmnop', 'FAKE51Habcdefghijklmnop', 'MASCARADO', '', ''),
('P11/texto', '157-texto', 'texto_livre', 'GitHub ghp_', 'ghp_FAKEaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'FAKEaaaaaaaa', 'MASCARADO', '', 'texto'),
('P11/sql', '157-sql', 'definicao', 'GitHub ghp_', 'ghp_FAKEaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'FAKEaaaaaaaa', 'MASCARADO', '', ''),
('P12/texto', '157-texto', 'texto_livre', 'AWS AKIA', 'aws AKIAFAKEFAKEFAKE1234 ok', 'AKIAFAKEFAKEFAKE1234', 'MASCARADO', 'aws||ok', 'texto'),
('P12/sql', '157-sql', 'definicao', 'AWS AKIA', 'aws AKIAFAKEFAKEFAKE1234 ok', 'AKIAFAKEFAKEFAKE1234', 'MASCARADO', 'aws||ok', ''),
('P13/texto', '157-texto', 'texto_livre', 'Google AIza', 'AIzaFAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE123', 'AIzaFAKEFAKEFAKE', 'MASCARADO', '', 'texto'),
('P13/sql', '157-sql', 'definicao', 'Google AIza', 'AIzaFAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE123', 'AIzaFAKEFAKEFAKE', 'MASCARADO', '', ''),
('P14/texto', '157-texto', 'texto_livre', 'parâmetro de URL api_key', 'https://api.example.com/v1/x?api_key=FAKEQ1234&lang=pt', 'FAKEQ1234', 'MASCARADO', '&lang=pt', 'texto'),
('P14/sql', '157-sql', 'definicao', 'parâmetro de URL api_key', 'https://api.example.com/v1/x?api_key=FAKEQ1234&lang=pt', 'FAKEQ1234', 'MASCARADO', '&lang=pt', ''),
('P15/texto', '157-texto', 'texto_livre', 'parâmetro de URL apikey', 'https://api.example.com/v1/x?apikey=FAKEQ5678', 'FAKEQ5678', 'MASCARADO', 'api.example.com', 'texto'),
('P15/sql', '157-sql', 'definicao', 'parâmetro de URL apikey', 'https://api.example.com/v1/x?apikey=FAKEQ5678', 'FAKEQ5678', 'MASCARADO', 'api.example.com', ''),
('P16/texto', '157-texto', 'texto_livre', 'parâmetro de URL token', 'https://h.example.com/cb?id=7&token=FAKETOK9', 'FAKETOK9', 'MASCARADO', 'id=7', 'texto'),
('P16/sql', '157-sql', 'definicao', 'parâmetro de URL token', 'https://h.example.com/cb?id=7&token=FAKETOK9', 'FAKETOK9', 'MASCARADO', 'id=7', ''),
('P17/texto', '157-texto', 'texto_livre', 'parâmetro de URL key', 'https://maps.example.com/api?key=FAKEKEYZ&q=a', 'FAKEKEYZ', 'MASCARADO', '&q=a', 'texto'),
('P17/sql', '157-sql', 'definicao', 'parâmetro de URL key', 'https://maps.example.com/api?key=FAKEKEYZ&q=a', 'FAKEKEYZ', 'MASCARADO', '&q=a', ''),
('P18/texto', '157-texto', 'texto_livre', 'parâmetro de URL password', 'https://h.example.com/login?user=a&password=FAKEPASS1', 'FAKEPASS1', 'MASCARADO', 'user=a', 'texto'),
('P18/sql', '157-sql', 'definicao', 'parâmetro de URL password', 'https://h.example.com/login?user=a&password=FAKEPASS1', 'FAKEPASS1', 'MASCARADO', 'user=a', ''),
('P19/texto', '157-texto', 'texto_livre', 'URL de conexão postgres com senha', 'postgresql://app_user:FAKEdbPass!@db.example.com:5432/postgres', 'FAKEdbPass||app_user', 'MASCARADO', 'db.example.com:5432', 'texto'),
('P19/sql', '157-sql', 'definicao', 'URL de conexão postgres com senha', 'postgresql://app_user:FAKEdbPass!@db.example.com:5432/postgres', 'FAKEdbPass||app_user', 'MASCARADO', 'db.example.com:5432', ''),
('P20/texto', '157-texto', 'texto_livre', 'URL https com usuário e senha', 'https://admin:FAKEhttpPw@hooks.example.com/x', 'FAKEhttpPw', 'MASCARADO', 'hooks.example.com/x', 'texto'),
('P20/sql', '157-sql', 'definicao', 'URL https com usuário e senha', 'https://admin:FAKEhttpPw@hooks.example.com/x', 'FAKEhttpPw', 'MASCARADO', 'hooks.example.com/x', ''),
('P21/texto', '157-texto', 'texto_livre', 'conninfo password=', 'host=db.example.com user=app password=FAKEconnPw dbname=postgres', 'FAKEconnPw', 'MASCARADO', 'dbname=postgres', 'texto'),
('P21/sql', '157-sql', 'definicao', 'conninfo password=', 'host=db.example.com user=app password=FAKEconnPw dbname=postgres', 'FAKEconnPw', 'MASCARADO', 'dbname=postgres', ''),
('P22/texto', '157-texto', 'texto_livre', 'return_message com JWT após Bearer', 'ERROR: 401 invalid token "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM"', 'GciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ', 'MASCARADO', 'ERROR: 401', 'texto'),
('P22/sql', '157-sql', 'definicao', 'return_message com JWT após Bearer', 'ERROR: 401 invalid token "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM"', 'GciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ', 'MASCARADO', 'ERROR: 401', ''),
('P23/texto', '157-texto', 'texto_livre', 'return_message com apikey em JSON', 'response: {"message":"bad","apikey":"FAKERET111"}', 'FAKERET111', 'MASCARADO', '"message":"bad"', 'texto'),
('P23/sql', '157-sql', 'definicao', 'return_message com apikey em JSON', 'response: {"message":"bad","apikey":"FAKERET111"}', 'FAKERET111', 'MASCARADO', '"message":"bad"', ''),
('P24/texto', '157-texto', 'texto_livre', 'segredo opaco longo (base64)', 'secretvalue FAKEbase64QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo0123456789', 'QUJDREVGR0hJSktMTU5PUFFSU1RV', 'MASCARADO', 'secretvalue', 'texto'),
('P24/sql', '157-sql', 'definicao', 'segredo opaco longo (base64)', 'secretvalue FAKEbase64QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo0123456789', 'QUJDREVGR0hJSktMTU5PUFFSU1RV', 'MASCARADO', 'secretvalue', ''),
('P25/texto', '157-texto', 'texto_livre', 'hexadecimal longo', 'sig 0123456789abcdef0123456789abcdef0123', '0123456789abcdef0123456789abcdef', 'MASCARADO', 'sig', 'texto'),
('P25/sql', '157-sql', 'definicao', 'hexadecimal longo', 'sig 0123456789abcdef0123456789abcdef0123', '0123456789abcdef0123456789abcdef', 'MASCARADO', 'sig', ''),
('P26/texto', '157-texto', 'texto_livre', 'Authorization: Basic', 'Authorization: Basic RkFLRTpGQUtFcGFzcw==', 'RkFLRTpGQUtFcGFzcw', 'MASCARADO', '', 'texto'),
('P26/sql', '157-sql', 'definicao', 'Authorization: Basic', 'Authorization: Basic RkFLRTpGQUtFcGFzcw==', 'RkFLRTpGQUtFcGFzcw', 'MASCARADO', '', ''),
('P27/texto', '157-texto', 'texto_livre', 'client_secret em formulário', 'grant_type=client_credentials&client_secret=FAKECS42', 'FAKECS42', 'MASCARADO', 'grant_type=client_credentials', 'texto'),
('P27/sql', '157-sql', 'definicao', 'client_secret em formulário', 'grant_type=client_credentials&client_secret=FAKECS42', 'FAKECS42', 'MASCARADO', 'grant_type=client_credentials', ''),
('P28/texto', '157-texto', 'texto_livre', 'cabeçalho em texto (apikey: valor)', 'apikey: FAKEhdr31', 'FAKEhdr31', 'MASCARADO', '', 'texto'),
('P28/sql', '157-sql', 'definicao', 'cabeçalho em texto (apikey: valor)', 'apikey: FAKEhdr31', 'FAKEhdr31', 'MASCARADO', '', ''),
('P29/texto', '157-texto', 'texto_livre', 'service_role_key em JSON', '{"service_role_key": "FAKEsrk77"}', 'FAKEsrk77', 'MASCARADO', '', 'texto'),
('P29/sql', '157-sql', 'definicao', 'service_role_key em JSON', '{"service_role_key": "FAKEsrk77"}', 'FAKEsrk77', 'MASCARADO', '', ''),
('P30/texto', '157-texto', 'texto_livre', 'atribuição plpgsql :=', 'v_secret := ''FAKEplsql1'';', 'FAKEplsql1', 'MASCARADO', '', 'texto'),
('P30/sql', '157-sql', 'definicao', 'atribuição plpgsql :=', 'v_secret := ''FAKEplsql1'';', 'FAKEplsql1', 'MASCARADO', '', ''),
('P31/texto', '157-texto', 'texto_livre', 'argumento nomeado =>', 'fn(api_key => ''FAKEnamed2'')', 'FAKEnamed2', 'MASCARADO', 'fn(', 'texto'),
('P31/sql', '157-sql', 'definicao', 'argumento nomeado =>', 'fn(api_key => ''FAKEnamed2'')', 'FAKEnamed2', 'MASCARADO', 'fn(', ''),
('P32/texto', '157-texto', 'texto_livre', 'cabeçalho customizado X-Custom-Auth', '{"X-Custom-Auth": "FAKEcust3"}', 'FAKEcust3', 'MASCARADO', '', 'texto'),
('P32/sql', '157-sql', 'definicao', 'cabeçalho customizado X-Custom-Auth', '{"X-Custom-Auth": "FAKEcust3"}', 'FAKEcust3', 'MASCARADO', '', ''),
('P33/texto', '157-texto', 'texto_livre', 'cookie de sessão', 'Cookie: session=FAKEsess4', 'FAKEsess4', 'MASCARADO', '', 'texto'),
('P33/sql', '157-sql', 'definicao', 'cookie de sessão', 'Cookie: session=FAKEsess4', 'FAKEsess4', 'MASCARADO', '', ''),
('P34/texto', '157-texto', 'texto_livre', 'return_message com senha em conninfo', 'could not connect: password=FAKEret5 host=x', 'FAKEret5', 'MASCARADO', 'could not connect', 'texto'),
('P34/sql', '157-sql', 'definicao', 'return_message com senha em conninfo', 'could not connect: password=FAKEret5 host=x', 'FAKEret5', 'MASCARADO', 'could not connect', ''),
('P35/texto', '157-texto', 'texto_livre', 'JWT truncado em 2 partes (rede de segurança)', 'falha: token eyJhbGciOiJIUzI1NiJ9.eyJmYWtlIjp0cnVlfQ no cabeçalho', 'eyJmYWtlIjp0cnVlfQ', 'OMITIDO', '', 'texto'),
('P35/sql', '157-sql', 'definicao', 'JWT truncado em 2 partes (rede de segurança)', 'falha: token eyJhbGciOiJIUzI1NiJ9.eyJmYWtlIjp0cnVlfQ no cabeçalho', 'eyJmYWtlIjp0cnVlfQ', 'OMITIDO', '', ''),
('P36/texto', '157-texto', 'texto_livre', 'sb_secret_ partido por quebra de linha (rede de segurança)', 'x sb_secret_
FAKEbroken6', 'FAKEbroken6', 'OMITIDO', '', 'texto'),
('P36/sql', '157-sql', 'definicao', 'sb_secret_ partido por quebra de linha (rede de segurança)', 'x sb_secret_
FAKEbroken6', 'FAKEbroken6', 'OMITIDO', '', ''),
('N01/texto', '157-texto', 'texto_livre', 'comando sem segredo (http_post só com URL)', 'select net.http_post(url:=''https://abcd.supabase.co/functions/v1/auto-checkout-scan'', body:=''{}''::jsonb)', '', 'INALTERADO', '', 'texto'),
('N01/sql', '157-sql', 'definicao', 'comando sem segredo (http_post só com URL)', 'select net.http_post(url:=''https://abcd.supabase.co/functions/v1/auto-checkout-scan'', body:=''{}''::jsonb)', '', 'INALTERADO', '', ''),
('N02/texto', '157-texto', 'texto_livre', 'cabeçalho Content-Type', 'jsonb_build_object(''Content-Type'', ''application/json'')', '', 'INALTERADO', '', 'texto'),
('N02/sql', '157-sql', 'definicao', 'cabeçalho Content-Type', 'jsonb_build_object(''Content-Type'', ''application/json'')', '', 'INALTERADO', '', ''),
('N03/texto', '157-texto', 'texto_livre', 'return_message comum', '1 row', '', 'INALTERADO', '', 'texto'),
('N03/sql', '157-sql', 'definicao', 'return_message comum', '1 row', '', 'INALTERADO', '', ''),
('N04/texto', '157-texto', 'texto_livre', 'erro sem segredo', 'ERROR: function net.http_post(url => text) does not exist', '', 'INALTERADO', '', 'texto'),
('N04/sql', '157-sql', 'definicao', 'erro sem segredo', 'ERROR: function net.http_post(url => text) does not exist', '', 'INALTERADO', '', ''),
('N05/texto', '157-texto', 'texto_livre', 'UUID com hífens', 'property 6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b ok', '', 'INALTERADO', '', 'texto'),
('N05/sql', '157-sql', 'definicao', 'UUID com hífens', 'property 6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b ok', '', 'INALTERADO', '', ''),
('N06/texto', '157-texto', 'texto_livre', 'SQL simples e agenda', 'select public.run_auto_checkout_scan(); -- */5 * * * *', '', 'INALTERADO', '', 'texto'),
('N06/sql', '157-sql', 'definicao', 'SQL simples e agenda', 'select public.run_auto_checkout_scan(); -- */5 * * * *', '', 'INALTERADO', '', ''),
('N07/texto', '157-texto', 'texto_livre', 'URL com parâmetros inofensivos', 'https://api.example.com/v1/x?lang=pt&page=2', '', 'INALTERADO', '', 'texto'),
('N07/sql', '157-sql', 'definicao', 'URL com parâmetros inofensivos', 'https://api.example.com/v1/x?lang=pt&page=2', '', 'INALTERADO', '', ''),
('N08/texto', '157-texto', 'texto_livre', 'corpo JSON inofensivo', 'body:=''{"kind":"checkout","range":"today"}''::jsonb', '', 'INALTERADO', '', 'texto'),
('N08/sql', '157-sql', 'definicao', 'corpo JSON inofensivo', 'body:=''{"kind":"checkout","range":"today"}''::jsonb', '', 'INALTERADO', '', ''),
('N09/texto', '157-texto', 'texto_livre', 'leitura do Vault pelo nome', '(select decrypted_secret from vault.decrypted_secrets where name = ''cron_url'')', '', 'INALTERADO', '', 'texto'),
('N09/sql', '157-sql', 'definicao', 'leitura do Vault pelo nome', '(select decrypted_secret from vault.decrypted_secrets where name = ''cron_url'')', '', 'INALTERADO', '', ''),
('N10/texto', '157-texto', 'texto_livre', 'timeout e Content-Type', 'timeout_milliseconds := 5000, headers := jsonb_build_object(''Content-Type'', ''application/json'')', '', 'INALTERADO', '', 'texto'),
('N10/sql', '157-sql', 'definicao', 'timeout e Content-Type', 'timeout_milliseconds := 5000, headers := jsonb_build_object(''Content-Type'', ''application/json'')', '', 'INALTERADO', '', ''),
('C01/texto', '157-texto', 'texto_livre', 'combinação: URL com senha + token na query + Bearer concatenado + apikey sb_secret no mesmo comando', 'select net.http_post(url:=''https://u:FAKEc1pw@x.example.com/f?token=FAKEc1tok'', headers:=jsonb_build_object(''Authorization'',''Bearer ''||''FAKEc1bear'', ''apikey'',''sb_secret_FAKEc1sb000000''))', 'FAKEc1pw||FAKEc1tok||FAKEc1bear||FAKEc1sb000000', 'MASCARADO', 'net.http_post||x.example.com/f', 'texto'),
('C01/sql', '157-sql', 'definicao', 'combinação: URL com senha + token na query + Bearer concatenado + apikey sb_secret no mesmo comando', 'select net.http_post(url:=''https://u:FAKEc1pw@x.example.com/f?token=FAKEc1tok'', headers:=jsonb_build_object(''Authorization'',''Bearer ''||''FAKEc1bear'', ''apikey'',''sb_secret_FAKEc1sb000000''))', 'FAKEc1pw||FAKEc1tok||FAKEc1bear||FAKEc1sb000000', 'MASCARADO', 'net.http_post||x.example.com/f', ''),
('C02/texto', '157-texto', 'texto_livre', 'dois JWTs diferentes no mesmo texto', 'old=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM new=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlMiJ9.RkFLRXNpZ25hdHVyZTJGQUtF', 'yb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ||dWIiOiJmYWtlMiJ9.RkF', 'MASCARADO', '', 'texto'),
('C02/sql', '157-sql', 'definicao', 'dois JWTs diferentes no mesmo texto', 'old=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM new=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlMiJ9.RkFLRXNpZ25hdHVyZTJGQUtF', 'yb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ||dWIiOiJmYWtlMiJ9.RkF', 'MASCARADO', '', ''),
('C03/texto', '157-texto', 'texto_livre', 'return_message com Bearer e apikey', '{"error":"forbidden","sent":{"Authorization":"Bearer FAKEc3bear","apikey":"FAKEc3key"}}', 'FAKEc3bear||FAKEc3key', 'MASCARADO', '"error":"forbidden"', 'texto'),
('C03/sql', '157-sql', 'definicao', 'return_message com Bearer e apikey', '{"error":"forbidden","sent":{"Authorization":"Bearer FAKEc3bear","apikey":"FAKEc3key"}}', 'FAKEc3bear||FAKEc3key', 'MASCARADO', '"error":"forbidden"', ''),
('C04/texto', '157-texto', 'texto_livre', 'mesmo segredo repetido três vezes', 'apikey=FAKEc4rep; retry apikey=FAKEc4rep; final apikey=FAKEc4rep', 'FAKEc4rep', 'MASCARADO', 'retry||final', 'texto'),
('C04/sql', '157-sql', 'definicao', 'mesmo segredo repetido três vezes', 'apikey=FAKEc4rep; retry apikey=FAKEc4rep; final apikey=FAKEc4rep', 'FAKEc4rep', 'MASCARADO', 'retry||final', ''),
('C05/texto', '157-texto', 'texto_livre', 'URL com senha, token na query e fragmento', 'https://svc:FAKEc5pw@h.example.com/p?a=1&access_token=FAKEc5tok#frag', 'FAKEc5pw||FAKEc5tok', 'MASCARADO', 'h.example.com/p||a=1', 'texto'),
('C05/sql', '157-sql', 'definicao', 'URL com senha, token na query e fragmento', 'https://svc:FAKEc5pw@h.example.com/p?a=1&access_token=FAKEc5tok#frag', 'FAKEc5pw||FAKEc5tok', 'MASCARADO', 'h.example.com/p||a=1', ''),
('C06/texto', '157-texto', 'texto_livre', 'JWT + Stripe + AWS na mesma linha de erro', 'ERROR jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlMiJ9.RkFLRXNpZ25hdHVyZTJGQUtF stripe=sk_test_FAKEc6abcdefghijkl aws=AKIAFAKEC6FAKEC61234', 'dWIiOiJmYWtlMiJ9.RkF||FAKEc6abcdefghijkl||AKIAFAKEC6FAKEC61234', 'MASCARADO', 'ERROR', 'texto'),
('C06/sql', '157-sql', 'definicao', 'JWT + Stripe + AWS na mesma linha de erro', 'ERROR jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlMiJ9.RkFLRXNpZ25hdHVyZTJGQUtF stripe=sk_test_FAKEc6abcdefghijkl aws=AKIAFAKEC6FAKEC61234', 'dWIiOiJmYWtlMiJ9.RkF||FAKEc6abcdefghijkl||AKIAFAKEC6FAKEC61234', 'MASCARADO', 'ERROR', ''),
('V01/texto', '157-texto', 'texto_livre', 'AUTHORIZATION: BEARER em maiúsculas', 'AUTHORIZATION: BEARER FAKEv1up', 'FAKEv1up', 'MASCARADO', '', 'texto'),
('V01/sql', '157-sql', 'definicao', 'AUTHORIZATION: BEARER em maiúsculas', 'AUTHORIZATION: BEARER FAKEv1up', 'FAKEv1up', 'MASCARADO', '', ''),
('V02/texto', '157-texto', 'texto_livre', 'ApiKey= com maiúsculas mistas', 'ApiKey=FAKEv2mix', 'FAKEv2mix', 'MASCARADO', '', 'texto'),
('V02/sql', '157-sql', 'definicao', 'ApiKey= com maiúsculas mistas', 'ApiKey=FAKEv2mix', 'FAKEv2mix', 'MASCARADO', '', ''),
('V03/texto', '157-texto', 'texto_livre', 'Password: com inicial maiúscula', 'Password: FAKEv3pw', 'FAKEv3pw', 'MASCARADO', '', 'texto'),
('V03/sql', '157-sql', 'definicao', 'Password: com inicial maiúscula', 'Password: FAKEv3pw', 'FAKEv3pw', 'MASCARADO', '', ''),
('V04/texto', '157-texto', 'texto_livre', 'SB_SECRET_ em maiúsculas (prefixo fora do padrão)', 'SB_SECRET_FAKEv4uppercase', 'FAKEv4uppercase', 'OMITIDO', '', 'texto'),
('V04/sql', '157-sql', 'definicao', 'SB_SECRET_ em maiúsculas (prefixo fora do padrão)', 'SB_SECRET_FAKEv4uppercase', 'FAKEv4uppercase', 'OMITIDO', '', ''),
('V05/texto', '157-texto', 'texto_livre', 'bearer em minúsculas', 'bearer fakev5lower', 'fakev5lower', 'MASCARADO', '', 'texto'),
('V05/sql', '157-sql', 'definicao', 'bearer em minúsculas', 'bearer fakev5lower', 'fakev5lower', 'MASCARADO', '', ''),
('V06/texto', '157-texto', 'texto_livre', 'APIKEY em JSON maiúsculo', '{"APIKEY":"FAKEv6"}', 'FAKEv6', 'MASCARADO', '', 'texto'),
('V06/sql', '157-sql', 'definicao', 'APIKEY em JSON maiúsculo', '{"APIKEY":"FAKEv6"}', 'FAKEv6', 'MASCARADO', '', ''),
('V07/texto', '157-texto', 'texto_livre', 'Sk_Live_ com maiúsculas mistas', 'Sk_Live_FAKEv7mixedcase', 'FAKEv7mixedcase', 'OMITIDO', '', 'texto'),
('V07/sql', '157-sql', 'definicao', 'Sk_Live_ com maiúsculas mistas', 'Sk_Live_FAKEv7mixedcase', 'FAKEv7mixedcase', 'OMITIDO', '', ''),
('V08/texto', '157-texto', 'texto_livre', 'x-API-Key: com maiúsculas mistas', 'x-API-Key: FAKEv8hdr', 'FAKEv8hdr', 'MASCARADO', '', 'texto'),
('V08/sql', '157-sql', 'definicao', 'x-API-Key: com maiúsculas mistas', 'x-API-Key: FAKEv8hdr', 'FAKEv8hdr', 'MASCARADO', '', ''),
('U01/texto', '157-texto', 'texto_livre', 'token dentro de URL codificada (%3F, %3D, %26)', 'https://h.example.com/cb?next=%2Fpay%3Ftoken%3DFAKEu1tok%26x%3D1', 'FAKEu1tok', 'MASCARADO', 'h.example.com/cb', 'texto'),
('U01/sql', '157-sql', 'definicao', 'token dentro de URL codificada (%3F, %3D, %26)', 'https://h.example.com/cb?next=%2Fpay%3Ftoken%3DFAKEu1tok%26x%3D1', 'FAKEu1tok', 'MASCARADO', 'h.example.com/cb', ''),
('U02/texto', '157-texto', 'texto_livre', 'usuário e senha em URL codificada (%3A%2F%2F ... %40)', 'https://h.example.com/r?redirect=https%3A%2F%2Fadmin%3AFAKEu2pw%40h2.example.com%2Fx', 'FAKEu2pw', 'MASCARADO', 'h2.example.com', 'texto'),
('U02/sql', '157-sql', 'definicao', 'usuário e senha em URL codificada (%3A%2F%2F ... %40)', 'https://h.example.com/r?redirect=https%3A%2F%2Fadmin%3AFAKEu2pw%40h2.example.com%2Fx', 'FAKEu2pw', 'MASCARADO', 'h2.example.com', ''),
('U03/texto', '157-texto', 'texto_livre', 'Authorization%3A%20Bearer%20 codificado', 'headers=Authorization%3A%20Bearer%20FAKEu3tok', 'FAKEu3tok', 'MASCARADO', 'headers=', 'texto'),
('U03/sql', '157-sql', 'definicao', 'Authorization%3A%20Bearer%20 codificado', 'headers=Authorization%3A%20Bearer%20FAKEu3tok', 'FAKEu3tok', 'MASCARADO', 'headers=', ''),
('U04/texto', '157-texto', 'texto_livre', 'nome do parâmetro codificado (api%5Fkey)', 'https://h.example.com/x?api%5Fkey=FAKEu4', 'FAKEu4', 'MASCARADO', 'h.example.com/x', 'texto'),
('U04/sql', '157-sql', 'definicao', 'nome do parâmetro codificado (api%5Fkey)', 'https://h.example.com/x?api%5Fkey=FAKEu4', 'FAKEu4', 'MASCARADO', 'h.example.com/x', ''),
('U05/texto', '157-texto', 'texto_livre', 'JSON codificado (%22apikey%22%3A%22...%22)', 'q=%7B%22apikey%22%3A%22FAKEu5%22%7D', 'FAKEu5', 'MASCARADO', 'q=%7B', 'texto'),
('U05/sql', '157-sql', 'definicao', 'JSON codificado (%22apikey%22%3A%22...%22)', 'q=%7B%22apikey%22%3A%22FAKEu5%22%7D', 'FAKEu5', 'MASCARADO', 'q=%7B', ''),
('U06/texto', '157-texto', 'texto_livre', 'separador codificado em minúsculas (%3d)', 'https://h.example.com/x?state=1&token%3dFAKEu6lower', 'FAKEu6lower', 'MASCARADO', 'state=1', 'texto'),
('U06/sql', '157-sql', 'definicao', 'separador codificado em minúsculas (%3d)', 'https://h.example.com/x?state=1&token%3dFAKEu6lower', 'FAKEu6lower', 'MASCARADO', 'state=1', ''),
('U07/texto', '157-texto', 'texto_livre', 'Bearer com + (formulário codificado)', 'Authorization=Bearer+FAKEu7plus', 'FAKEu7plus', 'MASCARADO', '', 'texto'),
('U07/sql', '157-sql', 'definicao', 'Bearer com + (formulário codificado)', 'Authorization=Bearer+FAKEu7plus', 'FAKEu7plus', 'MASCARADO', '', ''),
('W01/texto', '157-texto', 'texto_livre', 'Slack webhook (segredo no caminho)', 'https://hooks.slack.com/services/T0FAKE/B0FAKE/FAKEslackPathSecret', 'T0FAKE||FAKEslackPathSecret', 'MASCARADO', 'hooks.slack.com/services/', 'texto'),
('W01/sql', '157-sql', 'definicao', 'Slack webhook (segredo no caminho)', 'https://hooks.slack.com/services/T0FAKE/B0FAKE/FAKEslackPathSecret', 'T0FAKE||FAKEslackPathSecret', 'MASCARADO', 'hooks.slack.com/services/', ''),
('W02/texto', '157-texto', 'texto_livre', 'Discord webhook (segredo no caminho)', 'https://discord.com/api/webhooks/123456/FAKEdiscordTok', 'FAKEdiscordTok', 'MASCARADO', 'discord.com/api/webhooks/', 'texto'),
('W02/sql', '157-sql', 'definicao', 'Discord webhook (segredo no caminho)', 'https://discord.com/api/webhooks/123456/FAKEdiscordTok', 'FAKEdiscordTok', 'MASCARADO', 'discord.com/api/webhooks/', ''),
('W03/texto', '157-texto', 'texto_livre', 'Telegram bot (token no caminho)', 'https://api.telegram.org/bot123456:FAKEtgTok/sendMessage', 'FAKEtgTok', 'MASCARADO', 'api.telegram.org/bot', 'texto'),
('W03/sql', '157-sql', 'definicao', 'Telegram bot (token no caminho)', 'https://api.telegram.org/bot123456:FAKEtgTok/sendMessage', 'FAKEtgTok', 'MASCARADO', 'api.telegram.org/bot', ''),
('W04/texto', '157-texto', 'texto_livre', 'OpenAI sk-proj-', 'key sk-proj-FAKEFAKEFAKEFAKEFAKE1234', 'FAKEFAKEFAKEFAKEFAKE1234', 'MASCARADO', 'key', 'texto'),
('W04/sql', '157-sql', 'definicao', 'OpenAI sk-proj-', 'key sk-proj-FAKEFAKEFAKEFAKEFAKE1234', 'FAKEFAKEFAKEFAKEFAKE1234', 'MASCARADO', 'key', ''),
('W05/texto', '157-texto', 'texto_livre', 'Anthropic sk-ant-', 'sk-ant-api03-FAKEFAKEFAKEFAKEFAKE', 'FAKEFAKEFAKEFAKEFAKE', 'MASCARADO', '', 'texto'),
('W05/sql', '157-sql', 'definicao', 'Anthropic sk-ant-', 'sk-ant-api03-FAKEFAKEFAKEFAKEFAKE', 'FAKEFAKEFAKEFAKEFAKE', 'MASCARADO', '', ''),
('W06/texto', '157-texto', 'texto_livre', 'Resend re_', 'send re_FAKE1234567890abcdef ok', 'FAKE1234567890abcdef', 'MASCARADO', 'send||ok', 'texto'),
('W06/sql', '157-sql', 'definicao', 'Resend re_', 'send re_FAKE1234567890abcdef ok', 'FAKE1234567890abcdef', 'MASCARADO', 'send||ok', ''),
('Q01/texto', '157-texto', 'texto_livre', 'palavra com ''key'' sem separador', 'keyboard layout updated', '', 'INALTERADO', '', 'texto'),
('Q01/sql', '157-sql', 'definicao', 'palavra com ''key'' sem separador', 'keyboard layout updated', '', 'INALTERADO', '', ''),
('Q02/texto', '157-texto', 'texto_livre', 'palavra ''tokens'' em texto', 'tokens processados 12', '', 'INALTERADO', '', 'texto'),
('Q02/sql', '157-sql', 'definicao', 'palavra ''tokens'' em texto', 'tokens processados 12', '', 'INALTERADO', '', ''),
('Q03/texto', '157-texto', 'texto_livre', '''password'' em frase', 'password reset email sent to guest', '', 'INALTERADO', '', 'texto'),
('Q03/sql', '157-sql', 'definicao', '''password'' em frase', 'password reset email sent to guest', '', 'INALTERADO', '', ''),
('Q04/texto', '157-texto', 'texto_livre', 'caminho com ''keys''', '/rest/v1/rpc/get_api_keys_count', '', 'INALTERADO', '', 'texto'),
('Q04/sql', '157-sql', 'definicao', 'caminho com ''keys''', '/rest/v1/rpc/get_api_keys_count', '', 'INALTERADO', '', ''),
('Q05/texto', '157-texto', 'texto_livre', 'nome longo de função sem dígito (>40 caracteres)', 'select public.reconcile_superseded_stays_and_postponed_checkouts_for_all()', '', 'INALTERADO', '', 'texto'),
('Q05/sql', '157-sql', 'definicao', 'nome longo de função sem dígito (>40 caracteres)', 'select public.reconcile_superseded_stays_and_postponed_checkouts_for_all()', '', 'INALTERADO', '', ''),
('Q06/texto', '157-texto', 'texto_livre', '''sk-'' no meio de palavra', 'risk-assessment-report', '', 'INALTERADO', '', 'texto'),
('Q06/sql', '157-sql', 'definicao', '''sk-'' no meio de palavra', 'risk-assessment-report', '', 'INALTERADO', '', ''),
('Q07/texto', '157-texto', 'texto_livre', '''re_'' no meio de identificador', 'ignore_conflicts_on_insert_or_update', '', 'INALTERADO', '', 'texto'),
('Q07/sql', '157-sql', 'definicao', '''re_'' no meio de identificador', 'ignore_conflicts_on_insert_or_update', '', 'INALTERADO', '', ''),
('Q08/texto', '157-texto', 'texto_livre', '''eyJ'' curto em prosa', 'prefixo eyJ indica JSON', '', 'INALTERADO', '', 'texto'),
('Q08/sql', '157-sql', 'definicao', '''eyJ'' curto em prosa', 'prefixo eyJ indica JSON', '', 'INALTERADO', '', ''),
('Q09/texto', '157-texto', 'texto_livre', 'prefixo parecido com sb_', 'sb_temp_table', '', 'INALTERADO', '', 'texto'),
('Q09/sql', '157-sql', 'definicao', 'prefixo parecido com sb_', 'sb_temp_table', '', 'INALTERADO', '', ''),
('Q10/texto', '157-texto', 'texto_livre', 'pk_ que não é chave Stripe', 'pk_id = 42', '', 'INALTERADO', '', 'texto'),
('Q10/sql', '157-sql', 'definicao', 'pk_ que não é chave Stripe', 'pk_id = 42', '', 'INALTERADO', '', ''),
('Q11/texto', '157-texto', 'texto_livre', 'AKIA em minúsculas (não é chave AWS)', 'akiafakefakefake1234', '', 'INALTERADO', '', 'texto'),
('Q11/sql', '157-sql', 'definicao', 'AKIA em minúsculas (não é chave AWS)', 'akiafakefakefake1234', '', 'INALTERADO', '', ''),
('Q12/texto', '157-texto', 'texto_livre', 'sk- curto', 'sk-short', '', 'INALTERADO', '', 'texto'),
('Q12/sql', '157-sql', 'definicao', 'sk- curto', 'sk-short', '', 'INALTERADO', '', ''),
('Q13/texto', '157-texto', 'texto_livre', 'métrica com sinal de igual', 'status=succeeded duration=1532ms', '', 'INALTERADO', '', 'texto'),
('Q13/sql', '157-sql', 'definicao', 'métrica com sinal de igual', 'status=succeeded duration=1532ms', '', 'INALTERADO', '', ''),
('Q14/texto', '157-texto', 'texto_livre', 'URL de função Supabase sem segredo', 'https://abcd.supabase.co/functions/v1/auto-checkout-scan', '', 'INALTERADO', '', 'texto'),
('Q14/sql', '157-sql', 'definicao', 'URL de função Supabase sem segredo', 'https://abcd.supabase.co/functions/v1/auto-checkout-scan', '', 'INALTERADO', '', ''),
('Q15/texto', '157-texto', 'texto_livre', 'data e hora ISO', 'timestamp 2026-12-07T20:25:38Z', '', 'INALTERADO', '', 'texto'),
('Q15/sql', '157-sql', 'definicao', 'data e hora ISO', 'timestamp 2026-12-07T20:25:38Z', '', 'INALTERADO', '', ''),
('Q16/texto', '157-texto', 'texto_livre', 'concatenação de objetos JSON inofensivos', 'jsonb_build_object(''Content-Type'',''application/json'') || jsonb_build_object(''x-run'',''1'')', '', 'INALTERADO', '', 'texto'),
('Q16/sql', '157-sql', 'definicao', 'concatenação de objetos JSON inofensivos', 'jsonb_build_object(''Content-Type'',''application/json'') || jsonb_build_object(''x-run'',''1'')', '', 'INALTERADO', '', ''),
('F01/texto', '157-texto', 'texto_livre', 'falso positivo aceito: ''basic'' em prosa', 'basic plan activated', '', 'MASCARADO', 'activated', 'texto'),
('F01/sql', '157-sql', 'definicao', 'falso positivo aceito: ''basic'' em prosa', 'basic plan activated', '', 'MASCARADO', 'activated', ''),
('F02/texto', '157-texto', 'texto_livre', 'falso positivo aceito: nome com ''key'' e separador', 'monkey=banana', '', 'MASCARADO', 'monkey=', 'texto'),
('F02/sql', '157-sql', 'definicao', 'falso positivo aceito: nome com ''key'' e separador', 'monkey=banana', '', 'INALTERADO', 'monkey=', ''),
('F03/texto', '157-texto', 'texto_livre', 'falso positivo aceito: ''author'' contém ''auth''', 'author_id=42', '', 'MASCARADO', 'author_id=', 'texto'),
('F03/sql', '157-sql', 'definicao', 'falso positivo aceito: ''author'' contém ''auth''', 'author_id=42', '', 'INALTERADO', 'author_id=', ''),
('F04/texto', '157-texto', 'texto_livre', 'falso positivo aceito: UUID sem hífens (32 hex)', 'id a1b2c3d4e5f60718293a4b5c6d7e8f90', '', 'MASCARADO', 'id', 'texto'),
('F04/sql', '157-sql', 'definicao', 'falso positivo aceito: UUID sem hífens (32 hex)', 'id a1b2c3d4e5f60718293a4b5c6d7e8f90', '', 'MASCARADO', 'id', ''),
('F05/texto', '157-texto', 'texto_livre', 'falso positivo aceito: Bearer concatenado com Vault perde só o literal ''Bearer ''', 'jsonb_build_object(''Authorization'', ''Bearer '' || (select decrypted_secret from vault.decrypted_secrets where name = ''service_key''))', '', 'MASCARADO', 'vault.decrypted_secrets||''service_key''', 'texto'),
('F05/sql', '157-sql', 'definicao', 'falso positivo aceito: Bearer concatenado com Vault perde só o literal ''Bearer ''', 'jsonb_build_object(''Authorization'', ''Bearer '' || (select decrypted_secret from vault.decrypted_secrets where name = ''service_key''))', '', 'MASCARADO', 'vault.decrypted_secrets||''service_key''', ''),
('F06/texto', '157-texto', 'texto_livre', 'falso positivo aceito: identificador longo com dígito', 'public.reconcile_superseded_stays_v2_and_postponed_checkouts', '', 'MASCARADO', 'public.', 'texto'),
('F06/sql', '157-sql', 'definicao', 'falso positivo aceito: identificador longo com dígito', 'public.reconcile_superseded_stays_v2_and_postponed_checkouts', '', 'INALTERADO', 'public.', ''),
('E01/texto', '157-texto', 'texto_livre', 'limitação: segredo curto sem nome nem prefixo', 'valor X9fAkE7q', '', 'INALTERADO', '', 'texto'),
('E01/sql', '157-sql', 'definicao', 'limitação: segredo curto sem nome nem prefixo', 'valor X9fAkE7q', '', 'INALTERADO', '', ''),
('E02/texto', '157-texto', 'texto_livre', 'limitação: sequência longa sem dígito (40+)', 'QUJDREVGRhSktMTUPUFFSURVVldYWVphYmNkZWZnaGlqaxtABCDEFGHIJ', '', 'INALTERADO', '', 'texto'),
('E02/sql', '157-sql', 'definicao', 'limitação: sequência longa sem dígito (40+)', 'QUJDREVGRhSktMTUPUFFSURVVldYWVphYmNkZWZnaGlqaxtABCDEFGHIJ', '', 'INALTERADO', '', ''),
('K01/texto', '157-texto', 'texto_livre', 'nome com _ codificado (%5F) e parâmetro seguinte', 'https://h.example.com/x?client%5Fsecret=FAKEk01&lang=pt', 'FAKEk01', 'MASCARADO', 'client%5Fsecret||&lang=pt', 'texto'),
('K01/sql', '157-sql', 'definicao', 'nome com _ codificado (%5F) e parâmetro seguinte', 'https://h.example.com/x?client%5Fsecret=FAKEk01&lang=pt', 'FAKEk01', 'MASCARADO', 'client%5Fsecret||&lang=pt', ''),
('K02/texto', '157-texto', 'texto_livre', 'nome com _ codificado em minúsculas (%5f)', 'https://h.example.com/x?api%5fkey=FAKEk02', 'FAKEk02', 'MASCARADO', 'api%5fkey', 'texto'),
('K02/sql', '157-sql', 'definicao', 'nome com _ codificado em minúsculas (%5f)', 'https://h.example.com/x?api%5fkey=FAKEk02', 'FAKEk02', 'MASCARADO', 'api%5fkey', ''),
('K03/texto', '157-texto', 'texto_livre', 'token em URL aninhada (%3F, %3D, %26) preservando o parâmetro seguinte', 'next=%2Fcb%3Ftoken%3DFAKEk03%26lang%3Dpt', 'FAKEk03', 'MASCARADO', 'next=%2Fcb%3Ftoken%3D||%26lang%3Dpt', 'texto'),
('K03/sql', '157-sql', 'definicao', 'token em URL aninhada (%3F, %3D, %26) preservando o parâmetro seguinte', 'next=%2Fcb%3Ftoken%3DFAKEk03%26lang%3Dpt', 'FAKEk03', 'MASCARADO', 'next=%2Fcb%3Ftoken%3D||%26lang%3Dpt', ''),
('K04/texto', '157-texto', 'texto_livre', 'JSON codificado com apikey, hex em minúsculas (%7b %22 %3a)', 'q=%7b%22apikey%22%3a%22FAKEk04%22%7d', 'FAKEk04', 'MASCARADO', 'q=%7b%22apikey%22%3a||%7d', 'texto'),
('K04/sql', '157-sql', 'definicao', 'JSON codificado com apikey, hex em minúsculas (%7b %22 %3a)', 'q=%7b%22apikey%22%3a%22FAKEk04%22%7d', 'FAKEk04', 'MASCARADO', 'q=%7b%22apikey%22%3a||%7d', ''),
('K05/texto', '157-texto', 'texto_livre', 'JSON codificado com authorization e Bearer%20', 'h=%7B%22authorization%22%3A%22Bearer%20FAKEk05%22%7D', 'FAKEk05', 'MASCARADO', 'authorization||%7D', 'texto'),
('K05/sql', '157-sql', 'definicao', 'JSON codificado com authorization e Bearer%20', 'h=%7B%22authorization%22%3A%22Bearer%20FAKEk05%22%7D', 'FAKEk05', 'MASCARADO', 'authorization||%7D', ''),
('K06/texto', '157-texto', 'texto_livre', 'JSON codificado com token e outro campo depois', '%7B%22token%22%3A%22FAKEk06%22%2C%22x%22%3A%221%22%7D', 'FAKEk06', 'MASCARADO', '%22token%22%3A||%2C%22x%22%3A%221%22%7D', 'texto'),
('K06/sql', '157-sql', 'definicao', 'JSON codificado com token e outro campo depois', '%7B%22token%22%3A%22FAKEk06%22%2C%22x%22%3A%221%22%7D', 'FAKEk06', 'MASCARADO', '%22token%22%3A||%2C%22x%22%3A%221%22%7D', ''),
('K07/texto', '157-texto', 'texto_livre', 'JSON codificado com SECRET em maiúsculas', '%7B%22SECRET%22%3A%22FAKEk07%22%7D', 'FAKEk07', 'MASCARADO', '%22SECRET%22%3A', 'texto'),
('K07/sql', '157-sql', 'definicao', 'JSON codificado com SECRET em maiúsculas', '%7B%22SECRET%22%3A%22FAKEk07%22%7D', 'FAKEk07', 'MASCARADO', '%22SECRET%22%3A', ''),
('K08/texto', '157-texto', 'texto_livre', 'JSON codificado com maiúsculas e minúsculas misturadas (%7b ... %3A ... %7D)', '%7b%22ApiKey%22%3A%22FAKEk08%22%7D', 'FAKEk08', 'MASCARADO', 'ApiKey', 'texto'),
('K08/sql', '157-sql', 'definicao', 'JSON codificado com maiúsculas e minúsculas misturadas (%7b ... %3A ... %7D)', '%7b%22ApiKey%22%3A%22FAKEk08%22%7D', 'FAKEk08', 'MASCARADO', 'ApiKey', ''),
('K09/texto', '157-texto', 'texto_livre', 'token em URL aninhada com codificação dupla (%253D)', 'r=https%253A%252F%252Fh.example.com%252Fcb%253Ftoken%253DFAKEk09', 'FAKEk09', 'MASCARADO', 'h.example.com', 'texto'),
('K09/sql', '157-sql', 'definicao', 'token em URL aninhada com codificação dupla (%253D)', 'r=https%253A%252F%252Fh.example.com%252Fcb%253Ftoken%253DFAKEk09', 'FAKEk09', 'MASCARADO', 'h.example.com', ''),
('K10/texto', '157-texto', 'texto_livre', 'usuário e senha em URL aninhada com codificação dupla (%253A ... %2540)', 'r=https%253A%252F%252Fadm%253AFAKEk10%2540h.example.com%252Fx', 'FAKEk10', 'MASCARADO', 'h.example.com', 'texto'),
('K10/sql', '157-sql', 'definicao', 'usuário e senha em URL aninhada com codificação dupla (%253A ... %2540)', 'r=https%253A%252F%252Fadm%253AFAKEk10%2540h.example.com%252Fx', 'FAKEk10', 'MASCARADO', 'h.example.com', ''),
('K11/texto', '157-texto', 'texto_livre', 'nome sensível partido por letra codificada (to%6Ben): máscara não reconhece, detector residual omite', 'x=to%6Ben%3DFAKEk11', 'FAKEk11', 'OMITIDO', '', 'texto'),
('K11/sql', '157-sql', 'definicao', 'nome sensível partido por letra codificada (to%6Ben): máscara não reconhece, detector residual omite', 'x=to%6Ben%3DFAKEk11', 'FAKEk11', 'OMITIDO', '', ''),
('K12/texto', '157-texto', 'texto_livre', 'nome sensível inteiro codificado (%61%70%69%6B%65%79): detector residual omite', '%61%70%69%6B%65%79%3DFAKEk12', 'FAKEk12', 'OMITIDO', '', 'texto'),
('K12/sql', '157-sql', 'definicao', 'nome sensível inteiro codificado (%61%70%69%6B%65%79): detector residual omite', '%61%70%69%6B%65%79%3DFAKEk12', 'FAKEk12', 'OMITIDO', '', ''),
('K13/texto', '157-texto', 'texto_livre', 'separador e espaço codificados (apikey%3A%20valor)', 'apikey%3A%20FAKEk13', 'FAKEk13', 'MASCARADO', 'apikey%3A', 'texto'),
('K13/sql', '157-sql', 'definicao', 'separador e espaço codificados (apikey%3A%20valor)', 'apikey%3A%20FAKEk13', 'FAKEk13', 'MASCARADO', 'apikey%3A', ''),
('K14/texto', '157-texto', 'texto_livre', '_ codificado com separador de codificação dupla (api%5Fkey%253D)', 'api%5Fkey%253DFAKEk14', 'FAKEk14', 'MASCARADO', 'api%5Fkey%253D', 'texto'),
('K14/sql', '157-sql', 'definicao', '_ codificado com separador de codificação dupla (api%5Fkey%253D)', 'api%5Fkey%253DFAKEk14', 'FAKEk14', 'MASCARADO', 'api%5Fkey%253D', ''),
('K15/texto', '157-texto', 'texto_livre', 'password em query aninhada entre outros parâmetros', 'cb=%3Fuser%3Da%26password%3DFAKEk15%26lang%3Dpt', 'FAKEk15', 'MASCARADO', 'user%3Da||%26lang%3Dpt', 'texto'),
('K15/sql', '157-sql', 'definicao', 'password em query aninhada entre outros parâmetros', 'cb=%3Fuser%3Da%26password%3DFAKEk15%26lang%3Dpt', 'FAKEk15', 'MASCARADO', 'user%3Da||%26lang%3Dpt', ''),
('K16/texto', '157-texto', 'texto_livre', 'Bearer com %2B dentro do token', 'Authorization: Bearer abc%2BFAKEk16', 'FAKEk16', 'MASCARADO', '', 'texto'),
('K16/sql', '157-sql', 'definicao', 'Bearer com %2B dentro do token', 'Authorization: Bearer abc%2BFAKEk16', 'FAKEk16', 'MASCARADO', '', ''),
('K17/texto', '157-texto', 'texto_livre', 'legítimo: acento codificado em UTF-8 (%C3%A9)', 'https://h.example.com/x?q=caf%C3%A9&lang=pt', '', 'INALTERADO', '', 'texto'),
('K17/sql', '157-sql', 'definicao', 'legítimo: acento codificado em UTF-8 (%C3%A9)', 'https://h.example.com/x?q=caf%C3%A9&lang=pt', '', 'INALTERADO', '', ''),
('K18/texto', '157-texto', 'texto_livre', 'legítimo: caminho e query aninhados sem nome sensível', 'next=%2Fdashboard%3Ftab%3Dreservas', '', 'INALTERADO', '', 'texto'),
('K18/sql', '157-sql', 'definicao', 'legítimo: caminho e query aninhados sem nome sensível', 'next=%2Fdashboard%3Ftab%3Dreservas', '', 'INALTERADO', '', ''),
('K19/texto', '157-texto', 'texto_livre', 'legítimo: JSON codificado sem nome sensível', 'q=%7B%22kind%22%3A%22checkout%22%7D', '', 'INALTERADO', '', 'texto'),
('K19/sql', '157-sql', 'definicao', 'legítimo: JSON codificado sem nome sensível', 'q=%7B%22kind%22%3A%22checkout%22%7D', '', 'INALTERADO', '', ''),
('K20/texto', '157-texto', 'texto_livre', 'legítimo: texto codificado com vírgula e %25', 'msg=sucesso%20total%2C%20100%25', '', 'INALTERADO', '', 'texto'),
('K20/sql', '157-sql', 'definicao', 'legítimo: texto codificado com vírgula e %25', 'msg=sucesso%20total%2C%20100%25', '', 'INALTERADO', '', ''),
('K21/texto', '157-texto', 'texto_livre', 'legítimo: nome com ''key'' codificado sem separador', 'name=monkey%5Fpatch', '', 'INALTERADO', '', 'texto'),
('K21/sql', '157-sql', 'definicao', 'legítimo: nome com ''key'' codificado sem separador', 'name=monkey%5Fpatch', '', 'INALTERADO', '', ''),
('K22/texto', '157-texto', 'texto_livre', 'legítimo: padrões de LIKE e formato de data no comando', 'select to_char(now(), ''YYYY-MM-DD'') where jobname like ''%ops-push%''', '', 'INALTERADO', '', 'texto'),
('K22/sql', '157-sql', 'definicao', 'legítimo: padrões de LIKE e formato de data no comando', 'select to_char(now(), ''YYYY-MM-DD'') where jobname like ''%ops-push%''', '', 'INALTERADO', '', ''),
('K23/texto', '157-texto', 'texto_livre', 'legítimo: caminho codificado contendo ''keys'' sem separador', 'path=%2Fapi%2Fkeys%2Flist', '', 'INALTERADO', '', 'texto'),
('K23/sql', '157-sql', 'definicao', 'legítimo: caminho codificado contendo ''keys'' sem separador', 'path=%2Fapi%2Fkeys%2Flist', '', 'INALTERADO', '', ''),
('K24/texto', '157-texto', 'texto_livre', 'aspas codificadas sem fechamento: máscara não reconhece, detector residual omite', 'auth%3D%22FAKEk24', 'FAKEk24', 'OMITIDO', '', 'texto'),
('K24/sql', '157-sql', 'definicao', 'aspas codificadas sem fechamento: máscara não reconhece, detector residual omite', 'auth%3D%22FAKEk24', 'FAKEk24', 'OMITIDO', '', ''),
('K25/texto', '157-texto', 'texto_livre', 'Bearer com espaço de codificação dupla (%2520)', 'Bearer%2520FAKEk25', 'FAKEk25', 'MASCARADO', '', 'texto'),
('K25/sql', '157-sql', 'definicao', 'Bearer com espaço de codificação dupla (%2520)', 'Bearer%2520FAKEk25', 'FAKEk25', 'MASCARADO', '', ''),
('R01/texto', '157-texto', 'texto_livre', E'referência \\1 em M1 (URL com credencial) preservada nos dois modos', 'postgresql://u:FAKEr01@db.example.com/x', 'FAKEr01', 'MASCARADO', 'postgresql://[omitido]@db.example.com/x', 'texto'),
('R01/sql', '157-sql', 'definicao', E'referência \\1 em M1 (URL com credencial) preservada nos dois modos', 'postgresql://u:FAKEr01@db.example.com/x', 'FAKEr01', 'MASCARADO', 'postgresql://[omitido]@db.example.com/x', ''),
('R02/texto', '157-texto', 'texto_livre', E'referências \\1 e \\5 em M1b (URL codificada)', 'r=https%3A%2F%2Fu%3AFAKEr02%40h.example.com', 'FAKEr02', 'MASCARADO', 'r=https%3A%2F%2F[omitido]%40h.example.com', 'texto'),
('R02/sql', '157-sql', 'definicao', E'referências \\1 e \\5 em M1b (URL codificada)', 'r=https%3A%2F%2Fu%3AFAKEr02%40h.example.com', 'FAKEr02', 'MASCARADO', 'r=https%3A%2F%2F[omitido]%40h.example.com', ''),
('R03/texto', '157-texto', 'texto_livre', E'referências \\1 e \\5 em M1b (codificação dupla)', 'r=https%253A%252F%252Fu%253AFAKEr03%2540h.example.com', 'FAKEr03', 'MASCARADO', 'r=https%253A%252F%252F[omitido]%2540h.example.com', 'texto'),
('R03/sql', '157-sql', 'definicao', E'referências \\1 e \\5 em M1b (codificação dupla)', 'r=https%253A%252F%252Fu%253AFAKEr03%2540h.example.com', 'FAKEr03', 'MASCARADO', 'r=https%253A%252F%252F[omitido]%2540h.example.com', ''),
('R04/texto', '157-texto', 'texto_livre', E'referência \\1 em M3c (webhook)', 'https://hooks.slack.com/services/T0/B0/FAKEr04', 'FAKEr04', 'MASCARADO', 'https://hooks.slack.com/services/[omitido]', 'texto'),
('R04/sql', '157-sql', 'definicao', E'referência \\1 em M3c (webhook)', 'https://hooks.slack.com/services/T0/B0/FAKEr04', 'FAKEr04', 'MASCARADO', 'https://hooks.slack.com/services/[omitido]', ''),
('R05/texto', '157-texto', 'texto_livre', E'referência \\1 em M4 (Bearer)', 'Authorization: Bearer FAKEr05', 'FAKEr05', 'MASCARADO', 'Bearer [omitido]', 'texto'),
('R05/sql', '157-sql', 'definicao', E'referência \\1 em M4 (Bearer)', 'Authorization: Bearer FAKEr05', 'FAKEr05', 'MASCARADO', 'Bearer [omitido]', ''),
('R06/texto', '157-texto', 'texto_livre', E'referências \\1 e \\2 em M5 (query string)', 'https://h.example.com/x?api_key=FAKEr06&lang=pt', 'FAKEr06', 'MASCARADO', 'https://h.example.com/x?api_key=[omitido]&lang=pt', 'texto'),
('R06/sql', '157-sql', 'definicao', E'referências \\1 e \\2 em M5 (query string)', 'https://h.example.com/x?api_key=FAKEr06&lang=pt', 'FAKEr06', 'MASCARADO', 'https://h.example.com/x?api_key=[omitido]&lang=pt', ''),
('R07/texto', '157-texto', 'texto_livre', E'referências \\1 e \\2 em M5e (separador codificado)', 'next=%2Fcb%3Ftoken%3DFAKEr07%26lang%3Dpt', 'FAKEr07', 'MASCARADO', 'next=%2Fcb%3Ftoken%3D[omitido]%26lang%3Dpt', 'texto'),
('R07/sql', '157-sql', 'definicao', E'referências \\1 e \\2 em M5e (separador codificado)', 'next=%2Fcb%3Ftoken%3DFAKEr07%26lang%3Dpt', 'FAKEr07', 'MASCARADO', 'next=%2Fcb%3Ftoken%3D[omitido]%26lang%3Dpt', ''),
('R08/texto', '157-texto', 'texto_livre', E'referência \\1 em M5b (jsonb_build_object)', 'jsonb_build_object(''apikey'', ''FAKEr08'', ''x'', 1)', 'FAKEr08', 'MASCARADO', 'jsonb_build_object(''apikey'', ''[omitido]'', ''x'', 1)', 'texto'),
('R08/sql', '157-sql', 'definicao', E'referência \\1 em M5b (jsonb_build_object)', 'jsonb_build_object(''apikey'', ''FAKEr08'', ''x'', 1)', 'FAKEr08', 'MASCARADO', 'jsonb_build_object(''apikey'', ''[omitido]'', ''x'', 1)', ''),
('R09/texto', '157-texto', 'texto_livre', 'referências em M5 com := e literal entre aspas', 'v_secret := ''FAKEr09'';', 'FAKEr09', 'MASCARADO', 'v_secret := [omitido];', 'texto'),
('R09/sql', '157-sql', 'definicao', 'referências em M5 com := e literal entre aspas', 'v_secret := ''FAKEr09'';', 'FAKEr09', 'MASCARADO', 'v_secret := [omitido];', ''),
('R10/texto', '157-texto', 'texto_livre', E'referência \\1 em M4 (Basic)', 'Authorization: Basic RkFLRXIxMA==', 'RkFLRXIxMA', 'MASCARADO', 'Basic [omitido]', 'texto'),
('R10/sql', '157-sql', 'definicao', E'referência \\1 em M4 (Basic)', 'Authorization: Basic RkFLRXIxMA==', 'RkFLRXIxMA', 'MASCARADO', 'Basic [omitido]', ''),
('D01/texto', '157-texto', 'texto_livre', 'definição de função com apikey literal no cabeçalho', 'perform net.http_post(url := ''https://x.example.com/f'', headers := jsonb_build_object(''apikey'', ''FAKEd01''));', 'FAKEd01', 'MASCARADO', 'perform net.http_post(url := ''https://x.example.com/f'', headers := jsonb_build_object(''apikey'', ''[omitido]''));', 'texto'),
('D01/sql', '157-sql', 'definicao', 'definição de função com apikey literal no cabeçalho', 'perform net.http_post(url := ''https://x.example.com/f'', headers := jsonb_build_object(''apikey'', ''FAKEd01''));', 'FAKEd01', 'MASCARADO', 'perform net.http_post(url := ''https://x.example.com/f'', headers := jsonb_build_object(''apikey'', ''[omitido]''));', ''),
('D02/texto', '157-texto', 'texto_livre', 'definição legítima de guarda (permissão e erro)', 'if not has_member_permission(v_owner, auth.uid(), ''operation_edit'') then raise exception ''sem permissão'' using errcode = ''42501''; end if;', '', 'INALTERADO', '', 'texto'),
('D02/sql', '157-sql', 'definicao', 'definição legítima de guarda (permissão e erro)', 'if not has_member_permission(v_owner, auth.uid(), ''operation_edit'') then raise exception ''sem permissão'' using errcode = ''42501''; end if;', '', 'INALTERADO', '', ''),
('D03/texto', '157-texto', 'texto_livre', 'falso positivo aceito: variável v_token recebe função', 'v_token := gen_random_uuid()::text;', '', 'MASCARADO', 'v_token := ||)::text;', 'texto'),
('D03/sql', '157-sql', 'definicao', 'falso positivo aceito: variável v_token recebe função', 'v_token := gen_random_uuid()::text;', '', 'INALTERADO', 'v_token := ||)::text;', ''),
('D04/texto', '157-texto', 'texto_livre', 'definição de função com senha em conninfo', 'perform dblink_connect(''host=db.example.com user=app password=FAKEd04'');', 'FAKEd04', 'MASCARADO', 'host=db.example.com user=app', 'texto'),
('D04/sql', '157-sql', 'definicao', 'definição de função com senha em conninfo', 'perform dblink_connect(''host=db.example.com user=app password=FAKEd04'');', 'FAKEd04', 'MASCARADO', 'host=db.example.com user=app', ''),
('D05/texto', '157-texto', 'texto_livre', 'definição legítima com RAISE e format', 'raise notice ''chegada % em %'', v_id, v_data;', '', 'INALTERADO', '', 'texto'),
('D05/sql', '157-sql', 'definicao', 'definição legítima com RAISE e format', 'raise notice ''chegada % em %'', v_id, v_data;', '', 'INALTERADO', '', ''),
('D06/texto', '157-texto', 'texto_livre', 'definição legítima com LIKE', 'where jobname like ''%auto-checkout%'' and status = ''failed''', '', 'INALTERADO', '', 'texto'),
('D06/sql', '157-sql', 'definicao', 'definição legítima com LIKE', 'where jobname like ''%auto-checkout%'' and status = ''failed''', '', 'INALTERADO', '', ''),
('D07/texto', '157-texto', 'texto_livre', 'expressão de política legítima', '(user_can_access_property(property_id) AND has_member_permission(owner_id, auth.uid(), ''operation_edit''::member_permission))', '', 'INALTERADO', '', 'texto'),
('D07/sql', '157-sql', 'definicao', 'expressão de política legítima', '(user_can_access_property(property_id) AND has_member_permission(owner_id, auth.uid(), ''operation_edit''::member_permission))', '', 'INALTERADO', '', ''),
('D08/texto', '157-texto', 'texto_livre', 'expressão de política comparando cabeçalho com literal secreto (formato pg_get_expr)', '((current_setting(''request.headers''::text, true))::json ->> ''x-api-key''::text) = ''FAKEd08''::text', 'FAKEd08', 'MASCARADO', '->> ''x-api-key''::text)', 'texto'),
('D08/sql', '157-sql', 'definicao', 'expressão de política comparando cabeçalho com literal secreto (formato pg_get_expr)', '((current_setting(''request.headers''::text, true))::json ->> ''x-api-key''::text) = ''FAKEd08''::text', 'FAKEd08', 'MASCARADO', '->> ''x-api-key''::text)', ''),
('D09/texto', '157-texto', 'texto_livre', 'definição de gatilho com webhook no argumento', 'CREATE TRIGGER t AFTER UPDATE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.notify_hook(''https://hooks.slack.com/services/T0/B0/FAKEd09'')', 'FAKEd09', 'MASCARADO', 'EXECUTE FUNCTION public.notify_hook(''https://hooks.slack.com/services/', 'texto'),
('D09/sql', '157-sql', 'definicao', 'definição de gatilho com webhook no argumento', 'CREATE TRIGGER t AFTER UPDATE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.notify_hook(''https://hooks.slack.com/services/T0/B0/FAKEd09'')', 'FAKEd09', 'MASCARADO', 'EXECUTE FUNCTION public.notify_hook(''https://hooks.slack.com/services/', ''),
('D10/texto', '157-texto', 'texto_livre', 'valor padrão de coluna com chave Stripe', '''sk_live_FAKEd10abcdefghijkl''::text', 'FAKEd10abcdefghijkl', 'MASCARADO', '::text', 'texto'),
('D10/sql', '157-sql', 'definicao', 'valor padrão de coluna com chave Stripe', '''sk_live_FAKEd10abcdefghijkl''::text', 'FAKEd10abcdefghijkl', 'MASCARADO', '::text', ''),
('D11/texto', '157-texto', 'texto_livre', 'definição de índice legítima', 'CREATE UNIQUE INDEX uq_x ON public.guest_arrival_status USING btree (log_id, kind) WHERE (status <> ''cancelled''::text)', '', 'INALTERADO', '', 'texto'),
('D11/sql', '157-sql', 'definicao', 'definição de índice legítima', 'CREATE UNIQUE INDEX uq_x ON public.guest_arrival_status USING btree (log_id, kind) WHERE (status <> ''cancelled''::text)', '', 'INALTERADO', '', ''),
('D12/texto', '157-texto', 'texto_livre', 'restrição CHECK legítima', 'CHECK ((status = ANY (ARRAY[''pending''::text, ''done''::text, ''no_show''::text])))', '', 'INALTERADO', '', 'texto'),
('D12/sql', '157-sql', 'definicao', 'restrição CHECK legítima', 'CHECK ((status = ANY (ARRAY[''pending''::text, ''done''::text, ''no_show''::text])))', '', 'INALTERADO', '', ''),
('D13/texto', '157-texto', 'texto_livre', 'jobname arbitrário contendo segredo', 'auto-checkout token=FAKEd13', 'FAKEd13', 'MASCARADO', 'auto-checkout token=', 'texto'),
('D13/sql', '157-sql', 'definicao', 'jobname arbitrário contendo segredo', 'auto-checkout token=FAKEd13', 'FAKEd13', 'MASCARADO', 'auto-checkout token=', ''),
('D14/texto', '157-texto', 'texto_livre', 'jobname legítimo', 'auto-checkout-scan', '', 'INALTERADO', '', 'texto'),
('D14/sql', '157-sql', 'definicao', 'jobname legítimo', 'auto-checkout-scan', '', 'INALTERADO', '', ''),
('D15/texto', '157-texto', 'texto_livre', 'schedule legítimo', '*/5 * * * *', '', 'INALTERADO', '', 'texto'),
('D15/sql', '157-sql', 'definicao', 'schedule legítimo', '*/5 * * * *', '', 'INALTERADO', '', ''),
('D16/texto', '157-texto', 'texto_livre', 'nome de papel legítimo', 'authenticator', '', 'INALTERADO', '', 'texto'),
('D16/sql', '157-sql', 'definicao', 'nome de papel legítimo', 'authenticator', '', 'INALTERADO', '', ''),
('D17/texto', '157-texto', 'texto_livre', 'nome de parâmetro legítimo', 'pgrst.db_max_rows', '', 'INALTERADO', '', 'texto'),
('D17/sql', '157-sql', 'definicao', 'nome de parâmetro legítimo', 'pgrst.db_max_rows', '', 'INALTERADO', '', ''),
('D18/texto', '157-texto', 'texto_livre', 'status do pg_cron', 'succeeded', '', 'INALTERADO', '', 'texto'),
('D18/sql', '157-sql', 'definicao', 'status do pg_cron', 'succeeded', '', 'INALTERADO', '', ''),
('D19/texto', '157-texto', 'texto_livre', 'leitura do Vault pelo nome dentro de função', 'select decrypted_secret into v_key from vault.decrypted_secrets where name = ''ops_push_key'';', '', 'INALTERADO', '', 'texto'),
('D19/sql', '157-sql', 'definicao', 'leitura do Vault pelo nome dentro de função', 'select decrypted_secret into v_key from vault.decrypted_secrets where name = ''ops_push_key'';', '', 'INALTERADO', '', ''),
('D20/texto', '157-texto', 'texto_livre', 'falso positivo aceito: v_secret recebe current_setting', 'v_secret := current_setting(''app.settings.jwt_secret'');', '', 'MASCARADO', '''app.settings.jwt_secret'')', 'texto'),
('D20/sql', '157-sql', 'definicao', 'falso positivo aceito: v_secret recebe current_setting', 'v_secret := current_setting(''app.settings.jwt_secret'');', '', 'INALTERADO', '''app.settings.jwt_secret'')', ''),
('D21/texto', '157-texto', 'texto_livre', 'literal opaco longo sem nome sensível dentro de função', 'v_hook := ''Ab12Cd34Ef56Gh78Ij90Kl12'';', 'Ab12Cd34Ef56Gh78Ij90Kl12', 'MASCARADO', 'v_hook := ', 'texto'),
('D21/sql', '157-sql', 'definicao', 'literal opaco longo sem nome sensível dentro de função', 'v_hook := ''Ab12Cd34Ef56Gh78Ij90Kl12'';', 'Ab12Cd34Ef56Gh78Ij90Kl12', 'MASCARADO', 'v_hook := ', ''),
('D22/texto', '157-texto', 'texto_livre', 'falso positivo aceito: UUID literal em função', 'if auth.uid() = ''6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b''::uuid then', '', 'MASCARADO', 'if auth.uid() = ||::uuid then', 'texto'),
('D22/sql', '157-sql', 'definicao', 'falso positivo aceito: UUID literal em função', 'if auth.uid() = ''6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b''::uuid then', '', 'INALTERADO', 'if auth.uid() = ||::uuid then', ''),
('D23/texto', '157-texto', 'texto_livre', 'literal de versão legítimo curto', 'v_versao := ''system.2026-12-06.1'';', '', 'INALTERADO', '', 'texto'),
('D23/sql', '157-sql', 'definicao', 'literal de versão legítimo curto', 'v_versao := ''system.2026-12-06.1'';', '', 'INALTERADO', '', ''),
('E03/texto', '157-texto', 'texto_livre', 'limitação: literal secreto curto ANTES do nome sensível', '(''FAKEe03''::text = ((current_setting(''request.headers''::text, true))::json ->> ''apikey''::text))', '', 'INALTERADO', '', 'texto'),
('E03/sql', '157-sql', 'definicao', 'limitação: literal secreto curto ANTES do nome sensível', '(''FAKEe03''::text = ((current_setting(''request.headers''::text, true))::json ->> ''apikey''::text))', '', 'INALTERADO', '', ''),
('E04/texto', '157-texto', 'texto_livre', 'literal secreto longo antes do nome sensível (pego pelo literal opaco)', '(''Zz98Yy87Xx76Ww65Vv54Uu43''::text = ((current_setting(''request.headers''::text, true))::json ->> ''apikey''::text))', 'Zz98Yy87Xx76Ww65Vv54Uu43', 'MASCARADO', '->> ''apikey''::text', 'texto'),
('E04/sql', '157-sql', 'definicao', 'literal secreto longo antes do nome sensível (pego pelo literal opaco)', '(''Zz98Yy87Xx76Ww65Vv54Uu43''::text = ((current_setting(''request.headers''::text, true))::json ->> ''apikey''::text))', 'Zz98Yy87Xx76Ww65Vv54Uu43', 'MASCARADO', '->> ''apikey''::text', ''),
('S01', 'r7', 'definicao', 'repo can_manage_stay_authorizations: ''authenticated'' e ''anon''', 'and (coalesce(current_setting(''role'', true), ''none'') not in (''authenticated'', ''anon'') or _user_id = auth.uid())', '', 'INALTERADO', '''authenticated'', ''anon''', 'sql'),
('S02', 'r7', 'definicao', '''service_role'' em lista com ''authenticated''', 'and (coalesce(current_setting(''role'', true), ''none'') not in (''authenticated'', ''service_role'') or _user_id = auth.uid())', '', 'INALTERADO', '''authenticated'', ''service_role''', 'sql'),
('S03', 'r7', 'definicao', 'comparação com ''service_role''', 'if current_setting(''role'', true) = ''service_role'' then return true; end if;', '', 'INALTERADO', '= ''service_role''', 'sql'),
('S04', 'r7', 'definicao', 'repo guard_stay_authorizations: credentials_released_* := NULL', 'NEW.credentials_released_at := NULL;
    NEW.credentials_released_by := NULL;', '', 'INALTERADO', 'NEW.credentials_released_at := NULL;||NEW.credentials_released_by := NULL;', 'sql'),
('S05', 'r7', 'definicao', 'repo guard_stay_authorizations: := now() e := v_actor', 'NEW.credentials_released_at := now();
      NEW.credentials_released_by := v_actor;', '', 'INALTERADO', 'NEW.credentials_released_at := now();||NEW.credentials_released_by := v_actor;', 'sql'),
('S06', 'r7', 'definicao', 'repo internal_set_checkin_credentials_release: = CASE', 'UPDATE public.guest_arrival_status
     SET credentials_released_at = CASE WHEN _release THEN now() ELSE NULL END,
         credentials_released_by = CASE WHEN _release THEN _actor ELSE NULL END
   WHERE id = _arrival_status_id;', '', 'INALTERADO', 'credentials_released_at = CASE WHEN _release THEN now() ELSE NULL END||credentials_released_by = CASE WHEN _release THEN _actor ELSE NULL END', 'sql'),
('S07', 'r7', 'definicao', 'credentials_released_* em comparação (IS NULL / IS DISTINCT FROM)', 'IF NEW.credentials_released_at IS DISTINCT FROM OLD.credentials_released_at
     OR NEW.credentials_released_by IS DISTINCT FROM OLD.credentials_released_by THEN', '', 'INALTERADO', 'NEW.credentials_released_at IS DISTINCT FROM OLD.credentials_released_at', 'sql'),
('S08', 'r7', 'qual', 'repo política sigma_city_faqs (texto da migration)', 'EXISTS (
    SELECT 1
    FROM public.sigma_city_packs p
    WHERE p.city_key = sigma_city_faqs.city_key
      AND p.is_published = true
  )', '', 'INALTERADO', 'p.city_key = sigma_city_faqs.city_key', 'sql'),
('S09', 'r7', 'qual', 'política sigma_city_recommendations no formato de pg_policies.qual', '(EXISTS ( SELECT 1
   FROM sigma_city_packs p
  WHERE ((p.city_key = sigma_city_recommendations.city_key) AND ((p.is_published = true) OR has_role(auth.uid(), ''admin''::app_role)))))', '', 'INALTERADO', '(p.city_key = sigma_city_recommendations.city_key)', 'sql'),
('S10', 'r7', 'qual', 'política sigma_city_marketplace no formato de pg_policies.qual', '(EXISTS ( SELECT 1
   FROM sigma_city_packs p
  WHERE ((p.city_key = sigma_city_marketplace.city_key) AND (p.is_published = true))))', '', 'INALTERADO', '(p.city_key = sigma_city_marketplace.city_key)', 'sql'),
('S11', 'r7', 'with_check', 'repo city_references: city_key como argumento', '((group_id IS NOT NULL) AND user_is_group_member(auth.uid(), group_id)) OR ((group_id IS NULL) AND user_owns_property_in_city(auth.uid(), city_key))', '', 'INALTERADO', 'user_owns_property_in_city(auth.uid(), city_key)', 'sql'),
('S12', 'r7', 'definicao', 'repo guest_ai_claim_stay_memory: lease_token = v.lease_token', 'where lease_token = v.lease_token and finished_at is null;', '', 'INALTERADO', 'lease_token = v.lease_token', 'sql'),
('S13', 'r7', 'definicao', 'repo: lease_token = null em lista de atribuições', 'lease_token = null, lease_expires_at = null, canonical_id = null, updated_at = v_now', '', 'INALTERADO', 'lease_token = null', 'sql'),
('S14', 'r7', 'definicao', 'repo: v_token := gen_random_uuid()', 'v_token := gen_random_uuid();', '', 'INALTERADO', 'v_token := gen_random_uuid();', 'sql'),
('S15', 'r7', 'definicao', 'repo: lease_token = p_token depois de literal', 'where status = ''processing'' and lease_token = p_token', '', 'INALTERADO', 'lease_token = p_token', 'sql'),
('S16', 'r7', 'definicao', 'repo guest_ai_store_turn: *_credential_policy e *_tokens = p_*', 'context_credential_policy = p_context_credential_policy,
    gateway_input_tokens = p_input_tokens,
    gateway_output_tokens = p_output_tokens,', '', 'INALTERADO', 'context_credential_policy = p_context_credential_policy||gateway_output_tokens = p_output_tokens', 'sql'),
('S17', 'r7', 'definicao', 'repo ai_cost_settle_attempt: nullif(p->>''input_tokens'', '''')', 'v_in := nullif(p->>''input_tokens'', '''')::bigint;
  v_out := nullif(p->>''output_tokens'', '''')::bigint;', '', 'INALTERADO', 'nullif(p->>''input_tokens'', '''')::bigint||nullif(p->>''output_tokens'', '''')::bigint', 'sql'),
('S18', 'r7', 'definicao', 'repo ai_cost_open_attempt: (p->''price_keys'') = ''object''', 'case when jsonb_typeof(p->''price_keys'') = ''object'' then p->''price_keys'' end, nullif(p->>''catalog_version'', ''''),', '', 'INALTERADO', 'jsonb_typeof(p->''price_keys'') = ''object''', 'sql'),
('S19', 'r7', 'definicao', 'repo ai_price_versions_guard: version_key = new.version_key', 'select * into v_existing from public.ai_price_versions where version_key = new.version_key;', '', 'INALTERADO', 'version_key = new.version_key', 'sql'),
('S20', 'r7', 'definicao', 'repo fiscal_attempt_mark_sent: session_* = 0 / = any', 'elsif p_permitted_session_users is null or cardinality(p_permitted_session_users) = 0
     or not (session_user = any (p_permitted_session_users)) then v_deny := ''trigger_identity_denied'';', '', 'INALTERADO', 'cardinality(p_permitted_session_users) = 0||session_user = any (p_permitted_session_users)', 'sql'),
('S21', 'r7', 'definicao', 'repo fiscal_attempt_mark_sent: authorization_id = p_authorization', 'elsif exists (select 1 from public.fiscal_authorization_consumptions where authorization_id = p_authorization) then v_deny := ''authorization_consumed'';', '', 'INALTERADO', 'authorization_id = p_authorization', 'sql'),
('S22', 'r7', 'definicao', 'repo fiscal_authorization_issue: ''authorization_issue'', ''authorization''', 'values (v_op.owner_id, p_authorized_by, ''authorization_issue'', ''authorization'', v_id, jsonb_build_object(''operation_id'', p_operation));', '', 'INALTERADO', '''authorization_issue'', ''authorization'', v_id', 'sql'),
('S23', 'r7', 'definicao', 'repo fiscal_document_apply_query: lista (''authorized'', ''rejected'', ...)', 'if p_result not in (''authorized'', ''rejected'', ''processing'', ''cancelled'', ''absent'', ''unmapped'') then raise exception ''fiscal_query_result_invalid'' using errcode = ''P0001''; end if;', '', 'INALTERADO', '(''authorized'', ''rejected'', ''processing''', 'sql'),
('S24', 'r7', 'definicao', 'repo fiscal_document_apply_query: access_key = coalesce, authorized_at = coalesce', 'update public.fiscal_documents set status = ''authorized'', protocol = coalesce(p_protocol, protocol), access_key = coalesce(p_access_key, access_key), authorized_at = coalesce(authorized_at, clock_timestamp()) where id = v_doc.id;', '', 'INALTERADO', 'access_key = coalesce(p_access_key, access_key)||authorized_at = coalesce(authorized_at, clock_timestamp())', 'sql'),
('S25', 'r7', 'definicao', 'repo fiscal_document_transition_allowed: (''authorized'', ''cancel_requested'')', '(''authorized'', ''cancel_requested''),
    (''authorized'', ''cancelled'')', '', 'INALTERADO', '(''authorized'', ''cancel_requested'')', 'sql'),
('S26', 'r7', 'definicao', 'repo fiscal_operation_transition_allowed: pares com ''awaiting_authorization''', '(''awaiting_authorization'', ''authorized_by_human''), (''awaiting_authorization'', ''expired''), (''awaiting_authorization'', ''failed_definitive''),
    (''authorized_by_human'', ''queued''), (''authorized_by_human'', ''expired''),', '', 'INALTERADO', '(''awaiting_authorization'', ''expired'')||(''authorized_by_human'', ''queued'')', 'sql'),
('S27', 'r7', 'definicao', 'repo match_ai_memories: subject_key = _subject_key', 'AND (_subject_key IS NULL OR m.subject_key IS NULL OR m.subject_key = _subject_key OR m.scope <> ''guest'')', '', 'INALTERADO', 'm.subject_key = _subject_key', 'sql'),
('S28', 'r7', 'definicao', 'repo replace_permission_assignment: _lock_key := hashtextextended(', '_lock_key := hashtextextended(p_owner::text || p_member::text, 0);', '', 'INALTERADO', '_lock_key := hashtextextended(', 'sql'),
('S29', 'r7', 'definicao', 'repo dispatch_guest_ai_turn: URL com id do projeto (prefixo + UUID)', 'url := ''https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/ia/turno'',', '', 'INALTERADO', 'project--c6a061b9-4ae8-4241-9a99-3375bda32242', 'sql'),
('S30', 'r7', 'definicao', 'variável com nome sensível recebe outra variável', 'v_secret := v_other_secret;', '', 'INALTERADO', 'v_secret := v_other_secret;', 'sql'),
('S31', 'r7', 'definicao', 'contador com nome sensível', 'token_count := token_count + 1;', '', 'INALTERADO', 'token_count := token_count + 1;', 'sql'),
('S32', 'r7', 'definicao', 'sessão lida de current_setting', 'v_session := current_setting(''request.jwt.claims'', true)::jsonb;', '', 'INALTERADO', 'v_session := current_setting(''request.jwt.claims'', true)::jsonb;', 'sql'),
('S33', 'r7', 'definicao', 'coluna password_changed_at = now()', 'set password_changed_at = now() where id = p_id;', '', 'INALTERADO', 'password_changed_at = now()', 'sql'),
('S34', 'r7', 'definicao', 'parâmetro posicional $1', 'where api_key_hash = $1 and revoked_at is null', '', 'INALTERADO', 'api_key_hash = $1', 'sql'),
('S35', 'r7', 'definicao', 'número curto e decimal', 'if v_token_ttl = 300 or v_key_ratio = 0.5 then', '', 'INALTERADO', 'v_token_ttl = 300||v_key_ratio = 0.5', 'sql'),
('S36', 'r7', 'definicao', 'IF current_user = ''authenticated''', 'IF current_user = ''authenticated'' THEN
    v_actor := auth.uid();
  ELSE
    v_actor := NULL; -- service_role/postgres direto, anon, sem identidade confiável
  END IF;', '', 'INALTERADO', 'IF current_user = ''authenticated'' THEN||-- service_role/postgres direto', 'sql'),
('T01', 'r7', 'definicao', 'atribuição plpgsql com nome forte e literal', 'v_api_key := ''FAKEt01abc'';', 'FAKEt01abc', 'MASCARADO', 'v_api_key := ', 'sql'),
('T02', 'r7', 'definicao', 'nome forte com valor só de letras minúsculas', 'v_password := ''sunshinefake'';', 'sunshinefake', 'MASCARADO', 'v_password := ', 'sql'),
('T03', 'r7', 'definicao', 'comparação de parâmetro com literal secreto', 'if p_token = ''FAKEt03xyz'' then return true; end if;', 'FAKEt03xyz', 'MASCARADO', 'if p_token = ', 'sql'),
('T04', 'r7', 'qual', 'política: cabeçalho comparado com literal (pg_get_expr)', '(((current_setting(''request.headers''::text, true))::json ->> ''apikey''::text) = ''FAKEt04''::text)', 'FAKEt04', 'MASCARADO', '->> ''apikey''::text)', 'sql'),
('T05', 'r7', 'definicao', 'conninfo dentro de literal com senha minúscula', 'perform dblink_connect(''host=db.example.com user=app password=fakelowerpw'');', 'fakelowerpw', 'MASCARADO', 'host=db.example.com user=app', 'sql'),
('T06', 'r7', 'definicao', 'token minúsculo na query de URL dentro de literal', 'url := ''https://x.example.com/f?token=fakelowertok&a=1'',', 'fakelowertok', 'MASCARADO', '&a=1', 'sql'),
('T07', 'r7', 'definicao', 'JSON com x-api-key dentro de literal', 'headers := ''{"x-api-key": "fakejsonkey"}''::jsonb,', 'fakejsonkey', 'MASCARADO', 'x-api-key', 'sql'),
('T08', 'r7', 'definicao', 'par jsonb com nome forte e valor só de letras', 'headers := jsonb_build_object(''apikey'', ''fakelowerkey'')', 'fakelowerkey', 'MASCARADO', '''apikey'', ''[omitido]''', 'sql'),
('T09', 'r7', 'definicao', 'par jsonb com nome não forte e valor opaco', 'headers := jsonb_build_object(''x-auth-hint'', ''FAKEt09Mixed'')', 'FAKEt09Mixed', 'MASCARADO', '''x-auth-hint''', 'sql'),
('T10', 'r7', 'definicao', 'literal E'''' com nome forte', 'v_secret := E''FAKEt10esc'';', 'FAKEt10esc', 'MASCARADO', 'v_secret := ', 'sql'),
('T11', 'r7', 'definicao', 'número longo atribuído a nome forte', 'v_pin_token := 98765432;', '98765432', 'MASCARADO', 'v_pin_token := ', 'sql'),
('T12', 'r7', 'definicao', 'par com aspas dobradas dentro de literal (EXECUTE)', 'execute ''select jsonb_build_object(''''apikey'''', ''''FAKEt12dq'''')'';', 'FAKEt12dq', 'MASCARADO', 'execute ''select jsonb_build_object(', 'sql'),
('T13', 'r7', 'definicao', 'nome = valor com aspas dobradas dentro de literal', 'execute ''set app.token = ''''FAKEt13dq'''''';', 'FAKEt13dq', 'OMITIDO', '', 'sql'),
('T14', 'r7', 'definicao', 'valor sem aspas e com maiúsculas e minúsculas no código', 'password = FAKEt14Mixed', 'FAKEt14Mixed', 'MASCARADO', 'password = ', 'sql'),
('T15', 'r7', 'definicao', 'valor sem aspas em maiúsculas com dígito no código', 'token=FAKET15UP9', 'FAKET15UP9', 'MASCARADO', 'token=', 'sql'),
('T16', 'r7', 'definicao', 'valor sem aspas só de maiúsculas (não é palavra-chave SQL)', 'key=FAKEUPPERONLY&q=a', 'FAKEUPPERONLY', 'MASCARADO', '&q=a', 'sql'),
('T17', 'r7', 'definicao', 'Bearer dentro de JSON em literal (preserva ''Bearer [omitido]'')', 'headers := ''{"Authorization": "Bearer FAKEt17"}''::jsonb', 'FAKEt17', 'MASCARADO', 'Bearer [omitido]', 'sql'),
('T18', 'r7', 'definicao', 'Authorization concatenado com variável (perde só o literal)', 'headers := jsonb_build_object(''Content-Type'', ''application/json'', ''Authorization'', ''Bearer '' || v_key)', '', 'MASCARADO', '''Content-Type'', ''application/json''||v_key', 'sql'),
('T19', 'r7', 'definicao', 'literal opaco minúsculo com dígitos (24+)', 'v_hook := ''k3j4h5g6f7d8s9a0q1w2e3r4'';', 'k3j4h5g6f7d8s9a0q1w2e3r4', 'MASCARADO', 'v_hook := ', 'sql'),
('T20', 'r7', 'definicao', 'literal base64 opaco sem nome', 'v_x := ''QmFzZTY0RkFLRXQyMHNlY3JldA=='';', 'QmFzZTY0RkFLRXQyMHNlY3JldA', 'MASCARADO', 'v_x := ', 'sql'),
('T21', 'r7', 'definicao', 'literal com prefixo legível e trecho opaco de 16', 'v_x := ''abc_def_Ab12Cd34Ef56Gh78'';', 'Ab12Cd34Ef56Gh78', 'MASCARADO', 'v_x := ', 'sql'),
('T22', 'r7', 'definicao', 'sequência longa base64url com maiúsculas e separadores', 'v_x := ''Xy7_Ab3-Kq9Zt2Wv8Lm4Np6Rs1Tu5Vw0Yz3Ab7Cd'';', 'Kq9Zt2Wv8Lm4Np6Rs1Tu5Vw0Yz3Ab7Cd', 'MASCARADO', 'v_x := ', 'sql'),
('T23', 'r7', 'definicao', 'JWT em literal no código', 'v_jwt := ''eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiZmFrZSJ9.RkFLRXQyM3NpZw'';', 'eyJyb2xlIjoiZmFrZSJ9', 'MASCARADO', 'v_jwt := ', 'sql'),
('T24', 'r7', 'definicao', 'chave Stripe em literal no código', 'v_x := ''sk_live_FAKEt24abcdefghijkl'';', 'FAKEt24abcdefghijkl', 'MASCARADO', 'v_x := ', 'sql'),
('T25', 'r7', 'definicao', 'definição completa (formato pg_get_functiondef) com segredos e trechos legítimos', 'CREATE OR REPLACE FUNCTION public.log_reservation_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''public''
AS $function$
begin
  NEW.credentials_released_at := now();
  perform net.http_post(url := ''https://x.example.com/f'', headers := jsonb_build_object(''Authorization'', ''Bearer FAKEt25bear'', ''apikey'', ''FAKEt25key''));
  if current_user = ''authenticated'' then return new; end if;
  return new;
end;
$function$
', 'FAKEt25bear||FAKEt25key', 'MASCARADO', 'CREATE OR REPLACE FUNCTION public.log_reservation_event()||SET search_path TO ''public''||NEW.credentials_released_at := now();||if current_user = ''authenticated'' then', 'sql'),
('T26', 'r7', 'qual', 'política com cabeçalho de webhook comparado a literal', '(((current_setting(''request.headers''::text, true))::json ->> ''x-webhook-secret''::text) = ''FAKEt26sec''::text)', 'FAKEt26sec', 'MASCARADO', '''x-webhook-secret''', 'sql'),
('T27', 'r7', 'column_default', 'valor padrão de coluna com literal opaco', '''Ab12FAKEt27Cd34Ef56Gh78Z''::text', 'Ab12FAKEt27Cd34Ef56Gh78Z', 'MASCARADO', '::text', 'sql'),
('T28', 'r7', 'definicao', 'senha minúscula no fim do literal', 'perform dblink_connect(''dbname=x password=fakeend'');', 'fakeend', 'MASCARADO', 'dblink_connect(''dbname=x password=', 'sql'),
('T29', 'r7', 'definicao', 'nome forte com valor enum (mascara mesmo assim)', 'v_secret := ''production'';', 'production', 'MASCARADO', 'v_secret := ', 'sql'),
('T30', 'r7', 'definicao', 'pg_get_triggerdef com URL e token na query', 'CREATE TRIGGER t AFTER UPDATE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.notify_hook(''https://h.example.com/x?token=fakelowertrg'')', 'fakelowertrg', 'MASCARADO', 'EXECUTE FUNCTION public.notify_hook(', 'sql'),
('X01', 'r7', 'definicao', 'comentário de linha com segredo', '-- token=FAKEx01cmt
select 1;', 'FAKEx01cmt', 'MASCARADO', 'select 1;', 'texto'),
('X02', 'r7', 'definicao', 'comentário de bloco com segredo', '/* password: FAKEx02blk */ select 1;', 'FAKEx02blk', 'MASCARADO', 'select 1;', 'texto'),
('X03', 'r7', 'definicao', 'apóstrofo em comentário inverteria a leitura de literais', '-- it''s ok
perform dblink_connect(''host=x password=fakeflip'');', 'fakeflip', 'MASCARADO', '-- it''s ok', 'texto'),
('X04', 'r7', 'definicao', 'string com $tag$ interna', 'perform dblink_connect($c$host=x password=fakedollar$c$);', 'fakedollar', 'MASCARADO', 'perform dblink_connect(', 'texto'),
('X05', 'r7', 'definicao', 'identificador entre aspas duplas com apóstrofo', 'select "it''s", ''password=fakeident'';', 'fakeident', 'MASCARADO', 'select "it', 'texto'),
('X06', 'r7', 'definicao', 'barra invertida antes de aspas em E''''', E'v := E''it\\''s''; perform dblink_connect(''password=fakebslash'');', 'fakebslash', 'MASCARADO', 'perform dblink_connect(', 'texto'),
('X07', 'r7', 'definicao', 'número ímpar de aspas simples', 'v := ''sem fechamento password=fakeodd', 'fakeodd', 'MASCARADO', 'v := ''sem fechamento', 'texto'),
('X08', 'r7', 'definicao', 'definição com duas tags $function$ e outra $q$', 'CREATE OR REPLACE FUNCTION public.f()
 RETURNS void
 LANGUAGE plpgsql
AS $function$
begin
  execute $q$select 1$q$;
  lease_token = p_token;
end;
$function$
', '', 'MASCARADO', 'CREATE OR REPLACE FUNCTION public.f()', 'texto'),
('X09', 'r7', 'texto_livre', 'campo de texto livre nunca usa o modo SQL (lease_token = p_token)', 'lease_token = p_token', '', 'MASCARADO', 'lease_token = ', 'texto'),
('X10', 'r7', 'texto_livre', 'campo de texto livre: senha minúscula (rígido)', 'could not connect: password=fakeretlower host=x', 'fakeretlower', 'MASCARADO', 'could not connect', 'texto'),
('L01', 'r7', 'definicao', 'UUID literal em comparação', 'if auth.uid() = ''6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b''::uuid then', '', 'INALTERADO', '''6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b''::uuid', 'sql'),
('L02', 'r7', 'definicao', 'UUID em par jsonb', 'jsonb_build_object(''property_id'', ''6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b'')', '', 'INALTERADO', '''property_id'', ''6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b''', 'sql'),
('L03', 'r7', 'definicao', 'nome de trava (identificador longo com dígito)', 'perform pg_advisory_xact_lock(hashtext(''guest_ai_turn_dispatch_v2_owner''));', '', 'INALTERADO', '''guest_ai_turn_dispatch_v2_owner''', 'sql'),
('L04', 'r7', 'definicao', 'valor de enum longo com dígito', 'if v_state = ''awaiting_authorization_by_human_v2'' then', '', 'INALTERADO', '''awaiting_authorization_by_human_v2''', 'sql'),
('L05', 'r7', 'definicao', 'nome de objeto longo em literal', 'perform ''public.reconcile_superseded_stays_v2_and_postponed''::regproc;', '', 'INALTERADO', '''public.reconcile_superseded_stays_v2_and_postponed''', 'sql'),
('L06', 'r7', 'definicao', 'nome de configuração longo', 'v_url := current_setting(''app.settings.guest_ai_dispatch_url_v3'', true);', '', 'INALTERADO', '''app.settings.guest_ai_dispatch_url_v3''', 'sql'),
('L07', 'r7', 'definicao', 'máscara de data com aspas duplas dentro do literal', 'v_iso := to_char(now(), ''YYYY-MM-DD"T"HH24:MI:SS.MS'');', '', 'INALTERADO', '''YYYY-MM-DD"T"HH24:MI:SS.MS''', 'sql'),
('L08', 'r7', 'definicao', 'versão de prompt longa', 'v_versao := ''prompt.system.2026-12-06.1-guest-ai-v7'';', '', 'INALTERADO', '''prompt.system.2026-12-06.1-guest-ai-v7''', 'sql'),
('L09', 'r7', 'definicao', 'código de erro e mensagem longos', 'raise exception ''fiscal_query_result_invalid_2026_12'' using errcode = ''P0001'';', '', 'INALTERADO', '''fiscal_query_result_invalid_2026_12''', 'sql'),
('L10', 'r7', 'definicao', 'identificador snake_case longo com dígito fora de literal (40+)', 'perform public.reconcile_superseded_stays_v2_and_postponed_checkouts();', '', 'INALTERADO', 'reconcile_superseded_stays_v2_and_postponed_checkouts', 'sql'),
('L11', 'r7', 'qual', 'UUID em expressão de política', '(owner_id = ''6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b''::uuid)', '', 'INALTERADO', '''6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b''::uuid', 'sql'),
('L12', 'r7', 'definicao', 'falso positivo aceito: hexadecimal de 32 sem hífens', 'if v_id = ''a1b2c3d4e5f60718293a4b5c6d7e8f90'' then', '', 'MASCARADO', 'if v_id = ', 'sql'),
('L13', 'r7', 'definicao', 'falso positivo aceito: nome forte com valor enum', '_permission_key := ''operation_edit'';', '', 'MASCARADO', '_permission_key := ', 'sql'),
('L14', 'r7', 'texto_livre', 'modo texto continua rígido: UUID literal mascarado pela M8', 'if auth.uid() = ''6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b''::uuid then', '', 'MASCARADO', 'if auth.uid() = ', 'texto'),
('E05', 'r7', 'definicao', 'limitação: nome fraco com valor só de letras minúsculas', 'v_auth_hint := ''sunshinepass'';', '', 'INALTERADO', 'v_auth_hint := ''sunshinepass'';', 'sql'),
('E06', 'r7', 'definicao', 'limitação: literal opaco quebrado em trechos curtos (<16)', 'v_x := ''aB3dE5fG7h-J9kL1mN3pQ_5rS7tU9v'';', '', 'INALTERADO', '''aB3dE5fG7h-J9kL1mN3pQ_5rS7tU9v''', 'sql'),
('E07', 'r7', 'definicao', 'limitação: valor sem aspas só de minúsculas no código (é identificador para o SQL)', 'password = hunterfake', '', 'INALTERADO', 'password = hunterfake', 'sql'),
('E08', 'r7', 'definicao', 'limitação: sequência minúscula segmentada (segmentos ≤12)', 'v_x := ''a1b2c3d4e5f6-g7h8i9j0k1l2-m3n4o5p6q7r8-s9t0'';', '', 'INALTERADO', '''a1b2c3d4e5f6-g7h8i9j0k1l2-m3n4o5p6q7r8-s9t0''', 'sql'),
('A01', 'r7-complemento', 'acl_explicita_texto', 'ACL de coluna: um papel', 'authenticated=w/postgres', '', 'INALTERADO', 'authenticated=w/postgres', 'acl'),
('A02', 'r7-complemento', 'acl_explicita_texto', 'ACL com vários papéis', 'postgres=arwdDxtm/postgres, authenticated=w/postgres, anon=r/postgres', '', 'INALTERADO', 'authenticated=w/postgres||anon=r/postgres', 'acl'),
('A03', 'r7-complemento', 'acl_explicita_texto', 'ACL de PUBLIC (beneficiário vazio)', '=r/postgres', '', 'INALTERADO', '=r/postgres', 'acl'),
('A04', 'r7-complemento', 'acl_explicita_texto', 'texto que não segue a gramática de ACL volta ao modo texto', 'apikey=FAKEa04acl', 'FAKEa04acl', 'MASCARADO', 'apikey=', 'texto'),
('T31', 'r7-complemento', 'definicao', 'declaração PL/pgSQL: nome tipo := literal', 'DECLARE
  v_api_key text := ''FAKEt31decl'';
BEGIN
  return;
END;', 'FAKEt31decl', 'MASCARADO', 'DECLARE||BEGIN', 'sql'),
('T32', 'r7-complemento', 'definicao', 'declaração com constant, not null e default', 'v_secret constant text not null default ''FAKEt32def'';', 'FAKEt32def', 'MASCARADO', 'v_secret constant text not null default', 'sql'),
('T33', 'r7-complemento', 'definicao', 'declaração com tipo parametrizado', 'v_token varchar(64) := ''FAKEt33vc'';', 'FAKEt33vc', 'MASCARADO', 'v_token varchar(64) :=', 'sql'),
('T34', 'r7-complemento', 'definicao', 'declaração num campo que volta ao modo texto', '-- it''s
declare v_api_key text := ''FAKEt34txt'';', 'FAKEt34txt', 'MASCARADO', '-- it''s', 'texto'),
('T35', 'r7-complemento', 'texto_livre', 'declaração em texto livre', 'v_password text := ''FAKEt35'';', 'FAKEt35', 'MASCARADO', 'v_password text :=', 'texto'),
('S37', 'r7-complemento', 'definicao', 'declarações legítimas com nome sensível', 'v_token uuid := gen_random_uuid();
  v_key text;', '', 'INALTERADO', 'v_token uuid := gen_random_uuid();||v_key text;', 'sql'),
('S38', 'r7-complemento', 'definicao', 'declaração legítima com default null', 'v_session_id uuid default null;', '', 'INALTERADO', 'v_session_id uuid default null;', 'sql'),
('X11', 'r7-complemento2', 'definicao', 'comentário com aspa ímpar compensada por outro comentário (aspas totais pares)', '-- it''s
perform dblink_connect(''password=fakecomp'');
-- isn''t', 'fakecomp', 'MASCARADO', 'perform dblink_connect(', 'texto'),
('X12', 'r7-complemento2', 'definicao', 'comentário com aspas em número par (prosa citando literal)', '-- usa ''x'' aqui
v_token := gen_random_uuid();', '', 'INALTERADO', '-- usa ''x'' aqui||v_token := gen_random_uuid();', 'sql'),
('X13', 'r7-complemento2', 'definicao', 'comentário com nome sensível e separador', '-- exemplo: api_key = FAKEx13
select 1;', 'FAKEx13', 'MASCARADO', 'select 1;', 'texto'),
('X14', 'r7-complemento2', 'definicao', 'comentário em prosa com palavra sensível, sem separador', '-- o token passa pela mesma regra (authorized)
lease_token = p_token;', '', 'INALTERADO', 'lease_token = p_token;', 'sql')
),
b0 as (
  select c.id, jsonb_build_object(c.campo, c.entrada) as resultado from casos c
),
-- ===== MOTOR DE PROTEÇÃO (idêntico nos 4 blocos) · revisão 7 =====
-- Percorre TODO texto do resultado (qualquer profundidade do JSON). Cada texto é lido em um de dois modos:
--   * modo texto: cadeia M1..M8 e detector residual da revisão 6, sem nenhuma mudança (rígido);
--   * modo SQL: só para campos de código SQL (definicao, qual, with_check, indexdef, column_default) cuja estrutura
--     de literais pode ser lida com segurança. Separa código de literal pela paridade das aspas simples: no código,
--     um valor sem aspas é identificador ou expressão do SQL (não pode ser segredo); dentro de literal, tudo é
--     tratado como no modo texto. Se o campo tiver comentário com aspas ou nome sensível, comentário de bloco,
--     $tag$ além do $function$ externo, barra invertida antes de aspas, aspas em número ímpar ou identificador
--     entre aspas duplas com apóstrofo, ele volta ao modo texto e o motivo é informado.
--   * modo ACL: o texto de ACL da Q4 (acl_explicita_texto) sai intacto só se seguir exatamente a gramática
--     papel=privilégios/concedente (papéis só com letras, dígitos, _ e -; privilégios só com as letras do
--     PostgreSQL). Qualquer outra coisa volta ao modo texto.
folhas as (
  select b.id, array[]::text[] as caminho, b.resultado as valor
  from b0 b
  union all
  select f.id, f.caminho || c.chave, c.valor
  from folhas f
  cross join lateral (
    select k.key as chave, k.value as valor
    from jsonb_each(case when jsonb_typeof(f.valor) = 'object' then f.valor else '{}'::jsonb end) k
    union all
    select (e.ord - 1)::text, e.val
    from jsonb_array_elements(case when jsonb_typeof(f.valor) = 'array' then f.valor else '[]'::jsonb end)
         with ordinality as e(val, ord)
  ) c
),
textos as (
  select f.id, f.caminho, f.valor #>> '{}' as original,
         f.caminho[cardinality(f.caminho)] in ('definicao', 'qual', 'with_check', 'indexdef', 'column_default') as campo_sql,
         f.caminho[cardinality(f.caminho)] = 'acl_explicita_texto'
           and (f.valor #>> '{}') ~ '^([A-Za-z0-9_-]+)?=[arwdDxtmXUCTcsA*]*/[A-Za-z0-9_-]+(, ([A-Za-z0-9_-]+)?=[arwdDxtmXUCTcsA*]*/[A-Za-z0-9_-]+)*$' as campo_acl
  from folhas f
  where jsonb_typeof(f.valor) = 'string'
),
classificados as (
  select t.id, t.caminho, t.original, t.campo_sql, t.campo_acl,
         case
           when not t.campo_sql then null
           when (length(t.original) - length(replace(t.original, '''', ''))) % 2 = 1
             then 'aspas simples em número ímpar'
           when position(chr(92) || '''' in t.original) > 0
             then 'barra invertida antes de aspas'
           when regexp_count(t.original, '[$][A-Za-z_0-9]*[$]') <> regexp_count(t.original, '[$]function[$]')
                or regexp_count(t.original, '[$]function[$]') not in (0, 2)
             then 'string com $tag$ além do $function$ externo'
           when t.original ~ '/[*]'
             then 'comentário de bloco'
           when t.original ~* ('(?<=^[^'']*(''[^'']*''[^'']*)*)--(([^''' || chr(10) || chr(13) || ']*''[^''' || chr(10) || chr(13) || ']*'')*[^''' || chr(10) || chr(13) || ']*''[^''' || chr(10) || chr(13) || ']*([' || chr(10) || chr(13) || ']|$)|[^' || chr(10) || chr(13) || ']*([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=|:(?!:)|%(25)*3[Dd]|%(25)*3[Aa]))')
             then 'comentário de linha com aspas em número ímpar ou nome sensível com separador'
           when t.original ~ '(?<=^[^'']*(''[^'']*''[^'']*)*)"[^"]*'''
             then 'identificador entre aspas duplas com apóstrofo'
         end as motivo_modo_texto
  from textos t
),
mascarados as (
  select t.id, t.caminho, t.original, t.campo_sql, t.motivo_modo_texto,
         case when t.campo_sql and t.motivo_modo_texto is null then 'sql'
              when t.campo_acl then 'acl' else 'texto' end as modo,
         case when t.campo_acl then t.original
              when t.campo_sql and t.motivo_modo_texto is null
           then regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
           coalesce(t.original, ''),
           -- M1: credenciais em URL (esquema://usuario:senha@host)
           '(://)[^/@[:space:]"'']+@', E'\\1[omitido]@', 'g'),
           -- M1b: o mesmo em URL codificada, simples ou dupla (%3A%2F%2Fusuario%3Asenha%40host, %253A%252F%252F...%2540)
           '(%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff])[^/@[:space:]"''&?#]+(%(25)*40)', E'\\1[omitido]\\5', 'g'),
           -- M2: JWT completo (cabeçalho.carga.assinatura)
           'eyJ[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]*', '[omitido:jwt]', 'g'),
           -- M3a: prefixos conhecidos de chaves (Supabase, Stripe, GitHub, GitLab, Slack)
           '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|pk_live_|pk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-|xox[abprs]-)[A-Za-z0-9_.-]+', '[omitido:chave]', 'g'),
           -- M3b: formatos com estrutura (AWS, Google, SendGrid, Resend, OpenAI/Anthropic)
           'A(KIA|SIA)[A-Z0-9]{16}|AIza[0-9A-Za-z_-]{35}|SG[.][A-Za-z0-9_-]{16,}[.][A-Za-z0-9_-]{16,}|[[:<:]]re_[A-Za-z0-9_]{16,}|[[:<:]]sk-[A-Za-z0-9_-]{20,}', '[omitido:chave]', 'g'),
           -- M3c: webhooks cujo segredo está no caminho da URL (Slack, Discord, Telegram)
           '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[^[:space:]"''?#&]+', E'\\1[omitido]', 'g'),
           -- M4: Bearer / Basic, com espaço literal ou codificado (%20, %2520, +) e concatenação ('Bearer ' || 'valor')
           '(bearer|basic)([[:space:]]|%(25)*20|[+])+(''[[:space:]]*[|][|][[:space:]]*'')?([^[:space:]"'',;}&%]|%(25)*(?!(2[0Cc6]|7[Dd]|22|27|3[Bb]))[0-9A-Fa-f]{2})+', E'\\1 [omitido]', 'gi'),
           -- S5a: código, nome FORTE (último componente key, token, secret, password...) + separador + literal entre aspas ('...', E'...', "...")
           '(^|[^A-Za-z0-9_])(((([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([_.-]|%(25)*(5[Ff]|2[Dd]|2[Ee])))?([Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Pp][Aa][Ss][Ss]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])|(([Xx]-|[Pp][Rr][Oo][Xx][Yy]-)?[Aa][Uu][Tt][Hh][Oo][Rr][Ii][Zz][Aa][Tt][Ii][Oo][Nn]))([[:space:]]+([Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*([[:space:]]+([Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?([(][0-9, ]*[)])?([[][]])?([[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*[(]*)(?<=^[^'']*(''[^'']*''[^'']*)*)(?![Ee]?[''"]([Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)([Ee]?''[^'']*''|"[^"]*")', E'\\1\\2[omitido]', 'g'),
           -- S5b: código, nome sensível + literal entre aspas que NÃO é valor de enum (minúsculas e _, ou vazio)
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([[:space:]]+([Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*([[:space:]]+([Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?([(][0-9, ]*[)])?([[][]])?([[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*[(]*)(?<=^[^'']*(''[^'']*''[^'']*)*)(?![Ee]?[''"]([Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)(?![Ee]?''([a-z]+(_[a-z]+)*)?''|"([a-z]+(_[a-z]+)*)?")([Ee]?''[^'']*''|"[^"]*")', E'\\1\\2[omitido]', 'g'),
           -- S5c: DENTRO de literal (conninfo, URL, JSON), nome sensível + separador: qualquer valor
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*)(?<=^[^'']*''([^'']*''[^'']*'')*[^'']*)(?![''"]{0,2}([Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)("[^"]*"|[^[:space:],&;}"'')]+)', E'\\1\\2[omitido]', 'g'),
           -- S5d: código, nome sensível + valor sem aspas que NÃO é expressão SQL (identificador minúsculo, palavra-chave, função, número curto, $n)
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([[:space:]]+([Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*([[:space:]]+([Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?([(][0-9, ]*[)])?([[][]])?([[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*)(?<=^[^'']*(''[^'']*''[^'']*)*)(?!(([a-z_][a-z0-9_]*|(NULL|TRUE|FALSE|CASE|ANY|ALL|SOME|NOT|EXISTS|ARRAY|ROW|NEW|OLD|DEFAULT|COALESCE|NULLIF|GREATEST|LEAST|CURRENT_DATE|CURRENT_TIMESTAMP|CURRENT_USER|SESSION_USER|LOCALTIMESTAMP)|[A-Z][A-Z_]*(?=[[:space:]]*[(.]))([.][A-Za-z_][A-Za-z0-9_]*)*(?![A-Za-z0-9_$])|-?[0-9]{1,5}([.][0-9]+)?(?![A-Za-z0-9_.])|[$][0-9]+(?![0-9])|[(]|[''"]|[Ee]''|[[]))(?![''"]{0,2}([Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)([^[:space:],&;}"'')(]+)', E'\\1\\2[omitido]', 'g'),
           -- M5e: nome sensível + separador CODIFICADO (%3D %3A, simples ou duplo); valor entre %22...%22 ou até delimitador codificado
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*)(?!(bearer|basic)[[:space:]]+[[]omitido)("[^"]*"|''[^'']*''|%(25)*22([^%]|%(25)*(?!22)[0-9A-Fa-f]{2})*%(25)*22|([^[:space:],&;}"'')%]|%(25)*(?!(2[0Cc6]|7[Dd]|22|27|3[Bb]))[0-9A-Fa-f]{2})+)', E'\\1\\2[omitido]', 'gi'),
           -- S6a: sequência opaca longa (40+ base64url com dígito), exceto identificador minúsculo em trechos curtos (snake_case, prefixo--UUID)
           '(?![_-]*[a-z0-9]{1,12}([_-]{1,2}[a-z0-9]{1,12})+([^A-Za-z0-9_+=-]|$))(?=[A-Za-z0-9_+=-]*[0-9])[A-Za-z0-9_+=-]{40,}', '[omitido:longo]', 'g'),
           -- M6b: sequência opaca longa (40+ base64 com dígito)
           '(?=[A-Za-z0-9+/]*[0-9])[A-Za-z0-9+/]{40,}={0,2}', '[omitido:longo]', 'g'),
           -- M7: hexadecimal longo (32+)
           '[0-9A-Fa-f]{32,}', '[omitido:hex]', 'g'),
           -- S8: literal opaco: 24+ caracteres e um trecho CONTÍNUO de 16+ letras/dígitos (+ / =) com letra e dígito (UUID, nomes e versões ficam)
           '''(?=[A-Za-z0-9_+/=.-]{24,}'')[A-Za-z0-9_+/=.-]*(?=[A-Za-z0-9+/=]*[0-9])(?=[A-Za-z0-9+/=]*[A-Za-z])[A-Za-z0-9+/=]{16,}[A-Za-z0-9_+/=.-]*''', '''[omitido:literal]''', 'g'),
           -- S5p1: par jsonb_build_object('nome', 'valor') com nome FORTE: qualquer valor
           '''((([A-Za-z0-9_.-]*[_.-])?([Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Pp][Aa][Ss][Ss]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])|(([Xx]-|[Pp][Rr][Oo][Xx][Yy]-)?[Aa][Uu][Tt][Hh][Oo][Rr][Ii][Zz][Aa][Tt][Ii][Oo][Nn])))''[[:space:]]*,[[:space:]]*[Ee]?''[^'']*''', E'''\\1'', ''[omitido]''', 'g'),
           -- S5p2: par com nome sensível e valor que NÃO é enum
           '''([A-Za-z0-9_-]*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])[A-Za-z0-9_-]*)''[[:space:]]*,[[:space:]]*[Ee]?''(?!([a-z]+(_[a-z]+)*)?'')[^'']*''', E'''\\1'', ''[omitido]''', 'g'),
           -- S5p3: par com aspas dobradas dentro de literal (EXECUTE '... ''apikey'', ''valor'' ...')
           '''''([A-Za-z0-9_-]*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])[A-Za-z0-9_-]*)''''[[:space:]]*,[[:space:]]*''''[^'']*''''', E'''''\\1'''', ''''[omitido]''''', 'g')
           else regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
           coalesce(t.original, ''),
           -- M1: credenciais em URL (esquema://usuario:senha@host)
           '(://)[^/@[:space:]"'']+@', E'\\1[omitido]@', 'g'),
           -- M1b: o mesmo em URL codificada, simples ou dupla (%3A%2F%2Fusuario%3Asenha%40host, %253A%252F%252F...%2540)
           '(%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff])[^/@[:space:]"''&?#]+(%(25)*40)', E'\\1[omitido]\\5', 'g'),
           -- M2: JWT completo (cabeçalho.carga.assinatura)
           'eyJ[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]*', '[omitido:jwt]', 'g'),
           -- M3a: prefixos conhecidos de chaves (Supabase, Stripe, GitHub, GitLab, Slack)
           '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|pk_live_|pk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-|xox[abprs]-)[A-Za-z0-9_.-]+', '[omitido:chave]', 'g'),
           -- M3b: formatos com estrutura (AWS, Google, SendGrid, Resend, OpenAI/Anthropic)
           'A(KIA|SIA)[A-Z0-9]{16}|AIza[0-9A-Za-z_-]{35}|SG[.][A-Za-z0-9_-]{16,}[.][A-Za-z0-9_-]{16,}|[[:<:]]re_[A-Za-z0-9_]{16,}|[[:<:]]sk-[A-Za-z0-9_-]{20,}', '[omitido:chave]', 'g'),
           -- M3c: webhooks cujo segredo está no caminho da URL (Slack, Discord, Telegram)
           '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[^[:space:]"''?#&]+', E'\\1[omitido]', 'g'),
           -- M4: Bearer / Basic, com espaço literal ou codificado (%20, %2520, +) e concatenação ('Bearer ' || 'valor')
           '(bearer|basic)([[:space:]]|%(25)*20|[+])+(''[[:space:]]*[|][|][[:space:]]*'')?([^[:space:]"'',;}&%]|%(25)*(?!(2[0Cc6]|7[Dd]|22|27|3[Bb]))[0-9A-Fa-f]{2})+', E'\\1 [omitido]', 'gi'),
           -- M5: nome sensível + separador LITERAL (= : := =>, sem confundir o cast ::); o nome aceita _ - . codificados e pode vir seguido de aspas, cast (::text) e parênteses; preserva "Bearer [omitido]" já mascarado por M4
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=|:(?!:))[[:space:]]*)(?!(bearer|basic)[[:space:]]+[[]omitido)("[^"]*"|''[^'']*''|[^[:space:],&;}"'')]+)', E'\\1\\2[omitido]', 'gi'),
           -- M5e: nome sensível + separador CODIFICADO (%3D %3A, simples ou duplo); valor entre %22...%22 ou até delimitador codificado
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*)(?!(bearer|basic)[[:space:]]+[[]omitido)("[^"]*"|''[^'']*''|%(25)*22([^%]|%(25)*(?!22)[0-9A-Fa-f]{2})*%(25)*22|([^[:space:],&;}"'')%]|%(25)*(?!(2[0Cc6]|7[Dd]|22|27|3[Bb]))[0-9A-Fa-f]{2})+)', E'\\1\\2[omitido]', 'gi'),
           -- M6a: sequência opaca longa (40+ base64url com dígito)
           '(?=[A-Za-z0-9_+=-]*[0-9])[A-Za-z0-9_+=-]{40,}', '[omitido:longo]', 'g'),
           -- M6b: sequência opaca longa (40+ base64 com dígito)
           '(?=[A-Za-z0-9+/]*[0-9])[A-Za-z0-9+/]{40,}={0,2}', '[omitido:longo]', 'g'),
           -- M7: hexadecimal longo (32+)
           '[0-9A-Fa-f]{32,}', '[omitido:hex]', 'g'),
           -- M8: literal SQL opaco entre aspas simples (24+ caracteres, com letra e dígito), mesmo sem nome sensível
           '''(?=[A-Za-z0-9_+/=.-]*[0-9])(?=[A-Za-z0-9_+/=.-]*[A-Za-z])[A-Za-z0-9_+/=.-]{24,}''', '''[omitido:literal]''', 'g'),
           -- M5b: pares jsonb_build_object('nome', 'valor') com nome sensível
           '''([A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*)''[[:space:]]*,[[:space:]]*''[^'']*''', E'''\\1'', ''[omitido]''', 'gi'),
           -- M5d (revisão 7): declaração PL/pgSQL 'nome tipo := literal' (o tipo separa o nome do separador)
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([[:space:]]+(constant[[:space:]]+)?[a-z_][a-z0-9_.]*([[:space:]]+(varying|precision))?([(][0-9, ]*[)])?([[][]])?([[:space:]]+not[[:space:]]+null)?)[[:space:]]*(:=|=|default[[:space:]])[[:space:]]*)([Ee]?''[^'']*''|"[^"]*")', E'\\1\\2[omitido]', 'gi')
         end as mascarado
  from classificados t
),
seguros as (
  select m.id, m.caminho, m.original, m.campo_sql, m.modo, m.motivo_modo_texto,
         case
           when m.modo = 'acl' then m.original
           when m.modo = 'sql' and (m.mascarado ~ '((([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([_.-]|%(25)*(5[Ff]|2[Dd]|2[Ee])))?([Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Pp][Aa][Ss][Ss]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])|(([Xx]-|[Pp][Rr][Oo][Xx][Yy]-)?[Aa][Uu][Tt][Hh][Oo][Rr][Ii][Zz][Aa][Tt][Ii][Oo][Nn]))([[:space:]]+([Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*([[:space:]]+([Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?([(][0-9, ]*[)])?([[][]])?([[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*[(]*(?<=^[^'']*(''[^'']*''[^'']*)*)(?![Ee]?[''"]([Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)[Ee]?[''"][A-Za-z0-9]'
            or m.mascarado ~ '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([[:space:]]+([Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*([[:space:]]+([Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?([(][0-9, ]*[)])?([[][]])?([[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*[(]*(?<=^[^'']*(''[^'']*''[^'']*)*)(?![Ee]?[''"]([Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)(?![Ee]?''([a-z]+(_[a-z]+)*)?''|"([a-z]+(_[a-z]+)*)?")[Ee]?[''"][A-Za-z0-9]'
            or m.mascarado ~ '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*(?<=^[^'']*''([^'']*''[^'']*'')*[^'']*)(?![''"]{0,2}([Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)[''"]{0,2}[A-Za-z0-9]'
            or m.mascarado ~ '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([[:space:]]+([Cc][Oo][Nn][Ss][Tt][Aa][Nn][Tt][[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*([[:space:]]+([Vv][Aa][Rr][Yy][Ii][Nn][Gg]|[Pp][Rr][Ee][Cc][Ii][Ss][Ii][Oo][Nn]))?([(][0-9, ]*[)])?([[][]])?([[:space:]]+[Nn][Oo][Tt][[:space:]]+[Nn][Uu][Ll][Ll])?)?(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=(?!>)|:(?![:=])|[Dd][Ee][Ff][Aa][Uu][Ll][Tt](?=[[:space:]]))[[:space:]]*(?<=^[^'']*(''[^'']*''[^'']*)*)(?!(([a-z_][a-z0-9_]*|(NULL|TRUE|FALSE|CASE|ANY|ALL|SOME|NOT|EXISTS|ARRAY|ROW|NEW|OLD|DEFAULT|COALESCE|NULLIF|GREATEST|LEAST|CURRENT_DATE|CURRENT_TIMESTAMP|CURRENT_USER|SESSION_USER|LOCALTIMESTAMP)|[A-Z][A-Z_]*(?=[[:space:]]*[(.]))([.][A-Za-z_][A-Za-z0-9_]*)*(?![A-Za-z0-9_$])|-?[0-9]{1,5}([.][0-9]+)?(?![A-Za-z0-9_.])|[$][0-9]+(?![0-9])|[(]|[''"]|[Ee]''|[[]))(?![''"]{0,2}([Bb][Ee][Aa][Rr][Ee][Rr]|[Bb][Aa][Ss][Ii][Cc])[[:space:]]+[[]omitido)[A-Za-z0-9]'
            or m.mascarado ~ '''(([A-Za-z0-9_.-]*[_.-])?([Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll][Ss]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd]|[Aa][Pp][Ii][Kk][Ee][Yy]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss][Ww][Dd]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Tt][Oo][Kk][Ee][Nn]|[Pp][Aa][Ss][Ss]|[Aa][Uu][Tt][Hh]|[Kk][Ee][Yy]|[Pp][Ww][Dd]|[Jj][Ww][Tt])|(([Xx]-|[Pp][Rr][Oo][Xx][Yy]-)?[Aa][Uu][Tt][Hh][Oo][Rr][Ii][Zz][Aa][Tt][Ii][Oo][Nn]))''[[:space:]]*,[[:space:]]*[Ee]?''[^''[]'
            or m.mascarado ~ '''[A-Za-z0-9_-]*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])[A-Za-z0-9_-]*''[[:space:]]*,[[:space:]]*[Ee]?''(?!([a-z]+(_[a-z]+)*)?'')[^''[]'
            or m.mascarado ~ '''''[A-Za-z0-9_-]*([Aa][Uu][Tt][Hh]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Kk][Ee][Yy]|[Pp][Aa][Ss][Ss]|[Pp][Ww][Dd]|[Ss][Ii][Gg][Nn][Aa][Tt][Uu][Rr][Ee]|[Cc][Oo][Oo][Kk][Ii][Ee]|[Ss][Ee][Ss][Ss][Ii][Oo][Nn]|[Cc][Rr][Ee][Dd][Ee][Nn][Tt][Ii][Aa][Ll])[A-Za-z0-9_-]*''''[[:space:]]*,[[:space:]]*''''[^''[]'
            or m.mascarado ~* 'eyJ[A-Za-z0-9_-]{8,}'
            or m.mascarado ~* '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-)'
            or m.mascarado ~* '[[:<:]]sk-[A-Za-z0-9_-]{20,}'
            or m.mascarado ~* '(bearer|basic)([[:space:]]|%(25)*20|[+])+[A-Za-z0-9]'
            or m.mascarado ~* '(bearer|basic)[[:space:]]*''[[:space:]]*[|][|][[:space:]]*''[A-Za-z0-9]'
            or m.mascarado ~* '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*(%(25)*22|["''])?(?!(bearer|basic)[[:space:]]+[[]omitido)[A-Za-z0-9]'
            or m.mascarado ~* '://[^/@[:space:]]+:[^/@[:space:]]+@'
            or m.mascarado ~* '%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff][^/@[:space:]]+%(25)*3[Aa][^/@[:space:]]+%(25)*40'
            or m.mascarado ~* '%(25)*(3[0-9]|4[1-9A-Fa-f]|5[0-9Aa]|6[1-9A-Fa-f]|7[0-9Aa])'
            or m.mascarado ~* '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[A-Za-z0-9]')
             then '[omitido: possível segredo não mascarado com segurança]'
           when m.modo = 'texto' and (m.mascarado ~* 'eyJ[A-Za-z0-9_-]{8,}'
            or m.mascarado ~* '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-)'
            or m.mascarado ~* '[[:<:]]sk-[A-Za-z0-9_-]{20,}'
            or m.mascarado ~* '(bearer|basic)([[:space:]]|%(25)*20|[+])+[A-Za-z0-9]'
            or m.mascarado ~* '(bearer|basic)[[:space:]]*''[[:space:]]*[|][|][[:space:]]*''[A-Za-z0-9]'
            or m.mascarado ~* '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=|:(?!:)|%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*(%(25)*22|["''])?(?!(bearer|basic)[[:space:]]+[[]omitido)[A-Za-z0-9]'
            or m.mascarado ~* '://[^/@[:space:]]+:[^/@[:space:]]+@'
            or m.mascarado ~* '%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff][^/@[:space:]]+%(25)*3[Aa][^/@[:space:]]+%(25)*40'
            or m.mascarado ~* '%(25)*(3[0-9]|4[1-9A-Fa-f]|5[0-9Aa]|6[1-9A-Fa-f]|7[0-9Aa])'
            or m.mascarado ~* '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[A-Za-z0-9]'
            or m.mascarado ~* '''[A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*''[[:space:]]*,[[:space:]]*''[^''[]'
            or m.mascarado ~* '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*([[:space:]]+(constant[[:space:]]+)?[a-z_][a-z0-9_.]*([[:space:]]+(varying|precision))?([(][0-9, ]*[)])?([[][]])?([[:space:]]+not[[:space:]]+null)?)[[:space:]]*(:=|=|default[[:space:]])[[:space:]]*[Ee]?[''"][A-Za-z0-9]')
             then '[omitido: possível segredo não mascarado com segurança]'
           else m.mascarado
         end as texto_seguro
  from mascarados m
),
alteradas as (
  select s.id, s.caminho, s.texto_seguro,
         row_number() over (partition by s.id order by s.caminho) as n
  from seguros s
  where s.texto_seguro is distinct from s.original
),
reconstrucao as (
  select b.id, 0::bigint as n, b.resultado as doc
  from b0 b
  union all
  select r.id, r.n + 1, jsonb_set(r.doc, a.caminho, to_jsonb(a.texto_seguro))
  from reconstrucao r
  join alteradas a on a.id = r.id and a.n = r.n + 1
),
protegido as (
  select distinct on (r.id) r.id, r.doc
  from reconstrucao r
  order by r.id, r.n desc
),
contagem as (
  select s.id,
         count(*) filter (where s.texto_seguro is distinct from s.original) as textos_alterados_pela_mascara,
         count(*) filter (where s.texto_seguro like '[omitido: %') as textos_omitidos_inteiros,
         count(*) filter (where s.modo = 'sql') as campos_sql_lidos_por_contexto,
         count(*) filter (where s.campo_sql and s.modo = 'texto') as campos_sql_em_modo_texto,
         coalesce(jsonb_agg(jsonb_build_object(
             'caminho', array_to_string(s.caminho, '.'),
             'modo', s.modo,
             'motivo_do_modo_texto', s.motivo_modo_texto,
             'situacao', case when s.original like '[omitido: %' then 'omitido inteiro pela própria consulta'
                              when s.texto_seguro like '[omitido: %' then 'omitido inteiro'
                              when s.texto_seguro is distinct from s.original
                                then 'mascarado em ' || regexp_count(s.texto_seguro, '[[]omitido') || ' trecho(s)'
                              else 'intacto' end)
           order by s.caminho)
           filter (where s.texto_seguro is distinct from s.original or s.texto_seguro like '[omitido: %'
                    or (s.campo_sql and s.modo = 'texto')), '[]'::jsonb)
           as textos_nao_exibidos_integralmente
  from seguros s
  group by s.id
)
-- ===== FIM DO MOTOR =====
,
classificado as (
  select c.*, p.doc ->> c.campo as obtido, s.modo as modo_obtido, s.motivo_modo_texto,
         case when (p.doc ->> c.campo) = c.entrada then 'INALTERADO'
              when (p.doc ->> c.campo) like '[omitido: %' then 'OMITIDO'
              else 'MASCARADO' end as classe_obtida
  from casos c
  join protegido p on p.id = c.id
  join seguros s on s.id = c.id and s.caminho = array[c.campo]
),
avaliado as (
  select k.*,
         coalesce((select bool_and(position(x in k.obtido) = 0) from unnest(string_to_array(nullif(k.segredos,''), '||')) x), true) as segredo_ausente,
         coalesce((select bool_and(position(x in k.obtido) > 0) from unnest(string_to_array(nullif(k.deve_permanecer,''), '||')) x), true) as estrutura_preservada
  from classificado k
)
select id, grupo, campo, condicao, entrada, esperado, classe_obtida, obtido, modo_esperado, modo_obtido,
       motivo_modo_texto, segredo_ausente, estrutura_preservada,
       (classe_obtida = esperado and segredo_ausente and estrutura_preservada
        and (modo_esperado = '' or modo_esperado = modo_obtido)) as aprovado
from avaliado
order by array_position(array['157-texto','157-sql','r7','r7-complemento','r7-complemento2'], grupo), id;

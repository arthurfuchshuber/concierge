-- Testes da máscara do bloco 4 com valores FICTÍCIOS. Nenhuma credencial real.
-- Gerado por mktest.py a partir de: bloco4.sql (cadeia de máscaras e detector residual copiados
-- byte a byte) e casos-teste.tsv (entradas e resultados esperados, congelados antes da execução).
-- SHA-256 da cadeia copiada: 19096ed76bcd7ad852a8e5f563183e0127f2c6f3efad118bed490341697d5b8e
-- SHA-256 do detector copiado: 9e120efa4e344d8c74f23629b23a8c3f8928adf791468407ac608ef58fc0f918
-- Somente leitura: um único SELECT sobre uma lista VALUES.
with casos(id, condicao, entrada, segredos, esperado, deve_permanecer) as (values
('P01', 'JWT completo solto', 'token antigo eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM fim', 'InR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9', 'MASCARADO', 'token antigo||fim'),
('P02', 'Authorization: Bearer em JSON', '{"Authorization":"Bearer FAKEtoken123abcDEF456"}', 'FAKEtoken123abcDEF456', 'MASCARADO', 'Authorization'),
('P03', 'Authorization: Bearer com JWT em headers:=', 'headers:=''{"Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM"}''::jsonb', 'JIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic', 'MASCARADO', 'headers:='),
('P04', 'cabeçalho apikey em JSON', '{"apikey":"fakeShortKey99"}', 'fakeShortKey99', 'MASCARADO', 'apikey'),
('P05', 'apikey em jsonb_build_object', 'jsonb_build_object(''apikey'', ''fakeShortKey77'', ''Content-Type'', ''application/json'')', 'fakeShortKey77', 'MASCARADO', '''Content-Type'', ''application/json'''),
('P06', 'Authorization em jsonb_build_object', 'jsonb_build_object(''Authorization'', ''Bearer fakeTok55'', ''x'', 1)', 'fakeTok55', 'MASCARADO', '''x'', 1'),
('P07', 'cabeçalho x-api-key', '{"x-api-key": "FAKEXAPIKEY0001"}', 'FAKEXAPIKEY0001', 'MASCARADO', 'x-api-key'),
('P08', 'prefixo sb_secret_', 'key sb_secret_FAKEfakeFAKE1234567890abc', 'FAKEfakeFAKE1234567890abc', 'MASCARADO', ''),
('P09', 'prefixo sb_publishable_', 'sb_publishable_FAKEpub0987654321zzz', 'FAKEpub0987654321zzz', 'MASCARADO', ''),
('P10', 'Stripe sk_live_', 'sk_live_FAKE51Habcdefghijklmnop', 'FAKE51Habcdefghijklmnop', 'MASCARADO', ''),
('P11', 'GitHub ghp_', 'ghp_FAKEaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'FAKEaaaaaaaa', 'MASCARADO', ''),
('P12', 'AWS AKIA', 'aws AKIAFAKEFAKEFAKE1234 ok', 'AKIAFAKEFAKEFAKE1234', 'MASCARADO', 'aws||ok'),
('P13', 'Google AIza', 'AIzaFAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE123', 'AIzaFAKEFAKEFAKE', 'MASCARADO', ''),
('P14', 'parâmetro de URL api_key', 'https://api.example.com/v1/x?api_key=FAKEQ1234&lang=pt', 'FAKEQ1234', 'MASCARADO', '&lang=pt'),
('P15', 'parâmetro de URL apikey', 'https://api.example.com/v1/x?apikey=FAKEQ5678', 'FAKEQ5678', 'MASCARADO', 'api.example.com'),
('P16', 'parâmetro de URL token', 'https://h.example.com/cb?id=7&token=FAKETOK9', 'FAKETOK9', 'MASCARADO', 'id=7'),
('P17', 'parâmetro de URL key', 'https://maps.example.com/api?key=FAKEKEYZ&q=a', 'FAKEKEYZ', 'MASCARADO', '&q=a'),
('P18', 'parâmetro de URL password', 'https://h.example.com/login?user=a&password=FAKEPASS1', 'FAKEPASS1', 'MASCARADO', 'user=a'),
('P19', 'URL de conexão postgres com senha', 'postgresql://app_user:FAKEdbPass!@db.example.com:5432/postgres', 'FAKEdbPass||app_user', 'MASCARADO', 'db.example.com:5432'),
('P20', 'URL https com usuário e senha', 'https://admin:FAKEhttpPw@hooks.example.com/x', 'FAKEhttpPw', 'MASCARADO', 'hooks.example.com/x'),
('P21', 'conninfo password=', 'host=db.example.com user=app password=FAKEconnPw dbname=postgres', 'FAKEconnPw', 'MASCARADO', 'dbname=postgres'),
('P22', 'return_message com JWT após Bearer', 'ERROR: 401 invalid token "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM"', 'GciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ', 'MASCARADO', 'ERROR: 401'),
('P23', 'return_message com apikey em JSON', 'response: {"message":"bad","apikey":"FAKERET111"}', 'FAKERET111', 'MASCARADO', '"message":"bad"'),
('P24', 'segredo opaco longo (base64)', 'secretvalue FAKEbase64QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo0123456789', 'QUJDREVGR0hJSktMTU5PUFFSU1RV', 'MASCARADO', 'secretvalue'),
('P25', 'hexadecimal longo', 'sig 0123456789abcdef0123456789abcdef0123', '0123456789abcdef0123456789abcdef', 'MASCARADO', 'sig'),
('P26', 'Authorization: Basic', 'Authorization: Basic RkFLRTpGQUtFcGFzcw==', 'RkFLRTpGQUtFcGFzcw', 'MASCARADO', ''),
('P27', 'client_secret em formulário', 'grant_type=client_credentials&client_secret=FAKECS42', 'FAKECS42', 'MASCARADO', 'grant_type=client_credentials'),
('P28', 'cabeçalho em texto (apikey: valor)', 'apikey: FAKEhdr31', 'FAKEhdr31', 'MASCARADO', ''),
('P29', 'service_role_key em JSON', '{"service_role_key": "FAKEsrk77"}', 'FAKEsrk77', 'MASCARADO', ''),
('P30', 'atribuição plpgsql :=', 'v_secret := ''FAKEplsql1'';', 'FAKEplsql1', 'MASCARADO', ''),
('P31', 'argumento nomeado =>', 'fn(api_key => ''FAKEnamed2'')', 'FAKEnamed2', 'MASCARADO', 'fn('),
('P32', 'cabeçalho customizado X-Custom-Auth', '{"X-Custom-Auth": "FAKEcust3"}', 'FAKEcust3', 'MASCARADO', ''),
('P33', 'cookie de sessão', 'Cookie: session=FAKEsess4', 'FAKEsess4', 'MASCARADO', ''),
('P34', 'return_message com senha em conninfo', 'could not connect: password=FAKEret5 host=x', 'FAKEret5', 'MASCARADO', 'could not connect'),
('P35', 'JWT truncado em 2 partes (rede de segurança)', 'falha: token eyJhbGciOiJIUzI1NiJ9.eyJmYWtlIjp0cnVlfQ no cabeçalho', 'eyJmYWtlIjp0cnVlfQ', 'OMITIDO', ''),
('P36', 'sb_secret_ partido por quebra de linha (rede de segurança)', 'x sb_secret_
FAKEbroken6', 'FAKEbroken6', 'OMITIDO', ''),
('N01', 'comando sem segredo (http_post só com URL)', 'select net.http_post(url:=''https://abcd.supabase.co/functions/v1/auto-checkout-scan'', body:=''{}''::jsonb)', '', 'INALTERADO', ''),
('N02', 'cabeçalho Content-Type', 'jsonb_build_object(''Content-Type'', ''application/json'')', '', 'INALTERADO', ''),
('N03', 'return_message comum', '1 row', '', 'INALTERADO', ''),
('N04', 'erro sem segredo', 'ERROR: function net.http_post(url => text) does not exist', '', 'INALTERADO', ''),
('N05', 'UUID com hífens', 'property 6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b ok', '', 'INALTERADO', ''),
('N06', 'SQL simples e agenda', 'select public.run_auto_checkout_scan(); -- */5 * * * *', '', 'INALTERADO', ''),
('N07', 'URL com parâmetros inofensivos', 'https://api.example.com/v1/x?lang=pt&page=2', '', 'INALTERADO', ''),
('N08', 'corpo JSON inofensivo', 'body:=''{"kind":"checkout","range":"today"}''::jsonb', '', 'INALTERADO', ''),
('N09', 'leitura do Vault pelo nome', '(select decrypted_secret from vault.decrypted_secrets where name = ''cron_url'')', '', 'INALTERADO', ''),
('N10', 'timeout e Content-Type', 'timeout_milliseconds := 5000, headers := jsonb_build_object(''Content-Type'', ''application/json'')', '', 'INALTERADO', ''),
('C01', 'combinação: URL com senha + token na query + Bearer concatenado + apikey sb_secret no mesmo comando', 'select net.http_post(url:=''https://u:FAKEc1pw@x.example.com/f?token=FAKEc1tok'', headers:=jsonb_build_object(''Authorization'',''Bearer ''||''FAKEc1bear'', ''apikey'',''sb_secret_FAKEc1sb000000''))', 'FAKEc1pw||FAKEc1tok||FAKEc1bear||FAKEc1sb000000', 'MASCARADO', 'net.http_post||x.example.com/f'),
('C02', 'dois JWTs diferentes no mesmo texto', 'old=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ1ZX0.ZmFrZXNpZ25hdHVyZWZha2VzaWduYXR1cmUxMjM new=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlMiJ9.RkFLRXNpZ25hdHVyZTJGQUtF', 'yb2xlIjoic2VydmljZV9yb2xlIiwiZmFrZSI6dHJ||dWIiOiJmYWtlMiJ9.RkF', 'MASCARADO', ''),
('C03', 'return_message com Bearer e apikey', '{"error":"forbidden","sent":{"Authorization":"Bearer FAKEc3bear","apikey":"FAKEc3key"}}', 'FAKEc3bear||FAKEc3key', 'MASCARADO', '"error":"forbidden"'),
('C04', 'mesmo segredo repetido três vezes', 'apikey=FAKEc4rep; retry apikey=FAKEc4rep; final apikey=FAKEc4rep', 'FAKEc4rep', 'MASCARADO', 'retry||final'),
('C05', 'URL com senha, token na query e fragmento', 'https://svc:FAKEc5pw@h.example.com/p?a=1&access_token=FAKEc5tok#frag', 'FAKEc5pw||FAKEc5tok', 'MASCARADO', 'h.example.com/p||a=1'),
('C06', 'JWT + Stripe + AWS na mesma linha de erro', 'ERROR jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlMiJ9.RkFLRXNpZ25hdHVyZTJGQUtF stripe=sk_test_FAKEc6abcdefghijkl aws=AKIAFAKEC6FAKEC61234', 'dWIiOiJmYWtlMiJ9.RkF||FAKEc6abcdefghijkl||AKIAFAKEC6FAKEC61234', 'MASCARADO', 'ERROR'),
('V01', 'AUTHORIZATION: BEARER em maiúsculas', 'AUTHORIZATION: BEARER FAKEv1up', 'FAKEv1up', 'MASCARADO', ''),
('V02', 'ApiKey= com maiúsculas mistas', 'ApiKey=FAKEv2mix', 'FAKEv2mix', 'MASCARADO', ''),
('V03', 'Password: com inicial maiúscula', 'Password: FAKEv3pw', 'FAKEv3pw', 'MASCARADO', ''),
('V04', 'SB_SECRET_ em maiúsculas (prefixo fora do padrão)', 'SB_SECRET_FAKEv4uppercase', 'FAKEv4uppercase', 'OMITIDO', ''),
('V05', 'bearer em minúsculas', 'bearer fakev5lower', 'fakev5lower', 'MASCARADO', ''),
('V06', 'APIKEY em JSON maiúsculo', '{"APIKEY":"FAKEv6"}', 'FAKEv6', 'MASCARADO', ''),
('V07', 'Sk_Live_ com maiúsculas mistas', 'Sk_Live_FAKEv7mixedcase', 'FAKEv7mixedcase', 'OMITIDO', ''),
('V08', 'x-API-Key: com maiúsculas mistas', 'x-API-Key: FAKEv8hdr', 'FAKEv8hdr', 'MASCARADO', ''),
('U01', 'token dentro de URL codificada (%3F, %3D, %26)', 'https://h.example.com/cb?next=%2Fpay%3Ftoken%3DFAKEu1tok%26x%3D1', 'FAKEu1tok', 'MASCARADO', 'h.example.com/cb'),
('U02', 'usuário e senha em URL codificada (%3A%2F%2F ... %40)', 'https://h.example.com/r?redirect=https%3A%2F%2Fadmin%3AFAKEu2pw%40h2.example.com%2Fx', 'FAKEu2pw', 'MASCARADO', 'h2.example.com'),
('U03', 'Authorization%3A%20Bearer%20 codificado', 'headers=Authorization%3A%20Bearer%20FAKEu3tok', 'FAKEu3tok', 'MASCARADO', 'headers='),
('U04', 'nome do parâmetro codificado (api%5Fkey)', 'https://h.example.com/x?api%5Fkey=FAKEu4', 'FAKEu4', 'MASCARADO', 'h.example.com/x'),
('U05', 'JSON codificado (%22apikey%22%3A%22...%22)', 'q=%7B%22apikey%22%3A%22FAKEu5%22%7D', 'FAKEu5', 'MASCARADO', 'q=%7B'),
('U06', 'separador codificado em minúsculas (%3d)', 'https://h.example.com/x?state=1&token%3dFAKEu6lower', 'FAKEu6lower', 'MASCARADO', 'state=1'),
('U07', 'Bearer com + (formulário codificado)', 'Authorization=Bearer+FAKEu7plus', 'FAKEu7plus', 'MASCARADO', ''),
('W01', 'Slack webhook (segredo no caminho)', 'https://hooks.slack.com/services/T0FAKE/B0FAKE/FAKEslackPathSecret', 'T0FAKE||FAKEslackPathSecret', 'MASCARADO', 'hooks.slack.com/services/'),
('W02', 'Discord webhook (segredo no caminho)', 'https://discord.com/api/webhooks/123456/FAKEdiscordTok', 'FAKEdiscordTok', 'MASCARADO', 'discord.com/api/webhooks/'),
('W03', 'Telegram bot (token no caminho)', 'https://api.telegram.org/bot123456:FAKEtgTok/sendMessage', 'FAKEtgTok', 'MASCARADO', 'api.telegram.org/bot'),
('W04', 'OpenAI sk-proj-', 'key sk-proj-FAKEFAKEFAKEFAKEFAKE1234', 'FAKEFAKEFAKEFAKEFAKE1234', 'MASCARADO', 'key'),
('W05', 'Anthropic sk-ant-', 'sk-ant-api03-FAKEFAKEFAKEFAKEFAKE', 'FAKEFAKEFAKEFAKEFAKE', 'MASCARADO', ''),
('W06', 'Resend re_', 'send re_FAKE1234567890abcdef ok', 'FAKE1234567890abcdef', 'MASCARADO', 'send||ok'),
('Q01', 'palavra com ''key'' sem separador', 'keyboard layout updated', '', 'INALTERADO', ''),
('Q02', 'palavra ''tokens'' em texto', 'tokens processados 12', '', 'INALTERADO', ''),
('Q03', '''password'' em frase', 'password reset email sent to guest', '', 'INALTERADO', ''),
('Q04', 'caminho com ''keys''', '/rest/v1/rpc/get_api_keys_count', '', 'INALTERADO', ''),
('Q05', 'nome longo de função sem dígito (>40 caracteres)', 'select public.reconcile_superseded_stays_and_postponed_checkouts_for_all()', '', 'INALTERADO', ''),
('Q06', '''sk-'' no meio de palavra', 'risk-assessment-report', '', 'INALTERADO', ''),
('Q07', '''re_'' no meio de identificador', 'ignore_conflicts_on_insert_or_update', '', 'INALTERADO', ''),
('Q08', '''eyJ'' curto em prosa', 'prefixo eyJ indica JSON', '', 'INALTERADO', ''),
('Q09', 'prefixo parecido com sb_', 'sb_temp_table', '', 'INALTERADO', ''),
('Q10', 'pk_ que não é chave Stripe', 'pk_id = 42', '', 'INALTERADO', ''),
('Q11', 'AKIA em minúsculas (não é chave AWS)', 'akiafakefakefake1234', '', 'INALTERADO', ''),
('Q12', 'sk- curto', 'sk-short', '', 'INALTERADO', ''),
('Q13', 'métrica com sinal de igual', 'status=succeeded duration=1532ms', '', 'INALTERADO', ''),
('Q14', 'URL de função Supabase sem segredo', 'https://abcd.supabase.co/functions/v1/auto-checkout-scan', '', 'INALTERADO', ''),
('Q15', 'data e hora ISO', 'timestamp 2026-12-07T20:25:38Z', '', 'INALTERADO', ''),
('Q16', 'concatenação de objetos JSON inofensivos', 'jsonb_build_object(''Content-Type'',''application/json'') || jsonb_build_object(''x-run'',''1'')', '', 'INALTERADO', ''),
('F01', 'falso positivo aceito: ''basic'' em prosa', 'basic plan activated', '', 'MASCARADO', 'activated'),
('F02', 'falso positivo aceito: nome com ''key'' e separador', 'monkey=banana', '', 'MASCARADO', 'monkey='),
('F03', 'falso positivo aceito: ''author'' contém ''auth''', 'author_id=42', '', 'MASCARADO', 'author_id='),
('F04', 'falso positivo aceito: UUID sem hífens (32 hex)', 'id a1b2c3d4e5f60718293a4b5c6d7e8f90', '', 'MASCARADO', 'id'),
('F05', 'falso positivo aceito: Bearer concatenado com Vault perde só o literal ''Bearer ''', 'jsonb_build_object(''Authorization'', ''Bearer '' || (select decrypted_secret from vault.decrypted_secrets where name = ''service_key''))', '', 'MASCARADO', 'vault.decrypted_secrets||''service_key'''),
('F06', 'falso positivo aceito: identificador longo com dígito', 'public.reconcile_superseded_stays_v2_and_postponed_checkouts', '', 'MASCARADO', 'public.'),
('E01', 'limitação: segredo curto sem nome nem prefixo', 'valor X9fAkE7q', '', 'INALTERADO', ''),
('E02', 'limitação: sequência longa sem dígito (40+)', 'QUJDREVGRhSktMTUPUFFSURVVldYWVphYmNkZWZnaGlqaxtABCDEFGHIJ', '', 'INALTERADO', ''),
('K01', 'nome com _ codificado (%5F) e parâmetro seguinte', 'https://h.example.com/x?client%5Fsecret=FAKEk01&lang=pt', 'FAKEk01', 'MASCARADO', 'client%5Fsecret||&lang=pt'),
('K02', 'nome com _ codificado em minúsculas (%5f)', 'https://h.example.com/x?api%5fkey=FAKEk02', 'FAKEk02', 'MASCARADO', 'api%5fkey'),
('K03', 'token em URL aninhada (%3F, %3D, %26) preservando o parâmetro seguinte', 'next=%2Fcb%3Ftoken%3DFAKEk03%26lang%3Dpt', 'FAKEk03', 'MASCARADO', 'next=%2Fcb%3Ftoken%3D||%26lang%3Dpt'),
('K04', 'JSON codificado com apikey, hex em minúsculas (%7b %22 %3a)', 'q=%7b%22apikey%22%3a%22FAKEk04%22%7d', 'FAKEk04', 'MASCARADO', 'q=%7b%22apikey%22%3a||%7d'),
('K05', 'JSON codificado com authorization e Bearer%20', 'h=%7B%22authorization%22%3A%22Bearer%20FAKEk05%22%7D', 'FAKEk05', 'MASCARADO', 'authorization||%7D'),
('K06', 'JSON codificado com token e outro campo depois', '%7B%22token%22%3A%22FAKEk06%22%2C%22x%22%3A%221%22%7D', 'FAKEk06', 'MASCARADO', '%22token%22%3A||%2C%22x%22%3A%221%22%7D'),
('K07', 'JSON codificado com SECRET em maiúsculas', '%7B%22SECRET%22%3A%22FAKEk07%22%7D', 'FAKEk07', 'MASCARADO', '%22SECRET%22%3A'),
('K08', 'JSON codificado com maiúsculas e minúsculas misturadas (%7b ... %3A ... %7D)', '%7b%22ApiKey%22%3A%22FAKEk08%22%7D', 'FAKEk08', 'MASCARADO', 'ApiKey'),
('K09', 'token em URL aninhada com codificação dupla (%253D)', 'r=https%253A%252F%252Fh.example.com%252Fcb%253Ftoken%253DFAKEk09', 'FAKEk09', 'MASCARADO', 'h.example.com'),
('K10', 'usuário e senha em URL aninhada com codificação dupla (%253A ... %2540)', 'r=https%253A%252F%252Fadm%253AFAKEk10%2540h.example.com%252Fx', 'FAKEk10', 'MASCARADO', 'h.example.com'),
('K11', 'nome sensível partido por letra codificada (to%6Ben): máscara não reconhece, detector residual omite', 'x=to%6Ben%3DFAKEk11', 'FAKEk11', 'OMITIDO', ''),
('K12', 'nome sensível inteiro codificado (%61%70%69%6B%65%79): detector residual omite', '%61%70%69%6B%65%79%3DFAKEk12', 'FAKEk12', 'OMITIDO', ''),
('K13', 'separador e espaço codificados (apikey%3A%20valor)', 'apikey%3A%20FAKEk13', 'FAKEk13', 'MASCARADO', 'apikey%3A'),
('K14', '_ codificado com separador de codificação dupla (api%5Fkey%253D)', 'api%5Fkey%253DFAKEk14', 'FAKEk14', 'MASCARADO', 'api%5Fkey%253D'),
('K15', 'password em query aninhada entre outros parâmetros', 'cb=%3Fuser%3Da%26password%3DFAKEk15%26lang%3Dpt', 'FAKEk15', 'MASCARADO', 'user%3Da||%26lang%3Dpt'),
('K16', 'Bearer com %2B dentro do token', 'Authorization: Bearer abc%2BFAKEk16', 'FAKEk16', 'MASCARADO', ''),
('K17', 'legítimo: acento codificado em UTF-8 (%C3%A9)', 'https://h.example.com/x?q=caf%C3%A9&lang=pt', '', 'INALTERADO', ''),
('K18', 'legítimo: caminho e query aninhados sem nome sensível', 'next=%2Fdashboard%3Ftab%3Dreservas', '', 'INALTERADO', ''),
('K19', 'legítimo: JSON codificado sem nome sensível', 'q=%7B%22kind%22%3A%22checkout%22%7D', '', 'INALTERADO', ''),
('K20', 'legítimo: texto codificado com vírgula e %25', 'msg=sucesso%20total%2C%20100%25', '', 'INALTERADO', ''),
('K21', 'legítimo: nome com ''key'' codificado sem separador', 'name=monkey%5Fpatch', '', 'INALTERADO', ''),
('K22', 'legítimo: padrões de LIKE e formato de data no comando', 'select to_char(now(), ''YYYY-MM-DD'') where jobname like ''%ops-push%''', '', 'INALTERADO', ''),
('K23', 'legítimo: caminho codificado contendo ''keys'' sem separador', 'path=%2Fapi%2Fkeys%2Flist', '', 'INALTERADO', ''),
('K24', 'aspas codificadas sem fechamento: máscara não reconhece, detector residual omite', 'auth%3D%22FAKEk24', 'FAKEk24', 'OMITIDO', ''),
('K25', 'Bearer com espaço de codificação dupla (%2520)', 'Bearer%2520FAKEk25', 'FAKEk25', 'MASCARADO', ''),
('R01', E'referência \\1 em M1 (URL com credencial) preservada nos dois modos', 'postgresql://u:FAKEr01@db.example.com/x', 'FAKEr01', 'MASCARADO', 'postgresql://[omitido]@db.example.com/x'),
('R02', E'referências \\1 e \\5 em M1b (URL codificada)', 'r=https%3A%2F%2Fu%3AFAKEr02%40h.example.com', 'FAKEr02', 'MASCARADO', 'r=https%3A%2F%2F[omitido]%40h.example.com'),
('R03', E'referências \\1 e \\5 em M1b (codificação dupla)', 'r=https%253A%252F%252Fu%253AFAKEr03%2540h.example.com', 'FAKEr03', 'MASCARADO', 'r=https%253A%252F%252F[omitido]%2540h.example.com'),
('R04', E'referência \\1 em M3c (webhook)', 'https://hooks.slack.com/services/T0/B0/FAKEr04', 'FAKEr04', 'MASCARADO', 'https://hooks.slack.com/services/[omitido]'),
('R05', E'referência \\1 em M4 (Bearer)', 'Authorization: Bearer FAKEr05', 'FAKEr05', 'MASCARADO', 'Bearer [omitido]'),
('R06', E'referências \\1 e \\2 em M5 (query string)', 'https://h.example.com/x?api_key=FAKEr06&lang=pt', 'FAKEr06', 'MASCARADO', 'https://h.example.com/x?api_key=[omitido]&lang=pt'),
('R07', E'referências \\1 e \\2 em M5e (separador codificado)', 'next=%2Fcb%3Ftoken%3DFAKEr07%26lang%3Dpt', 'FAKEr07', 'MASCARADO', 'next=%2Fcb%3Ftoken%3D[omitido]%26lang%3Dpt'),
('R08', E'referência \\1 em M5b (jsonb_build_object)', 'jsonb_build_object(''apikey'', ''FAKEr08'', ''x'', 1)', 'FAKEr08', 'MASCARADO', 'jsonb_build_object(''apikey'', ''[omitido]'', ''x'', 1)'),
('R09', 'referências em M5 com := e literal entre aspas', 'v_secret := ''FAKEr09'';', 'FAKEr09', 'MASCARADO', 'v_secret := [omitido];'),
('R10', E'referência \\1 em M4 (Basic)', 'Authorization: Basic RkFLRXIxMA==', 'RkFLRXIxMA', 'MASCARADO', 'Basic [omitido]'),
('D01', 'definição de função com apikey literal no cabeçalho', 'perform net.http_post(url := ''https://x.example.com/f'', headers := jsonb_build_object(''apikey'', ''FAKEd01''));', 'FAKEd01', 'MASCARADO', 'perform net.http_post(url := ''https://x.example.com/f'', headers := jsonb_build_object(''apikey'', ''[omitido]''));'),
('D02', 'definição legítima de guarda (permissão e erro)', 'if not has_member_permission(v_owner, auth.uid(), ''operation_edit'') then raise exception ''sem permissão'' using errcode = ''42501''; end if;', '', 'INALTERADO', ''),
('D03', 'falso positivo aceito: variável v_token recebe função', 'v_token := gen_random_uuid()::text;', '', 'MASCARADO', 'v_token := ||)::text;'),
('D04', 'definição de função com senha em conninfo', 'perform dblink_connect(''host=db.example.com user=app password=FAKEd04'');', 'FAKEd04', 'MASCARADO', 'host=db.example.com user=app'),
('D05', 'definição legítima com RAISE e format', 'raise notice ''chegada % em %'', v_id, v_data;', '', 'INALTERADO', ''),
('D06', 'definição legítima com LIKE', 'where jobname like ''%auto-checkout%'' and status = ''failed''', '', 'INALTERADO', ''),
('D07', 'expressão de política legítima', '(user_can_access_property(property_id) AND has_member_permission(owner_id, auth.uid(), ''operation_edit''::member_permission))', '', 'INALTERADO', ''),
('D08', 'expressão de política comparando cabeçalho com literal secreto (formato pg_get_expr)', '((current_setting(''request.headers''::text, true))::json ->> ''x-api-key''::text) = ''FAKEd08''::text', 'FAKEd08', 'MASCARADO', '->> ''x-api-key''::text)'),
('D09', 'definição de gatilho com webhook no argumento', 'CREATE TRIGGER t AFTER UPDATE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.notify_hook(''https://hooks.slack.com/services/T0/B0/FAKEd09'')', 'FAKEd09', 'MASCARADO', 'EXECUTE FUNCTION public.notify_hook(''https://hooks.slack.com/services/'),
('D10', 'valor padrão de coluna com chave Stripe', '''sk_live_FAKEd10abcdefghijkl''::text', 'FAKEd10abcdefghijkl', 'MASCARADO', '::text'),
('D11', 'definição de índice legítima', 'CREATE UNIQUE INDEX uq_x ON public.guest_arrival_status USING btree (log_id, kind) WHERE (status <> ''cancelled''::text)', '', 'INALTERADO', ''),
('D12', 'restrição CHECK legítima', 'CHECK ((status = ANY (ARRAY[''pending''::text, ''done''::text, ''no_show''::text])))', '', 'INALTERADO', ''),
('D13', 'jobname arbitrário contendo segredo', 'auto-checkout token=FAKEd13', 'FAKEd13', 'MASCARADO', 'auto-checkout token='),
('D14', 'jobname legítimo', 'auto-checkout-scan', '', 'INALTERADO', ''),
('D15', 'schedule legítimo', '*/5 * * * *', '', 'INALTERADO', ''),
('D16', 'nome de papel legítimo', 'authenticator', '', 'INALTERADO', ''),
('D17', 'nome de parâmetro legítimo', 'pgrst.db_max_rows', '', 'INALTERADO', ''),
('D18', 'status do pg_cron', 'succeeded', '', 'INALTERADO', ''),
('D19', 'leitura do Vault pelo nome dentro de função', 'select decrypted_secret into v_key from vault.decrypted_secrets where name = ''ops_push_key'';', '', 'INALTERADO', ''),
('D20', 'falso positivo aceito: v_secret recebe current_setting', 'v_secret := current_setting(''app.settings.jwt_secret'');', '', 'MASCARADO', '''app.settings.jwt_secret'')'),
('D21', 'literal opaco longo sem nome sensível dentro de função', 'v_hook := ''Ab12Cd34Ef56Gh78Ij90Kl12'';', 'Ab12Cd34Ef56Gh78Ij90Kl12', 'MASCARADO', 'v_hook := '),
('D22', 'falso positivo aceito: UUID literal em função', 'if auth.uid() = ''6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b''::uuid then', '', 'MASCARADO', 'if auth.uid() = ||::uuid then'),
('D23', 'literal de versão legítimo curto', 'v_versao := ''system.2026-12-06.1'';', '', 'INALTERADO', ''),
('E03', 'limitação: literal secreto curto ANTES do nome sensível', '(''FAKEe03''::text = ((current_setting(''request.headers''::text, true))::json ->> ''apikey''::text))', '', 'INALTERADO', ''),
('E04', 'literal secreto longo antes do nome sensível (pego pelo literal opaco)', '(''Zz98Yy87Xx76Ww65Vv54Uu43''::text = ((current_setting(''request.headers''::text, true))::json ->> ''apikey''::text))', 'Zz98Yy87Xx76Ww65Vv54Uu43', 'MASCARADO', '->> ''apikey''::text')
),
mascarados as (
  select c.*, regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
           coalesce(c.entrada, ''),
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
           '''([A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*)''[[:space:]]*,[[:space:]]*''[^'']*''', E'''\\1'', ''[omitido]''', 'gi') as mascarado
  from casos c
),
final as (
  select m.*,
         ((m.mascarado ~* 'eyJ[A-Za-z0-9_-]{8,}'
            or m.mascarado ~* '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-)'
            or m.mascarado ~* '[[:<:]]sk-[A-Za-z0-9_-]{20,}'
            or m.mascarado ~* '(bearer|basic)([[:space:]]|%(25)*20|[+])+[A-Za-z0-9]'
            or m.mascarado ~* '(bearer|basic)[[:space:]]*''[[:space:]]*[|][|][[:space:]]*''[A-Za-z0-9]'
            or m.mascarado ~* '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=|:(?!:)|%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*(%(25)*22|["''])?(?!(bearer|basic)[[:space:]]+[[]omitido)[A-Za-z0-9]'
            or m.mascarado ~* '://[^/@[:space:]]+:[^/@[:space:]]+@'
            or m.mascarado ~* '%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff][^/@[:space:]]+%(25)*3[Aa][^/@[:space:]]+%(25)*40'
            or m.mascarado ~* '%(25)*(3[0-9]|4[1-9A-Fa-f]|5[0-9Aa]|6[1-9A-Fa-f]|7[0-9Aa])'
            or m.mascarado ~* '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[A-Za-z0-9]'
            or m.mascarado ~* '''[A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*''[[:space:]]*,[[:space:]]*''[^''[]')) as residual_acionado
  from mascarados m
),
avaliado as (
  select f.*,
         case when f.residual_acionado then '[omitido: possível segredo não mascarado com segurança]' else f.mascarado end as obtido
  from final f
),
classificado as (
  select a.*,
         case when a.obtido = a.entrada then 'INALTERADO'
              when a.obtido like '[omitido: %' then 'OMITIDO'
              else 'MASCARADO' end as classe_obtida,
         coalesce((select bool_and(position(s in a.obtido) = 0) from unnest(string_to_array(nullif(a.segredos,''), '||')) s), true) as segredo_ausente,
         coalesce((select bool_and(position(s in a.obtido) > 0) from unnest(string_to_array(nullif(a.deve_permanecer,''), '||')) s), true) as estrutura_preservada
  from avaliado a
)
select id, condicao, entrada, esperado, classe_obtida, obtido, mascarado as saida_da_mascara_antes_do_detector,
       residual_acionado, segredo_ausente, estrutura_preservada,
       (classe_obtida = esperado and segredo_ausente and estrutura_preservada) as aprovado
from classificado
order by array_position(array['P','N','C','V','U','K','R','D','W','Q','F','E'], left(id,1)), id;

-- Testes da máscara do bloco 4 (revisão 4) com valores FICTÍCIOS. Nenhuma credencial real.
-- A cadeia de máscaras e o detector residual abaixo são copiados automaticamente do bloco4.sql.
-- Somente leitura: um único SELECT sobre uma lista VALUES.
-- esperado: MASCARADO (segredo some e o resto útil fica), OMITIDO (campo inteiro omitido),
--           INALTERADO (texto sai idêntico).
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
('E02', 'limitação: sequência longa sem dígito (40+)', 'QUJDREVGRhSktMTUPUFFSURVVldYWVphYmNkZWZnaGlqaxtABCDEFGHIJ', '', 'INALTERADO', '')
),
mascarados as (
  select c.*, regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
           coalesce(c.entrada, ''),
           -- M1: credenciais em URL (esquema://usuario:senha@host)
           '(://)[^/@[:space:]"'']+@', '\1[omitido]@', 'g'),
           -- M1b: o mesmo em URL codificada (%3A%2F%2Fusuario%3Asenha%40host)
           '(%3[Aa]%2[Ff]%2[Ff])[^/@[:space:]"''&?#]+%40', '\1[omitido]%40', 'g'),
           -- M2: JWT completo (cabeçalho.carga.assinatura)
           'eyJ[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]*', '[omitido:jwt]', 'g'),
           -- M3: prefixos conhecidos de chaves (Supabase, Stripe, GitHub, GitLab, Slack, AWS, Google, SendGrid, Resend, OpenAI/Anthropic)
           '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|pk_live_|pk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-|xox[abprs]-)[A-Za-z0-9_.-]+', '[omitido:chave]', 'g'),
           'A(KIA|SIA)[A-Z0-9]{16}|AIza[0-9A-Za-z_-]{35}|SG[.][A-Za-z0-9_-]{16,}[.][A-Za-z0-9_-]{16,}|[[:<:]]re_[A-Za-z0-9_]{16,}|[[:<:]]sk-[A-Za-z0-9_-]{20,}', '[omitido:chave]', 'g'),
           -- M3c: webhooks cujo segredo está no caminho da URL (Slack, Discord, Telegram)
           '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[^[:space:]"''?#&]+', '\1[omitido]', 'g'),
           -- M4: esquemas de autorização (Bearer / Basic), também com espaço codificado (%20 ou +)
           --     e com concatenação literal ('Bearer ' || 'valor')
           '(bearer|basic)([[:space:]]|%20|[+])+(''[[:space:]]*[|][|][[:space:]]*'')?[^[:space:]"'',;}&]+', '\1 [omitido]', 'gi'),
           -- M5: pares nome=valor, nome: valor, nome := valor ou nome => valor cujo NOME contém auth, token, secret,
           --     key, pass, pwd, signature, cookie, session ou credential (cabeçalhos, JSON, query string, conninfo),
           --     inclusive com separador codificado (%3D, %3A)
           '(^|[^A-Za-z0-9_])([A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*(%22|")?''?[[:space:]]*(:=|=>|[:=]|%3[Dd]|%3[Aa])([[:space:]]|%20)*)("[^"]*"|''[^'']*''|[^[:space:],&;}"'')]+)',
           '\1\2[omitido]', 'gi'),
           -- M6: sequências opacas longas (base64/base64url com 40+ caracteres e ao menos um dígito;
           --     o dígito evita apagar nomes longos de funções como reconcile_superseded_stays_...)
           '(?=[A-Za-z0-9_+=-]*[0-9])[A-Za-z0-9_+=-]{40,}', '[omitido:longo]', 'g'),
           '(?=[A-Za-z0-9+/]*[0-9])[A-Za-z0-9+/]{40,}={0,2}', '[omitido:longo]', 'g'),
           -- M7: hexadecimal longo (32+), típico de segredos e assinaturas
           '[0-9A-Fa-f]{32,}', '[omitido:hex]', 'g'),
           -- M5b: pares no formato jsonb_build_object('nome', 'valor') com nome sensível
           '''([A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*)''[[:space:]]*,[[:space:]]*''[^'']*''',
           '''\1'', ''[omitido]''', 'gi') as mascarado
  from casos c
),
final as (
  select m.*,
         case when (m.mascarado ~* 'eyJ[A-Za-z0-9_-]{8,}'
            or m.mascarado ~* '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-)'
            or m.mascarado ~* '[[:<:]]sk-[A-Za-z0-9_-]{20,}'
            or m.mascarado ~* '(bearer|basic)([[:space:]]|%20|[+])+[A-Za-z0-9]'
            or m.mascarado ~* '(bearer|basic)[[:space:]]*''[[:space:]]*[|][|][[:space:]]*''[A-Za-z0-9]'
            or m.mascarado ~* '[A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*(%22|")?''?[[:space:]]*(:=|=>|[:=]|%3[Dd]|%3[Aa])([[:space:]]|%20)*(%22|["''])?[A-Za-z0-9]'
            or m.mascarado ~* '://[^/@[:space:]]+:[^/@[:space:]]+@'
            or m.mascarado ~* '%3[Aa]%2[Ff]%2[Ff][^/@[:space:]]+%3[Aa][^/@[:space:]]+%40'
            or m.mascarado ~* '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[A-Za-z0-9]'
            or m.mascarado ~* '''[A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*''[[:space:]]*,[[:space:]]*''[^''[]') then '[omitido: possível segredo não mascarado com segurança]' else m.mascarado end as obtido
  from mascarados m
),
avaliado as (
  select f.*,
         case when f.obtido = f.entrada then 'INALTERADO'
              when f.obtido like '[omitido: %' then 'OMITIDO'
              else 'MASCARADO' end as classe_obtida,
         coalesce((select bool_and(position(s in f.obtido) = 0) from unnest(string_to_array(nullif(f.segredos,''), '||')) s), true) as segredo_ausente,
         coalesce((select bool_and(position(s in f.obtido) > 0) from unnest(string_to_array(nullif(f.deve_permanecer,''), '||')) s), true) as estrutura_preservada
  from final f
)
select id, condicao, entrada, esperado, classe_obtida, obtido, segredo_ausente, estrutura_preservada,
       (classe_obtida = esperado and segredo_ausente and estrutura_preservada) as aprovado
from avaliado
order by array_position(array['P','N','C','V','U','W','Q','F','E'], left(id,1)), id;

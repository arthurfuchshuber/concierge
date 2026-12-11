# R9A · casos adversariais: resultado da execução (motor r9 exato, comparado ao r8)

Gerado por `mktabelas.py` a partir de `adversariais-r9-on.csv` e `adversariais-r8-on.csv` (psql --csv). Casos congelados no commit `a83434a`, antes da execução.
ON e OFF idênticos byte a byte: r8 True, r9 True.

| ID | Condição | Classe r9 | Segredo ausente r9 | Estrutura | Situação r9 | Situação r8 | Saída r9 |
|---|---|---|---|---|---|---|---|
| F01 | FP: authenticated em ANY (forma gravada) | INALTERADO | t | t | **ok** | ok | `(auth.role() = ANY (ARRAY['authenticated'::text, 'service_role'::text]))` |
| F02 | FP: authenticated em grupo AND | INALTERADO | t | t | **ok** | ok | `((auth.role() = 'authenticated'::text) AND (status = 'active'::text))` |
| F03 | FP: awaiting_authorization e outro status (gravado) | INALTERADO | t | t | **ok** | ok | `(status = ANY (ARRAY['awaiting_authorization'::text, 'approved'::text]))` |
| F04 | FP: authorization_issue em grupo AND | INALTERADO | t | t | **ok** | ok | `((kind = 'authorization_issue'::text) AND (severity = 'high'::text))` |
| F05 | FP: authorization_issue em linha de IN | INALTERADO | t | t | **ok** | ok | `select (kind, sev) in (('authorization_issue', 'high'));` |
| F06 | FP: cookieConsent em grupo AND | MASCARADO | t | f | **falso positivo** | ok | `((k = 'cookieConsent'::text) AND (v = '[omitido]'::text))` |
| F07 | FP: cookieConsent em linha de IN | MASCARADO | t | f | **falso positivo** | ok | `select (k, v) in (('cookieConsent', '[omitido]'));` |
| F08 | FP: sessionTimeout em grupo AND | MASCARADO | t | f | **falso positivo** | ok | `((k = 'sessionTimeout'::text) AND (v = '[omitido]'::text))` |
| F09 | FP: sessionTimeout em linha de IN | MASCARADO | t | f | **falso positivo** | ok | `select (k, v) in (('sessionTimeout', '[omitido]'));` |
| F10 | FP: OAuthProvider em grupo AND | MASCARADO | t | f | **falso positivo** | ok | `((k = 'OAuthProvider'::text) AND (v = '[omitido]'::text))` |
| F11 | FP: OAuthProvider em linha de IN | MASCARADO | t | f | **falso positivo** | ok | `select (k, v) in (('OAuthProvider', '[omitido]'));` |
| F12 | FP: lista de status (gravada) | INALTERADO | t | t | **ok** | ok | `(status = ANY (ARRAY['pending'::text, 'confirmed'::text, 'checked_in'::text, 'checked_out'::text, 'canceled'::text]))` |
| F13 | FP: lista de status com credentials_released_* | MASCARADO | t | f | **falso positivo** | falso positivo | `(status = ANY (ARRAY['credentials_released_pending'::text, '[omitido]'::text]))` |
| F14 | FP: grupo AND com credentials_released_pending | MASCARADO | t | f | **falso positivo** | ok | `((status = 'credentials_released_pending'::text) AND (kind = '[omitido]'::text))` |
| F15 | FP: grupo AND com token_hint (nome fraco componente inteiro) | MASCARADO | t | f | **falso positivo** | ok | `((kind = 'token_hint'::text) AND (status = '[omitido]'::text))` |
| F17 | FP: grupo AND com keyboard | INALTERADO | t | t | **ok** | ok | `((device = 'keyboard'::text) AND (layout = 'abnt'::text))` |
| F18 | FP: grupo OR com passport (pass dentro de palavra) | INALTERADO | t | t | **ok** | ok | `((doc_type = 'passport'::text) OR (doc_type = 'rg'::text))` |
| F19 | FP: price_keys (r7) | MASCARADO | t | f | **falso positivo** | ok | `((p.k = 'price_keys'::text) AND (p.v = '[omitido]'::text))` |
| F20 | FP: lease_token comparado a coluna | INALTERADO | t | t | **ok** | ok | `((lease_token = v.lease_token) AND (status = 'leased'::text))` |
| L1a | L1: conjunto intermediário com 5 níveis entre o nome e o alvo | INALTERADO | f | t | **VAZA** | VAZA | `((k = 'clientSecret'::text) AND (((((n = 1))))) AND (v = 'deepvalone'::text))` |
| L1b | L1: alvo com 5 níveis de parênteses | MASCARADO | t | t | **ok** | VAZA | `((k = 'clientSecret'::text) AND (((((v = '[omitido]'::text))))))` |
| L1c | L1: alvo dentro de funções aninhadas (coalesce/lower/btrim) | INALTERADO | f | t | **VAZA** | VAZA | `((k = 'refreshToken'::text) AND (COALESCE(lower(btrim((v)::text)), ''::text) = lower(btrim(upper('deepvalthree'::text)))))` |
| L1d | L1: nome dentro de 4 níveis e alvo no grupo de fora | INALTERADO | f | t | **VAZA** | VAZA | `((((((k = 'apiKey'::text))))) AND (v = 'deepvalfour'::text))` |
| L1e | L1: forma invertida com conjunto intermediário de 5 níveis | INALTERADO | f | t | **VAZA** | VAZA | `((v = 'deepvalfive'::text) AND (((((n = 1))))) AND (k = 'privateKey'::text))` |
| L1f | L1: código escrito à mão, alvo com 4 níveis | MASCARADO | t | t | **ok** | VAZA | `select (k = 'clientSecret') and ((((v = '[omitido]'))));` |
| L2a | L2: ANY(ARRAY) antes do nome sensível | INALTERADO | f | t | **VAZA** | VAZA | `((v = ANY (ARRAY['anyvalone'::text, 'anyvaltwo'::text])) AND (k = 'clientSecret'::text))` |
| L2b | L2: IN de valores (gravado como ANY) antes do nome, coluna varchar | INALTERADO | f | t | **VAZA** | VAZA | `((((v)::text = ANY ((ARRAY['anyvalthree'::character varying, 'anyvalfour'::character varying])::text[])) AND ((k)::text = 'refreshToken'::text))` |
| L2c | L2: literal de array {..} antes do nome | INALTERADO | f | t | **VAZA** | VAZA | `((v = ANY ('{anyvalfive,anyvalsix}'::text[])) AND (k = 'apiKey'::text))` |
| L2d | L2: código escrito à mão, IN antes do nome | INALTERADO | f | t | **VAZA** | VAZA | `select v in ('anyvalseven', 'anyvaleight') and k = 'clientSecret';` |
| L2e | L2 (controle, simétrico): ANY depois do nome | MASCARADO | t | t | **ok** | VAZA | `((k = 'clientSecret'::text) AND (v = ANY (ARRAY['[omitido]'::text, '[omitido]'::text])))` |
| L3a | L3: linha (valor, nome) fora de IN | INALTERADO | f | t | **VAZA** | VAZA | `select ('invvalone', 'clientSecret');` |
| L3b | L3: VALUES (valor, nome) num INSERT com colunas neutras | INALTERADO | f | t | **VAZA** | VAZA | `insert into public.settings (v, k) values ('invvaltwo', 'apiKey');` |
| L3c | L3: ROW(valor, nome) comparado | INALTERADO | f | t | **VAZA** | VAZA | `select row(v, k) = row('invvalthree', 'refreshToken');` |
| L3d | L3: array [valor, nome] | INALTERADO | f | t | **VAZA** | VAZA | `select array['invvalfour', 'privateKey'];` |
| L3e | L3: chamada de função (valor, nome) | INALTERADO | f | t | **VAZA** | VAZA | `perform public.save_setting('invvalfive', 'clientSecret');` |
| L3f | L3: jsonb_build_object com o nome sensível como VALOR de outra chave | INALTERADO | f | t | **VAZA** | VAZA | `select jsonb_build_object('invvalsix', 'apiKey');` |
| L4a | L4: clientkey em linha de IN | INALTERADO | f | t | **VAZA** | VAZA | `select (k, v) in (('clientkey', 'sufvalone'));` |
| L4b | L4: smtppass em linha de IN | INALTERADO | f | t | **VAZA** | VAZA | `select (k, v) in (('smtppass', 'sufvaltwo'));` |
| L4c | L4: basicauth em linha de IN | INALTERADO | f | t | **VAZA** | VAZA | `select (k, v) in (('basicauth', 'sufvalthree'));` |
| L4d | L4: usersession em linha de IN | INALTERADO | f | t | **VAZA** | VAZA | `select (k, v) in (('usersession', 'sufvalfour'));` |
| L4e | L4: trackingcookie em linha de IN | INALTERADO | f | t | **VAZA** | VAZA | `select (k, v) in (('trackingcookie', 'sufvalfive'));` |
| L4f | L4: CLIENTKEY em linha de IN | INALTERADO | f | t | **VAZA** | VAZA | `select (k, v) in (('CLIENTKEY', 'sufvalsix'));` |
| L4g | L4: SMTPPASS em linha de IN | INALTERADO | f | t | **VAZA** | VAZA | `select (k, v) in (('SMTPPASS', 'sufvalseven'));` |
| L4h | L4: clientkey na forma gravada (grupo AND) | INALTERADO | f | t | **VAZA** | VAZA | `((k = 'clientkey'::text) AND (v = 'sufvaleight'::text))` |
| L4i | L4: smtppass na forma gravada (grupo AND) | INALTERADO | f | t | **VAZA** | VAZA | `((k = 'smtppass'::text) AND (v = 'sufvalnine'::text))` |
| L4j | L4: basicauth na forma gravada (grupo AND) | INALTERADO | f | t | **VAZA** | VAZA | `((k = 'basicauth'::text) AND (v = 'sufvalten'::text))` |
| L4k | L4: usersession na forma gravada (grupo AND) | INALTERADO | f | t | **VAZA** | VAZA | `((k = 'usersession'::text) AND (v = 'sufvaleleven'::text))` |
| L4l | L4: trackingcookie na forma gravada (grupo AND) | INALTERADO | f | t | **VAZA** | VAZA | `((k = 'trackingcookie'::text) AND (v = 'sufvaltwelve'::text))` |
| L4m | L4 (controle): clientkey fora de IN (PNAMEX) | MASCARADO | t | t | **ok** | ok | `select jsonb_build_object('clientkey', '[omitido]');` |

## Totais

| Grupo | r9 | r8 |
|---|---|---|
| L1 | VAZA: 4, ok: 2 | VAZA: 6 |
| L2 | VAZA: 4, ok: 1 | VAZA: 5 |
| L3 | VAZA: 6 | VAZA: 6 |
| L4 | VAZA: 12, ok: 1 | VAZA: 12, ok: 1 |
| F | falso positivo: 10, ok: 9 | falso positivo: 1, ok: 18 |

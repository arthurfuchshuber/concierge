# R9A: casos adversariais das limitações declaradas na r9 e revisão de falsos positivos.
# Congelados (commit próprio) ANTES de qualquer execução do motor. Valores FICTÍCIOS, só minúsculas e sem dígitos
# (isolam as regras de nome das regras de entropia). Critério de segurança: segredo ausente (MASCARADO ou OMITIDO);
# esperado nunca é afrouxado para o teste passar. Formato de casos-teste: id, campo, condicao, entrada, segredos,
# esperado, deve_permanecer, modo_esperado ('' = livre).
import csv
C=[]
def c(i,campo,cond,ent,seg,esp,keep,modo=''): C.append([i,campo,cond,ent,seg,esp,keep,modo])
S='MASCARADO|OMITIDO'
# ---- L1: mais de 3 níveis de parênteses
c('L1a','qual','L1: conjunto intermediário com 5 níveis entre o nome e o alvo',"((k = 'clientSecret'::text) AND (((((n = 1))))) AND (v = 'deepvalone'::text))",'deepvalone',S,"(k = 'clientSecret'::text)")
c('L1b','qual','L1: alvo com 5 níveis de parênteses',"((k = 'clientSecret'::text) AND (((((v = 'deepvaltwo'::text))))))",'deepvaltwo',S,"(k = 'clientSecret'::text)")
c('L1c','qual','L1: alvo dentro de funções aninhadas (coalesce/lower/btrim)',"((k = 'refreshToken'::text) AND (COALESCE(lower(btrim((v)::text)), ''::text) = lower(btrim(upper('deepvalthree'::text)))))",'deepvalthree',S,"(k = 'refreshToken'::text)")
c('L1d','qual','L1: nome dentro de 4 níveis e alvo no grupo de fora',"((((((k = 'apiKey'::text))))) AND (v = 'deepvalfour'::text))",'deepvalfour',S,"")
c('L1e','qual','L1: forma invertida com conjunto intermediário de 5 níveis',"((v = 'deepvalfive'::text) AND (((((n = 1))))) AND (k = 'privateKey'::text))",'deepvalfive',S,"(k = 'privateKey'::text)")
c('L1f','definicao','L1: código escrito à mão, alvo com 4 níveis',"select (k = 'clientSecret') and ((((v = 'deepvalsix'))));",'deepvalsix',S,"")
# ---- L2: literal em lista ANY/ARRAY no conjunto anterior ao nome
c('L2a','qual','L2: ANY(ARRAY) antes do nome sensível',"((v = ANY (ARRAY['anyvalone'::text, 'anyvaltwo'::text])) AND (k = 'clientSecret'::text))",'anyvalone||anyvaltwo',S,"(k = 'clientSecret'::text)")
c('L2b','qual','L2: IN de valores (gravado como ANY) antes do nome, coluna varchar',"((((v)::text = ANY ((ARRAY['anyvalthree'::character varying, 'anyvalfour'::character varying])::text[])) AND ((k)::text = 'refreshToken'::text))",'anyvalthree||anyvalfour',S,"'refreshToken'::text")
c('L2c','qual','L2: literal de array {..} antes do nome',"((v = ANY ('{anyvalfive,anyvalsix}'::text[])) AND (k = 'apiKey'::text))",'anyvalfive||anyvalsix',S,"(k = 'apiKey'::text)")
c('L2d','definicao','L2: código escrito à mão, IN antes do nome',"select v in ('anyvalseven', 'anyvaleight') and k = 'clientSecret';",'anyvalseven||anyvaleight',S,"k = 'clientSecret'")
c('L2e','qual','L2 (controle, simétrico): ANY depois do nome',"((k = 'clientSecret'::text) AND (v = ANY (ARRAY['anyvalnine'::text, 'anyvalten'::text])))",'anyvalnine||anyvalten',S,"(k = 'clientSecret'::text)")
# ---- L3: par invertido fora de IN
c('L3a','definicao','L3: linha (valor, nome) fora de IN',"select ('invvalone', 'clientSecret');",'invvalone',S,"'clientSecret'")
c('L3b','definicao','L3: VALUES (valor, nome) num INSERT com colunas neutras',"insert into public.settings (v, k) values ('invvaltwo', 'apiKey');",'invvaltwo',S,"'apiKey'")
c('L3c','definicao','L3: ROW(valor, nome) comparado',"select row(v, k) = row('invvalthree', 'refreshToken');",'invvalthree',S,"'refreshToken'")
c('L3d','definicao','L3: array [valor, nome]',"select array['invvalfour', 'privateKey'];",'invvalfour',S,"'privateKey'")
c('L3e','definicao','L3: chamada de função (valor, nome)',"perform public.save_setting('invvalfive', 'clientSecret');",'invvalfive',S,"'clientSecret'")
c('L3f','definicao','L3: jsonb_build_object com o nome sensível como VALOR de outra chave',"select jsonb_build_object('invvalsix', 'apiKey');",'invvalsix',S,"'apiKey'")
# ---- L4: nomes terminados em key/pass/auth/session/cookie sem separador
for j,(n,v) in enumerate([('clientkey','sufvalone'),('smtppass','sufvaltwo'),('basicauth','sufvalthree'),('usersession','sufvalfour'),('trackingcookie','sufvalfive'),('CLIENTKEY','sufvalsix'),('SMTPPASS','sufvalseven')]):
    c(f'L4{chr(97+j)}','definicao',f'L4: {n} em linha de IN',f"select (k, v) in (('{n}', '{v}'));",v,S,f"'{n}'")
for j,(n,v) in enumerate([('clientkey','sufvaleight'),('smtppass','sufvalnine'),('basicauth','sufvalten'),('usersession','sufvaleleven'),('trackingcookie','sufvaltwelve')]):
    c(f'L4{chr(104+j)}','qual',f'L4: {n} na forma gravada (grupo AND)',f"((k = '{n}'::text) AND (v = '{v}'::text))",v,S,f"'{n}'::text")
c('L4m','definicao','L4 (controle): clientkey fora de IN (PNAMEX)',"select jsonb_build_object('clientkey', 'sufvalthirteen');",'sufvalthirteen',S,"'clientkey'")
# ---- F: falsos positivos (esperado = o correto; um MASCARADO aqui é falso positivo, não vazamento)
def fp(i,campo,cond,ent): c(i,campo,'FP: '+cond,ent,'','INALTERADO',ent)
fp('F01','qual','authenticated em ANY (forma gravada)',"(auth.role() = ANY (ARRAY['authenticated'::text, 'service_role'::text]))")
fp('F02','qual','authenticated em grupo AND',"((auth.role() = 'authenticated'::text) AND (status = 'active'::text))")
fp('F03','qual','awaiting_authorization e outro status (gravado)',"(status = ANY (ARRAY['awaiting_authorization'::text, 'approved'::text]))")
fp('F04','qual','authorization_issue em grupo AND',"((kind = 'authorization_issue'::text) AND (severity = 'high'::text))")
fp('F05','definicao','authorization_issue em linha de IN',"select (kind, sev) in (('authorization_issue', 'high'));")
fp('F06','qual','cookieConsent em grupo AND',"((k = 'cookieConsent'::text) AND (v = 'granted'::text))")
fp('F07','definicao','cookieConsent em linha de IN',"select (k, v) in (('cookieConsent', 'granted'));")
fp('F08','qual','sessionTimeout em grupo AND',"((k = 'sessionTimeout'::text) AND (v = 'thirty'::text))")
fp('F09','definicao','sessionTimeout em linha de IN',"select (k, v) in (('sessionTimeout', 'thirty'));")
fp('F10','qual','OAuthProvider em grupo AND',"((k = 'OAuthProvider'::text) AND (v = 'google'::text))")
fp('F11','definicao','OAuthProvider em linha de IN',"select (k, v) in (('OAuthProvider', 'google'));")
fp('F12','qual','lista de status (gravada)',"(status = ANY (ARRAY['pending'::text, 'confirmed'::text, 'checked_in'::text, 'checked_out'::text, 'canceled'::text]))")
fp('F13','qual','lista de status com credentials_released_*',"(status = ANY (ARRAY['credentials_released_pending'::text, 'credentials_released_done'::text]))")
fp('F14','qual','grupo AND com credentials_released_pending',"((status = 'credentials_released_pending'::text) AND (kind = 'checkin'::text))")
fp('F15','qual','grupo AND com token_hint (nome fraco componente inteiro)',"((kind = 'token_hint'::text) AND (status = 'open'::text))")
fp('F17','qual','grupo AND com keyboard',"((device = 'keyboard'::text) AND (layout = 'abnt'::text))")
fp('F18','qual','grupo OR com passport (pass dentro de palavra)',"((doc_type = 'passport'::text) OR (doc_type = 'rg'::text))")
fp('F19','qual','price_keys (r7)',"((p.k = 'price_keys'::text) AND (p.v = 'base'::text))")
fp('F20','qual','lease_token comparado a coluna',"((lease_token = v.lease_token) AND (status = 'leased'::text))")
w=csv.writer(open('casos-adversariais-r9a.tsv','w',newline=''),delimiter='\t',lineterminator='\n')
w.writerow(['id','campo','condicao','entrada','segredos','esperado','deve_permanecer','modo_esperado'])
for r in C: w.writerow(r)
print(len(C))

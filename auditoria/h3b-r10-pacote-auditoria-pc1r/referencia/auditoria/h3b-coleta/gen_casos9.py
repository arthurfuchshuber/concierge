# Revisão 9: casos congelados ANTES de qualquer mudança no motor da revisão 8 (commit cfaa756).
# Investigação dirigida: nomes sensíveis camelCase em pares ('nome', 'valor') dentro de IN (...) / = ANY (ARRAY[...]).
# K01–K10: casos pedidos pela auditoria (valores FAKE_SECRET_*), sem e com cast.
# K11–K40: mesmos caminhos com valores de baixa entropia (só minúsculas, sem dígito), para isolar a regra do par
#          das regras de literal opaco (S8), que mascaram os valores FAKE_SECRET_* por outro motivo.
# P01–P26: preservação legítima (a palavra sensível é parte de outra palavra) e controles.
# Colunas: id, campo, condicao, entrada, segredos (||), esperado, deve_permanecer (||), modo_esperado.
import csv
C=[]
def c(*r): C.append(list(r))
D='definicao'
# --- casos da auditoria (literalmente)
A=[('K01','apiKey','FAKE_SECRET_CAMELCASE_123'),('K02','ApiKey','FAKE_SECRET_CAMELCASE_456'),
   ('K03','clientSecret','FAKE_SECRET_CAMELCASE_789'),('K04','refreshToken','FAKE_SECRET_CAMELCASE_012'),
   ('K05','auth_hint','FAKE_SECRET_UNDERSCORE_123')]
for i,n,v in A:
    c(i,D,f'auditoria: par em IN com nome {n}, sem cast',f"select (k, v) in (('{n}', '{v}'));",v,'MASCARADO',f"select (k, v) in (('{n}', '||'));",'sql')
for j,(i,n,v) in enumerate(A):
    c(f'K{6+j:02d}',D,f'auditoria: par em IN com nome {n}, com cast',f"select (k, v) in (('{n}'::text, '{v}'::text));",v,'MASCARADO',f"select (k, v) in (('{n}'::text, '||'::text));",'sql')
# --- baixa entropia: isola a regra do par
L=[('K11','clientSecret','opensesame'),('K12','refreshToken','sunsetriver'),('K13','accessToken','bluemeadow'),
   ('K14','secretKey','quietharbor'),('K15','privateKey','amberforest'),('K16','authToken','silverlake'),
   ('K17','AuthToken','copperhill'),('K18','APIKey','velvetstorm'),('K19','clientSECRET','marbletide'),
   ('K20','dbPassword','gentlebreeze'),('K21','userPwd','crimsonfield'),('K22','jwtSecret','hollowpine'),
   ('K23','webhookSigningSecret','lanternmoon'),('K24','stripeApiKey','driftwoodbay'),('K25','apiKey','emberglow'),
   ('K26','sessionCookie','meadowlark'),('K27','oauth2Token','starlitvale')]
for i,n,v in L:
    c(i,D,f'par em IN, nome camelCase {n}, valor só minúsculas',f"select (k, v) in (('{n}', '{v}'));",v,'MASCARADO',f"select (k, v) in (('{n}', '||'));",'sql')
c('K28',D,'par em IN com cast nos dois lados',"select (k, v) in (('clientSecret'::text, 'riverstone'::text));",'riverstone','MASCARADO',"('clientSecret'::text, '||'::text)",'sql')
c('K29',D,'par em IN com cast varchar(40) só no valor',"select (k, v) in (('refreshToken', 'thornberry'::varchar(40)));",'thornberry','MASCARADO',"('refreshToken', '||'::varchar(40))",'sql')
c('K30',D,'par em IN com espaços e quebra de linha',"select (k, v) in ((  'clientSecret' ,\n   'pebblecreek'  ));",'pebblecreek','MASCARADO',"select (k, v) in ((  'clientSecret' ,||  ));",'sql')
c('K31',D,'par camelCase na 2ª linha da lista IN',"select (k, v) in (('mode', 'fast'), ('clientSecret', 'willowbend'));",'willowbend','MASCARADO',"('mode', 'fast')||('clientSecret', '||'));",'sql')
c('K32',D,'NOT IN com par camelCase',"select (k, v) not in (('refreshToken', 'frostvalley'));",'frostvalley','MASCARADO',"select (k, v) not in (('refreshToken', '||'));",'sql')
c('K33',D,'= ANY (ARRAY[...]) com nome camelCase seguido de valor',"select x = any (array['clientSecret', 'goldenrain']);",'goldenrain','MASCARADO',"select x = any (array['clientSecret', '||']);",'sql')
c('K34',D,'= ANY (ARRAY[...]) com casts',"select x = any (array['accessToken'::text, 'misthollow'::text]);",'misthollow','MASCARADO',"select x = any (array['accessToken'::text, '||'::text]);",'sql')
c('K35',D,'IN de valores simples (não linha) com nome camelCase',"select x in ('privateKey', 'cedarglen');",'cedarglen','MASCARADO',"select x in ('privateKey', '||');",'sql')
c('K36',D,'política (qual) com IN de linha e nome camelCase',"((k, v) IN (('clientSecret'::text, 'sablecove'::text)))",'sablecove','MASCARADO',"((k, v) IN (('clientSecret'::text, '||'::text)))",'sql')
c('K37',D,'IN de linha com camelCase em maiúsculas no fim (SECRET)',"select (k, v) in (('appSECRET', 'ivorytrail'));",'ivorytrail','MASCARADO',"select (k, v) in (('appSECRET', '||'));",'sql')
c('K38',D,'ALL (ARRAY[...]) com nome camelCase',"select x <> all (array['refreshToken', 'saffronpeak']);",'saffronpeak','MASCARADO',"select x <> all (array['refreshToken', '||']);",'sql')
c('K39',D,'IN dentro de PL/pgSQL (IF ... IN)',"BEGIN\n  IF (k, v) IN (('clientSecret', 'larkspurhill')) THEN\n    RETURN true;\n  END IF;\nEND",'larkspurhill','MASCARADO',"IF (k, v) IN (('clientSecret', '||')) THEN||RETURN true;||END IF;",'sql')
c('K40',D,'componente camelCase no início seguido de outro componente (tokenValue)',"select (k, v) in (('tokenValue', 'opalshore'));",'opalshore','MASCARADO',"select (k, v) in (('tokenValue', '||'));",'sql')
# --- preservação legítima (a palavra sensível NÃO é componente inteiro do nome)
def keep(i,cond,ent): c(i,D,cond,ent,'','INALTERADO',ent,'sql')
keep('P01','role em IN com authenticated (motivo da exceção)',"(auth.role() = ANY (ARRAY['authenticated'::text, 'service_role'::text]))")
keep('P02','IN com authenticated seguido de anon',"select r in ('authenticated', 'anon');")
keep('P03','IN com awaiting_authorization',"select status in ('awaiting_authorization', 'approved');")
keep('P04','IN com authorization_issue',"select kind in ('authorization_issue', 'other');")
keep('P05','camelCase: awaitingAuthorization (auth seguido de minúscula)',"select status in ('awaitingAuthorization', 'approved');")
keep('P06','camelCase: authorizationIssue',"select kind in ('authorizationIssue', 'other');")
keep('P07','keyboardLayout: key seguido de minúscula',"select (k, v) in (('keyboardLayout', 'qwerty'));")
keep('P08','monkey: key dentro de outra palavra',"select x in ('monkey', 'banana');")
keep('P09','tokenizerName: token seguido de minúscula',"select (k, v) in (('tokenizerName', 'bpe'));")
keep('P10','passengerCount: pass seguido de minúscula',"select (k, v) in (('passengerCount', 'adults'));")
keep('P11','passportCountry: pass seguido de minúscula',"select (k, v) in (('passportCountry', 'brazil'));")
keep('P12','secretaryName: secret seguido de minúscula',"select (k, v) in (('secretaryName', 'ana'));")
keep('P13','AUTHENTICATED em maiúsculas',"select r in ('AUTHENTICATED', 'ANON');")
keep('P14','TOKENIZER em maiúsculas',"select x in ('TOKENIZER', 'bpe');")
keep('P15','authenticatedUsers: auth seguido de minúscula',"select (k, v) in (('authenticatedUsers', 'all'));")
keep('P16','turkeyLeg: key dentro de turkey',"select (k, v) in (('turkeyLeg', 'roast'));")
keep('P17','sessionized: session seguido de minúscula',"select (k, v) in (('sessionized', 'yes'));")
keep('P18','IN de status sem nome sensível',"select status in ('pending', 'done', 'canceled');")
keep('P19','uso real de credentials_released_* (nome de coluna, não literal) ao lado de IN',"IF NEW.credentials_released_at IS NULL AND NEW.status IN ('confirmed', 'checked_in') THEN")
c('P27',D,'revisão independente A1: lista só de literais em que o 1º é componente inteiro (credentials): o 2º pode ser mascarado (conservador) ou ficar; o 1º tem de ficar',"(status = ANY (ARRAY['credentials_released_pending'::text, 'credentials_released_done'::text]))",'','MASCARADO|INALTERADO',"ARRAY['credentials_released_pending'::text, '",'sql')
keep('P20','authorName: auth seguido de minúscula (author)',"select (k, v) in (('authorName', 'maria'));")
keep('P21','compassHeading: pass dentro de compass',"select (k, v) in (('compassHeading', 'north'));")
keep('P22','literal vazio depois de nome camelCase continua visível',"select (k, v) in (('clientSecret', ''));")
keep('P23','hotkeyEnabled: key dentro de hotkey',"select (k, v) in (('hotkeyEnabled', 'yes'));")
keep('P24','bypassMode: pass dentro de bypass',"select (k, v) in (('bypassMode', 'manual'));")
# --- coerência snake_case × camelCase (componente inteiro em ambos: mesmo resultado)
c('P25',D,'coerência: cookie_consent (componente inteiro, separador): mascarado como na r8',"select (k, v) in (('cookie_consent', 'grantedall'));",'grantedall','MASCARADO',"select (k, v) in (('cookie_consent', '||'));",'sql')
c('P26',D,'coerência: cookieConsent (componente inteiro, camelCase): mesmo resultado do P25',"select (k, v) in (('cookieConsent', 'grantedallcamel'));",'grantedallcamel','MASCARADO',"select (k, v) in (('cookieConsent', '||'));",'sql')
# revisão independente (achado 3): todo caso MASCARADO exige o marcador [omitido na saída
for r in C:
    if r[5]=='MASCARADO': r[6]=(r[6]+'||' if r[6] else '')+'[omitido'
w=csv.writer(open('casos-teste-r9.tsv','w',newline=''),delimiter='\t',lineterminator='\n')
w.writerow(['id','campo','condicao','entrada','segredos','esperado','deve_permanecer','modo_esperado'])
for r in C: w.writerow(r)
print(len(C))

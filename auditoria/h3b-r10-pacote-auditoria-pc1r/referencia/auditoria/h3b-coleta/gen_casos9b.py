# Revisão 9, 2º conjunto: congelado ANTES da regra nova (achado da fixture da r9, depois da 1ª correção).
# O PostgreSQL reescreve "(k, v) IN (('nome', 'valor'))" em políticas (pg_policies.qual), CHECK, índices e defaults como
# "((k = 'nome'::text) AND (v = 'valor'::text))" (e NOT IN como "<> ... OR <> ..."). A estrutura de IN some; o nome
# sensível vira um valor comparado e o segredo fica no conjunto vizinho. Formas obtidas de pg_policies num banco local.
import csv
C=[]
def c(*r): C.append(list(r))
Q='qual'
def m(i,cond,ent,seg,keep): c(i,Q,cond,ent,seg,'MASCARADO',keep,'sql')   # keep = saída completa esperada
def k(i,cond,ent): c(i,Q,cond,ent,'','INALTERADO',ent,'sql')
m('X01','IN de linha reescrito pelo PostgreSQL: (k = nome) AND (v = valor)',"((k = 'clientSecret'::text) AND (v = 'opensesamex'::text))",'opensesamex',"((k = 'clientSecret'::text) AND (v = '[omitido]'::text))")
m('X02','IN de duas linhas reescrito: OR de ANDs; segredo na 2ª linha',"(((k = 'mode'::text) AND (v = 'serene'::text)) OR ((k = 'refreshToken'::text) AND (v = 'sunsetriverx'::text)))",'sunsetriverx',"(((k = 'mode'::text) AND (v = 'serene'::text)) OR ((k = 'refreshToken'::text) AND (v = '[omitido]'::text)))")
m('X03','NOT IN de linha reescrito: (k <> nome) OR (v <> valor)',"((k <> 'refreshToken'::text) OR (v <> 'frostvalleyx'::text))",'frostvalleyx',"((k <> 'refreshToken'::text) OR (v <> '[omitido]'::text))")
m('X04','IN de linha com ::"text" no CREATE POLICY: forma que o PostgreSQL grava (igual à X01, com privateKey)',"((k = 'privateKey'::text) AND (v = 'sedgecairnx'::text))",'sedgecairnx',"((k = 'privateKey'::text) AND (v = '[omitido]'::text))")
m('X05','IN de linha com CAST(... AS text) no CREATE POLICY: forma gravada (igual à X01, com refreshToken)',"((k = 'refreshToken'::text) AND (v = 'dunlinreachx'::text))",'dunlinreachx',"((k = 'refreshToken'::text) AND (v = '[omitido]'::text))")
m('X06','ordem invertida (valor antes do nome) reescrita',"((v = 'heronwashx'::text) AND (k = 'clientSecret'::text))",'heronwashx',"((v = '[omitido]'::text) AND (k = 'clientSecret'::text))")
m('X07','forma real da fixture: current_setting(...) nos dois lados',"(((current_setting('app.k'::text, true) = 'apiKeyPrimary'::text) AND (current_setting('app.v'::text, true) = 'fxrninepolicyx'::text)) OR ((current_setting('app.k'::text, true) = 'mode'::text) AND (current_setting('app.v'::text, true) = 'calm'::text)))",'fxrninepolicyx',"(((current_setting('app.k'::text, true) = 'apiKeyPrimary'::text) AND (current_setting('app.v'::text, true) = '[omitido]'::text)) OR ((current_setting('app.k'::text, true) = 'mode'::text) AND (current_setting('app.v'::text, true) = 'calm'::text)))")
c('X08','definicao','mesma forma escrita à mão numa função SQL (minúsculas, sem parênteses)',"select k = 'clientSecret' and v = 'tealharborx';",'tealharborx','MASCARADO',"select k = 'clientSecret' and v = '[omitido]';",'sql')
m('X09','nome em maiúsculas sem separador (CLIENTSECRET) reescrito',"((k = 'CLIENTSECRET'::text) AND (v = 'bramblewickx'::text))",'bramblewickx',"((k = 'CLIENTSECRET'::text) AND (v = '[omitido]'::text))")
m('X10','segredo DOIS conjuntos depois do nome: todo literal do mesmo grupo AND é mascarado (revisão independente 2.1, opção a)',"((k = 'clientSecret'::text) AND (env = 'prod'::text) AND (v = 'gullcrestx'::text))",'gullcrestx',"((k = 'clientSecret'::text) AND (env = '[omitido]'::text) AND (v = '[omitido]'::text))")
m('X11','= ANY (ARRAY[...]) reescrito continua na forma ANY',"(x = ANY (ARRAY['refreshToken'::text, 'goldenrainx'::text]))",'goldenrainx',"(x = ANY (ARRAY['refreshToken'::text, '[omitido]'::text]))")
k('Y01','preservação: role authenticated AND status',"((auth.role() = 'authenticated'::text) AND (status = 'active'::text))")
k('Y02','preservação: authorization_issue AND status',"((kind = 'authorization_issue'::text) AND (status = 'open'::text))")
k('Y03','preservação: awaitingAuthorization OR approved',"((status = 'awaitingAuthorization'::text) OR (status = 'approved'::text))")
k('Y04','preservação: keyboardLayout AND qwerty',"((k = 'keyboardLayout'::text) AND (v = 'qwerty'::text))")
k('Y05','preservação: monkey AND banana',"((tipo = 'monkey'::text) AND (v = 'banana'::text))")
k('Y06','preservação: literal vazio depois do nome sensível',"((k = 'clientSecret'::text) AND (v = ''::text))")
k('Y07','preservação: nome sensível sem literal vizinho (IS NOT NULL)',"((k = 'clientSecret'::text) AND (v IS NOT NULL))")
k('Y08','preservação: nome sensível com número vizinho',"((k = 'clientSecret'::text) AND (n = 5))")
k('Y09','preservação: awaiting_authorization AND credentials_released_at IS NULL',"((status = 'awaiting_authorization'::text) AND (credentials_released_at IS NULL))")
k('Y10','preservação: tokenizerName AND bpe',"((k = 'tokenizerName'::text) AND (v = 'bpe'::text))")
k('Y11','preservação da regra de lista (revisão independente 2.5): ANY com authenticated e anon',"(status = ANY (ARRAY['authenticated'::text, 'anon'::text]))")
k('Y12','preservação da regra de lista: ANY com keyboard e mouse',"(kind = ANY (ARRAY['keyboard'::text, 'mouse'::text]))")
# casos novos da revisão independente (W01–W24), sem edição
W=list(csv.reader(open('casos-novos-r9b.tsv',newline=''),delimiter='\t'))[1:]
C+=W
w=csv.writer(open('casos-teste-r9-complemento2.tsv','w',newline=''),delimiter='\t',lineterminator='\n')
w.writerow(['id','campo','condicao','entrada','segredos','esperado','deve_permanecer','modo_esperado'])
for r in C: w.writerow(r)
print(len(C))

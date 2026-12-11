# Casos complementares da revisão 7, congelados ANTES da correção correspondente.
# Origem: a primeira execução dos blocos com a fixture r7 mostrou (1) vazamento de literal em declaração
# PL/pgSQL "nome tipo := 'valor'" (também no modo texto da revisão 6) e (2) falso positivo preexistente na Q4
# (texto de ACL "authenticated=arwdDxt/postgres" mascarado desde a revisão 6).
import csv
C=[]
def c(*r): C.append(list(r))
D='definicao'; T='texto_livre'; A='acl_explicita_texto'
c('A01',A,'ACL de coluna: um papel','authenticated=w/postgres','','INALTERADO','authenticated=w/postgres','acl')
c('A02',A,'ACL com vários papéis','postgres=arwdDxtm/postgres, authenticated=w/postgres, anon=r/postgres','','INALTERADO','authenticated=w/postgres||anon=r/postgres','acl')
c('A03',A,'ACL de PUBLIC (beneficiário vazio)','=r/postgres','','INALTERADO','=r/postgres','acl')
c('A04',A,'texto que não segue a gramática de ACL volta ao modo texto','apikey=FAKEa04acl','FAKEa04acl','MASCARADO','apikey=','texto')
c('T31',D,'declaração PL/pgSQL: nome tipo := literal',"DECLARE\n  v_api_key text := 'FAKEt31decl';\nBEGIN\n  return;\nEND;",'FAKEt31decl','MASCARADO','DECLARE||BEGIN','sql')
c('T32',D,'declaração com constant, not null e default',"v_secret constant text not null default 'FAKEt32def';",'FAKEt32def','MASCARADO','v_secret constant text not null default','sql')
c('T33',D,'declaração com tipo parametrizado',"v_token varchar(64) := 'FAKEt33vc';",'FAKEt33vc','MASCARADO','v_token varchar(64) :=','sql')
c('T34',D,'declaração num campo que volta ao modo texto',"-- it's\ndeclare v_api_key text := 'FAKEt34txt';",'FAKEt34txt','MASCARADO',"-- it's",'texto')
c('T35',T,'declaração em texto livre',"v_password text := 'FAKEt35';",'FAKEt35','MASCARADO','v_password text :=','texto')
c('S37',D,'declarações legítimas com nome sensível',"v_token uuid := gen_random_uuid();\n  v_key text;",'','INALTERADO','v_token uuid := gen_random_uuid();||v_key text;','sql')
c('S38',D,'declaração legítima com default null','v_session_id uuid default null;','','INALTERADO','v_session_id uuid default null;','sql')
w=csv.writer(open('casos-teste-r7-complemento.tsv','w',newline=''),delimiter='\t',lineterminator='\n')
w.writerow(['id','campo','condicao','entrada','segredos','esperado','deve_permanecer','modo_esperado'])
for r in C: w.writerow(r)
print(len(C))

# Casos NOVOS da R10 v3 (correções pontuais da auditoria de 0ff3a58), congelados antes de qualquer implementação.
# Mesmo formato dos casos v1/v2, que seguem congelados sem alteração.
import csv, sys
H=['id','campo','condicao','entrada','segredos','esperado','deve_permanecer','modo_esperado','classe_semantica','integridade_esperada']
C=[]
def c(i,campo,cond,ent,seg,esp,perm,classe,integ): C.append([i,campo,cond,ent,seg,esp,perm,'',classe,integ])
P='COMPROVADO'; A='AMBIGUO'; L='LEGITIMO'; X='INDETERMINAVEL'
# --- E: evidência E3 (variável de lista de nomes por padrão controlado)
c('R10E01','definicao','E3 positivo: v_redact_keys com só nomes',"v_redact_keys := array['password', 'apiKey', 'clientSecret'];",'','INALTERADO',"array['password', 'apiKey', 'clientSecret']",L,'true')
c('R10E02','definicao','E3 positivo: _masked_fields com só nomes',"_masked_fields := array['token', 'secret'];",'','INALTERADO',"array['token', 'secret']",L,'true')
c('R10E03','definicao','E3 positivo: declaração v_sensitive_keys text[] com só nomes',"v_sensitive_keys text[] := array['apiKey', 'refreshToken'];",'','INALTERADO',"array['apiKey', 'refreshToken']",L,'true')
c('R10E04','definicao','E3 negativo: v_keys não tem qualificador de lista',"v_keys := array['apiKey', 'password'];",'','OMITIDO','',X,'false')
c('R10E05','definicao','E3 negativo: nome certo, mas elemento que não é nome classificado',"v_redact_keys := array['apiKey', 'abc123'];",'abc123','OMITIDO','',X,'false')
c('R10E06','definicao','E3 negativo: nome próximo com sufixo extra',"v_redact_keys_backup := array['apiKey', 'password'];",'','OMITIDO','',X,'false')
c('R10E07','definicao','E3 negativo: field_names fora do padrão controlado',"v_field_names := array['apiKey', 'sk_live_123456'];",'sk_live_123456','OMITIDO','',X,'false')
c('R10E08','definicao','E3 negativo: v_api_keys é FORTE (R2), não lista de nomes',"v_api_keys := array['apiKey', 'evaleight'];",'evaleight','MASCARADO','v_api_keys',P,'false')
c('R10E09','definicao','E3 negativo: v_private_keys é FORTE (R2)',"v_private_keys := array['evalnine', 'evalnine2'];",'evalnine||evalnine2','MASCARADO','v_private_keys',P,'false')
# --- A: arrays de texto e R1
c('R10A01','definicao','text[] isolado, sem contexto estrutural',"select '{apiKey,abc123}'::text[];",'abc123','OMITIDO','',X,'false')
c('R10A02','definicao','text[] consumido por json_object (pares alternados)',"select json_object('{apiKey,avaltwo}'::text[]);",'avaltwo','MASCARADO|OMITIDO',"'{apiKey,",P,'false')
c('R10A03','definicao','jsonb_object com array de chaves e array de valores',"select jsonb_object(array['apiKey'], array['avalthree']);",'avalthree','MASCARADO|OMITIDO',"array['apiKey']",P,'false')
c('R10A04','definicao','text[] como lista legítima de chaves removidas (E1)',"select cfg - '{apiKey,clientSecret}'::text[];",'','INALTERADO',"'{apiKey,clientSecret}'",L,'true')
c('R10A05','definicao','array consumido por função sem semântica de pares',"select array_to_string(array['apiKey', 'abc_123'], ',');",'abc_123','OMITIDO','',X,'false')
c('R10A06','definicao','text[] desaninhado: valor com aparência de identificador',"select unnest('{refreshToken,live_ABC_123}'::text[]);",'live_ABC_123','OMITIDO','',X,'false')
c('R10A07','definicao','jsonb_object com número ímpar de elementos (pares inválidos)',"select jsonb_object('{apiKey,avalseven,extra}'::text[]);",'avalseven','OMITIDO','',X,'false')
# --- R: gatilho ligado a coluna DESCONHECIDO sem outros literais
c('R10R10','qual','nome forte ligado a coluna DESCONHECIDO, sem outro literal: o próprio literal é mascarado (apiKey em segredos = literal que deve sumir, não segredo real)',"(doc_type = 'apiKey'::text)",'apiKey','MASCARADO','doc_type',A,'false')
w=csv.writer(sys.stdout, delimiter='\t', lineterminator='\n'); w.writerow(H); w.writerows(C)

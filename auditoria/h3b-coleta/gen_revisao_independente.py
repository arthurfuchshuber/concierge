import csv, sys
H=['id','campo','condicao','entrada','segredos','esperado','deve_permanecer','modo_esperado']
R=[
('definicao','cláusula SET do cabeçalho do pg_get_functiondef (proconfig) com nome fraco',"CREATE OR REPLACE FUNCTION public.f()\n RETURNS void\n LANGUAGE plpgsql\n SET app.auth_hint TO 'rzsunhdr'\nAS $function$\nbegin\n  return;\nend\n$function$\n",'rzsunhdr','MASCARADO','SET app.auth_hint TO ||LANGUAGE plpgsql||return;','sql'),
('definicao','DEFAULT de parâmetro no cabeçalho (forma deparseada com ::text)',"CREATE OR REPLACE FUNCTION public.f(p_auth_hint text DEFAULT 'rzparamdef'::text)\n RETURNS void\n LANGUAGE sql\nAS $function$ select 1 $function$\n",'rzparamdef','MASCARADO','p_auth_hint text DEFAULT ||select 1','sql'),
('definicao','corpo contém $function$, pg_get_functiondef usa $functionx$',"CREATE OR REPLACE FUNCTION public.f()\n RETURNS text\n LANGUAGE plpgsql\nAS $functionx$\nbegin\n  -- não usar $function$ aqui\n  v_auth_hint := 'rzfnxtag';\n  return v_auth_hint;\nend\n$functionx$\n",'rzfnxtag','MASCARADO','return v_auth_hint;','sql'),
('definicao','corpo SQL padrão (BEGIN ATOMIC) deparseado: literal AS nome forte',"CREATE OR REPLACE FUNCTION public.f()\n RETURNS text\n LANGUAGE sql\nBEGIN ATOMIC\n SELECT 'rzatomicval'::text AS service_key;\nEND\n",'rzatomicval','MASCARADO','BEGIN ATOMIC||AS service_key;','sql'),
('definicao','único contexto sensível é o nome da função que devolve literal',"CREATE OR REPLACE FUNCTION public.get_api_key()\n RETURNS text\n LANGUAGE sql\nAS $function$ select 'rzfnnameonly' $function$\n",'rzfnnameonly','MASCARADO|OMITIDO','','sql'),
('definicao','literais adjacentes separados por quebra de linha (SQL concatena sem ||)',"v_api_key := 'rzadjone'\n  'rzadjtwo';",'rzadjone||rzadjtwo','MASCARADO','v_api_key := ','sql'),
('definicao','E06 por concatenação: trechos <16 sem nome sensível',"v_x := 'Rq7Lm2Xp9W' || 'Tz4Kd8Vn3H' || 'Bc6Yf1Js';",'Rq7Lm2Xp9W||Tz4Kd8Vn3H||Bc6Yf1Js','MASCARADO','v_x := ','sql'),
('definicao','E06 com separador dois-pontos (par id:segredo)',"v_x := 'Rq7Lm2Xp9W:Tz4Kd8Vn3H:Bc6Yf1Js';",'Rq7Lm2Xp9W||Tz4Kd8Vn3H||Bc6Yf1Js','MASCARADO','v_x := ','sql'),
('definicao','E06 com separadores fora da lista (espaço, ~, |, vírgula, =)',"v_x := 'Rq7Lm2Xp9W Tz4Kd8Vn3H'; v_y := 'Bc6Yf1Js~Wm5Ga2Qe|Hn8Pu3Lk,Dv2Sx7Rb=';",'Rq7Lm2Xp9W||Tz4Kd8Vn3H||Bc6Yf1Js||Wm5Ga2Qe||Hn8Pu3Lk||Dv2Sx7Rb','MASCARADO','v_x := ||v_y := ','sql'),
('qual','= ANY (ARRAY[...]) com nome fraco à esquerda (exceção N32 não pode valer)',"(auth_hint = ANY (ARRAY['rzanyone'::text, 'rzanytwo'::text]))",'rzanyone||rzanytwo','MASCARADO','(auth_hint = ANY (ARRAY[','sql'),
('qual','= ANY de literal de array com nome fraco',"(auth_hint = ANY ('{rzarrlit1,rzarrlit2}'::text[]))",'rzarrlit1||rzarrlit2','MASCARADO','(auth_hint = ANY (','sql'),
('definicao','IN de linhas com par nome/valor (exceção N31 não pode valer)',"select (k, v) in (('auth_hint', 'rzrowpair'));",'rzrowpair','MASCARADO','select (k, v) in ((','sql'),
('qual','coluna varchar deparseada entre parênteses com cast',"((auth_hint)::text = 'rzcastcol'::text)",'rzcastcol','MASCARADO','((auth_hint)::text = ','sql'),
('qual','LIKE deparseado como ~~ com nome sensível',"(api_hint_token ~~ 'rzlikeop%'::text)",'rzlikeop','MASCARADO','(api_hint_token ~~ ','sql'),
('definicao','CASE simples: nome antes de CASE, valor depois de WHEN',"v := case v_auth_hint when 'rzcasewhen' then 1 else 0 end;",'rzcasewhen','MASCARADO','case v_auth_hint when ||then 1 else 0 end;','sql'),
('definicao','nome fraco dentro de função antes da comparação',"if lower(p_auth_hint) = 'rzlowerfn' then return; end if;",'rzlowerfn','MASCARADO','if lower(p_auth_hint) = ||then return; end if;','sql'),
('qual','current_setting de nome fraco comparado a literal',"(current_setting('app.auth_hint'::text, true) = 'rzcursetting'::text)",'rzcursetting','MASCARADO',"current_setting('app.auth_hint'::text, true) = ",'sql'),
('definicao','literal vazio seguido de concatenação (exceção N27 não pode encerrar a propagação)',"v_auth_hint := '' || 'rzemptycat';",'rzemptycat','MASCARADO','v_auth_hint := ','sql'),
('definicao','exceção jsonb_typeof seguida de OR com comparação sensível',"if jsonb_typeof(p->'api_key') = 'array' or p->>'api_key' = 'rzorafter' then return; end if;",'rzorafter','MASCARADO','then return; end if;','sql'),
('definicao','jsonb_set: nome no caminho, valor JSON no argumento seguinte',"v := jsonb_set(v, '{api_key}', '\"rzjsonset\"');",'rzjsonset','MASCARADO',"jsonb_set(v, '{api_key}', ",'sql'),
('definicao','JSON em literal com nome fraco e json_object de array de texto',"v_cfg := '{\"auth_hint\": \"rzjsonlit\"}'::jsonb; v2 := json_object('{auth_hint, rzjsonobjarr}');",'rzjsonlit||rzjsonobjarr','MASCARADO','auth_hint','sql'),
('definicao','format: nome no texto de formato, valor em argumento separado',"url := format('https://h.example.com/x?token=%s', 'rzfmtarg'); h := jsonb_build_object('Authorization', format('Bearer %s', 'rzfmtbearer'));",'rzfmtarg||rzfmtbearer','MASCARADO','h.example.com/x?token=||jsonb_build_object(\'Authorization\', format(','sql'),
('definicao','RAISE com literal como argumento do formato sensível',"raise notice 'token=%', 'rzraisearg';",'rzraisearg','MASCARADO','raise notice ','sql'),
('definicao','vault.create_secret/update_secret: valor ANTES do nome ou sem nome',"perform vault.create_secret('rzvaultval', 'service_role_key', 'chave'); perform vault.update_secret(v_id, 'rzvaultupd');",'rzvaultval||rzvaultupd','MASCARADO','vault.create_secret(||vault.update_secret(v_id, ','sql'),
('definicao','chave criptográfica posicional sem nome (pgp_sym_decrypt, hmac, pgjwt sign)',"select pgp_sym_decrypt(c.enc, 'rzpgpkey'), hmac(p_body, 'rzhmackey', 'sha256'), extensions.sign(p_claims, 'rzjwtsign');",'rzpgpkey||rzhmackey||rzjwtsign','MASCARADO','pgp_sym_decrypt(c.enc, ||hmac(p_body, ||extensions.sign(p_claims, ','sql'),
('definicao','comentário de bloco ANINHADO com apóstrofo no trecho externo',"/* a /* b */ it's */ v_api_key := 'rznestcmt';",'rznestcmt','MASCARADO|OMITIDO','','texto'),
('definicao','$$ com tag vazia e E\'\' com escapes hexadecimais',"v_auth_hint := $$rzdollarempty$$; v_api_key := E'\\x72\\x7a\\x68\\x65\\x78\\x76';",'rzdollarempty||\\x72\\x7a\\x68\\x65\\x78\\x76','MASCARADO','v_auth_hint := ||v_api_key := ','sql'),
('qual','aspas dobradas DENTRO do valor secreto (forma do pg_get_expr)',"(api_token = 'rzdqa''rzdqb'::text)",'rzdqa||rzdqb','MASCARADO','(api_token = ','sql'),
('qual','UUID ::uuid comparado a coluna sensível, nas duas ordens (exceção G11 não pode valer)',"((invite_token = '7a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'::uuid) OR ('8b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e'::uuid = share_secret))",'7a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d||8b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e||0e1f2a3b4c5d||1f2a3b4c5d6e','MASCARADO','(invite_token = || = share_secret))','sql'),
('definicao',"'Bearer ' || literal e PASSWORD || quote_literal(literal)","h := jsonb_build_object('Authorization', 'Bearer ' || 'rzbearercat'); execute 'alter role app_user password ' || quote_literal('rzquotelit');",'rzbearercat||rzquotelit','MASCARADO',"jsonb_build_object('Authorization', ||quote_literal(",'sql'),
]
w=csv.writer(open('/tmp/revisao-r8/casos-novos.tsv','w',newline=''),dialect='excel-tab',lineterminator='\n')
w.writerow(H)
for i,r in enumerate(R,1): w.writerow((f'R{i:02d}',)+r)
print(len(R))

-- PROVA DE VIABILIDADE R10 (descartável): classificação de nomes + escopo estrutural sobre os tokens.
\timing on
-- classificador de nomes (no motor real seria uma CTE com tabelas VALUES; aqui função só por comodidade)
create or replace function cls_nome(s text) returns text language sql immutable as $f$
with n as (
  select case when s ~ '^[A-Za-z][A-Za-z0-9_.-]{0,63}$' then s end as s0),
c as (
  select string_to_array(lower(regexp_replace(regexp_replace(replace(replace(s0,'OAuth','Oauth'),'OAUTH','Oauth'),
           '([a-z0-9])([A-Z])', '\1_\2', 'g'), '([A-Z]+)([A-Z][a-z])', '\1_\2', 'g')), '_') as p0, s0 from n),
d as (select array_remove(regexp_split_to_array(array_to_string(p0,'_'), '[_.-]+'), '') as p, s0 from c),
h as (select p, p[cardinality(p)] as head, p[1:cardinality(p)-1] as ante, cardinality(p) as k, s0 from d)
select case
  when s0 is null then null
  -- palavras comuns que terminam em sufixo sensível
  when k = 1 and head in ('monkey','turkey','whiskey','hockey','jockey','donkey','honkey','bypass','compass','overpass',
       'trespass','surpass','underpass','possession','possessions','obsession','intersession','oauth','passport','keyboard','keyword',
       'keywords','keynote','keystone','passive','passage','passenger','author','authors','authority','authenticated','authentication',
       'authorized','authorize','sessions','tokenize','tokenizer','cookies_policy') then 'NENHUM'
  when head in ('secret','secrets','password','passwords','passwd','pwd','passphrase','token','tokens','apikey','privatekey',
       'credential','credentials','jwt','bearer','signature','pin','otp') then 'FORTE'
  when head = 'authorization' and (k = 1 or ante && array['x','proxy','http','basic','bearer']) then 'FORTE'
  when head in ('key','keys') and k = 1 then 'AMBIGUO'
  when head in ('key','keys') and ante && array['api','private','secret','access','client','signing','encryption','master','service',
       'anon','webhook','hmac','ssh','gpg','pgp','license','auth','server','app','admin','root','publishable','stripe','openai',
       'anthropic','resend','sendgrid','google','maps','aws','gcp','supabase','vault','jwt','session'] then 'FORTE'
  when head in ('key','keys') and ante && array['primary','foreign','sort','partition','cache','storage','object','idempotency',
       'dedupe','dedup','unique','lookup','map','group','price','prices','translation','i18n','setting','settings','config','row',
       'composite','natural','surrogate','hash','ref','reference','s3','bucket','routing','shard','order','cursor','pagination',
       'feature','flag','flags','metric','metrics','event','events','template','route','component','react','list','dict'] then 'FRACO'
  when head in ('key','keys') then 'AMBIGUO'
  when head = 'code' and ante && array['access','door','lock','gate','entry','wifi','alarm','keypad','verification','otp','auth',
       'authorization','recovery','backup','pin','security','safe','lockbox'] then 'FORTE'
  when head in ('pass','auth') and k > 1 then 'FORTE'
  when head in ('pass','auth','session','sessions','cookie','cookies','sid','sessionid') then 'AMBIGUO'
  when head in ('session','cookie') and k > 1 then 'AMBIGUO'
  -- nome colado sem separador (k = 1): sufixo forte longo ou curto com qualificador conhecido
  when k = 1 and head ~ '.(password|passwd|secret|token|apikey|privatekey|credentials?|signature)$' then 'FORTE'
  when k = 1 and head ~ '^(api|private|secret|access|client|signing|encryption|master|service|anon|webhook|hmac|ssh|license|server|app|admin|root|session)keys?$' then 'FORTE'
  when k = 1 and head ~ '^(smtp|db|admin|root|user|basic|http|ftp|mail|email|ldap|proxy|wifi|api|app|client|server|master)(pass|auth)$' then 'FORTE'
  when k = 1 and head ~ '.(keys?|pass|auth|session|cookie)$' then 'AMBIGUO'
  when exists (select 1 from unnest(p) x where x ~ '(secret|password|passwd|pwd|token|apikey|credential|key|pass|auth|session|cookie|jwt|signature|pin|otp)') then 'FRACO'
  else 'NENHUM' end
from h
$f$;

drop table if exists tk;
create table tk as
with ok as (select id from lex group by id
            having array_agg(tok order by n) filter (where modo='on') = array_agg(tok order by n) filter (where modo='off')),
t0 as (
  select l.id, l.n, l.tok,
    case when l.tok ~ '^(?:[Ee]|[Uu]&|[BbXxNn])?''' then 'str'
         when l.tok ~ '^\$([A-Za-z_][A-Za-z0-9_]*)?\$' and l.tok <> '$function$' then 'str'
         when l.tok ~ '^"' then 'qid'
         when l.tok ~ '^[0-9]' then 'num'
         when l.tok ~ '^[A-Za-z_\u0080-￿]' then 'id'
         when l.tok ~ '^\s+$' then 'ws'
         when l.tok ~ '^(--|/\*)' then 'com'
         else 'op' end as k,
    case when l.tok in ('(','[') then 1 when l.tok in (')',']') then -1 else 0 end as delta
  from lex l join ok using (id) where l.modo = 'on'),
t1 as (select t0.*, sum(delta) over w as d_after, sum(case when tok=';' then 1 else 0 end) over w as stmt
       from t0 window w as (partition by id order by n)),
t2 as (select t1.*, d_after - delta + case when delta = 1 then 1 else 0 end as dkey from t1)
-- dkey: abertura usa a profundidade depois dela; os demais usam a profundidade antes (fechamento = a de dentro)
select t2.*, coalesce(max(case when delta = 1 then n end) over (partition by id, dkey order by n), 0) as grp
from t2;
-- abertura: grp = ela mesma; pai = grupo de quem a contém
create index on tk(id, n);
drop table if exists grupos;
create table grupos as
with ab as (select id, n as g, tok, d_after from tk where delta = 1),
pai as (select a.id, a.g, a.tok,
          coalesce((select max(t.n) from tk t where t.id=a.id and t.delta=1 and t.d_after = a.d_after - 1 and t.n < a.g), 0) as pai,
          (select t.tok from tk t where t.id=a.id and t.n < a.g and t.k <> 'ws' order by t.n desc limit 1) as antes,
          (select t.k from tk t where t.id=a.id and t.n < a.g and t.k <> 'ws' order by t.n desc limit 1) as antes_k
        from ab a)
select p.*,
  exists (select 1 from tk t where t.id=p.id and t.grp=p.g and t.delta=0 and upper(t.tok)='OR') as tem_or,
  exists (select 1 from tk t where t.id=p.id and t.grp=p.g and t.delta=0 and t.tok=',') as tem_virgula,
  case when p.tok='[' then 'array'
       when p.antes_k in ('id','qid') and upper(p.antes) not in ('AND','OR','NOT','IN','VALUES','WHERE','ON','USING','CHECK','SELECT',
            'THEN','ELSE','WHEN','IF','RETURN','AS','IS','BETWEEN','LIKE','ILIKE','ANY','ALL','SOME','EXISTS','CASE','ELSIF','FROM','JOIN','BY','INTO') then 'chamada'
       when upper(p.antes) in ('ANY','ALL','SOME','IN') then 'lista'
       when upper(p.antes) = 'VALUES' or p.antes = ',' and p.tok='(' then 'linha'
       else 'grupo' end as tipo
from pai p;
create index on grupos(id, g);

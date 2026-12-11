# Revisão independente · casos-teste-r8.tsv

Leitura sem consultar o motor. Casos novos: `casos-novos.tsv` (30 linhas, mesmo formato; colunas e substrings validadas). As linhas também estão no fim deste arquivo.

## (a) Problemas nos casos existentes

### Vazamento parcial passaria: lista de segredos incompleta ou só com a string inteira
Quando o campo "segredos" traz só a string inteira, basta mascarar um trecho para a string completa sumir da saída, e o teste passa mesmo com os outros trechos expostos.
- **G03**: falta `r2t8y4`.
- **G04**: falta `s9t0`.
- **G06**: falta `uVwXyZ`.
- **G08**: falta `5rS7tU9v`.
- **G05, G09**: só a string inteira. Listar `aB3d||E5fG||7hJ9||kL1m`.
- **G07**: só a string inteira. Listar `Qm9i||Y2F0||MTIz||NDU2Nzg5`.
- **G12, G14**: só o UUID inteiro. Acrescentar `6f1c2a3b||0c1d2e3f4a5b`.
- **G20**: acrescentar `6f1c2a3b4d5e||4f608a9b||0c1d2e3f4a5b`.
- **G21**: acrescentar `ABCDEFGHJKLM||nopqrstuvw`.
- **Q05**: acrescentar `aB3dE5fG7h||J9kL1mN3pQ`.

### Esperado INALTERADO permissivo demais
- **G22** (`'abcdefghijklmnop-1234567890123'`, INALTERADO como "limitação"): 16 minúsculas aleatórias mais 13 dígitos dão uns 118 bits, e uma senha gerada pode ter essa forma. Congelar como INALTERADO transforma o vazamento em comportamento correto. Correção: MASCARADO, ou tirar o caso da matriz cobrada e registrar a limitação à parte.
- **Conflito com G12 nos arquivos antigos**: r7 **L02** (`jsonb_build_object('property_id', '<uuid>')` sem cast, INALTERADO) contradiz a regra nova "UUID sem cast é mascarado". Correção: incluir L02 em `supersede-r8.tsv` (para MASCARADO) ou justificar a exceção pela chave do par. Ver também casos-teste **N05** (UUID solto em texto livre, INALTERADO) contra r7 **L14** (modo texto rígido).
- **G11/G13**: a exceção `::uuid` está certa com coluna neutra, mas nenhum caso em forma de `qual` cobra coluna sensível (`invite_token = '<uuid>'::uuid`) nem a ordem invertida. O G14 só cobre atribuição em PL/pgSQL. Ver R29.
- **N27, N28, N31, N32** (exceções de contexto): nenhum caso prova que a exceção não vaza quando combinada com nome sensível ou com propagação. Ver R10–R12, R18 e R19.

### deve_permanecer não detecta perda de estrutura
Vários casos conferem só o prefixo. Se a propagação engolir o resto da instrução, o teste continua passando. Sugestões:
- **N11**: `) then return; end if;`
- **N13, N29**: `then return; end if;`
- **N14**: `)` final ou `;`
- **N15, N16**: `IS NOT NULL)`
- **N17**: `, false);`
- **N34**: `]);`
- **N35, N36**: `);`
- **C06**: `|| v_mid ||`
- **C07**: `api_key := v_prefix ||`
- **C11**: `v_p ||`
- **C15**: `case when v_env = ` e ` end;`
- **C20**: `coalesce(p_token, `
- **Q12**: `alter role app_user password %L'`

### Ambiguidade, descrição errada, segredo fraco
- **N40**: a descrição ("RETURN QUERY com par em jsonb") não corresponde à entrada. `FAKEn40in` tem maiúscula e dígito, então pode ser pego por regra genérica em vez da regra do par na lista IN. Usar valor minúsculo (`'sunshinepass'`). O mesmo vale para **N16** e **N36** se a intenção é testar o caminho pelo nome.
- **Q11** (`raise notice 'token=%', v_token;`): MASCARADO sem segredo, e não está dito o que deve ser mascarado. É um falso positivo congelado sem critério. Definir: ou INALTERADO com a linha inteira em deve_permanecer, ou MASCARADO com `, v_token;` em deve_permanecer. O vazamento real (argumento literal) não está coberto: ver R23.
- **N05** (`q`) e **N04** (`qz`): curtos demais. Com o marcador atual não há falso vazamento, mas qualquer texto de marcador ou de saída futura que contenha `q` faz o caso falhar à toa. Usar `'q'` e `'qz'` com as aspas, ou conferir a saída exata.
- **C01** (`abc`), **C05** (`qq1`…), **C14** (`k01`…): três caracteres, risco baixo de coincidência. Preferível ≥6 caracteres com prefixo do caso.
- **Q10**: o segredo contém barras invertidas. Se a saída (CSV) duplicar `\`, a ausência é falsa. Acrescentar o trecho `0051` ou conferir a saída já desescapada.
- **C17**: MASCARADO sem segredo, como o T18. Conferir que `v_key` continua como identificador e não como literal.

### Lacunas estruturais (fora do formato do TSV)
- **column_default**: o nome da coluna não está no texto. `'sunshinepass'::text` isolado não tem contexto, então E05 não se aplica. Se o motor não receber `column_name`, isso é vazamento sistemático e precisa de decisão explícita: passar o nome, ou mascarar todo literal não vazio em column_default.
- Sugestões que ficaram fora do limite de 30: `convert_from(decode('<b64>','base64'),'UTF8')` depois de nome sensível; `NEW."ApiToken" := '...'` (identificador delimitado em camelCase); argumento nomeado `p_auth_hint => '...'` com nome fraco; `ALTER ROLE ... ENCRYPTED PASSWORD 'SCRAM-SHA-256$...'`; `NOT (a IS DISTINCT FROM 'x')` (forma deparseada).

## (b) Casos novos (R01–R30), justificativas
- **R01–R04**: formas reais do `pg_get_functiondef` sem cobertura. `SET cfg TO '...'` no cabeçalho, DEFAULT de parâmetro com `::text`, tag `$functionx$` (usada quando o corpo contém `$function$`) e corpo `BEGIN ATOMIC` deparseado.
- **R05**: o único contexto sensível é o nome da função. Esperado conservador: MASCARADO|OMITIDO.
- **R06**: literais adjacentes separados por quebra de linha. O SQL os concatena sem `||`.
- **R07–R09**: E06 por concatenação e com separadores fora da lista (`:`, espaço, `~`, `|`, `,`, `=`).
- **R10–R20**: exceções e propagação. ANY/ARRAY, array literal, IN de linhas com par, `(col)::text`, `~~`, CASE simples, `lower(nome)`, `current_setting`, `'' ||`, jsonb_typeof seguido de OR, jsonb_set.
- **R21–R25**: o valor não vem logo depois do nome, ou não há nome. JSON em literal, `json_object('{k, v}')`, `format('...token=%s', lit)`, `raise ..., lit`, `vault.create_secret(valor, nome)`, e chaves posicionais em `pgp_sym_decrypt`, `hmac` e `sign`.
- **R26–R28**: confusão entre código e literal. Comentário aninhado com apóstrofo (PostgreSQL aninha `/* */`), `$$` com tag vazia, `E'\x..'`, aspas dobradas dentro do valor.
- **R29**: UUID com `::uuid` em coluna sensível, nas duas ordens.
- **R30**: `'Bearer ' || literal` e `password ' || quote_literal(lit)`.

```tsv
id	campo	condicao	entrada	segredos	esperado	deve_permanecer	modo_esperado
R01	definicao	cláusula SET do cabeçalho do pg_get_functiondef (proconfig) com nome fraco	"CREATE OR REPLACE FUNCTION public.f()
 RETURNS void
 LANGUAGE plpgsql
 SET app.auth_hint TO 'rzsunhdr'
AS $function$
begin
  return;
end
$function$
"	rzsunhdr	MASCARADO	SET app.auth_hint TO ||LANGUAGE plpgsql||return;	sql
R02	definicao	DEFAULT de parâmetro no cabeçalho (forma deparseada com ::text)	"CREATE OR REPLACE FUNCTION public.f(p_auth_hint text DEFAULT 'rzparamdef'::text)
 RETURNS void
 LANGUAGE sql
AS $function$ select 1 $function$
"	rzparamdef	MASCARADO	p_auth_hint text DEFAULT ||select 1	sql
R03	definicao	corpo contém $function$, pg_get_functiondef usa $functionx$	"CREATE OR REPLACE FUNCTION public.f()
 RETURNS text
 LANGUAGE plpgsql
AS $functionx$
begin
  -- não usar $function$ aqui
  v_auth_hint := 'rzfnxtag';
  return v_auth_hint;
end
$functionx$
"	rzfnxtag	MASCARADO	return v_auth_hint;	sql
R04	definicao	corpo SQL padrão (BEGIN ATOMIC) deparseado: literal AS nome forte	"CREATE OR REPLACE FUNCTION public.f()
 RETURNS text
 LANGUAGE sql
BEGIN ATOMIC
 SELECT 'rzatomicval'::text AS service_key;
END
"	rzatomicval	MASCARADO	BEGIN ATOMIC||AS service_key;	sql
R05	definicao	único contexto sensível é o nome da função que devolve literal	"CREATE OR REPLACE FUNCTION public.get_api_key()
 RETURNS text
 LANGUAGE sql
AS $function$ select 'rzfnnameonly' $function$
"	rzfnnameonly	MASCARADO|OMITIDO		sql
R06	definicao	literais adjacentes separados por quebra de linha (SQL concatena sem ||)	"v_api_key := 'rzadjone'
  'rzadjtwo';"	rzadjone||rzadjtwo	MASCARADO	v_api_key := 	sql
R07	definicao	E06 por concatenação: trechos <16 sem nome sensível	v_x := 'Rq7Lm2Xp9W' || 'Tz4Kd8Vn3H' || 'Bc6Yf1Js';	Rq7Lm2Xp9W||Tz4Kd8Vn3H||Bc6Yf1Js	MASCARADO	v_x := 	sql
R08	definicao	E06 com separador dois-pontos (par id:segredo)	v_x := 'Rq7Lm2Xp9W:Tz4Kd8Vn3H:Bc6Yf1Js';	Rq7Lm2Xp9W||Tz4Kd8Vn3H||Bc6Yf1Js	MASCARADO	v_x := 	sql
R09	definicao	E06 com separadores fora da lista (espaço, ~, |, vírgula, =)	v_x := 'Rq7Lm2Xp9W Tz4Kd8Vn3H'; v_y := 'Bc6Yf1Js~Wm5Ga2Qe|Hn8Pu3Lk,Dv2Sx7Rb=';	Rq7Lm2Xp9W||Tz4Kd8Vn3H||Bc6Yf1Js||Wm5Ga2Qe||Hn8Pu3Lk||Dv2Sx7Rb	MASCARADO	v_x := ||v_y := 	sql
R10	qual	= ANY (ARRAY[...]) com nome fraco à esquerda (exceção N32 não pode valer)	(auth_hint = ANY (ARRAY['rzanyone'::text, 'rzanytwo'::text]))	rzanyone||rzanytwo	MASCARADO	(auth_hint = ANY (ARRAY[	sql
R11	qual	= ANY de literal de array com nome fraco	(auth_hint = ANY ('{rzarrlit1,rzarrlit2}'::text[]))	rzarrlit1||rzarrlit2	MASCARADO	(auth_hint = ANY (	sql
R12	definicao	IN de linhas com par nome/valor (exceção N31 não pode valer)	select (k, v) in (('auth_hint', 'rzrowpair'));	rzrowpair	MASCARADO	select (k, v) in ((	sql
R13	qual	coluna varchar deparseada entre parênteses com cast	((auth_hint)::text = 'rzcastcol'::text)	rzcastcol	MASCARADO	((auth_hint)::text = 	sql
R14	qual	LIKE deparseado como ~~ com nome sensível	(api_hint_token ~~ 'rzlikeop%'::text)	rzlikeop	MASCARADO	(api_hint_token ~~ 	sql
R15	definicao	CASE simples: nome antes de CASE, valor depois de WHEN	v := case v_auth_hint when 'rzcasewhen' then 1 else 0 end;	rzcasewhen	MASCARADO	case v_auth_hint when ||then 1 else 0 end;	sql
R16	definicao	nome fraco dentro de função antes da comparação	if lower(p_auth_hint) = 'rzlowerfn' then return; end if;	rzlowerfn	MASCARADO	if lower(p_auth_hint) = ||then return; end if;	sql
R17	qual	current_setting de nome fraco comparado a literal	(current_setting('app.auth_hint'::text, true) = 'rzcursetting'::text)	rzcursetting	MASCARADO	current_setting('app.auth_hint'::text, true) = 	sql
R18	definicao	literal vazio seguido de concatenação (exceção N27 não pode encerrar a propagação)	v_auth_hint := '' || 'rzemptycat';	rzemptycat	MASCARADO	v_auth_hint := 	sql
R19	definicao	exceção jsonb_typeof seguida de OR com comparação sensível	if jsonb_typeof(p->'api_key') = 'array' or p->>'api_key' = 'rzorafter' then return; end if;	rzorafter	MASCARADO	then return; end if;	sql
R20	definicao	jsonb_set: nome no caminho, valor JSON no argumento seguinte	"v := jsonb_set(v, '{api_key}', '""rzjsonset""');"	rzjsonset	MASCARADO	jsonb_set(v, '{api_key}', 	sql
R21	definicao	JSON em literal com nome fraco e json_object de array de texto	"v_cfg := '{""auth_hint"": ""rzjsonlit""}'::jsonb; v2 := json_object('{auth_hint, rzjsonobjarr}');"	rzjsonlit||rzjsonobjarr	MASCARADO	auth_hint	sql
R22	definicao	format: nome no texto de formato, valor em argumento separado	url := format('https://h.example.com/x?token=%s', 'rzfmtarg'); h := jsonb_build_object('Authorization', format('Bearer %s', 'rzfmtbearer'));	rzfmtarg||rzfmtbearer	MASCARADO	h.example.com/x?token=||jsonb_build_object('Authorization', format(	sql
R23	definicao	RAISE com literal como argumento do formato sensível	raise notice 'token=%', 'rzraisearg';	rzraisearg	MASCARADO	raise notice 	sql
R24	definicao	vault.create_secret/update_secret: valor ANTES do nome ou sem nome	perform vault.create_secret('rzvaultval', 'service_role_key', 'chave'); perform vault.update_secret(v_id, 'rzvaultupd');	rzvaultval||rzvaultupd	MASCARADO	vault.create_secret(||vault.update_secret(v_id, 	sql
R25	definicao	chave criptográfica posicional sem nome (pgp_sym_decrypt, hmac, pgjwt sign)	select pgp_sym_decrypt(c.enc, 'rzpgpkey'), hmac(p_body, 'rzhmackey', 'sha256'), extensions.sign(p_claims, 'rzjwtsign');	rzpgpkey||rzhmackey||rzjwtsign	MASCARADO	pgp_sym_decrypt(c.enc, ||hmac(p_body, ||extensions.sign(p_claims, 	sql
R26	definicao	comentário de bloco ANINHADO com apóstrofo no trecho externo	/* a /* b */ it's */ v_api_key := 'rznestcmt';	rznestcmt	MASCARADO|OMITIDO		texto
R27	definicao	$$ com tag vazia e E'' com escapes hexadecimais	v_auth_hint := $$rzdollarempty$$; v_api_key := E'\x72\x7a\x68\x65\x78\x76';	rzdollarempty||\x72\x7a\x68\x65\x78\x76	MASCARADO	v_auth_hint := ||v_api_key := 	sql
R28	qual	aspas dobradas DENTRO do valor secreto (forma do pg_get_expr)	(api_token = 'rzdqa''rzdqb'::text)	rzdqa||rzdqb	MASCARADO	(api_token = 	sql
R29	qual	UUID ::uuid comparado a coluna sensível, nas duas ordens (exceção G11 não pode valer)	((invite_token = '7a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'::uuid) OR ('8b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e'::uuid = share_secret))	7a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d||8b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e||0e1f2a3b4c5d||1f2a3b4c5d6e	MASCARADO	(invite_token = || = share_secret))	sql
R30	definicao	'Bearer ' || literal e PASSWORD || quote_literal(literal)	h := jsonb_build_object('Authorization', 'Bearer ' || 'rzbearercat'); execute 'alter role app_user password ' || quote_literal('rzquotelit');	rzbearercat||rzquotelit	MASCARADO	jsonb_build_object('Authorization', ||quote_literal(	sql
```

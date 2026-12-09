# Matriz PROPOSTA de casos da E2 (desenho; ainda NÃO congelada para implementação — ver DESENHO-E2.md §5).
# Uso: python3 gen_matriz_e2.py > matriz-e2-proposta.tsv
# Colunas: id, componente, natureza (positivo|negativo|adversarial), entrada, contexto, esperado, justificativa, origem,
#   conferencia = o que verifica-matriz-e2.py consegue conferir HOJE sem código da E2 (consistência da especificação):
#   PG_VALOR | PG_REJEITA | PG_TIPO_BIT | E1_G5_E_PG_ACEITA | V3_NOME | E1_LEX | E1_SEGMENTO_DINAMICO | PUBLICADO |
#   FORMA | NENHUMA. Nenhuma delas testa comportamento da E2 (que não existe): ver DESENHO-E2.md §3.
#   DEC   decodificação de literal: esperado = valor (JSON) | REJEITADO (o PostgreSQL recusa) | NAO_DECODIFICAR (G5
#         mantém a omissão) | NAO_TEXTO; contexto = scs da sessão. Conferido no PostgreSQL por verifica-matriz-e2.py.
#   NOME  classe do nome pela 5.3 do v3 (FORTE|AMBIGUO|FRACO|NENHUM, grafia do nomes-r10-v3.tsv); contexto = forma (sem aspas | entre aspas).
#   PAPEL papel da coluna pela 5.4 (lista exata) e, quando houver, a sensibilidade.
#   POS   posição sintática do identificador ou literal indicado no contexto.
#   DOBRA dobra de constantes concatenadas: esperado = valor (JSON) | NAO_DOBRAVEL.
#   DIN   anotação do segmento dinâmico: ASSOC=EXATA(<via>:<alvo>)|INDETERMINADO(<motivo>); NOME=SENSIVEL|NEUTRO|-;
#         FRAG=SENSIVEL(<x>)|NEUTRO. Sensibilidade por nome só com associação EXATA (DESENHO-E2.md §2.6).
#   ALIN  alinhamento texto × saída da R9: R9_COBRE | R9_NAO_COBRE | INDETERMINADO; contexto = candidata (saída r9).
import json
L = []
def c(i, comp, nat, ent, ctx, esp, just, orig='E2', conf=None):
    L.append([i, comp, nat, ent, ctx, esp, just, orig, conf])
J = lambda s: json.dumps(s, ensure_ascii=False)
# ---------------- DEC ----------------
c('D01','DEC','adversarial',r"E'p\x61ssword'",'scs=on',J('password'),'escape hexadecimal esconde nome FORTE')
c('D02','DEC','adversarial',r"E'\160assword'",'scs=on',J('password'),'escape octal')
c('D03','DEC','adversarial',r"E'pa\u0073sword'",'scs=on',J('password'),'escape \\u')
c('D04','DEC','adversarial',r"E'pa\U00000073sword'",'scs=on',J('password'),'escape \\U')
c('D05','DEC','adversarial',r"U&'p\0061ssword'",'scs=on',J('password'),'U& de 4 dígitos (hoje G5)')
c('D06','DEC','adversarial',r"U&'p\+000061ssword'",'scs=on',J('password'),'U& \\+ 6 dígitos (hoje G5)')
c('D07','DEC','adversarial',r"'p\x61ssword'",'scs=off',J('password'),'literal comum com scs off decodifica escapes')
c('D08','DEC','negativo',r"'p\x61ssword'",'scs=on',J(r'p\x61ssword'),'scs on: barra é caractere comum; não decodifica')
c('D09','DEC','positivo',r"E'a\xgb'",'scs=on',J('axgb'),'G5-E19: \\x sem dígito vale x')
c('D10','DEC','positivo',r"E'a\xC3\xA9b'",'scs=on',J('aéb'),'G5-E17: bytes crus UTF-8 válidos (banco UTF8)')
c('D11','DEC','positivo',r"E'a\uDBFF\uDC00b'",'scs=on',J('a\U0010fc00b'),'G5-E28: par substituto combinado')
c('D12','DEC','positivo',r"U&'a\DBFF\DC00b'",'scs=on',J('a\U0010fc00b'),'G5-U09: par substituto em U&')
c('D13','DEC','positivo',r"U&'a\\b'",'scs=on',J('a\\b'),'G5-U06: \\\\ é a barra')
c('D14','DEC','adversarial',r"U&'\\0041'",'scs=on',J('\\0041'),'\\\\ seguido de dígitos não é escape')
c('D15','DEC','positivo',r"E'\q'",'scs=on',J('q'),'escape desconhecido vale o caractere')
c('D16','DEC','positivo',r"E'it\'s'",'scs=on',J("it's"),'aspa escapada')
c('D17','DEC','adversarial',r"N'p\x61ss'",'scs=off',J('pass'),'N com scs off decodifica')
c('D18','DEC','negativo',r"$$p\x61ssword$$",'scs=on',J(r'p\x61ssword'),'dólar não tem escapes')
c('D19','DEC','adversarial',r"U&'p!0061ssword' UESCAPE '!'",'scs=on','NAO_DECODIFICAR','UESCAPE permanece G5 (recomendação: sempre)')
c('D20','DEC','negativo',r"E'\xC3'",'scs=on','REJEITADO','byte cru isolado inválido em UTF8: G5 mantém')
c('D21','DEC','negativo',r"E'\uD800'",'scs=on','REJEITADO','substituto isolado')
c('D22','DEC','negativo',r"E'a\0b'",'scs=on','REJEITADO','zero')
c('D23','DEC','positivo',r"E'\x7f'",'scs=on',J('\x7f'),'controle DEL decodifica')
c('D24','DEC','negativo',"B'1010'",'scs=on','NAO_TEXTO','cadeia de bits não é texto')
c('D25','DEC','negativo',"X'1F'",'scs=on','NAO_TEXTO','cadeia de bits não é texto')
c('D26','DEC','adversarial',r"E'\\x61'",'scs=on',J(r'\x61'),'barra escapada antes de x')
c('D27','DEC','positivo',r"E'\x41\x42'",'scs=on',J('AB'),'hexadecimal ASCII')
c('D28','DEC','adversarial',r"E'\1600assword'",'scs=on',J('p0assword'),'octal com no máximo 3 dígitos')
c('D29','DEC','adversarial',r"E'\x610'",'scs=on',J('a0'),'hexadecimal com no máximo 2 dígitos')
c('D30','DEC','positivo',r"E'\U0001F600'",'scs=on',J('\U0001F600'),'\\U fora do BMP')
# ---------------- NOME ----------------
for i, (n, k, j, o) in enumerate([
  ('api_key','FORTE','api = qualificador forte; alvo do FN C03/C24','revisão E1'),
  ('v_auth_hint','AMBIGUO','auth + hint (PARCIAL) — alvo do FN C06','revisão E1'),
  ('apikey','FORTE','núcleo apikey — chave irmã do FN C11','revisão E1'),
  ('v_key','AMBIGUO','key isolado após remover v_','R9 C17/T18'),
  ('v_mid','NENHUM','sem núcleo','R9 C06'), ('v_prefix','NENHUM','sem núcleo','R9 C07'),
  ('headers','NENHUM','sem núcleo','R9 T18'), ('Authorization','FORTE','authorization isolado','R9 C17'),
  ('Content-Type','NENHUM','sem núcleo','R9 T18'),
  ('input_tokens','FRACO','input = qualificador de negócio','código real'),
  ('cached_input_tokens','FRACO','qualificadores de negócio','código real'),
  ('reasoning_tokens','FRACO','reasoning = qualificador de negócio','código real'),
  ('dedupe_key','FRACO','dedupe = qualificador de negócio','código real'),
  ('price_keys','FRACO','price = qualificador de negócio','código real'),
  ('key_fingerprint','AMBIGUO','key + fingerprint (PARCIAL)','código real'),
  ('access_key','FORTE','access = qualificador forte','código real'),
  ('lease_token','FORTE','token final (passo 6); risco R-N3','código real'),
  ('decrypted_secret','FORTE','secret final; decrypted não é DERIVADO','código real'),
  ('body_hash','NENHUM','DERIVADO sem núcleo','código real'),
  ('authenticated','NENHUM','PALAVRA COMUM','código real'),
  ('authorized_by','NENHUM','authorized não é núcleo','código real'),
  ('authorization_id','FRACO','authorization + id (METADADO)','código real'),
  ('context_credential_policy','FRACO','credential + policy (METADADO)','código real'),
  ('guide_live_ping','NENHUM','ping não é o componente pin (continência da E1 casaria)','código real'),
  ('compass_heading','NENHUM','compass não é o componente pass','código real'),
  ('cookie_consent','FRACO','cookie + consent (ESTADO)','literal real'),
  ('encrypt_iv','NENHUM','sem núcleo','código real'), ('gen_salt','NENHUM','sem núcleo','código real'),
  ('pgp_sym_encrypt','NENHUM','sem núcleo','código real'),
  ('PASSWORD','FORTE','maiúsculas: só A–Z são dobradas (sem locale)','E2'),
  ('Api-Key','FORTE','hífen separa componentes (forma entre aspas)','E2'),
  ('clientSecretHash','FORTE','DERIVADO depois de núcleo','E2'),
  ('passwordExpiresAt','FRACO','cauda METADADO','E2'), ('secret_count','FRACO','cauda METADADO','E2'),
  ('p_signature','FORTE','núcleo signature após remover p_','código real'),
  ('v_secret','FORTE','núcleo secret','código real'), ('webhookSecret','FORTE','camelCase','E2'),
  ('x_api_key','FORTE','x + api + key','E2'), ('OAuthToken','FORTE','OAuth é uma palavra; token final','E2'),
  ('oauth','NENHUM','PALAVRA COMUM (nome inteiro)','E2'), ('tokenizer','NENHUM','componente tokenizer ≠ token','E2'),
  ('max_tokens','FRACO','max = qualificador de negócio','código real'),
  ('notpriced','NENHUM','a continência da E1 casaria otp; componentes não','literal real'),
]):
    c(f'N{i+1:02d}', 'NOME', 'positivo' if k in ('FORTE','AMBIGUO') else 'negativo', n, 'sem aspas' if n.replace('_','').isalnum() else 'entre aspas', k, j, o)
c('N44','NOME','adversarial','pаssword','sem aspas (а = U+0430)','AMBIGUO','D-E2-3 revista: caractere fora do latim básico que não decompõe em ASCII + marca → AMBIGUO (homóglifo cirílico)', conf='PG_ESQUELETO')
c('N45','NOME','adversarial','api key','entre aspas','FORTE','proposta D-E2-4: espaço como separador em identificador entre aspas')
c('N46','NOME','adversarial','session_user','sem aspas','NENHUM','proposta D-E2-5: função SQL sem parênteses; pela regra literal do v3 daria AMBÍGUO')
c('N47','NOME','adversarial','city_key','sem aspas','AMBIGUO','código real; key de negócio fora da lista (risco R-N1; D-E2-7)')
c('N48','NOME','adversarial',r'U&"p\0061ssword"','identificador Unicode com escape','FORTE','decodifica o identificador (password) e classifica; o G5 da E1 continua acionando (u&_com_escape) — a classe é anotação, não libera', conf='E1_G5')
c('N49','NOME','adversarial','U&"p!0061ssword" UESCAPE \'!\'','identificador Unicode com UESCAPE','INDETERMINADO','UESCAPE não é decodificado; classe INDETERMINADO (nunca NENHUM); G5 da E1 aciona (uescape)', conf='E1_G5')
c('N50','NOME','adversarial',r'U&"p\D800ssword"','identificador Unicode com substituto isolado','INDETERMINADO','escape inválido: não decodifica, não classifica como NENHUM; G5 da E1 aciona', conf='E1_G5')
c('N51','NOME','negativo','U&"status"','identificador Unicode sem escape','NENHUM','sem barra invertida: tratado como identificador entre aspas comum', conf='NENHUMA')
c('N52','NOME','adversarial','api_kеy','sem aspas (е = U+0435)','AMBIGUO','homóglifo (D-E2-3)', conf='PG_ESQUELETO')
# --- revisão corretiva 2: política de caracteres não ASCII (D-E2-3 revista, §2.3.1). Conferência PG_ESQUELETO:
# o PostgreSQL calcula regexp_replace(normalize(nome, NFD), '([A-Za-z])[<U+0300>-<U+036F>]+', '\1', 'g') e o
# verificador confere se o esqueleto é ASCII (classe pelo esqueleto) ou não (AMBIGUO por caractere fora do latim básico).
for n, ctx, k, nat, j in [
  ('autenticação_token', 'esqueleto=autenticacao_token', 'FORTE', 'positivo', 'acento latino legítimo: classe pelo esqueleto (token final); não vira AMBIGUO'),
  ('configuração', 'esqueleto=configuracao', 'NENHUM', 'negativo', 'acento latino legítimo, sem núcleo: NENHUM (a regra da revisão 1 dava AMBIGUO = FP)'),
  ('descrição_curta', 'esqueleto=descricao_curta', 'NENHUM', 'negativo', 'acento latino legítimo, sem núcleo'),
  ('nome_usuário', 'esqueleto=nome_usuario', 'NENHUM', 'negativo', 'acento latino legítimo, sem núcleo'),
  ('café_status', 'esqueleto=cafe_status', 'NENHUM', 'negativo', 'acento latino legítimo, sem núcleo'),
  ('senha', 'esqueleto=senha', 'NENHUM', 'negativo', 'LIMITAÇÃO DE IDIOMA: o léxico do v3 é inglês; senha não é núcleo (risco R-N6)'),
  ('pàssword', 'esqueleto=password', 'FORTE', 'adversarial', 'diacrítico sobre letra ASCII é removido: password'),
  ('pȧssword', 'esqueleto=password', 'FORTE', 'adversarial', 'marca combinante U+0307 já decomposta é removida: password'),
  ('äpi_key', 'esqueleto=api_key', 'FORTE', 'adversarial', 'diacrítico no qualificador: api_key'),
  ('ﬁeld_token', 'caractere=U+FB01 (ligadura fi)', 'AMBIGUO', 'adversarial', 'ligadura: NFD não decompõe (só NFKD); fora do latim básico → AMBIGUO'),
  ('кеу', 'caractere=cirílico em todo o nome', 'AMBIGUO', 'adversarial', 'confusável de script inteiro (parece key): sem tabela de confusáveis, todo caractere fora do latim básico → AMBIGUO'),
  ('пароль', 'caractere=cirílico em todo o nome', 'AMBIGUO', 'adversarial', 'nome em outro alfabeto: AMBIGUO pela política conservadora (não é homóglifo)'),
  ('αpi_key', 'caractere=U+03B1 (grego)', 'AMBIGUO', 'adversarial', 'mistura latim + grego'),
  ('ｐａｓｓｗｏｒｄ', 'caractere=U+FF50 e seguintes (largura total)', 'AMBIGUO', 'adversarial', 'largura total: NFD não converte'),
  ('pass​word', 'caractere=U+200B (largura zero)', 'AMBIGUO', 'adversarial', 'caractere de formatação invisível'),
  ('größe', 'caractere=U+00DF', 'AMBIGUO', 'adversarial', 'FP DA POLÍTICA: ß é latino legítimo mas não decompõe em ASCII + marca'),
  ('straße_id', 'caractere=U+00DF', 'AMBIGUO', 'adversarial', 'FP DA POLÍTICA (ß)'),
  ('øre_valor', 'caractere=U+00F8', 'AMBIGUO', 'adversarial', 'FP DA POLÍTICA: ø não decompõe'),
  ('ınput_tokens', 'caractere=U+0131 (i sem ponto)', 'AMBIGUO', 'adversarial', 'ı parece i (input_tokens seria FRACO): a política dá AMBIGUO, mais forte que o FRACO'),
]:
    c(f'N{sum(1 for x in L if x[1] == "NOME") + 1:02d}', 'NOME', nat, n, ctx, k, j, 'E2', 'PG_ESQUELETO')
# ---------------- PAPEL ----------------
for i, (n, ctx, esp, j) in enumerate([
  ('key','sem aspas','CHAVE','lista exata'), ('KEY','sem aspas','CHAVE','sem aspas o PostgreSQL dobra para minúsculas'),
  ('"Key"','entre aspas','DESCONHECIDO','entre aspas não há dobra: Key ≠ key (proposta)'),
  ('"key"','entre aspas','CHAVE','entre aspas, minúsculas'), ('t.key','qualificado','CHAVE','papel pelo último componente'),
  ('value','sem aspas','VALOR','lista exata'), ('payload','sem aspas','VALOR','lista exata'),
  ('credential_type','sem aspas','DESCONHECIDO; sensibilidade FRACO','C19: *_type não é CLASSIFICADOR'),
  ('token_type','sem aspas','DESCONHECIDO; sensibilidade FRACO','C19'), ('kind','sem aspas','CLASSIFICADOR','lista exata'),
  ('setting_name','sem aspas','CHAVE','lista exata'), ('key_name','sem aspas','DESCONHECIDO; sensibilidade FRACO','fora da lista exata'),
  ('secret_value','sem aspas','DESCONHECIDO; sensibilidade FORTE ⇒ VALOR sensível','invariante 1 da 5.4'),
  ('"value "','entre aspas','DESCONHECIDO','espaço no nome: não é value'), ('role','sem aspas','CLASSIFICADOR','lista exata'),
  ('t.Key','qualificado sem aspas','CHAVE','sem aspas dobra: key'), ('"T"."key"','qualificado entre aspas','CHAVE','último componente key'),
  ('"T"."Key"','qualificado entre aspas','DESCONHECIDO','Key entre aspas ≠ key'), ('s.t.value','qualificado em 3 partes','VALOR','último componente'),
  ('kеy','sem aspas (е = U+0435)','DESCONHECIDO','homóglifo não entra na lista exata'), ('v_value','sem aspas','DESCONHECIDO','prefixo v_ só é removido para sensibilidade, não para papel'),
  ('k','sem aspas','CHAVE','lista exata'), ('v','sem aspas','VALOR','lista exata'), (r'U&"k\0065y"','identificador Unicode','CHAVE (anotação)','decodifica para key; G5 da E1 continua acionando (o campo segue omitido)'),
  ('keys','sem aspas','DESCONHECIDO','plural fora da lista exata'), ('type_','sem aspas','DESCONHECIDO','sufixo _ fora da lista exata'),
]):
    c(f'P{i+1:02d}', 'PAPEL', 'positivo' if not esp.startswith('DESCONHECIDO') else 'negativo', n, ctx, esp, j)
# --- revisão corretiva 2: PAPEL adversarial. Regras inalteradas: lista exata do v3 (§5.4), sem esqueleto, sem dobra
# em identificador entre aspas, pelo último componente. Nenhum classificador novo.
for n, ctx, esp, j in [
  (r'U&"v\0061lue"', 'Unicode com escape válido', 'VALOR (anotação)', 'decodifica para value; o G5 da E1 continua acionando (campo segue omitido)'),
  ('U&"k!0065y" UESCAPE \'!\'', 'Unicode com UESCAPE', 'INDETERMINADO', 'UESCAPE não é decodificado: papel não inferido (nunca CHAVE); G5 aciona'),
  (r'U&"k\D800y"', 'Unicode com escape inválido', 'INDETERMINADO', 'substituto isolado: papel não inferido; G5 aciona'),
  ('U&"key"', 'Unicode sem escape', 'CHAVE', 'sem barra invertida: igual a "key"'),
  ('U&"Key"', 'Unicode sem escape, caixa', 'DESCONHECIDO', 'igual a "Key": entre aspas não há dobra'),
  ('"kеy"', 'entre aspas com homóglifo (е = U+0435)', 'DESCONHECIDO', 'homóglifo entre aspas: fora da lista exata'),
  ('"vаlue"', 'entre aspas com homóglifo (а = U+0430)', 'DESCONHECIDO', 'homóglifo entre aspas'),
  ('"ｋｅｙ"', 'entre aspas, largura total', 'DESCONHECIDO', 'sem normalização de compatibilidade no papel'),
  ('"public"."Value"', 'qualificado em 2 partes, caixa', 'DESCONHECIDO', 'último componente Value entre aspas ≠ value'),
  ('s."T".key', 'qualificado em 3 partes, misto', 'CHAVE', 'último componente key sem aspas'),
  ('key.t', 'qualificado em 2 partes', 'DESCONHECIDO', 'key é o qualificador, não o nome: papel pelo último componente (t)'),
  ('s.value.x', 'qualificado em 3 partes', 'DESCONHECIDO', 'value no meio não dá papel'),
  ('t."key "', 'qualificado, espaço final entre aspas', 'DESCONHECIDO', 'espaço faz parte do nome entre aspas'),
  ('"KEY"', 'entre aspas, maiúsculas', 'DESCONHECIDO', 'entre aspas não há dobra'),
  ('"Kind"', 'entre aspas, caixa', 'DESCONHECIDO', 'kind é CLASSIFICADOR só em minúsculas'),
  ('KIND', 'sem aspas, maiúsculas', 'CLASSIFICADOR', 'sem aspas dobra ASCII: kind'),
  ('kéy', 'sem aspas, acento latino', 'DESCONHECIDO', 'o papel NÃO usa o esqueleto da §2.3.1 (não amplia a lista exata)'),
  ('válue', 'sem aspas, acento latino', 'DESCONHECIDO', 'idem'),
  ('valor', 'sem aspas, português', 'DESCONHECIDO', 'lista exata é a do v3 (inglês); não há tradução'),
  ('keyword', 'fragmento key', 'DESCONHECIDO', 'contém key, mas a lista é por nome inteiro'),
  ('monkey', 'fragmento key', 'DESCONHECIDO', 'contém key no fim'),
  ('key_value', 'fragmentos key e value', 'DESCONHECIDO', 'dois fragmentos de papel não dão papel'),
  ('value_type', 'fragmentos value e type', 'DESCONHECIDO', 'event_type e entity_type estão na lista; value_type não'),
  ('prototype', 'fragmento type', 'DESCONHECIDO', 'contém type'),
  ('entity_types', 'plural de item da lista', 'DESCONHECIDO', 'entity_type está na lista; o plural não'),
  ('typed_value', 'fragmentos type e value', 'DESCONHECIDO', 'nenhum dos dois é o nome inteiro'),
]:
    c(f'P{sum(1 for x in L if x[1] == "PAPEL") + 1:02d}', 'PAPEL', 'adversarial', n, ctx, esp, j)
# ---------------- POS ----------------
for i, (s, alvo, esp, j) in enumerate([
  ("select encrypt(x, 'k', 'aes')", 'encrypt', 'FUNCAO', 'seguido de ('),
  ("select x::token_type", 'token_type', 'TIPO', 'depois de ::'),
  ("select cast(x as secret_t)", 'secret_t', 'TIPO', 'depois de AS dentro de CAST'),
  ("select decrypted_secret from vault.decrypted_secrets", 'vault', 'QUALIFICADOR', 'antes de .'),
  ("select decrypted_secret from vault.decrypted_secrets", 'decrypted_secrets', 'MEMBRO_QUALIFICADO', 'depois de .'),
  ("v_token := 'x';", 'v_token', 'ALVO_ATRIBUICAO', 'antes de :='),
  ("select 1 where api_key = 'x'", 'api_key', 'OPERANDO_COMPARACAO', 'antes de ='),
  ("select f(p_token => 'x')", 'p_token', 'PARAMETRO_NOMEADO', 'antes de =>'),
  ("select data->>'password'", "'password'", 'CHAVE_JSON', 'literal depois de ->>'),
  ("select jsonb_build_object('apikey', v)", "'apikey'", 'ARG_CONSTRUTOR_CHAVE', '1º argumento (ímpar) de jsonb_build_object'),
  ("select session_user", 'session_user', 'FUNCAO_SEM_PARENTESES', 'proposta D-E2-5'),
  ('select "password"(x)', '"password"', 'FUNCAO', 'identificador entre aspas seguido de ('),
  ("select 1 where t.password = 'x'", 'password', 'OPERANDO_COMPARACAO', 'membro qualificado antes de ='),
  ("update t set api_key = 'x'", 'api_key', 'ALVO_SET', 'SET col ='),
  ("select 1 -- api_key = 'x'", 'api_key', 'NAO_IDENTIFICADOR', 'dentro de comentário de linha: não é identificador'),
  ("select 1 /* where api_key = 'x' */", 'api_key', 'NAO_IDENTIFICADOR', 'dentro de comentário de bloco'),
  ("select 'api_key = x'", 'api_key', 'NAO_IDENTIFICADOR', 'dentro de literal'),
  ("select $$api_key := 'x'$$", 'api_key', 'NAO_IDENTIFICADOR', 'dentro de corpo dólar opaco (não $function$)'),
  ("select 1 where s.t.api_key = 'x'", 'api_key', 'OPERANDO_COMPARACAO', 'nome qualificado em 3 partes'),
  ("select 1 where g(api_key) = 'x'", 'api_key', 'ARGUMENTO_FUNCAO', 'aninhado: o operando da comparação é g(...), não api_key'),
  ("select 1 where (api_key) = 'x'", 'api_key', 'OPERANDO_COMPARACAO', 'parêntese de agrupamento não muda a posição'),
  ("select 1 where api_key::text = 'x'", 'api_key', 'OPERANDO_COMPARACAO', 'cast antes do operador'),
  ("select 1 where 'x' = api_key", 'api_key', 'OPERANDO_COMPARACAO', 'literal à esquerda'),
  ("select 1 where api_key >= 'x'", 'api_key', 'OPERANDO_ORDEM', '>= não é gatilho de R2 (não confundir com =>)'),
  ("select api_key || 'x'", 'api_key', 'OPERANDO_CONCAT', 'concatenação não é comparação'),
  ("select 1 from t order by api_key", 'api_key', 'OUTRA', 'ORDER BY: posição sem gatilho'),
  ("select api_key from t where api_key is null", 'api_key', 'OUTRA', 'IS NULL: sem literal; sem gatilho'),
  ("select coalesce(api_key, '')", 'api_key', 'ARGUMENTO_FUNCAO', 'argumento de função: sem gatilho direto'),
  ("declare v_token text := 'x';", 'v_token', 'ALVO_DECLARACAO', 'DECLARE nome tipo := valor (o tipo fica entre alvo e operador)'),
  ("alter role r password 'x'", 'password', 'OPCAO_COMANDO_SENSIVEL', 'palavra-chave PASSWORD de CREATE/ALTER ROLE/USER: o literal seguinte é segredo'),
  ("select \"user\" from t", '"user"', 'OUTRA', 'entre aspas é coluna, não a função user'),
  ("select user", 'user', 'FUNCAO_SEM_PARENTESES', 'palavra reservada sem aspas (D-E2-5)'),
  ("select 1 where api_kеy = 'x'", 'api_kеy', 'OPERANDO_COMPARACAO', 'homóglifo (е cirílico): posição normal; classe AMBIGUO por D-E2-3'),
  ("select f(x => 1) where api_key => 'x'", 'api_key', 'OUTRA', '=> fora de lista de argumentos não é parâmetro nomeado (erro de sintaxe no PG; não é gatilho)'),
  ('select U&"p\\0061ssword" from t', 'U&"p\\0061ssword"', 'OUTRA', 'identificador Unicode no select-list; classe FORTE por N48; G5 continua'),
]):
    GAT = {'OPERANDO_COMPARACAO', 'ALVO_ATRIBUICAO', 'ALVO_SET', 'ALVO_DECLARACAO', 'PARAMETRO_NOMEADO', 'CHAVE_JSON',
           'ARG_CONSTRUTOR_CHAVE', 'OPCAO_COMANDO_SENSIVEL'}
    ADV = ('homóglifo', 'aninhado', '=>', 'Unicode', 'PASSWORD', 'dólar', 'entre aspas é coluna', 'comentário', 'literal', '>=')
    nat = 'adversarial' if any(k in j for k in ADV) else ('positivo' if esp in GAT else 'negativo')
    c(f'Q{i+1:02d}', 'POS', nat, s, alvo, esp, j)
# ---------------- DOBRA ----------------
for i, (s, esp, nat, j) in enumerate([
  ("'pa' || 'ssword'", J('password'), 'adversarial', 'nome FORTE partido em dois literais'),
  ("chr(112) || 'assword'", J('password'), 'adversarial', 'chr(<número>) é constante'),
  ("'pass' || 'word'::text", J('password'), 'adversarial', 'cast para text de constante'),
  ("'pa' || v || 'ssword'", 'NAO_DOBRAVEL', 'negativo', 'operando variável no meio'),
  ("concat('pa', 'ssword')", J('password'), 'adversarial', 'proposta D-E2-6: concat/concat_ws só de literais'),
  ("format('%s%s', 'pa', 'ssword')", 'NAO_DOBRAVEL', 'negativo', 'format não é dobrado (R8 na E3)'),
  (r"E'p\x61' || 'ssword'", J('password'), 'adversarial', 'decodifica e dobra'),
  ("'pa' || NULL", 'NAO_DOBRAVEL', 'negativo', 'NULL anula a concatenação; não há nome'),
  ("chr(v) || 'assword'", 'NAO_DOBRAVEL', 'negativo', 'chr de variável'),
  ("'max' || 'tokens'", J('maxtokens'), 'negativo', 'dobra em nome FRACO (não sensível)'),
  ("'not' || ' priced'", J('not priced'), 'negativo', 'dobra; espaço separa palavras (sem otp)'),
  ("'pa' || 'ss' || 'word'", J('password'), 'adversarial', 'três partes'),
  ("'pa'::varchar || 'ssword'", J('password'), 'adversarial', 'cast varchar de constante'),
  ("chr(0) || 'x'", 'NAO_DOBRAVEL', 'negativo', 'chr(0) falha no PostgreSQL; não dobra'),
]):
    c(f'F{i+1:02d}', 'DOBRA', nat, s, '-', esp, j)
# motivos de NAO_DOBRAVEL dos casos anteriores (conferência FORMA por motivo)
for x in L:
    if x[1] == 'DOBRA' and x[5] == 'NAO_DOBRAVEL':
        x[4] = {'F04': 'motivo=variavel', 'F06': 'motivo=funcao_fora_da_lista', 'F08': 'motivo=resultado_nulo',
                'F09': 'motivo=variavel', 'F14': 'motivo=erro_pg'}[x[0]]
# --- revisão corretiva 2: contrato de concat/concat_ws (D-E2-6, §2.5.1). Valor esperado = valor do PostgreSQL.
for s, ctx, esp, nat, j in [
  ("concat_ws('', 'pa', 'ssword')", '-', J('password'), 'adversarial', 'separador vazio literal, todos os argumentos constantes'),
  ("concat_ws('_', 'api', 'key')", '-', J('api_key'), 'adversarial', 'separador monta o nome'),
  ("concat('pa', NULL, 'ssword')", '-', J('password'), 'adversarial', 'concat ignora NULL (semântica do PG)'),
  ("concat_ws('_', 'api', NULL, 'key')", '-', J('api_key'), 'adversarial', 'concat_ws pula NULL sem separador duplo'),
  ("concat('pa'::text, 'ssword'::varchar)", '-', J('password'), 'adversarial', 'casts permitidos: text e varchar sem tamanho'),
  ("pg_catalog.concat('pa', 'ssword')", '-', J('password'), 'adversarial', 'qualificado pg_catalog é a função do sistema'),
  ("concat('pa', concat('ss', 'word'))", '-', J('password'), 'adversarial', 'aninhado, tudo constante'),
  ("concat('pa' || 'ss', 'word')", '-', J('password'), 'adversarial', '|| constante dentro do argumento'),
  (r"concat(E'p\x61', 'ssword')", '-', J('password'), 'adversarial', 'literal decodificado (§2.2) dentro de concat'),
  (r"concat_ws(E'\x5f', 'api', 'key')", '-', J('api_key'), 'adversarial', 'separador decodificado'),
  ("concat(CAST('pa' AS text), 'ssword')", '-', J('password'), 'adversarial', 'CAST(... AS text)'),
  ("concat(chr(112), 'assword')", '-', J('password'), 'adversarial', 'chr(<número>) validado (§2.2.3)'),
  ("concat_ws('_', 'max', 'tokens')", '-', J('max_tokens'), 'negativo', 'dobra em nome FRACO'),
  ("concat_ws('_')", 'motivo=erro_pg', 'NAO_DOBRAVEL', 'negativo', 'só o separador: o PG recusa (concat_ws exige ao menos um argumento além do separador; conferido)'),
  ("concat_ws('_', 'api', v)", 'motivo=variavel', 'NAO_DOBRAVEL', 'adversarial', 'separador literal NÃO torna constante: argumento variável → segmento dinâmico'),
  ("concat_ws(v, 'api', 'key')", 'motivo=variavel', 'NAO_DOBRAVEL', 'adversarial', 'separador variável'),
  ("concat('pa', v, 'ssword')", 'motivo=variavel', 'NAO_DOBRAVEL', 'adversarial', 'sem dobra parcial em volta da variável'),
  ("concat_ws('_', 'api', $1)", 'motivo=variavel', 'NAO_DOBRAVEL', 'adversarial', 'parâmetro posicional é variável'),
  ("concat_ws(NULL, 'api', 'key')", 'motivo=resultado_nulo', 'NAO_DOBRAVEL', 'adversarial', 'todos constantes, mas o separador NULL faz o PG devolver NULL: sem texto, não há dobra útil (exceção explícita da §2.5.1)'),
  ("concat_ws(NULL::text, 'api', 'key')", 'motivo=resultado_nulo', 'NAO_DOBRAVEL', 'adversarial', 'separador NULL com cast'),
  ("concat('pass', 1)", 'motivo=tipo_nao_texto', 'NAO_DOBRAVEL', 'negativo', 'argumento numérico: saída depende do tipo; fora do contrato'),
  ("concat('pa'::varchar(1), 'ssword')", 'motivo=cast_restrito', 'NAO_DOBRAVEL', 'adversarial', 'varchar com tamanho trunca (o PG dá pssword)'),
  ("concat('pa '::char(3), 'ssword')", 'motivo=cast_restrito', 'NAO_DOBRAVEL', 'adversarial', 'char(n) tem semântica de brancos própria'),
  ("concat('pass'::name, 'word')", 'motivo=cast_restrito', 'NAO_DOBRAVEL', 'adversarial', 'name trunca em 63 bytes'),
  ("concat(VARIADIC ARRAY['pa', 'ssword'])", 'motivo=variadic', 'NAO_DOBRAVEL', 'adversarial', 'forma VARIADIC fora do contrato'),
  ("public.concat('pa', 'ssword')", 'motivo=qualificado_fora', 'NAO_DOBRAVEL', 'adversarial', 'função de usuário com o mesmo nome'),
  ("concat('pa' COLLATE \"C\", 'ssword')", 'motivo=collate', 'NAO_DOBRAVEL', 'negativo', 'COLLATE fora da lista fechada de formas'),
  ("concat()", 'motivo=erro_pg', 'NAO_DOBRAVEL', 'negativo', 'sem argumentos: o PG recusa'),
  ("concat_ws('_', 'api', (select 'key'))", 'motivo=subconsulta', 'NAO_DOBRAVEL', 'adversarial', 'subconsulta não é constante na E2, mesmo que o PG a avalie'),
  ("concat_ws('_', 'api', current_user)", 'motivo=funcao_sem_parenteses', 'NAO_DOBRAVEL', 'adversarial', 'current_user é função (D-E2-5), não constante'),
  # --- revisão corretiva 3: resultado NULL × resultado vazio (regra única da §2.5.1)
  ("concat_ws(NULL, NULL)", 'motivo=resultado_nulo', 'NAO_DOBRAVEL', 'negativo', 'tudo NULL com separador NULL: o PG devolve NULL'),
  ("concat_ws(NULL::text, 'pass', 'word')", 'motivo=resultado_nulo', 'NAO_DOBRAVEL', 'adversarial', 'NULL não é tratado como separador vazio: não surge password (os literais seguem examinados um a um na FRAG)'),
  ("'pa' || NULL::text", 'motivo=resultado_nulo', 'NAO_DOBRAVEL', 'negativo', '|| com NULL: o PG devolve NULL'),
  ("concat('pa', NULL)", '-', J('pa'), 'negativo', 'concat ignora o NULL: dobra para pa'),
  ("concat_ws('_', 'api', NULL)", '-', J('api'), 'negativo', 'concat_ws pula o NULL e não acrescenta separador'),
  ("concat_ws('_', NULL)", '-', J(''), 'negativo', 'separador não NULL e só NULL a juntar: o PG devolve cadeia vazia; dobra para vazio, sem nome'),
  ("concat(NULL)", '-', J(''), 'negativo', 'concat só de NULL: cadeia vazia (não NULL)'),
  ("concat(NULL::text, NULL)", '-', J(''), 'negativo', 'idem, com cast'),
]:
    c(f'F{sum(1 for x in L if x[1] == "DOBRA") + 1:02d}', 'DOBRA', nat, s, ctx, esp, j)
# ---------------- DIN ----------------
# Associação EXATA (DESENHO-E2.md §2.6): (1) alvo de := / SET col = / DECLARE := / AS alias cuja expressão à direita É o
# segmento (só parênteses de agrupamento, casts e a própria cadeia || no caminho); (2) chave irmã literal do argumento
# ímpar anterior em jsonb_build_object/json_build_object, e chaves ancestrais de construtores aninhados diretamente;
# (3) operando do outro lado de = / <> quando o segmento é o operando inteiro. Qualquer outra coisa → INDETERMINADO.
for i, (s, esp, nat, j, o) in enumerate([
  ("api_key := ('abcp') || ('def123p');", 'ASSOC=EXATA(atribuicao:api_key); NOME=SENSIVEL; FRAG=NEUTRO', 'adversarial', 'FN C03 da E1', 'regressão C03#r8'),
  ("api_key := ('abcq')::text || (('defq'))::text;", 'ASSOC=EXATA(atribuicao:api_key); NOME=SENSIVEL; FRAG=NEUTRO', 'adversarial', 'FN C24 da E1 (casts no caminho)', 'regressão C24#r8'),
  ("v_auth_hint := 'abc9' || v_mid || 'def9';", 'ASSOC=EXATA(atribuicao:v_auth_hint); NOME=SENSIVEL; FRAG=NEUTRO', 'adversarial', 'FN C06 da E1', 'regressão C06#r8'),
  ("v := jsonb_build_object('apikey', v_p || 'def4');", 'ASSOC=EXATA(chave_irma:apikey); NOME=SENSIVEL; FRAG=NEUTRO', 'adversarial', 'FN C11 da E1', 'regressão C11#r8'),
  ("api_key := v_prefix || 'tailsecret9';", 'ASSOC=EXATA(atribuicao:api_key); NOME=SENSIVEL; FRAG=SENSIVEL(secret)', 'positivo', 'conflito G6 C07', 'regressão C07#r8'),
  ("h := jsonb_build_object('Authorization', 'Bearer ' || v_key);", 'ASSOC=EXATA(chave_irma:Authorization); NOME=SENSIVEL; FRAG=SENSIVEL(bearer)', 'positivo', 'conflito G6 C17', 'regressão C17#r8'),
  ("headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key)", 'ASSOC=EXATA(chave_irma:Authorization); NOME=SENSIVEL; FRAG=SENSIVEL(bearer)', 'positivo', 'conflito G6 T18 (chave irmã é o 3º argumento, não o 1º)', 'regressão T18#r7'),
  ("jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_key'))", 'ASSOC=EXATA(chave_irma:Authorization); NOME=SENSIVEL; FRAG=SENSIVEL(bearer)', 'positivo', 'conflito G6 F05 (a comparação name = ... da subconsulta é independente)', 'regressão F05#157-sql'),
  ("execute 'alter role app_user password ' || quote_literal('rzquotelit');", 'ASSOC=INDETERMINADO(sem_alvo); NOME=-; FRAG=SENSIVEL(password)', 'positivo', 'conflito G6 R30 (2ª instrução): EXECUTE não tem alvo', 'regressão R30#r8-complemento'),
  ("v_msg := 'reservation ' || p_id;", 'ASSOC=EXATA(atribuicao:v_msg); NOME=NEUTRO; FRAG=NEUTRO', 'negativo', 'padrão de código real (corpus:111)', 'corpus'),
  ("v_result := 'insert' || v_op;", 'ASSOC=EXATA(atribuicao:v_result); NOME=NEUTRO; FRAG=NEUTRO', 'negativo', 'padrão de código real (corpus:7)', 'corpus'),
  ("v_label := 'max' || 'tokens' || v_n;", 'ASSOC=EXATA(atribuicao:v_label); NOME=NEUTRO; FRAG=NEUTRO', 'negativo', 'dobra em maxtokens (FRACO)', 'E2'),
  ("v_note := 'not' || ' priced' || v_x;", 'ASSOC=EXATA(atribuicao:v_note); NOME=NEUTRO; FRAG=NEUTRO', 'negativo', 'FP potencial da E1 (otp por continência) desaparece', 'revisão E1'),
  ("v_x := 'pin' || v_code;", 'ASSOC=EXATA(atribuicao:v_x); NOME=NEUTRO; FRAG=SENSIVEL(pin)', 'positivo', 'núcleo pin no literal', 'E2'),
  ("v_url := 'https://h/?token=' || v_tok;", 'ASSOC=EXATA(atribuicao:v_url); NOME=NEUTRO; FRAG=SENSIVEL(token)', 'adversarial', 'nome dentro de URL', 'E2'),
  ("v_city_key := 'sp-' || v_n;", 'ASSOC=EXATA(atribuicao:v_city_key); NOME=SENSIVEL; FRAG=NEUTRO', 'adversarial', 'risco R-N1: key de negócio vira sensível', 'código real'),
  # --- revisão corretiva: múltiplas atribuições, subconsultas, aninhamento, comparações independentes
  ("update t set api_key = 'k', note = 'a' || v;", 'ASSOC=EXATA(set:note); NOME=NEUTRO; FRAG=NEUTRO', 'negativo', 'duas atribuições na mesma instrução: o segmento é de note, não de api_key', 'E2'),
  ("update t set note = 'a' || v, api_key = 'k';", 'ASSOC=EXATA(set:note); NOME=NEUTRO; FRAG=NEUTRO', 'negativo', 'ordem invertida', 'E2'),
  ("update t set api_key = 'a' || v, note = 'k';", 'ASSOC=EXATA(set:api_key); NOME=SENSIVEL; FRAG=NEUTRO', 'positivo', 'a atribuição certa é a sensível', 'E2'),
  ("v_y := 'a' || v; api_key := 'k';", 'ASSOC=EXATA(atribuicao:v_y); NOME=NEUTRO; FRAG=NEUTRO', 'negativo', 'atribuição sensível na instrução seguinte não contamina', 'E2'),
  ("api_key := coalesce('a' || v, 'b');", 'ASSOC=INDETERMINADO(funcao_no_caminho); NOME=-; FRAG=NEUTRO', 'adversarial', 'função entre alvo e segmento: não se infere', 'E2'),
  ("api_key := (select 'a' || v from t);", 'ASSOC=INDETERMINADO(subconsulta); NOME=-; FRAG=NEUTRO', 'adversarial', 'segmento dentro de subconsulta', 'E2'),
  ("v_x := (select 'a' || v from t where api_key = 'k');", 'ASSOC=INDETERMINADO(subconsulta); NOME=-; FRAG=NEUTRO', 'adversarial', 'comparação sensível na mesma subconsulta não associa', 'E2'),
  ("select 1 from t where api_key = 'k' and note = 'a' || v;", 'ASSOC=EXATA(comparacao:note); NOME=NEUTRO; FRAG=NEUTRO', 'negativo', 'comparações independentes no mesmo WHERE', 'E2'),
  ("select 1 from t where note = 'a' || v and api_key = 'k';", 'ASSOC=EXATA(comparacao:note); NOME=NEUTRO; FRAG=NEUTRO', 'negativo', 'ordem invertida', 'E2'),
  ("select 1 from t where api_key = 'a' || v;", 'ASSOC=EXATA(comparacao:api_key); NOME=SENSIVEL; FRAG=NEUTRO', 'positivo', 'segmento é o operando inteiro', 'E2'),
  ("select 1 from t where 'a' || v = api_key;", 'ASSOC=EXATA(comparacao:api_key); NOME=SENSIVEL; FRAG=NEUTRO', 'positivo', 'operando à esquerda', 'E2'),
  ("select 1 from t where api_key in ('a' || v, 'b');", 'ASSOC=INDETERMINADO(lista); NOME=-; FRAG=NEUTRO', 'adversarial', 'lista IN: associação fica para R6 na E3', 'E2'),
  ("select 1 from t where api_key = 'a' || v || 'b' and x = 1;", 'ASSOC=EXATA(comparacao:api_key); NOME=SENSIVEL; FRAG=NEUTRO', 'positivo', 'AND fecha o operando', 'E2'),
  ("select 1 from t where api_key = upper('a' || v);", 'ASSOC=INDETERMINADO(funcao_no_caminho); NOME=-; FRAG=NEUTRO', 'adversarial', 'função envolve o segmento', 'E2'),
  ("select jsonb_build_object('apikey', 'x', 'note', 'a' || v);", 'ASSOC=EXATA(chave_irma:note); NOME=NEUTRO; FRAG=NEUTRO', 'negativo', 'chave irmã é a do par, não a primeira do construtor', 'E2'),
  ("select jsonb_build_object(v_k, 'a' || v);", 'ASSOC=INDETERMINADO(chave_nao_literal); NOME=-; FRAG=NEUTRO', 'adversarial', 'chave vinda de variável', 'E2'),
  ("select jsonb_build_object('note', jsonb_build_object('apikey', 'a' || v));", 'ASSOC=EXATA(chave_irma:apikey); NOME=SENSIVEL; FRAG=NEUTRO', 'positivo', 'construtor aninhado: a chave irmã é a do construtor interno', 'E2'),
  ("select jsonb_build_object('apikey', jsonb_build_object('n', 'a' || v));", 'ASSOC=EXATA(chave_ancestral:apikey); NOME=SENSIVEL; FRAG=NEUTRO', 'adversarial', 'chave ancestral sensível em construtores diretamente aninhados', 'E2'),
  ("select jsonb_build_object('apikey', 'x') || jsonb_build_object('n', 'a' || v);", 'ASSOC=EXATA(chave_irma:n); NOME=NEUTRO; FRAG=NEUTRO', 'negativo', 'construtores irmãos concatenados não se associam', 'E2'),
  ("select 'a' || v as api_key;", 'ASSOC=EXATA(alias:api_key); NOME=SENSIVEL; FRAG=NEUTRO', 'positivo', 'alias da expressão', 'E2'),
  ("select 'a' || v as note, api_key from t;", 'ASSOC=EXATA(alias:note); NOME=NEUTRO; FRAG=NEUTRO', 'negativo', 'coluna sensível vizinha no select-list', 'E2'),
  ("perform f(api_key, 'a' || v);", 'ASSOC=INDETERMINADO(argumento_de_funcao); NOME=-; FRAG=NEUTRO', 'adversarial', 'argumento vizinho de função desconhecida não associa', 'E2'),
  ("select case when api_key = 'k' then 'a' || v end;", 'ASSOC=INDETERMINADO(case); NOME=-; FRAG=NEUTRO', 'adversarial', 'CASE: associação é R5 na E3', 'E2'),
]):
    c(f'G{i+1:02d}', 'DIN', nat, s, '-', esp, j, o)
# --- revisão corretiva 2: concat/concat_ws como segmento dinâmico (D-E2-6). A E1 aprovada só vê cadeias ||: a
# conferência E1_SEM_SEGMENTO registra o FATO de que a E1 não acha segmento aqui (lacuna; comportamento inalterado).
for s, esp, nat, j in [
  ("v_h := concat_ws(' ', 'Bearer', v_tok);", 'ASSOC=EXATA(atribuicao:v_h); NOME=NEUTRO; FRAG=SENSIVEL(bearer)', 'adversarial', 'concat_ws com separador literal e argumento variável é segmento dinâmico na E2; a E1 não o vê (sem G6): lacuna registrada'),
  ("api_key := concat('abc', v_mid, 'def');", 'ASSOC=EXATA(atribuicao:api_key); NOME=SENSIVEL; FRAG=NEUTRO', 'adversarial', 'concat com variável no meio: segmento dinâmico com alvo sensível; a E1 não o vê'),
  ("v_x := concat_ws('_', 'api', 'key');", 'SEM_SEGMENTO (dobra: api_key)', 'negativo', 'todos os argumentos constantes: não é segmento dinâmico; a dobra (§2.5.1) anota api_key'),
]:
    c(f'G{sum(1 for x in L if x[1] == "DIN") + 1:02d}', 'DIN', nat, s, '-', esp, j, 'E2', 'E1_SEM_SEGMENTO')
# ---------------- ALIN ----------------
# origem = registro publicado (id#grupo de resultado-execucao-on.csv). PUBLICADO: a candidata é a saída publicada do
# MESMO registro, na instrução correspondente. PUBLICADO_DIVERGE: o registro existe e a candidata NÃO é a saída dele
# (prova que saída de outra entrada não aprova). Sem registro inequívoco: SEM_CONFERENCIA (verifica-matriz-e2.py).
C24OUT = "api_key := ([omitido])::text || (([omitido]))::text;"
C11OUT = "v := jsonb_build_object('apikey', v_p || '[omitido]');"
R30B = "execute 'alter role app_user password ' || quote_literal('rzquotelit');"
for s, cand, esp, nat, j, ref, conf in [
  ("api_key := ('abcp') || ('def123p');", "api_key := ([omitido]) || ([omitido]);", 'R9_COBRE (2/2 literais)', 'positivo', 'C03: marcador sem aspas', 'C03#r8', 'PUBLICADO'),
  ("api_key := v_prefix || 'tailsecret9';", "api_key := v_prefix || [omitido];", 'R9_COBRE (1/1)', 'positivo', 'C07', 'C07#r8', 'PUBLICADO'),
  ("v := jsonb_build_object('apikey', v_p || 'def4');", C11OUT, 'R9_COBRE (valor; chave apikey preservada)', 'positivo', 'C11: marcador entre aspas', 'C11#r8', 'PUBLICADO'),
  ("h := jsonb_build_object('Authorization', 'Bearer ' || v_key);", "h := jsonb_build_object('Authorization', '[omitido]' || v_key);", 'R9_COBRE (1/1 do segmento)', 'positivo', 'C17', 'C17#r8', 'PUBLICADO'),
  ("h := jsonb_build_object('Authorization', 'Bearer ' || 'rzbearercat');", "h := jsonb_build_object('Authorization', '[omitido]');", 'R9_COBRE (colapso de 2 constantes em 1 marcador)', 'adversarial', 'R30 (1ª instrução): a R9 junta constantes concatenadas', 'R30#r8-complemento', 'PUBLICADO'),
  ("v_auth_hint := 'abc9' || v_mid || 'def9';", "v_auth_hint := [omitido] || v_mid || [omitido];", 'R9_COBRE (2/2)', 'positivo', 'C06', 'C06#r8', 'PUBLICADO'),
  ("api_key := ('abcq')::text || (('defq'))::text;", C24OUT, 'R9_COBRE (2/2)', 'positivo', 'C24', 'C24#r8', 'PUBLICADO'),
  ("api_key := ('abcp') || ('def123p');", "api_key := ('abcp') || ('def123p');", 'R9_NAO_COBRE', 'negativo', 'candidata igual à entrada (não é a saída publicada de C03)', 'C03#r8', 'PUBLICADO_DIVERGE'),
  ("api_key := ('abcp') || ('def123p');", "key := ([omitido]) || ([omitido]);", 'INDETERMINADO', 'adversarial', 'esqueleto não confere (identificador mudou)', 'C03#r8', 'PUBLICADO_DIVERGE'),
  ("api_key := 'a' || v || 'b';", "api_key := [omitido] || v || 'b';", 'R9_NAO_COBRE (1/2)', 'adversarial', 'cobertura parcial não conta como cobre (sintético, sem registro publicado)', 'E2', 'NENHUMA'),
  ("api_key := 'a' || v;", None, 'INDETERMINADO', 'adversarial', 'candidata ausente (falha fechada, cf. G8 na E3)', 'E2', 'NENHUMA'),
  # --- revisão corretiva 2: saída de OUTRA entrada não pode aprovar
  ("api_key := ('abcp') || ('def123p');", C24OUT, 'INDETERMINADO', 'adversarial', 'candidata = saída publicada de C24, outra entrada; a busca global por substring da revisão 1 aprovava', 'C03#r8', 'PUBLICADO_DIVERGE'),
  ("api_key := v_prefix || 'tailsecret9';", "api_key := v_prefix || [omitido]", 'INDETERMINADO', 'adversarial', 'candidata = trecho da saída de C07 (sem ;): substring não é par', 'C07#r8', 'PUBLICADO_DIVERGE'),
  ("h := jsonb_build_object('Authorization', 'Bearer ' || v_key);", C11OUT, 'INDETERMINADO', 'adversarial', 'candidata = saída publicada de C11, outra entrada', 'C17#r8', 'PUBLICADO_DIVERGE'),
  (R30B, "h := jsonb_build_object('Authorization', '[omitido]');", 'INDETERMINADO', 'adversarial', 'candidata = saída da OUTRA instrução do mesmo registro R30', 'R30#r8-complemento', 'PUBLICADO_DIVERGE'),
  (R30B, "execute 'alter role app_user password ' || quote_literal([omitido]);", 'R9_NAO_COBRE (1/2)', 'adversarial', 'R30 (2ª instrução): o literal do comando fica, o argumento de quote_literal é mascarado', 'R30#r8-complemento', 'PUBLICADO'),
]:
    c(f'A{sum(1 for x in L if x[1] == "ALIN") + 1:02d}', 'ALIN', nat, s, 'candidata=' + ('NULL' if cand is None else cand), esp, j,
      ('publicado ' + ref) if '#' in ref else ref, conf)
def conferencia(x):
    i, comp, nat, ent, ctx, esp, just, orig, conf = x
    if conf: return conf
    if comp == 'DEC': return {'REJEITADO': 'PG_REJEITA', 'NAO_TEXTO': 'PG_TIPO_BIT', 'NAO_DECODIFICAR': 'E1_G5_E_PG_ACEITA'}.get(esp, 'PG_VALOR')
    if comp == 'DOBRA': return 'FORMA' if esp == 'NAO_DOBRAVEL' else 'PG_VALOR'
    if comp == 'PAPEL': return 'E1_G5' if ent.startswith('U&') and ('\\' in ent or 'UESCAPE' in ent) else 'LISTA_V3'
    if comp == 'NOME': return 'V3_NOME?'
    if comp == 'POS': return 'E1_LEX'
    if comp == 'DIN': return 'E1_SEGMENTO_DINAMICO+PUBLICADO' if orig.startswith('regressão') else 'E1_SEGMENTO_DINAMICO'
    return 'NENHUMA'
for x in L: x[8] = conferencia(x)
print('id\tcomponente\tnatureza\tentrada\tcontexto\tesperado\tjustificativa\torigem\tconferencia')
for x in L:
    assert all('\t' not in str(y) and '\n' not in str(y) for y in x), x
    print('\t'.join(x))

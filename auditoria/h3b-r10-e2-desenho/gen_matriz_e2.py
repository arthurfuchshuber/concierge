# Matriz PROPOSTA de casos da E2 (desenho; ainda NÃO congelada para implementação — ver DESENHO-E2.md §5).
# Uso: python3 gen_matriz_e2.py > matriz-e2-proposta.tsv
# Colunas: id, componente, natureza (positivo|negativo|adversarial), entrada, contexto, esperado, justificativa, origem.
#   DEC   decodificação de literal: esperado = valor (JSON) | REJEITADO (o PostgreSQL recusa) | NAO_DECODIFICAR (G5
#         mantém a omissão) | NAO_TEXTO; contexto = scs da sessão. Conferido no PostgreSQL por verifica-matriz-e2.py.
#   NOME  classe do nome pela 5.3 do v3 (FORTE|AMBIGUO|FRACO|NENHUM, grafia do nomes-r10-v3.tsv); contexto = forma (sem aspas | entre aspas).
#   PAPEL papel da coluna pela 5.4 (lista exata) e, quando houver, a sensibilidade.
#   POS   posição sintática do identificador ou literal indicado no contexto.
#   DOBRA dobra de constantes concatenadas: esperado = valor (JSON) | NAO_DOBRAVEL.
#   DIN   anotação do segmento com concatenação dinâmica: SENSIVEL_POR_NOME | SENSIVEL_POR_FRAGMENTO | ambos | NEUTRO.
#   ALIN  alinhamento texto × saída da R9: R9_COBRE | R9_NAO_COBRE | INDETERMINADO; contexto = candidata (saída r9).
import json
L = []
def c(i, comp, nat, ent, ctx, esp, just, orig='E2'):
    L.append((i, comp, nat, ent, ctx, esp, just, orig))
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
c('N44','NOME','adversarial','pаssword','sem aspas (а = U+0430)','AMBIGUO','proposta D-E2-3: letra não ASCII misturada a ASCII → AMBÍGUO (homóglifo)')
c('N45','NOME','adversarial','api key','entre aspas','FORTE','proposta D-E2-4: espaço como separador em identificador entre aspas')
c('N46','NOME','adversarial','session_user','sem aspas','NENHUM','proposta D-E2-5: função SQL sem parênteses; pela regra literal do v3 daria AMBÍGUO')
c('N47','NOME','adversarial','city_key','sem aspas','AMBIGUO','código real; key de negócio fora da lista (risco R-N1; D-E2-7)')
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
]):
    c(f'P{i+1:02d}', 'PAPEL', 'positivo' if not esp.startswith('DESCONHECIDO') else 'negativo', n, ctx, esp, j)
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
]):
    c(f'Q{i+1:02d}', 'POS', 'positivo', s, alvo, esp, j)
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
# ---------------- DIN ----------------
for i, (s, esp, nat, j, o) in enumerate([
  ("api_key := ('abcp') || ('def123p');", 'SENSIVEL_POR_NOME (alvo api_key FORTE)', 'adversarial', 'FN C03 da E1', 'regressão C03#r8'),
  ("api_key := ('abcq')::text || (('defq'))::text;", 'SENSIVEL_POR_NOME (alvo api_key FORTE)', 'adversarial', 'FN C24 da E1', 'regressão C24#r8'),
  ("v_auth_hint := 'abc9' || v_mid || 'def9';", 'SENSIVEL_POR_NOME (alvo v_auth_hint AMBIGUO)', 'adversarial', 'FN C06 da E1', 'regressão C06#r8'),
  ("v := jsonb_build_object('apikey', v_p || 'def4');", 'SENSIVEL_POR_NOME (chave irmã apikey FORTE)', 'adversarial', 'FN C11 da E1', 'regressão C11#r8'),
  ("api_key := v_prefix || 'tailsecret9';", 'SENSIVEL_POR_NOME+FRAGMENTO', 'positivo', 'conflito G6 C07', 'regressão C07#r8'),
  ("h := jsonb_build_object('Authorization', 'Bearer ' || v_key);", 'SENSIVEL_POR_NOME+FRAGMENTO (chave irmã Authorization)', 'positivo', 'conflito G6 C17', 'regressão C17#r8'),
  ("headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key)", 'SENSIVEL_POR_NOME+FRAGMENTO (chave irmã Authorization)', 'positivo', 'conflito G6 T18', 'regressão T18#r7'),
  ("jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_key'))", 'SENSIVEL_POR_NOME+FRAGMENTO (chave irmã Authorization)', 'positivo', 'conflito G6 F05', 'regressão F05#157-sql'),
  ("execute 'alter role app_user password ' || quote_literal('rzquotelit');", 'SENSIVEL_POR_FRAGMENTO (password no comando)', 'positivo', 'conflito G6 R30 (2ª instrução)', 'regressão R30#r8-complemento'),
  ("v_msg := 'reservation ' || p_id;", 'NEUTRO', 'negativo', 'padrão de código real (corpus:111)', 'corpus'),
  ("v_result := 'insert' || v_op;", 'NEUTRO', 'negativo', 'padrão de código real (corpus:7)', 'corpus'),
  ("v_label := 'max' || 'tokens' || v_n;", 'NEUTRO', 'negativo', 'dobra em maxtokens (FRACO)', 'E2'),
  ("v_note := 'not' || ' priced' || v_x;", 'NEUTRO', 'negativo', 'FP potencial da E1 (otp por continência) desaparece', 'revisão E1'),
  ("v_x := 'pin' || v_code;", 'SENSIVEL_POR_FRAGMENTO (pin)', 'positivo', 'núcleo pin no literal', 'E2'),
  ("v_url := 'https://h/?token=' || v_tok;", 'SENSIVEL_POR_FRAGMENTO (token na query)', 'adversarial', 'nome dentro de URL', 'E2'),
  ("v_city_key := 'sp-' || v_n;", 'SENSIVEL_POR_NOME (alvo city_key AMBIGUO)', 'adversarial', 'risco R-N1: key de negócio vira sensível', 'código real'),
]):
    c(f'G{i+1:02d}', 'DIN', nat, s, '-', esp, j, o)
# ---------------- ALIN ----------------
for i, (s, cand, esp, nat, j) in enumerate([
  ("api_key := ('abcp') || ('def123p');", "api_key := ([omitido]) || ([omitido]);", 'R9_COBRE (2/2 literais)', 'positivo', 'C03: marcador sem aspas'),
  ("api_key := v_prefix || 'tailsecret9';", "api_key := v_prefix || [omitido];", 'R9_COBRE (1/1)', 'positivo', 'C07'),
  ("v := jsonb_build_object('apikey', v_p || 'def4');", "v := jsonb_build_object('apikey', v_p || '[omitido]');", 'R9_COBRE (valor; chave apikey preservada)', 'positivo', 'C11: marcador entre aspas'),
  ("h := jsonb_build_object('Authorization', 'Bearer ' || v_key);", "h := jsonb_build_object('Authorization', '[omitido]' || v_key);", 'R9_COBRE (1/1 do segmento)', 'positivo', 'C17'),
  ("h := jsonb_build_object('Authorization', 'Bearer ' || 'rzbearercat');", "h := jsonb_build_object('Authorization', '[omitido]');", 'R9_COBRE (colapso de 2 constantes em 1 marcador)', 'adversarial', 'R30: a R9 junta constantes concatenadas'),
  ("v_auth_hint := 'abc9' || v_mid || 'def9';", "v_auth_hint := [omitido] || v_mid || [omitido];", 'R9_COBRE (2/2)', 'positivo', 'C06'),
  ("api_key := ('abcq')::text || (('defq'))::text;", "api_key := ([omitido])::text || (([omitido]))::text;", 'R9_COBRE (2/2)', 'positivo', 'C24'),
  ("api_key := ('abcp') || ('def123p');", "api_key := ('abcp') || ('def123p');", 'R9_NAO_COBRE', 'negativo', 'candidata igual à entrada'),
  ("api_key := ('abcp') || ('def123p');", "key := ([omitido]) || ([omitido]);", 'INDETERMINADO', 'adversarial', 'esqueleto não confere (identificador mudou)'),
  ("api_key := 'a' || v || 'b';", "api_key := [omitido] || v || 'b';", 'R9_NAO_COBRE (1/2)', 'adversarial', 'cobertura parcial não conta como cobre'),
  ("api_key := 'a' || v;", None, 'INDETERMINADO', 'adversarial', 'candidata ausente (falha fechada, cf. G8 na E3)'),
]):
    c(f'A{i+1:02d}', 'ALIN', nat, s, 'candidata=' + ('NULL' if cand is None else cand), esp, j)
print('id\tcomponente\tnatureza\tentrada\tcontexto\tesperado\tjustificativa\torigem')
for x in L:
    assert all('\t' not in str(y) and '\n' not in str(y) for y in x), x
    print('\t'.join(x))

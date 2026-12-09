# Inventário dos identificadores do material histórico, para o desenho da E2 (só leitura; usa o lexer da E1 aprovado).
# Lê as 1.949 entradas da regressão da E1 (../h3b-r10-e1/testa-regressao-e1.sql), separa identificadores de material
# REAL (funções, políticas, expressões armazenadas, corpus) dos que só aparecem em casos de teste, e grava
# inventario-identificadores-reais.tsv com a classe PROPOSTA (5.3 do v3) para os que têm fragmento sensível.
# Uso (na pasta auditoria/h3b-r10-e2-desenho): PSQL=... python3 extrai-identificadores-e2.py
import re, sys
sys.path.insert(0, '../h3b-r10-e1')
from sombra_comum import roda, linhas
SB = open('../h3b-r10-e1/sombra-e1.sql', encoding='utf-8').read()
REG = open('../h3b-r10-e1/testa-regressao-e1.sql', encoding='utf-8').read()
i = REG.index(SB) + len(SB)
fim = """
select s.tipo, s.tok, count(*) as ocorrencias, count(distinct s.id) as entradas,
       count(distinct s.id) filter (where s.id like 'caso:%') as entradas_casos,
       bool_or(s.r1 = '(') as seguido_de_parentese, bool_or(s.l1 = '::') as depois_de_cast,
       bool_or(s.r1 = '.') as antes_de_ponto, bool_or(s.r1 in (':=', '=', '=>')) as antes_de_atribuicao_ou_igual
from sb_sig3 s where s.modo = 'on' and s.tipo in ('identificador', 'ident_aspas')
group by 1, 2 order by 1, 2;
"""
R = linhas(roda(REG[:i] + fim, 'on')[0])
FRAG = re.compile(r'secret|passw|pwd|token|apikey|api_key|private|credential|jwt|bearer|signature|otp|auth|pass|key|session|cookie|pin|hash|salt|cipher|encrypt', re.I)
# Classe proposta pela 5.3 do v3 (normalização + precedência), revisada à mão. "D-E2-n" = depende de decisão pendente
# (DESENHO-E2.md §8): a classe indicada é a que a regra literal do v3 produz, não a recomendada.
P = {
 '_city_key': ('AMBIGUO', 'key sem qualificador conhecido'), '_lock_key': ('FRACO', 'lock = qualificador de negócio antes de key'),
 '_subject_key': ('AMBIGUO', 'key sem qualificador conhecido'), 'access_key': ('FORTE', 'access = qualificador forte'),
 'auth': ('AMBIGUO', 'auth isolado'), 'authenticated': ('NENHUM', 'PALAVRA COMUM'),
 'authorization_id': ('FRACO', 'authorization + id (METADADO)'), 'authorized_at': ('NENHUM', 'authorized não é núcleo'),
 'authorized_by': ('NENHUM', 'authorized não é núcleo'), 'body_hash': ('NENHUM', 'DERIVADO sem núcleo'),
 'cached_input_tokens': ('FRACO', 'input = qualificador de negócio antes de tokens'),
 'can_manage_stay_authorizations': ('NENHUM', 'D-E2-2: plural authorizations fora do léxico (nome de função)'),
 'context_credential_policy': ('FRACO', 'credential + policy (METADADO)'),
 'credentials_released_at': ('FRACO', 'D-E2-1: credentials + released (ESTADO) + at'),
 'credentials_released_by': ('FRACO', 'D-E2-1: credentials + released (ESTADO) + by'),
 'decrypted_secret': ('FORTE', 'núcleo secret final; decrypted não é DERIVADO'), 'decrypted_secrets': ('FORTE', 'núcleo secrets final'),
 'dedupe_key': ('FRACO', 'dedupe = qualificador de negócio'), 'doc_key': ('AMBIGUO', 'key sem qualificador conhecido'),
 'encrypt': ('NENHUM', 'verbo; encrypted é que é DERIVADO'), 'encrypt_iv': ('NENHUM', 'sem núcleo'),
 'fiscal_authorization_consumptions': ('AMBIGUO', 'D-E2-1: authorization seguido de componente desconhecido (passo 7)'),
 'fiscal_authorization_issue': ('FRACO', 'authorization + issue (ESTADO)'),
 'fiscal_operation_authorizations': ('NENHUM', 'D-E2-2: plural authorizations fora do léxico'),
 'gateway_input_tokens': ('FRACO', 'input = qualificador de negócio'), 'gateway_output_tokens': ('FRACO', 'output = qualificador de negócio'),
 'gen_salt': ('NENHUM', 'sem núcleo'), 'guard_stay_authorizations': ('NENHUM', 'D-E2-2: plural authorizations fora do léxico'),
 'guide_live_ping': ('NENHUM', 'ping não é o componente pin'), 'hashtext': ('NENHUM', 'sem núcleo'), 'hashtextextended': ('NENHUM', 'sem núcleo'),
 'input_tokens': ('FRACO', 'input = qualificador de negócio'),
 'internal_set_checkin_credentials_release': ('FRACO', 'credentials + release (ESTADO)'),
 'jwt': ('FORTE', 'núcleo jwt'), 'key': ('AMBIGUO', 'key isolado'), 'key_fingerprint': ('AMBIGUO', 'key + fingerprint (PARCIAL)'),
 'lease_token': ('FORTE', 'token final com qualificador desconhecido (passo 6); risco de FP registrado (R-N3)'),
 'level_key': ('AMBIGUO', 'key sem qualificador conhecido'),
 'log_stay_authorization_change': ('AMBIGUO', 'D-E2-1: authorization seguido de componente desconhecido (passo 7)'),
 'output_tokens': ('FRACO', 'output = qualificador de negócio'), 'p_access_key': ('FORTE', 'access = qualificador forte'),
 'p_authorization': ('FORTE', 'authorization isolado'), 'p_authorized_by': ('NENHUM', 'authorized não é núcleo'),
 'p_body_hash': ('NENHUM', 'DERIVADO sem núcleo'), 'p_context_credential_policy': ('FRACO', 'credential + policy (METADADO)'),
 'p_dedupe_key': ('FRACO', 'dedupe = qualificador de negócio'), 'p_input_tokens': ('FRACO', 'input = qualificador de negócio'),
 'p_key': ('AMBIGUO', 'key isolado'), 'p_key_fingerprint': ('AMBIGUO', 'key + fingerprint (PARCIAL)'),
 'p_output_tokens': ('FRACO', 'output = qualificador de negócio'), 'p_payload_hash': ('NENHUM', 'DERIVADO sem núcleo'),
 'p_permitted_session_users': ('AMBIGUO', 'D-E2-1: session seguido de componente desconhecido (passo 7)'),
 'p_signature': ('FORTE', 'núcleo signature'), 'p_token': ('FORTE', 'núcleo token'), 'payload_hash': ('NENHUM', 'DERIVADO sem núcleo'),
 'pg_encrypt': ('NENHUM', 'sem núcleo'), 'pg_encrypt_iv': ('NENHUM', 'sem núcleo'), 'pg_gen_salt': ('NENHUM', 'sem núcleo'),
 'pg_gen_salt_rounds': ('NENHUM', 'sem núcleo'), 'pgp_key_id': ('FRACO', 'key + id (METADADO)'),
 'pgp_key_id_w': ('FRACO', 'D-E2-1: key + id (METADADO) + componente desconhecido'),
 'pgp_pub_encrypt': ('NENHUM', 'sem núcleo'), 'pgp_pub_encrypt_bytea': ('NENHUM', 'sem núcleo'), 'pgp_pub_encrypt_text': ('NENHUM', 'sem núcleo'),
 'pgp_sym_encrypt': ('NENHUM', 'sem núcleo'), 'pgp_sym_encrypt_bytea': ('NENHUM', 'sem núcleo'), 'pgp_sym_encrypt_text': ('NENHUM', 'sem núcleo'),
 'poi_key': ('AMBIGUO', 'key sem qualificador conhecido'), 'price_keys': ('FRACO', 'price = qualificador de negócio'),
 'reasoning_tokens': ('FRACO', 'reasoning = qualificador de negócio'),
 'session_user': ('AMBIGUO', 'D-E2-1/D-E2-5: session + user; é função SQL sem parênteses'),
 'signature': ('FORTE', 'núcleo signature'), 'subject_key': ('AMBIGUO', 'key sem qualificador conhecido'),
 'supersedes_key': ('AMBIGUO', 'key sem qualificador conhecido'), 'v_auth': ('AMBIGUO', 'auth isolado'),
 'v_secret': ('FORTE', 'núcleo secret'), 'v_token': ('FORTE', 'núcleo token'), 'version_key': ('AMBIGUO', 'key sem qualificador conhecido'),
 'city_key': ('AMBIGUO', 'key sem qualificador conhecido'), 'lock_key': ('FRACO', 'lock = qualificador de negócio'),
}
out = ['identificador\ttipo_token\tocorrencias\tentradas_reais\tposicoes_observadas\ttem_fragmento\tclasse_proposta\tjustificativa']
semclasse = []
for r in R:
    reais = int(r['entradas']) - int(r['entradas_casos'])
    if reais <= 0: continue
    pos = ','.join(k for k, v in (('funcao', r['seguido_de_parentese']), ('tipo', r['depois_de_cast']),
                                  ('qualificador', r['antes_de_ponto']), ('atrib_ou_igual', r['antes_de_atribuicao_ou_igual'])) if v == 't')
    f = bool(FRAG.search(r['tok']))
    k = r['tok'].lower() if r['tipo'] == 'identificador' else r['tok'][1:-1]
    c, j = P.get(k, ('NENHUM', 'sem fragmento sensível') if not f else ('?', 'sem classe proposta'))
    if c == '?': semclasse.append(k)
    out.append('\t'.join([r['tok'], r['tipo'], r['ocorrencias'], str(reais), pos or '-', 'sim' if f else 'não', c, j]))
open('inventario-identificadores-reais.tsv', 'w', encoding='utf-8').write('\n'.join(out) + '\n')
com = sum(1 for l in out[1:] if l.split('\t')[5] == 'sim')
print('identificadores reais', len(out) - 1, 'com fragmento', com, 'sem classe proposta', semclasse)

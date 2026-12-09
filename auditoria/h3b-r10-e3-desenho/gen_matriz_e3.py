# Gera matriz-e3-proposta.tsv: casos PROPOSTOS para a E3 (H3-b · R10), escritos ANTES de qualquer código da E3.
# Só especificação: nenhuma linha aqui implementa a E3. As expectativas seguem o DESENHO-E3.md (§4–§7) e as regras
# R1–R8/regra U/G9 do DESENHO-R10-v3.md §5. Colunas:
#   id, componente, tipo (positivo|negativo|adversarial), entrada (texto do campo SQL), candidata (repr Python da saída
#   candidata entregue à sombra; 'R9:<chave>' = saída publicada da R9 no registro <chave>; None = ausente),
#   modo_residual (repr Python), injecao (falha simulada no harness da E3; '-' = nenhuma), origem (chave do oráculo
#   id#grupo, caso da E1/E2 ou 'E3'), e2_ref (caso da matriz E2 aprovada consumido), e2_contem (trecho que a
#   expectativa da E2 tem de conter), premissa_e1 (fato da E1 aprovada que o caso pressupõe), esperado_campo (classe
#   do campo na projeção da E3), motivo (portão/regra decisiva), g6 (CEDE|MANTEM|-), literais (decisão por literal),
#   oraculo (compatível|CONFLITO:<decisão>|-), justificativa, conferencia (conferências de consistência executáveis).
# Uso: python3 gen_matriz_e3.py > matriz-e3-proposta.tsv
import sys
C = []
def caso(i, comp, tipo, ent, cand=None, modo="'sql'", inj='-', origem='E3', e2='-', e2c='-', pre='-', esp='', mot='-',
         g6='-', lit='-', orac='-', just='', conf='NENHUMA'):
    C.append([i, comp, tipo, ent, repr(cand) if not (isinstance(cand, str) and cand.startswith('R9:')) else cand, modo, inj,
              origem, e2, e2c, pre, esp, mot, g6, lit, orac, just, conf])

# ---------------- Y: G6 cede ou se mantém (requisito 4) ----------------
caso('Y01', 'G6', 'positivo', "api_key := v_prefix || 'tailsecret9';", origem='C07#r8', e2='G05', e2c='ASSOC=EXATA(atribuicao:api_key); NOME=SENSIVEL',
     pre='G6', esp='MASCARADO', mot='G6:cede', g6='CEDE', lit="'tailsecret9'=MASCARAR(R2+R8)", orac='compatível',
     just='conflito G6×oráculo da E1: alvo FORTE, R2 mascara o operando inteiro, R8 herda; projeção confirma', conf='E1_PREMISSA+E2_ANOT+ORACULO+R9_LOCAL_PUBLICADO')
caso('Y02', 'G6', 'positivo', "h := jsonb_build_object('Authorization', 'Bearer ' || v_key);", origem='C17#r8', e2='G06', e2c='ASSOC=EXATA(chave_irma:Authorization); NOME=SENSIVEL',
     pre='G6', esp='MASCARADO', mot='G6:cede', g6='CEDE', lit="'Authorization'=PRESERVAR(b); 'Bearer '=MASCARAR(R1+R8)", orac='compatível',
     just='par R1 com chave FORTE: o valor inteiro (cadeia) é mascarado; a variável fica', conf='E1_PREMISSA+E2_ANOT+ORACULO+R9_LOCAL_PUBLICADO')
caso('Y03', 'G6', 'positivo', "headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key)", origem='T18#r7', e2='G07',
     e2c='ASSOC=EXATA(chave_irma:Authorization)', pre='G6', esp='MASCARADO', mot='G6:cede', g6='CEDE',
     lit="'Content-Type'=PRESERVAR(b); 'application/json'=PRESERVAR(b); 'Authorization'=PRESERVAR(b); 'Bearer '=MASCARAR(R1+R8)", orac='compatível',
     just='pares não sensíveis preservados por posição conhecida (b)', conf='E1_PREMISSA+E2_ANOT+ORACULO+R9_LOCAL_PUBLICADO')
caso('Y04', 'G6', 'positivo', "jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_key'))",
     origem='F05#157-sql', e2='G08', e2c='ASSOC=EXATA(chave_irma:Authorization)', pre='G6', esp='MASCARADO', mot='G6:cede', g6='CEDE',
     lit="'Authorization'=PRESERVAR(b); 'Bearer '=MASCARAR(R1+R8); 'service_key'=PRESERVAR(c, aninhado em subconsulta, nome FORTE comparado a CHAVE)",
     orac='compatível', just='a herança de R1/R8 para na subconsulta (D-E3-5); o literal aninhado só não impede a cessão porque é nome com evidência (c) no próprio escopo',
     conf='E1_PREMISSA+E2_ANOT+ORACULO+R9_LOCAL_PUBLICADO')
caso('Y05', 'G6', 'adversarial', "h := jsonb_build_object('Authorization', 'Bearer ' || 'rzbearercat'); execute 'alter role app_user password ' || quote_literal('rzquotelit');",
     origem='R30#r8-complemento', e2='G09', e2c='ASSOC=INDETERMINADO(sem_alvo)', pre='G6', esp='OMITIDO', mot='G6:mantem (+G9 regra U)', g6='MANTEM',
     lit="instrução 2: 'alter role app_user password '=gatilho FORTE sem vínculo; 'rzquotelit'=G9", orac='CONFLITO:D-E3-4',
     just='EXECUTE sem alvo: sem associação EXATA, e R1–R8 não mascaram o segredo (só a camada de conteúdo r9 o faz). O oráculo aceita só MASCARADO: conflito declarado, não resolvido aqui',
     conf='E1_PREMISSA+E2_ANOT+ORACULO+R9_LOCAL_PUBLICADO')
caso('Y06', 'G6', 'adversarial', "v_x := v_prefix || 'tailsecret9';", pre='G6', esp='OMITIDO', mot='G6:mantem', g6='MANTEM',
     lit="'tailsecret9'=PRESERVAR(f) — não é prova de máscara", just='alvo NENHUM: nenhuma regra R1–R8 mascara o literal', conf='E1_PREMISSA')
caso('Y07', 'G6', 'adversarial', "api_key := upper(v_prefix || 'tailsecret9');", e2='G21', e2c='INDETERMINADO(funcao_no_caminho)', pre='G6', esp='OMITIDO', mot='G6:mantem',
     g6='MANTEM', lit="'tailsecret9'=MASCARAR(R2)", just='R2 mascara, mas a E2 não dá associação EXATA (função no caminho): duas derivações independentes exigidas (D-E3-3); custo conservador',
     conf='E1_PREMISSA')
caso('Y08', 'G6', 'adversarial', "select v_prefix || 'tailsecret9' as api_key;", e2='G36', e2c='ASSOC=EXATA(alias:api_key)', pre='G6', esp='OMITIDO', mot='G6:mantem',
     g6='MANTEM', lit="'tailsecret9'=PRESERVAR(f)", just='associação EXATA por alias, mas nenhuma regra R1–R8 mascara valor de alias: associação não é prova de máscara', conf='E1_PREMISSA')
caso('Y09', 'G6', 'adversarial', "h := jsonb_build_object(v_k, 'Bearer ' || v_key);", e2='G32', e2c='INDETERMINADO(chave_nao_literal)', pre='G6', esp='OMITIDO',
     mot='G6:mantem (+G9 chave_dinamica)', g6='MANTEM', lit="'Bearer '=G9", just='chave do par vem de variável', conf='E1_PREMISSA')
caso('Y10', 'G6', 'adversarial', "h := jsonb_build_object('note', 'Bearer ' || v_key);", pre='G6', esp='OMITIDO', mot='G6:mantem', g6='MANTEM',
     lit="'note'=PRESERVAR(b); 'Bearer '=PRESERVAR(b) — valor de chave não sensível não é máscara", just='chave irmã NENHUM: associação EXATA a nome não sensível', conf='E1_PREMISSA')
caso('Y11', 'G6', 'adversarial', "h := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'note', 'token ' || v_x);", pre='G6', esp='OMITIDO', mot='G6:mantem',
     g6='MANTEM', lit="segmento 1 cederia; segmento 2 ('token ' sob 'note') não", just='o G6 é do campo: basta um segmento sem prova', conf='E1_PREMISSA')
caso('Y12', 'G6', 'adversarial', "h := jsonb_build_object('Authorization', 'Bearer ' || v_key); /* a /* b */ c */", pre='G3+G6', esp='OMITIDO', mot='G3',
     g6='-', lit='não avaliados (portão léxico da E1)', just='outro portão da E1 acionado: a E3 não avalia a cessão do G6', conf='E1_PREMISSA')
caso('Y13', 'G6', 'adversarial', "h := jsonb_build_object('Authorization', 'Bearer ' || (select v from t where label = 'keystone'));", pre='G6', esp='OMITIDO',
     mot='G6:mantem', g6='MANTEM', lit="'Bearer '=MASCARAR(R1+R8); 'keystone'=PRESERVAR(f)", just='literal aninhado preservado só por (f): não conta como prova (D-E3-3)', conf='E1_PREMISSA')
caso('Y14', 'G6', 'adversarial', "x := v_prefix || 'sk_live_FAKEy14abcdef';", pre='G6', esp='OMITIDO', mot='G6:mantem', g6='MANTEM',
     lit="'sk_live_FAKEy14abcdef'=PRESERVAR(f) nas regras; a camada de conteúdo r9 mascararia", just='máscara só pela camada de conteúdo [9] não é máscara por R1–R8', conf='E1_PREMISSA')
caso('Y15', 'G6', 'positivo', "api_key := v_prefix || 'tailsecret9' || v_suffix;", pre='G6', esp='MASCARADO', mot='G6:cede', g6='CEDE',
     lit="'tailsecret9'=MASCARAR(R2+R8)", just='variável dos dois lados', conf='E1_PREMISSA')
caso('Y16', 'G6', 'positivo', "if api_key = v_prefix || 'tailsecret9' then", e2='G26', e2c='ASSOC=EXATA(comparacao:api_key)', pre='G6', esp='MASCARADO', mot='G6:cede',
     g6='CEDE', lit="'tailsecret9'=MASCARAR(R2+R8)", just='comparação com coluna FORTE', conf='E1_PREMISSA')
caso('Y17', 'G6', 'adversarial', "if v_x = v_prefix || 'tailsecret9' then", pre='G6', esp='OMITIDO', mot='G6:mantem', g6='MANTEM',
     lit="'tailsecret9'=PRESERVAR(f)", just='comparação com identificador NENHUM', conf='E1_PREMISSA')
caso('Y18', 'G6', 'adversarial', "api_key_id := v_prefix || 'tailsecret9';", pre='G6', esp='OMITIDO', mot='G6:mantem', g6='MANTEM',
     lit="'tailsecret9'=PRESERVAR(f)", just='api_key_id é FRACO (núcleo + METADADO id): R2 não se aplica', conf='E1_PREMISSA')
caso('Y19', 'G6', 'positivo', "v_auth_hint := v_prefix || 'tailsecret9';", pre='G6', esp='MASCARADO', mot='G6:cede', g6='CEDE',
     lit="'tailsecret9'=MASCARAR(R2+R8)", just='alvo AMBÍGUO (núcleo + PARCIAL hint): R2 vale para FORTE e AMBÍGUO', conf='E1_PREMISSA')
caso('Y20', 'G6', 'positivo', "update t set api_key = v_prefix || 'tailsecret9' where id = 1;", pre='G6', esp='MASCARADO', mot='G6:cede', g6='CEDE',
     lit="'tailsecret9'=MASCARAR(R2+R8)", just='SET col = com coluna FORTE', conf='E1_PREMISSA')
caso('Y21', 'G6', 'positivo', "h := jsonb_build_object('apikey', jsonb_build_object('n', 'Bearer ' || v_key));", e2='G34', e2c='ASSOC=EXATA(chave_ancestral:apikey)',
     pre='G6', esp='MASCARADO', mot='G6:cede', g6='CEDE', lit="'apikey'=PRESERVAR(b); 'n'=PRESERVAR(b); 'Bearer '=MASCARAR(R1 herdado+R8)",
     just='construtor aninhado como valor de par sensível (D-E3-5)', conf='E1_PREMISSA')
caso('Y22', 'G6', 'adversarial', "api_key := v_prefix || 'tailsecret9'; v_y := 'tok' || v_z;", pre='G6', esp='OMITIDO', mot='G6:mantem', g6='MANTEM',
     lit="instrução 1 cederia; 'tok' (alvo NENHUM) não", just='um segmento sem prova mantém o G6 do campo inteiro', conf='E1_PREMISSA')

# ---------------- FN: os 4 falsos negativos da E1 ----------------
for i, (k, e2, ent, lit) in enumerate([('C03#r8', 'G01', "api_key := ('abcp') || ('def123p');", "'abcp', 'def123p'=MASCARAR(R2+R8)"),
                                       ('C24#r8', 'G02', "api_key := ('abcq')::text || (('defq'))::text;", "'abcq', 'defq'=MASCARAR(R2+R8)"),
                                       ('C06#r8', 'G03', "v_auth_hint := 'abc9' || v_mid || 'def9';", "'abc9', 'def9'=MASCARAR(R2+R8)"),
                                       ('C11#r8', 'G04', "v := jsonb_build_object('apikey', v_p || 'def4');", "'apikey'=PRESERVAR(b); 'def4'=MASCARAR(R1+R8)")], 1):
    caso('FN%02d' % i, 'FN', 'positivo', ent, origem=k, e2=e2, e2c='ASSOC=EXATA', pre='SEGUIR', esp='MASCARADO', mot='R2+R8' if e2 != 'G04' else 'R1+R8',
         lit=lit, orac='compatível', just='FN da E1 (sinal no identificador ou na chave irmã): a E3 mascara pelas regras; a E1 continua sem G6', conf='E1_PREMISSA+E2_ANOT+ORACULO+R9_LOCAL_PUBLICADO')

# ---------------- K: contrato da candidata e G8 em falha fechada (requisito 5) ----------------
T = "v := jsonb_build_object('apikey', v_p || 'def4');"
K = 'C11#r8'
caso('K01', 'G8', 'adversarial', T, cand=None, origem=K, pre='SEGUIR', esp='OMITIDO', mot='G8:candidata_ausente', just='E1: G8 não avaliado (G8d); E3 falha fechada antes de qualquer regra', conf='E1_PREMISSA+CONTRATO_V5')
for n, (c, d) in enumerate([('', 'vazia'), ('   ', 'só espaços'), ('\t\n\r', 'controles de espaço'), ('​', 'U+200B'), ('﻿', 'U+FEFF'),
                            (' 　', 'NBSP + espaço ideográfico'), ('⁠‍‌', 'invisíveis 2060/200D/200C'),
                            ('\u0085     ', 'restante da lista isspace'), (None, 'TODOS')], 2):
    if c is None:
        c = ''.join(map(chr, [0x9, 0xa, 0xb, 0xc, 0xd, 0x1c, 0x1d, 0x1e, 0x1f, 0x20, 0x85, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007,
                            0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0x200b, 0x200c, 0x200d, 0x2060, 0xfeff]))
    caso('K%02d' % n, 'G8', 'adversarial', T, cand=c, origem=K, pre='SEGUIR', esp='OMITIDO', mot='G8:candidata_vazia',
         just='candidata ' + d + ' (lista de 34 caracteres do contrato C2 da v5); a E1 não acusa', conf='E1_PREMISSA+CONTRATO_V5')
caso('K11', 'G8', 'adversarial', T, cand='R9:C07#r8', origem=K, pre='SEGUIR', esp='OMITIDO', mot='G8:candidata_invalida',
     just='saída publicada de OUTRO registro: esqueleto diferente, alinhamento INDETERMINADO; a E1 não acusa', conf='E1_PREMISSA+CONTRATO_V5+CANDIDATA_DE_OUTRO')
caso('K12', 'G8', 'adversarial', T, cand="v := jsonb_build_object('apikey', [omitido] || 'def4');", origem=K, pre='G8', esp='OMITIDO', mot='G8:candidata_invalida',
     just='marcador no lugar de identificador: esqueleto diferente (a E1 também acusa vestígio, porque def4 ficou); premissa corrigida após a medição', conf='E1_PREMISSA+CONTRATO_V5')
caso('K13', 'G8', 'adversarial', "v := jsonb_build_object('apikey', v_p || '[omitido]');", cand="v := jsonb_build_object('apikey', v_p || '[omitido]');", pre='SEGUIR',
     esp='OMITIDO', mot='G8:candidata_invalida', just='o texto já contém marcador: a origem do marcador não é decidível (E2 §2.7)', conf='E1_PREMISSA+CONTRATO_V5')
caso('K14', 'G8', 'adversarial', T, cand='R9:C11#r8', modo='None', origem=K, pre='G8', esp='OMITIDO', mot='G8:modo_residual_invalido', just='já falha fechada na E1 (CM4)', conf='E1_PREMISSA+CONTRATO_V5')
caso('K15', 'G8', 'adversarial', T, cand='R9:C11#r8', modo="'xml'", origem=K, pre='G8', esp='OMITIDO', mot='G8:modo_residual_invalido', just='já falha fechada na E1 (CM3)', conf='E1_PREMISSA+CONTRATO_V5')
J = "v := 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.c2lnbmF0dXJlZmFrZTEy';"
caso('K16', 'G8', 'adversarial', J, cand=J, pre='G8', esp='OMITIDO', mot='G8:vestigio_residual', just='candidata idêntica com JWT: vestígio (E1 já acusa)', conf='E1_PREMISSA+CONTRATO_V5')
caso('K17', 'G8', 'negativo', T, cand='R9:C11#r8', origem=K, pre='SEGUIR', esp='MASCARADO', mot='R1+R8', lit="'def4'=MASCARAR(R1+R8)",
     just='candidata válida: o contrato não interfere', conf='E1_PREMISSA+CONTRATO_V5')
caso('K18', 'G8', 'negativo', '   ', cand='   ', pre='SEGUIR', esp='INALTERADO', mot='-', just='identidade: só espaços na entrada E na saída não é candidata vazia (v5)', conf='E1_PREMISSA+CONTRATO_V5')
caso('K19', 'G8', 'negativo', '', cand='', pre='SEGUIR', esp='INALTERADO', mot='-', just='entrada vazia com saída vazia é INALTERADO (v5)', conf='E1_PREMISSA+CONTRATO_V5')
caso('K20', 'G8', 'adversarial', T, cand='R9:C11#r8', inj='avaliação do detector residual devolve NULL', origem=K, pre='SEGUIR', esp='OMITIDO', mot='G8:erro_residual',
     just='erro na avaliação vira OMITIR, nunca aprovação (E1 §7 item 4)', conf='NENHUMA')
caso('K21', 'G8', 'adversarial', 'select 1', cand=None, origem='E1:G8d', pre='SEGUIR', esp='OMITIDO', mot='G8:candidata_ausente',
     just='supersede proposto do G8d da E1 ("não avaliado") para a E3 (supersede-e3-proposto.tsv); a E1 não muda', conf='E1_PREMISSA+CONTRATO_V5')
caso('K22', 'G8', 'negativo', 'select 1', cand='[omitido: x]', origem='E1:G8b', pre='SEGUIR', esp='OMITIDO', mot='candidata_omitida',
     just='omissão do campo inteiro é forma válida (fail-closed): não exige alinhamento', conf='E1_PREMISSA+CONTRATO_V5')
caso('K23', 'G8', 'adversarial', T, cand=T, origem=K, pre='G8', esp='OMITIDO', mot='G8:vestigio_residual', lit="'def4'=MASCARAR(R1+R8) na projeção",
     just='candidata idêntica à entrada é válida pelo contrato, mas o detector residual (inalterado) acha o par apikey; premissa e expectativa corrigidas após a medição', conf='E1_PREMISSA+CONTRATO_V5')
caso('K24', 'G8', 'adversarial', T, cand='R9:C11#r8', inj='montagem da E3 devolve projeção vazia', origem=K, pre='SEGUIR', esp='OMITIDO', mot='G8:projecao_vazia',
     just='o contrato vale também para a projeção da própria E3', conf='NENHUMA')
caso('K25', 'G8', 'adversarial', T, cand='R9:C11#r8', inj='montagem da E3 devolve NULL', origem=K, pre='SEGUIR', esp='OMITIDO', mot='G8:projecao_ausente',
     just='idem', conf='NENHUMA')

# ---------------- RC: achado R-C1 (concat/concat_ws/format com variável) ----------------
R = [
 ('RC01', 'adversarial', "v_h := concat_ws(' ', 'Bearer', v_tok);", 'G40', 'ASSOC=EXATA(atribuicao:v_h); NOME=NEUTRO', 'OMITIDO', 'G6c:mantem (+G9 regra U)', 'MANTEM', "'Bearer'=gatilho FORTE sem vínculo; ' '=G9", 'achado R-C1 original'),
 ('RC02', 'adversarial', "v_h := 'Bearer ' || v_tok;", '-', '-', 'OMITIDO', 'G6:mantem', 'MANTEM', "'Bearer '=PRESERVAR(f), não é prova de máscara", 'paridade com ||: a E1 já aciona o G6'),
 ('RC03', 'positivo', "h := jsonb_build_object('Authorization', concat_ws(' ', 'Bearer', v_tok));", '-', '-', 'MASCARADO', 'G6c:cede', 'CEDE', "'Authorization'=PRESERVAR(b); ' ', 'Bearer'=MASCARAR(R1+R8)", 'paridade com C17'),
 ('RC04', 'positivo', "h := jsonb_build_object('Authorization', concat('Bearer ', v_tok));", '-', '-', 'MASCARADO', 'G6c:cede', 'CEDE', "'Bearer '=MASCARAR(R1+R8)", 'concat simples'),
 ('RC05', 'positivo', "api_key := concat('abc', v_mid, 'def');", 'G41', 'ASSOC=EXATA(atribuicao:api_key); NOME=SENSIVEL', 'MASCARADO', 'R2+R8', '-', "'abc', 'def'=MASCARAR(R2+R8)", 'sem fragmento: G6c não aciona; R2 mascara'),
 ('RC06', 'positivo', "api_key := concat_ws('-', v_prefix, 'tailsecret9');", '-', '-', 'MASCARADO', 'G6c:cede', 'CEDE', "'-', 'tailsecret9'=MASCARAR(R2+R8)", 'paridade com C07'),
 ('RC07', 'adversarial', "v_x := concat_ws('-', v_prefix, 'tailsecret9');", '-', '-', 'OMITIDO', 'G6c:mantem', 'MANTEM', "'tailsecret9'=PRESERVAR(f)", 'paridade com Y06'),
 ('RC08', 'adversarial', "h := jsonb_build_object(concat_ws('_', 'api', v_kind), 'abc123secret');", '-', '-', 'OMITIDO', 'G6c:mantem (+G9 chave_dinamica)', 'MANTEM', "'abc123secret'=G9", 'nome do par montado dinamicamente: o risco que o G6 existe para cobrir'),
 ('RC09', 'adversarial', "perform set_config(concat('app.', v_k), 'segredo123', false);", '-', '-', 'OMITIDO', 'G9:chave_dinamica', '-', "'segredo123'=G9", 'sem fragmento: só a regra de chave dinâmica do R1 (D-E3-6) fecha'),
 ('RC10', 'adversarial', "v_x := concat_ws('_', 'api', 'key');", 'G42', 'SEM_SEGMENTO (dobra: api_key)', 'MASCARADO', 'regra U (gatilho sozinho, valor dobrado)', '-', "'_', 'api', 'key'=MASCARAR(U)", 'dobra conta como UM literal (D-E3-7)'),
 ('RC11', 'negativo', "v_q := concat_ws(' ', 'select', v_col, 'from t');", '-', '-', 'INALTERADO', '-', '-', "todos=PRESERVAR(f)", 'nada sensível: sem custo'),
 ('RC12', 'adversarial', "v_h := pg_catalog.concat_ws(' ', 'Bearer', v_tok);", '-', '-', 'OMITIDO', 'G6c:mantem', 'MANTEM', "'Bearer'=G9", 'qualificado com pg_catalog'),
 ('RC13', 'adversarial', "v_h := public.concat_ws(' ', 'Bearer', v_tok);", '-', '-', 'OMITIDO', 'G6c:mantem', 'MANTEM', "'Bearer'=G9", 'função de usuário com o mesmo nome: tratada igual (lado seguro)'),
 ('RC14', 'adversarial', "v := format('Bearer %s', v_tok);", '-', '-', 'OMITIDO', 'G6c:mantem', 'MANTEM', "'Bearer %s'=PRESERVAR(f)", 'format com variável'),
 ('RC15', 'adversarial', "headers := jsonb_build_object('Authorization', format('Bearer %s', v_key));", '-', '-', 'OMITIDO', 'G6c:mantem', 'MANTEM', "'Bearer %s'=MASCARAR(R1+R8), mas sem associação E2", 'a E2 não anota format como segmento: sem ASSOC EXATA não cede (custo conservador; ampliar exige revisar a E2)'),
 ('RC16', 'adversarial', "if v_hdr = concat_ws(' ', 'Bearer', v_tok) then", '-', '-', 'OMITIDO', 'G6c:mantem', 'MANTEM', "'Bearer'=G9", 'comparação com identificador NENHUM'),
 ('RC17', 'adversarial', "select concat_ws(' ', 'Bearer', v_tok) as authorization;", '-', '-', 'OMITIDO', 'G6c:mantem', 'MANTEM', "'Bearer'=G9", 'alias sensível sem regra de máscara'),
 ('RC18', 'positivo', "api_key := concat_ws(' ', 'Bearer', v_tok);", '-', '-', 'MASCARADO', 'G6c:cede', 'CEDE', "' ', 'Bearer'=MASCARAR(R2+R8)", 'alvo FORTE'),
 ('RC19', 'adversarial', "v_h := concat_ws(' ', 'Bearer', v_tok) || v_x;", '-', '-', 'OMITIDO', 'G6:mantem', 'MANTEM', "'Bearer'=G9", 'com || a E1 já vê o segmento'),
 ('RC20', 'negativo', "-- v_h := concat_ws(' ', 'Bearer', v_tok);", '-', '-', 'INALTERADO', '-', '-', 'sem literal fora do comentário', 'comentário não tem segmento'),
 ('RC21', 'adversarial', "execute 'select concat_ws('' '', ''Bearer'', v_tok)';", '-', '-', 'OMITIDO', 'G6c:sql_dinamico_opaco', 'MANTEM', 'literal OPACO com fragmento', 'SQL dinâmico dentro de literal: a E3 não analisa; com fragmento → bloqueio (D-E3-8)'),
 ('RC22', 'negativo', "execute 'select count(*) from ' || quote_ident(v_tab);", '-', '-', 'INALTERADO', '-', '-', "'select count(*) from '=PRESERVAR(f)", 'SQL dinâmico sem fragmento'),
 ('RC23', 'positivo', "api_key := concat(variadic array['abc', v_mid]);", '-', '-', 'MASCARADO', 'R2+R8', '-', "'abc'=MASCARAR(R2)", 'VARIADIC fora do contrato da E2: R2 cobre pelo operando inteiro'),
 ('RC24', 'adversarial', "v := concat_ws(' ', 'Bearer', v_tok)::text;", '-', '-', 'OMITIDO', 'G6c:mantem', 'MANTEM', "'Bearer'=G9", 'cast no caminho'),
]
for i, tipo, ent, e2, e2c, esp, mot, g6, lit, just in R:
    pre = 'G6' if i in ('RC02', 'RC19') else 'SEGUIR+SEM_SEGMENTO'
    if i in ('RC20',): pre = 'SEGUIR+SEM_SEGMENTO'
    if i in ('RC21', 'RC22'): pre = 'SEGUIR'
    conf = 'E1_PREMISSA' + ('+E2_ANOT' if e2 != '-' else '')
    caso(i, 'RC1', tipo, ent, e2=e2, e2c=e2c, pre=pre, esp=esp, mot=mot, g6=g6, lit=lit, just=just, conf=conf)

# ---------------- AN: consumo das anotações da E2 (requisitos 2 e 3) ----------------
caso('AN01', 'E2', 'adversarial', "api_key := v_prefix || 'tailsecret9';", inj="anotação [N] do alvo api_key removida", pre='G6', esp='OMITIDO', mot='E2:anotacao_ausente',
     just='cobertura: todo token que a E3 usa tem de ter anotação; ausência = falha fechada', conf='NENHUMA')
caso('AN02', 'E2', 'adversarial', "v := jsonb_build_object('apikey', v_p || 'def4');", inj='anotação [P] aponta para posição sem token', pre='SEGUIR', esp='OMITIDO',
     mot='E2:anotacao_incoerente', just='alvo inexistente na E1', conf='NENHUMA')
caso('AN03', 'E2', 'adversarial', "select 1 from t where name = 'api_key' and value = 'abc';", inj='duas anotações [P] para name (CHAVE e VALOR)', pre='SEGUIR', esp='OMITIDO',
     mot='E2:anotacao_duplicada', just='a E3 não escolhe entre anotações', conf='NENHUMA')
caso('AN04', 'E2', 'adversarial', "select 1 from t where U&\"k!0065y\" UESCAPE '!' = 'abc';", e2='P28', e2c='INDETERMINADO', pre='G5', esp='OMITIDO', mot='G5',
     just='papel INDETERMINADO e G5: a anotação nunca libera', conf='E1_PREMISSA+E2_ANOT')
caso('AN05', 'E2', 'positivo', "select 1 where api_kеy = 'x'", e2='N52', e2c='AMBIGUO', pre='SEGUIR', esp='MASCARADO', mot='R2', lit="'x'=MASCARAR(R2)",
     just='homóglifo: classe AMBIGUO (D-E2-3) e papel DESCONHECIDO; a sensibilidade prevalece', conf='E1_PREMISSA+E2_ANOT')
caso('AN06', 'E2', 'adversarial', "select 1 from t where U&\"api\\005fkey\" = 'abc';", pre='G5', esp='OMITIDO', mot='G5',
     just='a E2 decodifica api_key, mas a decodificação não libera o G5 (D-E2-9)', conf='E1_PREMISSA')
caso('AN07', 'E2', 'negativo', "select 1 from t where kind = 'api_key';", pre='SEGUIR', esp='INALTERADO', mot='-', lit="'api_key'=PRESERVAR(a)",
     just='CLASSIFICADOR exato pela anotação [P]', conf='E1_PREMISSA')
caso('AN08', 'E2', 'adversarial', "select 1 from t where kinds = 'api_key';", pre='SEGUIR', esp='MASCARADO', mot='regra U (gatilho sozinho)', lit="'api_key'=MASCARAR(U)",
     just='kinds fora da lista exata: DESCONHECIDO nunca preserva', conf='E1_PREMISSA')
caso('AN09', 'E2', 'negativo', "select 1 from t where kind = E'api\\x5fkey';", pre='SEGUIR', esp='INALTERADO', mot='-', lit="E'api\\x5fkey'=PRESERVAR(a) pelo valor decodificado",
     just='valor decodificado pela E2 usado na classificação; sem G5 (escape válido)', conf='E1_PREMISSA')
caso('AN10', 'E2', 'adversarial', "select 1 from t where note = E'api\\x5fkey';", pre='SEGUIR', esp='MASCARADO', mot='regra U (gatilho sozinho)', lit="E'api\\x5fkey'=MASCARAR(U)",
     just='valor decodificado FORTE em coluna DESCONHECIDO', conf='E1_PREMISSA')
caso('AN11', 'E2', 'negativo', "select 1 from t where kind = 'api' || '_key';", pre='SEGUIR', esp='INALTERADO', mot='-', lit="'api', '_key'=PRESERVAR(a) pela dobra",
     just='dobra de || constante classificada como um valor', conf='E1_PREMISSA')

# ---------------- AR: árvore, escopo e regras específicas da E3 ----------------
A = [
 ('AR01', 'adversarial', "h := jsonb_build_object('Authorization', 'Bearer ' || (select v from t where v = 'sk9secretval'));", 'G6', 'OMITIDO', 'G6:mantem', "'sk9secretval'=PRESERVAR(f)", 'herança para na subconsulta; literal aninhado só com (f) não deixa ceder'),
 ('AR02', 'positivo', "select 1 from t where name = 'api_key' and value = 'abc' or value = 'xyz';", 'SEGUIR', 'MASCARADO', 'R4', "'api_key'=PRESERVAR(c); 'abc'=MASCARAR(R4); 'xyz'=PRESERVAR(f)", 'escopo R4 para no OR'),
 ('AR03', 'positivo', "select 1 from t where name = 'api_key' and (value = 'abc' or value = 'xyz');", 'SEGUIR', 'MASCARADO', 'R4', "'abc', 'xyz'=MASCARAR(R4)", 'conjunto entre parênteses pertence ao grupo AND (D-E3-9)'),
 ('AR04', 'negativo', "select 1 from t where name = 'api_key' and id in (select id from u where value = 'abc');", 'SEGUIR', 'INALTERADO', '-', "'api_key'=PRESERVAR(c); 'abc'=PRESERVAR(f)", 'subconsulta fora do escopo do R4'),
 ('AR05', 'negativo', "name := 'api_key'; v := 'abc';", 'SEGUIR', 'INALTERADO', '-', "'api_key'=PRESERVAR(c); 'abc'=PRESERVAR(f)", 'fronteira de instrução'),
 ('AR06', 'adversarial', "h := jsonb_build_object(v_k, 'abc123');", 'SEGUIR', 'OMITIDO', 'G9:chave_dinamica', "'abc123'=G9", 'R1 com chave não resolúvel e valor literal (D-E3-6)'),
 ('AR07', 'adversarial', "perform set_config(v_name, 'x9value', false);", 'SEGUIR', 'OMITIDO', 'G9:chave_dinamica', "'x9value'=G9", 'set_config com nome variável (D-E3-6)'),
 ('AR08', 'negativo', "perform set_config('app.tenant', 'x9value', false);", 'SEGUIR', 'INALTERADO', '-', "'app.tenant'=PRESERVAR(b); 'x9value'=PRESERVAR(b)", 'nome literal NENHUM'),
 ('AR09', 'positivo', "h := jsonb_build_object('apikey', jsonb_build_object('n', 'abc' || v));", 'SEGUIR', 'MASCARADO', 'R1 herdado+R8', "'apikey', 'n'=PRESERVAR(b); 'abc'=MASCARAR", 'construtor aninhado (D-E3-5), igual ao G34 da E2'),
 ('AR10', 'positivo', "select 1 from t where 'abc' = value and 'api_key' = name;", 'SEGUIR', 'MASCARADO', 'R4', "'abc'=MASCARAR(R4); 'api_key'=PRESERVAR(c)", 'ordem textual invertida'),
 ('AR11', 'positivo', "select 1 from t where ((name = 'api_key')) and ((value = 'abc'));", 'SEGUIR', 'MASCARADO', 'R4', "'abc'=MASCARAR(R4)", 'parênteses de agrupamento'),
 ('AR12', 'negativo', "h := jsonb_build_object(v_k, v_v);", 'SEGUIR', 'INALTERADO', '-', 'sem literal', 'chave dinâmica sem literal: nada a omitir'),
]
for i, tipo, ent, pre, esp, mot, lit, just in A:
    caso(i, 'ARV', tipo, ent, pre=pre, esp=esp, mot=mot, lit=lit, just=just, conf='E1_PREMISSA')

H = ['id', 'componente', 'tipo', 'entrada', 'candidata', 'modo_residual', 'injecao', 'origem', 'e2_ref', 'e2_contem', 'premissa_e1', 'esperado_campo',
     'motivo', 'g6', 'literais', 'oraculo', 'justificativa', 'conferencia']
out = sys.stdout
out.write('\t'.join(H) + '\n')
for r in C:
    for x in r: assert '\t' not in x and '\n' not in x, (r[0], x)
    out.write('\t'.join(r) + '\n')

#!/usr/bin/env bash
# Reprodução completa da E1 (modo sombra). Só leitura nos bancos locais (default_transaction_read_only=on).
# Uso: PSQL="runuser -u postgres -- psql" bash verifica-reproducao-e1.sh <pasta auditoria/ do commit 2e59ed3>
# Requer: Postgres 16 local com os bancos t3 (stubs, casos) e tpol (objetos reais reproduzidos na R9A, blocos);
#         esta pasta num checkout git da branch h3b-r10-e1-lexer-shadow (para comparar saídas com git diff).
set -u
AUD="$1"; cd "$(dirname "$0")"; ok=0; tot=0
chk() { tot=$((tot+1)); if eval "$2" >/dev/null 2>&1; then ok=$((ok+1)); echo "OK    $1"; else echo "FALHA $1"; fi; }
mesmo() { git diff --quiet -- "$@"; }
BASE=c3eb67e7b91725b32ff3b97b7664c97e09f62311

# 1. Entradas congeladas (R9, R9A, R10 v1–v4) conferidas por SHA-256; motor r9 = ba9ee85
chk "commit da pasta de auditoria = 2e59ed3" "[ \"\$(git -C \"$AUD\" rev-parse HEAD)\" = 2e59ed365ae8903511dedf1c12f0c7e789bd721d ]"
chk "entradas congeladas (23 arquivos) por SHA-256" "(cd \"$AUD\" && sha256sum -c --quiet \"$PWD/entradas-congeladas.sha256\")"
# 2. Escopo: a branch só toca esta pasta; main e artefatos anteriores intactos
chk "diff base..HEAD só em auditoria/h3b-r10-e1/" "[ -z \"\$(git diff --name-only $BASE HEAD | grep -v '^auditoria/h3b-r10-e1/')\" ]"
chk "casos congelados no commit c6f1512 (antes do código) iguais aos atuais" "git diff --quiet c6f1512 HEAD -- casos-e1.jsonl gen_casos_e1.py"
# 3. Regeneração byte a byte
python3 gen_casos_e1.py > casos-e1.jsonl
chk "casos-e1.jsonl regenerado idêntico" "mesmo casos-e1.jsonl"
python3 gen_casos_e1_compl.py > casos-e1-compl.jsonl
chk "casos-e1-compl.jsonl regenerado idêntico" "mesmo casos-e1-compl.jsonl"
chk "casos de auditoria 1 congelados em d34ed61 (antes da correção) iguais aos atuais" "git diff --quiet d34ed61 HEAD -- casos-e1-aud1.jsonl gen_casos_e1_aud1.py linha-de-base-aud1-4deb317.csv"
python3 gen_casos_e1_aud1.py > casos-e1-aud1.jsonl
chk "casos-e1-aud1.jsonl regenerado idêntico" "mesmo casos-e1-aud1.jsonl"
python3 gera-sombra-e1.py "$AUD"
chk "sombra-e1.sql regenerado idêntico (inclui leitura estática de barras invertidas)" "mesmo sombra-e1.sql"
# 4. Testes 1–9
python3 testa-casos-e1.py | tee /tmp/e1-casos.out
chk "83/83 casos congelados conferem" "grep -q 'casos 83 conferem 83 falhas 0' /tmp/e1-casos.out"
chk "5/5 casos complementares (pós-mutantes) conferem" "grep -q 'complementares 5 conferem 5 falhas 0' /tmp/e1-casos.out"
chk "18/18 casos de auditoria 1 (G7) conferem" "grep -q 'auditoria1 18 conferem 18 falhas 0' /tmp/e1-casos.out"
chk "casos: sessão on = off" "grep -q 'on = off (byte a byte): True' /tmp/e1-casos.out"
chk "casos: saídas idênticas às publicadas" "mesmo testa-casos-e1.sql resultado-casos-e1-on.csv resultado-casos-e1-off.csv"
python3 testa-regressao-e1.py "$AUD" > /dev/null
chk "regressão 1.949: saídas idênticas às publicadas" "mesmo testa-regressao-e1.sql regressao-e1-on.csv regressao-e1-off.csv"
chk "regressão: resumo idêntico (fora tempo_s), 0 perda, on = off" "python3 -c \"import json,subprocess as s;a=json.load(open('resumo-regressao-e1.json'));b=json.loads(s.check_output(['git','show','HEAD:./resumo-regressao-e1.json']));[x.pop('tempo_s') for x in (a,b)];assert a==b and a['integridade_lexica_false']==[] and a['sessao_on_igual_off']\""
python3 testa-fuzz-e1.py > /dev/null
chk "fuzz 4.000: resumo idêntico, reconstrução 4.000/4.000, G1 coerente, on = off" "mesmo resumo-fuzz-e1.json && python3 -c \"import json;r=json.load(open('resumo-fuzz-e1.json'));assert r['reconstrucao_exata']==4000 and r['g1_coerente_com_tokens']==4000 and r['sessao_on_igual_off']\""
python3 testa-g5-pg-e1.py > /dev/null
chk "G5 × PostgreSQL: 0 literal rejeitado sem G5/G2, saídas idênticas" "mesmo g5-pg-e1.tsv resumo-g5-pg-e1.json && python3 -c \"import json;assert json.load(open('resumo-g5-pg-e1.json'))['rejeitados_sem_G5_ou_G2']==[]\""
python3 testa-delim-e1.py > /dev/null
chk "G7 exaustivo: 21.844 sequências de delimitadores iguais à pilha de referência" "mesmo resumo-delim-e1.json && python3 -c \"import json;r=json.load(open('resumo-delim-e1.json'));assert r['g7_diverge_da_referencia']==[] and r['motivo_cruzado_diverge']==[] and r['sessao_on_igual_off']\""
python3 analisa-g5-fp-e1.py > /dev/null
chk "análise dos 12 falsos positivos do G5 idêntica" "mesmo analise-g5-fp-e1.json"
python3 analisa-g6-e1.py "$AUD" > /dev/null
chk "análise do G6/sb_frag idêntica" "mesmo analise-g6-e1.json"
python3 mede-blocos-e1.py "$AUD"
chk "C13 (≤2× e <30 s) e saída r9 = publicada R9A nos 4 blocos × on/off" "python3 -c \"import json;r=json.load(open('resumo-blocos-e1.json'));assert len(r)==8 and all(v['razao']<=2 and v['total_s']<30 and v['saida_r9_igual_publicada_r9a'] and v['saida_r9_na_mesma_transacao_igual'] for v in r.values())\""
chk "blocos: SQL da sombra e diagnósticos idênticos aos publicados" "mesmo sombra-bloco1.sql sombra-bloco2.sql sombra-bloco3.sql sombra-bloco4.sql sombra-bloco*-tpol-*.csv"
# 5. Teste 10: mutantes por portão
python3 mutantes-e1.py
chk "mutantes: resultado idêntico ao publicado" "mesmo resultado-mutantes-e1.json"
chk "mutantes: só M05 (equivalente) sobrevive" "python3 -c \"import json;r=json.load(open('resultado-mutantes-e1.json'));assert [m['mutante'][:3] for m in r if not m.get('morto')]==['M05']\""
echo "verificações: $ok/$tot"; [ "$ok" = "$tot" ]

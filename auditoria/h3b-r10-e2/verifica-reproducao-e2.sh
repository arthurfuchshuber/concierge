#!/usr/bin/env bash
# Reprodução da implementação da E2 (modo sombra; só leitura nos bancos locais, default_transaction_read_only=on).
# Uso: PSQL="runuser -u postgres -- psql" bash verifica-reproducao-e2.sh <pasta auditoria/ do commit 2e59ed3>
#   Requer Postgres local com os bancos t3 (UTF8, casos), tl1 (LATIN1), tpol (SQL_ASCII, objetos reais da R9A) e esta
#   pasta num checkout git da branch h3b-r10-e2-implementacao (saídas comparadas com git diff).
#   MODO=gerar só na execução que produz o log de um commit de conteúdo novo (fase 1): imprime o cabeçalho de
#   rastreabilidade (commit + SHA-256) e não aplica as duas verificações de rastreabilidade. Modo padrão = estrito
#   (fase 2): o diff entre o commit de conteúdo registrado no log e o HEAD só pode tocar o log e o SHA256SUMS.
set -u
AUD="$1"; cd "$(dirname "$0")"; ok=0; tot=0
chk() { tot=$((tot+1)); if eval "$2" >/dev/null 2>&1; then ok=$((ok+1)); echo "OK    $1"; else echo "FALHA $1"; fi; }
mesmo() { git diff --quiet -- "$@"; }
BASE=00b0d1b  # head do desenho da E2 aprovado
LOG=reproducao-e2.log
SAI=$(mktemp -d)  # saídas com tempo medido (variam entre execuções): comparadas com as publicadas, sem sobrescrevê-las
if [ "${MODO:-}" = gerar ]; then
  echo "# commit de conteúdo verificado: $(git rev-parse HEAD)"
  for f in $(git ls-files . | grep -v -e "^$LOG\$" -e '^SHA256SUMS$' | sort); do echo "# sha256 $(sha256sum "$f")"; done
fi
# 1. Escopo e entradas
chk "commit da pasta de auditoria = 2e59ed3" "[ \"\$(git -C \"$AUD\" rev-parse HEAD)\" = 2e59ed365ae8903511dedf1c12f0c7e789bd721d ]"
chk "diff desde o desenho aprovado (00b0d1b) só em auditoria/h3b-r10-e2/" "[ -z \"\$(git diff --name-only $BASE HEAD | grep -v '^auditoria/h3b-r10-e2/')\" ]"
chk "E1 aprovada intacta (SHA256SUMS da E1)" "(cd ../h3b-r10-e1 && sha256sum -c --quiet SHA256SUMS)"
chk "desenho da E2 intacto (SHA256SUMS do desenho)" "(cd ../h3b-r10-e2-desenho && sha256sum -c --quiet SHA256SUMS)"
chk "congelamento (145e5a2): artefatos congelados iguais aos atuais" "git diff --quiet 145e5a2 HEAD -- matriz-e2.tsv inventario-e2.tsv lexico-e2.tsv referencias-e2.sha256 textos-e2.tsv linha-de-base-e1-e2-on.csv linha-de-base-e1-e2-off.csv CONGELAMENTO-E2.md verifica-congelamento-e2.py gera-textos-e2.py linha-de-base-e1-e2.py"
chk "congelamento conferido (verifica-congelamento-e2.py)" "python3 verifica-congelamento-e2.py \"$AUD\""
chk "1ª execução dos casos (antes da correção do P28) preservada: 2 falhas, só P28" "[ \"\$(grep -c FALHA resultado-casos-e2-1a-execucao.tsv)\" = 2 ] && [ -z \"\$(grep FALHA resultado-casos-e2-1a-execucao.tsv | grep -v '^P28')\" ]"
# 2. Regeneração (inclui a leitura estática do CE14)
python3 gera-sombra-e2.py sombra-e2.base.sql sombra-e2.sql > /dev/null
chk "sombra-e2.sql regenerada idêntica (leitura estática CE14 aprovada)" "mesmo sombra-e2.sql"
# 3. Testes de comportamento da E2
python3 testa-casos-e2.py resultado-casos-e2.tsv > /dev/null
chk "298 casos congelados × sessões: resultado idêntico ao publicado e 0 falha" "mesmo resultado-casos-e2.tsv && ! grep -q FALHA resultado-casos-e2.tsv"
python3 testa-complementares-e2.py resultado-complementares-e2.tsv > /dev/null
chk "7 complementares (pós-mutantes, não cegos) × sessões: resultado idêntico e 0 falha" "mesmo casos-complementares-e2.tsv resultado-complementares-e2.tsv && ! grep -q FALHA resultado-complementares-e2.tsv && [ \"\$(tail -n +2 resultado-complementares-e2.tsv | wc -l)\" = 14 ]"
AUD="$AUD" python3 testa-nomes-e2.py resultado-nomes-e2.tsv > /dev/null
chk "nomes: 111 do v3 + 1.276 do inventário, resultado idêntico e 0 falha" "mesmo resultado-nomes-e2.tsv && ! grep -q FALHA resultado-nomes-e2.tsv && [ \"\$(tail -n +2 resultado-nomes-e2.tsv | wc -l)\" = 1387 ]"
python3 testa-codificacao-e2.py > resultado-codificacao-e2.txt
chk "codificação X01–X10 × t3/tl1/tpol: resultado idêntico e 0 falha" "mesmo resultado-codificacao-e2.txt && ! grep -q FALHA resultado-codificacao-e2.txt"
python3 testa-fuzz-e2.py resumo-fuzz-e2.json > /dev/null
chk "CE1/CE11 fuzz 10.000 × 3 bancos × 2 sessões: resumo idêntico, 0 erro, 0 divergência" "mesmo resumo-fuzz-e2.json && python3 -c \"import json;assert json.load(open('resumo-fuzz-e2.json'))['ok']\""
# 4. E1 inalterada (CE8/CE10) e blocos reais (CE8/CE13)
python3 testa-e1-inalterada-e2.py "$SAI/resumo-e1-inalterada-e2.json" > /dev/null
chk "CE8/CE10: E1 byte a byte (298 + 106 da E1 + 1.949 + fuzz 3 bancos, on/off); anotações on = off; resumo idêntico (fora tempo_s)" "python3 -c \"import json,subprocess as s;a=json.load(open('$SAI/resumo-e1-inalterada-e2.json'));b=json.loads(s.check_output(['git','show','HEAD:./resumo-e1-inalterada-e2.json']));[[v.pop('tempo_s',None) for v in x.values() if isinstance(v,dict)] for x in (a,b)];assert a==b and all(a['CE10_anotacoes_on_igual_off'].values()) and all(v['igual_e1_aprovada'] for k,v in a.items() if '/' in k)\""
python3 mede-blocos-e2.py "$AUD" "$SAI/resumo-blocos-e2.json" > /dev/null
chk "CE8 blocos: E1 byte a byte nos 4 blocos × on/off (jit off e padrão), R9 inalterada na mesma transação" "python3 -c \"import json;r=json.load(open('$SAI/resumo-blocos-e2.json'));assert len(r)==8 and all(v['igual_sombra_e1_aprovada'] and v['igual_com_jit_padrao'] and v['saida_r9_na_mesma_transacao_igual'] for v in r.values())\""
chk "CE13: razão ≤ 2 e total < 30 s nos 4 blocos × on/off (jit off e padrão)" "python3 -c \"import json;r=json.load(open('$SAI/resumo-blocos-e2.json'));assert all(v['razao_jit_off']<=2 and v['total_jit_off_s']<30 and v['razao_jit_padrao']<=2 and v['total_jit_padrao_s']<30 for v in r.values())\""
chk "blocos: contagem de anotações idêntica à publicada" "python3 -c \"import json,subprocess as s;a=json.load(open('$SAI/resumo-blocos-e2.json'));b=json.loads(s.check_output(['git','show','HEAD:./resumo-blocos-e2.json']));assert {k:v['anotacoes'] for k,v in a.items()}=={k:v['anotacoes'] for k,v in b.items()}\""
# 5. Mutantes (CE12)
chk "1ª rodada de mutantes (antes dos complementares) preservada: 7 vivos" "[ \"\$(awk -F'\\t' '\$4==\"VIVO\"' resultado-mutantes-e2-1a-rodada.tsv | wc -l)\" = 7 ]"
python3 mutantes-e2.py resultado-mutantes-e2.tsv -j 3 > /dev/null
chk "CE12 mutantes: resultado idêntico ao publicado; só MA06 (equivalente, ver relatório) sobrevive" "mesmo resultado-mutantes-e2.tsv && [ \"\$(awk -F'\\t' '\$4==\"VIVO\"{print \$1}' resultado-mutantes-e2.tsv)\" = MA06 ]"
# 6. Tabela de resultados (gerada dos arquivos de resultado; a cópia no relatório tem de ser idêntica)
python3 gera-tabela-e2.py > tabela-resultados-e2.md
chk "tabela-resultados-e2.md regenerada idêntica e embutida sem alteração no RELATORIO-E2.md" "mesmo tabela-resultados-e2.md && python3 -c \"import re;r=open('RELATORIO-E2.md').read();m=re.search(r'<!-- inicio: tabela-resultados-e2.md -->\\n(.*?)<!-- fim: tabela-resultados-e2.md -->',r,re.S);assert m and m.group(1)==open('tabela-resultados-e2.md').read()\""
rm -rf __pycache__ ../h3b-r10-e1/__pycache__
echo "      tempos desta execução: $(python3 -c "import json;r=json.load(open('$SAI/resumo-blocos-e2.json'));print('; '.join('%s r9=%.2fs e1+e2=%.2fs razão=%.2f (jit padrão %.2f)'%(k,v['t_r9_s'],v['t_sombra_e2_jit_off_s'],v['razao_jit_off'],v['razao_jit_padrao']) for k,v in sorted(r.items())))" 2>/dev/null)"
# 7. Rastreabilidade
CONT=$(sed -n 's/^# commit de conteúdo verificado: \([0-9a-f]\{40\}\).*/\1/p' "$LOG" 2>/dev/null | head -1)
if [ "${MODO:-}" = gerar ]; then
  echo "N/A   rastreabilidade: MODO=gerar (esta execução produz o log do commit de conteúdo $(git rev-parse HEAD)); não conta no total"
else
  chk "diff entre o commit de conteúdo do log (${CONT:-ausente}) e o HEAD só em $LOG e SHA256SUMS" "[ -n \"$CONT\" ] && [ -z \"\$(git diff --name-only $CONT HEAD | grep -v -e '^auditoria/h3b-r10-e2/$LOG\$' -e '^auditoria/h3b-r10-e2/SHA256SUMS\$')\" ]"
  chk "SHA-256 registrados no log = arquivos atuais" "[ -n \"$CONT\" ] && grep '^# sha256 ' \"$LOG\" | sed 's/^# sha256 //' | sha256sum -c --quiet"
fi
echo "verificações: $ok/$tot"; [ "$ok" = "$tot" ]

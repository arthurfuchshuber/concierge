#!/usr/bin/env bash
# Reprodução do pacote de desenho da E2 (só leitura). Uso:
#   PSQL="runuser -u postgres -- psql" bash verifica-desenho-e2.sh <pasta auditoria/ do commit 2e59ed3>
#   (MODO=gerar só para a execução que produz o log de um commit de conteúdo novo; ver Anexo do DESENHO-E2.md)
set -u
AUD="$1"; cd "$(dirname "$0")"; ok=0; tot=0
chk() { tot=$((tot+1)); if eval "$2" >/dev/null 2>&1; then ok=$((ok+1)); echo "OK    $1"; else echo "FALHA $1"; fi; }
mesmo() { git diff --quiet -- "$@"; }
BASE=65cc4213e1356d31a08df774aacfbc9dd84c2635
chk "commit da pasta de auditoria = 2e59ed3" "[ \"\$(git -C \"$AUD\" rev-parse HEAD)\" = 2e59ed365ae8903511dedf1c12f0c7e789bd721d ]"
chk "diff desde o head aprovado da E1 só em auditoria/h3b-r10-e2-desenho/" "[ -z \"\$(git diff --name-only $BASE HEAD | grep -v '^auditoria/h3b-r10-e2-desenho/')\" ]"
chk "artefatos da E1 intactos (SHA256SUMS da E1)" "(cd ../h3b-r10-e1 && sha256sum -c --quiet SHA256SUMS)"
python3 gen_matriz_e2.py > matriz-e2-proposta.tsv
chk "matriz regenerada idêntica" "mesmo matriz-e2-proposta.tsv"
chk "matriz conferida no PostgreSQL e no material publicado (conferências de consistência, não testes da E2)" "python3 verifica-matriz-e2.py \"$AUD\""
chk "resultado da verificação idêntico (resultado-verificacao-e2.tsv)" "mesmo resultado-verificacao-e2.tsv"
chk "tabela de totais idêntica (tabela-conferencias-e2.md)" "mesmo tabela-conferencias-e2.md"
chk "tabela embutida no DESENHO-E2.md = tabela-conferencias-e2.md (byte a byte)" "diff <(sed -n '/^<!-- inicio: tabela-conferencias-e2.md/,/^<!-- fim: tabela-conferencias-e2.md/p' DESENHO-E2.md | sed '1d;\$d') tabela-conferencias-e2.md"
python3 extrai-identificadores-e2.py > /dev/null
chk "inventário de identificadores reais idêntico" "mesmo inventario-identificadores-reais.tsv"
python3 projeta-exposicao-e2.py > /dev/null
chk "projeção de exposição idêntica (902 pares em 4 formas adjacentes, todos NENHUM)" "mesmo projecao-exposicao-e2.tsv && [ \"\$(awk -F'\t' 'NR>1' projecao-exposicao-e2.tsv | wc -l)\" = 902 ] && [ \"\$(awk -F'\t' 'NR>1 && \$5!=\"NENHUM\"' projecao-exposicao-e2.tsv | wc -l)\" = 0 ]"
rm -rf __pycache__ ../h3b-r10-e1/__pycache__
# rastreabilidade (revisão corretiva 3). Modo padrão (estrito): o log TEM de registrar um commit de conteúdo, o diff
# entre ele e o HEAD só pode tocar o log e o SHA256SUMS, e os SHA-256 do log têm de bater com os arquivos atuais.
# MODO=gerar só na execução que produz o log de um commit de conteúdo novo: as duas verificações não se aplicam e
# não contam no total (a saída diz isso).
CONT=$(sed -n 's/^# commit de conteúdo verificado: \([0-9a-f]\{40\}\).*/\1/p' reproducao-desenho-e2.log 2>/dev/null | head -1)
if [ "${MODO:-}" = gerar ]; then
  echo "N/A   rastreabilidade: MODO=gerar (esta execução produz o log do commit de conteúdo $(git rev-parse HEAD)); não conta no total"
else
  chk "diff entre o commit de conteúdo do log (${CONT:-ausente}) e o HEAD só em reproducao-desenho-e2.log e SHA256SUMS" "[ -n \"$CONT\" ] && [ -z \"\$(git diff --name-only $CONT HEAD | grep -v -e '^auditoria/h3b-r10-e2-desenho/reproducao-desenho-e2.log$' -e '^auditoria/h3b-r10-e2-desenho/SHA256SUMS$')\" ]"
  chk "SHA-256 registrados no log = arquivos atuais" "[ -n \"$CONT\" ] && grep '^# sha256 ' reproducao-desenho-e2.log | sed 's/^# sha256 //' | sha256sum -c --quiet"
fi
echo "verificações: $ok/$tot"; [ "$ok" = "$tot" ]

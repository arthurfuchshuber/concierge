#!/bin/bash
# Reprodução da CORREÇÃO COMPLEMENTAR P6 (após a avaliação independente da revisão 3). Só leitura em t3/t9; recria o
# banco local descartável tr. Nada em produção; R9, R9A, E1, E2, oráculo e a pasta da revisão 3 intactos.
# MODO=gerar regrava os resultados; MODO=estrito (padrão) exige resultados regenerados idênticos aos commitados.
# Uso: AUD=<auditoria/ de 2e59ed3> REPO=<clone com ba9ee85> [MODO=gerar] bash verifica-p6.sh
set -u; D=$(cd "$(dirname "$0")" && pwd); cd "$D"; MODO=${MODO:-estrito}; F=0
ok(){ if [ "$1" = 0 ]; then echo "OK   $2"; else echo "FALHA $2"; F=$((F+1)); fi; }
echo "== correção P6 · $(git rev-parse HEAD) · modo $MODO · $(date -u +%FT%TZ)"
runuser -u postgres -- psql -X -Atc "select version()"
( cd ../h3b-r10-e2-revisao3 && sha256sum -c SHA256SUMS --quiet >/dev/null 2>&1 ); ok $? "pasta da revisão 3 intacta (SHA256SUMS dela)"
git diff --quiet 20d4e7b -- ../h3b-r10-e2-revisao3 ../h3b-r10-e2-adendo ../h3b-coleta ../h3b-coleta-r9a 2>/dev/null; ok $? "revisão 3, adendo, R9 e R9A sem mudança desde 20d4e7b"
git diff --quiet 466f83f -- catalogo-relogio-p6.tsv testes-negativos-p6.tsv CONGELAMENTO-P6.md; ok $? "catálogo e testes iguais ao congelamento 466f83f"
O=$(mktemp -d); bash linha-de-base-r9-p6.sh "$O" > /tmp/p6-lb.log 2>&1
echo "-- evidência desta execução (depende do dia, não entra na comparação estrita):"
for x in fixture-tr.json relogio-t9-antes.json relogio-t9-depois.json relogio-tr-antes.json relogio-tr-depois.json; do echo "$x: $(tr -d '\n ' < "$O/$x" | head -c 1500)"; done
cp "$O/linha-de-base-r9-p6.tsv" resultado-linha-de-base-r9-p6.tsv; cp "$O/testes-negativos-p6.tsv" resultado-testes-negativos-p6.tsv
grep -q "^LINHA_DE_BASE	-	OK" resultado-linha-de-base-r9-p6.tsv; ok $? "linha de base com o comparador P6 (PG local)"
grep -q "^TESTES_NEGATIVOS_P6.*OK" resultado-testes-negativos-p6.tsv; ok $? "40 variantes dos 29 testes congelados (resultado e motivo)"
R="resultado-linha-de-base-r9-p6.tsv resultado-testes-negativos-p6.tsv"
if [ "$MODO" = estrito ]; then git diff --exit-code --stat -- $R; ok $? "resultados regenerados idênticos aos commitados"
  sha256sum -c SHA256SUMS --quiet; ok $? "SHA256SUMS da pasta"
else sha256sum $(git ls-files . | grep -v -e SHA256SUMS -e '\.log$') $R | sort -k2 -u > SHA256SUMS; echo "SHA256SUMS regravado"; fi
echo "== falhas: $F"; exit $F

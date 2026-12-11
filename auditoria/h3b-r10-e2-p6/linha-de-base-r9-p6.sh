#!/bin/bash
# P6 corrigido: LINHA DE BASE da R9 ATUAL (motor 43502ea5, inalterado). Só leitura em t3/t9; recria o banco local
# descartável tr (fixture-temporal-p6.sh). Roda o oráculo de relógio (oraculo-relogio-p6.sql) ANTES e DEPOIS das
# execuções de cada banco (V2), compara com compara-linha-de-base-p6.py e roda os testes negativos.
# Os scripts da revisão 3 (linha-de-base-r9-v2.sh etc.) ficam intactos.
# Uso: AUD=<auditoria/ de 2e59ed3> REPO=<clone com ba9ee85> bash linha-de-base-r9-p6.sh <OUT>
set -u; OUT=$1; mkdir -p "$OUT"; chmod a+rwx "$OUT"; C="$AUD/h3b-coleta"; R="$AUD/h3b-coleta-r9a"; D=$(cd "$(dirname "$0")" && pwd)
run(){ for m in on off; do runuser -u postgres -- env PGOPTIONS="-c default_transaction_read_only=on -c standard_conforming_strings=$m" \
  psql -X -q --csv -v ON_ERROR_STOP=1 -d "$1" -f "$2" > "$3-$m.csv" 2> "$3-$m.err"; echo "$(basename "$3") $m rc=$? err=$(wc -c < "$3-$m.err")"; done; }
rel(){ runuser -u postgres -- env PGOPTIONS="-c default_transaction_read_only=on" psql -X -At -v ON_ERROR_STOP=1 -d "$1" -f "$D/oraculo-relogio-p6.sql" > "$OUT/relogio-$1-$2.json"; echo "oráculo $1 $2 rc=$?"; }
runuser -u postgres -- psql -X -Atc "select 'servidor ' || version()"
run t3 "$C/teste-mascara.sql" "$OUT/suite-r9"
run t3 "$C/inspecao-repositorio.sql" "$OUT/corpus-r9"
rel t9 antes; for n in 1 2 3 4; do run t9 "$C/bloco$n.sql" "$OUT/bloco$n-t9"; done; rel t9 depois
AUD="$AUD" bash "$D/fixture-temporal-p6.sh" "$OUT/fixture-tr.json"
rel tr antes; for n in 3 4; do run tr "$C/bloco$n.sql" "$OUT/bloco$n-tr"; done; rel tr depois
rm -rf "$OUT/r9a"; cp -a "$R" "$OUT/r9a"; mkdir -p "$OUT/r9a/motores"
git -C "$REPO" show ba9ee85:auditoria/h3b-coleta/bloco4.sql > "$OUT/r9a/motores/bloco4-r9.sql"
( cd "$OUT/r9a" && python3 mkarmazenadas.py r9 >/dev/null && python3 mkfuncoes.py r9 >/dev/null )
chmod -R a+rX "$OUT"
run t3 "$OUT/r9a/armazenadas-r9.sql" "$OUT/armazenadas-r9"
run t3 "$OUT/r9a/funcoes-r9.sql" "$OUT/funcoes-r9"
python3 -I -B "$D/compara-linha-de-base-p6.py" "$OUT" "$AUD" | tee "$OUT/linha-de-base-r9-p6.tsv"
python3 -I -B "$D/testes-negativos-p6.py" "$OUT" "$AUD" | tee "$OUT/testes-negativos-p6.tsv"

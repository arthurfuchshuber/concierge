#!/bin/bash
# Roda os 4 blocos no banco local t7 (fixtures r6 + r7 + r8), em ON e OFF, somente leitura.
cd "$(dirname "$0")"
for n in 1 2 3 4; do for m in on off; do
  s=$(date +%s.%N)
  runuser -u postgres -- env PGOPTIONS="-c default_transaction_read_only=on -c standard_conforming_strings=$m" \
    psql -X -q --csv -v ON_ERROR_STOP=1 -d t8 -f bloco$n.sql > saida-bloco$n-$m.csv 2> saida-bloco$n-$m.err
  rc=$?; e=$(date +%s.%N)
  echo "bloco$n $m rc=$rc tempo=$(python3 -c "print(round($e-$s,2))")s linhas=$(python3 -c "import csv;csv.field_size_limit(10**9);print(len(list(csv.DictReader(open('saida-bloco$n-$m.csv')))))") stderr_bytes=$(wc -c < saida-bloco$n-$m.err)"
done; done

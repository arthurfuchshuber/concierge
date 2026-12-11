#!/bin/bash
# Roda os casos e a inspeção do repositório em ON e OFF (banco local t3, somente leitura).
cd "$(dirname "$0")"
for m in on off; do
  for f in teste-mascara:resultado-execucao inspecao-repositorio:inspecao-repositorio-saida; do
    i=${f%%:*}; o=${f##*:}
    runuser -u postgres -- env PGOPTIONS="-c default_transaction_read_only=on -c standard_conforming_strings=$m" \
      psql -X -q --csv -v ON_ERROR_STOP=1 -d t3 -f $i.sql > $o-$m.csv 2> $o-$m.err
    echo "$i $m rc=$? stderr_bytes=$(wc -c < $o-$m.err)"
  done
done

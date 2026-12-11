#!/bin/bash
# P6: LINHA DE BASE da R9 ATUAL (motor 43502ea5, inalterado), revisão 3. Só leitura nos bancos t3/t9; cria o banco
# local descartável tr (fixture temporal relativo, fixture-temporal.sh). Comparação em compara-linha-de-base.py e
# testes negativos em testes-negativos-linha-de-base.py. linha-de-base-r9.sh da revisão 2 fica intacto (histórico).
# Uso: AUD=<auditoria/ de 2e59ed3> REPO=<clone com ba9ee85> bash linha-de-base-r9-v2.sh <OUT>
set -u; OUT=$1; mkdir -p "$OUT"; chmod a+rwx "$OUT"; C="$AUD/h3b-coleta"; R="$AUD/h3b-coleta-r9a"; D=$(cd "$(dirname "$0")" && pwd)
run(){ for m in on off; do runuser -u postgres -- env PGOPTIONS="-c default_transaction_read_only=on -c standard_conforming_strings=$m" \
  psql -X -q --csv -v ON_ERROR_STOP=1 -d "$1" -f "$2" > "$3-$m.csv" 2> "$3-$m.err"; echo "$(basename "$3") $m rc=$? err=$(wc -c < "$3-$m.err")"; done; }
runuser -u postgres -- psql -X -Atc "select 'servidor ' || version()"
run t3 "$C/teste-mascara.sql" "$OUT/suite-r9"
run t3 "$C/inspecao-repositorio.sql" "$OUT/corpus-r9"
for n in 1 2 3 4; do run t9 "$C/bloco$n.sql" "$OUT/bloco$n-t9"; done
AUD="$AUD" bash "$D/fixture-temporal.sh"
for n in 3 4; do run tr "$C/bloco$n.sql" "$OUT/bloco$n-tr"; done
rm -rf "$OUT/r9a"; cp -a "$R" "$OUT/r9a"; mkdir -p "$OUT/r9a/motores"
git -C "$REPO" show ba9ee85:auditoria/h3b-coleta/bloco4.sql > "$OUT/r9a/motores/bloco4-r9.sql"
( cd "$OUT/r9a" && python3 mkarmazenadas.py r9 >/dev/null && python3 mkfuncoes.py r9 >/dev/null )
chmod -R a+rX "$OUT"
run t3 "$OUT/r9a/armazenadas-r9.sql" "$OUT/armazenadas-r9"
run t3 "$OUT/r9a/funcoes-r9.sql" "$OUT/funcoes-r9"
python3 -I -B "$D/compara-linha-de-base.py" "$OUT" "$AUD" | tee "$OUT/linha-de-base-r9-v2.tsv"
python3 -I -B "$D/testes-negativos-linha-de-base.py" "$OUT" "$AUD" | tee "$OUT/testes-negativos-linha-de-base.tsv"

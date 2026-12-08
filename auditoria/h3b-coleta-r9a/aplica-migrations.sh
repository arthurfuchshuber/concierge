#!/bin/bash
# Aplica as migrations do repositório (commit 4e55162) em banco local descartável, em ordem, e tira um retrato de
# pg_policies depois de cada uma. Inclui drizzle/migrations (diário do Lovable), intercaladas pelo horário do _journal.json. Sem dados reais: o banco começa vazio (só o stub do Supabase).
cd "$(dirname "$0")"
DB=${DB:-tpol}; M=../src/supabase/migrations
runuser -u postgres -- psql -X -q -d postgres -c "drop database if exists $DB" -c "create database $DB" >/dev/null
runuser -u postgres -- psql -X -q -v ON_ERROR_STOP=1 -d $DB -f stub-supabase.sql > stub.log 2>&1 || { echo stub falhou; cat stub.log; exit 1; }
mkdir -p snap log pre; rm -f snap/* log/* pre/*
python3 ordem.py > ordem.txt   # supabase/migrations + drizzle/migrations intercaladas pelo horário
i=0
while read ts f; do
  i=$((i+1)); n=$(printf '%03d' $i)
  python3 preproc.py ../src/$f > pre/$n-$(basename $f)
  runuser -u postgres -- env PGOPTIONS="-c check_function_bodies=off -c client_min_messages=warning" \
    psql -X -q -d $DB -f pre/$n-$(basename $f) > log/$n.out 2> log/$n.err
  runuser -u postgres -- psql -X -q --csv -d $DB -c "select schemaname, tablename, policyname, cmd, permissive, roles::text as roles, qual, with_check from pg_policies order by 1,2,3" > snap/$n.csv
  e=$(grep -c 'ERROR\|error:' log/$n.err); echo "$n $(basename $f) erros=$e $f"
done < ordem.txt > aplicacao.txt
echo feito $i

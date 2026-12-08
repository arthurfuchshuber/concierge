#!/bin/bash
# Reproduz a R9A inteira num PostgreSQL 16 local descartável (não usar em produção).
# Pré-requisitos: ../src = checkout de 4e55162 (git worktree add ../src 4e55162); banco t3 (stub vazio) existente;
# motores/ extraídos dos commits: git show ba9ee85:auditoria/h3b-coleta/bloco{1..4}.sql e cfaa756:.../bloco4.sql.
set -e; cd "$(dirname "$0")"
./aplica-migrations.sh                       # banco tpol + snap/ + aplicacao.txt
python3 mapeia.py                            # politicas-armazenadas.tsv
runuser -u postgres -- psql -X --csv -d tpol -c "select schemaname, tablename, policyname, cmd, roles::text as roles, qual, with_check from pg_policies order by 1,2,3" > final-pg_policies.csv
runuser -u postgres -- psql -X -q --csv -d tpol -c "select n.nspname as esquema, p.proname as nome, pg_get_function_identity_arguments(p.oid) as args, pg_get_functiondef(p.oid) as definicao from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind in ('f','p') order by 2,3" > final-funcoes.csv
run(){ for m in on off; do runuser -u postgres -- env PGOPTIONS="-c default_transaction_read_only=on -c standard_conforming_strings=$m" psql -X -q --csv -v ON_ERROR_STOP=1 -d $1 -f $2.sql > $3-$m.csv 2> $3-$m.err; done; }
for r in r8 r9; do
  python3 mkarmazenadas.py $r; run t3 armazenadas-$r armazenadas-$r
  python3 mkfuncoes.py $r;     run t3 funcoes-$r funcoes-$r
  python3 mktest-r9a.py $r;    run t3 adversariais-$r adversariais-$r
done
for n in 1 2 3 4; do run tpol motores/bloco$n-r9-completo bloco$n-tpol; done
python3 mktabelas.py

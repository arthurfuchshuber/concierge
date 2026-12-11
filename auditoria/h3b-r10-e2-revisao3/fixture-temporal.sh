#!/bin/bash
# P6: FIXTURE TEMPORAL RELATIVA (só banco local de teste; nada em produção). Cria o banco descartável tr como cópia do
# fixture t9 e desloca as datas para que a relação com "hoje" e "agora" seja a mesma do dia em que a referência foi
# gerada: colunas date e timestamptz de public avançam D dias (D = hoje em America/Sao_Paulo - data de referência
# gravada na própria saída de referência da Q15); cron.job_run_details é ancorado em agora - 2 h (as 5 execuções
# cabem na janela de 24 h da Q13c). O banco se chama tr (2 letras, como t9): a Q15c mostra o nome do banco e o
# tamanho do texto não muda; o comparador troca "banco": "tr" por "banco": "t9". Assim Q15 (bloco 3) e Q13c (bloco 4) voltam a ser comparáveis byte a byte com a
# referência, depois de normalizar só as datas. O t9 original não é tocado.
# Uso: AUD=<auditoria/ de 2e59ed3> bash fixture-temporal.sh
set -eu
PS="runuser -u postgres -- psql -X -q -v ON_ERROR_STOP=1"
REF=$(python3 -c "
import csv,re,sys;csv.field_size_limit(10**9)
for x in csv.reader(open('$AUD/h3b-coleta/saida-bloco3-on.csv')):
    m=re.search(r'data_de_referencia_america_sao_paulo\": \"([0-9-]+)\"',x[-1])
    if m: print(m.group(1)); break")
$PS -d postgres -c "drop database if exists tr" -c "create database tr template t9"
$PS -d tr <<SQL
do \$\$
declare d int := (now() at time zone 'America/Sao_Paulo')::date - date '$REF'; c record; dt interval;
begin
  for c in select table_name, column_name, data_type from information_schema.columns
           where table_schema = 'public' and data_type in ('date', 'timestamp with time zone', 'timestamp without time zone') loop
    execute format('update public.%I set %I = %I + %L::interval', c.table_name, c.column_name, c.column_name, d || ' days');
  end loop;
  select date_trunc('second', (now() - interval '2 hours') - max(start_time)) into dt from cron.job_run_details;   -- segundos inteiros: microssegundos (e o tamanho do texto) iguais aos da referência
  update cron.job_run_details set start_time = start_time + dt, end_time = end_time + dt;
  raise notice 'referencia % ; deslocamento % dias ; cron %', '$REF', d, dt;
end \$\$;
SQL
echo "tr pronto (referência $REF)"

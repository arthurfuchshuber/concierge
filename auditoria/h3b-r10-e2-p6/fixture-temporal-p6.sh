#!/bin/bash
# P6: FIXTURE TEMPORAL RELATIVA (só banco local descartável; nada em produção). Igual ao fixture-temporal.sh da
# revisão 3 (que fica intacto) na criação do banco tr; a diferença é que este grava em <META> (JSON) o deslocamento
# exato usado (D dias em public, dt em cron.job_run_details) e a conferência V3: para CADA coluna date/timestamp de
# public, md5 dos valores do t9 + D (ordenados) = md5 dos valores do tr; idem cron start_time/end_time + dt. O
# comparador usa D e dt para deslocar a referência campo a campo (D1–D3 do catálogo) e falha se V3 falhar.
# Uso: AUD=<auditoria/ de 2e59ed3> bash fixture-temporal-p6.sh <META>
set -eu; META=$1
PS="runuser -u postgres -- psql -X -q -v ON_ERROR_STOP=1"; PA="runuser -u postgres -- psql -X -At -v ON_ERROR_STOP=1"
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
  select date_trunc('second', (now() - interval '2 hours') - max(start_time)) into dt from cron.job_run_details;
  update cron.job_run_details set start_time = start_time + dt, end_time = end_time + dt;
end \$\$;
SQL
# deslocamentos efetivos medidos nos dados (não recalculados do relógio): D pelo máximo de reservation_events.created_at,
# dt pelo máximo de cron.job_run_details.start_time
D=$($PA -d tr -c "select extract(epoch from (select max(created_at) from public.reservation_events))::numeric")
D0=$($PA -d t9 -c "select extract(epoch from (select max(created_at) from public.reservation_events))::numeric")
T=$($PA -d tr -c "select extract(epoch from (select max(start_time) from cron.job_run_details))::numeric")
T0=$($PA -d t9 -c "select extract(epoch from (select max(start_time) from cron.job_run_details))::numeric")
python3 - "$META" "$REF" "$D" "$D0" "$T" "$T0" <<'PY'
import sys, json, subprocess
from decimal import Decimal
meta, ref, d, d0, t, t0 = sys.argv[1:]
dd = Decimal(d) - Decimal(d0); dt = Decimal(t) - Decimal(t0)
assert dd % 86400 == 0 and dt % 1 == 0, (dd, dt)
D = int(dd // 86400); DT = int(dt)
psql = lambda db, q: subprocess.run(['runuser', '-u', 'postgres', '--', 'psql', '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-d', db, '-c', q],
                                    capture_output=True, text=True, check=True).stdout.strip()
cols = [x.split('|') for x in psql('t9', "select table_name, column_name, data_type from information_schema.columns where table_schema = 'public' "
        "and data_type in ('date', 'timestamp with time zone', 'timestamp without time zone') order by 1, 2").splitlines()]
conf = []
def md5(db, tab, col, shift, tipo='timestamp with time zone'):
    e = f'({col} + interval {shift!r})::{tipo}' if shift else col
    return psql(db, f"select md5(coalesce(string_agg(({e})::text, ',' order by {col}), '')) || ':' || count({col}) from {tab}")
for tab, col, tipo in cols:
    a = md5('t9', f'public.{tab}', col, f'{D} days', tipo); b = md5('tr', f'public.{tab}', col, None)
    conf.append({'coluna': f'public.{tab}.{col}', 'ok': a == b})
for col in ('start_time', 'end_time'):
    a = md5('t9', 'cron.job_run_details', col, f'{DT} seconds'); b = md5('tr', 'cron.job_run_details', col, None)
    conf.append({'coluna': f'cron.job_run_details.{col}', 'ok': a == b})
json.dump({'referencia': ref, 'D_dias': D, 'dt_cron_segundos': DT, 'v3_conferencias': conf,
           'v3_ok': all(c['ok'] for c in conf)}, open(meta, 'w'), ensure_ascii=False, indent=1)
print(f'tr pronto: referência {ref}, D={D} dias, dt={DT} s, V3 {sum(c["ok"] for c in conf)}/{len(conf)}')
PY

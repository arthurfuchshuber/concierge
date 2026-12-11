#!/bin/bash
# Pré-validação TA-13 (alternativa C): PostgreSQL 17.6 compilado da tag oficial REL_17_6, isolado do 16.16 local.
# /opt/pg17 (binários e data/), porta 5437, socket em /tmp. Não toca em /usr/lib/postgresql/16 nem no cluster 16.
# Depois instala o oráculo do lexer (oraculo-lexer/ da revisão 3, intacto) compilado contra o 17.6 e copia as fixtures
# t3, t9, tpol e o banco t_lexer do 16.16 para o 17.6 (pg_dump do 16 -> pg_restore no 17; mesmo encoding e locale).
# Uso: bash instala-pg17.sh   (idempotente: se /opt/pg17 já tem 17.6 do commit certo, não recompila)
set -eu
D=$(cd "$(dirname "$0")" && pwd); R3="$D/../h3b-r10-e2-revisao3"
TAG=REL_17_6; COMMIT=7885b94dd81b98bbab9ed878680d156df7bf857f; SRC=/tmp/pg17src
if [ "$(/opt/pg17/bin/postgres --version 2>/dev/null)" != "postgres (PostgreSQL) 17.6" ] || [ "$(cat /opt/pg17/COMMIT 2>/dev/null)" != "$COMMIT --with-ssl=openssl --with-uuid=e2fs" ]; then
  rm -rf "$SRC"; mkdir -p "$SRC"; cd "$SRC"; git init -q; git remote add origin https://github.com/postgres/postgres
  git fetch -q --depth 1 origin "refs/tags/$TAG"; test "$(git rev-parse 'FETCH_HEAD^{commit}')" = "$COMMIT"; git checkout -q FETCH_HEAD
  ./configure --prefix=/opt/pg17 --with-icu --with-ssl=openssl --with-uuid=e2fs --without-readline --without-llvm >/tmp/pg17-configure.log
  make -s -j"$(nproc)" >/tmp/pg17-make.log; make -s install >/tmp/pg17-install.log
  make -s -j"$(nproc)" -C contrib >/tmp/pg17-contrib.log; make -s -C contrib install >>/tmp/pg17-contrib.log
  echo "$COMMIT --with-ssl=openssl --with-uuid=e2fs" > /opt/pg17/COMMIT; cd "$D"
fi
if [ ! -f /opt/pg17/data/PG_VERSION ]; then
  mkdir -p /opt/pg17/data; chown -R postgres /opt/pg17/data
  runuser -u postgres -- /opt/pg17/bin/initdb -D /opt/pg17/data -E UTF8 --locale=C.UTF-8 >/tmp/pg17-initdb.log
fi
runuser -u postgres -- /opt/pg17/bin/pg_ctl -D /opt/pg17/data status >/dev/null 2>&1 || { rm -f /opt/pg17/data/postmaster.pid; runuser -u postgres -- /opt/pg17/bin/pg_ctl -D /opt/pg17/data -o "-p 5437 -k /tmp" -l /tmp/pg17.log start -w >/dev/null; }
P17="runuser -u postgres -- env PGHOST=/tmp PGPORT=5437 /opt/pg17/bin/psql -X -q -v ON_ERROR_STOP=1"
# E-1: códigos de token do gram.h gerado do 17.6 = os fixados no pgscan.c (16.15/16.16)
python3 - "$R3/oraculo-lexer/pgscan.c" /tmp/pg17src/src/backend/parser/gram.h <<'PY'
import re, sys
fix = dict(re.findall(r'#define (\w+) (\d+)', open(sys.argv[1]).read()))
g = dict(re.findall(r'^\s+(\w+) = (\d+),', open(sys.argv[2]).read(), re.M))
bad = {k: (v, g.get(k)) for k, v in fix.items() if g.get(k) != v}
extra = {k: g[k] for k in ('TYPECAST', 'DOT_DOT', 'COLON_EQUALS', 'EQUALS_GREATER', 'LESS_EQUALS', 'GREATER_EQUALS', 'ABORT_P')}
print('E-1 códigos de token 17.6 = pgscan.c:', 'OK' if not bad else f'DIFERENTE {bad}', '| demais:', extra)
sys.exit(1 if bad else 0)
PY
# oráculo do lexer compilado contra o 17.6
B=$(mktemp -d); cp "$R3"/oraculo-lexer/* "$B"/; chmod -R a+rwX "$B"
make -C "$B" PG_CONFIG=/opt/pg17/bin/pg_config >/dev/null && make -C "$B" PG_CONFIG=/opt/pg17/bin/pg_config install >/dev/null
# globais (papéis) e bancos copiados do 16.16
runuser -u postgres -- pg_dumpall --globals-only 2>/dev/null | grep -v -E '^(CREATE|ALTER) ROLE postgres( |;)' | $P17 -d postgres >/dev/null 2>&1 || true
for db in t3 t9 tpol t_lexer; do
  read enc col <<<"$(runuser -u postgres -- psql -X -Atc "select pg_encoding_to_char(encoding), datcollate from pg_database where datname = '$db'" | tr '|' ' ')"
  $P17 -d postgres -c "drop database if exists $db" -c "create database $db encoding '$enc' lc_collate '$col' lc_ctype '$col' template template0"
  runuser -u postgres -- pg_dump -Fc -d "$db" -f "/tmp/pg17-dump-$db.bin"
  runuser -u postgres -- env PGHOST=/tmp PGPORT=5437 /opt/pg17/bin/pg_restore -d "$db" --no-owner --role=postgres "/tmp/pg17-dump-$db.bin" 2>"/tmp/pg17-restore-$db.err" || true
  echo "$db ($enc $col): restaurado, avisos $(wc -l < /tmp/pg17-restore-$db.err)"
done
$P17 -d t_lexer -Atc "select 'oraculo 17 ok: ' || version() || ' / ' || pgscan_seguro(\$q\$select 'a' -- c
'b'\$q\$)::text"

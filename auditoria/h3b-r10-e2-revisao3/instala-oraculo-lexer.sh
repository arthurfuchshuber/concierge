#!/bin/bash
# Instala o ORÁCULO DE TESTE do lexer (oraculo-lexer/, função C que chama o core_yylex do próprio servidor) no banco
# local descartável t_lexer (UTF8, C.UTF-8). Só para testes; nunca em produção; nada disso entra na R9.
# Requer: postgresql-server-dev-16 da MESMA versão menor do servidor (os códigos de token vêm do gram.h de REL_16_15,
# idênticos aos de REL_16_16; conferir de novo se a versão mudar).
set -eu
D=$(cd "$(dirname "$0")" && pwd); B=$(mktemp -d); cp "$D"/oraculo-lexer/* "$B"/; chmod -R a+rwX "$B"
make -C "$B" >/dev/null && make -C "$B" install >/dev/null
P="runuser -u postgres -- psql -X -q -v ON_ERROR_STOP=1"
$P -d postgres -c "drop database if exists t_lexer" -c "create database t_lexer encoding 'UTF8' lc_collate 'C.UTF-8' lc_ctype 'C.UTF-8' template template0"
$P -d t_lexer -c "create extension pgscan"; $P -d t_lexer -f "$D/pgscan-seguro.sql"
$P -d t_lexer -Atc "select 'oraculo ok: ' || pgscan_seguro(\$q\$select 'a' -- c
'b'\$q\$)::text"

#!/bin/bash
# Reprodução da PRÉ-VALIDAÇÃO do TA-13 no PostgreSQL 17.6 (alternativa C): só ambiente isolado e R9 ATUAL. Sem código
# da E2; R9, R9A, E1, E2, oráculos, fixtures e congelados intactos; nada em produção. Compila o 17.6 em /opt/pg17 se
# preciso (instala-pg17.sh), copia as fixtures do 16.16 e roda os passos 1–6. Duração: ~15 min com compilação, ~3 sem.
# MODO=gerar regrava os resultados; MODO=estrito (padrão) exige resultados idênticos aos commitados.
# Uso: AUD=<auditoria/ de 2e59ed3> E4DIR=<pasta h3b-r10-e4-desenho> REPO=<clone com ba9ee85> [MODO=gerar] bash verifica-prevalidacao-pg17.sh
set -u; D=$(cd "$(dirname "$0")" && pwd); cd "$D"; MODO=${MODO:-estrito}; F=0; export PSQL="runuser -u postgres -- psql"
ok(){ if [ "$1" = 0 ]; then echo "OK   $2"; else echo "FALHA $2"; F=$((F+1)); fi; }
echo "== pré-validação PG 17.6 · $(git rev-parse HEAD) · modo $MODO · $(date -u +%FT%TZ)"
for p in h3b-r10-e2-revisao3 h3b-r10-e2-p6 h3b-r10-e2-adendo h3b-r10-e2-consolidacao; do ( cd ../$p && sha256sum -c SHA256SUMS --quiet >/dev/null 2>&1 ); ok $? "SHA256SUMS de $p (intacta)"; done
git diff --quiet efe942b -- CONGELAMENTO-PG17.md casos-pg17.tsv; ok $? "casos e expectativas iguais ao congelamento efe942b"
bash instala-pg17.sh > /tmp/pv17-instala.log 2>&1; ok $? "passo 1: PostgreSQL 17.6 da tag REL_17_6 (7885b94) isolado em /opt/pg17, porta 5437; fixtures copiadas"
grep "^E-1\|oraculo 17 ok\|restaurado" /tmp/pv17-instala.log
runuser -u postgres -- env PGHOST=/tmp PGPORT=5437 /opt/pg17/bin/psql -X -Atc "select 'passo 1: ' || version() || ' | ' || current_setting('server_version_num') || ' | ' || current_setting('server_encoding') || ' | scs ' || current_setting('standard_conforming_strings')"
grep -q "^E-1 .*: OK" /tmp/pv17-instala.log; ok $? "passo 2: códigos de token do gram.h 17.6 = pgscan.c; oráculo compilado contra o 17.6"
python3 -I -B verifica-casos-pg17.py resultado-casos-pg17.tsv > /dev/null; ok $? "passos 4–5: 17 casos de \\v e R4e (lexer real 16 e 17, modelo)"
( cd ../h3b-r10-e2-revisao3 && PGHOST=/tmp PGPORT=5437 python3 -I -B diferencial-lexer.py 4 60000 "$D/resultado-diferencial-lexer-pg17.tsv" > /tmp/pv17-dif.log 2>&1 )
grep -q "divergências em texto aceito pelos dois lados: 0 " /tmp/pv17-dif.log; ok $? "passo 3: diferencial modelo x core_yylex 17.6, on e off: 0 divergência"
python3 -I -B compara-lexer-16-17.py 60000 resultado-lexer-16-17.tsv > /dev/null 2>&1; ok $? "passo 3b: lexer real 16.16 x 17.6: toda mudança de fronteira contém \\v"
O=$(mktemp -d); ( cd ../h3b-r10-e2-p6 && PGHOST=/tmp PGPORT=5437 bash linha-de-base-r9-p6.sh "$O" > /tmp/pv17-lb.log 2>&1 )
cp "$O/linha-de-base-r9-p6.tsv" resultado-linha-de-base-r9-p6-pg17.tsv; cp "$O/testes-negativos-p6.tsv" resultado-testes-negativos-p6-pg17.tsv
grep -q "^servidor PostgreSQL 17.6" /tmp/pv17-lb.log; ok $? "passo 6: linha de base rodou no servidor 17.6"
grep -q "^LINHA_DE_BASE	-	OK" resultado-linha-de-base-r9-p6-pg17.tsv; ok $? "passo 6: linha de base P6 da R9 atual no 17.6 = referência"
grep -q "^TESTES_NEGATIVOS_P6.*OK" resultado-testes-negativos-p6-pg17.tsv; ok $? "passo 6: testes negativos P6 no 17.6 (40/40)"
python3 -I -B reconstroi-primeira-execucao.py resultado-reconstrucao-primeira-execucao.tsv > /dev/null 2>&1; ok $? "adendo: reconstituição determinística da 1ª execução (R07 e classificação 16 x 17)"
grep -q "^C0	controle	-	IGUAL" resultado-reconstrucao-primeira-execucao.tsv && grep -q "^L0	controle	-	IGUAL" resultado-reconstrucao-primeira-execucao.tsv; ok $? "adendo: controles C0 e L0 iguais aos resultados vigentes"
python3 -I -B evidencias-revisao-dirigida.py resultado-evidencias-revisao-dirigida.tsv > /dev/null 2>&1; ok $? "pacote da revisão dirigida: tokens crus 16/17 e resposta do servidor a R06/R07"
R="resultado-evidencias-revisao-dirigida.tsv resultado-reconstrucao-primeira-execucao.tsv resultado-casos-pg17.tsv resultado-diferencial-lexer-pg17.tsv resultado-lexer-16-17.tsv resultado-linha-de-base-r9-p6-pg17.tsv resultado-testes-negativos-p6-pg17.tsv"
if [ "$MODO" = estrito ]; then git diff --exit-code --stat -- $R; ok $? "resultados regenerados idênticos aos commitados"
  sha256sum -c SHA256SUMS --quiet; ok $? "SHA256SUMS da pasta"
else sha256sum $(git ls-files . | grep -v -e SHA256SUMS -e '\.log$') $R | sort -k2 -u > SHA256SUMS; echo "SHA256SUMS regravado"; fi
echo "== falhas: $F"; exit $F

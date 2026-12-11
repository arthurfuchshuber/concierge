#!/bin/bash
# Reprodução da REVISÃO CORRETIVA 3 da E2 (resposta à auditoria P1–P7). Só leitura em t3/t9/tpol; cria os bancos
# locais descartáveis t_lexer (oráculo do lexer) e tr (fixture temporal). Nada em produção; R9, R9A, E1, E2 e oráculo
# intactos. MODO=gerar regrava os resultados; MODO=estrito (padrão) exige que os resultados regenerados sejam
# idênticos aos commitados (git diff) e que cada etapa passe. Duração ~50 min.
# Uso: AUD=<auditoria/ de 2e59ed3> E4DIR=<pasta auditoria/h3b-r10-e4-desenho> REPO=<clone com ba9ee85> PSQL=... [MODO=gerar] bash verifica-revisao3-e2.sh
set -u; D=$(cd "$(dirname "$0")" && pwd); cd "$D"; MODO=${MODO:-estrito}; F=0
ok(){ if [ "$1" = 0 ]; then echo "OK   $2"; else echo "FALHA $2"; F=$((F+1)); fi; }
echo "== revisão 3 · $(git rev-parse HEAD) · modo $MODO · $(date -u +%FT%TZ)"
runuser -u postgres -- psql -X -Atc "select version()"
( cd ../h3b-r10-e2-adendo && sha256sum -c SHA256SUMS --quiet >/dev/null 2>&1 ); ok $? "pasta do adendo intacta (SHA256SUMS da revisão 2)"
bash instala-oraculo-lexer.sh > /tmp/r3-oraculo.log 2>&1; ok $? "oráculo do lexer instalado (t_lexer)"
python3 -I -B verifica-casos-revisao3.py resultado-casos-revisao3.tsv > /dev/null; ok $? "casos LX/CX3/AL3 vigentes (congelado + corretivo)"
python3 -I -B verifica-integracao-revisao3.py resultado-integracao-revisao3.tsv > /dev/null; ok $? "P3 integração IN (on/off) + mutante EM1"
python3 -I -B diferencial-lexer.py 4 60000 resultado-diferencial-lexer.tsv > /tmp/r3-dif.log 2>&1
grep -q "divergências em texto aceito pelos dois lados: 0 " /tmp/r3-dif.log; ok $? "P1 diferencial modelo x lexer real: 0 divergência"
python3 -I -B fuzz-estrutura-pc1r3.py 5 resultado-fuzz-estrutura-pc1r3.txt > /dev/null; ok $? "P2/TA-11 fuzz estrutural com lexer real e mutantes"
python3 -I -B mede-pc1r3.py resultado-pc1r3 > /dev/null; ok $? "P2/P3 remedição oráculo e blocos"
python3 -I -B revisa-supersedes-revisao3.py resultado-supersedes-revisao3.tsv > /dev/null; ok $? "P5 supersedes e NC"
python3 -I -B valida-ref-alin3.py resultado-valida-ref-alin3.tsv > /dev/null; ok $? "P4 R-ALIN-19 nos 734 pares reais"
O=$(mktemp -d); bash linha-de-base-r9-v2.sh "$O" > /tmp/r3-lb.log 2>&1
cp "$O/linha-de-base-r9-v2.tsv" resultado-linha-de-base-r9-v2.tsv; cp "$O/testes-negativos-linha-de-base.tsv" resultado-testes-negativos-linha-de-base.tsv
grep -q "^LINHA_DE_BASE.*OK" resultado-linha-de-base-r9-v2.tsv; ok $? "P6 linha de base v2 (PG local)"
grep -q "^TESTES_NEGATIVOS.*OK" resultado-testes-negativos-linha-de-base.tsv; ok $? "P6 testes negativos"
R="resultado-casos-revisao3.tsv resultado-integracao-revisao3.tsv resultado-diferencial-lexer.tsv resultado-fuzz-estrutura-pc1r3.txt resultado-pc1r3-oraculo.tsv resultado-pc1r3-deve-sumir.tsv resultado-pc1r3-blocos.tsv resultado-pc1r3.json resultado-supersedes-revisao3.tsv resultado-valida-ref-alin3.tsv resultado-valida-ref-alin3.json resultado-linha-de-base-r9-v2.tsv resultado-testes-negativos-linha-de-base.tsv"
if [ "$MODO" = estrito ]; then git diff --exit-code --stat -- $R; ok $? "resultados regenerados idênticos aos commitados"
  sha256sum -c SHA256SUMS --quiet; ok $? "SHA256SUMS da pasta"
else sha256sum $(git ls-files . | grep -v -e SHA256SUMS -e '\.log$') $R | sort -k2 -u > SHA256SUMS; echo "SHA256SUMS regravado"; fi
echo "== falhas: $F"; exit $F

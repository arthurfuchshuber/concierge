#!/usr/bin/env bash
# Reprodução AUTOCONTIDA do pacote (sem o repositório git): roda os modelos de desenho, a emulação do ponto de
# integração sobre o motor EXATO da R9 (referencia/, sem modificação) e a linha de base da R9 atual, e compara cada
# saída, byte a byte, com o resultado versionado em codigo/. A linha de base dos blocos 3 e 4 depende do relógio:
# ali se exige o veredito OK_EXCETO_RELOGIO e 0 de 55 segredos.
# Requisitos: Linux, root, usuário de sistema postgres, PostgreSQL 16 (o pacote foi produzido em 16.15), Python 3.11+.
# Uso: [PGPORT=<porta>] bash reproduz-pacote.sh [--criar-bancos]
#   --criar-bancos cria t3 (UTF8), t9 (UTF8) e tpol (SQL_ASCII) a partir de referencia/bancos/ num cluster
#   DESCARTÁVEL (nunca em produção). Sem a opção, usa bancos com esses nomes já existentes.
set -u
PKG=$(cd "$(dirname "$0")" && pwd); cd "$PKG"
ok=0; falha=0
passo() { if "$@"; then ok=$((ok+1)); echo "OK    $*" | cut -c1-150; else falha=$((falha+1)); echo "FALHA $*" | cut -c1-150; fi; }
PG="runuser -u postgres -- psql -X -q"
passo sha256sum -c --quiet MANIFESTO.sha256
if [ "${1:-}" = --criar-bancos ]; then
  $PG -d postgres -f referencia/bancos/papeis.sql > /dev/null 2>&1
  for d in t3:UTF8:C.UTF-8 t9:UTF8:C.UTF-8 tpol:SQL_ASCII:C; do IFS=: read n e l <<< "$d"
    $PG -d postgres -c "create database $n encoding '$e' lc_collate '$l' lc_ctype '$l' template template0" > /dev/null
    passo sh -c "$PG -v ON_ERROR_STOP=1 -d $n -f '$PKG/referencia/bancos/$n.sql' > /dev/null 2>&1"
  done
fi
export AUD="$PKG/referencia/auditoria" E4DIR="$PKG/referencia/auditoria/h3b-r10-e4-desenho" PSQL="runuser -u postgres -- psql"
W=$(mktemp -d); chmod 755 "$W"; cp -rp codigo "$W/c"; C="$W/c"
# linha-de-base-r9.sh lê o motor da R9A com `git show ba9ee85:auditoria/h3b-coleta/bloco4.sql`. Sem o repositório, o
# atalho abaixo entrega referencia/auditoria/h3b-coleta/bloco4.sql, que é o MESMO arquivo (sha256 7a62cc5b…, ver
# entradas-congeladas.sha256 da E1 e RELATORIO-R9A.md); confere o hash antes. Qualquer outro uso de git falha.
mkdir -p "$W/bin"; cat > "$W/bin/git" <<SHIM
#!/bin/sh
[ "\$3" = show ] && [ "\$4" = "ba9ee85:auditoria/h3b-coleta/bloco4.sql" ] || { echo "git indisponível no modo pacote: \$*" >&2; exit 2; }
f="$AUD/h3b-coleta/bloco4.sql"
sha256sum "\$f" | grep -q '^7a62cc5b1745bd17db75c0493e77e8c89ba1ef2692d03018f7e1e62aad1e8bee ' || exit 3
cat "\$f"
SHIM
chmod +x "$W/bin/git"
igual() { cmp -s "$1" "$C/$2"; }
cd "$C"
passo python3 -I -B verifica-casos-f1f2.py
python3 -I -B verifica-vigente-f1f2.py "$W/vig.tsv" > "$W/vig.txt"; passo igual "$W/vig.tsv" resultado-vigente-f1f2.tsv
passo grep -q 'confere 61, falha 0' "$W/vig.txt"
python3 -I -B verifica-correcao-f1f2.py "$W/rc.tsv" > "$W/rc.txt" 2>&1; passo igual "$W/rc.tsv" resultado-correcao-f1f2.tsv; passo igual "$W/rc.txt" resumo-correcao-f1f2.txt
python3 -I -B fuzz-estrutura-pc1r2.py 4 > "$W/fz.txt" 2>&1; passo igual "$W/fz.txt" resultado-fuzz-estrutura.txt
python3 -I -B mede-f2-r9.py "$W/f2" > /dev/null 2>&1; passo igual "$W/f2.tsv" resultado-f2-r9.tsv; passo igual "$W/f2.json" resultado-f2-r9.json
python3 -I -B mede-pc1r2.py "$W/m" > /dev/null 2>&1
for s in -oraculo.tsv -deve-sumir.tsv -blocos.tsv .json; do passo igual "$W/m$s" resultado-pc1r2$s; done
PATH="$W/bin:$PATH" REPO=/inexistente bash linha-de-base-r9.sh "$W/lb" > "$W/lb.log" 2>&1
passo grep -q '^LINHA_DE_BASE OK_EXCETO_RELOGIO$' "$W/lb.log"
passo sh -c "grep -c 'segredos semeados presentes: 0 de 55' '$W/lb/linha-de-base-r9.tsv' | grep -qx 8"
passo sh -c "cut -f1,2,3,5,6 '$W/lb/linha-de-base-r9.tsv' | grep -v '^bloco[34] (t9' > '$W/a'; cut -f1,2,3,5,6 resultado-linha-de-base-r9.tsv | grep -v '^bloco[34] (t9' > '$W/b'; cmp -s '$W/a' '$W/b'"
cd "$PKG"; rm -rf "$W"
echo "resultado: $ok OK, $falha FALHA"
[ "$falha" = 0 ]

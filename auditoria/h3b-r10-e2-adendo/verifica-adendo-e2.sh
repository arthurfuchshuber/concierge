#!/usr/bin/env bash
# Reprodução do adendo corretivo da E2 (só desenho). MODO=gerar grava os resultados; sem MODO, modo estrito: gera em
# pasta temporária e exige igualdade byte a byte com os arquivos versionados (o tempo do CE13 é só informativo).
# Requer: checkout desta branch; AUD=<pasta auditoria/ de 2e59ed3>; PSQL; PostgreSQL local com t3 e tpol.
set -u
cd "$(dirname "$0")"; RAIZ=$(git rev-parse --show-toplevel)
OUT=.; [ "${MODO:-estrito}" = gerar ] || OUT=$(mktemp -d)
ok=0; falha=0
quieto() { "$@" >/dev/null; }
passo() { if "$@"; then ok=$((ok+1)); echo "OK    $*" | cut -c1-160; else falha=$((falha+1)); echo "FALHA $*" | cut -c1-160; fi; }
confere() { [ "$OUT" = . ] || cmp -s "$OUT/$1" "$1"; }
echo "commit: $(git rev-parse HEAD)"; echo "modo: ${MODO:-estrito}"
# 1. a E1 e a E2 entregues (9124ecb) estão intactas nesta branch
passo git -C "$RAIZ" diff --quiet 9124ecb HEAD -- auditoria/h3b-r10-e1 auditoria/h3b-r10-e2
# 2. os casos propostos são os congelados em 9d1e54d (antes de qualquer medição)
passo git -C "$RAIZ" diff --quiet 9d1e54d HEAD -- auditoria/h3b-r10-e2-adendo/casos-alin-propostos.tsv
# 3. casos propostos: modelo da regra = esperado em todos (conferência de consistência, não teste de comportamento)
passo quieto python3 -I -B verifica-casos-alin.py "$OUT/resultado-casos-alin.tsv"
passo confere resultado-casos-alin.tsv
# 4. pares reais e congelados: nenhuma passagem a R9_COBRE; só CX05 e C01#157-sql mudam
passo quieto python3 -I -B mede-pares-alin.py "$OUT/resultado-pares-alin.tsv"
passo confere resultado-pares-alin.tsv
passo confere resultado-pares-alin.json
# 5. léxico: retirar smtp/basic não muda nenhum nome do v3 nem do inventário nem anotação dos 298 casos
passo quieto python3 -I -B lexico-smtp-basic.py "$OUT/resultado-lexico-smtp-basic.tsv"
passo confere resultado-lexico-smtp-basic.tsv
# 6. integridade dos arquivos do adendo
if [ "$OUT" = . ]; then sha256sum ADENDO-E2-ALIN.md casos-alin-propostos.tsv modelo_alin.py exporta_alin.py verifica-casos-alin.py \
  mede-pares-alin.py lexico-smtp-basic.py ce13-parcela-alin.py verifica-adendo-e2.sh resultado-*.tsv resultado-*.json > SHA256SUMS; fi
passo sha256sum -c --quiet SHA256SUMS
# 7. CE13 (informativo): parcela do ALIN no bloco 2
python3 -I -B ce13-parcela-alin.py || true
echo "resultado: $ok OK, $falha FALHA"
[ "$falha" = 0 ]

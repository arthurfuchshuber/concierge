#!/usr/bin/env bash
# Reprodução da revisão corretiva consolidada da Revisão 2 (só desenho). MODO=gerar grava os resultados; sem MODO,
# modo estrito: gera em pasta temporária e exige igualdade byte a byte com os arquivos versionados.
# REPRODUÇÃO pelo mesmo autor; não é teste de implementação (não existe R9-PC1) nem revisão independente.
# Requer: checkout desta branch; AUD=<pasta auditoria/ de 2e59ed3>; E4DIR=<auditoria/h3b-r10-e4-desenho de 042cb04>;
# PSQL; PostgreSQL local com t3 e tpol.
set -u
cd "$(dirname "$0")"; RAIZ=$(git rev-parse --show-toplevel)
OUT=.; [ "${MODO:-estrito}" = gerar ] || OUT=$(mktemp -d)
ok=0; falha=0
quieto() { "$@" >/dev/null 2>&1; }
passo() { if "$@"; then ok=$((ok+1)); echo "OK    $*" | cut -c1-160; else falha=$((falha+1)); echo "FALHA $*" | cut -c1-160; fi; }
confere() { [ -s "$1" ] && { [ "$OUT" = . ] || cmp -s "$OUT/$1" "$1"; }; }
echo "commit: $(git rev-parse HEAD)"; echo "modo: ${MODO:-estrito}"
A=auditoria/h3b-r10-e2-adendo
# 1. nada anterior mudou: E1, E2, congelamentos, e TODO o conteúdo da Revisão 2 (07307ee) exceto SHA256SUMS
passo git -C "$RAIZ" diff --quiet 9124ecb HEAD -- auditoria/h3b-r10-e1 auditoria/h3b-r10-e2
passo git -C "$RAIZ" diff --quiet 46115ce HEAD -- $A/casos-aceitacao-pc1.tsv $A/CONGELAMENTO-REVISAO2C.md
passo sh -c "git -C '$RAIZ' diff --name-only 07307ee HEAD -- $A | grep -v -x -e '$A/SHA256SUMS' | while read f; do git -C '$RAIZ' cat-file -e 07307ee:\"\$f\" 2>/dev/null && exit 1; done; exit 0"
# 2. casos de aceitação da PC-1r contra o modelo de referência (consistência do desenho)
passo quieto python3 -I -B verifica-aceitacao-pc1.py "$OUT/resultado-aceitacao-pc1.tsv"
passo confere resultado-aceitacao-pc1.tsv
# 3. impacto estimado da PC-1r no oráculo e nos blocos
passo quieto python3 -I -B "$PWD/mede-pc1r.py" "$OUT/resultado-pc1r"
passo confere resultado-pc1r.tsv
passo confere resultado-pc1r.json
# 4. consistência documento × artefatos (lê os resultados versionados)
passo quieto python3 -I -B confere-consistencia-rev2c.py
# 5. a Revisão 2 segue reprodutível (casos e mutantes do validador v2)
passo quieto python3 -I -B verifica-casos-revisao2.py "$OUT/resultado-casos-revisao2.tsv"
passo confere resultado-casos-revisao2.tsv
passo quieto python3 -I -B mutantes-ref-alin2.py "$OUT/resultado-mutantes-ref-alin2.tsv"
passo confere resultado-mutantes-ref-alin2.tsv
# 6. integridade
if [ "$OUT" = . ]; then
  grep -v -e ' REVISAO2-CONSOLIDADA.md$' -e ' CONGELAMENTO-REVISAO2C.md$' -e ' casos-aceitacao-pc1.tsv$' -e ' supersede-pc1-proposto.tsv$' \
    -e ' pc1r_ref.py$' -e ' verifica-aceitacao-pc1.py$' -e ' mede-pc1r.py$' -e ' confere-consistencia-rev2c.py$' -e ' verifica-revisao2c-e2.sh$' \
    -e ' resultado-aceitacao-pc1.tsv$' -e ' resultado-pc1r.tsv$' -e ' resultado-pc1r.json$' SHA256SUMS > SHA256SUMS.n
  sha256sum REVISAO2-CONSOLIDADA.md CONGELAMENTO-REVISAO2C.md casos-aceitacao-pc1.tsv supersede-pc1-proposto.tsv pc1r_ref.py \
    verifica-aceitacao-pc1.py mede-pc1r.py confere-consistencia-rev2c.py verifica-revisao2c-e2.sh resultado-aceitacao-pc1.tsv \
    resultado-pc1r.tsv resultado-pc1r.json >> SHA256SUMS.n
  mv SHA256SUMS.n SHA256SUMS
fi
passo sha256sum -c --quiet SHA256SUMS
echo "resultado: $ok OK, $falha FALHA"
[ "$falha" = 0 ]

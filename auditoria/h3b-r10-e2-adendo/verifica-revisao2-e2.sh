#!/usr/bin/env bash
# Reprodução da revisão documental corretiva 2 do adendo da E2 (só desenho). MODO=gerar grava os resultados; sem MODO,
# modo estrito: gera em pasta temporária e exige igualdade byte a byte com os arquivos versionados.
# Isto é REPRODUÇÃO pelo mesmo autor. Não é teste de comportamento de código (não existe código da regra revisada nem
# da política PC-1) nem revisão independente.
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
# 1. E1 e E2 (9124ecb) intactas; oráculo, C2 v5 e blocos (R9) com o SHA-256 conhecido; congelamentos intactos;
#    validador e evidência da revisão 1 intactos
passo git -C "$RAIZ" diff --quiet 9124ecb HEAD -- auditoria/h3b-r10-e1 auditoria/h3b-r10-e2
passo git -C "$RAIZ" diff --quiet 9d1e54d HEAD -- $A/casos-alin-propostos.tsv
passo git -C "$RAIZ" diff --quiet af6f3f8 HEAD -- $A/casos-alin-consolidados.tsv $A/casos-lexico-consolidados.tsv $A/supersede-adendo-e2.tsv
passo git -C "$RAIZ" diff --quiet 6ae7340 HEAD -- $A/casos-alin-revisao1.tsv
passo git -C "$RAIZ" diff --quiet 976429c HEAD -- $A/casos-alin-revisao2.tsv $A/casos-comentarios-r9.tsv $A/mutantes-revisao2.tsv $A/CONGELAMENTO-REVISAO2.md
passo git -C "$RAIZ" diff --quiet f89f9d8 HEAD -- $A/alin_ref.py $A/ADENDO-E2-ALIN-REV1.md $A/resultado-casos-revisao1.tsv $A/resultado-mutantes-ref-alin.tsv $A/resultado-simula-s4-familia.tsv
passo sh -c "echo 'a74585581f4a49154e749d1771abb07a32cf9410378b48f391a23c9751e107eb  $AUD/h3b-r10-desenho-v4/oraculo-r10-v4.tsv' | sha256sum -c --quiet"
# 2. casos: 116 anteriores (sem supersede novo) + 36 AL-R2; P1 (ESP34 = C2 v5), P2 (coerência F5), P3 (v1 intacto)
passo quieto python3 -I -B verifica-casos-revisao2.py "$OUT/resultado-casos-revisao2.tsv"
passo confere resultado-casos-revisao2.tsv
# 3. pares anotados (734): efeito da revisão 2 (nenhum par passa a R9_COBRE) e conferência cruzada
passo quieto python3 -I -B valida-ref-alin2.py "$OUT/resultado-valida-ref-alin2.tsv"
passo confere resultado-valida-ref-alin2.tsv
passo confere resultado-valida-ref-alin2.json
# 4. F7: 37 mutantes, cada matador individual listado mata
passo quieto python3 -I -B mutantes-ref-alin2.py "$OUT/resultado-mutantes-ref-alin2.tsv"
passo confere resultado-mutantes-ref-alin2.tsv
# 5. item 5: R9 atual nos CM, camada [9] emulada, PC-1 simulada (critério: segredo ausente e deve_permanecer presente),
#    efeito no oráculo e nos blocos
passo quieto python3 -I -B "$PWD/mede-comentarios-r9.py" "$OUT/resultado-comentarios-r9"
for f in resultado-comentarios-r9-casos.tsv resultado-comentarios-r9-efeito.tsv resultado-comentarios-r9-camada9.tsv resultado-comentarios-r9.json; do
  passo confere "$f"
done
# 6. revisão 1 segue reprodutível no validador v1 (casos e mutantes)
passo quieto python3 -I -B verifica-casos-revisao1.py "$OUT/resultado-casos-revisao1.tsv"
passo confere resultado-casos-revisao1.tsv
passo quieto python3 -I -B mutantes-ref-alin.py "$OUT/resultado-mutantes-ref-alin.tsv"
passo confere resultado-mutantes-ref-alin.tsv
# 7. integridade
if [ "$OUT" = . ]; then sha256sum ADENDO-E2-ALIN.md ADENDO-E2-ALIN-REV1.md ADENDO-E2-ALIN-REV2.md CONGELAMENTO-REVISAO2.md \
  casos-alin-propostos.tsv casos-alin-consolidados.tsv casos-alin-revisao1.tsv casos-alin-revisao2.tsv casos-comentarios-r9.tsv \
  mutantes-revisao2.tsv casos-lexico-consolidados.tsv supersede-adendo-e2.tsv supersede-revisao1.tsv alin_ref.py alin_ref2.py \
  analisa-c01-oraculo.py modelo_alin.py exporta_alin.py verifica-casos-alin.py verifica-casos-revisao1.py verifica-casos-revisao2.py \
  valida-ref-alin.py valida-ref-alin2.py mutantes-ref-alin.py mutantes-ref-alin2.py mede-comentarios-r9.py simula-s4-familia.py \
  mede-pares-alin.py lexico-smtp-basic.py ce13-parcela-alin.py verifica-adendo-e2.sh verifica-revisao1-e2.sh verifica-revisao2-e2.sh \
  resultado-*.tsv resultado-*.json resultado-*.txt > SHA256SUMS; fi
passo sha256sum -c --quiet SHA256SUMS
echo "resultado: $ok OK, $falha FALHA"
[ "$falha" = 0 ]

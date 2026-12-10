#!/usr/bin/env bash
# Reprodução da revisão documental corretiva 1 do adendo da E2 (só desenho). MODO=gerar grava os resultados; sem MODO,
# modo estrito: gera em pasta temporária e exige igualdade byte a byte com os arquivos versionados.
# Isto é REPRODUÇÃO (mesmo resultado a partir dos mesmos artefatos). Não é validação de comportamento de código (não
# existe código da regra revisada) nem revisão independente (mesmo autor).
# Requer: checkout desta branch; AUD=<pasta auditoria/ de 2e59ed3>; E4DIR=<auditoria/h3b-r10-e4-desenho de 042cb04>;
# PSQL; PostgreSQL local com t3 e tpol.
set -u
cd "$(dirname "$0")"; RAIZ=$(git rev-parse --show-toplevel)
OUT=.; [ "${MODO:-estrito}" = gerar ] || OUT=$(mktemp -d)
ok=0; falha=0
quieto() { "$@" >/dev/null 2>&1; }
passo() { if "$@"; then ok=$((ok+1)); echo "OK    $*" | cut -c1-160; else falha=$((falha+1)); echo "FALHA $*" | cut -c1-160; fi; }
nega() { ! "$@"; }
confere() { [ -s "$1" ] && { [ "$OUT" = . ] || cmp -s "$OUT/$1" "$1"; }; }
echo "commit: $(git rev-parse HEAD)"; echo "modo: ${MODO:-estrito}"
# 1. E1 e E2 (9124ecb) intactas; congelamentos anteriores e novos intactos
passo git -C "$RAIZ" diff --quiet 9124ecb HEAD -- auditoria/h3b-r10-e1 auditoria/h3b-r10-e2
passo git -C "$RAIZ" diff --quiet 9d1e54d HEAD -- auditoria/h3b-r10-e2-adendo/casos-alin-propostos.tsv
passo git -C "$RAIZ" diff --quiet af6f3f8 HEAD -- auditoria/h3b-r10-e2-adendo/casos-alin-consolidados.tsv auditoria/h3b-r10-e2-adendo/casos-lexico-consolidados.tsv auditoria/h3b-r10-e2-adendo/supersede-adendo-e2.tsv
passo git -C "$RAIZ" diff --quiet 6ae7340 HEAD -- auditoria/h3b-r10-e2-adendo/casos-alin-revisao1.tsv
# 2. evidência anterior (regra consolidada, 5548cdb) continua reprodutível e igual
passo quieto python3 -I -B verifica-casos-alin.py "$OUT/resultado-casos-alin.tsv"
passo confere resultado-casos-alin.tsv
# 3. L6: validador de referência com lexer próprio = modelo sobre as unidades da 9124ecb em TODOS os pares anotados
#    (regra consolidada), e efeito da regra revisada (nenhum par passa a R9_COBRE)
passo quieto python3 -I -B valida-ref-alin.py "$OUT/resultado-valida-ref-alin.tsv"
passo confere resultado-valida-ref-alin.tsv
passo confere resultado-valida-ref-alin.json
# 4. casos: 55 anteriores (1 supersede declarado) + 61 AL-R1-* congelados antes da medição
passo quieto python3 -I -B verifica-casos-revisao1.py "$OUT/resultado-casos-revisao1.tsv"
passo confere resultado-casos-revisao1.tsv
# 5. CA-7: 23 mutantes da regra, conjunto fechado, todos mortos pelo grupo declarado
passo quieto python3 -I -B mutantes-ref-alin.py "$OUT/resultado-mutantes-ref-alin.tsv"
passo confere resultado-mutantes-ref-alin.tsv
# 6. S1 × S4 e família latente: E3 hipotética → camada [9] da E4 → C2 v5 (oráculo inalterado)
passo quieto python3 -I -B "$PWD/simula-s4-familia.py" "$OUT/resultado-simula-s4-familia.tsv"
passo confere resultado-simula-s4-familia.tsv
# 7. L7: conferência do SHA-256 do oráculo inteiro (positiva) e negativa com uma cópia alterada em 1 octeto
[ "$OUT" = . ] || cp resultado-pares-alin-ids-regressao.txt "$OUT/"
passo quieto env -C "$OUT" python3 -I -B "$PWD/analisa-c01-oraculo.py" "$OUT/resultado-c01-oraculo.tsv"
passo confere resultado-c01-oraculo.tsv
NEG=$(mktemp -d); mkdir -p "$NEG/h3b-r10-desenho-v4"; { cat "$AUD/h3b-r10-desenho-v4/oraculo-r10-v4.tsv"; printf ' '; } > "$NEG/h3b-r10-desenho-v4/oraculo-r10-v4.tsv"
cp "$OUT/resultado-pares-alin-ids-regressao.txt" "$NEG/" 2>/dev/null || cp resultado-pares-alin-ids-regressao.txt "$NEG/"
passo nega quieto env -C "$NEG" AUD="$NEG" python3 -I -B "$PWD/analisa-c01-oraculo.py"
# 8. integridade
if [ "$OUT" = . ]; then sha256sum ADENDO-E2-ALIN.md ADENDO-E2-ALIN-REV1.md casos-alin-propostos.tsv casos-alin-consolidados.tsv casos-alin-revisao1.tsv \
  casos-lexico-consolidados.tsv supersede-adendo-e2.tsv supersede-revisao1.tsv alin_ref.py analisa-c01-oraculo.py modelo_alin.py exporta_alin.py \
  verifica-casos-alin.py verifica-casos-revisao1.py valida-ref-alin.py mutantes-ref-alin.py simula-s4-familia.py mede-pares-alin.py \
  lexico-smtp-basic.py ce13-parcela-alin.py verifica-adendo-e2.sh verifica-revisao1-e2.sh resultado-*.tsv resultado-*.json resultado-*.txt > SHA256SUMS; fi
passo sha256sum -c --quiet SHA256SUMS
echo "resultado: $ok OK, $falha FALHA"
[ "$falha" = 0 ]

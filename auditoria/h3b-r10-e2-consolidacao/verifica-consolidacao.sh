#!/bin/bash
# Confere que as evidências citadas na consolidação existem e estão intactas (só leitura; sem banco).
set -u; D=$(cd "$(dirname "$0")" && pwd); cd "$D"; F=0
ok(){ if [ "$1" = 0 ]; then echo "OK   $2"; else echo "FALHA $2"; F=$((F+1)); fi; }
for p in h3b-r10-e2-adendo h3b-r10-e2-revisao3 h3b-r10-e2-p6; do ( cd ../$p && sha256sum -c SHA256SUMS --quiet >/dev/null 2>&1 ); ok $? "SHA256SUMS de $p"; done
for c in 4c7a380 cc9221c 20d4e7b 466f83f fd8d3a5 1629e03 930402d; do git merge-base --is-ancestor $c HEAD; ok $? "commit $c na história"; done
git diff --quiet 930402d -- ../h3b-r10-e2-adendo ../h3b-r10-e2-revisao3 ../h3b-r10-e2-p6 ../h3b-coleta ../h3b-coleta-r9a; ok $? "nenhum artefato anterior mudou desde 930402d"
grep -q "^LINHA_DE_BASE	-	OK" ../h3b-r10-e2-p6/resultado-linha-de-base-r9-p6.tsv; ok $? "P6 linha de base OK"
grep -q "^TESTES_NEGATIVOS_P6.*OK" ../h3b-r10-e2-p6/resultado-testes-negativos-p6.tsv; ok $? "P6 testes 40/40"
grep -q "^RESULTADO OK" ../h3b-r10-e2-revisao3/resultado-fuzz-estrutura-pc1r3.txt; ok $? "P2 fuzz OK"
grep -q "== falhas: 0" ../h3b-r10-e2-revisao3/reproducao-revisao3-fase2.log; ok $? "revisão 3 fase 2 sem falha"
grep -q "== falhas: 0" ../h3b-r10-e2-p6/reproducao-p6-fase2.log; ok $? "P6 fase 2 sem falha"
sha256sum -c SHA256SUMS --quiet; ok $? "SHA256SUMS da consolidação"
echo "== falhas: $F"; exit $F

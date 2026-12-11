#!/usr/bin/env bash
# Reprodução da CORREÇÃO F-1/F-2 (só desenho). MODO=gerar grava os resultados; sem MODO, modo estrito: gera em pasta
# temporária e exige igualdade byte a byte com os arquivos versionados (exceto a linha de base dos blocos 3 e 4, que
# depende do relógio: ali se exige o veredito OK_EXCETO_RELOGIO e 0 de 55 segredos).
# REPRODUÇÃO pelo mesmo autor; não é teste de implementação (não existe R9 corrigida) nem revisão independente.
# Requer: checkout desta branch; AUD=<auditoria/ de 2e59ed3>; E4DIR=<auditoria/h3b-r10-e4-desenho de 042cb04>;
# PSQL; PostgreSQL 16 local com t3, t9 e tpol. Duração ~10 min.
set -u
cd "$(dirname "$0")"; RAIZ=$(git rev-parse --show-toplevel)
OUT=.; [ "${MODO:-estrito}" = gerar ] || OUT=$(mktemp -d)
LB=$(mktemp -d); chmod 755 "$LB"
ok=0; falha=0
quieto() { "$@" >/dev/null 2>&1; }
passo() { if "$@"; then ok=$((ok+1)); echo "OK    $*" | cut -c1-160; else falha=$((falha+1)); echo "FALHA $*" | cut -c1-160; fi; }
confere() { [ -s "$1" ] && { [ "$OUT" = . ] || cmp -s "$OUT/$1" "$1"; }; }
echo "commit: $(git rev-parse HEAD)"; echo "modo: ${MODO:-estrito}"
A=auditoria/h3b-r10-e2-adendo
# 1. nada anterior mudou (E1, E2, todo arquivo que já existia em 4c24a72, exceto SHA256SUMS); casos congelados antes do modelo
passo git -C "$RAIZ" diff --quiet 9124ecb HEAD -- auditoria/h3b-r10-e1 auditoria/h3b-r10-e2
passo sh -c "git -C '$RAIZ' diff --name-only 4c24a72 HEAD -- $A | grep -v -x -e '$A/SHA256SUMS' | while read f; do git -C '$RAIZ' cat-file -e 4c24a72:\"\$f\" 2>/dev/null && exit 1; done; exit 0"
passo git -C "$RAIZ" diff --quiet 2917232 HEAD -- $A/casos-correcao-f1f2.tsv
passo git -C "$RAIZ" diff --quiet d5a23e9 HEAD -- $A/casos-correcao-f1f2-ap2.tsv
passo sh -c "! git -C '$RAIZ' cat-file -e d5a23e9:$A/pc1r2_ref.py 2>/dev/null"
passo quieto python3 -I -B verifica-casos-f1f2.py
# 2. modelo revisado × casos congelados
python3 -I -B verifica-correcao-f1f2.py "$OUT/resultado-correcao-f1f2.tsv" > "$OUT/resumo-correcao-f1f2.txt" 2>&1
passo grep -q "confere 60, falha 1 \['F1-17'\]; PA30 mesma decisão 30/30; PC-1r de 4c24a72 perde delimitador em 10 casos" "$OUT/resumo-correcao-f1f2.txt"
passo confere resultado-correcao-f1f2.tsv
# 3. demonstração estrutural (enumeração exaustiva até 4 caracteres + 60 mil aleatórios; 3 mutantes de desenho)
python3 -I -B fuzz-estrutura-pc1r2.py 4 > "$OUT/resultado-fuzz-estrutura.txt" 2>&1
passo grep -q '^RESULTADO OK$' "$OUT/resultado-fuzz-estrutura.txt"
passo confere resultado-fuzz-estrutura.txt
# 4. F-2 na R9 real e na emulação do ponto de integração (on e off)
passo quieto python3 -I -B mede-f2-r9.py "$OUT/resultado-f2-r9"
passo confere resultado-f2-r9.tsv
passo confere resultado-f2-r9.json
# 5. remedição no oráculo (C2 v5), supersedes, deve_sumir e blocos reais
passo quieto python3 -I -B mede-pc1r2.py "$OUT/resultado-pc1r2"
for f in resultado-pc1r2-oraculo.tsv resultado-pc1r2-deve-sumir.tsv resultado-pc1r2-blocos.tsv resultado-pc1r2.json; do passo confere $f; done
# 6. linha de base da R9 atual (suíte 747, corpus 440, fixture 55, R9A 529 + 217)
AUD="$AUD" REPO="$RAIZ" bash linha-de-base-r9.sh "$LB" > "$LB/log.txt" 2>&1
passo grep -q '^LINHA_DE_BASE OK_EXCETO_RELOGIO$' "$LB/log.txt"
[ "$OUT" = . ] && cp "$LB/linha-de-base-r9.tsv" resultado-linha-de-base-r9.tsv
passo sh -c "grep -c 'segredos semeados presentes: 0 de 55' '$LB/linha-de-base-r9.tsv' | grep -qx 8"
passo sh -c "cut -f1,2,3,5,6 '$LB/linha-de-base-r9.tsv' | grep -v '^bloco[34] (t9' > '$LB/a'; cut -f1,2,3,5,6 resultado-linha-de-base-r9.tsv | grep -v '^bloco[34] (t9' > '$LB/b'; cmp -s '$LB/a' '$LB/b'"
# 7. plano de linha de base (tabela gerada) e consistência documento × artefatos
python3 -I -B gera-plano-linha-de-base.py "$OUT/plano-linha-de-base.md" > /dev/null
passo confere plano-linha-de-base.md
passo quieto python3 -I -B confere-consistencia-f1f2.py
# 8. integridade
if [ "$OUT" = . ]; then
  N="REVISAO2-CORRECAO-F1F2.md CONGELAMENTO-F1F2.md casos-correcao-f1f2.tsv casos-correcao-f1f2-ap2.tsv gera-casos-f1f2.py gera-casos-ap2.py \
     verifica-casos-f1f2.py pc1r2_ref.py emula_pc1r2.py verifica-correcao-f1f2.py fuzz-estrutura-pc1r2.py mede-f2-r9.py mede-pc1r2.py \
     linha-de-base-r9.sh gera-plano-linha-de-base.py confere-consistencia-f1f2.py embute-tabelas-f1f2.py verifica-correcao-f1f2-e2.sh resultado-correcao-f1f2.tsv \
     resumo-correcao-f1f2.txt resultado-fuzz-estrutura.txt resultado-f2-r9.tsv resultado-f2-r9.json resultado-pc1r2-oraculo.tsv \
     resultado-pc1r2-deve-sumir.tsv resultado-pc1r2-blocos.tsv resultado-pc1r2.json resultado-linha-de-base-r9.tsv plano-linha-de-base.md"
  P=$(for f in $N; do printf -- "-e ' %s\$' " "$f"; done)
  eval grep -v $P SHA256SUMS > SHA256SUMS.n
  sha256sum $N >> SHA256SUMS.n; mv SHA256SUMS.n SHA256SUMS
fi
passo sha256sum -c --quiet SHA256SUMS
rm -rf "$LB"
echo "resultado: $ok OK, $falha FALHA"
[ "$falha" = 0 ]

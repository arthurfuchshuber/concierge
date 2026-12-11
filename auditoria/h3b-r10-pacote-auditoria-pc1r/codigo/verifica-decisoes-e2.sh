#!/usr/bin/env bash
# Reprodução da etapa de CONSOLIDAÇÃO DAS DECISÕES e do PACOTE DE AUDITORIA (só desenho). MODO=gerar grava; sem MODO,
# estrito (compara byte a byte). Mesmo autor; não é revisão independente.
# Requer: checkout desta branch; PostgreSQL 16 local com t3, t9, tpol; root/postgres.
set -u
cd "$(dirname "$0")"; RAIZ=$(git rev-parse --show-toplevel); A=auditoria/h3b-r10-e2-adendo; PK="$RAIZ/auditoria/h3b-r10-pacote-auditoria-pc1r"
OUT=.; [ "${MODO:-estrito}" = gerar ] || OUT=$(mktemp -d)
ok=0; falha=0
passo() { if "$@"; then ok=$((ok+1)); echo "OK    $*" | cut -c1-160; else falha=$((falha+1)); echo "FALHA $*" | cut -c1-160; fi; }
echo "commit: $(git rev-parse HEAD)"; echo "modo: ${MODO:-estrito}"
# 1. nada anterior mudou: E1, E2, e todo arquivo que existia em 8dd08ed (exceto SHA256SUMS); oráculo e referência intactos
passo git -C "$RAIZ" diff --quiet 9124ecb HEAD -- auditoria/h3b-r10-e1 auditoria/h3b-r10-e2
passo sh -c "git -C '$RAIZ' diff --name-only 8dd08ed HEAD -- $A | grep -v -x -e '$A/SHA256SUMS' | while read f; do git -C '$RAIZ' cat-file -e 8dd08ed:\"\$f\" 2>/dev/null && exit 1; done; exit 0"
# 2. correção de F1-17 registrada antes de qualquer nova execução: 860fa4f só tem o corretivo; o verificador vigente não existe nele
passo sh -c "[ \"\$(git -C '$RAIZ' show --name-only --format= 860fa4f | sort | tr '\n' ' ')\" = '$A/CONGELAMENTO-CORRETIVO-F1-17.md $A/correcao-congelamento-f1-17.tsv ' ]"
passo sh -c "! git -C '$RAIZ' cat-file -e 860fa4f:$A/verifica-vigente-f1f2.py 2>/dev/null"
passo git -C "$RAIZ" diff --quiet 860fa4f HEAD -- $A/correcao-congelamento-f1-17.tsv $A/CONGELAMENTO-CORRETIVO-F1-17.md
passo git -C "$RAIZ" diff --quiet 2917232 HEAD -- $A/casos-correcao-f1f2.tsv
passo grep -q "$(sha256sum correcao-congelamento-f1-17.tsv | cut -c1-64)" ADENDO-DECISOES-F1F2.md
# 3. casos vigentes
python3 -I -B verifica-vigente-f1f2.py "$OUT/resultado-vigente-f1f2.tsv" > "$OUT/resumo-vigente.txt"
passo grep -q 'confere 61, falha 0' "$OUT/resumo-vigente.txt"
[ "$OUT" = . ] || passo cmp -s "$OUT/resultado-vigente-f1f2.tsv" resultado-vigente-f1f2.tsv
# 4. pacote: manifesto, cópia fiel do código e da referência
passo sh -c "cd '$PK' && sha256sum -c --quiet MANIFESTO.sha256"
passo sh -c "cd '$PK/codigo' && find . -type f | while read f; do [ \"\$f\" = ./SHA256SUMS ] && continue; cmp -s \"\$f\" '$RAIZ/$A/'\"\$f\" || exit 1; done"
passo sh -c "for f in \$(cd '$PK/codigo' && git -C '$RAIZ' ls-tree -r --name-only 1c8270b -- $A | sed 's|^$A/||'); do [ -f '$PK/codigo/'\"\$f\" ] || exit 1; done"
passo sh -c "cd '$PK/referencia/auditoria' && grep -E ' h3b-coleta/bloco[1-4].sql\$| h3b-r10-desenho-v4/oraculo-r10-v4.tsv\$' '$RAIZ/auditoria/h3b-r10-e1/entradas-congeladas.sha256' | sha256sum -c --quiet"
# 5. reprodução autocontida do pacote (bancos locais já existentes)
bash "$PK/reproduz-pacote.sh" > "$OUT/resumo-pacote.txt" 2>&1
passo grep -q 'FALHA 0\|, 0 FALHA' "$OUT/resumo-pacote.txt"
# 6. integridade
if [ "$OUT" = . ]; then
  N="ADENDO-DECISOES-F1F2.md CONGELAMENTO-CORRETIVO-F1-17.md correcao-congelamento-f1-17.tsv verifica-vigente-f1f2.py resultado-vigente-f1f2.tsv verifica-decisoes-e2.sh"
  P=$(for f in $N; do printf -- "-e ' %s\$' " "$f"; done); eval grep -v $P SHA256SUMS > SHA256SUMS.n; sha256sum $N >> SHA256SUMS.n; mv SHA256SUMS.n SHA256SUMS
fi
passo sha256sum -c --quiet SHA256SUMS
echo "resultado: $ok OK, $falha FALHA"
[ "$falha" = 0 ]

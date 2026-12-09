#!/usr/bin/env bash
# Reprodução do pacote de desenho da E3 (só leitura). Uso:
#   PSQL="runuser -u postgres -- psql" bash verifica-desenho-e3.sh <pasta auditoria/ do commit 2e59ed3>
#   (MODO=gerar só para a execução que produz o log de um commit de conteúdo novo; ver Anexo do DESENHO-E3.md)
set -u
AUD="$1"; cd "$(dirname "$0")"; ok=0; tot=0
chk() { tot=$((tot+1)); if eval "$2" >/dev/null 2>&1; then ok=$((ok+1)); echo "OK    $1"; else echo "FALHA $1"; fi; }
mesmo() { git diff --quiet -- "$@"; }
BASE=00b0d1b922d5942704a6b5a2390611c6a5209185
chk "commit da pasta de auditoria = 2e59ed3" "[ \"\$(git -C \"$AUD\" rev-parse HEAD)\" = 2e59ed365ae8903511dedf1c12f0c7e789bd721d ]"
chk "commit-base = head aprovado da E2 (00b0d1b) e ancestral do HEAD" "git merge-base --is-ancestor $BASE HEAD"
chk "diff desde 00b0d1b só em auditoria/h3b-r10-e3-desenho/" "[ -z \"\$(git diff --name-only $BASE HEAD | grep -v '^auditoria/h3b-r10-e3-desenho/')\" ]"
chk "artefatos da E1 intactos (SHA256SUMS da E1)" "(cd ../h3b-r10-e1 && sha256sum -c --quiet SHA256SUMS)"
chk "artefatos da E2 aprovada intactos (SHA256SUMS da E2)" "(cd ../h3b-r10-e2-desenho && sha256sum -c --quiet SHA256SUMS)"
python3 gen_matriz_e3.py > matriz-e3-proposta.tsv
chk "matriz regenerada idêntica" "mesmo matriz-e3-proposta.tsv"
chk "linha de base E1/R9 regenerada (motor r9 exato, PostgreSQL local)" "python3 mede-linha-de-base-e3.py \"$AUD\""
chk "linha de base idêntica (linha-de-base-e3.tsv)" "mesmo linha-de-base-e3.tsv"
chk "matriz conferida (consistência, não testes da E3)" "python3 verifica-matriz-e3.py \"$AUD\""
chk "resultado da verificação idêntico (resultado-verificacao-e3.tsv)" "mesmo resultado-verificacao-e3.tsv"
chk "tabelas geradas idênticas" "mesmo tabela-conferencias-e3.md tabela-diferencas-r9-e3.md"
for T in tabela-conferencias-e3.md tabela-diferencas-r9-e3.md tabela-familia-r30-e3.md; do
  chk "tabela embutida no DESENHO-E3.md = $T (byte a byte)" "diff <(sed -n '/^<!-- inicio: $T/,/^<!-- fim: $T/p' DESENHO-E3.md | sed '1d;\$d') $T"
done
AUDITADO=6943679014c5656c2df43c4186e910f942273972
chk "98 casos idênticos ao head auditado 6943679 (gerador e matriz sem mudança)" "git diff --quiet $AUDITADO HEAD -- gen_matriz_e3.py matriz-e3-proposta.tsv && [ \"\$(awk 'NR>1' matriz-e3-proposta.tsv | wc -l)\" = 98 ]"
chk "6 casos de injeção de falha explícitos e sem conferência executável" "[ \"\$(awk -F'\t' 'NR>1 && \$7!=\"-\"' matriz-e3-proposta.tsv | wc -l)\" = 6 ] && [ \"\$(grep -c 'SEM_CONFERENCIA' resultado-verificacao-e3.tsv)\" = 6 ]"
chk "Y05 (R30) = CONFLITO_SUPERSEDE_PROPOSTO, não OK; G8d e família R30/Q12/T12 só propostos" "grep -q -P '^Y05\tG6\tORACULO\tCONFLITO_SUPERSEDE_PROPOSTO\t' resultado-verificacao-e3.tsv && [ \"\$(awk -F'\t' 'NR>1' supersede-e3-proposto.tsv | cut -f1 | tr '\n' ' ')\" = 'G8d R30#r8-complemento Q12#r8 T12#r7 ' ] && [ \"\$(grep -c 'NÃO aprovada nem publicada' supersede-e3-proposto.tsv)\" = 3 ]"
chk "oráculo v4 inalterado (SHA-256 a7458558…)" "[ \"\$(sha256sum < \"$AUD/h3b-r10-desenho-v4/oraculo-r10-v4.tsv\" | cut -c1-64)\" = a74585581f4a49154e749d1771abb07a32cf9410378b48f391a23c9751e107eb ]"
chk "casos complementares da família idênticos ao congelamento 86ca079 (antes do verificador)" "git diff --quiet 86ca079 HEAD -- casos-familia-r30-e3.tsv"
chk "família R30: funil, varredura, autotestes e mutantes (verifica-familia-r30-e3.py)" "python3 verifica-familia-r30-e3.py \"$AUD\""
chk "resultado da família idêntico (resultado-familia-r30-e3.tsv, tabela-familia-r30-e3.md)" "mesmo resultado-familia-r30-e3.tsv tabela-familia-r30-e3.md"
chk "critério seleciona exatamente R30, Q12, T12; só eles mudam na varredura; 10/10 mutantes detectados; 0 falha" "grep -q -P '^funil\t-\tsobreposição aplicada exatamente a R30, Q12, T12\tOK\t' resultado-familia-r30-e3.tsv && grep -q -P '^varredura\t.*\tOK\t' resultado-familia-r30-e3.tsv && [ \"\$(grep -c -P '^mutante\t.*\tOK\t' resultado-familia-r30-e3.tsv)\" = 10 ] && ! grep -q -P '\tFALHA\t' resultado-familia-r30-e3.tsv"
chk "44 autotestes de E1_PREMISSA OK (coerência diagnóstico × decisão incluída)" "[ \"\$(grep -c -P '^GLOBAL\t-\tautoteste E1_PREMISSA: .*\tOK\t' resultado-verificacao-e3.tsv)\" = 44 ]"
chk "referências cruzadas: todo arquivo citado nos documentos existe" "python3 confere-referencias-e3.py"
python3 projeta-real-e3.py > /dev/null
chk "projeção no material real idêntica (0 G6c com fragmento, 0 chave dinâmica, 0 EXECUTE)" "mesmo projecao-real-e3.tsv && [ \"\$(grep -c -P '^(G6c|CHD|OPQ)\t' projecao-real-e3.tsv)\" = 0 ]"
rm -rf __pycache__ ../h3b-r10-e1/__pycache__
CONT=$(sed -n 's/^# commit de conteúdo verificado: \([0-9a-f]\{40\}\).*/\1/p' reproducao-desenho-e3.log 2>/dev/null | head -1)
if [ "${MODO:-}" = gerar ]; then
  echo "N/A   rastreabilidade: MODO=gerar (esta execução produz o log do commit de conteúdo $(git rev-parse HEAD)); não conta no total"
else
  chk "diff entre o commit de conteúdo do log (${CONT:-ausente}) e o HEAD só em reproducao-desenho-e3.log e SHA256SUMS" "[ -n \"$CONT\" ] && [ -z \"\$(git diff --name-only $CONT HEAD | grep -v -e '^auditoria/h3b-r10-e3-desenho/reproducao-desenho-e3.log$' -e '^auditoria/h3b-r10-e3-desenho/SHA256SUMS$')\" ]"
  chk "SHA-256 registrados no log = arquivos atuais" "[ -n \"$CONT\" ] && grep '^# sha256 ' reproducao-desenho-e3.log | sed 's/^# sha256 //' | sha256sum -c --quiet"
fi
echo "verificações: $ok/$tot"; [ "$ok" = "$tot" ]

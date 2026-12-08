#!/bin/bash
# Verificação de reprodução da R10 v4 (oráculo C2). PostgreSQL 16 local descartável (banco t3); nada de produção.
# Uso: a partir de auditoria/h3b-r10-desenho-v4, com $PSQL apontando para um psql local (ex.: "runuser -u postgres -- psql").
set -u; A=$(cd .. && pwd); H=$(pwd); T=$(mktemp -d); chmod 755 "$T"; PSQL=${PSQL:-psql}
ok(){ echo "OK   $1"; }; ko(){ echo "FALHA $1"; FAIL=1; }; FAIL=0
echo "## Hashes dos pacotes preservados"
for d in h3b-coleta h3b-coleta-r9a h3b-r10-desenho h3b-r10-desenho-v2 h3b-r10-desenho-v3; do (cd "$A/$d" && sha256sum -c --quiet SHA256SUMS) && ok "$d/SHA256SUMS" || ko "$d/SHA256SUMS"; done
echo "## Só esta pasta difere da base b64d42d"
if git -C "$H" rev-parse >/dev/null 2>&1; then
  F=$(git -C "$H" diff --name-only b64d42d31c9a8840c93628622d26ab41caa3cc18 HEAD -- "$A/.." | grep -v '^auditoria/h3b-r10-desenho-v4/' | wc -l)
  [ "$F" = 0 ] && ok "git diff b64d42d..HEAD: nenhum arquivo fora de auditoria/h3b-r10-desenho-v4/" || ko "há $F arquivos alterados fora da v4"
else echo "AVISO git indisponível: conferência do diff pulada"; fi
echo "## Regeneração byte a byte"
cp -r "$H" "$T/v4"; chmod -R a+rX "$T"; cd "$T/v4"
python3 mkoraculo-v4.py "$A" > /dev/null && cmp -s oraculo-r10-v4.tsv "$H/oraculo-r10-v4.tsv" && ok "oraculo-r10-v4.tsv" || ko "oraculo"
python3 verifica-oraculo-v4.py "$A" > "$T/verifica.out" || ko "verifica-oraculo-v4.py"
for f in verificacao-dados-v4.tsv saidas-sinteticas-v4.tsv verificacao-sintetica-v4.tsv reavaliacao-r9-v4.tsv resumo-verificacao-v4.json avalia-oraculo-v4.sql; do
  cmp -s "$f" "$H/$f" && ok "$f" || ko "$f"; done
grep -q '^divergencias v4 x construcao: 0 ' "$T/verifica.out" && ok "7.940 saídas sintéticas: 0 divergências entre construção e avaliador v4" || ko "divergências na verificação sintética"
python3 contagens-v4.py | cmp -s - "$H/contagens-v4.md" && ok "contagens-v4.md" || ko "contagens"
echo "## Cobertura e consistência"
python3 confere-cobertura-v4.py "$A" && ok "935 = 747 + 188; 188 iguais à matriz v3; 747 iguais à r9" || ko "cobertura"
echo "## Mutação do avaliador"
python3 mutantes-avaliador-v4.py | tail -1 | tee "$T/mut"; grep -q '^mortos 11 de 11' "$T/mut" && ok "11 de 11 mutantes mortos" || ko "mutação"
echo "## Avaliador SQL (ON e OFF) = Python"
for m in on off; do
  env PGOPTIONS="-c default_transaction_read_only=on -c standard_conforming_strings=$m" $PSQL -X -q --csv -v ON_ERROR_STOP=1 -d t3 -f "$T/v4/avalia-oraculo-v4.sql" > "$T/v4/avalia-oraculo-v4-$m.csv" 2>/dev/null
  cmp -s "$T/v4/avalia-oraculo-v4-$m.csv" "$H/avalia-oraculo-v4-$m.csv" && ok "avalia-oraculo-v4 ($m) reexecutado igual ao publicado" || ko "SQL $m"
done
cmp -s avalia-oraculo-v4-on.csv avalia-oraculo-v4-off.csv && ok "ON = OFF" || ko "ON/OFF"
python3 confere-sql-v4.py | tail -1 | grep -q 'True' && ok "SQL = Python nas 7.940 saídas" || ko "SQL x Python"
echo "## Avaliador idêntico dentro do SQL gerado"
python3 - "$H" <<'PY' && ok "bloco AVALIADOR de avalia-oraculo-v4.sql = avaliador-c2-v4.sql" || ko "avaliador embutido"
import sys; h=sys.argv[1]; a=open(h+'/avaliador-c2-v4.sql').read(); s=open(h+'/avalia-oraculo-v4.sql').read(); sys.exit(0 if a in s else 1)
PY
cd "$H"; rm -rf "$T"; [ $FAIL = 0 ] && echo "RESULTADO: tudo reproduzido" || echo "RESULTADO: há falhas"

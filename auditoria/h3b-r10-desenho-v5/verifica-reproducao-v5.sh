#!/bin/bash
# Verificação de reprodução da R10 v5 (contrato de entrada do avaliador C2). PostgreSQL 16 local descartável (banco t3),
# só leitura; nada de produção. Uso: a partir de auditoria/h3b-r10-desenho-v5, com $PSQL (ex.: "runuser -u postgres -- psql").
set -u; A=$(cd .. && pwd); H=$(pwd); T=$(mktemp -d); chmod 755 "$T"; PSQL=${PSQL:-psql}; export PSQL
ok(){ echo "OK   $1"; }; ko(){ echo "FALHA $1"; FAIL=1; }; FAIL=0
echo "## Hashes dos pacotes históricos"
for d in h3b-coleta h3b-coleta-r9a h3b-r10-desenho h3b-r10-desenho-v2 h3b-r10-desenho-v3 h3b-r10-desenho-v4; do (cd "$A/$d" && sha256sum -c --quiet SHA256SUMS) && ok "$d/SHA256SUMS" || ko "$d/SHA256SUMS"; done
echo "## Só a pasta v5 difere de c34e9c4"
if git -C "$H" rev-parse >/dev/null 2>&1; then
  F=$(git -C "$H" diff --name-only c34e9c4596791418ae24a44349c0c3b61691cd37 HEAD | grep -v '^auditoria/h3b-r10-desenho-v5/' | wc -l)
  [ "$F" = 0 ] && ok "git diff c34e9c4..HEAD: nenhum arquivo fora de auditoria/h3b-r10-desenho-v5/" || ko "há $F arquivos alterados fora da v5"
else echo "AVISO git indisponível: conferência do diff pulada"; fi
echo "## Pacote v4 reproduzido (oráculo, sintéticos, 11 mutantes) sem alteração"
cp -r "$A/h3b-r10-desenho-v4" "$T/v4"; chmod -R a+rX "$T"; cd "$T/v4"
python3 mkoraculo-v4.py "$A" > /dev/null && cmp -s oraculo-r10-v4.tsv "$A/h3b-r10-desenho-v4/oraculo-r10-v4.tsv" && ok "oráculo de 935 casos regenerado igual (expectativas inalteradas)" || ko "oráculo v4"
python3 verifica-oraculo-v4.py "$A" > "$T/v4.out" && for f in saidas-sinteticas-v4.tsv verificacao-sintetica-v4.tsv reavaliacao-r9-v4.tsv; do cmp -s "$f" "$A/h3b-r10-desenho-v4/$f" && ok "v4 $f regenerado igual" || ko "v4 $f"; done
grep -q '^divergencias v4 x construcao: 0 ' "$T/v4.out" && ok "v4: 7.940 sintéticas, 0 divergências" || ko "v4 sintéticas"
python3 mutantes-avaliador-v4.py | tail -1 | grep -q '^mortos 11 de 11' && ok "v4: 11 de 11 mutantes mortos" || ko "v4 mutantes"
echo "## v5: regeneração byte a byte"
cp -r "$H" "$T/v5"; chmod -R a+rX "$T"; cd "$T/v5"
python3 verifica-oraculo-v5.py "$A" > /dev/null || ko "verifica-oraculo-v5.py"
for f in regressao-sintetica-v5.tsv reavaliacao-r9-v5.tsv oraculo-fixture-v5.tsv saidas-negativas-v5.tsv verificacao-negativa-v5.tsv tipos-python-v5.tsv resumo-verificacao-v5.json avalia-oraculo-v5.sql avalia-v4-negativos.sql; do
  cmp -s "$f" "$H/$f" && ok "$f" || ko "$f"; done
python3 - <<'PY' && ok "7.940 sintéticas: vereditos iguais ao v4 e à construção; r9 igual ao v4; 747 aprovadas ON e OFF; negativas 0 divergências; tipos sem exceção" || ko "resumo v5"
import json; r = json.load(open('resumo-verificacao-v5.json'))
assert r['regressao_sintetica']['saidas'] == 7940 and not r['regressao_sintetica']['veredito_diferente_do_v4_ou_da_construcao']
assert not r['reavaliacao_r9']['diferencas_v4_v5'] and r['reavaliacao_r9']['regressao_747_aprovadas'] == {'on': 747, 'off': 747}
assert not r['negativas']['divergencias_v5_x_esperado'] and not r['tipos_python']['falhas']
PY
echo "## SQL (ON e OFF)"
for f in avalia-oraculo-v5 avalia-v4-negativos; do
  for m in on off; do
    env PGOPTIONS="-c default_transaction_read_only=on -c standard_conforming_strings=$m" $PSQL -X -q --csv -v ON_ERROR_STOP=1 -d t3 -f "$T/v5/$f.sql" > "$T/v5/$f-$m.csv" 2>/dev/null
    cmp -s "$T/v5/$f-$m.csv" "$H/$f-$m.csv" && ok "$f ($m) reexecutado igual ao publicado" || ko "$f $m"
  done
  cmp -s "$f-on.csv" "$f-off.csv" && ok "$f ON = OFF" || ko "$f ON/OFF"
done
python3 confere-sql-v5.py > "$T/sql.out" && ok "SQL v5 = Python v5 nas 13.584 saídas; 0 negativas inválidas aprovadas" || ko "SQL x Python"
grep -q 'aprovadas pelo SQL v5: 0' "$T/sql.out" || ko "negativas aprovadas no SQL"
python3 - "$H" <<'PY' && ok "bloco AVALIADOR de avalia-oraculo-v5.sql = avaliador-c2-v5.sql" || ko "avaliador embutido"
import sys; h=sys.argv[1]; sys.exit(0 if open(h+'/avaliador-c2-v5.sql').read() in open(h+'/avalia-oraculo-v5.sql').read() else 1)
PY
echo "## Mutação"
python3 mutantes-avaliador-v5.py "$A" | tail -1 | grep -q '^mortos 19 de 19' && ok "Python: 19 de 19 mutantes mortos (11 da v4 + 8 do contrato)" || ko "mutantes Python"
python3 mutantes-sql-v5.py | tail -1 | grep -q '^mortos 5 de 5' && ok "SQL: 5 de 5 mutantes do contrato mortos" || ko "mutantes SQL"
cd "$H"; rm -rf "$T"; [ $FAIL = 0 ] && echo "RESULTADO: tudo reproduzido" || echo "RESULTADO: há falhas"

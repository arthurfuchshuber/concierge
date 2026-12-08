#!/bin/bash
# Verificação de reprodução da R10 v3 (PostgreSQL 16 local descartável, banco t3 com stubs; nada de produção).
# Uso: a partir de auditoria/h3b-r10-desenho-v3, com $PSQL apontando para um psql local (ex.: "runuser -u postgres -- psql").
set -u; A=$(cd .. && pwd); T=$(mktemp -d); chmod 755 "$T"; PSQL=${PSQL:-psql}
ok(){ echo "OK   $1"; }; ko(){ echo "FALHA $1"; FAIL=1; }; FAIL=0
echo "## Hashes dos pacotes preservados"
for d in h3b-coleta h3b-coleta-r9a h3b-r10-desenho h3b-r10-desenho-v2; do (cd "$A/$d" && sha256sum -c --quiet SHA256SUMS) && ok "$d/SHA256SUMS" || ko "$d/SHA256SUMS"; done
echo "## Regeneração dos arquivos a partir dos scripts"
cp -r "$A/h3b-r10-desenho" "$T/v1"; cp -r "$A/h3b-r10-desenho-v2" "$T/v2"; cp -r "$A/h3b-r10-desenho-v3" "$T/v3"; mkdir -p "$T/h3b-coleta-r9a"; cp "$A/h3b-coleta-r9a/casos-adversariais-r9a.tsv" "$T/h3b-coleta-r9a/"; chmod -R a+rX "$T"
(cd "$T/v1" && python3 gen_casos_r10.py | cmp -s - casos-r10-novos.tsv) && ok "v1 casos-r10-novos.tsv" || ko "v1 casos"
(cd "$T/v1" && python3 gen_reclass.py | cmp -s - reclassificacao-r9a.tsv) && ok "v1 reclassificacao-r9a.tsv" || ko "v1 reclass"
(cd "$T/v2" && python3 gen_casos_r10_v2.py | cmp -s - casos-r10-v2-novos.tsv) && ok "v2 casos-r10-v2-novos.tsv" || ko "v2 casos"
(cd "$T/v3" && python3 gen_casos_r10_v3.py | cmp -s - casos-r10-v3-novos.tsv) && ok "v3 casos-r10-v3-novos.tsv" || ko "v3 casos"
for v in v1:mkbase-r10.py:linha-de-base-r9-casos-r10 v2:mkbase-r10-v2.py:linha-de-base-r9-casos-r10-v2 v3:mkbase-r10-v3.py:linha-de-base-r9-casos-r10-v3; do
  IFS=: read d s f <<< "$v"; cp "$T/$d/$f.sql" "$T/$d/$f.sql.pub"
  (cd "$T/$d" && python3 "$s" r9 >/dev/null && cmp -s "$f.sql" "$f.sql.pub") && ok "$d $f.sql regenerado igual" || ko "$d $f.sql"
  for m in on off; do
    env PGOPTIONS="-c default_transaction_read_only=on -c standard_conforming_strings=$m" $PSQL -X -q --csv -v ON_ERROR_STOP=1 -d t3 -f "$T/$d/$f.sql" > "$T/$d/$f-$m.rerun.csv" 2>/dev/null
    cmp -s "$T/$d/$f-$m.rerun.csv" "$T/$d/$f-$m.csv" && ok "$d $f ($m) reexecutado igual ao publicado" || ko "$d $f ($m)"
  done
  cmp -s "$T/$d/$f-on.csv" "$T/$d/$f-off.csv" && ok "$d $f ON = OFF" || ko "$d $f ON/OFF"
done
echo "## Motor r9 idêntico"
for d in v1 v2 v3; do sha256sum "$T/$d/motores/bloco4-r9.sql" | cut -c1-64; done | sort -u | tee "$T/m"; [ "$(wc -l < "$T/m")" = 1 ] && grep -q 7a62cc5b "$T/m" && ok "bloco4-r9.sql igual nas 3 versões e ao bloco4.sql de ba9ee85" || ko "motor"
cmp -s "$T/v3/motores/bloco4-r9.sql" "$A/h3b-coleta/bloco4.sql" && ok "cópia = auditoria/h3b-coleta/bloco4.sql" || ko "cópia do bloco4"
echo "## Tabelas e matriz"
(cd "$T/v3" && mkdir -p ../aud && cp -r ../v1 ../aud/h3b-r10-desenho && cp -r ../v2 ../aud/h3b-r10-desenho-v2 && cp -r . ../aud/h3b-r10-desenho-v3 && cp -r ../h3b-coleta-r9a ../aud/ && cd ../aud/h3b-r10-desenho-v3 && python3 mktabelas-v3.py .. > /dev/null && for f in tabela-linha-de-base-v1-corrigida.md tabela-linha-de-base-v2-corrigida.md tabela-linha-de-base-v3.md matriz-consolidada-r10-v3.tsv; do cmp -s "$f" "$A/h3b-r10-desenho-v3/$f" && echo "OK   $f regenerado igual" || { echo "FALHA $f"; exit 1; }; done) || FAIL=1
rm -rf "$T"; [ $FAIL = 0 ] && echo "RESULTADO: tudo reproduzido" || echo "RESULTADO: há falhas"

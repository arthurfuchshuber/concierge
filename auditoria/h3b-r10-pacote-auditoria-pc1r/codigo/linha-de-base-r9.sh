#!/bin/bash
# Reprodução da LINHA DE BASE da R9 ATUAL (motor 43502ea5, inalterado) no PostgreSQL 16.15 local, sessões on e off,
# só leitura (default_transaction_read_only=on). Não executa a PC-1r: mede o ponto de partida que a correção da R9
# terá de preservar (plano §8 da correção F-1/F-2). Saídas novas vão para $OUT; as de referência ficam em $AUD.
# Uso: AUD=<auditoria/ de 2e59ed3> REPO=<clone com ba9ee85> bash linha-de-base-r9.sh <OUT>
set -u; OUT=$1; mkdir -p "$OUT"; C="$AUD/h3b-coleta"; R="$AUD/h3b-coleta-r9a"
run(){ for m in on off; do runuser -u postgres -- env PGOPTIONS="-c default_transaction_read_only=on -c standard_conforming_strings=$m" \
  psql -X -q --csv -v ON_ERROR_STOP=1 -d "$1" -f "$2" > "$3-$m.csv" 2> "$3-$m.err"; echo "$(basename "$3") $m rc=$? err=$(wc -c < "$3-$m.err")"; done; }
run t3 "$C/teste-mascara.sql" "$OUT/suite-r9"                 # suíte R9: 747 casos
run t3 "$C/inspecao-repositorio.sql" "$OUT/corpus-r9"         # corpus 440 (133 funções + 307 políticas)
for n in 1 2 3 4; do run t9 "$C/bloco$n.sql" "$OUT/bloco$n-t9"; done   # fixture com os 55 segredos semeados
rm -rf "$OUT/r9a"; cp -a "$R" "$OUT/r9a"; mkdir -p "$OUT/r9a/motores"
git -C "$REPO" show ba9ee85:auditoria/h3b-coleta/bloco4.sql > "$OUT/r9a/motores/bloco4-r9.sql"
( cd "$OUT/r9a" && python3 mkarmazenadas.py r9 >/dev/null && python3 mkfuncoes.py r9 >/dev/null )
chmod -R a+rX "$OUT"
run t3 "$OUT/r9a/armazenadas-r9.sql" "$OUT/armazenadas-r9"     # R9A: 529 expressões de 307 políticas (+B)
run t3 "$OUT/r9a/funcoes-r9.sql" "$OUT/funcoes-r9"
python3 - "$OUT" "$AUD" <<'PY'
import sys, csv, re, hashlib
csv.field_size_limit(10**9); O, A = sys.argv[1], sys.argv[2]; C = f'{A}/h3b-coleta'; R = f'{A}/h3b-coleta-r9a'
h = lambda p: hashlib.sha256(open(p, 'rb').read()).hexdigest()
segs = [x.strip() for f in ('', '-r7', '-r8', '-r9') for x in open(f'{C}/segredos-semeados{f}.txt') if x.strip()]
L = ['artefato\tsessao\tlinhas\tsha256_novo\tsha256_referencia\tigual\tobs']; ok = True
def cmp(nome, novo, ref, norm=None, obs=''):
    global ok
    a, b = open(novo, encoding='utf-8').read(), open(ref, encoding='utf-8').read()
    if norm: a, b = norm(a), norm(b)
    ig = a == b; ok &= ig
    n = len(list(csv.reader(open(novo, encoding='utf-8')))) - 1
    L.append('\t'.join((nome, novo.rsplit('-', 1)[1][:-4], str(n), h(novo)[:16], h(ref)[:16], 'SIM' if ig else 'NAO', obs)))
for m in ('on', 'off'):
    cmp('suite-r9 (teste-mascara.sql)', f'{O}/suite-r9-{m}.csv', f'{C}/resultado-execucao-{m}.csv')
    rs = list(csv.DictReader(open(f'{O}/suite-r9-{m}.csv', encoding='utf-8')))
    L[-1] += f"; aprovado=True {sum(r['aprovado'] == 't' or r['aprovado'] == 'true' or r['aprovado'] == 'True' for r in rs)}/{len(rs)}"
    cmp('corpus-r9 (inspecao-repositorio.sql)', f'{O}/corpus-r9-{m}.csv', f'{C}/inspecao-repositorio-saida-{m}.csv')
    for n in (1, 2, 3, 4):
        d = re.compile(r'20[0-9]{2}-[0-9]{2}-[0-9]{2}([ T][0-9:.+-]+)?')
        cmp(f'bloco{n} (t9, fixture)', f'{O}/bloco{n}-t9-{m}.csv', f'{C}/saida-bloco{n}-{m}.csv',
            norm=(lambda s: d.sub('<DATA>', s)) if n == 3 else None, obs='datas normalizadas' if n == 3 else '')
        t = open(f'{O}/bloco{n}-t9-{m}.csv', encoding='utf-8').read(); v = [s for s in segs if s in t]; ok &= not v
        L[-1] += f'; segredos semeados presentes: {len(v)} de {len(segs)}'
    cmp('R9A armazenadas-r9', f'{O}/armazenadas-r9-{m}.csv', f'{R}/armazenadas-r9-{m}.csv')
    cmp('R9A funcoes-r9', f'{O}/funcoes-r9-{m}.csv', f'{R}/funcoes-r9-{m}.csv')
# blocos 3 e 4 dependem do relógio (datas do dia em Q15/bloco 3; janela "últimas 24 horas" da Q13c no bloco 4): a
# diferença só é aceita como dependente do relógio se ficar restrita a essas consultas; o resto tem de ser idêntico.
rel = True
for m in ('on', 'off'):
    for n, cons in ((3, None), (4, 'Q13c')):
        a = list(csv.reader(open(f'{O}/bloco{n}-t9-{m}.csv', encoding='utf-8'))); b = list(csv.reader(open(f'{C}/saida-bloco{n}-{m}.csv', encoding='utf-8')))
        dif = [x[0] for x, y in zip(a, b) if x != y] + (['<n_linhas>'] if len(a) != len(b) else [])
        aceita = (n == 3 and len(a) == len(b)) or (n == 4 and set(dif) <= {cons})
        rel &= aceita
        L.append(f'bloco{n} consultas diferentes ({m})\t{m}\t-\t-\t-\t{"so_relogio" if aceita else "NAO"}\t{",".join(dif)}')
nok = all(l.split('\t')[5] in ('SIM', 'so_relogio') for l in L[1:] if 'bloco3 (t9' not in l and 'bloco4 (t9' not in l)
open(f'{O}/linha-de-base-r9.tsv', 'w').write('\n'.join(L) + '\n'); print('\n'.join(L))
print('LINHA_DE_BASE', 'OK' if ok else ('OK_EXCETO_RELOGIO' if nok and rel else 'DIVERGE'))
PY

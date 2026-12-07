# Verificações dos 4 blocos (saídas reais em ON e OFF) e da estrutura dos arquivos. Gera verificacao-blocos.md.
import csv,json,hashlib,re,subprocess,sqlparse
csv.field_size_limit(10**9)
L=["# Verificação dos quatro blocos (revisão 7) — gerada por `verifica7.py` a partir das saídas reais","",
   "Banco local descartável `t7` (PostgreSQL 16.15, UTF-8) com `fixture-local.sql` e `fixture-local-r7.sql`; sessão com `default_transaction_read_only = on`.",""]
A="-- ===== MOTOR DE PROTEÇÃO"; Z="-- ===== FIM DO MOTOR ====="
eng={}
for n in (1,2,3,4):
    t=open(f'bloco{n}.sql').read(); eng[n]=hashlib.sha256(t[t.index(A):t.index(Z)+len(Z)].encode()).hexdigest()
L+=["## 1. Motor de proteção idêntico nos quatro blocos","","| Bloco | SHA-256 do trecho do motor |","|---|---|"]+[f"| {n} | `{eng[n]}` |" for n in eng]
L+=["",f"Resultado: {'IGUAL nos quatro' if len(set(eng.values()))==1 else 'DIFERENTE'}.",""]
# 2. varredura de escrita: (a) léxica própria (scan.py), (b) parser independente (sqlparse), (c) execução read-only
L+=["## 2. Somente leitura","","| Arquivo | scan.py (léxico, sem literais e comentários) | sqlparse 0.6.1 (analisador léxico independente): instruções, DML e DDL |","|---|---|---|"]
for f in ['bloco1.sql','bloco2.sql','bloco3.sql','bloco4.sql','teste-mascara.sql','inspecao-repositorio.sql']:
    sc=subprocess.run(['python3','scan.py',f],capture_output=True,text=True).stdout.strip().split(' ',1)[1]
    txt=open(f).read()
    st=[x for x in sqlparse.split(txt) if x.strip()]
    from sqlparse import tokens as T
    toks=list(sqlparse.lexer.tokenize(txt))
    dml=sorted({v.upper() for t,v in toks if t in T.Keyword.DML}); ddl=sorted({v.upper() for t,v in toks if t in T.Keyword.DDL})
    L.append(f"| {f} | {sc} | {len(st)} instrução(ões); DML fora de literais/comentários: {', '.join(dml) or 'nenhuma'}; DDL: {', '.join(ddl) or 'nenhuma'} |")
L+=["","Além disso, todos rodaram com `default_transaction_read_only = on`, em que o PostgreSQL recusa qualquer escrita.",""]
# 3. saídas
segs=[x.strip() for x in open('segredos-semeados.txt')]+[x.strip() for x in open('segredos-semeados-r7.txt')]
segs=[s for s in segs if s]
dev=[x.rstrip('\n') for x in open('devem-aparecer-r7.txt') if x.strip()]
L+=["## 3. Saídas dos blocos em ON e OFF","","| Bloco | Linhas ON/OFF | stderr ON/OFF (bytes) | Segredos semeados encontrados | ON e OFF byte a byte | Diferenças fora de `standard_conforming_strings` |","|---|---|---|---|---|---|"]
for n in (1,2,3,4):
    on=open(f'saida-bloco{n}-on.csv').read(); off=open(f'saida-bloco{n}-off.csv').read()
    eon=len(open(f'saida-bloco{n}-on.err').read()); eoff=len(open(f'saida-bloco{n}-off.err').read())
    ron=list(csv.DictReader(open(f'saida-bloco{n}-on.csv'))); roff=list(csv.DictReader(open(f'saida-bloco{n}-off.csv')))
    found=[s for s in segs if s in on or s in off]
    def norm(t): return re.sub(r'"standard_conforming_strings"": ""(on|off)""','"standard_conforming_strings"": ""X""',t)
    # tamanho_caracteres muda junto com o valor on/off (2 x 3 caracteres): normaliza também
    def norm2(rows):
        out=[]
        for r in rows:
            r=dict(r)
            if 'resultado' in r:
                d=json.loads(r['resultado']); s=json.dumps(d,sort_keys=True)
                s=re.sub(r'"standard_conforming_strings": "(on|off)"','"standard_conforming_strings": "X"',s); r['resultado']=s; r.pop('tamanho_caracteres',None)
            out.append(r)
        return out
    same=on==off; rest_same=norm2(ron)==norm2(roff)
    L.append(f"| {n} | {len(ron)}/{len(roff)} | {eon}/{eoff} | {len(found)} de {len(segs)} {found if found else ''} | {'sim' if same else 'não'} | {'nenhuma' if rest_same else 'HÁ DIFERENÇAS'} |")
q6=open('saida-bloco2-on.csv').read()
L+=["",f"Segredos semeados verificados: {len(segs)} (`segredos-semeados.txt` + `segredos-semeados-r7.txt`).",""]
L+=["## 4. Trechos legítimos que devem aparecer na Q6 (`devem-aparecer-r7.txt`)","","| Trecho | Ocorrências na saída do bloco 2 (ON) |","|---|---|"]+[f"| `{d}` | {q6.count(d.replace(chr(34),chr(34)*2))} |" for d in dev]
L+=["","## 5. Q6 por função (bloco 2, ON)","","| Função | Integral | Situação | Modo | Motivo do modo texto |","|---|---|---|---|---|"]
for r in csv.DictReader(open('saida-bloco2-on.csv')):
    L.append(f"| {r['funcao']} | {r['definicao_integral']} | {r['situacao_da_definicao']} | {r['modo_da_definicao']} | {r['motivo_do_modo_texto']} |")
L+=["","## 6. Contadores de proteção por consulta (ON)","","| Bloco | Consulta | Alterados | Omitidos | Campos SQL por contexto | Campos SQL em modo texto | Textos não exibidos integralmente |","|---|---|---|---|---|---|---|"]
for n in (1,3,4):
    for r in csv.DictReader(open(f'saida-bloco{n}-on.csv')):
        L.append(f"| {n} | {r['consulta']} | {r['textos_alterados_pela_mascara']} | {r['textos_omitidos_inteiros']} | {r['campos_sql_lidos_por_contexto']} | {r['campos_sql_em_modo_texto']} | `{r['textos_nao_exibidos_integralmente']}` |")
open('verificacao-blocos.md','w').write('\n'.join(L)+'\n'); print('\n'.join(L))

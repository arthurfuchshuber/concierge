# uso: python3 dbg8.py campo 'texto' ['texto2'...]  -> mostra modo, texto mascarado e residuais que casam
import sys,subprocess
A="-- ===== MOTOR DE PROTEÇÃO"; Z="-- ===== FIM DO MOTOR ====="
t=open('bloco4.sql').read(); E=t[t.index(A):t.index(Z)+len(Z)]
campo=sys.argv[1]
def q(x):
    if '\\' in x: return "E'"+x.replace('\\','\\\\').replace("'","''")+"'"
    return "'"+x.replace("'","''")+"'"
vals=",".join(f"('{i}', jsonb_build_object('{campo}', {q(x)}))" for i,x in enumerate(sys.argv[2:]))
sql=f"""with recursive b0(id, resultado) as (values {vals}),
{E}
select m.id, m.modo, m.motivo_modo_texto, m.mascarado,
  (select string_agg(r.n::text, ',') from residuos r where r.modo = m.modo and regexp_like(m.mascarado, r.padrao, r.flags)) as residuais
from mascarados m order by m.id;"""
open('/tmp/dbg.sql','w').write(sql)
p=subprocess.run(['runuser','-u','postgres','--','psql','-X','-q','-d','t3','-f','/tmp/dbg.sql'],capture_output=True,text=True)
print(p.stdout,p.stderr[:500])

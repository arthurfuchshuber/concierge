# Ferramenta de DESENHO (só leitura, PostgreSQL local): EMULAÇÃO do ponto de integração da PC-1r revisada sem alterar
# a R9. A integração especificada (§5 da correção) é: roteador sobre o ORIGINAL -> PC-1r sobre o original -> cadeia,
# resíduos, `seguros` e reconstrução da R9 sobre a saída da PC-1r. A R9 real não tem esse ponto; para medir sem
# alterá-la, roda-se o motor EXATO (SHA 43502ea5, recortado dos blocos por motor_r9_e4.py da E4) com UMA troca só
# na consulta montada em memória: o `modo` de classificados_m vem de uma tabela de valores (o modo que a própria R9
# atribuiu ao ORIGINAL) em vez do roteador aplicado ao texto recebido. Nada é gravado; R9, E1, E2 e oráculo intactos.
# Limite: é emulação; não prova o comportamento de um código que ainda não existe.
import os, sys
E4DIR = os.environ['E4DIR']; AUD = os.environ['AUD']
_cwd = os.getcwd(); os.chdir(E4DIR); _argv = sys.argv; sys.argv = [sys.argv[0], AUD]; sys.path.insert(0, E4DIR)
import motor_r9_e4 as H
sys.argv = _argv; os.chdir(_cwd)
from sombra_comum import q
import alin_ref2 as L
CASE = "case when t.campo_sql and t.motivo_modo_texto is null then 'sql'\n              when t.campo_acl then 'acl' else 'texto' end as modo"
assert H.MOTOR.count(CASE) == 1
MOTOR_EMUL = H.MOTOR.replace(CASE, "coalesce((select fm.modo from sb_modo fm where fm.id = t.id), " + CASE[:-len(' as modo')] + ") as modo")
# Transporte: sombra_comum.roda lê a saída do psql em modo texto (novas linhas universais), o que troca CR e CRLF por LF.
# Para não confundir isso com efeito da R9, a consulta final devolve CR como a marca <CR> e ela é desfeita aqui.
FIM_CR = H.FIM.replace('s.texto_seguro, m.original', "replace(s.texto_seguro, chr(13), '<CR>') as texto_seguro, replace(m.original, chr(13), '<CR>') as original")
assert FIM_CR != H.FIM
def _pre(itens, com_modo):
    vals = ',\n'.join('(' + ', '.join(q(x) for x in (k, campo, coluna, txt)) + ')' for k, campo, coluna, txt, m in itens)
    s = f"with recursive casos(chave, campo, coluna, entrada) as (values\n{vals}\n),\n"
    if com_modo:
        s += 'sb_modo(id, modo) as (values\n' + ',\n'.join(f'({q(k)}, {q(m)})' for k, campo, coluna, txt, m in itens) + '\n),\n'
    s += """b0 as (
  select c.chave as id,
         case when c.coluna = '' then jsonb_build_object(c.campo, c.entrada)
              else jsonb_build_object('column_name', c.coluna, c.campo, c.entrada) end as resultado
  from casos c
),
"""
    return s
def roda(itens, scs, emulado, banco='t3', lote=60):
    """itens: (chave, campo, coluna, texto, modo_forcado). Devolve {chave: linha da R9}."""
    out = {}
    for i in range(0, len(itens), lote):
        L_ = itens[i:i + lote]
        sql = _pre(L_, emulado) + (MOTOR_EMUL if emulado else H.MOTOR) + FIM_CR
        assert not any('<CR>' in x[3] for x in L_)
        for r in H.linhas(H.roda(sql, scs, banco=banco)[0]):
            r['texto_seguro'] = r['texto_seguro'].replace('<CR>', '\r'); r['original'] = r['original'].replace('<CR>', '\r')
            out[r['id']] = r
    return out
def tira_comentarios(texto):
    """texto sem comentários (referência 'a cadeia ignora comentários'): linha -> '', bloco -> ' '."""
    return ''.join(('' if t[1].startswith('--') else ' ') if t[0] == 'com' else t[1] for t in L.lex(texto, 'on'))
def tira_marcadores(texto, ml, mb):
    return texto.replace(ml, '').replace(mb, ' ')
import re
_UNI = re.compile(r"(?:[EeNnBbXx]|[Uu]&)?'(?:[^']|'')*'|\[omitido[^\]]*\]")
def literais(texto):
    """unidades de literal da saída (literal com aspas ou unidade mascarada [omitido...]), sem comentários."""
    return _UNI.findall(tira_comentarios(texto))

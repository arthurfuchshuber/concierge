# Ferramenta de DESENHO (só leitura, PostgreSQL local): EMULAÇÃO da integração da PC-1r revisada (revisão 3, P3) sem
# alterar a R9. Integração especificada: roteador e TODOS os metadados derivados do texto (modo, todos_literais,
# motivo_modo_texto e a presença de aspas usada por `seguros`) são calculados sobre o ORIGINAL; a PC-1r roda sobre o
# original; cadeia, resíduos e reconstrução rodam sobre a saída da PC-1r com esses metadados do original.
# Como a R9 real não tem esse ponto, roda-se o motor EXATO (SHA 43502ea5) duas vezes:
#   passo 1: motor intacto sobre o ORIGINAL -> metadados por (id, caminho);
#   passo 2: motor com DUAS trocas em memória: (a) classificados_m lê modo, todos_literais e motivo_modo_texto da tabela
#            sb_meta (valores do passo 1) e (b) `seguros` lê a presença de aspas do original em sb_meta.
# A revisão 2 (emula_pc1r2.py) só forçava `modo`: com o comentário '-- FUNCTION get_api_key(' o original tinha
# todos_literais = true e a saída mascarada não (contraexemplo P3 do auditor). Nada é gravado; R9/E1/E2/oráculo intactos.
# Campo OMITIDO pela PC-1r não passa pela cadeia: sai o marcador de omissão. Limite: emulação, não código.
import os, sys
AQUI = os.path.dirname(os.path.abspath(__file__))
E4DIR = os.environ['E4DIR']; AUD = os.environ['AUD']
_cwd = os.getcwd(); os.chdir(E4DIR); _argv = sys.argv; sys.argv = [sys.argv[0], AUD]; sys.path.insert(0, E4DIR)
import motor_r9_e4 as H
sys.argv = _argv; os.chdir(_cwd)
from sombra_comum import q
sys.path.insert(0, AQUI)
import pc1r3_ref as P
CM_OLD = """classificados_m as (
  select t.*,
         case when t.campo_sql and t.motivo_modo_texto is null then 'sql'
              when t.campo_acl then 'acl' else 'texto' end as modo
  from classificados t
),"""
CM_NEW = """classificados_m as (
  select t.id, t.caminho, t.original, t.campo_sql, t.campo_acl,
         coalesce(fm.todos_literais, t.todos_literais) as todos_literais,
         case when fm.id is not null then nullif(fm.motivo, '') else t.motivo_modo_texto end as motivo_modo_texto,
         coalesce(fm.modo, case when t.campo_sql and t.motivo_modo_texto is null then 'sql'
              when t.campo_acl then 'acl' else 'texto' end) as modo
  from classificados t
  left join sb_meta fm on fm.id = t.id and fm.caminho = array_to_string(t.caminho, '.')
),"""
SG_OLD = "when m.modo = 'texto' and m.todos_literais and position('''' in m.original) > 0"
SG_NEW = ("when m.modo = 'texto' and m.todos_literais and coalesce((select fm.aspas from sb_meta fm where fm.id = m.id "
          "and fm.caminho = array_to_string(m.caminho, '.')), position('''' in m.original) > 0)")
assert H.MOTOR.count(CM_OLD) == 1 and H.MOTOR.count(SG_OLD) == 1
MOTOR_EMUL = H.MOTOR.replace(CM_OLD, CM_NEW).replace(SG_OLD, SG_NEW)
# Transporte: sombra_comum lê o psql em texto e troca CR por LF; a consulta final devolve CR como <CR>.
FIM_CR = H.FIM.replace('s.texto_seguro, m.original', "replace(s.texto_seguro, chr(13), '<CR>') as texto_seguro, replace(m.original, chr(13), '<CR>') as original")
assert FIM_CR != H.FIM

def _pre(itens, meta):
    vals = ',\n'.join('(' + ', '.join(q(x) for x in (o['chave'], o['campo'], o['coluna'], o['entrada'])) + ')' for o in itens)
    s = f"with recursive casos(chave, campo, coluna, entrada) as (values\n{vals}\n),\n"
    if meta is not None:
        mv = [f"({q(o['chave'])}, {q(c)}, {q(m['modo'])}, {m['todos_literais']}, {q(m['motivo'])}, {m['aspas']})"
              for o in itens for c, m in meta[o['chave']].items()]
        s += ('sb_meta(id, caminho, modo, todos_literais, motivo, aspas) as (values\n' + ',\n'.join(mv) + '\n),\n'
              if mv else "sb_meta(id, caminho, modo, todos_literais, motivo, aspas) as (select null::text, null::text, null::text, null::boolean, null::text, null::boolean where false),\n")
    s += """b0 as (
  select c.chave as id,
         case when c.coluna = '' then jsonb_build_object(c.campo, c.entrada)
              else jsonb_build_object('column_name', c.coluna, c.campo, c.entrada) end as resultado
  from casos c
),
"""
    return s

def _bool(x): return 'true' if str(x).lower() in ('t', 'true', '1') else 'false'

def roda(itens, scs, meta=None, banco='t3', lote=60):
    """itens: dicts chave/campo/coluna/entrada. Devolve {(chave, caminho): linha da R9}."""
    out = {}
    for i in range(0, len(itens), lote):
        L_ = itens[i:i + lote]
        assert not any('<CR>' in o['entrada'] for o in L_)
        sql = _pre(L_, meta) + (MOTOR_EMUL if meta is not None else H.MOTOR) + FIM_CR
        for r in H.linhas(H.roda(sql, scs, banco=banco)[0]):
            r['texto_seguro'] = r['texto_seguro'].replace('<CR>', '\r'); r['original'] = r['original'].replace('<CR>', '\r')
            out[(r['id'], r['caminho'])] = r
    return out

def integra(itens, scs, banco='t3'):
    """Integração emulada completa. Devolve {(chave, caminho): dict} com o texto final, o estado da PC-1r, os
    metadados do original e os metadados que a cadeia usou no passo 2 (têm de ser iguais)."""
    base = roda(itens, scs, banco=banco)                                           # passo 1 (= R9 atual)
    meta = {o['chave']: {} for o in itens}
    for (k, cam), r in base.items():
        meta[k][cam] = {'modo': r['modo'], 'todos_literais': _bool(r['todos_literais']), 'motivo': r['motivo'],
                        'aspas': 'true' if "'" in r['original'] else 'false'}
    pc = {o['chave']: P.pc1r3(o['campo'], o['entrada']) for o in itens}
    mas = [dict(o, entrada=pc[o['chave']][2]) for o in itens if pc[o['chave']][0] == 'MASCARADO_PC1']
    emu = roda(mas, scs, meta, banco=banco) if mas else {}
    res = {}
    for o in itens:
        est, reg, sai, cm = pc[o['chave']]
        for (k, cam), r in base.items():
            if k != o['chave']: continue
            campo_alvo = cam.split('.')[-1] == o['campo']
            d = {'estado_pc1': est if campo_alvo else 'FORA_PC1', 'regra_pc1': reg if campo_alvo else 'R1',
                 'comentarios_mascarados': cm if campo_alvo else None, 'meta_original': meta[k][cam], 'original': o['entrada'] if campo_alvo else r['original']}
            if campo_alvo and est == 'OMITIDO_PC1': d.update(texto=P.OM, meta_usada=None)
            elif campo_alvo and est == 'MASCARADO_PC1':
                e = emu[(k, cam)]
                d.update(texto=e['texto_seguro'], meta_usada={'modo': e['modo'], 'todos_literais': _bool(e['todos_literais']),
                                                            'motivo': e['motivo']}, residuos=e['residuos'], disparos=e['disparos'])
            else:
                d.update(texto=r['texto_seguro'], meta_usada={'modo': r['modo'], 'todos_literais': _bool(r['todos_literais']), 'motivo': r['motivo']},
                         residuos=r['residuos'], disparos=r['disparos'])
            res[(k, cam)] = d
    return res

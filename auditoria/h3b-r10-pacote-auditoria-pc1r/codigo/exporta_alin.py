# Ferramenta de DESENHO (não é implementação): exporta as unidades do ALIN calculadas pela E2 9124ecb (só leitura) para
# o modelo de referência da regra D-E2-ALIN-01 (modelo_alin.py).
import sys, os, json, csv
E2 = os.environ.get('E2DIR', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'h3b-r10-e2'))  # E2 9124ecb, só leitura
sys.path.insert(0, E2)
from sombra_comum_e2 import sombra, roda, linhas, consulta  # noqa
EXP = """select a.id, a.modo, a.classe, a.motivo, a.n_lit, a.n_cob, e.texto, e.candidata, e.candidata is null as cnull,
 (eo.esq is not distinct from ec.esq) as esq_igual,
 (select x.lexavel from sb2c_ent x where x.id = a.id) as c_lexavel,
 (select jsonb_agg(jsonb_build_object('lado', f.lado, 'fenda', f.fenda, 'ns', f.ns, 'cls', f.cls, 'toks', f.toks) order by f.lado, f.fenda)
    from sb2_alf f where f.id = a.id and f.modo = a.modo)::text as fendas,
 (select jsonb_agg(k.n order by k.n) from sb2_alcont k where k.id = a.id and k.modo = a.modo)::text as contados,
 (select jsonb_object_agg(z.marca_de, case when z.contig then z.txt else '<nao_contiguo>' || z.txt end) from (select m.marca_de, string_agg(m.tok, '' order by m.n) as txt,
     max(m.n) - min(m.n) + 1 = count(*) as contig
   from sb2_al3 m where m.lado = 'c' and m.id = a.id and m.modo = a.modo and m.marca_de is not null group by m.marca_de) z)::text as marcas
from sb2_alin a join sb_ent e on e.id = a.id
left join sb2_alesq eo on eo.lado = 'o' and eo.id = a.id and eo.modo = a.modo
left join sb2_alesq ec on ec.lado = 'c' and ec.id = a.id and ec.modo = a.modo
order by a.id, a.modo"""
def exporta(ent=None, prefixo=None, scs='on', banco=None):
    sb = sombra(os.path.join(E2, 'sombra-e2.sql'))
    sql = consulta(ent, sb, EXP) if ent is not None else prefixo + sb + '\n' + EXP + ';\n'
    o, dt = roda(sql, scs, banco)
    R = linhas(o)
    for r in R:
        r['fendas'] = json.loads(r['fendas'] or '[]'); r['contados'] = json.loads(r['contados'] or '[]'); r['marcas'] = json.loads(r['marcas'] or '{}')
        r['esq_igual'] = r['esq_igual'] == 't'
        if r['cnull'] == 't': r['candidata'] = None
        r['c_lexavel'] = r['c_lexavel'] == 't' or r['candidata'] is None
    return R, dt

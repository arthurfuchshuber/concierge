# Revisão da lista sb_frag / sb_frag_comp e do G6 no material histórico (revisão de auditoria 1). Não altera o G6.
# Usa as 1.949 entradas da regressão (testa-regressao-e1.sql) com uma consulta final própria sobre as CTEs da sombra:
#   * por entrada: tem segmento com concatenação dinâmica? G6 acionou? literais normalizados desses segmentos;
#   * por fragmento: em quantos literais (de TODO o material, dinâmico ou não) ele aparece por continência — mede a
#     exposição a falso positivo se esses literais estivessem num segmento dinâmico.
# Cruza os casos com o oráculo v4 (esperado_vigente): G6 em caso INALTERADO = falso positivo; caso sensível com segmento
# dinâmico e sem G6 = candidato a falso negativo (lido um a um no relatório).
# Uso: PSQL=... python3 analisa-g6-e1.py <AUD>  -> analise-g6-e1.json
import collections, csv, json, sys
from sombra_comum import roda, linhas
AUD = sys.argv[1]
SB = open('sombra-e1.sql', encoding='utf-8').read()
REG = open('testa-regressao-e1.sql', encoding='utf-8').read()
i = REG.index(SB) + len(SB)
fim_ent = """
select 'E' as k, e.id, (exists (select 1 from sb_seg_din g where g.id = e.id and g.modo = 'on'))::text as a,
       (exists (select 1 from sb_g6 g where g.id = e.id and g.modo = 'on' and g.fragmentos is not null))::text as b,
       coalesce((select string_agg(distinct l.norm || '=' || coalesce(g.fragmentos, ''), ' | ') from sb_g6_lit l
                 join sb_g6 g on g.id = l.id and g.modo = l.modo and g.pos_lit = l.pos_lit and g.pos_din = l.pos_din
                 where l.id = e.id and l.modo = 'on'), '') as c
from sb_ent e
union all
select 'F', f.f, (select count(*) from sb_lit l where l.modo = 'on'
                   and position(f.f in lower(regexp_replace(l.tok, '[^A-Za-z0-9]', '', 'g'))) > 0)::text,
       (select count(distinct l.id) from sb_lit l where l.modo = 'on'
         and position(f.f in lower(regexp_replace(l.tok, '[^A-Za-z0-9]', '', 'g'))) > 0)::text,
       coalesce((select string_agg(x.norm, ' | ' order by x.norm) from (
                  select distinct left(lower(regexp_replace(l.tok, '[^A-Za-z0-9]', '', 'g')), 40) as norm from sb_lit l
                  where l.modo = 'on' and position(f.f in lower(regexp_replace(l.tok, '[^A-Za-z0-9]', '', 'g'))) > 0
                  order by 1 limit 12) x), '')
from (select f from sb_frag union all select f from sb_frag_comp) f
order by 1, 2;
"""
sql = REG[:i] + fim_ent
R = linhas(roda('\\pset footer off\n' + sql if False else sql, 'on')[0].replace('k,id,a,b,c', 'k,id,a,b,c'))
O = {('caso:' + o['chave']): o for o in csv.DictReader(open(f'{AUD}/h3b-r10-desenho-v4/oraculo-r10-v4.tsv', encoding='utf-8'), delimiter='\t')}
ent = [r for r in R if r['k'] == 'E']; frag = [r for r in R if r['k'] == 'F']
res = {'entradas': len(ent), 'com_segmento_dinamico': sum(r['a'] == 'true' for r in ent), 'g6': sum(r['b'] == 'true' for r in ent),
       'g6_por_origem': collections.Counter(r['id'].split(':')[0] for r in ent if r['b'] == 'true'),
       'dinamico_por_origem': collections.Counter(r['id'].split(':')[0] for r in ent if r['a'] == 'true'),
       'g6_casos': [], 'fn_candidatos': [], 'dinamico_sem_g6_nao_casos': [],
       'fragmentos': {r['id']: {'literais_que_contem': int(r['a']), 'entradas': int(r['b']), 'amostra_12_primeiros': r['c']} for r in frag}}
for r in ent:
    o = O.get(r['id'])
    if r['b'] == 'true':
        res['g6_casos'].append({'id': r['id'], 'esperado_vigente': o and o['esperado_vigente'], 'segredos': o and o['segredos_vigentes'],
                                'entrada': o and o['entrada'], 'literais': r['c']})
    elif r['a'] == 'true':
        if o and o['esperado_vigente'] != 'INALTERADO':
            res['fn_candidatos'].append({'id': r['id'], 'esperado_vigente': o['esperado_vigente'], 'segredos': o['segredos_vigentes'],
                                         'entrada': o['entrada'], 'literais': r['c']})
        elif not o:
            res['dinamico_sem_g6_nao_casos'].append({'id': r['id'], 'literais': r['c'][:300]})
json.dump(res, open('analise-g6-e1.json', 'w'), ensure_ascii=False, indent=1, sort_keys=True)
print(json.dumps({k: v for k, v in res.items() if k not in ('g6_casos', 'fn_candidatos', 'dinamico_sem_g6_nao_casos', 'fragmentos')}, ensure_ascii=False))
for x in res['g6_casos']: print('G6', x['id'], x['esperado_vigente'], '|', (x['entrada'] or '')[:110].replace('\n', ' '), '|', x['literais'][:120])
for x in res['fn_candidatos']: print('FN?', x['id'], x['esperado_vigente'], x['segredos'][:40], '|', x['entrada'][:130].replace('\n', ' '), '|', x['literais'][:100])
print('não-casos com segmento dinâmico e sem G6:', len(res['dinamico_sem_g6_nao_casos']))
for k, v in sorted(res['fragmentos'].items(), key=lambda z: -z[1]['literais_que_contem']): print(k, v)

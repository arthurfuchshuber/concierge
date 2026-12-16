# Revisão 9.1 da coleta R9 (H3-b.COL, 16/12/2026): tolerância a public.reservation_events ausente.
#
# Motivo: a COL de 16/12 parou com 42P01 (relation "public.reservation_events" does not exist): a migration
# supabase/migrations/20261005140000_reservation_events.sql nunca foi aplicada em produção (achado F-COL-1).
# Escopo fechado: só as duas consultas que exigem a tabela existir.
#   bloco1 Q3: has_table_privilege(format('public.%I', ...)) falha com tabela ausente → a tabela é resolvida uma vez
#              por to_regclass; ausente = privilégios NULL e a linha ganha "situacao": "tabela_ausente".
#   bloco3 Q10/Q10b: FROM public.reservation_events falha já na análise → ausente = uma linha
#              {"situacao": "tabela_ausente", "tabela": "public.reservation_events"}; presente = a MESMA consulta da
#              revisão 9, executada por query_to_xml (texto fixo, sem parâmetro) e devolvida em base64.
# Com a tabela presente a saída da revisão 9.1 é igual byte a byte à da revisão 9 (verificado pelos testes).
# Blocos 2 e 4: inalterados.
#
# Este módulo é a definição da revisão: aplica substituições exatas (cada trecho antigo tem de ocorrer uma vez) ao
# texto da revisão 9 (ORACULO-A). Uso: python3 -I -B revisao91.py <bloco9.sql> <1|3>  → imprime o bloco 9.1.
import sys

TABELA = 'public.reservation_events'


def _dinamica(consulta_agg, corpo):
    """Executa a consulta fixa da revisão 9 só se a tabela existir; o resultado volta em base64 (sem caractere XML)."""
    return ("case when to_regclass('" + TABELA + "') is null\n"
            "              then jsonb_build_array(jsonb_build_object('situacao', 'tabela_ausente', 'tabela', '" + TABELA + "'))\n"
            "              else convert_from(decode((xpath('/row/j/text()', query_to_xml($r91$select encode(convert_to(("
            + consulta_agg + ")::text, 'UTF8'), 'base64') as j\n" + corpo + "$r91$, false, true, '')))[1]::text, 'base64'), 'UTF8')::jsonb end")


Q3_ANTES = """select 'Q3', 'Privilégios de tabela por papel',
       coalesce(jsonb_agg(to_jsonb(x) order by x.tabela, x.papel), '[]'::jsonb)
from (
  select t.tbl as tabela, r.papel,
         has_table_privilege(r.papel, format('public.%I', t.tbl), 'SELECT')     as sel,
         has_table_privilege(r.papel, format('public.%I', t.tbl), 'INSERT')     as ins,
         has_table_privilege(r.papel, format('public.%I', t.tbl), 'UPDATE')     as upd,
         has_table_privilege(r.papel, format('public.%I', t.tbl), 'DELETE')     as del,
         has_table_privilege(r.papel, format('public.%I', t.tbl), 'TRUNCATE')   as trunc,
         has_table_privilege(r.papel, format('public.%I', t.tbl), 'REFERENCES') as refs,
         has_table_privilege(r.papel, format('public.%I', t.tbl), 'TRIGGER')    as trig
  from (values ('guest_arrival_status'), ('guide_access_logs'), ('service_providers'),
               ('property_providers'), ('reservation_events')) as t(tbl)
  cross join (values ('anon'), ('authenticated'), ('service_role')) as r(papel)
) x
"""

Q3_DEPOIS = """select 'Q3', 'Privilégios de tabela por papel',
       coalesce(jsonb_agg(case when x.rel is null then (to_jsonb(x) - 'rel') || '{"situacao": "tabela_ausente"}'::jsonb
                               else to_jsonb(x) - 'rel' end order by x.tabela, x.papel), '[]'::jsonb)
from (
  select t.tbl as tabela, r.papel, o.rel,
         case when o.rel is not null then has_table_privilege(r.papel, o.rel, 'SELECT')     end as sel,
         case when o.rel is not null then has_table_privilege(r.papel, o.rel, 'INSERT')     end as ins,
         case when o.rel is not null then has_table_privilege(r.papel, o.rel, 'UPDATE')     end as upd,
         case when o.rel is not null then has_table_privilege(r.papel, o.rel, 'DELETE')     end as del,
         case when o.rel is not null then has_table_privilege(r.papel, o.rel, 'TRUNCATE')   end as trunc,
         case when o.rel is not null then has_table_privilege(r.papel, o.rel, 'REFERENCES') end as refs,
         case when o.rel is not null then has_table_privilege(r.papel, o.rel, 'TRIGGER')    end as trig
  from (values ('guest_arrival_status'), ('guide_access_logs'), ('service_providers'),
               ('property_providers'), ('reservation_events')) as t(tbl)
  cross join (values ('anon'), ('authenticated'), ('service_role')) as r(papel)
  cross join lateral (select to_regclass(format('public.%I', t.tbl)) as rel) o
) x
"""

Q10_AGG = "coalesce(jsonb_agg(to_jsonb(x) order by x.kind, x.sem_autor), '[]'::jsonb)"
Q10_CORPO = """  from (
    select kind, (actor_id is null) as sem_autor, count(*) as eventos, max(created_at) as ultimo
    from public.reservation_events
    where created_at >= now() - interval '30 days'
    group by 1, 2
  ) x"""
Q10B_AGG = "coalesce(jsonb_agg(to_jsonb(x) order by x.eventos desc, x.kind), '[]'::jsonb)"
Q10B_CORPO = """  from (
    select e.kind,
           e.detail ->> 'side' as lado,
           e.detail ->> 'from' as de,
           e.detail ->> 'to'   as para,
           case when am.member_user_id is null then 'nao_e_membro_da_conta'
                when am.status <> 'active'    then 'membro_inativo'
                else 'membro_ativo_sem_operation_edit' end as categoria_ator,
           coalesce(mp.granted, false) as tem_linha_concedida,
           count(*) as eventos,
           count(distinct e.actor_id) as atores_distintos,
           count(distinct e.property_id) as imoveis_distintos,
           max(e.created_at) as ultimo
    from public.reservation_events e
    join public.properties p on p.id = e.property_id
    left join public.account_members am
           on am.owner_id = p.owner_id and am.member_user_id = e.actor_id
    left join public.account_member_permissions mp
           on mp.owner_id = p.owner_id and mp.member_user_id = e.actor_id
          and mp.permission = 'operation_edit'
    where e.created_at >= now() - interval '30 days'
      and e.actor_id is not null
      and e.actor_id <> p.owner_id
      and not (coalesce(am.status::text, '') = 'active' and coalesce(mp.granted, false))
    group by 1, 2, 3, 4, 5, 6
  ) x"""

SUBST = {
    1: [(Q3_ANTES, Q3_DEPOIS)],
    3: [("         " + Q10_AGG + " as resultado\n" + Q10_CORPO + "\n",
         "         " + _dinamica(Q10_AGG, Q10_CORPO) + " as resultado\n"),
        ("         " + Q10B_AGG + "\n" + Q10B_CORPO + "\n",
         "         " + _dinamica(Q10B_AGG, Q10B_CORPO) + "\n")],
}


def aplica(texto, n):
    for antes, depois in SUBST.get(n, []):
        if texto.count(antes) != 1:
            raise ValueError(f'bloco{n}: trecho da revisão 9 não encontrado exatamente uma vez')
        texto = texto.replace(antes, depois)
    return texto


if __name__ == '__main__':
    sys.stdout.write(aplica(open(sys.argv[1], encoding='utf-8').read(), int(sys.argv[2])))


def reverte(texto, n):
    """Inverso de aplica(): devolve o texto da revisão 9 (usado pelos testes para provar a derivação)."""
    for antes, depois in reversed(SUBST.get(n, [])):
        if texto.count(depois) != 1:
            raise ValueError(f'bloco{n}: trecho da revisão 9.1 não encontrado exatamente uma vez')
        texto = texto.replace(depois, antes)
    return texto

-- ---------------------------------------------------------------------------
-- REPARO RETROATIVO: CONSISTÊNCIA ENTRE O CACHE ARI E A FILA DA CHANNEX
--
-- Causa-raiz (corrigida em `src/lib/channex-ari.server.ts` na mesma entrega):
-- `applyCalendarChanges` gravava o cache local `channex_ari_calendar` com
-- `upsert` ANTES de garantir a inserção na fila `channex_ari_outbox`. Pedido
-- interrompido entre as duas operações = cache dizendo `availability = 0` sem
-- nenhum evento na fila; nas tentativas seguintes `cur.availability !== v` dava
-- FALSO, a outbox era ignorada e o canal (Airbnb) seguia com a data ABERTA.
--
-- Regra permanente do titular (02/12/2026): correção de regra de negócio vem
-- sempre com o reparo retroativo e idempotente de TODAS as linhas históricas
-- afetadas. É o que esta migration faz, em duas partes, numa única instrução:
--   A) reconciliação geral — toda noite futura cujo valor do cache não tem
--      evento correspondente na fila volta para a fila;
--   B) reconciliação forçada do caso relatado (Casa Charmosa Próx. a Avenida
--      das Cataratas, 2026-12-09), mesmo que a linha do cache não exista.
--
-- Idempotente: rodar de novo não enfileira nada, porque as linhas inseridas
-- aqui passam a ser a própria evidência procurada pelos `NOT EXISTS`.
--
-- A transmissão NÃO acontece aqui: as linhas nascem `pending` com
-- `next_attempt_at = now()` e saem pelo caminho oficial único
-- (`flushAriOutbox`, acionado pelo cron de 1 minuto
-- `/api/public/cron/channex-ari-retry`), respeitando o limitador de 20 ARI/min.
-- Datas consecutivas com o mesmo valor são compactadas em UM intervalo, igual
-- ao `toRanges` do código, para não estourar esse limitador.
-- ---------------------------------------------------------------------------

with
-- ─────────────────── A) noites órfãs: cache sem evento na fila ───────────────────
orfas as (
  select c.channex_property_id, c.room_type_id, c.date, c.availability
    from public.channex_ari_calendar c
   where c.availability is not null
     -- Só o futuro importa para disponibilidade. A margem de 1 dia cobre a
     -- diferença entre o `current_date` (UTC) e o dia local de São Paulo.
     and c.date >= current_date - 1
     and not exists (
       select 1
         from public.channex_ari_outbox o
        where o.kind = 'availability'
          and o.room_type_id = c.room_type_id
          and o.status in ('pending', 'sending', 'sent')
          and c.date between o.date_from and o.date_to
          and o.payload ->> 'availability' ~ '^-?[0-9]+$'
          and (o.payload ->> 'availability')::int = c.availability
     )
),
ilhas as (
  select o.*,
         o.date - (row_number() over (partition by o.room_type_id, o.availability order by o.date))::int as ilha
    from orfas o
),
faixas as (
  select channex_property_id,
         room_type_id,
         availability,
         min(date) as date_from,
         max(date) as date_to
    from ilhas
   group by channex_property_id, room_type_id, availability, ilha
),
-- ──── B) alvos da Channex do imóvel do caso relatado, resolvidos ao vivo ────
-- Vínculo de gêmeos (principal + gêmeo) e cadastro do anúncio: a noite fechada
-- entra para TODOS os anúncios do imóvel, como manda a disponibilidade do Modo Full.
alvos_caso as (
  select l.primary_channex_property_id::uuid as channex_property_id, l.primary_room_type_id::uuid as room_type_id
    from public.channex_twin_links l
   where l.property_id = '9a94ad7f-c259-4a66-aedf-c4e87c449d5c'
     and l.status = 'active'
     and l.primary_channex_property_id is not null
     and l.primary_room_type_id is not null
  union
  select l.twin_channex_property_id::uuid, l.twin_room_type_id::uuid
    from public.channex_twin_links l
   where l.property_id = '9a94ad7f-c259-4a66-aedf-c4e87c449d5c'
     and l.status = 'active'
     and l.twin_channex_property_id is not null
     and l.twin_room_type_id is not null
  union
  select r.channex_property_id::uuid, r.channex_room_type_id::uuid
    from public.property_listing_raw_data r
   where r.property_id = '9a94ad7f-c259-4a66-aedf-c4e87c449d5c'
     and r.channex_property_id is not null
     and r.channex_room_type_id is not null
),
forcadas as (
  select a.channex_property_id, a.room_type_id, 0 as availability, date '2026-12-09' as date_from, date '2026-12-09' as date_to
    from alvos_caso a
   where not exists (
     select 1
       from public.channex_ari_outbox o
      where o.kind = 'availability'
        and o.room_type_id = a.room_type_id
        and o.status in ('pending', 'sending', 'sent')
        and date '2026-12-09' between o.date_from and o.date_to
        and o.payload ->> 'availability' ~ '^-?[0-9]+$'
        and (o.payload ->> 'availability')::int = 0
   )
     -- A parte A pode já ter pegado esta noite pelo cache: não duplica.
     and not exists (
       select 1 from faixas f
        where f.room_type_id = a.room_type_id
          and date '2026-12-09' between f.date_from and f.date_to
     )
),
-- Chave de deduplicação IDÊNTICA à do código (`enqueueAri`):
-- `<kind>:<alvo>:<de>:<até>:<campos ordenados>`.
fila as (
  select channex_property_id, room_type_id, availability, date_from, date_to,
         'availability:' || room_type_id::text || ':' || date_from::text || ':' || date_to::text || ':availability' as dedupe_key
    from (select * from faixas union all select * from forcadas) t
),
-- Evento pendente com a MESMA chave (valor velho ainda na fila) sai de cena,
-- igual ao que `enqueueAri` faz: a fila nunca fica com dois pendentes iguais.
-- CTE que altera dados roda sempre por inteiro, mesmo sem ser lida pela consulta.
superseded as (
  update public.channex_ari_outbox o
     set status = 'superseded'
   where o.status = 'pending'
     and o.dedupe_key in (select dedupe_key from fila)
  returning o.id
)
insert into public.channex_ari_outbox (
  kind, channex_property_id, room_type_id, date_from, date_to, payload, dedupe_key, source, status, next_attempt_at
)
select 'availability',
       f.channex_property_id,
       f.room_type_id,
       f.date_from,
       f.date_to,
       jsonb_build_object('availability', f.availability),
       f.dedupe_key,
       'ari_consistency_repair',
       'pending',
       now()
  from fila f;

do $$
declare n integer;
begin
  select count(*) into n
    from public.channex_ari_outbox
   where source = 'ari_consistency_repair' and status = 'pending';
  raise notice '[ari-repair] % evento(s) de disponibilidade na fila; o cron de 1 minuto transmite via flushAriOutbox.', n;
end $$;

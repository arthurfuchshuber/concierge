-- ---------------------------------------------------------------------------
-- REPARO RETROATIVO: NOITES ÓRFÃS ENTRE O CACHE ARI E A FILA DA CHANNEX
--
-- Causa-raiz (já corrigida em `src/lib/channex-ari.server.ts` pelo PR #282): o
-- cache `channex_ari_calendar` era gravado ANTES da fila `channex_ari_outbox`.
-- Uma requisição interrompida entre os dois deixava o cache com
-- `availability = 0` sem nada na fila; dali em diante `cur.availability !== v`
-- dava falso, a outbox era ignorada e a data seguia ABERTA no Airbnb.
--
-- O PR #282 conserta o fluxo daqui para a frente (fila antes do cache) e faz a
-- reconciliação reenviar a data cujo último valor levado pela fila divirja do
-- desejado. Esta migration é a outra metade, exigida pela regra permanente do
-- titular (02/12/2026): o reparo retroativo e idempotente de TODAS as linhas
-- históricas já afetadas, sem esperar a próxima passada de `real_availability`.
--
--   A) toda noite FUTURA cujo valor do cache não tem entrega comprovada na fila
--      volta para a fila;
--   B) reconciliação FORÇADA do caso relatado na diretiva (Casa Charmosa Próx. a
--      Avenida das Cataratas, 2026-12-09, `availability = 0`), mesmo que a linha
--      do cache não exista.
--
-- A evidência de entrega segue EXATAMENTE a regra do código
-- (`lastQueuedAvailabilityByDate`): vale a linha MAIS NOVA que cobre a data, com
-- status `pending`/`sending`/`sent`; uma linha `sending` com mais de 10 minutos
-- foi interrompida no meio do envio e não prova entrega.
--
-- Idempotente: na segunda execução as linhas inseridas aqui são a própria
-- evidência mais nova procurada, e nada é enfileirado de novo.
--
-- A transmissão NÃO acontece aqui: as linhas nascem `pending` com
-- `next_attempt_at = now()` e saem pelo caminho oficial único (`flushAriOutbox`,
-- acionado pelo cron de 1 minuto `/api/public/cron/channex-ari-retry`),
-- respeitando o limitador de 20 ARI/min. Datas consecutivas com o mesmo valor são
-- compactadas em UM intervalo, como faz o `toRanges` do código.
-- ---------------------------------------------------------------------------

with
-- ───────────── A) noites órfãs: cache sem entrega comprovada na fila ─────────────
orfas as (
  select c.channex_property_id, c.room_type_id, c.date, c.availability
    from public.channex_ari_calendar c
    left join lateral (
      select o.payload, o.status, o.created_at
        from public.channex_ari_outbox o
       where o.kind = 'availability'
         and o.room_type_id = c.room_type_id
         and o.status in ('pending', 'sending', 'sent')
         and c.date between o.date_from and o.date_to
       order by o.created_at desc
       limit 1
    ) ultima on true
   where c.availability is not null
     -- Só o futuro importa para disponibilidade. A margem de 1 dia cobre a
     -- diferença entre o `current_date` (UTC) e o dia local de São Paulo.
     and c.date >= current_date - 1
     and (
       ultima.payload is null
       or (ultima.status = 'sending' and ultima.created_at < now() - interval '10 minutes')
       or ultima.payload ->> 'availability' is null
       or ultima.payload ->> 'availability' !~ '^-?[0-9]+$'
       or (ultima.payload ->> 'availability')::int <> c.availability
     )
),
ilhas as (
  select o.*,
         o.date - (row_number() over (partition by o.room_type_id, o.availability order by o.date))::int as ilha
    from orfas o
),
faixas as (
  select channex_property_id, room_type_id, availability, min(date) as date_from, max(date) as date_to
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
     -- Já entregue (ou na fila) com o valor desejado pela linha MAIS NOVA que cobre a data.
     select 1
       from public.channex_ari_outbox o
      where o.kind = 'availability'
        and o.room_type_id = a.room_type_id
        and o.status in ('pending', 'sending', 'sent')
        and date '2026-12-09' between o.date_from and o.date_to
        and o.payload ->> 'availability' ~ '^-?[0-9]+$'
        and (o.payload ->> 'availability')::int = 0
        and not (o.status = 'sending' and o.created_at < now() - interval '10 minutes')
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
-- Evento pendente com a MESMA chave (valor velho esperando na fila) sai de cena,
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

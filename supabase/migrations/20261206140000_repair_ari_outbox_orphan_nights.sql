-- ---------------------------------------------------------------------------
-- REPARO RETROATIVO: NOITES ÓRFÃS ENTRE O CACHE ARI E A FILA DA CHANNEX
--
-- Causa-raiz (já corrigida em `src/lib/channex-ari.server.ts` pelo PR #282): o
-- cache `channex_ari_calendar` era gravado ANTES da fila `channex_ari_outbox`.
-- Uma requisição interrompida entre os dois deixava o cache com
-- `availability = 0` sem nada na fila; dali em diante `cur.availability !== v`
-- dava falso, a outbox era ignorada e a data seguia ABERTA no Airbnb.
--
-- REVISÃO DE 06/12/2026 (diretiva complementar do titular):
--   * Removida a antiga parte B, que forçava `availability = 0` em 2026-12-09 da
--     Casa Charmosa: esse dia foi LIBERADO no ConciergeIA e deve ficar livre.
--   * A parte A deixa de confiar no valor do cache e passa a derivar a noite do
--     ESTADO REAL das reservas no banco. O cache pode estar velho exatamente no
--     caso que motivou a revisão: o bloqueio foi liberado, mas a 2ª chamada do
--     celular se perdeu e o cache ficou com o 0 antigo. Reenviar esse 0 fecharia
--     uma data livre. Por isso só volta para a fila a noite órfã cujo cache diz
--     FECHADA (0) E que o banco confirma ocupada: reserva ativa ou bloqueio manual
--     vivo do imóvel cobrindo a noite (mesmo critério de `activeBookingNights`).
--     Reabrir noites não é feito aqui: a disponibilidade livre depende também da
--     janela do anúncio e das reservas que só existem na Channex, que o SQL não
--     enxerga. Isso fica com a reconciliação do código (`real_availability`), que
--     desde o PR #282 reenvia toda data cuja fila diverge do desejado e, desde a
--     diretiva complementar, roda na própria chamada de criar/alterar/liberar.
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
-- Imóvel do ConciergeIA dono de cada unidade da Channex (principal, gêmeo e anúncio importado).
unidade_imovel as (
  select l.property_id, l.primary_room_type_id::uuid as room_type_id
    from public.channex_twin_links l
   where l.status = 'active' and l.primary_room_type_id is not null
  union
  select l.property_id, l.twin_room_type_id::uuid
    from public.channex_twin_links l
   where l.status = 'active' and l.twin_room_type_id is not null
  union
  select r.property_id, r.channex_room_type_id::uuid
    from public.property_listing_raw_data r
   where r.property_id is not null and r.channex_room_type_id is not null
),
-- ───────────── A) noites órfãs fechadas no cache, sem entrega comprovada na fila ─────────────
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
   where c.availability = 0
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
     -- Estado REAL: o banco confirma a noite ocupada no imóvel dono da unidade.
     and exists (
       select 1
         from unidade_imovel u
         join public.property_reservations pr on pr.property_id = u.property_id
        where u.room_type_id = c.room_type_id
          and pr.checkin_date <= c.date
          and pr.checkout_date > c.date
          and lower(coalesce(pr.status, '')) not like '%cancel%'
          -- Histórico do Airbnb (antigo iCal): só reserva confirmada de hóspede conta.
          and not (pr.source = 'airbnb' and lower(coalesce(pr.status, '')) <> 'confirmed')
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
-- Chave de deduplicação IDÊNTICA à do código (`enqueueAri`):
-- `<kind>:<alvo>:<de>:<até>:<campos ordenados>`.
fila as (
  select channex_property_id, room_type_id, availability, date_from, date_to,
         'availability:' || room_type_id::text || ':' || date_from::text || ':' || date_to::text || ':availability' as dedupe_key
    from faixas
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

-- =====================================================================================================
-- VISÕES POR ANÚNCIO (26/12/2026, regra do titular: o que é do anúncio aparece no anúncio; gêmeos só se unem no
-- total do proprietário)
--
--   1) channel_reservation_listing (visão)  mesma resposta de antes, calculada uma vez por consulta em vez de uma vez
--      por reserva (em produção: de 42 s para 0,2 s, com o mesmo resultado nas 726 reservas);
--   2) reservation_listings (função)  em qual anúncio foi feita cada reserva das casas com gêmeo, só para quem já pode
--      ver o imóvel. Não devolve valor, hóspede nem código;
--   3) channex_twin_links.airbnb_rating  a nota do Airbnb do anúncio gêmeo, que hoje não é guardada em lugar nenhum.
--
-- O QUE NÃO MUDA: nenhuma reserva, valor, repasse, nota do anúncio principal ou regra de cálculo é alterada.
-- Depende de 20261226180000_extrato_dos_canais.sql. Pode rodar de novo. Um único comando: ou tudo entra, ou nada muda.
-- =====================================================================================================
do $mig$
begin

-- Ordem da prova: a marca do canal na própria reserva; o nome do anúncio no extrato, pelo código; o único anúncio da
-- casa, quando ela não tem gêmeo. Sem prova: `listing_id` nulo e basis 'none'.
create or replace view public.channel_reservation_listing with (security_invoker = true) as
with codes as materialized (
  select account_owner_id, confirmation_code, property_id, reservation_id
    from public.channel_statement_reservations where reservation_id is not null
), titles as materialized (
  select account_owner_id, channel, listing_key, property_id, listing_id
    from public.channel_statement_listing_map where property_id is not null and listing_id is not null
), st as (
  select c.reservation_id, case when count(distinct m.listing_id) = 1 then max(m.listing_id) end as listing_id
    from codes c
    join public.channel_statement_entries e on e.account_owner_id = c.account_owner_id and e.confirmation_code = c.confirmation_code
    join titles m on m.account_owner_id = e.account_owner_id and m.channel = e.channel and m.property_id = c.property_id
     and m.listing_key = public.channel_statement_listing_key(e.listing_title)
   group by c.reservation_id
), ads as (
  select k.property_id, t.listing_id, t.room, t.cx
    from public.channex_twin_links k
   cross join lateral (values (k.twin_listing_id, k.twin_room_type_id, k.twin_channex_property_id),
                              (k.primary_listing_id, k.primary_room_type_id, k.primary_channex_property_id)) as t(listing_id, room, cx)
   where k.status = 'active'
), marks as (
  -- Só vale a marca mais forte encontrada. Marcas de mesma força apontando anúncios diferentes não provam nada: a reserva
  -- fica sem anúncio (não vira escolha pelo identificador, nem passa para uma prova mais fraca).
  select z.reservation_id, case when count(distinct z.listing_id) = 1 then max(z.listing_id) end as listing_id
    from (
      select y.*, rank() over (partition by y.reservation_id order by y.strength) as pos
        from (
          select r.id as reservation_id, x.listing_id,
                 case when (x.listing_id in (b.a->'meta'->>'listing_id', b.a->>'ota_listing_id', r.ota_reservation->>'listing_id')) is true then 1
                      when (x.room = b.a#>>'{rooms,0,room_type_id}') is true then 2
                      when (x.cx = b.a->>'property_id') is true then 3 end as strength
            from public.property_reservations r
           cross join lateral (select case when jsonb_typeof(r.raw_payload->'attributes') = 'object' then r.raw_payload->'attributes' else r.raw_payload end as a) b
            join ads x on x.property_id = r.property_id
           where r.source <> 'manual'
        ) y
       where y.strength is not null
    ) z
   where z.pos = 1
   group by z.reservation_id
), only_one as (
  select l.property_id, max(l.airbnb_listing_id) as listing_id
    from public.property_listing_raw_data l
   where not exists (select 1 from public.channex_twin_links k where k.property_id = l.property_id and k.status = 'active')
   group by l.property_id having count(distinct l.airbnb_listing_id) = 1
)
select r.id as reservation_id, r.property_id, p.owner_id as account_owner_id,
       case when o.reservation_id is not null then o.listing_id else coalesce(s.listing_id, u.listing_id) end as listing_id,
       case when o.listing_id is not null then 'channel' when o.reservation_id is not null then 'none' when s.listing_id is not null then 'statement'
            when u.listing_id is not null then 'single' else 'none' end as basis
  from public.property_reservations r
  join public.properties p on p.id = r.property_id
  left join marks o on o.reservation_id = r.id
  left join st s on s.reservation_id = r.id
  left join only_one u on u.property_id = r.property_id
 where r.source <> 'manual';

create or replace function public.reservation_listings(p_property_ids uuid[], p_from date, p_to date)
returns table (reservation_id uuid, property_id uuid, listing_id text, listing_title text, is_twin boolean)
language sql stable security definer set search_path = public, pg_temp
as $fn$
  with houses as (
    select distinct k.property_id from public.channex_twin_links k
     where k.status = 'active' and k.property_id = any(p_property_ids)
       and public.user_can_access_property(auth.uid(), k.property_id)
  )
  select l.reservation_id, l.property_id, l.listing_id, coalesce(t.twin_title, m.primary_title), t.twin_listing_id is not null
    from public.channel_reservation_listing l
    join houses h on h.property_id = l.property_id
    join public.property_reservations r on r.id = l.reservation_id and r.checkin_date between p_from and p_to
    left join public.channex_twin_links t on t.twin_listing_id = l.listing_id and t.property_id = l.property_id and t.status = 'active'
    left join lateral (
      select k.primary_title from public.channex_twin_links k
       where k.primary_listing_id = l.listing_id and k.property_id = l.property_id and k.status = 'active' limit 1
    ) m on true
$fn$;
revoke all on function public.reservation_listings(uuid[], date, date) from public, anon;
grant execute on function public.reservation_listings(uuid[], date, date) to authenticated, service_role;

alter table public.channex_twin_links add column if not exists airbnb_rating numeric(3,2)
  check (airbnb_rating between 0 and 5);
comment on column public.channex_twin_links.airbnb_rating is
  'Nota do Airbnb do anúncio gêmeo. A do anúncio principal continua em properties.airbnb_rating.';

revoke all on public.channel_reservation_listing from public, anon, authenticated;
grant select on public.channel_reservation_listing to service_role;

end
$mig$;

-- Reparo retroativo (02/12/2026): desde 16/11/2026 a Channex mascara `notes` ("***") e o extrator
-- gravava limpeza/diária-base/co-anfitrião nulos e o líquido do anfitrião sem descontar o
-- co-anfitrião. Recalcula do payload estruturado, com a MESMA regra de `richReservationFields`:
--   limpeza = rooms[].services "Cleaning Fee"; co-anfitrião = meta.cohost_payout;
--   diária-base = soma de rooms[].days + taxa do canal (ota_commission) — conferido contra as
--   notes das reservas anteriores ao mascaramento; líquido do anfitrião = amount − co-anfitrião.
-- Idempotente: rodar de novo produz o mesmo resultado. Já aplicado em produção em 02/12/2026 (38 reservas).
with calc as (
 select r.id,
  (select sum(coalesce(nullif(s->>'total_price','')::numeric, nullif(s->>'price_per_unit','')::numeric))
     from jsonb_array_elements(coalesce(r.raw_payload->'rooms','[]')) rm, jsonb_array_elements(coalesce(rm->'services','[]')) s
     where lower(s->>'type')='cleaning fee' or lower(s->>'name')='cleaning fee') c_clean,
  nullif(r.raw_payload->'meta'->>'cohost_payout','')::numeric c_cohost,
  (select sum(d.value::numeric) from jsonb_array_elements(coalesce(r.raw_payload->'rooms','[]')) rm,
     jsonb_each_text(case when jsonb_typeof(rm->'days')='object' then rm->'days' else '{}'::jsonb end) d) c_days,
  nullif(r.raw_payload->>'ota_commission','')::numeric c_comm
 from public.property_reservations r
 where r.source='channex' and r.raw_payload is not null and r.raw_payload->>'notes'='***')
update public.property_reservations p set
  cleaning_fee = coalesce(round(c.c_clean,2), p.cleaning_fee),
  cohost_payout = round(c.c_cohost,2),
  channel_host_fee = coalesce(p.channel_host_fee, round(c.c_comm,2)),
  listing_base_price = case when c.c_days is not null then round(c.c_days + coalesce(p.channel_host_fee, c.c_comm, 0),2) else p.listing_base_price end,
  net_total = case when p.amount > 0 then round(p.amount,2) else p.net_total end,
  host_net_payout = case when p.amount > 0 then round(greatest(0, p.amount - coalesce(c.c_cohost,0)),2) else p.host_net_payout end,
  financial_breakdown = jsonb_strip_nulls(jsonb_build_object(
    'Listing Base Price', case when c.c_days is not null then round(c.c_days + coalesce(p.channel_host_fee, c.c_comm, 0),2) end,
    'Cleaning Fee', round(c.c_clean,2),
    'Listing Cancellation Host Fee', coalesce(p.channel_host_fee, round(c.c_comm,2)),
    'Listing Cancellation Payout', case when p.amount > 0 then round(p.amount,2) end,
    'Cohost Payout', round(c.c_cohost,2))),
  updated_at = now()
from calc c where c.id = p.id;

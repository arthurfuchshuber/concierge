-- Reparo retroativo (16/12/2026, regra do titular): Repasse Líquido Total = anfitrião + coanfitrião.
-- Depois que o Airbnb notifica o repasse bancário (meta.paid_out_amount / meta.payout_notification), a Channex troca
-- `amount` e `rooms[].days` pela parte SÓ do anfitrião e mantém meta.cohost_payout à parte. O extrator antigo gravava
-- net_total = só o anfitrião e descontava o coanfitrião de novo em host_net_payout. Mesma regra de `richReservationFields`:
--   amount é só do anfitrião quando cohost > 0, amount > 0 e
--     (a) notes "Listing Cancellation Payout" ≈ amount + cohost, ou
--     (b) meta.paid_out_amount ≈ amount e (sem payout nas notes ou payout das notes > amount);
--   net_total = payout das notes, senão amount + cohost; host_net_payout = amount;
--   listing_base_price = "Listing Base Price" das notes, senão soma de rooms[].days + comissão + cohost.
-- Idempotente: tudo é recalculado do raw_payload (nunca da coluna já gravada); rodar de novo dá o mesmo resultado.
with src as (
  select r.id,
    r.raw_payload->>'notes' as notes,
    nullif(r.raw_payload->>'amount','')::numeric as amt,
    nullif(r.raw_payload->'meta'->>'cohost_payout','')::numeric as cohost,
    nullif(r.raw_payload->'meta'->>'paid_out_amount','')::numeric as paid_out,
    nullif(r.raw_payload->>'ota_commission','')::numeric as comm,
    (select sum(d.value::numeric) from jsonb_array_elements(coalesce(r.raw_payload->'rooms','[]')) rm,
       jsonb_each_text(case when jsonb_typeof(rm->'days')='object' then rm->'days' else '{}'::jsonb end) d) as days_sum
  from public.property_reservations r
  where r.source = 'channex' and r.raw_payload is not null
), parsed as (
  select s.*,
    nullif(substring(s.notes from 'Listing Cancellation Payout:\s*([0-9.]+)'),'')::numeric as notes_payout,
    nullif(substring(s.notes from 'Listing Base Price:\s*([0-9.]+)'),'')::numeric as notes_base
  from src s
), alvo as (
  select p.* from parsed p
  where p.cohost > 0 and p.amt > 0
    and ((p.notes_payout is not null and abs(p.notes_payout - (p.amt + p.cohost)) < 0.05)
      or (p.paid_out is not null and abs(p.paid_out - p.amt) < 0.05
          and (p.notes_payout is null or p.notes_payout > p.amt)))
)
update public.property_reservations pr set
  net_total = round(coalesce(a.notes_payout, a.amt + a.cohost), 2),
  host_net_payout = round(a.amt, 2),
  cohost_payout = round(a.cohost, 2),
  listing_base_price = coalesce(round(a.notes_base, 2),
    case when a.days_sum is not null then round(a.days_sum + coalesce(pr.channel_host_fee, a.comm, 0) + a.cohost, 2) end,
    pr.listing_base_price),
  financial_breakdown = case
    when pr.financial_breakdown ? 'Listing Cancellation Payout' and a.notes_payout is null
      then jsonb_set(pr.financial_breakdown, '{Listing Cancellation Payout}', to_jsonb(round(a.amt + a.cohost, 2)))
    else pr.financial_breakdown end,
  updated_at = now()
from alvo a
where a.id = pr.id
  and (pr.net_total is distinct from round(coalesce(a.notes_payout, a.amt + a.cohost), 2)
    or pr.host_net_payout is distinct from round(a.amt, 2));

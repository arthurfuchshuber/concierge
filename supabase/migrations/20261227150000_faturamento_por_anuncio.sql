-- =====================================================================================================
-- FATURAMENTO POR ANÚNCIO, UMA FONTE SÓ (27/12/2026, pedido do titular: "não tem que ter dois caminhos diferentes para a
-- mesma informação")
--
-- Cria UMA função de leitura, `listing_earnings`, usada pelo Assistente e pela API. Ela lê o extrato dos canais:
--   received    o que o canal pagou, pelo DIA DO PAGAMENTO, como na página de Ganhos: inclui cancelada com valor retido,
--               danos, devoluções, ajustes e taxas;
--   to_confirm  pagamento avisado pelo canal que ainda não veio no arquivo;
--   scheduled   reserva confirmada que o canal ainda não pagou, pelo dia do check-in (previsão, nunca somada ao recebido);
--   unrecorded  reserva confirmada com check-in há mais de 7 dias e nenhuma linha no extrato: o canal já devia ter pago, então
--               falta importar o arquivo do período. Não é recebido nem "a receber". (7 dias = maior espera vista no Airbnb.)
--
-- Valores: net = o que o canal pagou pelo anúncio (anfitrião + coanfitrião); channel_fee = comissão do canal (já fora do
-- net; bruto = net + channel_fee); cleaning_fee = taxa de limpeza incluída no net; host + cohost = net; extras = parte do
-- net que não é a própria reserva (danos, devoluções, ajustes, taxas).
--
-- A cota do coanfitrião aparece duas vezes no extrato (sai do anfitrião e entra no coanfitrião): aqui ela só divide o net,
-- nunca soma de novo nem faz falta quando o arquivo do coanfitrião não foi importado. No caso contrário, só com o arquivo do
-- coanfitrião, a parte do anfitrião é DESCONHECIDA (não zero): a reserva vem em host_unknown e o total está incompleto.
--
-- codes = reservas da linha. A mesma reserva pode ser paga em dois meses: quem soma linhas conta cada código uma vez.
--
-- O QUE NÃO MUDA: nenhuma tabela, reserva, valor ou linha do extrato. Só cria a função. Pode rodar de novo.
-- Depende de 20261226180000 e 20261226200000 (já aplicadas).
-- =====================================================================================================
create or replace function public.listing_earnings(p_property_ids uuid[], p_from date, p_to date)
returns jsonb language sql stable security definer set search_path = public, pg_temp
as $fn$
with houses as materialized (
  -- Mesma porta das telas: quem vê o imóvel E tem permissão financeira na conta dele. O servidor já filtra antes.
  select p.id as property_id, p.owner_id
    from public.properties p
   where p.id = any(p_property_ids)
     and (coalesce(auth.role(), '') = 'service_role'
          or (public.user_can_access_property(auth.uid(), p.id)
              and public.has_member_permission(auth.uid(), p.owner_id, 'financial_view'::public.member_permission)))
), st as materialized (
  select s.*, coalesce(s.confirmation_code, s.id::text) as code
    from public.channel_statement s
    join houses h on h.property_id = s.property_id and h.owner_id = s.account_owner_id
   where s.counted
), hosts as (
  -- Perfil do anfitrião de cada reserva: o que recebeu a linha da reserva.
  select distinct channel, code, profile_key from st where entry_type = 'reservation'
), paid as (
  select s.channel, s.property_id, s.listing_id, s.listing_title, s.reservation_id, s.entry_date as day, s.code, s.currency,
         case when s.source = 'notice' then 'to_confirm' else 'received' end as state,
         s.entry_type,
         case when s.entry_type = 'cohost_share' and (mine.code is not null or other.code is not null) then 0 else s.amount end as net,
         case when s.entry_type <> 'cohost_share' then 0
              when mine.code is not null then -s.amount
              when other.code is not null then 0
              else s.amount end as cohost,
         s.entry_type = 'cohost_share' and mine.code is null and other.code is null as host_unknown,
         case when s.entry_type = 'reservation' then coalesce(s.service_fee, case when s.source = 'notice' then r.ota_commission end, 0) else 0 end as channel_fee,
         case when s.entry_type = 'reservation' then coalesce(s.cleaning_fee, case when s.source = 'notice' then r.cleaning_fee end, 0) else 0 end as cleaning_fee
    from st s
    left join hosts mine on mine.channel = s.channel and mine.code = s.code and mine.profile_key = s.profile_key
    left join lateral (select o.code from hosts o where o.channel = s.channel and o.code = s.code limit 1) other on true
    left join public.property_reservations r on r.id = s.reservation_id
), got as (
  select reservation_id, sum(net) filter (where entry_type = 'reservation') as net
    from paid where entry_type in ('reservation', 'cohost_share') and reservation_id is not null group by 1
), due as (
  -- Falta receber: a reserva inteira, ou o resto dela enquanto o hóspede não saiu (estadia longa é paga em partes).
  select case when coalesce(r.ota_name, '') ilike '%airbnb%' or r.ota_name is null then 'airbnb' else lower(r.ota_name) end as channel,
         r.id as reservation_id, r.property_id, r.checkin_date as day, r.id::text as code, coalesce(nullif(r.currency, ''), 'BRL') as currency,
         r.net_total - coalesce(g.net, 0) as net, (r.net_total - coalesce(g.net, 0)) / r.net_total as part,
         coalesce(r.cohost_payout, r.cohost_payout_estimate, 0) as cohost, r.cohost_payout is null as split_estimated,
         case when g.reservation_id is null and r.checkin_date < (now() at time zone 'America/Sao_Paulo')::date - 7
              then 'unrecorded' else 'scheduled' end as state,
         coalesce(r.ota_commission, 0) as channel_fee, coalesce(r.cleaning_fee, 0) as cleaning_fee
    from public.property_reservations r
    join houses h on h.property_id = r.property_id
    left join got g on g.reservation_id = r.id
   where r.status = 'confirmed' and r.source <> 'manual' and r.net_total > 0
     and (g.reservation_id is null or (r.net_total - g.net > 0.05 and r.checkout_date >= (now() at time zone 'America/Sao_Paulo')::date))
), lines as (
  select channel, property_id, listing_id, listing_title, reservation_id, day, code, currency, state, entry_type in ('reservation', 'cohost_share') as is_booking,
         net, cohost, channel_fee, cleaning_fee, false as split_estimated, host_unknown
    from paid
  union all
  select channel, property_id, null, null, reservation_id, day, code, currency, state, true,
         net, round(cohost * part, 2), round(channel_fee * part, 2), round(cleaning_fee * part, 2), split_estimated, false
    from due
), only_one as (
  select l.property_id, max(l.airbnb_listing_id) as listing_id
    from public.property_listing_raw_data l
    join houses h on h.property_id = l.property_id
   where l.airbnb_listing_id is not null
     and not exists (select 1 from public.channex_twin_links k where k.property_id = l.property_id and k.status = 'active')
   group by l.property_id having count(distinct l.airbnb_listing_id) = 1
), named as (
  -- O anúncio da linha; se o nome dela não prova, o anúncio da reserva; por fim, o único anúncio da casa sem gêmeo.
  select l.*, coalesce(l.listing_id, b.listing_id, u.listing_id) as ad
    from lines l
    left join public.channel_reservation_listing b on b.reservation_id = l.reservation_id and l.listing_id is null
    left join only_one u on u.property_id = l.property_id
   where l.day between p_from and p_to
), grouped as (
  select n.channel, n.property_id, n.ad as listing_id, case when n.ad is null then max(n.listing_title) end as loose_title,
         date_trunc('month', n.day)::date as month, n.state, n.currency,
         coalesce(jsonb_agg(distinct n.code) filter (where n.is_booking), '[]'::jsonb) as codes,
         coalesce(jsonb_agg(distinct n.code) filter (where n.host_unknown), '[]'::jsonb) as host_unknown,
         sum(n.net) as net, sum(n.net - n.cohost) as host, sum(n.cohost) as cohost,
         sum(n.channel_fee) as channel_fee, sum(n.cleaning_fee) as cleaning_fee,
         coalesce(sum(n.net) filter (where not n.is_booking), 0) as extras,
         count(distinct n.code) filter (where n.split_estimated) as estimated_splits
    from named n
   group by n.channel, n.property_id, n.ad, case when n.ad is null then public.channel_statement_listing_key(n.listing_title) end,
            date_trunc('month', n.day), n.state, n.currency
)
select jsonb_build_object(
  -- Imóvel pedido e não liberado: quem lê diz que faltou permissão, nunca "faturamento zero".
  'denied', (select coalesce(jsonb_agg(i), '[]'::jsonb) from unnest(p_property_ids) i where i not in (select property_id from houses)),
  'rows', coalesce(jsonb_agg(jsonb_build_object(
         'channel', g.channel,
         'property_id', g.property_id,
         'listing_id', g.listing_id,
         'listing_title', coalesce(t.twin_title, m.primary_title, c.title, g.loose_title),
         'is_twin', t.twin_title is not null,
         'month', to_char(g.month, 'YYYY-MM'),
         'state', g.state, 'currency', g.currency, 'codes', g.codes, 'host_unknown', g.host_unknown,
         'net', g.net, 'host', g.host, 'cohost', g.cohost, 'channel_fee', g.channel_fee, 'cleaning_fee', g.cleaning_fee,
         'extras', g.extras, 'estimated_splits', g.estimated_splits)
       order by g.month, g.channel, g.property_id, g.listing_id, g.loose_title, g.state, g.currency), '[]'::jsonb))
  from grouped g
  left join lateral (select k.twin_title from public.channex_twin_links k
                      where k.twin_listing_id = g.listing_id and k.property_id = g.property_id and k.status = 'active' limit 1) t on true
  left join lateral (select k.primary_title from public.channex_twin_links k
                      where k.primary_listing_id = g.listing_id and k.property_id = g.property_id and k.status = 'active' limit 1) m on true
  left join lateral (select nullif(btrim(regexp_replace(x.payload->>'title', '^.* · ', '')), '') as title from public.channex_raw_records x
                      where x.entity_type = 'channel_listing' and x.channex_id = g.listing_id limit 1) c on true
$fn$;
revoke all on function public.listing_earnings(uuid[], date, date) from public, anon;
grant execute on function public.listing_earnings(uuid[], date, date) to authenticated, service_role;
comment on function public.listing_earnings(uuid[], date, date) is
  'Fonte única do faturamento por anúncio (extrato dos canais). Usada pelo Assistente e pela API; não somar reservas em outro lugar.';

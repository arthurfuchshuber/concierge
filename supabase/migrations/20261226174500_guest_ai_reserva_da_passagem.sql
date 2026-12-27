-- Passagem entre os dois modelos na IA do hóspede (26/12/2026): reserva de custo ATÔMICA, feita uma vez por geração,
-- antes de o caso ir ao outro modelo. Sem ela (ou recusada), a IA conclui no modelo em que está: nunca fica sem resposta.
--   1. `guest_ai_turns.handoff_ceiling_usd`: teto em dólar desta geração depois da passagem autorizada (vazio = nunca passou).
--   2. `guest_ai_budget_state`: a MESMA regra de sempre; a única diferença é que uma geração em curso com passagem
--      autorizada reserva o que ainda pode gastar, e não só US$ 0,15. Sem passagem, o resultado é idêntico.
--   3. `guest_ai_reserve_handoff`: confere o teto da geração, o da conversa no dia, o do anúncio e o da conta.
-- Nenhum valor já configurado muda. Pode ser aplicada de novo sem efeito.
begin;

alter table public.guest_ai_turns add column if not exists handoff_ceiling_usd numeric
  check (handoff_ceiling_usd is null or (handoff_ceiling_usd > 0 and handoff_ceiling_usd <= 2));

create or replace function public.guest_ai_budget_state(
  p_tenant_id uuid, p_property_id uuid, p_daily_cost_limit_usd numeric, p_reserve numeric)
returns table (unit numeric, account_cap numeric, account_spent numeric, listing_spent numeric)
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
declare
  v_day_start timestamptz;
  v_unit numeric;
  v_account_cap numeric;
  v_account_spent numeric;
  v_listing_spent numeric;
begin
  v_day_start := (date_trunc('day', now() at time zone 'UTC')) at time zone 'UTC';
  select coalesce(
           (select max(l.ai_daily_cost_limit_usd) from public.property_listing_raw_data l where l.property_id = p_property_id),
           p_daily_cost_limit_usd)
    into v_unit;
  select coalesce(sum(coalesce(x.lim, p_daily_cost_limit_usd)), 0)
    into v_account_cap
    from (select l.property_id, max(l.ai_daily_cost_limit_usd) as lim
            from public.property_listing_raw_data l
            join public.properties p on p.id = l.property_id
           where p.owner_id = p_tenant_id and l.airbnb_ai_enabled
           group by l.property_id) x;
  v_account_cap := greatest(v_account_cap, v_unit);

  with turns as (
    select t.id, t.property_id, t.state, t.outcome_code, t.gateway_cost_usd, t.handoff_ceiling_usd
      from public.guest_ai_turns t
     where t.tenant_id = p_tenant_id and t.generation_started_at >= v_day_start
  ), att as (
    select o.id, o.property_id, o.turn_id, o.reserved_cost_usd, s.id is not null as settled,
           coalesce(s.calculated_cost_usd, 0)
             + coalesce((select sum(j.calculated_cost_usd) from public.ai_cost_ledger j
                          where j.attempt_id = o.id and j.event = 'adjustment'), 0) as cost
      from public.ai_cost_ledger o
      left join public.ai_cost_ledger s on s.attempt_id = o.id and s.event = 'attempt_settled'
     where o.event = 'attempt_open' and o.budget_domain = 'guest_ai'
       and o.tenant_id = p_tenant_id and o.budget_at >= v_day_start
  ), turn_cost as (
    select a.turn_id, coalesce(sum(a.cost) filter (where a.settled), 0) as settled_cost
      from att a where a.turn_id is not null group by a.turn_id
  ), turn_view as (
    select t.id, t.property_id, tc.turn_id is null as legacy,
           case when tc.turn_id is null then t.gateway_cost_usd else tc.settled_cost end as cost,
           (t.state = 'generating'
            or (t.outcome_code = 'generation_timeout'
                and (case when tc.turn_id is null then t.gateway_cost_usd else tc.settled_cost end) = 0)) as reserved,
           case when t.state = 'generating' then coalesce(t.handoff_ceiling_usd, 0) else 0 end as handoff_ceiling
      from turns t left join turn_cost tc on tc.turn_id = t.id
  ), items as (
    select v.property_id, v.cost as amount from turn_view v where v.legacy
    union all
    -- com a passagem ao outro modelo autorizada, a geração em curso reserva tudo o que ainda pode gastar
    select v.property_id, greatest(p_reserve, v.handoff_ceiling - v.cost) from turn_view v where v.reserved
    union all
    select a.property_id, a.cost from att a where a.settled
    union all
    select a.property_id, coalesce(a.reserved_cost_usd, 0) from att a
     where not a.settled and not exists (select 1 from turn_view v where v.id = a.turn_id and v.reserved)
  )
  select coalesce(sum(i.amount), 0), coalesce(sum(i.amount) filter (where i.property_id = p_property_id), 0)
    into v_account_spent, v_listing_spent
    from items i;

  return query select v_unit, v_account_cap, v_account_spent, v_listing_spent;
end $$;

create or replace function public.guest_ai_reserve_handoff(
  p_suggestion_id uuid, p_attempt integer, p_turn_ceiling_usd numeric, p_conversation_daily_usd numeric,
  p_daily_cost_limit_usd numeric)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  t public.guest_ai_turns;
  v_day_start timestamptz := (date_trunc('day', now() at time zone 'UTC')) at time zone 'UTC';
  v_turn_cost numeric;
  v_conversation_cost numeric;
  v_extra numeric;
  v_state record;
begin
  if p_suggestion_id is null or p_attempt is null
     or p_turn_ceiling_usd is null or p_turn_ceiling_usd <= 0 or p_turn_ceiling_usd > 2
     or p_conversation_daily_usd is null or p_conversation_daily_usd <= 0
     or p_daily_cost_limit_usd is null or p_daily_cost_limit_usd <= 0 then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  -- mesma ordem de travas da reivindicação: primeiro a linha do turno, depois o orçamento da conta
  select * into t from public.guest_ai_turns where id = p_suggestion_id for update;
  if not found or t.state <> 'generating' or t.generation_attempts <> p_attempt then
    return jsonb_build_object('result', 'stale');
  end if;
  perform pg_advisory_xact_lock(hashtext('guest_ai_turns_budget'), hashtext(t.tenant_id::text));

  -- gasto pelo livro: custo liquidado ou, sem desfecho, o pior caso reservado na abertura
  select coalesce(sum(coalesce(a.calculated_cost_usd, a.reserved_cost_usd, 0)) filter (where a.turn_id = t.id), 0),
         coalesce(sum(coalesce(a.calculated_cost_usd, a.reserved_cost_usd, 0))
                  filter (where a.turn_id is distinct from t.id and a.budget_at >= v_day_start), 0)
    into v_turn_cost, v_conversation_cost
    from public.ai_cost_attempts a
   where a.conversation_id = t.conversation_id and a.budget_domain = 'guest_ai'
     and (a.turn_id = t.id or a.budget_at >= v_day_start);
  if v_turn_cost >= p_turn_ceiling_usd then return jsonb_build_object('result', 'refused', 'reason', 'turn'); end if;
  if v_conversation_cost + p_turn_ceiling_usd > p_conversation_daily_usd then
    return jsonb_build_object('result', 'refused', 'reason', 'conversation');
  end if;

  -- o que a passagem acrescenta à reserva que esta geração já tem no orçamento do dia
  v_extra := greatest(0, p_turn_ceiling_usd - v_turn_cost - greatest(0.15, coalesce(t.handoff_ceiling_usd, 0) - v_turn_cost));
  select * into v_state from public.guest_ai_budget_state(t.tenant_id, t.property_id, p_daily_cost_limit_usd, 0.15);
  if v_state.account_spent + v_extra > v_state.account_cap then
    return jsonb_build_object('result', 'refused', 'reason', 'account');
  end if;
  if v_state.listing_spent + v_extra > 3 * v_state.unit then
    return jsonb_build_object('result', 'refused', 'reason', 'listing');
  end if;

  update public.guest_ai_turns set handoff_ceiling_usd = p_turn_ceiling_usd where id = t.id;
  return jsonb_build_object('result', 'granted', 'turn_ceiling_usd', p_turn_ceiling_usd);
end $$;

do $$
begin
  revoke all on function public.guest_ai_budget_state(uuid, uuid, numeric, numeric) from public, anon, authenticated, service_role;
  revoke all on function public.guest_ai_reserve_handoff(uuid, integer, numeric, numeric, numeric) from public, anon, authenticated, service_role;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'sandbox_exec') then
    revoke all on function public.guest_ai_budget_state(uuid, uuid, numeric, numeric) from sandbox_exec;
    revoke all on function public.guest_ai_reserve_handoff(uuid, integer, numeric, numeric, numeric) from sandbox_exec;
  end if;
  grant execute on function public.guest_ai_reserve_handoff(uuid, integer, numeric, numeric, numeric) to service_role;
end $$;

commit;

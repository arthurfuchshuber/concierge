-- GOVERNANÇA FINANCEIRA DO ASSISTENTE DO PAINEL (decisão do titular, 02/12/2026). Reexecutável.
--  1. A origem `panel.assistant` deixa o domínio `none` e passa ao domínio próprio `panel_assistant`.
--  2. Teto diário base por conta (`assistant_budget_settings`), elástico até 3x, calculado por `assistant_budget_state`
--     a partir do livro de custos. Nada muda no orçamento da IA de atendimento ao hóspede.
--  3. Um registro por turno (`assistant_turn_costs`): pessoa, conta, imóvel (quando houver), tokens, modelo, latência e
--     custo técnico. O livro `ai_cost_ledger` continua só de acréscimo e sem coluna de pessoa.
-- REPARO RETROATIVO: as linhas antigas de `panel.assistant` ficam no livro com `budget_domain = 'none'` (o livro é só
-- de acréscimo e não se reescreve). Por isso a restrição de domínio aceita esse par histórico e o cálculo do orçamento
-- filtra pela ORIGEM, não pelo domínio: todo o histórico entra na conta, sem tocar nenhuma linha.

begin;

create or replace function public.ai_cost_origin_domain(p_origin text)
returns text
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select case p_origin
    -- origins:begin
    when 'guest_reply.generation' then 'guest_ai'
    when 'guest_reply.ops_signals' then 'guest_ai'
    when 'guest_reply.decision_topic' then 'guest_ai'
    when 'guest_reply.decision_reply' then 'guest_ai'
    when 'incident.detection' then 'guest_ai'
    when 'learning.team_message' then 'guest_ai'
    when 'learning.resolved_conversation' then 'guest_ai'
    when 'guest_memory.stay_summary' then 'guest_ai'
    when 'team_assist.instructed_reply' then 'guest_ai'
    when 'team_assist.scope_warning' then 'guest_ai'
    when 'team_assist.regional_classification' then 'guest_ai'
    when 'translation.message' then 'none'
    when 'guide.daily_tip' then 'none'
    when 'guide.city_news_curation' then 'none'
    when 'guide.city_event_dates' then 'none'
    when 'guide.recommendations_curation' then 'none'
    when 'document.guest_document_check' then 'none'
    when 'document.contract_extraction' then 'none'
    when 'ops.host_milestone' then 'none'
    when 'panel.assistant' then 'panel_assistant'
    when 'knowledge.index_embedding' then 'none'
    when 'knowledge.query_embedding' then 'none'
    when 'audio.transcription' then 'none'
    -- origins:end
    else null end;
$$;

alter table public.ai_cost_ledger drop constraint if exists ai_cost_ledger_domain_check;
alter table public.ai_cost_ledger add constraint ai_cost_ledger_domain_check check (
  budget_domain = public.ai_cost_origin_domain(origin)
  or (origin = 'panel.assistant' and budget_domain = 'none'));

create table if not exists public.assistant_budget_settings (
  tenant_id uuid primary key,
  daily_assistant_cost_limit_usd numeric not null default 2.50,
  updated_at timestamptz not null default now(),
  constraint assistant_budget_limit_check check (daily_assistant_cost_limit_usd > 0 and daily_assistant_cost_limit_usd <= 100)
);
alter table public.assistant_budget_settings enable row level security;
revoke all on public.assistant_budget_settings from public, anon, authenticated;
grant select on public.assistant_budget_settings to authenticated;
grant all on public.assistant_budget_settings to service_role;
drop policy if exists assistant_budget_settings_owner_read on public.assistant_budget_settings;
create policy assistant_budget_settings_owner_read on public.assistant_budget_settings
  for select to authenticated using (tenant_id = auth.uid());

create table if not exists public.assistant_turn_costs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null,
  account_id uuid,
  unattributed_reason text,
  property_id uuid,
  thread_id uuid,
  model_id text,
  steps integer,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  latency_ms integer,
  calculated_cost_usd numeric,
  cost_basis text not null default 'calculated',
  budget_status text not null default 'ok',
  constraint assistant_turn_costs_attr_check check (account_id is not null or unattributed_reason ~ '^[a-z][a-z0-9_]{2,63}$'),
  constraint assistant_turn_costs_basis_check check (cost_basis in ('calculated', 'not_priced', 'blocked')),
  constraint assistant_turn_costs_status_check check (budget_status in ('ok', 'elastic', 'blocked')),
  constraint assistant_turn_costs_tokens_check check (input_tokens >= 0 and output_tokens >= 0)
);
create index if not exists assistant_turn_costs_account_day on public.assistant_turn_costs (account_id, created_at desc);
create index if not exists assistant_turn_costs_user_day on public.assistant_turn_costs (user_id, created_at desc);
alter table public.assistant_turn_costs enable row level security;
revoke all on public.assistant_turn_costs from public, anon, authenticated, service_role;
grant select on public.assistant_turn_costs to authenticated;
grant select, insert on public.assistant_turn_costs to service_role;
drop policy if exists assistant_turn_costs_read on public.assistant_turn_costs;
create policy assistant_turn_costs_read on public.assistant_turn_costs
  for select to authenticated using (user_id = auth.uid() or account_id = auth.uid());

-- Gasto do dia UTC (mesmo corte do orçamento da IA de atendimento) e tetos da conta. Tentativa liquidada conta pelo
-- custo calculado mais ajustes; tentativa aberta e sem desfecho conta pelo pior caso reservado (nunca some).
create or replace function public.assistant_budget_state(p_tenant uuid)
returns table (limit_usd numeric, elastic_cap_usd numeric, spent_usd numeric)
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_day_start timestamptz := (date_trunc('day', now() at time zone 'UTC')) at time zone 'UTC';
  v_limit numeric;
  v_spent numeric;
begin
  select s.daily_assistant_cost_limit_usd into v_limit
    from public.assistant_budget_settings s where s.tenant_id = p_tenant;
  v_limit := coalesce(v_limit, 2.50);
  select coalesce(sum(
           case when s.id is not null
                then coalesce(s.calculated_cost_usd, 0)
                     + coalesce((select sum(j.calculated_cost_usd) from public.ai_cost_ledger j
                                  where j.attempt_id = o.id and j.event = 'adjustment'), 0)
                else coalesce(o.reserved_cost_usd, 0) end), 0)
    into v_spent
    from public.ai_cost_ledger o
    left join public.ai_cost_ledger s on s.attempt_id = o.id and s.event = 'attempt_settled'
   where o.event = 'attempt_open' and o.origin = 'panel.assistant'
     and o.tenant_id = p_tenant and o.budget_at >= v_day_start;
  return query select v_limit, v_limit * 3, v_spent;
end $$;

revoke all on function public.assistant_budget_state(uuid) from public, anon, authenticated, service_role;
grant execute on function public.assistant_budget_state(uuid) to service_role;

commit;

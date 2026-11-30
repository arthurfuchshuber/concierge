-- LIVRO DE CUSTOS DA IA (Etapa Financeira 1). Uma linha por EVENTO de cada tentativa de chamada a um modelo, somente
-- acréscimo. É o registro individual de custo; NÃO é um limite novo: o único orçamento continua sendo o que
-- `guest_ai_claim_turn` já aplica (teto diário por anúncio, elástico até 3x, compartilhado dentro da conta, reserva de
-- US$ 0,15 por geração em curso). A função de orçamento passa a somar TODO custo da IA de atendimento registrado aqui
-- (todas as rodadas, tentativas, falhas e chamadas complementares), sem mudar nenhum valor nem regra.
--
-- Eventos:
--   attempt_open     tentativa aberta ANTES da rede (identificadores, origem, rota, preço aplicado, pior caso reservado)
--   attempt_settled  desfecho da tentativa (consumo, custo técnico calculado, custo informado pelo provedor)
--   adjustment       correção, estorno ou conciliação vinculada a uma tentativa (o registro original nunca muda)
--   blocked          chamada recusada pelo orçamento existente antes da rede (sem custo)
-- Tentativa aberta e nunca liquidada = resultado financeiro não confirmado: conta pelo pior caso reservado.
--
-- Hierarquia (conta → anúncio/imóvel → reserva → conversa → turno → mensagem → chamada → tentativa): quem chama informa o
-- identificador mais específico que tem; o banco DERIVA os de cima e recusa combinação incoerente. Identificador que não
-- se aplica fica nulo e listado em `missing_ids`; nada é atribuído por presunção. Twins do mesmo imóvel compartilham
-- `property_id`, que é a unidade do orçamento existente.
--
-- Valores: `calculated_cost_usd` é o CUSTO TÉCNICO (tokens × preço do catálogo); `provider_cost_usd` é o valor informado
-- ou cobrado pelo provedor, preenchido só quando existir. Um nunca substitui o outro.
-- Gravação só pelas funções abaixo (security definer, EXECUTE só service_role). Reexecutável.

begin;

-- Origem funcional → domínio de orçamento. `guest_ai` = IA de atendimento ao hóspede (o orçamento diário existente);
-- `none` = funcionalidade convencional, registrada e consolidada, sem orçamento próprio. Origem fora da lista é recusada.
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
    when 'panel.assistant' then 'none'
    when 'knowledge.index_embedding' then 'none'
    when 'knowledge.query_embedding' then 'none'
    when 'audio.transcription' then 'none'
    -- origins:end
    else null end;
$$;

create table if not exists public.ai_cost_ledger (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  event text not null,
  attempt_id uuid not null references public.ai_cost_ledger (id),
  ai_call_id uuid not null,
  attempt_no smallint not null,
  occurred_at timestamptz not null default now(),
  budget_at timestamptz not null,
  tenant_id uuid,
  property_id uuid,
  reservation_id uuid,
  conversation_id uuid,
  turn_id uuid,
  message_id uuid,
  scope text not null,
  missing_ids text[] not null default '{}',
  unattributed_reason text,
  origin text not null,
  budget_domain text not null,
  route text not null,
  upstream_provider text,
  model_id text not null,
  wire text not null,
  price_modality text,
  input_tokens bigint,
  output_tokens bigint,
  reasoning_tokens bigint,
  cached_input_tokens bigint,
  other_units jsonb,
  usage_source text,
  price_input numeric,
  price_output numeric,
  price_cache_read numeric,
  price_keys jsonb,
  catalog_version text,
  reserved_cost_usd numeric,
  calculated_cost_usd numeric,
  cost_basis text,
  provider_cost_usd numeric,
  provider_cost_source text,
  outcome text,
  error_code text,
  http_status integer,
  provider_request_id text,
  latency_ms integer,
  trace_id text,
  adjustment_kind text,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  recorded_by name not null default current_user,
  constraint ai_cost_ledger_event_check check (event in ('attempt_open', 'attempt_settled', 'adjustment', 'blocked')),
  constraint ai_cost_ledger_self_check check ((event in ('attempt_open', 'blocked')) = (attempt_id = id)),
  constraint ai_cost_ledger_attempt_no_check check (attempt_no between 1 and 100),
  constraint ai_cost_ledger_scope_check check (scope in ('turn', 'message', 'conversation', 'reservation', 'property', 'tenant', 'platform')),
  constraint ai_cost_ledger_platform_check check ((scope = 'platform') = (tenant_id is null)),
  constraint ai_cost_ledger_unattributed_check check (tenant_id is not null or unattributed_reason ~ '^[a-z][a-z0-9_]{2,63}$'),
  constraint ai_cost_ledger_domain_check check (budget_domain = public.ai_cost_origin_domain(origin)),
  constraint ai_cost_ledger_guest_ai_check check (budget_domain <> 'guest_ai' or (tenant_id is not null and (event <> 'attempt_open' or reserved_cost_usd is not null))),
  constraint ai_cost_ledger_route_check check (route ~ '^[a-z0-9][a-z0-9._:/-]{0,95}$' and model_id ~ '^[a-z0-9][a-z0-9._:/-]{0,95}$'),
  constraint ai_cost_ledger_wire_check check (wire in ('chat', 'responses', 'embeddings', 'audio_transcription')),
  constraint ai_cost_ledger_tokens_check check (
    coalesce(input_tokens, 0) >= 0 and coalesce(output_tokens, 0) >= 0 and coalesce(reasoning_tokens, 0) >= 0
    and coalesce(cached_input_tokens, 0) >= 0 and coalesce(cached_input_tokens, 0) <= coalesce(input_tokens, 0)),
  constraint ai_cost_ledger_usage_source_check check (usage_source is null or usage_source in ('provider', 'estimated', 'none')),
  constraint ai_cost_ledger_price_check check (
    coalesce(price_input, 0) >= 0 and coalesce(price_output, 0) >= 0 and coalesce(price_cache_read, 0) >= 0),
  constraint ai_cost_ledger_reserved_check check (reserved_cost_usd is null or reserved_cost_usd >= 0),
  constraint ai_cost_ledger_cost_sign_check check (event = 'adjustment' or calculated_cost_usd is null or calculated_cost_usd >= 0),
  constraint ai_cost_ledger_cost_place_check check (event in ('attempt_settled', 'adjustment') or (calculated_cost_usd is null and provider_cost_usd is null)),
  constraint ai_cost_ledger_basis_check check (
    (event = 'attempt_settled') = (cost_basis is not null)
    and (cost_basis is null or cost_basis in ('provider_usage', 'estimated_usage', 'worst_case_reserved', 'no_consumption', 'not_priced', 'unknown'))
    and (cost_basis is null or (cost_basis in ('not_priced', 'unknown')) = (calculated_cost_usd is null))),
  constraint ai_cost_ledger_provider_cost_check check (
    (provider_cost_usd is null) = (provider_cost_source is null) and (provider_cost_usd is null or provider_cost_usd >= 0)),
  constraint ai_cost_ledger_outcome_check check (
    (event = 'attempt_settled') = (outcome is not null) and (outcome is null or outcome in ('ok', 'error', 'timeout', 'aborted'))),
  constraint ai_cost_ledger_error_code_check check (error_code is null or error_code ~ '^[a-z][a-z0-9_]{0,63}$'),
  constraint ai_cost_ledger_adjustment_check check (
    (event = 'adjustment') = (adjustment_kind is not null)
    and (adjustment_kind is null or adjustment_kind in ('correction', 'reversal', 'provider_reconciliation'))
    and (event <> 'adjustment' or length(reason) between 3 and 500)),
  constraint ai_cost_ledger_trace_check check (trace_id is null or length(trace_id) <= 120)
);

create unique index if not exists ai_cost_ledger_one_settlement_idx on public.ai_cost_ledger (attempt_id) where event = 'attempt_settled';
create unique index if not exists ai_cost_ledger_call_attempt_idx on public.ai_cost_ledger (ai_call_id, attempt_no) where event in ('attempt_open', 'blocked');
create index if not exists ai_cost_ledger_attempt_idx on public.ai_cost_ledger (attempt_id, event);
create index if not exists ai_cost_ledger_budget_idx on public.ai_cost_ledger (tenant_id, budget_at) where event = 'attempt_open' and budget_domain = 'guest_ai';
create index if not exists ai_cost_ledger_tenant_idx on public.ai_cost_ledger (tenant_id, occurred_at) where event = 'attempt_open';
create index if not exists ai_cost_ledger_property_idx on public.ai_cost_ledger (property_id, occurred_at) where event = 'attempt_open';
create index if not exists ai_cost_ledger_conversation_idx on public.ai_cost_ledger (conversation_id, occurred_at) where event = 'attempt_open';
create index if not exists ai_cost_ledger_turn_idx on public.ai_cost_ledger (turn_id) where event = 'attempt_open' and turn_id is not null;
create index if not exists ai_cost_ledger_occurred_idx on public.ai_cost_ledger (occurred_at) where event = 'attempt_open';

-- Guarda: somente acréscimo (UPDATE/DELETE/TRUNCATE recusados para qualquer papel) e INSERT só de dentro das funções
-- deste arquivo, que rodam como o dono da tabela. Papel com INSERT herdado de privilégio padrão não consegue gravar.
create or replace function public.ai_cost_ledger_guard()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare v_owner name;
begin
  if tg_op <> 'INSERT' then
    raise exception 'ai_cost_ledger é somente de acréscimo: % recusado', tg_op using errcode = '42501';
  end if;
  select r.rolname into v_owner from pg_catalog.pg_class c join pg_catalog.pg_roles r on r.oid = c.relowner
   where c.oid = 'public.ai_cost_ledger'::regclass;
  if current_user <> v_owner or coalesce(current_setting('ai_cost.writer', true), '') <> 'on' then
    raise exception 'ai_cost_ledger só é gravado pelas funções do livro de custos (papel %)', current_user using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists ai_cost_ledger_guard_rows on public.ai_cost_ledger;
create trigger ai_cost_ledger_guard_rows
  before insert or update or delete on public.ai_cost_ledger
  for each row execute function public.ai_cost_ledger_guard();
drop trigger if exists ai_cost_ledger_guard_truncate on public.ai_cost_ledger;
create trigger ai_cost_ledger_guard_truncate
  before truncate on public.ai_cost_ledger
  for each statement execute function public.ai_cost_ledger_guard();

-- Uma linha por TENTATIVA, com o desfecho e os ajustes já somados. Toda consolidação parte daqui: como cada tentativa
-- aparece uma única vez, somar por qualquer nível nunca conta o mesmo custo duas vezes.
create or replace view public.ai_cost_attempts
with (security_invoker = true)
as
select
  o.id as attempt_id, o.ai_call_id, o.attempt_no, o.occurred_at, o.budget_at,
  o.tenant_id, o.property_id, o.reservation_id, o.conversation_id, o.turn_id, o.message_id,
  o.scope, o.missing_ids, o.unattributed_reason, o.origin, o.budget_domain,
  o.route, o.upstream_provider, o.model_id, o.wire, o.price_modality,
  s.input_tokens, s.output_tokens, s.reasoning_tokens, s.cached_input_tokens, s.other_units, s.usage_source,
  o.price_input, o.price_output, o.price_cache_read, o.price_keys, o.catalog_version,
  o.reserved_cost_usd,
  case when s.id is null then 'unconfirmed' when s.calculated_cost_usd is null and a.delta is null then s.cost_basis else 'settled' end as cost_status,
  s.cost_basis,
  case when s.id is null or (s.calculated_cost_usd is null and a.delta is null) then null
       else coalesce(s.calculated_cost_usd, 0) + coalesce(a.delta, 0) end as calculated_cost_usd,
  coalesce(a.provider_cost_usd, s.provider_cost_usd) as provider_cost_usd,
  coalesce(a.provider_cost_source, s.provider_cost_source) as provider_cost_source,
  coalesce(a.n, 0) as adjustments,
  s.outcome, s.error_code, s.http_status, s.provider_request_id, s.latency_ms, o.trace_id,
  s.occurred_at as settled_at
from public.ai_cost_ledger o
left join public.ai_cost_ledger s on s.attempt_id = o.id and s.event = 'attempt_settled'
left join lateral (
  select count(*) as n, sum(j.calculated_cost_usd) as delta,
         (array_agg(j.provider_cost_usd order by j.seq desc) filter (where j.provider_cost_usd is not null))[1] as provider_cost_usd,
         (array_agg(j.provider_cost_source order by j.seq desc) filter (where j.provider_cost_usd is not null))[1] as provider_cost_source
    from public.ai_cost_ledger j where j.attempt_id = o.id and j.event = 'adjustment'
) a on true
where o.event = 'attempt_open';

-- Estado do orçamento EXISTENTE da IA de atendimento para uma conta (e um anúncio) no dia UTC corrente. Mesmas regras
-- de sempre: teto do anúncio = exceção do anúncio ou o padrão; teto da conta = soma dos anúncios com a IA ligada (no
-- mínimo o do anúncio atendido); gasto = custo dos turnos + reserva por geração em curso ou interrompida sem custo.
-- O que muda é só a origem do custo: turno com tentativas no livro usa o livro (todas as rodadas e chamadas
-- complementares); turno sem tentativa no livro continua valendo `gateway_cost_usd`; custo de turno apagado e de chamada
-- avulsa continua contando; tentativa sem desfecho conta pelo pior caso reservado, salvo se a reserva do turno já cobre.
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
    select t.id, t.property_id, t.state, t.outcome_code, t.gateway_cost_usd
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
                and (case when tc.turn_id is null then t.gateway_cost_usd else tc.settled_cost end) = 0)) as reserved
      from turns t left join turn_cost tc on tc.turn_id = t.id
  ), items as (
    select v.property_id, v.cost as amount from turn_view v where v.legacy
    union all
    select v.property_id, p_reserve from turn_view v where v.reserved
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

-- Abre uma tentativa ANTES da rede. Deriva e confere a hierarquia, aplica o orçamento existente às chamadas da IA de
-- atendimento que não estão dentro de uma geração já reivindicada (essa já tem a reserva do turno) e grava a linha.
create or replace function public.ai_cost_open_attempt(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_id uuid := gen_random_uuid();
  v_origin text := p->>'origin';
  v_domain text;
  v_call uuid;
  v_no integer;
  v_tenant uuid;
  v_property uuid;
  v_reservation uuid;
  v_conversation uuid;
  v_turn uuid;
  v_message uuid;
  v_found uuid;
  v_found2 uuid;
  v_turn_row public.guest_ai_turns;
  v_covered boolean := false;
  v_budget_at timestamptz := now();
  v_scope text;
  v_missing text[];
  v_reserved numeric;
  v_limit numeric;
  v_ceiling numeric;
  v_reserve numeric;
  v_state record;
  v_blocked boolean := false;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return jsonb_build_object('result', 'invalid', 'reason', 'payload'); end if;
  v_domain := public.ai_cost_origin_domain(v_origin);
  if v_domain is null then return jsonb_build_object('result', 'invalid', 'reason', 'origin'); end if;
  begin
    v_call := (p->>'ai_call_id')::uuid;
    v_no := (p->>'attempt_no')::integer;
    v_tenant := nullif(p->>'tenant_id', '')::uuid;
    v_property := nullif(p->>'property_id', '')::uuid;
    v_reservation := nullif(p->>'reservation_id', '')::uuid;
    v_conversation := nullif(p->>'conversation_id', '')::uuid;
    v_turn := nullif(p->>'turn_id', '')::uuid;
    v_message := nullif(p->>'message_id', '')::uuid;
    v_reserved := nullif(p->>'reserved_cost_usd', '')::numeric;
    v_limit := nullif(p->>'daily_cost_limit_usd', '')::numeric;
    v_ceiling := nullif(p->>'turn_cost_ceiling_usd', '')::numeric;
  exception when others then
    return jsonb_build_object('result', 'invalid', 'reason', 'types');
  end;
  if v_call is null or v_no is null or v_no < 1 or v_no > 100
     or coalesce(p->>'route', '') = '' or coalesce(p->>'model_id', '') = '' or coalesce(p->>'wire', '') = ''
     or (v_reserved is not null and v_reserved < 0) then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;

  -- hierarquia: do identificador mais específico para cima; o que o chamador informou tem de coincidir com o banco
  if v_turn is not null then
    select * into v_turn_row from public.guest_ai_turns where id = v_turn;
    if not found then return jsonb_build_object('result', 'invalid', 'reason', 'turn'); end if;
    if (v_tenant is not null and v_tenant <> v_turn_row.tenant_id) or (v_property is not null and v_property <> v_turn_row.property_id)
       or (v_conversation is not null and v_conversation <> v_turn_row.conversation_id)
       or (v_message is not null and v_message <> v_turn_row.trigger_message_id) then
      return jsonb_build_object('result', 'invalid', 'reason', 'scope');
    end if;
    v_tenant := v_turn_row.tenant_id;
    v_property := v_turn_row.property_id;
    v_conversation := v_turn_row.conversation_id;
    v_message := v_turn_row.trigger_message_id;
    v_budget_at := v_turn_row.generation_started_at;
    v_covered := v_turn_row.state = 'generating';
  end if;
  -- os identificadores vindos do turno já foram conferidos na reivindicação: não são revalidados (a tentativa de um
  -- turno real nunca é recusada porque uma linha de apoio sumiu)
  if v_message is not null and v_turn is null then
    select m.conversation_id into v_found from public.property_chat_messages m where m.id = v_message;
    if not found then return jsonb_build_object('result', 'invalid', 'reason', 'message'); end if;
    if v_conversation is not null and v_conversation <> v_found then return jsonb_build_object('result', 'invalid', 'reason', 'scope'); end if;
    v_conversation := v_found;
  end if;
  if v_conversation is not null then
    select c.property_id, c.reservation_id into v_found, v_found2 from public.property_chat_conversations c where c.id = v_conversation;
    if not found then
      if v_turn is null then return jsonb_build_object('result', 'invalid', 'reason', 'conversation'); end if;
      v_found := v_property;
      v_found2 := null;
    end if;
    if v_property is not null and v_property <> v_found then return jsonb_build_object('result', 'invalid', 'reason', 'scope'); end if;
    v_property := v_found;
    -- a reserva da conversa só vale se existir e for do mesmo imóvel; senão o custo fica sem reserva (nunca na alheia)
    if v_found2 is not null and not exists (select 1 from public.property_reservations r where r.id = v_found2 and r.property_id = v_property) then
      v_found2 := null;
    end if;
    if v_reservation is not null and v_reservation is distinct from v_found2 then return jsonb_build_object('result', 'invalid', 'reason', 'scope'); end if;
    v_reservation := v_found2;
  end if;
  if v_reservation is not null and v_conversation is null then
    select r.property_id into v_found from public.property_reservations r where r.id = v_reservation;
    if not found then return jsonb_build_object('result', 'invalid', 'reason', 'reservation'); end if;
    if v_property is not null and v_property <> v_found then return jsonb_build_object('result', 'invalid', 'reason', 'scope'); end if;
    v_property := v_found;
  end if;
  if v_property is not null and v_turn is null then
    select pr.owner_id into v_found from public.properties pr where pr.id = v_property;
    if not found or v_found is null then return jsonb_build_object('result', 'invalid', 'reason', 'property'); end if;
    if v_tenant is not null and v_tenant <> v_found then return jsonb_build_object('result', 'invalid', 'reason', 'scope'); end if;
    v_tenant := v_found;
  end if;
  if v_tenant is null and coalesce(p->>'unattributed_reason', '') !~ '^[a-z][a-z0-9_]{2,63}$' then
    return jsonb_build_object('result', 'invalid', 'reason', 'unattributed_reason');
  end if;
  if v_domain = 'guest_ai' and (v_tenant is null or v_reserved is null) then
    return jsonb_build_object('result', 'invalid', 'reason', 'guest_ai_scope');
  end if;
  v_scope := case when v_turn is not null then 'turn' when v_message is not null then 'message'
                  when v_conversation is not null then 'conversation' when v_reservation is not null then 'reservation'
                  when v_property is not null then 'property' when v_tenant is not null then 'tenant' else 'platform' end;
  v_missing := array_remove(array[
    case when v_tenant is null then 'tenant_id' end, case when v_property is null then 'property_id' end,
    case when v_reservation is null then 'reservation_id' end, case when v_conversation is null then 'conversation_id' end,
    case when v_turn is null then 'turn_id' end, case when v_message is null then 'message_id' end], null);

  -- orçamento existente: chamada da IA de atendimento fora de uma geração em curso passa pela MESMA regra do turno
  if v_domain = 'guest_ai' and not v_covered and v_limit is not null then
    if v_limit <= 0 or v_ceiling is null or v_ceiling <= 0 or v_ceiling > 1 then
      return jsonb_build_object('result', 'invalid', 'reason', 'budget_arguments');
    end if;
    v_reserve := least(v_ceiling, 0.15);
    perform pg_advisory_xact_lock(hashtext('guest_ai_turns_budget'), hashtext(v_tenant::text));
    select * into v_state from public.guest_ai_budget_state(v_tenant, v_property, v_limit, v_reserve);
    v_blocked := v_state.account_spent + v_reserve > v_state.account_cap
                 or (v_property is not null and v_state.listing_spent + v_reserve > 3 * v_state.unit);
  end if;

  perform set_config('ai_cost.writer', 'on', true);
  insert into public.ai_cost_ledger
    (id, event, attempt_id, ai_call_id, attempt_no, budget_at, tenant_id, property_id, reservation_id, conversation_id,
     turn_id, message_id, scope, missing_ids, unattributed_reason, origin, budget_domain, route, upstream_provider,
     model_id, wire, price_modality, price_input, price_output, price_cache_read, price_keys, catalog_version,
     reserved_cost_usd, trace_id, metadata)
  values
    (v_id, case when v_blocked then 'blocked' else 'attempt_open' end, v_id, v_call, v_no, v_budget_at, v_tenant, v_property,
     v_reservation, v_conversation, v_turn, v_message, v_scope, v_missing,
     case when v_tenant is null then p->>'unattributed_reason' end, v_origin, v_domain, p->>'route',
     nullif(p->>'upstream_provider', ''), p->>'model_id', p->>'wire', nullif(p->>'price_modality', ''),
     nullif(p->>'price_input', '')::numeric, nullif(p->>'price_output', '')::numeric, nullif(p->>'price_cache_read', '')::numeric,
     case when jsonb_typeof(p->'price_keys') = 'object' then p->'price_keys' end, nullif(p->>'catalog_version', ''),
     v_reserved, left(nullif(p->>'trace_id', ''), 120),
     case when v_blocked then jsonb_build_object('blocked_by', 'budget_daily_exceeded') else '{}'::jsonb end);
  perform set_config('ai_cost.writer', 'off', true);

  if v_blocked then return jsonb_build_object('result', 'budget_daily_exceeded', 'attempt_id', v_id); end if;
  return jsonb_build_object('result', 'opened', 'attempt_id', v_id, 'budget_domain', v_domain, 'scope', v_scope);
end $$;

-- Liquida uma tentativa: consumo informado e custo técnico calculado AQUI, em numeric, com o preço gravado na abertura.
-- `consumption`: `measured` (há contagem de tokens), `none` (certeza de que nada foi processado: custo zero) ou
-- `unknown` (não deu para saber: vale o pior caso reservado; sem reserva, o custo fica nulo e marcado `unknown`).
create or replace function public.ai_cost_settle_attempt(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  o public.ai_cost_ledger;
  v_attempt uuid;
  v_in bigint;
  v_out bigint;
  v_reasoning bigint;
  v_cached bigint;
  v_consumption text := p->>'consumption';
  v_source text := p->>'usage_source';
  v_cost numeric;
  v_basis text;
  v_provider_cost numeric;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return jsonb_build_object('result', 'invalid', 'reason', 'payload'); end if;
  begin
    v_attempt := (p->>'attempt_id')::uuid;
    v_in := nullif(p->>'input_tokens', '')::bigint;
    v_out := nullif(p->>'output_tokens', '')::bigint;
    v_reasoning := nullif(p->>'reasoning_tokens', '')::bigint;
    v_cached := nullif(p->>'cached_input_tokens', '')::bigint;
    v_provider_cost := nullif(p->>'provider_cost_usd', '')::numeric;
  exception when others then
    return jsonb_build_object('result', 'invalid', 'reason', 'types');
  end;
  if v_attempt is null or coalesce(p->>'outcome', '') not in ('ok', 'error', 'timeout', 'aborted')
     or v_consumption is null or v_consumption not in ('measured', 'none', 'unknown')
     or (v_consumption = 'measured' and (v_in is null or v_out is null or v_source is null or v_source not in ('provider', 'estimated')))
     or coalesce(v_in, 0) < 0 or coalesce(v_out, 0) < 0 or coalesce(v_cached, 0) < 0 or coalesce(v_cached, 0) > coalesce(v_in, 0)
     or (v_provider_cost is not null and (v_provider_cost < 0 or coalesce(p->>'provider_cost_source', '') = '')) then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  select * into o from public.ai_cost_ledger where id = v_attempt and event = 'attempt_open' for update;
  if not found then return jsonb_build_object('result', 'missing'); end if;
  if exists (select 1 from public.ai_cost_ledger s where s.attempt_id = v_attempt and s.event = 'attempt_settled') then
    return jsonb_build_object('result', 'already_settled');
  end if;

  if v_consumption = 'measured' then
    if o.price_input is null or (v_out > 0 and o.price_output is null) then
      v_cost := null;
      v_basis := 'not_priced';
    else
      v_cost := ((v_in - coalesce(v_cached, 0)) * o.price_input
                 + coalesce(v_cached, 0) * coalesce(o.price_cache_read, o.price_input)
                 + v_out * coalesce(o.price_output, 0)) / 1000000;
      v_basis := case v_source when 'provider' then 'provider_usage' else 'estimated_usage' end;
    end if;
  elsif v_consumption = 'none' then
    v_cost := 0;
    v_basis := 'no_consumption';
    v_source := 'none';
  else
    v_cost := o.reserved_cost_usd;
    v_basis := case when o.reserved_cost_usd is null then 'unknown' else 'worst_case_reserved' end;
    v_source := 'none';
  end if;

  perform set_config('ai_cost.writer', 'on', true);
  insert into public.ai_cost_ledger
    (event, attempt_id, ai_call_id, attempt_no, budget_at, tenant_id, property_id, reservation_id, conversation_id, turn_id,
     message_id, scope, missing_ids, unattributed_reason, origin, budget_domain, route, upstream_provider, model_id, wire,
     price_modality, input_tokens, output_tokens, reasoning_tokens, cached_input_tokens, other_units, usage_source,
     price_input, price_output, price_cache_read, price_keys, catalog_version, calculated_cost_usd, cost_basis,
     provider_cost_usd, provider_cost_source, outcome, error_code, http_status, provider_request_id, latency_ms, trace_id)
  values
    ('attempt_settled', o.id, o.ai_call_id, o.attempt_no, o.budget_at, o.tenant_id, o.property_id, o.reservation_id,
     o.conversation_id, o.turn_id, o.message_id, o.scope, o.missing_ids, o.unattributed_reason, o.origin, o.budget_domain,
     o.route, o.upstream_provider, o.model_id, o.wire, o.price_modality,
     case when v_consumption = 'measured' then v_in end, case when v_consumption = 'measured' then v_out end,
     case when v_consumption = 'measured' then v_reasoning end, case when v_consumption = 'measured' then v_cached end,
     case when jsonb_typeof(p->'other_units') = 'object' then p->'other_units' end, v_source,
     o.price_input, o.price_output, o.price_cache_read, o.price_keys, o.catalog_version, v_cost, v_basis,
     v_provider_cost, case when v_provider_cost is not null then p->>'provider_cost_source' end,
     p->>'outcome', nullif(p->>'error_code', ''), nullif(p->>'http_status', '')::integer,
     left(nullif(p->>'provider_request_id', ''), 200), nullif(p->>'latency_ms', '')::integer, o.trace_id);
  perform set_config('ai_cost.writer', 'off', true);
  return jsonb_build_object('result', 'settled', 'calculated_cost_usd', v_cost, 'cost_basis', v_basis);
end $$;

-- Ajuste vinculado a uma tentativa já liquidada. `correction`: soma `calculated_delta_usd` (com sinal) ao custo técnico
-- (é também como uma tentativa sem preço na época recebe o seu custo depois, sem recalcular nada).
-- `reversal`: anula o custo técnico vigente da tentativa. `provider_reconciliation`: registra o valor informado ou cobrado
-- pelo provedor, sem tocar no custo técnico. O registro original nunca é alterado.
create or replace function public.ai_cost_adjust(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  o public.ai_cost_ledger;
  v_attempt uuid;
  v_kind text := p->>'kind';
  v_delta numeric;
  v_provider_cost numeric;
  v_current numeric;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return jsonb_build_object('result', 'invalid', 'reason', 'payload'); end if;
  begin
    v_attempt := (p->>'attempt_id')::uuid;
    v_delta := nullif(p->>'calculated_delta_usd', '')::numeric;
    v_provider_cost := nullif(p->>'provider_cost_usd', '')::numeric;
  exception when others then
    return jsonb_build_object('result', 'invalid', 'reason', 'types');
  end;
  if v_attempt is null or v_kind is null or v_kind not in ('correction', 'reversal', 'provider_reconciliation')
     or length(coalesce(p->>'reason', '')) not between 3 and 500
     or (v_kind = 'correction' and (v_delta is null or v_delta = 0 or v_provider_cost is not null))
     or (v_kind = 'reversal' and (v_delta is not null or v_provider_cost is not null))
     or (v_kind = 'provider_reconciliation' and (v_delta is not null or v_provider_cost is null or v_provider_cost < 0
                                                  or coalesce(p->>'provider_cost_source', '') = '')) then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  select * into o from public.ai_cost_ledger where id = v_attempt and event = 'attempt_open' for update;
  if not found then return jsonb_build_object('result', 'missing'); end if;
  select a.calculated_cost_usd into v_current from public.ai_cost_attempts a where a.attempt_id = v_attempt and a.settled_at is not null;
  if not found then return jsonb_build_object('result', 'not_settled'); end if;
  if v_kind = 'reversal' then
    if coalesce(v_current, 0) = 0 then return jsonb_build_object('result', 'nothing_to_reverse'); end if;
    v_delta := -v_current;
  elsif v_kind = 'correction' and coalesce(v_current, 0) + v_delta < 0 then
    return jsonb_build_object('result', 'invalid', 'reason', 'negative_total');
  end if;

  perform set_config('ai_cost.writer', 'on', true);
  insert into public.ai_cost_ledger
    (event, attempt_id, ai_call_id, attempt_no, budget_at, tenant_id, property_id, reservation_id, conversation_id, turn_id,
     message_id, scope, missing_ids, unattributed_reason, origin, budget_domain, route, upstream_provider, model_id, wire,
     price_modality, calculated_cost_usd, provider_cost_usd, provider_cost_source, trace_id, adjustment_kind, reason, metadata)
  values
    ('adjustment', o.id, o.ai_call_id, o.attempt_no, o.budget_at, o.tenant_id, o.property_id, o.reservation_id,
     o.conversation_id, o.turn_id, o.message_id, o.scope, o.missing_ids, o.unattributed_reason, o.origin, o.budget_domain,
     o.route, o.upstream_provider, o.model_id, o.wire, o.price_modality, v_delta, v_provider_cost,
     case when v_provider_cost is not null then p->>'provider_cost_source' end, o.trace_id, v_kind, p->>'reason',
     case when jsonb_typeof(p->'metadata') = 'object' then p->'metadata' else '{}'::jsonb end);
  perform set_config('ai_cost.writer', 'off', true);
  return jsonb_build_object('result', 'adjusted', 'calculated_delta_usd', v_delta);
end $$;

-- Consolidação por nível, sem duplicidade (parte de `ai_cost_attempts`). `level_key` nulo = custo que não tem aquele
-- nível (fica visível, nunca é rateado). A soma de qualquer nível é igual ao total do período.
create or replace function public.ai_cost_rollup(
  p_level text, p_from timestamptz, p_to timestamptz, p_tenant_id uuid default null)
returns table (
  level_key text, calls bigint, attempts bigint, calculated_cost_usd numeric, unconfirmed_attempts bigint,
  unconfirmed_reserved_usd numeric, unpriced_attempts bigint, provider_cost_usd numeric, input_tokens numeric, output_tokens numeric)
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
begin
  if p_level is null or p_level not in ('tenant', 'property', 'reservation', 'conversation', 'turn', 'message', 'call', 'attempt', 'origin', 'route_model') then
    raise exception 'nível de consolidação desconhecido: %', p_level using errcode = '22023';
  end if;
  return query
  select x.k, count(distinct x.ai_call_id), count(*), coalesce(sum(x.calculated_cost_usd), 0),
         count(*) filter (where x.cost_status = 'unconfirmed'),
         coalesce(sum(x.reserved_cost_usd) filter (where x.cost_status = 'unconfirmed'), 0),
         count(*) filter (where x.cost_status in ('not_priced', 'unknown')),
         sum(x.provider_cost_usd), coalesce(sum(x.input_tokens), 0), coalesce(sum(x.output_tokens), 0)
    from (
      select a.*, case p_level
               when 'tenant' then a.tenant_id::text when 'property' then a.property_id::text
               when 'reservation' then a.reservation_id::text when 'conversation' then a.conversation_id::text
               when 'turn' then a.turn_id::text when 'message' then a.message_id::text
               when 'call' then a.ai_call_id::text when 'attempt' then a.attempt_id::text
               when 'origin' then a.origin else a.route || '|' || a.model_id || '|' || a.wire end as k
        from public.ai_cost_attempts a
       where a.occurred_at >= p_from and a.occurred_at < p_to and (p_tenant_id is null or a.tenant_id = p_tenant_id)
    ) x
   group by x.k;
end $$;

-- A reivindicação do turno é a de sempre (migration 20261117200000), com UMA troca: o gasto do dia vem de
-- `guest_ai_budget_state` (regra única, usada também pelas chamadas avulsas). Valores e condições intactos.
create or replace function public.guest_ai_claim_turn(
  p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid, p_surface text,
  p_daily_cost_limit_usd numeric, p_turn_cost_ceiling_usd numeric)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  r public.guest_ai_turns;
  v_reserve numeric;
  v_unit numeric;
  v_account_cap numeric;
  v_account_spent numeric;
  v_listing_spent numeric;
begin
  if p_tenant_id is null or p_property_id is null or p_conversation_id is null or p_trigger_message_id is null
     or p_surface is null or p_surface not in ('guide_chat', 'whatsapp', 'airbnb')
     or (p_daily_cost_limit_usd is not null and p_daily_cost_limit_usd <= 0)
     or p_turn_cost_ceiling_usd is null or p_turn_cost_ceiling_usd <= 0 or p_turn_cost_ceiling_usd > 1 then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  if not exists (select 1 from public.property_chat_conversations c join public.properties p on p.id = c.property_id
                 where c.id = p_conversation_id and c.property_id = p_property_id and p.owner_id = p_tenant_id) then
    return jsonb_build_object('result', 'invalid', 'reason', 'scope');
  end if;
  if not exists (select 1 from public.property_chat_messages m where m.id = p_trigger_message_id and m.conversation_id = p_conversation_id) then
    return jsonb_build_object('result', 'invalid', 'reason', 'message');
  end if;

  delete from public.guest_ai_turns
   where id in (select id from public.guest_ai_turns where expires_at <= now() limit 200);

  update public.guest_ai_turns
     set updated_at = now(), state = 'generation_failed', outcome_kind = 'technical_error',
         outcome_code = 'generation_timeout', generation_finished_at = now()
   where id in (
     select s.id from public.guest_ai_turns s
      where s.state = 'generating' and s.generation_started_at < now() - interval '90 seconds'
        and (not (s.conversation_id = p_conversation_id and s.trigger_message_id = p_trigger_message_id)
             or s.generation_attempts >= 10)
      limit 200
      for update skip locked);

  perform pg_advisory_xact_lock(hashtext('guest_ai_turns_conv'), hashtext(p_conversation_id::text));

  select * into r from public.guest_ai_turns
   where conversation_id = p_conversation_id and trigger_message_id = p_trigger_message_id for update;
  if found then
    if r.state = 'generating' and r.generation_started_at < now() - interval '90 seconds' and r.generation_attempts < 10 then
      update public.guest_ai_turns
         set updated_at = now(), generation_started_at = now(), generation_attempts = generation_attempts + 1
       where id = r.id returning * into r;
      return public.guest_ai_turn_summary(r) || jsonb_build_object('result', 'claimed', 'reclaimed', true);
    end if;
    return public.guest_ai_turn_summary(r) || jsonb_build_object('result', 'exists');
  end if;

  update public.guest_ai_turns
     set updated_at = now(), state = 'superseded'
   where conversation_id = p_conversation_id and state in ('generating', 'available', 'no_suggestion', 'generation_failed');

  if p_daily_cost_limit_usd is not null then
    v_reserve := least(p_turn_cost_ceiling_usd, 0.15);
    perform pg_advisory_xact_lock(hashtext('guest_ai_turns_budget'), hashtext(p_tenant_id::text));
    select b.unit, b.account_cap, b.account_spent, b.listing_spent
      into v_unit, v_account_cap, v_account_spent, v_listing_spent
      from public.guest_ai_budget_state(p_tenant_id, p_property_id, p_daily_cost_limit_usd, v_reserve) b;
    if v_account_spent + v_reserve > v_account_cap or v_listing_spent + v_reserve > 3 * v_unit then
      insert into public.guest_ai_turns
        (tenant_id, property_id, conversation_id, trigger_message_id, surface, state, outcome_kind, outcome_code, generation_finished_at)
      values (p_tenant_id, p_property_id, p_conversation_id, p_trigger_message_id, p_surface, 'generation_failed', 'blocked', 'budget_daily_exceeded', now())
      returning * into r;
      return public.guest_ai_turn_summary(r) || jsonb_build_object('result', 'daily_budget_exceeded');
    end if;
  end if;

  insert into public.guest_ai_turns (tenant_id, property_id, conversation_id, trigger_message_id, surface)
  values (p_tenant_id, p_property_id, p_conversation_id, p_trigger_message_id, p_surface)
  returning * into r;
  return public.guest_ai_turn_summary(r) || jsonb_build_object('result', 'claimed', 'reclaimed', false);
end $$;

alter table public.ai_cost_ledger enable row level security;
revoke all on public.ai_cost_ledger from public, anon, authenticated, service_role;
revoke all on public.ai_cost_attempts from public, anon, authenticated, service_role;
grant select on public.ai_cost_ledger, public.ai_cost_attempts to service_role;

do $$
declare f text;
begin
  foreach f in array array[
    'ai_cost_ledger_guard()',
    'guest_ai_budget_state(uuid, uuid, numeric, numeric)',
    'ai_cost_origin_domain(text)',
    'ai_cost_open_attempt(jsonb)',
    'ai_cost_settle_attempt(jsonb)',
    'ai_cost_adjust(jsonb)',
    'ai_cost_rollup(text, timestamptz, timestamptz, uuid)',
    'guest_ai_claim_turn(uuid, uuid, uuid, uuid, text, numeric, numeric)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated, service_role', f);
    if exists (select 1 from pg_catalog.pg_roles where rolname = 'sandbox_exec') then
      execute format('revoke all on function public.%s from sandbox_exec', f);
    end if;
  end loop;
  foreach f in array array[
    'ai_cost_origin_domain(text)',
    'ai_cost_open_attempt(jsonb)',
    'ai_cost_settle_attempt(jsonb)',
    'ai_cost_adjust(jsonb)',
    'ai_cost_rollup(text, timestamptz, timestamptz, uuid)',
    'guest_ai_claim_turn(uuid, uuid, uuid, uuid, text, numeric, numeric)'
  ] loop
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'sandbox_exec') then
    revoke all on public.ai_cost_ledger from sandbox_exec;
    revoke all on public.ai_cost_attempts from sandbox_exec;
  end if;
end $$;

commit;

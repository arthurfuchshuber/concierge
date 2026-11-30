-- Etapa Financeira 1 (29/11/2026) — Catálogo de preços de IA.
--
-- ai_price_versions : uma linha por versão de tarifa (modelo + modalidade + categoria + vigência). SOMENTE ACRÉSCIMO:
--                     UPDATE, DELETE e TRUNCATE são barrados por gatilho, para qualquer papel. Mudança de preço = linha nova.
-- ai_price_sync_runs: uma linha por consulta às fontes oficiais (também somente acréscimo).
--
-- Natureza dos valores: preço de TABELA OFICIAL do provedor de origem (basis = upstream_list_price), na modalidade
-- indicada. Não é a tarifa cobrada pelo gateway do Lovable (que cobra em créditos e não publica tarifa por token).
--
-- Acesso: RLS ligada, sem política; anon/authenticated sem privilégio algum; service_role só LÊ. Toda escrita passa por
-- ai_price_record_sync (consulta automática, transação única) ou ai_price_decide_pending (decisão do titular).
--
-- Não altera nenhuma tabela, função, política ou job existente. Não agenda nada. Pode ser reexecutada sem efeito.

create table if not exists public.ai_price_sync_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null,
  finished_at timestamptz not null,
  triggered_by text not null,
  outcome text not null,
  sources_total integer not null,
  sources_ok integer not null,
  confirmed integer not null default 0,
  proposed integer not null default 0,
  applied integer not null default 0,
  stale boolean not null,
  hours_since_ok numeric,
  auto_apply boolean not null,
  results jsonb not null,
  error text,
  created_at timestamptz not null default now(),
  constraint ai_price_sync_runs_triggered_by_check check (triggered_by in ('cron', 'manual')),
  constraint ai_price_sync_runs_outcome_check check (outcome in ('ok', 'partial', 'failed')),
  constraint ai_price_sync_runs_period_check check (finished_at >= started_at),
  constraint ai_price_sync_runs_sources_check check (sources_total >= 0 and sources_ok >= 0 and sources_ok <= sources_total),
  constraint ai_price_sync_runs_counts_check check (confirmed >= 0 and proposed >= 0 and applied >= 0 and applied <= proposed),
  constraint ai_price_sync_runs_results_check check (jsonb_typeof(results) = 'array')
);

create index if not exists ai_price_sync_runs_finished_idx on public.ai_price_sync_runs (finished_at desc);

create table if not exists public.ai_price_versions (
  id uuid primary key default gen_random_uuid(),
  version_key text not null,
  billing_provider text not null,
  upstream_provider text not null,
  model_id text not null,
  upstream_model_id text not null,
  model_version text,
  modality text not null,
  rate_category text not null,
  unit text not null,
  currency text not null,
  price numeric not null,
  published_at timestamptz,
  valid_from timestamptz not null,
  valid_to timestamptz,
  source_url text not null,
  source_checked_at timestamptz not null,
  basis text not null,
  status text not null,
  catalog_version text not null,
  origin text not null,
  supersedes_id uuid references public.ai_price_versions (id),
  sync_run_id uuid references public.ai_price_sync_runs (id),
  created_by uuid,
  note text,
  created_at timestamptz not null default now(),
  constraint ai_price_versions_key_status_key unique (version_key, status),
  constraint ai_price_versions_price_check check (price > 0),
  constraint ai_price_versions_validity_check check (valid_to is null or valid_to > valid_from),
  constraint ai_price_versions_category_check check (rate_category ~ '^[a-z][a-z0-9_]*$'),
  constraint ai_price_versions_unit_check check (unit ~ '^[a-z][a-z0-9_]*$'),
  constraint ai_price_versions_currency_check check (currency ~ '^[A-Z]{3}$'),
  constraint ai_price_versions_source_check check (source_url ~ '^https://'),
  constraint ai_price_versions_basis_check check (basis in ('upstream_list_price')),
  constraint ai_price_versions_status_check check (status in ('validated', 'pending_validation', 'rejected')),
  constraint ai_price_versions_origin_check check (origin in ('seed', 'sync', 'manual')),
  constraint ai_price_versions_text_check check (
    length(btrim(version_key)) > 0 and length(btrim(billing_provider)) > 0 and length(btrim(upstream_provider)) > 0 and length(btrim(model_id)) > 0
    and length(btrim(upstream_model_id)) > 0 and length(btrim(modality)) > 0 and length(btrim(catalog_version)) > 0
  )
);

create index if not exists ai_price_versions_lookup_idx on public.ai_price_versions (model_id, modality, rate_category, valid_from desc) where status = 'validated';

-- ───────────── somente acréscimo, imposto no banco ─────────────
create or replace function public.ai_price_forbid_change()
returns trigger
language plpgsql
as $$
begin
  raise exception 'ai_price: % em % nao e permitido (registro somente de acrescimo)', tg_op, tg_table_name using errcode = 'P0001';
end;
$$;

drop trigger if exists ai_price_versions_no_change on public.ai_price_versions;
create trigger ai_price_versions_no_change before update or delete on public.ai_price_versions for each row execute function public.ai_price_forbid_change();
drop trigger if exists ai_price_versions_no_truncate on public.ai_price_versions;
create trigger ai_price_versions_no_truncate before truncate on public.ai_price_versions for each statement execute function public.ai_price_forbid_change();
drop trigger if exists ai_price_sync_runs_no_change on public.ai_price_sync_runs;
create trigger ai_price_sync_runs_no_change before update or delete on public.ai_price_sync_runs for each row execute function public.ai_price_forbid_change();
drop trigger if exists ai_price_sync_runs_no_truncate on public.ai_price_sync_runs;
create trigger ai_price_sync_runs_no_truncate before truncate on public.ai_price_sync_runs for each statement execute function public.ai_price_forbid_change();

-- ───────────── acesso ─────────────
alter table public.ai_price_versions enable row level security;
alter table public.ai_price_sync_runs enable row level security;
revoke all on public.ai_price_versions, public.ai_price_sync_runs from public, anon, authenticated, service_role;
grant select on public.ai_price_versions, public.ai_price_sync_runs to service_role;

-- ───────────── consulta automática: execução + versões novas numa única transação ─────────────
create or replace function public.ai_price_record_sync(p_run jsonb, p_versions jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run uuid;
  v_rows integer;
  v_inserted integer := 0;
  r jsonb;
begin
  if p_run is null or jsonb_typeof(p_run) <> 'object' then
    raise exception 'ai_price_record_sync: p_run invalido';
  end if;
  if p_versions is not null and jsonb_typeof(p_versions) <> 'array' then
    raise exception 'ai_price_record_sync: p_versions invalido';
  end if;

  insert into public.ai_price_sync_runs (
    started_at, finished_at, triggered_by, outcome, sources_total, sources_ok, confirmed, proposed, applied, stale, hours_since_ok, auto_apply, results, error
  ) values (
    (p_run->>'started_at')::timestamptz, (p_run->>'finished_at')::timestamptz, p_run->>'triggered_by', p_run->>'outcome',
    (p_run->>'sources_total')::integer, (p_run->>'sources_ok')::integer, (p_run->>'confirmed')::integer, (p_run->>'proposed')::integer, (p_run->>'applied')::integer,
    (p_run->>'stale')::boolean, (p_run->>'hours_since_ok')::numeric, (p_run->>'auto_apply')::boolean, coalesce(p_run->'results', '[]'::jsonb), p_run->>'error'
  ) returning id into v_run;

  for r in select value from jsonb_array_elements(coalesce(p_versions, '[]'::jsonb)) loop
    if coalesce(r->>'origin', '') <> 'sync' or coalesce(r->>'status', '') not in ('validated', 'pending_validation') then
      raise exception 'ai_price_record_sync: versao fora do contrato da consulta automatica';
    end if;
    insert into public.ai_price_versions (
      version_key, billing_provider, upstream_provider, model_id, upstream_model_id, model_version, modality, rate_category, unit, currency, price,
      published_at, valid_from, valid_to, source_url, source_checked_at, basis, status, catalog_version, origin, sync_run_id, note
    ) values (
      r->>'version_key', r->>'billing_provider', r->>'upstream_provider', r->>'model_id', r->>'upstream_model_id', r->>'model_version', r->>'modality', r->>'rate_category',
      r->>'unit', r->>'currency', (r->>'price')::numeric,
      (r->>'published_at')::timestamptz, (r->>'valid_from')::timestamptz, (r->>'valid_to')::timestamptz, r->>'source_url', (r->>'source_checked_at')::timestamptz,
      r->>'basis', r->>'status', r->>'catalog_version', 'sync', v_run, r->>'note'
    ) on conflict (version_key, status) do nothing;
    get diagnostics v_rows = row_count;
    v_inserted := v_inserted + v_rows;
  end loop;

  return jsonb_build_object('run_id', v_run, 'inserted', v_inserted);
end;
$$;

-- ───────────── decisão do titular sobre uma versão pendente (a pendente não muda: a decisão é uma linha nova) ─────────────
create or replace function public.ai_price_decide_pending(p_version_id uuid, p_decision text, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.ai_price_versions;
  v_new uuid;
begin
  if p_decision is null or p_decision not in ('validated', 'rejected') then
    raise exception 'ai_price_decide_pending: decisao deve ser validated ou rejected';
  end if;
  select * into v from public.ai_price_versions where id = p_version_id and status = 'pending_validation';
  if not found then
    raise exception 'ai_price_decide_pending: versao pendente nao encontrada';
  end if;
  if exists (select 1 from public.ai_price_versions where supersedes_id = p_version_id) then
    raise exception 'ai_price_decide_pending: versao ja decidida';
  end if;
  insert into public.ai_price_versions (
    version_key, billing_provider, upstream_provider, model_id, upstream_model_id, model_version, modality, rate_category, unit, currency, price,
    published_at, valid_from, valid_to, source_url, source_checked_at, basis, status, catalog_version, origin, supersedes_id, sync_run_id, created_by, note
  ) values (
    v.version_key, v.billing_provider, v.upstream_provider, v.model_id, v.upstream_model_id, v.model_version, v.modality, v.rate_category, v.unit, v.currency, v.price,
    v.published_at, v.valid_from, v.valid_to, v.source_url, v.source_checked_at, v.basis, p_decision, v.catalog_version, 'manual', v.id, v.sync_run_id, auth.uid(),
    coalesce(nullif(btrim(p_note), ''), v.note)
  ) returning id into v_new;
  return v_new;
end;
$$;

revoke all on function public.ai_price_forbid_change() from public, anon, authenticated;
revoke all on function public.ai_price_record_sync(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.ai_price_decide_pending(uuid, text, text) from public, anon, authenticated;
grant execute on function public.ai_price_record_sync(jsonb, jsonb) to service_role;
grant execute on function public.ai_price_decide_pending(uuid, text, text) to service_role;

-- ───────────── carga inicial: catálogo conferido nas fontes oficiais em 29/11/2026 ─────────────
-- As linhas abaixo são idênticas a BOOTSTRAP_PRICE_VERSIONS (src/lib/ai-pricing/catalog.ts); um teste compara as duas.
insert into public.ai_price_versions (
  version_key, billing_provider, upstream_provider, model_id, upstream_model_id, modality, rate_category, unit, currency, price,
  valid_from, valid_to, source_url, source_checked_at, basis, status, catalog_version, origin, note
) values
-- seed:begin
  ('google/gemini-3.8-flash|gemini-developer-api:paid:standard|input|2026-11-29T00:00:00Z|0.75', 'lovable-gateway', 'google', 'google/gemini-3.8-flash', 'gemini-3.8-flash', 'gemini-developer-api:paid:standard', 'input', 'per_1m_tokens', 'USD', 0.75, '2026-11-29T00:00:00Z', '2027-01-01T00:00:00Z', 'https://aistudio.google.com/docs/pricing.md', '2026-11-29T00:00:00Z', 'upstream_list_price', 'validated', '2026-11-29.1', 'seed', 'Tabela paga, aba Standard. A fonte informa o valor até 31/12/2026 e o novo a partir de 01/01/2027.'),
  ('google/gemini-3.8-flash|gemini-developer-api:paid:standard|input|2027-01-01T00:00:00Z|1.5', 'lovable-gateway', 'google', 'google/gemini-3.8-flash', 'gemini-3.8-flash', 'gemini-developer-api:paid:standard', 'input', 'per_1m_tokens', 'USD', 1.5, '2027-01-01T00:00:00Z', null, 'https://aistudio.google.com/docs/pricing.md', '2026-11-29T00:00:00Z', 'upstream_list_price', 'validated', '2026-11-29.1', 'seed', 'Tabela paga, aba Standard. A fonte informa o valor até 31/12/2026 e o novo a partir de 01/01/2027.'),
  ('google/gemini-3.8-flash|gemini-developer-api:paid:standard|output|2026-11-29T00:00:00Z|3.75', 'lovable-gateway', 'google', 'google/gemini-3.8-flash', 'gemini-3.8-flash', 'gemini-developer-api:paid:standard', 'output', 'per_1m_tokens', 'USD', 3.75, '2026-11-29T00:00:00Z', '2027-01-01T00:00:00Z', 'https://aistudio.google.com/docs/pricing.md', '2026-11-29T00:00:00Z', 'upstream_list_price', 'validated', '2026-11-29.1', 'seed', 'Tabela paga, aba Standard. A fonte informa o valor até 31/12/2026 e o novo a partir de 01/01/2027. Inclui tokens de raciocínio.'),
  ('google/gemini-3.8-flash|gemini-developer-api:paid:standard|output|2027-01-01T00:00:00Z|7.5', 'lovable-gateway', 'google', 'google/gemini-3.8-flash', 'gemini-3.8-flash', 'gemini-developer-api:paid:standard', 'output', 'per_1m_tokens', 'USD', 7.5, '2027-01-01T00:00:00Z', null, 'https://aistudio.google.com/docs/pricing.md', '2026-11-29T00:00:00Z', 'upstream_list_price', 'validated', '2026-11-29.1', 'seed', 'Tabela paga, aba Standard. A fonte informa o valor até 31/12/2026 e o novo a partir de 01/01/2027. Inclui tokens de raciocínio.'),
  ('google/gemini-3.8-flash|gemini-developer-api:paid:standard|cache_read|2026-11-29T00:00:00Z|0.075', 'lovable-gateway', 'google', 'google/gemini-3.8-flash', 'gemini-3.8-flash', 'gemini-developer-api:paid:standard', 'cache_read', 'per_1m_tokens', 'USD', 0.075, '2026-11-29T00:00:00Z', '2027-01-01T00:00:00Z', 'https://aistudio.google.com/docs/pricing.md', '2026-11-29T00:00:00Z', 'upstream_list_price', 'validated', '2026-11-29.1', 'seed', 'Tabela paga, aba Standard. A fonte informa o valor até 31/12/2026 e o novo a partir de 01/01/2027.'),
  ('google/gemini-3.8-flash|gemini-developer-api:paid:standard|cache_read|2027-01-01T00:00:00Z|0.15', 'lovable-gateway', 'google', 'google/gemini-3.8-flash', 'gemini-3.8-flash', 'gemini-developer-api:paid:standard', 'cache_read', 'per_1m_tokens', 'USD', 0.15, '2027-01-01T00:00:00Z', null, 'https://aistudio.google.com/docs/pricing.md', '2026-11-29T00:00:00Z', 'upstream_list_price', 'validated', '2026-11-29.1', 'seed', 'Tabela paga, aba Standard. A fonte informa o valor até 31/12/2026 e o novo a partir de 01/01/2027.'),
  ('google/gemini-embedding-2|gemini-developer-api:paid:standard|input|2026-11-29T00:00:00Z|0.2', 'lovable-gateway', 'google', 'google/gemini-embedding-2', 'gemini-embedding-2', 'gemini-developer-api:paid:standard', 'input', 'per_1m_tokens', 'USD', 0.2, '2026-11-29T00:00:00Z', null, 'https://aistudio.google.com/docs/pricing.md', '2026-11-29T00:00:00Z', 'upstream_list_price', 'validated', '2026-11-29.1', 'seed', 'Tabela paga, aba Standard, entrada de texto.'),
  ('openai/gpt-6-astra|openai-api:standard:text-tokens|input|2026-11-29T00:00:00Z|10', 'lovable-gateway', 'openai', 'openai/gpt-6-astra', 'gpt-6-astra', 'openai-api:standard:text-tokens', 'input', 'per_1m_tokens', 'USD', 10, '2026-11-29T00:00:00Z', null, 'https://developers.openai.com/api/docs/models/gpt-6-astra.md', '2026-11-29T00:00:00Z', 'upstream_list_price', 'validated', '2026-11-29.1', 'seed', 'Tarifa padrão; pedidos acima de 272 mil tokens de entrada têm multiplicador próprio na fonte.'),
  ('openai/gpt-6-astra|openai-api:standard:text-tokens|cache_read|2026-11-29T00:00:00Z|1', 'lovable-gateway', 'openai', 'openai/gpt-6-astra', 'gpt-6-astra', 'openai-api:standard:text-tokens', 'cache_read', 'per_1m_tokens', 'USD', 1, '2026-11-29T00:00:00Z', null, 'https://developers.openai.com/api/docs/models/gpt-6-astra.md', '2026-11-29T00:00:00Z', 'upstream_list_price', 'validated', '2026-11-29.1', 'seed', null),
  ('openai/gpt-6-astra|openai-api:standard:text-tokens|cache_write|2026-11-29T00:00:00Z|12.5', 'lovable-gateway', 'openai', 'openai/gpt-6-astra', 'gpt-6-astra', 'openai-api:standard:text-tokens', 'cache_write', 'per_1m_tokens', 'USD', 12.5, '2026-11-29T00:00:00Z', null, 'https://developers.openai.com/api/docs/models/gpt-6-astra.md', '2026-11-29T00:00:00Z', 'upstream_list_price', 'validated', '2026-11-29.1', 'seed', null),
  ('openai/gpt-6-astra|openai-api:standard:text-tokens|output|2026-11-29T00:00:00Z|50', 'lovable-gateway', 'openai', 'openai/gpt-6-astra', 'gpt-6-astra', 'openai-api:standard:text-tokens', 'output', 'per_1m_tokens', 'USD', 50, '2026-11-29T00:00:00Z', null, 'https://developers.openai.com/api/docs/models/gpt-6-astra.md', '2026-11-29T00:00:00Z', 'upstream_list_price', 'validated', '2026-11-29.1', 'seed', null)
-- seed:end
on conflict (version_key, status) do nothing;

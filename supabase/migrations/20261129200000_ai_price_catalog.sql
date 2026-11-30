-- CATÁLOGO DE PREÇOS DE IA (Etapa Financeira 1). Espelho, no banco, do catálogo versionado do código
-- (`src/lib/ai-pricing/price-catalog.ts`): uma linha por versão de preço, SOMENTE ACRÉSCIMO.
--
-- Identidade de um preço: rota + modelo + modalidade + categoria + início da vigência + revisão (única).
-- Quem grava: só o dono da tabela, por migration. Nenhum papel de aplicação tem INSERT/UPDATE/DELETE; `service_role`
-- só lê. `sandbox_exec` (que recebe INSERT por privilégio padrão em toda tabela nova e ignora RLS) é revogado aqui.
-- UPDATE, DELETE e TRUNCATE são recusados por gatilho para qualquer papel. Correção de preço = nova REVISÃO.
-- Os valores são o preço de tabela oficial do provedor de origem; custo calculado com eles não é cobrança confirmada.
-- Não altera nenhum objeto existente, não agenda nada e pode ser reexecutada.

begin;

create table if not exists public.ai_price_versions (
  version_key text primary key,
  route text not null,
  upstream_provider text not null,
  model_id text not null,
  upstream_model_id text not null,
  modality text not null,
  rate_category text not null,
  unit text not null default 'per_1m_tokens',
  currency text not null default 'USD',
  price numeric not null,
  valid_from timestamptz not null,
  valid_to timestamptz,
  revision integer not null default 1,
  supersedes_key text references public.ai_price_versions (version_key),
  source_url text not null,
  source_checked_at timestamptz not null,
  basis text not null default 'upstream_list_price',
  catalog_version text not null,
  origin text not null,
  note text,
  created_at timestamptz not null default now(),
  constraint ai_price_versions_identity unique (route, model_id, modality, rate_category, valid_from, revision),
  constraint ai_price_versions_key_check check (
    version_key = route || '|' || model_id || '|' || modality || '|' || rate_category || '|'
      || to_char(valid_from at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') || '|r' || revision::text),
  constraint ai_price_versions_slug_check check (
    route ~ '^[a-z0-9][a-z0-9._:/-]{0,95}$' and upstream_provider ~ '^[a-z0-9][a-z0-9._:/-]{0,95}$'
    and model_id ~ '^[a-z0-9][a-z0-9._:/-]{0,95}$' and upstream_model_id ~ '^[a-z0-9][a-z0-9._:/-]{0,95}$'
    and modality ~ '^[a-z0-9][a-z0-9._:/-]{0,95}$'),
  constraint ai_price_versions_category_check check (rate_category in ('input', 'output', 'cache_read', 'cache_write')),
  constraint ai_price_versions_unit_check check (unit = 'per_1m_tokens' and currency = 'USD' and basis = 'upstream_list_price'),
  constraint ai_price_versions_price_check check (price > 0 and price = round(price, 6)),
  constraint ai_price_versions_validity_check check (valid_to is null or valid_to > valid_from),
  constraint ai_price_versions_revision_check check (
    revision >= 1 and ((revision = 1 and supersedes_key is null) or (revision > 1 and supersedes_key is not null))),
  constraint ai_price_versions_source_check check (source_url ~ '^https://[a-z0-9.-]+/'),
  constraint ai_price_versions_catalog_version_check check (catalog_version ~ '^\d{4}-\d{2}-\d{2}\.\d+$'),
  constraint ai_price_versions_origin_check check (origin in ('seed', 'sync', 'manual')),
  constraint ai_price_versions_note_check check (note is null or length(note) between 1 and 300)
);

create index if not exists ai_price_versions_lookup_idx
  on public.ai_price_versions (route, model_id, modality, rate_category, valid_from desc, revision desc);

-- Guarda da tabela. INSERT: só o dono da tabela (migration); revisão em sequência e vinculada à anterior; a mesma
-- versão reenviada sem diferença é ignorada (reexecução da migration); com diferença é recusada. UPDATE/DELETE/TRUNCATE:
-- sempre recusados.
create or replace function public.ai_price_versions_guard()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  v_owner name;
  v_existing public.ai_price_versions;
  v_last public.ai_price_versions;
begin
  if tg_op <> 'INSERT' then
    raise exception 'ai_price_versions é somente de acréscimo: % recusado', tg_op using errcode = '42501';
  end if;
  select r.rolname into v_owner from pg_catalog.pg_class c join pg_catalog.pg_roles r on r.oid = c.relowner
   where c.oid = 'public.ai_price_versions'::regclass;
  if current_user <> v_owner then
    raise exception 'ai_price_versions só recebe versões por migration (papel %)', current_user using errcode = '42501';
  end if;
  select * into v_existing from public.ai_price_versions where version_key = new.version_key;
  if found then
    if (v_existing.price, v_existing.valid_to, v_existing.supersedes_key, v_existing.source_url, v_existing.upstream_provider, v_existing.upstream_model_id)
       is distinct from (new.price, new.valid_to, new.supersedes_key, new.source_url, new.upstream_provider, new.upstream_model_id) then
      raise exception 'versão de preço % já existe com outro conteúdo: publique uma revisão', new.version_key using errcode = '23505';
    end if;
    return null;
  end if;
  select * into v_last from public.ai_price_versions
   where route = new.route and model_id = new.model_id and modality = new.modality
     and rate_category = new.rate_category and valid_from = new.valid_from
   order by revision desc limit 1;
  if not found then
    if new.revision <> 1 then
      raise exception 'primeira versão de % deve ser a revisão 1', new.version_key using errcode = '23514';
    end if;
  elsif new.revision <> v_last.revision + 1 or new.supersedes_key is distinct from v_last.version_key then
    raise exception 'revisão % fora de sequência ou sem vínculo com %', new.version_key, v_last.version_key using errcode = '23514';
  end if;
  return new;
end $$;

drop trigger if exists ai_price_versions_guard_rows on public.ai_price_versions;
create trigger ai_price_versions_guard_rows
  before insert or update or delete on public.ai_price_versions
  for each row execute function public.ai_price_versions_guard();
drop trigger if exists ai_price_versions_guard_truncate on public.ai_price_versions;
create trigger ai_price_versions_guard_truncate
  before truncate on public.ai_price_versions
  for each statement execute function public.ai_price_versions_guard();

-- Tarifas aplicáveis num instante (mesma regra de `resolveModelRates` no código): por categoria, a revisão mais recente
-- da versão de maior início de vigência já iniciada; se essa versão tem fim e o instante já passou dele, a categoria
-- não devolve linha (preço vencido nunca é usado).
create or replace function public.ai_price_rates_at(p_route text, p_model_id text, p_modality text, p_at timestamptz)
returns table (rate_category text, version_key text, price numeric, valid_from timestamptz, valid_to timestamptz)
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select s.rate_category, s.version_key, s.price, s.valid_from, s.valid_to
    from (
      select distinct on (v.rate_category) v.rate_category, v.version_key, v.price, v.valid_from, v.valid_to
        from public.ai_price_versions v
       where v.route = p_route and v.model_id = p_model_id and v.modality = p_modality and v.valid_from <= p_at
       order by v.rate_category, v.valid_from desc, v.revision desc
    ) s
   where s.valid_to is null or p_at < s.valid_to;
$$;

alter table public.ai_price_versions enable row level security;
revoke all on public.ai_price_versions from public, anon, authenticated, service_role;
grant select on public.ai_price_versions to service_role;
revoke all on function public.ai_price_versions_guard() from public, anon, authenticated, service_role;
revoke all on function public.ai_price_rates_at(text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.ai_price_rates_at(text, text, text, timestamptz) to service_role;
do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'sandbox_exec') then
    revoke all on public.ai_price_versions from sandbox_exec;
    revoke all on function public.ai_price_versions_guard() from sandbox_exec;
    revoke all on function public.ai_price_rates_at(text, text, text, timestamptz) from sandbox_exec;
  end if;
end $$;

-- catalog:begin
insert into public.ai_price_versions (version_key, route, upstream_provider, model_id, upstream_model_id, modality, rate_category, price, valid_from, valid_to, revision, supersedes_key, source_url, source_checked_at, catalog_version, origin, note) values
  ('lovable-gateway|google/gemini-3.8-flash|gemini-developer-api:paid:standard|input|2026-11-29T00:00:00Z|r1', 'lovable-gateway', 'google', 'google/gemini-3.8-flash', 'gemini-3.8-flash', 'gemini-developer-api:paid:standard', 'input', 0.75, '2026-11-29T00:00:00Z', '2027-01-01T00:00:00Z', 1, null, 'https://aistudio.google.com/docs/pricing.md', '2026-11-29T00:00:00Z', '2026-11-30.1', 'seed', null),
  ('lovable-gateway|google/gemini-3.8-flash|gemini-developer-api:paid:standard|input|2027-01-01T00:00:00Z|r1', 'lovable-gateway', 'google', 'google/gemini-3.8-flash', 'gemini-3.8-flash', 'gemini-developer-api:paid:standard', 'input', 1.5, '2027-01-01T00:00:00Z', null, 1, null, 'https://aistudio.google.com/docs/pricing.md', '2026-11-29T00:00:00Z', '2026-11-30.1', 'seed', null),
  ('lovable-gateway|google/gemini-3.8-flash|gemini-developer-api:paid:standard|output|2026-11-29T00:00:00Z|r1', 'lovable-gateway', 'google', 'google/gemini-3.8-flash', 'gemini-3.8-flash', 'gemini-developer-api:paid:standard', 'output', 3.75, '2026-11-29T00:00:00Z', '2027-01-01T00:00:00Z', 1, null, 'https://aistudio.google.com/docs/pricing.md', '2026-11-29T00:00:00Z', '2026-11-30.1', 'seed', 'Inclui os tokens de raciocínio.'),
  ('lovable-gateway|google/gemini-3.8-flash|gemini-developer-api:paid:standard|output|2027-01-01T00:00:00Z|r1', 'lovable-gateway', 'google', 'google/gemini-3.8-flash', 'gemini-3.8-flash', 'gemini-developer-api:paid:standard', 'output', 7.5, '2027-01-01T00:00:00Z', null, 1, null, 'https://aistudio.google.com/docs/pricing.md', '2026-11-29T00:00:00Z', '2026-11-30.1', 'seed', 'Inclui os tokens de raciocínio.'),
  ('lovable-gateway|google/gemini-3.8-flash|gemini-developer-api:paid:standard|cache_read|2026-11-29T00:00:00Z|r1', 'lovable-gateway', 'google', 'google/gemini-3.8-flash', 'gemini-3.8-flash', 'gemini-developer-api:paid:standard', 'cache_read', 0.075, '2026-11-29T00:00:00Z', '2027-01-01T00:00:00Z', 1, null, 'https://aistudio.google.com/docs/pricing.md', '2026-11-29T00:00:00Z', '2026-11-30.1', 'seed', null),
  ('lovable-gateway|google/gemini-3.8-flash|gemini-developer-api:paid:standard|cache_read|2027-01-01T00:00:00Z|r1', 'lovable-gateway', 'google', 'google/gemini-3.8-flash', 'gemini-3.8-flash', 'gemini-developer-api:paid:standard', 'cache_read', 0.15, '2027-01-01T00:00:00Z', null, 1, null, 'https://aistudio.google.com/docs/pricing.md', '2026-11-29T00:00:00Z', '2026-11-30.1', 'seed', null),
  ('lovable-gateway|google/gemini-embedding-2|gemini-developer-api:paid:standard|input|2026-11-29T00:00:00Z|r1', 'lovable-gateway', 'google', 'google/gemini-embedding-2', 'gemini-embedding-2', 'gemini-developer-api:paid:standard', 'input', 0.2, '2026-11-29T00:00:00Z', null, 1, null, 'https://aistudio.google.com/docs/pricing.md', '2026-11-29T00:00:00Z', '2026-11-30.1', 'seed', 'Entrada de texto.'),
  ('lovable-gateway|openai/gpt-6-astra|openai-api:standard:text-tokens|input|2026-11-29T00:00:00Z|r1', 'lovable-gateway', 'openai', 'openai/gpt-6-astra', 'gpt-6-astra', 'openai-api:standard:text-tokens', 'input', 10, '2026-11-29T00:00:00Z', null, 1, null, 'https://developers.openai.com/api/docs/models/gpt-6-astra.md', '2026-11-29T00:00:00Z', '2026-11-30.1', 'seed', null),
  ('lovable-gateway|openai/gpt-6-astra|openai-api:standard:text-tokens|output|2026-11-29T00:00:00Z|r1', 'lovable-gateway', 'openai', 'openai/gpt-6-astra', 'gpt-6-astra', 'openai-api:standard:text-tokens', 'output', 50, '2026-11-29T00:00:00Z', null, 1, null, 'https://developers.openai.com/api/docs/models/gpt-6-astra.md', '2026-11-29T00:00:00Z', '2026-11-30.1', 'seed', null),
  ('lovable-gateway|openai/gpt-6-astra|openai-api:standard:text-tokens|cache_read|2026-11-29T00:00:00Z|r1', 'lovable-gateway', 'openai', 'openai/gpt-6-astra', 'gpt-6-astra', 'openai-api:standard:text-tokens', 'cache_read', 1, '2026-11-29T00:00:00Z', null, 1, null, 'https://developers.openai.com/api/docs/models/gpt-6-astra.md', '2026-11-29T00:00:00Z', '2026-11-30.1', 'seed', null),
  ('lovable-gateway|openai/gpt-6-astra|openai-api:standard:text-tokens|cache_write|2026-11-29T00:00:00Z|r1', 'lovable-gateway', 'openai', 'openai/gpt-6-astra', 'gpt-6-astra', 'openai-api:standard:text-tokens', 'cache_write', 12.5, '2026-11-29T00:00:00Z', null, 1, null, 'https://developers.openai.com/api/docs/models/gpt-6-astra.md', '2026-11-29T00:00:00Z', '2026-11-30.1', 'seed', null)
on conflict (version_key) do nothing;
-- catalog:end

commit;

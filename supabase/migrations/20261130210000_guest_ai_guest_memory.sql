-- ConciergeIA Guest AI · MEMÓRIA DO HÓSPEDE RECORRENTE — ESTRUTURA (diretriz do titular de 06/11/2026; revisão de 30/11/2026).
-- Substitui a `20261106230000_guest_ai_guest_profiles.sql`, que nunca foi aplicada em produção e saiu do repositório.
-- Esta migration NÃO agenda, NÃO ativa e NÃO executa nenhum processamento. A ativação está em `ops/guest-memory/`
-- e depende de autorização específica do titular.
--
-- Princípios:
--   · FINANCEIRO: nenhum controle próprio; nenhuma coluna ou parâmetro em dólar. O custo de cada chamada vive só no
--     livro financeiro (`ai_cost_ledger`, origem `guest_memory.stay_summary`), sob o orçamento existente.
--   · NUNCA FICAR SEM RESUMO: recusa sem chamada é ADIAMENTO; falha com chamada conta tentativa e reagenda (próxima
--     hora; a partir da 3ª, uma vez por dia). Não existe esgotamento definitivo.
--   · SEGURANÇA: uma transação; nenhum papel de aplicação com privilégio de tabela; conferência final que ABORTA.
--
-- Pontos de desenho (revisão de 30/11/2026):
--   1. RESERVA ↔ TITULAR ↔ PERFIL: o servidor não informa mais conta nem perfil. O banco lê as âncoras do titular na
--      própria reserva da Channex, resolve o perfil e o grava na execução; a leitura da avaliação interna e a gravação
--      do resumo conferem de novo esse vínculo. As funções de identidade deixam de ser chamáveis pelo servidor.
--   2. GRAVAÇÃO ATÔMICA: a linha da execução é travada (FOR UPDATE), a posse é conferida pelo relógio real e a
--      estadia é concluída na mesma transação. Worker com posse vencida ou substituída não grava.
--   3. D3: a elegibilidade parte da ativação da IA do imóvel, não da ativação da memória. Sai a tabela do marco de
--      ativação; entra o histórico de períodos com a IA ligada por anúncio, mantido por gatilho, sem inventar datas.
--   4. ORIGEM: só reserva gravada pela Channex (`source = 'channex'`) entra na fila.
--   5. FILA: estadia nunca processada passa à frente das reagendadas; função de acompanhamento com alertas (D5).
-- Sem sequências (todas as chaves são uuid). Sem agendamento, sem ativação: nada aqui executa processamento.
begin;

-- Só se aplica a um banco SEM a estrutura da versão anterior (ela nunca foi aplicada em produção). Se existir, aborta:
-- aplicar por cima deixaria funções antigas, com parâmetros em dólar, convivendo com as novas.
do $pre$
begin
  if pg_catalog.to_regprocedure('public.guest_ai_claim_stay_memory(uuid, uuid, integer, numeric, numeric)') is not null
     or pg_catalog.to_regprocedure('public.guest_ai_finish_stay_memory(uuid, uuid, text, text, numeric)') is not null
     or exists (select 1 from pg_catalog.pg_attribute a
                 where a.attrelid = pg_catalog.to_regclass('public.guest_ai_stay_memory_attempts')
                   and a.attname in ('reserved_usd', 'spent_usd') and not a.attisdropped) then
    raise exception 'memória do hóspede: estrutura da versão anterior encontrada; esta migration só se aplica a um banco sem ela'
      using errcode = '55000';
  end if;
  -- proposta v1 (documento de revisão de 30/11/2026): mesmos nomes, assinaturas e tabelas diferentes
  if pg_catalog.to_regclass('public.guest_ai_stay_memory_activation') is not null
     or pg_catalog.to_regprocedure('public.guest_ai_stay_memory_window(uuid)') is not null
     or pg_catalog.to_regprocedure('public.guest_ai_claim_stay_memory(uuid, uuid, integer)') is not null then
    raise exception 'memória do hóspede: estrutura da proposta v1 encontrada; aplique antes ops/guest-memory/00-remover-proposta-v1.sql'
      using errcode = '55000';
  end if;
end
$pre$;

create table if not exists public.guest_ai_guest_profiles (
  canonical_id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  ota_account_ids text[] not null default '{}',
  phones text[] not null default '{}',
  guest_name text,
  behavioral_notes jsonb not null default '[]'::jsonb,
  internal_assessment jsonb not null default '{}'::jsonb,
  stay_summaries jsonb not null default '[]'::jsonb,
  stay_count integer not null default 0,
  last_stay_checkout date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint guest_ai_guest_profiles_notes_shape check (
    jsonb_typeof(behavioral_notes) = 'array' and jsonb_array_length(behavioral_notes) <= 20
  ),
  constraint guest_ai_guest_profiles_assessment_shape check (jsonb_typeof(internal_assessment) = 'object'),
  constraint guest_ai_guest_profiles_stays_shape check (
    jsonb_typeof(stay_summaries) = 'array' and jsonb_array_length(stay_summaries) <= 100
  ),
  constraint guest_ai_guest_profiles_stay_count check (stay_count >= 0),
  constraint guest_ai_guest_profiles_name_len check (guest_name is null or char_length(guest_name) <= 200),
  constraint guest_ai_guest_profiles_tenant_key unique (tenant_id, canonical_id)
);
create index if not exists guest_ai_guest_profiles_tenant_idx on public.guest_ai_guest_profiles (tenant_id);

-- A identidade só pode apontar para um perfil DA MESMA CONTA: a chave estrangeira leva a conta junto.
create table if not exists public.guest_ai_guest_identities (
  tenant_id uuid not null,
  kind text not null check (kind in ('ota', 'phone')),
  value text not null,
  canonical_id uuid not null,
  status text not null default 'active' check (status in ('active', 'conflict')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, kind, value),
  constraint guest_ai_guest_identities_profile_fk foreign key (tenant_id, canonical_id)
    references public.guest_ai_guest_profiles (tenant_id, canonical_id) on delete cascade,
  constraint guest_ai_guest_identities_value_shape check (
    (kind = 'ota' and value ~ '^[a-z][a-z0-9_]{1,31}:[A-Za-z0-9_-]{1,64}$')
    or (kind = 'phone' and value ~ '^\+[1-9][0-9]{7,14}$')
  )
);
create index if not exists guest_ai_guest_identities_profile_idx on public.guest_ai_guest_identities (canonical_id);

-- Controle do processo pós-checkout. Uma linha por reserva (estado atual) + uma linha por ciclo (auditoria).
-- NENHUM valor em dólar: o custo de cada chamada está no livro financeiro, ligado pela reserva e pelo rastro
-- `gm-<lease_token>` do ciclo. `attempts` = ciclos em que uma chamada saiu para o provedor sem gerar resumo;
-- `deferrals` = ciclos encerrados sem chamada. `canonical_id` = perfil do TITULAR desta reserva, definido pelo
-- banco a partir dos dados da Channex (nunca informado pelo servidor); a chave estrangeira leva a conta junto.
create table if not exists public.guest_ai_stay_memory_runs (
  reservation_id uuid primary key,
  tenant_id uuid not null,
  canonical_id uuid,
  status text not null check (status in ('processing', 'waiting', 'done', 'skipped')),
  reason text check (reason is null or char_length(reason) <= 64),
  attempts integer not null default 0 check (attempts >= 0),
  deferrals integer not null default 0 check (deferrals >= 0),
  cycles integer not null default 0 check (cycles >= 0),
  next_attempt_at timestamptz,
  lease_token uuid,
  lease_expires_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint guest_ai_stay_memory_runs_lease check (
    (status = 'processing') = (lease_token is not null and lease_expires_at is not null)
  ),
  constraint guest_ai_stay_memory_runs_waiting check ((status = 'waiting') = (next_attempt_at is not null)),
  constraint guest_ai_stay_memory_runs_profile_fk foreign key (tenant_id, canonical_id)
    references public.guest_ai_guest_profiles (tenant_id, canonical_id)
);
create index if not exists guest_ai_stay_memory_runs_due_idx on public.guest_ai_stay_memory_runs (next_attempt_at)
  where status = 'waiting';
create table if not exists public.guest_ai_stay_memory_attempts (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null,
  tenant_id uuid not null,
  cycle integer not null check (cycle >= 1),
  lease_token uuid not null unique,
  call_sent boolean,
  outcome text check (outcome is null or outcome in ('done', 'skipped', 'failed', 'deferred', 'abandoned')),
  reason text check (reason is null or char_length(reason) <= 64),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  constraint guest_ai_stay_memory_attempts_closed check ((finished_at is null) = (outcome is null))
);
create index if not exists guest_ai_stay_memory_attempts_res_idx on public.guest_ai_stay_memory_attempts (reservation_id);

-- Histórico dos períodos em que a IA esteve LIGADA em cada anúncio (decisão D3). A tabela do anúncio só guarda a
-- última alternância; daqui em diante cada liga/desliga fica registrado pelo banco, com o relógio do banco.
-- `basis` diz de onde veio o início do período — nenhuma data é inventada:
--   last_toggle    data da última alternância já gravada no anúncio (carga inicial, anúncio ligado);
--   observed_on    anúncio ligado sem data de alternância: só se sabe que está ligado no instante da carga inicial;
--   owner_declared início informado pelo titular (decisão registrada);
--   recorded       alternância registrada pelo gatilho, no momento em que aconteceu.
create table if not exists public.guest_ai_listing_ai_periods (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null,
  property_id uuid not null,
  on_from timestamptz not null,
  on_to timestamptz,
  basis text not null check (basis in ('last_toggle', 'observed_on', 'owner_declared', 'recorded')),
  recorded_at timestamptz not null default now(),
  constraint guest_ai_listing_ai_periods_order check (on_to is null or on_to > on_from)
);
create unique index if not exists guest_ai_listing_ai_periods_open_idx on public.guest_ai_listing_ai_periods (listing_id)
  where on_to is null;
create index if not exists guest_ai_listing_ai_periods_property_idx on public.guest_ai_listing_ai_periods (property_id, on_from);

alter table public.guest_ai_guest_profiles enable row level security;
alter table public.guest_ai_guest_identities enable row level security;
alter table public.guest_ai_stay_memory_runs enable row level security;
alter table public.guest_ai_stay_memory_attempts enable row level security;
alter table public.guest_ai_listing_ai_periods enable row level security;

-- Telefone em E.164 a partir do que a Channex entrega ('+55 47 9...', '5547...', '0055...').
-- Sem DDI comprovado não há palpite: 8 a 15 dígitos depois de remover '00' inicial; senão NULL.
create or replace function public.guest_ai_normalize_phone(p_phone text)
returns text
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select case
    when d ~ '^[1-9][0-9]{7,14}$' then '+' || d
    else null
  end
  from (select regexp_replace(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '^00', '') as d) s
$$;

-- Nomes compatíveis só com correspondência SUBSTANCIAL (sem acento, sem caixa, por palavra inteira):
--   · as palavras do nome menor (pelo menos duas) estão todas no outro ("João Pedro" ⊂ "João Pedro Alves"); ou
--   · mesmo primeiro nome E pelo menos um sobrenome em comum ("Ana Paula Ribeiro" × "Ana Souza Ribeiro").
-- Só o primeiro nome igual NÃO basta ("Carlos Silva" × "Carlos Junior"). Nome ausente ⇒ incompatível.
create or replace function public.guest_ai_guest_name_compatible(a text, b text)
returns boolean
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  with n as (
    select
      array_remove(string_to_array(btrim(regexp_replace(lower(translate(coalesce(a, ''),
        'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ', 'aaaaaaaaaaeeeeeeeeiiiiiiiioooooooooouuuuuuuuccnn')),
        '[^a-z]+', ' ', 'g')), ' '), '') as x,
      array_remove(string_to_array(btrim(regexp_replace(lower(translate(coalesce(b, ''),
        'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ', 'aaaaaaaaaaeeeeeeeeiiiiiiiioooooooooouuuuuuuuccnn')),
        '[^a-z]+', ' ', 'g')), ' '), '') as y
  )
  select case
    when cardinality(x) = 0 or cardinality(y) = 0 then false
    when least(cardinality(x), cardinality(y)) >= 2 and (x <@ y or y <@ x) then true
    when cardinality(x) >= 2 and cardinality(y) >= 2 and x[1] = y[1]
         and x[2:cardinality(x)] && y[2:cardinality(y)] then true
    else false
  end
  from n
$$;

-- Vincula UMA identidade a um perfil (uso do worker de sincronização; nunca do navegador).
-- Resultados: linked | already_linked | taken (conta OTA de outro perfil) | matches_other_profile
-- (telefone de outro perfil com nome compatível: o chamador decide a unificação) | conflict (telefone
-- reciclado: nomes incompatíveis ⇒ o telefone deixa de identificar qualquer perfil) | invalid.
create or replace function public.guest_ai_link_guest_identity(
  p_tenant_id uuid, p_canonical_id uuid, p_kind text, p_value text, p_guest_name text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_profile public.guest_ai_guest_profiles;
  v_other public.guest_ai_guest_profiles;
  v_ident public.guest_ai_guest_identities;
  v_value text;
begin
  if p_tenant_id is null or p_canonical_id is null or p_kind not in ('ota', 'phone') or p_value is null then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  v_value := case when p_kind = 'phone' then public.guest_ai_normalize_phone(p_value) else lower(btrim(p_value)) end;
  if v_value is null
     or (p_kind = 'ota' and v_value !~ '^[a-z][a-z0-9_]{1,31}:[a-z0-9_-]{1,64}$') then
    return jsonb_build_object('result', 'invalid', 'reason', 'value');
  end if;
  select * into v_profile from public.guest_ai_guest_profiles
   where canonical_id = p_canonical_id and tenant_id = p_tenant_id for update;
  if not found then
    return jsonb_build_object('result', 'invalid', 'reason', 'profile');
  end if;

  perform pg_advisory_xact_lock(hashtext('guest_ai_identity'), hashtext(p_tenant_id::text || '|' || p_kind || '|' || v_value));
  select * into v_ident from public.guest_ai_guest_identities
   where tenant_id = p_tenant_id and kind = p_kind and value = v_value for update;

  if not found then
    insert into public.guest_ai_guest_identities (tenant_id, kind, value, canonical_id)
    values (p_tenant_id, p_kind, v_value, p_canonical_id);
    update public.guest_ai_guest_profiles
       set ota_account_ids = case when p_kind = 'ota' then array(select distinct unnest(ota_account_ids || v_value)) else ota_account_ids end,
           phones = case when p_kind = 'phone' then array(select distinct unnest(phones || v_value)) else phones end,
           updated_at = now()
     where canonical_id = p_canonical_id;
    return jsonb_build_object('result', 'linked', 'canonical_id', p_canonical_id);
  end if;

  if v_ident.status = 'conflict' then
    return jsonb_build_object('result', 'conflict');
  end if;
  if v_ident.canonical_id = p_canonical_id then
    return jsonb_build_object('result', 'already_linked', 'canonical_id', p_canonical_id);
  end if;
  if p_kind = 'ota' then
    return jsonb_build_object('result', 'taken', 'canonical_id', v_ident.canonical_id);
  end if;

  select * into v_other from public.guest_ai_guest_profiles where canonical_id = v_ident.canonical_id;
  if public.guest_ai_guest_name_compatible(v_other.guest_name, coalesce(p_guest_name, v_profile.guest_name)) then
    return jsonb_build_object('result', 'matches_other_profile', 'canonical_id', v_ident.canonical_id);
  end if;
  -- número reciclado: ninguém passa a ser identificado por ele
  update public.guest_ai_guest_identities
     set status = 'conflict', updated_at = now()
   where tenant_id = p_tenant_id and kind = p_kind and value = v_value;
  update public.guest_ai_guest_profiles
     set phones = array_remove(phones, v_value), updated_at = now()
   where canonical_id = v_ident.canonical_id;
  return jsonb_build_object('result', 'conflict');
end
$$;

-- Resolução (somente leitura): conta OTA primeiro; depois telefone ATIVO. Telefones que apontam para
-- perfis diferentes ⇒ conflict (nunca escolhe um). Tudo restrito ao tenant informado.
create or replace function public.guest_ai_resolve_guest_profile(
  p_tenant_id uuid, p_ota_account_id text, p_phones text[])
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_id uuid;
  v_ids uuid[];
  v_phones text[];
begin
  if p_tenant_id is null then
    return jsonb_build_object('result', 'invalid');
  end if;
  if p_ota_account_id is not null then
    select canonical_id into v_id from public.guest_ai_guest_identities
     where tenant_id = p_tenant_id and kind = 'ota' and value = lower(btrim(p_ota_account_id)) and status = 'active';
    if found then
      return jsonb_build_object('result', 'found', 'canonical_id', v_id, 'via', 'ota');
    end if;
  end if;
  select array_agg(distinct x) into v_phones
    from (select public.guest_ai_normalize_phone(p) as x from unnest(coalesce(p_phones, '{}'::text[])) p) s
   where x is not null;
  if v_phones is null then
    return jsonb_build_object('result', 'not_found');
  end if;
  if exists (select 1 from public.guest_ai_guest_identities
              where tenant_id = p_tenant_id and kind = 'phone' and value = any (v_phones) and status = 'conflict') then
    return jsonb_build_object('result', 'conflict');
  end if;
  select array_agg(distinct canonical_id) into v_ids from public.guest_ai_guest_identities
   where tenant_id = p_tenant_id and kind = 'phone' and value = any (v_phones) and status = 'active';
  if v_ids is null then
    return jsonb_build_object('result', 'not_found');
  end if;
  if cardinality(v_ids) > 1 then
    return jsonb_build_object('result', 'conflict');
  end if;
  return jsonb_build_object('result', 'found', 'canonical_id', v_ids[1], 'via', 'phone');
end
$$;

-- Garante o perfil do TITULAR de uma reserva da Channex (processo pós-checkout).
-- Só identidades do titular: conta OTA e telefones oficiais. Resolução: conta OTA; senão telefone ativo com
-- nome compatível; senão cria. Telefones em conflito não criam perfil órfão (sem âncora válida ⇒ skipped).
create or replace function public.guest_ai_upsert_titular_profile(
  p_tenant_id uuid, p_ota_account_id text, p_phones text[], p_guest_name text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ota text := nullif(lower(btrim(coalesce(p_ota_account_id, ''))), '');
  v_phones text[];
  v_res jsonb;
  v_id uuid;
  v_created boolean := false;
  v_name text := nullif(btrim(coalesce(p_guest_name, '')), '');
  p text;
begin
  if p_tenant_id is null then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  if v_ota is not null and v_ota !~ '^[a-z][a-z0-9_]{1,31}:[a-z0-9_-]{1,64}$' then
    v_ota := null;
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_phones
    from (select public.guest_ai_normalize_phone(ph) as x from unnest(coalesce(p_phones, '{}'::text[])) ph) s
   where x is not null;
  if v_ota is null and cardinality(v_phones) = 0 then
    return jsonb_build_object('result', 'skipped', 'reason', 'no_anchor');
  end if;
  perform pg_advisory_xact_lock(hashtext('guest_ai_titular'), hashtext(p_tenant_id::text));

  v_res := public.guest_ai_resolve_guest_profile(p_tenant_id, v_ota, v_phones);
  if v_res ->> 'result' = 'found' then
    v_id := (v_res ->> 'canonical_id')::uuid;
    if v_res ->> 'via' = 'phone' and not exists (
      select 1 from public.guest_ai_guest_profiles g
       where g.canonical_id = v_id and public.guest_ai_guest_name_compatible(g.guest_name, v_name)) then
      v_id := null; -- telefone de outra pessoa (nome incompatível): não reaproveita o perfil
    end if;
  elsif v_res ->> 'result' = 'conflict' and v_ota is null then
    return jsonb_build_object('result', 'skipped', 'reason', 'conflict');
  end if;

  if v_id is null then
    insert into public.guest_ai_guest_profiles (tenant_id, guest_name) values (p_tenant_id, left(v_name, 200))
    returning canonical_id into v_id;
    v_created := true;
  else
    update public.guest_ai_guest_profiles
       set guest_name = coalesce(guest_name, left(v_name, 200)), updated_at = now()
     where canonical_id = v_id;
  end if;

  if v_ota is not null then
    perform public.guest_ai_link_guest_identity(p_tenant_id, v_id, 'ota', v_ota, v_name);
  end if;
  foreach p in array v_phones loop
    perform public.guest_ai_link_guest_identity(p_tenant_id, v_id, 'phone', p, v_name);
  end loop;
  return jsonb_build_object('result', 'ok', 'canonical_id', v_id, 'created', v_created);
end
$$;

-- ───────────────────────── IA LIGADA: histórico por anúncio e leitura por imóvel ─────────────────────────
-- Gatilho no anúncio: abre o período quando a IA é ligada e fecha quando é desligada (ou o anúncio muda de imóvel
-- ou é removido). Só grava no histórico; nunca altera o anúncio.
create or replace function public.guest_ai_listing_ai_periods_track()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := clock_timestamp();
begin
  if tg_op in ('UPDATE', 'DELETE') and old.airbnb_ai_enabled
     and (tg_op = 'DELETE' or not new.airbnb_ai_enabled or new.property_id is distinct from old.property_id) then
    delete from public.guest_ai_listing_ai_periods p where p.listing_id = old.id and p.on_to is null and p.on_from >= v_now;
    update public.guest_ai_listing_ai_periods p set on_to = v_now where p.listing_id = old.id and p.on_to is null;
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.airbnb_ai_enabled
     and (tg_op = 'INSERT' or not old.airbnb_ai_enabled or new.property_id is distinct from old.property_id) then
    insert into public.guest_ai_listing_ai_periods (listing_id, property_id, on_from, basis)
    values (new.id, new.property_id, v_now, 'recorded')
    on conflict do nothing;
  end if;
  return null;
end
$$;
create or replace trigger guest_ai_listing_ai_periods_track
  after insert or delete or update of airbnb_ai_enabled, property_id on public.property_listing_raw_data
  for each row execute function public.guest_ai_listing_ai_periods_track();

-- Carga inicial: só o que o banco consegue afirmar. Anúncio ligado com data de alternância ⇒ período desde essa data;
-- anúncio ligado sem data ⇒ período desde AGORA. Anúncio desligado ⇒ nada (o passado dele é desconhecido).
insert into public.guest_ai_listing_ai_periods (listing_id, property_id, on_from, basis)
select l.id, l.property_id, least(coalesce(l.airbnb_ai_toggled_at, now()), now()),
       case when l.airbnb_ai_toggled_at is not null then 'last_toggle' else 'observed_on' end
  from public.property_listing_raw_data l
 where l.airbnb_ai_enabled
   and not exists (select 1 from public.guest_ai_listing_ai_periods p where p.listing_id = l.id);

-- Períodos em que a IA esteve ligada NO IMÓVEL. Regra conservadora: em cada instante, todo anúncio do imóvel que
-- já existia precisa estar comprovadamente ligado; período desconhecido conta como desligado.
create or replace function public.guest_ai_property_ai_on(p_property_id uuid)
returns tstzmultirange
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  with l as (
    select tstzmultirange(tstzrange(x.created_at, null, '[)')) as life,
           coalesce((select range_agg(tstzrange(p.on_from, p.on_to, '[)'))
                       from public.guest_ai_listing_ai_periods p where p.listing_id = x.id), '{}'::tstzmultirange) as on_mr
      from public.property_listing_raw_data x
     where x.property_id = p_property_id)
  select coalesce(range_agg(l.on_mr), '{}'::tstzmultirange) - coalesce(range_agg(l.life - l.on_mr), '{}'::tstzmultirange)
    from l
$$;

-- ───────────────────────── TITULAR DA RESERVA: sempre derivado pelo banco, só de dados da Channex ─────────────────────────
create or replace function public.guest_ai_try_jsonb(p text)
returns jsonb
language plpgsql
immutable
set search_path = pg_catalog, pg_temp
as $$
begin
  if p is null or p !~ '^\s*\{' then
    return null;
  end if;
  return p::jsonb;
exception when others then
  return null;
end
$$;

-- Âncoras do titular de UMA reserva: conta na plataforma e telefones oficiais, lidos da própria reserva gravada
-- pela Channex (`source = 'channex'`). Reserva de outra origem (bloqueio manual) não tem titular: não devolve linha.
-- Reserva antiga sem a conta gravada: recupera do registro bruto da Channex pela MESMA regra do servidor
-- (só Airbnb, só `reservation.guest_id`). O servidor não informa nenhuma dessas âncoras.
create or replace function public.guest_ai_stay_memory_titular(p_reservation_id uuid)
returns table (tenant_id uuid, property_id uuid, ota text, phones text[], guest_name text)
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
#variable_conflict use_column
declare
  r record;
  v_ota text;
  v_raw jsonb;
  v_msg jsonb;
  v_gid jsonb;
  v_s text;
  v_phones text[];
  v_name text;
begin
  select x.property_id as pid, x.source, x.external_uid, x.guest_contacts, x.guest_hint, p.owner_id
    into r
    from public.property_reservations x
    join public.properties p on p.id = x.property_id
   where x.id = p_reservation_id;
  if not found or r.owner_id is null or r.source is distinct from 'channex' then
    return;
  end if;
  v_ota := nullif(lower(btrim(coalesce(r.guest_contacts ->> 'ota_guest_id', ''))), '');
  if v_ota is not null and v_ota !~ '^[a-z][a-z0-9_]{1,31}:[a-z0-9_-]{1,64}$' then
    v_ota := null;
  end if;
  if v_ota is null and r.external_uid is not null then
    select b.payload -> 'attributes' into v_raw
      from public.channex_raw_records b
     where b.entity_type = 'booking' and b.channex_id = r.external_uid::text
     limit 1;
    if v_raw is null then
      select b.payload -> 'attributes' into v_raw
        from public.channex_raw_records b
       where b.entity_type = 'booking_revision' and b.payload -> 'attributes' ->> 'booking_id' = r.external_uid::text
       order by b.channex_id
       limit 1;
    end if;
    if v_raw is not null and jsonb_typeof(v_raw -> 'ota_name') = 'string' and (v_raw ->> 'ota_name') ~* 'airbnb' then
      v_msg := case jsonb_typeof(v_raw -> 'raw_message')
                 when 'object' then v_raw -> 'raw_message'
                 when 'string' then public.guest_ai_try_jsonb(v_raw ->> 'raw_message')
               end;
      v_gid := v_msg -> 'reservation' -> 'guest_id';
      v_s := case jsonb_typeof(v_gid)
               when 'string' then btrim(v_gid #>> '{}')
               when 'number' then
                 case when (v_gid #>> '{}')::numeric = trunc((v_gid #>> '{}')::numeric)
                       and abs((v_gid #>> '{}')::numeric) <= 9007199254740991
                      then trunc((v_gid #>> '{}')::numeric)::text end
             end;
      if v_s ~ '^[A-Za-z0-9_-]{1,64}$' then
        v_ota := 'airbnb:' || lower(v_s);
      end if;
    end if;
  end if;
  select coalesce(array_agg(distinct s.n), '{}') into v_phones
    from (select public.guest_ai_normalize_phone(e #>> '{}') as n
            from jsonb_array_elements(case when jsonb_typeof(r.guest_contacts -> 'phones') = 'array'
                                           then r.guest_contacts -> 'phones' else '[]'::jsonb end) e
           where jsonb_typeof(e) = 'string') s
   where s.n is not null;
  v_name := nullif(btrim(coalesce(
              case when jsonb_typeof(r.guest_contacts -> 'names' -> 0) = 'string' then r.guest_contacts -> 'names' ->> 0 end,
              r.guest_hint, '')), '');
  return query select r.owner_id, r.pid, v_ota, v_phones, v_name;
end
$$;

-- O perfil informado É o do titular desta reserva? Refaz a resolução com as âncoras da reserva, na mesma ordem
-- de precedência do vínculo (conta da plataforma primeiro; telefone só com nome compatível) e compara.
-- Igualdade de conta não basta: outro hóspede da mesma conta devolve FALSE.
create or replace function public.guest_ai_stay_memory_titular_matches(
  p_reservation_id uuid, p_tenant_id uuid, p_canonical_id uuid)
returns boolean
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
declare
  t record;
  v_res jsonb;
begin
  if p_reservation_id is null or p_tenant_id is null or p_canonical_id is null then
    return false;
  end if;
  select * into t from public.guest_ai_stay_memory_titular(p_reservation_id);
  if not found or t.tenant_id is distinct from p_tenant_id or (t.ota is null and cardinality(t.phones) = 0) then
    return false;
  end if;
  v_res := public.guest_ai_resolve_guest_profile(t.tenant_id, t.ota, t.phones);
  if v_res ->> 'result' is distinct from 'found' or (v_res ->> 'canonical_id')::uuid is distinct from p_canonical_id then
    return false;
  end if;
  if v_res ->> 'via' = 'phone' then
    return exists (select 1 from public.guest_ai_guest_profiles g
                    where g.canonical_id = p_canonical_id and g.tenant_id = p_tenant_id
                      and public.guest_ai_guest_name_compatible(g.guest_name, t.guest_name));
  end if;
  return true;
end
$$;

-- ───────────────────────── ESCOPO (decisões 2 e D3) ─────────────────────────
-- A estadia entra quando: reserva da Channex, não cancelada, com check-out confirmado; a IA do imóvel está ligada
-- AGORA; e a estadia (do início do dia do check-in ao início do dia do check-out, em UTC) cruza algum período em
-- que a IA esteve comprovadamente ligada. Estadia inteira antes da ativação ou em período desligado: fora.
-- Não depende da data de ativação da memória. Devolve os períodos ligados para o worker ler só essas mensagens.
create or replace function public.guest_ai_stay_memory_scope(p_reservation_id uuid)
returns table (in_scope boolean, reason text, tenant_id uuid, property_id uuid, confirmed_at timestamptz, ai_on tstzmultirange)
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
#variable_conflict use_column
declare
  r record;
  v_conf timestamptz;
  v_on tstzmultirange;
  v_why text;
begin
  select x.property_id as pid, x.source, x.status, x.checkin_date, x.checkout_date, p.owner_id
    into r
    from public.property_reservations x
    join public.properties p on p.id = x.property_id
   where x.id = p_reservation_id;
  if not found or r.owner_id is null then
    return query select false, 'reservation'::text, null::uuid, null::uuid, null::timestamptz, null::tstzmultirange;
    return;
  end if;
  select max(coalesce(g.concluded_at, g.done_at, g.updated_at)) into v_conf
    from public.guest_arrival_status g
   where g.reservation_id = p_reservation_id and g.kind = 'checkout' and coalesce(g.status, '') <> 'no_show'
     and (g.status = 'done' or g.done_at is not null or g.concluded_at is not null);
  v_on := public.guest_ai_property_ai_on(r.pid);
  v_why := case
    when r.source is distinct from 'channex' then 'source'
    when coalesce(r.status, '') = 'cancelled' then 'cancelled'
    when v_conf is null then 'checkout_not_confirmed'
    when r.checkin_date is null or r.checkout_date is null or r.checkout_date::date <= r.checkin_date::date then 'dates'
    when not (v_on @> now()) then 'ai_off'
    when isempty(v_on * tstzmultirange(tstzrange((r.checkin_date::date)::timestamp at time zone 'UTC',
                                                 (r.checkout_date::date)::timestamp at time zone 'UTC', '[)'))) then 'ai_was_off'
  end;
  return query select v_why is null, v_why, r.owner_id, r.pid, v_conf, v_on;
end
$$;

-- Estadias a processar agora. Ordem: primeiro as que NUNCA foram processadas (mais antigas primeiro), depois as
-- reagendadas com a vez chegada — uma estadia adiada ou em falha nunca toma o lugar de uma nova. Só LISTA.
create or replace function public.guest_ai_pending_stay_memories(p_limit integer)
returns table (reservation_id uuid, property_id uuid, tenant_id uuid, checkout_date date, checkout_confirmed_at timestamptz)
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
#variable_conflict use_column
declare
  v_first date;
begin
  select (min(p.on_from) at time zone 'UTC')::date into v_first from public.guest_ai_listing_ai_periods p;
  if v_first is null then
    return;
  end if;
  return query
  select q.rid, s.property_id, s.tenant_id, q.co_date, s.confirmed_at
    from (
      select r.id as rid, r.checkout_date::date as co_date, m.reservation_id is not null as retried, m.next_attempt_at as due_at
        from public.property_reservations r
        left join public.guest_ai_stay_memory_runs m on m.reservation_id = r.id
       where r.source = 'channex'
         and coalesce(r.status, '') <> 'cancelled'
         and r.checkout_date::date >= v_first
         and exists (select 1 from public.guest_arrival_status g
                      where g.reservation_id = r.id and g.kind = 'checkout' and coalesce(g.status, '') <> 'no_show'
                        and (g.status = 'done' or g.done_at is not null or g.concluded_at is not null))
         and (m.reservation_id is null
              or (m.status = 'waiting' and m.next_attempt_at <= now())
              or (m.status = 'processing' and m.lease_expires_at <= now()))
    ) q
    cross join lateral public.guest_ai_stay_memory_scope(q.rid) s
   where s.in_scope
   order by q.retried, coalesce(q.due_at, s.confirmed_at), q.rid
   limit greatest(1, least(coalesce(p_limit, 10), 10));
end
$$;

-- Aquisição EXCLUSIVA e atômica (trava POR RESERVA). A conta sai da própria reserva; o servidor não a informa.
--   claimed (+ token, ciclo, tentativas, conta, imóvel, períodos com a IA ligada) | completed | busy | not_due |
--   out_of_scope (+ motivo) | invalid.
-- Sem valor em dólar: quem decide se a chamada cabe é o orçamento existente, no livro financeiro.
-- Posse abandonada: conta como tentativa e segue a cadência; o custo, se houve, está no livro pelo pior caso.
create or replace function public.guest_ai_claim_stay_memory(p_reservation_id uuid, p_lease_seconds integer)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v public.guest_ai_stay_memory_runs;
  s record;
  v_token uuid;
  v_cycle integer;
  v_attempts integer := 0;
  v_deferrals integer := 0;
  v_next timestamptz;
  v_now timestamptz;
begin
  if p_reservation_id is null or p_lease_seconds is null or p_lease_seconds < 60 or p_lease_seconds > 1800 then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  perform pg_advisory_xact_lock(hashtext('guest_ai_stay_memory'), hashtext(p_reservation_id::text));
  select * into s from public.guest_ai_stay_memory_scope(p_reservation_id);
  if s.tenant_id is null then
    return jsonb_build_object('result', 'invalid', 'reason', 'reservation');
  end if;
  if not s.in_scope then
    return jsonb_build_object('result', 'out_of_scope', 'reason', s.reason);
  end if;

  select * into v from public.guest_ai_stay_memory_runs where reservation_id = p_reservation_id for update;
  v_now := clock_timestamp();
  if found then
    if v.status in ('done', 'skipped') then
      return jsonb_build_object('result', 'completed');
    end if;
    if v.status = 'processing' and v.lease_expires_at > v_now then
      return jsonb_build_object('result', 'busy');
    end if;
    if v.status = 'processing' then
      update public.guest_ai_stay_memory_attempts
         set finished_at = v_now, outcome = 'abandoned', reason = 'lease_expired'
       where lease_token = v.lease_token and finished_at is null;
      v_next := v.lease_expires_at
                + case when v.attempts + 1 >= 3 then interval '23 hours 50 minutes' else interval '50 minutes' end;
      update public.guest_ai_stay_memory_runs
         set status = 'waiting', reason = 'lease_expired', attempts = v.attempts + 1, next_attempt_at = v_next,
             lease_token = null, lease_expires_at = null, canonical_id = null, updated_at = v_now
       where reservation_id = p_reservation_id
       returning * into v;
    end if;
    if v.next_attempt_at > v_now then
      return jsonb_build_object('result', 'not_due', 'next_attempt_at', v.next_attempt_at);
    end if;
    v_attempts := v.attempts;
    v_deferrals := v.deferrals;
  end if;

  v_token := gen_random_uuid();
  insert into public.guest_ai_stay_memory_runs as m
    (reservation_id, tenant_id, canonical_id, status, reason, attempts, deferrals, cycles, next_attempt_at,
     lease_token, lease_expires_at, updated_at)
  values (p_reservation_id, s.tenant_id, null, 'processing', null, 0, 0, 1, null, v_token,
          v_now + make_interval(secs => p_lease_seconds), v_now)
  on conflict (reservation_id) do update
    set status = 'processing', reason = null, canonical_id = null, cycles = m.cycles + 1, next_attempt_at = null,
        lease_token = v_token, lease_expires_at = v_now + make_interval(secs => p_lease_seconds), updated_at = v_now
  returning m.cycles into v_cycle;
  insert into public.guest_ai_stay_memory_attempts (reservation_id, tenant_id, cycle, lease_token)
  values (p_reservation_id, s.tenant_id, v_cycle, v_token);
  return jsonb_build_object('result', 'claimed', 'token', v_token, 'cycle', v_cycle, 'attempts', v_attempts,
    'deferrals', v_deferrals, 'tenant_id', s.tenant_id, 'property_id', s.property_id,
    'ai_on', (select coalesce(jsonb_agg(jsonb_build_object('from', lower(x), 'to', upper(x)) order by lower(x)), '[]'::jsonb)
                from unnest(s.ai_on) x));
end
$$;

-- Liga a estadia em posse ao perfil do TITULAR. O banco lê as âncoras da reserva, resolve ou cria o perfil e grava
-- o vínculo na própria execução. O servidor não escolhe o perfil em nenhum momento.
--   bound (+ created) | no_anchor (sem conta nem telefone, ou telefone em conflito) | lease_lost.
create or replace function public.guest_ai_stay_memory_bind_titular(p_reservation_id uuid, p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v public.guest_ai_stay_memory_runs;
  t record;
  v_res jsonb;
  v_id uuid;
begin
  if p_reservation_id is null or p_token is null then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  select * into v from public.guest_ai_stay_memory_runs
   where reservation_id = p_reservation_id and status = 'processing' and lease_token = p_token for update;
  if not found or v.lease_expires_at <= clock_timestamp() then
    return jsonb_build_object('result', 'lease_lost');
  end if;
  select * into t from public.guest_ai_stay_memory_titular(p_reservation_id);
  if not found or t.tenant_id is distinct from v.tenant_id or (t.ota is null and cardinality(t.phones) = 0) then
    return jsonb_build_object('result', 'no_anchor', 'reason', 'no_anchor');
  end if;
  v_res := public.guest_ai_upsert_titular_profile(t.tenant_id, t.ota, t.phones, t.guest_name);
  if v_res ->> 'result' is distinct from 'ok' then
    return jsonb_build_object('result', 'no_anchor', 'reason', coalesce(v_res ->> 'reason', 'unresolved'));
  end if;
  v_id := (v_res ->> 'canonical_id')::uuid;
  if not public.guest_ai_stay_memory_titular_matches(p_reservation_id, v.tenant_id, v_id) then
    -- telefone reciclado: o perfil recém-criado ficou sem nenhuma identidade ⇒ não sobra perfil órfão
    delete from public.guest_ai_guest_profiles g
     where g.canonical_id = v_id and g.tenant_id = v.tenant_id and g.stay_count = 0
       and (v_res ->> 'created')::boolean
       and not exists (select 1 from public.guest_ai_guest_identities i where i.canonical_id = v_id);
    return jsonb_build_object('result', 'no_anchor', 'reason', 'conflict');
  end if;
  update public.guest_ai_stay_memory_runs set canonical_id = v_id, updated_at = clock_timestamp()
   where reservation_id = p_reservation_id;
  return jsonb_build_object('result', 'bound', 'created', (v_res ->> 'created')::boolean);
end
$$;

-- Leitura para a CONSOLIDAÇÃO (inclui a avaliação interna e os resumos por estadia). O servidor informa só a
-- reserva e o token. Devolve dados apenas se: a posse é vigente (linha da execução TRAVADA), o perfil foi vinculado
-- pelo banco e CONTINUA sendo o do titular daquela reserva. Único caminho de leitura da avaliação interna.
create or replace function public.guest_ai_stay_memory_profile(p_reservation_id uuid, p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v public.guest_ai_stay_memory_runs;
  g public.guest_ai_guest_profiles;
begin
  if p_reservation_id is null or p_token is null then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  select * into v from public.guest_ai_stay_memory_runs
   where reservation_id = p_reservation_id and status = 'processing' and lease_token = p_token for update;
  if not found or v.lease_expires_at <= clock_timestamp() then
    return jsonb_build_object('result', 'lease_lost');
  end if;
  if v.canonical_id is null then
    return jsonb_build_object('result', 'not_bound');
  end if;
  if not public.guest_ai_stay_memory_titular_matches(p_reservation_id, v.tenant_id, v.canonical_id) then
    return jsonb_build_object('result', 'titular_mismatch');
  end if;
  select * into g from public.guest_ai_guest_profiles where canonical_id = v.canonical_id and tenant_id = v.tenant_id;
  if not found then
    return jsonb_build_object('result', 'titular_mismatch');
  end if;
  return jsonb_build_object('result', 'ok', 'behavioral_notes', g.behavioral_notes,
    'internal_assessment', g.internal_assessment, 'stay_summaries', g.stay_summaries);
end
$$;

-- Grava o resumo e CONCLUI a estadia na MESMA transação. O servidor informa só a reserva e o token: conta, perfil
-- e data do check-out saem do banco. A linha da execução fica TRAVADA do início ao fim: nenhum outro worker
-- consegue adquirir a estadia no meio; a validade da posse é conferida pelo relógio real ao travar e de novo logo
-- antes de gravar. Posse vencida ou substituída ⇒ `lease_lost`, nada é gravado.
--   recorded | exists (já havia resumo desta reserva; conclui sem regravar) | lease_lost | not_bound |
--   titular_mismatch | invalid.
create or replace function public.guest_ai_record_stay_summary(
  p_reservation_id uuid, p_token uuid, p_summary jsonb, p_behavioral_notes jsonb, p_internal_assessment jsonb,
  p_call_sent boolean)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v public.guest_ai_stay_memory_runs;
  g public.guest_ai_guest_profiles;
  v_checkout date;
  v_stays jsonb;
  v_result text := 'recorded';
  v_now timestamptz;
begin
  if p_reservation_id is null or p_token is null or p_call_sent is null
     or jsonb_typeof(p_summary) is distinct from 'object'
     or jsonb_typeof(p_behavioral_notes) is distinct from 'array' or jsonb_array_length(p_behavioral_notes) > 20
     or jsonb_typeof(p_internal_assessment) is distinct from 'object' then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  select * into v from public.guest_ai_stay_memory_runs
   where reservation_id = p_reservation_id and status = 'processing' and lease_token = p_token for update;
  if not found or v.lease_expires_at <= clock_timestamp() then
    return jsonb_build_object('result', 'lease_lost');
  end if;
  if v.canonical_id is null then
    return jsonb_build_object('result', 'not_bound');
  end if;
  if not public.guest_ai_stay_memory_titular_matches(p_reservation_id, v.tenant_id, v.canonical_id) then
    return jsonb_build_object('result', 'titular_mismatch');
  end if;
  select r.checkout_date::date into v_checkout from public.property_reservations r where r.id = p_reservation_id;
  select * into g from public.guest_ai_guest_profiles
   where canonical_id = v.canonical_id and tenant_id = v.tenant_id for update;
  if not found or v_checkout is null then
    return jsonb_build_object('result', 'titular_mismatch');
  end if;
  -- a espera pela trava do perfil pode ter consumido o prazo: confere de novo, já com as duas linhas travadas
  v_now := clock_timestamp();
  if v.lease_expires_at <= v_now then
    return jsonb_build_object('result', 'lease_lost');
  end if;
  if exists (select 1 from jsonb_array_elements(g.stay_summaries) e where e ->> 'reservation_id' = p_reservation_id::text) then
    v_result := 'exists';
  else
    v_stays := g.stay_summaries || jsonb_build_array(
      p_summary || jsonb_build_object('reservation_id', p_reservation_id, 'checkout_date', v_checkout, 'recorded_at', v_now));
    if jsonb_array_length(v_stays) > 100 then
      v_stays := (select jsonb_agg(e order by ord) from jsonb_array_elements(v_stays) with ordinality t(e, ord)
                   where ord > jsonb_array_length(v_stays) - 100);
    end if;
    update public.guest_ai_guest_profiles
       set stay_summaries = v_stays,
           behavioral_notes = p_behavioral_notes,
           internal_assessment = p_internal_assessment,
           stay_count = g.stay_count + 1,
           last_stay_checkout = greatest(coalesce(g.last_stay_checkout, v_checkout), v_checkout),
           updated_at = v_now
     where canonical_id = v.canonical_id and tenant_id = v.tenant_id;
  end if;
  update public.guest_ai_stay_memory_runs
     set status = 'done', reason = v_result, next_attempt_at = null, lease_token = null, lease_expires_at = null,
         updated_at = v_now
   where reservation_id = p_reservation_id;
  update public.guest_ai_stay_memory_attempts
     set finished_at = v_now, outcome = 'done', reason = v_result, call_sent = p_call_sent
   where lease_token = p_token;
  return jsonb_build_object('result', v_result);
end
$$;

-- Encerra a posse SEM resumo. Só quem tem o token vigente encerra (`lease_lost` caso contrário).
--   skipped  : estado final (reserva sem titular identificável ou sem material).
--   failed   (exige chamada enviada): conta UMA tentativa e reagenda — próxima hora; a partir da 3ª, uma vez por dia.
--   deferred (exige nenhuma chamada): não conta tentativa; volta na próxima hora.
-- Nenhum desfecho de falha tira a estadia da fila para sempre. A conclusão com resumo é feita pela gravação.
create or replace function public.guest_ai_finish_stay_memory(
  p_reservation_id uuid, p_token uuid, p_status text, p_reason text, p_call_sent boolean)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v public.guest_ai_stay_memory_runs;
  v_attempts integer;
  v_next timestamptz;
  v_now timestamptz;
begin
  if p_reservation_id is null or p_token is null or p_call_sent is null
     or p_status is null or p_status not in ('skipped', 'failed', 'deferred')
     or (p_status = 'failed' and not p_call_sent) or (p_status = 'deferred' and p_call_sent) then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  select * into v from public.guest_ai_stay_memory_runs
   where reservation_id = p_reservation_id and status = 'processing' and lease_token = p_token for update;
  if not found then
    return jsonb_build_object('result', 'lease_lost');
  end if;
  v_now := clock_timestamp();
  v_attempts := v.attempts + case when p_status = 'failed' then 1 else 0 end;
  if p_status in ('failed', 'deferred') then
    v_next := v_now + case when p_status = 'failed' and v_attempts >= 3
                           then interval '23 hours 50 minutes' else interval '50 minutes' end;
  end if;
  update public.guest_ai_stay_memory_runs
     set status = case when p_status = 'skipped' then 'skipped' else 'waiting' end,
         reason = left(p_reason, 64), attempts = v_attempts,
         deferrals = v.deferrals + case when p_status = 'deferred' then 1 else 0 end,
         next_attempt_at = v_next, lease_token = null, lease_expires_at = null, updated_at = v_now
   where reservation_id = p_reservation_id;
  update public.guest_ai_stay_memory_attempts
     set finished_at = v_now, outcome = p_status, reason = left(p_reason, 64), call_sent = p_call_sent
   where lease_token = p_token;
  return jsonb_build_object('result', 'finished', 'attempts', v_attempts, 'next_attempt_at', v_next);
end
$$;

-- Acompanhamento das estadias pendentes (decisão D5). Sem nenhum dado do hóspede: só estado e contadores.
-- `alert`: falhas_repetidas (3 ou mais tentativas) | adiada_repetidamente (24 ou mais adiamentos) | posse_abandonada.
create or replace function public.guest_ai_stay_memory_backlog()
returns table (reservation_id uuid, tenant_id uuid, status text, reason text, attempts integer, deferrals integer,
               cycles integer, next_attempt_at timestamptz, first_cycle_at timestamptz, alert text)
language sql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
  select m.reservation_id, m.tenant_id, m.status, m.reason, m.attempts, m.deferrals, m.cycles, m.next_attempt_at,
         (select min(a.started_at) from public.guest_ai_stay_memory_attempts a where a.reservation_id = m.reservation_id),
         case when m.attempts >= 3 then 'falhas_repetidas'
              when m.deferrals >= 24 then 'adiada_repetidamente'
              when m.status = 'processing' and m.lease_expires_at <= now() then 'posse_abandonada' end
    from public.guest_ai_stay_memory_runs m
   where m.status in ('waiting', 'processing')
$$;

-- ───────────────────────── PERMISSÕES (mesmo rigor do livro financeiro) ─────────────────────────
-- Nenhum papel de aplicação tem privilégio de tabela. `service_role` lê só as colunas que o atendimento já usa.
-- O servidor chama SETE funções; todas as demais são internas (sem EXECUTE para ninguém além do dono): o servidor
-- não vincula identidade, não cria perfil e não escolhe perfil por conta própria.
do $perm$
declare
  t text;
  f text;
  r text;
  v_tables constant text[] := array[
    'guest_ai_guest_profiles', 'guest_ai_guest_identities', 'guest_ai_stay_memory_runs',
    'guest_ai_stay_memory_attempts', 'guest_ai_listing_ai_periods'];
  v_server_functions constant text[] := array[
    'guest_ai_pending_stay_memories(integer)',
    'guest_ai_claim_stay_memory(uuid, integer)',
    'guest_ai_stay_memory_bind_titular(uuid, uuid)',
    'guest_ai_stay_memory_profile(uuid, uuid)',
    'guest_ai_record_stay_summary(uuid, uuid, jsonb, jsonb, jsonb, boolean)',
    'guest_ai_finish_stay_memory(uuid, uuid, text, text, boolean)',
    'guest_ai_stay_memory_backlog()'];
  v_internal_functions constant text[] := array[
    'guest_ai_normalize_phone(text)',
    'guest_ai_guest_name_compatible(text, text)',
    'guest_ai_link_guest_identity(uuid, uuid, text, text, text)',
    'guest_ai_resolve_guest_profile(uuid, text, text[])',
    'guest_ai_upsert_titular_profile(uuid, text, text[], text)',
    'guest_ai_try_jsonb(text)',
    'guest_ai_stay_memory_titular(uuid)',
    'guest_ai_stay_memory_titular_matches(uuid, uuid, uuid)',
    'guest_ai_property_ai_on(uuid)',
    'guest_ai_stay_memory_scope(uuid)',
    'guest_ai_listing_ai_periods_track()'];
  v_roles constant text[] := array['anon', 'authenticated', 'service_role', 'sandbox_exec'];
begin
  foreach t in array v_tables loop
    execute format('revoke all on public.%I from public', t);
    foreach r in array v_roles loop
      if exists (select 1 from pg_catalog.pg_roles x where x.rolname = r) then
        execute format('revoke all on public.%I from %I', t, r);
      end if;
    end loop;
  end loop;
  foreach f in array v_server_functions || v_internal_functions loop
    execute format('revoke all on function public.%s from public', f);
    foreach r in array v_roles loop
      if exists (select 1 from pg_catalog.pg_roles x where x.rolname = r) then
        execute format('revoke all on function public.%s from %I', f, r);
      end if;
    end loop;
  end loop;
  foreach f in array v_server_functions loop
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end
$perm$;
grant select (canonical_id, tenant_id, stay_count, last_stay_checkout, behavioral_notes)
  on public.guest_ai_guest_profiles to service_role;
grant select (tenant_id, kind, value, canonical_id, status)
  on public.guest_ai_guest_identities to service_role;

-- Conferência final: se sobrar privilégio indevido, a migration inteira é desfeita.
do $check$
declare
  v_bad text;
  v_tables constant text[] := array[
    'guest_ai_guest_profiles', 'guest_ai_guest_identities', 'guest_ai_stay_memory_runs',
    'guest_ai_stay_memory_attempts', 'guest_ai_listing_ai_periods'];
  v_server constant text[] := array[
    'guest_ai_pending_stay_memories', 'guest_ai_claim_stay_memory', 'guest_ai_stay_memory_bind_titular',
    'guest_ai_stay_memory_profile', 'guest_ai_record_stay_summary', 'guest_ai_finish_stay_memory',
    'guest_ai_stay_memory_backlog'];
  v_internal constant text[] := array[
    'guest_ai_normalize_phone', 'guest_ai_guest_name_compatible', 'guest_ai_link_guest_identity',
    'guest_ai_resolve_guest_profile', 'guest_ai_upsert_titular_profile', 'guest_ai_try_jsonb',
    'guest_ai_stay_memory_titular', 'guest_ai_stay_memory_titular_matches', 'guest_ai_property_ai_on',
    'guest_ai_stay_memory_scope', 'guest_ai_listing_ai_periods_track'];
begin
  select string_agg(format('%s em %s', x.grantee, x.obj), '; ') into v_bad
    from (
      select c.relname::text as obj, coalesce(g.rolname::text, 'PUBLIC') as grantee
        from pg_catalog.pg_class c
        cross join lateral pg_catalog.aclexplode(c.relacl) a
        left join pg_catalog.pg_roles g on g.oid = a.grantee
       where c.relnamespace = 'public'::regnamespace and c.relname = any (v_tables) and a.grantee <> c.relowner
      union all
      select format('%s.%s', c.relname, at.attname), coalesce(g.rolname::text, 'PUBLIC')
        from pg_catalog.pg_attribute at
        join pg_catalog.pg_class c on c.oid = at.attrelid
        cross join lateral pg_catalog.aclexplode(at.attacl) a
        left join pg_catalog.pg_roles g on g.oid = a.grantee
       where c.relnamespace = 'public'::regnamespace and c.relname = any (v_tables)
         and not (coalesce(g.rolname = 'service_role', false) and a.privilege_type = 'SELECT'
                  and ((c.relname = 'guest_ai_guest_profiles'
                        and at.attname in ('canonical_id', 'tenant_id', 'stay_count', 'last_stay_checkout', 'behavioral_notes'))
                       or (c.relname = 'guest_ai_guest_identities'
                           and at.attname in ('tenant_id', 'kind', 'value', 'canonical_id', 'status'))))
      union all
      select p.oid::regprocedure::text, coalesce(g.rolname::text, 'PUBLIC')
        from pg_catalog.pg_proc p
        cross join lateral pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) a
        left join pg_catalog.pg_roles g on g.oid = a.grantee
       where p.pronamespace = 'public'::regnamespace and p.proname = any (v_server || v_internal)
         and a.grantee <> p.proowner
         and not (coalesce(g.rolname = 'service_role', false) and p.proname = any (v_server))
    ) x;
  if v_bad is not null then
    raise exception 'memória do hóspede: privilégio indevido: %', v_bad using errcode = '42501';
  end if;
  if exists (select 1 from pg_catalog.pg_policies p where p.schemaname = 'public' and p.tablename = any (v_tables))
     or exists (select 1 from pg_catalog.pg_class c where c.relnamespace = 'public'::regnamespace
                 and c.relname = any (v_tables) and not c.relrowsecurity) then
    raise exception 'memória do hóspede: RLS desligada ou política inesperada' using errcode = '42501';
  end if;
  if (select count(*) from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace
        and p.proname = any (v_server || v_internal)) <> cardinality(v_server || v_internal) then
    raise exception 'memória do hóspede: função duplicada ou ausente (assinatura antiga convivendo com a nova?)' using errcode = '55000';
  end if;
end
$check$;

commit;

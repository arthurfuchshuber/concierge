-- =====================================================================================================
-- EXTRATO DOS CANAIS (26/12/2026, escolha do titular: "Criar um extrato do Airbnb à parte")
--
-- Guarda, linha por linha, o que cada canal de reserva pagou, cobrou, devolveu ou transferiu, pelo DIA DO PAGAMENTO.
-- Começa pelo Airbnb e serve para qualquer outro canal (o canal fica gravado em cada linha).
--
-- O QUE NÃO MUDA: nenhuma reserva, relatório, repasse ou cálculo existente é tocado. Só cria objetos novos.
--
--   1) channel_statement_imports  cada arquivo importado e o resultado da conferência dele;
--   2) channel_statement_entries  as linhas do extrato, com a linha original completa em `raw`;
--   3) channel_statement_listing_map (visão)  nome do anúncio -> anúncio e casa, resolvido SOZINHO a cada consulta;
--   4) channel_statement (visão)  o extrato com anúncio, casa, reserva e o que entra na soma;
--   5) channel_statement_monthly (visão)  totais por mês, perfil, tipo e ANÚNCIO, com a casa e o proprietário ao lado;
--   6) channel_reservation_listing (visão)  em qual anúncio cada reserva do sistema foi feita, sem alterar a reserva;
--   7) import_channel_statement (função)  grava um arquivo inteiro de uma vez: ou tudo, ou nada.
--
-- LINHA CORRIGIDA PELO CANAL: nada é apagado. Quando um arquivo PROVA que cobre um período inteiro (a soma das linhas
-- dele é a que o canal mostra), a linha daquele período que não veio mais sai da soma, com motivo e a linha que a
-- substituiu. Arquivo sem essa prova só acrescenta. Em períodos sobrepostos vale o último arquivo comprovado; para
-- corrigir uma importação errada, basta importar o arquivo certo do mesmo período.
--
-- REGRA DO TITULAR (26/12/2026): o que é do anúncio aparece no anúncio. Cada lançamento fica no anúncio em que
-- aconteceu, com `listing_id` e o nome original; o gêmeo NUNCA é somado ao outro anúncio. `property_id` é a CASA e
-- `property_owner_id` o proprietário: só servem para as visões macro, em que os gêmeos se unem, cada linha uma vez.
--
-- ANÚNCIOS GÊMEOS: nenhum par é escrito aqui. A casa vem, nesta ordem, (a) da reserva com o mesmo código, (b) do
-- anúncio conectado ou do par ativo em channex_twin_links, a mesma fonte que trava os calendários. Gêmeo novo passa a
-- valer para o histórico inteiro sem reimportar. Provas que apontam para casas diferentes: a linha fica SEM casa.
--
-- QUEM VÊ: só o servidor, que confere a permissão antes de responder. Nenhum membro lê as tabelas direto, porque a
-- linha original traz nome de hóspede e conta bancária, e a segurança por linha não esconde colunas.
--
-- Idempotente e em um único comando: ou tudo entra, ou nada muda.
-- =====================================================================================================
do $mig$
begin

create table if not exists public.channel_statement_imports (
  id uuid primary key default gen_random_uuid(),
  account_owner_id uuid not null references auth.users(id) on delete cascade,
  channel text not null check (channel ~ '^[a-z0-9_]{2,40}$'),
  profile_key text not null check (length(profile_key) between 1 and 80),
  profile_label text not null,
  period_from date,
  period_to date,
  lines_total integer not null default 0,
  lines_new integer not null default 0,
  -- Período comprovado: a soma das linhas é a que o canal mostra. Nulo = arquivo só acrescentou linhas.
  covers_from date,
  covers_to date,
  report jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint channel_statement_imports_covers_check check ((covers_from is null) = (covers_to is null) and covers_from <= covers_to)
);
create index if not exists channel_statement_imports_owner_idx
  on public.channel_statement_imports (account_owner_id, created_at desc);

create table if not exists public.channel_statement_entries (
  id uuid primary key default gen_random_uuid(),
  account_owner_id uuid not null references auth.users(id) on delete cascade,
  channel text not null check (channel ~ '^[a-z0-9_]{2,40}$'),
  -- Perfil do canal a que a linha pertence (a mesma reserva aparece no perfil do dono e no do coanfitrião).
  profile_key text not null check (length(profile_key) between 1 and 80),
  profile_label text not null,
  -- 'file' = linha oficial do arquivo do canal; 'notice' = aviso automático, provisório até o arquivo confirmar.
  source text not null check (source in ('file','notice')),
  line_key text not null,
  entry_date date not null,
  available_date date,
  entry_type text not null check (entry_type in ('reservation','cohost_share','resolution_payment','resolution_adjustment',
    'adjustment','cancellation_fee','cancellation_fee_refund','misc_credit','bank_transfer','other')),
  original_type text not null,
  confirmation_code text,
  reservation_status text,
  booked_on date,
  stay_start date,
  stay_end date,
  nights integer,
  listing_title text,
  description text,
  reference_code text,
  currency text not null default 'BRL',
  amount numeric(14,2),
  transferred_amount numeric(14,2),
  service_fee numeric(14,2),
  cleaning_fee numeric(14,2),
  gross_amount numeric(14,2),
  -- Só no aviso automático: imóvel da reserva avisada. Nas linhas de arquivo o imóvel é resolvido na consulta.
  notice_property_id uuid references public.properties(id) on delete set null,
  import_id uuid references public.channel_statement_imports(id) on delete set null,
  -- Linha que um arquivo comprovado mais novo não trouxe: continua guardada e deixa de somar.
  superseded_at timestamptz,
  superseded_reason text check (superseded_reason in ('replaced','absent')),
  superseded_import_id uuid references public.channel_statement_imports(id) on delete set null,
  replaced_by_entry_id uuid references public.channel_statement_entries(id) on delete set null,
  raw jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint channel_statement_entries_line_unique unique (account_owner_id, channel, profile_key, line_key),
  -- Transferência bancária é o depósito das outras linhas: nunca tem `amount`, para nunca somar duas vezes.
  constraint channel_statement_entries_amount_check check (
    (entry_type = 'bank_transfer' and amount is null) or (entry_type <> 'bank_transfer' and amount is not null))
);
create index if not exists channel_statement_entries_date_idx
  on public.channel_statement_entries (account_owner_id, entry_date);
create index if not exists channel_statement_entries_code_idx
  on public.channel_statement_entries (account_owner_id, confirmation_code) where confirmation_code is not null;
create index if not exists channel_statement_entries_import_idx
  on public.channel_statement_entries (import_id);
create index if not exists channel_statement_entries_superseded_idx
  on public.channel_statement_entries (superseded_import_id) where superseded_import_id is not null;
create index if not exists channel_statement_entries_replaced_idx
  on public.channel_statement_entries (replaced_by_entry_id) where replaced_by_entry_id is not null;
create index if not exists channel_statement_entries_property_idx
  on public.channel_statement_entries (notice_property_id) where notice_property_id is not null;

alter table public.channel_statement_imports enable row level security;
alter table public.channel_statement_entries enable row level security;
-- Sem política de propósito: com RLS ligada e nenhuma política, só o servidor lê e grava.
revoke all on public.channel_statement_imports, public.channel_statement_entries from public, anon, authenticated;
grant select, insert, update, delete on public.channel_statement_imports, public.channel_statement_entries to service_role;

-- Nome público do anúncio: tira o prefixo interno ("... · Nome"), espaços repetidos e diferença de maiúsculas.
create or replace function public.channel_statement_listing_key(p_title text)
returns text language sql immutable set search_path = public
as $fn$
  select nullif(lower(btrim(regexp_replace(regexp_replace(coalesce(p_title,''), '^.* · ', ''), '\s+', ' ', 'g'))), '')
$fn$;
revoke all on function public.channel_statement_listing_key(text) from public, anon, authenticated;
grant execute on function public.channel_statement_listing_key(text) to service_role;

-- Reservas do sistema por código do canal; código em mais de um imóvel não serve de prova.
create or replace view public.channel_statement_reservations with (security_invoker = true) as
select x.owner_id as account_owner_id, x.code as confirmation_code,
       case when count(distinct x.property_id) = 1 then (array_agg(x.property_id))[1] end as property_id,
       case when count(distinct x.property_id) = 1
            then (array_agg(x.id order by (x.status = 'confirmed') desc, (x.source = 'channex') desc, x.created_at desc))[1] end as reservation_id
  from (
    select p.owner_id, r.property_id, r.id, r.status, r.source, r.created_at,
           upper(coalesce(nullif(btrim(r.guest_contacts->>'code'), ''), nullif(btrim(r.raw_payload->>'ota_reservation_code'), ''),
             nullif(btrim(r.raw_payload->'attributes'->>'ota_reservation_code'), ''),
             substring(concat_ws(' ', r.guest_hint, r.external_uid, r.reservation_url) from '\mHM[A-Z0-9]{8}\M'))) as code
      from public.property_reservations r
      join public.properties p on p.id = r.property_id
  ) x
 where x.code is not null
 group by x.owner_id, x.code;

create or replace view public.channel_statement_listing_map with (security_invoker = true) as
with proof as (
  select p.owner_id, 'airbnb'::text as channel, public.channel_statement_listing_key(c.payload->>'title') as listing_key,
         l.property_id, l.airbnb_listing_id as listing_id, 'listing'::text as basis
    from public.property_listing_raw_data l
    join public.properties p on p.id = l.property_id
    join public.channex_raw_records c on c.entity_type = 'channel_listing' and c.channex_id = l.airbnb_listing_id
  union
  select p.owner_id, 'airbnb', public.channel_statement_listing_key(t.title), k.property_id, t.listing_id, t.basis
    from public.channex_twin_links k
    join public.properties p on p.id = k.property_id
    left join public.channex_raw_records c on c.entity_type = 'channel_listing' and c.channex_id = k.twin_listing_id
   cross join lateral (values (k.twin_title, k.twin_listing_id, 'twin'), (c.payload->>'title', k.twin_listing_id, 'twin'),
                              (k.primary_title, k.primary_listing_id, 'listing')) as t(title, listing_id, basis)
   where k.status = 'active'
  union
  -- Nome antigo aprendido por reserva: prova a casa, não qual dos anúncios dela, por isso sem `listing_id`.
  select e.account_owner_id, e.channel, public.channel_statement_listing_key(e.listing_title), r.property_id, null, 'reservation'
    from public.channel_statement_entries e
    join public.channel_statement_reservations r
      on r.account_owner_id = e.account_owner_id and r.confirmation_code = e.confirmation_code
   where r.property_id is not null
)
select owner_id as account_owner_id, channel, listing_key,
       case when count(distinct property_id) = 1 then (array_agg(property_id))[1] end as property_id,
       case when count(distinct listing_id) = 1 then max(listing_id) end as listing_id,
       case when count(distinct property_id) > 1 then 'conflict'
            when bool_or(basis = 'twin') then 'twin'
            when bool_or(basis = 'listing') then 'listing'
            else 'reservation' end as basis
  from proof
 where listing_key is not null
 group by owner_id, channel, listing_key;

-- Situação do aviso (só `pending` soma): confirmed = o arquivo trouxe UMA linha com o mesmo código, tipo, moeda e valor
-- (com sinal) em até 5 dias; divergent = o arquivo já fala dessa reserva de outro jeito, conferir; unconfirmed = um
-- arquivo comprovado do perfil passou 5 dias da data e não trouxe a reserva; superseded = veio aviso mais novo.
create or replace view public.channel_statement with (security_invoker = true) as
with n as (
  select e.id,
         case
           when f.near = 1 and f.near_amount = e.amount then 'confirmed'
           when f.lines > 0 then 'divergent'
           when exists (select 1 from public.channel_statement_imports i
                         where i.account_owner_id = e.account_owner_id and i.channel = e.channel
                           -- Aviso de perfil ainda desconhecido vence com o arquivo comprovado de qualquer perfil da mesma conta e canal.
                           and (i.profile_key = e.profile_key or e.profile_key = 'aviso')
                           and i.covers_from <= e.entry_date and i.covers_to >= e.entry_date + 5) then 'unconfirmed'
           when row_number() over (partition by e.account_owner_id, e.channel, e.profile_key, e.confirmation_code, e.entry_type, e.currency
                                   order by e.created_at desc, e.id) > 1 then 'superseded'
           else 'pending' end as notice_state
    from public.channel_statement_entries e
   cross join lateral (
     select count(*) as lines,
            count(*) filter (where x.entry_date between e.entry_date - 5 and e.entry_date + 5) as near,
            sum(x.amount) filter (where x.entry_date between e.entry_date - 5 and e.entry_date + 5) as near_amount
       from public.channel_statement_entries x
      where x.account_owner_id = e.account_owner_id and x.confirmation_code = e.confirmation_code and x.channel = e.channel
        and x.entry_type = e.entry_type and x.currency = e.currency and sign(x.amount) = sign(e.amount)
        and x.source = 'file' and x.superseded_at is null
        -- Aviso de perfil ainda desconhecido: vale a linha de qualquer perfil.
        and (x.profile_key = e.profile_key or e.profile_key = 'aviso')
   ) f
   where e.source = 'notice'
)
select e.*,
       coalesce(r.property_id, m.property_id, e.notice_property_id) as property_id,
       case when r.property_id is not null then 'reservation'
            when m.property_id is not null then m.basis
            when e.notice_property_id is not null then 'reservation'
            when m.basis = 'conflict' then 'conflict'
            else 'none' end as property_basis,
       m.listing_id,
       (m.basis = 'twin') is true as listing_is_twin,
       r.reservation_id,
       n.notice_state,
       (e.entry_type <> 'bank_transfer' and e.superseded_at is null and (e.source = 'file' or n.notice_state = 'pending')) as counted
  from public.channel_statement_entries e
  left join n on n.id = e.id
  left join public.channel_statement_reservations r
    on r.account_owner_id = e.account_owner_id and r.confirmation_code = e.confirmation_code
  left join public.channel_statement_listing_map m
    on m.account_owner_id = e.account_owner_id and m.channel = e.channel
   and m.listing_key = public.channel_statement_listing_key(e.listing_title);

create or replace view public.channel_statement_monthly with (security_invoker = true) as
select s.account_owner_id, s.channel, s.profile_key, max(s.profile_label) as profile_label,
       date_trunc('month', s.entry_date)::date as month, s.currency, s.entry_type,
       s.listing_id, public.channel_statement_listing_key(s.listing_title) as listing_key, max(s.listing_title) as listing_title,
       s.listing_is_twin, s.property_id, s.property_basis, p.owner_contact_id as property_owner_id,
       count(*)::integer as lines,
       sum(s.amount) as amount,
       coalesce(sum(s.amount) filter (where s.source = 'notice'), 0) as amount_to_confirm
  from public.channel_statement s
  left join public.properties p on p.id = s.property_id
 where s.counted
 group by s.account_owner_id, s.channel, s.profile_key, date_trunc('month', s.entry_date), s.currency, s.entry_type, s.listing_id,
          public.channel_statement_listing_key(s.listing_title), s.listing_is_twin, s.property_id, s.property_basis, p.owner_contact_id;

-- Anúncio em que cada reserva foi feita. Ordem: o que o canal mandou na própria reserva; o nome do anúncio no extrato,
-- pelo código; o único anúncio da casa, quando ela não tem gêmeo. Sem prova: `listing_id` nulo e basis 'none'.
create or replace view public.channel_reservation_listing with (security_invoker = true) as
select r.id as reservation_id, r.property_id, p.owner_id as account_owner_id,
       coalesce(o.listing_id, s.listing_id, u.listing_id) as listing_id,
       case when o.listing_id is not null then 'channel' when s.listing_id is not null then 'statement'
            when u.listing_id is not null then 'single' else 'none' end as basis
  from public.property_reservations r
  join public.properties p on p.id = r.property_id
 cross join lateral (select case when jsonb_typeof(r.raw_payload->'attributes') = 'object' then r.raw_payload->'attributes' else r.raw_payload end as a) b
 cross join lateral (
   select coalesce(
     (select x.listing_id from (
        select k.twin_listing_id as listing_id, k.twin_room_type_id as room, k.twin_channex_property_id as cx from public.channex_twin_links k
         where k.property_id = r.property_id and k.status = 'active'
        union all
        select k.primary_listing_id, k.primary_room_type_id, k.primary_channex_property_id from public.channex_twin_links k
         where k.property_id = r.property_id and k.status = 'active') x
       where x.listing_id in (b.a->'meta'->>'listing_id', b.a->>'ota_listing_id', r.ota_reservation->>'listing_id')
          or x.room = b.a#>>'{rooms,0,room_type_id}' or x.cx = b.a->>'property_id'
       order by (x.listing_id in (b.a->'meta'->>'listing_id', b.a->>'ota_listing_id', r.ota_reservation->>'listing_id')) is true desc,
                (x.room = b.a#>>'{rooms,0,room_type_id}') is true desc
       limit 1)) as listing_id
 ) o
  left join lateral (
    select case when count(distinct m.listing_id) = 1 then max(m.listing_id) end as listing_id
      from public.channel_statement_reservations c
      join public.channel_statement_entries e on e.account_owner_id = c.account_owner_id and e.confirmation_code = c.confirmation_code
      join public.channel_statement_listing_map m on m.account_owner_id = e.account_owner_id and m.channel = e.channel
       and m.listing_key = public.channel_statement_listing_key(e.listing_title)
     where c.reservation_id = r.id and m.property_id = r.property_id
  ) s on true
  left join lateral (
    select case when count(distinct l.airbnb_listing_id) = 1 then max(l.airbnb_listing_id) end as listing_id
      from public.property_listing_raw_data l
     where l.property_id = r.property_id
       and not exists (select 1 from public.channex_twin_links k where k.property_id = r.property_id and k.status = 'active')
  ) u on true
 where r.source <> 'manual';

-- Grava um arquivo inteiro em uma transação. `p_lines` são as linhas já lidas; `p_covers_from`/`p_covers_to`/`p_totals`
-- ({"BRL": 123.45}) são o período e o total por moeda que o canal mostra. Se o total não for o das linhas, nada é gravado.
create or replace function public.import_channel_statement(
  p_owner uuid, p_channel text, p_profile_key text, p_profile_label text, p_lines jsonb, p_report jsonb,
  p_covers_from date default null, p_covers_to date default null, p_totals jsonb default null)
returns jsonb language plpgsql set search_path = public, pg_temp
as $fn$
declare v_import uuid; v_new integer; v_superseded integer := 0; v_diff text;
begin
  -- Duas importações do mesmo perfil nunca se cruzam.
  perform pg_advisory_xact_lock(hashtextextended(concat_ws('|', 'channel_statement', p_owner, p_channel, p_profile_key), 0));
  if p_covers_from is not null then
    select string_agg(coalesce(f.currency, c.currency), ', ') into v_diff
      from (select l->>'currency' as currency, sum((l->>'amount')::numeric) as total from jsonb_array_elements(p_lines) l
             where (l->>'entry_date')::date between p_covers_from and p_covers_to and l->>'amount' is not null group by 1) f
      full join (select key as currency, value::numeric as total from jsonb_each_text(coalesce(p_totals, '{}'::jsonb))) c on c.currency = f.currency
     where f.total is distinct from c.total;
    if v_diff is not null or not exists (select 1 from jsonb_each_text(coalesce(p_totals, '{}'::jsonb))) then
      raise exception 'statement_total_mismatch' using errcode = 'P0001';
    end if;
  end if;

  insert into public.channel_statement_imports (account_owner_id, channel, profile_key, profile_label, period_from, period_to, lines_total, covers_from, covers_to, report)
  select p_owner, p_channel, p_profile_key, p_profile_label, min((l->>'entry_date')::date), max((l->>'entry_date')::date), count(*), p_covers_from, p_covers_to, coalesce(p_report, '{}'::jsonb)
    from jsonb_array_elements(p_lines) l
  returning id into v_import;

  insert into public.channel_statement_entries (account_owner_id, channel, profile_key, profile_label, source, import_id, line_key, entry_date, available_date,
    entry_type, original_type, confirmation_code, reservation_status, booked_on, stay_start, stay_end, nights, listing_title, description, reference_code,
    currency, amount, transferred_amount, service_fee, cleaning_fee, gross_amount, raw)
  select p_owner, p_channel, p_profile_key, p_profile_label, 'file', v_import, l.line_key, l.entry_date, l.available_date,
    l.entry_type, l.original_type, l.confirmation_code, l.reservation_status, l.booked_on, l.stay_start, l.stay_end, l.nights, l.listing_title, l.description, l.reference_code,
    l.currency, l.amount, l.transferred_amount, l.service_fee, l.cleaning_fee, l.gross_amount, coalesce(l.raw, '{}'::jsonb)
    from jsonb_populate_recordset(null::public.channel_statement_entries, p_lines) l
  on conflict (account_owner_id, channel, profile_key, line_key) do nothing;
  get diagnostics v_new = row_count;

  if p_covers_from is not null then
    -- Linha que voltou em um arquivo comprovado volta a somar.
    update public.channel_statement_entries e
       set superseded_at = null, superseded_reason = null, superseded_import_id = null, replaced_by_entry_id = null
     where e.account_owner_id = p_owner and e.channel = p_channel and e.profile_key = p_profile_key and e.source = 'file' and e.superseded_at is not null
       and e.entry_date between p_covers_from and p_covers_to
       and e.line_key in (select l->>'line_key' from jsonb_array_elements(p_lines) l);
    -- Linha do período que não veio mais: sai da soma, com a substituta quando há uma só possível.
    update public.channel_statement_entries e
       set superseded_at = now(), superseded_import_id = v_import, replaced_by_entry_id = c.id,
           superseded_reason = case when c.id is null then 'absent' else 'replaced' end
      from public.channel_statement_entries o
      left join lateral (
        select case when count(*) = 1 then (array_agg(x.id))[1] end as id from public.channel_statement_entries x
         where x.import_id = v_import and x.confirmation_code = o.confirmation_code and x.entry_type = o.entry_type and x.currency = o.currency
      ) c on true
     where o.id = e.id and e.account_owner_id = p_owner and e.channel = p_channel and e.profile_key = p_profile_key and e.source = 'file'
       and e.superseded_at is null and e.amount is not null and e.entry_date between p_covers_from and p_covers_to
       and e.line_key not in (select l->>'line_key' from jsonb_array_elements(p_lines) l);
    get diagnostics v_superseded = row_count;
  end if;
  update public.channel_statement_imports set lines_new = v_new where id = v_import;
  return jsonb_build_object('import_id', v_import, 'lines_new', v_new, 'lines_superseded', v_superseded);
end
$fn$;
revoke all on function public.import_channel_statement(uuid, text, text, text, jsonb, jsonb, date, date, jsonb) from public, anon, authenticated;
grant execute on function public.import_channel_statement(uuid, text, text, text, jsonb, jsonb, date, date, jsonb) to service_role;

revoke all on public.channel_statement_reservations, public.channel_statement_listing_map, public.channel_statement,
  public.channel_statement_monthly, public.channel_reservation_listing from public, anon, authenticated;
grant select on public.channel_statement_reservations, public.channel_statement_listing_map, public.channel_statement,
  public.channel_statement_monthly, public.channel_reservation_listing to service_role;

end
$mig$;

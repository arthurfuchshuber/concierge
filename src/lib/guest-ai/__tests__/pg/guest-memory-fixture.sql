-- Ambiente LOCAL de teste da memória do hóspede (nunca vai para produção). Completa o ambiente "tipo Supabase" com o
-- que foi lido em produção em 30/11/2026 (`sandbox_exec` faz login e ignora RLS) e com as tabelas e colunas que a
-- memória lê. Produção tem 13 anúncios em 12 imóveis, então o imóvel não é único no anúncio.
do $$ begin execute format('alter database %I set timezone = %L', current_database(), 'UTC'); end $$;
alter role sandbox_exec with login bypassrls;
create table if not exists public.property_reservations (id uuid primary key, property_id uuid not null);
alter table public.property_chat_conversations add column if not exists reservation_id uuid;
alter table public.property_reservations add column if not exists checkin_date date;
alter table public.property_reservations add column if not exists checkout_date date;
alter table public.property_reservations add column if not exists status text;
alter table public.property_reservations add column if not exists source text not null default 'channex';
alter table public.property_reservations add column if not exists external_uid text;
alter table public.property_reservations add column if not exists guest_contacts jsonb;
alter table public.property_reservations add column if not exists guest_hint text;
create table if not exists public.guest_arrival_status (
  reservation_id uuid not null, kind text not null, status text,
  done_at timestamptz, concluded_at timestamptz, updated_at timestamptz not null default now());
create table if not exists public.channex_raw_records (
  id uuid primary key default gen_random_uuid(), entity_type text not null, channex_id text not null, payload jsonb not null);
alter table public.property_listing_raw_data add column if not exists airbnb_ai_toggled_at timestamptz;
alter table public.property_listing_raw_data add column if not exists created_at timestamptz not null default now();
alter table public.property_listing_raw_data drop constraint if exists property_listing_raw_data_property_id_key;
grant select, update on public.property_listing_raw_data to service_role;

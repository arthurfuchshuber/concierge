-- Schema Sentinel da Channex (02/12/2026): registro de TODO caminho já visto nos payloads, com contagem por estado,
-- para detectar campo novo e desvio (campo que vinha preenchido e passou a vir mascarado/vazio/ausente).
-- Só nomes de caminho e contadores: nenhum valor de hóspede é guardado aqui. Escrita só pelo servidor (service_role).
create table if not exists public.channex_schema_registry (
  source text not null,
  path text not null,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  filled_count integer not null default 0,
  masked_count integer not null default 0,
  empty_count integer not null default 0,
  missing_count integer not null default 0,
  last_state text not null default 'filled' check (last_state in ('filled','masked','empty','missing')),
  last_filled_at timestamptz,
  alerted_at timestamptz,
  primary key (source, path)
);
alter table public.channex_schema_registry enable row level security;
-- leitura para admins do SaaS (tela de auditoria futura); sem política de escrita para usuários
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'channex_schema_registry' and policyname = 'saas admins read schema registry') then
    create policy "saas admins read schema registry" on public.channex_schema_registry for select to authenticated
      using (exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role = 'admin'));
  end if;
end $$;

-- Segurança (linter) + estabilização do Schema Sentinel da Channex (04/12/2026). Idempotente; nada destrutivo.

-- 1) Função de gatilho com search_path fixo e sem execução direta por API.
create or replace function public.property_playbook_entries_touch()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke execute on function public.property_playbook_entries_touch() from public, anon, authenticated;

-- Funções de gatilho expostas como RPC: só disparam como gatilho (o gatilho não depende de EXECUTE do chamador).
revoke execute on function public.unify_ical_channex_stay() from public, anon, authenticated;
revoke execute on function public.guide_live_ping() from public, anon, authenticated;

-- 2) Snapshot de faturamento: só o agendador (pg_cron, como dono) e o service_role.
revoke execute on function public.kick_billing_snapshot() from public, anon, authenticated;
grant execute on function public.kick_billing_snapshot() to service_role;

-- 3) Histerese do realerta: sequência de revisões seguidas com o campo preenchido.
alter table public.channex_schema_registry add column if not exists filled_streak integer not null default 0;

-- 4) Alertas de desvio já tratados pela autocura (mascaramento permanente da Channex desde 16/11/2026): baixa
--    administrativa. O registro do sentinela mantém `alerted_at`, então eles não reabrem com a oscilação.
update public.ai_alerts
set status = 'resolved',
    updated_at = now(),
    metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('resolved_by', 'migration:20261204140000', 'resolved_reason', 'autocura ativa; mascaramento permanente da Channex')
where kind = 'channex_schema_drift' and status = 'open';

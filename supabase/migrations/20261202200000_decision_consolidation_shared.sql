-- Consolidação da decisão humana COMPARTILHADA entre a equipe (02/12/2026): quem trata o cartão "Pontual × Regra da IA"
-- primeiro fecha para todos, em qualquer máquina. Colunas novas + duas funções (só service_role); a tabela segue sem
-- UPDATE direto para o usuário. Idempotente. O código tolera a migration ausente (o cartão só não some para os outros).
alter table public.guest_ai_human_decisions
  add column if not exists consolidated_at timestamptz,
  add column if not exists consolidated_by uuid,
  add column if not exists consolidated_choice text check (consolidated_choice in ('once', 'rule')),
  add column if not exists consolidated_scope text check (consolidated_scope in ('property', 'multiple', 'city', 'account'));

-- Reivindica a consolidação de forma atômica: devolve true só para quem chegou primeiro.
create or replace function public.guest_ai_decision_consolidate(
  p_decision_id uuid, p_user uuid, p_choice text, p_scope text
) returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare v_n int;
begin
  update public.guest_ai_human_decisions
     set consolidated_at = now(), consolidated_by = p_user, consolidated_choice = p_choice, consolidated_scope = p_scope
   where id = p_decision_id and status = 'decided' and consolidated_at is null;
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;

-- Desfaz a reivindicação quando a gravação da regra falhou (a equipe pode tentar de novo).
create or replace function public.guest_ai_decision_consolidation_release(p_decision_id uuid, p_user uuid)
returns void
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  update public.guest_ai_human_decisions
     set consolidated_at = null, consolidated_by = null, consolidated_choice = null, consolidated_scope = null
   where id = p_decision_id and consolidated_by = p_user;
$$;

revoke all on function public.guest_ai_decision_consolidate(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.guest_ai_decision_consolidation_release(uuid, uuid) from public, anon, authenticated;
grant execute on function public.guest_ai_decision_consolidate(uuid, uuid, text, text) to service_role;
grant execute on function public.guest_ai_decision_consolidation_release(uuid, uuid) to service_role;

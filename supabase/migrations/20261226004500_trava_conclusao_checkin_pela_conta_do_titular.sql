-- =====================================================================================================
-- Trava de conclusão de check-in gravada direto pelo painel (26/12/2026)
--
-- Registra no repositório a função e o gatilho que já existem no banco. A versão anterior foi aplicada fora do
-- repositório e recusava, por engano, a equipe com permissão de operação: conferia a permissão com o imóvel no lugar
-- do titular da conta. Esta é a versão corrigida, igual à que o titular recebeu para rodar no editor SQL.
--
-- Quem conclui: o titular do imóvel, a equipe com permissão de operação na conta dele e o administrador da plataforma.
-- IA, guia do hóspede e rotinas do servidor (service_role) não passam por esta trava.
-- Um único comando (bloco DO), pode rodar de novo, não altera nenhum dado.
--
-- Conferência (só leitura). Esperado: true, O
-- select position('p.owner_id into v_owner' in prosrc) > 0,
--        (select tgenabled from pg_trigger where tgname = 'trg_guard_checkin_direct_write')
--   from pg_proc where oid = 'public.guard_checkin_direct_write()'::regprocedure;
-- =====================================================================================================

do $mig$
begin

create or replace function public.guard_checkin_direct_write()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  v_owner uuid;
begin
  -- IA, guia do hóspede e rotinas do servidor não passam por esta trava
  if current_user <> 'authenticated' then
    return new;
  end if;

  if new.kind = 'checkin' and new.status = 'done'
     and (tg_op = 'INSERT' or old.status is distinct from 'done') then

    -- CORREÇÃO: a permissão é conferida na conta do TITULAR do imóvel, não no imóvel
    select p.owner_id into v_owner from public.properties p where p.id = new.property_id;

    if not coalesce(
         v_owner = auth.uid()
         or public.has_member_permission(auth.uid(), v_owner, 'operation_edit')
         or public.has_role(auth.uid(), 'admin'), false) then
      raise exception 'Acesso negado: você não tem permissão para concluir check-ins neste imóvel.'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$fn$;

drop trigger if exists trg_guard_checkin_direct_write on public.guest_arrival_status;
create trigger trg_guard_checkin_direct_write
  before insert or update on public.guest_arrival_status
  for each row execute function public.guard_checkin_direct_write();

end;
$mig$;

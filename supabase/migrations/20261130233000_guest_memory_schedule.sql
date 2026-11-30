-- MEMÓRIA DO HÓSPEDE · execução automática (decisão do titular de 30/11/2026).
-- A estadia fica pronta às 23h do dia do check-out, no fuso do imóvel (decidido no processo). O relógio do banco
-- chama o processo a cada 5 minutos; cada chamada resume o que estiver pronto, até 10 ao mesmo tempo, e a seguinte
-- continua até a fila zerar. Sem nada pronto, a chamada termina sem chamar o modelo e sem custo.
-- Nada roda enquanto o secret `GUEST_MEMORY_WORKER` não for exatamente `on` (o processo devolve "off" na hora).
-- Requer `20261130210000_guest_ai_guest_memory.sql`. Idempotente.
begin;

do $pre$
begin
  if pg_catalog.to_regprocedure('public.guest_ai_stay_memory_scope(uuid)') is null then
    raise exception 'memória do hóspede: aplique antes 20261130210000_guest_ai_guest_memory.sql' using errcode = '55000';
  end if;
end
$pre$;

-- Fila: até 200 candidatas por consulta, as de check-out mais antigo primeiro (o processo escolhe as prontas).
-- Mesma assinatura e mesmo retorno da versão anterior; só muda o corpo.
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
   order by q.co_date, q.retried, coalesce(q.due_at, s.confirmed_at), q.rid
   limit greatest(1, least(coalesce(p_limit, 200), 200));
end
$$;
revoke all on function public.guest_ai_pending_stay_memories(integer) from public;
do $perm$
declare r text;
begin
  foreach r in array array['anon', 'authenticated', 'sandbox_exec'] loop
    if exists (select 1 from pg_catalog.pg_roles x where x.rolname = r) then
      execute format('revoke all on function public.guest_ai_pending_stay_memories(integer) from %I', r);
    end if;
  end loop;
end
$perm$;
grant execute on function public.guest_ai_pending_stay_memories(integer) to service_role;

-- Relógio: a cada 5 minutos. A requisição espera até 150 s (sem `timeout_milliseconds` o pg_net corta em 5 s);
-- o processo só começa estadias nos primeiros 70 s, então a mais lenta termina antes disso.
do $cron$
begin
  if exists (select 1 from cron.job where jobname = 'guest-memory-hourly') then
    perform cron.unschedule('guest-memory-hourly');
  end if;
  if exists (select 1 from cron.job where jobname = 'guest-memory-5min') then
    perform cron.unschedule('guest-memory-5min');
  end if;
  perform cron.schedule(
    'guest-memory-5min',
    '*/5 * * * *',
    $job$
    select net.http_post(
      url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/guest-memory',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 150000
    ) as request_id;
    $job$
  );
end
$cron$;

commit;

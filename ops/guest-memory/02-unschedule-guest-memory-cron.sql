-- MEMÓRIA DO HÓSPEDE · remove o relógio da memória (desligamento total). Idempotente.
-- Para só pausar, basta o secret `GUEST_MEMORY_WORKER=off`. Para religar, reaplicar
-- `supabase/migrations/20261130233000_guest_memory_schedule.sql`.
do $cron$
begin
  if exists (select 1 from cron.job where jobname = 'guest-memory-5min') then
    perform cron.unschedule('guest-memory-5min');
  end if;
  if exists (select 1 from cron.job where jobname = 'guest-memory-hourly') then
    perform cron.unschedule('guest-memory-hourly');
  end if;
end
$cron$;

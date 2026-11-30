-- MEMÓRIA DO HÓSPEDE · agenda o processo pós-checkout (a cada hora, minuto 41; até 10 estadias por ciclo).
-- NÃO aplicar sem autorização específica do titular. Pré-requisitos e ordem no README desta pasta.
--
-- `timeout_milliseconds := 150000` é obrigatório: sem ele o `pg_net` encerra o pedido em 5 s (padrão) e o ciclo
-- morre no meio (ver `supabase/migrations/20260911190000_cron_timeouts.sql`). É a mesma espera do turno longo da
-- IA (`dispatch_guest_ai_turn`). O processo se limita por dentro: só começa estadias nos primeiros 70 s do ciclo
-- (`GUEST_MEMORY_START_WINDOW_MS`), de modo que a mais lenta possível termina antes dos 150 s.
--
-- Minuto 41: fora dos múltiplos de 5 (agendamentos de 5, 15 e 30 minutos) e longe do minuto 17
-- (`reindex-system-knowledge`) e do 25 (`guest-followup-hourly`). Antes de aplicar, conferir os agendamentos que
-- existem de fato no banco (a pasta de migrations não é espelho fiel): select jobname, schedule from cron.job order by 1;
--
-- Idempotente: remove o agendamento anterior com o mesmo nome antes de criar.
do $cron$
begin
  if exists (select 1 from cron.job where jobname = 'guest-memory-hourly') then
    perform cron.unschedule('guest-memory-hourly');
  end if;
  perform cron.schedule(
    'guest-memory-hourly',
    '41 * * * *',
    $job$
    select net.http_post(
      url := 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/cron/guest-memory',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
      ),
      body := jsonb_build_object('limit', 10),
      timeout_milliseconds := 150000
    ) as request_id;
    $job$
  );
end
$cron$;

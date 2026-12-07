-- FIXTURE LOCAL DE TESTE (somente PostgreSQL descartável; NUNCA rodar em produção).
-- Semeia segredos FICTÍCIOS em todos os tipos de campo de texto que os 4 blocos exportam.
create or replace function public.touch_updated_at() returns trigger language plpgsql as $f$
begin
  perform net.http_post(url := 'https://x.example.com/f', headers := jsonb_build_object('apikey', 'FAKEfixFn1'));
  perform dblink_connect('host=db.example.com user=app password=FAKEfixFn2');
  return new;
end $f$;
create or replace function public.merge_duplicate_stay(p_id uuid) returns void language plpgsql as $f$
begin
  if not has_member_permission(p_id, auth.uid(), 'operation_edit') then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
end $f$;
create or replace function public.has_member_permission(uuid, uuid, text) returns boolean language sql as $f$ select true $f$;
create policy p_segredo on public.guest_arrival_status for select to authenticated
  using (((current_setting('request.headers', true))::json ->> 'x-api-key') = 'FAKEfixPol1');
create policy p_legit on public.guest_arrival_status for update to authenticated
  using (property_id is not null) with check (status <> 'blocked');
create or replace function public.notify_hook() returns trigger language plpgsql as $f$ begin return new; end $f$;
create trigger t_hook after update on public.guest_arrival_status for each row
  execute function public.notify_hook('https://hooks.slack.com/services/T0/B0/FAKEfixTrg1');
alter table public.guest_arrival_status add column webhook_secret text default 'sk_live_FAKEfixDef1abcdefghij';
create index ix_segredo on public.guest_arrival_status (kind) where (cleaning_type <> 'Qw12Er34Ty56Ui78Op90As12');
alter table public.guest_arrival_status add constraint ck_segredo check (coalesce(cleaning_type, '') <> 'token=FAKEfixChk1');
insert into cron.job(jobid, jobname, schedule, active, command, database, username, nodename, nodeport)
values (5, 'ops-push token=FAKEfixJob1', '*/10 * * * *', true, 'select 1', 'postgres', 'postgres', 'localhost', 5432);
insert into cron.job_run_details(jobid, runid, job_pid, database, username, command, status, return_message, start_time, end_time)
values (5, 105, 1, 'postgres', 'postgres', 'x', 'failed', 'ok', now() - interval '1 min', now());
insert into public.reservation_events(property_id, kind, detail, actor_id)
values ('00000000-0000-0000-0000-00000000000a', 'previsao_hora apikey=FAKEfixKind1',
        '{"side":"checkin","from":"14:00","to":"password=FAKEfixDet1"}', '00000000-0000-0000-0000-0000000000e2');

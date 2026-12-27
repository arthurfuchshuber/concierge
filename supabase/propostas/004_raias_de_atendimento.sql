-- M7.5.69 · PROPOSTA (NÃO APLICADA). NÃO ESTÁ EM supabase/migrations DE PROPÓSITO: só vai ao titular na hora de ligar.
-- Raias de atendimento: turnos da IA em paralelo, com limite.
-- Só cria objetos novos. Nada muda até o código chamar enqueue_guest_ai_turn (chave GUEST_AI_TURN_LANES).
-- `dispatch_guest_ai_turn` (disparo atual) fica como está.
create extension if not exists http with schema extensions;

-- Fila de turnos. Linha apagada quando o turno acaba. Carrega o mesmo corpo que o pg_net já guarda hoje.
create table if not exists public.guest_ai_turn_queue (
  id bigint generated always as identity primary key,
  conversation_id uuid not null,
  payload jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  net_request_id bigint,          -- preenchido só quando saiu pelo caminho de reserva (pg_net)
  net_started_at timestamptz
);
create index if not exists guest_ai_turn_queue_conv on public.guest_ai_turn_queue (conversation_id);
alter table public.guest_ai_turn_queue enable row level security;
revoke all on public.guest_ai_turn_queue from public, anon, authenticated, service_role;

-- Travas: 7569 = decisões da fila (curta); (7570, raia) = raia livre; (7571, conversa) = conversa em atendimento.

-- A linha ainda está em atendimento pelo caminho de reserva (pg_net)? Quem diz que acabou é a resposta gravada por ele:
-- `net_started_at` é a hora de ENFILEIRAR, e o turno pode ter esperado atrás de uma rotina. Sem resposta, desiste em
-- 300 s, antes de a M7.5.68 assumir (330 s).
create or replace function public.guest_ai_turn_net_live(q public.guest_ai_turn_queue) returns boolean
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select q.net_started_at is not null
     and not exists (select 1 from net._http_response r where r.id = q.net_request_id)
     and q.net_started_at > clock_timestamp() - interval '300 seconds';
$$;

create or replace function public.enqueue_guest_ai_turn(p_turn jsonb) returns text
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_conv uuid; v_at timestamptz; v_msg text; v_id bigint; v_net bigint;
  v_rows int; v_free int; v_idle int; v_alive int; v_waiting int; v_plain boolean; v_busy boolean;
begin
  if p_turn is null or jsonb_typeof(p_turn) <> 'object' then
    raise exception 'enqueue_guest_ai_turn: turno inválido';
  end if;
  v_conv := coalesce(p_turn->>'convId', p_turn->>'conversationId')::uuid;
  if v_conv is null then raise exception 'enqueue_guest_ai_turn: conversa ausente'; end if;
  -- retomadas (credencial devolvida, guia, equipe) têm motivo próprio: nunca são trocadas por outra mensagem
  v_plain := not (p_turn ?| array['surface', 'credentialResumeOf', 'awaitingTeam']);
  v_at := nullif(p_turn->>'guestCreatedAt', '')::timestamptz;
  v_msg := p_turn->>'guestMessageId';

  perform pg_advisory_xact_lock(7569);

  -- limpeza só aqui, nunca na raia: a transação da raia é longa e não pode segurar linha de outro turno.
  -- 180 s é o que a retomada do turno morto (M7.5.68, 330 s) já admite de fila. Mais velho que isso, a vez é dela.
  delete from public.guest_ai_turn_queue where id in (
    select q.id from public.guest_ai_turn_queue q
     where (q.net_started_at is not null and not public.guest_ai_turn_net_live(q))
        or (q.net_started_at is null and q.created_at < clock_timestamp() - interval '180 seconds')
     for update skip locked);

  -- o mesmo pedido já está na fila (o código não recebeu a resposta e tentou de novo): uma vez só
  if exists (
    select 1 from public.guest_ai_turn_queue
     where conversation_id = v_conv
       and (payload - 'dispatchedAt' = p_turn - 'dispatchedAt'
            or (v_plain and payload->>'guestMessageId' = v_msg
                and not (payload ?| array['surface', 'credentialResumeOf', 'awaitingTeam'])))) then
    return 'duplicate';
  end if;

  -- a conversa está em atendimento? linha presa por uma raia, ou no caminho de reserva sem resposta ainda
  select count(*) into v_rows from public.guest_ai_turn_queue where conversation_id = v_conv;
  select count(*) into v_free from (
    select 1 from public.guest_ai_turn_queue
     where conversation_id = v_conv and net_started_at is null for update skip locked) x;
  v_busy := v_rows > v_free;

  -- mensagem mais nova assume a vez da anterior que ainda não começou: a IA responde o bloco inteiro
  if v_plain and v_at is not null then
    delete from public.guest_ai_turn_queue where id in (
      select id from public.guest_ai_turn_queue
       where conversation_id = v_conv and net_started_at is null
         and not (payload ?| array['surface', 'credentialResumeOf', 'awaitingTeam'])
         and (payload->>'guestCreatedAt')::timestamptz < v_at
       for update skip locked);
  end if;

  insert into public.guest_ai_turn_queue (conversation_id, payload) values (v_conv, p_turn) returning id into v_id;
  -- raias vivas = livres + atendendo. As livres podem estar todas se renovando (menos de 1 s): com a conversa ocupada,
  -- confirma por até 2,5 s antes de concluir que pararam, para não abrir dois turnos na mesma conversa.
  for i in 0..10 loop
    select count(*) filter (where classid = 7570), count(*) into v_idle, v_alive from pg_locks
     where locktype = 'advisory' and classid in (7570, 7571) and objsubid = 2 and granted
       and database = (select oid from pg_database where datname = current_database());
    exit when v_alive > 0 or not v_busy or i = 10;
    perform pg_sleep(0.25);
  end loop;
  -- mesma conversa: espera a vez, em ordem. Sem raia viva ninguém a pegaria: sai pelo caminho de hoje.
  if v_busy and v_alive > 0 then return 'queued'; end if;

  -- esperando uma raia: linhas soltas, uma por conversa, fora as conversas já em atendimento
  select count(distinct w.conversation_id) into v_waiting
    from (select conversation_id from public.guest_ai_turn_queue where net_started_at is null for update skip locked) w
   where not exists (select 1 from pg_locks l where l.locktype = 'advisory' and l.classid = 7571 and l.granted
                      and l.objid::bigint = (hashtext(w.conversation_id::text)::bigint & 4294967295))
     and not exists (select 1 from public.guest_ai_turn_queue n
                      where n.conversation_id = w.conversation_id and n.net_started_at is not null);
  if v_alive > 0 and v_waiting <= v_idle then return 'lane'; end if;

  -- limite cheio: o pg_net vale como UMA vaga a mais, porque ele só começa o próximo quando o anterior acaba.
  -- Se ela também está ocupada, o turno espera a primeira raia que vagar. Raias paradas: tudo sai pelo caminho de hoje.
  if v_alive > 0 and exists (select 1 from public.guest_ai_turn_queue where net_started_at is not null) then
    return 'waiting';
  end if;
  v_net := public.dispatch_guest_ai_turn(p_turn);
  update public.guest_ai_turn_queue set net_request_id = v_net, net_started_at = clock_timestamp() where id = v_id;
  return 'pg_net';
end $$;

-- Uma raia: espera um turno por até 55 s, atende UM e termina. O pg_cron abre de novo em até 1 s.
create or replace function public.guest_ai_turn_lane(p_lane int) returns text
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  c record; v_id bigint; v_payload jsonb; v_secret text; v_status int; v_until timestamptz := clock_timestamp() + interval '55 seconds';
begin
  if not pg_try_advisory_lock(7570, p_lane) then return 'already_running'; end if;
  loop
    -- só leitura até escolher: nada de gravar aqui, porque esta transação dura até 205 s
    if exists (select 1 from public.guest_ai_turn_queue
                where net_started_at is null and created_at > clock_timestamp() - interval '180 seconds') then
      perform pg_advisory_lock(7569);
      for c in
        select q.id, q.conversation_id, q.payload from public.guest_ai_turn_queue q
         where q.net_started_at is null and q.created_at > clock_timestamp() - interval '180 seconds'
           and not exists (select 1 from public.guest_ai_turn_queue n
                            where n.conversation_id = q.conversation_id and public.guest_ai_turn_net_live(n))
         order by q.id
      loop
        continue when not pg_try_advisory_xact_lock(7571, hashtext(c.conversation_id::text));
        perform 1 from public.guest_ai_turn_queue where id = c.id for update skip locked;
        if found then v_id := c.id; v_payload := c.payload; exit; end if;
      end loop;
      if v_id is not null then
        perform pg_advisory_unlock(7570, p_lane);    -- deixa de contar como livre antes de soltar a decisão
        perform pg_advisory_unlock(7569);
        exit;
      end if;
      perform pg_advisory_unlock(7569);
    end if;
    if clock_timestamp() >= v_until then
      perform pg_advisory_unlock(7570, p_lane);
      return 'idle';
    end if;
    perform pg_sleep(0.25);
  end loop;

  begin
    select decrypted_secret into strict v_secret from vault.decrypted_secrets where name = 'cron_secret';
    perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '150000');
    select r.status into v_status from extensions.http((
      'POST', 'https://project--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app/api/public/ia/turno',
      array[extensions.http_header('x-cron-secret', v_secret)], 'application/json', v_payload::text)::extensions.http_request) r;
  exception when others then
    raise warning 'guest_ai_turn_lane: turno sem resposta (%)', sqlstate;  -- igual a hoje: a M7.5.68 cuida
  end;
  delete from public.guest_ai_turn_queue where id = v_id;
  return coalesce(v_status::text, 'no_response');
end $$;

revoke all on function public.guest_ai_turn_net_live(public.guest_ai_turn_queue), public.enqueue_guest_ai_turn(jsonb), public.guest_ai_turn_lane(int)
  from public, anon, authenticated, service_role;
grant execute on function public.enqueue_guest_ai_turn(jsonb) to service_role;

-- 3 raias. O teto geral do banco é 120 s por comando; a raia precisa de até 55 + 150 s.
select cron.schedule('guest-ai-raia-1', '1 seconds', $$set statement_timeout = '215s'; select public.guest_ai_turn_lane(1)$$);
select cron.schedule('guest-ai-raia-2', '1 seconds', $$set statement_timeout = '215s'; select public.guest_ai_turn_lane(2)$$);
select cron.schedule('guest-ai-raia-3', '1 seconds', $$set statement_timeout = '215s'; select public.guest_ai_turn_lane(3)$$);
select cron.schedule('guest-ai-raias-historico', '17 6 * * *', $$delete from cron.job_run_details d using cron.job j
  where j.jobid = d.jobid and j.jobname like 'guest-ai-raia-%' and d.end_time < now() - interval '2 days'$$);

-- VOLTA (nesta ordem): tirar a chave GUEST_AI_TURN_LANES do código; depois
-- select cron.unschedule(jobname) from cron.job where jobname like 'guest-ai-raia%';
-- drop function public.guest_ai_turn_lane(int), public.enqueue_guest_ai_turn(jsonb), public.guest_ai_turn_net_live(public.guest_ai_turn_queue);
-- drop table public.guest_ai_turn_queue;

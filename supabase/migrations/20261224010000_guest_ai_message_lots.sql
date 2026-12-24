-- M7.5.18 — ESPERA ADAPTATIVA, LOTE DE MENSAGENS E ENVIO COM INTENÇÃO DURÁVEL (Airbnb). NÃO APLICADA em produção:
-- o titular revisa e aplica (decisão de 24/12/2026: espera adaptativa até 20 s; autorização com limites: sem
-- migration em produção, sem merge, sem publicação sem novo cartão).
--
-- O QUE FAZ
--  1. `guest_ai_lots`: um LOTE aberto por conversa (as mensagens seguidas do hóspede que serão respondidas juntas).
--     `first_lot_at` (chegada durável da 1ª mensagem do lote) é a origem IMUTÁVEL dos prazos: base = +12 s, teto = +20 s.
--  2. `guest_ai_lot_attempts`: cada tentativa de gerar/enviar a resposta de um lote, com `claim_epoch` crescente
--     (fencing) e lease. Só a tentativa vigente pode avançar; quem perdeu a época não envia.
--  3. `guest_ai_outbox`: a INTENÇÃO de envio ao Airbnb, uma por (lote, versão do conteúdo), gravada na mesma transação
--     que leva a tentativa a `sending` (ponto sem retorno). Resultado ambíguo fica registrado até reconciliar.
--  4. Funções SECURITY DEFINER (somente service_role): upsert do lote, reivindicação, avanço, envio, resolução, varredura.
-- ORDEM GLOBAL DE LOCKS (evita deadlock): advisory da conversa (no upsert e no resolve) → LOTE → TENTATIVA → OUTBOX. Toda função
-- que toca mais de uma dessas linhas trava o lote primeiro.
-- NADA É APAGADO NEM ALTERADO nas tabelas existentes (`guest_ai_turns` e a barreira atual seguem valendo).
-- Sem texto de hóspede: a outbox guarda só a resposta da IA que será enviada (RLS sem política: só o servidor lê/escreve).
-- Idempotente (create if not exists / create or replace).

create table if not exists public.guest_ai_lots (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  property_id uuid not null,
  first_lot_at timestamptz not null,
  base_deadline_at timestamptz not null,
  lot_deadline_at timestamptz not null,
  content_version integer not null default 1,
  newest_message_id uuid not null,
  newest_received_at timestamptz not null,
  -- 1ª mensagem que chegou DEPOIS do ponto sem retorno (sending): abre o lote seguinte quando este fechar.
  -- mensagens que chegaram durante `sending`: `deferred_first_at` = chegada da 1ª (vira first_lot_at do próximo lote);
  -- `deferred_message_id`/`deferred_newest_at` = a MAIS NOVA delas; `deferred_count` = quantas.
  deferred_message_id uuid,
  deferred_first_at timestamptz,
  deferred_newest_at timestamptz,
  deferred_count integer not null default 0,
  lot_state text not null default 'waiting',
  close_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint guest_ai_lots_state_check check (lot_state in ('waiting', 'in_progress', 'closed')),
  constraint guest_ai_lots_close_reason_check check (
    (lot_state = 'closed' and close_reason in ('delivered', 'aborted_before_send', 'failed'))
    or (lot_state <> 'closed' and close_reason is null)),
  constraint guest_ai_lots_deadlines_check check (
    base_deadline_at = first_lot_at + interval '12 seconds' and lot_deadline_at = first_lot_at + interval '20 seconds'),
  constraint guest_ai_lots_version_check check (content_version >= 1)
);
-- no máximo UM lote aberto por conversa (criação atômica: dois webhooks simultâneos não criam dois lotes)
create unique index if not exists guest_ai_lots_one_open_per_conversation
  on public.guest_ai_lots (conversation_id) where lot_state <> 'closed';

-- mensagens já incorporadas (dedupe durável e atômico: UMA linha por conversa e mensagem, para sempre no lote em que entrou)
create table if not exists public.guest_ai_lot_messages (
  conversation_id uuid not null,
  message_id uuid not null,
  lot_id uuid not null references public.guest_ai_lots (id) on delete cascade,
  received_at timestamptz not null,
  deferred boolean not null default false,
  -- sinal S2 (webhook atrasado) calculado no webhook e guardado com a mensagem: o lote seguinte usa o da mensagem que o dispara
  late_webhook boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (conversation_id, message_id)
);

create table if not exists public.guest_ai_lot_attempts (
  id uuid primary key default gen_random_uuid(),
  lot_id uuid not null references public.guest_ai_lots (id) on delete cascade,
  content_version integer not null,
  claim_epoch integer not null,
  owner text not null,
  lease_expires_at timestamptz not null,
  attempt_state text not null default 'claimed',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint guest_ai_lot_attempts_state_check check (
    attempt_state in ('claimed', 'generating', 'sending', 'delivered', 'fenced', 'expired', 'failed')),
  constraint guest_ai_lot_attempts_epoch_unique unique (lot_id, claim_epoch)
);

create table if not exists public.guest_ai_outbox (
  id uuid primary key default gen_random_uuid(),
  lot_id uuid not null references public.guest_ai_lots (id) on delete cascade,
  attempt_id uuid not null references public.guest_ai_lot_attempts (id) on delete cascade,
  conversation_id uuid not null,
  content_version integer not null,
  reply_text text not null,
  outbox_state text not null default 'pending',
  external_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint guest_ai_outbox_state_check check (outbox_state in ('pending', 'sent', 'ambiguous', 'failed')),
  constraint guest_ai_outbox_text_check check (length(reply_text) between 1 and 4000),
  -- UMA intenção de envio por (lote, versão): a chave de idempotência é o id estável da outbox, nunca o epoch
  constraint guest_ai_outbox_one_intent unique (lot_id, content_version)
);

alter table public.guest_ai_lots enable row level security;
alter table public.guest_ai_lot_attempts enable row level security;
alter table public.guest_ai_outbox enable row level security;
alter table public.guest_ai_lot_messages enable row level security;
revoke all on public.guest_ai_lots, public.guest_ai_lot_attempts, public.guest_ai_outbox, public.guest_ai_lot_messages from public, anon, authenticated;
-- sem DELETE: a intenção de envio é durável (as linhas só somem por ON DELETE CASCADE de um lote apagado pelo dono do esquema)
grant select, insert, update on public.guest_ai_lots, public.guest_ai_lot_attempts, public.guest_ai_outbox, public.guest_ai_lot_messages to service_role;

-- 1) Mensagem nova do hóspede entra no lote (transição atômica única).
--  - dedupe DURÁVEL: guest_ai_lot_messages tem PK (conversation_id, message_id); qualquer repetição (inclusive de uma
--    mensagem que já deixou de ser a última) devolve o estado atual sem mudar versão nem tentativas;
--  - sem lote aberto: cria (first_lot_at = chegada durável desta mensagem);
--  - lote aberto sem tentativa em `sending`: content_version+1, newest = esta, tentativas claimed/generating viram
--    `fenced`, o lote volta a `waiting` (first_lot_at e prazos preservados);
--  - tentativa em `sending` (ponto sem retorno): NÃO cancela; TODAS as mensagens seguintes ficam adiadas (flag
--    `deferred` em guest_ai_lot_messages; `deferred_first_at` = 1ª chegada, `deferred_message_id` = a mais nova,
--    `deferred_count` = quantas) e passam juntas para o lote seguinte quando este fechar;
--  - a conversa não pode mudar de imóvel: property_id diferente do lote aberto é rejeitado.
-- Serialização: lock consultivo por conversa e depois o lote (ordem global lote → tentativa → outbox).
create or replace function public.guest_ai_lot_upsert(
  p_conversation_id uuid, p_property_id uuid, p_message_id uuid, p_received_at timestamptz, p_late_webhook boolean default false
) returns table (lot_id uuid, content_version integer, first_lot_at timestamptz, base_deadline_at timestamptz,
                 lot_deadline_at timestamptz, is_new boolean, deferred boolean)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v_lot public.guest_ai_lots;
  v_msg public.guest_ai_lot_messages;
  v_sending boolean;
begin
  if p_conversation_id is null or p_property_id is null or p_message_id is null or p_received_at is null then
    raise exception 'guest_ai_lot_upsert: parâmetros obrigatórios ausentes';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_conversation_id::text, 0));
  -- a conversa pertence a UM imóvel para sempre: vale também depois que os lotes fecham (lotes nunca são apagados)
  if exists (select 1 from public.guest_ai_lots h where h.conversation_id = p_conversation_id and h.property_id <> p_property_id) then
    raise exception 'guest_ai_lot_upsert: a conversa já está associada a outro imóvel';
  end if;
  select * into v_lot from public.guest_ai_lots l
    where l.conversation_id = p_conversation_id and l.lot_state <> 'closed' for update;
  -- mensagem repetida (webhook duplicado, em qualquer posição): idempotente
  select * into v_msg from public.guest_ai_lot_messages m
    where m.conversation_id = p_conversation_id and m.message_id = p_message_id;
  if found then
    if v_lot.id is null or v_lot.id <> v_msg.lot_id then
      select * into v_lot from public.guest_ai_lots l where l.id = v_msg.lot_id;
    end if;
    return query select v_lot.id, v_lot.content_version, v_lot.first_lot_at, v_lot.base_deadline_at,
                        v_lot.lot_deadline_at, false, v_msg.deferred;
    return;
  end if;
  if v_lot.id is null then
    insert into public.guest_ai_lots (conversation_id, property_id, first_lot_at, base_deadline_at, lot_deadline_at,
                                      newest_message_id, newest_received_at)
    values (p_conversation_id, p_property_id, p_received_at, p_received_at + interval '12 seconds',
            p_received_at + interval '20 seconds', p_message_id, p_received_at)
    returning * into v_lot;
    insert into public.guest_ai_lot_messages (conversation_id, message_id, lot_id, received_at, late_webhook)
    values (p_conversation_id, p_message_id, v_lot.id, p_received_at, coalesce(p_late_webhook, false));
    return query select v_lot.id, v_lot.content_version, v_lot.first_lot_at, v_lot.base_deadline_at,
                        v_lot.lot_deadline_at, true, false;
    return;
  end if;
  select exists (select 1 from public.guest_ai_lot_attempts a where a.lot_id = v_lot.id and a.attempt_state = 'sending')
    or exists (select 1 from public.guest_ai_outbox o where o.lot_id = v_lot.id and o.outbox_state = 'ambiguous')
    into v_sending;
  if v_sending then
    insert into public.guest_ai_lot_messages (conversation_id, message_id, lot_id, received_at, deferred, late_webhook)
    values (p_conversation_id, p_message_id, v_lot.id, p_received_at, true, coalesce(p_late_webhook, false));
    update public.guest_ai_lots set
      deferred_message_id = p_message_id,
      deferred_first_at = coalesce(deferred_first_at, p_received_at),
      deferred_newest_at = p_received_at,
      deferred_count = deferred_count + 1,
      content_version = content_version + 1,
      updated_at = now()
    where id = v_lot.id returning * into v_lot;
    return query select v_lot.id, v_lot.content_version, v_lot.first_lot_at, v_lot.base_deadline_at,
                        v_lot.lot_deadline_at, false, true;
    return;
  end if;
  update public.guest_ai_lot_attempts set attempt_state = 'fenced', updated_at = now()
    where lot_id = v_lot.id and attempt_state in ('claimed', 'generating');
  insert into public.guest_ai_lot_messages (conversation_id, message_id, lot_id, received_at, late_webhook)
  values (p_conversation_id, p_message_id, v_lot.id, p_received_at, coalesce(p_late_webhook, false));
  update public.guest_ai_lots set
    content_version = content_version + 1, newest_message_id = p_message_id, newest_received_at = p_received_at,
    lot_state = 'waiting', updated_at = now()
  where id = v_lot.id returning * into v_lot;
  return query select v_lot.id, v_lot.content_version, v_lot.first_lot_at, v_lot.base_deadline_at,
                      v_lot.lot_deadline_at, false, false;
end $$;

-- 2) Reivindicação: só a mensagem MAIS NOVA, na versão que viu, com o lote em `waiting`, ganha a tentativa.
-- O UPDATE condicional do lote é o lock (lote primeiro); dois workers simultâneos: só um encontra `waiting`.
create or replace function public.guest_ai_attempt_claim(
  p_lot_id uuid, p_message_id uuid, p_version integer, p_owner text, p_lease_seconds integer default 120
) returns table (attempt_id uuid, claim_epoch integer)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v_epoch integer;
  v_id uuid;
begin
  if p_lot_id is null or p_message_id is null or p_version is null or p_lease_seconds is null
     or p_owner is null or btrim(p_owner) = '' then
    raise exception 'guest_ai_attempt_claim: parâmetros obrigatórios ausentes';
  end if;
  update public.guest_ai_lots set lot_state = 'in_progress', updated_at = now()
    where id = p_lot_id and newest_message_id = p_message_id and content_version = p_version and lot_state = 'waiting';
  if not found then return; end if;
  select coalesce(max(a.claim_epoch), 0) + 1 into v_epoch from public.guest_ai_lot_attempts a where a.lot_id = p_lot_id;
  insert into public.guest_ai_lot_attempts (lot_id, content_version, claim_epoch, owner, lease_expires_at)
  values (p_lot_id, p_version, v_epoch, p_owner,
          now() + make_interval(secs => greatest(10, least(p_lease_seconds, 300))))
  returning id into v_id;
  return query select v_id, v_epoch;
end $$;

-- 3) claimed -> generating (condicional: época, versão do lote e lease). Lote primeiro, depois a tentativa.
create or replace function public.guest_ai_attempt_generating(p_attempt_id uuid, p_epoch integer)
returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_lot_id uuid;
  v_lot public.guest_ai_lots;
begin
  if p_attempt_id is null or p_epoch is null then raise exception 'guest_ai_attempt_generating: parâmetros obrigatórios ausentes'; end if;
  select a.lot_id into v_lot_id from public.guest_ai_lot_attempts a where a.id = p_attempt_id;
  if v_lot_id is null then return false; end if;
  select * into v_lot from public.guest_ai_lots where id = v_lot_id for update;
  update public.guest_ai_lot_attempts a set attempt_state = 'generating', updated_at = now()
  where a.id = p_attempt_id and a.claim_epoch = p_epoch and a.attempt_state = 'claimed'
    and a.lease_expires_at > now() and v_lot.content_version = a.content_version
    and v_lot.lot_state = 'in_progress';
  return found;
end $$;

-- 4) PONTO SEM RETORNO: generating -> sending + intenção na outbox, na MESMA transação. Retorna o id estável da
-- outbox (chave de idempotência do envio) ou NULL (qualquer condição falhou: não pode haver envio).
-- Ordem de locks: lote → tentativa → outbox.
create or replace function public.guest_ai_attempt_to_sending(p_attempt_id uuid, p_epoch integer, p_reply_text text)
returns uuid language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_att public.guest_ai_lot_attempts;
  v_lot public.guest_ai_lots;
  v_lot_id uuid;
  v_out uuid;
begin
  if p_attempt_id is null or p_epoch is null or p_reply_text is null then
    raise exception 'guest_ai_attempt_to_sending: parâmetros obrigatórios ausentes';
  end if;
  if length(p_reply_text) not between 1 and 4000 then return null; end if;
  select a.lot_id into v_lot_id from public.guest_ai_lot_attempts a where a.id = p_attempt_id;
  if v_lot_id is null then return null; end if;
  select * into v_lot from public.guest_ai_lots where id = v_lot_id for update;
  select * into v_att from public.guest_ai_lot_attempts where id = p_attempt_id for update;
  if v_att.claim_epoch <> p_epoch or v_att.attempt_state <> 'generating' or v_att.lease_expires_at <= now() then
    return null;
  end if;
  if v_lot.content_version <> v_att.content_version or v_lot.lot_state <> 'in_progress' then return null; end if;
  insert into public.guest_ai_outbox (lot_id, attempt_id, conversation_id, content_version, reply_text)
  values (v_lot.id, v_att.id, v_lot.conversation_id, v_att.content_version, p_reply_text)
  on conflict (lot_id, content_version) do nothing returning id into v_out;
  if v_out is null then return null; end if;   -- já existe intenção para esta versão: nunca uma 2ª
  update public.guest_ai_lot_attempts set attempt_state = 'sending', updated_at = now() where id = v_att.id;
  return v_out;
end $$;

-- 5) Resultado do envio. 'sent' e 'failed' fecham o lote UMA vez (e abrem o seguinte com TODAS as mensagens adiadas);
-- 'ambiguous' mantém o lote em envio não resolvido até reconciliar (sem novo lote, sem nova intenção).
-- Ordem de locks: consultivo da conversa → lote → tentativa → outbox. Duas resoluções simultâneas: a 2ª espera o lote
-- e encontra o resultado terminal (devolve false).
create or replace function public.guest_ai_outbox_resolve(p_outbox_id uuid, p_result text, p_external_id text default null)
returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_out public.guest_ai_outbox;
  v_lot public.guest_ai_lots;
  v_new_id uuid;
begin
  if p_outbox_id is null or p_result is null or p_result not in ('sent', 'failed', 'ambiguous') then
    raise exception 'guest_ai_outbox_resolve: parâmetros inválidos';
  end if;
  select * into v_out from public.guest_ai_outbox where id = p_outbox_id;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_out.conversation_id::text, 0));
  select * into v_lot from public.guest_ai_lots where id = v_out.lot_id for update;
  perform 1 from public.guest_ai_lot_attempts where id = v_out.attempt_id for update;   -- tentativa antes da outbox
  select * into v_out from public.guest_ai_outbox where id = p_outbox_id for update;
  -- estado monotônico: o que já foi resolvido como sent/failed não muda
  if v_out.outbox_state in ('sent', 'failed') then return false; end if;
  update public.guest_ai_outbox set outbox_state = p_result, external_id = coalesce(p_external_id, external_id),
    updated_at = now() where id = v_out.id;
  if p_result = 'ambiguous' then return true; end if;
  update public.guest_ai_lot_attempts set attempt_state = case when p_result = 'sent' then 'delivered' else 'failed' end,
    updated_at = now() where id = v_out.attempt_id;
  update public.guest_ai_lots set lot_state = 'closed',
    close_reason = case when p_result = 'sent' then 'delivered' else 'failed' end, updated_at = now() where id = v_lot.id;
  if v_lot.deferred_message_id is not null then
    insert into public.guest_ai_lots (conversation_id, property_id, first_lot_at, base_deadline_at, lot_deadline_at,
                                      newest_message_id, newest_received_at)
    values (v_lot.conversation_id, v_lot.property_id, v_lot.deferred_first_at,
            v_lot.deferred_first_at + interval '12 seconds', v_lot.deferred_first_at + interval '20 seconds',
            v_lot.deferred_message_id, v_lot.deferred_newest_at)
    returning id into v_new_id;
    -- as mensagens adiadas passam TODAS para o lote novo (conjunto lógico preservado)
    update public.guest_ai_lot_messages set lot_id = v_new_id, deferred = false
      where conversation_id = v_lot.conversation_id and lot_id = v_lot.id and deferred;
  end if;
  return true;
end $$;

-- 6) Aborto ANTES do envio (barreira, humano, mensagem mais nova): fecha a tentativa e, se for o caso, o lote.
-- Só vale para a época vigente e com lease válido; época antiga ou lease vencido não toca em nada.
create or replace function public.guest_ai_attempt_abort(p_attempt_id uuid, p_epoch integer, p_close_lot boolean default false)
returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_att public.guest_ai_lot_attempts;
  v_lot_id uuid;
begin
  if p_attempt_id is null or p_epoch is null or p_close_lot is null then
    raise exception 'guest_ai_attempt_abort: parâmetros obrigatórios ausentes';
  end if;
  select a.lot_id into v_lot_id from public.guest_ai_lot_attempts a where a.id = p_attempt_id;
  if v_lot_id is null then return false; end if;
  perform 1 from public.guest_ai_lots where id = v_lot_id for update;
  update public.guest_ai_lot_attempts set attempt_state = 'failed', updated_at = now()
    where id = p_attempt_id and claim_epoch = p_epoch and attempt_state in ('claimed', 'generating')
      and lease_expires_at > now()
    returning * into v_att;
  if not found then return false; end if;
  if p_close_lot then
    update public.guest_ai_lots set lot_state = 'closed', close_reason = 'aborted_before_send', updated_at = now()
      where id = v_att.lot_id and lot_state <> 'closed';
  end if;
  return true;
end $$;

-- 7) Varredura de leases vencidos (sem envio em andamento): tentativa -> expired e o lote volta a `waiting`
-- (nova tentativa com epoch+1; o worker antigo, ao voltar, falha nas condições). Retorna quantos lotes reabriu.
-- Ordem de locks: lote (skip locked) → tentativa. Duas varreduras simultâneas: cada tentativa expira uma só vez.
create or replace function public.guest_ai_lot_sweep_expired()
returns integer language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_n integer := 0; r record; v_locked uuid;
begin
  for r in
    select a.id, a.lot_id from public.guest_ai_lot_attempts a
    where a.attempt_state in ('claimed', 'generating') and a.lease_expires_at <= now()
  loop
    select l.id into v_locked from public.guest_ai_lots l where l.id = r.lot_id for update skip locked;
    if v_locked is null then continue; end if;
    update public.guest_ai_lot_attempts set attempt_state = 'expired', updated_at = now()
      where id = r.id and attempt_state in ('claimed', 'generating') and lease_expires_at <= now();
    if not found then continue; end if;
    update public.guest_ai_lots set lot_state = 'waiting', updated_at = now()
      where id = r.lot_id and lot_state = 'in_progress'
        and not exists (select 1 from public.guest_ai_lot_attempts b where b.lot_id = r.lot_id
                        and b.attempt_state in ('claimed', 'generating', 'sending'));
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

revoke all on function public.guest_ai_lot_upsert(uuid, uuid, uuid, timestamptz, boolean) from public, anon, authenticated;
revoke all on function public.guest_ai_attempt_claim(uuid, uuid, integer, text, integer) from public, anon, authenticated;
revoke all on function public.guest_ai_attempt_generating(uuid, integer) from public, anon, authenticated;
revoke all on function public.guest_ai_attempt_to_sending(uuid, integer, text) from public, anon, authenticated;
revoke all on function public.guest_ai_outbox_resolve(uuid, text, text) from public, anon, authenticated;
revoke all on function public.guest_ai_attempt_abort(uuid, integer, boolean) from public, anon, authenticated;
revoke all on function public.guest_ai_lot_sweep_expired() from public, anon, authenticated;
grant execute on function public.guest_ai_lot_upsert(uuid, uuid, uuid, timestamptz, boolean) to service_role;
grant execute on function public.guest_ai_attempt_claim(uuid, uuid, integer, text, integer) to service_role;
grant execute on function public.guest_ai_attempt_generating(uuid, integer) to service_role;
grant execute on function public.guest_ai_attempt_to_sending(uuid, integer, text) to service_role;
grant execute on function public.guest_ai_outbox_resolve(uuid, text, text) to service_role;
grant execute on function public.guest_ai_attempt_abort(uuid, integer, boolean) to service_role;
grant execute on function public.guest_ai_lot_sweep_expired() to service_role;

-- ROLLBACK (se precisar desfazer; nada depende destes objetos até o código novo ser publicado):
--   drop function if exists public.guest_ai_lot_sweep_expired(), public.guest_ai_attempt_abort(uuid, integer, boolean),
--     public.guest_ai_outbox_resolve(uuid, text, text), public.guest_ai_attempt_to_sending(uuid, integer, text),
--     public.guest_ai_attempt_generating(uuid, integer), public.guest_ai_attempt_claim(uuid, uuid, integer, text, integer),
--     public.guest_ai_lot_upsert(uuid, uuid, uuid, timestamptz, boolean);
--   drop table if exists public.guest_ai_outbox, public.guest_ai_lot_attempts, public.guest_ai_lot_messages, public.guest_ai_lots;

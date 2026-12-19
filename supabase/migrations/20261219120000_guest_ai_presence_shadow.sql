-- ConciergeIA Guest AI · M7.5.13 — AUDITORIA DO MODO SOMBRA da evidência de presença no imóvel.
--
-- Só observação: registra o que a IA teria concluído (check-in por relato de uso, foto interior ou problema interno)
-- e qual trava recusou. NENHUM card é alterado por esta estrutura. Sem texto do hóspede, sem citação, sem credencial,
-- sem conteúdo de imagem: só ids, enums fechados, contagens e versões.
--
-- Acesso: RLS ligada; leitura pelos membros do imóvel (mesma regra de guest_ai_ops_actions); nenhuma escrita direta.
-- Gravação só pela RPC `guest_ai_presence_record` (SECURITY DEFINER, search_path fixo, EXECUTE só service_role),
-- idempotente por mensagem. Sem cron, sem pg_net, sem chamada externa.

do $pre$
begin
  if to_regclass('public.property_chat_conversations') is null
     or to_regclass('public.property_chat_messages') is null
     or to_regclass('public.properties') is null
     or to_regclass('public.property_reservations') is null
     or to_regprocedure('public.user_can_access_property(uuid, uuid)') is null then
    raise exception 'GUEST_AI_PRESENCE_PRE: estrutura base ausente; nada foi alterado';
  end if;
end $pre$;

create table if not exists public.guest_ai_presence_shadow (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  property_id uuid not null,
  conversation_id uuid not null,
  trigger_message_id uuid not null,
  reservation_id uuid,
  suggestion_id uuid,
  outcome text not null check (outcome in ('would_conclude', 'refused')),
  code text check (code is null or code ~ '^[a-z][a-z0-9_]{0,63}$'),
  evidence_message_id uuid,
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 6),
  item_count integer not null check (item_count between 0 and 6),
  counted_count integer not null check (counted_count between 0 and 6),
  policy_version text not null check (policy_version ~ '^[a-z0-9._-]{1,40}$'),
  contract_version text not null check (contract_version ~ '^[a-z0-9._-]{1,40}$'),
  prompt_hash text not null check (prompt_hash ~ '^[0-9a-f]{64}$'),
  regular_path text not null check (regular_path in ('evaluated', 'none')),
  created_at timestamptz not null default now(),
  constraint guest_ai_presence_shadow_one_per_message unique (trigger_message_id),
  constraint guest_ai_presence_shadow_code_when_refused check ((outcome = 'refused') = (code is not null))
);
create index if not exists guest_ai_presence_shadow_property_idx
  on public.guest_ai_presence_shadow (property_id, created_at desc);

alter table public.guest_ai_presence_shadow enable row level security;
revoke all on table public.guest_ai_presence_shadow from public, anon, authenticated, service_role;
grant select on table public.guest_ai_presence_shadow to authenticated;
drop policy if exists "presence: membros do imóvel leem a auditoria" on public.guest_ai_presence_shadow;
create policy "presence: membros do imóvel leem a auditoria" on public.guest_ai_presence_shadow
  for select to authenticated
  using (public.user_can_access_property(auth.uid(), property_id));

create or replace function public.guest_ai_presence_record(
  p_tenant_id uuid, p_property_id uuid, p_conversation_id uuid, p_trigger_message_id uuid,
  p_reservation_id uuid, p_suggestion_id uuid, p_outcome text, p_code text, p_evidence_message_id uuid,
  p_items jsonb, p_item_count integer, p_counted_count integer, p_policy_version text, p_contract_version text,
  p_prompt_hash text, p_regular_path text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_id uuid;
begin
  if p_tenant_id is null or p_property_id is null or p_conversation_id is null or p_trigger_message_id is null
     or p_outcome is null then
    return jsonb_build_object('result', 'invalid', 'reason', 'arguments');
  end if;
  if not exists (select 1 from public.property_chat_conversations c join public.properties p on p.id = c.property_id
                 where c.id = p_conversation_id and c.property_id = p_property_id and p.owner_id = p_tenant_id) then
    return jsonb_build_object('result', 'invalid', 'reason', 'scope');
  end if;
  if not exists (select 1 from public.property_chat_messages m where m.id = p_trigger_message_id and m.conversation_id = p_conversation_id) then
    return jsonb_build_object('result', 'invalid', 'reason', 'message');
  end if;
  if p_evidence_message_id is not null and not exists (
       select 1 from public.property_chat_messages m
        where m.id = p_evidence_message_id and m.conversation_id = p_conversation_id
          and m.role = 'user' and coalesce(m.is_internal_note, false) = false) then
    return jsonb_build_object('result', 'invalid', 'reason', 'evidence');
  end if;
  -- a reserva é obrigatória, tem de ser do imóvel E a mesma que a conversa tem vinculada (nunca outra reserva do mesmo imóvel)
  -- sem reserva vinculada não há presença a observar: o argumento nulo também é recusado
  if p_reservation_id is null or not exists (
       select 1 from public.property_reservations r
         join public.property_chat_conversations c on c.reservation_id = r.id
        where r.id = p_reservation_id and r.property_id = p_property_id
          and c.id = p_conversation_id and c.property_id = p_property_id) then
    return jsonb_build_object('result', 'invalid', 'reason', 'reservation');
  end if;
  begin
    insert into public.guest_ai_presence_shadow
      (tenant_id, property_id, conversation_id, trigger_message_id, reservation_id, suggestion_id, outcome, code,
       evidence_message_id, items, item_count, counted_count, policy_version, contract_version, prompt_hash, regular_path)
    values
      (p_tenant_id, p_property_id, p_conversation_id, p_trigger_message_id, p_reservation_id, p_suggestion_id, p_outcome,
       nullif(p_code, ''), p_evidence_message_id, coalesce(p_items, '[]'::jsonb), coalesce(p_item_count, 0),
       coalesce(p_counted_count, 0), p_policy_version, p_contract_version, p_prompt_hash, p_regular_path)
    on conflict (trigger_message_id) do nothing
    returning id into v_id;
  exception when check_violation then
    return jsonb_build_object('result', 'invalid', 'reason', 'values');
  end;
  if v_id is null then return jsonb_build_object('result', 'exists'); end if;
  return jsonb_build_object('result', 'recorded', 'id', v_id);
end $$;

revoke all on function public.guest_ai_presence_record(uuid, uuid, uuid, uuid, uuid, uuid, text, text, uuid, jsonb, integer, integer, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.guest_ai_presence_record(uuid, uuid, uuid, uuid, uuid, uuid, text, text, uuid, jsonb, integer, integer, text, text, text, text)
  to service_role;

do $post$
begin
  if has_function_privilege('anon', 'public.guest_ai_presence_record(uuid, uuid, uuid, uuid, uuid, uuid, text, text, uuid, jsonb, integer, integer, text, text, text, text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.guest_ai_presence_record(uuid, uuid, uuid, uuid, uuid, uuid, text, text, uuid, jsonb, integer, integer, text, text, text, text)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.guest_ai_presence_record(uuid, uuid, uuid, uuid, uuid, uuid, text, text, uuid, jsonb, integer, integer, text, text, text, text)', 'EXECUTE') then
    raise exception 'GUEST_AI_PRESENCE_POS: privilégio inesperado em guest_ai_presence_record';
  end if;
  if has_table_privilege('authenticated', 'public.guest_ai_presence_shadow', 'INSERT')
     or has_table_privilege('authenticated', 'public.guest_ai_presence_shadow', 'UPDATE')
     or has_table_privilege('authenticated', 'public.guest_ai_presence_shadow', 'DELETE')
     or has_table_privilege('anon', 'public.guest_ai_presence_shadow', 'SELECT') then
    raise exception 'GUEST_AI_PRESENCE_POS: privilégio inesperado em guest_ai_presence_shadow';
  end if;
end $post$;

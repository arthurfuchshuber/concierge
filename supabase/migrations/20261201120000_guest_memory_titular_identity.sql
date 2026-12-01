-- MEMÓRIA DO HÓSPEDE · identificação do titular (01/12/2026).
-- 1. CORREÇÃO: a leitura do identificador do hóspede no registro bruto da Channex procurava `payload.attributes`,
--    mas a revisão gravada pelo webhook é plana. Reservas com o identificador só no registro bruto eram puladas.
--    Agora lê os dois formatos e usa a revisão que ainda traz o identificador (as mais novas vêm mascaradas).
-- 2. As estadias puladas por falta de identificação voltam para a fila. Na volta, o processo também busca o
--    identificador pelo proxy da Channex (código no servidor), então as reservas mascaradas desde 16/11 entram.
-- Requer `20261130210000_guest_ai_guest_memory.sql`. Idempotente. Mesma assinatura e retorno; só muda o corpo.
begin;

do $pre$
begin
  if pg_catalog.to_regprocedure('public.guest_ai_stay_memory_titular(uuid)') is null then
    raise exception 'memória do hóspede: aplique antes 20261130210000_guest_ai_guest_memory.sql' using errcode = '55000';
  end if;
end
$pre$;

create or replace function public.guest_ai_stay_memory_titular(p_reservation_id uuid)
returns table (tenant_id uuid, property_id uuid, ota text, phones text[], guest_name text)
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
#variable_conflict use_column
declare
  r record;
  v_ota text;
  v_raw jsonb;
  v_msg jsonb;
  v_gid jsonb;
  v_s text;
  v_phones text[];
  v_name text;
begin
  select x.property_id as pid, x.source, x.external_uid, x.guest_contacts, x.guest_hint, p.owner_id
    into r
    from public.property_reservations x
    join public.properties p on p.id = x.property_id
   where x.id = p_reservation_id;
  if not found or r.owner_id is null or r.source is distinct from 'channex' then
    return;
  end if;
  v_ota := nullif(lower(btrim(coalesce(r.guest_contacts ->> 'ota_guest_id', ''))), '');
  if v_ota is not null and v_ota !~ '^[a-z][a-z0-9_]{1,31}:[a-z0-9_-]{1,64}$' then
    v_ota := null;
  end if;
  if v_ota is null and r.external_uid is not null then
    -- o registro bruto existe em dois formatos: `{ attributes: {...} }` (API) e plano (revisão do webhook);
    -- entre as revisões, vale a primeira que ainda traz o identificador (as mais novas chegam mascaradas)
    select coalesce(b.payload -> 'attributes', b.payload) into v_raw
      from public.channex_raw_records b
     where b.entity_type = 'booking' and b.channex_id = r.external_uid::text
       and coalesce(b.payload -> 'attributes', b.payload) ->> 'raw_message' ~ '"guest_id"'
     limit 1;
    if v_raw is null then
      select coalesce(b.payload -> 'attributes', b.payload) into v_raw
        from public.channex_raw_records b
       where b.entity_type = 'booking_revision'
         and coalesce(b.payload -> 'attributes', b.payload) ->> 'booking_id' = r.external_uid::text
         and coalesce(b.payload -> 'attributes', b.payload) ->> 'raw_message' ~ '"guest_id"'
       order by b.channex_id
       limit 1;
    end if;
    if v_raw is not null and jsonb_typeof(v_raw -> 'ota_name') = 'string' and (v_raw ->> 'ota_name') ~* 'airbnb' then
      v_msg := case jsonb_typeof(v_raw -> 'raw_message')
                 when 'object' then v_raw -> 'raw_message'
                 when 'string' then public.guest_ai_try_jsonb(v_raw ->> 'raw_message')
               end;
      v_gid := v_msg -> 'reservation' -> 'guest_id';
      v_s := case jsonb_typeof(v_gid)
               when 'string' then btrim(v_gid #>> '{}')
               when 'number' then
                 case when (v_gid #>> '{}')::numeric = trunc((v_gid #>> '{}')::numeric)
                       and abs((v_gid #>> '{}')::numeric) <= 9007199254740991
                      then trunc((v_gid #>> '{}')::numeric)::text end
             end;
      if v_s ~ '^[A-Za-z0-9_-]{1,64}$' then
        v_ota := 'airbnb:' || lower(v_s);
      end if;
    end if;
  end if;
  select coalesce(array_agg(distinct s.n), '{}') into v_phones
    from (select public.guest_ai_normalize_phone(e #>> '{}') as n
            from jsonb_array_elements(case when jsonb_typeof(r.guest_contacts -> 'phones') = 'array'
                                           then r.guest_contacts -> 'phones' else '[]'::jsonb end) e
           where jsonb_typeof(e) = 'string') s
   where s.n is not null;
  v_name := nullif(btrim(coalesce(
              case when jsonb_typeof(r.guest_contacts -> 'names' -> 0) = 'string' then r.guest_contacts -> 'names' ->> 0 end,
              r.guest_hint, '')), '');
  return query select r.owner_id, r.pid, v_ota, v_phones, v_name;
end
$$;

-- função interna: nenhum papel de aplicação executa
revoke all on function public.guest_ai_stay_memory_titular(uuid) from public;
do $perm$
declare r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role', 'sandbox_exec'] loop
    if exists (select 1 from pg_catalog.pg_roles x where x.rolname = r) then
      execute format('revoke all on function public.guest_ai_stay_memory_titular(uuid) from %I', r);
    end if;
  end loop;
end
$perm$;

-- Devolve à fila as estadias puladas por falta de identificação (nenhum resumo foi gravado para elas).
update public.guest_ai_stay_memory_runs
   set status = 'waiting', reason = 'reopened_identity', next_attempt_at = now(), canonical_id = null,
       lease_token = null, lease_expires_at = null, updated_at = now()
 where status = 'skipped' and reason like 'titular\_%';

commit;

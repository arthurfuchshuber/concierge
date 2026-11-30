-- MEMÓRIA DO HÓSPEDE · remove a estrutura da PROPOSTA v1 (documento de revisão de 30/11/2026), que foi aplicada em
-- produção antes da migration `20261130210000_guest_ai_guest_memory.sql`. A v2 não pode ser aplicada por cima dela:
-- as funções mudaram de assinatura e de retorno, e as tabelas da v1 não têm as colunas e chaves da v2.
--
-- Só remove se TODAS as tabelas estiverem vazias (conferido em 30/11/2026, 21:40 UTC: 0 linhas em todas, nenhum
-- agendamento e nenhum custo da origem `guest_memory.stay_summary`). Havendo qualquer linha, aborta sem mudar nada.
-- Sem CASCADE: se algo fora da memória depender destes objetos, aborta sem mudar nada.
-- Depois, aplicar `supabase/migrations/20261130210000_guest_ai_guest_memory.sql`.
begin;

do $guard$
declare
  t text;
  n bigint;
begin
  foreach t in array array['guest_ai_guest_profiles', 'guest_ai_guest_identities', 'guest_ai_stay_memory_runs',
                           'guest_ai_stay_memory_attempts', 'guest_ai_stay_memory_activation'] loop
    if pg_catalog.to_regclass('public.' || t) is not null then
      execute format('select count(*) from public.%I', t) into n;
      if n > 0 then
        raise exception 'memória do hóspede: % tem % linha(s); nada foi removido', t, n using errcode = '55000';
      end if;
    end if;
  end loop;
end
$guard$;

drop function if exists public.guest_ai_pending_stay_memories(integer);
drop function if exists public.guest_ai_claim_stay_memory(uuid, uuid, integer);
drop function if exists public.guest_ai_finish_stay_memory(uuid, uuid, text, text, boolean);
drop function if exists public.guest_ai_record_stay_summary(uuid, uuid, uuid, date, jsonb, jsonb, jsonb, uuid);
drop function if exists public.guest_ai_stay_memory_profile(uuid, uuid, uuid, uuid);
drop function if exists public.guest_ai_stay_memory_activation();
drop function if exists public.guest_ai_stay_memory_window(uuid);
drop function if exists public.guest_ai_upsert_titular_profile(uuid, text, text[], text);
drop function if exists public.guest_ai_resolve_guest_profile(uuid, text, text[]);
drop function if exists public.guest_ai_link_guest_identity(uuid, uuid, text, text, text);
drop function if exists public.guest_ai_guest_name_compatible(text, text);
drop function if exists public.guest_ai_normalize_phone(text);

drop table if exists public.guest_ai_stay_memory_attempts;
drop table if exists public.guest_ai_stay_memory_runs;
drop table if exists public.guest_ai_stay_memory_activation;
drop table if exists public.guest_ai_guest_identities;
drop table if exists public.guest_ai_guest_profiles;

commit;

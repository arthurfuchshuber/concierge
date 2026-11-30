-- Memória do hóspede × livro financeiro existente (as migrations financeiras já aplicadas pelo teste). Grava em t.r.
set timezone = 'UTC';
\set QUIET on
\pset tuples_only on
\pset format unaligned
-- abre uma tentativa da MEMÓRIA como o servidor faz: só a reserva e o rastro do ciclo; conta e imóvel saem do banco
create or replace function t.abre(p_res uuid, p_reservado numeric, p_trace text, p_in numeric default 0.75, p_out numeric default 3.75) returns jsonb language sql as $$
  select public.ai_cost_open_attempt(jsonb_build_object('ai_call_id', gen_random_uuid(), 'attempt_no', 1, 'origin', 'guest_memory.stay_summary',
    'reservation_id', p_res, 'route', 'lovable-gateway', 'model_id', 'google/gemini-3.8-flash', 'wire', 'chat', 'price_modality', 'text',
    'price_input', p_in, 'price_output', p_out, 'reserved_cost_usd', p_reservado, 'daily_cost_limit_usd', 1, 'turn_cost_ceiling_usd', 1, 'trace_id', p_trace)) $$;
create or replace function t.liquida(p_attempt text, p_consumo text, p_in int default null, p_out int default null) returns text language sql as $$
  select public.ai_cost_settle_attempt(jsonb_strip_nulls(jsonb_build_object('attempt_id', p_attempt, 'outcome', case p_consumo when 'unknown' then 'timeout' else 'ok' end,
    'consumption', p_consumo, 'usage_source', case when p_consumo = 'measured' then 'provider' end, 'input_tokens', p_in, 'output_tokens', p_out))) ->> 'result' $$;
create or replace function t.saldo(p_prop int) returns text language sql as $$
  select format('anúncio %s de %s · conta %s de %s', round(b.listing_spent, 4), 3 * b.unit, round(b.account_spent, 4), b.account_cap)
    from public.properties p, lateral public.guest_ai_budget_state(p.owner_id, p.id, 1, 0.15) b
   where p.id = ('a0000000-0000-0000-0000-' || lpad(p_prop::text, 12, '0'))::uuid $$;
create or replace function t.enche(p_res uuid, p_ate numeric) returns void language plpgsql as $$
declare a jsonb; v numeric; falta numeric;
begin
  loop
    select b.listing_spent into v from public.property_reservations r join public.properties p on p.id = r.property_id,
           lateral public.guest_ai_budget_state(p.owner_id, p.id, 1, 0.15) b where r.id = p_res;
    falta := p_ate - v;
    exit when falta <= 0;
    a := t.abre(p_res, least(falta, 1.0), 'teste-enche');
    perform t.liquida(a ->> 'attempt_id', 'unknown');
  end loop;
end $$;
grant usage on schema t to service_role; grant execute on all functions in schema t to service_role; grant select on t.tok to service_role;
-- a conta 1 ganha mais imóveis com a IA ligada, para o teto da CONTA não ser o limitante dos casos de anúncio
insert into public.properties (id, owner_id) select ('a0000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid, '11111111-1111-1111-1111-111111111111' from generate_series(1, 6) n;
insert into public.property_listing_raw_data (property_id, owner_id, airbnb_listing_id, airbnb_ai_enabled) select ('a0000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid, '11111111-1111-1111-1111-111111111111', 'LX' || n, true from generate_series(1, 6) n;

-- ───── T7. resultado desconhecido e contabilização (estadia 47, imóvel 1) ─────
create temp table x as select t.try('service_role', format('select t.abre(%L, 0.0573, %L, 1.5, 7.5)', t.res(47), 'gm-' || t.tk('k47')))::jsonb as r;
select t.chk('T7', 'abertura: orçamento existente, escopo derivado da reserva', (select r ->> 'result' || '/' || (r ->> 'budget_domain') || '/' || (r ->> 'scope') from x), 'opened/guest_ai/reservation');
select t.chk('T7', 'conta e imóvel derivados pelo banco; identificadores ausentes declarados', (select right(tenant_id::text, 4) || '/' || right(property_id::text, 4) || '/' || missing_ids::text from public.ai_cost_ledger where id = (select (r ->> 'attempt_id')::uuid from x)), '1111/0001/{conversation_id,turn_id,message_id}');
select t.chk('T7', 'timeout sem resposta: liquida pelo pior caso reservado, nunca zero', t.try('service_role', format('select t.liquida(%L, %L)', (select r ->> 'attempt_id' from x), 'unknown')), 'settled');
select t.chk('T7', 'custo registrado da chamada de resultado desconhecido', (select calculated_cost_usd::text || '/' || cost_basis from public.ai_cost_ledger where event = 'attempt_settled' and attempt_id = (select (r ->> 'attempt_id')::uuid from x)), '0.0573/worst_case_reserved');
select t.chk('T7', 'a memória conta UMA tentativa e reagenda (sem repetição imediata)', t.j('service_role', format($$select public.guest_ai_finish_stay_memory(%L, %L, 'failed', 'llm_timeout', true)$$, t.res(47), t.tk('k47')), 'attempts') , '1');
select t.chk('T7', 'no mesmo ciclo a estadia não pode ser adquirida de novo', t.claim('x', t.res(47)), 'not_due');
update public.guest_ai_stay_memory_runs set next_attempt_at = now() - interval '1 second' where reservation_id = t.res(47);
select t.chk('T7', 'ciclo seguinte: nova posse, novo rastro', t.claim('k47b', t.res(47)) || '/' || (t.tk('k47b') <> t.tk('k47'))::text, 'claimed/true');
create temp table y as select t.try('service_role', format('select t.abre(%L, 0.0573, %L, 1.5, 7.5)', t.res(47), 'gm-' || t.tk('k47b')))::jsonb as r;
select t.chk('T7', 'nova chamada = nova linha; consumo medido pelo preço gravado na abertura', t.try('service_role', format('select t.liquida(%L, %L, 9946, 800)', (select r ->> 'attempt_id' from y), 'measured')), 'settled');
select t.chk('T7', 'custo da 2ª chamada (9.946 + 800 tokens a preços de 2027)', (select round(calculated_cost_usd, 6)::text || '/' || cost_basis from public.ai_cost_ledger where event = 'attempt_settled' and attempt_id = (select (r ->> 'attempt_id')::uuid from y)), '0.020919/provider_usage');
select t.chk('T7', 'liquidar de novo a mesma tentativa não duplica', t.try('service_role', format('select t.liquida(%L, %L, 9946, 800)', (select r ->> 'attempt_id' from y), 'measured')), 'already_settled');
select t.chk('T7', 'grava o resumo', t.j('service_role', format('select public.guest_ai_stay_memory_bind_titular(%L, %L)', t.res(47), t.tk('k47b')), 'result') || '/' || t.j('service_role', format($$select public.guest_ai_record_stay_summary(%L, %L, '{"versao":1}', '[]', '{}', true)$$, t.res(47), t.tk('k47b')), 'result'), 'bound/recorded');
select t.chk('T7', 'livro: as DUAS chamadas ficam, cada uma no seu ciclo; o custo da 1ª não some', (select string_agg(k.k || ':' || round(a.calculated_cost_usd, 6), ' | ' order by a.calculated_cost_usd desc) from public.ai_cost_attempts a join t.tok k on a.trace_id = 'gm-' || k.v::text where a.reservation_id = t.res(47)), 'k47:0.057300 | k47b:0.020919');
select t.chk('T7', 'memória: 2 ciclos com chamada para a mesma estadia, 1 resumo', (select count(*) filter (where call_sent)::text || '/' || (select stay_count from public.guest_ai_guest_profiles g join public.guest_ai_stay_memory_runs m on m.canonical_id = g.canonical_id where m.reservation_id = t.res(47)) from public.guest_ai_stay_memory_attempts where reservation_id = t.res(47)), '2/1');

-- ───── T8. orçamento insuficiente e reagendamento (anúncio 1 levado a US$ 2,86 no dia) ─────
select t.reserva(48, 1, -3, -1, '30 minutes', '{"ota_guest_id":"airbnb:948"}');
select t.enche(t.res(48), 2.86);
select t.chk('T8', 'aquisição da estadia', t.claim('k48', t.res(48)), 'claimed');
create temp table z as select t.try('service_role', format('select t.abre(%L, 0.0573, %L, 1.5, 7.5)', t.res(48), 'gm-' || t.tk('k48')))::jsonb as r;
select t.chk('T8', 'abertura recusada antes da rede', (select r ->> 'result' from z), 'budget_daily_exceeded');
select t.chk('T8', 'evento blocked, sem custo; saldo inalterado', (select event || '/' || coalesce(calculated_cost_usd::text, 'nulo') from public.ai_cost_ledger where id = (select (r ->> 'attempt_id')::uuid from z)) || ' · ' || t.saldo(1), 'blocked/nulo · anúncio 2.8600 de 3 · conta 2.8600 de 9');
select t.chk('T8', 'a memória ADIA: não conta tentativa', t.j('service_role', format($$select public.guest_ai_finish_stay_memory(%L, %L, 'deferred', 'llm_budget_daily_exceeded', false)$$, t.res(48), t.tk('k48')), 'attempts'), '0');
update public.guest_ai_stay_memory_runs set next_attempt_at = now() - interval '1 second' where reservation_id = t.res(48);
select t.chk('T8', 'hora seguinte, orçamento ainda esgotado: recusa de novo, adia de novo', t.claim('k48', t.res(48)) || '/' || (t.try('service_role', format('select t.abre(%L, 0.0573, %L, 1.5, 7.5)', t.res(48), 'gm-' || t.tk('k48')))::jsonb ->> 'result') || '/' || t.j('service_role', format($$select public.guest_ai_finish_stay_memory(%L, %L, 'deferred', 'llm_budget_daily_exceeded', false)$$, t.res(48), t.tk('k48')), 'attempts'), 'claimed/budget_daily_exceeded/0');
-- virada do dia (ajuste de teste, só no banco local): os lançamentos de hoje passam a ser de ontem
set session_replication_role = replica;
update public.ai_cost_ledger set budget_at = budget_at - interval '1 day';
set session_replication_role = origin;
update public.guest_ai_stay_memory_runs set next_attempt_at = now() - interval '1 second' where reservation_id = t.res(48);
select t.chk('T8', 'depois da virada do dia: saldo novo, abertura aceita', t.saldo(1) || ' · ' || t.claim('k48', t.res(48)) || '/' || (t.try('service_role', format('select t.abre(%L, 0.0573, %L, 1.5, 7.5)', t.res(48), 'gm-' || t.tk('k48')))::jsonb ->> 'result'), 'anúncio 0.0000 de 3 · conta 0.0000 de 9 · claimed/opened');
select t.chk('T8', 'a estadia chega ao fim com 0 tentativas e 2 adiamentos registrados', (select attempts || '/' || deferrals from public.guest_ai_stay_memory_runs where reservation_id = t.res(48)), '0/2');

-- ───── M. folga de US$ 0,15 × pior caso da chamada (mecanismo existente, sem alteração) ─────
select t.reserva(49, 5, -1, 0, '20 minutes', '{"ota_guest_id":"airbnb:949"}');
select t.enche(t.res(49), 2.84);
select t.chk('M', 'anúncio com 2,84 gastos (folga de 0,16)', split_part(t.saldo(5), ' ·', 1), 'anúncio 2.8400 de 3');
create temp table w as select t.try('service_role', format('select t.abre(%L, 0.2074, %L, 1.5, 7.5)', t.res(49), 'gm-margem'))::jsonb as r;
select t.chk('M', 'chamada com pior caso de 0,2074 é ACEITA: a regra confere 0,15 de folga, não o pior caso', (select r ->> 'result' from w), 'opened');
select t.chk('M', 'enquanto aberta, o anúncio fica 0,0474 ACIMA do teto de 3', split_part(t.saldo(5), ' ·', 1), 'anúncio 3.0474 de 3');
select t.chk('M', 'a chamada seguinte no mesmo anúncio já é recusada', (t.try('service_role', format('select t.abre(%L, 0.0573, %L, 1.5, 7.5)', t.res(49), 'gm-margem-2'))::jsonb ->> 'result'), 'budget_daily_exceeded');
select t.chk('M', 'se o resultado for desconhecido, o excesso fica registrado', t.try('service_role', format('select t.liquida(%L, %L)', (select r ->> 'attempt_id' from w), 'unknown')), 'settled');
select t.chk('M', 'anúncio termina o dia em 3,0474 (excesso de 0,0474 = pior caso − 0,15 de folga + 0,01 de sobra)', split_part(t.saldo(5), ' ·', 1), 'anúncio 3.0474 de 3');
select t.reserva(50, 6, -1, 0, '10 minutes', '{"ota_guest_id":"airbnb:950"}');
select t.enche(t.res(50), 2.84);
create temp table w2 as select t.try('service_role', format('select t.abre(%L, 0.2074, %L, 1.5, 7.5)', t.res(50), 'gm-margem-3'))::jsonb as r;
select t.chk('M', 'se o consumo medido for menor (60.000 + 800 tokens), o anúncio termina dentro do teto', t.try('service_role', format('select t.liquida(%L, %L, 60000, 800)', (select r ->> 'attempt_id' from w2), 'measured')), 'settled');
select t.chk('M', 'nesse caso o anúncio fecha em 2,936', split_part(t.saldo(6), ' ·', 1), 'anúncio 2.9360 de 3');
select t.reserva(51, 3, -1, 0, '10 minutes', '{"ota_guest_id":"airbnb:951"}');
select t.enche(t.res(51), 0.86);
select t.chk('M', 'folga menor que 0,15 (aqui no teto da CONTA 2, de US$ 1): recusada, qualquer que seja o tamanho', t.saldo(3) || ' · ' || (t.try('service_role', format('select t.abre(%L, 0.0010, %L)', t.res(51), 'gm-margem-4'))::jsonb ->> 'result'), 'anúncio 0.8600 de 3 · conta 0.8600 de 1 · budget_daily_exceeded');

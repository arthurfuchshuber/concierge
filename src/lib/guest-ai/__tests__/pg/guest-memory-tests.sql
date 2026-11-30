-- Suíte SQL da memória do hóspede (roda via psql -f a partir de guest-memory-pg.test.ts). Cada verificação grava uma linha em t.r.
set timezone = 'UTC';
\set QUIET on
\pset tuples_only on
\pset format unaligned
drop schema if exists t cascade;
create schema t;
create table t.r (n serial, bloco text, caso text, obtido text, esperado text, ok boolean);
create function t.chk(p_bloco text, p_caso text, p_got text, p_exp text) returns void language sql as $$
  insert into t.r (bloco, caso, obtido, esperado, ok) values (p_bloco, p_caso, p_got, p_exp, p_got is not distinct from p_exp) $$;
create function t.try(p_role text, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  execute format('set local role %I', p_role);
  begin
    execute p_sql into v;
    execute 'reset role';
    return coalesce(v, 'ok');
  exception when others then
    execute 'reset role';
    return 'ERRO ' || sqlstate;
  end;
end $$;
create function t.j(p_role text, p_sql text, p_key text) returns text language sql as $$ select (t.try(p_role, p_sql))::jsonb ->> p_key $$;
create table t.tok (k text primary key, v uuid);
-- atalho: adquire como o servidor e guarda o token
create function t.claim(p_k text, p_res uuid) returns text language plpgsql as $$
declare j jsonb;
begin
  j := (t.try('service_role', format('select public.guest_ai_claim_stay_memory(%L, 300)', p_res)))::jsonb;
  if j ->> 'result' = 'claimed' then
    insert into t.tok values (p_k, (j ->> 'token')::uuid) on conflict (k) do update set v = excluded.v;
  end if;
  return j ->> 'result' || coalesce('/' || (j ->> 'reason'), '');
end $$;
create function t.tk(p_k text) returns uuid language sql as $$ select v from t.tok where k = p_k $$;
create function t.res(n int) returns uuid language sql as $$ select ('b0000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t.perfil(p_tenant text, p_ota text) returns uuid language sql as $$
  select i.canonical_id from public.guest_ai_guest_identities i where i.tenant_id = p_tenant::uuid and i.kind = 'ota' and i.value = p_ota $$;

-- ───── dados (depois da migration) ─────
\set T1 '''11111111-1111-1111-1111-111111111111'''
\set T2 '''22222222-2222-2222-2222-222222222222'''
create function t.reserva(n int, prop int, cin int, cout int, conf interval, contacts jsonb, src text default 'channex', st text default 'confirmed', card text default 'done') returns void language sql as $$
  insert into public.property_reservations (id, property_id, checkin_date, checkout_date, status, source, external_uid, guest_contacts)
  values (t.res(n), ('a0000000-0000-0000-0000-' || lpad(prop::text, 12, '0'))::uuid, current_date + cin, current_date + cout, st, src, 'bk-' || n, contacts);
  insert into public.guest_arrival_status (reservation_id, kind, status, done_at) values (t.res(n), 'checkout', card, now() - conf) $$;
select t.reserva(1, 1, -5, -1, '1 day',  '{"ota_guest_id":"airbnb:111","phones":["5547999990001"],"names":["Ana Paula Ribeiro"]}');
select t.reserva(2, 1, -4, -2, '2 days', '{"ota_guest_id":"airbnb:222","phones":["5547999990002"],"names":["Bruno Souza Lima"]}');
select t.reserva(3, 3, -4, -1, '1 day',  '{"ota_guest_id":"airbnb:333","names":["Carla Dias Nunes"]}');
select t.reserva(31, 3, -3, -1, '20 hours', '{"ota_guest_id":"airbnb:111","names":["Outra Pessoa Qualquer"]}');   -- mesma conta OTA, OUTRA conta do sistema
select t.reserva(4, 1, -30, -25, '25 days', '{"ota_guest_id":"airbnb:444"}');                                  -- inteira antes de a IA ligar
select t.reserva(5, 2, -4, -1, '1 day',  '{"ota_guest_id":"airbnb:555"}');                                     -- IA desligada
select t.reserva(6, 1, -4, -1, '1 day',  '{"ota_guest_id":"airbnb:666"}', 'manual');                           -- bloqueio manual
select t.reserva(7, 1, -4, -1, '1 day',  '{"ota_guest_id":"airbnb:777"}', 'channex', 'cancelled');
select t.reserva(8, 1, -4, -1, '1 day',  '{"ota_guest_id":"airbnb:888"}', 'channex', 'confirmed', 'no_show');
select t.reserva(9, 1, -3, -1, '3 hours', '{"ota_guest_id":"airbnb:111","phones":["5547999990001"],"names":["Ana Paula Ribeiro"]}'); -- 2ª estadia da Ana
select t.reserva(10, 1, -3, -1, '4 hours', '{"names":["Sem Ancora Nenhuma"]}');                                -- sem conta e sem telefone
select t.reserva(11, 1, -3, -1, '5 hours', '{"names":["Reserva Antiga Silva"]}');                              -- conta só no registro bruto da Channex
insert into public.channex_raw_records (entity_type, channex_id, payload) values
 ('booking', 'bk-11', jsonb_build_object('attributes', jsonb_build_object('ota_name', 'Airbnb', 'raw_message', '{"reservation":{"guest_id":4455667788}}')));
select t.reserva(12, 4, -5, -1, '1 day',  '{"ota_guest_id":"airbnb:120"}');                                    -- anúncio sem data de alternância: passado desconhecido
select t.reserva(13, 1, -3, -1, '6 hours', '{"phones":["5547999990002"],"names":["Zeca Pereira Outro"]}');     -- telefone do Bruno, nome incompatível (número reciclado)

-- ───── A. carga inicial do histórico da IA: só o que o banco consegue afirmar ─────
select t.chk('A', 'anúncio ligado com data de alternância: período desde essa data', (select basis || '/' || (on_from = l.airbnb_ai_toggled_at)::text || '/' || (on_to is null)::text from public.guest_ai_listing_ai_periods p join public.property_listing_raw_data l on l.id = p.listing_id where l.airbnb_listing_id = 'L1'), 'last_toggle/true/true');
select t.chk('A', 'anúncio ligado SEM data: período só a partir da carga (nada antes)', (select basis || '/' || (on_from > now() - interval '10 minutes')::text from public.guest_ai_listing_ai_periods p join public.property_listing_raw_data l on l.id = p.listing_id where l.airbnb_listing_id = 'L4'), 'observed_on/true');
select t.chk('A', 'anúncio desligado: nenhum período (passado desconhecido)', (select count(*)::text from public.guest_ai_listing_ai_periods p join public.property_listing_raw_data l on l.id = p.listing_id where l.airbnb_listing_id = 'L2'), '0');

-- ───── B. escopo (decisões 2 e D3) e origem Channex ─────
select t.chk('B', 'fila: só estadias no escopo, novas pela ordem do check-out', t.try('service_role', $$select string_agg(right(reservation_id::text, 2), ',' order by ord) from public.guest_ai_pending_stay_memories(10) with ordinality x(reservation_id, property_id, tenant_id, checkout_date, checkout_confirmed_at, ord)$$), '02,01,03,31,13,11,10,09');
select t.chk('B', 'estadia inteira antes de a IA ligar', t.claim('x', t.res(4)), 'out_of_scope/ai_was_off');
select t.chk('B', 'IA desligada agora', t.claim('x', t.res(5)), 'out_of_scope/ai_off');
select t.chk('B', '[verificação 4] reserva que não veio da Channex (bloqueio manual)', t.claim('x', t.res(6)), 'out_of_scope/source');
select t.chk('B', '[verificação 4] reserva manual não tem titular', (select count(*)::text from public.guest_ai_stay_memory_titular(t.res(6))), '0');
select t.chk('B', 'cancelada', t.claim('x', t.res(7)), 'out_of_scope/cancelled');
select t.chk('B', 'no-show', t.claim('x', t.res(8)), 'out_of_scope/checkout_not_confirmed');
select t.chk('B', 'anúncio sem data de alternância: estadia passada fica fora (não se inventa data)', t.claim('x', t.res(12)), 'out_of_scope/ai_was_off');
select t.chk('B', 'reserva inexistente', t.claim('x', gen_random_uuid()), 'invalid/reservation');

-- ───── T1/T3/T4. hóspedes da MESMA conta: leitura e gravação presas ao titular da reserva ─────
select t.chk('T1', 'adquire a estadia da Ana', t.claim('r1', t.res(1)), 'claimed');
select t.chk('T1', 'antes do vínculo, a leitura não devolve nada', t.j('service_role', format('select public.guest_ai_stay_memory_profile(%L, %L)', t.res(1), t.tk('r1')), 'result'), 'not_bound');
select t.chk('T1', 'antes do vínculo, a gravação é recusada', t.j('service_role', format($$select public.guest_ai_record_stay_summary(%L, %L, '{}', '[]', '{}', true)$$, t.res(1), t.tk('r1')), 'result'), 'not_bound');
select t.chk('T1', 'vínculo feito pelo banco a partir da reserva', t.j('service_role', format('select public.guest_ai_stay_memory_bind_titular(%L, %L)', t.res(1), t.tk('r1')), 'result'), 'bound');
select t.chk('T1', 'perfil vinculado = o da conta OTA da reserva', ((select canonical_id from public.guest_ai_stay_memory_runs where reservation_id = t.res(1)) = t.perfil('11111111-1111-1111-1111-111111111111', 'airbnb:111'))::text, 'true');
select t.chk('T1', 'grava o resumo da Ana e conclui na mesma transação', t.j('service_role', format($$select public.guest_ai_record_stay_summary(%L, %L, '{"versao":1}', '[{"nota":"Ana prefere andar alto"}]', '{"sigilo":"avaliacao da ANA"}', true)$$, t.res(1), t.tk('r1')), 'result'), 'recorded');
select t.chk('T1', 'a estadia fica concluída no mesmo passo (sem chamada de encerramento)', (select status || '/' || (lease_token is null)::text from public.guest_ai_stay_memory_runs where reservation_id = t.res(1)), 'done/true');
select t.chk('T1', 'adquire e vincula a estadia do Bruno', t.claim('r2', t.res(2)) || '/' || t.j('service_role', format('select public.guest_ai_stay_memory_bind_titular(%L, %L)', t.res(2), t.tk('r2')), 'result'), 'claimed/bound');
select t.chk('T1', 'com a posse do Bruno só sai o perfil do Bruno (vazio), nunca o da Ana', t.j('service_role', format('select public.guest_ai_stay_memory_profile(%L, %L)', t.res(2), t.tk('r2')), 'internal_assessment'), '{}');
-- adulteração simulada (só o superusuário local consegue): a execução do Bruno passa a apontar para o perfil da Ana
update public.guest_ai_stay_memory_runs set canonical_id = t.perfil('11111111-1111-1111-1111-111111111111', 'airbnb:111') where reservation_id = t.res(2);
select t.chk('T3', 'leitura da avaliação interna de OUTRO hóspede da mesma conta', t.try('service_role', format('select public.guest_ai_stay_memory_profile(%L, %L)', t.res(2), t.tk('r2'))), '{"result": "titular_mismatch"}');
select t.chk('T4', 'gravação em perfil que não é o do titular da reserva', t.j('service_role', format($$select public.guest_ai_record_stay_summary(%L, %L, '{"versao":1}', '[{"nota":"INVASAO"}]', '{"sigilo":"INVASAO"}', true)$$, t.res(2), t.tk('r2')), 'result'), 'titular_mismatch');
select t.chk('T4', 'perfil da Ana intacto depois da tentativa', (select stay_count::text || '/' || internal_assessment::text || '/' || behavioral_notes::text from public.guest_ai_guest_profiles where canonical_id = t.perfil('11111111-1111-1111-1111-111111111111', 'airbnb:111')), '1/{"sigilo": "avaliacao da ANA"}/[{"nota": "Ana prefere andar alto"}]');
select t.chk('T4', 'a assinatura antiga (servidor escolhia conta e perfil) não existe mais', t.try('service_role', format($$select public.guest_ai_record_stay_summary('11111111-1111-1111-1111-111111111111'::uuid, %L::uuid, %L::uuid, current_date, '{}'::jsonb, '[]'::jsonb, '{}'::jsonb, %L::uuid)$$, t.perfil('11111111-1111-1111-1111-111111111111', 'airbnb:111'), t.res(2), t.tk('r2'))), 'ERRO 42883');
select t.chk('T4', 'refeito o vínculo pelo banco, o resumo do Bruno vai para o Bruno', t.j('service_role', format('select public.guest_ai_stay_memory_bind_titular(%L, %L)', t.res(2), t.tk('r2')), 'result') || '/' || t.j('service_role', format($$select public.guest_ai_record_stay_summary(%L, %L, '{"versao":1}', '[{"nota":"Bruno chega tarde"}]', '{"sigilo":"avaliacao do BRUNO"}', true)$$, t.res(2), t.tk('r2')), 'result'), 'bound/recorded');
select t.chk('T1', 'cada hóspede com o seu perfil: 1 estadia cada, avaliações separadas', (select string_agg(stay_count::text || ':' || (internal_assessment ->> 'sigilo'), ' | ' order by guest_name) from public.guest_ai_guest_profiles where tenant_id = :T1 and stay_count > 0), '1:avaliacao da ANA | 1:avaliacao do BRUNO');
select t.chk('T1', '2ª estadia da Ana cai no MESMO perfil e a leitura traz o histórico dela', t.claim('r9', t.res(9)) || '/' || t.j('service_role', format('select public.guest_ai_stay_memory_bind_titular(%L, %L)', t.res(9), t.tk('r9')), 'created') || '/' || t.j('service_role', format('select public.guest_ai_stay_memory_profile(%L, %L)', t.res(9), t.tk('r9')), 'internal_assessment'), 'claimed/false/{"sigilo": "avaliacao da ANA"}');
select t.chk('T1', 'sem conta e sem telefone: sem titular identificável', t.claim('r10', t.res(10)) || '/' || t.try('service_role', format('select public.guest_ai_stay_memory_bind_titular(%L, %L)', t.res(10), t.tk('r10'))), 'claimed/{"reason": "no_anchor", "result": "no_anchor"}');
select t.chk('T1', 'encerra como pulada (estado final, fora da fila)', t.j('service_role', format($$select public.guest_ai_finish_stay_memory(%L, %L, 'skipped', 'titular_no_anchor', false)$$, t.res(10), t.tk('r10')), 'result') || '/' || t.claim('x', t.res(10)), 'finished/completed');
select t.chk('T1', 'reserva antiga: conta recuperada do registro bruto da Channex', (select ota from public.guest_ai_stay_memory_titular(t.res(11))), 'airbnb:4455667788');
select t.chk('T1', 'número reciclado (telefone do Bruno, nome incompatível): não herda o perfil do Bruno', t.claim('r13', t.res(13)) || '/' || t.try('service_role', format('select public.guest_ai_stay_memory_bind_titular(%L, %L)', t.res(13), t.tk('r13'))), 'claimed/{"reason": "conflict", "result": "no_anchor"}');
select t.chk('T1', 'e não sobra perfil órfão', (select count(*)::text from public.guest_ai_guest_profiles g where g.tenant_id = :T1 and not exists (select 1 from public.guest_ai_guest_identities i where i.canonical_id = g.canonical_id)), '0');

-- ───── T2. contas diferentes ─────
select t.chk('T2', 'conta 2: adquire, vincula e grava', t.claim('r3', t.res(3)) || '/' || t.j('service_role', format('select public.guest_ai_stay_memory_bind_titular(%L, %L)', t.res(3), t.tk('r3')), 'result') || '/' || t.j('service_role', format($$select public.guest_ai_record_stay_summary(%L, %L, '{"versao":1}', '[]', '{"sigilo":"conta 2"}', true)$$, t.res(3), t.tk('r3')), 'result'), 'claimed/bound/recorded');
select t.chk('T2', 'mesma conta OTA (airbnb:111) em outra conta do sistema = OUTRO perfil', t.claim('r31', t.res(31)) || '/' || t.j('service_role', format('select public.guest_ai_stay_memory_bind_titular(%L, %L)', t.res(31), t.tk('r31')), 'created') || '/' || (t.perfil('22222222-2222-2222-2222-222222222222', 'airbnb:111') <> t.perfil('11111111-1111-1111-1111-111111111111', 'airbnb:111'))::text, 'claimed/true/true');
select t.chk('T2', 'com a posse da conta 2, a leitura não traz nada da Ana (conta 1)', t.j('service_role', format('select public.guest_ai_stay_memory_profile(%L, %L)', t.res(31), t.tk('r31')), 'internal_assessment'), '{}');
select t.chk('T2', 'apontar a execução da conta 2 para perfil da conta 1: a restrição impede (até para o dono da tabela)', t.try('postgres', format('update public.guest_ai_stay_memory_runs set canonical_id = %L where reservation_id = %L', t.perfil('11111111-1111-1111-1111-111111111111', 'airbnb:111'), t.res(31))), 'ERRO 23503');
select t.chk('T2', 'identidade apontando para perfil de outra conta: a restrição impede', t.try('postgres', format($$insert into public.guest_ai_guest_identities (tenant_id, kind, value, canonical_id) values ('22222222-2222-2222-2222-222222222222', 'ota', 'airbnb:998', %L)$$, t.perfil('11111111-1111-1111-1111-111111111111', 'airbnb:111'))), 'ERRO 23503');
select t.chk('T2', format('servidor não chama mais %s', f), t.try('service_role', s), 'ERRO 42501')
  from (values ('a função de vincular identidade', $$select public.guest_ai_link_guest_identity(gen_random_uuid(), gen_random_uuid(), 'ota', 'airbnb:1', 'x')$$),
               ('a função de resolver perfil', $$select public.guest_ai_resolve_guest_profile(gen_random_uuid(), 'airbnb:111', null)$$),
               ('a função de criar perfil', $$select public.guest_ai_upsert_titular_profile(gen_random_uuid(), 'airbnb:1', null, 'x')$$),
               ('a leitura das âncoras do titular', $$select count(*) from public.guest_ai_stay_memory_titular(gen_random_uuid())$$),
               ('a leitura dos períodos da IA', $$select public.guest_ai_property_ai_on(gen_random_uuid())$$)) v(f, s);

-- ───── C. tentativas, adiamentos e cadência (estadia 11) ─────
select t.chk('C', 'aquisição', t.claim('c1', t.res(11)), 'claimed');
select t.chk('C', 'falha exige chamada enviada; adiamento exige nenhuma', t.j('service_role', format($$select public.guest_ai_finish_stay_memory(%L, %L, 'failed', 'x', false)$$, t.res(11), t.tk('c1')), 'result') || '/' || t.j('service_role', format($$select public.guest_ai_finish_stay_memory(%L, %L, 'deferred', 'x', true)$$, t.res(11), t.tk('c1')), 'result'), 'invalid/invalid');
select t.chk('C', 'conclusão só pela gravação: finish não aceita done', t.j('service_role', format($$select public.guest_ai_finish_stay_memory(%L, %L, 'done', 'x', true)$$, t.res(11), t.tk('c1')), 'result'), 'invalid');
select t.chk('T8', 'orçamento insuficiente: adiamento, 0 tentativas, volta em ~50 min', t.j('service_role', format($$select public.guest_ai_finish_stay_memory(%L, %L, 'deferred', 'llm_budget_daily_exceeded', false)$$, t.res(11), t.tk('c1')), 'attempts'), '0');
select t.chk('T8', 'estado depois do adiamento', (select format('%s/adiam=%s/%s min', status, deferrals, round(extract(epoch from next_attempt_at - now()) / 60)) from public.guest_ai_stay_memory_runs where reservation_id = t.res(11)), 'waiting/adiam=1/50 min');
select t.chk('T8', 'antes da vez: fora da fila e aquisição recusada', coalesce((select 'na fila' from public.guest_ai_pending_stay_memories(10) where reservation_id = t.res(11)), 'fora') || '/' || t.claim('x', t.res(11)), 'fora/not_due');
update public.guest_ai_stay_memory_runs set next_attempt_at = now() - interval '1 second' where reservation_id = t.res(11);
select t.chk('T8', 'chegada a vez, volta à fila e é adquirida de novo (reagendamento)', coalesce((select 'na fila' from public.guest_ai_pending_stay_memories(10) where reservation_id = t.res(11)), 'fora') || '/' || t.claim('c2', t.res(11)), 'na fila/claimed');
select t.chk('C', '1ª falha com chamada: 1 tentativa, ~50 min', t.j('service_role', format($$select public.guest_ai_finish_stay_memory(%L, %L, 'failed', 'llm_timeout', true)$$, t.res(11), t.tk('c2')), 'attempts'), '1');
select t.chk('C', 'depois da 1ª falha: nova tentativa em ~50 min', (select round(extract(epoch from next_attempt_at - now()) / 60)::text from public.guest_ai_stay_memory_runs where reservation_id = t.res(11)), '50');
update public.guest_ai_stay_memory_runs set next_attempt_at = now() - interval '1 second' where reservation_id = t.res(11);
select t.chk('C', '2ª falha', t.claim('c3', t.res(11)) || '/' || t.j('service_role', format($$select public.guest_ai_finish_stay_memory(%L, %L, 'failed', 'llm_provider_unavailable', true)$$, t.res(11), t.tk('c3')), 'attempts'), 'claimed/2');
update public.guest_ai_stay_memory_runs set next_attempt_at = now() - interval '1 second' where reservation_id = t.res(11);
select t.chk('D5', '3ª falha seguida', t.claim('c4', t.res(11)) || '/' || t.j('service_role', format($$select public.guest_ai_finish_stay_memory(%L, %L, 'failed', 'output_invalid', true)$$, t.res(11), t.tk('c4')), 'attempts'), 'claimed/3');
select t.chk('D5', 'depois da 3ª falha: próxima tentativa em ~23 h 50', (select round(extract(epoch from next_attempt_at - now()) / 60)::text from public.guest_ai_stay_memory_runs where reservation_id = t.res(11)), '1430');
select t.chk('D5', 'acompanhamento: aparece com alerta de falhas repetidas, sem dado do hóspede', t.try('service_role', format('select alert || %L || attempts || %L || deferrals from public.guest_ai_stay_memory_backlog() where reservation_id = %L', '/', '/', t.res(11))), 'falhas_repetidas/3/1');
update public.guest_ai_stay_memory_runs set next_attempt_at = now() - interval '1 second' where reservation_id = t.res(11);
select t.chk('D5', 'no dia seguinte volta à fila: nunca esgota', t.claim('c5', t.res(11)) || '/' || t.j('service_role', format('select public.guest_ai_stay_memory_bind_titular(%L, %L)', t.res(11), t.tk('c5')), 'result') || '/' || t.j('service_role', format($$select public.guest_ai_record_stay_summary(%L, %L, '{"versao":1}', '[]', '{}', true)$$, t.res(11), t.tk('c5')), 'result'), 'claimed/bound/recorded');
select t.chk('C', 'gravar de novo com o mesmo token (já concluída)', t.j('service_role', format($$select public.guest_ai_record_stay_summary(%L, %L, '{"versao":1}', '[]', '{}', true)$$, t.res(11), t.tk('c5')), 'result'), 'lease_lost');
select t.chk('C', 'histórico da estadia 11: 5 ciclos, 4 com chamada, 1 sem', (select format('%s/%s/%s', count(*), count(*) filter (where call_sent), count(*) filter (where not call_sent)) from public.guest_ai_stay_memory_attempts where reservation_id = t.res(11)), '5/4/1');

-- ───── T10. IA do imóvel: ativação, desativação e reativação (imóvel 5, pelo gatilho) ─────
insert into public.property_listing_raw_data (id, property_id, owner_id, airbnb_listing_id, airbnb_ai_enabled, created_at) values
 ('c0000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000005', :T1, 'L5', true, now() - interval '40 days');
select t.chk('T10', 'anúncio criado com a IA ligada: o gatilho abre o período', (select basis || '/' || count(*) over () from public.guest_ai_listing_ai_periods where listing_id = 'c0000000-0000-0000-0000-000000000005'), 'recorded/1');
update public.guest_ai_listing_ai_periods set on_from = now() - interval '20 days' where listing_id = 'c0000000-0000-0000-0000-000000000005';  -- o tempo passa (ajuste de teste)
select t.reserva(20, 5, -10, -8, '8 days', '{"ota_guest_id":"airbnb:520"}');   -- dentro do 1º período ligado
select t.reserva(21, 5, -5, -4, '4 days',  '{"ota_guest_id":"airbnb:521"}');   -- inteira no período desligado
select t.reserva(22, 5, -1, 0, '1 hour',   '{"ota_guest_id":"airbnb:522"}');   -- depois da reativação
select t.reserva(23, 5, -7, -5, '5 days',  '{"ota_guest_id":"airbnb:523"}');   -- atravessa o desligamento
update public.property_listing_raw_data set airbnb_ai_enabled = false, airbnb_ai_toggled_at = now() where id = 'c0000000-0000-0000-0000-000000000005';
select t.chk('T10', 'desligar: o gatilho fecha o período', (select count(*) filter (where on_to is not null)::text || '/' || count(*)::text from public.guest_ai_listing_ai_periods where listing_id = 'c0000000-0000-0000-0000-000000000005'), '1/1');
update public.guest_ai_listing_ai_periods set on_to = now() - interval '6 days' where listing_id = 'c0000000-0000-0000-0000-000000000005';   -- desligada há 6 dias (ajuste de teste)
select t.chk('T10', 'com a IA desligada, nem a estadia do período ligado é processada', t.claim('x', t.res(20)) || ' ' || coalesce((select 'na fila' from public.guest_ai_pending_stay_memories(10) where reservation_id = t.res(20)), 'fora'), 'out_of_scope/ai_off fora');
update public.property_listing_raw_data set airbnb_ai_enabled = true, airbnb_ai_toggled_at = now() where id = 'c0000000-0000-0000-0000-000000000005';
update public.guest_ai_listing_ai_periods set on_from = now() - interval '2 days' where listing_id = 'c0000000-0000-0000-0000-000000000005' and on_to is null;  -- religada há 2 dias
select t.chk('T10', 'religar: novo período; o anterior continua no histórico', (select count(*)::text || '/' || count(*) filter (where on_to is null)::text from public.guest_ai_listing_ai_periods where listing_id = 'c0000000-0000-0000-0000-000000000005'), '2/1');
select t.chk('T10', 'reativada: a estadia do 1º período ligado volta a ser elegível (não se perde)', t.claim('r20', t.res(20)), 'claimed');
select t.chk('T10', 'e recebe os DOIS períodos ligados, para ler só as mensagens deles', (select jsonb_array_length((public.guest_ai_claim_stay_memory(t.res(23), 300)) -> 'ai_on')::text), '2');
select t.chk('T10', 'estadia inteira no período desligado: nunca entra', t.claim('x', t.res(21)), 'out_of_scope/ai_was_off');
select t.chk('T10', 'estadia depois da reativação: entra', t.claim('r22', t.res(22)), 'claimed');
-- gêmeos: anúncio B do mesmo imóvel criado há 3 dias DESLIGADO e ligado há 1 dia
insert into public.property_listing_raw_data (id, property_id, owner_id, airbnb_listing_id, airbnb_ai_enabled, created_at) values
 ('c0000000-0000-0000-0000-000000000061', 'a0000000-0000-0000-0000-000000000006', :T1, 'L6a', true, now() - interval '40 days'),
 ('c0000000-0000-0000-0000-000000000062', 'a0000000-0000-0000-0000-000000000006', :T1, 'L6b', false, now() - interval '3 days');
update public.guest_ai_listing_ai_periods set on_from = now() - interval '20 days' where listing_id = 'c0000000-0000-0000-0000-000000000061';
update public.property_listing_raw_data set airbnb_ai_enabled = true where id = 'c0000000-0000-0000-0000-000000000062';
update public.guest_ai_listing_ai_periods set on_from = now() - interval '1 day' where listing_id = 'c0000000-0000-0000-0000-000000000062';
select t.reserva(60, 6, -2, -1, '1 day',  '{"ota_guest_id":"airbnb:660"}');    -- inteira enquanto o anúncio B estava desligado
select t.reserva(61, 6, -9, -7, '7 days', '{"ota_guest_id":"airbnb:661"}');    -- antes de o anúncio B existir
select t.chk('T10', 'gêmeos: com um dos anúncios desligado no período, a estadia fica fora', t.claim('x', t.res(60)), 'out_of_scope/ai_was_off');
select t.chk('T10', 'gêmeos: anúncio que ainda não existia não conta contra a estadia', t.claim('r61', t.res(61)), 'claimed');

-- ───── F. privilégios efetivos, papel a papel ─────
create view t.tabs as select c.oid, c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('guest_ai_guest_profiles','guest_ai_guest_identities','guest_ai_stay_memory_runs','guest_ai_stay_memory_attempts','guest_ai_listing_ai_periods');
create view t.fns as select p.oid, p.proname, p.prosecdef, p.proconfig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('guest_ai_pending_stay_memories','guest_ai_claim_stay_memory','guest_ai_stay_memory_bind_titular','guest_ai_stay_memory_profile','guest_ai_record_stay_summary','guest_ai_finish_stay_memory','guest_ai_stay_memory_backlog','guest_ai_normalize_phone','guest_ai_guest_name_compatible','guest_ai_link_guest_identity','guest_ai_resolve_guest_profile','guest_ai_upsert_titular_profile','guest_ai_try_jsonb','guest_ai_stay_memory_titular','guest_ai_stay_memory_titular_matches','guest_ai_property_ai_on','guest_ai_stay_memory_scope','guest_ai_listing_ai_periods_track');
create view t.papeis as select unnest(array['public','anon','authenticated','service_role','sandbox_exec']) as r;
select t.chk('F', format('%s: privilégio de TABELA em %s', r, relname), (select coalesce(string_agg(p, ',' order by p), 'nenhum') from unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p where has_table_privilege(r, oid, p)), 'nenhum') from t.papeis, t.tabs;
select t.chk('F', format('%s: colunas legíveis em %s', r, relname), (select coalesce(string_agg(a.attname, ',' order by a.attnum), 'nenhuma') from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and has_column_privilege(r, c.oid, a.attnum, 'SELECT')),
       case when r = 'service_role' and relname = 'guest_ai_guest_profiles' then 'canonical_id,tenant_id,behavioral_notes,stay_count,last_stay_checkout'
            when r = 'service_role' and relname = 'guest_ai_guest_identities' then 'tenant_id,kind,value,canonical_id,status' else 'nenhuma' end) from t.papeis, t.tabs c;
select t.chk('F', format('%s: colunas graváveis em %s', r, relname), (select coalesce(string_agg(a.attname, ',' order by a.attnum), 'nenhuma') from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and (has_column_privilege(r, c.oid, a.attnum, 'INSERT') or has_column_privilege(r, c.oid, a.attnum, 'UPDATE'))), 'nenhuma') from t.papeis, t.tabs c;
select t.chk('F', format('%s: EXECUTE em %s', r, proname), has_function_privilege(r, oid, 'EXECUTE')::text, (r = 'service_role' and proname in ('guest_ai_pending_stay_memories','guest_ai_claim_stay_memory','guest_ai_stay_memory_bind_titular','guest_ai_stay_memory_profile','guest_ai_record_stay_summary','guest_ai_finish_stay_memory','guest_ai_stay_memory_backlog'))::text) from t.papeis, t.fns;
select t.chk('F', 'RLS ligada nas 5 tabelas e nenhuma política', (select format('%s/%s', count(*) filter (where c.relrowsecurity), (select count(*) from pg_policies where tablename in (select relname from t.tabs))) from pg_class c where c.oid in (select oid from t.tabs)), '5/0');
select t.chk('F', '18 funções, todas com search_path fixo; 11 com direitos do dono', (select format('%s/%s/%s', count(*), count(*) filter (where proconfig @> array['search_path=pg_catalog, pg_temp']), count(*) filter (where prosecdef)) from t.fns), '18/18/11');
select t.chk('F', 'nenhuma coluna ou parâmetro em dólar; nenhuma sequência', (select count(*)::text from information_schema.columns where table_schema = 'public' and table_name in (select relname from t.tabs) and (column_name ~ 'usd|cost|spent' or column_name ~ 'reserv' and column_name <> 'reservation_id')) || '/' || (select count(*)::text from t.fns where pg_get_function_arguments(oid) ~ 'usd|numeric') || '/' || (select count(*)::text from pg_class where relkind = 'S' and relnamespace = 'public'::regnamespace and relname ~ '^guest_ai_(guest|stay_memory|listing_ai)'), '0/0/0');

-- ───── G. comportamento real por papel ─────
select t.chk('G', format('%s: %s', r, c), t.try(r, s), 'ERRO 42501')
  from unnest(array['anon','authenticated','service_role','sandbox_exec']) r,
       (values ('lê a avaliação interna', 'select internal_assessment::text from public.guest_ai_guest_profiles limit 1'),
               ('lê os resumos por estadia', 'select stay_summaries::text from public.guest_ai_guest_profiles limit 1'),
               ('lê nome e telefones do hóspede', 'select guest_name || phones::text from public.guest_ai_guest_profiles limit 1'),
               ('insere perfil', $$insert into public.guest_ai_guest_profiles (tenant_id) values ('11111111-1111-1111-1111-111111111111')$$),
               ('altera a avaliação interna', $$update public.guest_ai_guest_profiles set internal_assessment = '{}'$$),
               ('apaga perfis', 'delete from public.guest_ai_guest_profiles'),
               ('lê a fila interna', 'select count(*) from public.guest_ai_stay_memory_runs'),
               ('altera o vínculo de uma execução', 'update public.guest_ai_stay_memory_runs set canonical_id = null'),
               ('altera o histórico da IA', 'update public.guest_ai_listing_ai_periods set on_from = now() - interval ''1 year''')) v(c, s);
select t.chk('G', format('%s: %s', r, c), t.try(r, s), 'ERRO 42501')
  from unnest(array['anon','authenticated','sandbox_exec']) r,
       (values ('chama a leitura para consolidação', 'select public.guest_ai_stay_memory_profile(gen_random_uuid(), gen_random_uuid())'),
               ('lista a fila', 'select count(*) from public.guest_ai_pending_stay_memories(10)'),
               ('adquire estadia', 'select public.guest_ai_claim_stay_memory(gen_random_uuid(), 300)')) v(c, s);
select t.chk('G', 'servidor: colunas do atendimento continuam legíveis', t.try('service_role', format($$select stay_count::text || '/' || behavioral_notes::text from public.guest_ai_guest_profiles where canonical_id = %L$$, t.perfil('11111111-1111-1111-1111-111111111111', 'airbnb:111'))), '1/[{"nota": "Ana prefere andar alto"}]');
select t.chk('G', 'servidor: sonda de disponibilidade do worker', t.try('service_role', 'select count(*) from (select canonical_id from public.guest_ai_guest_profiles limit 0) a, (select canonical_id from public.guest_ai_guest_identities limit 0) b'), '0');
select t.chk('G', 'servidor: leitura para consolidação sem posse', t.j('service_role', 'select public.guest_ai_stay_memory_profile(gen_random_uuid(), gen_random_uuid())', 'result'), 'lease_lost');
select t.chk('G', 'servidor altera a IA do anúncio normalmente (o gatilho grava o histórico por ele)', t.try('service_role', $$update public.property_listing_raw_data set airbnb_ai_enabled = false where airbnb_listing_id = 'L4' returning 'ok'$$), 'ok');
select t.chk('G', 'e o período desse anúncio ficou fechado no histórico', (select (on_to is not null)::text from public.guest_ai_listing_ai_periods p join public.property_listing_raw_data l on l.id = p.listing_id where l.airbnb_listing_id = 'L4'), 'true');

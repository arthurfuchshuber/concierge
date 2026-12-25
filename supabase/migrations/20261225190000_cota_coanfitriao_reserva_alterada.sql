-- =====================================================================================================
-- Cota do coanfitrião em RESERVA ALTERADA (25/12/2026, autorizado pelo titular no cartão "Corrigir as 5 e a falha")
--
-- Falha: quando uma reserva é alterada (datas, hóspedes), o Airbnb pode avisar o total NOVO junto com a cota do
-- coanfitrião da versão ANTIGA. O sistema aceitava essa cota como valor real e, por já haver valor, a estimativa
-- não entrava. Conferido em produção: HMHRDNHH22 avisou total 1.537,60 com cota 532,87; o Airbnb pagou 643,28.
--
-- Correção: a cota só é tratada como defasada com PROVA, em aviso de alteração sem repasse já avisado:
--   (1) o total líquido mudou e a cota veio idêntica à que estava gravada;
--   (2) a cota antiga fecha (até 2 centavos) com uma regra do Airbnb (limpeza, limpeza + %, % com ou sem limpeza)
--       aplicada ao total ANTIGO, e essa mesma regra dá outro valor no total NOVO.
-- Aí a reserva volta para a ESTIMATIVA, pela regra que já existe (última divisão real do anúncio), até o valor
-- real correto chegar. Valor fixo ou regra não reconhecida: nada muda, o valor recebido continua valendo.
--
-- A REGRA DA ESTIMATIVA NÃO MUDA (decisão do titular, 17/12/2026). Único complemento: se o anúncio não tiver
-- nenhuma OUTRA divisão real, vale a da própria reserva antes da alteração (é a última divisão real do anúncio).
--
-- O que este arquivo faz:
--   1) aceita o tipo de evento 'real_defasado' no histórico;
--   2) cria a função cohost_rule_from_values (reconhece a regra a partir de total, limpeza e cota);
--   3) troca a função do gatilho reservation_payout_guard (o gatilho em si não muda);
--   4) corrige a reserva HMYKFRMSMC (302,20 para 452,19, valor pago no Airbnb), mesma falha das 5 já corrigidas;
--   5) registra as 6 cotas defasadas, para um aviso antigo repetido não trazer o valor errado de volta.
-- Um único comando (bloco DO): ou tudo entra, ou nada muda. Idempotente. Não apaga dado nenhum.
--
-- Conferência (só leitura), rodar depois. Esperado: 6 linhas, com cotas 266.16, 213.35, 336.14, 258.11, 643.28 e 452.19.
-- select r.guest_contacts->>'code' as codigo, r.net_total, r.cohost_payout, r.host_net_payout, e.old_value as cota_defasada
--   from public.reservation_payout_events e join public.property_reservations r on r.id = e.reservation_id
--  where e.kind = 'real_defasado' order by 1;
-- =====================================================================================================

do $mig$
begin

-- 1) Novo tipo de evento no histórico -------------------------------------------------------------------
alter table public.reservation_payout_events drop constraint if exists reservation_payout_events_kind_check;
alter table public.reservation_payout_events add constraint reservation_payout_events_kind_check
  check (kind in ('real_recebido','real_alterado','real_preservado','real_defasado','estimativa','estimativa_substituida','total_alterado','cancelada'));

-- 2) Reconhece a regra a partir dos valores de UMA reserva (nulo = nenhuma regra fecha até 2 centavos) ------
create or replace function public.cohost_rule_from_values(p_net numeric, p_cleaning numeric, p_cohost numeric)
returns jsonb
language plpgsql immutable
set search_path = public
as $fn$
declare
  cand jsonb;
  v numeric;
begin
  if p_net is null or p_net <= 0 or p_cohost is null or p_cohost <= 0 or p_cohost >= p_net then
    return null;
  end if;
  -- Mesma ordem de cohost_rule_for_property.
  for cand in
    select c from (values
      (1, jsonb_build_object('rule','somente_limpeza','pct',null)),
      (2, case when p_cleaning > 0 and p_net > p_cleaning and p_cohost > p_cleaning
            then jsonb_build_object('rule','limpeza_mais_pct','pct',round((p_cohost - p_cleaning) / (p_net - p_cleaning) * 100)) end),
      (3, case when p_net > p_cleaning
            then jsonb_build_object('rule','pct_sem_limpeza','pct',round(p_cohost / (p_net - p_cleaning) * 100)) end),
      (4, jsonb_build_object('rule','pct_com_limpeza','pct',round(p_cohost / p_net * 100)))
    ) as t(ordem, c)
    where c is not null
    order by ordem
  loop
    v := public.cohost_estimate_apply(cand, p_net, p_cleaning);
    if v is not null and abs(v - p_cohost) <= 0.02 then
      return cand;
    end if;
  end loop;
  return null;
end;
$fn$;

-- 3) Gatilho ANTES de gravar: o de 17/12 + cota defasada de reserva alterada --------------------------------
create or replace function public.trg_reservation_payout_guard()
returns trigger
language plpgsql
set search_path = public
as $fn$
declare
  notified boolean := (new.raw_payload->'meta'->>'paid_out_amount') is not null;
  rule jsonb;
  own_rule jsonb;
  expected numeric;
begin
  if new.source is distinct from 'channex' then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    -- Blindagem: revisão sem valor do coanfitrião não apaga o real já gravado (exceto cancelamento).
    if new.cohost_payout is null and old.cohost_payout is not null and new.status <> 'cancelled' then
      new.cohost_payout := old.cohost_payout;
      new.host_net_payout := case when new.net_total is not null then greatest(0, new.net_total - old.cohost_payout) else new.host_net_payout end;
      insert into public.reservation_payout_events(reservation_id, property_id, kind, old_value, new_value, detail)
      values (new.id, new.property_id, 'real_preservado', old.cohost_payout, old.cohost_payout,
              jsonb_build_object('motivo','revisão sem meta.cohost_payout'));
    end if;

    if new.status <> 'cancelled' and new.cohost_payout > 0 and new.net_total > 0 then
      if new.cohost_payout = old.cohost_payout then
        -- Total mudou e a cota veio igual: defasada se a regra que ela seguia dá outro valor no total novo.
        if not notified and old.status <> 'cancelled' and abs(new.net_total - old.net_total) > 0.05 then
          own_rule := public.cohost_rule_from_values(old.net_total, old.cleaning_fee, old.cohost_payout);
          expected := public.cohost_estimate_apply(own_rule, new.net_total, new.cleaning_fee);
          if expected is not null and abs(expected - new.cohost_payout) > 0.05 then
            insert into public.reservation_payout_events(reservation_id, property_id, kind, old_value, new_value, detail)
            values (new.id, new.property_id, 'real_defasado', new.cohost_payout, null,
                    jsonb_build_object('motivo','reserva alterada: total novo com a cota antiga',
                      'total_antigo', old.net_total, 'total_novo', new.net_total, 'regra', own_rule));
            new.cohost_payout := null;
            new.host_net_payout := new.net_total;
          end if;
        end if;
      elsif exists (
        select 1 from public.reservation_payout_events e
         where e.reservation_id = new.id
           and e.kind = 'real_defasado'
           and e.old_value = new.cohost_payout
           and (e.detail->>'total_antigo' is null or abs((e.detail->>'total_antigo')::numeric - new.net_total) > 0.05)
      ) then
        -- Aviso repetido com a cota já reconhecida como defasada: fica o que está gravado (real correto ou estimativa).
        new.cohost_payout := old.cohost_payout;
        new.host_net_payout := greatest(0, new.net_total - coalesce(old.cohost_payout, 0));
      end if;
    end if;

    new.cohost_payout_first_seen_at := coalesce(old.cohost_payout_first_seen_at, new.cohost_payout_first_seen_at);
    new.net_total_pre_payout := coalesce(old.net_total_pre_payout, new.net_total_pre_payout);
  end if;

  if new.cohost_payout is not null and new.cohost_payout_first_seen_at is null then
    new.cohost_payout_first_seen_at := now();
  end if;
  if new.net_total_pre_payout is null and new.net_total > 0 and not notified then
    new.net_total_pre_payout := new.net_total;
  end if;

  -- Estimativa: só sem valor real e reserva não cancelada. Com registro consolidado: regra da última
  -- divisão real do imóvel. Sem registro: 100% anfitrião (coanfitrião estimado = 0).
  if new.cohost_payout is null and new.status <> 'cancelled' then
    rule := public.cohost_rule_for_property(new.property_id, new.id);
    if rule->>'rule' = 'sem_registro_100_anfitriao' then
      -- Nenhuma outra divisão real no anúncio: vale a da própria reserva antes da alteração, se houver.
      if own_rule is null and tg_op = 'UPDATE' and old.cohost_estimate_basis->>'origem' = 'propria_reserva_antes_da_alteracao' then
        own_rule := jsonb_build_object('rule', old.cohost_estimate_basis->'rule', 'pct', old.cohost_estimate_basis->'pct');
      end if;
      if own_rule is not null then
        rule := own_rule || jsonb_build_object('base_reservation_id', new.id, 'base_created_at', new.created_at,
                                               'origem', 'propria_reserva_antes_da_alteracao');
      end if;
    end if;
    new.cohost_payout_estimate := public.cohost_estimate_apply(rule, new.net_total, new.cleaning_fee);
    new.cohost_estimate_basis := case when new.cohost_payout_estimate is not null
      then rule || jsonb_build_object('calculado_em', now()) end;
  else
    new.cohost_payout_estimate := null;
    new.cohost_estimate_basis := null;
  end if;
  return new;
end;
$fn$;

-- 4) Sexta reserva com a mesma falha: valor pago no Airbnb (CSV de 25/12/2026) --------------------------------
update public.property_reservations
   set cohost_payout = 452.19,
       host_net_payout = net_total - 452.19,
       financial_breakdown = coalesce(financial_breakdown, '{}'::jsonb) || jsonb_build_object('Cohost Payout', 452.19)
 where id = '53453cdd-93c0-4b85-bc41-440a9e02ed64'
   and source = 'channex' and status = 'confirmed'
   and net_total = 905.99 and cohost_payout = 302.20;

-- 5) Registra as cotas defasadas já corrigidas (um aviso antigo repetido não as traz de volta) -----------------
insert into public.reservation_payout_events(reservation_id, property_id, kind, old_value, new_value, detail)
select r.id, r.property_id, 'real_defasado', v.defasado, r.cohost_payout,
       jsonb_build_object('motivo','corrigida pelo valor pago no CSV do Airbnb','total_novo', r.net_total)
  from (values
    ('8542cc50-507a-44af-99a7-c0b5b35a0176'::uuid, 532.87),
    ('90167184-5fe4-4c47-99be-05434f5f2949'::uuid, 202.81),
    ('0919d31a-1440-4b36-b334-7e81e9324e6b'::uuid, 265.03),
    ('41a57990-b321-42ed-bff2-db26b34b517d'::uuid, 199.80),
    ('89c8723f-9253-44f9-8898-fa55c7ebe67b'::uuid, 211.09),
    ('53453cdd-93c0-4b85-bc41-440a9e02ed64'::uuid, 302.20)
  ) as v(id, defasado)
  join public.property_reservations r on r.id = v.id and r.cohost_payout <> v.defasado
 where not exists (
   select 1 from public.reservation_payout_events e
    where e.reservation_id = v.id and e.kind = 'real_defasado' and e.old_value = v.defasado);

end
$mig$;

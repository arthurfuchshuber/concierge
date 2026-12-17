-- =====================================================================================================
-- Blindagem da divisão anfitrião/coanfitrião + ESTIMATIVA marcada por anúncio (17/12/2026)
-- Decisão do titular (17/12, ~17h51 UTC), opção "Estimativa marcada por anúncio", com 2 condições:
--   (1) a estimativa usa a regra da ÚLTIMA divisão real registrada daquele anúncio (imóvel);
--   (2) quando a divisão real chegar da plataforma, ela SUBSTITUI a estimativa.
-- Sem registro consolidado no anúncio (decisão do titular, 17/12 ~17h52 UTC) => ESTIMATIVA de 100% para
-- uma única parte (o anfitrião; coanfitrião estimado = 0), até a primeira divisão real do anúncio chegar.
-- Limite conhecido: anúncio novo COM coanfitrião, cuja 1ª reserva chega antes da divisão, mostra 100%
-- anfitrião por algum tempo (minutos a dias), sempre com o selo ESTIMATIVA.
--
-- "Registro consolidado" = reserva do MESMO imóvel, origem Channex, NÃO cancelada, com cohost_payout
-- REAL (> 0) vindo da plataforma e net_total > 0. Estimativa nunca serve de base para outra estimativa.
-- "Última" = a reserva consolidada criada mais recentemente (created_at), porque no Airbnb a regra de
-- divisão vale por data de reserva: a mais recente reflete a regra em vigor.
--
-- O que muda:
--   a) cohost_payout continua sendo SÓ o valor real. Nada estimado é gravado nele.
--   b) Colunas novas, separadas: cohost_payout_estimate (valor estimado) e cohost_estimate_basis (como foi
--      calculado e de qual reserva veio a regra). Quando o real chega, as duas são limpas.
--   c) Blindagem: revisão nova SEM valor do coanfitrião não apaga um valor real já gravado (exceto
--      cancelamento). Primeira chegada do valor real fica registrada em cohost_payout_first_seen_at.
--   d) Âncora: net_total_pre_payout guarda o total líquido visto ANTES do aviso de repasse do Airbnb.
--   e) Histórico: tabela reservation_payout_events registra cada mudança (real e estimativa).
--
-- Regras reconhecidas (Airbnb: taxa de limpeza; limpeza + %; % com ou sem limpeza; valor fixo).
-- Na reserva-base (N = total líquido, C = limpeza, K = coanfitrião), testa nesta ordem e escolhe a
-- primeira cujo percentual é número inteiro (tolerância 0,05 p.p.), pois o Airbnb só aceita % inteiro:
--   1. somente_limpeza       K = C
--   2. limpeza_mais_pct      K = C + p% de (N - C)
--   3. pct_sem_limpeza       K = p% de (N - C)
--   4. pct_com_limpeza       K = p% de N
-- Nenhuma bateu => "proporcional": K/N da reserva-base aplicado ao total (marcado como tal).
-- Limitação conhecida: "valor fixo" não é distinguível de um percentual com uma única reserva-base;
-- cai em "proporcional". Regras que precisam da limpeza só são usadas se a limpeza existir nas duas.
--
-- Idempotente. Não altera nenhum valor real. Rodar de novo dá o mesmo resultado.
-- =====================================================================================================

-- 1) Colunas novas -------------------------------------------------------------------------------------
alter table public.property_reservations
  add column if not exists cohost_payout_estimate numeric,
  add column if not exists cohost_estimate_basis jsonb,
  add column if not exists cohost_payout_first_seen_at timestamptz,
  add column if not exists net_total_pre_payout numeric;

comment on column public.property_reservations.cohost_payout_estimate is
  'ESTIMATIVA da parte do coanfitrião (nunca dado real). Preenchida só quando cohost_payout é nulo (regra da última divisão real do imóvel; sem nenhuma, 0 = 100% anfitrião); limpa quando o real chega.';
comment on column public.property_reservations.cohost_estimate_basis is
  'Como a estimativa foi calculada: regra, percentual, reserva-base (id) e data. Nulo quando não há estimativa.';
comment on column public.property_reservations.cohost_payout_first_seen_at is
  'Quando o valor REAL do coanfitrião chegou pela primeira vez.';
comment on column public.property_reservations.net_total_pre_payout is
  'Total líquido (anfitrião + coanfitrião) visto antes do aviso de repasse do Airbnb. Âncora para conferência.';

-- 2) Histórico de mudanças ------------------------------------------------------------------------------
create table if not exists public.reservation_payout_events (
  id bigserial primary key,
  reservation_id uuid not null references public.property_reservations(id) on delete cascade,
  property_id uuid not null,
  occurred_at timestamptz not null default now(),
  kind text not null check (kind in ('real_recebido','real_alterado','real_preservado','estimativa','estimativa_substituida','total_alterado','cancelada')),
  old_value numeric,
  new_value numeric,
  detail jsonb
);
create index if not exists reservation_payout_events_res_idx on public.reservation_payout_events(reservation_id, occurred_at);
alter table public.reservation_payout_events enable row level security;
-- Sem políticas: só o servidor (service role) lê e grava. Telas leem pela API do servidor.
revoke all on public.reservation_payout_events from anon, authenticated;
revoke all on sequence public.reservation_payout_events_id_seq from anon, authenticated;

-- 3) Regra da última divisão real do imóvel -----------------------------------------------------------
create or replace function public.cohost_rule_for_property(p_property uuid, p_exclude uuid default null)
returns jsonb
language plpgsql stable
set search_path = public
as $$
declare
  b record;
  n numeric; c numeric; k numeric; p numeric;
begin
  select r.id, r.net_total, r.cleaning_fee, r.cohost_payout, r.created_at
    into b
    from public.property_reservations r
   where r.property_id = p_property
     and r.source = 'channex'
     and r.status <> 'cancelled'
     and r.cohost_payout > 0
     and r.net_total > 0
     and (p_exclude is null or r.id <> p_exclude)
   order by r.created_at desc, r.id desc
   limit 1;
  if not found then
    -- Sem registro consolidado: 100% para uma única parte (anfitrião), marcado como estimativa.
    return jsonb_build_object('rule','sem_registro_100_anfitriao','pct',0,'base_reservation_id',null,'base_created_at',null);
  end if;
  n := b.net_total; c := b.cleaning_fee; k := b.cohost_payout;

  if c is not null and c > 0 and abs(k - c) < 0.05 then
    return jsonb_build_object('rule','somente_limpeza','pct',null,'base_reservation_id',b.id,'base_created_at',b.created_at);
  end if;
  if c is not null and c > 0 and n > c and k > c then
    p := (k - c) / (n - c) * 100;
    if abs(p - round(p)) < 0.05 then
      return jsonb_build_object('rule','limpeza_mais_pct','pct',round(p),'base_reservation_id',b.id,'base_created_at',b.created_at);
    end if;
  end if;
  if c is not null and n > c then
    p := k / (n - c) * 100;
    if abs(p - round(p)) < 0.05 then
      return jsonb_build_object('rule','pct_sem_limpeza','pct',round(p),'base_reservation_id',b.id,'base_created_at',b.created_at);
    end if;
  end if;
  p := k / n * 100;
  if abs(p - round(p)) < 0.05 then
    return jsonb_build_object('rule','pct_com_limpeza','pct',round(p),'base_reservation_id',b.id,'base_created_at',b.created_at);
  end if;
  return jsonb_build_object('rule','proporcional','pct',round(p, 4),'base_reservation_id',b.id,'base_created_at',b.created_at);
end;
$$;

-- 4) Aplica a regra a uma reserva (retorna nulo se não der para estimar com segurança) ----------------
create or replace function public.cohost_estimate_apply(p_rule jsonb, p_net numeric, p_cleaning numeric)
returns numeric
language plpgsql immutable
as $$
declare
  rule text := p_rule->>'rule';
  pct numeric := nullif(p_rule->>'pct','')::numeric;
begin
  if p_rule is null or p_net is null or p_net <= 0 then return null; end if;
  if rule = 'sem_registro_100_anfitriao' then
    return 0;
  elsif rule = 'somente_limpeza' then
    return case when p_cleaning > 0 then round(p_cleaning, 2) end;
  elsif rule = 'limpeza_mais_pct' then
    return case when p_cleaning > 0 and p_net > p_cleaning then round(p_cleaning + pct / 100 * (p_net - p_cleaning), 2) end;
  elsif rule = 'pct_sem_limpeza' then
    return case when p_cleaning is not null and p_net > p_cleaning then round(pct / 100 * (p_net - p_cleaning), 2) end;
  elsif rule in ('pct_com_limpeza','proporcional') then
    return round(pct / 100 * p_net, 2);
  end if;
  return null;
end;
$$;

-- 5) Gatilho ANTES de gravar: blindagem + âncora + estimativa da própria linha -----------------------
create or replace function public.trg_reservation_payout_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  notified boolean := (new.raw_payload->'meta'->>'paid_out_amount') is not null;
  rule jsonb;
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
    new.cohost_payout_estimate := public.cohost_estimate_apply(rule, new.net_total, new.cleaning_fee);
    new.cohost_estimate_basis := case when new.cohost_payout_estimate is not null
      then rule || jsonb_build_object('calculado_em', now()) end;
  else
    new.cohost_payout_estimate := null;
    new.cohost_estimate_basis := null;
  end if;
  return new;
end;
$$;

drop trigger if exists reservation_payout_guard on public.property_reservations;
create trigger reservation_payout_guard
  before insert or update on public.property_reservations
  for each row execute function public.trg_reservation_payout_guard();

-- 6) Gatilho DEPOIS de gravar: histórico + recalcula estimativas do imóvel quando a regra muda --------
create or replace function public.trg_reservation_payout_after()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  old_cohost numeric := case when tg_op = 'UPDATE' then old.cohost_payout end;
  old_est numeric := case when tg_op = 'UPDATE' then old.cohost_payout_estimate end;
  old_net numeric := case when tg_op = 'UPDATE' then old.net_total end;
  old_status text := case when tg_op = 'UPDATE' then old.status end;
begin
  if new.source is distinct from 'channex' then
    return null;
  end if;
  if new.cohost_payout is distinct from old_cohost and new.cohost_payout is not null then
    insert into public.reservation_payout_events(reservation_id, property_id, kind, old_value, new_value, detail)
    values (new.id, new.property_id, case when old_cohost is null then 'real_recebido' else 'real_alterado' end,
            old_cohost, new.cohost_payout,
            case when old_est is not null then jsonb_build_object('estimativa_substituida', old_est) end);
  end if;
  if new.cohost_payout_estimate is distinct from old_est and new.cohost_payout_estimate is not null then
    insert into public.reservation_payout_events(reservation_id, property_id, kind, old_value, new_value, detail)
    values (new.id, new.property_id, 'estimativa', old_est, new.cohost_payout_estimate, new.cohost_estimate_basis);
  end if;
  if new.net_total is distinct from old_net and tg_op = 'UPDATE' then
    insert into public.reservation_payout_events(reservation_id, property_id, kind, old_value, new_value, detail)
    values (new.id, new.property_id, 'total_alterado', old_net, new.net_total, null);
  end if;
  if new.status = 'cancelled' and old_status is distinct from 'cancelled' and tg_op = 'UPDATE' then
    insert into public.reservation_payout_events(reservation_id, property_id, kind, old_value, new_value, detail)
    values (new.id, new.property_id, 'cancelada', old_cohost, new.cohost_payout, null);
  end if;

  -- Divisão real nova ou alterada (ou reserva-base cancelada) => a "última regra" do imóvel pode ter mudado:
  -- recalcula as estimativas das reservas sem divisão real do mesmo imóvel. Só no 1º nível (sem cascata).
  if pg_trigger_depth() = 1 and (
       (new.cohost_payout is distinct from old_cohost)
    or (new.status is distinct from old_status and old_cohost is not null)) then
    update public.property_reservations r
       set updated_at = r.updated_at  -- dispara o gatilho ANTES, que recalcula a estimativa
     where r.property_id = new.property_id
       and r.source = 'channex'
       and r.id <> new.id
       and r.cohost_payout is null
       and r.status <> 'cancelled';
  end if;
  return null;
end;
$$;

drop trigger if exists reservation_payout_after on public.property_reservations;
create trigger reservation_payout_after
  after insert or update on public.property_reservations
  for each row execute function public.trg_reservation_payout_after();

-- 7) Carga inicial -------------------------------------------------------------------------------------
-- Primeira chegada do real: sem registro exato no passado, usa a criação da reserva (aproximação).
update public.property_reservations
   set cohost_payout_first_seen_at = created_at
 where source = 'channex' and cohost_payout is not null and cohost_payout_first_seen_at is null;

-- Âncora: só para reservas ainda SEM aviso de repasse (nas já avisadas o total foi refeito pelo PR 440).
update public.property_reservations
   set net_total_pre_payout = net_total
 where source = 'channex' and net_total > 0 and net_total_pre_payout is null
   and (raw_payload->'meta'->>'paid_out_amount') is null;

-- Estimativas iniciais: o gatilho ANTES recalcula ao tocar a linha.
update public.property_reservations
   set updated_at = updated_at
 where source = 'channex' and cohost_payout is null and status <> 'cancelled';

-- 8) Conferência (só leitura) — rodar depois e me mandar o resultado ---------------------------------
-- select (cohost_estimate_basis->>'rule') as regra, count(*) as reservas, sum(cohost_payout_estimate) as total_estimado
--   from public.property_reservations
--  where source='channex' and status='confirmed' and cohost_payout is null
--  group by 1 order by 2 desc;

-- P6: ORÁCULO DE RELÓGIO (só leitura). Recalcula, com SQL próprio e no relógio do momento, os campos de Q15 e Q13c
-- que o catálogo (catalogo-relogio-p6.tsv, R1–R7) declara dependentes do relógio, mais a condição de validade V1.
-- Escrito de novo, sem copiar as CTEs do bloco 3/4: posição no corte por subconsulta correlacionada (sem funções de
-- janela) e reserva atual por máximo + verificação de empate (empate = indeterminado, o comparador falha fechado).
-- Não devolve nenhum texto livre do banco (jobname fica de fora: pode conter segredo); só datas, números e ids.
with par as (
  select (now() at time zone 'America/Sao_Paulo')::date as hoje, 1000 as lim
), base as (
  select r.id, r.property_id, r.checkin_date, r.checkout_date,
         (lower(coalesce(r.status, '')) not like '%cancel%' and lower(coalesce(r.status, '')) <> 'blocked') as elegivel
  from public.property_reservations r
  where exists (select 1 from public.properties p where p.id = r.property_id)
    and r.source in ('airbnb', 'channex')
), sup as (
  select b.* from base b, par where b.checkin_date <= par.hoje
), pos as (
  select s.*,
         case when (select count(*) from sup t where t.checkin_date >= s.checkin_date) <= par.lim then 'dentro'
              when (select count(*) from sup t where t.checkin_date >  s.checkin_date) >= par.lim then 'fora'
              else 'empate' end as posicao
  from sup s, par
), maxel as (
  select property_id, max(checkin_date) as checkin_date from pos where elegivel group by property_id
), atual as (
  select p.property_id, p.id, p.checkin_date, p.posicao,
         (select count(*) from pos q where q.elegivel and q.property_id = p.property_id and q.checkin_date = p.checkin_date) as n_empate
  from pos p join maxel m on m.property_id = p.property_id and m.checkin_date = p.checkin_date
  where p.elegivel
), subst as (
  select s.id, s.posicao
  from pos s join atual a on a.property_id = s.property_id, par
  where s.id <> a.id and s.checkout_date is not null and s.checkout_date <= a.checkin_date and s.checkout_date < par.hoje
), cura as (
  select sb.id, sb.posicao
  from subst sb join public.guest_arrival_status g on g.reservation_id = sb.id and g.kind = 'checkin' and g.concluded_at is null
  where g.status is distinct from 'done'
     or exists (select 1 from public.guest_arrival_status c where c.reservation_id = sb.id and c.kind = 'checkout')
), adi as (
  select b.* from base b, par where b.checkout_date > par.hoje
), cron24 as (
  select d.jobid, d.status, count(*) as execucoes, max(d.end_time - d.start_time)::text as maior_duracao
  from cron.job_run_details d join cron.job j on j.jobid = d.jobid
  where j.jobname ilike any (array['%auto-checkout%', '%ops-push%'])
    and d.start_time >= now() - interval '24 hours'
  group by d.jobid, d.status
)
select jsonb_build_object(
  'hoje_sp', (select hoje from par)::text,
  'data_servidor', current_date::text,
  'banco', current_database(),
  'q15', jsonb_build_object(
    'leitura1_substituidas_linhas_sem_corte', (select count(*) from sup),
    'leitura1_linhas_certamente_dentro', (select count(*) from pos where posicao = 'dentro'),
    'leitura1_linhas_certamente_fora', (select count(*) from pos where posicao = 'fora'),
    'leitura1_linhas_empate_na_fronteira', (select count(*) from pos where posicao = 'empate'),
    'leitura1_imoveis_reserva_atual_dentro', (select count(distinct property_id) from atual where posicao = 'dentro'),
    'leitura1_imoveis_reserva_atual_fora', (select count(distinct property_id) from atual where posicao = 'fora'),
    'leitura1_imoveis_reserva_atual_empate', (select count(distinct property_id) from atual where posicao = 'empate'),
    'leitura1_curas_pendentes_total', (select count(*) from cura),
    'leitura1_curas_pendentes_fora_do_corte', (select count(*) from cura where posicao = 'fora'),
    'leitura1_curas_pendentes_em_empate', (select count(*) from cura where posicao = 'empate'),
    'leitura2_adiadas_linhas_sem_corte', (select count(*) from adi),
    'leitura2_excede_limite', (select count(*) > (select lim from par) from adi),
    'leitura2_candidatas_a_cura',
      (select count(*) from public.guest_arrival_status g
       where g.kind = 'checkout' and g.reservation_id in (select id from adi where elegivel)
         and g.arrival_date_base is not null and g.arrival_date_override is not null
         and g.cleaning_type is null and g.concluded_at is null)),
  'q15_reserva_atual_empatada', (select coalesce(bool_or(n_empate > 1), false) from atual),
  'q13c', coalesce((select jsonb_agg(jsonb_build_object('jobid', jobid, 'status', status, 'execucoes', execucoes,
                                                        'maior_duracao', maior_duracao) order by jobid, status) from cron24), '[]'::jsonb),
  'v1_eventos_dentro_de_30_dias', coalesce((select min(created_at) >= now() - interval '30 days' from public.reservation_events), true)
);

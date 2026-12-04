-- Reparo retroativo (04/12/2026, caso Casa Charmosa / André Liberatti Baço): devolve à Fila de Limpeza os cards de
-- limpeza encerrados pela reconciliação de estadias superadas (`reconcileSupersededStays`), que fechava também a
-- linha de check-out por virada de calendário. Idempotente.
--
-- Critério (só baixa fantasma, nunca uma conclusão humana):
--  - linha de CHECK-OUT encerrada, sem tipo de limpeza (não houve "Finalizar Limpeza") e sem prestador;
--  - check-out da reserva nos últimos 7 dias;
--  - encerrada bem depois do check-out (> 1 min): "Limpeza não será realizada" grava done_at = concluded_at, e o
--    checkout confirmado com limpeza vencida encerra no mesmo instante; a reconciliação encerra horas depois.
update public.guest_arrival_status g
set concluded_at = null
from public.property_reservations r
where r.id = g.reservation_id
  and g.kind = 'checkout'
  and g.concluded_at is not null
  and g.cleaning_type is null
  and g.assigned_provider_id is null
  and g.done_at is not null
  and g.concluded_at > g.done_at + interval '1 minute'
  and r.checkout_date >= (now() at time zone 'America/Sao_Paulo')::date - 7;

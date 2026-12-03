-- DECISÃO HUMANA: tipos de EXCEÇÃO REAL (02/12/2026, decisão do titular).
-- Troca de hóspede, exceção de cancelamento e exceção comercial abrem a decisão de 1 toque; entrada antecipada,
-- saída tardia, alteração/cancelamento pela regra e desconto continuam autônomos (GOVERNANCE.md 3.7, 4.1, 4.5).
-- Só amplia a lista aceita de `kind`; nenhuma linha existente muda. Idempotente.
alter table public.guest_ai_human_decisions drop constraint if exists guest_ai_human_decisions_kind_check;
alter table public.guest_ai_human_decisions add constraint guest_ai_human_decisions_kind_check check (
  kind in ('late_checkout', 'early_checkin', 'operational_concession', 'general_decision',
           'guest_substitution', 'cancellation_exception', 'commercial_exception')
);

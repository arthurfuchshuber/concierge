-- DECISÃO HUMANA: CONFIRMAÇÃO DE FATO (03/12/2026, decisão do titular). Dúvida física do imóvel que a IA não resolve
-- sozinha abre a decisão `fact_confirmation` com as respostas possíveis como botões; o clique volta ao hóspede e vira
-- aprendizado do imóvel. Só amplia a lista aceita de `kind`; nenhuma linha existente muda. Idempotente.
alter table public.guest_ai_human_decisions drop constraint if exists guest_ai_human_decisions_kind_check;
alter table public.guest_ai_human_decisions add constraint guest_ai_human_decisions_kind_check check (
  kind in ('late_checkout', 'early_checkin', 'operational_concession', 'general_decision',
           'guest_substitution', 'cancellation_exception', 'commercial_exception', 'fact_confirmation')
);

-- AVALIAÇÕES NA RESERVA (01/12/2026, diretiva "100% dos dados da Channex").
-- Cada avaliação recebida por webhook (`review` / `published_review`) fica na reserva, por id, com o objeto
-- completo: a do hóspede sobre a estadia e a do anfitrião sobre o hóspede, incluindo o comentário privado.
-- Equipe e memória do hóspede; NUNCA lida pela IA de atendimento. Só acrescenta a coluna; as avaliações já
-- recebidas são preenchidas sozinhas pela autocura (relógio da memória do hóspede, a cada 5 min).
alter table public.property_reservations
  add column if not exists ota_reviews jsonb;

comment on column public.property_reservations.ota_reviews is
  'Avaliações da estadia por id (hóspede e anfitrião), objeto completo da Channex. Nunca lida pela IA de atendimento.';

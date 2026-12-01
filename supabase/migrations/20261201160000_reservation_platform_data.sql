-- 100% DOS DADOS DA RESERVA (01/12/2026, diretiva do titular).
-- A reserva completa do Airbnb (lida pelo proxy da Channex) passa a ser guardada e classificada na importação:
--   ota_reservation            bruto, como veio do Airbnb (equipe; nunca lido pela IA de atendimento)
--   ota_reservation_at         quando foi lida
--   ota_reservation_facts      fatos do Dossiê da estadia (o ÚNICO que a IA lê): sem credencial, valor ou contato
--   ota_reservation_restricted credenciais (visão interna da equipe) e valores (módulo financeiro); nunca a IA
-- Só acrescenta colunas; nenhum dado existente é alterado. O reparo contínuo da memória do hóspede preenche as
-- reservas já existentes sozinho (10 por execução); toda revisão nova da Channex relê na hora.
alter table public.property_reservations
  add column if not exists ota_reservation jsonb,
  add column if not exists ota_reservation_at timestamptz,
  add column if not exists ota_reservation_facts jsonb,
  add column if not exists ota_reservation_restricted jsonb;

comment on column public.property_reservations.ota_reservation is
  'Reserva completa do Airbnb pelo proxy da Channex (bruta). Nunca lida pela IA de atendimento.';
comment on column public.property_reservations.ota_reservation_facts is
  'Fatos da estadia classificados na importação (reservation-dynamic-facts.ts): o que a IA lê.';
comment on column public.property_reservations.ota_reservation_restricted is
  'Credenciais (equipe) e valores (financeiro) da reserva. Bloqueio permanente para a IA.';

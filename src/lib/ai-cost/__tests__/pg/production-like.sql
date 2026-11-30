-- Complementa o ambiente "tipo Supabase" com o que foi lido em produção em 30/11/2026 e importa para o livro de custos:
-- `sandbox_exec` faz login e IGNORA RLS (recebe SELECT+INSERT em toda tabela nova por privilégio padrão), e existe a
-- tabela de reservas (o vínculo conversa → reserva não tem chave estrangeira).
alter role sandbox_exec with login bypassrls;
create table if not exists public.property_reservations (id uuid primary key, property_id uuid not null);
alter table public.property_chat_conversations add column if not exists reservation_id uuid;

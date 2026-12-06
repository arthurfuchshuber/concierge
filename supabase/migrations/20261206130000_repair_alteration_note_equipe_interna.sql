-- Reparo retroativo (06/12/2026, diretiva do titular "voz única da IA", caso Pedro · Studio 102): a nota de sistema do
-- pedido de alteração do Airbnb dizia "aguardando o anfitrião aceitar ou recusar na plataforma" e a IA de atendimento,
-- que lê o histórico, repetia o anfitrião em terceira pessoa. Novo texto (igual a `alterationRequestNote`,
-- `src/lib/channex-platform-events.ts`): "em análise por nossa equipe interna na plataforma".
-- Idempotente: só toca notas de sistema que ainda têm a frase antiga; rodar de novo não altera nada.
update public.property_chat_messages
set content = replace(
  content,
  'aguardando o anfitrião aceitar ou recusar na plataforma',
  'em análise por nossa equipe interna na plataforma'
)
where sender_type = 'system'
  and content like '%aguardando o anfitrião aceitar ou recusar na plataforma%';

-- Jornada do novo assinante: a cobrança acompanha `properties.activated_at`.
-- O gatilho de imóveis passa a recalcular a assinatura também quando o imóvel é ativado (ou desativado),
-- além de arquivar/desarquivar e trocar de conta, como já fazia.

drop trigger if exists billing_sync_property_upd on public.properties;
create trigger billing_sync_property_upd
  after update on public.properties
  for each row
  when (
    old.archived_at is distinct from new.archived_at
    or old.owner_id is distinct from new.owner_id
    or old.activated_at is distinct from new.activated_at
  )
  execute function public.trg_billing_sync_property();

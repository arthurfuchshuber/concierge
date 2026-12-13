-- Jornada do novo assinante (titular, 11/12 e 13/12/2026): importar um anúncio NÃO cobra nada.
-- O imóvel só entra na cobrança quando é ATIVADO (passo a passo, quadro 9.1, ou depois dele).
-- `loadConnectedListings` passa a contar só imóveis com `activated_at` preenchido.

ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS activated_at timestamptz;

COMMENT ON COLUMN public.properties.activated_at IS
  'Quando o imóvel foi ativado (entrou na cobrança). Nulo = importado, ainda em configuração no passo a passo.';

-- Reparo retroativo (regra permanente do titular): todo imóvel que HOJE já é cobrado continua cobrado.
-- Imóvel não arquivado com ao menos um anúncio conectado, em conta com assinatura, fica ativado desde o
-- cadastro (os pausados continuam fora da cobrança pela pausa, como antes). Idempotente: só preenche o nulo.
UPDATE public.properties p
   SET activated_at = COALESCE(p.created_at, now())
 WHERE p.activated_at IS NULL
   AND p.archived_at IS NULL
   AND EXISTS (
         SELECT 1 FROM public.property_listing_raw_data r
          WHERE r.property_id = p.id
       )
   AND EXISTS (
         SELECT 1 FROM public.subscriptions s
          WHERE s.user_id = p.owner_id
            AND s.status IN ('active', 'past_due', 'trialing', 'unpaid')
       );

CREATE INDEX IF NOT EXISTS properties_owner_activated_idx
  ON public.properties (owner_id)
  WHERE activated_at IS NOT NULL AND archived_at IS NULL;

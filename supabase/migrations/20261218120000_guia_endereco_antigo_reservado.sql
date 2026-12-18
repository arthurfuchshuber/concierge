-- Endereço antigo de um guia fica RESERVADO (decisão do titular, 18/12/2026): outro guia não pode usá-lo, para que o
-- link já enviado a hóspedes continue redirecionando para o guia certo. Só o próprio guia pode voltar ao seu endereço antigo.
-- Antes, o gatilho record_property_slug_change APAGAVA a linha do histórico quando outro guia tomava o endereço.

CREATE OR REPLACE FUNCTION public.guard_property_slug_reserved()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.slug IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.property_slug_history h
    WHERE h.old_slug = NEW.slug AND h.property_id <> NEW.id
  ) THEN
    RAISE EXCEPTION 'slug_reservado: esse endereço pertence a outro guia' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_property_slug_reserved() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guard_property_slug_reserved() FROM anon;
REVOKE ALL ON FUNCTION public.guard_property_slug_reserved() FROM authenticated;

DROP TRIGGER IF EXISTS properties_slug_reserved ON public.properties;
CREATE TRIGGER properties_slug_reserved
  BEFORE INSERT OR UPDATE OF slug ON public.properties
  FOR EACH ROW EXECUTE FUNCTION public.guard_property_slug_reserved();

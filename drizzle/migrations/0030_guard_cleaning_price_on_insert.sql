CREATE OR REPLACE FUNCTION public.guard_cleaning_price_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_owner uuid;
  v_normal integer;
  v_full integer;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.cleaning_price_cents IS NOT DISTINCT FROM OLD.cleaning_price_cents THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' AND NEW.cleaning_price_cents IS NULL THEN
    RETURN NEW;
  END IF;
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;
  IF public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RETURN NEW;
  END IF;

  SELECT owner_id, cleaning_price_normal_cents, cleaning_price_full_cents
    INTO v_owner, v_normal, v_full
    FROM public.properties
   WHERE id = NEW.property_id;

  IF v_owner IS NOT NULL AND public.has_member_permission(auth.uid(), v_owner, 'operation_edit'::public.member_permission) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Criação direta: só a tarifa oficial do imóvel (override do próprio insert não é confiável).
    IF NEW.cleaning_price_cents IS NOT DISTINCT FROM v_normal
       OR NEW.cleaning_price_cents IS NOT DISTINCT FROM v_full THEN
      RETURN NEW;
    END IF;
  ELSIF (OLD.concluded_at IS NULL OR OLD.cleaning_price_cents IS NULL) THEN
    IF NEW.cleaning_price_cents IS NULL THEN
      RETURN NEW;
    END IF;
    IF OLD.cleaning_price_override_cents IS NOT NULL
       AND NEW.cleaning_price_cents = OLD.cleaning_price_override_cents THEN
      RETURN NEW;
    END IF;
    IF NEW.cleaning_price_cents IS NOT DISTINCT FROM v_normal
       OR NEW.cleaning_price_cents IS NOT DISTINCT FROM v_full THEN
      RETURN NEW;
    END IF;
  END IF;

  RAISE EXCEPTION 'Sem permissão para alterar o valor da limpeza' USING ERRCODE = '42501';
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.guard_cleaning_price_change() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS guard_cleaning_price_insert ON public.guest_arrival_status;
CREATE TRIGGER guard_cleaning_price_insert
  BEFORE INSERT ON public.guest_arrival_status
  FOR EACH ROW EXECUTE FUNCTION public.guard_cleaning_price_change();
-- production snapshot — 2026-12-07 — not versioned migration
--
-- Fotografia da definição que o TITULAR leu em PRODUÇÃO em 07/12/2026:
--   * função: saída de pg_get_functiondef (consulta Q3), copiada sem alteração;
--   * gatilho: a Q2 identificou `guard_cleaning_price_change` como BEFORE UPDATE OF cleaning_price_cents em
--     public.guest_arrival_status. A Q2 não trouxe o texto do pg_get_triggerdef: FOR EACH ROW é inferido (a
--     função usa NEW/OLD, o que só é possível em gatilho de linha).
--
-- NÃO é migration, NÃO é fonte oficial do código e NÃO está versionado em supabase/migrations (DRIFT-02).
-- É usado APENAS pelo banco efêmero dos testes (supabase/tests/db), nunca aplicado em outro banco.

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
  IF NEW.cleaning_price_cents IS NOT DISTINCT FROM OLD.cleaning_price_cents THEN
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

  IF (OLD.concluded_at IS NULL OR OLD.cleaning_price_cents IS NULL) THEN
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

CREATE TRIGGER guard_cleaning_price_change
  BEFORE UPDATE OF cleaning_price_cents ON public.guest_arrival_status
  FOR EACH ROW EXECUTE FUNCTION public.guard_cleaning_price_change();

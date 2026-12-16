-- Read-only snapshot of the live function on 16/12/2026. Used ONLY in in-memory test PostgreSQL.
CREATE OR REPLACE FUNCTION public.guard_cleaning_override_integrity()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_sensitive_change boolean;
  v_allowed boolean;
BEGIN
  -- Existing trusted server workflows keep their authorization model.
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_sensitive_change :=
      NEW.cleaning_price_override_cents IS NOT NULL
      OR NEW.cleaning_price_override_reason IS NOT NULL
      OR NEW.cleaning_price_override_by IS NOT NULL
      OR NEW.cleaning_price_override_at IS NOT NULL;
  ELSE
    v_sensitive_change := ROW(
      NEW.cleaning_price_override_cents,
      NEW.cleaning_price_override_reason,
      NEW.cleaning_price_override_by,
      NEW.cleaning_price_override_at
    ) IS DISTINCT FROM ROW(
      OLD.cleaning_price_override_cents,
      OLD.cleaning_price_override_reason,
      OLD.cleaning_price_override_by,
      OLD.cleaning_price_override_at
    );

    -- Prevent moving an override into a different property scope.
    IF NEW.property_id IS DISTINCT FROM OLD.property_id
       AND (NEW.cleaning_price_override_cents IS NOT NULL
            OR OLD.cleaning_price_override_cents IS NOT NULL) THEN
      v_sensitive_change := true;
    END IF;
  END IF;

  IF NOT v_sensitive_change THEN
    RETURN NEW;
  END IF;

  v_allowed := COALESCE(
    public.can_manage_stay_authorizations(v_actor, NEW.property_id),
    false
  );

  IF TG_OP = 'UPDATE' THEN
    v_allowed := v_allowed AND COALESCE(
      public.can_manage_stay_authorizations(v_actor, OLD.property_id),
      false
    );
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Sem permissão para ajustar o valor da limpeza.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;

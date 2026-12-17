-- production snapshot — 2026-12-17 — fotografia de catálogo H4.2-DIAG-PROD
--
-- Definição de `guard_cleaning_price_change` lida em PRODUÇÃO em 17/12/2026 (pg_get_functiondef, md5(prosrc)
-- 894dca0005dd2f5b634e6531b57a6c3f), igual à de drizzle/migrations/0030_guard_cleaning_price_on_insert.sql (08/12),
-- EXECUTE só para postgres e service_role, e os DOIS gatilhos que a chamam (pg_get_triggerdef):
--   guard_cleaning_price_change  BEFORE UPDATE OF cleaning_price_cents ... FOR EACH ROW
--   guard_cleaning_price_insert  BEFORE INSERT ... FOR EACH ROW
--
-- NÃO é migration. Usado APENAS pelo banco efêmero dos testes (supabase/tests/db).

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
REVOKE ALL ON FUNCTION public.guard_cleaning_price_change() FROM PUBLIC, anon, authenticated;
-- Em produção o EXECUTE de service_role vem dos privilégios padrão do Supabase; o banco de teste não os tem.
GRANT EXECUTE ON FUNCTION public.guard_cleaning_price_change() TO service_role;

DROP TRIGGER IF EXISTS guard_cleaning_price_change ON public.guest_arrival_status;
CREATE TRIGGER guard_cleaning_price_change BEFORE UPDATE OF cleaning_price_cents ON public.guest_arrival_status
  FOR EACH ROW EXECUTE FUNCTION public.guard_cleaning_price_change();
DROP TRIGGER IF EXISTS guard_cleaning_price_insert ON public.guest_arrival_status;
CREATE TRIGGER guard_cleaning_price_insert BEFORE INSERT ON public.guest_arrival_status
  FOR EACH ROW EXECUTE FUNCTION public.guard_cleaning_price_change();

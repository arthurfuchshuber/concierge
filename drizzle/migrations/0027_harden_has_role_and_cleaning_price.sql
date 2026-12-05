CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case
    when auth.uid() is null then exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
    when _user_id = auth.uid()
      or exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin'::public.app_role)
      then exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
    else false
  end
$function$;

CREATE OR REPLACE FUNCTION public.guard_cleaning_price_change()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_owner uuid;
BEGIN
  IF NEW.cleaning_price_cents IS NOT DISTINCT FROM OLD.cleaning_price_cents THEN RETURN NEW; END IF;
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF public.has_role(auth.uid(), 'admin'::public.app_role) THEN RETURN NEW; END IF;
  SELECT owner_id INTO v_owner FROM public.properties WHERE id = NEW.property_id;
  IF v_owner IS NOT NULL AND public.has_member_permission(auth.uid(), v_owner, 'operation_edit'::public.member_permission) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Sem permissão para alterar o valor da limpeza' USING ERRCODE = '42501';
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.guard_cleaning_price_change() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS guard_cleaning_price_change ON public.guest_arrival_status;
CREATE TRIGGER guard_cleaning_price_change
  BEFORE UPDATE OF cleaning_price_cents ON public.guest_arrival_status
  FOR EACH ROW EXECUTE FUNCTION public.guard_cleaning_price_change();
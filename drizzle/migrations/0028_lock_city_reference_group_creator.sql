CREATE OR REPLACE FUNCTION public.guard_city_reference_group_creator()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.created_by IS DISTINCT FROM OLD.created_by
     AND auth.uid() IS NOT NULL
     AND NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'O criador do grupo não pode ser alterado' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_city_reference_group_creator() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS guard_city_reference_group_creator ON public.city_reference_groups;
CREATE TRIGGER guard_city_reference_group_creator BEFORE UPDATE OF created_by ON public.city_reference_groups
FOR EACH ROW EXECUTE FUNCTION public.guard_city_reference_group_creator();
CREATE OR REPLACE FUNCTION public.accept_admin_invite_on_signup()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE inv_id uuid;
BEGIN
  IF NEW.email_confirmed_at IS NULL THEN RETURN NEW; END IF;
  -- Só provedores que comprovam o e-mail (senha com confirmação ou Google).
  IF coalesce(NEW.raw_app_meta_data->>'provider', '') NOT IN ('email', 'google') THEN RETURN NEW; END IF;
  SELECT id INTO inv_id FROM public.admin_invites
    WHERE lower(email) = lower(NEW.email) AND status = 'pending' LIMIT 1;
  IF inv_id IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin') ON CONFLICT DO NOTHING;
    UPDATE public.admin_invites SET status = 'accepted', accepted_user_id = NEW.id, accepted_at = now(), updated_at = now() WHERE id = inv_id;
    INSERT INTO public.audit_logs (user_id, user_email, action, entity_type, entity_id, metadata)
    VALUES (NEW.id, NEW.email, 'admin_invite.accepted', 'admin_invites', inv_id::text, '{}'::jsonb);
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_invite_email_immutable()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF NEW.email IS DISTINCT FROM OLD.email THEN
    RAISE EXCEPTION 'O e-mail do convite não pode ser alterado.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_invite_email_immutable ON public.account_member_invites;
CREATE TRIGGER trg_invite_email_immutable BEFORE UPDATE ON public.account_member_invites
  FOR EACH ROW EXECUTE FUNCTION public.guard_invite_email_immutable();

CREATE OR REPLACE FUNCTION public.can_edit_task_finance(_tenant uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT auth.uid() IS NULL
      OR auth.uid() = _tenant
      OR public.has_role(auth.uid(), 'admin')
      OR public.has_member_permission(auth.uid(), _tenant, 'operation_edit')
$$;
REVOKE EXECUTE ON FUNCTION public.can_edit_task_finance(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_edit_task_finance(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_task_finance()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE tenant uuid; fin_changed boolean; rep_changed boolean;
BEGIN
  IF auth.uid() IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_TABLE_NAME = 'tasks' THEN
    tenant := COALESCE(NEW.account_owner_id, OLD.account_owner_id);
  ELSE
    SELECT t.account_owner_id INTO tenant FROM public.tasks t WHERE t.id = COALESCE(NEW.task_id, OLD.task_id);
  END IF;
  IF public.can_edit_task_finance(tenant) THEN RETURN COALESCE(NEW, OLD); END IF;

  IF TG_OP = 'DELETE' THEN
    IF TG_TABLE_NAME = 'task_completions' AND (OLD.amount_spent_cents IS NOT NULL OR OLD.amount_paid_cents IS NOT NULL OR OLD.amount_due_cents IS NOT NULL) THEN
      RAISE EXCEPTION 'Sem permissão para alterar valores de pagamento.' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
    fin_changed := NEW.amount_spent_cents IS NOT NULL OR NEW.amount_paid_cents IS NOT NULL OR NEW.amount_due_cents IS NOT NULL
      OR NEW.cost_payer IS NOT NULL OR NEW.paid_by IS NOT NULL OR NEW.difference_cents IS NOT NULL OR NEW.difference_to IS NOT NULL
      OR COALESCE(NEW.resolution_received, false);
  ELSE
    fin_changed := NEW.amount_spent_cents IS DISTINCT FROM OLD.amount_spent_cents
      OR NEW.amount_paid_cents IS DISTINCT FROM OLD.amount_paid_cents
      OR NEW.amount_due_cents IS DISTINCT FROM OLD.amount_due_cents
      OR NEW.cost_payer IS DISTINCT FROM OLD.cost_payer OR NEW.cost_payer_id IS DISTINCT FROM OLD.cost_payer_id
      OR NEW.paid_by IS DISTINCT FROM OLD.paid_by OR NEW.paid_by_id IS DISTINCT FROM OLD.paid_by_id
      OR NEW.difference_cents IS DISTINCT FROM OLD.difference_cents
      OR NEW.difference_to IS DISTINCT FROM OLD.difference_to OR NEW.difference_to_id IS DISTINCT FROM OLD.difference_to_id
      OR NEW.resolution_received IS DISTINCT FROM OLD.resolution_received;
  END IF;
  IF fin_changed THEN
    RAISE EXCEPTION 'Sem permissão para alterar valores de pagamento.' USING ERRCODE = '42501';
  END IF;

  IF TG_TABLE_NAME = 'tasks' AND TG_OP = 'UPDATE' THEN
    rep_changed := NEW.provider_report_status IS DISTINCT FROM OLD.provider_report_status
      OR NEW.provider_report_amount_cents IS DISTINCT FROM OLD.provider_report_amount_cents
      OR NEW.provider_report_note IS DISTINCT FROM OLD.provider_report_note
      OR NEW.provider_report_by IS DISTINCT FROM OLD.provider_report_by;
    IF rep_changed AND NOT EXISTS (
      SELECT 1 FROM public.service_providers sp WHERE sp.account_owner_id = tenant AND sp.member_user_id = auth.uid()
    ) THEN
      RAISE EXCEPTION 'Sem permissão para alterar o relato do prestador.' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_guard_task_finance ON public.tasks;
CREATE TRIGGER trg_guard_task_finance BEFORE INSERT OR UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.guard_task_finance();
DROP TRIGGER IF EXISTS trg_guard_task_completion_finance ON public.task_completions;
CREATE TRIGGER trg_guard_task_completion_finance BEFORE INSERT OR UPDATE OR DELETE ON public.task_completions
  FOR EACH ROW EXECUTE FUNCTION public.guard_task_finance();
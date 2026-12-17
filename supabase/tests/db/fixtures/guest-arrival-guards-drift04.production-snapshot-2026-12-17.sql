-- DRIFT-04: fotografia de catálogo de PRODUÇÃO de 17/12/2026 (H4.2-DIAG-PROD e releitura só leitura de pg_proc /
-- pg_trigger às ~04:00 UTC; md5(prosrc) idênticos nas duas leituras). Três guardas de public.guest_arrival_status
-- que existem em produção SEM migration: corpo (pg_get_functiondef, byte a byte), SECURITY INVOKER,
-- search_path = public, pg_temp, volátil, EXECUTE para PUBLIC, dono, anon, authenticated e service_role, e os gatilhos.
-- Só para o banco efêmero dos testes; nunca faz parte das regras extraídas das migrations.

CREATE OR REPLACE FUNCTION public.guard_no_show_mark()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  -- Só chamadas diretas de usuário logado são conferidas.
  IF current_user <> 'authenticated' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Só interessa a linha que HOJE é uma marca de não comparecimento.
  IF OLD.kind IS DISTINCT FROM 'checkin' OR OLD.status IS DISTINCT FROM 'no_show' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Apagar, tirar o status ou trocar a que estadia/imóvel a marca pertence.
  IF TG_OP = 'DELETE'
     OR NEW.status         IS DISTINCT FROM OLD.status
     OR NEW.kind           IS DISTINCT FROM OLD.kind
     OR NEW.property_id    IS DISTINCT FROM OLD.property_id
     OR NEW.log_id         IS DISTINCT FROM OLD.log_id
     OR NEW.reservation_id IS DISTINCT FROM OLD.reservation_id THEN
    IF NOT public.can_manage_stay_authorizations(auth.uid(), OLD.property_id) THEN
      RAISE EXCEPTION 'Sem permissão para desfazer o não comparecimento.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$function$;
GRANT EXECUTE ON FUNCTION public.guard_no_show_mark() TO anon, authenticated, service_role;
CREATE TRIGGER trg_guard_no_show_mark BEFORE DELETE OR UPDATE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION guard_no_show_mark();

CREATE OR REPLACE FUNCTION public.guard_cleaning_completion_integrity()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_old_checkout boolean := false;
  v_manager boolean;
BEGIN
  -- Chamadas internas de serviço preservam seus fluxos autorizados
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    v_old_checkout := OLD.kind = 'checkout';
  END IF;

  IF NEW.kind IS DISTINCT FROM 'checkout' AND NOT v_old_checkout THEN
    RETURN NEW;
  END IF;

  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Acesso negado.' USING ERRCODE = '42501';
  END IF;

  v_manager := public.can_manage_stay_authorizations(
    v_actor, NEW.property_id
  );

  -- Mover um checkout existente exige autoridade sobre o escopo antigo
  IF v_old_checkout THEN
    v_manager := v_manager AND public.can_manage_stay_authorizations(
      v_actor, OLD.property_id
    );
  END IF;

  IF v_manager THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND v_old_checkout THEN
    -- 1. Proibido transferir a limpeza para outro imóvel ou mudar o tipo do cartão
    IF NEW.property_id IS DISTINCT FROM OLD.property_id
       OR NEW.kind IS DISTINCT FROM OLD.kind THEN
      RAISE EXCEPTION 'Sem permissão para alterar o vínculo da limpeza.'
        USING ERRCODE = '42501';
    END IF;

    -- 2. Proibido trocar ou desvincular a reserva se ela já estava gravada
    IF OLD.reservation_id IS NOT NULL AND (NEW.reservation_id IS NULL OR NEW.reservation_id <> OLD.reservation_id) THEN
      RAISE EXCEPTION 'Sem permissão para alterar o vínculo da limpeza.'
        USING ERRCODE = '42501';
    END IF;

    -- 3. Proibido trocar ou desvincular o registro do guia se ele já estava gravado
    IF OLD.log_id IS NOT NULL AND (NEW.log_id IS NULL OR NEW.log_id <> OLD.log_id) THEN
      RAISE EXCEPTION 'Sem permissão para alterar o vínculo da limpeza.'
        USING ERRCODE = '42501';
    END IF;

    -- 4. Se OLD.reservation_id era nulo, só pode associar mantendo o mesmo log_id
    IF OLD.reservation_id IS NULL AND NEW.reservation_id IS NOT NULL THEN
      IF OLD.log_id IS NULL OR NEW.log_id IS DISTINCT FROM OLD.log_id THEN
        RAISE EXCEPTION 'Sem permissão para alterar o vínculo da limpeza.'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    -- 5. Se OLD.log_id era nulo, só pode associar mantendo o mesmo reservation_id
    IF OLD.log_id IS NULL AND NEW.log_id IS NOT NULL THEN
      IF OLD.reservation_id IS NULL OR NEW.reservation_id IS DISTINCT FROM OLD.reservation_id THEN
        RAISE EXCEPTION 'Sem permissão para alterar o vínculo da limpeza.'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    -- 6. Contabilidade de limpeza já concluída é estritamente imutável para prestadores
    IF OLD.concluded_at IS NOT NULL THEN
      IF ROW(
        NEW.concluded_at, NEW.cleaning_type, NEW.cleaning_price_cents,
        NEW.cleaning_done_by, NEW.status, NEW.done_at
      ) IS DISTINCT FROM ROW(
        OLD.concluded_at, OLD.cleaning_type, OLD.cleaning_price_cents,
        OLD.cleaning_done_by, OLD.status, OLD.done_at
      ) THEN
        RAISE EXCEPTION 'Sem permissão para alterar uma limpeza concluída.'
          USING ERRCODE = '42501';
      END IF;
      RETURN NEW;
    END IF;
  END IF;

  -- 7. Primeira conclusão pelo prestador: grava carimbo atômico e autor real
  IF NEW.concluded_at IS NOT NULL THEN
    IF NEW.kind IS DISTINCT FROM 'checkout'
       OR NEW.status IS DISTINCT FROM 'done'
       OR NEW.cleaning_type IS NULL
       OR NEW.cleaning_type NOT IN ('normal', 'completa') THEN
      RAISE EXCEPTION 'Conclusão de limpeza inválida.'
        USING ERRCODE = '42501';
    END IF;

    NEW.concluded_at := statement_timestamp();
    NEW.done_at := statement_timestamp();
    NEW.cleaning_done_by := v_actor;
  END IF;

  RETURN NEW;
END;
$function$;
GRANT EXECUTE ON FUNCTION public.guard_cleaning_completion_integrity() TO anon, authenticated, service_role;
CREATE TRIGGER trg_cleaning_completion_integrity BEFORE INSERT OR UPDATE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION guard_cleaning_completion_integrity();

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
GRANT EXECUTE ON FUNCTION public.guard_cleaning_override_integrity() TO anon, authenticated, service_role;
CREATE TRIGGER trg_cleaning_override_integrity BEFORE INSERT OR UPDATE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION guard_cleaning_override_integrity();

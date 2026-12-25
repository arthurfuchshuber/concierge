-- H4.2: guarda de transições do funil em public.guest_arrival_status. NÃO APLICADA: só o titular aplica.
--
-- O servidor já recusa estes casos; o banco passa a recusar também quando a chamada vem direto de uma sessão
-- (PostgREST com o token do usuário). Regras (decisões D1 a D4 do titular, 24/12/2026; parecer do GPT, 25/12/2026):
--   1. Regressão de etapa (status 'done' -> outro; done_at ou concluded_at voltando a nulo) exige gestão do imóvel.
--   2. ENTRADA em 'no_show' (INSERT ou UPDATE) exige gestão. A saída continua em guard_no_show_mark.
--   3. DELETE de qualquer linha exige gestão (revertArrival apaga a linha do checkout por sessão).
--   4. UPDATE de property_id é negado a qualquer sessão (só o servidor muda o imóvel de uma etapa).
--   5. reservation_id e log_id devem ser do MESMO imóvel da linha. Só confere quando o vínculo é novo ou muda.
--      Linha que o usuário não enxerga NÃO é tratada como vínculo inválido (parecer do GPT); sem FOR SHARE.
-- "Gestão" = can_manage_stay_authorizations(auth.uid(), property_id): como hoje (D4), inclui qualquer admin do SaaS.
-- Não toca avanço para frente, previsão, silenciar, atribuição, preço, aprovação nem autorizações.
-- service_role, postgres e as cascatas de chave estrangeira (executam como dono da tabela) não são conferidos aqui.
--
-- Reversível: DROP TRIGGER trg_guard_funnel_transitions ON public.guest_arrival_status;
--             DROP FUNCTION public.guard_funnel_transitions();
-- Um único comando (bloco DO), no formato do pacote de aplicação (aplica = confere + registra): ou entra tudo, ou nada.
-- Papel postgres (dono das demais funções de guarda). Confere antes que as tabelas e a função de autoridade existem.

DO $h42$
BEGIN
  IF to_regclass('public.guest_arrival_status') IS NULL
     OR to_regclass('public.property_reservations') IS NULL
     OR to_regclass('public.guide_access_logs') IS NULL
     OR to_regprocedure('public.can_manage_stay_authorizations(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION 'H4.2: tabela ou função de autoridade ausente; nada alterado';
  END IF;

  EXECUTE 'SET LOCAL lock_timeout = ''5s''';

  EXECUTE $f$CREATE OR REPLACE FUNCTION public.guard_funnel_transitions()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_actor uuid := auth.uid();
  v_prop  uuid;
BEGIN
  -- Chamadas internas (service_role, postgres, cascatas) não são conferidas aqui.
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Regra 3: apagar exige gestão.
  IF TG_OP = 'DELETE' THEN
    IF v_actor IS NULL OR NOT public.can_manage_stay_authorizations(v_actor, OLD.property_id) THEN
      RAISE EXCEPTION 'Sem permissão para apagar esta etapa.' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;

  -- Regra 4: o imóvel de uma etapa não muda por sessão.
  IF TG_OP = 'UPDATE' AND NEW.property_id IS DISTINCT FROM OLD.property_id THEN
    RAISE EXCEPTION 'Sem permissão para mudar o imóvel desta etapa.' USING ERRCODE = '42501';
  END IF;

  -- Regra 1: regressão de etapa.
  IF TG_OP = 'UPDATE' AND (
       (OLD.status = 'done' AND NEW.status IS DISTINCT FROM 'done')
    OR (OLD.done_at IS NOT NULL AND NEW.done_at IS NULL)
    OR (OLD.concluded_at IS NOT NULL AND NEW.concluded_at IS NULL)
  ) THEN
    IF v_actor IS NULL OR NOT public.can_manage_stay_authorizations(v_actor, NEW.property_id) THEN
      RAISE EXCEPTION 'Sem permissão para desfazer esta etapa.' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Regra 2: entrada em não comparecimento.
  IF NEW.status = 'no_show' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'no_show') THEN
    IF v_actor IS NULL OR NOT public.can_manage_stay_authorizations(v_actor, NEW.property_id) THEN
      RAISE EXCEPTION 'Sem permissão para marcar não comparecimento.' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Regra 5: a reserva e o registro do guia devem ser do mesmo imóvel (só quando o vínculo é novo ou muda).
  IF NEW.reservation_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.reservation_id IS DISTINCT FROM OLD.reservation_id) THEN
    SELECT r.property_id INTO v_prop FROM public.property_reservations r WHERE r.id = NEW.reservation_id;
    IF v_prop IS NOT NULL AND v_prop IS DISTINCT FROM NEW.property_id THEN
      RAISE EXCEPTION 'Esta reserva não pertence a este imóvel.' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.log_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.log_id IS DISTINCT FROM OLD.log_id) THEN
    v_prop := NULL;
    SELECT l.property_id INTO v_prop FROM public.guide_access_logs l WHERE l.id = NEW.log_id;
    IF v_prop IS NOT NULL AND v_prop IS DISTINCT FROM NEW.property_id THEN
      RAISE EXCEPTION 'Este registro não pertence a este imóvel.' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$fn$$f$;

  -- Função de gatilho: ninguém precisa chamá-la; o gatilho dispara sem EXECUTE do usuário.
  EXECUTE 'REVOKE ALL ON FUNCTION public.guard_funnel_transitions() FROM PUBLIC, anon, authenticated';

  EXECUTE 'DROP TRIGGER IF EXISTS trg_guard_funnel_transitions ON public.guest_arrival_status';
  EXECUTE 'CREATE TRIGGER trg_guard_funnel_transitions BEFORE INSERT OR UPDATE OR DELETE ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.guard_funnel_transitions()';

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_guard_funnel_transitions' AND tgenabled = 'O' AND NOT tgisinternal)
     OR (SELECT prosecdef FROM pg_proc WHERE oid = 'public.guard_funnel_transitions()'::regprocedure) THEN
    RAISE EXCEPTION 'H4.2: conferência final falhou; nada alterado';
  END IF;
END
$h42$;

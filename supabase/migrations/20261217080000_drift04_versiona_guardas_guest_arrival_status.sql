-- DRIFT-04 (H4.2): versiona em supabase/migrations os três guardas de public.guest_arrival_status que JÁ EXISTEM em
-- produção sem migration nenhuma (achado da fotografia de catálogo de 17/12/2026, H4.2-DIAG-PROD):
--   guard_no_show_mark                   + trg_guard_no_show_mark             BEFORE DELETE OR UPDATE, por linha
--   guard_cleaning_completion_integrity  + trg_cleaning_completion_integrity  BEFORE INSERT OR UPDATE, por linha
--   guard_cleaning_override_integrity    + trg_cleaning_override_integrity    BEFORE INSERT OR UPDATE, por linha
-- Fonte: pg_get_functiondef de produção (md5(prosrc) abaixo, iguais nas duas leituras de 17/12).
-- Fixture: supabase/tests/db/fixtures/guest-arrival-guards-drift04.production-snapshot-2026-12-17.sql.
--
-- Nenhuma regra de negócio muda: é só o registro, no repositório, do que produção já faz.
--
-- Regras (parecer do GPT, 17/12/2026; mesmo padrão da H4.1b):
--  * Idempotente. Função ou gatilho existente NÃO é recriado: só conferido.
--  * Função: linguagem plpgsql, retorno trigger, sem argumentos, SECURITY INVOKER, search_path = public, pg_temp,
--    volátil, dono `postgres` (ou superusuário, no banco de teste; conferido também logo depois de CRIAR, então um
--    executor sem esse papel aborta tudo) e corpo IGUAL BYTE A BYTE. Qualquer diferença,
--    inclusive só de espaços, ABORTA tudo sem mudar nada.
--  * ACL de EXECUTE exatamente {PUBLIC, dono, anon, authenticated, service_role}, sem repasse (como em produção).
--    Diferente = ABORTA. (Restringir EXECUTE ou trocar para SECURITY DEFINER é decisão da H4.2, não daqui.)
--  * Gatilho: tabela, função chamada, BEFORE, por linha, eventos (tgtype), sem colunas, sem WHEN e habilitado ('O').
--    Diferente = ABORTA. Ausente = criado.
--  * Efeito esperado em produção: nenhum (comprovado em supabase/tests/db/drift04-guardas-versionados.db.test.ts).
-- Aplicação em produção só com autorização do titular.

DO $drift04$
DECLARE
  v_tabela oid := to_regclass('public.guest_arrival_status');
  f record;
  p record;
  t record;
  v_fn oid;
  v_acl text;
  v_qtd int;
BEGIN
  IF v_tabela IS NULL THEN
    RAISE EXCEPTION 'DRIFT-04: tabela public.guest_arrival_status não existe';
  END IF;

  FOR f IN
    SELECT * FROM (VALUES
    ('guard_no_show_mark', $c0$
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
$c0$, '3aea2c04f1fc747505287a23e1b8b2fe', 'trg_guard_no_show_mark', 27::smallint, 'BEFORE DELETE OR UPDATE'),
    ('guard_cleaning_completion_integrity', $c1$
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
$c1$, 'bf8519617ea43e7b59ae59aadffb0dff', 'trg_cleaning_completion_integrity', 23::smallint, 'BEFORE INSERT OR UPDATE'),
    ('guard_cleaning_override_integrity', $c2$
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
$c2$, '5c1d25f0b285661b0a70f1a5d289b28c', 'trg_cleaning_override_integrity', 23::smallint, 'BEFORE INSERT OR UPDATE')
    ) AS x(nome, corpo, md5_esperado, gatilho, tipo, evento)
  LOOP
    IF md5(f.corpo) <> f.md5_esperado THEN
      RAISE EXCEPTION 'DRIFT-04: corpo versionado de % não confere com a fotografia de produção', f.nome;
    END IF;
    v_fn := to_regprocedure(format('public.%I()', f.nome));
    IF v_fn IS NULL THEN
      EXECUTE format('CREATE FUNCTION public.%I() RETURNS trigger LANGUAGE plpgsql SET search_path TO %L, %L AS %L',
                     f.nome, 'public', 'pg_temp', f.corpo);
      EXECUTE format('GRANT EXECUTE ON FUNCTION public.%I() TO PUBLIC, anon, authenticated, service_role', f.nome);
      v_fn := to_regprocedure(format('public.%I()', f.nome));
      RAISE NOTICE 'DRIFT-04: função % criada', f.nome;
    ELSE
      SELECT l.lanname, p0.prorettype, p0.pronargs, p0.prosecdef, p0.proconfig, p0.provolatile, p0.prosrc
        INTO p
        FROM pg_proc p0
        JOIN pg_language l ON l.oid = p0.prolang
       WHERE p0.oid = v_fn;
      IF p.lanname <> 'plpgsql' OR p.prorettype <> 'trigger'::regtype OR p.pronargs <> 0
         OR p.prosecdef OR p.proconfig IS DISTINCT FROM ARRAY['search_path=public, pg_temp']::text[]
         OR p.provolatile <> 'v' THEN
        RAISE EXCEPTION 'DRIFT-04: atributos divergentes em % (lang=%, secdef=%, config=%, volatil=%); nada alterado',
          f.nome, p.lanname, p.prosecdef, p.proconfig, p.provolatile;
      END IF;
      IF p.prosrc IS DISTINCT FROM f.corpo THEN
        RAISE EXCEPTION 'DRIFT-04: corpo de % diverge da fotografia de produção (md5 atual %, esperado %); nada alterado',
          f.nome, md5(p.prosrc), f.md5_esperado;
      END IF;
    END IF;

    -- Dono conferido nos DOIS caminhos (função já existente ou recém-criada pelo executor): só postgres ou superusuário.
    SELECT r.rolname, r.rolsuper INTO p
      FROM pg_proc p0 JOIN pg_roles r ON r.oid = p0.proowner
     WHERE p0.oid = v_fn;
    IF p.rolname <> 'postgres' AND NOT p.rolsuper THEN
      RAISE EXCEPTION 'DRIFT-04: dono de % é % (esperado postgres); nada alterado', f.nome, p.rolname;
    END IF;

    SELECT string_agg(x.item, ',' ORDER BY x.item)
      INTO v_acl
      FROM (SELECT DISTINCT
                   CASE WHEN a.grantee = 0 THEN 'PUBLIC'
                        WHEN a.grantee = p0.proowner THEN '<dono>'
                        ELSE pg_get_userbyid(a.grantee) END
                   || ':' || a.privilege_type || CASE WHEN a.is_grantable THEN '+repasse' ELSE '' END AS item
              FROM pg_proc p0, aclexplode(coalesce(p0.proacl, acldefault('f', p0.proowner))) a
             WHERE p0.oid = v_fn) x;
    IF v_acl IS DISTINCT FROM '<dono>:EXECUTE,PUBLIC:EXECUTE,anon:EXECUTE,authenticated:EXECUTE,service_role:EXECUTE' THEN
      RAISE EXCEPTION 'DRIFT-04: ACL de EXECUTE de % diverge (atual %, esperado <dono>:EXECUTE,PUBLIC:EXECUTE,anon:EXECUTE,authenticated:EXECUTE,service_role:EXECUTE); nada alterado',
        f.nome, v_acl;
    END IF;

    SELECT count(*) INTO v_qtd FROM pg_trigger
     WHERE tgrelid = v_tabela AND tgname = f.gatilho AND NOT tgisinternal;
    IF v_qtd = 0 THEN
      EXECUTE format('CREATE TRIGGER %I %s ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.%I()',
                     f.gatilho, f.evento, f.nome);
      RAISE NOTICE 'DRIFT-04: gatilho % criado', f.gatilho;
    ELSE
      SELECT tgfoid, tgtype, tgattr::text AS colunas, tgqual IS NOT NULL AS tem_when, tgenabled
        INTO t
        FROM pg_trigger
       WHERE tgrelid = v_tabela AND tgname = f.gatilho AND NOT tgisinternal;
      IF t.tgfoid <> v_fn OR t.tgtype <> f.tipo OR t.colunas <> '' OR t.tem_when OR t.tgenabled <> 'O' THEN
        RAISE EXCEPTION 'DRIFT-04: gatilho % diverge (funcao=%, tipo=%, colunas=%, when=%, habilitado=%); nada alterado',
          f.gatilho, t.tgfoid::regprocedure, t.tgtype, t.colunas, t.tem_when, t.tgenabled;
      END IF;
    END IF;
  END LOOP;
END
$drift04$;

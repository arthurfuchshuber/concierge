-- H4.1 (F1-05 / DRIFT-02): versiona em supabase/migrations o gatilho de preço da limpeza que JÁ EXISTE em produção.
--
-- Fonte (H4.1b, 17/12/2026): fotografia de catálogo de PRODUÇÃO de 17/12 (H4.2-DIAG-PROD), igual a
-- drizzle/migrations/0027 + 0030 (caminho do Lovable, 08/12): função com o ramo de INSERT (md5(prosrc)
-- 894dca0005dd2f5b634e6531b57a6c3f), EXECUTE revogado de PUBLIC/anon/authenticated e DOIS gatilhos:
--   guard_cleaning_price_change  BEFORE UPDATE OF cleaning_price_cents ... FOR EACH ROW
--   guard_cleaning_price_insert  BEFORE INSERT ... FOR EACH ROW
-- Fixture: supabase/tests/db/fixtures/guard-cleaning-price-change.production-snapshot-2026-12-17.sql.
-- (A 1ª versão deste arquivo, PR #466, usava o corpo de 07/12 sem o ramo de INSERT e não tinha o gatilho de INSERT:
-- em produção ela ABORTARIA na pré-checagem sem mudar nada. Nunca foi aplicada em banco nenhum.)
--
-- Regras (parecer do GPT, 17/12/2026):
--  * Idempotente. Se a função ou um gatilho já existem, NADA é recriado: só se confere a definição.
--  * Pré-checagem de função: linguagem, retorno, argumentos, SECURITY DEFINER, search_path, volatilidade, corpo
--    e ACL de EXECUTE. Corpo igual byte a byte = convergente; QUALQUER diferença, inclusive só de espaços, ABORTA
--    sem mudar nada (parecer do GPT de 17/12 na H4.1b). A ACL de EXECUTE tem de ser exatamente {dono, service_role},
--    sem opção de repasse e sem nenhum outro papel (como em produção); diferente = ABORTA.
--  * Pré-checagem de cada gatilho: função chamada, BEFORE, por linha, evento, colunas, sem WHEN e habilitado.
--    Diferença = ABORTA.
--  * Efeito esperado em produção: nenhum (a definição existente é mantida). Comprovado pelos testes de
--    equivalência em supabase/tests/db/h4-1-gatilho-preco-versionado.db.test.ts.
--
-- Reversão: nenhuma necessária (não altera produção). Para remover só o versionamento, apagar este arquivo.

DO $h41$
DECLARE
  v_corpo CONSTANT text := $corpo$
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
$corpo$;
  v_ddl_funcao CONSTANT text :=
    'CREATE OR REPLACE FUNCTION public.guard_cleaning_price_change() RETURNS trigger LANGUAGE plpgsql '
    || 'SECURITY DEFINER SET search_path TO ''public'', ''pg_temp'' AS ' || quote_literal(v_corpo);
  v_fn oid := to_regprocedure('public.guard_cleaning_price_change()');
  v_tabela oid := to_regclass('public.guest_arrival_status');
  v_col smallint;
  p record;
  t record;
  g record;
  v_qtd int;
  v_publico text;
BEGIN
  IF v_tabela IS NULL THEN
    RAISE EXCEPTION 'H4.1: tabela public.guest_arrival_status não existe';
  END IF;
  SELECT attnum INTO v_col FROM pg_attribute
   WHERE attrelid = v_tabela AND attname = 'cleaning_price_cents' AND NOT attisdropped;
  IF v_col IS NULL THEN
    RAISE EXCEPTION 'H4.1: coluna cleaning_price_cents não existe';
  END IF;

  -- 1) Função
  IF v_fn IS NULL THEN
    EXECUTE v_ddl_funcao;
    EXECUTE 'REVOKE ALL ON FUNCTION public.guard_cleaning_price_change() FROM PUBLIC, anon, authenticated';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.guard_cleaning_price_change() TO service_role';
    v_fn := to_regprocedure('public.guard_cleaning_price_change()');
    RAISE NOTICE 'H4.1: função guard_cleaning_price_change criada';
  ELSE
    SELECT l.lanname, p0.prorettype, p0.pronargs, p0.prosecdef, p0.proconfig, p0.provolatile, p0.prosrc
      INTO p
      FROM pg_proc p0 JOIN pg_language l ON l.oid = p0.prolang
     WHERE p0.oid = v_fn;
    IF p.lanname <> 'plpgsql' OR p.prorettype <> 'trigger'::regtype OR p.pronargs <> 0
       OR NOT p.prosecdef OR p.proconfig IS DISTINCT FROM ARRAY['search_path=public, pg_temp']::text[]
       OR p.provolatile <> 'v' THEN
      RAISE EXCEPTION 'H4.1: atributos divergentes em guard_cleaning_price_change (lang=%, secdef=%, config=%, volatil=%); nada alterado',
        p.lanname, p.prosecdef, p.proconfig, p.provolatile;
    END IF;
    IF p.prosrc = v_corpo THEN
      RAISE NOTICE 'H4.1: função já convergente (corpo idêntico)';
    ELSE
      RAISE EXCEPTION 'H4.1: corpo de guard_cleaning_price_change diverge da definição versionada (md5 atual %, esperado %); nada alterado',
        md5(p.prosrc), md5(v_corpo);
    END IF;
  END IF;

  -- 1b) ACL de EXECUTE como conjunto exato: {dono, service_role}, sem repasse (produção de 17/12; drizzle 0027/0030).
  SELECT string_agg(x.item, ',' ORDER BY x.item)
    INTO v_publico
    FROM (SELECT DISTINCT
                 CASE WHEN a.grantee = 0 THEN 'PUBLIC'
                      WHEN a.grantee = p0.proowner THEN '<dono>'
                      ELSE pg_get_userbyid(a.grantee) END
                 || ':' || a.privilege_type || CASE WHEN a.is_grantable THEN '+repasse' ELSE '' END AS item
            FROM pg_proc p0, aclexplode(coalesce(p0.proacl, acldefault('f', p0.proowner))) a
           WHERE p0.oid = v_fn) x;
  IF v_publico IS DISTINCT FROM '<dono>:EXECUTE,service_role:EXECUTE' THEN
    RAISE EXCEPTION 'H4.1: ACL de EXECUTE de guard_cleaning_price_change diverge (atual %, esperado <dono>:EXECUTE,service_role:EXECUTE); nada alterado', v_publico;
  END IF;

  -- 2) Gatilhos. tgtype: ROW=1, BEFORE=2, INSERT=4, UPDATE=16.
  FOR g IN
    SELECT * FROM (VALUES
      ('guard_cleaning_price_change', 19::smallint, v_col::text,
       'CREATE TRIGGER guard_cleaning_price_change BEFORE UPDATE OF cleaning_price_cents '
       || 'ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.guard_cleaning_price_change()'),
      ('guard_cleaning_price_insert', 7::smallint, '',
       'CREATE TRIGGER guard_cleaning_price_insert BEFORE INSERT '
       || 'ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.guard_cleaning_price_change()')
    ) AS x(nome, tipo, colunas, ddl)
  LOOP
    SELECT count(*) INTO v_qtd FROM pg_trigger
     WHERE tgrelid = v_tabela AND tgname = g.nome AND NOT tgisinternal;
    IF v_qtd = 0 THEN
      EXECUTE g.ddl;
      RAISE NOTICE 'H4.1: gatilho % criado', g.nome;
    ELSE
      SELECT tgfoid, tgtype, tgattr::text AS colunas, tgqual, tgenabled
        INTO t
        FROM pg_trigger
       WHERE tgrelid = v_tabela AND tgname = g.nome AND NOT tgisinternal;
      IF t.tgfoid <> v_fn OR t.tgtype <> g.tipo OR t.colunas <> g.colunas OR t.tgqual IS NOT NULL OR t.tgenabled <> 'O' THEN
        RAISE EXCEPTION 'H4.1: gatilho % diverge (tipo=%, colunas=%, condicao=%, habilitado=%); nada alterado',
          g.nome, t.tgtype, t.colunas, (t.tgqual IS NOT NULL), t.tgenabled;
      END IF;
      RAISE NOTICE 'H4.1: gatilho % já convergente', g.nome;
    END IF;
  END LOOP;
END
$h41$;

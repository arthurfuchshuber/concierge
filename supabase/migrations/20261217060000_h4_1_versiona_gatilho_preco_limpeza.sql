-- H4.1 (F1-05 / DRIFT-02): versiona o gatilho de preço da limpeza que JÁ EXISTE em produção.
--
-- `guard_cleaning_price_change` foi criado direto em produção e nunca entrou numa migration (DRIFT-02, H1 de 07/12/2026).
-- Esta migration reproduz a definição lida em produção em 07/12/2026 (consulta Q3, pg_get_functiondef; fixture
-- supabase/tests/db/fixtures/guard-cleaning-price-change.production-snapshot-2026-12-07.sql) e o gatilho
-- BEFORE UPDATE OF cleaning_price_cents ... FOR EACH ROW (Q2).
--
-- Regras (parecer do GPT, 17/12/2026):
--  * Idempotente. Se a função ou o gatilho já existem, NADA é recriado: só se confere a definição.
--  * Pré-checagem de função: linguagem, retorno, argumentos, SECURITY DEFINER, search_path, volatilidade e corpo.
--    Corpo igual byte a byte = convergente. Corpo que só difere em espaços/quebras de linha = convergente (aviso,
--    sem alterar). Qualquer outra diferença = ABORTA sem mudar nada (nunca força convergência em silêncio).
--  * Pré-checagem do gatilho: tabela, função chamada, BEFORE, por linha, só UPDATE, só OF cleaning_price_cents,
--    sem condição WHEN e habilitado. Diferença = ABORTA.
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
$corpo$;
  v_ddl_funcao CONSTANT text :=
    'CREATE OR REPLACE FUNCTION public.guard_cleaning_price_change() RETURNS trigger LANGUAGE plpgsql '
    || 'SECURITY DEFINER SET search_path TO ''public'', ''pg_temp'' AS ' || quote_literal(v_corpo);
  v_fn oid := to_regprocedure('public.guard_cleaning_price_change()');
  v_tabela oid := to_regclass('public.guest_arrival_status');
  v_col smallint;
  p record;
  t record;
  v_qtd int;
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
    ELSIF btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g')) = btrim(regexp_replace(v_corpo, '\s+', ' ', 'g')) THEN
      RAISE NOTICE 'H4.1: função difere só em espaços; mantida como está';
    ELSE
      RAISE EXCEPTION 'H4.1: corpo de guard_cleaning_price_change diverge da definição versionada (md5 atual %, esperado %); nada alterado',
        md5(p.prosrc), md5(v_corpo);
    END IF;
  END IF;

  -- 2) Gatilho
  SELECT count(*) INTO v_qtd FROM pg_trigger
   WHERE tgrelid = v_tabela AND tgname = 'guard_cleaning_price_change' AND NOT tgisinternal;
  IF v_qtd = 0 THEN
    EXECUTE 'CREATE TRIGGER guard_cleaning_price_change BEFORE UPDATE OF cleaning_price_cents '
         || 'ON public.guest_arrival_status FOR EACH ROW EXECUTE FUNCTION public.guard_cleaning_price_change()';
    RAISE NOTICE 'H4.1: gatilho guard_cleaning_price_change criado';
  ELSE
    SELECT tgfoid, tgtype, tgattr::text AS colunas, tgqual, tgenabled
      INTO t
      FROM pg_trigger
     WHERE tgrelid = v_tabela AND tgname = 'guard_cleaning_price_change' AND NOT tgisinternal;
    -- tgtype: ROW=1, BEFORE=2, UPDATE=16 => 19 (sem INSERT/DELETE/TRUNCATE/INSTEAD)
    IF t.tgfoid <> v_fn OR t.tgtype <> 19 OR t.colunas <> v_col::text OR t.tgqual IS NOT NULL OR t.tgenabled <> 'O' THEN
      RAISE EXCEPTION 'H4.1: gatilho guard_cleaning_price_change diverge (tipo=%, colunas=%, condicao=%, habilitado=%); nada alterado',
        t.tgtype, t.colunas, (t.tgqual IS NOT NULL), t.tgenabled;
    END IF;
    RAISE NOTICE 'H4.1: gatilho já convergente';
  END IF;
END
$h41$;

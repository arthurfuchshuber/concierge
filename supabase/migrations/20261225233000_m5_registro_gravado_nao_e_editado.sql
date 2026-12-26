-- M5, parte 2: registro de auditoria gravado não pode ser editado.
--
-- O QUE MUDA: qualquer tentativa de ALTERAR uma linha já gravada em audit_logs ou ai_system_events é recusada pelo banco,
--   inclusive a feita pelo servidor. Conferido em 25/12/2026: nenhuma função do banco, rotina agendada ou parte do sistema
--   altera essas linhas hoje.
-- O QUE NÃO MUDA:
--   * gravar registros novos;
--   * apagar: a exclusão total de um cliente e a limpeza diária das leituras antigas continuam funcionando;
--   * excluir o login de uma pessoa: o banco continua retirando o autor dos registros dela, e só isso.
-- MANUTENÇÃO: no editor SQL, SET LOCAL app.audit_maintenance = 'on' na mesma transação libera a alteração.
-- DESFAZER: DROP TRIGGER audit_logs_no_update ON public.audit_logs;
--           DROP TRIGGER ai_system_events_no_update ON public.ai_system_events;
--           DROP FUNCTION public.guard_audit_no_update();
-- Não é aplicada sozinha: só o titular aplica, pelo editor SQL. Ou entra tudo, ou nada.

DO $trava$
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);

  -- 1) Confere que as duas tabelas existem.
  IF to_regclass('public.audit_logs') IS NULL OR to_regclass('public.ai_system_events') IS NULL THEN
    RAISE EXCEPTION 'Tabela de auditoria ausente; nada foi alterado';
  END IF;

  -- 2) A função que recusa a alteração.
  EXECUTE $fn$CREATE OR REPLACE FUNCTION public.guard_audit_no_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated', 'service_role')
     AND current_setting('app.audit_maintenance', true) = 'on' THEN
    RETURN NEW;
  END IF;
  -- Desvinculação feita pelo próprio banco quando o login é excluído (ON DELETE SET NULL): só zera o autor.
  IF TG_TABLE_NAME = 'audit_logs' AND pg_trigger_depth() > 1 AND to_jsonb(NEW)->'user_id' = 'null'::jsonb
     AND (to_jsonb(NEW) - 'user_id') = (to_jsonb(OLD) - 'user_id') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Registros de auditoria não podem ser alterados.' USING ERRCODE = '42501';
END;
$function$$fn$;
  REVOKE ALL ON FUNCTION public.guard_audit_no_update() FROM PUBLIC, anon, authenticated;

  -- 3) Liga a recusa nas duas tabelas (só para alteração; gravar e apagar não passam por aqui).
  DROP TRIGGER IF EXISTS audit_logs_no_update ON public.audit_logs;
  CREATE TRIGGER audit_logs_no_update BEFORE UPDATE ON public.audit_logs
    FOR EACH ROW EXECUTE FUNCTION public.guard_audit_no_update();
  DROP TRIGGER IF EXISTS ai_system_events_no_update ON public.ai_system_events;
  CREATE TRIGGER ai_system_events_no_update BEFORE UPDATE ON public.ai_system_events
    FOR EACH ROW EXECUTE FUNCTION public.guard_audit_no_update();

  -- 4) Conferência antes de terminar.
  IF (SELECT count(*) FROM pg_trigger
       WHERE tgfoid = 'public.guard_audit_no_update()'::regprocedure AND NOT tgisinternal AND tgenabled = 'O') <> 2 THEN
    RAISE EXCEPTION 'A conferência final falhou; nada foi alterado';
  END IF;
END
$trava$;

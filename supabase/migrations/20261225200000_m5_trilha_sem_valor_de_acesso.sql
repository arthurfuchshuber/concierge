-- M5, parte 1: a trilha de auditoria não guarda valor de campo de acesso.
--
-- O QUE MUDA: quando alguém cria ou exclui um registro de cadastro, a trilha continua guardando a cópia dele, mas os
--   campos de acesso (códigos, senha do wifi e instruções de entrada) aparecem como "***".
-- O QUE NÃO MUDA: quem lê a trilha, quem pode editar o cadastro, o cadastro em si e o registro de edição, que já guarda
--   só os nomes dos campos alterados. Registros já gravados não são tocados.
-- PROTEÇÃO: se a função de hoje for diferente da que foi conferida em produção em 25/12/2026, nada é alterado. No fim o
--   próprio bloco confere o resultado; se falhar, tudo é desfeito.
-- Não é aplicada sozinha: só o titular aplica, pelo editor SQL.

DO $trilha$
DECLARE
  v_atual text;
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);

  -- 1) Confere que a função de hoje é a esperada (md5 lido em produção) ou que esta mudança já foi feita.
  SELECT md5(prosrc) INTO v_atual FROM pg_proc WHERE oid = to_regprocedure('public.log_table_change()');
  IF v_atual IS NULL OR v_atual NOT IN ('cbcc11d0513c10286fca78d1a4268204', '1b620e0c594faf1694191116501521f4') THEN
    RAISE EXCEPTION 'log_table_change difere da versão conferida (md5 %); nada foi alterado', coalesce(v_atual, 'ausente');
  END IF;

  -- 2) Função nova: devolve a cópia do registro com "***" no lugar dos campos de acesso preenchidos.
  --    checkout_instructions fica legível de propósito: diz como deixar o imóvel, não como entrar.
  EXECUTE $fn1$CREATE OR REPLACE FUNCTION public.audit_without_secrets(_row jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT coalesce(jsonb_object_agg(k, CASE
    WHEN k IN ('lock_code','gate_code','pin_code','access_codes_pin','wifi_password','lock_instructions','gate_instructions','checkin_instructions')
         AND v <> 'null'::jsonb AND v <> '""'::jsonb THEN '"***"'::jsonb
    ELSE v END), '{}'::jsonb)
  FROM jsonb_each(_row) AS e(k, v)
$function$$fn1$;
  REVOKE ALL ON FUNCTION public.audit_without_secrets(jsonb) FROM PUBLIC, anon, authenticated;

  -- 3) Função da trilha: igual à de hoje, só que a cópia passa pela função acima ao criar e ao excluir.
  EXECUTE $fn2$CREATE OR REPLACE FUNCTION public.log_table_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  acting_user uuid := auth.uid();
  acting_email text;
  entity text := TG_TABLE_NAME;
  entity_id_v text;
  action_v text;
  meta jsonb := '{}'::jsonb;
BEGIN
  IF acting_user IS NULL THEN
    -- ignore service_role / system actions (logged explicitly via app helper)
    RETURN COALESCE(NEW, OLD);
  END IF;

  BEGIN
    SELECT email INTO acting_email FROM auth.users WHERE id = acting_user;
  EXCEPTION WHEN OTHERS THEN
    acting_email := NULL;
  END;

  IF TG_OP = 'INSERT' THEN
    action_v := entity || '.create';
    BEGIN entity_id_v := (to_jsonb(NEW)->>'id'); EXCEPTION WHEN OTHERS THEN entity_id_v := NULL; END;
    meta := jsonb_build_object('new', public.audit_without_secrets(to_jsonb(NEW)));
  ELSIF TG_OP = 'UPDATE' THEN
    action_v := entity || '.update';
    BEGIN entity_id_v := (to_jsonb(NEW)->>'id'); EXCEPTION WHEN OTHERS THEN entity_id_v := NULL; END;
    meta := jsonb_build_object('changed_keys', (
      SELECT jsonb_agg(key) FROM jsonb_each(to_jsonb(NEW))
      WHERE to_jsonb(NEW)->key IS DISTINCT FROM to_jsonb(OLD)->key
    ));
  ELSIF TG_OP = 'DELETE' THEN
    action_v := entity || '.delete';
    BEGIN entity_id_v := (to_jsonb(OLD)->>'id'); EXCEPTION WHEN OTHERS THEN entity_id_v := NULL; END;
    meta := jsonb_build_object('old', public.audit_without_secrets(to_jsonb(OLD)));
  END IF;

  INSERT INTO public.audit_logs (user_id, user_email, action, entity_type, entity_id, metadata)
  VALUES (acting_user, acting_email, action_v, entity, entity_id_v, meta);

  RETURN COALESCE(NEW, OLD);
END;
$function$$fn2$;

  -- 4) Conferência antes de terminar.
  IF public.audit_without_secrets('{"lock_code":"x","name":"Casa","gate_code":null}'::jsonb)
       <> '{"lock_code":"***","name":"Casa","gate_code":null}'::jsonb
     OR (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.log_table_change()'::regprocedure) <> '1b620e0c594faf1694191116501521f4' THEN
    RAISE EXCEPTION 'A conferência final falhou; nada foi alterado';
  END IF;
END
$trilha$;

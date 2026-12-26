-- M5, parte 3: quem lê a trilha de ações direto no banco.
-- Decisão do titular em 26/12/2026: só titular, co-titular ativo e administrador.
--
-- O QUE MUDA: os demais membros ativos da conta (operadores) deixam de ler ai_system_events direto no banco.
-- O QUE NÃO MUDA: as telas (elas leem pelo servidor), a gravação de eventos e a trilha dos cadastros (audit_logs),
--   que já é lida só pelo administrador. É a mesma regra já usada no registro de atividade da equipe.
-- DESFAZER:
--   ALTER POLICY "Tenant reads own system events" ON public.ai_system_events USING (
--     has_role(auth.uid(), 'admin'::app_role) OR tenant_id = auth.uid()
--     OR (tenant_id IS NOT NULL AND is_account_member(auth.uid(), tenant_id)));
-- Não é aplicada sozinha: só o titular aplica, pelo editor SQL. Ou entra tudo, ou nada.

DO $trava$
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);

  -- 1) Confere que a única regra de leitura é a conhecida. Se houver outra, para sem mudar nada.
  IF (SELECT count(*) FROM pg_policies
       WHERE schemaname = 'public' AND tablename = 'ai_system_events' AND cmd IN ('SELECT', 'ALL')) <> 1
     OR NOT EXISTS (SELECT 1 FROM pg_policies
       WHERE schemaname = 'public' AND tablename = 'ai_system_events' AND cmd = 'SELECT'
         AND policyname = 'Tenant reads own system events' AND roles = '{authenticated}') THEN
    RAISE EXCEPTION 'As regras de leitura da trilha não são as esperadas; nada foi alterado';
  END IF;

  -- 2) Troca só a condição de leitura.
  ALTER POLICY "Tenant reads own system events" ON public.ai_system_events
    USING (
      tenant_id = (SELECT auth.uid())
      OR (SELECT public.has_role(auth.uid(), 'admin'::public.app_role))
      OR EXISTS (
        SELECT 1 FROM public.account_members m
         WHERE m.owner_id = ai_system_events.tenant_id
           AND m.member_user_id = (SELECT auth.uid())
           AND m.role = 'owner' AND m.status = 'active'
      )
    );

  -- 3) Conferência antes de terminar.
  IF NOT EXISTS (SELECT 1 FROM pg_policies
       WHERE schemaname = 'public' AND tablename = 'ai_system_events' AND policyname = 'Tenant reads own system events'
         AND qual LIKE '%account_members%' AND qual NOT LIKE '%is_account_member(%') THEN
    RAISE EXCEPTION 'A conferência final falhou; nada foi alterado';
  END IF;
END
$trava$;

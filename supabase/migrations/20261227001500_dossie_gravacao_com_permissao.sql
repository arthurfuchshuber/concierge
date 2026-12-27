-- DOSSIÊ: a gravação direta nas linhas próprias passa a exigir a permissão de editar imóveis.
-- Decisão do titular em 26/12/2026: edita o Dossiê quem tem a permissão de editar imóveis ("Editar biblioteca").
--
-- O QUE MUDA: hoje qualquer pessoa ativa da conta que enxerga o imóvel consegue gravar direto na tabela das linhas
--   próprias (property_playbook_entries). Depois disto, criar, alterar e excluir exige a permissão.
-- O QUE NÃO MUDA: quem lê continua lendo; titular, co-titular e administrador da conta continuam gravando; o servidor
--   (IA, sincronização do anúncio e localização) não passa por esta regra. Nenhum dado é alterado.
-- ORDEM: pode ser aplicado antes ou depois de publicar a versão nova do sistema.
-- DESFAZER (volta exatamente à regra de hoje):
--   DROP POLICY property_playbook_entries_read ON public.property_playbook_entries;
--   DROP POLICY property_playbook_entries_insert ON public.property_playbook_entries;
--   DROP POLICY property_playbook_entries_update ON public.property_playbook_entries;
--   DROP POLICY property_playbook_entries_delete ON public.property_playbook_entries;
--   CREATE POLICY property_playbook_entries_access ON public.property_playbook_entries FOR ALL
--     USING (public.user_can_access_property(auth.uid(), property_id))
--     WITH CHECK (public.user_can_access_property(auth.uid(), property_id));
-- Não é aplicado sozinho: só o titular aplica, pelo editor SQL. Ou entra tudo, ou nada.

DO $dossie$
DECLARE
  -- Enxergar o imóvel E poder editá-lo: administrador, ou permissão na conta DONA (o titular sempre passa).
  v_pode CONSTANT text := $regra$
    public.user_can_access_property((SELECT auth.uid()), property_id)
    AND (
      (SELECT public.has_role(auth.uid(), 'admin'::public.app_role))
      OR EXISTS (
        SELECT 1 FROM public.properties p
         WHERE p.id = property_playbook_entries.property_id
           AND public.has_member_permission((SELECT auth.uid()), p.owner_id, 'library_edit'::public.member_permission)
      )
    )$regra$;
BEGIN
  -- Se a tabela estiver em uso, desiste em 5 segundos sem mudar nada; basta rodar de novo.
  PERFORM set_config('lock_timeout', '5s', true);

  -- 1) Confere que a única regra da tabela é a conhecida. Se não for, para sem mudar nada.
  IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'property_playbook_entries') <> 1
     OR NOT EXISTS (
       SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'property_playbook_entries'
          AND policyname = 'property_playbook_entries_access' AND cmd = 'ALL'
          AND qual = 'user_can_access_property(auth.uid(), property_id)'
          AND with_check = 'user_can_access_property(auth.uid(), property_id)')
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.property_playbook_entries'::regclass) THEN
    RAISE EXCEPTION 'As regras da tabela do Dossiê não são as esperadas; nada foi alterado';
  END IF;

  -- 2) Troca a regra única por uma de leitura (igual à de hoje) e três de gravação.
  DROP POLICY property_playbook_entries_access ON public.property_playbook_entries;
  CREATE POLICY property_playbook_entries_read ON public.property_playbook_entries
    FOR SELECT USING (public.user_can_access_property(auth.uid(), property_id));
  EXECUTE format('CREATE POLICY property_playbook_entries_insert ON public.property_playbook_entries
    FOR INSERT TO authenticated WITH CHECK (%s)', v_pode);
  EXECUTE format('CREATE POLICY property_playbook_entries_update ON public.property_playbook_entries
    FOR UPDATE TO authenticated USING (%1$s) WITH CHECK (%1$s)', v_pode);
  EXECUTE format('CREATE POLICY property_playbook_entries_delete ON public.property_playbook_entries
    FOR DELETE TO authenticated USING (%s)', v_pode);

  -- 3) Conferência antes de terminar.
  IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'property_playbook_entries') <> 4
     OR (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'property_playbook_entries'
          AND cmd IN ('INSERT', 'UPDATE', 'DELETE')
          AND coalesce(qual, with_check) LIKE '%library_edit%') <> 3 THEN
    RAISE EXCEPTION 'A conferência final falhou; nada foi alterado';
  END IF;
END
$dossie$;

-- H2 (07/12/2026) — escrita no financeiro do proprietário exige `clients_manage` também no banco.
--
-- Gaps fechados (caracterizados na H1, PR #292):
--   F3-05  owner_ledger_entries: qualquer membro ativo criava, marcava como pago e apagava lançamentos via PostgREST.
--   F4-01  owner_loose_documents: qualquer membro ativo registrava, alterava e apagava documentos avulsos via PostgREST.
--
-- O que muda: a política única FOR ALL de cada tabela vira quatro (SELECT / INSERT / UPDATE / DELETE).
--   * SELECT: IDÊNTICA à de antes (titular OU membro ativo). Leitura não é ampliada nem reduzida (F4-02 segue
--     pendente de decisão do titular).
--   * INSERT / UPDATE / DELETE: `public.can_write_owner_finance(account_owner_id)`:
--       - titular da conta (autoridade implícita), OU
--       - membro ativo com `clients_manage` concedida (`has_member_permission`: sem linha = negado), OU
--       - administrador SaaS que também é membro ativo da conta (o mesmo alcance que o admin já tinha pela política
--         antiga; admin que não é membro continua sem escrita direta, como antes).
--   * service_role continua com BYPASSRLS: processos internos não mudam.
--   * anon perde qualquer privilégio nas duas tabelas; authenticated perde TRUNCATE/REFERENCES/TRIGGER
--     (TRUNCATE não passa pela RLS). Nenhum código usa esses privilégios.
--
-- Não muda: colunas, dados, gatilho owner_ledger_touch, publicação de tempo real, bucket `owner-documents`
-- (privado, sem política para authenticated: só o servidor grava, com a mesma regra) e nenhuma permissão de membro.
-- Idempotente: pode ser reaplicada.

CREATE OR REPLACE FUNCTION public.can_write_owner_finance(_account_owner_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT auth.uid() IS NOT NULL
     AND _account_owner_id IS NOT NULL
     AND (
          _account_owner_id = auth.uid()
       OR public.has_member_permission(auth.uid(), _account_owner_id, 'clients_manage'::public.member_permission)
       OR (public.has_role(auth.uid(), 'admin'::public.app_role)
           AND public.is_account_member(auth.uid(), _account_owner_id))
     );
$$;
REVOKE ALL ON FUNCTION public.can_write_owner_finance(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_write_owner_finance(uuid) TO authenticated, service_role;

-- ------------------------------ livro-caixa ------------------------------
DROP POLICY IF EXISTS "Account can manage ledger" ON public.owner_ledger_entries;
DROP POLICY IF EXISTS "Account reads ledger" ON public.owner_ledger_entries;
DROP POLICY IF EXISTS "Clients managers insert ledger" ON public.owner_ledger_entries;
DROP POLICY IF EXISTS "Clients managers update ledger" ON public.owner_ledger_entries;
DROP POLICY IF EXISTS "Clients managers delete ledger" ON public.owner_ledger_entries;

CREATE POLICY "Account reads ledger" ON public.owner_ledger_entries
  FOR SELECT TO authenticated
  USING (account_owner_id = auth.uid() OR public.is_account_member(auth.uid(), account_owner_id));
CREATE POLICY "Clients managers insert ledger" ON public.owner_ledger_entries
  FOR INSERT TO authenticated
  WITH CHECK (public.can_write_owner_finance(account_owner_id));
CREATE POLICY "Clients managers update ledger" ON public.owner_ledger_entries
  FOR UPDATE TO authenticated
  USING (public.can_write_owner_finance(account_owner_id))
  WITH CHECK (public.can_write_owner_finance(account_owner_id));
CREATE POLICY "Clients managers delete ledger" ON public.owner_ledger_entries
  FOR DELETE TO authenticated
  USING (public.can_write_owner_finance(account_owner_id));

REVOKE ALL ON public.owner_ledger_entries FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.owner_ledger_entries FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.owner_ledger_entries TO authenticated;
GRANT ALL ON public.owner_ledger_entries TO service_role;

-- --------------------------- documentos avulsos ---------------------------
DROP POLICY IF EXISTS "Account can manage loose docs" ON public.owner_loose_documents;
DROP POLICY IF EXISTS "Account reads loose docs" ON public.owner_loose_documents;
DROP POLICY IF EXISTS "Clients managers insert loose docs" ON public.owner_loose_documents;
DROP POLICY IF EXISTS "Clients managers update loose docs" ON public.owner_loose_documents;
DROP POLICY IF EXISTS "Clients managers delete loose docs" ON public.owner_loose_documents;

CREATE POLICY "Account reads loose docs" ON public.owner_loose_documents
  FOR SELECT TO authenticated
  USING (account_owner_id = auth.uid() OR public.is_account_member(auth.uid(), account_owner_id));
CREATE POLICY "Clients managers insert loose docs" ON public.owner_loose_documents
  FOR INSERT TO authenticated
  WITH CHECK (public.can_write_owner_finance(account_owner_id));
CREATE POLICY "Clients managers update loose docs" ON public.owner_loose_documents
  FOR UPDATE TO authenticated
  USING (public.can_write_owner_finance(account_owner_id))
  WITH CHECK (public.can_write_owner_finance(account_owner_id));
CREATE POLICY "Clients managers delete loose docs" ON public.owner_loose_documents
  FOR DELETE TO authenticated
  USING (public.can_write_owner_finance(account_owner_id));

REVOKE ALL ON public.owner_loose_documents FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.owner_loose_documents FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.owner_loose_documents TO authenticated;
GRANT ALL ON public.owner_loose_documents TO service_role;

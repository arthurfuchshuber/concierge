-- =====================================================================================================
-- LADO DO GESTOR POR PERFIL DO AIRBNB (19/12/2026, decisão do titular)
-- =====================================================================================================
-- Ninguém digita percentual de gestão. A taxa de gestão de cada reserva sai da divisão REAL que o Airbnb fez entre
-- anfitrião e coanfitrião (`property_reservations.cohost_payout`). O que o Airbnb não informa é de que lado da divisão
-- está o gestor. O código DEDUZ esse lado por perfil do Airbnb (`airbnb_accounts`) e já conta tudo pela dedução, marcado
-- como "estimativa aguardando confirmação". Esta tabela guarda só a CONFIRMAÇÃO humana (ou a troca) do lado:
--   * uma linha por ato (confirmou / trocou), nunca editada nem apagada (histórico de quem, quando, de/para);
--   * o lado vigente de um perfil = a linha mais recente daquele perfil;
--   * sem linha = vale a dedução, sempre como estimativa.
--
-- Quem grava: titular da conta, membro ativo com `clients_manage` ou admin SaaS membro da conta (a MESMA regra das
-- escritas do financeiro do proprietário, `can_write_owner_finance`, migration 20261207180000). Leitura: titular ou
-- qualquer membro ativo da conta (mesma regra de leitura do livro-caixa).
--
-- Não muda nada já existente: nenhuma coluna, nenhum dado de reserva, nenhuma política de outra tabela. Não há
-- reparo retroativo de dados porque nada é gravado em reservas: o cálculo é feito na leitura, a partir dos
-- pagamentos já registrados. Idempotente: pode ser reaplicada.
-- =====================================================================================================

-- 1) Tabela -------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.manager_side_events (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  account_owner_id  uuid        NOT NULL,
  airbnb_account_id uuid        NOT NULL REFERENCES public.airbnb_accounts(id) ON DELETE RESTRICT,
  -- lado do gestor que a pessoa confirmou: 'host' = gestor é o anfitrião; 'cohost' = gestor é o coanfitrião
  side              text        NOT NULL CHECK (side IN ('host', 'cohost')),
  -- o que o sistema tinha deduzido no momento (null = não havia dedução)
  deduced_side      text        NULL     CHECK (deduced_side IS NULL OR deduced_side IN ('host', 'cohost')),
  -- 'confirmou' = aceitou a dedução; 'trocou' = escolheu o lado oposto ao deduzido ou ao confirmado antes
  action            text        NOT NULL CHECK (action IN ('confirmou', 'trocou')),
  actor_id          uuid        NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.manager_side_events IS
  'Confirmação humana do lado do gestor (anfitrião/coanfitrião) por perfil do Airbnb. Só acréscimo. Lado vigente = linha mais recente do perfil.';

CREATE INDEX IF NOT EXISTS manager_side_events_profile_idx
  ON public.manager_side_events (airbnb_account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS manager_side_events_account_idx
  ON public.manager_side_events (account_owner_id);

-- 2) Coerência: o perfil tem de ser da MESMA conta e quem grava é sempre o usuário da sessão ----------------
CREATE OR REPLACE FUNCTION public.manager_side_events_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'manager_side_events é só de acréscimo: confirmações não são editadas nem apagadas'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.airbnb_accounts a
    WHERE a.id = NEW.airbnb_account_id AND a.owner_id = NEW.account_owner_id
  ) THEN
    RAISE EXCEPTION 'perfil do Airbnb não pertence a esta conta' USING ERRCODE = 'check_violation';
  END IF;
  -- sessão de usuário: o autor é sempre quem está logado (service_role não tem auth.uid() e passa)
  IF auth.uid() IS NOT NULL AND NEW.actor_id <> auth.uid() THEN
    RAISE EXCEPTION 'autor da confirmação diferente do usuário da sessão' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_manager_side_events_guard ON public.manager_side_events;
CREATE TRIGGER trg_manager_side_events_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.manager_side_events
  FOR EACH ROW EXECUTE FUNCTION public.manager_side_events_guard();

-- TRUNCATE não passa por gatilho de linha: bloqueado à parte
CREATE OR REPLACE FUNCTION public.manager_side_events_no_truncate()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  RAISE EXCEPTION 'manager_side_events é só de acréscimo' USING ERRCODE = 'insufficient_privilege';
END;
$$;
DROP TRIGGER IF EXISTS trg_manager_side_events_no_truncate ON public.manager_side_events;
CREATE TRIGGER trg_manager_side_events_no_truncate
  BEFORE TRUNCATE ON public.manager_side_events
  FOR EACH STATEMENT EXECUTE FUNCTION public.manager_side_events_no_truncate();

-- 3) RLS -----------------------------------------------------------------------------------------------
ALTER TABLE public.manager_side_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Account reads manager side" ON public.manager_side_events;
CREATE POLICY "Account reads manager side" ON public.manager_side_events
  FOR SELECT TO authenticated
  USING (account_owner_id = auth.uid() OR public.is_account_member(auth.uid(), account_owner_id));

DROP POLICY IF EXISTS "Finance writers confirm manager side" ON public.manager_side_events;
CREATE POLICY "Finance writers confirm manager side" ON public.manager_side_events
  FOR INSERT TO authenticated
  WITH CHECK (public.can_write_owner_finance(account_owner_id) AND actor_id = auth.uid());

-- sem política de UPDATE/DELETE: negado pela RLS e pelo gatilho
DROP POLICY IF EXISTS "service_role_manage_all" ON public.manager_side_events;
CREATE POLICY "service_role_manage_all" ON public.manager_side_events
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON public.manager_side_events FROM PUBLIC, anon;
REVOKE ALL ON public.manager_side_events FROM authenticated;
GRANT SELECT, INSERT ON public.manager_side_events TO authenticated;
GRANT ALL ON public.manager_side_events TO service_role;

REVOKE ALL ON FUNCTION public.manager_side_events_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.manager_side_events_no_truncate() FROM PUBLIC, anon, authenticated;

-- 4) Tempo real: a confirmação aparece na hora para os outros usuários da conta ---------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'manager_side_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.manager_side_events;
  END IF;
END $$;

-- Fase 49 (17/12/2026) — lov_finding_02f3ee5a5d4ce82f / lov_finding_8eab913976b3c4f8.
--
-- Problema: as políticas "Owners manage their members" (account_members) e "Owners manage invites"
-- (account_member_invites) deixam o TITULAR inserir linhas direto pela API do banco (PostgREST), sem passar pela
-- conferência de assinatura que a tela faz (`resolveUserPlan` em inviteTeamMember: "Convidar atendentes requer uma
-- assinatura ativa.").
--
-- Correção: gatilho BEFORE INSERT nas duas tabelas. Só recusa quando TODAS as condições valem:
--   1. a chamada vem de uma sessão de usuário (`auth.role() = 'authenticated'`): o servidor (service_role), o editor
--      SQL e as migrations não são afetados;
--   2. quem insere é o próprio titular da linha (`auth.uid() = NEW.owner_id`): é o caminho que a política abre.
--      O aceite de convite (`accept_my_account_invite`, SECURITY DEFINER) roda com o uid do CONVIDADO e não é afetado;
--   3. a conta NÃO tem assinatura que libere acesso pela MESMA regra do app (`grantFrom` em
--      src/lib/plan-guard.server.ts), em qualquer ambiente (o banco não sabe qual chave da Stripe está em uso; assim
--      o gatilho nunca é mais rígido que a tela):
--        - active / past_due com período vigente (ou sem fim);
--        - trialing com teste vigente (trial_ends_at, ou created_at + 7 dias) e período vigente;
--        - canceled com período ainda vigente.
--
-- Quem é afetado (mapeado em 17/12): a tela de convite (inviteTeamMember, cliente do usuário) já exige a mesma
-- assinatura antes de inserir, então quem convida hoje continua convidando. A central de permissões e o reenvio
-- usam o cliente do servidor (service_role). Nenhuma função do banco além do aceite insere nessas tabelas.
-- O nome das tabelas do pedido original (account_subscriptions, account_companies.plan_status) não existe no banco:
-- a assinatura vive em public.subscriptions (user_id = titular), e não há isenção fora dela (liberação manual do
-- admin também é uma linha de subscriptions, is_manual = true).
--
-- Reversão: DROP TRIGGER trg_guard_account_members_plan ON public.account_members;
--           DROP TRIGGER trg_guard_account_invites_plan ON public.account_member_invites;
--           DROP FUNCTION public.guard_account_membership_plan();

CREATE OR REPLACE FUNCTION public.guard_account_membership_plan()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF COALESCE((SELECT auth.role()), '') = 'authenticated'
     AND (SELECT auth.uid()) = NEW.owner_id
     AND NOT EXISTS (
       SELECT 1
       FROM public.subscriptions s
       WHERE s.user_id = NEW.owner_id
         AND (
           (s.status IN ('active', 'past_due')
             AND (s.current_period_end IS NULL OR s.current_period_end > now()))
           OR (s.status = 'trialing'
             AND COALESCE(s.trial_ends_at, s.created_at + interval '7 days') > now()
             AND (s.current_period_end IS NULL OR s.current_period_end > now()))
           OR (s.status = 'canceled' AND s.current_period_end > now())
         )
     ) THEN
    RAISE EXCEPTION 'Convidar atendentes requer uma assinatura ativa.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_account_membership_plan() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_account_members_plan ON public.account_members;
CREATE TRIGGER trg_guard_account_members_plan
  BEFORE INSERT ON public.account_members
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_account_membership_plan();

DROP TRIGGER IF EXISTS trg_guard_account_invites_plan ON public.account_member_invites;
CREATE TRIGGER trg_guard_account_invites_plan
  BEFORE INSERT ON public.account_member_invites
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_account_membership_plan();

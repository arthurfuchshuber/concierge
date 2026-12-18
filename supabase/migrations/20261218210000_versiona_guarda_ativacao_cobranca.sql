-- Versiona em supabase/migrations o guarda da ativação de cobrança que JÁ EXISTE em produção sem migration
-- (achado da auditoria da jornada, 18/12/2026):
--   public.guard_properties_billing_activation() + trg_guard_properties_billing_activation
--   BEFORE UPDATE OF activated_at ON public.properties, por linha.
-- O guarda impede que o próprio usuário (papel authenticated, direto pela API) ligue, troque ou desligue
-- `activated_at`. O sistema ativa pelo servidor (service_role) e não é afetado.
--
-- Nenhuma regra de negócio muda: é só o registro, no repositório, do que produção já faz.
-- Idempotente:
--  * Função existente: só conferida (corpo igual byte a byte, md5 4a47dfcd44414f31b67feb01f727b3b2 lido em produção
--    em 18/12). Diferente = ABORTA sem mudar nada. Ausente (banco novo) = criada igual a produção.
--  * Gatilho existente: mantido. Ausente = criado.
-- Aplicação em produção só com autorização do titular.

DO $guarda$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc
    WHERE proname = 'guard_properties_billing_activation' AND pronamespace = 'public'::regnamespace
  ) THEN
    IF (SELECT md5(prosrc) FROM pg_proc
        WHERE proname = 'guard_properties_billing_activation' AND pronamespace = 'public'::regnamespace)
       <> '4a47dfcd44414f31b67feb01f727b3b2' THEN
      RAISE EXCEPTION 'guard_properties_billing_activation em produção difere da versão registrada; nada foi alterado';
    END IF;
  ELSE
    EXECUTE $fn$CREATE FUNCTION public.guard_properties_billing_activation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $body$
BEGIN
  -- Se for chamado por usuário autenticado direto via API e tentar desativar ou adulterar activated_at
  IF COALESCE((SELECT auth.role()), '') = 'authenticated' THEN
    IF (OLD.activated_at IS NOT NULL AND NEW.activated_at IS NULL) OR 
       (OLD.activated_at IS DISTINCT FROM NEW.activated_at AND NEW.activated_at IS NOT NULL) THEN
      RAISE EXCEPTION 'Alterações no status de ativação para faturamento são restritas ao sistema.' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$body$$fn$;
    REVOKE ALL ON FUNCTION public.guard_properties_billing_activation() FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.guard_properties_billing_activation() TO service_role;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_guard_properties_billing_activation' AND tgrelid = 'public.properties'::regclass
  ) THEN
    CREATE TRIGGER trg_guard_properties_billing_activation
      BEFORE UPDATE OF activated_at ON public.properties
      FOR EACH ROW EXECUTE FUNCTION public.guard_properties_billing_activation();
  END IF;
END
$guarda$;

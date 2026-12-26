-- =====================================================================================================
-- Trava da conexão com o BTG gravada direto pelo painel (26/12/2026)
--
-- Registra no repositório a função e o gatilho que já existem no banco, com o mesmo conteúdo.
-- Em produção não precisa rodar: o titular já aplicou. Num banco novo, cria a trava.
--
-- O QUE FAZ: usuário logado não cria nem altera a linha do BTG em host_integration_credentials; ela só é gravada pelo
--            servidor, no fluxo de autorização do banco.
-- O QUE NÃO MUDA: ClickSign, Asaas e demais integrações; gravações do servidor (service_role); leitura e exclusão.
-- Pode rodar de novo e não altera nenhum dado.
--
-- DESFAZER:
--   drop trigger if exists trg_guard_btg_credentials_direct_write on public.host_integration_credentials;
--   drop function if exists public.guard_btg_credentials_direct_write();
--
-- Conferência (só leitura). Esperado: O
--   select tgenabled from pg_trigger where tgname = 'trg_guard_btg_credentials_direct_write';
-- =====================================================================================================

CREATE OR REPLACE FUNCTION public.guard_btg_credentials_direct_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  -- Chamadas do servidor não são conferidas.
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF NEW.provider = 'btg' OR (TG_OP = 'UPDATE' AND OLD.provider = 'btg') THEN
    RAISE EXCEPTION 'A conexão com o banco só é alterada pelo fluxo de autorização.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_btg_credentials_direct_write
  ON public.host_integration_credentials;

CREATE TRIGGER trg_guard_btg_credentials_direct_write
  BEFORE INSERT OR UPDATE ON public.host_integration_credentials
  FOR EACH ROW EXECUTE FUNCTION public.guard_btg_credentials_direct_write();

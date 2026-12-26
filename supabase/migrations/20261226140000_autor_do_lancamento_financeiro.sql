-- =====================================================================================================
-- Autor do lançamento financeiro (26/12/2026)
--
-- O QUE MUDA: em owner_ledger_entries, quem está logado é sempre gravado como autor ao criar o lançamento, e o autor e a
--             conta de um lançamento não mudam mais depois de criado.
-- O QUE NÃO MUDA: quem pode criar, editar, marcar como pago ou excluir continua igual; os campos do lançamento seguem
--                 editáveis; as rotinas do servidor (service_role) não passam por esta trava.
-- Pode rodar de novo e não altera nenhum lançamento existente.
--
-- DESFAZER:
--   drop trigger if exists trg_guard_owner_ledger_authorship on public.owner_ledger_entries;
--   drop function if exists public.guard_owner_ledger_authorship();
--
-- Conferência (só leitura). Esperado: O
--   select tgenabled from pg_trigger where tgname = 'trg_guard_owner_ledger_authorship';
-- =====================================================================================================

CREATE OR REPLACE FUNCTION public.guard_owner_ledger_authorship()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  -- Rotinas internas (service_role, postgres) não são conferidas aqui.
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- O autor é sempre quem está logado, independentemente do valor enviado.
    NEW.created_by := auth.uid();
    RETURN NEW;
  END IF;

  -- Na edição, autor e conta do lançamento nunca mudam.
  IF NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.account_owner_id IS DISTINCT FROM OLD.account_owner_id THEN
    RAISE EXCEPTION 'O autor e a conta do lançamento não podem ser alterados.' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_owner_ledger_authorship ON public.owner_ledger_entries;
CREATE TRIGGER trg_guard_owner_ledger_authorship
BEFORE INSERT OR UPDATE ON public.owner_ledger_entries
FOR EACH ROW EXECUTE FUNCTION public.guard_owner_ledger_authorship();

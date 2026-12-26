-- =====================================================================================================
-- Autor do lançamento financeiro (26/12/2026)
--
-- O QUE MUDA: em owner_ledger_entries, quem está logado é sempre gravado como autor ao criar o lançamento, e o autor e a
--             conta de um lançamento não mudam mais depois de criado.
--             Também: a data de pagamento (paid_at) é sempre a hora do servidor, igual ao que a tela já faz (a tela
--             nunca enviou data própria). Esta linha foi acrescentada em 26/12 para o arquivo igualar o que está no banco.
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
    -- Lançamento que nasce pago: a data é a do servidor, nunca a enviada.
    IF NEW.paid_at IS NOT NULL THEN
      NEW.paid_at := now();
    END IF;
    RETURN NEW;
  END IF;

  -- Na edição, autor e conta do lançamento nunca mudam.
  IF NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.account_owner_id IS DISTINCT FROM OLD.account_owner_id THEN
    RAISE EXCEPTION 'O autor e a conta do lançamento não podem ser alterados.' USING ERRCODE = '42501';
  END IF;

  -- Data de pagamento: marcar como pago grava a hora do servidor; um lançamento já pago
  -- mantém a data original; desmarcar (NULL) continua permitido.
  IF NEW.paid_at IS NOT NULL THEN
    IF OLD.paid_at IS NULL THEN
      NEW.paid_at := now();
    ELSE
      NEW.paid_at := OLD.paid_at;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_owner_ledger_authorship ON public.owner_ledger_entries;
CREATE TRIGGER trg_guard_owner_ledger_authorship
BEFORE INSERT OR UPDATE ON public.owner_ledger_entries
FOR EACH ROW EXECUTE FUNCTION public.guard_owner_ledger_authorship();

-- =====================================================================================================
-- Autoria no financeiro do proprietário: data de pagamento e documentos avulsos (26/12/2026)
--
-- Registra no repositório o que já existe no banco, com o mesmo conteúdo. Em produção não precisa rodar: o titular já
-- aplicou. Num banco novo, cria as travas. Completa a 20261226140000.
--
-- O QUE FAZ: ao marcar um lançamento como pago, a data gravada é a do servidor; um lançamento já pago mantém a data
--            original; desmarcar continua permitido. Em documentos avulsos, o autor é quem está logado e não muda depois.
-- O QUE NÃO MUDA: quem pode criar, editar, marcar como pago ou excluir; as rotinas do servidor (service_role), que
--                 continuam gravando a data real do pagamento.
-- Pode rodar de novo e não altera nenhum dado existente.
-- =====================================================================================================

-- 1) LANÇAMENTOS: além do autor (já travado), a data de pagamento passa a ser sempre a do servidor.
CREATE OR REPLACE FUNCTION public.guard_owner_ledger_authorship()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$;

-- 2) DOCUMENTOS AVULSOS: o autor é sempre quem está logado e não muda depois.
CREATE OR REPLACE FUNCTION public.guard_owner_loose_document_authorship()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  -- Rotinas internas (service_role, postgres) não são conferidas aqui.
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.created_by := auth.uid();
    RETURN NEW;
  END IF;

  IF NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.account_owner_id IS DISTINCT FROM OLD.account_owner_id THEN
    RAISE EXCEPTION 'O autor e a conta do documento não podem ser alterados.' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_owner_loose_document_authorship ON public.owner_loose_documents;
CREATE TRIGGER trg_guard_owner_loose_document_authorship
  BEFORE INSERT OR UPDATE ON public.owner_loose_documents
  FOR EACH ROW EXECUTE FUNCTION public.guard_owner_loose_document_authorship();

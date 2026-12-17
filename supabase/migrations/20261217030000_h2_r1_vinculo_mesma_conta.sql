-- H2-R1 (17/12/2026) — a ficha e o imóvel de um lançamento/documento do financeiro do proprietário pertencem à
-- MESMA conta da linha, garantido pelo banco.
--
-- Gap (PR #294, seção 7, R1): as FKs simples conferiam só a existência da ficha/imóvel. Um gestor autorizado da
-- conta A podia, via PostgREST, gravar em A uma linha apontando para a ficha ou o imóvel da conta B (sabendo o
-- UUID). Efeitos: cascata entre contas (B apagar a própria ficha apagava linhas de A) e oráculo de existência.
-- Diagnóstico: H2-R1-DIAG (17/12), aprovado pelo GPT; produção sem nenhuma linha inconsistente.
--
-- O que muda (declarativo, sem gatilho, sem mudar RLS, dados ou permissões):
--   * property_owners: UNIQUE (id, account_owner_id); properties: UNIQUE (id, owner_id).
--   * owner_ledger_entries: (stakeholder_id, account_owner_id) -> property_owners(id, account_owner_id) ON DELETE
--     CASCADE; (property_id, account_owner_id) -> properties(id, owner_id) ON DELETE SET NULL (property_id).
--   * owner_loose_documents: (stakeholder_id, account_owner_id) -> property_owners(id, account_owner_id) ON DELETE
--     CASCADE.
--   * As FKs simples antigas de stakeholder_id/property_id saem (a composta já confere a existência).
-- Exclusão preservada: apagar a ficha apaga os lançamentos/documentos dela; apagar o imóvel só zera property_id.
-- Vale também para o service_role (FK não é contornada por BYPASSRLS).
-- Consequência: properties.owner_id e property_owners.account_owner_id não podem mudar enquanto houver
-- lançamento/documento apontando (NO ACTION). Nenhum fluxo do sistema muda essas colunas.
-- Requer PostgreSQL 15+ (ON DELETE SET NULL com lista de colunas).
--
-- Atômica (um único bloco DO: ou aplica tudo ou nada) e idempotente (pode ser reaplicada). Pré-checagem: se
-- existir linha inconsistente, aborta sem mudar nada e informa só as contagens.

DO $h2r1$
DECLARE
  led_ficha bigint;
  led_imovel bigint;
  doc_ficha bigint;
BEGIN
  IF current_setting('server_version_num')::int < 150000 THEN
    RAISE EXCEPTION 'H2-R1: requer PostgreSQL 15 ou superior.';
  END IF;

  SELECT count(*) INTO led_ficha
    FROM public.owner_ledger_entries l
    LEFT JOIN public.property_owners po ON po.id = l.stakeholder_id
   WHERE po.id IS NULL OR po.account_owner_id <> l.account_owner_id;
  SELECT count(*) INTO led_imovel
    FROM public.owner_ledger_entries l
    LEFT JOIN public.properties p ON p.id = l.property_id
   WHERE l.property_id IS NOT NULL AND (p.id IS NULL OR p.owner_id <> l.account_owner_id);
  SELECT count(*) INTO doc_ficha
    FROM public.owner_loose_documents d
    LEFT JOIN public.property_owners po ON po.id = d.stakeholder_id
   WHERE po.id IS NULL OR po.account_owner_id <> d.account_owner_id;
  IF led_ficha + led_imovel + doc_ficha > 0 THEN
    RAISE EXCEPTION 'H2-R1: vínculos de outra conta encontrados (lançamento x ficha: %, lançamento x imóvel: %, documento x ficha: %). Nada foi alterado.',
      led_ficha, led_imovel, doc_ficha;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.property_owners'::regclass
                    AND conname = 'property_owners_id_account_owner_id_key') THEN
    ALTER TABLE public.property_owners
      ADD CONSTRAINT property_owners_id_account_owner_id_key UNIQUE (id, account_owner_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.properties'::regclass
                    AND conname = 'properties_id_owner_id_key') THEN
    ALTER TABLE public.properties
      ADD CONSTRAINT properties_id_owner_id_key UNIQUE (id, owner_id);
  END IF;

  ALTER TABLE public.owner_ledger_entries DROP CONSTRAINT IF EXISTS owner_ledger_entries_stakeholder_id_fkey;
  ALTER TABLE public.owner_ledger_entries DROP CONSTRAINT IF EXISTS owner_ledger_entries_property_id_fkey;
  ALTER TABLE public.owner_loose_documents DROP CONSTRAINT IF EXISTS owner_loose_documents_stakeholder_id_fkey;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.owner_ledger_entries'::regclass
                    AND conname = 'owner_ledger_entries_ficha_mesma_conta_fkey') THEN
    ALTER TABLE public.owner_ledger_entries
      ADD CONSTRAINT owner_ledger_entries_ficha_mesma_conta_fkey
      FOREIGN KEY (stakeholder_id, account_owner_id)
      REFERENCES public.property_owners (id, account_owner_id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.owner_ledger_entries'::regclass
                    AND conname = 'owner_ledger_entries_imovel_mesma_conta_fkey') THEN
    ALTER TABLE public.owner_ledger_entries
      ADD CONSTRAINT owner_ledger_entries_imovel_mesma_conta_fkey
      FOREIGN KEY (property_id, account_owner_id)
      REFERENCES public.properties (id, owner_id) ON DELETE SET NULL (property_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.owner_loose_documents'::regclass
                    AND conname = 'owner_loose_documents_ficha_mesma_conta_fkey') THEN
    ALTER TABLE public.owner_loose_documents
      ADD CONSTRAINT owner_loose_documents_ficha_mesma_conta_fkey
      FOREIGN KEY (stakeholder_id, account_owner_id)
      REFERENCES public.property_owners (id, account_owner_id) ON DELETE CASCADE;
  END IF;
END
$h2r1$;

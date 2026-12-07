-- H1 (07/12/2026) — esqueleto MÍNIMO do Supabase para os testes de caracterização com Postgres real.
--
-- O que vem daqui é só o que o Supabase fornece pronto (papéis, auth.uid(), storage.foldername) e as COLUNAS
-- das tabelas que as regras de acesso leem. As REGRAS em si (funções de autorização, políticas RLS e gatilhos
-- de guarda) NÃO são escritas aqui: o harness as extrai, sem alteração, das migrations de supabase/migrations
-- (última definição de cada função; CREATE/DROP POLICY em ordem). Assim o teste acompanha o que o repositório
-- declara, e a divergência repositório × produção aparece como pendência, nunca é escondida.

CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;

CREATE SCHEMA auth;
CREATE SCHEMA storage;
GRANT USAGE ON SCHEMA public, auth, storage TO anon, authenticated, service_role;

CREATE TABLE auth.users (id uuid PRIMARY KEY);

-- Mesma semântica do Supabase: o "sub" do JWT da requisição.
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claims', true)::json->>'sub', '')::uuid
$$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT current_setting('request.jwt.claims', true)::json->>'role'
$$;

CREATE TYPE public.app_role AS ENUM ('admin', 'host');
CREATE TYPE public.member_permission AS ENUM (
  'library_view', 'library_edit', 'ai_view', 'ai_train', 'chat_view', 'chat_respond', 'operation_view',
  'operation_edit', 'guests_view', 'guests_edit', 'clients_manage', 'trial_manage', 'pricing_override'
);

CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL);

CREATE TABLE public.account_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  member_user_id uuid,
  status text NOT NULL DEFAULT 'active',
  role text,
  all_properties boolean NOT NULL DEFAULT false
);

CREATE TABLE public.account_member_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  member_user_id uuid NOT NULL,
  permission public.member_permission NOT NULL,
  granted boolean
);

CREATE TABLE public.property_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid,
  property_id uuid NOT NULL,
  user_id uuid NOT NULL,
  status text
);

CREATE TABLE public.properties (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL,
  checkout_time text,
  -- preços oficiais de limpeza (lidos pela conclusão de limpeza e pelo gatilho de preço de produção, DRIFT-02)
  cleaning_price_normal_cents integer,
  cleaning_price_full_cents integer
);
-- Lida pelos gatilhos de guarda na sessão do usuário (ex.: horário oficial do late checkout). As políticas de
-- properties não fazem parte desta caracterização.
GRANT SELECT ON public.properties TO authenticated, service_role;

CREATE TABLE public.guest_arrival_status (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  log_id uuid,
  reservation_id uuid,
  property_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('checkin', 'checkout')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'no_show')),
  note text,
  done_at timestamptz,
  concluded_at timestamptz,
  manual boolean,
  manual_created_by uuid,
  cleaning_type text,
  cleaning_price_cents integer,
  cleaning_price_override_cents integer,
  cleaning_price_original_cents integer,
  manual_cleaning_type text,
  cleaning_approval_status text,
  cleaning_approval_by uuid,
  cleaning_approval_at timestamptz,
  cleaning_requested_price_cents integer,
  cleaning_done_by uuid,
  assigned_provider_id uuid,
  credentials_released_at timestamptz,
  credentials_released_by uuid,
  late_checkout_time text,
  late_checkout_approved_at timestamptz,
  late_checkout_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.guest_arrival_status TO authenticated;
GRANT ALL ON public.guest_arrival_status TO service_role;
ALTER TABLE public.guest_arrival_status ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.owner_ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_owner_id uuid NOT NULL,
  stakeholder_id uuid NOT NULL,
  property_id uuid,
  direction text NOT NULL,
  description text NOT NULL,
  amount numeric(14,2) NOT NULL,
  due_date date NOT NULL,
  paid_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.owner_ledger_entries TO authenticated;
GRANT ALL ON public.owner_ledger_entries TO service_role;
ALTER TABLE public.owner_ledger_entries ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.owner_loose_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_owner_id uuid NOT NULL,
  stakeholder_id uuid NOT NULL,
  name text NOT NULL,
  storage_path text NOT NULL,
  size_bytes bigint,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.owner_loose_documents TO authenticated;
GRANT ALL ON public.owner_loose_documents TO service_role;
ALTER TABLE public.owner_loose_documents ENABLE ROW LEVEL SECURITY;

CREATE TABLE storage.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id text NOT NULL,
  name text NOT NULL,
  owner uuid
);
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated;
GRANT ALL ON storage.objects TO service_role;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

-- Mesma função do Supabase Storage: as pastas do caminho, sem o nome do arquivo.
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE _parts text[];
BEGIN
  SELECT string_to_array(name, '/') INTO _parts;
  RETURN _parts[1:array_length(_parts, 1) - 1];
END
$$;

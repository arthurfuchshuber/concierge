-- =====================================================================================================
-- Registro de funções, gatilhos e regras de acesso que já existem no banco (26/12/2026)
--
-- Só registro: o conteúdo é igual ao lido em produção em 26/12/2026 e nenhuma regra de negócio muda.
--   * função igual à registrada: não é tocada;
--   * função ausente, ou em versão anterior deste repositório (banco novo): recebe a versão registrada;
--   * função com qualquer outro conteúdo: o comando para e nada é alterado;
--   * gatilho, restrição e regra de leitura já existentes ficam como estão.
-- Um único comando (bloco DO), pode rodar de novo, não altera nenhum dado. Produção não precisa dele.
-- =====================================================================================================

do $mig$
declare
  v_atual text;
begin
-- As funções citam tabelas de outras migrations; a conferência do corpo fica desligada só neste comando
perform set_config('check_function_bodies', 'off', true);

-- is_placeholder_credential
select md5(prosrc) into v_atual from pg_proc where oid = to_regprocedure('public.is_placeholder_credential(text)');
if v_atual is null then
  execute $registro$CREATE OR REPLACE FUNCTION public.is_placeholder_credential(raw text)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v text;
  inner_t text;
  w text;
  words text[] := ARRAY[
    'redacted','redigido','removed','removido','hidden','oculto','masked','mascarado','restrito','restricted',
    'segredo removido','n/a','n.a.','undefined','null','tbd','nao informado','sem codigo','sem senha','a definir'
  ];
  fold_in text;
BEGIN
  IF raw IS NULL THEN RETURN false; END IF;
  v := btrim(raw);
  IF v = '' THEN RETURN false; END IF;
  IF v !~ '[[:alnum:]]' THEN RETURN true; END IF;
  IF v ~ '^[xX*•#_.[:space:]-]+$' AND length(regexp_replace(v, '[[:space:]._-]', '', 'g')) >= 3 THEN RETURN true; END IF;
  IF v ~ '^\[.*\]$' OR v ~ '^\{.*\}$' OR v ~ '^<.*>$' THEN RETURN true; END IF;
  IF v ~ '^\(.*\)$' THEN inner_t := btrim(substr(v, 2, length(v) - 2)); ELSE inner_t := v; END IF;
  fold_in := btrim(lower(translate(inner_t, 'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'aaaaaeeeeiiiiooooouuuucaaaaaeeeeiiiiooooouuuuc')));
  w := regexp_replace(fold_in, '[.]+$', '');
  RETURN (w = ANY (words)) OR (fold_in = ANY (words));
END
$function$$registro$;
elsif v_atual <> '2e8016216a9ec3a9f42d8d2a43918d27' then
  raise exception 'A função is_placeholder_credential difere da versão registrada. Nada foi alterado.';
end if;

-- member_can_see_property
select md5(prosrc) into v_atual from pg_proc where oid = to_regprocedure('public.member_can_see_property(uuid, uuid, uuid)');
if v_atual is null or v_atual in ('682ad3acde6d70a0ce4173835814cc99', '708d2d3311b626337d85f0b8064b19e5', '76f3789d77ce73f5e8dfe3327fa98907') then
  execute $registro$CREATE OR REPLACE FUNCTION public.member_can_see_property(_user_id uuid, _owner_id uuid, _property_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT (public._may_inspect_user(_user_id) OR _owner_id = auth.uid())
    AND public.is_account_member(_user_id, _owner_id)
    AND (
      EXISTS (SELECT 1 FROM public.account_members am
        WHERE am.member_user_id = _user_id AND am.owner_id = _owner_id
          AND am.status = 'active' AND am.all_properties IS TRUE)
      OR EXISTS (SELECT 1 FROM public.property_assignments pa
        WHERE pa.user_id = _user_id AND pa.property_id = _property_id
          AND pa.tenant_id = _owner_id
          AND COALESCE(pa.status, 'active') = 'active')
    );
$function$$registro$;
elsif v_atual <> 'bbf7bcf1338f7e8a30bd064d0d0c8864' then
  raise exception 'A função member_can_see_property difere da versão registrada. Nada foi alterado.';
end if;

-- has_member_permission
select md5(prosrc) into v_atual from pg_proc where oid = to_regprocedure('public.has_member_permission(uuid, uuid, public.member_permission)');
if v_atual is null or v_atual in ('2b0e89d3e8e9f43dcd93e2d2e44ae83d', '5e65255a6d0b243121ef55111e62a4a1', 'a84c26cd5d17162ecf62930132b17f5f', 'c7cbae31854cdfe403aa6beaf48001ed', 'd32ee57b799526686e86ef77a64538f8') then
  execute $registro$CREATE OR REPLACE FUNCTION public.has_member_permission(_user_id uuid, _owner_id uuid, _permission member_permission)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_row public.account_member_permissions%ROWTYPE;
  v_member_role text;
  v_is_provider boolean;
BEGIN
  IF _user_id IS NULL OR _owner_id IS NULL THEN
    RETURN false;
  END IF;

  -- NOVO: só responde sobre quem o chamador pode inspecionar.
  IF NOT (public._may_inspect_user(_user_id) OR auth.uid() = _owner_id) THEN
    RETURN false;
  END IF;

  IF _user_id = _owner_id THEN
    RETURN true;
  END IF;

  SELECT role INTO v_member_role
  FROM public.account_members
  WHERE owner_id = _owner_id
    AND member_user_id = _user_id
    AND status = 'active';

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- FASE 52: prestador de serviço só enxerga a operação.
  SELECT EXISTS (
    SELECT 1 FROM public.service_providers
    WHERE member_user_id = _user_id
  ) INTO v_is_provider;

  IF v_is_provider THEN
    IF _permission = 'operation_view'::public.member_permission THEN
      RETURN true;
    END IF;
    RETURN false;
  END IF;

  IF v_member_role = 'owner' THEN
    RETURN true;
  END IF;

  SELECT * INTO v_row
  FROM public.account_member_permissions
  WHERE owner_id = _owner_id
    AND member_user_id = _user_id
    AND permission = _permission;

  IF FOUND THEN
    RETURN COALESCE(v_row.granted, false);
  END IF;

  IF v_member_role = 'agent' THEN
    RETURN true;
  END IF;

  IF v_member_role = 'viewer' THEN
    IF _permission::text LIKE '%_view' THEN
      RETURN true;
    END IF;
    RETURN false;
  END IF;

  RETURN false;
END;
$function$$registro$;
elsif v_atual <> '8cac5192ea2a30dc84a615a548dc2448' then
  raise exception 'A função has_member_permission difere da versão registrada. Nada foi alterado.';
end if;

-- user_can_access_property
select md5(prosrc) into v_atual from pg_proc where oid = to_regprocedure('public.user_can_access_property(uuid, uuid)');
if v_atual is null or v_atual in ('74045271e676b1fa3e59eae9718c882f', 'bc030cf64e892b1b3f221a267a697455') then
  execute $registro$CREATE OR REPLACE FUNCTION public.user_can_access_property(_user_id uuid, _property_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    (
      _user_id = (SELECT auth.uid())
      -- Chamadas internas de serviço não possuem papel de usuário final
      OR COALESCE((SELECT auth.role()), '') NOT IN ('authenticated', 'anon')
      OR public.has_role((SELECT auth.uid()), 'admin')
    )
    -- Usuário obrigado a trocar senha não tem permissão para ler ou alterar
    -- dados da propriedade diretamente via PostgREST
    AND (
      COALESCE((auth.jwt() -> 'app_metadata' ->> 'must_change_password')::boolean, false) IS NOT TRUE
      AND COALESCE((auth.jwt() -> 'user_metadata' ->> 'must_change_password')::boolean, false) IS NOT TRUE
    )
    AND EXISTS (
      SELECT 1 FROM public.properties p
      WHERE p.id = _property_id
        AND (
          p.owner_id = _user_id
          OR public.member_can_see_property(_user_id, p.owner_id, p.id)
        )
    );
$function$$registro$;
elsif v_atual <> '9a2c56066c0c96a277d0d4c24ce86a2b' then
  raise exception 'A função user_can_access_property difere da versão registrada. Nada foi alterado.';
end if;

-- accept_my_account_invite
select md5(prosrc) into v_atual from pg_proc where oid = to_regprocedure('public.accept_my_account_invite(uuid)');
if v_atual is null or v_atual in ('33e84a93d5a8f34d913d6b999d97603b', '3723d5b831a3919973c259bb9390cedb') then
  execute $registro$CREATE OR REPLACE FUNCTION public.accept_my_account_invite(_invite_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  inv RECORD;
  caller_id uuid := auth.uid();
  caller_email text;
BEGIN
  IF caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  caller_email := public.current_verified_email();
  IF caller_email IS NULL OR caller_email = '' THEN
    RAISE EXCEPTION 'E-mail não confirmado' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO inv FROM public.account_member_invites
   WHERE id = _invite_id
     AND status = 'pending'
     AND lower(email) = caller_email
     AND expires_at > now();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Convite não encontrado ou expirado' USING ERRCODE = 'P0002';
  END IF;

  -- NOVO: quem convidou precisa continuar com acesso à conta.
  IF inv.invited_by IS NOT NULL
     AND inv.invited_by <> inv.owner_id
     AND NOT EXISTS (
       SELECT 1 FROM public.account_members m
        WHERE m.owner_id = inv.owner_id
          AND m.member_user_id = inv.invited_by
          AND m.status = 'active'::public.account_member_status)
     AND NOT EXISTS (
       SELECT 1 FROM public.user_roles r
        WHERE r.user_id = inv.invited_by
          AND r.role = 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Convite não encontrado ou expirado' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.account_members (owner_id, member_user_id, role, status, invited_by)
  VALUES (inv.owner_id, caller_id, inv.role, 'active'::public.account_member_status, inv.invited_by)
  ON CONFLICT (owner_id, member_user_id) DO UPDATE
    SET role = EXCLUDED.role, status = 'active'::public.account_member_status, updated_at = now();

  UPDATE public.account_member_invites
     SET status = 'accepted', accepted_user_id = caller_id, accepted_at = now(), updated_at = now()
   WHERE id = inv.id;

  INSERT INTO public.audit_logs (user_id, user_email, action, entity_type, entity_id, metadata)
  VALUES (caller_id, caller_email, 'account_invite.accepted', 'account_member_invites', inv.id::text,
    jsonb_build_object('owner_id', inv.owner_id, 'role', inv.role, 'via', 'popup'));
  RETURN TRUE;
END;
$function$$registro$;
elsif v_atual <> 'aa857af6925595c2a374e640bf998bae' then
  raise exception 'A função accept_my_account_invite difere da versão registrada. Nada foi alterado.';
end if;

-- accept_admin_invite_on_signup
select md5(prosrc) into v_atual from pg_proc where oid = to_regprocedure('public.accept_admin_invite_on_signup()');
if v_atual is null or v_atual in ('51eb8a6df8489bf00146450cee27794f', '52bec403adec23ec65a7114524742925', '7006a1da67f4850e45120f077c3cd991') then
  execute $registro$CREATE OR REPLACE FUNCTION public.accept_admin_invite_on_signup()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  inv_id uuid;
  inviter uuid;
BEGIN
  IF NEW.email_confirmed_at IS NULL THEN RETURN NEW; END IF;
  -- Só provedores que comprovam o e-mail (senha com confirmação ou Google).
  IF coalesce(NEW.raw_app_meta_data->>'provider', '') NOT IN ('email', 'google') THEN RETURN NEW; END IF;

  SELECT id, invited_by INTO inv_id, inviter FROM public.admin_invites
    WHERE lower(email) = lower(NEW.email) AND status = 'pending' LIMIT 1;
  IF inv_id IS NULL THEN RETURN NEW; END IF;

  -- Quem convidou saiu, perdeu o papel ou não está registrado: o convite morre aqui,
  -- sem conceder nada. Consulta direta em user_roles (não depende de auth.uid()).
  IF inviter IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.user_roles ur WHERE ur.user_id = inviter AND ur.role = 'admin'::public.app_role
  ) THEN
    UPDATE public.admin_invites SET status = 'revoked', updated_at = now() WHERE id = inv_id;
    INSERT INTO public.audit_logs (user_id, user_email, action, entity_type, entity_id, metadata)
    VALUES (NEW.id, NEW.email, 'admin_invite.refused', 'admin_invites', inv_id::text,
            jsonb_build_object('reason', 'inviter_not_admin'));
    RETURN NEW;
  END IF;

  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin') ON CONFLICT DO NOTHING;
  UPDATE public.admin_invites
     SET status = 'accepted', accepted_user_id = NEW.id, accepted_at = now(), updated_at = now()
   WHERE id = inv_id;
  INSERT INTO public.audit_logs (user_id, user_email, action, entity_type, entity_id, metadata)
  VALUES (NEW.id, NEW.email, 'admin_invite.accepted', 'admin_invites', inv_id::text, '{}'::jsonb);
  RETURN NEW;
END;
$function$$registro$;
elsif v_atual <> 'ec828ef1ad52497def089bd0331a20e6' then
  raise exception 'A função accept_admin_invite_on_signup difere da versão registrada. Nada foi alterado.';
end if;

-- guard_account_member_direct_write
select md5(prosrc) into v_atual from pg_proc where oid = to_regprocedure('public.guard_account_member_direct_write()');
if v_atual is null then
  execute $registro$CREATE OR REPLACE FUNCTION public.guard_account_member_direct_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  -- Vínculo só nasce pelo aceite do convite (accept_my_account_invite).
  IF TG_OP = 'INSERT' THEN
    RAISE EXCEPTION 'O acesso à conta só é criado quando a pessoa aceita o convite.' USING ERRCODE = '42501';
  END IF;

  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id
     OR NEW.member_user_id IS DISTINCT FROM OLD.member_user_id
     OR NEW.invited_by IS DISTINCT FROM OLD.invited_by THEN
    RAISE EXCEPTION 'O vínculo do membro não pode ser transferido.' USING ERRCODE = '42501';
  END IF;

  -- Voltar um membro para ativo exige plano vigente.
  IF NEW.status = 'active' AND OLD.status <> 'active' AND NOT EXISTS (
    SELECT 1 FROM public.subscriptions s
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
    RAISE EXCEPTION 'Reativar atendentes requer uma assinatura ativa.' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$$registro$;
elsif v_atual <> '714af4bc0f1895f5171aa9339fd8a2c2' then
  raise exception 'A função guard_account_member_direct_write difere da versão registrada. Nada foi alterado.';
end if;

-- guard_account_invite_direct_write
select md5(prosrc) into v_atual from pg_proc where oid = to_regprocedure('public.guard_account_invite_direct_write()');
if v_atual is null then
  execute $registro$CREATE OR REPLACE FUNCTION public.guard_account_invite_direct_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Convite nasce pendente, sem aceite, e em nome de quem está logado.
    IF NEW.status IS DISTINCT FROM 'pending'
       OR NEW.accepted_user_id IS NOT NULL
       OR NEW.accepted_at IS NOT NULL
       OR NEW.invited_by IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'Convite inválido.' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  -- Quem convidou, quem aceitou e quando: nunca mudam por escrita direta.
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id
     OR NEW.invited_by IS DISTINCT FROM OLD.invited_by
     OR NEW.accepted_user_id IS DISTINCT FROM OLD.accepted_user_id
     OR NEW.accepted_at IS DISTINCT FROM OLD.accepted_at THEN
    RAISE EXCEPTION 'Os dados de aceite do convite não podem ser alterados.' USING ERRCODE = '42501';
  END IF;

  -- A única mudança de situação permitida ao titular é cancelar.
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'revoked' THEN
    RAISE EXCEPTION 'A situação do convite só pode ser alterada para cancelado.' USING ERRCODE = '42501';
  END IF;

  -- Estender a validade (reenviar) exige convite pendente e plano vigente
  -- (mesma regra de guard_account_membership_plan).
  IF NEW.expires_at > OLD.expires_at THEN
    IF OLD.status <> 'pending' OR NOT EXISTS (
      SELECT 1 FROM public.subscriptions s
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
  END IF;

  RETURN NEW;
END;
$function$$registro$;
elsif v_atual <> 'b71fe9ae7a9a77bab674e80068f26670' then
  raise exception 'A função guard_account_invite_direct_write difere da versão registrada. Nada foi alterado.';
end if;

-- guard_property_activation
select md5(prosrc) into v_atual from pg_proc where oid = to_regprocedure('public.guard_property_activation()');
if v_atual is null then
  execute $registro$CREATE OR REPLACE FUNCTION public.guard_property_activation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF COALESCE((SELECT auth.role()), '') = 'authenticated'
     AND NEW.activated_at IS DISTINCT FROM OLD.activated_at
     AND NOT public.has_role((SELECT auth.uid()), 'admin') THEN
    RAISE EXCEPTION 'A ativação do imóvel só pode ser alterada pelo sistema.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$$registro$;
elsif v_atual <> '3c750eb44839f39776eeda38476f1f72' then
  raise exception 'A função guard_property_activation difere da versão registrada. Nada foi alterado.';
end if;

-- guard_property_owner_contact_account
select md5(prosrc) into v_atual from pg_proc where oid = to_regprocedure('public.guard_property_owner_contact_account()');
if v_atual is null then
  execute $registro$CREATE OR REPLACE FUNCTION public.guard_property_owner_contact_account()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.owner_contact_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.property_owners o
    WHERE o.id = NEW.owner_contact_id
      AND o.account_owner_id = NEW.owner_id
  ) THEN
    RAISE EXCEPTION 'Proprietário não pertence a esta conta.';
  END IF;
  RETURN NEW;
END;
$function$$registro$;
elsif v_atual <> '7e9a78aef48e8db326a19740f63e5f8d' then
  raise exception 'A função guard_property_owner_contact_account difere da versão registrada. Nada foi alterado.';
end if;

-- guard_reservation_finance
select md5(prosrc) into v_atual from pg_proc where oid = to_regprocedure('public.guard_reservation_finance()');
if v_atual is null then
  execute $registro$CREATE OR REPLACE FUNCTION public.guard_reservation_finance()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF COALESCE((SELECT auth.role()), '') <> 'authenticated'
     OR public.has_role((SELECT auth.uid()), 'admin') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.amount IS NOT NULL OR NEW.ota_commission IS NOT NULL
       OR NEW.listing_base_price IS NOT NULL OR NEW.cleaning_fee IS NOT NULL
       OR NEW.channel_host_fee IS NOT NULL OR NEW.cohost_payout IS NOT NULL
       OR NEW.net_total IS NOT NULL OR NEW.host_net_payout IS NOT NULL THEN
      RAISE EXCEPTION 'Valores financeiros da reserva só podem ser gravados pelo sistema.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.ota_commission IS DISTINCT FROM OLD.ota_commission
     OR NEW.listing_base_price IS DISTINCT FROM OLD.listing_base_price
     OR NEW.cleaning_fee IS DISTINCT FROM OLD.cleaning_fee
     OR NEW.channel_host_fee IS DISTINCT FROM OLD.channel_host_fee
     OR NEW.cohost_payout IS DISTINCT FROM OLD.cohost_payout
     OR NEW.net_total IS DISTINCT FROM OLD.net_total
     OR NEW.host_net_payout IS DISTINCT FROM OLD.host_net_payout THEN
    RAISE EXCEPTION 'Valores financeiros da reserva só podem ser alterados pelo sistema.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$$registro$;
elsif v_atual <> '343882b4eea0928140765b6341d120b7' then
  raise exception 'A função guard_reservation_finance difere da versão registrada. Nada foi alterado.';
end if;

-- guard_user_activities_immutable
select md5(prosrc) into v_atual from pg_proc where oid = to_regprocedure('public.guard_user_activities_immutable()');
if v_atual is null then
  execute $registro$CREATE OR REPLACE FUNCTION public.guard_user_activities_immutable()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - 'property_id' - 'user_id') = (to_jsonb(OLD) - 'property_id' - 'user_id')
       AND (NEW.property_id IS NULL OR NEW.property_id IS NOT DISTINCT FROM OLD.property_id)
       AND (NEW.user_id IS NULL OR NEW.user_id IS NOT DISTINCT FROM OLD.user_id)
    THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Registros de atividade são imutáveis e não podem ser alterados.';
  ELSIF TG_OP = 'DELETE' THEN
    IF current_setting('role', true) = 'service_role' THEN
      RETURN OLD;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = OLD.account_owner_id) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Apenas rotas de sistema de arquivamento (12 meses) podem purgar atividades.';
  END IF;
  RETURN OLD;
END;
$function$$registro$;
elsif v_atual <> '6bf5d1540b6f76de7256d7702eee2be4' then
  raise exception 'A função guard_user_activities_immutable difere da versão registrada. Nada foi alterado.';
end if;

-- Gatilhos: o que já existe fica como está
if not exists (select 1 from pg_trigger where tgname = 'trg_guard_account_member_direct_write' and tgrelid = 'public.account_members'::regclass) then
  create trigger trg_guard_account_member_direct_write before insert or update on public.account_members
    for each row execute function public.guard_account_member_direct_write();
end if;
if not exists (select 1 from pg_trigger where tgname = 'trg_guard_account_invite_direct_write' and tgrelid = 'public.account_member_invites'::regclass) then
  create trigger trg_guard_account_invite_direct_write before insert or update on public.account_member_invites
    for each row execute function public.guard_account_invite_direct_write();
end if;
if not exists (select 1 from pg_trigger where tgname = 'trg_guard_property_activation' and tgrelid = 'public.properties'::regclass) then
  create trigger trg_guard_property_activation before update on public.properties
    for each row execute function public.guard_property_activation();
end if;
if not exists (select 1 from pg_trigger where tgname = 'trg_guard_property_owner_contact_account' and tgrelid = 'public.properties'::regclass) then
  create trigger trg_guard_property_owner_contact_account before insert or update of owner_contact_id, owner_id on public.properties
    for each row execute function public.guard_property_owner_contact_account();
end if;
if not exists (select 1 from pg_trigger where tgname = 'trg_guard_reservation_finance' and tgrelid = 'public.property_reservations'::regclass) then
  create trigger trg_guard_reservation_finance before insert or update on public.property_reservations
    for each row execute function public.guard_reservation_finance();
end if;
if not exists (select 1 from pg_trigger where tgname = 'trg_guard_user_activities_immutable' and tgrelid = 'public.account_user_activities'::regclass) then
  create trigger trg_guard_user_activities_immutable before delete or update on public.account_user_activities
    for each row execute function public.guard_user_activities_immutable();
end if;

-- Campos de acesso não aceitam texto de preenchimento no lugar do valor
if not exists (select 1 from pg_constraint where conname = 'properties_lock_code_not_mask' and conrelid = 'public.properties'::regclass) then
  alter table public.properties add constraint properties_lock_code_not_mask check (not public.is_placeholder_credential(lock_code));
end if;
if not exists (select 1 from pg_constraint where conname = 'properties_gate_code_not_mask' and conrelid = 'public.properties'::regclass) then
  alter table public.properties add constraint properties_gate_code_not_mask check (not public.is_placeholder_credential(gate_code));
end if;
if not exists (select 1 from pg_constraint where conname = 'properties_pin_code_not_mask' and conrelid = 'public.properties'::regclass) then
  alter table public.properties add constraint properties_pin_code_not_mask check (not public.is_placeholder_credential(pin_code));
end if;
if not exists (select 1 from pg_constraint where conname = 'properties_wifi_password_not_mask' and conrelid = 'public.properties'::regclass) then
  alter table public.properties add constraint properties_wifi_password_not_mask check (not public.is_placeholder_credential(wifi_password));
end if;
if not exists (select 1 from pg_constraint where conname = 'properties_access_codes_pin_not_mask' and conrelid = 'public.properties'::regclass) then
  alter table public.properties add constraint properties_access_codes_pin_not_mask check (not public.is_placeholder_credential(access_codes_pin));
end if;
if not exists (select 1 from pg_constraint where conname = 'playbook_cred_entry_not_mask' and conrelid = 'public.property_playbook_entries'::regclass) then
  alter table public.property_playbook_entries add constraint playbook_cred_entry_not_mask
    check (field_key not like 'custom:cred:%' or not public.is_placeholder_credential(value));
end if;

-- Convites de administrador: leitura dos pendentes pelo administrador da plataforma
if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'admin_invites' and policyname = 'Admins can view pending invites') then
  create policy "Admins can view pending invites" on public.admin_invites for select to authenticated
    using (status = 'pending' and (select public.has_role((select auth.uid()), 'admin'::public.app_role)));
end if;
drop policy if exists "Admins can view invites" on public.admin_invites;

end;
$mig$;

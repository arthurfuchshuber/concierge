-- H4-TRUNCATE-REVOKE (Trilha A, 17/12/2026). Desenho aprovado pelo GPT com as condições C1–C8;
-- aplicação em produção SÓ com cartão do titular (pacote de GOV-MIGRATIONS-01.3).
--
-- O que muda: anon e authenticated deixam de poder esvaziar (TRUNCATE) tabelas de public.
--   1) tabelas que já existem;
--   2) tabelas criadas no futuro pelo papel postgres (o dono de todas as 145 tabelas de public em 17/12 e o papel
--      que roda as migrations do projeto).
-- O que NÃO muda: service_role, postgres, sandbox_exec e PUBLIC; SELECT/INSERT/UPDATE/DELETE (protegidos por RLS);
--   REFERENCES, TRIGGER e MAINTAIN (fora do escopo, decisão separada); ACLs de coluna; privilégios padrão de
--   sequências e funções; outros esquemas.
-- Limitação registrada (C2): os privilégios padrão do papel supabase_admin (plataforma) continuam dando TRUNCATE em
--   tabela que ELE criar em public; o postgres não pode alterá-los e esta migration não tenta. Hoje nenhuma tabela de
--   public pertence a supabase_admin; a conferência pós-aplicação verifica isso.
-- Fluxos da operação: nenhum código da aplicação usa TRUNCATE (busca em src/ e supabase/migrations em 17/12).
-- Idempotente: repetir não muda nada. Bloco único autocomprovado (pacote de GOV-MIGRATIONS-01.3): aborta se a
-- pós-condição falhar (ex.: TRUNCATE herdado de outro papel) e avisa se houver tabela de public do supabase_admin.


DO $h4_truncate$
DECLARE
  v_resto int;
  v_plataforma int;
BEGIN
  REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
  ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE TRUNCATE ON TABLES FROM anon, authenticated;

  -- Pós-condição 1: nenhum TRUNCATE EFETIVO (direto, PUBLIC ou herdado) para anon/authenticated em public.
  SELECT count(*) INTO v_resto
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace, unnest(ARRAY['anon', 'authenticated']) r
   WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND has_table_privilege(r, c.oid, 'TRUNCATE');
  IF v_resto > 0 THEN
    RAISE EXCEPTION 'H4-TRUNCATE-REVOKE: % concessões de TRUNCATE efetivo restaram (herança ou PUBLIC?)', v_resto;
  END IF;

  -- Pós-condição 2: o padrão do postgres em public não dá mais TRUNCATE a anon/authenticated.
  IF EXISTS (
    SELECT 1 FROM pg_default_acl d JOIN pg_namespace n ON n.oid = d.defaclnamespace, aclexplode(d.defaclacl) a
     WHERE d.defaclrole = 'postgres'::regrole AND n.nspname = 'public' AND d.defaclobjtype = 'r'
       AND a.grantee IN ('anon'::regrole, 'authenticated'::regrole) AND a.privilege_type = 'TRUNCATE'
  ) THEN
    RAISE EXCEPTION 'H4-TRUNCATE-REVOKE: privilégio padrão do postgres ainda dá TRUNCATE a anon/authenticated';
  END IF;

  -- Limitação C2 (não contornada): tabela de public criada pelo supabase_admin herdaria o padrão dele.
  SELECT count(*) INTO v_plataforma
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_roles o ON o.oid = c.relowner
   WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND o.rolname = 'supabase_admin';
  IF v_plataforma > 0 THEN
    RAISE WARNING 'H4-TRUNCATE-REVOKE: % tabela(s) de public pertencem a supabase_admin; conferir', v_plataforma;
  END IF;
END
$h4_truncate$;

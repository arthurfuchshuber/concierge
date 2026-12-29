-- =====================================================================================================
-- RLS: A CONFERÊNCIA DE ACESSO PASSA A RODAR UMA VEZ POR CONSULTA, E NÃO UMA VEZ POR LINHA (29/12/2026)
-- =====================================================================================================
--
-- O QUE FOI MEDIDO NO APP PUBLICADO (conta de testes, 15 imóveis):
--   • ler 4.283 linhas de guide_section_events: 4.074 ms com a RLS, 138 ms sem ela (30x);
--   • a lista de check-ins/check-outs do painel: 35 s; o resumo do Guia: 15 s; o pulso de mudanças: 15 s.
--
-- A CAUSA: as políticas chamam `user_can_access_property(auth.uid(), property_id)` e
-- `has_role(auth.uid(), 'admin')` DIRETO na condição. O Postgres executa essas funções para CADA LINHA lida
-- (cada chamada desce por até 6 funções SECURITY DEFINER encadeadas, ~1 ms por linha).
--
-- A CORREÇÃO (o padrão recomendado para RLS): a resposta não depende da linha, só de QUEM pergunta. Então ela
-- é calculada UMA vez por consulta, dentro de um `(SELECT ...)`, e a linha só é comparada com o resultado:
--     user_can_access_property(auth.uid(), property_id)
--       →  property_id = ANY ((SELECT public.accessible_property_ids())::uuid[])
--     has_role(auth.uid(), 'admin')
--       →  (SELECT public.has_role(auth.uid(), 'admin'))
--
-- O QUE NÃO MUDA: quem enxerga o quê. A função nova devolve exatamente os imóveis para os quais
-- `user_can_access_property` responde "sim", e o PASSO 3 deste script CONFERE isso para todas as pessoas e
-- todos os imóveis antes de terminar. Qualquer diferença aborta o script inteiro e nada é alterado.
--
-- O QUE FICA DE FORA (continua linha a linha, de propósito): as 6 políticas de arquivos (`storage.objects`),
-- que tiram o imóvel do nome do arquivo, e as políticas que usam outras funções (`is_account_member`,
-- `has_member_permission` etc.), que ficam em tabelas pequenas ou só em gravação.
--
-- PARA DESFAZER: `docs/banco/20261229_rls_reversao.sql` devolve cada política ao texto original.
-- Roda quantas vezes for preciso (idempotente): uma política já ajustada não é ajustada de novo.
-- =====================================================================================================

BEGIN;

SET LOCAL search_path = public;

-- -----------------------------------------------------------------------------------------------------
-- PASSO 1: a lista de imóveis de quem pergunta, calculada de uma vez.
-- Espelha `user_can_access_property` + `member_can_see_property` para o próprio usuário (auth.uid()):
--   • sem usuário (anônimo): lista vazia;
--   • obrigado a trocar a senha: lista vazia (mesma trava da função original);
--   • imóveis da própria conta (titular);
--   • imóveis das contas em que é membro ATIVO: todos, se o vínculo marca "todos os imóveis", ou só os
--     atribuídos a ele naquela conta (atribuição ativa).
-- QUEM ALTERAR `user_can_access_property` OU `member_can_see_property` TEM DE ALTERAR ESTA FUNÇÃO JUNTO
-- (o teste `rls-acesso-uma-vez-por-consulta.test.ts` quebra se uma mudar numa migration sem a outra).
-- -----------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accessible_property_ids()
RETURNS uuid[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE
    WHEN (SELECT auth.uid()) IS NULL THEN '{}'::uuid[]
    WHEN COALESCE((auth.jwt() -> 'app_metadata' ->> 'must_change_password')::boolean, false) IS TRUE
      OR COALESCE((auth.jwt() -> 'user_metadata' ->> 'must_change_password')::boolean, false) IS TRUE
      THEN '{}'::uuid[]
    ELSE COALESCE((
      SELECT array_agg(x.id)
      FROM (
        SELECT p.id
        FROM public.properties p
        WHERE p.owner_id = (SELECT auth.uid())
        UNION
        SELECT p.id
        FROM public.account_members am
        JOIN public.properties p ON p.owner_id = am.owner_id
        WHERE am.member_user_id = (SELECT auth.uid())
          AND am.status = 'active'
          AND (
            am.all_properties IS TRUE
            OR EXISTS (
              SELECT 1 FROM public.property_assignments pa
              WHERE pa.user_id = (SELECT auth.uid())
                AND pa.property_id = p.id
                AND pa.tenant_id = am.owner_id
                AND COALESCE(pa.status, 'active') = 'active'
            )
          )
      ) x
    ), '{}'::uuid[])
  END
$function$;

COMMENT ON FUNCTION public.accessible_property_ids() IS
  'Imóveis que o usuário da sessão enxerga, calculados uma vez por consulta. Usada pelas políticas de RLS no lugar de user_can_access_property(auth.uid(), property_id), que rodava linha a linha. Tem de espelhar user_can_access_property + member_can_see_property.';

-- Usada DENTRO de políticas: precisa continuar executável por quem consulta (regra do endurecimento de 05/12/2026).
REVOKE ALL ON FUNCTION public.accessible_property_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accessible_property_ids() TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------------------------------
-- PASSO 2: reescreve as políticas do esquema public, só nas duas formas exatas abaixo.
--   a) user_can_access_property(auth.uid(), <coluna>)   — <coluna> simples: property_id, c.property_id, p.id…
--      (também quando o auth.uid() já vem como `( SELECT auth.uid() AS uid)`)
--   b) has_role(auth.uid(), 'admin'::app_role)          — ainda não embrulhada em SELECT
-- O resto de cada política (outras condições, nome, comando, papéis) fica como está.
-- -----------------------------------------------------------------------------------------------------
DO $rewrite$
DECLARE
  r record;
  q text;
  w text;
  n integer := 0;
  re_access constant text := 'user_can_access_property\((?:auth\.uid\(\)|\( SELECT auth\.uid\(\) AS uid\)), ((?:[a-z_][a-z0-9_]*\.)?[a-z_][a-z0-9_]*)\)';
  to_access constant text := '(\1 = ANY (( SELECT public.accessible_property_ids())::uuid[]))';
  re_admin  constant text := '(?<!SELECT )has_role\(auth\.uid\(\), ''admin''::app_role\)';
  to_admin  constant text := '( SELECT public.has_role(auth.uid(), ''admin''::public.app_role))';
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public'
    ORDER BY tablename, policyname
  LOOP
    q := regexp_replace(regexp_replace(r.qual, re_access, to_access, 'g'), re_admin, to_admin, 'g');
    w := regexp_replace(regexp_replace(r.with_check, re_access, to_access, 'g'), re_admin, to_admin, 'g');
    IF q IS DISTINCT FROM r.qual OR w IS DISTINCT FROM r.with_check THEN
      EXECUTE format(
        'ALTER POLICY %I ON %I.%I %s %s',
        r.policyname, r.schemaname, r.tablename,
        CASE WHEN q IS NOT NULL THEN format('USING (%s)', q) ELSE '' END,
        CASE WHEN w IS NOT NULL THEN format('WITH CHECK (%s)', w) ELSE '' END
      );
      n := n + 1;
    END IF;
  END LOOP;
  RAISE NOTICE 'Políticas ajustadas: %', n;
END
$rewrite$;

-- -----------------------------------------------------------------------------------------------------
-- PASSO 3: PROVA. Para cada pessoa que é titular ou membro de alguma conta, simula a sessão dela e compara,
-- imóvel por imóvel, a função antiga com a lista nova. Uma única diferença aborta TUDO (nada fica alterado).
-- -----------------------------------------------------------------------------------------------------
DO $prova$
DECLARE
  u record;
  antigos uuid[];
  novos uuid[];
  pessoas integer := 0;
BEGIN
  FOR u IN
    SELECT DISTINCT id FROM (
      SELECT owner_id AS id FROM public.properties WHERE owner_id IS NOT NULL
      UNION
      SELECT member_user_id FROM public.account_members WHERE member_user_id IS NOT NULL
      UNION
      SELECT user_id FROM public.property_assignments WHERE user_id IS NOT NULL
    ) s
  LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', u.id, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', u.id::text, true);
    PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

    SELECT COALESCE(array_agg(p.id ORDER BY p.id), '{}'::uuid[]) INTO antigos
    FROM public.properties p
    WHERE public.user_can_access_property(u.id, p.id);

    SELECT COALESCE(array_agg(x ORDER BY x), '{}'::uuid[]) INTO novos
    FROM unnest(public.accessible_property_ids()) AS x;

    IF antigos IS DISTINCT FROM novos THEN
      RAISE EXCEPTION 'Diferença de acesso para o usuário %: antes % imóveis, depois %. Nada foi alterado.',
        u.id, COALESCE(array_length(antigos, 1), 0), COALESCE(array_length(novos, 1), 0);
    END IF;
    pessoas := pessoas + 1;
  END LOOP;

  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.role', '', true);
  RAISE NOTICE 'Acesso conferido para % pessoas: idêntico ao de antes.', pessoas;
END
$prova$;

COMMIT;

-- Depois de rodar, confira (deve devolver 0 nas duas colunas):
--   SELECT count(*) FILTER (WHERE coalesce(qual,'')||coalesce(with_check,'') ~ 'user_can_access_property\((auth\.uid\(\)|\( SELECT auth\.uid\(\) AS uid\)), [a-z_.]+\)') AS acesso_linha_a_linha,
--          count(*) FILTER (WHERE coalesce(qual,'')||coalesce(with_check,'') ~ '(?<!SELECT )has_role\(auth\.uid\(\), ''admin''') AS admin_linha_a_linha
--   FROM pg_policies WHERE schemaname = 'public';

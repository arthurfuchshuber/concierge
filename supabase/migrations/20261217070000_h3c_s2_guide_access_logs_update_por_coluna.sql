-- H3-c S2 (D-H3-5, titular 07/12/2026; D-H3b-2, titular 17/12/2026): fecha o caminho C3 do diagnóstico da H3-c.
--
-- Regra que esta migration faz valer no banco (já decidida pelo titular; nada de regra nova):
--   * datas oficiais do guia (entrada e saída) são GESTÃO: só quem tem "Agir na operação" (operation_edit) no imóvel
--     muda, e a gravação passa a ser feita pelo servidor (`updateGuestStayDates`, com `supabaseAdmin`) DEPOIS dessa
--     autorização;
--   * o horário previsto de chegada (`guest_arrival_time`) é EXECUÇÃO: toda a equipe que vê o imóvel pode alterar
--     (políticas de UPDATE atuais, `user_can_access_property`), pela sessão (`updateGuestArrivalTime`).
--
-- Antes: `authenticated` tinha UPDATE na tabela INTEIRA (20260724233311), e as políticas de UPDATE deixavam qualquer
-- membro que vê o imóvel mudar QUALQUER coluna direto pelo PostgREST (datas, nome, telefone, documentos...),
-- contornando o servidor.
-- Depois: `authenticated` só tem UPDATE na coluna `guest_arrival_time`; `anon` e PUBLIC não têm UPDATE; as políticas
-- de UPDATE ficam como estão (decidem QUAIS linhas); `service_role` não muda.
--
-- Escopo: só o privilégio de UPDATE de `public.guide_access_logs`. Não mexe em políticas, SELECT, INSERT, DELETE,
-- outras tabelas nem nos privilégios de `guest_arrival_status` (esses são da H4.2, em migration própria).
-- Idempotente. Ao final confere o privilégio EFETIVO (has_table_privilege / has_column_privilege, que contam herança de
-- papéis) e aborta tudo se sobrar UPDATE indevido ou faltar o UPDATE do horário.
-- Aplicação em produção só com autorização expressa do titular.

DO $h3c_s2$
DECLARE
  v_tab  regclass := to_regclass('public.guide_access_logs');
  v_col  record;
  v_role text;
  v_tem  boolean;
BEGIN
  IF v_tab IS NULL THEN
    RAISE EXCEPTION 'H3-c S2: tabela public.guide_access_logs não existe';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = v_tab AND attname = 'guest_arrival_time'
                   AND attnum > 0 AND NOT attisdropped) THEN
    RAISE EXCEPTION 'H3-c S2: coluna guest_arrival_time não existe em public.guide_access_logs';
  END IF;

  -- REVOKE de tabela também revoga o UPDATE por coluna do mesmo papel (PostgreSQL: "revoking privileges on a table
  -- will also revoke the corresponding column privileges"). Concessões herdadas de outro papel NÃO são alcançadas:
  -- a pós-condição aborta nesse caso.
  REVOKE UPDATE ON public.guide_access_logs FROM PUBLIC, anon, authenticated;
  GRANT UPDATE (guest_arrival_time) ON public.guide_access_logs TO authenticated;

  -- Pós-condição sobre o privilégio efetivo.
  FOREACH v_role IN ARRAY ARRAY['public', 'anon', 'authenticated'] LOOP
    IF has_table_privilege(v_role, v_tab, 'UPDATE') THEN
      RAISE EXCEPTION 'H3-c S2: % ainda tem UPDATE na tabela inteira (herança de papel?)', v_role;
    END IF;
    FOR v_col IN
      SELECT attname FROM pg_attribute WHERE attrelid = v_tab AND attnum > 0 AND NOT attisdropped
    LOOP
      v_tem := has_column_privilege(v_role, v_tab, v_col.attname, 'UPDATE');
      IF v_tem AND NOT (v_role = 'authenticated' AND v_col.attname = 'guest_arrival_time') THEN
        RAISE EXCEPTION 'H3-c S2: % ainda tem UPDATE na coluna % (herança de papel?)', v_role, v_col.attname;
      END IF;
      IF NOT v_tem AND v_role = 'authenticated' AND v_col.attname = 'guest_arrival_time' THEN
        RAISE EXCEPTION 'H3-c S2: authenticated ficou sem UPDATE em guest_arrival_time';
      END IF;
    END LOOP;
  END LOOP;
END
$h3c_s2$;

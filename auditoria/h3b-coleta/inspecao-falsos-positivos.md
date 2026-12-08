# Inspeção dos falsos positivos no código real do repositório (main 4e55162)

Gerado por `mkfp9.py` a partir de `inspecao-repositorio-saida.r6.csv`, `inspecao-repositorio-saida.r7.csv`, `inspecao-repositorio-saida.r8.csv` e `inspecao-repositorio-saida-on.csv` (revisão 9). Funções entram no campo `definicao`; políticas, no campo `qual`. O código do repositório não contém segredo: todo item alterado é falso positivo.

- Revisão 6: 30 mascarados, 0 omitidos, de 440.
- Revisão 7: 0 mascarados, 0 omitidos, de 440.
- Revisão 8: 2 mascarados, 0 omitidos, de 440.
- Revisão 9: 2 mascarados, 0 omitidos, de 440; 436 lidos no modo SQL e 4 no modo texto. Saída da r9 idêntica à da r8 byte a byte: True.

## Itens alterados em alguma revisão

| Tipo | Nome | Revisão 6 | Revisão 7 | Revisão 8 | Revisão 9 | Modo na r9 |
|---|---|---|---|---|---|---|
| funcao | public.ai_cost_open_attempt | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.ai_cost_settle_attempt | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.ai_price_versions_guard | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.can_manage_stay_authorizations | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.dispatch_guest_ai_turn | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.fiscal_attempt_mark_sent | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.fiscal_authorization_issue | MASCARADO | INALTERADO | MASCARADO | MASCARADO | sql |
| funcao | public.fiscal_document_apply_query | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.fiscal_document_transition_allowed | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.fiscal_operation_transition_allowed | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.guard_stay_authorizations | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.guest_ai_claim_stay_memory | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.guest_ai_finish_stay_memory | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.guest_ai_record_stay_summary | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.guest_ai_stay_memory_bind_titular | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.guest_ai_stay_memory_profile | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.guest_ai_store_turn | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.internal_set_checkin_credentials_release | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.kick_billing_snapshot | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.kick_billing_sync | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.kick_card_check | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.match_ai_memories | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| funcao | public.replace_permission_assignment | MASCARADO | INALTERADO | MASCARADO | MASCARADO | sql |
| funcao | public.search_ai_memories_text | MASCARADO | INALTERADO | INALTERADO | INALTERADO | sql |
| politica | sigma_faqs_public_read_published on public.sigma_city_faqs | MASCARADO, MASCARADO | INALTERADO, INALTERADO | INALTERADO, INALTERADO | INALTERADO, INALTERADO | sql, sql |
| politica | sigma_mkt_public_read_published on public.sigma_city_marketplace | MASCARADO, MASCARADO | INALTERADO, INALTERADO | INALTERADO, INALTERADO | INALTERADO, INALTERADO | sql, sql |
| politica | sigma_recs_public_read_published on public.sigma_city_recommendations | MASCARADO, MASCARADO | INALTERADO, INALTERADO | INALTERADO, INALTERADO | INALTERADO, INALTERADO | sql, sql |

## Trechos mascarados na revisão 9 (falsos positivos documentados, os mesmos da r8)

- **public.fiscal_authorization_issue** (MASCARADO):
  - `  values (v_op.owner_id, p_authorized_by, 'authorization_issue', '[omitido]', v_id, jsonb_build_object('operation_i`
- **public.replace_permission_assignment** (MASCARADO):
  - `    concat_ws([omitido], _tenant_id::text, _user_id::text, _per`
  - `mission_node_id::text, _scope_type::text, coalesce(_scope_id::text, [omitido])),`

## Itens lidos no modo texto na revisão 9

| Tipo | Nome | Resultado | Motivo |
|---|---|---|---|
| politica | %I on %I.%I | INALTERADO | aspas simples em número ímpar |
| politica | SaaS admin reads all on public.%I | INALTERADO | aspas simples em número ímpar |
| politica | SaaS admin reads on public.%I | INALTERADO | aspas simples em número ímpar |
| politica | service_role_manage_all on public.%I | INALTERADO | aspas simples em número ímpar |

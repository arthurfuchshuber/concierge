# Inspeção dos falsos positivos no código real do repositório (main 4e55162)

Gerado por `mkfp.py` a partir de `inspecao-repositorio-saida.r6.csv` (revisão 6) e `inspecao-repositorio-saida-on.csv` (revisão 7). Funções entram no campo `definicao`; políticas, no campo `qual`.

- Revisão 6: 30 itens mascarados, 0 omitidos, de 440.
- Revisão 7: 0 mascarados, 0 omitidos, de 440; 436 lidos no modo SQL e 4 no modo texto.

## Itens que a revisão 6 alterava

| Tipo | Nome | Revisão 6 | Revisão 7 | Modo na revisão 7 |
|---|---|---|---|---|
| funcao | public.ai_cost_open_attempt | MASCARADO | INALTERADO | sql |
| funcao | public.ai_cost_settle_attempt | MASCARADO | INALTERADO | sql |
| funcao | public.ai_price_versions_guard | MASCARADO | INALTERADO | sql |
| funcao | public.can_manage_stay_authorizations | MASCARADO | INALTERADO | sql |
| funcao | public.dispatch_guest_ai_turn | MASCARADO | INALTERADO | sql |
| funcao | public.fiscal_attempt_mark_sent | MASCARADO | INALTERADO | sql |
| funcao | public.fiscal_authorization_issue | MASCARADO | INALTERADO | sql |
| funcao | public.fiscal_document_apply_query | MASCARADO | INALTERADO | sql |
| funcao | public.fiscal_document_transition_allowed | MASCARADO | INALTERADO | sql |
| funcao | public.fiscal_operation_transition_allowed | MASCARADO | INALTERADO | sql |
| funcao | public.guard_stay_authorizations | MASCARADO | INALTERADO | sql |
| funcao | public.guest_ai_claim_stay_memory | MASCARADO | INALTERADO | sql |
| funcao | public.guest_ai_finish_stay_memory | MASCARADO | INALTERADO | sql |
| funcao | public.guest_ai_record_stay_summary | MASCARADO | INALTERADO | sql |
| funcao | public.guest_ai_stay_memory_bind_titular | MASCARADO | INALTERADO | sql |
| funcao | public.guest_ai_stay_memory_profile | MASCARADO | INALTERADO | sql |
| funcao | public.guest_ai_store_turn | MASCARADO | INALTERADO | sql |
| funcao | public.internal_set_checkin_credentials_release | MASCARADO | INALTERADO | sql |
| funcao | public.kick_billing_snapshot | MASCARADO | INALTERADO | sql |
| funcao | public.kick_billing_sync | MASCARADO | INALTERADO | sql |
| funcao | public.kick_card_check | MASCARADO | INALTERADO | sql |
| funcao | public.match_ai_memories | MASCARADO | INALTERADO | sql |
| funcao | public.replace_permission_assignment | MASCARADO | INALTERADO | sql |
| funcao | public.search_ai_memories_text | MASCARADO | INALTERADO | sql |
| politica | sigma_faqs_public_read_published on public.sigma_city_faqs | MASCARADO, MASCARADO | INALTERADO, INALTERADO | sql, sql |
| politica | sigma_mkt_public_read_published on public.sigma_city_marketplace | MASCARADO, MASCARADO | INALTERADO, INALTERADO | sql, sql |
| politica | sigma_recs_public_read_published on public.sigma_city_recommendations | MASCARADO, MASCARADO | INALTERADO, INALTERADO | sql, sql |

## Itens lidos no modo texto na revisão 7

| Tipo | Nome | Resultado | Motivo |
|---|---|---|---|
| politica | %I on %I.%I | INALTERADO | aspas simples em número ímpar |
| politica | SaaS admin reads all on public.%I | INALTERADO | aspas simples em número ímpar |
| politica | SaaS admin reads on public.%I | INALTERADO | aspas simples em número ímpar |
| politica | service_role_manage_all on public.%I | INALTERADO | aspas simples em número ímpar |

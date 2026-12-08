# R9A · motor sobre a forma ARMAZENADA das políticas e funções (banco local tpol)

Gerado por `mktabelas.py` a partir de `armazenadas-r{8,9}-on.csv` e `funcoes-r{8,9}-on.csv`.

| Conjunto | Expressões | r8 INALTERADO / MASCARADO / OMITIDO | r9 INALTERADO / MASCARADO / OMITIDO | Diferenças r8×r9 | ON = OFF |
|---|---|---|---|---|---|
| Políticas do corpus (A) e da versão final fora do corpus (B): qual + with_check | 529 | 529 / 0 / 0 | 529 / 0 / 0 | 0 | True |
| Funções do esquema public na versão final (pg_get_functiondef) | 217 | 214 / 3 / 0 | 214 / 3 / 0 | 0 | True |

Por conjunto (políticas, r9): A INALTERADO: 523, B INALTERADO: 6

## Itens alterados (r9)

- função current_verified_email(): MASCARADO, modo sql
  - ` SET search_path TO 'public', 'auth', '[omitido]'`
- função fiscal_authorization_issue(p_operation uuid, p_authorized_by uuid, p_payload_hash text, p_config_version bigint, p_key_fingerprint text, p_signature text, p_ttl interval): MASCARADO, modo sql
  - `  values (v_op.owner_id, p_authorized_by, 'authorization_issue', '[omitido]', v_id, jsonb_build_object('o`
- função replace_permission_assignment(_tenant_id uuid, _user_id uuid, _permission_node_id uuid, _access_level permission_access_level, _scope_type permission_scope_type, _scope_id uuid, _created_by uuid): MASCARADO, modo sql
  - `    concat_ws([omitido], _tenant_id::text, _user_id::`
  - `ermission_node_id::text, _scope_type::text, coalesce(_scope_id::text, [omitido])),`

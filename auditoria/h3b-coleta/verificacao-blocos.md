# Verificação dos quatro blocos (revisão 8) — gerada por `verifica8.py` a partir das saídas reais

Banco local descartável `t8` (PostgreSQL 16.15, UTF-8) com `fixture-local.sql`, `fixture-local-r7.sql` e `fixture-local-r8.sql`; sessão com `default_transaction_read_only = on`.

## 1. Motor de proteção idêntico nos quatro blocos

| Bloco | SHA-256 do trecho do motor |
|---|---|
| 1 | `d75bb1092b4734bd93654e850fbb95f29d325e25824a3e00d99cec15b52ceb80` |
| 2 | `d75bb1092b4734bd93654e850fbb95f29d325e25824a3e00d99cec15b52ceb80` |
| 3 | `d75bb1092b4734bd93654e850fbb95f29d325e25824a3e00d99cec15b52ceb80` |
| 4 | `d75bb1092b4734bd93654e850fbb95f29d325e25824a3e00d99cec15b52ceb80` |

Resultado: IGUAL nos quatro.

## 2. Somente leitura

| Arquivo | scan.py (léxico, sem literais e comentários) | sqlparse 0.6.1 (analisador léxico independente): instruções, DML e DDL |
|---|---|---|
| bloco1.sql | comandos_de_escrita_ou_controle: nenhum | instrucoes: 1 | comeca_com: with | 1 instrução(ões); DML fora de literais/comentários: SELECT; DDL: nenhuma |
| bloco2.sql | comandos_de_escrita_ou_controle: nenhum | instrucoes: 1 | comeca_com: with | 1 instrução(ões); DML fora de literais/comentários: SELECT; DDL: nenhuma |
| bloco3.sql | comandos_de_escrita_ou_controle: nenhum | instrucoes: 1 | comeca_com: with | 1 instrução(ões); DML fora de literais/comentários: SELECT; DDL: nenhuma |
| bloco4.sql | comandos_de_escrita_ou_controle: nenhum | instrucoes: 1 | comeca_com: with | 1 instrução(ões); DML fora de literais/comentários: SELECT; DDL: nenhuma |
| teste-mascara.sql | comandos_de_escrita_ou_controle: nenhum | instrucoes: 1 | comeca_com: with | 1 instrução(ões); DML fora de literais/comentários: SELECT; DDL: ALTER, CREATE OR REPLACE |
| inspecao-repositorio.sql | comandos_de_escrita_ou_controle: nenhum | instrucoes: 1 | comeca_com: with | 1 instrução(ões); DML fora de literais/comentários: SELECT; DDL: nenhuma |

Além disso, todos rodaram com `default_transaction_read_only = on`, em que o PostgreSQL recusa qualquer escrita.

## 3. Saídas dos blocos em ON e OFF

| Bloco | Linhas ON/OFF | stderr ON/OFF (bytes) | Segredos semeados encontrados | ON e OFF byte a byte | Diferenças fora de `standard_conforming_strings` |
|---|---|---|---|---|---|
| 1 | 10/10 | 0/0 | 0 de 49  | sim | nenhuma |
| 2 | 12/12 | 0/0 | 0 de 49  | sim | nenhuma |
| 3 | 6/6 | 0/0 | 0 de 49  | sim | nenhuma |
| 4 | 4/4 | 0/0 | 0 de 49  | não | nenhuma |

Segredos semeados verificados: 49 (`segredos-semeados.txt` + `segredos-semeados-r7.txt` + `segredos-semeados-r8.txt`).

## 4. Trechos legítimos que devem aparecer na Q6 (`devem-aparecer-r7.txt` + `devem-aparecer-r8.txt`)

| Trecho | Ocorrências na saída do bloco 2 (ON) |
|---|---|
| `'authenticated', 'anon'` | 1 |
| `credentials_released_at = CASE WHEN _release THEN now() ELSE NULL END` | 1 |
| `credentials_released_by = CASE WHEN _release THEN _actor ELSE NULL END` | 1 |
| `NEW.credentials_released_at := now();` | 1 |
| `NEW.credentials_released_by := v_actor;` | 1 |
| `NEW.credentials_released_at := NULL;` | 1 |
| `IF current_user = 'authenticated' THEN` | 1 |
| `lease_token = v.lease_token` | 1 |
| `if new.status in ('authorized', 'rejected') then return new; end if;` | 1 |
| `then 'authorized_by_human' else 'awaiting_authorization' end;` | 1 |

## 5. Q6 por função (bloco 2, ON)

| Função | Integral | Situação | Modo | Motivo do modo texto |
|---|---|---|---|---|
| _may_inspect_user | f | mascarada em 1 trecho(s): não é a definição integral | texto | string com $tag$ além do $function$ externo |
| account_member_role_of | t | integral | sql |  |
| can_manage_stay_authorizations | t | integral | sql |  |
| guard_cleaning_approval | f | mascarada em 7 trecho(s): não é a definição integral | sql |  |
| guard_stay_authorizations | t | integral | sql |  |
| has_member_permission | t | integral | sql |  |
| internal_set_checkin_credentials_release | t | integral | sql |  |
| internal_set_late_checkout | f | mascarada em 1 trecho(s): não é a definição integral | texto | comentário de linha com aspas em número ímpar ou nome sensível com separador |
| log_reservation_event | f | mascarada em 3 trecho(s): não é a definição integral | sql |  |
| log_stay_authorization_change | f | mascarada em 3 trecho(s): não é a definição integral | sql |  |
| merge_duplicate_stay | t | integral | sql |  |
| touch_updated_at | f | mascarada em 2 trecho(s): não é a definição integral | sql |  |

## 6. Contadores de proteção por consulta (ON)

| Bloco | Consulta | Alterados | Omitidos | Campos SQL por contexto | Campos SQL em modo texto | Textos não exibidos integralmente |
|---|---|---|---|---|---|---|
| 1 | Q1 | 4 | 0 | 9 | 0 | `[{"modo": "sql", "caminho": "2.qual", "situacao": "mascarado em 1 trecho(s)", "motivo_do_modo_texto": null}, {"modo": "sql", "caminho": "3.qual", "situacao": "mascarado em 1 trecho(s)", "motivo_do_modo_texto": null}, {"modo": "sql", "caminho": "4.qual", "situacao": "mascarado em 1 trecho(s)", "motivo_do_modo_texto": null}, {"modo": "sql", "caminho": "5.qual", "situacao": "mascarado em 1 trecho(s)", "motivo_do_modo_texto": null}]` |
| 1 | Q2 | 0 | 0 | 0 | 0 | `[]` |
| 1 | Q3 | 0 | 0 | 0 | 0 | `[]` |
| 1 | Q4 | 0 | 0 | 0 | 0 | `[]` |
| 1 | Q5 | 1 | 0 | 1 | 0 | `[{"modo": "sql", "caminho": "0.definicao", "situacao": "mascarado em 1 trecho(s)", "motivo_do_modo_texto": null}]` |
| 1 | Q7 | 0 | 0 | 0 | 0 | `[]` |
| 1 | Q8a | 1 | 0 | 3 | 0 | `[{"modo": "sql", "caminho": "0.definicao", "situacao": "mascarado em 1 trecho(s)", "motivo_do_modo_texto": null}]` |
| 1 | Q8b | 1 | 0 | 2 | 0 | `[{"modo": "sql", "caminho": "1.indexdef", "situacao": "mascarado em 1 trecho(s)", "motivo_do_modo_texto": null}]` |
| 1 | Q9 | 1 | 0 | 2 | 0 | `[{"modo": "sql", "caminho": "11.column_default", "situacao": "mascarado em 1 trecho(s)", "motivo_do_modo_texto": null}]` |
| 1 | Q16 | 0 | 0 | 0 | 0 | `[]` |
| 3 | Q10 | 1 | 0 | 0 | 0 | `[{"modo": "texto", "caminho": "2.kind", "situacao": "mascarado em 1 trecho(s)", "motivo_do_modo_texto": null}]` |
| 3 | Q10b | 2 | 0 | 0 | 0 | `[{"modo": "texto", "caminho": "2.kind", "situacao": "mascarado em 1 trecho(s)", "motivo_do_modo_texto": null}, {"modo": "texto", "caminho": "2.para", "situacao": "mascarado em 1 trecho(s)", "motivo_do_modo_texto": null}]` |
| 3 | Q11 | 0 | 0 | 0 | 0 | `[]` |
| 3 | Q12 | 0 | 0 | 0 | 0 | `[]` |
| 3 | Q14 | 0 | 0 | 0 | 0 | `[]` |
| 3 | Q15 | 0 | 0 | 0 | 0 | `[]` |
| 4 | Q13a | 7 | 1 | 0 | 0 | `[{"modo": "texto", "caminho": "0.comando", "situacao": "mascarado em 2 trecho(s)", "motivo_do_modo_texto": null}, {"modo": "texto", "caminho": "1.comando", "situacao": "mascarado em 2 trecho(s)", "motivo_do_modo_texto": null}, {"modo": "texto", "caminho": "1.url_sem_parametros", "situacao": "mascarado em 1 trecho(s)", "motivo_do_modo_texto": null}, {"modo": "texto", "caminho": "2.comando", "situacao": "mascarado em 4 trecho(s)", "motivo_do_modo_texto": null}, {"modo": "texto", "caminho": "2.url_sem_parametros", "situacao": "mascarado em 1 trecho(s)", "motivo_do_modo_texto": null}, {"modo": "texto", "caminho": "3.comando", "situacao": "omitido inteiro", "motivo_do_modo_texto": null}, {"modo": "texto", "caminho": "4.jobname", "situacao": "mascarado em 1 trecho(s)", "motivo_do_modo_texto": null}]` |
| 4 | Q13b | 4 | 0 | 0 | 0 | `[{"modo": "texto", "caminho": "0.jobname", "situacao": "mascarado em 1 trecho(s)", "motivo_do_modo_texto": null}, {"modo": "texto", "caminho": "1.retorno", "situacao": "mascarado em 1 trecho(s)", "motivo_do_modo_texto": null}, {"modo": "texto", "caminho": "2.retorno", "situacao": "mascarado em 2 trecho(s)", "motivo_do_modo_texto": null}, {"modo": "texto", "caminho": "4.retorno", "situacao": "mascarado em 1 trecho(s)", "motivo_do_modo_texto": null}]` |
| 4 | Q13c | 1 | 0 | 0 | 0 | `[{"modo": "texto", "caminho": "4.jobname", "situacao": "mascarado em 1 trecho(s)", "motivo_do_modo_texto": null}]` |
| 4 | Q15c | 0 | 1 | 0 | 0 | `[{"modo": "texto", "caminho": "0.itens.1.valor", "situacao": "omitido inteiro pela própria consulta", "motivo_do_modo_texto": null}]` |

## 7. Nota: palavras DDL acusadas pelo sqlparse em `teste-mascara.sql`

O analisador léxico do sqlparse perde a sincronia em literais `E''` com barras invertidas da lista de casos e passa a ler texto de dentro dos literais como código. Todas as ocorrências estão dentro da lista `VALUES` de casos fictícios (entrada dos testes), não em comandos. O `scan.py` (que remove literais e comentários pela gramática do PostgreSQL) não acha nenhum comando, e o arquivo rodou com `default_transaction_read_only = on`. Contexto de cada ocorrência:

- `', 'definicao', '', 'corpo SQL padrão (BEGIN ATOMIC) deparseado: literal AS nome forte', 'CREATE OR REPLACE FUNCTION pub`
- `nto', 'definicao', '', 'único contexto sensível é o nome da função que devolve literal', 'CREATE OR REPLACE FUNCTION pub`
- `', 'h := jsonb_build_object(''Authorization'', ''Bearer '' || ''rzbearercat''); execute ''alter role app_user password '`

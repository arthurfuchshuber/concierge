# Registro de migrations aplicadas em produção (GOV-MIGRATIONS-01.3, P3-A)

Uma linha por aplicação em produção feita com o pacote de `tools/migrations/pacote-aplicacao.mjs`. Este registro guarda só metadados. Nunca entram dados de hóspede, credenciais, URLs com senha nem saída de produção.

Fluxo:
1. Gerar o pacote: `node tools/migrations/pacote-aplicacao.mjs supabase/migrations/<arquivo>.sql`.
   - É um único comando: aplica a migration e grava a versão em `supabase_migrations.schema_migrations` na mesma transação.
2. O titular autoriza e aplica o pacote no editor SQL do Lovable.
3. Verificação posterior, só leitura:
   - a pós-condição da migration;
   - a linha do histórico, com `version`, `name` e o md5 de `statements` iguais aos do pacote.
4. Acrescentar a linha abaixo, por PR.

| versão | arquivo (sha256) | commit da migration | ambiente | aplicada em (UTC) | responsável | pós-condição | evidência |
|---|---|---|---|---|---|---|---|
| 20261217070000 | `20261217070000_h3c_s2_guide_access_logs_update_por_coluna.sql` (cc7041e034b87e6e7a30aeb20a1a370585db25dfa945394f87d5e241ce82e672) | bf521c1e8 | produção | 2026-12-17 ~11:12 | titular (editor SQL do Lovable); conferência pós-aplicação: Trilha A (autoral, não independente) | UPDATE da tabela revogado; UPDATE só na coluna `guest_arrival_time` (conferido por catálogo) | registro privado fora do GitHub (hardening/h3c/saida-prod) |
| 20261217090000 | `20261217090000_h4_truncate_revoke_anon_authenticated.sql` (25cf2529d47c010b7f14a6cd2c0c2a4b8c8ef8fc40615174f28cbc8000972672) | a96701d72 | produção | 2026-12-17 ~12:33 | titular (editor SQL do Lovable); conferência: Trilha A (autoral) | 0 tabelas com TRUNCATE para `anon`/`authenticated`; `service_role` com os grants esperados | registro privado fora do GitHub (hardening/h4/saida-prod) |
| 20261217060000 | `20261217060000_h4_1_versiona_gatilho_preco_limpeza.sql` (084010e6222483bf84bd7954fbd02e15358af8ebca0514916fae92f7f2d24fe7) | d12a96680 | produção | 2026-12-17 ~21:06 | titular (pacote aplica = confere + registra); conferência: Trilha A (autoral) | objetos já existiam idênticos; versão registrada com `statements` igual ao arquivo; função e gatilho inalterados | registro privado fora do GitHub (sql-para-aplicar) |
| 20261217080000 | `20261217080000_drift04_versiona_guardas_guest_arrival_status.sql` (5af3db789222325d5641ac79545160a05c8234dd41a26c262d91a8e6c1ff1537) | c3d8fcb7d | produção | 2026-12-17 ~21:06 | titular (pacote aplica = confere + registra); conferência: Trilha A (autoral) | corpos e gatilhos dos três guardas idênticos à fotografia; versão registrada com `statements` igual ao arquivo | registro privado fora do GitHub (sql-para-aplicar) |
| 20261229110000 | `20261229110000_rls_acesso_uma_vez_por_consulta.sql` (77ccbd50116493020da5add3574e668d3f48acefc864405220e980df24325e02) | c2927cf6f | produção | 2026-12-29 | titular (editor SQL do Lovable); registro no histórico rodado por ele em 30/12; conferência: Claude (autoral) | nenhuma política de `public` chama as duas conferências linha a linha; acesso igual ao anterior (42 pares, 0 diferença) | leitura de `schema_migrations` em 30/12 (nome `rls_acesso_uma_vez_por_consulta`) |

Nota (24/12/2026): linhas reconstruídas a partir dos registros privados da época; os horários são aproximados. O commit é o que introduziu o arquivo na `main`. Aplicadas em produção sem este fluxo e sem registro no histórico (objetos presentes, nada a aplicar): `20261217030000` (H2-R1), `20261217180000` (blindagem do coanfitrião) e `20261217200000` (guarda de plano); a paridade contínua (GOV-MIGRATIONS-01.4) é quem deve classificá-las. Não verificado de novo em produção em 24/12.

Nota (26/12/2026): o registro das três versões acima (`20261217030000`, `20261217180000`, `20261217200000`) é feito por um bloco único gerado por `tools/migrations/registro-sem-reexecutar.mjs curto`. Nessas três linhas, `statements` guarda só uma referência (o caminho do arquivo e o SHA-256 dele), **não SQL executável**: nenhuma rotina executa esse campo. A conferência que antecede o registro prova a **paridade atual** entre o catálogo e o arquivo versionado; ela **não prova quando, nem por quem, a migration foi aplicada**. Rodar o bloco continua sendo do titular, e o bloco não cria nem altera objeto algum.

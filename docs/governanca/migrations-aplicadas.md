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

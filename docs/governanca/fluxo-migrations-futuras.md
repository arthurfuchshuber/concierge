# Fluxo de migrations futuras (GOV-MIGRATIONS-01.3-P6)

Procedimento PRETENDIDO, ainda não executado de ponta a ponta. Decisão de base: `supabase/migrations` é o único caminho canônico; `drizzle/migrations` está congelado (GOV-MIGRATIONS-01.2).

## Passos
1. A migration nasce em `supabase/migrations/<AAAAMMDDHHMMSS>_<nome>.sql` (versão timestamp, nunca em `drizzle/migrations`).
2. O SQL completo, comentado e revisado é entregue ao titular na mensagem, antes de qualquer aplicação. Nada é aplicado automaticamente.
3. A aplicação usa o pacote de duas etapas inseparáveis (`tools/migrations/pacote-aplicacao.mjs`): conferir o estado e registrar a migration.
4. Depois da aplicação, registrar versão, SHA-256, commit, ambiente, data UTC, responsável, pós-condição e evidência em `docs/governanca/migrations-aplicadas.md` (sem PII nem segredos).
5. O Lovable pode gravar o diário do Drizzle (`drizzle/migrations/meta/_journal.json`); o alerta de congelamento o sinaliza para tratamento antes de qualquer bloqueio.

## O que foi ensaiado e o que não foi
- Ensaiado em 24/12/2026 no GitHub (PR descartável, fechado sem merge): o job `Congelamento do Drizzle (alerta)` disparou sozinho, sem aprovação manual de workflow, rotulou o `.sql` novo como ADIÇÃO ("mover para supabase/migrations") e o diário como MODIFICAÇÃO, e terminou com sucesso (alerta, sem bloquear).
- NÃO ensaiado: aplicação de SQL em banco, registro em `schema_migrations`, falha durante a aplicação, recuperação de interrupção e pós-condições. Motivo: não existe ambiente de banco não produtivo (o único projeto Lovable é produção).
- Portanto o fluxo NÃO está validado em banco. O bloqueio obrigatório do alerta continua dependendo de decisão separada do titular.

# Governança do desenvolvimento do ConciergeIA

Documento oficial das regras permanentes do fluxo de desenvolvimento. Uma regra nova entra como seção nova, com data e origem. Uma regra substituída permanece no documento, marcada como substituída, para preservar o histórico.

## Branch principal de integração

A branch principal de integração do projeto é `main` (branch padrão do repositório `arthurfuchshuber/concierge`). O Lovable e a produção partem dela.

## GOV-1 — Integração automática de fases concluídas (11/12/2026)

Origem: diretriz do titular de 11/12/2026, 12:17 (America/Sao_Paulo).

1. Toda fase ou subfase formalmente concluída é integrada automaticamente na `main` por merge, sem pedido adicional de autorização, desde que todos os critérios de conclusão dessa fase estejam comprovadamente satisfeitos.
2. Antes do merge, é obrigatório:
   - confirmar que todos os critérios de aceitação foram atendidos;
   - confirmar que os testes e verificações exigidos foram executados e aprovados;
   - confirmar que não há bloqueadores nem pareceres independentes pendentes, quando exigidos;
   - preservar artefatos, hashes, histórico e rastreabilidade;
   - executar as verificações necessárias para evitar regressões;
   - registrar o commit de origem, o commit resultante e o resultado do merge.
3. Se qualquer critério não for atendido, a fase permanece aberta e não é integrada.
4. Esta autorização vale somente para o merge de fases concluídas. Não autoriza deploy, publicação em produção, migrações de banco, alterações de secrets nem outras operações operacionais. Migrations continuam sendo aplicadas pelo titular no Lovable.
5. Uma restrição explícita da diretiva de uma etapa (por exemplo, "não realizar merge da branch atual") prevalece sobre esta regra naquela etapa.
6. Uma fase que dependa de parecer independente (como as etapas do H3-b/R10) só é considerada concluída depois desse parecer. A verificação feita pelo próprio autor não substitui o parecer independente.

### Registro de cada merge

Cada merge feito sob a GOV-1 registra, na descrição do pull request ou no relatório da fase:

| campo | conteúdo |
|---|---|
| Fase | identificação da fase ou subfase |
| Critérios | lista dos critérios de aceitação e a evidência de cada um |
| Testes | comandos executados e resultado |
| Pareceres | parecer independente exigido e sua referência, ou "não exigido" |
| Commit de origem | head da branch da fase |
| Commit resultante | commit de merge na `main` |
| Resultado | merge concluído, ou motivo da recusa |

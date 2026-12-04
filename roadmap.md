# Roadmap
- [x] Sincronização Channex: envio sem reenvios iguais, consulta de canal com cache, pausa respeitada, falha local explícita e fatos recalculados; leitura pública por evento após 30 min, sem aumentar varreduras Channex; 39 testes passaram.
- [ ] Cobertura integral de edição: cadastro atual não tem campos estruturados de controles de hóspedes/estadia; falta definir e implementar a edição desses dados, sem interpretar texto livre como autorização de alteração externa.
- [ ] Comprovação externa/reparo histórico: exige leitura autoritativa atual e teste controlado de edição + readback nos dois lados; nenhuma alteração OTA ou reparo de conteúdo foi executado. Consulta local: 13 conexões ativas completas, sem divergências de horários, livro de writeback vazio.
- [x] Corrigir corpo POST do proxy Channex e preservar texto/ID real: 16 testes passaram, sem novos envios a hóspedes; teste indevido explicado e resposta ao Evan preparada. Publicação ainda necessária.
- [x] B2: extrator sem testes, teto de 1600 e corte por frase/parágrafo; 1010 trechos, 762,09 → 752,89 KB, 22 truncados; 1 teste passou.
- [ ] B3: script build reduzido a 4096; compilação automática OK, mas build de produção manual proibido no ambiente, validação de memória pendente.
- [x] C: memória opcional ausente encerra ciclo sem consumir fila; 116 testes passaram em três arquivos.
- [ ] D: mecanismo recusou quatro DROP (ban-drop-table); criação manual em supabase/migrations também recusada, execução aguarda permissão do usuário.
- [x] Fase 1: unificar reservas Channex no código, preservar tabelas e validar regressões sem deploy.
- [ ] (removido com a IA antiga em 01/11/2026) horário combinado pela equipe e aviso de antecipação de check-in voltam na nova arquitetura de IA
- [x] Botão "Replicar" no Dossiê para campos permitidos
- [ ] Extrato do proprietário no Financeiro — aguarda definir regras de repasse (taxa de gestão, quem paga limpeza)

- [x] Excluir cadastros fora da Sigma: 14 logins, 33 imóveis e 87 arquivos exclusivos removidos; só Sigma + Arthur/Esther/Josieli (4 usuários, 13 imóveis, 4 vínculos ativos). Migração autorizada 0026 corrige replica identity sem ampliar publicação. Verificação global: zero referências UUID aos excluídos em colunas de usuário/tenant e zero property_id órfãos. 14 avisos enviados.
- [x] Remover vitrine e recriação automática do código/documentos internos; landing 393/1280px e Sigma autenticada após exclusão verificadas; 3 testes passaram.
- [ ] Aplicar a remoção da vitrine à versão publicada — depende da publicação pelo titular; versão anterior pode recriar a conta técnica se o antigo link for acessado. Backups históricos e registros externos não foram apagados e não são verificáveis nesta limpeza.

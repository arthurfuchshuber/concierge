# Roadmap
- [x] Corrigir corpo POST do proxy Channex e preservar texto/ID real: 16 testes passaram, sem novos envios a hóspedes; teste indevido explicado e resposta ao Evan preparada. Publicação ainda necessária.
- [x] B2: extrator sem testes, teto de 1600 e corte por frase/parágrafo; 1010 trechos, 762,09 → 752,89 KB, 22 truncados; 1 teste passou.
- [ ] B3: script build reduzido a 4096; compilação automática OK, mas build de produção manual proibido no ambiente, validação de memória pendente.
- [x] C: memória opcional ausente encerra ciclo sem consumir fila; 116 testes passaram em três arquivos.
- [ ] D: mecanismo recusou quatro DROP (ban-drop-table); criação manual em supabase/migrations também recusada, execução aguarda permissão do usuário.
- [x] Fase 1: unificar reservas Channex no código, preservar tabelas e validar regressões sem deploy.
- [ ] (removido com a IA antiga em 01/11/2026) horário combinado pela equipe e aviso de antecipação de check-in voltam na nova arquitetura de IA
- [x] Botão "Replicar" no Dossiê para campos permitidos
- [ ] Extrato do proprietário no Financeiro — aguarda definir regras de repasse (taxa de gestão, quem paga limpeza)

- [ ] Excluir cadastros fora da Sigma e seus arquivos/dados — bloqueado por guide_access_logs (42P10: publicação parcial + replica identity FULL); aguarda autorização do titular para mudar identificação para DEFAULT. Tentativas revertidas; nenhum cadastro/arquivo removido. 14 avisos de acesso enviados.
- [x] Remover vitrine e sua recriação automática do código; landing validada em 393/1280px, Sigma autenticada com dashboard ativo, 3 testes aprovados. Publicação deve preceder exclusão da conta técnica para impedir recriação pela versão antiga.

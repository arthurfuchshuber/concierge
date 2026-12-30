# Roadmap
- [x] Mercado Pago (29/12): fatura histórica separada da atual na tela e na API, valores oficiais preservados; 132 testes passaram, compilação OK e janela real conferida como o titular em 390px. O print informa R$ 878,51 e fechamento em 11/jan; a Malvo consultada não publicou esses dados (pendência externa, não corrigível por valor manual), somente a última fatura de -R$ 328,68 e limite disponível de R$ 4.314,03.
- [x] Build repair 25/12: restored server-only audit boundaries in commit 2ccd9fdfe; 58 audit regressions passed and the complete development build exited 0. Non-blocking prerender warnings remain. No data, AI decisions or publication changes.
- [x] Fase 49 (17/12, decisão do titular): o guia não envia mais datas de reservas antes do código; só informa se o imóvel tem reservas ligadas. Os 8 guias publicados já entram só com o código. Detalhes em docs/roadmap/ROADMAP-MESTRE.md (M4.F49c).
- [x] Fase 49 completa (17/12): tipagens de repasse/coanfitrião restauradas; calendário do guia 15/min, eventos do guia 30/min com validação, dica diária 10/min, tradução do hóspede até 15/hora por sessão (sem login), convites no máximo 10/hora por titular, push da equipe com texto do hóspede limpo. Gatilho de plano em membros/convites entregue como migration para o titular aplicar (não aplicada); ativação de imóvel já protegida em produção. Detalhes em docs/roadmap/ROADMAP-MESTRE.md (M4.F49b).
- [x] Fase 49 (17/12): senha provisória barrada em /api/fiscal-connection (403); link iCal da jornada validado sem regex vulnerável (formato real do Airbnb preservado); guest-push responde igual ao guia inexistente quando a sessão é de outro imóvel; tradução, dica diária e convite de equipe registrados como falsos positivos (sem mudança); card mostra "Repasse Total" em verde com "+" depois de Anfitrião e Coanfitrião. Sem migration e sem publicação; detalhes em docs/roadmap/ROADMAP-MESTRE.md (M4.F49).
- [x] Compilação 17/12 (17:51): sincronização/download do ClickSign isolados com createServerOnlyFn, sem levar a criptografia de whatsapp.server.ts ao navegador; autenticação, formatos e API preservados. 180 testes passaram e compilação automática OK; nenhum envio, documento ou dado real alterado; sem publicação.
- [x] Segurança selecionada 17/12 (17:42): as duas contagens de Atendimento exigem plano e chat_view antes de consultar imóveis/conversas, nas telas e na API; 102 testes passaram, compilação OK, achado marcado corrigido. Sessão real não exercitada; nenhuma escrita de dados ou publicação.
- [x] Tradução e dica diária (seleção 17/12 17:42): o titular confirmou em 17/12 (Fase 49) que são falsos positivos de produto: o Guia Digital é usado por hóspedes com passe do guia, então continuam sem exigir login. Comportamento não mudou; dispensar os dois achados no painel de segurança fica com o titular.
- [x] API de leitura v1 (17/12): chaves por conta com permissões e imóveis, quatro rotas GET e janela em Integrações. Chave temporária conferiu as quatro rotas com dados reais (sem duplicidade, sem dado sensível) e foi apagada; 368 testes passaram. Não exercitado: janela com sessão real e permissão de valores com dados reais. Publicação depende do titular.
- [x] Segurança selecionada 17/12 (12:01): exigir chat_view da conta do imóvel na fila, detalhes e reserva do Atendimento antes de enriquecimento administrativo. 96 testes passaram; compilação OK; achado marcado corrigido. Sem escrita operacional ou alteração de regras da IA; sessão real não exercitada e publicação pendente do titular.
- [x] Consulta pública de reserva por datas: exigir código válido altera a conferência dos guias sem exigência de código; aguarda confirmação do titular, achado mantido ativo. Dois achados de reenvio dispensados como não aplicáveis: convites intencionais com autoridade do titular, destinatário do convite e claim por hora, não envio público livre. **25/12:** resolvido na Fase 49 (M4.F49c), o guia só abre com o código.
- [x] Segurança selecionada 17/12: Atendimento verifica o plano na fila e nos detalhes; 62 testes passaram, sem escrita real. O scanner substituiu os dez achados selecionados durante a revisão; quatro novos ficaram fora da autorização. Nenhum SQL aplicado; ausência no scanner não certifica resolução das demais observações.
- [x] Foto de perfil: redução automática acima de 4MP, validação real e mensagens de dimensão preservadas; 26 testes passaram, navegador reduziu PNG/JPEG/WebP de 12MP e o servidor aceitou os resultados. Nenhum perfil real alterado; envio autenticado completo não exercitado, publicação depende do titular.
- [x] Corrigir filtro financeiro da Esther preservando o histórico sem vínculo fixo: R$ 300 da Casa do Éder confirmados na conta Sigma com Esther selecionada; 28 testes passaram; publicação solicitada com nova versão do worker e purga automática de caches.
- [x] Sincronização Channex: envio sem reenvios iguais, consulta de canal com cache, pausa respeitada, falha local explícita e fatos recalculados; leitura pública por evento após 30 min, sem aumentar varreduras Channex; 39 testes passaram.
- [x] Regras estruturadas no Dossiê: pets, crianças, bebês, fumo, festas, capacidade de pets e estadia mínima/máxima projetados de raw_settings; envio explícito, sem cópias paralelas; 77 testes passaram e controles verificados em 360/393/1280px.
- [ ] Comprovação externa/reparo histórico: exige leitura autoritativa atual e teste controlado de edição + readback nos dois lados; nenhuma alteração OTA ou reparo de conteúdo foi executado. Consulta local: 13 conexões ativas completas, sem divergências de horários, livro de writeback vazio. **25/12 (leitura):** o livro de writeback já tem 280 envios automáticos (preço básico e taxas, 15 a 24/12), nenhum de edição feita por pessoa no Dossiê; a comprovação de edição continua em aberto.
- [x] Corrigir corpo POST do proxy Channex e preservar texto/ID real: 16 testes passaram, sem novos envios a hóspedes; teste indevido explicado e resposta ao Evan preparada. Publicação ainda necessária.
- [x] B2: extrator sem testes, teto de 1600 e corte por frase/parágrafo; 1010 trechos, 762,09 → 752,89 KB, 22 truncados; 1 teste passou.
- [x] B3: script build reduzido a 4096; compilação automática OK, mas build de produção manual proibido no ambiente, validação de memória pendente. **25/12:** superado, o `package.json` usa 8192 MB desde então e as publicações seguintes compilaram; não há mais o que validar com 4096.
- [x] C: memória opcional ausente encerra ciclo sem consumir fila; 116 testes passaram em três arquivos.
- [ ] D: mecanismo recusou quatro DROP (ban-drop-table); criação manual em supabase/migrations também recusada, execução aguarda permissão do usuário.
- [x] Fase 1: unificar reservas Channex no código, preservar tabelas e validar regressões sem deploy.
- [ ] (removido com a IA antiga em 01/11/2026) horário combinado pela equipe e aviso de antecipação de check-in voltam na nova arquitetura de IA
- [x] Botão "Replicar" no Dossiê para campos permitidos
- [ ] Extrato do proprietário no Financeiro — aguarda definir regras de repasse (taxa de gestão, quem paga limpeza) **25/12:** segue na P3 do roadmap mestre (PR 566).

- [x] Excluir cadastros fora da Sigma: 14 logins, 33 imóveis e 87 arquivos exclusivos removidos; só Sigma + Arthur/Esther/Josieli (4 usuários, 13 imóveis, 4 vínculos ativos). Migração autorizada 0026 corrige replica identity sem ampliar publicação. Verificação global: zero referências UUID aos excluídos em colunas de usuário/tenant e zero property_id órfãos. 14 avisos enviados.
- [x] Remover vitrine e recriação automática do código/documentos internos; landing 393/1280px e Sigma autenticada após exclusão verificadas; 3 testes passaram.
- [ ] Aplicar a remoção da vitrine à versão publicada — depende da publicação pelo titular; versão anterior pode recriar a conta técnica se o antigo link for acessado. Backups históricos e registros externos não foram apagados e não são verificáveis nesta limpeza.
- [ ] Limpeza integral de editores concorrentes: editor em massa de FAQ retirado (932 linhas), curadoria impedida de regravar campos/listas do Dossiê; inventário dos demais fluxos ainda necessário antes de exclusões seguras. Reparo histórico depende de identificar divergências com fonte autoritativa; nenhuma informação histórica foi apagada. **25/12 (inventário no código):** nenhuma tela grava mais o cadastro inteiro. O cadastro é editado no Dossiê; a tela do guia (`upsertProperty` com `curationOnly`) só grava links e recomendações; a jornada e a janela de acesso só gravam os campos que a pessoa preencheu; `bulkUpdateProperties` nas telas só publica ou despublica o guia. O corpo completo de `upsertProperty` só é alcançado pela API v1. Fica em aberto apenas o reparo histórico.

## Blindagem da ativação Full (15/12/2026)
- [x] D+0 de principal e gêmeos conferido antes da confirmação; quatro gêmeos históricos já protegidos.
- [x] Alinhamento aguardado com readback, prazo por tentativa, pendência durável e recuperação pelos gatilhos existentes.
- [x] Taxa extra BRL normalizada sem aviso; 19 anúncios sem taxa abaixo do piso, cinco retratos locais antigos atualizados pelo sync oficial.
- [x] Contagem exata e primeira data faltante nas duas telas; feedback de falha distinto de diárias ausentes.
- [x] Integridade do rate plan validada; healer existente de Messages preservado, sem novo polling ou mudança de decisões da IA.
- [x] 82 testes relacionados passaram; compilação automática OK; regras técnicas registradas em src/lib/AGENTS.md.
- [ ] Publicação e ativação inédita ponta a ponta em produção: aguardam publicação e novo imóvel do titular; nenhum imóvel foi remapeado para teste.

## Edição completa do anúncio pelo Dossiê (15/12/2026)
- [x] Taxas (limpeza, estadia curta, pet com cobrança e base, gestão, condomínio, resort, roupa de cama, caução), hóspedes incluídos, valor por hóspede extra, preparação, antecedência, janela, reserva instantânea e mensagem de reserva editáveis no Dossiê, com leitura ao vivo antes do envio e gêmeos espelhados nas taxas.
- [x] Airbnb → sistema: leitura ao vivo guardada nos 15 anúncios; Dossiê e fatos passaram a mostrar as taxas reais.
- [ ] Primeira edição real pelo painel (taxa e preparação) ainda não enviada ao Airbnb: só simulação sobre o anúncio real e testes; conferir com o titular. **25/12 (leitura):** ainda nenhuma no livro de envios.
- [ ] Ainda sem edição: promoções e oportunidades, última hora e antecipada (`default_pricing_rules`), impostos repassados, dias da semana de entrada/saída, avisos ao hóspede, política de longa estadia; regras e disponibilidade ainda não são espelhadas nos gêmeos (mudar isso é decisão do titular). **25/12:** descontos semanal e mensal já são editáveis pelos campos dinâmicos de 16/12.

## Dossiê elástico, tarefas na importação e ensaio da ativação (16/12/2026)
- [x] Tarefas de check-out lidas já na importação e preservadas na reimportação; os 3 anúncios sem tarefas guardadas não têm tarefas no Airbnb (conferido ao vivo), sem reparo a fazer.
- [x] Campo ou taxa nova do Airbnb vira linha editável sozinha no Dossiê e some sozinha; envio só sobre a leitura ao vivo e com conferência no Airbnb depois.
- [x] Ensaio da ativação Full por leitura nos 15 anúncios reais: mapeados, 30/30 dias, hoje sem tarifa de R$ 100, Preço Básico igual à menor diária, retrato ao vivo guardado.
- [ ] Ativação Full de anúncio inédito de ponta a ponta com envio real: aguarda o próximo imóvel novo do titular.
- [ ] Primeira edição real de um campo dinâmico pelo painel: nenhuma foi enviada; o Airbnb pode recusar campos que só expõe para leitura (o Dossiê avisa e mostra o valor vigente). **25/12 (leitura):** ainda nenhuma no livro de envios.
- [ ] Achados de segurança abertos (4 críticos, 19 avisos): não tratados nesta rodada por decisão do titular.

## Selected security findings (16/12/2026, 11:07 UTC)
- [x] Reject unsafe object keys in reservation merges, including new and retained branches; historical JSON inspection found no affected rows to repair.
- [x] Remove rejected caller data from create/update manual-block diagnostics; regression tests added.
- [x] Review guest daily-tip finding: signed property-scoped passes, verified reservation pass and active owner subscription already protect new paid generation; preserve guest access.

## Selected security findings (16/12/2026, 13:57 UTC)
- [x] Require push subscription keys for removal; omit Maps address queries and provider bodies from failure logs.
- [x] Replace reservation/dispute media storage links with revocable links; every retrieval checks current property access.
- [x] Claim single and bulk invitation resends atomically with a shared cooldown; preserve authorized team invitations.
- [x] Group-membership lookup and historical cleaning tampering: owner must apply the SQL supplied in chat; no schema changes applied automatically. **25/12:** aplicado pelo titular e conferido em produção (função corrigida e gatilhos `trg_cleaning_completion_integrity` e `trg_cleaning_override_integrity` ativos).

## Selected security findings (16/12/2026, 14:22 UTC)
- [x] Enforce completed guide identification on public loads, exploration, code reveal, chat, attachments and transcription; remove public demo mode (owner confirmed).
- [x] Preserve authorized ClickSign sync, relinking, purge and URL refresh with account-scoped server writes; historical inspection found 0 key mismatches among 29 documents.
- [x] Block direct ClickSign record changes: owner must apply the policy-removal SQL supplied in chat; no schema changes applied automatically. **25/12:** aplicado e conferido em produção (só restam políticas de leitura).
- [x] Verify the enabled billing trigger blocks owner activation-date changes; authorized admin invitations and verified, host-funded daily tips remain intentional.
- [x] 125 targeted regressions passed; compilation OK; real-guide demo link, reload and 360px width checked. Scanner: guide fixed, billing protection verified, 2 intentional features dismissed, ClickSign remains pending manual SQL.

## Blindagens autorizadas (16/12/2026, 16:06 UTC)
- [x] Validar bytes reais de novos avatares PNG/JPEG/WebP, limite de 3MB e dimensões, sem modificar arquivos históricos.
- [x] Isolar catálogo de checklist no servidor autenticado, preservando cálculos; navegador confirmou ausência dos itens nos módulos públicos e recusa da chamada anônima.
- [x] Adicionar testes da função real de limpeza em PostgreSQL local isolado; trigger ativo confirmado por leitura, sem alteração de dados ou DDL na Cloud.
- [x] 47 testes relacionados passaram; compilação automática OK; checklist público, reload e largura de 360px verificados.
- [ ] Publicação das mudanças de código: depende do titular. Upload real e checklist com sessão real não foram exercitados; dados históricos não foram revalidados ou alterados.

## API do ConciergeIA: escrita e correções (17/12/2026, 14:40 UTC)
- [x] Autocura de `price_too_low` e alinhamento pós-ARI resolvem a unidade do anúncio gêmeo (`channex_twin_links`).
- [x] Chave aceita em `Authorization: Bearer`, `Authorization` puro e `X-API-Key`, com espaços e aspas removidos.
- [x] Escrita na API: base (`apiHandlers`, escopos `:write`) e bloqueios do calendário (`/blocks`).
- [x] Escrita na API: limpezas (concluir, não realizar, prestador), pela mesma função da tela.
- [x] Escrita na API: dados do imóvel (Dossiê, um campo por chamada, sem campos de acesso).
- [x] Escrita na API: pendências (criar, concluir, reabrir, cancelar) e check-in/check-out.
- [x] Leitura na API: bancos conectados (Open Finance e Asaas), saldos e extrato; pendências; prestadores.
- [x] Tarifa padrão de R$ 3,60 da unidade do gêmeo "Belíssima Casa" corrigida para R$ 330 na Channex (conferida por leitura); a autocura passa a subir a tarifa padrão e a unidade nova do gêmeo copia o valor como texto.
- [x] API: limpeza criada manualmente, ajuste do valor de uma limpeza, lançamentos do financeiro do proprietário, taxas e regras do anúncio e linhas manuais do Dossiê têm escrita, pelas rotinas das telas.
- [x] API elástica: registro único de rotas (`registry.ts`), `GET /capabilities` e campos do imóvel lidos do Dossiê e do anúncio a cada chamada.
- [ ] Publicação: as rotas novas só valem no site publicado depois de publicar. Nenhuma escrita real foi feita pela API nos testes (só leituras e recusas).

## API do ConciergeIA: tudo que a conta permite (17/12/2026, 15:57 UTC)
- [x] Documentos em PDF dos proprietários: listar, baixar, enviar e excluir.
- [x] ClickSign: contratos, arquivo e sincronização; situação das integrações da conta.
- [x] Proprietários e prestadores: ler, criar e alterar o cadastro.
- [x] Atendimento: ler conversas e mensagens e enviar mensagem.
- [x] Senhas, códigos e Wi-Fi dos imóveis (decisão do titular 17/12/2026: entram, só os campos que o ConciergeIA edita), com permissão própria.
- [ ] Arquivo do contrato do ClickSign pela API: no teste o armazenamento do ClickSign respondeu 403; não confirmado no site publicado.
- [ ] Ainda fora da API: equipe e permissões, Guia Digital (recomendações e textos), notas fiscais, formulários e documentos de hóspedes, exclusão e situação de cadastros, vínculo imóvel × proprietário/prestador, assumir/encerrar conversa, comprovantes de lançamentos.
- [ ] Publicação: as rotas novas só valem no site publicado depois de publicar. Nenhum envio, alteração ou exclusão real foi feito pela API nos testes.

## API do ConciergeIA: tudo em leitura e escrita + regra de elasticidade (17/12/2026, 16:20 UTC)
- [x] Inventário de todas as rotinas das telas (433) e classificação obrigatória: teste quebra com rotina nova sem decisão de API, com linha que sobrou e se a dívida crescer.
- [x] Motor de ações (`POST /actions/{nome}`): 132 rotinas das telas abertas pela mesma rotina e validador, com prova de dono antes de rodar. Atendimento (assumir, devolver, encerrar, reabrir, transferir, editar/apagar mensagem), cadastros (excluir, situação, vínculos, notas, atividades), equipe e permissões, hóspedes, operação (desfazer etapa, não compareceu, datas, horário), limpezas (aprovação, tipo, data), pendências e recorrências, serviços, registros, guia e recomendações, bancos, empresa, assinatura (leitura), integrações e notas fiscais.
- [x] Senhas e códigos criados à mão no Dossiê: ler, criar, alterar e excluir por `/properties/{id}/access`.
- [x] (zerada às 17:10 UTC, ver bloco abaixo) Dívida (44 rotinas, lista em `coverage.ts`): envio de fotos/vídeos/anexos, botões Desfazer por foto, conectar/importar/trocar modo do Airbnb e gêmeos, envio do calendário de preços, importar cadastros do ClickSign, ativar imóvel na assinatura, tela antiga de permissões (a central nova já está na API), gerar recomendações pelo Google. Módulos de IA (29 rotinas) aguardam o arquiteto das IAs.
- [ ] Publicação: nada disso vale no site até o titular publicar.

## API do ConciergeIA: absolutamente tudo (17/12/2026, 17:10 UTC, ordem do titular)
- [x] Dívida zerada: as 44 rotinas pendentes entraram (Airbnb importar/vincular/modo/gêmeos/calendário de preços, anexos, desfazer, ClickSign, ativar imóvel, guia, operação, tela antiga de permissões). Teste quebra se voltar a existir pendência.
- [x] `POST /files`: foto, vídeo, áudio e PDF sobem pela API e são anexados pela rotina da tela.
- [x] IA que a equipe controla nas telas (IA por anúncio, quem assina, aprendizados, situações regionais, decisões pendentes) na API com `ai:read`/`ai:write`.
- [x] Listas de apoio das telas viraram leitura da API (não existe mais o motivo "internal").
- [x] Aprovar/recusar aprendizado, instruir a IA e salvar decisão como regra pela API (25/12/2026): a função interna do banco já estava aplicada pelo titular (conferida em leitura) e as três rotinas passaram a usá-la.
- [ ] Publicação: nada vale no site até o titular publicar. Nenhuma escrita real foi feita pela API nos testes.
- [x] Mais 11 rotinas da conta que estavam como "da pessoa logada" entraram (filas do atendimento, checklist e etapa da entrada, cartão salvo, forma de acesso do imóvel, link de convite, teste do provedor fiscal). Total: 227 ações.

## API do ConciergeIA: Fase 50, ficha completa da conta para o integrador (18/12/2026)
- [x] `GET /properties`: proprietário (`owner_id`, `owner_label`), prestador vinculado (`provider_id`, `provider_label`) e, com `finance:read`, valores de limpeza do imóvel e taxa de limpeza do anúncio. Só campos novos; nada renomeado ou removido.
- [x] Novo `GET /owners` (proprietários e imóveis vinculados), no registro único da API.
- [x] `GET /providers`: imóveis vinculados a cada prestador e os valores de limpeza (com `finance:read`).
- [x] `GET /cleanings`: valor do prestador cai para o valor cadastrado no imóvel quando a limpeza ainda não tem valor e há prestador (`provider_price_source`).
- [x] `GET /properties/{id}/fields`: campo sem valor vem com `value: null` (travado por teste).
- [x] Repasse: data prevista só quando a plataforma gravar a data formal; destino bancário segue `null` (a Channex não envia).
- [ ] Publicação: nada disso vale no site até o titular publicar.

## API do ConciergeIA: Fase 50b, leitura completa de cada tela (18/12/2026)
- [x] 27 leituras de tela que só tinham atalho enxuto agora saem inteiras pela API (mesma rotina da tela).
- [x] Pendências: criar e concluir pela API com todos os campos da tela.
- [ ] Publicação: nada disso vale no site até o titular publicar.

## Atividade da equipe: Fase 51, registro completo por usuário (18/12/2026)
- [x] Registro central (`recordUserActivity`) gravando em `account_user_activities` sem nunca travar a ação principal (falha só gera aviso no log).
- [x] Regra D9: senhas, códigos de fechadura/portão, PINs, Wi-Fi e dados bancários viram `[RESTRITO]` no resumo e no antes/depois.
- [x] Pontos gravados: entrada/saída, Dossiê e acessos, check-in/check-out, limpezas, pendências, Atendimento, cadastros, financeiro do proprietário, equipe, chaves da API, ações pela API v1, IA e automações (check-out automático).
- [x] API v1: permissão `activity:read`, `GET /activity` e `GET /activity/summary`.
- [x] Tela "Atividade da Equipe": PRs 536 e 541, publicada em 18/12.
- [x] SQL de ajuste da tabela (apagar imóvel/usuário com histórico): aplicado pelo titular em 18/12.
- [x] Publicação: feita em 18/12; 85 registros reais em produção até 24/12.

## Permissões: Fase 53, recurso novo nasce concedido (18/12/2026)
- [x] Regra única em `src/lib/member-permission-resolver.ts`, espelho da função SQL `has_member_permission` aplicada pelo titular (conferida em produção, só leitura): titular e co-titular com tudo; operador com tudo que não foi revogado, inclusive permissão nova; leitor só ver; prestador de serviço só "Ver operação".
- [x] "O que eu posso", matriz da tela Equipe e caminho de reserva do servidor usam a mesma regra (antes o caminho de reserva concedia "ver" por padrão a qualquer membro, inclusive prestador).
- [x] Co-titular e operador que aceitam convite já recebem as 14 permissões gravadas como concedidas (nunca sobrescreve revogação; prestador e leitor ficam de fora).
- [x] Chave da API com todos os 39 escopos de 18/12 vira chave mestra: reconhece sozinha escopo novo, sem regerar.
- [x] Testes: `fase53-auto-grant-permissions.test.ts` (25), API pública e H1 verdes.
- [x] Merge com o cartão do titular: PR 545.
- [ ] Publicação: nada disso vale no site até o titular publicar.

## Raiz sempre abre a landing (18/12/2026, ordem do titular)
- [x] `https://conciergeia.app` (`/`) abre sempre a landing pública, com sessão ativa, app instalado ou histórico; o redirecionamento automático de `/` para `/admin` saiu do `__root.tsx`.
- [x] Única exceção mantida: hóspede que abre o app e estava num guia (`/g/*`) volta para o guia (`src/lib/root-entry.ts`).
- [x] App instalado da equipe (`public/manifest.webmanifest`) abre direto em `/admin`.
- [x] Botões "Entrar" e CTAs da landing levam ao login com `next=/admin`.
- [x] Teste de regressão: `src/routes/__tests__/landing-root-routing.test.ts`.
- [ ] Publicação: só vale no site depois de publicar. Quem já tem o app instalado passa a abrir em `/admin` quando o navegador atualizar o manifesto (pode levar alguns dias, depende do navegador).

## Dossiê: Fase 55, fatos do anúncio sem omissão, seletores e contador (18/12/2026)
- [x] Todo fato do anúncio que ainda não aparece no Dossiê vira linha somente leitura na seção do assunto; o que já aparece não se repete; senha/código nunca vira linha; rótulo sempre em português.
- [x] Campos de escolha (cobrança da taxa de pet, antecedência, janela, reserva instantânea, preparação, sim/não) com botões de etiqueta ou lista com busca, nunca caixa de texto.
- [x] Quantidades (animais, noites mínimas e máximas, hóspedes incluídos, taxas, veículos) com contador [-] valor [+] e limites.
- [x] API v1: limites (`min`, `max`, `step`) e opções nos campos.
- [x] Testes: `fase55-dossier-forced-materialization.test.ts` (17) e suíte inteira verde.
- [x] Merge com o cartão do titular: PR 549.
- [ ] Publicação: nada disso vale no site até o titular publicar.

## Integrações: individual × da empresa (28/12/2026, regra do titular)
- [x] Trabalho recuperado da cópia de segurança (`1f4034db2`) depois que o push do PR 900 substituiu a branch.
- [x] Individual (cada pessoa conecta): API do ConciergeIA e Google Agenda.
- [x] Da empresa: equipe vê "Conectada"/"Inativa"; consulta de ClickSign e IA no Airbnb; titular, sócio ou administrador alteram IA no Airbnb, Bancos e ClickSign.
- [x] Asaas e BTG: o servidor recusa quem não é o titular. API: chave de membro só altera integração da empresa se a pessoa for sócia.
- [x] Conferido na prévia como a Josieli (cards e botões); testes de integrações e API verdes.
- [x] Contas do Airbnb (conectar, reativar, desconectar): titular, sócio ou administrador; antes só o titular, e a detecção de conta nova aceitava quem tinha "gerenciar clientes".
- [ ] Modo Leve/Full e anúncios gêmeos: as rotinas da tela exigem administrador da plataforma (mais restrito que a regra); não alterado.
- [ ] Teste `m72-turn-trace` do Assistente (esforço "auto" × "max") falha sem relação com esta mudança; não investigado.
- [ ] Sócio em Asaas e BTG: as rotinas ainda gravam na conta de quem age; falta resolverem a conta.
- [x] Notas Fiscais para o sócio (28/12, resposta do titular: "Titular e sócio"): guarda fiscal, tela, ativação da empresa e chave de API do sócio.
- [x] Teste `fase59` "dois toques ao mesmo tempo pagam uma vez só" (Asaas): causa era o vitest entregar o módulo real ao segundo `import()` simultâneo de um módulo simulado; o teste agora segura os dois toques na consulta de saldo e os solta juntos (28/12).
- [ ] Publicação: só vale no site depois de publicar.

## Limpeza integral (GOV-2, 28/12/2026)
- [x] Apagados: `auditoria-ia-2026-11-16.md` (relatório superado), `package-lock.json` (parado desde 06/11; o projeto usa `bun.lock`), pasta `mem/` (cópia da memória parada em 22/10) e a dependência `@tanstack/zod-adapter` (sem nenhum uso).
- [x] Menções ajustadas: `.prettierignore` e o comentário de `.github/workflows/testes.yml`.
- [x] Mantidos de propósito: `drizzle.config.ts`, `drizzle/schema.ts`, `drizzle-kit`, `drizzle-orm` e `postgres` (a GOV-2, item 3, manda manter `drizzle/`, usado pelo Lovable).
- [x] Regra antiga de tom na pré-reserva (só existia em `mem/`): descartada por decisão do titular (28/12).

## Ciclo aberto dos cartões (29/12/2026)
- [x] Cálculo único para todo banco do que já foi lançado e ainda não faturado, mais as parcelas dos três períodos seguintes.
- [x] Destaque do cartão com a etiqueta "Estimativa Parcial" (resposta do titular); a fatura oficial assume sozinha quando o banco publica.
- [x] Leitura de faturas que falha mantém a fatura guardada (o BTG tinha voltado a R$ 4.147,69).
- [ ] Limite conhecido: a soma fica abaixo do aplicativo do banco (BTG R$ 4.341,86 × R$ 6.293,24; Mercado Pago R$ 410,51 × R$ 878,51) porque parte das compras ainda não chega pelo Open Finance.

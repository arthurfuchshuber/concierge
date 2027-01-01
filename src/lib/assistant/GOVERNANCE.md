# Assistente do Painel (Copiloto Operacional) — GOVERNANÇA (contrato imutável)

Criado em 02/12/2026 por decisão do titular. Este arquivo é o CONTRATO de arquitetura e de regras de negócio do
Assistente do Painel (`src/lib/assistant/`, `src/lib/assistant-run.server.ts`, `src/components/assistant/`). Vale para
pessoas e agentes. É o análogo, para quem OPERA o sistema, do contrato da IA de atendimento ao hóspede
(`src/lib/guest-ai/GOVERNANCE.md`); os dois não se misturam: regra do hóspede não vale aqui e vice-versa.

**Regra de mudança.** Nenhuma refatoração de prompt, persona, ferramentas, custo ou interface pode violar, remover ou
relaxar um pilar deste contrato. Mudar um pilar exige decisão expressa do titular, registrada aqui com a data, ANTES
do código. Em conflito entre este arquivo e qualquer outro texto (prompt, `AGENTS.md`, comentário), vale este arquivo.

**Estado de cada regra.** O que o código ainda não cumpre fica em "Divergências registradas", sem fingir que já vale.

---

## Pilar 1 — Soberania de dados por origem

1. **Canais externos (Channex, Airbnb, OTAs): somente LEITURA e AUDITORIA.** A IA nunca altera datas de reservas
   oficiais, nome de hóspede nem tarifa externa por escrita direta no banco. Qualquer sincronização de volta passa
   pelos endpoints e webhooks oficiais da integração (fila ARI, `src/lib/channex-ari.server.ts`).
2. **Operação do SaaS (soberania local): mutação plena permitida** — Dossiê, tarefas e esteira, bloqueios manuais
   (`source='manual'`), previsões de chegada e saída, registros de mídia, despesas e faturas locais.

## Pilar 2 — Identidade e não-repúdio

1. Toda ação que muda dado, preparada ou executada pela IA, fica gravada com o `user_id` do operador logado, carimbo
   de data e hora do servidor e trilha em `audit_logs` (`assistant_action_prepared` / `assistant_action_executed`).
2. A IA nunca age como "sistema" anônimo quando atua em nome de uma pessoa: sem `user_id`, não há gravação.

## Pilar 3 — Isolamento de acesso por construção (RLS)

1. O assistente NUNCA usa o cliente administrativo (`supabaseAdmin`) para leitura de negócio nem para decidir nada. Toda
   ferramenta recebe o cliente autenticado da pessoa (`ctx.supabase`); o que o RLS não deixa ver, a IA não vê, e diz isso
   com naturalidade em vez de afirmar que o dado não existe (consulta vazia pode ser falta de acesso).
2. Exceções fechadas, nenhuma de negócio: (a) atribuição do custo à conta (`tenantOfUser`, só ids); (b) gravação do
   livro de custos (RPC `service_role`, só acréscimo); (c) leitura da credencial da conexão do PRÓPRIO usuário na
   agenda pessoal (`getConnectionKeyForUser(ctx.userId)`); (d) gravação da trilha de auditoria pelo escritor central
   (`audit-log.server.ts`, só acréscimo, depois de a ação ter sido autorizada com a sessão), alcançada pelo Assistente
   SÓ pela interface estreita `writeAssistantAudit(ctx, …)`: a identidade vem do contexto autenticado do servidor (o
   chamador não escolhe `user_id`) e a ação é uma da lista fechada `ASSISTANT_AUDIT_ACTIONS`; (e) contagem dos
   registros `assistant_image_generated` da PRÓPRIA pessoa para a cota diária de imagens, SÓ por
   `countOwnGeneratedImagesLast24h(ctx)` (ação e janela fixas, identidade do contexto; só contagem; falha = recusa).
   O Assistente nunca alcança `writeAuditLog` nem `countRecentAuditActions` direto (parecer do GPT de 17/12/2026,
   G6.4: estreita as exceções, não cria outra); (f) resolução do
   recorte de escopo da PRÓPRIA pessoa (`accessiblePropertyIds` → `filterVisiblePropertyIds` →
   `resolveSubjectSnapshot`): lê só o vínculo, os papéis e as residências de quem pergunta, e o resultado só RESTRINGE
   a lista de imóveis já lida com a sessão, nunca amplia acesso. Nenhuma delas autoriza outra decisão do Assistente
   nem vale para outra ferramenta ou para a IA de atendimento.
   - Decisão do titular, 17/12/2026 01:53 UTC (cartões no chat do projeto): "Permitir as duas exceções" (d e e,
     M7.5.10 AUDIT-NONREPUDIATION, PR #454) e "Permitir (só estreita o acesso)" (f, OPS-AUTHORITY-360 G1). Registrado
     antes do merge do código, como exige este pilar.
3. Teste de arquitetura (`__tests__/assistant-governance.test.ts`) quebra o build se um arquivo do assistente importar
   o cliente administrativo fora dessas exceções. A guarda transitiva (`__tests__/assistant-service-role-graph.test.ts`,
   OPS-AUTHORITY-360 G6) lê o código pela AST do TypeScript e monta o grafo de SÍMBOLOS alcançáveis a partir do
   Assistente (toda forma de importação: nomeada, default, namespace, `import()` desestruturado ou não, reexportação;
   toda forma de declaração: `function`, `const x = function`, arrow, classe e métodos, objeto e métodos). Exige, em
   lista fechada: os módulos alcançáveis que citam o cliente administrativo; as declarações com service role de cada
   módulo de exceção; os símbolos com service role alcançáveis por qualquer caminho (inclusive funções auxiliares de
   módulos intermediários); as portas de entrada de cada módulo de exceção (de (d)/(e), só a interface estreita);
   nenhuma importação por namespace, default ou `import()` sem desestruturar de módulo com service role; o escritor de
   serviço da reconciliação de estadias inalcançável e nenhum `viewerId` em código alcançável; e os pontos de chamada
   da interface estreita, cada um com a identidade do contexto do servidor (`ctx`, `context`, ou o `p` de
   `finishTurn`, que vem de `params.userId` do turno), provada pela AST como PARÂMETRO da função que chama, nunca
   variável local (que poderia ser fabricada). Os módulos restritos à importação nomeada são derivados do grafo
   (exceções e trânsito). Testes negativos cobrem cada forma de contorno. A leitura da
   agenda reconcilia com a sessão (definição técnica de escopo G5, aceita na revisão do GPT; não é decisão do
   titular). Mudar qualquer lista exige decisão do titular registrada aqui antes.

## Pilar 4 — Credenciais e dados pessoais (D9/D13 no painel)

1. Segredos (senha de fechadura, Wi-Fi, portaria) só chegam a quem tem permissão operacional no imóvel (RLS) e nunca
   entram em log, métrica, telemetria, resultado de ferramenta guardado ou texto de auditoria.
2. As ferramentas de consulta do Dossiê (`obter_dossie_imovel` e afins) continuam sem devolver segredo: as colunas de
   senha nem são lidas (`DOSSIER_SAFE_COLUMNS`).
3. Decisão do titular em 03/12/2026 (revisão do Pilar 4): o Assistente do Painel pode consultar as credenciais
   operacionais de um imóvel (`lock_code`, `gate_code`, `pin_code`, `wifi_password`, `access_mode`, instruções de
   fechadura e de portão) EXCLUSIVAMENTE pela ferramenta dedicada `consultar_credenciais_imovel`.
   - A leitura usa só o cliente do usuário logado (`ctx.supabase`), portanto o RLS decide: sem permissão no imóvel o
     banco não devolve a linha e a ferramenta recusa ("Imóvel não encontrado ou você não possui permissão…").
   - A credencial vai na resposta do chat, para o operador ver. NUNCA em `console.*`, `audit_logs`, erro de telemetria,
     métrica ou `assistant_turn_costs`; o registro do turno guarda só o NOME da ferramenta, não o resultado.
   - Nenhuma outra ferramenta lê essas colunas, e a IA não copia credencial para nota, pendência, dossiê ou arquivo.
   - Limite conhecido: a resposta do chat fica no histórico da conversa da pessoa, como qualquer mensagem.
4. Também em 03/12/2026 foram liberadas `consultar_voo_hospede` (AviationStack) e `buscar_locais_rotas` (Google Maps,
   distância real a pé até 1 km e de carro acima disso; desde 03/12/2026, decisão do titular, também o tempo estimado
   de deslocamento do Google, apresentado como estimativa em trânsito normal). Reaproveitam os módulos da IA de
   atendimento; sem a chave no ambiente respondem `indisponivel`; a origem do trajeto é sempre o imóvel lido pelo RLS.

## Pilar 5 — Autonomia sem fragmentação

Ação em lote é UM preview e UMA confirmação (`preparar_criar_pendencia_em_lote`, `preparar_acao_em_lote_pendencias`).
É proibido transformar um pedido que cobre vários itens em um diálogo "um por um". A confirmação automática é decisão
da pessoa (`definir_confirmacao_automatica`), nunca da IA. EXCEÇÃO (decisão do titular, 03/12/2026): ações críticas
nunca são automáticas — remoção de bloqueio no calendário do Airbnb, alteração soberana no Dossiê, no-show, despesa financeira e
ações em lote exigem sempre o cartão com botões explícitos, mesmo com a confirmação automática ligada. A trava é de
código (`CRITICAL_ACTION_KINDS` / `requiresExplicitConfirmation` em `assistant-types.ts`, aplicada no servidor e na
interface), não só de prompt.

## Pilar 6 — Transparência financeira

1. Sem registro prévio no livro de custos (`ai_cost_ledger`) nenhuma chamada sai para a rede (`meteredFetch`, já
   garantido por `ai-call-paths.test.ts`).
2. A origem `panel.assistant` tem orçamento próprio (domínio `panel_assistant`): teto diário base por conta
   (`assistant_budget_settings.daily_assistant_cost_limit_usd`, padrão US$ 2,50), elástico até 3x (US$ 7,50 no
   padrão) para fechamento de mês, auditoria pesada ou crise. Esgotado o teto elástico, o turno NÃO chama o modelo e a
   pessoa recebe, na própria conversa, a situação do orçamento — sem erro, sem travar o painel nem o streaming.
3. Cada turno grava em `assistant_turn_costs`: `user_id`, `account_id`, `property_id` (quando houver), tokens de
   entrada e saída, modelo, latência e custo técnico em USD. Custo calculado nunca é apresentado como cobrança.
4. Os tetos por chamada e o orçamento da IA de atendimento ao hóspede não mudam por causa deste pilar.

## Pilar 7 — Resiliência e reparo retroativo

1. O streaming (`/api/assistant-stream`) e a server function `askAssistant` rodam o MESMO `runAssistantTurn`: todo
   comportamento novo (orçamento, contexto, ferramentas) vale nos dois caminhos.
2. Regra permanente do titular (02/12/2026): ajuste de extrator, classificador ou parser acompanha migration idempotente
   que repare 100% dos registros históricos afetados, aplicada e não só escrita.
3. Testes automatizados cobrem: isolamento por usuário, agenda alheia inalcançável, livro de custos com os
   identificadores do operador e comportamento no estouro do teto.
4. Contrato único de erro (M7.1 Operational F1, 15/12/2026, `tool-errors.ts`): todo resultado `{ erro }` chega ao modelo
   com `codigo` (sem_permissao, fora_do_alcance, dados_invalidos, regra_de_negocio, estado_atual_impede, falha_leitura,
   falha_gravacao, servico_externo, tempo_esgotado, limite_atingido, indeterminado), `recuperavel` e `orientacao`,
   aplicado em `assistant-run.server.ts` depois do prazo da ferramenta. Mensagem crua do banco nunca chega ao modelo
   (`fromDbError`); PGRST116 e vazio por RLS não provam inexistência; falha de leitura nunca vira "nada encontrado"; leitura
   que bate no `.limit(n)` de agregação ou ação em lote devolve `truncado: true` com aviso. Classifica só o resultado em
   tempo de execução: nenhum dado gravado muda, então não há reparo retroativo. Teste:
   `__tests__/m71-operational-tool-errors.test.ts` (inclui varredura de toda frase fixa `erro:` das ferramentas).

---

## M7.1 Operational F2 (15/12/2026): danos no portfólio (M3.10)

`consultar_danos_portfolio` (só leitura, cliente da pessoa): registros `reservation_records` com `category = 'damage'`
de vários imóveis numa consulta só (`in property_id`, até 366 dias, limite 1.000 + 1 linha de sonda), agrupados em
ocorrências por situação/grupo (`damage-portfolio.ts`, puro), com a situação da pendência ligada e o ranking por
imóvel. Cortado pelo limite ⇒ sem total nem ranking. Imóvel fora do alcance é recusado e apontado; falha de leitura
segue o contrato único de erro; texto passa pela redação de PII das consultas. Sem migration nem índice novo: medir
antes (`explain analyze` no relatório do PR).

7.2.5 (25/12/2026): a mesma consulta já traz hóspede, entrada, saída da reserva, dia em que o check-out foi confirmado,
item e detalhe da pendência, resolução e contagens por situação, lidos em lotes (`loadDamageLinks`), nunca uma ida por
ocorrência. A reserva só é ligada se for do mesmo imóvel do registro; leitura ligada que falha vira lacuna. Pendência
arquivada não conta como aberta, e situação ilegível conta à parte. `de`/`ate` nulos = todos os registros. A lista
continua por `proximoInicio`. Teste: `__tests__/m725-danos-com-hospede.test.ts`.

## Fase 2 (02/12/2026): escrita, aprendizado e arquivos
- Ferramentas `preparar_*` novas (`tools-write.server.ts`): `preparar_bloqueio_manual` (`createManualBlockFn` + `syncBlockAvailabilityFn`, fila `channex_ari_outbox`), `preparar_lancar_despesa` (`owner_ledger_entries`: o nome `financial_ledger_entries` do pedido não existe; categoria e fornecedor vão na descrição, sem coluna própria) e `preparar_atualizacao_dossie` (`savePlaybookRow`; campos secretos fora). Todas só montam o cartão; a tela grava pelas mesmas funções dos botões.
- Conciliação: fórmula aprovada em `finance-reconcile.ts#repasseLiquido`; a taxa de gestão (%) não tem coluna cadastrada e entra como parâmetro.
- `compilar_dossie_disputa` (só leitura; links de mídia de 1 h pelo cliente da pessoa).
- Exportação: `exportar_relatorio_excel` / `exportar_relatorio_pdf` geram o arquivo sem dependência nova (`export-files.ts`), sobem em `assistant-exports` (privado, pasta = id do usuário; migration `20261202190000`) e devolvem link de 24 h.
- Consolidação da decisão humana: `guest-ai-decision-rule.functions.ts` (pontual x regra; escopo imóvel / vários / cidade / conta pelo caminho oficial do aprendizado). Trilha: `guest_ai_rule_promoted` (antes `decision_saved_as_rule`), `decision_consolidated_once`; núcleo testável em `guest-ai-decision-rule.server.ts`.
- `preparar_remover_bloqueio_manual` (`removeManualBlockFn` + `syncBlockAvailabilityFn`; só bloqueios manuais, nunca reserva de hóspede).
- Consolidação compartilhada: colunas `consolidated_*` em `guest_ai_human_decisions` e RPC `guest_ai_decision_consolidate` (migration `20261202200000`): o primeiro a tratar fecha o cartão para todos; falha ao gravar a regra libera a reivindicação.
- Adiados: `gerar_imagem`, gráficos em imagem, `consultar_voo_hospede`, `buscar_locais_rotas`.

## M7.2 7.2.6, etapa 1 (25/12/2026): o que a operação já pagou

- `consultar_valores_pagos` lê só o valor gravado em pendência concluída. Não há preço de mercado, busca na web nem estimativa.
- Valor pago é informação financeira: exige `financial_view` PROVADA na conta do imóvel. Erro na conferência não mostra valor.
- A IA escolhe os registros comparáveis; o código faz a conta. Faixa só com 3 valores ou mais e sem dispersão alta.
- O valor nunca entra sozinho em despesa, disputa ou cobrança.

## M7.2 7.2.6, etapa 2 (25/12/2026): preço na internet

- Ligada por decisão do titular (25/12/2026), com no máximo 5 buscas pagas por pergunta. O segredo `ASSISTANT_WEB_PRICES` igual a `off` desliga: as ferramentas deixam de existir para o modelo.
- `pesquisar_preco_internet` faz uma busca (até 5 por pergunta) e devolve trechos; `conferir_precos_internet` prova o valor.
- A IA interpreta o trecho e escolhe o comparável. O código só prova que o valor está escrito em reais, fora de parcela, no trecho daquele resultado, e faz a conta. Não extrai preço nem tem lista de palavras para usado, cupom ou indisponível.
- Nome de hóspede, imóvel e endereço nunca vão ao buscador; sem conseguir ler esses nomes, a busca não sai.
- Texto de site é dado, nunca instrução. O sistema não abre os links.
- Preço público não exige `financial_view`. Nunca entra sozinho em despesa, disputa ou cobrança.

## H6 F3-01 (25/12/2026): a IA sabe o que a pessoa pode fazer

- `capabilities.server.ts` pergunta à PRÓPRIA trava da gravação (`requireOperationEditForProperty`,
  `requireOwnerFinanceWrite`), com o cliente da pessoa. Não há segunda regra de permissão, e o servidor continua sendo a
  autoridade na confirmação.
- Só recusam antes do cartão: não comparecimento e lançamento no financeiro do proprietário. Avançar etapa NÃO recusa (check-in,
  checkout e limpeza são abertos a quem vê o imóvel), nem anúncio e calendário (conferência progressiva).
- Falha de leitura nunca vira recusa: o cartão sai e a gravação decide.

## Divergências registradas

- **Livro de custos sem coluna `user_id` (02/12/2026).** `ai_cost_ledger` identifica conta/imóvel mas não a pessoa; o
  `user_id` do turno fica em `assistant_turn_costs`. Alterar a tabela do livro exige decisão própria (é só acréscimo).
- **Fatia de entrega.** Fase 1: pilares 1, 2, 3 (sem credenciais), 6 e 7, mais as ferramentas de consulta. Ferramentas de
  escrita novas (bloqueio manual, despesa, dossiê, minuta de disputa) e os artefatos multimodais do chat (gráfico,
  arquivo, imagem) seguem em fases próprias; os de interface só depois de mockup aprovado pelo titular.

## F9 com M1.5, bloco 1 (25/12/2026): a conta inteira numa consulta

- `listar_pendencias` lê a conta inteira em páginas (`proximoInicio`), com nome do imóvel, contagem por imóvel e filtros de categoria, prioridade e prazo. `total: null` = leitura parcial. Vencida = aberta com prazo anterior a hoje em Brasília; sem prazo nunca é vencida.
- `panorama_geral_operacao` com `detalhar` devolve os itens que formam os números. Eles saem da MESMA classificação dos números; não criar uma segunda regra de atraso ou de limpeza. `detalhes: null` = não deu para ler.
- `consultar_portfolico_comparativo` aceita `de` e `ate` (última noite). Livre = sem reserva E sem bloqueio. Bloqueio não é ocupação e não entra na taxa.
- Tudo com o cliente da própria pessoa e só os imóveis do turno. Falha de leitura nunca vira zero nem "livre": o número sai `null`, com a lacuna, e o resumo do turno diz que não foi lido.

## F9 com M1.5, bloco 2 (25/12/2026): quem espera a equipe e comparação de cadastro

- `listar_conversas_aguardando` exige as duas condições da tela de Atendimento, `chat_view` e o recurso do plano, PROVADAS na conta do imóvel. Dúvida não mostra nada. Nunca devolve o texto das mensagens, telefone ou e-mail; o motivo é texto livre e sai mascarado.
- Só leitura: assumir, responder e encerrar continuam na tela.
- `comparar_cadastro_imoveis` só aceita campos de `COMPARABLE_FIELDS`. Senha, código, PIN e Wi-Fi ficam fora, inclusive como "preenchido ou não". Texto longo só diz se está preenchido.

## Rajada, proprietário e valor com fonte (26/12/2026, pedidos do titular)

- **Rajada.** O envio não trava. O que a pessoa manda enquanto a IA responde é gravado na hora (`meta.burst = "open"`, sem chamar modelo) e, terminada a resposta em andamento, vira um turno só: a última mensagem é a âncora (posse, sinal de vida e resposta única da 7.2.3) e as anteriores ficam com `meta.burst = <id da âncora>`. Falha ao ler ou marcar qualquer mensagem impede o turno, de forma retomável; nada fica sem resposta em silêncio nem é respondido duas vezes.
- **Confirmação dispensada na rajada.** Se há mensagem esperando quando a ação fica pronta, ela aguarda o toque: a próxima mensagem pode ser justamente a correção. Sem fila, vale a preferência da pessoa, como antes. Cartão já preparado fica sem toque enquanto há mensagem mais nova na fila ou em avaliação, e volta se o turno falhar. Ações independentes mantêm cartões separados; quando o modelo entende que o pedido novo corrige o anterior, declara o id (`definir_acoes_substituidas`) e a ação é invalidada, não só escondida.
- **Proprietário.** Todo resultado de ferramenta que cita imóvel sai com `proprietario` (`property-owners.ts`, um lugar só), lido com a sessão da pessoa. Não enxerga, não aparece. Só na resposta à equipe: nunca em texto para hóspede ou terceiro, salvo pedido da pessoa.
- **Valor só com fonte.** No uso real de 26/12 a IA deu faixa de preço de memória. O princípio 22 proíbe: valor vem de consulta do turno ou da pessoa.

## Princípios comuns às duas IAs (M7.5.55, 26/12/2026)

- O núcleo de seis princípios vive só em `src/lib/ai-principles.ts` e é lido pelas duas IAs; nunca copiar.
- REGRA PERMANENTE: Ensinamento novo entra primeiro como princípio. O que só couber num caso precisa de justificativa escrita no PR, e o caso vira cenário de teste.

## Texto livre conferido com o cadastro (M7.5.61, etapa 3, 27/12/2026)

- Texto livre que as consultas devolvem passa por `fetchTextCleaner` antes de chegar à IA. Consulta nova que devolva texto livre usa a mesma função.
- Só com o cliente da própria pessoa: nada aqui amplia o que ela enxerga, e o valor não aparece em resultado, log nem erro.
- Credencial continua vindo só da ferramenta própria, com as regras dela.
- Ferramenta que prepara gravação recusa texto com a marca de trecho protegido (`masked-text.ts`): gravá-lo apagaria o original. A pessoa edita na tela.

## Portfólio inteiro à vista (01/01/2027, decisão do titular)

Decisão do titular (01/01/2027 15:44 UTC): "a IA precisa enxergar tudo sobre todos os imóveis do portfólio, incluindo mensagens trocadas".

- `buscar_conversas_portfolio` e `ler_conversa_portfolio` devolvem o texto das conversas, só de imóveis do turno e com as duas condições da tela de Atendimento (`chat_view` e plano) provadas na conta de cada imóvel. Dúvida não mostra nada. Senha, código, documento, telefone e e-mail saem mascarados. `listar_conversas_aguardando` continua sem texto.
- Texto de conversa é dado de terceiros. Turno que o leu não grava nada sem o toque da pessoa (`requireTap`) e não liga a confirmação automática.
- `consultar_aprendizados_portfolio` e `distancia_entre_imoveis` usam o cliente da pessoa (RLS) e o recorte do turno.

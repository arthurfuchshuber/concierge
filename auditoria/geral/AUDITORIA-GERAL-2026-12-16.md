# ConciergeIA — Auditoria geral de escopo, roadmap e código

Data: 16/12/2026. Autor: Claude (thread "Auditar projeto e alinhar roadmap"). Modo: somente leitura (nenhum código, PR, merge, migration ou produção alterado).

Base de evidência:
- Repositório `arthurfuchshuber/concierge`, `main` em `a828ab1` (16/12 18:31 UTC), comparada com `f3e09bc` (merge do PR 430, 15/12).
- As 51 conversas "ConciergeIA: Arquitetura das IAs" no ChatGPT, de 05/12 23:59 UTC até 15/12 17:28 UTC, lidas na íntegra e em ordem cronológica (referências no formato `[conversa.mensagem]`, contando a primeira conversa como 00).
- Memória do projeto (regras permanentes do titular, decisões, estado das trilhas) e a pasta de conhecimento importada (relatórios de 01/11 a 30/11).
- Estado do GitHub: PRs, branches, configurações do repositório e execuções de CI.

Limites: não consultei o banco de produção (a leitura direta foi recusada pela política de execução desta sessão) nem naveguei no sistema publicado com login. Onde a afirmação depende de produção, isso está dito.

---

## 1. Resumo executivo

**O projeto tem duas velocidades que não conversam.** O código anda muito rápido (19 commits do Lovable direto na `main` em 24 horas, 30 PRs do Claude em 2 dias), enquanto o planejamento com o GPT passou cerca de 80% das 51 conversas na auditoria H3-b/R10 (motor de máscara de segredos de uma coleta SQL que ainda não rodou em produção). O roadmap mestre de 12/12 (F1–F12) marca como "não iniciadas" justamente as fases que o titular mais cobra: arquitetura conversacional (F3), autonomia ponta a ponta (F4), inteligência adaptativa e seleção de modelos (F5) e a Operational AI (F8).

**1. A fundação comum de modelos foi decidida pelo titular, mas não existe no código.** Está registrada nas conversas de 05–06/12: "elasticidade de inteligência entre low e o modelo mais inteligente possível" `[00.17]`, "transferir de uma para a outra (gemini to openai) e vice-versa" `[00.20]` e "o modelo principal precisa ser o gemini mais recente sempre … fazer fallback para o openai quando necessário e não ao contrário" `[01.1]`. O GPT formalizou a regra em `[01.2]` e a desenhou como F5 em `[30.28]`; em 15/12 ela voltou como 7.2.10-A/B/C, só como desenho `[50.49]`. No código:
   - o Assistente do Painel é sempre `openai/gpt-6-astra` (`src/lib/llm/models.ts:36`), com esforço escolhido por lista de palavras (`src/lib/assistant/reasoning.ts`);
   - a IA Hóspede usa Gemini 3.8 Flash e sobe para o Astra quando uma expressão regular detecta incidente ou conflito (`src/lib/guest-ai/turn/contracts.ts:139-157`). Isso é o oposto do pedido do titular: o GPT deve servir para assunto complexo, não para detectar incidente;
   - não há transferência de contexto entre modelos, avaliação de complexidade nem retorno ao Gemini;
   - os comentários do código ainda chamam o Astra de "Titular" (diretiva de 07/11, já superada).

**2. Não existe um roadmap único e versionado.** O `roadmap.md` do repositório tem 19 linhas de novembro. O escopo mestre de 12/12 vive só numa mensagem do GPT. Depois dele, o GPT renumerou as fases várias vezes: F2.x mudou entre conversas, 7.2.x mudou de significado entre `[46.0]` e `[50.4]`, e o roadmap foi refeito como M1–M8 em `[45.90]`, deixando de fora itens como UX-1..8 e DM-01..05. O "Documento Mestre versionado" prometido em `[30.28]` nunca foi criado.

**3. Governança com duas regras para o mesmo merge.** A GOV-1 (no repositório) autoriza merge automático de fase concluída com critérios e pareceres. O GPT, nas mensagens `[48.78]` e `[49.94]`, diz que o merge cabe ao titular. Em paralelo, o Lovable faz commit direto na `main`, sem PR, sem parecer e sem CI. Os 19 commits de 15–16/12 incluem mudanças de segurança e de cobrança. A `main` não tem proteção de branch.

**4. Riscos imediatos:**
   - O repositório é **público**: código, arquitetura de segurança, RLS e ferramentas de auditoria ficam expostos.
   - Há indício de **dado pessoal real de hóspede** em fixture de teste público (nome completo, código de reserva e id de conversa do Airbnb em `src/lib/__tests__/handoff-stay.test.ts`).
   - Não há CI rodando os ~6.150 testes: a suíte só roda quando o Claude roda.
   - Em **01/01/2027** o preço do Gemini 3.8 Flash dobra no catálogo, e dois tetos de US$ 0,01 por chamada (extrator de aprendizado e leitor de sinais) deixam de caber, conforme `AGENTS.md:98`. A decisão está pendente.

**5. Regras globais do titular parcialmente cumpridas no código:**
   - Avisos (toasts) em cascata vertical: o Sonner continua empilhando um sobre o outro, porque o componente nunca foi alterado (aguarda ordem do titular).
   - "Todo dropdown com busca": 18 `SelectTrigger` em 12 arquivos sem campo de busca.
   - Documentação desatualizada: o `AGENTS.md` e o conhecimento gerado para o Assistente ainda descrevem o bloqueio por inatividade, que o PR 405 removeu. O Assistente pode explicar ao usuário uma função que não existe.

**6. Para o objetivo de produto (SaaS 360°) faltam frentes inteiras no roadmap:**
   - integrações além do Airbnb (Booking e outros canais via Channex);
   - WhatsApp oficial, em espera desde 10/11;
   - repasse e extrato do proprietário, aguardando regra desde novembro;
   - Customer Success (ativação, saúde da conta, churn);
   - métricas de produto;
   - homologação comercial da cobrança;
   - publicação nas lojas.

**Recomendação central:** congelar a abertura de novas sub-etapas de auditoria da Trilha A até fechar a E3 e criar uma Trilha C, "Fundação comum das IAs" (7.2.10 promovida a fase própria). Em paralelo, cinco ações curtas de proteção (seção 7) e um documento mestre único no repositório, que passa a ser a única fonte de status para os três "cérebros".

---

## 2. Tabela de divergências

Gravidade: **A** (alta: risco a dados, dinheiro, autonomia das IAs ou à decisão do titular), **M** (média), **B** (baixa).

| # | Item | Onde está planejado/decidido | Onde está (ou não) implementado | Grav. | Recomendação |
|---|---|---|---|---|---|
| 1 | Gemini como modelo principal das duas IAs | Titular `[01.1]` 06/12; GPT `[01.2]`, `[01.4]`; F5.2 `[30.28]`; 7.2.10 `[50.49]` | Assistente do Painel fixo em `openai/gpt-6-astra` (`src/lib/llm/models.ts:36`, justificativa "único caminho de tool calling"). Guest AI em Flash por padrão (`turn/contracts.ts:116`) | A | 7.2.10-A: camada de provedores com laço de ferramentas independente do fornecedor. Gemini aceita ferramentas tanto pelo gateway quanto pelo endpoint compatível do Google (documento de 29/11) |
| 2 | GPT só para complexidade, não para detectar incidentes | Titular (pedido relatado pelo coordenador em 15/12); `[01.4]`: "o roteamento atual não mede inteligência" | `isCriticalGuestText` (regex de incidente e conflito) escala para o Astra (`turn/contracts.ts:139-157`) | A | Substituir a regex por avaliação de complexidade, ambiguidade e necessidade de planejamento. O risco continua coberto pela política, não pelo modelo |
| 3 | Elasticidade low → máximo, dentro da tarefa | `[00.17]`, `[00.19]` ("escalar de modelo durante uma mesma tarefa"); F5.1 | Guest AI: esforço `auto`, sem controle (`TURN_REASONING_EFFORT`). Painel: degrau por lista de palavras; `max` com 12 passos causou a falha de 7m31s (diagnóstico M7.2) | A | 7.2.2 (esforço adaptativo, liberado) e 7.2.10-B devem ser o mesmo componente nas duas IAs |
| 4 | Transferência bidirecional Gemini ↔ OpenAI com contexto | `[00.21]` (Model Router, Context Handoff, Quality Evaluation, Telemetria); F5.3 | Só existe reserva por falha técnica: Guest AI Astra → Flash; o Flash não tem reserva (`GUEST_AI_FALLBACK_MODELS`). Funções convencionais nos dois sentidos | A | 7.2.10-B. Registrar motivo, custo e latência de cada troca (F5.5) |
| 5 | Documentação de modelos | Decisão de 06/12 | Comentários dizem "Titular: GPT-6 Astra" (`llm/models.ts:51-55`, `orchestrator/contracts.ts:16-21`, nome `GUEST_AI_DEFAULT_MODEL` = Astra) | M | Corrigir junto com a 7.2.10. Hoje confunde quem lê o código, inclusive o próprio GPT |
| 6 | Fonte única de roadmap | `[30.28]` prometeu "Documento Mestre versionado" | `roadmap.md` (19 linhas, novembro); status espalhado em conversas e memória | A | Criar `docs/roadmap/ROADMAP-MESTRE.md` com ids estáveis; o GPT revisa por diff, sem reescrever |
| 7 | Numeração estável de fases | — | F2.x, F3–F12, E3/E4 e 7.2.x mudaram de significado entre conversas (`[20.40]`×`[25.87]`, `[46.0]`×`[50.4]`); M1–M8 `[45.90]` perdeu UX-1..8 e DM-01..05 | M | Ids nunca reutilizados; item retirado fica marcado como retirado |
| 8 | Quem faz merge | GOV-1 (`docs/governanca/GOVERNANCA-DESENVOLVIMENTO.md`): merge automático de fase concluída e aprovada | GPT `[48.78]`, `[49.94]`: "merge cabe ao titular". Na prática, o Claude mergeou #419–#430 | M | Titular confirma a GOV-1 por escrito ao GPT; o GPT deixa de reabrir esse ponto |
| 9 | Commits do Lovable direto na `main` | Memória: "nenhum commit direto na main" (06/11); GOV-1 exige critérios, testes e parecer | 19 commits `gpt-engineer-app[bot]` de 15/12 19:22 a 16/12 18:31, sem PR, sem CI, alguns com migrations e regras de cobrança e permissão | A | Decidir: o Lovable trabalha em branch com PR, ou CI obrigatório na `main` mais revisão posterior pelo Claude |
| 10 | Papéis GPT × Claude | Titular 15/12: Claude é colega, deve questionar o GPT | `[30.28]` §15: "GPT define a arquitetura; Claude implementa" | B | Atualizar a seção de papéis no documento mestre |
| 11 | Avaliador independente (R7) | Exigido pela Trilha A | Titular decidiu "seguir só com o autor" (12/12 14:51); E2 fechada com R7 como ressalva `[48.79]` | M | Aceitar R7 como ressalva permanente ou contratar revisão externa pontual antes da produção (L3) |
| 12 | Trilha A: proporção esforço × valor | Diretriz do titular 15/12 (não ficar eternamente em auditorias) | ~80% das conversas: E0–E3, L2.1–L2.13, dezenas de gates; coleta ainda sem execução em produção | A | Definir com o GPT o critério de "suficiente" para E3/E4 e uma data-limite; o resto vira backlog H3-c |
| 13 | Operational AI com identidade própria (D-ARQ-1) | Memória 07/12; F7.7 | Inexistente: a IA age com a sessão do operador; D-M72-1 (execução durável) depende disso | M | Decisão do titular (seção 8) |
| 14 | Diretriz de "entrega mínima e fluidez" | Titular `[39.1]`, "o mais cedo possível" | O GPT só registrou `[39.2]`; nunca virou etapa | M | Incluir na F3/naturalidade da Guest AI |
| 15 | Incidentes registrados sem execução | F2.7 `[30.28]`: GUEST-BOOKING-CONFIRMATION-SILENCE-01, GUEST-ACCESS-METHOD-01, GUEST-OPS-ARRIVAL-01/02, GUEST-ACK-NONANSWER-01, casos de `min_stay` e de unidades adicionais | Só os casos da M7.1 (alternativas, reserva consecutiva, no-show, danos, alertas) foram executados; F2.5/F2.6 "liberadas, execução não confirmada" | A | Reunir na Trilha B como lote "M7.3: incidentes abertos", com prova por oráculo |
| 16 | Homologação M7.1 | Remedição em 22/12 (gatilho agendado) | Flag `GUEST_AI_UNIT_REFS_V7` ainda existe no código; com ela ligada, a regra 3 da F1 não funciona `[50.2]` | M | Conferir o valor da flag em produção antes de 22/12 (só o titular vê no Lovable) |
| 17 | Avisos em cascata (regra global 15/12) | Memória: regra de toasts | `<Toaster position="top-center" />` sem `expand`; o Sonner sobrepõe | M | Ajuste pequeno, aguarda ordem do titular (já registrado) |
| 18 | Todo dropdown com busca (15/12) | Memória | 18 `SelectTrigger` em 12 arquivos sem busca; só 5 arquivos usam `CommandInput`/busca | M | Componente único `SearchableSelect` e migração por lote |
| 19 | Bloqueio por inatividade | Fase 48 (13/12) | PR 405 (14/12) removeu o código. `AGENTS.md` (PHASE 48) e `src/generated/system-knowledge.ts` ainda o descrevem | M | Atualizar a documentação e regenerar o conhecimento do Assistente |
| 20 | Branches mortas (GOV-2) | GOV-2: apagar após cada fase | 41 branches remotas: 15 `auditoria/h3b-*`, 13 `h3b-r10-e2-*` (a E2 já foi integrada pelo PR 425), `m7.1/diagnostico`, PR 358 (draft desde 11/12) | B | Titular apaga pela página Branches (o proxy daqui recusa); decidir o destino do PR 358 |
| 21 | Repasse/extrato do proprietário | `roadmap.md`: "aguarda definir regras de repasse" (novembro) | Ferramentas parciais (DRE do repasse, PRs 411–414); sem regra de taxa de gestão definida | M | Decisão de negócio do titular (seção 8) |
| 22 | Contingência real de modelo | Desenho Etapa 1 (29/11): Gemini por rota direta no Google | Não implementada; os dois modelos saem pelo mesmo gateway, com a mesma chave e o mesmo saldo | M | Entra na 7.2.10-A (provedor como parâmetro) |
| 23 | Tetos de custo em 01/01/2027 | `AGENTS.md:98` (pendente do titular) | Extrator de aprendizado e leitor de sinais com teto de US$ 0,01; o preço do Flash dobra em 01/01 (`price-catalog.ts:15-20`) | A (prazo) | Decidir antes de 01/01: remover os tetos por chamada (como já feito na memória e no aprendizado da equipe) ou reduzir o contexto |
| 24 | CI do catálogo de preços | `.github/workflows/ai-price-catalog.yml` | Execuções de 15/12 e 16/12 falharam (fonte ilegível, divergência ou preço perto de vencer) | M | Ver a causa; provavelmente o vencimento de 01/01 sem sucessor para outro modelo |

---

## 3. Fundação das IAs: o que foi pedido, o que existe

### 3.1 O que o titular pediu (palavras dele)
- `[00.5]`: "quero que ambas tenham autonomia máxima sobre tudo referente ao seu respectivo cargo… que a IA do hóspede só transfira uma conversa quando for necessária uma ação física ou presencial… com visão elástica 360".
- `[00.15]`: a Guest AI "jamais poderá conseguir executar ações em dados sensíveis como alterar uma reserva, aceitar, enviar uma oferta, cancelar".
- `[00.17]`: "elasticidade de inteligência entre low e o modelo mais inteligente possível".
- `[00.20]`: "inteligência suficiente e elasticidade para saberem quando vão transferir de uma para a outra (gemini to openai)… e vice-versa".
- `[01.1]`: "o modelo principal precisa ser o gemini mais recente sempre… devido aos custos… fazer fallback para o openai quando necessário e não ao contrário".

### 3.2 O que o GPT desenhou
`[00.21]`, `[01.2]` e `[01.4]` descrevem: Model Router, Capability Registry, avaliação de complexidade e risco, Context Handoff, Quality Evaluation, fallback bidirecional e telemetria. A regra central é "a inteligência pode escalar; a autoridade não". O desenho entrou como F5 (`[30.28]`, "não iniciada") e, em 15/12, como 7.2.10-A/B/C, com ordem aprovada: 7.2.2 + 7.2.4 → medição → 7.2.10 → 7.2.5/7.2.6 → 7.2.8/7.2.9 (`[50.49]`).

### 3.3 O que o código faz hoje (`main` `a828ab1`)
| Aspecto | Guest AI | Operational AI (Assistente do Painel) |
|---|---|---|
| Modelo padrão | Gemini 3.8 Flash (`turnModelId`, `selectTurnModel`) | GPT-6 Astra, sempre (`AI_MODELS.internal`) |
| Quando usa o outro | Regex de incidente ou conflito → Astra | Nunca (o Gemini só entra como reserva por falha, e o `runAgent` só aceita reserva pela Responses API) |
| Esforço | `auto`: o modelo decide; sem degrau | `reasoningFor`: lista de palavras → low/medium/high/max; `max` = 12 passos |
| Transferência no meio da tarefa | Não existe | Não existe |
| Reserva por falha | Astra → Flash; Flash sem reserva | Astra ↔ Flash só no `chatText` |
| Mesma fundação nas duas IAs | Não: dois registros de modelos (`guest-ai/llm/models.ts` e `llm/models.ts`), dois gateways e dois orçamentos | — |

### 3.4 Avaliação
- O pedido é coerente e factível, e o código já tem as peças: catálogo de preços, livro de custos por tentativa, orçamento elástico até 3×, telemetria por turno (PR 430), contrato único de erro das ferramentas (PR 420).
- O bloqueio técnico real é um só: o laço de ferramentas do Painel depende da Responses API da OpenAI. A 7.2.10-A precisa de um laço de ferramentas próprio, independente do fornecedor (formato chat compatível), antes de pôr o Gemini como principal do Painel.
- Risco de qualidade: o prompt e as ferramentas do Painel foram calibrados no Astra. A 7.2.10-C (comparar os dois arranjos nas 16 perguntas reais do Painel mais uma amostra da Guest AI) é a prova certa e deve vir antes da troca de padrão.
- Discordância com a ordem do GPT: a 7.2.2 (esforço adaptativo) e a 7.2.10-B (router elástico) são o mesmo problema. Fazer a 7.2.2 no Astra e depois refazer na camada nova gera retrabalho. Proponho fazer a 7.2.4 (resposta parcial honesta, que resolve o sintoma do titular) agora e fundir a 7.2.2 com a 7.2.10-B.

---

## 4. Roadmap × código × documentos

### 4.1 Trilha A — H3-b / R10 (motor de máscara da coleta SQL)
- E1 aprovada; E2 encerrada em 15/12 14:45 com ressalva R7 (sem avaliador independente). E1+E2 integradas em `tools/h3b-coleta/` (PR 425).
- E3 autorizada em modo sombra; modelo Python validado (medida A 186/188, matriz 99/99, 0 vazamento); port SQL liberado em 15/12 17:15, com resultado ainda não registrado. G4 (bateria completa) e G5 (titular) pendentes.
- E4, E5, E6, homologação final, H3-c, H4, H5 e H6 não iniciadas. Pendem também F4-02 e o resíduo R1 da H2.
- Observação: a coleta em produção (o objetivo original da H3-b) nunca rodou. Os quatro blocos estão prontos desde a revisão 9 (08/12).

### 4.2 Trilha B — M7.1 e M7.2
- M7.1: seis PRs mergeados (419, 420, 421, 422, 424, 427). Homologação condicionada à remedição de 22/12. Pendentes: 7.1.6 situações inéditas, 7.1.7 naturalidade, 7.1.13–7.1.19 e oráculo com modelo real.
- M7.2: PR 430 (instrumentação e ordem do histórico) mergeado. 7.2.2 e 7.2.4 liberadas; 7.2.3 condicionada à medição e à D-M72-1; 7.2.5, 7.2.6, 7.2.8, 7.2.9 e 7.2.10 pendentes.
- Entre os PRs 421 e 422 não há, nas conversas, um parecer final favorável do GPT depois dos ajustes (a memória do Claude registra que houve; diferença a confirmar com o GPT).

### 4.3 Frente Lovable (fora das trilhas)
Em 15–16/12, 19 commits na `main` com segurança (faturas e cartão só para o titular, senha provisória no servidor, PIN do guia, links de 15 minutos), modo Full (tarifa da noite de hoje, preço básico dos gêmeos, taxas), Dossiê e perfil. Nenhum passou por PR, parecer ou CI. Não aparecem em nenhuma trilha do GPT.

### 4.4 Decisões pendentes encontradas
D-ARQ-1, D-M72-1, F4-02, D-H3b-1..4, tetos de 01/01/2027, regras de repasse, executor independente (R7), destino do PR 358, flag V7, no-show (opção autônoma × aprovação, `[11.13]` × `[12.1]`), precedência da liberação manual de credenciais (`[30.26]` × `[32.27]`). Priorização na seção 8.

---

## 5. Regras permanentes do titular × sistema

| Regra | Situação no código | Nota |
|---|---|---|
| Invariante de autonomia das IAs (07/12) | Respeitada nas fases da M7.1 (recusa vira prova, urgência alta só para risco, um alerta por incidente). Medição 01–15/12: 53% resposta autônoma, 9% encaminhamento, 2% recusas | A mais nova regra (25 s na Guest AI, 15 s por ferramenta no Painel) não reduz autoridade. OK |
| GOV-1 / GOV-2 | GOV-1 aplicada pelo Claude; GOV-2 parcial (41 branches, PR 358 parado); o Lovable fora da GOV-1 | Itens 8, 9 e 20 |
| Texto da interface na língua do usuário, simples | Tradutor único em `toast.error/warning` (`sonner.tsx`) | Não auditei tela por tela |
| Avisos centralizados em cascata | Centralizados sim; cascata não | Item 17 |
| Dropdown com busca | Parcial | Item 18 |
| Título dentro do campo / "i" com balão | Aplicado no board; no código, `UField` com o "i" depois do campo | Não auditei todas as telas |
| Social login global | `SocialAuthButtons` (PR 426) | OK |
| Nunca citar "Channex" na UI | Não auditado tela por tela | Sugiro um teste que procure "Channex" em strings de UI |

---

## 6. Segurança, qualidade e dívidas técnicas

1. **Repositório público** (`visibility: public`). Ficam expostos o código inteiro, o desenho de RLS e de permissões, os tetos, os prompts das IAs, `tools/h3b-coleta` e os testes. As chaves no `.env` são publicáveis por natureza (Supabase anon/publishable, Stripe `pk_live`, Google Maps de navegador), mas a exposição da lógica facilita ataque dirigido. O repositório foi mantido público para o GPT ler os links. Decisão do titular (seção 8).
2. **Possível dado pessoal real em teste público**: `src/lib/__tests__/handoff-stay.test.ts:20` tem nome completo, código de reserva no formato do Airbnb e id de conversa. Mais 27 arquivos de teste citam primeiros nomes de casos reais. Recomendação: trocar por dados sintéticos e, se forem reais, avaliar a limpeza do histórico.
3. **Sem CI de testes e sem proteção da `main`**. O único workflow é o do catálogo de preços. Com o Lovable fazendo commit direto, nada garante que a suíte continue verde.
4. **Duas pilhas de IA paralelas**: registros de modelo, gateways e orçamentos separados para a Guest AI e para as funções convencionais e o Painel. É a dívida que a 7.2.10 resolve.
5. **Documentação de agentes desatualizada** (bloqueio por inatividade, "Titular Astra"). O `system-knowledge.ts` alimenta o Assistente; informação errada vira resposta errada ao cliente.
6. **Custo de IA em 2027**: o preço do Flash dobra em 01/01 e o Astra custa cerca de 13× por turno (documento de 29/11). Sem a 7.2.10 bem calibrada, o Painel continua no modelo mais caro em toda pergunta.
7. **Sem fila durável** para turnos longos do Painel (`waitUntil` com limite de ~30 s). A 7.2.3 depende da D-M72-1.
8. **`audit_logs`/não repúdio (A2–A6)** seguem pendentes desde 12/12.
9. **Catálogo de preços com CI vermelho** em 15 e 16/12.

---

## 7. O que falta no roadmap para o objetivo do produto

O roadmap atual (F1–F12, M1–M8, H1–H6) é quase todo sobre IA e hardening. Para um SaaS 360° de gestão de hospedagem, faltam:

| Frente | Situação | Proposta |
|---|---|---|
| Canais além do Airbnb (Booking, Vrbo etc. via Channex) | Só aparece em regras de identidade e cobrança; sem fase | Fase "Canais 2", depois da M7 |
| WhatsApp oficial (Meta Cloud API) | Em espera desde 10/11 | Fase própria; destrava atendimento fora da OTA |
| Repasse e extrato do proprietário | Regras pendentes desde novembro | Decisão do titular + fase financeira 2 |
| Fiscal (módulo existe na memória importada) | Sem status no roadmap atual | Revisar o estado |
| Cobrança da assinatura (jornada 9.2, `activated_at`) | Implementada; migration a aplicar antes de publicar | Homologação ponta a ponta com cartão de teste |
| Onboarding e ativação | Jornada 1.1–9.2 mergeada (PR 378) | Medir a conversão por etapa |
| Customer Success (saúde da conta, uso, churn, NPS) | Inexistente; o World HQ (PR 364) é só a contagem da diretoria | Fase CS-1: indicadores de ativação e uso por conta |
| Métricas de produto (eventos) | Sem plano de eventos | Plano de rastreamento mínimo |
| App nas lojas | Branches `ios-app` e `ios-test-capacitor` paradas | Decidir se entra em 2027 |
| Multi-idioma da interface | `I18nProvider` existe | Confirmar escopo |

---

## 8. Decisões que dependem do titular (por prioridade)

1. **Fundação comum das IAs (7.2.10).** Promover a fase própria (Trilha C), com Gemini mais recente como principal nas duas IAs e GPT só por complexidade, e aceitar a regra "troca de padrão só depois da comparação 7.2.10-C". Recomendo: sim.
2. **Tetos de custo de 01/01/2027** (extrator de aprendizado e leitor de sinais, US$ 0,01 por chamada). Recomendo: remover os tetos por chamada e manter só o orçamento diário por anúncio, como já foi decidido para a memória e para o aprendizado da equipe. Prazo: antes de 01/01.
3. **Repositório público.** Tornar privado e compartilhar com o GPT só os arquivos de entrega, por outro meio. Ou manter público e limpar dados reais dos testes. Recomendo: limpar os dados agora e decidir a visibilidade depois de ver a alternativa de leitura do GPT.
4. **Lovable na `main`.** Recomendo: o Lovable passa a trabalhar em branch com PR e o Claude revisa e mergeia pela GOV-1. Alternativa mínima: CI obrigatório na `main`.
5. **Trilha A: critério de encerramento.** Recomendo: fechar a E3, executar a coleta em produção (o objetivo original) e mover E4–E6 para o backlog, sem gates novos até lá.
6. **D-ARQ-1 e D-M72-1** (identidade própria da Operational AI e quem continua um turno longo). Recomendo: identidade delegada com auditoria "em nome de" (D-ARQ-1) e opção (a) na D-M72-1.
7. **Regras de repasse do proprietário** (taxa de gestão, quem paga a limpeza).
8. **Ordem dos avisos em cascata e do dropdown com busca**: autorizar a implementação no código (já estão no board).
9. **Limpeza**: apagar `m7.1/diagnostico`, as 13 branches `h3b-r10-e2-*` e as 15 `auditoria/h3b-*` superadas, e decidir sobre o PR 358.

---

## 9. Proposta de roadmap realinhado (dez/2026 – jan/2027)

| Ordem | Trilha | Entrega | Critério de pronto |
|---|---|---|---|
| 0 | Proteção (1–2 dias) | Dados sintéticos nos testes; CI de testes no GitHub; decisão sobre os tetos de 01/01; documentação de agentes corrigida | CI verde na `main`; nenhum dado real em teste |
| 1 | B | 7.2.4 resposta parcial honesta no Painel | A pergunta de danos do titular termina em < 90 s ou em parcial honesta |
| 2 | C (nova) | 7.2.10-A: camada de provedores única (Gemini e OpenAI, laço de ferramentas independente do fornecedor, rota direta como contingência) | As duas IAs usam o mesmo registro, gateway e livro de custos |
| 3 | C | 7.2.10-B (com a 7.2.2): router por complexidade e transferência com contexto | Telemetria mostra modelo, motivo da troca, custo e latência por turno |
| 4 | C | 7.2.10-C: comparação nas 16 perguntas reais + amostra da Guest AI | Gemini padrão só se o acerto não cair; senão, ajuste e nova rodada |
| 5 | B | Remedição M7.1 (22/12) + M7.3 incidentes abertos (silêncio na confirmação, método de acesso, chegada, ack sem resposta, `min_stay`, unidades adicionais) | Oráculo determinístico com asserção por incidente |
| 6 | B | 7.2.5 danos com hóspede/checkout + 7.2.6 pesquisa de preço | Pergunta original do titular respondida por inteiro |
| 7 | A | E3 G4/G5, coleta em produção, depois backlog E4–E6 | Coleta executada; R10 em sombra registrada |
| 8 | Produto | Repasse do proprietário, CS-1, Canais 2, WhatsApp oficial | Conforme as decisões do titular |

Regras de operação propostas:
- **Documento mestre único** em `docs/roadmap/ROADMAP-MESTRE.md`, com ids que nunca mudam de significado. Cada etapa concluída atualiza o arquivo no mesmo PR. O GPT revisa por diff, sem reescrever.
- No máximo **uma rodada de parecer** por etapa, salvo defeito material comprovado (regra já aprovada em `[47.64]`, ainda não cumprida).
- Toda nova diretriz do titular entra no documento mestre no mesmo dia, com a data e as palavras dele.

---

## 10. Perguntas para o contraponto do GPT

1. Concorda em promover a 7.2.10 a trilha própria e fundir a 7.2.2 com a 7.2.10-B?
2. Qual é o critério de "suficiente" para encerrar a H3-b depois da E3, e quando a coleta roda em produção?
3. Aceita que o documento mestre fique no repositório, com ids estáveis, e que o seu papel seja revisar diffs?
4. Concorda com a M7.3 (incidentes registrados e não executados) antes de F3/F4?
5. Confirma a GOV-1 como está (merge automático pelo Claude de fase concluída e aprovada), deixando de dizer que o merge cabe ao titular?
6. O que falta no roadmap para o produto (seção 7) que você priorizaria antes da F3?

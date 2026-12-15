# M7.1 — Autonomia conversacional e operacional: diagnóstico e desenho

- **Data:** 15/12/2026
- **Base:** `main` em `69959a6` (somente leitura; nada implementado, nenhum PR, nenhuma migration)
- **Escopo:** item 3 do parecer do GPT (Trilha B), casos Rogério/Studio 3, no-show G2 e M3.10
- **Fonte dos casos:** registro do GPT no chat "(31) (12) (3)" (15/12, ~14:10 UTC). G2 e M3.10 não têm incidente concreto registrado: entram como famílias de risco, não como falhas comprovadas.

---

## 1. Resumo

1. **O caso Rogério não é um defeito só, são três travas em série.** Mesmo com a IA fazendo tudo certo (consultando o portfólio e oferecendo a unidade livre), a resposta é bloqueada. Comprovei isso com uma sonda que roda a cadeia real (seção 3.1).
2. **Toda recusa de validador vira silêncio + encaminhamento de urgência alta.** Os validadores protegem contra alucinação, mas a falha deles é tratada como "chame a equipe". Esse é o principal mecanismo de perda de autonomia da Guest AI hoje.
3. **A Operational AI não tem consulta transversal de danos (M3.10)** e as falhas das ferramentas saem como frase livre (79 retornos `erro:` em texto, 3 deles com a mensagem crua do banco), sem um código que a IA saiba conduzir (sem permissão, não encontrado, tempo esgotado).
4. **G2 (no-show):** a Guest AI já não marca no-show sozinha, e a Operational AI exige cartão explícito. O risco real que achei é outro: o `markNoShow` completa o identificador que falta pela data de entrada sem filtrar o status da reserva.

---

## 2. Mapa de onde a Guest AI silencia ou encaminha hoje

`slot.server.ts` tem 22 saídas `toHandoff`. Agrupadas:

| Grupo | Saída | Urgência | Legítima pelo invariante? |
|---|---|---|---|
| Escopo/segurança | turno não validado, leitura incerta de quem atende, pressão de autoridade fora da D9, credencial indisponível | normal / alta | Sim (risco) |
| Decisão humana | alteração formal com cartão de 1 toque, exceção comercial | da decisão | Sim (aprovação) |
| **Recusa da cadeia** (`refused`: bloqueio estrutural/semântico depois da nova tentativa, prazo do turno, falha do provedor) | `deterministicFallback` | **alta** para consulta/pergunta comercial e para qualquer dúvida operacional | **Não, na maioria.** É limitação técnica virando dependência humana. |

A cadeia (`turn-chain.ts`) tem 11 etapas críticas. As recusas que mais tiram autonomia são as semânticas (`semantic-validator.ts`, 16 códigos próprios, 16 de texto e os de unidade). Quando uma delas dispara duas vezes (há só uma nova tentativa), o hóspede fica sem resposta e a equipe recebe um chamado de urgência alta.

**Lacuna de evidência:** não medi a taxa real por código em produção. A medição é só leitura (`ai_turn`/sugestões por `refusal`) e é o primeiro passo recomendado da Fase 1 (seção 5).

---

## 3. Guest AI

### 3.1 Família Rogério / Studio 3 — alternativa do portfólio com reserva ativa

**Fato (GPT, 08/12):** reserva HMTCYXQAYE, Studio 3, 13–16/12. A equipe ofereceu "outros studios nesse mesmo local"; o hóspede respondeu "Gostaria sim! Tenho outros amigos que gostariam de ver". A IA escolheu `suggest_alternatives`, foi recusada (`alternatives_without_candidates`), levou ~28 s (prazo de 26 s) e abriu encaminhamento urgente.

**Três travas em série, conferidas no código:**

| # | Trava | Onde | Efeito |
|---|---|---|---|
| T1 | Com estadia ativa, o calendário só busca portfólio para a noite anterior e a da saída, e só se estiverem ocupadas. O período da própria estadia (o que os amigos querem) nunca gera candidato. | `data/property-calendar.server.ts:402-420` (`if (stay) {…}` e `if (stay) return occ;`) | 0 candidatos no prompt |
| T2 | `suggest_alternatives` só aceita dossiê candidato ou alternativa do calendário. O retorno do `query_portfolio` (que já é evidência N3 no registro de unidades) **não conta**. | `validation/semantic-validator.ts:291-320` | `alternatives_without_candidates` |
| T3 | Dizer "livre de 7 a 8" exige `calendarShowsAvailability`, que só olha o calendário do imóvel do turno. O `query_portfolio` também não conta aqui. | `validation/semantic-validator.ts:163-174`, `commitment-text.ts:492` | `text_commitment_undeclared` (availability) |

**Sonda (cadeia real, gerador real, só o transporte do modelo é falso):** o modelo chama `query_portfolio`, recebe o Studio Serena livre e oferece com o link oficial. Resultado:

| Reserva ativa | Estratégia | Resultado | Bloqueios |
|---|---|---|---|
| sim | `suggest_alternatives` | recusado | `alternatives_without_candidates`, `text_commitment_undeclared` |
| sim | `answer` | recusado | `text_commitment_undeclared` |
| não (consulta) | `suggest_alternatives` | recusado | `alternatives_without_candidates`, `text_commitment_undeclared` |
| não (consulta) | `answer` | recusado | `text_commitment_undeclared` |

Ou seja: hoje a oferta só passa quando o **calendário do imóvel da conversa** já trouxe a alternativa (teste D15 existente). A ferramenta que foi criada justamente para isso (`query_portfolio`, Frente 2) não destrava a resposta em nenhuma das quatro combinações.

**Comportamento esperado (titular, via GPT):** consultar o portfólio no mesmo local para as datas, mesmo com reserva ativa, responder com as alternativas, sem encaminhar e sem mexer na reserva.

### 3.2 Família Rogério 2 — reservas consecutivas do mesmo hóspede (12/12)

**Fato (GPT):** reserva HMK55YBRJX, Airbnb. O hóspede, com 13–16/12, reservou mais uma diária 16–17/12 e escreveu "Vou pegar mais 1 dia por segurança". A IA disse que o calendário estava ocupado, exigiu saída 11h do dia 17 e ofereceu o Studio 4.

**Causa no código:** o calendário exclui só a reserva da conversa (`excludeReservationId: turn.reservationId`); a reserva nova do mesmo hóspede aparece como "ocupada por outro". O histórico é só da conversa. Não existe noção de titularidade.

**Divergência com o GPT (para o titular decidir):** o GPT propõe bloquear a resposta comercial e encaminhar para decisão humana. Eu discordo: o hóspede já reservou, não há nada a aprovar. Pelo invariante de autonomia, o certo é a IA **reconhecer a reserva consecutiva** (titularidade como indicador interno, sem expor dado de terceiros) e confirmar com naturalidade: a saída passa a ser no dia 17. Encaminhar aqui seria criar dependência humana para algo que o sistema já sabe.

### 3.3 Situações inéditas e handoff inteligente

- Hoje o desfecho de "não sei montar uma resposta válida" é sempre `deterministicFallback` → encaminhamento. Não existe resposta de condução ("vou conferir isso e já te digo", com a equipe notificada em paralelo e a IA retomando).
- A urgência do fallback é **alta** para quase tudo (`CONTINGENCY_REASON`, `COMMERCIAL_CONTINGENCY_REASON`), o que transforma falha técnica em alarme para a equipe.

### 3.4 Naturalidade

Requisito já registrado (06/12): sem frases prontas, saudações/despedidas repetidas e uso excessivo do nome. Continua sem etapa própria. Entra no oráculo como verificação de estilo, não como bloqueio.

---

## 4. Operational AI (Assistente do Painel)

| Item | Achado | Onde |
|---|---|---|
| Mapa de capacidades | 37 ferramentas (consulta, `preparar_*` com cartão, exportação, imagem). Ações críticas sempre com cartão explícito (`CRITICAL_ACTION_KINDS`). | `src/lib/assistant/tools*.ts`, `assistant-types.ts` |
| **M3.10 danos × imóvel × reserva × hóspede** | Não existe consulta transversal. Danos estão em `reservation_records` (`category = damage`, com `reservation_id`); só há leitura por UMA reserva (`compilar_dossie_disputa`). Uma pergunta de portfólio ("quais imóveis tiveram mais danos e com quais hóspedes") obriga a IA a uma chamada por reserva (N+1), limitada por `maxStepsFor`. | `tools-readonly.server.ts:460-480` |
| Erros de autorização | 79 retornos `{ erro: "…" }` em frase livre, 3 com a mensagem crua do banco (`error.message`, `tools.server.ts:374, 1134, 1190`). A IA não distingue "sem permissão" de "não existe" de "falhou". O contrato (Pilar 3.1) já pede essa distinção. | `tools.server.ts`, `tools-readonly`, `tools-write`, `tools-image` |
| Timeout | Já tem prazo por ferramenta com resultado estruturado (`tool-timeout.ts`, 14/12). Bom modelo para os demais erros. | `assistant/tool-timeout.ts` |
| Volume | Visão 360° é por conjunto (sem N+1), mas usa `.limit(3000/5000)`. Só o panorama avisa truncamento; os outros podem responder parcial em silêncio. | `portfolio-360.ts:206-271`, `tools-readonly.server.ts:292-363` |

---

## 5. Família G2 — no-show

- **Guest AI:** não marca no-show. A política de bastidores (`ops/policy.ts`) só avança entrada/saída/previsão; previsão de chegada atrasada nunca vira no-show. Correto.
- **Operational AI:** `preparar_nao_compareceu` monta o cartão; no-show está em `CRITICAL_ACTION_KINDS` (confirmação explícita sempre). Correto.
- **Risco achado em `markNoShow`** (`dashboard.functions.ts:2206+`): quando falta o `reservationId`, ele é completado por `property_id + checkin_date` com `.limit(1)` **sem filtro de status**. Uma reserva cancelada e uma nova no mesmo dia de entrada (ou gêmeos) podem levar o no-show para a reserva errada. Recomendo exigir correspondência única com status `confirmed` e recusar se houver ambiguidade.

---

## 6. Desenho M7.1

### 6.1 Princípio comum às duas IAs

**Recusa não é encaminhamento.** Um validador diz o que não pode sair; ele não decide quem conduz. Depois de uma recusa, a IA percorre uma escada de recuperação antes de chamar a equipe:

1. nova tentativa com os códigos (já existe);
2. **resposta segura parcial:** responder o que está comprovado e conduzir o resto ("vou conferir X"), sem o trecho recusado;
3. encaminhamento só se o assunto for físico, de risco ou de aprovação (Pilar 3.8), com urgência **normal** salvo risco real.

Isso é a separação "autonomia de inteligência × autoridade de execução" do invariante, aplicada à falha.

### 6.2 Guest AI

| Fase | Entrega | Migration |
|---|---|---|
| **F1 — Rogério** | (a) `query_portfolio` vira evidência de primeira classe: conta como candidato para `suggest_alternatives` e como disponibilidade verificada no texto, só para a unidade e o período que ele devolveu (registro N3 que já existe). (b) Com reserva ativa, pedido de outra unidade (amigos, grupo extra, "outros studios") libera o portfólio para o período pedido ou o da estadia, sem tocar na reserva. (c) Escada de recuperação (6.1) com urgência normal no fallback técnico. (d) Medição só leitura da taxa de recusa→encaminhamento por código. | Não |
| F2 — Continuidade | Titularidade: reservas do mesmo hóspede (identidade já existente em `guest_ai_guest_identities`) marcadas como "outra reserva sua" no calendário e no contexto, sem dados de terceiros. Histórico entre conversas do mesmo hóspede, só leitura, mesma conta. | A confirmar |
| F3 — Inéditas e naturalidade | Protocolo de situação inédita (conduz, pesquisa com as ferramentas, assume incerteza, notifica a equipe em paralelo só quando precisa). Etapa de naturalidade já registrada. | Não |

### 6.3 Operational AI

| Fase | Entrega | Migration |
|---|---|---|
| **F1 — Erros explícitos** | Contrato único de erro de ferramenta: `{ codigo: sem_permissao | nao_encontrado | tempo_esgotado | falha_leitura | parcial, orientacao }`, mapeando o código do Postgres (42501, PGRST116) e "vazio por RLS". Substitui o `error.message` cru. Flag `truncado` em toda leitura com limite. | Não |
| F2 — M3.10 | `consultar_danos_portfolio`: uma consulta por conjunto em `reservation_records` (danos) juntando imóvel e reserva (hóspede com as regras de PII do painel), filtros de período/imóvel, totais, paginação por cursor e aviso de truncamento. Só leitura, cliente da pessoa (RLS). | Não (índice opcional, a medir) |
| F3 — `markNoShow` | Correspondência única e status `confirmed` ao completar o identificador; ambíguo ⇒ recusa com código. | Não |

### 6.4 Oráculo comportamental

Duas camadas, para não depender de modelo pago nem de auditoria eterna:

1. **Determinística (CI):** a sonda deste diagnóstico vira suíte. Cada família tem casos com a saída do modelo roteirizada, rodando a cadeia, o gerador, as ferramentas e os validadores reais. Verifica o desfecho (`reply` / silêncio / encaminhamento e urgência), não o texto.
2. **Com modelo real (offline, sob demanda):** os mesmos casos com o modelo de produção, teto de custo por rodada, para medir qualidade e naturalidade. Não bloqueia merge.

Famílias iniciais: Rogério (4 combinações acima + "sem nada livre" + falha da ferramenta), reservas consecutivas, no-show G2 (atraso ≠ no-show, "não vou mais" não marca nada, cancelada + nova no mesmo dia), M3.10 (permissão parcial, volume acima do limite, tempo esgotado).

**Critério de suficiente por fase:** casos da família passando, zero regressão nas suítes existentes e os itens materiais do GPT (autoridade, isolamento, nada executado sem autorização). Uma rodada de parecer.

---

## 7. Decisões pendentes do titular

1. **D-M71-1:** autorizar a implementação da F1 da Guest AI (Rogério) e da F1 da Operational AI (erros explícitos). Nenhuma das duas tem migration.
2. **D-M71-2:** reservas consecutivas do mesmo hóspede: a IA reconhece e confirma sozinha (minha recomendação) ou encaminha para a equipe (proposta do GPT).
3. **D-M71-3:** urgência do encaminhamento técnico (`deterministicFallback`): de alta para normal, mantendo alta só para risco.

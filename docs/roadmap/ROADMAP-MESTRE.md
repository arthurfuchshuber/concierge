# ConciergeIA — Roadmap Mestre

Versão 1, 16/12/2026. Mantenedor: Claude. Revisor de diffs: GPT. Decisor: titular.

Este é o documento oficial do planejamento do ConciergeIA. Ele substitui as listas de fases trocadas nos chats e reúne tudo num só lugar: escopo, dependências, decisões e status.

O que ele não faz é provar entregas. A prova continua nos commits, PRs, testes, logs e evidências de produção. Nenhum status de execução vale sem a evidência na coluna "Evidência".

Base desta versão:
- o Escopo Mestre de 12/12 (F1–F12, H1–H6, A1–A6, LVD, CSI);
- a reestruturação M1–M8 de 14/12;
- a M7.2 de 15/12;
- as atualizações de 16/12 (Fase 39, Fase 46, "duas IAs sempre");
- a auditoria geral de 16/12, com o contraponto do GPT;
- a `main` em `a828ab1`.

---

## 0. Como manter este documento

1. **Os ids são permanentes.** Um id nunca ganha outro significado. Quando uma fase é absorvida, substituída ou cancelada, o id continua aqui com o status `absorvido`, `substituído` ou `cancelado` e aponta para o destino.
2. **Status, sempre um destes:**
   - `não iniciado`
   - `desenho aprovado`
   - `implementação autorizada`
   - `em andamento`
   - `executado` (código na `main` ou execução feita)
   - `homologado` (aceito pelo titular ou pelo critério de homologação da fase)
   - `parcial`
   - `bloqueado`
   - `backlog`
   - `absorvido`, `substituído` ou `cancelado`
3. **Desenho aprovado ≠ implementação autorizada ≠ executado ≠ homologado.** Cada passo exige a sua própria evidência.
4. **Toda linha diz qual IA é afetada:**
   - **G** = Guest AI
   - **O** = Operational AI (Assistente do Painel / Copiloto)
   - **G+O** = as duas IAs ou a fundação compartilhada
   - **—** = fora das IAs

   Regra do titular (16/12): o projeto tem sempre duas IAs, e nenhuma evolução de arquitetura é planejada para uma só.
5. **Toda mudança passa por PR.** O PR que conclui uma etapa atualiza este arquivo no mesmo commit. O GPT revisa o diff, sem reescrever o documento inteiro.
6. **Diretriz nova do titular** entra no mesmo dia, na seção 9, com a data e as palavras dele.
7. **Pareceres:** no máximo uma rodada por etapa, salvo defeito material concreto (regra de 15/12).
8. **Merge:** segue a GOV-1 (seção 7). Deploy, produção, migrations e secrets ficam sempre com o titular.
9. **Atualização vinda do GPT (GOV-8, 16/12):** quando o titular levar ao GPT um parecer do Lovable, um incidente ou uma diretriz nova, o GPT termina a resposta com o bloco abaixo, ou com "ATUALIZAÇÃO DO ESCOPO MESTRE: nenhuma". O titular repassa o bloco ao Claude (ou pede "atualize o escopo"). O Claude aplica o bloco literalmente num PR e confere os ids, as dependências e o vocabulário de status. Sem conflito, faz o merge pela GOV-1 sem nova rodada de parecer. Havendo conflito com o documento, devolve ao GPT só o conflito. Recomendação do GPT nunca vira decisão do titular sem manifestação expressa dele.

```text
=== ATUALIZAÇÃO DO ESCOPO MESTRE ===
Origem: <Lovable / titular / incidente / auditoria>, <data e hora UTC ou "não informada">, <resumo de uma linha>
Base: ROADMAP-MESTRE @ <commit consultado>
Itens:
- AÇÃO: NOVO | STATUS | ALTERA | ABSORVE | CANCELA | DECISÃO
  ID: <id existente ou "novo: proposto X", seguindo a numeração do documento>
  SEÇÃO: <seção ou macrofase>
  IA: G | O | G+O | —   (G+O = impacto efetivo nas duas IAs)
  TÍTULO: <nome curto>
  STATUS: <vocabulário da seção 0>
  EVIDÊNCIA: <PR/commit/log conferido; ou "relato do titular/Lovable, não conferido">
  DEPENDE DE: <ids ou "—">
  TEXTO: <1–3 frases com escopo, critério de aceite ou mudança de status>
Decisões do titular necessárias: <lista ou "nenhuma">
Ressalvas de governança: <limites, dependências, falta de autorização ou "nenhuma">
=== FIM ===
```

Referências de chat seguem o formato `[conversa.mensagem]` da auditoria geral de 16/12. A conversa 00 é "ConciergeIA: Arquitetura das IAs", de 05/12, e a 51 é "(31) (12) (7)".

---

## 1. Visão em uma página

| Ordem | Frente | Id | IA | Status | Próximo passo |
|---|---|---|---|---|---|
| 0 | Proteção imediata | M4.P1–P6 | — | em andamento | M4.P2, M4.P4, M4.P5 e M4.P6 executados; M4.P1 executado (repositório mantido público); M4.P3 em andamento (fase 1 concluída no PR #460; fases 2 e 3 pendentes). H2/R1 executado e aplicado |
| 1 | Execução estável do Painel | 7.2.4 (+ parte da 7.2.2) | O | executado (PR #431, `ca9f3968`) | Medir na conferência semanal e na C.3 |
| 2 | Fundação comum das duas IAs (Trilha C) | C.1 = 7.2.10-A | G+O | executado | Medir na C.3 (chave `ASSISTANT_AI_CORE` desligada) |
| 3 | Trilha C | C.2 = 7.2.10-B (absorve 7.2.2) | G+O | executado (PR #437, `2c7ade6f`) | Chaves `ASSISTANT_AI_ROUTER` e `GUEST_AI_ROUTER` desligadas até a C.3 |
| 4 | Trilha C | C.3 = 7.2.10-C | G+O | desenho aprovado | Execução suspensa pelo titular em 16/12 (sem custo de IA); conferência semanal sem custo às terças |
| 5 | Remedição M7.1 | M7.1-R | G+O | não iniciado | 22/12 10:00 BRT: repetir a medição de 01–15/12 |
| 6 | Incidentes registrados | M7.5 | G+O | em andamento | M7.5.1, .2, .3, .4, .5, .6 e .10 executados (M7.5.2 no PR #461); M7.5.7 subtemas 1 a 5 executados; late checkout do caso L. conferido sem defeito (decisão humana com 1 clique). Seguem .8 e .9 e as homologações do M7.5.7 |
| 7 | Fatos comerciais nas duas IAs | M3.39, M3.46-X, M7.6 | G+O | parcial | Auditoria do writeback, contratos `listing.*.v1`, consumo |
| 8 | Danos e preços no Painel | 7.2.5, 7.2.6 | O | não iniciado | Depois da Trilha C |
| 9 | Trilha A: fechamento da H3-b | H3-b | — | homologado | Encerrada em 17/12 (COL feita, sem defeito material, com ressalvas). E4–E6 em backlog |
| 10 | Arquitetura conversacional e autonomia | F3, F4 | G+O | não iniciado | Pode começar em paralelo à M7.5 |
| 11 | Produto SaaS 360° | P1–P10 | — | ver seção 6 | Decisões do titular |

Caminho crítico das IAs: 0 → 1 → C.1 → C.2 → C.3. M7.5 e F3/F4 correm em paralelo. A M7.5 é exigida para homologar F3/F4, mas não para começá-las (parecer do GPT de 16/12).

---

## 2. M1 — Arquitetura soberana das duas IAs

Status do grupo: `em andamento`. Fonte: [45.90], atualizado em 16/12.

| Id | Item | IA | Status | Evidência / observação |
|---|---|---|---|---|
| M1.1 | Duas IAs: Guest AI e Operational AI | G+O | homologado | Invariante do titular de 07/12; reforçado em 16/12 [51] |
| M1.2 | Persona + Contexto + Princípios | G+O | desenho aprovado | [45.90] |
| M1.3 | Autonomia ponta a ponta | G+O | desenho aprovado | Invariante de 07/12 |
| M1.4 | Condução Infinita da Guest AI | G | desenho aprovado | [29.44], [30.28 F4.6] |
| M1.5 | Autonomia operacional e visão 360° do tenant | O | desenho aprovado | [45.90] |
| M1.6 | Autoridade específica por papel | G+O | desenho aprovado | Inteligência compartilhada, autoridades separadas |
| M1.7 | Inteligência elástica (arquitetura) | G+O | desenho aprovado | Titular [00.17], [00.20], [01.1]; GPT [01.2], [01.4]. Executada pela Trilha C |
| M1.8 | Seleção dinâmica de modelos por complexidade, risco, latência e custo | G+O | desenho aprovado | Executada pela Trilha C (C.2) |
| M1.9 | Segurança, isolamento, autorização e auditoria como limites invioláveis | G+O | desenho aprovado | [45.90] |
| M1.10 | Identidade operacional delegada (D-ARQ-1) | O | não iniciado | Decisão pendente do titular (seção 8) |
| M1.11 | Context Engine compartilhado: as duas IAs leem os mesmos fatos canônicos, com autoridades distintas | G+O | desenho aprovado | GPT [51], 16/12. Equivale à F9.1 da mensagem de 16/12 |

### Decisão de modelos (fonte única)

O titular decidiu em 05–06/12, nas suas próprias palavras:
- "elasticidade de inteligência entre low e o modelo mais inteligente possível" [00.17];
- "transferir de uma para a outra (gemini to openai) e vice-versa" [00.20];
- "o modelo principal precisa ser o gemini mais recente sempre … fazer fallback para o openia quando necessário e nao ao contrário" [01.1].

Arquitetura-alvo, confirmada pelo GPT em [51] em 16/12:
1. Gemini mais recente como principal nas duas IAs.
2. GPT-Astra como escalonamento por complexidade, insuficiência ou necessidade real de mais capacidade. Ele não serve para detectar incidentes.
3. Retorno ao Gemini quando a tarefa puder continuar nele.
4. Transferência de mensagens relevantes, contexto autorizado, resultados de ferramentas, estado, decisões e pendências. O raciocínio interno de um provedor nunca é transportado para o outro.
5. A troca de modelo não altera autoridade, permissão nem governança.

Como está o código na `main` `a828ab1` (é isto que a Trilha C corrige):
- O Assistente do Painel usa sempre `openai/gpt-6-astra` (`src/lib/llm/models.ts:36`).
- A Guest AI usa Flash e sobe para o Astra quando uma regex detecta incidente (`src/lib/guest-ai/turn/contracts.ts:139-157`).
- Não há transferência entre modelos.

---

## 3. Trilha C — Fundação comum das duas IAs

Status do grupo: `desenho aprovado`. Dono: Trilha B (thread M7.2).

Aprovação:
- GPT: 7.2.10 em 15/12 e Trilha C no contraponto de 16/12;
- titular: realinhamento aprovado em 16/12 19:29 UTC.

A Trilha C executa M1.7, M1.8, F5 e M7.3. Ela reaproveita os ids 7.2.10-A/B/C, que continuam valendo.

| Id | Item | IA | Status | Critério de pronto |
|---|---|---|---|---|
| C.1 (7.2.10-A) | Camada única de provedores: adaptadores Gemini e OpenAI e laço de ferramentas agnóstico | G+O | executado | O mesmo contrato funcional passa nos dois provedores (ver a lista abaixo da tabela) |
| C.2 (7.2.10-B) | Router elástico por sinais estruturais, esforço adaptativo, prazo, repetição controlada, transferência com contexto e retorno ao Gemini | G+O | executado | Telemetria com modelo, motivo da troca, custo e latência por turno. Decisão de troca explicável e auditável. Limite de trocas por turno e circuit breaker |
| C.3 (7.2.10-C) | Comparação e homologação | G+O | desenho aprovado | As 16 perguntas reais do Painel e uma amostra representativa da Guest AI. Mede acerto, uso de ferramentas, permissões, vazamento, custo e latência, não semelhança de texto. O padrão só muda se a qualidade não cair |

Evidência da C.1 (16/12/2026, pareceres do GPT favoráveis): A1 = PR #433 (merge 236e1cae), catálogo único, níveis L0–L4 e provedores em `src/lib/ai-core/`, Guest AI só importa. A2 = PR #435 (merge da6183d5), `runToolAgent` para a Operational AI atrás da chave `ASSISTANT_AI_CORE` (desligada), equivalência com o mesmo modelo. A3 = esquemas das ferramentas nos dois formatos e reserva Astra↔Flash só em falha recuperável do provedor (`ai-core/reserve.ts`), só no caminho `ai-core`. O laço da Guest AI não migrou (parecer do GPT). Ligar a chave em produção é decisão do titular; a compatibilidade real com o gateway e a qualidade são medidas na C.3.

Evidência da C.2 (16/12/2026): desenho aprovado pelo GPT na revisão 3 (`DESENHO-C2-ROUTER.md`, commit 3fe03ec6, ajustes AJ-01 a AJ-08), B1–B6 liberadas pela GOV-1. Código em `src/lib/ai-core/router/` (política e rota inicial, sinais estruturais, nível por fornecedor, circuito em memória por fornecedor), escalonamento em fronteira segura dentro do `runToolAgent`, rota inicial e nova tentativa corrigível na Guest AI. Tudo atrás das chaves `ASSISTANT_AI_ROUTER` (só junto com `ASSISTANT_AI_CORE`) e `GUEST_AI_ROUTER`, desligadas: o modelo efetivo em produção não mudou. Sem migration. Telemetria: `meta.turn.route` no Assistente e log `[guest-ai-router]` na Guest. Ligar as chaves e comparar é a C.3, com autorização do titular.

Evidência do desenho da C.3 (16/12/2026, parecer final do GPT favorável): `DESENHO-C3.md` revisão 3, commit 39508852 (branch de auditoria `auditoria/c3-desenho`). Braços P0 legado, P1 ai-core com Astra fixo (controle do laço) e P2 ai-core com router; Guest G0 legado e G1 com router. Corpus: 16 perguntas reais e 16 sintéticas do Painel; 42 itens da Guest (35 reais, 7 sintéticos, inclusive um por família de bloqueio de autoridade). Snapshot lógico validado por equivalência de leituras (não transacional). Textos só numa tabela privada isolada, apagada no fim; origem de custo `c3.comparison` mantida no livro. Fato crítico e bloqueio de autoridade com tolerância zero; regressão não crítica confirmada numa 3ª repetição. Teto de US$ 150. Continuam com o titular, cada uma em separado: escrever a rota (C.3-B), a migration da origem e da tabela, a execução com segredos e teto (C.3-C), a avaliação cega e cada chave do rollout.

O contrato funcional da C.1 cobre:
- ferramentas, argumentos, resultados e erros normalizados;
- estado e timeout/retry;
- idempotência;
- custo por provedor;
- tradução do nível de esforço por adaptador.

Requisitos da 7.2.2 preservados dentro da C.2: planejamento em esforço alto, leituras em médio, síntese no esforço original, preparação de ações em máximo, timeout por chamada com repetição controlada, prazo global de 150 s, oito passos e cache seguro.

O router (C.2) separa os tipos de falha:
- falha de planejamento pode justificar escalonamento;
- falha técnica pede outra estratégia;
- falha de autorização é respeitada;
- dado ausente é comunicado;
- provedor fora do ar aciona a contingência.

Isso vem do GPT em [51].

---

## 4. M2 — Evolução funcional (F1–F12)

Nomes oficiais do Escopo Mestre de 12/12 [30.28]. Status do grupo: `parcial`.

| Id | Fase | IA | Status | Evidência / observação |
|---|---|---|---|---|
| F1 | Fundação e auditoria da Guest AI | G | homologado | Auditoria de 29/11 (326 turnos, 73 conversas, 13 imóveis) |
| F2 | Auditoria e evolução das limitações da Guest AI | G | parcial | F2.1 executada; F2.2–F2.4 parciais |
| F2.5 | Silêncio inteligente, percepção contextual e naturalidade | G | implementação autorizada | Execução não confirmada [45.90]. Conferir na `main` |
| F2.6 | Método de acesso, soberania das fontes e evidências | G | implementação autorizada | Execução não confirmada [45.90] |
| F2.7 | Continuidade de reservas, calendário, PriceLabs e governança comercial | G | não iniciado | O id teve três significados em 12/12 [29.38, 30.28, 31.2]; vale o de [45.90] |
| F2.8 | Perguntas redundantes sobre checkout | G | não iniciado | [45.90] |
| F2.9 | Continuidade entre reservas consecutivas | G | parcial | Guest F2 (PR #421, `6cd035e`) cobre reserva consecutiva do mesmo hóspede |
| F3 | Arquitetura conversacional definitiva | G+O | não iniciado | Pode começar em paralelo à M7.5 Consolidação 19/12: compreensão de procedimentos vigentes e suas transições, interpretação contextual de fontes, inferência operacional fundamentada, esclarecimento de incertezas e reconhecimento multimodal de evidências (M7.5.11 a 13) |
| F4 | Autonomia e condução ponta a ponta | G+O | não iniciado | Idem Consolidação 19/12: autonomia proporcional à confiança, ao risco e à autoridade; menos dependência humana por hiper-literalidade; escalonamentos legítimos e separação entre julgamento da IA e execução do código preservados |
| F5 | Inteligência adaptativa e seleção de modelos | G+O | absorvido | → Trilha C |
| F6 | Memória, contexto e continuidade | G+O | não iniciado | Depende de M1.11 |
| F7 | Permissões, autoridade e autonomia operacional | G+O | parcial | M7.1 Op F1–F3 (PRs #420, #422, #424) |
| F8 | Desenvolvimento da Operational AI | O | parcial | M7.1 Op e M7.2 |
| F9 | Visão operacional 360° multi-imóvel | O | não iniciado | 3.10 e 7.2.5 são os primeiros passos |
| F10 | Segurança e isolamento multi-tenant | — | parcial | Fases 47/48 (PRs #368, #369) e blindagens do Lovable de 15–16/12 |
| F11 | Observabilidade, auditoria e custos | G+O | parcial | PR #430 (medição do turno) e catálogo de preços |
| F12 | Validação integrada das duas IAs | G+O | não iniciado | Vira M8.10–M8.12 |

---

## 5. Frentes por macrofase (M3–M8)

### M3 — Infraestrutura e esteira oficial de dados

| Id | Item | IA | Status | Evidência / observação |
|---|---|---|---|---|
| M3.45 | F45 Cofre de credenciais | — | executado | PR #362 |
| M3.46 | F46 Esteira oficial de dados do anúncio (Channex `listing_details`, `normalized.host_listing`, backfill 14/14) | G+O | executado | PR #363 |
| M3.46-X | Expansão: contratos `listing.pricing.v1` e `listing.booking_rules.v1` (taxas, modalidades, caução, pets, antecedência em horas, dado ausente ≠ zero) | G+O | parcial | Feito pelo Lovable em 15–16/12, direto na `main`. Validação técnica pendente (GPT [51]) |
| M3.39 | Fase 39: integridade do writeback Channex/Airbnb (leitura ao vivo, mesclagem de `standard_fees`, validação antes do envio, readback, concorrência) | — | executado | Relato do titular de 16/12 (19 anúncios restaurados). Falta auditoria independente |
| M3.1 | Consolidar os contratos D9, Dossiê e Context Engine | G+O | não iniciado | Base da M1.11 |
| M3.10 | Agregação relacional transversal do portfólio | O | parcial | `consultar_danos_portfolio` executado na M7.1 Op F2 (PR #424). Hóspede e checkout ainda faltam (7.2.5) |

### M4 — Hardening e segurança

| Id | Item | IA | Status | Evidência / observação |
|---|---|---|---|---|
| M4.P1 | Retirar possível dado pessoal real de fixture pública e avaliar o histórico do Git | — | executado | Fixtures neutralizadas nas duas áreas: PR #448 (`f0f005ad`), PR #450 (`cfdb9f64`) e PR #455 (`dea1acb4144c851b99c4e3d2088c9513df598923`). Titular decidiu (cartão, 17/12 03:31 UTC) manter o repositório público e proteger a `main`, porque no GitHub Free o repositório privado perde a proteção de branch. A neutralização de dados sensíveis e fixtures continua obrigatória; resíduos históricos seguem no escopo próprio |
| M4.P2 | CI de testes no GitHub (suíte inteira na `main` e nos PRs) | — | executado | PR #453 (`36fc8c7b94f7dda60aa529e83ff9d27779d2ee56`): `.github/workflows/testes.yml` com jobs `conhecimento-pr` e `conhecimento-main` separados (guarda restrita à `main`; nunca mergeia sozinho), `testes` e `testes-banco` em `ubuntu-24.04` com PostgreSQL 16. Run 49951971259 provou a guarda sem escrita; run 49951972948 integralmente verde (relato da Trilha A). Não substitui a decisão da M4.P3 |
| M4.P3 | Regra para os commits do Lovable na `main`: branch + PR + CI, ou uma regra alternativa explícita; proteção da `main` | — | em andamento | Titular escolheu A em 17/12. Fase 1 CONCLUÍDA: PR #460 mergeado por squash `d980db2b1f64f4a4f08979feb2e617e26e350c1f` após CI integral verde no último HEAD (`0be58c6b`), revisão técnica favorável do GPT com separação entre jobs que executam código não confiável e jobs privilegiados (`conhecimento-pr` só leitura + artefato; `conhecimento-pr-publicar` sem executar código do PR; `lovable-pr.yml` por `workflow_run`); prova temporária relatada pela Trilha A. Fase 2 autorizada pelo titular em 17/12 (cartão): permissão para o GitHub Actions criar PRs e só merge commit configurados e conferidos; a regra da `main` foi configurada e conferida em 20/12 pela API do GitHub (exige os checks `testes` e `testes-banco`, vale para administradores, sem force-push e sem exclusão, 0 aprovações obrigatórias). Roadmap do PR #465 incorporado à `main` pelo merge commit `e2afa963`. Fase 2 CONCLUÍDA. Fase 3 (prova ponta a ponta com edição real pelo Lovable) liberada, ainda não executada |
| M4.P4 | Tetos de custo por chamada (US$ 0,01) depois de 01/01/2027: medir o custo real e recalibrar, sem remover | G+O | executado | PR #449. Leitor de sinais e aprendizado: teto de tamanho (9.833 e 8.213 tokens estimados = a janela de hoje), que não depende do preço; modelo sem preço continua recusado. Titular escolheu recalibrar (cartão, 17/12 00:59 UTC) e determinou que mudança de fornecedor seja absorvida sozinha pelo código (17/12 00:59 UTC). Medido em 30 dias: máximo US$ 0,0018 e 0,0026. Oráculo `m4p4-tetos-2027.test.ts` |
| M4.P5 | Corrigir o workflow do catálogo de preços (falhou em 15 e 16/12) | — | executado | PR #451 (`6516ed71`): a página de preços do Google trocou de Markdoc para HTML em 15/12; parecer do GPT favorável; execução manual de 17/12 01:04 UTC verde (run 49947227187) |
| M4.P6 | Atualizar a documentação das IAs: o bloqueio por inatividade ainda está em `AGENTS.md` e em `src/generated/system-knowledge.ts` | O | executado | PR #452. Base do Assistente regenerada (sem o bloqueio removido no PR #405); `AGENTS.md` marca a função como removida; guarda `system-knowledge-fresh.test.ts` falha se a cópia versionada ficar diferente das fontes |
| M4.F49 | Fase 49: brechas do scanner do Lovable e DRE do repasse no card | — | executado | Pedido do titular (17/12). (1) `lov_finding_a270ff1a18893b38`: `/api/fiscal-connection` recusa com 403 `password_change_required` quem ainda tem senha provisória (`mustChangePasswordFromAuthHeader`, antes de validar o token); só o titular usa a rota, sem interface, nenhum fluxo de operação passa por ela. (2) `lov_finding_717645323ccbab82`: link iCal da jornada validado por `isValidAirbnbIcalUrl` (`src/lib/airbnb-ical-url.ts`: limite de 2.048 caracteres, `URL`, host `airbnb.<tld>` igual ao servidor, caminho `/calendar/ical/<id>.ics`); a regex antiga levava 0,9 s com 11 mil caracteres e 7,4 s com 22 mil; o único link real gravado em produção continua aceito (consulta agregada só leitura). (3) `lov_finding_6912e4130b098e0e`: guest-push com sessão de outro imóvel responde `guideAccessDeniedResponse()` (status, corpo e cabeçalhos iguais ao guia inexistente). (4) Falsos positivos de produto, sem mudança de comportamento: tradução (`lov_finding_47e5effa952fcd4e_38b700d6`) e dica diária (`lov_finding_600c3aaf6b3b194f_115edb53`) seguem abertas ao hóspede com passe assinado do guia; convite de equipe (`lov_finding_889f72e422dedc07_fe9faded`) já exige login, `equipe.write` e autoridade de e-mail da conta. Dispensar os três no painel de segurança do Lovable cabe ao titular. (5) Card: "Repasse Líquido Total" virou "Repasse Total", verde com "+", última linha depois de Anfitrião e Coanfitrião; cálculo (anfitrião + coanfitrião) inalterado. Testes: `fase49-scanner-brechas.test.ts`, `fiscal-connection-endpoint.test.ts`, `reservation-identity.test.ts`. Sem migration, secrets ou produção |
| M4.F49b | Fase 49: Resolução Integral dos Apontamentos de Segurança do Scanner e Recuperação de Tipagens | M4.F49 | executado (migration 20261217200000 aplicada em produção, conforme conferência de 17/12; aplicação registrada pelo titular em 20/12) | Continuação do PR 506 (17/12). Tipagens: `reservation_payout_events`, `cohost_estimate_apply` e `cohost_rule_for_property` voltaram ao `types.ts` (as colunas de `property_reservations` já vieram no PR 503). P2 (`activated_at`): produção já tem o gatilho `trg_guard_property_activation` (`guard_property_activation`, SECURITY DEFINER), que recusa mudança por sessão comum; não há migration dele no repositório (deriva registrada), nada novo a aplicar. P5 calendário do guia: limite por IP de 40 para 15/min; resposta igual (o portão do guia usa os pares entrada/saída antes de o hóspede ter passe; exigir passe ou lista opaca vai como decisão do titular). P6 `trackGuideEvent`: 30/min por IP com resposta silenciosa `{ok:true}`; seção até 40 caracteres sem HTML e sessão só letras, números, `_` e `-`. P7: migration `20261217200000_fase49_guarda_plano_membros_convites.sql` (gatilho BEFORE INSERT em `account_members` e `account_member_invites`, mesma regra do `grantFrom`; as tabelas do pedido `account_subscriptions`/`account_companies.plan_status` não existem), testada em banco local (9 casos), NÃO aplicada. P8 convites: no máximo 10 envios por hora por titular somando convite, reenvio e reenvio em massa (regra nova; mantidos 20 convites novos por 24 h, 1 e-mail por convite por hora e 50 por rodada). P9 tradução: continua sem login; hóspede ganha teto de 15 traduções por hora por sessão do guia, além dos 15/min e 30/dia já existentes; equipe sem mudança. P10 dica diária: cache já era lido antes do modelo; limite por IP de 20 para 10/min. P11 push da equipe: texto do hóspede passa por `sanitizeGuestMessage` em `guestPushBody` (handoff, ops-push e decisão da IA); limite de 90 caracteres do mockup aprovado mantido. Testes: `fase49-scanner-brechas.test.ts`, `fase49-guarda-plano-membros.db.test.ts`. Sessão real na interface não exercitada |
| M4.F49c | Fase 49: guia acessado só com o código da reserva (sem datas antes do código) | M4.F49b | executado | Decisão do titular (17/12 20:04 UTC): o guia é acessado apenas com o código da reserva. `getGuideCalendarAvailability` devolve só `hasFeed` (se o imóvel tem reservas ligadas); as entradas/saídas dos próximos 14 dias não saem mais do servidor. A tela de datas de reserva (guia sem a etiqueta Check-In & Check-Out, ou imóvel ainda sem reservas) segue existindo, agora com escolha livre e sem saída preenchida sozinha. Em produção os 8 guias publicados usam o código (consulta só leitura). Sem migration |
| H1 | Hardening 1 | — | homologado | PR #292, `44d254c` |
| H2 | Hardening 2 | — | parcial | PR #294 (`cf8a8dc`). R3 concluído. R1 executado e aplicado (ver H2/R1). R1a (leituras do Assistente) com a Trilha B. F4-02 depende da decisão do titular sobre a abrangência da leitura financeira. `properties.owner_contact_id` fora do R1, item separado |
| H2-R1-DIAG | Diagnóstico de fechamento da integridade ficha/imóvel (H2/R1) | — | proposto | Só leitura e desenho: todos os caminhos que criam ou alteram o vínculo, cobertura da validação por conta, integridade dos vínculos existentes (sem reparo), desenho mínimo no banco com oráculo determinístico, separação código × migration. Sem código, migration, RLS ou produção nesta etapa; sem misturar F4-02 nem H3-c |
| H2/R1 | Integridade dos vínculos financeiros na mesma conta | — | executado | PR #459 mergeado por squash `a5df0746e1b4328848b54fd2e5520615229ef65f`; migration aplicada pelo titular (autorização em 17/12) no editor SQL do Lovable; conferência somente leitura em produção relatada pela Trilha A: as cinco constraints novas com as definições esperadas e as três FKs simples antigas removidas. R1 fechado. R1a, F4-02 e `properties.owner_contact_id` permanecem separados |
| H3-a | Hardening 3-a | — | homologado | PR #297, `5cadf37` |
| H3-b | Coleta SQL com máscara de segredos (R10) | — | homologado | Depende de E1, E2, E3 e COL. PR #444 `868bddcbc21d9d8c202770b45ac37a408f1440ae`; COL-0 e COL-1 em 17/12 00:40–00:44 UTC (relatório do titular, não conferido independentemente). Ver o detalhe da Trilha A abaixo |
| H3-c | Autoridade de escrita das datas e horários oficiais do guia (D-H3-5) | G+O | executado | PR #471 mergeado pela GOV-1 por merge commit `1f7552719a5211afb44a78a99c1a7417ec6aa029`. S1/S2/S3 incorporadas ao repositório. A S2 (migration `20261217070000`) foi APLICADA em produção pelo titular em 17/12 (11:12 UTC), após a fotografia de produção de `guide_access_logs`, com conferência pós-aplicação OK (ver H3-C-S2). Homologação funcional pendente: teste de uso real do titular pela tela da equipe |
| H3-C-S2 | Restrição de UPDATE por coluna em `guide_access_logs` (aplicação da S2) | G+O | executado | Migration `20261217070000` (PR #471, merge `1f755271`) aplicada em produção pelo titular em 17/12 (11:12 UTC) pelo pacote de GOV-MIGRATIONS-01.3. Conferência pós-aplicação só leitura OK: `authenticated` com UPDATE só em `guest_arrival_time`; `service_role` mantém UPDATE da tabela; anon e PUBLIC sem UPDATE; RLS, políticas e gatilhos inalterados; histórico com 1 comando e md5 igual ao pacote. Homologação depende do teste de uso real do titular (alterar o horário de chegada pela tela da equipe). Depende de H3-c |
| D-H3b-2 | Autoridade sobre `guest_arrival_time` (execução × gestão) | G+O | decidido | Titular escolheu "Toda a equipe que vê o imóvel" (cartão, 17/12 03:18 UTC): horário previsto de chegada é dado de execução. Define a autorização do servidor, o privilégio de UPDATE no banco e o gate visual de C2 na H3-c |
| H4 | Integridade das transições do funil e versionamento do gatilho de preço (F1-01, F1-05/DRIFT-02) | G+O | em andamento | Escopo original recuperado do laudo da auditoria de 07/12 (seção 8). Dividida em H4.1 (versionamento do gatilho de preço) e H4.2 (transições de `guest_arrival_status`). Diagnóstico só leitura da Trilha A (17/12) aprovado pelo GPT. DRIFT-01/03 seguem separados (H4-DRIFT) |
| H4.1 | Versionamento do gatilho de preço da limpeza (`guard_cleaning_price_change`, DRIFT-02) | — | em andamento | PR #466 mergeado por merge commit `9a8316736952dd445ed7fb934b0479af88315430` com o corpo de 07/12. A fotografia de produção de 17/12 revelou corpo e gatilho de INSERT adicionais; corrigido pela H4.1b (PR #469, merge `028964a3b4ed49c633df1e3b7fc9a36966bc48f0`). Homologação depende da aplicação autorizada em produção e da validação posterior |
| H4.1b | Paridade da H4.1 com a fotografia de produção de 17/12 | — | executado | PR #469 mergeado pela GOV-1 por merge commit `028964a3b4ed49c633df1e3b7fc9a36966bc48f0` (HEAD `1e525feafe507c3f026695f294b837a8dbd364ec`), após CI integral verde no mesmo HEAD (testes, testes-banco, conhecimento-pr) e parecer técnico favorável do GPT (17/12): corpo byte a byte de `drizzle/migrations/0030`, ACL de EXECUTE exatamente {dono, `service_role`} sem repasse, gatilhos de UPDATE OF e de INSERT; 25 testes e 7 mutantes mortos. O merge não é homologação de produção: a migration ainda precisa de autorização do titular para ser aplicada e validada |
| H4.2-DIAG-PROD | Fotografia de catálogo de `guest_arrival_status` em produção | — | executado | Autorizada pelo titular (cartão, 17/12 03:18 UTC) e executada em 17/12 por 1 SELECT só leitura; saída fora do GitHub. SELECT único só leitura, sem dados de hóspedes, testado em PostgreSQL 16 local. Complementado conforme parecer do GPT: ACLs efetivas (`relacl`/`attacl`, PUBLIC, `has_table_privilege`/`has_column_privilege`), herança e atributos dos papéis, dono, linguagem, volatilidade, `proconfig`, ACL e definição completa das funções de gatilho e de autoridade. Achados: 10 gatilhos (3 guardas `trg_guard_no_show_mark`, `trg_cleaning_completion_integrity`, `trg_cleaning_override_integrity` sem migration em nenhum dos dois caminhos), `authenticated` com INSERT/UPDATE em todas as colunas e TRUNCATE na tabela |
| H4-TRUNCATE-DIAG | Diagnóstico de privilégios TRUNCATE e caminhos chamáveis | G+O | executado | Fotografias só leitura de produção (17/12; a 2ª autorizada pelo titular às 11:06 UTC): `authenticated` com TRUNCATE em 97/145 tabelas de `public` e `anon` em 87/145; USAGE, privilégios e inventário de funções por esquema; `pgmq` sem USAGE para anon/authenticated; nenhuma função chamável de `public` com TRUNCATE ou SQL dinâmico. Nenhum caminho explorável identificado. Storage e realtime: não exploráveis no cenário examinado, com ressalva de defesa em profundidade (funções INVOKER). A configuração efetiva do PostgREST não foi confirmada por chamada à API. Não altera privilégios nem produção |
| H4-TRUNCATE-REVOKE | Revogação de TRUNCATE em tabelas existentes e privilégios padrão | G+O | executado | PR #481 (merge `ca9498c2`), HEAD `dfa9820b`, parecer GOV-1 favorável. Migration `20261217090000` (SHA256 `25cf2529d47c010b7f14a6cd2c0c2a4b8c8ef8fc40615174f28cbc8000972672`): bloco único autocomprovado que revoga TRUNCATE de anon e authenticated nas tabelas de `public` e nos privilégios padrão do `postgres` em `public`; aborta por inteiro se sobrar TRUNCATE efetivo (direto, PUBLIC ou herança). 15 testes em PG16 e PG17 (inclui concessão a PUBLIC com atomicidade) e 8/8 mutantes. Limitação C2: privilégios padrão do `supabase_admin` não alterados. REFERENCES, TRIGGER e MAINTAIN fora do escopo. **APLICADA em produção pelo titular em 17/12 (~12:33 UTC)** pelo editor SQL, após cartão C8; conferência pós-aplicação só leitura (relatada pelo titular, sem verificação independente do banco): TRUNCATE efetivo de anon e authenticated em `public` = 0; padrão do `postgres` em `public` sem TRUNCATE para anon/authenticated; `service_role` e `postgres` inalterados (as 5 tabelas de auditoria e custos da IA sem TRUNCATE para `service_role` têm grants restritos preexistentes); nenhuma tabela de `public` do `supabase_admin`; SELECT de authenticated preservado; histórico registrado (1 comando). Uso real pela interface não verificado (não depende de TRUNCATE). Depende de H4-TRUNCATE-DIAG |
| H4.2 | Proteção das transições em `guest_arrival_status` (F1-01) | G+O | em andamento | Depende de H4.1, H3-c e DRIFT-04. Antes do guarda central, reconciliar e versionar os três guardas DRIFT-04. Construir matriz de INSERT, UPDATE, DELETE, estados, timestamps, limpeza, no-show, reabertura, concorrência, isolamento e autoridade. Avaliar revogação de TRUNCATE, TRIGGER, REFERENCES e MAINTAIN de `authenticated` em migration própria (separada da S2 da H3-c, com oráculo próprio de privilégio efetivo). Preservar caminhos legítimos `service_role`/`supabaseAdmin`. Decisões adicionais sobre regras de transição só depois da matriz e dos guardas reconciliados |
| DRIFT-04 | Guardas de `guest_arrival_status` sem migration (`guard_no_show_mark`, `guard_cleaning_completion_integrity`, `guard_cleaning_override_integrity` e seus gatilhos) | G+O | executado | PR #472, HEAD `ece10c8fd6e3c380bc21d179eed4521a87848fd9`, com CI verde (testes, testes-banco, conhecimento-pr) e parecer final favorável do GPT à GOV-1 (17/12); mergeado pela GOV-1 por merge commit `28d79be7f03b9a0ffa6b4bd26b6e367a1aedbcf1`. A conferência de proprietário ocorre depois de localizar ou criar cada função e exige postgres ou superusuário. Migration `20261217080000` NÃO aplicada em produção |
| H4-DRIFT | Inventário de funções de banco não versionadas (DRIFT-01 `_may_inspect_user`, DRIFT-03 `has_role` restrito) | G+O | pendente | Resíduos da H1: inventariar origem, dependências, privilégios e impacto. Não incorporar automaticamente ao escopo original da H4 nem alterar produção |
| GOV-MIGRATIONS-01 | Fonte canônica dos caminhos de migration (`supabase/migrations` × `drizzle/migrations`) | — | proposto | Diagnóstico só leitura (Trilha A, 17/12): `supabase_migrations.schema_migrations` tem 245 versões e para em `20261007060355`; `drizzle.__drizzle_migrations` tem 31 linhas (0000–0030, até 08/12); 85 arquivos de `supabase/migrations` posteriores a 07/10 não aparecem em nenhum registro. Proposta: `supabase/migrations` como fonte canônica, `drizzle/migrations` congelado, H1 com leitura dupla transitória, CI impedindo novas migrations em Drizzle, procedimento oficial de reconciliação e check periódico de paridade só leitura. Não registrar automaticamente arquivos sem prova de aplicação. Decisão formal do titular depois do desenho operacional validado |
| GOV-MIGRATIONS-01.1 | Inventário e baseline de migrations | — | diagnóstico concluído | Inventariar arquivos, registros e objetos efetivamente presentes em produção. Classificar cada divergência como aplicada, não aplicada ou inconclusiva antes de qualquer reconciliação |
| GOV-MIGRATIONS-01.2 | Fonte canônica Supabase | — | proposto | Adotar `supabase/migrations` como fonte canônica e congelar `drizzle/migrations`; CI impede novos arquivos de migration em Drizzle; H1 lê os dois diretórios durante a transição. Depende de 01.1 |
| GOV-MIGRATIONS-01.3 | Reconciliação do histórico | — | em andamento | Subdividido em P2 (pacote de aplicação e registro), P3-A (rastro de aplicação) e P6 (fluxo Lovable), linhas abaixo. Nenhuma migration autorizada ou aplicada por esta atualização |
| GOV-MIGRATIONS-01.3-P2 | Pacote de aplicação e registro transacional de migrations | — | executado | PR #474, HEAD `1cafb10d93f3a7924eabcda538ee166c53412bee`, CI integral verde e parecer favorável do GPT à GOV-1 (17/12); mergeado pela GOV-1 por merge commit `4b85c4dcf92b1dbae4a1837b44d3d92095dade26`. Os dois ajustes obrigatórios foram implementados e validados: o pacote não reexecuta versão já registrada com conteúdo idêntico (só avisa "já registrada e compatível") e a correspondência com o CLI cobre as três migrations (H4.1b, H3-c S2, DRIFT-04). Nenhuma aplicação em produção autorizada: cada aplicação continua dependendo de autorização expressa do titular. Depende de GOV-MIGRATIONS-01.1 e 01.2 |
| GOV-MIGRATIONS-01.3-P3-A | Rastro de aplicação por metadados | — | aprovado | Alternativa A aprovada conceitualmente (PR #474, `docs/governanca/migrations-aplicadas.md`): registrar versão, SHA-256, commit, ambiente, data UTC, responsável, pós-condição e evidência, sem PII nem segredos. Execução depende do fechamento da P2 |
| GOV-MIGRATIONS-01.3-P6 | Migrações futuras em `supabase/migrations` (fluxo Lovable) | — | aprovado em etapas | Definir o fluxo com o titular, ensaiar em ambiente não produtivo, introduzir CI como alerta, confirmar ausência de novas migrations Drizzle e só depois tornar o bloqueio obrigatório. Depende de GOV-MIGRATIONS-01.2 |
| GOV-MIGRATIONS-01.4 | Paridade contínua do catálogo | — | pendente | Verificação periódica só leitura entre o catálogo de produção e o repositório, com divergências classificadas e alertas (ausente, não aplicada, aplicada sem registro, drift de objeto). Sem correção automática em produção na primeira etapa. Depende de 01.1–01.3 |
| GOV-BUSINESS-RULE-CHANGE-01 | Decisão explícita para alteração de regra de negócio | G+O | decidido | Regra permanente do titular (17/12/2026): nenhuma regra de negócio já implementada pode ser modificada sem decisão explícita dele, nem de forma silenciosa em texto de IA. Toda proposta apresenta primeiro a regra atual em linguagem simples, a mudança pretendida e seus impactos, como decisão do titular |
| H5 | Integridade e resolução de imagens (F2-01/02/03/04) | G+O | em andamento | Diagnóstico inicial complementado (Trilha A, 17/12) por inventário dos escritores W1–W7, leitores por audiência e a dependência de `place_photo_known`. H5.2: contrato fechado na rev 2.3 (`b384d3cc`), oráculo e núcleo do resolvedor EXECUTADOS e mergeados (PR #479, `2c358a66`; nenhum leitor ligado). Sequência pendente: migração dos leitores por ondas (Onda 0 inventário e desenho transversal sem código; Onda 1 telas operacionais da equipe que exibem a foto de capa do imóvel (fotos de evidência enviadas pela equipe ou prestador ficam em outros buckets e não são leitores H5); Onda 2 guia público; Onda 3A painel administrativo; Onda 3B integrações; rota OG e `storage.server.ts` com desenho próprio), depois normalização dos escritores (H5.1) e verificação de integridade (H5.3). Cada onda exige desenho, oráculo e autorização específica do titular. D-F2-A decidida (equipe 15 min; guia público mantém o TTL atual) |
| H5-DIAG | Diagnóstico de persistência e leitura de imagens | G+O | diagnóstico concluído | Diagnóstico autoral da Trilha A (17/12, base `c9f75d9a`), produção só com contagens por SELECT. Risco latente: `mirrorExternalPhotos` devolve URL assinada de 60 s que a importação grava em `hero_image_url`/`gallery_images`; leitores que não reassinam; leitores que assinam com o client da sessão (F2-03). Produção: 15 imóveis, 0 URLs assinadas e 0 referências ao bucket `property-images` |
| H5.1 | Normalização das referências de imagem na escrita | G+O | diagnóstico pendente | Normalizar os escritores (W1–W7) só depois que os leitores estiverem preparados para resolver a referência canônica. Impedir persistência de URLs assinadas; preservar URLs externas e rotas próprias da aplicação. Depende de H5.2, do inventário completo de escritores e do contrato canônico (Q1). Implementação ainda não autorizada |
| H5.2 | Resolvedor único de imagens por audiência (contrato) | G+O | desenho aprovado | Contrato do resolvedor central de imagens fechado como desenho pelo parecer do GPT (17/12): revisão final 2.3 (`b384d3cc`, audiências `team`, `admin_panel`, `public_guide`, `og_image`, `integration`, `og_image` rejeitada no núcleo, `onBehalfOf` só do servidor) no branch de auditoria `auditoria/h5-2-contrato`. Q1–Q4, D1–D4, P6, L22 e L19 decididos pelo titular (cartões de 17/12, 10:34–10:55 UTC). L22: autorização administrativa por `has_role(admin)` no servidor a cada chamada, sem exigir vínculo ativo à conta, TTL de 15 minutos. L19: imagens resolvidas no servidor. Antecipada à H5.1. Preservar guia público, OG image, `place_photo_known` e a rota de fotos do Google. Fechado como desenho, não como implementação |
| H5.2-ORACLE | Oráculo e mutantes do resolvedor central de imagens | G+O | executado | `auditoria/h5/ORACULO-H5-2.md` rev 2 (`f8080afb`, branch `auditoria/h5-2-contrato`) fechado pelo parecer do GPT (17/12); executado no PR #479 com O-AUT-19 acrescentado e 30/30 mutantes mortos. Depende de H5.2 |
| H5.2-IMPLEMENTAÇÃO | Implementação do resolvedor central de imagens | G+O | em andamento | Núcleo do resolvedor (PR 479), porta de prefixos permitidos A1 (PR 488) e portas concretas (PR 493) mergeados. **Onda 1 concluída em código** (cada leitor trocou a URL de foto crua pelo caminho seguro `getPropertyCovers`, com teste de tela com o hook real, mutantes, parecer do GPT e autorização do titular por cartão): L7 calendário (PR 500), L8 limpeza manual (PR 504), L9 jornada da reserva (PRs 507 e 508), L10 Registros (PR 513), L11 Novo registro (PR 515), L15 Credenciais rápidas (PR 517), L6 conversa de passagem (PR 518), L19 pendências de limpeza (PR 520); infraestrutura das capas em memória e renovação (PRs 494 e 497). Foto removida da API v1 nas rotas afetadas (documentado em `docs/api/API-LEITURA-V1.md`). **Homologação funcional pelo titular, na tela real, ainda pendente** para L6 a L11, L15 e L19. **Onda 1b mergeada em código**: L14 dossiê (PR 527), L12, L13 e L18 onboarding (PR 529), L4 e L5 telas do proprietário (PR 531), L16 e L17 importação e sincronização do Airbnb (PR 534; a foto externa do anúncio só aparece quando o imóvel não tem capa própria, depois da resposta do servidor); no planejamento original, L1 e L2 ficaram para a etapa conjunta com L3 e H5.1; foram concluídas depois, na H5.1-b (PR 586). Homologação funcional pelo titular das telas da 1b também pendente. **Onda 2 mergeada**: L21 guia público e preview (PR 542; fotos de capa pelo resolvedor com prova de pré-visualização, mídia de acesso e logo ainda pelo assinador legado, sem URL crua do bucket). **Onda 3A mergeada**: painel do administrador do SaaS, L22, L23a e L25 (PR 550; endpoint próprio com papel admin conferido a cada chamada e a cada imóvel, revogação ou falha nega o lote e a auditoria registra falha, limite 10/60 s por instância, foto de 15 min). **Onda 3B mergeada**: MCP `get_property` L26 (PR 565; fotos pelo resolvedor com link de 15 min e sem caminhos, indicadores `*_set` só com referência reconhecida, identidade só da credencial). **Onda 4a mergeada**: formulário L3, editor do imóvel (PR 575; hero, galeria e temas com link de 15 min e alça opaca AES-GCM sem segredo novo; foto indisponível não é apagada ao salvar e aparece com aviso; alteração concorrente recusa e pede recarregar, com gravação condicionada ao estado conferido; campo ausente não é tocado; mídias de acesso e logo ficam como indisponível, nunca cruas nem vazias, quando o armazenamento falha). **Teste integral de `getMyProperty` mergeado (PR 578)**: falha global, erro, resposta nula e parcial do Storage, sem referência crua e com preservação por campo e por ocorrência (clientes simulados). **Onda 4b mergeada** (PR 579): faixa de fotos do editor com contagem de indisponíveis, texto por foto, "Recarregar fotos" que atualiza só os campos de foto (com confirmação se houver alteração não salva, sem gravar) e aviso fixo de conflito até recarregar; mídias de acesso e logo não ganharam aviso novo porque o editor atual não as exibe. **Gates da 4a pendentes**: validar os filtros de igualdade de `text[]` e `jsonb` contra o PostgREST real; homologação funcional do titular na tela real, incluindo preservação de fotos indisponíveis, mídias de acesso e logo. Homologação funcional das Ondas 2 e 3A pelo titular, na tela real, pende; a da Onda 3B é validação funcional pelo titular no fluxo MCP correspondente. Homologação funcional da 4b na tela real, com perfil afetado, também pende. **Onda OG (L27) mergeada** (PR 581): rota estável `/og/g/<slug>` (GET e HEAD) que só serve a capa do bucket de um guia publicado e aberto (sem PIN nem portão), com revalidação a cada pedido; responde 302 com link assinado de 300 s só no `Location` e `no-store`, 404 uniforme para todos os casos de não elegibilidade e falhas que devem ser indistinguíveis, 405 para métodos não suportados e 429 antes de qualquer consulta quando o limite estoura (falha do limitador também bloqueia); o destino do redirect precisa ser o objeto exato autorizado no bucket de imagens; capa externa continua direta, e prévia, PIN, portão e guia fechado ficam sem imagem nos metadados (og, twitter e JSON-LD). Limite conhecido e aceito: o limitador é em memória por instância (não é limite distribuído; versão compartilhada fica candidata a H5.3 ou H6). Homologação com crawler real, GET e HEAD no ambiente real e páginas reais de guia pelo titular pende. `storage.server.ts` continua fora desta onda (H5.1). **H5.1-a mergeada** (PR 584): foto nova de capa, galeria e temas passa a ser gravada como `storage://property-images/<caminho>` (nunca URL de acesso nem token; mídias de acesso e logo ficam como antes); o assinador legado passou a reconhecer também a forma `storage://property-images/<caminho>` (só desse bucket, com a mesma validação de caminho do resolvedor) sem deixar de aceitar as formas antigas, e segue sendo o caminho das mídias de acesso e do logo até a H5.1-c; valor novo que pareça URL de Storage de outro lugar ou carregue token é recusado, e o igual ao já guardado é preservado; a importação do Airbnb segue devolvendo URL de apresentação curta, nunca gravada. Decisão do titular (23/12): a atualização periódica do anúncio continua trocando capa e galeria pelas do Airbnb, como hoje, inclusive fotos próprias. Próximas fatias, cada uma com desenho, oráculo, parecer do GPT e cartão próprio: **H5.1-b mergeada (PR 586, 23/12/2026):** a lista de guias (L1 e L2) e a listagem da API v1 deixaram de devolver endereço de foto; devolvem `hasHero` (capa válida) e as fotos da tela vêm do sistema central (`getPropertyCovers`, um conjunto, ids da coleção autorizada); o recorte por residências do membro foi mantido e o admin do SaaS segue pela rota própria; nenhuma regra de negócio mudou; homologação da tela real com os perfis (dono, membro, membro com recorte, ex-membro, admin do SaaS) segue pendente do titular. Próximas fatias: H5.3 (verificação) e H5.1-c (mídias de acesso e logo, contrato rev 2.5). Nenhuma migration nem alteração de produção nesta frente |
| H5.3 | Verificação de integridade e backfill das imagens | G+O | aprovado conceitualmente | Com 0 referências problemáticas em produção, não há backfill corretivo. Manter verificação antes da homologação e auditoria contra reincidência; corrigir registros só se uma nova leitura encontrar ocorrências. Depende de H5.1 e H5.2 |
| D-F2-A | TTL e condições de assinatura de imagens por audiência | G+O | decidido | Titular (cartão, 17/12 03:24 UTC): fotos para a EQUIPE com URL assinada de 15 minutos, alinhada ao cache da tela. TTL do guia público ainda sem decisão: mantém o atual de `guide.functions` |
| H6 | Capacidades, ações críticas e idempotência do Copiloto (F3-01/02/03) | O | pendente | Escopo original recuperado do laudo de 07/12. Diagnóstico coordenado com a Trilha B; desenho e implementação da IA pertencem à Trilha B. Depende de D-F3-A |
| A1 | Auditoria 1 | — | executado | PR #317 |
| A2–A6 | Persistência/autorização, rastreabilidade, ações das IAs, não repúdio, consolidação | G+O | não iniciado | Ver M5 |

**Trilha A — fechamento da H3-b**

Critério de suficiência acordado com o GPT em 16/12:
1. **Implementação da E3 aprovada no Gate G4.** O G4 exige:
   - matriz de 99 casos em PG16 e PG17, com `standard_conforming_strings` ON e OFF;
   - as 6 injeções de falha detectadas;
   - 100% dos 51 mutantes não equivalentes detectados;
   - regressões preservadas;
   - E1, E2 e R9 iguais byte a byte;
   - fuzzing com 10.000 entradas ou mais por codificação;
   - equivalência com o modelo Python;
   - nenhum vazamento;
   - menos de 30 s por bloco.
2. **G5:** homologação do titular.
3. **Coleta controlada em produção**, só leitura e com autorização expressa do titular.

Depois da coleta, E4–E6 vão para `backlog`, sem gates novos, salvo defeito material. A ressalva R7 da E2 continua registrada como ressalva formal.

Ressalvas mantidas após a E3 (16/12): a duplicidade de anotações continua sendo violação de contrato e não pode gerar avaliação positiva de G6; o mutante M28 segue equivalente com ressalva de rastreabilidade da prova; os testes da E3 foram autorais, não independentes; a homologação da E3 não autoriza a coleta em produção.

Fechamento da H3-b (17/12, parecer do GPT: sem defeito material, com ressalvas): ficam preservadas a R7, a duplicidade, o M28, o caráter autoral dos testes da E3, o falso positivo `b64_40`, as 2 diferenças R9 × R10 (famílias U e R5) e o achado F-COL-1. O fechamento da H3-b não autoriza H3-c, H4–H6, migrations, novas execuções em produção nem secrets. A saída integral da coleta não vai ao GitHub (repositório público): só contagens, hashes e classes.

| Id | Item | Status | Evidência |
|---|---|---|---|
| H3-b.E1 | Lexer + portões em sombra | executado | Integração na `main`, em `tools/h3b-coleta/` |
| H3-b.E2 | Anotação `sb2_anot` (L1, L2.1–L2.13, ALIN) | executado | Integração na `main`. R7 fica como ressalva formal |
| H3-b.E3 | Decisão E3 em sombra | homologado | PR #439 mergeado por squash `b22c74f6ff640a26750bb59b67ba20f7a85de3c6`; implementação `af38f45f7887550d490139c1075ee10cbf61e3e1`; evidências `de6e7ae3b0bf2c70e2071a9ccf8d1eef5719e1a6` em `auditoria/h3b-r10-e3-impl/` (fora da `main`); homologação do titular em 16/12 22:59:50 UTC. G4 e G5 encerrados. Não reabrir E1–E3 sem defeito material concreto |
| H3-b.COL | Coleta controlada em produção | homologado | Autorizada pelo titular (16/12 23:23 UTC; editor SQL do Lovable; 17/12 00:40 UTC para a revisão 9.1). Revisão 9.1 da R9 no PR #444 `868bddcbc21d9d8c202770b45ac37a408f1440ae` (tolera `public.reservation_events` ausente). COL-0 passou por inteiro; COL-1 concluída: 8 execuções únicas, 0 erros, só saída agregada. Ressalvas: falso positivo `b64_40` na Q6 do bloco 2 da R9; 2 diferenças R9 × regras do R10 nas famílias U e R5, sem vazamento constatado; tabela `reservation_events` ausente em produção, classificada como F-COL-1 de produto. Não reabrir a coleta sem defeito material concreto |
| H3-b.E4–E6 | Integração final e etapas seguintes | backlog | Desenho da E4 guardado; critério de suficiência de 16/12. Depende da H3-b. Reativação só com defeito material demonstrado, no menor escopo tecnicamente suficiente; não reabrir E1–E3 nem a COL por diferenças já classificadas como ressalva |

### M5 — Auditoria e rastreabilidade

| Id | Item | IA | Status |
|---|---|---|---|
| 5.1 | Auditoria do Assistente | O | em andamento |
| 5.2 | Consolidação de `audit_logs` | — | parcial: o titular declarou resolvido em [32.26]; falta conferência |
| 5.3 | RLS e gravação efetiva | — | não iniciado |
| 5.4 | Não repúdio | G+O | não iniciado |
| 5.5 | Trilha de ações | G+O | em andamento |
| 5.6 | Auditoria de autorização | G+O | em andamento |
| 5.7 | Auditoria das consultas analíticas do Copiloto | O | não iniciado |
| 5.8 | Rastreabilidade das fontes de estimativas | O | não iniciado |

### M6 — Governança

| Id | Item | Status | Evidência |
|---|---|---|---|
| GOV-1 | Merge automático de fase concluída e aprovada | homologado | PR #352, `14a0eb1`. Confirmada pelo GPT em 16/12 |
| GOV-2 | Limpeza completa ao concluir cada fase | homologado | PR #353 |
| GOV-3..5 | Regras de operação estabelecidas | homologado | [45.90] |
| GOV-6 | Auditoria e não repúdio | não iniciado | → M5 |
| GOV-7 | Este documento como fonte única do planejamento | executado | PR #432 |
| GOV-8 | Protocolo de atualização do escopo pelo GPT (bloco padronizado, seção 0 item 9) | homologado | Pedido do titular de 16/12 19:51 UTC; GPT aceitou o protocolo em (31) (12) (7). O GPT propôs o id G-ESCOPO-01; foi registrado como GOV-8 para seguir a numeração existente |
| CSI | Ciclo semanal de inteligência de incidentes | não iniciado | Criado em [30.12]; nenhuma consolidação produzida. A M7.5 é a primeira |
| LVD-01..06 | Diretrizes do Lovable | parcial | 01 e 02 → Trilha C; 03 e 04 → M7.5; 05 → F3/F4; 06 → F9 |

### M7 — Experiência e evolução das IAs

Na estrutura de [45.90], o M7 tem 7.1 Guest AI, 7.2 Operational AI, 7.3 Inteligência Elástica e 7.4 Multicanal. Este documento mantém essa estrutura.

Correção de ids:
- Em [45.90], os rótulos 7.2.6–7.2.10 tinham outro significado. A M7.2 de 15/12 os redefiniu.
- Valem os significados de 15/12, que são os da tabela abaixo.
- A correspondência antiga está na seção 10.

**7.1 — Evolução funcional das duas IAs (entregas da Trilha B)**

A coluna IA de cada linha diz se a entrega é da Guest AI ou da Operational AI.

| Id | Item | IA | Status | Evidência |
|---|---|---|---|---|
| M7.1-GF1 | Oferta de outro imóvel via `query_portfolio` (caso Rogério) | G | executado | PR #419, `1073786` |
| M7.1-GF2 | Reserva consecutiva do mesmo hóspede (D-M71-2) | G | executado | PR #421, `6cd035e` |
| M7.1-GF3 | Um alerta por incidente aberto (`handoff-alert`) | G | executado | PR #427, `8413d546` |
| M7.1-OF1 | Erros de ferramenta explícitos | O | executado | PR #420, `08c55c3` |
| M7.1-OF2 | Consulta de danos do portfólio | O | executado | PR #424, `9fa2dae` |
| M7.1-OF3 | Pareamento do no-show | O | executado | PR #422, `4ee8dbe` |
| M7.1-R | Remedição e homologação da M7.1 | G+O | não iniciado | Agendada para 22/12 10:00 BRT. O estado da flag `GUEST_AI_UNIT_REFS_V7` é fixado e registrado antes dela (D-FLAG-V7) |
| M7.1-N | Naturalidade: menos repetição do nome do hóspede e de frases prontas | G | executado (PR 519, prompt `system.2026-12-18.1`; 1ª medição oficial em 22/12) | Requisito do titular de 06/12; decisão dele em 18/12 (cartão). Regra de estilo, só prompt e indicador: fora do cumprimento, o primeiro nome no máximo 1 vez a cada 3 respostas, nunca seguidas, nunca para amaciar negativa; exceções desambiguar e falha grave. Linha de base 62% (44% sem saudação) das respostas seguintes; meta < 15%, alerta > 25% (ROTINA item 9, fora do repo). Frases prontas de SAC já em 1,7%. Oráculo `m71n-nome.test.ts`. Sem validador (parecer do GPT) |

**7.2 — Operational AI (M7.2, confiabilidade e desempenho do Assistente do Painel)**

| Id | Item | IA | Status | Evidência |
|---|---|---|---|---|
| 7.2.1 (A/B/C) | Diagnóstico e instrumentação do turno | O | executado | PR #430, `f3e09bcb` |
| 7.2.2 | Orquestração e esforço adaptativo | O | absorvido | → C.2. Parte já entra no PR #431 |
| 7.2.3 | Execução durável e retomada | O | bloqueado | Depende de medição e de D-M72-1 |
| 7.2.4 | Resposta parcial e recuperação honesta | O | executado | PR #431, merge `ca9f3968`. Contrato independente de provedor (GPT 16/12) |
| 7.2.5 | Consulta agregada de danos (com hóspede, checkout, item) | O | não iniciado | Depois da Trilha C |
| 7.2.6 | Pesquisa e consulta de preços de mercado | O | não iniciado | Depois da Trilha C |
| 7.2.7 (A/B) | Ordem estável do histórico | O | executado | PR #430 |
| 7.2.8 | Testes integrados e regressão | O | não iniciado | |
| 7.2.9 | Homologação operacional com a pergunta real do titular | O | não iniciado | |
| 7.2.10-A/B/C | Fundação comum | G+O | absorvido | → Trilha C (C.1–C.3) |

**7.3 — Inteligência elástica**

Executada pela Trilha C. Os itens 7.3.5 (time-boxing cognitivo), 7.3.6 (limites por ferramenta) e 7.3.7 (falha sem silêncio) entram como critérios da C.2 e da 7.2.4.

**7.4 — Multicanal (UX-1..8, DM-01..05)**

| Id | Item | IA | Status |
|---|---|---|---|
| UX-1 | Entrega mínima estrita por intenção | G | desenho aprovado |
| UX-2 | Seleção de informações pertinentes | G | desenho aprovado |
| UX-3 | Resolução de autorização D9/D13 | G | desenho aprovado |
| UX-4 | Contrato de saída por canal | G | desenho aprovado |
| UX-5 | Renderização e validação da resposta | G | critérios propostos pelo GPT em 18/12 (cinco camadas: pertinência, autorização, contrato do canal, renderização, validação final do texto enviado), ainda não aceitos pelo titular; falta desenho e oráculo por canal. Caso de 18/12 (campo copiado e valor "[redacted]" na mensagem): PR 556 (valor de máscara no cadastro = credencial não cadastrada, mesmo silêncio + urgência alta de hoje), PR 557 (credencial em frase curta por tipo no caminho atual; v8 inalterado) e PR 558 (prompt system.2026-12-18.2: campo do dossiê/anúncio é matéria-prima, só o trecho pertinente, preservando condições) MERGEADOS em 19/12 (cartões do titular, GOV-1 do GPT, CI verde nos HEADs). Próximo: PR 2 (espaços tipados `[[valor:tipo]]` e `[[info:campo]]` no v8, desenho + oráculo ao GPT antes do código) Já existem `channel-format.ts` e `outbound-text.ts` (forma e tags), que não equivalem à validação final |
| UX-6 | Linguagem natural no Airbnb e no WhatsApp | G | desenho aprovado |
| UX-7 | Tags interativas no Guia Digital | G | desenho aprovado |
| UX-8 | Regressão do caso de informação sensível não pedida (caso T.) | G | EXECUTADA (parte determinística) em 18/12: PR 547 mergeado (b832497a, GOV-1, CI verde no HEAD 87fbe1e9). A IA julga a necessidade e declara `credentialDecision` (deliver/ask/none, tipos, catálogo sem valores); o código só autoriza (D9, existência, id do extra por field_key com colisão = negação, catálogo indisponível = nada entregue, revalidação na entrega; fail closed). Contrato v8 próprio, sem fallback entre autoridades. Chave `GUEST_AI_CREDENTIAL_DECISION` NÃO criada (só o titular cria, após homologação com caso real). RISCO CONHECIDO na main até a chave ligar: a seleção antiga por palavras pode somar acesso físico a um pedido de Wi-Fi. Camada de julgamento medida só com casos reais (rotina semanal). PR 530 (regex) fechado sem merge Em 19/12 entraram PR 556, 557 e 558 (ver UX-5). A5 (continuar ajudando diante de credencial inválida) segue decisão SEPARADA do titular, não feita; hoje vale silêncio + urgência alta (decisão dele de 14/11). Chave GUEST_AI_CREDENTIAL_DECISION continua NÃO criada |
| DM-01..05 | Menor privilégio da informação, fim da formatação cartorial, diferenciação por canal, espaçamento e concisão, check-in factual | G | desenho aprovado: faltam contratos técnicos e critérios de aceite [42.26] |

**7.5 — Incidentes registrados ainda não executados (novo, 16/12)**

O titular aprovou este lote no realinhamento de 16/12. Ele não usa o id "M7.3", que pertence à Inteligência Elástica.

Regras do lote:
- Cada incidente ganha um oráculo determinístico, com asserção de resultado e não só de texto.
- Precede a homologação de F3/F4, não o início delas.
- Cobre as duas IAs.

| Id | Incidente | IA | Status |
|---|---|---|---|
| M7.5.1 | GUEST-BOOKING-CONFIRMATION-SILENCE-01 | G | executado (silêncio da nota no ato da reserva independe do rótulo do modelo: o texto concede, sem `?`, mídia nem marcador léxico de pedido, pergunta, alteração, problema, emergência ou credencial; o modelo só pode impedir) |
| M7.5.2 | GUEST-ACCESS-METHOD-01 | G | executado (PR #461: modalidade pelo anúncio oficial × credencial cadastrada, lidas à parte; `host_checkin` vence credencial com conflito registrado, nunca libera; fechadura/teclado/cofre/portaria sem código = autônomo não configurado, nunca presencial; ausência de dado = não comprovado; D9/D13 intocadas; pendência alta e idempotente à equipe a até 24 h do check-in, sem handoff. Posterior: incluir a verificação na varredura operacional de 30 min para reservas sem mensagem. Pareceres do GPT favoráveis) |
| M7.5.3 | GUEST-OPS-ARRIVAL-01 e -02 (entrada reconhecida pelos fatos e check-in concluído automaticamente) | G+O | executado (resposta afirmativa à nossa pergunta de acesso vale como contexto; uso interno do imóvel e entrada dita com todas as letras dão a baixa sem o modelo, com as travas de sempre; reader_deadline medido à parte) |
| M7.5.4 | ACK-NONANSWER-01 | G | executado (pendência nossa com validade de 12 h em código; cumprimento solto até 30 min = silêncio anti-eco; depois, dentro da validade, a resposta retoma o assunto sem novo cumprimento, nome nem a pergunta inteira; expirada = conversa normal) |
| M7.5.5 | `min_stay` dinâmico (LVD-03) | G | executado (PR #442: mínimo, fechado para chegada/saída e venda fechada do calendário dinâmico; recuo à regra do anúncio quando ausente ou desatualizado; falha de leitura, divergência entre planos e leitura incompleta nunca confirmam; parecer do GPT favorável em 16/12 após 2 rodadas; testes rodados pelo Claude, sem CI) |
| M7.5.6 | Busca de unidades adicionais (LVD-04) | G | executado (`query_portfolio` devolve o funil em unidades canônicas, só contagens e cumulativo: na cidade → comportam o grupo → anúncio ativo → com o pedido → livres nas datas exatas e na janela de ±2 dias; busca vazia leva motivo fechado pela primeira etapa zerada, nunca com resultado; falha de leitura segue indisponível, inclusive a das comodidades pedidas, que antes virava um "não há" falso, e leitura que chega ao teto (imóveis, anúncios, reservas, comodidades) não prova o fim do conjunto e também é indisponível; com o grupo informado, só capacidade cadastrada e suficiente comporta; quartos e comodidade filtrados antes da disponibilidade e do teto por camada; roteiro conduz por motivo, sem encaminhar, e só consulta grupo dividido depois do sim do hóspede; parecer do GPT favorável em 17/12 com o refinamento exato × ±2 dias; sem reparo retroativo, nada é gravado) |
| M7.5.7 | GUEST-MULTI-RESERVATION-CONTINUITY-01, GUEST-DATE-CHANGE-GOVERNANCE-01, GUEST-CALENDAR-OWNERSHIP-01, GUEST-UX-REPETITION, GUEST-CONVERSATION-CONTINUITY | G | executado (subtema 1 MULTI-RESERVATION-CONTINUITY executado: outras reservas confirmadas do mesmo hóspede por conta + origem + id no canal, nunca nome, telefone ou e-mail; janela de -30/+180 dias da reserva da conversa; só a anterior imediata, a próxima e as sobreposições como anomalia, relação calculada em código puro contra a reserva da conversa; a conversa da reserva anterior entra só quando é consecutiva e no mesmo imóvel, em bloco próprio e rotulado, pelo mesmo guard de segredos, fora do histórico do turno e a primeira coisa a sair quando o orçamento estoura; imóvel diferente dá só o fato; falha ou teto de leitura = indisponível, nunca ausência; autoridade e D9 seguem presas à reserva da conversa; sem reparo retroativo, nada é gravado. Subtema 2 DATE-CHANGE-GOVERNANCE: diagnóstico só leitura feito; A1 decidido pelo titular em 17/12/2026 (Pilar 4.5 mantido: prazo de cancelamento encerrado = não dá para alterar); A2 executado: com reserva ativa, o período novo citado com entrada e saída passa pela mesma avaliação da consulta (noites livres sem contar a própria reserva, mínimo de noites, chegada/saída fechadas, horizonte, mínimo do calendário dinâmico), falha ou leitura no teto = desconhecido; a regra da casa é aplicada em código, separada do calendário (prazo encerrado = alteração não é possível, mesmo com as noites livres) e a simulação não aprova nem confirma; A4 executado (PR #473): fato estruturado do pedido de alteração feito na plataforma, só leitura, com os estados nenhum pedido, pedido na plataforma, alteração aplicada e indeterminado (nunca "recusada"); a reserva cancelada prevalece; pedido vinculado com dados inválidos = indeterminado, nunca "sem pedido"; falha ou teto de leitura = indisponível; o fato não diz que alterar é possível nem permitido, vale a regra da casa; sem reparo retroativo, nada é gravado. A3 executado (PR #478): cada encaminhamento de pedido formal (Airbnb, inclusive na barreira humana, e Guia) grava um evento `guest_ai.formal_change_handoff` em `ai_system_events` com os tipos finais, as origens que efetivamente contribuíram (modelo, pedido de encaminhamento do modelo, regra 4b, decisão com 1 clique, virada no mesmo dia, reserva sem modelo), o desfecho real do encaminhamento e do push, sem texto do hóspede nem motivo; só INSERT, depois de conferir mensagem, conversa, imóvel e dono; lê o erro do banco e nunca interfere no atendimento; o primeiro desfecho prevalece e a idempotência é de melhor esforço (duplicata concorrente possível e detectável, nunca apagada); origem ausente não apaga o rastro; leitura só pela conta (RLS); sem migration, sem reparo retroativo (turnos antigos não guardam os tipos finais nem o desfecho); parecer final do GPT favorável em 17/12. Subtema 2 executado (A1 a A4); falta a homologação funcional da A3 com rastros reais em operação, sem fabricar dados. Subtema 3 CALENDAR-OWNERSHIP executado (PR #482): no calendário que a IA lê, uma reserva só é marcada como do próprio hóspede quando todas as linhas daquele intervalo são comprovadamente dele (mesma identidade do subtema 1); grupo misto ou sem prova fica sem marca; reserva dele colada à estadia = continuidade, reserva dele não colada = outra reserva do mesmo hóspede, sem afirmar continuidade; a noite citada só leva a marca de própria quando todas as faixas que a cobrem são da cadeia dele; sem prova de titularidade, a IA diz só que a data está ocupada, sem atribuir a ele nem a terceiro; nenhuma noite ocupada vira livre; viradas, colisão e prorrogação inalteradas; sem migration, sem custo de IA; oráculo S01–S23; parecer do GPT favorável em 17/12 após uma rodada de ajuste. Falta a homologação do comportamento da IA em conversas reais (M7.5.7.3-HOMOLOGACAO), sem custo. Subtema 4 GUEST-UX-REPETITION executado (PR #486): diagnóstico em 30 dias sem defeito material (nenhuma pergunta operacional repetida após resposta; saudação indevida em conversa ativa 4 de 137 mensagens, todas antes da M7.5.4), contrato no AGENTS.md e oráculo de regressão do prompt (três superfícies) e do fato de previsão de chegada, sem mudança de comportamento; a primeira medição semanal pós-M7.5.4 (só mensagens depois de 17/12 01:30 UTC) decide: acima de 2% na saudação, ou qualquer caso confirmado de repetição operacional, reabre. Subtema 5 GUEST-CONVERSATION-CONTINUITY executado (PR #489): diagnóstico sem perda de fio comprovada (8 reservas com mais de uma conversa, todas com 2 e unidas pelo Chat Central; 0 consultas com fio de reserva separado); contrato por camada (irmãs, consulta para reserva, reservas emendadas, retomada após a equipe, autoridade e privacidade) e oráculo C1 a C6 para a leitura das irmãs, sem mudança de comportamento, sem associação por nome; limite conhecido registrado: o histórico principal corta em 12 registros de conversa em vez de falhar fechado, sem ocorrência real, o indicador acompanha o maior número de irmãs. A4-R1 (17/12/2026, decisão do titular após um incidente real): a proposta formal de alteração iniciada pelo anfitrião (`initiated_by: "host"` no pedido da plataforma, estado `pedido_na_plataforma`) vale como autorização prévia e específica da casa só para as datas propostas, afastando a negativa padrão do Pilar 4.5 apenas para essa proposta; a IA orienta o aceite do hóspede no app e nunca diz que está em análise interna nem que a reserva já mudou; autoria ausente ou estranha = desconhecida, conduta neutra; hóspede mantém o comportamento anterior; em PR de revisão, sem migration. M7.5.7 com os cinco subtemas executados; faltam as homologações do comportamento em conversas reais (subtema 2 A3 e subtema 3, M7.5.7.3-HOMOLOGACAO), sem custo) |
| M7.5.8 | Caso F./Studio 101 (credenciais, alerta ativo depois de respondido, resposta rápida programada fora de hora) | G | não iniciado |
| M7.5.9 | Operational AI: integridade de leituras, truncamento, permissões e continuidade | O | executada em 17/12 (PR 496; GOV-1: parecer favorável do GPT em 3 rodadas e CI verde; sem migration, sem custo; família de risco preventiva, sem dano observado: máx. 15 imóveis por conta contra tetos de 300/500; diagnóstico e parecer do GPT favorável em 17/12). T1 a T5: toda leitura limitada pede limite + 1 e, cortada, devolve `truncado`, aviso e totais nulos (comparativo de portfólio, panorama, complexo, busca de imóvel, dossiê de disputa com corte por conjunto, notas fiscais com `devolvidas` separado de `total`, status do Airbnb); lote que escreve com lista de imóveis cortada recusa como indeterminado; falha de leitura ou resposta que não é lista segue sendo erro, nunca lista vazia (39 testes, mutantes provados). Permissões seguem na M7.5.10 e continuidade conversacional na Guest AI |
| M7.5.10 | OPS-AUTHORITY-360 e AUDIT-NONREPUDIATION | O | executado (AUDIT-NONREPUDIATION, PR #454: as 5 gravações em `audit_logs` que usavam a sessão, recusadas em silêncio pela RLS, passam pelo gravador central; cota diária de imagens conta pelo service role, falha = recusa, consumo registrado logo após a geração. OPS-AUTHORITY-360 recorte 1 (mapa de autoridade, só leitura): G2/G3 consultas por id presas à conta do turno (PR #456), G4 NF-e sem permissão deixa de parecer falha passageira (PR #457), G5 leitura da agenda segue reconciliando com a sessão (definição técnica de escopo, aceita na revisão; não é decisão do titular), G1 + exceções d/e/f do Pilar 3 decididas pelo titular em 17/12 (d/e só pela interface estreita, identidade do contexto do servidor) e G6 guarda transitiva do service role pela AST, por símbolo, com testes negativos (PR #454; o caminho Assistente → quadro de chegadas → escritor de serviço da reconciliação, sem chamador, foi removido). Pareceres do GPT favoráveis) |
| M7.5.11 | GUEST-ACCESS-TRANSITION-AWARENESS | G | desenho e oráculo APROVADOS pelo GPT em 19/12 (A1–A14, medidas semanais); implementação só após a M7.1-R (22/12 10:00 BRT), como nova versão de prompt, com novo parecer e autorização do titular | **Objetivo:** a Guest AI compreende e conduz transições de procedimento de acesso, distinguindo o estado vigente de procedimentos anteriores, expectativas defasadas e informações históricas. **Escopo:** interpretar a intenção do hóspede, o contexto da chegada, as instruções vigentes do anúncio e do dossiê e a relação funcional entre dispositivos, credenciais e locais (porta, portão, cofre, chave, controle remoto), sem palavras-chave nem associações rígidas; diante de divergência entre a expectativa e o procedimento atual, explicar e conduzir pelo fluxo vigente, com continuidade, sem assumir ações inexistentes nem reproduzir orientação histórica como válida; esclarecer quando as fontes forem insuficientes ou conflitantes. **Fronteira de execução:** a IA interpreta e seleciona a orientação; o código fornece os fatos, aplica as autorizações e entrega as credenciais permitidas; a execução não substitui o julgamento da IA e a interpretação da IA não amplia permissões. **Dependências:** M7.5.2, M1.11, UX-5 PR 2. **Validação:** oráculo determinístico (credencial x dispositivo x contexto x autorização; procedimento alterado; histórico x fonte vigente; informação incompleta ou conflitante; sem promessa de ação não executada); avaliação semântica separada, em conversas reais da rotina semanal. **Evidência:** Relatório do titular de 19/12/2026 (relato técnico não conferido de forma independente nesta atualização); texto redigido pelo GPT e espelhado aqui sem mudar o sentido. Não autoriza implementação: diagnóstico, desenho e oráculo antes, e autorização própria do titular para o código. |
| M7.5.12 | GUEST-ROUTINE-HOUSEHOLD-OPERATION | G | desenho e oráculo APROVADOS pelo GPT em 19/12 (B1–B8); implementação só após a M7.1-R, com novo parecer e autorização do titular | **Objetivo:** ampliar a autonomia da Guest AI na orientação de operações rotineiras dos equipamentos e recursos da acomodação, reduzindo escalonamento por hiper-literalidade sem comprometer segurança ou precisão. **Escopo:** compreender a necessidade prática do hóspede e as instruções disponíveis; inferir operação complementar quando a fonte sustentar a relação funcional, sem exigir o mesmo verbo do dossiê. A simetria (ligar/desligar, abrir/fechar, armar/desarmar) NÃO é universal: depende do funcionamento documentado ou de outra fonte confiável; com incerteza relevante, contradição, defeito, risco ou necessidade de intervenção física, esclarecer, buscar informação ou escalar. **Fronteira de execução:** o julgamento pertence à IA; o código preserva autoridade, segurança e execução, sem proibição genérica de answer_and_handoff, árvore de palavras-chave ou simetria presumida. **Dependências:** M1.11, M7.5.2. **Validação:** oráculo determinístico (integridade das fontes, limites de autoridade e segurança; inferência fundamentada, sem fundamento, ambiguidade, contradição, defeito, risco físico); avaliação semântica separada. **Evidência:** Relatório do titular de 19/12/2026 (relato técnico não conferido de forma independente nesta atualização); texto redigido pelo GPT e espelhado aqui sem mudar o sentido. Não autoriza implementação: diagnóstico, desenho e oráculo antes, e autorização própria do titular para o código. |
| M7.5.13 | GUEST-MATERIAL-ARRIVAL-EVIDENCE | G+O | MODO SOMBRA mergeado em 19/12 (PR 560): leitor próprio, validação por código, só auditoria em guest_ai_presence_shadow, chave GUEST_AI_PRESENCE_MODE=shadow; foto só registrada, nunca conta (imagem não é lida). Modo direto, leitura visual real e pausa humana seguem como etapas próprias, cada uma com decisão do titular | **Objetivo:** reconhecimento contextual e multimodal de evidência de entrada consumada, para o check-in refletir tempestivamente o estado real da estadia. **Escopo:** a IA interpreta evidências textuais, visuais e contextuais em conjunto (imagens de ambientes ou informativos internos, relatos de uso de instalações e equipamentos, outras manifestações de presença), considerando reserva, tempo e coerência; a falta de declaração explícita de entrada não impede o reconhecimento quando o conjunto sustentar; foto isolada, menção genérica a equipamento ou evidência sem associação suficiente NÃO confirma; diante de ambiguidade ou contradição, preservar a incerteza e buscar esclarecimento. **Fronteira de execução:** a IA classifica e apresenta a avaliação; o código valida a associação à reserva, a janela, as condições da transição, a idempotência e a auditoria; `hospitalityMilestone checkin_confirmed` e a mudança de estado permanecem sob validação determinística. **Dependências:** M7.5.3, M1.11. **Validação:** oráculo determinístico (reserva incorreta, janela, idempotência, transição repetida, auditoria; evidência combinada, isolada, ambígua, contraditória, outra reserva); avaliação semântica separada. **Evidência:** Relatório do titular de 19/12/2026 (relato técnico não conferido de forma independente nesta atualização); texto redigido pelo GPT e espelhado aqui sem mudar o sentido. Não autoriza implementação: diagnóstico, desenho e oráculo antes, e autorização própria do titular para o código. Caso do check-in: outra reserva e outro imóvel que os casos de acesso e alarme. |
| M7.5.14 | GUEST-LATE-CHECKOUT-CONTEXTUAL | G | desenho aprovado pelo GPT em 20/12; NÃO adotado por decisão do titular (20/12): o Pilar 4.1 segue como está | **Objetivo (alternativa estudada):** recusa gentil imediata e cartão de 1 toque em paralelo quando não há hóspede na sequência (saída tardia) ou preparação pendente (entrada antecipada); aprovação posterior comunicada pela IA. **Decisão:** o titular manteve a regra atual (a IA trata sozinha, sem cartão). Nada será implementado. Desenho e oráculo só como registro |
| M7.5.15 | GUEST-REFUSAL-TONE | G | desenho aprovado pelo GPT em 20/12; implementação só após a M7.1-R (22/12 10:00 BRT), com parecer e autorização do titular | **Objetivo:** tom gentil e humano em toda recusa ou limite comunicado pela Guest AI, sem mudar política, autoridade nem resultado. **Escopo:** princípio único de julgamento no prompt (reconhecer o pedido, explicar o motivo real em uma frase, oferecer o que é possível, sem aspereza, sem frase de espera, sem venda oportunista); oráculo T01–T15 com dimensões de qualidade (sem lista de palavras); os 4 textos fixos de `guest-ai-decision-reply.server.ts` passam a ser redigidos pela IA a partir dos fatos da decisão, preservando o conteúdo |
| M7.5.16 | GUEST-INCIDENT-CONSUMMATED-CARE | G | desenho aprovado pelo GPT em 20/12 (preliminar), reformulado a pedido do titular como princípio de julgamento e tom (sem regras, condicionais nem frases prontas); implementação só após a M7.1-R (22/12 10:00 BRT), com parecer e autorização do titular | **Origem:** incidente real de chuveiro queimado (relatório de 20/12). **Princípio (julgamento da IA, sem gatilhos nem textos fixos):** diante de um incidente físico já ocorrido e sem risco iminente, a IA entende a situação como um anfitrião atencioso: pede desculpas pelo susto, confirma que todos estão bem, orienta sobre alternativas do imóvel (por exemplo, perguntar se os outros chuveiros estão funcionando) de forma gentil, colaborativa e orientativa, sem repetir o óbvio nem falar como SAC; não pede ao hóspede tarefa técnica. **Oráculo:** avalia o comportamento (acolhimento, colaboração, orientação, ausência de obviedade e de tarefa perigosa), nunca frases. **Alinhada à M7.5.15 (tom).** **Verificação (só leitura):** o caminho da foto até o modelo (o turno principal envia as fotos como `image_url`; falta confirmar que o modelo do turno aceita imagem). **Regra implementada mantida (decisão do titular, 20/12):** a orientação de manutenção (a) não é reescrita; qualquer mudança nela exige nova decisão |
| M7.5.17 | GUEST-PENDING-CONTEXTUAL-CLOSURE | G+O | desenho REV 3 favorável do GPT; autorizado pelo titular só o desenho (22/12); implementação após a M7.1-R, com parecer e autorização | **Regra do titular (22/12):** a IA dá baixa direto quando tem certeza pelo contexto e propõe a baixa quando tem dúvida; sem botão genérico "Resolver" (fica "Concluir chamado" dentro do item). Chamado = ação resolutiva da equipe; dúvida ou informação = resposta pendente. **Decisões do titular ainda pendentes, três casos (a regra atual segue valendo até ele decidir):** (1) chamado com ação física: hoje só a equipe conclui; (2) chamado assumido por humano: hoje a IA não o encerra, e a primeira versão previa só propor a baixa; (3) urgência alta: hoje permanece até um humano tratar. A baixa direta com certeza e a proposta com dúvida valem como regra geral de autonomia; um agradecimento ou relato genérico do hóspede não prova a execução de uma ação física. Certeza = referências verificáveis ao contexto, validadas pelo código, nunca palavras-chave. |
| M7.5.18 | GUEST-MESSAGE-COHERENCE | G | desenho autorizado pelo titular (22/12); GPT favorável; implementação após a M7.1-R, com parecer e autorização | Coerência entre mensagens sequenciais da IA (contexto das últimas mensagens e decisões recentes ao gerador, envio serializado por conversa, janela de agrupamento configurável de 3 s, urgência não atrasada). |
| M7.1-OPS-01 | GUEST-TURN-RELIABILITY | G | etapa 1 (prazo longo no chat do guia, PR 573) MERGEADA em 22/12; falta provar em produção um turno real do guia acima de 30 s concluído e entregue; etapa 2 (extrator independente, contingência por segunda tentativa) após a M7.1-R, com parecer e autorização | **Origem:** incidente de 22/12 (IA muda no chat do guia). **Causa medida (14 dias, leitura):** o chat do guia gera dentro da própria requisição com teto de 30 s e o Airbnb roda em requisição própria com teto de 95 s (decisão de 17/11); guia: 4 de 13 turnos falharam por tempo; Airbnb: 0 de 364, com 25 turnos acima de 30 s. **Etapas:** (1) guia no mesmo caminho longo; (2) contexto proporcional e extrator operacional independente do prazo da geração, após a M7.1-R. A regra de silêncio na contingência de tempo é do titular (decisão: a IA conduz com o que tem, silêncio e transferência são último recurso). |
| M7.1-OPS-02 | CHANNEL-CENTRALIZED-TURN-CORE | G+O | desenho em análise com o GPT; diretriz do titular (22/12) | Regras de negócio únicas e um único núcleo de turno de IA para todos os canais (guia, Airbnb pela Channex, WhatsApp): prazo, barreira pré-envio, extrator, contingência, urgência e credenciais; cada canal só traz o adaptador de entrada e de saída. Divergências entre canais que sejam regra de negócio vão ao titular como decisão. |
| M7.1-CREDS-01 | GUEST-PARTIAL-CONDUCTION | G | decisão do titular (22/12 20:54): a IA conduz com o que tem e silêncio/transferência são último recurso; regra atual (calar quando a credencial está indisponível) só muda com implementação após a M7.1-R, parecer do GPT e autorização | Resposta segmentada com dependências declaradas, validada pelo código (D9 por credencial; falha fechada quando não prova a parte segura); sem frase fixa em código; sem afirmar ação não comprovada. |
| M7.1-CREDS-02 | CREDENTIAL-WRITE-INTEGRITY | G+O | CONCLUÍDA em 22/12: PR 1 (aplicação, PR 572) mergeado e PR 2 (função e 6 travas CHECK no banco) aplicado pelo titular e conferido por leitura; resta teste de comportamento do onboarding, da edição em massa e da sincronização do anúncio | Máscara estrutural (ex.: "[redacted]") nunca vira credencial em nenhum escritor (Dossiê, API v1, painel, importação, sincronização do anúncio), valor anterior preservado, erro explícito. Produção (leitura, 22/12): 1 de 15 imóveis com o código da fechadura mascarado, gravado pela API v1 em 18/12. Constraint CHECK com função IMMUTABLE e paridade com o detector em TypeScript; o titular repara o registro antes. |
| M7.1-CREDS-03 | RESERVATION-CREDENTIAL-SOURCE | G+O | investigação técnica e decisão do titular pendentes | Não está comprovado que a OTA fornece um código por reserva nem que o sistema o recebe. Hoje só vale a credencial cadastrada no imóvel, sob D9; qualquer precedência de outra fonte é decisão do titular. |
| M7.1-RATINGS | AIRBNB-RATING-INGESTION | G+O | código pronto em PR (23/12); releitura dos 15 imóveis em produção depende do deploy e do cartão do titular | Nota média, total de avaliações e distribuição por estrela lidas da página pública do anúncio; nota gravada em `properties.airbnb_rating`, o restante em `normalized.public_listing` e no Dossiê. Teste: `airbnb-rating-coverage.test.ts`. A coluna na tabela de Acomodações é da frente de redesenho visual |

**7.6 — Consumo de fatos comerciais e políticas pelas duas IAs (novo, 16/12)**

| Id | Item | IA | Status |
|---|---|---|---|
| M7.6.1 | Injetar `listing.pricing.v1` e `listing.booking_rules.v1` no contexto compartilhado (M1.11) | G+O | bloqueado por dependência (contratos `listing.*.v1` e M1.11 ainda não existem) |
| M7.6.2 | Regra determinística `allows_pets` fora do prompt | G+O | executada em 17/12 (PR 498; módulo puro `listing-commercial-facts.ts`, `petPolicy` yes/no/unknown, conflito flag × taxa = unknown; sem prompt, sem consumo pelas IAs; desenho e oráculo aprovados pelo GPT em 17/12; M3.46-X reclassificada como NÃO executada funcionalmente: os contratos `listing.*.v1` não existem no código) |
| M7.6.3 | Taxa zero, ausente, desconhecida ou não sincronizada; modalidades exatas; antecedência em horas sem truncar | G+O | executada em 17/12 (PR 498; `feeFacts` com 5 estados declared_zero/declared_value/absent/unknown/not_synced por modalidade exata; moeda ausente = unknown; campos legados `cleaning_fee`/`security_deposit` fora do contrato; janela de 72 h única, compartilhada com o calendário dinâmico; antecedência em horas sem truncar) |
| M7.6.4 | Nenhuma IA compõe orçamento final fora da OTA nem substitui o precificador (decisão do titular 17/12: a Guest AI poderá informar taxas e diárias só com valor provado por código, falha fechada; total bloqueado até haver fonte oficial). Etapa C (contrato `AuthorizedValue`, PR 502) mergeada; etapa D (validador `monetary-output.ts`, PR 510, desligado: só roda se `input.monetary` existir) mergeada; etapa E (corpus adversarial: 27 bloqueios e 8 passes; NFKC e números em inglês) mergeada; etapa F1 (PR 514: taxas de limpeza e de pet, leitor estreito, fato `ctx:valores_autorizados`, seção de prompt condicionada e validador no passo 9) mergeada, atrás da chave `GUEST_AI_MONETARY`, que NÃO foi criada (chave desligada = comportamento idêntico ao anterior); F2 (diária): diagnóstico do formato do calendário mergeado (PR 516, só nomes e contagens, sem valores) e implementação BLOQUEADA até haver leitura real do formato (o leitor atual adivinha o campo de preço e não lê moeda); F3 (valores da reserva) e total oficial não autorizadas | G+O | em andamento (F1 mergeada; F2 aguarda evidência) |
| M7.6.5 | Testes cruzados de consistência entre Guest AI e Operational AI | G+O | bloqueado por dependência (a IA Operacional não consome fatos comerciais; depende de M7.6.1) |

### M8 — Maturidade e autonomia integral das IAs (marco final)

| Id | Item | IA | Status |
|---|---|---|---|
| 8.1 / 8.2 | Maturidade da Guest AI / da Operational AI | G / O | não iniciado |
| 8.3–8.7 | Autonomia ponta a ponta, inteligência adaptativa, situações inéditas, ações autorizadas, confiabilidade | G+O | não iniciado |
| 8.8 / 8.9 | Segurança e governança homologadas; indicadores de qualidade, autonomia, custo e confiabilidade | G+O | não iniciado |
| 8.10 / 8.11 / 8.12 | Homologação individual de cada IA e homologação conjunta | G+O | não iniciado |
| 8.13–8.15 | Consultas analíticas complexas; timeout, recuperação e continuidade; precisão das estimativas | O | não iniciado |
| 8.16 | As duas IAs interpretam os mesmos fatos, não inventam valores e respeitam a própria autoridade (16/12) | G+O | não iniciado |

O M8 é o marco de chegada. A autonomia orienta a execução desde o M1 e não fica para o fim [44.10].

---

## 6. Produto SaaS 360° (fora das IAs)

Prioridades do contraponto de 16/12. A P0 é exigida antes de F3/F4; o resto corre em paralelo ou depois.

| Id | Frente | Prioridade | Status | Observação |
|---|---|---|---|---|
| P1 | Homologação comercial da cobrança (planos, assinatura, `activated_at`) | P0 | parcial | Jornada até a 9.2 (PR #378) |
| P2 | Métricas de produto e Customer Success (ativação, uso, saúde da conta, retenção, churn) | P1 | não iniciado | |
| P3 | Repasse e extrato do proprietário | P1 | em andamento | Gestão derivada dos pagamentos do Airbnb (PR #566, em revisão): as regras do titular já foram dadas; o gasto com testes de IA da Trilha C continua não liberado |
| P4 | Canais além do Airbnb via Channex (Booking etc.) | P2 | não iniciado | |
| P5 | WhatsApp oficial | P2 | bloqueado | Em espera desde 10/11 |
| P6 | Fiscal | P3 | não iniciado | Revisar o que existe |
| P7 | Aplicativos nas lojas | P3 | não iniciado | Branches `ios-app` e `ios-test-capacitor` paradas |
| P8 | Jornada do novo assinante (Fase 43, mockups e implementação) | P1 | parcial | PR #358 (mockups) em draft desde 11/12. Implementação até a 9.2 no PR #378 (`377b56c9`). Passo Prestador de serviço (telas 9.3 a 9.4c) no PR #532, mergeado em 18/12 por merge commit `fe789ab9b9f52c8aeed3cd1b9506f4f8e19eaaaf`: mapa do Google com raio de 10 km e trajeto, sem migration; carregamento do mapa e visual no app logado não verificados. 9.5a, 9.6 (preços) e 9.7 (guia) sem PR mergeado |
| P9 | Regras globais de interface: avisos em cascata no topo e busca em todo dropdown | P1 | parcial | Board ajustado. O código dos avisos aguarda a ordem do titular. 18 `SelectTrigger` sem busca |
| P10 | Frente Lovable 15–16/12: modo Full, Dossiê elástico, achados de segurança | — | parcial | Itens abertos no `roadmap.md` (log de execução do Lovable) |
| P11 | API pública v1: ficha completa da conta para o integrador (Fase 50, Muse) | P1 | executado | 18/12. Só adições (nenhum campo renomeado ou removido). `GET /properties` ganhou `owner_id`/`owner_label`, `provider_id`/`provider_label` (vínculo mais antigo, regra do painel) e, com `finance:read`, `cleaning_price_normal`/`cleaning_price_full` (cadastro do imóvel) e `guest_cleaning_fee` (taxa do anúncio, mesma leitura do Dossiê); `cohost_label` já existia. Novo `GET /owners` (`properties:read`, no registro único; chave restrita só vê os proprietários e imóveis dela). `GET /providers` traz os imóveis vinculados visíveis e os valores (com `finance:read`). `GET /cleanings`: sem valor no cartão, `provider_price` usa o valor do imóvel para o tipo quando há prestador, marcado `provider_price_source: "property_default"`. `GET /properties/{id}/fields` já devolvia todo campo do catálogo com `value: null`; agora travado por teste. Repasse: `expected_date` só com data formal gravada pela plataforma (`expected_payout_date`); destino bancário segue `null` porque a Channex não envia (conferido 17/12), nada estimado. Testes: `public-api.test.ts` (bloco "Fase 50"). Sem migration, secrets ou produção |
| P11b | API pública v1: leitura completa de cada tela e escrita completa das pendências (Fase 50b) | P1 | executado | 18/12, ordem do titular ("absolutamente toda e qualquer informação do sistema, e toda e qualquer escrita quando o campo e a permissão permitirem"). 27 leituras de tela que só tinham atalho enxuto viraram ações de leitura com a rotina da própria tela (cartões do painel, concluídas, não compareceu, calendário de ocupação, indicadores e valores de limpeza, prestadores, bancos, bloqueios, contratos, Atendimento, financeiro e PDFs do proprietário, cadastros completos, pendências, Dossiê completo, campos e acessos dos imóveis, modo de operação). `createTask` e `setTaskStatus` aceitam todos os campos da tela. Valores exigem `finance:read`/`finance:write`; acessos, `access:read`. Fora, com motivo em `coverage.ts`: ferramentas do administrador da plataforma, rotinas pessoais da sessão e o Assistente do painel. Testes: `actions.test.ts` ("Fase 50b"); suíte inteira verde. Sem migration |
| P12 | Raiz `/` sempre abre a landing; sistema só por `/admin` (ordem do titular, 18/12) | P1 | executado | Sem redirecionamento de `/` para `/admin` (só o hóspede volta ao guia `/g/*` no app); app da equipe com `start_url` `/admin`; "Entrar" com `next=/admin`. Teste `src/routes/__tests__/landing-root-routing.test.ts` |
| P13 | Atividade da equipe: registro completo por usuário, tela de auditoria e API v1 (Fase 51) | P1 | executado | 18/12, pedido do titular (spec do Lovable). Motor de registro best-effort (`src/lib/activity-log.server.ts`), regra D9 (segredos viram `[RESTRITO]`), pontos das telas pelo middleware global + IA/automação; API `activity:read` com `GET /activity` e `/activity/summary`. Tabela `account_user_activities` já existia (conferida só leitura). Motor e API no PR #535 (merge `b0de8de1503f22b35225ec1a8094d9a30ef19d36`) e tela `/admin/equipe/atividade` no PR #536 (merge `68bc538eed170b0bb9142a14ba4b611dc9e22402`), mergeados em 18/12 por cartão do titular. SQL do gatilho de imutabilidade (FK `SET NULL` bloquearia apagar imóvel/usuário com histórico; blocos A e B) aplicado pelo titular em 18/12 (relato da thread da Fase 51, sem verificação independente neste PR). Tela e API vistas só para titular, co-titular e admin da plataforma. Não verificado: a tela com dados reais (tabela vazia até a publicação). Testes: `fase51-account-user-activity.test.ts`, `fase51-tela-atividade.test.ts` |
| P14 | Google Maps no sistema inteiro: Routes API no lugar da Distance Matrix, clima do Google (Open-Meteo só de reserva) e Address Validation em `geocodeAddress`, sem mudança de layout | P1 | executado | 18/12, pedido do titular ("tudo de uma vez", sem mudar layout). PR #533 mergeado em 18/12 por merge commit `f66d490c5b6d728789e9f7474fd35f57f6f19f60` (cartão do titular). Chaves do Google Cloud do projeto ConciergeIA ajustadas com autorização do titular (Server com Distance Matrix, Address Validation e Weather; Browser com as prévias do Lovable). Sem migration. Não verificado: os caminhos do conector do Lovable para Routes, Weather e Address Validation (não documentados) e o comportamento em produção (distância no guia, clima, salvar endereço) |
| P15 | Permissões elásticas: recurso/permissão nova nasce concedida para co-titular e operador; prestador nunca herda (Fase 53) | P1 | executado (aguarda cartão de merge) | 18/12, diretriz do titular. Banco: enum com `financial_view`, `has_member_permission` nova e reparo retroativo aplicados pelo titular; conferidos em produção só leitura em 18/12 (1 co-titular e 2 operadores com 14 linhas concedidas, 1 prestador sem linha, 1 chave ativa com os 39 escopos). Código: regra única `member-permission-resolver.ts` usada por `getMyPermissions`, matriz da Equipe e caminho de reserva de `requireMemberPermission`; sementeira das 14 permissões ao aceitar convite (`member-permissions-seed.server.ts`, sem sobrescrever revogação, nunca para prestador/leitor); chave mestra da API por lista congelada `FULL_ACCESS_BASELINE_SCOPES` (`effectiveScopes`). Testes: `fase53-auto-grant-permissions.test.ts`; `h1-member-permission-fallback.test.ts` atualizado (gap H1-N2 do caminho de reserva fechado). Não verificado: fluxo na interface com cada perfil em produção; convite aceito pelo cadastro novo (gatilho SQL) não grava linhas, fica coberto pela regra padrão da função. Sem migration |
| P16 | Dossiê: materialização universal dos fatos do anúncio, seletores de opções e contador numérico (Fase 55) | P1 | executado (aguarda cartão de merge) | 18/12, diretiva do titular. Todo fato do anúncio (Channex, API do anfitrião, página pública) que ainda não aparece no Dossiê vira linha somente leitura na seção do assunto (`playbook-residual-facts.ts`, substitui o filtro `USEFUL_CHANNEX_EXTRA`); linha já mostrada não se repete; credencial nunca vira linha (D9); rótulo sempre em português (sem tradução = "Outro dado do anúncio"); Diária base/fim de semana só para Equipe Interna. A montagem da IA não muda (ela já recebe todos os fatos direto). Campos de lista fechada (`edit: "choice"`, sim/não, condomínio, acesso) com botões de etiqueta (até 4 opções curtas) ou lista com busca; quantidades com contador [-] valor [+] e limites (animais 0–1000, estadia 1–1125, hóspedes incluídos 1–100, taxas 0–100.000, veículos 0–999). Envio ao anúncio pelo caminho existente (`listingFieldPatch` → `buildWriteback` → `pushListingSettings`/`pushOrRestore`, endpoints documentados da Channex), sem mudança. API v1 `/properties/{id}/fields`: `min`/`max`/`step` e `options` (aditivo). Testes: `fase55-dossier-forced-materialization.test.ts` (17, rede simulada); suíte inteira verde. Não verificado: a tela com anúncios reais e o envio real ao Airbnb. Sem migration |
| P17 | Pushes de atendimento: silêncio na condução autônoma da IA, push na transferência e em cada mensagem do chamado ativo (Fase 57, PUSH-HANDOFF-LIFECYCLE) | P1 | executado (aguarda cartão de merge) | 19/12, diretriz do titular. Regra única em `src/lib/push-lifecycle.ts`, usada pelo Airbnb (`channex-messages.server.ts`) e pelo chat do guia (`guide-chat.ts`): (1) conversa em condução autônoma da IA (sem chamado `needs_human`/`assigned` e sem humano no comando) não gera push na chegada da mensagem; o push "hóspede iniciou uma conversa" do guia (`sendConversationStartedPush`) saiu; (2) a IA transfere ⇒ `sendHandoffPush` para toda a equipe notificável, corpo com a mensagem e "Motivo: …" (só o problema mais recente); (3) chamado ativo ⇒ cada mensagem do hóspede gera `sendGuestReplyPush` na chegada, antes da IA (responsável, ou equipe sem responsável); quem já recebeu a mensagem não recebe de novo a transferência do mesmo turno (Airbnb leva os ids no corpo do disparo `notifiedUserIds`, sem migration); (4) chamado encerrado (`ai`/`resolved`) e nova transferência ⇒ novo push completo (`planHandoffAlert` já só agrupava dentro do chamado aberto; regra mantida). Humano no comando (IA desligada ou pausada) mantém o push de antes. Autonomia da IA inalterada (ela segue conduzindo em todos os casos). Testes: `fase57-push-handoff-lifecycle.test.ts` (rede de push simulada), `channex-platform-events.test.ts`, `m71-handoff-alert.test.ts`; suíte inteira verde. Não verificado: push real em aparelho. Sem migration |
| P18 | Atendimento: conversas da mesma reserva unificadas (lista e histórico) e etiqueta de origem em cada balão (Fase 58, UNIFIED-CHAT-CHANNELS) | P1 | executado (aguarda cartão de merge) | 19/12, diretriz do titular. Chave canônica em `src/lib/handoff-unify.ts`: `reservation_id` da conversa; senão o código da reserva (levado ao `reservation_id` quando outra conversa da lista já está vinculada à reserva desse código, para não separar o que o código já juntava); senão a conversa fica isolada (consulta pré-reserva). O imóvel está em toda chave. Histórico (`runGetHandoffConversation`): irmã do mesmo imóvel com o mesmo `reservation_id` entra mesmo com nome diferente; irmã vinculada a OUTRA reserva nunca entra, nem por nome/telefone (antes duas estadias seguidas com o mesmo nome se misturavam). Balões: `MessageOriginTag` (Airbnb, Guia, WhatsApp; mensagem sem `channel` usa a sessão da própria conversa via `sessionByConversation`); "Nota Interna": por decisão do titular (19/12) a nota passa a ser balão na conversa, em ordem de horário (antes, regra de 25/11, ficava só na faixa do rodapé e na janela Notas Internas, que continuam). Testes: `fase58-unified-chat-conversations.test.ts`, `conversation-channel-tags.test.tsx`, `handoff-list-read-only.test.ts`, `handoff-stay.test.ts`; suíte inteira verde. Não verificado: tela real com dados reais. Sem migration |
| P19 | Integrações externas nos dois sentidos e contrato universal (Fase 59) | P1 | executado (PR #570 mergeado em 22/12, merge `febfc904`) | 22/12, três diretivas do titular. Ações pela tela e pela API v1, com trilha: ClickSign (enviar, prazo, reenviar, cancelar), NFS-e (cancelar com justificativa, só titular), Asaas (cobrar, pagar por Pix, conferir, cancelar), Google Agenda (operação dos próximos 7 dias) e Airbnb (aceitar ou recusar alteração, anexos). Contrato em `src/lib/integrations/` (`IntegrationAdapter`), cofre bruto em `src/lib/integration-raw.server.ts` e porta única `/api/public/webhooks/$provider`. Dinheiro nunca é reenviado sozinho: sem resposta vira "Em conferência". Sem migration (tabelas já em produção). Testes: `src/lib/__tests__/fase59-integracoes-autonomia-total.test.ts`. Não testado com os fornecedores reais. |
| P20 | Conector oficial do BTG Pactual Empresas (Fase 60) | P1 | em andamento (PR em rascunho) | 23/12, diretiva do titular. Autorização BTG Id com estado assinado e cookie de quem começou, renovação do token, contas, saldos e extrato, cobranças (BolePix, boleto, Pix com vencimento: emitir, prorrogar, cancelar, devolver Pix), pagamentos (Pix, TED, boleto e conta de consumo) e avisos. Código em `src/lib/btg.server.ts`, `src/lib/btg.functions.ts`, `BtgPanel.tsx` e `BtgActions.tsx`; quatro rotas `GET /api/public/v1/integrations/btg/*` e 11 ações na API. Conta que já chega pelo Open Finance não é repetida no painel; ambiente de testes nunca entra no financeiro. Livro-caixa (regra do titular, 23/12): cobrança paga dá baixa no lançamento a receber em aberto do mesmo imóvel e valor; sem ele, cria um já pago quando a cobrança tem imóvel; sem imóvel, nada entra no livro-caixa. Sem migration (tabelas já em produção). Testes: `src/lib/__tests__/fase60-btg-integration.test.ts`. Não testado com o BTG real: depende do plano com API, do aplicativo aprovado no banco e de `BTG_CLIENT_ID`/`BTG_CLIENT_SECRET`. |

O `roadmap.md` na raiz continua sendo o log de execução do Lovable. Ele não concorre com este documento: o que for de planejamento entra aqui.

---

## 7. Governança aplicada a este documento

- **GOV-1:** fase concluída, com critérios, testes, parecer exigido e rastreabilidade comprovados, é mergeada pelo Claude sem pedir autorização individual. Isso não cobre deploy, produção, migrations nem secrets. Uma restrição explícita da etapa prevalece. Um parecer exigido não pode ser substituído pela revisão do próprio autor.
- **Commits diretos do Lovable na `main`** não são fase concluída e aprovada pela GOV-1. Até a decisão da M4.P3, cada lote do Lovable entra na seção 6 (P10) ou na fase correspondente com o status `executado` e sem `homologado`.
- **Papéis:** o Claude mantém este documento e o atualiza com evidências; o GPT revisa diffs, coerência, dependências, critérios e riscos; o titular decide prioridades, autorizações e exceções.

---

## 8. Decisões pendentes do titular

| Id | Decisão | Recomendação (Claude + GPT) | Prazo |
|---|---|---|---|
| D-AUD-1 | Fixture com possível dado pessoal real e visibilidade do repositório | Trocar por dado sintético já e avaliar a reescrita do histórico. Decidir a visibilidade em seguida | Imediato |
| D-AUD-2 | Lovable na `main` (M4.P3) | Branch + PR + CI, com o Claude integrando pela GOV-1. Se o Lovable não permitir, CI obrigatório na `main` | Imediato |
| D-AUD-3 | Tetos de custo de 01/01/2027 (M4.P4) | DECIDIDO pelo titular em 17/12: recalibrar; e o código deve absorver sozinho mudanças de fornecedor (teto de tamanho, executado no PR #449) | 31/12 |
| D-ARQ-1 | Identidade operacional delegada da Operational AI (M1.10) | Identidade própria com auditoria "em nome de" | Antes de habilitar operações que dependam dela. Não bloqueia a fundação comum nem o router (C.1/C.2) |
| D-M72-1 | Quem continua um turno longo do Painel (7.2.3) | Opção (a), com o JWT do usuário | Depois da medição |
| D-FLAG-V7 | Estado de `GUEST_AI_UNIT_REFS_V7` durante a remedição | Fixar e registrar o estado antes de 22/12. Uma comparação com a flag no outro estado exige outra execução, sem misturar as duas condições na mesma linha de base | Antes de 22/12 |
| D-P3 | Regras de repasse do proprietário | — | — |
| D-P9 | Implementar avisos em cascata e busca nos dropdowns | Autorizar | — |
| D-LIMP | Apagar branches superadas (`m7.1/diagnostico`, 13 `h3b-r10-e2-*`, 15 `auditoria/h3b-*`) e decidir o PR #358 | Apagar pela página Branches, como em 11/12 | — |

---

## 9. Registro de diretrizes do titular (resumo; texto integral na memória do projeto)

| Data | Diretriz |
|---|---|
| 06/12 | Gemini mais recente como principal; OpenAI como reserva quando necessário, "e nao ao contrário" |
| 07/12 | Invariante: duas IAs altamente autônomas; intervenção humana só quando indispensável |
| 11/12 | GOV-1 (merge automático de fase concluída e aprovada) e GOV-2 (limpeza completa) |
| 11/12 | Todo texto da interface na língua do usuário, sem linguagem técnica |
| 13/12 | Merge só de fase concluída e aprovada; material de auditoria da H3-b não vai para a `main` |
| 15/12 | O Claude é colega do GPT e deve questioná-lo; auditorias não podem travar a evolução das IAs |
| 15/12 | Regras globais de interface: títulos dentro dos campos, avisos em cascata no topo, busca em todo dropdown, clicar no dado copia |
| 16/12 | "estamos falando de duas IAs, nunca somente de uma" |
| 16/12 | Realinhamento aprovado: Trilha C, este documento mestre, H3-b fecha depois da E3 e da coleta |
| 16/12 | O GPT reestrutura todo parecer do Lovable como adaptação ao escopo mestre e entrega ao Claude, que atualiza este documento (GOV-8) |
| 17/12 | Qualquer alteração de qualquer fornecedor (preço, modelo) tem de ser recebida, compreendida e absorvida dinamicamente pelo código, "sem que um humano da nossa equipe precise procurar informação e fazer o lovable mudar de forma humana" |
| 17/12 | Regra de negócio já implementada pelo titular só muda com decisão explícita dele (cartão com a regra atual descrita), nunca em silêncio (GOV-BUSINESS-RULE-CHANGE-01) |
| 17/12 | Continuidade operacional: correção de segurança ou ajuste técnico preserva os fluxos legítimos (finalizar limpeza, checklists, fotos, arquivos do trabalho); mapear usuários, permissões, funções e tarefas afetados antes; restrição a ação operacional só com autorização explícita; testar o permitido e o negado; nunca declarar "sem impacto" só por testes; estrutura do banco só por SQL entregue ao titular |

---

## 10. Ids antigos e para onde foram

| Id antigo | Onde apareceu | Significado antigo | Hoje |
|---|---|---|---|
| 7.2.6 | [45.90] | Consultas analíticas transversais | 7.2.5 / M3.10 |
| 7.2.7 | [45.90] | Agregação antes do raciocínio | 7.2.5 / M3.10 |
| 7.2.8 | [45.90] | Consultas complexas e respostas parciais | 7.2.4 |
| 7.2.9 | [45.90] | Estimativas de reposição e avarias | 7.2.6 |
| 7.2.10 | [45.90] | Pesquisa externa de preços e produtos | 7.2.6 (7.2.10 hoje é a fundação comum, C.1–C.3) |
| F2.5 (correção) | [28.8] | Silêncio e percepção (F2.5.1–F2.5.8) | F2.5 |
| F2.8–F2.10 | [28.6] | Silêncio, percepção e validação | F2.5 (de [45.90] em diante, F2.8 e F2.9 são outros itens) |
| F2.7 | [29.38], [30.28], [31.2], [32.5] | Quatro definições diferentes | F2.7 de [45.90] |
| M1–M7 nomeados | [41.21] | M5 = auditoria H3-b; M7 = experiência multicanal | M5 = auditoria e rastreabilidade; H3-b fica em M4; multicanal fica em 7.4 |
| E3/E4 da H3-b | [20.40] × [25.87] | Dois significados | Vale o desenho congelado `228521c3` (E3 = decisão em sombra) |
| "M7.3 incidentes" | Proposta da auditoria de 16/12 | Lote de incidentes | M7.5 (M7.3 é a Inteligência Elástica) |
| F9.1 Context Engine | Mensagem do GPT de 16/12 | Context Engine compartilhado | M1.11 + M3.1 |

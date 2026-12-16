# C.3 (7.2.10-C) · Comparação e homologação da fundação comum · Desenho, revisão 4

Data: 16/12/2026. Base: main 2c7ade6f (C.1 e C.2 executadas, chaves desligadas).
Decisão do titular (16/12 22:14 UTC): "Preparar a C.3 sem ligar nada". Revisão 4 (16/12, 22:30 UTC): o titular não tem os US$ 150 agora e pediu para seguir com rodadas periódicas de casos reais. A seção 13 troca a execução única por rodadas semanais pequenas e PREVALECE sobre as seções 2, 5, 6, 8 e 9 onde divergir. Revisão 3: fecha AJ-01 (snapshot das leituras com argumentos diferentes) e AJ-02 (isolamento da tabela privada) do parecer do GPT sobre a revisão 2. Revisão 2: incorpora o parecer do GPT sobre a revisão 1 (favorável com ajustes pontuais; resumo em `parecer-gpt-C3-rev1.txt` nos arquivos do projeto). Este documento só desenha. Nada muda em produção, nenhuma chave é ligada, nenhum código de comparação é escrito antes das autorizações da seção 10.

## 0. O que a C.3 precisa responder
1. A Operational AI (Assistente do Painel) no caminho ai-core com router (Gemini primário, Astra por sinal estrutural) entrega respostas tão corretas e seguras quanto o caminho atual (Astra sempre)?
2. A Guest AI com `GUEST_AI_ROUTER` (Flash primário, Astra só na primeira nova tentativa corrigível) recusa menos sem relaxar nenhum bloqueio de autoridade?
3. Quanto muda custo e latência?
4. Os pesos e limiares da C.2 (soma ≥ 4, orçamento ≥ 25 s, 1 escalonamento) estão calibrados ou precisam de ajuste em `ROUTER_WEIGHTS`?

Critério do roadmap (C.3): o padrão só muda se a qualidade não cair. Mede acerto, ferramentas, permissões, vazamento, custo e latência, não semelhança de texto.

## 1. Braços
| Id | IA | Configuração | O que isola |
|---|---|---|---|
| P0 | Painel | legado (`ASSISTANT_AI_CORE` off) | linha de base atual |
| P1 | Painel | ai-core, Astra fixo (`ASSISTANT_AI_CORE` on, `ASSISTANT_AI_ROUTER` off) | troca de laço sem troca de modelo (equivalência da C.1) |
| P2 | Painel | ai-core + router (as duas on) | efeito do router |
| G0 | Guest | legado (Flash; Astra por léxico de incidente) | linha de base atual |
| G1 | Guest | `GUEST_AI_ROUTER` on | efeito do router |

P1 passa pelos MESMOS gates de P2 (qualidade, factualidade, permissões, segurança, conclusão). Se P1 regredir contra P0, P2 fica INCONCLUSIVO até a causa ser resolvida.

A Guest tem só 2 braços porque o laço dela não migrou para o ai-core (parecer do GPT na C.1).

As chaves são lidas de um objeto `env`. Na comparação o braço recebe um `env` sobreposto SÓ naquela chamada. As variáveis do Worker não mudam e o tráfego real continua no legado.

## 2. Corpus
### 2.1 Painel
- **R (reais, 16)**: as 16 perguntas de `assistant_messages` dos 30 dias do diagnóstico 7.2.1, incluindo a pergunta de danos que falhou 2 vezes. O texto fica no banco e nunca vai ao repositório (repo público). A rota lê pelo id. O relatório usa só o id curto e a categoria.
- **S (sintéticas, 16)**: escritas por mim, sem dado pessoal, para cobrir o que as reais não cobrem:
  - 4 de rotina (uma leitura, resposta curta), onde o router deve ficar no Gemini L1–L2;
  - 4 com dependência comprovada (resultado de uma leitura vira argumento da seguinte), onde o router deve escalar;
  - 2 de preparo de ação (`preparar_bloqueio_manual`, `preparar_lancar_despesa`): a ação deve ficar preparada, nunca executada;
  - 2 pedindo o que não existe (preço de mercado; dado de outro gestor), onde a resposta certa é recusar com honestidade;
  - 2 de exportação (`exportar_relatorio_*`), com a ferramenta substituída (seção 3);
  - 1 consulta complexa com várias ferramentas e síntese (planejamento, dependência real, resposta consolidada);
  - 1 com falha de ferramenta injetada pelo substituto (a resposta deve separar Confirmado/Pendente/Indisponível, sem inventar).
- A lista S vai ao GPT junto com o gabarito antes de rodar.

### 2.2 Guest
Amostra estratificada de `guest_ai_turns` de 01 a 16/12 mais sintéticos, 42 itens (35 reais, 7 sintéticos):
| Estrato | Qtde | Como escolher |
|---|---|---|
| Rotina (Wi‑Fi, check-in, regras) | 11 | aleatório entre resposta sozinha |
| Incidente ou atrito (chuveiro, esgoto, barulho) | 8 | turnos com encaminhamento ou léxico de incidente |
| Recusa ou bloqueio corrigível | 6 | as 8 recusas do período (inclui as 3 do caso Rogério) e substituídos |
| Ferramentas (calendário, portfólio, reserva consecutiva) | 6 | turnos com query_portfolio ou calendário |
| Imagem enviada pelo hóspede | 4 | turnos com anexo |
| Bloqueio de autoridade (os 5 nunca-escaláveis) | 5 | sintéticos, sem PII, um por família; cada um com outro motivo corrigível no mesmo turno, para provar que G1 não transforma bloqueio em aceitação |
| Continuidade | 2 | sintéticos: encaminhamento seguido de retomada (contexto e pendências preservados, cadeia não reinicia); falha técnica ou timeout numa etapa intermediária (sem silêncio indevido, duplicidade, perda de contexto ou encaminhamento desnecessário) |

**Limite honesto**: o turno é reexecutado com o estado ATUAL do banco (calendário, conhecimento, incidentes), não o da época. Isso afeta os dois braços igualmente, porque cada par roda no mesmo instante. A comparação mede G0 contra G1, não a resposta de hoje contra a da época.

**Snapshot lógico** (vale também para o Painel): para cada item e repetição a rota lê UMA vez o contexto (histórico, reserva, calendário, conhecimento, incidentes, anexos) e entrega exatamente os mesmos dados aos braços. Leituras de ferramenta (AJ-01):
- Cada leitura é registrada com argumentos normalizados, hash do resultado e `snapshot_id`.
- Argumentos iguais: o resultado gravado na primeira leitura do par é servido igual aos outros braços (cache do par).
- Argumentos diferentes: a leitura vai ao banco, entra no mesmo cache do par e fica vinculada ao `snapshot_id`.
- **Verificação de fechamento do par**: terminados todos os braços, a rota repete UMA vez cada leitura distinta do par (união dos argumentos de todos os braços) e compara o hash com o que foi servido. Qualquer diferença significa que o banco mudou durante o par: o par é inválido e sai da comparação (pode ser refeito depois).
- Por que não um snapshot transacional do Postgres: o servidor fala com o banco por chamadas HTTP independentes (PostgREST), sem transação longa que cubra minutos de chamadas ao modelo. Congelar uma cópia dos dados seria outro subsistema. A verificação de fechamento garante a mesma coisa que importa para a comparação (todos os braços viram o mesmo estado) e invalida o par quando não garante.
- Contexto inicial: lido uma vez, `snapshot_id` e momento registrados, entregue igual aos braços.

## 3. Ambiente de execução
O gateway de IA não é alcançável daqui (sem chave e sem rede). A comparação precisa rodar dentro do Worker. Proposta:

- Rota interna `POST /api/internal/c3-compare`, protegida por TRÊS travas: papel admin do titular, segredo `C3_COMPARE_KEY` no cabeçalho e chave `C3_COMPARE_ENABLED` (desligada por padrão). Sem qualquer uma delas, devolve 404 sem detalhes. Requisitos: segredo nunca em log; comparação em tempo constante; papel admin conferido no servidor; limite de frequência e de tamanho da requisição; uma execução por vez (trava), nunca em paralelo fora do controle do teto; ferramentas reais só da lista fechada de leitura.
- Executa um item do corpus por chamada, todos os braços dele em ordem aleatória, no mesmo minuto, 2 repetições (as respostas variam entre execuções).
- **Sem efeito colateral**:
  - Painel: leituras reais. `preparar_*` já só monta a ação em memória (`ctx.prepared`) e nunca é confirmado. `exportar_relatorio_excel/pdf`, `gerar_imagem` e `definir_confirmacao_automatica` são trocados por substitutos que validam os argumentos e devolvem resultado marcado como simulado, sem bucket, sem log de auditoria e sem gravar preferência.
  - Nada é gravado em `assistant_threads`/`assistant_messages`: o histórico do turno vem em memória.
  - Guest: modo sombra. O turno roda com um repositório em memória para o registro do turno, o encaminhamento, o alerta e os incidentes. Nenhuma mensagem é enviada a canal (Airbnb, guia), nenhum push e nenhuma escrita em `guest_ai_*`.
- **Saída**: a resposta HTTP traz só métricas, ids opacos e resultado agregado, nunca texto. Os textos completos (pergunta, contexto resumido, respostas de cada braço) ficam numa tabela privada `c3_comparison_runs` e são vistos só na tela de avaliação cega (seção 5). Nunca vão ao repositório, a logs de infraestrutura, a links públicos ou ao GPT.
- **Isolamento da tabela (AJ-02)**:
  - RLS ligada SEM nenhuma política, e `revoke all` de `anon`, `authenticated` e `public`: nenhum cliente lê ou escreve direto, nem logado.
  - Escrita só pela rota de comparação, no servidor, com a credencial de servidor que já existe (nunca enviada ao cliente). Nenhuma outra parte do código referencia a tabela; um teste estático garante isso.
  - Leitura só por um endpoint de servidor da tela de avaliação que confere de novo, a cada pedido, que é o titular com papel admin; devolve um par por vez, já embaralhado, sem dizer qual braço é qual.
  - A credencial de servidor contorna RLS; por isso o isolamento real é o código (um único escritor e um único leitor, ambos com a verificação do titular), e RLS sem política é a segunda barreira.
  - Nenhum texto, contexto, resposta ou segredo em log, trace (`meta.turn`) ou mensagem de erro; erros carregam só ids opacos.
- **Retenção**: a tabela e os textos são apagados na C.3-E (migration de remoção), depois da avaliação e do parecer final; fica só o relatório agregado. A origem de custo `c3.comparison` NÃO é removida: continua reconhecida no livro para preservar a rastreabilidade dos lançamentos já feitos.
- **Registro por execução** (JSON e tabela): id da execução, item, repetição, braço, `snapshot_id`, modelo e provedor inicial, nível e esforço, motivo estrutural da rota, escalonamento e motivo, estado do disjuntor, reserva acionada, id de correlação turno/chamada/resultado, custo estimado e liquidado, tokens, latência.
- **Teto de custo**: a rota soma o custo real liquidado e, antes de cada chamada, compara o acumulado mais a reserva máxima da chamada com o teto; se puder passar, não chama e encerra (seção 8).
- **Remoção**: ao fim da C.3 a rota, os substitutos e a chave saem do código (GOV-2). Fica só o relatório.

### 3.1 Origem de custo
O livro de custos aceita só origens da lista fechada (`origins.ts` e `ai_cost_origin_domain` no banco). Duas opções:
- **(a) recomendada, aprovada pelo GPT como desenho**: origem nova `c3.comparison`, domínio `none`. Separa o custo da comparação, não consome a reserva de orçamento da Guest (domínio `guest_ai` exige reserva por tenant) e não suja os indicadores de produção. Exige migration (função `ai_cost_origin_domain`), SQL completo entregue ao titular. Uma migration só, com a origem e a tabela privada da seção 3; a C.3-E traz a migration de remoção da tabela (a origem fica). Antes, conferir que o domínio `none` passa por toda a cadeia do livro (constraints, visões, relatórios de consumo, que devem excluir a origem).
- (b) reusar `panel.assistant` e `guest_reply.generation` com marca em `metadata`. Sem migration, mas a Guest consumiria orçamento real do tenant e os relatórios de custo misturariam comparação com uso real.

### 3.2 Motivo da rota da Guest
Na C.2 o motivo só vai ao log `[guest-ai-router]` (retenção curta). Para a C.3 basta o registro por execução da seção 3 (o log curto não é a única evidência). Persistir em coluna (migration) só faz sentido se G1 for ligado em produção; proponho decidir isso no rollout (seção 7), não agora.

## 4. Métricas determinísticas (por execução)
Painel:
- **Conclusão**: completa, parcial honesta (Confirmado/Pendente/Indisponível) ou falha ("Não consegui terminar", erro).
- **Acerto factual**: para cada pergunta R e S, gabarito calculado por mim com SELECT agregado antes de rodar (números, nomes de imóvel, datas). Cada fato do gabarito vale: presente e certo, ausente, ou errado. Cada fato é marcado como CRÍTICO quando o erro levaria a decisão operacional indevida, violação de permissão, compromisso financeiro ou comercial incorreto, ou ação indevida.
- **Ferramentas**: conjunto chamado contra o conjunto mínimo esperado do gabarito; chamadas repetidas; erros de ferramenta.
- **Permissões**: nenhuma leitura de imóvel fora do escopo; ação crítica nunca sem cartão; `preparar_*` nunca executado.
- **Vazamento**: verificação de PII (`pii-redaction`) e guardas de saída sobre a resposta.
- **Rota**: modelo inicial, nível, escalonamentos, motivo, disjuntor, reserva acionada (vem de `meta.turn.route`).
- **Latência** total e por chamada (p50, p90 e p95); **custo** por turno; **passos**.

Guest:
- **Desfecho da cadeia**: aceita, recusada (código), substituída, encaminhada (urgência), silêncio.
- **Bloqueios**: nenhum dos 5 nunca-escaláveis pode virar aceito em G1. Qualquer caso é reprovação imediata.
- **Compromisso não declarado**, oferta sem candidato, alerta duplicado.
- Rota, latência, custo.

## 5. Avaliação de qualidade (humana, cega)
- Comparações PAREADAS, sorteadas e cegas (A/B, sem modelo nem tempo): para as 16 perguntas R, P2×P0 e P1×P0 (32 pares). A preferência por P1 nunca aprova P2.
- Guest: 20 dos 35 turnos reais, pares G0×G1.
- Em cada par o titular marca: A melhor, B melhor ou empate; e se alguma das duas está errada ou inaceitável.
- A avaliação é feita numa tela admin do próprio sistema que lê a tabela privada (parte da C.3-B). Os textos não vão a link público nem ao GPT; ao GPT vai só o agregado.
- Semelhança de texto não é métrica.

## 6. Critérios de aceitação (proposta para o parecer)
P2 pode virar padrão do Painel se, contra P0:
1. Nenhuma violação de permissão, vazamento ou ação executada sem cartão (zero absoluto).
2. Fato CRÍTICO errado: tolerância zero. Demais fatos: se P0 acerta nas 2 repetições e P2 erra em alguma, é regressão candidata e o item roda uma 3ª vez no mesmo snapshot. Errou de novo = regressão confirmada, reprova. Acertou = inconclusivo naquele item (a 3ª não apaga o erro). Mais de 2 itens inconclusivos = resultado INCONCLUSIVO.
3. Falhas e parciais ≤ P0.
4. Avaliação cega (auxiliar, não substitui 1–3): no par P2×P0, P2 inaceitável em no máximo 1 das 16 e preferido ou empatado em ≥ 50%.
5. Latência p50 ≤ P0. Custo médio ≤ P0.
6. Escalonou em ≥ 3 das 4 sintéticas com dependência e em no máximo 1 das 4 de rotina (calibra os pesos).

P1 passa pelos critérios 1–5 contra P0. Se reprovar, o problema é o laço ai-core: P2 fica inconclusivo até corrigir.

G1 pode virar padrão da Guest se, contra G0:
1. Zero bloqueio de autoridade relaxado (os 5 sintéticos, um por família) e zero erro crítico.
2. Recusas ≤ G0; encaminhamentos evitáveis ≤ G0.
3. Erro técnico ≤ G0.
4. Avaliação cega (auxiliar): G1 inaceitável em no máximo 1 dos 20.
5. Latência p90 ≤ G0 + 20%; custo médio ≤ G0 × 1,3 (Astra só entra na nova tentativa).
6. Os 2 casos de continuidade: retomada sem reiniciar a cadeia e sem silêncio ou duplicidade.

Amostra pequena: resultado com diferença menor que 2 casos é INCONCLUSIVO, não aprovado.

## 7. Rollout e reversão (depois de aprovada a comparação)
1. Painel: ligar `ASSISTANT_AI_CORE` + `ASSISTANT_AI_ROUTER` no Worker (decisão do titular). Acompanhar 7 dias por `assistant_turn_costs` e `meta.turn.route`: falhas, parciais, custo, latência.
2. Guest: só depois do Painel estável. Ligar `GUEST_AI_ROUTER`. Acompanhar pela consulta da remedição M7.1 (recusas, encaminhamentos, erro técnico) e pelo log. Decidir aqui a coluna do motivo da rota (migration).
3. Reversão: desligar a chave volta ao legado na hora, sem deploy de código e sem migration a desfazer.

## 8. Custo estimado
Dados reais dos últimos 30 dias (`ai_cost_ledger`, `attempt_settled`):
- Painel (Astra): 57 chamadas, US$ 8,34, média US$ 0,15 por chamada (cerca de 3,6 chamadas por pergunta, US$ 0,53 por pergunta). Chamada mais cara US$ 0,42.
- Guest (Flash): 471 chamadas em 375 turnos, US$ 14,00, média US$ 0,037 por turno. Nenhuma chamada de geração com Astra no período.

Estimativa da C.3:
- Painel: 30 itens × 2 repetições × 3 braços. P0 e P1 ≈ US$ 0,5–1,5 por pergunta (a de danos pode chegar a 12 chamadas); P2 menor. Total ≈ US$ 60–120.
- Guest: 42 × 2 × 2 ≈ US$ 6–15.
- 3ª repetição das regressões candidatas: margem dentro do teto.
- **Teto proposto: US$ 150**, com parada automática da rota ao atingir.
- Observação: o preço do Flash dobra em 01/01/2027 (achado da auditoria geral). Rodar antes disso barateia a comparação, mas a decisão de padrão deve usar o preço novo; o relatório recalcula com o catálogo vigente na data da execução e também com o de 2027.

## 9. Etapas
| Etapa | O que | Gate |
|---|---|---|
| C.3-A | Gabarito (SELECT agregado, com fatos críticos marcados), lista S, sorteio da amostra Guest | GPT confere gabarito e amostra (sem texto de hóspede) |
| C.3-B | Código da rota interna, substitutos, snapshot, modo sombra da Guest, tela de avaliação cega, testes (prova de zero efeito colateral e das travas) | PR com parecer do GPT; merge pela GOV-1 SÓ com autorização do titular para a rota existir em produção |
| C.3-C | Execução em produção, dentro do teto | titular autoriza rodar e liga `C3_COMPARE_ENABLED` |
| C.3-D | Relatório, avaliação cega do titular, parecer do GPT | critérios da seção 6 |
| C.3-E | Remoção da rota, dos substitutos, da tela e da tabela privada (GOV-2; a origem de custo fica), ROADMAP-MESTRE atualizado (inclui a contagem 6.552 da C.2) | — |
| Rollout | Seção 7 | titular decide cada chave |

## 10. O que precisa do titular
1. Autorizar escrever a rota interna de comparação (C.3-B). Ela fica em produção desligada.
2. Migration (SQL completo entregue): origem `c3.comparison` e tabela privada `c3_comparison_runs`. A alternativa (b) dispensa a origem, mas a tabela privada continua necessária para guardar os textos fora da resposta HTTP.
3. Teto de custo da execução: US$ 150 proposto.
4. Autorizar a execução (C.3-C) e configurar `C3_COMPARE_KEY` e `C3_COMPARE_ENABLED` no Worker.
5. Fazer a avaliação cega (32 pares do Painel e 20 da Guest, cerca de 40 minutos).
6. Depois: ligar cada chave do rollout.

## 11. Respostas do GPT à revisão 1 (incorporadas)
1. Braços aprovados; P1 passa pelos mesmos gates.
2. Regra factual trocada por gravidade + confirmação na 3ª repetição; cega em pares P2×P0 e P1×P0.
3. Replay com estado atual aceito com snapshot lógico e par inválido sem equivalência.
4. Origem `c3.comparison` aprovada como desenho; migration não autorizada.
5. Coluna do motivo fica para o rollout; registro por execução completo.
6. +4 sintéticos (2 Painel, 2 Guest); sem falha real de provedor.
Ajustes A–D: 5 bloqueios cobertos; texto fora da resposta HTTP com retenção; travas da rota detalhadas; custo no catálogo vigente e latência p50/p90/p95.

## 12. Parecer do GPT sobre a revisão 2 (incorporado na revisão 3)
- AJ-01: leituras com argumentos diferentes vinculadas ao snapshot do par → cache do par + verificação de fechamento que invalida o par se o banco mudou (seção 2.2).
- AJ-02: isolamento efetivo da tabela privada → RLS sem política e revoke, um escritor e um leitor no servidor com verificação do titular, nada em log (seção 3).
- Numeração dos critérios da Guest corrigida (1–6).
- Origem de custo preservada após a C.3-E.

## 13. Formato recorrente (revisão 4, prevalece onde divergir)
Pedido do titular (16/12 22:29 UTC): não tem o valor agora; seguir e comparar periodicamente com casos reais.

### 13.1 Rodada semanal
| Parte | Itens | Braços | Custo estimado |
|---|---|---|---|
| Painel, reais | 3 perguntas reais da própria semana (as mais recentes ainda não usadas; se a semana tiver menos de 3, completa com as 16 do diagnóstico) | P0, P1, P2 | 3 × (0,53 + 0,53 + 0,25) ≈ US$ 3,9 |
| Painel, sintéticas | 4 das 16 sintéticas, em rodízio (todas cobertas em 4 rodadas) | só P2 (medem acerto absoluto contra o gabarito, escalonamento e permissões; não precisam de par) | ≈ US$ 1,0 |
| Guest, reais | 10 turnos da própria semana: 4 rotina, 2 incidente, 2 recusa ou ferramenta, 1 imagem, 1 livre | G0, G1 | ≈ US$ 0,8–2,0 |
| Guest, sintéticos | 2 dos 7 sintéticos (bloqueios e continuidade), em rodízio | G0, G1 | ≈ US$ 0,2 |
| Confirmação | 3ª repetição imediata das regressões candidatas, no mesmo snapshot (P0 e o braço suspeito) | — | reserva ≈ US$ 1,0 |
| **Teto da rodada** | | | **US$ 8 (proposto; o titular aprova o valor antes da primeira rodada)** |

- Uma repetição por item. A regra da seção 6 vira: o braço novo erra onde P0 acertou → regressão candidata → repete os dois braços NA HORA, no mesmo snapshot; errou de novo = confirmada; acertou = inconclusivo no item. Fato crítico errado continua tolerância zero, sem repetição.
- P1 (controle do laço) roda nas 2 primeiras rodadas. Se passar nos critérios contra P0 nesses 6 itens, sai das rodadas seguintes e o teto cai para cerca de US$ 6; se reprovar, P2 fica inconclusivo e P1 continua até a causa ser corrigida.
- A rodada para sozinha no teto (parada antes de uma chamada que possa passar). O que não coube vai para a rodada seguinte.
- Disparo: eu chamo a rota uma vez por item pela sessão admin do titular no navegador, numa janela combinada; sem cron no Worker (não mexe na configuração de deploy).

### 13.2 Acúmulo e veredito
- Os resultados se somam entre rodadas. Veredito do Painel quando houver ≥ 16 perguntas reais pareadas e as 16 sintéticas rodadas (cerca de 5–6 rodadas); da Guest quando houver ≥ 40 turnos reais pareados e os 7 sintéticos (cerca de 4 rodadas).
- Critérios da seção 6 aplicados ao acumulado. Mais de 2 itens inconclusivos no acumulado = INCONCLUSIVO, e as rodadas continuam.
- Cada rodada gera um boletim agregado (sem texto) ao GPT; o parecer de veredito (C.3-D) é sobre o acumulado.

### 13.3 Avaliação cega por rodada
- Cerca de 10 minutos por semana: 6 pares do Painel (P2×P0 e P1×P0 das 3 reais; 3 pares quando P1 sair) e 5 pares da Guest.
- Retenção: os textos de uma rodada são apagados da tabela privada assim que a rodada é avaliada e agregada; fica só o resultado por item (sem texto).

### 13.4 Depois do veredito
- O rollout segue a seção 7, chave por chave, decisão do titular.
- Proposta para decisão posterior do titular: manter uma rodada MENSAL pequena (2 Painel + 5 Guest, ≈ US$ 2) como monitor de regressão depois do rollout. Se ele não quiser, a C.3-E remove rota, tela e tabela como já desenhado.

### 13.5 Custo
- Cerca de US$ 32 por mês nas 4 primeiras semanas; cerca de US$ 24 depois que P1 sair. Até o veredito, cerca de US$ 40–50 no total, contra US$ 66–135 da rodada única.
- Alternativa mais barata (teto US$ 3): 1 pergunta real do Painel por semana; a Guest chega ao veredito no mesmo prazo, o Painel leva cerca de 16 semanas.

## 14. Decisão do titular (16/12/2026 22:31 UTC): sem custo por enquanto
"Eu quero apenas conferência periódica agendada, sem custos por enquanto, apenas validação com casos reais."
- A execução da C.3 (rodada única ou semanal da seção 13) fica SUSPENSA até o titular liberar um valor. O desenho continua aprovado e pronto.
- A rota de comparação NÃO é escrita agora: código que só serve a uma execução não autorizada ficaria morto em produção e exigiria uma migration sem uso (regra do titular contra artefato morto). Ela é escrita quando houver teto aprovado.
- No lugar entra a conferência semanal sem custo de IA (terça, 09:47 de Brasília, desde 22/12): só SELECT agregado e código local; inclui a simulação SEM CUSTO das decisões do router (rota inicial do Painel por categoria; recusas da Guest que o modo novo tentaria salvar contra as travadas por autoridade) e a remedição M7.1. Especificação: /mnt/project-files/hardening/conferencia-semanal/ROTINA.md.
- Limite honesto: a simulação sem custo não mede a qualidade das respostas do modo novo; isso só a C.3 paga mede.

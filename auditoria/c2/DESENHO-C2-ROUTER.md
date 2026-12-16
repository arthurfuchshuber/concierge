# C.2 (7.2.10-B) — Router Elástico: desenho

16/12/2026. Base: main 3b252096 (C.1 executada). Decisões (a)–(d) do GPT: `parecer-gpt-C2-decisoes.txt`.
Nada aqui liga em produção. Tudo fica atrás de chaves desligadas, sem migration e sem trocar o modelo efetivo.

## 0. Onde o router entra

| IA | Hoje | Com o router (chave ligada) |
|---|---|---|
| Operational AI (Assistente do Painel) | Astra sempre (`AI_MODELS.internal`); esforço pela escada léxica (`reasoning.ts`); no `ai-core`, reserva Astra↔Flash em falha | Gemini primário; Astra por escalonamento estrutural dentro do turno; retorno ao Gemini no início do turno seguinte (ver B1.4) |
| Guest AI | Flash; Astra por léxico de incidente/atrito (`selectTurnModel`) | O router escolhe o modelo do turno e o da nova tentativa; o laço da Guest AI fica intacto |

Chaves (todas desligadas por padrão):
- `ASSISTANT_AI_ROUTER=on`: só tem efeito com `ASSISTANT_AI_CORE=on`. Assim a C.3 compara três braços: antigo, ai-core com Astra fixo e ai-core com router.
- `GUEST_AI_ROUTER=on`: substitui `selectTurnModel` pelo router. `GUEST_AI_MODEL` (modelo fixo) continua vencendo, como hoje.

Código novo em `src/lib/ai-core/router/`: puro, sem rede, sem banco, sem `@/lib/assistant` nem `@/lib/guest-ai`. As IAs passam os sinais; o router devolve a decisão.

## B1 — Política de roteamento (`router/policy.ts`)

1. **Primário = Gemini** (`MODEL_RESERVA` do catálogo, Flash) nas duas IAs. **Escalonamento = Astra** (`MODEL_TITULAR`).
2. **Decisão inicial do turno** (`initialRoute(signals)`): Astra já na 1ª chamada só com sinal FORTE de entrada (B2.1). O resto começa no Gemini.
3. **Escalonamento no meio do turno** (só Operational, que tem o laço de ferramentas no `ai-core`): avaliado SÓ numa fronteira segura, ou seja, depois que as ferramentas de uma rodada terminaram e antes da próxima chamada ao modelo. Nunca no meio de uma chamada, nunca depois de texto da resposta final na tela, nunca sem orçamento para a chamada seguinte (`callTimeoutMs()` confirmado antes de efetivar, igual ao ajuste da A3).
4. **Retorno ao Gemini**: no início do turno seguinte. Dentro do turno, a v1 não volta: o Astra conclui o que assumiu. Motivo (ponto para o seu parecer): depois do escalonamento, o que resta no turno é síntese ou ação, justamente o que pediu o Astra. Voltar no meio economiza pouco e arrisca a qualidade. O contador permite 1 retorno (`maxReturns = 1`), mas a política v1 não o usa. Ele fica para quando a C.3 mostrar um caso concreto, por exemplo leituras longas depois de um plano feito pelo Astra.
5. **Limites**: no máximo 1 escalonamento e 1 retorno por turno; sem alternância. A reserva por falha (A3) é outra coisa: conta no rastro e não abre segundo escalonamento. Se o Astra estiver com o circuito aberto, não há escalonamento (B5) e o Gemini conclui.
6. **Nunca escalam** (lista fechada, mesma da A3.3): `sem_permissao`, `fora_do_alcance`, `dados_invalidos`, `regra_de_negocio`, `estado_atual_impede`, ausência de dados, orçamento ou cancelamento. Esses códigos ZERAM a contribuição do sinal da ferramenta que os devolveu. O modelo NUNCA pede o próprio escalonamento: texto de baixa confiança não é sinal.

## B2 — Detecção estrutural (`router/signals.ts`)

Só números e categorias fechadas, nunca o texto da conversa no rastro.

**B2.1 Sinais de entrada (decisão inicial)**
- `category` (categoria semântica estruturada, fechada):
  - Operational: `trivial | lookup | informativa | analitica | acao`, derivada da escada atual de `reasoning.ts` (que já é a política de esforço aprovada). Não crio lista nova de palavras: reaproveito a classificação existente como categoria.
  - Guest: `rotina | incidente | conflito`, derivada de `isCriticalGuestText` (léxico decidido pelo titular em 02/12), mais `pedido_multiplo` (várias perguntas na mesma rajada) e `anexo_imagem`.
- `contextTokens`: estimativa (caracteres/3,6 mais 1.290 por imagem, igual ao `ESTIMATED_TOKENS_PER_IMAGE`).
- `openIncident` (Guest): conversa com chamado humano aberto ou alerta de incidente nos últimos 30 min (já lido pelo `handoff-alert`).
- **Forte** (Astra de saída): Guest `incidente|conflito` (comportamento atual preservado); Operational `analitica` com `contextTokens > 60k`. Pedido de ação (`acao`) **não** é forte sozinho: soma risco (ressalva do GPT).

**B2.2 Sinais de execução (fronteira, só Operational)**, em pontos:
- **Falha de planejamento**: resposta vazia com ferramentas já usadas (+3); passos ≥ metade de `maxSteps` sem resposta (+2); a mesma ferramenta com os mesmos argumentos pedida de novo, ou seja, acerto do cache (+2, sinal de laço).
- **Dependência**: 3 rodadas seguidas de ferramentas em que cada uma usa resultado da anterior (+2; aproximação: rodadas consecutivas com ferramentas diferentes).
- **Peso das ferramentas**: metadado `weight` (0–2) por ferramenta. Agregadas e analíticas valem 2 (`consultar_danos_portfolio`, `exportar_*`, consultas de portfólio inteiro); leitura simples 0; `preparar_*` 1 (risco). Soma por turno, teto de 4.
- **Ambiguidade**: resultado normalizado com `codigo: "indeterminado"` ou mais de um candidato (`candidatos.length > 1`, convenção já usada pelo casamento de imóvel) (+1).
- **Contexto**: `contextTokens > 60k` (+2).
- **Falhas recuperáveis** já vistas no turno (+1 cada, teto 2).
- **Escala** quando a soma for ≥ 4 E o orçamento restante for ≥ 25 s (a chamada do Astra precisa caber).

Os pesos ficam numa tabela exportada (`ROUTER_WEIGHTS`) para a C.3 calibrar sem mudar código.

## B3 — Seleção de modelo e esforço (`router/select.ts`)

- O router devolve `{ model, level }`, nunca o esforço nativo. O adaptador traduz (`levels.ts`). `max` nunca chega ao Gemini.
- Nível por categoria (Operational): `trivial`→L0, `lookup`→L2, `informativa`→L3, `analitica|acao`→L4 (a mesma escada de hoje, lida como nível). A política por etapa da 7.2.2 continua por cima (leituras em L2, síntese no nível original), agora expressa em níveis.
- Guest: o nível continua `auto` (elasticidade nativa do Gemini, decisão de 02/12) e o Astra sobe com `auto` também. Nada muda no esforço da Guest.
- Orçamento: escalonamento só se `remainingMs ≥ ESCALATE_MIN_MS` (25 s). O router nunca estende o prazo do turno.

## B4 — Continuidade e transferência

- **Operational**: a troca acontece entre chamadas, no mesmo estado neutro do `runToolAgent` (mensagens, chamadas e resultados). Ferramenta já executada nunca repete (o cache do turno continua valendo). O esquema de cada ferramenta segue o modelo da vez (`tool-schema.ts`).
- **Guest**: a troca acontece entre tentativas da cadeia (a decisão inicial e a nova tentativa depois de bloqueio corrigível). O prompt composto é o mesmo, então não há estado de ferramenta a transferir entre tentativas, já que cada tentativa refaz a geração inteira, como hoje.
- **Sinal de planejamento na Guest**: bloqueio corrigível da 1ª tentativa no Gemini, com orçamento restante, manda a 2ª ao Astra. Hoje a 2ª tentativa repete o mesmo modelo.

## B5 — Resiliência e proteção (`router/breaker.ts`)

- Circuito em memória do Worker, por fornecedor (`google`, `openai`), com estados `closed`, `open` e `half_open`.
- Abre com 3 falhas recuperáveis seguidas (A3: rede, 429, 5xx, prazo), ou com 50% de falha em pelo menos 6 chamadas na janela de 60 s.
- Fica aberto 30 s e depois passa a `half_open`, que deixa passar UMA chamada de prova por vez (trava `probeInFlight` com validade de 20 s). Sucesso fecha o circuito; falha reabre.
- Estado expira em 10 min sem uso (TTL).
- Efeito:
  - Primário aberto: o turno começa no outro modelo, registrado como `breaker_open`.
  - Escalonamento para um modelo aberto: não acontece.
  - Reserva da A3 para um modelo aberto: não acontece, e o erro original sobe.
- Não é global, não é autorização e não é persistido. Cada evento de abrir, bloquear, provar ou fechar vai ao log `[ai-router]` sem conteúdo.
- Os limites de chamadas e passos (8 + 1) e o prazo (150 s) da 7.2.2 ficam iguais. Cancelamento continua soberano.

## B6 — Telemetria e governança

- **Operational**: `meta.turn.route` no histórico (jsonb já existente, sem migration):
  - `{ v, primary, initial: { model, level, category, reason }, decisions: [{ step, from, to, kind: "escalate|return|reserve|breaker", reasonCodes, score }], breaker: [...] }`
  - O custo por modelo já vai ao livro de custos, chamada a chamada.
- **Guest**: sem coluna jsonb em `guest_ai_turns`. A decisão vai ao log estruturado `[guest-ai-router]` (ids, modelo, motivo, sem texto) e o modelo de cada chamada já está no livro de custos. Coluna persistida exigiria migration: proponho como decisão do titular para a C.3, não agora.
- Explicabilidade: cada decisão lista os códigos de sinal que somaram (por exemplo `["falha_planejamento","peso_ferramentas"]`) e a pontuação.

## Testes (aceite da C.2)

1. `router/*`: tabela de decisões pura: entrada → decisão, incluindo cada sinal que NUNCA escala e cada limite (1+1, orçamento, circuito).
2. Operational, ai-core com router e transporte falso:
   - começa no Gemini;
   - escala na fronteira com ferramentas pesadas;
   - não escala com `sem_permissao`;
   - não escala sem orçamento;
   - ferramenta não repete;
   - nenhuma troca depois do texto final;
   - circuito aberto: começa no Astra ou não escala;
   - rastro `route` completo e sem conteúdo.
3. Guest, com `GUEST_AI_ROUTER=on`:
   - rotina no Flash e incidente no Astra, como hoje;
   - a nova tentativa por bloqueio corrigível vai ao Astra;
   - `GUEST_AI_MODEL` continua vencendo;
   - chave desligada = `selectTurnModel`, byte a byte.
4. Suíte inteira verde; tsc limpo.

## Fora do escopo da C.2

Ligar qualquer chave, comparar em produção (C.3, que exige autorização do titular), migration, prompt, persona, permissões, o laço da Guest AI, retorno dentro do turno (B1.4) e circuito persistido.

## Perguntas ao GPT

1. Concorda com o retorno só na fronteira do turno na v1 (B1.4), com o contador 1+1 já pronto para quando a C.3 mostrar um caso?
2. Concorda em reaproveitar a escada de `reasoning.ts` e o léxico crítico da Guest como categorias (decisões já aprovadas), em vez de criar classificação nova?
3. Pesos e limiar iniciais (escalar com soma ≥ 4; orçamento ≥ 25 s): aceitos como ponto de partida a calibrar na C.3?
4. Guest: a telemetria só em log mais livro de custos é suficiente até a C.3?

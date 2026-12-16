# C.2 (7.2.10-B) — Router Elástico: desenho

16/12/2026. Base: main 3b252096 (C.1 executada). Decisões (a)–(d) do GPT: `parecer-gpt-C2-decisoes.txt`.
Nada aqui liga em produção. Tudo fica atrás de chaves desligadas, sem migration e sem trocar o modelo efetivo.

**Precedência (revisão 3).** As seções B1–B6 já estão alinhadas aos ajustes AJ-01 a AJ-08. Se sobrar qualquer divergência entre B1–B6 e a seção "Revisão 2", prevalece a Revisão 2; os critérios da revisão 1 que ela substitui estão revogados.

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
- **Falha de planejamento**: resposta vazia com ferramentas já usadas (+3); passos ≥ metade de `maxSteps` sem resposta (+2); `repeticao_efetiva` (+2): a mesma chamada (nome + argumentos) pedida pela 3ª vez no turno depois de respondida. Pedir de novo uma vez (acerto do cache) vale 0, porque é reuso legítimo (AJ-02).
- **Dependência comprovada** (+2): algum argumento de uma rodada posterior contém um valor que veio no RESULTADO de uma rodada anterior e não estava na mensagem do usuário nem no contexto inicial (comparação exata, critérios do AJ-02). Rodadas seguidas sem essa prova, mesmo com ferramentas diferentes, ficam registradas como `sequencia` com **0 pontos**. Não existe aproximação por rodadas consecutivas.
- **Peso das ferramentas**: metadado `weight` (0–2) por ferramenta. Agregadas e analíticas valem 2 (`consultar_danos_portfolio`, `exportar_*`, consultas de portfólio inteiro); leitura simples 0; `preparar_*` 1 (risco). Soma por turno, teto de 4.
- **Ambiguidade**: resultado normalizado com `codigo: "indeterminado"` ou mais de um candidato (`candidatos.length > 1`, convenção já usada pelo casamento de imóvel) (+1).
- **Contexto**: `contextTokens > 60k` (+2).
- **Falhas recuperáveis** já vistas no turno (+1 cada, teto 2).
- **Escala** quando a soma for ≥ 4 E `callTimeoutMs() ≥ 25 s` (a chamada do Astra precisa caber; AJ-03).

Os pesos ficam numa tabela exportada (`ROUTER_WEIGHTS`) para a C.3 calibrar sem mudar código.

## B3 — Seleção de modelo e esforço (`router/select.ts`)

- O router devolve `{ model, level }`, nunca o esforço nativo. O adaptador traduz (`levels.ts`). `max` nunca chega ao Gemini.
- Nível por categoria (Operational): `trivial`→L0, `lookup`→L2, `informativa`→L3, `analitica|acao`→L4 (a mesma escada de hoje, lida como nível). A política por etapa da 7.2.2 continua por cima (leituras em L2, síntese no nível original), agora expressa em níveis.
- Guest: o nível continua `auto` (elasticidade nativa do Gemini, decisão de 02/12): nenhum esforço é enviado, nem ao Gemini nem ao Astra (AJ-07). Nada muda no esforço da Guest.
- Orçamento: o Astra, na rota inicial ou no escalonamento, só se `callTimeoutMs() ≥ ESCALATE_MIN_MS` (25 s); sem isso, o Gemini assume ou o turno fecha como no AJ-03. O router nunca estende o prazo do turno.

## B4 — Continuidade e transferência

- **Operational**: a troca acontece entre chamadas, no mesmo estado neutro do `runToolAgent` (mensagens, chamadas e resultados). Ferramenta já executada nunca repete (o cache do turno continua valendo). O esquema de cada ferramenta segue o modelo da vez (`tool-schema.ts`).
- **Guest**: a troca acontece entre tentativas da cadeia (a decisão inicial e a nova tentativa depois de bloqueio corrigível). O prompt composto é o mesmo, então não há estado de ferramenta a transferir entre tentativas, já que cada tentativa refaz a geração inteira, como hoje.
- **Sinal de planejamento na Guest**: bloqueio corrigível da 1ª tentativa no Gemini, ou seja `retryReason(outcome)` não nulo, com orçamento `remainingMs() ≥ max(retryMinMs, 25 s)`, manda a 2ª ao Astra. D9, guard, escopo, autoridade, segurança, custo, cancelamento e falha técnica nunca escalam (AJ-04). Hoje a 2ª tentativa repete o mesmo modelo.

## B5 — Resiliência e proteção (`router/breaker.ts`)

- Circuito em memória do Worker, por fornecedor (`google`, `openai`), com estados `closed`, `open` e `half_open`.
- Conta 1 evento por chamada ao provedor. Abre com 3 falhas elegíveis seguidas (A3: rede, 429, 5xx, prazo da chamada; não contam cancelamento, 400/422, autenticação, crédito, 404, resposta inválida ou truncada), ou com 50% de falha em pelo menos 6 chamadas na janela móvel de 60 s (AJ-05).
- Fica aberto 30 s e depois passa a `half_open`, que deixa passar UMA chamada de prova por vez: a vaga é tomada de forma síncrona em `available()`, vale 20 s e é liberada no `finally` (cancelamento libera sem contar). Sucesso fecha o circuito; falha reabre.
- Estado expira em 10 min sem uso (TTL).
- Efeito:
  - Rota inicial: tabela do AJ-01 (os dois circuitos consultados; os dois indisponíveis = falha técnica explícita).
  - Escalonamento para um modelo aberto: não acontece.
  - Reserva da A3 para um modelo aberto: não acontece, e o erro original sobe.
- Não é global, não é autorização e não é persistido. Cada evento de abrir, bloquear, provar ou fechar vai ao log `[ai-router]` sem conteúdo.
- Os limites de chamadas e passos (8 + 1) e o prazo (150 s) da 7.2.2 ficam iguais. Cancelamento continua soberano.

## B6 — Telemetria e governança

- **Operational**: `meta.turn.route` no histórico (jsonb já existente, sem migration):
  - `{ v: "c2.v1", correlationId: questionId, primary, initial: { model, level, category, reason }, decisions: [{ step, from, to, kind: "escalate|return|reserve|breaker", reasonCodes, score }] (≤ 4), breaker: [...] (≤ 4) }`, mesclado em `meta.turn` sem apagar campos, teto de 2 KB (AJ-06).
  - O custo por modelo já vai ao livro de custos, chamada a chamada.
- **Guest**: sem coluna jsonb em `guest_ai_turns`. A decisão vai ao log estruturado `[guest-ai-router]` (`turnId` = `suggestionId`, `attempt`, modelo, motivo, sem texto; AJ-06) e o modelo de cada chamada já está no livro de custos. Coluna persistida exigiria migration: proponho como decisão do titular para a C.3, não agora.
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

## Revisão 2: ajustes AJ-01 a AJ-08 do parecer do GPT (16/12/2026)

As respostas às 4 perguntas foram aceitas: retorno só no turno seguinte; reaproveitar as classificações existentes; 4 pontos e 25 s como parâmetros iniciais; telemetria da Guest com ajuste. `maxReturns = 1` fica como contador preparado, NÃO como funcionalidade. `ROUTER_POLICY_VERSION = "c2.v1"`.

**Categorias (condição de 1.2).** O router não reimplementa regra. Ele recebe a categoria já calculada pela IA de origem:
- Operational: um `categoryOf(message, opts)` novo em `reasoning.ts` devolve a categoria, e `reasoningFor` passa a ser `effortOf(categoryOf(...))`, uma fonte só.
- Guest: `isCriticalGuestText` passa a expor `criticalKindOf(text)` (`incidente | conflito | null`), e `isCriticalGuestText` = `criticalKindOf(text) !== null`.
- Teste de paridade: para um corpus de mensagens, a categoria do router e o esforço/modelo de origem coincidem. Uma mudança futura no classificador muda os dois juntos.
- Teste de autoridade: a categoria `acao` não muda ferramentas nem permissões (o conjunto de ferramentas é o mesmo em qualquer rota).

**AJ-01: circuito × rota inicial (as duas IAs).** `available(v)` = circuito `closed`, ou `half_open` com a vaga de prova livre (a vaga é tomada na hora, de forma síncrona: o Worker é de uma thread só, então não há corrida dentro da instância). Antes de escolher, a rota consulta os DOIS circuitos:

| Gemini | Astra | Sinal forte | Rota inicial | Registro |
|---|---|---|---|---|
| disponível | disponível | sim | Astra | `forte` |
| disponível | indisponível | sim | Gemini | `breaker_open:openai` |
| indisponível | disponível | qualquer | Astra | `breaker_open:google` |
| disponível | qualquer | não | Gemini | `padrao` |
| indisponível | indisponível | qualquer | nenhuma chamada | falha técnica explícita: Operational `AiGatewayError(503)` com `route.initial.reason = "ambos_indisponiveis"`; Guest `technical_error`/`model_call_failed` com log `[guest-ai-router] ambos_indisponiveis` |

Em `half_open` com a vaga ocupada, o fornecedor conta como indisponível: a prova exclusiva nunca é contornada.

**AJ-02: sinais de execução sem falso positivo.**
- **Repetição**: pedir de novo a mesma chamada uma vez (acerto do cache) vale 0, porque é reuso legítimo. Só conta `repeticao_efetiva` (+2) quando a mesma chamada (nome + argumentos) é pedida pela 3ª vez no turno depois de respondida.
- **Dependência comprovada** (+2): algum argumento de uma rodada posterior contém um valor que veio no RESULTADO de uma rodada anterior e não estava na mensagem do usuário nem no contexto inicial (ids, uuids, códigos de reserva e números com 4 ou mais dígitos; comparação exata de valores normalizados). Rodadas seguidas sem essa prova ficam registradas como `sequencia` com **0 pontos**.
- Testes cobrem uma sequência legítima de ferramentas diferentes sem escalar e uma dependência comprovada que soma.

**AJ-03: orçamento também na rota inicial.** Toda chamada só começa se `callTimeoutMs()` não for nulo (como hoje). O Astra (inicial ou escalonamento) exige `callTimeoutMs() ≥ 25 s`. Sem isso, o Gemini assume se estiver disponível, e nunca se estende o prazo. Nenhum disponível com orçamento leva ao fechamento parcial da 7.2.4 (`sem_tempo`) no Operational, e ao `technical_error` explícito na Guest. Na Guest, o Astra inicial ou na nova tentativa exige `remainingMs() ≥ max(retryMinMs, 25 s)`.

**AJ-04: bloqueio corrigível na Guest.**
- Escala só quando `retryReason(outcome)` (função existente) não é nulo, ou seja: `structural_block`, `semantic_block` ou `parse_*`.
- Nunca escalam: credencial (D9), `guard`/vazamento, escopo, autoridade ou pressão por credencial (tripwire da Fase 47), recusa de segurança, custo/orçamento, cancelamento e falha técnica. Esses códigos já não passam por `retryReason`, e o teste confirma cada um.
- Respeita `MAX_CORRECTIVE_RETRIES`. Só a 1ª nova tentativa troca para o Astra; as seguintes ficam nele (limite 1+1).
- Exige orçamento (AJ-03).
- Nada a repetir: a cadeia da Guest gera, valida e só então efetiva.
- Com a chave desligada, `selectTurnModel` e o laço ficam idênticos (teste byte a byte da decisão).

**AJ-05: circuito, contagem e concorrência.**
- Conta 1 evento por chamada ao provedor (`provider.complete`), nunca por turno.
- Elegíveis para falha: os códigos da A3 (`network`, `rate_limited`, `provider_unavailable`) e o prazo da chamada estourado. Não contam: cancelamento de quem chamou, erro de pedido (400/422), autenticação, crédito, 404, resposta inválida ou truncada.
- Sucesso = `ok`. Janela móvel com os eventos dos últimos 60 s, com descarte dos mais antigos a cada registro. Taxa = falhas/total, avaliada só com 6 ou mais eventos.
- Abre com 3 falhas seguidas, ou taxa ≥ 50%. Fica aberto 30 s, depois `half_open`.
- A vaga de prova é tomada de forma síncrona no `available()`, que reserva a vaga, e tem validade de 20 s. Prova presa (timeout ou cancelamento sem desfecho) expira pela validade, e a vaga é liberada no `finally` da chamada. Cancelamento libera sem contar.
- TTL de 10 min sem eventos volta ao `closed` limpo.
- Ambos abertos: AJ-01.

**AJ-06: telemetria.**
- **Operational**: `meta.turn.route` dentro do objeto `turn` já gravado, mesclado sem apagar campos (`toMeta` acrescenta a chave; teste com meta preexistente). Conteúdo: `{ v: "c2.v1", correlationId: questionId, initial, decisions ≤ 4, breaker ≤ 4 }`, só códigos e números, sem prompt, texto, argumentos ou raciocínio, com teto de 2 KB (corta e marca `truncated`). O livro de custos já liga cada chamada ao modelo e à origem do turno.
- **Guest**: log estruturado `[guest-ai-router]` com `turnId` (= `suggestionId`, o mesmo `turn_id` do livro de custos), `attempt` (1..n), `policy: "c2.v1"`, `kind` (`inicial`/`nova_tentativa`), `model`, `reasonCodes` e `score`. O livro de custos tem `turn_id` e modelo por chamada, com retenção permanente.
- **Limite honesto**: o log do Worker tem retenção curta. O modelo por chamada fica para sempre no livro de custos, mas o motivo da decisão só fica no log. Se a C.3 precisar do motivo persistido, a decisão é do titular no início da C.3 (coluna ou tabela, com migration). Não é criada agora.

**AJ-07: esforço por fornecedor** (tabela de `levels.ts`, sem mudança):

| Nível | Gemini (Flash) | Astra |
|---|---|---|
| L0 | low | low |
| L1 | low | medium |
| L2 | medium | medium |
| L3 | high | high |
| L4 | high (teto do Gemini) | max |
| auto (Guest) | não envia (o modelo dosa) | não envia |

- Todo valor da tabela pertence aos esforços aceitos pelo fornecedor (teste contra `NATIVE_EFFORTS`/`reasoningEfforts` do catálogo).
- Nível sem valor = erro de programação, porque o tipo fecha L0–L4 e nunca há tradução silenciosa.
- O rastro registra `level` pedido e `effort` enviado por chamada (`LevelTrace`).
- O mesmo nível NÃO tem a mesma semântica entre fornecedores. É capacidade desejada, e a C.3 mede.

**AJ-08: testes adicionais.** Os dois circuitos abertos; sinal forte com Astra indisponível; falta de orçamento na rota inicial e no escalonamento; repetição legítima × efetiva; dependência comprovada × sequência; bloqueio corrigível × D9/guard/autoridade na Guest; timeout e cancelamento em `half_open`; meta preexistente preservado; correlação do log com o `turn_id` do livro de custos; isolamento (circuito por fornecedor e nunca por tenant; cache de ferramenta por turno, que não atravessa turno nem usuário; rastro sem dado de outro turno); chaves desligadas = legado; e a troca de modelo não muda ferramentas, papel, autoridade nem limites (mesmo conjunto de ferramentas e mesmo `maxSteps` em qualquer rota).

## Perguntas ao GPT (revisão 1, respondidas)

1. Concorda com o retorno só na fronteira do turno na v1 (B1.4), com o contador 1+1 já pronto para quando a C.3 mostrar um caso?
2. Concorda em reaproveitar a escada de `reasoning.ts` e o léxico crítico da Guest como categorias (decisões já aprovadas), em vez de criar classificação nova?
3. Pesos e limiar iniciais (escalar com soma ≥ 4; orçamento ≥ 25 s): aceitos como ponto de partida a calibrar na C.3?
4. Guest: a telemetria só em log mais livro de custos é suficiente até a C.3?

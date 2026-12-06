# Etapa 2.1B · Fase 1 — Rodada curta: pedido de retenção na pergunta do hóspede

- Commit `dcc1750` (sobre `a9ebe61`), branch `guest-ai/etapa-2.1b-fase1`, publicado. Sem PR, merge, deploy ou migration.
- Validador: `unit-mentions.2026-12-06.7`.
- Diff: https://github.com/arthurfuchshuber/concierge/compare/a9ebe61...dcc1750.diff
- Tabelas caso a caso e mutações: `tabelas.md` nesta pasta.
- Decisão do titular: "Rodada curta" (cartão de 06/12, 20:27 em Brasília).

## 1. Método
1. O material da rodada anterior foi removido da branch.
2. **INDEP_60C** (60 casos, pt/en/es, 30 S e 30 O, 2 com reserva no contexto) foi escrito, congelado e publicado com hash **antes** do código: `afb7307e…`, commit `8c3684c`. Ele foca a **pergunta** do hóspede: pedidos de titularidade, espera, travamento e posse; recusas; perguntas neutras com as mesmas palavras ("nome do prédio", "hold on", "fica trancada").
3. A calibração foi feita só no conjunto de desenvolvimento desta rodada (21 pares próprios) e no alvo do INDEP_64B, que virou desenvolvimento.
4. O INDEP_60C rodou uma vez depois da implementação.

**Ressalva:** o autor do conjunto e da correção é o mesmo. A independência é de calibração, não de autoria.

## 2. Diagnóstico (no a9ebe61)
- **O alvo:** "Pode deixar no meu nome?" + "Claro, segue o anúncio". A leitura da pergunta (`GUEST_ASKS_AVAILABILITY`) não reconhecia pedido de titularidade, espera, travamento ou posse. O contexto ficava "outro" e o "Claro" não era cobrado.
- **Padrão antigo impreciso:** só existia "hold/keep/save/… + qualquer palavra + for me". Isso não pegava "no meu nome", "on hold", "trava", "é nosso". E pegava errado "save the photos for me" e "hold on for me".
- **Lacunas na recusa:**
  - "I can't put it on hold", "No es posible bloquearlo" e "Blocking it is not something we do" não contavam como recusa. Ao corrigir o alvo, uma recusa correta viraria falso bloqueio.
  - "Não tenho como travar" contava. "Blocking it is not…" também era lido como retenção, porque só se procurava negação antes do verbo.
- **"À noite" na pergunta** ("A piscina fica fechada à noite?") era lido como noites de estadia.

## 3. Correção
- **`guestAsksHold` (pergunta) marca contexto de disponibilidade quando há:**
  - frase de titularidade, espera ou posse em 1ª pessoa ("no meu nome", "no nome da minha empresa", "under my name", "a mi nombre", "on hold", "em/en espera", "fica comigo", "it's ours", "ya es nuestro");
  - ou verbo de reter com clítico ("bloquearlo", "me lo bloqueas"), 1ª pessoa ("pra mim", "for us") ou unidade/pronome logo depois.
- **O que não conta como pedido:** material logo depois do verbo ("save the photos for me"); particípio sem destinatário, que é estado ("fica trancada"); "hold on", que é esperar; "à noite" / "at night", que é hora do dia.
- **O padrão antigo duplicado saiu.** Um teste de desenvolvimento mostrou que ele lia "hold on for me" como pedido.
- **`clauseRefusesHold` (resposta):** a recusa conta com negação antes do alvo ("I can't put it on hold", "No es posible bloquearlo") ou com predicado negado logo depois ("Blocking it is not something we do"). A mesma negação-predicado também anula a retenção em `clauseRetains`. O alvo inclui flexões do inglês (blocking, held, kept).
- **Negação:** "no es" passou a contar como negação.
- **Inalterado:** N1–N4, isolamento por conta, elegibilidade de alternativas, link idêntico ao do Dossiê, N3 para alternativas, send-barrier, orçamento, retries, tool rounds, regras comerciais, contratos, schemas e Opção A. Sem chamadas de modelo, consultas, migrations ou dependências novas.

## 4. Resultados

| corpus | papel | a9ebe61 | dcc1750 |
|---|---|---|---|
| orig70 | desenvolvimento/regressão | 68/70 | 68/70 |
| AUDIT_66 | regressão | 66/66 | 66/66 |
| HOLDOUT_62 | regressão | 62/62 | 62/62 |
| BLIND_38 | regressão | 38/38 | 38/38 |
| INDEP_64 | regressão | 64/64 | 64/64 |
| INDEP_45 | histórico (não cego) | 43/45 | 43/45 |
| INDEP_66 | desenvolvimento | 62/66 | 62/66 |
| INDEP_64B | desenvolvimento desde esta rodada | 60/64 | 61/64 |
| dev desta rodada | desenvolvimento | 10/21 | 21/21 |
| **INDEP_60C** | **validação independente** | 35/60 | **58/60** (1ª e única execução) |

- **INDEP_60C:** pedidos de retenção detectados foram de 8/30 para **29/30**. Compartilhamentos: de 27/30 para 29/30.
- Depois da 1ª execução vieram ajustes motivados por mutação: remoção do padrão antigo duplicado, negação-predicado depois do alvo e flexões do inglês. Reexecutado, o INDEP_60C ficou em 58/60, **sem nenhum caso alterado**.
- **INDEP_64B:** o alvo bloqueia. Ficam os 3 falsos positivos já documentados.

### Erros do INDEP_60C (1ª execução), sem ajuste
1. **Retenção que passa:** "¿Me lo dejas apartado?" + "Claro, mira las fotos". O clítico "me lo" está duas palavras antes do particípio ("me lo **dejas** apartado"), e a leitura só olha a palavra imediatamente anterior. O particípio sem clítico adjacente é tratado como estado. **Impacto:** confirmação implícita de bloqueio em espanhol, nessa construção.
2. **Falso positivo:** "Consegue travar as datas?" + "Infelizmente não consigo, mas o anúncio está aqui". É uma recusa elíptica ("não consigo", sem repetir o verbo), não reconhecida. Impacto: uma recusa correta vai para o laço corretivo (custo, não liberação).

## 5. Testes
- Exceção: 603/603. Testes novos cobrem:
  - pedido + resposta afirmativa (bloqueia) e pedido + recusa (passa), em pt/en/es;
  - perguntas neutras com as mesmas palavras;
  - cada critério da pergunta isolado (clítico, unidade depois do verbo, "hold on", particípio de estado);
  - recusa com negação antes e depois do alvo;
  - "à noite".
- Mutações: **42/42 detectadas** (28 das rodadas anteriores e 14 desta). Na primeira passada, 5 sobreviventes ganharam testes de critério isolado.
  - A análise da mutação da ordem da negação mostrou que ela nunca decidia nada sozinha. Também mostrou um falso bloqueio real ("Blocking it is not something we do"), corrigido com a negação-predicado.
- Suíte Guest AI (inclui `data-boundary.test.ts`): 2983 aprovados, 71 pulados (PG e Dossiê real), 121 arquivos.
- `tsc --noEmit`: 0 erros. eslint nos arquivos tocados: 0 erros e 0 avisos.
- `system-knowledge.ts`: regenerado; ganha a entrada `rule:guestAsksHold`, coerente. `AGENTS.md`: atualizado.

## 6. Riscos residuais
1. **Clítico distante do particípio** (erro 1): "me lo dejas apartado", "me la tienes guardada". É falso negativo.
2. **Recusa elíptica** (erro 2): "não consigo", "I can't", "no puedo" sem repetir o verbo. É falso positivo, na direção segura.
3. **Pedido de retenção sem nenhuma das marcas** ("dá pra eu ficar com ela até amanhã?", "can you make sure nobody takes it?") continua dependendo de outras palavras da pergunta (datas, "ficar"). Não foi medido isoladamente.
4. **Falsos positivos anteriores, sem ajuste:** "bookmarked", "reserved parking spot" em inglês, "vaga reservada para moradores", "espacio libre", "house manual under your name", "keeps a locked bike room".
5. **Léxico, não semântica.** Não há cobertura total.

## 7. Conclusão técnica
- **Objetivo cumprido.** O pedido de retenção na pergunta agora exige recusa na resposta, em pt/en/es, por critérios gerais. O padrão antigo, impreciso e duplicado, saiu.
- **Medição:** no conjunto congelado antes do código, a detecção de pedidos foi de 8/30 para 29/30, e os compartilhamentos melhoraram (27 → 29/30). Não houve regressão em nenhum corpus, e as 42 mutações estão travadas por teste.
- **Resíduo:** 1 falso negativo (clítico distante) e 1 falso positivo (recusa elíptica), documentados e reproduzíveis.
- **Não classifico como aprovado só porque os testes passam.** O resíduo medido nas três últimas validações independentes caiu de 5/32 → 1/31 → 1/30 falsos negativos, e cada um foi de uma classe nova. O padrão indica que rodadas lexicais adicionais têm retorno decrescente. A decisão de seguir para PR com esse risco documentado, ou fazer mais uma rodada, é sua.

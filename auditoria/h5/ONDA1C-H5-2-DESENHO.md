# H5.2 Onda 1, PR 1C — renovação das URLs assinadas das capas (desenho e oráculo, sem código) — rev 3

Base: main após PR 494 (1B). Sem migration, sem leitor ligado, sem produção.

## 1. Fatos do código (conferidos na main)

- `imageCacheTiming` (resolvedor) só devolve `staleTime` e `gcTime`; nada agenda a renovação.
- O QueryClient global tem `refetchOnWindowFocus: false`, `staleTime` 30 s e `gcTime` 7 dias.
- Há cache PERSISTENTE (`PersistQueryClientProvider`, localStorage, `maxAge` 7 dias): toda consulta com `status = success` é gravada, por usuário e conta. Com internet nada do servidor é restaurado; sem internet a última visão volta.
- Consequência: uma URL assinada que viaje dentro do resultado de um leitor seria gravada no aparelho por até 7 dias. Isso fere a regra "nenhuma URL assinada é persistida" e daria, sem internet, uma imagem vencida.

## 2. Decisão de desenho (atende "separar cache de dados do imóvel do ciclo de vida da URL")

A capa NÃO viaja dentro do resultado dos leitores de dados. Ela tem consulta própria:

1. Servidor: `getPropertyCovers({ propertyIds })` (sessão, audiência `team`): lote de até 50 ids; para cada id autoriza pelo resolvedor central e resolve a capa de `hero_image_url` com `safeCovers` (prazo 2 s, validação estrutural). Devolve `[{ propertyId, cover: ResolvedImage | null }]`. Recebe só ids; a referência vem do banco.
2. Cliente: `usePropertyCovers(propertyIds)`: chave `["property-covers", userId, accountId, <ids ordenados>]`.
   - `staleTime`/`gcTime` = menor `imageCacheTiming` entre os itens com `expiresAt`.
   - A renovação é feita SÓ pelo agendador explícito da seção 8 (nenhum `refetchInterval`, nenhum `refetchOnWindowFocus`); a função pura `nextRenewalDelayMs(data, now)` apenas calcula o próximo vencimento.
   - `shouldDehydrateQuery` exclui a chave `property-covers`: nunca vai ao localStorage.
   - Troca de usuário ou conta muda a chave; no logout `removeQueries(["property-covers"])`.
3. Descarte: uma única regra para logout e para QUALQUER troca de userId ou accountId (seção 8). 4. Guarda de exibição `usableCover(image, now)`: devolve `null` se `expiresAt` já passou (ou falta margem zero); a tela nunca mostra URL vencida como válida; falha ou vencida = marcador de lugar, sem URL crua.

## 3. Função pura e política

- `nextRenewalDelayMs(images, now)`: `T = min(Date.parse(expiresAt)) − now − 60 000`; `T ≤ 0` → 0 (renovar já); sem nenhuma `expiresAt` (só externas) → `false` (não agenda; nunca inventa TTL); `expiresAt` inválido → 0 com teto de tentativas.
- Falha temporária: ver máquina de tentativas da seção 8 (a consulta usa `retry: false`; o agendador é o dono das tentativas); durante a falha a capa vencida some (marcador de lugar).
- Concorrência: o react-query deduplica a mesma chave; duas telas com os mesmos ids = 1 chamada ao servidor.

## 4. Oráculo (relógio simulado, sem espera real)

| Id | Cenário | Esperado |
|---|---|---|
| R1 | TTL 900 s; agora = emissão + 13:00 / 13:59 | sem renovação; mesma URL |
| R2 | agora = emissão + 14:00 (900 − 60 s) | `nextRenewalDelayMs` = 0; refetch EFETIVO (contador do servidor sobe de 1 para 2) |
| R3 | 14:01 e 15:00 | URL antiga nunca devolvida por `usableCover` depois de 15:00; antes disso só se ainda na validade |
| R4 | 16:00 sem renovação possível | `usableCover` = null (marcador de lugar) |
| R5 | falha de renovação | sem URL crua; capa vencida some; nova tentativa ≥ 30 s depois; sem tempestade (N chamadas ≤ limite no período) |
| R6 | 2 componentes, mesmos ids | 1 chamada ao servidor; renovação também 1 |
| R7 | aba em segundo plano 20 min e volta | no retorno reavalia o relógio e renova antes de exibir |
| R8 | troca de usuário e de conta | chave nova; dados do usuário anterior descartados; nada reaproveitado |
| R9 | logout | `property-covers` removida do cache e do localStorage |
| R10 | persistência | `shouldDehydrateQuery` = falso para a chave; localStorage sem URL assinada |
| R11 | só capas externas | sem agendamento (false); nenhum TTL inventado |
| R12 | `expiresAt` inválido/ausente em item `signed` | tratado como vencido (renova já, com teto de tentativas) |
| R13 | 2 imóveis, vencimentos diferentes | agenda pelo MENOR vencimento; ao renovar, o lote todo é relido |
| R14 | pedido com até 50 ids processa; com mais de 50 | erro de validação, nada é processado; o cliente divide em lotes de até 50; falha de um lote = erro explícito daquele lote, nunca ausência de capa nem falta de autorização |
| R15 | autorização por item | imóvel sem acesso = null; não vaza para os demais |

Mutantes previstos (mínimo): margem 60 s → 0 e → 120 s; `>` por `>=` na fronteira; agendar por `max` em vez de `min`; sem `usableCover`; manter a URL antiga na falha; chave sem userId; sem exclusão do dehydrate; sem teto de tentativas; sem dedup; ignorar `visibilitychange`.

## 5. Limites

- Só fundação: servidor `getPropertyCovers`, hook, função pura, exclusão do dehydrate. Nenhuma tela passa a usar; os leitores 1D a 1K ligam um por vez.
- Sem migration; sem backfill; imagens externas e rotas Google inalteradas.
- Continuidade operacional: a capa nunca bloqueia limpeza, checklist, reserva ou credenciais (consulta separada, prazo 2 s, falha = marcador de lugar).
- Não verificado até a homologação: uso real em cada tela com cada perfil e em aparelho com aba suspensa.

## 6. Pergunta ao GPT

Aprovar este desenho (capa em consulta própria, não persistida, em vez de embutida nos leitores)? Isso muda o desenho da Onda 1 rev 1, em que cada leitor devolvia a capa resolvida; os leitores passam a só informar os ids que a tela mostra.

## 7. Revisão 2 (ajustes obrigatórios do parecer do GPT de 17/12)

- **A. Renovação em prazo zero (R2).** `refetchInterval: 0` desativa o temporizador; por isso a renovação NÃO depende de `refetchInterval`. Mecanismo explícito: um agendador por consulta (`setTimeout` único, recalculado a cada resposta) que, no vencimento menos 60 s, chama `queryClient.refetchQueries({ queryKey })`; delay 0 chama na hora. Nada de polling de 1 ms. O teste prova pelo CONTADOR DO SERVIDOR (1 para 2) com relógio simulado, não pelo valor de `nextRenewalDelayMs`.
- **B. Aba suspensa (R7).** Sequência testada: aba suspensa, URL vence na suspensão, aba volta (`visibilitychange` e `online`), `usableCover` já devolve null (nenhuma capa vencida é exibida), o servidor recebe nova consulta, a nova capa só é exibida depois de validada por `sanitizeCover`.
- **C. Troca de identidade (R8).** Chave com userId e accountId, MAIS cancelamento e `removeQueries(["property-covers"])` das chaves antigas na troca de usuário ou conta. O teste verifica isolamento (a nova identidade não lê nada da antiga) e descarte (consultas antigas não existem mais no cache em memória).
- **D. Limite de 50 ids (R14).** Contrato único: o servidor RECUSA o pedido com mais de 50 ids (erro de validação, nada é processado). O cliente divide em lotes de até 50. Nunca truncamento silencioso, nem item excedente tratado como "sem capa" ou "sem autorização".
- **E. Máquina de tentativas (R5, R12).** Estados: `ok` (agenda pelo menor vencimento); `vencida_ou_invalida` (tentativa imediata); `falha` (a capa vencida some; próxima tentativa só após 30 s); teto de 5 tentativas seguidas, depois para até `visibilitychange`, `online` ou nova montagem; `expiresAt` ausente ou ilegível em item assinado nunca significa validade indefinida (tratado como vencido).
- **Regra explícita registrada:** dados do imóvel seguem o ciclo de cache de dados; URLs assinadas têm ciclo de vida próprio, exclusivamente em memória, sem persistência local. Esta fundação atende as telas operacionais; não cria autorização nem capacidade nova para a Guest AI (separação G e O).
- **Mutantes:** os 10 previstos mais os do mecanismo (sem agendador, refetchInterval 0 no lugar do agendador, sem removeQueries na troca de identidade, truncar em 50 em vez de recusar, sem teto de tentativas, sem intervalo mínimo de 30 s); sem inflar o número artificialmente.
- **Cartão ao titular (recomendação do GPT):** só a direção arquitetural e a revisão da Onda 1 rev 1 (leitores informam ids; consulta própria, não persistida, resolve e renova as capas). A autorização de implementação do PR 1C fica para depois do GOV-1 do desenho rev 2.

## 8. Revisão 3 (consolida as seções 2, 3, 4 e 7 conforme o GOV-1 do desenho rev 2)

Esta seção PREVALECE sobre qualquer texto anterior em contrário.

**C1.** `refetchInterval` e `refetchOnWindowFocus` não existem neste desenho. A função pura calcula o próximo vencimento; o agendador explícito é o único que programa e dispara a consulta.

**C2.** R14 único: até 50 ids processa normalmente; mais de 50 = erro de validação, nada processado; o cliente divide em lotes de até 50; falha de um lote é erro explícito daquele lote.

**C3.** Regra única de descarte (logout e qualquer troca de userId ou accountId): cancelar consultas antigas; remover do cache em memória as consultas da identidade anterior; impedir que resposta atrasada de consulta antiga seja gravada ou exibida para a identidade atual.

**C4.** Máquina de tentativas (a consulta usa `retry: false`; o retry global de 3 tentativas NÃO vale aqui, para não haver dois contadores):
- 5 tentativas no TOTAL por ciclo, contando a inicial; contador único compartilhado por agendador, `visibilitychange` e `online`.
- 1ª tentativa imediata quando vencida ou `expiresAt` inválido; após qualquer falha, intervalo mínimo de 30 s entre TODAS as tentativas seguintes.
- Ao atingir o teto o ciclo para; um evento de retomada (`visibilitychange` visível ou `online`) ou nova montagem reinicia o contador UMA vez, e ainda respeita os 30 s desde a última tentativa.
- Sucesso zera o contador. Falha nunca mantém URL vencida em exibição.

**C5.** Agendador (um por consulta): `setTimeout` único; cancelar o anterior antes de agendar o próximo; recalcular o vencimento depois de cada resposta bem-sucedida; cancelar quando a consulta fica sem observadores ou a identidade muda; um temporizador antigo nunca dispara consulta com identidade nova; disparos simultâneos de temporizador, `visibilitychange` e `online` são deduplicados (uma consulta em voo por chave).

**C6.** Validação antes da exibição: a resposta só é exibida depois de `sanitizeCover`; item assinado com `expiresAt` ausente ou inválido = vencido; resposta inválida não recupera nem exibe a URL anterior; falha, vencimento ou resposta inválida = marcador de lugar, nunca URL crua.

**Oráculo complementar (R16 a R20):**
| Id | Cenário | Esperado |
|---|---|---|
| R16 | agendar de novo, desmontar a consulta, trocar identidade | temporizador anterior cancelado; nenhum disparo depois |
| R17 | temporizador, `visibilitychange` e `online` ao mesmo tempo | 1 consulta ao servidor |
| R18 | retry interno desligado; agendador e eventos de retomada | um único contador; teto 5 total; 30 s entre tentativas; reinício por retomada 1 vez |
| R19 | resposta atrasada de consulta antiga após troca de identidade | não substitui nem aparece para a identidade atual |
| R20 | resposta estruturalmente inválida ou `expiresAt` inválido | nunca exibida como capa válida; marcador de lugar |

Mutantes adicionais: retry global ligado junto com o agendador (dois contadores); sem dedup de disparos simultâneos; temporizador não cancelado na troca de identidade; resposta atrasada aceita; exibir antes de `sanitizeCover`.

## 9. Revisão 4 (precisão pedida no GOV-1 da rev 3, sobre o reinício do contador)

- O contador de tentativas e o instante da última tentativa vivem em um registro por chave FORA do componente (mesmo ciclo de vida da consulta em memória); desmontar e montar de novo não os zera.
- Depois de atingir o teto (5 no total), o contador é reiniciado no MÁXIMO UMA vez por ciclo de retomada. Um ciclo de retomada começa no primeiro evento de retomada (`visibilitychange` visível ou `online`) ou na primeira montagem depois do teto e termina no próximo sucesso ou quando o teto é atingido de novo. Eventos repetidos dentro do mesmo ciclo NÃO reiniciam outra vez; remontagens sucessivas também não.
- Os 30 s desde a última tentativa continuam obrigatórios, qualquer que seja a origem do disparo.
- Oráculo R21: depois do teto, 10 eventos `online`/`visibilitychange` e 10 desmontagens e montagens seguidas geram no máximo 1 reinício e no máximo 5 novas tentativas, todas com 30 s entre si.
- Mutantes adicionais: contador guardado no componente (zera na remontagem); reinício a cada evento; sem os 30 s na retomada.

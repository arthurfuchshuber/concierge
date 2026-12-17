# H5.2 Onda 1, PR 1C — renovação das URLs assinadas das capas (desenho e oráculo, sem código) — rev 2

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
   - `refetchInterval(query)` = função pura `nextRenewalDelayMs(data, now)`; `refetchOnWindowFocus(query)` = verdadeiro se qualquer capa já está na margem de renovação ou vencida (a opção global `false` não vale para esta consulta); também reavalia em `visibilitychange`/`online`.
   - `shouldDehydrateQuery` exclui a chave `property-covers`: nunca vai ao localStorage.
   - Troca de usuário ou conta muda a chave; no logout `removeQueries(["property-covers"])`.
3. Guarda de exibição `usableCover(image, now)`: devolve `null` se `expiresAt` já passou (ou falta margem zero); a tela nunca mostra URL vencida como válida; falha ou vencida = marcador de lugar, sem URL crua.

## 3. Função pura e política

- `nextRenewalDelayMs(images, now)`: `T = min(Date.parse(expiresAt)) − now − 60 000`; `T ≤ 0` → 0 (renovar já); sem nenhuma `expiresAt` (só externas) → `false` (não agenda; nunca inventa TTL); `expiresAt` inválido → 0 com teto de tentativas.
- Falha temporária: o `retry` global (até 3 com espera crescente) vale; depois da falha o intervalo de nova tentativa é no mínimo 30 s (sem laço agressivo); durante a falha a capa vencida some (marcador de lugar).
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
| R14 | lote > 50 ids | servidor recusa o excesso (itens além do teto = null), sem erro geral |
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

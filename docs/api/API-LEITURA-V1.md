# ConciergeIA — API do ConciergeIA v1

API para outros sistemas consultarem e, quando o titular permitir, alterarem os dados de uma conta do
ConciergeIA. Cada chave lê e altera apenas o que o titular da conta marcou ao criá-la (permissões e imóveis),
sempre dentro da própria conta. Sem uma permissão de escrita, a chave só lê.

## Endereço

```
https://conciergeia.app/api/public/v1
```

## Autenticação

Toda chamada leva a chave no cabeçalho `Authorization`:

```bash
curl -H "Authorization: Bearer cia_live_SUA_CHAVE" \
  "https://conciergeia.app/api/public/v1/properties"
```

Também é aceito o cabeçalho `X-API-Key: cia_live_SUA_CHAVE`. A chave tem 73 caracteres (`cia_live_` + 64);
o começo mostrado na lista de chaves do painel (`cia_live_a1b2c3…`) não é a chave.

A chave é criada em **Integrações › API do ConciergeIA › Nova Chave** e aparece uma única vez. Qualquer pessoa da
equipe da conta pode criar chaves (menos prestadores de serviço). A chave criada por alguém da equipe vale, a cada
chamada, só pelo que essa pessoa pode ver e fazer na conta naquele momento, nos imóveis que ela atende: se o acesso
dela mudar, a chave muda junto; se ela sair da equipe, a chave passa a responder `401`. `GET /capabilities` mostra
o que a chave pode agora.
Use a chave apenas em servidores; nunca em páginas ou aplicativos abertos ao público.

## Permissões

| Permissão | Libera |
| --- | --- |
| qualquer chave | `GET /capabilities`, `GET /actions` (a lista); `POST /actions/{ação}` exige as permissões da própria ação |
| `properties:read` | `GET /properties`, `GET /properties/{id}/fields`, `GET /owners` |
| `calendar:read` | `GET /calendar`, `GET /blocks` |
| `reservations:read` | `GET /reservations`, `GET /reservations/{id}`, `GET /operations/board` (esta também pede `finance:read`) |
| `cleanings:read` | `GET /cleanings`, `GET /providers` |
| `tasks:read` | `GET /tasks` |
| `banks:read` | `GET /banks`, `GET /banks/transactions` |
| `finance:read` | Valores em reservas (inclusive o repasse), limpezas, pendências, imóveis, prestadores e campos do imóvel (sem ela, nenhum valor é devolvido); `GET /finance/owners`, `GET /finance/entries`, `GET /payouts/summary`, `GET /statement`, `GET /statement/summary` |
| `documents:read` | `GET /documents`, `GET /documents/{id}` |
| `contracts:read` | `GET /contracts`, `GET /contracts/{id}` |
| `stakeholders:read` | `GET /stakeholders`, `GET /stakeholders/{id}` |
| `chat:read` | `GET /conversations`, `GET /conversations/{id}/messages` |
| `integrations:read` | `GET /integrations` |
| `access:read` | `GET /properties/{id}/access` |
| `activity:read` | `GET /activity`, `GET /activity/summary` (registro detalhado e resumo de uso dos operadores da conta) |
| `calendar:write` | `POST /blocks`, `PATCH /blocks/{id}`, `DELETE /blocks/{id}` |
| `reservations:write` | `POST /reservations/{id}/checkin`, `POST /reservations/{id}/checkout` |
| `cleanings:write` | `POST /cleanings`, `POST /cleanings/complete`, `POST /cleanings/assign` |
| `tasks:write` | `POST /tasks`, `PATCH /tasks/{id}` |
| `properties:write` | `PATCH`, `POST` e `DELETE /properties/{id}/fields` |
| `finance:write` | Alterar valores: gasto de uma pendência, valor da limpeza do imóvel, taxas e preços do anúncio, valor informado numa limpeza manual; `POST /cleanings/price`; `POST /finance/entries`, `PATCH` e `DELETE /finance/entries/{id}`; `POST /statement/import` (sem ela, valores nunca mudam); ações do Asaas (cobrar, cancelar cobrança, pagar por Pix) e do BTG Pactual (cobrar, prorrogar, cancelar, devolver Pix, pagar) |
| `documents:write` | `POST /documents`, `DELETE /documents/{id}` |
| `contracts:write` | `POST /contracts/sync` e ações de Contratos (enviar, cancelar, reenviar o link, mudar o prazo) |
| `stakeholders:write` | `POST /stakeholders`, `PATCH /stakeholders/{id}` |
| `chat:write` | `POST /conversations/{id}/messages` |
| `access:write` | `PATCH`, `POST` e `DELETE /properties/{id}/access` |
| `records:read` / `records:write` | Ações de Registros |
| `guests:read` / `guests:write` | Ações de Hóspedes |
| `team:read` / `team:write` | Ações de Equipe |
| `account:read` / `account:write` | Ações de Empresa e Assinatura |
| `fiscal:read` / `fiscal:write` | Ações de Notas Fiscais |
| `banks:write` | Ações de Bancos (atualizar e desconectar) |
| `integrations:write` | Ações de Integrações (importar e vincular anúncios do Airbnb, modo de operação, anúncios gêmeos, ClickSign) |
| `ai:read` / `ai:write` | Ações de Inteligência Artificial (IA por anúncio, quem assina, aprendizados, situações regionais, decisões pendentes, instruir a IA) |
| `records:write` ou `chat:write` | `POST /files` (a permissão é a do destino do arquivo) |

Toda alteração segue as mesmas regras das telas do ConciergeIA e fica registrada com a chave que a fez.

A chave também pode ser limitada a imóveis específicos. O filtro `property_id` com um imóvel fora da
chave responde `403`.

## O que nunca é devolvido

Sem a permissão própria, nunca saem: senhas e códigos de porta, portão e Wi-Fi e instruções de acesso (só com
`access:read`, em `/properties/{id}/access`), mensagens das conversas (só com `chat:read`) e documento e contato de
proprietários e prestadores (só com `stakeholders:read`). Em nenhuma permissão saem: telefone, e-mail, documento e
sobrenome do hóspede nas reservas, chaves e tokens das integrações. Dos bancos, nunca saem o documento, o titular
nem o número inteiro da conta.

## Rotas

### GET /properties
Filtros: `property_id`.

```json
{ "data": [ { "id": "…", "name": "Studio 101", "city": "Foz do Iguaçu", "state": "PR", "country": "BR",
  "checkin_time": "15:00", "checkout_time": "11:00", "max_guests": 4, "bedrooms": 1, "beds": 2,
  "bathrooms": 1, "active": true, "host_label": "Anfitrião Sigma", "cohost_label": null,
  "updated_at": "2026-12-17T12:00:00+00:00",
  "owner_id": "…", "owner_label": "Ana Imóveis", "provider_id": "…", "provider_label": "Maria Limpeza",
  "cleaning_price_normal": 150, "cleaning_price_full": 300, "guest_cleaning_fee": 160,
  "listings": [ { "id": "123", "title": "Studio 101", "is_twin": false, "rating": 4.95 },
                { "id": "456", "title": "Studio 101 Centro", "is_twin": true, "rating": 4.8 } ] } ] }
```

`listings` (26/12/2026): os anúncios do imóvel, cada um com a própria nota no Airbnb (`rating` nulo = sem nota lida). `listings` nulo = não pôde ser lido agora.

| Campo (desde 18/12/2026) | O que é |
| --- | --- |
| `owner_id`, `owner_label` | Proprietário cadastrado do imóvel (o mesmo `id` de `GET /owners`) e o nome dele (nome fantasia, senão o nome). Documento, telefone, banco e Pix nunca saem. `null` sem proprietário vinculado. |
| `provider_id`, `provider_label` | Prestador de limpeza vinculado ao imóvel (o mesmo `id` de `GET /providers`). Havendo mais de um, vale o vínculo mais antigo, como no painel. `null` sem prestador. |
| `cleaning_price_normal`, `cleaning_price_full` | Valor em reais da limpeza normal e da completa cadastrado no imóvel (o que é pago ao prestador). Só com `finance:read`; sem ela, ou sem valor cadastrado, vem `null`. |
| `guest_cleaning_fee` | Taxa de limpeza cobrada do hóspede no anúncio do Airbnb, em reais. Só com `finance:read`; `null` sem anúncio ou sem a taxa. |

`host_label` é o nome da conta do Airbnb conectada ao anúncio (o perfil do anfitrião, como chega pela Channex).
`cohost_label` é o nome do coanfitrião quando o sistema tem esse nome guardado; a Channex hoje informa só o valor
do repasse do coanfitrião, não o nome, então costuma vir `null`. Nenhum dos dois traz e-mail, telefone ou documento.

### GET /owners
Permissão `properties:read`. Proprietários cadastrados na conta e os imóveis vinculados a cada um. Chave restrita a
imóveis lista só os proprietários desses imóveis, e em `properties` só os imóveis permitidos. Proprietário sem imóvel
vinculado (só em chave sem restrição) vem com `properties: []`.

```json
{ "data": [ { "id": "…", "name": "Ana Imóveis", "properties": [ { "id": "…", "name": "Studio 101" } ] } ] }
```

### GET /calendar
Filtros: `start`, `end` (AAAA-MM-DD; padrão hoje + 30 dias; máximo 366 dias), `property_id`.
`end` de cada período é o dia da saída (a noite desse dia está livre). `type`: `reserved` ou `blocked`.

```json
{ "range": { "start": "2026-12-01", "end": "2026-12-31" },
  "data": [ { "property_id": "…", "periods": [ { "start": "2026-12-10", "end": "2026-12-13", "type": "reserved" } ] } ] }
```

### GET /reservations
Filtros: `status` (`confirmed` padrão, `cancelled`, `all`), `from`, `to` (estadias que tocam o período),
`limit` (1 a 100, padrão 50), `offset`, `property_id`.

```json
{ "data": [ { "id": "…", "property_id": "…", "code": "HMABC12345", "channel": "Airbnb", "status": "confirmed",
  "checkin_date": "2026-12-10", "checkout_date": "2026-12-13", "nights": 3,
  "guests": { "adults": 2, "children": 1, "infants": 0, "total": 3 }, "guest_first_name": "Maria",
  "created_at": "…", "updated_at": "…",
  "financial": { "currency": "BRL", "total_amount": 900, "net_payout_total": 700, "cleaning_fee": 120, "channel_commission": 80,
    "payout": { "destination_type": "unknown", "destination_label": null, "company_amount": null, "owner_amount": null,
      "company_percent": null, "expected_date": null, "status": "paid",
      "recipients": [
        { "role": "host", "label": "Anfitrião Sigma", "amount": 496.44, "percent": 70.92, "destination_label": null, "estimated": false },
        { "role": "cohost", "label": null, "amount": 203.56, "percent": 29.08, "destination_label": null, "estimated": false } ],
      "split_source": "platform", "estimate_basis": null,
      "amounts_reconciled": true } } } ],
  "pagination": { "limit": 50, "offset": 0, "has_more": false } }
```

`financial` só aparece com `finance:read`. `net_payout_total` é o repasse líquido total (anfitrião + coanfitrião).

`payout` mostra para onde vai o repasse com o que a Channex já entregou ao sistema. Quando a divisão entre anfitrião e
coanfitrião ainda não chegou, ela vem ESTIMADA, sempre marcada (`estimated: true` e `split_source: "estimate"`):

| Campo | O que é |
| --- | --- |
| `destination_type` | `company`, `owner`, `split` ou `unknown`. A Channex não informa o destino bancário nem a divisão entre empresa e proprietário, então hoje vem sempre `unknown`. |
| `destination_label` | Banco e últimos 4 dígitos, ou um rótulo interno. Nunca o número completo da conta, documento, titular completo ou chave Pix. Hoje `null` (sem dado na Channex). |
| `company_amount`, `owner_amount`, `company_percent` | Divisão entre empresa e proprietário. Quando conhecida, `company_amount` + `owner_amount` = `net_payout_total`. Hoje `null`. |
| `expected_date` | Data prevista do repasse (AAAA-MM-DD), só quando a plataforma grava a data formal (`expected_payout_date`). O sistema nunca estima essa data. Hoje `null` (a Channex não informa). |
| `status` | `paid` quando o Airbnb já avisou o repasse com o valor pago; `scheduled` fica reservado para quando houver data prevista; nos demais casos `unknown`. |
| `recipients` | Valor a valor, quem recebe: `role` `host` (anfitrião) ou `cohost` (coanfitrião), `label` (nome do anfitrião = perfil do Airbnb do anúncio; do coanfitrião, quando o sistema tem o nome guardado, senão `null`), `amount`, `percent` e `destination_label`. O valor do coanfitrião é o que a Channex informa; o do anfitrião é o total menos o do coanfitrião (a mesma conta do painel). Quando a Channex ainda não informou o valor do coanfitrião, a lista traz a estimativa (`estimated: true`); sem estimativa, vem vazia. `estimated` diz se o valor é real (`false`) ou estimado (`true`). |
| `split_source` | De onde veio a divisão: `platform` (informada pelo Airbnb), `estimate` (estimada pelo sistema) ou `unknown` (sem divisão). |
| `estimate_basis` | Só com `split_source: "estimate"`: `rule` (regra reconhecida na última divisão real do mesmo anúncio: `somente_limpeza`, `limpeza_mais_pct`, `pct_sem_limpeza`, `pct_com_limpeza`, `proporcional`; ou `sem_registro_100_anfitriao` quando o anúncio ainda não tem nenhuma divisão real, caso em que 100% vai para o anfitrião), `percent` e `base_reservation_id`. A divisão real substitui a estimativa assim que chega. |
| `amounts_reconciled` | `true` quando a soma de `recipients[].amount` fecha com `net_payout_total`; `false` quando não fecha (aí o valor que não dá para comprovar vem `null`, sem forçar a conta); `null` sem divisão conhecida. |

### GET /reservations/{id}
Uma reserva pelo `id` da lista, em `data`, com os mesmos campos e a mesma regra de valores (`finance:read`). Bloqueio,
reserva de imóvel fora da chave ou id inexistente respondem o mesmo `404`. Só leitura: a API não cria nem edita reservas.

### GET /cleanings
Filtros: `from`, `to` (data da saída; padrão hoje + 14 dias; máximo 92 dias),
`status` (`scheduled`, `pending`, `done`, `not_performed`), `property_id`.

| `status` | Significado |
| --- | --- |
| `scheduled` | Saída ainda não confirmada |
| `pending` | Saída confirmada, aguardando limpeza |
| `done` | Limpeza concluída |
| `not_performed` | Limpeza não será realizada |

```json
{ "range": { "from": "2026-12-10", "to": "2026-12-24" },
  "data": [ { "id": "…", "property_id": "…", "reservation_id": "…", "date": "2026-12-13", "status": "done",
  "cleaning_type": "normal", "completed_at": "2026-12-13T15:00:00+00:00", "assigned_provider_name": null,
  "manual": false, "financial": { "currency": "BRL", "provider_price": 150, "provider_price_source": "cleaning" } } ] }
```

Estadias marcadas como "Não compareceu" não geram limpeza. `provider_price` é o valor pago ao prestador
(não a taxa de limpeza do anúncio) e só aparece com `finance:read`. `provider_price_source` diz de onde veio:
`cleaning` = valor gravado naquela limpeza (inclusive ajuste); `property_default` = a limpeza ainda não tem valor
gravado e vale o cadastrado no imóvel para o tipo (completa → valor da completa; normal ou ainda sem tipo → valor da
normal), desde que haja prestador atribuído à limpeza ou vinculado ao imóvel; `null` quando não há valor (sem
cadastro, sem prestador ou "Limpeza não será realizada").

### Bloqueios do calendário

Um bloqueio fecha datas de um imóvel. Só existe em contas no Modo Full; a mudança é enviada aos anúncios
do imóvel (e aos anúncios gêmeos) em seguida. Um bloqueio nunca é criado por cima de uma reserva ativa.
`end` é o dia em que o imóvel volta a ficar livre.

#### GET /blocks
Filtros: `start`, `end` (padrão hoje + 90 dias; máximo 366 dias), `property_id`.

```json
{ "range": { "start": "2026-12-17", "end": "2027-03-17" },
  "data": [ { "id": "…", "property_id": "…", "start": "2026-12-20", "end": "2026-12-22", "note": "Reforma" } ] }
```

#### POST /blocks
Corpo JSON: `property_id`, `start`, `end` e `note` (opcional, até 200 caracteres). Responde `201`.
Período que encosta ou sobrepõe outro bloqueio vira um só (`merged: true`); repetir o mesmo pedido não duplica.

```bash
curl -X POST -H "Authorization: Bearer cia_live_SUA_CHAVE" -H "Content-Type: application/json" \
  -d '{"property_id":"…","start":"2026-12-20","end":"2026-12-22","note":"Reforma"}' \
  "https://conciergeia.app/api/public/v1/blocks"
```

```json
{ "data": { "id": "…", "property_id": "…", "start": "2026-12-20", "end": "2026-12-22", "note": "Reforma", "merged": false } }
```

#### PATCH /blocks/{id}
Corpo JSON com o que muda: `start`, `end`, `note`. Responde o bloqueio como ficou.

#### DELETE /blocks/{id}
Libera as datas. Responde `{ "data": { "id": "…", "released": true } }`.

### Campos do imóvel (Dossiê)

#### GET /properties/{id}/fields
Lista os campos do Dossiê que a API pode alterar, com o valor atual. `type`: `text`, `list` (uma linha por item)
ou `parts` (campo com várias partes). Valor em dinheiro só aparece com `finance:read`. Todo campo do catálogo do
Dossiê vem na lista, mesmo vazio: sem valor gravado, a linha vem com `"value": null` (nunca é omitida). Dados de
acesso nunca entram aqui (só em `/properties/{id}/access`).

```json
{ "property_id": "…", "data": [
  { "field": "descarte_de_lixo", "label": "Descarte de lixo", "section": 4, "type": "text", "value": "Lixeira azul" },
  { "field": "horario_de_check_in", "label": "Horário de check-in", "section": 2, "type": "parts",
    "parts": [ { "id": "checkin_time", "label": "Horário de check-in: A partir das", "kind": "time", "value": "15:00" },
               { "id": "checkin_time_max", "label": "Horário de check-in: Até as", "kind": "time", "value": "22:00" } ] } ] }
```

#### PATCH /properties/{id}/fields
Altera um campo por chamada. Corpo: `field` e `value` (campos `text` e `list`) ou `parts` (só as partes que mudam).
Partes `money` são em reais e exigem `finance:write`; `duration` é em minutos (30 a 480, de 30 em 30);
`time` é `HH:MM`. Horários de check-in e check-out também são enviados ao Airbnb, e a resposta traz
`airbnb: { "sent": true|false, "errors": [] }`. Campo de acesso responde `422`.

```bash
curl -X PATCH -H "Authorization: Bearer cia_live_SUA_CHAVE" -H "Content-Type: application/json" \
  -d '{"field":"horario_de_check_in","parts":{"checkin_time":"16:00"}}' \
  "https://conciergeia.app/api/public/v1/properties/ID_DO_IMOVEL/fields"
```

### Check-in e check-out

#### POST /reservations/{id}/checkin e POST /reservations/{id}/checkout
Confirmam a entrada e a saída do hóspede (o corpo é opcional), com as mesmas travas da tela (imóvel ainda em limpeza,
estadia anterior em aberto, não comparecimento) e os mesmos avisos à equipe. Só a partir da data de entrada.
Repetir não refaz a etapa (`already_done: true`). Confirmar a saída coloca a limpeza na fila.

```json
{ "data": { "reservation_id": "…", "property_id": "…", "checkin_confirmed": true, "checkout_confirmed": false, "already_done": false, "evidence_recorded": false, "evidence": null } }
```

**Evidência (opcional, no corpo JSON).** São declarações de quem chama: o sistema registra no log de auditoria, não
verifica e não acessa o endereço informado. Não há valor padrão: o que não vier fica "não informado".

| Campo | Aceita |
|---|---|
| `method` | `manual`, `operator`, `facial`, `document`, `pin`, `sensor`, `api` |
| `confidence` | `confirmed`, `estimated`, `unverified` |
| `evidence_note` | texto de até 500 caracteres |
| `evidence_url` | endereço `https` sem usuário e senha, ou o caminho devolvido por `POST /files` (`purpose: "record"`) para o mesmo imóvel; o arquivo tem de existir |

A resposta traz `evidence_recorded` e `evidence` (com `"source": "declared_by_api_key"`). Etapa já concluída
(`already_done: true`) não recebe evidência e a original não muda.

### Limpezas: concluir e direcionar

#### GET /providers
Prestadores da conta, com os imóveis vinculados a cada um (só os que a chave enxerga) e os valores de limpeza
cadastrados no imóvel (reais; `null` sem `finance:read` ou sem valor cadastrado):

```json
{ "data": [ { "id": "…", "name": "Maria Limpeza", "status": "active",
  "properties": [ { "property_id": "…", "property_name": "Studio 101", "cleaning_price_normal": 150, "cleaning_price_full": 300 } ] } ] }
```

#### POST /cleanings/complete
Corpo: `reservation_id` (ou `cleaning_id`, o `id` de `GET /cleanings`), `cleaning_type` (`normal` padrão ou
`completa`) e `performed` (`true` padrão; `false` = limpeza não será realizada). Só vale para limpeza com a saída
já confirmada (`pending`). O valor é o cadastrado no imóvel para o tipo e vai para o prestador vinculado, como no
painel; limpeza `completa` entra aguardando aprovação. Limpeza criada manualmente é concluída pelo painel.

#### POST /cleanings/assign
Corpo: `reservation_id` ou `cleaning_id`, e `provider_id` (ou `null` para retirar). O prestador precisa ser da
conta e estar ativo.

Ambas respondem a limpeza como ficou:

```json
{ "data": { "id": "…", "reservation_id": "…", "property_id": "…", "status": "done", "cleaning_type": "normal",
  "completed_at": "…", "assigned_provider_id": null, "already_done": false } }
```

### Pendências

#### GET /tasks
Filtros: `status` (`pending` padrão, `done`, `canceled`, `all`), `limit` (1 a 200, padrão 50), `offset`,
`property_id`. Só pendências ligadas a um imóvel da chave. `financial.amount_spent` só com `finance:read`.

```json
{ "data": [ { "id": "…", "property_id": "…", "reservation_id": null, "title": "Trocar lâmpada", "description": null,
  "category": "maintenance", "priority": "medium", "status": "pending", "due_date": "2026-12-20", "completed_at": null,
  "in_cleaning_checklist": true, "resolution_note": null, "created_at": "…", "updated_at": "…" } ],
  "pagination": { "limit": 50, "offset": 0, "has_more": false } }
```

#### POST /tasks
Corpo: `property_id`, `title`, e opcionais `description`, `category` (`maintenance`, `financial`, `guest_request`,
`purchase`, `inspection`, `cleaning`, `other`), `priority` (`low`, `medium`, `high`), `due_date`,
`in_cleaning_checklist`. Responde `201` com a pendência.

#### PATCH /tasks/{id}
Corpo: `status` (`done`, `pending` ou `canceled`), e opcionais `resolution_note` e `amount_spent` (em reais; exige
`finance:write`).

### Bancos

#### GET /banks
Bancos conectados em Integrações (Open Finance, Asaas e BTG Pactual pela conexão oficial), com contas e saldos. São da conta ou da pessoa, não de um imóvel. Cada banco traz `scope`: `pj` = da empresa (Contas Bancárias PJ); `pf` = conta pessoal de QUEM CRIOU A CHAVE (Contas Bancárias PF). A chave entrega o que essa pessoa vê no sistema: os bancos da empresa (se ela tem essa permissão na conta) e as contas pessoais dela mesma. A conta pessoal de outra pessoa (do titular, de um colega) nunca sai, nem na lista nem no extrato. Quem não vê os bancos da empresa recebe só as próprias contas pessoais. Em conta corrente e poupança, `balance` é o saldo.

**Cartão de crédito: cada número tem o seu campo, e nenhum substitui o outro.** O banco só publica a fatura no fechamento e demora a detalhar as compras recentes; por isso a API nunca apresenta um número como "débito atual" sem que o banco o tenha publicado.

| Campo | O que é | Precisão |
| --- | --- | --- |
| `current_bill` (`amount`, `due_date`) | Fatura oficial publicada pelo banco, com vencimento hoje ou depois. `null` enquanto o banco não a publica. | Oficial |
| `balance` | Igual a `current_bill.amount`. **`null` quando não há fatura publicada a vencer.** Nunca traz fatura passada nem estimativa. | Oficial ou `null` |
| `last_closed_bill` (`amount`, `due_date`) | Última fatura publicada, com vencimento já passado. É histórico: não prova dívida em atraso nem pagamento. `null` quando existe `current_bill` ou o cartão não tem fatura. | Oficial, histórico |
| `open_cycle` | Soma do que o banco já lançou e ainda não faturou (abaixo). | Parcial (piso) |
| `used_credit_limit` | Limite em uso: `credit_limit` − `available_credit_limit`. É o único número que o banco atualiza na hora da compra. **Não é a fatura**: soma a fatura aberta, as parcelas dos meses seguintes e o que ainda não foi pago. `null` se o banco não informa os dois limites. | Oficial, mas é o total comprometido |
| `credit_limit`, `available_credit_limit` | Limite total e disponível, informados pelo banco. | Oficial |
| `reported_balance` | Saldo que o banco informa para o cartão pelo Open Finance. Não é a fatura e muda de sentido de banco para banco; serve só para conferência. | Sem garantia |
| `bill_status` | `published` (há `current_bill`), `historical` (só `last_closed_bill`) ou `unavailable` (cartão sem fatura). | |

Como responder "quanto devo no cartão": com `current_bill`, é o valor dela e o vencimento. Sem `current_bill`, a fatura atual **ainda não foi publicada pelo banco**: informe `open_cycle.current.posted_amount` como parcial (pode faltar compra) e `used_credit_limit` como o total comprometido no limite; `last_closed_bill` só como histórico. `current_bill_amount` e `bill_due_date` continuam saindo para quem já integrou (iguais a `current_bill.amount` e ao vencimento da fatura guardada, atual ou passada).

> Mudança de 29/12/2026: até então `balance` do cartão trazia a última fatura mesmo já vencida (ex.: R$ 6.360,58 de uma fatura de 15/12 lida em 29/12), o que levava integrações a tratá-la como débito atual. Agora, sem fatura a vencer, `balance` é `null`.

Em cartão sem fatura publicada a vencer, `open_cycle` traz o **ciclo aberto**: `partial: true` (sempre), `basis` (`cycle` = períodos contados do fechamento da última fatura; `month` = meses do calendário, quando não há fatura de base), `current` e `upcoming` (até três períodos), cada um com `until` (último dia; em `cycle` é o fechamento estimado), `posted_amount` (soma do que o banco já lançou e ainda não faturou; pagamentos de fatura ficam fora, estornos entram) e `transactions`. É um piso, não a fatura: o banco conta compras que ainda não enviou (em 29/12/2026 a soma ficou 31% abaixo do aplicativo no BTG e 53% no Mercado Pago). `null` quando não há lançamento sem fatura. Quando o banco publica a fatura, `current_bill_amount` passa a trazer o valor oficial.

```json
{ "data": [ { "id": "…", "scope": "pj", "name": "BTG Empresas", "source": "open_finance", "status": "connected", "last_synced_at": "…",
  "accounts": [ { "id": "…", "type": "checking", "name": "Conta Corrente", "number_last4": "4087", "currency": "BRL",
    "balance": 912.95, "balance_updated_at": "…" } ] } ] }
```

`status`: `connected`, `updating` ou `attention` (o banco pede nova autorização no painel). `type`: `checking`,
`savings`, `credit_card` (traz também `credit_limit` e `available_credit_limit`) ou `other`.

#### GET /banks/transactions
Filtros: `from`, `to` (padrão últimos 30 dias; máximo 366 dias), `account_id`, `limit` (1 a 200, padrão 100), `offset`.
Do mais novo para o mais antigo.

```json
{ "range": { "from": "2026-11-17", "to": "2026-12-17" },
  "data": [ { "id": "…", "account_id": "…", "date": "2026-12-16T12:00:00+00:00", "amount": -150, "direction": "debit",
    "status": "posted", "description": "PIX ENVIADO", "category": "Transfer", "currency": "BRL" } ],
  "pagination": { "limit": 100, "offset": 0, "has_more": false } }
```

### BTG Pactual Empresas (Fase 60, 23/12/2026)

Dados da conexão oficial com o banco. Documento, titular, chave Pix, quem pagou e o número inteiro da conta nunca saem.
`test: true` marca o ambiente de testes do banco, com valores fictícios: não some com os reais.

#### GET /integrations/btg/accounts
Exige `banks:read`. Contas com `branch`, `number_last4`, `balance_available`, `balance_blocked`, `balance_total` e `active`.

#### GET /integrations/btg/transactions
Exige `banks:read`. Filtros: `from`, `to` (padrão últimos 30 dias; máximo 366), `account_id` (o `id` de
`/integrations/btg/accounts`), `limit` (1 a 200, padrão 100), `offset`.

#### GET /integrations/btg/charges
Exige `finance:read`. Filtros: `status` (`pending`, `overdue`, `paid`, `partially_refunded`, `refunded`, `canceled`,
`rejected`, `failed`, `creating`, `unknown`), `property_id`, `limit` (1 a 200, padrão 50), `offset`. `fee_amount` e
`net_amount` ficam `null` quando o banco não informa a tarifa daquela cobrança.

#### GET /integrations/btg/transfers
Exige `finance:read`. Pix, TED, boletos, contas de consumo e devoluções (`type: "pix_reversal"`, com `charge_id`).
Filtros: `status` (`pending`, `scheduled`, `processing`, `confirmed`, `rejected`, `canceled`, `reverted`, `failed`,
`creating`, `unknown`), `property_id`, `limit`, `offset`. Só `confirmed` significa pago.

## A API se descreve sozinha

`GET /openapi.json` devolve a especificação OpenAPI 3.0 de todas as rotas, ações e permissões (qualquer chave válida).
Endereço que não existe sob `/api/public/v1/` responde `404` em JSON (`not_found`).

### GET /capabilities
Vale para qualquer chave. Devolve o que ESTA chave pode fazer agora: `permissions` (cada permissão e se a chave a tem), `resources` (todo endereço da API, com `allowed`, e `values_permission`/`values_allowed` quando a chamada pode mexer em valores) e `property_fields.catalog` (campos do Dossiê). Recurso, ação ou campo novo aparece aqui sem aviso prévio, e some quando deixa de existir: leia este endereço em vez de fixar a lista no seu sistema.

Os campos de cada imóvel vêm de `GET /properties/{id}/fields`, montados a cada chamada:

| `type` | Origem | Como alterar |
| --- | --- | --- |
| `text`, `list`, `parts` | Dossiê do imóvel | `value` ou `parts` |
| `listing` | Taxas e regras do anúncio no Airbnb, inclusive as que o Airbnb passa a expor sozinho (`anuncio_campo__…`, `anuncio_taxa__…`) | `value` conforme `kind` (`bool`, `int`, `money` inteiro em reais, `choice` com `options`, `text`, `list`); segue para o Airbnb na mesma chamada |
| `custom`, `faq` | Linhas criadas à mão e perguntas frequentes | `value` (texto) |

Em campo `listing`: `editable: false` = o anúncio não aceita alteração agora (pausado ou sem conexão, 422); `money: true` = mexe no que o hóspede paga e exige `finance:write`; `"dry_run": true` valida e monta o envio sem enviar nada ao Airbnb. Recusa do Airbnb responde 422 com o motivo e nada muda. Preço Básico e diárias não são campos: pertencem à ferramenta de preços.

#### POST /properties/{id}/fields
Cria uma linha no Dossiê: `label` (obrigatório), `value`, `section` (1 a 6, padrão 6), `audience` (`G` reserva ativa, `P` público, `I` equipe interna; padrão `I`). Nome que fale de senha, código, fechadura, PIN, Wi-Fi, cofre ou alarme é recusado (422).

#### DELETE /properties/{id}/fields
Corpo `{ "field": "custom:…" }`. Exclui linha criada à mão ou pergunta frequente, ou limpa um campo manual do Dossiê. Campo do anúncio não é excluído.

### Limpeza manual e valor da limpeza

#### POST /cleanings
Cria uma limpeza manual (rotina "Nova limpeza"): `property_id`, `provider_id` (de `GET /providers`), `date`, `cleaning_type` (`normal` padrão ou `completa`), `note`, `reservation_id` (opcional), `on_conflict` (`ask` padrão, `add`, `replace`). Sem `price`, vale o valor cadastrado no imóvel para o tipo (sem valor cadastrado: 422). Informar `price` (reais) ou usar `replace` exige `finance:write`. Reserva que já tem limpeza com `on_conflict: ask` responde 422. A limpeza manual é concluída por `POST /cleanings/complete` com `cleaning_id`.

#### POST /cleanings/price
`reservation_id` ou `cleaning_id`, `price` (reais), `reason` (opcional). Ajusta o valor só daquela limpeza; o valor cadastrado do imóvel não muda. Limpeza que ainda não está na fila responde 422.

### Faturamento: uma fonte só (27/12/2026)

`GET /statement/summary` e `GET /payouts/summary` leem a mesma fonte, o extrato do canal, **pelo dia do pagamento**. Já contam
canceladas com valor retido, danos, devoluções e ajustes. Os campos têm o mesmo sentido nos dois:

| Campo | O que é |
|---|---|
| `total` | O que o canal pagou pelo anúncio: `host` + `cohost`. |
| `host` / `cohost` | Parte do anfitrião e parte do coanfitrião. |
| `gross` / `channel_fee` | Valor antes da comissão, e a comissão do canal. `gross` = `total` + `channel_fee`. |
| `cleaning_fee` | Taxa de limpeza, já incluída no `total`. |
| `extras` | Parte do `total` que não é a reserva: danos, devoluções, ajustes e taxas. |
| `to_confirm` | Parte do `total` que ainda é só aviso de pagamento, sem o arquivo do canal. |
| `scheduled` | Reservas confirmadas que o canal **ainda não pagou**, pelo check-in. Fora do `total`: nunca some. |
| `unrecorded` | Reservas confirmadas com check-in há mais de 7 dias e nenhuma linha no extrato: falta importar o arquivo do canal. Não são recebidas nem a receber. Fora do `total`. |
| `host_unknown` | Quantas reservas pagas só têm a cota do coanfitrião. A parte do anfitrião é desconhecida, não zero. |
| `complete` | `false` quando há `unrecorded` ou `host_unknown`: não apresente o total como fechado. |

`reservations` conta cada reserva uma vez no período. Uma reserva paga em dois meses aparece nos dois em `by_month`, então a soma
dos meses pode ser maior que o total.

`GET /reservations` mostra cada reserva pelo check-in (`basis: "checkin"`). Faturamento não é a soma das reservas.

### Repasses

#### GET /payouts/summary
Filtros: `from`, `to` (AAAA-MM-DD, dia do pagamento, `to` inclusivo; padrão últimos 30 dias; máximo 366 dias),
`property_id`, `listing_id` (limita tudo a um anúncio). Permissão `finance:read`.

```json
{ "range": { "from": "2026-12-01", "to": "2026-12-31" }, "basis": "payment_date",
  "data": [ { "destination_type": "unknown", "destination_label": null, "currency": "BRL", "reservations": 3, "total_amount": 949.84, "to_confirm": 200, "unrecorded": { "reservations": 0, "net": 0 }, "host_unknown": 0, "complete": true } ],
  "by_role": [ { "role": "host", "currency": "BRL", "total_amount": 746.28 }, { "role": "cohost", "currency": "BRL", "total_amount": 203.56 } ],
  "scheduled": { "data": [ { "currency": "BRL", "reservations": 1, "total_amount": 400, "estimated_splits": 1 } ],
                 "by_role": [ { "role": "host", "currency": "BRL", "total_amount": 300 }, { "role": "cohost", "currency": "BRL", "total_amount": 100 } ] },
  "by_listing": [ { "property_id": "…", "listing": { "id": "123", "title": "Casa Principal", "is_twin": false }, "total": 449.84, "by_month": [] } ] }
```

`by_listing` tem os campos da tabela acima e `by_month`. O gêmeo aparece separado do principal; `data` e `by_role` são os
totais, em que os dois se unem uma vez. Some um ou outro, nunca os dois. `estimated_splits` conta as reservas a receber
cuja divisão ainda é estimativa. A Channex não informa o destino bancário, por isso `destination_label` é `null`.

**Mudou em 27/12/2026:** antes este resumo somava as reservas pelo check-in. Saíram `by_role_estimated`,
`reservations_with_estimated_split`, `reservations_without_amount`, `reservations_without_split` e `reservations_without_listing`.

### Extrato dos canais (26/12/2026)

Registro à parte de tudo o que o canal pagou, cobrou, devolveu ou transferiu, **pelo dia do pagamento**. Não muda
reservas. Começa pelo Airbnb; o canal vem em cada linha.

#### GET /statement
Permissão `finance:read`. Filtros: `from`, `to` (AAAA-MM-DD, dia do pagamento, `to` inclusivo; padrão últimos 12 meses;
máximo 10 anos), `channel`, `type`, `property_id`, `limit` (1–200, padrão 100), `offset`, e `listing_id`. Ordem: mais recente primeiro.

- `type`: `reservation`, `cohost_share`, `resolution_payment`, `resolution_adjustment`, `adjustment`, `cancellation_fee`,
  `cancellation_fee_refund`, `misc_credit`, `bank_transfer` ou `other` (tipo novo do canal; o nome vem em `original_type`).
- `counted`: entra na soma? Transferência bancária não entra (é o depósito das outras linhas), nem aviso já coberto pelo arquivo.
- `origin`: `file` (arquivo do canal) ou `notice` (aviso automático). `notice_state`: `pending` (vale até o arquivo
  chegar), `confirmed`, `divergent` (o arquivo traz a reserva de outro jeito: conferir), `unconfirmed` (o arquivo cobriu a
  data e não trouxe) ou `superseded` (veio aviso mais novo). Só `pending` entra na soma.
  Aviso da segunda parcela de uma reserva que o arquivo já traz fica `divergent` e só soma quando o próximo arquivo a trouxer.
  Entre avisos seguidos da mesma reserva vale o último valor diferente: se o primeiro valor for reenviado, ele não volta a valer.
- `superseded`: linha que um arquivo comprovado mais novo não trouxe. Fica guardada e deixa de somar.
- `listing`: o anúncio em que o lançamento aconteceu (`id`, `title`, `is_twin`). O gêmeo mantém os números dele.
- `property_id`: a casa do anúncio; gêmeos têm a mesma. Para um anúncio isolado filtre por `listing_id`; para a casa, com
  os gêmeos unidos, por `property_id`. O vínculo é refeito a cada consulta: gêmeo conectado hoje vale para o histórico inteiro.
- `property_basis`, de onde veio a casa: `reservation` (mesmo código de uma reserva, ou nome já ligado por uma), `listing`
  (anúncio conectado), `twin` (anúncio gêmeo ativo), `conflict` (provas de casas diferentes) ou `none` (sem prova). Nos
  dois últimos, `property_id` vem `null`.
- A mesma reserva pode aparecer no perfil do anfitrião e no do coanfitrião, como no canal: some por `profile`.

Dados bancários e contato do hóspede nunca saem. Chave restrita a imóveis só vê linhas ligadas a eles.

#### GET /statement/summary
Permissão `finance:read`. Filtros `from`, `to` (valem pelo mês inteiro), `channel`, `listing_id`, `property_id`. Três recortes; não
some um com o outro:

- `data`: por mês, canal, perfil e moeda; igual ao da página de Ganhos do canal. Traz `total`, `to_confirm`, `lines` e `by_type`.
- `by_listing`: cada anúncio isolado, com o gêmeo separado do principal.
- `by_owner`: total do proprietário, com os anúncios gêmeos unidos e cada lançamento contado uma vez.

`by_listing` e `by_owner` têm os campos da tabela "Faturamento: uma fonte só" e `by_month`. A parte do proprietário é `host`; a do
gestor, `cohost`, quando ele é o coanfitrião. Um valor de `data` pode ser menor que o do anúncio: o canal separa por perfil.

`unlinked_listings` lista os anúncios sem casa, com `reason` `no_proof` ou `conflict`.

#### POST /statement/import
Permissão `finance:write`, só com chave de todos os imóveis (restrita: 422). Corpo: `profile_key` (número do perfil no
Airbnb), `profile_label`, `csv` (conteúdo do arquivo de ganhos pagos, até 8 MB no corpo) `dry_run` e, opcional, `covers`:
`{ "from": "2026-12-01", "to": "2026-12-31", "totals": { "BRL": 1234.56 } }`, o período e o total que a página de Ganhos
mostra nele. Se a soma das linhas for esse total, o arquivo prova o período inteiro, e a linha antiga que ele não traz sai da
soma (o canal a corrigiu). Se não for, responde 400 e nada é gravado. Sem `covers`, só acrescenta linhas. Repetir o arquivo
não cria nada, e o arquivo entra inteiro ou não entra. Resposta: `lines_total`, `lines_new`, `monthly_totals`, `unknown_types` e `differences`
(`not_in_file`, `notice_not_in_file`, `notice_amount`). Arquivo fora do formato responde 400 e nada é gravado.

### Atividade da equipe (Fase 51, 18/12/2026)

Cada ação feita por uma pessoa da equipe (pelo painel, pelo app instalado ou pela API), pela IA ou por uma automação
fica gravada em `account_user_activities`. Senhas, códigos de fechadura e portão, PINs, senhas de Wi-Fi e dados
bancários nunca são gravados: no lugar do valor aparece `"[RESTRITO]"`. IP e navegador não saem pela API.

Edição do cadastro do imóvel, do Dossiê e dos dados de acesso (M7.5.75, 27/12/2026): uma linha por imóvel alterado, na
conta do titular, com a pessoa, a data e só os NOMES dos campos que ficaram diferentes, sem o antes nem o depois:
`"diff": { "Endereço": { "after": "alterado" } }`. Só entra o que o pedido envolve.
Salvar sem mudar nada não gera linha. Linhas antigas não são reescritas.
Limite conhecido: se duas pessoas mudarem o MESMO campo no mesmo instante, entre as duas leituras de um pedido, o campo
pode aparecer nas duas linhas. Se uma das leituras falhar ou
passar de 1,5 s, cada imóvel do pedido ganha uma linha que não afirma a edição: `"summary": "Pedido de edição enviado;
não foi possível confirmar se houve mudança"`, `"diff": { "confirmado": { "after": "não" } }`, sem nome de campo.

#### GET /activity
Permissão `activity:read`. Filtros: `user_id`, `from`, `to` (AAAA-MM-DD, horário de Brasília, `to` inclusivo; padrão
últimos 30 dias; máximo 366 dias), `area` (`imoveis`, `dossie`, `acessos`, `reservas`, `checkin_checkout`, `limpezas`,
`pendencias`, `atendimento`, `proprietarios`, `prestadores`, `financeiro`, `documentos`, `fiscal`, `equipe`,
`integracoes`, `api_keys`, `auth`), `property_id`, `limit` (1–200, padrão 50),
`offset`. Ordem: mais recente primeiro.

```json
{ "range": { "from": "2026-11-18", "to": "2026-12-18" },
  "data": [ { "id": "…", "created_at": "2026-12-18T14:03:11Z", "user_id": "…", "user_name": "Ana", "user_email": "ana@…",
  "event_type": "update", "area": "checkin_checkout", "action": "confirmou_checkin", "property_id": "…",
  "entity_type": "reservation", "entity_id": "…", "summary": "Confirmou o check-in de Maria", "diff": {},
  "origin": "web" } ],
  "pagination": { "limit": 50, "offset": 0, "has_more": false } }
```

`origin`: `web` (painel), `pwa` (app instalado), `api`, `ai` (IA) ou `automation` (rotina automática). Chave restrita
a imóveis só vê eventos desses imóveis (eventos sem imóvel, como entrada e saída, ficam de fora).

#### GET /activity/summary
Permissão `activity:read`. Filtros `from`, `to` (mesmas regras). Resumo por pessoa (`users[]`: `total_actions`, `active_days`, `by_area`,
`last_activity_at`, `team_share_pct`, mais `team_human_actions`, `team_active_days` e `automated_actions`): dias ativos (dias de Brasília com
pelo menos uma ação), total de ações, distribuição por área, último acesso e participação na equipe. A participação é
calculada só sobre ações de pessoas; IA e automações aparecem à parte e não entram no denominador.

### Financeiro dos proprietários

#### GET /finance/owners
`{ "data": [{ "id", "name" }] }`. Documento, telefone, banco e Pix nunca saem.

#### GET /finance/entries
Filtros: `owner_id`, `status` (`open`, `paid`, `all`), `from`, `to` (vencimento), `limit`, `offset`, `property_id`. Cada item: `id`, `owner_id`, `property_id`, `direction` (`receivable` a receber, `payable` a pagar), `description`, `amount` (reais), `currency`, `due_date`, `paid`, `paid_at`, `created_at`. Chave restrita a imóveis lê só os lançamentos ligados a esses imóveis.

#### POST /finance/entries
`owner_id`, `direction`, `description` (até 160), `amount`, `due_date`, `property_id` (opcional; obrigatório em chave restrita a imóveis), `paid` (padrão `false`).

#### PATCH /finance/entries/{id} e DELETE /finance/entries/{id}
PATCH altera só o que for enviado (`direction`, `description`, `amount`, `due_date`, `property_id`, `paid`). DELETE exclui o lançamento.

## Tudo que é da conta (17/12/2026)

### Documentos em PDF dos proprietários
- `GET /documents?owner_id=&limit=&offset=`: lista (`id`, `owner_id`, `name`, `size_bytes`, `created_at`).
- `GET /documents/{id}`: os dados; com `?include=file` vem também `content_type` e `content_base64` (o PDF).
- `POST /documents` com `{ "owner_id", "name", "content_base64" }`: envia um PDF de até 15 MB para a ficha do proprietário. Só PDF.
- `DELETE /documents/{id}`: exclui.

### Contratos (ClickSign)
- `GET /contracts?status=signed|pending|canceled`: contratos sincronizados, com `status`, `party` (proprietário, prestador ou hóspede), `signers` (nome e e-mail) e `property_id`.
- `GET /contracts/{id}?include=file`: o contrato com o PDF em `content_base64`, baixado do ClickSign na hora.
- `POST /contracts/sync`: busca no ClickSign os contratos da conta (o mesmo botão "Sincronizar"). Só para chave da conta inteira.

### Integrações
- `GET /integrations`: o que está conectado (ClickSign, Airbnb com o modo da conta, bancos) e a situação de cada conexão. Nunca devolve chave, token ou segredo.

### Proprietários e prestadores
- `GET /stakeholders?kind=owner|provider` e `GET /stakeholders/{id}?kind=`: cadastro completo (documento, contato, endereço, contrato). Chave restrita a imóveis: só os proprietários desses imóveis e só os prestadores vinculados a eles; os demais respondem 404.
- `POST /stakeholders` com `{ "kind", "name", ... }` cria; `PATCH /stakeholders/{id}?kind=` altera só o que for enviado (`null` limpa). CPF/CNPJ são validados.
- Situação, exclusão, vínculo com imóvel, notas e atividades do cadastro: pelas ações (`setStakeholderStatus`, `deleteStakeholder`, `linkPropertyToOwner`…). Chave restrita a imóveis lê os proprietários desses imóveis e não altera cadastros.

### Atendimento
- `GET /conversations?status=ai|needs_human|assigned|resolved`: conversas dos imóveis da chave, com canal e situação.
- `GET /conversations/{id}/messages`: mensagens, da mais recente para a mais antiga. O leitor da tela (`getHandoffConversation`) não traz mais a foto do imóvel (`hero_image_url` e `gallery_images` removidos em 18/12/2026): a foto vem de `getPropertyCovers`, que exige `properties:read`. O texto é o que foi dito na conversa, inclusive códigos que tenham sido enviados ao hóspede.
- `POST /conversations/{id}/messages` com `{ "text", "internal_note": false }`: envia ao hóspede pelo canal da conversa, como uma resposta da equipe (a IA pausa nessa conversa, como quando alguém da equipe responde). Com `internal_note: true` grava só uma nota interna.

### Acessos do imóvel (senhas, códigos, Wi-Fi)
- `GET /properties/{id}/access`: os dados de acesso que o Dossiê edita (código da porta e do portão, instruções de entrada, rede e senha do Wi-Fi, modo de acesso, telefone do anfitrião…). A lista está em `access_fields` do `/capabilities`.
- `PATCH /properties/{id}/access` com `{ "field", "value" }`: altera um deles. O registro de auditoria guarda só o nome do campo.
- Esses dados só saem por estas rotas, com as permissões `access:read` / `access:write`; nunca em `/properties` nem em `/properties/{id}/fields`.
- `GET /properties/{id}/access` (leitor `getQuickCredentialsData`) não traz mais a foto do imóvel (`coverUrl` removido em 17/12/2026): a foto vem de `getPropertyCovers`, que exige `properties:read`.

## Ações das telas (17/12/2026)

Tudo o que as telas do ConciergeIA fazem e que não tem endereço próprio acima chega pela API como **ação**, pelo
nome que a rotina tem no sistema. A API não copia regra: o pedido passa pelo mesmo validador da tela e roda a
mesma rotina, com o titular da chave como autor. Por isso os campos são os mesmos que a tela usa (em
`camelCase`), e regra nova da tela vale na API sem mudança aqui.

- `GET /actions`: as ações, com `permissions`, `allowed` (esta chave pode?) e `account_wide`.
- `POST /actions/{ação}` com o corpo em JSON. Leituras também são `POST`. Resposta: `{ "action", "data" }`.

Regras que valem para toda ação:
- A conta é sempre a do titular da chave: `accountOwnerId`/`ownerId` de conta é preenchido pela API, e outro valor responde `404`.
- Cada identificador do pedido é conferido antes de a rotina rodar: registro de outra conta ou de imóvel fora da chave responde `404`; identificador que a ação não conhece responde `400`.
- Ação marcada "conta inteira" não roda com chave restrita a alguns imóveis (`422`).
- Recusa da tela (regra de negócio) responde `422` com a mesma frase da tela.
- Ações que mexem em valor pedem também `finance:write`; as do guia que tocam dados de acesso pedem também `access:read`/`access:write`.
- `upsertProperty` grava o que for enviado: use `sections` para gravar só as partes do guia que você mandou.
- A tela antiga de permissões (`getPermissionWorkspace`, `setSubjectPermissionLevel`…) roda sempre com `context: "account"`.
- Ações que mudam o modo de operação do Airbnb, unem anúncios gêmeos ou ligam a IA por anúncio seguem a regra da tela: só o administrador pode; para os demais respondem `422` com a frase da tela.
- `reviewLearning` (aprovar, recusar ou desfazer um aprendizado), `consolidateDecisionFn` (guardar uma decisão como regra) e `instructAi` (instruir a IA numa conversa) seguem a mesma autorização da tela, com o titular da chave como autor. As duas últimas pedem também `chat:write`; `instructAi` pode enviar resposta ao hóspede.
- `activateProperties` ativa imóveis prontos e passa a cobrar a unidade no cartão da conta: pede `account:write` + `finance:write`.

### Ações incluídas automaticamente (01/01/2027)

Rotina nova das telas, nos módulos de pendências, operação, limpezas, atendimento, imóvel, cadastros, financeiro,
integrações e IA, passa a existir em `/actions` sem cadastro, marcada com `"automatic": true`. A permissão é a da
área (leitura ou escrita). Como ninguém a revisou para a API, ela só roda quando: o pedido indica um registro que a
API prove ser da conta (imóvel, reserva, pendência…); a chave alcança a conta inteira; não há identificador que a API
não conheça. Mexer em valor pede `finance:write`. Fora disso a resposta é `400` ou `422` com o motivo.

Também liberadas: `reportTaskAsProvider` (`tasks:write` + `finance:write`; `taskId`, `outcome`, `amountCents`,
`note`) e `generateChecklist` (`cleanings:read`; lista de itens por tipo de imóvel, não é o checklist de uma limpeza).

### Quadro do dia (`GET /operations/board`)

Entradas e saídas como o painel mostra. Parâmetros: `kind` (`checkin` ou `checkout`; sem ele, os dois) e `range`
(`today`, `tomorrow`, `7d`, `all`; padrão `today`). Resposta: `{ "range", "data": { "checkin": [], "checkout": [] } }`.
Pede `reservations:read` + `finance:read` e não roda com chave restrita a alguns imóveis (`422`).

### Leitura completa de cada tela (18/12/2026)

Os endereços próprios acima (`/reservations`, `/calendar`, `/cleanings`, `/properties`…) são atalhos enxutos e
estáveis. Para ler **exatamente o que a tela mostra**, com todos os campos (hóspede, telefones, horários previstos,
repasse, prestação de contas, Dossiê inteiro, ficha completa do cadastro), use as ações abaixo. Elas rodam a mesma
rotina da tela; campo novo na tela aparece aqui sozinho. Valores pedem `finance:read`; senhas, códigos e Wi-Fi pedem
`access:read`. As duas escritas da tabela aceitam todos os campos do formulário da tela.

| Ação | Tipo | Permissões | O que devolve ou faz |
| --- | --- | --- | --- |
| `listDashboardArrivalsBatch` | leitura | `reservations:read` + `finance:read` | Cartões de entrada e saída do painel (hoje, amanhã, 7 dias, todos), com hóspede, horários e repasse (conta inteira) |
| `listConcludedArrivals` | leitura | `reservations:read` + `finance:read` | Estadias concluídas, com busca (conta inteira) |
| `listNoShowArrivals` | leitura | `reservations:read` + `finance:read` | Reservas marcadas como Não Compareceu, com busca (conta inteira) |
| `getOccupancyBoard` | leitura | `calendar:read` + `reservations:read` | Calendário de ocupação do painel, com hóspedes e imóveis livres (conta inteira) |
| `getCleaningStats` | leitura | `cleanings:read` + `finance:read` | Indicadores e gráficos das limpezas no período, por prestador e imóvel |
| `getEarliestCleaningDate` | leitura | `cleanings:read` | Data da limpeza concluída mais antiga da conta (conta inteira) |
| `getCleaningPriceInfo` | leitura | `cleanings:read` + `finance:read` | Valor de uma limpeza, com ajuste, motivo e quem ajustou |
| `getCleaningProviderBoard` | leitura | `cleanings:read` | Prestadores, prestador padrão de cada imóvel e limpezas direcionadas |
| `listProvidersForProperty` | leitura | `stakeholders:read` | Prestadores da conta e quais estão vinculados a um imóvel |
| `listBankConnections` | leitura | `banks:read` | Bancos conectados como a tela mostra: contas, saldos e lançamentos recentes (conta inteira). Com `"scope": "pf"` no corpo, as contas pessoais de quem criou a chave |
| `listManualBlocks` | leitura | `calendar:read` | Bloqueios manuais e janelas de edição de cada imóvel (conta inteira) |
| `listMyClicksignDocuments` | leitura | `contracts:read` | Contratos do ClickSign como a tela mostra, com links (conta inteira) |
| `getClicksignDocumentUrl` | leitura | `contracts:read` | Link do PDF de um contrato (conta inteira) |
| `listHandoffConversations` | leitura | `chat:read` | Filas do Atendimento como a tela mostra (conta inteira) |
| `getHandoffConversation` | leitura | `chat:read` | Conversa completa: mensagens, hóspede, situação e quem atende |
| `listOwnerLedger` | leitura | `finance:read` | Lançamentos de um proprietário, como a ficha mostra (conta inteira) |
| `listOwnerLooseDocs` | leitura | `documents:read` | PDFs avulsos de um proprietário (conta inteira) |
| `listActivePropertyOwnersForSelect` | leitura | `stakeholders:read` | Proprietários ativos, com nome e telefone (conta inteira) |
| `listStakeholders` | leitura | `stakeholders:read` + `finance:read` | Cadastro completo de proprietários ou prestadores, com dados bancários e Pix (conta inteira). Os imóveis do proprietário vêm sem foto (a foto vem de `getPropertyCovers`) |
| `getStakeholderDetail` | leitura | `stakeholders:read` + `finance:read` | Ficha completa de um cadastro, com eventos e atividades (conta inteira). Imóveis sem foto no retorno (a foto vem de `getPropertyCovers`) |
| `getOperationMode` | leitura | `integrations:read` | Modo de operação da conta (Leve ou Completo) (conta inteira) |
| `listTasks` | leitura | `tasks:read` + `finance:read` | Pendências como a tela mostra, com custos, quem paga e relatório do prestador (conta inteira) |
| `getPlaybook` | leitura | `properties:read` + `access:read` + `finance:read` | Dossiê completo do imóvel, inclusive dados de acesso. Não devolve foto do imóvel (a capa vem de `getPropertyCovers`, com `properties:read`), sem foto no retorno |
| `bulkFetchProperties` | leitura | `properties:read` + `access:read` + `finance:read` | Todos os campos editáveis de vários imóveis |
| `listPropertiesForAccount` | leitura | `properties:read` + `access:read` | Imóveis da conta com guia, endereço e acesso (conta inteira). Desde 23/12/2026 NÃO devolve `hero_image_url` nem `gallery_images`: traz `hasHero` (há capa válida) e a foto vem de `getPropertyCovers`, que exige só `properties:read` |
| `getPropertyAccessInfo` | leitura | `access:read` + `properties:read` | Acesso do imóvel: portão, porta, Wi-Fi, vídeos e mídias. Desde 26/12/2026 as fotos de acesso do bucket do sistema (`gateMedia`, `lockMedia`, `checkinMedia`) vêm como link assinado que **expira em 15 minutos**: a integração deve pedir novos links em vez de guardá-los. Links externos e vídeos cadastrados vêm como estão; foto que não puder ser assinada vem omitida |
| `getQuickCredentialsData` | leitura | `access:read` + `properties:read` | Dados para o cadastro rápido de acessos de vários imóveis |
| `createTask` | escrita | `tasks:write` + `finance:write` | Cria a pendência com todos os campos da tela (recorrência, proprietário, estadia, valor) (conta inteira) |
| `setTaskStatus` | escrita | `tasks:write` + `finance:write` | Conclui, reabre ou cancela com a prestação de contas inteira (quem resolveu, responsável, quem pagou, diferença) |

### Integrações externas nos dois sentidos (Fase 59, 22/12/2026)

ClickSign, Asaas, BTG Pactual, notas fiscais, Google Agenda e Airbnb. O que envolve dinheiro, contrato ou agenda leva um `requestId`
(UUID criado por quem chama): repetir o pedido com o mesmo `requestId` devolve o que já foi feito e nunca cobra, paga ou
envia duas vezes. Se a resposta disser que o registro ficou "Em conferência" (`UNKNOWN`), use `checkAsaasMovement` ou
`checkBtgMovement`; não
crie outro pedido.

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `getClicksignContract` | leitura | `contracts:read` | Situação atual do contrato no ClickSign: quem assinou, quem falta e o prazo (conta inteira) |
| `uploadAndSendClicksignDocument` | escrita | `contracts:write` | Envia um PDF para assinatura no ClickSign. O mesmo requestId nunca cria dois contratos (conta inteira) |
| `cancelClicksignDocument` | escrita | `contracts:write` | Cancela um contrato em aberto, com o motivo (conta inteira) |
| `resendClicksignNotification` | escrita | `contracts:write` | Reenvia o link a quem ainda não assinou (conta inteira) |
| `updateClicksignDeadline` | escrita | `contracts:write` | Muda o prazo de assinatura (até 90 dias) (conta inteira) |
| `listAsaasMovements` | leitura | `banks:read` + `finance:read` + `stakeholders:read` | Cobranças e pagamentos feitos pelo sistema, com a situação (conta inteira) |
| `createAsaasCharge` | escrita | `finance:write` | Cria uma cobrança por Pix, boleto, cartão ou à escolha de quem paga. O mesmo requestId nunca cobra duas vezes (conta inteira) |
| `cancelAsaasCharge` | escrita | `finance:write` | Cancela uma cobrança que ainda não foi paga, com o motivo (conta inteira) |
| `createAsaasTransfer` | escrita | `finance:write` | Paga por Pix um proprietário ou prestador cadastrado. O mesmo requestId nunca paga duas vezes (conta inteira) |
| `checkAsaasMovement` | escrita | `finance:write` | Confere no Asaas a situação de uma cobrança ou pagamento (conta inteira) |
| `listBtgMovements` | leitura | `banks:read` + `finance:read` + `stakeholders:read` | Cobranças, pagamentos e devoluções feitos pelo BTG Pactual, com a situação (conta inteira) |
| `listBtgReservations` | leitura | `reservations:read` + `guests:read` | Reservas recentes e próximas de um imóvel, para ligar a uma cobrança |
| `syncBtgBankData` | escrita | `banks:write` | Atualiza agora as contas, os saldos e o extrato dos últimos 30 dias no BTG Pactual (conta inteira) |
| `createBtgCharge` | escrita | `finance:write` | Cria uma cobrança BolePix, boleto ou Pix com vencimento. O mesmo requestId nunca cobra duas vezes (conta inteira) |
| `extendBtgChargeDueDate` | escrita | `finance:write` | Prorroga o vencimento de uma cobrança em aberto (conta inteira) |
| `cancelBtgCharge` | escrita | `finance:write` | Cancela uma cobrança que ainda não foi paga (conta inteira) |
| `refundBtgPix` | escrita | `finance:write` | Devolve um Pix recebido, inteiro ou em parte (até 90 dias). O mesmo requestId nunca devolve duas vezes (conta inteira) |
| `createBtgTransfer` | escrita | `finance:write` | Paga por Pix ou TED um proprietário ou prestador, ou um boleto ou conta de consumo. O mesmo requestId nunca paga duas vezes (conta inteira) |
| `lookupBtgBill` | escrita | `finance:write` | Consulta valor, vencimento e quem recebe de um boleto, sem pagar (conta inteira) |
| `checkBtgMovement` | escrita | `finance:write` | Confere no BTG Pactual a situação de uma cobrança ou pagamento (conta inteira) |
| `disconnectBtg` | escrita | `banks:write` | Desconecta o BTG Pactual da conta. O histórico fica (conta inteira) |
| `cancelNfse` | escrita | `fiscal:write` | Cancela uma NFS-e autorizada, com justificativa de 15 a 255 caracteres (conta inteira) |
| `getCalendarMirror` | leitura | `calendar:read` | Situação do envio da operação para o Google Agenda e as agendas disponíveis (conta inteira) |
| `startCalendarMirror` | escrita | `calendar:write` + `guests:read` | Liga ou atualiza o envio de check-ins, check-outs e limpezas para uma agenda (conta inteira) |
| `stopCalendarMirror` | escrita | `calendar:write` | Desliga o envio e retira da agenda os eventos criados pelo sistema (conta inteira) |
| `saveCalendarEvent` | escrita | `calendar:write` | Cria ou altera um evento. O mesmo requestId altera o mesmo evento (conta inteira) |
| `deleteCalendarEvent` | escrita | `calendar:write` | Exclui um evento criado pelo sistema (conta inteira) |
| `listReservationAlterations` | leitura | `reservations:read` | Pedidos de alteração em aberto feitos no Airbnb |
| `resolveReservationAlteration` | escrita | `reservations:write` + `finance:write` | Aceita ou recusa um pedido de alteração feito no Airbnb |
| `testIntegration` | escrita | `integrations:write` | Confere se uma integração está respondendo (conta inteira) |
| `syncIntegration` | escrita | `integrations:write` + `contracts:write` + `stakeholders:write` + `banks:write` + `fiscal:write` + `calendar:write` | Atualiza agora os dados de uma integração (conta inteira) |
| `listIntegrationRecords` | leitura | `integrations:read` + `contracts:read` + `stakeholders:read` + `banks:read` + `finance:read` + `fiscal:read` + `guests:read` | Conteúdo integral recebido de cada integração. Sem entityType, devolve o catálogo de campos (conta inteira) |

Exemplo de cobrança: `{ "requestId": "…", "stakeholderType": "owner", "stakeholderId": "…", "billingType": "UNDEFINED", "value": 150.5, "dueDate": "2027-01-10", "description": "Taxa" }`.
O PDF do contrato vai em `pdfBase64` (até 10 MB). Prazos de contrato: até 90 dias.

### Atendimento

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `claimHandoffConversation` | escrita | `chat:write` | Assume a conversa |
| `releaseHandoffConversation` | escrita | `chat:write` | Devolve a conversa para a IA |
| `resolveHandoffConversation` | escrita | `chat:write` | Encerra a conversa |
| `reopenHandoffConversation` | escrita | `chat:write` | Reabre uma conversa encerrada |
| `transferHandoffConversation` | escrita | `chat:write` | Transfere a conversa para outra pessoa da equipe |
| `editHandoffMessage` | escrita | `chat:write` | Edita uma mensagem da equipe (onde o canal permite) |
| `deleteHandoffMessage` | escrita | `chat:write` | Apaga uma mensagem da equipe (onde o canal permite) |
| `attachStaffMessage` | escrita | `chat:write` | Envia um anexo ao hóspede ou como nota interna |
| `signChatAttachmentUrl` | leitura | `chat:read` | Endereço temporário para baixar um anexo da conversa |
| `sendWhatsappFromConversation` | escrita | `chat:write` | Envio pelo WhatsApp (hoje em espera: responde a situação, sem enviar) |
| `getHandoffConversationStay` | leitura | `chat:read` + `reservations:read` | Estadia ligada à conversa |
| `listConversationTransferTargets` | leitura | `chat:read` | Pessoas para quem a conversa pode ser transferida |
| `listConversationAccountProperties` | leitura | `chat:read` | Imóveis da conta da conversa (conta inteira) |
| `listAtendimentoProperties` | leitura | `chat:read` | Imóveis que aparecem no atendimento (conta inteira) |
| `getTagItemsForConversation` | leitura | `chat:read` + `access:read` | Itens do guia que podem ser citados na conversa |
| `countHandoffQueues` | leitura | `chat:read` | Quantas conversas há em cada fila (conta inteira) |
| `countPendingHandoffs` | leitura | `chat:read` | Conversas aguardando uma pessoa (conta inteira) |

### Cadastros

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `deleteStakeholder` | escrita | `stakeholders:write` | Exclui um proprietário ou prestador (conta inteira) |
| `setStakeholderStatus` | escrita | `stakeholders:write` | Muda a situação do cadastro (ativo, pausado, cancelado…) (conta inteira) |
| `resolveScheduledCancellation` | escrita | `stakeholders:write` | Confirma ou reverte um cancelamento agendado (conta inteira) |
| `linkPropertyToOwner` | escrita | `stakeholders:write` | Vincula ou desvincula um imóvel de um proprietário |
| `linkPropertyToProvider` | escrita | `stakeholders:write` | Vincula ou desvincula um imóvel de um prestador |
| `addStakeholderNote` | escrita | `stakeholders:write` | Anota uma observação na ficha (conta inteira) |
| `saveStakeholderActivity` | escrita | `stakeholders:write` | Cria ou altera uma atividade da ficha (conta inteira) |
| `setStakeholderActivityStatus` | escrita | `stakeholders:write` | Muda a situação de uma atividade (conta inteira) |
| `deleteStakeholderActivity` | escrita | `stakeholders:write` | Exclui uma atividade (conta inteira) |
| `saveStakeholderAlias` | escrita | `stakeholders:write` | Ensina um vínculo (e-mail, nome, documento) de um cadastro (conta inteira) |
| `deleteStakeholderAlias` | escrita | `stakeholders:write` | Remove um vínculo aprendido (conta inteira) |
| `listProviderCategories` | leitura | `stakeholders:read` | Categorias de serviço dos prestadores (conta inteira) |
| `saveProviderCategory` | escrita | `stakeholders:write` | Cria ou renomeia uma categoria de serviço (conta inteira) |
| `deleteProviderCategory` | escrita | `stakeholders:write` | Exclui uma categoria de serviço (conta inteira) |
| `listPendingCancellations` | leitura | `stakeholders:read` | Cancelamentos agendados que venceram e pedem decisão (conta inteira) |
| `listNearbyProviders` | leitura | `stakeholders:read` | Prestadores próximos de um imóvel |
| `getStakeholderSystemTrail` | leitura | `stakeholders:read` | O que a pessoa do cadastro fez no sistema (conta inteira) |
| `listStakeholderOptions` | leitura | `stakeholders:read` | Proprietários e prestadores para vincular (conta inteira) |
| `getStakeholderIntegrationFeed` | leitura | `stakeholders:read` + `contracts:read` | Contratos e eventos ligados a um cadastro (conta inteira) |
| `getStakeholderAccess` | leitura | `stakeholders:read` + `team:read` | Se a pessoa do cadastro já tem acesso ao sistema (conta inteira) |

### Contratos

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `refreshClicksignStakeholderData` | escrita | `contracts:write` + `stakeholders:write` | Atualiza as fichas com os dados dos contratos assinados (conta inteira) |
| `previewClicksignStakeholders` | leitura | `contracts:read` + `stakeholders:read` | Pessoas dos contratos que podem virar cadastro (conta inteira) |
| `getClicksignPurgePreview` | leitura | `contracts:read` | Quantos contratos e cadastros vieram do ClickSign (conta inteira) |
| `importClicksignStakeholders` | escrita | `contracts:write` + `stakeholders:write` | Cria ou vincula cadastros a partir dos contratos (conta inteira) |
| `extractClicksignPartyData` | escrita | `contracts:write` + `stakeholders:write` | Preenche a ficha com os dados do contrato assinado (conta inteira) |

### Equipe

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `listMyTeam` | leitura | `team:read` | Pessoas da equipe e convites (conta inteira) |
| `inviteTeamMember` | escrita | `team:write` | Convida uma pessoa para a equipe (envia e-mail) (conta inteira) |
| `revokeTeamInvite` | escrita | `team:write` | Cancela um convite (conta inteira) |
| `resendTeamInvite` | escrita | `team:write` | Reenvia um convite (envia e-mail) (conta inteira) |
| `removeTeamMember` | escrita | `team:write` | Remove uma pessoa da equipe (conta inteira) |
| `updateTeamMemberRole` | escrita | `team:write` | Muda o papel de uma pessoa da equipe (conta inteira) |
| `listMemberPermissions` | leitura | `team:read` | Permissões de cada pessoa da equipe (conta inteira) |
| `updateMemberPermission` | escrita | `team:write` | Concede ou retira uma permissão de uma pessoa (conta inteira) |
| `resendAllPendingInvites` | escrita | `team:write` | Reenvia todos os convites pendentes (envia e-mails) (conta inteira) |
| `getPermissionCenterOverview` | leitura | `team:read` | Central de permissões: pessoas, papéis e resumo (conta inteira) |
| `getPermissionCenterUser` | leitura | `team:read` | Permissões detalhadas de uma pessoa (conta inteira) |
| `getPermissionCenterRegistry` | leitura | `team:read` | Lista de permissões que existem no sistema (conta inteira) |
| `getPermissionCenterScopes` | leitura | `team:read` | Imóveis e escopos que cada pessoa atende (conta inteira) |
| `getPermissionCenterAudit` | leitura | `team:read` | Histórico de mudanças de permissão (conta inteira) |
| `createPermissionCenterUser` | escrita | `team:write` | Cria o acesso de uma pessoa com um papel (envia e-mail) (conta inteira) |
| `assignPermissionCenterRole` | escrita | `team:write` | Atribui um papel a uma pessoa (conta inteira) |
| `removePermissionCenterRole` | escrita | `team:write` | Remove o papel (vira Visualizador) (conta inteira) |
| `setPermissionCenterUserStatus` | escrita | `team:write` | Ativa ou inativa uma pessoa (conta inteira) |
| `removePermissionCenterUser` | escrita | `team:write` | Remove todo o acesso de uma pessoa (conta inteira) |
| `grantPermissionCenterPermission` | escrita | `team:write` | Concede uma permissão direta a uma pessoa (conta inteira) |
| `revokePermissionCenterPermission` | escrita | `team:write` | Retira uma permissão direta (conta inteira) |
| `setPermissionCenterAllProperties` | escrita | `team:write` | Liga ou desliga o modo em que a pessoa atende todos os imóveis (conta inteira) |
| `setPermissionCenterPropertyScope` | escrita | `team:write` | Vincula ou desvincula um imóvel de uma pessoa (conta inteira) |
| `getPermissionWorkspace` | leitura | `team:read` | Árvore de permissões e pessoas gerenciáveis (conta inteira) |
| `getSubjectPermissions` | leitura | `team:read` | Permissões de uma pessoa, item a item (conta inteira) |
| `getSubjectProperties` | leitura | `team:read` | Imóveis que uma pessoa atende (conta inteira) |
| `comparePermissionSubjects` | leitura | `team:read` | Compara as permissões de duas pessoas (conta inteira) |
| `listPermissionAudit` | leitura | `team:read` | Histórico de alterações de permissão (conta inteira) |
| `previewPermissionCascade` | leitura | `team:read` | O que muda junto ao alterar uma permissão (conta inteira) |
| `setSubjectPermissionLevel` | escrita | `team:write` | Define o nível de uma permissão para uma pessoa (conta inteira) |
| `setSubjectProperty` | escrita | `team:write` | Vincula ou desvincula um imóvel de uma pessoa (conta inteira) |
| `getTeamInviteLink` | escrita | `team:write` | Gera o link de um convite pendente (conta inteira) |

### Hóspedes

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `listOwnerGuestForms` | leitura | `guests:read` | Cadastro dos hóspedes da conta (conta inteira) |
| `listGuideAccessLogs` | leitura | `guests:read` | Cadastros dos hóspedes de um imóvel |
| `savePortariaEmail` | escrita | `guests:write` | Define o e-mail da portaria do imóvel |
| `getGuideEngagement` | leitura | `guests:read` | Uso do guia pelos hóspedes no período (conta inteira) |
| `getLivePresence` | leitura | `guests:read` | Hóspedes com o guia aberto agora (conta inteira) |

### Operação

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `revertArrival` | escrita | `reservations:write` | Desfaz uma etapa da estadia (check-in, check-out, limpeza, não compareceu) |
| `markNoShow` | escrita | `reservations:write` | Marca a reserva como Não Compareceu |
| `updateGuestStayDates` | escrita | `reservations:write` | Corrige as datas de entrada e saída do cadastro do hóspede |
| `updateGuestArrivalTime` | escrita | `reservations:write` | Define o horário previsto de chegada |
| `getReservationJourney` | leitura | `reservations:read` + `finance:read` | Jornada completa da reserva. Traz `propertyId`; a foto (antes `propertyCoverUrls`, removido em 17/12/2026) vem de `getPropertyCovers` (`properties:read`) |
| `upsertArrivalStatus` | escrita | `reservations:write` | Grava previsão de horário, nota e silenciar no cartão de chegada ou saída |
| `listStayDateEditablePropertyIds` | leitura | `reservations:read` | Imóveis em que a chave pode corrigir datas de estadia (conta inteira) |

### Limpezas

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `listCleaningApprovals` | leitura | `cleanings:read` + `finance:read` | Limpezas completas aguardando aprovação |
| `decideCleaningApproval` | escrita | `cleanings:write` + `finance:write` | Aprova a limpeza completa ou paga como normal |
| `undoCleaningDecision` | escrita | `cleanings:write` + `finance:write` | Desfaz a decisão da limpeza completa |
| `setCleaningType` | escrita | `cleanings:write` + `finance:write` | Troca o tipo da limpeza concluída (normal ou completa) |
| `setCleaningConcludedAt` | escrita | `cleanings:write` | Corrige a data e a hora da conclusão da limpeza |
| `reopenManualCleaning` | escrita | `cleanings:write` | Reabre uma limpeza manual concluída |
| `attachCleaningRecord` | escrita | `cleanings:write` + `records:write` | Anexa foto ou vídeo a uma limpeza |
| `getManualCleaningOptions` | leitura | `cleanings:read` | Imóveis, prestadores e reservas para criar uma limpeza (conta inteira). Não traz mais a foto (`photoUrl` removido em 17/12/2026): a foto vem de `getPropertyCovers`, que exige `properties:read` |

### Pendências

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `deleteTasks` | escrita | `tasks:write` | Exclui pendências definitivamente |
| `setTasksStatusBulk` | escrita | `tasks:write` | Arquiva ou reabre várias pendências |
| `skipTaskOccurrence` | escrita | `tasks:write` | Pula a ocorrência atual de uma pendência recorrente |
| `returnTaskToProvider` | escrita | `tasks:write` | Devolve ao prestador a pendência relatada |
| `listRecurrences` | leitura | `tasks:read` | Séries de manutenção e limpeza que se repetem |
| `createRecurrences` | escrita | `tasks:write` | Cria uma série que se repete nos imóveis |
| `updateRecurrence` | escrita | `tasks:write` | Pausa, retoma, encerra ou edita uma série |
| `skipRecurrenceOccurrence` | escrita | `tasks:write` | Pula uma ocorrência da série |
| `restoreTask` | escrita | `tasks:write` + `finance:write` | Desfaz a última alteração de uma pendência |
| `restoreTaskCompletion` | escrita | `tasks:write` + `finance:write` | Desfaz a retirada da baixa de uma pendência |
| `toggleCleaningCompletion` | escrita | `tasks:write` + `finance:write` | Marca ou desmarca a pendência como feita naquela limpeza |
| `listTaskLinkOptions` | leitura | `tasks:read` + `stakeholders:read` | Imóveis, proprietários e prestadores para vincular a uma pendência (conta inteira) |

### Serviços

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `listServiceSituations` | leitura | `tasks:read` | Situações de serviço da conta (conta inteira) |
| `createServiceSituation` | escrita | `tasks:write` | Cria uma situação de serviço (conta inteira) |
| `updateServiceSituation` | escrita | `tasks:write` | Altera uma situação de serviço (conta inteira) |
| `deleteServiceSituation` | escrita | `tasks:write` | Exclui uma situação de serviço (conta inteira) |
| `getServiceExtras` | leitura | `tasks:read` + `finance:read` | Serviços extras do período, com valores |
| `createServiceRecord` | escrita | `tasks:write` + `finance:write` | Lança um serviço extra já realizado, com valor e prestador |
| `updateExtraService` | escrita | `tasks:write` + `finance:write` | Altera valor, data, prestador ou texto de um serviço extra |

### Financeiro

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `getFinanceEntryDetail` | leitura | `finance:read` | Detalhe completo de um lançamento de limpeza ou serviço |

### Registros

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `listReservationRecords` | leitura | `records:read` | Registros de uma reserva |
| `listAccountRecords` | leitura | `records:read` | Registros da conta, com filtros. Traz `propertyId`; a foto (antes `propertyCoverUrl` e `propertyCoverUrls`, removidos em 17/12/2026) vem de `getPropertyCovers` (`properties:read`) |
| `createRecordSituation` | escrita | `records:write` | Registra uma situação (texto) no imóvel ou na reserva |
| `updateRecordText` | escrita | `records:write` | Edita o título e a descrição de um registro |
| `deleteReservationRecord` | escrita | `records:write` | Exclui registros (vão para a lixeira) |
| `appendSituationMedia` | escrita | `records:write` | Anexa foto, vídeo, áudio ou arquivo a uma situação |
| `attachTaskRecord` | escrita | `records:write` + `tasks:write` | Anexa foto ou vídeo a uma pendência |
| `transcribeRecordAudio` | escrita | `records:write` | Transcreve um áudio para texto |
| `restoreReservationRecord` | escrita | `records:write` + `tasks:write` | Desfaz a exclusão de registros |
| `undoRecordSituation` | escrita | `records:write` | Desfaz o registro de uma situação recém-criada |
| `getNewRecordOptions` | leitura | `records:read` | Imóveis e reservas para criar um registro (conta inteira). Não traz mais a foto (`photoUrl` removido em 17/12/2026): a foto vem de `getPropertyCovers`, que exige `properties:read` |

### Imóvel

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `savePlaybookAudience` | escrita | `properties:write` | Define quem pode saber de uma linha do Dossiê (público, reserva ativa, equipe) |
| `savePlaybookNote` | escrita | `properties:write` | Grava a nota do anfitrião numa linha do Dossiê |
| `transferPropertyOwner` | escrita | `properties:write` + `stakeholders:write` | Troca o proprietário do imóvel |
| `bulkUpdatePlaybookEntries` | escrita | `properties:write` | Replica uma linha do Dossiê (conteúdo ou público) em vários imóveis |
| `getPropertyCovers` | leitura | `properties:read` | Foto de capa dos imóveis; cada item traz `cover` (principal) e `alternatives` (até 4 fotos de reserva da galeria, na ordem) |
| `listBulkTargets` | leitura | `properties:read` | Imóveis que podem receber a réplica de uma linha do Dossiê (conta inteira) |
| `listPropertiesMissingCredentials` | leitura | `properties:read` | Imóveis ainda sem senhas e códigos de acesso (conta inteira) |
| `listListingDivergences` | leitura | `properties:read` | Informações em que o Dossiê ficou com um valor mais recente que o do anúncio no Airbnb, por imóvel, com o endereço da tela do Airbnb onde ajustar (conta inteira). Senha nunca é devolvida |
| `acceptListingValue` | escrita | `properties:write` | Numa diferença com o Airbnb, fica com o valor do anúncio (`propertyId`, `column`) |
| `recheckListingDivergences` | escrita | `properties:write` | Relê o anúncio no Airbnb e refaz a comparação com o Dossiê (`propertyId`) |
| `getAccessSetup` | leitura | `access:read` | Forma de acesso do hóspede configurada no imóvel. Sem URL de foto: devolve só `hasOwnHero` (a foto vem de `getPropertyCovers`) |
| `saveAccessSetup` | escrita | `access:write` | Define a forma de acesso do hóspede e os códigos |

### Guia Digital

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `getMyProperty` | leitura | `properties:read` + `access:read` | Tudo do imóvel e do guia: textos, recomendações, manual, emergência, perguntas e check-out |
| `upsertProperty` | escrita | `properties:write` + `access:write` | Grava o imóvel e o guia; use sections para gravar só as partes enviadas |
| `listCityReferences` | leitura | `properties:read` | Recomendações de lugares do guia de um imóvel |
| `addManualCityReference` | escrita | `properties:write` | Adiciona um lugar do Google às recomendações do guia |
| `renameCityReferenceCategory` | escrita | `properties:write` | Move recomendações para outra categoria |
| `updateCityReference` | escrita | `properties:write` | Edita uma recomendação do guia (conta inteira) |
| `bulkDeleteCityReferences` | escrita | `properties:write` | Oculta ou exclui recomendações do guia (conta inteira) |
| `copyCityRecsToProperties` | escrita | `properties:write` | Copia as recomendações de um guia para outros imóveis |
| `getPropertyGroup` | leitura | `properties:read` | Grupo de guias a que o imóvel pertence |
| `linkPropertiesToGroup` | escrita | `properties:write` | Junta imóveis no mesmo grupo de guias |
| `unlinkPropertyFromGroup` | escrita | `properties:write` | Tira imóveis do grupo de guias |
| `renameCityGroup` | escrita | `properties:write` | Renomeia um grupo de guias (conta inteira) |
| `getMyPropertySigmaState` | leitura | `properties:read` | Pacote de recomendações da cidade ativo no imóvel |
| `activateSigmaPackOnProperty` | escrita | `properties:write` | Ativa o pacote de recomendações da cidade no imóvel |
| `deactivateSigmaPackOnProperty` | escrita | `properties:write` | Desativa o pacote de recomendações da cidade no imóvel |
| `importFromAirbnb` | escrita | `properties:write` | Lê um anúncio público do Airbnb pelo link e guarda as fotos |
| `bulkUpdateProperties` | escrita | `properties:write` + `access:write` | Edita vários guias de uma vez |
| `generateCityReferences` | escrita | `properties:write` | Gera as recomendações de lugares do guia pelo Google |
| `refreshRecommendationsFromGoogle` | escrita | `properties:write` | Atualiza no Google os lugares recomendados do guia |
| `getPropertyPoiCounts` | leitura | `properties:read` | Visualizações e reações de cada lugar do guia |
| `getMarketplaceClicks` | leitura | `properties:read` | Cliques nos parceiros do guia |
| `getTagItemsForProperty` | leitura | `properties:read` + `access:read` | Itens do guia que podem ser citados |
| `listLinkableProperties` | leitura | `properties:read` | Imóveis que podem entrar no mesmo grupo de guias (conta inteira) |

### Integrações

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `listAirbnbAccounts` | leitura | `integrations:read` | Contas do Airbnb conectadas (conta inteira) |
| `listAirbnbAccountListings` | leitura | `integrations:read` | Anúncios de cada conta do Airbnb (conta inteira). A foto vem em `externalImageUrl` (só a do anúncio no Airbnb); a foto do imóvel importado vem de `getPropertyCovers` pelo `propertyId` |
| `setAirbnbListingActive` | escrita | `integrations:write` | Liga ou desliga a sincronização do anúncio |
| `refreshListingFromAirbnb` | escrita | `integrations:write` | Busca agora os dados do anúncio no Airbnb |
| `setPropertySyncDismissed` | escrita | `integrations:write` | Marca o imóvel como fora da sincronização com o Airbnb |
| `disconnectMyClicksign` | escrita | `integrations:write` + `contracts:write` | Desconecta o ClickSign da conta (conta inteira) |
| `activateFullMode` | escrita | `integrations:write` | Liga o Modo Full da conta (exige a ferramenta de preços validada) (conta inteira) |
| `chooseLightMode` | escrita | `integrations:write` | Volta a conta para o Modo Leve (conta inteira) |
| `answerTwinPrompt` | escrita | `integrations:write` | Marca como respondida a pergunta sobre anúncios gêmeos (conta inteira) |
| `validatePricingFn` | escrita | `integrations:write` | Confere se a ferramenta de preços está enviando diárias (conta inteira) |
| `getTwinSuggestions` | leitura | `integrations:read` | Anúncios que parecem ser gêmeos (conta inteira) |
| `confirmFullConnectionFn` | escrita | `integrations:write` | Confirma a conexão do anúncio no Modo Full ("Já conectei") |
| `importIcalBlocksFn` | escrita | `integrations:write` + `calendar:write` | Importa os bloqueios manuais do calendário do Airbnb (Modo Full) |
| `disconnectAirbnbAccount` | escrita | `integrations:write` | Desconecta uma conta do Airbnb (conta inteira) |
| `importAirbnbListings` | escrita | `integrations:write` + `properties:write` | Importa anúncios do Airbnb como imóveis (conta inteira) |
| `syncAirbnbPair` | escrita | `integrations:write` + `properties:write` | Liga um anúncio a um imóvel existente ou cria o imóvel |
| `syncExistingProperty` | escrita | `integrations:write` | Liga um imóvel existente a um anúncio do Airbnb |
| `listSyncDismissedProperties` | leitura | `integrations:read` | Imóveis marcados como fora da sincronização (conta inteira) |
| `listUnsyncedProperties` | leitura | `integrations:read` | Imóveis ainda sem anúncio do Airbnb ligado (conta inteira). Sem foto no retorno (a foto vem de `getPropertyCovers`) |
| `retryAirbnbChat` | escrita | `integrations:write` | Tenta de novo ativar o chat do Airbnb no imóvel |
| `linkTwin` | escrita | `integrations:write` | Une um anúncio gêmeo ao anúncio principal (conta inteira) |

### Bancos

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `syncBankConnection` | escrita | `banks:write` | Atualiza agora um banco conectado (conta inteira). Com `"scope": "pf"` no corpo, vale para a conta pessoal de quem criou a chave |
| `disconnectBank` | escrita | `banks:write` | Desconecta um banco (conta inteira). Com `"scope": "pf"` no corpo, vale para a conta pessoal de quem criou a chave |

### Empresa

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `getMyCompany` | leitura | `account:read` | Dados da empresa da conta (conta inteira) |
| `saveMyCompany` | escrita | `account:write` | Altera os dados da empresa (CNPJ validado na Receita) (conta inteira) |
| `setMyCompanyChoice` | escrita | `account:write` | Define se a conta é empresa ou pessoa física (conta inteira) |

### Assinatura

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `getAccountBilling` | leitura | `account:read` | Plano, unidades cobradas e situação da assinatura (conta inteira) |
| `listMyPayments` | leitura | `account:read` | Pagamentos da assinatura (conta inteira) |
| `activateProperties` | escrita | `account:write` + `finance:write` | Ativa imóveis prontos (passa a cobrar a unidade no cartão da conta) |
| `listSetupItems` | leitura | `account:read` | Checklist de cada imóvel antes de ativar (conta inteira). Sem foto no retorno (a miniatura vem de `getPropertyCovers`) |
| `getOnboardingState` | leitura | `account:read` | Em que etapa da entrada a conta está (conta inteira) |
| `getAccountPaymentMethod` | leitura | `account:read` | Cartão salvo da conta (bandeira e final) (conta inteira) |

### Notas Fiscais

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `fiscalOverview` | leitura | `fiscal:read` | Empresas, notas e operações fiscais (conta inteira) |
| `fiscalStatus` | leitura | `fiscal:read` | Situação do módulo fiscal da conta (conta inteira) |
| `fiscalDocumentFiles` | leitura | `fiscal:read` | Arquivos (XML e PDF) de uma nota (conta inteira) |
| `fiscalDocumentFileUrl` | leitura | `fiscal:read` | Endereço temporário (60 s) para baixar o arquivo de uma nota (conta inteira) |
| `fiscalServicesList` | leitura | `fiscal:read` | Serviços cadastrados para emissão (conta inteira) |
| `fiscalServiceSave` | escrita | `fiscal:write` | Cria ou altera um serviço de emissão (conta inteira) |
| `fiscalServiceDelete` | escrita | `fiscal:write` | Exclui um serviço de emissão (conta inteira) |
| `fiscalPrepareOperation` | escrita | `fiscal:write` | Prepara a emissão ou o cancelamento de uma nota (conta inteira) |
| `fiscalAuthorizeAndSend` | escrita | `fiscal:write` | Autoriza e envia a operação preparada (conta inteira) |
| `fiscalRejectOperation` | escrita | `fiscal:write` | Rejeita a operação preparada (conta inteira) |
| `fiscalAudit` | leitura | `fiscal:read` | Trilha de auditoria fiscal (conta inteira) |
| `fiscalCompanyUpdate` | escrita | `fiscal:write` | Altera os dados fiscais da empresa emissora (conta inteira) |
| `fiscalPreferencesSave` | escrita | `fiscal:write` | Altera as preferências de emissão (conta inteira) |
| `fiscalDeactivate` | escrita | `fiscal:write` | Desativa a empresa emissora (conta inteira) |
| `fiscalCaptureFiles` | escrita | `fiscal:write` | Busca e guarda os arquivos (XML e PDF) de uma nota (conta inteira) |
| `fiscalTestConnection` | escrita | `fiscal:write` | Testa a conexão com o provedor fiscal (conta inteira) |

### Calendário

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `syncBlockAvailabilityFn` | escrita | `calendar:write` | Reenvia agora a disponibilidade do imóvel ao Airbnb |
| `pushCalendarFn` | escrita | `calendar:write` + `finance:write` | Envia ao Airbnb regras e preços por data do calendário |
| `listCheckoutDays` | leitura | `calendar:read` | Dias com check-out nos imóveis |

### Inteligência Artificial

| Ação | Tipo | Permissões | O que faz |
| --- | --- | --- | --- |
| `getAirbnbAiToggles` | leitura | `ai:read` | Em quais anúncios a IA responde (conta inteira) |
| `setAirbnbAiToggle` | escrita | `ai:write` | Liga ou desliga a IA em um anúncio |
| `getListingSenders` | leitura | `ai:read` | Quem assina as mensagens em cada anúncio (conta inteira) |
| `setListingSender` | escrita | `ai:write` | Escolhe a conta do Airbnb que assina as mensagens dos anúncios (conta inteira) |
| `listLearnings` | leitura | `ai:read` | Aprendizados da IA: pendentes, aprovados e recusados (conta inteira) |
| `editLearning` | escrita | `ai:write` | Edita o texto de um aprendizado pendente (conta inteira) |
| `setLearningScopeFn` | escrita | `ai:write` | Define onde o aprendizado vale: imóvel, cidade ou conta (conta inteira) |
| `updateLearningEntryScope` | escrita | `ai:write` | Ajusta onde vale um aprendizado feito na conversa (conta inteira) |
| `undoLearningEntry` | escrita | `ai:write` | Desfaz um aprendizado (conta inteira) |
| `getConversationLearnings` | leitura | `ai:read` + `chat:read` | Aprendizados que nasceram de uma conversa |
| `getLearningApprovalRight` | leitura | `ai:read` | Se a chave pode aprovar aprendizados nesta conversa |
| `getConversationAiQuestion` | leitura | `ai:read` + `chat:read` | Pergunta que a IA deixou para a equipe na conversa |
| `reviewInstructionScope` | leitura | `ai:read` | Avisa se uma instrução física não serve a todos os imóveis marcados |
| `listRegionalSituations` | leitura | `ai:read` | Situações regionais ativas (queda de luz, chuva forte…) (conta inteira) |
| `getConversationRegional` | leitura | `ai:read` + `chat:read` | Situação regional ligada a uma conversa |
| `saveRegionalSituation` | escrita | `ai:write` | Cria ou altera uma situação regional |
| `closeRegionalSituation` | escrita | `ai:write` | Encerra ou descarta uma situação regional (conta inteira) |
| `listConversationDecisions` | leitura | `ai:read` + `chat:read` | Decisões que a IA pediu à equipe numa conversa |
| `decideHumanDecisionFn` | escrita | `ai:write` + `chat:write` | Responde uma decisão pendente (a resposta segue ao hóspede) |

### Fotos, vídeos, áudios e anexos

As telas sobem o arquivo e depois registram o anexo. A API faz os mesmos dois passos:

1. `POST /files` com `{ "purpose": "record", "property_id", "mime", "content_base64" }` (registros, pendências e limpezas; exige `records:write`) ou `{ "purpose": "chat", "conversation_id", "mime", "content_base64" }` (atendimento; exige `chat:write`). Até 15 MB. Tipos aceitos: JPEG, PNG, WebP, MP4, MOV, WebM, M4A, MP3, OGG e PDF; o conteúdo tem de corresponder ao tipo. Resposta `201`: `{ "data": { "path", "mime", "size_bytes", "kind", "use_in" } }`.
2. A ação que registra o anexo recebe o `path` devolvido: `appendSituationMedia`, `attachTaskRecord`, `attachCleaningRecord`, `attachStaffMessage` ou `createRecordSituation` (campo `media`). Caminho fora da pasta de um imóvel da chave responde `404`.

### O que fica fora da API, e por quê

Nada que a conta edita pelas telas fica fora (isto é travado por teste). O que não é ação da API:

- **Da pessoa logada ou do aparelho dela** (41): perfil, senha, notificações do aparelho, convites para ela mesma, as próprias chaves de API.
- **Do hóspede** (26): o guia público e o que o hóspede faz nele.
- **Do administrador da plataforma ConciergeIA** (49): clientes, pacotes de recomendação, sincronização piloto de anúncios e a lista geral de anúncios gêmeos.
- **Precisam de uma tela do navegador** (19): login no Airbnb e no banco, cartão, certificado digital, segredo digitado do ClickSign e a chave da ferramenta de preços.
- **Buscas de apoio sem dado da conta** (7): CEP, Receita, lugares do Google.
- **Assistente do painel, tradução pública e ensino da IA** (8): o Assistente é a conversa da própria pessoa, isolada pela sessão dela; aprovar/recusar aprendizado, instruir a IA e salvar decisão como regra dependem de uma função do banco que hoje só aceita a sessão da pessoa.

### Senhas e códigos criados à mão
- `GET /properties/{id}/access` traz também as linhas de acesso criadas à mão (`custom: true`).
- `POST /properties/{id}/access` com `{ "label", "value", "section" }` cria uma (o nome precisa falar de senha, código, fechadura, PIN, Wi-Fi, cofre ou alarme); nasce restrita a quem tem reserva ativa.
- `PATCH` com `{ "field": "custom:…", "value" }` altera; `DELETE` com `{ "field": "custom:…" }` exclui.

## Erros

Formato: `{ "error": { "code": "…", "message": "…" } }`.

| HTTP | `code` | Quando |
| --- | --- | --- |
| 400 | `invalid_request` | Filtro, campo ou corpo inválido |
| 401 | `unauthorized` | Chave ausente, inválida, revogada ou vencida |
| 403 | `scope_denied` | A chave não tem a permissão da rota (ou `finance:write` para alterar um valor) |
| 403 | `property_denied` | Imóvel fora do que a chave pode ver |
| 404 | `not_found` | Registro (bloqueio, reserva, limpeza, pendência, imóvel) que a chave não alcança |
| 405 | `method_not_allowed` | Método que a rota não oferece |
| 422 | `rule_denied` | A regra da conta recusou (data com reserva, conta no Modo Leve…); `message` diz o motivo |
| 429 | `rate_limited` | Limite excedido (120 chamadas por minuto por chave) |
| 500 / 503 | — | Falha temporária; tente novamente |

As respostas nunca devem ser guardadas em cache (`Cache-Control: no-store`).

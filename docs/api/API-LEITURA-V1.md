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

A chave é criada pelo titular em **Integrações › API do ConciergeIA › Nova Chave** e aparece uma única vez.
Use a chave apenas em servidores; nunca em páginas ou aplicativos abertos ao público.

## Permissões

| Permissão | Libera |
| --- | --- |
| `properties:read` | `GET /properties`, `GET /properties/{id}/fields` |
| `calendar:read` | `GET /calendar`, `GET /blocks` |
| `reservations:read` | `GET /reservations` |
| `cleanings:read` | `GET /cleanings`, `GET /providers` |
| `tasks:read` | `GET /tasks` |
| `banks:read` | `GET /banks`, `GET /banks/transactions` |
| `finance:read` | Valores em reservas, limpezas, pendências e campos do imóvel (sem ela, nenhum valor é devolvido) |
| `calendar:write` | `POST /blocks`, `PATCH /blocks/{id}`, `DELETE /blocks/{id}` |
| `reservations:write` | `POST /reservations/{id}/checkin`, `POST /reservations/{id}/checkout` |
| `cleanings:write` | `POST /cleanings/complete`, `POST /cleanings/assign` |
| `tasks:write` | `POST /tasks`, `PATCH /tasks/{id}` |
| `properties:write` | `PATCH /properties/{id}/fields` |
| `finance:write` | Alterar valores: gasto de uma pendência e valor da limpeza do imóvel (sem ela, valores nunca mudam) |

Toda alteração segue as mesmas regras das telas do ConciergeIA e fica registrada com a chave que a fez.

A chave também pode ser limitada a imóveis específicos. O filtro `property_id` com um imóvel fora da
chave responde `403`.

## O que nunca é devolvido

Senhas e códigos de porta, portão e Wi-Fi, instruções de acesso, telefone, e-mail, documento e sobrenome
do hóspede, mensagens e anotações internas. Dos bancos, nunca saem o documento, o titular nem o número
inteiro da conta. Dados de acesso do imóvel também não são alterados pela API.

## Rotas

### GET /properties
Filtros: `property_id`.

```json
{ "data": [ { "id": "…", "name": "Studio 101", "city": "Foz do Iguaçu", "state": "PR", "country": "BR",
  "checkin_time": "15:00", "checkout_time": "11:00", "max_guests": 4, "bedrooms": 1, "beds": 2,
  "bathrooms": 1, "active": true, "updated_at": "2026-12-17T12:00:00+00:00" } ] }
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
  "financial": { "currency": "BRL", "total_amount": 900, "net_payout_total": 700, "cleaning_fee": 120, "channel_commission": 80 } } ],
  "pagination": { "limit": 50, "offset": 0, "has_more": false } }
```

`financial` só aparece com `finance:read`. `net_payout_total` é o repasse líquido total (anfitrião + coanfitrião).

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
  "manual": false, "financial": { "currency": "BRL", "provider_price": 150 } } ] }
```

Estadias marcadas como "Não compareceu" não geram limpeza. `provider_price` é o valor pago ao prestador
(não a taxa de limpeza do anúncio) e só aparece com `finance:read`.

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
ou `parts` (campo com várias partes). Valor em dinheiro só aparece com `finance:read`.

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
Sem corpo. Confirmam a entrada e a saída do hóspede, com as mesmas travas da tela (imóvel ainda em limpeza,
estadia anterior em aberto, não comparecimento) e os mesmos avisos à equipe. Só a partir da data de entrada.
Repetir não refaz a etapa (`already_done: true`). Confirmar a saída coloca a limpeza na fila.

```json
{ "data": { "reservation_id": "…", "property_id": "…", "checkin_confirmed": true, "checkout_confirmed": false, "already_done": false } }
```

### Limpezas: concluir e direcionar

#### GET /providers
Prestadores da conta: `{ "data": [ { "id": "…", "name": "Maria Limpeza", "status": "active" } ] }`.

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
Bancos conectados em Integrações (Open Finance e Asaas), com contas e saldos. São da conta inteira, não de um imóvel.

```json
{ "data": [ { "id": "…", "name": "BTG Empresas", "source": "open_finance", "status": "connected", "last_synced_at": "…",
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

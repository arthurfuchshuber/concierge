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
| qualquer chave | `GET /capabilities` |
| `properties:read` | `GET /properties`, `GET /properties/{id}/fields` |
| `calendar:read` | `GET /calendar`, `GET /blocks` |
| `reservations:read` | `GET /reservations` |
| `cleanings:read` | `GET /cleanings`, `GET /providers` |
| `tasks:read` | `GET /tasks` |
| `banks:read` | `GET /banks`, `GET /banks/transactions` |
| `finance:read` | Valores em reservas, limpezas, pendências e campos do imóvel (sem ela, nenhum valor é devolvido); `GET /finance/owners`, `GET /finance/entries` |
| `documents:read` | `GET /documents`, `GET /documents/{id}` |
| `contracts:read` | `GET /contracts`, `GET /contracts/{id}` |
| `stakeholders:read` | `GET /stakeholders`, `GET /stakeholders/{id}` |
| `chat:read` | `GET /conversations`, `GET /conversations/{id}/messages` |
| `integrations:read` | `GET /integrations` |
| `access:read` | `GET /properties/{id}/access` |
| `calendar:write` | `POST /blocks`, `PATCH /blocks/{id}`, `DELETE /blocks/{id}` |
| `reservations:write` | `POST /reservations/{id}/checkin`, `POST /reservations/{id}/checkout` |
| `cleanings:write` | `POST /cleanings`, `POST /cleanings/complete`, `POST /cleanings/assign` |
| `tasks:write` | `POST /tasks`, `PATCH /tasks/{id}` |
| `properties:write` | `PATCH`, `POST` e `DELETE /properties/{id}/fields` |
| `finance:write` | Alterar valores: gasto de uma pendência, valor da limpeza do imóvel, taxas e preços do anúncio, valor informado numa limpeza manual; `POST /cleanings/price`; `POST /finance/entries`, `PATCH` e `DELETE /finance/entries/{id}` (sem ela, valores nunca mudam) |
| `documents:write` | `POST /documents`, `DELETE /documents/{id}` |
| `contracts:write` | `POST /contracts/sync` |
| `stakeholders:write` | `POST /stakeholders`, `PATCH /stakeholders/{id}` |
| `chat:write` | `POST /conversations/{id}/messages` |
| `access:write` | `PATCH /properties/{id}/access` |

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

## A API se descreve sozinha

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
- `GET /stakeholders?kind=owner|provider` e `GET /stakeholders/{id}?kind=`: cadastro completo (documento, contato, endereço, contrato).
- `POST /stakeholders` com `{ "kind", "name", ... }` cria; `PATCH /stakeholders/{id}?kind=` altera só o que for enviado (`null` limpa). CPF/CNPJ são validados.
- A situação (ativo, pausado, cancelado) não muda pela API. Chave restrita a imóveis lê os proprietários desses imóveis e não altera cadastros.

### Atendimento
- `GET /conversations?status=ai|needs_human|assigned|resolved`: conversas dos imóveis da chave, com canal e situação.
- `GET /conversations/{id}/messages`: mensagens, da mais recente para a mais antiga. O texto é o que foi dito na conversa, inclusive códigos que tenham sido enviados ao hóspede.
- `POST /conversations/{id}/messages` com `{ "text", "internal_note": false }`: envia ao hóspede pelo canal da conversa, como uma resposta da equipe (a IA pausa nessa conversa, como quando alguém da equipe responde). Com `internal_note: true` grava só uma nota interna.

### Acessos do imóvel (senhas, códigos, Wi-Fi)
- `GET /properties/{id}/access`: os dados de acesso que o Dossiê edita (código da porta e do portão, instruções de entrada, rede e senha do Wi-Fi, modo de acesso, telefone do anfitrião…). A lista está em `access_fields` do `/capabilities`.
- `PATCH /properties/{id}/access` com `{ "field", "value" }`: altera um deles. O registro de auditoria guarda só o nome do campo.
- Esses dados só saem por estas rotas, com as permissões `access:read` / `access:write`; nunca em `/properties` nem em `/properties/{id}/fields`.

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

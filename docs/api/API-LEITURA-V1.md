# ConciergeIA — API do ConciergeIA v1

API somente leitura para outros sistemas consultarem os dados de uma conta do ConciergeIA. Cada chave lê
apenas o que o titular da conta marcou ao criá-la (permissões e imóveis). Nenhuma chave altera dados.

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

A chave é criada pelo titular em **Integrações › API do ConciergeIA › Nova Chave** e aparece uma única vez.
Use a chave apenas em servidores; nunca em páginas ou aplicativos abertos ao público.

## Permissões

| Permissão | Libera |
| --- | --- |
| `properties:read` | `GET /properties` |
| `calendar:read` | `GET /calendar` |
| `reservations:read` | `GET /reservations` |
| `cleanings:read` | `GET /cleanings` |
| `finance:read` | Bloco `financial` em reservas e limpezas (sem ela, nenhum valor é devolvido) |

A chave também pode ser limitada a imóveis específicos. O filtro `property_id` com um imóvel fora da
chave responde `403`.

## O que nunca é devolvido

Senhas e códigos de porta, portão e Wi-Fi, instruções de acesso, telefone, e-mail, documento e sobrenome
do hóspede, mensagens e anotações internas.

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

## Erros

Formato: `{ "error": { "code": "…", "message": "…" } }`.

| HTTP | `code` | Quando |
| --- | --- | --- |
| 400 | `invalid_request` | Filtro inválido |
| 401 | `unauthorized` | Chave ausente, inválida, revogada ou vencida |
| 403 | `scope_denied` | A chave não tem a permissão da rota |
| 403 | `property_denied` | Imóvel fora do que a chave pode ver |
| 405 | `method_not_allowed` | Qualquer método diferente de GET |
| 429 | `rate_limited` | Limite excedido (120 chamadas por minuto por chave) |
| 500 / 503 | — | Falha temporária; tente novamente |

As respostas nunca devem ser guardadas em cache (`Cache-Control: no-store`).
